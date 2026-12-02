package com.fintech.notification.repository;

import com.fintech.notification.entity.SupportTicketReply;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface SupportTicketReplyRepository extends JpaRepository<SupportTicketReply, String> {

    List<SupportTicketReply> findAllByTicketIdOrderByCreatedAtAsc(String ticketId);

    List<SupportTicketReply> findAllByTicketIdInOrderByCreatedAtAsc(List<String> ticketIds);
}
