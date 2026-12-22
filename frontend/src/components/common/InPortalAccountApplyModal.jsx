import React, { useEffect, useRef, useState } from 'react';
import { Button, Field, FormError, Input, Modal, useToast } from '../ui.jsx';
import { ACCOUNTS } from '../../data/products.js';
import { accountService } from '../../services/accountService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatINR } from '../../lib/format.js';
import { Landmark, CheckCircle2, ShieldCheck, AlertCircle } from 'lucide-react';

export function InPortalAccountApplyModal({ open, onClose, onApplied }) {
  const { user } = useAuth();
  if (!open) return null;
  return <AccountForm key={user?.customerId} user={user} onClose={onClose} onApplied={onApplied} />;
}

function AccountForm({ user, onClose, onApplied }) {
  const { toast } = useToast();
  const [selectedSlug, setSelectedSlug] = useState('everyday-savings');
  const [initialDeposit, setInitialDeposit] = useState('10000');
  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [ifscCheck, setIfscCheck] = useState(null);
  const [verifyingIfsc, setVerifyingIfsc] = useState(false);
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeDob, setNomineeDob] = useState('');
  const [relationship, setRelationship] = useState('');
  const branchVersion = useRef(0);
  const submitting = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);

  const selectedProduct = ACCOUNTS.find(a => a.slug === selectedSlug) || ACCOUNTS[0];

  useEffect(() => {
    let alive = true;
    accountService.getBranches()
      .then((res) => {
        if (!alive) return;
        const list = Array.isArray(res) ? res : res?.data || res?.content || [];
        setBranches(list);
        if (list.length > 0 && branchVersion.current === 0) {
          setBranchId(list[0].id);
          setIfscCode(list[0].ifscCode);
          setIfscCheck({ valid: true, message: `Verified: ${list[0].branchName} (${list[0].city})` });
        }
      })
      .catch(() => {
        if (alive && branchVersion.current === 0) setIfscCheck({ valid: false, message: 'Branches could not be loaded. Enter the IFSC and verify it.' });
      });
    return () => { alive = false; };
  }, []);

  const handleBranchSelect = (e) => {
    branchVersion.current++;
    setVerifyingIfsc(false);
    const id = e.target.value;
    setBranchId(id);
    const found = branches.find((b) => String(b.id) === String(id));
    if (found) {
      setIfscCode(found.ifscCode);
      setIfscCheck({ valid: true, message: `Verified: ${found.branchName} (${found.city})` });
    } else {
      setIfscCode('');
      setIfscCheck(null);
    }
  };

  const handleVerifyIfsc = async () => {
    if (verifyingIfsc) return;
    const clean = ifscCode.trim().toUpperCase();
    if (!clean) {
      setIfscCheck({ valid: false, message: 'Enter an IFSC code to verify.' });
      return;
    }
    const version = ++branchVersion.current;
    setVerifyingIfsc(true);
    setIfscCheck(null);
    try {
      const res = await accountService.verifyIfsc(clean);
      if (version !== branchVersion.current) return;
      if (res?.valid && res?.finEdgeBranch && res?.active) {
        setBranchId(res.branchId || '');
        setIfscCode(res.ifscCode || clean);
        setIfscCheck({ valid: true, message: res.message || `Verified: ${res.branchName}` });
      } else {
        setBranchId('');
        setIfscCheck({
          valid: false,
          message: res?.message || 'Enter a valid, active FinEdge branch IFSC code.'
        });
      }
    } catch (err) {
      if (version !== branchVersion.current) return;
      setIfscCheck({ valid: false, message: err?.detail || err?.message || 'Could not verify IFSC code.' });
    } finally {
      if (version === branchVersion.current) setVerifyingIfsc(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting.current || success) return;
    if (!user?.customerId) {
      setError('Please sign in to apply for an account.');
      return;
    }
    const depositNum = Number(initialDeposit);
    if (!Number.isFinite(depositNum) || depositNum < 1000) {
      setError('Initial deposit must be at least ₹1,000.');
      return;
    }
    if (!branchId || !ifscCheck?.valid || verifyingIfsc) {
      setError('Please select a branch or verify a FinEdge IFSC code.');
      return;
    }

    const hasNominee = Boolean(nomineeName.trim() || nomineeDob || relationship);
    if (hasNominee && (!nomineeName.trim() || !nomineeDob || !relationship)) {
      setError('Complete all three nominee fields or leave all three blank.');
      return;
    }
    submitting.current = true;
    setLoading(true);
    setError('');
    try {
      const app = await accountService.applyForAccount({
        accountType: selectedProduct.name,
        productCode: selectedProduct.slug.toUpperCase().replace(/-/g, '_'),
        productName: selectedProduct.name,
        initialFundingAmount: depositNum,
        branchId: branchId || undefined,
        ifscCode: ifscCode.trim().toUpperCase() || undefined,
        nominee: hasNominee ? { fullName: nomineeName.trim(), relationship, dateOfBirth: nomineeDob } : undefined
      });
      setSuccess(app);
      toast({
        tone: 'success',
        title: 'Account application submitted',
        body: `Application ${app.accountApplicationId || app.id} for ${selectedProduct.name} submitted successfully.`
      });
      if (onApplied) onApplied(app);
    } catch (err) {
      setError(err?.detail || err?.message || 'Failed to submit account application. Please try again.');
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (submitting.current) return;
    setError('');
    setSuccess(null);
    onClose();
  };

  return (
    <Modal
      open
      onClose={handleClose}
      title="Apply for an Account"
      footer={
        success ? (
          <Button variant="primary" onClick={handleClose}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={handleClose} disabled={loading}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="portal-account-application" loading={loading} disabled={verifyingIfsc}>
              Submit Application
            </Button>
          </>
        )
      }
    >
      {success ? (
        <div className="py-4 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h3 className="font-sans text-lg font-bold text-ink-900">Application Submitted</h3>
          <p className="text-sm text-ink-600">
            Your application for <strong>{selectedProduct.name}</strong> has been received under reference{' '}
            <span className="font-mono font-semibold text-ink-900">{success.accountApplicationId || success.id}</span>
            {success.ifscCode ? ` (IFSC ${success.ifscCode})` : ''}. It is now under review by operations.
          </p>
        </div>
      ) : (
        <form id="portal-account-application" onSubmit={handleSubmit} className="space-y-4">
          <FormError message={error} />
          <div>
            <label className="block text-xs font-semibold text-ink-700 mb-2">
              Select Account Product <span className="text-danger-600">*</span>
            </label>
            <div className="grid gap-2 max-h-48 overflow-y-auto pr-1">
              {ACCOUNTS.map((acc) => {
                const isSelected = selectedSlug === acc.slug;
                return (
                  <button
                    key={acc.slug}
                    type="button"
                    onClick={() => setSelectedSlug(acc.slug)}
                    className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-bank-primary bg-bank-primary-light/30 ring-1 ring-bank-primary'
                        : 'border-ink-200 bg-white hover:border-ink-300'
                    }`}
                  >
                    <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${isSelected ? 'bg-bank-primary text-white' : 'bg-porcelain-100 text-ink-600'}`}>
                      <Landmark className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink-900">{acc.name}</p>
                      <p className="text-xs text-ink-500 line-clamp-1">{acc.tagline || acc.overview}</p>
                      {acc.amb && (
                        <p className="mt-1 text-xs font-medium text-bank-primary">
                          Min balance: {typeof acc.amb === 'object' ? (acc.amb.label || (acc.amb.amount ? formatINR(acc.amb.amount) : 'Zero balance')) : String(acc.amb)}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Initial Deposit (₹)" required hint="Credited upon account approval">
              <Input
                type="number"
                min="1000"
                step="0.01"
                value={initialDeposit}
                onChange={(e) => setInitialDeposit(e.target.value)}
                placeholder="10000"
              />
            </Field>

            <Field label="Home Branch" required>
              <select
                value={branchId}
                onChange={handleBranchSelect}
                className="h-[42px] w-full rounded-lg border border-ink-200 bg-white px-3 text-sm text-ink-900 focus:border-bank-primary-border"
              >
                <option value="">Select branch or verify IFSC</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.branchName} ({b.city}) — {b.ifscCode}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Branch IFSC Code" required hint="Select a branch above or enter IFSC and click Verify">
            <div className="flex gap-2">
              <Input
                type="text"
                value={ifscCode}
                onChange={(e) => {
                  branchVersion.current++;
                  setVerifyingIfsc(false);
                  setBranchId('');
                  setIfscCode(e.target.value.toUpperCase());
                  setIfscCheck(null);
                }}
                placeholder="e.g. FEDG0001021"
                maxLength={11}
                className="font-mono uppercase"
              />
              <Button type="button" variant="secondary" onClick={handleVerifyIfsc} loading={verifyingIfsc}>
                Verify IFSC
              </Button>
            </div>
            {ifscCheck && (
              <p className={`mt-1.5 flex items-center gap-1.5 text-xs ${ifscCheck.valid ? 'text-emerald-700' : 'text-danger-600'}`}>
                {ifscCheck.valid ? <ShieldCheck className="h-3.5 w-3.5 shrink-0" /> : <AlertCircle className="h-3.5 w-3.5 shrink-0" />}
                {ifscCheck.message}
              </p>
            )}
          </Field>

          <Field label="Nominee Full Name" hint="Optional. Complete all three fields to add a nominee.">
            <Input
              type="text"
              value={nomineeName}
              onChange={(e) => setNomineeName(e.target.value)}
              maxLength={150}
              placeholder="Full legal name"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Relationship">
              <select value={relationship} onChange={e => setRelationship(e.target.value)}
                className="h-11 w-full rounded-lg border border-ink-200 bg-white px-3 text-sm">
                <option value="">Select relationship</option>
                {['Spouse', 'Child', 'Parent', 'Sibling', 'Other'].map(label =>
                  <option key={label} value={label.toUpperCase()}>{label}</option>)}
              </select>
            </Field>
            <Field label="Nominee Date of Birth">
              <Input type="date" value={nomineeDob} onChange={e => setNomineeDob(e.target.value)} />
            </Field>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default InPortalAccountApplyModal;
