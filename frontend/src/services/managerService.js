// Bank Manager & Staff Operations Service
import { apiRequest, BASE_URL, FACTORY_SITE_CONTENT, FACTORY_SETTINGS, getContent, getManagerToken, getSettings, maskPan } from './api.js';

export const PERMISSION_CATALOGUE = [
  { code: 'customers.read', label: 'View customer directory', module: 'Customers' },
  { code: 'customers.update', label: 'Edit customer records', module: 'Customers' },
  { code: 'kyc.read', label: 'View KYC queue', module: 'KYC Operations' },
  { code: 'kyc.review', label: 'Decide KYC cases', module: 'KYC Operations' },
  { code: 'kyc.approve', label: 'Approve KYC cases', module: 'KYC Operations' },
  { code: 'accounts.read', label: 'View account applications', module: 'Account Operations' },
  { code: 'accounts.review', label: 'Decide account applications', module: 'Account Operations' },
  { code: 'accounts.approve', label: 'Approve account applications', module: 'Account Operations' },
  { code: 'loans.read', label: 'View loan applications', module: 'Loan Operations' },
  { code: 'loans.review', label: 'Decide loan applications', module: 'Loan Operations' },
  { code: 'loans.disburse', label: 'Disburse approved loans', module: 'Loan Operations' },
  { code: 'cards.read', label: 'View card applications', module: 'Card Operations' },
  { code: 'cards.issue', label: 'Issue and decline cards', module: 'Card Operations' },
  { code: 'cards.approve', label: 'Approve card applications', module: 'Card Operations' },
  { code: 'cards.block', label: 'Block cards', module: 'Card Operations' },
  { code: 'investments.read', label: 'View investment applications', module: 'Investment Operations' },
  { code: 'investments.review', label: 'Decide investment applications', module: 'Investment Operations' },
  { code: 'investments.book', label: 'Book approved investments', module: 'Investment Operations' },
  { code: 'support.reply', label: 'Reply to support tickets', module: 'Support' },
  { code: 'staff.manage', label: 'Manage staff accounts', module: 'Staff Administration' },
  { code: 'roles.manage', label: 'Change role permissions', module: 'Roles & Governance' },
  { code: 'audit.read', label: 'View audit log', module: 'Audit & Compliance' },
  { code: 'reports.read', label: 'Export reports', module: 'Audit & Compliance' },
];

export const ROLE_TEMPLATES = {
  BANK_MANAGER: PERMISSION_CATALOGUE.map((p) => p.code),
  KYC_OFFICER: ['customers.read', 'kyc.read', 'kyc.review', 'kyc.approve', 'audit.read'],
  ACCOUNT_OPS: [
    'customers.read',
    'accounts.read', 'accounts.review', 'accounts.approve',
    'cards.read', 'cards.issue', 'cards.approve', 'cards.block',
    'audit.read'
  ],
  AUDIT_COMPLIANCE: ['customers.read', 'audit.read', 'reports.read'],
  CUSTOMER_SUPPORT: ['customers.read', 'support.reply'],
  AUDITOR: ['customers.read', 'audit.read', 'reports.read'],
  OFFICER: ['customers.read', 'kyc.read', 'kyc.review', 'kyc.approve', 'audit.read'],
  MANAGER: PERMISSION_CATALOGUE.map((p) => p.code),
  ADMIN: PERMISSION_CATALOGUE.map((p) => p.code),
};

export const ROLE_ALLOWED_SECTIONS = {
  BANK_MANAGER: ['dashboard', 'notifications', 'kyc', 'accounts', 'loans', 'investments', 'cards', 'tickets', 'customers', 'audit', 'reports', 'staff'],
  KYC_OFFICER: ['dashboard', 'notifications', 'kyc', 'customers', 'audit'],
  ACCOUNT_OPS: ['dashboard', 'notifications', 'accounts', 'cards', 'customers', 'audit'],
  AUDIT_COMPLIANCE: ['dashboard', 'notifications', 'customers', 'audit', 'reports'],
  CUSTOMER_SUPPORT: ['dashboard', 'notifications', 'tickets', 'customers'],
  AUDITOR: ['dashboard', 'notifications', 'customers', 'audit', 'reports'],
  OFFICER: ['dashboard', 'notifications', 'kyc', 'customers', 'audit'],
  MANAGER: ['dashboard', 'notifications', 'kyc', 'accounts', 'loans', 'investments', 'cards', 'tickets', 'customers', 'audit', 'reports', 'staff'],
  OPERATIONS: ['dashboard', 'notifications', 'kyc', 'accounts', 'investments', 'cards', 'tickets', 'customers', 'audit'],
  ADMIN: ['dashboard', 'notifications', 'kyc', 'accounts', 'loans', 'investments', 'cards', 'tickets', 'customers', 'audit', 'reports', 'staff', 'user-management', 'roles-permissions', 'product-catalogue', 'branches', 'site-content', 'platform-settings']
};

export function getFirstQueueForRole(role) {
  switch (role) {
    case 'CUSTOMER_SUPPORT': return '/manager/support';
    case 'KYC_OFFICER': return '/manager/kyc';
    case 'ACCOUNT_OPS': return '/manager/accounts';
    default: return '/manager/dashboard';
  }
}

export function hasSectionAccess(sectionKey, managerUser) {
  if (!managerUser) return false;
  const role = managerUser.role;
  if (role === 'ADMIN' || managerUser.backendRole === 'ADMIN') {
    return true;
  }
  const allowed = ROLE_ALLOWED_SECTIONS[role];
  return allowed ? allowed.includes(sectionKey) : false;
}

export function auditCsv(rows = []) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Timestamp', 'Actor', 'Role', 'Action', 'Target', 'Outcome', 'Details'].join(',');
  const lines = rows.map((r) => [
    esc(r.timestamp || r.createdAt || ''),
    esc(r.actor || r.actorName || ''),
    esc(r.actorRole || ''),
    esc(r.action || ''),
    esc(r.target || ''),
    esc(r.outcome || r.status || ''),
    esc(r.details || ''),
  ].join(','));
  return [header, ...lines].join('\n');
}

const SITE_CONTENT_STORAGE_KEY = 'finedge_admin_site_content';
const SETTINGS_STORAGE_KEY = 'finedge_admin_settings';
const CREATED_STAFF_STORAGE_KEY = 'finedge_created_staff_users';

const KYC_PENDING_STATUSES = ['PENDING', 'UNDER_REVIEW', 'SUBMITTED'];
const ACCOUNT_PENDING_STATUSES = ['PENDING', 'UNDER_REVIEW', 'PENDING_APPROVAL', 'SUBMITTED', 'INFO_REQUIRED'];
const LOAN_PENDING_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENT_VERIFICATION', 'PENDING_KYC_REVIEW'];
const CARD_PENDING_STATUSES = ['SUBMITTED', 'PENDING', 'PENDING_APPROVAL', 'UNDER_REVIEW'];
const SYSTEM_ROLE_NAMES = ['CUSTOMER', 'OPERATIONS', 'MANAGER', 'ADMIN'];

function unwrapArray(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.content)) return res.content;
  if (Array.isArray(res?.items)) return res.items;
  return [];
}

async function safeList(endpoint) {
  try {
    const res = await apiRequest(endpoint, { isManager: true });
    return unwrapArray(res);
  } catch {
    return [];
  }
}

