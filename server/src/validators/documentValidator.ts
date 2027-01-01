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
import type { ChallanMovementPurpose, DocumentType } from '../types/document';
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
  'type',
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
  'declaredUnitValue',
]);

const ALLOWED_QUOTATION_DETAIL_KEYS = new Set([
  'validityDate',
  'referenceNumber',
  'deliveryLeadTime',
]);

const ALLOWED_CHALLAN_DETAIL_KEYS = new Set([
  'movementPurpose',
  'movementPurposeCustom',
  'referenceNumber',
  'dispatchDate',
  'transporterName',
  'vehicleNumber',
  'transportReference',
]);

const VALID_CHALLAN_PURPOSES = new Set<ChallanMovementPurpose>([
  'job_work',
  'goods_transfer',
  'return',
  'other',
]);

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function validateOptionalDateOnly(raw: unknown, field: string): string {
  const s = optTrimStr(raw, 10, field);
  if (!s) return '';
  if (!DATE_ONLY_REGEX.test(s)) {
    throw new HttpError(400, `${field} must use YYYY-MM-DD format.`, 'VALIDATION_ERROR', {
      [field]: 'Use YYYY-MM-DD format.',
    });
  }
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new HttpError(400, `${field} is not a valid calendar date.`, 'VALIDATION_ERROR', {
      [field]: 'Enter a valid calendar date.',
    });
  }
  return s;
}

export function validateTypeDetails(
  docType: DocumentType,
  raw: unknown
): Record<string, unknown> {
  if (raw === undefined || raw === null) return {};
  const obj = assertPlainObject(raw, 'typeDetails must be an object.');

  if (docType === 'invoice') {
    const keys = Object.keys(obj);
    if (keys.length > 0) {
      throw new HttpError(
        400,
        `Field "typeDetails.${keys[0]}" is not allowed for invoice documents.`,
        'VALIDATION_ERROR'
      );
    }
    return {};
  }

  if (docType === 'quotation') {
    assertAllowedKeys(obj, ALLOWED_QUOTATION_DETAIL_KEYS, 'typeDetails.');
    return {
      validityDate: validateOptionalDateOnly(obj.validityDate, 'typeDetails.validityDate'),
      referenceNumber: optTrimStr(obj.referenceNumber, 80, 'typeDetails.referenceNumber'),
      deliveryLeadTime: optTrimStr(obj.deliveryLeadTime, 80, 'typeDetails.deliveryLeadTime'),
    };
  }

  assertAllowedKeys(obj, ALLOWED_CHALLAN_DETAIL_KEYS, 'typeDetails.');
  const rawPurpose = optTrimStr(obj.movementPurpose, 30, 'typeDetails.movementPurpose');
  if (rawPurpose && !VALID_CHALLAN_PURPOSES.has(rawPurpose as ChallanMovementPurpose)) {
    throw new HttpError(
      400,
      'movementPurpose must be job_work, goods_transfer, return, or other.',
      'VALIDATION_ERROR',
      { 'typeDetails.movementPurpose': 'Invalid movement purpose.' }
    );
  }
  return {
    movementPurpose: rawPurpose,
    movementPurposeCustom: optTrimStr(obj.movementPurposeCustom, 120, 'typeDetails.movementPurposeCustom'),
    referenceNumber: optTrimStr(obj.referenceNumber, 80, 'typeDetails.referenceNumber'),
    dispatchDate: validateOptionalDateOnly(obj.dispatchDate, 'typeDetails.dispatchDate'),
    transporterName: optTrimStr(obj.transporterName, 120, 'typeDetails.transporterName'),
    vehicleNumber: optTrimStr(obj.vehicleNumber, 30, 'typeDetails.vehicleNumber').toUpperCase(),
    transportReference: optTrimStr(obj.transportReference, 80, 'typeDetails.transportReference'),
  };
}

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
  declaredUnitValue?: string | null;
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

    // Deterministic fallback ensures identical omitted-lineId payloads hash identically under retries.
    const lineId =
      typeof obj.lineId === 'string' && obj.lineId.trim()
        ? optTrimStr(obj.lineId, 64, `${prefix}.lineId`)
        : `line-${idx + 1}`;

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

    let declaredUnitValue: string | null | undefined;
    if (hasOwn(obj, 'declaredUnitValue')) {
      if (obj.declaredUnitValue === null || obj.declaredUnitValue === '') {
        declaredUnitValue = null;
      } else if (typeof obj.declaredUnitValue === 'string') {
        declaredUnitValue = obj.declaredUnitValue.trim();
      } else {
        throw new HttpError(
          400,
          `${prefix}.declaredUnitValue must be a decimal string or null.`,
          'VALIDATION_ERROR'
        );
      }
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
      declaredUnitValue,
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
    throw new HttpError(400, 'Invalid document type. Must be invoice, quotation, or challan.', 'VALIDATION_ERROR');
  }
  return raw as DocumentType;
}

