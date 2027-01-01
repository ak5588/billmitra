import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { DocumentStatus, DocumentType } from '../../invoice-drafts/types';
import { documentHistoryService } from '../services/documentHistoryService';
import type {
  DocumentHistoryItemDTO,
  DocumentHistoryQueryParams,
  HistoryDateField,
  HistorySortOrder,
} from '../types';

const VALID_TYPES = new Set(['all', 'invoice', 'quotation', 'challan']);
const VALID_STATUSES = new Set(['all', 'draft', 'issuance_pending', 'issued']);
const VALID_DATE_FIELDS = new Set<HistoryDateField>(['updatedAt', 'createdAt', 'documentDate']);
const VALID_SORTS = new Set<HistorySortOrder>(['newest', 'oldest']);

export function useDocumentHistory() {
  const [searchParams, setSearchParams] = useSearchParams();

  const query = useMemo<DocumentHistoryQueryParams>(() => {
    const rawType = searchParams.get('type') || 'all';
    const rawStatus = searchParams.get('status') || 'all';
    const rawDateField = searchParams.get('dateField') || 'updatedAt';
    const rawSort = searchParams.get('sort') || 'newest';
    const rawPage = Number(searchParams.get('page') || '1');
    return {
      type: (VALID_TYPES.has(rawType) ? rawType : 'all') as 'all' | DocumentType,
      status: (VALID_STATUSES.has(rawStatus) ? rawStatus : 'all') as 'all' | DocumentStatus,
      q: searchParams.get('q') || '',
      dateField: (VALID_DATE_FIELDS.has(rawDateField as HistoryDateField)
        ? rawDateField
        : 'updatedAt') as HistoryDateField,
      from: searchParams.get('from') || '',
      to: searchParams.get('to') || '',
      financialYear: searchParams.get('financialYear') || '',
      sort: (VALID_SORTS.has(rawSort as HistorySortOrder) ? rawSort : 'newest') as HistorySortOrder,
      page: Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1,
      limit: 20,
    };
  }, [searchParams]);

  const [searchInput, setSearchInput] = useState(query.q);
  const [items, setItems] = useState<DocumentHistoryItemDTO[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(query.q);
  }, [query.q]);

  const updateParams = useCallback(
    (patch: Partial<DocumentHistoryQueryParams>) => {
      const next: DocumentHistoryQueryParams = {
        ...query,
        ...patch,
        page: patch.page !== undefined ? patch.page : 1,
      };
      const sp = new URLSearchParams();
      if (next.type !== 'all') sp.set('type', next.type);
      if (next.status !== 'all') sp.set('status', next.status);
      if (next.q.trim()) sp.set('q', next.q.trim());
      if (next.dateField !== 'updatedAt') sp.set('dateField', next.dateField);
      if (next.from) sp.set('from', next.from);
      if (next.to) sp.set('to', next.to);
      if (next.financialYear) sp.set('financialYear', next.financialYear);
      if (next.sort !== 'newest') sp.set('sort', next.sort);
      if (next.page > 1) sp.set('page', String(next.page));
      setSearchParams(sp, { replace: true });
    },
    [query, setSearchParams]
  );

  const resetFilters = useCallback(() => {
    setSearchInput('');
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  useEffect(() => {
    if (searchInput.trim() === query.q.trim()) return;
    const t = window.setTimeout(() => updateParams({ q: searchInput, page: 1 }), 280);
    return () => window.clearTimeout(t);
  }, [query.q, searchInput, updateParams]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await documentHistoryService.list(query, signal);
        if (!signal?.aborted) {
          setItems(res.items);
          setPagination(res.pagination);
        }
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load document history.');
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [query]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const currentSearch = searchParams.toString();

  return {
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
    reload: () => void load(),
  };
}
