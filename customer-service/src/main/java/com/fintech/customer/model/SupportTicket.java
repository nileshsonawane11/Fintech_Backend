package com.fintech.customer.model;

import com.fintech.customer.model.support.SupportTicketPriority;
import com.fintech.customer.model.support.SupportTicketStatus;
import jakarta.persistence.*;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "support_tickets")
public class SupportTicket {

    @Id
    private UUID id;

    @Column(name = "ticket_number", nullable = false, unique = true, length = 32)
    private String ticketNumber;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "customer_profile_id", nullable = false)
    private CustomerProfile customerProfile;

    @Column(name = "category", nullable = false, length = 64)
    private String category;

    @Enumerated(EnumType.STRING)
    @Column(name = "priority", nullable = false, length = 20)
    private SupportTicketPriority priority = SupportTicketPriority.MEDIUM;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 32)
    private SupportTicketStatus status = SupportTicketStatus.OPEN;

    @Column(name = "subject", nullable = false, length = 255)
    private String subject;

    @Column(name = "description", nullable = false, columnDefinition = "TEXT")
    private String description;

    @Column(name = "related_transaction_ref", length = 100)
    private String relatedTransactionRef;

    @Column(name = "sla_due_at")
    private Instant slaDueAt;

    @Column(name = "resolved_at")
    private Instant resolvedAt;

    @Column(name = "closed_at")
    private Instant closedAt;

    @Column(name = "satisfaction_rating")
    private Short satisfactionRating;

    @Column(name = "satisfaction_feedback", length = 500)
    private String satisfactionFeedback;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    private long version;

    @OneToMany(mappedBy = "ticket", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("createdAt ASC")
    private List<SupportTicketMessage> messages = new ArrayList<>();

    protected SupportTicket() {}

    @PrePersist
    void onCreate() {
        if (id == null) id = UUID.randomUUID();
        Instant now = Instant.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    public static SupportTicket create(
            String ticketNumber,
            CustomerProfile customerProfile,
            String category,
            SupportTicketPriority priority,
            String subject,
            String description,
            String relatedTransactionRef
    ) {
        SupportTicket ticket = new SupportTicket();
        ticket.id = UUID.randomUUID();
        ticket.ticketNumber = ticketNumber;
        ticket.customerProfile = customerProfile;
        ticket.category = category;
        ticket.priority = priority != null ? priority : SupportTicketPriority.MEDIUM;
        ticket.status = SupportTicketStatus.OPEN;
        ticket.subject = subject;
        ticket.description = description;
        ticket.relatedTransactionRef = relatedTransactionRef;
        Instant now = Instant.now();
        ticket.createdAt = now;
        ticket.updatedAt = now;
        ticket.slaDueAt = now.plus(Duration.ofHours(ticket.priority.getSlaHours()));
        return ticket;
    }

    public void addMessage(SupportTicketMessage message) {
        messages.add(message);
        message.setTicket(this);
        this.updatedAt = Instant.now();
    }

    public void markClosed() {
        Instant now = Instant.now();
        this.status = SupportTicketStatus.CLOSED;
        if (this.resolvedAt == null) {
            this.resolvedAt = now;
        }
        this.closedAt = now;
        this.updatedAt = now;
    }

    public void reopen() {
        this.status = SupportTicketStatus.OPEN;
        this.closedAt = null;
        this.resolvedAt = null;
        Instant now = Instant.now();
        this.slaDueAt = now.plus(Duration.ofHours(this.priority.getSlaHours()));
        this.updatedAt = now;
    }

    public void recordCustomerReply() {
        if (this.status == SupportTicketStatus.WAITING_ON_CUSTOMER) {
            this.status = SupportTicketStatus.IN_PROGRESS;
        }
        this.updatedAt = Instant.now();
    }

    public void recordStaffReply(SupportTicketStatus nextStatus) {
        if (nextStatus != null) {
            updateStatus(nextStatus);
        } else if (this.status == SupportTicketStatus.OPEN) {
            this.status = SupportTicketStatus.IN_PROGRESS;
            this.updatedAt = Instant.now();
        } else {
            this.updatedAt = Instant.now();
        }
    }

    public void updateStatus(SupportTicketStatus newStatus) {
        if (newStatus == null) return;
        Instant now = Instant.now();
        this.status = newStatus;
        switch (newStatus) {
            case RESOLVED -> {
                if (this.resolvedAt == null) this.resolvedAt = now;
                this.closedAt = null;
            }
            case CLOSED -> {
                if (this.resolvedAt == null) this.resolvedAt = now;
                if (this.closedAt == null) this.closedAt = now;
            }
            case OPEN, IN_PROGRESS, WAITING_ON_CUSTOMER -> {
                this.resolvedAt = null;
                this.closedAt = null;
            }
        }
        this.updatedAt = now;
    }

    public void recordFeedback(short rating, String feedback) {
        this.satisfactionRating = rating;
        this.satisfactionFeedback = feedback;
        this.updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public String getTicketNumber() { return ticketNumber; }
    public CustomerProfile getCustomerProfile() { return customerProfile; }
    public String getCategory() { return category; }
    public SupportTicketPriority getPriority() { return priority; }
    public SupportTicketStatus getStatus() { return status; }
    public String getSubject() { return subject; }
    public String getDescription() { return description; }
    public String getRelatedTransactionRef() { return relatedTransactionRef; }
    public Instant getSlaDueAt() { return slaDueAt; }
    public Instant getResolvedAt() { return resolvedAt; }
    public Instant getClosedAt() { return closedAt; }
    public Short getSatisfactionRating() { return satisfactionRating; }
    public String getSatisfactionFeedback() { return satisfactionFeedback; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public List<SupportTicketMessage> getMessages() { return messages; }
}
