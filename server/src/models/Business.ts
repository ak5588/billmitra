import { Schema, model, Types } from 'mongoose';
import type { BusinessStatus, RegistrationCategory, TaxMode } from '../types/business';

export interface IBusinessAddress {
  line1: string;
  line2: string;
  city: string;
  district: string;
  state: string;
  stateCode: string;
  pinCode: string;
  country: string;
}

export interface IBusinessTax {
  gstin: string;
  pan: string;
  defaultTaxMode: TaxMode;
  /** Explicitly configured by Super Admin; NEVER inferred solely from presence of GSTIN. */
  registrationCategory?: RegistrationCategory | null;
  /** Two-digit verified Indian GST state/UT code (e.g. '27' Maharashtra). */
  registrationStateCode?: string;
  /** Explicit document tax modes permitted for this business (empty = setup required). */
  permittedTaxModes?: TaxMode[];
  /** Exact decimal string GST rates enabled for this business (e.g. ['0','5','12','18','28']). */
  permittedGstRates?: string[];
}

export interface IBusinessBanking {
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  ifsc: string;
  upiId: string;
}

export interface IBusinessBranding {
  logoAssetId?: Types.ObjectId;
  signatureAssetId?: Types.ObjectId;
  stampAssetId?: Types.ObjectId;
  paymentQrAssetId?: Types.ObjectId;
}

export interface IBusinessDocumentDefaults {
  invoiceTerms: string;
  invoiceNotes: string;
  quotationTerms: string;
  quotationNotes: string;
  challanTerms: string;
  challanNotes: string;
}

export interface IBusinessAssignedTemplates {
  invoice: Types.ObjectId | null;
  quotation: Types.ObjectId | null;
  challan: Types.ObjectId | null;
}

export interface IBusiness {
  ownerUserId: Types.ObjectId;
  status: BusinessStatus;
  revision: number;
  schemaVersion: number;
  provisioningKey?: string;
  provisioningPayloadHash?: string;
  company: {
    name: string;
    normalizedName: string;
    tradeName: string;
    businessType: string;
    contactPerson: string;
    mobile: string;
    whatsapp: string;
    email: string;
    website: string;
    address: IBusinessAddress;
    tax: IBusinessTax;
    banking: IBusinessBanking;
  };
  branding: IBusinessBranding;
  assignedTemplates?: IBusinessAssignedTemplates;
  visibility: {
    showCompanyProfile: boolean;
  };
  documentDefaults: IBusinessDocumentDefaults;
  createdAt?: Date;
  updatedAt?: Date;
}

const addressSchema = new Schema<IBusinessAddress>(
  {
    line1: { type: String, trim: true, default: '' },
    line2: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    district: { type: String, trim: true, default: '' },
    state: { type: String, trim: true, default: '' },
    stateCode: { type: String, trim: true, default: '' },
    pinCode: { type: String, trim: true, default: '' },
    country: { type: String, trim: true, default: 'India' },
  },
  { _id: false }
);

const taxSchema = new Schema<IBusinessTax>(
  {
    gstin: { type: String, trim: true, uppercase: true, default: '' },
    pan: { type: String, trim: true, uppercase: true, default: '' },
    defaultTaxMode: { type: String, enum: ['gst', 'non_gst'], default: 'non_gst' },
    registrationCategory: {
      type: String,
      enum: ['unregistered', 'regular_gst', 'composition', null],
      default: null,
    },
    registrationStateCode: { type: String, trim: true, default: '' },
    permittedTaxModes: {
      type: [{ type: String, enum: ['gst', 'non_gst'] }],
      default: [],
    },
    permittedGstRates: {
      type: [{ type: String, trim: true }],
      default: [],
    },
  },
  { _id: false }
);

const bankingSchema = new Schema<IBusinessBanking>(
  {
    bankName: { type: String, trim: true, default: '' },
    accountHolderName: { type: String, trim: true, default: '' },
    accountNumber: { type: String, trim: true, default: '' },
    ifsc: { type: String, trim: true, uppercase: true, default: '' },
    upiId: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const brandingSchema = new Schema<IBusinessBranding>(
  {
    logoAssetId: { type: Schema.Types.ObjectId, ref: 'Asset' },
    signatureAssetId: { type: Schema.Types.ObjectId, ref: 'Asset' },
    stampAssetId: { type: Schema.Types.ObjectId, ref: 'Asset' },
    paymentQrAssetId: { type: Schema.Types.ObjectId, ref: 'Asset' },
  },
  { _id: false }
);

const assignedTemplatesSchema = new Schema<IBusinessAssignedTemplates>(
  {
    invoice: { type: Schema.Types.ObjectId, ref: 'Template', default: null },
    quotation: { type: Schema.Types.ObjectId, ref: 'Template', default: null },
    challan: { type: Schema.Types.ObjectId, ref: 'Template', default: null },
  },
  { _id: false }
);

const documentDefaultsSchema = new Schema<IBusinessDocumentDefaults>(
  {
    invoiceTerms: { type: String, trim: true, default: '' },
    invoiceNotes: { type: String, trim: true, default: '' },
    quotationTerms: { type: String, trim: true, default: '' },
    quotationNotes: { type: String, trim: true, default: '' },
    challanTerms: { type: String, trim: true, default: '' },
    challanNotes: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const businessSchema = new Schema<IBusiness>(
  {
    ownerUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: ['provisioning', 'active', 'suspended'],
      default: 'provisioning',
      required: true,
    },
    revision: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    schemaVersion: {
      type: Number,
      default: 1,
      required: true,
    },
    provisioningKey: {
      type: String,
      trim: true,
    },
    provisioningPayloadHash: {
      type: String,
    },
    company: {
      name: { type: String, required: true, trim: true },
      normalizedName: { type: String, required: true, lowercase: true, trim: true },
      tradeName: { type: String, trim: true, default: '' },
      businessType: { type: String, trim: true, default: '' },
      contactPerson: { type: String, trim: true, default: '' },
      mobile: { type: String, trim: true, default: '' },
      whatsapp: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, lowercase: true, default: '' },
      website: { type: String, trim: true, default: '' },
      address: { type: addressSchema, default: () => ({}) },
      tax: { type: taxSchema, default: () => ({}) },
      banking: { type: bankingSchema, default: () => ({}) },
    },
    branding: { type: brandingSchema, default: () => ({}) },
    assignedTemplates: { type: assignedTemplatesSchema, default: () => ({}) },
    visibility: {
      showCompanyProfile: { type: Boolean, default: true, required: true },
    },
    documentDefaults: { type: documentDefaultsSchema, default: () => ({}) },
  },
  { timestamps: true, collection: 'businesses' }
);

// Authoritative single-owner-per-business and single-business-per-owner constraint.
businessSchema.index({ ownerUserId: 1 }, { unique: true, name: 'unique_owner_user_id' });
businessSchema.index(
  { provisioningKey: 1 },
  { unique: true, sparse: true, name: 'unique_provisioning_key' }
);
businessSchema.index({ status: 1, createdAt: -1, _id: -1 }, { name: 'business_status_created' });
businessSchema.index({ 'company.normalizedName': 1 }, { name: 'business_normalized_name' });

export const Business = model<IBusiness>('Business', businessSchema);
