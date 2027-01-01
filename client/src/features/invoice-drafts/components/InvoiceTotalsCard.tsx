import React from 'react';
import { formatPaiseINR, type DocumentTotalsDTO, type TaxMode } from '../types';

interface InvoiceTotalsCardProps {
  totals: DocumentTotalsDTO | null;
  taxMode: TaxMode;
  isCalculating: boolean;
  isStale: boolean;
  calcError: string | null;
}

export const InvoiceTotalsCard: React.FC<InvoiceTotalsCardProps> = ({
  totals,
  taxMode,
  isCalculating,
  isStale,
  calcError,
}) => {
  const isGst = taxMode === 'gst';

  return (
    <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--bm-text)]">Financial Summary</h2>
        {isCalculating ? (
          <span className="text-[11px] font-medium text-[var(--bm-primary)]">Calculating...</span>
        ) : calcError ? (
          <span className="text-[11px] font-medium text-[var(--bm-danger-text)]">Outdated</span>
        ) : isStale ? (
          <span className="text-[11px] font-medium text-[var(--bm-warning-text)]">Updating...</span>
        ) : totals ? (
          <span className="text-[11px] font-medium text-[var(--bm-success-text)]">Server verified</span>
        ) : null}
      </div>

      {calcError && (
        <div
          role="alert"
          className="rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] px-3 py-2 text-xs"
        >
          {calcError}
        </div>
      )}

      {!totals ? (
        <p className="text-xs text-[var(--bm-text-muted)] py-3">
          Add invoice lines to compute server-authoritative totals.
        </p>
      ) : (
        <dl
          className={`space-y-2 text-sm ${
            isStale || isCalculating || calcError ? 'opacity-60' : ''
          }`}
        >
          <div className="flex justify-between gap-3 text-[var(--bm-text-secondary)]">
            <dt>Gross Amount</dt>
            <dd className="font-mono">{formatPaiseINR(totals.grossAmountPaise)}</dd>
          </div>
          {totals.discountAmountPaise > 0 && (
            <div className="flex justify-between gap-3 text-[var(--bm-text-secondary)]">
              <dt>Total Discount</dt>
              <dd className="font-mono">&minus; {formatPaiseINR(totals.discountAmountPaise)}</dd>
            </div>
          )}
          {isGst ? (
            <>
              <div className="flex justify-between gap-3 text-[var(--bm-text-secondary)]">
                <dt>Taxable Value</dt>
                <dd className="font-mono">{formatPaiseINR(totals.taxableAmountPaise)}</dd>
              </div>
              {totals.cgstPaise > 0 && (
                <div className="flex justify-between gap-3 text-[var(--bm-text-secondary)]">
                  <dt>CGST</dt>
                  <dd className="font-mono">{formatPaiseINR(totals.cgstPaise)}</dd>
                </div>
              )}
              {totals.sgstPaise > 0 && (
                <div className="flex justify-between gap-3 text-[var(--bm-text-secondary)]">
                  <dt>SGST</dt>
                  <dd className="font-mono">{formatPaiseINR(totals.sgstPaise)}</dd>
                </div>
              )}
              {totals.utgstPaise > 0 && (
                <div className="flex justify-between gap-3 text-[var(--bm-text-secondary)]">
                  <dt>UTGST</dt>
                  <dd className="font-mono">{formatPaiseINR(totals.utgstPaise)}</dd>
                </div>
              )}
              {totals.igstPaise > 0 && (
                <div className="flex justify-between gap-3 text-[var(--bm-text-secondary)]">
                  <dt>IGST</dt>
                  <dd className="font-mono">{formatPaiseINR(totals.igstPaise)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3 font-medium text-[var(--bm-text)] pt-1 border-t border-[var(--bm-border)]">
                <dt>Total GST</dt>
                <dd className="font-mono">{formatPaiseINR(totals.totalTaxPaise)}</dd>
              </div>
            </>
          ) : (
            <div className="flex justify-between gap-3 text-[var(--bm-text-secondary)]">
              <dt>Subtotal (Non-GST)</dt>
              <dd className="font-mono">{formatPaiseINR(totals.nonTaxableAmountPaise)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3 text-base font-bold text-[var(--bm-text)] pt-2 border-t border-[var(--bm-border-strong)]">
            <dt>Grand Total</dt>
            <dd className="font-mono">{formatPaiseINR(totals.grandTotalPaise)}</dd>
          </div>
          {totals.hasMixedPriceBasis && (
            <p className="text-[11px] text-[var(--bm-warning-text)] pt-1">
              Note: This draft mixes GST-inclusive and GST-exclusive line rates.
            </p>
          )}
        </dl>
      )}
    </div>
  );
};
