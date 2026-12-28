# BillMitra V2 — Phase 0 Repository Audit & Phase 1 Implementation Plan

**Date:** 28 December 2026
**Scope:** Phase 0 only — read-only system design, repository audit, and Phase 1 planning.
**Code / DB / Config / Deployment Modified:** None (only planning/audit Markdown documentation created/updated).
**Basis:** Root `AGENTS.md`, all 9 V1 docs in `docs/`, all 15 planning docs in `docs/v2/`, live source tree in `client/` and `server/`, Git status/index, and read-only local MongoDB metadata (zero PII or secrets disclosed).

---

## 1. Executive Summary

The repository matches the modular V1 architecture documented in `docs/*.md`, with strict TypeScript on both `client/` and `server/`, clean service/validator/controller separation on the backend, and feature-based `auth` and `invoices` folders on the frontend. **None of the BillMitra V2 features exist in code yet.**

Critical Phase 0 findings before starting Phase 1:
1. **Security blockers in V1:** Public signup (`POST /auth/signup` + UI toggle) is live; `authMiddleware` still accepts JWTs in URL query strings (`?token=`); tokens live in `localStorage` with no revocation/suspension/role checks; `server/.env` **and three generated PDF files in `server/uploads/`** are tracked in Git; no rate limiting, `helmet`, or CSRF/origin mutation checks exist.
2. **Legacy data state (local MongoDB, sanitized):** `users` has 2 records (neither has `role` or non-empty `name`); `invoices` has 4 records (all owned by 1 user, 0 orphans, 0 duplicate `(user, invoiceNumber)` groups, all with `taxRate: 5`, all with `fileLink`, 0 with `companyLogo`/`signature`). Owner confirmation (`O01`) is required on whether these are trial or real records and which user maps to which business (or Super Admin).
3. **Working tree state:** Large uncommitted restructuring diff exists from prior work (moving root files into `client/` and `server/`, adding `AGENTS.md`, `docs/`, and `docs/v2/`). Preserve all uncommitted changes; no automatic commit/reset.

---

## 2. Verified Current Repository State

### 2.1 Root & Workspace Layout
- `package.json` (`billmitra-workspace`): scripts `dev`, `dev:client`, `dev:server`, `build`, `build:client`, `build:server`, `typecheck`, `typecheck:client`, `typecheck:server`, `install:all`. Only root devDependency: `concurrently ^9.1.2`.
- `client/` (React `^19.2.0`, React DOM `^19.2.0`, TypeScript `~5.8.2`, Vite `^6.2.0`, `html2canvas ^1.4.1`). CDN deps in `client/index.html`: Tailwind CSS, Poppins font, `jsPDF 2.5.1`.
- `server/` (Express `^4.18.2`, TypeScript `^5.4.2`, Mongoose `^7.4.0`, `bcryptjs ^2.4.3`, `jsonwebtoken ^9.0.0`, `cors ^2.8.5`, `dotenv ^16.3.1`, `puppeteer ^24.31.0`, `nodemon ^3.0.1`, `ts-node ^10.9.1`).
- Leftover empty root `src/` directory exists on disk (`0` files) — likely held by one of the 5 running Node/esbuild processes (`PIDs 5580, 8896, 13896, 2932, 12756`). Not terminated.

