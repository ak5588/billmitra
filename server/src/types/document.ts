import type { ItemType, MasterAddress } from './master';
import type { DiscountType } from '../domain/documents/calculation/discounts';
import type {
  TaxCalculationMode,
  TaxClassification,
} from '../domain/documents/calculation/taxes';
import type {
  DocumentTaxMode,
  DocumentTotalsResult,
} from '../domain/documents/calculation/calculateDocument';
import type { SupplyKind } from '../domain/documents/validation/indiaStates';
import type { RegistrationCategory } from './business';

export type DocumentType = 'invoice' | 'quotation' | 'challan';
export type DocumentStatus = 'draft' | 'issuance_pending' | 'issued';
export type IssuanceStage = 'intent_saved' | 'number_reserved' | 'finalized';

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

export interface DocumentIssuerSnapshot {
  companyName: string;
  tradeName: string;
  businessType: string;
  contactPerson: string;
  mobile: string;
  whatsapp: string;
  email: string;
  website: string;
  address: MasterAddress & { district: string; country: string };
  gstin: string;
  pan: string;
  registrationCategory: RegistrationCategory | null;
  registrationStateCode: string;
  banking: {
    bankName: string;
    accountHolderName: string;
    accountNumber: string;
    ifsc: string;
    upiId: string;
  };
}

export interface DocumentBrandingRefs {
  logoAssetId: string | null;
  signatureAssetId: string | null;
  stampAssetId: string | null;
  paymentQrAssetId: string | null;
}

export interface DocumentTaxContext {
  taxMode: DocumentTaxMode;
  supplierStateCode: string;
  placeOfSupplyCode: string;
  supplyKind: SupplyKind | null;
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
  enteredPriceBasis: TaxCalculationMode;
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
}

export interface DocumentIssuanceStateDTO {
  intentId: string;
  acceptedRevision: number;
  acceptedDate: string;
  financialYear: string;
  sequenceKey: string;
  reservedNumber: string | null;
  acceptedAt: string;
  stage: IssuanceStage;
}

export interface DocumentDTO {
  id: string;
  businessId: string;
  createdByUserId: string;
  schemaVersion: number;
  calculationVersion: string;
  type: DocumentType;
  status: DocumentStatus;
  revision: number;
  documentNumber: string | null;
  documentDate: string | null;
  financialYear: string | null;
  issuedAt: string | null;
  customerId: string | null;
  customerSnapshot: DocumentPartySnapshot;
  issuerSnapshot: DocumentIssuerSnapshot | null;
  taxContext: DocumentTaxContext;
  lines: DocumentLineDTO[];
  totals: DocumentTotalsResult;
  templateVersionId: string | null;
  brandingAssetIds: DocumentBrandingRefs;
  typeDetails: Record<string, unknown>;
  terms: string;
  notes: string;
  issuanceState: DocumentIssuanceStateDTO | null;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateAssignmentResolution {
  templateVersionId: string;
  renderConfigVersion?: string;
}

export interface IssuanceClock {
  now(): Date;
}

export type IssuanceFailurePoint =
  | 'before_intent'
  | 'after_intent'
  | 'before_reserve'
  | 'after_seq_read'
  | 'after_fresh_doc_read'
  | 'before_reserve_cas'
  | 'after_reserve'
  | 'before_finalize'
  | 'after_finalize'
  | 'before_cleanup'
  | 'after_cleanup'
  | 'before_response';

export interface IssuanceDependencies {
  /**
   * Independent server-only capability gate authorizing real issuance.
   * Must remain false/undefined throughout Phase 5 even if a templateResolver exists.
   * Never populated from HTTP headers, query params, request bodies, or tenant settings.
   */
  realIssuanceEnabled?: boolean;
  /**
   * Internal server-only template resolver seam.
   * Unreachable via HTTP headers/query/body. Undefined in production until Phase 6.
   */
  templateResolver?: (params: {
    businessId: string;
    documentType: DocumentType;
  }) => Promise<TemplateAssignmentResolution | null>;
  clock?: IssuanceClock;
  /** Internal test-only synchronization / failure injector; never exposed over HTTP. */
  onStage?: (point: IssuanceFailurePoint, ctx: { documentId: string; intentId?: string }) => Promise<void> | void;
}
