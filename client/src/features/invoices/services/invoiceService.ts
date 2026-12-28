import type { Invoice } from '../../../types';
import { apiFetchBlob, apiRequest } from '../../../services/api';

function normalizeInvoice(raw: any): Invoice {
  const items = Array.isArray(raw?.items)
    ? raw.items.map((item: any, index: number) => ({
        id: item?.id || `${raw?._id || 'item'}-${index}`,
        name: item?.name || '',
        quantity: Number(item?.quantity) || 0,
        price: Number(item?.price) || 0,
      }))
    : [];

  return {
    ...raw,
    id: raw?._id || raw?.id,
    items,
  };
}

export const invoiceService = {
  async getAll(): Promise<Invoice[]> {
    const data = await apiRequest<any[]>('/invoice/all', { method: 'GET' });
    return Array.isArray(data) ? data.map(normalizeInvoice) : [];
  },

  async create(invoice: Invoice): Promise<Invoice> {
    const saved = await apiRequest<any>('/invoice/create', {
      method: 'POST',
      body: JSON.stringify(invoice),
      timeoutMs: 30000,
    });
    return normalizeInvoice(saved);
  },

  async update(id: string, invoice: Invoice): Promise<Invoice> {
    const updated = await apiRequest<any>(`/invoice/${id}`, {
      method: 'PUT',
      body: JSON.stringify(invoice),
      timeoutMs: 30000,
    });
    return normalizeInvoice(updated);
  },

  async remove(id: string): Promise<void> {
    await apiRequest<{ message: string }>(`/invoice/${id}`, {
      method: 'DELETE',
    });
  },

  async downloadPdf(id: string, invoiceNumber?: string): Promise<void> {
    const blob = await apiFetchBlob(`/invoice/${id}/pdf`);
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = (invoiceNumber || id).replace(/[^a-zA-Z0-9_-]/g, '_');
    link.href = url;
    link.download = `invoice-${safeName}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};