### 2.2 Actual Client Module Map (`client/src/`)
| File | Responsibility | Notes |
| --- | --- | --- |
| `main.tsx` | Mounts `App` in `React.StrictMode` | No router, no error boundary |
| `App.tsx` | Top-level orchestrator (`creator` / `saved` state views) | Draft isolation via `prevUserRef` works; no URL routing |
| `constants/index.ts` | `STORAGE_KEYS`, `MAX_IMAGE_SIZE_BYTES` (1 MB), `INVOICE_TEMPLATES`, `TEMPLATE_LIST` | 5 templates hardcoded here |
| `types/index.ts` | `TemplateId`, `AppView`, `MobileView`, `Theme`, `LineItem`, `Invoice`, `InvoiceTotals`, `UserProfile`, `AuthResponse` | No `role`, `status`, `businessId`, customer/item/quotation/challan types |
| `services/api.ts` | `API_URL`, `ApiError`, `apiRequest`, `apiFetchBlob` | Reads `localStorage` Bearer token; `AbortController` timeout; no `credentials: 'include'` |
| `hooks/useLocalStorage.ts` | Safe JSON `localStorage` hook | Guards `null` key and catches `QuotaExceededError` |
| `layouts/Header.tsx` | Responsive navbar, theme toggle, mobile menu | No role-aware navigation or sidebar |
| `features/auth/components/Login.tsx` | Login & **public signup** form, Forgot Password CLI modal | Must remove signup toggle in Phase 1 |
| `features/auth/hooks/useAuth.ts` | Token/user persistence in `localStorage`, verifies `/auth/me` on mount | Clears session only on HTTP `401`; exposes `signup` |
| `features/auth/services/authService.ts` | `login`, `signup`, `getMe`, `changePassword` | `changePassword` has no UI caller yet |
| `features/invoices/components/InvoiceForm.tsx` | Invoice fields, logo/sig upload, line items, totals | Hardcoded `₹`; no customer/item combobox |
| `features/invoices/components/InvoicePreview.tsx` | Live preview across 5 templates | Separate layout from server Puppeteer HTML |
| `features/invoices/components/TemplateSelector.tsx` | Owner-facing template selector buttons | Conflicts with V2 fixed admin-assigned template (`ADM-04`) |
| `features/invoices/components/SavedInvoices.tsx` | List, load, authenticated PDF download, delete | Unbounded list; no search/filter/pagination |
| `features/invoices/components/EmailModal.tsx` | `mailto:` draft + client PDF download | No HTTP email adapter |
| `features/invoices/hooks/useInvoices.ts` | Invoice CRUD, overwrite-by-number confirm prompts | Must be replaced/isolated in V2 document engine |
| `features/invoices/services/invoiceService.ts` | Calls `/invoice/*` and normalizes `_id` → `id` | No idempotency key or revision |
| `features/invoices/utils/invoice.ts` | `calculateTotals`, `getNextInvoiceNumber`, `createInitialInvoice`, `isPersistedInvoiceId` | Raw float math before `.toFixed(2)`; hardcoded `'Sample Item'` and `taxRate: 5` |
| `features/invoices/utils/pdf.ts` | Off-screen `html2canvas` + CDN `window.jspdf` | Single-page scaling; fails if CDN unavailable |

### 2.3 Actual Server Module & Route Map (`server/src/`)
| Area | Files | Key Verified Behavior |
| --- | --- | --- |
| Bootstrap & App | `server.ts`, `app.ts` | `createApp()` cleanly separated; `trust proxy = 1`; `express.json({ limit: '10mb' })`; CORS allowlist with `credentials: true` |
| Config | `config/env.ts`, `config/db.ts` | `DEFAULT_ORIGINS` merges `CLIENT_URL`; warns on missing `JWT_SECRET` in dev, throws in prod on empty/placeholder; falls back to `'billmitra_dev_secret_change_me'` in dev |
| Middlewares | `middlewares/authMiddleware.ts`, `middlewares/errorHandler.ts` | JWT check reads `Bearer` **or** `req.query.token`; does **not** check DB user existence, `status`, `role`, or `authVersion` |
| Auth routes | `routes/auth.ts` → `authController.ts` → `authValidator.ts` / `authService.ts` | `POST /auth/signup`, `POST /auth/login`, `GET /auth/me` (auth), `PUT /auth/change-password` (auth). JWT expires `7d`, payload `{ id, email }` |
| Invoice routes | `routes/invoice.ts` → `invoiceController.ts` → `invoiceValidator.ts` / `invoiceService.ts` | `router.use(authMiddleware)`; `POST /invoice/create`, `GET /invoice/all`, `GET /invoice/:id`, `PUT /invoice/:id`, `DELETE /invoice/:id`, `GET /invoice/:id/pdf`, `GET /invoice/:id/download` |
| Models | `models/User.ts`, `models/Invoice.ts` | Only `users` and `invoices` exist |
| Utils | `utils/httpError.ts`, `utils/invoice.ts`, `utils/pdf.ts` | Server recalculates `taxAmount`/`amount` (rounded 2 decimals); `pdf.ts` escapes HTML, allows `data:image/` only, auto-detects Chrome/Edge, writes to `server/uploads/invoice-<id>.pdf` |
| CLI Scripts | `scripts/listUsers.ts`, `scripts/resetPassword.ts` | Local MongoDB inspection and password reset (takes new password as CLI arg — note security note below) |
| Utility Routes | `GET /`, `GET /health` | Lightweight JSON responses; no DB query |

