package com.fintech.customer.dto.request;

import jakarta.validation.constraints.Size;

public record ReopenSupportTicketRequest(
        @Size(max = 1000)
        String reason
) {}
