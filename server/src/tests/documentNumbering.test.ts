import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  formatDocumentNumber,
  getIndiaBusinessDate,
  getIndianFinancialYear,
  MAX_DOCUMENT_NUMBER_LENGTH,
  MAX_SEQUENCE_NUMBER,
  validateNumberPrefix,
} from '../domain/documents/numbering/financialYear';
import { Business } from '../models/Business';
import { DocumentSequence } from '../models/DocumentSequence';
import { User } from '../models/User';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';
import { configureDocumentSequence } from '../services/documentSequenceService';

function buildSafeTestMongoUri(): string {
  const dbName = `billmitra_phase5_num_test_${process.pid}_${Date.now()}`;
  return `mongodb://127.0.0.1:27017/${dbName}`;
}

describe('BillMitra V2 Phase 5 — Indian Financial-Year Numbering', () => {
  const testMongoUri = buildSafeTestMongoUri();
  let adminId = '';
  let businessId = '';

  before(async () => {
    await mongoose.connect(testMongoUri);
    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      DocumentSequence.createIndexes(),
    ]);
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
      DocumentSequence.deleteMany({}),
    ]);
    const admin = await createSuperAdminAccount({
      name: 'Num Admin',
      email: 'num-admin@example.com',
      password: 'Num Admin Strong Pass 01',
    });
    adminId = admin.id;
    const biz = await provisionBusiness(
      adminId,
      {
        company: { name: 'Num Test Co' },
        owner: {
          name: 'Num Owner',
          email: 'num-owner@example.com',
          temporaryPassword: 'Num Owner Temp Pass 01',
        },
        showCompanyProfile: true,
      },
      'num-biz-key-001'
    );
    businessId = biz.business.id;
  });

  it('computes Indian FY strictly in Asia/Kolkata timezone (31 Mar vs 1 Apr boundary)', () => {
    // 2027-03-31T18:29:59Z === 2027-03-31 23:59:59 IST -> FY 26-27
    const mar31Ist = new Date('2027-03-31T18:29:59Z');
    assert.equal(getIndiaBusinessDate(mar31Ist), '2027-03-31');
    assert.equal(getIndianFinancialYear('2027-03-31').code, '26-27');

    // 2027-03-31T18:30:00Z === 2027-04-01 00:00:00 IST -> FY 27-28 (even though UTC is still March 31!)
    const apr1Ist = new Date('2027-03-31T18:30:00Z');
    assert.equal(getIndiaBusinessDate(apr1Ist), '2027-04-01');
    assert.equal(getIndianFinancialYear('2027-04-01').code, '27-28');
  });

  it('validates prefix format, 16-char Rule 46(b) ceiling, and max sequence exhaustion', () => {
    assert.equal(formatDocumentNumber('inv', '26-27', 1), 'INV/26-27/00001');
    assert.equal(formatDocumentNumber('ABCD', '26-27', 99999).length, MAX_DOCUMENT_NUMBER_LENGTH);
    assert.throws(() => validateNumberPrefix('TOOLONG'));
    assert.throws(() => validateNumberPrefix('IN#V'));
    assert.throws(() => formatDocumentNumber('INV', '26-27', 0));
    assert.throws(() => formatDocumentNumber('INV', '26-27', MAX_SEQUENCE_NUMBER + 1));
  });

  it('supports startingNumber config, prefix conflict detection, and permanent lock after reservation', async () => {
    const seq1 = await configureDocumentSequence(
      adminId,
      businessId,
      { documentType: 'invoice', prefix: 'BM', startingNumber: 120, financialYear: '26-27' }
    );
    assert.equal(seq1.auditRecorded, true);
    assert.equal(seq1.sequence.nextPreview, 'BM/26-27/00120');

    // Update allowed BEFORE first reservation
    const updated = await configureDocumentSequence(
      adminId,
      businessId,
      {
        documentType: 'invoice',
        prefix: 'INV',
        startingNumber: 500,
        financialYear: '26-27',
        expectedVersion: seq1.sequence.sequenceVersion,
      }
    );
    assert.equal(updated.auditRecorded, true);
    assert.equal(updated.sequence.nextPreview, 'INV/26-27/00500');

    // Conflicting prefix across another document type in same FY rejected
    await assert.rejects(
      () =>
        configureDocumentSequence(adminId, businessId, {
          documentType: 'quotation',
          prefix: 'INV',
          startingNumber: 1,
          financialYear: '26-27',
        }),
      (err: any) => err?.code === 'PREFIX_CONFLICT'
    );

    // Simulate lock after first reservation
    await DocumentSequence.findByIdAndUpdate(updated.sequence.id, {
      $set: { configLocked: true },
    });

    await assert.rejects(
      () =>
        configureDocumentSequence(adminId, businessId, {
          documentType: 'invoice',
          prefix: 'NEW',
          startingNumber: 1,
          financialYear: '26-27',
        }),
      (err: any) => err?.code === 'SEQUENCE_CONFIG_LOCKED'
    );
  });
});
