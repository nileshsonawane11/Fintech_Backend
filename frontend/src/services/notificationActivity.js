// Local activity notification store for customer actions (persisted per customer in localStorage)

const MAX_ACTIVITY_NOTIFICATIONS = 100;

function storageKey(customerId) {
  return `finedge_activity_notifications_${customerId}`;
}

function activeCustomerId() {
  if (typeof localStorage === 'undefined') return null;
  const direct = localStorage.getItem('finedge_session_customer_id');
  if (direct) return direct;
  try {
    const raw = localStorage.getItem('finedge_demo_user');
    return raw ? JSON.parse(raw)?.customerId || null : null;
  } catch {
    return null;
  }
}

function parseBody(body) {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return typeof body === 'object' ? body : {};
}

function formatAmount(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function describeAction({ endpoint, method, body, response }) {
  const path = String(endpoint || '').split('?')[0].replace(/^\/(?:ops\/|public\/)?api\/v1\//, '').replace(/\/$/, '');
  const m = String(method || 'POST').toUpperCase();
  const req = parseBody(body);
  const res = response && typeof response === 'object' ? response : {};

  // 1. Loan / EMI Repayments
  if (/^loans\/[^/]+\/repayments/.test(path)) {
    const loanId = decodeURIComponent(path.split('/')[1] || '');
    const amt = formatAmount(res.amountPaid ?? res.amount ?? req.amount);
    return {
      type: 'PAYMENT_SUCCESS',
      to: '/portal/loans',
      title: 'Loan EMI Payment Successful',
      body: `Your repayment${amt ? ` of ${amt}` : ''} for loan ${loanId} has been processed.${res.transactionId || res.repaymentId ? ` Ref: ${res.transactionId || res.repaymentId}.` : ''}`,
    };
  }

  // 2. Loan Applications & Offers
  if (path.startsWith('loans/')) {
    if (path === 'loans/applications') {
      const amt = formatAmount(req.requestedAmount ?? res.requestedAmount);
      return {
        type: 'LOAN_APPLICATION',
        to: '/portal/loans',
        title: 'Loan Application Submitted',
        body: `Your loan application${amt ? ` for ${amt}` : ''} has been submitted${res.loanApplicationId ? ` (${res.loanApplicationId})` : ''}.`,
      };
    }
    if (path.endsWith('/accept')) {
      return {
        type: 'LOAN_SUCCESS',
        to: '/portal/loans',
        title: 'Loan Offer Accepted',
        body: 'You have accepted the sanctioned loan offer. Disbursement will follow shortly.',
      };
    }
    if (path.endsWith('/cancel')) {
      return {
        type: 'LOAN_APPLICATION',
        to: '/portal/loans',
        title: 'Loan Application Cancelled',
        body: 'Your loan application has been cancelled as requested.',
      };
    }
    return {
      type: 'LOAN_UPDATE',
      to: '/portal/loans',
      title: 'Loan Request Updated',
      body: 'Your loan details have been updated.',
    };
  }

  // 3. Transfers & Payments
  if (path.startsWith('transfers') || path.startsWith('ledger/') || path.startsWith('payments/')) {
    const amt = formatAmount(res.amount ?? req.amount);
    const ref = res.transactionId || res.referenceId || res.paymentId;
    return {
      type: 'TRANSACTION_SUCCESS',
      to: '/portal/transfers',
      title: path.startsWith('payments/') ? 'Payment Successful' : 'Fund Transfer Completed',
      body: `Your ${path.startsWith('payments/') ? 'payment' : 'transfer'}${amt ? ` of ${amt}` : ''} has been processed.${ref ? ` Ref: ${ref}.` : ''}`,
    };
  }

  // 4. Cards
  if (path.startsWith('cards')) {
    if (path === 'cards/applications') {
      return {
        type: 'CARD_APPLICATION',
        to: '/portal/cards',
        title: 'Card Application Submitted',
        body: `Your card application${res.cardApplicationId ? ` (${res.cardApplicationId})` : ''} has been submitted for review.`,
      };
    }
    if (path.endsWith('/pay')) {
      const amt = formatAmount(res.amount ?? req.amount);
      return {
        type: 'PAYMENT_SUCCESS',
        to: '/portal/cards',
        title: 'Credit Card Bill Paid',
        body: `Your credit card payment${amt ? ` of ${amt}` : ''} has been processed.`,
      };
    }
    if (path.endsWith('/activate')) {
      return { type: 'CARD_ACTION', to: '/portal/cards', title: 'Card Activated', body: 'Your card is now active and ready to use.' };
    }
    if (path.endsWith('/pin')) {
      return { type: 'SECURITY_CARD', to: '/portal/cards', title: 'Card PIN Updated', body: 'Your 4-digit card PIN has been changed successfully.' };
    }
    if (path.endsWith('/freeze') || path.endsWith('/block')) {
      return { type: 'SECURITY_CARD', to: '/portal/cards', title: 'Card Frozen / Blocked', body: 'Your card security status has been updated.' };
    }
    if (path.endsWith('/unfreeze') || path.endsWith('/unblock')) {
      return { type: 'CARD_ACTION', to: '/portal/cards', title: 'Card Unfrozen', body: 'Your card has been unfrozen and re-enabled.' };
    }
    if (path.endsWith('/limits')) {
      return { type: 'CARD_ACTION', to: '/portal/cards', title: 'Card Limits Updated', body: 'Your card spending and channel limits have been updated.' };
    }
    return { type: 'CARD_ACTION', to: '/portal/cards', title: 'Card Settings Updated', body: 'Your card preferences have been updated.' };
  }

  // 5. Investments (FD / RD / SIP / SSY)
  if (path.startsWith('investments')) {
    if (path.includes('applications') || path === 'investments') {
      const amt = formatAmount(req.amount ?? req.principalAmount ?? req.installmentAmount ?? res.principalAmount);
      return {
        type: 'INVESTMENT_SUCCESS',
        to: '/portal/investments',
        title: 'Investment Request Submitted',
        body: `Your investment request${amt ? ` of ${amt}` : ''} has been recorded.`,
      };
    }
    if (path.endsWith('/close') || path.endsWith('/redeem') || path.endsWith('/withdraw')) {
      return { type: 'INVESTMENT_UPDATE', to: '/portal/investments', title: 'Investment Closed / Redeemed', body: 'Your investment closure/redemption has been processed.' };
    }
    return { type: 'INVESTMENT_UPDATE', to: '/portal/investments', title: 'Investment Updated', body: 'Your investment instruction has been updated.' };
  }

  // 6. Accounts & Account Applications
  if (path.startsWith('accounts') || path.startsWith('account-applications')) {
    return {
      type: 'ACCOUNT_APPLICATION',
      to: '/portal/accounts',
      title: 'Account Request Submitted',
      body: `Your account request${res.accountApplicationId ? ` (${res.accountApplicationId})` : ''} has been submitted.`,
    };
  }

  // 7. KYC
  if (path.startsWith('customers/me/kyc') || path.startsWith('kyc')) {
    if (m === 'DELETE') {
      return { type: 'KYC_UPDATE', to: '/portal/kyc', title: 'KYC Document Removed', body: 'Your KYC document was removed.' };
    }
    return { type: 'KYC_UPDATE', to: '/portal/kyc', title: 'KYC Updated', body: 'Your KYC verification details have been submitted.' };
  }

  // 8. Beneficiaries
  if (path.startsWith('beneficiaries')) {
    if (m === 'DELETE') {
      return { type: 'TRANSACTION_UPDATE', to: '/portal/beneficiaries', title: 'Beneficiary Removed', body: 'A saved beneficiary was removed from your payee list.' };
    }
    return {
      type: 'TRANSACTION_UPDATE',
      to: '/portal/beneficiaries',
      title: m === 'POST' ? 'Beneficiary Added' : 'Beneficiary Updated',
      body: `${req.name || res.name || 'Beneficiary'} has been ${m === 'POST' ? 'added to' : 'updated in'} your payee list.`,
    };
  }

  // 9. Support Tickets
  if (path.startsWith('support/') || path.startsWith('customers/me/support/')) {
    if (path.endsWith('/close')) {
      return { type: 'SUPPORT_UPDATE', to: '/portal/support', title: 'Support Ticket Closed', body: 'Your support ticket has been closed.' };
    }
    if (path.endsWith('/reply') || path.endsWith('/messages')) {
      return { type: 'SUPPORT_UPDATE', to: '/portal/support', title: 'Support Reply Sent', body: 'Your reply has been added to the support ticket.' };
    }
    return { type: 'SUPPORT_UPDATE', to: '/portal/support', title: 'Support Ticket Created', body: 'Your support request has been submitted to FinEdge Support.' };
  }

  return {
    type: 'ACCOUNT_ACTIVITY',
    to: '/portal',
    title: 'Account Activity Completed',
    body: 'Your banking action was completed successfully.',
  };
}

export function getActivityNotifications(customerId) {
  if (!customerId || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(storageKey(customerId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveActivityNotifications(customerId, list) {
  if (!customerId || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(storageKey(customerId), JSON.stringify(list.slice(0, MAX_ACTIVITY_NOTIFICATIONS)));
  } catch {
    // Ignore quota errors
  }
}

export function recordActionNotification({ endpoint, method, body, response }) {
  if (typeof localStorage === 'undefined') return null;
  const customerId = activeCustomerId();
  if (!customerId) return null;

  const info = describeAction({ endpoint, method, body, response });
  const item = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    _isActivity: true,
    type: info.type,
    to: info.to,
    title: info.title,
    body: info.body,
    message: info.body,
    read: false,
    createdAt: new Date().toISOString(),
  };

  const existing = getActivityNotifications(customerId);
  saveActivityNotifications(customerId, [item, ...existing]);
  return item;
}

export function markActivityNotificationRead(customerId, id) {
  const list = getActivityNotifications(customerId);
  if (!list.length) return;
  saveActivityNotifications(
    customerId,
    list.map((n) => (n.id === id ? { ...n, read: true } : n))
  );
}

export function markAllActivityNotificationsRead(customerId) {
  const list = getActivityNotifications(customerId);
  if (!list.length) return;
  saveActivityNotifications(
    customerId,
    list.map((n) => ({ ...n, read: true }))
  );
}
