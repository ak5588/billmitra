import React, { useCallback, useEffect, useState } from 'react';
import { adminService } from '../services/adminService';
import type { DocumentSequenceDTO, DocumentType } from '../types';
import { Button } from '../../../components/ui/Button';
import { StatusBadge } from '../../../components/ui/StatusBadge';

interface DocumentSequenceConfigProps {
  businessId: string;
  onConfigured?: () => void;
}

const DEFAULT_PREFIX: Record<DocumentType, string> = {
  invoice: 'INV',
  quotation: 'QT',
  challan: 'DC',
};

const LABELS: Record<DocumentType, string> = {
  invoice: 'Invoice',
  quotation: 'Quotation (Reserved)',
  challan: 'Delivery Challan (Reserved)',
};

const INPUT_CLS =
  'mt-1 block w-full px-3 py-2 bg-[var(--bm-input-bg)] border border-[var(--bm-border-strong)] rounded-md text-sm text-[var(--bm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)]/40 disabled:opacity-60';

export const DocumentSequenceConfig: React.FC<DocumentSequenceConfigProps> = ({
  businessId,
  onConfigured,
}) => {
  const [sequences, setSequences] = useState<DocumentSequenceDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [docType, setDocType] = useState<DocumentType>('invoice');
  const [prefix, setPrefix] = useState('INV');
  const [startingNumber, setStartingNumber] = useState('1');
  const [financialYear, setFinancialYear] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await adminService.listSequences(businessId);
      setSequences(res.sequences);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load numbering sequences.');
    } finally {
      setIsLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const parsedStart = Number(startingNumber);
    if (!Number.isInteger(parsedStart) || parsedStart < 1 || parsedStart > 99999) {
      setError('Starting number must be an integer between 1 and 99999.');
      return;
    }

    const existing = sequences.find(
      (s) =>
        s.documentType === docType &&
        (!financialYear.trim() || s.financialYear === financialYear.trim())
    );

    setIsSaving(true);
    try {
      const res = await adminService.configureSequence(businessId, docType, {
        prefix: prefix.trim().toUpperCase(),
        startingNumber: parsedStart,
        ...(financialYear.trim() ? { financialYear: financialYear.trim() } : {}),
        ...(existing ? { expectedVersion: existing.sequenceVersion } : {}),
      });
      setSuccess(
        `Configured ${res.sequence.documentType} FY ${res.sequence.financialYear}: next number ${res.sequence.nextPreview || 'exhausted'}.`
      );
      await load();
      onConfigured?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to configure numbering sequence.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl shadow p-6 space-y-5">
      <div className="border-b border-[var(--bm-border)] pb-3">
        <h3 className="text-lg font-semibold text-[var(--bm-text)]">
          Financial-Year Numbering Configuration
        </h3>
        <p className="text-xs text-[var(--bm-text-muted)] mt-0.5">
          Configure initial prefix (1–4 uppercase alphanumeric chars) and starting number
          (1–99999) before first reservation. Configuration locks permanently once numbering begins.
          Real invoice issuance remains gated until Phase 6 template assignment.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-md text-sm bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)]"
        >
          {error}
        </div>
      )}
      {success && (
        <div
          role="status"
          className="p-3 rounded-md text-sm bg-[var(--bm-success-soft)] text-[var(--bm-success-text)]"
        >
          {success}
        </div>
      )}

      {!isLoading && sequences.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-[var(--bm-border)]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bm-surface-muted)] text-[var(--bm-text-secondary)] uppercase">
              <tr>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">FY</th>
                <th className="px-3 py-2">Prefix</th>
                <th className="px-3 py-2">Start</th>
                <th className="px-3 py-2">Next</th>
                <th className="px-3 py-2">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--bm-border)]">
              {sequences.map((seq) => (
                <tr key={seq.id}>
                  <td className="px-3 py-2 font-medium text-[var(--bm-text)]">
                    {LABELS[seq.documentType]}
                  </td>
                  <td className="px-3 py-2 font-mono">{seq.financialYear}</td>
                  <td className="px-3 py-2 font-mono">{seq.prefix}</td>
                  <td className="px-3 py-2 font-mono">{seq.startingNumber}</td>
                  <td className="px-3 py-2 font-mono">{seq.nextPreview || 'Exhausted'}</td>
                  <td className="px-3 py-2">
                    <StatusBadge
                      label={seq.configLocked ? 'Locked' : 'Editable'}
                      tone={seq.configLocked ? 'warning' : 'success'}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
        <div>
          <label htmlFor="seq-type" className="block text-xs font-medium text-[var(--bm-text-secondary)]">
            Document Type
          </label>
          <select
            id="seq-type"
            value={docType}
            onChange={(e) => {
              const next = e.target.value as DocumentType;
              setDocType(next);
              setPrefix(DEFAULT_PREFIX[next]);
            }}
            className={INPUT_CLS}
          >
            <option value="invoice">Invoice</option>
            <option value="quotation">Quotation (Reserved)</option>
            <option value="challan">Delivery Challan (Reserved)</option>
          </select>
        </div>

        <div>
          <label htmlFor="seq-prefix" className="block text-xs font-medium text-[var(--bm-text-secondary)]">
            Prefix (1–4 chars)
          </label>
          <input
            id="seq-prefix"
            type="text"
            maxLength={4}
            required
            value={prefix}
            onChange={(e) => setPrefix(e.target.value.toUpperCase())}
            className={`${INPUT_CLS} font-mono uppercase`}
          />
        </div>

        <div>
          <label htmlFor="seq-start" className="block text-xs font-medium text-[var(--bm-text-secondary)]">
            Starting Number
          </label>
          <input
            id="seq-start"
            type="number"
            min={1}
            max={99999}
            required
            value={startingNumber}
            onChange={(e) => setStartingNumber(e.target.value)}
            className={INPUT_CLS}
          />
        </div>

        <div>
          <label htmlFor="seq-fy" className="block text-xs font-medium text-[var(--bm-text-secondary)]">
            FY Override (Optional, e.g. 26-27)
          </label>
          <input
            id="seq-fy"
            type="text"
            maxLength={5}
            placeholder="Current India FY"
            value={financialYear}
            onChange={(e) => setFinancialYear(e.target.value)}
            className={`${INPUT_CLS} font-mono`}
          />
        </div>

        <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
          <Button type="submit" isLoading={isSaving}>
            Save Numbering Config
          </Button>
        </div>
      </form>
    </section>
  );
};
