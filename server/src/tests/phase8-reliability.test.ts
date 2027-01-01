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
import { Customer } from '../models/Customer';
import { Item } from '../models/Item';
import { Template } from '../models/Template';
import { DocumentModel } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { ActivityLog } from '../models/ActivityLog';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';
import { computeCanonicalFingerprint } from '../domain/documents/validation/canonicalFingerprint';
import { calculateChallanValuation } from '../domain/documents/calculation/calculateChallan';
import {
  createDefaultChallanConfig,
  createDefaultIndustrialInvoiceConfig,
  createDefaultInvoiceConfig,
  createDefaultQuotationConfig,
} from '../domain/rendering/templates/defaults/defaultConfigs';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase8_rel_strong_jwt_secret_at_least_32_characters';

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

function binaryParser(res: any, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}

function listFilesInUploads(): string[] {
  const uploadsDir = path.resolve(__dirname, '../../uploads');
  if (!fs.existsSync(uploadsDir)) return [];
  return fs.readdirSync(uploadsDir).sort();
}

describe('BillMitra V2 Phase 8 Final Reliability — CHALLAN_VAL_V1 Matrix (A–I)', () => {
  it('handles absent, explicit zero, positive, mixed, decimal ROUND_HALF_UP, large bounds, and invalid precision', () => {
    // A: all absent
    const a = calculateChallanValuation({ lines: [{ lineId: '1', quantity: '3' }, { lineId: '2', quantity: '4', declaredUnitValue: null }] });
    assert.equal(a.summary.valuationStatus, 'none');
    assert.equal(a.summary.totalDeclaredValuePaise, null);

    // B: all explicit zero
    const b = calculateChallanValuation({ lines: [{ lineId: '1', quantity: '3', declaredUnitValue: '0' }, { lineId: '2', quantity: '4', declaredUnitValue: '0.00' }] });
    assert.equal(b.summary.valuationStatus, 'complete');
    assert.equal(b.summary.valuedLineCount, 2);
    assert.equal(b.summary.totalDeclaredValuePaise, 0);

    // C: all positive
    const c = calculateChallanValuation({ lines: [{ lineId: '1', quantity: '2', declaredUnitValue: '100' }, { lineId: '2', quantity: '3', declaredUnitValue: '50' }] });
    assert.equal(c.summary.valuationStatus, 'complete');
    assert.equal(c.summary.totalDeclaredValuePaise, 35000);

    // D: mixed absent + zero + positive
    const d = calculateChallanValuation({
      lines: [
        { lineId: '1', quantity: '1', declaredUnitValue: null },
        { lineId: '2', quantity: '5', declaredUnitValue: '0' },
        { lineId: '3', quantity: '2', declaredUnitValue: '75.50' },
      ],
    });
    assert.equal(d.summary.valuationStatus, 'partial');
    assert.equal(d.summary.valuedLineCount, 2);
    assert.equal(d.summary.unvaluedLineCount, 1);
    assert.equal(d.summary.totalDeclaredValuePaise, 15100);

    // E: decimal qty x decimal declared unit value (3.125 * 123.4567 = 385.8021875 -> 38580 paise)
    const e = calculateChallanValuation({ lines: [{ lineId: '1', quantity: '3.125', declaredUnitValue: '123.4567' }] });
    assert.equal(e.lines[0].declaredLineValuePaise, 38580);

    // F: large allowed valuation
    const f = calculateChallanValuation({ lines: [{ lineId: '1', quantity: '1000', declaredUnitValue: '999999.99' }] });
    assert.equal(f.summary.totalDeclaredValuePaise, 99999999000);

    // I: invalid negative, excess decimal precision, scientific notation
    for (const bad of ['-1', '12.34567', '1e4', 'abc']) {
      assert.throws(() => calculateChallanValuation({ lines: [{ lineId: '1', quantity: '1', declaredUnitValue: bad }] }));
    }
    // Overflow beyond MAX_MONEY_PAISE
    assert.throws(() =>
      calculateChallanValuation({
        lines: [{ lineId: '1', quantity: '9999999', declaredUnitValue: '999999999' }],
      })
    );
  });
});

