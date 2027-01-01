import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app';
import { loadConfig, AppConfig } from '../config/env';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { Template } from '../models/Template';
import { Customer } from '../models/Customer';
import { Item } from '../models/Item';
import { DocumentModel } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { ActivityLog } from '../models/ActivityLog';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';
import {
  resolveAssignedTemplateVersion,
  resolveCapturedTemplateVersion,
} from '../services/templateAssignmentService';
import { renderDocumentPdf, renderSyntheticPreviewPdf } from '../services/documentRenderingService';
import {
  MAX_PDF_PAGES,
  countPdfPages,
  getPdfRendererStats,
  renderDocDefinitionToPdfBuffer,
} from '../domain/rendering/engine/pdfRendererAdapter';
import { formatIndianRupeesFromPaise, formatPaisePlain } from '../domain/rendering/shared/currencyFormatter';
import { amountInWordsINR } from '../domain/rendering/shared/amountInWords';
import {
  MAX_TEMPLATE_CONFIG_BYTES as SCHEMA_MAX_BYTES,
  validateDeclarativeTemplateConfig,
} from '../domain/rendering/schema/templateConfigSchema';
import {
  createDefaultChallanConfig,
  createDefaultIndustrialInvoiceConfig,
  createDefaultInvoiceConfig,
  createDefaultQuotationConfig,
} from '../domain/rendering/templates/defaults/defaultConfigs';
import {
  SYNTHETIC_FIXTURE_KEYS,
  buildSyntheticRenderFixture,
} from '../domain/rendering/fixtures/syntheticDocumentFixtures';
import { buildRenderDocumentDtoFromSnapshot } from '../domain/rendering/dto/renderDocumentDto';
import { buildDeclarativePdfDefinition } from '../domain/rendering/templates/declarative/declarativeRenderer';
import type { DocumentDTO } from '../types/document';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase6_test_strong_jwt_secret_at_least_32_characters';

function buildSafeTestMongoUri(): string {
  return `mongodb://127.0.0.1:27017/billmitra_phase6_test_${process.pid}_${Date.now()}`;
}

function makeTestConfig(): AppConfig {
  return loadConfig({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_SECRET,
    CLIENT_URL: TEST_ORIGIN,
    SESSION_TTL_HOURS: '8',
    AUTH_RATE_LIMIT_WINDOW_MS: '60000',
    AUTH_RATE_LIMIT_MAX_IP: '500',
    AUTH_RATE_LIMIT_MAX_ACCOUNT: '500',
  });
}

function extractCookie(setCookie: string | string[] | undefined, name: string): string {
  const arr = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const match = arr.find((c) => c.startsWith(`${name}=`));
  assert.ok(match, `Expected cookie ${name}`);
  return match.split(';')[0];
}

async function loginCookie(app: any, email: string, password: string, cookieName: string) {
  const res = await request(app)
    .post('/api/v2/auth/login')
    .set('Origin', TEST_ORIGIN)
    .set(CSRF)
    .send({ email, password });
  assert.equal(res.status, 200);
  return extractCookie(res.headers['set-cookie'], cookieName);
}

async function activateOwnerCookie(
  app: any,
  email: string,
  tempPass: string,
  newPass: string,
  cookieName: string
) {
  const c = await loginCookie(app, email, tempPass, cookieName);
  const ch = await request(app)
    .put('/api/v2/auth/password')
    .set('Origin', TEST_ORIGIN)
    .set(CSRF)
    .set('Cookie', c)
    .send({ currentPassword: tempPass, newPassword: newPass });
  assert.equal(ch.status, 200);
  return loginCookie(app, email, newPass, cookieName);
}

function listFilesInUploads(): string[] {
  const uploadsDir = path.resolve(__dirname, '../../uploads');
  if (!fs.existsSync(uploadsDir)) return [];
  return fs.readdirSync(uploadsDir).sort();
}

