import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../../services/api';
import {
  GST_RATE_SUGGESTIONS,
  ITEM_TAX_CLASSIFICATION_OPTIONS,
  ITEM_TYPE_OPTIONS,
  MAX_ITEM_RATE_STRING,
  UNIT_SUGGESTIONS,
  type ItemTaxClassification,
  type ItemType,
} from '../../../constants/master';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { useMasterFormShortcuts } from '../../../hooks/useMasterFormShortcuts';
import type { ItemDTO, ItemInput } from '../types';

interface ItemFormProps {
  mode: 'create' | 'edit';
  initialItem?: ItemDTO;
  onSubmit: (payload: ItemInput) => Promise<ItemDTO>;
  onCancel: () => void;
  onReloadLatest?: () => void;
}

const INPUT_CLASS =
  'w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-3 py-2 text-sm text-[var(--bm-text)] placeholder:text-[var(--bm-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)]/40 focus:border-[var(--bm-primary)] disabled:opacity-60';

const LABEL_CLASS = 'block text-xs font-medium text-[var(--bm-text-secondary)] mb-1';
const RATE_REGEX = /^\d+(?:\.\d{1,4})?$/;
const MAX_RATE_INT = 999999999n;

function validateRateString(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (/[eE]/.test(trimmed)) return 'Exponent/scientific notation is not allowed.';
  if (trimmed.startsWith('-')) return 'Default rate cannot be negative.';
  if (!RATE_REGEX.test(trimmed)) {
    return 'Enter a non-negative decimal with at most 4 decimal places.';
  }
  const intPart = trimmed.split('.')[0].replace(/^0+(?=\d)/, '') || '0';
  if (BigInt(intPart) > MAX_RATE_INT) {
    return `Default rate cannot exceed ${MAX_ITEM_RATE_STRING}.`;
  }
  return null;
}

