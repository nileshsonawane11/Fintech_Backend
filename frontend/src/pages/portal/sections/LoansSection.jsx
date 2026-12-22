import { useLoanCatalogue } from '../../../lib/useLoanCatalogue.js';
import { traceForm, traceData } from '../../../lib/trace.js';
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BadgeCheck,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Landmark,
  Receipt,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Field,
  FormError,
  Input,
  Modal,
  PageLoading,
  SectionHeader,
  Select,
  StatusChip,
  Stepper,
  Table,
  Textarea,
  useToast,
} from '../../../components/ui.jsx';
import { formatDate, formatDateTime, formatINR, formatINRWhole, maskAccount, statusLabel, titleizeSlug } from '../../../lib/format.js';
import { LOANS, getLoanBySlug } from '../../../data/products.js';
import { calculateEMI } from '../../../lib/finance.js';
import { loanService } from '../../../services/loanService.js';
import { executeRazorpayCheckoutFlow } from '../../../services/paymentService.js';
import { accountService } from '../../../services/accountService.js';
import { useAuth, usePanelReads } from '../../../context/AuthContext.jsx';

const EMPLOYMENT_TYPES = [
  'Salaried',
  'Self-employed professional',
  'Self-employed business',
  'Retired',
  'Other',
];

function feeLine(product) {
  const fee = product?.processingFee;
  if (!fee) return null;
  const parts = [`${fee.pct}% of the sanctioned amount`];
  if (fee.min != null) parts.push(`minimum ${fee.min === 0 ? 'Nil' : formatINRWhole(fee.min)}`);
  if (fee.max != null) parts.push(`maximum ${formatINRWhole(fee.max)}`);
  return `Processing fee: ${parts.join(', ')}${fee.note ? ` · ${fee.note}` : ''}. Rates are illustrative for this demonstration platform.`;
}

function accountLabel(account) {
  const type = account.type ? account.type.charAt(0) + account.type.slice(1).toLowerCase() : 'Account';
  return `${type} · ${maskAccount(account.accountNumber)} · ${formatINR(account.balance)}`;
}

function canAcceptLoanOffer(app) {
  const s = String(app?.status || '').toUpperCase();
  return ['APPROVED', 'SANCTIONED', 'OFFER_GENERATED', 'OFFER_EXTENDED'].includes(s);
}

function canCancelLoanApp(app) {
  const s = String(app?.status || '').toUpperCase();
  return ['SUBMITTED', 'PENDING', 'UNDER_REVIEW', 'ON_HOLD', 'NEEDS_INFO', 'INFO_REQUIRED'].includes(s);
}

function needsInfoLoanApp(app) {
  const s = String(app?.status || '').toUpperCase();
  return s === 'NEEDS_INFO' || s === 'INFO_REQUIRED';
}

