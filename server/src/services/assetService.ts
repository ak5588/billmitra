import mongoose from 'mongoose';
import { Asset } from '../models/Asset';
import { Business } from '../models/Business';
import { HttpError } from '../utils/httpError';
import { decodeBase64ImageInput, processBrandingImage } from '../utils/imageProcessor';
import { recordActivity } from './activityService';
import type { ActorContext } from '../types/auth';
import type { AssetKind } from '../types/business';

const BRANDING_FIELD_MAP: Record<
  AssetKind,
  'logoAssetId' | 'signatureAssetId' | 'stampAssetId' | 'paymentQrAssetId'
> = {
  logo: 'logoAssetId',
  signature: 'signatureAssetId',
  stamp: 'stampAssetId',
  payment_qr: 'paymentQrAssetId',
};

export async function uploadAndAssignBrandingAsset(
  actorUserId: string,
  businessId: string,
  kind: AssetKind,
  dataUrl: unknown
) {
  const business = await Business.findById(businessId);
  if (!business) {
    throw new HttpError(404, 'Business not found.', 'NOT_FOUND');
  }

  const rawBuffer = decodeBase64ImageInput(dataUrl);
  const processed = await processBrandingImage(rawBuffer, kind);

  await Asset.createIndexes();

  // Per-business deduplication of identical immutable image content.
  let asset: any = await Asset.findOne({
    businessId: business._id,
    kind,
    contentHash: processed.contentHash,
  })
    .select('-data')
    .lean();

  let reused = true;
  if (!asset) {
    reused = false;
    try {
      const created = await Asset.create({
        businessId: business._id,
        kind,
        mimeType: processed.mimeType,
        byteLength: processed.byteLength,
        width: processed.width,
        height: processed.height,
        contentHash: processed.contentHash,
        data: processed.buffer,
      });
      asset = created.toObject();
    } catch (err: any) {
      if (err?.code === 11000) {
        asset = await Asset.findOne({
          businessId: business._id,
          kind,
          contentHash: processed.contentHash,
        })
          .select('-data')
          .lean();
        reused = true;
      } else {
        throw err;
      }
    }
  }

  if (!asset) {
    throw new HttpError(500, 'Failed to store branding asset.', 'ASSET_STORAGE_FAILED');
  }

  const brandingField = BRANDING_FIELD_MAP[kind];
  const previousAssetId = business.branding?.[brandingField]?.toString() || null;
  const nextAssetId = asset._id.toString();

  if (previousAssetId !== nextAssetId) {
    business.branding = business.branding || {};
    business.branding[brandingField] = new mongoose.Types.ObjectId(nextAssetId);
    business.revision = (business.revision || 0) + 1;
    await business.save();
  }

  const audit = await recordActivity({
    actorUserId,
    affectedBusinessId: businessId,
    action: 'branding_asset_updated',
    targetId: nextAssetId,
    metadata: {
      kind,
      mimeType: asset.mimeType,
      byteLength: asset.byteLength,
      reusedExistingVersion: reused,
      assignedChanged: previousAssetId !== nextAssetId,
    },
  });

  return {
    asset: {
      id: nextAssetId,
      businessId,
      kind: asset.kind,
      mimeType: asset.mimeType,
      byteLength: asset.byteLength,
      width: asset.width,
      height: asset.height,
      createdAt: asset.createdAt,
      reused,
    },
    revision: business.revision,
    auditRecorded: audit.recorded,
  };
}

export async function getAuthorizedAssetBinary(actor: ActorContext, assetId: string) {
  const asset = await Asset.findById(assetId);
  if (!asset) {
    throw new HttpError(404, 'Asset not found.', 'NOT_FOUND');
  }

  if (actor.role === 'super_admin') {
    return {
      mimeType: asset.mimeType,
      byteLength: asset.byteLength,
      data: asset.data,
    };
  }

  // Business owner access strictly requires:
  // 1) asset belongs to actor's own verified business
  // 2) company profile visibility is enabled
  // 3) asset is one of the business's currently assigned branding assets
  if (
    actor.role !== 'business_owner' ||
    !actor.businessId ||
    asset.businessId.toString() !== actor.businessId
  ) {
    throw new HttpError(404, 'Asset not found.', 'NOT_FOUND');
  }

  const business = await Business.findById(actor.businessId).select('status visibility branding');
  if (!business || business.status !== 'active') {
    throw new HttpError(403, 'Business is not active.', 'BUSINESS_SUSPENDED');
  }
  if (!business.visibility?.showCompanyProfile) {
    throw new HttpError(
      403,
      'Company profile visibility is disabled by your administrator.',
      'PROFILE_HIDDEN'
    );
  }

  const assignedIds = new Set(
    [
      business.branding?.logoAssetId,
      business.branding?.signatureAssetId,
      business.branding?.stampAssetId,
      business.branding?.paymentQrAssetId,
    ]
      .filter(Boolean)
      .map((id) => id!.toString())
  );

  if (!assignedIds.has(asset._id.toString())) {
    throw new HttpError(404, 'Asset not found.', 'NOT_FOUND');
  }

  return {
    mimeType: asset.mimeType,
    byteLength: asset.byteLength,
    data: asset.data,
  };
}
