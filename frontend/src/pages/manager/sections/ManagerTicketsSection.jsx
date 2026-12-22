import { traceForm, traceData } from '../../../lib/trace.js';
import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2, Clock, LifeBuoy, RefreshCw, RotateCcw, Search, Send, Star, X,
} from 'lucide-react';
import {
  Button, Card, EmptyState, Field, Input, PageLoading, SectionHeader, Select, StatusChip, Tabs, Textarea, lockBodyScroll, unlockBodyScroll, useToast,
} from '../../../components/ui.jsx';
import { formatDate, formatDateTime } from '../../../lib/format.js';
import { SUPPORT_CATEGORIES, getCategoryLabel } from '../../../data/supportCategories.js';
import { managerService } from '../../../services/managerService.js';
import { useAuth, useDbTick } from '../../../context/AuthContext.jsx';

const TAB_DEFS = [
  { id: 'ALL', label: 'All', statuses: null },
  { id: 'OPEN', label: 'Open', statuses: ['OPEN'] },
  { id: 'IN_PROGRESS', label: 'In Progress', statuses: ['IN_PROGRESS'] },
  { id: 'WAITING_ON_CUSTOMER', label: 'Awaiting Customer', statuses: ['WAITING_ON_CUSTOMER'] },
  { id: 'RESOLVED', label: 'Resolved', statuses: ['RESOLVED'] },
  { id: 'CLOSED', label: 'Closed', statuses: ['CLOSED'] },
];

const PRIORITY_BADGES = {
  LOW: 'bg-porcelain-100 text-ink-600 border-ink-200',
  MEDIUM: 'bg-midnight-50 text-midnight-700 border-midnight-200',
  HIGH: 'bg-warning-50 text-warning-700 border-warning-200',
  URGENT: 'bg-danger-50 text-danger-700 border-danger-200',
};

const STATUS_LABELS = {
  OPEN: 'open',
  IN_PROGRESS: 'in progress',
  WAITING_ON_CUSTOMER: 'awaiting customer',
  RESOLVED: 'resolved',
  CLOSED: 'closed',
};

function normalizeTicketRow(t) {
  const id = t.ticketNumber || t.id || t.ticketId;
  return {
    ...t,
    id,
    ticketNumber: id,
    customer: t.customer || {
      customerId: t.customerId,
      fullName: t.customerName || t.customerId || 'Customer',
      email: t.customerEmail || null,
    },
  };
}

