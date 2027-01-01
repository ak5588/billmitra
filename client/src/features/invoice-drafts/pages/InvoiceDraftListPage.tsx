import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { invoiceDraftService } from '../services/invoiceDraftService';
import {
  createClientKey,
  formatPaiseINR,
  type InvoiceDraftListItemDTO,
} from '../types';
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

export const InvoiceDraftListPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlQ = searchParams.get('q') || '';
  const rawStatus = searchParams.get('status') || 'all';
  const status: 'all' | 'draft' | 'issuance_pending' =
    rawStatus === 'draft' || rawStatus === 'issuance_pending' ? rawStatus : 'all';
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
    (next: { q?: string; status?: 'all' | 'draft' | 'issuance_pending'; page?: number }) => {
      const sp = new URLSearchParams();
      const qVal = next.q !== undefined ? next.q : urlQ;
      const sVal = next.status !== undefined ? next.status : status;
      const pVal = next.page !== undefined ? next.page : 1;
      if (qVal.trim()) sp.set('q', qVal.trim());
      if (sVal !== 'all') sp.set('status', sVal);
      if (pVal > 1) sp.set('page', String(pVal));
      setSearchParams(sp, { replace: true });
    },
    [setSearchParams, status, urlQ]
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
          { page, limit: 20, q: urlQ, status },
          signal
        );
        if (!signal?.aborted) {
          setItems(res.items);
          setPagination(res.pagination);
        }
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load invoice drafts.');
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [page, status, urlQ]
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
    setNotice(null);
    let key = dupKeysRef.current.get(draft.id);
    if (!key) {
      key = createClientKey();
      dupKeysRef.current.set(draft.id, key);
    }
    try {
      const res = await invoiceDraftService.duplicateDraft(draft.id, key, 'invoice');
      dupKeysRef.current.delete(draft.id);
      navigate(`/invoices/${res.document.id}/edit`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate draft.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyId(target.id);
    setError(null);
    setNotice(null);
    try {
      await invoiceDraftService.deleteDraft(target.id, target.revision, 'invoice');
      setDeleteTarget(null);
      setNotice('Invoice draft deleted safely. No sequence number was consumed.');
      await load();
    } catch (err) {
      setDeleteTarget(null);
      setError(err instanceof Error ? err.message : 'Failed to delete draft.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        subtitle="Create and manage invoice drafts. Final invoice issuance remains disabled pending statutory review and owner activation."
        actions={
          <Button onClick={() => navigate('/invoices/new')}>
            <PlusIcon className="w-4 h-4" />
            Create Invoice
          </Button>
        }
      />

      <div className="rounded-lg bg-[var(--bm-warning-soft)] text-[var(--bm-warning-text)] px-4 py-3 text-xs">
        <strong>Draft workspace (Phase 7):</strong> Issued documents and full searchable history
        belong to Phase 9. Real GST/non-GST invoice issuance is currently server-locked (
        <code>realIssuanceEnabled: false</code>).
      </div>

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
        <div className="p-4 border-b border-[var(--bm-border)] flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <SearchIcon className="w-4 h-4 text-[var(--bm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search invoice drafts"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search customer name, phone, or GSTIN..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] text-sm text-[var(--bm-text)]"
            />
          </div>

          <select
            aria-label="Filter draft status"
            value={status}
            onChange={(e) =>
              updateParams({
                status: e.target.value as 'all' | 'draft' | 'issuance_pending',
                page: 1,
              })
            }
            className="rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] px-3 py-2 text-sm text-[var(--bm-text)]"
          >
            <option value="all">All Saved Drafts</option>
            <option value="draft">Editable Drafts</option>
            <option value="issuance_pending">Issuance Pending (Recovery)</option>
          </select>
        </div>

        {isLoading ? (
          <LoadingState message="Loading invoice drafts..." />
        ) : items.length === 0 ? (
          <EmptyState
            title="No invoice drafts yet"
            description="Create a new invoice draft to enter lines, calculate GST on the server, and preview with your assigned template."
            action={
              <Button onClick={() => navigate('/invoices/new')}>
                <PlusIcon className="w-4 h-4" />
                Create Invoice
              </Button>
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--bm-surface-muted)] text-xs font-semibold text-[var(--bm-text-secondary)] uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Tax</th>
                    <th className="px-4 py-3 text-right">Last Saved Total</th>
                    <th className="px-4 py-3">Last Updated</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bm-border)]">
                  {items.map((draft) => {
                    const isPending = draft.status === 'issuance_pending';
                    return (
                      <tr key={draft.id} className="hover:bg-[var(--bm-surface-muted)]/50">
                        <td className="px-4 py-3 min-w-0">
                          <p className="font-semibold text-[var(--bm-text)] truncate max-w-[260px]">
                            {draft.customerName || 'Unspecified customer'}
                          </p>
                          <p className="text-xs text-[var(--bm-text-muted)]">
                            {draft.lineCount} {draft.lineCount === 1 ? 'line' : 'lines'}
                            {draft.customerGstin ? ` • ${draft.customerGstin}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            label={isPending ? 'Pending Recovery' : 'Draft'}
                            tone={isPending ? 'warning' : 'info'}
                          />
                        </td>
                        <td className="px-4 py-3 text-xs uppercase text-[var(--bm-text-secondary)]">
                          {draft.taxMode.replace('_', '-')}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-medium">
                          {formatPaiseINR(draft.grandTotalPaise)}
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--bm-text-muted)] whitespace-nowrap">
                          {new Date(draft.updatedAt).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-3 text-xs font-medium">
                            {isPending ? (
                              <span className="text-[var(--bm-warning-text)]">Locked</span>
                            ) : (
                              <>
                                <Link
                                  to={`/invoices/${draft.id}/edit`}
                                  className="text-[var(--bm-primary)] hover:underline"
                                >
                                  Resume
                                </Link>
                                <Link
                                  to={`/invoices/${draft.id}/preview?rev=${draft.revision}`}
                                  className="text-[var(--bm-text-secondary)] hover:text-[var(--bm-text)] hover:underline"
                                >
                                  Preview
                                </Link>
                                <button
                                  type="button"
                                  disabled={busyId === draft.id}
                                  onClick={() => void handleDuplicate(draft)}
                                  className="text-[var(--bm-text-secondary)] hover:text-[var(--bm-text)] hover:underline disabled:opacity-50"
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
                              </>
                            )}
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
                const isPending = draft.status === 'issuance_pending';
                return (
                  <li key={draft.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[var(--bm-text)] truncate">
                          {draft.customerName || 'Unspecified customer'}
                        </p>
                        <p className="text-xs text-[var(--bm-text-muted)]">
                          {draft.lineCount} {draft.lineCount === 1 ? 'line' : 'lines'} •{' '}
                          {draft.taxMode.toUpperCase().replace('_', '-')}
                        </p>
                      </div>
                      <StatusBadge
                        label={isPending ? 'Pending' : 'Draft'}
                        tone={isPending ? 'warning' : 'info'}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--bm-text-muted)]">
                        {new Date(draft.updatedAt).toLocaleDateString('en-IN')}
                      </span>
                      <span className="font-mono font-semibold text-sm text-[var(--bm-text)]">
                        {formatPaiseINR(draft.grandTotalPaise)}
                      </span>
                    </div>
                    {!isPending && (
                      <div className="flex flex-wrap gap-4 pt-1 text-xs font-medium">
                        <Link to={`/invoices/${draft.id}/edit`} className="text-[var(--bm-primary)]">
                          Resume
                        </Link>
                        <Link
                          to={`/invoices/${draft.id}/preview?rev=${draft.revision}`}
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
                    )}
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
        title="Delete Invoice Draft?"
        description={`Permanently delete the unissued draft for "${deleteTarget?.customerName || 'Unspecified customer'}"? Only drafts without any issuance reservation can be deleted.`}
        confirmLabel="Delete Draft"
        variant="danger"
        isBusy={busyId !== null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
};
