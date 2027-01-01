import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { invoiceDraftService } from '../../invoice-drafts/services/invoiceDraftService';
import { createClientKey } from '../../invoice-drafts/types';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from '../../../components/ui/FeedbackStates';
import { Pagination } from '../../../components/ui/Pagination';
import type { BusinessOutletContext } from '../../../layouts/BusinessLayout';
import {
  DocumentActionFeedback,
  DocumentShareDialog,
  buildActionCacheKey,
  downloadPdfBlob,
  fetchDocumentPdf,
  printPdfBlob,
  type ActionFeedbackState,
  type DocumentActionTarget,
  type PreparedPdfArtifact,
  type ShareChannel,
} from '../../document-actions';
import { documentHistoryService } from '../services/documentHistoryService';
import { useDocumentHistory } from '../hooks/useDocumentHistory';
import { DocumentHistoryFilters } from '../components/DocumentHistoryFilters';
import { DocumentHistoryTable } from '../components/DocumentHistoryTable';
import { DocumentHistoryCard } from '../components/DocumentHistoryCard';
import { getEditorPathForType, type DocumentHistoryItemDTO } from '../types';

export const DocumentHistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const { businessContext } = useOutletContext<BusinessOutletContext>();
  const {
    query,
    searchInput,
    setSearchInput,
    items,
    pagination,
    isLoading,
    error,
    currentSearch,
    updateParams,
    resetFilters,
    reload,
  } = useDocumentHistory();

  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentHistoryItemDTO | null>(null);
  const [pdfFeedback, setPdfFeedback] = useState<ActionFeedbackState>({ kind: 'idle', message: '' });
  const [shareState, setShareState] = useState<{
    channel: ShareChannel;
    target: DocumentActionTarget;
  } | null>(null);
  const [shareArtifact, setShareArtifact] = useState<PreparedPdfArtifact | null>(null);
  const [isPreparingSharePdf, setIsPreparingSharePdf] = useState(false);

  const dupKeysRef = useRef<Map<string, string>>(new Map());
  const artifactRef = useRef<PreparedPdfArtifact | null>(null);
  const feedbackUrlRef = useRef<string | null>(null);

  const releaseArtifact = () => {
    if (artifactRef.current) {
      URL.revokeObjectURL(artifactRef.current.objectUrl);
      artifactRef.current = null;
      setShareArtifact(null);
    }
  };

  useEffect(() => {
    return () => {
      if (artifactRef.current) URL.revokeObjectURL(artifactRef.current.objectUrl);
      if (feedbackUrlRef.current) URL.revokeObjectURL(feedbackUrlRef.current);
    };
  }, []);

  const toTarget = (item: DocumentHistoryItemDTO): DocumentActionTarget => ({
    id: item.id,
    type: item.type,
    status: item.status,
    revision: item.revision,
    documentNumber: item.documentNumber,
    documentDate: item.documentDate,
    updatedAt: item.updatedAt,
    customerName: item.customerName,
    businessName: businessContext.companyName,
    sandboxMode: Boolean(businessContext.sandboxMode),
    canPrint: item.actions.print ?? (item.status === 'issued' || item.status === 'draft'),
    canDownload: item.actions.download ?? (item.status === 'issued' || item.status === 'draft'),
    canShare: item.actions.share ?? (item.status === 'issued' || item.status === 'draft'),
  });

  const handleRowPrint = async (item: DocumentHistoryItemDTO) => {
    if (busyId) return;
    setBusyId(item.id);
    setActionError(null);
    setPdfFeedback({ kind: 'preparing', message: 'Preparing A4 PDF for printing...' });
    try {
      const pdf = await fetchDocumentPdf(toTarget(item));
      if (feedbackUrlRef.current) URL.revokeObjectURL(feedbackUrlRef.current);
      const url = URL.createObjectURL(pdf.blob);
      feedbackUrlRef.current = url;
      const outcome = await printPdfBlob(url);
      setPdfFeedback({
        kind:
          outcome.outcome === 'opened'
            ? 'info'
            : outcome.outcome === 'fallback_required'
              ? 'warning'
              : 'error',
        message: outcome.message,
        fallbackPdfUrl: outcome.outcome === 'opened' ? null : url,
      });
    } catch (err) {
      setPdfFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to prepare PDF for printing.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRowDownload = async (item: DocumentHistoryItemDTO) => {
    if (busyId) return;
    setBusyId(item.id);
    setActionError(null);
    setPdfFeedback({ kind: 'preparing', message: 'Generating PDF download...' });
    try {
      const pdf = await fetchDocumentPdf(toTarget(item));
      downloadPdfBlob(pdf.blob, pdf.filename);
      setPdfFeedback({
        kind: 'success',
        message: `PDF download started (${pdf.filename}). Check your browser downloads folder.`,
      });
    } catch (err) {
      setPdfFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to download PDF.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRowShare = async (item: DocumentHistoryItemDTO, channel: ShareChannel) => {
    releaseArtifact();
    const baseTarget = toTarget(item);
    setShareState({ channel, target: baseTarget });
    // Fetch saved recipient phone/email from details endpoint (history list stays lean).
    try {
      const res = await documentHistoryService.getDetails(item.id, undefined, item.type);
      setShareState((prev) =>
        prev && prev.target.id === item.id
          ? {
              ...prev,
              target: {
                ...prev.target,
                customerPhone: res.document.customerSnapshot.phone,
                customerEmail: res.document.customerSnapshot.email,
              },
            }
          : prev
      );
    } catch {
      // Allow manual entry if recipient lookup fails.
    }
  };

  const handlePrepareSharePdf = async (): Promise<PreparedPdfArtifact | null> => {
    if (!shareState) return null;
    const key = buildActionCacheKey(shareState.target);
    if (artifactRef.current && artifactRef.current.cacheKey === key) {
      return artifactRef.current;
    }
    setIsPreparingSharePdf(true);
    try {
      const pdf = await fetchDocumentPdf(shareState.target);
      releaseArtifact();
      const artifact: PreparedPdfArtifact = {
        cacheKey: key,
        blob: pdf.blob,
        bytes: pdf.bytes,
        filename: pdf.filename,
        objectUrl: URL.createObjectURL(pdf.blob),
      };
      artifactRef.current = artifact;
      setShareArtifact(artifact);
      return artifact;
    } catch (err) {
      setPdfFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to prepare PDF for sharing.',
      });
      return null;
    } finally {
      setIsPreparingSharePdf(false);
    }
  };

  const handleCloseShare = () => {
    setShareState(null);
    releaseArtifact();
  };

  const handleDuplicate = async (item: DocumentHistoryItemDTO) => {
    if (busyId) return;
    setBusyId(item.id);
    setActionError(null);
    setNotice(null);
    let key = dupKeysRef.current.get(item.id);
    if (!key) {
      key = createClientKey();
      dupKeysRef.current.set(item.id, key);
    }
    try {
      const res = await invoiceDraftService.duplicateDraft(item.id, key, item.type);
      dupKeysRef.current.delete(item.id);
      navigate(getEditorPathForType(res.document.type, res.document.id));
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to duplicate document into a new draft.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyId(target.id);
    setActionError(null);
    setNotice(null);
    try {
      await invoiceDraftService.deleteDraft(target.id, target.revision, target.type);
      setDeleteTarget(null);
      setNotice('Draft deleted safely. No sequence number was consumed.');
      reload();
    } catch (err) {
      setDeleteTarget(null);
      setActionError(err instanceof Error ? err.message : 'Failed to delete draft.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document History"
        subtitle="Unified searchable view of invoices, quotations, and delivery challans across drafts, pending operations, and issued historical records."
      />

      {notice && (
        <div
          role="status"
          className="rounded-lg bg-[var(--bm-success-soft)] text-[var(--bm-success-text)] px-4 py-3 text-sm"
        >
          {notice}
        </div>
      )}
      <DocumentActionFeedback
        feedback={pdfFeedback}
        onDismiss={() => setPdfFeedback({ kind: 'idle', message: '' })}
      />
      {actionError && <ErrorState message={actionError} />}

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        <DocumentHistoryFilters
          query={query}
          searchInput={searchInput}
          onSearchChange={setSearchInput}
          onChange={updateParams}
          onReset={resetFilters}
        />

        {error ? (
          <div className="p-4">
            <ErrorState message={error} onRetry={reload} />
          </div>
        ) : isLoading ? (
          <LoadingState message="Loading document history..." />
        ) : items.length === 0 ? (
          <EmptyState
            title="No matching documents found"
            description="Adjust your type, status, search, or date filters to view more records."
          />
        ) : (
          <>
            <DocumentHistoryTable
              items={items}
              dateField={query.dateField}
              listSearch={currentSearch}
              busyId={busyId}
              onDuplicate={(item) => void handleDuplicate(item)}
              onDelete={(item) => setDeleteTarget(item)}
              onPrint={(item) => void handleRowPrint(item)}
              onDownload={(item) => void handleRowDownload(item)}
              onShare={(item, ch) => void handleRowShare(item, ch)}
            />

            <ul className="md:hidden divide-y divide-[var(--bm-border)]">
              {items.map((item) => (
                <DocumentHistoryCard
                  key={item.id}
                  item={item}
                  dateField={query.dateField}
                  listSearch={currentSearch}
                  isBusy={busyId === item.id}
                  onDuplicate={(it) => void handleDuplicate(it)}
                  onDelete={(it) => setDeleteTarget(it)}
                  onPrint={(it) => void handleRowPrint(it)}
                  onDownload={(it) => void handleRowDownload(it)}
                  onShare={(it, ch) => void handleRowShare(it, ch)}
                />
              ))}
            </ul>

            <Pagination
              page={pagination.page}
              hasMore={pagination.page < pagination.totalPages}
              total={pagination.total}
              onPageChange={(nextPage) => updateParams({ page: nextPage })}
            />
          </>
        )}
      </div>

      <DocumentShareDialog
        open={shareState !== null}
        channel={shareState?.channel ?? null}
        target={shareState?.target ?? null}
        preparedArtifact={shareArtifact}
        isPreparingPdf={isPreparingSharePdf}
        onPreparePdf={handlePrepareSharePdf}
        onClose={handleCloseShare}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Unissued Draft?"
        description={`Delete the ${deleteTarget?.type || 'document'} draft for "${deleteTarget?.customerName || 'Unspecified party'}"? Only unreserved drafts can be deleted.`}
        confirmLabel="Delete Draft"
        variant="danger"
        isBusy={busyId !== null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
};
