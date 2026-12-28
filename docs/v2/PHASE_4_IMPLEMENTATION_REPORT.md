# BillMitra V2 — Phase 4 Implementation Report

**Phase:** 4 — Customer Master and Unified Product, Service & Job-work Catalog (`MSTR-01`, `MSTR-02`)  
**Date:** 28 December 2026  
**Status:** Implemented and build/integration verified; awaiting owner manual browser acceptance.  
**Dependencies added:** **None** (0 new client or server packages).

## 1. Summary of Changes
- **Server (new files):**
  - `server/src/types/master.ts`
  - `server/src/utils/decimal.ts`
  - `server/src/models/Customer.ts` (`customers` collection, `strict: 'throw'`, immutable `businessId`, compound indexes)
  - `server/src/models/Item.ts` (`items` collection, `strict: 'throw'`, `Decimal128` `defaultRate`, partial unique `unique_business_item_code` index)
  - `server/src/validators/masterValidator.ts`
  - `server/src/services/customerService.ts`
  - `server/src/services/itemService.ts`
  - `server/src/controllers/customerController.ts`
  - `server/src/controllers/itemController.ts`
  - `server/src/routes/v2/customers.ts` (no `DELETE`)
  - `server/src/routes/v2/items.ts` (no `DELETE`)
  - `server/src/tests/phase4.test.ts`
- **Server (minimal edits):**
  - `server/src/utils/httpError.ts` (optional `details` payload for structured duplicate warnings)
  - `server/src/middlewares/errorHandler.ts` (spreads `err.details` in JSON error body)
  - `server/src/app.ts` (mounts `/api/v2/customers` and `/api/v2/items`)
- **Client (new files):**
  - `client/src/constants/master.ts`
  - `client/src/hooks/useMasterFormShortcuts.ts`
  - `client/src/features/customers/{types/index.ts,services/customerService.ts,components/CustomerForm.tsx,pages/CustomerListPage.tsx,pages/CustomerCreatePage.tsx,pages/CustomerDetailPage.tsx,pages/CustomerEditPage.tsx}`
  - `client/src/features/items/{types/index.ts,services/itemService.ts,components/ItemForm.tsx,pages/ItemListPage.tsx,pages/ItemCreatePage.tsx,pages/ItemDetailPage.tsx,pages/ItemEditPage.tsx}`
- **Client (minimal edits):**
  - `client/src/services/api.ts` (adds optional `fieldErrors` and `data` to `ApiError`)
  - `client/src/components/ui/Icons.tsx` (adds `UsersIcon`, `BoxIcon`, `SearchIcon`)
  - `client/src/app/router/RouteGuards.tsx` (`getSafeInternalRedirect` allowlists `/customers*` and `/items*`)
  - `client/src/app/router/AppRouter.tsx` (lazy routes under `business_owner` + `BusinessLayout`)
  - `client/src/layouts/BusinessLayout.tsx` (adds Customers and Items & Services nav items; keeps Company Profile visibility-gated)
  - `client/src/features/company/components/BusinessWorkspacePage.tsx` (adds functional shortcut links without fake counts/metrics)

## 2. Issues Caught & Fixed During Verification
1. **`phase4.test.ts` helper call:** `provisionBusiness` expects `admin.id` (`string`) instead of an actor object — fixed in test setup.
2. **`validateMasterStatusInput` bug:** Reusing `assertAllowedKeys` rejected the allowed `status` field because `status` is in `FORBIDDEN_MASTER_KEYS` for create/update bodies. Fixed by checking `ALLOWED_STATUS_KEYS` (`status`, `expectedRevision`) directly while still rejecting all other fields.
3. **Final reliability verification (28 December 2026):** Converted `PATCH /api/v2/customers/:id` and `PATCH /api/v2/items/:id` from full replacement to genuine **partial updates** (with nested address merge, explicit-clear contract, and effective merged duplicate detection), added indexed `contactPerson` prefix search (`normalizedContactPerson`), sanitized `errorHandler` so structured `details` cannot overwrite reserved keys, added synchronous `submittingRef` double-submit protection to `CustomerForm` and `ItemForm`, and expanded `phase4.test.ts`. See [PHASE_4_FINAL_VERIFICATION.md](PHASE_4_FINAL_VERIFICATION.md).

## 3. Bundle Size Comparison (Client Production Build)
| Asset | Phase 3 Baseline | Phase 4 | Delta |
| --- | --- | --- | --- |
| `dist/index.html` | `1.24 kB` (`0.70 kB` gz) | `1.24 kB` (`0.70 kB` gz) | `0.00 kB` |
| `dist/assets/index-*.css` | `62.05 kB` (`18.31 kB` gz) | `64.43 kB` (`18.67 kB` gz) | `+2.38 kB` (`+0.36 kB` gz) |
| Main JS `dist/assets/index-*.js` | `277.30 kB` (`86.69 kB` gz) | `280.65 kB` (`87.59 kB` gz) | `+3.35 kB` (`+0.90 kB` gz) |
| Lazy chunks | All existing chunks | Adds lazy Customer & Item pages/forms (`0.57–16.44 kB` each) | Code-split |

## 4. Verification Results
- `npm run typecheck` (client + server, `strict: true`): **PASS**
- `npm run build` (client Vite + server `tsc`): **PASS**
- `npm --prefix server test` (all 4 suites — Phase 1: 8, Phase 2: 2, Phase 2 Reliability: 5, Phase 4: 5): **PASS (`20/20` tests, `4/4` suites, `11.06s`)**
- Read-only local dev DB check (`billmitra` at `23:30 IST`): `customers: 0`, `items: 0`, `businesses: 2`, `assets: 3`, `activity_logs: 13`, `users: 3` (`1` active `super_admin`, `1` active `business_owner`, `1` suspended `business_owner`), `invoices: 0`. (The 2 unprovisioned legacy users and 4 trial invoices seen earlier were removed outside our commands; code audit confirmed no Phase 4/test code touches `billmitra`.)
- Git security check: `server/.env` and 3 `server/uploads/*.pdf` remain untracked in Git and exist locally.

## 5. Manual Browser QA & Next Gate
Automated API/DB tests do not substitute for interactive browser verification across desktop/mobile viewports, keyboard shortcuts, and themes. Owner should complete the 30-item manual checklist before authorizing Phase 5.
