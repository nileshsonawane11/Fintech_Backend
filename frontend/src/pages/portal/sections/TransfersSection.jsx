import { traceForm, traceData } from '../../../lib/trace.js';
import { ConfirmationCheckmark } from '../../../components/common/ConfirmationCheckmark.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BadgeIndianRupee, Landmark, Users } from 'lucide-react';
import { Badge, Button, Card, Field, FormError, Input, PageLoading, SectionHeader, Select, Stepper, Tabs } from '../../../components/ui.jsx';
import { formatDateTime, formatINR, maskAccount } from '../../../lib/format.js';
import { generateUUID } from '../../../services/api.js';
import { RAILS, accountService, transferReceipt } from '../../../services/accountService.js';
import { useAuth, usePanelReads } from '../../../context/AuthContext.jsx';
import { accountLabel } from './AccountsSection.jsx';

export default function TransfersPage() {
  const { user } = useAuth();
  const location = useLocation();

  const [accounts, setAccounts] = useState(null);
  const [beneficiaries, setBeneficiaries] = useState(null);
  const [loadError, setLoadError] = useState('');

  const [step, setStep] = useState('fill'); // fill | review | receipt
  const [fromAccountId, setFromAccountId] = useState('');
  const [destTab, setDestTab] = useState('BENEFICIARY'); // BENEFICIARY | OWN
  const [beneficiaryId, setBeneficiaryId] = useState('');
  const [ownAccountId, setOwnAccountId] = useState('');
  const [externalRail, setExternalRail] = useState('IMPS');
  const review = React.useRef(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState(null);

  const { read } = usePanelReads(user?.customerId, 'accounts beneficiaries');
  const preselected = location.state?.beneficiaryId || new URLSearchParams(location.search).get('beneficiary') || new URLSearchParams(location.search).get('beneficiaryId');
  useEffect(() => {
    let active = true;
    traceData('PortalTransfers');
    if (!user?.customerId) return;
    const toArr = (v) => (Array.isArray(v) ? v : v?.data || v?.content || []);
    Promise.all([
      read('accounts', () => accountService.getAccounts().then(toArr)),
      read('beneficiaries', () => accountService.getBeneficiaries().then(toArr)),
    ])
      .then(([accs, bens]) => {
        if (!active) return;
        setLoadError('');
        setAccounts(accs);
        setBeneficiaries(bens);
        setFromAccountId((prev) => prev || accs[0]?.accountId || accs[0]?.id || '');

        if (preselected && bens.some(b => (b.beneficiaryId || b.id) === preselected)) {
          setBeneficiaryId(prev => prev || preselected);
        }
      })
      .catch((e) => { if (active) setLoadError(e.message || 'We could not load your accounts.'); });
    return () => { active = false; };
  }, [user?.customerId, preselected, read]);

  const fromAccount = useMemo(() => (accounts || []).find((a) => a.accountId === fromAccountId) || null, [accounts, fromAccountId]);
  const beneficiary = useMemo(() => (beneficiaries || []).find((b) => (b.beneficiaryId || b.id) === beneficiaryId) || null, [beneficiaries, beneficiaryId]);
  const ownAccount = useMemo(() => (accounts || []).find((a) => a.accountId === ownAccountId) || null, [accounts, ownAccountId]);
  const ownOptions = useMemo(() => (accounts || []).filter((a) => a.accountId !== fromAccountId), [accounts, fromAccountId]);

  // Determine if destination is FinEdge Bank
  const isFinEdgeDest = useMemo(() => {
    if (destTab === 'OWN') return true;
    if (!beneficiary) return false;
    const ifsc = (beneficiary.ifsc || beneficiary.ifscCode || '').toUpperCase();
    const bank = (beneficiary.bankName || '').toLowerCase();
    return ifsc.startsWith('FEDG') || bank.includes('finedge');
  }, [destTab, beneficiary]);

  const railId = isFinEdgeDest ? 'INTERNAL' : externalRail;
  const rail = useMemo(() => RAILS.find((r) => r.id === railId) || RAILS[0], [railId]);

  const amountNum = Number(amount);
  const amountValid = amount !== '' && Number.isFinite(amountNum) && amountNum > 0;
  const totalDebit = amountValid ? Math.round((amountNum + rail.fee) * 100) / 100 : 0;

  const validate = () => {
    const next = {};
    if (!fromAccount) next.fromAccountId = 'Choose the account to pay from.';
    if (destTab === 'BENEFICIARY' && !beneficiary) next.beneficiaryId = 'Choose a beneficiary.';
    else if (destTab === 'BENEFICIARY' && (!beneficiary.verified || beneficiary.status !== 'ACTIVE' || !beneficiary.beneficiaryAccountId)) {
      next.beneficiaryId = 'Choose a verified, active beneficiary.';
    }
    if (destTab === 'OWN') {
      if (!ownAccount) next.ownAccountId = 'Choose one of your other accounts.';
      else if (ownAccount.accountId === fromAccountId) next.ownAccountId = 'Choose a different account from the source.';
    }

    // Rail eligibility validation
    if (isFinEdgeDest && railId !== 'INTERNAL') {
      next.rail = 'Only internal transfer is available for FinEdge destinations.';
    } else if (!isFinEdgeDest && railId === 'INTERNAL') {
      next.rail = 'Internal transfer is available only for FinEdge Bank accounts.';
    }

    if (!amountValid) next.amount = 'Enter an amount greater than zero.';
    else if (fromAccount) {
      if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) next.amount = 'Enter an amount with at most two decimal places.';
      else if (amountNum < rail.min) next.amount = 'Minimum transfer amount is ' + formatINR(rail.min) + '.';
      else if (rail.max && amountNum > rail.max) next.amount = 'Maximum transfer amount is ' + formatINR(rail.max) + '.';
      else if (fromAccount.balance == null || !Number.isFinite(Number(fromAccount.balance))) next.amount = 'Balance unavailable. Refresh your account before transferring.';
      else if (totalDebit > Number(fromAccount.balance)) next.amount = `Insufficient balance — amount plus charges (${formatINR(totalDebit)}) is more than your available balance of ${formatINR(fromAccount.balance)}.`;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const reviewDetails = () => JSON.stringify([
    user?.customerId, fromAccountId, destTab, railId, amountNum, note.trim(),
    ...(destTab === 'OWN' ? [ownAccountId] : [beneficiaryId, beneficiary?.beneficiaryAccountId, beneficiary?.name]),
  ]);

  const goReview = () => {
    setFormError('');
    if (!validate()) return;
    const details = reviewDetails();
    if (details !== review.current?.details) review.current = { details, key: generateUUID() };
    setStep('review');
  };

  const transferPending = React.useRef(false);
  const confirmTransfer = async () => {
    if (transferPending.current || step !== 'review' || !review.current) return;
    if (!validate() || reviewDetails() !== review.current.details) {
      setStep('fill');
      setFormError('The transfer details changed. Review your accounts and recipient again.');
      return;
    }
    const idempotencyKey = review.current.key;
    traceForm('FundTransfer', {
      customerId: user.customerId,
      fromAccountId,
      destinationType: destTab,
      destinationId: destTab === 'OWN' ? ownAccountId : beneficiary.beneficiaryAccountId,
      amount: amountNum,
      railId,
      note: note.trim() || undefined,
    });
    setFormError('');
    transferPending.current = true;
    setSubmitting(true);
    try {
      const resolvedToName = destTab === 'OWN' && ownAccount
        ? accountLabel(ownAccount)
        : (destTab === 'BENEFICIARY' && beneficiary ? (beneficiary.beneficiaryName || beneficiary.name) : undefined);

      let result;
      if (destTab === 'OWN') {
        result = await accountService.initiateInternalTransfer({
          idempotencyKey,
          sourceAccountId: fromAccountId,
          destinationAccountId: ownAccountId,
          amount: amountNum,
          remarks: note.trim() || 'Internal Account Transfer',
        });
      } else if (railId === 'UPI') {
        result = await accountService.initiateUpiTransfer({
          idempotencyKey,
          debitAccountId: fromAccountId,
          beneficiaryId,
          amount: amountNum,
          remarks: note.trim() || 'UPI Transfer',
        });
      } else {
        result = await accountService.initiateTransfer({
          idempotencyKey,
          sourceAccountId: fromAccountId,
          destinationAccountId: beneficiary.beneficiaryAccountId,
          amount: amountNum,
          remarks: note.trim() || undefined,
          transferMode: railId,
        });
      }
      setReceipt(transferReceipt(result, { rail, fromAccount, toName: resolvedToName }));
      review.current = null;
      setStep('receipt');
    } catch (e) {
      setFormError(railId === 'UPI' && e.status === 404
        ? 'UPI transfers are unavailable on this server.'
        : e.code === 'NETWORK_ERROR' ? 'Transfer status unknown. Check your transaction history before retrying.'
        : e.detail || e.message || 'Check your transaction history before retrying.');
    } finally {
      transferPending.current = false;
      setSubmitting(false);
    }
  };

  const makeAnother = () => {
    setAmount('');
    setNote('');
    setErrors({});
    setFormError('');
    setReceipt(null);
    setStep('fill');
  };

  if ((!accounts || !beneficiaries) && !loadError) return <PageLoading />;

  const stepState = (name) => {
    const order = ['fill', 'review', 'receipt'];
    if (order.indexOf(step) > order.indexOf(name)) return 'done';
    if (step === name) return 'current';
    return 'upcoming';
  };

  return (
    <div>
      <SectionHeader titleAs="h1"
        eyebrow="Payments"
        title="Transfer money"
        description="Move money to a beneficiary or between your own FinEdge accounts. External rails (IMPS, NEFT, RTGS) are simulated with FinEdge ledger entries. UPI availability depends on the payment service."
      />

      <FormError message={loadError} />
      {step === 'fill' && <FormError message={formError} />}

      <div className="mb-6 px-1">
        <Stepper horizontalOnMobile steps={[
          { label: 'Fill details', state: stepState('fill') },
          { label: 'Review', state: stepState('review') },
          { label: 'Receipt', state: stepState('receipt') },
        ]} />
      </div>

      {step === 'receipt' && receipt ? (
        <Card className="animate-scale-in px-5 py-6">
          <div className="flex items-start gap-3">
            {receipt.confirmed && <ConfirmationCheckmark size={44} className="shrink-0" />}
            <div>
              <h2 className="font-sans text-xl font-semibold text-midnight-950">{receipt.title}</h2>
              <p className="mt-1 text-sm text-ink-600">
                {receipt.confirmed
                  ? formatINR(receipt.amount) + ' has been sent to ' + (receipt.toName || 'the selected account') + '.'
                  : 'Check the transaction history before initiating another transfer.'}
              </p>
            </div>
          </div>

          <dl className="mt-5 divide-y divide-ink-100 border-y border-ink-100 text-sm">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">Reference</dt>
              <dd className="tnum font-semibold text-ink-900">{receipt.reference || '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">Amount</dt>
              <dd className="tnum font-semibold text-ink-900">{formatINR(receipt.amount)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">To</dt>
              <dd className="font-medium text-ink-900">{(receipt.toName || '').replace('FinEdge Enterprise Current Account', 'Trade Current') || '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">From</dt>
              <dd className="tnum font-medium text-ink-900">{maskAccount(receipt.fromAccount)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">Rail</dt>
              <dd className="flex items-center gap-2 font-medium text-ink-900">
                {receipt.rail || '—'}
                {receipt.simulated && <Badge tone="warning">Simulation</Badge>}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">Charges</dt>
              <dd className="tnum font-medium text-ink-900">{receipt.charges ? formatINR(receipt.charges) : 'Free'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">Total debited</dt>
              <dd className="tnum font-medium text-ink-900">{receipt.confirmed ? formatINR(receipt.totalDebit) : 'Not confirmed'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">Balance after transfer</dt>
              <dd className="tnum font-semibold text-midnight-900">{receipt.balanceAfter != null ? formatINR(receipt.balanceAfter) : 'View account for balance'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">Date &amp; time</dt>
              <dd className="font-medium text-ink-900">{receipt.at ? formatDateTime(receipt.at) : '-'}</dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={makeAnother}>Make another transfer</Button>
            <Link to={`/portal/accounts/${fromAccountId}`}>
              <Button variant="secondary">View account</Button>
            </Link>
          </div>
        </Card>
      ) : step === 'review' ? (
        <Card className="px-5 py-5">
          <h2 className="font-sans text-xl font-semibold text-midnight-950">Review your transfer</h2>
          <p className="mt-1 text-sm text-ink-600">Check every detail before you confirm. The money moves as soon as you confirm.</p>

          <dl className="mt-5 divide-y divide-ink-100 border-y border-ink-100 text-sm">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">From</dt>
              <dd className="tnum text-right font-medium text-ink-900">
                {fromAccount ? `${accountLabel(fromAccount)} · ${maskAccount(fromAccount.accountNumber)}` : '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">To</dt>
              <dd className="text-right font-medium text-ink-900">
                {destTab === 'OWN'
                  ? (ownAccount ? `${accountLabel(ownAccount)} · ${maskAccount(ownAccount.accountNumber)}` : '—')
                  : (beneficiary ? (
                    <span>
                      {beneficiary.name}
                      <span className="tnum block text-[13px] font-normal text-ink-500">
                        {beneficiary.bankName || '—'} · {maskAccount(beneficiary.accountNumber)}
                      </span>
                    </span>
                  ) : '—')}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">Rail</dt>
              <dd className="flex items-center gap-2 font-medium text-ink-900">
                {rail.label}
                {rail.simulated && <Badge tone="warning">Simulation</Badge>}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">Amount</dt>
              <dd className="tnum font-medium text-ink-900">{formatINR(amountNum)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500">Charges</dt>
              <dd className="tnum font-medium text-ink-900">{rail.fee ? formatINR(rail.fee) : 'Free'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="font-semibold text-ink-800">Total debit</dt>
              <dd className="tnum font-sans text-lg font-semibold text-midnight-950">{formatINR(totalDebit)}</dd>
            </div>
            {note.trim() && (
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-ink-500">Note</dt>
                <dd className="text-right font-medium text-ink-900">{note.trim()}</dd>
              </div>
            )}
          </dl>

          <div className="mt-4">
            <FormError message={formError} />
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => { setFormError(''); setStep('fill'); }} disabled={submitting}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> Back to details
            </Button>
            <Button onClick={confirmTransfer} loading={submitting}>
              Confirm &amp; Transfer {formatINR(totalDebit)}
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="px-5 py-5">
          <div className="grid gap-5">
            <Field label="From account" required error={errors.fromAccountId}>
              <Select
                value={fromAccountId}
                error={errors.fromAccountId}
                onChange={(e) => { setFromAccountId(e.target.value); if (e.target.value === ownAccountId) setOwnAccountId(''); }}
              >
                <option key="default-from" value="" disabled>Choose an account</option>
                {(accounts || []).map((a) => (
                  <option key={a.accountId || a.id || a.accountNumber} value={a.accountId || a.id}>
                    {accountLabel(a)} · {maskAccount(a.accountNumber)} · {formatINR(a.balance)}
                  </option>
                ))}
              </Select>
            </Field>

            <div>
              <p className="mb-2 text-[13px] font-medium text-ink-700">Send to</p>
              <Tabs
                tabs={[
                  { id: 'BENEFICIARY', label: 'Beneficiary' },
                  { id: 'OWN', label: 'Own account' },
                ]}
                active={destTab}
                onChange={(t) => setDestTab(t)}
              />
              <div className="pt-4">
                {destTab === 'BENEFICIARY' ? (
                  (beneficiaries || []).length === 0 ? (
                    <div className="rounded-lg border border-dashed border-ink-200 bg-porcelain-50 px-4 py-4 text-sm text-ink-600">
                      <p className="flex items-center gap-2 font-medium text-ink-800"><Users className="h-4 w-4 text-midnight-700" aria-hidden /> No beneficiaries yet</p>
                      <p className="mt-1 text-[13px]">Add the person or business you want to pay first, then come back here to send money.</p>
                      <Link to="/portal/beneficiaries" className="mt-2 inline-block font-semibold text-midnight-800 underline decoration-bank-primary/40 decoration-2 underline-offset-2 hover:text-midnight-600">
                        Add a beneficiary
                      </Link>
                    </div>
                  ) : (
                    <Field label="Beneficiary" required error={errors.beneficiaryId}>
                      <Select value={beneficiaryId} error={errors.beneficiaryId} onChange={(e) => setBeneficiaryId(e.target.value)}>
                        <option key="default-bene" value="" disabled>Choose a beneficiary</option>
                        {(beneficiaries || []).map((b) => (
                          <option key={b.beneficiaryId || b.id || b.accountNumber} value={b.beneficiaryId || b.id}>
                            {b.name} · {b.bankName || '—'} · {maskAccount(b.accountNumber)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )
                ) : ownOptions.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-ink-200 bg-porcelain-50 px-4 py-4 text-sm text-ink-600">
                    <p className="flex items-center gap-2 font-medium text-ink-800"><Landmark className="h-4 w-4 text-midnight-700" aria-hidden /> No other account to move money to</p>
                    <p className="mt-1 text-[13px]">You only have one FinEdge account, so there is no second account to transfer into.</p>
                  </div>
                ) : (
                  <Field label="Your account" required error={errors.ownAccountId}>
                    <Select value={ownAccountId} error={errors.ownAccountId} onChange={(e) => setOwnAccountId(e.target.value)}>
                      <option key="default-own" value="" disabled>Choose an account</option>
                      {ownOptions.map((a) => (
                        <option key={a.accountId || a.id || a.accountNumber} value={a.accountId || a.id}>
                          {accountLabel(a)} · {maskAccount(a.accountNumber)} · {formatINR(a.balance)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[13px] font-medium text-ink-700">Transfer rail</p>
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Transfer rail">
                {RAILS.map((r) => {
                  const selected = railId === r.id;
                  const isEligible = isFinEdgeDest ? r.id === 'INTERNAL' : r.id !== 'INTERNAL';
                  const ineligibilityReason = isFinEdgeDest
                    ? 'Beneficiary is with FinEdge Bank (internal transfer only)'
                    : 'Internal transfer is available only for FinEdge Bank accounts';

                  return (
                    <button
                      key={r.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={!isEligible}
                      onClick={() => { if (isEligible && r.id !== 'INTERNAL') setExternalRail(r.id); }}
                      className={`rounded-lg border px-3.5 py-3 text-left transition-colors ${
                        !isEligible
                          ? 'border-ink-100 bg-porcelain-100 opacity-60 cursor-not-allowed'
                          : selected
                          ? 'border-midnight-600 bg-midnight-50'
                          : 'border-ink-200 bg-white hover:border-midnight-300 cursor-pointer'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink-900">{r.label}</span>
                        {r.simulated && <Badge tone="warning">Simulation</Badge>}
                      </span>
                      <span className="tnum mt-1 block text-[13px] text-ink-500">
                        {r.fee ? `Charge ${formatINR(r.fee)}` : 'No charge'} {r.max && ' / Limit ' + formatINR(r.max) + ' per transfer'}
                      </span>
                      {!isEligible && (
                        <span className="mt-1 block text-xs text-ink-500 font-medium">
                          {ineligibilityReason}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {errors.rail && <p className="mt-1 text-xs text-danger-600">{errors.rail}</p>}
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label="Amount"
                required
                error={errors.amount}
                hint={fromAccount ? `Available balance ${formatINR(fromAccount.balance)}${rail.fee ? ` · ${rail.id} charge ${formatINR(rail.fee)}` : ''}` : undefined}
              >
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-ink-500" aria-hidden>
                    <BadgeIndianRupee className="h-4 w-4" />
                  </span>
                  <Input
                    className="tnum pl-9"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={amount}
                    error={errors.amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
              </Field>
              <Field label="Note (optional)" hint="Shown on both statements.">
                <Input value={note} maxLength={80} placeholder="e.g. Monthly rent" onChange={(e) => setNote(e.target.value)} />
              </Field>
            </div>

            {amountValid && !errors.amount && (
              <p className="tnum rounded-lg bg-porcelain-100 px-3.5 py-2.5 text-[13px] text-ink-700">
                Total debit from your account: <span className="font-semibold text-midnight-950">{formatINR(totalDebit)}</span>
                {rail.fee > 0 && <span> (amount {formatINR(amountNum)} + charge {formatINR(rail.fee)})</span>}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={goReview}>
                Review transfer <ArrowRight className="h-4 w-4" aria-hidden />
              </Button>
              <span className="text-[13px] text-ink-500">You will confirm on the next step — nothing moves yet.</span>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
