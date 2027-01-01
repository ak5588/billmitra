import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { invoiceDraftService } from '../../invoice-drafts/services/invoiceDraftService';
import {
  createClientKey,
  formatPaiseINR,
  type DocumentDTO,
  type DocumentType,
} from '../../invoice-drafts/types';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';
import type { BusinessOutletContext } from '../../../layouts/BusinessLayout';
import {
  DocumentActionBar,
  useDocumentActions,
  type DocumentActionTarget,
} from '../../document-actions';
import { documentHistoryService } from '../services/documentHistoryService';
import {
  formatChallanPurpose,
  getEditorPathForType,
  type DocumentActionsPolicy,
} from '../types';
import { DocumentLifecycleBadge, DocumentTypeBadge } from '../components/DocumentBadges';

export const DocumentDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { businessContext } = useOutletContext<BusinessOutletContext>();

  const rawType = searchParams.get('type');
  const isCompletedBannerRequested = searchParams.get('completed') === '1';
  const expectedType: DocumentType | undefined =
    rawType === 'invoice' || rawType === 'quotation' || rawType === 'challan' ? rawType : undefined;
  const fromHistorySearch = (location.state as { fromHistorySearch?: string } | null)?.fromHistorySearch;
  const backUrl = fromHistorySearch ? `/documents/history?${fromHistorySearch}` : '/documents/history';

  const [doc, setDoc] = useState<DocumentDTO | null>(null);
  const [actions, setActions] = useState<DocumentActionsPolicy | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const dupKeyRef = useRef<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!id) return;
      setIsLoading(true);
      setError(null);
      try {
        const res = await documentHistoryService.getDetails(id, signal, expectedType);
        if (!signal?.aborted) {
          setDoc(res.document);
          setActions(res.actions);
        }
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load document details.');
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [expectedType, id]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const actionTarget = useMemo<DocumentActionTarget | null>(() => {
    if (!doc || !actions) return null;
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
      canPrint: actions.print ?? baseAllowed,
      canDownload: actions.download ?? baseAllowed,
      canShare: actions.share ?? baseAllowed,
    };
  }, [actions, businessContext.companyName, doc]);

  const docActions = useDocumentActions({ target: actionTarget });

  const handleDuplicate = async () => {
    if (!doc || isBusy) return;
    setIsBusy(true);
    setActionError(null);
    if (!dupKeyRef.current) dupKeyRef.current = createClientKey();
    try {
      const res = await invoiceDraftService.duplicateDraft(doc.id, dupKeyRef.current, doc.type);
      dupKeyRef.current = null;
      navigate(getEditorPathForType(res.document.type, res.document.id));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to duplicate document.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!doc || isBusy) return;
    setIsBusy(true);
    setActionError(null);
    try {
      await invoiceDraftService.deleteDraft(doc.id, doc.revision, doc.type);
      setShowDelete(false);
      navigate(backUrl, { replace: true });
    } catch (err) {
      setShowDelete(false);
      setActionError(err instanceof Error ? err.message : 'Failed to delete draft.');
    } finally {
      setIsBusy(false);
    }
  };

  if (!id) return <ErrorState message="Invalid document link." />;
  if (isLoading) return <LoadingState message="Loading document details..." />;
  if (error || !doc || !actions || !actionTarget) return <ErrorState message={error || 'Document not found.'} onRetry={() => void load()} />;

  const td = (doc.typeDetails || {}) as Record<string, unknown>;
  const isChallan = doc.type === 'challan';
  const isQuotation = doc.type === 'quotation';
  const valStatus = td.valuationStatus === 'complete' || td.valuationStatus === 'partial' ? td.valuationStatus : 'none';
  const titleText =
    doc.status === 'issued' && doc.documentNumber
      ? doc.documentNumber
      : doc.status === 'issuance_pending'
        ? 'Issuance Pending Document'
        : `${doc.type === 'invoice' ? 'Invoice' : doc.type === 'quotation' ? 'Quotation' : 'Delivery Challan'} Draft`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={titleText}
        subtitle={
          doc.status === 'issued'
            ? `Official Date: ${doc.documentDate || '—'} • FY ${doc.financialYear || '—'} • Read-only captured historical record`
            : doc.status === 'issuance_pending'
              ? 'Read-only status — issuance operation is pending recovery'
              : `Unnumbered Draft • Revision ${doc.revision}`
        }
        actions={
          <>
            <DocumentTypeBadge type={doc.type} />
            <DocumentLifecycleBadge status={doc.status} />
            {actions.edit && (
              <Button variant="secondary" size="sm" onClick={() => navigate(getEditorPathForType(doc.type, doc.id))}>
                Resume / Edit
              </Button>
            )}
            {actions.duplicate && (
              <Button variant="outline" size="sm" isLoading={isBusy} onClick={() => void handleDuplicate()}>
                Duplicate to Draft
              </Button>
            )}
            {actions.delete && (
              <Button variant="danger" size="sm" disabled={isBusy} onClick={() => setShowDelete(true)}>
                Delete Draft
              </Button>
            )}
          </>
        }
      />

      <DocumentActionBar
        target={actionTarget}
        showPreview={Boolean(actions.previewHistorical || actions.previewDraft)}
        previewLabel={actions.previewHistorical ? 'Historical PDF' : 'Preview Draft'}
        onPreview={() =>
          navigate(`/documents/history/${doc.id}/preview?type=${doc.type}`, {
            state: fromHistorySearch ? { fromHistorySearch } : undefined,
          })
        }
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

      {isCompletedBannerRequested && doc.status === 'issued' && (
        <div
          role="status"
          className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-success-soft)] text-[var(--bm-success-text)] p-4 sm:p-5 space-y-2.5"
        >
          <p className="font-semibold text-sm sm:text-base">
            {businessContext.sandboxMode
              ? 'Test document completed successfully (SANDBOX).'
              : 'Document completed successfully.'}
          </p>
          <p className="text-xs sm:text-sm">
            Official number{' '}
            <strong className="font-mono">{doc.documentNumber || '—'}</strong> issued on{' '}
            <strong>{doc.documentDate || '—'}</strong>. This record is now read-only and immutable.
            Use the actions below to Preview, Print, Download, or share manually.
          </p>
          <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold">
            <Link
              to={
                doc.type === 'quotation'
                  ? '/quotations/new'
                  : doc.type === 'challan'
                    ? '/challans/new'
                    : '/invoices/new'
              }
              className="underline hover:opacity-80"
            >
              {doc.type === 'quotation'
                ? 'Create New Quotation'
                : doc.type === 'challan'
                  ? 'Create New Challan'
                  : 'Create New Invoice'}
            </Link>
            <Link to="/documents/history" className="underline hover:opacity-80">
              View Document History
            </Link>
          </div>
        </div>
      )}

      {actionError && <ErrorState message={actionError} />}

      {doc.status === 'issuance_pending' && (
        <div role="status" className="rounded-lg bg-[var(--bm-warning-soft)] text-[var(--bm-warning-text)] px-4 py-3 text-sm">
          This document is in a read-only <strong>issuance_pending</strong> state. Editing, deletion, duplication, and final historical PDF rendering are disabled while issuance is unresolved.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-6 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-2 text-sm">
          <h2 className="font-semibold text-[var(--bm-text)]">
            {isChallan ? 'Recipient / Consignee Snapshot' : 'Customer Snapshot'}
          </h2>
          <p className="font-medium text-[var(--bm-text)]">{doc.customerSnapshot.name || 'Unspecified'}</p>
          {doc.customerSnapshot.contactPerson && <p className="text-[var(--bm-text-secondary)]">Attn: {doc.customerSnapshot.contactPerson}</p>}
          {doc.customerSnapshot.phone && <p className="text-[var(--bm-text-secondary)]">Phone: {doc.customerSnapshot.phone}</p>}
          {doc.customerSnapshot.email && <p className="text-[var(--bm-text-secondary)]">Email: {doc.customerSnapshot.email}</p>}
          {doc.customerSnapshot.gstin && <p className="font-mono text-xs text-[var(--bm-text-secondary)]">GSTIN: {doc.customerSnapshot.gstin}</p>}
          {doc.customerSnapshot.billingAddress?.line1 && (
            <p className="text-xs text-[var(--bm-text-muted)] pt-1">
              {[
                doc.customerSnapshot.billingAddress.line1,
                doc.customerSnapshot.billingAddress.line2,
                doc.customerSnapshot.billingAddress.city,
                doc.customerSnapshot.billingAddress.state,
                doc.customerSnapshot.billingAddress.pinCode,
              ]
                .filter(Boolean)
                .join(', ')}
            </p>
          )}
        </section>

        <section className="lg:col-span-6 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-2 text-sm">
          <h2 className="font-semibold text-[var(--bm-text)]">
            {isQuotation
              ? 'Quotation Metadata'
              : isChallan
                ? 'Movement & Transport Metadata'
                : 'Document Metadata'}
          </h2>
          {isQuotation ? (
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <dt className="text-[var(--bm-text-muted)]">Validity Date</dt>
              <dd className="text-[var(--bm-text)]">{String(td.validityDate || '—')}</dd>
              <dt className="text-[var(--bm-text-muted)]">Reference No.</dt>
              <dd className="text-[var(--bm-text)]">{String(td.referenceNumber || '—')}</dd>
              <dt className="text-[var(--bm-text-muted)]">Delivery Lead Time</dt>
              <dd className="text-[var(--bm-text)]">{String(td.deliveryLeadTime || '—')}</dd>
              <dt className="text-[var(--bm-text-muted)]">Pricing Mode</dt>
              <dd className="text-[var(--bm-text)] uppercase">{doc.taxContext.taxMode.replace('_', '-')}</dd>
            </dl>
          ) : isChallan ? (
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <dt className="text-[var(--bm-text-muted)]">Movement Purpose</dt>
              <dd className="text-[var(--bm-text)]">
                {formatChallanPurpose(String(td.movementPurpose || ''), String(td.movementPurposeCustom || ''))}
              </dd>
              <dt className="text-[var(--bm-text-muted)]">Dispatch Date</dt>
              <dd className="text-[var(--bm-text)]">{String(td.dispatchDate || '—')}</dd>
              <dt className="text-[var(--bm-text-muted)]">Reference</dt>
              <dd className="text-[var(--bm-text)]">{String(td.referenceNumber || '—')}</dd>
              <dt className="text-[var(--bm-text-muted)]">Vehicle No.</dt>
              <dd className="font-mono text-[var(--bm-text)]">{String(td.vehicleNumber || '—')}</dd>
              <dt className="text-[var(--bm-text-muted)]">Transporter</dt>
              <dd className="text-[var(--bm-text)]">{String(td.transporterName || '—')}</dd>
              <dt className="text-[var(--bm-text-muted)]">Transport Ref</dt>
              <dd className="text-[var(--bm-text)]">{String(td.transportReference || '—')}</dd>
            </dl>
          ) : (
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <dt className="text-[var(--bm-text-muted)]">Tax Mode</dt>
              <dd className="text-[var(--bm-text)] uppercase">{doc.taxContext.taxMode.replace('_', '-')}</dd>
              <dt className="text-[var(--bm-text-muted)]">Place of Supply</dt>
              <dd className="text-[var(--bm-text)]">{doc.taxContext.placeOfSupplyCode || '—'}</dd>
              <dt className="text-[var(--bm-text-muted)]">Created</dt>
              <dd className="text-[var(--bm-text)]">{new Date(doc.createdAt).toLocaleString('en-IN')}</dd>
              <dt className="text-[var(--bm-text-muted)]">Last Updated</dt>
              <dd className="text-[var(--bm-text)]">{new Date(doc.updatedAt).toLocaleString('en-IN')}</dd>
            </dl>
          )}
        </section>
      </div>

      <section className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--bm-border)]">
          <h2 className="text-sm font-semibold text-[var(--bm-text)]">Line Items ({doc.lines.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bm-surface-muted)] text-[var(--bm-text-secondary)] uppercase tracking-wider">
              <tr>
                <th className="px-4 py-2.5">#</th>
                <th className="px-4 py-2.5">Item</th>
                <th className="px-4 py-2.5">HSN/SAC</th>
                <th className="px-4 py-2.5 text-right">Qty</th>
                <th className="px-4 py-2.5">Unit</th>
                {isChallan ? (
                  <>
                    <th className="px-4 py-2.5 text-right">Decl. Unit Val</th>
                    <th className="px-4 py-2.5 text-right">Decl. Line Val</th>
                  </>
                ) : (
                  <>
                    <th className="px-4 py-2.5 text-right">Rate</th>
                    {doc.taxContext.taxMode === 'gst' && <th className="px-4 py-2.5 text-right">GST</th>}
                    <th className="px-4 py-2.5 text-right">Line Total</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--bm-border)]">
              {doc.lines.map((l, idx) => (
                <tr key={l.lineId}>
                  <td className="px-4 py-2.5 font-mono text-[var(--bm-text-muted)]">{idx + 1}</td>
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-[var(--bm-text)]">{l.name}</p>
                    {l.description && <p className="text-[var(--bm-text-muted)]">{l.description}</p>}
                  </td>
                  <td className="px-4 py-2.5 font-mono">{l.hsnSacCode || '—'}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{l.quantity}</td>
                  <td className="px-4 py-2.5">{l.unit || '—'}</td>
                  {isChallan ? (
                    <>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {l.declaredUnitValue !== null && l.declaredUnitValue !== undefined ? l.declaredUnitValue : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-medium">
                        {l.declaredLineValuePaise !== null && l.declaredLineValuePaise !== undefined
                          ? formatPaiseINR(l.declaredLineValuePaise)
                          : 'Not declared'}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-4 py-2.5 text-right font-mono">{l.unitRate}</td>
                      {doc.taxContext.taxMode === 'gst' && (
                        <td className="px-4 py-2.5 text-right font-mono">
                          {l.gstRate ? `${l.gstRate}%` : '—'}
                        </td>
                      )}
                      <td className="px-4 py-2.5 text-right font-mono font-semibold">
                        {formatPaiseINR(l.lineTotalPaise)}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section className="lg:col-span-7 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-3 text-sm">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--bm-text-muted)]">Terms</h3>
            <p className="text-[var(--bm-text-secondary)] whitespace-pre-wrap mt-1">{doc.terms || '—'}</p>
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--bm-text-muted)]">Notes</h3>
            <p className="text-[var(--bm-text-secondary)] whitespace-pre-wrap mt-1">{doc.notes || '—'}</p>
          </div>
        </section>

        <section className="lg:col-span-5 bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-5 space-y-2 text-sm">
          {isChallan ? (
            <>
              <h3 className="font-semibold text-[var(--bm-text)]">Declared Valuation Summary</h3>
              {valStatus === 'none' || typeof td.totalDeclaredValuePaise !== 'number' ? (
                <p className="text-[var(--bm-text-secondary)]">Quantity Only — no declared valuation entered.</p>
              ) : valStatus === 'complete' ? (
                <div className="flex items-baseline justify-between">
                  <span className="text-[var(--bm-text-secondary)]">Total Declared Value</span>
                  <span className="font-mono text-xl font-bold">{formatPaiseINR(td.totalDeclaredValuePaise)}</span>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[var(--bm-text-secondary)]">
                      Valued Subtotal ({String(td.valuedLineCount ?? 0)}/{Number(td.valuedLineCount ?? 0) + Number(td.unvaluedLineCount ?? 0)})
                    </span>
                    <span className="font-mono text-xl font-bold">{formatPaiseINR(td.totalDeclaredValuePaise)}</span>
                  </div>
                  <p className="text-xs text-[var(--bm-warning-text)]">Partial valuation — not a complete goods total.</p>
                </div>
              )}
            </>
          ) : (
            <>
              <h3 className="font-semibold text-[var(--bm-text)]">
                {isQuotation ? 'Estimated Totals Summary' : 'Authoritative Totals Summary'}
              </h3>
              <div className="space-y-1.5 text-xs">
                {doc.totals.discountAmountPaise > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[var(--bm-text-muted)]">Discount</span>
                    <span className="font-mono">- {formatPaiseINR(doc.totals.discountAmountPaise)}</span>
                  </div>
                )}
                {doc.taxContext.taxMode === 'gst' ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-[var(--bm-text-muted)]">Taxable Value</span>
                      <span className="font-mono">{formatPaiseINR(doc.totals.taxableAmountPaise)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--bm-text-muted)]">Total GST</span>
                      <span className="font-mono">{formatPaiseINR(doc.totals.totalTaxPaise)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <span className="text-[var(--bm-text-muted)]">Subtotal (Non-GST)</span>
                    <span className="font-mono">{formatPaiseINR(doc.totals.nonTaxableAmountPaise)}</span>
                  </div>
                )}
                <div className="flex items-baseline justify-between border-t border-[var(--bm-border)] pt-2 text-sm">
                  <span className="font-semibold text-[var(--bm-text)]">
                    {isQuotation ? 'Estimated Total' : 'Grand Total'}
                  </span>
                  <span className="font-mono text-lg font-bold">{formatPaiseINR(doc.totals.grandTotalPaise)}</span>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      <Link to={backUrl} className="inline-block text-sm font-medium text-[var(--bm-primary)] hover:underline">
        ← Back to Document History
      </Link>

      <ConfirmDialog
        open={showDelete}
        title="Delete Unissued Draft?"
        description="This action permanently removes this unreserved draft. Issued and pending records cannot be deleted."
        confirmLabel="Delete Draft"
        variant="danger"
        isBusy={isBusy}
        onCancel={() => setShowDelete(false)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
};
