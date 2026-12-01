package com.fintech.ledger.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fintech.ledger.entity.IdempotencyRecord;
import com.fintech.ledger.enums.ProcessingStatus;
import com.fintech.ledger.exception.LedgerException;
import com.fintech.ledger.repository.IdempotencyRecordRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

@Service
public class IdempotencyService {

    private static final Logger log = LoggerFactory.getLogger(IdempotencyService.class);

    private final IdempotencyRecordRepository idempotencyRepository;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate requiresNewTxTemplate;

    public IdempotencyService(IdempotencyRecordRepository idempotencyRepository, ObjectMapper objectMapper) {
        this(idempotencyRepository, objectMapper, null);
    }

    @Autowired
    public IdempotencyService(IdempotencyRecordRepository idempotencyRepository,
                              ObjectMapper objectMapper,
                              PlatformTransactionManager transactionManager) {
        this.idempotencyRepository = idempotencyRepository;
        this.objectMapper = objectMapper;
        if (transactionManager != null) {
            this.requiresNewTxTemplate = new TransactionTemplate(transactionManager);
            this.requiresNewTxTemplate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        } else {
            this.requiresNewTxTemplate = null;
        }
    }

    public String computeHash(Object request) {
        if (request == null) {
            return "empty-payload";
        }
        try {
            String json = objectMapper.writeValueAsString(request);
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(json.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (Exception ex) {
            return Integer.toHexString(request.hashCode());
        }
    }

    public <T> Optional<T> checkIdempotency(String idempotencyKey, String operation, Object requestPayload, Class<T> responseType) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            return Optional.empty();
        }

        String requestHash = computeHash(requestPayload);
        Instant now = Instant.now();
        Instant expiresAt = now.plusSeconds(86400);

        Optional<IdempotencyRecord> existingOpt = executeInRequiresNew(() -> idempotencyRepository.findByIdempotencyKey(idempotencyKey));
        if (existingOpt.isPresent()) {
            return handleExistingRecord(existingOpt.get(), idempotencyKey, requestHash, expiresAt, responseType);
        }

        boolean inserted = tryInsertProcessingRecord(idempotencyKey, operation, requestHash, expiresAt);
        if (inserted) {
            return Optional.empty();
        }

        IdempotencyRecord record = executeInRequiresNew(() -> idempotencyRepository.findByIdempotencyKey(idempotencyKey))
                .orElseThrow(() -> new IllegalStateException("Idempotency record missing after conflict for key: " + idempotencyKey));

        return handleExistingRecord(record, idempotencyKey, requestHash, expiresAt, responseType);
    }

    private boolean tryInsertProcessingRecord(String idempotencyKey, String operation, String requestHash, Instant expiresAt) {
        try {
            return Boolean.TRUE.equals(executeInRequiresNew(() -> {
                IdempotencyRecord record = new IdempotencyRecord(
                        UUID.randomUUID(),
                        idempotencyKey,
                        operation,
                        requestHash,
                        expiresAt
                );
                idempotencyRepository.saveAndFlush(record);
                return Boolean.TRUE;
            }));
        } catch (DataIntegrityViolationException ex) {
            log.debug("Concurrent idempotency insert detected for key {}", idempotencyKey);
            return false;
        }
    }

    private <T> Optional<T> handleExistingRecord(IdempotencyRecord record,
                                                 String idempotencyKey,
                                                 String requestHash,
                                                 Instant expiresAt,
                                                 Class<T> responseType) {
        if (!record.getRequestHash().equals(requestHash)) {
            log.warn("Idempotency key {} reused with different payload", idempotencyKey);
            throw LedgerException.idempotencyKeyReused("Idempotency key has already been used with a different request payload");
        }

        return switch (record.getProcessingStatus()) {
            case PROCESSING -> {
                log.warn("Concurrent request detected for idempotency key {}", idempotencyKey);
                throw LedgerException.conflict("CONCURRENT_REQUEST", "A request with this idempotency key is currently in progress");
            }
            case COMPLETED -> {
                if (record.getResponseBody() == null || record.getResponseBody().isBlank()) {
                    throw LedgerException.conflict("IDEMPOTENCY_RESPONSE_UNAVAILABLE",
                            "Request has already completed, but the cached response is unavailable");
                }
                log.info("Returning cached response for idempotency key: {}", idempotencyKey);
                try {
                    yield Optional.of(objectMapper.readValue(record.getResponseBody(), responseType));
                } catch (Exception ex) {
                    log.error("Failed to deserialize cached idempotency response for key {}: {}", idempotencyKey, ex.getMessage());
                    throw new IllegalStateException("Failed to deserialize cached idempotency response", ex);
                }
            }
            case FAILED -> {
                int claimed = executeInRequiresNew(() -> idempotencyRepository.claimFailedRecord(idempotencyKey, requestHash, expiresAt));
                if (claimed == 1) {
                    log.info("Reclaimed failed idempotency record for safe retry, key={}", idempotencyKey);
                    yield Optional.empty();
                }
                IdempotencyRecord latest = executeInRequiresNew(() -> idempotencyRepository.findByIdempotencyKey(idempotencyKey))
                        .orElseThrow(() -> new IllegalStateException("Idempotency record missing during retry claim for key: " + idempotencyKey));
                if (latest.getProcessingStatus() == ProcessingStatus.COMPLETED && latest.getResponseBody() != null) {
                    try {
                        yield Optional.of(objectMapper.readValue(latest.getResponseBody(), responseType));
                    } catch (Exception ex) {
                        throw new IllegalStateException("Failed to deserialize cached idempotency response", ex);
                    }
                }
                throw LedgerException.conflict("CONCURRENT_REQUEST", "A retry for this idempotency key is currently in progress");
            }
        };
    }

    private <R> R executeInRequiresNew(java.util.function.Supplier<R> action) {
        if (requiresNewTxTemplate != null) {
            return requiresNewTxTemplate.execute(status -> action.get());
        }
        return action.get();
    }

    @Transactional(propagation = Propagation.REQUIRED)
    public void recordSuccess(String idempotencyKey, UUID resourceId, int statusCode, Object responseBody) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            return;
        }

        try {
            String serializedBody = responseBody != null ? objectMapper.writeValueAsString(responseBody) : null;
            int updated = idempotencyRepository.markCompleted(idempotencyKey, resourceId, statusCode, serializedBody);
            if (updated == 0) {
                log.warn("No idempotency record found to mark COMPLETED for key: {}", idempotencyKey);
            } else {
                log.info("Idempotency record completed for key: {}", idempotencyKey);
            }
        } catch (Exception ex) {
            log.error("Failed to record idempotency success for key {}: {}", idempotencyKey, ex.getMessage());
            throw new IllegalStateException("Failed to persist idempotency completion state", ex);
        }
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordFailure(String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            return;
        }

        try {
            int updated = idempotencyRepository.markFailed(idempotencyKey);
            if (updated > 0) {
                log.info("Idempotency record marked FAILED for key: {}", idempotencyKey);
            }
        } catch (Exception ex) {
            log.error("Failed to mark idempotency record FAILED for key {}: {}", idempotencyKey, ex.getMessage());
        }
    }
}
