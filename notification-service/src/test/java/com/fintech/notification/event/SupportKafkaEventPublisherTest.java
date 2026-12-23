package com.fintech.notification.event;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.fintech.notification.dto.event.NotificationEventPayload;
import com.fintech.notification.dto.event.SupportMessageEvent;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.kafka.core.KafkaTemplate;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SupportKafkaEventPublisherTest {

    @Test
    @SuppressWarnings("unchecked")
    void publishesNotificationAndSupportMessageToKafkaTopics() {
        KafkaTemplate<String, String> kafkaTemplate = mock(KafkaTemplate.class);
        when(kafkaTemplate.send(any(ProducerRecord.class))).thenReturn(new CompletableFuture<>());

        ObjectMapper mapper = new ObjectMapper();
        mapper.registerModule(new JavaTimeModule());
        mapper.disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

        SupportKafkaEventPublisher publisher = new SupportKafkaEventPublisher(
                kafkaTemplate,
                mapper,
                "notification.events.v1",
                "support.messages.v1"
        );

        NotificationEventPayload notif = new NotificationEventPayload(
                "NOTIF-1",
                "SUPPORT_MESSAGE_RECEIVED",
                "1.0",
                "cust-1",
                "notification-service",
                "TCK-100001",
                "SUPPORT_TICKET",
                "New Reply",
                "FinEdge Support: Checking this now.",
                "SUPPORT",
                "NORMAL",
                Instant.now(),
                Map.of("ticketId", "TCK-100001"),
                "IN_APP",
                "CUSTOMER"
        );

        SupportMessageEvent msg = new SupportMessageEvent(
                "MSG-1",
                "SUPPORT_MESSAGE_RECEIVED",
                "1.0",
                "TCK-100001",
                "cust-1",
                "STAFF",
                "FinEdge Support",
                "Missing entry",
                "Checking this now.",
                "IN_PROGRESS",
                null,
                Instant.now()
        );

        publisher.publishNotification(notif);
        publisher.publishSupportMessage(msg);

        ArgumentCaptor<ProducerRecord<String, String>> captor = ArgumentCaptor.forClass(ProducerRecord.class);
        verify(kafkaTemplate, timeout(2000).times(2)).send(captor.capture());

        var records = captor.getAllValues();
        assertTrue(records.stream().anyMatch(r ->
                "notification.events.v1".equals(r.topic())
                        && "cust-1".equals(r.key())
                        && r.value().contains("SUPPORT_MESSAGE_RECEIVED")));
        assertTrue(records.stream().anyMatch(r ->
                "support.messages.v1".equals(r.topic())
                        && "TCK-100001".equals(r.key())
                        && r.value().contains("Checking this now.")));
        assertEquals(2, records.size());
    }
}
