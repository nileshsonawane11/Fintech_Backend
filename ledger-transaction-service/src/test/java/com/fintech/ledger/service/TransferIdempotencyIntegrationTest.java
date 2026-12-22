package com.fintech.ledger.service;

import com.fintech.ledger.client.AccountDetailsDto;
import com.fintech.ledger.client.AccountServiceClient;
import com.fintech.ledger.dto.request.TransferRequest;
import com.fintech.ledger.dto.response.TransferResponse;
import com.fintech.ledger.entity.IdempotencyRecord;
import com.fintech.ledger.entity.LedgerBalanceSnapshot;
import com.fintech.ledger.entity.LedgerEntry;
import com.fintech.ledger.entity.LedgerTransaction;
import com.fintech.ledger.enums.EntryType;
import com.fintech.ledger.enums.ProcessingStatus;
import com.fintech.ledger.enums.TransactionStatus;
import com.fintech.ledger.exception.LedgerException;
import com.fintech.ledger.repository.IdempotencyRecordRepository;
import com.fintech.ledger.repository.LedgerBalanceSnapshotRepository;
import com.fintech.ledger.repository.LedgerEntryRepository;
import com.fintech.ledger.repository.LedgerTransactionRepository;
import com.fintech.ledger.repository.OutboxEventRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:fintech_ledger;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "eureka.client.enabled=false",
        "eureka.client.register-with-eureka=false",
        "eureka.client.fetch-registry=false"
})
class TransferIdempotencyIntegrationTest {

    private static final String SRC_ACCOUNT = "ACC-SRC-1001";
    private static final String DST_ACCOUNT = "ACC-DST-2002";
    private static final String CUSTOMER_SUBJECT = "cust-subject-1";

    @Autowired
    private BalanceService balanceService;

    @Autowired
    private TransferService transferService;

    @Autowired
    private IdempotencyService idempotencyService;

    @Autowired
    private IdempotencyRecordRepository idempotencyRepository;

    @Autowired
    private LedgerTransactionRepository transactionRepository;

    @Autowired
    private LedgerEntryRepository entryRepository;

    @Autowired
    private LedgerBalanceSnapshotRepository snapshotRepository;

    @MockitoSpyBean
    private OutboxEventRepository outboxEventRepository;

    @MockitoBean
    private AccountServiceClient accountServiceClient;

    @MockitoBean
    private KafkaTemplate<String, String> kafkaTemplate;

    @BeforeEach
    void setUp() {
        outboxEventRepository.deleteAll();
        entryRepository.deleteAll();
        transactionRepository.deleteAll();
        snapshotRepository.deleteAll();
        idempotencyRepository.deleteAll();

        snapshotRepository.save(new LedgerBalanceSnapshot(
                UUID.randomUUID(), SRC_ACCOUNT, BigDecimal.ZERO, new BigDecimal("50000.0000"),
                new BigDecimal("50000.0000"), "INR"));
        snapshotRepository.save(new LedgerBalanceSnapshot(
                UUID.randomUUID(), DST_ACCOUNT, BigDecimal.ZERO, new BigDecimal("10000.0000"),
                new BigDecimal("10000.0000"), "INR"));

        AccountDetailsDto srcDto = new AccountDetailsDto(
                SRC_ACCOUNT, "XXXX1001", "CUST-1", CUSTOMER_SUBJECT, "SAVINGS", "SAVINGS", "INR", "ACTIVE", Instant.now());
        AccountDetailsDto dstDto = new AccountDetailsDto(
                DST_ACCOUNT, "XXXX2002", "CUST-2", "other-subject", "SAVINGS", "SAVINGS", "INR", "ACTIVE", Instant.now());

        when(accountServiceClient.validateAccountEligible(SRC_ACCOUNT, "INR")).thenReturn(srcDto);
        when(accountServiceClient.validateAccountEligible(DST_ACCOUNT, "INR")).thenReturn(dstDto);
        when(accountServiceClient.getAccount(SRC_ACCOUNT)).thenReturn(srcDto);
        when(accountServiceClient.getAccount(DST_ACCOUNT)).thenReturn(dstDto);
        when(accountServiceClient.getActiveHoldAmount(SRC_ACCOUNT)).thenReturn(BigDecimal.ZERO);
        doNothing().when(accountServiceClient).validateCustomerOwnership(eq(SRC_ACCOUNT), eq(CUSTOMER_SUBJECT));
    }

