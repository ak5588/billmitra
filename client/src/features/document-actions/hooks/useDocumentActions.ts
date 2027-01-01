import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActionFeedbackState,
  DocumentActionTarget,
  PreparedPdfArtifact,
  ShareChannel,
} from '../types';
import {
  buildActionCacheKey,
  deriveFallbackFilename,
  fetchDocumentPdf,
} from '../services/documentPdfService';
import { downloadPdfBlob } from '../services/documentDownloadService';
import { printPdfBlob } from '../services/documentPrintService';
import { sanitizeServerFilename } from '../utils/documentFilename';

export interface InitialPdfArtifactInput {
  cacheKey: string;
  blob: Blob;
  bytes: ArrayBuffer;
  filename?: string | null;
}

export interface UseDocumentActionsOptions {
  target: DocumentActionTarget | null;
  initialArtifact?: InitialPdfArtifactInput | null;
}

export function resolveActionEligibility(target: DocumentActionTarget | null) {
  if (!target || target.status === 'issuance_pending') {
    return { canPrint: false, canDownload: false, canShare: false };
  }
  const baseEligible = target.status === 'issued' || target.status === 'draft';
  return {
    canPrint: target.canPrint ?? baseEligible,
    canDownload: target.canDownload ?? baseEligible,
    canShare: target.canShare ?? baseEligible,
  };
}

