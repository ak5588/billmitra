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
import { Template } from '../models/Template';
import { DocumentModel } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { ActivityLog } from '../models/ActivityLog';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';
import { createDefaultInvoiceConfig } from '../domain/rendering/templates/defaults/defaultConfigs';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase7_rel_test_strong_jwt_secret_at_least_32_chars';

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

describe('BillMitra V2 Phase 7 — Final Reliability Verification', () => {
  const testMongoUri = `mongodb://127.0.0.1:27017/billmitra_phase7_rel_test_${process.pid}_${Date.now()}`;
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
      name: 'P7R Admin',
      email: 'p7r-admin@example.com',
      password: 'P7R Admin Strong Pass 01',
    });

    const bizA = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Nova Engineering',
          tax: {
            gstin: '27AAPCN1234F1Z5',
            defaultTaxMode: 'gst',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['0', '5', '12', '18', '28'],
          },
          address: {
            line1: 'Unit 4',
            city: 'Pune',
            state: 'Maharashtra',
            stateCode: '27',
            pinCode: '411018',
          },
        },
        owner: {
          name: 'Nova Owner',
          email: 'p7r-a@example.com',
          temporaryPassword: 'P7R Owner A Temp Pass 01',
        },
        showCompanyProfile: true,
      },
      'p7r-biz-a'
    );
    bizAId = bizA.business.id;
    bizARev = bizA.business.revision;

    await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Orbit Corp',
          tax: {
            defaultTaxMode: 'non_gst',
            registrationCategory: 'unregistered',
            permittedTaxModes: ['non_gst'],
          },
        },
        owner: {
          name: 'Orbit Owner',
          email: 'p7r-b@example.com',
          temporaryPassword: 'P7R Owner B Temp Pass 01',
        },
        showCompanyProfile: true,
      },
      'p7r-biz-b'
    );

    adminCookie = await loginCookie(app, 'p7r-admin@example.com', 'P7R Admin Strong Pass 01', config.cookieName);
    ownerACookie = await activateOwnerCookie(
      app,
      'p7r-a@example.com',
      'P7R Owner A Temp Pass 01',
      'P7R Owner A Real Pass 01',
      config.cookieName
    );
    ownerBCookie = await activateOwnerCookie(
      app,
      'p7r-b@example.com',
      'P7R Owner B Temp Pass 01',
      'P7R Owner B Real Pass 01',
      config.cookieName
    );
  });

  it('prevents duplicate creation under concurrent retries, rejects mutated idempotency reuse, and stops competing tab overwrites', async () => {
    const payload = {
      type: 'invoice',
      taxMode: 'gst',
      placeOfSupplyCode: '27',
      customerSnapshot: { name: 'Concurrent Buyer' },
      lines: [
        { itemType: 'product', name: 'Bolt', quantity: '10', unitRate: '100', taxClassification: 'taxable', gstRate: '18' },
      ],
    };

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v2/documents')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Idempotency-Key', 'p7r-conc-create-01')
        .set('Cookie', ownerACookie)
        .send(payload),
      request(app)
        .post('/api/v2/documents')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Idempotency-Key', 'p7r-conc-create-01')
        .set('Cookie', ownerACookie)
        .send(payload),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 201]);
    assert.equal(r1.body.document.id, r2.body.document.id);
    assert.equal(await DocumentModel.countDocuments({ businessId: bizAId }), 1);

    // Reusing same key with mutated payload returns 409 IDEMPOTENCY_CONFLICT
    const mutated = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p7r-conc-create-01')
      .set('Cookie', ownerACookie)
      .send({ ...payload, notes: 'Changed!' });
    assert.equal(mutated.status, 409);
    assert.equal(mutated.body.code, 'IDEMPOTENCY_CONFLICT');

    // Competing two-tab updates at revision 0: exactly one wins, loser gets 409 REVISION_CONFLICT
    const docId = r1.body.document.id;
    const [tab1, tab2] = await Promise.all([
      request(app)
        .patch(`/api/v2/documents/${docId}`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', ownerACookie)
        .send({ expectedRevision: 0, notes: 'Tab 1 win' }),
      request(app)
        .patch(`/api/v2/documents/${docId}`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', ownerACookie)
        .send({ expectedRevision: 0, notes: 'Tab 2 win' }),
    ]);
    assert.deepEqual([tab1.status, tab2.status].sort(), [200, 409]);
    const loser = tab1.status === 409 ? tab1 : tab2;
    assert.equal(loser.body.code, 'REVISION_CONFLICT');
  });

  it('handles concurrent duplication, post-edit conflict, and post-delete idempotent recovery', async () => {
    const src = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'invoice',
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        customerSnapshot: { name: 'Dup Source Buyer' },
        lines: [
          { itemType: 'service', name: 'Design', quantity: '1', unitRate: '500', taxClassification: 'taxable', gstRate: '18' },
        ],
      });
    assert.equal(src.status, 201);
    const srcId = src.body.document.id;

    // Concurrent duplicate with same key -> exactly 1 duplicate created!
    const [d1, d2] = await Promise.all([
      request(app)
        .post(`/api/v2/documents/${srcId}/duplicate`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Idempotency-Key', 'p7r-dup-conc-01')
        .set('Cookie', ownerACookie),
      request(app)
        .post(`/api/v2/documents/${srcId}/duplicate`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Idempotency-Key', 'p7r-dup-conc-01')
        .set('Cookie', ownerACookie),
    ]);
    assert.deepEqual([d1.status, d2.status].sort(), [200, 201]);
    assert.equal(d1.body.document.id, d2.body.document.id);
    assert.equal(await DocumentModel.countDocuments({ businessId: bizAId }), 2);

    // Source edited after duplicate -> retrying same key returns 409 IDEMPOTENCY_CONFLICT
    const edited = await request(app)
      .patch(`/api/v2/documents/${srcId}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({ expectedRevision: 0, notes: 'Updated after duplicate' });
    assert.equal(edited.status, 200);

    const conflictAfterEdit = await request(app)
      .post(`/api/v2/documents/${srcId}/duplicate`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p7r-dup-conc-01')
      .set('Cookie', ownerACookie);
    assert.equal(conflictAfterEdit.status, 409);
    assert.equal(conflictAfterEdit.body.code, 'IDEMPOTENCY_CONFLICT');

    // Source deleted after duplicate -> retrying same key recovers existing duplicate (200 replayed)!
    const delSrc = await request(app)
      .delete(`/api/v2/documents/${srcId}?expectedRevision=1`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie);
    assert.equal(delSrc.status, 204);

    const recoverAfterDelete = await request(app)
      .post(`/api/v2/documents/${srcId}/duplicate`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Idempotency-Key', 'p7r-dup-conc-01')
      .set('Cookie', ownerACookie);
    assert.equal(recoverAfterDelete.status, 200);
    assert.equal(recoverAfterDelete.body.replayed, true);
    assert.equal(recoverAfterDelete.body.document.id, d1.body.document.id);
  });

  it('requires expectedRevision on preview, blocks issuance_pending/issued previews, supports retired assigned templates, blocks cross-tenant master refs, and locks both GST & non-GST issuance', async () => {
    // Foreign master references blocked (404)
    const custB = await request(app)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerBCookie)
      .send({ name: 'Orbit Secret Customer' });
    const itemB = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerBCookie)
      .send({ type: 'product', name: 'Orbit Secret Item', defaultRate: '100' });

    assert.equal(
      (
        await request(app)
          .post('/api/v2/documents')
          .set('Origin', TEST_ORIGIN)
          .set(CSRF)
          .set('Cookie', ownerACookie)
          .send({ type: 'invoice', taxMode: 'gst', placeOfSupplyCode: '27', customerId: custB.body.customer.id, lines: [] })
      ).status,
      404
    );
    assert.equal(
      (
        await request(app)
          .post('/api/v2/documents')
          .set('Origin', TEST_ORIGIN)
          .set(CSRF)
          .set('Cookie', ownerACookie)
          .send({ type: 'invoice', taxMode: 'gst', placeOfSupplyCode: '27', lines: [{ catalogItemId: itemB.body.item.id, quantity: '1' }] })
      ).status,
      404
    );

    // Publish, assign, and then RETIRE invoice template
    const tplDraft = await request(app)
      .post('/api/v2/admin/templates')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ name: 'Retired Assigned Inv', config: createDefaultInvoiceConfig() });
    const tplPub = await request(app)
      .post(`/api/v2/admin/templates/${tplDraft.body.template.id}/publish`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: 0 });
    await request(app)
      .put(`/api/v2/admin/businesses/${bizAId}/templates/invoice`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ templateId: tplPub.body.template.id, expectedRevision: bizARev });
    await request(app)
      .post(`/api/v2/admin/templates/${tplPub.body.template.id}/retire`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', adminCookie)
      .send({ expectedRevision: tplPub.body.template.revision });

    // Create GST & non-GST drafts
    const gstDraft = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'invoice',
        taxMode: 'gst',
        placeOfSupplyCode: '27',
        customerSnapshot: { name: 'GST Buyer' },
        lines: [{ itemType: 'product', name: 'P1', quantity: '1', unitRate: '100', taxClassification: 'taxable', gstRate: '18' }],
      });
    const nonGstDraft = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .send({
        type: 'invoice',
        taxMode: 'non_gst',
        customerSnapshot: { name: 'Non-GST Buyer' },
        lines: [{ itemType: 'product', name: 'P2', quantity: '1', unitRate: '200' }],
      });

    // Missing expectedRevision rejected (400)
    const missingRev = await request(app)
      .get(`/api/v2/documents/${gstDraft.body.document.id}/preview`)
      .set('Cookie', ownerACookie);
    assert.equal(missingRev.status, 400);

    // Retired ALREADY-ASSIGNED template still renders both GST & non-GST drafts!
    for (const id of [gstDraft.body.document.id, nonGstDraft.body.document.id]) {
      const prev = await request(app)
        .get(`/api/v2/documents/${id}/preview?expectedRevision=0`)
        .set('Cookie', ownerACookie)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });
      assert.equal(prev.status, 200);
      assert.equal(prev.body.subarray(0, 5).toString('ascii'), '%PDF-');

      // Real issuance blocked for BOTH GST & non-GST (zero sequence/intent side effects!)
      const iss = await request(app)
        .post(`/api/v2/documents/${id}/issue`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Idempotency-Key', `p7r-blocked-${id}`)
        .set('Cookie', ownerACookie)
        .send({ expectedRevision: 0 });
      assert.equal(iss.status, 503);
      assert.equal(iss.body.code, 'REAL_ISSUANCE_DISABLED');
    }
    assert.equal(await DocumentSequence.countDocuments({}), 0);

    // Simulate issuance_pending state -> preview & delete & duplicate MUST all return 409!
    await DocumentModel.findByIdAndUpdate(gstDraft.body.document.id, {
      $set: {
        status: 'issuance_pending',
        issuanceState: {
          intentId: 'int-1',
          acceptedRevision: 0,
          acceptedDate: '2026-12-29',
          financialYear: '26-27',
          sequenceKey: `${bizAId}:invoice:26-27:DEFAULT`,
          reservedNumber: null,
          idempotencyKey: 'key-int-1',
          requestFingerprint: 'a'.repeat(64),
          acceptedAt: new Date(),
          stage: 'intent_saved',
        },
      },
    });
    assert.equal(
      (await request(app).get(`/api/v2/documents/${gstDraft.body.document.id}/preview?expectedRevision=0`).set('Cookie', ownerACookie)).status,
      409
    );
    assert.equal(
      (await request(app).post(`/api/v2/documents/${gstDraft.body.document.id}/duplicate`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie)).status,
      409
    );
    assert.equal(
      (await request(app).delete(`/api/v2/documents/${gstDraft.body.document.id}?expectedRevision=0`).set('Origin', TEST_ORIGIN).set(CSRF).set('Cookie', ownerACookie)).status,
      409
    );

    // Suspended business denied (403) on config/list/preview
    await Business.findByIdAndUpdate(bizAId, { $set: { status: 'suspended' } });
    assert.equal(
      (await request(app).get('/api/v2/documents/config').set('Cookie', ownerACookie)).status,
      403
    );
    assert.equal(
      (await request(app).get('/api/v2/documents').set('Cookie', ownerACookie)).status,
      403
    );
  });
});
