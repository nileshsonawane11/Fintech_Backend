package com.fintech.account.dto.response;

import com.fintech.account.enums.BranchStatus;
import java.util.UUID;

public record IfscVerificationResponse(
        boolean valid,
        boolean finEdgeBranch,
        boolean active,
        UUID branchId,
        String branchCode,
        String branchName,
        String ifscCode,
        String city,
        String state,
        BranchStatus status,
        String message
) {}
