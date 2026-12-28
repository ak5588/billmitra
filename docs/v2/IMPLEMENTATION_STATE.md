# Living implementation state

**Updated:** 28 December 2026
**Current:** **Phase 1 implemented & automated-verified** (see [PHASE_1_IMPLEMENTATION_REPORT.md](PHASE_1_IMPLEMENTATION_REPORT.md)). **Waiting for owner review, local `bootstrap:admin` execution, browser login check, and Phase 2 authorization.**

| Phase | Status | Evidence / next gate |
|---|---|---|
| 0 | Completed | [PHASE_0_REPOSITORY_AUDIT.md](PHASE_0_REPOSITORY_AUDIT.md) delivered & approved |
| 1 | Implemented (automated tests passed; browser login QA pending owner bootstrap) | `npm run typecheck`, `npm run build`, `npm --prefix server test` (8/8 suites covering auth, roles, revocation, CSRF/CORS, rate limit, bootstrap, legacy guards) passed. Owner to run `npm --prefix server run bootstrap:admin` & verify login in browser. |
| 2 | Not started | Awaiting Phase 1 review & explicit Phase 2 authorization (`businesses`, provisioning, company profile/visibility, `activity_logs`) |
| 3 | Not started | Secure role context; planned routes |
| 4 | Not started | Tenant checks and reusable UI |
| 5 | Not started | Tax/lifecycle/schema/numbering approval (`O02`, `O03`) |
| 6 | Not started | Renderer/template/version design approval (`O06`) |
| 7 | Not started | Document engine and templates verified |
| 8 | Not started | Type-specific rules approved |
| 9 | Not started | Legacy migration approval and backup verification |
| 10 | Not started | Rendering and sharing capabilities verified (`O05`) |
| 11 | Not started | Document data/status ready |
| 12 | Not started | All pilot release gates (`O08`, `O09`) |

## Phase 1 implemented evidence (28 December 2026)
- **Git hygiene:** Untracked `server/.env` and 3 `server/uploads/invoice-*.pdf` files via `git rm --cached`; local files verified preserved; `.gitignore` matches them while keeping `.env.example` and `.gitkeep` trackable.
- **Database preservation (read-only audit):** Local `billmitra` DB unchanged (`users`: 2 docs, both unprovisioned; `invoices`: 4 docs untouched).
- **Automated checks:**
  - `npm run typecheck` (client + server, `strict: true`): **PASS**
  - `npm run build` (client Vite + server `tsc`): **PASS**
  - `npm --prefix server test` (`node:test` + `supertest` on isolated temp test DB): **PASS** (`8/8` suites)
  - `bootstrapAdmin.ts` CLI argument rejection check: **PASS** (exit `1`)
- **Not run in Phase 1:** Interactive browser login/logout/refresh/keyboard QA (awaiting owner running `bootstrap:admin` with private credentials), production HTTPS deployment startup, and full multi-tenant business isolation (deferred to Phase 2 `businesses` collection).

## Phase 0 verified evidence (28 December 2026)
- `npm run typecheck` (client + server, `strict: true`): **PASS**.
- Read-only Git & local DB metadata audits completed; see [PHASE_0_REPOSITORY_AUDIT.md](PHASE_0_REPOSITORY_AUDIT.md).

## Decisions
- Confirmed `C01`–`C13`, `O01`, `P01` (foundation), `P03`, `P04`, 15-char/72-byte password policy, Git untracking, `node:test` + `supertest`, and approved Phase 1 dependencies in [DECISION_REGISTER.md](DECISION_REGISTER.md).
- `P02`, `P05`–`P15`, `P17`, and `O02`–`O10` remain unapproved pending their respective phases.

## Known risks & remaining items
- `server/.env` still exists in earlier Git commits (rotate any real secrets previously committed).
- In-memory auth rate limiting is single-instance only.
- Logout invalidates all sessions for the account (`authVersion` increment).
- Complete business tenant isolation is not yet implemented (`businesses` collection belongs to Phase 2).
- Empty root `src/` remains locked on disk by pre-existing dev processes.

## Change log
- 2026-12-28: Phase 0 planning pack installed.
- 2026-12-28 (Phase 0): Repository audit, sanitized DB metadata check, `PHASE_0_REPOSITORY_AUDIT.md`, and Phase 1 plan completed.
- 2026-12-28 (Phase 1): Implemented Git cleanup, additive `User` auth fields + single-admin unique partial index, interactive `bootstrapAdmin.ts` & hardened `resetPassword.ts`, 15-char/72-byte password policy, disabled public signup (UI + server), HttpOnly cookie JWT auth (`HS256`, `iss`/`aud`, 8h TTL), DB-backed `status`/`role`/`authVersion`/`mustChangePassword` middleware, `requireRole`/`requireBusinessContext`, Origin+CSRF guard, Helmet, IP+account rate limiting, `/api/v2/auth/*`, hardened legacy `/auth` & `/invoice`, client cookie integration + Super Admin Phase 1 entry screen, and isolated `node:test` + `supertest` suite. Created `PHASE_1_IMPLEMENTATION_REPORT.md` and updated `DECISION_REGISTER.md` and `README.md`.
