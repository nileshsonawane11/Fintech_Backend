// Investment Service (Backend Microservice via API Gateway)
import { apiRequest } from './api.js';

export function mapSipFundCategory(rawName) {
  const s = String(rawName || '').toUpperCase();
  if (s.includes('LARGE')) return 'LARGE_CAP_EQUITY';
  if (s.includes('FLEXI') || s.includes('MULTI')) return 'FLEXI_CAP_EQUITY';
  if (s.includes('HYBRID') || s.includes('BALANCED')) return 'HYBRID';
  if (s.includes('ELSS') || s.includes('TAX')) return 'ELSS';
  if (s.includes('LIQUID') || s.includes('DEBT') || s.includes('OVERNIGHT')) return 'LIQUID_OVERNIGHT_DEBT';
  return 'LARGE_CAP_EQUITY';
}

// Use the same term for the estimate and the application, including catalogue labels
// that use an en dash instead of a hyphen.
export function depositTerm(kind, label, customMonths) {
  const range = String(label).replace(/[–—]/g, '-').trim();
  if (kind === 'FD' && range === '1 - 2 years' && customMonths) {
    const months = Number(customMonths);
    if (Number.isInteger(months) && months >= 12 && months <= 24) return months;
  }
  const terms = kind === 'FD'
    ? { '7 - 45 days': 1, '46 - 179 days': 4, '180 - 364 days': 9, '1 - 2 years': 12,
        '2 - 3 years': 36, '3 - 5 years': 48, '5 - 10 years': 60 }
    : { '6 - 12 months': 12, '13 - 24 months': 24, '25 - 60 months': 60, '61 - 120 months': 120 };
  return terms[range];
}

export function investmentRequest(kind, form) {
  const fundingAccountId = form.fundingAccountId;
  if (!fundingAccountId || form.noFinEdgeAccountYet) throw new Error('Select an existing funding account to apply.');
  const common = { fundingAccountId, disclosureVersion: 'v1.0' };
  if (kind !== 'SSY' && form.nomineeName?.trim()) {
    common.nomineeName = form.nomineeName.trim();
    common.nomineeRelationship = form.nomineeRelationship;
    common.nomineeDob = form.nomineeDob || undefined;
  }
  let terms;
  switch (kind) {
    case 'FD':
      terms = {
        productCode: 'FD_CLASSIC_001', amount: Number(form.fdDepositAmount),
        tenureMonths: depositTerm(kind, form.fdTenureBand, form.fdTenureMonths),
        payoutFrequency: form.fdPayoutOption?.startsWith('Monthly') ? 'MONTHLY'
          : form.fdPayoutOption?.startsWith('Quarterly') ? 'QUARTERLY' : 'MATURITY',
        autoRenewal: Boolean(form.fdAutoRenew), consentAccepted: form.fdConsentTerms,
      };
      break;
    case 'RD':
      terms = {
        productCode: 'RD_FLEXI_001', amount: Number(form.rdMonthlyAmount),
        tenureMonths: depositTerm(kind, form.rdTenureBand),
        consentAccepted: form.rdConsentStandingInstruction && form.rdConsentTerms,
      };
      break;
    case 'SIP':
      terms = {
        productCode: 'SIP_EQUITY_001', amount: Number(form.sipMonthlyAmount),
        tenureMonths: Number(form.sipDurationYears) * 12, sipFundCategory: mapSipFundCategory(form.sipFundCategory),
        sipDebitDay: Number(form.sipDate),
        consentAccepted: form.sipDeclRisk && form.sipDeclKycPan && form.sipConsentMandate && form.sipDeclFatca,
      };
      break;
    case 'SSY':
      terms = {
        productCode: 'SSY_GOV_001', amount: Number(form.ssyAnnualDeposit),
        ssyGirlChildName: form.ssyChildName.trim(), ssyGirlChildDob: form.ssyChildDob,
        ssyGuardianName: form.ssyGuardianName.trim(), ssyGuardianRelationship: form.ssyGuardianRelationship,
        consentAccepted: form.ssyDeclSingleAccount && form.ssyDeclMaxTwo && form.ssyDeclDuration,
      };
      break;
    default: throw new Error('Select an investment product.');
  }
  if (terms.consentAccepted !== true) throw new Error('Accept the required disclosures before applying.');
  if (!Number.isFinite(terms.amount) || terms.amount <= 0) throw new Error('Enter a valid investment amount.');
  if (kind !== 'SSY' && (!Number.isInteger(terms.tenureMonths) || terms.tenureMonths < 1)) {
    throw new Error('Select a valid investment term.');
  }
  return { ...common, ...terms };
}

