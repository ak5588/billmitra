import mongoose from 'mongoose';
import { HttpError } from '../utils/httpError';
import { parseOptionalRateDecimal } from '../utils/decimal';
import { parseExactDecimalString } from '../domain/documents/calculation/decimal';
import { escapeRegex } from './businessValidator';
import type {
  ItemTaxClassification,
  ItemType,
  MasterAddress,
  MasterStatusFilter,
} from '../types/master';

const VALID_ITEM_TYPES = new Set<ItemType>(['product', 'service', 'job_work']);
const VALID_ITEM_TAX_CLASSIFICATIONS = new Set<ItemTaxClassification>([
  'taxable',
  'non_gst',
  'exempt',
  'nil_rated',
  'zero_rated',
]);
const VALID_STATUS_FILTERS = new Set<MasterStatusFilter>(['active', 'archived', 'all']);
const OPTIONAL_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTIN_REGEX = /^[0-9A-Z]{15}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const PIN_REGEX = /^[0-9]{4,10}$/;
const HSN_SAC_REGEX = /^[0-9]{1,16}$/;

const FORBIDDEN_MASTER_KEYS = new Set([
  'businessId',
  'ownerUserId',
  'userId',
  'user',
  'role',
  '_id',
  'id',
  'revision',
  'active',
  'status',
  'createdAt',
  'updatedAt',
  'normalizedName',
  'normalizedCode',
  'normalizedPhone',
  'normalizedContactPerson',
]);

const ALLOWED_CUSTOMER_KEYS = new Set([
  'name',
  'contactPerson',
  'phone',
  'whatsapp',
  'email',
  'gstin',
  'pan',
  'billingAddress',
  'shippingAddress',
  'notes',
  'confirmDuplicates',
  'expectedRevision',
]);

const ALLOWED_ADDRESS_KEYS = new Set([
  'line1',
  'line2',
  'city',
  'state',
  'stateCode',
  'pinCode',
]);

const ALLOWED_ITEM_KEYS = new Set([
  'type',
  'name',
  'code',
  'description',
  'unit',
  'defaultRate',
  'hsnSacCode',
  'taxClassification',
  'defaultGstRate',
  'priceIncludesGst',
  'expectedRevision',
]);

const ALLOWED_STATUS_KEYS = new Set(['status', 'expectedRevision']);

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function assertPlainObject(raw: unknown, message = 'Invalid request body.'): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new HttpError(400, message, 'VALIDATION_ERROR');
  }
  return raw as Record<string, unknown>;
}

function assertAllowedKeys(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  prefix = ''
): void {
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_MASTER_KEYS.has(key)) {
      throw new HttpError(
        400,
        `Field "${prefix}${key}" cannot be set by client requests.`,
        'VALIDATION_ERROR',
        { [`${prefix}${key}`]: 'Field is not allowed.' }
      );
    }
    if (!allowed.has(key)) {
      throw new HttpError(
        400,
        `Unknown field "${prefix}${key}" is not allowed.`,
        'VALIDATION_ERROR',
        { [`${prefix}${key}`]: 'Unknown field.' }
      );
    }
  }
}

function assertStringQueryValues(query: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && typeof value !== 'string') {
      throw new HttpError(
        400,
        `Query parameter "${key}" must be a plain string value.`,
        'VALIDATION_ERROR'
      );
    }
  }
}

function optionalTrimmedString(
  raw: unknown,
  maxLen: number,
  fieldName: string
): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') {
    throw new HttpError(400, `${fieldName} must be a string.`, 'VALIDATION_ERROR', {
      [fieldName]: 'Must be a string.',
    });
  }
  const trimmed = raw.trim();
  if (trimmed.length > maxLen) {
    throw new HttpError(
      400,
      `${fieldName} must not exceed ${maxLen} characters.`,
      'VALIDATION_ERROR',
      { [fieldName]: `Maximum ${maxLen} characters.` }
    );
  }
  return trimmed;
}

function parseStrictPositiveInt(
  raw: string | undefined,
  defaultValue: number,
  min: number,
  max: number,
  name: string
): number {
  if (raw === undefined || raw === '') return defaultValue;
  if (!/^\d+$/.test(raw)) {
    throw new HttpError(400, `${name} must be a positive integer.`, 'VALIDATION_ERROR');
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new HttpError(
      400,
      `${name} must be an integer between ${min} and ${max}.`,
      'VALIDATION_ERROR'
    );
  }
  return parsed;
}

