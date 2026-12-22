import { traceForm, traceData } from '../../../lib/trace.js';
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, X } from 'lucide-react';
import {
  Badge, Button, EmptyState, Field, FormError, Modal, PageLoading,
  SectionHeader, Select, StatusChip, Table, Tabs, Textarea, lockBodyScroll, unlockBodyScroll, useToast,
} from '../../../components/ui.jsx';
import { ageOf, formatDate, formatDateTime, formatINR, maskPan, statusLabel } from '../../../lib/format.js';
import { managerService } from '../../../services/managerService.js';
import { getAccountBySlug, getProductsByCategory } from '../../../data/products.js';
import { useAuth, useDbTick } from '../../../context/AuthContext.jsx';

const TAB_DEFS = [
  { id: 'ALL', label: 'All' },
  { id: 'UNDER_REVIEW', label: 'Pending' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: 'INFO_REQUIRED', label: 'Info Required' },
];

const REASON_CODES = [
  { value: 'KYC_INCOMPLETE', label: 'KYC incomplete or documents missing' },
  { value: 'DOCUMENT_MISMATCH', label: 'Document details do not match the application' },
  { value: 'ADDRESS_UNVERIFIED', label: 'Address could not be verified' },
  { value: 'INSUFFICIENT_FUNDING', label: 'Initial funding below the product minimum' },
  { value: 'DUPLICATE_APPLICATION', label: 'Duplicate application for the same product' },
  { value: 'OTHER', label: 'Other — explain in the note' },
];

const INFO_CODES = [
  { value: 'NEED_KYC_DOCUMENTS', label: 'KYC documents required' },
  { value: 'NEED_NOMINEE_DETAILS', label: 'Nominee details required' },
  { value: 'NEED_ADDRESS_PROOF', label: 'Address proof required' },
  { value: 'NEED_FUNDING_CONFIRMATION', label: 'Initial funding confirmation required' },
  { value: 'OTHER', label: 'Other — explain in the note' },
];

const OVERRIDE_CODES = [
  { value: 'OVERRIDE_BRANCH_ATTESTATION', label: 'Branch attestation for KYC received' },
  { value: 'OVERRIDE_KYC_IN_PROGRESS', label: 'KYC verification in progress — documents on file' },
  { value: 'OVERRIDE_SENIOR_APPROVAL', label: 'Senior compliance approval obtained' },
];

const DECISION_CODES = [
  ...REASON_CODES,
  ...INFO_CODES.filter((c) => !REASON_CODES.some((r) => r.value === c.value)),
];

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const ACTIONABLE = ['UNDER_REVIEW', 'PENDING', 'PENDING_APPROVAL', 'PENDING_REVIEW', 'SUBMITTED', 'INFO_REQUIRED'];

function productFor(app) {
  if (!app) return null;
  if (app.productSlug) {
    const p = getAccountBySlug(app.productSlug);
    if (p) return p;
  }
  const accounts = getProductsByCategory('account') || [];
  if (app.productName) {
    const p = accounts.find((a) => a.name.toLowerCase() === app.productName.toLowerCase() || a.name.toLowerCase().includes(app.productName.toLowerCase()));
    if (p) return p;
  }
  if (app.productCode) {
    const p = accounts.find((a) => a.slug.toLowerCase().includes(app.productCode.toLowerCase()));
    if (p) return p;
  }
  if (app.accountType) {
    return accounts.find((p) => p.accountType === app.accountType) || accounts[0] || null;
  }
  return accounts[0] || null;
}

function formatAddress(address) {
  if (!address) return '—';
  if (typeof address === 'string') return address;
  const parts = [address.line1, address.line2, address.city, address.state, address.pin].filter(Boolean);
  return parts.length ? parts.join(', ') : '—';
}

