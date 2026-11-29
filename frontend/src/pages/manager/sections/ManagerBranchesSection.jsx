import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Edit3, Lock, Plus, Search, Trash2, Unlock } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  FormError,
  Input,
  Modal,
  PageLoading,
  SectionHeader,
  Table,
  useToast,
} from '../../../components/ui.jsx';
import { managerService } from '../../../services/managerService.js';

const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const EMPTY_FORM = {
  branchCode: '',
  branchName: '',
  ifscCode: '',
  city: '',
  state: '',
  address: '',
  pincode: '',
  phone: '',
};

export default function ManagerBranchesSection() {
  const { toast } = useToast();
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const loadBranches = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await managerService.getBranches();
      setBranches(Array.isArray(data) ? data : data?.data || data?.content || []);
    } catch (err) {
      setLoadError(err?.detail || err?.message || 'Could not load branches.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branches.filter((b) => {
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (b.branchCode || '').toLowerCase().includes(q) ||
        (b.branchName || '').toLowerCase().includes(q) ||
        (b.ifscCode || '').toLowerCase().includes(q) ||
        (b.city || '').toLowerCase().includes(q) ||
        (b.state || '').toLowerCase().includes(q)
      );
    });
  }, [branches, search, statusFilter]);

  const openAdd = () => {
    setEditingBranch(null);
    setForm(EMPTY_FORM);
    setFormErrors({});
    setSubmitError('');
    setModalOpen(true);
  };

  const openEdit = (branch) => {
    setEditingBranch(branch);
    setForm({
      branchCode: branch.branchCode || '',
      branchName: branch.branchName || '',
      ifscCode: branch.ifscCode || '',
      city: branch.city || '',
      state: branch.state || '',
      address: branch.address || '',
      pincode: branch.pincode || '',
      phone: branch.phone || '',
    });
    setFormErrors({});
    setSubmitError('');
    setModalOpen(true);
  };

  const validate = () => {
    const errs = {};
    if (!form.branchCode.trim()) errs.branchCode = 'Branch code is required.';
    if (!form.branchName.trim()) errs.branchName = 'Branch name is required.';
    const ifsc = form.ifscCode.trim().toUpperCase();
    if (!ifsc) errs.ifscCode = 'IFSC code is required.';
    else if (!IFSC_RE.test(ifsc)) errs.ifscCode = 'Invalid IFSC (4 letters, 0, then 6 alphanumeric chars, e.g. FEDG0001021).';
    if (!form.city.trim()) errs.city = 'City is required.';
    if (!form.state.trim()) errs.state = 'State is required.';
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    setSubmitError('');
    try {
      const payload = {
        branchCode: form.branchCode.trim().toUpperCase(),
        branchName: form.branchName.trim(),
        ifscCode: form.ifscCode.trim().toUpperCase(),
        city: form.city.trim(),
        state: form.state.trim(),
        address: form.address.trim() || undefined,
        pincode: form.pincode.trim() || undefined,
        phone: form.phone.trim() || undefined,
      };
      if (editingBranch) {
        await managerService.updateBranch(editingBranch.id, payload);
        toast({
          tone: 'success',
          title: 'Branch updated',
          body: `${payload.branchName} (${payload.ifscCode}) updated across all linked accounts and applications.`,
        });
      } else {
        await managerService.createBranch(payload);
        toast({
          tone: 'success',
          title: 'Branch added',
          body: `${payload.branchName} (${payload.ifscCode}) is now active.`,
        });
      }
      setModalOpen(false);
      await loadBranches();
    } catch (err) {
      setSubmitError(err?.detail || err?.message || 'Failed to save branch.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBlock = async (branch) => {
    setBusyId(branch.id);
    try {
      if (branch.status === 'BLOCKED') {
        await managerService.unblockBranch(branch.id);
        toast({ tone: 'success', title: 'Branch unblocked', body: `${branch.branchName} (${branch.ifscCode}) is now ACTIVE.` });
      } else {
        await managerService.blockBranch(branch.id);
        toast({ tone: 'info', title: 'Branch blocked', body: `${branch.branchName} (${branch.ifscCode}) is now BLOCKED for new accounts.` });
      }
      await loadBranches();
    } catch (err) {
      toast({ tone: 'error', title: 'Action failed', body: err?.detail || err?.message || 'Could not update branch status.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (branch) => {
    if (branch.accountCount > 0) {
      toast({
        tone: 'error',
        title: 'Cannot delete branch',
        body: `${branch.accountCount} account(s) exist for ${branch.branchName}. Block the branch instead.`,
      });
      return;
    }
    setBusyId(branch.id);
    try {
      await managerService.deleteBranch(branch.id);
      toast({ tone: 'success', title: 'Branch deleted', body: `${branch.branchName} (${branch.ifscCode}) has been deleted.` });
      await loadBranches();
    } catch (err) {
      toast({ tone: 'error', title: 'Delete failed', body: err?.detail || err?.message || 'Could not delete branch.' });
    } finally {
      setBusyId(null);
    }
  };

  const columns = [
    {
      key: 'branchCode',
      label: 'Code',
      render: (b) => <span className="font-mono text-xs font-semibold text-midnight-900">{b.branchCode}</span>,
    },
    {
      key: 'branchName',
      label: 'Branch Name',
      render: (b) => (
        <div>
          <p className="font-semibold text-ink-900">{b.branchName}</p>
          <p className="text-xs text-ink-500">{b.city}, {b.state}</p>
        </div>
      ),
    },
    {
      key: 'ifscCode',
      label: 'IFSC Code',
      render: (b) => <span className="font-mono text-xs font-semibold text-bank-primary">{b.ifscCode}</span>,
    },
    {
      key: 'accountCount',
      label: 'Accounts',
      align: 'right',
      render: (b) => <span className="tnum font-medium text-ink-800">{b.accountCount ?? 0}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (b) => (
        <Badge tone={b.status === 'ACTIVE' ? 'success' : 'danger'}>
          {b.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (b) => (
        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="secondary" onClick={() => openEdit(b)} disabled={busyId === b.id} title="Edit branch & IFSC">
            <Edit3 className="h-3.5 w-3.5" aria-hidden /> Edit
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => handleToggleBlock(b)}
            disabled={busyId === b.id}
            title={b.status === 'BLOCKED' ? 'Unblock branch' : 'Block branch'}
          >
            {b.status === 'BLOCKED' ? <Unlock className="h-3.5 w-3.5" aria-hidden /> : <Lock className="h-3.5 w-3.5" aria-hidden />}
            {b.status === 'BLOCKED' ? 'Unblock' : 'Block'}
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => handleDelete(b)}
            disabled={busyId === b.id || (b.accountCount ?? 0) > 0}
            title={(b.accountCount ?? 0) > 0 ? 'Cannot delete branch with existing accounts' : 'Delete branch'}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        titleAs="h1"
        eyebrow="Administration"
        title="Branch & IFSC Directory"
        description="Manage bank branches and IFSC codes. Edits immediately propagate to every linked account and application. Branches with existing accounts cannot be deleted (block them instead)."
        action={
          <Button variant="primary" onClick={openAdd}>
            <Plus className="h-4 w-4" aria-hidden /> Add Branch
          </Button>
        }
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by branch name, IFSC, city..."
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2">
            {['ALL', 'ACTIVE', 'BLOCKED'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === st
                    ? 'bg-bank-primary text-white'
                    : 'bg-porcelain-100 text-ink-700 hover:bg-porcelain-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <FormError message={loadError} />

      {loading ? (
        <PageLoading />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No branches found"
          body="Add a branch or adjust your search filter."
          action={<Button onClick={openAdd}><Plus className="h-4 w-4" /> Add Branch</Button>}
        />
      ) : (
        <Table columns={columns} rows={filtered} rowKey={(b) => b.id} />
      )}

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingBranch ? `Edit Branch — ${editingBranch.branchCode}` : 'Add New Branch'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSave} loading={saving}>
              {editingBranch ? 'Save Changes' : 'Create Branch'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <FormError message={submitError} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Branch Code" required error={formErrors.branchCode}>
              <Input
                value={form.branchCode}
                onChange={(e) => setForm((f) => ({ ...f, branchCode: e.target.value.toUpperCase() }))}
                placeholder="e.g. BR-8011"
                error={formErrors.branchCode}
              />
            </Field>
            <Field label="IFSC Code" required error={formErrors.ifscCode} hint="11 characters (e.g. FEDG0008011)">
              <Input
                value={form.ifscCode}
                onChange={(e) => setForm((f) => ({ ...f, ifscCode: e.target.value.toUpperCase() }))}
                placeholder="FEDG0008011"
                maxLength={11}
                className="font-mono uppercase"
                error={formErrors.ifscCode}
              />
            </Field>
          </div>
          <Field label="Branch Name" required error={formErrors.branchName}>
            <Input
              value={form.branchName}
              onChange={(e) => setForm((f) => ({ ...f, branchName: e.target.value }))}
              placeholder="e.g. Indiranagar Branch"
              error={formErrors.branchName}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="City" required error={formErrors.city}>
              <Input
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                placeholder="Bengaluru"
                error={formErrors.city}
              />
            </Field>
            <Field label="State" required error={formErrors.state}>
              <Input
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                placeholder="Karnataka"
                error={formErrors.state}
              />
            </Field>
          </div>
          <Field label="Address">
            <Input
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              placeholder="Street address"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Pincode">
              <Input
                value={form.pincode}
                onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))}
                placeholder="560038"
                maxLength={10}
              />
            </Field>
            <Field label="Phone">
              <Input
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="080 4890 1122"
              />
            </Field>
          </div>
        </form>
      </Modal>
    </div>
  );
}
