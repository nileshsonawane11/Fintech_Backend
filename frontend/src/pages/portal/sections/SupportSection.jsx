import { traceForm, traceData } from '../../../lib/trace.js';
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2, ChevronDown, Clock, HelpCircle, LifeBuoy, Mail,
  MessageSquare, Phone, Plus, RotateCcw, Scale, Search, Send, Star,
} from 'lucide-react';
import {
  Button, Card, EmptyState, Field, FormError, Input, PageLoading,
  SectionHeader, Select, StatusChip, Textarea, useToast,
} from '../../../components/ui.jsx';
import { useAuth, useDbTick } from '../../../context/AuthContext.jsx';
import { formatDate, formatDateTime, formatINR } from '../../../lib/format.js';
import { BRAND } from '../../../data/products.js';
import { SUPPORT_CATEGORIES, getCategoryLabel } from '../../../data/supportCategories.js';
import { accountService } from '../../../services/accountService.js';
import { customerService } from '../../../services/customerService.js';

const DESC_MAX = 1000;

const STATUS_TABS = [
  { id: 'ALL', label: 'All' },
  { id: 'OPEN', label: 'Open' },
  { id: 'IN_PROGRESS', label: 'In Progress' },
  { id: 'WAITING_ON_CUSTOMER', label: 'Awaiting You' },
  { id: 'RESOLVED', label: 'Resolved' },
  { id: 'CLOSED', label: 'Closed' },
];

const PRIORITY_OPTIONS = [
  { value: 'LOW', label: 'Low (48h SLA)', badge: 'bg-porcelain-100 text-ink-600 border-ink-200' },
  { value: 'MEDIUM', label: 'Medium (24h SLA)', badge: 'bg-midnight-50 text-midnight-700 border-midnight-200' },
  { value: 'HIGH', label: 'High (12h SLA)', badge: 'bg-warning-50 text-warning-700 border-warning-200' },
  { value: 'URGENT', label: 'Urgent (4h SLA)', badge: 'bg-danger-50 text-danger-700 border-danger-200' },
];

const PRIORITY_BADGE_MAP = Object.fromEntries(PRIORITY_OPTIONS.map((p) => [p.value, p.badge]));

const QUICK_FAQS = [
  {
    id: 'faq-payments',
    category: 'PAYMENTS_TRANSFERS',
    question: 'A UPI, IMPS, or NEFT transfer was debited but not credited yet',
    answer: 'Most pending transfers settle automatically within 2 hours (or the next NEFT batch). If the funds have not returned or settled after 24 hours, raise a request under Payments & Transfers and attach the transaction reference.',
  },
  {
    id: 'faq-cards',
    category: 'CARDS',
    question: 'How do I freeze a misplaced card or dispute an unrecognised charge?',
    answer: 'You can temporarily freeze your card immediately from the Cards section. For unrecognised transactions, freeze the card first and raise an Urgent request under Cards with the transaction reference.',
  },
  {
    id: 'faq-kyc',
    category: 'ACCOUNT_STATEMENTS',
    question: 'How long does KYC verification take after submitting documents?',
    answer: 'KYC applications are typically reviewed by our compliance team within 1–2 working days. Ensure your PAN, Aadhaar, Address Proof, and Photograph are clearly legible.',
  },
  {
    id: 'faq-loans',
    category: 'LOANS',
    question: 'How can I request a loan repayment schedule or foreclosure quote?',
    answer: 'Open the Loans section to view your active repayment schedule. For a formal foreclosure quote or EMI date adjustment, raise a request under Loans.',
  },
];

