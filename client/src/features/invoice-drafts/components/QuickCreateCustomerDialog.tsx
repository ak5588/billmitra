import React, { useEffect, useState } from 'react';
import { ApiError } from '../../../services/api';
import { customerService } from '../../customers/services/customerService';
import { EMPTY_ADDRESS, type CustomerDTO, type CustomerDuplicateMatch } from '../../customers/types';
import { Button } from '../../../components/ui/Button';
import { CloseIcon } from '../../../components/ui/Icons';
import { StatusBadge } from '../../../components/ui/StatusBadge';

interface QuickCreateCustomerDialogProps {
  open: boolean;
  initialName?: string;
  onClose: () => void;
  onCreated: (customer: CustomerDTO) => void;
}

const INPUT =
  'w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] px-3 py-2 text-sm text-[var(--bm-text)]';

export const QuickCreateCustomerDialog: React.FC<QuickCreateCustomerDialogProps> = ({
  open,
  initialName = '',
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState(initialName);
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<CustomerDuplicateMatch[] | null>(null);

  useEffect(() => {
    if (open) {
      setName(initialName);
      setContactPerson('');
      setPhone('');
      setEmail('');
      setGstin('');
      setCity('');
      setState('');
      setStateCode('');
      setError(null);
      setDuplicates(null);
    }
  }, [initialName, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSaving, onClose, open]);

  if (!open) return null;

  const submit = async (confirmDuplicates: boolean) => {
    if (!name.trim()) {
      setError('Customer name is required.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const res = await customerService.create({
        name: name.trim(),
        contactPerson: contactPerson.trim(),
        phone: phone.trim(),
        whatsapp: '',
        email: email.trim().toLowerCase(),
        gstin: gstin.trim().toUpperCase(),
        pan: '',
        billingAddress: {
          line1: '',
          line2: '',
          city: city.trim(),
          state: state.trim(),
          stateCode: stateCode.trim(),
          pinCode: '',
        },
        shippingAddress: { ...EMPTY_ADDRESS },
        notes: '',
        ...(confirmDuplicates ? { confirmDuplicates: true } : {}),
      });
      onCreated(res.customer);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DUPLICATE_CONFIRMATION_REQUIRED') {
        const list = Array.isArray(err.data?.duplicates)
          ? (err.data!.duplicates as CustomerDuplicateMatch[])
          : [];
        setDuplicates(list);
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to create customer.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qc-customer-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[var(--bm-surface-elevated)] border border-[var(--bm-border)] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--bm-border)]">
          <h2 id="qc-customer-title" className="text-base font-semibold text-[var(--bm-text)]">
            Quick-Create Customer
          </h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            disabled={isSaving}
            className="p-1.5 rounded-lg text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface-muted)]"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {error && (
            <div role="alert" className="p-3 rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] text-xs">
              {error}
            </div>
          )}

          {duplicates && duplicates.length > 0 && (
            <div className="rounded-lg border border-[var(--bm-warning)]/40 bg-[var(--bm-warning-soft)] p-3 space-y-2">
              <p className="text-xs font-semibold text-[var(--bm-warning-text)]">
                Possible duplicate customers found in your business:
              </p>
              <ul className="space-y-1.5">
                {duplicates.map((d) => (
                  <li key={d.id} className="text-xs flex items-center justify-between gap-2">
                    <span className="text-[var(--bm-text)] font-medium truncate">
                      {d.name} {d.phone ? `• ${d.phone}` : ''}
                    </span>
                    {!d.active && <StatusBadge label="Archived" tone="neutral" />}
                  </li>
                ))}
              </ul>
              <div className="flex justify-end gap-2 pt-1">
                <Button size="sm" variant="outline" onClick={() => setDuplicates(null)}>
                  Review / Edit
                </Button>
                <Button size="sm" isLoading={isSaving} onClick={() => void submit(true)}>
                  Save Anyway
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="qc-cust-name" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                Customer Name *
              </label>
              <input
                id="qc-cust-name"
                autoFocus
                type="text"
                value={name}
                onChange={(e) => {
                  setDuplicates(null);
                  setName(e.target.value);
                }}
                className={INPUT}
              />
            </div>
            <div>
              <label htmlFor="qc-cust-contact" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                Contact Person
              </label>
              <input id="qc-cust-contact" type="text" value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} className={INPUT} />
            </div>
            <div>
              <label htmlFor="qc-cust-phone" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                Mobile Number
              </label>
              <input id="qc-cust-phone" type="tel" value={phone} onChange={(e) => { setDuplicates(null); setPhone(e.target.value); }} className={INPUT} />
            </div>
            <div>
              <label htmlFor="qc-cust-email" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                Email
              </label>
              <input id="qc-cust-email" type="email" value={email} onChange={(e) => { setDuplicates(null); setEmail(e.target.value); }} className={INPUT} />
            </div>
            <div>
              <label htmlFor="qc-cust-gstin" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                GSTIN
              </label>
              <input id="qc-cust-gstin" type="text" maxLength={15} value={gstin} onChange={(e) => { setDuplicates(null); setGstin(e.target.value.toUpperCase()); }} className={`${INPUT} uppercase`} />
            </div>
            <div>
              <label htmlFor="qc-cust-city" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                City
              </label>
              <input id="qc-cust-city" type="text" value={city} onChange={(e) => setCity(e.target.value)} className={INPUT} />
            </div>
            <div>
              <label htmlFor="qc-cust-state" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                State / Code
              </label>
              <div className="flex gap-2">
                <input id="qc-cust-state" type="text" placeholder="State" value={state} onChange={(e) => setState(e.target.value)} className={INPUT} />
                <input aria-label="State code" type="text" placeholder="27" maxLength={2} value={stateCode} onChange={(e) => setStateCode(e.target.value)} className={`${INPUT} w-16`} />
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 border-t border-[var(--bm-border)] bg-[var(--bm-surface)]">
          <Button variant="outline" size="sm" disabled={isSaving} onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" isLoading={isSaving} onClick={() => void submit(false)}>
            Create &amp; Select
          </Button>
        </div>
      </div>
    </div>
  );
};
