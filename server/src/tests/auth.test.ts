import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../app';
import { loadConfig, AppConfig } from '../config/env';
import { User } from '../models/User';
import { Invoice } from '../models/Invoice';
import {
  createSuperAdminAccount,
  resetPasswordByEmail,
  signSessionToken,
} from '../services/authService';
import {
  createAuthMiddleware,
  requireBusinessContext,
  requireRole,
} from '../middlewares/authMiddleware';

const TEST_ORIGIN = 'http://localhost:3000';
const DISALLOWED_ORIGIN = 'https://evil.example.com';
const CSRF_HEADER = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'test_only_strong_jwt_secret_at_least_32_characters_long';

const ADMIN_EMAIL = 'admin-test@example.com';
const ADMIN_PASS = 'Admin Passphrase For Tests 01';
const OWNER_EMAIL = 'owner-test@example.com';
const OWNER_PASS = 'Owner Passphrase For Tests 01';
const SUSPENDED_EMAIL = 'suspended-test@example.com';
const SUSPENDED_PASS = 'Suspended Passphrase Test 01';
const LEGACY_EMAIL = 'legacy-test@example.com';
const LEGACY_PASS = 'legacy-short';
const FORCE_CHANGE_EMAIL = 'force-change@example.com';
const FORCE_CHANGE_PASS = 'Temp Passphrase For Change 01';
const NEW_STRONG_PASS = 'Updated Strong Passphrase 99';

