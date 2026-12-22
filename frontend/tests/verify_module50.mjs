// Integration checks for the live API client. Fetch is isolated from real services.
// Offline operations must fail instead of fabricating a local account or transaction.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { getAccessToken, getManagerToken, setTokens, clearTokens, clearManagerToken } from '../src/services/api.js';
import { authService } from '../src/services/authService.js';
import { submitProductApplication } from '../src/services/applicationService.js';
import { investmentRequest, depositTerm } from '../src/services/investmentService.js';
import { FD, RD } from '../src/data/products.js';
import * as trace from '../src/lib/trace.js';

const storage = new Map();
globalThis.localStorage = {
  getItem: k => storage.get(k) ?? null,
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: k => storage.delete(k),
};
const session = { user: { customerId: 'C1' }, accounts: [{ accountId: 'A1' }, { accountId: 'A2' }] };
let calls;
let answer;
beforeEach(() => {
  clearTokens();
  clearManagerToken();
  storage.clear();
  calls = [];
  answer = () => Response.json({ applicationId: 'from-server' });
  globalThis.fetch = async (url, options) => {
    calls.push({ url, method: options.method, body: options.body && JSON.parse(options.body) });
    return answer();
  };
});
function onePost(path) {
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith('/api/v1/' + path));
  assert.equal(calls[0].method, 'POST');
  return calls[0].body;
}

for (const role of ['CUSTOMER', 'ADMIN']) {
  test('rejects a ' + role + ' session on the other portal', async () => {
    answer = () => Response.json({ accessToken: 'wrong', customer: { id: 'id', role } });
    const login = role === 'ADMIN' ? authService.login : authService.managerLogin;
    await assert.rejects(login({ identifier: 'example', password: 'test' }), { code: 'INVALID_CREDENTIALS', status: 401 });
    assert.equal(calls.length, 1);
    assert.ok(!getAccessToken() && !getManagerToken());
  });
}

