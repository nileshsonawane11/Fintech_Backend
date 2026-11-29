package com.fintech.account.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CreateBranchRequest(
        @NotBlank(message = "Branch code is required")
        @Size(max = 30, message = "Branch code must be at most 30 characters")
        String branchCode,

        @NotBlank(message = "Branch name is required")
        @Size(max = 150, message = "Branch name must be at most 150 characters")
        String branchName,

        @NotBlank(message = "IFSC code is required")
        @Pattern(regexp = "^[A-Za-z]{4}0[A-Za-z0-9]{6}$", message = "IFSC code must be 11 characters (4 letters, 0, then 6 alphanumeric characters)")
        String ifscCode,

        @NotBlank(message = "City is required")
        @Size(max = 100, message = "City must be at most 100 characters")
        String city,

        @NotBlank(message = "State is required")
        @Size(max = 100, message = "State must be at most 100 characters")
        String state,

        String address,

        @Size(max = 10, message = "Pincode must be at most 10 characters")
        String pincode,

        @Size(max = 30, message = "Phone must be at most 30 characters")
        String phone
) {}
