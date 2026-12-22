import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { apiRequest, clearTokens, getAccessToken, setTokens, setManagerToken } from '../src/services/api.js';
import { affectsScopes, changedScopes, createPanelReader } from '../src/services/requestScopes.js';
import { accountService, RAILS, transferReceipt } from '../src/services/accountService.js';
import { applicationProfile, fillMissingProfileFields } from '../src/services/customerService.js';
import { investmentService } from '../src/services/investmentService.js';
import { cardService } from '../src/services/cardService.js';
import { notificationService } from '../src/services/notificationService.js';
import { setDebugTrace, traceForm, traceRequest, traceResponse, traceFailure } from '../src/lib/trace.js';
import { authService } from '../src/services/authService.js';
import { managerService, filterKycRows } from '../src/services/managerService.js';
import { loadLoanCatalogue, getLoanBySlug } from '../src/data/products.js';

const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
let calls;
let respond;
beforeEach(() => {
  storage.clear();
  setTokens('customer', 'refresh');
  setManagerToken('staff');
  calls = [];
  respond = () => Response.json({ ok: true });
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options });
    return respond(url, options);
  };
});

test('application prefill reuses only the signed-in profile without another request', () => {
  const profile = {
    customerId: 'C1', dateOfBirth: '2001-01-01', mobileNumber: '******1111', pan: 'AB***1234X',
    email: 'a***@example.org', aadhar: 'unused',
    customerAddress: [{ status: 'ACTIVE', deliverable: true, postalCode: '123456' }],
  };
  assert.equal(applicationProfile(profile, 'C2'), null);
  assert.equal(applicationProfile(profile, null), null);
  const data = applicationProfile(profile, 'C1');
  assert.equal(data.dob, profile.dateOfBirth);
  assert.equal(data.address.pin, '123456');
  assert.equal(data.mobile + data.pan + data.email, '');
  assert.equal('aadhar' in data, false);
  assert.equal(calls.length, 0);
});

test('late profile fills missing fields and preserves typed and deliberately cleared values', () => {
  const form = { fullName: 'Edited', city: '', dob: '', email: '' };
  const edited = new Set(['city']);
  const record = { fullName: 'Original', address: { city: 'Pune' }, dob: '2001-01-01' };
  const result = fillMissingProfileFields(form, record, edited);
  assert.equal(result.fullName, 'Edited');
  assert.equal(result.city, '');
  assert.equal(result.dob, record.dob);
  assert.equal(form.dob, '');
  assert.equal(fillMissingProfileFields(result, record, edited), result);
});

test('20 concurrent identical GETs share one call, separated by identity and role', async () => {
  await Promise.all(Array.from({ length: 20 }, () => apiRequest('/accounts')));
  await apiRequest('/accounts');
  assert.equal(calls.length, 1);
  await apiRequest('/accounts', { isManager: true });
  localStorage.setItem('finedge_access_token', 'different-customer');
  await apiRequest('/accounts');
  assert.equal(calls.length, 3);
  assert.equal(calls[2].headers.Authorization, 'Bearer different-customer');
});

test('an older GET finishing after a write cannot replace a newer pending read', async () => {
  const old = Promise.withResolvers();
  const fresh = Promise.withResolvers();
  respond = () => old.promise;
  const first = apiRequest('/balance');
  respond = () => Response.json({});
  await apiRequest('/transfer', { method: 'POST' });
  respond = () => fresh.promise;
  const second = apiRequest('/balance');
  old.resolve(Response.json(1));
  await first;
  const third = apiRequest('/balance');
  fresh.resolve(Response.json(2));
  assert.deepEqual(await Promise.all([second, third]), [2, 2]);
  assert.equal(calls.length, 3);
});

test('a failed read does not poison the next request', async () => {
  respond = () => Response.json({}, { status: 503 });
  await assert.rejects(apiRequest('/accounts'), { status: 503 });
  respond = () => Response.json([]);
  assert.deepEqual(await apiRequest('/accounts'), []);
  assert.equal(calls.length, 2);
});

test('independent writes stay distinct and share one token refresh with stable retry keys', async () => {
  respond = (url, options) => {
    if (url.endsWith('/refresh')) return Response.json({ accessToken: 'new' });
    return Response.json({}, { status: options.headers.Authorization === 'Bearer new' ? 200 : 401 });
  };
  await Promise.all([1, 2].map(() => apiRequest('/transfer', { method: 'POST' })));
  assert.equal(calls.filter(c => c.url.endsWith('/refresh')).length, 1);
  const keys = calls.filter(c => c.url.endsWith('/transfer')).map(c => c.headers['Idempotency-Key']);
  assert.equal(keys.length, 4);
  assert.notEqual(keys[0], keys[1]);
  assert.deepEqual(keys.slice(0, 2).sort(), keys.slice(2).sort());
});

