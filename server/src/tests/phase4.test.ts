import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app';
import { loadConfig, AppConfig } from '../config/env';
import { errorHandler } from '../middlewares/errorHandler';
import { HttpError } from '../utils/httpError';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { ActivityLog } from '../models/ActivityLog';
import { Customer } from '../models/Customer';
import { Item } from '../models/Item';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF_HEADER = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase4_test_strong_jwt_secret_at_least_32_characters';

const ADMIN_EMAIL = 'phase4-admin@example.com';
const ADMIN_PASS = 'Phase4 Admin Passphrase 01';

const OWNER_A_EMAIL = 'p4-owner-a@example.com';
const OWNER_A_TEMP = 'Owner A Temp Passphrase 01';
const OWNER_A_NEW = 'Owner A Strong New Pass 02';

const OWNER_B_EMAIL = 'p4-owner-b@example.com';
const OWNER_B_TEMP = 'Owner B Temp Passphrase 01';
const OWNER_B_NEW = 'Owner B Strong New Pass 02';

function buildSafeTestMongoUri(): string {
  const dbName = `billmitra_phase4_test_${process.pid}_${Date.now()}`;
  const candidate = process.env.TEST_MONGO_URI?.trim() || `mongodb://127.0.0.1:27017/${dbName}`;
  if (/mongodb\+srv:/i.test(candidate)) {
    throw new Error('Refusing to run tests against Atlas/SRV URI.');
  }
  const parsed = new URL(candidate);
  if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error('Refusing to run tests against non-local DB.');
  }
  const targetDb = parsed.pathname.replace(/^\//, '').split('?')[0];
  if (!targetDb || targetDb === 'billmitra' || !/test/i.test(targetDb)) {
    throw new Error(`Refusing to run tests against non-test DB "${targetDb}".`);
  }
  return candidate;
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

async function loginAndGetCookie(
  app: any,
  email: string,
  password: string,
  cookieName: string
): Promise<string> {
  const res = await request(app)
    .post('/api/v2/auth/login')
    .set('Origin', TEST_ORIGIN)
    .set(CSRF_HEADER)
    .send({ email, password });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.body)}`);
  return extractCookie(res.headers['set-cookie'], cookieName);
}

async function changePasswordAndRelogin(
  app: any,
  email: string,
  tempPass: string,
  newPass: string,
  cookieName: string
): Promise<string> {
  const tempCookie = await loginAndGetCookie(app, email, tempPass, cookieName);
  const changeRes = await request(app)
    .put('/api/v2/auth/password')
    .set('Origin', TEST_ORIGIN)
    .set(CSRF_HEADER)
    .set('Cookie', tempCookie)
    .send({ currentPassword: tempPass, newPassword: newPass });
  assert.equal(changeRes.status, 200, `Password change failed: ${JSON.stringify(changeRes.body)}`);
  return loginAndGetCookie(app, email, newPass, cookieName);
}

describe('BillMitra V2 Phase 4 — Customer Master & Unified Item Catalog', () => {
  const testMongoUri = buildSafeTestMongoUri();
  let config: AppConfig;
  let app: any;
  let adminCookie = '';
  let ownerACookie = '';
  let ownerBCookie = '';
  let businessAId = '';
  let businessBId = '';

  before(async () => {
    await mongoose.connect(testMongoUri);
    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      ActivityLog.createIndexes(),
      Customer.createIndexes(),
      Item.createIndexes(),
    ]);
    config = makeTestConfig();
    app = createApp({ config });
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      const dbName = mongoose.connection.name;
      if (/test/i.test(dbName) && dbName !== 'billmitra') {
        await mongoose.connection.dropDatabase();
      }
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Business.deleteMany({}),
      ActivityLog.deleteMany({}),
      Customer.deleteMany({}),
      Item.deleteMany({}),
    ]);

    const admin = await createSuperAdminAccount({
      name: 'Phase4 Admin',
      email: ADMIN_EMAIL,
      password: ADMIN_PASS,
    });

    const bizA = await provisionBusiness(
      admin.id,
      {
        company: { name: 'Alpha Valves Pvt Ltd' },
        owner: { name: 'Owner Alpha', email: OWNER_A_EMAIL, temporaryPassword: OWNER_A_TEMP },
        showCompanyProfile: false, // Explicitly verify hidden profile does NOT block masters.
      },
      'p4-biz-a-key-001'
    );
    businessAId = bizA.business.id;

    const bizB = await provisionBusiness(
      admin.id,
      {
        company: { name: 'Beta Engineering Co' },
        owner: { name: 'Owner Beta', email: OWNER_B_EMAIL, temporaryPassword: OWNER_B_TEMP },
        showCompanyProfile: true,
      },
      'p4-biz-b-key-002'
    );
    businessBId = bizB.business.id;

    adminCookie = await loginAndGetCookie(app, ADMIN_EMAIL, ADMIN_PASS, config.cookieName);
    ownerACookie = await changePasswordAndRelogin(
      app,
      OWNER_A_EMAIL,
      OWNER_A_TEMP,
      OWNER_A_NEW,
      config.cookieName
    );
    ownerBCookie = await changePasswordAndRelogin(
      app,
      OWNER_B_EMAIL,
      OWNER_B_TEMP,
      OWNER_B_NEW,
      config.cookieName
    );
  });

  it('verifies unique partial index exists on items collection', async () => {
    const indexes = await Item.collection.indexes();
    const uniqueIdx = indexes.find((idx) => idx.name === 'unique_business_item_code');
    assert.ok(uniqueIdx, 'Expected unique_business_item_code index');
    assert.equal(uniqueIdx.unique, true);
    assert.deepEqual(uniqueIdx.partialFilterExpression, {
      normalizedCode: { $type: 'string', $gt: '' },
    });
  });

  it('handles full customer lifecycle, duplicate warning/confirm, archived match, lock, and CAS', async () => {
    // 1. Minimal create (name only)
    const minRes = await request(app)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ name: 'Bharat Traders' });
    assert.equal(minRes.status, 201);
    assert.equal(minRes.body.customer.businessId, businessAId);
    assert.equal(minRes.body.customer.active, true);
    assert.equal(minRes.body.customer.revision, 0);
    const firstId = minRes.body.customer.id;

    // 2. Duplicate warning on matching name
    const dupWarn = await request(app)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({
        name: 'bharat traders',
        phone: '+91 98765 43210',
        gstin: '27AAPFU0939F1ZV',
        email: 'billing@bharat.example',
        billingAddress: {
          line1: 'Plot 12, MIDC',
          city: 'Pune',
          state: 'Maharashtra',
          stateCode: '27',
          pinCode: '411018',
        },
        shippingAddress: {
          line1: 'Gate 2, Warehouse',
          city: 'Pune',
          state: 'Maharashtra',
          stateCode: '27',
          pinCode: '411018',
        },
      });
    assert.equal(dupWarn.status, 409);
    assert.equal(dupWarn.body.code, 'DUPLICATE_CONFIRMATION_REQUIRED');
    assert.equal(dupWarn.body.duplicates.length, 1);
    assert.deepEqual(dupWarn.body.duplicates[0].matchedFields, ['name']);

    // 3. Explicit confirmation saves duplicate
    const confirmedRes = await request(app)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({
        name: 'Bharat Traders',
        phone: '+91 98765 43210',
        gstin: '27AAPFU0939F1ZV',
        email: 'billing@bharat.example',
        confirmDuplicates: true,
      });
    assert.equal(confirmedRes.status, 201);
    const secondId = confirmedRes.body.customer.id;

    // 4. Editing own record without changing colliding fields (excluding self) succeeds cleanly?
    // Rename second to unique name, verify self exclusion against its own phone/email/gstin
    const editSelfRes = await request(app)
      .patch(`/api/v2/customers/${secondId}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({
        name: 'Bharat Traders West',
        phone: '+91 98765 43210',
        gstin: '27AAPFU0939F1ZV',
        email: 'billing@bharat.example',
        notes: 'Branch updated',
        expectedRevision: 0,
      });
    assert.equal(editSelfRes.status, 200);
    assert.equal(editSelfRes.body.customer.revision, 1);
    assert.equal(editSelfRes.body.customer.notes, 'Branch updated');

    // 5. Stale revision returns 409 REVISION_CONFLICT
    const staleRes = await request(app)
      .patch(`/api/v2/customers/${secondId}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ name: 'Stale Write', expectedRevision: 0 });
    assert.equal(staleRes.status, 409);
    assert.equal(staleRes.body.code, 'REVISION_CONFLICT');

    // 6. Concurrent edits: exactly one succeeds
    const [r1, r2] = await Promise.all([
      request(app)
        .patch(`/api/v2/customers/${secondId}`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF_HEADER)
        .set('Cookie', ownerACookie)
        .send({ name: 'Race One', phone: '+91 98765 43210', expectedRevision: 1 }),
      request(app)
        .patch(`/api/v2/customers/${secondId}`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF_HEADER)
        .set('Cookie', ownerACookie)
        .send({ name: 'Race Two', phone: '+91 98765 43210', expectedRevision: 1 }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    // 7. Archive first customer; edit locked while archived
    const archRes = await request(app)
      .patch(`/api/v2/customers/${firstId}/status`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ status: 'archived', expectedRevision: 0 });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.body.customer.active, false);

    const lockedEdit = await request(app)
      .patch(`/api/v2/customers/${firstId}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ name: 'Cannot Edit Archived', expectedRevision: 1 });
    assert.equal(lockedEdit.status, 409);
    assert.equal(lockedEdit.body.code, 'ARCHIVED_RECORD_LOCKED');

    // 8. Duplicate warning includes archived match clearly
    const archDup = await request(app)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ name: 'Bharat Traders' });
    assert.equal(archDup.status, 409);
    assert.equal(archDup.body.code, 'DUPLICATE_CONFIRMATION_REQUIRED');
    assert.equal(archDup.body.duplicates[0].active, false);

    // 9. Restore customer
    const restoreRes = await request(app)
      .patch(`/api/v2/customers/${firstId}/status`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ status: 'active', expectedRevision: 1 });
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.body.customer.active, true);

    // 10. Search prefix & metacharacter safety
    const searchRes = await request(app)
      .get('/api/v2/customers?q=919876&status=all')
      .set('Cookie', ownerACookie);
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.items.length, 1);

    const metaRes = await request(app)
      .get('/api/v2/customers?q=.*%5B(a-z')
      .set('Cookie', ownerACookie);
    assert.equal(metaRes.status, 200);
    assert.equal(metaRes.body.items.length, 0);
  });

  it('handles unified items catalog, code uniqueness, exact Decimal128 rates, HSN leading zero, and CAS', async () => {
    // 1. Create product, service, job_work
    const prod = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({
        type: 'product',
        name: 'Industrial Ball Valve',
        code: 'IBV-25',
        unit: 'PCS',
        defaultRate: '125.5000',
        hsnSacCode: '0402',
      });
    assert.equal(prod.status, 201);
    assert.equal(prod.body.item.defaultRate, '125.5000');
    assert.equal(prod.body.item.hsnSacCode, '0402');

    // Multiple items without code must NOT collide
    const svc1 = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ type: 'service', name: 'Machine Installation', defaultRate: '0', unit: 'VISIT' });
    assert.equal(svc1.status, 201);
    assert.equal(svc1.body.item.defaultRate, '0');
    assert.equal(svc1.body.item.unit, 'VISIT');

    const jw1 = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ type: 'job_work', name: 'CNC Cutting', defaultRate: null });
    assert.equal(jw1.status, 201);
    assert.equal(jw1.body.item.defaultRate, null);

    // 2. Case-insensitive duplicate code rejected
    const dupCode = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ type: 'product', name: 'Another Valve', code: 'ibv-25' });
    assert.equal(dupCode.status, 409);
    assert.equal(dupCode.body.code, 'DUPLICATE_ITEM_CODE');

    // 3. Same code allowed in Business B
    const bizBSameCode = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerBCookie)
      .send({ type: 'product', name: 'Beta Valve', code: 'IBV-25' });
    assert.equal(bizBSameCode.status, 201);

    // 4. Archive product — code must remain reserved
    const archItem = await request(app)
      .patch(`/api/v2/items/${prod.body.item.id}/status`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ status: 'archived', expectedRevision: 0 });
    assert.equal(archItem.status, 200);

    const dupWithArchived = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ type: 'product', name: 'Reused Code Attempt', code: 'IbV-25' });
    assert.equal(dupWithArchived.status, 409);
    assert.equal(dupWithArchived.body.code, 'DUPLICATE_ITEM_CODE');

    // 5. Locked edit while archived
    const lockedItemEdit = await request(app)
      .patch(`/api/v2/items/${prod.body.item.id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ type: 'product', name: 'Blocked Edit', expectedRevision: 1 });
    assert.equal(lockedItemEdit.status, 409);
    assert.equal(lockedItemEdit.body.code, 'ARCHIVED_RECORD_LOCKED');

    // 6. Concurrent duplicate code submissions: 1 succeeds, 1 returns 409
    const [c1, c2] = await Promise.all([
      request(app)
        .post('/api/v2/items')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF_HEADER)
        .set('Cookie', ownerACookie)
        .send({ type: 'job_work', name: 'Welding A', code: 'RACE-01' }),
      request(app)
        .post('/api/v2/items')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF_HEADER)
        .set('Cookie', ownerACookie)
        .send({ type: 'job_work', name: 'Welding B', code: 'race-01' }),
    ]);
    assert.deepEqual([c1.status, c2.status].sort(), [201, 409]);
    const failedRace = c1.status === 409 ? c1 : c2;
    assert.equal(failedRace.body.code, 'DUPLICATE_ITEM_CODE');

    // 7. Invalid decimal rates rejected
    for (const badRate of ['-5', '12.34567', '1e3', '1000000000', 'abc', 12.5]) {
      const badRes = await request(app)
        .post('/api/v2/items')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF_HEADER)
        .set('Cookie', ownerACookie)
        .send({ type: 'product', name: 'Bad Rate', defaultRate: badRate });
      assert.equal(badRes.status, 400, `Expected 400 for rate ${String(badRate)}`);
    }

    // 8. Clear code on edit allows reuse later
    const winnerId = c1.status === 201 ? c1.body.item.id : c2.body.item.id;
    const clearCodeRes = await request(app)
      .patch(`/api/v2/items/${winnerId}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ type: 'job_work', name: 'Welding Cleared', code: '', expectedRevision: 0 });
    assert.equal(clearCodeRes.status, 200);
    assert.equal(clearCodeRes.body.item.code, '');

    const reuseCodeRes = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ type: 'service', name: 'New Race Code', code: 'RACE-01' });
    assert.equal(reuseCodeRes.status, 201);

    // 9. Filter by type & status
    const jwList = await request(app)
      .get('/api/v2/items?type=job_work&status=active')
      .set('Cookie', ownerACookie);
    assert.equal(jwList.status, 200);
    assert.equal(jwList.body.items.length, 2);
  });

  it('enforces tenant isolation, hidden-profile access, Super Admin denial, no DELETE, CSRF, and strict input validation', async () => {
    // Hidden company profile on Business A still denies /api/v2/business/profile
    const hiddenProfile = await request(app)
      .get('/api/v2/business/profile')
      .set('Cookie', ownerACookie);
    assert.equal(hiddenProfile.status, 403);
    assert.equal(hiddenProfile.body.code, 'PROFILE_HIDDEN');

    // Yet Business A can still create/list customers and items
    const custA = await request(app)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ name: 'Tenant A Secret Customer', gstin: '27AAACB1234F1Z5' });
    assert.equal(custA.status, 201);
    const custAId = custA.body.customer.id;

    const itemA = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ type: 'product', name: 'Tenant A Secret Part', code: 'SEC-A' });
    assert.equal(itemA.status, 201);
    const itemAId = itemA.body.item.id;

    // Cross-tenant Business B gets 404 on single-record read/edit/status & empty lists/no duplicate leak
    assert.equal(
      (await request(app).get(`/api/v2/customers/${custAId}`).set('Cookie', ownerBCookie)).status,
      404
    );
    assert.equal(
      (
        await request(app)
          .patch(`/api/v2/customers/${custAId}`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', ownerBCookie)
          .send({ name: 'Hijack', expectedRevision: 0 })
      ).status,
      404
    );
    assert.equal(
      (
        await request(app)
          .patch(`/api/v2/customers/${custAId}/status`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', ownerBCookie)
          .send({ status: 'archived', expectedRevision: 0 })
      ).status,
      404
    );
    assert.equal(
      (await request(app).get(`/api/v2/items/${itemAId}`).set('Cookie', ownerBCookie)).status,
      404
    );
    const dupCrossTenant = await request(app)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerBCookie)
      .send({ name: 'Tenant A Secret Customer', gstin: '27AAACB1234F1Z5' });
    assert.equal(dupCrossTenant.status, 201); // Never leaks Business A duplicate

    // Super Admin is denied (403)
    assert.equal(
      (await request(app).get('/api/v2/customers').set('Cookie', adminCookie)).status,
      403
    );
    assert.equal(
      (await request(app).get('/api/v2/items').set('Cookie', adminCookie)).status,
      403
    );

    // Unauthenticated is 401
    assert.equal((await request(app).get('/api/v2/customers')).status, 401);
    assert.equal((await request(app).get('/api/v2/items')).status, 401);

    // DELETE routes do not exist (404)
    assert.equal(
      (
        await request(app)
          .delete(`/api/v2/customers/${custAId}`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', ownerACookie)
      ).status,
      404
    );
    assert.equal(
      (
        await request(app)
          .delete(`/api/v2/items/${itemAId}`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', ownerACookie)
      ).status,
      404
    );

    // CSRF header required
    assert.equal(
      (
        await request(app)
          .post('/api/v2/customers')
          .set('Origin', TEST_ORIGIN)
          .set('Cookie', ownerACookie)
          .send({ name: 'No CSRF' })
      ).status,
      403
    );

    // Injected forbidden fields rejected
    for (const forbidden of [
      { name: 'Inject', businessId: businessBId },
      { name: 'Inject', ownerUserId: new mongoose.Types.ObjectId().toString() },
      { name: 'Inject', active: false },
      { name: 'Inject', revision: 99 },
    ]) {
      const injRes = await request(app)
        .post('/api/v2/customers')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF_HEADER)
        .set('Cookie', ownerACookie)
        .send(forbidden);
      assert.equal(injRes.status, 400);
    }

    // Unsafe query operator & invalid pagination rejected
    assert.equal(
      (await request(app).get('/api/v2/customers?q[$ne]=x').set('Cookie', ownerACookie)).status,
      400
    );
    assert.equal(
      (await request(app).get('/api/v2/customers?limit=101').set('Cookie', ownerACookie)).status,
      400
    );
    assert.equal(
      (await request(app).get('/api/v2/items?page=abc').set('Cookie', ownerACookie)).status,
      400
    );

    // Suspended business blocked
    await Business.findByIdAndUpdate(businessAId, { $set: { status: 'suspended' } });
    const suspRes = await request(app).get('/api/v2/customers').set('Cookie', ownerACookie);
    assert.equal(suspRes.status, 403);
    assert.equal(suspRes.body.code, 'BUSINESS_SUSPENDED');
  });

  it('supports genuine partial PATCH semantics, nested address merge, explicit clear, contactPerson search, effective duplicate detection, concurrent item-code update, and reserved error-key protection', async () => {
    // 1. Create richly populated customer
    const createCust = await request(app)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({
        name: 'Shree Ganesh Metals',
        contactPerson: 'Ramesh Kulkarni',
        phone: '+91 98220 11223',
        whatsapp: '+91 98220 11223',
        email: 'orders@ganeshmetals.example',
        gstin: '27AABCG1234F1Z2',
        pan: 'AABCG1234F',
        billingAddress: {
          line1: 'Plot 45, Bhosari MIDC',
          line2: 'Sector 7',
          city: 'Pune',
          state: 'Maharashtra',
          stateCode: '27',
          pinCode: '411026',
        },
        shippingAddress: {
          line1: 'Gate 9, Chakan Yard',
          line2: 'Phase II',
          city: 'Chakan',
          state: 'Maharashtra',
          stateCode: '27',
          pinCode: '410501',
        },
        notes: 'Call before dispatch',
      });
    assert.equal(createCust.status, 201);
    const custId = createCust.body.customer.id;

    // 2. Contact-person prefix search (case-insensitive)
    const cpSearch = await request(app)
      .get('/api/v2/customers?q=ramesh')
      .set('Cookie', ownerACookie);
    assert.equal(cpSearch.status, 200);
    assert.equal(cpSearch.body.items.length, 1);
    assert.equal(cpSearch.body.items[0].id, custId);

    // 3. Partial PATCH updating ONLY notes preserves all omitted fields & addresses
    const patchNotes = await request(app)
      .patch(`/api/v2/customers/${custId}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ notes: 'Updated dispatch note', expectedRevision: 0 });
    assert.equal(patchNotes.status, 200);
    const c1 = patchNotes.body.customer;
    assert.equal(c1.revision, 1);
    assert.equal(c1.notes, 'Updated dispatch note');
    assert.equal(c1.name, 'Shree Ganesh Metals');
    assert.equal(c1.contactPerson, 'Ramesh Kulkarni');
    assert.equal(c1.phone, '+91 98220 11223');
    assert.equal(c1.email, 'orders@ganeshmetals.example');
    assert.equal(c1.gstin, '27AABCG1234F1Z2');
    assert.equal(c1.pan, 'AABCG1234F');
    assert.equal(c1.billingAddress.line1, 'Plot 45, Bhosari MIDC');
    assert.equal(c1.billingAddress.pinCode, '411026');
    assert.equal(c1.shippingAddress.line1, 'Gate 9, Chakan Yard');

    // 4. Nested address partial PATCH preserves omitted subfields
    const patchAddr = await request(app)
      .patch(`/api/v2/customers/${custId}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({
        billingAddress: { city: 'Pimpri-Chinchwad' },
        expectedRevision: 1,
      });
    assert.equal(patchAddr.status, 200);
    assert.equal(patchAddr.body.customer.billingAddress.city, 'Pimpri-Chinchwad');
    assert.equal(patchAddr.body.customer.billingAddress.line1, 'Plot 45, Bhosari MIDC');
    assert.equal(patchAddr.body.customer.billingAddress.state, 'Maharashtra');
    assert.equal(patchAddr.body.customer.billingAddress.pinCode, '411026');
    assert.equal(patchAddr.body.customer.shippingAddress.city, 'Chakan');

    // 5. Explicit clearing removes ONLY targeted optional field (or null address)
    const clearEmailAndShip = await request(app)
      .patch(`/api/v2/customers/${custId}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ email: '', shippingAddress: null, expectedRevision: 2 });
    assert.equal(clearEmailAndShip.status, 200);
    assert.equal(clearEmailAndShip.body.customer.email, '');
    assert.equal(clearEmailAndShip.body.customer.shippingAddress.line1, '');
    assert.equal(clearEmailAndShip.body.customer.phone, '+91 98220 11223');
    assert.equal(clearEmailAndShip.body.customer.gstin, '27AABCG1234F1Z2');
    assert.equal(clearEmailAndShip.body.customer.billingAddress.city, 'Pimpri-Chinchwad');

    // 6. Required customer field cannot be cleared; empty PATCH rejected
    assert.equal(
      (
        await request(app)
          .patch(`/api/v2/customers/${custId}`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', ownerACookie)
          .send({ name: '', expectedRevision: 3 })
      ).status,
      400
    );
    assert.equal(
      (
        await request(app)
          .patch(`/api/v2/customers/${custId}`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', ownerACookie)
          .send({ expectedRevision: 3 })
      ).status,
      400
    );

    // 7. Duplicate detection on partial PATCH evaluates merged effective values
    await request(app)
      .post('/api/v2/customers')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({
        name: 'Ganesh Branch Two',
        phone: '+91 98220 11223',
        confirmDuplicates: true,
      });

    const mergedDup = await request(app)
      .patch(`/api/v2/customers/${custId}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ name: 'Ganesh Branch Two', expectedRevision: 3 });
    assert.equal(mergedDup.status, 409);
    assert.equal(mergedDup.body.code, 'DUPLICATE_CONFIRMATION_REQUIRED');
    // Must detect BOTH the patched name AND the preserved existing phone!
    assert.ok(mergedDup.body.duplicates[0].matchedFields.includes('name'));
    assert.ok(mergedDup.body.duplicates[0].matchedFields.includes('phone'));

    // 8. Partial item PATCH preserves omitted fields & explicitly clears only targeted fields
    const item1 = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({
        type: 'product',
        name: 'Brass Flange',
        code: 'BF-100',
        description: '50mm forged brass',
        unit: 'PCS',
        defaultRate: '245.7525',
        hsnSacCode: '07412',
      });
    assert.equal(item1.status, 201);
    const item1Id = item1.body.item.id;

    const patchItemName = await request(app)
      .patch(`/api/v2/items/${item1Id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ name: 'Brass Flange Heavy', expectedRevision: 0 });
    assert.equal(patchItemName.status, 200);
    assert.equal(patchItemName.body.item.name, 'Brass Flange Heavy');
    assert.equal(patchItemName.body.item.code, 'BF-100');
    assert.equal(patchItemName.body.item.description, '50mm forged brass');
    assert.equal(patchItemName.body.item.unit, 'PCS');
    assert.equal(patchItemName.body.item.defaultRate, '245.7525');
    assert.equal(patchItemName.body.item.hsnSacCode, '07412');

    // Explicit clearing of defaultRate only
    const clearRate = await request(app)
      .patch(`/api/v2/items/${item1Id}`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ defaultRate: null, expectedRevision: 1 });
    assert.equal(clearRate.status, 200);
    assert.equal(clearRate.body.item.defaultRate, null);
    assert.equal(clearRate.body.item.code, 'BF-100');
    assert.equal(clearRate.body.item.hsnSacCode, '07412');

    // Required item fields cannot be cleared; empty PATCH rejected
    assert.equal(
      (
        await request(app)
          .patch(`/api/v2/items/${item1Id}`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', ownerACookie)
          .send({ name: '   ', expectedRevision: 2 })
      ).status,
      400
    );
    assert.equal(
      (
        await request(app)
          .patch(`/api/v2/items/${item1Id}`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', ownerACookie)
          .send({ type: '', expectedRevision: 2 })
      ).status,
      400
    );
    assert.equal(
      (
        await request(app)
          .patch(`/api/v2/items/${item1Id}`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', ownerACookie)
          .send({ expectedRevision: 2 })
      ).status,
      400
    );

    // 9. Item-code uniqueness survives concurrent PATCH updates on two separate items
    const item2 = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ type: 'service', name: 'Fitting A' });
    const item3 = await request(app)
      .post('/api/v2/items')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', ownerACookie)
      .send({ type: 'service', name: 'Fitting B' });

    const [p2, p3] = await Promise.all([
      request(app)
        .patch(`/api/v2/items/${item2.body.item.id}`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF_HEADER)
        .set('Cookie', ownerACookie)
        .send({ code: 'CONC-99', expectedRevision: 0 }),
      request(app)
        .patch(`/api/v2/items/${item3.body.item.id}`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF_HEADER)
        .set('Cookie', ownerACookie)
        .send({ code: 'conc-99', expectedRevision: 0 }),
    ]);
    assert.deepEqual([p2.status, p3.status].sort(), [200, 409]);
    const patchConflict = p2.status === 409 ? p2 : p3;
    assert.equal(patchConflict.body.code, 'DUPLICATE_ITEM_CODE');

    // 10. Verify errorHandler prevents details from overwriting reserved error keys
    let capturedStatus = 0;
    let capturedJson: any = null;
    const mockRes: any = {
      status(s: number) {
        capturedStatus = s;
        return this;
      },
      json(body: any) {
        capturedJson = body;
        return this;
      },
    };
    const maliciousErr = new HttpError(
      409,
      'Original safe message',
      'ORIGINAL_CODE',
      { field: 'Safe error' },
      {
        code: 'SPOOFED_CODE',
        message: 'Spoofed message',
        fieldErrors: { spoof: 'bad' },
        status: 200,
        stack: 'fake-stack',
        requestId: 'fake-id',
        duplicates: [{ id: 'x' }],
      }
    );
    errorHandler(maliciousErr, {} as any, mockRes, () => {});
    assert.equal(capturedStatus, 409);
    assert.equal(capturedJson.code, 'ORIGINAL_CODE');
    assert.equal(capturedJson.message, 'Original safe message');
    assert.deepEqual(capturedJson.fieldErrors, { field: 'Safe error' });
    assert.equal('status' in capturedJson, false);
    assert.equal('stack' in capturedJson, false);
    assert.equal('requestId' in capturedJson, false);
    assert.deepEqual(capturedJson.duplicates, [{ id: 'x' }]);
  });
});
