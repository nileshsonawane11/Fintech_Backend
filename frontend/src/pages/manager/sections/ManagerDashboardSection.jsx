import { traceData } from '../../../lib/trace.js';
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity, ArrowRight, Building2, CreditCard, FileText, History, Inbox,
  LifeBuoy, PiggyBank, Receipt, RefreshCw, ShieldCheck,
} from 'lucide-react';
import { Card, EmptyState, FormError, PageLoading, SectionHeader, StatusChip, Table } from '../../../components/ui.jsx';
import { ageOf, formatDateTime, formatINR, statusLabel } from '../../../lib/format.js';
import { hasSectionAccess, managerService } from '../../../services/managerService.js';
import { useAuth, usePanelReads } from '../../../context/AuthContext.jsx';

function QueueCell({ icon: Icon, label, queue, to, accessible }) {
  const count = queue?.count ?? 0;
  const content = (
    <Card className={`flex h-full flex-col justify-between p-4 transition-colors ${accessible ? 'hover:border-midnight-400 hover:shadow-sm' : 'opacity-70'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-midnight-50 text-midnight-800">
          <Icon className="h-4.5 w-4.5" aria-hidden />
        </span>
        {accessible ? (
          <ArrowRight className="h-4 w-4 text-ink-300" aria-hidden />
        ) : (
          <span className="rounded bg-ink-100 px-1.5 py-0.5 text-xs font-semibold uppercase text-ink-500">Restricted</span>
        )}
      </div>
      <div className="mt-3">
        <p className="tnum font-sans text-2xl font-bold text-midnight-950">{count}</p>
        <p className="mt-0.5 text-xs font-semibold text-ink-800">{label}</p>
        <p className="mt-1 text-xs text-ink-500">
          {count > 0 && queue?.oldestAt ? `Oldest ${ageOf(queue.oldestAt)}` : count > 0 ? 'Awaiting action' : 'Queue clear'}
        </p>
      </div>
    </Card>
  );

  if (!accessible) return <div>{content}</div>;
  return (
    <Link to={to} className="block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bank-primary rounded-xl">
      {content}
    </Link>
  );
}

function eventIcon(section) {
  switch (section) {
    case 'accounts': return FileText;
    case 'kyc': return ShieldCheck;
    case 'cards': return CreditCard;
    case 'loans': return Receipt;
    case 'investments': return PiggyBank;
    case 'tickets': return LifeBuoy;
    default: return Activity;
  }
}

export default function ManagerDashboard({ liveEvents, refreshEvents }) {
  const { managerUser } = useAuth();
  const { read, refresh } = usePanelReads(
    managerUser, 'kyc accountApps cardApps loans investments support catalogue accounts', true
  );
  const request = React.useRef(0);
  const navigate = useNavigate();

  const [summary, setSummary] = useState(null);
  const [eventFilter, setEventFilter] = useState('ALL');
  const [decisions, setDecisions] = useState([]);
  const [previews, setPreviews] = useState({
    kyc: [],
    accounts: [],
    loans: [],
    cards: [],
    investments: [],
    tickets: [],
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const can = useCallback((section) => hasSectionAccess(section, managerUser), [managerUser]);

  const loadDashboard = useCallback(async ({ silent = false } = {}) => {
    const id = ++request.current;
    if (!silent) setLoading(true);
    else setRefreshing(true);
    traceData('ManagerDashboard');
    const toArr = (v) => (Array.isArray(v) ? v : v?.data || v?.content || []);
    try {
      const [s, kycRows, accRows, loanRows, cardRows, invRows, ticketRows, d] = await Promise.all([
        managerService.getReportsSummary(managerUser, read),
        can('kyc') ? read('kyc:preview', () => managerService.getKycApplications({})).then(toArr).catch(() => []) : Promise.resolve([]),
        can('accounts') ? managerService.getAccountApplications({ read }).then(toArr).catch(() => []) : Promise.resolve([]),
        can('loans') ? managerService.getLoanApplications({ read }).then(toArr).catch(() => []) : Promise.resolve([]),
        can('cards') ? managerService.getCardApplications({ read }).then(toArr).catch(() => []) : Promise.resolve([]),
        can('investments') ? read('investments:preview', () => managerService.getInvestmentApplications()).then(toArr).catch(() => []) : Promise.resolve([]),
        can('tickets') ? read('support:preview', () => managerService.listAllTickets()).then(toArr).catch(() => []) : Promise.resolve([]),
        can('audit') ? managerService.getMyDecisions(10, managerUser, read).then(toArr).catch(() => []) : [],
      ]);

      if (id !== request.current) return;
      setSummary(s);
      setDecisions(d);
      setPreviews({
        kyc: kycRows.filter((r) => ['PENDING', 'UNDER_REVIEW', 'SUBMITTED', 'INFO_REQUIRED'].includes(r.status)).slice(0, 4),
        accounts: accRows.filter((r) => ['UNDER_REVIEW', 'PENDING', 'PENDING_APPROVAL', 'PENDING_REVIEW', 'SUBMITTED', 'INFO_REQUIRED'].includes(r.status)).slice(0, 4),
        loans: loanRows.filter((r) => ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_VERIFIED', 'DOCUMENT_VERIFICATION', 'PENDING'].includes(r.status)).slice(0, 4),
        cards: cardRows.filter((r) => ['UNDER_REVIEW', 'PENDING', 'PENDING_APPROVAL', 'PENDING_REVIEW', 'SUBMITTED', 'INFO_REQUIRED'].includes(r.status)).slice(0, 4),
        investments: invRows.filter((r) => ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENT_VERIFICATION', 'VERIFICATION'].includes(r.status)).slice(0, 4),
        tickets: ticketRows.filter((r) => ['OPEN', 'IN_PROGRESS', 'PENDING'].includes(String(r.status || 'OPEN').toUpperCase())).slice(0, 4),
      });
      setLastSyncedAt(new Date().toISOString());
      setError('');
    } catch (e) {
      if (id === request.current) setError(e?.message || 'Could not load operations dashboard.');
    } finally {
      if (id === request.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [managerUser, can, read]);

  useEffect(() => {
    const isInitial = summary === null;
    loadDashboard({ silent: !isInitial });
    return () => { request.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadDashboard]);

  if (loading && !summary) return <PageLoading />;

  const queues = summary?.queues || {};
  const tiles = [
    { icon: ShieldCheck, label: 'KYC pending', queue: queues.kycPending, to: '/manager/kyc', section: 'kyc' },
    { icon: FileText, label: 'Account apps', queue: queues.accountAppsPending, to: '/manager/accounts', section: 'accounts' },
    { icon: Receipt, label: 'Loan apps', queue: queues.loanAppsPending, to: '/manager/loans', section: 'loans' },
    { icon: CreditCard, label: 'Card apps', queue: queues.cardAppsPending, to: '/manager/cards', section: 'cards' },
    { icon: PiggyBank, label: 'Investment apps', queue: queues.investmentAppsPending, to: '/manager/investments', section: 'investments' },
    { icon: LifeBuoy, label: 'Open tickets', queue: queues.ticketsOpen, to: '/manager/support', section: 'tickets' },
  ];

  const referenceStats = [
    { section: 'customers', label: 'Customers', value: summary ? String(summary.customers) : '—' },
    { section: 'accounts', label: 'Accounts opened', value: summary ? String(summary.accounts) : '—' },
    { section: 'accounts', label: 'Total deposits', value: summary ? formatINR(summary.totalDeposits) : '—' },
    { section: 'loans', label: 'Active loans', value: summary ? String(summary.activeLoans) : '—' },
    { section: 'loans', label: 'Loan book', value: summary ? formatINR(summary.loanBook) : '—' },
    { section: 'cards', label: 'Cards issued', value: summary ? String(summary.cardsIssued) : '—' },
    { section: 'investments', label: 'Investments', value: summary ? String(summary.investments) : '—' },
    { section: 'branches', label: 'Branches', value: summary ? String(summary.branchesCount ?? 0) : '—' },
  ];

  const filteredEvents = eventFilter === 'PENDING'
    ? (liveEvents?.events || []).filter((e) => e.isPending)
    : (liveEvents?.events || []);

  const kycColumns = [
    {
      key: 'customer', label: 'Applicant',
      render: (r) => (
        <div>
          <p className="font-semibold text-ink-900">{r.customerName || r.customer?.fullName || '—'}</p>
          <p className="font-mono text-xs text-ink-500">{r.customerId}</p>
        </div>
      ),
    },
    { key: 'risk', label: 'Risk', render: (r) => <StatusChip status={r.riskCategory || r.risk || 'UNASSESSED'} /> },
    { key: 'age', label: 'Waiting', render: (r) => <span className="text-[13px] text-ink-600">{ageOf(r.submittedAt)}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusChip status={r.status} /> },
  ];

  const accountColumns = [
    {
      key: 'customer', label: 'Applicant',
      render: (r) => (
        <div>
          <p className="font-semibold text-ink-900">{r.customerName || r.customer?.fullName || r.customerId}</p>
          <p className="font-mono text-xs text-ink-500">{r.productCode || r.productName || 'Account'}</p>
        </div>
      ),
    },
    { key: 'funding', label: 'Initial Funding', align: 'right', render: (r) => <span className="tnum font-semibold">{formatINR(r.initialFunding ?? r.initialFundingAmount ?? 0)}</span> },
    { key: 'age', label: 'Submitted', render: (r) => <span className="text-[13px] text-ink-600">{ageOf(r.submittedAt)}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusChip status={r.status} /> },
  ];

  const loanColumns = [
    {
      key: 'customer', label: 'Applicant',
      render: (r) => (
        <div>
          <p className="font-semibold text-ink-900">{r.customerName || r.customer?.fullName || r.customerId}</p>
          <p className="font-mono text-xs text-ink-500">{r.productName || r.productCode || r.id}</p>
        </div>
      ),
    },
    { key: 'amount', label: 'Requested', align: 'right', render: (r) => <span className="tnum font-semibold">{formatINR(r.amount ?? r.requestedAmount)}</span> },
    { key: 'age', label: 'Submitted', render: (r) => <span className="text-[13px] text-ink-600">{ageOf(r.submittedAt)}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusChip status={r.status} /> },
  ];

  const cardColumns = [
    {
      key: 'customer', label: 'Applicant',
      render: (r) => (
        <div>
          <p className="font-semibold text-ink-900">{r.customerName || r.customer?.fullName || r.customerId}</p>
          <p className="font-mono text-xs text-ink-500">{r.productName || r.cardName || r.cardType || 'Card'}</p>
        </div>
      ),
    },
    { key: 'limit', label: 'Requested Limit', align: 'right', render: (r) => <span className="tnum font-semibold">{r.requestedLimit ? formatINR(r.requestedLimit) : 'Standard'}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusChip status={r.status} /> },
  ];

  const investmentColumns = [
    {
      key: 'customer', label: 'Investor',
      render: (r) => (
        <div>
          <p className="font-semibold text-ink-900">{r.customerName || r.customerId}</p>
          <p className="font-mono text-xs text-ink-500">{r.productCode || r.kind || 'Investment'}</p>
        </div>
      ),
    },
    { key: 'amount', label: 'Amount', align: 'right', render: (r) => <span className="tnum font-semibold">{formatINR(r.principalAmount ?? r.monthlyAmount ?? r.annualAmount ?? 0)}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusChip status={r.status} /> },
  ];

  const ticketColumns = [
    {
      key: 'subject', label: 'Ticket',
      render: (r) => (
        <div>
          <p className="font-semibold text-ink-900">{r.subject || r.id}</p>
          <p className="text-xs text-ink-500">{r.customerName || r.customerId} · {r.category || 'General'}</p>
        </div>
      ),
    },
    { key: 'age', label: 'Opened', render: (r) => <span className="text-[13px] text-ink-600">{ageOf(r.createdAt || r.updatedAt)}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusChip status={r.status} /> },
  ];

  const visibleQueues = [
    can('accounts') && { key: 'accounts', title: 'Account applications', to: '/manager/accounts', rows: previews.accounts, columns: accountColumns, rowKey: (r) => r.id || r.accountApplicationId, emptyTitle: 'No pending account apps', emptyBody: 'New account requests submitted by customers will appear here immediately.' },
    can('kyc') && { key: 'kyc', title: 'KYC verification queue', to: '/manager/kyc', rows: previews.kyc, columns: kycColumns, rowKey: (r) => r.id || r.kycCaseId, emptyTitle: 'KYC queue is clear', emptyBody: 'New identity verification cases awaiting review will appear here.' },
    can('loans') && { key: 'loans', title: 'Loan applications', to: '/manager/loans', rows: previews.loans, columns: loanColumns, rowKey: (r) => r.id || r.loanApplicationId, emptyTitle: 'No pending loan applications', emptyBody: 'Loan applications awaiting sanction or disbursement appear here.' },
    can('cards') && { key: 'cards', title: 'Card applications', to: '/manager/cards', rows: previews.cards, columns: cardColumns, rowKey: (r) => r.id || r.cardApplicationId, emptyTitle: 'No pending card apps', emptyBody: 'Customer credit and debit card requests awaiting approval appear here.' },
    can('investments') && { key: 'investments', title: 'Investment applications', to: '/manager/investments', rows: previews.investments, columns: investmentColumns, rowKey: (r) => r.applicationId || r.id, emptyTitle: 'No pending investment apps', emptyBody: 'Fixed Deposit, RD, SIP and SSY applications awaiting approval appear here.' },
    can('tickets') && { key: 'tickets', title: 'Open support tickets', to: '/manager/support', rows: previews.tickets, columns: ticketColumns, rowKey: (r) => r.id || r.ticketNumber, emptyTitle: 'No open support tickets', emptyBody: 'Customer grievance and service requests will appear here.' },
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-br from-[#981a1d] via-[#561013] to-[#141112] px-5 py-5 text-white shadow-lg border border-white/10 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/80">
              {managerUser?.roleTitle || managerUser?.role || 'Staff'} Console
            </p>
            <h1 className="mt-1 font-sans text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Good day, {managerUser?.fullName || managerUser?.name || 'Operations Team'}
            </h1>
            <p className="mt-1 text-xs text-white/75">
              Live customer requests, queue metrics, and operational approvals tailored to your clearance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-xs font-semibold text-white">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden />
              Live sync{lastSyncedAt ? ` · ${formatDateTime(lastSyncedAt)}` : ''}
            </span>
            <button
              type="button"
              onClick={() => { refreshEvents(); refresh(); }}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink-700 hover:border-bank-primary hover:text-bank-primary disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden />
              Refresh
            </button>
          </div>
        </div>
      </div>

      <FormError message={error} />

      {/* Live Incoming Requests & Events */}
      <section aria-label="Live incoming events">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-midnight-950">Live events &amp; incoming customer requests</h2>
            {liveEvents?.pendingCount > 0 && (
              <span className="rounded-full bg-danger-600 px-2 py-0.5 text-xs font-bold text-white">
                {liveEvents.pendingCount} active
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {[
              { id: 'ALL', label: 'All events' },
              { id: 'PENDING', label: `Pending (${liveEvents?.pendingCount || 0})` },
            ].map((tabItem) => (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setEventFilter(tabItem.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  eventFilter === tabItem.id
                    ? 'bg-bank-primary text-white shadow-xs'
                    : 'bg-white text-ink-600 border border-ink-200 hover:bg-porcelain-50'
                }`}
              >
                {tabItem.label}
              </button>
            ))}
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="No incoming customer events yet"
            body="When customers request a new account, submit KYC, apply for a loan/card/investment, or open a support ticket, the event will stream here in real time."
          />
        ) : (
          <Card className="divide-y divide-ink-100 overflow-hidden shadow-sm">
            {filteredEvents.slice(0, 8).map((ev) => {
              const Icon = eventIcon(ev.section);
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => navigate(ev.to)}
                  className="flex w-full items-center gap-3.5 px-5 py-3.5 text-left transition-colors hover:bg-porcelain-50"
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    ev.isPending ? 'bg-bank-primary-light text-bank-primary' : 'bg-ink-100 text-ink-600'
                  }`}>
                    <Icon className="h-4.5 w-4.5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink-900">{ev.title}</p>
                      <StatusChip status={ev.status} />
                    </div>
                    <p className="mt-0.5 truncate text-[13px] text-ink-600">{ev.detail}</p>
                  </div>
                  <div className="hidden sm:flex shrink-0 items-center gap-2 text-xs text-ink-500">
                    <span>{ev.at ? `${ageOf(ev.at)} ago` : 'Just now'}</span>
                    <ArrowRight className="h-4 w-4 text-ink-300" aria-hidden />
                  </div>
                </button>
              );
            })}
          </Card>
        )}
      </section>

      {/* Queue Tiles */}
      <section aria-label="Work queues">
        <h2 className="mb-3 text-base font-semibold text-midnight-950">Pending queues</h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {tiles.filter(t => can(t.section)).map((t) => (
            <QueueCell
              key={t.label}
              icon={t.icon}
              label={t.label}
              queue={t.queue}
              to={t.to}
              accessible={can(t.section)}
            />
          ))}
        </div>
      </section>

      {/* Operating Picture */}
      <section aria-label="Operating picture">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-midnight-950">Operating picture</h2>
          {can('branches') && (
            <Link to="/manager/branches" className="inline-flex items-center gap-1 text-xs font-semibold text-bank-primary hover:underline">
              <Building2 className="h-3.5 w-3.5" aria-hidden /> Manage Branches
            </Link>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {referenceStats.filter(s => can(s.section)).map((s) => (
            <Card key={s.label} className="p-3.5">
              <p className="tnum font-sans text-lg font-semibold text-ink-900">{s.value}</p>
              <p className="mt-0.5 text-xs text-ink-500">{s.label}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Dynamic Role-Specific Queue Previews */}
      {visibleQueues.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          {visibleQueues.map((q) => (
            <section key={q.key} className="min-w-0">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="text-base font-semibold text-midnight-950">{q.title}</h2>
                <Link to={q.to} className="inline-flex items-center gap-1 text-[13px] font-semibold text-midnight-800 hover:underline">
                  Open queue <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
              {q.rows.length === 0 ? (
                <EmptyState icon={Inbox} title={q.emptyTitle} body={q.emptyBody} />
              ) : (
                <Table
                  columns={q.columns}
                  rows={q.rows}
                  rowKey={q.rowKey}
                  onRowClick={() => navigate(q.to)}
                  minWidthClass="min-w-0"
                />
              )}
            </section>
          ))}
        </div>
      )}

      {/* Recent Decisions & Audit Events */}
      <section aria-label="My recent decisions">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold text-midnight-950">Recent decisions &amp; operational activity</h2>
          {can('audit') && (
            <Link to="/manager/audit" className="inline-flex items-center gap-1 text-[13px] font-semibold text-midnight-800 hover:underline">
              Full audit log <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          )}
        </div>
        {decisions.length === 0 ? (
          <EmptyState
            icon={History}
            title="No decisions recorded yet"
            body="Approvals, rejections, ticket replies and payment events will be listed here from the audit log."
          />
        ) : (
          <Card className="divide-y divide-ink-100">
            {decisions.map((row) => (
              <div key={row.id || `${row.action}-${row.at}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink-900">{statusLabel(row.action)}</p>
                  <p className="text-[13px] text-ink-500">
                    {row.entity || '—'}{row.entityId ? ` · ${row.entityId}` : ''}
                    {row.detail ? ` · ${row.detail}` : ''}
                  </p>
                </div>
                <span className="text-[13px] text-ink-500">{formatDateTime(row.at || row.timestamp)}</span>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}
