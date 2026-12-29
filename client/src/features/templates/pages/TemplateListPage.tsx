import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { DocumentType } from '../../admin/types';
import { templateService } from '../services/templateService';
import type { TemplateDTO, TemplateStatus } from '../types';
import type { MasterPagination } from '../../customers/types';
import { Button } from '../../../components/ui/Button';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from '../../../components/ui/FeedbackStates';
import { Pagination } from '../../../components/ui/Pagination';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { PlusIcon, SearchIcon } from '../../../components/ui/Icons';

function statusTone(status: TemplateStatus): 'warning' | 'success' | 'neutral' {
  if (status === 'published') return 'success';
  if (status === 'retired') return 'neutral';
  return 'warning';
}

export const TemplateListPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlQ = searchParams.get('q') || '';
  const rawType = searchParams.get('documentType') || 'all';
  const documentType: DocumentType | 'all' =
    rawType === 'invoice' || rawType === 'quotation' || rawType === 'challan' ? rawType : 'all';
  const rawStatus = searchParams.get('status') || 'all';
  const status: TemplateStatus | 'all' =
    rawStatus === 'draft' || rawStatus === 'published' || rawStatus === 'retired'
      ? rawStatus
      : 'all';
  const rawPage = Number(searchParams.get('page') || '1');
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  const [searchInput, setSearchInput] = useState(urlQ);
  const [templates, setTemplates] = useState<TemplateDTO[]>([]);
  const [pagination, setPagination] = useState<MasterPagination>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const updateParams = useCallback(
    (next: { q?: string; documentType?: DocumentType | 'all'; status?: TemplateStatus | 'all'; page?: number }) => {
      const sp = new URLSearchParams();
      const qVal = next.q !== undefined ? next.q : urlQ;
      const tVal = next.documentType !== undefined ? next.documentType : documentType;
      const sVal = next.status !== undefined ? next.status : status;
      const pVal = next.page !== undefined ? next.page : 1;
      if (qVal.trim()) sp.set('q', qVal.trim());
      if (tVal !== 'all') sp.set('documentType', tVal);
      if (sVal !== 'all') sp.set('status', sVal);
      if (pVal > 1) sp.set('page', String(pVal));
      setSearchParams(sp, { replace: true });
    },
    [documentType, setSearchParams, status, urlQ]
  );

  useEffect(() => {
    if (searchInput.trim() === urlQ.trim()) return;
    const t = window.setTimeout(() => updateParams({ q: searchInput, page: 1 }), 250);
    return () => window.clearTimeout(t);
  }, [searchInput, updateParams, urlQ]);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await templateService.listTemplates({
        q: urlQ,
        documentType,
        status,
        page,
        limit: 20,
      });
      setTemplates(res.items);
      setPagination(res.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load templates.');
    } finally {
      setIsLoading(false);
    }
  }, [documentType, page, status, urlQ]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Templates"
        subtitle="Manage versioned declarative JSON templates and registered TypeScript renderers. Real invoice issuance remains blocked until Phase 7 & GST review."
        actions={
          <>
            <Button variant="outline" onClick={() => navigate('/admin/templates/import')}>
              Import JSON Code
            </Button>
            <Button onClick={() => navigate('/admin/templates/new')}>
              <PlusIcon className="w-4 h-4" />
              New Template
            </Button>
          </>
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
              placeholder="Search template name or key..."
              aria-label="Search templates"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] text-sm text-[var(--bm-text)]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter by document type"
              value={documentType}
              onChange={(e) =>
                updateParams({ documentType: e.target.value as DocumentType | 'all', page: 1 })
              }
              className="rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm text-[var(--bm-text)]"
            >
              <option value="all">All Types</option>
              <option value="invoice">Invoice</option>
              <option value="quotation">Quotation (Preview)</option>
              <option value="challan">Delivery Challan (Preview)</option>
            </select>

            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) =>
                updateParams({ status: e.target.value as TemplateStatus | 'all', page: 1 })
              }
              className="rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-bg)] px-3 py-2 text-sm text-[var(--bm-text)]"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="retired">Retired</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="p-4">
            <ErrorState message={error} onRetry={() => void load()} />
          </div>
        )}

        {isLoading ? (
          <LoadingState message="Loading templates..." />
        ) : templates.length === 0 ? (
          <EmptyState
            title="No templates found"
            description="Create a template from a registered renderer or import declarative JSON template code."
            action={
              <div className="flex justify-center gap-2">
                <Button variant="outline" onClick={() => navigate('/admin/templates/import')}>
                  Import JSON Code
                </Button>
                <Button onClick={() => navigate('/admin/templates/new')}>New Template</Button>
              </div>
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--bm-surface-muted)] text-xs font-semibold text-[var(--bm-text-secondary)] uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Template</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Version</th>
                    <th className="px-4 py-3">Method / Renderer</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bm-border)]">
                  {templates.map((tpl) => (
                    <tr key={tpl.id} className="hover:bg-[var(--bm-surface-muted)]/50">
                      <td className="px-4 py-3">
                        <Link
                          to={`/admin/templates/${tpl.id}`}
                          className="font-semibold text-[var(--bm-text)] hover:text-[var(--bm-primary)]"
                        >
                          {tpl.name}
                        </Link>
                        <p className="font-mono text-xs text-[var(--bm-text-muted)]">
                          {tpl.templateKey}
                        </p>
                      </td>
                    <td className="px-4 py-3 text-[var(--bm-text-secondary)]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="capitalize">{tpl.documentType}</span>
                        {tpl.documentType !== 'invoice' && (
                          <StatusBadge label="Preview Only" tone="warning" />
                        )}
                      </div>
                    </td>
                      <td className="px-4 py-3 font-mono text-xs">v{tpl.versionNumber}</td>
                      <td className="px-4 py-3 text-xs text-[var(--bm-text-secondary)]">
                        <p className="font-medium">
                          {tpl.sourceKind === 'code_renderer' ? 'Code Renderer' : 'Declarative JSON'}
                        </p>
                        <p className="font-mono text-[var(--bm-text-muted)]">
                          {tpl.rendererKey}@v{tpl.rendererVersion}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge label={tpl.status} tone={statusTone(tpl.status)} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-3 text-xs font-medium">
                          <Link
                            to={`/admin/templates/${tpl.id}`}
                            className="text-[var(--bm-primary)] hover:underline"
                          >
                            View &amp; Preview
                          </Link>
                          {tpl.status === 'draft' && (
                            <Link
                              to={`/admin/templates/${tpl.id}/edit`}
                              className="text-[var(--bm-text-secondary)] hover:text-[var(--bm-text)] hover:underline"
                            >
                              Edit
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden divide-y divide-[var(--bm-border)]">
              {templates.map((tpl) => (
                <li key={tpl.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/admin/templates/${tpl.id}`}
                        className="font-semibold text-[var(--bm-text)] hover:text-[var(--bm-primary)] block truncate"
                      >
                        {tpl.name}
                      </Link>
                      <p className="font-mono text-xs text-[var(--bm-text-muted)]">
                        {tpl.templateKey} • v{tpl.versionNumber} • {tpl.documentType}
                      </p>
                    </div>
                    <StatusBadge label={tpl.status} tone={statusTone(tpl.status)} />
                  </div>
                  <div className="flex gap-4 text-xs font-medium">
                    <Link to={`/admin/templates/${tpl.id}`} className="text-[var(--bm-primary)]">
                      View &amp; Preview
                    </Link>
                    {tpl.status === 'draft' && (
                      <Link
                        to={`/admin/templates/${tpl.id}/edit`}
                        className="text-[var(--bm-text-secondary)]"
                      >
                        Edit
                      </Link>
                    )}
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
    </div>
  );
};
