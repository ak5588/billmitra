# BillMitra V2 — Phase 1 Implementation Report

**Date:** 28 December 2026
**Phase:** Phase 1 — Authentication, Security, and Tenant Foundation
**Status:** Implemented & verified via typecheck, builds, and isolated `node:test` integration suite (browser E2E pending interactive `bootstrap:admin` account creation by owner).

---

## 1. Approved Decisions Applied
- All existing local MongoDB records (2 users, 4 invoices) are trial/testing records — preserved untouched, no roles auto-assigned, no user promoted to `super_admin`.
- New `super_admin` created exclusively via secure interactive local bootstrap (`npm --prefix server run bootstrap:admin`).
- Public registration disabled across server (`/auth/signup`, `/api/v2/auth/signup`) and client UI.
- Versioned `/api/v2/auth/*` endpoints introduced while hardening legacy `/auth` and `/invoice` routes.
- HttpOnly cookie-based JWT auth (`HS256`, `iss`/`aud`/`sub`/`authVersion`, 8h configurable TTL) — no JWT in login body, `localStorage`, URL query, or Bearer fallback.
- DB-backed active status, explicit role, `authVersion` session revocation, and `mustChangePassword` enforcement on every protected request.
- Minimum password length: **15 characters** (spaces/passphrases allowed, never trimmed/altered, max **72 UTF-8 bytes** bcrypt limit).
- Untracked `server/.env` and 3 generated PDFs in `server/uploads/` via `git rm --cached` without deleting local files.
- Automated testing with Node.js built-in `node:test` + `supertest` on isolated local test database.
- No deployment, no commits/pushes, no history rewrite.

---

## 2. Files Created, Modified, and Untracked

### Server — Created
- `server/src/types/auth.ts` — `UserRole`, `UserStatus`, `ActorContext`, `SafeUserResponse`.
- `server/src/utils/interactivePrompt.ts` — TTY-masked hidden password prompt for CLI scripts.
- `server/src/middlewares/originGuard.ts` — Exact allowed-origin + `X-BillMitra-CSRF: 1` + JSON `Content-Type` mutation guard.
- `server/src/middlewares/rateLimit.ts` — Bounded in-memory IP + IP/email authentication rate limiters (`express-rate-limit`).
- `server/src/routes/v2/auth.ts` — `/api/v2/auth/{signup(403),login,me,logout,password}`.
- `server/src/scripts/bootstrapAdmin.ts` — One-time interactive `super_admin` bootstrap script.
- `server/src/tests/auth.test.ts` — 8-suite integration/security test suite (`node:test` + `supertest`).

### Server — Modified
- `server/package.json` & `server/package-lock.json` — Added approved deps & `test`, `bootstrap:admin` scripts.
- `server/.env.example` — Added safe placeholders for `JWT_ISSUER`, `JWT_AUDIENCE`, `SESSION_TTL_HOURS`, and rate-limit settings (real `server/.env` untouched).
- `server/src/config/env.ts` — `loadConfig()`, strict production `JWT_SECRET` (>= 32 chars, non-placeholder) & `CLIENT_URL` checks (no implicit `localhost` in production), cookie/CSRF/TTL config.
- `server/src/models/User.ts` — Additive `role`, `status`, `authVersion`, `mustChangePassword` (no `role`/`status` defaults so legacy accounts fail closed) + partial unique index `unique_single_super_admin`.
- `server/src/utils/httpError.ts` — Added structured `code` and optional `fieldErrors`.
- `server/src/validators/authValidator.ts` — `MIN_PASSWORD_LENGTH = 15`, `MAX_PASSWORD_BYTES = 72`, no trimming/altering passwords, email normalization.
- `server/src/services/authService.ts` — `signSessionToken` (`HS256`/`iss`/`aud`/`sub`/`authVersion`), `authenticateUser`, `getUserProfile`, `revokeUserSessions`, `updateUserPassword`, `resetPasswordByEmail`, `createSuperAdminAccount`.
- `server/src/middlewares/authMiddleware.ts` — Cookie-only JWT verification, DB lookup & fail-closed checks (`status`, `role`, `authVersion`, `mustChangePassword`), `requireRole()`, `requireBusinessContext()`, `503` on DB outage.
- `server/src/middlewares/errorHandler.ts` — Structured `{ code, message, fieldErrors? }`, maps Mongo network/selection errors to `503`.
- `server/src/controllers/authController.ts` — Cookie set/clear, `403 SIGNUP_DISABLED`, no JWT in login JSON body, logout revocation, password change revocation + cookie clear.
- `server/src/routes/auth.ts` — Legacy `/auth` hardened with same controller/middleware/rate limiter.
- `server/src/routes/invoice.ts` — Legacy `/invoice/*` protected with `authMiddleware`, `requireRole('business_owner')`, `requireBusinessContext` (fails closed until Phase 2 business link exists).
- `server/src/app.ts` — `helmet`, strict credentialed CORS (returns `403` on blocked origin), `cookie-parser`, `originGuard`, `/api/v2/auth`, hardened `/auth` & `/invoice`, optional `configureRoutes` hook for tests only.
- `server/src/scripts/resetPassword.ts` — Interactive hidden input, rejects CLI password args, enforces 15-char/72-byte policy, increments `authVersion`.

