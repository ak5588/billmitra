import crypto from 'crypto';
import { Types } from 'mongoose';
import { DocumentModel, type IDocument } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { HttpError } from '../utils/httpError';
import {
  calculateDocument,
  CalculationError,
} from '../domain/documents/calculation';
import {
  formatDocumentNumber,
  getIndiaBusinessDate,
  getIndianFinancialYear,
  MAX_SEQUENCE_NUMBER,
} from '../domain/documents/numbering/financialYear';
import { computeCanonicalFingerprint } from '../domain/documents/validation/canonicalFingerprint';
import {
  buildIssuerSnapshot,
  ensureDocumentIndexes,
  loadValidatedBusinessTaxConfig,
  toDocumentDTO,
} from './documentService';
import { ensureSequenceDocumentExists } from './documentSequenceService';
import type { DocumentDTO, IssuanceDependencies } from '../types/document';

export interface IssueDocumentResult {
  document: DocumentDTO;
  replayed: boolean;
  status: 'issued' | 'issuance_pending';
}

/**
 * Standalone-MongoDB-safe 5-stage recoverable document issuance state machine:
 *   Stage A: Validate prerequisites, template gate, tax config, calculate & freeze snapshots.
 *   Stage B: Atomically transition draft -> issuance_pending with durable intent.
 *   Stage C: Atomically reserve next FY number with sequenceVersion fencing CAS.
 *   Stage D: Atomically transition issuance_pending -> issued with reserved number.
 *   Stage E: Clear pending sequence reservation ONLY after confirming issued document matches.
 *
 * Production default has NO templateResolver -> fails closed with 503 ISSUANCE_NOT_AVAILABLE.
 * Test-only resolver/clock/failure injector is NEVER reachable from HTTP requests.
 */
