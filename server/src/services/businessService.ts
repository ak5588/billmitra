import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { Business, IBusiness } from '../models/Business';
import { User } from '../models/User';
import { HttpError } from '../utils/httpError';
import { recordActivity } from './activityService';
import {
  escapeRegex,
  parseOptionalBusinessStatus,
  parsePagination,
} from '../validators/businessValidator';
import type { CompanyProfileInput } from '../types/business';

function buildPayloadHash(input: {
  company: CompanyProfileInput;
  owner: { name: string; email: string };
  showCompanyProfile: boolean;
}): string {
  // Explicitly hash ONLY non-secret provisioning metadata (never plaintext passwords or hashes).
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        companyName: input.company.name.trim().toLowerCase(),
        ownerEmail: input.owner.email,
        ownerName: input.owner.name,
        showCompanyProfile: input.showCompanyProfile,
      })
    )
    .digest('hex');
}

function serializeBranding(branding: IBusiness['branding'] | undefined) {
  return {
    logoAssetId: branding?.logoAssetId?.toString() || null,
    signatureAssetId: branding?.signatureAssetId?.toString() || null,
    stampAssetId: branding?.stampAssetId?.toString() || null,
    paymentQrAssetId: branding?.paymentQrAssetId?.toString() || null,
  };
}

function serializeAdminBusiness(business: any, owner: any) {
  return {
    id: business._id.toString(),
    status: business.status,
    revision: business.revision,
    schemaVersion: business.schemaVersion,
    company: {
      name: business.company?.name || '',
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
      tax: {
        gstin: business.company?.tax?.gstin || '',
        pan: business.company?.tax?.pan || '',
        defaultTaxMode: business.company?.tax?.defaultTaxMode || 'non_gst',
        registrationCategory: business.company?.tax?.registrationCategory ?? null,
        registrationStateCode: business.company?.tax?.registrationStateCode || '',
        permittedTaxModes: Array.isArray(business.company?.tax?.permittedTaxModes)
          ? business.company.tax.permittedTaxModes
          : [],
        permittedGstRates: Array.isArray(business.company?.tax?.permittedGstRates)
          ? business.company.tax.permittedGstRates
          : [],
      },
      banking: {
        bankName: business.company?.banking?.bankName || '',
        accountHolderName: business.company?.banking?.accountHolderName || '',
        accountNumber: business.company?.banking?.accountNumber || '',
        ifsc: business.company?.banking?.ifsc || '',
        upiId: business.company?.banking?.upiId || '',
      },
    },
    branding: serializeBranding(business.branding),
    assignedTemplates: {
      invoice: business.assignedTemplates?.invoice?.toString() || null,
      quotation: business.assignedTemplates?.quotation?.toString() || null,
      challan: business.assignedTemplates?.challan?.toString() || null,
    },
    visibility: {
      showCompanyProfile: Boolean(business.visibility?.showCompanyProfile),
    },
    documentDefaults: {
      invoiceTerms: business.documentDefaults?.invoiceTerms || '',
      invoiceNotes: business.documentDefaults?.invoiceNotes || '',
      quotationTerms: business.documentDefaults?.quotationTerms || '',
      quotationNotes: business.documentDefaults?.quotationNotes || '',
      challanTerms: business.documentDefaults?.challanTerms || '',
      challanNotes: business.documentDefaults?.challanNotes || '',
    },
    owner: owner
      ? {
          id: owner._id.toString(),
          name: owner.name || '',
          email: owner.email,
          status: owner.status || 'suspended',
          mustChangePassword: Boolean(owner.mustChangePassword),
        }
      : null,
    createdAt: business.createdAt,
    updatedAt: business.updatedAt,
  };
}

