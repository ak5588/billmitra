# Database design V2 — proposed, approval required before schema changes

MongoDB Atlas + Mongoose. Continue existing users and invoices. Do not rename/drop existing fields or collections. Explicit collection names, schema versions, references and migrations are reviewed in Phase 0/1/5. Data example types below are conceptual, not committed Mongoose definitions. Use ObjectId for references, UTC Date timestamps, validated YYYY-MM-DD document dates in India business timezone, normalized strings, exact decimal inputs and integer paise totals (or reviewed equivalent Decimal128 representation). Do not mix float and minor units without a conversion contract.

## Collections
| Collection | Purpose | Tenant scope |
|---|---|---|
| users (existing) | Email/password identity; additive role/status/authVersion | Owner via business relation; admin platform-wide |
| businesses | Company profile, owner relationship, flags, document defaults, assigned templates | _id is tenant identity |
| customers | Reusable customer master | businessId |
| items | Reusable product/service/job-work catalog | businessId |
| documents | V2 invoice/quotation/challan records | businessId |
| templates | Admin-controlled immutable template versions | Global; assigned to business; only permitted versions accessible |
| assets | Persistent compressed branding image versions (optional adapter) | businessId |
| document_sequences | Atomic numbering counters | businessId + type + period |
| activity_logs | Minimal administrative audit events | businessId when applicable |
| invoices (existing) | Preserve V1 records and their original totals | existing user ownership + verified tenant mapping |

No membership collection, stock ledger, payments, subscription or permanent PDF records. Add only approved necessary collections.

## Proposed fields
### users (additive; retain existing _id, name, email, passwordHash, createdAt, updatedAt)
- role: super_admin | business_owner; legacy users without role treated as unprovisioned (no implicit admin).
- status: active | suspended; authVersion: integer >= 0; mustChangePassword: boolean where approved.
- Business link: choose ONE canonical unique relationship. Recommended businesses.ownerUserId unique, resolve via indexed lookup; a user cannot own multiple active businesses initially. Do not persist inconsistent reciprocal pointers without transactional invariants.
- Unique normalized email index. Never expose passwordHash or raw credentials.

### businesses
- _id; ownerUserId (ref users, unique); status (provisioning/active/suspended); schemaVersion; createdAt, updatedAt.
- company: name, tradeName optional, business type optional, phone, WhatsApp number, email, website, address lines, city, state/stateCode, PIN, country; optional GSTIN, PAN; tax settings (mode allowed, approved registration info); optional bank/IFSC/UPI details intended for printing.
- branding: logoAssetId, signatureAssetId, optional stamp/payment QR asset version IDs. Versioned immutable refs, owned by same business.
- visibility: showCompanyProfile boolean. Private admin notes separate from response/print fields.
- documentDefaults by type: terms, notes, optional columns/approved flags, prefix and numbering configuration; no owner-supplied override of admin-owned values.
- assignedTemplates by type: immutable templateVersionId; assignment effective for future issuing only. Unassigned type cannot finalize; show setup-required.

### customers
- _id, businessId, name (required), contactPerson, phone, whatsapp, email optional, billingAddress, shippingAddress, GSTIN/PAN/state/stateCode optional as needed, notes, active flag, timestamps.
- Index businessId + normalizedName; optional business-scoped search key and status/date index. Same customer names can be valid; don't enforce accidental name uniqueness. Archive rather than deleting references; historical snapshots do not depend on live master.

### items
- _id, businessId, type (product/service/job_work), name, description, optional code, HSN/SAC code string, unit, defaultRate decimal INR, tax treatment and rate, inclusive/exclusive price flag; active, timestamps.
- Index businessId + normalizedName, businessId + active. Optional nonempty code uniqueness per tenant requires approval and duplicate audit. No stock count or automatic decrement.

### documents
- _id, schemaVersion, businessId, createdByUserId; type invoice|quotation|challan; status draft|issued|cancelled (P06/P17); revision for optimistic update, timestamps.
- documentNumber optional until issue; sequencePeriod, numberSeries identity; issueDate, createdAt, issuedAt, cancelledAt, cancelReason as applicable; derivedFromDocumentId optional same-tenant lineage.
- party: optional customerId and independent issuer/recipient/shipping snapshots; captured public company data and immutable branding asset IDs.
- taxMode gst|non_gst; supply context and approved tax classification; currency INR; calculationVersion.
- lines: stable lineId, optional catalogItemId, type, name, description, unit, quantity decimal, unitRate decimal, HSN/SAC, discount input, tax class/rate, inclusive flag, calculated base/discount/tax components and total minor units (integer with safe bounds or equivalent exact type).
- totals: gross, discount, taxable base, CGST/SGST/IGST amounts, approved other taxes if applicable, roundOff, grandTotal; distinguish exempt/non-taxable values. No client authority for totals.
- typeDetails: discriminated typed subdocument for quote validity/terms and challan delivery/reference/purpose/quantity requirements; do not reuse invoice-specific compulsory tax columns.
- templateVersionId and immutable render settings snapshot; effective only on finalization; terms/notes; historical renderVersion.
- idempotency key on issuance/create (unique tenant+operation/key or separate request collection if reviewed), request fingerprint and result reference; same key/different payload returns conflict.
- optional legacySource: { collection: invoices, id }; unique sparse/partial mapping; preserve original invoiceNumber and tax calculation exactly.
- **No PDF bytes, fileLink requirement or filesystem location.** A historical legacy field may still exist until explicitly retired; no new persistence.

