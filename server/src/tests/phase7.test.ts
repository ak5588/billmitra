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
import {
  createDefaultIndustrialInvoiceConfig,
  createDefaultInvoiceConfig,
} from '../domain/rendering/templates/defaults/defaultConfigs';
import { buildDeclarativePdfDefinition } from '../domain/rendering/templates/declarative/declarativeRenderer';
import { buildSyntheticRenderFixture } from '../domain/rendering/fixtures/syntheticDocumentFixtures';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase7_test_strong_jwt_secret_at_least_32_characters';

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

describe('BillMitra V2 Phase 7 — Invoice Editor APIs, Draft Lifecycle, Preview, Isolation & Issuance Gate', () => {
  const testMongoUri = `mongodb://127.0.0.1:27017/billmitra_phase7_test_${process.pid}_${Date.now()}`;
  let config: AppConfig;
  let app: any;
  let adminCookie = '';
  let ownerACookie = '';
  let ownerBCookie = '';
  let businessAId = '';
  let businessARev = 0;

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
      name: 'P7 Admin',
      email: 'p7-admin@example.com',
      password: 'P7 Admin Strong Pass 01',
    });

    const bizA = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Delta Precision Works',
          mobile: '9999988888',
          email: 'secret-owner@delta.example',
          tax: {
            gstin: '27AAPCD1234F1Z5',
            defaultTaxMode: 'gst',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['0', '5', '12', '18', '28'],
          },
          address: {
            line1: 'Private Road 9',
            city: 'Pune',
            state: 'Maharashtra',
            stateCode: '27',
            pinCode: '411018',
          },
          banking: {
            bankName: 'Secret Bank',
            accountNumber: '9999000011112222',
            ifsc: 'SBIN0000123',
          },
          documentDefaults: {
            invoiceTerms: 'Default invoice terms',
            invoiceNotes: 'Default invoice notes',
          },
        },
        owner: {
          name: 'Delta Owner',
          email: 'p7-owner-a@example.com',
          temporaryPassword: 'P7 Owner A Temp Pass 01',
        },
        showCompanyProfile: false,
      },
      'p7-biz-a'
    );
    businessAId = bizA.business.id;
    businessARev = bizA.business.revision;

    await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Epsilon Traders',
          tax: {
            defaultTaxMode: 'non_gst',
            registrationCategory: 'unregistered',
            permittedTaxModes: ['non_gst'],
          },
        },
        owner: {
          name: 'Epsilon Owner',
          email: 'p7-owner-b@example.com',
          temporaryPassword: 'P7 Owner B Temp Pass 01',
        },
        showCompanyProfile: true,
      },
      'p7-biz-b'
    );

    adminCookie = await loginCookie(app, 'p7-admin@example.com', 'P7 Admin Strong Pass 01', config.cookieName);
    ownerACookie = await activateOwnerCookie(
      app,
      'p7-owner-a@example.com',
      'P7 Owner A Temp Pass 01',
      'P7 Owner A Real Pass 001',
      config.cookieName
    );
    ownerBCookie = await activateOwnerCookie(
      app,
      'p7-owner-b@example.com',
      'P7 Owner B Temp Pass 01',
      'P7 Owner B Real Pass 001',
      config.cookieName
    );
  });

  it('serves minimal invoice editor config without leaking hidden profile fields and enforces Super Admin denial', async () => {
    const adminBlocked = await request(app).get('/api/v2/documents/config').set('Cookie', adminCookie);
    assert.equal(adminBlocked.status, 403);

    const adminListBlocked = await request(app).get('/api/v2/documents').set('Cookie', adminCookie);
    assert.equal(adminListBlocked.status, 403);

    const cfgRes = await request(app).get('/api/v2/documents/config').set('Cookie', ownerACookie);
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.body.taxConfig.defaultTaxMode, 'gst');
    assert.equal(cfgRes.body.capabilities.realIssuanceEnabled, false);
    assert.equal(cfgRes.body.capabilities.invoiceTemplateAssigned, false);
    assert.equal(cfgRes.body.invoiceDefaults.terms, 'Default invoice terms');
    assert.ok(Array.isArray(cfgRes.body.indiaStates) && cfgRes.body.indiaStates.length > 30);

    // Must NOT leak hidden banking / address / mobile / email when showCompanyProfile === false!
    const raw = JSON.stringify(cfgRes.body);
    assert.ok(!raw.includes('9999000011112222'));
    assert.ok(!raw.includes('Private Road 9'));
    assert.ok(!raw.includes('secret-owner@delta.example'));
  });

  it('supports tenant-scoped draft list, search, pagination, duplication w/ snapshot preservation, idempotency, and safe delete', async () => {
    // Create customer & item in Business A
    const cust = await request(app)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ name: 'Acme Buyers Ltd', phone: '9876543210', gstin: '27AABCA1111F1Z5' });
    assert.equal(cust.status, 201);

    const item = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'product',
        name: 'Precision Gear',
        unit: 'PCS',
        defaultRate: '500.00',
        taxClassification: 'taxable',
        defaultGstRate: '18',
      });
    assert.equal(item.status, 201);

    // Create draft in A
    const dA = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .set('Idempotency-Key', 'p7-draft-a-001')
      .send({
        type: 'invoice',
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        customerId: cust.body.customer.id,
        lines: [{ catalogItemId: item.body.item.id, quantity: '2' }],
        notes: 'Original draft note',
      });
    assert.equal(dA.status, 201);
    assert.equal(dA.body.document.totals.grandTotalPaise, 118000);

    // Create draft in B (must stay completely invisible to A)
    const dB = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerBCookie)
      .send({
        type: 'invoice',
        taxMode: 'non_gst',
        customerSnapshot: { name: 'Beta Private Client' },
        lines: [{ itemType: 'service', name: 'Consulting', quantity: '1', unitRate: '2000' }],
      });
    assert.equal(dB.status, 201);

    // List drafts for A (with search & pagination)
    const listA = await request(app)
      .get('/api/v2/documents?q=Acme&limit=10')
      .set('Cookie', ownerACookie);
    assert.equal(listA.status, 200);
    assert.equal(listA.body.items.length, 1);
    assert.equal(listA.body.items[0].id, dA.body.document.id);
    assert.equal(listA.body.items[0].grandTotalPaise, 118000);

    // Invalid status rejected
    const badStatus = await request(app)
      .get('/api/v2/documents?status=issued')
      .set('Cookie', ownerACookie);
    assert.equal(badStatus.status, 400);

    // Cross-tenant GET / PATCH / DELETE / DUPLICATE / PREVIEW rejected (404)
    assert.equal(
      (await request(app).get(`/api/v2/documents/${dB.body.document.id}`).set('Cookie', ownerACookie)).status,
      404
    );
    assert.equal(
      (
        await request(app)
          .post(`/api/v2/documents/${dB.body.document.id}/duplicate`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF)
          .set('Cookie', ownerACookie)
      ).status,
      404
    );
    assert.equal(
      (await request(app).get(`/api/v2/documents/${dB.body.document.id}/preview?expectedRevision=0`).set('Cookie', ownerACookie)).status,
      404
    );

    // Mutate and archive original customer & item masters — duplicate MUST keep copied snapshot verbatim!
    await request(app)
      .patch(`/api/v2/customers/${cust.body.customer.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ name: 'Renamed Acme Forever', expectedRevision: cust.body.customer.revision });
    await request(app)
      .patch(`/api/v2/customers/${cust.body.customer.id}/status`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ status: 'archived', expectedRevision: cust.body.customer.revision + 1 });
    await request(app)
      .patch(`/api/v2/items/${item.body.item.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ defaultRate: '9999.00', expectedRevision: item.body.item.revision });

    // Duplicate draft with idempotency key
    const dup1 = await request(app)
      .post(`/api/v2/documents/${dA.body.document.id}/duplicate`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p7-dup-key-001')
      .set('Cookie', ownerACookie);
    assert.equal(dup1.status, 201);
    assert.notEqual(dup1.body.document.id, dA.body.document.id);
    assert.equal(dup1.body.document.revision, 0);
    assert.equal(dup1.body.document.documentNumber, null);
    assert.equal(dup1.body.document.customerSnapshot.name, 'Acme Buyers Ltd');
    assert.equal(dup1.body.document.lines[0].unitRate, '500.00');
    assert.equal(dup1.body.document.totals.grandTotalPaise, 118000);

    // Replay same idempotency key returns identical draft (no second copy!)
    const dupReplay = await request(app)
      .post(`/api/v2/documents/${dA.body.document.id}/duplicate`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p7-dup-key-001')
      .set('Cookie', ownerACookie);
    assert.equal(dupReplay.status, 200);
    assert.equal(dupReplay.body.replayed, true);
    assert.equal(dupReplay.body.document.id, dup1.body.document.id);

    // Original draft untouched
    const origCheck = await request(app)
      .get(`/api/v2/documents/${dA.body.document.id}`)
      .set('Cookie', ownerACookie);
    assert.equal(origCheck.body.document.notes, 'Original draft note');

    // Safe delete of duplicate succeeds; zero sequences consumed
    const delRes = await request(app)
      .delete(`/api/v2/documents/${dup1.body.document.id}?expectedRevision=0`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie);
    assert.equal(delRes.status, 204);
    assert.equal(await DocumentSequence.countDocuments({}), 0);
  });

  it('previews drafts with assigned declarative & code renderers, enforces revision/missing template, prints DRAFT on every page, keeps issuance blocked, and writes zero files', async () => {
    const uploadsBefore = listFilesInUploads();

    const draftRes = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'invoice',
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        customerSnapshot: { name: 'Preview Buyer Corp' },
        lines: [
          {
            itemType: 'product',
            name: 'Hydraulic Pump',
            quantity: '2',
            unitRate: '1500.00',
            taxClassification: 'taxable',
            gstRate: '18',
          },
        ],
      });
    assert.equal(draftRes.status, 201);
    const docId = draftRes.body.document.id;

    // 1. Missing template assignment returns 409 TEMPLATE_NOT_ASSIGNED
    const noTpl = await request(app)
      .get(`/api/v2/documents/${docId}/preview?expectedRevision=0`)
      .set('Cookie', ownerACookie);
    assert.equal(noTpl.status, 409);
    assert.equal(noTpl.body.code, 'TEMPLATE_NOT_ASSIGNED');

    // 2. Publish & assign declarative template
    const stdDraft = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'P7 Std Inv', config: createDefaultInvoiceConfig() });
    const stdPub = await request(app)
      .post(`/api/v2/admin/templates/${stdDraft.body.template.id}/publish`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 0 });
    const assignStd = await request(app)
      .put(`/api/v2/admin/businesses/${businessAId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: stdPub.body.template.id, expectedRevision: businessARev });
    assert.equal(assignStd.status, 200);

    // 3. Revision mismatch rejected
    const stalePrev = await request(app)
      .get(`/api/v2/documents/${docId}/preview?expectedRevision=99`)
      .set('Cookie', ownerACookie);
    assert.equal(stalePrev.status, 409);
    assert.equal(stalePrev.body.code, 'REVISION_CONFLICT');

    // 4. Declarative draft preview succeeds w/ proper headers & %PDF- magic
    const stdPrev = await request(app)
      .get(`/api/v2/documents/${docId}/preview?expectedRevision=0`)
      .set('Cookie', ownerACookie)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    assert.equal(stdPrev.status, 200);
    assert.equal(stdPrev.headers['content-type'], 'application/pdf');
    assert.equal(stdPrev.headers['cache-control'], 'private, no-store');
    assert.equal(stdPrev.headers['x-billmitra-draft-preview'], '1');
    assert.equal(stdPrev.headers['x-billmitra-document-revision'], '0');
    assert.equal(stdPrev.body.subarray(0, 5).toString('ascii'), '%PDF-');

    // 5. Reassign to industrial-invoice code renderer & preview again
    const indDraft = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({
        name: 'P7 Ind Inv',
        sourceKind: 'code_renderer',
        config: createDefaultIndustrialInvoiceConfig(),
      });
    const indPub = await request(app)
      .post(`/api/v2/admin/templates/${indDraft.body.template.id}/publish`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 0 });
    await request(app)
      .put(`/api/v2/admin/businesses/${businessAId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: indPub.body.template.id, expectedRevision: assignStd.body.revision });

    const indPrev = await request(app)
      .get(`/api/v2/documents/${docId}/preview?expectedRevision=0`)
      .set('Cookie', ownerACookie)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    assert.equal(indPrev.status, 200);
    assert.equal(indPrev.body.subarray(0, 5).toString('ascii'), '%PDF-');

    // 6. Verify DRAFT — NOT ISSUED banner renders inside header() on continuation pages!
    const multiDraftDto = buildSyntheticRenderFixture('multi_page', {
      templateKey: 'invoice-standard',
      versionNumber: 1,
      rendererKey: 'declarative-layout',
      rendererVersion: 1,
    });
    multiDraftDto.isSyntheticPreview = false;
    multiDraftDto.isDraftPreview = true;
    multiDraftDto.draftBannerText = 'DRAFT — NOT ISSUED';
    const dd = buildDeclarativePdfDefinition(multiDraftDto, createDefaultInvoiceConfig()) as any;
    assert.equal(typeof dd.header, 'function');
    assert.ok(JSON.stringify(dd.header(3, 5)).includes('DRAFT — NOT ISSUED'));

    // 7. Real issuance STILL strictly disabled; zero sequence numbers allocated!
    const issueRes = await request(app)
      .post(`/api/v2/documents/${docId}/issue`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p7-issue-blocked-001')
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 0 });
    assert.equal(issueRes.status, 503);
    assert.equal(issueRes.body.code, 'REAL_ISSUANCE_DISABLED');
    assert.equal(await DocumentSequence.countDocuments({}), 0);

    // 8. Zero persistent PDF files written to disk!
    assert.deepEqual(listFilesInUploads(), uploadsBefore);
  });
});
