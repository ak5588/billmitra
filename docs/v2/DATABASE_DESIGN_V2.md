# Database design V2 — proposed, approval required before schema changes

**As-built update (28 December 2026 — after Phase 5 implementation):**
- **Implemented collections:** `users` (additive V2 fields + `unique_single_super_admin` + sparse unique `unique_user_provisioning_key`), `businesses` (additive `company.tax.{registrationCategory,registrationStateCode,permittedTaxModes,permittedGstRates}`), `assets`, `activity_logs` (includes `document_sequence_configured`), `customers`, `items` (additive optional `taxClassification`, `defaultGstRate`, `priceIncludesGst`), `documents`, `document_sequences`, plus preserved legacy `invoices` (untouched).
- **Still proposed (NOT implemented):** `templates`.
- Local dev MongoDB is verified **standalone** (`setName: null`, transactions unavailable); multi-record provisioning uses the idempotent, fail-closed, recoverable state machine documented below.

MongoDB Atlas + Mongoose. Continue existing users and invoices. Do not rename/drop existing fields or collections. Explicit collection names, schema versions, references and migrations are reviewed in Phase 0/1/5. Data example types below are conceptual, not committed Mongoose definitions. Use ObjectId for references, UTC Date timestamps, validated YYYY-MM-DD document dates in India business timezone, normalized strings, exact decimal inputs and integer paise totals (or reviewed equivalent Decimal128 representation). Do not mix float and minor units without a conversion contract.

## Collections
| Collection | Purpose | Tenant scope | Status |
|---|---|---|---|
| users (existing) | Email/password identity; additive `role`, `status`, `authVersion`, `mustChangePassword`, temporary `provisioningKey` | Owner via `businesses.ownerUserId`; admin platform-wide | **Implemented (Phase 1–2)** |
| businesses | Company profile, unique `ownerUserId`, `status`, `revision`, `provisioningKey`, `provisioningPayloadHash`, `visibility.showCompanyProfile`, `documentDefaults`, `branding` asset IDs | `_id` is tenant identity | **Implemented (Phase 2)** |
| customers | Reusable customer master (`strict: 'throw'`, optimistic `revision`, archive/restore only) | `businessId` (immutable) | **Implemented (Phase 4)** |
| items | Unified reusable product/service/job-work catalog (`Decimal128` `defaultRate`, partial unique `normalizedCode`, archive/restore only) | `businessId` (immutable) | **Implemented (Phase 4)** |
| documents | V2 invoice/quotation/challan records | businessId | Proposed (Phase 5) |
| templates | Admin-controlled immutable template versions | Global; assigned to business; only permitted versions accessible | Proposed (Phase 6) |
| assets | Persistent compressed immutable branding images (`logo`, `signature`, `stamp`, `payment_qr`, `<= 512 KiB`, per-business dedup) | `businessId` | **Implemented (Phase 2)** |
| document_sequences | Atomic numbering counters | businessId + type + period | Proposed (Phase 5) |
| activity_logs | Minimal administrative audit events (no secrets/hashes/full bank account numbers/raw images) | `affectedBusinessId` | **Implemented (Phase 2)** |
| invoices (existing) | Preserve V1 records and their original totals | existing user ownership | **Preserved read-only; routes return `403 LEGACY_MODULE_DISABLED`** |

No membership collection, stock ledger, payments, subscription or permanent PDF records. Add only approved necessary collections.

## Proposed fields
### users (implemented Phase 1–2; retain existing `_id`, `name`, `email`, `passwordHash`, `createdAt`, `updatedAt`)
- `role?: 'super_admin' | 'business_owner'` (no schema default; legacy users without role fail closed).
- `status?: 'active' | 'suspended'` (no schema default; legacy users without status fail closed).
- `authVersion?: number` (validated integer `>= 0`; incremented on logout, password change/reset, email change, suspend, reactivate).
- `mustChangePassword?: boolean` (enforced in `authMiddleware`).
- `provisioningKey?: string` (sparse unique index `unique_user_provisioning_key`; temporary marker set **only** on a newly created suspended `business_owner` during onboarding, cleared once the linked business becomes `active` so retries safely recover orphaned owners without ever matching unrelated or active users).
- Partial unique index `unique_single_super_admin` (`role: 1`, `partialFilterExpression: { role: 'super_admin' }`).
- Unique normalized `email` index. Never expose `passwordHash` or raw credentials.

### businesses
- _id; ownerUserId (ref users, unique); status (provisioning/active/suspended); schemaVersion; createdAt, updatedAt.
- company: name, tradeName optional, business type optional, phone, WhatsApp number, email, website, address lines, city, state/stateCode, PIN, country; optional GSTIN, PAN; tax settings (mode allowed, approved registration info); optional bank/IFSC/UPI details intended for printing.
- branding: logoAssetId, signatureAssetId, optional stamp/payment QR asset version IDs. Versioned immutable refs, owned by same business.
- visibility: showCompanyProfile boolean. Private admin notes separate from response/print fields.
- documentDefaults by type: terms, notes, optional columns/approved flags, prefix and numbering configuration; no owner-supplied override of admin-owned values.
- assignedTemplates by type: immutable templateVersionId; assignment effective for future issuing only. Unassigned type cannot finalize; show setup-required.

