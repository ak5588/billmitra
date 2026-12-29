import mongoose from 'mongoose';
import { HttpError } from '../utils/httpError';
import { validateEmail, validateNewPassword } from './authValidator';
import { isValidDomesticStateCode } from '../domain/documents/validation/indiaStates';
import { parseExactDecimalString } from '../domain/documents/calculation/decimal';
import type {
  ActivityAction,
  AssetKind,
  BusinessStatus,
  CompanyProfileInput,
  RegistrationCategory,
  TaxMode,
} from '../types/business';

const VALID_BUSINESS_STATUSES = new Set<BusinessStatus>(['provisioning', 'active', 'suspended']);
const VALID_TAX_MODES = new Set<TaxMode>(['gst', 'non_gst']);
const VALID_REG_CATEGORIES = new Set<RegistrationCategory>([
  'unregistered',
  'regular_gst',
  'composition',
]);
const VALID_ASSET_KINDS = new Set<AssetKind>(['logo', 'signature', 'stamp', 'payment_qr']);
const VALID_ACTIVITY_ACTIONS = new Set<ActivityAction>([
  'business_created',
  'company_profile_updated',
  'owner_identity_updated',
  'business_suspended',
  'business_reactivated',
  'owner_password_reset',
  'visibility_updated',
  'branding_asset_updated',
  'document_sequence_configured',
  'template_created',
  'template_published',
  'template_retired',
  'template_assigned',
  'template_assignment_cleared',
]);

const OPTIONAL_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTIN_REGEX = /^[0-9A-Z]{15}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const PIN_REGEX = /^[0-9]{4,10}$/;

function optionalTrimmedString(raw: unknown, maxLen: number, fieldName: string): string | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return '';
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

export function assertValidObjectId(id: string, label = 'ID'): string {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new HttpError(400, `Invalid ${label}.`, 'INVALID_ID');
  }
  return id;
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parsePagination(query: any) {
  const rawLimit = Number(query?.limit);
  const limit = Number.isInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, 50) : 20;
  const rawPage = Number(query?.page);
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? Math.min(rawPage, 10000) : 1;
  const q = typeof query?.q === 'string' ? query.q.trim().slice(0, 100) : '';
  return { limit, page, q };
}

export function parseBusinessStatus(raw: unknown): BusinessStatus {
  if (typeof raw !== 'string' || !VALID_BUSINESS_STATUSES.has(raw as BusinessStatus)) {
    throw new HttpError(400, 'Invalid business status.', 'VALIDATION_ERROR');
  }
  return raw as BusinessStatus;
}

export function parseOptionalBusinessStatus(raw: unknown): BusinessStatus | undefined {
  if (raw === undefined || raw === '' || raw === 'all') return undefined;
  return parseBusinessStatus(raw);
}

export function parseOptionalActivityAction(raw: unknown): ActivityAction | undefined {
  if (raw === undefined || raw === '' || raw === 'all') return undefined;
  if (typeof raw !== 'string' || !VALID_ACTIVITY_ACTIONS.has(raw as ActivityAction)) {
    throw new HttpError(400, 'Invalid activity action filter.', 'VALIDATION_ERROR');
  }
  return raw as ActivityAction;
}

export function parseAssetKind(raw: unknown): AssetKind {
  if (typeof raw !== 'string' || !VALID_ASSET_KINDS.has(raw as AssetKind)) {
    throw new HttpError(
      400,
      'Invalid asset kind. Allowed values: logo, signature, stamp, payment_qr.',
      'VALIDATION_ERROR'
    );
  }
  return raw as AssetKind;
}

export function parseExpectedRevision(raw: unknown): number | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
    throw new HttpError(400, 'expectedRevision must be a non-negative integer.', 'VALIDATION_ERROR');
  }
  return raw;
}

