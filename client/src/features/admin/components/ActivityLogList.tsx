import React, { useState, useEffect, useCallback } from 'react';
import { adminService } from '../services/adminService';
import type { ActivityAction, ActivityLogItem } from '../types';

interface ActivityLogListProps {
  businessId?: string;
}

const ACTION_LABELS: Record<ActivityAction, string> = {
  business_created: 'Business Created',
  company_profile_updated: 'Company Profile Updated',
  owner_identity_updated: 'Owner Identity Updated',
  business_suspended: 'Business Suspended',
  business_reactivated: 'Business Reactivated',
  owner_password_reset: 'Owner Password Reset',
  visibility_updated: 'Profile Visibility Updated',
  branding_asset_updated: 'Branding Asset Updated',
};

export const ActivityLogList: React.FC<ActivityLogListProps> = ({ businessId }) => {
  const [actionFilter, setActionFilter] = useState<ActivityAction | 'all'>('all');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ActivityLogItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await adminService.listActivity(
          { businessId, action: actionFilter, page, limit: 15 },
          signal
        );
        setItems(res.items);
        setTotal(res.total);
        setHasMore(res.hasMore);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load activity history.');
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [businessId, actionFilter, page]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadLogs(controller.signal);
    return () => controller.abort();
  }, [loadLogs]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
            Administrative Activity History
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {total} {total === 1 ? 'event' : 'events'} recorded (sensitive credentials excluded)
          </p>
        </div>
        <select
          aria-label="Filter activity by action"
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value as ActivityAction | 'all');
            setPage(1);
          }}
          className="px-3 py-2 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="all">All Actions</option>
          {(Object.keys(ACTION_LABELS) as ActivityAction[]).map((action) => (
            <option key={action} value={action}>
              {ACTION_LABELS[action]}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl shadow overflow-hidden">
        {error && (
          <div role="alert" className="m-4 p-3 rounded-md bg-red-50 dark:bg-red-900/30 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="p-8 text-center text-sm text-gray-500">Loading activity...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">No activity recorded yet.</div>
        ) : (
          <>
            <ul className="divide-y dark:divide-gray-700">
              {items.map((log) => (
                <li key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div className="space-y-1">
                    <div className="font-medium text-gray-900 dark:text-white">
                      {ACTION_LABELS[log.action] || log.action}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      Business ID: <span className="font-mono">{log.affectedBusinessId}</span>
                      {Object.keys(log.metadata).length > 0 && (
                        <span className="ml-2 font-mono">{JSON.stringify(log.metadata)}</span>
                      )}
                    </div>
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </div>
                </li>
              ))}
            </ul>
            <div className="px-4 py-3 border-t dark:border-gray-700 flex items-center justify-between text-sm">
              <span className="text-gray-500">Page {page}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded border dark:border-gray-600 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!hasMore}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1 rounded border dark:border-gray-600 disabled:opacity-40"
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