export function assertValidMasterId(id: string, label = 'record ID'): string {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new HttpError(400, `Invalid ${label}.`, 'INVALID_ID');
  }
  return id;
}

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D+/g, '');
}

export function parseMasterListQuery(
  rawQuery: unknown,
  options: { includeItemType?: boolean } = {}
): {
  page: number;
  limit: number;
  q: string;
  escapedQ: string;
  status: MasterStatusFilter;
  type?: ItemType | 'all';
} {
  const query = assertPlainObject(rawQuery || {}, 'Invalid query parameters.');
  assertStringQueryValues(query);

  const page = parseStrictPositiveInt(query.page as string | undefined, 1, 1, 10000, 'page');
  const limit = parseStrictPositiveInt(query.limit as string | undefined, 20, 1, 100, 'limit');

  const rawQ = typeof query.q === 'string' ? query.q.trim() : '';
  if (rawQ.length > 100) {
    throw new HttpError(400, 'Search query must not exceed 100 characters.', 'VALIDATION_ERROR');
  }

  const rawStatus =
    typeof query.status === 'string' && query.status !== '' ? query.status : 'active';
  if (!VALID_STATUS_FILTERS.has(rawStatus as MasterStatusFilter)) {
    throw new HttpError(
      400,
      'Invalid status filter. Allowed values: active, archived, all.',
      'VALIDATION_ERROR'
    );
  }

  let type: ItemType | 'all' | undefined;
  if (options.includeItemType) {
    const rawType = typeof query.type === 'string' && query.type !== '' ? query.type : 'all';
    if (rawType !== 'all' && !VALID_ITEM_TYPES.has(rawType as ItemType)) {
      throw new HttpError(
        400,
        'Invalid item type filter. Allowed values: product, service, job_work, all.',
        'VALIDATION_ERROR'
      );
    }
    type = rawType as ItemType | 'all';
  }

  return {
    page,
    limit,
    q: rawQ,
    escapedQ: escapeRegex(rawQ.toLowerCase()),
    status: rawStatus as MasterStatusFilter,
    ...(type !== undefined ? { type } : {}),
  };
}

function validateAddressFull(raw: unknown, prefix: string): MasterAddress {
  if (raw === undefined || raw === null) {
    return { line1: '', line2: '', city: '', state: '', stateCode: '', pinCode: '' };
  }
  const obj = assertPlainObject(raw, `${prefix} must be an object.`);
  assertAllowedKeys(obj, ALLOWED_ADDRESS_KEYS, `${prefix}.`);

  const pinCode = optionalTrimmedString(obj.pinCode, 10, `${prefix}.pinCode`);
  if (pinCode && !PIN_REGEX.test(pinCode)) {
    throw new HttpError(400, 'PIN code must contain 4 to 10 digits.', 'VALIDATION_ERROR', {
      [`${prefix}.pinCode`]: 'Must contain 4 to 10 digits.',
    });
  }

  return {
    line1: optionalTrimmedString(obj.line1, 200, `${prefix}.line1`),
    line2: optionalTrimmedString(obj.line2, 200, `${prefix}.line2`),
    city: optionalTrimmedString(obj.city, 100, `${prefix}.city`),
    state: optionalTrimmedString(obj.state, 100, `${prefix}.state`),
    stateCode: optionalTrimmedString(obj.stateCode, 10, `${prefix}.stateCode`),
    pinCode,
  };
}

function validateAddressPatch(raw: unknown, prefix: string): Partial<MasterAddress> {
  if (raw === null) {
    return { line1: '', line2: '', city: '', state: '', stateCode: '', pinCode: '' };
  }
  const obj = assertPlainObject(raw, `${prefix} must be an object or null.`);
  assertAllowedKeys(obj, ALLOWED_ADDRESS_KEYS, `${prefix}.`);

  const patch: Partial<MasterAddress> = {};
  const maxLengths: Record<keyof MasterAddress, number> = {
    line1: 200,
    line2: 200,
    city: 100,
    state: 100,
    stateCode: 10,
    pinCode: 10,
  };

  for (const field of Object.keys(maxLengths) as Array<keyof MasterAddress>) {
    if (!hasOwn(obj, field) || obj[field] === undefined) continue;
    const val = optionalTrimmedString(obj[field], maxLengths[field], `${prefix}.${field}`);
    if (field === 'pinCode' && val && !PIN_REGEX.test(val)) {
      throw new HttpError(400, 'PIN code must contain 4 to 10 digits.', 'VALIDATION_ERROR', {
        [`${prefix}.pinCode`]: 'Must contain 4 to 10 digits.',
      });
    }
    patch[field] = val;
  }

  return patch;
}

