import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../app';
import { loadConfig, AppConfig } from '../config/env';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { ActivityLog } from '../models/ActivityLog';
import { createSuperAdminAccount, signSessionToken } from '../services/authService';
import { provisionBusiness, updateBusinessStatus } from '../services/businessService';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF_HEADER = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase2_reliability_jwt_secret_at_least_32_characters';
const ADMIN_EMAIL = 'rel-admin@example.com';
const ADMIN_PASS = 'Reliability Admin Pass 01';
const OWNER_EMAIL = 'rel-owner@example.com';
const OWNER_TEMP = 'Reliability Owner Temp 01';

function buildSafeTestMongoUri(): string {
  const dbName = `billmitra_phase2_rel_test_${process.pid}_${Date.now()}`;
  const candidate = `mongodb://127.0.0.1:27017/${dbName}`;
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

function payloadHashFor(companyName: string, ownerName: string, ownerEmail: string, showCompanyProfile: boolean) {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        companyName: companyName.trim().toLowerCase(),
        ownerEmail,
        ownerName,
        showCompanyProfile,
      })
    )
    .digest('hex');
}

describe('BillMitra V2 Phase 2 — Final Reliability & Failure-Recovery Verification', () => {
  const testMongoUri = buildSafeTestMongoUri();
  let config: AppConfig;
  let app: any;
  let adminId: string;

  before(async () => {
    await mongoose.connect(testMongoUri);
    await Promise.all([User.createIndexes(), Business.createIndexes(), ActivityLog.createIndexes()]);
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
    await Promise.all([User.deleteMany({}), Business.deleteMany({}), ActivityLog.deleteMany({})]);
    const admin = await createSuperAdminAccount({
      name: 'Rel Admin',
      email: ADMIN_EMAIL,
      password: ADMIN_PASS,
    });
    adminId = admin.id;
  });

  it('recovers cleanly from hard crash AFTER owner creation and BEFORE business creation (orphaned suspended owner)', async () => {
    const key = 'idem-orphan-owner-01';

    // Simulate hard crash after User.create() completed before Business.create() ran.
    const orphan = await User.create({
      name: 'Orphan Owner',
      email: OWNER_EMAIL,
      passwordHash: await bcrypt.hash(OWNER_TEMP, 4),
      role: 'business_owner',
      status: 'suspended',
      authVersion: 0,
      mustChangePassword: true,
      provisioningKey: key,
    });

    // Intermediate state MUST fail closed on login and cookie access.
    const loginRes = await request(app)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: OWNER_EMAIL, password: OWNER_TEMP });
    assert.equal(loginRes.status, 403);
    assert.equal(loginRes.body.code, 'ACCOUNT_SUSPENDED');

    const forged = `${config.cookieName}=${signSessionToken(orphan._id.toString(), 0, config)}`;
    assert.equal((await request(app).get('/api/v2/business/context').set('Cookie', forged)).status, 403);

    // Retry with DIFFERENT key must NOT reuse the orphaned owner.
    await assert.rejects(
      () =>
        provisionBusiness(
          adminId,
          {
            company: { name: 'Orphan Co' },
            owner: { name: 'Orphan Owner', email: OWNER_EMAIL, temporaryPassword: OWNER_TEMP },
            showCompanyProfile: true,
          },
          'different-key-999'
        ),
      /already exists/
    );

    // Retry with SAME key and DIFFERENT email must return IDEMPOTENCY_CONFLICT.
    await assert.rejects(
      () =>
        provisionBusiness(
          adminId,
          {
            company: { name: 'Orphan Co' },
            owner: { name: 'Orphan Owner', email: 'other@example.com', temporaryPassword: OWNER_TEMP },
            showCompanyProfile: true,
          },
          key
        ),
      /different owner/
    );

    // Retry with SAME key and matching owner recovers cleanly, activates both, clears marker, writes 1 audit row.
    const recovered = await provisionBusiness(
      adminId,
      {
        company: { name: 'Orphan Co' },
        owner: { name: 'Orphan Owner', email: OWNER_EMAIL, temporaryPassword: OWNER_TEMP },
        showCompanyProfile: true,
      },
      key
    );
    assert.equal(recovered.business.status, 'active');
    assert.equal(recovered.business.owner?.id, orphan._id.toString());
    assert.equal(await User.countDocuments({ email: OWNER_EMAIL }), 1);
    assert.equal(await Business.countDocuments({}), 1);
    assert.equal(await ActivityLog.countDocuments({ action: 'business_created' }), 1);

    const updatedOwner = await User.findById(orphan._id);
    assert.equal(updatedOwner?.status, 'active');
    assert.equal(updatedOwner?.provisioningKey, undefined, 'provisioningKey must be cleared once active');
  });

  it('keeps state fail-closed and recovers when interrupted AFTER business creation or AFTER owner activation', async () => {
    // Case A: Business created (provisioning), owner still suspended
    const keyA = 'idem-mid-biz-01';
    const ownerA = await User.create({
      name: 'Mid A',
      email: 'mid-a@example.com',
      passwordHash: await bcrypt.hash(OWNER_TEMP, 4),
      role: 'business_owner',
      status: 'suspended',
      authVersion: 0,
      mustChangePassword: true,
      provisioningKey: keyA,
    });
    await Business.create({
      ownerUserId: ownerA._id,
      status: 'provisioning',
      revision: 0,
      schemaVersion: 1,
      provisioningKey: keyA,
      provisioningPayloadHash: payloadHashFor('Mid A Co', 'Mid A', 'mid-a@example.com', true),
      company: { name: 'Mid A Co', normalizedName: 'mid a co' },
      visibility: { showCompanyProfile: true },
    });

    const loginA = await request(app)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: 'mid-a@example.com', password: OWNER_TEMP });
    assert.equal(loginA.status, 403);

    const recA = await provisionBusiness(
      adminId,
      {
        company: { name: 'Mid A Co' },
        owner: { name: 'Mid A', email: 'mid-a@example.com', temporaryPassword: OWNER_TEMP },
        showCompanyProfile: true,
      },
      keyA
    );
    assert.equal(recA.business.status, 'active');
    assert.equal((await User.findById(ownerA._id))?.provisioningKey, undefined);

    // Case B: Owner already activated, business STILL provisioning -> MUST fail closed
    const keyB = 'idem-mid-owner-active-01';
    const ownerB = await User.create({
      name: 'Mid B',
      email: 'mid-b@example.com',
      passwordHash: await bcrypt.hash(OWNER_TEMP, 4),
      role: 'business_owner',
      status: 'active',
      authVersion: 0,
      mustChangePassword: false,
    });
    await Business.create({
      ownerUserId: ownerB._id,
      status: 'provisioning',
      revision: 0,
      schemaVersion: 1,
      provisioningKey: keyB,
      provisioningPayloadHash: payloadHashFor('Mid B Co', 'Mid B', 'mid-b@example.com', true),
      company: { name: 'Mid B Co', normalizedName: 'mid b co' },
      visibility: { showCompanyProfile: true },
    });

    const loginB = await request(app)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: 'mid-b@example.com', password: OWNER_TEMP });
    assert.equal(loginB.status, 403);
    assert.equal(loginB.body.code, 'BUSINESS_PROVISIONING');

    const cookieB = `${config.cookieName}=${signSessionToken(ownerB._id.toString(), 0, config)}`;
    assert.equal((await request(app).get('/api/v2/business/context').set('Cookie', cookieB)).status, 403);

    const recB = await provisionBusiness(
      adminId,
      {
        company: { name: 'Mid B Co' },
        owner: { name: 'Mid B', email: 'mid-b@example.com', temporaryPassword: OWNER_TEMP },
        showCompanyProfile: true,
      },
      keyB
    );
    assert.equal(recB.business.status, 'active');
  });

  it('recovers missing business_created audit log on idempotent retry without duplicating records', async () => {
    const key = 'idem-audit-fail-01';
    const origCreate = ActivityLog.create.bind(ActivityLog);
    (ActivityLog as any).create = async () => {
      throw new Error('Simulated transient audit write failure');
    };

    let firstResult: any;
    try {
      firstResult = await provisionBusiness(
        adminId,
        {
          company: { name: 'Audit Co' },
          owner: { name: 'Audit Owner', email: 'audit-owner@example.com', temporaryPassword: OWNER_TEMP },
          showCompanyProfile: true,
        },
        key
      );
    } finally {
      (ActivityLog as any).create = origCreate;
    }

    assert.equal(firstResult.business.status, 'active');
    assert.equal(firstResult.auditRecorded, false);
    assert.equal(await ActivityLog.countDocuments({ action: 'business_created' }), 0);

    // Retry with same Idempotency-Key backfills the missing audit log without duplicating business or owner
    const secondResult = await provisionBusiness(
      adminId,
      {
        company: { name: 'Audit Co' },
        owner: { name: 'Audit Owner', email: 'audit-owner@example.com', temporaryPassword: OWNER_TEMP },
        showCompanyProfile: true,
      },
      key
    );
    assert.equal(secondResult.replayed, true);
    assert.equal(secondResult.auditRecorded, true);
    assert.equal(await Business.countDocuments({}), 1);
    assert.equal(await User.countDocuments({ email: 'audit-owner@example.com' }), 1);
    assert.equal(await ActivityLog.countDocuments({ action: 'business_created' }), 1);

    // Third retry does not duplicate the audit log
    await provisionBusiness(
      adminId,
      {
        company: { name: 'Audit Co' },
        owner: { name: 'Audit Owner', email: 'audit-owner@example.com', temporaryPassword: OWNER_TEMP },
        showCompanyProfile: true,
      },
      key
    );
    assert.equal(await ActivityLog.countDocuments({ action: 'business_created' }), 1);
  });

  it('prevents duplicate businesses and owners under concurrent onboarding requests', async () => {
    const key = 'idem-concurrent-01';
    const payload = {
      company: { name: 'Concurrent Co' },
      owner: { name: 'Conc Owner', email: 'conc@example.com', temporaryPassword: OWNER_TEMP },
      showCompanyProfile: true,
    };

    const settled = await Promise.allSettled([
      provisionBusiness(adminId, payload, key),
      provisionBusiness(adminId, payload, key),
      provisionBusiness(adminId, payload, 'different-conc-key'),
    ]);

    assert.equal(await Business.countDocuments({}), 1);
    assert.equal(await User.countDocuments({ email: 'conc@example.com' }), 1);
    assert.ok(settled.some((s) => s.status === 'fulfilled'));
  });

  it('keeps account/business status fail-closed under partial failure and concurrent status CAS', async () => {
    const created = await provisionBusiness(
      adminId,
      {
        company: { name: 'Status Co' },
        owner: { name: 'Status Owner', email: 'status@example.com', temporaryPassword: OWNER_TEMP },
        showCompanyProfile: false,
      },
      'idem-status-01'
    );
    const bizId = created.business.id;
    const ownerId = created.business.owner!.id;
    await User.updateOne({ _id: ownerId }, { $set: { mustChangePassword: false } });

    const loginRes = await request(app)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: 'status@example.com', password: OWNER_TEMP });
    const ownerCookie = extractCookie(loginRes.headers['set-cookie'], config.cookieName);
    assert.equal((await request(app).get('/api/v2/business/context').set('Cookie', ownerCookie)).status, 200);

    // Partial suspend: business suspended while owner doc temporarily still active -> MUST fail closed
    await Business.updateOne({ _id: bizId }, { $set: { status: 'suspended' } });
    assert.equal((await request(app).get('/api/v2/business/context').set('Cookie', ownerCookie)).status, 403);

    // Repeated suspend completes owner suspension & revokes sessions safely
    const suspended = await updateBusinessStatus(adminId, bizId, { status: 'suspended', reason: 'Retry' });
    assert.equal(suspended.business.status, 'suspended');
    assert.equal((await User.findById(ownerId))?.status, 'suspended');

    // Concurrent reactivate vs suspend using same expectedRevision: strictly one wins
    const currentRev = suspended.business.revision;
    const race = await Promise.allSettled([
      updateBusinessStatus(adminId, bizId, { status: 'active', expectedRevision: currentRev }),
      updateBusinessStatus(adminId, bizId, { status: 'suspended', expectedRevision: currentRev }),
    ]);
    assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(race.filter((r) => r.status === 'rejected').length, 1);

    // Regardless of race winner, the old cookie issued before suspension MUST stay rejected
    const afterStatus = (await request(app).get('/api/v2/business/context').set('Cookie', ownerCookie)).status;
    assert.ok(afterStatus === 401 || afterStatus === 403, `Expected 401/403, got ${afterStatus}`);

    // Independently suspended owner on active business MUST stay fail-closed
    await Business.updateOne({ _id: bizId }, { $set: { status: 'active' } });
    await User.updateOne({ _id: ownerId }, { $set: { status: 'suspended' } });
    const indepLogin = await request(app)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: 'status@example.com', password: OWNER_TEMP });
    assert.equal(indepLogin.status, 403);
    assert.equal(indepLogin.body.code, 'ACCOUNT_SUSPENDED');
  });
});
