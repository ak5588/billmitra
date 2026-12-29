import mongoose, { Types } from 'mongoose';
import { Business } from '../models/Business';
import { Customer } from '../models/Customer';
import { Item } from '../models/Item';
import { DocumentModel, type IDocument } from '../models/Document';
import { HttpError } from '../utils/httpError';
import { serializeDecimal128 } from '../utils/decimal';
import {
  calculateDocument,
  type DocumentTaxMode,
} from '../domain/documents/calculation/calculateDocument';
import { CalculationError } from '../domain/documents/calculation/decimal';
import { computeCanonicalFingerprint } from '../domain/documents/validation/canonicalFingerprint';
import { isValidDomesticStateCode } from '../domain/documents/validation/indiaStates';
import type {
  DocumentBrandingRefs,
  DocumentDTO,
  DocumentIssuerSnapshot,
  DocumentLineDTO,
  DocumentPartySnapshot,
  DocumentType,
} from '../types/document';
import type {
  ValidatedLineInput,
  ValidatedPartyInput,
} from '../validators/documentValidator';

let lastIndexedDbName: string | null = null;

export async function ensureDocumentIndexes(): Promise<void> {
  const currentDb = mongoose.connection.db?.databaseName || null;
  if (!currentDb || lastIndexedDbName === currentDb) return;
  await DocumentModel.createIndexes();
  lastIndexedDbName = currentDb;
}

export function emptyPartySnapshot(): DocumentPartySnapshot {
  return {
    name: '',
    contactPerson: '',
    phone: '',
    whatsapp: '',
    email: '',
    gstin: '',
    pan: '',
    billingAddress: { line1: '', line2: '', city: '', state: '', stateCode: '', pinCode: '' },
    shippingAddress: { line1: '', line2: '', city: '', state: '', stateCode: '', pinCode: '' },
  };
}

export function toDocumentDTO(doc: IDocument & { _id: Types.ObjectId }): DocumentDTO {
  return {
    id: doc._id.toString(),
    businessId: doc.businessId.toString(),
    createdByUserId: doc.createdByUserId.toString(),
    schemaVersion: doc.schemaVersion,
    calculationVersion: doc.calculationVersion,
    type: doc.type,
    status: doc.status,
    revision: doc.revision,
    documentNumber: doc.documentNumber || null,
    documentDate: doc.documentDate || null,
    financialYear: doc.financialYear || null,
    issuedAt: doc.issuedAt ? new Date(doc.issuedAt).toISOString() : null,
    customerId: doc.customerId ? doc.customerId.toString() : null,
    customerSnapshot: doc.customerSnapshot || emptyPartySnapshot(),
    issuerSnapshot: doc.issuerSnapshot || null,
    taxContext: doc.taxContext,
    lines: doc.lines || [],
    totals: doc.totals,
    templateVersionId: doc.templateVersionId || null,
    brandingAssetIds: doc.brandingAssetIds || {
      logoAssetId: null,
      signatureAssetId: null,
      stampAssetId: null,
      paymentQrAssetId: null,
    },
    typeDetails: doc.typeDetails || {},
    terms: doc.terms || '',
    notes: doc.notes || '',
    issuanceState: doc.issuanceState
      ? {
          intentId: doc.issuanceState.intentId,
          acceptedRevision: doc.issuanceState.acceptedRevision,
          acceptedDate: doc.issuanceState.acceptedDate,
          financialYear: doc.issuanceState.financialYear,
          sequenceKey: doc.issuanceState.sequenceKey,
          reservedNumber: doc.issuanceState.reservedNumber,
          acceptedAt: new Date(doc.issuanceState.acceptedAt).toISOString(),
          stage: doc.issuanceState.stage,
        }
      : null,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : '',
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : '',
  };
}

