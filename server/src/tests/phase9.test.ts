import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app';
import { loadConfig, AppConfig } from '../config/env';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { Asset } from '../models/Asset';
import { Customer } from '../models/Customer';
import { Item } from '../models/Item';
import { Template } from '../models/Template';
import { DocumentModel } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { ActivityLog } from '../models/ActivityLog';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';
import { resolveAssignedTemplateVersion } from '../services/templateAssignmentService';
import {
  createDefaultChallanConfig,
  createDefaultIndustrialInvoiceConfig,
  createDefaultInvoiceConfig,
  createDefaultQuotationConfig,
} from '../domain/rendering/templates/defaults/defaultConfigs';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase9_test_strong_jwt_secret_at_least_32_characters';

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

describe('BillMitra V2 Phase 9 — Unified History, Historical Rendering, Issued Duplication & Security', () => {
  const testMongoUri = `mongodb://127.0.0.1:27017/billmitra_phase9_test_${process.pid}_${Date.now()}`;
  let config: AppConfig;
  let appDefault: any;
  let appTestIssuer: any;
  let adminCookie = '';
  let ownerACookie = '';
  let ownerBCookie = '';
  let bizAId = '';
  let bizBId = '';
  let bizARev = 0;
  let invV1Id = '';
  let invV2Id = '';
  let logoV1Id = '';
  let logoV2Id = '';

  const fixedClock = { now: () => new Date('2026-04-01T00:30:00Z') }; // 2026-04-01 06:00 IST -> FY 26-27

  before(async () => {
    await mongoose.connect(testMongoUri);
    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      Asset.createIndexes(),
      Customer.createIndexes(),
      Item.createIndexes(),
      Template.createIndexes(),
      DocumentModel.createIndexes(),
      DocumentSequence.createIndexes(),
      ActivityLog.createIndexes(),
    ]);
    config = makeTestConfig();
    appDefault = createApp({ config });
    appTestIssuer = createApp({
      config,
      issuanceDeps: {
        realIssuanceEnabled: true,
        clock: fixedClock,
        templateResolver: resolveAssignedTemplateVersion,
      },
    });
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
      Customer.deleteMany({}),
      Item.deleteMany({}),
      Template.deleteMany({}),
      DocumentModel.deleteMany({}),
      DocumentSequence.deleteMany({}),
      ActivityLog.deleteMany({}),
    ]);

    const admin = await createSuperAdminAccount({
      name: 'P9 Admin',
      email: 'p9-admin@example.com',
      password: 'P9 Admin Strong Pass 01',
    });

    const bizA = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Original Precision Co',
          tax: {
            gstin: '27AAPCP1234F1Z5',
            defaultTaxMode: 'gst',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['0', '5', '12', '18', '28'],
          },
          address: {
            line1: 'Plot 10, MIDC',
            city: 'Pune',
            state: 'Maharashtra',
            stateCode: '27',
            pinCode: '411018',
          },
        },
        owner: {
          name: 'P9 Owner A',
          email: 'p9-owner-a@example.com',
          temporaryPassword: 'P9 Owner A Temp Pass 01',
        },
        showCompanyProfile: true,
      },
      'p9-biz-a'
    );
    bizAId = bizA.business.id;
    bizARev = bizA.business.revision;

    const bizB = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Other Tenant Works',
          tax: {
            defaultTaxMode: 'non_gst',
            registrationCategory: 'unregistered',
            permittedTaxModes: ['non_gst'],
          },
        },
        owner: {
          name: 'P9 Owner B',
          email: 'p9-owner-b@example.com',
          temporaryPassword: 'P9 Owner B Temp Pass 01',
        },
        showCompanyProfile: true,
      },
      'p9-biz-b'
    );
    bizBId = bizB.business.id;

    // Seed two distinct branding logos for Business A
    const l1Buf = makeSolidPng(32, 32, 10, 50, 140);
    const l2Buf = makeSolidPng(32, 32, 200, 30, 30);
    const logo1 = await Asset.create({
      businessId: new mongoose.Types.ObjectId(bizAId),
      kind: 'logo',
      mimeType: 'image/png',
      byteLength: l1Buf.length,
      width: 32,
      height: 32,
      contentHash: crypto.createHash('sha256').update(l1Buf).digest('hex'),
      data: l1Buf,
    });
    const logo2 = await Asset.create({
      businessId: new mongoose.Types.ObjectId(bizAId),
      kind: 'logo',
      mimeType: 'image/png',
      byteLength: l2Buf.length,
      width: 32,
      height: 32,
      contentHash: crypto.createHash('sha256').update(l2Buf).digest('hex'),
      data: l2Buf,
    });
    logoV1Id = logo1._id.toString();
    logoV2Id = logo2._id.toString();

    await Business.findByIdAndUpdate(bizAId, {
      $set: { 'branding.logoAssetId': logo1._id },
    });

    adminCookie = await loginCookie(appDefault, 'p9-admin@example.com', 'P9 Admin Strong Pass 01', config.cookieName);
    ownerACookie = await activateOwnerCookie(
      appDefault,
      'p9-owner-a@example.com',
      'P9 Owner A Temp Pass 01',
      'P9 Owner A Strong 002',
      config.cookieName
    );
    ownerBCookie = await activateOwnerCookie(
      appDefault,
      'p9-owner-b@example.com',
      'P9 Owner B Temp Pass 01',
      'P9 Owner B Strong 002',
      config.cookieName
    );

    // Publish & assign templates V1 (invoice, quotation, challan) + publish V2 (industrial-invoice)
    for (const [docType, cfg, name] of [
      ['invoice', createDefaultInvoiceConfig(), 'P9 Inv V1'],
      ['quotation', createDefaultQuotationConfig(), 'P9 Quote V1'],
      ['challan', createDefaultChallanConfig(), 'P9 Challan V1'],
    ] as const) {
      const c = await request(appDefault).post('/api/v2/admin/templates').set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', adminCookie).send({ name, config: cfg });
      assert.equal(c.status, 201);
      const p = await request(appDefault).post(`/api/v2/admin/templates/${c.body.template.id}/publish`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', adminCookie).send({ expectedRevision: 0 });
      assert.equal(p.status, 200);
      const a = await request(appDefault).put(`/api/v2/admin/businesses/${bizAId}/templates/${docType}`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', adminCookie).send({ templateId: p.body.template.id, expectedRevision: bizARev });
      assert.equal(a.status, 200);
      bizARev = a.body.revision;
      if (docType === 'invoice') invV1Id = p.body.template.id;
    }

    const cV2 = await request(appDefault)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'P9 Inv V2 Code', sourceKind: 'code_renderer', config: createDefaultIndustrialInvoiceConfig() });
    const pV2 = await request(appDefault)
      .post(`/api/v2/admin/templates/${cV2.body.template.id}/publish`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 0 });
    invV2Id = pV2.body.template.id;
  });

  it('provides unified history filtering, escaped search, FY/date boundaries, draft-list compatibility, pagination validation, and RBAC/tenant isolation', async () => {
    // Seed customer A & item A
    const cust = await request(appDefault)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ name: 'Alpha (Special) [Pvt] Ltd' });
    const item = await request(appDefault)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ type: 'product', name: 'Flange', defaultRate: '1000', taxClassification: 'taxable', defaultGstRate: '18' });

    // Create invoice draft -> issue via isolated test issuer (2026-04-01 IST -> FY 26-27)
    const invDraft = await request(appTestIssuer)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'invoice',
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        customerId: cust.body.customer.id,
        lines: [{ lineId: 'l1', catalogItemId: item.body.item.id, quantity: '1' }],
      });
    assert.equal(invDraft.status, 201);
    const issued = await request(appTestIssuer)
      .post(`/api/v2/documents/${invDraft.body.document.id}/issue`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p9-issue-inv-01')
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 0 });
    assert.equal(issued.status, 200);
    const issuedId = issued.body.document.id;
    const issuedNo = issued.body.document.documentNumber;
    assert.equal(issuedNo, 'INV/26-27/00001');

    // Rename & archive customer master AFTER issuance -> search MUST still match immutable snapshot!
    await request(appDefault)
      .patch(`/api/v2/customers/${cust.body.customer.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ name: 'Completely Renamed Buyer', expectedRevision: 0 });
    await request(appDefault)
      .post(`/api/v2/customers/${cust.body.customer.id}/archive`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 1 });

    // Create quotation draft, quantity-only challan draft, and pending invoice fixture
    const qtRes = await request(appDefault)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'quotation',
        taxMode: 'non_gst',
        customerSnapshot: { name: 'Quote Buyer Co' },
        typeDetails: { validityDate: '2027-01-31', referenceNumber: 'RFQ-9' },
        lines: [{ lineId: 'q1', itemType: 'product', name: 'Pipe', quantity: '2', unitRate: '250' }],
      });
    const dcRes = await request(appDefault)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'challan',
        taxMode: 'non_gst',
        customerSnapshot: { name: 'Challan Recipient' },
        typeDetails: { movementPurpose: 'job_work' },
        lines: [{ lineId: 'd1', itemType: 'job_work', name: 'Shaft', quantity: '5' }],
      });
    const pendingInv = await request(appDefault)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ type: 'invoice', taxMode: 'non_gst', customerSnapshot: { name: 'Pending Party' }, lines: [] });
    await DocumentModel.findByIdAndUpdate(pendingInv.body.document.id, {
      $set: {
        status: 'issuance_pending',
        issuanceState: {
          intentId: 'secret-intent-id',
          acceptedRevision: 0,
          acceptedDate: '2026-04-01',
          financialYear: '26-27',
          sequenceKey: 'secret-seq-key',
          reservedNumber: 'INV/26-27/00099',
          idempotencyKey: 'secret-idem-key',
          requestFingerprint: 'secret-fingerprint',
          acceptedAt: new Date('2026-04-01T00:30:00Z'),
          stage: 'number_reserved',
        },
      },
    });

    // Business B creates a document so isolation is verified
    await request(appDefault)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerBCookie)
      .send({ type: 'invoice', taxMode: 'non_gst', customerSnapshot: { name: 'Tenant B Private' }, lines: [] });

    // Default history returns all 4 Business A docs (minimal projection, no lines, no reserved number leak!)
    const allHist = await request(appDefault).get('/api/v2/documents/history').set('Cookie', ownerACookie);
    assert.equal(allHist.status, 200);
    assert.equal(allHist.headers['cache-control'], 'private, no-store');
    assert.equal(allHist.body.items.length, 4);
    assert.equal(allHist.body.pagination.total, 4);
    const pendingRow = allHist.body.items.find((i: any) => i.id === pendingInv.body.document.id);
    assert.equal(pendingRow.documentNumber, null);
    assert.equal(pendingRow.actions.edit, false);
    assert.equal(pendingRow.actions.delete, false);
    assert.equal(pendingRow.actions.duplicate, false);
    assert.equal(pendingRow.actions.previewHistorical, false);
    assert.equal('lines' in pendingRow, false);
    assert.equal(JSON.stringify(pendingRow).includes('00099'), false);

    const dcRow = allHist.body.items.find((i: any) => i.id === dcRes.body.document.id);
    assert.equal(dcRow.grandTotalPaise, null);
    assert.equal(dcRow.challanMeta.valuationStatus, 'none');

    const qtRow = allHist.body.items.find((i: any) => i.id === qtRes.body.document.id);
    assert.equal(qtRow.quotationMeta.validityDate, '2027-01-31');

    // Existing draft list GET /api/v2/documents remains backward-compatible (excludes issued invoice!)
    const draftList = await request(appDefault).get('/api/v2/documents').set('Cookie', ownerACookie);
    assert.equal(draftList.status, 200);
    assert.ok(!draftList.body.items.some((i: any) => i.id === issuedId));

    // Type & status filters
    assert.equal(
      (await request(appDefault).get('/api/v2/documents/history?type=challan').set('Cookie', ownerACookie)).body.items.length,
      1
    );
    assert.equal(
      (await request(appDefault).get('/api/v2/documents/history?status=issued').set('Cookie', ownerACookie)).body.items.length,
      1
    );
    assert.equal(
      (await request(appDefault).get('/api/v2/documents/history?status=issuance_pending').set('Cookie', ownerACookie)).body.items.length,
      1
    );

    // Search by official document number
    const byNo = await request(appDefault)
      .get(`/api/v2/documents/history?q=${encodeURIComponent(issuedNo)}`)
      .set('Cookie', ownerACookie);
    assert.equal(byNo.status, 200);
    assert.equal(byNo.body.items.length, 1);
    assert.equal(byNo.body.items[0].id, issuedId);

    // Search by immutable customer snapshot name WITH regex special characters AFTER rename/archive!
    const bySnap = await request(appDefault)
      .get(`/api/v2/documents/history?q=${encodeURIComponent('(Special) [Pvt]')}`)
      .set('Cookie', ownerACookie);
    assert.equal(bySnap.status, 200);
    assert.equal(bySnap.body.items.length, 1);
    assert.equal(bySnap.body.items[0].id, issuedId);

    // Date-field semantics: documentDate strictly excludes unissued drafts!
    const docDateRes = await request(appDefault)
      .get('/api/v2/documents/history?dateField=documentDate&financialYear=26-27')
      .set('Cookie', ownerACookie);
    assert.equal(docDateRes.status, 200);
    assert.equal(docDateRes.body.items.length, 1);
    assert.equal(docDateRes.body.items[0].id, issuedId);

    // Previous FY (25-26) excludes 2026-04-01 IST issued doc!
    const prevFyRes = await request(appDefault)
      .get('/api/v2/documents/history?dateField=documentDate&financialYear=25-26')
      .set('Cookie', ownerACookie);
    assert.equal(prevFyRes.status, 200);
    assert.equal(prevFyRes.body.items.length, 0);

    // Validation rejects reversed range, invalid leap date, bad FY, bad page/limit
    assert.equal((await request(appDefault).get('/api/v2/documents/history?from=2026-05-01&to=2026-04-01').set('Cookie', ownerACookie)).status, 400);
    assert.equal((await request(appDefault).get('/api/v2/documents/history?from=2025-02-29').set('Cookie', ownerACookie)).status, 400);
    assert.equal((await request(appDefault).get('/api/v2/documents/history?from=2024-02-29&to=2024-02-29').set('Cookie', ownerACookie)).status, 200);
    assert.equal((await request(appDefault).get('/api/v2/documents/history?financialYear=26-28').set('Cookie', ownerACookie)).status, 400);
    assert.equal((await request(appDefault).get('/api/v2/documents/history?page=0').set('Cookie', ownerACookie)).status, 400);
    assert.equal((await request(appDefault).get('/api/v2/documents/history?limit=100').set('Cookie', ownerACookie)).status, 400);

    // Pending record details sanitize internal operational secrets
    const pendingDetails = await request(appDefault)
      .get(`/api/v2/documents/${pendingInv.body.document.id}/details`)
      .set('Cookie', ownerACookie);
    assert.equal(pendingDetails.status, 200);
    assert.equal(pendingDetails.body.document.issuanceState.reservedNumber, null);
    assert.equal(JSON.stringify(pendingDetails.body).includes('secret-intent-id'), false);
    assert.equal(JSON.stringify(pendingDetails.body).includes('secret-idem-key'), false);

    // Cross-type detail mismatch returns 404
    assert.equal(
      (await request(appDefault).get(`/api/v2/documents/${issuedId}/details?type=challan`).set('Cookie', ownerACookie)).status,
      404
    );

    // Cross-tenant & Super Admin isolation
    const bHist = await request(appDefault).get('/api/v2/documents/history').set('Cookie', ownerBCookie);
    assert.equal(bHist.status, 200);
    assert.equal(bHist.body.items.length, 1);
    assert.equal(bHist.body.items[0].customerName, 'Tenant B Private');
    assert.equal((await request(appDefault).get(`/api/v2/documents/${issuedId}/details`).set('Cookie', ownerBCookie)).status, 404);
    assert.equal((await request(appDefault).get(`/api/v2/documents/history`).set('Cookie', adminCookie)).status, 403);
    assert.equal((await request(appDefault).get(`/api/v2/documents/${issuedId}/details`).set('Cookie', adminCookie)).status, 403);
    assert.equal((await request(appDefault).get(`/api/v2/documents/${issuedId}/historical-preview`).set('Cookie', adminCookie)).status, 403);

    // Pending & issued cannot be deleted or edited
    assert.equal((await request(appDefault).delete(`/api/v2/documents/${pendingInv.body.document.id}?expectedRevision=0`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie)).status, 409);
    assert.equal((await request(appDefault).delete(`/api/v2/documents/${issuedId}?expectedRevision=${issued.body.document.revision}`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie)).status, 409);

    // Real issuance remains strictly blocked on default app for ALL document types!
    for (const [docId, rev] of [
      [qtRes.body.document.id, qtRes.body.document.revision],
      [dcRes.body.document.id, dcRes.body.document.revision],
    ]) {
      const blocked = await request(appDefault)
        .post(`/api/v2/documents/${docId}/issue`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Idempotency-Key', `p9-block-${docId}`)
        .set('Cookie', ownerACookie)
        .send({ expectedRevision: rev });
      assert.equal(blocked.status, 503);
      assert.equal(blocked.body.code, 'REAL_ISSUANCE_DISABLED');
    }
  });

  it('renders historical PDF from captured V1 template & V1 logo after V2 reassignment, V1 retirement, and master mutations; rejects drafts/pending/incomplete snapshots; duplicates issued doc safely', async () => {
    const uploadsBefore = listFilesInUploads();

    // Draft invoice -> issue with V1 template & V1 logo
    const draftRes = await request(appTestIssuer)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'invoice',
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        customerSnapshot: { name: 'Historic Buyer Pvt Ltd', gstin: '27AABCH1234F1Z1' },
        lines: [{ lineId: 'hl1', itemType: 'product', name: 'Original Gear', quantity: '2', unitRate: '500', taxClassification: 'taxable', gstRate: '18' }],
      });
    assert.equal(draftRes.status, 201);
    const draftId = draftRes.body.document.id;

    // Draft MUST be rejected on /historical-preview!
    const draftHistPrev = await request(appDefault)
      .get(`/api/v2/documents/${draftId}/historical-preview?type=invoice`)
      .set('Cookie', ownerACookie);
    assert.equal(draftHistPrev.status, 409);
    assert.equal(draftHistPrev.body.code, 'DOCUMENT_NOT_ISSUED');

    const issuedRes = await request(appTestIssuer)
      .post(`/api/v2/documents/${draftId}/issue`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p9-hist-issue-01')
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 0 });
    assert.equal(issuedRes.status, 200);
    const issuedId = issuedRes.body.document.id;
    const seqBefore = await DocumentSequence.findOne({ businessId: new mongoose.Types.ObjectId(bizAId) }).lean();
    assert.ok(seqBefore);

    // Mutate current business name, logo -> V2, template -> V2, AND retire V1!
    await Business.findByIdAndUpdate(bizAId, {
      $set: {
        'company.name': 'RENAMED FUTURE COMPANY',
        'branding.logoAssetId': new mongoose.Types.ObjectId(logoV2Id),
      },
    });
    const reassign = await request(appDefault)
      .put(`/api/v2/admin/businesses/${bizAId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: invV2Id, expectedRevision: bizARev });
    assert.equal(reassign.status, 200);
    const retireV1 = await request(appDefault)
      .post(`/api/v2/admin/templates/${invV1Id}/retire`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 1 });
    assert.equal(retireV1.status, 200);

    // Historical preview MUST still use V1 template (retired!) & original snapshot!
    const histPdf = await request(appDefault)
      .get(`/api/v2/documents/${issuedId}/historical-preview?type=invoice`)
      .set('Cookie', ownerACookie)
      .buffer(true)
      .parse(binaryParser);
    assert.equal(histPdf.status, 200);
    assert.equal(histPdf.headers['content-type'], 'application/pdf');
    assert.equal(histPdf.headers['cache-control'], 'private, no-store');
    assert.equal(histPdf.headers['x-billmitra-historical-render'], '1');
    assert.equal(histPdf.headers['x-billmitra-document-type'], 'invoice');
    assert.ok(String(histPdf.headers['x-billmitra-template-version']).endsWith('@v1'));
    assert.equal(histPdf.body.subarray(0, 5).toString('ascii'), '%PDF-');

    // Sequence MUST NOT change from historical preview!
    const seqAfter = await DocumentSequence.findById(seqBefore._id).lean();
    assert.equal(seqAfter?.lastAllocated, seqBefore.lastAllocated);

    // Duplicate eligible ISSUED document -> brand-new independent draft (concurrent idempotent!)
    const [dup1, dup2] = await Promise.all([
      request(appDefault)
        .post(`/api/v2/documents/${issuedId}/duplicate?type=invoice`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Idempotency-Key', 'p9-dup-issued-01')
        .set('Cookie', ownerACookie),
      request(appDefault)
        .post(`/api/v2/documents/${issuedId}/duplicate?type=invoice`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Idempotency-Key', 'p9-dup-issued-01')
        .set('Cookie', ownerACookie),
    ]);
    assert.deepEqual([dup1.status, dup2.status].sort(), [200, 201]);
    assert.equal(dup1.body.document.id, dup2.body.document.id);
    const copied = dup1.body.document;
    assert.notEqual(copied.id, issuedId);
    assert.equal(copied.status, 'draft');
    assert.equal(copied.documentNumber, null);
    assert.equal(copied.documentDate, null);
    assert.equal(copied.templateVersionId, null);
    assert.equal(copied.issuerSnapshot, null);
    assert.equal(copied.issuanceState, null);
    assert.notEqual(copied.lines[0].lineId, 'hl1');
    assert.equal(copied.lines[0].name, 'Original Gear');
    assert.equal(copied.totals.grandTotalPaise, 118000);

    // Source issued document remains untouched!
    const sourceAfter = await request(appDefault)
      .get(`/api/v2/documents/${issuedId}/details?type=invoice`)
      .set('Cookie', ownerACookie);
    assert.equal(sourceAfter.body.document.documentNumber, 'INV/26-27/00001');
    assert.equal(sourceAfter.body.document.issuerSnapshot.companyName, 'Original Precision Co');
    assert.equal(sourceAfter.body.document.brandingAssetIds.logoAssetId, logoV1Id);
    assert.notEqual(sourceAfter.body.document.brandingAssetIds.logoAssetId, logoV2Id);

    // Incompatible current tax mode rejects duplicating GST issued invoice cleanly!
    await Business.findByIdAndUpdate(bizAId, {
      $set: { 'company.tax.permittedTaxModes': ['non_gst'] },
    });
    const badDup = await request(appDefault)
      .post(`/api/v2/documents/${issuedId}/duplicate?type=invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p9-dup-incompat-02')
      .set('Cookie', ownerACookie);
    assert.equal(badDup.status, 403);
    assert.equal(badDup.body.code, 'TAX_MODE_NOT_PERMITTED');

    // Incomplete snapshot fails closed (409 HISTORICAL_SNAPSHOT_INCOMPLETE)
    await DocumentModel.findByIdAndUpdate(issuedId, { $set: { issuerSnapshot: null } });
    const brokenPrev = await request(appDefault)
      .get(`/api/v2/documents/${issuedId}/historical-preview?type=invoice`)
      .set('Cookie', ownerACookie);
    assert.equal(brokenPrev.status, 409);
    assert.equal(brokenPrev.body.code, 'HISTORICAL_SNAPSHOT_INCOMPLETE');

    // Zero PDF files written to server/uploads/!
    assert.deepEqual(listFilesInUploads(), uploadsBefore);
  });
});
