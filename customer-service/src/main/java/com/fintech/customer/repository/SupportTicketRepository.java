package com.fintech.customer.repository;

import com.fintech.customer.model.SupportTicket;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SupportTicketRepository extends JpaRepository<SupportTicket, UUID> {

    @EntityGraph(attributePaths = {"messages", "customerProfile"})
    List<SupportTicket> findAllByCustomerProfile_IdentitySubjectOrderByUpdatedAtDesc(String identitySubject);

    @EntityGraph(attributePaths = {"messages", "customerProfile"})
    Optional<SupportTicket> findByTicketNumberAndCustomerProfile_IdentitySubject(
            String ticketNumber,
            String identitySubject
    );

    @EntityGraph(attributePaths = {"messages", "customerProfile"})
    List<SupportTicket> findAllByOrderByUpdatedAtDesc();

    @EntityGraph(attributePaths = {"messages", "customerProfile"})
    Optional<SupportTicket> findByTicketNumber(String ticketNumber);
}