export function buildIssuerSnapshot(business: any): {
  issuerSnapshot: DocumentIssuerSnapshot;
  brandingAssetIds: DocumentBrandingRefs;
} {
  return {
    issuerSnapshot: {
      companyName: business.company?.name || '',
      tradeName: business.company?.tradeName || '',
      businessType: business.company?.businessType || '',
      contactPerson: business.company?.contactPerson || '',
      mobile: business.company?.mobile || '',
      whatsapp: business.company?.whatsapp || '',
      email: business.company?.email || '',
      website: business.company?.website || '',
      address: {
        line1: business.company?.address?.line1 || '',
        line2: business.company?.address?.line2 || '',
        city: business.company?.address?.city || '',
        district: business.company?.address?.district || '',
        state: business.company?.address?.state || '',
        stateCode: business.company?.address?.stateCode || '',
        pinCode: business.company?.address?.pinCode || '',
        country: business.company?.address?.country || 'India',
      },
      gstin: business.company?.tax?.gstin || '',
      pan: business.company?.tax?.pan || '',
      registrationCategory: business.company?.tax?.registrationCategory ?? null,
      registrationStateCode: business.company?.tax?.registrationStateCode || '',
      banking: {
        bankName: business.company?.banking?.bankName || '',
        accountHolderName: business.company?.banking?.accountHolderName || '',
        accountNumber: business.company?.banking?.accountNumber || '',
        ifsc: business.company?.banking?.ifsc || '',
        upiId: business.company?.banking?.upiId || '',
      },
    },
    brandingAssetIds: {
      logoAssetId: business.branding?.logoAssetId?.toString() || null,
      signatureAssetId: business.branding?.signatureAssetId?.toString() || null,
      stampAssetId: business.branding?.stampAssetId?.toString() || null,
      paymentQrAssetId: business.branding?.paymentQrAssetId?.toString() || null,
    },
  };
}

export async function loadValidatedBusinessTaxConfig(
  businessId: string,
  taxMode: DocumentTaxMode,
  options: { strictForIssuance: boolean }
) {
  const business = await Business.findById(businessId).lean();
  if (!business || business.status !== 'active') {
    throw new HttpError(403, 'Business account is not active.', 'BUSINESS_NOT_ACTIVE');
  }

  const tax = business.company?.tax || {};
  const regCategory = tax.registrationCategory ?? null;
  const regStateCode = (tax.registrationStateCode || business.company?.address?.stateCode || '').trim();
  const permittedModes = Array.isArray(tax.permittedTaxModes) ? tax.permittedTaxModes : [];
  const permittedGstRates = Array.isArray(tax.permittedGstRates) ? tax.permittedGstRates : [];

  if (options.strictForIssuance) {
    if (!regCategory) {
      throw new HttpError(
        409,
        'Business tax registration category must be configured by your administrator before issuing documents.',
        'TAX_CONFIG_REQUIRED'
      );
    }
    if (regCategory === 'composition') {
      throw new HttpError(
        403,
        'Composition billing is not supported in Phase 5.',
        'UNSUPPORTED_REGISTRATION_CATEGORY'
      );
    }
    if (permittedModes.length === 0 || !permittedModes.includes(taxMode)) {
      throw new HttpError(
        403,
        `Document tax mode "${taxMode}" is not enabled for this business.`,
        'TAX_MODE_NOT_PERMITTED'
      );
    }
    if (taxMode === 'gst') {
      if (regCategory !== 'regular_gst') {
        throw new HttpError(
          403,
          'Only regular GST-registered businesses can issue GST tax invoices.',
          'GST_REGISTRATION_REQUIRED'
        );
      }
      if (!tax.gstin || tax.gstin.length !== 15) {
        throw new HttpError(
          409,
          'A valid 15-character issuer GSTIN is required before issuing GST tax invoices.',
          'ISSUER_GSTIN_REQUIRED'
        );
      }
      if (!isValidDomesticStateCode(regStateCode)) {
        throw new HttpError(
          409,
          'A valid domestic issuer GST state/UT code is required before issuing GST tax invoices.',
          'ISSUER_STATE_CODE_REQUIRED'
        );
      }
      if (permittedGstRates.length === 0) {
        throw new HttpError(
          409,
          'Permitted GST rates must be configured before issuing GST tax invoices.',
          'PERMITTED_RATES_REQUIRED'
        );
      }
    }
  } else {
    // Preview / draft: reject clearly unsupported modes if explicitly configured.
    if (permittedModes.length > 0 && !permittedModes.includes(taxMode)) {
      throw new HttpError(
        403,
        `Document tax mode "${taxMode}" is not enabled for this business.`,
        'TAX_MODE_NOT_PERMITTED'
      );
    }
    if (taxMode === 'gst' && regCategory === 'unregistered') {
      throw new HttpError(
        403,
        'Unregistered businesses cannot create GST tax invoices.',
        'GST_REGISTRATION_REQUIRED'
      );
    }
  }

  return {
    business,
    registrationCategory: regCategory,
    supplierStateCode: regStateCode,
    permittedGstRates,
  };
}

