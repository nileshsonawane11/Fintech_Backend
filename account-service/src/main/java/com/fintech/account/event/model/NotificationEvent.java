package com.fintech.account.event.model;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record NotificationEvent(
        String eventId,
        String eventType,
        String eventVersion,
        String recipientId,
        String sourceService,
        String aggregateId,
        String aggregateType,
        String title,
        String message,
        String category,
        String priority,
        Instant timestamp,
        Map<String, Object> metadata,
        String channel,
        String targetRole
) {
    public static NotificationEvent of(
            String eventType,
            String recipientId,
            String aggregateId,
            String aggregateType,
            String title,
            String message,
            String category,
            String priority,
            Map<String, Object> metadata) {
        return of(eventType, recipientId, aggregateId, aggregateType, title, message, category, priority, metadata, "CUSTOMER");
    }

    public static NotificationEvent of(
            String eventType,
            String recipientId,
            String aggregateId,
            String aggregateType,
            String title,
            String message,
            String category,
            String priority,
            Map<String, Object> metadata,
            String targetRole) {
        return new NotificationEvent(
                "ACC-NOTIF-" + UUID.randomUUID(),
                eventType,
                "1.0",
                recipientId,
                "account-service",
                aggregateId,
                aggregateType,
                title,
                message,
                category,
                priority,
                Instant.now(),
                metadata,
                "IN_APP",
                targetRole != null && !targetRole.isBlank() ? targetRole : "CUSTOMER"
        );
    }
}
