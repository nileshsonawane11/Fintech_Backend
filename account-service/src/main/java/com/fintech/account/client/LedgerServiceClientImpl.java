package com.fintech.account.client;

import com.fintech.account.dto.response.BalanceResponse;
import com.fintech.account.exception.AccountException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.client.loadbalancer.LoadBalanced;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.Map;
import java.util.List;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.web.client.RestClientException;

@Component
public class LedgerServiceClientImpl implements LedgerServiceClient {

    private static final Logger log = LoggerFactory.getLogger(LedgerServiceClientImpl.class);

    private final RestClient restClient;
    private final boolean mockLedgerEnabled;
    private final String internalSecretToken;

    public LedgerServiceClientImpl(String ledgerServiceUrl, boolean mockLedgerEnabled) {
        this(RestClient.builder(), ledgerServiceUrl, mockLedgerEnabled, "finbank-internal-secret-token");
    }

    public LedgerServiceClientImpl(RestClient.Builder restClientBuilder, String ledgerServiceIdentifier, boolean mockLedgerEnabled) {
        this(restClientBuilder, ledgerServiceIdentifier, mockLedgerEnabled, "finbank-internal-secret-token");
    }

    @Autowired
    public LedgerServiceClientImpl(
            @LoadBalanced RestClient.Builder restClientBuilder,
            @Value("${app.services.ledger-service.service-id:${app.services.ledger-service.url:LEDGER-TRANSACTION-SERVICE}}") String ledgerServiceIdentifier,
            @Value("${app.services.ledger-service.mock-enabled:false}") boolean mockLedgerEnabled,
            @Value("${security.internal.secret-token:finbank-internal-secret-token}") String internalSecretToken) {
        String baseUrl = ledgerServiceIdentifier.startsWith("http://") || ledgerServiceIdentifier.startsWith("https://")
                ? ledgerServiceIdentifier
                : "http://" + ledgerServiceIdentifier;
        this.restClient = restClientBuilder
                .baseUrl(baseUrl)
                .build();
        this.mockLedgerEnabled = mockLedgerEnabled;
        this.internalSecretToken = internalSecretToken;
    }

    @Override
    public Map<String, BigDecimal> getLedgerBalances(List<String> accountIds) {
        if (accountIds.isEmpty()) return Map.of();
        try {
            Map<String, BigDecimal> result = restClient.post()
                    .uri("/internal/api/v1/accounts/ledger-balances")
                    .header("X-Internal-Service-Secret", internalSecretToken)
                    .body(accountIds)
                    .retrieve()
                    .body(new ParameterizedTypeReference<Map<String, BigDecimal>>() {});
            if (result != null && accountIds.stream().allMatch(id -> result.get(id) != null)) {
                return result;
            }
        } catch (RestClientException ex) {
            log.warn("Batch ledger read failed for {} accounts ({})", accountIds.size(), ex.getClass().getSimpleName());
        }
        throw AccountException.serviceUnavailable("Unable to retrieve all account balances.");
    }

    @Override
    public BalanceResponse getAccountBalance(String accountId) {
        log.debug("Requesting balance from Ledger Service for account: {}", accountId);

        try {
            BalanceResponse balance = restClient.get()
                    .uri("/internal/api/v1/accounts/{accountId}/balance", accountId)
                    .header("X-Internal-Service-Secret", internalSecretToken)
                    .retrieve()
                    .body(BalanceResponse.class);
            if (balance != null && balance.ledgerBalance() != null && balance.availableBalance() != null) {
                return balance;
            }
        } catch (RestClientException ex) {
            log.warn("Ledger read failed ({})", ex.getClass().getSimpleName());
        }
        throw AccountException.serviceUnavailable("Ledger Service is currently unavailable to retrieve live balance.");
    }

