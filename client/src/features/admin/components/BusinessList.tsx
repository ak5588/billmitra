import React, { useState, useEffect, useCallback } from 'react';
import { adminService } from '../services/adminService';
import type { BusinessListItem, BusinessStatus } from '../types';

interface BusinessListProps {
  onCreateNew: () => void;
  onSelectBusiness: (id: string) => void;
}

const STATUS_BADGES: Record<BusinessStatus, string> = {
  active: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  suspended: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  provisioning: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
};

export const BusinessList: React.FC<BusinessListProps> = ({
  onCreateNew,
  onSelectBusiness,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<BusinessStatus | 'all'>('all');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<BusinessListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchList = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await adminService.listBusinesses(
          { q: debouncedQuery, status: statusFilter, page, limit: 10 },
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
    [debouncedQuery, statusFilter, page]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchList(controller.signal);
    return () => controller.abort();
  }, [fetchList]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-gray-900 dark:text-white">
            Businesses
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {total} {total === 1 ? 'business' : 'businesses'} registered
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="px-4 py-2.5 rounded-lg bg-primary hover:bg-primary-dark text-white font-semibold text-sm transition focus:outline-none focus:ring-2 focus:ring-primary"
        >
          + New Business
        </button>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl shadow p-4 flex flex-col sm:flex-row gap-3">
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
            className="w-full px-3 py-2 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="sm:w-48">
          <label htmlFor="business-status-filter" className="sr-only">
            Filter by status
          </label>
          <select
            id="business-status-filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as BusinessStatus | 'all');
              setPage(1);
            }}
            className="w-full px-3 py-2 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="provisioning">Provisioning</option>
          </select>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl shadow overflow-hidden">
        {error && (
          <div
            role="alert"
            className="m-4 p-3 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300 flex items-center justify-between"
          >
            <span>{error}</span>
            <button type="button" onClick={() => void fetchList()} className="underline font-medium">
              Retry
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="p-10 text-center text-sm text-gray-500 dark:text-gray-400">
            Loading businesses...
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-base font-medium text-gray-800 dark:text-gray-200">
              No businesses found
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {debouncedQuery || statusFilter !== 'all'
                ? 'Try clearing your search or status filter.'
                : 'Create your first business to provision an owner account.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-600 dark:text-gray-300 border-b dark:border-gray-700">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Business</th>
                    <th className="px-4 py-3 font-semibold">Owner</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Profile</th>
                    <th className="px-4 py-3 font-semibold">Created</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-gray-700">
                  {items.map((biz) => (
                    <tr key={biz.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30">
                      <td className="px-4 py-3 font-semibold text-gray-900 dark:text-white">
                        {biz.companyName}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-gray-900 dark:text-white">{biz.owner?.name || '—'}</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          {biz.owner?.email || 'No owner'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_BADGES[biz.status]}`}
                        >
                          {biz.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-700 dark:text-gray-300">
                        {biz.showCompanyProfile ? 'Visible' : 'Hidden'}
                      </td>
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                        {new Date(biz.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectBusiness(biz.id)}
                          className="px-3 py-1.5 rounded-md text-xs font-semibold bg-primary/10 text-primary hover:bg-primary/20 focus:outline-none focus:ring-2 focus:ring-primary"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <ul className="md:hidden divide-y dark:divide-gray-700">
              {items.map((biz) => (
                <li key={biz.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-gray-900 dark:text-white">
                        {biz.companyName}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {biz.owner?.name ? `${biz.owner.name} • ` : ''}
                        {biz.owner?.email || 'No owner'}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_BADGES[biz.status]}`}
                    >
                      {biz.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                    <span>
                      Profile: {biz.showCompanyProfile ? 'Visible' : 'Hidden'} •{' '}
                      {new Date(biz.createdAt).toLocaleDateString('en-IN')}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectBusiness(biz.id)}
                      className="px-3 py-1.5 rounded-md text-xs font-semibold bg-primary/10 text-primary"
                    >
                      Manage
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="px-4 py-3 border-t dark:border-gray-700 flex items-center justify-between text-sm">
              <span className="text-gray-500 dark:text-gray-400">Page {page}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded border dark:border-gray-600 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!hasMore}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded border dark:border-gray-600 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