export function validateCompanyProfileInput(
  raw: any,
  options: { requireName: boolean }
): CompanyProfileInput {
  if (!raw || typeof raw !== 'object') {
    throw new HttpError(400, 'Company details are required.', 'VALIDATION_ERROR');
  }

  const name = optionalTrimmedString(raw.name, 160, 'company.name');
  if (options.requireName && !name) {
    throw new HttpError(400, 'Company name is required.', 'VALIDATION_ERROR', {
      'company.name': 'Company name is required.',
    });
  }
  if (name !== undefined && !name) {
    throw new HttpError(400, 'Company name cannot be empty.', 'VALIDATION_ERROR', {
      'company.name': 'Company name cannot be empty.',
    });
  }

  const email = optionalTrimmedString(raw.email, 160, 'company.email')?.toLowerCase();
  if (email && !OPTIONAL_EMAIL_REGEX.test(email)) {
    throw new HttpError(400, 'Please enter a valid company email address.', 'VALIDATION_ERROR', {
      'company.email': 'Invalid email address.',
    });
  }

  const website = optionalTrimmedString(raw.website, 240, 'company.website');
  if (website && !/^https?:\/\//i.test(website)) {
    throw new HttpError(
      400,
      'Website must start with http:// or https://.',
      'VALIDATION_ERROR',
      { 'company.website': 'Must start with http:// or https://.' }
    );
  }

  let address: CompanyProfileInput['address'];
  if (raw.address !== undefined) {
    if (!raw.address || typeof raw.address !== 'object') {
      throw new HttpError(400, 'Invalid address payload.', 'VALIDATION_ERROR');
    }
    const pinCode = optionalTrimmedString(raw.address.pinCode, 10, 'address.pinCode');
    if (pinCode && !PIN_REGEX.test(pinCode)) {
      throw new HttpError(400, 'PIN code must contain 4 to 10 digits.', 'VALIDATION_ERROR', {
        'address.pinCode': 'Must contain 4 to 10 digits.',
      });
    }
    address = {
      line1: optionalTrimmedString(raw.address.line1, 200, 'address.line1'),
      line2: optionalTrimmedString(raw.address.line2, 200, 'address.line2'),
      city: optionalTrimmedString(raw.address.city, 100, 'address.city'),
      district: optionalTrimmedString(raw.address.district, 100, 'address.district'),
      state: optionalTrimmedString(raw.address.state, 100, 'address.state'),
      stateCode: optionalTrimmedString(raw.address.stateCode, 10, 'address.stateCode'),
      pinCode,
      country: optionalTrimmedString(raw.address.country, 80, 'address.country') || 'India',
    };
  }

  let tax: CompanyProfileInput['tax'];
  if (raw.tax !== undefined) {
    if (!raw.tax || typeof raw.tax !== 'object') {
      throw new HttpError(400, 'Invalid tax payload.', 'VALIDATION_ERROR');
    }
    const gstin = optionalTrimmedString(raw.tax.gstin, 15, 'tax.gstin')?.toUpperCase();
    if (gstin && !GSTIN_REGEX.test(gstin)) {
      throw new HttpError(400, 'GSTIN must be 15 alphanumeric characters.', 'VALIDATION_ERROR', {
        'tax.gstin': 'Must be 15 alphanumeric characters.',
      });
    }
    const pan = optionalTrimmedString(raw.tax.pan, 10, 'tax.pan')?.toUpperCase();
    if (pan && !PAN_REGEX.test(pan)) {
      throw new HttpError(400, 'PAN must follow the format AAAAA9999A.', 'VALIDATION_ERROR', {
        'tax.pan': 'Format: AAAAA9999A.',
      });
    }
    let defaultTaxMode: TaxMode | undefined;
    if (raw.tax.defaultTaxMode !== undefined) {
      if (
        typeof raw.tax.defaultTaxMode !== 'string' ||
        !VALID_TAX_MODES.has(raw.tax.defaultTaxMode as TaxMode)
      ) {
        throw new HttpError(400, 'defaultTaxMode must be "gst" or "non_gst".', 'VALIDATION_ERROR', {
          'tax.defaultTaxMode': 'Must be "gst" or "non_gst".',
        });
      }
      defaultTaxMode = raw.tax.defaultTaxMode as TaxMode;
    }

    let registrationCategory: RegistrationCategory | null | undefined;
    if (raw.tax.registrationCategory !== undefined) {
      if (raw.tax.registrationCategory === null || raw.tax.registrationCategory === '') {
        registrationCategory = null;
      } else if (
        typeof raw.tax.registrationCategory !== 'string' ||
        !VALID_REG_CATEGORIES.has(raw.tax.registrationCategory as RegistrationCategory)
      ) {
        throw new HttpError(
          400,
          'registrationCategory must be "unregistered", "regular_gst", "composition", or null.',
          'VALIDATION_ERROR',
          { 'tax.registrationCategory': 'Invalid registration category.' }
        );
      } else {
        registrationCategory = raw.tax.registrationCategory as RegistrationCategory;
      }
    }

    const registrationStateCode = optionalTrimmedString(
      raw.tax.registrationStateCode,
      10,
      'tax.registrationStateCode'
    );
    if (registrationStateCode && !isValidDomesticStateCode(registrationStateCode)) {
      throw new HttpError(
        400,
        'Invalid or unsupported domestic GST state/UT code.',
        'VALIDATION_ERROR',
        { 'tax.registrationStateCode': 'Enter a valid 2-digit Indian GST state/UT code.' }
      );
    }

    let permittedTaxModes: TaxMode[] | undefined;
    if (raw.tax.permittedTaxModes !== undefined) {
      if (!Array.isArray(raw.tax.permittedTaxModes) || raw.tax.permittedTaxModes.length > 2) {
        throw new HttpError(
          400,
          'permittedTaxModes must be an array of "gst" and/or "non_gst".',
          'VALIDATION_ERROR'
        );
      }
      const unique = new Set<TaxMode>();
      for (const m of raw.tax.permittedTaxModes) {
        if (typeof m !== 'string' || !VALID_TAX_MODES.has(m as TaxMode)) {
          throw new HttpError(
            400,
            'permittedTaxModes may only contain "gst" or "non_gst".',
            'VALIDATION_ERROR'
          );
        }
        unique.add(m as TaxMode);
      }
      permittedTaxModes = Array.from(unique);
    }

    let permittedGstRates: string[] | undefined;
    if (raw.tax.permittedGstRates !== undefined) {
      if (!Array.isArray(raw.tax.permittedGstRates) || raw.tax.permittedGstRates.length > 20) {
        throw new HttpError(
          400,
          'permittedGstRates must be an array of up to 20 exact decimal rate strings.',
          'VALIDATION_ERROR'
        );
      }
      const seen = new Set<string>();
      const cleaned: string[] = [];
      for (const r of raw.tax.permittedGstRates) {
        try {
          const parsed = parseExactDecimalString(r, {
            field: 'tax.permittedGstRates',
            maxDecimals: 2,
            maxValue: '100',
            allowZero: true,
          });
          if (!seen.has(parsed.value.toString())) {
            seen.add(parsed.value.toString());
            cleaned.push(parsed.canonical);
          }
        } catch (err) {
          throw new HttpError(
            400,
            err instanceof Error ? err.message : 'Invalid permitted GST rate.',
            'VALIDATION_ERROR',
            { 'tax.permittedGstRates': 'Use decimal strings between 0 and 100 (max 2 decimals).' }
          );
        }
      }
      permittedGstRates = cleaned;
    }

    tax = {
      gstin,
      pan,
      defaultTaxMode,
      registrationCategory,
      registrationStateCode,
      permittedTaxModes,
      permittedGstRates,
    };
  }

  let banking: CompanyProfileInput['banking'];
  if (raw.banking !== undefined) {
    if (!raw.banking || typeof raw.banking !== 'object') {
      throw new HttpError(400, 'Invalid banking payload.', 'VALIDATION_ERROR');
    }
    const ifsc = optionalTrimmedString(raw.banking.ifsc, 11, 'banking.ifsc')?.toUpperCase();
    if (ifsc && !IFSC_REGEX.test(ifsc)) {
      throw new HttpError(400, 'IFSC must follow standard 11-character format.', 'VALIDATION_ERROR', {
        'banking.ifsc': 'Invalid IFSC format.',
      });
    }
    banking = {
      bankName: optionalTrimmedString(raw.banking.bankName, 120, 'banking.bankName'),
      accountHolderName: optionalTrimmedString(
        raw.banking.accountHolderName,
        120,
        'banking.accountHolderName'
      ),
      accountNumber: optionalTrimmedString(
        raw.banking.accountNumber,
        40,
        'banking.accountNumber'
      ),
      ifsc,
      upiId: optionalTrimmedString(raw.banking.upiId, 120, 'banking.upiId'),
    };
  }

  let documentDefaults: CompanyProfileInput['documentDefaults'];
  if (raw.documentDefaults !== undefined) {
    if (!raw.documentDefaults || typeof raw.documentDefaults !== 'object') {
      throw new HttpError(400, 'Invalid documentDefaults payload.', 'VALIDATION_ERROR');
    }
    documentDefaults = {
      invoiceTerms: optionalTrimmedString(
        raw.documentDefaults.invoiceTerms,
        1000,
        'documentDefaults.invoiceTerms'
      ),
      invoiceNotes: optionalTrimmedString(
        raw.documentDefaults.invoiceNotes,
        1000,
        'documentDefaults.invoiceNotes'
      ),
      quotationTerms: optionalTrimmedString(
        raw.documentDefaults.quotationTerms,
        1000,
        'documentDefaults.quotationTerms'
      ),
      quotationNotes: optionalTrimmedString(
        raw.documentDefaults.quotationNotes,
        1000,
        'documentDefaults.quotationNotes'
      ),
      challanTerms: optionalTrimmedString(
        raw.documentDefaults.challanTerms,
        1000,
        'documentDefaults.challanTerms'
      ),
      challanNotes: optionalTrimmedString(
        raw.documentDefaults.challanNotes,
        1000,
        'documentDefaults.challanNotes'
      ),
    };
  }

  return {
    name: name || '',
    tradeName: optionalTrimmedString(raw.tradeName, 160, 'company.tradeName'),
    businessType: optionalTrimmedString(raw.businessType, 100, 'company.businessType'),
    contactPerson: optionalTrimmedString(raw.contactPerson, 120, 'company.contactPerson'),
    mobile: optionalTrimmedString(raw.mobile, 30, 'company.mobile'),
    whatsapp: optionalTrimmedString(raw.whatsapp, 30, 'company.whatsapp'),
    email,
    website,
    address,
    tax,
    banking,
    documentDefaults,
  };
}

