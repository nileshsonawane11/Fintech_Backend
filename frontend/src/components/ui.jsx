import Reveal from './Reveal.jsx';
// FinEdge shared primitives — every screen builds from these.
// No page should hand-roll a button, input, modal, toast or empty state.

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react';
import { statusLabel } from '../lib/format.js';

/* ---------------- Button ---------------- */

const BTN_VARIANTS = {
  primary: 'btn-sheen bg-bank-primary text-white shadow-xs hover:bg-bank-primary-hover hover:shadow-md hover:-translate-y-px active:bg-bank-primary-hover focus-visible:ring-2 focus-visible:ring-bank-primary focus-visible:ring-offset-2',
  porcelain: 'bg-porcelain-50 text-ink-900 border border-ink-200 shadow-xs hover:bg-porcelain-200 hover:-translate-y-px focus-visible:ring-2 focus-visible:ring-bank-primary focus-visible:ring-offset-2',
  brass: 'bg-porcelain-50 text-ink-900 border border-ink-200 shadow-xs hover:bg-porcelain-200 hover:-translate-y-px focus-visible:ring-2 focus-visible:ring-bank-primary focus-visible:ring-offset-2',
  secondary: 'bg-white text-bank-primary border border-bank-primary hover:bg-bank-primary-light hover:shadow-xs hover:-translate-y-px active:bg-bank-primary-muted focus-visible:ring-2 focus-visible:ring-bank-primary focus-visible:ring-offset-2',
  outline: 'bg-transparent text-bank-primary border border-bank-primary hover:bg-bank-primary-light/60 active:bg-bank-primary-muted focus-visible:ring-2 focus-visible:ring-bank-primary focus-visible:ring-offset-2',
  outlineWhite: 'bg-transparent text-white border border-white hover:bg-white/10 active:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2',
  white: 'bg-white text-ink-950 shadow-xs hover:bg-porcelain-100 hover:shadow-md hover:-translate-y-px active:bg-porcelain-200 focus-visible:ring-2 focus-visible:ring-bank-primary focus-visible:ring-offset-2',
  danger: 'bg-white text-danger-600 border border-danger-600/40 hover:bg-danger-50 focus-visible:ring-2 focus-visible:ring-danger-600 focus-visible:ring-offset-2',
  ghost: 'text-bank-primary hover:bg-bank-primary-light focus-visible:ring-2 focus-visible:ring-bank-primary focus-visible:ring-offset-2',
};

export function Button({ as: Component = 'button', variant = 'primary', size = 'md', loading = false, disabled, className = '', children, ...props }) {
  const sizes = { sm: 'min-h-[44px] px-5 text-xs', md: 'min-h-[44px] px-6 text-sm', lg: 'min-h-12 px-8 text-sm' };
  return (
    <Component
      className={`btn-press inline-flex select-none items-center justify-center gap-2 rounded-full font-semibold transition-[color,background-color,border-color,transform] duration-150 ease-out active:translate-y-px disabled:pointer-events-none disabled:opacity-50 ${sizes[size]} ${BTN_VARIANTS[variant] || BTN_VARIANTS.primary} ${className}`}
      disabled={Component === 'button' ? (disabled || loading) : undefined}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </Component>
  );
}

export function Spinner({ className = 'h-5 w-5 text-bank-primary' }) {
  return <Loader2 className={`animate-spin ${className}`} aria-label="Loading" />;
}

export function Skeleton({ className = '' }) {
  return (
    <div className={`relative overflow-hidden rounded-md bg-ink-100 ${className}`} aria-hidden="true">
      <div className="skeleton-shimmer" />
    </div>
  );
}

export function PageLoading() {
  return (
    <div className="flex items-center justify-center py-24" role="status">
      <Spinner className="h-8 w-8 text-bank-primary" />
    </div>
  );
}

/* ---------------- Forms ---------------- */