describe('BillMitra V2 Phase 8 Final Reliability — PATCH Type Guard, Legacy Idempotency, Valuation Transitions, Quotations & Security', () => {
  const testMongoUri = `mongodb://127.0.0.1:27017/billmitra_phase8_rel_test_${process.pid}_${Date.now()}`;
  let config: AppConfig;
  let app: any;
  let adminCookie = '';
  let ownerACookie = '';
  let ownerBCookie = '';
  let bizAId = '';
  let bizARev = 0;

  before(async () => {
    await mongoose.connect(testMongoUri);
    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      Customer.createIndexes(),
      Item.createIndexes(),
      Template.createIndexes(),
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
      Customer.deleteMany({}),
      Item.deleteMany({}),
      Template.deleteMany({}),
      DocumentModel.deleteMany({}),
      DocumentSequence.deleteMany({}),
      ActivityLog.deleteMany({}),
    ]);

    const admin = await createSuperAdminAccount({
      name: 'P8R Admin',
      email: 'p8r-admin@example.com',
      password: 'P8R Admin Strong Pass 01',
    });

    const bizA = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Apex Rel Mfg Pvt Ltd',
          tax: {
            gstin: '27AAPCR1234F1Z5',
            defaultTaxMode: 'gst',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['0', '5', '12', '18', '28'],
          },
          address: { line1: 'Plot 9', city: 'Pune', state: 'Maharashtra', stateCode: '27', pinCode: '411018' },
        },
        owner: { name: 'Apex Owner', email: 'p8r-a@example.com', temporaryPassword: 'P8R Owner A Temp Pass 01' },
        showCompanyProfile: false, // Verify hidden profile never blocks drafts!
      },
      'p8r-biz-a'
    );
    bizAId = bizA.business.id;
    bizARev = bizA.business.revision;

    await provisionBusiness(
      admin.id,
      {
        company: { name: 'Beta Rel Co' },
        owner: { name: 'Beta Owner', email: 'p8r-b@example.com', temporaryPassword: 'P8R Owner B Temp Pass 01' },
        showCompanyProfile: true,
      },
      'p8r-biz-b'
    );

    adminCookie = await loginCookie(app, 'p8r-admin@example.com', 'P8R Admin Strong Pass 01', config.cookieName);
    ownerACookie = await activateOwnerCookie(app, 'p8r-a@example.com', 'P8R Owner A Temp Pass 01', 'P8R Owner A Strong 002', config.cookieName);
    ownerBCookie = await activateOwnerCookie(app, 'p8r-b@example.com', 'P8R Owner B Temp Pass 01', 'P8R Owner B Strong 002', config.cookieName);

    for (const [docType, cfg, name] of [
      ['invoice', createDefaultInvoiceConfig(), 'P8R Invoice'],
      ['quotation', createDefaultQuotationConfig(), 'P8R Quotation'],
      ['challan', createDefaultChallanConfig(), 'P8R Challan'],
    ] as const) {
      const c = await request(app).post('/api/v2/admin/templates').set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', adminCookie).send({ name, config: cfg });
      assert.equal(c.status, 201);
      const p = await request(app).post(`/api/v2/admin/templates/${c.body.template.id}/publish`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', adminCookie).send({ expectedRevision: 0 });
      assert.equal(p.status, 200);
      const a = await request(app).put(`/api/v2/admin/businesses/${bizAId}/templates/${docType}`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', adminCookie).send({ templateId: p.body.template.id, expectedRevision: bizARev });
      assert.equal(a.status, 200);
      bizARev = a.body.revision;
    }
  });

  it('replays pre-Phase-8 invoice fingerprints (without typeDetails) while blocking changed payloads and cross-type key reuse', async () => {
    // Simulate a Phase 7 invoice document persisted WITHOUT `typeDetails` in its fingerprint hash.
    const legacyInput = {
      type: 'invoice',
      taxMode: 'non_gst',
      placeOfSupplyCode: '',
      customerId: null,
      lines: [],
      terms: 'Legacy terms',
      notes: 'Legacy note',
    };
    const legacyHash = computeCanonicalFingerprint(legacyInput);
    const createdBy = await User.findOne({ email: 'p8r-a@example.com' }).select('_id').lean();
    assert.ok(createdBy);

    const legacyDoc = await DocumentModel.create({
      businessId: new mongoose.Types.ObjectId(bizAId),
      createdByUserId: createdBy._id,
      schemaVersion: 1,
      calculationVersion: 'INR_LINE_V1',
      type: 'invoice',
      status: 'draft',
      revision: 0,
      customerId: null,
      customerSnapshot: {
        name: '', contactPerson: '', phone: '', whatsapp: '', email: '', gstin: '', pan: '',
        billingAddress: { line1: '', line2: '', city: '', state: '', stateCode: '', pinCode: '' },
        shippingAddress: { line1: '', line2: '', city: '', state: '', stateCode: '', pinCode: '' },
      },
      issuerSnapshot: null,
      taxContext: { taxMode: 'non_gst', supplierStateCode: '', placeOfSupplyCode: '', supplyKind: null },
      lines: [],
      totals: {
        grossAmountPaise: 0, discountAmountPaise: 0, taxableAmountPaise: 0, nonTaxableAmountPaise: 0,
        cgstPaise: 0, sgstPaise: 0, utgstPaise: 0, igstPaise: 0, totalTaxPaise: 0,
        roundingAdjustmentPaise: 0, grandTotalPaise: 0, hasMixedPriceBasis: false,
      },
      typeDetails: {},
      terms: 'Legacy terms',
      notes: 'Legacy note',
      createIdempotencyKey: 'legacy-p7-key-001',
      createRequestFingerprint: legacyHash,
    });

    // Exact replay MUST return 200 replayed: true with the legacy invoice ID!
    const replay = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'legacy-p7-key-001')
      .set('Cookie', ownerACookie)
      .send(legacyInput);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.replayed, true);
    assert.equal(replay.body.document.id, legacyDoc._id.toString());

    // Changed invoice payload MUST conflict (409)
    const changed = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'legacy-p7-key-001')
      .set('Cookie', ownerACookie)
      .send({ ...legacyInput, notes: 'Mutated note' });
    assert.equal(changed.status, 409);
    assert.equal(changed.body.code, 'IDEMPOTENCY_CONFLICT');

    // Cross-type reuse for quotation and challan MUST conflict (409)
    for (const otherType of ['quotation', 'challan']) {
      const cross = await request(app)
        .post('/api/v2/documents')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Idempotency-Key', 'legacy-p7-key-001')
        .set('Cookie', ownerACookie)
        .send({ ...legacyInput, type: otherType });
      assert.equal(cross.status, 409, `Expected 409 for cross-type ${otherType}`);
      assert.equal(cross.body.code, 'IDEMPOTENCY_CONFLICT');
    }

    // Concurrent identical quotation creates yield exactly 1 document ([200, 201])
    const qtPayload = { type: 'quotation', taxMode: 'non_gst', lines: [{ itemType: 'product', name: 'Pipe', quantity: '2', unitRate: '50' }] };
    const [q1, q2] = await Promise.all([
      request(app).post('/api/v2/documents').set('Origin', TEST_ORIGIN).set(CSRF).set('Idempotency-Key', 'conc-qt-key-001').set('Cookie', ownerACookie).send(qtPayload),
      request(app).post('/api/v2/documents').set('Origin', TEST_ORIGIN).set(CSRF).set('Idempotency-Key', 'conc-qt-key-001').set('Cookie', ownerACookie).send(qtPayload),
    ]);
    assert.deepEqual([q1.status, q2.status].sort(), [200, 201]);
    assert.equal(q1.body.document.id, q2.body.document.id);
    // Quotation key reused for challan MUST conflict
    const qtToDc = await request(app).post('/api/v2/documents').set('Origin', TEST_ORIGIN).set(CSRF).set('Idempotency-Key', 'conc-qt-key-001').set('Cookie', ownerACookie).send({ type: 'challan', taxMode: 'non_gst', lines: [] });
    assert.equal(qtToDc.status, 409);
  });

  it('enforces PATCH ?type= mismatch (404), partial typeDetails merge & explicit clear, challan valuation clearing/adding (G/H/J), and post-delete duplicate recovery', async () => {
    // Create quotation with full metadata
    const qtRes = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'quotation',
        taxMode: 'gst',
        placeOfSupplyCode: '24', // Inter-state IGST (27 -> 24)
        typeDetails: { validityDate: '2027-02-01', referenceNumber: 'RFQ-10', deliveryLeadTime: '10 days' },
        lines: [
          { lineId: 'q1', itemType: 'product', name: 'Rotor', quantity: '2', unitRate: '1180', priceIncludesGst: true, taxClassification: 'taxable', gstRate: '18', discount: { type: 'fixed', value: '100' } },
        ],
      });
    assert.equal(qtRes.status, 201);
    assert.equal(qtRes.body.document.taxContext.supplyKind, 'inter_state_igst');
    assert.ok(qtRes.body.document.totals.igstPaise > 0);
    const qtId = qtRes.body.document.id;

    // Cross-type PATCH returns 404!
    assert.equal(
      (await request(app).patch(`/api/v2/documents/${qtId}?type=challan`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie).send({ expectedRevision: 0, notes: 'Wrong type' })).status,
      404
    );

    // Partial typeDetails PATCH updates referenceNumber ONLY — preserves validityDate & deliveryLeadTime!
    const partialQt = await request(app)
      .patch(`/api/v2/documents/${qtId}?type=quotation`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 0, typeDetails: { referenceNumber: 'RFQ-11' } });
    assert.equal(partialQt.status, 200);
    assert.equal(partialQt.body.document.typeDetails.referenceNumber, 'RFQ-11');
    assert.equal(partialQt.body.document.typeDetails.validityDate, '2027-02-01');
    assert.equal(partialQt.body.document.typeDetails.deliveryLeadTime, '10 days');

    // Explicit clear removes ONLY validityDate
    const clearQt = await request(app)
      .patch(`/api/v2/documents/${qtId}?type=quotation`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 1, typeDetails: { validityDate: '' } });
    assert.equal(clearQt.status, 200);
    assert.equal(clearQt.body.document.typeDetails.validityDate, '');
    assert.equal(clearQt.body.document.typeDetails.referenceNumber, 'RFQ-11');

    // UTGST (04) and length limit (2001 chars rejected)
    assert.equal(
      (await request(app).post('/api/v2/documents').set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie).send({ type: 'quotation', taxMode: 'non_gst', notes: 'x'.repeat(2001), lines: [] })).status,
      400
    );

    // Challan valuation transitions: start valued (complete) -> G clear to null (none) -> H add partial -> J duplicate + post-delete recovery
    const dcCreate = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'challan',
        taxMode: 'non_gst',
        typeDetails: { movementPurpose: 'job_work', vehicleNumber: 'MH12ZZ9999', dispatchDate: '2026-12-29' },
        lines: [{ lineId: 'd1', itemType: 'job_work', name: 'Bush', quantity: '2', declaredUnitValue: '500' }],
      });
    assert.equal(dcCreate.status, 201);
    const dcId = dcCreate.body.document.id;
    assert.equal(dcCreate.body.document.typeDetails.valuationStatus, 'complete');
    assert.equal(dcCreate.body.document.typeDetails.totalDeclaredValuePaise, 100000);

    // G: clear declaredUnitValue -> status becomes 'none', totalDeclaredValuePaise becomes null (zero stale totals!)
    const cleared = await request(app)
      .patch(`/api/v2/documents/${dcId}?type=challan`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 0, lines: [{ lineId: 'd1', itemType: 'job_work', name: 'Bush', quantity: '2', declaredUnitValue: null }] });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.document.typeDetails.valuationStatus, 'none');
    assert.equal(cleared.body.document.typeDetails.totalDeclaredValuePaise, null);
    assert.equal(cleared.body.document.typeDetails.vehicleNumber, 'MH12ZZ9999'); // preserved!

    // H: add declaredUnitValue to one of two lines -> status becomes 'partial'
    const partial = await request(app)
      .patch(`/api/v2/documents/${dcId}?type=challan`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        expectedRevision: 1,
        lines: [
          { lineId: 'd1', itemType: 'job_work', name: 'Bush', quantity: '2', declaredUnitValue: '250' },
          { lineId: 'd2', itemType: 'product', name: 'Washer', quantity: '4', declaredUnitValue: null },
        ],
      });
    assert.equal(partial.status, 200);
    assert.equal(partial.body.document.typeDetails.valuationStatus, 'partial');
    assert.equal(partial.body.document.typeDetails.valuedLineCount, 1);
    assert.equal(partial.body.document.typeDetails.unvaluedLineCount, 1);
    assert.equal(partial.body.document.typeDetails.totalDeclaredValuePaise, 50000);

    // Cross-type PATCH without matching type returns 404
    assert.equal(
      (await request(app).patch(`/api/v2/documents/${dcId}?type=invoice`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie).send({ expectedRevision: 2, notes: 'bad' })).status,
      404
    );
    // Omitting ?type= still enforces stored challan type rules (GST rejected 400!)
    assert.equal(
      (await request(app).patch(`/api/v2/documents/${dcId}`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie).send({ expectedRevision: 2, taxMode: 'gst' })).status,
      400
    );

    // J: Duplicate partially valued challan, delete source, retry duplicate key -> recovers duplicate!
    const dup = await request(app)
      .post(`/api/v2/documents/${dcId}/duplicate?type=challan`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p8r-dc-dup-rec')
      .set('Cookie', ownerACookie);
    assert.equal(dup.status, 201);
    assert.equal(dup.body.document.typeDetails.valuationStatus, 'partial');

    assert.equal(
      (await request(app).delete(`/api/v2/documents/${dcId}?expectedRevision=2&type=challan`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie)).status,
      204
    );

    const recoverDup = await request(app)
      .post(`/api/v2/documents/${dcId}/duplicate?type=challan`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p8r-dc-dup-rec')
      .set('Cookie', ownerACookie);
    assert.equal(recoverDup.status, 200);
    assert.equal(recoverDup.body.replayed, true);
    assert.equal(recoverDup.body.document.id, dup.body.document.id);
  });

  it('rejects code-only industrial-invoice for quotation/challan, enforces no-store PDFs, suspended denial, zero uploads, and zero sequences', async () => {
    const uploadsBefore = listFilesInUploads();

    // industrial-invoice code renderer is strictly invoice-only!
    for (const badType of ['quotation', 'challan'] as const) {
      const r = await request(app)
        .post('/api/v2/admin/templates')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({
          name: `Bad Code ${badType}`,
          sourceKind: 'code_renderer',
          config: { ...createDefaultIndustrialInvoiceConfig(), documentType: badType },
        });
      assert.equal(r.status, 400);
      assert.equal(r.body.code, 'UNSUPPORTED_DOCUMENT_TYPE');
    }

    // Create zero-valued challan & non-GST quotation drafts and preview both (hidden profile does NOT block!)
    const zeroDc = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'challan',
        taxMode: 'non_gst',
        lines: [{ lineId: 'z1', itemType: 'product', name: 'Sample', quantity: '2', declaredUnitValue: '0' }],
      });
    assert.equal(zeroDc.status, 201);
    const dcPrev = await request(app)
      .get(`/api/v2/documents/${zeroDc.body.document.id}/preview?expectedRevision=0&type=challan`)
      .set('Cookie', ownerACookie)
      .buffer(true)
      .parse(binaryParser);
    assert.equal(dcPrev.status, 200);
    assert.equal(dcPrev.headers['cache-control'], 'private, no-store');
    assert.equal(dcPrev.headers['x-billmitra-document-type'], 'challan');
    assert.equal(dcPrev.body.subarray(0, 5).toString('ascii'), '%PDF-');

    const nonGstQt = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'quotation',
        taxMode: 'non_gst',
        placeOfSupplyCode: '27',
        lines: [{ lineId: 'q1', itemType: 'product', name: 'Bracket', quantity: '1', unitRate: '500' }],
      });
    assert.equal(nonGstQt.status, 201);
    const qtPrev = await request(app)
      .get(`/api/v2/documents/${nonGstQt.body.document.id}/preview?expectedRevision=0&type=quotation`)
      .set('Cookie', ownerACookie)
      .buffer(true)
      .parse(binaryParser);
    assert.equal(qtPrev.status, 200);
    assert.equal(qtPrev.headers['cache-control'], 'private, no-store');
    assert.equal(qtPrev.headers['x-billmitra-document-type'], 'quotation');
    assert.equal(qtPrev.body.subarray(0, 5).toString('ascii'), '%PDF-');

    // Verify invoice preview still works cleanly after declarativeRenderer.ts tax-summary change
    const inv = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'invoice',
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        lines: [{ lineId: 'i1', itemType: 'product', name: 'Valve', quantity: '1', unitRate: '1000', taxClassification: 'taxable', gstRate: '18' }],
      });
    assert.equal(inv.status, 201);
    const invPrev = await request(app)
      .get(`/api/v2/documents/${inv.body.document.id}/preview?expectedRevision=0&type=invoice`)
      .set('Cookie', ownerACookie)
      .buffer(true)
      .parse(binaryParser);
    assert.equal(invPrev.status, 200);
    assert.equal(invPrev.headers['x-billmitra-document-type'], 'invoice');

    // Zero sequence consumption & zero files persisted!
    assert.equal(await DocumentSequence.countDocuments({}), 0);
    assert.deepEqual(listFilesInUploads(), uploadsBefore);

    // Owner B cannot list Owner A documents
    const bList = await request(app).get('/api/v2/documents?type=quotation').set('Cookie', ownerBCookie);
    assert.equal(bList.status, 200);
    assert.equal(bList.body.items.length, 0);

    // Suspend Business A via Admin API -> quotation/challan APIs immediately denied!
    const susp = await request(app)
      .patch(`/api/v2/admin/businesses/${bizAId}/status`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ status: 'suspended', expectedRevision: bizARev });
    assert.equal(susp.status, 200);
    assert.equal((await request(app).get('/api/v2/documents?type=quotation').set('Cookie', ownerACookie)).status, 403);
    assert.equal((await request(app).get('/api/v2/documents?type=challan').set('Cookie', ownerACookie)).status, 403);
  });
});
