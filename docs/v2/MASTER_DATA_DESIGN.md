# BillMitra V2 — Master Data Design (Phase 4 As-Built)

**Status:** Implemented & integration-tested (awaiting owner manual browser acceptance)  
**Scope:** Customer Master (`MSTR-01`) and Unified Product, Service & Job-work Catalog (`MSTR-02`)  
**Collections Added:** `customers`, `items` (no modifications to existing collections)

## 1. Architectural Principles
- **Tenant-isolated by default:** Every query, duplicate check, update, and status change derives `businessId` solely from `req.actor.businessId` (populated by cookie-authenticated `authMiddleware` + `requireRole('business_owner')` + `requireBusinessContext`). Client-supplied `businessId`, `ownerUserId`, `userId`, `_id`, `revision`, `active`, `status` (on create/edit), and normalized fields are strictly rejected (`400 VALIDATION_ERROR`).
- **Role boundaries:** Super Admin is denied (`403 FORBIDDEN`) on all customer and item routes and APIs (`O07`). Hidden company profile (`visibility.showCompanyProfile: false`) does **not** restrict customer or item masters (`O04`).
- **Archive & restore only (`P17` partial):** Master records cannot be permanently deleted. There are **no `DELETE` endpoints**. Archived records are locked against edits (`409 ARCHIVED_RECORD_LOCKED`) until restored.
- **Optimistic concurrency:** Every update and archive/restore request requires `expectedRevision` and executes an atomic single-document `findOneAndUpdate` compare-and-set incrementing `revision`.
- **Future document compatibility:** Future invoices, quotations, and delivery challans (Phase 5+) will snapshot customer and item values independently. Catalog rates are editable defaults; modifying or archiving a master record will never alter previously issued documents.

## 2. Customer Master (`customers`)
- **Mandatory field:** `name` only (max 160 chars). Small non-GST businesses are not forced to enter tax IDs, contacts, or addresses.
- **Optional fields:** `contactPerson`, `phone`, `whatsapp`, `email` (lowercased), `gstin` (uppercased 15-char alphanumeric), `pan` (uppercased `AAAAA9999A`), structured `billingAddress` and `shippingAddress` (`line1`, `line2`, `city`, `state`, `stateCode`, `pinCode`), `notes` (max 1000 chars).
- **Normalized helper fields:** `normalizedName` (lowercased trimmed), `normalizedContactPerson` (lowercased trimmed), `normalizedPhone` (digits only).
- **Search strategy:** Escaped prefix matching (`^...`) on `normalizedName`, `normalizedContactPerson`, `email`, `gstin`, and `normalizedPhone` (when query has >= 2 digits), deterministically sorted by `{ normalizedName: 1, _id: 1 }`. Prefix matching aligns with compound indexes and avoids unbounded substring regex scans or ReDoS. **Limitation:** Searching a middle word inside a customer name or contact person will not match; full-text/substring search is deferred.
- **Advisory duplicate detection:**
  - Checks normalized `name`, `normalizedPhone` (if non-empty), `gstin` (if non-empty), and `email` (if non-empty) within the current business **only**.
  - Includes both active and archived records (returning `active` flag so UI labels archived matches clearly) and excludes the record itself on edit.
  - When matches exist and `confirmDuplicates` is not `true`, returns `409 DUPLICATE_CONFIRMATION_REQUIRED` with `duplicates: [{ id, name, phone, gstin, email, active, matchedFields }]` (capped at 10).
  - Never auto-merges customers. Duplicate checks are advisory (not a uniqueness constraint — multiple branches may legitimately share names, phone numbers, emails, or GSTINs).
  - Editing any field in the client clears any prior duplicate warning state so a fresh review/confirmation is required.
- **Form conveniences:** Dedicated URL-based pages (`/customers`, `/customers/new`, `/customers/:id`, `/customers/:id/edit`), `Same as mobile` and `Same as billing address` checkboxes (preserving displayed values when unchecked), dirty-form discard dialog + `beforeunload` warning, and `F2` save / `Escape` safe cancel shortcuts.