export function Field({ label, error, hint, children, required }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-ink-700">
        {label}
        {required && <span className="text-danger-600"> *</span>}
      </span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-ink-500 min-h-[18px]">{hint}</span>}
      {error && (
        <span className="mt-1 flex items-center gap-1 text-xs font-medium text-danger-600 min-h-[18px]" role="alert">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden /> {error}
        </span>
      )}
    </label>
  );
}

const inputCls = (error) =>
  `w-full h-11 rounded-lg border bg-white px-3.5 py-2 text-base sm:text-sm text-ink-900 placeholder:text-ink-400 transition-colors ${
    error ? 'border-danger-600 focus:border-danger-600 focus:ring-1 focus:ring-danger-600' : 'border-ink-200 hover:border-ink-300 focus:border-bank-primary focus:ring-1 focus:ring-bank-primary'
  } outline-none`;

export function Input({ error, className = '', ...props }) {
  return <input className={`${inputCls(error)} ${className}`} aria-invalid={!!error} {...props} />;
}

export function Textarea({ error, className = '', ...props }) {
  return <textarea className={`${inputCls(error)} h-auto min-h-[96px] py-2.5 ${className}`} aria-invalid={!!error} {...props} />;
}

export function Select({ error, className = '', children, ...props }) {
  return (
    <select className={`${inputCls(error)} ${className}`} aria-invalid={!!error} {...props}>
      {children}
    </select>
  );
}

export function Checkbox({ label, error, ...props }) {
  return (
    <label className="flex cursor-pointer items-center min-h-[44px] gap-2.5 text-sm text-ink-700 py-1">
      <input type="checkbox" className="h-5 w-5 shrink-0 accent-bank-primary" {...props} />
      <span className="min-w-0 flex-1">
        {label}
        {error && <span className="mt-0.5 block text-xs font-medium text-danger-600" role="alert">{error}</span>}
      </span>
    </label>
  );
}

/** Inline form-level error banner (server/flow failures). */
export function FormError({ message }) {
  if (!message) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-danger-600/30 bg-danger-50 px-3 py-2.5 text-sm text-danger-600" role="alert">
      <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}

/* ---------------- Surfaces ---------------- */

export function Card({ interactive = false, className = '', children, ...props }) {
  return (
    <div className={`rounded-2xl border border-ink-200/80 bg-white shadow-xs transition-[box-shadow,border-color,transform] duration-200 ease-out hover:border-ink-300/80 hover:shadow-card ${interactive ? 'card-elevate cursor-pointer' : ''} ${className}`} {...props}>
      {children}
    </div>
  );
}

export function SectionHeader({ eyebrow, title, description, action, titleAs: TitleTag = 'h2', reveal = false }) {
  const content = (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-ink-100 pb-4">
      <div>
        {eyebrow && (
          <p className={`${reveal ? 'reveal-eyebrow-line ' : ''}mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-bank-primary/85`}>
            {eyebrow}
          </p>
        )}
        <TitleTag className={`${reveal ? 'reveal-title ' : ''}font-sans text-xl font-semibold tracking-tight text-ink-900 sm:text-2xl`}>
          {title}
        </TitleTag>
        {description && (
          <p className={`${reveal ? 'reveal-description ' : ''}mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-500`}>
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );

  if (reveal) {
    return <Reveal treatment="A">{content}</Reveal>;
  }
  return content;
}

/* ---------------- Status ---------------- */

const STATUS_TONES = {
  success: ['APPROVED', 'ACTIVE', 'VERIFIED', 'SUCCESS', 'ISSUED', 'DISBURSED', 'RESOLVED', 'COMPLETED', 'OPEN_ACCOUNT'],
  warning: ['PENDING', 'PENDING_ACTIVATION', 'INACTIVE', 'UNDER_REVIEW', 'DOCUMENT_VERIFICATION', 'INFO_REQUIRED', 'IN_PROGRESS', 'WAITING_ON_CUSTOMER', 'SUBMITTED', 'PENDING_AUTHORIZATION'],
  danger: ['REJECTED', 'DECLINED', 'FAILED', 'BLOCKED', 'DENIED'],
  info: ['OPEN', 'NOT_STARTED'],
};

export function statusTone(status) {
  const s = String(status || '').toUpperCase();
  for (const [tone, list] of Object.entries(STATUS_TONES)) if (list.includes(s)) return tone;
  return 'neutral';
}

const TONE_CLS = {
  success: 'bg-success-50 text-success-600 border-success-600/25',
  warning: 'bg-warning-50 text-warning-600 border-warning-600/25',
  danger: 'bg-danger-50 text-danger-600 border-danger-600/25',
  info: 'bg-bank-primary-light text-bank-primary border-bank-primary-border',
  neutral: 'bg-ink-50 text-ink-600 border-ink-200',
};

export function StatusChip({ status, className = '' }) {
  const tone = statusTone(status);
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${TONE_CLS[tone]} ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full bg-current ${tone === 'success' ? 'status-dot-live' : ''}`} aria-hidden />
      {statusLabel(status)}
    </span>
  );
}

export function Badge({ tone = 'neutral', children, className = '' }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE_CLS[tone] || TONE_CLS.neutral} ${className}`}>
      {children}
    </span>
  );
}

