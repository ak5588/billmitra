import React, { useEffect, useRef } from 'react';
import { Button } from '../../../components/ui/Button';
import { CloseIcon } from '../../../components/ui/Icons';
import { formatPaiseINR, type DocumentType } from '../../invoice-drafts/types';
import type { CompletionReviewSummary } from '../types';
import { getCompletionLabels } from '../utils/issuanceEligibility';

interface DocumentCompletionDialogProps {
  open: boolean;
  docType: DocumentType;
  sandboxMode: boolean;
  needsSaveConsent: boolean;
  isPreparing: boolean;
  isCompleting: boolean;
  intentAccepted: boolean;
  review: CompletionReviewSummary | null;
  error: string | null;
  onSaveAndReview: () => void;
  onConfirmComplete: () => void;
  onClose: () => void;
}

export const DocumentCompletionDialog: React.FC<DocumentCompletionDialogProps> = ({
  open,
  docType,
  sandboxMode,
  needsSaveConsent,
  isPreparing,
  isCompleting,
  intentAccepted,
  review,
  error,
  onSaveAndReview,
  onConfirmComplete,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const labels = getCompletionLabels(docType);

  useEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => {
      // Focus Cancel first so a held key cannot accidentally confirm completion.
      const cancelBtn = dialogRef.current?.querySelector<HTMLElement>('[data-completion-cancel]');
      cancelBtn?.focus();
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPreparing && !isCompleting) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKeyDown, true);
      prevFocusRef.current?.focus();
    };
  }, [isCompleting, isPreparing, onClose, open]);

  if (!open) return null;

  const isBusy = isPreparing || isCompleting;

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-50 flex items-center justify-center p-3 sm:p-4"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bm-completion-title"
        className="bg-[var(--bm-surface-elevated)] border border-[var(--bm-border)] rounded-xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 text-[var(--bm-text)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="bm-completion-title" className="text-lg font-semibold">
              {labels.dialogTitle}
            </h2>
            <p className="text-xs text-[var(--bm-text-muted)] mt-0.5">
              Official sequential number is allocated only after confirmation.
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Close completion dialog"
            className="p-1.5 rounded-lg text-[var(--bm-text-secondary)] hover:bg-[var(--bm-surface-muted)] cursor-pointer disabled:opacity-50"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        {sandboxMode && (
          <div className="rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] px-3 py-2 text-xs font-semibold">
            TEST MODE — This creates a test document only. Not for real business use.
          </div>
        )}

        {intentAccepted && (
          <div className="rounded-lg bg-[var(--bm-warning-soft)] text-[var(--bm-warning-text)] px-3 py-2 text-xs">
            An issuance intent may already be accepted. Closing this dialog does{' '}
            <strong>not</strong> cancel an accepted operation.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] px-3 py-2.5 text-xs"
          >
            {error}
          </div>
        )}

        {needsSaveConsent && !review && (
          <div className="space-y-2 text-sm text-[var(--bm-text-secondary)]">
            <p>
              This {labels.noun} has unsaved changes. Save your latest draft first so you can
              review the exact server-calculated values before confirming completion.
            </p>
          </div>
        )}

        {review && (
          <div className="space-y-3">
            <dl className="grid grid-cols-2 gap-y-2 gap-x-3 rounded-lg bg-[var(--bm-surface-muted)] p-3.5 text-xs">
              <dt className="text-[var(--bm-text-muted)]">Document Type</dt>
              <dd className="font-semibold capitalize text-[var(--bm-text)]">{review.type}</dd>

              <dt className="text-[var(--bm-text-muted)]">
                {review.type === 'challan' ? 'Recipient' : 'Customer'}
              </dt>
              <dd className="font-medium text-[var(--bm-text)] truncate">
                {review.customerName || '—'}
              </dd>

              {review.type !== 'challan' && (
                <>
                  <dt className="text-[var(--bm-text-muted)]">Tax Mode</dt>
                  <dd className="font-medium uppercase text-[var(--bm-text)]">
                    {review.taxMode.replace('_', '-')}
                  </dd>
                </>
              )}

              {review.type === 'challan' && review.movementPurposeLabel && (
                <>
                  <dt className="text-[var(--bm-text-muted)]">Purpose</dt>
                  <dd className="font-medium text-[var(--bm-text)]">
                    {review.movementPurposeLabel}
                  </dd>
                </>
              )}

              <dt className="text-[var(--bm-text-muted)]">Valid Lines</dt>
              <dd className="font-mono text-[var(--bm-text)]">{review.lineCount}</dd>

              <dt className="text-[var(--bm-text-muted)]">Draft Revision</dt>
              <dd className="font-mono text-[var(--bm-text)]">r{review.revision}</dd>

              {review.type !== 'challan' && review.grandTotalPaise !== null && (
                <>
                  <dt className="text-[var(--bm-text-muted)] self-center">
                    {review.type === 'quotation' ? 'Estimated Total' : 'Final Total'}
                  </dt>
                  <dd className="font-mono text-base font-bold text-[var(--bm-text)]">
                    {formatPaiseINR(review.grandTotalPaise)}
                  </dd>
                </>
              )}

              {review.type === 'challan' && review.challanValuation && (
                <>
                  <dt className="text-[var(--bm-text-muted)]">Declared Valuation</dt>
                  <dd className="font-mono font-semibold text-[var(--bm-text)]">
                    {review.challanValuation.valuationStatus === 'none' ||
                    review.challanValuation.totalDeclaredValuePaise === null
                      ? 'Quantity only'
                      : review.challanValuation.valuationStatus === 'partial'
                        ? `${formatPaiseINR(review.challanValuation.totalDeclaredValuePaise)} (partial)`
                        : formatPaiseINR(review.challanValuation.totalDeclaredValuePaise)}
                  </dd>
                </>
              )}
            </dl>

            <p className="text-xs text-[var(--bm-warning-text)] bg-[var(--bm-warning-soft)] rounded-lg px-3 py-2">
              Once completed, this {labels.noun} receives an official sequential number and becomes{' '}
              <strong>read-only and immutable</strong>. It cannot be edited or deleted.
            </p>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button
            data-completion-cancel="true"
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={onClose}
          >
            {intentAccepted ? 'Close' : 'Cancel'}
          </Button>
          {needsSaveConsent && !review && (
            <Button
              size="sm"
              variant="primary"
              isLoading={isPreparing}
              onClick={onSaveAndReview}
            >
              Save &amp; Review
            </Button>
          )}
          {review && (
            <Button
              size="sm"
              variant="primary"
              isLoading={isCompleting}
              onClick={onConfirmComplete}
            >
              {intentAccepted ? 'Check / Resume Status' : 'Confirm & Complete'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