export const investmentService = {
  // Public Catalog & Authoritative Calculators
  async getProducts(type) {
    const query = type ? `?type=${encodeURIComponent(type)}` : '';
    return apiRequest(`/api/v1/investments/products${query}`);
  },

  async getProduct(productCode) {
    return apiRequest(`/api/v1/investments/products/${encodeURIComponent(productCode)}`);
  },

  async previewFd(payload) {
    return apiRequest('/api/v1/investments/calculators/fd', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async previewRd(payload) {
    return apiRequest('/api/v1/investments/calculators/rd', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async previewSip(payload) {
    return apiRequest('/api/v1/investments/calculators/sip', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async previewSsy(payload) {
    return apiRequest('/api/v1/investments/calculators/ssy', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Customer Applications & Holdings
  async submitApplication(payload) {
    return apiRequest('/api/v1/investments/applications', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listMyApplications() {
    return apiRequest('/api/v1/investments/applications');
  },

  async attachDocument(applicationId, payload) {
    return apiRequest(`/api/v1/investments/applications/${encodeURIComponent(applicationId)}/documents`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listMyInvestments() {
    return apiRequest('/api/v1/investments');
  },

  async getInvestment(investmentId) {
    return apiRequest(`/api/v1/investments/${encodeURIComponent(investmentId)}`);
  },

  async getCertificate(investmentId) {
    return apiRequest(`/api/v1/investments/${encodeURIComponent(investmentId)}/certificate`);
  },

  async getSchedules(investmentId) {
    return apiRequest(`/api/v1/investments/${encodeURIComponent(investmentId)}/schedules`);
  },

  async getTransactions(investmentId) {
    return apiRequest(`/api/v1/investments/${encodeURIComponent(investmentId)}/transactions`);
  },

  async updateAutoRenewal(investmentId, payload) {
    return apiRequest(`/api/v1/investments/${encodeURIComponent(investmentId)}/auto-renewal`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async pauseSip(investmentId) {
    return apiRequest(`/api/v1/investments/${encodeURIComponent(investmentId)}/sip/pause`, { method: 'POST' });
  },

  async resumeSip(investmentId) {
    return apiRequest(`/api/v1/investments/${encodeURIComponent(investmentId)}/sip/resume`, { method: 'POST' });
  },

  async modifySip(investmentId, payload) {
    return apiRequest(`/api/v1/investments/${encodeURIComponent(investmentId)}/sip`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async cancelSip(investmentId) {
    return apiRequest(`/api/v1/investments/${encodeURIComponent(investmentId)}/sip/cancel`, { method: 'POST' });
  },

  async depositSsy(investmentId, payload) {
    return apiRequest(`/api/v1/investments/${encodeURIComponent(investmentId)}/ssy/deposits`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async requestWithdrawal(investmentId, payload) {
    return apiRequest(`/api/v1/investments/${encodeURIComponent(investmentId)}/withdrawals`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Staff Operations
  async getOpsDashboard() {
    return apiRequest('/api/v1/investments/ops/dashboard', { isManager: true });
  },

  async approveApplication(applicationId, payload = {}) {
    return apiRequest(`/api/v1/investments/ops/applications/${encodeURIComponent(applicationId)}/approve`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload),
    });
  },

  async rejectApplication(applicationId, payload = {}) {
    return apiRequest(`/api/v1/investments/ops/applications/${encodeURIComponent(applicationId)}/reject`, {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload),
    });
  },

  async verifyDocument(documentId, approved, remarks = '') {
    const q = `?approved=${Boolean(approved)}&remarks=${encodeURIComponent(remarks)}`;
    return apiRequest(`/api/v1/investments/ops/documents/${encodeURIComponent(documentId)}/verify${q}`, {
      method: 'POST',
      isManager: true,
    });
  },

  // Admin Product Management
  async adminListProducts() {
    return apiRequest('/api/v1/investments/admin/products', { isManager: true });
  },

  async adminCreateProduct(payload) {
    return apiRequest('/api/v1/investments/admin/products', {
      method: 'POST',
      isManager: true,
      body: JSON.stringify(payload),
    });
  },

  async adminUpdateProduct(productCode, payload) {
    return apiRequest(`/api/v1/investments/admin/products/${encodeURIComponent(productCode)}`, {
      method: 'PUT',
      isManager: true,
      body: JSON.stringify(payload),
    });
  },

  async adminUpdateProductStatus(productCode, status, remarks = '') {
    return apiRequest(`/api/v1/investments/admin/products/${encodeURIComponent(productCode)}/status`, {
      method: 'PATCH',
      isManager: true,
      body: JSON.stringify({ status, remarks }),
    });
  },

  async adminGetStatistics() {
    return apiRequest('/api/v1/investments/admin/products/statistics', { isManager: true });
  },
};

export default investmentService;
