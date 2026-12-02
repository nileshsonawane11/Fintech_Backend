import { traceForm, traceData } from '../../../lib/trace.js';
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock, Info, Landmark, PiggyBank, ShieldCheck, TrendingUp } from 'lucide-react';
import {
  Button, Card, EmptyState, Field, FormError, Input, Modal, PageLoading,
  SectionHeader, Select, StatusChip, Table, Tabs, useToast,
} from '../../../components/ui.jsx';
import { useAuth, useDbTick } from '../../../context/AuthContext.jsx';
import { formatDate, formatDateTime, formatINR, maskAccount, statusLabel, titleizeSlug } from '../../../lib/format.js';
import { calculateFD, calculateRD, calculateSIP, calculateSSY } from '../../../lib/finance.js';
import { FD, RD, SIP, SSY } from '../../../data/products.js';
import { accountService } from '../../../services/accountService.js';
import { customerService } from '../../../services/customerService.js';
import { investmentService } from '../../../services/investmentService.js';
import { executeRazorpayCheckoutFlow } from '../../../services/paymentService.js';

const SIP_CATEGORY_OPTIONS = [
  { value: 'LARGE_CAP_EQUITY', label: 'Large Cap Equity' },
  { value: 'FLEXI_CAP_EQUITY', label: 'Flexi Cap Equity' },
  { value: 'HYBRID', label: 'Hybrid' },
  { value: 'ELSS', label: 'ELSS (Tax Saver)' },
  { value: 'LIQUID_OVERNIGHT_DEBT', label: 'Liquid / Overnight Debt' },
];

function mapSipFundCategory(rawName) {
  const s = String(rawName || '').toUpperCase();
  if (s.includes('LARGE')) return 'LARGE_CAP_EQUITY';
  if (s.includes('FLEXI') || s.includes('MULTI')) return 'FLEXI_CAP_EQUITY';
  if (s.includes('HYBRID') || s.includes('BALANCED')) return 'HYBRID';
  if (s.includes('ELSS') || s.includes('TAX')) return 'ELSS';
  if (s.includes('LIQUID') || s.includes('DEBT') || s.includes('OVERNIGHT')) return 'LIQUID_OVERNIGHT_DEBT';
  return 'LARGE_CAP_EQUITY';
}

const KIND_META = {
  FD: { label: 'Fixed Deposits', icon: Landmark },
  RD: { label: 'Recurring Deposits', icon: CalendarClock },
  SIP: { label: 'SIP — Mutual Funds', icon: TrendingUp },
  SSY: { label: 'Sukanya Samriddhi Yojana', icon: ShieldCheck },
};
const KIND_ORDER = ['FD', 'RD', 'SIP', 'SSY'];

// Representative tenure (months) for each FD rate-grid slab / RD band, used
// for the maturity projection and the booking call.
const FD_TENURE_MONTHS = [1, 3, 9, 12, 36, 48, 84];
const RD_TENURE_MONTHS = [12, 18, 36, 60];

function kindOf(h) {
  return String(h.productType || h.type || '').toUpperCase();
}
function monthlyOf(h) {
  return h.monthlyAmount ?? h.monthlyAmount ?? null;
}

function AccountOptions({ accounts }) {
  return accounts.map((a) => (
    <option key={a.accountId || a.id} value={a.accountId || a.id}>
      {(a.productName || a.type || 'Account')} · {maskAccount(a.accountNumber)} · {formatINR(a.balance)}
    </option>
  ));
}

function useFirstAccount(accounts, accountId, setAccountId) {
  useEffect(() => {
    if (!accountId && accounts.length > 0) {
      setAccountId(accounts[0].accountId || accounts[0].id || '');
    }
  }, [accounts, accountId, setAccountId]);
}

function PreviewBox({ rows, note }) {
  return (
    <div className="rounded-lg border border-midnight-200 bg-midnight-50 px-4 py-3">
      <div className="grid gap-2 sm:grid-cols-3">
        {rows.map((r) => (
          <div key={r.label}>
            <p className="text-xs font-medium text-ink-500">{r.label}</p>
            <p className="tnum text-sm font-semibold text-midnight-950">{r.value}</p>
          </div>
        ))}
      </div>
      {note && <p className="mt-2 text-xs leading-relaxed text-ink-500">{note}</p>}
    </div>
  );
}

/* ------------------------------ FD form ------------------------------ */

