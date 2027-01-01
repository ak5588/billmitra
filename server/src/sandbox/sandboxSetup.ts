import mongoose from 'mongoose';
import { loadSandboxConfig } from './sandboxConfig';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { Asset } from '../models/Asset';
import { Template } from '../models/Template';
import { Customer } from '../models/Customer';
import { Item } from '../models/Item';
import { DocumentModel } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';
import {
  createDefaultChallanConfig,
  createDefaultInvoiceConfig,
  createDefaultQuotationConfig,
} from '../domain/rendering/templates/defaults/defaultConfigs';
import { createTemplateDraft, publishTemplateVersion } from '../services/templateService';
import { assignTemplateToBusiness } from '../services/templateAssignmentService';
import { configureDocumentSequence } from '../services/documentSequenceService';

const SANDBOX_ADMIN_EMAIL = 'sandbox-admin@billmitra.local';
const SANDBOX_GST_OWNER_EMAIL = 'sandbox-gst@billmitra.local';
const SANDBOX_NONGST_OWNER_EMAIL = 'sandbox-nongst@billmitra.local';

/**
 * Idempotent isolated sandbox initializer (`npm run sandbox:setup`).
 * Strictly validates sandbox isolation before connecting. NEVER copies real data,
 * NEVER drops databases, and NEVER prints plaintext passwords or secrets.
 */
