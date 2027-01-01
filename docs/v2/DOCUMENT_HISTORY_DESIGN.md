# Unified Document History Design (Phase 9)

## Architecture
Single MongoDB `documents` collection (no duplicate history collection) serving unified search, filtering, pagination, read-only details, and lifecycle-aware actions across `invoice`, `quotation`, and `challan`.

## API Contracts (Backward-Compatible)
- **`GET /api/v2/documents/history`** (registered strictly before `/:id`):
  - Query params: `type` (`all|invoice|quotation|challan`), `status` (`all|draft|issuance_pending|issued`), `q` (max 100 chars, escaped regex against `documentNumber` and immutable `customerSnapshot.name`), `dateField` (`updatedAt|createdAt|documentDate`), `from` / `to` (`YYYY-MM-DD`, real calendar & leap-year validation, rejects reversed ranges), `financialYear` (`YY-YY` consecutive years), `sort` (`newest|oldest`), `page` (`>= 1` integer), `limit` (`1..50` integer, default `20`).
  - Minimal summary projection (never returns full `lines`, branding binaries, or internal `issuanceState` secrets/reserved numbers).
  - Challans return `grandTotalPaise: null` with honest `challanMeta.{movementPurpose, valuationStatus, valuedLineCount, unvaluedLineCount, totalDeclaredValuePaise}`.
  - `Cache-Control: private, no-store`.
- **`GET /api/v2/documents/:id/details?type=...`** — Returns sanitized `{ document, actions }`. Strips internal reservation/idempotency fields from `issuanceState` for `issuance_pending` records.
- **`GET /api/v2/documents`** (existing draft-list endpoint) remains **100% preserved and backward-compatible** (excludes issued records).

## Date & Financial-Year Semantics
- `updatedAt` / `createdAt`: inclusive `YYYY-MM-DD` dates converted to exact half-open India (`Asia/Kolkata`, `+05:30`) UTC intervals `[start, nextDayStart)`. Combining `financialYear` + `from`/`to` computes their **intersection**.
- `documentDate`: strictly filters issued documents carrying an authoritative `documentDate` and `financialYear`. Never substitutes `createdAt` for unissued drafts/pending records.

## Additive Indexes (`server/src/models/Document.ts`)
- `doc_tenant_history_updated`: `{ businessId: 1, updatedAt: -1, _id: -1 }`
- `doc_tenant_history_created`: `{ businessId: 1, createdAt: -1, _id: -1 }`
- `doc_tenant_history_doc_date`: `{ businessId: 1, documentDate: -1, _id: -1 }` (partial: `documentDate` non-empty string)

## Centralized Lifecycle Action Policy (`deriveDocumentActions`)
- `draft` (no `issuanceState`): `view`, `edit`, `previewDraft`, `duplicate`, `delete`.
- `issuance_pending` (or draft with `issuanceState`): `view` only — strictly read-only.
- `issued`: `view`, `previewHistorical`, `duplicate` (immutable; no edit/delete).

## Frontend Routes (`client/src/features/document-history/`)
- `/documents/history` (URL-synced filters, debounced search, desktop table, mobile cards; added to sidebar & mobile drawer without overcrowding the 4-item mobile bottom nav).
- `/documents/history/:id` (read-only details preserving captured snapshots & type-specific quotation/challan metadata).
- `/documents/history/:id/preview` (shared lazy `PdfCanvasViewer`; calls `/historical-preview` for issued and `/preview?expectedRevision=N` for drafts; blocks pending).

## Privacy Note on URL Search Terms
Non-sensitive filter state (`type`, `status`, `dateField`, `financialYear`, `from`, `to`, `sort`, `page`, and short `q` search terms) is kept in URL query params per existing list conventions (`CustomerListPage`, `ItemListPage`, draft lists) so filters survive back/forward navigation. Complete document contents, IDs of internal reservations, and credentials are never placed in URLs.

## Deferred Beyond Phase 9
- Quotation/challan-to-invoice conversion, cancellation/correction workflows, production Print/Download/WhatsApp/Email (Phase 10), and dashboard analytics (Phase 11).
