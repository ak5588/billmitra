import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'zlib';
import crypto from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app';
import { loadConfig, AppConfig } from '../config/env';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { Asset } from '../models/Asset';
import { Template } from '../models/Template';
import { ActivityLog } from '../models/ActivityLog';
import { DocumentModel } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';
import { resolveCapturedTemplateVersion } from '../services/templateAssignmentService';
import {
  renderDocumentPdf,
  resolveSnapshotBrandingImages,
} from '../services/documentRenderingService';
import {
  getPdfRendererStats,
  renderDocDefinitionToPdfBuffer,
} from '../domain/rendering/engine/pdfRendererAdapter';
import { buildRenderDocumentDtoFromSnapshot } from '../domain/rendering/dto/renderDocumentDto';
import { buildSyntheticRenderFixture } from '../domain/rendering/fixtures/syntheticDocumentFixtures';
import { buildDeclarativePdfDefinition } from '../domain/rendering/templates/declarative/declarativeRenderer';
import { findRenderer } from '../domain/rendering/registry/rendererRegistry';
import {
  createDefaultChallanConfig,
  createDefaultIndustrialInvoiceConfig,
  createDefaultInvoiceConfig,
  createDefaultQuotationConfig,
} from '../domain/rendering/templates/defaults/defaultConfigs';
import { validateDeclarativeTemplateConfig } from '../domain/rendering/schema/templateConfigSchema';
import { A4_WIDTH_PT } from '../domain/rendering/shared/layoutSafety';
import type { DocumentDTO } from '../types/document';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase6_rel_test_strong_jwt_secret_at_least_32_chars';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function makeSolidPng(w: number, h: number, r: number, g: number, b: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const off = y * (1 + w * 3);
    for (let x = 0; x < w; x++) {
      raw[off + 1 + x * 3] = r;
      raw[off + 2 + x * 3] = g;
      raw[off + 3 + x * 3] = b;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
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

describe('BillMitra V2 Phase 6 — Final Reliability Verification', () => {
  const testMongoUri = `mongodb://127.0.0.1:27017/billmitra_phase6_rel_test_${process.pid}_${Date.now()}`;
  let config: AppConfig;
  let app: any;
  let adminId = '';
  let adminCookie = '';
  let bizAId = '';
  let bizBId = '';
  let bizARev = 0;

  before(async () => {
    await mongoose.connect(testMongoUri);
    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      Asset.createIndexes(),
      Template.createIndexes(),
      ActivityLog.createIndexes(),
      DocumentModel.createIndexes(),
      DocumentSequence.createIndexes(),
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
      Asset.deleteMany({}),
      Template.deleteMany({}),
      ActivityLog.deleteMany({}),
      DocumentModel.deleteMany({}),
      DocumentSequence.deleteMany({}),
    ]);

    const admin = await createSuperAdminAccount({
      name: 'Rel Admin',
      email: 'p6-rel-admin@example.com',
      password: 'P6 Rel Admin Strong Pass 01',
    });
    adminId = admin.id;

    const bizA = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Apex Precision Works',
          tax: {
            gstin: '27AAPCA9999F1Z5',
            defaultTaxMode: 'gst',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['0', '5', '12', '18', '28'],
          },
          address: {
            line1: 'Plot 7, MIDC',
            city: 'Pune',
            state: 'Maharashtra',
            stateCode: '27',
            pinCode: '411018',
          },
        },
        owner: {
          name: 'Apex Owner',
          email: 'p6-rel-a@example.com',
          temporaryPassword: 'P6 Rel Owner A Temp 01',
        },
        showCompanyProfile: true,
      },
      'p6-rel-biz-a'
    );
    bizAId = bizA.business.id;
    bizARev = bizA.business.revision;

    const bizB = await provisionBusiness(
      admin.id,
      {
        company: { name: 'Other Tenant Co' },
        owner: {
          name: 'Other Owner',
          email: 'p6-rel-b@example.com',
          temporaryPassword: 'P6 Rel Owner B Temp 01',
        },
        showCompanyProfile: true,
      },
      'p6-rel-biz-b'
    );
    bizBId = bizB.business.id;

    adminCookie = await loginCookie(
      app,
      'p6-rel-admin@example.com',
      'P6 Rel Admin Strong Pass 01',
      config.cookieName
    );
  });

  it('records platform-level ActivityLog entries with null affectedBusinessId and business-level with resolved company name', async () => {
    // Model validation rejects business event missing affectedBusinessId
    await assert.rejects(() =>
      ActivityLog.create({
        actorUserId: new mongoose.Types.ObjectId(adminId),
        scope: 'business',
        affectedBusinessId: null,
        action: 'template_assigned',
      })
    );
    // Model validation rejects platform event carrying a fake affectedBusinessId
    await assert.rejects(() =>
      ActivityLog.create({
        actorUserId: new mongoose.Types.ObjectId(adminId),
        scope: 'platform',
        affectedBusinessId: new mongoose.Types.ObjectId(adminId),
        action: 'template_created',
      })
    );

    const createRes = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'Audit Invoice', config: createDefaultInvoiceConfig() });
    assert.equal(createRes.status, 201);
    const tplId = createRes.body.template.id;

    const pubRes = await request(app)
      .post(`/api/v2/admin/templates/${tplId}/publish`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 0 });
    assert.equal(pubRes.status, 200);

    const assignRes = await request(app)
      .put(`/api/v2/admin/businesses/${bizAId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: tplId, expectedRevision: bizARev });
    assert.equal(assignRes.status, 200);

    const clearRes = await request(app)
      .put(`/api/v2/admin/businesses/${bizAId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: null, expectedRevision: assignRes.body.revision });
    assert.equal(clearRes.status, 200);

    const retRes = await request(app)
      .post(`/api/v2/admin/templates/${tplId}/retire`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: pubRes.body.template.revision });
    assert.equal(retRes.status, 200);

    // Filter platform events only
    const platRes = await request(app)
      .get('/api/v2/admin/activity?scope=platform')
      .set('Cookie', adminCookie);
    assert.equal(platRes.status, 200);
    const platActions = platRes.body.items.map((i: any) => i.action);
    assert.ok(platActions.includes('template_created'));
    assert.ok(platActions.includes('template_published'));
    assert.ok(platActions.includes('template_retired'));
    for (const item of platRes.body.items) {
      assert.equal(item.scope, 'platform');
      assert.equal(item.affectedBusinessId, null);
      assert.equal(item.affectedBusinessName, null);
      assert.equal(item.actorUserId, adminId);
      assert.equal(item.targetId, tplId);
      assert.ok(item.metadata.templateKey);
    }

    // Filter business events for bizA
    const bizRes = await request(app)
      .get(`/api/v2/admin/activity?scope=business&businessId=${bizAId}`)
      .set('Cookie', adminCookie);
    assert.equal(bizRes.status, 200);
    const bizActions = bizRes.body.items.map((i: any) => i.action);
    assert.ok(bizActions.includes('template_assigned'));
    assert.ok(bizActions.includes('template_assignment_cleared'));
    for (const item of bizRes.body.items) {
      assert.equal(item.scope, 'business');
      assert.equal(item.affectedBusinessId, bizAId);
      assert.equal(item.affectedBusinessName, 'Apex Precision Works');
    }
  });

  it('blocks effective suppression of required sections, duplicate sections, missing GST columns, misleading labels/titles, and unsupported scripts', async () => {
    const base = createDefaultInvoiceConfig();

    const invalidCases: Array<[string, any]> = [
      [
        'grandTotal conditioned on whenHasLogo',
        {
          ...base,
          sections: base.sections.map((s) =>
            s.type === 'grandTotal' ? { ...s, condition: 'whenHasLogo' } : s
          ),
        },
      ],
      [
        'companyHeader conditioned on whenHasSignature',
        {
          ...base,
          sections: base.sections.map((s) =>
            s.type === 'companyHeader' ? { ...s, condition: 'whenHasSignature' } : s
          ),
        },
      ],
      [
        'itemTable conditioned on whenHasBankDetails',
        {
          ...base,
          sections: base.sections.map((s) =>
            s.type === 'itemTable' ? { ...s, condition: 'whenHasBankDetails' } : s
          ),
        },
      ],
      [
        'taxSummary conditioned on whenGst',
        {
          ...base,
          sections: base.sections.map((s) =>
            s.type === 'taxSummary' ? { ...s, condition: 'whenGst' } : s
          ),
        },
      ],
      [
        'duplicate conflicting section definitions',
        {
          ...base,
          sections: [...base.sections, { type: 'grandTotal', visible: false }],
        },
      ],
      [
        'invoice missing taxAmount column',
        {
          ...base,
          columns: base.columns.filter((c) => c.key !== 'taxAmount'),
        },
      ],
      [
        'misleading header title on invoice',
        {
          ...base,
          sections: base.sections.map((s) =>
            s.type === 'companyHeader' ? { ...s, title: 'QUOTATION' } : s
          ),
        },
      ],
      [
        'misleading column label on taxAmount',
        {
          ...base,
          columns: base.columns.map((c) =>
            c.key === 'taxAmount' ? { ...c, label: 'Discount' } : c
          ),
        },
      ],
      [
        'unsupported Devanagari script in footerText',
        {
          ...base,
          footerText: 'बिलमित्र परीक्षण',
        },
      ],
      [
        'unsupported Gujarati script in column label',
        {
          ...base,
          columns: base.columns.map((c) => (c.key === 'item' ? { ...c, label: 'વસ્તુ' } : c)),
        },
      ],
      [
        '11 columns with max 72pt margins exceeding A4 printable width',
        {
          ...base,
          page: {
            size: 'A4',
            orientation: 'portrait',
            marginsPt: { top: 28, right: 72, bottom: 36, left: 72 },
          },
          columns: [
            ...base.columns,
            { key: 'taxable', label: 'Taxable', widthWeight: 14, align: 'right' },
          ],
        },
      ],
    ];

    for (const [label, cfg] of invalidCases) {
      const res = await request(app)
        .post('/api/v2/admin/templates/validate')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ config: cfg });
      assert.equal(res.status, 400, `Expected 400 for: ${label}`);
      assert.equal(res.body.valid, false, `Expected invalid for: ${label}`);
    }

    // Optional section with valid condition still passes
    const validOptional = validateDeclarativeTemplateConfig({
      ...base,
      sections: base.sections.map((s) =>
        s.type === 'bankDetails' ? { ...s, condition: 'whenHasBankDetails' } : s
      ),
    });
    assert.equal(validOptional.valid, true);
  });

  it('enforces validated publication and assignment for quotation and challan in Phase 8 while keeping cross-type assignment rejected', async () => {
    let expectedRev = bizARev;
    for (const [name, cfg, fixtureKey] of [
      ['Quote Std P8', createDefaultQuotationConfig(), 'quotation'],
      ['Challan Std P8', createDefaultChallanConfig(), 'challan'],
    ] as const) {
      const created = await request(app)
        .post('/api/v2/admin/templates')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ name, config: cfg });
      assert.equal(created.status, 201);
      const id = created.body.template.id;

      const prev = await request(app)
        .post(`/api/v2/admin/templates/${id}/preview`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .send({ fixtureKey });
      assert.equal(prev.status, 200);
      assert.equal(prev.body.subarray(0, 5).toString('ascii'), '%PDF-');

      const pub = await request(app)
        .post(`/api/v2/admin/templates/${id}/publish`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ expectedRevision: 0 });
      assert.equal(pub.status, 200);
      assert.equal(pub.body.template.status, 'published');

      const wrongSlot = cfg.documentType === 'quotation' ? 'challan' : 'quotation';
      const mismatch = await request(app)
        .put(`/api/v2/admin/businesses/${bizAId}/templates/${wrongSlot}`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ templateId: id, expectedRevision: expectedRev });
      assert.equal(mismatch.status, 400);
      assert.equal(mismatch.body.code, 'TEMPLATE_TYPE_MISMATCH');

      const assign = await request(app)
        .put(`/api/v2/admin/businesses/${bizAId}/templates/${cfg.documentType}`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ templateId: id, expectedRevision: expectedRev });
      assert.equal(assign.status, 200);
      expectedRev = assign.body.revision;
    }
  });

  it('renders an issued snapshot identically using captured Template V1 and Logo V1 even after V2 reassignment, business/asset mutation, and V1 retirement', async () => {
    const logoV1Buf = makeSolidPng(48, 48, 10, 40, 120);
    const logoV2Buf = makeSolidPng(48, 48, 220, 30, 30);

    const logoV1 = await Asset.create({
      businessId: new mongoose.Types.ObjectId(bizAId),
      kind: 'logo',
      mimeType: 'image/png',
      byteLength: logoV1Buf.length,
      width: 48,
      height: 48,
      contentHash: crypto.createHash('sha256').update(logoV1Buf).digest('hex'),
      data: logoV1Buf,
    });
    const logoV2 = await Asset.create({
      businessId: new mongoose.Types.ObjectId(bizAId),
      kind: 'logo',
      mimeType: 'image/png',
      byteLength: logoV2Buf.length,
      width: 48,
      height: 48,
      contentHash: crypto.createHash('sha256').update(logoV2Buf).digest('hex'),
      data: logoV2Buf,
    });
    const foreignLogo = await Asset.create({
      businessId: new mongoose.Types.ObjectId(bizBId),
      kind: 'logo',
      mimeType: 'image/png',
      byteLength: logoV2Buf.length,
      width: 48,
      height: 48,
      contentHash: crypto.createHash('sha256').update(logoV2Buf).digest('hex'),
      data: logoV2Buf,
    });

    // Cross-tenant branding resolution strictly returns null
    const crossTenantBrand = await resolveSnapshotBrandingImages(bizAId, {
      logoAssetId: foreignLogo._id.toString(),
      signatureAssetId: null,
      stampAssetId: null,
      paymentQrAssetId: null,
    });
    assert.equal(crossTenantBrand.logoDataUrl, null);

    // Publish Template V1 & assign
    const v1Draft = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'Historical V1', config: createDefaultInvoiceConfig() });
    const v1Pub = await request(app)
      .post(`/api/v2/admin/templates/${v1Draft.body.template.id}/publish`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 0 });
    assert.equal(v1Pub.status, 200);

    const issuedSnapshot: DocumentDTO = {
      id: 'hist-doc-1',
      businessId: bizAId,
      createdByUserId: adminId,
      schemaVersion: 1,
      calculationVersion: 'INR_LINE_V1',
      type: 'invoice',
      status: 'issued',
      revision: 2,
      documentNumber: 'INV/26-27/0001',
      documentDate: '2026-10-15',
      financialYear: '2026-27',
      issuedAt: '2026-10-15T06:00:00.000Z',
      customerId: null,
      customerSnapshot: {
        name: 'Original Buyer Pvt Ltd',
        contactPerson: 'Priya',
        phone: '9876543210',
        whatsapp: '',
        email: 'buyer@orig.example',
        gstin: '27AABCO1234F1Z5',
        pan: 'AABCO1234F',
        billingAddress: {
          line1: 'Old Lane 1',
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
      issuerSnapshot: {
        companyName: 'Apex Precision Works (Original)',
        tradeName: '',
        businessType: 'Pvt Ltd',
        contactPerson: 'Founder',
        mobile: '9000000001',
        whatsapp: '',
        email: 'old@apex.example',
        website: '',
        address: {
          line1: 'Plot 7',
          line2: '',
          city: 'Pune',
          district: '',
          state: 'Maharashtra',
          stateCode: '27',
          pinCode: '411018',
          country: 'India',
        },
        gstin: '27AAPCA9999F1Z5',
        pan: 'AAPCA9999F',
        registrationCategory: 'regular_gst',
        registrationStateCode: '27',
        banking: {
          bankName: 'Old Bank',
          accountHolderName: 'Apex Precision Works',
          accountNumber: '111122223333',
          ifsc: 'SBIN0000111',
          upiId: 'apex@upi',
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
          lineId: 'h1',
          catalogItemId: null,
          itemType: 'product',
          name: 'Original Valve Part',
          description: 'Original spec',
          unit: 'PCS',
          hsnSacCode: '8481',
          quantity: '1.0000',
          unitRate: '1000.00',
          priceIncludesGst: false,
          enteredPriceBasis: 'gst_exclusive',
          taxClassification: 'taxable',
          gstRate: '18',
          discountType: 'none',
          discountValue: null,
          grossAmountPaise: 100000,
          discountAmountPaise: 0,
          netEnteredPaise: 100000,
          taxableAmountPaise: 100000,
          nonTaxableAmountPaise: 0,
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
      templateVersionId: v1Pub.body.template.id,
      brandingAssetIds: {
        logoAssetId: logoV1._id.toString(),
        signatureAssetId: null,
        stampAssetId: null,
        paymentQrAssetId: null,
      },
      typeDetails: {},
      terms: 'Original Terms',
      notes: 'Original Note',
      issuanceState: null,
      createdAt: '2026-10-15T05:50:00.000Z',
      updatedAt: '2026-10-15T06:00:00.000Z',
    };

    const brand1 = await resolveSnapshotBrandingImages(bizAId, issuedSnapshot.brandingAssetIds);
    const tpl1 = await resolveCapturedTemplateVersion(issuedSnapshot.templateVersionId!);
    const dto1 = buildRenderDocumentDtoFromSnapshot({
      document: issuedSnapshot,
      branding: brand1,
      templateIdentity: {
        templateKey: tpl1.templateKey,
        versionNumber: tpl1.versionNumber,
        rendererKey: tpl1.rendererKey,
        rendererVersion: tpl1.rendererVersion,
      },
    });
    const pdf1 = await renderDocumentPdf({ dto: dto1, config: tpl1.config });
    assert.equal(pdf1.buffer.subarray(0, 5).toString('ascii'), '%PDF-');

    // Now publish V2 (industrial-invoice), mutate business company name & logo to V2, retire V1!
    const v2Draft = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({
        name: 'New Industrial V2',
        sourceKind: 'code_renderer',
        config: createDefaultIndustrialInvoiceConfig(),
      });
    const v2Pub = await request(app)
      .post(`/api/v2/admin/templates/${v2Draft.body.template.id}/publish`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 0 });
    assert.equal(v2Pub.status, 200);

    await Business.findByIdAndUpdate(bizAId, {
      $set: {
        'company.name': 'RENAMED FUTURE COMPANY',
        'branding.logoAssetId': logoV2._id,
        'assignedTemplates.invoice': new mongoose.Types.ObjectId(v2Pub.body.template.id),
      },
    });

    await request(app)
      .post(`/api/v2/admin/templates/${v1Pub.body.template.id}/retire`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: v1Pub.body.template.revision });

    // Re-render ORIGINAL snapshot: must still use V1, Logo V1, and Original Issuer values!
    const brand2 = await resolveSnapshotBrandingImages(bizAId, issuedSnapshot.brandingAssetIds);
    const tpl2 = await resolveCapturedTemplateVersion(issuedSnapshot.templateVersionId!);
    const dto2 = buildRenderDocumentDtoFromSnapshot({
      document: issuedSnapshot,
      branding: brand2,
      templateIdentity: {
        templateKey: tpl2.templateKey,
        versionNumber: tpl2.versionNumber,
        rendererKey: tpl2.rendererKey,
        rendererVersion: tpl2.rendererVersion,
      },
    });
    const pdf2 = await renderDocumentPdf({ dto: dto2, config: tpl2.config });

    assert.equal(tpl2.versionNumber, 1);
    assert.equal(tpl2.status, 'retired');
    assert.equal(dto2.templateIdentity.rendererKey, 'declarative-layout');
    assert.equal(dto2.issuer.companyName, 'Apex Precision Works (Original)');
    assert.equal(dto2.totals.grandTotalPaise, 118000);
    assert.equal(brand2.logoDataUrl, `data:image/png;base64,${logoV1Buf.toString('base64')}`);
    assert.notEqual(brand2.logoDataUrl, `data:image/png;base64,${logoV2Buf.toString('base64')}`);
    assert.equal(pdf2.byteLength, pdf1.byteLength);
  });

  it('handles worst-case A4 layout widths, large money totals, continuation-page banners, script rejection, and releases render slots on error', async () => {
    // 1. All 11 columns at normal 28pt margins render cleanly
    const cfg11 = {
      ...createDefaultInvoiceConfig(),
      columns: [
        ...createDefaultInvoiceConfig().columns,
        { key: 'taxable' as const, label: 'Taxable', widthWeight: 14, align: 'right' as const },
      ],
    };
    const v11 = validateDeclarativeTemplateConfig(cfg11);
    assert.equal(v11.valid, true);
    const dtoBig = buildSyntheticRenderFixture('gst_exclusive', {
      templateKey: cfg11.templateKey,
      versionNumber: 1,
      rendererKey: cfg11.rendererKey,
      rendererVersion: 1,
    });
    // Stress test with near-MAX_MONEY_PAISE values
    dtoBig.lines[0].lineTotalPaise = 9_999_999_999_999;
    dtoBig.totals.grandTotalPaise = 9_999_999_999_999;
    dtoBig.totals.grandTotalFormatted = '₹99,99,99,99,999.99';
    const out11 = await renderDocumentPdf({ dto: dtoBig, config: v11.config! });
    assert.equal(out11.buffer.subarray(0, 5).toString('ascii'), '%PDF-');

    // 2. Industrial code renderer respects large margins (barWidth === printableWidthPt)
    const indMarginCfg = {
      ...createDefaultIndustrialInvoiceConfig(),
      page: {
        size: 'A4' as const,
        orientation: 'portrait' as const,
        marginsPt: { top: 40, right: 60, bottom: 40, left: 60 },
      },
    };
    const indRenderer = findRenderer('industrial-invoice', 1)!;
    const indDd = indRenderer.buildDocDefinition(dtoBig, indMarginCfg) as any;
    const topBarWidth = indDd.content[0].canvas[0].w;
    assert.equal(Math.round(topBarWidth * 100), Math.round((A4_WIDTH_PT - 120) * 100));

    // 3. Synthetic preview banner is emitted in header() so continuation pages 2..N display it!
    const multiDto = buildSyntheticRenderFixture('multi_page', {
      templateKey: 'invoice-standard',
      versionNumber: 1,
      rendererKey: 'declarative-layout',
      rendererVersion: 1,
    });
    const multiDd = buildDeclarativePdfDefinition(multiDto, createDefaultInvoiceConfig()) as any;
    assert.equal(typeof multiDd.header, 'function');
    assert.ok(JSON.stringify(multiDd.header(2, 5)).includes('SYNTHETIC TEMPLATE PREVIEW'));

    // 4. Unsupported Devanagari/Gujarati text inside RenderDocumentDTO fails explicitly (422)
    const hindiDto = { ...multiDto, notes: 'ग्राहक टिप्पणी' };
    await assert.rejects(
      () => renderDocumentPdf({ dto: hindiDto, config: createDefaultInvoiceConfig() }),
      (err: any) => err?.code === 'UNSUPPORTED_FONT_SCRIPT' && err?.status === 422
    );

    // 5. Render slots always released even when pdfmake rejects invalid docDefinition
    await assert.rejects(() => renderDocDefinitionToPdfBuffer({ pageSize: 'A4', content: [{ image: 'http://127.0.0.1/blocked.png' }] }));
    const stats = getPdfRendererStats();
    assert.equal(stats.activeRenders, 0);
    assert.equal(stats.queuedRenders, 0);
  });
});
