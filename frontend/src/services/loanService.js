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
  const s = String(raw || 'HOME_LOAN').trim();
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

  async applyForLoan({
    productCode = 'PL_SALARIED_001',
    requestedAmount,
    tenureMonths = 36,
    purpose = 'Personal Financial Requirement',
    employmentType = 'SALARIED',
    monthlyIncome = 50000,
    employerName = 'Enterprise',
    incomeDetails,
    disbursementAccountId,
    existingMonthlyEMIs = 0,
    creditBureauConsent = true
  }) {
    const normalizedPurpose = String(purpose || 'Personal Financial Requirement').slice(0, 100);
    const empType = String(employmentType || 'SALARIED')
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, '_');

    return apiRequest('/api/v1/loans/applications', {
      method: 'POST',
      body: JSON.stringify({
        productCode: resolveLoanProductCode(productCode),
        ...(disbursementAccountId ? { disbursementAccountId } : {}),
        monthlyIncome: Number(monthlyIncome) || 50000,
        existingMonthlyEMIs: Number(existingMonthlyEMIs) || 0,
        employerOrBusinessName: employerName || 'Self / Enterprise',
        employmentType: empType,
        requestedAmount: Number(requestedAmount),
        tenureMonths: Number(tenureMonths) || 36,
        purpose: normalizedPurpose,
        creditBureauConsent: Boolean(creditBureauConsent),
        incomeDetails: incomeDetails || {
          employmentType: empType,
          monthlyIncome: Number(monthlyIncome) || 50000,
          employerName: employerName || 'Self / Enterprise'
        }
      })
    });
  },

  async acceptOffer(offerId, { acceptedTermsVersion = 'v2026-10-01', disbursementAccountId }) {
    return apiRequest(`/api/v1/loans/offers/${offerId}/accept`, {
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
  }
};

export default loanService;