function parseRequiredExpectedRevision(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
    throw new HttpError(
      400,
      'expectedRevision is required and must be a non-negative integer.',
      'VALIDATION_ERROR',
      { expectedRevision: 'Valid revision is required.' }
    );
  }
  return raw;
}

export interface ValidatedCustomerPayload {
  name: string;
  contactPerson: string;
  phone: string;
  whatsapp: string;
  email: string;
  gstin: string;
  pan: string;
  billingAddress: MasterAddress;
  shippingAddress: MasterAddress;
  notes: string;
  confirmDuplicates: boolean;
}

export interface ValidatedCustomerPatchPayload {
  name?: string;
  contactPerson?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  gstin?: string;
  pan?: string;
  billingAddress?: Partial<MasterAddress>;
  shippingAddress?: Partial<MasterAddress>;
  notes?: string;
  confirmDuplicates: boolean;
  expectedRevision: number;
}

export function validateCustomerCreateInput(rawBody: unknown): ValidatedCustomerPayload {
  const body = assertPlainObject(rawBody);
  assertAllowedKeys(body, ALLOWED_CUSTOMER_KEYS);

  const name = optionalTrimmedString(body.name, 160, 'name');
  if (!name) {
    throw new HttpError(400, 'Customer name is required.', 'VALIDATION_ERROR', {
      name: 'Customer name is required.',
    });
  }

  const email = optionalTrimmedString(body.email, 160, 'email').toLowerCase();
  if (email && !OPTIONAL_EMAIL_REGEX.test(email)) {
    throw new HttpError(400, 'Please enter a valid email address.', 'VALIDATION_ERROR', {
      email: 'Invalid email address.',
    });
  }

  const gstin = optionalTrimmedString(body.gstin, 15, 'gstin').toUpperCase();
  if (gstin && !GSTIN_REGEX.test(gstin)) {
    throw new HttpError(400, 'GSTIN must be 15 alphanumeric characters.', 'VALIDATION_ERROR', {
      gstin: 'Must be 15 alphanumeric characters.',
    });
  }

  const pan = optionalTrimmedString(body.pan, 10, 'pan').toUpperCase();
  if (pan && !PAN_REGEX.test(pan)) {
    throw new HttpError(400, 'PAN must follow the format AAAAA9999A.', 'VALIDATION_ERROR', {
      pan: 'Format: AAAAA9999A.',
    });
  }

  if (body.confirmDuplicates !== undefined && typeof body.confirmDuplicates !== 'boolean') {
    throw new HttpError(400, 'confirmDuplicates must be a boolean.', 'VALIDATION_ERROR');
  }

  return {
    name,
    contactPerson: optionalTrimmedString(body.contactPerson, 120, 'contactPerson'),
    phone: optionalTrimmedString(body.phone, 30, 'phone'),
    whatsapp: optionalTrimmedString(body.whatsapp, 30, 'whatsapp'),
    email,
    gstin,
    pan,
    billingAddress: validateAddressFull(body.billingAddress, 'billingAddress'),
    shippingAddress: validateAddressFull(body.shippingAddress, 'shippingAddress'),
    notes: optionalTrimmedString(body.notes, 1000, 'notes'),
    confirmDuplicates: body.confirmDuplicates === true,
  };
}

