// Loan Service (Backend Microservice via API Gateway)
import { apiRequest } from './api.js';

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
    productCode,
    requestedAmount,
    tenureMonths,
    purpose,
    employmentType,
    monthlyIncome = 50000,
    accountId,
    employerName = 'Enterprise',
    incomeDetails,
    creditBureauConsent = true
  }) {
    const normalizedPurpose = String(purpose);
    const empType = String(employmentType)
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, '_');

    return apiRequest('/api/v1/loans/applications', {
      method: 'POST',
      body: JSON.stringify({
        productCode,
        requestedAmount: Number(requestedAmount),
        tenureMonths: Number(tenureMonths) || 36,
        purpose: normalizedPurpose,
        loanPurpose: normalizedPurpose,
        disbursementAccountId: accountId,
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