    @Test
    void bulkBalancesAgreeWithPostedEntriesWhenASnapshotIsMissing() {
        var request = new TransferRequest(
                SRC_ACCOUNT, DST_ACCOUNT, new BigDecimal("2500.00"), "INR", "Invoice", "REF-BULK");
        transferService.initiateTransfer(request, CUSTOMER_SUBJECT, "idem-bulk-" + UUID.randomUUID(), "corr-bulk");
        var ids = List.of(SRC_ACCOUNT, DST_ACCOUNT, "ACC-EMPTY");
        var balances = balanceService.customerLedgerBalances(ids);
        assertEquals(0, new BigDecimal("47500").compareTo(balances.get(SRC_ACCOUNT)));
        assertEquals(0, BigDecimal.ZERO.compareTo(balances.get("ACC-EMPTY")));
        snapshotRepository.delete(snapshotRepository.findByAccountId(DST_ACCOUNT).orElseThrow());
        var fallback = balanceService.customerLedgerBalances(ids);
        assertEquals(0, new BigDecimal("2500").compareTo(fallback.get(DST_ACCOUNT)));
        assertEquals(0, balances.get(SRC_ACCOUNT).compareTo(fallback.get(SRC_ACCOUNT)));
    }

    @Test
    @DisplayName("1. First request with a new key creates one COMPLETED idempotency record and balanced entries")
    void firstRequestWithNewKey_createsSingleRecordAndBalancedEntries() {
        String key = "idem-new-" + UUID.randomUUID();
        TransferRequest request = new TransferRequest(
                SRC_ACCOUNT, DST_ACCOUNT, new BigDecimal("1500.00"), "INR", "Rent", "REF-001");

        TransferResponse response = transferService.initiateTransfer(request, CUSTOMER_SUBJECT, key, "corr-1");

        assertNotNull(response);
        assertEquals(TransactionStatus.SUCCESS, response.status());

        List<IdempotencyRecord> records = idempotencyRepository.findAll();
        assertEquals(1, records.size());
        assertEquals(key, records.get(0).getIdempotencyKey());
        assertEquals(ProcessingStatus.COMPLETED, records.get(0).getProcessingStatus());
        assertEquals(201, records.get(0).getResponseStatus());
        assertNotNull(records.get(0).getResponseBody());

        assertEquals(1, transactionRepository.count());
        assertEquals(2, entryRepository.count());
    }

    @Test
    @DisplayName("2 & 5 & 9. Repeated request / completed replay returns cached response with no duplicate debits or credits")
    void repeatedCompletedRequest_returnsCachedResponseWithoutDuplicateEntries() {
        String key = "idem-replay-" + UUID.randomUUID();
        TransferRequest request = new TransferRequest(
                SRC_ACCOUNT, DST_ACCOUNT, new BigDecimal("2500.00"), "INR", "Invoice", "REF-002");

        TransferResponse first = transferService.initiateTransfer(request, CUSTOMER_SUBJECT, key, "corr-1");
        TransferResponse second = transferService.initiateTransfer(request, CUSTOMER_SUBJECT, key, "corr-2");
        TransferResponse third = transferService.initiateTransfer(request, CUSTOMER_SUBJECT, key, "corr-3");

        assertEquals(first.transactionId(), second.transactionId());
        assertEquals(first.transactionId(), third.transactionId());

        // Exactly one idempotency record, one transaction, two entries (1 debit, 1 credit)
        assertEquals(1, idempotencyRepository.findAll().stream()
                .filter(r -> r.getIdempotencyKey().equals(key)).count());
        assertEquals(1, transactionRepository.count());

        List<LedgerEntry> entries = entryRepository.findAll();
        assertEquals(2, entries.size());
        assertEquals(1, entries.stream().filter(e -> e.getEntryType() == EntryType.DEBIT).count());
        assertEquals(1, entries.stream().filter(e -> e.getEntryType() == EntryType.CREDIT).count());

        LedgerBalanceSnapshot srcAfter = snapshotRepository.findByAccountId(SRC_ACCOUNT).orElseThrow();
        LedgerBalanceSnapshot dstAfter = snapshotRepository.findByAccountId(DST_ACCOUNT).orElseThrow();
        assertEquals(0, new BigDecimal("47500.0000").compareTo(srcAfter.getLedgerBalance()));
        assertEquals(0, new BigDecimal("12500.0000").compareTo(dstAfter.getLedgerBalance()));
    }

