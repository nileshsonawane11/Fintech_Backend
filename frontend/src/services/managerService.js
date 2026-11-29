// Bank Manager & Staff Operations Service
import { apiRequest } from './api.js';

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
  BANK_MANAGER: ['dashboard', 'kyc', 'accounts', 'loans', 'investments', 'cards', 'tickets', 'customers', 'audit', 'reports', 'staff'],
  KYC_OFFICER: ['dashboard', 'kyc', 'customers', 'audit'],
  ACCOUNT_OPS: ['dashboard', 'accounts', 'investments', 'cards', 'customers', 'audit'],
  AUDIT_COMPLIANCE: ['dashboard', 'customers', 'audit', 'reports'],
  CUSTOMER_SUPPORT: ['dashboard', 'tickets', 'customers'],
  AUDITOR: ['dashboard', 'customers', 'audit', 'reports'],
  OFFICER: ['dashboard', 'kyc', 'customers', 'audit'],
  MANAGER: ['dashboard', 'kyc', 'accounts', 'loans', 'investments', 'cards', 'tickets', 'customers', 'audit', 'reports', 'staff'],
  OPERATIONS: ['dashboard', 'kyc', 'accounts', 'investments', 'cards', 'tickets', 'customers', 'audit'],
  ADMIN: ['dashboard', 'kyc', 'accounts', 'loans', 'investments', 'cards', 'tickets', 'customers', 'audit', 'reports', 'staff', 'user-management', 'roles-permissions', 'product-catalogue', 'branches']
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
  if (role === 'ADMIN' && (sectionKey === 'site-content' || sectionKey === 'platform-settings')) {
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

export const managerService = {
  // Operational Dashboard Metrics & Reports
  async getMetrics() {
    return apiRequest('/admin/api/v1/metrics', { isManager: true });
  },

  async getReportsSummary() {
    return apiRequest('/admin/api/v1/reports/summary', { isManager: true });
  },

  async getMyDecisions(limit = 10) {
    return apiRequest(`/ops/api/v1/decisions/me?limit=${limit}`, { isManager: true });
  },

  // Customers
  async getCustomers() {
    return apiRequest('/admin/api/v1/customers', { isManager: true });
  },

  async getCustomerDetail(customerId) {
    return apiRequest(`/admin/api/v1/customers/${encodeURIComponent(customerId)}`, { isManager: true });
  },

  async revealCustomerPan(customerId) {
    return apiRequest(`/admin/api/v1/customers/${encodeURIComponent(customerId)}/pan`, {
      method: 'POST',
      isManager: true
    });
  },

  async createCustomer(customerData) {
    return apiRequest('/admin/api/v1/customers', {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(customerData)
    });
  },

  // KYC Queue & Approvals
  async getKycApplications({ status = '', query = '' } = {}) {
    const params = new URLSearchParams();
    if (status && status !== 'ALL') params.set('status', status);
    if (query) params.set('query', query);
    const qs = params.toString();
    return apiRequest(`/ops/api/v1/kyc/applications${qs ? '?' + qs : ''}`, { isManager: true });
  },

  async getKycCase(caseId) {
    return apiRequest(`/ops/api/v1/kyc/applications/${encodeURIComponent(caseId)}`, { isManager: true });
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

  // Account Applications Review
  async getAccountApplications() {
    return apiRequest('/ops/api/v1/account-applications', { isManager: true });
  },

  async approveAccountApplication(accountApplicationId, payload = {}) {
    return apiRequest(`/ops/api/v1/account-applications/${accountApplicationId}/approve`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload)
    });
  },

  async rejectAccountApplication(accountApplicationId, { remarks = 'Application requirements not met' } = {}) {
    return apiRequest(`/ops/api/v1/account-applications/${accountApplicationId}/reject`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify({ remarks })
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
  async getCardApplications() {
    return apiRequest('/ops/api/v1/cards/applications', { isManager: true });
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
  async getLoanApplications() {
    return apiRequest('/api/v1/loans/ops/applications', { isManager: true });
  },

  async decideLoanApplication(appId, payload = {}) {
    return apiRequest(`/ops/api/v1/loans/applications/${encodeURIComponent(appId)}/decide`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload)
    });
  },

  async disburseLoan(appId, payload = {}) {
    return apiRequest(`/ops/api/v1/loans/applications/${encodeURIComponent(appId)}/disburse`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload)
    });
  },

  // Investment Applications Review & Booking
  async getInvestmentApplications() {
    return apiRequest('/api/v1/investments/applications', { isManager: true });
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
  async listAllTickets() {
    return apiRequest('/ops/api/v1/support/tickets', { isManager: true });
  },

  async replyTicket(ticketId, payload = {}) {
    return apiRequest(`/ops/api/v1/support/tickets/${encodeURIComponent(ticketId)}/reply`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload)
    });
  },

  async setTicketStatus(ticketId, status) {
    return apiRequest(`/ops/api/v1/support/tickets/${encodeURIComponent(ticketId)}/status`, {
      method: 'PATCH',
      isManager: true,
      body: JSON.stringify({ status })
    });
  },

  // Staff & Unified User Management
  async getStaffUsers() {
    return apiRequest('/admin/api/v1/staff', { isManager: true });
  },

  async createStaffUser(staffData) {
    return apiRequest('/admin/api/v1/staff', {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(staffData)
    });
  },

  async updateStaffPermissions(staffId, permissions, { reason = '' } = {}) {
    return apiRequest(`/admin/api/v1/staff/${staffId}/permissions`, {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify({ permissions, reason })
    });
  },

  async toggleStaffStatus(staffId, status) {
    return apiRequest(`/admin/api/v1/staff/${staffId}/status`, {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify({ status })
    });
  },

  async listUnifiedUsers() {
    return apiRequest('/admin/api/v1/users', { isManager: true });
  },

  async getUserDetail(id, type) {
    return apiRequest(`/admin/api/v1/users/${encodeURIComponent(id)}?type=${encodeURIComponent(type || '')}`, { isManager: true });
  },

  async updateUserStatus(id, type, status, reason) {
    return apiRequest(`/admin/api/v1/users/${encodeURIComponent(id)}/status`, {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify({ type, status, reason })
    });
  },

  async updateUserOverrides(id, overrides, reason) {
    return apiRequest(`/admin/api/v1/users/${encodeURIComponent(id)}/overrides`, {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify({ overrides, reason })
    });
  },

  async updateUserRoles(id, newRoles, reason) {
    return apiRequest(`/admin/api/v1/users/${encodeURIComponent(id)}/roles`, {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify({ roles: newRoles, reason })
    });
  },

  // Roles & Permissions
  async listRoles() {
    return apiRequest('/api/v1/admin/roles', { isManager: true });
  },

  async createRole(roleData) {
    return apiRequest('/api/v1/admin/roles', {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(roleData)
    });
  },

  async updateRole(roleId, updates, reason) {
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

  // Product Catalogue Admin
  async adminListProducts(category = null) {
    const qs = category ? `?category=${encodeURIComponent(category)}` : '';
    return apiRequest(`/api/v1/account-products${qs}`, { isManager: true });
  },

  async adminCreateProduct(productData) {
    return apiRequest('/admin/api/v1/products', {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(productData)
    });
  },

  async adminUpdateProduct(slug, updates, reason) {
    return apiRequest(`/admin/api/v1/products/${encodeURIComponent(slug)}`, {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify({ ...updates, reason })
    });
  },

  async adminSetProductStatus(slug, status, reason) {
    return apiRequest(`/admin/api/v1/products/${encodeURIComponent(slug)}/status`, {
      method: 'PATCH',
      isManager: true,
      body: JSON.stringify({ status, reason })
    });
  },

  async adminDeleteProduct(slug) {
    return apiRequest(`/admin/api/v1/products/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
      isManager: true
    });
  },

  // Site Content & Platform Settings
  async adminGetSiteContent(key = null) {
    return apiRequest(`/admin/api/v1/site-content${key ? '/' + encodeURIComponent(key) : ''}`, { isManager: true });
  },

  async adminUpdateSiteContent(key, content, reason) {
    return apiRequest(`/admin/api/v1/site-content/${encodeURIComponent(key)}`, {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify({ content, reason })
    });
  },

  async adminGetSettings() {
    return apiRequest('/admin/api/v1/settings', { isManager: true });
  },

  async adminUpdateSettings(updates, reason) {
    return apiRequest('/admin/api/v1/settings', {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify({ updates, reason })
    });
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
  async getAuditLogs() {
    return apiRequest('/admin/api/v1/audit-logs', { isManager: true });
  }
};
