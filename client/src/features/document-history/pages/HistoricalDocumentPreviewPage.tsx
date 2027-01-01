import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { invoiceDraftService } from '../../invoice-drafts/services/invoiceDraftService';
import type { DocumentDTO, DocumentType } from '../../invoice-drafts/types';
import { Button } from '../../../components/ui/Button';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';
import type { BusinessOutletContext } from '../../../layouts/BusinessLayout';
import {
  DocumentActionBar,
  buildActionCacheKey,
  useDocumentActions,
  type DocumentActionTarget,
  type InitialPdfArtifactInput,
} from '../../document-actions';
import { documentHistoryService } from '../services/documentHistoryService';
import type { DocumentActionsPolicy } from '../types';
import { DocumentLifecycleBadge, DocumentTypeBadge } from '../components/DocumentBadges';

const PdfCanvasViewer = lazy(() => import('../../../components/pdf/PdfCanvasViewer'));

export const HistoricalDocumentPreviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { businessContext } = useOutletContext<BusinessOutletContext>();

  const rawType = searchParams.get('type');
  const expectedType: DocumentType | undefined =
    rawType === 'invoice' || rawType === 'quotation' || rawType === 'challan' ? rawType : undefined;
  const fromHistorySearch = (location.state as { fromHistorySearch?: string } | null)?.fromHistorySearch;
  const backUrl = fromHistorySearch ? `/documents/history?${fromHistorySearch}` : '/documents/history';

  const [doc, setDoc] = useState<DocumentDTO | null>(null);
  const [actionsPolicy, setActionsPolicy] = useState<DocumentActionsPolicy | null>(null);
  const [templateVersion, setTemplateVersion] = useState<string | null>(null);
  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfFilename, setPdfFilename] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState(true);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  const loadPdf = useCallback(async (target: DocumentDTO, signal?: AbortSignal) => {
    if (target.status === 'issuance_pending') {
      setPdfError('Issuance-pending documents cannot be rendered as a draft or historical PDF.');
      return;
    }
    setIsLoadingPdf(true);
    setPdfError(null);
    try {
      const res =
        target.status === 'issued'
          ? await documentHistoryService.fetchHistoricalPdf(target.id, signal, target.type)
          : await invoiceDraftService.fetchDraftPreviewPdf(
              target.id,
              target.revision,
              signal,
              target.type
            );
      if (signal?.aborted) return;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const nextUrl = URL.createObjectURL(res.blob);
      urlRef.current = nextUrl;
      setPdfUrl(nextUrl);
      setPdfBlob(res.blob);
      setPdfBytes(res.bytes);
      setPdfFilename(res.filename);
      if ('templateVersion' in res) {
        setTemplateVersion(res.templateVersion);
      }
    } catch (err) {
      if (signal?.aborted) return;
      setPdfError(err instanceof Error ? err.message : 'Failed to render document PDF.');
    } finally {
      if (!signal?.aborted) setIsLoadingPdf(false);
    }
  }, []);

  const loadAll = useCallback(async (signal?: AbortSignal) => {
    if (!id) return;
    setIsLoadingDoc(true);
    setDocError(null);
    try {
      const res = await documentHistoryService.getDetails(id, signal, expectedType);
      if (signal?.aborted) return;
      setDoc(res.document);
      setActionsPolicy(res.actions);
      await loadPdf(res.document, signal);
    } catch (err) {
      if (signal?.aborted) return;
      setDocError(err instanceof Error ? err.message : 'Failed to load document preview.');
    } finally {
      if (!signal?.aborted) setIsLoadingDoc(false);
    }
  }, [expectedType, id, loadPdf]);

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal);
    return () => controller.abort();
  }, [loadAll]);

  const actionTarget = useMemo<DocumentActionTarget | null>(() => {
    if (!doc) return null;
    const baseAllowed = doc.status === 'issued' || doc.status === 'draft';
    return {
      id: doc.id,
      type: doc.type,
      status: doc.status,
      revision: doc.revision,
      documentNumber: doc.documentNumber,
      documentDate: doc.documentDate,
      updatedAt: doc.updatedAt,
      customerName: doc.customerSnapshot.name,
      customerPhone: doc.customerSnapshot.phone,
      customerEmail: doc.customerSnapshot.email,
      businessName: businessContext.companyName,
      sandboxMode: Boolean(businessContext.sandboxMode),
      canPrint: actionsPolicy?.print ?? baseAllowed,
      canDownload: actionsPolicy?.download ?? baseAllowed,
      canShare: actionsPolicy?.share ?? baseAllowed,
    };
  }, [actionsPolicy, businessContext.companyName, doc]);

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

  if (!id) return <ErrorState message="Invalid preview link." />;
  if (isLoadingDoc && !doc) return <LoadingState message="Loading document preview..." />;
  if (docError || !doc || !actionTarget) return <ErrorState message={docError || 'Document not found.'} onRetry={() => void loadAll()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={
          doc.status === 'issued' && doc.documentNumber
            ? `Historical PDF — ${doc.documentNumber}`
            : `Draft Preview — ${doc.customerSnapshot.name || 'Unspecified Party'}`
        }
        subtitle={
          doc.status === 'issued'
            ? `Rendered on demand from captured snapshot${templateVersion ? ` • ${templateVersion}` : ''} (not persisted)`
            : `DRAFT — NOT ISSUED • Revision ${doc.revision}`
        }
        actions={
          <>
            <DocumentTypeBadge type={doc.type} />
            <DocumentLifecycleBadge status={doc.status} />
            <Button variant="outline" size="sm" isLoading={isLoadingPdf} onClick={() => void loadPdf(doc)}>
              Refresh PDF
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
            <ErrorState message={pdfError} onRetry={doc.status !== 'issuance_pending' ? () => void loadPdf(doc) : undefined} />
          </div>
        ) : isLoadingPdf ? (
          <LoadingState message="Rendering A4 PDF on demand..." />
        ) : pdfBytes ? (
          <Suspense fallback={<LoadingState message="Loading PDF viewer..." />}>
            <PdfCanvasViewer
              pdfData={pdfBytes}
              fallbackUrl={pdfUrl}
              title={doc.status === 'issued' ? 'Historical Document PDF' : 'Draft Document PDF Preview'}
              onRetry={() => void loadPdf(doc)}
            />
          </Suspense>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-4 text-sm font-medium">
        <Link
          to={`/documents/history/${doc.id}?type=${doc.type}`}
          state={fromHistorySearch ? { fromHistorySearch } : undefined}
          className="text-[var(--bm-primary)] hover:underline"
        >
          ← Back to Details
        </Link>
        <Link to={backUrl} className="text-[var(--bm-text-secondary)] hover:underline">
          Back to Document History
        </Link>
      </div>
    </div>
  );
};