### customers (implemented Phase 4; `strict: 'throw'`)
- `_id`, `businessId` (ObjectId, immutable), `name` (required, max 160), `normalizedName`, `contactPerson` (max 120), `normalizedContactPerson` (lowercased trimmed, max 120), `phone` (max 30), `normalizedPhone` (digits only), `whatsapp` (max 30), `email` (lowercased, max 160), `gstin` (uppercased 15 chars), `pan` (uppercased 10 chars), structured `billingAddress` & `shippingAddress` (`line1`, `line2`, `city`, `state`, `stateCode`, `pinCode`), `notes` (max 1000), `active` (default `true`), `revision` (min `0`), `createdAt`, `updatedAt`.
- Indexes: `customer_tenant_active_name` (`{ businessId: 1, active: 1, normalizedName: 1, _id: 1 }`), `customer_tenant_name`, `customer_tenant_contact_person`, `customer_tenant_phone`, `customer_tenant_gstin`, `customer_tenant_email`.
- No uniqueness constraint (duplicate detection is advisory, tenant-scoped, includes archived matches, excludes self on edit). Archive/restore only; no permanent deletion.

### items (implemented Phase 4; `strict: 'throw'`)
- `_id`, `businessId` (ObjectId, immutable), `type` (`'product' | 'service' | 'job_work'`, required), `name` (required, max 160), `normalizedName`, `code` (display preserved, max 60), `normalizedCode` (stored ONLY when non-empty, lowercased), `description` (max 1000), `unit` (max 30), `defaultRate` (`Decimal128 | null`, up to 4 decimals, max `999999999.9999`), `hsnSacCode` (digits-only string preserving leading zeroes, max 16), `active` (default `true`), `revision` (min `0`), `createdAt`, `updatedAt`.
- Indexes: `item_tenant_active_type_name` (`{ businessId: 1, active: 1, type: 1, normalizedName: 1, _id: 1 }`), `item_tenant_active_name` (`{ businessId: 1, active: 1, normalizedName: 1, _id: 1 }`), partial unique `unique_business_item_code` (`{ businessId: 1, normalizedCode: 1 }`, `partialFilterExpression: { normalizedCode: { $type: 'string', $gt: '' } }`).
- GST tax rates, tax treatments, stock quantities, and document snapshots are NOT implemented in Phase 4 (deferred to Phase 5+).

### documents (implemented Phase 5; `strict: 'throw'`)
- `_id`, `businessId` (ObjectId, immutable), `createdByUserId` (ObjectId, immutable), `schemaVersion` (`1`), `calculationVersion` (`'INR_LINE_V1'`), `type` (`'invoice' | 'quotation' | 'challan'`; only `'invoice'` enabled), `status` (`'draft' | 'issuance_pending' | 'issued'`), `revision` (min `0`).
- Numbering & dates: `documentNumber` (max 16 chars, omitted on drafts), `documentDate` (`YYYY-MM-DD`, India TZ at acceptance), `financialYear` (`YY-YY`), `issuedAt`.
- Snapshots: `customerId` (optional ref), `customerSnapshot`, `issuerSnapshot` (frozen at issuance), `brandingAssetIds` (frozen at issuance), `templateVersionId` (frozen at issuance).
- Financial data: `taxContext` (`taxMode`, `supplierStateCode`, `placeOfSupplyCode`, `supplyKind`), `lines[]` (max 200, stable `lineId`, exact string inputs + integer paise outputs), `totals` (integer paise: `grossAmountPaise`, `discountAmountPaise`, `taxableAmountPaise`, `nonTaxableAmountPaise`, `cgstPaise`, `sgstPaise`, `utgstPaise`, `igstPaise`, `totalTaxPaise`, `roundingAdjustmentPaise: 0`, `grandTotalPaise`, `hasMixedPriceBasis`).
- Lifecycle & idempotency: `typeDetails`, `terms`, `notes`, `issuanceState` (`intentId`, `acceptedRevision`, `acceptedDate`, `financialYear`, `sequenceKey`, `reservedNumber`, `idempotencyKey`, `requestFingerprint`, `acceptedAt`, `stage`), `createIdempotencyKey`, `createRequestFingerprint`, `issueIdempotencyKey`, `issueRequestFingerprint`, `createdAt`, `updatedAt`.
- **No PDF bytes, HTML, base64 PDFs, or `fileLink` fields.**
- Indexes: `doc_tenant_type_status_created`, `doc_tenant_fy_type_issued`, partial unique `unique_business_type_doc_number`, partial unique `unique_business_create_idempotency`, partial unique `unique_business_issue_idempotency`, partial `doc_tenant_pending_recovery`.