export default function LoansPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const customerId = user?.customerId;
  const { read } = usePanelReads(customerId, 'loans accounts');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [accounts, setAccounts] = useState([]);
  const [applications, setApplications] = useState([]);
  const [loans, setLoans] = useState([]);
  const [repayTarget, setRepayTarget] = useState(null);
  const [repayInstallmentId, setRepayInstallmentId] = useState('');
  const [repaySource, setRepaySource] = useState('INTERNAL_ACCOUNT');
  const [repayAccountId, setRepayAccountId] = useState('');
  const [repayAmount, setRepayAmount] = useState('');
  const [repayBusy, setRepayBusy] = useState(false);
  const [repayError, setRepayError] = useState('');

  // Accept Sanctioned Offer modal state
  const [offerModalApp, setOfferModalApp] = useState(null);
  const [offerDetails, setOfferDetails] = useState(null);
  const [offerLoading, setOfferLoading] = useState(false);
  const [offerDisbursementAcc, setOfferDisbursementAcc] = useState('');
  const [offerAcceptedTerms, setOfferAcceptedTerms] = useState(false);
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerError, setOfferError] = useState('');

  // Additional Info & Cancel state
  const [infoModalApp, setInfoModalApp] = useState(null);
  const [infoText, setInfoText] = useState('');
  const [infoBusy, setInfoBusy] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);

  // Schedule cache by loanAccountId
  const [schedulesByLoan, setSchedulesByLoan] = useState({});
  const [scheduleLoadingId, setScheduleLoadingId] = useState(null);

  // Form default product is Home Loan (catalogue lead)
  const [searchParams] = useSearchParams();
  const applyParam = searchParams.get('apply') || searchParams.get('product');
  const [productSlug, setProductSlug] = useState(() => applyParam || 'home-loan');

  useEffect(() => {
    if (applyParam) {
      setProductSlug(applyParam);
      const el = document.getElementById('loan-apply-heading');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  }, [applyParam]);
  const [amount, setAmount] = useState('2500000');
  const [tenure, setTenure] = useState('120');
  const [purpose, setPurpose] = useState('Residential apartment purchase');
  const [monthlyIncome, setMonthlyIncome] = useState('95000');
  const [employmentType, setEmploymentType] = useState(EMPLOYMENT_TYPES[0]);
  const [employerName, setEmployerName] = useState('Tata Consultancy Services');
  const [existingEmis, setExistingEmis] = useState('0');
  const [accountId, setAccountId] = useState('');

  // Mandatory consents
  const [cicConsent, setCicConsent] = useState(false);
  const [mitcConsent, setMitcConsent] = useState(false);
  const [taxResidentIndia, setTaxResidentIndia] = useState(true);
  const [notPep, setNotPep] = useState(true);

  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successApp, setSuccessApp] = useState(null);

  // ---- loan schedule expansion ----
  const [expandedLoanId, setExpandedLoanId] = useState(null);

  const catalogue = useLoanCatalogue();
  const product = useMemo(
    () => catalogue === 'ready' ? LOANS.find((l) => l.slug === productSlug) || LOANS[0] : null,
    [productSlug, catalogue],
  );

  // Keep purpose and employmentType valid whenever the selected loan product changes.
  useEffect(() => {
    if (!product) return;
    const validPurposes = product.features || [];
    if (validPurposes.length > 0 && !validPurposes.includes(purpose)) {
      setPurpose(validPurposes[0]);
    }
    const validEmployment = product.eligibility?.employment || [];
    if (validEmployment.length > 0 && !validEmployment.includes(employmentType)) {
      setEmploymentType(validEmployment[0]);
    }
    setFormError('');
    setFieldErrors({});
  }, [product, purpose, employmentType]);


  useEffect(() => {
    let live = true;
    if (!customerId) {
      setLoading(false);
      return undefined;
    }
    (async () => {
      traceData('PortalLoans');
      try {
        const toArr = (v) => (Array.isArray(v) ? v : v?.data || v?.content || []);
        const [accs, apps, myLoans] = await Promise.all([
          read('accounts', () => accountService.getAccounts().then(toArr)),
          read('loans:applications', () => loanService.listMyLoanApplications().then(toArr)),
          read('loans', () => loanService.listMyLoans().then(toArr)),
        ]);
        if (!live) return;
        setAccounts(accs);
        setApplications(apps);
        setLoans(myLoans);
        setAccountId((prev) => {
          if (prev && accs.some((a) => (a.accountId || a.id) === prev)) return prev;
          const active = accs.find((a) => a.status === 'ACTIVE') || accs[0];
          return active ? (active.accountId || active.id) : '';
        });
        setLoadError('');
      } catch (err) {
        if (live) setLoadError(err?.detail || err?.message || 'We could not load your loans. Please try again.');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [customerId, read]);

  async function openAcceptOfferModal(app) {
    const appId = app.loanApplicationId || app.id;
    setOfferModalApp(app);
    setOfferDetails(null);
    setOfferError('');
    setOfferAcceptedTerms(false);
    setOfferDisbursementAcc(app.disbursementAccountId || accounts[0]?.accountId || accounts[0]?.id || '');
    setOfferLoading(true);
    try {
      const details = await loanService.getSanctionedOffer(appId);
      setOfferDetails(details);
      if (details?.disbursementAccountId) {
        setOfferDisbursementAcc(details.disbursementAccountId);
      }
    } catch (err) {
      if (app.offerId || app.appliedOffer?.offerId) {
        setOfferDetails({
          offerId: app.offerId || app.appliedOffer?.offerId,
          loanApplicationId: appId,
          sanctionedAmount: app.appliedOffer?.approvedAmount ?? app.requestedAmount,
          interestRate: app.appliedOffer?.interestRate ?? app.effectiveInterestRate ?? app.baseInterestRate,
          tenureMonths: app.appliedOffer?.tenureMonths ?? app.tenureMonths,
          estimatedEmi: app.appliedOffer?.emi ?? app.indicativeEmi,
          status: app.status,
          disbursementAccountId: app.disbursementAccountId,
        });
      } else {
        setOfferError(err?.detail || err?.message || 'Could not load sanctioned offer details.');
      }
    } finally {
      setOfferLoading(false);
    }
  }

  async function handleAcceptOffer() {
    const offerId = offerDetails?.offerId || offerModalApp?.offerId || offerModalApp?.appliedOffer?.offerId;
    if (!offerId) {
      setOfferError('Sanctioned offer ID is missing.');
      return;
    }
    if (!offerAcceptedTerms) {
      setOfferError('Please accept the sanctioned loan terms & conditions to proceed.');
      return;
    }
    setOfferBusy(true);
    setOfferError('');
    try {
      await loanService.acceptOffer(offerId, {
        acceptedTermsVersion: 'v2026-10-01',
        disbursementAccountId: offerDisbursementAcc || undefined,
      });
      toast({
        title: 'Loan offer accepted',
        body: `Offer ${offerId} accepted. Your loan is being disbursed to your selected account.`,
      });
      setOfferModalApp(null);
      setOfferDetails(null);
    } catch (err) {
      setOfferError(err?.detail || err?.message || 'Could not accept the loan offer. Please try again.');
    } finally {
      setOfferBusy(false);
    }
  }

  async function handleCancelLoanApplication(app) {
    const appId = app.loanApplicationId || app.id;
    setCancellingId(appId);
    try {
      await loanService.cancelApplication(appId, 'Cancelled by customer from portal');
      toast({ title: 'Application cancelled', body: `Loan application ${appId} has been cancelled.` });
    } catch (err) {
      toast({ variant: 'error', title: 'Cancellation failed', body: err?.detail || err?.message || 'Could not cancel application.' });
    } finally {
      setCancellingId(null);
    }
  }

  async function handleSubmitAdditionalInfo(e) {
    e.preventDefault();
    if (!infoModalApp || !infoText.trim()) return;
    const appId = infoModalApp.loanApplicationId || infoModalApp.id;
    setInfoBusy(true);
    try {
      await loanService.submitAdditionalInfo(appId, { remarks: infoText.trim(), info: infoText.trim() });
      toast({ title: 'Information submitted', body: `Additional details sent for ${appId}.` });
      setInfoModalApp(null);
      setInfoText('');
    } catch (err) {
      toast({ variant: 'error', title: 'Submission failed', body: err?.detail || err?.message || 'Could not submit information.' });
    } finally {
      setInfoBusy(false);
    }
  }

  async function toggleLoanSchedule(loanId) {
    if (expandedLoanId === loanId) {
      setExpandedLoanId(null);
      return;
    }
    setExpandedLoanId(loanId);
    if (schedulesByLoan[loanId]) return;
    setScheduleLoadingId(loanId);
    try {
      const res = await loanService.getRepaymentSchedule(loanId);
      const rows = Array.isArray(res) ? res : res?.installments || res?.schedule || res?.data || [];
      setSchedulesByLoan((prev) => ({ ...prev, [loanId]: rows }));
    } catch {
      setSchedulesByLoan((prev) => ({ ...prev, [loanId]: [] }));
    } finally {
      setScheduleLoadingId(null);
    }
  }

  // When the product changes, keep the tenure inside its allowed range.
  useEffect(() => {
    if (!product) return;
    setTenure((prev) => {
      const n = Number(prev);
      if (!prev || Number.isNaN(n)) return String(Math.min(120, product.tenureMaxMonths));
      const clamped = Math.max(product.tenureMinMonths, Math.min(product.tenureMaxMonths, Math.round(n)));
      return String(clamped);
    });
    setFieldErrors((prev) => ({ ...prev, amount: undefined, tenure: undefined, monthlyIncome: undefined }));
  }, [product]);

  const emiPreview = useMemo(() => {
    if (!product) return null;
    const principal = Number(amount);
    const months = Number(tenure);
    if (!Number.isFinite(principal) || principal <= 0) return null;
    if (!Number.isInteger(months) || months <= 0) return null;
    try {
      return calculateEMI(principal, product.rateMin, months);
    } catch {
      return null;
    }
  }, [product, amount, tenure]);

  function validate() {
    const errors = {};
    const amt = Number(amount);
    const months = Number(tenure);
    const income = Number(monthlyIncome);

    if (!product) errors.product = 'Choose a loan product.';
    if (!amount || Number.isNaN(amt) || amt <= 0) {
      errors.amount = 'Enter the amount you want to borrow.';
    } else if (product && amt > product.maxAmount) {
      errors.amount = `This product supports up to ${formatINR(product.maxAmount)}.`;
    }

    if (!tenure || Number.isNaN(months) || !Number.isInteger(months)) {
      errors.tenure = 'Enter the tenure in whole months.';
    } else if (product && (months < product.tenureMinMonths || months > product.tenureMaxMonths)) {
      errors.tenure = `Tenure for this product is ${product.tenureMinMonths}–${product.tenureMaxMonths} months.`;
    }

    if (!purpose.trim()) errors.purpose = 'Tell us what the loan is for.';

    if (!monthlyIncome || Number.isNaN(income) || income <= 0) {
      errors.monthlyIncome = 'Enter your monthly income.';
    } else if (product?.eligibility?.minMonthlyIncome && income < product.eligibility.minMonthlyIncome) {
      errors.monthlyIncome = `Minimum monthly income for ${product.name} is ${formatINR(product.eligibility.minMonthlyIncome)}.`;
    }

    if (!employmentType) errors.employmentType = 'Choose your employment type.';
    if (!employerName.trim()) errors.employerName = 'Enter employer or business name.';
    if (!accountId) errors.accountId = 'Choose the account to credit on disbursement.';

    if (!cicConsent) {
      errors.cicConsent = 'Credit bureau authorization is required to apply.';
    }
    if (!mitcConsent) {
      errors.mitcConsent = 'You must agree to the Most Important Terms & Conditions (MITC).';
    }
    if (!taxResidentIndia) {
      errors.taxResidentIndia = 'Confirmation of Indian tax residency is required.';
    }
    if (!notPep) {
      errors.notPep = 'Confirmation of non-PEP status is required.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    if (!validate() || !product || !customerId) return;
    traceForm('LoanApplication', {
      productSlug: product.slug,
      productName: product.name,
      amount: Number(amount),
      tenureMonths: Number(tenure),
      purpose: purpose.trim(),
      accountId,
      monthlyIncome: Number(monthlyIncome),
      employmentType,
      employerName: employerName.trim(),
    });
    setSubmitting(true);
    try {
      const app = await loanService.applyForLoan({
        productCode: product.productCode || product.slug,
        requestedAmount: Number(amount),
        tenureMonths: Number(tenure),
        purpose: purpose.trim(),
        monthlyIncome: Number(monthlyIncome),
        employmentType,
        employerName: employerName.trim(),
        creditBureauConsent: cicConsent,
        accountId,
      });
      const appId = app.loanApplicationId || app.id;
      setSuccessApp({
        ...app,
        id: appId,
        productName: product.name,
        amount: app.requestedAmount ?? Number(amount),
        tenureMonths: app.tenureMonths ?? Number(tenure),
        emi: app.indicativeEmi,
      });
      setApplications((prev) => [app, ...prev.filter((a) => (a.loanApplicationId || a.id) !== appId)]);
      toast({
        tone: 'success',
        title: 'Loan application submitted',
        body: `Reference ${appId}. You can track it below while our team reviews it.`,
      });
    } catch (err) {
      setFormError(err?.detail || err?.message || 'Loan request could not be processed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function scrollToTracker() {
    document.getElementById('loan-applications')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (loading) return <PageLoading />;

  return (
    <div className="space-y-10">
      <SectionHeader titleAs="h1"
        eyebrow="Borrow"
        title="Loans"
        description="View your active loans and EMI schedules, track your applications, or apply for a new FinEdge loan."
        action={(
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => document.getElementById('loan-apply-heading')?.scrollIntoView({ behavior: 'smooth' })}
          >
            Apply for a loan
          </Button>
        )}
      />

      {loadError && <FormError message={loadError} />}

      {/* ---------------- (c) My Loans ---------------- */}
      <section aria-labelledby="my-loans-heading">
        <h3 id="my-loans-heading" className="mb-4 font-sans text-xl font-semibold text-midnight-950">
          My loans
        </h3>
        {loans.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="No active loans"
            body="Once an application is approved and disbursed, the loan and its full EMI schedule will appear here."
          />
        ) : (
          <div className="space-y-4">
            {loans.map((loan) => {
              const loanId = loan.loanAccountId || loan.id;
              const expanded = expandedLoanId === loanId;
              const rawSchedule = schedulesByLoan[loanId] || loan.schedule || [];
              const scheduleRows = rawSchedule.map((row, idx) => {
                const emiVal = Number(row.emiAmount ?? row.emi ?? row.totalAmount ?? 0);
                const paidVal = Number(row.paidAmount ?? 0);
                const penaltyVal = Number(row.penaltyAmount ?? row.chargesAmount ?? row.penalty ?? row.lateFee ?? 0);
                const remainingVal = row.remainingAmount != null
                  ? Number(row.remainingAmount)
                  : Math.max(0, emiVal + penaltyVal - paidVal);
                return {
                  installmentId: row.installmentId,
                  month: row.installmentNumber ?? row.month ?? idx + 1,
                  dueDateLabel: formatDate(row.dueDate),
                  emi: emiVal,
                  paid: row.paidAmount != null ? paidVal : null,
                  remaining: remainingVal,
                  penalty: penaltyVal,
                  status: row.status || 'PENDING',
                };
              });
              return (
                <Card key={loanId} className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-midnight-950">{titleizeSlug(loan.productCode) || 'Loan'}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-ink-500">
                        <span className="inline-flex items-center gap-1">
                          <BadgeCheck className="h-4 w-4 text-midnight-700" aria-hidden />
                          Disbursement ref: {loan.loanApplicationId || '—'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-4 w-4 text-midnight-700" aria-hidden />
                          Started {formatDate(loan.disbursementDate)}
                        </span>
                      </p>
                    </div>
                    <StatusChip status={loan.status} />
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-ink-500">Principal</dt>
                      <dd className="tnum mt-0.5 text-sm font-semibold text-ink-800">{formatINR(loan.principalAmount)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-500">Rate</dt>
                      <dd className="tnum mt-0.5 text-sm font-semibold text-ink-800">
                        {loan.interestRate != null ? `${Number(loan.interestRate).toFixed(2)}% p.a.` : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-500">Tenure</dt>
                      <dd className="tnum mt-0.5 text-sm font-semibold text-ink-800">
                        {loan.tenureMonths ? `${loan.tenureMonths} months` : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-500">Monthly EMI</dt>
                      <dd className="tnum mt-0.5 text-sm font-semibold text-ink-800">
                        {loan.emiAmount ? formatINR(loan.emiAmount) : '—'}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-4">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => toggleLoanSchedule(loanId)}
                      loading={scheduleLoadingId === loanId}
                      aria-expanded={expanded}
                    >
                      {expanded ? (
                        <>Hide EMI schedule <ChevronUp className="h-4 w-4" aria-hidden /></>
                      ) : (
                        <>View EMI schedule <ChevronDown className="h-4 w-4" aria-hidden /></>
                      )}
                    </Button>
                    {String(loan.status || 'ACTIVE').toUpperCase() === 'ACTIVE' && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setRepayError('');
                          setRepayInstallmentId('');
                          setRepaySource('INTERNAL_ACCOUNT');
                          setRepayAccountId(accounts[0]?.accountId || accounts[0]?.id || '');
                          setRepayAmount(String(loan.emiAmount || loan.emi || 1000));
                          setRepayTarget(loan);
                        }}
                      >
                        <Wallet className="h-4 w-4" aria-hidden /> Pay EMI
                      </Button>
                    )}
                  </div>

                  {expanded && (
                    <div className="mt-4">
                      {scheduleRows.length === 0 ? (
                        <p className="flex items-center gap-2 text-sm text-ink-500">
                          <Wallet className="h-4 w-4" aria-hidden /> No schedule is available for this loan yet.
                        </p>
                      ) : (
                        <div className="max-h-[440px] overflow-y-auto">
                          <Table
                            columns={[
                              { key: 'month', label: 'Month' },
                              { key: 'dueDate', label: 'Due date', render: (r) => r.dueDateLabel },
                              { key: 'emi', label: 'EMI', align: 'right', render: (r) => <span className="tnum">{formatINR(r.emi)}</span> },
                              { key: 'paid', label: 'Paid', align: 'right', render: (r) => <span className="tnum">{r.paid != null ? formatINR(r.paid) : '—'}</span> },
                              {
                                key: 'remaining',
                                label: 'Pending',
                                align: 'right',
                                render: (r) => {
                                  if (String(r.status).toUpperCase() === 'PAID' || r.remaining <= 0) {
                                    return <span className="text-ink-400">—</span>;
                                  }
                                  const isPartial = String(r.status).toUpperCase() === 'PARTIALLY_PAID';
                                  return (
                                    <span className={`tnum font-semibold ${isPartial ? 'text-warning-700' : 'text-ink-800'}`}>
                                      {formatINR(r.remaining)}
                                    </span>
                                  );
                                },
                              },
                              {
                                key: 'penalty',
                                label: 'Penalty',
                                align: 'right',
                                render: (r) => Number(r.penalty) > 0
                                  ? <span className="tnum font-semibold text-danger-600">{formatINR(r.penalty)}</span>
                                  : <span className="text-ink-400">—</span>,
                              },
                              { key: 'status', label: 'Settlement Status', render: (r) => <StatusChip status={r.status} /> },
                              {
                                key: 'pay',
                                label: '',
                                render: (r) => (String(r.status).toUpperCase() !== 'PAID' && r.remaining > 0 && String(loan.status || 'ACTIVE').toUpperCase() === 'ACTIVE') ? (
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="secondary"
                                    onClick={() => {
                                      setRepayError('');
                                      setRepayInstallmentId(r.installmentId || '');
                                      setRepaySource('INTERNAL_ACCOUNT');
                                      setRepayAccountId(accounts[0]?.accountId || accounts[0]?.id || '');
                                      setRepayAmount(String(r.remaining));
                                      setRepayTarget(loan);
                                    }}
                                  >
                                    Pay
                                  </Button>
                                ) : null,
                              },
                            ]}
                            rows={scheduleRows}
                            rowKey={(r) => r.month}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* ---------------- (b) My Applications tracker ---------------- */}
      <section id="loan-applications" aria-labelledby="loan-apps-heading" className="scroll-mt-24">
        <h3 id="loan-apps-heading" className="mb-4 font-sans text-xl font-semibold text-midnight-950">
          My applications
        </h3>
        {applications.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No loan applications yet"
            body="When you apply for a loan, its progress through document verification, review and decision will appear here."
          />
        ) : (
          <div className="space-y-4">
            {applications.map((app) => {
              const appId = app.loanApplicationId || app.id;
              const appProduct = getLoanBySlug(app.productSlug);
              const productName = app.productName || appProduct?.name || (app.productCode ? titleizeSlug(app.productCode) : 'Loan');
              const rate = app.effectiveInterestRate ?? app.baseInterestRate ?? appProduct?.rateMin;
              const isGold = app.productSlug === 'gold-loan' || app.productCode === 'GOLD_LOAN';
              const steps = (app.history || []).map((s) => ({
                label: statusLabel(s.newStatus || s.label),
                state: s.state || 'done',
                date: s.changedAt ? formatDate(s.changedAt) : '—',
              }));
              const isOfferReady = canAcceptLoanOffer(app);
              const isNeedsInfo = needsInfoLoanApp(app);
              const isCancellable = canCancelLoanApp(app);

              return (
                <Card key={appId} className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-midnight-950">{productName}</p>
                      <p className="mt-0.5 text-[13px] text-ink-500">
                        Reference {appId} · Applied {formatDate(app.submittedAt || app.appliedAt || app.createdAt)}
                      </p>
                    </div>
                    <StatusChip status={app.status} />
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-ink-500">Amount</dt>
                      <dd className="tnum mt-0.5 text-sm font-semibold text-ink-800">{formatINR(app.appliedOffer?.approvedAmount ?? app.requestedAmount)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-500">Tenure</dt>
                      <dd className="tnum mt-0.5 text-sm font-semibold text-ink-800">
                        {app.tenureMonths ? `${app.tenureMonths} months` : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-500">{isGold ? 'Repayment' : 'Indicative EMI'}</dt>
                      <dd className="tnum mt-0.5 text-sm font-semibold text-ink-800">
                        {isGold ? 'Bullet repayment at maturity' : ((app.appliedOffer?.emi ?? app.indicativeEmi) ? formatINR(app.appliedOffer?.emi ?? app.indicativeEmi) : '—')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-500">Rate</dt>
                      <dd className="tnum mt-0.5 text-sm font-semibold text-ink-800">
                        {rate != null ? `${Number(rate).toFixed(2)}% p.a.` : '—'}
                      </dd>
                    </div>
                  </dl>

                  {app.purpose && (
                    <p className="mt-3 flex items-start gap-2 text-[13px] leading-relaxed text-ink-600">
                      <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-midnight-700" aria-hidden />
                      <span>{app.purpose}</span>
                    </p>
                  )}

                  {(isOfferReady || isNeedsInfo || isCancellable) && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-4">
                      {isOfferReady && (
                        <Button type="button" size="sm" onClick={() => openAcceptOfferModal(app)}>
                          <CheckCircle2 className="h-4 w-4 mr-1" aria-hidden />
                          View &amp; Accept Loan Offer
                        </Button>
                      )}
                      {isNeedsInfo && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => { setInfoModalApp(app); setInfoText(''); }}
                        >
                          Submit Additional Info
                        </Button>
                      )}
                      {isCancellable && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleCancelLoanApplication(app)}
                          loading={cancellingId === appId}
                        >
                          Cancel Application
                        </Button>
                      )}
                    </div>
                  )}

                  {steps.length > 0 && (
                    <div className="mt-5 border-t border-ink-100 pt-5">
                      <Stepper steps={steps} />
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* ---------------- (a) Apply ---------------- */}
      {!product ? <p role="status">{catalogue === 'loading' ? 'Loading loan products...' : 'New loan applications are currently unavailable.'}</p> : (
      <section aria-labelledby="loan-apply-heading">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 id="loan-apply-heading" className="font-sans text-xl font-semibold text-midnight-950">
            Apply for a loan
          </h3>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-porcelain-50 px-3 py-1 text-xs font-medium text-ink-600">
            <ShieldCheck className="h-3.5 w-3.5 text-bank-primary" aria-hidden />
            KYC records applied automatically
          </span>
        </div>

        <Card className="p-5 sm:p-6">
          <form onSubmit={handleSubmit} noValidate className="space-y-6">
            {/* Step 1: Loan & Purpose */}
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-500">
                1. Loan &amp; Purpose
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Loan product" required error={fieldErrors.product}>
                  <Select
                    value={product.slug}
                    onChange={(e) => setProductSlug(e.target.value)}
                    error={fieldErrors.product}
                  >
                    {LOANS.map((l) => (
                      <option key={l.slug} value={l.slug}>
                        {l.name} ({l.rateMin.toFixed(2)}%–{l.rateMax.toFixed(2)}% p.a.)
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Purpose of the loan" required error={fieldErrors.purpose}>
                  <Select
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    error={fieldErrors.purpose}
                  >
                    {(product.features || []).map((p, idx) => (
                      <option key={idx} value={p}>
                        {p}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field
                  label="Amount (₹)"
                  required
                  error={fieldErrors.amount}
                  hint={product ? `Up to ${formatINR(product.maxAmount)}` : undefined}
                >
                  <Input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    placeholder="e.g. 2500000"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    error={fieldErrors.amount}
                  />
                </Field>

                <Field
                  label="Tenure (months)"
                  required
                  error={fieldErrors.tenure}
                  hint={product ? `${product.tenureMinMonths ?? product.minTenureMonths ?? 6}–${product.tenureMaxMonths ?? product.maxTenureMonths ?? 360} months` : undefined}
                >
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={product?.tenureMinMonths ?? product?.minTenureMonths ?? 6}
                    max={product?.tenureMaxMonths ?? product?.maxTenureMonths ?? 360}
                    placeholder="e.g. 120"
                    value={tenure}
                    onChange={(e) => setTenure(e.target.value)}
                    error={fieldErrors.tenure}
                  />
                </Field>
              </div>
            </div>

            {/* Step 2: Income & Disbursement */}
            <div className="border-t border-ink-100 pt-5">
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-500">
                2. Income &amp; Disbursement
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Employment type" required error={fieldErrors.employmentType}>
                  <Select
                    value={employmentType}
                    onChange={(e) => setEmploymentType(e.target.value)}
                    error={fieldErrors.employmentType}
                  >
                    {(product.eligibility?.employment || EMPLOYMENT_TYPES).map((p, idx) => (
                      <option key={idx} value={p}>
                        {p}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Employer / Business name" required error={fieldErrors.employerName}>
                  <Input
                    type="text"
                    placeholder="e.g. Tata Consultancy Services"
                    value={employerName}
                    onChange={(e) => setEmployerName(e.target.value)}
                    error={fieldErrors.employerName}
                  />
                </Field>

                <Field
                  label="Monthly income (₹)"
                  required
                  error={fieldErrors.monthlyIncome}
                  hint={product?.eligibility?.minMonthlyIncome ? `Min ${formatINR(product.eligibility.minMonthlyIncome)}` : 'Net in-hand income'}
                >
                  <Input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    placeholder="e.g. 95000"
                    value={monthlyIncome}
                    onChange={(e) => setMonthlyIncome(e.target.value)}
                    error={fieldErrors.monthlyIncome}
                  />
                </Field>

                <Field label="Existing monthly EMIs (₹)" hint="Enter 0 if none">
                  <Input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    placeholder="0"
                    value={existingEmis}
                    onChange={(e) => setExistingEmis(e.target.value)}
                  />
                </Field>

                <div className="sm:col-span-2">
                  <Field label="Disbursement account" required error={fieldErrors.accountId}>
                    <Select
                      value={accountId}
                      onChange={(e) => setAccountId(e.target.value)}
                      error={fieldErrors.accountId}
                    >
                      <option value="">Choose an account</option>
                      {accounts.map((a) => (
                        <option key={a.accountId} value={a.accountId}>{accountLabel(a)}</option>
                      ))}
                    </Select>
                  </Field>
                </div>
              </div>
            </div>

            {/* Live EMI preview */}
            <div className="rounded-lg border border-ink-200/80 bg-porcelain-50/70 px-4 py-4" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-bank-primary">
                  Indicative EMI preview
                </p>
                {product && (
                  <span className="text-xs text-ink-500">
                    Processing fee: {product.processingFee?.pct ?? 0}% (min {product.processingFee?.min === 0 ? 'Nil' : formatINRWhole(product.processingFee?.min || 0)})
                  </span>
                )}
              </div>
              {emiPreview && product ? (
                <div className="mt-3 grid gap-4 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-ink-500">Monthly EMI ({product.rateMin.toFixed(2)}% p.a.)</p>
                    <p className="tnum mt-0.5 font-sans text-2xl font-semibold text-midnight-950">
                      {formatINR(emiPreview.emi)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-ink-500">Total interest</p>
                    <p className="tnum mt-0.5 text-base font-semibold text-ink-800">
                      {formatINR(emiPreview.totalInterest)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-ink-500">Total repayment</p>
                    <p className="tnum mt-0.5 text-base font-semibold text-ink-800">
                      {formatINR(emiPreview.totalPayment)}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-sm text-ink-500">
                  Enter an amount and tenure to preview your estimated monthly EMI.
                </p>
              )}
            </div>

            {/* Mandatory Consents */}
            <div className="space-y-2.5 rounded-lg border border-ink-200/80 bg-white p-4">
              <div>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cicConsent}
                    onChange={(e) => setCicConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-ink-300 text-midnight-900 focus:ring-bank-primary-border"
                  />
                  <span className="text-xs leading-relaxed text-ink-700">
                    I authorize FinEdge Bank to pull and assess my credit information report from CIBIL, Experian, Equifax, or CRIF High Mark for credit underwriting.<span className="text-danger-600"> *</span>
                  </span>
                </label>
                {fieldErrors.cicConsent && <p className="text-xs text-danger-600 pl-7">{fieldErrors.cicConsent}</p>}
              </div>

              <div>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mitcConsent}
                    onChange={(e) => setMitcConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-ink-300 text-midnight-900 focus:ring-bank-primary-border"
                  />
                  <span className="text-xs leading-relaxed text-ink-700">
                    I have read and agree to the Most Important Terms &amp; Conditions (MITC) for the <strong className="text-midnight-950">{product?.name}</strong>: interest rates {product?.rateMin?.toFixed(2)}% – {product?.rateMax?.toFixed(2)}% p.a., processing fee {product?.processingFee?.pct}% (min {product?.processingFee?.min === 0 ? 'Nil' : formatINRWhole(product?.processingFee?.min || 0)}). Floating-rate loans carry zero prepayment penalty.<span className="text-danger-600"> *</span>
                  </span>
                </label>
                {fieldErrors.mitcConsent && <p className="text-xs text-danger-600 pl-7">{fieldErrors.mitcConsent}</p>}
              </div>

              <div>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={taxResidentIndia}
                    onChange={(e) => setTaxResidentIndia(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-ink-300 text-midnight-900 focus:ring-bank-primary-border"
                  />
                  <span className="text-xs leading-relaxed text-ink-700">
                    I confirm that I am a tax resident of India and not a tax resident of any other country.<span className="text-danger-600"> *</span>
                  </span>
                </label>
                {fieldErrors.taxResidentIndia && <p className="text-xs text-danger-600 pl-7">{fieldErrors.taxResidentIndia}</p>}
              </div>

              <div>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notPep}
                    onChange={(e) => setNotPep(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-ink-300 text-midnight-900 focus:ring-bank-primary-border"
                  />
                  <span className="text-xs leading-relaxed text-ink-700">
                    I confirm that I am not a Politically Exposed Person (PEP) or related to one.<span className="text-danger-600"> *</span>
                  </span>
                </label>
                {fieldErrors.notPep && <p className="text-xs text-danger-600 pl-7">{fieldErrors.notPep}</p>}
              </div>
            </div>

            <FormError message={formError} />

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" variant="primary" loading={submitting} disabled={accounts.length === 0}>
                Submit loan application
              </Button>
              {accounts.length === 0 && (
                <p className="text-[13px] text-ink-500">You need an active FinEdge account before you can apply.</p>
              )}
            </div>
          </form>

          {successApp && (
            <div className="mt-6 rounded-lg border border-success-600/25 bg-success-50 px-4 py-4" role="status">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success-600" aria-hidden />
                  <div>
                    <p className="text-sm font-semibold text-ink-900">Application submitted successfully</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-600">
                      Reference <span className="font-semibold text-ink-800">{successApp.id}</span>
                      {' · '}{successApp.productName}
                      {' · '}{formatINR(successApp.amount)} over {successApp.tenureMonths} months
                      {successApp.emi ? <> · Indicative EMI {formatINR(successApp.emi)}</> : null}
                      . Our team will review your application next — no additional action is needed.
                    </p>
                  </div>
                </div>
                <Button type="button" variant="secondary" size="sm" onClick={scrollToTracker}>
                  Track application
                </Button>
              </div>
            </div>
          )}
        </Card>
      </section>)}

      <Modal
        open={Boolean(repayTarget)}
        onClose={() => { if (!repayBusy) setRepayTarget(null); }}
        title="Loan EMI Repayment"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={repayBusy} onClick={() => setRepayTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={repayBusy}
              onClick={async () => {
                const amt = Number(repayAmount);
                if (!Number.isFinite(amt) || amt < 1) {
                  setRepayError('Enter a valid repayment amount of at least ₹1.');
                  return;
                }
                const loanId = repayTarget.loanAccountId || repayTarget.id;
                setRepayError('');
                setRepayBusy(true);
                try {
                  if (repaySource === 'INTERNAL_ACCOUNT') {
                    await loanService.repayLoan(loanId, {
                      amount: amt,
                      paymentMethod: 'INTERNAL_ACCOUNT',
                      repaymentAccountId: repayAccountId || undefined,
                      installmentId: repayInstallmentId || undefined,
                    });
                    toast({ variant: 'success', title: 'Repayment processed', description: 'Your selected bank account has been debited and the EMI schedule updated.' });
                  } else {
                    const verified = await executeRazorpayCheckoutFlow({
                      purpose: 'LOAN_REPAYMENT',
                      businessReference: loanId,
                      amount: amt,
                      currency: 'INR',
                      description: `Loan EMI Repayment (${loanId})`,
                      prefill: { name: user?.fullName || '', email: user?.email || '' },
                    });
                    await loanService.confirmRazorpayRepayment(loanId, {
                      paymentId: verified.paymentId,
                      razorpayPaymentId: verified.razorpayPaymentId,
                      amount: amt,
                      currency: 'INR',
                      installmentId: repayInstallmentId || undefined,
                    });
                    toast({ variant: 'success', title: 'Payment verified & settled', description: `Razorpay payment ${verified.paymentId} applied to your loan schedule.` });
                  }
                  setRepayTarget(null);
                  setRepayInstallmentId('');
                  setSchedulesByLoan((prev) => {
                    const next = { ...prev };
                    delete next[loanId];
                    return next;
                  });
                  if (expandedLoanId === loanId) {
                    loanService.getRepaymentSchedule(loanId)
                      .then((res) => {
                        const rows = Array.isArray(res) ? res : res?.installments || res?.schedule || res?.data || [];
                        setSchedulesByLoan((prev) => ({ ...prev, [loanId]: rows }));
                      })
                      .catch(() => {});
                  }
                } catch (err) {
                  setRepayError(err?.detail || err?.message || 'Repayment failed.');
                } finally {
                  setRepayBusy(false);
                }
              }}
            >
              {repayBusy ? 'Processing...' : repaySource === 'RAZORPAY' ? 'Pay via Razorpay' : 'Pay from FinBank Account'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Payment Source" required>
            <Select value={repaySource} onChange={(e) => setRepaySource(e.target.value)} disabled={repayBusy}>
              <option value="INTERNAL_ACCOUNT">Existing FinBank Account (Internal)</option>
              <option value="RAZORPAY">External Payment via Razorpay (UPI / Card / Net Banking)</option>
            </Select>
          </Field>
          {repaySource === 'INTERNAL_ACCOUNT' && (
            <Field label="Debit Account" required>
              <Select value={repayAccountId} onChange={(e) => setRepayAccountId(e.target.value)} disabled={repayBusy}>
                {accounts.map((a) => (
                  <option key={a.accountId || a.id} value={a.accountId || a.id}>{accountLabel(a)}</option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Amount (INR)" required>
            <Input
              type="number"
              min="1"
              step="0.01"
              value={repayAmount}
              onChange={(e) => setRepayAmount(e.target.value)}
              disabled={repayBusy}
            />
          </Field>
          {repayError && <FormError error={repayError} />}
        </div>
      </Modal>

      {/* Accept Sanctioned Loan Offer Modal */}
      <Modal
        open={Boolean(offerModalApp)}
        onClose={() => { if (!offerBusy) setOfferModalApp(null); }}
        title="Accept Sanctioned Loan Offer"
        wide
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={offerBusy} onClick={() => setOfferModalApp(null)}>
              Close
            </Button>
            <Button
              variant="primary"
              loading={offerBusy}
              disabled={offerLoading || !offerDetails?.offerId || !offerAcceptedTerms}
              onClick={handleAcceptOffer}
            >
              Accept &amp; Disburse Loan
            </Button>
          </div>
        }
      >
        {offerLoading ? (
          <p className="py-6 text-center text-sm text-ink-500">Loading sanctioned offer details...</p>
        ) : (
          <div className="space-y-4">
            <FormError message={offerError} />
            {offerDetails && (
              <>
                <div className="rounded-lg border border-midnight-200 bg-midnight-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-midnight-700">
                      Offer {offerDetails.offerId}
                    </p>
                    <StatusChip status={offerDetails.status} />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-ink-500">Sanctioned Amount</dt>
                      <dd className="tnum text-sm font-semibold text-midnight-950">{formatINR(offerDetails.sanctionedAmount)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-500">Interest Rate</dt>
                      <dd className="tnum text-sm font-semibold text-midnight-950">
                        {offerDetails.interestRate != null ? `${Number(offerDetails.interestRate).toFixed(2)}% p.a.` : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-500">Tenure</dt>
                      <dd className="tnum text-sm font-semibold text-midnight-950">
                        {offerDetails.tenureMonths ? `${offerDetails.tenureMonths} months` : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-500">Estimated EMI</dt>
                      <dd className="tnum text-sm font-semibold text-midnight-950">
                        {offerDetails.estimatedEmi != null ? formatINR(offerDetails.estimatedEmi) : '—'}
                      </dd>
                    </div>
                  </dl>
                  {offerDetails.expiresAt && (
                    <p className="mt-2 text-xs text-ink-500">
                      Offer valid until {formatDateTime(offerDetails.expiresAt)}
                    </p>
                  )}
                </div>

                <Field label="Disbursement Account" required>
                  <Select
                    value={offerDisbursementAcc}
                    onChange={(e) => setOfferDisbursementAcc(e.target.value)}
                    disabled={offerBusy}
                  >
                    <option value="">Select disbursement account</option>
                    {accounts.map((a) => (
                      <option key={a.accountId || a.id} value={a.accountId || a.id}>{accountLabel(a)}</option>
                    ))}
                  </Select>
                </Field>

                <label className="flex items-start gap-2.5 rounded-lg border border-ink-200 bg-porcelain-50 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={offerAcceptedTerms}
                    onChange={(e) => setOfferAcceptedTerms(e.target.checked)}
                    disabled={offerBusy}
                    className="mt-0.5 h-4 w-4 accent-bank-primary"
                  />
                  <span className="text-xs leading-relaxed text-ink-700">
                    I accept the sanctioned loan offer terms (v2026-10-01), repayment schedule, and authorize FinEdge Bank to disburse the sanctioned amount to my selected account.
                  </span>
                </label>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Submit Additional Info Modal */}
      <Modal
        open={Boolean(infoModalApp)}
        onClose={() => { if (!infoBusy) setInfoModalApp(null); }}
        title={`Additional Information · ${infoModalApp?.loanApplicationId || ''}`}
      >
        <form onSubmit={handleSubmitAdditionalInfo} className="space-y-4">
          <Field label="Details / Clarification" required>
            <Textarea
              rows={4}
              value={infoText}
              onChange={(e) => setInfoText(e.target.value)}
              placeholder="Provide the requested clarification or additional details for your loan underwriter..."
              required
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={infoBusy} onClick={() => setInfoModalApp(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={infoBusy} disabled={!infoText.trim()}>
              Submit Info
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
