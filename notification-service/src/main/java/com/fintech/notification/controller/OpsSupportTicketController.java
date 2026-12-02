package com.fintech.notification.controller;

import com.fintech.notification.dto.request.SupportTicketReplyRequest;
import com.fintech.notification.dto.request.UpdateTicketStatusRequest;
import com.fintech.notification.dto.response.SupportTicketResponse;
import com.fintech.notification.service.SupportTicketService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/ops/api/v1/support/tickets")
@PreAuthorize("hasAnyRole('ADMIN', 'MANAGER', 'OPERATIONS')")
public class OpsSupportTicketController {

    private final SupportTicketService supportTicketService;

    public OpsSupportTicketController(SupportTicketService supportTicketService) {
        this.supportTicketService = supportTicketService;
    }

    @GetMapping
    public ResponseEntity<List<SupportTicketResponse>> listAllTickets() {
        return ResponseEntity.ok(supportTicketService.listAllTickets());
    }

    @PostMapping("/{ticketId}/reply")
    public ResponseEntity<SupportTicketResponse> replyTicket(
            @PathVariable String ticketId,
            @Valid @RequestBody SupportTicketReplyRequest request) {
        return ResponseEntity.ok(supportTicketService.replyToTicket(ticketId, null, true, request));
    }

    @PatchMapping("/{ticketId}/status")
    public ResponseEntity<SupportTicketResponse> updateStatus(
            @PathVariable String ticketId,
            @Valid @RequestBody UpdateTicketStatusRequest request) {
        return ResponseEntity.ok(supportTicketService.updateStatus(ticketId, request.status()));
    }
}
