import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { invoiceDraftService } from '../services/invoiceDraftService';
import { formatPaiseINR, type DocumentDTO } from '../types';
import { InvoiceIssueConfirmation } from '../components/InvoiceIssueConfirmation';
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

export const InvoicePreviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { businessContext } = useOutletContext<BusinessOutletContext>();

  const revParam = searchParams.get('rev');
  const expectedRevision =
    revParam !== null && /^\d+$/.test(revParam) ? Number(revParam) : undefined;

  const [doc, setDoc] = useState<DocumentDTO | null>(null);
  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfFilename, setPdfFilename] = useState<string | null>(null);
  const [pdfRevision, setPdfRevision] = useState<number | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [templateAssigned, setTemplateAssigned] = useState(true);
  const [isLoadingDoc, setIsLoadingDoc] = useState(true);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
      }
    };
  }, []);

  const loadPreview = useCallback(
    async (revToUse: number, signal?: AbortSignal) => {
      if (!id) return;
      setIsLoadingPdf(true);
      setPdfError(null);
      try {
        const res = await invoiceDraftService.fetchDraftPreviewPdf(id, revToUse, signal, 'invoice');
        if (signal?.aborted) return;
        if (urlRef.current) {
          URL.revokeObjectURL(urlRef.current);
        }
        const nextUrl = URL.createObjectURL(res.blob);
        urlRef.current = nextUrl;
        setPdfUrl(nextUrl);
        setPdfBlob(res.blob);
        setPdfBytes(res.bytes);
        setPdfFilename(res.filename);
        setPdfRevision(res.revision ?? revToUse);
      } catch (err) {
        if (signal?.aborted) return;
        setPdfError(err instanceof Error ? err.message : 'Failed to render draft PDF preview.');
      } finally {
        if (!signal?.aborted) {
          setIsLoadingPdf(false);
        }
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
        const [docRes, cfgRes] = await Promise.all([
          invoiceDraftService.getById(id, signal, 'invoice'),
          invoiceDraftService.getConfig(signal, 'invoice'),
        ]);
        if (signal?.aborted) return;
        setDoc(docRes.document);
        setTemplateAssigned(cfgRes.capabilities.invoiceTemplateAssigned);

        const targetRev = expectedRevision ?? docRes.document.revision;
        await loadPreview(targetRev, signal);
      } catch (err) {
        if (signal?.aborted) return;
        setDocError(err instanceof Error ? err.message : 'Failed to load invoice draft.');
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

  if (!id) return <ErrorState message="Invalid invoice draft link." />;
  if (isLoadingDoc && !doc) return <LoadingState message="Loading invoice draft preview..." />;
  if (docError && !doc) {
    return (
      <div className="space-y-4">
        <ErrorState message={docError} onRetry={() => void loadAll()} />
        <Link to="/invoices" className="text-sm text-[var(--bm-primary)] hover:underline">
          ← Back to Invoices
        </Link>
      </div>
    );
  }
  if (!doc || !actionTarget) return null;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Draft Preview — ${doc.customerSnapshot.name || 'Unspecified Customer'}`}
        subtitle={`DRAFT (Not Assigned) • Revision ${doc.revision} • ${formatPaiseINR(doc.totals.grandTotalPaise)}`}
        actions={
          <>
            <StatusBadge label="DRAFT — NOT ISSUED" tone="info" />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate(`/invoices/${doc.id}/edit`)}
            >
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

      <div className="rounded-lg bg-[var(--bm-primary-soft)] text-[var(--bm-primary-soft-text)] px-4 py-2.5 text-xs font-medium">
        DRAFT — NOT ISSUED. Generated on demand from your assigned template. Zero PDF files are
        stored on disk and zero invoice numbers have been reserved.
      </div>

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        {pdfError ? (
          <div className="p-5 space-y-3">
            <ErrorState
              message={pdfError}
              onRetry={() => void loadPreview(doc.revision)}
            />
            <p className="text-xs text-[var(--bm-text-muted)]">
              Your saved draft is completely intact. You can return to editing or ask your
              administrator to verify your assigned invoice template.
            </p>
          </div>
        ) : isLoadingPdf ? (
          <LoadingState message="Rendering draft A4 PDF with your assigned template..." />
        ) : pdfBytes ? (
          <Suspense fallback={<LoadingState message="Loading PDF viewer..." />}>
            <PdfCanvasViewer
              pdfData={pdfBytes}
              fallbackUrl={pdfUrl}
              title="Invoice Draft PDF Preview"
              onRetry={() => void loadPreview(doc.revision)}
            />
          </Suspense>
        ) : null}
      </div>

      <InvoiceIssueConfirmation
        realIssuanceEnabled={false}
        templateAssigned={templateAssigned}
      />

      <div className="pt-2 border-t border-[var(--bm-border)]">
        <Link to="/invoices" className="text-sm font-medium text-[var(--bm-primary)] hover:underline">
          ← Back to Saved Drafts
        </Link>
      </div>
    </div>
  );
};
