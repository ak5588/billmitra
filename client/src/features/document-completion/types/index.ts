import type {
  ChallanValuationSummaryDTO,
  DocumentDTO,
  DocumentType,
  InvoiceEditorConfigDTO,
  TaxMode,
} from '../../invoice-drafts/types';

export interface CompletionReviewSummary {
  documentId: string;
  revision: number;
  type: DocumentType;
  taxMode: TaxMode;
  customerName: string;
  lineCount: number;
  grandTotalPaise: number | null;
  challanValuation?: ChallanValuationSummaryDTO | null;
  movementPurposeLabel?: string;
}

export interface CompletionAvailability {
  enabled: boolean;
  reason: string | null;
  sandboxMode: boolean;
}

export interface CompletionResult {
  document: DocumentDTO;
  replayed: boolean;
  status: 'issued' | 'issuance_pending';
}

export type EditorConfigCapabilities = InvoiceEditorConfigDTO['capabilities'];
