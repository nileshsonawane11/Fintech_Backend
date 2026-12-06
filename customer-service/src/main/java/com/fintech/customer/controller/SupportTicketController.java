package com.fintech.customer.controller;

import com.fintech.customer.dto.request.CreateSupportTicketRequest;
import com.fintech.customer.dto.request.ReopenSupportTicketRequest;
import com.fintech.customer.dto.request.ReplySupportTicketRequest;
import com.fintech.customer.dto.request.SupportFeedbackRequest;
import com.fintech.customer.dto.response.SupportSummaryResponse;
import com.fintech.customer.dto.response.SupportTicketResponse;
import com.fintech.customer.service.SupportTicketService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/customers/me/support/tickets")
@Tag(name = "Help & Support", description = "Customer Help & Support ticket management and messaging")
@SecurityRequirement(name = "BearerAuth")
public class SupportTicketController {

    private final SupportTicketService supportTicketService;

    public SupportTicketController(SupportTicketService supportTicketService) {
        this.supportTicketService = supportTicketService;
    }

    @GetMapping
    @Operation(summary = "List Support Tickets", description = "List all support tickets raised by the authenticated customer")
    public List<SupportTicketResponse> listTickets(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @RequestParam(name = "status", required = false) String status,
            @RequestParam(name = "category", required = false) String category,
            @RequestParam(name = "q", required = false) String query
    ) {
        return supportTicketService.listTickets(jwt.getSubject(), status, category, query);
    }

    @GetMapping("/summary")
    @Operation(summary = "Support Ticket Summary", description = "Get counts of support tickets grouped by status")
    public SupportSummaryResponse getSummary(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt
    ) {
        return supportTicketService.getSummary(jwt.getSubject());
    }

    @GetMapping("/{ticketNumber}")
    @Operation(summary = "Get Support Ticket", description = "Get details and message thread for a specific support ticket")
    public SupportTicketResponse getTicket(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable("ticketNumber") String ticketNumber
    ) {
        return supportTicketService.getTicket(jwt.getSubject(), ticketNumber);
    }

    @PostMapping
    @Operation(summary = "Create Support Ticket", description = "Raise a new Help & Support ticket")
    public ResponseEntity<SupportTicketResponse> createTicket(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody CreateSupportTicketRequest request
    ) {
        SupportTicketResponse created = supportTicketService.createTicket(jwt.getSubject(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PostMapping("/{ticketNumber}/messages")
    @Operation(summary = "Reply to Support Ticket", description = "Add a customer message to an active support ticket")
    public SupportTicketResponse replyToTicket(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable("ticketNumber") String ticketNumber,
            @Valid @RequestBody ReplySupportTicketRequest request
    ) {
        return supportTicketService.replyToTicket(jwt.getSubject(), ticketNumber, request);
    }

    @PostMapping("/{ticketNumber}/close")
    @Operation(summary = "Close Support Ticket", description = "Mark a support ticket as closed")
    public SupportTicketResponse closeTicket(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable("ticketNumber") String ticketNumber
    ) {
        return supportTicketService.closeTicket(jwt.getSubject(), ticketNumber);
    }

    @PostMapping("/{ticketNumber}/reopen")
    @Operation(summary = "Reopen Support Ticket", description = "Reopen a resolved or closed support ticket")
    public SupportTicketResponse reopenTicket(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable("ticketNumber") String ticketNumber,
            @Valid @RequestBody(required = false) ReopenSupportTicketRequest request
    ) {
        return supportTicketService.reopenTicket(jwt.getSubject(), ticketNumber, request);
    }

    @PostMapping("/{ticketNumber}/feedback")
    @Operation(summary = "Submit Satisfaction Feedback", description = "Rate support resolution from 1 to 5 stars")
    public SupportTicketResponse submitFeedback(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable("ticketNumber") String ticketNumber,
            @Valid @RequestBody SupportFeedbackRequest request
    ) {
        return supportTicketService.submitFeedback(jwt.getSubject(), ticketNumber, request);
    }
}
