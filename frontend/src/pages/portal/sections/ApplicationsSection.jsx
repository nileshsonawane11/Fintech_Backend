import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle, CheckCircle2, ChevronDown, CreditCard, FileText, Landmark, Receipt, Search, TrendingUp,
} from 'lucide-react';
import {
  Button, Card, EmptyState, Field, FormError, Input, Modal, PageLoading, SectionHeader, Select, StatusChip, Stepper, useToast,
} from '../../../components/ui.jsx';
import { useAuth, usePanelReads } from '../../../context/AuthContext.jsx';
import {
  formatDate, formatDateTime, formatINR, maskAccount, productDisplayName, statusLabel, titleizeSlug,
} from '../../../lib/format.js';
import { loanService } from '../../../services/loanService.js';
import { cardService } from '../../../services/cardService.js';
import { investmentService } from '../../../services/investmentService.js';
import { accountService } from '../../../services/accountService.js';

const ctaCls = 'inline-flex items-center justify-center gap-2 rounded-lg bg-bank-primary px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-bank-primary-hover';

const TYPE_TABS = [
  { id: 'ALL', label: 'All' },
  { id: 'LOAN', label: 'Loans' },
  { id: 'CARD', label: 'Cards' },
  { id: 'ACCOUNT', label: 'Accounts' },
  { id: 'INVESTMENT', label: 'Investments' },
];

const APPROVED_STATUSES = new Set([
  'APPROVED', 'ISSUED', 'ACTIVE', 'DISBURSED', 'COMPLETED', 'BOOKED', 'ACCEPTED', 'VERIFIED',
]);

const REJECTED_STATUSES = new Set([
  'REJECTED', 'DECLINED', 'CANCELLED', 'CLOSED', 'FAILED', 'EXPIRED',
]);

function matchesFilters(app, statusGroup, searchQuery, fieldsForSearch) {
  const s = String(app.status || '').toUpperCase();
  if (statusGroup === 'PENDING' && (APPROVED_STATUSES.has(s) || REJECTED_STATUSES.has(s))) return false;
  if (statusGroup === 'APPROVED' && !APPROVED_STATUSES.has(s)) return false;
  if (statusGroup === 'REJECTED' && !REJECTED_STATUSES.has(s)) return false;

  const q = searchQuery.trim().toLowerCase();
  if (q) {
    const text = fieldsForSearch.filter(Boolean).join(' ').toLowerCase();
    if (!text.includes(q)) return false;
  }
  return true;
}

function newestFirst(rows, dateOf) {
  return [...(rows || [])].sort((a, b) => {
    const da = dateOf(a) || '';
    const db = dateOf(b) || '';
    return da < db ? 1 : da > db ? -1 : 0;
  });
}

function DetailItem({ label, value }) {
  if (value === null || value === undefined || value === '' || value === '—') return null;
  return (
    <div className="rounded-lg bg-porcelain-50 px-3 py-2">
      <dt className="text-xs font-medium uppercase tracking-wide text-ink-500">{label}</dt>
      <dd className="tnum mt-0.5 text-xs font-semibold text-ink-900 break-words">{value}</dd>
    </div>
  );
}

function buildLoanSteps(app) {
  if (Array.isArray(app.steps) && app.steps.length > 0) {
    return app.steps.map((s) => ({
      label: s.label,
      state: s.state,
      date: s.date ? formatDate(s.date) : undefined,
    }));
  }
  if (Array.isArray(app.history) && app.history.length > 0) {
    return app.history.map((h, idx) => ({
      label: statusLabel(h.newStatus),
      state: idx === app.history.length - 1 && REJECTED_STATUSES.has(String(h.newStatus).toUpperCase())
        ? 'error'
        : 'done',
      date: h.changedAt ? formatDate(h.changedAt) : undefined,
    }));
  }
  return [];
}

function formatInvestmentTenure(app, d) {
  if (d.tenureBand) return d.tenureBand;
  if (app.tenureMonths) return `${app.tenureMonths} months`;
  if (app.tenureDays) return `${app.tenureDays} days`;
  if (d.durationYears) return `${d.durationYears} years`;
  return null;
}

