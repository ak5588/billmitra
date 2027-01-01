import { invoiceDraftService } from '../../invoice-drafts/services/invoiceDraftService';
import type { DocumentType } from '../../invoice-drafts/types';
import type { CompletionResult } from '../types';

export const documentCompletionService = {
  complete(
    documentId: string,
    expectedRevision: number,
    idempotencyKey: string,
    expectedType: DocumentType
  ): Promise<CompletionResult> {
    return invoiceDraftService.issueInvoice(
      documentId,
      expectedRevision,
      idempotencyKey,
      expectedType
    );
  },
};
