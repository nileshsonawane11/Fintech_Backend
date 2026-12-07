import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity, Bell, CreditCard, FileText, LifeBuoy, PiggyBank, Receipt, ShieldCheck,
} from 'lucide-react';
import { StatusChip } from '../ui.jsx';
import { ageOf } from '../../lib/format.js';
import { managerService } from '../../services/managerService.js';
import { notificationService } from '../../services/notificationService.js';
import { useDbTick } from '../../context/AuthContext.jsx';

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

const EVENT_DOMAINS = ['notifications', 'accounts', 'cards', 'loans', 'investments', 'kyc', 'support'];

export default function StaffEventsBell({ managerUser }) {
  const navigate = useNavigate();
  const rootRef = useRef(null);
  const dbTick = useDbTick(EVENT_DOMAINS);
  const managerUserRef = useRef(managerUser);
  managerUserRef.current = managerUser;
  const staffKey = managerUser?.staffId || managerUser?.id || managerUser?.role || null;

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const [data, setData] = useState({ events: [], pendingCount: 0, backendUnreadCount: 0 });
  const [busyMarkAll, setBusyMarkAll] = useState(false);

  const load = useCallback(async () => {
    if (!staffKey) return;
    try {
      const res = await managerService.getLiveEvents({ managerUser: managerUserRef.current, limit: 15 });
      if (res) setData(res);
    } catch {}
  }, [staffKey]);

  useEffect(() => {
    load();
  }, [load, dbTick]);

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const events = filter === 'PENDING'
    ? (data.events || []).filter((e) => e.isPending)
    : (data.events || []);

  const badgeCount = Number(data.pendingCount || 0);

  async function handleSelect(ev) {
    if (ev.source === 'NOTIFICATION' && ev.notificationId && ev.isPending) {
      notificationService.markRead(ev.notificationId, { isManager: true }).catch(() => {});
    }
    setOpen(false);
    if (ev.to) navigate(ev.to);
  }

  async function handleMarkAllRead() {
    setBusyMarkAll(true);
    try {
      await notificationService.markAllRead({ isManager: true });
      await load();
    } catch {
    } finally {
      setBusyMarkAll(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink-800 shadow-xs transition-colors hover:border-bank-primary hover:text-bank-primary"
        aria-label={`Staff live events and alerts (${badgeCount} active)`}
        aria-expanded={open}
      >
        <Bell className="h-4 w-4 text-bank-primary" aria-hidden />
        <span className="hidden sm:inline">Events</span>
        {badgeCount > 0 && (
          <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-danger-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
            {badgeCount > 99 ? '99+' : badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Live Incoming Requests and Events"
          className="absolute right-0 top-full z-50 mt-2 w-[min(92vw,390px)] overflow-hidden rounded-xl border border-ink-200 bg-white shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-ink-100 bg-porcelain-50 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-success-600 animate-pulse" aria-hidden />
              <p className="text-xs font-bold uppercase tracking-wider text-ink-800">Live Events &amp; Requests</p>
            </div>
            <div className="flex items-center gap-1.5">
              {['ALL', 'PENDING'].map((tabKey) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setFilter(tabKey)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                    filter === tabKey
                      ? 'bg-bank-primary text-white'
                      : 'bg-white text-ink-600 border border-ink-200 hover:bg-porcelain-100'
                  }`}
                >
                  {tabKey === 'ALL' ? 'All' : `Pending (${badgeCount})`}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-ink-100">
            {events.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-ink-500">
                No incoming events match this view yet.
              </div>
            ) : (
              events.map((ev) => {
                const Icon = eventIcon(ev.section);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => handleSelect(ev)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-porcelain-50"
                  >
                    <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      ev.isPending ? 'bg-bank-primary-light text-bank-primary' : 'bg-ink-100 text-ink-600'
                    }`}>
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-ink-900">{ev.title}</p>
                        {ev.at && <span className="shrink-0 text-[11px] text-ink-400">{ageOf(ev.at)}</span>}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-ink-600">{ev.detail}</p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <StatusChip status={ev.status} />
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between border-t border-ink-100 bg-porcelain-50 px-4 py-2.5">
            {data.backendUnreadCount > 0 ? (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={busyMarkAll}
                className="text-xs font-semibold text-ink-600 hover:text-ink-900 disabled:opacity-50"
              >
                Mark alerts read
              </button>
            ) : (
              <span className="text-[11px] text-ink-500">Updates on section change</span>
            )}
            <button
              type="button"
              onClick={() => { setOpen(false); navigate('/manager/dashboard'); }}
              className="text-xs font-semibold text-bank-primary hover:underline"
            >
              Open Console Dashboard →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
