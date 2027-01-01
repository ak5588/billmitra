# API contracts (Phase 1–2 implemented; Phase 4+ proposed)

**As-built status (28 December 2026):**
- **Implemented & tested:** `/api/v2/auth/{login,me,logout,password}` (`signup` returns `403 SIGNUP_DISABLED`), `/api/v2/admin/businesses` (list/create/get/`profile`/`owner`/`status`/`visibility`/`reset-password`/`assets`/`sequences` + `PUT /sequences/:type`), `/api/v2/admin/activity`, `/api/v2/business/{context,profile}`, `/api/v2/assets/:id`, `/api/v2/customers`, `/api/v2/items`, `/api/v2/documents` (`POST /calculate`, `POST /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, `POST /:id/issue` — real HTTP issuance returns `503 REAL_ISSUANCE_DISABLED` until Phase 6 template assignment & explicit issuance authorization; `quotation`/`challan` return `403 DOCUMENT_TYPE_NOT_ENABLED`), plus `GET /` and `GET /health`.
- **Disabled legacy routes:** `POST /auth/signup` (`403 SIGNUP_DISABLED`); `/invoice/*` (`403 LEGACY_MODULE_DISABLED` after full auth/role/business checks).
- **Still proposed (NOT implemented):** `/api/v2/admin/dashboard`, `/api/v2/admin/templates*`, `/api/v2/dashboard`, `GET /documents` history list, `GET /documents/:id/{render,pdf}`, `POST /documents/:id/{cancel,duplicate,convert,email}`.
- **Implemented CSRF/CORS/Session contract:** HttpOnly cookie (`__Host-billmitra_session` in prod, `billmitra_session` in dev, `SameSite=Lax`, 8h TTL, `HS256`), exact allowed `Origin` + `X-BillMitra-CSRF: 1` header on all state-changing requests, JSON `Content-Type` validation, `Idempotency-Key` allowed in CORS.
- **Note on non-provisioning audit writes:** Admin mutation responses include `auditRecorded: boolean`; `business_created` is retry-recoverable via `Idempotency-Key` (`idempotencyKey: 'business_created:<businessId>'`).

Proposed versioned prefix /api/v2. Verify real routes before coding. Preserve existing GET /health; no duplicate health endpoint needed. Legacy auth/invoice endpoints are migration risks, not alternative authorization paths. Disable public /auth/signup in both UI and server at approved phase; remove query token support; all retained legacy operations must check active identity and business ownership. Never silently change a V1 response contract; use migration adapter or controlled decommission.

## Common conventions
JSON UTF-8; authenticated via approved session mechanism; Content-Type validation; bounded body sizes (special image upload route). IDs opaque ObjectId strings. Monetary totals expose minor units in named fields (e.g. grandTotalPaise) and decimal rate/quantity strings; no ambiguous amount units. ISO UTC timestamps; validated date-only document fields. Errors: { code, message, fieldErrors?, requestId? }; no stack or secrets. 400 validation, 401 unauthenticated/invalid, 403 wrong role/suspended/hidden profile, 404 unknown/foreign tenant resource, 409 revision/idempotency/unique conflict, 413 oversize, 429 limits, 503 temporarily unavailable. Distinguish network/server errors from auth and not-found.

**Pagination note (implemented vs proposed):**
- Implemented list endpoints (`/api/v2/admin/businesses`, `/api/v2/admin/activity`, `/api/v2/customers`, `/api/v2/items`) use bounded **page-based** pagination (`page`, `limit <= 100`, response `{ items, pagination: { page, limit, total, totalPages } }`).
- Future proposed document/history endpoints (`/api/v2/documents`) remain candidates for cursor-based pagination (`{ items, nextCursor }`) when designed in Phase 5+.

Lists (proposed document endpoints): { items: [], nextCursor: null|string } with bounded limit, cursor and deterministic sort; total optional where useful and efficient. Scoped filters query q/type/status/from/to; escape search and validate enums. Server rejects unknown privileged input; never trusts businessId from business owner. No implicit number overwrite. DTOs whitelist output fields.

## Endpoints — candidate contract
All paths below under /api/v2 unless explicitly marked otherwise.
| Method + path | Auth | Input / result |
|---|---|---|
| POST /auth/login | Public, limited | email,password -> safe session user/role/flags, set approved session cookie |
| GET /auth/me | authenticated | safe profile and role; permitted setup/status flags |
| POST /auth/logout | authenticated | revoke/clear session; 204 |
| PUT /auth/password | authenticated | currentPassword,newPassword -> invalidate/replace sessions safely |
| GET /admin/dashboard | admin | aggregate businesses/status/templates |
| GET /admin/businesses | admin | q/status/cursor; safe business list |
| POST /admin/businesses | admin | validated company configuration + owner email/name and secure provisioning strategy; 201 safe business/owner metadata |
| GET /admin/businesses/:id | admin | safe company+account config; no credentials |
| PATCH /admin/businesses/:id/profile | admin | allowed company/default fields, revision -> config |
| PATCH /admin/businesses/:id/status | admin | active/suspended; reason; atomic access invalidation |
| PATCH /admin/businesses/:id/visibility | admin | showCompanyProfile boolean |
| POST /admin/businesses/:id/reset-password | admin | secure reset via approved flow; no plaintext storage; audit |
| POST /admin/businesses/:id/assets | admin | validated image upload; immutable asset id |
| GET /admin/templates | admin | filter type/state/cursor; supported versions |
| POST /admin/templates | admin | rendererKey + config, name/type -> candidate version (only if approved) |
| POST /admin/templates/:id/publish | admin | publish immutable version; validations |
| POST /admin/templates/:id/retire | admin | prevent new assignments; retain past versions |
| PUT /admin/businesses/:id/templates/:type | admin | published templateVersionId; update effective future assignment |
| GET /admin/activity | admin | safe paginated admin event metadata |
| GET /business/context | owner | safe business ID, public issuer data, tax/assignment flags for editor; no private fields |
| GET /business/profile | owner (visibility true) | read-only allowed profile fields |
| GET /dashboard | owner | from/to; counts by type, issued invoice value, recent docs |
| GET /customers | owner | `q`/`status` (`active`\|`archived`\|`all`)/`page`/`limit` (max 100); escaped prefix search on name, contactPerson, phone, GSTIN, email; `{ items, pagination }` (**implemented Phase 4**) |
| POST /customers | owner | allowed customer fields + optional `confirmDuplicates` -> `201 { customer }` or `409 DUPLICATE_CONFIRMATION_REQUIRED { duplicates }` (**implemented Phase 4**) |
| GET /customers/:id | owner | scoped record or `404` (**implemented Phase 4**) |
| PATCH /customers/:id | owner | **partial update** (omitted fields & omitted address subfields preserved; explicit `""`/`null` clears optionals; `name` cannot be cleared) + mandatory `expectedRevision` + optional `confirmDuplicates` -> `200`, `404`, `409 ARCHIVED_RECORD_LOCKED` / `REVISION_CONFLICT` / `DUPLICATE_CONFIRMATION_REQUIRED` (**implemented Phase 4**) |
| PATCH /customers/:id/status | owner | `{ status: 'active'\|'archived', expectedRevision }` -> `200 { customer }`; **no `DELETE` endpoint** (**implemented Phase 4**) |
| GET /items | owner | `q`/`type` (`product`\|`service`\|`job_work`\|`all`)/`status`/`page`/`limit` (max 100); escaped prefix search on name & code; `{ items, pagination }` (**implemented Phase 4**) |
| POST /items | owner | allowed item fields (`defaultRate` decimal string or `null`, `hsnSacCode` digits-only) -> `201 { item }` or `409 DUPLICATE_ITEM_CODE` (**implemented Phase 4**) |
| GET /items/:id | owner | scoped record or `404` (**implemented Phase 4**) |
| PATCH /items/:id | owner | **partial update** (omitted fields preserved; explicit `""`/`null` clears optionals, `code` clear unsets `normalizedCode`, `defaultRate: null` clears rate; `name`/`type` cannot be cleared) + mandatory `expectedRevision` -> `200`, `404`, `409 ARCHIVED_RECORD_LOCKED` / `REVISION_CONFLICT` / `DUPLICATE_ITEM_CODE` (**implemented Phase 4**) |
| PATCH /items/:id/status | owner | `{ status: 'active'\|'archived', expectedRevision }` -> `200 { item }`; **no `DELETE` endpoint** (**implemented Phase 4**) |
| GET /documents | owner | q/type/status/date/cursor -> summaries, not full snapshots |
| GET /admin/businesses/:id/sequences | admin | list configured FY sequences (**implemented Phase 5**) |
| PUT /admin/businesses/:id/sequences/:type | admin | `{ prefix, startingNumber, financialYear?, expectedVersion? }` -> initial config locked after first reservation (**implemented Phase 5**) |
| POST /documents/calculate | owner | preview calculation `INR_LINE_V1`; no number allocation or persistence (**implemented Phase 5**) |
| POST /documents | owner | create `invoice` draft + optional `Idempotency-Key`; `quotation`/`challan` -> `403 DOCUMENT_TYPE_NOT_ENABLED` (**implemented Phase 5**) |
| GET /documents/:id | owner | scoped draft/pending/issued record, `Cache-Control: no-store` (**implemented Phase 5**) |
| PATCH /documents/:id | owner | draft-only partial update + mandatory `expectedRevision`; recalculates authoritative totals (**implemented Phase 5**) |
| DELETE /documents/:id | owner | unreserved draft only + `expectedRevision`; atomic conditional delete; `204` (**implemented Phase 5**) |
| POST /documents/:id/issue | owner | requires `Idempotency-Key` + `expectedRevision` for initial accept; returns `503 REAL_ISSUANCE_DISABLED` until Phase 6 template registry & explicit issuance authorization (**implemented & independently gated Phase 5**) |
| POST /documents/:id/cancel | owner | issued document, approved reason/lifecycle; preserve record |
| POST /documents/:id/duplicate | owner | optional approved refinement; new draft, new id/number later |
| POST /documents/:id/convert | owner | optional approved quote/challan conversion; new invoice draft, linked reference |
| GET /documents/:id/render | owner | canonical render DTO, same version/snapshot; no raw filesystem path |
| GET /documents/:id/pdf | owner | authorized binary generated on demand, no-store, safe filename |
| POST /documents/:id/email | owner | approved recipient + idempotency; in-memory PDF; provider accepted status or safe failure (when configured) |
| GET /assets/:id | authorized scoped | validated immutable asset bytes if needed; no public listing or cross-tenant access |

Template preview for admin uses synthetic sample data, not another tenant's document. No admin endpoints for owner document/customer contents initially. Browser native share and print require no extra send endpoint. If email unavailable, return capability flag and offer manual fallback; do not create an endpoint that reports success without provider consent/acceptance.

## Example draft payload (illustrative only, not approved schema)
```json
{
  "type": "invoice",
  "date": "2026-12-28",
  "taxMode": "non_gst",
  "customerId": "<owned-customer-id>",
  "lines": [
    { "catalogItemId": "<owned-item-id>", "description": "Machine maintenance", "quantity": "2", "unit": "job", "unitRate": "1250.00" }
  ],
  "notes": "Example only"
}
```
Server resolves business from session; validates references; applies reviewed defaults and approved overrides; recalculates totals, does not accept number, company identity, admin template id, or grand total from the client. Issuance returns finalized record with authoritative number, revision, snapshots, exact totals and render version. Missing template/business config is an actionable setup error, not silent fallback.

## Idempotency and concurrency
Use a stable client-generated request key for one logical create/issue/email action. Retried identical request returns same result or recorded state; different payload with same key -> 409. Draft updates use revision and compare-and-set; on conflict user can reload/reconcile. Never retry mutations blindly. If email delivery outcome is uncertain, label uncertain and avoid automatic resend. For history, detail and PDF use private/no-store policy where applicable, abort stale read requests. Rate limit login, reset, email and rendering separately.

---

## Phase 6 As-Built — Super Admin Template & Assignment Endpoints

All endpoints require `super_admin` + valid HttpOnly session cookie + Origin/CSRF header on mutations. Business Owners receive `403`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v2/admin/template-renderers` | List registered renderers & allowed synthetic fixture keys |
| `GET` | `/api/v2/admin/template-renderers/:key/versions/:version/schema` | Schema metadata & default config |
| `GET` | `/api/v2/admin/templates` | Paginated list (`page`, `limit`, `q`, `documentType`, `status`) |
| `POST` | `/api/v2/admin/templates/validate` | Validate declarative JSON config & return SHA-256 `configHash` |
| `POST` | `/api/v2/admin/templates/preview` | Rate-limited synthetic PDF preview (unsaved config; rejects `businessId`/`customerId`/`documentId`) |
| `POST` | `/api/v2/admin/templates` | Create template draft (`declarative` or `code_renderer`) |
| `GET` | `/api/v2/admin/templates/:id` | Get template version detail |
| `PATCH` | `/api/v2/admin/templates/:id` | Update draft w/ `expectedRevision` CAS (`409 TEMPLATE_IMMUTABLE` if published/retired) |
| `POST` | `/api/v2/admin/templates/:id/preview` | Rate-limited synthetic PDF preview of saved version |
| `POST` | `/api/v2/admin/templates/:id/publish` | Synthetic render preflight + lock `invoice` version `published` (`quotation`/`challan` return `403 PREVIEW_ONLY_DOCUMENT_TYPE` until Phase 8) |
| `POST` | `/api/v2/admin/templates/:id/duplicate` | Clone version into next unique `draft` `versionNumber` |
| `POST` | `/api/v2/admin/templates/:id/retire` | Retire published version (blocks new assignments; preserves existing & historical) |
| `PUT` | `/api/v2/admin/businesses/:id/templates/:type` | Assign/clear exact published `invoice` version w/ `expectedRevision` CAS (`quotation`/`challan` assignment returns `403 PREVIEW_ONLY_DOCUMENT_TYPE` until Phase 8; clearing always permitted) |

- `GET /api/v2/admin/activity` supports optional `scope=platform|business`, returns `scope`, nullable `affectedBusinessId`, and resolved `affectedBusinessName` for business events.

---

## Phase 7 As-Built — Owner Invoice Draft & Preview Endpoints (`/api/v2/documents`)

All endpoints require `business_owner` + active session cookie + verified `businessContext` + Origin/CSRF headers on mutations. Super Admin receives `403`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v2/documents/config` | Minimal editor config (tax modes/rates, invoice defaults, India states, `capabilities`). Never exposes hidden profile fields. |
| `GET` | `/api/v2/documents` | Bounded owner-only draft list (`page`, `limit <= 50`, `q`, `status=all\|draft\|issuance_pending`). Excludes `issued`. |
| `POST` | `/api/v2/documents/:id/duplicate` | Clone eligible `draft` into brand-new draft (`Idempotency-Key`, copies snapshots verbatim, recalculates server-side) |
| `GET` | `/api/v2/documents/:id/preview?expectedRevision=N` | Rate-limited on-demand PDF preview using assigned invoice template (`expectedRevision` **mandatory**; `409` on stale revision, `issuance_pending`, or `issued`; `private, no-store`, `X-BillMitra-Draft-Preview: 1`, `DRAFT — NOT ISSUED` on every page; zero persistence) |

- `POST /api/v2/documents/:id/issue` remains strictly blocked (`503 REAL_ISSUANCE_DISABLED`).

- Preview responses return `Content-Type: application/pdf`, `Cache-Control: private, no-store`, `X-BillMitra-Synthetic-Preview: 1`.
- `GET /api/v2/business/context` now includes `capabilities.realIssuanceEnabled: false`.
- Connecting `resolveAssignedTemplateVersion` in `server/src/app.ts` does **not** open issuance: `POST /api/v2/documents/:id/issue` still returns `503 REAL_ISSUANCE_DISABLED`.

## Phase 8 API additions (Implemented)
- `GET /api/v2/documents/config?type=invoice|quotation|challan` — Returns tax configuration, defaults, `capabilities.{invoiceTemplateAssigned,quotationTemplateAssigned,challanTemplateAssigned,templateAssigned,realIssuanceEnabled: false,quotationWorkflowEnabled: true,challanWorkflowEnabled: true}`, and `indiaStates`.
- `POST /api/v2/documents/calculate` — Accepts optional `type` (default `'invoice'`). Dispatches `'quotation'` to `INR_LINE_V1` (estimated totals) and `'challan'` to `CHALLAN_VAL_V1` (returns `valuationSummary`). Rejects GST/discounts on challans (`400`) and `declaredUnitValue` on invoices/quotations (`400`).
- `GET /api/v2/documents?type=invoice|quotation|challan&page=&limit=&q=&status=` — DB-level filter by `type` (defaults to `'invoice'`). Challan items return `grandTotalPaise: 0` with honest valuation metadata in `typeDetails`.
- `POST /api/v2/documents` — Enables `invoice | quotation | challan` drafts; `type` is immutable after creation and included in `createRequestFingerprint` (cross-type `Idempotency-Key` reuse returns `409 IDEMPOTENCY_CONFLICT`).
- `GET /api/v2/documents/:id?type=...`, `POST /api/v2/documents/:id/duplicate?type=...`, `DELETE /api/v2/documents/:id?expectedRevision=N&type=...`, and `GET /api/v2/documents/:id/preview?expectedRevision=N&type=...` — Optional `type` guard returns `404` on mismatch or cross-business access. Preview responses include `X-BillMitra-Document-Type` and `X-BillMitra-Draft-Preview: 1`.
- `POST /api/v2/admin/templates/:id/publish` and `PUT /api/v2/admin/businesses/:id/templates/:type` — Validated `quotation` and `challan` template publication and assignment unlocked (Phase 6 `PREVIEW_ONLY_DOCUMENT_TYPE` block removed; cross-type assignment still returns `400 TEMPLATE_TYPE_MISMATCH`).
- `POST /api/v2/documents/:id/issue` — Remains strictly blocked with `503 REAL_ISSUANCE_DISABLED` for GST invoices, non-GST invoices, quotations, and delivery challans.

## Phase 9 API additions (Implemented)
- `GET /api/v2/documents/history` — Unified owner-only history across `invoice|quotation|challan` and `draft|issuance_pending|issued`. Supports `type`, `status`, `q`, `dateField` (`updatedAt|createdAt|documentDate`), `from`, `to`, `financialYear` (`YY-YY`), `sort` (`newest|oldest`), `page` (`>= 1`), `limit` (`1..50`). Minimal summary projection; `Cache-Control: private, no-store`. Registered before `/:id`. Existing `GET /api/v2/documents` draft list unchanged.
- `GET /api/v2/documents/:id/details?type=...` — Returns sanitized `{ document, actions }` policy object (`issuanceState` operational secrets & reserved number stripped).
- `GET /api/v2/documents/:id/historical-preview?type=...` — On-demand PDF rendering strictly for `status === 'issued'` with complete snapshots; rejects draft (`409 DOCUMENT_NOT_ISSUED`), pending (`409 DOCUMENT_ISSUANCE_PENDING`), and incomplete snapshots (`409 HISTORICAL_SNAPSHOT_INCOMPLETE`). Returns `X-BillMitra-Historical-Render: 1`, `X-BillMitra-Template-Version`, `Cache-Control: private, no-store`.
- `POST /api/v2/documents/:id/duplicate?type=...` — Extended to copy eligible `issued` documents into brand-new independent drafts (source immutable; `issuance_pending` still rejected).

## Phase 10 PDF Header & Action Policy Extensions (no new endpoints)
- `GET /api/v2/documents/:id/preview?expectedRevision=<rev>&type=<type>` and `GET /api/v2/documents/:id/historical-preview?type=<type>` now emit sanitized `Content-Disposition: inline; filename="<safe>"` and `X-BillMitra-Filename: <safe>` (never exposing pending reserved numbers or traversal/CRLF characters), both exposed via CORS `exposedHeaders` alongside `X-BillMitra-Document-Type`, `X-BillMitra-Document-Revision`, and `X-BillMitra-Template-Version`. Responses remain `Cache-Control: private, no-store` and `Content-Type: application/pdf`.
- `deriveDocumentActions` on `/api/v2/documents/history` and `/api/v2/documents/:id/details` now includes `print`, `download`, and `share` booleans (`true` only for `issued` and unreserved `draft`; `false` for `issuance_pending` and drafts carrying `issuanceState`).
- No public unauthenticated PDF download links, no outbound email/WhatsApp send endpoints, and `POST /api/v2/documents/:id/issue` remains disabled (`503 REAL_ISSUANCE_DISABLED`).

## Phase 10.1 Issuance Control & Completion Extensions (no new routes)
- `GET /api/v2/documents/config` now includes read-only `capabilities.documentIssuance` (`{ gstInvoice, nonGstInvoice, quotation, challan }`) and `capabilities.sandboxMode` (all `false` in normal dev & production).
- `GET /api/v2/business/context` now includes read-only `sandboxMode: boolean` (`false` in normal dev & production).
- `POST /api/v2/documents/:id/issue?type=<invoice|quotation|challan>` accepts optional `expectedType` (`404` on mismatch) and supports invoice, quotation, and challan (`CHALLAN_VAL_V1`) inside the isolated sandbox runtime only; normal dev/production return `503 REAL_ISSUANCE_DISABLED`.
- Sandbox PDF responses include `X-BillMitra-Sandbox: 1` (exposed via CORS) and `TEST-` filename prefix.
