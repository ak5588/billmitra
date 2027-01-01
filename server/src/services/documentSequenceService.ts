import mongoose, { Types } from 'mongoose';
import { Business } from '../models/Business';
import { DocumentSequence, type IDocumentSequence } from '../models/DocumentSequence';
import { HttpError } from '../utils/httpError';
import { recordActivity } from './activityService';
import {
  formatDocumentNumber,
  getIndiaBusinessDate,
  getIndianFinancialYear,
  MAX_SEQUENCE_NUMBER,
} from '../domain/documents/numbering/financialYear';
import type { DocumentType } from '../types/document';

let lastIndexedDbName: string | null = null;

export async function ensureSequenceIndexes(): Promise<void> {
  const currentDb = mongoose.connection.db?.databaseName || null;
  if (!currentDb || lastIndexedDbName === currentDb) return;
  await DocumentSequence.createIndexes();
  lastIndexedDbName = currentDb;
}

export function defaultPrefixForType(docType: DocumentType): string {
  if (docType === 'quotation') return 'QT';
  if (docType === 'challan') return 'DC';
  return 'INV';
}

function serializeSequence(seq: IDocumentSequence & { _id: Types.ObjectId }) {
  return {
    id: seq._id.toString(),
    businessId: seq.businessId.toString(),
    documentType: seq.documentType,
    financialYear: seq.financialYear,
    series: seq.series,
    prefix: seq.prefix,
    startingNumber: seq.startingNumber,
    lastAllocated: seq.lastAllocated,
    nextPreview:
      seq.lastAllocated < MAX_SEQUENCE_NUMBER
        ? formatDocumentNumber(seq.prefix, seq.financialYear, seq.lastAllocated + 1)
        : null,
    sequenceVersion: seq.sequenceVersion,
    configLocked: Boolean(seq.configLocked),
    hasPendingReservation: Boolean(seq.pendingReservation),
    createdAt: seq.createdAt ? new Date(seq.createdAt).toISOString() : '',
    updatedAt: seq.updatedAt ? new Date(seq.updatedAt).toISOString() : '',
  };
}

export async function listBusinessSequencesForAdmin(businessId: string) {
  await ensureSequenceIndexes();
  const biz = await Business.findById(businessId).select('_id').lean();
  if (!biz) {
    throw new HttpError(404, 'Business not found.', 'NOT_FOUND');
  }
  const rows = await DocumentSequence.find({ businessId: biz._id })
    .sort({ financialYear: -1, documentType: 1 })
    .lean();
  return {
    sequences: rows.map((r) => serializeSequence(r as IDocumentSequence & { _id: Types.ObjectId })),
  };
}

/**
 * Super Admin configures initial prefix & startingNumber for a business/type/financialYear.
 * Locked permanently once any reservation/allocation has occurred.
 */
