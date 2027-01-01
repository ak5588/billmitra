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
import { calculateChallanValuation } from '../domain/documents/calculation/calculateChallan';
import {
  createDefaultChallanConfig,
  createDefaultInvoiceConfig,
  createDefaultQuotationConfig,
} from '../domain/rendering/templates/defaults/defaultConfigs';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase8_test_strong_jwt_secret_at_least_32_characters';

function buildSafeTestMongoUri(): string {
  return `mongodb://127.0.0.1:27017/billmitra_phase8_test_${process.pid}_${Date.now()}`;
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

describe('BillMitra V2 Phase 8 — Pure Challan Valuation Engine (CHALLAN_VAL_V1)', () => {
  it('distinguishes missing declared value from explicit zero and reports none/partial/complete accurately', () => {
    const empty = calculateChallanValuation({ lines: [] });
    assert.equal(empty.calculationVersion, 'CHALLAN_VAL_V1');
    assert.equal(empty.summary.valuationStatus, 'none');
    assert.equal(empty.summary.totalDeclaredValuePaise, null);

    const qtyOnly = calculateChallanValuation({
      lines: [
        { lineId: 'l1', quantity: '10', declaredUnitValue: null },
        { lineId: 'l2', quantity: '5', declaredUnitValue: '' },
        { lineId: 'l3', quantity: '2' },
      ],
    });
    assert.equal(qtyOnly.summary.valuationStatus, 'none');
    assert.equal(qtyOnly.summary.valuedLineCount, 0);
    assert.equal(qtyOnly.summary.unvaluedLineCount, 3);
    assert.equal(qtyOnly.summary.totalDeclaredValuePaise, null);
    assert.equal(qtyOnly.lines[0].declaredLineValuePaise, null);

    const explicitZero = calculateChallanValuation({
      lines: [{ lineId: 'z1', quantity: '4', declaredUnitValue: '0' }],
    });
    assert.equal(explicitZero.summary.valuationStatus, 'complete');
    assert.equal(explicitZero.summary.valuedLineCount, 1);
    assert.equal(explicitZero.summary.unvaluedLineCount, 0);
    assert.equal(explicitZero.summary.totalDeclaredValuePaise, 0);
    assert.equal(explicitZero.lines[0].declaredLineValuePaise, 0);

    const mixedZeroAndMissing = calculateChallanValuation({
      lines: [
        { lineId: 'z1', quantity: '4', declaredUnitValue: '0' },
        { lineId: 'm1', quantity: '2', declaredUnitValue: null },
      ],
    });
    assert.equal(mixedZeroAndMissing.summary.valuationStatus, 'partial');
    assert.equal(mixedZeroAndMissing.summary.valuedLineCount, 1);
    assert.equal(mixedZeroAndMissing.summary.unvaluedLineCount, 1);
    assert.equal(mixedZeroAndMissing.summary.totalDeclaredValuePaise, 0);

    const partial = calculateChallanValuation({
      lines: [
        { lineId: 'p1', quantity: '2.5', declaredUnitValue: '100.335' }, // 250.8375 -> 25084 paise
        { lineId: 'p2', quantity: '3', declaredUnitValue: null },
      ],
    });
    assert.equal(partial.summary.valuationStatus, 'partial');
    assert.equal(partial.lines[0].declaredLineValuePaise, 25084);
    assert.equal(partial.lines[1].declaredLineValuePaise, null);
    assert.equal(partial.summary.totalDeclaredValuePaise, 25084);

    const complete = calculateChallanValuation({
      lines: [
        { lineId: 'c1', quantity: '2', declaredUnitValue: '150.25' },
        { lineId: 'c2', quantity: '3.5', declaredUnitValue: '200' },
      ],
    });
    assert.equal(complete.summary.valuationStatus, 'complete');
    assert.equal(complete.summary.valuedLineCount, 2);
    assert.equal(complete.summary.unvaluedLineCount, 0);
    assert.equal(complete.summary.totalDeclaredValuePaise, 30050 + 70000);
  });
});

describe('BillMitra V2 Phase 8 — Quotations, Delivery Challans, Templates, Isolation & Issuance Safety', () => {
  const testMongoUri = buildSafeTestMongoUri();
  let config: AppConfig;
  let app: any;
  let adminCookie = '';
  let ownerACookie = '';
  let ownerBCookie = '';
  let businessAId = '';
  let bizARev = 0;

  let invTplId = '';
  let qtTplId = '';
  let dcTplId = '';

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
      name: 'P8 Admin',
      email: 'p8-admin@example.com',
      password: 'P8 Admin Strong Pass 01',
    });

    const bizA = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Delta Engineering Pvt Ltd',
          tax: {
            gstin: '27AAPCD1234F1Z5',
            defaultTaxMode: 'gst',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['0', '5', '12', '18', '28'],
          },
          address: {
            line1: 'Plot 12, Bhosari MIDC',
            city: 'Pune',
            state: 'Maharashtra',
            stateCode: '27',
            pinCode: '411026',
          },
        },
        owner: {
          name: 'Delta Owner',
          email: 'p8-owner-a@example.com',
          temporaryPassword: 'P8 Owner A Temp Pass 01',
        },
        showCompanyProfile: true,
      },
      'p8-biz-a'
    );
    businessAId = bizA.business.id;
    bizARev = bizA.business.revision;

    await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Echo Fabricators',
          tax: {
            defaultTaxMode: 'non_gst',
            registrationCategory: 'unregistered',
            permittedTaxModes: ['non_gst'],
          },
        },
        owner: {
          name: 'Echo Owner',
          email: 'p8-owner-b@example.com',
          temporaryPassword: 'P8 Owner B Temp Pass 01',
        },
        showCompanyProfile: true,
      },
      'p8-biz-b'
    );

    adminCookie = await loginCookie(app, 'p8-admin@example.com', 'P8 Admin Strong Pass 01', config.cookieName);
    ownerACookie = await activateOwnerCookie(
      app,
      'p8-owner-a@example.com',
      'P8 Owner A Temp Pass 01',
      'P8 Owner A Strong Pass 02',
      config.cookieName
    );
    ownerBCookie = await activateOwnerCookie(
      app,
      'p8-owner-b@example.com',
      'P8 Owner B Temp Pass 01',
      'P8 Owner B Strong Pass 02',
      config.cookieName
    );

    // Publish & assign templates for all 3 document types
    for (const [docType, cfg, name] of [
      ['invoice', createDefaultInvoiceConfig(), 'P8 Invoice Std'],
      ['quotation', createDefaultQuotationConfig(), 'P8 Quotation Std'],
      ['challan', createDefaultChallanConfig(), 'P8 Challan Std'],
    ] as const) {
      const c = await request(app)
        .post('/api/v2/admin/templates')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ name, config: cfg });
      assert.equal(c.status, 201);
      const p = await request(app)
        .post(`/api/v2/admin/templates/${c.body.template.id}/publish`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ expectedRevision: 0 });
      assert.equal(p.status, 200);
      const a = await request(app)
        .put(`/api/v2/admin/businesses/${businessAId}/templates/${docType}`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ templateId: p.body.template.id, expectedRevision: bizARev });
      assert.equal(a.status, 200);
      bizARev = a.body.revision;
      if (docType === 'invoice') invTplId = p.body.template.id;
      if (docType === 'quotation') qtTplId = p.body.template.id;
      if (docType === 'challan') dcTplId = p.body.template.id;
    }
  });

  it('supports quotation GST/non-GST drafts, typeDetails validation, DB-filtered lists, duplicate replay, PDF preview, and safe delete', async () => {
    const uploadsBefore = listFilesInUploads();

    // Config reports templateAssigned & realIssuanceEnabled: false
    const cfgRes = await request(app)
      .get('/api/v2/documents/config?type=quotation')
      .set('Cookie', ownerACookie);
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.body.capabilities.templateAssigned, true);
    assert.equal(cfgRes.body.capabilities.quotationTemplateAssigned, true);
    assert.equal(cfgRes.body.capabilities.realIssuanceEnabled, false);

    // Reject invalid validityDate
    const badDate = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'quotation',
        taxMode: 'non_gst',
        typeDetails: { validityDate: '2026-13-45' },
        lines: [],
      });
    assert.equal(badDate.status, 400);

    // Reject challan-only declaredUnitValue on quotation
    const badDecl = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'quotation',
        taxMode: 'non_gst',
        lines: [{ lineId: 'q1', name: 'Bad Line', quantity: '1', declaredUnitValue: '50' }],
      });
    assert.equal(badDecl.status, 400);

    // Reject challan-only movementPurpose on quotation
    const badMeta = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'quotation',
        taxMode: 'non_gst',
        typeDetails: { movementPurpose: 'job_work' },
        lines: [],
      });
    assert.equal(badMeta.status, 400);

    // Create GST quotation with discount & typeDetails
    const calcRes = await request(app)
      .post('/api/v2/documents/calculate')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'quotation',
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        lines: [
          {
            lineId: 'l1',
            itemType: 'product',
            name: 'Precision Gear',
            unit: 'PCS',
            hsnSacCode: '8483',
            quantity: '2',
            unitRate: '1000',
            taxClassification: 'taxable',
            gstRate: '18',
            priceIncludesGst: false,
            discount: { type: 'percentage', value: '10' },
          },
        ],
      });
    assert.equal(calcRes.status, 200);
    assert.equal(calcRes.body.totals.grossAmountPaise, 200000);
    assert.equal(calcRes.body.totals.discountAmountPaise, 20000);
    assert.equal(calcRes.body.totals.taxableAmountPaise, 180000);
    assert.equal(calcRes.body.totals.totalTaxPaise, 32400);
    assert.equal(calcRes.body.totals.grandTotalPaise, 212400);

    const createQt = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p8-qt-key-001')
      .set('Cookie', ownerACookie)
      .send({
        type: 'quotation',
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        customerSnapshot: { name: 'Kirloskar Test Buyer', phone: '9822001122' },
        typeDetails: {
          validityDate: '2027-01-15',
          referenceNumber: 'RFQ-2026-88',
          deliveryLeadTime: '2 weeks from PO',
        },
        terms: '50% advance with PO',
        notes: 'Valid subject to stock',
        lines: [
          {
            lineId: 'l1',
            itemType: 'product',
            name: 'Precision Gear',
            unit: 'PCS',
            hsnSacCode: '8483',
            quantity: '2',
            unitRate: '1000',
            taxClassification: 'taxable',
            gstRate: '18',
            priceIncludesGst: false,
            discount: { type: 'percentage', value: '10' },
          },
        ],
      });
    assert.equal(createQt.status, 201);
    const qt = createQt.body.document;
    assert.equal(qt.type, 'quotation');
    assert.equal(qt.documentNumber, null);
    assert.equal(qt.totals.grandTotalPaise, 212400);
    assert.equal(qt.typeDetails.validityDate, '2027-01-15');
    assert.equal(qt.typeDetails.referenceNumber, 'RFQ-2026-88');

    // Cross-type Idempotency-Key reuse rejected with 409!
    const crossKey = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p8-qt-key-001')
      .set('Cookie', ownerACookie)
      .send({ type: 'invoice', taxMode: 'gst', placeOfSupplyCode: '27', lines: [] });
    assert.equal(crossKey.status, 409);
    assert.equal(crossKey.body.code, 'IDEMPOTENCY_CONFLICT');

    // Create one invoice & one challan so list filtering is proven
    await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ type: 'invoice', taxMode: 'non_gst', customerSnapshot: { name: 'Inv Only' }, lines: [] });
    await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ type: 'challan', taxMode: 'non_gst', customerSnapshot: { name: 'DC Only' }, lines: [] });

    const qtList = await request(app).get('/api/v2/documents?type=quotation').set('Cookie', ownerACookie);
    assert.equal(qtList.status, 200);
    assert.equal(qtList.body.items.length, 1);
    assert.equal(qtList.body.items[0].customerName, 'Kirloskar Test Buyer');

    const invList = await request(app).get('/api/v2/documents').set('Cookie', ownerACookie);
    assert.equal(invList.status, 200);
    assert.equal(invList.body.items.length, 1);
    assert.equal(invList.body.items[0].customerName, 'Inv Only');

    // Partial update & stale revision check
    const stale = await request(app)
      .patch(`/api/v2/documents/${qt.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 99, notes: 'Stale' });
    assert.equal(stale.status, 409);

    const upd = await request(app)
      .patch(`/api/v2/documents/${qt.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 0, notes: 'Updated quotation note' });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.document.revision, 1);
    assert.equal(upd.body.document.typeDetails.referenceNumber, 'RFQ-2026-88');

    // Duplicate w/ idempotency replay
    const dup1 = await request(app)
      .post(`/api/v2/documents/${qt.id}/duplicate?type=quotation`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p8-qt-dup-001')
      .set('Cookie', ownerACookie);
    assert.equal(dup1.status, 201);
    assert.equal(dup1.body.document.type, 'quotation');
    assert.equal(dup1.body.document.typeDetails.validityDate, '2027-01-15');
    assert.equal(dup1.body.document.totals.grandTotalPaise, 212400);

    const dupReplay = await request(app)
      .post(`/api/v2/documents/${qt.id}/duplicate?type=quotation`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p8-qt-dup-001')
      .set('Cookie', ownerACookie);
    assert.equal(dupReplay.status, 200);
    assert.equal(dupReplay.body.replayed, true);
    assert.equal(dupReplay.body.document.id, dup1.body.document.id);

    // PDF draft preview uses assigned quotation template without persisting PDF
    const prev = await request(app)
      .get(`/api/v2/documents/${qt.id}/preview?expectedRevision=1&type=quotation`)
      .set('Cookie', ownerACookie)
      .buffer(true)
      .parse(binaryParser);
    assert.equal(prev.status, 200);
    assert.equal(prev.headers['content-type'], 'application/pdf');
    assert.equal(prev.headers['x-billmitra-draft-preview'], '1');
    assert.equal(prev.headers['x-billmitra-document-type'], 'quotation');
    assert.equal(prev.body.subarray(0, 5).toString('ascii'), '%PDF-');

    // Cross-type delete returns 404; matching type deletes cleanly
    const badDel = await request(app)
      .delete(`/api/v2/documents/${dup1.body.document.id}?expectedRevision=0&type=invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie);
    assert.equal(badDel.status, 404);

    const okDel = await request(app)
      .delete(`/api/v2/documents/${dup1.body.document.id}?expectedRevision=0&type=quotation`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie);
    assert.equal(okDel.status, 204);

    assert.deepEqual(listFilesInUploads(), uploadsBefore);
  });

  it('supports quantity-first delivery challans, optional/partial/zero declared valuation, strict GST/discount rejection, duplicate, and PDF preview', async () => {
    const uploadsBefore = listFilesInUploads();

    // Reject invoice GST/discount/taxMode fields on challans
    for (const [label, body] of [
      ['taxMode gst', { type: 'challan', taxMode: 'gst', placeOfSupplyCode: '27', lines: [] }],
      [
        'line gstRate',
        {
          type: 'challan',
          taxMode: 'non_gst',
          lines: [{ lineId: 'c1', name: 'Shaft', quantity: '1', gstRate: '18' }],
        },
      ],
      [
        'line priceIncludesGst',
        {
          type: 'challan',
          taxMode: 'non_gst',
          lines: [{ lineId: 'c1', name: 'Shaft', quantity: '1', priceIncludesGst: true }],
        },
      ],
      [
        'line discount',
        {
          type: 'challan',
          taxMode: 'non_gst',
          lines: [
            {
              lineId: 'c1',
              name: 'Shaft',
              quantity: '1',
              discount: { type: 'percentage', value: '5' },
            },
          ],
        },
      ],
      [
        'quotation validityDate',
        {
          type: 'challan',
          taxMode: 'non_gst',
          typeDetails: { validityDate: '2027-01-01' },
          lines: [],
        },
      ],
    ] as const) {
      const r = await request(app)
        .post('/api/v2/documents')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', ownerACookie)
        .send(body);
      assert.equal(r.status, 400, `Expected 400 for challan rejection: ${label}`);
    }

    // Reject declaredUnitValue on invoice
    const invWithDecl = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'invoice',
        taxMode: 'non_gst',
        lines: [{ lineId: 'i1', name: 'Part', quantity: '1', unitRate: '10', declaredUnitValue: '10' }],
      });
    assert.equal(invWithDecl.status, 400);

    // 1. Quantity-only challan
    const qtyChallan = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p8-dc-key-001')
      .set('Cookie', ownerACookie)
      .send({
        type: 'challan',
        taxMode: 'non_gst',
        customerSnapshot: {
          name: 'Apex Heat Treatment',
          shippingAddress: { line1: 'Plot 44, Chakan', city: 'Pune', state: 'Maharashtra', pinCode: '410501' },
        },
        typeDetails: {
          movementPurpose: 'job_work',
          dispatchDate: '2026-12-30',
          referenceNumber: 'JW-401',
          transporterName: 'Shree Cargo',
          vehicleNumber: 'MH12AB1234',
          transportReference: 'LR-9988',
        },
        lines: [
          { lineId: 'dc-1', itemType: 'job_work', name: 'Hardened Pin', unit: 'NOS', quantity: '25' },
        ],
      });
    assert.equal(qtyChallan.status, 201);
    const dc = qtyChallan.body.document;
    assert.equal(dc.type, 'challan');
    assert.equal(dc.calculationVersion, 'CHALLAN_VAL_V1');
    assert.equal(dc.typeDetails.valuationStatus, 'none');
    assert.equal(dc.typeDetails.totalDeclaredValuePaise, null);
    assert.equal(dc.lines[0].declaredUnitValue, null);
    assert.equal(dc.lines[0].declaredLineValuePaise, null);

    // Reject PATCH trying to switch challan to GST
    const patchGst = await request(app)
      .patch(`/api/v2/documents/${dc.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 0, taxMode: 'gst' });
    assert.equal(patchGst.status, 400);

    // 2. Update to partial valuation (one explicit 0, one valued, one missing)
    const partialRes = await request(app)
      .patch(`/api/v2/documents/${dc.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        expectedRevision: 0,
        lines: [
          { lineId: 'dc-1', itemType: 'job_work', name: 'Hardened Pin', unit: 'NOS', quantity: '10', declaredUnitValue: '150.50' },
          { lineId: 'dc-2', itemType: 'product', name: 'Returnable Tray', unit: 'NOS', quantity: '2', declaredUnitValue: '0' },
          { lineId: 'dc-3', itemType: 'product', name: 'Sample Bolt', unit: 'NOS', quantity: '5', declaredUnitValue: null },
        ],
      });
    assert.equal(partialRes.status, 200);
    assert.equal(partialRes.body.document.revision, 1);
    assert.equal(partialRes.body.document.typeDetails.valuationStatus, 'partial');
    assert.equal(partialRes.body.document.typeDetails.valuedLineCount, 2);
    assert.equal(partialRes.body.document.typeDetails.unvaluedLineCount, 1);
    assert.equal(partialRes.body.document.typeDetails.totalDeclaredValuePaise, 150500);
    assert.equal(partialRes.body.document.lines[1].declaredLineValuePaise, 0);
    assert.equal(partialRes.body.document.lines[2].declaredLineValuePaise, null);

    // 3. Partial PATCH touching only notes preserves lines, valuation summary, and typeDetails!
    const noteOnly = await request(app)
      .patch(`/api/v2/documents/${dc.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 1, notes: 'Handle with care' });
    assert.equal(noteOnly.status, 200);
    assert.equal(noteOnly.body.document.notes, 'Handle with care');
    assert.equal(noteOnly.body.document.typeDetails.valuationStatus, 'partial');
    assert.equal(noteOnly.body.document.typeDetails.totalDeclaredValuePaise, 150500);
    assert.equal(noteOnly.body.document.typeDetails.vehicleNumber, 'MH12AB1234');

    // List returns honest valuation summary in typeDetails and grandTotalPaise === 0
    const dcList = await request(app).get('/api/v2/documents?type=challan').set('Cookie', ownerACookie);
    assert.equal(dcList.status, 200);
    assert.equal(dcList.body.items.length, 1);
    assert.equal(dcList.body.items[0].grandTotalPaise, 0);
    assert.equal(dcList.body.items[0].typeDetails.valuationStatus, 'partial');

    // Duplicate preserves transport metadata & null vs '0' declaredUnitValue
    const dupDc = await request(app)
      .post(`/api/v2/documents/${dc.id}/duplicate?type=challan`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p8-dc-dup-001')
      .set('Cookie', ownerACookie);
    assert.equal(dupDc.status, 201);
    assert.equal(dupDc.body.document.typeDetails.vehicleNumber, 'MH12AB1234');
    assert.equal(dupDc.body.document.typeDetails.valuationStatus, 'partial');
    assert.equal(dupDc.body.document.lines[1].declaredLineValuePaise, 0);
    assert.equal(dupDc.body.document.lines[2].declaredLineValuePaise, null);

    // PDF preview renders cleanly via assigned challan template
    const prev = await request(app)
      .get(`/api/v2/documents/${dc.id}/preview?expectedRevision=2&type=challan`)
      .set('Cookie', ownerACookie)
      .buffer(true)
      .parse(binaryParser);
    assert.equal(prev.status, 200);
    assert.equal(prev.headers['content-type'], 'application/pdf');
    assert.equal(prev.headers['x-billmitra-document-type'], 'challan');
    assert.equal(prev.body.subarray(0, 5).toString('ascii'), '%PDF-');

    assert.deepEqual(listFilesInUploads(), uploadsBefore);
  });

  it('enforces cross-tenant/cross-type isolation, Super Admin denial, independent sequences, and REAL_ISSUANCE_DISABLED across all 3 types', async () => {
    const docs: Record<string, { id: string; rev: number }> = {};
    for (const [docType, taxMode] of [
      ['invoice', 'gst'],
      ['invoice', 'non_gst'],
      ['quotation', 'gst'],
      ['challan', 'non_gst'],
    ] as const) {
      const key = `${docType}:${taxMode}`;
      const r = await request(app)
        .post('/api/v2/documents')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', ownerACookie)
        .send({
          type: docType,
          taxMode,
          placeOfSupplyCode: taxMode === 'gst' ? '27' : '',
          customerSnapshot: { name: `Customer ${key}` },
          lines: [
            docType === 'challan'
              ? { lineId: 'l1', itemType: 'product', name: 'Item', quantity: '2' }
              : {
                  lineId: 'l1',
                  itemType: 'product',
                  name: 'Item',
                  quantity: '1',
                  unitRate: '100',
                  taxClassification: taxMode === 'gst' ? 'taxable' : 'non_gst',
                  gstRate: taxMode === 'gst' ? '18' : null,
                },
          ],
        });
      assert.equal(r.status, 201, `Create failed for ${key}: ${JSON.stringify(r.body)}`);
      docs[key] = { id: r.body.document.id, rev: r.body.document.revision };

      // Real issuance MUST be blocked with 503 REAL_ISSUANCE_DISABLED for every single type & tax mode!
      const issueRes = await request(app)
        .post(`/api/v2/documents/${r.body.document.id}/issue`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Idempotency-Key', `block-${key.replace(':', '-')}`)
        .set('Cookie', ownerACookie)
        .send({ expectedRevision: r.body.document.revision });
      assert.equal(issueRes.status, 503, `Expected 503 for ${key}`);
      assert.equal(issueRes.body.code, 'REAL_ISSUANCE_DISABLED');
    }

    // Zero sequence records created by drafts, previews, or blocked issuance attempts!
    assert.equal(await DocumentSequence.countDocuments({}), 0);

    // Cross-tenant Business B gets 404 on Business A quotation & challan
    for (const key of ['quotation:gst', 'challan:non_gst']) {
      const id = docs[key].id;
      assert.equal((await request(app).get(`/api/v2/documents/${id}`).set('Cookie', ownerBCookie)).status, 404);
      assert.equal(
        (await request(app).get(`/api/v2/documents/${id}/preview?expectedRevision=0`).set('Cookie', ownerBCookie)).status,
        404
      );
      assert.equal(
        (await request(app).post(`/api/v2/documents/${id}/duplicate`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerBCookie)).status,
        404
      );
      assert.equal(
        (await request(app).delete(`/api/v2/documents/${id}?expectedRevision=0`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerBCookie)).status,
        404
      );
      // Super Admin gets 403
      assert.equal((await request(app).get(`/api/v2/documents/${id}`).set('Cookie', adminCookie)).status, 403);
    }

    // Cross-type URL mismatch returns 404
    const qtId = docs['quotation:gst'].id;
    assert.equal(
      (await request(app).get(`/api/v2/documents/${qtId}?type=challan`).set('Cookie', ownerACookie)).status,
      404
    );
    assert.equal(
      (await request(app).get(`/api/v2/documents/${qtId}/preview?expectedRevision=0&type=invoice`).set('Cookie', ownerACookie)).status,
      404
    );
    assert.equal(
      (await request(app).post(`/api/v2/documents/${qtId}/duplicate?type=challan`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie)).status,
      404
    );

    // Retired assigned quotation template still renders draft preview cleanly!
    const retQt = await request(app)
      .post(`/api/v2/admin/templates/${qtTplId}/retire`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 1 });
    assert.equal(retQt.status, 200);

    const retiredPreview = await request(app)
      .get(`/api/v2/documents/${qtId}/preview?expectedRevision=0&type=quotation`)
      .set('Cookie', ownerACookie)
      .buffer(true)
      .parse(binaryParser);
    assert.equal(retiredPreview.status, 200);
    assert.equal(retiredPreview.body.subarray(0, 5).toString('ascii'), '%PDF-');

    // Admin can configure independent FY sequences for INV, QT, DC
    for (const [docType, prefix, start] of [
      ['invoice', 'INV', 1],
      ['quotation', 'QT', 100],
      ['challan', 'DC', 50],
    ] as const) {
      const s = await request(app)
        .put(`/api/v2/admin/businesses/${businessAId}/sequences/${docType}`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ prefix, startingNumber: start });
      assert.equal(s.status, 200, `Seq failed for ${docType}: ${JSON.stringify(s.body)}`);
      assert.equal(s.body.sequence.prefix, prefix);
      assert.equal(s.body.sequence.startingNumber, start);
      assert.equal(s.body.sequence.lastAllocated, start - 1);
    }

    assert.ok(invTplId && qtTplId && dcTplId);
  });
});
