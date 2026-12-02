package com.fintech.notification.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SupportTicketReplyRequest(
        @NotBlank(message = "Reply body is required")
        @Size(max = 2000, message = "Reply cannot exceed 2000 characters")
        String body,
        String from,
        String actor,
        String actorRole
) {
}