test('logout during refresh cannot restore credentials or replay the write', async () => {
  respond = url => {
    if (url.endsWith('/refresh')) {
      clearTokens();
      return Response.json({ accessToken: 'stale' });
    }
    return Response.json({}, { status: 401 });
  };
  await assert.rejects(apiRequest('/transfer', { method: 'POST' }), { status: 401 });
  assert.equal(getAccessToken(), null);
  assert.equal(calls.length, 2);
});

test('manager login does not resend a failed POST to the same URL', async () => {
  respond = () => Response.json({}, { status: 404 });
  await assert.rejects(authService.managerLogin({ role: 'ADMIN' }), { status: 404 });
  assert.equal(calls.length, 1);
});

test('empty KYC queue is authoritative and local search does not request more records', async () => {
  respond = () => Response.json({ data: [] });
  await Promise.all([managerService.getKycApplications(), managerService.getCustomers()]);
  assert.equal(calls.length, 1);
  const rows = [{ id: 'case', customerName: 'Test', status: 'SUBMITTED' }];
  assert.equal(filterKycRows(rows, 'UNDER_REVIEW', 'tes').length, 1);
  assert.equal(filterKycRows(rows, 'ALL', 'none').length, 0);
  assert.equal(calls.length, 1);
});

test('public catalogue retries after failure and shares one request across consumers', async () => {
  respond = () => Response.json({}, { status: 503 });
  await assert.rejects(loadLoanCatalogue());
  respond = () => Response.json({ data: [{ productCode: 'HOME_LOAN' }] });
  await Promise.all([loadLoanCatalogue(), loadLoanCatalogue(), loadLoanCatalogue()]);
  assert.equal(calls.length, 2);
  assert.equal(getLoanBySlug('home-loan').productCode, 'HOME_LOAN');
});

test('support dashboard and event bell share reads and skip unrelated queues', async () => {
  const managerUser = { role: 'CUSTOMER_SUPPORT' };
  respond = () => Response.json({ data: [] });
  await Promise.all([
    managerService.getReportsSummary(managerUser),
    managerService.getLiveEvents({ managerUser }),
    managerService.listAllTickets(),
  ]);
  assert.equal(calls.length, 3);
  assert.equal(new Set(calls.map(c => c.url)).size, 3);
  assert.ok(calls.every(c => /kyc|notifications|support/.test(c.url)));
});

test('a mutation emits one local event and uses only one cross-tab channel', async () => {
  const original = globalThis.BroadcastChannel;
  let local = 0;
  let remote = 0;
  globalThis.window = new EventTarget();
  window.addEventListener('finedge:db-bump', () => local++);
  globalThis.BroadcastChannel = class {
    postMessage() { remote++; }
    close() {}
  };
  try {
    await apiRequest('/beneficiaries', { method: 'POST' });
    assert.equal(local, 1);
    assert.equal(remote, 1);
    assert.equal(storage.has('finedge_last_event_ts'), false);
  } finally {
    globalThis.BroadcastChannel = original;
    delete globalThis.window;
  }
});

test('role permissions take a single staff request for 30 roles', async () => {
  const roles = Array.from({ length: 30 }, (_, id) => ({
    id, name: id ? 'custom-' + id : 'ADMIN', permissions: id ? [] : ['ACCOUNT_VIEW'],
  }));
  respond = () => Response.json(roles);
  const result = await managerService.listRoles();
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith('/admin/roles/with-permissions'));
  assert.equal(calls[0].headers.Authorization, 'Bearer staff');
  assert.equal(result[0].isSystem, true);
  assert.deepEqual(result[0].permissions, ['ACCOUNT_VIEW']);
  assert.deepEqual(result[29].permissions, []);
});

test('notification reads preserve account cache but transfer and payment refresh it', async () => {
  await accountService.getAccounts();
  await notificationService.getUnreadCount();
  await notificationService.markAllRead();
  await Promise.all([accountService.getAccounts(), notificationService.getUnreadCount()]);
  assert.equal(calls.length, 4);
  assert.equal(calls.filter(c => c.url.endsWith('/accounts')).length, 1);
  for (const route of ['/api/v1/transfers', '/api/v1/cards/id/pay', '/api/v1/payments/verify',
    '/api/v1/loans/id/repayments', '/api/v1/investments/id/withdrawals']) {
    const count = calls.length;
    await apiRequest(route, { method: 'POST' });
    await Promise.all([accountService.getAccounts(), accountService.getAccounts()]);
    assert.equal(calls.length - count, 2, route);
    assert.ok(calls.at(-1).url.endsWith('/accounts'));
  }
});