function mapCalculationError(err: unknown): never {
  if (err instanceof CalculationError) {
    throw new HttpError(
      400,
      err.message,
      err.code,
      err.field ? { [err.field]: err.message } : undefined
    );
  }
  throw err;
}

async function resolvePartySnapshot(
  businessId: string,
  customerId: string | null,
  manualOverride?: ValidatedPartyInput,
  existingCustomerId?: string | null,
  existingSnapshot?: DocumentPartySnapshot
): Promise<DocumentPartySnapshot> {
  let base: DocumentPartySnapshot = existingSnapshot
    ? {
        ...emptyPartySnapshot(),
        ...existingSnapshot,
        billingAddress: { ...emptyPartySnapshot().billingAddress, ...existingSnapshot.billingAddress },
        shippingAddress: { ...emptyPartySnapshot().shippingAddress, ...existingSnapshot.shippingAddress },
      }
    : emptyPartySnapshot();

  const shouldFetchCustomer =
    customerId !== null && (!existingCustomerId || customerId !== existingCustomerId);

  if (shouldFetchCustomer) {
    const customer = await Customer.findOne({
      _id: new Types.ObjectId(customerId),
      businessId: new Types.ObjectId(businessId),
    }).lean();

    if (!customer) {
      throw new HttpError(404, 'Selected customer was not found.', 'CUSTOMER_NOT_FOUND');
    }
    if (!customer.active) {
      throw new HttpError(
        409,
        'Archived customers cannot be newly selected on a document.',
        'ARCHIVED_CUSTOMER_NOT_ALLOWED'
      );
    }

    base = {
      name: customer.name || '',
      contactPerson: customer.contactPerson || '',
      phone: customer.phone || '',
      whatsapp: customer.whatsapp || '',
      email: customer.email || '',
      gstin: customer.gstin || '',
      pan: customer.pan || '',
      billingAddress: {
        line1: customer.billingAddress?.line1 || '',
        line2: customer.billingAddress?.line2 || '',
        city: customer.billingAddress?.city || '',
        state: customer.billingAddress?.state || '',
        stateCode: customer.billingAddress?.stateCode || '',
        pinCode: customer.billingAddress?.pinCode || '',
      },
      shippingAddress: {
        line1: customer.shippingAddress?.line1 || '',
        line2: customer.shippingAddress?.line2 || '',
        city: customer.shippingAddress?.city || '',
        state: customer.shippingAddress?.state || '',
        stateCode: customer.shippingAddress?.stateCode || '',
        pinCode: customer.shippingAddress?.pinCode || '',
      },
    };
  }

  if (manualOverride) {
    if (manualOverride.name !== undefined) base.name = manualOverride.name;
    if (manualOverride.contactPerson !== undefined) base.contactPerson = manualOverride.contactPerson;
    if (manualOverride.phone !== undefined) base.phone = manualOverride.phone;
    if (manualOverride.whatsapp !== undefined) base.whatsapp = manualOverride.whatsapp;
    if (manualOverride.email !== undefined) base.email = manualOverride.email;
    if (manualOverride.gstin !== undefined) base.gstin = manualOverride.gstin;
    if (manualOverride.pan !== undefined) base.pan = manualOverride.pan;
    if (manualOverride.billingAddress) base.billingAddress = manualOverride.billingAddress;
    if (manualOverride.shippingAddress) base.shippingAddress = manualOverride.shippingAddress;
  }

  return base;
}

