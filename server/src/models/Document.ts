import { Schema, model, Types } from 'mongoose';
import type {
  DocumentBrandingRefs,
  DocumentIssuerSnapshot,
  DocumentLineDTO,
  DocumentPartySnapshot,
  DocumentStatus,
  DocumentTaxContext,
  DocumentType,
  IssuanceStage,
} from '../types/document';
import type { DocumentTotalsResult } from '../domain/documents/calculation/calculateDocument';
import type { MasterAddress } from '../types/master';

export interface IDocumentIssuanceState {
  intentId: string;
  acceptedRevision: number;
  acceptedDate: string;
  financialYear: string;
  sequenceKey: string;
  reservedNumber: string | null;
  idempotencyKey: string;
  requestFingerprint: string;
  acceptedAt: Date;
  stage: IssuanceStage;
}

export interface IDocument {
  businessId: Types.ObjectId;
  createdByUserId: Types.ObjectId;
  schemaVersion: number;
  calculationVersion: string;
  type: DocumentType;
  status: DocumentStatus;
  revision: number;
  documentNumber?: string;
  documentDate?: string;
  financialYear?: string;
  issuedAt?: Date;
  customerId?: Types.ObjectId | null;
  customerSnapshot: DocumentPartySnapshot;
  issuerSnapshot?: DocumentIssuerSnapshot | null;
  taxContext: DocumentTaxContext;
  lines: DocumentLineDTO[];
  totals: DocumentTotalsResult;
  templateVersionId?: string | null;
  brandingAssetIds: DocumentBrandingRefs;
  typeDetails: Record<string, unknown>;
  terms: string;
  notes: string;
  issuanceState?: IDocumentIssuanceState | null;
  createIdempotencyKey?: string;
  createRequestFingerprint?: string;
  issueIdempotencyKey?: string;
  issueRequestFingerprint?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const addressSchema = new Schema<MasterAddress>(
  {
    line1: { type: String, trim: true, default: '', maxlength: 200 },
    line2: { type: String, trim: true, default: '', maxlength: 200 },
    city: { type: String, trim: true, default: '', maxlength: 100 },
    state: { type: String, trim: true, default: '', maxlength: 100 },
    stateCode: { type: String, trim: true, default: '', maxlength: 10 },
    pinCode: { type: String, trim: true, default: '', maxlength: 10 },
  },
  { _id: false }
);

const partySnapshotSchema = new Schema<DocumentPartySnapshot>(
  {
    name: { type: String, trim: true, default: '', maxlength: 160 },
    contactPerson: { type: String, trim: true, default: '', maxlength: 120 },
    phone: { type: String, trim: true, default: '', maxlength: 30 },
    whatsapp: { type: String, trim: true, default: '', maxlength: 30 },
    email: { type: String, trim: true, lowercase: true, default: '', maxlength: 160 },
    gstin: { type: String, trim: true, uppercase: true, default: '', maxlength: 15 },
    pan: { type: String, trim: true, uppercase: true, default: '', maxlength: 10 },
    billingAddress: { type: addressSchema, default: () => ({}) },
    shippingAddress: { type: addressSchema, default: () => ({}) },
  },
  { _id: false }
);

const issuerSnapshotSchema = new Schema<DocumentIssuerSnapshot>(
  {
    companyName: { type: String, trim: true, default: '', maxlength: 160 },
    tradeName: { type: String, trim: true, default: '', maxlength: 160 },
    businessType: { type: String, trim: true, default: '', maxlength: 100 },
    contactPerson: { type: String, trim: true, default: '', maxlength: 120 },
    mobile: { type: String, trim: true, default: '', maxlength: 30 },
    whatsapp: { type: String, trim: true, default: '', maxlength: 30 },
    email: { type: String, trim: true, lowercase: true, default: '', maxlength: 160 },
    website: { type: String, trim: true, default: '', maxlength: 240 },
    address: {
      line1: { type: String, trim: true, default: '', maxlength: 200 },
      line2: { type: String, trim: true, default: '', maxlength: 200 },
      city: { type: String, trim: true, default: '', maxlength: 100 },
      district: { type: String, trim: true, default: '', maxlength: 100 },
      state: { type: String, trim: true, default: '', maxlength: 100 },
      stateCode: { type: String, trim: true, default: '', maxlength: 10 },
      pinCode: { type: String, trim: true, default: '', maxlength: 10 },
      country: { type: String, trim: true, default: 'India', maxlength: 80 },
    },
    gstin: { type: String, trim: true, uppercase: true, default: '', maxlength: 15 },
    pan: { type: String, trim: true, uppercase: true, default: '', maxlength: 10 },
    registrationCategory: {
      type: String,
      enum: ['unregistered', 'regular_gst', 'composition', null],
      default: null,
    },
    registrationStateCode: { type: String, trim: true, default: '', maxlength: 10 },
    banking: {
      bankName: { type: String, trim: true, default: '', maxlength: 120 },
      accountHolderName: { type: String, trim: true, default: '', maxlength: 120 },
      accountNumber: { type: String, trim: true, default: '', maxlength: 40 },
      ifsc: { type: String, trim: true, uppercase: true, default: '', maxlength: 11 },
      upiId: { type: String, trim: true, default: '', maxlength: 120 },
    },
  },
  { _id: false }
);

const brandingRefsSchema = new Schema<DocumentBrandingRefs>(
  {
    logoAssetId: { type: String, default: null },
    signatureAssetId: { type: String, default: null },
    stampAssetId: { type: String, default: null },
    paymentQrAssetId: { type: String, default: null },
  },
  { _id: false }
);

const taxContextSchema = new Schema<DocumentTaxContext>(
  {
    taxMode: { type: String, enum: ['gst', 'non_gst'], required: true },
    supplierStateCode: { type: String, trim: true, default: '', maxlength: 10 },
    placeOfSupplyCode: { type: String, trim: true, default: '', maxlength: 10 },
    supplyKind: {
      type: String,
      enum: ['intra_state_sgst', 'intra_state_utgst', 'inter_state_igst', null],
      default: null,
    },
  },
  { _id: false }
);

const documentLineSchema = new Schema<DocumentLineDTO>(
  {
    lineId: { type: String, required: true, trim: true, maxlength: 64 },
    catalogItemId: { type: String, default: null },
    itemType: { type: String, enum: ['product', 'service', 'job_work'], required: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, default: '', maxlength: 1000 },
    unit: { type: String, trim: true, default: '', maxlength: 30 },
    hsnSacCode: { type: String, trim: true, default: '', maxlength: 16 },
    quantity: { type: String, required: true },
    unitRate: { type: String, required: true },
    priceIncludesGst: { type: Boolean, default: false },
    enteredPriceBasis: {
      type: String,
      enum: ['non_gst', 'gst_exclusive', 'gst_inclusive'],
      required: true,
    },
    taxClassification: {
      type: String,
      enum: ['taxable', 'non_gst', 'exempt', 'nil_rated', 'zero_rated'],
      required: true,
    },
    gstRate: { type: String, default: null },
    discountType: { type: String, enum: ['none', 'percentage', 'fixed'], default: 'none' },
    discountValue: { type: String, default: null },
    grossAmountPaise: { type: Number, required: true, min: 0 },
    discountAmountPaise: { type: Number, required: true, min: 0 },
    netEnteredPaise: { type: Number, required: true, min: 0 },
    taxableAmountPaise: { type: Number, required: true, min: 0 },
    nonTaxableAmountPaise: { type: Number, required: true, min: 0 },
    cgstPaise: { type: Number, required: true, min: 0 },
    sgstPaise: { type: Number, required: true, min: 0 },
    utgstPaise: { type: Number, required: true, min: 0 },
    igstPaise: { type: Number, required: true, min: 0 },
    totalTaxPaise: { type: Number, required: true, min: 0 },
    lineTotalPaise: { type: Number, required: true, min: 0 },
    declaredUnitValue: { type: String, default: null },
    declaredLineValuePaise: { type: Number, default: null, min: 0 },
  },
  { _id: false }
);

const totalsSchema = new Schema<DocumentTotalsResult>(
  {
    grossAmountPaise: { type: Number, required: true, min: 0 },
    discountAmountPaise: { type: Number, required: true, min: 0 },
    taxableAmountPaise: { type: Number, required: true, min: 0 },
    nonTaxableAmountPaise: { type: Number, required: true, min: 0 },
    cgstPaise: { type: Number, required: true, min: 0 },
    sgstPaise: { type: Number, required: true, min: 0 },
    utgstPaise: { type: Number, required: true, min: 0 },
    igstPaise: { type: Number, required: true, min: 0 },
    totalTaxPaise: { type: Number, required: true, min: 0 },
    roundingAdjustmentPaise: { type: Number, required: true, default: 0 },
    grandTotalPaise: { type: Number, required: true, min: 0 },
    hasMixedPriceBasis: { type: Boolean, required: true, default: false },
  },
  { _id: false }
);

const issuanceStateSchema = new Schema<IDocumentIssuanceState>(
  {
    intentId: { type: String, required: true },
    acceptedRevision: { type: Number, required: true, min: 0 },
    acceptedDate: { type: String, required: true },
    financialYear: { type: String, required: true },
    sequenceKey: { type: String, required: true },
    reservedNumber: { type: String, default: null },
    idempotencyKey: { type: String, required: true },
    requestFingerprint: { type: String, required: true },
    acceptedAt: { type: Date, required: true },
    stage: {
      type: String,
      enum: ['intent_saved', 'number_reserved', 'finalized'],
      required: true,
    },
  },
  { _id: false }
);

const documentSchema = new Schema<IDocument>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    createdByUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    schemaVersion: { type: Number, required: true, default: 1 },
    calculationVersion: { type: String, required: true, default: 'INR_LINE_V1' },
    type: { type: String, enum: ['invoice', 'quotation', 'challan'], required: true },
    status: {
      type: String,
      enum: ['draft', 'issuance_pending', 'issued'],
      required: true,
      default: 'draft',
    },
    revision: { type: Number, required: true, default: 0, min: 0 },
    documentNumber: { type: String, trim: true, maxlength: 16 },
    documentDate: { type: String, trim: true, maxlength: 10 },
    financialYear: { type: String, trim: true, maxlength: 5 },
    issuedAt: { type: Date },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
    customerSnapshot: { type: partySnapshotSchema, default: () => ({}) },
    issuerSnapshot: { type: issuerSnapshotSchema, default: null },
    taxContext: { type: taxContextSchema, required: true },
    lines: { type: [documentLineSchema], default: [] },
    totals: { type: totalsSchema, required: true },
    templateVersionId: { type: String, default: null },
    brandingAssetIds: { type: brandingRefsSchema, default: () => ({}) },
    typeDetails: { type: Schema.Types.Mixed, default: () => ({}) },
    terms: { type: String, trim: true, default: '', maxlength: 2000 },
    notes: { type: String, trim: true, default: '', maxlength: 2000 },
    issuanceState: { type: issuanceStateSchema, default: null },
    createIdempotencyKey: { type: String, trim: true, maxlength: 128 },
    createRequestFingerprint: { type: String, maxlength: 64 },
    issueIdempotencyKey: { type: String, trim: true, maxlength: 128 },
    issueRequestFingerprint: { type: String, maxlength: 64 },
  },
  {
    timestamps: true,
    collection: 'documents',
    strict: 'throw',
  }
);

