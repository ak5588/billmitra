import type { DocumentDTO, DocumentStatus, DocumentType, TaxMode } from '../../invoice-drafts/types';

export type HistoryDateField = 'updatedAt' | 'createdAt' | 'documentDate';
export type HistorySortOrder = 'newest' | 'oldest';

export interface DocumentActionsPolicy {
  view: boolean;
  edit: boolean;
  previewDraft: boolean;
  previewHistorical: boolean;
  print?: boolean;
  download?: boolean;
  share?: boolean;
  duplicate: boolean;
  delete: boolean;
}

export interface DocumentHistoryItemDTO {
  id: string;
  type: DocumentType;
  status: DocumentStatus;
  revision: number;
  documentNumber: string | null;
  documentDate: string | null;
  financialYear: string | null;
  taxMode: TaxMode;
  customerName: string;
  lineCount: number;
  grandTotalPaise: number | null;
  quotationMeta: {
    validityDate: string;
    referenceNumber: string;
  } | null;
  challanMeta: {
    movementPurpose: string;
    movementPurposeCustom: string;
    valuationStatus: 'none' | 'partial' | 'complete';
    valuedLineCount: number;
    unvaluedLineCount: number;
    totalDeclaredValuePaise: number | null;
  } | null;
  createdAt: string;
  updatedAt: string;
  issuedAt: string | null;
  actions: DocumentActionsPolicy;
}

export interface DocumentHistoryResponse {
  items: DocumentHistoryItemDTO[];
  filters: {
    type: 'all' | DocumentType;
    status: 'all' | DocumentStatus;
    dateField: HistoryDateField;
    sort: HistorySortOrder;
    financialYear: string;
    from: string;
    to: string;
  };
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface DocumentDetailsResponse {
  document: DocumentDTO;
  actions: DocumentActionsPolicy;
}

export interface DocumentHistoryQueryParams {
  type: 'all' | DocumentType;
  status: 'all' | DocumentStatus;
  q: string;
  dateField: HistoryDateField;
  from: string;
  to: string;
  financialYear: string;
  sort: HistorySortOrder;
  page: number;
  limit: number;
}

export function getEditorPathForType(type: DocumentType, id: string): string {
  if (type === 'quotation') return `/quotations/${id}/edit`;
  if (type === 'challan') return `/challans/${id}/edit`;
  return `/invoices/${id}/edit`;
}

export function formatChallanPurpose(purpose: string, custom: string): string {
  if (purpose === 'other') return custom.trim() || 'Other';
  const labels: Record<string, string> = {
    job_work: 'Job Work',
    goods_transfer: 'Goods Transfer',
    return: 'Return',
  };
  return labels[purpose] || custom.trim() || '—';
}

export function buildFinancialYearOptions(): Array<{ value: string; label: string }> {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const currentStartYear = month >= 4 ? year : year - 1;
  const options: Array<{ value: string; label: string }> = [];
  for (let i = 0; i < 6; i++) {
    const start = currentStartYear - i;
    const endShort = String((start + 1) % 100).padStart(2, '0');
    const code = `${String(start).slice(-2)}-${endShort}`;
    options.push({ value: code, label: `FY ${start}-${endShort}` });
  }
  return options;
}