export function useDocumentActions({ target, initialArtifact }: UseDocumentActionsOptions) {
  const [isBusy, setIsBusy] = useState(false);
  const [activeOp, setActiveOp] = useState<'print' | 'download' | 'prepare' | null>(null);
  const [feedback, setFeedback] = useState<ActionFeedbackState>({ kind: 'idle', message: '' });
  const [preparedArtifact, setPreparedArtifact] = useState<PreparedPdfArtifact | null>(null);
  const [shareDialogChannel, setShareDialogChannel] = useState<ShareChannel | null>(null);

  const busyRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const cachedRef = useRef<PreparedPdfArtifact | null>(null);

  const currentCacheKey = target ? buildActionCacheKey(target) : null;

  const revokeCached = useCallback(() => {
    if (cachedRef.current) {
      URL.revokeObjectURL(cachedRef.current.objectUrl);
      cachedRef.current = null;
      setPreparedArtifact(null);
    }
  }, []);

  // Abort in-flight work and release object URLs when target key changes or unmounts.
  useEffect(() => {
    if (cachedRef.current && cachedRef.current.cacheKey !== currentCacheKey) {
      revokeCached();
      setFeedback({ kind: 'idle', message: '' });
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [currentCacheKey, revokeCached]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (cachedRef.current) {
        URL.revokeObjectURL(cachedRef.current.objectUrl);
        cachedRef.current = null;
      }
    };
  }, []);

  // Seed cache from an already-rendered preview page to avoid duplicate server PDF generation.
  // Compare blob reference as well as cacheKey so "Refresh Preview" replaces stale bytes
  // even when the document revision has not changed.
  useEffect(() => {
    if (!target || !initialArtifact || initialArtifact.cacheKey !== currentCacheKey) return;
    if (
      cachedRef.current &&
      cachedRef.current.cacheKey === initialArtifact.cacheKey &&
      cachedRef.current.blob === initialArtifact.blob
    ) {
      return;
    }
    revokeCached();
    const fallbackName = deriveFallbackFilename(target);
    const filename = sanitizeServerFilename(initialArtifact.filename, fallbackName);
    const artifact: PreparedPdfArtifact = {
      cacheKey: initialArtifact.cacheKey,
      blob: initialArtifact.blob,
      bytes: initialArtifact.bytes,
      filename,
      objectUrl: URL.createObjectURL(initialArtifact.blob),
    };
    cachedRef.current = artifact;
    setPreparedArtifact(artifact);
  }, [currentCacheKey, initialArtifact, revokeCached, target]);

  const clearFeedback = useCallback(() => {
    setFeedback({ kind: 'idle', message: '' });
  }, []);

  const ensurePdf = useCallback(
    async (explicitTarget?: DocumentActionTarget): Promise<PreparedPdfArtifact> => {
      const effective = explicitTarget || target;
      if (!effective) {
        throw new Error('No document selected.');
      }
      const key = buildActionCacheKey(effective);
      if (cachedRef.current && cachedRef.current.cacheKey === key) {
        return cachedRef.current;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const fetched = await fetchDocumentPdf(effective, controller.signal);
      if (controller.signal.aborted) {
        throw new Error('Cancelled');
      }

      revokeCached();
      const artifact: PreparedPdfArtifact = {
        cacheKey: key,
        blob: fetched.blob,
        bytes: fetched.bytes,
        filename: fetched.filename,
        objectUrl: URL.createObjectURL(fetched.blob),
      };
      cachedRef.current = artifact;
      setPreparedArtifact(artifact);
      return artifact;
    },
    [revokeCached, target]
  );

  const handlePrint = useCallback(async () => {
    if (!target || busyRef.current) return;
    const elig = resolveActionEligibility(target);
    if (!elig.canPrint) return;

    busyRef.current = true;
    setIsBusy(true);
    setActiveOp('print');
    setFeedback({ kind: 'preparing', message: 'Preparing A4 PDF for printing...' });
    try {
      const artifact = await ensurePdf(target);
      const outcome = await printPdfBlob(artifact.objectUrl);
      setFeedback({
        kind:
          outcome.outcome === 'opened'
            ? 'info'
            : outcome.outcome === 'fallback_required'
              ? 'warning'
              : 'error',
        message: outcome.message,
        fallbackPdfUrl: outcome.outcome === 'opened' ? null : artifact.objectUrl,
      });
    } catch (err) {
      if (err instanceof Error && (err.name === 'AbortError' || err.message === 'Cancelled')) {
        return;
      }
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to prepare PDF for printing.',
      });
    } finally {
      busyRef.current = false;
      setIsBusy(false);
      setActiveOp(null);
    }
  }, [ensurePdf, target]);

  const handleDownload = useCallback(async () => {
    if (!target || busyRef.current) return;
    const elig = resolveActionEligibility(target);
    if (!elig.canDownload) return;

    busyRef.current = true;
    setIsBusy(true);
    setActiveOp('download');
    setFeedback({ kind: 'preparing', message: 'Generating PDF download...' });
    try {
      const artifact = await ensurePdf(target);
      downloadPdfBlob(artifact.blob, artifact.filename);
      setFeedback({
        kind: 'success',
        message: `PDF download started (${artifact.filename}). Check your browser downloads folder.`,
      });
    } catch (err) {
      if (err instanceof Error && (err.name === 'AbortError' || err.message === 'Cancelled')) {
        return;
      }
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to download PDF.',
      });
    } finally {
      busyRef.current = false;
      setIsBusy(false);
      setActiveOp(null);
    }
  }, [ensurePdf, target]);

  const prepareForShare = useCallback(async (): Promise<PreparedPdfArtifact | null> => {
    if (!target || busyRef.current) return cachedRef.current;
    const elig = resolveActionEligibility(target);
    if (!elig.canShare) return null;

    busyRef.current = true;
    setIsBusy(true);
    setActiveOp('prepare');
    try {
      const artifact = await ensurePdf(target);
      return artifact;
    } catch (err) {
      if (err instanceof Error && (err.name === 'AbortError' || err.message === 'Cancelled')) {
        return null;
      }
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to prepare PDF for sharing.',
      });
      return null;
    } finally {
      busyRef.current = false;
      setIsBusy(false);
      setActiveOp(null);
    }
  }, [ensurePdf, target]);

  const openShareDialog = useCallback(
    (channel: ShareChannel) => {
      if (!target) return;
      const elig = resolveActionEligibility(target);
      if (!elig.canShare) return;
      setShareDialogChannel(channel);
    },
    [target]
  );

  const closeShareDialog = useCallback(() => {
    setShareDialogChannel(null);
  }, []);

  const currentArtifact =
    preparedArtifact && preparedArtifact.cacheKey === currentCacheKey ? preparedArtifact : null;

  return {
    eligibility: resolveActionEligibility(target),
    isBusy,
    activeOp,
    feedback,
    clearFeedback,
    setFeedback,
    preparedArtifact: currentArtifact,
    shareDialogChannel,
    openShareDialog,
    closeShareDialog,
    handlePrint,
    handleDownload,
    prepareForShare,
  };
}
