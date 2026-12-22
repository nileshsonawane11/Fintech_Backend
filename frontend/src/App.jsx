import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AccessibilityProvider } from './context/AccessibilityContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/common/UIComponents';
import { ScrollToTop } from './components/common/ScrollToTop';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { RouteErrorBoundary, RouteSuspenseFallback } from './components/common/RouteErrorBoundary';

import { HomePage } from './pages/HomePage';

const AccountsPage = lazy(() => import('./pages/AccountsPage').then(m => ({ default: m.AccountsPage })));
const LoansPage = lazy(() => import('./pages/LoansPage').then(m => ({ default: m.LoansPage })));
const CardsPage = lazy(() => import('./pages/CardsPage').then(m => ({ default: m.CardsPage })));
const InvestmentsPage = lazy(() => import('./pages/InvestmentsPage').then(m => ({ default: m.InvestmentsPage })));
const CalculatorsPage = lazy(() => import('./pages/CalculatorsPage').then(m => ({ default: m.CalculatorsPage })));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage').then(m => ({ default: m.ProductDetailPage })));

// Lazy-loaded Legal & Regulatory Pages
const PrivacyPolicyPage = lazy(() => import('./pages/legal/PrivacyPolicyPage').then(m => ({ default: m.PrivacyPolicyPage })));
const TermsConditionsPage = lazy(() => import('./pages/legal/TermsConditionsPage').then(m => ({ default: m.TermsConditionsPage })));
const DisclosuresPage = lazy(() => import('./pages/legal/DisclosuresPage').then(m => ({ default: m.DisclosuresPage })));
const GrievanceRedressalPage = lazy(() => import('./pages/legal/GrievanceRedressalPage').then(m => ({ default: m.GrievanceRedressalPage })));
const FairPracticeCodePage = lazy(() => import('./pages/legal/FairPracticeCodePage').then(m => ({ default: m.FairPracticeCodePage })));
const ScheduleOfChargesPage = lazy(() => import('./pages/legal/ScheduleOfChargesPage').then(m => ({ default: m.ScheduleOfChargesPage })));

// Lazy-loaded Customer NetBanking Portal (isolated: never ships to public visitors)
const PortalLoginPage = lazy(() => import('./pages/portal/PortalLoginPage').then(m => ({ default: m.PortalLoginPage })));
const PortalDashboardPage = lazy(() => import('./pages/portal/PortalDashboardPage').then(m => ({ default: m.PortalDashboardPage })));

// Lazy-loaded Manager Operations Terminal (isolated: never ships to public visitors)
const ManagerLoginPage = lazy(() => import('./pages/manager/ManagerLoginPage').then(m => ({ default: m.ManagerLoginPage })));
const ManagerPortalPage = lazy(() => import('./pages/manager/ManagerPortalPage').then(m => ({ default: m.ManagerPortalPage })));

// Customer Protected Route Guard
const ProtectedRoute = ({ children }) => {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    return <Navigate to="/portal/login" state={{ from: location }} replace />;
  }
  return children;
};

// Manager Protected Route Guard
const ManagerProtectedRoute = ({ children }) => {
  const { managerUser } = useAuth();
  const location = useLocation();
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('finedge_manager_token') : null;
  if (!managerUser || !token) {
    return <Navigate to="/manager/login" state={{ from: location }} replace />;
  }
  return children;
};

function AppContent() {
  const location = useLocation();
  const isManagerRoute = location.pathname.startsWith('/manager');
  const isPortalRoute = location.pathname.startsWith('/portal');
  const isStandaloneRoute = isManagerRoute || isPortalRoute;
  const routeAnimClass = isStandaloneRoute ? 'animate-route-manager' : 'animate-route-public';

  const layoutKey = isManagerRoute ? 'manager-shell' : isPortalRoute ? 'portal-shell' : location.pathname;
  return (
    <div className="flex flex-col min-h-screen">
      <ScrollToTop />
      {!isStandaloneRoute && <Header />}
      <main key={layoutKey} className={`flex-1 ${routeAnimClass} motion-reduce:animate-none`}>
        <RouteErrorBoundary>
          <Suspense fallback={<RouteSuspenseFallback />}>
            <Routes>
              {/* Public Customer Marketing & Product Showcase */}
              <Route path="/" element={<HomePage />} />
              <Route path="/accounts" element={<AccountsPage />} />
              <Route path="/accounts/:slug" element={<ProductDetailPage categoryHint="Accounts" />} />
              <Route path="/loans" element={<LoansPage />} />
              <Route path="/loans/:slug" element={<ProductDetailPage categoryHint="Loans" />} />
              <Route path="/cards" element={<CardsPage />} />
              <Route path="/cards/:slug" element={<ProductDetailPage categoryHint="Cards" />} />
              <Route path="/investments" element={<InvestmentsPage />} />
              <Route path="/investments/:slug" element={<ProductDetailPage categoryHint="Investments" />} />
              <Route path="/calculators" element={<CalculatorsPage />} />

              {/* Legal, Trust & Regulatory Routes */}
              <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
              <Route path="/terms-and-conditions" element={<TermsConditionsPage />} />
              <Route path="/disclosures" element={<DisclosuresPage />} />
              <Route path="/grievance-redressal" element={<GrievanceRedressalPage />} />
              <Route path="/fair-practice-code" element={<FairPracticeCodePage />} />
              <Route path="/schedule-of-charges" element={<ScheduleOfChargesPage />} />

              {/* Customer NetBanking Portal */}
              <Route path="/portal/login" element={<PortalLoginPage />} />
              <Route path="/portal/register" element={<PortalLoginPage initialMode="register" />} />
              <Route path="/register" element={<Navigate to="/portal/register" replace />} />
              <Route
                path="/portal"
                element={
                  <ProtectedRoute>
                    <PortalDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/portal/*"
                element={
                  <ProtectedRoute>
                    <PortalDashboardPage />
                  </ProtectedRoute>
                }
              />

              {/* Bank Manager & Staff Operations Portal */}
              <Route path="/manager/login" element={<ManagerLoginPage />} />
              <Route
                path="/manager"
                element={<Navigate to="/manager/dashboard" replace />}
              />
              <Route
                path="/manager/*"
                element={
                  <ManagerProtectedRoute>
                    <ManagerPortalPage />
                  </ManagerProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </main>
      {!isStandaloneRoute && <Footer />}
    </div>
  );
}

export function App() {
  return (
    <AccessibilityProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <AppContent />
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </AccessibilityProvider>
  );
}

export default App;
