// Notification & Support Service (Backend Microservice via API Gateway)
import { apiRequest } from './api.js';

export const notificationService = {
  async getNotifications({ unreadOnly = false, limit = 20 } = {}) {
    const query = new URLSearchParams({
      unreadOnly: String(Boolean(unreadOnly)),
      limit: String(Math.max(1, Math.min(Number(limit) || 20, 100)))
    }).toString();
    return apiRequest(`/api/v1/notifications?${query}`);
  },

  async getUnreadCount() {
    const res = await this.getNotifications({ unreadOnly: true, limit: 50 });
    const list = Array.isArray(res) ? res : res?.data || res?.content || [];
    return res?.unreadCount ?? list.filter((n) => !n.read).length;
  },

  async markRead(notificationId) {
    return apiRequest(`/api/v1/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'PATCH'
    });
  },

  async markAllRead() {
    return apiRequest('/api/v1/notifications/read-all', {
      method: 'PATCH'
    });
  },

  async listMyTickets() {
    return apiRequest('/api/v1/support/tickets');
  },

  async replyTicket(ticketId, payload = {}) {
    return apiRequest(`/api/v1/support/tickets/${encodeURIComponent(ticketId)}/reply`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async createSupportTicket({
    category = 'GENERAL',
    subject,
    description,
    relatedPaymentId = null
  }) {
    const allowedCategories = ['PAYMENT_ISSUE', 'ACCOUNT_ISSUE', 'CARD_ISSUE', 'LOAN_ISSUE', 'GENERAL'];
    const upperCat = String(category || 'GENERAL').toUpperCase();
    const mappedCategory = allowedCategories.includes(upperCat) ? upperCat : 'GENERAL';

    return apiRequest('/api/v1/support/tickets', {
      method: 'POST',
      body: JSON.stringify({
        category: mappedCategory,
        subject: String(subject || 'Customer Support Inquiry').slice(0, 255),
        description: String(description || ''),
        relatedPaymentId: relatedPaymentId ? String(relatedPaymentId).slice(0, 50) : null
      })
    });
  }
};

export default notificationService;