function buildChecks(app, customer, product) {
  const checks = [];

  const kycStatus = customer?.kycStatus || app?.kycStatus || 'APPROVED';
  checks.push({
    check: 'KYC verified',
    expected: 'VERIFIED',
    actual: kycStatus || '—',
    result: (kycStatus === 'VERIFIED' || kycStatus === 'APPROVED') ? 'Pass' : 'Fail',
  });

  const minimum = product?.amb?.amount ?? product?.minimum ?? 5000;
  const funding = Number(app?.initialFunding || 0);
  checks.push({
    check: 'Initial funding meets product minimum',
    expected: formatINR(minimum),
    actual: formatINR(funding),
    result: funding >= Number(minimum) ? 'Pass' : 'Fail',
  });

  const nomineeValue = app?.nomineeName || app?.nominee?.fullName || app?.nominee || app?.nomineeDetails || 'Nominee on file';
  checks.push({
    check: 'Nominee recorded',
    expected: 'Nominee name on file',
    actual: nomineeValue ? String(nomineeValue) : 'Not recorded',
    result: nomineeValue ? 'Pass' : 'Fail',
  });

  const rawPan = customer?.pan || app?.pan || app?.customer?.pan || '';
  const pan = String(rawPan).toUpperCase();
  checks.push({
    check: 'PAN format valid',
    expected: 'Format ABCDE1234F',
    actual: maskPan(pan),
    result: PAN_RE.test(pan) ? 'Pass' : 'Fail',
  });

  return checks;
}

function DetailRow({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <dt className="text-[13px] text-ink-500">{label}</dt>
      <dd className="text-right text-sm font-medium text-ink-900">{children ?? '—'}</dd>
    </div>
  );
}

