import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, ShieldCheck, Lock, Mail, ArrowLeft, ArrowRight, Landmark } from 'lucide-react';
import { Button, Card, Field, FormError, Input, Select } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext';
import { getFirstQueueForRole, hasSectionAccess } from '../../services/managerService.js';
import { traceForm } from '../../lib/trace.js';


const STAFF_ROLE_OPTIONS = [
  { value: 'ADMIN', label: 'System Administrator' },
  { value: 'BANK_MANAGER', label: 'Branch Manager' },
  { value: 'KYC_OFFICER', label: 'KYC Verification Officer' },
  { value: 'ACCOUNT_OPS', label: 'Account & Card Operations' },
  { value: 'AUDIT_COMPLIANCE', label: 'Audit & Compliance' },
  { value: 'CUSTOMER_SUPPORT', label: 'Customer Support' },
];

export const ManagerLoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { managerUser, isManagerAuthenticated, managerLogin, managerLogout } = useAuth();

  // Status & Feedback - Part 1(d) Session expiry notice
  const isSessionExpired = Boolean(
    location.state?.sessionExpired || 
    location.state?.reason === 'session_expired' || 
    searchParams.get('reason') === 'session_expired' ||
    searchParams.get('expired') === 'true'
  );

  // Part 1(a): A logged-in staff member visiting /manager/login is redirected to their operations dashboard
  const submittingRef = useRef(false);
  const clearedLocation = useRef(null);
  useEffect(() => {
    if (isSessionExpired) {
      // Clear a timed-out session once, including under Strict Mode and during sign-in.
      if (clearedLocation.current !== location.key) {
        clearedLocation.current = location.key;
        managerLogout?.();
      }
      return;
    }
    if (submittingRef.current) return;
    if (managerUser || isManagerAuthenticated) {
      const roleFallback = getFirstQueueForRole(managerUser?.role);
      const fromPath = location.state?.from?.pathname || location.state?.from;
      const dest = (fromPath && fromPath !== '/manager/login') ? fromPath : roleFallback;
      navigate(dest, { replace: true });
    }
  }, [managerUser, isManagerAuthenticated, navigate, location, isSessionExpired, managerLogout]);

  const [role, setRole] = useState('');
  const [roleError, setRoleError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Status & Feedback - Part 1(d) Session expiry notice
  const [error, setError] = useState(
    isSessionExpired ? 'Your session has expired due to inactivity. Please sign in again.' : ''
  );
  const [loading, setLoading] = useState(false);
  const [userHasTyped, setUserHasTyped] = useState(false);

  const handleSubmit = async (e, overrideValues) => {
    if (e?.preventDefault) e.preventDefault();
    if (loading) return;
    setError('');
    setRoleError('');

    const targetRole = overrideValues?.role !== undefined ? overrideValues.role : role;
    const targetEmail = overrideValues?.email !== undefined ? overrideValues.email : email;
    const targetPassword = overrideValues?.password !== undefined ? overrideValues.password : password;

    if (!targetRole) {
      setRoleError('Select the role you are signing in as.');
      return;
    }

    const trimmed = (targetEmail || '').trim();
    if (!trimmed) {
      setError('Staff corporate email address is required.');
      return;
    }
    if (!targetPassword) {
      setError('Authentication password is required.');
      return;
    }

    // Module 50 / Module 54: Trace form submission before request
    traceForm('StaffLogin', { role: targetRole, email: trimmed, password: targetPassword });

    setLoading(true);
    submittingRef.current = true;
    try {
      const res = await managerLogin(trimmed, targetPassword, targetRole);
      const loggedRole = res?.managerUser?.role || res?.customer?.role || targetRole;
      const defaultTarget = getFirstQueueForRole(loggedRole);
      const fromPath = location.state?.from?.pathname;
      const fromSection = fromPath?.replace(/^\/manager\/?/, '');
      const target = (fromPath && fromPath.startsWith('/manager') && fromSection && hasSectionAccess(fromSection, res?.managerUser))
        ? fromPath
        : defaultTarget;
      navigate(target);
    } catch (err) {
      const msg = err?.detail || err?.error?.message || err?.message || 'No account found for these credentials on this sign-in. Check the details, or use the other sign-in if you have the other account type.';
      setError(msg);
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleRoleChange = (e) => {
    const newRole = e.target.value;
    setRole(newRole);
    setRoleError('');
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-porcelain-100 px-4 py-10 sm:px-6">
      <div className="w-full max-w-5xl">
        <div className="animate-fade-up grid overflow-hidden rounded-2xl border border-ink-200/80 bg-white shadow-raised lg:grid-cols-[1.02fr_1fr]">
          {/* Left Staff Operations Abstract Panel */}
          <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#981a1d] via-[#4a0d10] to-[#111111] p-10 text-white">
            {/* Abstract Geometric & Curved Vector Artwork */}
            <svg
              aria-hidden="true"
              className="brand-glow-breathe pointer-events-none absolute inset-0 h-full w-full"
              viewBox="0 0 480 600"
              preserveAspectRatio="xMidYMid slice"
              fill="none"
            >
              <defs>
                <radialGradient id="staff-glow-top" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(90 70) rotate(50) scale(340)">
                  <stop stopColor="#ef4444" stopOpacity="0.28" />
                  <stop offset="1" stopColor="#ef4444" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="staff-glow-bottom" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(410 520) rotate(130) scale(300)">
                  <stop stopColor="#b91c1c" stopOpacity="0.35" />
                  <stop offset="1" stopColor="#111111" stopOpacity="0" />
                </radialGradient>
                <pattern id="staff-dot-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <circle cx="2" cy="2" r="1" fill="white" fillOpacity="0.12" />
                </pattern>
              </defs>

              <rect width="480" height="600" fill="url(#staff-glow-top)" />
              <rect width="480" height="600" fill="url(#staff-glow-bottom)" />
              <rect x="260" y="24" width="196" height="196" fill="url(#staff-dot-grid)" opacity="0.65" />

              {/* Flowing abstract curves */}
              <path
                d="M-40 430 C 90 320, 210 500, 360 360 C 430 295, 470 250, 520 220"
                stroke="white"
                strokeOpacity="0.14"
                strokeWidth="1.5"
              />
              <path
                d="M-40 470 C 110 355, 230 535, 390 390 C 450 335, 485 295, 525 270"
                stroke="white"
                strokeOpacity="0.09"
                strokeWidth="1"
              />
              <path
                d="M-20 190 C 110 120, 220 240, 380 120 C 440 75, 480 40, 510 10"
                stroke="white"
                strokeOpacity="0.08"
                strokeWidth="1.25"
              />

              {/* Concentric geometric arcs */}
              <circle cx="400" cy="490" r="190" stroke="white" strokeOpacity="0.08" strokeWidth="1" />
              <circle cx="400" cy="490" r="140" stroke="white" strokeOpacity="0.12" strokeWidth="1" strokeDasharray="5 6" />
              <circle cx="400" cy="490" r="90" fill="white" fillOpacity="0.04" stroke="white" strokeOpacity="0.14" strokeWidth="1" />

              {/* Tilted glassmorphic geometric accent */}
              <rect
                x="300"
                y="265"
                width="132"
                height="132"
                rx="28"
                transform="rotate(24 300 265)"
                fill="white"
                fillOpacity="0.04"
                stroke="white"
                strokeOpacity="0.12"
              />
            </svg>

            <div className="relative z-10">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-white/15 text-white backdrop-blur-sm">
                  <ShieldCheck className="h-5 w-5" aria-hidden />
                </span>
                <div>
                  <p className="font-sans text-lg font-bold tracking-tight text-white">FinEdge Bank</p>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/75">Internal Operations</p>
                </div>
              </div>

              <div className="mt-10">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-sm">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden />
                  Encrypted Staff Gateway
                </span>
                <h2 className="mt-4 font-sans text-2xl font-bold leading-snug tracking-tight text-white">
                  Staff Operations &amp; Underwriting Console
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-white/80">
                  Sign in with your assigned staff clearance to review KYC cases, accounts, cards, loans, investments, and support tickets.
                </p>
              </div>

              <div className="mt-8 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-3.5 backdrop-blur-sm">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/65">Access Control</p>
                  <p className="mt-1 text-xs font-semibold text-white">Role-Based Queues</p>
                  <p className="mt-0.5 text-[11px] text-white/70">Maker-checker workflow</p>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-3.5 backdrop-blur-sm">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/65">Compliance</p>
                  <p className="mt-1 text-xs font-semibold text-white">Immutable Audit</p>
                  <p className="mt-0.5 text-[11px] text-white/70">Every action recorded</p>
                </div>
              </div>
            </div>

            <div className="relative z-10 flex items-center justify-between border-t border-white/15 pt-4 text-xs text-white/75">
              <span>Authorized bank personnel only.</span>
              <span className="font-mono text-[11px] text-white/60">TLS 1.3 · RBAC</span>
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="flex flex-col justify-center p-7 sm:p-10">
            <div className="mb-6 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-bank-primary text-white shadow-sm lg:hidden">
                <ShieldCheck className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <h1 className="font-sans text-xl font-bold text-ink-900">Staff Sign In</h1>
                <p className="text-xs text-ink-500">Select your clearance role and enter your credentials.</p>
              </div>
            </div>

          {/* FormError placed above submit button per G.1 */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <Field label="Signing in as" required error={roleError}>
              <Select
                value={role}
                onChange={handleRoleChange}
                error={!!roleError}
                aria-label="Signing in as"
              >
                <option value="">Select your role</option>
                {STAFF_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Staff Corporate Email" required>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setUserHasTyped(true);
                  }}
                  placeholder="officer@finedge.bank"
                  className="pl-9"
                  autoComplete="username"
                />
              </div>
            </Field>

            <Field label="Security Key / Password" required>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setUserHasTyped(true);
                  }}
                  placeholder="Enter staff security password"
                  className="pl-9 pr-10"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            {error && (
              <div className="pt-2">
                <FormError message={error} />
              </div>
            )}
            <div className="pt-2">
              <Button variant="primary" type="submit" loading={loading} className="w-full">
                Authenticate Staff Session <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </form>

          
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <Button as={Link} to="/" variant="secondary" size="sm">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Back to Home
          </Button>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-ink-500">Personal banking?</span>
            <Button as={Link} to="/portal/login" variant="secondary" size="sm">
              <Landmark className="h-4 w-4" aria-hidden /> Customer NetBanking Login
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ManagerLoginPage;
