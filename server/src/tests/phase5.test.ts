import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app';
import { loadConfig, AppConfig } from '../config/env';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { Customer } from '../models/Customer';
import { Item } from '../models/Item';
import { DocumentModel } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { ActivityLog } from '../models/ActivityLog';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase5_test_strong_jwt_secret_at_least_32_characters';

function buildSafeTestMongoUri(): string {
  return `mongodb://127.0.0.1:27017/billmitra_phase5_api_test_${process.pid}_${Date.now()}`;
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

describe('BillMitra V2 Phase 5 — Document APIs, Feature Gate, Snapshots, Isolation & Item Tax Regression', () => {
  const testMongoUri = buildSafeTestMongoUri();
  let config: AppConfig;
  let appDefault: any;
  let appWithTestIssuer: any;
  let adminCookie = '';
  let ownerACookie = '';
  let ownerBCookie = '';
  let businessAId = '';
  let businessBId = '';

  const fixedClock = { now: () => new Date('2026-10-15T06:00:00Z') };

  before(async () => {
    await mongoose.connect(testMongoUri);
    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      Customer.createIndexes(),
      Item.createIndexes(),
      DocumentModel.createIndexes(),
      DocumentSequence.createIndexes(),
      ActivityLog.createIndexes(),
    ]);
    config = makeTestConfig();
    appDefault = createApp({ config });
    appWithTestIssuer = createApp({
      config,
      issuanceDeps: {
        realIssuanceEnabled: true,
        clock: fixedClock,
        templateResolver: async ({ documentType }) => ({
          templateVersionId: `test-tpl-${documentType}-v1`,
        }),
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
      Customer.deleteMany({}),
      Item.deleteMany({}),
      DocumentModel.deleteMany({}),
      DocumentSequence.deleteMany({}),
      ActivityLog.deleteMany({}),
    ]);

    const admin = await createSuperAdminAccount({
      name: 'P5 Admin',
      email: 'p5-admin@example.com',
      password: 'P5 Admin Strong Pass 01',
    });

    const bizA = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Alpha Precision Pvt Ltd',
          tax: {
            gstin: '27AAPCA1234F1Z5',
            defaultTaxMode: 'gst',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['0', '5', '12', '18', '28'],
          },
          address: {
            line1: 'Unit 1, MIDC',
            city: 'Pune',
            state: 'Maharashtra',
            stateCode: '27',
            pinCode: '411018',
          },
        },
        owner: {
          name: 'Alpha Owner',
          email: 'p5-owner-a@example.com',
          temporaryPassword: 'P5 Owner A Temp Pass 01',
        },
        showCompanyProfile: false,
      },
      'p5-biz-a-001'
    );
    businessAId = bizA.business.id;

    const bizB = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Beta Works',
          tax: {
            defaultTaxMode: 'non_gst',
            registrationCategory: 'unregistered',
            permittedTaxModes: ['non_gst'],
          },
        },
        owner: {
          name: 'Beta Owner',
          email: 'p5-owner-b@example.com',
          temporaryPassword: 'P5 Owner B Temp Pass 01',
        },
        showCompanyProfile: true,
      },
      'p5-biz-b-002'
    );
    businessBId = bizB.business.id;

    adminCookie = await loginCookie(appDefault, 'p5-admin@example.com', 'P5 Admin Strong Pass 01', config.cookieName);
    ownerACookie = await activateOwnerCookie(
      appDefault,
      'p5-owner-a@example.com',
      'P5 Owner A Temp Pass 01',
      'P5 Owner A Strong Pass 02',
      config.cookieName
    );
    ownerBCookie = await activateOwnerCookie(
      appDefault,
      'p5-owner-b@example.com',
      'P5 Owner B Temp Pass 01',
      'P5 Owner B Strong Pass 02',
      config.cookieName
    );
  });

  it('blocks real issuance by default (503 ISSUANCE_NOT_AVAILABLE), blocks quotation/challan, and protects Phase 4 item tax defaults', async () => {
    // 1. Existing Phase 4 item creation WITHOUT tax defaults remains 100% valid
    const plainItem = await request(appDefault)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ type: 'product', name: 'Plain Valve', defaultRate: '100.2500' });
    assert.equal(plainItem.status, 201);
    assert.equal(plainItem.body.item.taxClassification, null);
    assert.equal(plainItem.body.item.defaultGstRate, null);
    assert.equal(plainItem.body.item.priceIncludesGst, null);

    // 2. Non-zero GST rate rejected for non_gst item classification
    const badItemTax = await request(appDefault)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'product',
        name: 'Invalid Tax Item',
        taxClassification: 'non_gst',
        defaultGstRate: '18',
      });
    assert.equal(badItemTax.status, 400);

    // 3. Valid item tax defaults + partial PATCH preserves them
    const taxedItem = await request(appDefault)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'product',
        name: 'Taxed Valve',
        defaultRate: '1000.00',
        taxClassification: 'taxable',
        defaultGstRate: '18',
        priceIncludesGst: false,
      });
    assert.equal(taxedItem.status, 201);
    const patchedTaxItem = await request(appDefault)
      .patch(`/api/v2/items/${taxedItem.body.item.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ name: 'Taxed Valve Pro', expectedRevision: 0 });
    assert.equal(patchedTaxItem.status, 200);
    assert.equal(patchedTaxItem.body.item.defaultGstRate, '18');
    assert.equal(patchedTaxItem.body.item.taxClassification, 'taxable');

    // 4. Quotation and Challan draft creation are enabled in Phase 8 (issuance remains blocked)
    for (const enabledType of ['quotation', 'challan']) {
      const r = await request(appDefault)
        .post('/api/v2/documents')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', ownerACookie)
        .send({ type: enabledType, taxMode: 'non_gst', lines: [] });
      assert.equal(r.status, 201);
      assert.equal(r.body.document.type, enabledType);
      assert.equal(r.body.document.documentNumber, null);
    }

    // 5. Draft invoice created with calculate preview matching
    const calcRes = await request(appDefault)
      .post('/api/v2/documents/calculate')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        lines: [{ catalogItemId: taxedItem.body.item.id, quantity: '2' }],
      });
    assert.equal(calcRes.status, 200);
    assert.equal(calcRes.body.totals.taxableAmountPaise, 200000);
    assert.equal(calcRes.body.totals.totalTaxPaise, 36000);
    assert.equal(calcRes.body.totals.grandTotalPaise, 236000);

    const draftRes = await request(appDefault)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .set('Idempotency-Key', 'draft-idem-key-001')
      .send({
        type: 'invoice',
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        customerSnapshot: { name: 'One-Time Buyer' },
        lines: [{ catalogItemId: taxedItem.body.item.id, quantity: '1' }],
      });
    assert.equal(draftRes.status, 201);
    assert.equal(draftRes.body.document.documentNumber, null);
    assert.equal(await Customer.countDocuments({ businessId: businessAId }), 0);

    // 6. Default app ALWAYS blocks issuance (503 REAL_ISSUANCE_DISABLED)
    const blockedIssue = await request(appDefault)
      .post(`/api/v2/documents/${draftRes.body.document.id}/issue`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .set('Idempotency-Key', 'issue-blocked-001')
      .send({ expectedRevision: 0 });
    assert.equal(blockedIssue.status, 503);
    assert.equal(blockedIssue.body.code, 'REAL_ISSUANCE_DISABLED');

    // 7. Even WITH a valid templateResolver, realIssuanceEnabled: false MUST still block issuance
    const appTemplateOnly = createApp({
      config,
      issuanceDeps: {
        realIssuanceEnabled: false,
        clock: fixedClock,
        templateResolver: async () => ({ templateVersionId: 'real-tpl-v1' }),
      },
    });
    const templateOnlyBlocked = await request(appTemplateOnly)
      .post(`/api/v2/documents/${draftRes.body.document.id}/issue`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .set('Idempotency-Key', 'issue-blocked-002')
      .send({ expectedRevision: 0 });
    assert.equal(templateOnlyBlocked.status, 503);
    assert.equal(templateOnlyBlocked.body.code, 'REAL_ISSUANCE_DISABLED');

    // 8. Empty permittedGstRates fails closed for real GST issuance even when resolver + flag enabled
    await Business.findByIdAndUpdate(businessAId, {
      $set: { 'company.tax.permittedGstRates': [] },
    });
    const noRatesBlocked = await request(appWithTestIssuer)
      .post(`/api/v2/documents/${draftRes.body.document.id}/issue`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .set('Idempotency-Key', 'issue-blocked-no-rates')
      .send({ expectedRevision: 0 });
    assert.equal(noRatesBlocked.status, 409);
    assert.equal(noRatesBlocked.body.code, 'PERMITTED_RATES_REQUIRED');
  });

  it('enforces draft idempotency, partial PATCH, snapshots immutability, tenant isolation, Super Admin denial, and issued lock', async () => {
    // Seed customer + item in Business A
    const cust = await request(appWithTestIssuer)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ name: 'Original Buyer', gstin: '27AABCO1234F1Z1' });
    const item = await request(appWithTestIssuer)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'product',
        name: 'Original Part',
        defaultRate: '1000.00',
        taxClassification: 'taxable',
        defaultGstRate: '18',
        priceIncludesGst: false,
      });

    // Draft create idempotent replay & payload conflict
    const payload = {
      type: 'invoice',
      taxMode: 'gst',
      placeOfSupplyCode: '27',
      customerId: cust.body.customer.id,
      lines: [{ lineId: 'l1', catalogItemId: item.body.item.id, quantity: '1' }],
      notes: 'Draft note',
    };
    const d1 = await request(appWithTestIssuer)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .set('Idempotency-Key', 'create-replay-key-01')
      .send(payload);
    assert.equal(d1.status, 201);
    const dReplay = await request(appWithTestIssuer)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .set('Idempotency-Key', 'create-replay-key-01')
      .send(payload);
    assert.equal(dReplay.status, 200);
    assert.equal(dReplay.body.document.id, d1.body.document.id);
    assert.equal(dReplay.body.replayed, true);

    const dConflict = await request(appWithTestIssuer)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .set('Idempotency-Key', 'create-replay-key-01')
      .send({ ...payload, notes: 'Different note' });
    assert.equal(dConflict.status, 409);

    // Partial draft PATCH preserves customerSnapshot & lines
    const patched = await request(appWithTestIssuer)
      .patch(`/api/v2/documents/${d1.body.document.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ notes: 'Updated note', expectedRevision: 0 });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.document.notes, 'Updated note');
    assert.equal(patched.body.document.customerSnapshot.name, 'Original Buyer');
    assert.equal(patched.body.document.totals.grandTotalPaise, 118000);

    // Issue invoice using injected test resolver
    const issued = await request(appWithTestIssuer)
      .post(`/api/v2/documents/${d1.body.document.id}/issue`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .set('Idempotency-Key', 'issue-key-001')
      .send({ expectedRevision: 1 });
    assert.equal(issued.status, 200);
    assert.equal(issued.body.status, 'issued');
    assert.equal(issued.body.document.documentNumber, 'INV/26-27/00001');
    assert.equal(issued.body.document.documentDate, '2026-10-15');
    assert.equal(issued.body.document.templateVersionId, 'test-tpl-invoice-v1');

    // Mutate master customer, item, and business AFTER issuance
    await request(appWithTestIssuer)
      .patch(`/api/v2/customers/${cust.body.customer.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ name: 'Renamed Buyer', expectedRevision: 0 });
    await request(appWithTestIssuer)
      .patch(`/api/v2/items/${item.body.item.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ name: 'Renamed Part', defaultRate: '9999.00', expectedRevision: 0 });
    await Business.findByIdAndUpdate(businessAId, {
      $set: { 'company.name': 'Renamed Alpha Company' },
    });

    // Issued snapshot MUST stay completely unchanged!
    const reread = await request(appWithTestIssuer)
      .get(`/api/v2/documents/${d1.body.document.id}`)
      .set('Cookie', ownerACookie);
    assert.equal(reread.status, 200);
    assert.equal(reread.body.document.customerSnapshot.name, 'Original Buyer');
    assert.equal(reread.body.document.lines[0].name, 'Original Part');
    assert.equal(reread.body.document.lines[0].unitRate, '1000.00');
    assert.equal(reread.body.document.issuerSnapshot.companyName, 'Alpha Precision Pvt Ltd');
    assert.equal(reread.body.document.totals.grandTotalPaise, 118000);

    // Issued document cannot be edited, deleted, or re-issued with different key
    assert.equal(
      (
        await request(appWithTestIssuer)
          .patch(`/api/v2/documents/${d1.body.document.id}`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF)
          .set('Cookie', ownerACookie)
          .send({ notes: 'Illegal edit', expectedRevision: reread.body.document.revision })
      ).status,
      409
    );
    assert.equal(
      (
        await request(appWithTestIssuer)
          .delete(`/api/v2/documents/${d1.body.document.id}?expectedRevision=${reread.body.document.revision}`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF)
          .set('Cookie', ownerACookie)
      ).status,
      409
    );
    assert.equal(
      (
        await request(appWithTestIssuer)
          .post(`/api/v2/documents/${d1.body.document.id}/issue`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF)
          .set('Cookie', ownerACookie)
          .set('Idempotency-Key', 'issue-key-different')
          .send({ expectedRevision: reread.body.document.revision })
      ).status,
      409
    );

    // Tenant isolation: Business B gets 404 on A's doc & foreign refs; Super Admin gets 403
    assert.equal(
      (await request(appWithTestIssuer).get(`/api/v2/documents/${d1.body.document.id}`).set('Cookie', ownerBCookie)).status,
      404
    );
    assert.equal(
      (await request(appWithTestIssuer).get(`/api/v2/documents/${d1.body.document.id}`).set('Cookie', adminCookie)).status,
      403
    );
    assert.equal(
      (
        await request(appWithTestIssuer)
          .post('/api/v2/documents')
          .set('Origin', TEST_ORIGIN)
          .set(CSRF)
          .set('Cookie', ownerBCookie)
          .send({ type: 'invoice', taxMode: 'non_gst', customerId: cust.body.customer.id, lines: [] })
      ).status,
      404
    );
    // Owner cannot access admin sequence endpoint; unregistered B cannot create GST invoice
    assert.equal(
      (await request(appWithTestIssuer).get(`/api/v2/admin/businesses/${businessBId}/sequences`).set('Cookie', ownerBCookie)).status,
      403
    );
    // Super Admin sequence config response contains ONLY allowlisted configuration metadata
    const seqAdminRes = await request(appWithTestIssuer)
      .get(`/api/v2/admin/businesses/${businessAId}/sequences`)
      .set('Cookie', adminCookie);
    assert.equal(seqAdminRes.status, 200);
    assert.equal(seqAdminRes.body.sequences.length, 1);
    const seqKeys = Object.keys(seqAdminRes.body.sequences[0]).sort();
    assert.deepEqual(seqKeys, [
      'businessId',
      'configLocked',
      'createdAt',
      'documentType',
      'financialYear',
      'hasPendingReservation',
      'id',
      'lastAllocated',
      'nextPreview',
      'prefix',
      'sequenceVersion',
      'series',
      'startingNumber',
      'updatedAt',
    ]);
    assert.equal(
      (
        await request(appWithTestIssuer)
          .post('/api/v2/documents')
          .set('Origin', TEST_ORIGIN)
          .set(CSRF)
          .set('Cookie', ownerBCookie)
          .send({ type: 'invoice', taxMode: 'gst', placeOfSupplyCode: '27', lines: [] })
      ).status,
      403
    );

    // Draft deletion works strictly before issuance
    const tempDraft = await request(appWithTestIssuer)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ type: 'invoice', taxMode: 'non_gst', lines: [] });
    assert.equal(tempDraft.status, 201);
    assert.equal(
      (
        await request(appWithTestIssuer)
          .delete(`/api/v2/documents/${tempDraft.body.document.id}?expectedRevision=0`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF)
          .set('Cookie', ownerACookie)
      ).status,
      204
    );
    assert.equal(
      (await request(appWithTestIssuer).get(`/api/v2/documents/${tempDraft.body.document.id}`).set('Cookie', ownerACookie)).status,
      404
    );
  });
});