async function resolveAndCalculateLines(params: {
  businessId: string;
  taxMode: DocumentTaxMode;
  supplierStateCode: string;
  placeOfSupplyCode: string;
  permittedGstRates: string[];
  rawLines: ValidatedLineInput[];
  allowZeroQuantity: boolean;
  existingLinesById?: Map<string, DocumentLineDTO>;
}) {
  const bId = new Types.ObjectId(params.businessId);
  const catalogIdsToFetch = new Set<string>();

  for (const line of params.rawLines) {
    if (line.catalogItemId) {
      const existing = params.existingLinesById?.get(line.lineId);
      // Do not re-fetch master if draft already captured this exact catalogItemId snapshot.
      if (!existing || existing.catalogItemId !== line.catalogItemId) {
        catalogIdsToFetch.add(line.catalogItemId);
      }
    }
  }

  const fetchedItems =
    catalogIdsToFetch.size > 0
      ? await Item.find({
          _id: { $in: Array.from(catalogIdsToFetch).map((id) => new Types.ObjectId(id)) },
          businessId: bId,
        }).lean()
      : [];

  const itemMap = new Map(fetchedItems.map((it) => [it._id.toString(), it]));

  // Verify every newly referenced catalog item exists & is active in THIS business.
  for (const cid of catalogIdsToFetch) {
    const found = itemMap.get(cid);
    if (!found) {
      throw new HttpError(404, 'Referenced catalog item was not found.', 'ITEM_NOT_FOUND');
    }
    if (!found.active) {
      throw new HttpError(
        409,
        'Archived catalog items cannot be newly selected on a document.',
        'ARCHIVED_ITEM_NOT_ALLOWED'
      );
    }
  }

  const resolvedMeta: Array<{
    lineId: string;
    catalogItemId: string | null;
    itemType: 'product' | 'service' | 'job_work';
    name: string;
    description: string;
    unit: string;
    hsnSacCode: string;
    priceIncludesGst: boolean;
  }> = [];

  const calcInputs = params.rawLines.map((line) => {
    const existing = params.existingLinesById?.get(line.lineId);
    const catalog = line.catalogItemId ? itemMap.get(line.catalogItemId) : undefined;
    const reuseExisting = existing && existing.catalogItemId === (line.catalogItemId ?? null);

    const itemType =
      line.itemType ?? (catalog ? catalog.type : reuseExisting ? existing.itemType : undefined);
    const name =
      line.name ?? (catalog ? catalog.name : reuseExisting ? existing.name : undefined);

    if (!itemType || !name) {
      throw new HttpError(
        400,
        'Each document line requires name and itemType (or a valid catalogItemId).',
        'VALIDATION_ERROR'
      );
    }

    const description =
      line.description ?? (catalog ? catalog.description || '' : reuseExisting ? existing.description : '');
    const unit =
      line.unit ?? (catalog ? catalog.unit || '' : reuseExisting ? existing.unit : '');
    const hsnSacCode =
      line.hsnSacCode ?? (catalog ? catalog.hsnSacCode || '' : reuseExisting ? existing.hsnSacCode : '');
    const unitRate =
      line.unitRate ??
      (catalog
        ? serializeDecimal128(catalog.defaultRate) ?? '0'
        : reuseExisting
          ? existing.unitRate
          : '0');

    const taxClassification =
      line.taxClassification ??
      (params.taxMode === 'non_gst'
        ? 'non_gst'
        : catalog?.taxClassification ?? (reuseExisting ? existing.taxClassification : 'taxable'));

    const gstRate =
      params.taxMode === 'non_gst'
        ? null
        : line.gstRate !== undefined
          ? line.gstRate
          : catalog
            ? serializeDecimal128(catalog.defaultGstRate)
            : reuseExisting
              ? existing.gstRate
              : null;

    const priceIncludesGst =
      params.taxMode === 'non_gst'
        ? false
        : line.priceIncludesGst ??
          (catalog?.priceIncludesGst ?? (reuseExisting ? existing.priceIncludesGst : false));

    resolvedMeta.push({
      lineId: line.lineId,
      catalogItemId: line.catalogItemId ?? null,
      itemType,
      name,
      description,
      unit,
      hsnSacCode,
      priceIncludesGst,
    });

    return {
      lineId: line.lineId,
      quantity: line.quantity,
      unitRate,
      discount: line.discount,
      taxClassification,
      priceIncludesGst,
      gstRate,
    };
  });

  let calcResult;
  try {
    calcResult = calculateDocument({
      taxMode: params.taxMode,
      supplierStateCode: params.supplierStateCode,
      placeOfSupplyCode: params.placeOfSupplyCode,
      permittedGstRates: params.permittedGstRates,
      allowZeroQuantity: params.allowZeroQuantity,
      lines: calcInputs,
    });
  } catch (err) {
    mapCalculationError(err);
  }

  const lines: DocumentLineDTO[] = calcResult.lines.map((c, idx) => ({
    lineId: resolvedMeta[idx].lineId,
    catalogItemId: resolvedMeta[idx].catalogItemId,
    itemType: resolvedMeta[idx].itemType,
    name: resolvedMeta[idx].name,
    description: resolvedMeta[idx].description,
    unit: resolvedMeta[idx].unit,
    hsnSacCode: resolvedMeta[idx].hsnSacCode,
    quantity: c.quantity,
    unitRate: c.unitRate,
    priceIncludesGst: resolvedMeta[idx].priceIncludesGst,
    enteredPriceBasis: c.enteredPriceBasis,
    taxClassification: c.taxClassification,
    gstRate: c.gstRate,
    discountType: c.discountType,
    discountValue: c.discountValue,
    grossAmountPaise: c.grossAmountPaise,
    discountAmountPaise: c.discountAmountPaise,
    netEnteredPaise: c.netEnteredPaise,
    taxableAmountPaise: c.taxableAmountPaise,
    nonTaxableAmountPaise: c.nonTaxableAmountPaise,
    cgstPaise: c.cgstPaise,
    sgstPaise: c.sgstPaise,
    utgstPaise: c.utgstPaise,
    igstPaise: c.igstPaise,
    totalTaxPaise: c.totalTaxPaise,
    lineTotalPaise: c.lineTotalPaise,
  }));

  return {
    calculationVersion: calcResult.calculationVersion,
    supplyKind: calcResult.supplyKind,
    lines,
    totals: calcResult.totals,
  };
}

