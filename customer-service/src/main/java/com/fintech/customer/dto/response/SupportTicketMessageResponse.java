package com.fintech.customer.dto.response;

import java.time.Instant;
import java.util.UUID;

public record SupportTicketMessageResponse(
        UUID id,
        String senderRole,
        String senderName,
        String body,
        Instant createdAt
) {}
