import crypto from 'crypto';
import mongoose from 'mongoose';
import { HttpError } from '../utils/httpError';
import { MAX_DOCUMENT_LINES } from '../domain/documents/calculation/decimal';
import {
  FY_CODE_REGEX,
  MAX_SEQUENCE_NUMBER,
  validateNumberPrefix,
} from '../domain/documents/numbering/financialYear';
import { isValidDomesticStateCode } from '../domain/documents/validation/indiaStates';
import type { DocumentType } from '../types/document';
import type { ItemTaxClassification, ItemType, MasterAddress } from '../types/master';
import type { DiscountType } from '../domain/documents/calculation/discounts';
import type { DocumentTaxMode } from '../domain/documents/calculation/calculateDocument';

const VALID_DOC_TYPES = new Set<DocumentType>(['invoice', 'quotation', 'challan']);
const VALID_TAX_MODES = new Set<DocumentTaxMode>(['gst', 'non_gst']);
const VALID_ITEM_TYPES = new Set<ItemType>(['product', 'service', 'job_work']);
const VALID_DISCOUNT_TYPES = new Set<DiscountType>(['none', 'percentage', 'fixed']);
const VALID_TAX_CLASSIFICATIONS = new Set<ItemTaxClassification>([
  'taxable',
  'non_gst',
  'exempt',
  'nil_rated',
  'zero_rated',
]);

const FORBIDDEN_DOC_KEYS = new Set([
  'businessId',
  'ownerUserId',
  'userId',
  'createdByUserId',
  'role',
  '_id',
  'id',
  'status',
  'revision',
  'documentNumber',
  'documentDate',
  'financialYear',
  'issuedAt',
  'issuerSnapshot',
  'totals',
  'templateVersionId',
  'brandingAssetIds',
  'issuanceState',
  'calculationVersion',
  'schemaVersion',
  'createdAt',
  'updatedAt',
  'lastAllocated',
  'sequenceVersion',
  'pendingReservation',
  'configLocked',
]);

const ALLOWED_CREATE_KEYS = new Set([
  'type',
  'taxMode',
  'placeOfSupplyCode',
  'customerId',
  'customerSnapshot',
  'lines',
  'typeDetails',
  'terms',
  'notes',
]);

const ALLOWED_PATCH_KEYS = new Set([
  'expectedRevision',
  'taxMode',
  'placeOfSupplyCode',
  'customerId',
  'customerSnapshot',
  'lines',
  'typeDetails',
  'terms',
  'notes',
]);

const ALLOWED_CALC_KEYS = new Set([
  'taxMode',
  'placeOfSupplyCode',
  'lines',
]);

const ALLOWED_LINE_KEYS = new Set([
  'lineId',
  'catalogItemId',
  'itemType',
  'name',
  'description',
  'unit',
  'hsnSacCode',
  'quantity',
  'unitRate',
  'priceIncludesGst',
  'taxClassification',
  'gstRate',
  'discount',
]);

const ALLOWED_PARTY_KEYS = new Set([
  'name',
  'contactPerson',
  'phone',
  'whatsapp',
  'email',
  'gstin',
  'pan',
  'billingAddress',
  'shippingAddress',
]);

const ALLOWED_ADDRESS_KEYS = new Set([
  'line1',
  'line2',
  'city',
  'state',
  'stateCode',
  'pinCode',
]);

const ALLOWED_ISSUE_KEYS = new Set(['expectedRevision']);
const ALLOWED_SEQ_CONFIG_KEYS = new Set(['prefix', 'startingNumber', 'financialYear', 'expectedVersion']);

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function assertPlainObject(raw: unknown, msg = 'Invalid request body.'): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new HttpError(400, msg, 'VALIDATION_ERROR');
  }
  return raw as Record<string, unknown>;
}

function assertAllowedKeys(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  prefix = ''
): void {
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_DOC_KEYS.has(key)) {
      throw new HttpError(
        400,
        `Field "${prefix}${key}" is server-authoritative and cannot be supplied by clients.`,
        'VALIDATION_ERROR',
        { [`${prefix}${key}`]: 'Server-managed field.' }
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

function optTrimStr(raw: unknown, maxLen: number, field: string): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') {
    throw new HttpError(400, `${field} must be a string.`, 'VALIDATION_ERROR', {
      [field]: 'Must be a string.',
    });
  }
  const trimmed = raw.trim();
  if (trimmed.length > maxLen) {
    throw new HttpError(400, `${field} must not exceed ${maxLen} characters.`, 'VALIDATION_ERROR', {
      [field]: `Maximum ${maxLen} characters.`,
    });
  }
  return trimmed;
}