describe('BillMitra V2 Phase 6 — Formatters, Schema Validation & Security Guards (Pure Unit)', () => {
  it('formats integer paise in Indian grouping without floating-point drift', () => {
    assert.equal(formatIndianRupeesFromPaise(0), '₹0.00');
    assert.equal(formatIndianRupeesFromPaise(5), '₹0.05');
    assert.equal(formatIndianRupeesFromPaise(99900), '₹999.00');
    assert.equal(formatIndianRupeesFromPaise(1234567), '₹12,345.67');
    assert.equal(formatIndianRupeesFromPaise(123456789), '₹12,34,567.89');
    assert.equal(formatIndianRupeesFromPaise(10000000000), '₹10,00,00,000.00');
    assert.equal(formatIndianRupeesFromPaise(-123456), '-₹1,234.56');
    assert.equal(formatPaisePlain(1234567), '12,345.67');
    assert.throws(() => formatIndianRupeesFromPaise(1.5));
  });

  it('converts integer paise to Indian currency words accurately', () => {
    assert.equal(amountInWordsINR(0), 'Rupees Zero Only');
    assert.equal(amountInWordsINR(50), 'Fifty Paise Only');
    assert.equal(amountInWordsINR(10000), 'Rupees One Hundred Only');
    assert.equal(
      amountInWordsINR(1234567),
      'Rupees Twelve Thousand Three Hundred Forty Five and Sixty Seven Paise Only'
    );
    assert.equal(amountInWordsINR(1000000000), 'Rupees One Crore Only');
    assert.throws(() => amountInWordsINR(-1));
    assert.throws(() => amountInWordsINR(1.2));
  });

  it('validates all four default template configs cleanly', () => {
    for (const cfg of [
      createDefaultInvoiceConfig(),
      createDefaultIndustrialInvoiceConfig(),
      createDefaultQuotationConfig(),
      createDefaultChallanConfig(),
    ]) {
      const res = validateDeclarativeTemplateConfig(cfg);
      assert.equal(res.valid, true, `Expected default ${cfg.templateKey} to validate: ${JSON.stringify(res.issues)}`);
      assert.ok(res.config);
    }
  });

  it('rejects unsafe JSON payloads, prototype pollution, external URLs, scripts, unknown fields, and oversized configs', () => {
    const base = createDefaultInvoiceConfig();

    assert.equal(validateDeclarativeTemplateConfig(null).valid, false);
    assert.equal(validateDeclarativeTemplateConfig([]).valid, false);

    // Unsupported schemaVersion
    assert.equal(validateDeclarativeTemplateConfig({ ...base, schemaVersion: 2 }).valid, false);

    // Unknown top-level and nested keys
    assert.equal(validateDeclarativeTemplateConfig({ ...base, extraHack: true } as any).valid, false);
    assert.equal(
      validateDeclarativeTemplateConfig({ ...base, theme: { ...base.theme, customCss: 'body{}' } } as any).valid,
      false
    );

    // Remote URLs / file:// / scripts / eval / require / process.
    for (const evil of [
      'https://evil.example/logo.png',
      'http://169.254.169.254/latest/meta-data/',
      'file:///etc/passwd',
      'javascript:alert(1)',
      '<script>alert(1)</script>',
      'eval(2+2)',
      'new Function("return 1")',
      'require("fs")',
      'import("fs")',
      'process.env.JWT_SECRET',
    ]) {
      const r = validateDeclarativeTemplateConfig({ ...base, footerText: evil });
      assert.equal(r.valid, false, `Expected payload containing "${evil}" to be rejected`);
    }

    // Prototype pollution key from JSON.parse
    const protoPayload = JSON.parse(
      JSON.stringify({ ...base }).replace('{', '{"__proto__":{"polluted":true},')
    );
    assert.equal(validateDeclarativeTemplateConfig(protoPayload).valid, false);

    // Oversized config (> 64 KiB)
    const huge = { ...base, footerText: 'x'.repeat(SCHEMA_MAX_BYTES + 100) };
    assert.equal(validateDeclarativeTemplateConfig(huge).valid, false);

    // Excessive nesting depth
    let deep: any = { a: 1 };
    for (let i = 0; i < 8; i++) deep = { nested: deep };
    assert.equal(validateDeclarativeTemplateConfig({ ...base, page: deep }).valid, false);

    // Invalid page size & orientation
    assert.equal(
      validateDeclarativeTemplateConfig({ ...base, page: { ...base.page, size: 'Letter' } } as any).valid,
      false
    );
    assert.equal(
      validateDeclarativeTemplateConfig({ ...base, page: { ...base.page, orientation: 'landscape' } } as any).valid,
      false
    );

    // Invalid font
    assert.equal(
      validateDeclarativeTemplateConfig({ ...base, theme: { ...base.theme, fontFamily: 'ComicSans' } } as any).valid,
      false
    );

    // Hidden required section & missing required section
    const hiddenTotal = base.sections.map((s) =>
      s.type === 'grandTotal' ? { ...s, visible: false } : s
    );
    assert.equal(validateDeclarativeTemplateConfig({ ...base, sections: hiddenTotal }).valid, false);

    const missingTax = base.sections.filter((s) => s.type !== 'taxSummary');
    assert.equal(validateDeclarativeTemplateConfig({ ...base, sections: missingTax }).valid, false);

    // Missing required column
    const missingItem = base.columns.filter((c) => c.key !== 'item');
    assert.equal(validateDeclarativeTemplateConfig({ ...base, columns: missingItem }).valid, false);

    // Invalid condition key
    const badCond = base.sections.map((s) =>
      s.type === 'bankDetails' ? { ...s, condition: 'evalAlways' as any } : s
    );
    assert.equal(validateDeclarativeTemplateConfig({ ...base, sections: badCond }).valid, false);
  });

  it('builds RenderDocumentDTO preserving authoritative snapshot totals without recalculation', () => {
    const fakeDoc: DocumentDTO = {
      id: 'doc-1',
      businessId: 'biz-1',
      createdByUserId: 'user-1',
      type: 'invoice',
      status: 'issued',
      revision: 3,
      schemaVersion: 1,
      calculationVersion: 'INR_LINE_V1',
      financialYear: '2026-27',
      documentNumber: 'INV/26-27/0001',
      documentDate: '2026-10-15',
      customerId: 'cust-1',
      issuerSnapshot: {
        companyName: 'Original Issuer Co',
        tradeName: '',
        businessType: 'Private Limited',
        contactPerson: 'Owner Name',
        gstin: '27AAPCA1234F1Z5',
        pan: 'AAPCA1234F',
        registrationCategory: 'regular_gst',
        registrationStateCode: '27',
        mobile: '9999999999',
        whatsapp: '9999999999',
        email: 'billing@orig.test',
        website: '',
        address: {
          line1: 'Plot 1',
          line2: '',
          city: 'Pune',
          district: '',
          state: 'Maharashtra',
          stateCode: '27',
          pinCode: '411001',
          country: 'India',
        },
        banking: {
          bankName: 'Test Bank',
          accountHolderName: 'Original Issuer Co',
          accountNumber: '1234567890',
          ifsc: 'SBIN0001234',
          upiId: 'orig@upi',
        },
      },
      customerSnapshot: {
        name: 'Original Buyer',
        contactPerson: 'Asha',
        phone: '8888888888',
        whatsapp: '8888888888',
        email: 'buyer@orig.test',
        gstin: '27AABCB1234F1Z5',
        pan: 'AABCB1234F',
        billingAddress: {
          line1: 'Road 2',
          line2: '',
          city: 'Mumbai',
          state: 'Maharashtra',
          stateCode: '27',
          pinCode: '400001',
        },
        shippingAddress: {
          line1: '',
          line2: '',
          city: '',
          state: '',
          stateCode: '',
          pinCode: '',
        },
      },
      taxContext: {
        taxMode: 'gst',
        supplierStateCode: '27',
        placeOfSupplyCode: '27',
        supplyKind: 'intra_state_sgst',
      },
      lines: [
        {
          lineId: 'l1',
          catalogItemId: null,
          itemType: 'product',
          name: 'Historical Valve',
          description: 'Old description',
          hsnSacCode: '8481',
          unit: 'PCS',
          quantity: '1.0000',
          unitRate: '1000.00',
          priceIncludesGst: false,
          enteredPriceBasis: 'gst_exclusive',
          discountType: 'none',
          discountValue: null,
          grossAmountPaise: 100000,
          discountAmountPaise: 0,
          netEnteredPaise: 100000,
          taxableAmountPaise: 100000,
          nonTaxableAmountPaise: 0,
          taxClassification: 'taxable',
          gstRate: '18',
          cgstPaise: 9000,
          sgstPaise: 9000,
          utgstPaise: 0,
          igstPaise: 0,
          totalTaxPaise: 18000,
          lineTotalPaise: 118000,
        },
      ],
      totals: {
        grossAmountPaise: 100000,
        discountAmountPaise: 0,
        taxableAmountPaise: 100000,
        nonTaxableAmountPaise: 0,
        cgstPaise: 9000,
        sgstPaise: 9000,
        utgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 18000,
        roundingAdjustmentPaise: 0,
        grandTotalPaise: 118000,
        hasMixedPriceBasis: false,
      },
      brandingAssetIds: {
        logoAssetId: null,
        signatureAssetId: null,
        stampAssetId: null,
        paymentQrAssetId: null,
      },
      typeDetails: {},
      notes: 'Historical note',
      terms: 'Historical terms',
      templateVersionId: 'tpl-v1',
      issuanceState: null,
      issuedAt: '2026-10-15T06:00:00.000Z',
      createdAt: '2026-10-15T05:55:00.000Z',
      updatedAt: '2026-10-15T06:00:00.000Z',
    };

    const dto = buildRenderDocumentDtoFromSnapshot({
      document: fakeDoc,
      branding: {},
      templateIdentity: {
        templateKey: 'invoice-standard',
        versionNumber: 1,
        rendererKey: 'declarative-layout',
        rendererVersion: 1,
      },
    });
    assert.equal(dto.isSyntheticPreview, false);
    assert.equal(dto.documentTitle, 'TAX INVOICE');
    assert.equal(dto.documentClassification, 'gst_tax_invoice');
    assert.equal(dto.totals.grandTotalPaise, 118000);
    assert.equal(dto.totals.grandTotalFormatted, '₹1,180.00');
    assert.equal(dto.totals.amountInWords, 'Rupees One Thousand One Hundred Eighty Only');
  });
});

