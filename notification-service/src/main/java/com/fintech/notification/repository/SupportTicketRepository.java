package com.fintech.notification.repository;

import com.fintech.notification.entity.SupportTicket;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface SupportTicketRepository extends JpaRepository<SupportTicket, String> {

    List<SupportTicket> findAllByCustomerIdOrderByCreatedAtDesc(String customerId);

    List<SupportTicket> findAllByOrderByCreatedAtDesc();

    Optional<SupportTicket> findByTicketId(String ticketId);
}
