package com.fintech.customer.model;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "support_ticket_messages")
public class SupportTicketMessage {

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "ticket_id", nullable = false)
    private SupportTicket ticket;

    @Column(name = "sender_role", nullable = false, length = 32)
    private String senderRole;

    @Column(name = "sender_name", nullable = false, length = 150)
    private String senderName;

    @Column(name = "sender_subject", length = 150)
    private String senderSubject;

    @Column(name = "body", nullable = false, columnDefinition = "TEXT")
    private String body;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected SupportTicketMessage() {}

    @PrePersist
    void onCreate() {
        if (id == null) id = UUID.randomUUID();
        if (createdAt == null) createdAt = Instant.now();
    }

    public static SupportTicketMessage create(
            String senderRole,
            String senderName,
            String senderSubject,
            String body
    ) {
        SupportTicketMessage message = new SupportTicketMessage();
        message.id = UUID.randomUUID();
        message.senderRole = senderRole;
        message.senderName = senderName;
        message.senderSubject = senderSubject;
        message.body = body;
        message.createdAt = Instant.now();
        return message;
    }

    void setTicket(SupportTicket ticket) {
        this.ticket = ticket;
    }

    public UUID getId() { return id; }
    public String getSenderRole() { return senderRole; }
    public String getSenderName() { return senderName; }
    public String getSenderSubject() { return senderSubject; }
    public String getBody() { return body; }
    public Instant getCreatedAt() { return createdAt; }
}
