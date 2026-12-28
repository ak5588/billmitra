# Living implementation state

**Updated:** 28 December 2026
**Current:** **Phase 4 implemented and build/integration verified; awaiting owner manual browser acceptance.** (See [MASTER_DATA_DESIGN.md](MASTER_DATA_DESIGN.md) and [PHASE_4_IMPLEMENTATION_REPORT.md](PHASE_4_IMPLEMENTATION_REPORT.md).) Owner confirmed Phase 1, Phase 2, and Phase 3 manual browser tests passed. **Do not start Phase 5 until owner completes Phase 4 manual QA and authorizes Phase 5.**

| Phase | Status | Evidence / next gate |
|---|---|---|
| 0 | Completed | [PHASE_0_REPOSITORY_AUDIT.md](PHASE_0_REPOSITORY_AUDIT.md) delivered & approved |
| 1 | Verified (local) | Automated tests (`8/8`), builds, typecheck, local `bootstrap:admin`, and owner manual browser verification complete. Production HTTPS verification deferred to Phase 12. |
| 2 | Verified (local) | Automated tests + reliability failure-injection tests (`15/15`), builds, typecheck, and owner manual browser verification complete. Non-provisioning audit-write failure limitation on standalone MongoDB documented. |
| 3 | Verified (local) | Owner confirmed *"All Phase 3 manual browser tests passed successfully."* Build, typecheck, and regression tests pass. |
| 4 | Implemented (build/integration verified; awaiting owner manual browser acceptance) | `customers` & unified `items` collections, `/api/v2/customers` & `/api/v2/items` (no `DELETE`), `Decimal128` rates, partial unique item-code index, duplicate confirm flow, dedicated URL-based pages, `F2`/`Esc` shortcuts, `0` new deps. `npm run typecheck`, `npm run build`, `npm --prefix server test` (`19/19`) passed. |
| 5 | Not started | Tax/lifecycle/schema/numbering approval (`O02`, `O03`) |
| 6 | Not started | Renderer/template/version design approval (`O06`) |
| 7 | Not started | Document engine and templates verified |
| 8 | Not started | Type-specific rules approved |
| 9 | Not started | Legacy migration approval and backup verification |
| 10 | Not started | Rendering and sharing capabilities verified (`O05`) |
| 11 | Not started | Document data/status ready |
| 12 | Not started | All pilot release gates (`O08`, `O09`) |

## Phase 3 implemented evidence (28 December 2026)
- **Zero backend changes** (models, APIs, auth, assets, legacy guards untouched).
- **Client dependencies added:** `react-router-dom`, `tailwindcss`, `@tailwindcss/vite`, `@fontsource/poppins`.
- **Bundle comparison:** Local CSS `62.05 kB` (`18.31 kB` gz), main JS `277.30 kB` (`86.69 kB` gz) vs prior `270.32 kB` (`76.09 kB` gz) with 11 lazy route chunks and **0** external Tailwind/Google Fonts CDN calls.
- **Automated checks:**
  - `npm run typecheck` (client + server, `strict: true`): **PASS**
  - `npm run build` (client Vite + server `tsc`): **PASS**
  - `npm --prefix server test` (`node:test` + `supertest`, isolated test DBs): **PASS** (`15/15` tests, `3/3` suites)
- **Not run:** Interactive browser QA across viewports (`360px`–`1440px`) and themes (checklist provided in `PHASE_3_IMPLEMENTATION_REPORT.md`).

## Phase 4 implemented evidence (28 December 2026)
- **Dependencies added:** **None** (0 client, 0 server).
- **Collections added:** `customers`, `items` (no existing collections altered; dev DB verified untouched: `users: 5`, `businesses: 2`, `assets: 3`, `activity_logs: 13`, `invoices: 4`, `customers: 0`, `items: 0`).
- **Bundle comparison:** Local CSS `64.43 kB` (`18.67 kB` gz, `+2.38 kB`), main JS `280.65 kB` (`87.59 kB` gz, `+3.35 kB`), lazy chunks for all Customer & Item pages/forms.
- **Automated checks:**
  - `npm run typecheck` (client + server, `strict: true`): **PASS**
  - `npm run build` (client Vite + server `tsc`): **PASS**
  - `npm --prefix server test` (`node:test` + `supertest`, isolated test DBs): **PASS** (`19/19` tests, `4/4` suites)
- **Not run:** Interactive browser QA across desktop/mobile viewports, themes, and keyboard shortcuts (30-item owner checklist delivered).

## Decisions
- Confirmed Phase 1 (`C01`–`C13`, `O01`, `P03`, `P04`, 15–72B password policy), Phase 2 (`P01`, `O04`, `O07`, `P14`, `P15`, `P16`), Phase 3 (`P11`), and Phase 4 (duplicate warning/confirm, unified `items`, master-record archival portion of `P17` only, optional unique item codes, unit suggestions + custom units, exact `Decimal128` rates 0–4 decimals, optional leading-zero HSN/SAC, dedicated URL forms, `F2`/`Esc` shortcuts, Excel deferred) in [DECISION_REGISTER.md](DECISION_REGISTER.md).
- `P02`, `P05`–`P10`, `P12`, `P13`, document lifecycle/cancellation portion of `P17`, `O02`, `O03`, `O05`, `O06`, `O08`–`O10` remain unapproved pending their respective phases.

## Change log
- 2026-12-28 (Phase 0): Repository audit & Phase 1 plan completed.
- 2026-12-28 (Phase 1): Auth/security/cookie foundation, Git cleanup, `bootstrapAdmin.ts`, and `auth.test.ts` completed & verified locally.
- 2026-12-28 (Phase 2 + Reliability): `Business`, `Asset`, `ActivityLog`, standalone-safe provisioning + orphan-owner recovery (`User.provisioningKey`), `sharp` image pipeline, tenant middleware, `/api/v2/{admin,business,assets}`, status CAS, `phase2.test.ts` + `phase2-reliability.test.ts` (`15/15`) completed & verified locally.
- 2026-12-28 (Phase 3): Integrated React Router v7, `ThemeProvider` (light/dark/system), `AuthProvider`, local Tailwind v4 + `@fontsource/poppins`, Navy/Blue design tokens, reusable UI components, collapsible desktop sidebar, mobile drawer, bottom nav, protected role routes, lazy pages, and created `DESIGN_SYSTEM.md` & `PHASE_3_IMPLEMENTATION_REPORT.md`. Owner confirmed all Phase 3 manual browser tests passed.
- 2026-12-28 (Phase 4): Implemented tenant-isolated `customers` & unified `items` collections, `/api/v2/{customers,items}` (no `DELETE`), exact `Decimal128` rates, partial unique item-code index, advisory duplicate confirmation, dedicated lazy URL pages & forms, `F2`/`Esc` shortcuts, `phase4.test.ts` (`19/19` total tests passing), and created `MASTER_DATA_DESIGN.md` & `PHASE_4_IMPLEMENTATION_REPORT.md`.
