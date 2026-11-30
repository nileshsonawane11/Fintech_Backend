package com.fintech.account.dto.response;

import com.fintech.account.enums.AccountStatus;
import com.fintech.account.enums.AccountType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record AccountResponse(
        String accountId,
        String accountNumber,
        AccountType accountType,
        String productCode,
        AccountStatus status,
        String currency,
        Instant openedAt,
        BigDecimal balance,
        UUID branchId,
        String branchName,
        String branch,
        String ifscCode,
        String ifsc
) {
    public AccountResponse(
            String accountId,
            String accountNumber,
            AccountType accountType,
            String productCode,
            AccountStatus status,
            String currency,
            Instant openedAt,
            BigDecimal balance,
            UUID branchId,
            String branchName,
            String branch,
            String ifsc) {
        this(accountId, accountNumber, accountType, productCode, status, currency, openedAt,
                balance, branchId, branchName, branch, null, ifsc);
    }
}
