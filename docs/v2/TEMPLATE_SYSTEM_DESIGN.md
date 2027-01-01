# BillMitra V2 — Template System Design

**Status:** Implemented (Phase 6; Phase 8 unlocked validated `quotation` & `challan` publication and assignment)
**Related:** [RENDERER_BENCHMARK.md](RENDERER_BENCHMARK.md), [TEMPLATE_JSON_SCHEMA.md](TEMPLATE_JSON_SCHEMA.md), [TEMPLATE_IMPORT_GUIDE.md](TEMPLATE_IMPORT_GUIDE.md), [CUSTOM_RENDERER_DEVELOPMENT_GUIDE.md](CUSTOM_RENDERER_DEVELOPMENT_GUIDE.md)

---

## 1. Purpose & Architecture

BillMitra V2 supports multiple businesses with distinct A4 document layouts from **one shared platform** — without duplicating financial calculation engines, storing generated PDFs, or letting tenants execute arbitrary code.

Two independent creation methods feed **one unified pipeline**:

| Method | `sourceKind` | Who Creates It | Deploy Needed? | Where Defined |
|---|---|---|---|---|
| **Declarative JSON** | `declarative` | Super Admin via UI / JSON Import | No | MongoDB `templates` collection (`schemaVersion: 1`) |
| **Custom Code Renderer** | `code_renderer` | Developer via TypeScript | Yes (review + build + deploy) | Static `REGISTERED_RENDERERS` in `server/src/domain/rendering/registry/rendererRegistry.ts` |

Both paths share:
1. Authoritative snapshot input via `RenderDocumentDTO` (presentation-only, never recalculates GST or totals).
2. Strict `validateDeclarativeTemplateConfig` validation (64 KiB cap, allowlisted keys, required sections/columns, no remote URLs, no scripts, no prototype pollution).
3. One `templates` collection with immutable published/retired versions (`unique { templateKey, versionNumber }`).
4. One PDF renderer adapter (`pdfmake@0.3.16`, local bundled Roboto `.ttf`, SSRF/LFI policies locked, concurrency/size/page ceilings).
5. One Super Admin business-assignment workflow (`Business.assignedTemplates.{invoice,quotation,challan}`).

```text
Super Admin creates / imports template draft
  -> validates JSON schema + registered renderer + docType match
  -> previews synthetic dummy-data PDF (never real client data)
  -> publishes immutable version (synthetic preflight must pass)
  -> assigns exact version to business + documentType (expectedRevision CAS)
  -> [Phase 7+] future authorized issuance captures templateVersionId
  -> historical documents always resolve captured version directly (even if retired)
```

---

## 2. Database Models (As-Built Phase 6)

### `templates` collection (`server/src/models/Template.ts`)
- `templateKey` (lowercase slug `3..64` chars, immutable)
- `versionNumber` (positive integer, unique compound index `{ templateKey, versionNumber }`, immutable)
- `name` (`1..120` chars)
- `documentType` (`invoice | quotation | challan`, immutable)
- `sourceKind` (`declarative | code_renderer`, immutable)
- `rendererKey`, `rendererVersion`, `schemaVersion`
- `config` (validated `DeclarativeTemplateConfig` object)
- `configHash` (SHA-256 hex digest of canonical JSON payload)
- `status` (`draft | published | retired`)
- `revision` (optimistic concurrency integer starting at `0`)
- Lifecycle audit metadata: `createdBy`, `publishedBy`, `publishedAt`, `retiredBy`, `retiredAt`, `createdAt`, `updatedAt`

### `businesses` additive field (`server/src/models/Business.ts`)
- `assignedTemplates`: `{ invoice: ObjectId | null, quotation: ObjectId | null, challan: ObjectId | null }`
- Mutated strictly via `PUT /api/v2/admin/businesses/:id/templates/:type` with `expectedRevision` CAS.

---

## 3. Lifecycle & Immutability Rules

