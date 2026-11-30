package com.fintech.ledger.repository;

import com.fintech.ledger.entity.IdempotencyRecord;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface IdempotencyRecordRepository extends JpaRepository<IdempotencyRecord, UUID> {

    Optional<IdempotencyRecord> findByIdempotencyKey(String idempotencyKey);

    Optional<IdempotencyRecord> findByIdempotencyKeyAndOperation(String idempotencyKey, String operation);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            INSERT INTO idempotency_records (
                id, idempotency_key, operation, request_hash, processing_status, created_at, expires_at
            ) VALUES (
                :id, :idempotencyKey, :operation, :requestHash, :processingStatus, :createdAt, :expiresAt
            )
            ON CONFLICT (idempotency_key) DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(@Param("id") UUID id,
                       @Param("idempotencyKey") String idempotencyKey,
                       @Param("operation") String operation,
                       @Param("requestHash") String requestHash,
                       @Param("processingStatus") String processingStatus,
                       @Param("createdAt") Instant createdAt,
                       @Param("expiresAt") Instant expiresAt);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            UPDATE IdempotencyRecord r
            SET r.processingStatus = com.fintech.ledger.enums.ProcessingStatus.PROCESSING,
                r.expiresAt = :expiresAt,
                r.responseStatus = null,
                r.responseBody = null,
                r.resourceId = null
            WHERE r.idempotencyKey = :idempotencyKey
              AND r.requestHash = :requestHash
              AND r.processingStatus = com.fintech.ledger.enums.ProcessingStatus.FAILED
            """)
    int claimFailedRecord(@Param("idempotencyKey") String idempotencyKey,
                          @Param("requestHash") String requestHash,
                          @Param("expiresAt") Instant expiresAt);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            UPDATE IdempotencyRecord r
            SET r.resourceId = :resourceId,
                r.responseStatus = :responseStatus,
                r.responseBody = :responseBody,
                r.processingStatus = com.fintech.ledger.enums.ProcessingStatus.COMPLETED
            WHERE r.idempotencyKey = :idempotencyKey
            """)
    int markCompleted(@Param("idempotencyKey") String idempotencyKey,
                      @Param("resourceId") UUID resourceId,
                      @Param("responseStatus") Integer responseStatus,
                      @Param("responseBody") String responseBody);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            UPDATE IdempotencyRecord r
            SET r.processingStatus = com.fintech.ledger.enums.ProcessingStatus.FAILED
            WHERE r.idempotencyKey = :idempotencyKey
              AND r.processingStatus = com.fintech.ledger.enums.ProcessingStatus.PROCESSING
            """)
    int markFailed(@Param("idempotencyKey") String idempotencyKey);
}
