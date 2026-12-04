package com.fintech.customer.service;

import com.fintech.customer.dto.request.CreateSupportTicketRequest;
import com.fintech.customer.dto.request.OpsReplySupportTicketRequest;
import com.fintech.customer.dto.request.OpsUpdateTicketStatusRequest;
import com.fintech.customer.dto.request.ReopenSupportTicketRequest;
import com.fintech.customer.dto.request.ReplySupportTicketRequest;
import com.fintech.customer.dto.request.SupportFeedbackRequest;
import com.fintech.customer.dto.response.SupportSummaryResponse;
import com.fintech.customer.dto.response.SupportTicketMessageResponse;
import com.fintech.customer.dto.response.SupportTicketResponse;
import com.fintech.customer.exception.ApiException;
import com.fintech.customer.model.CustomerProfile;
import com.fintech.customer.model.SupportTicket;
import com.fintech.customer.model.SupportTicketMessage;
import com.fintech.customer.model.support.SupportTicketPriority;
import com.fintech.customer.model.support.SupportTicketStatus;
import com.fintech.customer.repository.CustomerProfileRepository;
import com.fintech.customer.repository.SupportTicketRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class SupportTicketService {

    private final SupportTicketRepository ticketRepository;
    private final CustomerProfileRepository profileRepository;

    public SupportTicketService(
            SupportTicketRepository ticketRepository,
            CustomerProfileRepository profileRepository
    ) {
        this.ticketRepository = ticketRepository;
        this.profileRepository = profileRepository;
    }

    @Transactional(readOnly = true)
    public List<SupportTicketResponse> listTickets(
            String identitySubject,
            String statusFilter,
            String categoryFilter,
            String query
    ) {
        List<SupportTicket> all = ticketRepository
                .findAllByCustomerProfile_IdentitySubjectOrderByUpdatedAtDesc(identitySubject);

        String normalizedStatus = statusFilter != null ? statusFilter.trim().toUpperCase(Locale.ROOT) : "";
        String normalizedCategory = categoryFilter != null ? categoryFilter.trim().toUpperCase(Locale.ROOT) : "";
        String normalizedQuery = query != null ? query.trim().toLowerCase(Locale.ROOT) : "";

        return all.stream()
                .filter(t -> normalizedStatus.isEmpty() || "ALL".equals(normalizedStatus)
                        || t.getStatus().name().equals(normalizedStatus))
                .filter(t -> normalizedCategory.isEmpty() || "ALL".equals(normalizedCategory)
                        || t.getCategory().equalsIgnoreCase(normalizedCategory))
                .filter(t -> normalizedQuery.isEmpty() || matchesQuery(t, normalizedQuery))
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public SupportSummaryResponse getSummary(String identitySubject) {
        List<SupportTicket> all = ticketRepository
                .findAllByCustomerProfile_IdentitySubjectOrderByUpdatedAtDesc(identitySubject);

        long open = 0;
        long inProgress = 0;
        long waitingOnCustomer = 0;
        long resolved = 0;
        long closed = 0;

        for (SupportTicket t : all) {
            switch (t.getStatus()) {
                case OPEN -> open++;
                case IN_PROGRESS -> inProgress++;
                case WAITING_ON_CUSTOMER -> waitingOnCustomer++;
                case RESOLVED -> resolved++;
                case CLOSED -> closed++;
            }
        }

        return new SupportSummaryResponse(
                all.size(), open, inProgress, waitingOnCustomer, resolved, closed
        );
    }

    @Transactional(readOnly = true)
    public SupportTicketResponse getTicket(String identitySubject, String ticketNumber) {
        return toResponse(findOwnedTicket(identitySubject, ticketNumber));
    }

    @Transactional
    public SupportTicketResponse createTicket(String identitySubject, CreateSupportTicketRequest request) {
        CustomerProfile profile = getOrCreateProfile(identitySubject);

        String ticketNumber = "SUP-" + UUID.randomUUID().toString()
                .replace("-", "")
                .substring(0, 8)
                .toUpperCase(Locale.ROOT);

        SupportTicketPriority priority = request.priority() != null
                ? request.priority()
                : SupportTicketPriority.MEDIUM;

        String cleanRef = request.relatedTransactionRef() != null && !request.relatedTransactionRef().isBlank()
                ? request.relatedTransactionRef().trim()
                : null;

        SupportTicket ticket = SupportTicket.create(
                ticketNumber,
                profile,
                request.category().trim().toUpperCase(Locale.ROOT),
                priority,
                request.subject().trim(),
                request.description().trim(),
                cleanRef
        );

        String customerName = profile.getFullName() != null && !profile.getFullName().isBlank()
                ? profile.getFullName()
                : "You";

        ticket.addMessage(SupportTicketMessage.create(
                "CUSTOMER",
                customerName,
                identitySubject,
                request.description().trim()
        ));

        ticket.addMessage(SupportTicketMessage.create(
                "SYSTEM",
                "FinEdge Support Desk",
                "SYSTEM",
                String.format(
                        "Thank you for contacting FinEdge Support. Your request (%s) has been logged with %s priority. Our specialist team aims to respond within %d hours.",
                        ticketNumber,
                        priority.name(),
                        priority.getSlaHours()
                )
        ));

        SupportTicket saved = ticketRepository.save(ticket);
        return toResponse(saved);
    }

    @Transactional
    public SupportTicketResponse replyToTicket(
            String identitySubject,
            String ticketNumber,
            ReplySupportTicketRequest request
    ) {
        SupportTicket ticket = findOwnedTicket(identitySubject, ticketNumber);
        if (ticket.getStatus() == SupportTicketStatus.CLOSED) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "TICKET_CLOSED",
                    "This ticket is closed. Reopen the ticket before sending a new reply."
            );
        }

        CustomerProfile profile = ticket.getCustomerProfile();
        String customerName = profile.getFullName() != null && !profile.getFullName().isBlank()
                ? profile.getFullName()
                : "You";

        ticket.addMessage(SupportTicketMessage.create(
                "CUSTOMER",
                customerName,
                identitySubject,
                request.body().trim()
        ));
        ticket.recordCustomerReply();

        return toResponse(ticketRepository.save(ticket));
    }

    @Transactional
    public SupportTicketResponse closeTicket(String identitySubject, String ticketNumber) {
        SupportTicket ticket = findOwnedTicket(identitySubject, ticketNumber);
        if (ticket.getStatus() == SupportTicketStatus.CLOSED) {
            return toResponse(ticket);
        }

        ticket.markClosed();
        ticket.addMessage(SupportTicketMessage.create(
                "SYSTEM",
                "FinEdge Support Desk",
                "SYSTEM",
                "This request was marked as closed by the customer."
        ));

        return toResponse(ticketRepository.save(ticket));
    }

    @Transactional
    public SupportTicketResponse reopenTicket(
            String identitySubject,
            String ticketNumber,
            ReopenSupportTicketRequest request
    ) {
        SupportTicket ticket = findOwnedTicket(identitySubject, ticketNumber);
        if (ticket.getStatus() != SupportTicketStatus.RESOLVED
                && ticket.getStatus() != SupportTicketStatus.CLOSED) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "TICKET_ALREADY_ACTIVE",
                    "Only resolved or closed tickets can be reopened."
            );
        }

        ticket.reopen();
        String reason = request != null && request.reason() != null && !request.reason().isBlank()
                ? request.reason().trim()
                : "Customer requested to reopen this ticket for further assistance.";

        CustomerProfile profile = ticket.getCustomerProfile();
        String customerName = profile.getFullName() != null && !profile.getFullName().isBlank()
                ? profile.getFullName()
                : "You";

        ticket.addMessage(SupportTicketMessage.create(
                "CUSTOMER",
                customerName,
                identitySubject,
                reason
        ));

        return toResponse(ticketRepository.save(ticket));
    }

    @Transactional
    public SupportTicketResponse submitFeedback(
            String identitySubject,
            String ticketNumber,
            SupportFeedbackRequest request
    ) {
        SupportTicket ticket = findOwnedTicket(identitySubject, ticketNumber);
        if (ticket.getStatus() != SupportTicketStatus.RESOLVED
                && ticket.getStatus() != SupportTicketStatus.CLOSED) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "FEEDBACK_NOT_ALLOWED",
                    "Feedback can only be submitted once a ticket is resolved or closed."
            );
        }

        String feedback = request.feedback() != null && !request.feedback().isBlank()
                ? request.feedback().trim()
                : null;
        ticket.recordFeedback(request.rating(), feedback);

        return toResponse(ticketRepository.save(ticket));
    }

    @Transactional(readOnly = true)
    public List<SupportTicketResponse> listAllTickets(
            String statusFilter,
            String categoryFilter,
            String priorityFilter,
            String query
    ) {
        List<SupportTicket> all = ticketRepository.findAllByOrderByUpdatedAtDesc();

        String normalizedStatus = statusFilter != null ? statusFilter.trim().toUpperCase(Locale.ROOT) : "";
        String normalizedCategory = categoryFilter != null ? categoryFilter.trim().toUpperCase(Locale.ROOT) : "";
        String normalizedPriority = priorityFilter != null ? priorityFilter.trim().toUpperCase(Locale.ROOT) : "";
        String normalizedQuery = query != null ? query.trim().toLowerCase(Locale.ROOT) : "";

        return all.stream()
                .filter(t -> normalizedStatus.isEmpty() || "ALL".equals(normalizedStatus)
                        || t.getStatus().name().equals(normalizedStatus))
                .filter(t -> normalizedCategory.isEmpty() || "ALL".equals(normalizedCategory)
                        || t.getCategory().equalsIgnoreCase(normalizedCategory))
                .filter(t -> normalizedPriority.isEmpty() || "ALL".equals(normalizedPriority)
                        || t.getPriority().name().equals(normalizedPriority))
                .filter(t -> normalizedQuery.isEmpty() || matchesQuery(t, normalizedQuery))
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public SupportSummaryResponse getOpsSummary() {
        List<SupportTicket> all = ticketRepository.findAllByOrderByUpdatedAtDesc();
        long open = 0;
        long inProgress = 0;
        long waitingOnCustomer = 0;
        long resolved = 0;
        long closed = 0;

        for (SupportTicket t : all) {
            switch (t.getStatus()) {
                case OPEN -> open++;
                case IN_PROGRESS -> inProgress++;
                case WAITING_ON_CUSTOMER -> waitingOnCustomer++;
                case RESOLVED -> resolved++;
                case CLOSED -> closed++;
            }
        }

        return new SupportSummaryResponse(
                all.size(), open, inProgress, waitingOnCustomer, resolved, closed
        );
    }

    @Transactional(readOnly = true)
    public SupportTicketResponse getTicketByNumber(String ticketNumber) {
        return toResponse(findTicketByNumber(ticketNumber));
    }

    @Transactional
    public SupportTicketResponse replyAsStaff(
            String staffSubject,
            String ticketNumber,
            OpsReplySupportTicketRequest request
    ) {
        SupportTicket ticket = findTicketByNumber(ticketNumber);
        String senderName = request.actor() != null && !request.actor().isBlank()
                ? request.actor().trim()
                : "FinEdge Support";

        ticket.addMessage(SupportTicketMessage.create(
                "STAFF",
                senderName,
                staffSubject,
                request.body().trim()
        ));
        ticket.recordStaffReply(request.status());

        return toResponse(ticketRepository.save(ticket));
    }

    @Transactional
    public SupportTicketResponse updateTicketStatus(
            String staffSubject,
            String ticketNumber,
            OpsUpdateTicketStatusRequest request
    ) {
        SupportTicket ticket = findTicketByNumber(ticketNumber);
        SupportTicketStatus previous = ticket.getStatus();
        SupportTicketStatus next = request.status();

        if (previous != next) {
            ticket.updateStatus(next);
            String note = request.note() != null && !request.note().isBlank()
                    ? " Note: " + request.note().trim()
                    : "";
            ticket.addMessage(SupportTicketMessage.create(
                    "SYSTEM",
                    "FinEdge Support Desk",
                    staffSubject,
                    "Ticket status updated from " + previous.name() + " to " + next.name() + "." + note
            ));
        }

        return toResponse(ticketRepository.save(ticket));
    }

    private SupportTicket findTicketByNumber(String ticketNumber) {
        return ticketRepository.findByTicketNumber(ticketNumber)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND,
                        "SUPPORT_TICKET_NOT_FOUND",
                        "Support ticket was not found."
                ));
    }

    private SupportTicket findOwnedTicket(String identitySubject, String ticketNumber) {
        return ticketRepository
                .findByTicketNumberAndCustomerProfile_IdentitySubject(ticketNumber, identitySubject)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND,
                        "SUPPORT_TICKET_NOT_FOUND",
                        "Support ticket was not found."
                ));
    }

    private CustomerProfile getOrCreateProfile(String identitySubject) {
        return profileRepository.findByIdentitySubject(identitySubject)
                .orElseGet(() -> {
                    String custId = "CUST-" + UUID.randomUUID().toString()
                            .replace("-", "")
                            .substring(0, 8)
                            .toUpperCase(Locale.ROOT);
                    return profileRepository.save(CustomerProfile.create(custId, identitySubject));
                });
    }

    private boolean matchesQuery(SupportTicket ticket, String q) {
        CustomerProfile profile = ticket.getCustomerProfile();
        return ticket.getTicketNumber().toLowerCase(Locale.ROOT).contains(q)
                || ticket.getSubject().toLowerCase(Locale.ROOT).contains(q)
                || ticket.getDescription().toLowerCase(Locale.ROOT).contains(q)
                || (ticket.getRelatedTransactionRef() != null
                    && ticket.getRelatedTransactionRef().toLowerCase(Locale.ROOT).contains(q))
                || (profile != null && profile.getCustomerId() != null
                    && profile.getCustomerId().toLowerCase(Locale.ROOT).contains(q))
                || (profile != null && profile.getFullName() != null
                    && profile.getFullName().toLowerCase(Locale.ROOT).contains(q));
    }

    private SupportTicketResponse toResponse(SupportTicket ticket) {
        CustomerProfile profile = ticket.getCustomerProfile();
        List<SupportTicketMessageResponse> messageResponses = ticket.getMessages().stream()
                .map(m -> new SupportTicketMessageResponse(
                        m.getId(),
                        m.getSenderRole(),
                        m.getSenderName(),
                        m.getBody(),
                        m.getCreatedAt()
                ))
                .toList();

        return new SupportTicketResponse(
                ticket.getTicketNumber(),
                ticket.getTicketNumber(),
                profile != null ? profile.getCustomerId() : null,
                profile != null ? profile.getFullName() : null,
                profile != null ? profile.getEmailMasked() : null,
                ticket.getCategory(),
                ticket.getPriority().name(),
                ticket.getStatus().name(),
                ticket.getSubject(),
                ticket.getDescription(),
                ticket.getRelatedTransactionRef(),
                ticket.getSlaDueAt(),
                ticket.getResolvedAt(),
                ticket.getClosedAt(),
                ticket.getSatisfactionRating(),
                ticket.getSatisfactionFeedback(),
                ticket.getCreatedAt(),
                ticket.getUpdatedAt(),
                messageResponses
        );
    }
}