/* ---------------- Empty states ---------------- */

export function EmptyState({ icon: Icon, title, body, action, variant = 'empty' }) {
  const isError = variant === 'error';
  return (
    <div className={`rounded-lg border px-5 py-7 ${isError ? 'border-danger-600/30 bg-danger-50/40' : 'border-ink-200/80 bg-white'}`}>
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          {Icon && (
            <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${isError ? 'border-danger-600/20 bg-danger-50 text-danger-600' : 'border-ink-200 bg-porcelain-50 text-ink-600'}`}>
              <Icon className="h-4 w-4" aria-hidden />
            </div>
          )}
          <div>
            <p className="text-sm font-semibold text-ink-900">{title}</p>
            {body && <p className="mt-0.5 max-w-lg text-[13px] leading-relaxed text-ink-500">{body}</p>}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  );
}

/* ---------------- Table ---------------- */

export function Table({ columns, rows, rowKey, onRowClick, empty, minWidthClass = 'min-w-[640px]' }) {
  if (!rows || rows.length === 0) return empty || null;
  return (
    <>
      {/* Desktop / Tablet Contained Table */}
      <div className="hidden sm:block overflow-x-auto rounded-lg border border-ink-200/80 bg-white">
        <table className={`w-full ${minWidthClass} border-collapse text-left text-sm`}>
          <thead>
            <tr className="border-b border-ink-200 bg-porcelain-50/80">
              {columns.map((c) => (
                <th key={c.key} className={`px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-500 ${c.align === 'right' ? 'text-right' : ''} ${c.className || ''}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr
                key={idx}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`border-b border-ink-100 last:border-0 ${onRowClick ? 'cursor-pointer hover:bg-bank-primary/[0.025] transition-colors' : 'hover:bg-porcelain-50/50 transition-colors'}`}
              >
                {columns.map((c) => (
                  <td key={c.key} className={`px-4 py-3 align-top text-ink-800 ${c.align === 'right' ? 'text-right tnum' : ''} ${c.className || ''}`}>
                    {c.render ? c.render(row) : row[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked Cards (Fix 3.2: Preserving every column label & value pair without column dropping) */}
      <div className="sm:hidden space-y-3" role="list">
        {rows.map((row, idx) => (
          <div
            key={idx}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            className={`rounded-xl border border-ink-200/80 bg-white p-4 shadow-xs ${
              onRowClick ? 'cursor-pointer active:bg-porcelain-100 hover:border-bank-primary transition-colors' : ''
            }`}
            role={onRowClick ? 'button' : 'listitem'}
            tabIndex={onRowClick ? 0 : undefined}
            onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRowClick(row); } } : undefined}
          >
            <div className="space-y-2">
              {columns.map((c) => {
                const val = c.render ? c.render(row) : row[c.key];
                if (val === null || val === undefined) return null;
                return (
                  <div key={c.key} className="flex items-start justify-between gap-3 text-sm border-b border-ink-100/50 pb-2 last:border-0 last:pb-0">
                    <span className="text-xs font-semibold uppercase tracking-wide text-ink-500 shrink-0 mt-0.5">
                      {c.label}
                    </span>
                    <div className={`min-w-0 flex-1 text-right text-ink-900 ${c.align === 'right' ? 'tnum' : ''}`}>
                      {val}
                    </div>
                  </div>
                );
              })}
            </div>
            {onRowClick && (
              <div className="mt-3 pt-2.5 border-t border-ink-100 flex items-center justify-end text-xs font-semibold text-bank-primary">
                <span>Review details →</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------------- Tabs ---------------- */

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-line" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={active === t.id}
          onClick={() => onChange(t.id)}
          className={`-mb-px min-h-[44px] inline-flex items-center border-b-2 px-3.5 py-2 text-sm font-medium transition-colors ${
            active === t.id ? 'border-bank-primary text-bank-primary font-semibold' : 'border-transparent text-ink-500 hover:text-bank-primary'
          }`}
        >
          {t.label}
          {typeof t.count === 'number' && (
            <span className={`ml-2 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tnum ${active === t.id ? 'bg-bank-primary-light text-bank-primary' : 'bg-ink-100 text-ink-600'}`}>
              {t.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Stepper ---------------- */

export function Stepper({ steps, horizontalOnMobile = false }) {
  if (horizontalOnMobile) {
    return (
      <ol className="flex items-center justify-between w-full gap-1 sm:gap-2">
        {steps.map((step, i) => (
          <li key={step.id || step.label || i} className="relative flex flex-1 items-center gap-1.5 sm:gap-2">
            <span
              className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                step.state === 'done'
                  ? 'border-bank-primary bg-bank-primary text-white'
                  : step.state === 'current'
                    ? 'border-bank-primary bg-bank-primary-light text-bank-primary ring-2 ring-bank-primary-border'
                    : 'border-line bg-white text-ink-400'
              }`}
              aria-current={step.state === 'current' ? 'step' : undefined}
            >
              {step.state === 'done' ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block text-xs font-semibold truncate ${step.state === 'current' ? 'text-ink-950 font-bold' : 'text-ink-600 max-[420px]:hidden'}`}>
                {step.label}
              </span>
            </span>
            {i < steps.length - 1 && (
              <span className={`h-0.5 w-4 sm:w-8 shrink-0 ${step.state === 'done' ? 'bg-bank-primary' : 'bg-line'}`} aria-hidden />
            )}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ol className="flex flex-col gap-0 sm:flex-row sm:items-start">
      {steps.map((step, i) => (
        <li key={step.id || step.label || i} className="relative flex flex-1 gap-3 pb-5 last:pb-0 sm:flex-col sm:gap-0 sm:pb-0">
          {i < steps.length - 1 && (
            <>
              <span className={`absolute left-3.5 top-7 h-[calc(100%-24px)] w-0.5 sm:hidden ${step.state === 'done' ? 'bg-green-700' : 'bg-gray-300'}`} aria-hidden />
              <span className={`absolute left-7 top-3.5 hidden h-0.5 w-[calc(100%-28px)] sm:block ${step.state === 'done' ? 'bg-green-700' : 'bg-gray-300'}`} aria-hidden />
            </>
          )}
          <span
            className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
              step.state === 'done'
                ? 'border-white-primary text-white bg-green-700'
                : step.state === 'current'
                  ? 'border-bank-primary bg-bank-primary-light text-bank-primary ring-2 ring-bank-primary-border'
                  : 'border-line bg-green-700 text-white'
            }`}
            aria-current={step.state === 'current' ? 'step' : undefined}
          >
            {step.state === 'done' ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : i + 1}
          </span>
          <span className="sm:mt-2 sm:pr-3">
            <span className={`block text-[13px] font-semibold ${step.state === 'upcoming' ? 'text-ink-400' : 'text-green-700'}`}>{step.label? step.label : step.newStatus.charAt(0) + step.newStatus.slice(1).toLowerCase()}</span>
            {step.date && <span className="block text-xs text-ink-500">{step.date}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/* ---------------- Modal ---------------- */

export function lockBodyScroll() {
  const count = Number(document.body.dataset.scrollLockCount || 0) + 1;
  document.body.dataset.scrollLockCount = String(count);
  document.body.style.overflow = 'hidden';
}

export function unlockBodyScroll() {
  const nextCount = Math.max(0, Number(document.body.dataset.scrollLockCount || 1) - 1);
  if (nextCount === 0) {
    document.body.style.overflow = '';
    delete document.body.dataset.scrollLockCount;
  } else {
    document.body.dataset.scrollLockCount = String(nextCount);
  }
}

export function Modal({ open, isOpen, onClose, title, children, footer, wide = false, maxW }) {
  const isActualOpen = Boolean(open ?? isOpen);
  const ref = useRef(null);
  const openerRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isActualOpen) return undefined;
    openerRef.current = document.activeElement;
    lockBodyScroll();
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current?.(); };
    document.addEventListener('keydown', onKey);
    const el = ref.current;
    const active = document.activeElement;
    if (!el?.contains(active)) {
      const focusables = el?.querySelectorAll('input, select, textarea, button:not([aria-label="Close"]), [href], button');
      if (focusables?.length) focusables[0].focus();
    }
    return () => {
      unlockBodyScroll();
      document.removeEventListener('keydown', onKey);
      if (openerRef.current && typeof openerRef.current.focus === 'function') {
        openerRef.current.focus();
      }
    };
  }, [isActualOpen]);

  if (!isActualOpen) return null;
  const modalContent = (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="animate-fade-in absolute inset-0 bg-midnight-950/60" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        className={`animate-scale-in relative flex max-h-[94dvh] sm:max-h-[calc(100dvh-3rem)] w-full flex-col rounded-t-2xl sm:rounded-2xl bg-white shadow-modal overflow-hidden ${
          wide ? 'max-w-[720px]' : (maxW || 'max-w-md')
        }`}
      >
        <div className="sticky top-0 z-10 flex shrink-0 items-center justify-between border-b border-ink-100 bg-white px-6 py-4 rounded-t-2xl">
          <h3 className="text-base font-semibold text-midnight-950 min-w-0 flex-1 pr-3 truncate">{title}</h3>
          <button onClick={onClose} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg p-2 text-ink-500 hover:bg-ink-50 hover:text-ink-800 transition-colors shrink-0" aria-label="Close">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 [scrollbar-width:thin]">{children}</div>
        {footer && (
          <div className="sticky bottom-0 z-10 shrink-0 flex flex-wrap justify-end gap-3 border-t border-ink-100 bg-porcelain-50 px-6 py-4 rounded-b-2xl pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

/* ---------------- Toast ---------------- */

const ToastCtx = createContext(null);
let toastSeq = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((toast) => {
    const id = ++toastSeq;
    const item = { id, tone: 'success', ...toast };
    setToasts((t) => {
      const filtered = t.filter(
        (x) => !(x.tone === item.tone && x.title === item.title && x.body === item.body),
      );
      return [...filtered, item];
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('finedge:toast', {
        detail: { ...item, at: new Date().toISOString() },
      }));
    }
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
  }, []);
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const icons = { success: CheckCircle2, error: XCircle, info: Info };
  const toneCls = {
    success: 'border-success-600/30 border-l-4 border-l-success-600 text-success-600',
    error: 'border-danger-600/30 border-l-4 border-l-danger-600 text-danger-600',
    info: 'border-midnight-300 border-l-4 border-l-bank-primary text-midnight-700',
  };
  return (
    <ToastCtx.Provider value={{ toast: push, addToast: (msg, tone = 'info') => push(typeof msg === 'string' ? { body: msg, tone: tone === 'danger' ? 'error' : tone } : { ...msg, tone: msg.tone === 'danger' ? 'error' : (msg.tone || tone) }) }}>
      {children}
      <div className="pointer-events-none fixed right-4 top-16 z-[70] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => {
          const Icon = icons[t.tone] || Info;
          return (
            <div key={t.id} className={`animate-slide-in-right pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-white px-3.5 py-3 shadow-raised ${toneCls[t.tone] || toneCls.info}`}>
              <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                {t.title && <p className="text-sm font-semibold text-ink-900">{t.title}</p>}
                {t.body && <p className="text-[13px] leading-snug text-ink-600">{t.body}</p>}
              </div>
              <button onClick={() => dismiss(t.id)} className="rounded p-0.5 text-ink-400 hover:text-ink-700" aria-label="Dismiss">
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) {
    return {
      toast: (msg) => console.log('[Toast fallback]:', msg),
      addToast: (msg) => console.log('[Toast fallback]:', msg)
    };
  }
  return ctx;
}

/* ---------------- OTP input ---------------- */

export function OtpInput({ length = 6, value, onChange, onComplete, error }) {
  const refs = useRef([]);
  const digits = Array.from({ length }, (_, i) => value?.[i] || '');

  const setDigit = (i, ch) => {
    const next = [...digits];
    next[i] = ch;
    const joined = next.join('');
    onChange(joined);
    if (ch && i < length - 1) refs.current[i + 1]?.focus();
    if (joined.length === length && !next.includes('')) onComplete?.(joined);
  };

  return (
    <div>
      <div className="flex gap-2" role="group" aria-label="One-time code">
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => { refs.current[i] = el; }}
            value={d}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            aria-label={`Digit ${i + 1}`}
            maxLength={1}
            onChange={(e) => {
              const ch = e.target.value.replace(/\D/g, '').slice(-1);
              setDigit(i, ch);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !digits[i] && i > 0) {
                refs.current[i - 1]?.focus();
                setDigit(i - 1, '');
              }
            }}
            onPaste={(e) => {
              e.preventDefault();
              const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
              if (!text) return;
              const next = Array.from({ length }, (_, j) => text[j] || digits[j] || '');
              const joined = next.join('');
              onChange(joined);
              refs.current[Math.min(text.length, length - 1)]?.focus();
              if (joined.length === length && !next.includes('')) onComplete?.(joined);
            }}
            className={`h-12 w-full min-w-0 rounded-lg border bg-white text-center text-lg font-semibold text-ink-900 outline-none transition-colors ${
              error ? 'border-danger-600' : 'border-ink-200 focus:border-midnight-600'
            }`}
          />
        ))}
      </div>
      {error && <p className="mt-2 text-xs font-medium text-danger-600" role="alert">{error}</p>}
    </div>
  );
}

/** Resend row with countdown — used under every OtpInput. */
export function ResendOtp({ onResend, seconds = 30 }) {
  const [left, setLeft] = useState(seconds);
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <p className="text-[13px] text-ink-500">
      Didn’t receive the code?{' '}
      {left > 0 ? (
        <span>Resend in 0:{String(left).padStart(2, '0')}</span>
      ) : count >= 3 ? (
        <span>Please contact support or try again later.</span>
      ) : (
        <button
          type="button"
          className="font-semibold text-bank-primary underline decoration-bank-primary/40 decoration-2 underline-offset-2 hover:text-bank-primary-hover"
          onClick={() => { setCount((c) => c + 1); setLeft(seconds); onResend?.(); }}
        >
          Resend code
        </button>
      )}
    </p>
  );
}
