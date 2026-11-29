package com.fintech.account.dto.response;

import com.fintech.account.enums.BranchStatus;
import java.time.Instant;
import java.util.UUID;

public record BranchResponse(
        UUID id,
        String branchCode,
        String branchName,
        String ifscCode,
        String city,
        String state,
        String address,
        String pincode,
        String phone,
        BranchStatus status,
        long accountCount,
        Instant createdAt,
        Instant updatedAt
) {}
