package com.fintech.customer.dto.response;

public record SupportSummaryResponse(
        long total,
        long open,
        long inProgress,
        long waitingOnCustomer,
        long resolved,
        long closed
) {}
