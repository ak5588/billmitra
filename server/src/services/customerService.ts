import mongoose, { Types } from 'mongoose';
import { Customer, type ICustomer } from '../models/Customer';
import { HttpError } from '../utils/httpError';
import { escapeRegex } from '../validators/businessValidator';
import {
  normalizePhoneDigits,
  type ValidatedCustomerPatchPayload,
  type ValidatedCustomerPayload,
} from '../validators/masterValidator';
import type {
  CustomerDTO,
  CustomerDuplicateMatch,
  MasterAddress,
  MasterStatusFilter,
} from '../types/master';

let lastIndexedDbName: string | null = null;

export async function ensureCustomerIndexes(): Promise<void> {
  const currentDb = mongoose.connection.db?.databaseName || null;
  if (!currentDb || lastIndexedDbName === currentDb) return;
  await Customer.createIndexes();
  lastIndexedDbName = currentDb;
}

function toCustomerDTO(doc: ICustomer & { _id: Types.ObjectId }): CustomerDTO {
  return {
    id: doc._id.toString(),
    businessId: doc.businessId.toString(),
    name: doc.name,
    contactPerson: doc.contactPerson || '',
    phone: doc.phone || '',
    whatsapp: doc.whatsapp || '',
    email: doc.email || '',
    gstin: doc.gstin || '',
    pan: doc.pan || '',
    billingAddress: {
      line1: doc.billingAddress?.line1 || '',
      line2: doc.billingAddress?.line2 || '',
      city: doc.billingAddress?.city || '',
      state: doc.billingAddress?.state || '',
      stateCode: doc.billingAddress?.stateCode || '',
      pinCode: doc.billingAddress?.pinCode || '',
    },
    shippingAddress: {
      line1: doc.shippingAddress?.line1 || '',
      line2: doc.shippingAddress?.line2 || '',
      city: doc.shippingAddress?.city || '',
      state: doc.shippingAddress?.state || '',
      stateCode: doc.shippingAddress?.stateCode || '',
      pinCode: doc.shippingAddress?.pinCode || '',
    },
    notes: doc.notes || '',
    active: Boolean(doc.active),
    revision: doc.revision,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : '',
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : '',
  };
}

export async function findCustomerDuplicates(
  businessId: string,
  payload: Pick<ValidatedCustomerPayload, 'name' | 'phone' | 'gstin' | 'email'>,
  excludeId?: string
): Promise<CustomerDuplicateMatch[]> {
  const bId = new Types.ObjectId(businessId);
  const normalizedName = payload.name.trim().toLowerCase();
  const normalizedPhone = normalizePhoneDigits(payload.phone);
  const normalizedGstin = payload.gstin.trim().toUpperCase();
  const normalizedEmail = payload.email.trim().toLowerCase();

  const orConditions: Array<Record<string, unknown>> = [];
  if (normalizedName) orConditions.push({ normalizedName });
  if (normalizedPhone) orConditions.push({ normalizedPhone });
  if (normalizedGstin) orConditions.push({ gstin: normalizedGstin });
  if (normalizedEmail) orConditions.push({ email: normalizedEmail });

  if (orConditions.length === 0) return [];

  const filter: Record<string, unknown> = {
    businessId: bId,
    $or: orConditions,
  };
  if (excludeId) {
    filter._id = { $ne: new Types.ObjectId(excludeId) };
  }

  const candidates = await Customer.find(filter)
    .select('_id name normalizedName phone normalizedPhone gstin email active')
    .sort({ active: -1, normalizedName: 1, _id: 1 })
    .limit(10)
    .lean();

  return candidates.map((doc) => {
    const matchedFields: CustomerDuplicateMatch['matchedFields'] = [];
    if (normalizedName && doc.normalizedName === normalizedName) matchedFields.push('name');
    if (normalizedPhone && doc.normalizedPhone === normalizedPhone) matchedFields.push('phone');
    if (normalizedGstin && doc.gstin === normalizedGstin) matchedFields.push('gstin');
    if (normalizedEmail && doc.email === normalizedEmail) matchedFields.push('email');
    return {
      id: doc._id.toString(),
      name: doc.name,
      phone: doc.phone || '',
      gstin: doc.gstin || '',
      email: doc.email || '',
      active: Boolean(doc.active),
      matchedFields,
    };
  });
}

