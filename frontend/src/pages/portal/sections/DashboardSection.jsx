import { traceData } from '../../../lib/trace.js';
import Reveal from '../../../components/Reveal.jsx';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarClock,
  ChevronRight,
  CreditCard,
  Eye,
  EyeOff,
  FileCheck2,
  PiggyBank,
  Receipt,
  Search,
  TrendingDown,
  TrendingUp,
  Download,
  Wallet,
  X,
} from 'lucide-react';
import {
  Button, Card, EmptyState, PageLoading, StatusChip, Stepper,
} from '../../../components/ui.jsx';
import { useAuth, usePanelReads } from '../../../context/AuthContext.jsx';
import { accountService } from '../../../services/accountService.js';
import { customerService } from '../../../services/customerService.js';
import { loanService } from '../../../services/loanService.js';
import { notificationService } from '../../../services/notificationService.js';
import { investmentService } from '../../../services/investmentService.js';
import { cardService } from '../../../services/cardService.js';
import { formatDate, formatDateTime, formatINR, formatSignedINR, maskAccount, productDisplayName } from '../../../lib/format.js';
import { FD } from '../../../data/products.js';

const ACCOUNT_TYPE_LABELS = {
  SAVINGS: 'Everyday Savings',
  CURRENT: 'Trade Current',
  SALARY: 'Payroll Salary',
  STUDENT: 'Campus Student',
  MINOR: 'Sprout Minor',
};

