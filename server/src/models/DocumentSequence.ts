import { Schema, model, Types } from 'mongoose';
import type { DocumentType } from '../types/document';

export interface IPendingReservation {
  documentId: string;
  intentId: string;
  number: string;
  sequenceNumber: number;
  financialYear: string;
  reservedAt: Date;
}

export interface IDocumentSequence {
  businessId: Types.ObjectId;
  documentType: DocumentType;
  financialYear: string; // e.g. '26-27'
  series: string; // 'default' in Phase 5
  prefix: string; // 1..4 uppercase alphanumeric
  startingNumber: number; // 1..99999
  lastAllocated: number; // initialized to startingNumber - 1
  sequenceVersion: number; // monotonic fencing counter
  configLocked: boolean; // true forever after first reservation
  pendingReservation: IPendingReservation | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const pendingReservationSchema = new Schema<IPendingReservation>(
  {
    documentId: { type: String, required: true },
    intentId: { type: String, required: true },
    number: { type: String, required: true, maxlength: 16 },
    sequenceNumber: { type: Number, required: true, min: 1, max: 99999 },
    financialYear: { type: String, required: true, maxlength: 5 },
    reservedAt: { type: Date, required: true },
  },
  { _id: false }
);

const documentSequenceSchema = new Schema<IDocumentSequence>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    documentType: {
      type: String,
      enum: ['invoice', 'quotation', 'challan'],
      required: true,
      immutable: true,
    },
    financialYear: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5,
      immutable: true,
    },
    series: {
      type: String,
      required: true,
      default: 'default',
      trim: true,
      maxlength: 20,
      immutable: true,
    },
    prefix: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 4,
    },
    startingNumber: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
      max: 99999,
    },
    lastAllocated: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: 99999,
    },
    sequenceVersion: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    configLocked: {
      type: Boolean,
      required: true,
      default: false,
    },
    pendingReservation: {
      type: pendingReservationSchema,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'document_sequences',
    strict: 'throw',
  }
);

// One canonical sequence per business + documentType + financialYear + series.
documentSequenceSchema.index(
  { businessId: 1, documentType: 1, financialYear: 1, series: 1 },
  { unique: true, name: 'unique_business_type_fy_series' }
);

// Prevent conflicting number prefixes across document types in the same business & FY.
documentSequenceSchema.index(
  { businessId: 1, financialYear: 1, prefix: 1 },
  { unique: true, name: 'unique_business_fy_prefix' }
);

export const DocumentSequence = model<IDocumentSequence>('DocumentSequence', documentSequenceSchema);
