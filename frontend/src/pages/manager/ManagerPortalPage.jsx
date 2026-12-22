import React, { Suspense, lazy } from 'react';
import { useLocation, useNavigate, NavLink, Link } from 'react-router-dom';
import { useAuth, usePanelReads } from '../../context/AuthContext';
import StaffEventsBell from '../../components/manager/StaffEventsBell';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  CreditCard,
  FileSearch,
  FileText,
  Info,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Receipt,
  ShieldCheck,
  ShieldAlert,
  TrendingUp,
  Users,
  Landmark,
  KeyRound,
  X,
  XCircle,
} from 'lucide-react';
import { Button, PageLoading } from '../../components/ui.jsx';
import { SectionErrorBoundary } from '../../components/common/RouteErrorBoundary.jsx';
import { hasSectionAccess, managerService } from '../../services/managerService.js';

// Lazy-load manager sections so each operations tab only loads its own bundle
const ManagerDashboardSection = lazy(() => import('./sections/ManagerDashboardSection'));
const ManagerCustomersSection = lazy(() => import('./sections/ManagerCustomersSection'));
const ManagerKycSection = lazy(() => import('./sections/ManagerKycSection'));
const ManagerAccountsSection = lazy(() => import('./sections/ManagerAccountsSection'));
const ManagerCardsSection = lazy(() => import('./sections/ManagerCardsSection'));
const ManagerLoansSection = lazy(() => import('./sections/ManagerLoansSection'));
const ManagerInvestmentsSection = lazy(() => import('./sections/ManagerInvestmentsSection'));
const ManagerStaffSection = lazy(() => import('./sections/ManagerStaffSection'));
const ManagerAuditSection = lazy(() => import('./sections/ManagerAuditSection'));
const ManagerReportsSection = lazy(() => import('./sections/ManagerReportsSection'));
const ManagerTicketsSection = lazy(() => import('./sections/ManagerTicketsSection'));
const ManagerUserManagementSection = lazy(() => import('./sections/ManagerUserManagementSection'));
const ManagerRolesPermissionsSection = lazy(() => import('./sections/ManagerRolesPermissionsSection'));
const ManagerProductCatalogueSection = lazy(() => import('./sections/ManagerProductCatalogueSection'));
const ManagerSiteContentSection = lazy(() => import('./sections/ManagerSiteContentSection'));
const ManagerPlatformSettingsSection = lazy(() => import('./sections/ManagerPlatformSettingsSection'));
const ManagerBranchesSection = lazy(() => import('./sections/ManagerBranchesSection'));
const ManagerNotificationsSection = lazy(() => import('./sections/ManagerNotificationsSection'));
import { Package, Globe, Sliders, Building2 } from 'lucide-react';

