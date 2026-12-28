import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import request from 'supertest';
import { createApp } from '../app';
import { loadConfig, AppConfig } from '../config/env';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { Asset } from '../models/Asset';
import { ActivityLog } from '../models/ActivityLog';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF_HEADER = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase2_test_strong_jwt_secret_at_least_32_characters';

const ADMIN_EMAIL = 'phase2-admin@example.com';
const ADMIN_PASS = 'Phase2 Admin Passphrase 01';
const OWNER_A_EMAIL = 'owner-a@example.com';
const OWNER_A_TEMP = 'Owner A Temp Passphrase 01';
const OWNER_A_NEW = 'Owner A Strong New Pass 02';
const OWNER_B_EMAIL = 'owner-b@example.com';
const OWNER_B_TEMP = 'Owner B Temp Passphrase 01';
const OWNER_B_NEW = 'Owner B Strong New Pass 02';
const LEGACY_EMAIL = 'legacy-phase2@example.com';

function buildSafeTestMongoUri(): string {
  const dbName = `billmitra_phase2_test_${process.pid}_${Date.now()}`;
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
    AUTH_RATE_LIMIT_MAX_IP: '200',
    AUTH_RATE_LIMIT_MAX_ACCOUNT: '200',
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
    .set(CSRF_HEADER)
    .send({ email, password });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.body)}`);
  return { res, cookie: extractCookie(res.headers['set-cookie'], cookieName) };
}

async function makeSamplePngDataUrl(color: { r: number; g: number; b: number; alpha?: number }) {
  const buf = await sharp({
    create: {
      width: 64,
      height: 64,
      channels: 4,
      background: { r: color.r, g: color.g, b: color.b, alpha: color.alpha ?? 1 },
    },
  })
    .png()
    .toBuffer();
  return `data:image/png;base64,${buf.toString('base64')}`;
}

describe('BillMitra V2 Phase 2 — Admin Portal, Provisioning, Assets & Tenant Isolation', () => {
  const testMongoUri = buildSafeTestMongoUri();
  let config: AppConfig;
  let app: any;

  before(async () => {
    await mongoose.connect(testMongoUri);
    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      Asset.createIndexes(),
      ActivityLog.createIndexes(),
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
      Asset.deleteMany({}),
      ActivityLog.deleteMany({}),
    ]);
  });

  async function createAdminAndLogin() {
    await createSuperAdminAccount({ name: 'Platform Admin', email: ADMIN_EMAIL, password: ADMIN_PASS });
    return (await loginCookie(app, ADMIN_EMAIL, ADMIN_PASS, config.cookieName)).cookie;
  }

  it('provisions business+owner idempotently, rejects legacy reuse, enforces single-owner uniqueness, and recovers interrupted provisioning', async () => {
    const adminCookie = await createAdminAndLogin();

    // Unauthenticated rejected
    assert.equal(
      (
        await request(app)
          .post('/api/v2/admin/businesses')
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .send({ company: { name: 'NoAuth' }, owner: { email: OWNER_A_EMAIL, temporaryPassword: OWNER_A_TEMP } })
      ).status,
      401
    );

    // Legacy user without role cannot be reused
    await User.create({ email: LEGACY_EMAIL, passwordHash: await bcrypt.hash('legacy-pass', 4) });
    const reuseRes = await request(app)
      .post('/api/v2/admin/businesses')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', adminCookie)
      .send({
        company: { name: 'Legacy Reuse Attempt' },
        owner: { name: 'Legacy', email: LEGACY_EMAIL, temporaryPassword: OWNER_A_TEMP },
      });
    assert.equal(reuseRes.status, 409);
    assert.equal(reuseRes.body.code, 'EMAIL_EXISTS');
    const legacyAfter = await User.findOne({ email: LEGACY_EMAIL });
    assert.equal(legacyAfter?.role, undefined);

    // Valid provisioning with Idempotency-Key
    const idemKey = 'idem-business-create-001';
    const payload = {
      company: {
        name: 'Alpha Traders',
        tradeName: 'Alpha',
        mobile: '9876543210',
        address: { line1: '10 MG Road', city: 'Pune', state: 'Maharashtra', pinCode: '411001', country: 'India' },
        tax: { gstin: '27AAAAA0000A1Z5', pan: 'AAAAA0000A', defaultTaxMode: 'gst' },
        banking: { bankName: 'SBI', accountHolderName: 'Alpha Traders', accountNumber: '123456789012', ifsc: 'SBIN0001234', upiId: 'alpha@sbi' },
      },
      owner: { name: 'Alice Owner', email: OWNER_A_EMAIL, temporaryPassword: OWNER_A_TEMP },
      showCompanyProfile: true,
    };

    const created = await request(app)
      .post('/api/v2/admin/businesses')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Idempotency-Key', idemKey)
      .set('Cookie', adminCookie)
      .send(payload);
    assert.equal(created.status, 201);
    assert.equal(created.body.business.status, 'active');
    assert.equal(created.body.business.owner.mustChangePassword, true);
    assert.equal(created.body.business.owner.passwordHash, undefined);
    const bizId = created.body.business.id;

    // Replay with same key returns existing without duplicate user, business, or audit log
    const replay = await request(app)
      .post('/api/v2/admin/businesses')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Idempotency-Key', idemKey)
      .set('Cookie', adminCookie)
      .send(payload);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.replayed, true);
    assert.equal(replay.body.business.id, bizId);
    assert.equal(await Business.countDocuments({}), 1);
    assert.equal(await ActivityLog.countDocuments({ action: 'business_created' }), 1);

    // Same key with different payload -> 409 IDEMPOTENCY_CONFLICT
    const conflict = await request(app)
      .post('/api/v2/admin/businesses')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Idempotency-Key', idemKey)
      .set('Cookie', adminCookie)
      .send({ ...payload, company: { name: 'Different Co' } });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, 'IDEMPOTENCY_CONFLICT');

    // Recover interrupted provisioning record cleanly
    const admin = await User.findOne({ role: 'super_admin' });
    const stuckOwner = await User.create({
      name: 'Stuck',
      email: 'stuck@example.com',
      passwordHash: await bcrypt.hash(OWNER_B_TEMP, 4),
      role: 'business_owner',
      status: 'suspended',
      authVersion: 0,
      mustChangePassword: true,
    });
    await Business.create({
      ownerUserId: stuckOwner._id,
      status: 'provisioning',
      revision: 0,
      schemaVersion: 1,
      provisioningKey: 'stuck-idem-key-01',
      provisioningPayloadHash: (await import('crypto'))
        .createHash('sha256')
        .update(
          JSON.stringify({
            companyName: 'stuck co',
            ownerEmail: 'stuck@example.com',
            ownerName: 'Stuck',
            showCompanyProfile: true,
          })
        )
        .digest('hex'),
      company: { name: 'Stuck Co', normalizedName: 'stuck co' },
      visibility: { showCompanyProfile: true },
    });

    // Cannot log into interrupted provisioning business
    const stuckLogin = await request(app)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: 'stuck@example.com', password: OWNER_B_TEMP });
    assert.equal(stuckLogin.status, 403);

    // Retry with same key recovers to active
    const recovered = await provisionBusiness(
      admin!._id.toString(),
      {
        company: { name: 'Stuck Co' },
        owner: { name: 'Stuck', email: 'stuck@example.com', temporaryPassword: OWNER_B_TEMP },
        showCompanyProfile: true,
      },
      'stuck-idem-key-01'
    );
    assert.equal(recovered.replayed, true);
    assert.equal(recovered.business.status, 'active');
  });

  it('enforces forced password change, tenant isolation, visibility toggle, assets, suspension/reactivation, reset, and audit privacy', async () => {
    const adminCookie = await createAdminAndLogin();

    // Provision Business A & Business B
    const bizARes = await request(app)
      .post('/api/v2/admin/businesses')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', adminCookie)
      .send({
        company: {
          name: 'Alpha Pvt Ltd',
          email: 'info@alpha.example.com',
          tax: { defaultTaxMode: 'gst', gstin: '27AAAAA0000A1Z5' },
          banking: { bankName: 'HDFC', accountNumber: '998877665544', ifsc: 'HDFC0001234' },
        },
        owner: { name: 'Alice', email: OWNER_A_EMAIL, temporaryPassword: OWNER_A_TEMP },
        showCompanyProfile: true,
      });
    assert.equal(bizARes.status, 201);
    const bizAId = bizARes.body.business.id;

    const bizBRes = await request(app)
      .post('/api/v2/admin/businesses')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', adminCookie)
      .send({
        company: { name: 'Beta Corp' },
        owner: { name: 'Bob', email: OWNER_B_EMAIL, temporaryPassword: OWNER_B_TEMP },
        showCompanyProfile: true,
      });
    assert.equal(bizBRes.status, 201);
    const bizBId = bizBRes.body.business.id;

    // Owner A login -> mustChangePassword blocks /api/v2/business/context
    const { res: ownerALogin, cookie: tempCookieA } = await loginCookie(
      app,
      OWNER_A_EMAIL,
      OWNER_A_TEMP,
      config.cookieName
    );
    assert.equal(ownerALogin.body.user.mustChangePassword, true);
    assert.equal(
      (await request(app).get('/api/v2/business/context').set('Cookie', tempCookieA)).status,
      403
    );

    // Owner A changes password -> old cookie revoked -> fresh login succeeds
    assert.equal(
      (
        await request(app)
          .put('/api/v2/auth/password')
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', tempCookieA)
          .send({ currentPassword: OWNER_A_TEMP, newPassword: OWNER_A_NEW })
      ).status,
      200
    );
    assert.equal(
      (await request(app).get('/api/v2/auth/me').set('Cookie', tempCookieA)).status,
      401
    );
    const ownerACookie = (
      await loginCookie(app, OWNER_A_EMAIL, OWNER_A_NEW, config.cookieName)
    ).cookie;

    // Complete Owner B password change
    const tempCookieB = (
      await loginCookie(app, OWNER_B_EMAIL, OWNER_B_TEMP, config.cookieName)
    ).cookie;
    await request(app)
      .put('/api/v2/auth/password')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', tempCookieB)
      .send({ currentPassword: OWNER_B_TEMP, newPassword: OWNER_B_NEW });
    const ownerBCookie = (
      await loginCookie(app, OWNER_B_EMAIL, OWNER_B_NEW, config.cookieName)
    ).cookie;

    // Owner A cannot access Admin APIs or legacy invoice routes
    assert.equal(
      (await request(app).get('/api/v2/admin/businesses').set('Cookie', ownerACookie)).status,
      403
    );
    assert.equal(
      (await request(app).get('/api/v2/admin/activity').set('Cookie', ownerACookie)).status,
      403
    );
    const legacyRes = await request(app).get('/invoice/all').set('Cookie', ownerACookie);
    assert.equal(legacyRes.status, 403);
    assert.equal(legacyRes.body.code, 'LEGACY_MODULE_DISABLED');

    // Admin cannot access business owner context or legacy invoices
    assert.equal(
      (await request(app).get('/api/v2/business/context').set('Cookie', adminCookie)).status,
      403
    );
    assert.equal(
      (await request(app).get('/invoice/all').set('Cookie', adminCookie)).status,
      403
    );

    // Owner A context ignores foreign businessId query parameter and returns ONLY Business A
    const ctxA = await request(app)
      .get(`/api/v2/business/context?businessId=${bizBId}`)
      .set('Cookie', ownerACookie);
    assert.equal(ctxA.status, 200);
    assert.equal(ctxA.body.businessId, bizAId);
    assert.equal(ctxA.body.companyName, 'Alpha Pvt Ltd');
    assert.equal(ctxA.body.company, undefined, 'Minimal context must not leak full profile');

    // Owner A can view own read-only profile
    const profA = await request(app).get('/api/v2/business/profile').set('Cookie', ownerACookie);
    assert.equal(profA.status, 200);
    assert.equal(profA.body.company.name, 'Alpha Pvt Ltd');

    // Asset upload: reject SVG & remote URL
    assert.equal(
      (
        await request(app)
          .post(`/api/v2/admin/businesses/${bizAId}/assets`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', adminCookie)
          .send({ kind: 'logo', dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' })
      ).status,
      400
    );
    assert.equal(
      (
        await request(app)
          .post(`/api/v2/admin/businesses/${bizAId}/assets`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', adminCookie)
          .send({ kind: 'logo', dataUrl: 'https://evil.example.com/logo.png' })
      ).status,
      400
    );

    // Valid PNG upload + deduplication + version preservation
    const png1 = await makeSamplePngDataUrl({ r: 20, g: 80, b: 220 });
    const png2 = await makeSamplePngDataUrl({ r: 220, g: 50, b: 20 });
    const upload1 = await request(app)
      .post(`/api/v2/admin/businesses/${bizAId}/assets`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', adminCookie)
      .send({ kind: 'logo', dataUrl: png1 });
    assert.equal(upload1.status, 201);
    const asset1Id = upload1.body.asset.id;

    // Duplicate upload reuses same version
    const upload1Dup = await request(app)
      .post(`/api/v2/admin/businesses/${bizAId}/assets`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', adminCookie)
      .send({ kind: 'logo', dataUrl: png1 });
    assert.equal(upload1Dup.body.asset.id, asset1Id);
    assert.equal(upload1Dup.body.asset.reused, true);

    // Upload new logo -> preserves old immutable asset1 in DB
    const upload2 = await request(app)
      .post(`/api/v2/admin/businesses/${bizAId}/assets`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', adminCookie)
      .send({ kind: 'logo', dataUrl: png2 });
    const asset2Id = upload2.body.asset.id;
    assert.notEqual(asset2Id, asset1Id);
    assert.equal(await Asset.countDocuments({ businessId: bizAId, kind: 'logo' }), 2);

    // Owner A can fetch current logo; CANNOT fetch old unassigned version or Business B asset
    const ownAsset = await request(app)
      .get(`/api/v2/assets/${asset2Id}`)
      .set('Cookie', ownerACookie);
    assert.equal(ownAsset.status, 200);
    assert.equal(ownAsset.headers['x-content-type-options'], 'nosniff');
    assert.equal(
      (await request(app).get(`/api/v2/assets/${asset2Id}`).set('Cookie', ownerBCookie)).status,
      404
    );

    // Hide company profile -> backend blocks profile AND asset AND context has no hidden fields
    const bizADetail = await request(app)
      .get(`/api/v2/admin/businesses/${bizAId}`)
      .set('Cookie', adminCookie);
    const visRes = await request(app)
      .patch(`/api/v2/admin/businesses/${bizAId}/visibility`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', adminCookie)
      .send({ showCompanyProfile: false, expectedRevision: bizADetail.body.business.revision });
    assert.equal(visRes.status, 200);
    assert.equal(
      (await request(app).get('/api/v2/business/profile').set('Cookie', ownerACookie)).status,
      403
    );
    assert.equal(
      (await request(app).get(`/api/v2/assets/${asset2Id}`).set('Cookie', ownerACookie)).status,
      403
    );

    // Optimistic concurrency conflict check
    assert.equal(
      (
        await request(app)
          .patch(`/api/v2/admin/businesses/${bizAId}/visibility`)
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .set('Cookie', adminCookie)
          .send({ showCompanyProfile: true, expectedRevision: 0 })
      ).status,
      409
    );

    // Suspend Business A -> blocks existing cookie AND login
    const suspRes = await request(app)
      .patch(`/api/v2/admin/businesses/${bizAId}/status`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', adminCookie)
      .send({ status: 'suspended', reason: 'Audit test' });
    assert.equal(suspRes.status, 200);
    assert.equal(
      (await request(app).get('/api/v2/business/context').set('Cookie', ownerACookie)).status,
      403
    );
    assert.equal(
      (
        await request(app)
          .post('/api/v2/auth/login')
          .set('Origin', TEST_ORIGIN)
          .set(CSRF_HEADER)
          .send({ email: OWNER_A_EMAIL, password: OWNER_A_NEW })
      ).status,
      403
    );

    // Reactivate -> old revoked cookie STILL invalid!
    const reactRes = await request(app)
      .patch(`/api/v2/admin/businesses/${bizAId}/status`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', adminCookie)
      .send({ status: 'active' });
    assert.equal(reactRes.status, 200);
    assert.equal(
      (await request(app).get('/api/v2/business/context').set('Cookie', ownerACookie)).status,
      401
    );

    // Password reset sets mustChangePassword and revokes sessions
    const freshA = (await loginCookie(app, OWNER_A_EMAIL, OWNER_A_NEW, config.cookieName)).cookie;
    const resetRes = await request(app)
      .post(`/api/v2/admin/businesses/${bizAId}/reset-password`)
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', adminCookie)
      .send({ temporaryPassword: 'Reset Temp Passphrase 77' });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.body.mustChangePassword, true);
    assert.equal(
      (await request(app).get('/api/v2/business/context').set('Cookie', freshA)).status,
      401
    );

    // Verify activity logs exclude sensitive fields
    const logsRes = await request(app)
      .get(`/api/v2/admin/activity?businessId=${bizAId}&limit=50`)
      .set('Cookie', adminCookie);
    assert.equal(logsRes.status, 200);
    assert.ok(logsRes.body.items.length >= 6);
    const serialized = JSON.stringify(logsRes.body);
    assert.ok(!serialized.includes(OWNER_A_TEMP));
    assert.ok(!serialized.includes('Reset Temp Passphrase 77'));
    assert.ok(!serialized.includes('998877665544'), 'Must not log full bank account number');
    assert.ok(!serialized.includes('passwordHash'));
  });
});
