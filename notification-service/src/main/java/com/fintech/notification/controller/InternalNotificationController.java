package com.fintech.notification.controller;

import com.fintech.notification.dto.event.NotificationEventPayload;
import com.fintech.notification.dto.request.CreateNotificationRequest;
import com.fintech.notification.event.SupportKafkaEventPublisher;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/internal/api/v1/notifications")
public class InternalNotificationController {

    private final SupportKafkaEventPublisher kafkaPublisher;

    public InternalNotificationController(SupportKafkaEventPublisher kafkaPublisher) {
        this.kafkaPublisher = kafkaPublisher;
    }

    @PostMapping
    public ResponseEntity<Map<String, String>> createInternalNotification(
            @Valid @RequestBody CreateNotificationRequest request) {
        String eventId = (request.eventId() != null && !request.eventId().isBlank())
                ? request.eventId()
                : "INT-" + UUID.randomUUID();
        NotificationEventPayload payload = new NotificationEventPayload(
                eventId,
                request.templateCode(),
                "1.0",
                request.recipientId(),
                "internal-api",
                request.referenceId(),
                "INTERNAL",
                request.title(),
                request.body(),
                "SYSTEM",
                "NORMAL",
                request.createdAt() != null ? request.createdAt() : Instant.now(),
                null,
                request.channel(),
                request.targetRole()
        );
        kafkaPublisher.publishNotification(payload);
        return ResponseEntity.accepted().body(Map.of(
                "status", "QUEUED_TO_KAFKA",
                "eventId", eventId
        ));
    }
}