function buildSafeTestMongoUri(): string {
  const raw = process.env.TEST_MONGO_URI;
  const dbName = `billmitra_phase1_test_${process.pid}_${Date.now()}`;
  const candidate = raw?.trim() || `mongodb://127.0.0.1:27017/${dbName}`;

  if (/mongodb\+srv:/i.test(candidate)) {
    throw new Error('Refusing to run automated tests against an Atlas/SRV database URI.');
  }

  const parsed = new URL(candidate);
  const host = parsed.hostname.toLowerCase();
  if (host !== 'localhost' && host !== '127.0.0.1') {
    throw new Error(`Refusing to run automated tests against non-local host: ${host}`);
  }

  const targetDb = parsed.pathname.replace(/^\//, '').split('?')[0];
  if (!targetDb || targetDb === 'billmitra' || !/test/i.test(targetDb)) {
    throw new Error(
      `Refusing to run automated tests against non-test database "${targetDb}". Database name must include "test".`
    );
  }

  return candidate;
}

function makeTestConfig(overrides: Partial<NodeJS.ProcessEnv> = {}): AppConfig {
  return loadConfig({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_SECRET,
    CLIENT_URL: TEST_ORIGIN,
    SESSION_TTL_HOURS: '8',
    AUTH_RATE_LIMIT_WINDOW_MS: '60000',
    AUTH_RATE_LIMIT_MAX_IP: '100',
    AUTH_RATE_LIMIT_MAX_ACCOUNT: '100',
    ...overrides,
  });
}

function extractSessionCookie(setCookieHeader: string | string[] | undefined, cookieName: string): string {
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  const prefix = `${cookieName}=`;
  const match = list.find((cookie) => cookie.startsWith(prefix));
  assert.ok(match, `Expected Set-Cookie header starting with ${prefix}`);
  return match.split(';')[0];
}

function makeTestApp(config: AppConfig) {
  return createApp({
    config,
    configureRoutes(app, cfg) {
      // Test-only guard probe routes — never registered in production server.ts.
      const auth = createAuthMiddleware(cfg);
      app.get('/__test/admin-only', auth, requireRole('super_admin'), (_req, res) => {
        res.json({ ok: true, scope: 'super_admin' });
      });
      app.get('/__test/owner-only', auth, requireRole('business_owner'), (_req, res) => {
        res.json({ ok: true, scope: 'business_owner' });
      });
      app.get(
        '/__test/business-data',
        auth,
        requireRole('business_owner'),
        requireBusinessContext,
        (_req, res) => {
          res.json({ ok: true, scope: 'business' });
        }
      );
    },
  });
}

async function loginAndGetCookie(
  app: any,
  email: string,
  password: string,
  cookieName: string
) {
  const res = await request(app)
    .post('/api/v2/auth/login')
    .set('Origin', TEST_ORIGIN)
    .set(CSRF_HEADER)
    .send({ email, password });
  assert.equal(res.status, 200);
  return {
    res,
    cookie: extractSessionCookie(res.headers['set-cookie'], cookieName),
  };
}

describe('BillMitra V2 Phase 1 — Auth, Security & Tenant Foundation', () => {
  const testMongoUri = buildSafeTestMongoUri();
  let config: AppConfig;
  let app: any;

  before(async () => {
    await mongoose.connect(testMongoUri);
    await User.createIndexes();
    config = makeTestConfig();
    app = makeTestApp(config);
  });

  after(async () => {
    // Only drop the dedicated isolated test database created for this test run.
    if (mongoose.connection.readyState === 1) {
      const dbName = mongoose.connection.name;
      if (/test/i.test(dbName) && dbName !== 'billmitra') {
        await mongoose.connection.dropDatabase();
      }
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    await User.deleteMany({});
    await Invoice.deleteMany({});
  });

  it('rejects weak/missing production JWT_SECRET and missing CLIENT_URL', () => {
    assert.throws(() =>
      loadConfig({
        NODE_ENV: 'production',
        JWT_SECRET: 'change_this_to_a_strong_secret',
        CLIENT_URL: 'https://billmitra.trinetraweblab.in',
      })
    );
    assert.throws(() =>
      loadConfig({
        NODE_ENV: 'production',
        JWT_SECRET: 'short_secret',
        CLIENT_URL: 'https://billmitra.trinetraweblab.in',
      })
    );
    assert.throws(() =>
      loadConfig({
        NODE_ENV: 'production',
        JWT_SECRET: TEST_SECRET,
        CLIENT_URL: '',
      })
    );

    const prodConfig = loadConfig({
      NODE_ENV: 'production',
      JWT_SECRET: TEST_SECRET,
      CLIENT_URL: 'https://billmitra.trinetraweblab.in',
    });
    assert.equal(prodConfig.cookieName, '__Host-billmitra_session');
    assert.equal(prodConfig.cookieSecure, true);
    assert.equal(prodConfig.allowedOrigins.includes('http://localhost:3000'), false);
    assert.deepEqual(prodConfig.allowedOrigins, ['https://billmitra.trinetraweblab.in']);
  });

  it('disables public signup on both legacy and /api/v2 routes without creating users', async () => {
    for (const path of ['/auth/signup', '/api/v2/auth/signup']) {
      const res = await request(app)
        .post(path)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF_HEADER)
        .send({ name: 'Attacker', email: 'attacker@example.com', password: ADMIN_PASS });
      assert.equal(res.status, 403);
      assert.equal(res.body.code, 'SIGNUP_DISABLED');
    }
    assert.equal(await User.countDocuments({}), 0);
  });

  it('bootstrap creates one Super Admin, refuses existing email, rejects short/oversized password, and blocks concurrent duplicates', async () => {
    // Reject short password
    await assert.rejects(
      () =>
        createSuperAdminAccount({
          name: 'Short',
          email: 'short@example.com',
          password: 'too short',
        }),
      /at least 15 characters/
    );

    // Reject > 72 UTF-8 byte password
    await assert.rejects(
      () =>
        createSuperAdminAccount({
          name: 'Long',
          email: 'long@example.com',
          password: 'a'.repeat(73),
        }),
      /72 bytes/
    );

    // Existing legacy user must NOT be silently promoted
    await User.create({
      email: LEGACY_EMAIL,
      passwordHash: await bcrypt.hash(LEGACY_PASS, 4),
    });
    await assert.rejects(
      () =>
        createSuperAdminAccount({
          name: 'Promote Attempt',
          email: LEGACY_EMAIL,
          password: ADMIN_PASS,
        }),
      /already exists/
    );
    const unchangedLegacy = await User.findOne({ email: LEGACY_EMAIL });
    assert.equal(unchangedLegacy?.role, undefined);

    // Concurrent bootstrap attempts: exactly one must succeed
    const results = await Promise.allSettled([
      createSuperAdminAccount({ name: 'Admin One', email: ADMIN_EMAIL, password: ADMIN_PASS }),
      createSuperAdminAccount({
        name: 'Admin Two',
        email: 'admin-two@example.com',
        password: ADMIN_PASS,
      }),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(await User.countDocuments({ role: 'super_admin' }), 1);

    const created = (fulfilled[0] as PromiseFulfilledResult<any>).value;
    assert.equal(created.passwordHash, undefined);
    assert.equal(created.role, 'super_admin');
  });

  it('authenticates valid Super Admin via HttpOnly cookie without returning JWT in body, rejects bad/unknown logins', async () => {
    await createSuperAdminAccount({ name: 'Admin', email: ADMIN_EMAIL, password: ADMIN_PASS });

    const badPass = await request(app)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: ADMIN_EMAIL, password: 'wrong password long enough' });
    assert.equal(badPass.status, 401);
    assert.equal(badPass.headers['set-cookie'], undefined);

    const unknownUser = await request(app)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: 'nobody@example.com', password: ADMIN_PASS });
    assert.equal(unknownUser.status, 401);

    const { res, cookie } = await loginAndGetCookie(app, ADMIN_EMAIL, ADMIN_PASS, config.cookieName);
    assert.equal(res.body.token, undefined);
    assert.equal(res.body.user.passwordHash, undefined);
    assert.equal(res.body.user.role, 'super_admin');
    const setCookieStr = String(res.headers['set-cookie']);
    assert.match(setCookieStr, /HttpOnly/i);
    assert.match(setCookieStr, /SameSite=Lax/i);
    assert.match(setCookieStr, /Path=\//i);
    assert.ok(!/Domain=/i.test(setCookieStr), 'Cookie must be host-only without Domain attribute');

    // Restore session via /api/v2/auth/me
    const me = await request(app).get('/api/v2/auth/me').set('Cookie', cookie);
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, ADMIN_EMAIL);
    assert.equal(me.body.user.passwordHash, undefined);
  });

  it('rejects missing, invalid, expired, query-string, and Bearer JWTs', async () => {
    const admin = await createSuperAdminAccount({
      name: 'Admin',
      email: ADMIN_EMAIL,
      password: ADMIN_PASS,
    });
    const validToken = signSessionToken(admin.id, 0, config);
    const expiredToken = jwt.sign({ authVersion: 0 }, config.jwtSecret, {
      algorithm: 'HS256',
      subject: admin.id,
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
      expiresIn: -10,
    });

    assert.equal((await request(app).get('/api/v2/auth/me')).status, 401);
    assert.equal(
      (await request(app).get('/api/v2/auth/me').set('Cookie', `${config.cookieName}=invalid`)).status,
      401
    );
    assert.equal(
      (await request(app).get('/api/v2/auth/me').set('Cookie', `${config.cookieName}=${expiredToken}`)).status,
      401
    );
    assert.equal(
      (await request(app).get(`/api/v2/auth/me?token=${encodeURIComponent(validToken)}`)).status,
      401
    );
    assert.equal(
      (await request(app).get('/api/v2/auth/me').set('Authorization', `Bearer ${validToken}`)).status,
      401
    );
  });

  it('enforces role guards, unprovisioned legacy denials, suspended denials, and missing business context', async () => {
    await createSuperAdminAccount({ name: 'Admin', email: ADMIN_EMAIL, password: ADMIN_PASS });
    await User.create({
      name: 'Owner',
      email: OWNER_EMAIL,
      passwordHash: await bcrypt.hash(OWNER_PASS, 4),
      role: 'business_owner',
      status: 'active',
      authVersion: 0,
      mustChangePassword: false,
    });
    const suspendedUser = await User.create({
      name: 'Suspended',
      email: SUSPENDED_EMAIL,
      passwordHash: await bcrypt.hash(SUSPENDED_PASS, 4),
      role: 'business_owner',
      status: 'suspended',
      authVersion: 0,
      mustChangePassword: false,
    });
    const legacyUser = await User.create({
      email: LEGACY_EMAIL,
      passwordHash: await bcrypt.hash(LEGACY_PASS, 4),
    });
    await Invoice.create({
      user: legacyUser._id,
      invoiceNumber: 'INV-LEGACY-001',
      companyName: 'Trial Co',
      customerName: 'Trial Customer',
      items: [{ name: 'Item', quantity: 1, price: 100 }],
      taxRate: 5,
      taxAmount: 5,
      amount: 105,
      date: '2026-01-01',
    });

    const adminCookie = (await loginAndGetCookie(app, ADMIN_EMAIL, ADMIN_PASS, config.cookieName)).cookie;
    const ownerCookie = (await loginAndGetCookie(app, OWNER_EMAIL, OWNER_PASS, config.cookieName)).cookie;

    // Super Admin allowed admin-only, denied owner-only & legacy invoices
    assert.equal((await request(app).get('/__test/admin-only').set('Cookie', adminCookie)).status, 200);
    assert.equal((await request(app).get('/__test/owner-only').set('Cookie', adminCookie)).status, 403);
    assert.equal((await request(app).get('/invoice/all').set('Cookie', adminCookie)).status, 403);

    // Business owner denied admin-only, denied business data & legacy invoices until businessId exists (Phase 2)
    assert.equal((await request(app).get('/__test/admin-only').set('Cookie', ownerCookie)).status, 403);
    assert.equal((await request(app).get('/__test/owner-only').set('Cookie', ownerCookie)).status, 200);
    const bizRes = await request(app).get('/__test/business-data').set('Cookie', ownerCookie);
    assert.equal(bizRes.status, 403);
    assert.equal(bizRes.body.code, 'BUSINESS_SETUP_REQUIRED');
    assert.equal((await request(app).get('/invoice/all').set('Cookie', ownerCookie)).status, 403);

    // Legacy user without role/status cannot login or access via forged token
    const legacyLogin = await request(app)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: LEGACY_EMAIL, password: LEGACY_PASS });
    assert.equal(legacyLogin.status, 403);
    assert.equal(legacyLogin.body.code, 'ACCOUNT_UNPROVISIONED');
    const forgedLegacyCookie = `${config.cookieName}=${signSessionToken(legacyUser._id.toString(), 0, config)}`;
    assert.equal((await request(app).get('/invoice/all').set('Cookie', forgedLegacyCookie)).status, 403);

    // Suspended user denied login and previously issued cookie rejected
    const suspLogin = await request(app)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: SUSPENDED_EMAIL, password: SUSPENDED_PASS });
    assert.equal(suspLogin.status, 403);
    assert.equal(suspLogin.body.code, 'ACCOUNT_SUSPENDED');
    const oldSuspCookie = `${config.cookieName}=${signSessionToken(suspendedUser._id.toString(), 0, config)}`;
    assert.equal((await request(app).get('/api/v2/auth/me').set('Cookie', oldSuspCookie)).status, 403);

    // Deleted/nonexistent user token rejected
    const deletedId = new mongoose.Types.ObjectId().toString();
    const deletedCookie = `${config.cookieName}=${signSessionToken(deletedId, 0, config)}`;
    assert.equal((await request(app).get('/api/v2/auth/me').set('Cookie', deletedCookie)).status, 401);

    // Existing legacy invoice record remains completely intact
    assert.equal(await Invoice.countDocuments({ invoiceNumber: 'INV-LEGACY-001' }), 1);
  });

  it('revokes sessions on logout, password change, and password reset; enforces mustChangePassword', async () => {
    await createSuperAdminAccount({ name: 'Admin', email: ADMIN_EMAIL, password: ADMIN_PASS });
    const { cookie: firstCookie } = await loginAndGetCookie(
      app,
      ADMIN_EMAIL,
      ADMIN_PASS,
      config.cookieName
    );

    // Logout clears cookie and increments authVersion, invalidating old session
    const logoutRes = await request(app)
      .post('/api/v2/auth/logout')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', firstCookie);
    assert.equal(logoutRes.status, 200);
    assert.match(String(logoutRes.headers['set-cookie']), /Expires=Thu, 01 Jan 1970|Max-Age=0/i);
    assert.equal((await request(app).get('/api/v2/auth/me').set('Cookie', firstCookie)).status, 401);

    // Password change increments authVersion & invalidates old cookie
    const { cookie: secondCookie } = await loginAndGetCookie(
      app,
      ADMIN_EMAIL,
      ADMIN_PASS,
      config.cookieName
    );
    const shortChange = await request(app)
      .put('/api/v2/auth/password')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', secondCookie)
      .send({ currentPassword: ADMIN_PASS, newPassword: 'short' });
    assert.equal(shortChange.status, 400);

    const changeRes = await request(app)
      .put('/api/v2/auth/password')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', secondCookie)
      .send({ currentPassword: ADMIN_PASS, newPassword: NEW_STRONG_PASS });
    assert.equal(changeRes.status, 200);
    assert.equal((await request(app).get('/api/v2/auth/me').set('Cookie', secondCookie)).status, 401);

    // Reset invalidates existing sessions
    const { cookie: thirdCookie } = await loginAndGetCookie(
      app,
      ADMIN_EMAIL,
      NEW_STRONG_PASS,
      config.cookieName
    );
    await resetPasswordByEmail(ADMIN_EMAIL, 'Another Reset Passphrase 02');
    assert.equal((await request(app).get('/api/v2/auth/me').set('Cookie', thirdCookie)).status, 401);

    // mustChangePassword restricts protected routes until password is changed
    await User.create({
      name: 'Temp',
      email: FORCE_CHANGE_EMAIL,
      passwordHash: await bcrypt.hash(FORCE_CHANGE_PASS, 4),
      role: 'business_owner',
      status: 'active',
      authVersion: 0,
      mustChangePassword: true,
    });
    const { cookie: tempCookie } = await loginAndGetCookie(
      app,
      FORCE_CHANGE_EMAIL,
      FORCE_CHANGE_PASS,
      config.cookieName
    );
    assert.equal((await request(app).get('/api/v2/auth/me').set('Cookie', tempCookie)).status, 200);
    const blocked = await request(app).get('/__test/owner-only').set('Cookie', tempCookie);
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'PASSWORD_CHANGE_REQUIRED');

    const resolved = await request(app)
      .put('/api/v2/auth/password')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .set('Cookie', tempCookie)
      .send({ currentPassword: FORCE_CHANGE_PASS, newPassword: NEW_STRONG_PASS });
    assert.equal(resolved.status, 200);

    const updatedUser = await User.findOne({ email: FORCE_CHANGE_EMAIL });
    assert.equal(updatedUser?.mustChangePassword, false);
  });

  it('enforces CORS, CSRF origin/header protections, preflight, and auth rate limiting', async () => {
    const limitedConfig = makeTestConfig({
      AUTH_RATE_LIMIT_MAX_IP: '5',
      AUTH_RATE_LIMIT_MAX_ACCOUNT: '3',
    });
    const limitedApp = makeTestApp(limitedConfig);

    // Preflight succeeds for allowed origin
    const preflight = await request(limitedApp)
      .options('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type,X-BillMitra-CSRF');
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers['access-control-allow-origin'], TEST_ORIGIN);
    assert.equal(preflight.headers['access-control-allow-credentials'], 'true');

    // Disallowed origin rejected
    const badOrigin = await request(limitedApp)
      .post('/api/v2/auth/login')
      .set('Origin', DISALLOWED_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASS });
    assert.equal(badOrigin.status, 403);

    // Missing CSRF header rejected
    const noCsrf = await request(limitedApp)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASS });
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.body.code, 'CSRF_HEADER_MISSING');

    // Missing origin rejected on mutation
    const noOrigin = await request(limitedApp)
      .post('/api/v2/auth/login')
      .set(CSRF_HEADER)
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASS });
    assert.equal(noOrigin.status, 403);
    assert.equal(noOrigin.body.code, 'CSRF_ORIGIN_REJECTED');

    // Rate limiting returns 429 after max attempts
    for (let i = 0; i < 3; i += 1) {
      const attempt = await request(limitedApp)
        .post('/api/v2/auth/login')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF_HEADER)
        .send({ email: 'rate@example.com', password: 'wrong password long' });
      assert.equal(attempt.status, 401);
    }
    const throttled = await request(limitedApp)
      .post('/api/v2/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF_HEADER)
      .send({ email: 'rate@example.com', password: 'wrong password long' });
    assert.equal(throttled.status, 429);
    assert.equal(throttled.body.code, 'RATE_LIMITED');
  });
});
