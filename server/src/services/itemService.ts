import mongoose, { Types } from 'mongoose';
import { Item, type IItem } from '../models/Item';
import { HttpError } from '../utils/httpError';
import { serializeDecimal128 } from '../utils/decimal';
import type {
  ValidatedItemPatchPayload,
  ValidatedItemPayload,
} from '../validators/masterValidator';
import type { ItemDTO, ItemType, MasterStatusFilter } from '../types/master';

let lastIndexedDbName: string | null = null;

export async function ensureItemIndexes(): Promise<void> {
  const currentDb = mongoose.connection.db?.databaseName || null;
  if (!currentDb || lastIndexedDbName === currentDb) return;
  await Item.createIndexes();
  lastIndexedDbName = currentDb;
}

function isDuplicateItemCodeError(err: any): boolean {
  if (!err || err.code !== 11000) return false;
  const keyPattern = err.keyPattern || {};
  const msg = String(err.message || '');
  return (
    'normalizedCode' in keyPattern ||
    msg.includes('unique_business_item_code') ||
    msg.includes('normalizedCode')
  );
}

function toDuplicateCodeError(): HttpError {
  return new HttpError(
    409,
    'An item with this code already exists in your business (including archived items).',
    'DUPLICATE_ITEM_CODE',
    { code: 'This item code is already in use.' }
  );
}

function toItemDTO(doc: IItem & { _id: Types.ObjectId }): ItemDTO {
  return {
    id: doc._id.toString(),
    businessId: doc.businessId.toString(),
    type: doc.type,
    name: doc.name,
    code: doc.code || '',
    description: doc.description || '',
    unit: doc.unit || '',
    defaultRate: serializeDecimal128(doc.defaultRate),
    hsnSacCode: doc.hsnSacCode || '',
    taxClassification: doc.taxClassification ?? null,
    defaultGstRate: serializeDecimal128(doc.defaultGstRate),
    priceIncludesGst: doc.priceIncludesGst ?? null,
    active: Boolean(doc.active),
    revision: doc.revision,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : '',
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : '',
  };
}

