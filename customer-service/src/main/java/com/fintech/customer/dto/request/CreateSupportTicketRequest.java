package com.fintech.customer.dto.request;

import com.fintech.customer.model.support.SupportTicketPriority;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateSupportTicketRequest(
        @NotBlank(message = "Category is required")
        @Size(max = 64)
        String category,

        SupportTicketPriority priority,

        @NotBlank(message = "Subject is required")
        @Size(min = 5, max = 255, message = "Subject must be between 5 and 255 characters")
        String subject,

        @NotBlank(message = "Description is required")
        @Size(min = 20, max = 2000, message = "Description must be between 20 and 2000 characters")
        String description,

        @Size(max = 100)
        String relatedTransactionRef
) {}
