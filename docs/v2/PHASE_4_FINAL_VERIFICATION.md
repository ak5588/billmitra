# BillMitra V2 — Phase 4 Final Reliability Verification

**Date:** 28 December 2026  
**Scope:** Narrow reliability verification & fixes for Customer Master (`MSTR-01`) and Unified Item Catalog (`MSTR-02`).  
**Phase 5 Status:** **Not started / not authorized.**  
**Dependencies Added:** **None** (0 client, 0 server).

---

## 1. Issues Identified & Changes Made

| # | Issue Identified | Severity | Correction Made |
| --- | --- | --- | --- |
| 1 | `PATCH /api/v2/customers/:id` and `PATCH /api/v2/items/:id` performed full allowlisted replacement, clearing omitted optional fields (and omitted address subfields). | High (accidental data-loss risk) | Split create vs patch validators (`validateCustomerPatchInput`, `validateItemPatchInput`). Omitted keys and omitted nested address subfields are now **preserved**. Explicit `""` / `null` clears only the targeted optional field (`billingAddress: null` clears that address; `defaultRate: null` / `""` clears rate; `code: ""` unsets `normalizedCode`). Required fields (`name`, `type`) cannot be cleared (`400 VALIDATION_ERROR`). Empty PATCH with no updatable fields is rejected (`400`). Customer duplicate detection now evaluates the **merged effective** `{ name, phone, gstin, email }` record excluding self. Atomic `revision` CAS and archived locks preserved. |
| 2 | `errorHandler.ts` spread `...err.details` **after** `code`, `message`, and `fieldErrors`, allowing structured details to theoretically overwrite reserved error-response keys. | Medium (defense-in-depth) | Added `sanitizeErrorDetails()` filtering out `code`, `message`, `fieldErrors`, `status`, `stack`, and `requestId`, and ordered spread **before** reserved keys. Existing `duplicates` top-level contract on `409 DUPLICATE_CONFIRMATION_REQUIRED` is preserved. |
| 3 | Customer prefix search omitted `contactPerson`. | Low–Medium | Added additive `normalizedContactPerson` field + compound index `customer_tenant_contact_person` (`{ businessId: 1, normalizedContactPerson: 1 }`) on `Customer`, updated `listCustomers` escaped prefix query, and updated UI search placeholder. |
| 4 | Rapid double-tap on `F2` within the same React tick could bypass `isSaving` before state flushed. | Low | Added synchronous `submittingRef` guard inside `CustomerForm.tsx` and `ItemForm.tsx`. |
| 5 | `API_DESIGN_V2.md` did not clearly separate implemented page-based master pagination from future proposed cursor-based document pagination, and docs still described full-replacement `PATCH`. | Low (doc drift) | Updated `MASTER_DATA_DESIGN.md`, `API_DESIGN_V2.md`, `DATABASE_DESIGN_V2.md`, `PHASE_4_IMPLEMENTATION_REPORT.md`, and `IMPLEMENTATION_STATE.md`. |

---

## 2. API Behavior Before & After

| Endpoint / Case | Before | After |
| --- | --- | --- |
| `PATCH /api/v2/customers/:id` with `{ notes: "Hi", expectedRevision: 0 }` | Cleared `phone`, `whatsapp`, `email`, `gstin`, `pan`, `contactPerson`, `billingAddress`, `shippingAddress` to `""`. | Updates **only** `notes` and increments `revision`; all omitted fields & addresses are preserved. |
| `PATCH /api/v2/customers/:id` with `{ billingAddress: { city: "Pune" }, expectedRevision: 1 }` | Cleared `line1`, `line2`, `state`, `stateCode`, `pinCode`. | Updates **only** `billingAddress.city` via dot-notation `$set`; other subfields preserved. |
| `PATCH /api/v2/customers/:id` with `{ email: "", shippingAddress: null, expectedRevision: 2 }` | Cleared all omitted fields too. | Clears **only** `email` and `shippingAddress`; other fields preserved. |
| `PATCH /api/v2/customers/:id` with `{ name: "Existing Co", expectedRevision: 3 }` | Checked duplicates against blanked omitted fields. | Evaluates duplicate detection against **merged effective** `{ name, phone, gstin, email }`, excluding self. |
| `PATCH /api/v2/items/:id` with `{ name: "New Name", expectedRevision: 0 }` | Cleared `code`, `description`, `unit`, `defaultRate`, `hsnSacCode`. | Updates **only** `name` (+ `normalizedName`) and increments `revision`; all omitted fields preserved. |
| `PATCH /api/v2/items/:id` with `{ defaultRate: null, expectedRevision: 1 }` | Cleared other omitted fields. | Clears **only** `defaultRate` to `null` (distinct from `'0'`). |
| `PATCH` with `{ expectedRevision: n }` (no updatable fields) | Accepted and overwrote optional fields. | Rejected with `400 VALIDATION_ERROR`. |
| `PATCH` with `{ name: "" }` or `{ type: "" }` | Rejected (`400`). | Rejected (`400 VALIDATION_ERROR`). |
| `GET /api/v2/customers?q=<prefix>` | Searched `normalizedName`, `email`, `gstin`, `normalizedPhone`. | Also searches `normalizedContactPerson` (escaped prefix, indexed). |
| `HttpError` with `details` containing reserved keys | Could overwrite `code`, `message`, `fieldErrors`. | Reserved keys (`code`, `message`, `fieldErrors`, `status`, `stack`, `requestId`) are stripped and always protected. |

