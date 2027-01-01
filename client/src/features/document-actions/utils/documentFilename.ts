import type { DocumentStatus, DocumentType } from '../../invoice-drafts/types';

export interface FilenameInput {
  type: DocumentType;
  status: DocumentStatus;
  /** Official document number — included ONLY when status === 'issued'. */
  documentNumber?: string | null;
  documentDate?: string | null;
  fallbackDate?: string | null;
  revision?: number;
  shortId?: string | null;
}

const TYPE_LABEL: Record<DocumentType, string> = {
  invoice: 'Invoice',
  quotation: 'Quotation',
  challan: 'Challan',
};

function sanitizeSegment(raw: string): string {
  return raw
    .replace(/[\r\n\0-\x1f\x7f]/g, '')
    .replace(/\.\.+/g, '')
    .replace(/[\/\\:*?"<>|]+/g, '-')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-_.]+|[-_.]+$/g, '');
}

/**
 * Mirrors server/src/domain/documents/actions/documentDistribution.ts.
 * Generates a safe, standardized PDF filename free of traversal, CRLF, slashes, and PII.
 */
export function buildSafeDocumentFilename(input: FilenameInput): string {
  const prefix = TYPE_LABEL[input.type] || 'Document';

  let base: string;
  if (input.status === 'issued' && input.documentNumber && input.documentNumber.trim()) {
    const cleanNo = sanitizeSegment(input.documentNumber.trim());
    base = cleanNo ? `${prefix}-${cleanNo}` : `${prefix}-Issued`;
  } else {
    const rawDate = (input.fallbackDate || input.documentDate || '').slice(0, 10);
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : 'undated';
    const parts = [prefix, 'DRAFT', cleanDate];
    if (typeof input.revision === 'number' && Number.isInteger(input.revision) && input.revision >= 0) {
      parts.push(`r${input.revision}`);
    } else if (input.shortId) {
      const cleanId = sanitizeSegment(input.shortId).slice(-6);
      if (cleanId) parts.push(cleanId);
    }
    base = parts.join('-');
  }

  const bounded = sanitizeSegment(base).slice(0, 110) || `${prefix}-Document`;
  return `${bounded}.pdf`;
}

/** Validates an X-BillMitra-Filename header before using it client-side. */
export function sanitizeServerFilename(raw: string | null | undefined, fallback: string): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/\.pdf$/i, '');
  const cleaned = sanitizeSegment(trimmed).slice(0, 110);
  if (!cleaned) return fallback;
  return `${cleaned}.pdf`;
}
