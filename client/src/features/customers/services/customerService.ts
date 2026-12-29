import { apiRequest } from '../../../services/api';
import type { MasterStatusFilter } from '../../../constants/master';
import type { CustomerDTO, CustomerInput, CustomerListResponse } from '../types';

export interface ListCustomersParams {
  page?: number;
  limit?: number;
  q?: string;
  status?: MasterStatusFilter;
  signal?: AbortSignal;
}

export const customerService = {
  list(params: ListCustomersParams = {}): Promise<CustomerListResponse> {
    const sp = new URLSearchParams();
    sp.set('page', String(params.page ?? 1));
    sp.set('limit', String(params.limit ?? 20));
    sp.set('status', params.status ?? 'active');
    if (params.q?.trim()) {
      sp.set('q', params.q.trim());
    }
    return apiRequest<CustomerListResponse>(`/api/v2/customers?${sp.toString()}`, {
      signal: params.signal,
    });
  },

  getById(id: string): Promise<{ customer: CustomerDTO }> {
    return apiRequest<{ customer: CustomerDTO }>(`/api/v2/customers/${encodeURIComponent(id)}`);
  },

  create(input: CustomerInput): Promise<{ customer: CustomerDTO }> {
    return apiRequest<{ customer: CustomerDTO }>('/api/v2/customers', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  update(id: string, input: CustomerInput): Promise<{ customer: CustomerDTO }> {
    return apiRequest<{ customer: CustomerDTO }>(`/api/v2/customers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  updateStatus(
    id: string,
    status: 'active' | 'archived',
    expectedRevision: number
  ): Promise<{ customer: CustomerDTO }> {
    return apiRequest<{ customer: CustomerDTO }>(
      `/api/v2/customers/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status, expectedRevision }),
      }
    );
  },
};
