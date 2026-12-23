package com.fintech.notification.dto.event;

import java.time.Instant;

public record SupportMessageEvent(
        String eventId,
        String eventType,
        String eventVersion,
        String ticketId,
        String customerId,
        String senderRole,
        String actorName,
        String subject,
        String messageBody,
        String status,
        String relatedPaymentId,
        Instant timestamp
) {
}