export function assertValidDocumentId(id: string, label = 'document ID'): string {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new HttpError(400, `Invalid ${label}.`, 'INVALID_ID');
  }
  return id;
}

export function parseIdempotencyKeyHeader(
  raw: unknown,
  options: { required: boolean }
): string | undefined {
  if (raw === undefined || raw === null || raw === '') {
    if (options.required) {
      throw new HttpError(
        400,
        'Idempotency-Key header is required for this operation.',
        'MISSING_IDEMPOTENCY_KEY'
      );
    }
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'Invalid Idempotency-Key header.', 'INVALID_IDEMPOTENCY_KEY');
  }
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 128 || !/^[a-zA-Z0-9._:-]+$/.test(trimmed)) {
    throw new HttpError(
      400,
      'Idempotency-Key must be 8–128 characters using letters, numbers, ".", "_", ":", or "-".',
      'INVALID_IDEMPOTENCY_KEY'
    );
  }
  return trimmed;
}

function validateAddress(raw: unknown, prefix: string): MasterAddress {
  if (raw === undefined || raw === null) {
    return { line1: '', line2: '', city: '', state: '', stateCode: '', pinCode: '' };
  }
  const obj = assertPlainObject(raw, `${prefix} must be an object.`);
  assertAllowedKeys(obj, ALLOWED_ADDRESS_KEYS, `${prefix}.`);
  return {
    line1: optTrimStr(obj.line1, 200, `${prefix}.line1`),
    line2: optTrimStr(obj.line2, 200, `${prefix}.line2`),
    city: optTrimStr(obj.city, 100, `${prefix}.city`),
    state: optTrimStr(obj.state, 100, `${prefix}.state`),
    stateCode: optTrimStr(obj.stateCode, 10, `${prefix}.stateCode`),
    pinCode: optTrimStr(obj.pinCode, 10, `${prefix}.pinCode`),
  };
}

export interface ValidatedPartyInput {
  name?: string;
  contactPerson?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  gstin?: string;
  pan?: string;
  billingAddress?: MasterAddress;
  shippingAddress?: MasterAddress;
}

function validatePartyInput(raw: unknown): ValidatedPartyInput {
  const obj = assertPlainObject(raw, 'customerSnapshot must be an object.');
  assertAllowedKeys(obj, ALLOWED_PARTY_KEYS, 'customerSnapshot.');
  const out: ValidatedPartyInput = {};
  if (hasOwn(obj, 'name')) out.name = optTrimStr(obj.name, 160, 'customerSnapshot.name');
  if (hasOwn(obj, 'contactPerson')) {
    out.contactPerson = optTrimStr(obj.contactPerson, 120, 'customerSnapshot.contactPerson');
  }
  if (hasOwn(obj, 'phone')) out.phone = optTrimStr(obj.phone, 30, 'customerSnapshot.phone');
  if (hasOwn(obj, 'whatsapp')) out.whatsapp = optTrimStr(obj.whatsapp, 30, 'customerSnapshot.whatsapp');
  if (hasOwn(obj, 'email')) out.email = optTrimStr(obj.email, 160, 'customerSnapshot.email').toLowerCase();
  if (hasOwn(obj, 'gstin')) out.gstin = optTrimStr(obj.gstin, 15, 'customerSnapshot.gstin').toUpperCase();
  if (hasOwn(obj, 'pan')) out.pan = optTrimStr(obj.pan, 10, 'customerSnapshot.pan').toUpperCase();
  if (hasOwn(obj, 'billingAddress')) {
    out.billingAddress = validateAddress(obj.billingAddress, 'customerSnapshot.billingAddress');
  }
  if (hasOwn(obj, 'shippingAddress')) {
    out.shippingAddress = validateAddress(obj.shippingAddress, 'customerSnapshot.shippingAddress');
  }
  return out;
}