function serializeOwnerProfile(business: any) {
  return {
    businessId: business._id.toString(),
    company: {
      name: business.company?.name || '',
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
      tax: {
        gstin: business.company?.tax?.gstin || '',
        pan: business.company?.tax?.pan || '',
        defaultTaxMode: business.company?.tax?.defaultTaxMode || 'non_gst',
        registrationCategory: business.company?.tax?.registrationCategory ?? null,
        registrationStateCode: business.company?.tax?.registrationStateCode || '',
        permittedTaxModes: Array.isArray(business.company?.tax?.permittedTaxModes)
          ? business.company.tax.permittedTaxModes
          : [],
        permittedGstRates: Array.isArray(business.company?.tax?.permittedGstRates)
          ? business.company.tax.permittedGstRates
          : [],
      },
      banking: {
        bankName: business.company?.banking?.bankName || '',
        accountHolderName: business.company?.banking?.accountHolderName || '',
        accountNumber: business.company?.banking?.accountNumber || '',
        ifsc: business.company?.banking?.ifsc || '',
        upiId: business.company?.banking?.upiId || '',
      },
    },
    branding: serializeBranding(business.branding),
    documentDefaults: {
      invoiceTerms: business.documentDefaults?.invoiceTerms || '',
      invoiceNotes: business.documentDefaults?.invoiceNotes || '',
      quotationTerms: business.documentDefaults?.quotationTerms || '',
      quotationNotes: business.documentDefaults?.quotationNotes || '',
      challanTerms: business.documentDefaults?.challanTerms || '',
      challanNotes: business.documentDefaults?.challanNotes || '',
    },
  };
}

function buildCompanyDocument(company: CompanyProfileInput) {
  return {
    name: company.name,
    normalizedName: company.name.trim().toLowerCase(),
    tradeName: company.tradeName || '',
    businessType: company.businessType || '',
    contactPerson: company.contactPerson || '',
    mobile: company.mobile || '',
    whatsapp: company.whatsapp || '',
    email: company.email || '',
    website: company.website || '',
    address: {
      line1: company.address?.line1 || '',
      line2: company.address?.line2 || '',
      city: company.address?.city || '',
      district: company.address?.district || '',
      state: company.address?.state || '',
      stateCode: company.address?.stateCode || '',
      pinCode: company.address?.pinCode || '',
      country: company.address?.country || 'India',
    },
    tax: {
      gstin: company.tax?.gstin || '',
      pan: company.tax?.pan || '',
      defaultTaxMode: company.tax?.defaultTaxMode || 'non_gst',
      registrationCategory: company.tax?.registrationCategory ?? null,
      registrationStateCode: company.tax?.registrationStateCode || '',
      permittedTaxModes: company.tax?.permittedTaxModes ?? [],
      permittedGstRates: company.tax?.permittedGstRates ?? [],
    },
    banking: {
      bankName: company.banking?.bankName || '',
      accountHolderName: company.banking?.accountHolderName || '',
      accountNumber: company.banking?.accountNumber || '',
      ifsc: company.banking?.ifsc || '',
      upiId: company.banking?.upiId || '',
    },
  };
}

function buildDocumentDefaults(company: CompanyProfileInput) {
  return {
    invoiceTerms: company.documentDefaults?.invoiceTerms || '',
    invoiceNotes: company.documentDefaults?.invoiceNotes || '',
    quotationTerms: company.documentDefaults?.quotationTerms || '',
    quotationNotes: company.documentDefaults?.quotationNotes || '',
    challanTerms: company.documentDefaults?.challanTerms || '',
    challanNotes: company.documentDefaults?.challanNotes || '',
  };
}

function checkExpectedRevision(business: any, expectedRevision: number | undefined) {
  if (expectedRevision !== undefined && business.revision !== expectedRevision) {
    throw new HttpError(
      409,
      'This business record was modified by another request. Reload and try again.',
      'REVISION_CONFLICT'
    );
  }
}

/**
 * Recoverable, standalone-MongoDB-safe business provisioning workflow:
 * 1. Check idempotency key (reject mismatched payload; replay completed result safely).
 * 2. Create owner account in blocked `suspended` state (never reuses existing/legacy accounts).
 * 3. Create business in `provisioning` state linked via unique `ownerUserId`.
 * 4. Activate owner (`status: active`), then activate business (`status: active`).
 *    Any partial state fails closed because auth requires BOTH user & business active.
 * 5. Record idempotent `business_created` audit entry.
 */
