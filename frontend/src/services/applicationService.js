import { accountService } from './accountService.js';
import { cardService } from './cardService.js';
import { customerService } from './customerService.js';
import { investmentService } from './investmentService.js';
import { loanService } from './loanService.js';
import { getSessionVersion } from './api.js';

// Submit only the fields supported by each endpoint. In particular, a product,
// funding account or amount must never be replaced with a sample value.
export async function submitProductApplication(data, { user, profile, accounts = [] }) {
  const { category, ...fields } = data;
  if (category === 'account') {
    return user ? accountService.applyForAccount(fields) : accountService.applyUnregistered(fields);
  }
  if (!user?.customerId) throw new Error('Please sign in before applying.');
  if (category === 'investment') {
    if (!accounts.some(a => a.accountId === fields.fundingAccountId)) {
      throw new Error('Select an available funding account.');
    }
    return investmentService.submitApplication(fields);
  }
  if (category === 'loan') {
    return loanService.applyForLoan({
      productCode: fields.productCode || fields.productSlug,
      requestedAmount: fields.amount,
      tenureMonths: fields.tenureMonths,
      purpose: fields.purpose,
      monthlyIncome: fields.monthlyIncome,
      existingMonthlyEMIs: fields.existingMonthlyEmi,
      employmentType: fields.employmentType,
      employerName: fields.employerName,
      disbursementAccountId: fields.disbursementAccountId,
      disbursementAccountNumber: fields.disbursementAccountNumber,
      creditBureauConsent: fields.consents?.creditBureauPullAuthorized === true,
    });
  }
  if (category !== 'card') throw new Error('Select a supported application type.');
  const linkedAccountId = fields.linkedAccountId || accounts[0]?.accountId;
  if (!linkedAccountId || !accounts.some(a => a.accountId === linkedAccountId)) {
    throw new Error('Select an available account to link to this card.');
  }
  const version = getSessionVersion();
  const current = profile?.customerId === user.customerId ? profile : await customerService.getProfile();
  if (version !== getSessionVersion()) throw new Error('Your session changed. Please reopen the application.');
  const deliveryAddressId = current?.customerId === user.customerId &&
    current.customerAddress?.find(a => a.status === 'ACTIVE' && a.deliverable)?.id;
  if (!deliveryAddressId) throw new Error('Add a valid delivery address to your profile before applying.');
  return cardService.applyForCard({
    productSlug: fields.productSlug, cardName: fields.cardName,
    cardType: fields.cardType === 'DEBIT' ? 'DEBIT' : 'CREDIT',
    linkedAccountId, deliveryAddressId, requestedLimit: fields.requestedLimit,
    fullName: fields.fullName, monthlyIncome: fields.monthlyIncome,
  });
}
