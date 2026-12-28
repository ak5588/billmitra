# Living implementation state

**Updated:** 28 December 2026
**Current:** **Phase 2 implemented & automated-verified** (see [PHASE_2_IMPLEMENTATION_REPORT.md](PHASE_2_IMPLEMENTATION_REPORT.md)). Phase 1 manual verification and local Super Admin bootstrap confirmed by owner. **Waiting for owner manual browser QA of Phase 2 and Phase 3 authorization.**

| Phase | Status | Evidence / next gate |
|---|---|---|
| 0 | Completed | [PHASE_0_REPOSITORY_AUDIT.md](PHASE_0_REPOSITORY_AUDIT.md) delivered & approved |
| 1 | Verified (local) | Automated tests (8/8), builds, typecheck, local `bootstrap:admin`, and owner manual browser verification complete. Production HTTPS verification deferred to Phase 12. |
| 2 | Implemented (automated tests passed; owner manual browser QA pending) | `npm run typecheck`, `npm run build`, `npm --prefix server test` (10/10 tests across Phase 1 + Phase 2 suites) passed. Dev DB & local files preserved. Owner manual UI checklist pending. |
| 3 | Not started | Awaiting Phase 2 review & explicit Phase 3 authorization (`P11` routing/shell/bundled CSS) |
| 4 | Not started | Tenant checks and reusable UI |
| 5 | Not started | Tax/lifecycle/schema/numbering approval (`O02`, `O03`) |
| 6 | Not started | Renderer/template/version design approval (`O06`) |
| 7 | Not started | Document engine and templates verified |
| 8 | Not started | Type-specific rules approved |
| 9 | Not started | Legacy migration approval and backup verification |
| 10 | Not started | Rendering and sharing capabilities verified (`O05`) |
| 11 | Not started | Document data/status ready |
| 12 | Not started | All pilot release gates (`O08`, `O09`) |

## Phase 2 implemented evidence (28 December 2026)
- **MongoDB topology verified:** Standalone (`setName: null`) — implemented recoverable idempotent provisioning workflow without assuming transactions.
- **New collections (empty in dev DB):** `businesses`, `assets`, `activity_logs` with unique ownership/idempotency/dedup indexes.
- **New server dependency:** `sharp ^0.35.6` (validated raster PNG/JPEG/WebP, metadata stripping, `<= 2 MiB` input, `<= 512 KiB` stored, `<= 1600 px`, `<= 16 MP`).
- **Automated checks:**
  - `npm run typecheck` (client + server, `strict: true`): **PASS**
  - `npm run build` (client Vite 270 kB + server `tsc`): **PASS**
  - `npm --prefix server test` (`node:test` + `supertest`, isolated test DBs): **PASS** (`10/10` tests, `2/2` suites)
- **Data preservation (read-only audit):** `users` unchanged (`2` unprovisioned + `1` active `super_admin`); `invoices` unchanged (`4` docs, `totalAmount: 1050`, `totalTax: 50`, identical IDs); `server/.env` & 3 local PDFs preserved and untracked.
- **Not run:** Interactive browser QA of Phase 2 admin/owner UI (requires owner credentials; no demo businesses seeded in dev DB).

## Decisions
- Confirmed Phase 1 (`C01`–`C13`, `O01`, `P03`, `P04`, 15–72B password policy) and Phase 2 (`P01`, `O04`, `O07`, `P14`, `P15`, `P16`) in [DECISION_REGISTER.md](DECISION_REGISTER.md).
- `P02`, `P05`–`P13`, `P17`, `O02`, `O03`, `O05`, `O06`, `O08`–`O10` remain unapproved pending their respective phases.

## Change log
- 2026-12-28: Phase 0 planning pack installed.
- 2026-12-28 (Phase 0): Repository audit & Phase 1 plan completed.
- 2026-12-28 (Phase 1): Auth/security/cookie foundation, Git cleanup, `bootstrapAdmin.ts`, and `auth.test.ts` implemented and owner-verified locally.
- 2026-12-28 (Phase 2): Implemented `Business`, `Asset`, `ActivityLog` models, standalone-safe idempotent provisioning, `sharp` image pipeline, server-side tenant context, `/api/v2/admin/*`, `/api/v2/business/*`, `/api/v2/assets/:id`, blocked legacy `/invoice/*`, Super Admin portal UI, read-only Owner portal UI, `ConfirmDialog`, and `phase2.test.ts`. Created `PHASE_2_IMPLEMENTATION_REPORT.md` and updated `DECISION_REGISTER.md` and `README.md`.
