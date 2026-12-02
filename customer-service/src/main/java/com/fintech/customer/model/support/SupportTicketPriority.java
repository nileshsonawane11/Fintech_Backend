package com.fintech.customer.model.support;

public enum SupportTicketPriority {
    LOW(48),
    MEDIUM(24),
    HIGH(12),
    URGENT(4);

    private final int slaHours;

    SupportTicketPriority(int slaHours) {
        this.slaHours = slaHours;
    }

    public int getSlaHours() {
        return slaHours;
    }
}