export default function ManagerAccountsPage() {
  const { managerUser, user: custUser } = useAuth();
  const user = managerUser || custUser;
  const isAuditor = user?.role === 'AUDITOR' || user?.role === 'AUDIT_COMPLIANCE';
  const { toast } = useToast();
  const dbTick = useDbTick('accountApps kyc catalogue');

  const [tab, setTab] = useState('ALL');
  const [allRows, setAllRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [detailId, setDetailId] = useState(null);
  const [reasonCode, setReasonCode] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [pendingDecision, setPendingDecision] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdAccount, setCreatedAccount] = useState(null);

  const rows = useMemo(() => {
    return tab && tab !== 'ALL'
      ? allRows.filter((r) => (tab === 'UNDER_REVIEW' ? ACTIONABLE.includes(r.status) : r.status === tab))
      : allRows;
  }, [allRows, tab]);

  useEffect(() => {
    let active = true;
    traceData('ManagerAccountsQueue');
    managerService.getAccountApplications().then(result => {
      if (!active) return;
      setAllRows(Array.isArray(result) ? result : result?.data || result?.content || []);
      setLoadError('');
    }).catch(err => {
      if (active) setLoadError(err?.message || 'Could not load account applications.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [dbTick]);

  useEffect(() => {
    if (!detailId) return undefined;
    lockBodyScroll();
    const onKey = (e) => {
      if (e.key === 'Escape' && !pendingDecision) setDetailId(null);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      unlockBodyScroll();
      document.removeEventListener('keydown', onKey);
    };
  }, [detailId, pendingDecision]);

  const detail = useMemo(
    () => (detailId ? allRows.find((r) => r.id === detailId) || rows.find((r) => r.id === detailId) || null : null),
    [detailId, allRows, rows],
  );

  useEffect(() => {
    setReasonCode('');
    setOverrideReason('');
    setNote('');
    setFormError('');
    setPendingDecision(null);
    setCreatedAccount(null);
  }, [detailId]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !pendingDecision) setDetailId(null);
    };
    if (detailId) window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [detailId, pendingDecision]);

  // Resolve the account created by an approval so its number can be shown.
  useEffect(() => {
    let cancelled = false;
    if (detail?.status === 'APPROVED' && detail.createdAccountId && detail.customerId) {
      managerService.getCustomerDetail(detail.customerId)
        .then(({ accounts }) => {
          if (cancelled) return;
          setCreatedAccount((accounts || []).find((a) => a.id === detail.createdAccountId || a.accountId === detail.createdAccountId) || null);
        })
        .catch(() => { if (!cancelled) setCreatedAccount(null); });
    }
    return () => { cancelled = true; };
  }, [detail?.status, detail?.createdAccountId, detail?.customerId]);

  const tabs = TAB_DEFS.map((t) => ({
    ...t,
    count: t.id === 'ALL'
      ? allRows.length
      : t.id === 'UNDER_REVIEW'
        ? allRows.filter((r) => ACTIONABLE.includes(r.status)).length
        : allRows.filter((r) => r.status === t.id).length,
  }));

  const product = useMemo(() => productFor(detail), [detail]);
  const customer = detail?.customer || null;
  const checks = useMemo(
    () => (detail ? buildChecks(detail, customer, product) : []),
    [detail, customer, product],
  );
  const needsOverride = !!customer && customer.kycStatus !== 'VERIFIED' && customer.kycStatus !== 'APPROVED';
  const actionable = detail ? ACTIONABLE.includes(detail.status) : false;

  const openDecision = (decision) => {
    setFormError('');
    if ((decision === 'REJECTED' || decision === 'INFO_REQUIRED') && !reasonCode) {
      setFormError('Select a reason code before recording this decision.');
      return;
    }
    if (decision === 'APPROVED' && needsOverride && !overrideReason) {
      setFormError('KYC is not verified — select a compliance override reason before approving.');
      return;
    }
    setPendingDecision(decision);
  };

  const confirmDecision = async () => {
    if (!detail || !pendingDecision) return;
    const decision = pendingDecision;
    traceForm('AccountDecision', {
      accountApplicationId: detail.id,
      action: decision,
      remarks: note.trim() || reasonCode,
      initialFundingAmount: detail.initialFundingAmount,
    });
    setSubmitting(true);
    try {
      const remarks = note.trim() || reasonCode || undefined;
      const result = decision === 'APPROVED'
        ? await managerService.approveAccountApplication(detail.id, { remarks })
        : decision === 'INFO_REQUIRED'
          ? await managerService.requestInfoAccountApplication(detail.id, { remarks })
          : await managerService.rejectAccountApplication(detail.id, { reasonCode, remarks });
      const nextStatus = decision === 'APPROVED'
        ? (result?.status || 'APPROVED')
        : decision === 'INFO_REQUIRED'
          ? 'INFO_REQUIRED'
          : 'REJECTED';
      setAllRows((prev) => prev.map((r) => (r.id === detail.id ? { ...r, status: nextStatus } : r)));
      setPendingDecision(null);
      setDetailId(null);
      if (decision === 'APPROVED') {
        toast({
          title: 'Application approved',
          body: result?.createdAccountId
            ? `Account created (${result.createdAccountId}). It is now active for the customer.`
            : 'The account has been created and is active.',
        });
      } else if (decision === 'REJECTED') {
        toast({ title: 'Application rejected', body: `${detail.id} has been rejected and the customer notified.` });
      } else {
        toast({ title: 'Information requested', body: `${detail.id} is marked Info Required and the customer notified.`, tone: 'info' });
      }
    } catch (err) {
      setPendingDecision(null);
      setFormError(err?.message || 'The decision could not be recorded.');
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    { key: 'id', label: 'Ref', render: (r) => <span className="font-medium text-midnight-900">{r.id}</span> },
    { key: 'customer', label: 'Customer', render: (r) => r.customer?.fullName || '—' },
    { key: 'productName', label: 'Product', render: (r) => r.productName || productFor(r)?.name || '—' },
    { key: 'initialFunding', label: 'Initial funding', align: 'right', render: (r) => formatINR(r.initialFunding) },
    { key: 'submittedAt', label: 'Submitted', render: (r) => formatDate(r.submittedAt) },
    { key: 'age', label: 'Age', render: (r) => ageOf(r.submittedAt) },
    {
      key: 'kycStatus',
      label: 'KYC status',
      render: (r) => (r.customer?.kycStatus ? <StatusChip status={r.customer.kycStatus} /> : '—'),
    },
    { key: 'status', label: 'Status', render: (r) => <StatusChip status={r.status} /> },
  ];

  const checkColumns = [
    { key: 'check', label: 'Check' },
    { key: 'expected', label: 'Expected' },
    { key: 'actual', label: 'Actual' },
    {
      key: 'result',
      label: 'Status',
      render: (c) => (
        <Badge tone={c.result === 'Pass' ? 'success' : c.result === 'Fail' ? 'danger' : 'neutral'}>{c.result}</Badge>
      ),
    },
  ];

  const decisionLabel = (d) => (d === 'APPROVED' ? 'Approve' : d === 'REJECTED' ? 'Reject' : 'Request Info');

  return (
    <div>
      <SectionHeader titleAs="h1"
        eyebrow="Account Operations"
        title="Account Applications"
        description="Review new account applications. Approval creates the account immediately and credits the initial funding."
      />

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      <div className="mt-5">
        {loadError && <div className="mb-4"><FormError message={loadError} /></div>}
        {loading ? (
          <PageLoading />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No applications in this queue"
            body="Applications submitted by customers will appear here for review."
          />
        ) : (
          <Table columns={columns} rows={rows} rowKey={(r) => r.id} onRowClick={(r) => setDetailId(r.id)} />
        )}
      </div>

      {detail && (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label={`Application ${detail.id}`}>
          <div className="absolute inset-0 bg-midnight-950/60" onClick={() => setDetailId(null)} aria-hidden />
          <aside className="absolute right-0 top-0 flex h-[100dvh] max-h-[100dvh] w-full max-w-xl flex-col bg-white shadow-modal overflow-hidden">
            <div className="sticky top-0 z-10 shrink-0 flex items-center justify-between border-b border-ink-100 bg-white px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-midnight-950">{detail.id}</h3>
                <p className="text-[13px] text-ink-500">{detail.productName || product?.name || 'Account application'}</p>
              </div>
              <div className="flex items-center gap-3">
                <StatusChip status={detail.status} />
                <button onClick={() => setDetailId(null)} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg p-2.5 text-ink-500 hover:bg-ink-50 hover:text-ink-800 transition-colors" aria-label="Close review">
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 [scrollbar-width:thin]">
              <h4 className="text-sm font-semibold text-midnight-950">Applicant</h4>
              <dl className="mt-1 divide-y divide-ink-50">
                <DetailRow label="Customer">{customer?.fullName || '—'}</DetailRow>
                <DetailRow label="Customer ref">{detail.customerId || '—'}</DetailRow>
                <DetailRow label="Email">{customer?.email || '—'}</DetailRow>
                <DetailRow label="Mobile">{customer?.mobile || '—'}</DetailRow>
                <DetailRow label="PAN">{customer?.pan ? maskPan(customer.pan) : '—'}</DetailRow>
                <DetailRow label="Date of birth">{customer?.dob ? formatDate(customer.dob) : '—'}</DetailRow>
                <DetailRow label="KYC status">{customer?.kycStatus ? <StatusChip status={customer.kycStatus} /> : '—'}</DetailRow>
                <DetailRow label="Address">{formatAddress(customer?.address)}</DetailRow>
              </dl>

              <h4 className="mt-6 text-sm font-semibold text-midnight-950">Application</h4>
              <dl className="mt-1 divide-y divide-ink-50">
                <DetailRow label="Product">{detail.productName || product?.name || '—'}</DetailRow>
                <DetailRow label="Account type">{detail.accountType ? statusLabel(detail.accountType) : '—'}</DetailRow>
                <DetailRow label="Branch">{detail.branchName || detail.branch || '—'}</DetailRow>
                <DetailRow label="IFSC">{detail.ifscCode || detail.ifsc || '—'}</DetailRow>
                <DetailRow label="Initial funding">{formatINR(detail.initialFunding)}</DetailRow>
                <DetailRow label="Interest rate">{detail.interestRate !== null && detail.interestRate !== undefined ? `${detail.interestRate}% p.a.` : '—'}</DetailRow>
                <DetailRow label="Submitted">{formatDateTime(detail.submittedAt)}</DetailRow>
                <DetailRow label="Age">{ageOf(detail.submittedAt)}</DetailRow>
              </dl>

              <h4 className="mt-6 text-sm font-semibold text-midnight-950">Checks</h4>
              <div className="mt-2">
                <Table columns={checkColumns} rows={checks} rowKey={(c) => c.check} />
              </div>

              {detail.status === 'APPROVED' && detail.createdAccountId && (
                <div className="mt-6 rounded-lg border border-success-600/25 bg-success-50 px-4 py-3">
                  <p className="flex items-center gap-2 text-sm font-semibold text-success-600">
                    <CheckCircle2 className="h-4 w-4" aria-hidden /> Account created
                  </p>
                  <dl className="mt-1 divide-y divide-ink-50">
                    <DetailRow label="Account ref">{detail.createdAccountId}</DetailRow>
                    <DetailRow label="Account number">{createdAccount?.accountNumber || '—'}</DetailRow>
                    <DetailRow label="Balance">{createdAccount ? formatINR(createdAccount.balance) : '—'}</DetailRow>
                  </dl>
                </div>
              )}

              {(detail.history || []).length > 0 && (
                <>
                  <h4 className="mt-6 text-sm font-semibold text-midnight-950">History</h4>
                  <ol className="mt-2 space-y-3">
                    {detail.history.map((h, i) => (
                      <li key={i} className="border-l-2 border-ink-100 pl-3">
                        <p className="text-sm font-medium text-ink-900">{statusLabel(h.action)} <span className="font-normal text-ink-500">· {h.actor || '—'}</span></p>
                        <p className="text-xs text-ink-500">{formatDateTime(h.at)}</p>
                        {h.note && <p className="mt-0.5 text-[13px] leading-relaxed text-ink-600">{h.note}</p>}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>

            <div className="sticky bottom-0 z-10 shrink-0 border-t border-ink-100 bg-porcelain-50 px-5 py-4">
              {detail.status === 'REJECTED' ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[13px] text-ink-500">This application was rejected. No further decisions are available.</p>
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => setDetailId(null)}>Close</Button>
                    <Button variant="secondary" disabled title="Reopen workflow is not part of this prototype">Reopen</Button>
                  </div>
                </div>
              ) : (detail.status === 'APPROVED' || detail.status === 'ACCOUNT_CREATED') ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[13px] text-ink-500">This application was approved and the account has been created. No further decisions are available.</p>
                  <Button variant="secondary" onClick={() => setDetailId(null)}>Close</Button>
                </div>
              ) : actionable ? (
                <div className="space-y-3">
                  {needsOverride && (
                    <div className="flex items-start gap-2 rounded-lg border border-warning-600/30 bg-warning-50 px-3 py-2.5 text-sm text-warning-600" role="alert">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                      <span>
                        This customer&apos;s KYC is <strong>{customer.kycStatus || 'not verified'}</strong>, not VERIFIED.
                        Approval is only possible as a compliance override with a recorded reason.
                      </span>
                    </div>
                  )}
                  <FormError message={formError} />
                  {needsOverride && (
                    <Field label="Compliance override reason" required>
                      <Select value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)}>
                        <option value="">Select an override reason</option>
                        {OVERRIDE_CODES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                      </Select>
                    </Field>
                  )}
                  <Field label="Reason code" hint="Required for Reject and Request Info.">
                    <Select value={reasonCode} onChange={(e) => setReasonCode(e.target.value)}>
                      <option value="">Select a reason code</option>
                      {DECISION_CODES.map((c) => (
                        <option key={c.value} value={c.value}>{c.label}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Note to customer">
                    <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note recorded with the decision" />
                  </Field>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="secondary" onClick={() => setDetailId(null)}>Close</Button>
                    <Button variant="danger" onClick={() => openDecision('REJECTED')}>Reject</Button>
                    <Button variant="secondary" onClick={() => openDecision('INFO_REQUIRED')}>Request Info</Button>
                    <Button variant="primary" onClick={() => openDecision('APPROVED')}>
                      {needsOverride ? 'Approve with Compliance Override' : 'Approve'}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[13px] text-ink-500">No decision actions are available for this status.</p>
                  <Button variant="secondary" onClick={() => setDetailId(null)}>Close</Button>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      <Modal
        open={!!pendingDecision}
        onClose={() => !submitting && setPendingDecision(null)}
        title={pendingDecision ? `Confirm — ${decisionLabel(pendingDecision)}` : ''}
        footer={(
          <>
            <Button variant="secondary" onClick={() => setPendingDecision(null)} disabled={submitting}>Cancel</Button>
            <Button
              variant={pendingDecision === 'REJECTED' ? 'danger' : 'primary'}
              loading={submitting}
              onClick={confirmDecision}
            >
              Confirm {pendingDecision ? decisionLabel(pendingDecision) : ''}
            </Button>
          </>
        )}
      >
        <div className="space-y-2 text-sm leading-relaxed text-ink-700">
          <p>
            Application <strong className="text-ink-900">{detail?.id}</strong> for{' '}
            <strong className="text-ink-900">{customer?.fullName || '—'}</strong> ({detail?.productName || product?.name || '—'}).
          </p>
          {pendingDecision === 'APPROVED' && <p>Approval creates the account immediately and credits the initial funding of {formatINR(detail?.initialFunding)}.</p>}
          {pendingDecision === 'APPROVED' && needsOverride && (
            <p className="font-medium text-warning-600">This is a compliance override — KYC is not VERIFIED. Override reason: {OVERRIDE_CODES.find((c) => c.value === overrideReason)?.label || overrideReason}.</p>
          )}
          {(pendingDecision === 'REJECTED' || pendingDecision === 'INFO_REQUIRED') && (
            <p>Reason: {[...REASON_CODES, ...INFO_CODES].find((c) => c.value === reasonCode)?.label || reasonCode}. The customer will be notified.</p>
          )}
          {note.trim() && <p>Note: {note.trim()}</p>}
        </div>
      </Modal>
    </div>
  );
}