function assertLineCompatibilityForType(
  docType: DocumentType,
  lines: ValidatedLineInput[]
): void {
  if (docType === 'challan') {
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.gstRate !== undefined && l.gstRate !== null && l.gstRate !== '') {
        throw new HttpError(
          400,
          `lines[${i}].gstRate is not allowed on delivery challans.`,
          'VALIDATION_ERROR'
        );
      }
      if (l.priceIncludesGst === true) {
        throw new HttpError(
          400,
          `lines[${i}].priceIncludesGst is not allowed on delivery challans.`,
          'VALIDATION_ERROR'
        );
      }
      if (l.taxClassification && l.taxClassification !== 'non_gst') {
        throw new HttpError(
          400,
          `lines[${i}].taxClassification "${l.taxClassification}" is not allowed on delivery challans.`,
          'VALIDATION_ERROR'
        );
      }
      if (l.discount && l.discount.type !== 'none') {
        throw new HttpError(
          400,
          `lines[${i}].discount is not allowed on delivery challans.`,
          'VALIDATION_ERROR'
        );
      }
    }
  } else {
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].declaredUnitValue !== undefined) {
        throw new HttpError(
          400,
          `lines[${i}].declaredUnitValue is only supported on delivery challans.`,
          'VALIDATION_ERROR'
        );
      }
    }
  }
}

export function validateCalculateInput(rawBody: unknown) {
  const body = assertPlainObject(rawBody);
  assertAllowedKeys(body, ALLOWED_CALC_KEYS);

  const type: DocumentType = hasOwn(body, 'type') && body.type !== undefined
    ? assertEnabledDocumentType(body.type)
    : 'invoice';

  const taxMode: DocumentTaxMode =
    type === 'challan'
      ? 'non_gst'
      : (() => {
          if (typeof body.taxMode !== 'string' || !VALID_TAX_MODES.has(body.taxMode as DocumentTaxMode)) {
            throw new HttpError(400, 'taxMode must be "gst" or "non_gst".', 'VALIDATION_ERROR');
          }
          return body.taxMode as DocumentTaxMode;
        })();

  if (type === 'challan' && hasOwn(body, 'taxMode') && body.taxMode !== 'non_gst') {
    throw new HttpError(
      400,
      'Delivery challans do not support GST taxMode in Phase 8.',
      'VALIDATION_ERROR'
    );
  }

  const placeOfSupplyCode = hasOwn(body, 'placeOfSupplyCode')
    ? validatePlaceOfSupplyCode(body.placeOfSupplyCode)
    : '';
  const lines = validateLines(body.lines);
  assertLineCompatibilityForType(type, lines);
  return {
    type,
    taxMode,
    placeOfSupplyCode,
    lines,
  };
}