export interface ValidatedLineInput {
  lineId: string;
  catalogItemId?: string | null;
  itemType?: ItemType;
  name?: string;
  description?: string;
  unit?: string;
  hsnSacCode?: string;
  quantity: string;
  unitRate?: string;
  priceIncludesGst?: boolean;
  taxClassification?: ItemTaxClassification;
  gstRate?: string | null;
  discount?: {
    type: DiscountType;
    value?: string | null;
  };
}

function validateLines(raw: unknown): ValidatedLineInput[] {
  if (!Array.isArray(raw)) {
    throw new HttpError(400, 'lines must be an array.', 'VALIDATION_ERROR', {
      lines: 'Must be an array.',
    });
  }
  if (raw.length > MAX_DOCUMENT_LINES) {
    throw new HttpError(
      400,
      `A document may contain at most ${MAX_DOCUMENT_LINES} lines.`,
      'VALIDATION_ERROR',
      { lines: `Maximum ${MAX_DOCUMENT_LINES} lines.` }
    );
  }

  return raw.map((entry, idx) => {
    const prefix = `lines[${idx}]`;
    const obj = assertPlainObject(entry, `${prefix} must be an object.`);
    assertAllowedKeys(obj, ALLOWED_LINE_KEYS, `${prefix}.`);

    const lineId =
      typeof obj.lineId === 'string' && obj.lineId.trim()
        ? optTrimStr(obj.lineId, 64, `${prefix}.lineId`)
        : crypto.randomUUID();

    let catalogItemId: string | null | undefined;
    if (hasOwn(obj, 'catalogItemId')) {
      if (obj.catalogItemId === null || obj.catalogItemId === '') {
        catalogItemId = null;
      } else if (
        typeof obj.catalogItemId === 'string' &&
        mongoose.Types.ObjectId.isValid(obj.catalogItemId)
      ) {
        catalogItemId = obj.catalogItemId;
      } else {
        throw new HttpError(400, `${prefix}.catalogItemId must be a valid ID.`, 'VALIDATION_ERROR');
      }
    }

    let itemType: ItemType | undefined;
    if (hasOwn(obj, 'itemType') && obj.itemType !== undefined && obj.itemType !== null) {
      if (typeof obj.itemType !== 'string' || !VALID_ITEM_TYPES.has(obj.itemType as ItemType)) {
        throw new HttpError(400, `${prefix}.itemType is invalid.`, 'VALIDATION_ERROR');
      }
      itemType = obj.itemType as ItemType;
    }

    if (typeof obj.quantity !== 'string' || !obj.quantity.trim()) {
      throw new HttpError(
        400,
        `${prefix}.quantity must be an exact decimal string.`,
        'VALIDATION_ERROR'
      );
    }

    let unitRate: string | undefined;
    if (hasOwn(obj, 'unitRate') && obj.unitRate !== undefined && obj.unitRate !== null) {
      if (typeof obj.unitRate !== 'string') {
        throw new HttpError(
          400,
          `${prefix}.unitRate must be an exact decimal string.`,
          'VALIDATION_ERROR'
        );
      }
      unitRate = obj.unitRate.trim();
    }

    let taxClassification: ItemTaxClassification | undefined;
    if (
      hasOwn(obj, 'taxClassification') &&
      obj.taxClassification !== undefined &&
      obj.taxClassification !== null
    ) {
      if (
        typeof obj.taxClassification !== 'string' ||
        !VALID_TAX_CLASSIFICATIONS.has(obj.taxClassification as ItemTaxClassification)
      ) {
        throw new HttpError(400, `${prefix}.taxClassification is invalid.`, 'VALIDATION_ERROR');
      }
      taxClassification = obj.taxClassification as ItemTaxClassification;
    }

    let gstRate: string | null | undefined;
    if (hasOwn(obj, 'gstRate')) {
      if (obj.gstRate === null || obj.gstRate === '') {
        gstRate = null;
      } else if (typeof obj.gstRate === 'string') {
        gstRate = obj.gstRate.trim();
      } else {
        throw new HttpError(
          400,
          `${prefix}.gstRate must be a decimal string or null.`,
          'VALIDATION_ERROR'
        );
      }
    }

    if (hasOwn(obj, 'priceIncludesGst') && typeof obj.priceIncludesGst !== 'boolean') {
      throw new HttpError(400, `${prefix}.priceIncludesGst must be a boolean.`, 'VALIDATION_ERROR');
    }

    let discount: ValidatedLineInput['discount'];
    if (hasOwn(obj, 'discount') && obj.discount !== undefined && obj.discount !== null) {
      const dObj = assertPlainObject(obj.discount, `${prefix}.discount must be an object.`);
      for (const k of Object.keys(dObj)) {
        if (k !== 'type' && k !== 'value') {
          throw new HttpError(400, `Unknown field "${prefix}.discount.${k}".`, 'VALIDATION_ERROR');
        }
      }
      if (
        typeof dObj.type !== 'string' ||
        !VALID_DISCOUNT_TYPES.has(dObj.type as DiscountType)
      ) {
        throw new HttpError(400, `${prefix}.discount.type must be none, percentage, or fixed.`, 'VALIDATION_ERROR');
      }
      let dVal: string | null | undefined;
      if (dObj.value === null || dObj.value === undefined || dObj.value === '') {
        dVal = null;
      } else if (typeof dObj.value === 'string') {
        dVal = dObj.value.trim();
      } else {
        throw new HttpError(400, `${prefix}.discount.value must be a decimal string.`, 'VALIDATION_ERROR');
      }
      discount = { type: dObj.type as DiscountType, value: dVal };
    }

    const hsnSacCode = hasOwn(obj, 'hsnSacCode')
      ? optTrimStr(obj.hsnSacCode, 16, `${prefix}.hsnSacCode`)
      : undefined;
    if (hsnSacCode && !/^[0-9]{1,16}$/.test(hsnSacCode)) {
      throw new HttpError(400, `${prefix}.hsnSacCode must contain digits only.`, 'VALIDATION_ERROR');
    }

    return {
      lineId,
      catalogItemId,
      itemType,
      name: hasOwn(obj, 'name') ? optTrimStr(obj.name, 160, `${prefix}.name`) : undefined,
      description: hasOwn(obj, 'description')
        ? optTrimStr(obj.description, 1000, `${prefix}.description`)
        : undefined,
      unit: hasOwn(obj, 'unit') ? optTrimStr(obj.unit, 30, `${prefix}.unit`) : undefined,
      hsnSacCode,
      quantity: obj.quantity.trim(),
      unitRate,
      priceIncludesGst: obj.priceIncludesGst as boolean | undefined,
      taxClassification,
      gstRate,
      discount,
    };
  });
}