function FdForm({ customerId, accounts, profile, onBooked }) {
  const { toast } = useToast();
  const [contributeTarget, setContributeTarget] = useState(null);
  const [contributeSource, setContributeSource] = useState('RAZORPAY');
  const [contributeAccountId, setContributeAccountId] = useState('');
  const [contributeAmount, setContributeAmount] = useState('5000');
  const [contributeBusy, setContributeBusy] = useState(false);
  const [contributeError, setContributeError] = useState('');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('100000');
  const [gridIdx, setGridIdx] = useState(4);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  useFirstAccount(accounts, accountId, setAccountId);

  // Senior rate is derived from customer DOB in profile
  const dob = profile?.dateOfBirth || profile?.dob || profile?.customer?.dob;
  const customerAge = useMemo(() => {
    if (!dob) return null;
    const d = new Date(dob);
    if (isNaN(d.getTime())) return null;
    const diff = Date.now() - d.getTime();
    return Math.floor(diff / (365.25 * 24 * 3600 * 1000));
  }, [dob]);

  const isSenior = customerAge !== null && customerAge >= 60;
  const entry = FD.rateGrid[gridIdx] || FD.rateGrid[0];
  const rate = isSenior ? entry.senior : entry.general;
  const tenureMonths = FD_TENURE_MONTHS[gridIdx] || 12;
  const amt = Number(amount) || 0;

  const preview = useMemo(() => {
    try {
      if (amt <= 0) return null;
      return calculateFD({ principal: amt, annualRatePct: rate, tenureMonths });
    } catch { return null; }
  }, [amt, rate, tenureMonths]);

  async function handleSubmit(e) {
    e.preventDefault();
    const next = {};
    if (!accountId) next.accountId = 'Choose a funding account.';
    if (!(amt >= FD.minAmount)) next.amount = `Minimum deposit is ${formatINR(FD.minAmount)}.`;
    setErrors(next);
    if (Object.keys(next).length) return;
    traceForm('InvestmentApplication', { kind: 'FD', accountId, amount: amt, tenureMonths, rate });
    setSubmitting(true);
    setFormError('');
    try {
      const inv = await investmentService.submitApplication({
        productCode: 'FD_CLASSIC_001',
        amount: amt,
        tenureMonths,
        fundingAccountId: accountId,
        consentAccepted: true,
        disclosureVersion: 'v1.0',
        immediateBook: true,
      });
      toast({ title: 'Fixed deposit booked', body: `${formatINR(amt)} for ${tenureMonths} months at ${rate.toFixed(2)}% p.a. · Ref ${inv.applicationId || inv.investmentId || inv.id}` });
      onBooked();
    } catch (err) {
      setFormError(err?.detail || err?.message || 'Investment request could not be processed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Funding account" required error={errors.accountId}>
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)} error={errors.accountId}>
            <option value="">Select account</option>
            <AccountOptions accounts={accounts} />
          </Select>
        </Field>
        <Field label="Deposit amount" required error={errors.amount} hint={`Minimum ${formatINR(FD.minAmount)}`}>
          <Input type="number" min={FD.minAmount} step="100" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} />
        </Field>
        <Field label="Tenure" required hint="Exact tenure locked at booking.">
          <Select value={gridIdx} onChange={(e) => setGridIdx(Number(e.target.value))}>
            {FD.rateGrid.map((g, i) => (
              <option key={g.tenure} value={i}>
                {FD_TENURE_MONTHS[i]} months — {g.tenure} band — {(isSenior ? g.senior : g.general).toFixed(2)}% p.a.
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Interest rate">
          <div className="flex h-[42px] items-center rounded-lg border border-ink-200 bg-porcelain-100 px-3 text-sm font-semibold text-midnight-900">
            {rate.toFixed(2)}% p.a.
          </div>
        </Field>
      </div>

      {customerAge !== null && isSenior && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">
          Senior citizen rate applied automatically based on your verified age ({customerAge} years, 60+).
        </div>
      )}
      {customerAge !== null && !isSenior && (
        <p className="text-[13px] text-ink-500">
          General citizen rate applied based on your verified date of birth ({customerAge} years).
        </p>
      )}
      {customerAge === null && (
        <p className="text-[13px] text-ink-500">
          Standard rate applied. Complete your KYC to verify date of birth for senior citizen rates.
        </p>
      )}

      {preview && (
        <PreviewBox
          rows={[
            { label: 'You deposit', value: formatINR(preview.principal) },
            { label: 'Interest earned', value: formatINR(preview.interestEarned) },
            { label: 'Maturity value', value: formatINR(preview.maturityValue) },
          ]}
          note={FD.disclosure}
        />
      )}
      <Button type="submit" onClick={handleSubmit} loading={submitting} disabled={accounts.length === 0}>Book fixed deposit</Button>
    </form>
  );
}

/* ------------------------------ RD form ------------------------------ */

function RdForm({ customerId, accounts, onBooked }) {
  const { toast } = useToast();
  const [contributeTarget, setContributeTarget] = useState(null);
  const [contributeSource, setContributeSource] = useState('RAZORPAY');
  const [contributeAccountId, setContributeAccountId] = useState('');
  const [contributeAmount, setContributeAmount] = useState('5000');
  const [contributeBusy, setContributeBusy] = useState(false);
  const [contributeError, setContributeError] = useState('');
  const [accountId, setAccountId] = useState('');
  const [monthly, setMonthly] = useState('5000');
  const [bandIdx, setBandIdx] = useState(1);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  useFirstAccount(accounts, accountId, setAccountId);

  const band = RD.rateBands[bandIdx] || RD.rateBands[0];
  const rate = band.rate;
  const tenureMonths = RD_TENURE_MONTHS[bandIdx] || 12;
  const m = Number(monthly) || 0;

  const preview = useMemo(() => {
    try {
      if (m <= 0) return null;
      return calculateRD({ monthlyDeposit: m, annualRatePct: rate, tenureMonths });
    } catch { return null; }
  }, [m, rate, tenureMonths]);

  async function handleSubmit(e) {
    e.preventDefault();
    const next = {};
    if (!accountId) next.accountId = 'Choose a funding account.';
    if (!(m >= RD.minMonthly)) next.monthly = `Minimum monthly deposit is ${formatINR(RD.minMonthly)}.`;
    else if (m % 100 !== 0) next.monthly = 'Monthly deposit must be a multiple of ₹100.';
    setErrors(next);
    if (Object.keys(next).length) return;
    traceForm('InvestmentApplication', { kind: 'RD', accountId, monthly: m, tenureMonths, rate });
    setSubmitting(true);
    setFormError('');
    try {
      const inv = await investmentService.submitApplication({
        productCode: 'RD_FLEXI_001',
        amount: m,
        tenureMonths,
        fundingAccountId: accountId,
        consentAccepted: true,
        disclosureVersion: 'v1.0',
        immediateBook: true,
      });
      toast({ title: 'Recurring deposit started', body: `${formatINR(m)} per month for ${tenureMonths} months at ${rate.toFixed(2)}% p.a. · Ref ${inv.applicationId || inv.investmentId || inv.id}` });
      onBooked();
    } catch (err) {
      setFormError(err?.detail || err?.message || 'Investment request could not be processed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Funding account" required error={errors.accountId}>
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)} error={errors.accountId}>
            <option value="">Select account</option>
            <AccountOptions accounts={accounts} />
          </Select>
        </Field>
        <Field label="Monthly deposit" required error={errors.monthly} hint={`Minimum ${formatINR(RD.minMonthly)}, in multiples of ${formatINR(RD.monthlyStep)}`}>
          <Input type="number" min={RD.minMonthly} step={RD.monthlyStep} value={monthly} onChange={(e) => setMonthly(e.target.value)} error={errors.monthly} />
        </Field>
        <Field label="Tenure" required hint="Exact tenure locked at booking.">
          <Select value={bandIdx} onChange={(e) => setBandIdx(Number(e.target.value))}>
            {RD.rateBands.map((b, i) => (
              <option key={b.tenure} value={i}>
                {RD_TENURE_MONTHS[i]} months — {b.tenure} band — {b.rate.toFixed(2)}% p.a.
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Interest rate">
          <div className="flex h-[42px] items-center rounded-lg border border-ink-200 bg-porcelain-100 px-3 text-sm font-semibold text-midnight-900">
            {rate.toFixed(2)}% p.a.
          </div>
        </Field>
      </div>
      <p className="text-[13px] leading-relaxed text-ink-500">The first instalment is debited now; later instalments are collected by standing instruction from the same account.</p>
      {preview && (
        <PreviewBox
          rows={[
            { label: 'Total deposited', value: formatINR(preview.totalDeposited) },
            { label: 'Interest earned', value: formatINR(preview.interestEarned) },
            { label: 'Maturity value', value: formatINR(preview.maturityValue) },
          ]}
          note={RD.disclosure}
        />
      )}
      <Button type="submit" loading={submitting} disabled={accounts.length === 0}>Start recurring deposit</Button>
    </form>
  );
}

/* ------------------------------ SIP form ------------------------------ */

function SipForm({ customerId, accounts, onBooked }) {
  const { toast } = useToast();
  const [contributeTarget, setContributeTarget] = useState(null);
  const [contributeSource, setContributeSource] = useState('RAZORPAY');
  const [contributeAccountId, setContributeAccountId] = useState('');
  const [contributeAmount, setContributeAmount] = useState('5000');
  const [contributeBusy, setContributeBusy] = useState(false);
  const [contributeError, setContributeError] = useState('');
  const [accountId, setAccountId] = useState('');
  const [monthly, setMonthly] = useState('5000');
  const [fundName, setFundName] = useState(SIP.fundCategories[0]?.name || '');
  const [assumed, setAssumed] = useState('12');
  const [tenure, setTenure] = useState('60');
  const [debitDate, setDebitDate] = useState('5');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  useFirstAccount(accounts, accountId, setAccountId);

  const m = Number(monthly) || 0;
  const rate = Number(assumed) || 0;
  const tenureMonths = Math.max(0, Math.floor(Number(tenure) || 0));

  const preview = useMemo(() => {
    try {
      if (m <= 0 || tenureMonths <= 0) return null;
      return calculateSIP({ monthlyInvestment: m, expectedReturnPct: rate, tenureMonths });
    } catch { return null; }
  }, [m, rate, tenureMonths]);

  async function handleSubmit(e) {
    e.preventDefault();
    const next = {};
    if (!accountId) next.accountId = 'Choose a funding account.';
    if (!(m >= SIP.minMonthly)) next.monthly = `Minimum monthly investment is ${formatINR(SIP.minMonthly)}.`;
    if (!fundName) next.fundName = 'Choose a fund category.';
    if (!(tenureMonths >= 12)) next.tenure = 'Choose a horizon of at least 12 months.';
    setErrors(next);
    if (Object.keys(next).length) return;
    traceForm('InvestmentApplication', { kind: 'SIP', accountId, fundName, monthly: m, tenureMonths, rate, debitDate });
    setSubmitting(true);
    setFormError('');
    try {
      const inv = await investmentService.submitApplication({
        productCode: 'SIP_EQUITY_001',
        amount: m,
        tenureMonths,
        fundingAccountId: accountId,
        sipFundCategory: mapSipFundCategory(fundName),
        sipDebitDay: Number(debitDate) || 5,
        sipAssumedReturnPct: rate,
        consentAccepted: true,
        disclosureVersion: 'v1.0',
        immediateBook: true,
      });
      toast({ title: 'SIP started', body: `${formatINR(m)} per month in ${fundName} (Debit day: ${debitDate}). Market-linked — returns are not guaranteed. · Ref ${inv.applicationId || inv.investmentId || inv.id}` });
      onBooked();
    } catch (err) {
      setFormError(err?.detail || err?.message || 'Investment request could not be processed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="flex items-start gap-2 rounded-lg border border-warning-600/30 bg-warning-50 px-3 py-2.5 text-[13px] leading-relaxed text-ink-700">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning-600" aria-hidden />
        <span>{SIP.disclosure}</span>
      </div>
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Funding account" required error={errors.accountId}>
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)} error={errors.accountId}>
            <option value="">Select account</option>
            <AccountOptions accounts={accounts} />
          </Select>
        </Field>
        <Field label="Fund category" required error={errors.fundName}>
          <Select value={fundName} onChange={(e) => setFundName(e.target.value)} error={errors.fundName}>
            {SIP.fundCategories.map((f) => (
              <option key={f.name} value={f.name}>{f.name} — {f.riskLevel} risk</option>
            ))}
          </Select>
        </Field>
        <Field label="Monthly investment" required error={errors.monthly} hint={`Minimum ${formatINR(SIP.minMonthly)}`}>
          <Input type="number" min={SIP.minMonthly} step="100" value={monthly} onChange={(e) => setMonthly(e.target.value)} error={errors.monthly} />
        </Field>
        <Field label="Monthly debit date" hint="Day of the month for regular SIP deductions">
          <Select value={debitDate} onChange={(e) => setDebitDate(e.target.value)}>
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={String(d)}>
                {d}{d === 1 ? 'st' : d === 2 ? 'nd' : d === 3 ? 'rd' : 'th'} of every month
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Investment horizon (months)" required error={errors.tenure}>
          <Input type="number" min="12" step="12" value={tenure} onChange={(e) => setTenure(e.target.value)} error={errors.tenure} />
        </Field>
        <Field label="Assumed return for illustration (% p.a.)" hint="An assumption you choose for the projection below — not a rate offered by the bank.">
          <Select value={assumed} onChange={(e) => setAssumed(e.target.value)}>
            {[8, 10, 12, 14].map((r) => (
              <option key={r} value={String(r)}>{r}% p.a. (assumed)</option>
            ))}
          </Select>
        </Field>
      </div>
      {preview && (
        <PreviewBox
          rows={[
            { label: 'Total invested', value: formatINR(preview.totalInvested) },
            { label: 'Illustrative gain', value: formatINR(preview.estimatedGain) },
            { label: 'Illustrative value', value: formatINR(preview.maturityValue) },
          ]}
          note="Projection only, at the assumed return above. Market-linked — returns are not guaranteed, and the actual value can be higher or lower, including below the amount invested."
        />
      )}
      <Button type="submit" loading={submitting} disabled={accounts.length === 0}>Start SIP</Button>
    </form>
  );
}

/* ------------------------------ SSY form ------------------------------ */

function SsyForm({ customerId, accounts, profile, onBooked }) {
  const { toast } = useToast();
  const [contributeTarget, setContributeTarget] = useState(null);
  const [contributeSource, setContributeSource] = useState('RAZORPAY');
  const [contributeAccountId, setContributeAccountId] = useState('');
  const [contributeAmount, setContributeAmount] = useState('5000');
  const [contributeBusy, setContributeBusy] = useState(false);
  const [contributeError, setContributeError] = useState('');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('25000');
  const [childName, setChildName] = useState('');
  const [childDob, setChildDob] = useState('');
  const [guardianName, setGuardianName] = useState(profile?.fullName || profile?.customer?.fullName || '');
  const [guardianRelationship, setGuardianRelationship] = useState('Father');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  useFirstAccount(accounts, accountId, setAccountId);

  useEffect(() => {
    const fullName = profile?.fullName || profile?.customer?.fullName;
    if (fullName && !guardianName) {
      setGuardianName(fullName);
    }
  }, [profile?.fullName, profile?.customer?.fullName]);

  const amt = Number(amount) || 0;
  const rate = SSY.rate;

  const preview = useMemo(() => {
    try {
      if (amt <= 0) return null;
      return calculateSSY({ annualDeposit: amt, annualRatePct: rate });
    } catch { return null; }
  }, [amt, rate]);

  async function handleSubmit(e) {
    e.preventDefault();
    const next = {};
    if (!accountId) next.accountId = 'Choose a funding account.';
    if (!(amt >= SSY.minDepositYearly)) next.amount = `Minimum yearly deposit is ${formatINR(SSY.minDepositYearly)}.`;
    else if (amt > SSY.maxDepositYearly) next.amount = `The scheme caps deposits at ${formatINR(SSY.maxDepositYearly)} per financial year.`;
    
    if (!childName.trim()) next.childName = 'Enter the girl child’s full name.';
    if (!childDob) {
      next.childDob = 'Enter the girl child’s date of birth.';
    } else {
      const birth = new Date(childDob);
      const ageYears = (Date.now() - birth.getTime()) / (365.25 * 24 * 3600 * 1000);
      if (isNaN(birth.getTime()) || ageYears < 0 || ageYears >= 10) {
        next.childDob = 'The girl child must be under 10 years of age to open an SSY account.';
      }
    }
    if (!guardianName.trim()) next.guardianName = 'Enter guardian full name.';

    setErrors(next);
    if (Object.keys(next).length) return;
    traceForm('InvestmentApplication', { kind: 'SSY', accountId, childName, childDob, guardianName, amount: amt });
    setSubmitting(true);
    setFormError('');
    try {
      const inv = await investmentService.submitApplication({
        productCode: 'SSY_GOV_001',
        amount: amt,
        fundingAccountId: accountId,
        ssyGirlChildName: childName.trim(),
        ssyGirlChildDob: childDob,
        ssyGuardianName: guardianName.trim(),
        ssyGuardianRelationship: guardianRelationship,
        consentAccepted: true,
        disclosureVersion: 'v1.0',
        immediateBook: true,
      });
      toast({ title: 'SSY account opened', body: `${formatINR(amt)} deposited for ${childName.trim()} at ${rate.toFixed(2)}% p.a. · Ref ${inv.applicationId || inv.investmentId || inv.id}` });
      onBooked();
    } catch (err) {
      setFormError(err?.detail || err?.message || 'Investment request could not be processed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Funding account" required error={errors.accountId}>
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)} error={errors.accountId}>
            <option value="">Select account</option>
            <AccountOptions accounts={accounts} />
          </Select>
        </Field>
        <Field label="Girl child’s full name" required error={errors.childName}>
          <Input type="text" value={childName} onChange={(e) => setChildName(e.target.value)} placeholder="Full name of the girl child" error={errors.childName} />
        </Field>
        <Field label="Girl child date of birth" required error={errors.childDob} hint="Child must be under 10 years of age">
          <Input type="date" value={childDob} onChange={(e) => setChildDob(e.target.value)} error={errors.childDob} />
        </Field>
        <Field label="Guardian full name" required error={errors.guardianName}>
          <Input type="text" value={guardianName} onChange={(e) => setGuardianName(e.target.value)} placeholder="Full name of parent/guardian" error={errors.guardianName} />
        </Field>
        <Field label="Relationship with child" required>
          <Select value={guardianRelationship} onChange={(e) => setGuardianRelationship(e.target.value)}>
            <option value="Father">Father</option>
            <option value="Mother">Mother</option>
            <option value="Legal Guardian">Legal Guardian</option>
          </Select>
        </Field>
        <Field label="Deposit for this year" required error={errors.amount} hint={`${formatINR(SSY.minDepositYearly)} to ${formatINR(SSY.maxDepositYearly)} per financial year`}>
          <Input type="number" min={SSY.minDepositYearly} max={SSY.maxDepositYearly} step="250" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} />
        </Field>
        <Field label="Interest rate">
          <div className="flex h-[42px] items-center rounded-lg border border-ink-200 bg-porcelain-100 px-3 text-sm font-semibold text-midnight-900">
            {rate.toFixed(2)}% p.a.
          </div>
        </Field>
      </div>
      <p className="text-[13px] leading-relaxed text-ink-500">{SSY.rateNote} Deposits are made for {SSY.depositYears} years and the account matures after {SSY.tenureYears} years.</p>
      {preview && (
        <PreviewBox
          rows={[
            { label: 'Total deposited (15 years)', value: formatINR(preview.totalDeposited) },
            { label: 'Projected interest', value: formatINR(preview.interestEarned) },
            { label: 'Projected maturity value', value: formatINR(preview.maturityValue) },
          ]}
          note={SSY.disclosure}
        />
      )}
      <Button type="submit" loading={submitting} disabled={accounts.length === 0}>Open SSY account</Button>
    </form>
  );
}

/* ------------------------------ Page ------------------------------ */

export default function InvestmentsPage() {
  const { user } = useAuth();
  useDbTick();
  const customerId = user?.customerId;
  const [holdings, setHoldings] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchParams] = useSearchParams();
  const applyParam = searchParams.get('apply') || searchParams.get('product');
  const getInitialTab = () => {
    if (!applyParam) return 'FD';
    if (applyParam.includes('rd') || applyParam.includes('recurring')) return 'RD';
    if (applyParam.includes('sip') || applyParam.includes('systematic')) return 'SIP';
    if (applyParam.includes('ssy') || applyParam.includes('sukanya')) return 'SSY';
    return 'FD';
  };
  const [tab, setTab] = useState(getInitialTab);

  useEffect(() => {
    if (applyParam) {
      setTab(getInitialTab());
    }
  }, [applyParam]);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!customerId) return undefined;
    let live = true;
    traceData('PortalInvestments');
    setLoading(true);
    const toArr = (v) => (Array.isArray(v) ? v : v?.data || v?.content || []);
    Promise.all([
      investmentService.listMyInvestments().then(toArr),
      accountService.getAccounts().then(toArr),
      customerService.getProfile().catch(() => null)
    ])
      .then(([h, a, p]) => {
        if (!live) return;
        setHoldings(h || []);
        setAccounts(a || []);
        setProfile(p);
        setError('');
      })
      .catch((err) => { if (live) setError(err?.message || 'We could not load your investments.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [customerId, refresh]);

  const grouped = useMemo(() => {
    const map = { FD: [], RD: [], SIP: [], SSY: [] };
    for (const h of holdings) {
      const k = kindOf(h);
      if (map[k]) map[k].push(h);
      else map.SIP.push(h);
    }
    return map;
  }, [holdings]);

  const { toast } = useToast();
  const [contributeTarget, setContributeTarget] = useState(null);
  const [contributeSource, setContributeSource] = useState('RAZORPAY');
  const [contributeAccountId, setContributeAccountId] = useState('');
  const [contributeAmount, setContributeAmount] = useState('5000');
  const [contributeBusy, setContributeBusy] = useState(false);
  const [contributeError, setContributeError] = useState('');

  // Certificate, Schedule & Transactions modals
  const [certData, setCertData] = useState(null);
  const [certLoading, setCertLoading] = useState(false);
  const [scheduleTarget, setScheduleTarget] = useState(null);
  const [scheduleRows, setScheduleRows] = useState([]);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [txnTarget, setTxnTarget] = useState(null);
  const [txnRows, setTxnRows] = useState([]);
  const [txnLoading, setTxnLoading] = useState(false);

  // FD Auto-Renewal modal
  const [autoRenewTarget, setAutoRenewTarget] = useState(null);
  const [autoRenewEnabled, setAutoRenewEnabled] = useState(false);
  const [maturityInstruction, setMaturityInstruction] = useState('CREDIT_MATURITY_TO_ACCOUNT');
  const [autoRenewBusy, setAutoRenewBusy] = useState(false);

  // SIP Modify modal
  const [sipModifyTarget, setSipModifyTarget] = useState(null);
  const [sipModifyAmount, setSipModifyAmount] = useState('5000');
  const [sipModifyDay, setSipModifyDay] = useState('5');
  const [sipModifyCategory, setSipModifyCategory] = useState('LARGE_CAP_EQUITY');
  const [sipModifyBusy, setSipModifyBusy] = useState(false);

  // Withdrawal / Premature Closure modal
  const [withdrawTarget, setWithdrawTarget] = useState(null);
  const [withdrawType, setWithdrawType] = useState('PREMATURE_CLOSURE');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawAccountId, setWithdrawAccountId] = useState('');
  const [withdrawReason, setWithdrawReason] = useState('Customer requested via NetBanking');
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [withdrawError, setWithdrawError] = useState('');

  async function handleSipAction(invId, action) {
    try {
      if (action === 'pause') await investmentService.pauseSip(invId);
      else if (action === 'resume') await investmentService.resumeSip(invId);
      else if (action === 'cancel') await investmentService.cancelSip(invId);
      toast({ title: `SIP ${action}d`, body: `SIP ${invId} updated.` });
      setRefresh((r) => r + 1);
    } catch (err) {
      toast({ variant: 'error', title: 'Action failed', body: err?.detail || err?.message || 'Unable to update SIP.' });
    }
  }

  async function openCertificate(holding) {
    const invId = holding.investmentId || holding.id;
    setCertData({ loading: true, invId });
    setCertLoading(true);
    try {
      const cert = await investmentService.getCertificate(invId);
      setCertData(cert);
    } catch (err) {
      setCertData(null);
      toast({ variant: 'error', title: 'Certificate unavailable', body: err?.detail || err?.message || 'Could not load investment certificate.' });
    } finally {
      setCertLoading(false);
    }
  }

  async function openSchedules(holding) {
    const invId = holding.investmentId || holding.id;
    setScheduleTarget(holding);
    setScheduleRows([]);
    setScheduleLoading(true);
    try {
      const res = await investmentService.getSchedules(invId);
      setScheduleRows(Array.isArray(res) ? res : res?.data || res?.content || []);
    } catch (err) {
      toast({ variant: 'error', title: 'Schedule unavailable', body: err?.detail || err?.message || 'Could not load installment schedule.' });
    } finally {
      setScheduleLoading(false);
    }
  }

  async function openTransactions(holding) {
    const invId = holding.investmentId || holding.id;
    setTxnTarget(holding);
    setTxnRows([]);
    setTxnLoading(true);
    try {
      const res = await investmentService.getTransactions(invId);
      setTxnRows(Array.isArray(res) ? res : res?.data || res?.content || []);
    } catch (err) {
      toast({ variant: 'error', title: 'Statement unavailable', body: err?.detail || err?.message || 'Could not load investment transactions.' });
    } finally {
      setTxnLoading(false);
    }
  }

  async function handleSaveAutoRenewal() {
    if (!autoRenewTarget) return;
    const invId = autoRenewTarget.investmentId || autoRenewTarget.id;
    setAutoRenewBusy(true);
    try {
      await investmentService.updateAutoRenewal(invId, {
        autoRenewal: autoRenewEnabled,
        maturityInstruction: maturityInstruction.trim() || (autoRenewEnabled ? 'RENEW_PRINCIPAL_AND_INTEREST' : 'CREDIT_MATURITY_TO_ACCOUNT'),
      });
      toast({ title: 'Auto-renewal updated', body: `Maturity instructions saved for ${invId}.` });
      setAutoRenewTarget(null);
      setRefresh((r) => r + 1);
    } catch (err) {
      toast({ variant: 'error', title: 'Update failed', body: err?.detail || err?.message || 'Could not update auto-renewal.' });
    } finally {
      setAutoRenewBusy(false);
    }
  }

  async function handleSaveSipModify(e) {
    e.preventDefault();
    if (!sipModifyTarget) return;
    const invId = sipModifyTarget.investmentId || sipModifyTarget.id;
    setSipModifyBusy(true);
    try {
      await investmentService.modifySip(invId, {
        monthlyAmount: Number(sipModifyAmount),
        debitDay: Number(sipModifyDay),
        fundCategory: sipModifyCategory,
      });
      toast({ title: 'SIP modified', body: `Updated SIP ${invId} parameters.` });
      setSipModifyTarget(null);
      setRefresh((r) => r + 1);
    } catch (err) {
      toast({ variant: 'error', title: 'Modification failed', body: err?.detail || err?.message || 'Could not modify SIP.' });
    } finally {
      setSipModifyBusy(false);
    }
  }

  async function handleSubmitWithdrawal(e) {
    e.preventDefault();
    if (!withdrawTarget) return;
    const invId = withdrawTarget.investmentId || withdrawTarget.id;
    setWithdrawError('');
    setWithdrawBusy(true);
    try {
      await investmentService.requestWithdrawal(invId, {
        requestType: withdrawType,
        ...(withdrawType === 'PARTIAL_WITHDRAWAL' && withdrawAmount ? { requestedAmount: Number(withdrawAmount) } : {}),
        payoutAccountId: withdrawAccountId || undefined,
        reason: withdrawReason.trim() || 'Customer requested via NetBanking',
      });
      toast({ title: 'Withdrawal processed', body: `Request (${statusLabel(withdrawType)}) submitted for ${invId}.` });
      setWithdrawTarget(null);
      setRefresh((r) => r + 1);
    } catch (err) {
      setWithdrawError(err?.detail || err?.message || 'Unable to process withdrawal request.');
    } finally {
      setWithdrawBusy(false);
    }
  }

  function openWithdrawModal(holding, defaultType = 'PREMATURE_CLOSURE') {
    setWithdrawError('');
    setWithdrawType(defaultType);
    setWithdrawAmount('');
    setWithdrawAccountId(holding.fundingAccountId || accounts[0]?.accountId || accounts[0]?.id || '');
    setWithdrawReason('Customer requested via NetBanking');
    setWithdrawTarget(holding);
  }

  if (loading) return <PageLoading />;

  const commonDocActions = (h) => (
    <>
      <Button size="xs" variant="ghost" onClick={() => openCertificate(h)}>Certificate</Button>
      <Button size="xs" variant="ghost" onClick={() => openTransactions(h)}>Txns</Button>
    </>
  );

  const columnsFor = (kind) => {
    const base = [
      { key: 'product', label: 'Product', render: (h) => <span className="font-medium text-ink-900">{h.productName || (h.productCode ? titleizeSlug(h.productCode) : null) || KIND_META[kind].label}</span> },
    ];
    if (kind === 'FD') {
      return [
        ...base,
        { key: 'principal', label: 'Principal', align: 'right', render: (h) => <span className="tnum">{formatINR(h.principalAmount)}</span> },
        { key: 'rate', label: 'Rate', align: 'right', render: (h) => <span className="tnum">{h.interestRate != null ? `${Number(h.interestRate).toFixed(2)}% p.a.` : '—'}</span> },
        { key: 'start', label: 'Start date', render: (h) => formatDate(h.startDate || h.bookingDate) },
        { key: 'mat', label: 'Maturity date', render: (h) => formatDate(h.maturityDate) },
        { key: 'matVal', label: 'Maturity value', align: 'right', render: (h) => <span className="tnum font-semibold">{formatINR(h.maturityValue ?? h.maturityAmount)}</span> },
        { key: 'status', label: 'Status', render: (h) => <StatusChip status={h.status} /> },
        { key: 'actions', label: 'Actions', render: (h) => (
          <div className="flex flex-wrap gap-1.5">
            {commonDocActions(h)}
            {h.status === 'ACTIVE' && (
              <>
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    setAutoRenewEnabled(Boolean(h.autoRenewal));
                    setMaturityInstruction(h.maturityInstruction || (h.autoRenewal ? 'RENEW_PRINCIPAL_AND_INTEREST' : 'CREDIT_MATURITY_TO_ACCOUNT'));
                    setAutoRenewTarget(h);
                  }}
                >
                  Auto-Renew
                </Button>
                <Button size="xs" variant="secondary" onClick={() => openWithdrawModal(h, 'PREMATURE_CLOSURE')}>Withdraw</Button>
              </>
            )}
          </div>
        ) },
      ];
    }
    if (kind === 'RD') {
      return [
        ...base,
        { key: 'monthly', label: 'Monthly', align: 'right', render: (h) => <span className="tnum">{formatINR(monthlyOf(h))}</span> },
        { key: 'rate', label: 'Rate', align: 'right', render: (h) => <span className="tnum">{h.interestRate != null ? `${Number(h.interestRate).toFixed(2)}% p.a.` : '—'}</span> },
        { key: 'start', label: 'Start date', render: (h) => formatDate(h.startDate || h.bookingDate) },
        { key: 'mat', label: 'Maturity date', render: (h) => formatDate(h.maturityDate) },
        { key: 'matVal', label: 'Maturity value', align: 'right', render: (h) => <span className="tnum font-semibold">{formatINR(h.maturityValue ?? h.maturityAmount)}</span> },
        { key: 'status', label: 'Status', render: (h) => <StatusChip status={h.status} /> },
        { key: 'actions', label: 'Actions', render: (h) => (
          <div className="flex flex-wrap gap-1.5">
            {commonDocActions(h)}
            <Button size="xs" variant="secondary" onClick={() => openSchedules(h)}>Schedule</Button>
            {h.status === 'ACTIVE' && (
              <Button size="xs" variant="secondary" onClick={() => openWithdrawModal(h, 'PREMATURE_CLOSURE')}>Withdraw</Button>
            )}
          </div>
        ) },
      ];
    }
    if (kind === 'SSY') {
      return [
        ...base,
        { key: 'child', label: 'Child Name', render: (h) => h.ssyGirlChildName || h.girlChildName || h.name || '—' },
        { key: 'principal', label: 'Deposited', align: 'right', render: (h) => <span className="tnum">{formatINR(h.totalInvested || h.principalAmount || h.depositAmount || h.annualDeposit)}</span> },
        { key: 'rate', label: 'Rate', align: 'right', render: (h) => <span className="tnum">{h.interestRate != null ? `${Number(h.interestRate).toFixed(2)}% p.a.` : '—'}</span> },
        { key: 'start', label: 'Start date', render: (h) => formatDate(h.startDate || h.bookingDate) },
        { key: 'mat', label: 'Maturity date', render: (h) => formatDate(h.maturityDate) },
        { key: 'status', label: 'Status', render: (h) => <StatusChip status={h.status} /> },
        { key: 'actions', label: 'Actions', render: (h) => (
          <div className="flex flex-wrap gap-1.5">
            {commonDocActions(h)}
            {h.status === 'ACTIVE' && (
              <>
                <Button size="xs" variant="secondary" onClick={() => {
                  setContributeError('');
                  setContributeSource('INTERNAL_ACCOUNT');
                  setContributeAccountId(accounts[0]?.accountId || accounts[0]?.id || '');
                  setContributeAmount(String(h.annualDeposit || 5000));
                  setContributeTarget(h);
                }}>Contribute</Button>
                <Button size="xs" variant="secondary" onClick={() => openWithdrawModal(h, 'PARTIAL_WITHDRAWAL')}>Withdraw</Button>
              </>
            )}
          </div>
        ) },
      ];
    }
    // SIP
    return [
      ...base,
      { key: 'monthly', label: 'Monthly', align: 'right', render: (h) => <span className="tnum">{formatINR(monthlyOf(h))}</span> },
      { key: 'invested', label: 'Invested so far', align: 'right', render: (h) => <span className="tnum">{formatINR(h.totalInvested ?? h.investedToDate ?? h.principal ?? monthlyOf(h))}</span> },
      { key: 'start', label: 'Start date', render: (h) => formatDate(h.startDate || h.bookingDate) },
      { key: 'status', label: 'Status', render: (h) => <StatusChip status={h.status} /> },
      { key: 'actions', label: 'Manage', render: (h) => (
        <div className="flex flex-wrap gap-1.5">
          {commonDocActions(h)}
          <Button size="xs" variant="secondary" onClick={() => openSchedules(h)}>Schedule</Button>
          {(h.status === 'ACTIVE' || h.status === 'PAUSED') && (
            <Button
              size="xs"
              variant="secondary"
              onClick={() => {
                setSipModifyAmount(String(monthlyOf(h) || 5000));
                setSipModifyDay(String(h.sipDebitDay || 5));
                setSipModifyCategory(h.sipFundCategory || 'LARGE_CAP_EQUITY');
                setSipModifyTarget(h);
              }}
            >
              Modify
            </Button>
          )}
          {h.status === 'ACTIVE' && <Button size="xs" variant="secondary" onClick={() => handleSipAction(h.investmentId || h.id, 'pause')}>Pause</Button>}
          {h.status === 'PAUSED' && <Button size="xs" variant="secondary" onClick={() => handleSipAction(h.investmentId || h.id, 'resume')}>Resume</Button>}
          {(h.status === 'ACTIVE' || h.status === 'PAUSED') && <Button size="xs" variant="ghost" onClick={() => handleSipAction(h.investmentId || h.id, 'cancel')}>Cancel</Button>}
        </div>
      ) },
    ];
  };

  return (
    <div className="space-y-8">
      <SectionHeader titleAs="h1"
        eyebrow="Investments"
        title="My investments"
        description="Your deposits and investments in one place. Deposit values are as per the booking; SIP values are market-linked and can move up or down."
      />
      <FormError message={error} />

      {holdings.length === 0 ? (
        <EmptyState
          icon={PiggyBank}
          title="No investments yet"
          body="Book a fixed deposit, start a recurring deposit or SIP, or open an SSY account using the booking panel below — it takes a minute."
        />
      ) : (
        KIND_ORDER.filter((k) => grouped[k].length > 0).map((kind) => {
          const Meta = KIND_META[kind];
          return (
            <section key={kind} className="space-y-3">
              <h3 className="flex items-center gap-2 text-base font-semibold text-midnight-950">
                <Meta.icon className="h-5 w-5 text-midnight-700" aria-hidden /> {Meta.label}
                <span className="text-sm font-normal text-ink-500">({grouped[kind].length})</span>
              </h3>
              <Table columns={columnsFor(kind)} rows={grouped[kind]} rowKey={(h) => h.investmentId || h.id} />
              {kind === 'SIP' && (
                <p className="flex items-start gap-2 text-[13px] leading-relaxed text-ink-500">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-midnight-600" aria-hidden />
                  Market-linked — returns are not guaranteed. Illustrative projections are hypothetical and depend on market performance.
                </p>
              )}
              {kind === 'SSY' && (
                <p className="flex items-start gap-2 text-[13px] leading-relaxed text-ink-500">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-midnight-600" aria-hidden />
                  Sukanya Samriddhi Yojana (SSY) is a Government of India scheme with quarterly-notified rates (15-year deposit, 21-year maturity).
                </p>
              )}
            </section>
          );
        })
      )}

      <section className="space-y-4">
        <h3 className="font-sans text-xl font-semibold text-midnight-950">Book or start a new investment</h3>
        <Card className="p-5">
          <Tabs
            tabs={[
              { id: 'FD', label: 'Fixed Deposit' },
              { id: 'RD', label: 'Recurring Deposit' },
              { id: 'SIP', label: 'SIP' },
              { id: 'SSY', label: 'SSY' },
            ]}
            active={tab}
            onChange={setTab}
          />
          <div className="pt-5">
            {accounts.length === 0 && (
              <p className="mb-4 rounded-lg border border-warning-600/30 bg-warning-50 px-3 py-2.5 text-sm text-ink-700">
                You need an active FinEdge account to fund an investment. Your accounts will appear here once opened.
              </p>
            )}
            {tab === 'FD' && <FdForm customerId={customerId} accounts={accounts} profile={profile} onBooked={() => setRefresh((r) => r + 1)} />}
            {tab === 'RD' && <RdForm customerId={customerId} accounts={accounts} onBooked={() => setRefresh((r) => r + 1)} />}
            {tab === 'SIP' && <SipForm customerId={customerId} accounts={accounts} onBooked={() => setRefresh((r) => r + 1)} />}
            {tab === 'SSY' && <SsyForm customerId={customerId} accounts={accounts} profile={profile} onBooked={() => setRefresh((r) => r + 1)} />}
          </div>
        </Card>
      </section>

      <Modal
        open={Boolean(contributeTarget)}
        onClose={() => { if (!contributeBusy) setContributeTarget(null); }}
        title="Investment Contribution"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={contributeBusy} onClick={() => setContributeTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={contributeBusy}
              onClick={async () => {
                const amt = Number(contributeAmount);
                if (!Number.isFinite(amt) || amt < 1) {
                  setContributeError('Enter a valid contribution amount of at least ₹1.');
                  return;
                }
                const invId = contributeTarget.investmentId || contributeTarget.id;
                setContributeError('');
                setContributeBusy(true);
                try {
                  if (contributeSource === 'INTERNAL_ACCOUNT') {
                    await investmentService.depositSsy(invId, {
                      fundingAccountId: contributeAccountId,
                      amount: amt,
                    });
                    toast({ variant: 'success', title: 'Contribution processed', description: 'Internal FinBank contribution completed.' });
                  } else {
                    const verified = await executeRazorpayCheckoutFlow({
                      purpose: 'INVESTMENT_PAYMENT',
                      businessReference: invId,
                      amount: amt,
                      currency: 'INR',
                      description: `Investment Contribution (${invId})`,
                    });
                    toast({ variant: 'success', title: 'Payment verified', description: `Razorpay payment ${verified.paymentId} verified.` });
                  }
                  setContributeTarget(null);
                  setRefresh((r) => r + 1);
                } catch (err) {
                  setContributeError(err.message || 'Contribution failed.');
                } finally {
                  setContributeBusy(false);
                }
              }}
            >
              {contributeBusy ? 'Processing...' : contributeSource === 'RAZORPAY' ? 'Pay via Razorpay' : 'Pay from FinBank Account'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Payment Source" required>
            <Select value={contributeSource} onChange={(e) => setContributeSource(e.target.value)} disabled={contributeBusy}>
              <option value="INTERNAL_ACCOUNT">Existing FinBank Account (Internal)</option>
              <option value="RAZORPAY">External Payment via Razorpay (UPI / Card / Net Banking)</option>
            </Select>
          </Field>
          {contributeSource === 'INTERNAL_ACCOUNT' && (
            <Field label="Funding Account" required>
              <Select value={contributeAccountId} onChange={(e) => setContributeAccountId(e.target.value)} disabled={contributeBusy}>
                <AccountOptions accounts={accounts} />
              </Select>
            </Field>
          )}
          <Field label="Amount (INR)" required>
            <Input
              type="number"
              min="1"
              step="0.01"
              value={contributeAmount}
              onChange={(e) => setContributeAmount(e.target.value)}
              disabled={contributeBusy}
            />
          </Field>
          {contributeError && <FormError message={contributeError} />}
        </div>
      </Modal>

      {/* Investment Certificate Modal */}
      <Modal
        open={Boolean(certData)}
        onClose={() => setCertData(null)}
        title={`Deposit / Investment Certificate${certData?.certificateNumber ? ` · ${certData.certificateNumber}` : ''}`}
        wide
      >
        {certLoading ? (
          <p className="py-6 text-center text-sm text-ink-500">Loading certificate...</p>
        ) : certData ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-midnight-200 bg-midnight-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-midnight-700">
                    {certData.productType} · {certData.productCode ? titleizeSlug(certData.productCode) : ''}
                  </p>
                  <p className="tnum mt-0.5 text-sm font-semibold text-midnight-950">
                    Certificate #{certData.certificateNumber || certData.investmentId}
                  </p>
                </div>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  {certData.returnsGuaranteed ? 'Guaranteed Return' : 'Market-Linked'}
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 text-xs">
                <div>
                  <dt className="text-ink-500">Principal / Monthly</dt>
                  <dd className="tnum font-semibold text-ink-900">{formatINR(certData.principalOrMonthly)}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Total Invested</dt>
                  <dd className="tnum font-semibold text-ink-900">{formatINR(certData.totalInvested)}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Interest Rate</dt>
                  <dd className="tnum font-semibold text-ink-900">
                    {certData.lockedInterestRate != null ? `${Number(certData.lockedInterestRate).toFixed(2)}% p.a.` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-500">Start Date</dt>
                  <dd className="font-semibold text-ink-900">{formatDate(certData.startDate)}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Maturity Date</dt>
                  <dd className="font-semibold text-ink-900">{formatDate(certData.maturityDate)}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Projected Maturity Value</dt>
                  <dd className="tnum font-semibold text-ink-900">{formatINR(certData.maturityValue)}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Funding Account</dt>
                  <dd className="font-semibold text-ink-900">{certData.fundingAccountMasked || '—'}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Issued At</dt>
                  <dd className="font-semibold text-ink-900">{formatDateTime(certData.issuedAt)}</dd>
                </div>
              </dl>
            </div>
            {certData.disclaimer && (
              <p className="text-xs leading-relaxed text-ink-500">{certData.disclaimer}</p>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Installment Schedule Modal (RD / SIP) */}
      <Modal
        open={Boolean(scheduleTarget)}
        onClose={() => setScheduleTarget(null)}
        title={`Installment Schedule · ${scheduleTarget?.investmentId || scheduleTarget?.id || ''}`}
        wide
      >
        {scheduleLoading ? (
          <p className="py-6 text-center text-sm text-ink-500">Loading installment schedule...</p>
        ) : scheduleRows.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-500">No installment schedules found for this investment.</p>
        ) : (
          <div className="max-h-[420px] overflow-y-auto">
            <Table
              columns={[
                { key: 'num', label: '#', render: (r) => r.installmentNumber },
                { key: 'due', label: 'Due Date', render: (r) => formatDate(r.dueDate) },
                { key: 'amt', label: 'Amount', align: 'right', render: (r) => <span className="tnum">{formatINR(r.amount)}</span> },
                { key: 'paid', label: 'Paid', align: 'right', render: (r) => <span className="tnum">{r.paidAmount != null ? formatINR(r.paidAmount) : '—'}</span> },
                { key: 'status', label: 'Status', render: (r) => <StatusChip status={r.status} /> },
              ]}
              rows={scheduleRows}
              rowKey={(r) => r.scheduleId || r.installmentNumber}
            />
          </div>
        )}
      </Modal>

      {/* Investment Transactions Modal */}
      <Modal
        open={Boolean(txnTarget)}
        onClose={() => setTxnTarget(null)}
        title={`Transaction Statement · ${txnTarget?.investmentId || txnTarget?.id || ''}`}
        wide
      >
        {txnLoading ? (
          <p className="py-6 text-center text-sm text-ink-500">Loading transactions...</p>
        ) : txnRows.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-500">No transactions recorded yet.</p>
        ) : (
          <div className="max-h-[420px] overflow-y-auto">
            <Table
              columns={[
                { key: 'date', label: 'Date', render: (r) => formatDateTime(r.completedAt || r.createdAt) },
                { key: 'type', label: 'Type', render: (r) => statusLabel(r.transactionType) },
                { key: 'dir', label: 'Direction', render: (r) => statusLabel(r.direction) },
                { key: 'amt', label: 'Amount', align: 'right', render: (r) => <span className="tnum">{formatINR(r.amount)}</span> },
                { key: 'status', label: 'Status', render: (r) => <StatusChip status={r.status} /> },
                { key: 'remarks', label: 'Remarks', render: (r) => r.remarks || '—' },
              ]}
              rows={txnRows}
              rowKey={(r) => r.transactionId}
            />
          </div>
        )}
      </Modal>

      {/* FD Auto-Renewal Modal */}
      <Modal
        open={Boolean(autoRenewTarget)}
        onClose={() => { if (!autoRenewBusy) setAutoRenewTarget(null); }}
        title={`FD Auto-Renewal · ${autoRenewTarget?.investmentId || autoRenewTarget?.id || ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={autoRenewBusy} onClick={() => setAutoRenewTarget(null)}>Cancel</Button>
            <Button variant="primary" loading={autoRenewBusy} onClick={handleSaveAutoRenewal}>Save Preference</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <label className="flex items-center gap-2.5 text-sm font-medium text-ink-800 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRenewEnabled}
              onChange={(e) => {
                const checked = e.target.checked;
                setAutoRenewEnabled(checked);
                setMaturityInstruction(checked ? 'RENEW_PRINCIPAL_AND_INTEREST' : 'CREDIT_MATURITY_TO_ACCOUNT');
              }}
              className="h-4 w-4 accent-bank-primary"
            />
            Enable automatic renewal on maturity
          </label>
          <Field label="Maturity Instruction">
            <Select value={maturityInstruction} onChange={(e) => setMaturityInstruction(e.target.value)}>
              <option value="CREDIT_MATURITY_TO_ACCOUNT">Credit principal &amp; interest to funding account</option>
              <option value="RENEW_PRINCIPAL_AND_INTEREST">Renew principal &amp; interest for same tenure</option>
              <option value="RENEW_PRINCIPAL_ONLY">Renew principal only, credit interest</option>
            </Select>
          </Field>
        </div>
      </Modal>

      {/* Modify SIP Modal */}
      <Modal
        open={Boolean(sipModifyTarget)}
        onClose={() => { if (!sipModifyBusy) setSipModifyTarget(null); }}
        title={`Modify SIP · ${sipModifyTarget?.investmentId || sipModifyTarget?.id || ''}`}
      >
        <form onSubmit={handleSaveSipModify} className="space-y-4">
          <Field label="Monthly Amount (₹)" required>
            <Input
              type="number"
              min="500"
              step="100"
              value={sipModifyAmount}
              onChange={(e) => setSipModifyAmount(e.target.value)}
              required
            />
          </Field>
          <Field label="Monthly Debit Day (1–28)" required>
            <Input
              type="number"
              min="1"
              max="28"
              value={sipModifyDay}
              onChange={(e) => setSipModifyDay(e.target.value)}
              required
            />
          </Field>
          <Field label="Fund Category" required>
            <Select value={sipModifyCategory} onChange={(e) => setSipModifyCategory(e.target.value)}>
              {SIP_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={sipModifyBusy} onClick={() => setSipModifyTarget(null)}>Cancel</Button>
            <Button type="submit" loading={sipModifyBusy}>Save Changes</Button>
          </div>
        </form>
      </Modal>

      {/* Withdrawal / Premature Closure Modal */}
      <Modal
        open={Boolean(withdrawTarget)}
        onClose={() => { if (!withdrawBusy) setWithdrawTarget(null); }}
        title={`Withdrawal / Closure · ${withdrawTarget?.investmentId || withdrawTarget?.id || ''}`}
      >
        <form onSubmit={handleSubmitWithdrawal} className="space-y-4">
          <FormError message={withdrawError} />
          <Field label="Request Type" required>
            <Select value={withdrawType} onChange={(e) => setWithdrawType(e.target.value)} disabled={withdrawBusy}>
              <option value="PREMATURE_CLOSURE">Premature Closure</option>
              <option value="PARTIAL_WITHDRAWAL">Partial Withdrawal</option>
              <option value="MATURITY_PAYOUT">Maturity Payout</option>
            </Select>
          </Field>
          {withdrawType === 'PARTIAL_WITHDRAWAL' && (
            <Field label="Withdrawal Amount (₹)" required>
              <Input
                type="number"
                min="1"
                step="1"
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                required
                disabled={withdrawBusy}
              />
            </Field>
          )}
          <Field label="Payout Account" required>
            <Select value={withdrawAccountId} onChange={(e) => setWithdrawAccountId(e.target.value)} disabled={withdrawBusy}>
              <option value="">Select payout account</option>
              <AccountOptions accounts={accounts} />
            </Select>
          </Field>
          <Field label="Reason">
            <Input
              type="text"
              value={withdrawReason}
              onChange={(e) => setWithdrawReason(e.target.value)}
              disabled={withdrawBusy}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={withdrawBusy} onClick={() => setWithdrawTarget(null)}>Cancel</Button>
            <Button type="submit" variant="danger" loading={withdrawBusy}>Submit Request</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
