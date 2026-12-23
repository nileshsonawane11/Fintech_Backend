package com.fintech.notification.service;

import com.fintech.notification.dto.event.NotificationEventPayload;
import com.fintech.notification.dto.event.SupportMessageEvent;
import com.fintech.notification.dto.request.CreateSupportTicketRequest;
import com.fintech.notification.dto.request.SupportTicketReplyRequest;
import com.fintech.notification.dto.response.SupportTicketResponse;
import com.fintech.notification.entity.SupportTicket;
import com.fintech.notification.entity.SupportTicketReply;
import com.fintech.notification.exception.ApiException;
import com.fintech.notification.repository.SupportTicketReplyRepository;
import com.fintech.notification.repository.SupportTicketRepository;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.Collectors;

@Service
@Transactional
public class SupportTicketService {

    private static final String SOURCE_SERVICE = "notification-service";
    private static final Set<String> ALLOWED_STATUSES = Set.of("OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED");

    private final SupportTicketRepository supportTicketRepository;
    private final SupportTicketReplyRepository replyRepository;
    private final ApplicationEventPublisher eventPublisher;

    public SupportTicketService(
            SupportTicketRepository supportTicketRepository,
            SupportTicketReplyRepository replyRepository,
            ApplicationEventPublisher eventPublisher) {
        this.supportTicketRepository = supportTicketRepository;
        this.replyRepository = replyRepository;
        this.eventPublisher = eventPublisher;
    }

    public SupportTicketResponse createTicket(String customerId, CreateSupportTicketRequest request) {
        String ticketId = generateTicketId();

        SupportTicket ticket = new SupportTicket();
        ticket.setId(UUID.randomUUID().toString());
        ticket.setTicketId(ticketId);
        ticket.setCustomerId(customerId);
        ticket.setCategory(request.getCategory());
        ticket.setSubject(request.getSubject());
        ticket.setDescription(request.getDescription());
        ticket.setRelatedPaymentId(request.getRelatedPaymentId());
        ticket.setStatus("OPEN");
        ticket.setCreatedAt(Instant.now());

        supportTicketRepository.save(ticket);

        publishSupportEvents(
                "SUPPORT_TICKET_CREATED",
                ticket,
                "CUSTOMER",
                "Customer",
                request.getDescription(),
                "ROLE:OPERATIONS",
                "OPERATIONS",
                "New Support Ticket " + ticketId,
                "New " + request.getCategory() + " ticket: " + request.getSubject()
        );

        return toResponse(ticket, List.of());
    }

    @Transactional(readOnly = true)
    public List<SupportTicketResponse> listMyTickets(String customerId) {
        return toResponses(supportTicketRepository.findAllByCustomerIdOrderByCreatedAtDesc(customerId));
    }

    @Transactional(readOnly = true)
    public List<SupportTicketResponse> listAllTickets() {
        return toResponses(supportTicketRepository.findAllByOrderByCreatedAtDesc());
    }

    public SupportTicketResponse replyToTicket(
            String ticketId,
            String customerId,
            boolean isOps,
            SupportTicketReplyRequest request) {
        SupportTicket ticket = findTicket(ticketId);
        if (!isOps && !ticket.getCustomerId().equals(customerId)) {
            throw new ApiException("FORBIDDEN", "You can only reply to your own support tickets.", HttpStatus.FORBIDDEN);
        }

        SupportTicketReply reply = new SupportTicketReply();
        reply.setId(UUID.randomUUID().toString());
        reply.setTicketId(ticket.getTicketId());
        String role = isOps ? (request.from() != null ? request.from() : "STAFF") : "CUSTOMER";
        reply.setSenderRole(role);
        reply.setActorName(request.actor() != null && !request.actor().isBlank()
                ? request.actor().trim()
                : (isOps ? "FinEdge Support" : "Customer"));
        reply.setBody(request.body().trim());
        reply.setCreatedAt(Instant.now());
        replyRepository.save(reply);

        if (isOps && "OPEN".equalsIgnoreCase(ticket.getStatus())) {
            ticket.setStatus("IN_PROGRESS");
            supportTicketRepository.save(ticket);
        }

        List<SupportTicketReply> replies = replyRepository.findAllByTicketIdOrderByCreatedAtAsc(ticket.getTicketId());

        String recipientId = isOps ? ticket.getCustomerId() : "ROLE:OPERATIONS";
        String targetRole = isOps ? "CUSTOMER" : "OPERATIONS";
        String notifTitle = isOps
                ? "New Reply on Ticket " + ticket.getTicketId()
                : "Customer Reply on Ticket " + ticket.getTicketId();
        publishSupportEvents(
                "SUPPORT_MESSAGE_RECEIVED",
                ticket,
                role,
                reply.getActorName(),
                reply.getBody(),
                recipientId,
                targetRole,
                notifTitle,
                reply.getActorName() + ": " + reply.getBody()
        );

        return toResponse(ticket, replies);
    }