function validatePlaceOfSupplyCode(raw: unknown): string {
  const code = optTrimStr(raw, 10, 'placeOfSupplyCode');
  if (code && !isValidDomesticStateCode(code)) {
    throw new HttpError(
      400,
      'Invalid or unsupported domestic place of supply state/UT code.',
      'VALIDATION_ERROR',
      { placeOfSupplyCode: 'Enter a valid 2-digit Indian GST state/UT code.' }
    );
  }
  return code;
}

export function assertEnabledDocumentType(raw: unknown): DocumentType {
  if (typeof raw !== 'string' || !VALID_DOC_TYPES.has(raw as DocumentType)) {
    throw new HttpError(400, 'Invalid document type.', 'VALIDATION_ERROR');
  }
  if (raw !== 'invoice') {
    throw new HttpError(
      403,
      `Document type "${raw}" is structurally reserved but disabled until its approved phase.`,
      'DOCUMENT_TYPE_NOT_ENABLED'
    );
  }
  return raw as DocumentType;
}

export function validateCalculateInput(rawBody: unknown) {
  const body = assertPlainObject(rawBody);
  assertAllowedKeys(body, ALLOWED_CALC_KEYS);

  if (typeof body.taxMode !== 'string' || !VALID_TAX_MODES.has(body.taxMode as DocumentTaxMode)) {
    throw new HttpError(400, 'taxMode must be "gst" or "non_gst".', 'VALIDATION_ERROR');
  }
  const placeOfSupplyCode = hasOwn(body, 'placeOfSupplyCode')
    ? validatePlaceOfSupplyCode(body.placeOfSupplyCode)
    : '';
  const lines = validateLines(body.lines);
  return {
    taxMode: body.taxMode as DocumentTaxMode,
    placeOfSupplyCode,
    lines,
  };
}