Full frontend forms continue to work unchanged because sending complete payloads updates every provided field.

---

## 3. Unsaved-Changes & Keyboard Audit

### Unsaved-changes protection (honest coverage matrix)
| Trigger | Status | Notes |
| --- | --- | --- |
| Cancel button | **Protected** | Opens `ConfirmDialog` ("Discard unsaved changes?") when dirty. |
| `Escape` key | **Protected** | Opens discard confirmation dialog when dirty; cancelling preserves inputs. |
| Browser refresh / tab close | **Protected** | Native `beforeunload` warning registered while dirty. |
| Sidebar navigation links | **NOT protected** | Client uses React Router declarative `<BrowserRouter>` (`client/src/App.tsx`); `useBlocker` requires migrating to a data router (`createBrowserRouter`), which was intentionally deferred to avoid an unapproved broad router migration. |
| Mobile drawer / bottom navigation links | **NOT protected** | Same `<BrowserRouter>` limitation. |
| Browser Back / Forward (`popstate`) | **NOT protected** | Same `<BrowserRouter>` limitation. |

### Keyboard behavior audit (`useMasterFormShortcuts.ts`, `CustomerForm.tsx`, `ItemForm.tsx`, `ConfirmDialog.tsx`)
- `F2` saves only the active mounted master form; listener is removed on unmount.
- Holding `F2` ignores `event.repeat`; rapid double-tap is blocked synchronously by `submittingRef` + `isSaving`.
- Ignores `event.isComposing` (IME) and modified shortcuts (`Ctrl`/`Meta`/`Alt`).
- Defers to any open modal dialog (`[role="dialog"][aria-modal="true"]`); `ConfirmDialog` owns `Escape` and focus-trapped `Tab`/`Shift+Tab` and restores focus to its trigger.
- Focus moves to the first input on create and first invalid field on validation error.
- **Known browser quirk:** Pressing `Escape` while a native `<datalist>` or `<select>` popup is focused may also bubble to the form shortcut depending on browser behavior.

---

## 4. Added & Verified Regression Tests (`server/src/tests/phase4.test.ts`)
All assertions run against an isolated local `*test*` MongoDB database (dropped on teardown):
- Partial customer `PATCH` preserves omitted `name`, `contactPerson`, `phone`, `email`, `gstin`, `pan`, `billingAddress`, `shippingAddress`, `notes`.
- Nested `billingAddress` partial `PATCH` preserves omitted `line1`, `state`, `pinCode` and untouched `shippingAddress`.
- Explicit clearing (`email: ""`, `shippingAddress: null`) clears only intended fields.
- Required customer `name: ""` and empty `PATCH` rejected (`400`).
- Customer `contactPerson` case-insensitive prefix search (`?q=ramesh`) returns exact match.
- Duplicate detection on partial customer `PATCH` catches BOTH patched `name` AND preserved existing `phone` (`matchedFields`).
- Partial item `PATCH` preserves omitted `code`, `description`, `unit`, `defaultRate` (`'245.7525'`), `hsnSacCode` (`'07412'`).
- Explicit `defaultRate: null` clears only `defaultRate`.
- Required item `name: "   "`, `type: ""`, and empty `PATCH` rejected (`400`).
- Concurrent item `PATCH` assigning `CONC-99` / `conc-99` on two items produces exactly one `200` and one `409 DUPLICATE_ITEM_CODE`.
- Direct unit check confirms `errorHandler` strips/protects reserved keys (`code`, `message`, `fieldErrors`, `status`, `stack`, `requestId`) while preserving `duplicates`.
- Previously verified tests still passing: partial unique index verification, duplicate warning/confirm/archived match, self-exclusion, stale revision CAS, concurrent customer edits, archive/restore, archived edit lock, `Decimal128` round-trip & invalid rate rejections, HSN leading zero, cross-tenant `404`, Super Admin `403`, hidden profile still allows masters, no `DELETE` routes (`404`), CSRF enforcement, injected-field rejections, unsafe query operator & invalid pagination rejections, suspended business block.

