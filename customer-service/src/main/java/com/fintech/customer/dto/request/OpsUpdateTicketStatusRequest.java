package com.fintech.customer.dto.request;

import com.fintech.customer.model.support.SupportTicketStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record OpsUpdateTicketStatusRequest(
        @NotNull(message = "Status is required")
        SupportTicketStatus status,

        @Size(max = 500)
        String note
) {}