export default function SupportPage() {
  const { user } = useAuth();
  const dbTick = useDbTick('support', { crossTabOnly: true });
  const { toast } = useToast();
  const customerId = user?.customerId;

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replying, setReplying] = useState(false);
  const [actingId, setActingId] = useState(null);
  const [highlightId, setHighlightId] = useState(null);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState(null);

  const [ratingDrafts, setRatingDrafts] = useState({});
  const [feedbackDrafts, setFeedbackDrafts] = useState({});
  const [submittingFeedback, setSubmittingFeedback] = useState(null);

  const [showForm, setShowForm] = useState(false);
  const [category, setCategory] = useState(SUPPORT_CATEGORIES[0].code);
  const [priority, setPriority] = useState('MEDIUM');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [txnRef, setTxnRef] = useState('');
  const [accountGroups, setAccountGroups] = useState([]);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!customerId) return undefined;
    traceData('PortalSupport');
    let live = true;
    setLoading(true);
    customerService.listSupportTickets()
      .then((res) => (Array.isArray(res) ? res : res?.data || res?.content || []))
      .then((rows) => {
        if (!live) return;
        const sorted = [...(rows || [])].sort((a, b) =>
          (a.updatedAt || a.createdAt || '') < (b.updatedAt || b.createdAt || '') ? 1 : -1
        );
        setTickets(sorted);
        setLoadError('');
      })
      .catch((err) => {
        if (live) setLoadError(err?.detail || err?.message || 'We could not load your support requests.');
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => { live = false; };
  }, [customerId, refresh, dbTick]);

  // Lazy-load transactions across customer accounts ONLY when the new-ticket form is opened
  useEffect(() => {
    if (!customerId || !showForm || accountGroups.length > 0) return undefined;
    let live = true;
    accountService.getAccounts()
      .then((res) => (Array.isArray(res) ? res : res?.data || res?.content || []))
      .then(async (accounts) => {
        if (!live) return;
        const groups = await Promise.all(
          (accounts || []).map(async (acc) => {
            try {
              const res = await accountService.getTransactions(acc.id || acc.accountId);
              const txns = Array.isArray(res) ? res : res?.data || res?.content || [];
              return {
                account: acc,
                transactions: (txns || []).slice(0, 10),
              };
            } catch {
              return { account: acc, transactions: [] };
            }
          })
        );
        if (live) setAccountGroups(groups.filter((g) => g.transactions.length > 0));
      })
      .catch(() => { /* transaction reference is optional */ });
    return () => { live = false; };
  }, [customerId, showForm, accountGroups.length]);

  const summary = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let waiting = 0;
    let resolved = 0;
    let closed = 0;
    for (const t of tickets) {
      if (t.status === 'OPEN') open += 1;
      else if (t.status === 'IN_PROGRESS') inProgress += 1;
      else if (t.status === 'WAITING_ON_CUSTOMER') waiting += 1;
      else if (t.status === 'RESOLVED') resolved += 1;
      else if (t.status === 'CLOSED') closed += 1;
    }
    return {
      total: tickets.length,
      active: open + inProgress + waiting,
      waiting,
      completed: resolved + closed,
      counts: { ALL: tickets.length, OPEN: open, IN_PROGRESS: inProgress, WAITING_ON_CUSTOMER: waiting, RESOLVED: resolved, CLOSED: closed },
    };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (q) {
        const ref = t.relatedTransactionRef || t.transactionRef || '';
        const haystack = `${t.ticketNumber || t.id} ${t.subject} ${t.description} ${ref}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, statusFilter, categoryFilter, searchQuery]);

  function upsertTicketInState(updated) {
    const key = updated.ticketNumber || updated.id;
    setTickets((prev) => {
      const rest = prev.filter((item) => (item.ticketNumber || item.id) !== key);
      return [updated, ...rest];
    });
  }

  async function handleReply(ticket) {
    const ticketNumber = ticket.ticketNumber || ticket.id;
    const body = replyDraft.trim();
    if (!body || replying) return;
    traceForm('SupportTicketReply', { ticketId: ticketNumber, body });
    setReplying(true);
    try {
      const updated = await customerService.replySupportTicket(ticketNumber, { body });
      upsertTicketInState(updated);
      setReplyDraft('');
      toast({ title: 'Reply sent', body: `Your message was added to request ${ticketNumber}.` });
    } catch (err) {
      toast({ variant: 'error', title: 'Reply not sent', body: err?.detail || err?.message || 'Please try again.' });
    } finally {
      setReplying(false);
    }
  }

  async function handleCloseTicket(ticket) {
    const ticketNumber = ticket.ticketNumber || ticket.id;
    setActingId(ticketNumber);
    try {
      const updated = await customerService.closeSupportTicket(ticketNumber);
      upsertTicketInState(updated);
      toast({ title: 'Ticket closed', body: `Request ${ticketNumber} has been marked as closed.` });
    } catch (err) {
      toast({ variant: 'error', title: 'Could not close ticket', body: err?.detail || err?.message || 'Please try again.' });
    } finally {
      setActingId(null);
    }
  }

  async function handleReopenTicket(ticket) {
    const ticketNumber = ticket.ticketNumber || ticket.id;
    setActingId(ticketNumber);
    try {
      const updated = await customerService.reopenSupportTicket(ticketNumber);
      upsertTicketInState(updated);
      toast({ title: 'Ticket reopened', body: `Request ${ticketNumber} is active again.` });
    } catch (err) {
      toast({ variant: 'error', title: 'Could not reopen ticket', body: err?.detail || err?.message || 'Please try again.' });
    } finally {
      setActingId(null);
    }
  }

  async function handleSubmitFeedback(ticket) {
    const ticketNumber = ticket.ticketNumber || ticket.id;
    const rating = ratingDrafts[ticketNumber];
    if (!rating) return;
    setSubmittingFeedback(ticketNumber);
    try {
      const updated = await customerService.submitSupportFeedback(ticketNumber, {
        rating,
        feedback: feedbackDrafts[ticketNumber] || '',
      });
      upsertTicketInState(updated);
      toast({ title: 'Thank you for your feedback', body: `Rated ${rating} out of 5 stars.` });
    } catch (err) {
      toast({ variant: 'error', title: 'Feedback not saved', body: err?.detail || err?.message || 'Please try again.' });
    } finally {
      setSubmittingFeedback(null);
    }
  }

  function openRaiseFormWithCategory(catCode) {
    if (catCode) setCategory(catCode);
    setShowForm(true);
    setTimeout(() => {
      document.getElementById('raise-support-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }

  async function handleRaise(e) {
    e.preventDefault();
    if (submitting) return;
    const next = {};
    if (!category) next.category = 'Choose a category.';
    if (subject.trim().length < 5) next.subject = 'Give your request a short subject (5+ characters).';
    if (description.trim().length < 20) next.description = 'A few details help us resolve faster (20+ characters).';
    setErrors(next);
    if (Object.keys(next).length) return;
    traceForm('SupportTicketCreate', {
      category,
      priority,
      subject: subject.trim(),
      description: description.trim(),
      relatedTransactionRef: txnRef || '',
    });
    setSubmitting(true);
    setFormError('');
    try {
      const ticket = await customerService.createSupportTicket({
        category,
        priority,
        subject: subject.trim(),
        description: description.trim(),
        relatedTransactionRef: txnRef || null,
      });
      const ticketKey = ticket.ticketNumber || ticket.id;
      upsertTicketInState(ticket);
      setHighlightId(ticketKey);
      setExpandedId(ticketKey);
      setStatusFilter('ALL');
      setCategoryFilter('ALL');
      setSearchQuery('');
      setShowForm(false);
      setSubject('');
      setDescription('');
      setTxnRef('');
      setPriority('MEDIUM');
      setCategory(SUPPORT_CATEGORIES[0].code);
      setRefresh((r) => r + 1);
      toast({ title: 'Request raised', body: `Your ticket ID is ${ticketKey}. Our team will reply here.` });
    } catch (err) {
      setFormError(err?.detail || err?.message || 'We could not raise your request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && tickets.length === 0) return <PageLoading />;

  return (
    <div className="space-y-8">
      <SectionHeader
        titleAs="h1"
        eyebrow="Help & Support"
        title="Support & my requests"
        description="Track active support requests, reply to our specialist team, browse quick answers, or raise a new ticket."
      />
      <FormError message={loadError} />

      {/* Live summary strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">Total requests</p>
          <p className="tnum mt-1 text-2xl font-semibold text-midnight-950">{summary.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">Active</p>
          <p className="tnum mt-1 text-2xl font-semibold text-bank-primary">{summary.active}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">Awaiting your reply</p>
          <p className="tnum mt-1 text-2xl font-semibold text-warning-700">{summary.waiting}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">Resolved &amp; closed</p>
          <p className="tnum mt-1 text-2xl font-semibold text-emerald-700">{summary.completed}</p>
        </Card>
      </div>

      {/* My Requests */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-semibold text-midnight-950">
            <MessageSquare className="h-5 w-5 text-midnight-700" aria-hidden /> My requests
            <span className="text-sm font-normal text-ink-500">({filteredTickets.length})</span>
          </h3>
          <Button onClick={() => openRaiseFormWithCategory(null)}>
            <Plus className="h-4 w-4" aria-hidden /> Raise a request
          </Button>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col gap-3 rounded-xl border border-ink-100 bg-white p-3.5 shadow-xs">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter requests by status">
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-midnight-950 text-white'
                      : 'bg-porcelain-100 text-ink-700 hover:bg-porcelain-200'
                  }`}
                >
                  {tab.label} ({summary.counts[tab.id] ?? 0})
                </button>
              );
            })}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-[1fr_220px]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by ticket ID (SUP-...), subject, or transaction ref"
                className="pl-9"
              />
            </div>
            <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter by category">
              <option value="ALL">All categories</option>
              {SUPPORT_CATEGORIES.map((c) => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </Select>
          </div>
        </div>

        {filteredTickets.length === 0 ? (
          <EmptyState
            icon={LifeBuoy}
            title={tickets.length === 0 ? 'No requests yet' : 'No matching requests'}
            body={
              tickets.length === 0
                ? 'When you raise a request, it will appear here with its status, SLA target, and full conversation.'
                : 'Try clearing your search or selecting a different status filter.'
            }
          />
        ) : (
          <div className="space-y-3">
            {filteredTickets.map((t) => {
              const ticketKey = t.ticketNumber || t.id;
              const expanded = expandedId === ticketKey;
              const highlighted = highlightId === ticketKey;
              const txRef = t.relatedTransactionRef || t.transactionRef;
              const isResolvedOrClosed = t.status === 'RESOLVED' || t.status === 'CLOSED';
              const priorityBadge = PRIORITY_BADGE_MAP[t.priority] || PRIORITY_BADGE_MAP.MEDIUM;

              return (
                <Card key={ticketKey} className={`p-5 ${highlighted ? 'border-midnight-300 bg-midnight-50/40' : ''}`}>
                  <button
                    type="button"
                    onClick={() => { setExpandedId(expanded ? null : ticketKey); setHighlightId(null); }}
                    className="flex w-full items-start justify-between gap-3 text-left"
                    aria-expanded={expanded}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-midnight-950">{t.subject}</span>
                        <span className="rounded-full border border-ink-200 bg-porcelain-100 px-2 py-0.5 text-xs text-ink-700">
                          {getCategoryLabel(t.category)}
                        </span>
                        {t.priority && (
                          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${priorityBadge}`}>
                            {t.priority}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-500">
                        <span className="tnum font-medium text-ink-700">{ticketKey}</span>
                        <span>· Created {formatDateTime(t.createdAt)}</span>
                        <span>· Updated {formatDateTime(t.updatedAt || t.createdAt)}</span>
                        {!isResolvedOrClosed && t.slaDueAt && (
                          <span className="inline-flex items-center gap-1 text-midnight-700">
                            · <Clock className="h-3 w-3" aria-hidden /> SLA due {formatDateTime(t.slaDueAt)}
                          </span>
                        )}
                        {txRef && <span>· Ref: {txRef}</span>}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusChip status={t.status} />
                      <ChevronDown className={`h-4 w-4 text-ink-400 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden />
                    </div>
                  </button>

                  {expanded && (
                    <div className="mt-4 border-t border-ink-100 pt-4">
                      {/* Thread messages */}
                      <div className="space-y-3">
                        {t.description && !t.messages?.some((m) => m.body === t.description) && (
                          <div className="rounded-lg border border-midnight-100 bg-midnight-50/60 p-3 text-sm leading-relaxed">
                            <div className="flex items-center justify-between text-xs text-ink-500">
                              <span className="font-semibold text-ink-800">You</span>
                              <span>{formatDateTime(t.createdAt)}</span>
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-ink-800">{t.description}</p>
                          </div>
                        )}
                        {(t.messages || []).map((m, idx) => {
                          const isCustomer = m.senderRole === 'CUSTOMER' || m.from === 'CUSTOMER' || m.actorRole === 'CUSTOMER';
                          const isSystem = m.senderRole === 'SYSTEM';
                          return (
                            <div
                              key={m.id || idx}
                              className={`rounded-lg border p-3 text-sm leading-relaxed ${
                                isCustomer
                                  ? 'border-midnight-100 bg-midnight-50/60'
                                  : isSystem
                                    ? 'border-ink-100 bg-porcelain-50'
                                    : 'border-ink-200 bg-porcelain-100/80'
                              }`}
                            >
                              <div className="flex items-center justify-between text-xs text-ink-500">
                                <span className="font-semibold text-ink-800">
                                  {m.senderName || m.actor || (isCustomer ? 'You' : 'FinEdge Support')}
                                </span>
                                <span>{formatDateTime(m.createdAt || m.at)}</span>
                              </div>
                              <p className="mt-1 whitespace-pre-wrap text-ink-800">{m.body}</p>
                            </div>
                          );
                        })}
                      </div>

                      {/* Reply & lifecycle actions */}
                      {!isResolvedOrClosed ? (
                        <div className="mt-4 space-y-3">
                          <div className="flex gap-2">
                            <Input
                              placeholder="Type a reply..."
                              value={replyDraft}
                              onChange={(e) => setReplyDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  handleReply(t);
                                }
                              }}
                              className="flex-1"
                            />
                            <Button size="sm" onClick={() => handleReply(t)} loading={replying} disabled={!replyDraft.trim()}>
                              <Send className="h-4 w-4" /> Reply
                            </Button>
                          </div>
                          <div className="flex justify-end">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleCloseTicket(t)}
                              loading={actingId === ticketKey}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                              Mark as resolved &amp; close
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4 space-y-4 rounded-lg border border-ink-100 bg-porcelain-50 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-medium text-ink-600">
                              This request is {t.status.toLowerCase()}. Need further help on this issue?
                            </p>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleReopenTicket(t)}
                              loading={actingId === ticketKey}
                            >
                              <RotateCcw className="h-3.5 w-3.5 mr-1" />
                              Reopen ticket
                            </Button>
                          </div>

                          {/* CSAT Rating */}
                          {t.satisfactionRating ? (
                            <div className="border-t border-ink-100 pt-3 text-xs text-ink-600">
                              <span className="font-semibold text-ink-800">Your rating: </span>
                              <span className="inline-flex items-center gap-0.5 align-middle text-amber-500">
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <Star key={n} className={`h-3.5 w-3.5 ${n <= t.satisfactionRating ? 'fill-current' : 'text-ink-300'}`} />
                                ))}
                              </span>
                              {t.satisfactionFeedback && <span className="ml-2 italic">“{t.satisfactionFeedback}”</span>}
                            </div>
                          ) : (
                            <div className="border-t border-ink-100 pt-3 space-y-2">
                              <p className="text-xs font-semibold text-ink-800">How was our support?</p>
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="flex items-center gap-1" role="group" aria-label="Rate support">
                                  {[1, 2, 3, 4, 5].map((n) => {
                                    const selected = (ratingDrafts[ticketKey] || 0) >= n;
                                    return (
                                      <button
                                        key={n}
                                        type="button"
                                        onClick={() => setRatingDrafts((prev) => ({ ...prev, [ticketKey]: n }))}
                                        className="p-1 text-amber-500 hover:scale-110 transition-transform"
                                        aria-label={`${n} star${n > 1 ? 's' : ''}`}
                                      >
                                        <Star className={`h-4 w-4 ${selected ? 'fill-current' : 'text-ink-300'}`} />
                                      </button>
                                    );
                                  })}
                                </div>
                                <Input
                                  placeholder="Optional feedback..."
                                  value={feedbackDrafts[ticketKey] || ''}
                                  onChange={(e) => setFeedbackDrafts((prev) => ({ ...prev, [ticketKey]: e.target.value }))}
                                  className="h-9 flex-1 min-w-[180px] text-xs"
                                />
                                <Button
                                  size="sm"
                                  onClick={() => handleSubmitFeedback(t)}
                                  loading={submittingFeedback === ticketKey}
                                  disabled={!ratingDrafts[ticketKey]}
                                >
                                  Submit rating
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick Help / Self-Service FAQs */}
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-base font-semibold text-midnight-950">
          <HelpCircle className="h-5 w-5 text-midnight-700" aria-hidden /> Quick answers
        </h3>
        <div className="space-y-2">
          {QUICK_FAQS.map((faq) => {
            const isOpen = openFaqId === faq.id;
            return (
              <Card key={faq.id} className="p-4">
                <button
                  type="button"
                  onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                  className="flex w-full items-center justify-between gap-3 text-left"
                  aria-expanded={isOpen}
                >
                  <span className="text-sm font-semibold text-ink-900">{faq.question}</span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-ink-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
                </button>
                {isOpen && (
                  <div className="mt-3 border-t border-ink-100 pt-3 text-sm leading-relaxed text-ink-600">
                    <p>{faq.answer}</p>
                    <div className="mt-3">
                      <Button size="sm" variant="secondary" onClick={() => openRaiseFormWithCategory(faq.category)}>
                        Still need help? Raise a request
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </section>

      {/* Support contact tiles */}
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-midnight-950">Direct channels</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <a href={`tel:${BRAND.support.phone.replace(/\s+/g, '')}`} className="flex items-start gap-3 rounded-xl border border-ink-100 bg-white p-4 shadow-card transition-colors hover:border-midnight-400">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-midnight-50 text-midnight-700">
              <Phone className="h-5 w-5" aria-hidden />
            </span>
            <span>
              <span className="block text-sm font-semibold text-ink-900">Call us</span>
              <span className="mt-0.5 block text-[13px] leading-relaxed text-ink-600">{BRAND.support.phone}</span>
              <span className="mt-0.5 block text-xs text-ink-500">{BRAND.support.hours}</span>
            </span>
          </a>
          <a href={`mailto:${BRAND.support.email}`} className="flex items-start gap-3 rounded-xl border border-ink-100 bg-white p-4 shadow-card transition-colors hover:border-midnight-400">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-midnight-50 text-midnight-700">
              <Mail className="h-5 w-5" aria-hidden />
            </span>
            <span>
              <span className="block text-sm font-semibold text-ink-900">Email us</span>
              <span className="mt-0.5 block break-all text-[13px] leading-relaxed text-ink-600">{BRAND.support.email}</span>
              <span className="mt-0.5 block text-xs text-ink-500">We reply within 2 working days</span>
            </span>
          </a>
          <Link to="/grievance-redressal" className="flex items-start gap-3 rounded-xl border border-ink-100 bg-white p-4 shadow-card transition-colors hover:border-midnight-400">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-midnight-50 text-midnight-700">
              <Scale className="h-5 w-5" aria-hidden />
            </span>
            <span>
              <span className="block text-sm font-semibold text-ink-900">Grievance redressal</span>
              <span className="mt-0.5 block text-[13px] leading-relaxed text-ink-600">Escalate an unresolved complaint through the formal grievance process.</span>
            </span>
          </Link>
        </div>
      </section>

      {/* Raise a request */}
      {showForm && (
        <Card id="raise-support-form" className="p-5">
          <h3 className="font-sans text-lg font-semibold text-midnight-950">Raise a request</h3>
          <p className="mt-1 text-sm leading-relaxed text-ink-600">
            Tell us what went wrong. Never include your password, PIN or any one-time code in a support message.
          </p>
          <form onSubmit={handleRaise} className="mt-5 space-y-4" noValidate>
            <FormError message={formError} />
            <Field label="Category" required error={errors.category}>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Request category">
                {SUPPORT_CATEGORIES.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setCategory(c.code)}
                    aria-pressed={category === c.code}
                    className={`rounded-full border px-3.5 py-2 text-sm font-medium transition-colors ${
                      category === c.code
                        ? 'border-bank-primary bg-bank-primary text-white shadow-xs'
                        : 'border-ink-200 bg-white text-ink-700 hover:border-bank-primary-border hover:text-ink-900'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
              <Field label="Subject" required error={errors.subject}>
                <Input
                  type="text"
                  value={subject}
                  onChange={(e) => { setSubject(e.target.value); setErrors((x) => ({ ...x, subject: undefined })); }}
                  placeholder="One line that sums up the problem"
                  error={errors.subject}
                />
              </Field>
              <Field label="Priority" required>
                <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
                  {PRIORITY_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field
              label="Description"
              required
              error={errors.description}
              hint={`${description.length} / ${DESC_MAX} characters`}
            >
              <Textarea
                rows={5}
                maxLength={DESC_MAX}
                value={description}
                onChange={(e) => { setDescription(e.target.value); setErrors((x) => ({ ...x, description: undefined })); }}
                placeholder="Dates, amounts, transaction references, and what you expected instead."
                error={errors.description}
              />
            </Field>
            <Field label="Transaction reference (optional)" hint="If this is about a payment, pick the transaction so the team can find it faster.">
              <Select value={txnRef} onChange={(e) => setTxnRef(e.target.value)}>
                <option value="">No specific transaction</option>
                {accountGroups.map((g) => (
                  <optgroup key={g.account.accountId} label={`${g.account.productName || g.account.type} (ending in ${String(g.account.accountNumber || '').slice(-4)})`}>
                    {g.transactions.map((t) => (
                      <option key={t.id} value={t.reference || t.id}>
                        {formatDate(t.date)} · {t.description} · {formatINR(t.amount)} · {t.reference || t.id}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={submitting} disabled={submitting}>
                Submit request
              </Button>
              <Button type="button" variant="ghost" onClick={() => setShowForm(false)} disabled={submitting}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