export async function listItems(
  businessId: string,
  params: {
    page: number;
    limit: number;
    q: string;
    escapedQ: string;
    status: MasterStatusFilter;
    type?: ItemType | 'all';
  }
) {
  await ensureItemIndexes();
  const bId = new Types.ObjectId(businessId);
  const filter: Record<string, unknown> = { businessId: bId };

  if (params.status === 'active') filter.active = true;
  if (params.status === 'archived') filter.active = false;
  if (params.type && params.type !== 'all') filter.type = params.type;

  if (params.q) {
    filter.$or = [
      { normalizedName: { $regex: `^${params.escapedQ}` } },
      { normalizedCode: { $regex: `^${params.escapedQ}` } },
    ];
  }

  const skip = (params.page - 1) * params.limit;
  const [docs, total] = await Promise.all([
    Item.find(filter)
      .sort({ normalizedName: 1, _id: 1 })
      .skip(skip)
      .limit(params.limit)
      .lean(),
    Item.countDocuments(filter),
  ]);

  return {
    items: docs.map((doc) => toItemDTO(doc as IItem & { _id: Types.ObjectId })),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function getItemById(businessId: string, itemId: string): Promise<ItemDTO> {
  const doc = await Item.findOne({
    _id: new Types.ObjectId(itemId),
    businessId: new Types.ObjectId(businessId),
  }).lean();

  if (!doc) {
    throw new HttpError(404, 'Item not found.', 'NOT_FOUND');
  }
  return toItemDTO(doc as IItem & { _id: Types.ObjectId });
}

export async function createItem(
  businessId: string,
  payload: ValidatedItemPayload
): Promise<ItemDTO> {
  await ensureItemIndexes();
  const normalizedCode = payload.code ? payload.code.toLowerCase() : undefined;

  try {
    const created = await Item.create({
      businessId: new Types.ObjectId(businessId),
      type: payload.type,
      name: payload.name,
      normalizedName: payload.name.toLowerCase(),
      code: payload.code,
      ...(normalizedCode ? { normalizedCode } : {}),
      description: payload.description,
      unit: payload.unit,
      defaultRate: payload.defaultRate,
      hsnSacCode: payload.hsnSacCode,
      taxClassification: payload.taxClassification,
      defaultGstRate: payload.defaultGstRate,
      priceIncludesGst: payload.priceIncludesGst,
      active: true,
      revision: 0,
    });
    return toItemDTO(created.toObject() as IItem & { _id: Types.ObjectId });
  } catch (err) {
    if (isDuplicateItemCodeError(err)) {
      throw toDuplicateCodeError();
    }
    throw err;
  }
}

export async function updateItem(
  businessId: string,
  itemId: string,
  patch: ValidatedItemPatchPayload
): Promise<ItemDTO> {
  await ensureItemIndexes();
  const bId = new Types.ObjectId(businessId);
  const iId = new Types.ObjectId(itemId);

  const setFields: Record<string, unknown> = {};
  const unsetFields: Record<string, 1> = {};

  if (patch.type !== undefined) {
    setFields.type = patch.type;
  }
  if (patch.name !== undefined) {
    setFields.name = patch.name;
    setFields.normalizedName = patch.name.toLowerCase();
  }
  if (patch.code !== undefined) {
    setFields.code = patch.code;
    if (patch.code) {
      setFields.normalizedCode = patch.code.toLowerCase();
    } else {
      unsetFields.normalizedCode = 1;
    }
  }
  if (patch.description !== undefined) {
    setFields.description = patch.description;
  }
  if (patch.unit !== undefined) {
    setFields.unit = patch.unit;
  }
  if (patch.hasDefaultRate) {
    setFields.defaultRate = patch.defaultRate;
  }
  if (patch.hsnSacCode !== undefined) {
    setFields.hsnSacCode = patch.hsnSacCode;
  }
  if (patch.hasTaxClassification) {
    setFields.taxClassification = patch.taxClassification ?? null;
  }
  if (patch.hasDefaultGstRate) {
    setFields.defaultGstRate = patch.defaultGstRate ?? null;
  }
  if (patch.hasPriceIncludesGst) {
    setFields.priceIncludesGst = patch.priceIncludesGst ?? null;
  }

  // Validate compatibility of effective merged tax defaults when only one field is patched.
  if (patch.hasTaxClassification !== patch.hasDefaultGstRate) {
    const existing = await Item.findOne({ _id: iId, businessId: bId })
      .select('active revision taxClassification defaultGstRate')
      .lean();
    if (!existing) {
      throw new HttpError(404, 'Item not found.', 'NOT_FOUND');
    }
    if (!existing.active) {
      throw new HttpError(
        409,
        'Archived items cannot be edited. Restore the item first.',
        'ARCHIVED_RECORD_LOCKED'
      );
    }
    if (existing.revision !== patch.expectedRevision) {
      throw new HttpError(
        409,
        'This item was updated by another request. Reload the latest version before saving.',
        'REVISION_CONFLICT'
      );
    }
    const effectiveClass = patch.hasTaxClassification
      ? (patch.taxClassification ?? null)
      : (existing.taxClassification ?? null);
    const effectiveRateStr = patch.hasDefaultGstRate
      ? serializeDecimal128(patch.defaultGstRate)
      : serializeDecimal128(existing.defaultGstRate);
    if (effectiveClass && effectiveClass !== 'taxable' && effectiveRateStr && Number(effectiveRateStr) > 0) {
      throw new HttpError(
        400,
        `Non-zero defaultGstRate is not allowed for taxClassification "${effectiveClass}".`,
        'VALIDATION_ERROR',
        { defaultGstRate: 'Remove GST rate for non-taxable classifications.' }
      );
    }
  }

  const updateDoc: Record<string, unknown> = {
    $set: setFields,
    $inc: { revision: 1 },
  };
  if (Object.keys(unsetFields).length > 0) {
    updateDoc.$unset = unsetFields;
  }

  let updated: (IItem & { _id: Types.ObjectId }) | null = null;
  try {
    updated = (await Item.findOneAndUpdate(
      { _id: iId, businessId: bId, revision: patch.expectedRevision, active: true },
      updateDoc,
      { new: true, runValidators: true }
    ).lean()) as (IItem & { _id: Types.ObjectId }) | null;
  } catch (err) {
    if (isDuplicateItemCodeError(err)) {
      throw toDuplicateCodeError();
    }
    throw err;
  }

  if (!updated) {
    const latest = await Item.findOne({ _id: iId, businessId: bId })
      .select('_id active revision')
      .lean();
    if (!latest) {
      throw new HttpError(404, 'Item not found.', 'NOT_FOUND');
    }
    if (!latest.active) {
      throw new HttpError(
        409,
        'Archived items cannot be edited. Restore the item first.',
        'ARCHIVED_RECORD_LOCKED'
      );
    }
    throw new HttpError(
      409,
      'This item was updated by another request. Reload the latest version before saving.',
      'REVISION_CONFLICT'
    );
  }

  return toItemDTO(updated);
}

export async function updateItemStatus(
  businessId: string,
  itemId: string,
  active: boolean,
  expectedRevision: number
): Promise<ItemDTO> {
  await ensureItemIndexes();
  const bId = new Types.ObjectId(businessId);
  const iId = new Types.ObjectId(itemId);

  const updated = await Item.findOneAndUpdate(
    { _id: iId, businessId: bId, revision: expectedRevision },
    {
      $set: { active },
      $inc: { revision: 1 },
    },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    const latest = await Item.findOne({ _id: iId, businessId: bId })
      .select('_id')
      .lean();
    if (!latest) {
      throw new HttpError(404, 'Item not found.', 'NOT_FOUND');
    }
    throw new HttpError(
      409,
      'This item was updated by another request. Reload and try again.',
      'REVISION_CONFLICT'
    );
  }

  return toItemDTO(updated as IItem & { _id: Types.ObjectId });
}