### 2.4 Actual Database State (Local MongoDB, Read-Only & Sanitized)
| Collection | Count | Indexes | Findings |
| --- | --- | --- | --- |
| `users` | `2` | `_id_`, `email_1` (unique) | Both documents lack `role` field and have empty/missing `name`. No `status`, `authVersion`, or `mustChangePassword` fields. |
| `invoices` | `4` | `_id_`, `user_1` | All 4 belong to 1 user. `0` orphan invoices. `0` duplicate `(user, invoiceNumber)` groups. All 4 have `fileLink` and `taxRate: 5`. `0` have `companyLogo`/`signature`. `0` missing `date`. |

Observed `invoices` field keys: `__v, _id, amount, companyName, createdAt, customerAddress, customerName, date, fileLink, invoiceNumber, items, taxAmount, taxRate, updatedAt, user`.

### 2.5 Git Tracking & Secret Exposure Audit
- `git ls-files "*env*" "*upload*" "*.pdf"` returned:
  - `server/.env` (**TRACKED and modified in working tree — values NOT read or disclosed**)
  - `server/.env.example` (expected)
  - `server/uploads/invoice-691f59d9ca840948fd18b6fb.pdf` (**TRACKED generated PDF**)
  - `server/uploads/invoice-691f59dcca840948fd18b6fe.pdf` (**TRACKED generated PDF**)
  - `server/uploads/invoice-691f5a24ca840948fd18b706.pdf` (**TRACKED generated PDF**)
  - `env.d.ts` (tracked at HEAD, deleted in working tree during prior restructuring)
- **Important:** Updating `.gitignore` alone does NOT untrack already-committed files or erase history. Do not delete or rewrite history automatically; flag for owner approval.

---

## 3. Reconciliation: V1 Docs vs Actual Code vs V2 Blueprint

| Topic | V1 Docs (`docs/*.md`) | Actual Code (Verified) | V2 Blueprint (`docs/v2/*.md`) | Status |
| --- | --- | --- | --- | --- |
| Folder layout | `client/`, `server/`, `docs/` | Matches (plus empty leftover root `src/`) | Retain `client/`, `server/`, root scripts | Aligned |
| Public signup | Documented as feature | Active in `Login.tsx` & `POST /auth/signup` | **Prohibited (`AUTH-01`)** | **Conflict (Phase 1)** |
| Auth token transport | Bearer + `?token=` query | `authMiddleware.ts` accepts `?token=`; client stores JWT in `localStorage` | No URL tokens; propose HttpOnly cookie + CSRF (`P04`) | **Conflict (Phase 1)** |
| Roles & tenancy | User-only ownership | No `role`, `status`, `authVersion`, or `businesses` collection | `super_admin` / `business_owner`, single owner per business, server checks on every request (`AUTH-02/03`) | **Missing (Phase 1–2)** |
| Company profile | Client-editable name/logo/sig | Saved in `localStorage` + per-invoice | Admin-managed, owner read-only with visibility toggle (`ADM-02/03`) | **Missing (Phase 2)** |
| Templates | 5 owner-selectable templates | `TemplateSelector.tsx` + divergent `pdf.ts` | Admin-assigned fixed versioned template per type (`ADM-04`) | **Missing (Phase 6)** |
| Masters | None | None | Customers + Items/Services/Job-work (`MSTR-01/02`) | **Missing (Phase 4)** |
| Document types | Invoice only | Invoice only | Invoice (GST/non-GST), Quotation, Delivery Challan (`DOC-01..03`) | **Missing (Phase 5–8)** |
| Calculations | Single `%` tax rate | Float on client; 2-decimal rounded server | Exact minor-unit/decimal tax engine (`P08`, `O02`) | **Conflict (Phase 5)** |
| PDF persistence | Persisted in `server/uploads/` | `invoiceService.ts` writes PDF on create/update; regenerates on download | **Never persist generated PDFs (`DOC-07`, `C08`)** | **Conflict (Phase 5/10)** |
| Numbering & overwrite | `INV-###` client max scan + overwrite by number | Matches | Atomic server sequence + idempotency; no overwrite by number (`P06/P07`) | **Conflict (Phase 5)** |
| History & routing | Unbounded list, state views | Matches | URL routing (`P11`), paginated searchable history (`DOC-04`) | **Missing (Phase 3/9)** |
| Email & WhatsApp | `mailto:` handoff only; no WhatsApp | Matches | Native/manual WhatsApp (`ACT-03`) + optional HTTP email w/ honest status (`ACT-04`) | **Missing (Phase 10)** |
| Automated tests / lint | None | None | Unit, integration, negative/isolation, browser E2E | **Missing (start Phase 1)** |