test('calculators do not publish mutations or invalidate holdings or balances', async () => {
  globalThis.window = new EventTarget();
  let events = 0;
  window.addEventListener('finedge:db-bump', () => events++);
  try {
    await accountService.getAccounts();
    await investmentService.listMyInvestments();
    for (const product of ['fd', 'rd', 'sip', 'ssy']) {
      await apiRequest('/api/v1/investments/calculators/' + product, { method: 'POST' });
    }
    await accountService.getAccounts();
    await investmentService.listMyInvestments();
    assert.equal(events, 0);
    assert.equal(calls.length, 6);
  } finally { delete globalThis.window; }
});

test('a staff notification refresh only fetches notifications even after the GET cache expires', async () => {
  const refresh = createPanelReader();
  const managerUser = { role: 'ADMIN' };
  respond = () => Response.json({ data: [] });
  await managerService.getLiveEvents({ managerUser, read: refresh() });
  assert.equal(calls.length, 7);
  calls = [];
  const now = Date.now;
  Date.now = () => now() + 10000;
  try {
    await notificationService.markAllRead({ isManager: true });
    const read = refresh(changedScopes('/api/v1/notifications/read-all'));
    await managerService.getLiveEvents({ managerUser, read });
    assert.equal(calls.length, 2);
    assert.ok(calls.every(c => c.url.includes('/notifications')));
  } finally { Date.now = now; }
});

test('card controls, SIP and ticket updates preserve unrelated panels', async () => {
  const refresh = createPanelReader();
  const render = (read) => Promise.all([
    read('cards', () => cardService.getCards()),
    read('cardApps', () => cardService.getCardApplications()),
    read('accounts', () => accountService.getAccounts()),
    read('investments', () => investmentService.listMyInvestments()),
    read('support', () => notificationService.listMyTickets()),
  ]);
  await render(refresh());
  assert.equal(calls.length, 5);
  for (const [path, expected] of [
    ['/api/v1/cards/1/controls', '/cards'],
    ['/api/v1/investments/id/sip/pause', '/investments'],
    ['/api/v1/customers/me/support/tickets/1/messages', '/support/tickets'],
  ]) {
    calls = [];
    await apiRequest(path, { method: 'POST' });
    const scopes = changedScopes(path);
    assert.equal(affectsScopes(scopes, 'accounts'), false);
    await render(refresh(scopes));
    assert.equal(calls.length, 2);
    assert.ok(calls[1].url.endsWith(expected));
  }
  assert.equal(changedScopes('/api/v1/unknown'), null);
  assert.ok(affectsScopes(null, 'kyc'));
});

test('failed panel loads retry and earlier in-flight reads cannot overwrite a refreshed panel', async () => {
  const refresh = createPanelReader();
  let read = refresh();
  await assert.rejects(read('accounts', () => Promise.reject(new Error('offline'))));
  const old = Promise.withResolvers();
  const first = read('accounts', () => old.promise);
  read = refresh(['accounts']);
  assert.equal(await read('accounts', () => 2), 2);
  old.resolve(1);
  assert.equal(await first, 1);
  assert.equal(await read('accounts', () => 3), 2);
});

test('staff dashboard, audit and previews reload only support for a ticket edit', async () => {
  const managerUser = { role: 'ADMIN' };
  const refresh = createPanelReader();
  const render = read => Promise.all([
    managerService.getReportsSummary(managerUser, read),
    managerService.getMyDecisions(10, managerUser, read),
    managerService.getAccountApplications({ read }),
    managerService.getLoanApplications({ read }),
    managerService.getCardApplications({ read }),
    read('support:preview', () => managerService.listAllTickets()),
  ]);
  respond = () => Response.json({ data: [] });
  await render(refresh());
  assert.equal(new Set(calls.map(c => c.url)).size, calls.length);
  const now = Date.now;
  Date.now = () => now() + 10000;
  try {
    calls = [];
    await render(refresh(changedScopes('/ops/api/v1/support/tickets/T1/reply')));
    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.endsWith('/support/tickets'));
  } finally { Date.now = now; }
});

test('cross-tab storage fallback publishes affected data groups without customer identifiers', async () => {
  const original = globalThis.BroadcastChannel;
  globalThis.BroadcastChannel = undefined;
  globalThis.window = new EventTarget();
  try {
    await apiRequest('/api/v1/cards/private-card-id/pay', { method: 'POST' });
    const event = JSON.parse(storage.get('finedge_last_event_ts'));
    assert.deepEqual(event.scopes, ['cards', 'accounts', 'notifications']);
    assert.ok(!JSON.stringify(event).includes('private-card-id'));
  } finally {
    globalThis.BroadcastChannel = original;
    delete globalThis.window;
  }
});