function typeLabel(type) {
  if (!type) return 'Account';
  return ACCOUNT_TYPE_LABELS[type] + " (" + String(type).charAt(0) + String(type).slice(1).toLowerCase() + ")" || String(type).charAt(0) + String(type).slice(1).toLowerCase();
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

const maxFdRate = Math.max(...(FD.rateGrid || []).map(g => g.senior || 0));
const maxFdRateSub = `FD up to ${maxFdRate.toFixed(2)}% p.a.`;

const TOP_FREQUENT_ACTIONS = [
  { to: '/portal/transfers', label: 'Transfer Funds', sub: 'NEFT, IMPS & UPI', icon: ArrowLeftRight },
  { to: '/portal/transfers?mode=upi', label: 'Pay Bills & UPI', sub: 'Utilities & merchants', icon: Receipt },
  { to: '/portal/accounts', label: 'View Statement', sub: 'Download reports', icon: Download },
  { to: '/portal/cards', label: 'Manage Cards', sub: 'Limits & freeze', icon: CreditCard },
  { to: '/portal/investments', label: 'Book Deposit', sub: maxFdRateSub, icon: PiggyBank },
];

const ACTIVE_APP_STATUSES = ['SUBMITTED', 'DOCUMENT_VERIFICATION', 'UNDER_REVIEW', 'INFO_REQUIRED', 'PENDING_APPROVAL', 'PENDING_REVIEW', 'APPROVED', 'PENDING', 'BOOKED'];

const PORTAL_SERVICES = [
  {
    title: 'Accounts & Statements',
    section: 'Accounts',
    to: '/portal/accounts',
    description: 'View accounts, balances, passbook and download statement',
    keywords: ['account', 'accounts', 'savings', 'current', 'salary', 'balance', 'passbook', 'statement', 'download statement', 'all accounts']
  },
  {
    title: 'Apply for an Account',
    section: 'Accounts',
    to: '/portal/accounts?action=apply',
    description: 'Open a new savings, current, salary, student or minor account',
    keywords: ['open account', 'apply account', 'new account', 'apply for an account', 'savings account', 'current account']
  },
  {
    title: 'Funds Transfer (NEFT, RTGS, IMPS)',
    section: 'Transfers',
    to: '/portal/transfers',
    description: 'Transfer money between accounts or to external payees',
    keywords: ['transfer', 'funds transfer', 'neft', 'rtgs', 'imps', 'send money', 'quick pay', 'payment']
  },
  {
    title: 'UPI & Bill Payments',
    section: 'Transfers',
    to: '/portal/transfers?mode=upi',
    description: 'Pay utility bills, merchants and send UPI payments',
    keywords: ['upi', 'bill', 'bill payment', 'pay bills', 'utilities', 'electricity', 'recharge']
  },
  {
    title: 'Manage Beneficiaries',
    section: 'Beneficiaries',
    to: '/portal/beneficiaries',
    description: 'Add, view, and manage saved payees and beneficiaries',
    keywords: ['beneficiary', 'beneficiaries', 'payee', 'add beneficiary', 'manage beneficiaries', 'saved account']
  },
  {
    title: 'Cards Management',
    section: 'Cards',
    to: '/portal/cards',
    description: 'Manage debit and credit cards, view PIN & card details',
    keywords: ['cards', 'credit card', 'debit card', 'card management', 'card']
  },
  {
    title: 'Block Card (Temporary / Permanent)',
    section: 'Cards',
    to: '/portal/cards',
    description: 'Temporarily freeze or permanently block your card for security',
    keywords: ['block card', 'block', 'freeze card', 'temporary block', 'permanent block', 'unblock card', 'lock card', 'lost card']
  },
  {
    title: 'Card Transaction Limits',
    section: 'Cards',
    to: '/portal/cards',
    description: 'Set per-channel daily limits for ATM, POS, E-commerce and Contactless',
    keywords: ['card limits', 'limits', 'atm limit', 'pos limit', 'ecommerce limit', 'contactless limit', 'channel limits', 'daily limit']
  },
  {
    title: 'Apply for a Card',
    section: 'Cards',
    to: '/portal/cards',
    description: 'Apply for FinEdge credit or debit cards against your account',
    keywords: ['apply card', 'apply for card', 'new card', 'credit card application', 'debit card application']
  },
  {
    title: 'Fixed Deposit (FD)',
    section: 'Investments',
    to: '/portal/investments',
    description: 'Book a high-yield term Fixed Deposit with flexible tenures',
    keywords: ['fd', 'fixed deposit', 'book fd', 'term deposit', 'investments', 'deposits', 'rates']
  },
  {
    title: 'Recurring Deposit (RD)',
    section: 'Investments',
    to: '/portal/investments',
    description: 'Start a monthly Recurring Deposit savings plan',
    keywords: ['rd', 'recurring deposit', 'book rd', 'monthly deposit', 'investments']
  },
  {
    title: 'Systematic Investment Plan (SIP)',
    section: 'Investments',
    to: '/portal/investments',
    description: 'Automate mutual fund and wealth creation with monthly SIP',
    keywords: ['sip', 'systematic investment plan', 'mutual funds', 'start sip', 'investments']
  },
  {
    title: 'Sukanya Samriddhi Yojana (SSY)',
    section: 'Investments',
    to: '/portal/investments',
    description: 'Government-backed high-yield savings for the girl child',
    keywords: ['ssy', 'sukanya samriddhi', 'girl child scheme', 'open ssy', 'investments']
  },
  {
    title: 'Loans & Credit Facility',
    section: 'Loans',
    to: '/portal/loans',
    description: 'View active loans, outstanding principal, EMI schedule and repayment',
    keywords: ['loans', 'loan', 'borrow', 'credit', 'emi', 'repayment', 'outstanding']
  },
  {
    title: 'Apply for a Loan',
    section: 'Loans',
    to: '/portal/loans',
    description: 'Apply for personal loan, home loan, car loan or education loan',
    keywords: ['apply loan', 'apply for loan', 'personal loan', 'home loan', 'car loan', 'auto loan', 'new loan']
  },
  {
    title: 'KYC Document Verification',
    section: 'KYC',
    to: '/portal/kyc',
    description: 'Upload and verify PAN, Aadhaar, address proof and photo',
    keywords: ['kyc', 'know your customer', 'pan', 'aadhaar', 'documents', 'upload kyc', 'identity verification', 'address proof']
  },
  {
    title: 'Profile & Personal Details',
    section: 'Profile',
    to: '/portal/profile',
    description: 'Manage personal details, registered address, phone and email',
    keywords: ['profile', 'personal details', 'address', 'email', 'mobile', 'settings', 'account details']
  },
  {
    title: 'Customer Support & Helpdesk',
    section: 'Support',
    to: '/portal/support',
    description: 'Raise a support ticket, track inquiries or contact assistance',
    keywords: ['support', 'help', 'helpdesk', 'ticket', 'raise ticket', 'complaint', 'dispute', 'customer care']
  },
  {
    title: 'Notifications & Alerts',
    section: 'Notifications',
    to: '/portal/notifications',
    description: 'View system notices, transaction alerts and account communications',
    keywords: ['notifications', 'alerts', 'messages', 'inbox', 'updates']
  }
];

function SubHead({ title, action }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-base font-semibold text-ink-900">{title}</h2>
      {action}
    </div>
  );
}

function TextLink({ to, children }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1 text-sm font-semibold text-midnight-800 hover:text-midnight-600">
      {children} <ArrowRight className="h-4 w-4" aria-hidden />
    </Link>
  );
}

