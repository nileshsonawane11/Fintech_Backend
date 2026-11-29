package com.fintech.payment.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record UpdateBeneficiaryRequest(
        @NotBlank(message = "Beneficiary name is required")
        @Size(max = 120)
        @Schema(example = "Aarav Sharma")
        String name,

        @Size(min = 6, max = 40)
        @Schema(example = "100020003001")
        String accountNumber,

        @Pattern(regexp = "^[A-Za-z]{4}0[A-Za-z0-9]{6}$", message = "Invalid IFSC format")
        @Schema(example = "FEDG0004521")
        String ifsc,

        @Size(max = 120)
        @Schema(example = "FinEdge Bank")
        String bankName,

        @Size(max = 80)
        @Schema(example = "Aarav Primary")
        String nickname
) {}