    @Test
    @DisplayName("3. Same key with a different payload returns 409 Conflict")
    void sameKeyWithDifferentPayload_throwsConflict409() {
        String key = "idem-conflict-" + UUID.randomUUID();
        TransferRequest firstRequest = new TransferRequest(
                SRC_ACCOUNT, DST_ACCOUNT, new BigDecimal("1000.00"), "INR", "First", "REF-003");
        TransferRequest differentRequest = new TransferRequest(
                SRC_ACCOUNT, DST_ACCOUNT, new BigDecimal("2000.00"), "INR", "Different", "REF-003");

        transferService.initiateTransfer(firstRequest, CUSTOMER_SUBJECT, key, "corr-1");

        LedgerException ex = assertThrows(LedgerException.class, () ->
                transferService.initiateTransfer(differentRequest, CUSTOMER_SUBJECT, key, "corr-2"));

        assertEquals(HttpStatus.CONFLICT, ex.getStatus());
        assertEquals("IDEMPOTENCY_KEY_REUSED", ex.getErrorCode());
        assertEquals(1, idempotencyRepository.count());
        assertEquals(1, transactionRepository.count());
        assertEquals(2, entryRepository.count());
    }

    @Test
    @DisplayName("4. Two simultaneous requests with the same key are handled atomically without duplicate key errors")
    void simultaneousRequestsSameKey_handledAtomically() throws Exception {
        String key = "idem-concurrent-" + UUID.randomUUID();
        TransferRequest request = new TransferRequest(
                SRC_ACCOUNT, DST_ACCOUNT, new BigDecimal("3000.00"), "INR", "Concurrent", "REF-004");

        CountDownLatch enteredValidation = new CountDownLatch(1);
        CountDownLatch releaseFirstRequest = new CountDownLatch(1);

        doAnswer(invocation -> {
            enteredValidation.countDown();
            releaseFirstRequest.await(5, TimeUnit.SECONDS);
            return null;
        }).when(accountServiceClient).validateCustomerOwnership(eq(SRC_ACCOUNT), eq(CUSTOMER_SUBJECT));

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<TransferResponse> future1 = executor.submit(() ->
                    transferService.initiateTransfer(request, CUSTOMER_SUBJECT, key, "corr-1"));

            assertTrue(enteredValidation.await(5, TimeUnit.SECONDS));

            Future<Throwable> future2 = executor.submit(() -> {
                try {
                    transferService.initiateTransfer(request, CUSTOMER_SUBJECT, key, "corr-2");
                    return null;
                } catch (Throwable t) {
                    return t;
                }
            });

            Throwable secondError = future2.get(5, TimeUnit.SECONDS);
            assertNotNull(secondError);
            assertInstanceOf(LedgerException.class, secondError);
            LedgerException ledgerEx = (LedgerException) secondError;
            assertEquals(HttpStatus.CONFLICT, ledgerEx.getStatus());
            assertEquals("CONCURRENT_REQUEST", ledgerEx.getErrorCode());

            releaseFirstRequest.countDown();
            TransferResponse firstResponse = future1.get(5, TimeUnit.SECONDS);
            assertEquals(TransactionStatus.SUCCESS, firstResponse.status());
        } finally {
            executor.shutdownNow();
        }

