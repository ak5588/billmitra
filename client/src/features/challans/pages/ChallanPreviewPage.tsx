import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { invoiceDraftService } from '../../invoice-drafts/services/invoiceDraftService';
import { formatPaiseINR, type DocumentDTO } from '../../invoice-drafts/types';
import { Button } from '../../../components/ui/Button';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import type { BusinessOutletContext } from '../../../layouts/BusinessLayout';
import {
  DocumentActionBar,
  buildActionCacheKey,
  useDocumentActions,
  type DocumentActionTarget,
  type InitialPdfArtifactInput,
} from '../../document-actions';

const PdfCanvasViewer = lazy(() => import('../../../components/pdf/PdfCanvasViewer'));

function describeValuation(doc: DocumentDTO): string {
  const td = (doc.typeDetails || {}) as Record<string, unknown>;
  const status = td.valuationStatus;
  const total = typeof td.totalDeclaredValuePaise === 'number' ? td.totalDeclaredValuePaise : null;
  const valued = typeof td.valuedLineCount === 'number' ? td.valuedLineCount : 0;
  const unvalued = typeof td.unvaluedLineCount === 'number' ? td.unvaluedLineCount : 0;
  if (status === 'complete' && total !== null) {
    return `Declared Value ${formatPaiseINR(total)}`;
  }
  if (status === 'partial' && total !== null) {
    return `Valued Subtotal ${formatPaiseINR(total)} (${valued}/${valued + unvalued} lines)`;
  }
  return 'Quantity only (no declared value)';
}

export const ChallanPreviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { businessContext } = useOutletContext<BusinessOutletContext>();

  const revParam = searchParams.get('rev');
  const expectedRevision = revParam !== null && /^\d+$/.test(revParam) ? Number(revParam) : undefined;

  const [doc, setDoc] = useState<DocumentDTO | null>(null);
  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfFilename, setPdfFilename] = useState<string | null>(null);
  const [pdfRevision, setPdfRevision] = useState<number | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState(true);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  const loadPreview = useCallback(
    async (rev: number, signal?: AbortSignal) => {
      if (!id) return;
      setIsLoadingPdf(true);
      setPdfError(null);
      try {
        const res = await invoiceDraftService.fetchDraftPreviewPdf(id, rev, signal, 'challan');
        if (signal?.aborted) return;
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        const nextUrl = URL.createObjectURL(res.blob);
        urlRef.current = nextUrl;
        setPdfUrl(nextUrl);
        setPdfBlob(res.blob);
        setPdfBytes(res.bytes);
        setPdfFilename(res.filename);
        setPdfRevision(res.revision ?? rev);
      } catch (err) {
        if (signal?.aborted) return;
        setPdfError(
          err instanceof Error ? err.message : 'Failed to render delivery challan draft preview.'
        );
      } finally {
        if (!signal?.aborted) setIsLoadingPdf(false);
      }
    },
    [id]
  );

  const loadAll = useCallback(
    async (signal?: AbortSignal) => {
      if (!id) return;
      setIsLoadingDoc(true);
      setDocError(null);
      try {
        const res = await invoiceDraftService.getById(id, signal, 'challan');
        if (signal?.aborted) return;
        setDoc(res.document);
        await loadPreview(expectedRevision ?? res.document.revision, signal);
      } catch (err) {
        if (signal?.aborted) return;
        setDocError(err instanceof Error ? err.message : 'Failed to load delivery challan draft.');
      } finally {
        if (!signal?.aborted) setIsLoadingDoc(false);
      }
    },
    [expectedRevision, id, loadPreview]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);
    return () => controller.abort();
  }, [loadAll]);

  const actionTarget = useMemo<DocumentActionTarget | null>(() => {
    if (!doc) return null;
    const eligible = doc.status === 'draft' || doc.status === 'issued';
    return {
      id: doc.id,
      type: doc.type,
      status: doc.status,
      revision: pdfRevision ?? doc.revision,
      documentNumber: doc.documentNumber,
      documentDate: doc.documentDate,
      updatedAt: doc.updatedAt,
      customerName: doc.customerSnapshot.name,
      customerPhone: doc.customerSnapshot.phone,
      customerEmail: doc.customerSnapshot.email,
      businessName: businessContext.companyName,
      sandboxMode: Boolean(businessContext.sandboxMode),
      canPrint: eligible,
      canDownload: eligible,
      canShare: eligible,
    };
  }, [businessContext.companyName, doc, pdfRevision]);

  const initialArtifact = useMemo<InitialPdfArtifactInput | null>(() => {
    if (!actionTarget || !pdfBlob || !pdfBytes) return null;
    return {
      cacheKey: buildActionCacheKey(actionTarget),
      blob: pdfBlob,
      bytes: pdfBytes,
      filename: pdfFilename,
    };
  }, [actionTarget, pdfBlob, pdfBytes, pdfFilename]);

  const docActions = useDocumentActions({ target: actionTarget, initialArtifact });

  if (!id) return <ErrorState message="Invalid delivery challan link." />;
  if (isLoadingDoc && !doc) return <LoadingState message="Loading delivery challan draft preview..." />;
  if (docError && !doc) return <ErrorState message={docError} onRetry={() => void loadAll()} />;
  if (!doc || !actionTarget) return null;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Challan Preview — ${doc.customerSnapshot.name || 'Unspecified Recipient'}`}
        subtitle={`DRAFT (Unnumbered) • Revision ${doc.revision} • ${describeValuation(doc)}`}
        actions={
          <>
            <StatusBadge label="DRAFT — NOT ISSUED" tone="info" />
            <Button variant="secondary" size="sm" onClick={() => navigate(`/challans/${doc.id}/edit`)}>
              Back to Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              isLoading={isLoadingPdf}
              onClick={() => void loadPreview(doc.revision)}
            >
              Refresh Preview
            </Button>
          </>
        }
      />

      <DocumentActionBar
        target={actionTarget}
        canPrint={docActions.eligibility.canPrint}
        canDownload={docActions.eligibility.canDownload}
        canShare={docActions.eligibility.canShare}
        isBusy={docActions.isBusy}
        activeOp={docActions.activeOp}
        feedback={docActions.feedback}
        onDismissFeedback={docActions.clearFeedback}
        onPrint={() => void docActions.handlePrint()}
        onDownload={() => void docActions.handleDownload()}
        onOpenShare={docActions.openShareDialog}
        shareDialogChannel={docActions.shareDialogChannel}
        onCloseShare={docActions.closeShareDialog}
        preparedArtifact={docActions.preparedArtifact}
        onPreparePdf={docActions.prepareForShare}
      />

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        {pdfError ? (
          <div className="p-5">
            <ErrorState message={pdfError} onRetry={() => void loadPreview(doc.revision)} />
          </div>
        ) : isLoadingPdf ? (
          <LoadingState message="Rendering delivery challan A4 PDF..." />
        ) : pdfBytes ? (
          <Suspense fallback={<LoadingState message="Loading PDF viewer..." />}>
            <PdfCanvasViewer
              pdfData={pdfBytes}
              fallbackUrl={pdfUrl}
              title="Delivery Challan Draft PDF Preview"
              onRetry={() => void loadPreview(doc.revision)}
            />
          </Suspense>
        ) : null}
      </div>

      <Link
        to="/challans"
        className="text-sm font-medium text-[var(--bm-primary)] hover:underline inline-block"
      >
        ← Back to Delivery Challan Drafts
      </Link>
    </div>
  );
};
