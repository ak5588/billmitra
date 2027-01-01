import type { ItemType } from '../../../constants/master';
import type { MasterAddress } from '../../customers/types';

export type DocumentType = 'invoice' | 'quotation' | 'challan';
export type TaxMode = 'gst' | 'non_gst';
export type DocumentStatus = 'draft' | 'issuance_pending' | 'issued';
export type DiscountType = 'none' | 'percentage' | 'fixed';
export type TaxClassification = 'taxable' | 'non_gst' | 'exempt' | 'nil_rated' | 'zero_rated';
export type SupplyKind = 'intra_state_sgst' | 'intra_state_utgst' | 'inter_state_igst';
export type ChallanMovementPurpose = 'job_work' | 'goods_transfer' | 'return' | 'other';
export type ChallanValuationStatus = 'none' | 'partial' | 'complete';

export interface QuotationTypeDetails {
  validityDate?: string;
  referenceNumber?: string;
  deliveryLeadTime?: string;
}

export interface ChallanTypeDetails {
  movementPurpose?: ChallanMovementPurpose | '';
  movementPurposeCustom?: string;
  referenceNumber?: string;
  dispatchDate?: string;
  transporterName?: string;
  vehicleNumber?: string;
  transportReference?: string;
  valuationStatus?: ChallanValuationStatus;
  valuedLineCount?: number;
  unvaluedLineCount?: number;
  totalDeclaredValuePaise?: number | null;
}

export interface ChallanValuationSummaryDTO {
  valuationStatus: ChallanValuationStatus;
  valuedLineCount: number;
  unvaluedLineCount: number;
  totalDeclaredValuePaise: number | null;
}

export interface IndiaStateDTO {
  code: string;
  name: string;
  abbreviation: string;
  isUnionTerritoryWithoutLegislature: boolean;
}

export interface InvoiceEditorConfigDTO {
  taxConfig: {
    defaultTaxMode: TaxMode;
    registrationCategory: 'unregistered' | 'regular_gst' | 'composition' | null;
    registrationStateCode: string;
    permittedTaxModes: TaxMode[];
    permittedGstRates: string[];
  };
  invoiceDefaults: {
    terms: string;
    notes: string;
  };
  defaults?: {
    terms: string;
    notes: string;
  };
  capabilities: {
    invoiceTemplateAssigned: boolean;
    quotationTemplateAssigned?: boolean;
    challanTemplateAssigned?: boolean;
    templateAssigned?: boolean;
    realIssuanceEnabled: boolean;
    documentIssuance?: {
      gstInvoice: boolean;
      nonGstInvoice: boolean;
      quotation: boolean;
      challan: boolean;
    };
    sandboxMode?: boolean;
    quotationWorkflowEnabled: boolean;
    challanWorkflowEnabled: boolean;
  };
  indiaStates: IndiaStateDTO[];
}

export interface DocumentPartySnapshot {
  name: string;
  contactPerson: string;
  phone: string;
  whatsapp: string;
  email: string;
  gstin: string;
  pan: string;
  billingAddress: MasterAddress;
  shippingAddress: MasterAddress;
}

export interface DocumentLineDTO {
  lineId: string;
  catalogItemId: string | null;
  itemType: ItemType;
  name: string;
  description: string;
  unit: string;
  hsnSacCode: string;
  quantity: string;
  unitRate: string;
  priceIncludesGst: boolean;
  enteredPriceBasis: 'non_gst' | 'gst_exclusive' | 'gst_inclusive';
  taxClassification: TaxClassification;
  gstRate: string | null;
  discountType: DiscountType;
  discountValue: string | null;
  grossAmountPaise: number;
  discountAmountPaise: number;
  netEnteredPaise: number;
  taxableAmountPaise: number;
  nonTaxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  lineTotalPaise: number;
  declaredUnitValue?: string | null;
  declaredLineValuePaise?: number | null;
}

export interface DocumentTotalsDTO {
  grossAmountPaise: number;
  discountAmountPaise: number;
  taxableAmountPaise: number;
  nonTaxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  roundingAdjustmentPaise: number;
  grandTotalPaise: number;
  hasMixedPriceBasis: boolean;
}

export interface DocumentDTO {
  id: string;
  businessId: string;
  type: 'invoice' | 'quotation' | 'challan';
  status: DocumentStatus;
  revision: number;
  calculationVersion: string;
  documentNumber: string | null;
  documentDate: string | null;
  financialYear: string | null;
  issuedAt: string | null;
  customerId: string | null;
  customerSnapshot: DocumentPartySnapshot;
  taxContext: {
    taxMode: TaxMode;
    supplierStateCode: string;
    placeOfSupplyCode: string;
    supplyKind: SupplyKind | null;
  };
  lines: DocumentLineDTO[];
  totals: DocumentTotalsDTO;
  typeDetails?: Record<string, unknown>;
  terms: string;
  notes: string;
  issuanceState: {
    stage: 'intent_saved' | 'number_reserved' | 'finalized';
    acceptedDate: string;
    reservedNumber: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceDraftListItemDTO {
  id: string;
  status: 'draft' | 'issuance_pending';
  revision: number;
  taxMode: TaxMode;
  customerName: string;
  customerPhone: string;
  customerGstin: string;
  lineCount: number;
  grandTotalPaise: number;
  typeDetails?: Record<string, unknown>;
  issuanceStage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceDraftListResponse {
  items: InvoiceDraftListItemDTO[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CalculateResponseDTO {
  calculationVersion: string;
  taxContext: {
    taxMode: TaxMode;
    supplierStateCode: string;
    placeOfSupplyCode: string;
    supplyKind: SupplyKind | null;
  };
  lines: DocumentLineDTO[];
  totals: DocumentTotalsDTO;
  valuationSummary?: ChallanValuationSummaryDTO;
}

export interface InvoiceLineForm {
  lineId: string;
  catalogItemId: string | null;
  itemType: ItemType;
  name: string;
  description: string;
  unit: string;
  hsnSacCode: string;
  quantity: string;
  unitRate: string;
  priceIncludesGst: boolean;
  taxClassification: TaxClassification;
  gstRate: string;
  discountType: DiscountType;
  discountValue: string;
}

export const EMPTY_PARTY: DocumentPartySnapshot = {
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

export function createClientKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bm-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function createEmptyInvoiceLine(taxMode: TaxMode, defaultRate = '18'): InvoiceLineForm {
  return {
    lineId: createClientKey(),
    catalogItemId: null,
    itemType: 'product',
    name: '',
    description: '',
    unit: 'PCS',
    hsnSacCode: '',
    quantity: '1',
    unitRate: '0',
    priceIncludesGst: false,
    taxClassification: taxMode === 'gst' ? 'taxable' : 'non_gst',
    gstRate: taxMode === 'gst' ? defaultRate : '',
    discountType: 'none',
    discountValue: '',
  };
}

/**
 * Presentation-only integer paise formatter (never calculates or rounds floats).
 */
export function formatPaiseINR(paise: number): string {
  if (!Number.isSafeInteger(paise)) return '₹0.00';
  const neg = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  const raw = String(rupees);
  const grouped =
    raw.length <= 3
      ? raw
      : `${raw.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${raw.slice(-3)}`;
  return `${neg ? '-' : ''}₹${grouped}.${frac}`;
}
