package com.fintech.payment.dto.response;

import java.time.Instant;

public record BeneficiaryResponse(
        String id,
        String beneficiaryId,
        String name,
        String nickname,
        String accountNumber,
        String beneficiaryAccountId,
        String ifsc,
        String bankName,
        String accountType,
        String currency,
        String status,
        boolean verified,
        Instant createdAt,
        Instant updatedAt
) {}
