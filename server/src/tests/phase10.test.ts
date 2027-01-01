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
import { Template } from '../models/Template';
import { DocumentModel } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';
import { deriveDocumentActions } from '../services/documentHistoryService';
import {
  buildDefaultShareMessage,
  buildMailtoUrl,
  buildSafeDocumentFilename,
  buildWhatsAppChatUrl,
  normalizeInternationalPhone,
  validateShareEmail,
} from '../domain/documents/actions/documentDistribution';
import {
  createDefaultChallanConfig,
  createDefaultInvoiceConfig,
  createDefaultQuotationConfig,
} from '../domain/rendering/templates/defaults/defaultConfigs';

const TEST_ORIGIN = 'http://localhost:3000';
const CSRF = { 'X-BillMitra-CSRF': '1' };
const TEST_SECRET = 'phase10_strong_jwt_secret_at_least_32_characters';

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

function pdfBytesParser(res: any, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}

describe('Phase 10 — Distribution helpers (pure unit tests)', () => {
  it('builds safe standardized PDF filenames for issued docs and drafts without exposing pending numbers', () => {
    assert.equal(
      buildSafeDocumentFilename({
        type: 'invoice',
        status: 'issued',
        documentNumber: 'INV/26-27/00001',
      }),
      'Invoice-INV-26-27-00001.pdf'
    );
    assert.equal(
      buildSafeDocumentFilename({
        type: 'quotation',
        status: 'issued',
        documentNumber: 'QTN/26-27/00012',
      }),
      'Quotation-QTN-26-27-00012.pdf'
    );
    assert.equal(
      buildSafeDocumentFilename({
        type: 'challan',
        status: 'draft',
        fallbackDate: '2026-12-31',
        revision: 3,
        documentNumber: 'DC/26-27/99999', // must be ignored for drafts
      }),
      'Challan-DRAFT-2026-12-31-r3.pdf'
    );
    assert.equal(
      buildSafeDocumentFilename({
        type: 'invoice',
        status: 'issuance_pending',
        fallbackDate: '2026-12-31',
        revision: 2,
        documentNumber: 'INV/26-27/00077', // must NEVER expose pending number
      }),
      'Invoice-DRAFT-2026-12-31-r2.pdf'
    );
  });

  it('strips path traversal, slashes, CRLF, and control characters from filenames', () => {
    const dirty = buildSafeDocumentFilename({
      type: 'invoice',
      status: 'issued',
      documentNumber: '..\\..\\etc/passwd\r\nX-Evil: 1<>:"|?*',
    });
    assert.ok(!dirty.includes('..'));
    assert.ok(!dirty.includes('/'));
    assert.ok(!dirty.includes('\\'));
    assert.ok(!dirty.includes('\r'));
    assert.ok(!dirty.includes('\n'));
    assert.ok(dirty.endsWith('.pdf'));
    assert.ok(dirty.length <= 114);
  });

  it('normalizes international phone numbers conservatively and rejects invalid/ambiguous input', () => {
    const indianWithDefault = normalizeInternationalPhone('98765 43210', '91');
    assert.equal(indianWithDefault.valid, true);
    assert.equal(indianWithDefault.waDigits, '919876543210');
    assert.equal(indianWithDefault.e164, '+919876543210');

    const tenDigitNoDefault = normalizeInternationalPhone('9876543210');
    assert.equal(tenDigitNoDefault.valid, false);

    const ukWithPlus = normalizeInternationalPhone('+44 7700 900123', '91');
    assert.equal(ukWithPlus.valid, true);
    assert.equal(ukWithPlus.waDigits, '447700900123');

    assert.equal(normalizeInternationalPhone('12345', '91').valid, false);
    assert.equal(normalizeInternationalPhone('98765abc10', '91').valid, false);
    assert.equal(normalizeInternationalPhone('+919876543210\r\nfoo').valid, false);
  });

  it('validates share emails and rejects header-injection characters', () => {
    assert.equal(validateShareEmail('buyer@example.com').valid, true);
    assert.equal(validateShareEmail('buyer@example.com,evil@example.com').valid, false);
    assert.equal(validateShareEmail('buyer@example.com;evil@example.com').valid, false);
    assert.equal(validateShareEmail('buyer@example.com\r\nBcc:evil@example.com').valid, false);
    assert.equal(validateShareEmail('<buyer@example.com>').valid, false);
    assert.equal(validateShareEmail('not-an-email').valid, false);
  });

  it('builds safe encoded WhatsApp/mailto URLs and document-specific draft/issued messages', () => {
    const draftInv = buildDefaultShareMessage({
      type: 'invoice',
      status: 'draft',
      businessName: 'Acme Traders',
      documentNumber: 'INV/26-27/00099',
    });
    assert.match(draftInv.message, /draft and has not been officially issued/i);
    assert.ok(!draftInv.message.includes('INV/26-27/00099'));

    const issuedChallan = buildDefaultShareMessage({
      type: 'challan',
      status: 'issued',
      businessName: 'Acme Traders',
      documentNumber: 'DC/26-27/00004',
    });
    assert.match(issuedChallan.subject, /Delivery Challan DC\/26-27\/00004/);
    assert.ok(!/tax invoice/i.test(issuedChallan.subject + ' ' + issuedChallan.message));

    const wa = buildWhatsAppChatUrl('919876543210', 'Line 1 & 2\nHello?');
    assert.ok(wa.startsWith('https://wa.me/919876543210?text='));
    assert.ok(wa.includes('%26'));
    assert.ok(wa.includes('%0A'));

    const mailto = buildMailtoUrl('a@b.com', 'Subj\r\nInject', 'Body & line\n2');
    assert.ok(!mailto.includes('\r'));
    assert.ok(!mailto.includes('\n'));
    assert.ok(mailto.startsWith('mailto:a%40b.com?subject='));
  });
});