### Minor Doc-vs-Code Discrepancies Found in V1 Docs
- `docs/AI_PROJECT_CONTEXT.md` states `server/uploads/` PDFs are gitignored, whereas **3 existing PDFs are actually tracked in Git** at HEAD.
- `server/.env` is modified locally relative to HEAD (in addition to being tracked).
- `server/src/scripts/resetPassword.ts` accepts the new password via CLI argument (`process.argv[3]`), which can leak into shell history/process lists (note for Phase 1/2 hardening: prompt interactively or read from stdin).
- `server/src/config/env.ts` always merges `https://billmitra.onrender.com` and `http://localhost:3000`/`5173` into `allowedOrigins` even in production (`DEFAULT_ORIGINS`), which should be tightened so production does not implicitly allow `localhost` origins.

---

## 4. Security & Risk Audit

| Severity | Finding | Location | Required Remediation |
| --- | --- | --- | --- |
| **Critical** | Public self-registration enabled | `server/src/routes/auth.ts`, `client/src/features/auth/components/Login.tsx` | Disable `POST /auth/signup` (return `403`/`404` or remove route) and remove UI signup tab in Phase 1 (`AUTH-01`). |
| **Critical** | No active user/role/suspension/revocation check in middleware | `server/src/middlewares/authMiddleware.ts` | Load user from DB (or validated cache) on every protected request; verify `status === 'active'`, `authVersion`, `role`, and business link (`AUTH-02/03`). |
| **High** | JWT accepted via URL query string (`?token=`) | `server/src/middlewares/authMiddleware.ts:20-21` | Remove query token support immediately in Phase 1 (prevents token leakage in logs, browser history, Referer headers). |
| **High** | JWT stored in `localStorage` without CSRF/cookie design | `client/src/services/api.ts`, `useAuth.ts` | Implement approved session strategy (`P04` — recommend HttpOnly Secure SameSite cookie + Origin/CSRF protection). |
| **High** | `server/.env` and 3 generated PDFs tracked in Git | Git index | Owner must confirm untracking (`git rm --cached`) and rotating any credential ever committed (never print values). |
| **Medium** | No rate limiting or security headers (`helmet`) | `server/src/app.ts` | Add rate limiting on login/auth routes and security headers in Phase 1. |
| **Medium** | Production CORS allowlist includes `localhost` defaults | `server/src/config/env.ts:5-9` | Split dev defaults from production strict `CLIENT_URL` allowlist. |
| **Medium** | `CORS` error passes raw `Error` to `errorHandler` → returns `500` instead of `403` | `server/src/app.ts:23` | Return structured `403` `HttpError` for rejected origins. |
| **Medium** | Password change (`PUT /auth/change-password`) does not invalidate existing tokens | `server/src/services/authService.ts:55-73` | Increment `authVersion` on password change/reset/suspend so existing JWTs immediately fail. |
| **Medium** | `resetPassword.ts` accepts plaintext password as CLI arg | `server/src/scripts/resetPassword.ts` | Hardening option: interactive masked stdin prompt in Phase 1/2. |
| **Low** | Legacy `server/src/app.ts` global `10mb` JSON limit on all routes | `server/src/app.ts:14` | Keep small global limit (`1mb` or similar) once dedicated asset upload route exists in Phase 2/6. |

---

## 5. Legacy Data & Migration Risks

- Current `users` (2 docs) lack `role`, `status`, and `authVersion`. Under V2 fail-closed rules, **neither existing user can automatically become `super_admin` or `business_owner` without explicit mapping (`O01`)**.
- Current `invoices` (4 docs) all reference 1 user, have `taxRate: 5`, no `taxMode`, no `documentNumber` sequence metadata, no immutable branding/template snapshots, and reference `fileLink` pointing to `/invoice/:id/pdf` (backed by `server/uploads/`).
- **Zero risk of duplicate `(user, invoiceNumber)` or orphans in local DB**, but **real/production DB (if any exists on Atlas/Render) has NOT been inspected** and could differ completely.
- **Migration safety:** Keep `invoices` collection completely untouched and read-only during Phases 1–4. Do not recalculate legacy totals or delete `server/uploads/` PDFs until Phase 9 reconciliation and owner approval.

---

## 6. Reusable Assets & Foundational Changes Needed