export function validateCustomerPatchInput(rawBody: unknown): ValidatedCustomerPatchPayload {
  const body = assertPlainObject(rawBody);
  assertAllowedKeys(body, ALLOWED_CUSTOMER_KEYS);

  const expectedRevision = parseRequiredExpectedRevision(body.expectedRevision);
  if (body.confirmDuplicates !== undefined && typeof body.confirmDuplicates !== 'boolean') {
    throw new HttpError(400, 'confirmDuplicates must be a boolean.', 'VALIDATION_ERROR');
  }

  const patch: ValidatedCustomerPatchPayload = {
    confirmDuplicates: body.confirmDuplicates === true,
    expectedRevision,
  };
  let fieldCount = 0;

  if (hasOwn(body, 'name') && body.name !== undefined) {
    const name = optionalTrimmedString(body.name, 160, 'name');
    if (!name) {
      throw new HttpError(400, 'Customer name cannot be empty.', 'VALIDATION_ERROR', {
        name: 'Customer name is required.',
      });
    }
    patch.name = name;
    fieldCount++;
  }

  if (hasOwn(body, 'contactPerson') && body.contactPerson !== undefined) {
    patch.contactPerson = optionalTrimmedString(body.contactPerson, 120, 'contactPerson');
    fieldCount++;
  }

  if (hasOwn(body, 'phone') && body.phone !== undefined) {
    patch.phone = optionalTrimmedString(body.phone, 30, 'phone');
    fieldCount++;
  }

  if (hasOwn(body, 'whatsapp') && body.whatsapp !== undefined) {
    patch.whatsapp = optionalTrimmedString(body.whatsapp, 30, 'whatsapp');
    fieldCount++;
  }

  if (hasOwn(body, 'email') && body.email !== undefined) {
    const email = optionalTrimmedString(body.email, 160, 'email').toLowerCase();
    if (email && !OPTIONAL_EMAIL_REGEX.test(email)) {
      throw new HttpError(400, 'Please enter a valid email address.', 'VALIDATION_ERROR', {
        email: 'Invalid email address.',
      });
    }
    patch.email = email;
    fieldCount++;
  }

  if (hasOwn(body, 'gstin') && body.gstin !== undefined) {
    const gstin = optionalTrimmedString(body.gstin, 15, 'gstin').toUpperCase();
    if (gstin && !GSTIN_REGEX.test(gstin)) {
      throw new HttpError(400, 'GSTIN must be 15 alphanumeric characters.', 'VALIDATION_ERROR', {
        gstin: 'Must be 15 alphanumeric characters.',
      });
    }
    patch.gstin = gstin;
    fieldCount++;
  }

  if (hasOwn(body, 'pan') && body.pan !== undefined) {
    const pan = optionalTrimmedString(body.pan, 10, 'pan').toUpperCase();
    if (pan && !PAN_REGEX.test(pan)) {
      throw new HttpError(400, 'PAN must follow the format AAAAA9999A.', 'VALIDATION_ERROR', {
        pan: 'Format: AAAAA9999A.',
      });
    }
    patch.pan = pan;
    fieldCount++;
  }

  if (hasOwn(body, 'billingAddress') && body.billingAddress !== undefined) {
    const addrPatch = validateAddressPatch(body.billingAddress, 'billingAddress');
    patch.billingAddress = addrPatch;
    fieldCount += Object.keys(addrPatch).length > 0 ? 1 : 0;
  }

  if (hasOwn(body, 'shippingAddress') && body.shippingAddress !== undefined) {
    const addrPatch = validateAddressPatch(body.shippingAddress, 'shippingAddress');
    patch.shippingAddress = addrPatch;
    fieldCount += Object.keys(addrPatch).length > 0 ? 1 : 0;
  }

  if (hasOwn(body, 'notes') && body.notes !== undefined) {
    patch.notes = optionalTrimmedString(body.notes, 1000, 'notes');
    fieldCount++;
  }

  if (fieldCount === 0) {
    throw new HttpError(
      400,
      'Provide at least one customer field to update.',
      'VALIDATION_ERROR'
    );
  }

  return patch;
}

function parseOptionalGstRateDecimal(raw: unknown): mongoose.Types.Decimal128 | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  try {
    const parsed = parseExactDecimalString(raw, {
      field: 'defaultGstRate',
      maxDecimals: 2,
      maxValue: '100',
      allowZero: true,
    });
    return mongoose.Types.Decimal128.fromString(parsed.canonical);
  } catch (err) {
    throw new HttpError(
      400,
      err instanceof Error ? err.message : 'Invalid default GST rate.',
      'VALIDATION_ERROR',
      { defaultGstRate: 'Enter a decimal string between 0 and 100 (max 2 decimals).' }
    );
  }
}

function parseOptionalTaxClassification(raw: unknown): ItemTaxClassification | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (
    typeof raw !== 'string' ||
    !VALID_ITEM_TAX_CLASSIFICATIONS.has(raw as ItemTaxClassification)
  ) {
    throw new HttpError(
      400,
      'Invalid taxClassification value.',
      'VALIDATION_ERROR',
      { taxClassification: 'Select a supported tax classification or leave blank.' }
    );
  }
  return raw as ItemTaxClassification;
}

