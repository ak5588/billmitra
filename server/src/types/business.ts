export type BusinessStatus = 'provisioning' | 'active' | 'suspended';
export type TaxMode = 'gst' | 'non_gst';
export type RegistrationCategory = 'unregistered' | 'regular_gst' | 'composition';
export type AssetKind = 'logo' | 'signature' | 'stamp' | 'payment_qr';
export type AllowedAssetMime = 'image/png' | 'image/jpeg' | 'image/webp';

export type ActivityScope = 'business' | 'platform';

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

export const PLATFORM_ACTIVITY_ACTIONS: ReadonlySet<ActivityAction> = new Set<ActivityAction>([
  'template_created',
  'template_published',
  'template_retired',
]);

export interface CompanyProfileInput {
  name: string;
  tradeName?: string;
  businessType?: string;
  contactPerson?: string;
  mobile?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    district?: string;
    state?: string;
    stateCode?: string;
    pinCode?: string;
    country?: string;
  };
  tax?: {
    gstin?: string;
    pan?: string;
    defaultTaxMode?: TaxMode;
    registrationCategory?: RegistrationCategory | null;
    registrationStateCode?: string;
    permittedTaxModes?: TaxMode[];
    permittedGstRates?: string[];
  };
  banking?: {
    bankName?: string;
    accountHolderName?: string;
    accountNumber?: string;
    ifsc?: string;
    upiId?: string;
  };
  documentDefaults?: {
    invoiceTerms?: string;
    invoiceNotes?: string;
    quotationTerms?: string;
    quotationNotes?: string;
    challanTerms?: string;
    challanNotes?: string;
  };
}
