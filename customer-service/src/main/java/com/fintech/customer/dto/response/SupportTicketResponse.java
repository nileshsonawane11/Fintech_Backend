package com.fintech.customer.dto.response;

import java.time.Instant;
import java.util.List;

public record SupportTicketResponse(
        String id,
        String ticketNumber,
        String customerId,
        String customerName,
        String customerEmail,
        String category,
        String priority,
        String status,
        String subject,
        String description,
        String relatedTransactionRef,
        Instant slaDueAt,
        Instant resolvedAt,
        Instant closedAt,
        Short satisfactionRating,
        String satisfactionFeedback,
        Instant createdAt,
        Instant updatedAt,
        List<SupportTicketMessageResponse> messages
) {}
