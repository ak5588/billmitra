import { API_URL, ApiError, apiRequest } from '../../../services/api';
import type { DocumentType } from '../../admin/types';
import type {
  RendererMetadataDTO,
  RendererSchemaDTO,
  TemplateDTO,
  TemplateListResponse,
  TemplateStatus,
  TemplateValidationIssue,
} from '../types';

async function fetchPdfPreviewBlob(
  path: string,
  body: Record<string, unknown>,
  signal?: AbortSignal
): Promise<Blob> {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-BillMitra-CSRF': '1',
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(
      data?.message || `Preview failed (${res.status}).`,
      res.status,
      data?.code || 'PREVIEW_FAILED',
      undefined,
      data || undefined
    );
  }
  return res.blob();
}

export const templateService = {
  listRenderers() {
    return apiRequest<{ renderers: RendererMetadataDTO[]; fixtures: string[] }>(
      '/api/v2/admin/template-renderers'
    );
  },

  getRendererSchema(key: string, version: number) {
    return apiRequest<{ schema: RendererSchemaDTO }>(
      `/api/v2/admin/template-renderers/${encodeURIComponent(key)}/versions/${version}/schema`
    );
  },

  listTemplates(params: {
    page?: number;
    limit?: number;
    q?: string;
    documentType?: DocumentType | 'all';
    status?: TemplateStatus | 'all';
    signal?: AbortSignal;
  }) {
    const sp = new URLSearchParams();
    sp.set('page', String(params.page ?? 1));
    sp.set('limit', String(params.limit ?? 20));
    if (params.q?.trim()) sp.set('q', params.q.trim());
    if (params.documentType && params.documentType !== 'all') {
      sp.set('documentType', params.documentType);
    }
    if (params.status && params.status !== 'all') {
      sp.set('status', params.status);
    }
    return apiRequest<TemplateListResponse>(`/api/v2/admin/templates?${sp.toString()}`, {
      signal: params.signal,
    });
  },

  getById(id: string) {
    return apiRequest<{ template: TemplateDTO }>(
      `/api/v2/admin/templates/${encodeURIComponent(id)}`
    );
  },

  validateConfig(config: unknown) {
    return apiRequest<{
      valid: boolean;
      issues: TemplateValidationIssue[];
      config?: unknown;
      configHash?: string;
    }>('/api/v2/admin/templates/validate', {
      method: 'POST',
      body: JSON.stringify({ config }),
    });
  },

  createDraft(input: {
    name: string;
    config: unknown;
    sourceKind?: 'declarative' | 'code_renderer';
  }) {
    return apiRequest<{ template: TemplateDTO; auditRecorded: boolean }>(
      '/api/v2/admin/templates',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
  },

  updateDraft(id: string, input: { name?: string; config?: unknown; expectedRevision: number }) {
    return apiRequest<{ template: TemplateDTO }>(
      `/api/v2/admin/templates/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    );
  },

  publish(id: string, expectedRevision: number) {
    return apiRequest<{ template: TemplateDTO; auditRecorded: boolean }>(
      `/api/v2/admin/templates/${encodeURIComponent(id)}/publish`,
      {
        method: 'POST',
        body: JSON.stringify({ expectedRevision }),
      }
    );
  },

  duplicate(id: string) {
    return apiRequest<{ template: TemplateDTO; auditRecorded: boolean }>(
      `/api/v2/admin/templates/${encodeURIComponent(id)}/duplicate`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    );
  },

  retire(id: string, expectedRevision: number) {
    return apiRequest<{ template: TemplateDTO; auditRecorded: boolean }>(
      `/api/v2/admin/templates/${encodeURIComponent(id)}/retire`,
      {
        method: 'POST',
        body: JSON.stringify({ expectedRevision }),
      }
    );
  },

  previewById(id: string, fixtureKey: string, signal?: AbortSignal) {
    return fetchPdfPreviewBlob(
      `/api/v2/admin/templates/${encodeURIComponent(id)}/preview`,
      { fixtureKey },
      signal
    );
  },

  previewUnsaved(config: unknown, fixtureKey: string, signal?: AbortSignal) {
    return fetchPdfPreviewBlob('/api/v2/admin/templates/preview', { config, fixtureKey }, signal);
  },

  assignToBusiness(
    businessId: string,
    docType: DocumentType,
    templateId: string | null,
    expectedRevision: number
  ) {
    return apiRequest<{
      assignedTemplates: Record<DocumentType, string | null>;
      revision: number;
      auditRecorded: boolean;
    }>(`/api/v2/admin/businesses/${encodeURIComponent(businessId)}/templates/${docType}`, {
      method: 'PUT',
      body: JSON.stringify({ templateId, expectedRevision }),
    });
  },
};
