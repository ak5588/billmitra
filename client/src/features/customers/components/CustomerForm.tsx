import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../../services/api';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useMasterFormShortcuts } from '../../../hooks/useMasterFormShortcuts';
import {
  EMPTY_ADDRESS,
  type CustomerDTO,
  type CustomerDuplicateMatch,
  type CustomerInput,
  type MasterAddress,
} from '../types';

interface CustomerFormProps {
  mode: 'create' | 'edit';
  initialCustomer?: CustomerDTO;
  onSubmit: (payload: CustomerInput) => Promise<CustomerDTO>;
  onCancel: () => void;
  onReloadLatest?: () => void;
}

function addressesEqual(a: MasterAddress, b: MasterAddress): boolean {
  return (
    a.line1 === b.line1 &&
    a.line2 === b.line2 &&
    a.city === b.city &&
    a.state === b.state &&
    a.stateCode === b.stateCode &&
    a.pinCode === b.pinCode
  );
}

function normalizeFormSnapshot(values: {
  name: string;
  contactPerson: string;
  phone: string;
  whatsapp: string;
  email: string;
  gstin: string;
  pan: string;
  billingAddress: MasterAddress;
  shippingAddress: MasterAddress;
  notes: string;
}): string {
  return JSON.stringify(values);
}

const INPUT_CLASS =
  'w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-3 py-2 text-sm text-[var(--bm-text)] placeholder:text-[var(--bm-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)]/40 focus:border-[var(--bm-primary)] disabled:opacity-60';

const LABEL_CLASS = 'block text-xs font-medium text-[var(--bm-text-secondary)] mb-1';

