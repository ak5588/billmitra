import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app';
import { loadConfig, type AppConfig } from '../config/env';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { Template } from '../models/Template';
import { DocumentModel } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';
import { resolveAssignedTemplateVersion } from '../services/templateAssignmentService';
import {
  evaluateIssuanceEligibility,
  resolveIssuanceControl,
} from '../domain/documents/issuance/issuanceControl';
import { buildSafeDocumentFilename } from '../domain/documents/actions/documentDistribution';
import { listRegisteredRenderers } from '../domain/rendering/registry/rendererRegistry';
import { loadSandboxConfig } from '../sandbox/sandboxConfig';
import {
  createDefaultChallanConfig,
  createDefaultInvoiceConfig,
  createDefaultQuotationConfig,
} from '../domain/rendering/templates/defaults/defaultConfigs';
import type { IssuanceFailurePoint } from '../types/document';

const NORMAL_ORIGIN = 'http://localhost:3000';
const SANDBOX_ORIGIN = 'http://127.0.0.1:3100';
const CSRF = { 'X-BillMitra-CSRF': '1' };

function extractCookie(setCookie: string | string[] | undefined, name: string): string {
  const arr = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const match = arr.find((c) => c.startsWith(`${name}=`));
  assert.ok(match, `Expected cookie ${name}`);
  return match.split(';')[0];
}

async function loginCookie(app: any, origin: string, email: string, password: string, cookieName: string) {
  const res = await request(app)
    .post('/api/v2/auth/login')
    .set('Origin', origin)
    .set(CSRF)
    .send({ email, password });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return extractCookie(res.headers['set-cookie'], cookieName);
}

async function activateOwnerCookie(
  app: any,
  origin: string,
  email: string,
  tempPass: string,
  newPass: string,
  cookieName: string
) {
  const c = await loginCookie(app, origin, email, tempPass, cookieName);
  const ch = await request(app)
    .put('/api/v2/auth/password')
    .set('Origin', origin)
    .set(CSRF)
    .set('Cookie', c)
    .send({ currentPassword: tempPass, newPassword: newPass });
  assert.equal(ch.status, 200);
  return loginCookie(app, origin, email, newPass, cookieName);
}

function pdfBytesParser(res: any, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}