export function validateCreateDraftInput(rawBody: unknown) {
  const body = assertPlainObject(rawBody);
  assertAllowedKeys(body, ALLOWED_CREATE_KEYS);

  const type = assertEnabledDocumentType(body.type);
  if (typeof body.taxMode !== 'string' || !VALID_TAX_MODES.has(body.taxMode as DocumentTaxMode)) {
    throw new HttpError(400, 'taxMode must be "gst" or "non_gst".', 'VALIDATION_ERROR');
  }

  let customerId: string | null = null;
  if (hasOwn(body, 'customerId') && body.customerId !== null && body.customerId !== '') {
    if (typeof body.customerId !== 'string' || !mongoose.Types.ObjectId.isValid(body.customerId)) {
      throw new HttpError(400, 'Invalid customerId.', 'VALIDATION_ERROR');
    }
    customerId = body.customerId;
  }

  const placeOfSupplyCode = hasOwn(body, 'placeOfSupplyCode')
    ? validatePlaceOfSupplyCode(body.placeOfSupplyCode)
    : '';
  const customerSnapshot = hasOwn(body, 'customerSnapshot') && body.customerSnapshot !== null
    ? validatePartyInput(body.customerSnapshot)
    : undefined;
  const lines = hasOwn(body, 'lines') ? validateLines(body.lines) : [];
  const terms = optTrimStr(body.terms, 2000, 'terms');
  const notes = optTrimStr(body.notes, 2000, 'notes');

  return {
    type,
    taxMode: body.taxMode as DocumentTaxMode,
    placeOfSupplyCode,
    customerId,
    customerSnapshot,
    lines,
    terms,
    notes,
  };
}

export function validatePatchDraftInput(rawBody: unknown) {
  const body = assertPlainObject(rawBody);
  assertAllowedKeys(body, ALLOWED_PATCH_KEYS);

  if (
    typeof body.expectedRevision !== 'number' ||
    !Number.isInteger(body.expectedRevision) ||
    body.expectedRevision < 0
  ) {
    throw new HttpError(
      400,
      'expectedRevision is required and must be a non-negative integer.',
      'VALIDATION_ERROR'
    );
  }

  const patch: {
    expectedRevision: number;
    taxMode?: DocumentTaxMode;
    placeOfSupplyCode?: string;
    customerId?: string | null;
    hasCustomerId: boolean;
    customerSnapshot?: ValidatedPartyInput;
    lines?: ValidatedLineInput[];
    terms?: string;
    notes?: string;
  } = {
    expectedRevision: body.expectedRevision,
    hasCustomerId: false,
  };
  let fieldCount = 0;

  if (hasOwn(body, 'taxMode') && body.taxMode !== undefined) {
    if (typeof body.taxMode !== 'string' || !VALID_TAX_MODES.has(body.taxMode as DocumentTaxMode)) {
      throw new HttpError(400, 'taxMode must be "gst" or "non_gst".', 'VALIDATION_ERROR');
    }
    patch.taxMode = body.taxMode as DocumentTaxMode;
    fieldCount++;
  }
  if (hasOwn(body, 'placeOfSupplyCode') && body.placeOfSupplyCode !== undefined) {
    patch.placeOfSupplyCode = validatePlaceOfSupplyCode(body.placeOfSupplyCode);
    fieldCount++;
  }
  if (hasOwn(body, 'customerId') && body.customerId !== undefined) {
    patch.hasCustomerId = true;
    if (body.customerId === null || body.customerId === '') {
      patch.customerId = null;
    } else if (
      typeof body.customerId === 'string' &&
      mongoose.Types.ObjectId.isValid(body.customerId)
    ) {
      patch.customerId = body.customerId;
    } else {
      throw new HttpError(400, 'Invalid customerId.', 'VALIDATION_ERROR');
    }
    fieldCount++;
  }
  if (hasOwn(body, 'customerSnapshot') && body.customerSnapshot !== undefined) {
    patch.customerSnapshot = validatePartyInput(body.customerSnapshot);
    fieldCount++;
  }
  if (hasOwn(body, 'lines') && body.lines !== undefined) {
    patch.lines = validateLines(body.lines);
    fieldCount++;
  }
  if (hasOwn(body, 'terms') && body.terms !== undefined) {
    patch.terms = optTrimStr(body.terms, 2000, 'terms');
    fieldCount++;
  }
  if (hasOwn(body, 'notes') && body.notes !== undefined) {
    patch.notes = optTrimStr(body.notes, 2000, 'notes');
    fieldCount++;
  }

  if (fieldCount === 0) {
    throw new HttpError(400, 'Provide at least one draft field to update.', 'VALIDATION_ERROR');
  }

  return patch;
}