export const ItemForm: React.FC<ItemFormProps> = ({
  mode,
  initialItem,
  onSubmit,
  onCancel,
  onReloadLatest,
}) => {
  const [type, setType] = useState<ItemType>(initialItem?.type ?? 'product');
  const [name, setName] = useState(initialItem?.name ?? '');
  const [code, setCode] = useState(initialItem?.code ?? '');
  const [description, setDescription] = useState(initialItem?.description ?? '');
  const [unit, setUnit] = useState(initialItem?.unit ?? '');
  const [defaultRate, setDefaultRate] = useState(initialItem?.defaultRate ?? '');
  const [hsnSacCode, setHsnSacCode] = useState(initialItem?.hsnSacCode ?? '');
  const [taxClassification, setTaxClassification] = useState<ItemTaxClassification | ''>(
    initialItem?.taxClassification ?? ''
  );
  const [defaultGstRate, setDefaultGstRate] = useState(initialItem?.defaultGstRate ?? '');
  const [priceIncludesGst, setPriceIncludesGst] = useState<'unset' | 'exclusive' | 'inclusive'>(() => {
    if (initialItem?.priceIncludesGst === true) return 'inclusive';
    if (initialItem?.priceIncludesGst === false) return 'exclusive';
    return 'unset';
  });

  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const submittingRef = useRef(false);

  const initialSnapshot = useMemo(
    () =>
      JSON.stringify({
        type: initialItem?.type ?? 'product',
        name: initialItem?.name ?? '',
        code: initialItem?.code ?? '',
        description: initialItem?.description ?? '',
        unit: initialItem?.unit ?? '',
        defaultRate: initialItem?.defaultRate ?? '',
        hsnSacCode: initialItem?.hsnSacCode ?? '',
        taxClassification: initialItem?.taxClassification ?? '',
        defaultGstRate: initialItem?.defaultGstRate ?? '',
        priceIncludesGst:
          initialItem?.priceIncludesGst === true
            ? 'inclusive'
            : initialItem?.priceIncludesGst === false
              ? 'exclusive'
              : 'unset',
      }),
    [initialItem]
  );

  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        type,
        name,
        code,
        description,
        unit,
        defaultRate,
        hsnSacCode,
        taxClassification,
        defaultGstRate,
        priceIncludesGst,
      }),
    [
      type,
      name,
      code,
      description,
      unit,
      defaultRate,
      hsnSacCode,
      taxClassification,
      defaultGstRate,
      priceIncludesGst,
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

  const focusFirstErrorField = (errors: Record<string, string>) => {
    const firstKey = Object.keys(errors)[0];
    if (!firstKey || !formRef.current) return;
    const el = formRef.current.querySelector<HTMLElement>(`[name="${firstKey}"]`);
    el?.focus();
  };

  const handleSave = useCallback(async () => {
    if (isSaving || submittingRef.current) return;
    setFormError(null);
    setErrorCode(null);

    const errors: Record<string, string> = {};
    if (!name.trim()) {
      errors.name = 'Item name is required.';
    }
    const rateError = validateRateString(defaultRate);
    if (rateError) {
      errors.defaultRate = rateError;
    }
    const trimmedHsn = hsnSacCode.trim();
    if (trimmedHsn && !/^[0-9]{1,16}$/.test(trimmedHsn)) {
      errors.hsnSacCode = 'HSN/SAC code must contain digits only (max 16 digits).';
    }
    const trimmedGst = defaultGstRate.trim();
    if (trimmedGst !== '') {
      if (!/^\d+(?:\.\d{1,2})?$/.test(trimmedGst) || Number(trimmedGst) > 100) {
        errors.defaultGstRate = 'Enter a non-negative GST rate (0–100, max 2 decimals).';
      } else if (
        taxClassification !== '' &&
        taxClassification !== 'taxable' &&
        Number(trimmedGst) > 0
      ) {
        errors.defaultGstRate = 'Remove GST rate for non-taxable classifications.';
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      focusFirstErrorField(errors);
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setIsSaving(true);
    try {
      const payload: ItemInput = {
        type,
        name: name.trim(),
        code: code.trim(),
        description: description.trim(),
        unit: unit.trim(),
        defaultRate: defaultRate.trim() === '' ? null : defaultRate.trim(),
        hsnSacCode: trimmedHsn,
        taxClassification: taxClassification === '' ? null : taxClassification,
        defaultGstRate: trimmedGst === '' ? null : trimmedGst,
        priceIncludesGst:
          priceIncludesGst === 'unset' ? null : priceIncludesGst === 'inclusive',
        ...(mode === 'edit' && initialItem
          ? { expectedRevision: initialItem.revision }
          : {}),
      };
      await onSubmit(payload);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorCode(err.code);
        setFormError(err.message);
        if (err.fieldErrors) {
          setFieldErrors(err.fieldErrors);
          focusFirstErrorField(err.fieldErrors);
        } else if (err.code === 'DUPLICATE_ITEM_CODE') {
          const dupErr = { code: 'This item code is already in use in your business.' };
          setFieldErrors(dupErr);
          focusFirstErrorField(dupErr);
        }
      } else {
        setFormError(err instanceof Error ? err.message : 'Failed to save item.');
      }
    } finally {
      submittingRef.current = false;
      setIsSaving(false);
    }
  }, [
    isSaving,
    type,
    name,
    code,
    description,
    unit,
    defaultRate,
    hsnSacCode,
    taxClassification,
    defaultGstRate,
    priceIncludesGst,
    mode,
    initialItem,
    onSubmit,
  ]);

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
      void handleSave();
    },
    onCancel: handleSafeCancel,
  });

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void handleSave();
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

        <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 sm:p-6 space-y-5">
          <fieldset>
            <legend className={LABEL_CLASS}>
              Item Type <span className="text-[var(--bm-danger)]">*</span>
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-1">
              {ITEM_TYPE_OPTIONS.map((opt) => {
                const selected = type === opt.value;
                return (
                  <label
                    key={opt.value}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium cursor-pointer transition-colors ${
                      selected
                        ? 'border-[var(--bm-primary)] bg-[var(--bm-primary-soft)] text-[var(--bm-primary-soft-text)]'
                        : 'border-[var(--bm-border-strong)] bg-[var(--bm-bg)] text-[var(--bm-text-secondary)] hover:bg-[var(--bm-surface-muted)]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="type"
                      value={opt.value}
                      checked={selected}
                      onChange={() => setType(opt.value)}
                      className="sr-only"
                    />
                    {opt.label}
                  </label>
                );
              })}
            </div>
            {fieldError('type')}
          </fieldset>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="item-name" className={LABEL_CLASS}>
                Item / Service Name <span className="text-[var(--bm-danger)]">*</span>
              </label>
              <input
                ref={nameInputRef}
                id="item-name"
                name="name"
                type="text"
                required
                maxLength={160}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? 'name-error' : undefined}
                placeholder="e.g. Industrial Ball Valve, Machine Installation, CNC Cutting"
                className={INPUT_CLASS}
              />
              {fieldError('name')}
            </div>

            <div>
              <label htmlFor="item-code" className={LABEL_CLASS}>
                Item Code (Optional)
              </label>
              <input
                id="item-code"
                name="code"
                type="text"
                maxLength={60}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                aria-invalid={Boolean(fieldErrors.code)}
                aria-describedby={fieldErrors.code ? 'code-error' : 'code-help'}
                placeholder="e.g. IBV-25"
                className={INPUT_CLASS}
              />
              {fieldError('code') || (
                <p id="code-help" className="mt-1 text-xs text-[var(--bm-text-muted)]">
                  Must be unique within your business when entered (including archived items).
                </p>
              )}
            </div>

            <div>
              <label htmlFor="item-unit" className={LABEL_CLASS}>
                Unit (Optional)
              </label>
              <input
                id="item-unit"
                name="unit"
                type="text"
                list="bm-unit-suggestions"
                maxLength={30}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="Choose suggestion or type custom unit"
                className={INPUT_CLASS}
              />
              <datalist id="bm-unit-suggestions">
                {UNIT_SUGGESTIONS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
              {fieldError('unit')}
            </div>

            <div>
              <label htmlFor="item-default-rate" className={LABEL_CLASS}>
                Default Rate (INR, Optional)
              </label>
              <input
                id="item-default-rate"
                name="defaultRate"
                type="text"
                inputMode="decimal"
                value={defaultRate}
                onChange={(e) => setDefaultRate(e.target.value)}
                aria-invalid={Boolean(fieldErrors.defaultRate)}
                aria-describedby={fieldErrors.defaultRate ? 'defaultRate-error' : 'rate-help'}
                placeholder="Leave blank if unset, or e.g. 125.5000"
                className={INPUT_CLASS}
              />
              {fieldError('defaultRate') || (
                <p id="rate-help" className="mt-1 text-xs text-[var(--bm-text-muted)]">
                  Up to 4 decimal places. Editable in future documents. Blank is distinct from 0.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="item-hsn-sac" className={LABEL_CLASS}>
                HSN / SAC Code (Optional)
              </label>
              <input
                id="item-hsn-sac"
                name="hsnSacCode"
                type="text"
                inputMode="numeric"
                maxLength={16}
                value={hsnSacCode}
                onChange={(e) => setHsnSacCode(e.target.value)}
                aria-invalid={Boolean(fieldErrors.hsnSacCode)}
                aria-describedby={fieldErrors.hsnSacCode ? 'hsnSacCode-error' : 'hsn-help'}
                placeholder="e.g. 0402 or 998314"
                className={`${INPUT_CLASS} font-mono`}
              />
              {fieldError('hsnSacCode') || (
                <p id="hsn-help" className="mt-1 text-xs text-[var(--bm-text-muted)]">
                  Leading zeroes are preserved. HSN/SAC does not automatically determine the GST rate.
                </p>
              )}
            </div>

            <div className="md:col-span-2 border-t border-[var(--bm-border)] pt-4 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[var(--bm-text)]">
                  Optional Tax Defaults (For Future Documents)
                </h3>
                <p className="text-xs text-[var(--bm-text-muted)]">
                  Leave blank if not configured. Blank never implies a 0% GST rate. Document
                  issuance remains gated until Phase 6.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="item-tax-classification" className={LABEL_CLASS}>
                    Tax Classification
                  </label>
                  <select
                    id="item-tax-classification"
                    name="taxClassification"
                    value={taxClassification}
                    onChange={(e) =>
                      setTaxClassification(e.target.value as ItemTaxClassification | '')
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="">Not configured</option>
                    {ITEM_TAX_CLASSIFICATION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {fieldError('taxClassification')}
                </div>
                <div>
                  <label htmlFor="item-default-gst-rate" className={LABEL_CLASS}>
                    Default GST Rate (%)
                  </label>
                  <input
                    id="item-default-gst-rate"
                    name="defaultGstRate"
                    type="text"
                    inputMode="decimal"
                    list="bm-gst-rate-suggestions"
                    value={defaultGstRate}
                    onChange={(e) => setDefaultGstRate(e.target.value)}
                    placeholder="Blank or e.g. 18"
                    className={INPUT_CLASS}
                  />
                  <datalist id="bm-gst-rate-suggestions">
                    {GST_RATE_SUGGESTIONS.map((r) => (
                      <option key={r} value={r} />
                    ))}
                  </datalist>
                  {fieldError('defaultGstRate')}
                </div>
                <div>
                  <label htmlFor="item-price-basis" className={LABEL_CLASS}>
                    Default Rate Basis
                  </label>
                  <select
                    id="item-price-basis"
                    name="priceIncludesGst"
                    value={priceIncludesGst}
                    onChange={(e) =>
                      setPriceIncludesGst(e.target.value as 'unset' | 'exclusive' | 'inclusive')
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="unset">Not configured</option>
                    <option value="exclusive">GST Exclusive</option>
                    <option value="inclusive">GST Inclusive</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="item-description" className={LABEL_CLASS}>
                Description (Optional)
              </label>
              <textarea
                id="item-description"
                name="description"
                rows={3}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Specifications, scope of work, or default description..."
                className={INPUT_CLASS}
              />
              <p className="mt-1 text-xs text-[var(--bm-text-muted)] text-right">
                {description.length}/1000
              </p>
            </div>
          </div>
        </section>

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
              {mode === 'create' ? 'Save Item' : 'Save Changes'}
            </Button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={showDiscardConfirm}
        title="Discard unsaved changes?"
        description="You have unsaved changes on this item form. If you leave now, those changes will be lost."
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