export async function calculateDocumentPreview(
  businessId: string,
  input: {
    taxMode: DocumentTaxMode;
    placeOfSupplyCode: string;
    lines: ValidatedLineInput[];
  }
) {
  const { supplierStateCode, permittedGstRates } = await loadValidatedBusinessTaxConfig(
    businessId,
    input.taxMode,
    { strictForIssuance: false }
  );

  const computed = await resolveAndCalculateLines({
    businessId,
    taxMode: input.taxMode,
    supplierStateCode,
    placeOfSupplyCode: input.placeOfSupplyCode,
    permittedGstRates,
    rawLines: input.lines,
    allowZeroQuantity: true,
  });

  return {
    calculationVersion: computed.calculationVersion,
    taxContext: {
      taxMode: input.taxMode,
      supplierStateCode,
      placeOfSupplyCode: input.placeOfSupplyCode,
      supplyKind: computed.supplyKind,
    },
    lines: computed.lines,
    totals: computed.totals,
  };
}

export async function createDocumentDraft(
  businessId: string,
  userId: string,
  input: {
    type: DocumentType;
    taxMode: DocumentTaxMode;
    placeOfSupplyCode: string;
    customerId: string | null;
    customerSnapshot?: ValidatedPartyInput;
    lines: ValidatedLineInput[];
    terms: string;
    notes: string;
  },
  idempotencyKey?: string
): Promise<{ document: DocumentDTO; replayed: boolean }> {
  await ensureDocumentIndexes();
  const bId = new Types.ObjectId(businessId);
  const fingerprint = idempotencyKey ? computeCanonicalFingerprint(input) : undefined;

  if (idempotencyKey) {
    const existing = await DocumentModel.findOne({
      businessId: bId,
      createIdempotencyKey: idempotencyKey,
    }).lean();
    if (existing) {
      if (existing.createRequestFingerprint !== fingerprint) {
        throw new HttpError(
          409,
          'Idempotency-Key was already used with different draft details.',
          'IDEMPOTENCY_CONFLICT'
        );
      }
      return {
        document: toDocumentDTO(existing as IDocument & { _id: Types.ObjectId }),
        replayed: true,
      };
    }
  }

  const { supplierStateCode, permittedGstRates } = await loadValidatedBusinessTaxConfig(
    businessId,
    input.taxMode,
    { strictForIssuance: false }
  );

  const customerSnapshot = await resolvePartySnapshot(
    businessId,
    input.customerId,
    input.customerSnapshot
  );

  const computed = await resolveAndCalculateLines({
    businessId,
    taxMode: input.taxMode,
    supplierStateCode,
    placeOfSupplyCode: input.placeOfSupplyCode,
    permittedGstRates,
    rawLines: input.lines,
    allowZeroQuantity: true,
  });

  try {
    const created = await DocumentModel.create({
      businessId: bId,
      createdByUserId: new Types.ObjectId(userId),
      schemaVersion: 1,
      calculationVersion: computed.calculationVersion,
      type: input.type,
      status: 'draft',
      revision: 0,
      customerId: input.customerId ? new Types.ObjectId(input.customerId) : null,
      customerSnapshot,
      issuerSnapshot: null,
      taxContext: {
        taxMode: input.taxMode,
        supplierStateCode,
        placeOfSupplyCode: input.placeOfSupplyCode,
        supplyKind: computed.supplyKind,
      },
      lines: computed.lines,
      totals: computed.totals,
      templateVersionId: null,
      brandingAssetIds: {
        logoAssetId: null,
        signatureAssetId: null,
        stampAssetId: null,
        paymentQrAssetId: null,
      },
      typeDetails: {},
      terms: input.terms,
      notes: input.notes,
      issuanceState: null,
      ...(idempotencyKey
        ? { createIdempotencyKey: idempotencyKey, createRequestFingerprint: fingerprint }
        : {}),
    });

    return {
      document: toDocumentDTO(created.toObject() as IDocument & { _id: Types.ObjectId }),
      replayed: false,
    };
  } catch (err: any) {
    if (err?.code === 11000 && idempotencyKey) {
      const winner = await DocumentModel.findOne({
        businessId: bId,
        createIdempotencyKey: idempotencyKey,
      }).lean();
      if (winner) {
        if (winner.createRequestFingerprint !== fingerprint) {
          throw new HttpError(
            409,
            'Idempotency-Key was already used with different draft details.',
            'IDEMPOTENCY_CONFLICT'
          );
        }
        return {
          document: toDocumentDTO(winner as IDocument & { _id: Types.ObjectId }),
          replayed: true,
        };
      }
    }
    throw err;
  }
}