function assertCompatibleItemTaxDefaults(
  taxClassification: ItemTaxClassification | null,
  defaultGstRate: mongoose.Types.Decimal128 | null
): void {
  if (
    defaultGstRate !== null &&
    taxClassification !== null &&
    taxClassification !== 'taxable'
  ) {
    const rateNum = Number(defaultGstRate.toString());
    if (rateNum > 0) {
      throw new HttpError(
        400,
        `Non-zero defaultGstRate is not allowed for taxClassification "${taxClassification}".`,
        'VALIDATION_ERROR',
        { defaultGstRate: 'Remove GST rate for non-taxable classifications.' }
      );
    }
  }
}

export interface ValidatedItemPayload {
  type: ItemType;
  name: string;
  code: string;
  description: string;
  unit: string;
  defaultRate: mongoose.Types.Decimal128 | null;
  hsnSacCode: string;
  taxClassification: ItemTaxClassification | null;
  defaultGstRate: mongoose.Types.Decimal128 | null;
  priceIncludesGst: boolean | null;
}

export interface ValidatedItemPatchPayload {
  type?: ItemType;
  name?: string;
  code?: string;
  description?: string;
  unit?: string;
  defaultRate?: mongoose.Types.Decimal128 | null;
  hasDefaultRate: boolean;
  hsnSacCode?: string;
  taxClassification?: ItemTaxClassification | null;
  hasTaxClassification: boolean;
  defaultGstRate?: mongoose.Types.Decimal128 | null;
  hasDefaultGstRate: boolean;
  priceIncludesGst?: boolean | null;
  hasPriceIncludesGst: boolean;
  expectedRevision: number;
}

export function validateItemCreateInput(rawBody: unknown): ValidatedItemPayload {
  const body = assertPlainObject(rawBody);
  assertAllowedKeys(body, ALLOWED_ITEM_KEYS);

  const rawType = body.type;
  if (typeof rawType !== 'string' || !VALID_ITEM_TYPES.has(rawType as ItemType)) {
    throw new HttpError(
      400,
      'Item type is required and must be product, service, or job_work.',
      'VALIDATION_ERROR',
      { type: 'Select Product, Service, or Job Work.' }
    );
  }

  const name = optionalTrimmedString(body.name, 160, 'name');
  if (!name) {
    throw new HttpError(400, 'Item name is required.', 'VALIDATION_ERROR', {
      name: 'Item name is required.',
    });
  }

  const code = optionalTrimmedString(body.code, 60, 'code');
  const description = optionalTrimmedString(body.description, 1000, 'description');
  const unit = optionalTrimmedString(body.unit, 30, 'unit');
  const defaultRate = parseOptionalRateDecimal(body.defaultRate);

  const hsnSacCode = optionalTrimmedString(body.hsnSacCode, 16, 'hsnSacCode');
  if (hsnSacCode && !HSN_SAC_REGEX.test(hsnSacCode)) {
    throw new HttpError(
      400,
      'HSN/SAC code must contain digits only (up to 16 digits).',
      'VALIDATION_ERROR',
      { hsnSacCode: 'Enter digits only (max 16 digits).' }
    );
  }

  const taxClassification = parseOptionalTaxClassification(body.taxClassification);
  const defaultGstRate = parseOptionalGstRateDecimal(body.defaultGstRate);
  assertCompatibleItemTaxDefaults(taxClassification, defaultGstRate);
  let priceIncludesGst: boolean | null = null;
  if (body.priceIncludesGst !== undefined && body.priceIncludesGst !== null) {
    if (typeof body.priceIncludesGst !== 'boolean') {
      throw new HttpError(400, 'priceIncludesGst must be a boolean or null.', 'VALIDATION_ERROR', {
        priceIncludesGst: 'Invalid value.',
      });
    }
    priceIncludesGst = body.priceIncludesGst;
  }

  return {
    type: rawType as ItemType,
    name,
    code,
    description,
    unit,
    defaultRate,
    hsnSacCode,
    taxClassification,
    defaultGstRate,
    priceIncludesGst,
  };
}