function readLocalJson(key, fallback) {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson(key, value) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function normalizeAddress(addr) {
  if (!addr || typeof addr === 'string') return addr || null;
  return {
    ...addr,
    line1: addr.line1 || addr.addressLine1 || '',
    line2: addr.line2 || addr.addressLine2 || '',
    pin: addr.pin || addr.postalCode || '',
  };
}

function buildKycHistory(raw, fullName, docs) {
  if (Array.isArray(raw.history) && raw.history.length > 0) return raw.history;
  const entries = [];
  const submittedAt = raw.submittedAt || raw.createdAt || null;
  if (submittedAt) {
    entries.push({
      action: 'SUBMITTED',
      actor: fullName && fullName !== '—' ? fullName : 'Applicant',
      at: submittedAt,
      note: `${docs.length} verification document${docs.length === 1 ? '' : 's'} submitted.`,
    });
  }
  const status = String(raw.status || '').toUpperCase();
  if (status && status !== 'SUBMITTED') {
    entries.push({
      action: status,
      actor: raw.reviewedBy || raw.decidedBy || 'Compliance Operations',
      at: raw.reviewedAt || raw.decidedAt || raw.updatedAt || submittedAt,
      note: raw.decisionReason || raw.rejectionReason || raw.remarks || `Case status: ${status.replace(/_/g, ' ').toLowerCase()}.`,
    });
  }
  return entries;
}

function normalizeKycRow(raw) {
  const id = raw.kycCaseId || raw.id;
  const cust = raw.customer || {};
  const fullName = cust.fullName || raw.customerName || raw.fullName || raw.applicantName || '—';
  const occupation = cust.occupation || raw.occupation || null;
  const annualIncomeRange = cust.annualIncomeRange || raw.annualIncomeRange || cust.annualIncome || raw.annualIncome || null;
  const docs = Array.isArray(raw.documents)
    ? raw.documents.map((d) => ({
        ...d,
        name: d.fileName || d.name || '—',
        fileName: d.fileName || d.name || '—',
        type: d.documentType || d.type || '',
        documentType: d.documentType || d.type || '',
        state: d.status || d.state || 'PENDING',
        status: d.status || d.state || 'PENDING',
      }))
    : [];
  return {
    ...raw,
    id,
    kycCaseId: id,
    customerName: fullName,
    occupation,
    annualIncomeRange,
    riskCategory: raw.riskCategory || cust.riskCategory || 'UNASSESSED',
    submittedAt: raw.submittedAt || raw.createdAt || null,
    history: buildKycHistory(raw, fullName, docs),
    customer: {
      ...cust,
      id: cust.customerId || raw.customerId,
      customerId: cust.customerId || raw.customerId,
      fullName,
      email: cust.email || cust.emailMasked || raw.email || raw.emailMasked || null,
      mobile: cust.mobile || cust.mobileNumber || cust.mobileMasked || raw.mobile || raw.mobileMasked || null,
      pan: cust.pan || cust.panMasked || raw.pan || raw.panMasked || null,
      dob: cust.dob || cust.dateOfBirth || raw.dob || null,
      occupation,
      annualIncome: annualIncomeRange,
      annualIncomeRange,
      riskCategory: raw.riskCategory || cust.riskCategory || 'UNASSESSED',
      address: normalizeAddress(cust.address || raw.address),
    },
    documents: docs,
  };
}

function normalizeCustomerFromKyc(kycRow) {
  const cust = kycRow.customer || {};
  const id = cust.customerId || kycRow.customerId;
  return {
    id,
    customerId: id,
    fullName: cust.fullName || kycRow.customerName || '—',
    email: cust.email || null,
    mobile: cust.mobile || null,
    pan: cust.pan || null,
    panMasked: cust.pan ? maskPan(cust.pan) : '—',
    dob: cust.dob || null,
    occupation: cust.occupation || kycRow.occupation || null,
    annualIncome: cust.annualIncome || kycRow.annualIncomeRange || null,
    annualIncomeRange: kycRow.annualIncomeRange || cust.annualIncomeRange || null,
    address: normalizeAddress(cust.address),
    kycStatus: kycRow.status || 'SUBMITTED',
    riskCategory: kycRow.riskCategory || 'UNASSESSED',
    createdAt: kycRow.submittedAt || kycRow.createdAt || null,
  };
}

// Derived rows have exactly the lifetime of their authenticated API response.
const customerLookups = new WeakMap();

async function buildCustomerLookup() {
  let raw;
  try {
    raw = unwrapArray(await apiRequest('/ops/api/v1/kyc/applications/details?status=ALL&query=', { isManager: true }));
  } catch (error) {
    raw = error.status === 404 ? await safeList('/ops/api/v1/kyc/applications') : [];
  }
  if (customerLookups.has(raw)) return customerLookups.get(raw);
  const kycRows = raw.map(normalizeKycRow);
  const byId = Object.create(null);
  const list = [];
  for (const row of kycRows) {
    const customer = normalizeCustomerFromKyc(row);
    if (!customer.id || byId[customer.id]) continue;
    byId[customer.id] = customer;
    list.push(customer);
  }
  const lookup = { list, byId, kycRows };
  customerLookups.set(raw, lookup);
  return lookup;
}

export function filterKycRows(rows, status, query) {
  const st = String(status || '').toUpperCase();
  const q = String(query || '').trim().toLowerCase();
  return rows.filter((r) => {
    if (st && st !== 'ALL') {
      if (st === 'UNDER_REVIEW') {
        if (!KYC_PENDING_STATUSES.includes(r.status)) return false;
      } else if (r.status !== st) {
        return false;
      }
    }
    if (q) {
      const hay = [r.id, r.customerId, r.customerName, r.customer?.email, r.customer?.pan];
      if (!hay.some((v) => String(v || '').toLowerCase().includes(q))) return false;
    }
    return true;
  });
}

export function filterCustomers(list, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return list;
  return list.filter((c) =>
    [c.fullName, c.id, c.email, c.mobile, c.pan].some((v) => String(v || '').toLowerCase().includes(q))
  );
}

function buildResolvedCustomer(raw, cust, fallbackName) {
  const fullName = fallbackName || cust?.fullName || raw.customerId || '—';
  const kycStatus = raw.kycStatus || cust?.kycStatus || null;
  const address = normalizeAddress(raw.address || cust?.address);
  return {
    ...(cust || {}),
    id: cust?.id || raw.customerId,
    customerId: cust?.customerId || raw.customerId,
    fullName,
    email: raw.email || cust?.email || null,
    mobile: raw.mobile || cust?.mobile || null,
    pan: raw.pan || cust?.pan || null,
    dob: raw.dob || cust?.dob || null,
    kycStatus,
    address,
  };
}

function normalizeAccountAppRow(raw, customerById = {}, productsByCode = {}) {
  const id = raw.accountApplicationId || raw.id;
  const prod = productsByCode[raw.productCode] || {};
  const cust = customerById[raw.customerId];
  const resolved = buildResolvedCustomer(raw, cust, raw.customerName);
  const initialFunding = raw.initialFundingAmount ?? raw.amount ?? 0;
  return {
    ...raw,
    id,
    accountApplicationId: id,
    customer: resolved,
    customerName: resolved.fullName,
    email: resolved.email,
    mobile: resolved.mobile,
    pan: resolved.pan,
    dob: resolved.dob,
    kycStatus: resolved.kycStatus,
    address: resolved.address,
    productName: raw.productName || prod.productName || raw.productCode,
    accountType: raw.accountType || prod.accountType,
    interestRate: raw.interestRate ?? prod.interestRate,
    initialFunding,
    amount: initialFunding,
    submittedAt: raw.submittedAt || raw.createdAt || null,
  };
}

function normalizeCardAppRow(raw, customerById = {}) {
  const id = raw.cardApplicationId || raw.id;
  const cust = customerById[raw.customerId];
  const isPlaceholder = !raw.customerName || /^Applicant\s*\(/i.test(raw.customerName);
  const resolved = buildResolvedCustomer(raw, cust, !isPlaceholder ? raw.customerName : cust?.fullName);
  return {
    ...raw,
    id,
    cardApplicationId: id,
    customer: resolved,
    customerName: resolved.fullName,
    email: resolved.email,
    mobile: resolved.mobile,
    kycStatus: resolved.kycStatus,
    address: resolved.address,
    submittedAt: raw.submittedAt || raw.createdAt || null,
  };
}

function normalizeLoanAppRow(raw, customerById = {}) {
  const id = raw.loanApplicationId || raw.id;
  const cust = customerById[raw.customerId];
  const resolvedName = raw.customerName || raw.applicantName || cust?.fullName || raw.customerId || '—';
  const resolved = buildResolvedCustomer(raw, cust, resolvedName);
  return {
    ...raw,
    id,
    loanApplicationId: id,
    customer: resolved,
    customerName: resolvedName,
    applicantName: raw.applicantName || resolvedName,
    fullName: raw.fullName || resolvedName,
    amount: raw.approvedAmount ?? raw.requestedAmount ?? raw.amount ?? 0,
    submittedAt: raw.submittedAt || raw.createdAt || null,
  };
}

function normalizeInvestmentAppRow(raw, customerById = {}) {
  const id = raw.investmentApplicationId || raw.id;
  const cust = customerById[raw.customerId];
  const applicant = raw.applicant || {};
  const resolvedName = applicant.fullName || raw.applicantName || raw.fullName || raw.customerName || cust?.fullName || raw.customerId || '—';
  const resolved = buildResolvedCustomer(
    {
      ...raw,
      email: applicant.email || raw.email,
      mobile: applicant.mobile || raw.mobile,
      pan: applicant.panNumber || applicant.pan || raw.pan,
      dob: applicant.dob || raw.dob,
    },
    cust,
    resolvedName,
  );
  return {
    ...raw,
    id,
    customer: resolved,
    customerName: resolved.fullName,
    applicant: {
      ...applicant,
      fullName: resolved.fullName,
      email: applicant.email || resolved.email,
      mobile: applicant.mobile || resolved.mobile,
      panNumber: applicant.panNumber || applicant.pan || resolved.pan,
      dob: applicant.dob || resolved.dob,
      kycStatus: applicant.kycStatus || resolved.kycStatus,
      address: applicant.address || resolved.address,
    },
  };
}

function queueSummary(rows, pendingStatuses) {
  const pending = rows.filter((r) => pendingStatuses.includes(r.status));
  let oldestAt = null;
  for (const r of pending) {
    const ts = r.submittedAt || r.createdAt;
    if (!ts) continue;
    if (!oldestAt || new Date(ts) < new Date(oldestAt)) oldestAt = ts;
  }
  return { count: pending.length, oldestAt };
}

function toDecisionAuditRow({ id, at, actor, actorRole, action, entity, entityId, outcome, detail }) {
  return {
    id,
    at,
    timestamp: at,
    actor: actor || 'Operations Staff',
    actorName: actor || 'Operations Staff',
    actorRole: actorRole || 'STAFF',
    action,
    entity,
    entityType: entity,
    entityId,
    target: entityId,
    outcome: outcome || 'COMPLETED',
    detail: detail || '',
    details: detail || '',
  };
}

const directRead = (_, load) => load();

async function aggregateOperationalAuditRows(managerUser = null, read = directRead) {
  const can = section => !managerUser || hasSectionAccess(section, managerUser);
  const [dirLookup, accRows, cardRows, loanRows, invApps, rawTickets, paymentAuditRes] = await Promise.all([
    read('kyc:directory', () => can('customers') ? buildCustomerLookup() : { list: [], kycRows: [] }),
    read('accountApps', () => can('accounts') ? safeList('/ops/api/v1/account-applications?limit=100') : []),
    read('cardApps', () => can('cards') ? safeList('/ops/api/v1/cards/applications') : []),
    read('loans', () => can('loans') ? safeList('/api/v1/loans/ops/applications?size=100') : []),
    read('investments', () => can('investments') ? safeList('/api/v1/investments/applications') : []),
    read('support', () => can('tickets') ? safeList('/ops/api/v1/support/tickets') : []),
    read('accounts:audit', () => can('audit') ? apiRequest('/ops/api/v1/payments/audit-logs?page=0&size=50', { isManager: true }).catch(() => null) : null),
  ]);

  const entries = [];
  for (const a of unwrapArray(paymentAuditRes)) {
    entries.push(toDecisionAuditRow({
      id: a.id || `PAY-AUD-${entries.length}`,
      at: a.createdAt,
      actor: a.actorId,
      actorRole: a.actorRole,
      action: a.action || 'PAYMENT_EVENT',
      entity: a.resourceType || 'Payment',
      entityId: a.resourceId || '—',
      outcome: 'SUCCESS',
      detail: a.details || '',
    }));
  }

  for (const k of (dirLookup?.kycRows || [])) {
    if (KYC_PENDING_STATUSES.includes(k.status)) continue;
    entries.push(toDecisionAuditRow({
      id: `KYC-AUD-${k.id}`,
      at: k.reviewedAt || k.updatedAt || k.submittedAt,
      actor: k.reviewedBy || 'KYC Operations',
      actorRole: 'KYC_OFFICER',
      action: `KYC_${k.status}`,
      entity: 'KYC Case',
      entityId: k.id,
      outcome: k.status,
      detail: `${k.customerName || k.customerId} · Risk ${k.riskCategory || 'UNASSESSED'}`,
    }));
  }

  for (const a of accRows) {
    if (ACCOUNT_PENDING_STATUSES.includes(a.status)) continue;
    const id = a.accountApplicationId || a.id;
    entries.push(toDecisionAuditRow({
      id: `ACC-AUD-${id}`,
      at: a.decidedAt || a.updatedAt || a.submittedAt,
      actor: 'Account Operations',
      actorRole: 'ACCOUNT_OPS',
      action: `ACCOUNT_APPLICATION_${a.status}`,
      entity: 'Account Application',
      entityId: id,
      outcome: a.status,
      detail: `${a.customerId} · ${a.productCode}`,
    }));
  }

  for (const c of cardRows) {
    if (CARD_PENDING_STATUSES.includes(c.status)) continue;
    const id = c.cardApplicationId || c.id;
    entries.push(toDecisionAuditRow({
      id: `CARD-AUD-${id}`,
      at: c.decidedAt || c.updatedAt || c.submittedAt || c.createdAt,
      actor: 'Card Operations',
      actorRole: 'ACCOUNT_OPS',
      action: `CARD_APPLICATION_${c.status}`,
      entity: 'Card Application',
      entityId: id,
      outcome: c.status,
      detail: `${c.customerId} · ${c.productName || c.cardName || c.productSlug || ''}`,
    }));
  }

  for (const l of loanRows) {
    if (LOAN_PENDING_STATUSES.includes(l.status)) continue;
    const id = l.loanApplicationId || l.id;
    entries.push(toDecisionAuditRow({
      id: `LOAN-AUD-${id}`,
      at: l.updatedAt || l.createdAt,
      actor: 'Loan Operations',
      actorRole: 'MANAGER',
      action: `LOAN_${l.status}`,
      entity: 'Loan Application',
      entityId: id,
      outcome: l.status,
      detail: `${l.customerId} · ₹${Number(l.approvedAmount ?? l.requestedAmount ?? 0).toLocaleString('en-IN')}`,
    }));
  }

  for (const inv of invApps) {
    const id = inv.applicationId || inv.id;
    const st = String(inv.status || '').toUpperCase();
    entries.push(toDecisionAuditRow({
      id: `INV-AUD-${id}-${st}`,
      at: inv.updatedAt || inv.submittedAt || inv.createdAt,
      actor: inv.reviewedBy || 'Investment Operations',
      actorRole: 'OPERATIONS',
      action: `INVESTMENT_${st}`,
      entity: 'Investment Application',
      entityId: id,
      outcome: st,
      detail: `${inv.customerId} · ${inv.productCode || inv.kind || 'Deposit'} · ₹${Number(inv.principalAmount ?? inv.monthlyAmount ?? inv.annualAmount ?? 0).toLocaleString('en-IN')}`,
    }));
  }

  for (const t of rawTickets) {
    const id = t.ticketNumber || t.id;
    const st = String(t.status || 'OPEN').toUpperCase();
    entries.push(toDecisionAuditRow({
      id: `TKT-AUD-${id}-${st}`,
      at: t.updatedAt || t.createdAt,
      actor: st === 'OPEN' ? (t.customerName || t.customerId) : 'Customer Support',
      actorRole: st === 'OPEN' ? 'CUSTOMER' : 'CUSTOMER_SUPPORT',
      action: `TICKET_${st}`,
      entity: 'Support Ticket',
      entityId: id,
      outcome: st,
      detail: `${t.customerId} · ${t.subject || t.category || ''}`,
    }));
  }

  return entries.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const UI_TO_BACKEND_PERMS = {
  'customers.read': 'CUSTOMER_VIEW',
  'customers.update': 'CUSTOMER_MANAGE',
  'kyc.read': 'KYC_MANAGEMENT',
  'kyc.review': 'KYC_REVIEW',
  'kyc.approve': 'KYC_APPROVE',
  'accounts.read': 'ACCOUNT_APPLICATION_READ_ALL',
  'accounts.review': 'ACCOUNT_MANAGEMENT',
  'accounts.approve': 'ACCOUNT_APPLICATION_APPROVE',
  'loans.read': 'LOAN_REVIEW',
  'loans.review': 'LOAN_MANAGEMENT',
  'loans.disburse': 'LOAN_DISBURSE',
  'cards.read': 'CARD_APPLICATION_READ_ALL',
  'cards.issue': 'CARD_APPLICATION_APPROVE',
  'cards.approve': 'CARD_MANAGEMENT',
  'cards.block': 'CARD_BLOCK',
  'investments.read': 'INVESTMENT_VIEW',
  'investments.review': 'INVESTMENT_MANAGEMENT',
  'investments.book': 'INVESTMENT_BOOK',
  'support.reply': 'SUPPORT_REPLY',
  'staff.manage': 'USER_MANAGE',
  'roles.manage': 'ROLE_MANAGE',
  'audit.read': 'REPORT_VIEW',
  'reports.read': 'REPORT_MANAGEMENT',
};

const BACKEND_TO_UI_PERMS = Object.fromEntries(
  Object.entries(UI_TO_BACKEND_PERMS).map(([ui, backend]) => [backend, ui])
);

const ROLE_DEFAULT_TITLES = {
  ADMIN: 'System Administrator',
  MANAGER: 'Branch Manager',
  BANK_MANAGER: 'Branch Manager',
  OPERATIONS: 'Operations Specialist',
  CUSTOMER: 'Retail Customer',
};

function normalizeBackendRoleName(role) {
  const upper = String(role || 'OPERATIONS').trim().toUpperCase();
  return upper === 'BANK_MANAGER' ? 'MANAGER' : upper;
}

function upsertCachedStaffUser(staffId, updater) {
  const list = readLocalJson(CREATED_STAFF_STORAGE_KEY, []);
  const arr = Array.isArray(list) ? [...list] : [];
  let idx = arr.findIndex((u) => u.id === staffId || u.email === staffId);
  if (idx === -1) {
    const known = getKnownStaffUsers().find((u) => u.id === staffId || u.email === staffId);
    if (known) {
      arr.unshift(known);
      idx = 0;
    }
  }
  if (idx !== -1) {
    arr[idx] = updater({ ...arr[idx] });
    writeLocalJson(CREATED_STAFF_STORAGE_KEY, arr);
    return arr[idx];
  }
  return null;
}

async function syncUserPermissionOverrides(userId, overridesMap, { explicitPermissions } = {}) {
  const cleanOverrides = {};
  Object.entries(overridesMap || {}).forEach(([code, effect]) => {
    if (effect === 'ALLOW' || effect === 'DENY') cleanOverrides[code] = effect;
  });

  if (UUID_RE.test(String(userId || ''))) {
    const [summary, catalogRaw] = await Promise.all([
      apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/permissions`, { isManager: true }).catch(() => null),
      safeList('/api/v1/admin/permissions'),
    ]);
    const backendCodeSet = new Set(catalogRaw.map((p) => p.code));
    const directByCode = new Map((summary?.directPermissions || []).map((d) => [d.permissionCode, d]));

    for (const [uiCode, rawEffect] of Object.entries(overridesMap || {})) {
      const effect = rawEffect || 'INHERIT';
      const backendCode = UI_TO_BACKEND_PERMS[uiCode] || uiCode;
      if (backendCodeSet.size > 0 && !backendCodeSet.has(backendCode)) continue;
      const existing = directByCode.get(backendCode);
      if (effect === 'INHERIT') {
        if (existing?.permissionId) {
          await apiRequest(
            `/api/v1/admin/users/${encodeURIComponent(userId)}/permissions/${encodeURIComponent(existing.permissionId)}`,
            { method: 'DELETE', isManager: true }
          );
        }
      } else if (effect === 'ALLOW' || effect === 'DENY') {
        if (!existing || existing.effect !== effect) {
          await apiRequest(
            `/api/v1/admin/users/${encodeURIComponent(userId)}/permissions`,
            {
              method: 'POST',
              isManager: true,
              body: JSON.stringify({ permissionCode: backendCode, effect }),
            }
          );
        }
      }
    }
  }

  return upsertCachedStaffUser(userId, (entry) => ({
    ...entry,
    ...(Array.isArray(explicitPermissions) ? { permissions: explicitPermissions } : {}),
    permissionOverrides: cleanOverrides,
  }));
}

function getKnownStaffUsers() {
  const stored = readLocalJson(CREATED_STAFF_STORAGE_KEY, []);
  const list = Array.isArray(stored) ? [...stored] : [];
  if (typeof localStorage !== 'undefined') {
    try {
      const currentRaw = localStorage.getItem('finedge_manager_user');
      if (currentRaw) {
        const cur = JSON.parse(currentRaw);
        const curId = cur.id || cur.email;
        if (curId && !list.some((u) => u.id === curId || u.email === cur.email)) {
          list.unshift({
            id: curId,
            name: cur.fullName || cur.name || cur.email || 'Active Staff',
            email: cur.email,
            mobile: cur.mobile || '—',
            type: 'STAFF',
            role: cur.role || 'ADMIN',
            roleTitle: cur.role || 'ADMIN',
            department: cur.department || 'Operations',
            status: 'ACTIVE',
            permissions: ROLE_TEMPLATES[cur.role] || [],
            permissionOverrides: {},
            createdAt: cur.createdAt || null,
          });
        }
      }
    } catch {}
  }
  return list;
}

export const managerService = {
  // Operational Dashboard Metrics & Reports (live multi-service aggregation)
  async getReportsSummary(managerUser = null, read = directRead) {
    const can = section => !managerUser || hasSectionAccess(section, managerUser);
    const [dir, accApps, loanApps, cardApps, invApps, invDash, rawTickets, branchesRes] = await Promise.all([
      read('kyc:directory', () => can('customers') ? buildCustomerLookup() : { list: [], kycRows: [] }),
      read('accountApps', () => can('accounts') ? safeList('/ops/api/v1/account-applications?limit=100') : []),
      read('loans', () => can('loans') ? safeList('/api/v1/loans/ops/applications?size=100') : []),
      read('cardApps', () => can('cards') ? safeList('/ops/api/v1/cards/applications') : []),
      read('investments', () => can('investments') ? safeList('/api/v1/investments/applications') : []),
      read('investments:dashboard', () => can('investments') ? apiRequest('/api/v1/investments/ops/dashboard', { isManager: true }).catch(() => null) : null),
      read('support', () => can('tickets') ? safeList('/ops/api/v1/support/tickets') : []),
      read('catalogue:branches', () => can('branches') ? safeList('/ops/api/v1/branches') : []),
    ]);

    const approvedAccs = accApps.filter((a) => a.status === 'APPROVED');
    const activeLoans = loanApps.filter((l) => l.status === 'ACTIVE' || l.status === 'DISBURSED');
    const issuedCards = cardApps.filter((c) => c.status === 'APPROVED' || c.status === 'ISSUED');
    const bookedInvStatuses = new Set(['BOOKED', 'ACTIVE', 'APPROVED']);
    const pendingInvStatuses = ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENT_VERIFICATION', 'VERIFICATION'];
    const pendingInvApps = invDash?.pendingApplications?.length ? invDash.pendingApplications : invApps;
    const bookedInvestmentsCount = invApps.filter((i) => bookedInvStatuses.has(String(i.status || '').toUpperCase())).length
      || (invDash?.maturingInvestments?.length || 0);
    const openTickets = rawTickets.map((t) => ({
      ...t,
      status: String(t.status || 'OPEN').toUpperCase(),
      submittedAt: t.createdAt || t.updatedAt,
    }));

    return {
      customers: dir.list.length,
      accounts: approvedAccs.length,
      totalDeposits: approvedAccs.reduce((sum, a) => sum + Number(a.initialFundingAmount ?? a.amount ?? 0), 0),
      activeLoans: activeLoans.length,
      loanBook: activeLoans.reduce((sum, l) => sum + Number(l.approvedAmount ?? l.requestedAmount ?? l.amount ?? 0), 0),
      cardsIssued: issuedCards.length,
      investments: bookedInvestmentsCount,
      branchesCount: branchesRes.length,
      openAlertsCount: Number(invDash?.openAlertsCount ?? 0),
      queues: {
        kycPending: queueSummary(dir.kycRows, KYC_PENDING_STATUSES),
        accountAppsPending: queueSummary(accApps, ACCOUNT_PENDING_STATUSES),
        loanAppsPending: queueSummary(loanApps, LOAN_PENDING_STATUSES),
        cardAppsPending: queueSummary(cardApps, CARD_PENDING_STATUSES),
        investmentAppsPending: queueSummary(pendingInvApps, pendingInvStatuses),
        ticketsOpen: queueSummary(openTickets, ['OPEN', 'IN_PROGRESS', 'WAITING_ON_CUSTOMER', 'PENDING']),
      },
    };
  },

  async getLiveEvents({ managerUser = null, limit = 25, read = directRead } = {}) {
    const can = (section) => !managerUser || hasSectionAccess(section, managerUser);
    const [
      dir,
      notifRes,
      accApps,
      loanApps,
      cardApps,
      invDash,
      rawTickets,
    ] = await Promise.all([
      read('kyc', () => can('kyc') || can('customers') ? buildCustomerLookup() : { byId: {}, kycRows: [] }),
      read('notifications', () => apiRequest('/api/v1/notifications?limit=30', { isManager: true }).catch(() => null)),
      read('accountApps', () => can('accounts') ? safeList('/ops/api/v1/account-applications?limit=100') : Promise.resolve([])),
      read('loans', () => can('loans') ? safeList('/api/v1/loans/ops/applications?size=100') : Promise.resolve([])),
      read('cardApps', () => can('cards') ? safeList('/ops/api/v1/cards/applications') : Promise.resolve([])),
      read('investments', () => can('investments') ? apiRequest('/api/v1/investments/ops/dashboard', { isManager: true }).catch(() => null) : Promise.resolve(null)),
      read('support', () => can('tickets') ? safeList('/ops/api/v1/support/tickets') : Promise.resolve([])),
    ]);

    const nameOf = (customerId, fallback) =>
      dir.byId?.[customerId]?.fullName || fallback || customerId || 'Customer';

    const events = [];

    for (const n of unwrapArray(notifRes)) {
      events.push({
        id: `NOTIF-${n.id || n.notificationId}`,
        notificationId: n.id || n.notificationId,
        source: 'NOTIFICATION',
        eventType: n.eventType || 'SYSTEM_ALERT',
        section: 'dashboard',
        to: '/manager/dashboard',
        title: n.title || 'Staff Notification',
        detail: n.body || '',
        customerId: n.customerId,
        customerName: nameOf(n.customerId, null),
        status: n.read ? 'READ' : 'NEW',
        isPending: !n.read,
        at: n.createdAt || null,
      });
    }

    if (can('accounts')) {
      for (const a of accApps) {
        const id = a.accountApplicationId || a.id;
        const status = String(a.status || 'UNDER_REVIEW').toUpperCase();
        const isPending = ACCOUNT_PENDING_STATUSES.includes(status);
        const amt = Number(a.initialFundingAmount ?? a.amount ?? 0);
        events.push({
          id: `EVT-ACC-${id}-${status}`,
          source: 'QUEUE',
          eventType: isPending ? 'ACCOUNT_REQUESTED' : `ACCOUNT_${status}`,
          section: 'accounts',
          to: '/manager/accounts',
          title: isPending
            ? `New Account Request · ${a.productCode || 'Account'}`
            : `Account Application ${status}`,
          detail: `${nameOf(a.customerId, a.customerName)} · Funding ₹${amt.toLocaleString('en-IN')}${a.ifscCode ? ` · ${a.ifscCode}` : ''}`,
          customerId: a.customerId,
          customerName: nameOf(a.customerId, a.customerName),
          status,
          isPending,
          at: a.decidedAt || a.updatedAt || a.submittedAt || a.createdAt || null,
        });
      }
    }

    if (can('kyc')) {
      for (const k of dir.kycRows || []) {
        const status = String(k.status || 'SUBMITTED').toUpperCase();
        const isPending = KYC_PENDING_STATUSES.includes(status);
        events.push({
          id: `EVT-KYC-${k.id}-${status}`,
          source: 'QUEUE',
          eventType: isPending ? 'KYC_SUBMITTED' : `KYC_${status}`,
          section: 'kyc',
          to: '/manager/kyc',
          title: isPending ? 'KYC Verification Submitted' : `KYC Case ${status}`,
          detail: `${k.customerName || k.customerId} · Risk ${k.riskCategory || 'UNASSESSED'}`,
          customerId: k.customerId,
          customerName: k.customerName,
          status,
          isPending,
          at: k.reviewedAt || k.updatedAt || k.submittedAt || null,
        });
      }
    }

    if (can('cards')) {
      for (const c of cardApps) {
        const id = c.cardApplicationId || c.id;
        const status = String(c.status || 'PENDING').toUpperCase();
        const isPending = CARD_PENDING_STATUSES.includes(status);
        events.push({
          id: `EVT-CARD-${id}-${status}`,
          source: 'QUEUE',
          eventType: isPending ? 'CARD_REQUESTED' : `CARD_${status}`,
          section: 'cards',
          to: '/manager/cards',
          title: isPending
            ? `New Card Application · ${c.productName || c.cardName || c.cardType || 'Card'}`
            : `Card Application ${status}`,
          detail: `${nameOf(c.customerId, c.customerName)}${c.requestedLimit ? ` · Limit ₹${Number(c.requestedLimit).toLocaleString('en-IN')}` : ''}`,
          customerId: c.customerId,
          customerName: nameOf(c.customerId, c.customerName),
          status,
          isPending,
          at: c.decidedAt || c.updatedAt || c.submittedAt || c.createdAt || null,
        });
      }
    }

    if (can('loans')) {
      for (const l of loanApps) {
        const id = l.loanApplicationId || l.id;
        const status = String(l.status || 'SUBMITTED').toUpperCase();
        const isPending = LOAN_PENDING_STATUSES.includes(status);
        const amt = Number(l.approvedAmount ?? l.requestedAmount ?? l.amount ?? 0);
        events.push({
          id: `EVT-LOAN-${id}-${status}`,
          source: 'QUEUE',
          eventType: isPending ? 'LOAN_APPLIED' : `LOAN_${status}`,
          section: 'loans',
          to: '/manager/loans',
          title: isPending
            ? `New Loan Application · ${l.productCode || 'Loan'}`
            : `Loan Application ${status}`,
          detail: `${nameOf(l.customerId, l.customerName)} · ₹${amt.toLocaleString('en-IN')}`,
          customerId: l.customerId,
          customerName: nameOf(l.customerId, l.customerName),
          status,
          isPending,
          at: l.updatedAt || l.submittedAt || l.createdAt || null,
        });
      }
    }

    if (can('investments')) {
      const invApps = invDash?.pendingApplications || [];
      for (const inv of invApps) {
        const id = inv.applicationId || inv.id;
        const status = String(inv.status || 'SUBMITTED').toUpperCase();
        const isPending = ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENT_VERIFICATION', 'VERIFICATION'].includes(status);
        const amt = Number(inv.principalAmount ?? inv.monthlyAmount ?? inv.annualAmount ?? 0);
        events.push({
          id: `EVT-INV-${id}-${status}`,
          source: 'QUEUE',
          eventType: isPending ? 'INVESTMENT_REQUESTED' : `INVESTMENT_${status}`,
          section: 'investments',
          to: '/manager/investments',
          title: isPending
            ? `Investment Request · ${inv.productCode || inv.kind || 'Deposit'}`
            : `Investment ${status}`,
          detail: `${nameOf(inv.customerId, inv.customerName)} · ₹${amt.toLocaleString('en-IN')}`,
          customerId: inv.customerId,
          customerName: nameOf(inv.customerId, inv.customerName),
          status,
          isPending,
          at: inv.updatedAt || inv.submittedAt || inv.createdAt || null,
        });
      }
    }

    if (can('tickets')) {
      for (const t of rawTickets) {
        const id = t.ticketNumber || t.id;
        const status = String(t.status || 'OPEN').toUpperCase();
        const isPending = ['OPEN', 'IN_PROGRESS', 'PENDING'].includes(status);
        events.push({
          id: `EVT-TKT-${id}-${status}`,
          source: 'QUEUE',
          eventType: isPending ? 'TICKET_OPENED' : `TICKET_${status}`,
          section: 'tickets',
          to: '/manager/support',
          title: isPending
            ? `Support Ticket · ${t.subject || id}`
            : `Support Ticket ${status}`,
          detail: `${nameOf(t.customerId, t.customerName)} · ${t.category || 'Support'}`,
          customerId: t.customerId,
          customerName: nameOf(t.customerId, t.customerName),
          status,
          isPending,
          at: t.updatedAt || t.createdAt || null,
        });
      }
    }

    events.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
    const sliced = events.slice(0, limit);
    const pendingCount = events.filter((e) => e.isPending).length;
    const backendUnreadCount = events.filter((e) => e.source === 'NOTIFICATION' && e.isPending).length;
    return { events: sliced, totalCount: events.length, pendingCount, backendUnreadCount };
  },

  async getMetrics() {
    return this.getReportsSummary();
  },

  async getMyDecisions(limit = 10, managerUser = null, read = directRead) {
    const rows = await aggregateOperationalAuditRows(managerUser, read);
    return rows.slice(0, limit);
  },

  // Customers Directory
  async getCustomers(query = '') {
    const { list } = await buildCustomerLookup();
    return filterCustomers(list, query);
  },

  async getCustomerDetail(customerId) {
    const [dir, accApps, cardApps, loanApps, rawTickets, invApps] = await Promise.all([
      buildCustomerLookup(),
      safeList('/ops/api/v1/account-applications?limit=100'),
      safeList('/ops/api/v1/cards/applications'),
      safeList('/api/v1/loans/ops/applications?size=100'),
      safeList('/ops/api/v1/support/tickets'),
      safeList('/api/v1/investments/applications'),
    ]);
    const customer = dir.byId[customerId] || { id: customerId, customerId, fullName: customerId, kycStatus: 'SUBMITTED' };
    const accounts = accApps
      .filter((a) => a.customerId === customerId && a.status === 'APPROVED')
      .map((a) => ({
        id: a.createdAccountId || a.accountApplicationId,
        productName: a.productCode,
        type: a.productCode,
        accountNumber: a.createdAccountId || a.accountApplicationId,
        openedAt: a.submittedAt,
        balance: a.initialFundingAmount ?? 0,
        status: 'ACTIVE',
      }));
    const cards = cardApps
      .filter((c) => c.customerId === customerId)
      .map((c) => normalizeCardAppRow(c, dir.byId));
    const loans = loanApps
      .filter((l) => l.customerId === customerId)
      .map((l) => normalizeLoanAppRow(l, dir.byId));
    const tickets = rawTickets
      .filter((t) => t.customerId === customerId)
      .map((t) => ({ ...t, id: t.id || t.ticketNumber }));
    const investments = invApps.filter((i) => i.customerId === customerId);

    return { customer, accounts, loans, cards, tickets, investments };
  },

  async revealCustomerPan(customerId) {
    const { byId } = await buildCustomerLookup();
    const cust = byId[customerId];
    return { pan: cust?.pan || '—' };
  },

  async createCustomer(customerData) {
    return apiRequest('/api/v1/customers/applicant', {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(customerData)
    });
  },

  // KYC Queue & Approvals
  async getKycApplications({ status = '', query = '' } = {}) {
    const { kycRows: rows } = await buildCustomerLookup();
    return filterKycRows(rows, status, query);
  },

  async getKycCase(caseId) {
    const { kycRows: rows } = await buildCustomerLookup();
    const found = rows.find((r) => r.id === caseId || r.kycCaseId === caseId);
    if (found) return found;
    const raw = await apiRequest(`/ops/api/v1/kyc/applications/${encodeURIComponent(caseId)}`, { isManager: true });
    return normalizeKycRow(raw);
  },

  async approveKyc(kycCaseId, { remarks = 'All documents verified', riskCategory = 'LOW' } = {}) {
    return apiRequest(`/ops/api/v1/kyc/${kycCaseId}/approve`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify({ remarks, riskCategory })
    });
  },

  async rejectKyc(kycCaseId, { remarks = 'Documents blurry or invalid' } = {}) {
    return apiRequest(`/ops/api/v1/kyc/${kycCaseId}/reject`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify({ remarks, riskCategory: 'HIGH' })
    });
  },

  async fetchKycDocumentPreview(documentReferenceId) {
    const token = getManagerToken();
    const url = `${BASE_URL}/ops/api/v1/kyc/documents/${encodeURIComponent(documentReferenceId)}/content`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData?.detail || errData?.message || 'Failed to load KYC document preview');
    }
    const blob = await response.blob();
    return {
      url: URL.createObjectURL(blob),
      mimeType: blob.type || '',
      isObjectUrl: true,
    };
  },

  async verifyKycDocument(documentReferenceId) {
    return apiRequest(`/ops/api/v1/kyc/documents/${encodeURIComponent(documentReferenceId)}/verify`, {
      method: 'POST',
      isManager: true,
    });
  },

  async rejectKycDocument(documentReferenceId) {
    return apiRequest(`/ops/api/v1/kyc/documents/${encodeURIComponent(documentReferenceId)}/reject`, {
      method: 'POST',
      isManager: true,
    });
  },

  // Account Applications Review
  async getAccountApplications({ read = directRead } = {}) {
    const [apps, dir, products] = await Promise.all([
      read('accountApps:rows', () => safeList('/ops/api/v1/account-applications?limit=100')),
      read('kyc:lookup', () => buildCustomerLookup()),
      read('catalogue:products', () => safeList('/api/v1/account-products')),
    ]);
    const productsByCode = Object.fromEntries(products.map((p) => [p.productCode, p]));
    return apps.map((r) => normalizeAccountAppRow(r, dir.byId, productsByCode));
  },

  async approveAccountApplication(accountApplicationId, payload = {}) {
    return apiRequest(`/ops/api/v1/account-applications/${accountApplicationId}/approve`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload)
    });
  },

  async rejectAccountApplication(accountApplicationId, { reasonCode, remarks = 'Application requirements not met' } = {}) {
    return apiRequest(`/ops/api/v1/account-applications/${accountApplicationId}/reject`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify({
        reasonCode: reasonCode || 'OTHER',
        remarks,
      })
    });
  },

  async requestInfoAccountApplication(accountApplicationId, { remarks = 'Additional details required' } = {}) {
    return apiRequest(`/ops/api/v1/accounts/applications/${accountApplicationId}/request-info`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify({ remarks })
    });
  },

  // Card Applications Review
  async getCardApplications({ read = directRead } = {}) {
    const [cards, dir] = await Promise.all([
      read('cardApps:rows', () => safeList('/ops/api/v1/cards/applications')),
      read('kyc:lookup', () => buildCustomerLookup()),
    ]);
    return cards.map((c) => normalizeCardAppRow(c, dir.byId));
  },

  async approveCardApplication(cardApplicationId, { limit, approvedLimit } = {}) {
    return apiRequest(`/ops/api/v1/cards/applications/${cardApplicationId}/approve`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify({ limit: limit || approvedLimit, approvedLimit: limit || approvedLimit })
    });
  },

  async rejectCardApplication(cardApplicationId, { remarks = 'Credit criteria not met' } = {}) {
    return apiRequest(`/ops/api/v1/cards/applications/${cardApplicationId}/reject`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify({ remarks })
    });
  },

  // Loan Applications Review & Disbursement
  async getLoanApplications({ read = directRead } = {}) {
    const [loans, dir] = await Promise.all([
      read('loans:rows', () => safeList('/api/v1/loans/ops/applications?size=100')),
      read('kyc:lookup', () => buildCustomerLookup()),
    ]);
    return loans.map((l) => normalizeLoanAppRow(l, dir.byId));
  },

  async decideLoanApplication(appId, payload = {}) {
    const base = `/api/v1/loans/ops/applications/${encodeURIComponent(appId)}`;
    const decision = String(payload.decision || payload.status || 'APPROVED').toUpperCase();
    const submitDecision = async () => {
      if (decision === 'REJECTED') {
        return apiRequest(`${base}/reject`, {
          method: 'POST',
          isManager: true,
          body: JSON.stringify({
            reason: payload.reasonCode || payload.reason || payload.note || 'Credit criteria not met',
            remarks: payload.note || payload.remarks || 'Rejected during underwriting review',
          })
        });
      }
      if (decision === 'REQUEST_DOCS' || decision === 'INFO_REQUIRED') {
        return apiRequest(`${base}/request-info`, {
          method: 'POST',
          isManager: true,
          body: JSON.stringify({
            reason: payload.reasonCode || payload.reason || 'Additional documents required',
            remarks: payload.note || payload.remarks || 'Please provide supporting documents',
          })
        });
      }
      return apiRequest(`${base}/approve`, {
        method: 'POST',
        isManager: true,
        body: JSON.stringify({
          sanctionedAmount: payload.sanctionedAmount ? Number(payload.sanctionedAmount) : undefined,
          interestRate: (payload.sanctionedRate || payload.interestRate) ? Number(payload.sanctionedRate || payload.interestRate) : undefined,
          tenureMonths: payload.tenureMonths ? Number(payload.tenureMonths) : undefined,
          remarks: payload.note || payload.remarks || 'Approved by credit operations',
        })
      });
    };

    if (String(payload.currentStatus || '').toUpperCase() === 'SUBMITTED') {
      await apiRequest(`${base}/review`, {
        method: 'POST',
        isManager: true,
        body: JSON.stringify({ reason: 'REVIEW_STARTED', remarks: 'Moved to underwriting review' })
      });
      return await submitDecision();
    }

    try {
      return await submitDecision();
    } catch (err) {
      if (err?.status === 409) {
        await apiRequest(`${base}/review`, {
          method: 'POST',
          isManager: true,
          body: JSON.stringify({ reason: 'REVIEW_STARTED', remarks: 'Moved to underwriting review' })
        });
        return await submitDecision();
      }
      throw err;
    }
  },

  async disburseLoan(appId, payload = {}) {
    return apiRequest(`/api/v1/loans/ops/applications/${encodeURIComponent(appId)}/disburse`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify({
        reason: payload.reason || 'DISBURSEMENT_COMPLETED',
        remarks: payload.remarks || 'Loan disbursed to customer account',
      })
    });
  },

  // Investment Applications Review & Booking
  async getInvestmentApplications({ read = directRead } = {}) {
    const [apps, dir] = await Promise.all([
      read('investments:rows', () => safeList('/api/v1/investments/applications')),
      read('kyc:lookup', () => buildCustomerLookup()),
    ]);
    return apps.map((a) => normalizeInvestmentAppRow(a, dir.byId));
  },

  async decideInvestmentApplication(appId, payload = {}) {
    return apiRequest(`/ops/api/v1/investments/applications/${encodeURIComponent(appId)}/decide`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload)
    });
  },

  async bookInvestmentApplication(appId, payload = {}) {
    return apiRequest(`/ops/api/v1/investments/applications/${encodeURIComponent(appId)}/book`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload)
    });
  },

  // Support Tickets
  async listAllTickets({ status, category, priority, q } = {}) {
    const params = new URLSearchParams();
    if (status && status !== 'ALL') params.set('status', status);
    if (category && category !== 'ALL') params.set('category', category);
    if (priority && priority !== 'ALL') params.set('priority', priority);
    if (q && q.trim()) params.set('q', q.trim());
    const qs = params.toString();
    const tickets = await safeList(`/ops/api/v1/support/tickets${qs ? `?${qs}` : ''}`);
    return tickets.map((t) => ({
      ...t,
      id: t.ticketNumber || t.id || t.ticketId,
      ticketNumber: t.ticketNumber || t.id || t.ticketId,
      ticketId: t.ticketId || t.ticketNumber || t.id,
      customer: t.customer || {
        customerId: t.customerId,
        fullName: t.customerName || t.customerId || 'Customer',
        email: t.customerEmail || null,
      },
    }));
  },

  async getTicketSummary() {
    return apiRequest('/ops/api/v1/support/tickets/summary', { isManager: true });
  },

  async replyTicket(ticketId, payload = {}) {
    return apiRequest(`/ops/api/v1/support/tickets/${encodeURIComponent(ticketId)}/reply`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify({
        body: payload.body,
        actor: payload.actor,
        actorRole: payload.actorRole,
        ...(payload.status ? { status: payload.status } : {}),
      })
    });
  },

  async setTicketStatus(ticketId, status, note = null) {
    return apiRequest(`/ops/api/v1/support/tickets/${encodeURIComponent(ticketId)}/status`, {
      method: 'PATCH',
      isManager: true,
      body: JSON.stringify({
        status,
        ...(note ? { note } : {}),
      })
    });
  },

  // Staff & Unified User Management
  async getStaffUsers() {
    return getKnownStaffUsers();
  },

  async createStaffUser(staffData) {
    const isAdminRole =
      staffData.roleType === 'ADMIN' ||
      staffData.role === 'ADMIN' ||
      staffData.specificRole === 'ADMIN';
    const isManagerRole =
      !isAdminRole &&
      (['MANAGER', 'BANK_MANAGER'].includes(staffData.roleType) ||
        ['MANAGER', 'BANK_MANAGER'].includes(staffData.role) ||
        staffData.specificRole === 'BANK_MANAGER');
    const useManagerProvisioning = isAdminRole || isManagerRole;
    const endpoint = useManagerProvisioning ? '/api/v1/admin/users/managers' : '/api/v1/admin/users/operations';
    const uniqueSuffix = String(Date.now()).slice(-6);
    const loggedInStaff = readLocalJson('finedge_manager_user', null);
    const resolvedManagerId = staffData.managerId || staffData.reportingManagerId || loggedInStaff?.staffId;
    const rawMobile = String(staffData.mobileNumber || '').replace(/\D/g, '');
    const defaultCodePrefix = isAdminRole ? 'ADM' : 'MGR';
    const payload = {
      mobileNumber: rawMobile.length === 10 ? rawMobile : `9899${uniqueSuffix}`,
      email: staffData.email,
      password: staffData.password?.trim() || 'Staff@2026#Sec',
      department: staffData.department || (isAdminRole ? 'Platform Administration' : 'Operations'),
      ...(useManagerProvisioning
        ? { managerCode: (staffData.employeeCode || staffData.managerCode || '').trim() || `${defaultCodePrefix}-${uniqueSuffix}` }
        : {
            employeeCode: (staffData.employeeCode || '').trim() || `OPS-${uniqueSuffix}`,
            designation: staffData.designation || 'Operations Specialist',
            managerId: resolvedManagerId,
          }),
    };
    const created = await apiRequest(endpoint, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload)
    });
    const createdId = created?.id || created?.userId || payload.email;
    if (isAdminRole && UUID_RE.test(String(createdId))) {
      await apiRequest(`/api/v1/admin/users/${encodeURIComponent(createdId)}/roles`, {
        method: 'POST',
        isManager: true,
        body: JSON.stringify({ roleName: 'ADMIN' }),
      });
      const assignedRoles = await safeList(`/api/v1/admin/users/${encodeURIComponent(createdId)}/roles`);
      const managerRole = assignedRoles.find((r) => String(r.roleName || '').toUpperCase() === 'MANAGER');
      if (managerRole?.roleId) {
        await apiRequest(
          `/api/v1/admin/users/${encodeURIComponent(createdId)}/roles/${encodeURIComponent(managerRole.roleId)}`,
          { method: 'DELETE', isManager: true }
        ).catch(() => null);
      }
    }
    const resolvedRole = isAdminRole ? 'ADMIN' : isManagerRole ? 'MANAGER' : 'OPERATIONS';
    const basePerms = ROLE_TEMPLATES[staffData.specificRole] || ROLE_TEMPLATES[resolvedRole] || [];
    const list = readLocalJson(CREATED_STAFF_STORAGE_KEY, []);
    const entry = {
      id: createdId,
      name: staffData.fullName || payload.email,
      email: payload.email,
      mobile: payload.mobileNumber,
      type: 'STAFF',
      role: resolvedRole,
      roleTitle: staffData.designation || ROLE_DEFAULT_TITLES[resolvedRole],
      department: payload.department,
      ...(isAdminRole
        ? { adminCode: payload.managerCode }
        : isManagerRole
          ? { managerCode: payload.managerCode }
          : { employeeCode: payload.employeeCode }),
      status: 'ACTIVE',
      permissions: basePerms,
      permissionOverrides: {},
      createdAt: created?.createdAt || new Date().toISOString(),
    };
    writeLocalJson(CREATED_STAFF_STORAGE_KEY, [entry, ...(Array.isArray(list) ? list : [])]);
    return created;
  },

  async updateStaffPermissions(staffId, permissions, { reason = '' } = {}) {
    const staff = getKnownStaffUsers().find((u) => u.id === staffId || u.email === staffId);
    const baseSet = new Set(ROLE_TEMPLATES[staff?.role] || ROLE_TEMPLATES.OPERATIONS || []);
    const nextSet = new Set(Array.isArray(permissions) ? permissions : []);
    const overrides = {};
    PERMISSION_CATALOGUE.forEach((p) => {
      const inNext = nextSet.has(p.code);
      const inBase = baseSet.has(p.code);
      if (inNext && !inBase) overrides[p.code] = 'ALLOW';
      else if (!inNext && inBase) overrides[p.code] = 'DENY';
      else overrides[p.code] = 'INHERIT';
    });
    return syncUserPermissionOverrides(staffId, overrides, {
      explicitPermissions: [...nextSet],
      reason,
    });
  },

  async toggleStaffStatus() {
    throw new Error('Staff status updates are not exposed on this server.');
  },

  async listUnifiedUsers() {
    const [{ list: customers }] = await Promise.all([buildCustomerLookup()]);
    const staff = getKnownStaffUsers();
    const mappedCustomers = customers.map((c) => ({
      id: c.id,
      name: c.fullName,
      email: c.email,
      mobile: c.mobile,
      type: 'CUSTOMER',
      role: 'CUSTOMER',
      roleTitle: 'Retail Customer',
      status: 'ACTIVE',
      kycStatus: c.kycStatus,
      pan: c.pan,
      createdAt: c.createdAt,
    }));
    return [...staff, ...mappedCustomers];
  },

  async getUserDetail(id, type) {
    if (type === 'STAFF') {
      const staff = getKnownStaffUsers().find((u) => u.id === id || u.email === id) || null;
      if (UUID_RE.test(String(staff?.id || id))) {
        const targetId = staff?.id || id;
        const [permSummary, rolesRes] = await Promise.all([
          apiRequest(`/api/v1/admin/users/${encodeURIComponent(targetId)}/permissions`, { isManager: true }).catch(() => null),
          safeList(`/api/v1/admin/users/${encodeURIComponent(targetId)}/roles`),
        ]);
        const backendRoles = (rolesRes.length ? rolesRes.map((r) => r.roleName) : permSummary?.assignedRoles || []).filter(Boolean);
        const primaryRole = backendRoles.includes('ADMIN')
          ? 'ADMIN'
          : backendRoles.includes('MANAGER')
            ? 'MANAGER'
            : backendRoles[0] || staff?.role || 'OPERATIONS';
        const mergedOverrides = { ...(staff?.permissionOverrides || {}) };
        (permSummary?.directPermissions || []).forEach((d) => {
          const uiCode = BACKEND_TO_UI_PERMS[d.permissionCode] || d.permissionCode;
          if (d.effect === 'ALLOW' || d.effect === 'DENY') mergedOverrides[uiCode] = d.effect;
        });
        const basePerms = new Set(ROLE_TEMPLATES[primaryRole] || staff?.permissions || []);
        (permSummary?.rolePermissions || []).forEach((code) => {
          const uiCode = BACKEND_TO_UI_PERMS[code];
          if (uiCode) basePerms.add(uiCode);
        });
        return {
          user: {
            ...(staff || { id: targetId, type: 'STAFF', status: 'ACTIVE', name: targetId }),
            role: primaryRole,
            roleTitle: staff?.roleTitle || ROLE_DEFAULT_TITLES[primaryRole] || primaryRole,
            permissions: [...basePerms],
            permissionOverrides: mergedOverrides,
          },
          auditLogs: [],
        };
      }
      return { user: staff, auditLogs: [] };
    }
    const detail = await this.getCustomerDetail(id);
    return {
      user: {
        ...detail.customer,
        name: detail.customer?.fullName,
        type: 'CUSTOMER',
        role: 'CUSTOMER',
        roleTitle: 'Retail Customer',
        status: 'ACTIVE',
      },
      accounts: detail.accounts,
      loans: detail.loans,
      cards: detail.cards,
      auditLogs: [],
    };
  },

  async updateUserStatus() {
    throw new Error('User status updates require an admin status endpoint.');
  },

  async updateUserOverrides(userId, overrides, reason = '') {
    return syncUserPermissionOverrides(userId, overrides, { reason });
  },

  async updateUserRoles(userId, newRole, reason = '') {
    const targetBackendRole = normalizeBackendRoleName(newRole);
    if (UUID_RE.test(String(userId || ''))) {
      const currentRoles = await safeList(`/api/v1/admin/users/${encodeURIComponent(userId)}/roles`);
      const alreadyAssigned = currentRoles.some(
        (r) => String(r.roleName || '').toUpperCase() === targetBackendRole
      );
      if (!alreadyAssigned) {
        await apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/roles`, {
          method: 'POST',
          isManager: true,
          body: JSON.stringify({ roleName: targetBackendRole }),
        });
      }
      for (const existing of currentRoles) {
        if (existing.roleId && String(existing.roleName || '').toUpperCase() !== targetBackendRole) {
          await apiRequest(
            `/api/v1/admin/users/${encodeURIComponent(userId)}/roles/${encodeURIComponent(existing.roleId)}`,
            { method: 'DELETE', isManager: true }
          );
        }
      }
    }
    const updated = upsertCachedStaffUser(userId, (entry) => ({
      ...entry,
      role: targetBackendRole,
      roleTitle: ROLE_DEFAULT_TITLES[targetBackendRole] || targetBackendRole,
      permissions: ROLE_TEMPLATES[targetBackendRole] || ROLE_TEMPLATES[newRole] || entry.permissions || [],
      ...(reason ? { lastRoleChangeReason: reason } : {}),
    }));
    return updated || { id: userId, role: targetBackendRole };
  },

  // Roles & Permissions (real identity-access-service endpoints)
  async listPermissionsCatalog() {
    const raw = await safeList('/api/v1/admin/permissions');
    return raw.map((p) => ({
      id: p.id,
      code: p.code,
      label: p.description || p.code,
      module: p.module || 'GENERAL',
    }));
  },

  async listRoles() {
    const roles = await apiRequest('/api/v1/admin/roles/with-permissions', { isManager: true });
    return unwrapArray(roles).map((role) => ({
      ...role,
      isSystem: SYSTEM_ROLE_NAMES.includes(String(role.name || '').toUpperCase()),
    }));
  },

  async createRole(roleData) {
    const created = await apiRequest('/api/v1/admin/roles', {
      method: 'POST',
      isManager: true,
      body: JSON.stringify({ name: roleData.name, description: roleData.description })
    });
    if (created?.id && Array.isArray(roleData.permissions) && roleData.permissions.length > 0) {
      await apiRequest(`/api/v1/admin/roles/${encodeURIComponent(created.id)}/permissions`, {
        method: 'PUT',
        isManager: true,
        body: JSON.stringify({ permissionCodes: roleData.permissions })
      }).catch(() => {});
    }
    return { ...created, permissions: roleData.permissions || [] };
  },

  async updateRole(roleId, updates, reason) {
    if (Array.isArray(updates?.permissions)) {
      return apiRequest(`/api/v1/admin/roles/${encodeURIComponent(roleId)}/permissions`, {
        method: 'PUT',
        isManager: true,
        body: JSON.stringify({ permissionCodes: updates.permissions, reason })
      });
    }
    return apiRequest(`/api/v1/admin/roles/${encodeURIComponent(roleId)}`, {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify({ ...updates, reason })
    });
  },

  async deleteRole(roleId) {
    return apiRequest(`/api/v1/admin/roles/${encodeURIComponent(roleId)}`, {
      method: 'DELETE',
      isManager: true
    });
  },

  // Product Catalogue Admin (aggregates live account, loan & card products)
  async adminListProducts(category = null) {
    const [accProds, loanProds, cardProds, invProds] = await Promise.all([
      safeList('/api/v1/account-products'),
      safeList('/api/v1/loans/products'),
      safeList('/ops/api/v1/card-products'),
      safeList('/api/v1/investments/products'),
    ]);

    const normalized = [
      ...accProds.map((p) => ({
        ...p,
        slug: p.slug || p.productCode,
        name: p.productName || p.name,
        category: 'account',
        accountType: String(p.accountType || 'savings').toLowerCase(),
        tagline: p.tagline || p.description || '',
        overview: p.description || '',
        amb: Number(p.minimumBalance ?? 0),
        rateMin: Number(p.interestRate ?? 0),
        rateMax: Number(p.interestRate ?? 0),
        rateSlabs: p.interestRate != null ? [{ rate: Number(p.interestRate) }] : [],
        status: p.active === false ? 'INACTIVE' : 'ACTIVE',
      })),
      ...loanProds.map((p) => ({
        ...p,
        slug: p.slug || p.productCode,
        name: p.productName || p.name,
        category: 'loan',
        tagline: p.description || `${p.loanType || 'Loan'} product`,
        overview: p.description || '',
        rateMin: Number(p.interestRateFrom ?? p.interestRate ?? 0),
        rateMax: Number(p.interestRateTo ?? p.interestRateFrom ?? 0),
        amountMin: Number(p.minAmount ?? 10000),
        amountMax: Number(p.maxAmount ?? 5000000),
        status: p.active === false ? 'INACTIVE' : 'ACTIVE',
      })),
      ...cardProds.map((p) => ({
        ...p,
        slug: p.slug || p.productCode,
        name: p.productName || p.name,
        category: 'card',
        cardType: String(p.cardType || 'credit').toLowerCase(),
        tagline: p.shortDescription || p.description || '',
        overview: p.description || '',
        annualFee: Number(p.annualFee ?? 0),
        joiningFee: Number(p.joiningFee ?? 0),
        status: p.active === false || p.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      })),
      ...invProds.map((p) => ({
        ...p,
        slug: p.productCode || p.slug,
        name: p.productName || p.name,
        category: 'investment',
        kind: p.investmentType || p.kind || 'FD',
        tagline: p.description || `${p.investmentType || 'Investment'} plan`,
        overview: p.description || '',
        rate: Number(p.interestRate ?? p.expectedReturnRate ?? 0),
        rateMin: Number(p.interestRate ?? p.expectedReturnRate ?? 0),
        rateMax: Number(p.interestRate ?? p.expectedReturnRate ?? 0),
        amountMin: Number(p.minAmount ?? 1000),
        amountMax: Number(p.maxAmount ?? 10000000),
        status: p.active === false || p.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      })),
    ];

    if (!category) return normalized;
    return normalized.filter((p) => p.category === category);
  },

  async adminCreateProduct(productData) {
    return apiRequest('/ops/api/v1/card-products', {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(productData)
    });
  },

  async adminUpdateProduct(slug, updates) {
    return apiRequest(`/ops/api/v1/account-products/${encodeURIComponent(slug)}`, {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify(updates)
    });
  },

  async adminSetProductStatus(slug, status) {
    return apiRequest(`/ops/api/v1/account-products/${encodeURIComponent(slug)}/status`, {
      method: 'PATCH',
      isManager: true,
      body: JSON.stringify({ active: status === 'ACTIVE', status })
    });
  },

  async adminDeleteProduct() {
    throw new Error('Deleting catalogue products is disabled for active core products.');
  },

  // Site Content & Platform Settings (stored locally with factory defaults)
  async adminGetSiteContent(key = null) {
    const content = getContent();
    return key ? (content?.[key] ?? null) : (content || FACTORY_SITE_CONTENT);
  },

  async adminUpdateSiteContent(key, content) {
    const current = getContent() || FACTORY_SITE_CONTENT;
    const next = { ...current, [key]: content };
    writeLocalJson(SITE_CONTENT_STORAGE_KEY, next);
    return next[key];
  },

  async adminGetSettings() {
    return getSettings() || FACTORY_SETTINGS;
  },

  async adminUpdateSettings(updates) {
    const current = getSettings() || FACTORY_SETTINGS;
    const next = { ...current, ...updates };
    writeLocalJson(SETTINGS_STORAGE_KEY, next);
    return next;
  },

  // Branch & IFSC Management (Admin)
  async getBranches() {
    return apiRequest('/ops/api/v1/branches', { isManager: true });
  },

  async createBranch(payload) {
    return apiRequest('/ops/api/v1/branches', {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload)
    });
  },

  async updateBranch(branchId, payload) {
    return apiRequest(`/ops/api/v1/branches/${encodeURIComponent(branchId)}`, {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify(payload)
    });
  },

  async blockBranch(branchId) {
    return apiRequest(`/ops/api/v1/branches/${encodeURIComponent(branchId)}/block`, {
      method: 'POST',
      isManager: true
    });
  },

  async unblockBranch(branchId) {
    return apiRequest(`/ops/api/v1/branches/${encodeURIComponent(branchId)}/unblock`, {
      method: 'POST',
      isManager: true
    });
  },

  async deleteBranch(branchId) {
    return apiRequest(`/ops/api/v1/branches/${encodeURIComponent(branchId)}`, {
      method: 'DELETE',
      isManager: true
    });
  },

  // Audit Logs
  async getAuditLogs(managerUser = null, read = directRead) {
    return aggregateOperationalAuditRows(managerUser, read);
  }
};