---

## 5. Exact Verification Results
- `npm run typecheck` (client + server, `strict: true`): **PASS**
- `npm run build` (client Vite + server `tsc`): **PASS**
  - `dist/index.html`: `1.24 kB` (`0.70 kB` gz)
  - `dist/assets/index-*.css`: `64.43 kB` (`18.67 kB` gz)
  - Main JS `dist/assets/index-*.js`: `280.65 kB` (`87.59 kB` gz)
- `npm --prefix server test` (`node:test` + `supertest`): **PASS — `20/20` tests across `4/4` suites** (`11.06s`):
  - Phase 1 Auth, Security & Tenant Foundation: `8/8`
  - Phase 2 Final Reliability & Failure-Recovery: `5/5`
  - Phase 2 Admin Portal, Provisioning, Assets & Tenant Isolation: `2/2`
  - Phase 4 Customer Master & Unified Item Catalog: `5/5`
- **Local dev DB (`billmitra`) read-only check observation:**
  - `customers: 0`, `items: 0`, `businesses: 2`, `assets: 3`, `activity_logs: 13`, `users: 3` (`1` active `super_admin`, `1` active `business_owner`, `1` suspended `business_owner`), `invoices: 0`.
  - **Important note:** Compared to the earlier snapshot (`users: 5`, `invoices: 4`), the **2 unprovisioned legacy users** and **4 legacy trial invoices** are no longer present in local `billmitra`. Code audit verified that **no Phase 4 production or test code deletes legacy users or invoices** (`Select-String` across `server/src/` shows only guarded `*test*` DB teardown/cleanup, `businessService.ts` orphan-owner rollback, and disabled `invoiceService.ts`). Those legacy trial records were removed outside our commands between `23:19` and `23:30 IST`.

---

## 6. Remaining Limitations
1. Search uses escaped prefix matching (`^...`), not arbitrary substring or full-text search.
2. In-app link navigation and browser Back/Forward are not blocked on dirty master forms under `<BrowserRouter>` (would require approved migration to `createBrowserRouter`).
3. Native `<datalist>`/`<select>` `Escape` popup interaction depends on browser event bubbling.
4. Automated API/DB tests do not substitute for interactive browser QA.

---

## 7. Owner Manual Browser QA Checklist (Focused Phase 4 Reliability)
*(Automated tests passed; **interactive browser QA has NOT been run by the agent**.)*
1. On Customers list, search by the **start of a contact person's name** (e.g. `ram`) and confirm matching customer appears.
2. Edit a customer, change only Notes, save, reload, and verify all phone, email, GSTIN, PAN, billing, and shipping address fields remain intact.
3. On Customer Create/Edit form, press `F2` rapidly twice and verify only **one** record is created / **one** request is sent.
4. Hold `F2` briefly and verify no duplicate submission occurs.
5. Make an edit on Customer or Item form, press `Escape`, verify the discard confirmation opens; press `Escape` again (or click **Keep Editing**) and verify inputs stay intact.
6. With a duplicate-warning dialog open, confirm `Escape` closes **only** the dialog and keeps form edits intact.
7. While a Customer or Item form has unsaved edits, refresh the browser tab and confirm the native leave-page warning triggers.
8. Confirm in Item Create/Edit that leaving Default Rate blank saves `—`, entering `0` saves `₹0`, entering `245.7525` saves `₹245.7525`, and editing only Name preserves Rate, Code, Unit, Description, and HSN/SAC.
9. Confirm in dark and light themes at `360px` and `1280px` that Customers and Items lists, search placeholder, forms, and dialogs remain clean and accessible.

**Next Gate:** Confirm manual browser QA results and explicitly authorize Phase 5 (if ready) — Phase 5 has **not** started.
