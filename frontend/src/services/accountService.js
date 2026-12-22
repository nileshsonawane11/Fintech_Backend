// Account & Transaction Service
import { apiRequest } from './api.js';

const KNOWN_PRODUCT_CODES = new Set(['SAVINGS_REGULAR', 'SAVINGS_PREMIUM', 'CURRENT_STANDARD']);

export function mapAccountProductCode(productCodeOrSlug, productNameOrTitle) {
  if (productCodeOrSlug && KNOWN_PRODUCT_CODES.has(productCodeOrSlug)) {
    return productCodeOrSlug;
  }
  const text = `${productCodeOrSlug || ''} ${productNameOrTitle || ''}`.toLowerCase();
  if (text.includes('current') || text.includes('business') || text.includes('trade')) {
    return 'CURRENT_STANDARD';
  }
  if (text.includes('premium') || text.includes('salary') || text.includes('wealth') || text.includes('privilege')) {
    return 'SAVINGS_PREMIUM';
  }
  return 'SAVINGS_REGULAR';
}

export function normalizeNominee(nominee) {
  if (!nominee || !nominee.fullName) return undefined;
  const relRaw = String(nominee.relationship || 'OTHER').trim().toUpperCase();
  let relationship = 'OTHER';
  if (relRaw === 'SPOUSE' || relRaw === 'WIFE' || relRaw === 'HUSBAND') relationship = 'SPOUSE';
  else if (relRaw === 'CHILD' || relRaw === 'SON' || relRaw === 'DAUGHTER') relationship = 'CHILD';
  else if (relRaw === 'PARENT' || relRaw === 'FATHER' || relRaw === 'MOTHER') relationship = 'PARENT';
  else if (relRaw === 'SIBLING' || relRaw === 'BROTHER' || relRaw === 'SISTER') relationship = 'SIBLING';

  const dob = nominee.dateOfBirth;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || !Number.isFinite(Date.parse(dob)) ||
      new Date(dob).toISOString().slice(0, 10) !== dob || dob >= new Date().toISOString().slice(0, 10)) {
    throw new Error('Enter a valid nominee date of birth in the past.');
  }
  const mob = nominee.mobileNumber && /^[0-9]{10}$/.test(String(nominee.mobileNumber))
    ? String(nominee.mobileNumber)
    : undefined;

  return {
    fullName: String(nominee.fullName).trim().slice(0, 150),
    relationship,
    dateOfBirth: dob,
    ...(mob ? { mobileNumber: mob } : {}),
    allocationPercentage: nominee.allocationPercentage ? Number(nominee.allocationPercentage) : 100
  };
}