export async function provisionBusiness(
  actorUserId: string,
  input: {
    company: CompanyProfileInput;
    owner: { name: string; email: string; temporaryPassword: string };
    showCompanyProfile: boolean;
  },
  provisioningKey?: string
) {
  await Promise.all([User.createIndexes(), Business.createIndexes()]);

  const payloadHash = buildPayloadHash(input);

  // Step 1: Idempotency / recovery check
  if (provisioningKey) {
    const existingByKey = await Business.findOne({ provisioningKey });
    if (existingByKey) {
      if (existingByKey.provisioningPayloadHash !== payloadHash) {
        throw new HttpError(
          409,
          'Idempotency-Key was already used with different business details.',
          'IDEMPOTENCY_CONFLICT'
        );
      }

      const existingOwner = await User.findById(existingByKey.ownerUserId).select(
        'name email role status mustChangePassword'
      );

      if (!existingOwner) {
        throw new HttpError(
          409,
          'Interrupted provisioning record is missing its owner account and requires manual review.',
          'PROVISIONING_CONFLICT'
        );
      }

      // Recover interrupted provisioning cleanly.
      if (existingByKey.status === 'provisioning') {
        if (existingOwner.status !== 'active') {
          existingOwner.status = 'active';
          existingOwner.provisioningKey = undefined;
          await existingOwner.save();
        } else if (existingOwner.provisioningKey) {
          existingOwner.provisioningKey = undefined;
          await existingOwner.save();
        }
        existingByKey.status = 'active';
        existingByKey.revision = (existingByKey.revision || 0) + 1;
        await existingByKey.save();
      } else if (existingOwner.provisioningKey) {
        existingOwner.provisioningKey = undefined;
        await existingOwner.save();
      }

      const audit = await recordActivity({
        actorUserId,
        affectedBusinessId: existingByKey._id.toString(),
        action: 'business_created',
        targetId: existingByKey._id.toString(),
        idempotencyKey: `business_created:${existingByKey._id.toString()}`,
        metadata: {
          companyName: existingByKey.company.name,
          showCompanyProfile: existingByKey.visibility.showCompanyProfile,
        },
      });

      return {
        business: serializeAdminBusiness(existingByKey, existingOwner),
        replayed: true,
        auditRecorded: audit.recorded,
      };
    }

    // Check whether an interrupted prior attempt left an orphaned suspended owner
    // carrying this exact provisioningKey before creating the Business document.
    const ownerByKey = await User.findOne({ provisioningKey });
    if (ownerByKey) {
      if (
        ownerByKey.role !== 'business_owner' ||
        ownerByKey.status !== 'suspended' ||
        ownerByKey.email !== input.owner.email
      ) {
        throw new HttpError(
          409,
          'Idempotency-Key was already used with a different owner account.',
          'IDEMPOTENCY_CONFLICT'
        );
      }
      const linkedBiz = await Business.findOne({ ownerUserId: ownerByKey._id }).select('_id');
      if (linkedBiz) {
        throw new HttpError(
          409,
          'A business provisioning conflict occurred. Please retry.',
          'PROVISIONING_CONFLICT'
        );
      }
    }
  }

  // Step 2: Ensure owner email does not already exist (never promote/reuse legacy or unrelated accounts).
  // Only recover an orphaned suspended owner created by this exact provisioningKey.
  let owner: any = null;
  let createdOwnerInThisCall = false;
  const existingEmail = await User.findOne({ email: input.owner.email });
  if (existingEmail) {
    const canRecoverOrphan =
      Boolean(provisioningKey) &&
      existingEmail.provisioningKey === provisioningKey &&
      existingEmail.role === 'business_owner' &&
      existingEmail.status === 'suspended' &&
      !(await Business.exists({ ownerUserId: existingEmail._id }));

    if (!canRecoverOrphan) {
      throw new HttpError(
        409,
        'An account with this owner email already exists. Existing accounts cannot be reused.',
        'EMAIL_EXISTS'
      );
    }
    owner = existingEmail;
  }

  // Step 3: Create owner in blocked `suspended` state with `mustChangePassword: true`
  if (!owner) {
    const passwordHash = await bcrypt.hash(input.owner.temporaryPassword, 10);
    try {
      owner = await User.create({
        name: input.owner.name,
        email: input.owner.email,
        passwordHash,
        role: 'business_owner',
        status: 'suspended',
        authVersion: 0,
        mustChangePassword: true,
        ...(provisioningKey ? { provisioningKey } : {}),
      });
      createdOwnerInThisCall = true;
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new HttpError(
          409,
          'An account with this owner email already exists.',
          'EMAIL_EXISTS'
        );
      }
      throw err;
    }
  }

  // Step 4: Create business in `provisioning` state
  let business: any;
  try {
    business = await Business.create({
      ownerUserId: owner._id,
      status: 'provisioning',
      revision: 0,
      schemaVersion: 1,
      ...(provisioningKey ? { provisioningKey, provisioningPayloadHash: payloadHash } : {}),
      company: buildCompanyDocument(input.company),
      branding: {},
      visibility: { showCompanyProfile: input.showCompanyProfile },
      documentDefaults: buildDocumentDefaults(input.company),
    });
  } catch (err: any) {
    // Only clean up the owner account if THIS call created it and it is still unlinked & suspended.
    if (createdOwnerInThisCall) {
      const stillLinked = await Business.exists({ ownerUserId: owner._id }).catch(() => true);
      if (!stillLinked) {
        await User.deleteOne({
          _id: owner._id,
          status: 'suspended',
          role: 'business_owner',
        }).catch(() => undefined);
      }
    }
    if (err?.code === 11000) {
      if (provisioningKey) {
        const raced = await Business.findOne({ provisioningKey });
        if (raced && raced.provisioningPayloadHash === payloadHash) {
          const racedOwner = await User.findById(raced.ownerUserId).select(
            'name email role status mustChangePassword'
          );
          if (racedOwner) {
            return {
              business: serializeAdminBusiness(raced, racedOwner),
              replayed: true,
              auditRecorded: true,
            };
          }
        }
      }
      throw new HttpError(
        409,
        'A business provisioning conflict occurred. Please retry.',
        'PROVISIONING_CONFLICT'
      );
    }
    throw err;
  }

  // Step 5: Activate owner & clear temporary provisioning marker, then activate business
  // (fail closed if interrupted: auth requires BOTH user & business active).
  owner.status = 'active';
  owner.provisioningKey = undefined;
  await owner.save();

  business.status = 'active';
  business.revision = 1;
  await business.save();

  // Step 6: Record idempotent audit event
  const audit = await recordActivity({
    actorUserId,
    affectedBusinessId: business._id.toString(),
    action: 'business_created',
    targetId: business._id.toString(),
    idempotencyKey: `business_created:${business._id.toString()}`,
    metadata: {
      companyName: business.company.name,
      showCompanyProfile: business.visibility.showCompanyProfile,
    },
  });

  return {
    business: serializeAdminBusiness(business, owner),
    replayed: false,
    auditRecorded: audit.recorded,
  };
}

