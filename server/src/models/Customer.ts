import { Schema, model, Types } from 'mongoose';
import type { MasterAddress } from '../types/master';

export interface ICustomer {
  businessId: Types.ObjectId;
  name: string;
  normalizedName: string;
  contactPerson: string;
  normalizedContactPerson: string;
  phone: string;
  normalizedPhone: string;
  whatsapp: string;
  email: string;
  gstin: string;
  pan: string;
  billingAddress: MasterAddress;
  shippingAddress: MasterAddress;
  notes: string;
  active: boolean;
  revision: number;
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

const customerSchema = new Schema<ICustomer>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    normalizedName: { type: String, required: true, lowercase: true, trim: true, maxlength: 160 },
    contactPerson: { type: String, trim: true, default: '', maxlength: 120 },
    normalizedContactPerson: { type: String, lowercase: true, trim: true, default: '', maxlength: 120 },
    phone: { type: String, trim: true, default: '', maxlength: 30 },
    normalizedPhone: { type: String, trim: true, default: '', maxlength: 30 },
    whatsapp: { type: String, trim: true, default: '', maxlength: 30 },
    email: { type: String, trim: true, lowercase: true, default: '', maxlength: 160 },
    gstin: { type: String, trim: true, uppercase: true, default: '', maxlength: 15 },
    pan: { type: String, trim: true, uppercase: true, default: '', maxlength: 10 },
    billingAddress: { type: addressSchema, default: () => ({}) },
    shippingAddress: { type: addressSchema, default: () => ({}) },
    notes: { type: String, trim: true, default: '', maxlength: 1000 },
    active: { type: Boolean, default: true, required: true },
    revision: { type: Number, default: 0, min: 0, required: true },
  },
  {
    timestamps: true,
    collection: 'customers',
    strict: 'throw',
  }
);

// Compound indexes tailored to tenant-scoped list, sort, prefix search, and duplicate checks.
customerSchema.index(
  { businessId: 1, active: 1, normalizedName: 1, _id: 1 },
  { name: 'customer_tenant_active_name' }
);
customerSchema.index(
  { businessId: 1, normalizedName: 1 },
  { name: 'customer_tenant_name' }
);
customerSchema.index(
  { businessId: 1, normalizedContactPerson: 1 },
  { name: 'customer_tenant_contact_person' }
);
customerSchema.index(
  { businessId: 1, normalizedPhone: 1 },
  { name: 'customer_tenant_phone' }
);
customerSchema.index(
  { businessId: 1, gstin: 1 },
  { name: 'customer_tenant_gstin' }
);
customerSchema.index(
  { businessId: 1, email: 1 },
  { name: 'customer_tenant_email' }
);

export const Customer = model<ICustomer>('Customer', customerSchema);
