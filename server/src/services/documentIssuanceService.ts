import crypto from 'crypto';
import { Types } from 'mongoose';
import { DocumentModel, type IDocument } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { HttpError } from '../utils/httpError';
import {
  calculateDocument,
  CalculationError,
} from '../domain/documents/calculation';
import { calculateChallanValuation } from '../domain/documents/calculation/calculateChallan';
import {
  evaluateIssuanceEligibility,
  resolveControlFromDeps,
} from '../domain/documents/issuance/issuanceControl';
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
 *   Stage A: Independent realIssuanceEnabled gate + templateResolver + tax config + calc.
 *   Stage B: Atomically transition draft -> issuance_pending with durable intent.
 *   Stage C: Read sequence & sequenceVersion FIRST -> read FRESH document state ->
 *            confirm still pending for exact intentId -> atomic CAS reserve against exact sequenceVersion.
 *   Stage D: Atomically transition issuance_pending -> issued with reserved number.
 *   Stage E: Clear pending sequence reservation ONLY on positive durable proof that
 *            this exact document + intentId is issued, matching exact sequenceVersion.
 *
 * Never decrements lastAllocated. Never releases a reservation on timeout.
 * Default production/dev createApp() has realIssuanceEnabled: false and no templateResolver.
 */
export async function issueDocument(params: {
  businessId: string;
  documentId: string;
  idempotencyKey: string;
  expectedRevision?: number;
  expectedType?: IDocument['type'];
  deps?: IssuanceDependencies;
}): Promise<IssueDocumentResult> {
  const { businessId, documentId, idempotencyKey, expectedRevision, expectedType, deps } = params;

  const effectiveControl = resolveControlFromDeps(deps);

  // Global master lock check runs FIRST before any DB write or sequence allocation.
  if (!effectiveControl.realIssuanceEnabled) {
    throw new HttpError(
      503,
      'Real document issuance is disabled. Document engine, template assignment, workflow verification, statutory review, and explicit issuance authorization are required.',
      'REAL_ISSUANCE_DISABLED'
    );
  }

  if (!deps?.templateResolver) {
    throw new HttpError(
      503,
      'No template resolver is configured. Template registry and assignment are required before issuance.',
      'TEMPLATE_RESOLVER_NOT_CONFIGURED'
    );
  }

  await ensureDocumentIndexes();
  const bId = new Types.ObjectId(businessId);
  const dId = new Types.ObjectId(documentId);
  const clockNow = () => (deps.clock ? deps.clock.now() : new Date());

  // Preserve existing invoice fingerprint verbatim for backward compatibility.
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

  // Load current durable document state (scoped by businessId and optional expectedType).
  let doc = await DocumentModel.findOne({
    _id: dId,
    businessId: bId,
    ...(expectedType ? { type: expectedType } : {}),
  }).lean();
  if (!doc) {
    throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
  }

  // Type- and tax-mode-specific issuance gate evaluated against TRUSTED persisted data.
  const eligibility = evaluateIssuanceEligibility(
    effectiveControl,
    doc.type,
    doc.taxContext.taxMode
  );
  if (!eligibility.allowed) {
    throw new HttpError(eligibility.status, eligibility.message, eligibility.code);
  }

  // Already issued: allow idempotent replay ONLY for the matching key + fingerprint.
  if (doc.status === 'issued') {
    if (
      doc.issueIdempotencyKey === idempotencyKey &&
      doc.issueRequestFingerprint === requestFingerprint
    ) {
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

    const isChallan = doc.type === 'challan';
    const isInvoice = doc.type === 'invoice';
    const { business, supplierStateCode, permittedGstRates } = await loadValidatedBusinessTaxConfig(
      businessId,
      isChallan ? 'non_gst' : doc.taxContext.taxMode,
      { strictForIssuance: isInvoice || (!isChallan && doc.taxContext.taxMode === 'gst') }
    );

    const templateResolution = await deps.templateResolver({
      businessId,
      documentType: doc.type,
    });
    if (!templateResolution?.templateVersionId) {
      throw new HttpError(
        409,
        `No approved published ${doc.type} template is assigned for this business.`,
        'TEMPLATE_NOT_ASSIGNED'
      );
    }

    // Type-specific final authoritative calculation (forbids zero quantities at issuance).
    let calculationVersion: string;
    let supplyKind = doc.taxContext.supplyKind;
    let finalTaxMode = doc.taxContext.taxMode;
    let finalPlaceOfSupply = doc.taxContext.placeOfSupplyCode;
    let frozenLines;
    let finalTotals;
    let finalTypeDetails: Record<string, unknown> = { ...(doc.typeDetails || {}) };

    if (isChallan) {
      // Dedicated CHALLAN_VAL_V1 finalization branch — never runs invoice GST or discount logic.
      const td = (doc.typeDetails || {}) as Record<string, unknown>;
      const rawPurpose = typeof td.movementPurpose === 'string' ? td.movementPurpose.trim() : '';
      const validPurposes = new Set(['job_work', 'goods_transfer', 'return', 'other']);
      if (!validPurposes.has(rawPurpose)) {
        throw new HttpError(
          400,
          'Select a valid movement purpose before completing this delivery challan.',
          'VALIDATION_ERROR',
          { 'typeDetails.movementPurpose': 'Movement purpose is required.' }
        );
      }
      if (rawPurpose === 'other' && !String(td.movementPurposeCustom || '').trim()) {
        throw new HttpError(
          400,
          'Specify the custom movement purpose when "Other" is selected.',
          'VALIDATION_ERROR',
          { 'typeDetails.movementPurposeCustom': 'Custom movement purpose is required.' }
        );
      }

      let challanCalc;
      try {
        challanCalc = calculateChallanValuation({
          allowZeroQuantity: false,
          lines: doc.lines.map((l) => ({
            lineId: l.lineId,
            quantity: l.quantity,
            declaredUnitValue: l.declaredUnitValue ?? null,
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

      calculationVersion = challanCalc.calculationVersion;
      finalTaxMode = 'non_gst';
      finalPlaceOfSupply = '';
      supplyKind = null;
      frozenLines = doc.lines.map((line, i) => ({
        ...line,
        quantity: challanCalc.lines[i].quantity,
        unitRate: '0',
        priceIncludesGst: false,
        enteredPriceBasis: 'non_gst' as const,
        taxClassification: 'non_gst' as const,
        gstRate: null,
        discountType: 'none' as const,
        discountValue: null,
        grossAmountPaise: 0,
        discountAmountPaise: 0,
        netEnteredPaise: 0,
        taxableAmountPaise: 0,
        nonTaxableAmountPaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        utgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 0,
        lineTotalPaise: 0,
        declaredUnitValue: challanCalc.lines[i].declaredUnitValue,
        declaredLineValuePaise: challanCalc.lines[i].declaredLineValuePaise,
      }));
      finalTotals = {
        grossAmountPaise: 0,
        discountAmountPaise: 0,
        taxableAmountPaise: 0,
        nonTaxableAmountPaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        utgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 0,
        roundingAdjustmentPaise: 0,
        grandTotalPaise: 0,
        hasMixedPriceBasis: false,
      };
      finalTypeDetails = {
        ...finalTypeDetails,
        valuationStatus: challanCalc.summary.valuationStatus,
        valuedLineCount: challanCalc.summary.valuedLineCount,
        unvaluedLineCount: challanCalc.summary.unvaluedLineCount,
        totalDeclaredValuePaise: challanCalc.summary.totalDeclaredValuePaise,
      };
    } else {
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
      calculationVersion = finalCalc.calculationVersion;
      supplyKind = finalCalc.supplyKind;
      frozenLines = doc.lines.map((line, i) => ({
        ...line,
        ...finalCalc.lines[i],
      }));
      finalTotals = finalCalc.totals;
    }

    const acceptedAt = clockNow();
    const acceptedDate = getIndiaBusinessDate(acceptedAt);
    const fy = getIndianFinancialYear(acceptedDate);
    const sequence = await ensureSequenceDocumentExists(
      businessId,
      doc.type,
      fy.code,
      deps.sequencePrefixOverride?.[doc.type]
    );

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

    await deps.onStage?.('before_intent', { documentId, intentId });

    // Stage B — Atomic conditional transition draft -> issuance_pending
    let acceptedDoc;
    try {
      acceptedDoc = await DocumentModel.findOneAndUpdate(
        { _id: dId, businessId: bId, status: 'draft', revision: expectedRevision },
        {
          $set: {
            status: 'issuance_pending',
            calculationVersion,
            documentDate: acceptedDate,
            financialYear: fy.code,
            issuerSnapshot,
            brandingAssetIds,
            templateVersionId: templateResolution.templateVersionId,
            taxContext: {
              taxMode: finalTaxMode,
              supplierStateCode: isChallan ? '' : supplierStateCode,
              placeOfSupplyCode: finalPlaceOfSupply,
              supplyKind,
            },
            lines: frozenLines,
            totals: finalTotals,
            typeDetails: finalTypeDetails,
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
  const intentId = doc.issuanceState.intentId;
  const fyCode = doc.issuanceState.financialYear;

  await deps.onStage?.('before_reserve', { documentId, intentId });

  // Stage C — Strict fencing order:
  //   1) Read current sequence & sequenceVersion FIRST.
  //   2) Read FRESH durable document state AFTER obtaining sequenceVersion.
  //   3) Confirm document is still issuance_pending for exact intentId.
  //   4) Reserve atomically ONLY against the exact observed sequenceVersion & null pendingReservation.
  //   5) On CAS failure, reload durable state; never pair an older doc read with a refreshed seq version.
  const seq = await ensureSequenceDocumentExists(
    businessId,
    doc.type,
    fyCode,
    deps.sequencePrefixOverride?.[doc.type]
  );
  const observedSeqVersion = seq.sequenceVersion;

  await deps.onStage?.('after_seq_read', { documentId, intentId });

  const freshDoc = await DocumentModel.findOne({ _id: dId, businessId: bId }).lean();
  if (!freshDoc) throw new HttpError(404, 'Document not found.', 'NOT_FOUND');

  await deps.onStage?.('after_fresh_doc_read', { documentId, intentId });

  if (freshDoc.status === 'issued') {
    if (freshDoc.issueIdempotencyKey === idempotencyKey) {
      if (freshDoc.issuanceState?.reservedNumber) {
        await clearSequenceReservationIfFinalized(
          businessId,
          freshDoc.type,
          fyCode,
          documentId,
          freshDoc.issuanceState.intentId,
          freshDoc.issuanceState.reservedNumber
        );
      }
      return {
        document: toDocumentDTO(freshDoc as IDocument & { _id: Types.ObjectId }),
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

  if (
    freshDoc.status !== 'issuance_pending' ||
    !freshDoc.issuanceState ||
    freshDoc.issuanceState.intentId !== intentId
  ) {
    throw new HttpError(
      409,
      'Document issuance state changed concurrently. Reload and retry.',
      'ISSUANCE_STATE_CHANGED'
    );
  }

  let reservedNumber: string | null = freshDoc.issuanceState.reservedNumber;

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

      await deps.onStage?.('before_reserve_cas', { documentId, intentId });

      const updatedSeq = await DocumentSequence.findOneAndUpdate(
        {
          _id: seq._id,
          sequenceVersion: observedSeqVersion,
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
        // CAS failed — reload durable document & sequence state before any further action.
        const reloadedDoc = await DocumentModel.findOne({ _id: dId, businessId: bId }).lean();
        if (reloadedDoc?.status === 'issued') {
          if (reloadedDoc.issueIdempotencyKey === idempotencyKey) {
            return {
              document: toDocumentDTO(reloadedDoc as IDocument & { _id: Types.ObjectId }),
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
        const reloadedSeq = await DocumentSequence.findById(seq._id).lean();
        if (
          reloadedSeq?.pendingReservation?.documentId === documentId &&
          reloadedSeq?.pendingReservation?.intentId === intentId
        ) {
          reservedNumber = reloadedSeq.pendingReservation.number;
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
      // Only clear a mismatched reservation when POSITIVE durable evidence proves THIS EXACT
      // (documentId, intentId) was already finalized with a DIFFERENT documentNumber.
      if (latest.documentNumber !== reservedNumber) {
        await clearSequenceReservationIfSuperseded(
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
  await deps.onStage?.('before_cleanup', { documentId, intentId });

  // Stage E — Clear sequence reservation ONLY after positive durable verification.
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

/**
 * Clears a pending reservation ONLY when positive durable evidence confirms that THIS exact
 * (documentId, intentId) is issued with THIS exact issuedNumber, matching exact sequenceVersion.
 */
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
    'issuanceState.intentId': intentId,
    documentNumber: issuedNumber,
  })
    .select('_id')
    .lean();

  if (!verified) return;

  const currentSeq = await DocumentSequence.findOne({
    businessId: new Types.ObjectId(businessId),
    documentType,
    financialYear,
    series: 'default',
    'pendingReservation.documentId': documentId,
    'pendingReservation.intentId': intentId,
    'pendingReservation.number': issuedNumber,
  })
    .select('_id sequenceVersion')
    .lean();

  if (!currentSeq) return;

  await DocumentSequence.findOneAndUpdate(
    {
      _id: currentSeq._id,
      sequenceVersion: currentSeq.sequenceVersion,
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

/**
 * Clears a mismatched reservation ONLY when positive durable evidence proves THIS exact
 * (documentId, intentId) is already issued under a DIFFERENT number.
 * Never clears solely based on the absence of an issued document holding unusedNumber.
 * Never decrements lastAllocated or reuses unusedNumber.
 */
async function clearSequenceReservationIfSuperseded(
  businessId: string,
  documentType: IDocument['type'],
  financialYear: string,
  documentId: string,
  intentId: string,
  unusedNumber: string
): Promise<void> {
  const supersededEvidence = await DocumentModel.findOne({
    _id: new Types.ObjectId(documentId),
    businessId: new Types.ObjectId(businessId),
    status: 'issued',
    'issuanceState.intentId': intentId,
    documentNumber: { $type: 'string', $ne: unusedNumber },
  })
    .select('_id documentNumber')
    .lean();

  if (!supersededEvidence) {
    // Ambiguous state: preserve reservation and fail closed.
    return;
  }

  const currentSeq = await DocumentSequence.findOne({
    businessId: new Types.ObjectId(businessId),
    documentType,
    financialYear,
    series: 'default',
    'pendingReservation.documentId': documentId,
    'pendingReservation.intentId': intentId,
    'pendingReservation.number': unusedNumber,
  })
    .select('_id sequenceVersion')
    .lean();

  if (!currentSeq) return;

  await DocumentSequence.findOneAndUpdate(
    {
      _id: currentSeq._id,
      sequenceVersion: currentSeq.sequenceVersion,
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
