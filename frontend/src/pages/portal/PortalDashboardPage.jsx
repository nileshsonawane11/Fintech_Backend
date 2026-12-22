import React, { Suspense, lazy, useState, useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams, Link, NavLink } from 'react-router-dom';
import { useAuth, useDbTick } from '../../context/AuthContext';
import { SectionErrorBoundary } from '../../components/common/RouteErrorBoundary.jsx';
import {
  ArrowLeftRight,
  Bell,
  CheckCircle2,
  CreditCard,
  FileText,
  Home,
  Info,
  Landmark,
  LifeBuoy,
  LogOut,
  PiggyBank,
  Receipt,
  User,
  Users,
  Wallet,
  Lock,
  X,
  XCircle,
} from 'lucide-react';
import { Logo } from '../../components/layout/Header';
import { Button, Input, Modal, PageLoading, useToast } from '../../components/ui.jsx';
import { notificationService } from '../../services/notificationService.js';
import { cardService } from '../../services/cardService.js';
import { accountService } from '../../services/accountService.js';
import { loanService } from '../../services/loanService.js';
import { investmentService } from '../../services/investmentService.js';
import { authService } from '../../services/authService.js';
import { getSetting } from '../../services/api.js';

// Lazy-load portal sections so each tab only fetches its own code chunk
const DashboardSection = lazy(() => import('./sections/DashboardSection'));
const AccountsSection = lazy(() => import('./sections/AccountsSection'));
const AccountDetailSection = lazy(() => import('./sections/AccountDetailSection'));
const TransfersSection = lazy(() => import('./sections/TransfersSection'));
const BeneficiariesSection = lazy(() => import('./sections/BeneficiariesSection'));
const LoansSection = lazy(() => import('./sections/LoansSection'));
const CardsSection = lazy(() => import('./sections/CardsSection'));
const InvestmentsSection = lazy(() => import('./sections/InvestmentsSection'));
const KycSection = lazy(() => import('./sections/KycSection'));
const ApplicationsSection = lazy(() => import('./sections/ApplicationsSection'));
const NotificationsSection = lazy(() => import('./sections/NotificationsSection'));
const ProfileSection = lazy(() => import('./sections/ProfileSection'));
const SupportSection = lazy(() => import('./sections/SupportSection'));

const NAV = [
  { to: '/portal', tab: 'overview', label: 'Overview', icon: Home, end: true },
  { to: '/portal/accounts', tab: 'accounts', label: 'Accounts', icon: Wallet },
  { to: '/portal/transfers', tab: 'transfers', label: 'Pay & Transfer', icon: ArrowLeftRight },
  { to: '/portal/beneficiaries', tab: 'beneficiaries', label: 'Beneficiaries', icon: Users },
  { to: '/portal/loans', tab: 'loans', label: 'Loans', icon: Receipt },
  { to: '/portal/cards', tab: 'cards', label: 'Cards', icon: CreditCard },
  { to: '/portal/investments', tab: 'investments', label: 'Investments', icon: PiggyBank },
  { to: '/portal/kyc', tab: 'kyc', label: 'KYC', icon: FileText },
  { to: '/portal/applications', tab: 'applications', label: 'Applications', icon: Landmark },
  { to: '/portal/notifications', tab: 'notifications', label: 'Notifications', icon: Bell, badge: 'unread' },
  { to: '/portal/support', tab: 'support', label: 'Support', icon: LifeBuoy },
  { to: '/portal/profile', tab: 'profile', label: 'Profile', icon: User },
];

const BOTTOM = ['/portal', '/portal/accounts', '/portal/transfers', '/portal/cards'];
const bottomItems = NAV.filter((n) => BOTTOM.includes(n.to));
const moreItems = NAV.filter((n) => !BOTTOM.includes(n.to));

const SECTION_TITLES = {
  'overview': 'NetBanking Overview',
  'accounts': 'Savings & Current Accounts',
  'account-detail': 'Account Details & Statement',
  'transfers': 'Pay & Transfer',
  'beneficiaries': 'Beneficiaries',
  'loans': 'Loan Accounts & Statements',
  'cards': 'Credit & Debit Cards',
  'investments': 'Deposits & Investments',
  'kyc': 'Identity & KYC Verification',
  'applications': 'Product Applications',
  'notifications': 'Alerts & Notifications',
  'profile': 'Customer Profile & Settings',
  'support': 'Help & Support',
};

