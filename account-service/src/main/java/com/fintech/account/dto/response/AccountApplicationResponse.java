package com.fintech.account.dto.response;

import com.fintech.account.enums.ApplicationStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record AccountApplicationResponse(
        String accountApplicationId,
        String customerId,
        String productCode,
        ApplicationStatus status,
        Instant estimatedCompletionTime,
        BigDecimal initialFundingAmount,
        String currency,
        Instant submittedAt,
        String rejectionReason,
        UUID branchId,
        String branchName,
        String branch,
        String ifscCode,
        String ifsc
) {
    public AccountApplicationResponse(
            String accountApplicationId,
            String customerId,
            String productCode,
            ApplicationStatus status,
            Instant estimatedCompletionTime,
            BigDecimal initialFundingAmount,
            String currency,
            Instant submittedAt,
            String rejectionReason) {
        this(accountApplicationId, customerId, productCode, status, estimatedCompletionTime,
                initialFundingAmount, currency, submittedAt, rejectionReason,
                null, null, null, null, null);
    }

    public static AccountApplicationResponse ofSummary(
            String accountApplicationId,
            String customerId,
            String productCode,
            ApplicationStatus status,
            Instant estimatedCompletionTime) {
        return new AccountApplicationResponse(
                accountApplicationId, customerId, productCode, status, estimatedCompletionTime,
                null, null, null, null,
                null, null, null, null, null
        );
    }
}
