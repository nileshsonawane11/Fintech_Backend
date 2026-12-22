import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  CheckCircle2,
  CreditCard,
  FileText,
  LifeBuoy,
  PiggyBank,
  Receipt,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  Button,
  EmptyState,
  FormError,
  PageLoading,
  SectionHeader,
  StatusChip,
  Tabs,
  useToast,
} from '../../../components/ui.jsx';
import { useAuth, usePanelReads } from '../../../context/AuthContext.jsx';
import { formatDateTime } from '../../../lib/format.js';
import { managerService } from '../../../services/managerService.js';
import { notificationService } from '../../../services/notificationService.js';

function eventIcon(section) {
  switch (section) {
    case 'accounts': return FileText;
    case 'kyc': return ShieldCheck;
    case 'cards': return CreditCard;
    case 'loans': return Receipt;
    case 'investments': return PiggyBank;
    case 'tickets': return LifeBuoy;
    default: return Bell;
  }
}

function normalizeTs(rawIso) {
  if (!rawIso) return '';
  const s = String(rawIso).trim();
  const parsed = Date.parse(s);
  if (!Number.isFinite(parsed)) return s;
  if (s.endsWith('Z') && parsed > Date.now() + 5 * 60 * 1000) {
    const localCandidate = Date.parse(s.slice(0, -1));
    if (Number.isFinite(localCandidate) && localCandidate <= Date.now() + 5 * 60 * 1000) {
      return s.slice(0, -1);
    }
  }
  return s;
}

export default function ManagerNotificationsSection({ liveEvents, refreshEvents }) {
  const navigate = useNavigate();
  const { managerUser } = useAuth();
  const { read, refresh } = usePanelReads(
    managerUser, 'kyc notifications accountApps loans cardApps investments support', true
  );
  const { toast } = useToast();

  const [items, setItems] = useState(() => liveEvents?.events || []);
  const [loading, setLoading] = useState(() => !(liveEvents?.events?.length > 0));
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [markingAll, setMarkingAll] = useState(false);
  const [localReadIds, setLocalReadIds] = useState(() => {
    try {
      const raw = localStorage.getItem('finedge_staff_read_events');
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    if (!managerUser) return undefined;
    let active = true;
    managerService.getLiveEvents({ managerUser, limit: 100, read })
      .then((res) => {
        if (!active) return;
        const list = (res?.events || []).map((ev) => ({
          ...ev,
          at: normalizeTs(ev.at),
        }));
        setItems(list);
        setError('');
      })
      .catch((err) => {
        if (active && items.length === 0) {
          setError(err?.message || 'Could not load staff notifications.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [managerUser, read]); // eslint-disable-line react-hooks/exhaustive-deps

  const normalized = useMemo(() => {
    return items
      .map((ev) => {
        const isRead = !ev.isPending || localReadIds.has(ev.id);
        return { ...ev, isRead };
      })
      .sort((a, b) => {
        if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
        const ta = Date.parse(a.at || '') || 0;
        const tb = Date.parse(b.at || '') || 0;
        return tb - ta;
      });
  }, [items, localReadIds]);

  const pendingCount = normalized.filter((n) => !n.isRead).length;

  const filtered = useMemo(() => {
    if (filter === 'ALL') return normalized;
    if (filter === 'UNREAD') return normalized.filter((n) => !n.isRead);
    return normalized.filter((n) => n.section === filter);
  }, [normalized, filter]);

  function persistReadIds(nextSet) {
    try {
      localStorage.setItem('finedge_staff_read_events', JSON.stringify([...nextSet].slice(-200)));
    } catch {
      // ignore storage errors
    }
  }

  async function handleOpen(ev) {
    if (!ev.isRead) {
      const next = new Set(localReadIds);
      next.add(ev.id);
      setLocalReadIds(next);
      persistReadIds(next);
      if (ev.source === 'NOTIFICATION' && ev.notificationId) {
        notificationService.markRead(ev.notificationId, { isManager: true }).catch(() => {});
      }
    }
    if (ev.to) navigate(ev.to);
  }

  async function handleMarkAll() {
    setMarkingAll(true);
    try {
      const next = new Set(localReadIds);
      items.forEach((ev) => next.add(ev.id));
      setLocalReadIds(next);
      persistReadIds(next);
      await notificationService.markAllRead({ isManager: true }).catch(() => {});
      refresh?.();
      refreshEvents?.();
      toast({ title: 'All caught up', body: 'All staff notifications have been marked as read.' });
    } finally {
      setMarkingAll(false);
    }
  }

  function handleRefresh() {
    setLoading(true);
    refresh?.();
    refreshEvents?.();
  }

  if (loading && items.length === 0) return <PageLoading />;

  const tabs = [
    { id: 'ALL', label: 'All', count: normalized.length },
    { id: 'UNREAD', label: 'Pending / Unread', count: pendingCount },
    { id: 'loans', label: 'Loans' },
    { id: 'cards', label: 'Cards' },
    { id: 'accounts', label: 'Accounts' },
    { id: 'kyc', label: 'KYC' },
    { id: 'investments', label: 'Investments' },
    { id: 'tickets', label: 'Support' },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        titleAs="h1"
        eyebrow="Staff Notifications"
        title="Notifications & Live Events"
        description={
          pendingCount > 0
            ? `You have ${pendingCount} pending or unread operational alert${pendingCount === 1 ? '' : 's'}.`
            : 'All incoming applications, approvals, disbursements, KYC updates, and support alerts.'
        }
        action={(
          <div className="flex items-center gap-2">
            <Button variant="porcelain" size="sm" onClick={handleRefresh}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              Refresh
            </Button>
            <Button variant="secondary" size="sm" onClick={handleMarkAll} loading={markingAll} disabled={pendingCount === 0}>
              Mark all read
            </Button>
          </div>
        )}
      />

      <Tabs tabs={tabs} active={filter} onChange={setFilter} />
      <FormError message={error} />

      {filtered.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="You're all caught up"
          body="There are no staff notifications matching this filter right now."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-ink-100 bg-white shadow-card">
          <ul className="divide-y divide-ink-100">
            {filtered.map((ev) => {
              const Icon = eventIcon(ev.section);
              const isUnread = !ev.isRead;
              return (
                <li key={ev.id}>
                  <button
                    type="button"
                    onClick={() => handleOpen(ev)}
                    className={`flex w-full items-start gap-3.5 px-4 py-4 text-left transition-colors hover:bg-midnight-50/60 ${
                      isUnread ? 'bg-midnight-50/50' : ''
                    }`}
                  >
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                      isUnread ? 'bg-bank-primary-light text-bank-primary' : 'bg-midnight-50 text-midnight-700'
                    }`}>
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`flex items-center gap-2 text-sm text-ink-900 ${isUnread ? 'font-semibold' : 'font-medium'}`}>
                          {ev.title || 'Operational Event'}
                          {isUnread && <span className="h-2 w-2 shrink-0 rounded-full bg-bank-primary" aria-hidden />}
                        </span>
                        {ev.status && <StatusChip status={ev.status} />}
                      </div>
                      {ev.subtitle && (
                        <p className="mt-0.5 text-[13px] text-ink-600">{ev.subtitle}</p>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-ink-400">
                        <span>{ev.at ? formatDateTime(ev.at) : 'Just now'}</span>
                        {ev.to && <span className="font-medium text-bank-primary">Open queue →</span>}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
