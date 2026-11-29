package com.fintech.account.dto.response;

import com.fintech.account.enums.AccountStatus;
import com.fintech.account.enums.AccountType;
import java.time.Instant;
import java.util.UUID;

public record AccountDetailResponse(
        String accountId,
        String accountNumber,
        AccountType accountType,
        String productCode,
        AccountStatus status,
        String currency,
        Instant openedAt,
        BalanceResponse balance,
        UUID branchId,
        String branchName,
        String branch,
        String ifscCode,
        String ifsc
) {
    public AccountDetailResponse(
            String accountId,
            String accountNumber,
            AccountType accountType,
            String productCode,
            AccountStatus status,
            String currency,
            Instant openedAt,
            BalanceResponse balance) {
        this(accountId, accountNumber, accountType, productCode, status, currency, openedAt, balance,
                null, null, null, null, null);
    }
}
