import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../services/api';
import { createClientKey, type DocumentDTO, type DocumentType, type TaxMode } from '../../invoice-drafts/types';
import { documentCompletionService } from '../services/documentCompletionService';
import type { CompletionAvailability, CompletionReviewSummary, EditorConfigCapabilities } from '../types';
import { resolveCompletionAvailability } from '../utils/issuanceEligibility';

export interface UseDocumentCompletionOptions {
  docType: DocumentType;
  taxMode: TaxMode;
  capabilities?: EditorConfigCapabilities;
  isDirty: boolean;
  isBusyExternally: boolean;
  /** Saves current editor changes and returns the authoritative persisted DocumentDTO (or null if save failed). */
  saveAndReturnDoc: () => Promise<DocumentDTO | null>;
  /** Returns the currently persisted DocumentDTO if unchanged and already saved. */
  getPersistedDoc: () => DocumentDTO | null;
  /** Current customer name for pre-save validation hints. */
  customerName: string;
  /** Current valid line count for pre-save validation hints. */
  lineCount: number;
  /** Optional extra challan/type validation message. */
  validateBeforeOpen?: () => string | null;
  /** Called strictly after authoritative issuance returns status === 'issued'. */
  onIssued: (doc: DocumentDTO) => void;
  /** Called if server reports issuance_pending or durable intent may have been accepted. */
  onPending?: (docId: string, message: string) => void;
}

function buildReviewSummary(doc: DocumentDTO): CompletionReviewSummary {
  const td = (doc.typeDetails || {}) as Record<string, unknown>;
  const purposeLabels: Record<string, string> = {
    job_work: 'Job Work',
    goods_transfer: 'Goods Transfer',
    return: 'Return',
    other: 'Other',
  };
  const rawPurpose = typeof td.movementPurpose === 'string' ? td.movementPurpose : '';
  const custom = typeof td.movementPurposeCustom === 'string' ? td.movementPurposeCustom.trim() : '';

  return {
    documentId: doc.id,
    revision: doc.revision,
    type: doc.type,
    taxMode: doc.taxContext.taxMode,
    customerName: doc.customerSnapshot.name || '',
    lineCount: doc.lines.length,
    grandTotalPaise: doc.type === 'challan' ? null : doc.totals.grandTotalPaise,
    challanValuation:
      doc.type === 'challan'
        ? {
            valuationStatus:
              td.valuationStatus === 'complete' || td.valuationStatus === 'partial'
                ? td.valuationStatus
                : 'none',
            valuedLineCount: typeof td.valuedLineCount === 'number' ? td.valuedLineCount : 0,
            unvaluedLineCount: typeof td.unvaluedLineCount === 'number' ? td.unvaluedLineCount : 0,
            totalDeclaredValuePaise:
              typeof td.totalDeclaredValuePaise === 'number' ? td.totalDeclaredValuePaise : null,
          }
        : null,
    movementPurposeLabel:
      doc.type === 'challan'
        ? rawPurpose === 'other' && custom
          ? custom
          : purposeLabels[rawPurpose] || ''
        : undefined,
  };
}