export async function listBusinesses(query: any) {
  const { limit, page, q } = parsePagination(query);
  const status = parseOptionalBusinessStatus(query?.status);

  const filter: Record<string, unknown> = {};
  if (status) {
    filter.status = status;
  }

  if (q) {
    const escaped = escapeRegex(q);
    const matchingOwners = await User.find({
      role: 'business_owner',
      $or: [
        { email: { $regex: escaped, $options: 'i' } },
        { name: { $regex: escaped, $options: 'i' } },
      ],
    })
      .select('_id')
      .limit(100)
      .lean();

    const ownerIds = matchingOwners.map((u) => u._id);
    filter.$or = [
      { 'company.normalizedName': { $regex: escaped, $options: 'i' } },
      { 'company.name': { $regex: escaped, $options: 'i' } },
      ...(ownerIds.length > 0 ? [{ ownerUserId: { $in: ownerIds } }] : []),
    ];
  }

  const skip = (page - 1) * limit;
  const [businesses, total] = await Promise.all([
    Business.find(filter)
      .select('ownerUserId status revision company.name visibility.showCompanyProfile createdAt updatedAt')
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Business.countDocuments(filter),
  ]);

  const ownerIds = businesses.map((b) => b.ownerUserId);
  const owners = await User.find({ _id: { $in: ownerIds } })
    .select('name email status mustChangePassword')
    .lean();
  const ownerMap = new Map(owners.map((u) => [u._id.toString(), u]));

  return {
    items: businesses.map((b) => {
      const owner = ownerMap.get(b.ownerUserId.toString());
      return {
        id: b._id.toString(),
        companyName: b.company?.name || '',
        status: b.status,
        showCompanyProfile: Boolean(b.visibility?.showCompanyProfile),
        owner: owner
          ? {
              id: owner._id.toString(),
              name: owner.name || '',
              email: owner.email,
              status: owner.status || 'suspended',
              mustChangePassword: Boolean(owner.mustChangePassword),
            }
          : null,
        createdAt: b.createdAt,
        updatedAt: b.updatedAt,
      };
    }),
    page,
    limit,
    total,
    hasMore: skip + businesses.length < total,
  };
}