describe('Phase 10 — PDF actions, security, filenames & safety boundaries', () => {
  let app: any;
  let config: AppConfig;
  let adminCookie: string;
  let ownerACookie: string;
  let ownerBCookie: string;
  let ownerAId: string;
  let bizAId: string;
  let bizBId: string;
  let invTplId: string;
  let qtnTplId: string;
  let chlTplId: string;
  const dbName = `billmitra_phase10_test_${process.pid}_${Date.now()}`;
  const uploadsDir = path.resolve(__dirname, '../../uploads');
  let uploadsBefore: string[] = [];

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
    config = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: TEST_SECRET,
      CLIENT_URL: TEST_ORIGIN,
      SESSION_TTL_HOURS: '8',
      AUTH_RATE_LIMIT_WINDOW_MS: '60000',
      AUTH_RATE_LIMIT_MAX_IP: '500',
      AUTH_RATE_LIMIT_MAX_ACCOUNT: '500',
    });
    app = createApp({ config });
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      if (/test/i.test(mongoose.connection.name) && mongoose.connection.name !== 'billmitra') {
        await mongoose.connection.dropDatabase();
      }
      await mongoose.disconnect();
    }
    const uploadsAfter = fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir).sort() : [];
    assert.deepEqual(uploadsAfter, uploadsBefore, 'Phase 10 tests must not persist files in server/uploads/');
  });

  beforeEach(async () => {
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
      name: 'Super Admin',
      email: 'admin10@test.local',
      password: adminPass,
    });
    adminCookie = await loginCookie(app, admin.email, adminPass, config.cookieName);

    const pA = await provisionBusiness(
      admin.id,
      {
        company: {
          name: 'Alpha Engineering',
          tax: {
            gstin: '27AAACA1234A1Z5',
            defaultTaxMode: 'gst',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['0', '5', '12', '18', '28'],
          },
          address: {
            line1: 'Plot 1',
            city: 'Pune',
            state: 'Maharashtra',
            stateCode: '27',
            pinCode: '411018',
          },
        },
        owner: { name: 'Owner A', email: 'ownera10@test.local', temporaryPassword: tempPass },
        showCompanyProfile: true,
      },
      'p10-biz-a'
    );
    const pB = await provisionBusiness(
      admin.id,
      {
        company: { name: 'Beta Trading' },
        owner: { name: 'Owner B', email: 'ownerb10@test.local', temporaryPassword: tempPass },
        showCompanyProfile: true,
      },
      'p10-biz-b'
    );
    bizAId = pA.business.id;
    bizBId = pB.business.id;
    ownerAId = (await User.findOne({ email: 'ownera10@test.local' }).select('_id').lean())!._id.toString();

    ownerACookie = await activateOwnerCookie(app, 'ownera10@test.local', tempPass, newPass, config.cookieName);
    ownerBCookie = await activateOwnerCookie(app, 'ownerb10@test.local', tempPass, newPass, config.cookieName);

    let bizARev = pA.business.revision;
    for (const [docType, cfg, name] of [
      ['invoice', createDefaultInvoiceConfig(), 'P10 Inv'],
      ['quotation', createDefaultQuotationConfig(), 'P10 Qt'],
      ['challan', createDefaultChallanConfig(), 'P10 Dc'],
    ] as const) {
      const c = await request(app)
        .post('/api/v2/admin/templates')
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ name, config: cfg });
      assert.equal(c.status, 201, JSON.stringify(c.body));
      const p = await request(app)
        .post(`/api/v2/admin/templates/${c.body.template.id}/publish`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ expectedRevision: 0 });
      assert.equal(p.status, 200, JSON.stringify(p.body));
      const a = await request(app)
        .put(`/api/v2/admin/businesses/${bizAId}/templates/${docType}`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', adminCookie)
        .send({ templateId: p.body.template.id, expectedRevision: bizARev });
      assert.equal(a.status, 200, JSON.stringify(a.body));
      bizARev = a.body.revision;
      if (docType === 'invoice') invTplId = p.body.template.id;
      if (docType === 'quotation') qtnTplId = p.body.template.id;
      if (docType === 'challan') chlTplId = p.body.template.id;
    }
  });

  async function createDraft(type: 'invoice' | 'quotation' | 'challan', key: string) {
    const base = {
      type,
      taxMode: type === 'challan' ? 'non_gst' : 'gst',
      placeOfSupplyCode: '27',
      customerSnapshot: {
        name: `Party ${type}`,
        phone: '+91 9876543210',
        email: 'party@test.local',
        billingAddress: { stateCode: '27' },
      },
      lines: [
        type === 'challan'
          ? {
              lineId: 'l1',
              itemType: 'product',
              name: 'Steel Pipe',
              unit: 'PCS',
              quantity: '5',
            }
          : {
              lineId: 'l1',
              itemType: 'product',
              name: 'Motor Pump',
              hsnSacCode: '8413',
              unit: 'NOS',
              quantity: '2',
              unitRate: '1000',
              priceIncludesGst: false,
              taxClassification: 'taxable',
              gstRate: '18',
              discount: { type: 'none', value: null },
            },
      ],
      typeDetails: type === 'challan' ? { movementPurpose: 'goods_transfer' } : {},
      terms: 'Standard terms',
      notes: '',
    };
    const res = await request(app)
      .post('/api/v2/documents')
      .set('Origin', TEST_ORIGIN)
      .set(CSRF)
      .set('Cookie', ownerACookie)
      .set('Idempotency-Key', key)
      .send(base);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.document;
  }

  it('serves on-demand draft PDFs with safe filenames, no-store, and zero sequence consumption', async () => {
    const inv = await createDraft('invoice', 'p10-d-inv');
    const qtn = await createDraft('quotation', 'p10-d-qtn');
    const chl = await createDraft('challan', 'p10-d-chl');

    for (const [doc, prefix] of [
      [inv, 'Invoice-DRAFT-'],
      [qtn, 'Quotation-DRAFT-'],
      [chl, 'Challan-DRAFT-'],
    ] as const) {
      const res = await request(app)
        .get(`/api/v2/documents/${doc.id}/preview?expectedRevision=${doc.revision}&type=${doc.type}`)
        .set('Cookie', ownerACookie)
        .buffer(true)
        .parse(pdfBytesParser);

      assert.equal(res.status, 200);
      assert.match(String(res.headers['content-type']), /^application\/pdf/);
      assert.equal(res.headers['cache-control'], 'private, no-store');
      assert.equal(res.headers['x-billmitra-draft-preview'], '1');
      assert.equal(res.headers['x-billmitra-document-type'], doc.type);
      const fname = String(res.headers['x-billmitra-filename'] || '');
      assert.ok(fname.startsWith(prefix), `Expected filename ${fname} to start with ${prefix}`);
      assert.ok(fname.endsWith('.pdf'));
      assert.ok(String(res.headers['content-disposition']).includes(fname));
      assert.equal((res.body as Buffer).subarray(0, 5).toString('ascii'), '%PDF-');
    }

    assert.equal(await DocumentSequence.countDocuments({}), 0);

    // Revision mismatch & cross-type mismatch rejected
    const revMismatch = await request(app)
      .get(`/api/v2/documents/${inv.id}/preview?expectedRevision=99&type=invoice`)
      .set('Cookie', ownerACookie);
    assert.equal(revMismatch.status, 409);

    const typeMismatch = await request(app)
      .get(`/api/v2/documents/${inv.id}/preview?expectedRevision=${inv.revision}&type=quotation`)
      .set('Cookie', ownerACookie);
    assert.equal(typeMismatch.status, 404);
  });

  it('enforces auth, tenant isolation, Super Admin denial, suspended business, and revoked session', async () => {
    const inv = await createDraft('invoice', 'p10-sec-inv');
    const url = `/api/v2/documents/${inv.id}/preview?expectedRevision=${inv.revision}&type=invoice`;

    // Unauthenticated
    assert.equal((await request(app).get(url)).status, 401);
    // Super Admin denied client financial document PDF
    assert.equal((await request(app).get(url).set('Cookie', adminCookie)).status, 403);
    // Cross-business denied
    assert.equal((await request(app).get(url).set('Cookie', ownerBCookie)).status, 404);

    // Suspended business denied
    await Business.updateOne({ _id: bizAId }, { $set: { status: 'suspended' } });
    assert.ok([401, 403].includes((await request(app).get(url).set('Cookie', ownerACookie)).status));
    await Business.updateOne({ _id: bizAId }, { $set: { status: 'active' } });

    // Revoked session denied
    await User.updateOne({ _id: ownerAId }, { $inc: { authVersion: 1 } });
    assert.equal((await request(app).get(url).set('Cookie', ownerACookie)).status, 401);
  });

  it('derives print/download/share flags strictly and blocks issuance_pending & pending drafts', async () => {
    const draftInv = await createDraft('invoice', 'p10-act-draft');
    const detailsDraft = await request(app)
      .get(`/api/v2/documents/${draftInv.id}/details?type=invoice`)
      .set('Cookie', ownerACookie);
    assert.equal(detailsDraft.status, 200);
    assert.equal(detailsDraft.body.actions.print, true);
    assert.equal(detailsDraft.body.actions.download, true);
    assert.equal(detailsDraft.body.actions.share, true);

    assert.equal(
      deriveDocumentActions({ status: 'draft', issuanceState: { idempotencyKey: 'x' } }).print,
      false
    );
    assert.equal(
      deriveDocumentActions({ status: 'issuance_pending', issuanceState: { idempotencyKey: 'x' } }).share,
      false
    );

    const pendingDoc = await DocumentModel.create({
      businessId: new mongoose.Types.ObjectId(bizAId),
      createdByUserId: new mongoose.Types.ObjectId(ownerAId),
      type: 'invoice',
      status: 'issuance_pending',
      revision: 1,
      taxContext: { taxMode: 'non_gst', supplierStateCode: '', placeOfSupplyCode: '', supplyKind: null },
      customerSnapshot: { name: 'Pending Co' },
      lines: [],
      totals: {
        grossAmountPaise: 0,
        discountAmountPaise: 0,
        taxableAmountPaise: 0,
        nonTaxableAmountPaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        utgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 0,
        roundingAdjustmentPaise: 0,
        grandTotalPaise: 0,
        hasMixedPriceBasis: false,
      },
      issuanceState: {
        intentId: 'p10-intent-1',
        acceptedRevision: 1,
        acceptedDate: '2026-12-31',
        financialYear: '26-27',
        sequenceKey: 'invoice:26-27',
        reservedNumber: null,
        idempotencyKey: 'p10-pend',
        requestFingerprint: 'fp-p10-pend',
        acceptedAt: new Date(),
        stage: 'intent_saved',
      },
    });

    const pendingDetails = await request(app)
      .get(`/api/v2/documents/${pendingDoc._id}/details?type=invoice`)
      .set('Cookie', ownerACookie);
    assert.equal(pendingDetails.status, 200);
    assert.equal(pendingDetails.body.actions.print, false);
    assert.equal(pendingDetails.body.actions.download, false);
    assert.equal(pendingDetails.body.actions.share, false);

    assert.equal(
      (
        await request(app)
          .get(`/api/v2/documents/${pendingDoc._id}/preview?expectedRevision=1&type=invoice`)
          .set('Cookie', ownerACookie)
      ).status,
      409
    );
    assert.equal(
      (
        await request(app)
          .get(`/api/v2/documents/${pendingDoc._id}/historical-preview?type=invoice`)
          .set('Cookie', ownerACookie)
      ).status,
      409
    );
  });

  it('serves historical issued PDF with safe filename after template retirement and master mutation, and rejects incomplete snapshots', async () => {
    const bId = new mongoose.Types.ObjectId(bizAId);
    const uId = new mongoose.Types.ObjectId(ownerAId);
    const issued = await DocumentModel.create({
      businessId: bId,
      createdByUserId: uId,
      type: 'invoice',
      status: 'issued',
      revision: 2,
      documentNumber: 'INV/26-27/00001',
      documentDate: '2026-12-31',
      financialYear: '26-27',
      calculationVersion: 'INR_LINE_V1',
      issuedAt: new Date('2026-12-31T10:00:00Z'),
      taxContext: { taxMode: 'gst', supplierStateCode: '27', placeOfSupplyCode: '27', supplyKind: 'intra_state_sgst' },
      issuerSnapshot: {
        companyName: 'Original Alpha Name',
        tradeName: '',
        businessType: 'Private Limited',
        contactPerson: 'Owner',
        mobile: '9822001122',
        whatsapp: '',
        email: 'orig@test.local',
        website: '',
        address: { line1: 'Plot 1', line2: '', city: 'Pune', district: '', state: 'Maharashtra', stateCode: '27', pinCode: '411018', country: 'India' },
        gstin: '27AAACA1234A1Z5',
        pan: '',
        registrationCategory: 'regular_gst',
        registrationStateCode: '27',
        banking: { bankName: '', accountHolderName: '', accountNumber: '', ifsc: '', upiId: '' },
      },
      customerSnapshot: {
        name: 'Original Buyer',
        contactPerson: '',
        phone: '',
        whatsapp: '',
        email: '',
        gstin: '',
        pan: '',
        billingAddress: { line1: '', line2: '', city: '', state: '', stateCode: '', pinCode: '' },
        shippingAddress: { line1: '', line2: '', city: '', state: '', stateCode: '', pinCode: '' },
      },
      lines: [
        {
          lineId: 'l1',
          catalogItemId: null,
          itemType: 'product',
          name: 'Original Widget',
          description: '',
          hsnSacCode: '8413',
          unit: 'NOS',
          quantity: '1',
          unitRate: '100.00',
          priceIncludesGst: false,
          enteredPriceBasis: 'gst_exclusive',
          taxClassification: 'taxable',
          gstRate: '18',
          discountType: 'none',
          discountValue: null,
          grossAmountPaise: 10000,
          discountAmountPaise: 0,
          netEnteredPaise: 10000,
          taxableAmountPaise: 10000,
          nonTaxableAmountPaise: 0,
          cgstPaise: 900,
          sgstPaise: 900,
          utgstPaise: 0,
          igstPaise: 0,
          totalTaxPaise: 1800,
          lineTotalPaise: 11800,
          declaredUnitValue: null,
          declaredLineValuePaise: null,
        },
      ],
      totals: {
        grossAmountPaise: 10000,
        discountAmountPaise: 0,
        taxableAmountPaise: 10000,
        nonTaxableAmountPaise: 0,
        cgstPaise: 900,
        sgstPaise: 900,
        utgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 1800,
        roundingAdjustmentPaise: 0,
        grandTotalPaise: 11800,
        hasMixedPriceBasis: false,
      },
      templateVersionId: invTplId,
      brandingAssetIds: {},
    });

    // Mutate business & retire original template
    await Business.updateOne(
      { _id: bizAId },
      { $set: { 'company.name': 'Renamed Business', 'templateAssignments.invoice': null } }
    );
    await Template.updateOne({ _id: invTplId }, { $set: { status: 'retired' } });

    const res = await request(app)
      .get(`/api/v2/documents/${issued._id}/historical-preview?type=invoice`)
      .set('Cookie', ownerACookie)
      .buffer(true)
      .parse(pdfBytesParser);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.headers['x-billmitra-filename'], 'Invoice-INV-26-27-00001.pdf');
    assert.equal(res.headers['cache-control'], 'private, no-store');
    assert.equal((res.body as Buffer).subarray(0, 5).toString('ascii'), '%PDF-');

    // Missing snapshot fails closed with 409 HISTORICAL_SNAPSHOT_INCOMPLETE
    const broken = await DocumentModel.create({
      businessId: bId,
      createdByUserId: uId,
      type: 'invoice',
      status: 'issued',
      revision: 1,
      documentNumber: 'INV/26-27/00002',
      documentDate: '2026-12-31',
      financialYear: '26-27',
      taxContext: { taxMode: 'non_gst', supplierStateCode: '', placeOfSupplyCode: '', supplyKind: null },
      customerSnapshot: { name: 'Broken Buyer' },
      lines: [],
      totals: {
        grossAmountPaise: 0,
        discountAmountPaise: 0,
        taxableAmountPaise: 0,
        nonTaxableAmountPaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        utgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 0,
        roundingAdjustmentPaise: 0,
        grandTotalPaise: 0,
        hasMixedPriceBasis: false,
      },
    });
    const brokenRes = await request(app)
      .get(`/api/v2/documents/${broken._id}/historical-preview?type=invoice`)
      .set('Cookie', ownerACookie);
    assert.equal(brokenRes.status, 409);
    assert.equal(brokenRes.body.code, 'HISTORICAL_SNAPSHOT_INCOMPLETE');
  });

  it('keeps real issuance disabled with 503 REAL_ISSUANCE_DISABLED for all document types', async () => {
    const inv = await createDraft('invoice', 'p10-iss-inv');
    const qtn = await createDraft('quotation', 'p10-iss-qtn');
    const chl = await createDraft('challan', 'p10-iss-chl');

    for (const doc of [inv, qtn, chl]) {
      const res = await request(app)
        .post(`/api/v2/documents/${doc.id}/issue`)
        .set('Origin', TEST_ORIGIN)
        .set(CSRF)
        .set('Cookie', ownerACookie)
        .set('Idempotency-Key', `p10-issue-${doc.type}`)
        .send({ expectedRevision: doc.revision });
      assert.equal(res.status, 503);
      assert.equal(res.body.code, 'REAL_ISSUANCE_DISABLED');
    }

    assert.ok(qtnTplId && chlTplId && bizBId);
  });
});