export function validateItemPatchInput(rawBody: unknown): ValidatedItemPatchPayload {
  const body = assertPlainObject(rawBody);
  assertAllowedKeys(body, ALLOWED_ITEM_KEYS);

  const expectedRevision = parseRequiredExpectedRevision(body.expectedRevision);
  const patch: ValidatedItemPatchPayload = {
    hasDefaultRate: false,
    hasTaxClassification: false,
    hasDefaultGstRate: false,
    hasPriceIncludesGst: false,
    expectedRevision,
  };
  let fieldCount = 0;

  if (hasOwn(body, 'type') && body.type !== undefined) {
    if (typeof body.type !== 'string' || !VALID_ITEM_TYPES.has(body.type as ItemType)) {
      throw new HttpError(
        400,
        'Item type must be product, service, or job_work.',
        'VALIDATION_ERROR',
        { type: 'Select Product, Service, or Job Work.' }
      );
    }
    patch.type = body.type as ItemType;
    fieldCount++;
  }

  if (hasOwn(body, 'name') && body.name !== undefined) {
    const name = optionalTrimmedString(body.name, 160, 'name');
    if (!name) {
      throw new HttpError(400, 'Item name cannot be empty.', 'VALIDATION_ERROR', {
        name: 'Item name is required.',
      });
    }
    patch.name = name;
    fieldCount++;
  }

  if (hasOwn(body, 'code') && body.code !== undefined) {
    patch.code = optionalTrimmedString(body.code, 60, 'code');
    fieldCount++;
  }

  if (hasOwn(body, 'description') && body.description !== undefined) {
    patch.description = optionalTrimmedString(body.description, 1000, 'description');
    fieldCount++;
  }

  if (hasOwn(body, 'unit') && body.unit !== undefined) {
    patch.unit = optionalTrimmedString(body.unit, 30, 'unit');
    fieldCount++;
  }

  if (hasOwn(body, 'defaultRate') && body.defaultRate !== undefined) {
    patch.hasDefaultRate = true;
    patch.defaultRate = parseOptionalRateDecimal(body.defaultRate);
    fieldCount++;
  }

  if (hasOwn(body, 'hsnSacCode') && body.hsnSacCode !== undefined) {
    const hsnSacCode = optionalTrimmedString(body.hsnSacCode, 16, 'hsnSacCode');
    if (hsnSacCode && !HSN_SAC_REGEX.test(hsnSacCode)) {
      throw new HttpError(
        400,
        'HSN/SAC code must contain digits only (up to 16 digits).',
        'VALIDATION_ERROR',
        { hsnSacCode: 'Enter digits only (max 16 digits).' }
      );
    }
    patch.hsnSacCode = hsnSacCode;
    fieldCount++;
  }

  if (hasOwn(body, 'taxClassification') && body.taxClassification !== undefined) {
    patch.hasTaxClassification = true;
    patch.taxClassification = parseOptionalTaxClassification(body.taxClassification);
    fieldCount++;
  }

  if (hasOwn(body, 'defaultGstRate') && body.defaultGstRate !== undefined) {
    patch.hasDefaultGstRate = true;
    patch.defaultGstRate = parseOptionalGstRateDecimal(body.defaultGstRate);
    fieldCount++;
  }

  if (hasOwn(body, 'priceIncludesGst') && body.priceIncludesGst !== undefined) {
    if (body.priceIncludesGst !== null && typeof body.priceIncludesGst !== 'boolean') {
      throw new HttpError(400, 'priceIncludesGst must be a boolean or null.', 'VALIDATION_ERROR', {
        priceIncludesGst: 'Invalid value.',
      });
    }
    patch.hasPriceIncludesGst = true;
    patch.priceIncludesGst = body.priceIncludesGst;
    fieldCount++;
  }

  if (patch.hasTaxClassification && patch.hasDefaultGstRate) {
    assertCompatibleItemTaxDefaults(patch.taxClassification ?? null, patch.defaultGstRate ?? null);
  }

  if (fieldCount === 0) {
    throw new HttpError(
      400,
      'Provide at least one item field to update.',
      'VALIDATION_ERROR'
    );
  }

  return patch;
}

export function validateMasterStatusInput(rawBody: unknown): {
  active: boolean;
  expectedRevision: number;
} {
  const body = assertPlainObject(rawBody);
  for (const key of Object.keys(body)) {
    if (!ALLOWED_STATUS_KEYS.has(key)) {
      throw new HttpError(
        400,
        `Field "${key}" is not allowed for status updates.`,
        'VALIDATION_ERROR',
        { [key]: 'Field is not allowed.' }
      );
    }
  }

  const rawStatus = body.status;
  if (rawStatus !== 'active' && rawStatus !== 'archived') {
    throw new HttpError(
      400,
      'Status must be "active" or "archived".',
      'VALIDATION_ERROR',
      { status: 'Must be "active" or "archived".' }
    );
  }

  const expectedRevision = parseRequiredExpectedRevision(body.expectedRevision);
  return {
    active: rawStatus === 'active',
    expectedRevision,
  };
}
