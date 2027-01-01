import { API_URL, ApiError, apiRequest } from '../../../services/api';
import type { DocumentType } from '../../invoice-drafts/types';
import type {
  DocumentDetailsResponse,
  DocumentHistoryQueryParams,
  DocumentHistoryResponse,
} from '../types';

export const documentHistoryService = {
  list(params: DocumentHistoryQueryParams, signal?: AbortSignal) {
    const sp = new URLSearchParams();
    if (params.type !== 'all') sp.set('type', params.type);
    if (params.status !== 'all') sp.set('status', params.status);
    if (params.q.trim()) sp.set('q', params.q.trim());
    if (params.dateField !== 'updatedAt') sp.set('dateField', params.dateField);
    if (params.from) sp.set('from', params.from);
    if (params.to) sp.set('to', params.to);
    if (params.financialYear) sp.set('financialYear', params.financialYear);
    if (params.sort !== 'newest') sp.set('sort', params.sort);
    sp.set('page', String(params.page));
    sp.set('limit', String(params.limit));

    return apiRequest<DocumentHistoryResponse>(`/api/v2/documents/history?${sp.toString()}`, {
      method: 'GET',
      signal,
    });
  },

  getDetails(id: string, signal?: AbortSignal, expectedType?: DocumentType) {
    const q = expectedType ? `?type=${encodeURIComponent(expectedType)}` : '';
    return apiRequest<DocumentDetailsResponse>(
      `/api/v2/documents/${encodeURIComponent(id)}/details${q}`,
      { method: 'GET', signal }
    );
  },

  async fetchHistoricalPdf(
    id: string,
    signal?: AbortSignal,
    expectedType?: DocumentType
  ): Promise<{
    blob: Blob;
    bytes: ArrayBuffer;
    templateVersion: string | null;
    filename: string | null;
  }> {
    const q = expectedType ? `?type=${encodeURIComponent(expectedType)}` : '';
    const res = await fetch(
      `${API_URL}/api/v2/documents/${encodeURIComponent(id)}/historical-preview${q}`,
      {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        signal,
      }
    );

    if (!res.ok) {
      let data: { code?: string; message?: string } = {};
      try {
        data = await res.json();
      } catch {
        // non-JSON response
      }
      throw new ApiError(
        data.message || `Failed to generate historical PDF (HTTP ${res.status}).`,
        res.status,
        data.code || 'HISTORICAL_PREVIEW_FAILED'
      );
    }

    const contentType = res.headers.get('Content-Type') || '';
    if (!contentType.toLowerCase().includes('application/pdf')) {
      throw new ApiError('Server did not return a valid PDF document.', 502, 'INVALID_PDF_RESPONSE');
    }

    const blob = await res.blob();
    const bytes = await blob.arrayBuffer();
    const templateVersion = res.headers.get('X-BillMitra-Template-Version');
    const filename = res.headers.get('X-BillMitra-Filename');
    return { blob, bytes, templateVersion, filename };
  },
};