documentSchema.index(
  { businessId: 1, type: 1, status: 1, createdAt: -1, _id: -1 },
  { name: 'doc_tenant_type_status_created' }
);
documentSchema.index(
  { businessId: 1, financialYear: 1, type: 1, issuedAt: -1 },
  { name: 'doc_tenant_fy_type_issued' }
);
// Unique issued document number per business & document type (drafts omitted).
documentSchema.index(
  { businessId: 1, type: 1, documentNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { documentNumber: { $type: 'string', $gt: '' } },
    name: 'unique_business_type_doc_number',
  }
);
// Creation idempotency key per business (while draft/document exists).
documentSchema.index(
  { businessId: 1, createIdempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { createIdempotencyKey: { $type: 'string', $gt: '' } },
    name: 'unique_business_create_idempotency',
  }
);
// Issuance idempotency key per business (persists for lifetime of document).
documentSchema.index(
  { businessId: 1, issueIdempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { issueIdempotencyKey: { $type: 'string', $gt: '' } },
    name: 'unique_business_issue_idempotency',
  }
);
// Pending issuance recovery lookup.
documentSchema.index(
  { businessId: 1, status: 1, 'issuanceState.acceptedAt': 1 },
  {
    partialFilterExpression: { status: 'issuance_pending' },
    name: 'doc_tenant_pending_recovery',
  }
);
// Phase 9 unified history indexes (additive, non-destructive).
documentSchema.index(
  { businessId: 1, updatedAt: -1, _id: -1 },
  { name: 'doc_tenant_history_updated' }
);
documentSchema.index(
  { businessId: 1, createdAt: -1, _id: -1 },
  { name: 'doc_tenant_history_created' }
);
documentSchema.index(
  { businessId: 1, documentDate: -1, _id: -1 },
  {
    partialFilterExpression: { documentDate: { $type: 'string', $gt: '' } },
    name: 'doc_tenant_history_doc_date',
  }
);

export const DocumentModel = model<IDocument>('Document', documentSchema);
