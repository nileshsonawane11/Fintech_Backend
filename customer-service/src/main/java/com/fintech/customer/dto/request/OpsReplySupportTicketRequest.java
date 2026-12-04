package com.fintech.customer.dto.request;

import com.fintech.customer.model.support.SupportTicketStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record OpsReplySupportTicketRequest(
        @NotBlank(message = "Reply body is required")
        @Size(max = 2000, message = "Reply must not exceed 2000 characters")
        String body,

        @Size(max = 150)
        String actor,

        @Size(max = 64)
        String actorRole,

        SupportTicketStatus status
) {}
