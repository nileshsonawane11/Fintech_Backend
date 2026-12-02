package com.fintech.notification.dto.response;

import java.time.Instant;
import java.util.List;

public class SupportTicketResponse {

    private String id;
    private String ticketId;
    private String customerId;
    private String status;
    private String category;
    private String subject;
    private String description;
    private String relatedPaymentId;
    private String transactionRef;
    private Instant createdAt;
    private Instant updatedAt;
    private List<ReplyItem> messages;

    public SupportTicketResponse() {
    }

    public SupportTicketResponse(String ticketId, String status, String category, Instant createdAt) {
        this.id = ticketId;
        this.ticketId = ticketId;
        this.status = status;
        this.category = category;
        this.createdAt = createdAt;
        this.updatedAt = createdAt;
        this.messages = List.of();
    }

    public record ReplyItem(
            String id,
            String from,
            String actorRole,
            String actor,
            String body,
            Instant createdAt,
            Instant at
    ) {}

    public String getId() { return id != null ? id : ticketId; }
    public void setId(String id) { this.id = id; }

    public String getTicketId() { return ticketId; }
    public void setTicketId(String ticketId) { this.ticketId = ticketId; }

    public String getCustomerId() { return customerId; }
    public void setCustomerId(String customerId) { this.customerId = customerId; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getSubject() { return subject; }
    public void setSubject(String subject) { this.subject = subject; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getRelatedPaymentId() { return relatedPaymentId; }
    public void setRelatedPaymentId(String relatedPaymentId) { this.relatedPaymentId = relatedPaymentId; }

    public String getTransactionRef() { return transactionRef != null ? transactionRef : relatedPaymentId; }
    public void setTransactionRef(String transactionRef) { this.transactionRef = transactionRef; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public Instant getUpdatedAt() { return updatedAt != null ? updatedAt : createdAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }

    public List<ReplyItem> getMessages() { return messages != null ? messages : List.of(); }
    public void setMessages(List<ReplyItem> messages) { this.messages = messages; }
}