### Reuse As-Is / Evolve
- `client/src/services/api.ts` (`apiRequest`, `apiFetchBlob`, `ApiError`) — evolve to support `credentials: 'include'`, CSRF header, and `/api/v2` prefix.
- `client/src/hooks/useLocalStorage.ts` — keep for UI theme preference (not auth tokens in V2).
- `server/src/app.ts` (`createApp()` factory) — ideal for Supertest integration tests without binding a port.
- `server/src/utils/httpError.ts` and `middlewares/errorHandler.ts` — extend error payload to match V2 `{ code, message, fieldErrors?, requestId? }` while preserving compatibility on legacy routes if needed.
- `server/src/config/db.ts` and `config/env.ts` — extend for session/cookie/CSRF config.
- `server/src/utils/pdf.ts` (`escapeHtml`, `safeDataImage`, `resolveExecutablePath`) — reusable while evaluating Puppeteer vs structured PDF library in Phase 6.

### Foundational Changes Required (Across Phases)
- **Phase 1:** Auth hardening, `role`/`status`/`authVersion` on `User`, disable signup, remove `?token=`, secure cookie/session + CSRF/Origin defense, rate limiting, test harness setup (minimal devDependency choice: e.g., `vitest` or Node built-in test runner + `supertest`).
- **Phase 2:** `businesses` + `activity_logs` collections, admin provisioning, company profile + visibility toggle, owner read-only context.
- **Phase 3:** URL routing (`react-router-dom`), accessible shared primitives, bundled Tailwind CSS/fonts (remove CDN dependency).
- **Phase 4–6:** `customers`, `items`, `documents`, `document_sequences`, `templates`, `assets` (after `O02`, `O03`, `O06`, `P06`–`P09` approvals).

---

## 7. Detailed Phase 1 Implementation Plan (Proposed — NOT Started)

### 7.1 Phase 1 Scope & Requirements
- **Requirements:** `AUTH-01` (no public signup), `AUTH-02` (single owner/role guards), `AUTH-03` (active/suspended session revocation).
- **Related Proposals:** `P01` (modular monolith tenant boundary), `P03` (`/api/v2` prefix + safe legacy handling), `P04` (HttpOnly cookie JWT + CSRF/origin check), `P16` (safe password change/reset prep).
- **Explicitly OUT of scope for Phase 1:** Admin UI/business provisioning CRUD (Phase 2), React Router shell (Phase 3), customers/items (Phase 4), new document engine/calculations/templates/PDF refactor (Phases 5–10), any migration of existing `invoices` records or deletion of `server/uploads/`.

### 7.2 Recommended Auth & Tenant Strategy (`P04`)
- **Session mechanism:** Signed JWT in an **HttpOnly, SameSite (`Lax` on same-site subdomains / dev proxy, or `None; Secure` only if cross-site required), host-only cookie** (`Secure` in production). No token in URL or `localStorage`.
  - *Alternative (if owner prefers temporary Bearer):* Keep `Authorization: Bearer` header in memory only (no `localStorage`, no `?token=`). Recommend cookie + CSRF/Origin validation for best XSS/token-leak protection.
- **Stateless + revocable verification:** JWT carries `{ id, authVersion, role }`. On **every** protected request, `authMiddleware` queries `users` projection `{ role, status, authVersion, email, name }` (and for `business_owner`, resolves active business in `businesses` once Phase 2 lands; in Phase 1, fail cleanly if unprovisioned or use approved transitional flag).
  - Reject if user missing, `status !== 'active'`, or `payload.authVersion !== user.authVersion`.
  - Password change (`PUT /api/v2/auth/password` and legacy `PUT /auth/change-password`) increments `authVersion`, immediately invalidating prior sessions.
- **CSRF / Origin defense:** Reject state-changing requests (`POST`/`PUT`/`PATCH`/`DELETE`) whose `Origin` (or `Referer` origin) is not in `env.allowedOrigins` (plus custom header or double-submit CSRF token if cookies are used across subdomains).
- **Admin bootstrap (no public signup, no default creds):** One local operator CLI script `server/src/scripts/bootstrapAdmin.ts` using interactive stdin (or env var for automated test harness) to create the single `super_admin` user if none exists; refuses to run if a `super_admin` already exists.
- **Legacy compatibility policy:**
  - `POST /auth/signup` → **hard-disabled** (returns `403` `{ code: 'SIGNUP_DISABLED', message: 'Public registration is disabled.' }`).
  - `?token=` query auth → **removed** immediately.
  - Legacy `/invoice/*` routes → retain owner scoping AND enforce active-user + `authVersion` check (fail-closed if user is suspended). Unprovisioned legacy users (`role` missing) behavior depends on Owner Decision `O01`.
  - Existing `users` docs are **never** silently promoted to `super_admin`.