export async function getBusinessDetailsForAdmin(businessId: string) {
  const business = await Business.findById(businessId).lean();
  if (!business) {
    throw new HttpError(404, 'Business not found.', 'NOT_FOUND');
  }
  const owner = await User.findById(business.ownerUserId)
    .select('name email role status mustChangePassword')
    .lean();
  return serializeAdminBusiness(business, owner);
}

export async function updateCompanyProfile(
  actorUserId: string,
  businessId: string,
  company: CompanyProfileInput,
  expectedRevision?: number
) {
  const business = await Business.findById(businessId);
  if (!business) {
    throw new HttpError(404, 'Business not found.', 'NOT_FOUND');
  }
  checkExpectedRevision(business, expectedRevision);

  const changedSections: string[] = [];

  if (company.name) {
    business.company.name = company.name;
    business.company.normalizedName = company.name.trim().toLowerCase();
    changedSections.push('identity');
  }
  if (company.tradeName !== undefined) business.company.tradeName = company.tradeName;
  if (company.businessType !== undefined) business.company.businessType = company.businessType;
  if (company.contactPerson !== undefined) business.company.contactPerson = company.contactPerson;
  if (company.mobile !== undefined) business.company.mobile = company.mobile;
  if (company.whatsapp !== undefined) business.company.whatsapp = company.whatsapp;
  if (company.email !== undefined) business.company.email = company.email;
  if (company.website !== undefined) business.company.website = company.website;

  if (company.address) {
    changedSections.push('address');
    if (company.address.line1 !== undefined) business.company.address.line1 = company.address.line1;
    if (company.address.line2 !== undefined) business.company.address.line2 = company.address.line2;
    if (company.address.city !== undefined) business.company.address.city = company.address.city;
    if (company.address.district !== undefined) business.company.address.district = company.address.district;
    if (company.address.state !== undefined) business.company.address.state = company.address.state;
    if (company.address.stateCode !== undefined) business.company.address.stateCode = company.address.stateCode;
    if (company.address.pinCode !== undefined) business.company.address.pinCode = company.address.pinCode;
    if (company.address.country !== undefined) business.company.address.country = company.address.country;
  }

  if (company.tax) {
    changedSections.push('tax');
    if (company.tax.gstin !== undefined) business.company.tax.gstin = company.tax.gstin;
    if (company.tax.pan !== undefined) business.company.tax.pan = company.tax.pan;
    if (company.tax.defaultTaxMode !== undefined) {
      business.company.tax.defaultTaxMode = company.tax.defaultTaxMode;
    }
    if (company.tax.registrationCategory !== undefined) {
      business.company.tax.registrationCategory = company.tax.registrationCategory;
    }
    if (company.tax.registrationStateCode !== undefined) {
      business.company.tax.registrationStateCode = company.tax.registrationStateCode;
    }
    if (company.tax.permittedTaxModes !== undefined) {
      business.company.tax.permittedTaxModes = company.tax.permittedTaxModes;
    }
    if (company.tax.permittedGstRates !== undefined) {
      business.company.tax.permittedGstRates = company.tax.permittedGstRates;
    }
  }

  if (company.banking) {
    // Never log full bank account number in activity metadata.
    changedSections.push('banking');
    if (company.banking.bankName !== undefined) business.company.banking.bankName = company.banking.bankName;
    if (company.banking.accountHolderName !== undefined) {
      business.company.banking.accountHolderName = company.banking.accountHolderName;
    }
    if (company.banking.accountNumber !== undefined) {
      business.company.banking.accountNumber = company.banking.accountNumber;
    }
    if (company.banking.ifsc !== undefined) business.company.banking.ifsc = company.banking.ifsc;
    if (company.banking.upiId !== undefined) business.company.banking.upiId = company.banking.upiId;
  }

  if (company.documentDefaults) {
    changedSections.push('documentDefaults');
    if (company.documentDefaults.invoiceTerms !== undefined) {
      business.documentDefaults.invoiceTerms = company.documentDefaults.invoiceTerms;
    }
    if (company.documentDefaults.invoiceNotes !== undefined) {
      business.documentDefaults.invoiceNotes = company.documentDefaults.invoiceNotes;
    }
    if (company.documentDefaults.quotationTerms !== undefined) {
      business.documentDefaults.quotationTerms = company.documentDefaults.quotationTerms;
    }
    if (company.documentDefaults.quotationNotes !== undefined) {
      business.documentDefaults.quotationNotes = company.documentDefaults.quotationNotes;
    }
    if (company.documentDefaults.challanTerms !== undefined) {
      business.documentDefaults.challanTerms = company.documentDefaults.challanTerms;
    }
    if (company.documentDefaults.challanNotes !== undefined) {
      business.documentDefaults.challanNotes = company.documentDefaults.challanNotes;
    }
  }

  business.revision = (business.revision || 0) + 1;
  await business.save();

  const owner = await User.findById(business.ownerUserId).select(
    'name email status mustChangePassword'
  );

  const audit = await recordActivity({
    actorUserId,
    affectedBusinessId: businessId,
    action: 'company_profile_updated',
    targetId: businessId,
    metadata: {
      changedSections: Array.from(new Set(changedSections)),
      revision: business.revision,
    },
  });

  return {
    business: serializeAdminBusiness(business, owner),
    auditRecorded: audit.recorded,
  };
}