    @Override
    public boolean reserveHoldFunds(String accountId, String holdId, BigDecimal amount, String currency, String idempotencyKey) {
        log.info("Requesting hold reservation from Ledger Service: accountId={}, holdId={}, amount={} {}",
                accountId, holdId, amount, currency);

        try {
            Map<String, Object> request = Map.of(
                    "accountId", accountId,
                    "holdId", holdId,
                    "amount", amount,
                    "currency", currency
            );

            restClient.post()
                    .uri("/api/v1/holds/reserve")
                    .header("Idempotency-Key", idempotencyKey)
                    .body(request)
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (Exception ex) {
            log.warn("Ledger service hold reservation call failed: {}. Checking mock fallback configuration.", ex.getMessage());
            if (mockLedgerEnabled) {
                log.info("Ledger mock enabled: hold reservation approved for account {}", accountId);
                return true;
            }
            throw AccountException.serviceUnavailable("Ledger Service rejected or could not process hold reservation: " + ex.getMessage());
        }
    }

    @Override
    public boolean releaseHoldFunds(String accountId, String holdId, BigDecimal amount, String currency) {
        log.info("Requesting hold release from Ledger Service: accountId={}, holdId={}, amount={} {}",
                accountId, holdId, amount, currency);

        try {
            Map<String, Object> request = Map.of(
                    "accountId", accountId,
                    "holdId", holdId,
                    "amount", amount,
                    "currency", currency
            );

            restClient.post()
                    .uri("/api/v1/holds/release")
                    .body(request)
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (Exception ex) {
            log.warn("Ledger service hold release call failed: {}. Checking mock fallback configuration.", ex.getMessage());
            if (mockLedgerEnabled) {
                log.info("Ledger mock enabled: hold release approved for account {}", accountId);
                return true;
            }
            throw AccountException.serviceUnavailable("Ledger Service could not process hold release: " + ex.getMessage());
        }
    }

    @Override
    public boolean verifyZeroObligationsForClosure(String accountId) {
        log.info("Verifying account closure eligibility with Ledger Service for account: {}", accountId);

        try {
            BalanceResponse balance = getAccountBalance(accountId);
            return balance.ledgerBalance().signum() == 0 && balance.availableBalance().signum() == 0;
        } catch (AccountException ex) {
            throw AccountException.unprocessable("ACCOUNT_OBLIGATIONS_UNVERIFIED",
                    "Cannot close account: unable to verify zero financial obligations with Ledger Service.");
        }
    }

    @Override
    public boolean creditInitialFunding(String accountId, BigDecimal amount, String currency, String applicationNumber, String idempotencyKey) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            return true;
        }
        String resolvedCurrency = (currency != null && !currency.isBlank()) ? currency : "INR";
        String debitSystemAccount = "SYSTEM-CASH-" + resolvedCurrency.toUpperCase();
        log.info("Crediting initial funding to Ledger Service: accountId={}, amount={} {}, appNumber={}",
                accountId, amount, resolvedCurrency, applicationNumber);

        try {
            Map<String, Object> request = Map.of(
                    "transactionType", "DEPOSIT",
                    "debitAccountId", debitSystemAccount,
                    "creditAccountId", accountId,
                    "amount", amount,
                    "currency", resolvedCurrency,
                    "narrative", "Initial funding deposit on account opening (" + applicationNumber + ")",
                    "referenceNumber", applicationNumber
            );

            restClient.post()
                    .uri("/internal/api/v1/ledger/postings")
                    .header("X-Internal-Service-Secret", internalSecretToken)
                    .header("Idempotency-Key", idempotencyKey != null ? idempotencyKey : "INIT-FUND-" + applicationNumber)
                    .body(request)
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (Exception ex) {
            log.error("Failed to credit initial funding to Ledger Service for account {}: {}", accountId, ex.getMessage());
            if (mockLedgerEnabled) {
                log.warn("Ledger mock enabled: initial funding credit bypassed for account {}", accountId);
                return false;
            }
            throw AccountException.serviceUnavailable("Ledger Service could not credit initial funding: " + ex.getMessage());
        }
    }
}
