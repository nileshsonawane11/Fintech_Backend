package com.fintech.payment.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record AddBeneficiaryRequest(
        @NotBlank(message = "Beneficiary name is required")
        @Size(max = 120)
        @Schema(example = "Aarav Sharma")
        String name,

        @NotBlank(message = "Account number is required")
        @Size(min = 6, max = 40)
        @Schema(example = "100020003001")
        String accountNumber,

        @NotBlank(message = "IFSC is required")
        @Pattern(regexp = "^[A-Za-z]{4}0[A-Za-z0-9]{6}$", message = "Invalid IFSC format")
        @Schema(example = "FEDG0004521")
        String ifsc,

        @NotBlank(message = "Bank name is required")
        @Size(max = 120)
        @Schema(example = "FinEdge Bank")
        String bankName,

        @Size(max = 80)
        @Schema(example = "Aarav Savings")
        String nickname
) {}