export default function ManagerTicketsPage() {
  const dbTick = useDbTick('support kyc');
  const { managerUser, user: custUser } = useAuth();
  const { toast } = useToast();
  const user = managerUser || custUser;
  const isAuditor = user?.role === 'AUDITOR' || user?.role === 'AUDIT_COMPLIANCE';
  const actor = user?.fullName || user?.name || 'Customer Support Specialist';
  const actorRole = user?.role || 'CUSTOMER_SUPPORT';

  const [tickets, setTickets] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [reply, setReply] = useState('');
  const [replyNextStatus, setReplyNextStatus] = useState('');
  const [sending, setSending] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = (manual = false) => {
    traceData('ManagerTicketsQueue');
    if (manual) setRefreshing(true);
    managerService.listAllTickets()
      .then((res) => (Array.isArray(res) ? res : res?.data || res?.content || []))
      .then((rows) => {
        const normalized = rows.map(normalizeTicketRow).sort((a, b) =>
          (a.updatedAt || a.createdAt || '') < (b.updatedAt || b.createdAt || '') ? 1 : -1
        );
        setTickets(normalized);
        setError('');
      })
      .catch((e) => setError(e?.detail || e?.message || 'Could not load tickets.'))
      .finally(() => {
        if (manual) setRefreshing(false);
      });
  };

  useEffect(() => { load(); }, [dbTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => {
    const map = { ALL: tickets?.length || 0 };
    for (const def of TAB_DEFS.slice(1)) {
      map[def.id] = (tickets || []).filter((t) => def.statuses.includes(t.status)).length;
    }
    return map;
  }, [tickets]);

  const visible = useMemo(() => {
    if (!tickets) return null;
    const def = TAB_DEFS.find((d) => d.id === tab);
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (def?.statuses && !def.statuses.includes(t.status)) return false;
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (q) {
        const haystack = [
          t.id,
          t.ticketNumber,
          t.subject,
          t.description,
          t.relatedTransactionRef,
          t.customerId,
          t.customer?.fullName,
          t.customer?.email,
        ].filter(Boolean).join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, tab, categoryFilter, priorityFilter, searchQuery]);

  useEffect(() => {
    if (!selectedId) return undefined;
    lockBodyScroll();
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedId(null);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      unlockBodyScroll();
      document.removeEventListener('keydown', onKey);
    };
  }, [selectedId]);

  const selected = useMemo(
    () => (tickets || []).find((t) => t.id === selectedId) || null,
    [tickets, selectedId],
  );

  useEffect(() => {
    setReply('');
    setReplyNextStatus('');
  }, [selectedId]);

  function mergeUpdatedTicket(updated) {
    if (!updated) return;
    const norm = normalizeTicketRow(updated);
    setTickets((prev) => (prev || []).map((t) => (
      t.id === norm.id ? { ...t, ...norm, customer: norm.customer || t.customer } : t
    )));
  }

  async function handleReply() {
    if (!selected || !reply.trim() || sending || isAuditor) return;
    traceForm('TicketReply', {
      ticketId: selected.id,
      replyMessage: reply.trim(),
      status: replyNextStatus || selected.status,
    });
    setSending(true);
    try {
      const updated = await managerService.replyTicket(selected.id, {
        from: 'STAFF',
        body: reply.trim(),
        actor,
        actorRole,
        actorEmail: user?.email,
        ...(replyNextStatus ? { status: replyNextStatus } : {}),
      });
      setReply('');
      setReplyNextStatus('');
      mergeUpdatedTicket(updated);
      toast({ title: 'Reply sent', body: `Your reply was added to ticket ${selected.id}.` });
    } catch (e) {
      toast({ tone: 'error', title: 'Reply failed', body: e?.detail || e?.message || 'Could not send reply.' });
    } finally {
      setSending(false);
    }
  }

  async function handleStatus(status, successTitle) {
    if (!selected || statusBusy || isAuditor) return;
    traceForm('TicketStatusChange', { ticketId: selected.id, status });
    setStatusBusy(true);
    try {
      const updated = await managerService.setTicketStatus(selected.id, status);
      mergeUpdatedTicket(updated);
      toast({
        title: successTitle,
        body: `Ticket ${selected.id} is now ${STATUS_LABELS[status] || status.toLowerCase()}.`,
      });
    } catch (e) {
      toast({ tone: 'error', title: 'Status change failed', body: e?.detail || e?.message || 'Could not update status.' });
    } finally {
      setStatusBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        titleAs="h1"
        eyebrow="Work queues"
        title="Support Tickets"
        description="Tickets raised by customers in their portal appear here. Replies and status updates sync straight back to the customer's My Requests thread."
        action={(
          <Button size="sm" variant="secondary" onClick={() => load(true)} loading={refreshing}>
            <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
          </Button>
        )}
      />

      {/* Live Queue Summary */}
      {tickets && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-500">Total tickets</p>
            <p className="tnum mt-1 text-2xl font-semibold text-midnight-950">{counts.ALL}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-500">Open</p>
            <p className="tnum mt-1 text-2xl font-semibold text-bank-primary">{counts.OPEN}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-500">In progress</p>
            <p className="tnum mt-1 text-2xl font-semibold text-warning-700">{counts.IN_PROGRESS}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-500">Awaiting customer</p>
            <p className="tnum mt-1 text-2xl font-semibold text-ink-800">{counts.WAITING_ON_CUSTOMER}</p>
          </Card>
          <Card className="p-4 col-span-2 sm:col-span-1">
            <p className="text-xs font-medium text-ink-500">Resolved &amp; closed</p>
            <p className="tnum mt-1 text-2xl font-semibold text-emerald-700">{counts.RESOLVED + counts.CLOSED}</p>
          </Card>
        </div>
      )}

      <div className="space-y-3">
        <Tabs
          tabs={TAB_DEFS.map((d) => ({ id: d.id, label: d.label, count: counts[d.id] }))}
          active={tab}
          onChange={setTab}
        />

        <div className="grid gap-2.5 sm:grid-cols-[1fr_200px_170px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by ticket ID (SUP-...), customer, subject, or transaction ref"
              className="pl-9"
            />
          </div>
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter by category">
            <option value="ALL">All categories</option>
            {SUPPORT_CATEGORIES.map((c) => (
              <option key={c.code} value={c.code}>{c.label}</option>
            ))}
          </Select>
          <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} aria-label="Filter by priority">
            <option value="ALL">All priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </Select>
        </div>
      </div>

      {error ? (
        <EmptyState variant="error" icon={LifeBuoy} title="Could not load tickets" body={error} />
      ) : !visible ? (
        <PageLoading />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={LifeBuoy}
          title={tab === 'ALL' && !searchQuery && categoryFilter === 'ALL' && priorityFilter === 'ALL'
            ? 'No tickets yet'
            : 'No matching tickets'}
          body={tab === 'ALL' && !searchQuery && categoryFilter === 'ALL' && priorityFilter === 'ALL'
            ? 'Tickets raised by customers will appear here.'
            : 'Try clearing your filters or selecting another status tab.'}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-ink-100 bg-white shadow-card">
          <ul className="divide-y divide-ink-50">
            {visible.map((t) => {
              const priorityBadge = PRIORITY_BADGES[t.priority] || PRIORITY_BADGES.MEDIUM;
              const isDone = t.status === 'RESOLVED' || t.status === 'CLOSED';
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-midnight-50/60 ${selectedId === t.id ? 'bg-midnight-50' : ''}`}
                    aria-pressed={selectedId === t.id}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-ink-900">{t.subject || '—'}</span>
                        {t.priority && (
                          <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${priorityBadge}`}>
                            {t.priority}
                          </span>
                        )}
                        {t.satisfactionRating && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                            <Star className="h-3 w-3 fill-current" aria-hidden /> {t.satisfactionRating}/5
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-ink-500">
                        <span className="font-medium text-ink-700">{t.customer?.fullName || t.customerId || '—'}</span>
                        <span>· {t.id}</span>
                        <span>· {getCategoryLabel(t.category)}</span>
                        <span>· Raised {formatDate(t.createdAt)}</span>
                        {!isDone && t.slaDueAt && (
                          <span className="inline-flex items-center gap-1 text-midnight-700">
                            · <Clock className="h-3 w-3" aria-hidden /> SLA {formatDateTime(t.slaDueAt)}
                          </span>
                        )}
                        {t.relatedTransactionRef && <span>· Ref: {t.relatedTransactionRef}</span>}
                      </p>
                    </div>
                    <StatusChip status={t.status} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Ticket thread">
          <div className="absolute inset-0 bg-midnight-950/60" onClick={() => setSelectedId(null)} aria-hidden />
          <aside className="absolute right-0 top-0 flex h-[100dvh] max-h-[100dvh] w-full max-w-lg flex-col bg-white shadow-modal overflow-hidden">
            <div className="sticky top-0 z-10 shrink-0 flex items-start justify-between gap-3 border-b border-ink-100 bg-white px-5 py-4">
              <div className="min-w-0">
                <h3 className="truncate text-base font-semibold text-midnight-950">{selected.subject || '—'}</h3>
                <p className="mt-0.5 text-xs text-ink-500">
                  {selected.customer?.fullName || selected.customerId || '—'}
                  {selected.customer?.email ? ` (${selected.customer.email})` : ''}
                  {' · '}{selected.id}
                  {' · '}{getCategoryLabel(selected.category)}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusChip status={selected.status} />
                  {selected.priority && (
                    <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${PRIORITY_BADGES[selected.priority] || PRIORITY_BADGES.MEDIUM}`}>
                      {selected.priority}
                    </span>
                  )}
                  {selected.slaDueAt && selected.status !== 'RESOLVED' && selected.status !== 'CLOSED' && (
                    <span className="inline-flex items-center gap-1 text-xs text-midnight-700">
                      <Clock className="h-3.5 w-3.5" aria-hidden /> SLA due {formatDateTime(selected.slaDueAt)}
                    </span>
                  )}
                </div>
                {selected.relatedTransactionRef && (
                  <p className="mt-1.5 text-xs text-ink-600">
                    Transaction ref: <span className="font-mono font-medium">{selected.relatedTransactionRef}</span>
                  </p>
                )}
              </div>
              <button
                onClick={() => setSelectedId(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg p-2.5 text-ink-500 hover:bg-ink-50 hover:text-ink-800 transition-colors"
                aria-label="Close ticket"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 [scrollbar-width:thin]">
              <div className="rounded-lg border border-ink-200/80 bg-porcelain-50/60 px-3.5 py-2.5 text-xs">
                <p className="font-semibold uppercase tracking-wider text-ink-500 mb-1.5">Applicant</p>
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-3 text-ink-700">
                  <span><strong className="font-medium text-ink-900">Customer:</strong> {selected.customer?.fullName || '—'}</span>
                  <span><strong className="font-medium text-ink-900">Ref:</strong> {selected.customerId || selected.customer?.customerId || '—'}</span>
                  <span><strong className="font-medium text-ink-900">Email:</strong> {selected.customer?.email || '—'}</span>
                </div>
              </div>
              {selected.description && !selected.messages?.some((m) => (m.body === selected.description || m.text === selected.description || m.message === selected.description)) && (
                <div className="rounded-xl bg-porcelain-100 px-3.5 py-3">
                  <p className="text-xs font-semibold text-ink-500">
                    {selected.customer?.fullName || 'Customer'} · {formatDateTime(selected.createdAt)}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink-800">{selected.description}</p>
                </div>
              )}

              {(selected.messages || []).map((m, i) => {
                const role = (m.senderRole || m.from || m.senderType || '').toUpperCase();
                const isStaff = role === 'STAFF' || role === 'SUPPORT';
                const isSystem = role === 'SYSTEM';
                const senderLabel = m.senderName || m.actor || (isStaff ? 'FinEdge Support' : isSystem ? 'FinEdge Support Desk' : (selected.customer?.fullName || 'Customer'));
                const timestamp = m.createdAt || m.at || m.timestamp;
                const body = m.body || m.text || m.message || '—';

                return (
                  <div
                    key={m.id || i}
                    className={`rounded-xl px-3.5 py-3 ${
                      isStaff
                        ? 'border border-midnight-100 bg-midnight-50'
                        : isSystem
                          ? 'border border-ink-100 bg-porcelain-50'
                          : 'bg-porcelain-100'
                    }`}
                  >
                    <p className="text-xs font-semibold text-ink-500">
                      {senderLabel} · {formatDateTime(timestamp)}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink-800">{body}</p>
                  </div>
                );
              })}

              {(selected.messages || []).length === 0 && !selected.description && (
                <p className="text-sm text-ink-500">No messages on this ticket —</p>
              )}

              {selected.satisfactionRating && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-xs text-ink-700">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-800">
                    <span>Customer satisfaction:</span>
                    <span className="inline-flex items-center gap-0.5 text-amber-500">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} className={`h-3.5 w-3.5 ${n <= selected.satisfactionRating ? 'fill-current' : 'text-ink-300'}`} />
                      ))}
                    </span>
                    <span>({selected.satisfactionRating}/5)</span>
                  </div>
                  {selected.satisfactionFeedback && (
                    <p className="mt-1 italic text-ink-700">“{selected.satisfactionFeedback}”</p>
                  )}
                </div>
              )}
            </div>

            <div className="sticky bottom-0 z-10 shrink-0 space-y-3 border-t border-ink-100 bg-porcelain-50 px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <div className="flex flex-wrap gap-2">
                {selected.status === 'OPEN' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={statusBusy}
                    disabled={isAuditor || statusBusy}
                    title={isAuditor ? 'Auditors have read-only access and cannot change ticket status' : undefined}
                    onClick={() => handleStatus('IN_PROGRESS', 'Ticket in progress')}
                  >
                    Start progress
                  </Button>
                )}
                {selected.status === 'WAITING_ON_CUSTOMER' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={statusBusy}
                    disabled={isAuditor || statusBusy}
                    title={isAuditor ? 'Auditors have read-only access and cannot change ticket status' : undefined}
                    onClick={() => handleStatus('IN_PROGRESS', 'Ticket in progress')}
                  >
                    Resume progress
                  </Button>
                )}
                {(selected.status === 'OPEN' || selected.status === 'IN_PROGRESS') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={statusBusy}
                    disabled={isAuditor || statusBusy}
                    title={isAuditor ? 'Auditors have read-only access and cannot change ticket status' : undefined}
                    onClick={() => handleStatus('WAITING_ON_CUSTOMER', 'Awaiting customer reply')}
                  >
                    Await customer
                  </Button>
                )}
                {selected.status !== 'RESOLVED' && selected.status !== 'CLOSED' && (
                  <Button
                    size="sm"
                    variant="primary"
                    loading={statusBusy}
                    disabled={isAuditor || statusBusy}
                    title={isAuditor ? 'Auditors have read-only access and cannot change ticket status' : undefined}
                    onClick={() => handleStatus('RESOLVED', 'Ticket resolved')}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Resolve
                  </Button>
                )}
                {selected.status !== 'CLOSED' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={statusBusy}
                    disabled={isAuditor || statusBusy}
                    title={isAuditor ? 'Auditors have read-only access and cannot change ticket status' : undefined}
                    onClick={() => handleStatus('CLOSED', 'Ticket closed')}
                  >
                    Close ticket
                  </Button>
                )}
                {(selected.status === 'RESOLVED' || selected.status === 'CLOSED') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={statusBusy}
                    disabled={isAuditor || statusBusy}
                    title={isAuditor ? 'Auditors have read-only access and cannot change ticket status' : undefined}
                    onClick={() => handleStatus('OPEN', 'Ticket reopened')}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reopen
                  </Button>
                )}
              </div>

              <Field label="Reply to customer">
                <Textarea
                  rows={3}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Write a reply the customer will see in My Requests…"
                  disabled={isAuditor}
                  title={isAuditor ? 'Auditors have read-only access and cannot reply to tickets' : undefined}
                />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <Select
                  value={replyNextStatus}
                  onChange={(e) => setReplyNextStatus(e.target.value)}
                  disabled={isAuditor}
                  aria-label="Status after reply"
                  className="h-9 text-xs sm:w-52"
                >
                  <option value="">Status: Auto (In Progress)</option>
                  <option value="IN_PROGRESS">Set In Progress</option>
                  <option value="WAITING_ON_CUSTOMER">Set Awaiting Customer</option>
                  <option value="RESOLVED">Set Resolved</option>
                </Select>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" onClick={() => setSelectedId(null)}>
                    Close
                  </Button>
                  <Button
                    loading={sending}
                    disabled={!reply.trim() || isAuditor || sending}
                    title={isAuditor ? 'Auditors have read-only access and cannot reply to tickets' : undefined}
                    onClick={handleReply}
                  >
                    <Send className="h-4 w-4" aria-hidden /> Send reply
                  </Button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