### document_sequences (implemented Phase 5; `strict: 'throw'`)
- `_id`, `businessId` (ObjectId, immutable), `documentType` (`'invoice' | 'quotation' | 'challan'`, immutable), `financialYear` (`YY-YY`, immutable), `series` (`'default'`, immutable), `prefix` (`1..4` uppercase alphanumeric), `startingNumber` (`1..99999`), `lastAllocated` (`0..99999`), `sequenceVersion` (monotonic fencing counter), `configLocked` (boolean, permanently `true` after first reservation), `pendingReservation` (`{ documentId, intentId, number, sequenceNumber, financialYear, reservedAt } | null`), `createdAt`, `updatedAt`.
- Indexes: unique `unique_business_type_fy_series` (`{ businessId: 1, documentType: 1, financialYear: 1, series: 1 }`), unique `unique_business_fy_prefix` (`{ businessId: 1, financialYear: 1, prefix: 1 }`).

### templates (proposed Phase 6 — NOT implemented)
- `_id = templateVersionId`; templateKey, versionNumber, name, supportedDocumentTypes, rendererKey, validated config (layout/color/field flags), state draft|published|retired, createdBy, timestamps.
- Unique templateKey + versionNumber. Published version cannot mutate; retirement only blocks new assignments. Old versions retained while any historical document references them. No arbitrary user-provided HTML/JS execution. Enforce required fields for each approved document type.

### assets (implemented Phase 2)
- `_id`, `businessId`, `kind` (`logo | signature | stamp | payment_qr`), `mimeType`, `byteLength`, `contentHash`, compressed binary (`sharp`), `createdAt`. Immutable versions with per-business deduplication. No generated PDFs.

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

---

## Phase 6 As-Built — Templates Collection & Business Assignment

### `templates` collection (`server/src/models/Template.ts`)
- **Identity (immutable):** `templateKey` (`3..64` lowercase slug), `versionNumber` (positive integer), `documentType` (`invoice | quotation | challan`), `sourceKind` (`declarative | code_renderer`), `createdBy`.
- **Renderer binding:** `rendererKey`, `rendererVersion`, `schemaVersion` (`1`), `config` (validated `DeclarativeTemplateConfig`), `configHash` (SHA-256 hex digest).
- **Lifecycle:** `status` (`draft | published | retired`), `revision` (optimistic CAS counter, starts at `0`), `publishedBy`, `publishedAt`, `retiredBy`, `retiredAt`, `createdAt`, `updatedAt`.
- **Indexes:**
  - Unique compound `{ templateKey: 1, versionNumber: 1 }`
  - `{ documentType: 1, status: 1, templateKey: 1, versionNumber: -1 }`
- **Persistence rule:** Zero generated PDF bytes or file links are ever stored in `templates` or elsewhere.

### `businesses` additive field (`server/src/models/Business.ts`)
- `assignedTemplates`: `{ invoice: ObjectId | null, quotation: ObjectId | null, challan: ObjectId | null }` (exact published template version references; retired assignments continue resolving until replaced).

### `activity_logs` additive schema & actions (`server/src/models/ActivityLog.ts`)
- Added `scope: 'business' | 'platform'` (default `'business'` for backward compatibility with existing Phase 2–5 records) and index `{ scope: 1, createdAt: -1, _id: -1 }`.
- `affectedBusinessId` is now `ObjectId | null` (`default: null`): schema validation **requires** a valid `Business` ID for `scope: 'business'` events and **requires `null`** for `scope: 'platform'` events (`template_created`, `template_published`, `template_retired`).
- Added `template_created`, `template_published`, `template_retired` (platform-scoped) and `template_assigned`, `template_assignment_cleared` (business-scoped).

## Phase 8 additive fields (Implemented)
- `documents.lines[]` (additive, nullable, backward-compatible — zero destructive migration):
  - `declaredUnitValue`: `string | null` (default `null`; challan only — `null` distinct from explicit `'0'`).
  - `declaredLineValuePaise`: `number | null` (default `null`; server-computed integer paise via `CHALLAN_VAL_V1`).
- `documents.typeDetails` (existing `Mixed` field, structured per immutable `type`):
  - **Quotation:** `validityDate`, `referenceNumber`, `deliveryLeadTime`.
  - **Challan:** `movementPurpose` (`job_work | goods_transfer | return | other | ''`), `movementPurposeCustom`, `dispatchDate`, `referenceNumber`, `transporterName`, `vehicleNumber`, `transportReference`, plus server-computed `valuationStatus` (`none | partial | complete`), `valuedLineCount`, `unvaluedLineCount`, `totalDeclaredValuePaise`.
- `document_sequences`: Independent per `(businessId, documentType, financialYear, series)` with defaults `INV`, `QT`, `DC`. Zero rows created during drafts, previews, or blocked issuance.

## Phase 9 additive indexes (Implemented)
- `documents`: Added `doc_tenant_history_updated` (`{ businessId: 1, updatedAt: -1, _id: -1 }`), `doc_tenant_history_created` (`{ businessId: 1, createdAt: -1, _id: -1 }`), and partial `doc_tenant_history_doc_date` (`{ businessId: 1, documentDate: -1, _id: -1 }`, where `documentDate` is a non-empty string). Zero field renames, zero duplicate history collection, zero destructive migration.