export function validateCreateBusinessInput(body: any) {
  const company = validateCompanyProfileInput(body?.company, { requireName: true });
  const ownerName = optionalTrimmedString(body?.owner?.name, 120, 'owner.name') || '';
  const ownerEmail = validateEmail(body?.owner?.email);
  const temporaryPassword = validateNewPassword(body?.owner?.temporaryPassword, 'owner.temporaryPassword');
  const showCompanyProfile =
    body?.showCompanyProfile === undefined ? true : Boolean(body.showCompanyProfile);

  return {
    company,
    owner: {
      name: ownerName,
      email: ownerEmail,
      temporaryPassword,
    },
    showCompanyProfile,
  };
}

export function validateUpdateOwnerInput(body: any) {
  const name = optionalTrimmedString(body?.name, 120, 'name');
  const email = body?.email !== undefined ? validateEmail(body.email) : undefined;
  const expectedRevision = parseExpectedRevision(body?.expectedRevision);

  if (name === undefined && email === undefined) {
    throw new HttpError(400, 'At least one owner field (name or email) is required.', 'VALIDATION_ERROR');
  }

  return { name, email, expectedRevision };
}

export function validateUpdateVisibilityInput(body: any) {
  if (typeof body?.showCompanyProfile !== 'boolean') {
    throw new HttpError(400, 'showCompanyProfile must be a boolean.', 'VALIDATION_ERROR');
  }
  return {
    showCompanyProfile: body.showCompanyProfile,
    expectedRevision: parseExpectedRevision(body?.expectedRevision),
  };
}

export function validateUpdateStatusInput(body: any) {
  const status = body?.status;
  if (status !== 'active' && status !== 'suspended') {
    throw new HttpError(
      400,
      'Status transition target must be "active" or "suspended".',
      'VALIDATION_ERROR'
    );
  }
  const reason = optionalTrimmedString(body?.reason, 300, 'reason') || '';
  return {
    status: status as 'active' | 'suspended',
    reason,
    expectedRevision: parseExpectedRevision(body?.expectedRevision),
  };
}

export function validateResetOwnerPasswordInput(body: any) {
  const temporaryPassword = validateNewPassword(body?.temporaryPassword, 'temporaryPassword');
  return {
    temporaryPassword,
    expectedRevision: parseExpectedRevision(body?.expectedRevision),
  };
}

export function parseProvisioningKey(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length < 8 || trimmed.length > 128 || !/^[a-zA-Z0-9._:-]+$/.test(trimmed)) {
    throw new HttpError(
      400,
      'Idempotency-Key must be 8–128 characters using letters, numbers, ".", "_", ":", or "-".',
      'INVALID_IDEMPOTENCY_KEY'
    );
  }
  return trimmed;
}
