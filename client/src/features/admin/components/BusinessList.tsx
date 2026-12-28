import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { adminService } from '../services/adminService';
import { Button } from '../../../components/ui/Button';
import { Pagination } from '../../../components/ui/Pagination';
import { StatusBadge, toneForBusinessStatus } from '../../../components/ui/StatusBadge';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';
import { PlusIcon } from '../../../components/ui/Icons';
import type { BusinessListItem, BusinessStatus } from '../types';

interface BusinessListProps {
  onCreateNew: () => void;
  onSelectBusiness: (id: string) => void;
}

export const BusinessList: React.FC<BusinessListProps> = ({
  onCreateNew,
  onSelectBusiness,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryFromUrl = searchParams.get('q') || '';
  const statusFromUrl = (searchParams.get('status') || 'all') as BusinessStatus | 'all';
  const pageFromUrl = Math.max(1, Number(searchParams.get('page')) || 1);

  const [searchInput, setSearchInput] = useState(queryFromUrl);
  const [items, setItems] = useState<BusinessListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const trimmed = searchInput.trim();
      if (trimmed !== queryFromUrl) {
        const next = new URLSearchParams(searchParams);
        if (trimmed) next.set('q', trimmed);
        else next.delete('q');
        next.set('page', '1');
        setSearchParams(next, { replace: true });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, queryFromUrl, searchParams, setSearchParams]);

  const fetchList = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await adminService.listBusinesses(
          { q: queryFromUrl, status: statusFromUrl, page: pageFromUrl, limit: 10 },
          signal
        );
        setItems(res.items);
        setTotal(res.total);
        setHasMore(res.hasMore);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load businesses.');
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [queryFromUrl, statusFromUrl, pageFromUrl]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchList(controller.signal);
    return () => controller.abort();
  }, [fetchList]);

  const updateStatusFilter = (nextStatus: BusinessStatus | 'all') => {
    const next = new URLSearchParams(searchParams);
    if (nextStatus === 'all') next.delete('status');
    else next.set('status', nextStatus);
    next.set('page', '1');
    setSearchParams(next, { replace: true });
  };

  const updatePage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    next.set('page', String(nextPage));
    setSearchParams(next);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Businesses"
        subtitle={`${total} ${total === 1 ? 'business' : 'businesses'} registered`}
        actions={
          <Button onClick={onCreateNew}>
            <PlusIcon className="w-4 h-4" />
            <span>New Business</span>
          </Button>
        }
      />

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <label htmlFor="business-search" className="sr-only">
            Search by company name or owner
          </label>
          <input
            id="business-search"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by company name, owner name, or email..."
            className="w-full px-3 py-2 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] text-[var(--bm-text)] text-sm min-h-[40px]"
          />
        </div>
        <div className="sm:w-48">
          <label htmlFor="business-status-filter" className="sr-only">
            Filter by status
          </label>
          <select
            id="business-status-filter"
            value={statusFromUrl}
            onChange={(e) => updateStatusFilter(e.target.value as BusinessStatus | 'all')}
            className="w-full px-3 py-2 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] text-[var(--bm-text)] text-sm min-h-[40px]"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="provisioning">Provisioning</option>
          </select>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={() => void fetchList()} />}

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        {isLoading ? (
          <LoadingState message="Loading businesses..." />
        ) : error ? null : items.length === 0 ? (
          <EmptyState
            title="No businesses found"
            description={
              queryFromUrl || statusFromUrl !== 'all'
                ? 'Try clearing your search or status filter.'
                : 'Create your first business to provision an owner account.'
            }
            action={
              !queryFromUrl && statusFromUrl === 'all' ? (
                <Button onClick={onCreateNew}>Create First Business</Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--bm-surface-muted)] text-[var(--bm-text-secondary)] border-b border-[var(--bm-border)]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Business</th>
                    <th className="px-4 py-3 font-semibold">Owner</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Profile</th>
                    <th className="px-4 py-3 font-semibold">Created</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bm-border)]">
                  {items.map((biz) => (
                    <tr key={biz.id} className="hover:bg-[var(--bm-surface-muted)]/60">
                      <td className="px-4 py-3 font-semibold text-[var(--bm-text)] max-w-[240px] truncate">
                        {biz.companyName}
                      </td>
                      <td className="px-4 py-3 max-w-[240px]">
                        <div className="text-[var(--bm-text)] truncate">{biz.owner?.name || '—'}</div>
                        <div className="text-xs text-[var(--bm-text-muted)] truncate">
                          {biz.owner?.email || 'No owner'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge label={biz.status} tone={toneForBusinessStatus(biz.status)} />
                      </td>
                      <td className="px-4 py-3 text-[var(--bm-text-secondary)]">
                        {biz.showCompanyProfile ? 'Visible' : 'Hidden'}
                      </td>
                      <td className="px-4 py-3 text-[var(--bm-text-muted)] whitespace-nowrap">
                        {new Date(biz.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/admin/businesses/${biz.id}`}
                          state={{ listSearch: searchParams.toString() }}
                          onClick={(e) => {
                            e.preventDefault();
                            onSelectBusiness(biz.id);
                          }}
                          className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bm-primary-soft)] text-[var(--bm-primary-soft-text)] hover:opacity-90"
                        >
                          Manage
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden divide-y divide-[var(--bm-border)]">
              {items.map((biz) => (
                <li key={biz.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--bm-text)] truncate">{biz.companyName}</p>
                      <p className="text-xs text-[var(--bm-text-muted)] truncate">
                        {biz.owner?.name ? `${biz.owner.name} • ` : ''}
                        {biz.owner?.email || 'No owner'}
                      </p>
                    </div>
                    <StatusBadge label={biz.status} tone={toneForBusinessStatus(biz.status)} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--bm-text-muted)]">
                    <span>
                      Profile: {biz.showCompanyProfile ? 'Visible' : 'Hidden'} •{' '}
                      {new Date(biz.createdAt).toLocaleDateString('en-IN')}
                    </span>
                    <Button size="sm" variant="secondary" onClick={() => onSelectBusiness(biz.id)}>
                      Manage
                    </Button>
                  </div>
                </li>
              ))}
            </ul>

            <Pagination
              page={pageFromUrl}
              hasMore={hasMore}
              total={total}
              onPageChange={updatePage}
            />
          </>
        )}
      </div>
    </div>
  );
};
