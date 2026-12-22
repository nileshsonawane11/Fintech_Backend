// Loan Service (Backend Microservice via API Gateway)
import { apiRequest } from './api.js';

const LOAN_SLUG_TO_CODE = {
  'home-loan': 'HOME_LOAN',
  'business-loan': 'BUSINESS_LOAN',
  'agriculture-loan': 'AGRICULTURE_LOAN',
  'gold-loan': 'GOLD_LOAN',
  'loan-against-property': 'LAP_LOAN',
  'education-loan': 'EDUCATION_LOAN',
  'vehicle-loan': 'VEHICLE_LOAN',
  'personal-loan': 'PL_SALARIED_001',
};

function resolveLoanProductCode(raw) {
  const s = String(raw || '').trim();
  if (!s) throw new Error('Select a loan product.');
  const mapped = LOAN_SLUG_TO_CODE[s.toLowerCase()];
  if (mapped) return mapped;
  return s.toUpperCase().replace(/-/g, '_');
}

export const loanService = {
  async getLoanProducts(loanType) {
    const query = loanType ? `?loanType=${encodeURIComponent(loanType)}` : '';
    return apiRequest(`/api/v1/loans/products${query}`);
  },

  async listMyLoans() {
    return apiRequest('/api/v1/loans/accounts');
  },

  async listMyLoanApplications() {
    return apiRequest('/api/v1/loans/applications');
  },

  async getActiveOffers(productCode) {
    const query = productCode ? `?productCode=${encodeURIComponent(productCode)}` : '';
    return apiRequest(`/api/v1/loans/offers/active${query}`);
  },

  async getSanctionedOffer(applicationId) {
    return apiRequest(`/api/v1/loans/applications/${encodeURIComponent(applicationId)}/offer`);
  },

  async submitAdditionalInfo(applicationId, payload) {
    return apiRequest(`/api/v1/loans/applications/${encodeURIComponent(applicationId)}/additional-info`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async cancelApplication(applicationId, reason = 'Cancelled by customer') {
    return apiRequest(`/api/v1/loans/applications/${encodeURIComponent(applicationId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  async applyForLoan({
    productCode,
    requestedAmount,
    tenureMonths,
    purpose,
    employmentType,
    monthlyIncome,
    accountId,
    employerName,
    incomeDetails,
    disbursementAccountId,
    disbursementAccountNumber,
    existingMonthlyEMIs = 0,
    creditBureauConsent
  }) {
    const normalizedPurpose = String(purpose || '').trim();
    if (creditBureauConsent !== true) throw new Error('Credit bureau authorization is required.');
    const employment = String(employmentType || '')
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, '_');
    const empType = employment === 'AGRICULTURIST' ? 'OTHER' : employment || undefined;
    const income = monthlyIncome == null || monthlyIncome === '' ? undefined : Number(monthlyIncome);
    if (!Number.isFinite(Number(requestedAmount)) || Number(requestedAmount) <= 0 ||
        !Number.isInteger(Number(tenureMonths)) || Number(tenureMonths) < 1) {
      throw new Error('Enter a valid loan amount and tenure.');
    }
    if (income !== undefined && (!Number.isFinite(income) || income < 0)) throw new Error('Enter a valid monthly income.');

    return apiRequest('/api/v1/loans/applications', {
      method: 'POST',
      body: JSON.stringify({
        productCode: resolveLoanProductCode(productCode),
        monthlyIncome: income,
        existingMonthlyEMIs: Number(existingMonthlyEMIs) || 0,
        employerOrBusinessName: employerName,
        employmentType: empType,
        requestedAmount: Number(requestedAmount),
        tenureMonths: Number(tenureMonths),
        purpose: normalizedPurpose,
        loanPurpose: normalizedPurpose,
        disbursementAccountId: disbursementAccountId || accountId || undefined,
        disbursementAccountNumber: disbursementAccountNumber || undefined,
        creditBureauConsent: Boolean(creditBureauConsent),
        incomeDetails: incomeDetails || {
          employmentType: empType,
          monthlyIncome: income,
          employerName
        }
      })
    });
  },

  async acceptOffer(offerId, { acceptedTermsVersion = 'v2026-10-01', disbursementAccountId }) {
    return apiRequest(`/api/v1/loans/offers/${encodeURIComponent(offerId)}/accept`, {
      method: 'POST',
      body: JSON.stringify({ acceptedTermsVersion, disbursementAccountId })
    });
  },

  async getRepaymentSchedule(loanAccountId) {
    return apiRequest(`/api/v1/loans/${loanAccountId}/schedule`);
  },

  async repayLoan(loanAccountId, { amount, paymentMethod = 'INTERNAL_ACCOUNT', repaymentAccountId, installmentId }) {
    return apiRequest(`/api/v1/loans/${encodeURIComponent(loanAccountId)}/repayments`, {
      method: 'POST',
      body: JSON.stringify({
        amount: Number(amount),
        paymentMethod,
        repaymentAccountId: repaymentAccountId || undefined,
        installmentId: installmentId || undefined,
      })
    });
  },

  async confirmRazorpayRepayment(loanAccountId, { paymentId, razorpayPaymentId, amount, currency = 'INR', installmentId }) {
    return apiRequest(`/api/v1/loans/${encodeURIComponent(loanAccountId)}/repayments/razorpay/confirm`, {
      method: 'POST',
      body: JSON.stringify({
        paymentId,
        razorpayPaymentId: razorpayPaymentId || undefined,
        amount: Number(amount),
        currency,
        installmentId: installmentId || undefined,
      })
    });
  }
};

export default loanService;
