// Notification & Support Service (Backend Microservice via API Gateway)
import { apiRequest } from './api.js';

export const notificationService = {
  async getNotifications({ unreadOnly = false, limit = 20, isManager = false } = {}) {
    const query = new URLSearchParams({
      unreadOnly: String(Boolean(unreadOnly)),
      limit: String(Math.max(1, Math.min(Number(limit) || 20, 100)))
    }).toString();
    return apiRequest(`/api/v1/notifications?${query}`, { isManager });
  },

  async getUnreadCount({ isManager = false } = {}) {
    const result = await apiRequest('/api/v1/notifications/unread/count', { isManager });
    return result?.unreadCount ?? result?.count ?? 0;
  },

  async markRead(notificationId, { isManager = false } = {}) {
    return apiRequest(`/api/v1/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'PATCH',
      isManager
    });
  },

  async markAllRead({ isManager = false } = {}) {
    return apiRequest('/api/v1/notifications/read-all', {
      method: 'PATCH',
      isManager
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

const DECISION_STATUSES = new Set([
  'APPROVED', 'REJECTED', 'DECLINED', 'ISSUED', 'DISBURSED',
  'SANCTIONED', 'BOOKED', 'INFO_REQUIRED', 'NEEDS_INFO',
]);

function normalizeAppTimestamp(rawIso) {
  if (!rawIso) return '';
  const s = String(rawIso).trim();
  const parsed = Date.parse(s);
  if (!Number.isFinite(parsed)) return s;
  // Some services serialize LocalDateTime (already in local wall-clock time) with a trailing 'Z',
  // shifting it into the future by the timezone offset (+5h30m in IST).
  if (s.endsWith('Z') && parsed > Date.now() + 5 * 60 * 1000) {
    const localCandidate = Date.parse(s.slice(0, -1));
    if (Number.isFinite(localCandidate) && localCandidate <= Date.now() + 5 * 60 * 1000) {
      return s.slice(0, -1);
    }
  }
  return s;
}

export function buildApplicationNotifications(
  customerId,
  { cardApps = [], accApps = [], loanApps = [], invApps = [] } = {},
  existingNotifs = [],
  { includeAcknowledged = false } = {}
) {
  if (!customerId) return [];
  const storage = typeof localStorage !== 'undefined' ? localStorage : null;
  const notices = [];

  const pushAppNotice = (kind, raw, idKey, to) => {
    const appId = raw?.[idKey] || raw?.id;
    const st = String(raw?.status || '').toUpperCase();
    if (!appId || !DECISION_STATUSES.has(st)) return;

    const ackKey = `finedge_ack_decision_${customerId}_${appId}_${st}`;
    const isAcked = Boolean(storage?.getItem(ackKey));
    if (!includeAcknowledged && isAcked) return;

    const alreadyInNotifs = existingNotifs.some((n) =>
      `${n.title || ''} ${n.message || n.body || ''}`.includes(appId)
    );
    if (alreadyInNotifs) return;

    const isReject = st === 'REJECTED' || st === 'DECLINED';
    const isInfo = st === 'INFO_REQUIRED' || st === 'NEEDS_INFO';
    const statusWord = isReject ? 'Rejected' : isInfo ? 'Information Required' : 'Approved';
    const reasonText = raw.rejectionReason || raw.remarks || '';
    const message = isReject
      ? `Your ${kind.toLowerCase()} request (${appId}) was not approved.${reasonText ? ` Reason: ${reasonText}` : ''}`
      : isInfo
        ? `Additional details are required for your ${kind.toLowerCase()} request (${appId}).${reasonText ? ` Note: ${reasonText}` : ''}`
        : `Your ${kind.toLowerCase()} request (${appId}) has been ${st.toLowerCase()}.`;

    notices.push({
      id: `app-${appId}-${st}`,
      _ackKey: ackKey,
      _isSynthetic: true,
      to,
      type: `${kind.toUpperCase()}_${st}`,
      title: `${kind} Request ${statusWord}`,
      body: message,
      message,
      read: isAcked,
      createdAt: normalizeAppTimestamp(raw.updatedAt || raw.decidedAt || raw.reviewedAt || raw.submittedAt || raw.createdAt || ''),
    });
  };

  cardApps.forEach((a) => pushAppNotice('Card', a, 'cardApplicationId', '/portal/cards'));
  accApps.forEach((a) => pushAppNotice('Account', a, 'accountApplicationId', '/portal/accounts'));
  loanApps.forEach((a) => pushAppNotice('Loan', a, 'loanApplicationId', '/portal/loans'));
  invApps.forEach((a) => pushAppNotice('Investment', a, 'investmentApplicationId', '/portal/investments'));

  return notices;
}

export default notificationService;
