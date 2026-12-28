import { Schema, model, Types } from 'mongoose';
import type { AllowedAssetMime, AssetKind } from '../types/business';

export interface IAsset {
  businessId: Types.ObjectId;
  kind: AssetKind;
  mimeType: AllowedAssetMime;
  byteLength: number;
  width: number;
  height: number;
  contentHash: string;
  data: Buffer;
  createdAt: Date;
}

const assetSchema = new Schema<IAsset>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    kind: {
      type: String,
      enum: ['logo', 'signature', 'stamp', 'payment_qr'],
      required: true,
    },
    mimeType: {
      type: String,
      enum: ['image/png', 'image/jpeg', 'image/webp'],
      required: true,
    },
    byteLength: { type: Number, required: true, min: 1 },
    width: { type: Number, required: true, min: 1 },
    height: { type: Number, required: true, min: 1 },
    contentHash: { type: String, required: true },
    data: { type: Buffer, required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'assets',
  }
);

// Per-business deduplication of identical immutable image versions (never cross-tenant).
assetSchema.index(
  { businessId: 1, kind: 1, contentHash: 1 },
  { unique: true, name: 'unique_business_asset_hash' }
);

export const Asset = model<IAsset>('Asset', assetSchema);
