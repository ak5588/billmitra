import { Types } from 'mongoose';
import { Business } from '../models/Business';
import { DocumentModel, type IDocument } from '../models/Document';
import { HttpError } from '../utils/httpError';
import { buildRenderDocumentDtoFromSnapshot } from '../domain/rendering/dto/renderDocumentDto';
import { resolveCapturedTemplateVersion } from './templateAssignmentService';
import { renderDocumentPdf, resolveSnapshotBrandingImages } from './documentRenderingService';
import { ensureDocumentIndexes, toDocumentDTO } from './documentService';
import type { DocumentDTO, DocumentStatus, DocumentType } from '../types/document';
import type { ValidatedHistoryQuery } from '../validators/documentValidator';

export interface DocumentActionsPolicy {
  view: boolean;
  edit: boolean;
  previewDraft: boolean;
  previewHistorical: boolean;
  print: boolean;
  download: boolean;
  share: boolean;
  duplicate: boolean;
  delete: boolean;
}

export interface DocumentHistoryItemDTO {
  id: string;
  type: DocumentType;
  status: DocumentStatus;
  revision: number;
  /** Present ONLY when status === 'issued'. Never exposes ObjectIds or pending reservations. */
  documentNumber: string | null;
  documentDate: string | null;
  financialYear: string | null;
  taxMode: 'gst' | 'non_gst';
  customerName: string;
  lineCount: number;
  /** Authoritative total for invoice/quotation; strictly null for challans. */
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

/**
 * Authoritative lifecycle-based action policy derived strictly from persisted state.
 * Mirrors server enforcement across update, delete, duplicate, and preview endpoints.
 */
export function deriveDocumentActions(doc: {
  status: DocumentStatus;
  issuanceState?: unknown | null;
}): DocumentActionsPolicy {
  if (doc.status === 'issued') {
    return {
      view: true,
      edit: false,
      previewDraft: false,
      previewHistorical: true,
      print: true,
      download: true,
      share: true,
      duplicate: true,
      delete: false,
    };
  }
  if (doc.status === 'issuance_pending') {
    return {
      view: true,
      edit: false,
      previewDraft: false,
      previewHistorical: false,
      print: false,
      download: false,
      share: false,
      duplicate: false,
      delete: false,
    };
  }
  const hasIntent = Boolean(doc.issuanceState);
  return {
    view: true,
    edit: !hasIntent,
    previewDraft: !hasIntent,
    previewHistorical: false,
    print: !hasIntent,
    download: !hasIntent,
    share: !hasIntent,
    duplicate: !hasIntent,
    delete: !hasIntent,
  };
}

/** Converts an India business date (YYYY-MM-DD) to exact UTC Date at 00:00:00+05:30. */
function indiaStartOfDay(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000+05:30`);
}

/** Returns YYYY-MM-DD for the calendar day immediately after `dateStr`. */
function nextCalendarDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** Computes inclusive India FY date bounds [YYYY-04-01, (YYYY+1)-03-31] from YY-YY. */
function fyCodeToDateBounds(fyCode: string): { start: string; endExclusive: string; endInclusive: string } {
  const [sy] = fyCode.split('-').map(Number);
  const startYear = 2000 + sy;
  return {
    start: `${startYear}-04-01`,
    endInclusive: `${startYear + 1}-03-31`,
    endExclusive: `${startYear + 1}-04-01`,
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeDocumentForDetailResponse(doc: DocumentDTO): DocumentDTO {
  // Never expose internal operational reservation identifiers, idempotency keys, or fingerprints.
  if (!doc.issuanceState) return doc;
  return {
    ...doc,
    issuanceState: {
      intentId: '',
      acceptedRevision: doc.issuanceState.acceptedRevision,
      acceptedDate: doc.issuanceState.acceptedDate,
      financialYear: doc.issuanceState.financialYear,
      sequenceKey: '',
      reservedNumber: null,
      acceptedAt: doc.issuanceState.acceptedAt,
      stage: doc.issuanceState.stage,
    },
  };
}

/**
 * Unified, tenant-scoped, paginated document history across invoice, quotation, and challan.
 * Uses minimal summary projection (never returns full line snapshots, branding binaries,
 * or raw operational issuance internals). Never triggers PDF generation or sequence mutations.
 */
export async function listDocumentHistory(
  businessId: string,
  params: ValidatedHistoryQuery
) {
  await ensureDocumentIndexes();
  const bId = new Types.ObjectId(businessId);
  const filter: Record<string, unknown> = { businessId: bId };

  if (params.type !== 'all') {
    filter.type = params.type;
  }
  if (params.status !== 'all') {
    filter.status = params.status;
  }

  // Search strictly on official documentNumber & immutable customerSnapshot.name.
  if (params.q) {
    const escaped = escapeRegex(params.q);
    filter.$or = [
      { documentNumber: { $regex: escaped, $options: 'i' } },
      { 'customerSnapshot.name': { $regex: escaped, $options: 'i' } },
    ];
  }

  // Date range & financial-year filtering with explicit intersection semantics.
  if (params.dateField === 'documentDate') {
    const hasDocDateFilter = Boolean(params.from || params.to || params.financialYear);
    if (hasDocDateFilter) {
      // Strictly exclude drafts/pending docs — never substitute createdAt as official issuance date.
      filter.status = params.status === 'all' ? 'issued' : params.status;
      const dateCond: Record<string, string> = {};
      if (params.from) dateCond.$gte = params.from;
      if (params.to) dateCond.$lte = params.to;
      if (Object.keys(dateCond).length > 0) {
        filter.documentDate = dateCond;
      } else {
        filter.documentDate = { $type: 'string', $gt: '' };
      }
      if (params.financialYear) {
        filter.financialYear = params.financialYear;
      }
    } else {
      filter.documentDate = { $type: 'string', $gt: '' };
    }
  } else {
    const fieldName = params.dateField; // 'updatedAt' | 'createdAt'
    let startBound: Date | null = null;
    let endExclusiveBound: Date | null = null;

    if (params.from) {
      startBound = indiaStartOfDay(params.from);
    }
    if (params.to) {
      endExclusiveBound = indiaStartOfDay(nextCalendarDate(params.to));
    }
    if (params.financialYear) {
      const fyBounds = fyCodeToDateBounds(params.financialYear);
      const fyStart = indiaStartOfDay(fyBounds.start);
      const fyEndExcl = indiaStartOfDay(fyBounds.endExclusive);
      startBound = startBound && startBound > fyStart ? startBound : fyStart;
      endExclusiveBound =
        endExclusiveBound && endExclusiveBound < fyEndExcl ? endExclusiveBound : fyEndExcl;
    }

    if (startBound || endExclusiveBound) {
      const rangeCond: Record<string, Date> = {};
      if (startBound) rangeCond.$gte = startBound;
      if (endExclusiveBound) rangeCond.$lt = endExclusiveBound;
      filter[fieldName] = rangeCond;
    }
  }

  const sortDir: 1 | -1 = params.sort === 'oldest' ? 1 : -1;
  const sortSpec: Record<string, 1 | -1> =
    params.dateField === 'documentDate'
      ? { documentDate: sortDir, _id: sortDir }
      : params.dateField === 'createdAt'
        ? { createdAt: sortDir, _id: sortDir }
        : { updatedAt: sortDir, _id: sortDir };

  const skip = (params.page - 1) * params.limit;

  const [rows, total] = await Promise.all([
    DocumentModel.find(filter)
      .select(
        'type status revision documentNumber documentDate financialYear taxContext.taxMode customerSnapshot.name totals.grandTotalPaise typeDetails issuanceState.stage createdAt updatedAt issuedAt lines.lineId'
      )
      .sort(sortSpec)
      .skip(skip)
      .limit(params.limit)
      .lean(),
    DocumentModel.countDocuments(filter),
  ]);

  const items: DocumentHistoryItemDTO[] = rows.map((row) => {
    const isIssued = row.status === 'issued';
    const td = (row.typeDetails || {}) as Record<string, unknown>;
    const valStatus =
      td.valuationStatus === 'complete' || td.valuationStatus === 'partial' || td.valuationStatus === 'none'
        ? td.valuationStatus
        : 'none';

    return {
      id: row._id.toString(),
      type: row.type,
      status: row.status,
      revision: row.revision,
      documentNumber: isIssued ? (row.documentNumber || null) : null,
      documentDate: isIssued ? (row.documentDate || null) : null,
      financialYear: isIssued ? (row.financialYear || null) : null,
      taxMode: row.taxContext?.taxMode || 'non_gst',
      customerName: row.customerSnapshot?.name || '',
      lineCount: Array.isArray(row.lines) ? row.lines.length : 0,
      grandTotalPaise: row.type === 'challan' ? null : (row.totals?.grandTotalPaise ?? 0),
      quotationMeta:
        row.type === 'quotation'
          ? {
              validityDate: typeof td.validityDate === 'string' ? td.validityDate : '',
              referenceNumber: typeof td.referenceNumber === 'string' ? td.referenceNumber : '',
            }
          : null,
      challanMeta:
        row.type === 'challan'
          ? {
              movementPurpose: typeof td.movementPurpose === 'string' ? td.movementPurpose : '',
              movementPurposeCustom:
                typeof td.movementPurposeCustom === 'string' ? td.movementPurposeCustom : '',
              valuationStatus: valStatus,
              valuedLineCount: typeof td.valuedLineCount === 'number' ? td.valuedLineCount : 0,
              unvaluedLineCount: typeof td.unvaluedLineCount === 'number' ? td.unvaluedLineCount : 0,
              totalDeclaredValuePaise:
                typeof td.totalDeclaredValuePaise === 'number' ? td.totalDeclaredValuePaise : null,
            }
          : null,
      createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : '',
      updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : '',
      issuedAt: isIssued && row.issuedAt ? new Date(row.issuedAt).toISOString() : null,
      actions: deriveDocumentActions({ status: row.status, issuanceState: row.issuanceState }),
    };
  });

  return {
    items,
    filters: {
      type: params.type,
      status: params.status,
      dateField: params.dateField,
      sort: params.sort,
      financialYear: params.financialYear,
      from: params.from,
      to: params.to,
    },
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

/**
 * Returns authoritative read-only details + lifecycle action policy for one tenant-scoped document.
 */
export async function getDocumentDetailWithActions(
  businessId: string,
  documentId: string,
  expectedType?: DocumentType
): Promise<{ document: DocumentDTO; actions: DocumentActionsPolicy }> {
  const doc = await DocumentModel.findOne({
    _id: new Types.ObjectId(documentId),
    businessId: new Types.ObjectId(businessId),
    ...(expectedType ? { type: expectedType } : {}),
  }).lean();

  if (!doc) {
    throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
  }

  const dto = sanitizeDocumentForDetailResponse(
    toDocumentDTO(doc as IDocument & { _id: Types.ObjectId })
  );
  const actions = deriveDocumentActions({ status: doc.status, issuanceState: doc.issuanceState });
  return { document: dto, actions };
}

/**
 * Generates an on-demand historical PDF strictly for genuinely ISSUED documents.
 * Uses ONLY captured snapshots, captured templateVersionId (incl. retired versions),
 * and captured tenant-scoped immutable brandingAssetIds.
 * NEVER substitutes current master/company/template data, NEVER persists PDFs,
 * and NEVER allocates or mutates sequences.
 */
export async function renderHistoricalDocumentPdf(params: {
  businessId: string;
  documentId: string;
  expectedType?: DocumentType;
  sandboxMode?: boolean;
}): Promise<{
  buffer: Buffer;
  pageCount: number;
  byteLength: number;
  type: DocumentType;
  documentNumber: string;
  templateVersion: string;
}> {
  const bId = new Types.ObjectId(params.businessId);
  const dId = new Types.ObjectId(params.documentId);

  const business = await Business.findById(bId).select('status').lean();
  if (!business || business.status !== 'active') {
    throw new HttpError(403, 'Business account is not active.', 'BUSINESS_NOT_ACTIVE');
  }

  const doc = await DocumentModel.findOne({
    _id: dId,
    businessId: bId,
    ...(params.expectedType ? { type: params.expectedType } : {}),
  }).lean();

  if (!doc) {
    throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
  }
  if (doc.status === 'draft') {
    throw new HttpError(
      409,
      'Draft documents cannot be rendered through the historical issued-document endpoint. Use draft preview instead.',
      'DOCUMENT_NOT_ISSUED'
    );
  }
  if (doc.status === 'issuance_pending') {
    throw new HttpError(
      409,
      'Issuance-pending documents cannot be rendered as issued historical documents.',
      'DOCUMENT_ISSUANCE_PENDING'
    );
  }

  // Validate required captured historical snapshot completeness — fail closed, never fabricate!
  const hasValidDocDate = (() => {
    if (typeof doc.documentDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(doc.documentDate)) {
      return false;
    }
    const [y, m, d] = doc.documentDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  })();

  const missingBase =
    !doc.documentNumber ||
    !hasValidDocDate ||
    !doc.financialYear ||
    !/^\d{2}-\d{2}$/.test(doc.financialYear) ||
    !doc.issuerSnapshot ||
    !doc.issuerSnapshot.companyName ||
    !doc.customerSnapshot ||
    typeof doc.customerSnapshot !== 'object' ||
    !Array.isArray(doc.lines) ||
    doc.lines.length === 0 ||
    !doc.templateVersionId ||
    !doc.calculationVersion ||
    !doc.totals;

  const missingTypeSpecific =
    doc.type === 'challan'
      ? doc.calculationVersion !== 'CHALLAN_VAL_V1'
      : doc.calculationVersion !== 'INR_LINE_V1' ||
        typeof doc.totals?.grandTotalPaise !== 'number' ||
        !Number.isSafeInteger(doc.totals.grandTotalPaise) ||
        doc.totals.grandTotalPaise < 0 ||
        (doc.taxContext?.taxMode === 'gst' &&
          (!doc.issuerSnapshot?.gstin ||
            !doc.taxContext?.placeOfSupplyCode ||
            !doc.taxContext?.supplyKind));

  if (missingBase || missingTypeSpecific || !doc.documentNumber || !doc.templateVersionId) {
    throw new HttpError(
      409,
      'Historical snapshot is incomplete or incompatible for this issued document. Original record preserved without fabrication.',
      'HISTORICAL_SNAPSHOT_INCOMPLETE'
    );
  }

  const capturedDocNumber = doc.documentNumber;
  const capturedTemplateVersionId = doc.templateVersionId;

  const template = await resolveCapturedTemplateVersion(capturedTemplateVersionId);
  if (template.documentType !== doc.type) {
    throw new HttpError(
      409,
      'Captured template version does not match the stored document type.',
      'TEMPLATE_TYPE_MISMATCH'
    );
  }

  const branding = await resolveSnapshotBrandingImages(params.businessId, doc.brandingAssetIds || {
    logoAssetId: null,
    signatureAssetId: null,
    stampAssetId: null,
    paymentQrAssetId: null,
  });

  const docDto = toDocumentDTO(doc as IDocument & { _id: Types.ObjectId });
  const renderDto = buildRenderDocumentDtoFromSnapshot({
    document: docDto,
    branding,
    templateIdentity: {
      templateKey: template.templateKey,
      versionNumber: template.versionNumber,
      rendererKey: template.rendererKey,
      rendererVersion: template.rendererVersion,
    },
  });
  if (params.sandboxMode) {
    renderDto.isSandboxTest = true;
    renderDto.sandboxBannerText = 'TEST DOCUMENT — NOT FOR BUSINESS USE';
  }

  const rendered = await renderDocumentPdf({ dto: renderDto, config: template.config });
  return {
    ...rendered,
    type: doc.type,
    documentNumber: capturedDocNumber,
    templateVersion: `${template.templateKey}@v${template.versionNumber}`,
  };
}
