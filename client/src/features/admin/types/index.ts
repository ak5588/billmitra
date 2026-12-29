export type BusinessStatus = 'provisioning' | 'active' | 'suspended';
export type TaxMode = 'gst' | 'non_gst';
export type RegistrationCategory = 'unregistered' | 'regular_gst' | 'composition';
export type DocumentType = 'invoice' | 'quotation' | 'challan';
export type AssetKind = 'logo' | 'signature' | 'stamp' | 'payment_qr';

export type ActivityAction =
  | 'business_created'
  | 'company_profile_updated'
  | 'owner_identity_updated'
  | 'business_suspended'
  | 'business_reactivated'
  | 'owner_password_reset'
  | 'visibility_updated'
  | 'branding_asset_updated'
  | 'document_sequence_configured'
  | 'template_created'
  | 'template_published'
  | 'template_retired'
  | 'template_assigned'
  | 'template_assignment_cleared';

export interface CompanyAddress {
  line1: string;
  line2: string;
  city: string;
  district: string;
  state: string;
  stateCode: string;
  pinCode: string;
  country: string;
}

export interface CompanyTax {
  gstin: string;
  pan: string;
  defaultTaxMode: TaxMode;
  registrationCategory?: RegistrationCategory | null;
  registrationStateCode?: string;
  permittedTaxModes?: TaxMode[];
  permittedGstRates?: string[];
}

export interface DocumentSequenceDTO {
  id: string;
  businessId: string;
  documentType: DocumentType;
  financialYear: string;
  series: string;
  prefix: string;
  startingNumber: number;
  lastAllocated: number;
  nextPreview: string | null;
  sequenceVersion: number;
  configLocked: boolean;
  hasPendingReservation: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyBanking {
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  ifsc: string;
  upiId: string;
}

export interface CompanyBranding {
  logoAssetId: string | null;
  signatureAssetId: string | null;
  stampAssetId: string | null;
  paymentQrAssetId: string | null;
}

export interface DocumentDefaults {
  invoiceTerms: string;
  invoiceNotes: string;
  quotationTerms: string;
  quotationNotes: string;
  challanTerms: string;
  challanNotes: string;
}

export interface CompanyDetails {
  name: string;
  tradeName: string;
  businessType: string;
  contactPerson: string;
  mobile: string;
  whatsapp: string;
  email: string;
  website: string;
  address: CompanyAddress;
  tax: CompanyTax;
  banking: CompanyBanking;
}

export interface OwnerSummary {
  id: string;
  name: string;
  email: string;
  status: 'active' | 'suspended';
  mustChangePassword: boolean;
}

export interface BusinessListItem {
  id: string;
  companyName: string;
  status: BusinessStatus;
  showCompanyProfile: boolean;
  owner: OwnerSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessDetailDTO {
  id: string;
  status: BusinessStatus;
  revision: number;
  schemaVersion: number;
  company: CompanyDetails;
  branding: CompanyBranding;
  assignedTemplates?: Record<DocumentType, string | null>;
  visibility: {
    showCompanyProfile: boolean;
  };
  documentDefaults: DocumentDefaults;
  owner: OwnerSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export type ActivityScope = 'business' | 'platform';

export interface ActivityLogItem {
  id: string;
  actorUserId: string;
  scope?: ActivityScope;
  affectedBusinessId: string | null;
  affectedBusinessName?: string | null;
  action: ActivityAction;
  targetId: string | null;
  outcome: 'success' | 'partial';
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface CreateBusinessPayload {
  company: CompanyDetails & { documentDefaults?: DocumentDefaults };
  owner: {
    name: string;
    email: string;
    temporaryPassword: string;
  };
  showCompanyProfile: boolean;
}

export function generateTemporaryPassword(length = 20): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
  const bytes = new Uint8Array(length);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export function createEmptyCompanyDetails(): CompanyDetails {
  return {
    name: '',
    tradeName: '',
    businessType: '',
    contactPerson: '',
    mobile: '',
    whatsapp: '',
    email: '',
    website: '',
    address: {
      line1: '',
      line2: '',
      city: '',
      district: '',
      state: '',
      stateCode: '',
      pinCode: '',
      country: 'India',
    },
    tax: {
      gstin: '',
      pan: '',
      defaultTaxMode: 'non_gst',
    },
    banking: {
      bankName: '',
      accountHolderName: '',
      accountNumber: '',
      ifsc: '',
      upiId: '',
    },
  };
}

export function createEmptyDocumentDefaults(): DocumentDefaults {
  return {
    invoiceTerms: '',
    invoiceNotes: '',
    quotationTerms: '',
    quotationNotes: '',
    challanTerms: '',
    challanNotes: '',
  };
}
