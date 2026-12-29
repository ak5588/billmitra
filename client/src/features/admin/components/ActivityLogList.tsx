import React, { useState, useEffect, useCallback } from 'react';
import { adminService } from '../services/adminService';
import { Pagination } from '../../../components/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/FeedbackStates';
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
  document_sequence_configured: 'Numbering Configured',
  template_created: 'Template Created',
  template_published: 'Template Published',
  template_retired: 'Template Retired',
  template_assigned: 'Template Assigned',
  template_assignment_cleared: 'Template Assignment Cleared',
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
          <h2 className="text-lg font-semibold text-[var(--bm-text)]">
            Administrative Activity History
          </h2>
          <p className="text-xs text-[var(--bm-text-muted)]">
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
          className="px-3 py-2 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-input-bg)] text-sm text-[var(--bm-text)] min-h-[40px]"
        >
          <option value="all">All Actions</option>
          {(Object.keys(ACTION_LABELS) as ActivityAction[]).map((action) => (
            <option key={action} value={action}>
              {ACTION_LABELS[action]}
            </option>
          ))}
        </select>
      </div>

      {error && <ErrorState message={error} onRetry={() => void loadLogs()} />}

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl overflow-hidden">
        {isLoading ? (
          <LoadingState message="Loading activity..." />
        ) : error ? null : items.length === 0 ? (
          <EmptyState title="No activity recorded yet" />
        ) : (
          <>
            <ul className="divide-y divide-[var(--bm-border)]">
              {items.map((log) => (
                <li
                  key={log.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-[var(--bm-text)]">
                        {ACTION_LABELS[log.action] || log.action}
                      </p>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          log.scope === 'platform' || !log.affectedBusinessId
                            ? 'bg-[var(--bm-primary-soft)] text-[var(--bm-primary-soft-text)]'
                            : 'bg-[var(--bm-surface-muted)] text-[var(--bm-text-secondary)]'
                        }`}
                      >
                        {log.scope === 'platform' || !log.affectedBusinessId ? 'Platform' : 'Business'}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--bm-text-muted)] break-all">
                      {log.scope === 'platform' || !log.affectedBusinessId ? (
                        <>
                          Target:{' '}
                          <span className="font-mono">
                            {log.metadata.templateKey
                              ? `${String(log.metadata.templateKey)} v${String(log.metadata.versionNumber ?? '')}`
                              : log.targetId || 'Platform'}
                          </span>
                        </>
                      ) : (
                        <>
                          Business:{' '}
                          <span className="font-medium text-[var(--bm-text-secondary)]">
                            {log.affectedBusinessName || log.affectedBusinessId}
                          </span>
                          {log.affectedBusinessName && (
                            <span className="ml-1 font-mono">({log.affectedBusinessId})</span>
                          )}
                        </>
                      )}
                      {Object.keys(log.metadata).length > 0 && (
                        <span className="ml-2 font-mono">{JSON.stringify(log.metadata)}</span>
                      )}
                    </p>
                  </div>
                  <div className="text-xs text-[var(--bm-text-muted)] whitespace-nowrap shrink-0">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </div>
                </li>
              ))}
            </ul>
            <Pagination page={page} hasMore={hasMore} total={total} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
};