export function validateCreateDraftInput(rawBody: unknown) {
  const body = assertPlainObject(rawBody);
  assertAllowedKeys(body, ALLOWED_CREATE_KEYS);

  const type = assertEnabledDocumentType(body.type);
  let taxMode: DocumentTaxMode = 'non_gst';
  if (type === 'challan') {
    if (hasOwn(body, 'taxMode') && body.taxMode !== undefined && body.taxMode !== 'non_gst') {
      throw new HttpError(
        400,
        'Delivery challans do not support GST taxMode in Phase 8.',
        'VALIDATION_ERROR'
      );
    }
    taxMode = 'non_gst';
  } else {
    if (typeof body.taxMode !== 'string' || !VALID_TAX_MODES.has(body.taxMode as DocumentTaxMode)) {
      throw new HttpError(400, 'taxMode must be "gst" or "non_gst".', 'VALIDATION_ERROR');
    }
    taxMode = body.taxMode as DocumentTaxMode;
  }

  let customerId: string | null = null;
  if (hasOwn(body, 'customerId') && body.customerId !== null && body.customerId !== '') {
    if (typeof body.customerId !== 'string' || !mongoose.Types.ObjectId.isValid(body.customerId)) {
      throw new HttpError(400, 'Invalid customerId.', 'VALIDATION_ERROR');
    }
    customerId = body.customerId;
  }

  const placeOfSupplyCode =
    type === 'challan'
      ? ''
      : hasOwn(body, 'placeOfSupplyCode')
        ? validatePlaceOfSupplyCode(body.placeOfSupplyCode)
        : '';
  const customerSnapshot = hasOwn(body, 'customerSnapshot') && body.customerSnapshot !== null
    ? validatePartyInput(body.customerSnapshot)
    : undefined;
  const lines = hasOwn(body, 'lines') ? validateLines(body.lines) : [];
  assertLineCompatibilityForType(type, lines);
  const typeDetails = validateTypeDetails(type, body.typeDetails);
  const terms = optTrimStr(body.terms, 2000, 'terms');
  const notes = optTrimStr(body.notes, 2000, 'notes');

  return {
    type,
    taxMode,
    placeOfSupplyCode,
    customerId,
    customerSnapshot,
    lines,
    typeDetails,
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
    typeDetails?: Record<string, unknown>;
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
  if (hasOwn(body, 'typeDetails') && body.typeDetails !== undefined) {
    patch.typeDetails = assertPlainObject(body.typeDetails, 'typeDetails must be an object.');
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

export { assertLineCompatibilityForType };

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

export function validateListDraftsQuery(rawQuery: Record<string, unknown>) {
  const rawType = typeof rawQuery.type === 'string' && rawQuery.type.trim()
    ? rawQuery.type.trim()
    : 'invoice';
  const type = assertEnabledDocumentType(rawType);

  const rawPage = typeof rawQuery.page === 'string' && /^\d+$/.test(rawQuery.page)
    ? Number(rawQuery.page)
    : 1;
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  const rawLimit = typeof rawQuery.limit === 'string' && /^\d+$/.test(rawQuery.limit)
    ? Number(rawQuery.limit)
    : 20;
  const limit = Number.isInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, 50) : 20;

  const q = typeof rawQuery.q === 'string' ? rawQuery.q.trim().slice(0, 100) : '';

  const rawStatus = typeof rawQuery.status === 'string' ? rawQuery.status.trim() : 'all';
  if (rawStatus !== 'all' && rawStatus !== 'draft' && rawStatus !== 'issuance_pending') {
    throw new HttpError(
      400,
      'status filter must be "all", "draft", or "issuance_pending".',
      'VALIDATION_ERROR'
    );
  }

  return {
    type,
    page,
    limit,
    q,
    status: rawStatus as 'all' | 'draft' | 'issuance_pending',
  };
}

export function parseOptionalTypeQuery(raw: unknown): DocumentType | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  return assertEnabledDocumentType(raw);
}

export function parseRequiredExpectedRevisionQuery(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') {
    throw new HttpError(
      400,
      'expectedRevision query parameter is required.',
      'VALIDATION_ERROR'
    );
  }
  const parsed = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
  if (typeof parsed !== 'number' || !Number.isInteger(parsed) || parsed < 0) {
    throw new HttpError(
      400,
      'expectedRevision must be a non-negative integer.',
      'VALIDATION_ERROR'
    );
  }
  return parsed;
}

export type HistoryDateField = 'updatedAt' | 'createdAt' | 'documentDate';
export type HistorySortOrder = 'newest' | 'oldest';

export interface ValidatedHistoryQuery {
  type: 'all' | DocumentType;
  status: 'all' | 'draft' | 'issuance_pending' | 'issued';
  q: string;
  dateField: HistoryDateField;
  from: string;
  to: string;
  financialYear: string;
  sort: HistorySortOrder;
  page: number;
  limit: number;
}

const VALID_HISTORY_TYPES = new Set(['all', 'invoice', 'quotation', 'challan']);
const VALID_HISTORY_STATUSES = new Set(['all', 'draft', 'issuance_pending', 'issued']);
const VALID_HISTORY_DATE_FIELDS = new Set<HistoryDateField>(['updatedAt', 'createdAt', 'documentDate']);
const VALID_HISTORY_SORTS = new Set<HistorySortOrder>(['newest', 'oldest']);

