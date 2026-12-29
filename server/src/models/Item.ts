import { Schema, model, Types } from 'mongoose';
import type { ItemTaxClassification, ItemType } from '../types/master';

export interface IItem {
  businessId: Types.ObjectId;
  type: ItemType;
  name: string;
  normalizedName: string;
  code: string;
  normalizedCode?: string;
  description: string;
  unit: string;
  defaultRate: Types.Decimal128 | null;
  hsnSacCode: string;
  /** Optional Phase 5 additive tax defaults; null NEVER implies an approved 0% rate. */
  taxClassification?: ItemTaxClassification | null;
  defaultGstRate?: Types.Decimal128 | null;
  priceIncludesGst?: boolean | null;
  active: boolean;
  revision: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const itemSchema = new Schema<IItem>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    type: {
      type: String,
      enum: ['product', 'service', 'job_work'],
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    normalizedName: { type: String, required: true, lowercase: true, trim: true, maxlength: 160 },
    code: { type: String, trim: true, default: '', maxlength: 60 },
    // Stored ONLY when non-empty so items without codes never collide on the unique partial index.
    normalizedCode: { type: String, lowercase: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, default: '', maxlength: 1000 },
    unit: { type: String, trim: true, default: '', maxlength: 30 },
    defaultRate: { type: Schema.Types.Decimal128, default: null },
    hsnSacCode: { type: String, trim: true, default: '', maxlength: 16 },
    taxClassification: {
      type: String,
      enum: ['taxable', 'non_gst', 'exempt', 'nil_rated', 'zero_rated', null],
      default: null,
    },
    defaultGstRate: { type: Schema.Types.Decimal128, default: null },
    priceIncludesGst: { type: Boolean, default: null },
    active: { type: Boolean, default: true, required: true },
    revision: { type: Number, default: 0, min: 0, required: true },
  },
  {
    timestamps: true,
    collection: 'items',
    strict: 'throw',
  }
);

// Compound tenant-scoped listing, filtering, sorting, and prefix-search index.
itemSchema.index(
  { businessId: 1, active: 1, type: 1, normalizedName: 1, _id: 1 },
  { name: 'item_tenant_active_type_name' }
);
itemSchema.index(
  { businessId: 1, active: 1, normalizedName: 1, _id: 1 },
  { name: 'item_tenant_active_name' }
);

// Case-insensitive unique optional item code per business (applies to archived items too).
itemSchema.index(
  { businessId: 1, normalizedCode: 1 },
  {
    unique: true,
    partialFilterExpression: { normalizedCode: { $type: 'string', $gt: '' } },
    name: 'unique_business_item_code',
  }
);

export const Item = model<IItem>('Item', itemSchema);
