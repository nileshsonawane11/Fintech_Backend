package com.fintech.customer.controller;

import com.fintech.customer.dto.request.OpsReplySupportTicketRequest;
import com.fintech.customer.dto.request.OpsUpdateTicketStatusRequest;
import com.fintech.customer.dto.response.SupportSummaryResponse;
import com.fintech.customer.dto.response.SupportTicketResponse;
import com.fintech.customer.service.SupportTicketService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/ops/api/v1/support/tickets")
@Tag(name = "Operations - Help & Support", description = "Staff, Manager, and Admin endpoints for processing customer support tickets")
@SecurityRequirement(name = "BearerAuth")
@PreAuthorize("hasAnyRole('ADMIN', 'MANAGER', 'OPERATIONS')")
public class OpsSupportTicketController {

    private final SupportTicketService supportTicketService;

    public OpsSupportTicketController(SupportTicketService supportTicketService) {
        this.supportTicketService = supportTicketService;
    }

    @GetMapping
    @Operation(summary = "List All Support Tickets", description = "List all customer support tickets with optional status, category, priority, and search filters")
    public List<SupportTicketResponse> listAllTickets(
            @RequestParam(name = "status", required = false) String status,
            @RequestParam(name = "category", required = false) String category,
            @RequestParam(name = "priority", required = false) String priority,
            @RequestParam(name = "q", required = false) String query
    ) {
        return supportTicketService.listAllTickets(status, category, priority, query);
    }

    @GetMapping("/summary")
    @Operation(summary = "Operations Support Summary", description = "Get counts of all support tickets grouped by status")
    public SupportSummaryResponse getSummary() {
        return supportTicketService.getOpsSummary();
    }

    @GetMapping("/{ticketNumber}")
    @Operation(summary = "Get Support Ticket Details", description = "Get full ticket details and message thread for a support ticket")
    public SupportTicketResponse getTicket(
            @PathVariable("ticketNumber") String ticketNumber
    ) {
        return supportTicketService.getTicketByNumber(ticketNumber);
    }

    @PostMapping("/{ticketNumber}/reply")
    @Operation(summary = "Reply to Support Ticket", description = "Add a staff reply to a customer support ticket and optionally update status")
    public SupportTicketResponse replyToTicket(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable("ticketNumber") String ticketNumber,
            @Valid @RequestBody OpsReplySupportTicketRequest request
    ) {
        String staffSubject = jwt != null ? jwt.getSubject() : "STAFF";
        return supportTicketService.replyAsStaff(staffSubject, ticketNumber, request);
    }

    @PatchMapping("/{ticketNumber}/status")
    @Operation(summary = "Update Support Ticket Status", description = "Transition a support ticket status (OPEN, IN_PROGRESS, WAITING_ON_CUSTOMER, RESOLVED, CLOSED)")
    public SupportTicketResponse updateStatus(
            @Parameter(hidden = true) @AuthenticationPrincipal Jwt jwt,
            @PathVariable("ticketNumber") String ticketNumber,
            @Valid @RequestBody OpsUpdateTicketStatusRequest request
    ) {
        String staffSubject = jwt != null ? jwt.getSubject() : "STAFF";
        return supportTicketService.updateTicketStatus(staffSubject, ticketNumber, request);
    }
}