### 7.3 Exact Files Proposed to Create / Modify in Phase 1

**Server — Modify:**
- `server/src/config/env.ts` — add cookie/CSRF/session TTL config, tighten production CORS (no implicit `localhost` in `NODE_ENV=production`), ensure no weak fallback secret in prod.
- `server/src/app.ts` — add `cookie-parser` (or lightweight parser), `helmet`/security headers, auth rate limiting, Origin check middleware, structured `403` for blocked CORS, mount `/api/v2/auth` alongside hardened legacy `/auth` and `/invoice`.
- `server/src/models/User.ts` — **additive fields only** (`role?: 'super_admin' | 'business_owner'`, `status: 'active' | 'suspended'` default `'active'`, `authVersion: number` default `0`, `mustChangePassword?: boolean` default `false`). Preserve `_id, name, email, passwordHash, createdAt, updatedAt`.
- `server/src/middlewares/authMiddleware.ts` — remove `?token=` query support; verify cookie (or Bearer if approved transition); query DB for active user + `authVersion` match; attach trusted `req.actor = { userId, role, email, businessId?: null }`; add `requireRole(...roles)` and `requireActiveUser` helpers.
- `server/src/middlewares/errorHandler.ts` — normalize `{ code, message, fieldErrors?, requestId? }` while keeping top-level `message` so V1 client continues to parse cleanly.
- `server/src/services/authService.ts` — disable `registerUser` public exposure; add `authVersion` to JWT; verify `status === 'active'`; increment `authVersion` on `updateUserPassword`; enforce `mustChangePassword` flag in serialized session response.
- `server/src/controllers/authController.ts` — return `403` on `/auth/signup`; set/clear HttpOnly session cookie on login/logout; add `logout` handler; wire `req.actor`.
- `server/src/routes/auth.ts` — legacy `/auth` routes (signup blocked, logout added, active-session guard on `/me` & `/change-password`).
- `server/src/validators/authValidator.ts` — raise/confirm password policy (keep `>= 6` or strengthen to `>= 8` — confirm with owner), keep email normalization.
- `server/src/scripts/resetPassword.ts` — avoid leaking password via CLI args where possible (support interactive prompt) and increment `authVersion` on reset.

**Server — Create:**
- `server/src/routes/v2/auth.ts` — `/api/v2/auth/login`, `/api/v2/auth/me`, `/api/v2/auth/logout`, `/api/v2/auth/password`.
- `server/src/middlewares/originGuard.ts` — CSRF / Origin validation for cookie-authenticated mutations.
- `server/src/middlewares/rateLimit.ts` — bounded login/auth rate limiter (or lightweight `express-rate-limit` dep if approved).
- `server/src/scripts/bootstrapAdmin.ts` — safe one-time local `super_admin` creation (interactive hidden password input, refuses duplicate admin).
- `server/src/types/auth.ts` — `UserRole`, `UserStatus`, `ActorContext`.
- `server/src/tests/auth.test.ts` — isolated Supertest + test MongoDB integration & negative test suite (using `createApp()`).

**Client — Modify:**
- `client/src/types/index.ts` — add `role`, `status`, `mustChangePassword` to `UserProfile`.
- `client/src/services/api.ts` — support `credentials: 'include'`, optional CSRF header, stop reading JWT from `localStorage` once cookie session is active; keep `AbortController` timeout and honest error distinction (`401` vs network/503).
- `client/src/features/auth/services/authService.ts` — remove public `signup()`, add `logout()`, target `/api/v2/auth/*`.
- `client/src/features/auth/hooks/useAuth.ts` — drop `localStorage` JWT persistence; restore session via `GET /api/v2/auth/me`; clear UI state only on confirmed `401`/`403` (suspended), never on timeout/503.
- `client/src/features/auth/components/Login.tsx` — remove Sign Up toggle, confirm-password field, and signup copy; show clear message that accounts are provisioned by administrator; preserve Forgot Password guidance and keyboard/a11y support.
- `client/src/App.tsx` — remove `signup` prop; keep existing invoice creator reachable for authorized owner/legacy account during transition (or clear role message for `super_admin` until Phase 2 admin UI lands).