export function useDocumentCompletion(opts: UseDocumentCompletionOptions) {
  const {
    docType,
    taxMode,
    capabilities,
    isDirty,
    isBusyExternally,
    saveAndReturnDoc,
    getPersistedDoc,
    customerName,
    lineCount,
    validateBeforeOpen,
    onIssued,
    onPending,
  } = opts;

  const availability: CompletionAvailability = resolveCompletionAvailability(
    capabilities,
    docType,
    taxMode
  );

  const [isOpen, setIsOpen] = useState(false);
  const [needsSaveConsent, setNeedsSaveConsent] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [intentAccepted, setIntentAccepted] = useState(false);
  const [review, setReview] = useState<CompletionReviewSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<{ docId: string; revision: number; key: string } | null>(null);

  // If editor becomes dirty after review opened, invalidate previous confirmation!
  useEffect(() => {
    if (isOpen && isDirty && review && !isCompleting && !intentAccepted) {
      setReview(null);
      setNeedsSaveConsent(true);
      setError('You edited this document. Save the latest changes before confirming completion.');
    }
  }, [intentAccepted, isCompleting, isDirty, isOpen, review]);

  const close = useCallback(() => {
    if (isCompleting || isPreparing) return;
    setIsOpen(false);
    setError(null);
    if (!intentAccepted) {
      setReview(null);
      setNeedsSaveConsent(false);
    }
  }, [intentAccepted, isCompleting, isPreparing]);

  const openCompletion = useCallback(() => {
    if (!availability.enabled || isBusyExternally || isCompleting || isPreparing) return;
    setError(null);

    if (!customerName.trim()) {
      setError('Complete the required customer / recipient name before finishing this document.');
      setIsOpen(true);
      setReview(null);
      setNeedsSaveConsent(false);
      return;
    }
    if (lineCount === 0) {
      setError('Add at least one valid line item before completing this document.');
      setIsOpen(true);
      setReview(null);
      setNeedsSaveConsent(false);
      return;
    }
    const extraErr = validateBeforeOpen?.();
    if (extraErr) {
      setError(extraErr);
      setIsOpen(true);
      setReview(null);
      setNeedsSaveConsent(false);
      return;
    }

    const existing = getPersistedDoc();
    if (isDirty || !existing) {
      setReview(null);
      setNeedsSaveConsent(true);
      setIsOpen(true);
      return;
    }

    setNeedsSaveConsent(false);
    setReview(buildReviewSummary(existing));
    setIsOpen(true);
  }, [
    availability.enabled,
    customerName,
    getPersistedDoc,
    isBusyExternally,
    isCompleting,
    isDirty,
    isPreparing,
    lineCount,
    validateBeforeOpen,
  ]);

  const saveAndReview = useCallback(async () => {
    if (submittingRef.current || isPreparing || isCompleting) return;
    submittingRef.current = true;
    setIsPreparing(true);
    setError(null);
    try {
      const saved = await saveAndReturnDoc();
      if (!saved) {
        setError('Could not save draft. Fix the validation errors before completing.');
        return;
      }
      setNeedsSaveConsent(false);
      setReview(buildReviewSummary(saved));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save draft.');
    } finally {
      submittingRef.current = false;
      setIsPreparing(false);
    }
  }, [isCompleting, isPreparing, saveAndReturnDoc]);

  const confirmComplete = useCallback(async () => {
    if (!review || submittingRef.current || isCompleting || !availability.enabled) return;
    submittingRef.current = true;
    setIsCompleting(true);
    setError(null);

    if (
      !idempotencyKeyRef.current ||
      idempotencyKeyRef.current.docId !== review.documentId ||
      idempotencyKeyRef.current.revision !== review.revision
    ) {
      idempotencyKeyRef.current = {
        docId: review.documentId,
        revision: review.revision,
        key: createClientKey(),
      };
    }

    try {
      const res = await documentCompletionService.complete(
        review.documentId,
        review.revision,
        idempotencyKeyRef.current.key,
        review.type
      );

      if (res.status === 'issued') {
        idempotencyKeyRef.current = null;
        setIntentAccepted(false);
        setIsOpen(false);
        onIssued(res.document);
        return;
      }

      setIntentAccepted(true);
      const msg =
        'Issuance is pending confirmation. Do not create a duplicate document — retry to resolve status.';
      setError(msg);
      onPending?.(res.document.id, msg);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 0 || err.status >= 500 || err.code === 'ISSUANCE_PENDING_RETRY') {
          setIntentAccepted(true);
          setError(
            `${err.message} Do not create another document — click "Confirm & Complete" again to safely check/resume this exact operation.`
          );
        } else {
          setError(err.message);
        }
      } else {
        setIntentAccepted(true);
        setError(
          'Network interruption occurred while confirming completion. Retry here to check status — do not create a duplicate document.'
        );
      }
    } finally {
      submittingRef.current = false;
      setIsCompleting(false);
    }
  }, [availability.enabled, isCompleting, onIssued, onPending, review]);

  return {
    availability,
    isOpen,
    needsSaveConsent,
    isPreparing,
    isCompleting,
    intentAccepted,
    review,
    error,
    openCompletion,
    close,
    saveAndReview,
    confirmComplete,
  };
}