export const accountService = {
  // List Customer Accounts (Section 4.3)
  async getAccounts() {
    return apiRequest('/api/v1/accounts');
  },

  // Apply for New Account (Section 4.2)
  async applyForAccount({ productCode, productSlug, productName, title, initialFundingAmount, initialFunding, branchId, ifscCode, ifsc, nominee }) {
    const resolvedCode = mapAccountProductCode(productCode || productSlug, productName || title);
    const amount = Number(initialFundingAmount ?? initialFunding);
    if (!Number.isFinite(amount) || amount < 0) throw new Error('Enter a valid funding amount.');
    return apiRequest('/api/v1/accounts', {
      method: 'POST',
      body: JSON.stringify({
        productCode: resolvedCode,
        initialFundingAmount: amount,
        branchId: branchId || undefined,
        ifscCode: (ifscCode || ifsc || '').trim().toUpperCase() || undefined,
        nominee: normalizeNominee(nominee)
      })
    });
  },

  // Apply for New Account (Unregistered Public Applicant)
  async applyUnregistered(data) {
    const resolvedCode = mapAccountProductCode(data.productCode || data.productSlug, data.productName || data.title);
    const addr = data.address || {};
    const cust = data.customer || data.applicant || {};
    const mobile = String(data.mobileNumber || data.mobile || cust.mobile || '').replace(/\D/g, '').slice(-10);
    const dob = data.dateOfBirth || data.dob || cust.dob;
    const gender = String(data.gender || cust.gender || '').toUpperCase();
    const aadhaarNumber = String(data.aadhaarNumber || cust.aadhaarNumber || '').trim();
    const addressLine1 = (data.addressLine1 || data.addressLine || addr.line1 || addr.addressLine1 || '').trim();
    const postalCode = String(data.postalCode || data.pincode || addr.pin || addr.postalCode || '').trim();
    const amount = Number(data.initialFundingAmount ?? data.initialFunding);
    if (!Number.isFinite(amount) || amount < 0) throw new Error('Enter a valid funding amount.');
    if (!dob || !aadhaarNumber || !['MALE', 'FEMALE', 'OTHER'].includes(gender)) {
      throw new Error('Complete your identity details before applying.');
    }
    if (!addressLine1 || !/^\d{6}$/.test(postalCode)) throw new Error('Enter your address and six-digit PIN code.');

    return apiRequest('/api/v1/accounts/apply-unregistered', {
      method: 'POST',
      body: JSON.stringify({
        productCode: resolvedCode,
        initialFundingAmount: amount,
        fullName: (data.fullName || data.applicantName || cust.fullName || '').trim(),
        dateOfBirth: dob,
        gender,
        mobileNumber: mobile,
        email: (data.email || cust.email || '').trim(),
        addressLine1,
        addressLine2: (data.addressLine2 || addr.line2 || addr.addressLine2 || '').trim() || undefined,
        city: (data.city || addr.city || '').trim(),
        state: (data.state || addr.state || '').trim(),
        postalCode,
        pan: String(data.pan || data.panNumber || cust.pan || '').trim().toUpperCase(),
        aadhaarNumber,
        branchId: data.branchId || undefined,
        ifscCode: (data.ifscCode || data.ifsc || '').trim().toUpperCase() || undefined,
        nominee: normalizeNominee(data.nominee)
      })
    });
  },

  // Branches & IFSC Verification
  async getBranches() {
    return apiRequest('/api/v1/branches');
  },

  async verifyIfsc(ifsc) {
    const clean = String(ifsc || '').trim().toUpperCase();
    return apiRequest(`/api/v1/branches/verify?ifsc=${encodeURIComponent(clean)}`);
  },

  // List Customer Account Applications
  async getApplications(params = {}) {
    const query = new URLSearchParams(params).toString();
    return apiRequest(`/api/v1/accounts/applications${query ? '?' + query : ''}`);
  },

  // Get Application Details
  async getApplicationDetails(applicationId) {
    return apiRequest(`/api/v1/accounts/applications/${applicationId}`);
  },

  // Cancel Account Application
  async cancelApplication(applicationId) {
    return apiRequest(`/api/v1/accounts/applications/${applicationId}/cancel`, {
      method: 'POST'
    });
  },

  // List Public Account Catalog Products
  async getAccountProducts() {
    return apiRequest('/api/v1/account-products');
  },

  // Get Account Details (Section 4.3)
  async getAccountDetails(accountId) {
    return apiRequest(`/api/v1/accounts/${accountId}`);
  },

  // Get Account Balance (Section 5.1)
  async getAccountBalance(accountId) {
    return apiRequest(`/api/v1/accounts/${accountId}/balance`);
  },

  // Get Total Balance across all Customer Accounts
  async getTotalBalance() {
    return apiRequest('/api/v1/ledger/total-balance');
  },

  // List Transactions (Section 5.2)
  async getTransactions(accountId, params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== '')
    );
    const query = new URLSearchParams(cleanParams).toString();
    const endpoint = `/api/v1/accounts/${accountId}/transactions${query ? '?' + query : ''}`;
    return apiRequest(endpoint);
  },

  // The ledger posts between resolved FinEdge accounts, including simulated rails.
  async initiateTransfer({ sourceAccountId, destinationAccountId, amount, remarks, reference, idempotencyKey }) {
    return apiRequest('/api/v1/transfers', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      body: JSON.stringify({
        sourceAccountId,
        destinationAccountId,
        amount: Number(amount),
        currency: 'INR',
        remarks: remarks || 'Internal Account Transfer',
        reference
      })
    });
  },

  // Initiate Internal Account-to-Account Transfer (Ledger Service)
  async initiateInternalTransfer(transfer) {
    return accountService.initiateTransfer(transfer);
  },

  // Initiate UPI Payout (Payment Service)
  async initiateUpiTransfer({ debitAccountId, beneficiaryId, amount, remarks, idempotencyKey }) {
    return apiRequest('/api/v1/payments/transfers/upi', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      body: JSON.stringify({
        debitAccountId,
        beneficiaryId,
        amount: Number(amount),
        currency: 'INR',
        remarks: remarks || 'UPI Transfer'
      })
    });
  },

  // Beneficiaries
  async getBeneficiaries() {
    return apiRequest('/api/v1/beneficiaries');
  },

  async addBeneficiary({ name, accountNumber, ifsc, bankName, nickname }) {
    return apiRequest('/api/v1/beneficiaries', {
      method: 'POST',
      body: JSON.stringify({ name, accountNumber, ifsc, bankName, nickname })
    });
  },

  async updateBeneficiary(beneficiaryId, { name, accountNumber, ifsc, bankName, nickname }) {
    return apiRequest(`/api/v1/beneficiaries/${beneficiaryId}`, {
      method: 'PUT',
      body: JSON.stringify({ name, accountNumber, ifsc, bankName, nickname })
    });
  },

  async deleteBeneficiary(beneficiaryId) {
    return apiRequest(`/api/v1/beneficiaries/${beneficiaryId}`, {
      method: 'DELETE'
    });
  }
};

