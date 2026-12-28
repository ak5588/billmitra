import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { User } from '../models/User';
import { Business } from '../models/Business';
import { DocumentModel } from '../models/Document';
import { DocumentSequence } from '../models/DocumentSequence';
import { createSuperAdminAccount } from '../services/authService';
import { provisionBusiness } from '../services/businessService';
import {
  createDocumentDraft,
  deleteDocumentDraft,
  updateDocumentDraft,
} from '../services/documentService';
import { issueDocument } from '../services/documentIssuanceService';
import type { IssuanceFailurePoint } from '../types/document';

function buildSafeTestMongoUri(): string {
  return `mongodb://127.0.0.1:27017/billmitra_phase5_rec_test_${process.pid}_${Date.now()}`;
}

describe('BillMitra V2 Phase 5 — Standalone-Safe Failure Recovery & Concurrency', () => {
  const testMongoUri = buildSafeTestMongoUri();
  let adminId = '';
  let businessId = '';
  let ownerUserId = '';

  const templateResolver = async () => ({ templateVersionId: 'tpl-inv-v1' });

  before(async () => {
    await mongoose.connect(testMongoUri);
    await Promise.all([
      User.createIndexes(),
      Business.createIndexes(),
      DocumentModel.createIndexes(),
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
      DocumentModel.deleteMany({}),
      DocumentSequence.deleteMany({}),
    ]);

    const admin = await createSuperAdminAccount({
      name: 'Rec Admin',
      email: 'rec-admin@example.com',
      password: 'Rec Admin Strong Pass 01',
    });
    adminId = admin.id;

    const biz = await provisionBusiness(
      adminId,
      {
        company: {
          name: 'Recovery Corp',
          tax: {
            gstin: '27AABCR1234F1Z9',
            defaultTaxMode: 'gst',
            registrationCategory: 'regular_gst',
            registrationStateCode: '27',
            permittedTaxModes: ['gst', 'non_gst'],
            permittedGstRates: ['18'],
          },
        },
        owner: {
          name: 'Rec Owner',
          email: 'rec-owner@example.com',
          temporaryPassword: 'Rec Owner Temp Pass 01',
        },
        showCompanyProfile: true,
      },
      'rec-biz-001'
    );
    businessId = biz.business.id;
    ownerUserId = biz.business.owner!.id;
  });

  async function makeInvoiceDraft(name = 'Buyer Co') {
    const { document } = await createDocumentDraft(businessId, ownerUserId, {
      type: 'invoice',
      taxMode: 'gst',
      placeOfSupplyCode: '27',
      customerId: null,
      customerSnapshot: { name },
      lines: [
        {
          lineId: 'l1',
          itemType: 'product',
          name: 'Valve',
          quantity: '1',
          unitRate: '1000.00',
          taxClassification: 'taxable',
          priceIncludesGst: false,
          gstRate: '18',
        },
      ],
      terms: '',
      notes: '',
    });
    return document;
  }

  it('recovers deterministically from crashes at EVERY durable stage without duplicate numbers or snapshot drift', async () => {
    const stages: IssuanceFailurePoint[] = [
      'before_intent',
      'after_intent',
      'before_reserve',
      'after_reserve',
      'before_finalize',
      'after_finalize',
      'after_cleanup',
      'before_response',
    ];

    const issuedNumbers = new Set<string>();

    for (let i = 0; i < stages.length; i++) {
      const stage = stages[i];
      const draft = await makeInvoiceDraft(`Buyer ${stage}`);
      const key = `recover-key-${stage}-${i}`;
      const acceptedClock = { now: () => new Date('2027-03-31T18:00:00Z') }; // 2027-03-31 23:30 IST -> FY 26-27

      let crashed = false;
      await assert.rejects(
        () =>
          issueDocument({
            businessId,
            documentId: draft.id,
            idempotencyKey: key,
            expectedRevision: 0,
            deps: {
              clock: acceptedClock,
              templateResolver,
              onStage: (point) => {
                if (point === stage && !crashed) {
                  crashed = true;
                  throw new Error(`INJECTED_CRASH_${stage}`);
                }
              },
            },
          }),
        new RegExp(`INJECTED_CRASH_${stage}`)
      );

      // Verify edit & delete blocked once durable intent exists (after_intent onward)
      if (stage !== 'before_intent') {
        const persisted = await DocumentModel.findById(draft.id).lean();
        if (persisted?.status === 'issuance_pending') {
          await assert.rejects(
            () =>
              updateDocumentDraft(businessId, draft.id, {
                expectedRevision: persisted.revision,
                hasCustomerId: false,
                notes: 'Should fail',
              }),
            (err: any) => err?.code === 'DOCUMENT_ISSUANCE_PENDING'
          );
          await assert.rejects(
            () => deleteDocumentDraft(businessId, draft.id, persisted.revision),
            (err: any) => err?.code === 'DOCUMENT_ISSUANCE_PENDING'
          );
        }
      }

      // Mutate company name AND advance clock past midnight into NEXT financial year (FY 27-28)!
      await Business.findByIdAndUpdate(businessId, {
        $set: { 'company.name': `Mutated Corp ${i}` },
      });
      const nextFyClock = { now: () => new Date('2027-03-31T19:00:00Z') }; // 2027-04-01 00:30 IST -> FY 27-28

      // Retry recovery with same idempotencyKey
      const recovered = await issueDocument({
        businessId,
        documentId: draft.id,
        idempotencyKey: key,
        expectedRevision: 0,
        deps: {
          clock: nextFyClock,
          templateResolver,
        },
      });

      assert.equal(recovered.status, 'issued');
      assert.ok(recovered.document.documentNumber);
      if (stage !== 'before_intent') {
        assert.equal(
          recovered.document.financialYear,
          '26-27',
          `Stage ${stage} must preserve accepted FY 26-27 across midnight transition`
        );
        assert.equal(recovered.document.documentDate, '2027-03-31');
      } else {
        // Before intent was persisted, retry legitimately accepts under the new India date/FY.
        assert.equal(recovered.document.financialYear, '27-28');
        assert.equal(recovered.document.documentDate, '2027-04-01');
      }
      assert.ok(
        !issuedNumbers.has(recovered.document.documentNumber!),
        `Duplicate number ${recovered.document.documentNumber} detected after stage ${stage}!`
      );
      issuedNumbers.add(recovered.document.documentNumber!);

      // Snapshot must keep the company name captured BEFORE the crash (except before_intent, where intent wasn't saved yet)
      if (stage !== 'before_intent') {
        const expectedCompany = `Mutated Corp ${i - 1}`;
        assert.equal(recovered.document.issuerSnapshot?.companyName, expectedCompany);
      }

      // Sequence pending slot MUST be cleared after recovery
      const seq = await DocumentSequence.findOne({
        businessId,
        documentType: 'invoice',
        financialYear: recovered.document.financialYear,
      }).lean();
      assert.equal(seq?.pendingReservation, null);
    }

    assert.equal(issuedNumbers.size, stages.length);
  });

  it('guarantees at-most-once issuance under simultaneous requests on the same draft & unique numbers across concurrent drafts', async () => {
    const fixedClock = { now: () => new Date('2026-10-15T06:00:00Z') };
    const sharedDraft = await makeInvoiceDraft('Race Same Draft');

    // 1. Concurrent attempts on SAME draft with DIFFERENT idempotency keys
    const sameDraftResults = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) =>
        issueDocument({
          businessId,
          documentId: sharedDraft.id,
          idempotencyKey: `same-draft-key-${i}`,
          expectedRevision: 0,
          deps: { clock: fixedClock, templateResolver },
        })
      )
    );
    const winners = sameDraftResults.filter((r) => r.status === 'fulfilled');
    assert.equal(winners.length, 1, 'Exactly one concurrent key must win on the same draft');
    const winningNum = (winners[0] as PromiseFulfilledResult<any>).value.document.documentNumber;

    // 2. Concurrent issuance across 6 DIFFERENT drafts (retry cleanly on SEQUENCE_BUSY_PENDING_RECOVERY)
    const drafts = await Promise.all(
      Array.from({ length: 6 }, (_, i) => makeInvoiceDraft(`Concurrent Buyer ${i}`))
    );

    const issueWithRetry = async (docId: string, key: string) => {
      for (let attempt = 0; attempt < 15; attempt++) {
        try {
          return await issueDocument({
            businessId,
            documentId: docId,
            idempotencyKey: key,
            expectedRevision: 0,
            deps: { clock: fixedClock, templateResolver },
          });
        } catch (err: any) {
          if (err?.code === 'SEQUENCE_BUSY_PENDING_RECOVERY') {
            await new Promise((r) => setTimeout(r, 15 * (attempt + 1)));
            continue;
          }
          throw err;
        }
      }
      throw new Error(`Exceeded retry attempts for ${docId}`);
    };

    const issued = await Promise.all(
      drafts.map((d, i) => issueWithRetry(d.id, `conc-draft-key-${i}`))
    );
    const allNums = new Set([winningNum, ...issued.map((r) => r.document.documentNumber!)]);
    assert.equal(allNums.size, 7, 'All 7 issued invoices must have strictly unique numbers');

    // Sequence is clean & locked
    const seq = await DocumentSequence.findOne({
      businessId,
      documentType: 'invoice',
      financialYear: '26-27',
    }).lean();
    assert.equal(seq?.configLocked, true);
    assert.equal(seq?.pendingReservation, null);
    assert.equal(seq?.lastAllocated, 7);
  });
});