export default function ApplicationsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const customerId = user?.customerId;
  const { read } = usePanelReads(customerId, 'accountApps cardApps loans investments');

  const [loans, setLoans] = useState([]);
  const [cards, setCards] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [customerAccounts, setCustomerAccounts] = useState([]);
  const [investments, setInvestments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [partialWarning, setPartialWarning] = useState('');

  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusGroup, setStatusGroup] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedKeys, setExpandedKeys] = useState({});

  // Loan offer acceptance & cancellation state
  const [offerModalApp, setOfferModalApp] = useState(null);
  const [offerDetails, setOfferDetails] = useState(null);
  const [offerLoading, setOfferLoading] = useState(false);
  const [offerDisbursementAcc, setOfferDisbursementAcc] = useState('');
  const [offerAcceptedTerms, setOfferAcceptedTerms] = useState(false);
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerError, setOfferError] = useState('');
  const [cancellingId, setCancellingId] = useState(null);

  useEffect(() => {
    if (!customerId) return undefined;
    let live = true;
    setLoading(true);
    Promise.allSettled([
      read('loans', () => loanService.listMyLoanApplications()),
      read('cardApps', () => cardService.getCardApplications()),
      read('investments', () => investmentService.listMyApplications()),
      read('accountApps', () => accountService.getApplications({})),
    ]).then(([loanRes, cardRes, invRes, accRes]) => {
      if (!live) return;
      const toArr = (v) => (Array.isArray(v) ? v : v?.data || v?.content || []);
      const failedLabels = [];

      if (loanRes.status === 'fulfilled') {
        setLoans(newestFirst(toArr(loanRes.value), (a) => a.submittedAt || a.appliedAt || a.createdAt || a.updatedAt));
      } else {
        failedLabels.push('loans');
      }

      if (cardRes.status === 'fulfilled') {
        setCards(newestFirst(toArr(cardRes.value), (a) => a.submittedAt || a.appliedAt || a.createdAt));
      } else {
        failedLabels.push('cards');
      }

      if (invRes.status === 'fulfilled') {
        setInvestments(newestFirst(toArr(invRes.value), (a) => a.submittedAt || a.appliedAt || a.createdAt || a.updatedAt));
      } else {
        failedLabels.push('investments');
      }

      if (accRes.status === 'fulfilled') {
        const mine = toArr(accRes.value).filter((a) => !a.customerId || a.customerId === customerId);
        setAccounts(newestFirst(mine, (a) => a.submittedAt || a.appliedAt || a.createdAt));
      } else {
        failedLabels.push('accounts');
      }

      if (failedLabels.length === 4) {
        setError('We could not load your applications. Please try again.');
        setPartialWarning('');
      } else if (failedLabels.length > 0) {
        setError('');
        setPartialWarning(`Some application feeds could not be loaded right now (${failedLabels.join(', ')}).`);
      } else {
        setError('');
        setPartialWarning('');
      }
    }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [customerId, read]);

  const offerRequest = useRef(0);
  async function openAcceptOfferModal(app) {
    const request = ++offerRequest.current;
    const appId = app.loanApplicationId || app.id;
    setOfferModalApp(app);
    setOfferDetails(null);
    setOfferError('');
    setOfferAcceptedTerms(false);
    setCustomerAccounts([]);
    setOfferDisbursementAcc('');
    setOfferLoading(true);
    try {
      const [offer, accounts] = await Promise.allSettled([
        loanService.getSanctionedOffer(appId), accountService.getAccounts(),
      ]);
      if (request !== offerRequest.current) return;
      const list = accounts.value?.data ?? accounts.value?.content ?? accounts.value;
      if (Array.isArray(list)) setCustomerAccounts(list);
      else setOfferError('Could not load disbursement accounts. Please reopen to try again.');
      setOfferDisbursementAcc(app.disbursementAccountId || list?.[0]?.accountId || list?.[0]?.id || '');
      if (offer.status === 'rejected') throw offer.reason;
      const details = offer.value;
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
      if (request === offerRequest.current) setOfferLoading(false);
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
      setOfferError(err?.detail || err?.message || 'Could not accept the loan offer.');
    } finally {
      setOfferBusy(false);
    }
  }

  async function handleCancelLoan(app) {
    const appId = app.loanApplicationId || app.id;
    setCancellingId(appId);
    try {
      await loanService.cancelApplication(appId, 'Cancelled by customer from Applications tracker');
      toast({ title: 'Application cancelled', body: `Loan application ${appId} has been cancelled.` });
    } catch (err) {
      toast({ variant: 'error', title: 'Cancellation failed', body: err?.detail || err?.message || 'Could not cancel application.' });
    } finally {
      setCancellingId(null);
    }
  }

  const allItems = useMemo(() => [...loans, ...cards, ...accounts, ...investments], [loans, cards, accounts, investments]);

  const summary = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const item of allItems) {
      const s = String(item.status || '').toUpperCase();
      if (REJECTED_STATUSES.has(s)) rejected += 1;
      else if (APPROVED_STATUSES.has(s)) approved += 1;
      else pending += 1;
    }
    return { total: allItems.length, pending, approved, rejected };
  }, [allItems]);

  const filteredLoans = useMemo(
    () => loans.filter((a) => matchesFilters(a, statusGroup, searchQuery, [
      a.loanApplicationId, a.applicationId, a.id, a.productCode, a.productName, a.purpose, a.status,
    ])),
    [loans, statusGroup, searchQuery]
  );

  const filteredCards = useMemo(
    () => cards.filter((a) => matchesFilters(a, statusGroup, searchQuery, [
      a.cardApplicationId, a.applicationId, a.reference, a.id, a.productName, a.cardName, a.cardType, a.status,
    ])),
    [cards, statusGroup, searchQuery]
  );

  const filteredAccounts = useMemo(
    () => accounts.filter((a) => matchesFilters(a, statusGroup, searchQuery, [
      a.accountApplicationId, a.applicationId, a.id, a.productCode, a.productName, a.accountType, a.branchName, a.ifscCode, a.status,
    ])),
    [accounts, statusGroup, searchQuery]
  );

  const filteredInvestments = useMemo(
    () => investments.filter((a) => matchesFilters(a, statusGroup, searchQuery, [
      a.applicationId, a.investmentApplicationId, a.id, a.productCode, a.productType, a.productName, a.kind, a.status,
    ])),
    [investments, statusGroup, searchQuery]
  );

  const typeCounts = {
    ALL: filteredLoans.length + filteredCards.length + filteredAccounts.length + filteredInvestments.length,
    LOAN: filteredLoans.length,
    CARD: filteredCards.length,
    ACCOUNT: filteredAccounts.length,
    INVESTMENT: filteredInvestments.length,
  };

  function toggleExpand(key) {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  if (loading) return <PageLoading />;

  const showLoans = typeFilter === 'ALL' || typeFilter === 'LOAN';
  const showCards = typeFilter === 'ALL' || typeFilter === 'CARD';
  const showAccounts = typeFilter === 'ALL' || typeFilter === 'ACCOUNT';
  const showInvestments = typeFilter === 'ALL' || typeFilter === 'INVESTMENT';

  return (
    <div className="space-y-8">
      <SectionHeader
        titleAs="h1"
        eyebrow="Tracker"
        title="My applications"
        description="Every application you have made with FinEdge — loans, cards, accounts and investments — with complete terms, dates and review outcomes."
      />
      <FormError message={error} />
      {partialWarning && (
        <div className="flex items-start gap-2 rounded-lg border border-warning-200 bg-warning-50 px-3.5 py-2.5 text-sm text-warning-800" role="status">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{partialWarning}</span>
        </div>
      )}

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">Total applications</p>
          <p className="tnum mt-1 text-2xl font-semibold text-midnight-950">{summary.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">In progress / Pending</p>
          <p className="tnum mt-1 text-2xl font-semibold text-bank-primary">{summary.pending}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">Approved / Active</p>
          <p className="tnum mt-1 text-2xl font-semibold text-emerald-700">{summary.approved}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">Rejected / Closed</p>
          <p className="tnum mt-1 text-2xl font-semibold text-danger-600">{summary.rejected}</p>
        </Card>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-ink-100 bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter applications by category">
          {TYPE_TABS.map((tab) => {
            const active = typeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTypeFilter(tab.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-midnight-950 text-white'
                    : 'bg-porcelain-100 text-ink-700 hover:bg-porcelain-200'
                }`}
              >
                {tab.label} ({typeCounts[tab.id] ?? 0})
              </button>
            );
          })}
        </div>
        <div className="grid gap-2.5 sm:grid-cols-[1fr_220px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by application ID, product, branch, or purpose"
              className="pl-9"
            />
          </div>
          <Select value={statusGroup} onChange={(e) => setStatusGroup(e.target.value)} aria-label="Filter by outcome">
            <option value="ALL">All statuses</option>
            <option value="PENDING">Pending / In Review</option>
            <option value="APPROVED">Approved / Active</option>
            <option value="REJECTED">Rejected / Closed</option>
          </Select>
        </div>
      </div>

      {/* Loans */}
      {showLoans && (
        <section className="space-y-4">
          <h3 className="flex items-center gap-2 text-base font-semibold text-midnight-950">
            <Receipt className="h-5 w-5 text-midnight-700" aria-hidden /> Loan applications
            <span className="text-sm font-normal text-ink-500">({filteredLoans.length})</span>
          </h3>
          {filteredLoans.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title={loans.length === 0 ? 'No loan applications yet' : 'No matching loan applications'}
              body="When you apply for a loan, its progress, terms, and review history will appear here."
              action={<Link to="/portal/loans" className={ctaCls}>Explore loans</Link>}
            />
          ) : (
            <div className="space-y-4">
              {filteredLoans.map((app, idx) => {
                const appId = app.loanApplicationId || app.applicationId || app.id || `loan-${idx}`;
                const amount = app.appliedOffer?.approvedAmount ?? app.approvedAmount ?? app.amount ?? app.requestedAmount;
                const rate = app.appliedOffer?.interestRate ?? app.effectiveInterestRate ?? app.baseInterestRate;
                const emi = app.appliedOffer?.emi ?? app.indicativeEmi ?? app.emi;
                const tenure = app.appliedOffer?.tenureMonths ?? app.tenureMonths;
                const submitted = app.submittedAt || app.appliedAt || app.createdAt;
                const steps = buildLoanSteps(app);
                const isExpanded = Boolean(expandedKeys[appId]);

                return (
                  <Card key={appId} className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-ink-900">
                            {productDisplayName(app) || titleizeSlug(app.productCode) || 'Loan application'}
                          </p>
                          <span className="tnum rounded-full border border-ink-200 bg-porcelain-100 px-2 py-0.5 text-xs font-medium text-ink-600">
                            {appId}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink-500">
                          Submitted {formatDateTime(submitted)}
                          {app.updatedAt ? ` · Updated ${formatDateTime(app.updatedAt)}` : ''}
                        </p>
                      </div>
                      <StatusChip status={app.status} />
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <DetailItem label="Amount" value={amount != null ? formatINR(amount) : null} />
                      <DetailItem label="Tenure" value={tenure ? `${tenure} months` : null} />
                      <DetailItem label="Interest rate" value={rate != null ? `${rate}% p.a.` : null} />
                      <DetailItem label="Indicative EMI" value={emi != null ? `${formatINR(emi)}/mo` : null} />
                      <DetailItem label="Processing fee" value={app.processingFeeAmount != null ? formatINR(app.processingFeeAmount) : null} />
                      <DetailItem label="Credit assessment" value={app.creditAssessmentStatus ? statusLabel(app.creditAssessmentStatus) : null} />
                      <DetailItem label="KYC status" value={app.kycStatus ? statusLabel(app.kycStatus) : null} />
                      <DetailItem label="Disbursement account" value={app.disbursementAccountId} />
                      <DetailItem label="Est. decision" value={app.estimatedDecisionTime ? formatDateTime(app.estimatedDecisionTime) : null} />
                    </dl>

                    {steps.length > 0 && (
                      <div className="mt-4">
                        <Stepper steps={steps} />
                      </div>
                    )}

                    {(['APPROVED', 'SANCTIONED', 'OFFER_GENERATED', 'OFFER_EXTENDED'].includes(String(app.status || '').toUpperCase())
                      || ['SUBMITTED', 'PENDING', 'UNDER_REVIEW', 'ON_HOLD', 'NEEDS_INFO', 'INFO_REQUIRED'].includes(String(app.status || '').toUpperCase())) && (
                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-3">
                        {['APPROVED', 'SANCTIONED', 'OFFER_GENERATED', 'OFFER_EXTENDED'].includes(String(app.status || '').toUpperCase()) && (
                          <Button type="button" size="sm" onClick={() => openAcceptOfferModal(app)}>
                            <CheckCircle2 className="h-4 w-4 mr-1" aria-hidden />
                            View &amp; Accept Loan Offer
                          </Button>
                        )}
                        {['SUBMITTED', 'PENDING', 'UNDER_REVIEW', 'ON_HOLD', 'NEEDS_INFO', 'INFO_REQUIRED'].includes(String(app.status || '').toUpperCase()) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleCancelLoan(app)}
                            loading={cancellingId === appId}
                          >
                            Cancel Application
                          </Button>
                        )}
                      </div>
                    )}

                    {(app.purpose || (app.documents && app.documents.length > 0) || (app.history && app.history.length > 0)) && (
                      <div className="mt-4 border-t border-ink-100 pt-3">
                        <button
                          type="button"
                          onClick={() => toggleExpand(appId)}
                          className="flex items-center gap-1.5 text-xs font-semibold text-midnight-700 hover:text-midnight-950"
                          aria-expanded={isExpanded}
                        >
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} aria-hidden />
                          {isExpanded ? 'Hide additional details' : 'View additional details & history'}
                        </button>
                        {isExpanded && (
                          <div className="mt-3 space-y-3 text-xs text-ink-600">
                            {app.purpose && <p><span className="font-semibold text-ink-800">Purpose:</span> {app.purpose}</p>}
                            {Array.isArray(app.documents) && app.documents.length > 0 && (
                              <div>
                                <p className="font-semibold text-ink-800 mb-1">Attached documents ({app.documents.length})</p>
                                <ul className="space-y-1">
                                  {app.documents.map((doc, i) => (
                                    <li key={doc.documentReferenceId || i} className="flex items-center justify-between rounded bg-porcelain-50 px-2.5 py-1.5">
                                      <span>{doc.fileName || statusLabel(doc.documentType)}</span>
                                      <StatusChip status={doc.verificationStatus || 'UPLOADED'} />
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {Array.isArray(app.history) && app.history.length > 0 && (
                              <div>
                                <p className="font-semibold text-ink-800 mb-1">Status history</p>
                                <ul className="space-y-1">
                                  {app.history.map((h, i) => (
                                    <li key={i} className="rounded bg-porcelain-50 px-2.5 py-1.5">
                                      <span className="font-medium text-ink-900">{statusLabel(h.newStatus)}</span>
                                      {h.changedAt && <span> · {formatDateTime(h.changedAt)}</span>}
                                      {(h.reason || h.remarks) && <span> · {h.reason || h.remarks}</span>}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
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
      )}

      {/* Cards */}
      {showCards && (
        <section className="space-y-4">
          <h3 className="flex items-center gap-2 text-base font-semibold text-midnight-950">
            <CreditCard className="h-5 w-5 text-midnight-700" aria-hidden /> Card applications
            <span className="text-sm font-normal text-ink-500">({filteredCards.length})</span>
          </h3>
          {filteredCards.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title={cards.length === 0 ? 'No card applications yet' : 'No matching card applications'}
              body="Card applications you submit will appear here until the card is issued or the application is closed."
              action={<Link to="/portal/cards" className={ctaCls}>Explore cards</Link>}
            />
          ) : (
            <div className="space-y-3">
              {filteredCards.map((app, idx) => {
                const appId = app.cardApplicationId || app.applicationId || app.reference || app.id || `card-${idx}`;
                const estDelivery = app.estimatedDeliveryTime || app.estimatedDeliveryDate;
                return (
                  <Card key={appId} className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-ink-900">
                            {app.productName || app.cardName || app.variant || productDisplayName(app) || 'Card application'}
                          </p>
                          <span className="tnum rounded-full border border-ink-200 bg-porcelain-100 px-2 py-0.5 text-xs font-medium text-ink-600">
                            {appId}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink-500">
                          Submitted {formatDateTime(app.submittedAt || app.appliedAt || app.createdAt)}
                        </p>
                      </div>
                      <StatusChip status={app.status} />
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <DetailItem label="Card type" value={app.cardType ? statusLabel(app.cardType) : app.kind} />
                      <DetailItem label="Requested limit" value={app.requestedLimit != null ? formatINR(app.requestedLimit) : null} />
                      <DetailItem label="Approved limit" value={app.approvedLimit != null ? formatINR(app.approvedLimit) : null} />
                      <DetailItem label="Linked account" value={app.linkedAccountId} />
                      <DetailItem label="Est. delivery" value={estDelivery ? formatDate(estDelivery) : null} />
                      <DetailItem label="Delivery address" value={app.deliveryAddressId} />
                    </dl>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Accounts */}
      {showAccounts && (
        <section className="space-y-4">
          <h3 className="flex items-center gap-2 text-base font-semibold text-midnight-950">
            <Landmark className="h-5 w-5 text-midnight-700" aria-hidden /> Account applications
            <span className="text-sm font-normal text-ink-500">({filteredAccounts.length})</span>
          </h3>
          {filteredAccounts.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={accounts.length === 0 ? 'No account applications yet' : 'No matching account applications'}
              body="Accounts you apply for will be tracked here while they are reviewed."
              action={<Link to="/portal/accounts" className={ctaCls}>Browse accounts</Link>}
            />
          ) : (
            <div className="space-y-3">
              {filteredAccounts.map((app, idx) => {
                const appId = app.accountApplicationId || app.applicationId || app.id || `account-${idx}`;
                const funding = app.initialFundingAmount ?? app.initialFunding;
                const branchLabel = app.branchName || app.branch;
                const ifsc = app.ifscCode || app.ifsc;

                return (
                  <Card key={appId} className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-ink-900">
                            {app.productName || titleizeSlug(app.productCode) || app.accountType || 'Account application'}
                          </p>
                          <span className="tnum rounded-full border border-ink-200 bg-porcelain-100 px-2 py-0.5 text-xs font-medium text-ink-600">
                            {appId}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink-500">
                          Submitted {formatDateTime(app.submittedAt || app.appliedAt || app.createdAt)}
                        </p>
                      </div>
                      <StatusChip status={app.status} />
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <DetailItem label="Product code" value={app.productCode ? titleizeSlug(app.productCode) : app.accountType} />
                      <DetailItem label="Initial funding" value={funding != null ? formatINR(funding) : null} />
                      <DetailItem label="Branch" value={branchLabel} />
                      <DetailItem label="IFSC code" value={ifsc} />
                      <DetailItem label="Est. completion" value={app.estimatedCompletionTime ? formatDateTime(app.estimatedCompletionTime) : null} />
                    </dl>

                    {app.rejectionReason && (
                      <div className="mt-3 rounded-lg border border-danger-200 bg-danger-50 px-3 py-2 text-xs text-danger-700">
                        <span className="font-semibold">Reason: </span>{app.rejectionReason}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Investments */}
      {showInvestments && (
        <section className="space-y-4">
          <h3 className="flex items-center gap-2 text-base font-semibold text-midnight-950">
            <TrendingUp className="h-5 w-5 text-midnight-700" aria-hidden /> Investment applications
            <span className="text-sm font-normal text-ink-500">({filteredInvestments.length})</span>
          </h3>
          {filteredInvestments.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title={investments.length === 0 ? 'No investment applications yet' : 'No matching investment applications'}
              body="Applications for Fixed Deposits, Recurring Deposits, SIPs or SSY will appear here with live tracking."
              action={<Link to="/portal/investments" className={ctaCls}>Explore investments</Link>}
            />
          ) : (
            <div className="space-y-4">
              {filteredInvestments.map((app, idx) => {
                const appId = app.applicationId || app.investmentApplicationId || app.id || `investment-${idx}`;
                const d = app.investmentDetails || {};
                const prodType = String(app.productType || app.kind || '').toUpperCase();
                const displayTitle = app.productName || (app.productCode ? titleizeSlug(app.productCode) : null) || `${prodType || 'Investment'} Application`;
                const principal = app.requestedAmount ?? d.depositAmount ?? d.amount;
                const monthly = app.monthlyAmount ?? d.monthlyDeposit ?? d.monthlyInvestment ?? d.monthlyAmount;
                const annual = d.annualDeposit;
                const tenure = formatInvestmentTenure(app, d);
                const rate = app.appliedRate ?? d.appliedRate;
                const maturity = app.projectedMaturityAmount ?? d.maturityValue;
                const fundingAccount = app.fundingAccountMasked || app.fundingAccountId;
                const submitted = app.submittedAt || app.appliedAt || app.createdAt;

                return (
                  <Card key={appId} className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-ink-900">{displayTitle}</p>
                          {prodType && (
                            <span className="rounded-full border border-midnight-200 bg-midnight-50 px-2 py-0.5 text-xs font-semibold text-midnight-700">
                              {prodType}
                            </span>
                          )}
                          <span className="tnum rounded-full border border-ink-200 bg-porcelain-100 px-2 py-0.5 text-xs font-medium text-ink-600">
                            {appId}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink-500">
                          Submitted {formatDateTime(submitted)}
                          {app.updatedAt ? ` · Updated ${formatDateTime(app.updatedAt)}` : ''}
                        </p>
                      </div>
                      <StatusChip status={app.status} />
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <DetailItem
                        label={prodType === 'RD' || prodType === 'SIP' ? 'Monthly amount' : 'Amount'}
                        value={
                          monthly != null
                            ? `${formatINR(monthly)}/mo`
                            : annual != null
                              ? `${formatINR(annual)}/yr`
                              : principal != null
                                ? formatINR(principal)
                                : null
                        }
                      />
                      <DetailItem label="Tenure" value={tenure} />
                      <DetailItem label="Interest / Rate" value={rate != null ? `${rate}% p.a.` : null} />
                      <DetailItem label="Projected maturity" value={maturity != null ? formatINR(maturity) : null} />
                      <DetailItem label="Projected interest" value={app.projectedInterest != null ? formatINR(app.projectedInterest) : null} />
                      <DetailItem label="Payout" value={app.payoutFrequency ? statusLabel(app.payoutFrequency) : null} />
                      <DetailItem label="Funding account" value={fundingAccount} />
                      <DetailItem label="KYC at apply" value={app.kycStatusAtApply ? statusLabel(app.kycStatusAtApply) : null} />
                      {prodType === 'SIP' && (
                        <>
                          <DetailItem label="Fund category" value={app.sipFundCategory ? statusLabel(app.sipFundCategory) : d.fundCategory} />
                          <DetailItem label="SIP debit day" value={app.sipDebitDay || d.sipDate ? `Day ${app.sipDebitDay || d.sipDate}` : null} />
                        </>
                      )}
                      {prodType === 'SSY' && (
                        <>
                          <DetailItem label="Girl child" value={app.ssyGirlChildName || d.childName} />
                          <DetailItem label="Guardian" value={app.ssyGuardianName} />
                        </>
                      )}
                    </dl>

                    {Array.isArray(app.steps) && app.steps.length > 0 && (
                      <div className="mt-4">
                        <Stepper
                          steps={app.steps.map((s) => ({
                            label: s.label,
                            state: s.state,
                            date: s.date ? formatDate(s.date) : undefined,
                          }))}
                        />
                      </div>
                    )}

                    {(app.rejectionReason || app.remarks) && (
                      <div className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
                        app.rejectionReason
                          ? 'border-danger-200 bg-danger-50 text-danger-700'
                          : 'border-ink-200 bg-porcelain-50 text-ink-700'
                      }`}>
                        <span className="font-semibold">{app.rejectionReason ? 'Rejection reason: ' : 'Remarks: '}</span>
                        {app.rejectionReason || app.remarks}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}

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
                    {customerAccounts.map((a) => (
                      <option key={a.accountId || a.id} value={a.accountId || a.id}>
                        {(a.productName || a.type || 'Account')} · {maskAccount(a.accountNumber)} · {formatINR(a.balance)}
                      </option>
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
    </div>
  );
}
