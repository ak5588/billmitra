import { invoiceDraftService } from '../../invoice-drafts/services/invoiceDraftService';
import { documentHistoryService } from '../../document-history/services/documentHistoryService';
import type { DocumentActionTarget } from '../types';
import { buildSafeDocumentFilename, sanitizeServerFilename } from '../utils/documentFilename';

export interface FetchedPdfPayload {
  blob: Blob;
  bytes: ArrayBuffer;
  filename: string;
}

export function buildActionCacheKey(target: DocumentActionTarget): string {
  const revPart = target.status === 'issued' ? 'issued' : String(target.revision ?? 0);
  return `${target.id}:${target.status}:${revPart}:${target.type}`;
}

export function isValidPdfBytes(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < 5) return false;
  const header = new Uint8Array(bytes, 0, 5);
  // "%PDF-"
  return (
    header[0] === 0x25 &&
    header[1] === 0x50 &&
    header[2] === 0x44 &&
    header[3] === 0x46 &&
    header[4] === 0x2d
  );
}

export function deriveFallbackFilename(target: DocumentActionTarget): string {
  return buildSafeDocumentFilename({
    type: target.type,
    status: target.status,
    documentNumber: target.status === 'issued' ? target.documentNumber : undefined,
    documentDate: target.documentDate,
    fallbackDate: target.updatedAt ? target.updatedAt.slice(0, 10) : new Date().toISOString().slice(0, 10),
    revision: target.status === 'draft' ? target.revision : undefined,
    shortId: target.id,
  });
}

/**
 * Fetches the authoritative on-demand PDF bytes for an eligible draft or issued document.
 * Always validates the `%PDF-` magic header and derives a safe filename.
 */
export async function fetchDocumentPdf(
  target: DocumentActionTarget,
  signal?: AbortSignal
): Promise<FetchedPdfPayload> {
  if (target.status === 'issuance_pending') {
    throw new Error('Issuance-pending documents cannot be exported or printed while unresolved.');
  }

  const fallbackName = deriveFallbackFilename(target);

  if (target.status === 'issued') {
    const res = await documentHistoryService.fetchHistoricalPdf(target.id, signal, target.type);
    if (!isValidPdfBytes(res.bytes)) {
      throw new Error('Server returned an empty or invalid PDF file.');
    }
    return {
      blob: res.blob,
      bytes: res.bytes,
      filename: sanitizeServerFilename(res.filename, fallbackName),
    };
  }

  if (typeof target.revision !== 'number') {
    throw new Error('Draft revision is required to generate an exact PDF preview.');
  }
  const res = await invoiceDraftService.fetchDraftPreviewPdf(
    target.id,
    target.revision,
    signal,
    target.type
  );
  if (!isValidPdfBytes(res.bytes)) {
    throw new Error('Server returned an empty or invalid PDF file.');
  }
  return {
    blob: res.blob,
    bytes: res.bytes,
    filename: sanitizeServerFilename(res.filename, fallbackName),
  };
}