export async function updateOwnerIdentity(
  actorUserId: string,
  businessId: string,
  input: { name?: string; email?: string; expectedRevision?: number }
) {
  const business = await Business.findById(businessId);
  if (!business) {
    throw new HttpError(404, 'Business not found.', 'NOT_FOUND');
  }
  checkExpectedRevision(business, input.expectedRevision);

  const owner = await User.findById(business.ownerUserId);
  if (!owner || owner.role !== 'business_owner') {
    throw new HttpError(404, 'Business owner account not found.', 'NOT_FOUND');
  }

  const changedFields: string[] = [];
  let emailChanged = false;

  if (input.name !== undefined && input.name !== owner.name) {
    owner.name = input.name;
    changedFields.push('name');
  }

  if (input.email !== undefined && input.email !== owner.email) {
    const duplicate = await User.findOne({ email: input.email, _id: { $ne: owner._id } }).select(
      '_id'
    );
    if (duplicate) {
      throw new HttpError(409, 'Another account already uses this email address.', 'EMAIL_EXISTS');
    }
    owner.email = input.email;
    owner.authVersion = (typeof owner.authVersion === 'number' ? owner.authVersion : 0) + 1;
    changedFields.push('email');
    emailChanged = true;
  }

  if (changedFields.length > 0) {
    try {
      await owner.save();
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new HttpError(
          409,
          'Another account already uses this email address.',
          'EMAIL_EXISTS'
        );
      }
      throw err;
    }
    business.revision = (business.revision || 0) + 1;
    await business.save();
  }

  let auditRecorded = true;
  if (changedFields.length > 0) {
    const audit = await recordActivity({
      actorUserId,
      affectedBusinessId: businessId,
      action: 'owner_identity_updated',
      targetId: owner._id.toString(),
      metadata: {
        changedFields,
        sessionsInvalidated: emailChanged,
        revision: business.revision,
      },
    });
    auditRecorded = audit.recorded;
  }

  return {
    business: serializeAdminBusiness(business, owner),
    auditRecorded,
  };
}