export async function issueDocument(params: {
  businessId: string;
  documentId: string;
  idempotencyKey: string;
  expectedRevision?: number;
  deps?: IssuanceDependencies;
}): Promise<IssueDocumentResult> {
  const { businessId, documentId, idempotencyKey, expectedRevision, deps } = params;

  // Feature gate: real issuance requires Phase 6 template assignment & resolver.
  if (!deps?.templateResolver) {
    throw new HttpError(
      503,
      'Document issuance is disabled until Phase 6 template assignment and statutory review are completed.',
      'ISSUANCE_NOT_AVAILABLE'
    );
  }

  await ensureDocumentIndexes();
  const bId = new Types.ObjectId(businessId);
  const dId = new Types.ObjectId(documentId);
  const clockNow = () => (deps.clock ? deps.clock.now() : new Date());

  const requestFingerprint = computeCanonicalFingerprint({
    operation: 'issue_document',
    businessId,
    documentId,
  });

  // Check if this idempotency key is already bound to a DIFFERENT document in this business.
  const docByKey = await DocumentModel.findOne({
    businessId: bId,
    issueIdempotencyKey: idempotencyKey,
  })
    .select('_id issueRequestFingerprint')
    .lean();

  if (docByKey && docByKey._id.toString() !== documentId) {
    throw new HttpError(
      409,
      'Idempotency-Key was already used for a different document issuance.',
      'IDEMPOTENCY_CONFLICT'
    );
  }

  // Load current durable document state.
  let doc = await DocumentModel.findOne({ _id: dId, businessId: bId }).lean();
  if (!doc) {
    throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
  }

  if (doc.type !== 'invoice') {
    throw new HttpError(
      403,
      `Issuance for document type "${doc.type}" is not enabled in Phase 5.`,
      'DOCUMENT_TYPE_NOT_ENABLED'
    );
  }

  // If already issued: allow idempotent replay ONLY for the matching key + fingerprint.
  if (doc.status === 'issued') {
    if (
      doc.issueIdempotencyKey === idempotencyKey &&
      doc.issueRequestFingerprint === requestFingerprint
    ) {
      // Ensure Stage E cleanup completed if a previous crash happened after finalize.
      if (doc.issuanceState?.reservedNumber) {
        await clearSequenceReservationIfFinalized(
          businessId,
          doc.type,
          doc.issuanceState.financialYear,
          documentId,
          doc.issuanceState.intentId,
          doc.issuanceState.reservedNumber
        );
      }
      return {
        document: toDocumentDTO(doc as IDocument & { _id: Types.ObjectId }),
        replayed: true,
        status: 'issued',
      };
    }
    throw new HttpError(
      409,
      'This document has already been issued and cannot be issued again.',
      'DOCUMENT_ALREADY_ISSUED'
    );
  }

  // Stage A & B: If still in draft, validate prerequisites & persist durable issuance intent.
  if (doc.status === 'draft') {
    if (expectedRevision === undefined) {
      throw new HttpError(
        400,
        'expectedRevision is required to start document issuance.',
        'VALIDATION_ERROR'
      );
    }
    if (doc.revision !== expectedRevision) {
      throw new HttpError(
        409,
        'This draft was modified by another request. Reload before issuing.',
        'REVISION_CONFLICT'
      );
    }

    if (!doc.lines || doc.lines.length === 0) {
      throw new HttpError(400, 'At least one line item is required to issue a document.', 'EMPTY_LINES');
    }
    if (!doc.customerSnapshot?.name?.trim()) {
      throw new HttpError(
        400,
        'Recipient name is required before issuing a document.',
        'RECIPIENT_REQUIRED'
      );
    }

    const { business, supplierStateCode, permittedGstRates } = await loadValidatedBusinessTaxConfig(
      businessId,
      doc.taxContext.taxMode,
      { strictForIssuance: true }
    );

    const templateResolution = await deps.templateResolver({
      businessId,
      documentType: doc.type,
    });
    if (!templateResolution?.templateVersionId) {
      throw new HttpError(
        409,
        'No approved published template is assigned for this document type.',
        'TEMPLATE_NOT_ASSIGNED'
      );
    }

    // Recompute authoritative final totals (forbids zero quantities at issuance).
    let finalCalc;
    try {
      finalCalc = calculateDocument({
        taxMode: doc.taxContext.taxMode,
        supplierStateCode,
        placeOfSupplyCode: doc.taxContext.placeOfSupplyCode,
        permittedGstRates,
        allowZeroQuantity: false,
        lines: doc.lines.map((l) => ({
          lineId: l.lineId,
          quantity: l.quantity,
          unitRate: l.unitRate,
          discount: { type: l.discountType, value: l.discountValue },
          taxClassification: l.taxClassification,
          priceIncludesGst: l.priceIncludesGst,
          gstRate: l.gstRate,
        })),
      });
    } catch (err) {
      if (err instanceof CalculationError) {
        throw new HttpError(
          400,
          err.message,
          err.code,
          err.field ? { [err.field]: err.message } : undefined
        );
      }
      throw err;
    }

    const acceptedAt = clockNow();
    const acceptedDate = getIndiaBusinessDate(acceptedAt);
    const fy = getIndianFinancialYear(acceptedDate);
    const sequence = await ensureSequenceDocumentExists(businessId, doc.type, fy.code);

    if (sequence.lastAllocated >= MAX_SEQUENCE_NUMBER && !sequence.pendingReservation) {
      throw new HttpError(
        409,
        `Sequence capacity (${MAX_SEQUENCE_NUMBER}) exhausted for FY ${fy.code}.`,
        'SEQUENCE_EXHAUSTED'
      );
    }

    const { issuerSnapshot, brandingAssetIds } = buildIssuerSnapshot(business);
    const intentId = crypto.randomUUID();
    const sequenceKey = `${doc.type}:${fy.code}:default`;

    const frozenLines = doc.lines.map((line, i) => ({
      ...line,
      ...finalCalc.lines[i],
    }));

    await deps.onStage?.('before_intent', { documentId, intentId });

    // Stage B — Atomic conditional transition draft -> issuance_pending
    let acceptedDoc;
    try {
      acceptedDoc = await DocumentModel.findOneAndUpdate(
        { _id: dId, businessId: bId, status: 'draft', revision: expectedRevision },
        {
          $set: {
            status: 'issuance_pending',
            calculationVersion: finalCalc.calculationVersion,
            documentDate: acceptedDate,
            financialYear: fy.code,
            issuerSnapshot,
            brandingAssetIds,
            templateVersionId: templateResolution.templateVersionId,
            taxContext: {
              taxMode: doc.taxContext.taxMode,
              supplierStateCode,
              placeOfSupplyCode: doc.taxContext.placeOfSupplyCode,
              supplyKind: finalCalc.supplyKind,
            },
            lines: frozenLines,
            totals: finalCalc.totals,
            issueIdempotencyKey: idempotencyKey,
            issueRequestFingerprint: requestFingerprint,
            issuanceState: {
              intentId,
              acceptedRevision: expectedRevision,
              acceptedDate,
              financialYear: fy.code,
              sequenceKey,
              reservedNumber: null,
              idempotencyKey,
              requestFingerprint,
              acceptedAt,
              stage: 'intent_saved',
            },
          },
          $inc: { revision: 1 },
        },
        { new: true, runValidators: true }
      ).lean();
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new HttpError(
          409,
          'Idempotency-Key conflict during issuance acceptance.',
          'IDEMPOTENCY_CONFLICT'
        );
      }
      throw err;
    }

    if (!acceptedDoc) {
      const latest = await DocumentModel.findOne({ _id: dId, businessId: bId }).lean();
      if (!latest) throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
      if (latest.issueIdempotencyKey === idempotencyKey) {
        doc = latest;
      } else if (latest.status === 'issuance_pending') {
        throw new HttpError(
          409,
          'Another issuance operation is already in progress for this document.',
          'ISSUANCE_ALREADY_PENDING'
        );
      } else if (latest.status === 'issued') {
        throw new HttpError(
          409,
          'This document has already been issued.',
          'DOCUMENT_ALREADY_ISSUED'
        );
      } else {
        throw new HttpError(
          409,
          'This draft was modified by another request. Reload before issuing.',
          'REVISION_CONFLICT'
        );
      }
    } else {
      doc = acceptedDoc;
    }

    await deps.onStage?.('after_intent', {
      documentId,
      intentId: doc.issuanceState?.intentId,
    });
  }

  // From here onward, doc is either issuance_pending (matching key) or issued (race winner).
  if (doc.status === 'issued') {
    if (doc.issueIdempotencyKey === idempotencyKey) {
      return {
        document: toDocumentDTO(doc as IDocument & { _id: Types.ObjectId }),
        replayed: true,
        status: 'issued',
      };
    }
    throw new HttpError(
      409,
      'This document has already been issued with a different request.',
      'DOCUMENT_ALREADY_ISSUED'
    );
  }

  if (!doc.issuanceState) {
    throw new HttpError(
      500,
      'Document is in issuance_pending without durable intent metadata.',
      'CORRUPT_ISSUANCE_STATE'
    );
  }

  if (doc.issuanceState.idempotencyKey !== idempotencyKey) {
    throw new HttpError(
      409,
      'An issuance operation with a different Idempotency-Key is already pending for this document.',
      'ISSUANCE_ALREADY_PENDING'
    );
  }

  // Recovery ALWAYS uses the frozen accepted financialYear & intentId — never current clock/masters!
  const intent = doc.issuanceState;
  const intentId = intent.intentId;
  const fyCode = intent.financialYear;

  await deps.onStage?.('before_reserve', { documentId, intentId });

  // Stage C — Reserve number in DocumentSequence with sequenceVersion fencing CAS.
  const seq = await ensureSequenceDocumentExists(businessId, doc.type, fyCode);
  let reservedNumber: string | null = intent.reservedNumber;

  if (!reservedNumber) {
    if (seq.pendingReservation) {
      if (
        seq.pendingReservation.documentId === documentId &&
        seq.pendingReservation.intentId === intentId
      ) {
        // Recover our own previously committed reservation!
        reservedNumber = seq.pendingReservation.number;
      } else {
        throw new HttpError(
          409,
          'Another document has an unresolved reservation on this sequence. Retry recovery for that operation first.',
          'SEQUENCE_BUSY_PENDING_RECOVERY'
        );
      }
    } else {
      // Stale-worker guard: re-check document status RIGHT before sequence CAS.
      const recheckDoc = await DocumentModel.findOne({ _id: dId, businessId: bId })
        .select('status documentNumber issueIdempotencyKey')
        .lean();
      if (!recheckDoc) throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
      if (recheckDoc.status === 'issued') {
        const fullIssued = await DocumentModel.findOne({ _id: dId, businessId: bId }).lean();
        return {
          document: toDocumentDTO(fullIssued as IDocument & { _id: Types.ObjectId }),
          replayed: true,
          status: 'issued',
        };
      }

      const nextSeq = seq.lastAllocated + 1;
      if (nextSeq > MAX_SEQUENCE_NUMBER) {
        throw new HttpError(
          409,
          `Sequence capacity (${MAX_SEQUENCE_NUMBER}) exhausted for FY ${fyCode}.`,
          'SEQUENCE_EXHAUSTED'
        );
      }

      const candidateNumber = formatDocumentNumber(seq.prefix, seq.financialYear, nextSeq);
      const reservedAt = clockNow();

      const updatedSeq = await DocumentSequence.findOneAndUpdate(
        {
          _id: seq._id,
          sequenceVersion: seq.sequenceVersion,
          pendingReservation: null,
          lastAllocated: seq.lastAllocated,
        },
        {
          $set: {
            configLocked: true,
            pendingReservation: {
              documentId,
              intentId,
              number: candidateNumber,
              sequenceNumber: nextSeq,
              financialYear: seq.financialYear,
              reservedAt,
            },
          },
          $inc: {
            lastAllocated: 1,
            sequenceVersion: 1,
          },
        },
        { new: true }
      ).lean();

      if (!updatedSeq) {
        // CAS lost — either another worker reserved for THIS intent, finalized it, or grabbed sequence.
        const latestDoc = await DocumentModel.findOne({ _id: dId, businessId: bId }).lean();
        if (latestDoc?.status === 'issued') {
          return {
            document: toDocumentDTO(latestDoc as IDocument & { _id: Types.ObjectId }),
            replayed: true,
            status: 'issued',
          };
        }
        const latestSeq = await DocumentSequence.findById(seq._id).lean();
        if (
          latestSeq?.pendingReservation?.documentId === documentId &&
          latestSeq?.pendingReservation?.intentId === intentId
        ) {
          reservedNumber = latestSeq.pendingReservation.number;
        } else {
          throw new HttpError(
            409,
            'Sequence is busy due to a concurrent issuance operation. Please retry.',
            'SEQUENCE_BUSY_PENDING_RECOVERY'
          );
        }
      } else {
        reservedNumber = candidateNumber;
      }
    }

    // Record reserved number on document intent (durable recovery marker).
    await DocumentModel.findOneAndUpdate(
      {
        _id: dId,
        businessId: bId,
        status: 'issuance_pending',
        'issuanceState.intentId': intentId,
      },
      {
        $set: {
          'issuanceState.reservedNumber': reservedNumber,
          'issuanceState.stage': 'number_reserved',
        },
      }
    );
  }

  await deps.onStage?.('after_reserve', { documentId, intentId });
  await deps.onStage?.('before_finalize', { documentId, intentId });

  // Stage D — Atomically finalize document issuance_pending -> issued.
  const issuedAt = clockNow();
  const finalized = await DocumentModel.findOneAndUpdate(
    {
      _id: dId,
      businessId: bId,
      status: 'issuance_pending',
      'issuanceState.intentId': intentId,
    },
    {
      $set: {
        status: 'issued',
        documentNumber: reservedNumber,
        issuedAt,
        'issuanceState.reservedNumber': reservedNumber,
        'issuanceState.stage': 'finalized',
      },
      $inc: { revision: 1 },
    },
    { new: true, runValidators: true }
  ).lean();

  let finalDoc: (IDocument & { _id: Types.ObjectId }) | null = finalized as
    | (IDocument & { _id: Types.ObjectId })
    | null;

  if (!finalDoc) {
    const latest = await DocumentModel.findOne({ _id: dId, businessId: bId }).lean();
    if (latest?.status === 'issued') {
      finalDoc = latest as IDocument & { _id: Types.ObjectId };
      // Edge-case reconciliation: if a stale worker erroneously reserved a DIFFERENT number
      // after another worker already finalized this document, release only that unused slot
      // without decrementing lastAllocated (preserves safe gap, zero duplicate issuance).
      if (latest.documentNumber !== reservedNumber) {
        await clearSequenceReservationIfUnused(
          businessId,
          doc.type,
          fyCode,
          documentId,
          intentId,
          reservedNumber
        );
      }
    } else {
      throw new HttpError(
        409,
        'Issuance finalization could not complete. Retry to resume recovery.',
        'ISSUANCE_PENDING_RETRY'
      );
    }
  }

  await deps.onStage?.('after_finalize', { documentId, intentId });

  // Stage E — Clear sequence reservation ONLY after confirming document is issued with this number.
  await clearSequenceReservationIfFinalized(
    businessId,
    finalDoc.type,
    fyCode,
    documentId,
    intentId,
    finalDoc.documentNumber!
  );

  await deps.onStage?.('after_cleanup', { documentId, intentId });
  await deps.onStage?.('before_response', { documentId, intentId });

  return {
    document: toDocumentDTO(finalDoc),
    replayed: false,
    status: 'issued',
  };
}

