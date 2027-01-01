import type { DocumentType, TaxMode } from '../../invoice-drafts/types';
import type { CompletionAvailability, EditorConfigCapabilities } from '../types';

/**
 * Mirrors server-authoritative issuance control flags strictly for UI display.
 * Actual enforcement always happens server-side on POST /api/v2/documents/:id/issue.
 */
export function resolveCompletionAvailability(
  caps: EditorConfigCapabilities | undefined,
  docType: DocumentType,
  taxMode: TaxMode
): CompletionAvailability {
  const sandboxMode = Boolean(caps?.sandboxMode);
  if (!caps || caps.realIssuanceEnabled !== true) {
    return {
      enabled: false,
      reason:
        'Document completion is currently server-locked until required review and activation approval.',
      sandboxMode,
    };
  }

  const flags = caps.documentIssuance;
  if (!flags) {
    return {
      enabled: false,
      reason: 'Document completion is currently disabled for this workspace.',
      sandboxMode,
    };
  }

  const typeEnabled =
    docType === 'invoice'
      ? taxMode === 'gst'
        ? flags.gstInvoice === true
        : flags.nonGstInvoice === true
      : docType === 'quotation'
        ? flags.quotation === true
        : flags.challan === true;

  if (!typeEnabled) {
    const label =
      docType === 'invoice'
        ? taxMode === 'gst'
          ? 'GST invoice'
          : 'Non-GST invoice'
        : docType === 'quotation'
          ? 'Quotation'
          : 'Delivery challan';
    return {
      enabled: false,
      reason: `${label} completion is currently disabled.`,
      sandboxMode,
    };
  }

  const tplAssigned =
    docType === 'invoice'
      ? caps.invoiceTemplateAssigned
      : docType === 'quotation'
        ? Boolean(caps.quotationTemplateAssigned)
        : Boolean(caps.challanTemplateAssigned);

  if (!tplAssigned) {
    return {
      enabled: false,
      reason: `Ask your administrator to assign a published ${docType} template before completing.`,
      sandboxMode,
    };
  }

  return { enabled: true, reason: null, sandboxMode };
}

export function getCompletionLabels(docType: DocumentType) {
  if (docType === 'quotation') {
    return {
      button: 'Complete Quotation',
      dialogTitle: 'Complete Quotation?',
      noun: 'quotation',
      createNewLabel: 'Create New Quotation',
      createNewPath: '/quotations/new',
    };
  }
  if (docType === 'challan') {
    return {
      button: 'Complete Challan',
      dialogTitle: 'Complete Challan?',
      noun: 'delivery challan',
      createNewLabel: 'Create New Challan',
      createNewPath: '/challans/new',
    };
  }
  return {
    button: 'Complete Invoice',
    dialogTitle: 'Complete Invoice?',
    noun: 'invoice',
    createNewLabel: 'Create New Invoice',
    createNewPath: '/invoices/new',
  };
}