export async function updateBusinessStatus(
  actorUserId: string,
  businessId: string,
  input: { status: 'active' | 'suspended'; reason?: string; expectedRevision?: number }
) {
  const existing = await Business.findById(businessId).select('ownerUserId status revision');
  if (!existing) {
    throw new HttpError(404, 'Business not found.', 'NOT_FOUND');
  }
  checkExpectedRevision(existing, input.expectedRevision);

  const owner = await User.findById(existing.ownerUserId);
  if (!owner || owner.role !== 'business_owner') {
    throw new HttpError(
      409,
      'Cannot update status: associated business owner account is missing or invalid.',
      'INVALID_OWNER_STATE'
    );
  }

  const previousStatus = existing.status;

  if (input.status === 'suspended') {
    // Fail-closed ordering with atomic revision CAS when expectedRevision is supplied:
    // suspend business first so access is blocked immediately even if owner update fails.
    const filter: Record<string, unknown> = { _id: businessId };
    if (input.expectedRevision !== undefined) {
      filter.revision = input.expectedRevision;
    }
    const business = await Business.findOneAndUpdate(
      filter,
      { $set: { status: 'suspended' }, $inc: { revision: 1 } },
      { new: true }
    );
    if (!business) {
      throw new HttpError(
        409,
        'This business record was modified by another request. Reload and try again.',
        'REVISION_CONFLICT'
      );
    }

    owner.status = 'suspended';
    owner.authVersion = (typeof owner.authVersion === 'number' ? owner.authVersion : 0) + 1;
    await owner.save();

    const audit = await recordActivity({
      actorUserId,
      affectedBusinessId: businessId,
      action: 'business_suspended',
      targetId: businessId,
      metadata: {
        previousStatus,
        newStatus: 'suspended',
        reason: input.reason || '',
        revision: business.revision,
      },
    });

    return {
      business: serializeAdminBusiness(business, owner),
      auditRecorded: audit.recorded,
    };
  }

  // Reactivation: revoke any lingering old sessions BEFORE activating owner/business.
  // Business becomes active last (atomic revision CAS when expectedRevision supplied),
  // so any partial failure stays strictly fail-closed.
  owner.authVersion = (typeof owner.authVersion === 'number' ? owner.authVersion : 0) + 1;
  owner.status = 'active';
  await owner.save();

  const filter: Record<string, unknown> = { _id: businessId };
  if (input.expectedRevision !== undefined) {
    filter.revision = input.expectedRevision;
  }
  const business = await Business.findOneAndUpdate(
    filter,
    { $set: { status: 'active' }, $inc: { revision: 1 } },
    { new: true }
  );
  if (!business) {
    // Roll owner back to suspended if CAS failed and business is still non-active.
    const latest = await Business.findById(businessId).select('status');
    if (!latest || latest.status !== 'active') {
      owner.status = 'suspended';
      await owner.save().catch(() => undefined);
    }
    throw new HttpError(
      409,
      'This business record was modified by another request. Reload and try again.',
      'REVISION_CONFLICT'
    );
  }

  const audit = await recordActivity({
    actorUserId,
    affectedBusinessId: businessId,
    action: 'business_reactivated',
    targetId: businessId,
    metadata: {
      previousStatus,
      newStatus: 'active',
      reason: input.reason || '',
      revision: business.revision,
    },
  });

  return {
    business: serializeAdminBusiness(business, owner),
    auditRecorded: audit.recorded,
  };
}

export async function updateProfileVisibility(
  actorUserId: string,
  businessId: string,
  input: { showCompanyProfile: boolean; expectedRevision?: number }
) {
  const business = await Business.findById(businessId);
  if (!business) {
    throw new HttpError(404, 'Business not found.', 'NOT_FOUND');
  }
  checkExpectedRevision(business, input.expectedRevision);

  const previous = Boolean(business.visibility?.showCompanyProfile);
  business.visibility = { showCompanyProfile: input.showCompanyProfile };
  business.revision = (business.revision || 0) + 1;
  await business.save();

  const owner = await User.findById(business.ownerUserId).select(
    'name email status mustChangePassword'
  );

  const audit = await recordActivity({
    actorUserId,
    affectedBusinessId: businessId,
    action: 'visibility_updated',
    targetId: businessId,
    metadata: {
      previousValue: previous,
      newValue: input.showCompanyProfile,
      revision: business.revision,
    },
  });

  return {
    business: serializeAdminBusiness(business, owner),
    auditRecorded: audit.recorded,
  };
}