**Config / Dependencies (require approval before adding):**
- Server candidate deps: `cookie-parser` + `@types/cookie-parser`, `helmet`, `express-rate-limit` (all small, standard Express security middleware), and test devDeps (`supertest`, `@types/supertest`, `vitest` or Node built-in `node:test`). Zero client deps needed in Phase 1.

### 7.4 Phase 1 Negative & Isolation Test Plan (Isolated Test DB)
- `T01`: `POST /auth/signup` and `POST /api/v2/auth/signup` return `403`/`404` and create `0` users; UI shows no signup toggle.
- `T02`: Owner calling `requireRole('super_admin')` test route returns `403`; unauthenticated returns `401`; admin cannot call owner-only test route without explicit permission.
- `T04`: Suspended user (`status: 'suspended'`) cannot log in (`403`) AND existing valid JWT/cookie stops working immediately (`401`/`403`).
- `T04b`: Password change and CLI password reset increment `authVersion` and invalidate previously issued cookies/tokens.
- `T05`: Query-string token `?token=<valid-jwt>` is rejected (`401`) on all protected routes including `/invoice/:id/pdf`.
- `T05b`: Missing/invalid/expired cookie or Bearer returns `401`; disallowed `Origin` header on mutation returns `403`; login endpoint enforces rate limit (`429`).
- `T06 (legacy)`: User A cannot `GET`/`PUT`/`DELETE`/PDF/JSON-download User B's legacy invoice (`403`, no data leak); invalid ObjectId returns `400`.
- `T24`: Simulated API timeout / `503` on client `/auth/me` does not wipe session state or draft.
- `Bootstrap`: `bootstrapAdmin.ts` creates `super_admin` cleanly and refuses creating a second `super_admin`.

### 7.5 Rollback Plan for Phase 1
- All `User` schema changes are **additive** (`role`, `status`, `authVersion`, `mustChangePassword`) with no renames or deletions, and existing `invoices` records are **never modified**.
- To roll back Phase 1: revert code changes via Git (keeping DB intact); V1 ignores the additive fields and continues operating. Do not drop fields or delete users.

---

## 8. Baseline Verification Results (Phase 0)

| Check | Command | Result | Scope / Notes |
| --- | --- | --- | --- |
| Client & server typecheck (fresh, read-only) | `npm run typecheck` | **Pass** (`exit 0`) | Executed in this Phase 0 session; zero TypeScript errors (`strict: true`) |
| Git status & tracked files audit (fresh, read-only) | `git status --short`, `git ls-files` | **Pass** | Confirmed `server/.env` and 3 PDFs tracked; uncommitted restructuring diff present |
| Local MongoDB metadata audit (fresh, read-only) | `node scratch/db-audit.js` | **Pass** | Sanitized counts & indexes only; no PII read or written |
| Client & server builds (`vite build`, `tsc`) | `npm run build` | **Not re-run in Phase 0** | Prior turn passed (`client/dist/assets/index-Cs4NYZ3m.js`, `server/dist/server.js`); skipped to keep Phase 0 strictly read-only |
| API smoke tests | `smoke-test.js` | **Not re-run in Phase 0** | Prior turn passed 16/16 checks against `server/dist/server.js` |
| Unit / integration / E2E / lint | — | **Not run** | None configured in repository |
| Production / Atlas DB audit | — | **Not run** | Out of scope / no production credentials accessed |

---

## 9. Decisions Requiring Owner Approval Before Phase 1

| ID | Decision Needed | Recommendation |
| --- | --- | --- |
| **O01** | Are the 2 existing local `users` and 4 `invoices` trial data or real client records? Which user (if any) should become `business_owner` vs `super_admin`? Is there a separate production Atlas DB? | Confirm before Phase 1 so legacy users aren't locked out unexpectedly; create a separate clean `super_admin` account via `bootstrapAdmin.ts`. |
| **P01** | Confirm single modular monolith + `businesses.ownerUserId` unique link (Phase 2). | Approve recommended default. |
| **P03** | Confirm `/api/v2/*` prefix while hardening legacy `/auth` & `/invoice` during transition and immediately disabling `POST /auth/signup` + `?token=`. | Approve recommended default. |
| **P04** | Confirm session mechanism: **HttpOnly Secure SameSite cookie + Origin/CSRF check** (recommended) vs in-memory/Bearer token. Note local dev Vite proxy makes cookies work cleanly without cross-site issues. | Approve HttpOnly cookie + Origin check (+ optional Vite `/api` proxy in dev). |
| **Phase 1 deps** | Approve adding `cookie-parser` (+ types), `helmet`, `express-rate-limit`, and `supertest` (+ types) in `server/` (test runner: Node `node:test` or `vitest`). | Approve minimal security + test deps. |
| **Password policy** | Keep minimum length `6` or raise to `8+` for new/reset passwords? | Recommend `8+` characters for V2 (existing hashes still work on login). |
| **Git cleanup** | Approve untracking `server/.env` and `server/uploads/*.pdf` from Git (`git rm --cached`) and rotating any exposed secrets if ever real? | Recommend untracking before next commit (no history rewrite unless requested). |
| **Later gates (not blocking Phase 1)** | `O02` (GST/tax rules), `O03` (numbering/edit/cancel), `O04` (profile visibility granularity), `O05` (email provider), `O06` (template designs), `O07` (admin access to tenant docs), `O08`–`O10` (hosting/backups/conversions). | Resolve at Phase 2 / 5 / 6 / 10 gates. |