describe('Phase 10.1 — Issuance Control & Sandbox Isolation Guards (unit)', () => {
  it('fails closed for missing/malformed config and never lets type flags override global master lock', () => {
    for (const bad of [undefined, null, 'true', 1, [], {}]) {
      const resolved = resolveIssuanceControl(bad);
      assert.equal(resolved.realIssuanceEnabled, false);
      assert.deepEqual(resolved.documentIssuance, {
        gstInvoice: false,
        nonGstInvoice: false,
        quotation: false,
        challan: false,
      });
    }

    const lockedWithTypeFlags = resolveIssuanceControl({
      realIssuanceEnabled: false,
      documentIssuance: {
        gstInvoice: true,
        nonGstInvoice: true,
        quotation: true,
        challan: true,
      },
    });
    assert.equal(lockedWithTypeFlags.realIssuanceEnabled, false);
    assert.equal(evaluateIssuanceEligibility(lockedWithTypeFlags, 'invoice', 'gst').allowed, false);
    assert.equal(evaluateIssuanceEligibility(lockedWithTypeFlags, 'invoice', 'non_gst').allowed, false);
    assert.equal(evaluateIssuanceEligibility(lockedWithTypeFlags, 'quotation', 'gst').allowed, false);
    assert.equal(evaluateIssuanceEligibility(lockedWithTypeFlags, 'challan', 'non_gst').allowed, false);
  });

  it('enforces independent per-type issuance flags and malformed flag values fail closed', () => {
    const onlyNonGst = resolveIssuanceControl({
      realIssuanceEnabled: true,
      documentIssuance: {
        gstInvoice: 'yes' as any,
        nonGstInvoice: true,
        quotation: false,
        challan: false,
      },
    });
    assert.equal(evaluateIssuanceEligibility(onlyNonGst, 'invoice', 'non_gst').allowed, true);
    const gstRes = evaluateIssuanceEligibility(onlyNonGst, 'invoice', 'gst');
    assert.equal(gstRes.allowed, false);
    if (!gstRes.allowed) assert.equal(gstRes.code, 'DOCUMENT_ISSUANCE_DISABLED');
    assert.equal(evaluateIssuanceEligibility(onlyNonGst, 'quotation', 'non_gst').allowed, false);
    assert.equal(evaluateIssuanceEligibility(onlyNonGst, 'challan', 'non_gst').allowed, false);
  });

  it('validates sandbox runtime isolation strictly (blocks prod, billmitra DB, non-loopback, default ports)', () => {
    const validEnv = {
      NODE_ENV: 'development',
      SANDBOX_HOST: '127.0.0.1',
      SANDBOX_PORT: '5100',
      SANDBOX_CLIENT_ORIGIN: 'http://127.0.0.1:3100',
      SANDBOX_MONGO_URI: 'mongodb://127.0.0.1:27017/billmitra_sandbox',
      SANDBOX_JWT_SECRET: 'sandbox_unique_secret_at_least_32_characters_long',
    };
    const ok = loadSandboxConfig({ sourceEnv: validEnv });
    assert.equal(ok.dbName, 'billmitra_sandbox');
    assert.equal(ok.appConfig.cookieName, 'billmitra_sandbox_session');
    assert.equal(ok.issuanceControl.sandboxMode, true);

    assert.throws(() => loadSandboxConfig({ sourceEnv: { ...validEnv, NODE_ENV: 'production' } }), /production/i);
    assert.throws(() => loadSandboxConfig({ sourceEnv: { ...validEnv, SANDBOX_MONGO_URI: 'mongodb://127.0.0.1:27017/billmitra' } }), /unsafe sandbox database/i);
    assert.throws(() => loadSandboxConfig({ sourceEnv: { ...validEnv, SANDBOX_MONGO_URI: '' } }), /SANDBOX_MONGO_URI/i);
    assert.throws(() => loadSandboxConfig({ sourceEnv: { ...validEnv, SANDBOX_HOST: '0.0.0.0' } }), /loopback/i);
    assert.throws(() => loadSandboxConfig({ sourceEnv: { ...validEnv, SANDBOX_PORT: '5000' } }), /5000/);
    assert.throws(() => loadSandboxConfig({ sourceEnv: { ...validEnv, SANDBOX_CLIENT_ORIGIN: 'http://127.0.0.1:3000' } }), /3000/);
    assert.throws(() => loadSandboxConfig({ sourceEnv: { ...validEnv, SANDBOX_CLIENT_ORIGIN: 'http://example.com:3100' } }), /loopback/i);
  });

  it('guarantees all registered renderers support sandbox watermarks and prefixes sandbox filenames with TEST-', () => {
    for (const r of listRegisteredRenderers()) {
      assert.equal(
        ['declarative-layout', 'industrial-invoice'].includes(r.rendererKey),
        true,
        `Unexpected renderer ${r.rendererKey}`
      );
    }
    assert.equal(
      buildSafeDocumentFilename({
        type: 'invoice',
        status: 'issued',
        documentNumber: 'TINV/26-27/00001',
        isSandbox: true,
      }),
      'TEST-Invoice-TINV-26-27-00001.pdf'
    );
  });
});

