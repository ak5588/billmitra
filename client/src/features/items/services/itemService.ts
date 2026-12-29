import { apiRequest } from '../../../services/api';
import type { ItemType, MasterStatusFilter } from '../../../constants/master';
import type { ItemDTO, ItemInput, ItemListResponse } from '../types';

export interface ListItemsParams {
  page?: number;
  limit?: number;
  q?: string;
  type?: ItemType | 'all';
  status?: MasterStatusFilter;
  signal?: AbortSignal;
}

export const itemService = {
  list(params: ListItemsParams = {}): Promise<ItemListResponse> {
    const sp = new URLSearchParams();
    sp.set('page', String(params.page ?? 1));
    sp.set('limit', String(params.limit ?? 20));
    sp.set('status', params.status ?? 'active');
    if (params.type && params.type !== 'all') {
      sp.set('type', params.type);
    }
    if (params.q?.trim()) {
      sp.set('q', params.q.trim());
    }
    return apiRequest<ItemListResponse>(`/api/v2/items?${sp.toString()}`, {
      signal: params.signal,
    });
  },

  getById(id: string): Promise<{ item: ItemDTO }> {
    return apiRequest<{ item: ItemDTO }>(`/api/v2/items/${encodeURIComponent(id)}`);
  },

  create(input: ItemInput): Promise<{ item: ItemDTO }> {
    return apiRequest<{ item: ItemDTO }>('/api/v2/items', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  update(id: string, input: ItemInput): Promise<{ item: ItemDTO }> {
    return apiRequest<{ item: ItemDTO }>(`/api/v2/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  updateStatus(
    id: string,
    status: 'active' | 'archived',
    expectedRevision: number
  ): Promise<{ item: ItemDTO }> {
    return apiRequest<{ item: ItemDTO }>(`/api/v2/items/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, expectedRevision }),
    });
  },
};
