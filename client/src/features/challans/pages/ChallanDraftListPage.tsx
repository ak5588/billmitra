import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { invoiceDraftService } from '../../invoice-drafts/services/invoiceDraftService';
import {
  createClientKey,
  formatPaiseINR,
  type InvoiceDraftListItemDTO,
} from '../../invoice-drafts/types';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from '../../../components/ui/FeedbackStates';
import { Pagination } from '../../../components/ui/Pagination';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { PlusIcon, SearchIcon } from '../../../components/ui/Icons';

const PURPOSE_LABELS: Record<string, string> = {
  job_work: 'Job Work',
  goods_transfer: 'Goods Transfer',
  return: 'Return',
  other: 'Other',
};

function formatMovementPurpose(typeDetails?: Record<string, unknown>): string {
  const raw = typeof typeDetails?.movementPurpose === 'string' ? typeDetails.movementPurpose : '';
  if (!raw) return '—';
  if (raw === 'other') {
    const custom =
      typeof typeDetails?.movementPurposeCustom === 'string'
        ? typeDetails.movementPurposeCustom.trim()
        : '';
    return custom || 'Other';
  }
  return PURPOSE_LABELS[raw] || raw;
}

function formatValuationSummary(typeDetails?: Record<string, unknown>): {
  primary: string;
  secondary?: string;
} {
  const status = typeof typeDetails?.valuationStatus === 'string' ? typeDetails.valuationStatus : 'none';
  const total =
    typeof typeDetails?.totalDeclaredValuePaise === 'number' &&
    Number.isSafeInteger(typeDetails.totalDeclaredValuePaise)
      ? typeDetails.totalDeclaredValuePaise
      : null;
  const valued = typeof typeDetails?.valuedLineCount === 'number' ? typeDetails.valuedLineCount : 0;
  const unvalued =
    typeof typeDetails?.unvaluedLineCount === 'number' ? typeDetails.unvaluedLineCount : 0;

  if (status === 'complete' && total !== null) {
    return { primary: formatPaiseINR(total), secondary: 'Declared value' };
  }
  if (status === 'partial' && total !== null) {
    return {
      primary: formatPaiseINR(total),
      secondary: `${valued}/${valued + unvalued} lines valued`,
    };
  }
  return { primary: 'Qty only', secondary: 'No declared value' };
}