### Client — Created
- `client/src/features/auth/components/ForcePasswordChange.tsx` — Minimal forced password change screen when `mustChangePassword` is true.

### Client — Modified
- `client/src/types/index.ts` — Added `UserRole`, `UserStatus`, updated `UserProfile` & `AuthResponse` (removed `token`).
- `client/src/constants/index.ts` — Marked legacy auth storage keys for cleanup, added `MIN_PASSWORD_LENGTH = 15`.
- `client/src/services/api.ts` — `credentials: 'include'`, `X-BillMitra-CSRF: 1` on state-changing requests, removed `localStorage` Bearer token usage, parses `{ code, message }` into `ApiError`.
- `client/src/features/auth/services/authService.ts` — Removed `signup()`; wired `/api/v2/auth/{login,me,logout,password}`.
- `client/src/features/auth/hooks/useAuth.ts` — Cookie session restoration via `/api/v2/auth/me` (StrictMode deduped), legacy token key cleanup, distinguishes `401` / `403` blocked / network `503`/timeout.
- `client/src/features/auth/components/Login.tsx` — Removed public signup toggle/fields, added administrator-provisioning notice, accessible password visibility toggle, updated reset-help modal.
- `client/src/features/invoices/hooks/useInvoices.ts` — Added `enabled` gate so unprovisioned / `super_admin` sessions do not fire `/invoice/all`.
- `client/src/App.tsx` — Handles `mustChangePassword`, honest Phase 1 `super_admin` entry view (no invoice editor access, no fake dashboard), honest `business_owner` setup-pending view, safe logout.

### Documentation Updated
- `docs/v2/DECISION_REGISTER.md`
- `docs/v2/IMPLEMENTATION_STATE.md`
- `docs/v2/PHASE_1_IMPLEMENTATION_REPORT.md` (this file)
- `README.md`

---

## 3. Exact Dependencies Added (`server/package.json`)
- Runtime: `cookie-parser ^1.4.7`, `helmet ^9.0.0`, `express-rate-limit ^8.7.6`
- Dev: `@types/cookie-parser ^1.4.10`, `supertest ^7.3.2`, `@types/supertest ^7.2.1`
- Test runner: Node.js built-in `node:test` (zero extra frameworks)
- Client dependencies added: **None**

---