export const RAILS = [
  { id: 'INTERNAL', label: 'FinEdge internal', min: 0.01, fee: 0, eta: 'Instant' },
  { id: 'IMPS', label: 'IMPS (Instant)', min: 1, max: 500000, fee: 0, eta: 'Instant', simulated: true },
  { id: 'NEFT', label: 'NEFT', min: 1, max: 1000000, fee: 0, eta: 'Within 30 mins', simulated: true },
  { id: 'RTGS', label: 'RTGS', min: 200000, max: 10000000, fee: 0, eta: 'Real-time (₹2L+)', simulated: true },
  { id: 'UPI', label: 'UPI', min: 1, max: 100000, fee: 0, eta: 'Instant', simulated: true },
];

export function transferReceipt(result, { rail, fromAccount, toName }) {
  const status = String(result?.status || 'UNKNOWN').toUpperCase();
  const reference = result?.referenceNumber || result?.transactionId || result?.reference;
  const confirmed = status === 'SUCCESS' && Boolean(reference) && Number(result?.amount) > 0;
  const pending = ['INITIATED', 'PENDING', 'PROCESSING'].includes(status);
  const unsuccessful = ['FAILED', 'CANCELLED', 'REVERSED'].includes(status);
  const charges = result?.charges ?? rail.fee;
  return {
    confirmed,
    title: confirmed ? 'Transfer completed' : pending ? 'Transfer pending'
      : unsuccessful ? 'Transfer ' + status.toLowerCase() : 'Transfer status unconfirmed',
    reference, amount: result?.amount, charges,
    totalDebit: confirmed ? result.totalDebit ?? (Number(result.amount) + Number(charges)) : null,
    fromAccount: fromAccount.accountNumber, toName, rail: rail.label, simulated: rail.simulated,
    balanceAfter: result?.balanceAfter, at: result?.createdAt || result?.at,
  };
}

export function statementCsv(account, transactions = []) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Date', 'Reference', 'Description', 'Type', 'Amount (INR)', 'Balance After (INR)'].join(',');
  const rows = transactions.map((t) => [
    esc(t.date || t.createdAt || ''),
    esc(t.reference || t.id || ''),
    esc(t.description || t.remarks || ''),
    esc(t.type || ''),
    esc(t.amount ?? 0),
    esc(t.balanceAfter ?? ''),
  ].join(','));
  return [header, ...rows].join('\n');
}
