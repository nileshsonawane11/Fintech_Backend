package com.fintech.customer.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ReplySupportTicketRequest(
        @NotBlank(message = "Reply message cannot be empty")
        @Size(max = 2000, message = "Reply cannot exceed 2000 characters")
        String body
) {}