const NAV_ITEMS = [
  { group: 'Work queues' },
  { section: 'dashboard', to: '/manager/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { section: 'notifications', to: '/manager/notifications', label: 'Notifications', icon: Bell },
  { section: 'kyc', to: '/manager/kyc', label: 'KYC Queue', icon: ShieldCheck },
  { section: 'accounts', to: '/manager/account-applications', altTo: '/manager/accounts', label: 'Account Applications', icon: FileText },
  { section: 'loans', to: '/manager/loans', label: 'Loan Applications', icon: Receipt },
  { section: 'investments', to: '/manager/investments', altTo: '/manager/investment-applications', label: 'Investment Applications', icon: TrendingUp },
  { section: 'cards', to: '/manager/card-applications', altTo: '/manager/cards', label: 'Card Applications', icon: CreditCard },
  { section: 'tickets', to: '/manager/tickets', altTo: '/manager/support', label: 'Support Tickets', icon: LifeBuoy },
  { group: 'Records' },
  { section: 'customers', to: '/manager/customers', label: 'Customers', icon: Users },
  { section: 'audit', to: '/manager/audit-logs', altTo: '/manager/audit', label: 'Audit Log', icon: FileSearch },
  { section: 'reports', to: '/manager/reports', label: 'Reports', icon: BarChart3 },
  { group: 'Admin' },
  { section: 'staff', to: '/manager/users', altTo: '/manager/staff', label: 'Staff & Roles', icon: ShieldCheck },
  { group: 'Administration', adminOnly: true },
  { section: 'user-management', to: '/manager/user-management', label: 'User Management', icon: Users, adminOnly: true },
  { section: 'roles-permissions', to: '/manager/roles-permissions', label: 'Roles & Permissions', icon: KeyRound, adminOnly: true },
  { section: 'product-catalogue', to: '/manager/product-catalogue', label: 'Product Catalogue', icon: Package, adminOnly: true },
  { section: 'branches', to: '/manager/branches', label: 'Branches & IFSC', icon: Building2, adminOnly: true },
  { section: 'site-content', to: '/manager/site-content', label: 'Site Content', icon: Globe, adminOnly: true },
  { section: 'platform-settings', to: '/manager/platform-settings', label: 'Platform Settings', icon: Sliders, adminOnly: true },
];



const MANAGER_TITLES = {
  'dashboard': 'Executive Overview & Queues',
  'notifications': 'Staff Notifications & Live Events',
  'customers': 'Customer Directory & Profiles',
  'kyc': 'KYC Verification & Document Queue',
  'accounts': 'Savings & Current Account Applications',
  'cards': 'Card Issuance & Limit Applications',
  'loans': 'Credit Underwriting & Loan Queue',
  'investments': 'Term Deposit & Investment Applications',
  'tickets': 'Customer Service & Grievance Tickets',
  'audit': 'Statutory Audit & Operational Logs',
  'reports': 'Regulatory & Financial MIS Reports',
  'staff': 'Staff Directory & Access Control',
  'user-management': 'Internal User Administration',
  'roles-permissions': 'Role Definitions & Permissions',
  'product-catalogue': 'Core Product Catalogue & Tariffs',
  'branches': 'Branch & IFSC Directory',
  'site-content': 'Public Content & Marketing CMS',
  'platform-settings': 'Platform & Operational Settings',
};

export const ManagerPortalPage = () => {
  const { managerUser, managerLogout } = useAuth();
  const { read, refresh: refreshEvents } = usePanelReads(
    managerUser, 'kyc notifications accountApps loans cardApps investments support', true
  );
  // Desktop and mobile bells and the dashboard use the same event snapshot.
  const [events, setEvents] = React.useState({ events: [], pendingCount: 0 });
  const [actionNotice, setActionNotice] = React.useState(null);

  React.useEffect(() => {
    const onToast = (e) => {
      const detail = e?.detail;
      if (!detail || (!detail.title && !detail.body)) return;
      setActionNotice({
        id: detail.id,
        tone: detail.tone || 'success',
        title: detail.title,
        body: detail.body,
        role: managerUser?.roleTitle || managerUser?.role || 'Staff',
        actor: managerUser?.fullName || managerUser?.name || 'Staff member',
        at: detail.at || new Date().toISOString(),
      });
      if (detail.tone !== 'error') {
        refreshEvents?.();
      }
    };
    window.addEventListener('finedge:toast', onToast);
    return () => window.removeEventListener('finedge:toast', onToast);
  }, [managerUser?.roleTitle, managerUser?.role, managerUser?.fullName, managerUser?.name, refreshEvents]);
  React.useEffect(() => {
    if (!managerUser) return;
    let active = true;
    managerService.getLiveEvents({ managerUser, limit: 16, read })
      .then(result => { if (active) setEvents(result); })
      .catch(() => {}); // Preserve the last snapshot during a temporary outage.
    return () => { active = false; };
  }, [managerUser, read]);
  const navigate = useNavigate();
  const location = useLocation();

  const pathname = location.pathname.replace(/\/$/, '');

  let activeSection = 'dashboard';

  if (pathname === '/manager/dashboard' || pathname === '/manager') {
    activeSection = 'dashboard';
  } else if (pathname === '/manager/notifications') {
    activeSection = 'notifications';
  } else if (pathname === '/manager/customers') {
    activeSection = 'customers';
  } else if (pathname === '/manager/kyc') {
    activeSection = 'kyc';
  } else if (pathname === '/manager/account-applications' || pathname === '/manager/accounts') {
    activeSection = 'accounts';
  } else if (pathname === '/manager/card-applications' || pathname === '/manager/cards') {
    activeSection = 'cards';
  } else if (pathname === '/manager/loans') {
    activeSection = 'loans';
  } else if (pathname === '/manager/investments' || pathname === '/manager/investment-applications') {
    activeSection = 'investments';
  } else if (pathname === '/manager/users' || pathname === '/manager/roles' || pathname === '/manager/permissions' || pathname === '/manager/staff') {
    activeSection = 'staff';
  } else if (pathname === '/manager/audit-logs' || pathname === '/manager/audit') {
    activeSection = 'audit';
  } else if (pathname === '/manager/reports') {
    activeSection = 'reports';
  } else if (pathname === '/manager/tickets' || pathname === '/manager/support') {
    activeSection = 'tickets';
  } else if (pathname === '/manager/user-management') {
    activeSection = 'user-management';
  } else if (pathname === '/manager/roles-permissions') {
    activeSection = 'roles-permissions';
  } else if (pathname === '/manager/product-catalogue') {
    activeSection = 'product-catalogue';
  } else if (pathname === '/manager/branches') {
    activeSection = 'branches';
  } else if (pathname === '/manager/site-content') {
    activeSection = 'site-content';
  } else if (pathname === '/manager/platform-settings') {
    activeSection = 'platform-settings';
  }

  const handleLogout = async () => {
    if (managerLogout) await managerLogout();
    navigate('/manager/login');
  };

  const isAllowed = hasSectionAccess(activeSection, managerUser);

  // Filter NAV items based on current staff role permissions
  const isAdmin = managerUser?.role === 'ADMIN';
  const visibleNav = [];
  let currentGroup = null;
  let currentGroupItems = [];

  NAV_ITEMS.forEach((item) => {
    if (item.group) {
      if (item.adminOnly && !isAdmin) return;
      if (currentGroup && currentGroupItems.length > 0) {
        visibleNav.push(currentGroup, ...currentGroupItems);
      }
      currentGroup = item;
      currentGroupItems = [];
    } else {
      if (item.adminOnly && !isAdmin) return;
      if (hasSectionAccess(item.section, managerUser)) {
        currentGroupItems.push(item);
      }
    }
  });
  if (currentGroup && currentGroupItems.length > 0) {
    visibleNav.push(currentGroup, ...currentGroupItems);
  }

  return (
    <div className="min-h-screen bg-porcelain-100 flex flex-col">
      <div className="flex-1 lg:flex">
      {/* Desktop Sidebar — Red-to-Black Staff Operations Navigation */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-gradient-to-b from-[#8f181c] via-[#430c0f] to-[#111111] px-3 py-5 text-white lg:flex shadow-lg">
        <div className="px-3">
          <Link to="/manager/dashboard" className="flex items-center gap-2.5" aria-label="FinEdge Bank — home">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 text-white backdrop-blur-xs">
              <Landmark className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <span className="block font-sans text-base font-bold leading-tight text-white">FinEdge Bank</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70">Staff Console</span>
            </div>
          </Link>
        </div>

        <div className="mt-5 mx-2 rounded-xl border border-white/15 bg-white/10 p-3 text-xs leading-relaxed text-white backdrop-blur-xs">
          <p className="text-[10px] uppercase tracking-wider text-white/70 font-semibold">Staff Clearance</p>
          <p className="mt-0.5 font-semibold text-white truncate">{managerUser?.fullName || managerUser?.name || 'Chief Branch Manager'}</p>
          <p className="text-[11px] text-white/75 truncate">{managerUser?.roleTitle || managerUser?.role || 'BANK_MANAGER'}</p>
        </div>

        <nav className="mt-4 flex-1 min-h-0 space-y-0.5 overflow-y-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Staff console">
          {visibleNav.map((n, i) =>
            n.group ? (
              <p key={i} className="px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">
                {n.group}
              </p>
            ) : (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) => {
                  const isCurrent = isActive || pathname === n.altTo;
                  return `relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isCurrent
                      ? 'bg-white text-bank-primary font-semibold shadow-sm'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`;
                }}
              >
                {() => (
                  <>
                    <n.icon className="h-4 w-4 shrink-0" aria-hidden />
                    <span className="flex-1">{n.label}</span>
                  </>
                )}
              </NavLink>
            )
          )}
        </nav>

        <div className="pt-3 border-t border-white/15 px-1">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" aria-hidden /> Logout Session
          </button>
        </div>
      </aside>

      {/* Main Operations Container with Desktop Top Bar and Mobile Header */}
      <div className="flex-1 flex flex-col min-w-0 bg-porcelain-100">
        {/* Desktop Top Bar ≥ lg */}
        <header className="hidden lg:flex items-center justify-between bg-white border-b border-ink-200/80 px-8 py-3.5 shadow-xs sticky top-0 z-30">
          <div>
            <h1 className="text-lg font-bold text-ink-900">
              {MANAGER_TITLES[activeSection] || 'Operations Terminal'}
            </h1>
          </div>
          <div className="flex items-center gap-4"><StaffEventsBell data={events} refreshEvents={refreshEvents} />
            <div className="flex items-center gap-2 rounded-full border border-ink-200 bg-porcelain-50 px-3 py-1 text-xs text-ink-600">
              <span className="h-2 w-2 rounded-full bg-bank-primary" aria-hidden />
              <span>{managerUser?.fullName || managerUser?.name || 'Staff User'}</span>
              <span className="text-ink-400">·</span>
              <span className="font-semibold text-ink-900">{managerUser?.roleTitle || managerUser?.role || 'STAFF'}</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1.5 text-xs font-semibold text-ink-600 hover:text-danger-600 px-2.5 py-1.5 rounded-lg hover:bg-danger-50 transition-colors"
            >
              <LogOut className="h-4 w-4" /> Logout
            </button>
          </div>

        </header>

        {/* Mobile Top Header */}
        <header className="sticky top-0 z-40 flex items-center justify-between bg-white px-4 py-2.5 lg:hidden border-b border-ink-200 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link to="/manager/dashboard" className="flex items-center gap-2 shrink-0" aria-label="FinEdge Bank Home">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-bank-primary text-white shadow-xs">
                <Landmark className="h-4 w-4" />
              </span>
              <span className="font-sans font-bold text-ink-900 text-sm">Staff Ops</span>
            </Link>
            <span className="inline-block truncate rounded-full bg-porcelain-100 px-2.5 py-0.5 text-xs font-semibold text-ink-900 border border-ink-200">{managerUser?.roleTitle || managerUser?.role || 'BANK_MANAGER'}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <StaffEventsBell data={events} refreshEvents={refreshEvents} />
          
          <button
            onClick={handleLogout}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-ink-600 hover:text-danger-600 transition-colors"
            aria-label="Logout Staff Session"
          >
            <LogOut className="h-4 w-4" /> <span>Logout</span>
          </button>
          </div>
        </header>

        {/* Mobile Nav Strip */}
        <nav className="flex gap-1.5 overflow-x-auto border-b border-ink-200 bg-white px-3 py-2 lg:hidden [scrollbar-width:none] touch-pan-x" aria-label="Staff mobile nav">
          {visibleNav.filter((n) => n.to).map((n) => {
            const isCurrent = pathname === n.to || pathname === n.altTo;
            return (
              <Link
                key={n.to}
                to={n.to}
                className={`whitespace-nowrap min-h-[44px] inline-flex items-center rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
                  isCurrent ? 'bg-bank-primary text-white shadow-xs' : 'bg-porcelain-50 text-ink-700 border border-ink-200 hover:border-bank-primary'
                }`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>

        {/* Main Operations Container */}
        <main className="w-full flex-1 px-4 py-5 sm:px-6 lg:py-7 overflow-x-auto">
        {actionNotice && (
          <div
            role="status"
            aria-live="polite"
            className={`mb-5 flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
              actionNotice.tone === 'error'
                ? 'border-danger-600/30 bg-danger-50/60 text-danger-700'
                : actionNotice.tone === 'info'
                  ? 'border-midnight-300 bg-porcelain-50 text-ink-800'
                  : 'border-success-600/30 bg-success-50/60 text-ink-900'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {actionNotice.tone === 'error' ? (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-600" aria-hidden />
              ) : actionNotice.tone === 'info' ? (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-bank-primary" aria-hidden />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-600" aria-hidden />
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-700 border border-ink-200/80">
                    {actionNotice.role}
                  </span>
                  {actionNotice.title && <span className="font-semibold text-ink-900">{actionNotice.title}</span>}
                  <span className="text-xs text-ink-500">
                    {new Date(actionNotice.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
                {actionNotice.body && <p className="mt-0.5 text-[13px] text-ink-700">{actionNotice.body}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="rounded p-1 text-ink-400 hover:bg-white/60 hover:text-ink-700 transition-colors"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
        {!isAllowed ? (
          <div className="mx-auto max-w-lg rounded-xl border border-danger-200 bg-white p-8 text-center shadow-card mt-12">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-danger-50 text-danger-600">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="font-sans text-xl font-semibold text-midnight-950">Access Denied</h2>
            <p className="mt-2 text-sm text-ink-600 leading-relaxed">
              Your staff clearance level ({managerUser?.roleTitle || managerUser?.role || 'Staff'}) lacks permissions for this section. Direct operational actions are prohibited.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Button variant="secondary" onClick={() => navigate('/manager/dashboard')}>Return to Dashboard</Button>
            </div>
          </div>
        ) : (
          <SectionErrorBoundary title={'Unable to load ' + activeSection}>
            <Suspense fallback={<PageLoading />}>
              {activeSection === 'dashboard' && <ManagerDashboardSection liveEvents={events} refreshEvents={refreshEvents} />}
              {activeSection === 'notifications' && <ManagerNotificationsSection liveEvents={events} refreshEvents={refreshEvents} />}
              {activeSection === 'customers' && <ManagerCustomersSection />}
              {activeSection === 'kyc' && <ManagerKycSection />}
              {activeSection === 'accounts' && <ManagerAccountsSection />}
              {activeSection === 'cards' && <ManagerCardsSection />}
              {activeSection === 'loans' && <ManagerLoansSection />}
              {activeSection === 'investments' && <ManagerInvestmentsSection />}
              {activeSection === 'staff' && <ManagerStaffSection />}
              {activeSection === 'audit' && <ManagerAuditSection />}
              {activeSection === 'reports' && <ManagerReportsSection />}
              {activeSection === 'tickets' && <ManagerTicketsSection />}
              {activeSection === 'user-management' && <ManagerUserManagementSection />}
              {activeSection === 'roles-permissions' && <ManagerRolesPermissionsSection />}
              {activeSection === 'product-catalogue' && <ManagerProductCatalogueSection />}
              {activeSection === 'branches' && <ManagerBranchesSection />}
              {activeSection === 'site-content' && <ManagerSiteContentSection />}
              {activeSection === 'platform-settings' && <ManagerPlatformSettingsSection />}
            </Suspense>
          </SectionErrorBoundary>
        )}
      </main>
      </div>
    </div>
  </div>
  );
};

export default ManagerPortalPage;
