import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { itemService } from '../services/itemService';
import type { ItemDTO } from '../types';
import type { MasterPagination } from '../../customers/types';
import {
  ITEM_TYPE_BADGE_TONE,
  ITEM_TYPE_LABELS,
  ITEM_TYPE_OPTIONS,
  type ItemType,
  type MasterStatusFilter,
} from '../../../constants/master';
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

const STATUS_OPTIONS: Array<{ value: MasterStatusFilter; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'All' },
];

export const ItemListPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlQ = searchParams.get('q') || '';
  const rawType = searchParams.get('type') || 'all';
  const typeFilter: ItemType | 'all' =
    rawType === 'product' || rawType === 'service' || rawType === 'job_work' ? rawType : 'all';
  const rawStatus = searchParams.get('status') || 'active';
  const status: MasterStatusFilter =
    rawStatus === 'archived' || rawStatus === 'all' ? rawStatus : 'active';
  const rawPage = Number(searchParams.get('page') || '1');
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  const [searchInput, setSearchInput] = useState(urlQ);
  const [items, setItems] = useState<ItemDTO[]>([]);
  const [pagination, setPagination] = useState<MasterPagination>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<ItemDTO | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setSearchInput(urlQ);
  }, [urlQ]);

  const updateParams = useCallback(
    (next: { q?: string; type?: ItemType | 'all'; status?: MasterStatusFilter; page?: number }) => {
      const sp = new URLSearchParams();
      const qVal = next.q !== undefined ? next.q : urlQ;
      const typeVal = next.type !== undefined ? next.type : typeFilter;
      const statusVal = next.status !== undefined ? next.status : status;
      const pageVal = next.page !== undefined ? next.page : 1;
      if (qVal.trim()) sp.set('q', qVal.trim());
      if (typeVal !== 'all') sp.set('type', typeVal);
      if (statusVal !== 'active') sp.set('status', statusVal);
      if (pageVal > 1) sp.set('page', String(pageVal));
      setSearchParams(sp, { replace: true });
    },
    [setSearchParams, status, typeFilter, urlQ]
  );

  useEffect(() => {
    if (searchInput.trim() === urlQ.trim()) return;
    const timer = window.setTimeout(() => {
      updateParams({ q: searchInput, page: 1 });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, urlQ, updateParams]);

  const loadItems = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    try {
      const res = await itemService.list({
        q: urlQ,
        type: typeFilter,
        status,
        page,
        limit: 20,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setItems(res.items);
      setPagination(res.pagination);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Failed to load items.');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [urlQ, typeFilter, status, page]);

  useEffect(() => {
    void loadItems();
    return () => abortRef.current?.abort();
  }, [loadItems]);

  const handleConfirmStatusChange = async () => {
    if (!statusTarget || isUpdatingStatus) return;
    const nextStatus = statusTarget.active ? 'archived' : 'active';
    setIsUpdatingStatus(true);
    setError(null);
    try {
      await itemService.updateStatus(statusTarget.id, nextStatus, statusTarget.revision);
      setStatusTarget(null);
      if (items.length === 1 && page > 1 && status !== 'all') {
        updateParams({ page: page - 1 });
      } else {
        await loadItems();
      }
    } catch (err) {
      setStatusTarget(null);
      setError(err instanceof Error ? err.message : 'Failed to update item status.');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Items & Services"
        subtitle="Unified catalog for products, services, and job work. Rates are editable defaults for future documents."
        actions={
          <Button onClick={() => navigate('/items/new')}>
            <PlusIcon className="w-4 h-4" />
            Add Item
          </Button>
        }
      />

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[var(--bm-border)] flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <SearchIcon className="w-4 h-4 text-[var(--bm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by prefix: name or item code..."
              aria-label="Search items and services"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] text-sm text-[var(--bm-text)] placeholder:text-[var(--bm-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)]/40"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="item-type-filter" className="text-xs font-medium text-[var(--bm-text-muted)]">
                Type
              </label>
              <select
                id="item-type-filter"
                value={typeFilter}
                onChange={(e) => updateParams({ type: e.target.value as ItemType | 'all', page: 1 })}
                className="rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm text-[var(--bm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)]/40"
              >
                <option value="all">All Types</option>
                {ITEM_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="item-status-filter" className="text-xs font-medium text-[var(--bm-text-muted)]">
                Status
              </label>
              <select
                id="item-status-filter"
                value={status}
                onChange={(e) => updateParams({ status: e.target.value as MasterStatusFilter, page: 1 })}
                className="rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm text-[var(--bm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bm-primary)]/40"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {error && (
          <div className="p-4">
            <ErrorState message={error} onRetry={() => void loadItems()} />
          </div>
        )}

        {isLoading ? (
          <LoadingState message="Loading items & services..." />
        ) : items.length === 0 ? (
          <EmptyState
            title={
              urlQ || typeFilter !== 'all'
                ? 'No matching items'
                : status === 'archived'
                  ? 'No archived items'
                  : 'No items yet'
            }
            description={
              urlQ || typeFilter !== 'all'
                ? 'Try adjusting your search prefix or type filter.'
                : status === 'archived'
                  ? 'Archived catalog entries will appear here.'
                  : 'Add products, services, or job-work items to build your reusable catalog.'
            }
            action={
              !urlQ && typeFilter === 'all' && status !== 'archived' ? (
                <Button onClick={() => navigate('/items/new')}>
                  <PlusIcon className="w-4 h-4" />
                  Add Item
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--bm-surface-muted)] text-xs font-semibold text-[var(--bm-text-secondary)] uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Unit</th>
                    <th className="px-4 py-3 text-right">Default Rate</th>
                    <th className="px-4 py-3">HSN/SAC</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bm-border)]">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-[var(--bm-surface-muted)]/50">
                      <td className="px-4 py-3">
                        <Link
                          to={`/items/${item.id}`}
                          className="font-semibold text-[var(--bm-text)] hover:text-[var(--bm-primary)]"
                        >
                          {item.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={ITEM_TYPE_LABELS[item.type]}
                          tone={ITEM_TYPE_BADGE_TONE[item.type]}
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--bm-text-secondary)]">
                        {item.code || '—'}
                      </td>
                      <td className="px-4 py-3 text-[var(--bm-text-secondary)]">
                        {item.unit || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[var(--bm-text)]">
                        {item.defaultRate !== null ? `₹${item.defaultRate}` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--bm-text-secondary)]">
                        {item.hsnSacCode || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={item.active ? 'Active' : 'Archived'}
                          tone={item.active ? 'success' : 'neutral'}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Link
                            to={`/items/${item.id}`}
                            className="text-xs font-medium text-[var(--bm-primary)] hover:underline"
                          >
                            View
                          </Link>
                          {item.active && (
                            <Link
                              to={`/items/${item.id}/edit`}
                              className="text-xs font-medium text-[var(--bm-text-secondary)] hover:text-[var(--bm-text)] hover:underline"
                            >
                              Edit
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => setStatusTarget(item)}
                            className={`text-xs font-medium hover:underline ${
                              item.active
                                ? 'text-[var(--bm-danger-text)]'
                                : 'text-[var(--bm-success-text)]'
                            }`}
                          >
                            {item.active ? 'Archive' : 'Restore'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="md:hidden divide-y divide-[var(--bm-border)]">
              {items.map((item) => (
                <li key={item.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/items/${item.id}`}
                        className="font-semibold text-[var(--bm-text)] hover:text-[var(--bm-primary)] block truncate"
                      >
                        {item.name}
                      </Link>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <StatusBadge
                          label={ITEM_TYPE_LABELS[item.type]}
                          tone={ITEM_TYPE_BADGE_TONE[item.type]}
                        />
                        {item.code && (
                          <span className="font-mono text-xs text-[var(--bm-text-muted)]">
                            {item.code}
                          </span>
                        )}
                      </div>
                    </div>
                    <StatusBadge
                      label={item.active ? 'Active' : 'Archived'}
                      tone={item.active ? 'success' : 'neutral'}
                    />
                  </div>
                  <p className="text-xs text-[var(--bm-text-secondary)]">
                    Rate: {item.defaultRate !== null ? `₹${item.defaultRate}` : '—'}
                    {item.unit ? ` / ${item.unit}` : ''}
                    {item.hsnSacCode ? ` • HSN/SAC: ${item.hsnSacCode}` : ''}
                  </p>
                  <div className="flex items-center gap-4 pt-1">
                    <Link
                      to={`/items/${item.id}`}
                      className="text-xs font-medium text-[var(--bm-primary)]"
                    >
                      View
                    </Link>
                    {item.active && (
                      <Link
                        to={`/items/${item.id}/edit`}
                        className="text-xs font-medium text-[var(--bm-text-secondary)]"
                      >
                        Edit
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setStatusTarget(item)}
                      className={`text-xs font-medium ${
                        item.active
                          ? 'text-[var(--bm-danger-text)]'
                          : 'text-[var(--bm-success-text)]'
                      }`}
                    >
                      {item.active ? 'Archive' : 'Restore'}
                    </button>
                  </div>
                </li>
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

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.active ? 'Archive Item?' : 'Restore Item?'}
        description={
          statusTarget?.active
            ? `Archive "${statusTarget.name}"? Archived items cannot be edited until restored, and their code remains reserved within your business.`
            : `Restore "${statusTarget?.name}" back to the active catalog?`
        }
        confirmLabel={statusTarget?.active ? 'Archive' : 'Restore'}
        variant={statusTarget?.active ? 'danger' : 'primary'}
        isBusy={isUpdatingStatus}
        onCancel={() => setStatusTarget(null)}
        onConfirm={() => void handleConfirmStatusChange()}
      />
    </div>
  );
};
