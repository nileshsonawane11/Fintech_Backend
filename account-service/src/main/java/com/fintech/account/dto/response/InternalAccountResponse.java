package com.fintech.account.dto.response;

import com.fintech.account.enums.AccountStatus;
import com.fintech.account.enums.AccountType;

import java.time.Instant;
import java.util.UUID;

public record InternalAccountResponse(
        String accountId,
        String accountNumberMasked,
        String customerId,
        String identitySubject,
        AccountType accountType,
        String productCode,
        AccountStatus status,
        String currency,
        Instant openedAt,
        UUID branchId,
        String branchName,
        String ifscCode
) {
    public InternalAccountResponse(
            String accountId,
            String accountNumberMasked,
            String customerId,
            String identitySubject,
            AccountType accountType,
            String productCode,
            AccountStatus status,
            String currency,
            Instant openedAt) {
        this(accountId, accountNumberMasked, customerId, identitySubject, accountType, productCode, status, currency, openedAt,
                null, null, null);
    }
}