---

## 10. Structured Phase 0 Report

### VERIFIED FACTS
- Repository cleanly separated into `client/`, `server/`, `docs/`, with root `package.json` (`concurrently ^9.1.2`).
- `npm run typecheck` passes with `strict: true` on both `client/` and `server/`.
- No V2 features exist yet (no `super_admin`, no `businesses`, no `customers`, no `items`, no `quotations`/`challans`, no `templates`/`assets`/`document_sequences`/`activity_logs` collections, no URL router).
- Public signup (`POST /auth/signup` + `Login.tsx` toggle) and URL query JWT (`?token=` in `authMiddleware.ts`) are active in V1 code.
- `server/.env` (locally modified) and 3 generated PDFs in `server/uploads/` are tracked in Git.
- Local MongoDB contains `users` (2 docs, no `role`/`name`), `invoices` (4 docs, all owned by 1 user, `0` orphans, `0` duplicates, all `taxRate: 5`, all with `fileLink`).
- Empty root `src/` folder remains on disk while 5 pre-existing Node/esbuild processes are running.

### DOCUMENT CONFLICTS
- V1 `docs/AI_PROJECT_CONTEXT.md` implies `server/uploads/` PDFs are ignored, but 3 PDFs are currently tracked in Git index.
- V1 implementation conflicts with V2 confirmed requirements on: public signup (`AUTH-01`), template selector (`ADM-04`), PDF persistence (`DOC-07`/`C08`), URL query tokens (`P04`), and number-based overwrite (`DOC-06`).
- `server/src/config/env.ts` merges `localhost` into `allowedOrigins` unconditionally regardless of `NODE_ENV`.

### PROPOSED DECISIONS
- `P01` (modular monolith), `P03` (`/api/v2` + hardened legacy compatibility), `P04` (HttpOnly cookie + Origin/CSRF guard + `authVersion` revocation), `P16` (safe CLI/admin password reset with forced invalidation), plus minimal security/test packages in `server/`.

### OPEN QUESTIONS
- `O01` (local/production legacy user & invoice ownership mapping) — **blocking Phase 1 transition behavior for existing accounts.**
- Cookie `SameSite` policy for production (`billmitra.trinetraweblab.in` ↔ `api.billmitra.trinetraweblab.in`) and password minimum length (`6` vs `8`).
- `O02`–`O10` (tax rules, lifecycle, templates, email, hosting, backups) — deferred to their respective phase gates.

### PHASE 1 SCOPE
- Harden auth & tenant foundations (`AUTH-01/02/03`): disable public signup, remove `?token=`, add additive `User` fields (`role`, `status`, `authVersion`, `mustChangePassword`), enforce DB-backed active/revoked session checks, add `bootstrapAdmin.ts`, Origin/CSRF/rate-limit/helmet defenses, `/api/v2/auth/*`, client cookie-session updates + signup UI removal, and isolated Supertest negative tests. Exact files listed in §7.3.

### TESTS
- **Run in Phase 0:** `npm run typecheck` (PASS), read-only Git audit (PASS), read-only local DB metadata audit (PASS).
- **Not run in Phase 0:** `npm run build` (not re-run to avoid writing `dist/`), API smoke tests, browser E2E, unit tests, lint, production/Atlas inspection.

### BLOCKERS
- Owner approval of **O01**, **P03**, **P04**, Phase 1 security/test dependencies, and explicit authorization to begin Phase 1.
- Separate owner decision on untracking `server/.env` / `server/uploads/*.pdf` and stopping old background dev processes.