export const PortalDashboardPage = () => {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const dbTick = useDbTick('notifications');
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [moreOpen, setMoreOpen] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [asyncUnread, setAsyncUnread] = useState(0);
  const [unreadNotices, setUnreadNotices] = useState([]);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const pathname = location.pathname.replace(/\/$/, '');
  const tabParam = searchParams.get('tab');

  // Sync unread badge & surface approval/rejection notifications on login
  useEffect(() => {
    if (!user?.customerId) return;
    let active = true;
    notificationService.getUnreadCount().then(c => { if (active) setAsyncUnread(c || 0); }).catch(() => {});

    const toArr = (res) => (Array.isArray(res) ? res : res?.data || res?.content || []);
    const DECISION_STATUSES = new Set([
      'APPROVED', 'REJECTED', 'DECLINED', 'ISSUED', 'DISBURSED',
      'SANCTIONED', 'BOOKED', 'INFO_REQUIRED', 'NEEDS_INFO',
    ]);

    Promise.all([
      notificationService.getNotifications({ unreadOnly: true, limit: 10 }).then(toArr).catch(() => []),
      cardService.getCardApplications().then(toArr).catch(() => []),
      accountService.getApplications().then(toArr).catch(() => []),
      loanService.listMyLoanApplications().then(toArr).catch(() => []),
      investmentService.listMyApplications().then(toArr).catch(() => []),
    ]).then(([notifRows, cardApps, accApps, loanApps, invApps]) => {
      if (!active) return;
      const unread = notifRows
        .map((n) => ({ ...n, id: n.notificationId || n.id }))
        .filter((n) => !n.read);

      const appNotices = [];
      const pushAppNotice = (kind, raw, idKey, to) => {
        const appId = raw[idKey] || raw.id;
        const st = String(raw.status || '').toUpperCase();
        if (!appId || !DECISION_STATUSES.has(st)) return;
        const ackKey = `finedge_ack_decision_${user.customerId}_${appId}_${st}`;
        if (localStorage.getItem(ackKey)) return;
        const alreadyInNotifs = unread.some((n) =>
          `${n.title || ''} ${n.message || n.body || ''}`.includes(appId),
        );
        if (alreadyInNotifs) return;
        const isReject = st === 'REJECTED' || st === 'DECLINED';
        const isInfo = st === 'INFO_REQUIRED' || st === 'NEEDS_INFO';
        const statusWord = isReject ? 'Rejected' : isInfo ? 'Information Required' : 'Approved';
        const reasonText = raw.rejectionReason || raw.remarks || '';
        appNotices.push({
          id: `app-${appId}-${st}`,
          _ackKey: ackKey,
          to,
          title: `${kind} Request ${statusWord}`,
          message: isReject
            ? `Your ${kind.toLowerCase()} request (${appId}) was not approved.${reasonText ? ` Reason: ${reasonText}` : ''}`
            : isInfo
              ? `Additional details are required for your ${kind.toLowerCase()} request (${appId}).${reasonText ? ` Note: ${reasonText}` : ''}`
              : `Your ${kind.toLowerCase()} request (${appId}) has been ${st.toLowerCase()}.`,
        });
      };

      cardApps.forEach((a) => pushAppNotice('Card', a, 'cardApplicationId', '/portal/cards'));
      accApps.forEach((a) => pushAppNotice('Account', a, 'accountApplicationId', '/portal/accounts'));
      loanApps.forEach((a) => pushAppNotice('Loan', a, 'loanApplicationId', '/portal/loans'));
      invApps.forEach((a) => pushAppNotice('Investment', a, 'investmentApplicationId', '/portal/investments'));

      const combined = [...unread, ...appNotices];
      setUnreadNotices(combined);
      if (combined.length > 0) {
        const latest = combined[0];
        const seenKey = `finedge_seen_login_toast_${user.customerId}_${latest.id}`;
        if (!sessionStorage.getItem(seenKey)) {
          sessionStorage.setItem(seenKey, '1');
          const text = `${latest.title || ''} ${latest.message || latest.body || ''}`.toLowerCase();
          const tone = text.includes('reject') || text.includes('declin')
            ? 'error'
            : text.includes('approv') || text.includes('issu') || text.includes('activ') || text.includes('disburs') || text.includes('sanction') || text.includes('book')
              ? 'success'
              : 'info';
          toast({
            tone,
            title: latest.title || 'Request update',
            body: latest.message || latest.body || 'You have an unread notification.',
          });
        }
      }
    });
    return () => { active = false; };
  }, [user?.customerId, pathname, tabParam, dbTick, toast]);

  const unreadN = asyncUnread;

  // 15-Minute Session Inactivity Lock
  const lockMinutes = Number(getSetting('inactivityLockMinutes')) || 15;
  const lockSeconds = lockMinutes * 60;
  const [sessionLocked, setSessionLocked] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');

  useEffect(() => {
    if (sessionLocked) return;
    const idleMs = lockSeconds * 1000;
    let deadline = Date.now() + idleMs;
    let timer;
    const checkIdle = () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) setSessionLocked(true);
      else timer = setTimeout(checkIdle, remaining);
    };
    const handleActivity = () => {
      if (Date.now() >= deadline) setSessionLocked(true);
      else deadline = Date.now() + idleMs;
    };
    const events = ['mousemove', 'keydown', 'click'];
    events.forEach(name => window.addEventListener(name, handleActivity));
    checkIdle();
    return () => {
      events.forEach(name => window.removeEventListener(name, handleActivity));
      clearTimeout(timer);
    };
  }, [sessionLocked, lockSeconds]);

  const handleUnlockSession = async (e) => {
    e.preventDefault();
    if (!unlockPassword) {
      setUnlockError('Password required');
      return;
    }

    try {
      await authService.verifySessionPassword(unlockPassword);
      setSessionLocked(false);
      setUnlockPassword('');
      setUnlockError('');
    } catch {
      setUnlockError('Invalid password. Use your account password to resume.');
    }
  };

  // Determine active section from URL path or ?tab= query

  let activeSection = 'overview';
  let accountDetailId = null;

  if (pathname.startsWith('/portal/accounts/')) {
    activeSection = 'account-detail';
    accountDetailId = pathname.replace('/portal/accounts/', '');
  } else if (pathname === '/portal/accounts' || tabParam === 'accounts') {
    activeSection = 'accounts';
  } else if (pathname === '/portal/transfers' || tabParam === 'transfers') {
    activeSection = 'transfers';
  } else if (pathname === '/portal/beneficiaries' || tabParam === 'beneficiaries') {
    activeSection = 'beneficiaries';
  } else if (pathname === '/portal/loans' || tabParam === 'loans') {
    activeSection = 'loans';
  } else if (pathname === '/portal/cards' || tabParam === 'cards') {
    activeSection = 'cards';
  } else if (pathname === '/portal/investments' || tabParam === 'investments') {
    activeSection = 'investments';
  } else if (pathname === '/portal/kyc' || tabParam === 'kyc') {
    activeSection = 'kyc';
  } else if (pathname === '/portal/applications' || tabParam === 'applications' || tabParam === 'requests') {
    activeSection = 'applications';
  } else if (pathname === '/portal/notifications' || tabParam === 'notifications') {
    activeSection = 'notifications';
  } else if (pathname === '/portal/profile' || tabParam === 'profile') {
    activeSection = 'profile';
  } else if (pathname === '/portal/support' || tabParam === 'support') {
    activeSection = 'support';
  } else {
    activeSection = 'overview';
  }

  return (
    <div className="min-h-screen bg-porcelain-100 flex flex-col">
      <div className="flex-1 lg:flex">
      {/* Sidebar ≥ lg — Red-to-Black Branded Navigation */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-gradient-to-b from-[#981a1d] via-[#4a0d10] to-[#111111] px-4 py-5 text-white lg:flex shadow-lg">
        <Link to="/portal" className="flex items-center gap-2.5 px-2" aria-label="FinEdge Bank — home">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 text-white backdrop-blur-xs">
            <Landmark className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <span className="block font-sans text-base font-bold leading-tight text-white">FinEdge Bank</span>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70">NetBanking</span>
          </div>
        </Link>

        {user && (
          <div className="mt-5 rounded-xl border border-white/15 bg-white/10 p-3 text-xs leading-relaxed text-white backdrop-blur-xs">
            <p className="text-[10px] uppercase tracking-wider text-white/70 font-semibold">Active Customer</p>
            <p className="mt-0.5 font-semibold text-white truncate">{user?.fullName || user?.name || ''}</p>
            <p className="font-mono text-[11px] text-white/75 truncate">ID: {user?.customerId || ''}</p>
          </div>
        )}

        <nav className="mt-4 flex-1 min-h-0 space-y-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Customer portal">
          {NAV.map((n) => {
            const isItemActive = (n.end && activeSection === 'overview') || (!n.end && activeSection === n.tab);
            return (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isItemActive
                    ? 'bg-white text-bank-primary font-semibold shadow-sm'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <n.icon className="h-4 w-4 shrink-0" aria-hidden />
                <span className="flex-1">{n.label}</span>
                {n.badge === 'unread' && unreadN > 0 && (
                  <span className={`animate-notification-pop rounded-full px-1.5 py-0.5 text-[11px] font-bold motion-reduce:animate-none ${
                    isItemActive ? 'bg-bank-primary text-white' : 'bg-white text-bank-primary'
                  }`}>{unreadN}</span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="pt-3 border-t border-white/15">
          <button
            type="button"
            onClick={async () => {
              if (logout) await logout();
              navigate('/portal/login');
            }}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" aria-hidden /> Logout Session
          </button>
        </div>
      </aside>

      {/* Main Container with Desktop Top Bar and Mobile Header */}
      <div className="flex-1 flex flex-col min-w-0 bg-porcelain-100">
        {/* Desktop Top Bar ≥ lg */}
        <header className="hidden lg:flex items-center justify-between bg-white border-b border-ink-200/80 px-8 py-3.5 shadow-xs sticky top-0 z-30">
          <div>
            <h1 className="text-lg font-bold text-ink-900">
              {SECTION_TITLES[activeSection] || 'Customer NetBanking'}
            </h1>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 rounded-full border border-ink-200 bg-porcelain-50 px-3 py-1 text-xs text-ink-600">
              <span className="h-2 w-2 rounded-full bg-success-600" aria-hidden />
              <span>{user?.fullName || user?.name || 'Customer'}</span>
              <span className="text-ink-400">·</span>
              <span className="font-mono">{user?.customerId}</span>
            </div>
            <Link
              to="/portal/notifications"
              className="relative p-2 rounded-lg text-ink-600 hover:bg-porcelain-100 hover:text-bank-primary transition-colors"
              aria-label="Notifications"
            >
              <Bell className="h-4.5 w-4.5" />
              {unreadN > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-danger-600 ring-2 ring-white" />
              )}
            </Link>
            <button
              type="button"
              onClick={async () => {
                if (logout) await logout();
                navigate('/');
              }}
              className="flex items-center gap-1.5 text-xs font-semibold text-ink-600 hover:text-danger-600 px-2.5 py-1.5 rounded-lg hover:bg-danger-50 transition-colors"
            >
              <LogOut className="h-4 w-4" /> Logout
            </button>
          </div>
        </header>

        {/* Mobile Top Header */}
        <header className="sticky top-0 z-40 flex items-center justify-between bg-white px-4 py-2.5 lg:hidden border-b border-ink-200 shadow-xs">
          <Link to="/portal" className="flex items-center gap-2" aria-label="FinEdge Bank Home">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-bank-primary text-white shadow-xs">
              <Landmark className="h-4 w-4" />
            </span>
            <span className="font-sans font-bold text-ink-900 text-base">FinEdge</span>
          </Link>

          <div className="flex items-center gap-2 relative">
            <Link
              to="/portal/notifications"
              className="relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-ink-600 hover:text-bank-primary transition-colors"
              aria-label="View notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadN > 0 && (
                <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-danger-500 ring-2 ring-white" />
              )}
            </Link>

            <button
              type="button"
              onClick={() => setAvatarMenuOpen((v) => !v)}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-full bg-bank-primary-light border border-bank-primary-border text-bank-primary text-xs font-bold px-2 py-1"
              aria-expanded={avatarMenuOpen}
              aria-label="User profile and settings"
            >
              <span>{user?.fullName?.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase() || 'CU'}</span>
            </button>

            {avatarMenuOpen && (
              <div className="absolute right-0 top-12 z-50 w-60 rounded-xl border border-ink-200 bg-white p-3 shadow-modal animate-scale-in text-left">
                <div className="pb-2 border-b border-ink-100">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Signed In As</p>
                  <p className="text-sm font-semibold text-ink-900 truncate">{user?.fullName || user?.name || 'Customer'}</p>
                  <p className="font-mono text-xs text-ink-500 truncate">ID: {user?.customerId}</p>
                </div>
                <div className="py-2 space-y-1">
                  <Link
                    to="/portal/profile"
                    onClick={() => setAvatarMenuOpen(false)}
                    className="flex min-h-[44px] items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-ink-800 hover:bg-porcelain-100 transition-colors"
                  >
                    <User className="h-4 w-4 text-bank-primary" /> Profile & Security
                  </Link>
                  <Link
                    to="/portal/support"
                    onClick={() => setAvatarMenuOpen(false)}
                    className="flex min-h-[44px] items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-ink-800 hover:bg-porcelain-100 transition-colors"
                  >
                    <LifeBuoy className="h-4 w-4 text-bank-primary" /> Help & Support
                  </Link>
                </div>
                <div className="pt-2 border-t border-ink-100">
                  <button
                    type="button"
                    onClick={async () => {
                      setAvatarMenuOpen(false);
                      if (logout) await logout();
                      navigate('/portal/login');
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-danger-600 hover:bg-danger-50 transition-colors"
                  >
                    <LogOut className="h-4 w-4" /> Logout Session
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Main Content View */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-5 sm:px-6 lg:pb-10 lg:pt-7">
          {!bannerDismissed && unreadNotices.length > 0 && activeSection !== 'notifications' && (
            <div className="mb-5 space-y-2">
              {unreadNotices.slice(0, 3).map((n) => {
                const text = `${n.title || ''} ${n.message || n.body || ''}`.toLowerCase();
                const isReject = text.includes('reject') || text.includes('declin');
                const isApprove = text.includes('approv') || text.includes('issu') || text.includes('activ') || text.includes('disburs');
                return (
                  <div
                    key={n.id}
                    role="status"
                    className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
                      isReject
                        ? 'border-danger-600/30 bg-danger-50/60 text-danger-700'
                        : isApprove
                          ? 'border-success-600/30 bg-success-50/60 text-ink-900'
                          : 'border-midnight-200 bg-porcelain-50 text-ink-800'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {isReject ? (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-600" aria-hidden />
                      ) : isApprove ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-600" aria-hidden />
                      ) : (
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-bank-primary" aria-hidden />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-ink-900">{n.title || 'Request status update'}</p>
                        {(n.message || n.body) && (
                          <p className="mt-0.5 text-[13px] text-ink-700">{n.message || n.body}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {n.to && (
                        <Link
                          to={n.to}
                          onClick={async () => {
                            setUnreadNotices((prev) => prev.filter((x) => x.id !== n.id));
                            if (n._ackKey) {
                              localStorage.setItem(n._ackKey, '1');
                            } else {
                              setAsyncUnread((c) => Math.max(0, c - 1));
                              await notificationService.markRead(n.id).catch(() => {});
                            }
                          }}
                          className="rounded-md border border-bank-primary/30 bg-white px-2.5 py-1 text-xs font-semibold text-bank-primary hover:bg-bank-primary-light transition-colors"
                        >
                          Open
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          setUnreadNotices((prev) => prev.filter((x) => x.id !== n.id));
                          if (n._ackKey) {
                            localStorage.setItem(n._ackKey, '1');
                          } else {
                            setAsyncUnread((c) => Math.max(0, c - 1));
                            await notificationService.markRead(n.id).catch(() => {});
                          }
                        }}
                        className="rounded-md border border-ink-200 bg-white px-2.5 py-1 text-xs font-medium text-ink-700 hover:bg-porcelain-100 transition-colors"
                      >
                        {n._ackKey ? 'Dismiss' : 'Mark read'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBannerDismissed(true)}
                        className="rounded p-1 text-ink-400 hover:bg-white/60 hover:text-ink-700 transition-colors"
                        aria-label="Dismiss notifications"
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  </div>
                );
              })}
              {unreadNotices.length > 3 && (
                <div className="text-right">
                  <Link to="/portal/notifications" className="text-xs font-semibold text-bank-primary hover:underline">
                    View all {unreadNotices.length} unread notifications →
                  </Link>
                </div>
              )}
            </div>
          )}
          <div key={activeSection} className="animate-portal-crossfade motion-reduce:animate-none">
            <SectionErrorBoundary title={`Unable to load ${activeSection}`}>
              <Suspense fallback={<PageLoading />}>
                {activeSection === 'overview' && <DashboardSection key={user?.customerId} unread={unreadN} />}
                {activeSection === 'accounts' && <AccountsSection />}
                {activeSection === 'account-detail' && <AccountDetailSection accountId={accountDetailId} />}
                {activeSection === 'transfers' && <TransfersSection />}
                {activeSection === 'beneficiaries' && <BeneficiariesSection />}
                {activeSection === 'loans' && <LoansSection />}
                {activeSection === 'cards' && <CardsSection />}
                {activeSection === 'investments' && <InvestmentsSection />}
                {activeSection === 'kyc' && <KycSection />}
                {activeSection === 'applications' && <ApplicationsSection />}
                {activeSection === 'notifications' && <NotificationsSection />}
                {activeSection === 'profile' && <ProfileSection />}
                {activeSection === 'support' && <SupportSection />}
              </Suspense>
            </SectionErrorBoundary>
          </div>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-ink-200 bg-white lg:hidden shadow-modal pb-[env(safe-area-inset-bottom)]" aria-label="Primary mobile nav">
        <div className="grid grid-cols-5">
          {bottomItems.map((n) => {
            const isItemActive = (n.end && activeSection === 'overview') || (!n.end && activeSection === n.tab);
            return (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 py-1.5 text-xs font-medium transition-colors ${
                  isItemActive ? 'text-bank-primary font-bold' : 'text-ink-600 hover:text-bank-primary'
                }`}
              >
                {isItemActive && <span className="absolute inset-x-5 top-0 h-[3px] rounded-full bg-bank-primary" aria-hidden />}
                <n.icon className="h-5 w-5" aria-hidden />
                <span className="truncate">{n.label.replace('Pay & Transfer', 'Transfer').replace('Overview', 'Home')}</span>
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 py-1.5 text-xs font-medium transition-colors ${
              moreOpen || moreItems.some((m) => activeSection === m.tab) ? 'text-bank-primary font-bold' : 'text-ink-600 hover:text-bank-primary'
            }`}
            aria-expanded={moreOpen}
            aria-label="More navigation sections"
          >
            {(moreOpen || moreItems.some((m) => activeSection === m.tab)) && (
              <span className="absolute inset-x-5 top-0 h-[3px] rounded-full bg-bank-primary" aria-hidden />
            )}
            <Landmark className="h-5 w-5" aria-hidden />
            <span className="truncate">More</span>
            {unreadN > 0 && !moreOpen && (
              <span className="absolute right-4 top-2 h-2 w-2 rounded-full bg-danger-500 ring-2 ring-white" />
            )}
          </button>
        </div>
        {moreOpen && (
          <div className="grid grid-cols-2 gap-1.5 border-t border-ink-100 bg-porcelain-50 px-3 py-3 max-h-[50vh] overflow-y-auto">
            {moreItems.map((n) => {
              const isSectionActive = activeSection === n.tab;
              return (
                <NavLink
                  key={n.to}
                  to={n.to}
                  onClick={() => setMoreOpen(false)}
                  className={`flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    isSectionActive
                      ? 'bg-bank-primary-light text-bank-primary font-bold shadow-xs'
                      : 'text-ink-700 bg-white border border-ink-100 hover:bg-bank-primary-light/50'
                  }`}
                >
                  <n.icon className={`h-4 w-4 shrink-0 ${isSectionActive ? 'text-bank-primary' : 'text-ink-500'}`} aria-hidden />
                  <span className="truncate flex-1">{n.label}</span>
                  {n.badge === 'unread' && unreadN > 0 && (
                    <span className="rounded-full bg-danger-600 px-1.5 py-0.5 text-xs font-bold text-white shrink-0">
                      {unreadN}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </div>
        )}
      </nav>

      </div>
      {/* Session Inactivity Lock Modal */}
      {sessionLocked && (
        <Modal
          open={sessionLocked}
          onClose={() => {}}
          title="Session Paused Due to Inactivity"
        >
          <div className="space-y-4 text-center py-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
              <Lock className="h-6 w-6" />
            </div>
            <p className="text-xs text-ink-600 leading-relaxed">
              Your NetBanking session was paused after {lockMinutes} minutes of inactivity to protect your account. Enter your password to resume where you left off.
            </p>
            {unlockError && <p className="text-xs text-danger-600 font-medium">{unlockError}</p>}
            <form onSubmit={handleUnlockSession} className="space-y-3">
              <Input
                type="password"
                value={unlockPassword}
                onChange={(e) => setUnlockPassword(e.target.value)}
                placeholder="Enter account password"
                autoFocus
              />
              <Button variant="primary" type="submit" className="w-full">
                Resume Secure Session
              </Button>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default PortalDashboardPage;
