import { API_URL, ApiError, apiRequest } from '../../../services/api';
import type { ItemType } from '../../../constants/master';
import type {
  CalculateResponseDTO,
  DiscountType,
  DocumentDTO,
  DocumentPartySnapshot,
  DocumentType,
  InvoiceDraftListResponse,
  InvoiceEditorConfigDTO,
  TaxClassification,
  TaxMode,
} from '../types';

export interface LineRequestPayload {
  lineId: string;
  catalogItemId?: string | null;
  itemType: ItemType;
  name: string;
  description: string;
  unit: string;
  hsnSacCode: string;
  quantity: string;
  unitRate?: string;
  priceIncludesGst?: boolean;
  taxClassification?: TaxClassification;
  gstRate?: string | null;
  discount?: {
    type: DiscountType;
    value: string | null;
  };
  declaredUnitValue?: string | null;
}

export interface SaveInvoiceDraftPayload {
  taxMode: TaxMode;
  placeOfSupplyCode: string;
  customerId: string | null;
  customerSnapshot: DocumentPartySnapshot;
  lines: LineRequestPayload[];
  typeDetails?: Record<string, unknown>;
  terms: string;
  notes: string;
}

export const invoiceDraftService = {
  getConfig(signal?: AbortSignal, type: DocumentType = 'invoice') {
    const q = type !== 'invoice' ? `?type=${encodeURIComponent(type)}` : '';
    return apiRequest<InvoiceEditorConfigDTO>(`/api/v2/documents/config${q}`, {
      method: 'GET',
      signal,
    });
  },

  listDrafts(
    params: {
      type?: DocumentType;
      page?: number;
      limit?: number;
      q?: string;
      status?: 'all' | 'draft' | 'issuance_pending';
    },
    signal?: AbortSignal
  ) {
    const sp = new URLSearchParams();
    if (params.type && params.type !== 'invoice') sp.set('type', params.type);
    sp.set('page', String(params.page ?? 1));
    sp.set('limit', String(params.limit ?? 20));
    if (params.q?.trim()) sp.set('q', params.q.trim());
    if (params.status && params.status !== 'all') sp.set('status', params.status);
    return apiRequest<InvoiceDraftListResponse>(`/api/v2/documents?${sp.toString()}`, {
      method: 'GET',
      signal,
    });
  },

  getById(id: string, signal?: AbortSignal, expectedType?: DocumentType) {
    const q = expectedType ? `?type=${encodeURIComponent(expectedType)}` : '';
    return apiRequest<{ document: DocumentDTO }>(`/api/v2/documents/${encodeURIComponent(id)}${q}`, {
      method: 'GET',
      signal,
    });
  },

  calculate(
    input: {
      type?: DocumentType;
      taxMode: TaxMode;
      placeOfSupplyCode: string;
      lines: LineRequestPayload[];
    },
    signal?: AbortSignal
  ) {
    return apiRequest<CalculateResponseDTO>('/api/v2/documents/calculate', {
      method: 'POST',
      body: JSON.stringify(input),
      signal,
    });
  },

  createDraft(
    payload: SaveInvoiceDraftPayload,
    idempotencyKey: string,
    type: DocumentType = 'invoice'
  ) {
    return apiRequest<{ document: DocumentDTO; replayed: boolean }>('/api/v2/documents', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ type, ...payload }),
    });
  },

  updateDraft(
    id: string,
    expectedRevision: number,
    payload: SaveInvoiceDraftPayload,
    expectedType?: DocumentType
  ) {
    const q = expectedType ? `?type=${encodeURIComponent(expectedType)}` : '';
    return apiRequest<{ document: DocumentDTO }>(
      `/api/v2/documents/${encodeURIComponent(id)}${q}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ expectedRevision, ...payload }),
      }
    );
  },

  duplicateDraft(id: string, idempotencyKey: string, expectedType?: DocumentType) {
    const q = expectedType ? `?type=${encodeURIComponent(expectedType)}` : '';
    return apiRequest<{ document: DocumentDTO; replayed: boolean }>(
      `/api/v2/documents/${encodeURIComponent(id)}/duplicate${q}`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    );
  },

  deleteDraft(id: string, expectedRevision: number, expectedType?: DocumentType) {
    const typeQ = expectedType ? `&type=${encodeURIComponent(expectedType)}` : '';
    return apiRequest<void>(
      `/api/v2/documents/${encodeURIComponent(id)}?expectedRevision=${encodeURIComponent(String(expectedRevision))}${typeQ}`,
      { method: 'DELETE' }
    );
  },

  async fetchDraftPreviewPdf(
    id: string,
    expectedRevision: number,
    signal?: AbortSignal,
    expectedType?: DocumentType
  ): Promise<{ blob: Blob; bytes: ArrayBuffer; revision: number | null; filename: string | null }> {
    const typeQ = expectedType ? `&type=${encodeURIComponent(expectedType)}` : '';
    const query = `?expectedRevision=${encodeURIComponent(String(expectedRevision))}${typeQ}`;
    const res = await fetch(
      `${API_URL}/api/v2/documents/${encodeURIComponent(id)}/preview${query}`,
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
        // non-JSON error
      }
      throw new ApiError(
        data.message || `Failed to generate draft preview (HTTP ${res.status}).`,
        res.status,
        data.code || 'PREVIEW_FAILED'
      );
    }

    const contentType = res.headers.get('Content-Type') || '';
    if (!contentType.toLowerCase().includes('application/pdf')) {
      throw new ApiError('Server did not return a valid PDF document.', 502, 'INVALID_PDF_RESPONSE');
    }

    const blob = await res.blob();
    const bytes = await blob.arrayBuffer();
    const revHeader = res.headers.get('X-BillMitra-Document-Revision');
    const revision = revHeader !== null && /^\d+$/.test(revHeader) ? Number(revHeader) : null;
    const filename = res.headers.get('X-BillMitra-Filename');
    return { blob, bytes, revision, filename };
  },

  /**
   * Calls the authoritative document completion/issuance endpoint.
   * Normal dev/production servers enforce realIssuanceEnabled: false (503 REAL_ISSUANCE_DISABLED).
   */
  issueInvoice(
    id: string,
    expectedRevision: number,
    idempotencyKey: string,
    expectedType?: DocumentType
  ) {
    const q = expectedType ? `?type=${encodeURIComponent(expectedType)}` : '';
    return apiRequest<{ document: DocumentDTO; replayed: boolean; status: 'issued' | 'issuance_pending' }>(
      `/api/v2/documents/${encodeURIComponent(id)}/issue${q}`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ expectedRevision }),
      }
    );
  },
};