test('cross-portal login responses are rejected before new credentials are saved', async () => {
  respond = () => Response.json({ accessToken: 'wrong', customer: { id: 'id', role: 'ADMIN' } });
  await assert.rejects(authService.login({ identifier: 'test', password: 'mock' }), { code: 'INVALID_CREDENTIALS' });
  assert.equal(getAccessToken(), null);
  respond = () => Response.json({ accessToken: 'wrong', customer: { id: 'id', role: 'CUSTOMER' } });
  await assert.rejects(authService.managerLogin({ identifier: 'test', password: 'mock' }), { code: 'INVALID_CREDENTIALS' });
  assert.equal(storage.has('finedge_manager_token'), false);
  assert.equal(calls.length, 2);
});

test('network failures do not replay a transfer or create a local success', async () => {
  respond = () => { throw new TypeError('offline'); };
  await assert.rejects(apiRequest('/api/v1/transfers', { method: 'POST' }), { status: 503, code: 'NETWORK_ERROR' });
  assert.equal(calls.length, 1);
});

test('a manual retry of the same transfer retains its review key without automatic replay', async () => {
  const transfer = { sourceAccountId: 'A1', destinationAccountId: 'A2', amount: 250, idempotencyKey: 'review-key' };
  respond = () => { throw new TypeError('offline'); };
  await assert.rejects(accountService.initiateInternalTransfer(transfer), { code: 'NETWORK_ERROR' });
  assert.equal(calls.length, 1);
  respond = () => Response.json({ transactionId: 'T1', status: 'SUCCESS', amount: 250 });
  await accountService.initiateInternalTransfer(transfer);
  assert.deepEqual(calls.map(call => call.headers['Idempotency-Key']), ['review-key', 'review-key']);
  assert.equal(calls[0].body, calls[1].body);
});

test('only confirmed ledger transfers get a completed receipt', () => {
  const rail = RAILS.find(item => item.id === 'INTERNAL');
  const context = { rail, toName: 'Example', fromAccount: { accountNumber: '000001' } };
  const result = { referenceNumber: 'R1', transactionId: 'T1', amount: 250, createdAt: '2026-12-01T09:00:00Z' };
  const receipt = transferReceipt({ ...result, status: 'SUCCESS' }, context);
  assert.equal(receipt.confirmed, true);
  assert.equal(receipt.reference, 'R1');
  assert.equal(receipt.toName, 'Example');
  assert.equal(receipt.rail, 'FinEdge internal');
  assert.equal(receipt.at, result.createdAt);
  assert.equal(receipt.totalDebit, 250);
  for (const status of ['PENDING', 'PROCESSING', 'INITIATED', 'REVERSED', 'FAILED', 'CANCELLED', undefined]) {
    const other = transferReceipt({ ...result, status }, context);
    assert.equal(other.confirmed, false);
    assert.equal(other.totalDebit, null);
    assert.notEqual(other.title, 'Transfer completed');
  }
  assert.equal(transferReceipt({ status: 'SUCCESS' }, context).confirmed, false);
});

test('a gateway HTML page or malformed JSON cannot confirm a write or poison a read', async () => {
  respond = () => new Response('<html>Welcome</html>', { headers: { 'Content-Type': 'text/html' } });
  await assert.rejects(apiRequest('/api/v1/transfers', { method: 'POST' }), { code: 'INVALID_API_RESPONSE' });
  respond = () => new Response('{', { headers: { 'Content-Type': 'application/json' } });
  await assert.rejects(accountService.getAccounts(), { code: 'INVALID_API_RESPONSE' });
  respond = () => Response.json([]);
  assert.deepEqual(await accountService.getAccounts(), []);
  respond = () => new Response(null, { status: 204 });
  assert.equal(await apiRequest('/api/v1/example', { method: 'DELETE' }), null);
  assert.equal(calls.length, 4);
});

test('debug tracing avoids request values, balances, identifiers and error detail', () => {
  const log = [];
  const previous = console.info;
  console.info = (...args) => log.push(args);
  setDebugTrace(true);
  try {
    const path = '/api/v1/accounts/ACC-12345?name=private';
    traceForm('Transfer', { name: 'private' });
    traceRequest('POST', path, { password: 'private' });
    traceResponse(path, 200, { data: [{ balance: 741.23 }] });
    traceFailure(path, { detail: 'private' });
    assert.equal(log.length, 4);
    assert.doesNotMatch(JSON.stringify(log), /private|741.23|ACC-12345/);
  } finally {
    console.info = previous;
    setDebugTrace(false);
  }
});