const loan = {
  category: 'loan', productSlug: 'vehicle-loan', amount: 312000, tenureMonths: 32, purpose: 'Car',
  employmentType: 'Salaried', monthlyIncome: 45100, existingMonthlyEmi: 2900,
  consents: { creditBureauPullAuthorized: true }, disbursementAccountId: 'A2',
};
test('loan keeps the selected product, existing EMI and disbursement account', async () => {
  setTokens('user', 'refresh');
  const res = await submitProductApplication(loan, session);
  assert.equal(res.applicationId, 'from-server');
  const body = onePost('loans/applications');
  assert.equal(body.productCode, 'VEHICLE_LOAN');
  assert.equal(body.disbursementAccountId, 'A2');
  assert.equal(body.requestedAmount, 312000);
  assert.equal(body.existingMonthlyEMIs, 2900);
  assert.equal(body.monthlyIncome, 45100);
});
test('missing consent cannot trigger a loan request', async () => {
  await assert.rejects(submitProductApplication({ ...loan, consents: {} }, session), /authorization/);
  assert.equal(calls.length, 0);
});
for (const status of [400, 503, 'offline']) {
  test('server or connection failure never becomes a demo success (' + status + ')', async () => {
    setTokens('user', 'refresh');
    answer = () => {
      if (status === 'offline') throw new TypeError('offline');
      return Response.json({ detail: 'Rejected' }, { status });
    };
    await assert.rejects(submitProductApplication(loan, session), { status: status === 'offline' ? 503 : status });
    onePost('loans/applications');
  });
}
test('catalogue rate bands resolve to the same term for preview and submit', () => {
  assert.deepEqual(FD.rateGrid.map(r => depositTerm('FD', r.tenure)), [1, 4, 9, 12, 36, 48, 60]);
  assert.deepEqual(RD.rateBands.map(r => depositTerm('RD', r.tenure)), [12, 24, 60, 120]);
});
const investments = [
  ['FD', 'FD_CLASSIC_001', 17000, 18, { fdDepositAmount: '17000', fdTenureBand: FD.rateGrid[3].tenure,
    fdTenureMonths: '18', fdConsentTerms: true, fdPayoutOption: 'Monthly payout', fdAutoRenew: true }],
  ['RD', 'RD_FLEXI_001', 1300, 24, { rdMonthlyAmount: '1300', rdTenureBand: RD.rateBands[1].tenure,
    rdConsentStandingInstruction: true, rdConsentTerms: true }],
  ['SIP', 'SIP_EQUITY_001', 2500, 60, { sipMonthlyAmount: '2500', sipDurationYears: '5', sipDate: '12',
    sipFundCategory: 'Hybrid', sipDeclRisk: true, sipDeclKycPan: true, sipConsentMandate: true, sipDeclFatca: true }],
  ['SSY', 'SSY_GOV_001', 11000, undefined, { ssyAnnualDeposit: '11000', ssyChildName: 'Child', ssyChildDob: '2022-03-01',
    ssyGuardianName: 'Parent', ssyGuardianRelationship: 'Mother', ssyDeclSingleAccount: true, ssyDeclMaxTwo: true, ssyDeclDuration: true }],
];
for (const [kind, code, amount, term, fields] of investments) {
  test(kind + ' submits one application for the selected account, amount and terms', async () => {
    setTokens('user', 'refresh');
    const payload = investmentRequest(kind, { ...fields, fundingAccountId: 'A2' });
    const result = await submitProductApplication({ category: 'investment', ...payload }, session);
    assert.equal(result.applicationId, 'from-server');
    const body = onePost('investments/applications');
    assert.equal(body.productCode, code);
    assert.equal(body.amount, amount);
    assert.equal(body.tenureMonths, term);
    assert.equal(body.fundingAccountId, 'A2');
    assert.equal(body.consentAccepted, true);
    if (kind === 'FD') assert.equal(body.payoutFrequency, 'MONTHLY');
    if (kind === 'SIP') assert.equal(body.sipDebitDay, 12);
    if (kind === 'SSY') assert.equal(body.ssyGirlChildName, 'Child');
    assert.throws(() => investmentRequest(kind, fields), /funding account/);
  });
}
test('card application uses the active, deliverable address for the current customer', async () => {
  setTokens('user', 'refresh');
  const profile = { customerId: 'C1', customerAddress: [
    { id: 'old', status: 'INACTIVE', deliverable: true },
    { id: 'active', status: 'ACTIVE', deliverable: true },
  ] };
  const card = { category: 'card', productSlug: 'classic-debit', cardType: 'DEBIT', linkedAccountId: 'A2' };
  await submitProductApplication(card, { ...session, profile });
  const body = onePost('cards/applications');
  assert.equal(body.deliveryAddressId, 'active');
  assert.equal(body.linkedAccountId, 'A2');
  await assert.rejects(submitProductApplication(card, { ...session, profile: { customerId: 'C1' } }), /delivery address/);
  assert.equal(calls.length, 1);
});
test('public account passes street and PIN code and never supplies invented nominee details', async () => {
  const form = { category: 'account', productSlug: 'trade-current', addressLine: 'Example Street',
    pincode: '411001', gender: 'Other', dob: '1999-01-01', initialFundingAmount: 0, aadhaarNumber: 'XXXX-XXXX-0000' };
  await submitProductApplication(form, {});
  const body = onePost('accounts/apply-unregistered');
  assert.equal(body.addressLine1, form.addressLine);
  assert.equal(body.postalCode, form.pincode);
  assert.equal(body.initialFundingAmount, 0);
  assert.equal(body.productCode, 'CURRENT_STANDARD');
  assert.ok(!body.nominee);
  await assert.rejects(submitProductApplication({ ...form, aadhaarNumber: '' }, {}), /identity/);
  await assert.rejects(submitProductApplication({ ...form, nominee: { fullName: 'Test' } }, {}), /birth/);
  assert.equal(calls.length, 1);
});
test('nested credential values are redacted and disabled tracing is silent', async () => {
  const keys = ['password', 'otp', 'pin', 'secret', 'cvv', 'token'];
  const data = { nested: [Object.fromEntries(keys.map(k => [k, 'sensitive']))] };
  assert.ok(!JSON.stringify(trace.sanitizePayload(data)).includes('sensitive'));
  assert.equal(data.nested[0].password, 'sensitive');
  const logs = [];
  const original = globalThis.console;
  const enabled = trace.getDebugTrace();
  try {
    trace.setDebugTrace(false);
    globalThis.console = new Proxy(original, { get: () => (...args) => logs.push(args) });
    trace.traceForm('test', data);
    trace.traceRequest('POST', '/sample', data);
    trace.traceResponse('POST', '/sample', 200, data);
    trace.traceFailure('/sample', data);
    trace.traceData('test', data);
    await trace.traceDataScope('test', async () => true);
  } finally {
    globalThis.console = original;
    trace.setDebugTrace(enabled);
  }
  assert.deepEqual(logs, []);
});
