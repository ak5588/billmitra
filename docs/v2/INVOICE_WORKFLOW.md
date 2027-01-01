# BillMitra V2 — Invoice Draft & Controlled Issuance Workflow (Phase 7)

**Status:** Draft lifecycle & on-demand preview implemented. **`realIssuanceEnabled: false`** remains hardcoded server-side.

---

## 1. Routes & API Endpoints (`/api/v2/documents/*`)
All endpoints require `business_owner` + active session cookie + verified `businessContext` + Origin/CSRF headers on mutations. Super Admin receives `403`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v2/documents/config` | Minimal editor config (tax modes/rates, invoice defaults, India states, capabilities). Never exposes hidden profile fields. |
| `GET` | `/api/v2/documents` | Bounded owner-only draft list (`page`, `limit <= 50`, `q`, `status=all\|draft\|issuance_pending`). Excludes `issued`. |
| `POST` | `/api/v2/documents/calculate` | Server-authoritative `INR_LINE_V1` calculation preview |
| `POST` | `/api/v2/documents` | Explicit draft creation (supports `Idempotency-Key`) |
| `GET` | `/api/v2/documents/:id` | Load single tenant-scoped document |
| `PATCH` | `/api/v2/documents/:id` | Update editable draft w/ `expectedRevision` CAS |
| `DELETE` | `/api/v2/documents/:id?expectedRevision=N` | Safe delete (only `status: 'draft'` and `issuanceState: null`) |
| `POST` | `/api/v2/documents/:id/duplicate` | Clone eligible `draft` into brand-new independent draft w/ `Idempotency-Key`; copies snapshots verbatim without re-fetching masters |
| `GET` | `/api/v2/documents/:id/preview?expectedRevision=N` | Rate-limited on-demand PDF preview using assigned invoice template (`expectedRevision` mandatory; blocks `issuance_pending`/`issued`; marks every page **`DRAFT — NOT ISSUED`**; zero persistence) |
| `POST` | `/api/v2/documents/:id/issue` | Remains **blocked** (`503 REAL_ISSUANCE_DISABLED`) until Phase 7 acceptance + qualified GST statutory review + explicit owner activation |

## 2. Draft Saving & Duplicate Reliability
- Opening `/invoices/new` never creates a DB record.
- First save generates a stable `createIdempotencyKey` held in memory until confirmed persisted — preventing duplicate creation across timeouts or lost responses.
- Synchronous `submittingRef` prevents duplicate clicks or held `F2`.
- Duplicating a draft copies recipient & line snapshots verbatim (`catalogItemId: null`, `customerId: null`) so later master edits/archivals never alter the duplicated values. Official number, revision, issuance state, and audit metadata are stripped.

## 3. Save & Preview Flow
1. User clicks **Save & Preview**.
2. Client saves draft and confirms persisted `id` & `revision`.
3. Client navigates to `/invoices/:id/preview?rev=${revision}`.
4. Server checks exact `expectedRevision` (`409 REVISION_CONFLICT` if stale), resolves the business's assigned published/retired invoice template (`409 TEMPLATE_NOT_ASSIGNED` if missing), resolves current issuer snapshot + tenant-scoped branding assets, and renders an on-demand PDF with `DRAFT — NOT ISSUED` inside `header()` on **every page**.
5. Rendering failures preserve the saved draft intact and offer retry.
