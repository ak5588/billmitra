import React, { useEffect, useState } from 'react';
import { UNIT_SUGGESTIONS, type ItemType } from '../../../constants/master';
import { itemService } from '../../items/services/itemService';
import type { ItemDTO } from '../../items/types';
import { Button } from '../../../components/ui/Button';
import { CloseIcon } from '../../../components/ui/Icons';

interface QuickCreateItemDialogProps {
  open: boolean;
  initialName?: string;
  taxMode: 'gst' | 'non_gst';
  permittedGstRates: string[];
  submitLabel?: string;
  onClose: () => void;
  onCreated: (item: ItemDTO) => void;
}

const INPUT =
  'w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] px-3 py-2 text-sm text-[var(--bm-text)]';

export const QuickCreateItemDialog: React.FC<QuickCreateItemDialogProps> = ({
  open,
  initialName = '',
  taxMode,
  permittedGstRates,
  submitLabel,
  onClose,
  onCreated,
}) => {
  const [type, setType] = useState<ItemType>('product');
  const [name, setName] = useState(initialName);
  const [code, setCode] = useState('');
  const [unit, setUnit] = useState('PCS');
  const [hsnSacCode, setHsnSacCode] = useState('');
  const [defaultRate, setDefaultRate] = useState('');
  const [defaultGstRate, setDefaultGstRate] = useState('');
  const [priceIncludesGst, setPriceIncludesGst] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setType('product');
      setName(initialName);
      setCode('');
      setUnit('PCS');
      setHsnSacCode('');
      setDefaultRate('');
      setDefaultGstRate(taxMode === 'gst' && permittedGstRates.includes('18') ? '18' : '');
      setPriceIncludesGst(false);
      setError(null);
    }
  }, [initialName, open, permittedGstRates, taxMode]);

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

  const submit = async () => {
    if (!name.trim()) {
      setError('Item name is required.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const res = await itemService.create({
        type,
        name: name.trim(),
        code: code.trim(),
        description: '',
        unit: unit.trim(),
        hsnSacCode: hsnSacCode.trim(),
        defaultRate: defaultRate.trim() || null,
        taxClassification: taxMode === 'gst' && defaultGstRate ? 'taxable' : null,
        defaultGstRate: taxMode === 'gst' && defaultGstRate ? defaultGstRate : null,
        priceIncludesGst: taxMode === 'gst' && defaultGstRate ? priceIncludesGst : null,
      });
      onCreated(res.item);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create catalog item.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qc-item-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[var(--bm-surface-elevated)] border border-[var(--bm-border)] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--bm-border)]">
          <h2 id="qc-item-title" className="text-base font-semibold text-[var(--bm-text)]">
            Quick-Create Catalog Item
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

        <div className="p-5 space-y-4">
          {error && (
            <div role="alert" className="p-3 rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] text-xs">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="qc-item-type" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                Type
              </label>
              <select
                id="qc-item-type"
                value={type}
                onChange={(e) => setType(e.target.value as ItemType)}
                className={INPUT}
              >
                <option value="product">Product</option>
                <option value="service">Service</option>
                <option value="job_work">Job Work</option>
              </select>
            </div>
            <div>
              <label htmlFor="qc-item-code" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                Item Code (Optional)
              </label>
              <input id="qc-item-code" type="text" value={code} onChange={(e) => setCode(e.target.value)} className={INPUT} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="qc-item-name" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                Item Name *
              </label>
              <input id="qc-item-name" autoFocus type="text" value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
            </div>
            <div>
              <label htmlFor="qc-item-unit" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                Unit
              </label>
              <input id="qc-item-unit" list="qc-common-units" type="text" value={unit} onChange={(e) => setUnit(e.target.value)} className={INPUT} />
              <datalist id="qc-common-units">
                {UNIT_SUGGESTIONS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
            <div>
              <label htmlFor="qc-item-hsn" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                HSN / SAC
              </label>
              <input id="qc-item-hsn" type="text" inputMode="numeric" value={hsnSacCode} onChange={(e) => setHsnSacCode(e.target.value)} className={INPUT} />
            </div>
            <div>
              <label htmlFor="qc-item-rate" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                Default Rate (₹)
              </label>
              <input id="qc-item-rate" type="text" inputMode="decimal" placeholder="0.00" value={defaultRate} onChange={(e) => setDefaultRate(e.target.value)} className={INPUT} />
            </div>
            {taxMode === 'gst' && (
              <div>
                <label htmlFor="qc-item-gst" className="block text-xs font-medium text-[var(--bm-text-secondary)] mb-1">
                  Default GST %
                </label>
                <select
                  id="qc-item-gst"
                  value={defaultGstRate}
                  onChange={(e) => setDefaultGstRate(e.target.value)}
                  className={INPUT}
                >
                  <option value="">None / Set on invoice</option>
                  {(permittedGstRates.length > 0 ? permittedGstRates : ['0', '5', '12', '18', '28']).map((r) => (
                    <option key={r} value={r}>
                      {r}%
                    </option>
                  ))}
                </select>
              </div>
            )}
            {taxMode === 'gst' && defaultGstRate && (
              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--bm-text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={priceIncludesGst}
                    onChange={(e) => setPriceIncludesGst(e.target.checked)}
                    className="rounded accent-[var(--bm-primary)]"
                  />
                  Default rate includes GST
                </label>
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 border-t border-[var(--bm-border)] bg-[var(--bm-surface)]">
          <Button variant="outline" size="sm" disabled={isSaving} onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" isLoading={isSaving} onClick={() => void submit()}>
            {submitLabel || 'Create & Add to Invoice'}
          </Button>
        </div>
      </div>
    </div>
  );
};