describe('BillMitra V2 Phase 6 — PDF Rendering Engine & Resource Guards', () => {
  it('renders all 9 synthetic fixtures cleanly without writing any files to server/uploads/', async () => {
    const uploadsBefore = listFilesInUploads();

    for (const fixtureKey of SYNTHETIC_FIXTURE_KEYS) {
      const cfg =
        fixtureKey === 'quotation'
          ? createDefaultQuotationConfig()
          : fixtureKey === 'challan'
            ? createDefaultChallanConfig()
            : createDefaultInvoiceConfig();
      const out = await renderSyntheticPreviewPdf({ config: cfg, fixtureKey });
      assert.ok(out.buffer.subarray(0, 5).toString('ascii') === '%PDF-', `Expected %PDF- header for ${fixtureKey}`);
      assert.ok(out.byteLength > 5_000, `Expected non-trivial PDF for ${fixtureKey}`);
      assert.ok(out.pageCount >= 1, `Expected >= 1 page for ${fixtureKey}`);
      if (fixtureKey === 'multi_page') {
        assert.ok(out.pageCount > 1, `Expected multi_page fixture to span >1 page, got ${out.pageCount}`);
      }
    }

    // Also render industrial-invoice code renderer!
    const ind = await renderSyntheticPreviewPdf({
      config: createDefaultIndustrialInvoiceConfig(),
      fixtureKey: 'gst_exclusive',
    });
    assert.equal(ind.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(ind.byteLength > 5_000);

    // Zero persistence guarantee!
    assert.deepEqual(listFilesInUploads(), uploadsBefore);

    const stats = getPdfRendererStats();
    assert.equal(stats.engine, 'pdfmake');
    assert.equal(stats.activeRenders, 0);
    assert.equal(stats.queuedRenders, 0);
  });

  it('rejects PDFs exceeding MAX_PDF_PAGES', async () => {
    const content = Array.from({ length: MAX_PDF_PAGES + 3 }, (_, i) => ({
      text: `Page ${i + 1}`,
      ...(i > 0 ? { pageBreak: 'before' } : {}),
    }));
    await assert.rejects(
      () => renderDocDefinitionToPdfBuffer({ pageSize: 'A4', content }),
      (err: any) => err?.code === 'PDF_PAGE_LIMIT_EXCEEDED' && err?.status === 413
    );
  });

  it('includes GST tax columns and summary on GST quotation previews instead of Subtotal (Non-GST)', () => {
    const qDto = buildSyntheticRenderFixture('quotation', {
      templateKey: 'quotation-standard',
      versionNumber: 1,
      rendererKey: 'declarative-layout',
      rendererVersion: 1,
    });
    const ddText = JSON.stringify(buildDeclarativePdfDefinition(qDto, createDefaultQuotationConfig()));
    assert.ok(ddText.includes('Taxable Value'), 'Expected Taxable Value in GST quotation');
    assert.ok(ddText.includes('Total GST'), 'Expected Total GST in GST quotation');
    assert.ok(!ddText.includes('Subtotal (Non-GST)'), 'Did not expect Subtotal (Non-GST) in GST quotation');
  });

  it('handles 200-line invoice PDF within limits and counts pages accurately', async () => {
    const baseDto = buildSyntheticRenderFixture('gst_exclusive', {
      templateKey: 'invoice-standard',
      versionNumber: 1,
      rendererKey: 'declarative-layout',
      rendererVersion: 1,
    });
    const dto200 = {
      ...baseDto,
      lines: Array.from({ length: 200 }, (_, i) => ({
        ...baseDto.lines[0],
        index: i + 1,
        name: `Bulk Item Row #${i + 1}`,
      })),
    };
    const out = await renderDocumentPdf({ dto: dto200, config: createDefaultInvoiceConfig() });
    assert.equal(out.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(out.pageCount >= 4 && out.pageCount <= MAX_PDF_PAGES);
    assert.equal(countPdfPages(out.buffer), out.pageCount);
  });
});

describe('BillMitra V2 Phase 6 — Template API, Lifecycle, Assignment, RBAC & Real-Issuance Gate', () => {
  const testMongoUri = buildSafeTestMongoUri();
  let config: AppConfig;
  let app: any;
  let adminCookie = '';
  let ownerCookie = '';
  let businessId = '';
  let businessRevision = 0;

  before(async () => {
    await mongoose.connect(testMongoUri);
    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      Template.createIndexes(),
      Customer.createIndexes(),
      Item.createIndexes(),
      DocumentModel.createIndexes(),
      DocumentSequence.createIndexes(),
      ActivityLog.createIndexes(),
    ]);
    config = makeTestConfig();
    app = createApp({ config });
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      if (/test/i.test(mongoose.connection.name) && mongoose.connection.name !== 'billmitra') {
        await mongoose.connection.dropDatabase();
      }
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Business.deleteMany({}),
      Template.deleteMany({}),
      Customer.deleteMany({}),
      Item.deleteMany({}),
      DocumentModel.deleteMany({}),
      DocumentSequence.deleteMany({}),
      ActivityLog.deleteMany({}),
    ]);

    const admin = await createSuperAdminAccount({
      name: 'P6 Admin',
      email: 'p6-admin@example.com',
      password: 'P6 Admin Strong Pass 01',
    });
    const biz = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Gamma Industries Pvt Ltd',
          tax: {
            gstin: '27AAPCG1234F1Z5',
            defaultTaxMode: 'gst',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['0', '5', '12', '18', '28'],
          },
          address: {
            line1: 'Plot 5, MIDC',
            city: 'Pune',
            state: 'Maharashtra',
            stateCode: '27',
            pinCode: '411018',
          },
        },
        owner: {
          name: 'Gamma Owner',
          email: 'p6-owner@example.com',
          temporaryPassword: 'P6 Owner Temp Pass 01',
        },
        showCompanyProfile: true,
      },
      'p6-biz-gamma-001'
    );
    businessId = biz.business.id;
    businessRevision = biz.business.revision;

    adminCookie = await loginCookie(app, 'p6-admin@example.com', 'P6 Admin Strong Pass 01', config.cookieName);
    ownerCookie = await activateOwnerCookie(
      app,
      'p6-owner@example.com',
      'P6 Owner Temp Pass 01',
      'P6 Owner Real Pass 001',
      config.cookieName
    );
  });

  it('enforces Super Admin RBAC, authentication, and CSRF across all template endpoints', async () => {
    // Unauthenticated
    const unauth = await request(app).get('/api/v2/admin/templates');
    assert.equal(unauth.status, 401);

    // Owner forbidden
    const ownerList = await request(app)
      .get('/api/v2/admin/templates')
      .set('Cookie', ownerCookie);
    assert.equal(ownerList.status, 403);

    const ownerAssign = await request(app)
      .put(`/api/v2/admin/businesses/${businessId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerCookie)
      .send({ templateId: null, expectedRevision: businessRevision });
    assert.equal(ownerAssign.status, 403);

    // Missing CSRF rejected on state-changing call
    const noCsrf = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', adminCookie)
      .send({ name: 'No CSRF', config: createDefaultInvoiceConfig() });
    assert.equal(noCsrf.status, 403);
  });

  it('exposes renderer registry & schema metadata and rejects mismatched documentType', async () => {
    const listRes = await request(app)
      .get('/api/v2/admin/template-renderers')
      .set('Cookie', adminCookie);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.renderers.length, 2);
    const keys = listRes.body.renderers.map((r: any) => r.rendererKey).sort();
    assert.deepEqual(keys, ['declarative-layout', 'industrial-invoice']);

    const schemaRes = await request(app)
      .get('/api/v2/admin/template-renderers/declarative-layout/versions/1/schema')
      .set('Cookie', adminCookie);
    assert.equal(schemaRes.status, 200);
    assert.equal(schemaRes.body.schema.schemaVersion, 1);
    assert.ok(schemaRes.body.schema.defaultConfig);

    // industrial-invoice only supports invoice, not quotation
    const wrongType = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({
        name: 'Bad Industrial Quote',
        config: { ...createDefaultIndustrialInvoiceConfig(), documentType: 'quotation' },
      });
    assert.equal(wrongType.status, 400);
    assert.equal(wrongType.body.code, 'UNSUPPORTED_DOCUMENT_TYPE');
  });

  it('supports full draft → preview → publish → immutable → duplicate v2 → retire lifecycle with concurrency safety', async () => {
    const cfg = createDefaultInvoiceConfig();

    // Validate endpoint accepts valid & rejects invalid
    const valOk = await request(app)
      .post('/api/v2/admin/templates/validate')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ config: cfg });
    assert.equal(valOk.status, 200);
    assert.equal(valOk.body.valid, true);
    assert.ok(valOk.body.configHash);

    const valBad = await request(app)
      .post('/api/v2/admin/templates/validate')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ config: { ...cfg, footerText: 'https://bad.example' } });
    assert.equal(valBad.status, 400);
    assert.equal(valBad.body.valid, false);

    // Create draft v1
    const createRes = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'Standard Invoice', config: cfg, sourceKind: 'declarative' });
    assert.equal(createRes.status, 201);
    const v1 = createRes.body.template;
    assert.equal(v1.versionNumber, 1);
    assert.equal(v1.status, 'draft');

    // Update draft & reject stale revision
    const editRes = await request(app)
      .patch(`/api/v2/admin/templates/${v1.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'Standard Invoice Rev1', expectedRevision: v1.revision });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.template.revision, 1);

    const staleEdit = await request(app)
      .patch(`/api/v2/admin/templates/${v1.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'Stale', expectedRevision: 0 });
    assert.equal(staleEdit.status, 409);
    assert.equal(staleEdit.body.code, 'REVISION_CONFLICT');

    // Preview unsaved & saved PDFs — verify headers, binary magic, and real-data block
    const unsavedPrev = await request(app)
      .post('/api/v2/admin/templates/preview')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .send({ config: cfg, fixtureKey: 'gst_exclusive' });
    assert.equal(unsavedPrev.status, 200);
    assert.equal(unsavedPrev.headers['content-type'], 'application/pdf');
    assert.equal(unsavedPrev.headers['cache-control'], 'private, no-store');
    assert.equal(unsavedPrev.headers['x-billmitra-synthetic-preview'], '1');
    assert.equal(unsavedPrev.body.subarray(0, 5).toString('ascii'), '%PDF-');

    const realDataBlocked = await request(app)
      .post(`/api/v2/admin/templates/${v1.id}/preview`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ businessId, fixtureKey: 'gst_exclusive' });
    assert.equal(realDataBlocked.status, 400);
    assert.equal(realDataBlocked.body.code, 'REAL_DATA_FORBIDDEN_IN_PREVIEW');

    // Publish v1 (runs synthetic GST + non-GST preflight)
    const pubRes = await request(app)
      .post(`/api/v2/admin/templates/${v1.id}/publish`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 1 });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.template.status, 'published');
    assert.ok(pubRes.body.template.publishedAt);

    // Published version is immutable
    const editPub = await request(app)
      .patch(`/api/v2/admin/templates/${v1.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'Mutate Published', expectedRevision: pubRes.body.template.revision });
    assert.equal(editPub.status, 409);
    assert.equal(editPub.body.code, 'TEMPLATE_IMMUTABLE');

    // Concurrent duplicate creates unique sequential versions (no collisions)
    const [dupA, dupB] = await Promise.all([
      request(app)
        .post(`/api/v2/admin/templates/${v1.id}/duplicate`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie),
      request(app)
        .post(`/api/v2/admin/templates/${v1.id}/duplicate`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie),
    ]);
    assert.equal(dupA.status, 201);
    assert.equal(dupB.status, 201);
    const versions = [dupA.body.template.versionNumber, dupB.body.template.versionNumber].sort();
    assert.deepEqual(versions, [2, 3]);

    // Retire v1
    const retRes = await request(app)
      .post(`/api/v2/admin/templates/${v1.id}/retire`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: pubRes.body.template.revision });
    assert.equal(retRes.status, 200);
    assert.equal(retRes.body.template.status, 'retired');

    // Retired version remains immutable
    const editRet = await request(app)
      .patch(`/api/v2/admin/templates/${v1.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'Mutate Retired', expectedRevision: retRes.body.template.revision });
    assert.equal(editRet.status, 409);
    assert.equal(editRet.body.code, 'TEMPLATE_IMMUTABLE');

    // Activity logs recorded for template lifecycle actions
    const actions = (await ActivityLog.find({}).select('action').lean()).map((a) => a.action);
    assert.ok(actions.includes('template_created'));
    assert.ok(actions.includes('template_published'));
    assert.ok(actions.includes('template_retired'));
  });

  it('enforces assignment rules, preserves retired existing assignments & historical resolution, and keeps REAL ISSUANCE DISABLED', async () => {
    // Draft invoice template (cannot be assigned)
    const draftRes = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'Inv Family', config: createDefaultInvoiceConfig() });
    const v1Draft = draftRes.body.template;

    const assignDraft = await request(app)
      .put(`/api/v2/admin/businesses/${businessId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: v1Draft.id, expectedRevision: businessRevision });
    assert.equal(assignDraft.status, 409);
    assert.equal(assignDraft.body.code, 'TEMPLATE_NOT_PUBLISHED');

    // Quotation templates can now be published & assigned in Phase 8 (real issuance stays blocked)
    const quoteDraft = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'Quote Std', config: createDefaultQuotationConfig() });
    assert.equal(quoteDraft.status, 201);

    const quotePub = await request(app)
      .post(`/api/v2/admin/templates/${quoteDraft.body.template.id}/publish`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 0 });
    assert.equal(quotePub.status, 200);
    assert.equal(quotePub.body.template.status, 'published');

    const assignWrongType = await request(app)
      .put(`/api/v2/admin/businesses/${businessId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: quotePub.body.template.id, expectedRevision: businessRevision });
    assert.equal(assignWrongType.status, 400);
    assert.equal(assignWrongType.body.code, 'TEMPLATE_TYPE_MISMATCH');

    // Publish v1 & assign to business
    const v1Pub = await request(app)
      .post(`/api/v2/admin/templates/${v1Draft.id}/publish`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 0 });
    assert.equal(v1Pub.status, 200);

    const assignV1 = await request(app)
      .put(`/api/v2/admin/businesses/${businessId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: v1Pub.body.template.id, expectedRevision: businessRevision });
    assert.equal(assignV1.status, 200);
    assert.equal(assignV1.body.assignedTemplates.invoice, v1Pub.body.template.id);
    const revAfterAssign = assignV1.body.revision;

    // Stale revision rejected
    const staleAssign = await request(app)
      .put(`/api/v2/admin/businesses/${businessId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: null, expectedRevision: businessRevision });
    assert.equal(staleAssign.status, 409);

    // Owner business context reports realIssuanceEnabled === false!
    const ctxRes = await request(app)
      .get('/api/v2/business/context')
      .set('Cookie', ownerCookie);
    assert.equal(ctxRes.status, 200);
    assert.equal(ctxRes.body.capabilities.realIssuanceEnabled, false);

    // MANDATORY PHASE 6 GATE: Even WITH real resolveAssignedTemplateVersion connected,
    // valid published assigned invoice template, and valid GST business config,
    // POST /api/v2/documents/:id/issue MUST remain blocked (503 REAL_ISSUANCE_DISABLED)!
    const draftDocRes = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerCookie)
      .send({
        type: 'invoice',
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        customerSnapshot: {
          name: 'Test Buyer',
          billingAddress: { state: 'Maharashtra', stateCode: '27', city: 'Pune' },
        },
        lines: [
          {
            itemType: 'product',
            name: 'Steel Flange',
            quantity: '1',
            unitRate: '1000',
            taxClassification: 'taxable',
            priceIncludesGst: false,
            gstRate: '18',
          },
        ],
      });
    assert.equal(draftDocRes.status, 201);
    const draftDocId = draftDocRes.body.document.id;

    const issueAttempt = await request(app)
      .post(`/api/v2/documents/${draftDocId}/issue`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p6-gate-check-001')
      .set('Cookie', ownerCookie)
      .send({ expectedRevision: draftDocRes.body.document.revision });
    assert.equal(issueAttempt.status, 503);
    assert.equal(issueAttempt.body.code, 'REAL_ISSUANCE_DISABLED');
    assert.equal(await DocumentSequence.countDocuments({}), 0);

    // Retire v1 -> existing assignment STILL resolves!
    const v1Ret = await request(app)
      .post(`/api/v2/admin/templates/${v1Pub.body.template.id}/retire`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: v1Pub.body.template.revision });
    assert.equal(v1Ret.status, 200);

    const existingResolved = await resolveAssignedTemplateVersion({
      businessId,
      documentType: 'invoice',
    });
    assert.ok(existingResolved);
    assert.equal(existingResolved.templateVersionId, v1Pub.body.template.id);
    assert.equal(existingResolved.renderConfigVersion, 'declarative-layout@v1');

    // Create & publish industrial-invoice code renderer (v2 replacement)
    const indDraft = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({
        name: 'Industrial Code Invoice',
        sourceKind: 'code_renderer',
        config: createDefaultIndustrialInvoiceConfig(),
      });
    assert.equal(indDraft.status, 201);
    assert.equal(indDraft.body.template.sourceKind, 'code_renderer');

    const indPub = await request(app)
      .post(`/api/v2/admin/templates/${indDraft.body.template.id}/publish`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 0 });
    assert.equal(indPub.status, 200);

    // Reassign business to industrial-invoice
    const reassign = await request(app)
      .put(`/api/v2/admin/businesses/${businessId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: indPub.body.template.id, expectedRevision: revAfterAssign });
    assert.equal(reassign.status, 200);

    // Trying to assign retired v1 as a NEW assignment is blocked!
    const reassignBackRetired = await request(app)
      .put(`/api/v2/admin/businesses/${businessId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: v1Pub.body.template.id, expectedRevision: reassign.body.revision });
    assert.equal(reassignBackRetired.status, 409);
    assert.equal(reassignBackRetired.body.code, 'TEMPLATE_RETIRED');

    // Current assignment resolves to industrial-invoice@v1
    const currentResolved = await resolveAssignedTemplateVersion({
      businessId,
      documentType: 'invoice',
    });
    assert.equal(currentResolved?.templateVersionId, indPub.body.template.id);
    assert.equal(currentResolved?.renderConfigVersion, 'industrial-invoice@v1');

    // Historical captured v1 STILL resolves directly even after reassignment & retirement!
    const historicalTpl = await resolveCapturedTemplateVersion(v1Pub.body.template.id);
    assert.equal(historicalTpl.id, v1Pub.body.template.id);
    assert.equal(historicalTpl.status, 'retired');
    assert.equal(historicalTpl.rendererKey, 'declarative-layout');
  });
});
