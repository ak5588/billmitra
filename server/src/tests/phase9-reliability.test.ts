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
import { DocumentModel } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';
import { deriveDocumentActions } from '../services/documentHistoryService';
import { resolveSnapshotBrandingImages } from '../services/documentRenderingService';
import {
  createDefaultChallanConfig,
  createDefaultInvoiceConfig,
  createDefaultQuotationConfig,
} from '../domain/rendering/templates/defaults/defaultConfigs';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase9_rel_strong_jwt_secret_at_least_32_characters';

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

function binaryParser(res: any, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}

function findPlanStage(plan: any, target: string): boolean {
  if (!plan || typeof plan !== 'object') return false;
  if (plan.stage === target) return true;
  if (plan.inputStage && findPlanStage(plan.inputStage, target)) return true;
  if (Array.isArray(plan.inputStages) && plan.inputStages.some((s: any) => findPlanStage(s, target))) {
    return true;
  }
  return false;
}

describe('BillMitra V2 Phase 9 Final Reliability — All-Type Historical Rendering, Snapshot Guards, Indexes, IST Boundaries & Duplication', () => {
  const testMongoUri = `mongodb://127.0.0.1:27017/billmitra_phase9_rel_test_${process.pid}_${Date.now()}`;
  let config: AppConfig;
  let app: any;
  let adminCookie = '';
  let ownerACookie = '';
  let bizAId = '';
  let bizBId = '';
  let bizARev = 0;
  let ownerAUserId = '';
  let invTplId = '';
  let qtTplId = '';
  let dcTplId = '';
  let foreignLogoId = '';

  const baseIssuer = {
    companyName: 'Historic Co Pvt Ltd',
    tradeName: '',
    businessType: 'Private Limited',
    contactPerson: 'Owner',
    mobile: '9822001122',
    whatsapp: '',
    email: 'hist@example.com',
    website: '',
    address: { line1: 'Plot 1', line2: '', city: 'Pune', district: '', state: 'Maharashtra', stateCode: '27', pinCode: '411018', country: 'India' },
    gstin: '27AAPCH1234F1Z5',
    pan: 'AAPCH1234F',
    registrationCategory: 'regular_gst' as const,
    registrationStateCode: '27',
    banking: { bankName: '', accountHolderName: '', accountNumber: '', ifsc: '', upiId: '' },
  };
  const zeroTotals = {
    grossAmountPaise: 0, discountAmountPaise: 0, taxableAmountPaise: 0, nonTaxableAmountPaise: 0,
    cgstPaise: 0, sgstPaise: 0, utgstPaise: 0, igstPaise: 0, totalTaxPaise: 0,
    roundingAdjustmentPaise: 0, grandTotalPaise: 0, hasMixedPriceBasis: false,
  };

  before(async () => {
    await mongoose.connect(testMongoUri);
    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      Asset.createIndexes(),
      Template.createIndexes(),
      DocumentModel.createIndexes(),
      DocumentSequence.createIndexes(),
    ]);
    config = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: TEST_SECRET,
      CLIENT_URL: TEST_ORIGIN,
      SESSION_TTL_HOURS: '8',
      AUTH_RATE_LIMIT_WINDOW_MS: '60000',
      AUTH_RATE_LIMIT_MAX_IP: '500',
      AUTH_RATE_LIMIT_MAX_ACCOUNT: '500',
    });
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
      DocumentModel.deleteMany({}),
      DocumentSequence.deleteMany({}),
    ]);

    const admin = await createSuperAdminAccount({
      name: 'P9R Admin',
      email: 'p9r-admin@example.com',
      password: 'P9R Admin Strong Pass 01',
    });

    const bizA = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Historic Co Pvt Ltd',
          tax: {
            gstin: '27AAPCH1234F1Z5',
            defaultTaxMode: 'gst',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['0', '5', '12', '18', '28'],
          },
          address: { line1: 'Plot 1', city: 'Pune', state: 'Maharashtra', stateCode: '27', pinCode: '411018' },
        },
        owner: { name: 'P9R Owner A', email: 'p9r-a@example.com', temporaryPassword: 'P9R Owner A Temp Pass 01' },
        showCompanyProfile: true,
      },
      'p9r-biz-a'
    );
    bizAId = bizA.business.id;
    bizARev = bizA.business.revision;
    ownerAUserId = (await User.findOne({ email: 'p9r-a@example.com' }).select('_id').lean())!._id.toString();

    const bizB = await provisionBusiness(
      admin.id,
      {
        company: { name: 'Foreign Tenant Co' },
        owner: { name: 'P9R Owner B', email: 'p9r-b@example.com', temporaryPassword: 'P9R Owner B Temp Pass 01' },
        showCompanyProfile: true,
      },
      'p9r-biz-b'
    );
    bizBId = bizB.business.id;

    const fBuf = makeSolidPng(24, 24, 255, 0, 0);
    const fLogo = await Asset.create({
      businessId: new mongoose.Types.ObjectId(bizBId),
      kind: 'logo',
      mimeType: 'image/png',
      byteLength: fBuf.length,
      width: 24,
      height: 24,
      contentHash: crypto.createHash('sha256').update(fBuf).digest('hex'),
      data: fBuf,
    });
    foreignLogoId = fLogo._id.toString();

    adminCookie = await loginCookie(app, 'p9r-admin@example.com', 'P9R Admin Strong Pass 01', config.cookieName);
    ownerACookie = await activateOwnerCookie(app, 'p9r-a@example.com', 'P9R Owner A Temp Pass 01', 'P9R Owner A Strong 002', config.cookieName);

    for (const [docType, cfg, name] of [
      ['invoice', createDefaultInvoiceConfig(), 'P9R Inv'],
      ['quotation', createDefaultQuotationConfig(), 'P9R Qt'],
      ['challan', createDefaultChallanConfig(), 'P9R Dc'],
    ] as const) {
      const c = await request(app).post('/api/v2/admin/templates').set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', adminCookie).send({ name, config: cfg });
      const p = await request(app).post(`/api/v2/admin/templates/${c.body.template.id}/publish`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', adminCookie).send({ expectedRevision: 0 });
      const a = await request(app).put(`/api/v2/admin/businesses/${bizAId}/templates/${docType}`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', adminCookie).send({ templateId: p.body.template.id, expectedRevision: bizARev });
      bizARev = a.body.revision;
      if (docType === 'invoice') invTplId = p.body.template.id;
      if (docType === 'quotation') qtTplId = p.body.template.id;
      if (docType === 'challan') dcTplId = p.body.template.id;
    }
  });

  it('renders all 6 issued fixture types (GST/non-GST invoice, quotation, qty-only/fully-valued/partial challan) and fails closed on every corrupt snapshot variant', async () => {
    const bId = new mongoose.Types.ObjectId(bizAId);
    const uId = new mongoose.Types.ObjectId(ownerAUserId);
    const baseParty = {
      name: 'Customer Snap', contactPerson: '', phone: '', whatsapp: '', email: '', gstin: '', pan: '',
      billingAddress: { line1: '', line2: '', city: '', state: '', stateCode: '', pinCode: '' },
      shippingAddress: { line1: '', line2: '', city: '', state: '', stateCode: '', pinCode: '' },
    };
    const pricedLine = (taxMode: 'gst' | 'non_gst') => ({
      lineId: 'l1', catalogItemId: null, itemType: 'product' as const, name: 'Part A', description: '', unit: 'PCS', hsnSacCode: '8481',
      quantity: '1', unitRate: '1000.00', priceIncludesGst: false,
      enteredPriceBasis: (taxMode === 'gst' ? 'gst_exclusive' : 'non_gst') as any,
      taxClassification: (taxMode === 'gst' ? 'taxable' : 'non_gst') as any,
      gstRate: taxMode === 'gst' ? '18' : null, discountType: 'none' as const, discountValue: null,
      grossAmountPaise: 100000, discountAmountPaise: 0, netEnteredPaise: 100000,
      taxableAmountPaise: taxMode === 'gst' ? 100000 : 0, nonTaxableAmountPaise: taxMode === 'gst' ? 0 : 100000,
      cgstPaise: taxMode === 'gst' ? 9000 : 0, sgstPaise: taxMode === 'gst' ? 9000 : 0, utgstPaise: 0, igstPaise: 0,
      totalTaxPaise: taxMode === 'gst' ? 18000 : 0, lineTotalPaise: taxMode === 'gst' ? 118000 : 100000,
      declaredUnitValue: null, declaredLineValuePaise: null,
    });
    const pricedTotals = (taxMode: 'gst' | 'non_gst') => ({
      grossAmountPaise: 100000, discountAmountPaise: 0,
      taxableAmountPaise: taxMode === 'gst' ? 100000 : 0, nonTaxableAmountPaise: taxMode === 'gst' ? 0 : 100000,
      cgstPaise: taxMode === 'gst' ? 9000 : 0, sgstPaise: taxMode === 'gst' ? 9000 : 0, utgstPaise: 0, igstPaise: 0,
      totalTaxPaise: taxMode === 'gst' ? 18000 : 0, roundingAdjustmentPaise: 0,
      grandTotalPaise: taxMode === 'gst' ? 118000 : 100000, hasMixedPriceBasis: false,
    });

    const fixtures = [
      {
        label: 'GST invoice', docNo: 'INV/26-27/00001', type: 'invoice' as const, tplId: invTplId, calcV: 'INR_LINE_V1',
        taxCtx: { taxMode: 'gst' as const, supplierStateCode: '27', placeOfSupplyCode: '27', supplyKind: 'intra_state_sgst' as const },
        lines: [pricedLine('gst')], totals: pricedTotals('gst'), typeDetails: {},
      },
      {
        label: 'Non-GST invoice', docNo: 'INV/26-27/00002', type: 'invoice' as const, tplId: invTplId, calcV: 'INR_LINE_V1',
        taxCtx: { taxMode: 'non_gst' as const, supplierStateCode: '', placeOfSupplyCode: '', supplyKind: null },
        lines: [pricedLine('non_gst')], totals: pricedTotals('non_gst'), typeDetails: {},
      },
      {
        label: 'Quotation', docNo: 'QT/26-27/00001', type: 'quotation' as const, tplId: qtTplId, calcV: 'INR_LINE_V1',
        taxCtx: { taxMode: 'gst' as const, supplierStateCode: '27', placeOfSupplyCode: '27', supplyKind: 'intra_state_sgst' as const },
        lines: [pricedLine('gst')], totals: pricedTotals('gst'), typeDetails: { validityDate: '2027-01-31', referenceNumber: 'RFQ-5', deliveryLeadTime: '2 weeks' },
      },
      {
        label: 'Qty-only challan', docNo: 'DC/26-27/00001', type: 'challan' as const, tplId: dcTplId, calcV: 'CHALLAN_VAL_V1',
        taxCtx: { taxMode: 'non_gst' as const, supplierStateCode: '', placeOfSupplyCode: '', supplyKind: null },
        lines: [{ ...pricedLine('non_gst'), unitRate: '0', grossAmountPaise: 0, netEnteredPaise: 0, nonTaxableAmountPaise: 0, lineTotalPaise: 0, declaredUnitValue: null, declaredLineValuePaise: null }],
        totals: zeroTotals, typeDetails: { movementPurpose: 'job_work', valuationStatus: 'none', valuedLineCount: 0, unvaluedLineCount: 1, totalDeclaredValuePaise: null },
      },
      {
        label: 'Fully valued challan', docNo: 'DC/26-27/00002', type: 'challan' as const, tplId: dcTplId, calcV: 'CHALLAN_VAL_V1',
        taxCtx: { taxMode: 'non_gst' as const, supplierStateCode: '', placeOfSupplyCode: '', supplyKind: null },
        lines: [{ ...pricedLine('non_gst'), unitRate: '0', grossAmountPaise: 0, netEnteredPaise: 0, nonTaxableAmountPaise: 0, lineTotalPaise: 0, declaredUnitValue: '500', declaredLineValuePaise: 50000 }],
        totals: zeroTotals, typeDetails: { movementPurpose: 'goods_transfer', valuationStatus: 'complete', valuedLineCount: 1, unvaluedLineCount: 0, totalDeclaredValuePaise: 50000 },
      },
      {
        label: 'Partial challan', docNo: 'DC/26-27/00003', type: 'challan' as const, tplId: dcTplId, calcV: 'CHALLAN_VAL_V1',
        taxCtx: { taxMode: 'non_gst' as const, supplierStateCode: '', placeOfSupplyCode: '', supplyKind: null },
        lines: [
          { ...pricedLine('non_gst'), lineId: 'c1', unitRate: '0', grossAmountPaise: 0, netEnteredPaise: 0, nonTaxableAmountPaise: 0, lineTotalPaise: 0, declaredUnitValue: '0', declaredLineValuePaise: 0 },
          { ...pricedLine('non_gst'), lineId: 'c2', unitRate: '0', grossAmountPaise: 0, netEnteredPaise: 0, nonTaxableAmountPaise: 0, lineTotalPaise: 0, declaredUnitValue: null, declaredLineValuePaise: null },
        ],
        totals: zeroTotals, typeDetails: { movementPurpose: 'return', valuationStatus: 'partial', valuedLineCount: 1, unvaluedLineCount: 1, totalDeclaredValuePaise: 0 },
      },
    ];

    const createdIds: Record<string, string> = {};
    for (const f of fixtures) {
      const d = await DocumentModel.create({
        businessId: bId, createdByUserId: uId, schemaVersion: 1, calculationVersion: f.calcV,
        type: f.type, status: 'issued', revision: 1, documentNumber: f.docNo,
        documentDate: '2026-04-01', financialYear: '26-27', issuedAt: new Date('2026-04-01T00:30:00Z'),
        customerId: null, customerSnapshot: baseParty, issuerSnapshot: baseIssuer,
        taxContext: f.taxCtx, lines: f.lines, totals: f.totals, templateVersionId: f.tplId,
        brandingAssetIds: { logoAssetId: foreignLogoId, signatureAssetId: null, stampAssetId: null, paymentQrAssetId: null },
        typeDetails: f.typeDetails, terms: '', notes: '',
      });
      createdIds[f.label] = d._id.toString();

      const res = await request(app)
        .get(`/api/v2/documents/${d._id.toString()}/historical-preview?type=${f.type}`)
        .set('Cookie', ownerACookie)
        .buffer(true)
        .parse(binaryParser);
      assert.equal(res.status, 200, `Failed rendering ${f.label}`);
      assert.equal(res.body.subarray(0, 5).toString('ascii'), '%PDF-');
      assert.equal(res.headers['x-billmitra-historical-render'], '1');
      assert.equal(res.headers['x-billmitra-document-type'], f.type);
    }

    // Cross-tenant branding ref strictly resolves to null (never leaks foreign logo!)
    const brandCheck = await resolveSnapshotBrandingImages(bizAId, {
      logoAssetId: foreignLogoId, signatureAssetId: null, stampAssetId: null, paymentQrAssetId: null,
    });
    assert.equal(brandCheck.logoDataUrl, null);

    // Negative snapshot corruption checks
    const invId = createdIds['GST invoice'];
    const badUpdates: Array<[string, Record<string, unknown>, number, string]> = [
      ['empty lines', { lines: [] }, 409, 'HISTORICAL_SNAPSHOT_INCOMPLETE'],
      ['invalid documentDate', { documentDate: '2025-02-29' }, 409, 'HISTORICAL_SNAPSHOT_INCOMPLETE'],
      ['missing GST issuer GSTIN', { 'issuerSnapshot.gstin': '' }, 409, 'HISTORICAL_SNAPSHOT_INCOMPLETE'],
      ['wrong calculationVersion', { calculationVersion: 'CHALLAN_VAL_V1' }, 409, 'HISTORICAL_SNAPSHOT_INCOMPLETE'],
      ['template type mismatch', { templateVersionId: qtTplId }, 409, 'TEMPLATE_TYPE_MISMATCH'],
      ['missing captured template', { templateVersionId: new mongoose.Types.ObjectId().toString() }, 404, 'TEMPLATE_NOT_FOUND'],
    ];
    for (const [label, patch, status, code] of badUpdates) {
      const snap = await DocumentModel.findById(invId).lean();
      await DocumentModel.updateOne({ _id: new mongoose.Types.ObjectId(invId) }, { $set: patch });
      const r = await request(app).get(`/api/v2/documents/${invId}/historical-preview`).set('Cookie', ownerACookie);
      assert.equal(r.status, status, `Expected ${status} for ${label}, got ${r.status}`);
      assert.equal(r.body.code, code, `Expected ${code} for ${label}`);
      // Restore snapshot for next assertion
      await DocumentModel.replaceOne({ _id: new mongoose.Types.ObjectId(invId) }, snap as any);
    }

    // Unsupported renderer version check
    await Template.findByIdAndUpdate(invTplId, { $set: { rendererVersion: 99 } });
    const badRenderer = await request(app).get(`/api/v2/documents/${invId}/historical-preview`).set('Cookie', ownerACookie);
    assert.equal(badRenderer.status, 409);
    assert.equal(badRenderer.body.code, 'RENDERER_NOT_FOUND');
    await Template.findByIdAndUpdate(invTplId, { $set: { rendererVersion: 1 } });

    // Duplication of issued quotation & partial challan preserves metadata & null vs '0'
    const dupQt = await request(app)
      .post(`/api/v2/documents/${createdIds['Quotation']}/duplicate?type=quotation`)
      .set('Origin', TEST_ORIGIN).set(CSRF).set('Idempotency-Key', 'p9r-dup-qt-01').set('Cookie', ownerACookie);
    assert.equal(dupQt.status, 201);
    assert.equal(dupQt.body.document.type, 'quotation');
    assert.equal(dupQt.body.document.status, 'draft');
    assert.equal(dupQt.body.document.documentNumber, null);
    assert.equal(dupQt.body.document.typeDetails.validityDate, '2027-01-31');

    const dupDc = await request(app)
      .post(`/api/v2/documents/${createdIds['Partial challan']}/duplicate?type=challan`)
      .set('Origin', TEST_ORIGIN).set(CSRF).set('Idempotency-Key', 'p9r-dup-dc-01').set('Cookie', ownerACookie);
    assert.equal(dupDc.status, 201);
    assert.equal(dupDc.body.document.type, 'challan');
    assert.equal(dupDc.body.document.typeDetails.valuationStatus, 'partial');
    assert.equal(dupDc.body.document.lines[0].declaredLineValuePaise, 0);
    assert.equal(dupDc.body.document.lines[1].declaredLineValuePaise, null);

    // Retry ALREADY-SUCCEEDED quotation duplication AFTER disabling GST -> must still replay 200!
    await Business.findByIdAndUpdate(bizAId, { $set: { 'company.tax.permittedTaxModes': ['non_gst'] } });
    const replayAfterCfg = await request(app)
      .post(`/api/v2/documents/${createdIds['Quotation']}/duplicate?type=quotation`)
      .set('Origin', TEST_ORIGIN).set(CSRF).set('Idempotency-Key', 'p9r-dup-qt-01').set('Cookie', ownerACookie);
    assert.equal(replayAfterCfg.status, 200);
    assert.equal(replayAfterCfg.body.replayed, true);
    assert.equal(replayAfterCfg.body.document.id, dupQt.body.document.id);

    // Zero sequence records touched!
    assert.equal(await DocumentSequence.countDocuments({}), 0);
  });

  it('verifies IXSCAN index usage via explain(), IST FY boundary, draft+intent read-only policy, and disjoint FY/date intersection', async () => {
    const bId = new mongoose.Types.ObjectId(bizAId);
    const uId = new mongoose.Types.ObjectId(ownerAUserId);

    // Draft with accepted issuanceState (must be strictly read-only!)
    const protectedDraft = await DocumentModel.create({
      businessId: bId, createdByUserId: uId, schemaVersion: 1, calculationVersion: 'INR_LINE_V1',
      type: 'invoice', status: 'draft', revision: 0,
      customerSnapshot: { name: 'Protected Draft' },
      taxContext: { taxMode: 'non_gst', supplierStateCode: '', placeOfSupplyCode: '', supplyKind: null },
      lines: [], totals: zeroTotals, typeDetails: {},
      issuanceState: {
        intentId: 'int-1', acceptedRevision: 0, acceptedDate: '2026-04-01', financialYear: '26-27',
        sequenceKey: 'sk-1', reservedNumber: null, idempotencyKey: 'ik-1', requestFingerprint: 'fp-1',
        acceptedAt: new Date('2026-03-31T18:30:00Z'), stage: 'intent_saved',
      },
    });
    assert.deepEqual(deriveDocumentActions({ status: 'draft', issuanceState: protectedDraft.issuanceState }), {
      view: true,
      edit: false,
      previewDraft: false,
      previewHistorical: false,
      print: false,
      download: false,
      share: false,
      duplicate: false,
      delete: false,
    });
    assert.equal((await request(app).delete(`/api/v2/documents/${protectedDraft._id}?expectedRevision=0`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie)).status, 409);
    assert.equal((await request(app).post(`/api/v2/documents/${protectedDraft._id}/duplicate`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie)).status, 409);

    // IST boundary docs: 2026-03-31 23:59:59 IST (FY 25-26) vs 2026-04-01 00:00:00 IST (FY 26-27)
    await DocumentModel.collection.insertMany([
      {
        businessId: bId, createdByUserId: uId, schemaVersion: 1, calculationVersion: 'INR_LINE_V1',
        type: 'invoice', status: 'draft', revision: 0,
        customerSnapshot: { name: 'End Of FY2526' },
        taxContext: { taxMode: 'non_gst', supplierStateCode: '', placeOfSupplyCode: '', supplyKind: null },
        lines: [], totals: zeroTotals, typeDetails: {}, terms: '', notes: '',
        createdAt: new Date('2026-03-31T18:29:59.000Z'), updatedAt: new Date('2026-03-31T18:29:59.000Z'),
      },
      {
        businessId: bId, createdByUserId: uId, schemaVersion: 1, calculationVersion: 'INR_LINE_V1',
        type: 'invoice', status: 'draft', revision: 0,
        customerSnapshot: { name: 'Start Of FY2627' },
        taxContext: { taxMode: 'non_gst', supplierStateCode: '', placeOfSupplyCode: '', supplyKind: null },
        lines: [], totals: zeroTotals, typeDetails: {}, terms: '', notes: '',
        createdAt: new Date('2026-03-31T18:30:00.000Z'), updatedAt: new Date('2026-03-31T18:30:00.000Z'),
      },
    ]);

    const fy2526 = await request(app).get('/api/v2/documents/history?dateField=createdAt&financialYear=25-26').set('Cookie', ownerACookie);
    assert.deepEqual(fy2526.body.items.map((i: any) => i.customerName), ['End Of FY2526']);

    const fy2627 = await request(app).get('/api/v2/documents/history?dateField=createdAt&financialYear=26-27').set('Cookie', ownerACookie);
    const fy2627Names = fy2627.body.items.map((i: any) => i.customerName);
    assert.ok(fy2627Names.includes('Start Of FY2627'));
    assert.ok(!fy2627Names.includes('End Of FY2526'));

    // Disjoint FY + date range intersection -> 0 rows
    const disjoint = await request(app).get('/api/v2/documents/history?dateField=createdAt&financialYear=26-27&from=2025-01-01&to=2025-01-31').set('Cookie', ownerACookie);
    assert.equal(disjoint.body.items.length, 0);

    // status=draft with dateField=documentDate -> 0 rows (never substitutes createdAt!)
    const draftDocDate = await request(app).get('/api/v2/documents/history?dateField=documentDate&status=draft').set('Cookie', ownerACookie);
    assert.equal(draftDocDate.body.items.length, 0);

    // Verify all 3 Phase 9 indexes are used (IXSCAN, no COLLSCAN) via MongoDB explain()
    const expUpd = await DocumentModel.collection.find({ businessId: bId }).sort({ updatedAt: -1, _id: -1 }).explain('executionStats');
    const expCr = await DocumentModel.collection.find({ businessId: bId }).sort({ createdAt: -1, _id: -1 }).explain('executionStats');
    const expDocDate = await DocumentModel.collection
      .find({ businessId: bId, documentDate: { $type: 'string', $gt: '' } })
      .sort({ documentDate: -1, _id: -1 })
      .explain('executionStats');

    assert.equal(findPlanStage(expUpd.queryPlanner.winningPlan, 'IXSCAN'), true, 'Expected IXSCAN for updatedAt history');
    assert.equal(findPlanStage(expCr.queryPlanner.winningPlan, 'IXSCAN'), true, 'Expected IXSCAN for createdAt history');
    assert.equal(findPlanStage(expDocDate.queryPlanner.winningPlan, 'IXSCAN'), true, 'Expected IXSCAN for documentDate history');
  });
});