describe('Phase 10.1 — Normal Locked App vs Isolated Sandbox Full Lifecycle & Recovery', () => {
  const dbName = `billmitra_phase10_1_sandbox_test_${process.pid}_${Date.now()}`;
  const uploadsDir = path.resolve(__dirname, '../../uploads');
  let uploadsBefore: string[] = [];
  let normalApp: any;
  let sandboxApp: any;
  let normalCfg: AppConfig;
  let sandboxCfg: AppConfig;
  let adminCookie = '';
  let ownerCookie = '';
  let normalOwnerCookie = '';
  let bizId = '';
  let invTplId = '';
  let qtTplId = '';
  let dcTplId = '';
  let faultPoint: IssuanceFailurePoint | null = null;
  let faultFired = false;

  before(async () => {
    uploadsBefore = fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir).sort() : [];
    const mongoUri = `mongodb://127.0.0.1:27017/${dbName}`;
    await mongoose.connect(mongoUri);
    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      Template.createIndexes(),
      DocumentModel.createIndexes(),
      DocumentSequence.createIndexes(),
    ]);

    normalCfg = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: 'normal_test_jwt_secret_at_least_32_characters_long',
      CLIENT_URL: NORMAL_ORIGIN,
      AUTH_RATE_LIMIT_MAX_IP: '500',
      AUTH_RATE_LIMIT_MAX_ACCOUNT: '500',
    });

    const sbx = loadSandboxConfig({
      sourceEnv: {
        NODE_ENV: 'development',
        SANDBOX_HOST: '127.0.0.1',
        SANDBOX_PORT: '5199',
        SANDBOX_CLIENT_ORIGIN: SANDBOX_ORIGIN,
        SANDBOX_MONGO_URI: mongoUri,
        SANDBOX_JWT_SECRET: 'sandbox_test_jwt_secret_at_least_32_characters_long',
      },
    });
    sandboxCfg = sbx.appConfig;

    normalApp = createApp({ config: normalCfg });
    sandboxApp = createApp({
      config: sandboxCfg,
      issuanceDeps: {
        realIssuanceEnabled: true,
        issuanceControl: sbx.issuanceControl,
        sandboxMode: true,
        sequencePrefixOverride: sbx.sequencePrefixes,
        templateResolver: resolveAssignedTemplateVersion,
        onStage(point) {
          if (faultPoint && point === faultPoint && !faultFired) {
            faultFired = true;
            throw new Error(`Injected fault at ${point}`);
          }
        },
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
    const uploadsAfter = fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir).sort() : [];
    assert.deepEqual(uploadsAfter, uploadsBefore, 'Phase 10.1 tests must not write files to server/uploads/');
  });

  beforeEach(async () => {
    faultPoint = null;
    faultFired = false;
    await Promise.all([
      User.deleteMany({}),
      Business.deleteMany({}),
      Template.deleteMany({}),
      DocumentModel.deleteMany({}),
      DocumentSequence.deleteMany({}),
    ]);

    const adminPass = 'AdminStrong#Pass12345';
    const tempPass = 'OwnerTemp#Pass12345';
    const newPass = 'OwnerFinal#Pass12345';
    const admin = await createSuperAdminAccount({
      name: 'SBX Admin',
      email: 'admin101@test.local',
      password: adminPass,
    });
    adminCookie = await loginCookie(sandboxApp, SANDBOX_ORIGIN, admin.email, adminPass, sandboxCfg.cookieName);

    const biz = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Sandbox Test Traders',
          address: { line1: '1 Test St', city: 'Pune', state: 'Maharashtra', stateCode: '27', pinCode: '411001' },
          tax: {
            gstin: '27AABCT0001T1Z5',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            defaultTaxMode: 'gst',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['0', '5', '12', '18', '28'],
          },
        },
        owner: { name: 'SBX Owner', email: 'owner101@test.local', temporaryPassword: tempPass },
        showCompanyProfile: true,
      },
      'p101-biz'
    );
    bizId = biz.business.id;
    let rev = biz.business.revision;

    ownerCookie = await activateOwnerCookie(
      sandboxApp,
      SANDBOX_ORIGIN,
      'owner101@test.local',
      tempPass,
      newPass,
      sandboxCfg.cookieName
    );
    normalOwnerCookie = await loginCookie(
      normalApp,
      NORMAL_ORIGIN,
      'owner101@test.local',
      newPass,
      normalCfg.cookieName
    );

    for (const [docType, cfg, name] of [
      ['invoice', createDefaultInvoiceConfig(), 'P101 Inv'],
      ['quotation', createDefaultQuotationConfig(), 'P101 Qt'],
      ['challan', createDefaultChallanConfig(), 'P101 Dc'],
    ] as const) {
      const c = await request(sandboxApp)
        .post('/api/v2/admin/templates')
        .set('Origin', SANDBOX_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ name, config: cfg });
      const p = await request(sandboxApp)
        .post(`/api/v2/admin/templates/${c.body.template.id}/publish`)
        .set('Origin', SANDBOX_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ expectedRevision: 0 });
      const a = await request(sandboxApp)
        .put(`/api/v2/admin/businesses/${bizId}/templates/${docType}`)
        .set('Origin', SANDBOX_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ templateId: p.body.template.id, expectedRevision: rev });
      rev = a.body.revision;
      if (docType === 'invoice') invTplId = p.body.template.id;
      if (docType === 'quotation') qtTplId = p.body.template.id;
      if (docType === 'challan') dcTplId = p.body.template.id;
    }
  });

  async function createDraft(type: 'invoice' | 'quotation' | 'challan', key: string, overrides: any = {}) {
    const body = {
      type,
      taxMode: type === 'challan' ? 'non_gst' : overrides.taxMode || 'gst',
      placeOfSupplyCode: type === 'challan' ? '' : '27',
      customerSnapshot: {
        name: `Buyer ${type}`,
        billingAddress: { stateCode: '27' },
      },
      lines:
        overrides.lines ||
        (type === 'challan'
          ? [{ lineId: 'l1', itemType: 'product', name: 'Pipe', unit: 'PCS', quantity: '5' }]
          : [
              {
                lineId: 'l1',
                itemType: 'product',
                name: 'Valve',
                hsnSacCode: '8481',
                unit: 'PCS',
                quantity: '2',
                unitRate: '1000',
                priceIncludesGst: false,
                taxClassification: (overrides.taxMode || 'gst') === 'gst' ? 'taxable' : 'non_gst',
                gstRate: (overrides.taxMode || 'gst') === 'gst' ? '18' : null,
                discount: { type: 'none', value: null },
              },
            ]),
      typeDetails:
        overrides.typeDetails ??
        (type === 'challan'
          ? { movementPurpose: 'goods_transfer' }
          : type === 'quotation'
            ? { validityDate: '2027-02-01', referenceNumber: 'RFQ-101', deliveryLeadTime: '7 days' }
            : {}),
      terms: 'Standard',
      notes: '',
    };
    const res = await request(sandboxApp)
      .post('/api/v2/documents')
      .set('Origin', SANDBOX_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerCookie)
      .set('Idempotency-Key', key)
      .send(body);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.document;
  }

  it('keeps normal app strictly locked (503 REAL_ISSUANCE_DISABLED) and isolates cookies across runtimes', async () => {
    const inv = await createDraft('invoice', 'p101-lock-inv');

    // Sandbox cookie rejected by normal app; normal cookie rejected by sandbox app
    assert.equal(
      (await request(normalApp).get('/api/v2/documents/config').set('Cookie', ownerCookie)).status,
      401
    );
    assert.equal(
      (await request(sandboxApp).get('/api/v2/documents/config').set('Cookie', normalOwnerCookie)).status,
      401
    );

    const cfgRes = await request(normalApp).get('/api/v2/documents/config').set('Cookie', normalOwnerCookie);
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.body.capabilities.realIssuanceEnabled, false);
    assert.equal(cfgRes.body.capabilities.sandboxMode, false);
    assert.deepEqual(cfgRes.body.capabilities.documentIssuance, {
      gstInvoice: false,
      nonGstInvoice: false,
      quotation: false,
      challan: false,
    });

    const ctxRes = await request(normalApp).get('/api/v2/business/context').set('Cookie', normalOwnerCookie);
    assert.equal(ctxRes.status, 200);
    assert.equal(ctxRes.body.sandboxMode, false);

    // Client-supplied unknown bypass body fields are rejected with 400
    const badBody = await request(normalApp)
      .post(`/api/v2/documents/${inv.id}/issue?sandbox=1`)
      .set('Origin', NORMAL_ORIGIN)
      .set(CSRF)
      .set('X-BillMitra-Sandbox', '1')
      .set('Cookie', normalOwnerCookie)
      .set('Idempotency-Key', 'p101-bypass-body')
      .send({ expectedRevision: inv.revision, sandboxMode: true, realIssuanceEnabled: true });
    assert.equal(badBody.status, 400);

    // Query/header sandbox bypass attempts still hit 503 REAL_ISSUANCE_DISABLED
    const attempt = await request(normalApp)
      .post(`/api/v2/documents/${inv.id}/issue?sandbox=1`)
      .set('Origin', NORMAL_ORIGIN)
      .set(CSRF)
      .set('X-BillMitra-Sandbox', '1')
      .set('Cookie', normalOwnerCookie)
      .set('Idempotency-Key', 'p101-bypass-attempt')
      .send({ expectedRevision: inv.revision });
    assert.equal(attempt.status, 503);
    assert.equal(attempt.body.code, 'REAL_ISSUANCE_DISABLED');
    assert.equal(await DocumentSequence.countDocuments({}), 0);
  });

  it('completes GST invoice, non-GST invoice, quotation, qty-only/valued/partial/zero challans with independent TINV/TQT/TDC sequences, immutability, and TEST- PDFs', async () => {
    const gstInv = await createDraft('invoice', 'p101-gst-01', { taxMode: 'gst' });
    const nonGstInv = await createDraft('invoice', 'p101-ngst-01', { taxMode: 'non_gst' });
    const quote = await createDraft('quotation', 'p101-qtn-01', { taxMode: 'gst' });
    const dcQty = await createDraft('challan', 'p101-dc-qty');
    const dcFull = await createDraft('challan', 'p101-dc-full', {
      lines: [{ lineId: 'l1', itemType: 'product', name: 'Pipe', unit: 'PCS', quantity: '2', declaredUnitValue: '500' }],
    });
    const dcPartial = await createDraft('challan', 'p101-dc-part', {
      lines: [
        { lineId: 'l1', itemType: 'product', name: 'Pipe A', unit: 'PCS', quantity: '2', declaredUnitValue: '500' },
        { lineId: 'l2', itemType: 'product', name: 'Pipe B', unit: 'PCS', quantity: '1' },
      ],
    });
    const dcZero = await createDraft('challan', 'p101-dc-zero', {
      lines: [{ lineId: 'l1', itemType: 'product', name: 'Sample', unit: 'PCS', quantity: '1', declaredUnitValue: '0' }],
    });

    // Cross-type guard on /issue returns 404
    const wrongType = await request(sandboxApp)
      .post(`/api/v2/documents/${quote.id}/issue?type=invoice`)
      .set('Origin', SANDBOX_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerCookie)
      .set('Idempotency-Key', 'p101-wrong-type')
      .send({ expectedRevision: quote.revision });
    assert.equal(wrongType.status, 404);

    // Issue GST & non-GST invoices
    const rGst = await request(sandboxApp)
      .post(`/api/v2/documents/${gstInv.id}/issue?type=invoice`)
      .set('Origin', SANDBOX_ORIGIN).set(CSRF).set('Cookie', ownerCookie)
      .set('Idempotency-Key', 'iss-gst-1')
      .send({ expectedRevision: gstInv.revision });
    assert.equal(rGst.status, 200, JSON.stringify(rGst.body));
    assert.match(rGst.body.document.documentNumber, /^TINV\/\d{2}-\d{2}\/00001$/);

    const rNonGst = await request(sandboxApp)
      .post(`/api/v2/documents/${nonGstInv.id}/issue?type=invoice`)
      .set('Origin', SANDBOX_ORIGIN).set(CSRF).set('Cookie', ownerCookie)
      .set('Idempotency-Key', 'iss-ngst-1')
      .send({ expectedRevision: nonGstInv.revision });
    assert.equal(rNonGst.status, 200);
    assert.match(rNonGst.body.document.documentNumber, /^TINV\/\d{2}-\d{2}\/00002$/);

    // Idempotent replay returns exact same number without advancing sequence
    const replay = await request(sandboxApp)
      .post(`/api/v2/documents/${gstInv.id}/issue?type=invoice`)
      .set('Origin', SANDBOX_ORIGIN).set(CSRF).set('Cookie', ownerCookie)
      .set('Idempotency-Key', 'iss-gst-1')
      .send({ expectedRevision: gstInv.revision });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.replayed, true);
    assert.equal(replay.body.document.documentNumber, rGst.body.document.documentNumber);

    // Quotation uses independent TQT sequence & keeps metadata
    const rQuote = await request(sandboxApp)
      .post(`/api/v2/documents/${quote.id}/issue?type=quotation`)
      .set('Origin', SANDBOX_ORIGIN).set(CSRF).set('Cookie', ownerCookie)
      .set('Idempotency-Key', 'iss-qt-1')
      .send({ expectedRevision: quote.revision });
    assert.equal(rQuote.status, 200, JSON.stringify(rQuote.body));
    assert.match(rQuote.body.document.documentNumber, /^TQT\/\d{2}-\d{2}\/00001$/);
    assert.equal(rQuote.body.document.typeDetails.referenceNumber, 'RFQ-101');

    // All 4 challan valuation modes use independent TDC sequence & CHALLAN_VAL_V1
    for (const [doc, expectedNo, expectedStatus, expectedPaise] of [
      [dcQty, '00001', 'none', null],
      [dcFull, '00002', 'complete', 100000],
      [dcPartial, '00003', 'partial', 100000],
      [dcZero, '00004', 'complete', 0],
    ] as const) {
      const rDc = await request(sandboxApp)
        .post(`/api/v2/documents/${doc.id}/issue?type=challan`)
        .set('Origin', SANDBOX_ORIGIN).set(CSRF).set('Cookie', ownerCookie)
        .set('Idempotency-Key', `iss-dc-${expectedNo}`)
        .send({ expectedRevision: doc.revision });
      assert.equal(rDc.status, 200, JSON.stringify(rDc.body));
      assert.match(rDc.body.document.documentNumber, new RegExp(`^TDC/\\d{2}-\\d{2}/${expectedNo}$`));
      assert.equal(rDc.body.document.calculationVersion, 'CHALLAN_VAL_V1');
      assert.equal(rDc.body.document.typeDetails.valuationStatus, expectedStatus);
      assert.equal(rDc.body.document.typeDetails.totalDeclaredValuePaise, expectedPaise);
      assert.equal(rDc.body.document.totals.grandTotalPaise, 0);
    }

    // Issued document is immutable & excluded from draft list
    const editIssued = await request(sandboxApp)
      .patch(`/api/v2/documents/${gstInv.id}?type=invoice`)
      .set('Origin', SANDBOX_ORIGIN).set(CSRF).set('Cookie', ownerCookie)
      .send({ expectedRevision: rGst.body.document.revision, notes: 'tamper' });
    assert.equal(editIssued.status, 409);

    const delIssued = await request(sandboxApp)
      .delete(`/api/v2/documents/${gstInv.id}?expectedRevision=${rGst.body.document.revision}&type=invoice`)
      .set('Origin', SANDBOX_ORIGIN).set(CSRF).set('Cookie', ownerCookie);
    assert.equal(delIssued.status, 409);

    const draftsList = await request(sandboxApp).get('/api/v2/documents?type=invoice').set('Cookie', ownerCookie);
    assert.equal(draftsList.body.items.length, 0);

    // Retire original template & mutate business; historical sandbox PDF still renders with TEST- filename
    await Template.updateOne({ _id: invTplId }, { $set: { status: 'retired' } });
    await Business.updateOne({ _id: bizId }, { $set: { 'company.name': 'Mutated Name' } });

    const pdfRes = await request(sandboxApp)
      .get(`/api/v2/documents/${gstInv.id}/historical-preview?type=invoice`)
      .set('Cookie', ownerCookie)
      .buffer(true)
      .parse(pdfBytesParser);
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers['x-billmitra-sandbox'], '1');
    assert.equal(pdfRes.headers['cache-control'], 'private, no-store');
    assert.ok(String(pdfRes.headers['x-billmitra-filename']).startsWith('TEST-Invoice-TINV-'));
    assert.equal((pdfRes.body as Buffer).subarray(0, 5).toString('ascii'), '%PDF-');

    // Duplicating issued record yields a new unnumbered draft
    const dup = await request(sandboxApp)
      .post(`/api/v2/documents/${gstInv.id}/duplicate?type=invoice`)
      .set('Origin', SANDBOX_ORIGIN).set(CSRF).set('Cookie', ownerCookie)
      .set('Idempotency-Key', 'dup-issued-p101');
    assert.equal(dup.status, 201);
    assert.equal(dup.body.document.status, 'draft');
    assert.equal(dup.body.document.documentNumber, null);
    assert.ok(qtTplId && dcTplId);
  });

  it('recovers quotation & challan after injected failure post-reservation without consuming a second number', async () => {
    const quote = await createDraft('quotation', 'p101-rec-qt');
    faultPoint = 'after_reserve';
    faultFired = false;

    const failed = await request(sandboxApp)
      .post(`/api/v2/documents/${quote.id}/issue?type=quotation`)
      .set('Origin', SANDBOX_ORIGIN).set(CSRF).set('Cookie', ownerCookie)
      .set('Idempotency-Key', 'rec-qt-key-1')
      .send({ expectedRevision: quote.revision });
    assert.equal(failed.status, 500);

    const pending = await DocumentModel.findById(quote.id).lean();
    assert.equal(pending?.status, 'issuance_pending');
    assert.ok(pending?.issuanceState?.reservedNumber?.startsWith('TQT/'));

    // Retry with same Idempotency-Key completes cleanly using original reserved number
    faultPoint = null;
    const recovered = await request(sandboxApp)
      .post(`/api/v2/documents/${quote.id}/issue?type=quotation`)
      .set('Origin', SANDBOX_ORIGIN).set(CSRF).set('Cookie', ownerCookie)
      .set('Idempotency-Key', 'rec-qt-key-1')
      .send({ expectedRevision: quote.revision });
    assert.equal(recovered.status, 200, JSON.stringify(recovered.body));
    assert.equal(recovered.body.document.status, 'issued');
    assert.equal(recovered.body.document.documentNumber, pending?.issuanceState?.reservedNumber);

    const seq = await DocumentSequence.findOne({ businessId: bizId, documentType: 'quotation' }).lean();
    assert.equal(seq?.lastAllocated, 1);
    assert.equal(seq?.pendingReservation, null);
  });
});
