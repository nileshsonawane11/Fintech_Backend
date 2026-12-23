package com.fintech.notification.event;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fintech.notification.dto.event.NotificationEventPayload;
import com.fintech.notification.dto.event.SupportMessageEvent;
import jakarta.annotation.PreDestroy;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

@Component
public class SupportKafkaEventPublisher {

    private static final Logger log = LoggerFactory.getLogger(SupportKafkaEventPublisher.class);

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final ObjectMapper objectMapper;
    private final String notificationEventsTopic;
    private final String supportMessagesTopic;
    private final ScheduledExecutorService retryExecutor = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "support-kafka-retry");
        t.setDaemon(true);
        return t;
    });

    public SupportKafkaEventPublisher(
            KafkaTemplate<String, String> kafkaTemplate,
            ObjectMapper objectMapper,
            @Value("${app.kafka.topics.notification-events:notification.events.v1}") String notificationEventsTopic,
            @Value("${app.kafka.topics.support-messages:support.messages.v1}") String supportMessagesTopic) {
        this.kafkaTemplate = kafkaTemplate;
        this.objectMapper = objectMapper;
        this.notificationEventsTopic = notificationEventsTopic;
        this.supportMessagesTopic = supportMessagesTopic;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void publishNotification(NotificationEventPayload event) {
        if (event == null || event.recipientId() == null || event.recipientId().isBlank()) {
            return;
        }
        sendAsync(notificationEventsTopic, event.recipientId(), event.eventId(), event.eventType(), event);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void publishSupportMessage(SupportMessageEvent event) {
        if (event == null || event.ticketId() == null || event.ticketId().isBlank()) {
            return;
        }
        sendAsync(supportMessagesTopic, event.ticketId(), event.eventId(), event.eventType(), event);
    }

    private void sendAsync(String topic, String key, String eventId, String eventType, Object payload) {
        final String serialized;
        try {
            serialized = objectMapper.writeValueAsString(payload);
        } catch (Exception ex) {
            log.error("Failed to serialize Kafka event: eventId={}, eventType={}, topic={}, reason={}",
                    eventId, eventType, topic, ex.getMessage());
            return;
        }

        ProducerRecord<String, String> record = new ProducerRecord<>(topic, key, serialized);
        if (eventId != null) {
            record.headers().add("X-Event-Id", eventId.getBytes(StandardCharsets.UTF_8));
        }
        if (eventType != null) {
            record.headers().add("X-Event-Type", eventType.getBytes(StandardCharsets.UTF_8));
        }

        CompletableFuture.runAsync(() -> dispatchWithRetry(record, eventId, eventType, topic, 0));
    }

    private void dispatchWithRetry(ProducerRecord<String, String> record, String eventId,
                                   String eventType, String topic, int attempt) {
        try {
            kafkaTemplate.send(record).whenComplete((result, exception) -> {
                if (exception != null) {
                    scheduleRetry(record, eventId, eventType, topic, attempt, exception.getMessage());
                    return;
                }
                log.debug("Published Kafka event: eventId={}, eventType={}, topic={}, partition={}, offset={}",
                        eventId, eventType,
                        result.getRecordMetadata().topic(),
                        result.getRecordMetadata().partition(),
                        result.getRecordMetadata().offset());
            });
        } catch (Exception ex) {
            scheduleRetry(record, eventId, eventType, topic, attempt, ex.getMessage());
        }
    }

    private void scheduleRetry(ProducerRecord<String, String> record, String eventId,
                               String eventType, String topic, int attempt, String reason) {
        if (retryExecutor.isShutdown()) {
            return;
        }
        int nextAttempt = attempt + 1;
        long delaySec = Math.min(30L, nextAttempt * 5L);
        log.warn("Failed to publish Kafka event (attempt {}, retrying in {}s): eventId={}, eventType={}, topic={}, reason={}",
                nextAttempt, delaySec, eventId, eventType, topic, reason);
        retryExecutor.schedule(() -> dispatchWithRetry(record, eventId, eventType, topic, nextAttempt), delaySec, TimeUnit.SECONDS);
    }

    @PreDestroy
    public void shutdown() {
        retryExecutor.shutdownNow();
    }
}