export function validateDeleteRevision(rawQueryOrBody: unknown): number {
  const obj =
    rawQueryOrBody && typeof rawQueryOrBody === 'object'
      ? (rawQueryOrBody as Record<string, unknown>)
      : {};
  const raw = obj.expectedRevision;
  const parsed = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
  if (typeof parsed !== 'number' || !Number.isInteger(parsed) || parsed < 0) {
    throw new HttpError(
      400,
      'expectedRevision is required and must be a non-negative integer.',
      'VALIDATION_ERROR'
    );
  }
  return parsed;
}

export function validateIssueInput(rawBody: unknown): { expectedRevision?: number } {
  if (rawBody === undefined || rawBody === null) return {};
  const body = assertPlainObject(rawBody);
  assertAllowedKeys(body, ALLOWED_ISSUE_KEYS);
  if (body.expectedRevision === undefined) return {};
  if (
    typeof body.expectedRevision !== 'number' ||
    !Number.isInteger(body.expectedRevision) ||
    body.expectedRevision < 0
  ) {
    throw new HttpError(400, 'expectedRevision must be a non-negative integer.', 'VALIDATION_ERROR');
  }
  return { expectedRevision: body.expectedRevision };
}

export function validateSequenceConfigInput(rawDocType: unknown, rawBody: unknown) {
  if (typeof rawDocType !== 'string' || !VALID_DOC_TYPES.has(rawDocType as DocumentType)) {
    throw new HttpError(
      400,
      'Document type must be invoice, quotation, or challan.',
      'VALIDATION_ERROR'
    );
  }
  const body = assertPlainObject(rawBody);
  assertAllowedKeys(body, ALLOWED_SEQ_CONFIG_KEYS);

  let prefix: string;
  try {
    prefix = validateNumberPrefix(String(body.prefix ?? ''));
  } catch (err) {
    throw new HttpError(
      400,
      err instanceof Error ? err.message : 'Invalid numbering prefix.',
      'VALIDATION_ERROR',
      { prefix: 'Use 1–4 uppercase letters or digits (A–Z, 0–9).' }
    );
  }

  const startingNumber = body.startingNumber;
  if (
    typeof startingNumber !== 'number' ||
    !Number.isInteger(startingNumber) ||
    startingNumber < 1 ||
    startingNumber > MAX_SEQUENCE_NUMBER
  ) {
    throw new HttpError(
      400,
      `startingNumber must be an integer between 1 and ${MAX_SEQUENCE_NUMBER}.`,
      'VALIDATION_ERROR',
      { startingNumber: `Use an integer from 1 to ${MAX_SEQUENCE_NUMBER}.` }
    );
  }

  let financialYear: string | undefined;
  if (body.financialYear !== undefined && body.financialYear !== null && body.financialYear !== '') {
    if (typeof body.financialYear !== 'string' || !FY_CODE_REGEX.test(body.financialYear.trim())) {
      throw new HttpError(
        400,
        'financialYear must match YY-YY format (e.g. "26-27").',
        'VALIDATION_ERROR'
      );
    }
    financialYear = body.financialYear.trim();
  }

  let expectedVersion: number | undefined;
  if (body.expectedVersion !== undefined) {
    if (
      typeof body.expectedVersion !== 'number' ||
      !Number.isInteger(body.expectedVersion) ||
      body.expectedVersion < 0
    ) {
      throw new HttpError(400, 'expectedVersion must be a non-negative integer.', 'VALIDATION_ERROR');
    }
    expectedVersion = body.expectedVersion;
  }

  return {
    documentType: rawDocType as DocumentType,
    prefix,
    startingNumber,
    financialYear,
    expectedVersion,
  };
}