export default function DashboardPage({ unread = 0 }) {
  const { user } = useAuth();
  const customerId = user?.customerId;

  const [loading, setLoading] = useState(true);
  const [summaryReady, setSummaryReady] = useState(false);
  const [summaryError, setSummaryError] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [accounts, setAccounts] = useState([]);
  const [recentTxns, setRecentTxns] = useState([]);
  const [monthTxns, setMonthTxns] = useState([]);
  const [kycStatus, setKycStatus] = useState(null);
  const [applications, setApplications] = useState([]);
  const [holdings, setHoldings] = useState([]);
  const [cards, setCards] = useState([]);
  const [loans, setLoans] = useState([]);
  const [beneficiaries, setBeneficiaries] = useState([]);
  const { read, refresh } = usePanelReads(
    customerId, 'accounts cards cardApps accountApps loans investments kyc support beneficiaries'
  );
  const loadVersion = useRef(0);
  const [openTicketsCount, setOpenTicketsCount] = useState(0);

  // Privacy-conscious balance toggle (persisted)
  const [showBalance, setShowBalance] = useState(() => {
    try {
      return localStorage.getItem('finedge_show_balance') !== 'false';
    } catch {
      return true;
    }
  });

  const toggleShowBalance = () => {
    setShowBalance((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('finedge_show_balance', String(next));
      } catch {}
      return next;
    });
  };

  // Search and filter on transactions
  const [txnSearch, setTxnSearch] = useState('');
  const [txnFilter, setTxnFilter] = useState('ALL'); // 'ALL' | 'CREDIT' | 'DEBIT'

  // Part 10: Customer dashboard service search facility
  const [serviceSearch, setServiceSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [selectedSearchIdx, setSelectedSearchIdx] = useState(0);
  const searchContainerRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    function handleClickOutside(e) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setSearchFocused(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const searchResults = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return [];
    return PORTAL_SERVICES.filter((svc) => {
      const matchTitle = svc.title.toLowerCase().includes(q);
      const matchSec = svc.section.toLowerCase().includes(q);
      const matchDesc = svc.description.toLowerCase().includes(q);
      const matchKeywords = (svc.keywords || []).some((k) => k.toLowerCase().includes(q));
      return matchTitle || matchSec || matchDesc || matchKeywords;
    });
  }, [serviceSearch]);

  const handleSearchKeyDown = (e) => {
    if (!searchFocused && serviceSearch) setSearchFocused(true);
    if (searchResults.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedSearchIdx((prev) => (prev + 1) % searchResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedSearchIdx((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = searchResults[selectedSearchIdx] || searchResults[0];
      if (chosen) {
        navigate(chosen.to);
        setServiceSearch('');
        setSearchFocused(false);
      }
    } else if (e.key === 'Escape') {
      setSearchFocused(false);
    }
  };

  const handleSelectService = (svc) => {
    navigate(svc.to);
    setServiceSearch('');
    setSearchFocused(false);
  };

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    traceData('PortalDashboard');
    if (!customerId) { setLoading(false); setLoadError('Session unavailable. Please sign in again.'); return; }
    let balanceReady = false;
    try {
      const toArr = (v) => (Array.isArray(v) ? v : v?.data || v?.content || []);
      // Show the balance as soon as accounts return, even on a slow statement service.
      const accountsRequest = read('accounts', () => accountService.getAccounts().then(toArr))
        .then(rows => {
          if (version === loadVersion.current) {
            balanceReady = true;
            setAccounts(rows);
            setLoading(false);
            setLoadError('');
          }
          return rows;
        });
      // Statement reads depend only on accounts, not every dashboard widget.
      const transactionsRequest = read('accounts:transactions', () => accountsRequest.then(accs => Promise.all(accs.map(async account => {
        const rows = toArr(await accountService.getTransactions(account.accountId || account.id, { limit: 25 }));
        return rows.map(row => ({ ...row, account }));
      }))));

      // Update independent widgets as soon as each service responds so one slow service doesn't block the rest.
      const settleHoldings = read('investments', () => investmentService.listMyInvestments().then(toArr))
        .then(hlds => { if (version === loadVersion.current) setHoldings(hlds || []); })
        .catch(() => {});
      const settleCards = read('cards', () => cardService.getCards().then(toArr))
        .then(crds => { if (version === loadVersion.current) setCards(crds || []); })
        .catch(() => {});
      const settleLoans = read('loans', () => loanService.listMyLoans().then(toArr))
        .then(myLoans => { if (version === loadVersion.current) setLoans(myLoans || []); })
        .catch(() => {});
      const settleBeneficiaries = read('beneficiaries', () => accountService.getBeneficiaries().then(toArr))
        .then(bens => { if (version === loadVersion.current) setBeneficiaries(bens || []); })
        .catch(() => {});
      const settleTickets = read('support', () => notificationService.listMyTickets().then(toArr))
        .then(myTickets => {
          if (version === loadVersion.current) {
            setOpenTicketsCount(myTickets.filter((t) => ['OPEN', 'IN_PROGRESS', 'PENDING'].includes(String(t.status || 'OPEN').toUpperCase())).length);
          }
        })
        .catch(() => {});
      const settleTxns = transactionsRequest
        .then(perAccount => {
          if (version !== loadVersion.current) return;
          setSummaryReady(true);
          setSummaryError(false);
          const allTxns = (perAccount || []).flat().sort((a, b) => String(b.valueDate || b.date || b.createdAt || '').localeCompare(String(a.valueDate || a.date || a.createdAt || '')));
          setRecentTxns(allTxns.slice(0, 12));
          const now = new Date();
          const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
          setMonthTxns(allTxns.filter(t => String(t.valueDate || t.createdAt || '').slice(0, 7) === currentYearMonth));
        })
        .catch(() => {
          if (version === loadVersion.current) {
            setSummaryReady(true);
            setSummaryError(true);
          }
        });

      const [, profile, kycInfo, rawAccApps, rawLoanApps, rawCardApps, rawInvApps] = await Promise.all([
        accountsRequest,
        read('kyc:profile', () => customerService.getProfile()).catch(() => null),
        read('kyc', () => customerService.getKycStatus()).catch(() => null),
        read('accountApps', () => accountService.getApplications({}).then(toArr)).catch(() => []),
        read('loans:applications', () => loanService.listMyLoanApplications().then(toArr)).catch(() => []),
        read('cardApps', () => cardService.getCardApplications().then(toArr)).catch(() => []),
        read('investments:applications', () => investmentService.listMyApplications().then(toArr)).catch(() => []),
        settleHoldings,
        settleCards,
        settleLoans,
        settleBeneficiaries,
        settleTickets,
        settleTxns,
      ]);
      if (version !== loadVersion.current) return;
      const apps = [
        ...rawAccApps.map((a) => ({ ...a, _category: 'Account', initialFundingAmount: a.initialFundingAmount ?? a.initialFunding ?? 0 })),
        ...rawLoanApps.map((l) => ({ ...l, _category: 'Loan', productName: l.productName || l.productCode || 'Loan Application', initialFundingAmount: l.requestedAmount ?? l.amount ?? 0 })),
        ...rawCardApps.map((c) => ({ ...c, _category: 'Card', productName: c.productName || c.cardName || c.cardType || 'Card Application', initialFundingAmount: c.requestedLimit ?? 0 })),
        ...rawInvApps.map((i) => ({ ...i, _category: 'Investment', productName: i.productName || i.productCode || 'Investment Application', initialFundingAmount: i.principalAmount ?? i.monthlyAmount ?? i.annualAmount ?? 0 })),
      ].sort((a, b) => new Date(b.submittedAt || b.appliedAt || b.createdAt || 0) - new Date(a.submittedAt || a.appliedAt || a.createdAt || 0));

      let status = kycInfo?.status || profile?.kycStatus || profile?.customer?.kycStatus || profile?.kycCase?.status || 'NOT_SUBMITTED';
      if (status === 'APPROVED') status = 'VERIFIED';
      setKycStatus(status);
      setApplications((apps || []).filter((a) => ACTIVE_APP_STATUSES.includes(String(a.status || '').toUpperCase())));

    } catch (err) {
      if (version !== loadVersion.current) return;
      if (balanceReady) setSummaryError(true);
      else setLoadError(err.message || 'We could not load your dashboard. Please try again.');
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [customerId, read]);

  useEffect(() => { load(); return () => { loadVersion.current++; }; }, [load]);

  if (loading) return <PageLoading />;

  if (loadError) {
    return (
      <EmptyState
        variant="error"
        icon={Wallet}
        title="Your dashboard didn’t load"
        body={loadError}
        action={<Button onClick={() => refresh()}>Try again</Button>}
      />
    );
  }

  const totalBalance = accounts.reduce((sum, a) => sum + (Number(a.balance) || 0), 0);
  const primaryAccount = accounts[0] || null;
  const firstName = (user?.name || user?.fullName || '').split(' ')[0] || 'there';
  const lastLogin = user?.lastLogin || user?.lastLoginAt;
  const money = (v) => (showBalance ? formatINR(v) : '••••••');

  // Month Cash Flow calculations over defined calendar window
  const now = new Date();
  const currentMonthLabel = now.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  const monthCredits = monthTxns
    .filter((t) => t.direction === 'CREDIT')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const monthDebits = monthTxns
    .filter((t) => t.direction === 'DEBIT')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);


  // Real deposits snapshot from holdings
  const totalHoldingsPrincipal = holdings.reduce(
    (sum, h) => sum + Number(h.depositAmount || h.principal || h.monthlyInstallment || h.annualDeposit || 0),
    0
  );

  // Cards snapshot
  const creditCards = cards.filter((c) => c.kind === 'CREDIT');
  const totalCreditOutstanding = creditCards.reduce((sum, c) => sum + Number(c.outstanding || 0), 0);

  // Fix 10: Upcoming obligations strip
  const thirtyDaysFromNow = new Date(Date.now() + 30 * 86400 * 1000).toISOString().split('T')[0];
  const todayStr = new Date().toISOString().split('T')[0];

  const upcomingLoan = loans.find((l) => l.status === 'ACTIVE' && l.nextEmiDate);
  const maturingDeposits = holdings.filter(
    (h) => h.status === 'ACTIVE' && h.maturityDate && h.maturityDate >= todayStr && h.maturityDate <= thirtyDaysFromNow
  );
  const activeSips = holdings.filter((h) => h.status === 'ACTIVE' && h.kind === 'SIP');

  const hasObligations = Boolean(upcomingLoan || maturingDeposits.length > 0 || activeSips.length > 0);

  const filteredTxns = recentTxns.filter((t) => {
    if (txnFilter === 'CREDIT' && t.direction !== 'CREDIT') return false;
    if (txnFilter === 'DEBIT' && t.direction !== 'DEBIT') return false;
    if (txnSearch.trim()) {
      const q = txnSearch.toLowerCase();
      const descMatch = (t.description || '').toLowerCase().includes(q);
      const refMatch = (t.referenceNumber || t.reference || '').toLowerCase().includes(q);
      const amtMatch = String(t.amount || '').includes(q);
      return descMatch || refMatch || amtMatch;
    }
    return true;
  });

  return (
    <div className="space-y-8">
      {/* Greeting row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-sans text-2xl font-semibold text-midnight-950 sm:text-3xl">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-1 text-[13px] text-ink-500">
            Customer ID: <span className="font-mono font-medium text-ink-800">{user?.customerId || ''}</span>
            {lastLogin ? <> · Last sign-in: {formatDateTime(lastLogin)}</> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {kycStatus && (
            <Link
              to="/portal/kyc"
              className="inline-flex items-center gap-2 rounded-lg border border-ink-200 bg-white px-3 py-2 text-xs font-semibold text-ink-800 transition-colors hover:border-midnight-400 shadow-sm"
            >
              <span>KYC</span>
              <StatusChip status={kycStatus} />
            </Link>
          )}
          <Link
            to="/portal/notifications"
          className="inline-flex items-center gap-2 rounded-lg border border-ink-200 bg-white px-3.5 py-2 text-sm font-medium text-midnight-900 transition-colors hover:border-midnight-400 shadow-sm"
        >
          <Bell className="h-4 w-4 text-ink-600" aria-hidden />
          <span>Notifications</span>
          {unread > 0 && (
            <span className="rounded-full bg-danger-600 px-1.5 py-0.5 text-xs font-bold text-white">{unread}</span>
          )}
        </Link>
        </div>
      </div>

      {/* Part 10: Service Search Facility */}
      <div ref={searchContainerRef} className="relative z-20">
        <div className="relative">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
            <Search className="h-4 w-4 text-ink-400" aria-hidden />
          </div>
          <input
            type="text"
            role="combobox"
            aria-expanded={searchFocused && Boolean(serviceSearch.trim())}
            aria-controls="dashboard-service-results"
            aria-autocomplete="list"
            className="w-full rounded-xl border border-ink-200 bg-white py-3 pl-10 pr-10 text-sm font-medium text-ink-900 placeholder:text-ink-400 focus:border-bank-primary focus:outline-none focus:ring-2 focus:ring-bank-primary/20 shadow-xs transition"
            placeholder="Search banking services (e.g., 'block card', 'FD', 'statement', 'KYC', 'beneficiary')..."
            value={serviceSearch}
            onChange={(e) => {
              setServiceSearch(e.target.value);
              setSelectedSearchIdx(0);
              setSearchFocused(true);
            }}
            onFocus={() => setSearchFocused(true)}
            onKeyDown={handleSearchKeyDown}
          />
          {serviceSearch && (
            <button
              type="button"
              onClick={() => { setServiceSearch(''); setSearchFocused(false); }}
              className="absolute inset-y-0 right-0 flex items-center pr-3 text-ink-400 hover:text-ink-600"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Dropdown Results */}
        {searchFocused && serviceSearch.trim() && (
          <div
            id="dashboard-service-results"
            role="listbox"
            className="absolute left-0 right-0 top-full mt-2 max-h-80 overflow-y-auto rounded-xl border border-ink-200 bg-white shadow-xl py-2 z-30"
          >
            {searchResults.length > 0 ? (
              searchResults.map((svc, idx) => {
                const isSelected = idx === selectedSearchIdx;
                return (
                  <button
                    key={`${svc.title}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectService(svc)}
                    onMouseEnter={() => setSelectedSearchIdx(idx)}
                    className={`flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left transition ${
                      isSelected ? 'bg-porcelain-100' : 'hover:bg-porcelain-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-ink-900">{svc.title}</span>
                        <span className="rounded bg-bank-primary/10 px-1.5 py-0.5 text-xs font-bold uppercase tracking-wider text-bank-primary">
                          {svc.section}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-500 truncate">{svc.description}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-ink-400 shrink-0 mt-1" />
                  </button>
                );
              })
            ) : (
              <div className="p-4 text-center text-sm text-ink-500">
                No matching banking services found for "<span className="font-semibold text-ink-800">{serviceSearch}</span>".
              </div>
            )}
          </div>
        )}
      </div>

      {/* KYC Alert if not verified */}
      {kycStatus && kycStatus !== 'VERIFIED' && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warning-600/30 bg-warning-50 px-4 py-3.5">
          <FileCheck2 className="h-5 w-5 shrink-0 text-warning-600" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink-900">
              {kycStatus === 'NOT_SUBMITTED'
                ? 'Complete your statutory KYC verification'
                : (kycStatus === 'INFO_REQUIRED' || kycStatus === 'REJECTED')
                  ? 'Action required on your KYC verification'
                  : 'Your statutory KYC review is in progress'}
            </p>
            <p className="text-[13px] leading-relaxed text-ink-600">
              Transactions and high-value limits will activate once identity verification is approved.
            </p>
          </div>
          <StatusChip status={kycStatus} />
          <Link to="/portal/kyc">
            <Button size="sm">Review KYC Documents</Button>
          </Link>
        </div>
      )}

      {/* IDFC-style Hero Balance + Quick Actions */}
      <Reveal treatment="B" staggerIndex={0}>
        <div className="space-y-4">
          <div className="rounded-2xl bg-gradient-to-br from-[#981a1d] via-[#561013] to-[#141112] px-5 py-6 text-white shadow-lg border border-white/10 sm:px-7">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/80">Total Balance</p>
                  <button
                    type="button"
                    onClick={toggleShowBalance}
                    className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-white/25 transition-colors"
                    title={showBalance ? 'Click to hide balance' : 'Click to reveal balance'}
                  >
                    {showBalance ? (
                      <>
                        <EyeOff className="h-3 w-3" />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3 w-3" />
                        <span>Show</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="tnum mt-2 font-sans text-3xl font-bold tracking-tight sm:text-4xl text-white">{money(totalBalance)}</p>
                <p className="mt-1 text-xs text-white/75">
                  Across {accounts.length} active {accounts.length === 1 ? 'account' : 'accounts'}
                </p>
              </div>

              {primaryAccount && (
                <Link
                  to={`/portal/accounts/${primaryAccount.accountId}`}
                  className="flex items-center gap-3 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-white backdrop-blur-xs transition-colors hover:bg-white/20"
                >
                  <div className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-white">{typeLabel(primaryAccount.accountType)}</span>
                    <span className="tnum block text-[11px] text-white/75">{maskAccount(primaryAccount.accountNumber)}</span>
                  </div>
                  <span className="tnum text-sm font-bold text-white">{money(primaryAccount.balance)}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-white/75" aria-hidden />
                </Link>
              )}
            </div>
          </div>

          <Card className="overflow-hidden border border-ink-200/80 shadow-xs">
            <div className="grid grid-cols-2 gap-px bg-ink-100 sm:grid-cols-3 lg:grid-cols-5">
              {TOP_FREQUENT_ACTIONS.map((q) => (
                <Link
                  key={q.to + q.label}
                  to={q.to}
                  className="bg-white p-4 transition-all hover:bg-bank-primary/[0.025] group"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-bank-primary-light text-bank-primary group-hover:bg-bank-primary group-hover:text-white transition-colors">
                    <q.icon className="h-5 w-5" aria-hidden />
                  </div>
                  <span className="mt-3 block text-sm font-semibold text-ink-900">{q.label}</span>
                  <span className="mt-0.5 block text-xs text-ink-500">{q.sub}</span>
                </Link>
              ))}
            </div>
            {beneficiaries.length > 0 && (
              <div className="border-t border-ink-100 bg-porcelain-50/70 px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[13px] font-semibold text-ink-700">Pay again:</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {beneficiaries.slice(0, 4).map((b) => (
                      <Link
                        key={b.id}
                        to={`/portal/transfers?beneficiary=${b.id}`}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-ink-800 hover:border-bank-primary hover:text-bank-primary transition-colors"
                      >
                        <span>{b.name}</span>
                        <span className="text-ink-400">· {b.bankName}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>
      </Reveal>

      {summaryError && (
        <div role="alert" className="flex items-center gap-3 text-sm">
          Some dashboard information is unavailable.
          <Button size="sm" onClick={() => refresh()}>Retry</Button>
        </div>
      )}
      {!summaryReady && !summaryError && <p role="status">Loading activity and applications…</p>}
      {summaryReady && <>
      {/* Upcoming obligations */}
      {hasObligations && (
        <section aria-label="Upcoming Obligations">
          <SubHead title="Upcoming Obligations" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {upcomingLoan && (
              <Card className="p-4 shadow-sm border border-ink-100">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-midnight-50 text-midnight-800">
                    <CalendarClock className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-ink-500">Next Loan EMI</p>
                    <p className="tnum font-sans text-base font-semibold text-midnight-950">
                      {formatINR(upcomingLoan.emi || upcomingLoan.monthlyEmi)}
                    </p>
                    <p className="mt-0.5 text-[13px] text-ink-600">
                      Due on {formatDate(upcomingLoan.nextEmiDate)} · {upcomingLoan.productName}
                    </p>
                    <Link to="/portal/loans" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-midnight-800 hover:text-midnight-600">
                      View loan schedule <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              </Card>
            )}

            {maturingDeposits.length > 0 && (
              <Card className="p-4 shadow-sm border border-ink-100">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-bank-primary/20 text-bank-primary">
                    <PiggyBank className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-ink-500">Deposit Maturing Soon</p>
                    <p className="tnum font-sans text-base font-semibold text-midnight-950">
                      {formatINR(maturingDeposits[0].maturityAmount || maturingDeposits[0].depositAmount)}
                    </p>
                    <p className="mt-0.5 text-[13px] text-ink-600">
                      Matures on {formatDate(maturingDeposits[0].maturityDate)} · {maturingDeposits[0].productName}
                    </p>
                    <Link to="/portal/investments" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-midnight-800 hover:text-midnight-600">
                      View deposit holdings <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              </Card>
            )}

            {activeSips.length > 0 && (
              <Card className="p-4 shadow-sm border border-ink-100">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-success-50 text-success-600">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-ink-500">Upcoming SIP Instalment</p>
                    <p className="tnum font-sans text-base font-semibold text-midnight-950">
                      {formatINR(activeSips[0].monthlyAmount)}
                    </p>
                    <p className="mt-0.5 text-[13px] text-ink-600">
                      Debit day: {activeSips[0].debitDate || 5}th of each month · {activeSips[0].productName}
                    </p>
                    <Link to="/portal/investments" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-midnight-800 hover:text-midnight-600">
                      Manage SIPs <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              </Card>
            )}
          </div>
        </section>
      )}

      {/* Frequent Actions integrated into hero above */}

      {/* Accounts & Quick Portfolio Distribution */}
      <section>
        <SubHead title="Your Accounts" action={<TextLink to="/portal/accounts">View all accounts</TextLink>} />
        {accounts.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No accounts registered yet"
            body="Once your verification is complete and accounts are allocated, they will appear here with live ledger balances."
            action={<Link to="/portal/kyc"><Button size="sm">Submit KYC</Button></Link>}
          />
        ) : (
          <Card className="divide-y divide-ink-100 overflow-hidden shadow-sm">
            {accounts.map((a) => (
              <Link
                key={a.accountId}
                to={`/portal/accounts/${a.accountId}`}
                className="flex items-center gap-3 px-4 py-4 transition-colors hover:bg-midnight-50/60 sm:px-5"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-midnight-50 text-midnight-800">
                  <Wallet className="h-5 w-5" />
                </div>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink-900">{typeLabel(a.accountType)}</span>
                  <span className="tnum block text-[13px] text-ink-500">
                    {maskAccount(a.accountNumber)} {a.openedAt ? `· Opened ${formatDate(a.openedAt)}` : ''}
                  </span>
                </span>
                {a.status && a.status !== 'ACTIVE' && <StatusChip status={a.status} className="hidden sm:inline-flex" />}
                <div className="text-right">
                  <span className="tnum block text-sm font-bold text-ink-900">{money(a.balance)}</span>
                  <span className="text-[13px] text-ink-500">Available</span>
                </div>
                <ChevronRight className="h-4.5 w-4.5 shrink-0 text-ink-300" aria-hidden />
              </Link>
            ))}
          </Card>
        )}
      </section>

      {/* Defined Window: Cash Flow Overview */}
      <section aria-label="Monthly Cashflow Snapshot">
        <SubHead title={`Cash flow — ${currentMonthLabel}`} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-success-50 text-success-600">
                <TrendingUp className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs text-ink-500">Total Credits</p>
                <p className="tnum font-sans text-base font-semibold text-success-700">
                  {summaryError ? 'Unavailable' : showBalance ? formatINR(monthCredits) : '••••••'}
                </p>
              </div>
            </div>
          </Card>
          <Card className="p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-danger-50 text-danger-600">
                <TrendingDown className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs text-ink-500">Total Debits</p>
                <p className="tnum font-sans text-base font-semibold text-ink-900">
                  {summaryError ? 'Unavailable' : showBalance ? formatINR(monthDebits) : '••••••'}
                </p>
              </div>
            </div>
          </Card>
          <Card className="p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-midnight-50 text-midnight-800">
                <CreditCard className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs text-ink-500">Cards</p>
                {creditCards.length > 0 ? (
                  <p className="tnum font-sans text-base font-semibold text-ink-900">
                    {showBalance ? formatINR(totalCreditOutstanding) : '••••••'}
                  </p>
                ) : (
                  <p className="font-sans text-base font-semibold text-ink-900">
                    <Link to="/portal/cards" className="text-xs text-midnight-700 underline hover:text-midnight-900">
                      {cards.length} active debit {cards.length === 1 ? 'card' : 'cards'} →
                    </Link>
                  </p>
                )}
              </div>
            </div>
          </Card>
          <Card className="p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-bank-primary/20 text-bank-primary">
                <PiggyBank className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs text-ink-500">Deposits</p>
                {totalHoldingsPrincipal > 0 ? (
                  <p className="tnum font-sans text-base font-semibold text-ink-900">
                    {showBalance ? formatINR(totalHoldingsPrincipal) : '••••••'}
                  </p>
                ) : (
                  <p className="font-sans text-base font-semibold text-ink-900">
                    <Link to="/portal/investments" className="text-xs text-midnight-700 underline hover:text-midnight-900">
                      No deposits yet →
                    </Link>
                  </p>
                )}
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* Full Customer Facility Overview */}
      <section aria-label="Portfolio & Facility Overview">
        <SubHead title="Your Banking Portfolio" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Accounts', value: String(accounts.length), sub: 'Open accounts', to: '/portal/accounts' },
            { label: 'Cards', value: String(cards.length), sub: 'Active cards', to: '/portal/cards' },
            { label: 'Loans', value: String(loans.length), sub: loans.length > 0 ? 'Active facilities' : 'Explore offers', to: '/portal/loans' },
            { label: 'Investments', value: String(holdings.length), sub: 'FD / RD / SIP / SSY', to: '/portal/investments' },
            { label: 'Applications', value: String(applications.length), sub: 'In progress', to: '/portal/applications' },
            { label: 'Support', value: String(openTicketsCount), sub: openTicketsCount > 0 ? 'Open tickets' : 'Help desk', to: '/portal/support' },
          ].map((item) => (
            <Link key={item.label} to={item.to} className="block">
              <Card className="p-3.5 h-full hover:border-midnight-400 transition-colors shadow-sm">
                <p className="tnum font-sans text-xl font-bold text-midnight-950">{item.value}</p>
                <p className="mt-0.5 text-xs font-semibold text-ink-800">{item.label}</p>
                <p className="mt-0.5 text-xs text-ink-500">{item.sub}</p>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* Dual Column: Filterable Transactions & Active Applications */}
      <div className="grid gap-8 lg:grid-cols-5">
        
        {/* Recent Transactions with Search & Debit/Credit Filters */}
        <section className="min-w-0 lg:col-span-3">
          <SubHead title="Recent Transactions" action={<TextLink to="/portal/accounts">Detailed Statements</TextLink>} />
          
          <Card className="overflow-hidden shadow-sm">
            {/* Filter and Search Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b border-ink-100 bg-porcelain-50 p-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-400" />
                <input
                  type="text"
                  placeholder="Search description, ref, or amount..."
                  value={txnSearch}
                  onChange={(e) => setTxnSearch(e.target.value)}
                  className="w-full rounded-lg border border-ink-200 bg-white py-2 pl-9 pr-3 text-base text-ink-900 placeholder:text-ink-400 focus:border-midnight-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1">
                {['ALL', 'CREDIT', 'DEBIT'].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setTxnFilter(f)}
                    className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      txnFilter === f
                        ? 'bg-bank-primary text-white shadow-xs'
                        : 'bg-white text-ink-600 border border-ink-200 hover:bg-porcelain-100'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {summaryError ? (
              <p className="p-8 text-center text-sm">Transactions unavailable.</p>
            ) : filteredTxns.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-ink-500">
                No transactions match your search filter.
              </div>
            ) : (
              <div className="divide-y divide-ink-100">
                {filteredTxns.map((t, idx) => {
                  const isCredit = t.direction === 'CREDIT';
                  return (
                    <div key={idx || `${t.accountId}-${t.reference}-${t.valueDate}`} className="flex items-center gap-3 px-4 py-3.5 sm:px-5 hover:bg-midnight-50/40 transition-colors">
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${isCredit ? 'bg-success-50 text-success-600' : 'bg-ink-100 text-ink-600'}`}>
                        {isCredit
                          ? <ArrowDownLeft className="h-4 w-4" aria-hidden />
                          : <ArrowUpRight className="h-4 w-4" aria-hidden />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink-900">{t.description}</span>
                        <span className="block text-[13px] text-ink-500">
                          {formatDate(t.valueDate)} · <span className="font-mono">{t.referenceNumber || 'TXN-SIM'}</span> · {typeLabel(t.account?.accountType)}
                        </span>
                      </span>
                      <div className="text-right">
                        <span className={`tnum block text-sm font-semibold ${isCredit ? 'text-success-600' : 'text-ink-900'}`}>
                          {showBalance ? formatSignedINR(isCredit ? t.amount : -Number(t.amount)) : '••••••'}
                        </span>
                        <span className={`text-[13px] font-medium ${isCredit ? 'text-success-600' : 'text-ink-500'}`}>
                          {isCredit ? 'Credit' : 'Debit'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </section>

        {/* Active Applications */}
        <section className="min-w-0 lg:col-span-2">
          <SubHead title="Active Applications" action={<TextLink to="/portal/applications">Track All</TextLink>} />
          {applications.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No applications in progress"
              body="Loan and card applications you submit will show real-time status right here."
              action={<Link to="/portal/loans"><Button size="sm">Explore Loans</Button></Link>}
            />
          ) : (
            <div className="space-y-3">
              {applications.slice(0, 5).map((app, i) => (
                <Card key={app.id || app.accountApplicationId || app.applicationId || app.cardApplicationId || i} className="p-4 shadow-sm border border-ink-100">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink-900">
                        {productDisplayName(app) || app.productCode || 'FinEdge Facility'}
                      </p>
                      <p className="tnum mt-0.5 text-[13px] text-ink-500">
                        {showBalance ? formatINR(app.initialFundingAmount) : "•••••"} · Submitted {formatDate(app.submittedAt || app.appliedAt || app.createdAt)}
                      </p>
                    </div>
                    <StatusChip status={app.status} />
                  </div>

                  {Array.isArray(app.steps) && app.steps.length > 0 && (
                    <div className="mt-3">
                      <Stepper steps={app.steps.map((s) => ({ ...s, date: s.date ? formatDate(s.date) : undefined }))} />
                    </div>
                  )}

                  <Link
                    to="/portal/applications"
                    className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-midnight-800 hover:text-midnight-600"
                  >
                    View application details <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </Card>
              ))}
            </div>
          )}
        </section>

      </div>
      </>}
    </div>
  );
}