export const CustomerForm: React.FC<CustomerFormProps> = ({
  mode,
  initialCustomer,
  onSubmit,
  onCancel,
  onReloadLatest,
}) => {
  const [name, setName] = useState(initialCustomer?.name ?? '');
  const [contactPerson, setContactPerson] = useState(initialCustomer?.contactPerson ?? '');
  const [phone, setPhone] = useState(initialCustomer?.phone ?? '');
  const [whatsapp, setWhatsapp] = useState(initialCustomer?.whatsapp ?? '');
  const [sameAsMobile, setSameAsMobile] = useState<boolean>(() => {
    if (!initialCustomer) return false;
    return Boolean(initialCustomer.phone) && initialCustomer.phone === initialCustomer.whatsapp;
  });
  const [email, setEmail] = useState(initialCustomer?.email ?? '');
  const [gstin, setGstin] = useState(initialCustomer?.gstin ?? '');
  const [pan, setPan] = useState(initialCustomer?.pan ?? '');
  const [billingAddress, setBillingAddress] = useState<MasterAddress>(
    initialCustomer?.billingAddress ? { ...initialCustomer.billingAddress } : { ...EMPTY_ADDRESS }
  );
  const [shippingAddress, setShippingAddress] = useState<MasterAddress>(
    initialCustomer?.shippingAddress ? { ...initialCustomer.shippingAddress } : { ...EMPTY_ADDRESS }
  );
  const [sameAsBilling, setSameAsBilling] = useState<boolean>(() => {
    if (!initialCustomer) return false;
    const hasBilling = Object.values(initialCustomer.billingAddress).some((v) => v.trim() !== '');
    return hasBilling && addressesEqual(initialCustomer.billingAddress, initialCustomer.shippingAddress);
  });
  const [notes, setNotes] = useState(initialCustomer?.notes ?? '');

  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [duplicateMatches, setDuplicateMatches] = useState<CustomerDuplicateMatch[] | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const submittingRef = useRef(false);

  const effectiveWhatsapp = sameAsMobile ? phone : whatsapp;
  const effectiveShipping = sameAsBilling ? billingAddress : shippingAddress;

  const initialSnapshot = useMemo(
    () =>
      normalizeFormSnapshot({
        name: initialCustomer?.name ?? '',
        contactPerson: initialCustomer?.contactPerson ?? '',
        phone: initialCustomer?.phone ?? '',
        whatsapp: initialCustomer?.whatsapp ?? '',
        email: initialCustomer?.email ?? '',
        gstin: initialCustomer?.gstin ?? '',
        pan: initialCustomer?.pan ?? '',
        billingAddress: initialCustomer?.billingAddress ?? EMPTY_ADDRESS,
        shippingAddress: initialCustomer?.shippingAddress ?? EMPTY_ADDRESS,
        notes: initialCustomer?.notes ?? '',
      }),
    [initialCustomer]
  );

  const currentSnapshot = useMemo(
    () =>
      normalizeFormSnapshot({
        name,
        contactPerson,
        phone,
        whatsapp: effectiveWhatsapp,
        email,
        gstin,
        pan,
        billingAddress,
        shippingAddress: effectiveShipping,
        notes,
      }),
    [
      name,
      contactPerson,
      phone,
      effectiveWhatsapp,
      email,
      gstin,
      pan,
      billingAddress,
      effectiveShipping,
      notes,
    ]
  );

  const isDirty = currentSnapshot !== initialSnapshot;

  useEffect(() => {
    if (mode === 'create') {
      nameInputRef.current?.focus();
    }
  }, [mode]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const clearDuplicateWarningOnEdit = () => {
    if (duplicateMatches) {
      setDuplicateMatches(null);
    }
  };

  const focusFirstErrorField = (errors: Record<string, string>) => {
    const firstKey = Object.keys(errors)[0];
    if (!firstKey || !formRef.current) return;
    const el = formRef.current.querySelector<HTMLElement>(`[name="${firstKey}"]`);
    el?.focus();
  };

  const validateClient = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!name.trim()) {
      errors.name = 'Customer name is required.';
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }
    const trimmedGstin = gstin.trim().toUpperCase();
    if (trimmedGstin && !/^[0-9A-Z]{15}$/.test(trimmedGstin)) {
      errors.gstin = 'GSTIN must be 15 alphanumeric characters.';
    }
    const trimmedPan = pan.trim().toUpperCase();
    if (trimmedPan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(trimmedPan)) {
      errors.pan = 'PAN must follow the format AAAAA9999A.';
    }
    const billPin = billingAddress.pinCode.trim();
    if (billPin && !/^[0-9]{4,10}$/.test(billPin)) {
      errors['billingAddress.pinCode'] = 'PIN code must contain 4 to 10 digits.';
    }
    const shipPin = effectiveShipping.pinCode.trim();
    if (shipPin && !/^[0-9]{4,10}$/.test(shipPin)) {
      errors['shippingAddress.pinCode'] = 'PIN code must contain 4 to 10 digits.';
    }
    return errors;
  };

  const buildPayload = (confirmDuplicates: boolean): CustomerInput => ({
    name: name.trim(),
    contactPerson: contactPerson.trim(),
    phone: phone.trim(),
    whatsapp: effectiveWhatsapp.trim(),
    email: email.trim().toLowerCase(),
    gstin: gstin.trim().toUpperCase(),
    pan: pan.trim().toUpperCase(),
    billingAddress: {
      line1: billingAddress.line1.trim(),
      line2: billingAddress.line2.trim(),
      city: billingAddress.city.trim(),
      state: billingAddress.state.trim(),
      stateCode: billingAddress.stateCode.trim(),
      pinCode: billingAddress.pinCode.trim(),
    },
    shippingAddress: {
      line1: effectiveShipping.line1.trim(),
      line2: effectiveShipping.line2.trim(),
      city: effectiveShipping.city.trim(),
      state: effectiveShipping.state.trim(),
      stateCode: effectiveShipping.stateCode.trim(),
      pinCode: effectiveShipping.pinCode.trim(),
    },
    notes: notes.trim(),
    ...(confirmDuplicates ? { confirmDuplicates: true } : {}),
    ...(mode === 'edit' && initialCustomer
      ? { expectedRevision: initialCustomer.revision }
      : {}),
  });

  const submitWithFlag = useCallback(
    async (confirmDuplicates: boolean) => {
      if (isSaving || submittingRef.current) return;
      setFormError(null);
      setErrorCode(null);

      const clientErrors = validateClient();
      if (Object.keys(clientErrors).length > 0) {
        setFieldErrors(clientErrors);
        focusFirstErrorField(clientErrors);
        return;
      }

      setFieldErrors({});
      submittingRef.current = true;
      setIsSaving(true);
      try {
        await onSubmit(buildPayload(confirmDuplicates));
        setDuplicateMatches(null);
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.code === 'DUPLICATE_CONFIRMATION_REQUIRED') {
            const matches = Array.isArray(err.data?.duplicates)
              ? (err.data!.duplicates as CustomerDuplicateMatch[])
              : [];
            setDuplicateMatches(matches);
            return;
          }
          setErrorCode(err.code);
          setFormError(err.message);
          if (err.fieldErrors) {
            setFieldErrors(err.fieldErrors);
            focusFirstErrorField(err.fieldErrors);
          }
        } else {
          setFormError(err instanceof Error ? err.message : 'Failed to save customer.');
        }
      } finally {
        submittingRef.current = false;
        setIsSaving(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      isSaving,
      name,
      contactPerson,
      phone,
      effectiveWhatsapp,
      email,
      gstin,
      pan,
      billingAddress,
      effectiveShipping,
      notes,
      mode,
      initialCustomer,
      onSubmit,
    ]
  );

  const handleSafeCancel = useCallback(() => {
    if (isSaving) return;
    if (isDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    onCancel();
  }, [isDirty, isSaving, onCancel]);

  useMasterFormShortcuts({
    enabled: !isSaving,
    onSave: () => {
      void submitWithFlag(false);
    },
    onCancel: handleSafeCancel,
  });

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitWithFlag(false);
  };

  const handleToggleSameAsMobile = (checked: boolean) => {
    clearDuplicateWarningOnEdit();
    if (checked) {
      setSameAsMobile(true);
      setWhatsapp(phone);
    } else {
      // Preserve current displayed number so user does not lose it silently.
      setWhatsapp(phone);
      setSameAsMobile(false);
    }
  };

  const handleToggleSameAsBilling = (checked: boolean) => {
    clearDuplicateWarningOnEdit();
    if (checked) {
      setSameAsBilling(true);
      setShippingAddress({ ...billingAddress });
    } else {
      // Preserve current displayed address so user does not lose it silently.
      setShippingAddress({ ...billingAddress });
      setSameAsBilling(false);
    }
  };

  const updateBillingField = (field: keyof MasterAddress, value: string) => {
    clearDuplicateWarningOnEdit();
    setBillingAddress((prev) => ({ ...prev, [field]: value }));
  };

  const updateShippingField = (field: keyof MasterAddress, value: string) => {
    clearDuplicateWarningOnEdit();
    setShippingAddress((prev) => ({ ...prev, [field]: value }));
  };

  const fieldError = (key: string) =>
    fieldErrors[key] ? (
      <p id={`${key}-error`} className="mt-1 text-xs text-[var(--bm-danger-text)]">
        {fieldErrors[key]}
      </p>
    ) : null;

  return (
    <>
      <form ref={formRef} onSubmit={handleFormSubmit} noValidate className="space-y-6">
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-[var(--bm-danger)]/30 bg-[var(--bm-danger-soft)] px-4 py-3 text-sm text-[var(--bm-danger-text)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <span>{formError}</span>
            {errorCode === 'REVISION_CONFLICT' && onReloadLatest && (
              <Button type="button" variant="outline" size="sm" onClick={onReloadLatest}>
                Reload latest
              </Button>
            )}
          </div>
        )}

        {/* Basic Information */}
        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--bm-text)]">Basic Information</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="customer-name" className={LABEL_CLASS}>
                Customer / Company Name <span className="text-[var(--bm-danger)]">*</span>
              </label>
              <input
                ref={nameInputRef}
                id="customer-name"
                name="name"
                type="text"
                required
                maxLength={160}
                value={name}
                onChange={(e) => {
                  clearDuplicateWarningOnEdit();
                  setName(e.target.value);
                }}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? 'name-error' : undefined}
                placeholder="e.g. Bharat Engineering Works"
                className={INPUT_CLASS}
              />
              {fieldError('name')}
            </div>

            <div>
              <label htmlFor="customer-contact-person" className={LABEL_CLASS}>
                Contact Person
              </label>
              <input
                id="customer-contact-person"
                name="contactPerson"
                type="text"
                maxLength={120}
                value={contactPerson}
                onChange={(e) => {
                  clearDuplicateWarningOnEdit();
                  setContactPerson(e.target.value);
                }}
                placeholder="Optional primary contact name"
                className={INPUT_CLASS}
              />
              {fieldError('contactPerson')}
            </div>
          </div>
        </section>

        {/* Contact Information */}
        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--bm-text)]">Contact Information</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="customer-phone" className={LABEL_CLASS}>
                Mobile Number
              </label>
              <input
                id="customer-phone"
                name="phone"
                type="tel"
                maxLength={30}
                value={phone}
                onChange={(e) => {
                  clearDuplicateWarningOnEdit();
                  setPhone(e.target.value);
                }}
                placeholder="e.g. +91 98765 43210"
                className={INPUT_CLASS}
              />
              {fieldError('phone')}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="customer-whatsapp" className="text-xs font-medium text-[var(--bm-text-secondary)]">
                  WhatsApp Number
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-[var(--bm-text-muted)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sameAsMobile}
                    onChange={(e) => handleToggleSameAsMobile(e.target.checked)}
                    className="rounded border-[var(--bm-border-strong)] accent-[var(--bm-primary)]"
                  />
                  Same as mobile
                </label>
              </div>
              <input
                id="customer-whatsapp"
                name="whatsapp"
                type="tel"
                maxLength={30}
                value={effectiveWhatsapp}
                disabled={sameAsMobile}
                onChange={(e) => {
                  clearDuplicateWarningOnEdit();
                  setWhatsapp(e.target.value);
                }}
                placeholder="Optional WhatsApp number"
                className={INPUT_CLASS}
              />
              {fieldError('whatsapp')}
            </div>

            <div className="md:col-span-2">
              <label htmlFor="customer-email" className={LABEL_CLASS}>
                Email Address
              </label>
              <input
                id="customer-email"
                name="email"
                type="email"
                maxLength={160}
                value={email}
                onChange={(e) => {
                  clearDuplicateWarningOnEdit();
                  setEmail(e.target.value);
                }}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                placeholder="accounts@example.com"
                className={INPUT_CLASS}
              />
              {fieldError('email')}
            </div>
          </div>
        </section>

        {/* Tax & Identity */}
        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--bm-text)]">Tax &amp; Identity (Optional)</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="customer-gstin" className={LABEL_CLASS}>
                GSTIN
              </label>
              <input
                id="customer-gstin"
                name="gstin"
                type="text"
                maxLength={15}
                value={gstin}
                onChange={(e) => {
                  clearDuplicateWarningOnEdit();
                  setGstin(e.target.value.toUpperCase());
                }}
                aria-invalid={Boolean(fieldErrors.gstin)}
                aria-describedby={fieldErrors.gstin ? 'gstin-error' : undefined}
                placeholder="15-character GSTIN"
                className={`${INPUT_CLASS} uppercase`}
              />
              {fieldError('gstin')}
            </div>

            <div>
              <label htmlFor="customer-pan" className={LABEL_CLASS}>
                PAN
              </label>
              <input
                id="customer-pan"
                name="pan"
                type="text"
                maxLength={10}
                value={pan}
                onChange={(e) => {
                  clearDuplicateWarningOnEdit();
                  setPan(e.target.value.toUpperCase());
                }}
                aria-invalid={Boolean(fieldErrors.pan)}
                aria-describedby={fieldErrors.pan ? 'pan-error' : undefined}
                placeholder="AAAAA9999A"
                className={`${INPUT_CLASS} uppercase`}
              />
              {fieldError('pan')}
            </div>
          </div>
        </section>

        {/* Billing Address */}
        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--bm-text)]">Billing Address</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="bill-line1" className={LABEL_CLASS}>
                Address Line 1
              </label>
              <input
                id="bill-line1"
                name="billingAddress.line1"
                type="text"
                maxLength={200}
                value={billingAddress.line1}
                onChange={(e) => updateBillingField('line1', e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="bill-line2" className={LABEL_CLASS}>
                Address Line 2
              </label>
              <input
                id="bill-line2"
                name="billingAddress.line2"
                type="text"
                maxLength={200}
                value={billingAddress.line2}
                onChange={(e) => updateBillingField('line2', e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="bill-city" className={LABEL_CLASS}>
                City
              </label>
              <input
                id="bill-city"
                name="billingAddress.city"
                type="text"
                maxLength={100}
                value={billingAddress.city}
                onChange={(e) => updateBillingField('city', e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="bill-state" className={LABEL_CLASS}>
                State
              </label>
              <input
                id="bill-state"
                name="billingAddress.state"
                type="text"
                maxLength={100}
                value={billingAddress.state}
                onChange={(e) => updateBillingField('state', e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="bill-stateCode" className={LABEL_CLASS}>
                State Code
              </label>
              <input
                id="bill-stateCode"
                name="billingAddress.stateCode"
                type="text"
                maxLength={10}
                value={billingAddress.stateCode}
                onChange={(e) => updateBillingField('stateCode', e.target.value)}
                placeholder="e.g. 27"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="bill-pinCode" className={LABEL_CLASS}>
                PIN Code
              </label>
              <input
                id="bill-pinCode"
                name="billingAddress.pinCode"
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={billingAddress.pinCode}
                onChange={(e) => updateBillingField('pinCode', e.target.value)}
                aria-invalid={Boolean(fieldErrors['billingAddress.pinCode'])}
                className={INPUT_CLASS}
              />
              {fieldError('billingAddress.pinCode')}
            </div>
          </div>
        </section>

        {/* Shipping Address */}
        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--bm-text)]">Shipping Address</h2>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--bm-text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={sameAsBilling}
                onChange={(e) => handleToggleSameAsBilling(e.target.checked)}
                className="rounded border-[var(--bm-border-strong)] accent-[var(--bm-primary)]"
              />
              Same as billing address
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="ship-line1" className={LABEL_CLASS}>
                Address Line 1
              </label>
              <input
                id="ship-line1"
                name="shippingAddress.line1"
                type="text"
                maxLength={200}
                disabled={sameAsBilling}
                value={effectiveShipping.line1}
                onChange={(e) => updateShippingField('line1', e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="ship-line2" className={LABEL_CLASS}>
                Address Line 2
              </label>
              <input
                id="ship-line2"
                name="shippingAddress.line2"
                type="text"
                maxLength={200}
                disabled={sameAsBilling}
                value={effectiveShipping.line2}
                onChange={(e) => updateShippingField('line2', e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="ship-city" className={LABEL_CLASS}>
                City
              </label>
              <input
                id="ship-city"
                name="shippingAddress.city"
                type="text"
                maxLength={100}
                disabled={sameAsBilling}
                value={effectiveShipping.city}
                onChange={(e) => updateShippingField('city', e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="ship-state" className={LABEL_CLASS}>
                State
              </label>
              <input
                id="ship-state"
                name="shippingAddress.state"
                type="text"
                maxLength={100}
                disabled={sameAsBilling}
                value={effectiveShipping.state}
                onChange={(e) => updateShippingField('state', e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="ship-stateCode" className={LABEL_CLASS}>
                State Code
              </label>
              <input
                id="ship-stateCode"
                name="shippingAddress.stateCode"
                type="text"
                maxLength={10}
                disabled={sameAsBilling}
                value={effectiveShipping.stateCode}
                onChange={(e) => updateShippingField('stateCode', e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="ship-pinCode" className={LABEL_CLASS}>
                PIN Code
              </label>
              <input
                id="ship-pinCode"
                name="shippingAddress.pinCode"
                type="text"
                inputMode="numeric"
                maxLength={10}
                disabled={sameAsBilling}
                value={effectiveShipping.pinCode}
                onChange={(e) => updateShippingField('pinCode', e.target.value)}
                aria-invalid={Boolean(fieldErrors['shippingAddress.pinCode'])}
                className={INPUT_CLASS}
              />
              {fieldError('shippingAddress.pinCode')}
            </div>
          </div>
        </section>

        {/* Notes */}
        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 sm:p-6 space-y-3">
          <label htmlFor="customer-notes" className="block text-base font-semibold text-[var(--bm-text)]">
            Notes (Optional)
          </label>
          <textarea
            id="customer-notes"
            name="notes"
            rows={3}
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Delivery instructions or internal notes..."
            className={INPUT_CLASS}
          />
          <p className="text-xs text-[var(--bm-text-muted)] text-right">{notes.length}/1000</p>
        </section>

        {/* Actions */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <p className="text-xs text-[var(--bm-text-muted)]">
            Shortcuts: <kbd className="px-1.5 py-0.5 rounded bg-[var(--bm-surface-muted)] border border-[var(--bm-border)]">F2</kbd> Save &bull;{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-[var(--bm-surface-muted)] border border-[var(--bm-border)]">Esc</kbd> Cancel
          </p>
          <div className="flex items-center justify-end gap-3">
            <Button type="button" variant="outline" disabled={isSaving} onClick={handleSafeCancel}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isSaving}>
              {mode === 'create' ? 'Save Customer' : 'Save Changes'}
            </Button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={Boolean(duplicateMatches && duplicateMatches.length > 0)}
        title="Possible Duplicate Customers Found"
        description="Existing customer records in your business match one or more fields you entered. Review them before continuing."
        confirmLabel="Save Anyway"
        cancelLabel="Review & Edit"
        isBusy={isSaving}
        onCancel={() => setDuplicateMatches(null)}
        onConfirm={() => void submitWithFlag(true)}
      >
        <ul className="max-h-56 overflow-y-auto divide-y divide-[var(--bm-border)] rounded-lg border border-[var(--bm-border)] bg-[var(--bm-bg)]">
          {(duplicateMatches || []).map((match) => (
            <li key={match.id} className="p-3 space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--bm-text)] truncate">{match.name}</span>
                <StatusBadge
                  label={match.active ? 'Active' : 'Archived'}
                  tone={match.active ? 'success' : 'neutral'}
                />
              </div>
              <p className="text-[var(--bm-text-secondary)]">
                Matched: {match.matchedFields.join(', ')}
              </p>
              <p className="text-[var(--bm-text-muted)]">
                {[match.phone, match.gstin, match.email].filter(Boolean).join(' • ') ||
                  'No contact details recorded'}
              </p>
            </li>
          ))}
        </ul>
      </ConfirmDialog>

      <ConfirmDialog
        open={showDiscardConfirm}
        title="Discard unsaved changes?"
        description="You have unsaved changes on this customer form. If you leave now, those changes will be lost."
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        variant="danger"
        onCancel={() => setShowDiscardConfirm(false)}
        onConfirm={() => {
          setShowDiscardConfirm(false);
          onCancel();
        }}
      />
    </>
  );
};
