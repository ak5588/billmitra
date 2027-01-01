# Historical Rendering Design (Phase 9)

## Purpose
On-demand, non-persisted PDF generation for genuinely **issued** documents using strictly captured historical snapshots, captured template versions (including retired versions), and captured tenant-scoped immutable branding assets.

## Endpoint
`GET /api/v2/documents/:id/historical-preview?type=invoice|quotation|challan`
- Auth: `business_owner` + valid HttpOnly cookie + active business context. Super Admin receives `403`. Cross-tenant or cross-type mismatch returns `404`.
- Rate-limited via existing `previewRateLimit`.
- Headers: `Content-Type: application/pdf`, `Cache-Control: private, no-store`, `X-BillMitra-Historical-Render: 1`, `X-BillMitra-Document-Type`, `X-BillMitra-Template-Version`.

## Fail-Closed Snapshot Integrity Rules
1. Rejects `status === 'draft'` with `409 DOCUMENT_NOT_ISSUED` (drafts must use `/preview?expectedRevision=N` with mandatory `DRAFT — NOT ISSUED` banner).
2. Rejects `status === 'issuance_pending'` with `409 DOCUMENT_ISSUANCE_PENDING`.
3. Requires complete captured snapshot (`documentNumber`, `documentDate`, `financialYear`, `issuerSnapshot.companyName`, `templateVersionId`, `calculationVersion`, `totals`); returns `409 HISTORICAL_SNAPSHOT_INCOMPLETE` if missing — never fabricates or substitutes current company/master values.
4. Resolves `doc.templateVersionId` directly via `resolveCapturedTemplateVersion` (supports `retired` versions; verifies `template.documentType === doc.type`; never falls back to current `Business.assignedTemplates`).
5. Resolves `doc.brandingAssetIds` strictly via tenant-scoped `resolveSnapshotBrandingImages` (unwraps BSON `Binary`, transcodes WebP in memory via `sharp`, never reads current `Business.branding`).
6. Renders exact stored authoritative totals through `buildRenderDocumentDtoFromSnapshot` + `renderDocumentPdf` (`pdfmake@0.3.16`). **Zero recalculation, zero disk/DB PDF persistence, zero sequence mutations.**

## Issued-Document Duplication into New Draft
`POST /api/v2/documents/:id/duplicate?type=...` now permits eligible `issued` documents (while still rejecting `issuance_pending`). Copies recipient snapshot, line snapshots (with fresh SHA-256 derived `dup-...` `lineId`s), exact input rates/discounts/tax classifications or challan `declaredUnitValue`, `terms`, `notes`, and clean `typeDetails` into a **brand-new independent `draft`** validated against current business tax configuration. Never copies `_id`, `documentNumber`, `documentDate`, `financialYear`, `issuedAt`, `revision`, `issuerSnapshot`, `brandingAssetIds`, `templateVersionId`, `issuanceState`, or issuance idempotency keys. Source issued document remains immutable.

## Note on Document-Type Snapshot Coverage
- Invoices have full end-to-end issued snapshot rendering verified via isolated test issuer (`phase9.test.ts` + visual QA).
- Quotations and challans remain blocked from real issuance (`realIssuanceEnabled: false`) and share the exact same captured-snapshot pipeline; dedicated production issuance workflows and statutory sign-off remain deferred.