async function runSandboxSetup() {
  const cfg = loadSandboxConfig();

  const adminPass = (process.env.SANDBOX_ADMIN_PASSWORD || '').trim();
  const ownerPass = (process.env.SANDBOX_OWNER_PASSWORD || '').trim();

  if (adminPass.length < 15 || ownerPass.length < 15) {
    console.error(
      [
        '[sandbox:setup] Refusing to seed default/hardcoded passwords.',
        'Set strong local passwords (15+ characters) in your shell before running setup:',
        '  $env:SANDBOX_ADMIN_PASSWORD = "<your-15+-char-admin-password>"',
        '  $env:SANDBOX_OWNER_PASSWORD = "<your-15+-char-owner-password>"',
        '  npm run sandbox:setup',
      ].join('\n')
    );
    process.exit(1);
  }

  await mongoose.connect(cfg.appConfig.mongoUri);
  try {
    const actualDb = mongoose.connection.db?.databaseName || '';
    if (actualDb !== cfg.dbName || !/sandbox/i.test(actualDb) || actualDb === 'billmitra') {
      throw new Error(`Connected database safety check failed for "${actualDb}". Aborting.`);
    }

    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      Asset.createIndexes(),
      Template.createIndexes(),
      Customer.createIndexes(),
      Item.createIndexes(),
      DocumentModel.createIndexes(),
      DocumentSequence.createIndexes(),
    ]);

    // 1. Sandbox Super Admin (idempotent)
    let admin = await User.findOne({ email: SANDBOX_ADMIN_EMAIL }).lean();
    if (!admin) {
      const created = await createSuperAdminAccount({
        name: 'Sandbox Admin',
        email: SANDBOX_ADMIN_EMAIL,
        password: adminPass,
      });
      admin = await User.findById(created.id).lean();
    }
    const adminId = admin!._id.toString();

    // 2. Sandbox Published Templates for all 3 types (idempotent)
    const ensurePublishedTemplate = async (
      docType: 'invoice' | 'quotation' | 'challan',
      name: string,
      configFactory: () => ReturnType<typeof createDefaultInvoiceConfig>
    ): Promise<string> => {
      const existing = await Template.findOne({
        documentType: docType,
        status: 'published',
      })
        .sort({ versionNumber: -1 })
        .lean();
      if (existing) return existing._id.toString();
      const draftRes = await createTemplateDraft(adminId, {
        name,
        config: configFactory(),
      });
      const pubRes = await publishTemplateVersion(
        adminId,
        draftRes.template.id,
        draftRes.template.revision
      );
      return pubRes.template.id;
    };

    const invTplId = await ensurePublishedTemplate(
      'invoice',
      'Sandbox Standard Invoice',
      createDefaultInvoiceConfig
    );
    const qtTplId = await ensurePublishedTemplate(
      'quotation',
      'Sandbox Standard Quotation',
      createDefaultQuotationConfig
    );
    const dcTplId = await ensurePublishedTemplate(
      'challan',
      'Sandbox Standard Delivery Challan',
      createDefaultChallanConfig
    );

    // 3. Synthetic GST & Non-GST businesses (idempotent)
    const ensureBiz = async (opts: {
      key: string;
      ownerEmail: string;
      ownerName: string;
      companyName: string;
      gstMode: 'gst' | 'non_gst';
    }) => {
      const existingOwner = await User.findOne({ email: opts.ownerEmail }).lean();
      let bizId: string;
      if (!existingOwner) {
        const prov = await provisionBusiness(
          adminId,
          {
            company: {
              name: opts.companyName,
              tradeName: `${opts.companyName} (TEST)`,
              address: {
                line1: '100 Sandbox Test Park',
                city: 'Pune',
                state: 'Maharashtra',
                stateCode: '27',
                pinCode: '411001',
              },
              tax:
                opts.gstMode === 'gst'
                  ? {
                      gstin: '27AABCT0000T1Z5',
                      pan: 'AABCT0000T',
                      registrationCategory: 'regular_gst',
                      registrationStateCode: '27',
                      defaultTaxMode: 'gst',
                      permittedTaxModes: ['gst', 'non_gst'],
                      permittedGstRates: ['0', '5', '12', '18', '28'],
                    }
                  : {
                      registrationCategory: 'unregistered',
                      defaultTaxMode: 'non_gst',
                      permittedTaxModes: ['non_gst'],
                      permittedGstRates: [],
                    },
            },
            owner: {
              name: opts.ownerName,
              email: opts.ownerEmail,
              temporaryPassword: ownerPass,
            },
            showCompanyProfile: true,
          },
          opts.key
        );
        // Mark sandbox owner ready for immediate browser QA without forcing first-login reset.
        await User.updateOne(
          { email: opts.ownerEmail },
          { $set: { mustChangePassword: false } }
        );
        bizId = prov.business.id;
      } else {
        const biz = await Business.findOne({ ownerUserId: existingOwner._id }).lean();
        if (!biz) {
          throw new Error(`Sandbox owner "${opts.ownerEmail}" exists without a linked business.`);
        }
        bizId = biz._id.toString();
      }

      // Assign templates if missing
      const bizDoc = await Business.findById(bizId).lean();
      let rev = bizDoc!.revision;
      for (const [docType, tplId] of [
        ['invoice', invTplId],
        ['quotation', qtTplId],
        ['challan', dcTplId],
      ] as const) {
        if (!bizDoc?.assignedTemplates?.[docType]) {
          const assigned = await assignTemplateToBusiness(adminId, bizId, docType, {
            templateId: tplId,
            expectedRevision: rev,
          });
          rev = assigned.revision;
        }
      }

      // Configure isolated TEST prefixes (TINV / TQT / TDC) if sequence does not exist yet
      for (const [docType, prefix] of [
        ['invoice', cfg.sequencePrefixes.invoice],
        ['quotation', cfg.sequencePrefixes.quotation],
        ['challan', cfg.sequencePrefixes.challan],
      ] as const) {
        const existingSeq = await DocumentSequence.findOne({
          businessId: bizDoc!._id,
          documentType: docType,
          series: 'default',
        }).lean();
        if (!existingSeq) {
          await configureDocumentSequence(adminId, bizId, {
            documentType: docType,
            prefix,
            startingNumber: 1,
          });
        }
      }

      // Seed synthetic customer & catalog item if empty
      const bObjId = bizDoc!._id;
      if ((await Customer.countDocuments({ businessId: bObjId })) === 0) {
        await Customer.create({
          businessId: bObjId,
          name: 'Synthetic Test Buyer Pvt Ltd',
          normalizedName: 'synthetic test buyer pvt ltd',
          contactPerson: 'Test Contact',
          normalizedContactPerson: 'test contact',
          phone: '+91 90000 00000',
          normalizedPhone: '919000000000',
          email: 'buyer@sandbox.invalid',
          gstin: opts.gstMode === 'gst' ? '27AACCT9999T1Z5' : '',
          billingAddress: {
            line1: '10 Demo Road',
            city: 'Pune',
            state: 'Maharashtra',
            stateCode: '27',
            pinCode: '411002',
          },
          active: true,
        });
      }
      if ((await Item.countDocuments({ businessId: bObjId })) === 0) {
        await Item.create([
          {
            businessId: bObjId,
            type: 'product',
            name: 'Sandbox Test Assembly Unit',
            normalizedName: 'sandbox test assembly unit',
            code: 'TEST-001',
            normalizedCode: 'test-001',
            unit: 'PCS',
            hsnSacCode: '8481',
            defaultRate: mongoose.Types.Decimal128.fromString('1500.00'),
            taxClassification: opts.gstMode === 'gst' ? 'taxable' : 'non_gst',
            defaultGstRate: opts.gstMode === 'gst' ? mongoose.Types.Decimal128.fromString('18') : null,
            priceIncludesGst: false,
            active: true,
          },
          {
            businessId: bObjId,
            type: 'service',
            name: 'Sandbox Commissioning Service',
            normalizedName: 'sandbox commissioning service',
            code: 'TEST-SVC',
            normalizedCode: 'test-svc',
            unit: 'JOB',
            hsnSacCode: '9987',
            defaultRate: mongoose.Types.Decimal128.fromString('2500.00'),
            taxClassification: opts.gstMode === 'gst' ? 'taxable' : 'non_gst',
            defaultGstRate: opts.gstMode === 'gst' ? mongoose.Types.Decimal128.fromString('18') : null,
            priceIncludesGst: false,
            active: true,
          },
        ]);
      }
    };

    await ensureBiz({
      key: 'sandbox-biz-gst-v1',
      ownerEmail: SANDBOX_GST_OWNER_EMAIL,
      ownerName: 'Sandbox GST Owner',
      companyName: 'Sandbox GST Demo Traders',
      gstMode: 'gst',
    });

    await ensureBiz({
      key: 'sandbox-biz-nongst-v1',
      ownerEmail: SANDBOX_NONGST_OWNER_EMAIL,
      ownerName: 'Sandbox Non-GST Owner',
      companyName: 'Sandbox Non-GST Services',
      gstMode: 'non_gst',
    });

    console.log('[sandbox:setup] Sandbox ready.');
    console.log(`  Database : ${actualDb} (isolated from billmitra)`);
    console.log(`  Prefixes : ${cfg.sequencePrefixes.invoice} / ${cfg.sequencePrefixes.quotation} / ${cfg.sequencePrefixes.challan}`);
    console.log(`  Admin    : ${SANDBOX_ADMIN_EMAIL}`);
    console.log(`  GST Owner: ${SANDBOX_GST_OWNER_EMAIL}`);
    console.log(`  Non-GST  : ${SANDBOX_NONGST_OWNER_EMAIL}`);
    console.log('  (Passwords were read from your shell env and were not printed.)');
  } finally {
    await mongoose.disconnect();
  }
}

runSandboxSetup().catch((err) => {
  console.error('[sandbox:setup] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
