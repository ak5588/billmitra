import { API_URL, apiRequest } from '../../../services/api';
import type {
  ActivityAction,
  ActivityLogItem,
  AssetKind,
  BusinessDetailDTO,
  BusinessListItem,
  BusinessStatus,
  CompanyDetails,
  CreateBusinessPayload,
  DocumentDefaults,
  DocumentSequenceDTO,
  DocumentType,
  PaginatedResponse,
} from '../types';

export function getAssetUrl(assetId: string): string {
  return `${API_URL}/api/v2/assets/${assetId}`;
}

export const adminService = {
  listBusinesses(
    params: { q?: string; status?: BusinessStatus | 'all'; page?: number; limit?: number },
    signal?: AbortSignal
  ) {
    const query = new URLSearchParams();
    if (params.q) query.set('q', params.q);
    if (params.status && params.status !== 'all') query.set('status', params.status);
    query.set('page', String(params.page || 1));
    query.set('limit', String(params.limit || 10));
    return apiRequest<PaginatedResponse<BusinessListItem>>(
      `/api/v2/admin/businesses?${query.toString()}`,
      { method: 'GET', signal }
    );
  },

  createBusiness(payload: CreateBusinessPayload, idempotencyKey: string) {
    return apiRequest<{ business: BusinessDetailDTO; replayed: boolean; auditRecorded: boolean }>(
      '/api/v2/admin/businesses',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(payload),
      }
    );
  },

  getBusiness(id: string) {
    return apiRequest<{ business: BusinessDetailDTO }>(`/api/v2/admin/businesses/${id}`, {
      method: 'GET',
    });
  },

  updateProfile(
    id: string,
    company: CompanyDetails & { documentDefaults: DocumentDefaults },
    expectedRevision: number
  ) {
    return apiRequest<{ business: BusinessDetailDTO; auditRecorded: boolean }>(
      `/api/v2/admin/businesses/${id}/profile`,
      {
        method: 'PATCH',
        body: JSON.stringify({ company, expectedRevision }),
      }
    );
  },

  updateOwner(
    id: string,
    data: { name?: string; email?: string },
    expectedRevision: number
  ) {
    return apiRequest<{ business: BusinessDetailDTO; auditRecorded: boolean }>(
      `/api/v2/admin/businesses/${id}/owner`,
      {
        method: 'PATCH',
        body: JSON.stringify({ ...data, expectedRevision }),
      }
    );
  },

  updateStatus(
    id: string,
    status: 'active' | 'suspended',
    reason: string,
    expectedRevision: number
  ) {
    return apiRequest<{ business: BusinessDetailDTO; auditRecorded: boolean }>(
      `/api/v2/admin/businesses/${id}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status, reason, expectedRevision }),
      }
    );
  },

  updateVisibility(id: string, showCompanyProfile: boolean, expectedRevision: number) {
    return apiRequest<{ business: BusinessDetailDTO; auditRecorded: boolean }>(
      `/api/v2/admin/businesses/${id}/visibility`,
      {
        method: 'PATCH',
        body: JSON.stringify({ showCompanyProfile, expectedRevision }),
      }
    );
  },

  resetOwnerPassword(id: string, temporaryPassword: string, expectedRevision: number) {
    return apiRequest<{
      message: string;
      mustChangePassword: boolean;
      revision: number;
      auditRecorded: boolean;
    }>(`/api/v2/admin/businesses/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ temporaryPassword, expectedRevision }),
    });
  },

  uploadAsset(id: string, kind: AssetKind, dataUrl: string) {
    return apiRequest<{
      asset: { id: string; kind: AssetKind; mimeType: string; byteLength: number; reused: boolean };
      revision: number;
      auditRecorded: boolean;
    }>(`/api/v2/admin/businesses/${id}/assets`, {
      method: 'POST',
      body: JSON.stringify({ kind, dataUrl }),
      timeoutMs: 30000,
    });
  },

  listSequences(businessId: string) {
    return apiRequest<{ sequences: DocumentSequenceDTO[] }>(
      `/api/v2/admin/businesses/${businessId}/sequences`,
      { method: 'GET' }
    );
  },

  configureSequence(
    businessId: string,
    documentType: DocumentType,
    body: { prefix: string; startingNumber: number; financialYear?: string; expectedVersion?: number }
  ) {
    return apiRequest<{ sequence: DocumentSequenceDTO; auditRecorded: boolean }>(
      `/api/v2/admin/businesses/${businessId}/sequences/${documentType}`,
      {
        method: 'PUT',
        body: JSON.stringify(body),
      }
    );
  },

  listActivity(
    params: { businessId?: string; action?: ActivityAction | 'all'; page?: number; limit?: number },
    signal?: AbortSignal
  ) {
    const query = new URLSearchParams();
    if (params.businessId) query.set('businessId', params.businessId);
    if (params.action && params.action !== 'all') query.set('action', params.action);
    query.set('page', String(params.page || 1));
    query.set('limit', String(params.limit || 20));
    return apiRequest<PaginatedResponse<ActivityLogItem>>(
      `/api/v2/admin/activity?${query.toString()}`,
      { method: 'GET', signal }
    );
  },
};