export async function configureDocumentSequence(
  actorUserId: string,
  businessId: string,
  input: {
    documentType: DocumentType;
    prefix: string;
    startingNumber: number;
    financialYear?: string;
    expectedVersion?: number;
  },
  now: Date = new Date()
) {
  await ensureSequenceIndexes();
  const biz = await Business.findById(businessId).select('_id').lean();
  if (!biz) {
    throw new HttpError(404, 'Business not found.', 'NOT_FOUND');
  }

  const financialYear = input.financialYear || getIndianFinancialYear(getIndiaBusinessDate(now)).code;
  const filter = {
    businessId: biz._id,
    documentType: input.documentType,
    financialYear,
    series: 'default',
  };

  const existing = await DocumentSequence.findOne(filter).lean();

  if (!existing) {
    try {
      const created = await DocumentSequence.create({
        businessId: biz._id,
        documentType: input.documentType,
        financialYear,
        series: 'default',
        prefix: input.prefix,
        startingNumber: input.startingNumber,
        lastAllocated: input.startingNumber - 1,
        sequenceVersion: 0,
        configLocked: false,
        pendingReservation: null,
      });
      const auditResult = await recordActivity({
        actorUserId,
        affectedBusinessId: businessId,
        action: 'document_sequence_configured',
        targetId: created._id.toString(),
        metadata: {
          documentType: input.documentType,
          financialYear,
          prefix: input.prefix,
          startingNumber: input.startingNumber,
        },
      });
      return {
        sequence: serializeSequence(
          created.toObject() as IDocumentSequence & { _id: Types.ObjectId }
        ),
        auditRecorded: auditResult.recorded,
      };
    } catch (err: any) {
      if (err?.code === 11000) {
        const msg = String(err.message || '');
        if (msg.includes('unique_business_fy_prefix') || err.keyPattern?.prefix) {
          throw new HttpError(
            409,
            `Prefix "${input.prefix}" is already assigned to another document type in FY ${financialYear}.`,
            'PREFIX_CONFLICT'
          );
        }
        throw new HttpError(
          409,
          'A sequence for this document type and financial year already exists. Reload and try again.',
          'SEQUENCE_CONFLICT'
        );
      }
      throw err;
    }
  }

  if (existing.configLocked || existing.pendingReservation) {
    throw new HttpError(
      409,
      'Sequence configuration is locked because numbering has already started or has a pending reservation.',
      'SEQUENCE_CONFIG_LOCKED'
    );
  }
  if (input.expectedVersion !== undefined && existing.sequenceVersion !== input.expectedVersion) {
    throw new HttpError(
      409,
      'Sequence configuration was modified by another request. Reload and try again.',
      'REVISION_CONFLICT'
    );
  }

  let updated: (IDocumentSequence & { _id: Types.ObjectId }) | null = null;
  try {
    updated = (await DocumentSequence.findOneAndUpdate(
      {
        _id: existing._id,
        configLocked: false,
        pendingReservation: null,
        sequenceVersion: existing.sequenceVersion,
      },
      {
        $set: {
          prefix: input.prefix,
          startingNumber: input.startingNumber,
          lastAllocated: input.startingNumber - 1,
        },
        $inc: { sequenceVersion: 1 },
      },
      { new: true, runValidators: true }
    ).lean()) as (IDocumentSequence & { _id: Types.ObjectId }) | null;
  } catch (err: any) {
    if (err?.code === 11000) {
      throw new HttpError(
        409,
        `Prefix "${input.prefix}" is already assigned to another document type in FY ${financialYear}.`,
        'PREFIX_CONFLICT'
      );
    }
    throw err;
  }

  if (!updated) {
    throw new HttpError(
      409,
      'Sequence configuration is locked or was modified concurrently. Reload and try again.',
      'SEQUENCE_CONFIG_LOCKED'
    );
  }

  const auditResult = await recordActivity({
    actorUserId,
    affectedBusinessId: businessId,
    action: 'document_sequence_configured',
    targetId: updated._id.toString(),
    metadata: {
      documentType: input.documentType,
      financialYear,
      prefix: input.prefix,
      startingNumber: input.startingNumber,
    },
  });

  return { sequence: serializeSequence(updated), auditRecorded: auditResult.recorded };
}

/**
 * Ensures the sequence record exists for (businessId, documentType, financialYear).
 * Does NOT allocate any number or lock config.
 */
export async function ensureSequenceDocumentExists(
  businessId: string,
  documentType: DocumentType,
  financialYear: string,
  prefixOverride?: string
): Promise<IDocumentSequence & { _id: Types.ObjectId }> {
  await ensureSequenceIndexes();
  const bId = new Types.ObjectId(businessId);
  const existing = await DocumentSequence.findOne({
    businessId: bId,
    documentType,
    financialYear,
    series: 'default',
  }).lean();
  if (existing) {
    return existing as IDocumentSequence & { _id: Types.ObjectId };
  }

  try {
    const resolvedPrefix = prefixOverride?.trim().toUpperCase() || defaultPrefixForType(documentType);
    const created = await DocumentSequence.create({
      businessId: bId,
      documentType,
      financialYear,
      series: 'default',
      prefix: resolvedPrefix,
      startingNumber: 1,
      lastAllocated: 0,
      sequenceVersion: 0,
      configLocked: false,
      pendingReservation: null,
    });
    return created.toObject() as IDocumentSequence & { _id: Types.ObjectId };
  } catch (err: any) {
    if (err?.code === 11000) {
      const winner = await DocumentSequence.findOne({
        businessId: bId,
        documentType,
        financialYear,
        series: 'default',
      }).lean();
      if (winner) return winner as IDocumentSequence & { _id: Types.ObjectId };
      throw new HttpError(
        409,
        'Default numbering prefix conflicts with an existing sequence. Contact administrator.',
        'PREFIX_CONFLICT'
      );
    }
    throw err;
  }
}