export const ChallanDraftListPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlQ = searchParams.get('q') || '';
  const rawPage = Number(searchParams.get('page') || '1');
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  const [searchInput, setSearchInput] = useState(urlQ);
  const [items, setItems] = useState<InvoiceDraftListItemDTO[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InvoiceDraftListItemDTO | null>(null);
  const dupKeysRef = useRef<Map<string, string>>(new Map());

  const updateParams = useCallback(
    (next: { q?: string; page?: number }) => {
      const sp = new URLSearchParams();
      const qVal = next.q !== undefined ? next.q : urlQ;
      const pVal = next.page !== undefined ? next.page : 1;
      if (qVal.trim()) sp.set('q', qVal.trim());
      if (pVal > 1) sp.set('page', String(pVal));
      setSearchParams(sp, { replace: true });
    },
    [setSearchParams, urlQ]
  );

  useEffect(() => {
    if (searchInput.trim() === urlQ.trim()) return;
    const t = window.setTimeout(() => updateParams({ q: searchInput, page: 1 }), 250);
    return () => window.clearTimeout(t);
  }, [searchInput, updateParams, urlQ]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await invoiceDraftService.listDrafts(
          { type: 'challan', page, limit: 20, q: urlQ, status: 'all' },
          signal
        );
        if (!signal?.aborted) {
          setItems(res.items);
          setPagination(res.pagination);
        }
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load delivery challan drafts.');
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [page, urlQ]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const handleDuplicate = async (draft: InvoiceDraftListItemDTO) => {
    if (busyId) return;
    setBusyId(draft.id);
    setError(null);
    let key = dupKeysRef.current.get(draft.id);
    if (!key) {
      key = createClientKey();
      dupKeysRef.current.set(draft.id, key);
    }
    try {
      const res = await invoiceDraftService.duplicateDraft(draft.id, key, 'challan');
      dupKeysRef.current.delete(draft.id);
      navigate(`/challans/${res.document.id}/edit`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate delivery challan draft.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyId(target.id);
    setError(null);
    try {
      await invoiceDraftService.deleteDraft(target.id, target.revision, 'challan');
      setDeleteTarget(null);
      setNotice('Delivery challan draft deleted safely.');
      await load();
    } catch (err) {
      setDeleteTarget(null);
      setError(err instanceof Error ? err.message : 'Failed to delete delivery challan draft.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Delivery Challans"
        subtitle="Create and manage quantity-first delivery challan drafts with optional declared values and transport details. Official issuance remains deferred."
        actions={
          <Button onClick={() => navigate('/challans/new')}>
            <PlusIcon className="w-4 h-4" />
            New Challan
          </Button>
        }
      />

      {notice && (
        <div
          role="status"
          className="rounded-lg bg-[var(--bm-success-soft)] text-[var(--bm-success-text)] px-4 py-3 text-sm"
        >
          {notice}
        </div>
      )}
      {error && <ErrorState message={error} onRetry={() => void load()} />}

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[var(--bm-border)]">
          <div className="relative max-w-md">
            <SearchIcon className="w-4 h-4 text-[var(--bm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search delivery challan drafts"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search recipient name, phone, or GSTIN..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] text-sm text-[var(--bm-text)]"
            />
          </div>
        </div>

        {isLoading ? (
          <LoadingState message="Loading delivery challan drafts..." />
        ) : items.length === 0 ? (
          <EmptyState
            title="No delivery challan drafts yet"
            description="Create a delivery challan draft for job work, goods transfer, or return movements."
            action={
              <Button onClick={() => navigate('/challans/new')}>
                <PlusIcon className="w-4 h-4" />
                New Challan
              </Button>
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--bm-surface-muted)] text-xs font-semibold text-[var(--bm-text-secondary)] uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Recipient</th>
                    <th className="px-4 py-3">Purpose / Dispatch</th>
                    <th className="px-4 py-3 text-right">Valuation</th>
                    <th className="px-4 py-3">Last Updated</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bm-border)]">
                  {items.map((draft) => {
                    const td = (draft.typeDetails || {}) as Record<string, unknown>;
                    const purpose = formatMovementPurpose(td);
                    const dispatchDate =
                      typeof td.dispatchDate === 'string' && td.dispatchDate ? td.dispatchDate : '';
                    const vehicle =
                      typeof td.vehicleNumber === 'string' && td.vehicleNumber ? td.vehicleNumber : '';
                    const val = formatValuationSummary(td);
                    return (
                      <tr key={draft.id} className="hover:bg-[var(--bm-surface-muted)]/50">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[var(--bm-text)] truncate max-w-[260px]">
                            {draft.customerName || 'Unspecified recipient'}
                          </p>
                          <p className="text-xs text-[var(--bm-text-muted)]">
                            {draft.lineCount} {draft.lineCount === 1 ? 'item' : 'items'} • Draft
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--bm-text-secondary)]">
                          <p className="font-medium">{purpose}</p>
                          {(dispatchDate || vehicle) && (
                            <p className="text-[var(--bm-text-muted)]">
                              {[dispatchDate, vehicle].filter(Boolean).join(' • ')}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <p className="font-mono font-medium text-[var(--bm-text)]">{val.primary}</p>
                          {val.secondary && (
                            <p className="text-[11px] text-[var(--bm-text-muted)]">{val.secondary}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--bm-text-muted)] whitespace-nowrap">
                          {new Date(draft.updatedAt).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-3 text-xs font-medium">
                            <Link
                              to={`/challans/${draft.id}/edit`}
                              className="text-[var(--bm-primary)] hover:underline"
                            >
                              Resume
                            </Link>
                            <Link
                              to={`/challans/${draft.id}/preview?rev=${draft.revision}`}
                              className="text-[var(--bm-text-secondary)] hover:underline"
                            >
                              Preview
                            </Link>
                            <button
                              type="button"
                              disabled={busyId === draft.id}
                              onClick={() => void handleDuplicate(draft)}
                              className="text-[var(--bm-text-secondary)] hover:underline disabled:opacity-50"
                            >
                              Duplicate
                            </button>
                            <button
                              type="button"
                              disabled={busyId === draft.id}
                              onClick={() => setDeleteTarget(draft)}
                              className="text-[var(--bm-danger-text)] hover:underline disabled:opacity-50"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden divide-y divide-[var(--bm-border)]">
              {items.map((draft) => {
                const td = (draft.typeDetails || {}) as Record<string, unknown>;
                const purpose = formatMovementPurpose(td);
                const val = formatValuationSummary(td);
                return (
                  <li key={draft.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[var(--bm-text)] truncate">
                          {draft.customerName || 'Unspecified recipient'}
                        </p>
                        <p className="text-xs text-[var(--bm-text-muted)]">
                          {draft.lineCount} {draft.lineCount === 1 ? 'item' : 'items'} • {purpose}
                        </p>
                      </div>
                      <StatusBadge label="Draft" tone="info" />
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--bm-text-muted)]">
                        {new Date(draft.updatedAt).toLocaleDateString('en-IN')}
                      </span>
                      <div className="text-right">
                        <span className="font-mono font-semibold text-sm text-[var(--bm-text)]">
                          {val.primary}
                        </span>
                        {val.secondary && (
                          <span className="block text-[10px] text-[var(--bm-text-muted)]">
                            {val.secondary}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 pt-1 text-xs font-medium">
                      <Link to={`/challans/${draft.id}/edit`} className="text-[var(--bm-primary)]">
                        Resume
                      </Link>
                      <Link
                        to={`/challans/${draft.id}/preview?rev=${draft.revision}`}
                        className="text-[var(--bm-text-secondary)]"
                      >
                        Preview
                      </Link>
                      <button
                        type="button"
                        disabled={busyId === draft.id}
                        onClick={() => void handleDuplicate(draft)}
                        className="text-[var(--bm-text-secondary)]"
                      >
                        Duplicate
                      </button>
                      <button
                        type="button"
                        disabled={busyId === draft.id}
                        onClick={() => setDeleteTarget(draft)}
                        className="text-[var(--bm-danger-text)]"
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                );
              })}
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

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Delivery Challan Draft?"
        description={`Delete the delivery challan draft for "${deleteTarget?.customerName || 'Unspecified recipient'}"?`}
        confirmLabel="Delete Draft"
        variant="danger"
        isBusy={busyId !== null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
};