## 4. Authentication, Cookie, CSRF & CORS Architecture
- **JWT claims:** `{ authVersion }` + standard `sub` (`userId`), `iss` (`billmitra-api`), `aud` (`billmitra-client`), `iat`, `exp`. Algorithm strictly locked to `HS256`. Role is **always** read fresh from MongoDB, never trusted from claims.
- **Session cookie:**
  - Production (`NODE_ENV=production`): `__Host-billmitra_session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, host-only (no `Domain`), `maxAge = SESSION_TTL_HOURS` (default `8h`).
  - Development: `billmitra_session`, `HttpOnly`, `Secure=false`, `SameSite=Lax`, `Path=/`, host-only.
- **Revocation:** Logout-all-sessions policy — `POST /api/v2/auth/logout`, `PUT /api/v2/auth/password`, and `resetPassword.ts` increment `authVersion`, immediately invalidating all existing cookies.
- **CSRF defense (`originGuard.ts`):** Every `POST`/`PUT`/`PATCH`/`DELETE` requires:
  1. Exact allowed `Origin` (or `Referer` origin fallback; missing origin rejected with `403 CSRF_ORIGIN_REJECTED`).
  2. Custom header `X-BillMitra-CSRF: 1` (missing header rejected with `403 CSRF_HEADER_MISSING`).
  3. `Content-Type: application/json` when a body is present (`415`).
  - `OPTIONS` preflight bypasses CSRF and auth checks cleanly.
- **CORS:** Explicit allowlist with `credentials: true` (`CLIENT_URL` only in production — never implicit `localhost`). Rejected origins return `403 CORS_REJECTED`.
- **Rate limiting:** Bounded in-memory `express-rate-limit` (IP: `30 / 15m`, IP+email: `10 / 15m`, configurable via env; returns `429 RATE_LIMITED`). Horizontal multi-instance scaling will require a shared store later.

---

## 5. Authentication API Contracts
| Method | Endpoint | Auth | Notes |
| --- | --- | --- | --- |
| `POST` | `/api/v2/auth/signup` | Public | Always `403 SIGNUP_DISABLED` |
| `POST` | `/api/v2/auth/login` | Public (CSRF + Rate limit) | Sets HttpOnly cookie; returns `{ user }` (no JWT) |
| `GET` | `/api/v2/auth/me` | Cookie JWT | Returns `{ user }` (allowed during `mustChangePassword`) |
| `POST` | `/api/v2/auth/logout` | Cookie JWT + CSRF | Increments `authVersion`, clears cookie |
| `PUT` | `/api/v2/auth/password` | Cookie JWT + CSRF + Rate limit | Validates 15–72B policy, increments `authVersion`, clears `mustChangePassword`, clears cookie |
| `POST` | `/auth/signup` (legacy) | Public | Always `403 SIGNUP_DISABLED` |
| `POST/GET/PUT/DELETE` | `/invoice/*` (legacy) | Cookie JWT + `business_owner` + `businessId` | Fails closed (`403`) for admin, unprovisioned, and owners lacking Phase 2 business link |

---

## 6. Super Admin Bootstrap Command (Run Locally by Owner)
```powershell
npm --prefix server run bootstrap:admin
```
Prompts interactively for full name, email, hidden password (min 15 chars, max 72 UTF-8 bytes), and confirmation. Rejects CLI arguments, existing emails, and duplicate `super_admin` creation (protected by MongoDB partial unique index `unique_single_super_admin`).

To reset an existing account's password interactively:
```powershell
npm --prefix server run reset-password
```

---

## 7. Git Security Cleanup Results
- Untracked via `git rm --cached` (local files preserved intact):
  - `server/.env` (exists locally: `True`, no longer tracked)
  - `server/uploads/invoice-691f59d9ca840948fd18b6fb.pdf` (exists locally, no longer tracked)
  - `server/uploads/invoice-691f59dcca840948fd18b6fe.pdf` (exists locally, no longer tracked)
  - `server/uploads/invoice-691f5a24ca840948fd18b706.pdf` (exists locally, no longer tracked)
- `.gitignore` verified: ignores `server/.env` and `server/uploads/*` while keeping `client/.env.example`, `server/.env.example`, and `server/uploads/.gitkeep` trackable.
- **Limitation:** Untracking does **not** erase prior Git commits. If any real credentials were previously committed to `server/.env`, rotate them manually (no history rewrite performed).

---

## 8. Existing Data Preservation Verification
Read-only audit of local `mongodb://localhost:27017/billmitra` after Phase 1:
- `users`: **2** documents (unchanged; both still have `hasRole: false`, `hasName: false`).
- `invoices`: **4** documents (unchanged; 0 orphans, 0 duplicates, all fields preserved).
- `server/uploads/`: **3** existing PDF files preserved locally.

---

## 9. Verification & Test Results
| Check | Command | Actual Result |
| --- | --- | --- |
| Root typecheck (client + server) | `npm run typecheck` | **PASS** (0 errors, `strict: true`) |
| Root production build (client + server) | `npm run build` | **PASS** (`client/dist/assets/index-Dda6VOgZ.js`, `server/dist/server.js`) |
| Isolated auth integration tests (`node:test` + `supertest`) | `npm --prefix server test` | **PASS** (`8/8` suites, covering all 42 Phase 1 scenarios; auto-drops isolated test DB) |
| Bootstrap CLI arg rejection | `npx ts-node ./src/scripts/bootstrapAdmin.ts fake@example.com secret` | **PASS** (exited `1` refusing CLI credentials) |
| Git ignore & untracking verification | `git ls-files` + `git check-ignore -v` | **PASS** |
| Local DB preservation audit | `node scratch/db-audit.js` | **PASS** (`2` users, `4` invoices untouched) |
| **Interactive browser login/logout/refresh/keyboard QA** | — | **Not run** — no `super_admin` exists in local dev DB yet (owner runs `bootstrap:admin` interactively with private credentials). |
| **Production server startup with real HTTPS origins** | — | **Not run** — prod `JWT_SECRET`/`CLIENT_URL` validation is unit-tested in `auth.test.ts`; no deployment performed. |
| **Complete multi-tenant business isolation** | — | **Deferred to Phase 2** (`businesses` collection does not exist yet). |

---

## 10. Known Limitations & Rollback Strategy
- **Limitations:**
  - `server/.env` history remains in earlier Git commits (rotate real credentials if ever exposed).
  - Rate limiting is in-memory (single server instance only).
  - Logout invalidates all sessions for the account (`authVersion` bump).
  - Old Vite/esbuild processes may still hold empty root `src/` and ports `3000`/`5000`.
  - No `businesses` collection yet, so business owners cannot access legacy `/invoice/*` data until Phase 2 provisioning.
- **Rollback Strategy:**
  - All `User` schema additions are additive; existing `users` and `invoices` records were untouched.
  - Revert application code via Git if required without dropping additive fields or deleting local `.env`/PDF files.
  - **Security caveat:** Do NOT blindly roll back to V1 commits that re-enable public signup, `?token=` query auth, or unverified `localStorage` JWTs on any internet-exposed environment.

---

## 11. Recommended Phase 2 Prerequisites
1. Owner runs `npm --prefix server run bootstrap:admin` locally to create the real Super Admin account.
2. Owner tests browser login/refresh/logout/keyboard flow locally once old dev processes on ports `3000`/`5000` are stopped and restarted with `npm run dev`.
3. Owner approves Phase 2 (`businesses` collection, atomic provisioning, company profile + visibility toggle `ADM-01/02/03`, admin portal UI, `activity_logs` audit trail, and `O04` profile visibility granularity).