async function clearSequenceReservationIfFinalized(
  businessId: string,
  documentType: IDocument['type'],
  financialYear: string,
  documentId: string,
  intentId: string,
  issuedNumber: string
): Promise<void> {
  const verified = await DocumentModel.findOne({
    _id: new Types.ObjectId(documentId),
    businessId: new Types.ObjectId(businessId),
    status: 'issued',
    documentNumber: issuedNumber,
  })
    .select('_id')
    .lean();

  if (!verified) return;

  await DocumentSequence.findOneAndUpdate(
    {
      businessId: new Types.ObjectId(businessId),
      documentType,
      financialYear,
      series: 'default',
      'pendingReservation.documentId': documentId,
      'pendingReservation.intentId': intentId,
      'pendingReservation.number': issuedNumber,
    },
    {
      $set: { pendingReservation: null },
      $inc: { sequenceVersion: 1 },
    }
  );
}

async function clearSequenceReservationIfUnused(
  businessId: string,
  documentType: IDocument['type'],
  financialYear: string,
  documentId: string,
  intentId: string,
  unusedNumber: string
): Promise<void> {
  const conflict = await DocumentModel.findOne({
    businessId: new Types.ObjectId(businessId),
    type: documentType,
    documentNumber: unusedNumber,
  })
    .select('_id')
    .lean();

  if (conflict) return;

  await DocumentSequence.findOneAndUpdate(
    {
      businessId: new Types.ObjectId(businessId),
      documentType,
      financialYear,
      series: 'default',
      'pendingReservation.documentId': documentId,
      'pendingReservation.intentId': intentId,
      'pendingReservation.number': unusedNumber,
    },
    {
      $set: { pendingReservation: null },
      $inc: { sequenceVersion: 1 },
    }
  );
}
