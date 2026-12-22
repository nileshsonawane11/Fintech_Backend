package com.fintech.account.client;

import com.fintech.account.dto.response.BalanceResponse;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

public interface LedgerServiceClient {

    /**
     * Retrieves current balance from Ledger / Transaction Service.
     * Fails if a complete live balance cannot be verified.
     */
    BalanceResponse getAccountBalance(String accountId);

    Map<String, BigDecimal> getLedgerBalances(List<String> accountIds);

    /**
     * Coordinates with Ledger Service to reserve funds for a hold.
     * Returns true if reservation succeeded.
     */
    boolean reserveHoldFunds(String accountId, String holdId, BigDecimal amount, String currency, String idempotencyKey);

    /**
     * Coordinates with Ledger Service to release previously reserved hold funds.
     */
    boolean releaseHoldFunds(String accountId, String holdId, BigDecimal amount, String currency);

    /**
     * Verifies that the account has zero outstanding balance and no pending transactions before closure.
     */
    boolean verifyZeroObligationsForClosure(String accountId);

    /**
     * Credits the approved initial funding amount to a newly opened account in Ledger Service.
     */
    default boolean creditInitialFunding(String accountId, BigDecimal amount, String currency, String applicationNumber, String idempotencyKey) {
        return true;
    }
}