export function validateHistoryQuery(rawQuery: Record<string, unknown>): ValidatedHistoryQuery {
  const rawType =
    rawQuery.type === undefined || rawQuery.type === '' ? 'all' : String(rawQuery.type).trim();
  if (!VALID_HISTORY_TYPES.has(rawType)) {
    throw new HttpError(
      400,
      'type filter must be "all", "invoice", "quotation", or "challan".',
      'VALIDATION_ERROR'
    );
  }

  const rawStatus =
    rawQuery.status === undefined || rawQuery.status === '' ? 'all' : String(rawQuery.status).trim();
  if (!VALID_HISTORY_STATUSES.has(rawStatus)) {
    throw new HttpError(
      400,
      'status filter must be "all", "draft", "issuance_pending", or "issued".',
      'VALIDATION_ERROR'
    );
  }

  const rawDateField =
    rawQuery.dateField === undefined || rawQuery.dateField === ''
      ? 'updatedAt'
      : String(rawQuery.dateField).trim();
  if (!VALID_HISTORY_DATE_FIELDS.has(rawDateField as HistoryDateField)) {
    throw new HttpError(
      400,
      'dateField must be "updatedAt", "createdAt", or "documentDate".',
      'VALIDATION_ERROR'
    );
  }

  const rawSort =
    rawQuery.sort === undefined || rawQuery.sort === '' ? 'newest' : String(rawQuery.sort).trim();
  if (!VALID_HISTORY_SORTS.has(rawSort as HistorySortOrder)) {
    throw new HttpError(400, 'sort must be "newest" or "oldest".', 'VALIDATION_ERROR');
  }

  const qRaw = rawQuery.q === undefined || rawQuery.q === null ? '' : rawQuery.q;
  if (typeof qRaw !== 'string') {
    throw new HttpError(400, 'Search query q must be a string.', 'VALIDATION_ERROR');
  }
  const q = qRaw.trim();
  if (q.length > 100) {
    throw new HttpError(400, 'Search query must not exceed 100 characters.', 'VALIDATION_ERROR');
  }

  const from = validateOptionalDateOnly(rawQuery.from, 'from');
  const to = validateOptionalDateOnly(rawQuery.to, 'to');
  if (from && to && from > to) {
    throw new HttpError(
      400,
      'Invalid date range: "from" date cannot be after "to" date.',
      'VALIDATION_ERROR',
      { from: 'Start date must be on or before end date.' }
    );
  }

  let financialYear = '';
  if (rawQuery.financialYear !== undefined && rawQuery.financialYear !== null && rawQuery.financialYear !== '') {
    if (typeof rawQuery.financialYear !== 'string') {
      throw new HttpError(400, 'financialYear must be a string.', 'VALIDATION_ERROR');
    }
    const trimmedFy = rawQuery.financialYear.trim();
    if (!FY_CODE_REGEX.test(trimmedFy)) {
      throw new HttpError(
        400,
        'financialYear must match YY-YY format (e.g. "26-27").',
        'VALIDATION_ERROR'
      );
    }
    const [sy, ey] = trimmedFy.split('-').map(Number);
    if ((sy + 1) % 100 !== ey) {
      throw new HttpError(
        400,
        'financialYear must represent consecutive years (e.g. "26-27").',
        'VALIDATION_ERROR'
      );
    }
    financialYear = trimmedFy;
  }

  let page = 1;
  if (rawQuery.page !== undefined && rawQuery.page !== '') {
    if (typeof rawQuery.page !== 'string' || !/^\d+$/.test(rawQuery.page.trim())) {
      throw new HttpError(400, 'page must be a positive integer.', 'VALIDATION_ERROR');
    }
    page = Number(rawQuery.page.trim());
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new HttpError(400, 'page must be a positive integer.', 'VALIDATION_ERROR');
    }
  }

  let limit = 20;
  if (rawQuery.limit !== undefined && rawQuery.limit !== '') {
    if (typeof rawQuery.limit !== 'string' || !/^\d+$/.test(rawQuery.limit.trim())) {
      throw new HttpError(400, 'limit must be an integer between 1 and 50.', 'VALIDATION_ERROR');
    }
    limit = Number(rawQuery.limit.trim());
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
      throw new HttpError(400, 'limit must be an integer between 1 and 50.', 'VALIDATION_ERROR');
    }
  }

  return {
    type: rawType as 'all' | DocumentType,
    status: rawStatus as 'all' | 'draft' | 'issuance_pending' | 'issued',
    q,
    dateField: rawDateField as HistoryDateField,
    from,
    to,
    financialYear,
    sort: rawSort as HistorySortOrder,
    page,
    limit,
  };
}