export async function listCustomers(
  businessId: string,
  params: { page: number; limit: number; q: string; escapedQ: string; status: MasterStatusFilter }
) {
  await ensureCustomerIndexes();
  const bId = new Types.ObjectId(businessId);
  const filter: Record<string, unknown> = { businessId: bId };

  if (params.status === 'active') filter.active = true;
  if (params.status === 'archived') filter.active = false;

  if (params.q) {
    const digitsQ = normalizePhoneDigits(params.q);
    const upperEscaped = escapeRegex(params.q.toUpperCase());
    const orClauses: Array<Record<string, unknown>> = [
      { normalizedName: { $regex: `^${params.escapedQ}` } },
      { normalizedContactPerson: { $regex: `^${params.escapedQ}` } },
      { email: { $regex: `^${params.escapedQ}` } },
      { gstin: { $regex: `^${upperEscaped}` } },
    ];
    if (digitsQ.length >= 2) {
      orClauses.push({ normalizedPhone: { $regex: `^${escapeRegex(digitsQ)}` } });
    }
    filter.$or = orClauses;
  }

  const skip = (params.page - 1) * params.limit;
  const [docs, total] = await Promise.all([
    Customer.find(filter)
      .sort({ normalizedName: 1, _id: 1 })
      .skip(skip)
      .limit(params.limit)
      .lean(),
    Customer.countDocuments(filter),
  ]);

  return {
    items: docs.map((doc) => toCustomerDTO(doc as ICustomer & { _id: Types.ObjectId })),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function getCustomerById(businessId: string, customerId: string): Promise<CustomerDTO> {
  const doc = await Customer.findOne({
    _id: new Types.ObjectId(customerId),
    businessId: new Types.ObjectId(businessId),
  }).lean();

  if (!doc) {
    throw new HttpError(404, 'Customer not found.', 'NOT_FOUND');
  }
  return toCustomerDTO(doc as ICustomer & { _id: Types.ObjectId });
}

export async function createCustomer(
  businessId: string,
  payload: ValidatedCustomerPayload
): Promise<CustomerDTO> {
  await ensureCustomerIndexes();

  if (!payload.confirmDuplicates) {
    const duplicates = await findCustomerDuplicates(businessId, payload);
    if (duplicates.length > 0) {
      throw new HttpError(
        409,
        'Possible duplicate customer records were found. Review matches and confirm to proceed.',
        'DUPLICATE_CONFIRMATION_REQUIRED',
        undefined,
        { duplicates }
      );
    }
  }

  const created = await Customer.create({
    businessId: new Types.ObjectId(businessId),
    name: payload.name,
    normalizedName: payload.name.toLowerCase(),
    contactPerson: payload.contactPerson,
    normalizedContactPerson: payload.contactPerson.toLowerCase(),
    phone: payload.phone,
    normalizedPhone: normalizePhoneDigits(payload.phone),
    whatsapp: payload.whatsapp,
    email: payload.email,
    gstin: payload.gstin,
    pan: payload.pan,
    billingAddress: payload.billingAddress,
    shippingAddress: payload.shippingAddress,
    notes: payload.notes,
    active: true,
    revision: 0,
  });

  return toCustomerDTO(created.toObject() as ICustomer & { _id: Types.ObjectId });
}

export async function updateCustomer(
  businessId: string,
  customerId: string,
  patch: ValidatedCustomerPatchPayload
): Promise<CustomerDTO> {
  await ensureCustomerIndexes();
  const bId = new Types.ObjectId(businessId);
  const cId = new Types.ObjectId(customerId);

  const existing = await Customer.findOne({ _id: cId, businessId: bId })
    .select('active revision name phone gstin email')
    .lean();

  if (!existing) {
    throw new HttpError(404, 'Customer not found.', 'NOT_FOUND');
  }
  if (!existing.active) {
    throw new HttpError(
      409,
      'Archived customers cannot be edited. Restore the customer first.',
      'ARCHIVED_RECORD_LOCKED'
    );
  }
  if (existing.revision !== patch.expectedRevision) {
    throw new HttpError(
      409,
      'This customer was updated by another request. Reload the latest version before saving.',
      'REVISION_CONFLICT'
    );
  }

  // Evaluate duplicate detection against the merged effective customer record.
  const effectiveForDuplicates = {
    name: patch.name !== undefined ? patch.name : existing.name,
    phone: patch.phone !== undefined ? patch.phone : existing.phone || '',
    gstin: patch.gstin !== undefined ? patch.gstin : existing.gstin || '',
    email: patch.email !== undefined ? patch.email : existing.email || '',
  };

  if (!patch.confirmDuplicates) {
    const duplicates = await findCustomerDuplicates(businessId, effectiveForDuplicates, customerId);
    if (duplicates.length > 0) {
      throw new HttpError(
        409,
        'Possible duplicate customer records were found. Review matches and confirm to proceed.',
        'DUPLICATE_CONFIRMATION_REQUIRED',
        undefined,
        { duplicates }
      );
    }
  }

  // Build strict partial $set so omitted fields and omitted address subfields are preserved.
  const setFields: Record<string, unknown> = {};

  if (patch.name !== undefined) {
    setFields.name = patch.name;
    setFields.normalizedName = patch.name.toLowerCase();
  }
  if (patch.contactPerson !== undefined) {
    setFields.contactPerson = patch.contactPerson;
    setFields.normalizedContactPerson = patch.contactPerson.toLowerCase();
  }
  if (patch.phone !== undefined) {
    setFields.phone = patch.phone;
    setFields.normalizedPhone = normalizePhoneDigits(patch.phone);
  }
  if (patch.whatsapp !== undefined) {
    setFields.whatsapp = patch.whatsapp;
  }
  if (patch.email !== undefined) {
    setFields.email = patch.email;
  }
  if (patch.gstin !== undefined) {
    setFields.gstin = patch.gstin;
  }
  if (patch.pan !== undefined) {
    setFields.pan = patch.pan;
  }
  if (patch.notes !== undefined) {
    setFields.notes = patch.notes;
  }
  if (patch.billingAddress) {
    for (const [k, v] of Object.entries(patch.billingAddress) as Array<[keyof MasterAddress, string]>) {
      setFields[`billingAddress.${k}`] = v;
    }
  }
  if (patch.shippingAddress) {
    for (const [k, v] of Object.entries(patch.shippingAddress) as Array<[keyof MasterAddress, string]>) {
      setFields[`shippingAddress.${k}`] = v;
    }
  }

  const updated = await Customer.findOneAndUpdate(
    { _id: cId, businessId: bId, revision: patch.expectedRevision, active: true },
    {
      $set: setFields,
      $inc: { revision: 1 },
    },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    const latest = await Customer.findOne({ _id: cId, businessId: bId })
      .select('_id active revision')
      .lean();
    if (!latest) {
      throw new HttpError(404, 'Customer not found.', 'NOT_FOUND');
    }
    if (!latest.active) {
      throw new HttpError(
        409,
        'Archived customers cannot be edited. Restore the customer first.',
        'ARCHIVED_RECORD_LOCKED'
      );
    }
    throw new HttpError(
      409,
      'This customer was updated by another request. Reload the latest version before saving.',
      'REVISION_CONFLICT'
    );
  }

  return toCustomerDTO(updated as ICustomer & { _id: Types.ObjectId });
}

export async function updateCustomerStatus(
  businessId: string,
  customerId: string,
  active: boolean,
  expectedRevision: number
): Promise<CustomerDTO> {
  await ensureCustomerIndexes();
  const bId = new Types.ObjectId(businessId);
  const cId = new Types.ObjectId(customerId);

  const updated = await Customer.findOneAndUpdate(
    { _id: cId, businessId: bId, revision: expectedRevision },
    {
      $set: { active },
      $inc: { revision: 1 },
    },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    const latest = await Customer.findOne({ _id: cId, businessId: bId })
      .select('_id')
      .lean();
    if (!latest) {
      throw new HttpError(404, 'Customer not found.', 'NOT_FOUND');
    }
    throw new HttpError(
      409,
      'This customer was updated by another request. Reload and try again.',
      'REVISION_CONFLICT'
    );
  }

  return toCustomerDTO(updated as ICustomer & { _id: Types.ObjectId });
}