### templates (immutable versions)
- _id = templateVersionId; templateKey, versionNumber, name, supportedDocumentTypes, rendererKey, validated config (layout/color/field flags), state draft|published|retired, createdBy, timestamps.
- Unique templateKey + versionNumber. Published version cannot mutate; retirement only blocks new assignments. Old versions retained while any historical document references them. No arbitrary user-provided HTML/JS execution. Enforce required fields for each approved document type.

### assets
- _id, businessId, assetKind, normalized MIME, byte length, contentHash, compressed binary or reference to persistent adapter, createdAt. Accept safe decoded image formats and strict size/pixel limits, strip unsafe metadata, no external fetch. Immutable versions and deduplication per business/content. Do not delete referenced versions. No generated PDFs.

### document_sequences
- _id, businessId, type, period (FY or approved stable period), series, lastAllocated integer, updatedAt.
- Unique businessId + type + period + series. Atomic findOneAndUpdate with increment; initialize safely under duplicate race. Issue transaction where supported; otherwise idempotent reserved number with no reuse and documented recovery/gap policy. Never use count/length or client scan. Verify DB support during implementation.

### activity_logs
- _id, actorUserId, affectedBusinessId optional, action enum, targetId, safe metadata (changed field names not secrets or private financial info), createdAt. Index by business/time and actor/time. No raw credentials, tokens or document bodies. Retention approved separately.

## Index and integrity checklist
- documents compound unique partial index on businessId + type + documentNumber for assigned numbers; drafts missing number excluded. If numbering series/period makes full number not globally unique over history, revise format/index together before implementation.
- documents list index businessId + type + issuedAt/createdAt + _id, plus supporting filters; deterministic cursor order. Use bounded search; no unbounded regex or aggregation.
- businessId always supplied from trusted actor, not request. All foreign IDs checked tenant-scoped. Prevent mass assignment. Strict allowlists; reject invalid numeric values, references, date, enums and oversize payloads.
- Verify uniqueness before index creation. Do not rely on Mongoose unique option as validation or assume autoIndex safe in production.
- O01: actual legacy record and duplicate count unknown. No stock/payment collections.

## Migration plan (P02, not authorized yet)
1. Inventory current schemas, indexes, IDs, counts, orphan owners, missing branding, duplicate numbers, existing templates and PDFs in a safe read-only environment. No PII in reports. Determine whether records are real or tests.
2. Take verified encrypted backup and prove restore on a separate DB. Do not use production DB for rehearsal. Prepare explicit mapping of legacy user -> approved business; do not make existing user admin.
3. Write versioned idempotent dry-run migration with mapping, counts, field parity, source IDs, conflict/quarantine reporting, failure checkpoint and safe rerun. Preserve original values (including totals, dates and number strings), legacy ownership, old asset/template fidelity bounds; no retroactive GST calculation. Missing legacy template choice may make exact rendering impossible; label uncertainty and retain old source. Do not invent snapshots.
4. Review plan/rollback and get owner approval before any source DB writes/index changes. Create new collections/additive fields, enforce tenant checks on both old and new paths; avoid duplicate live writers. If compatibility requires old routes, protect them or switch off at controlled cutover, not bypass auth.
5. Test in isolated copy: record counts, sample exact values, legacy PDF/view parity where source allows, rerun/no duplicate, access tests, concurrent issue numbering. Quarantine invalid records rather than discard.
6. Controlled cutover: maintenance/write freeze if required, final backup, repeat dry run, migration, reconcile, confirm browser/API behavior. Rollback restores previous app/compatible data or export/replay new writes with explicit plan; never blindly restore over new customer work.
7. Keep V1 collections/read path and files until explicit retention and deletion review. Stop generating new PDFs in V2; old PDFs are not a dependency and may be evidence for historical review. No automatic removal of uploads/.