        assertEquals(1, idempotencyRepository.count());
        assertEquals(ProcessingStatus.COMPLETED, idempotencyRepository.findByIdempotencyKey(key).orElseThrow().getProcessingStatus());
        assertEquals(1, transactionRepository.count());
        assertEquals(2, entryRepository.count());
    }

    @Test
    @DisplayName("6. Request while key is still in PROCESSING state returns 409 CONCURRENT_REQUEST")
    void requestWhileProcessing_throws409ConcurrentRequest() {
        String key = "idem-processing-" + UUID.randomUUID();
        TransferRequest request = new TransferRequest(
                SRC_ACCOUNT, DST_ACCOUNT, new BigDecimal("500.00"), "INR", "In-flight", "REF-006");
        String hash = idempotencyService.computeHash(request);

        IdempotencyRecord processingRecord = new IdempotencyRecord(
                UUID.randomUUID(), key, "TRANSFER", hash, Instant.now().plusSeconds(3600));
        processingRecord.setProcessingStatus(ProcessingStatus.PROCESSING);
        idempotencyRepository.saveAndFlush(processingRecord);

        LedgerException ex = assertThrows(LedgerException.class, () ->
                transferService.initiateTransfer(request, CUSTOMER_SUBJECT, key, "corr-1"));

        assertEquals(HttpStatus.CONFLICT, ex.getStatus());
        assertEquals("CONCURRENT_REQUEST", ex.getErrorCode());
        assertEquals(0, transactionRepository.count());
        assertEquals(0, entryRepository.count());
    }

    @Test
    @DisplayName("7. Failed transfer marks record FAILED and allows safe retry with the same key")
    void failedTransferAndSafeRetry_succeedsWithoutDuplicateKeyError() {
        String key = "idem-retry-" + UUID.randomUUID();
        TransferRequest request = new TransferRequest(
                SRC_ACCOUNT, DST_ACCOUNT, new BigDecimal("1200.00"), "INR", "Retryable", "REF-007");

        // Simulate transient Account Service failure on first attempt
        AccountDetailsDto dstDto = new AccountDetailsDto(
                DST_ACCOUNT, "XXXX2002", "CUST-2", "other-subject", "SAVINGS", "SAVINGS", "INR", "ACTIVE", Instant.now());
        when(accountServiceClient.validateAccountEligible(DST_ACCOUNT, "INR"))
                .thenThrow(LedgerException.serviceUnavailable("Account Service temporary timeout"))
                .thenReturn(dstDto);

        LedgerException firstEx = assertThrows(LedgerException.class, () ->
                transferService.initiateTransfer(request, CUSTOMER_SUBJECT, key, "corr-1"));
        assertEquals("SERVICE_UNAVAILABLE", firstEx.getErrorCode());

        IdempotencyRecord failedRecord = idempotencyRepository.findByIdempotencyKey(key).orElseThrow();
        assertEquals(ProcessingStatus.FAILED, failedRecord.getProcessingStatus());
        assertEquals(0, transactionRepository.count());
        assertEquals(0, entryRepository.count());

        // Safe retry with same key and same payload
        TransferResponse retryResponse = transferService.initiateTransfer(request, CUSTOMER_SUBJECT, key, "corr-2");
        assertEquals(TransactionStatus.SUCCESS, retryResponse.status());

        assertEquals(1, idempotencyRepository.count());
        IdempotencyRecord completedRecord = idempotencyRepository.findByIdempotencyKey(key).orElseThrow();
        assertEquals(ProcessingStatus.COMPLETED, completedRecord.getProcessingStatus());
        assertEquals(1, transactionRepository.count());
        assertEquals(2, entryRepository.count());
    }

    @Test
    @DisplayName("8. Database rollback during transfer processing does not leave misleading COMPLETED record")
    void databaseRollbackDuringTransfer_doesNotLeaveCompletedRecord() {
        String key = "idem-rollback-" + UUID.randomUUID();
        TransferRequest request = new TransferRequest(
                SRC_ACCOUNT, DST_ACCOUNT, new BigDecimal("800.00"), "INR", "Rollback test", "REF-008");

        doThrow(new DataAccessResourceFailureException("Simulated DB failure during outbox persistence"))
                .when(outboxEventRepository).save(any());

        RuntimeException thrown = assertThrows(RuntimeException.class, () ->
                transferService.initiateTransfer(request, CUSTOMER_SUBJECT, key, "corr-1"));
        assertInstanceOf(DataAccessResourceFailureException.class, thrown.getCause());

        IdempotencyRecord record = idempotencyRepository.findByIdempotencyKey(key).orElseThrow();
        assertNotEquals(ProcessingStatus.COMPLETED, record.getProcessingStatus());
        assertEquals(ProcessingStatus.FAILED, record.getProcessingStatus());
        assertNull(record.getResponseBody());
        assertEquals(0, transactionRepository.count());
        assertEquals(0, entryRepository.count());

        LedgerBalanceSnapshot srcAfter = snapshotRepository.findByAccountId(SRC_ACCOUNT).orElseThrow();
        assertEquals(0, new BigDecimal("50000.0000").compareTo(srcAfter.getLedgerBalance()));
    }
}