    public SupportTicketResponse updateStatus(String ticketId, String status) {
        String normalized = status == null ? "" : status.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_STATUSES.contains(normalized)) {
            throw new ApiException("INVALID_STATUS", "Unsupported ticket status: " + status, HttpStatus.BAD_REQUEST);
        }
        SupportTicket ticket = findTicket(ticketId);
        ticket.setStatus(normalized);
        supportTicketRepository.save(ticket);

        publishSupportEvents(
                "SUPPORT_TICKET_STATUS_UPDATED",
                ticket,
                "STAFF",
                "FinEdge Support",
                "Ticket status updated to " + normalized,
                ticket.getCustomerId(),
                "CUSTOMER",
                "Ticket " + ticket.getTicketId() + " " + normalized,
                "Your support ticket \"" + ticket.getSubject() + "\" is now " + normalized + "."
        );

        List<SupportTicketReply> replies = replyRepository.findAllByTicketIdOrderByCreatedAtAsc(ticket.getTicketId());
        return toResponse(ticket, replies);
    }

    private SupportTicket findTicket(String ticketId) {
        return supportTicketRepository.findByTicketId(ticketId)
                .or(() -> supportTicketRepository.findById(ticketId))
                .orElseThrow(() -> new ApiException(
                        "TICKET_NOT_FOUND",
                        "Support ticket not found: " + ticketId,
                        HttpStatus.NOT_FOUND));
    }

    private List<SupportTicketResponse> toResponses(List<SupportTicket> tickets) {
        if (tickets.isEmpty()) {
            return List.of();
        }
        List<String> ticketIds = tickets.stream().map(SupportTicket::getTicketId).toList();
        Map<String, List<SupportTicketReply>> byTicket = replyRepository
                .findAllByTicketIdInOrderByCreatedAtAsc(ticketIds)
                .stream()
                .collect(Collectors.groupingBy(SupportTicketReply::getTicketId));
        return tickets.stream()
                .map(t -> toResponse(t, byTicket.getOrDefault(t.getTicketId(), List.of())))
                .toList();
    }

    private SupportTicketResponse toResponse(SupportTicket ticket, List<SupportTicketReply> replies) {
        SupportTicketResponse dto = new SupportTicketResponse(
                ticket.getTicketId(),
                ticket.getStatus(),
                ticket.getCategory(),
                ticket.getCreatedAt()
        );
        dto.setId(ticket.getTicketId());
        dto.setCustomerId(ticket.getCustomerId());
        dto.setSubject(ticket.getSubject());
        dto.setDescription(ticket.getDescription());
        dto.setRelatedPaymentId(ticket.getRelatedPaymentId());
        dto.setTransactionRef(ticket.getRelatedPaymentId());
        Instant lastAt = replies.isEmpty() ? ticket.getCreatedAt() : replies.get(replies.size() - 1).getCreatedAt();
        dto.setUpdatedAt(lastAt);
        dto.setMessages(replies.stream()
                .map(r -> new SupportTicketResponse.ReplyItem(
                        r.getId(),
                        r.getSenderRole(),
                        r.getSenderRole(),
                        r.getActorName(),
                        r.getBody(),
                        r.getCreatedAt(),
                        r.getCreatedAt()))
                .toList());
        return dto;
    }

    private void publishSupportEvents(
            String eventType,
            SupportTicket ticket,
            String senderRole,
            String actorName,
            String messageBody,
            String recipientId,
            String targetRole,
            String notificationTitle,
            String notificationMessage) {
        Instant now = Instant.now();
        eventPublisher.publishEvent(new SupportMessageEvent(
                "MSG-" + UUID.randomUUID(),
                eventType,
                "1.0",
                ticket.getTicketId(),
                ticket.getCustomerId(),
                senderRole,
                actorName,
                ticket.getSubject(),
                messageBody,
                ticket.getStatus(),
                ticket.getRelatedPaymentId(),
                now
        ));
        eventPublisher.publishEvent(new NotificationEventPayload(
                "NOTIF-" + UUID.randomUUID(),
                eventType,
                "1.0",
                recipientId,
                SOURCE_SERVICE,
                ticket.getTicketId(),
                "SUPPORT_TICKET",
                notificationTitle,
                notificationMessage,
                "SUPPORT",
                "NORMAL",
                now,
                Map.of("ticketId", ticket.getTicketId(), "status", ticket.getStatus()),
                "IN_APP",
                targetRole
        ));
    }

    private String generateTicketId() {
        int number = ThreadLocalRandom.current().nextInt(100000, 999999);
        return "TCK-" + number;
    }
}