export async function resetBusinessOwnerPassword(
  actorUserId: string,
  businessId: string,
  input: { temporaryPassword: string; expectedRevision?: number }
) {
  const business = await Business.findById(businessId);
  if (!business) {
    throw new HttpError(404, 'Business not found.', 'NOT_FOUND');
  }
  checkExpectedRevision(business, input.expectedRevision);

  const owner = await User.findById(business.ownerUserId);
  if (!owner || owner.role !== 'business_owner') {
    throw new HttpError(404, 'Business owner account not found.', 'NOT_FOUND');
  }

  owner.passwordHash = await bcrypt.hash(input.temporaryPassword, 10);
  owner.mustChangePassword = true;
  owner.authVersion = (typeof owner.authVersion === 'number' ? owner.authVersion : 0) + 1;
  await owner.save();

  business.revision = (business.revision || 0) + 1;
  await business.save();

  const audit = await recordActivity({
    actorUserId,
    affectedBusinessId: businessId,
    action: 'owner_password_reset',
    targetId: owner._id.toString(),
    metadata: {
      mustChangePassword: true,
      sessionsInvalidated: true,
      revision: business.revision,
    },
  });

  return {
    message: 'Owner password reset successfully. All previous sessions have been invalidated.',
    mustChangePassword: true,
    revision: business.revision,
    auditRecorded: audit.recorded,
  };
}

export async function getOwnerBusinessContext(businessId: string, userId: string) {
  const [business, user] = await Promise.all([
    Business.findById(businessId)
      .select(
        'ownerUserId status company.name company.tax.defaultTaxMode visibility.showCompanyProfile assignedTemplates'
      )
      .lean(),
    User.findById(userId).select('name email role status mustChangePassword').lean(),
  ]);

  if (!business || !user || business.ownerUserId.toString() !== userId) {
    throw new HttpError(403, 'Business context is unavailable.', 'BUSINESS_SETUP_REQUIRED');
  }
  if (business.status !== 'active') {
    throw new HttpError(403, 'This business account is not active.', 'BUSINESS_SUSPENDED');
  }

  // Strictly minimal context — never leaks hidden company profile fields.
  return {
    businessId: business._id.toString(),
    companyName: business.company?.name || '',
    status: business.status,
    showCompanyProfile: Boolean(business.visibility?.showCompanyProfile),
    defaultTaxMode: business.company?.tax?.defaultTaxMode || 'non_gst',
    capabilities: {
      invoiceTemplateAssigned: Boolean(business.assignedTemplates?.invoice),
      quotationTemplateAssigned: Boolean(business.assignedTemplates?.quotation),
      challanTemplateAssigned: Boolean(business.assignedTemplates?.challan),
      realIssuanceEnabled: false,
      quotationWorkflowEnabled: false,
      challanWorkflowEnabled: false,
    },
    account: {
      name: user.name || '',
      email: user.email,
      role: user.role,
      mustChangePassword: Boolean(user.mustChangePassword),
    },
  };
}

export async function getOwnerCompanyProfile(businessId: string, userId: string) {
  const business = await Business.findById(businessId).lean();
  if (!business || business.ownerUserId.toString() !== userId) {
    throw new HttpError(403, 'Business context is unavailable.', 'BUSINESS_SETUP_REQUIRED');
  }
  if (business.status !== 'active') {
    throw new HttpError(403, 'This business account is not active.', 'BUSINESS_SUSPENDED');
  }
  if (!business.visibility?.showCompanyProfile) {
    throw new HttpError(
      403,
      'Company profile visibility is disabled by your administrator.',
      'PROFILE_HIDDEN'
    );
  }
  return serializeOwnerProfile(business);
}

export async function resolveActiveBusinessIdForOwner(userId: string): Promise<{
  businessId: string | null;
  businessStatus: string | null;
}> {
  const business = await Business.findOne({
    ownerUserId: new mongoose.Types.ObjectId(userId),
  })
    .select('_id status')
    .lean();

  if (!business) {
    return { businessId: null, businessStatus: null };
  }
  return {
    businessId: business._id.toString(),
    businessStatus: business.status,
  };
}