export async function getDocumentById(businessId: string, documentId: string): Promise<DocumentDTO> {
  const doc = await DocumentModel.findOne({
    _id: new Types.ObjectId(documentId),
    businessId: new Types.ObjectId(businessId),
  }).lean();

  if (!doc) {
    throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
  }
  return toDocumentDTO(doc as IDocument & { _id: Types.ObjectId });
}

export async function updateDocumentDraft(
  businessId: string,
  documentId: string,
  patch: {
    expectedRevision: number;
    taxMode?: DocumentTaxMode;
    placeOfSupplyCode?: string;
    customerId?: string | null;
    hasCustomerId: boolean;
    customerSnapshot?: ValidatedPartyInput;
    lines?: ValidatedLineInput[];
    terms?: string;
    notes?: string;
  }
): Promise<DocumentDTO> {
  await ensureDocumentIndexes();
  const bId = new Types.ObjectId(businessId);
  const dId = new Types.ObjectId(documentId);

  const existing = await DocumentModel.findOne({ _id: dId, businessId: bId }).lean();
  if (!existing) {
    throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
  }
  if (existing.status === 'issuance_pending') {
    throw new HttpError(
      409,
      'This document has an issuance operation in progress and cannot be edited.',
      'DOCUMENT_ISSUANCE_PENDING'
    );
  }
  if (existing.status === 'issued') {
    throw new HttpError(
      409,
      'Issued documents are immutable and cannot be edited.',
      'DOCUMENT_IMMUTABLE'
    );
  }
  if (existing.revision !== patch.expectedRevision) {
    throw new HttpError(
      409,
      'This draft was modified by another request. Reload before saving.',
      'REVISION_CONFLICT'
    );
  }

  const effectiveTaxMode = patch.taxMode ?? existing.taxContext.taxMode;
  const effectivePlaceOfSupply =
    patch.placeOfSupplyCode !== undefined
      ? patch.placeOfSupplyCode
      : existing.taxContext.placeOfSupplyCode;

  const { supplierStateCode, permittedGstRates } = await loadValidatedBusinessTaxConfig(
    businessId,
    effectiveTaxMode,
    { strictForIssuance: false }
  );

  const effectiveCustomerId = patch.hasCustomerId
    ? (patch.customerId ?? null)
    : existing.customerId
      ? existing.customerId.toString()
      : null;

  const customerSnapshot =
    patch.hasCustomerId || patch.customerSnapshot
      ? await resolvePartySnapshot(
          businessId,
          effectiveCustomerId,
          patch.customerSnapshot,
          existing.customerId ? existing.customerId.toString() : null,
          existing.customerSnapshot
        )
      : existing.customerSnapshot;

  const existingLinesById = new Map((existing.lines || []).map((l) => [l.lineId, l]));
  const rawLinesForCalc: ValidatedLineInput[] = patch.lines
    ? patch.lines
    : (existing.lines || []).map((l) => ({
        lineId: l.lineId,
        catalogItemId: l.catalogItemId,
        itemType: l.itemType,
        name: l.name,
        description: l.description,
        unit: l.unit,
        hsnSacCode: l.hsnSacCode,
        quantity: l.quantity,
        unitRate: l.unitRate,
        priceIncludesGst: l.priceIncludesGst,
        taxClassification: l.taxClassification,
        gstRate: l.gstRate,
        discount: { type: l.discountType, value: l.discountValue },
      }));

  const computed = await resolveAndCalculateLines({
    businessId,
    taxMode: effectiveTaxMode,
    supplierStateCode,
    placeOfSupplyCode: effectivePlaceOfSupply,
    permittedGstRates,
    rawLines: rawLinesForCalc,
    allowZeroQuantity: true,
    existingLinesById,
  });

  const setFields: Record<string, unknown> = {
    calculationVersion: computed.calculationVersion,
    customerId: effectiveCustomerId ? new Types.ObjectId(effectiveCustomerId) : null,
    customerSnapshot,
    taxContext: {
      taxMode: effectiveTaxMode,
      supplierStateCode,
      placeOfSupplyCode: effectivePlaceOfSupply,
      supplyKind: computed.supplyKind,
    },
    lines: computed.lines,
    totals: computed.totals,
  };
  if (patch.terms !== undefined) setFields.terms = patch.terms;
  if (patch.notes !== undefined) setFields.notes = patch.notes;

  const updated = await DocumentModel.findOneAndUpdate(
    { _id: dId, businessId: bId, status: 'draft', revision: patch.expectedRevision },
    { $set: setFields, $inc: { revision: 1 } },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    const latest = await DocumentModel.findOne({ _id: dId, businessId: bId })
      .select('status revision')
      .lean();
    if (!latest) throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
    if (latest.status === 'issuance_pending') {
      throw new HttpError(
        409,
        'This document has an issuance operation in progress and cannot be edited.',
        'DOCUMENT_ISSUANCE_PENDING'
      );
    }
    if (latest.status === 'issued') {
      throw new HttpError(409, 'Issued documents are immutable and cannot be edited.', 'DOCUMENT_IMMUTABLE');
    }
    throw new HttpError(
      409,
      'This draft was modified by another request. Reload before saving.',
      'REVISION_CONFLICT'
    );
  }

  return toDocumentDTO(updated as IDocument & { _id: Types.ObjectId });
}

export async function deleteDocumentDraft(
  businessId: string,
  documentId: string,
  expectedRevision: number
): Promise<void> {
  const bId = new Types.ObjectId(businessId);
  const dId = new Types.ObjectId(documentId);

  const deleted = await DocumentModel.findOneAndDelete({
    _id: dId,
    businessId: bId,
    status: 'draft',
    revision: expectedRevision,
    issuanceState: null,
  }).lean();

  if (!deleted) {
    const latest = await DocumentModel.findOne({ _id: dId, businessId: bId })
      .select('status revision issuanceState')
      .lean();
    if (!latest) {
      throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
    }
    if (latest.status === 'issuance_pending' || latest.issuanceState) {
      throw new HttpError(
        409,
        'Cannot delete a document once issuance has been accepted.',
        'DOCUMENT_ISSUANCE_PENDING'
      );
    }
    if (latest.status === 'issued') {
      throw new HttpError(
        409,
        'Issued documents cannot be deleted.',
        'DOCUMENT_IMMUTABLE'
      );
    }
    throw new HttpError(
      409,
      'This draft was modified by another request. Reload before deleting.',
      'REVISION_CONFLICT'
    );
  }
}

export { buildIssuerSnapshot as _buildIssuerSnapshot };