## 3. Unified Item Catalog (`items`)
- **Single collection:** Products (`product`), Services (`service`), and Job Work (`job_work`) share `items`. No separate collections per type.
- **Mandatory fields:** `type` (`product | service | job_work`), `name` (max 160 chars).
- **Optional fields:** `code` (max 60 chars), `description` (max 1000 chars), `unit` (max 30 chars), `defaultRate` (`Decimal128 | null`), `hsnSacCode` (digits only, max 16 chars, preserves leading zeroes).
- **Optional item code uniqueness:**
  - Display casing is preserved in `code`; `normalizedCode` stores lowercased trimmed code **only when non-empty**.
  - Partial unique compound index `unique_business_item_code` on `{ businessId: 1, normalizedCode: 1 }` with `partialFilterExpression: { normalizedCode: { $type: 'string', $gt: '' } }` enforces case-insensitive uniqueness per business **including archived records**, while allowing unlimited items without codes and allowing the same code across different businesses.
  - Clearing a code executes `$unset: { normalizedCode: 1 }` so future items can reuse that code cleanly.
  - Concurrent duplicate-code writes map MongoDB `11000` to `409 DUPLICATE_ITEM_CODE` without leaking raw database errors.
- **Units:** UI offers common suggestions (`PCS`, `NOS`, `KG`, `G`, `MTR`, `SQM`, `LTR`, `BOX`, `SET`, `HR`, `DAY`, `JOB`, `LOT`) via native `<datalist>` while allowing any trimmed custom unit up to 30 chars. No separate unit collection or statutory GST unit-code claim.
- **Exact decimal default rate (`server/src/utils/decimal.ts`):**
  - Stored as MongoDB `Decimal128` (or `null` when unset). Serialized as exact decimal string or `null` in JSON APIs (distinguishes unset `null` from `'0'`).
  - Accepts plain non-negative decimal strings with 0–4 fractional places up to `999999999.9999`.
  - Rejects negative values, scientific notation (`1e3`), non-finite values, >4 fractional digits, JSON numbers (forces string contract), and values exceeding `999999999.9999`.
  - Zero automatic rounding or truncation.
- **GST boundary (updated Phase 5):** `hsnSacCode` stores optional digits-only string preserving leading zeroes (does not auto-determine GST rate). Optional additive tax defaults (`taxClassification`, `defaultGstRate`, `priceIncludesGst`) were added in Phase 5 (`null` = not configured, never implies `0%`); non-zero rates on non-taxable classifications are rejected. Authoritative tax calculations live exclusively in the server domain engine (`server/src/domain/documents/calculation/`).

## 4. Client Keyboard Shortcuts (`useMasterFormShortcuts`)
- Scoped exclusively to active `CustomerForm` and `ItemForm` pages.
- `F2`: Save form.
- `Escape`: Safe cancel (shows discard confirmation dialog if form is dirty).
- Ignores key repeats, IME composition, modified combos (`Ctrl`/`Meta`/`Alt`), and defers whenever an `aria-modal="true"` dialog is open. Preserves native textarea behavior. Listeners are cleaned up on unmount.

## 5. Partial PATCH & Explicit-Clear Contract
- `PATCH /api/v2/customers/:id` and `PATCH /api/v2/items/:id` perform **genuine partial updates** (no accidental clearing of omitted fields).
  - Omitted fields (`undefined` / absent key) **preserve** existing stored values.
  - Explicitly provided optional fields with `""` or `null` **clear** only that field (`""` for strings, `null` for `defaultRate`, `$unset: { normalizedCode: 1 }` when clearing `code`, empty address when `billingAddress: null` or `shippingAddress: null`).
  - Nested `billingAddress` / `shippingAddress` objects merge only explicitly provided subfields using dot-notation `$set`; omitted subfields are preserved.
  - Required fields (`name` on customer, `name` and `type` on item) may be omitted on `PATCH` but **cannot** be cleared (`400 VALIDATION_ERROR`).
  - `expectedRevision` is mandatory; at least one updatable field must be supplied.
  - Customer duplicate detection evaluates the **merged effective** `{ name, phone, gstin, email }` values and excludes the current record.
  - Existing frontend forms remain compatible because sending a complete payload updates every supplied field.

## 6. Known Exclusions & Limitations
- Search is escaped prefix matching (not arbitrary substring or full-text search).
- Unsaved-changes protection covers Cancel button, `Escape` key (when dirty), and browser refresh/tab close (`beforeunload`). In-app link navigation (sidebar, mobile drawer, bottom nav) and browser Back/Forward (`popstate`) are **not** blocked because the client currently uses React Router's declarative `<BrowserRouter>` (not a data router supporting `useBlocker`).
- Pressing `Escape` while a native browser `<datalist>` or `<select>` popup is open may also bubble to the form shortcut depending on browser behavior.
- Excel import/export is deferred until core billing features ship.
- Stock counts, warehouses, purchases, suppliers, ledgers, GST tax rates, and document integration are explicitly excluded from Phase 4.