- **Draft (`draft`):** Editable via `PATCH /api/v2/admin/templates/:id` with `expectedRevision`. **Cannot** be assigned to a business.
- **Published (`published`):** Validated `invoice`, `quotation`, and `challan` templates may be published and assigned as of Phase 8 (all required-section, duplicate-section, misleading-title, script, and A4 width safety checks remain enforced; `realIssuanceEnabled: false` remains closed for all document types). Created via `POST /api/v2/admin/templates/:id/publish`, which runs a **synthetic PDF preflight**. Locked **immutable** thereafter (`PATCH` returns `409 TEMPLATE_IMMUTABLE`).
- **Duplicate:** `POST /api/v2/admin/templates/:id/duplicate` clones any version into a new `draft` with the next unique `versionNumber` (using a bounded retry loop backed by the unique `{ templateKey, versionNumber }` index — never `count() + 1`).
- **Retired (`retired`):** Blocks **new** business assignments (`409 TEMPLATE_RETIRED`). Existing businesses already assigned to that version **continue resolving it** until reassigned. Historical issued documents referencing it resolve directly via `resolveCapturedTemplateVersion(templateVersionId)`.

---

## 4. Security & Privacy Boundaries

1. **Zero remote fetches & zero LFI:** `pdfmake.setUrlAccessPolicy(() => false)` and `pdfmake.setLocalAccessPolicy` restricted strictly to `server/src/assets/fonts/`.
2. **Zero arbitrary code execution:** Runtime HTTP requests cannot register renderers, upload `.js`/`.ts`, or evaluate expressions.
3. **Synthetic-only admin previews:** `/api/v2/admin/templates/preview` and `/:id/preview` explicitly reject `businessId`, `customerId`, and `documentId` (`400 REAL_DATA_FORBIDDEN_IN_PREVIEW`) and render an amber banner (`SYNTHETIC TEMPLATE PREVIEW — NOT AN ISSUED DOCUMENT`) inside pdfmake's native `header()` callback so **every page (`1..N`)** displays the preview notice using in-memory dummy fixtures.
4. **Zero permanent PDF storage:** Buffers are streamed directly with `Cache-Control: private, no-store` and never written to disk or MongoDB.
5. **Resource ceilings:** Pre-render checks enforce schema size (`64 KiB`), nesting depth (`6`), A4 printable width vs minimum column widths (`layoutSafety.ts`), and supported font scripts (`Roboto`: Latin + `₹`; Indic/RTL/CJK rejected explicitly with `400`/`422 UNSUPPORTED_FONT_SCRIPT`). Post-render checks enforce `MAX_PDF_BYTES = 5 MiB` and `MAX_PDF_PAGES = 50` (not a guaranteed pre-allocation memory cap). Bounded concurrency pool enforces `MAX_CONCURRENT_RENDERS = 3`, `MAX_QUEUE_DEPTH = 10` (`503 RENDER_OVERLOADED`) and releases slots on success and error.
6. **Independent real-issuance gate:** Connecting `resolveAssignedTemplateVersion` in `server/src/app.ts` does **not** enable production invoicing — `realIssuanceEnabled: false` remains hardcoded server-side until Phase 7 + GST statutory review + explicit activation approval.
7. **Super Admin RBAC & CSRF:** All `/api/v2/admin/template*` and `/api/v2/admin/businesses/:id/templates/:type` endpoints require `super_admin` + valid HttpOnly session cookie + Origin/CSRF header on mutations. Business Owners receive `403`.
8. **Platform vs business activity logs:** Template lifecycle events (`template_created`, `template_published`, `template_retired`) are recorded with `scope: 'platform'` and `affectedBusinessId: null` (never substituting `actorUserId` for a Business ID). Assignment events (`template_assigned`, `template_assignment_cleared`) use `scope: 'business'` with the real `affectedBusinessId`.

---

## 5. Starter Template Families

Explicit idempotent draft seeding script: `npm --prefix server run seed:templates` (never auto-assigns or consumes sequence numbers):
- `invoice-standard` (`declarative-layout@v1`, GST + non-GST conditional)
- `invoice-industrial-code` (`industrial-invoice@v1`, TypeScript `code_renderer`)
- `quotation-standard` (`declarative-layout@v1`, Phase 6 preview foundation; workflow pending Phase 8)
- `challan-standard` (`declarative-layout@v1`, Phase 6 preview foundation; workflow pending Phase 8)
