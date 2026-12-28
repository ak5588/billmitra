# BillMitra — Restructuring Report

## 1. Original Architecture (Audit Baseline)
At the start of this restructuring audit:
- The workspace had been partially reorganized into `frontend/` and `backend/` alongside empty leftover root directories `src/` and `server/`.
- **Frontend (`frontend/`):** Flat `src/components/` (`auth/`, `invoice/`, `layout/`, `modals/`), `src/hooks/`, `src/services/`, and `src/utils/` folders, plus empty placeholder folders (`src/components/common/`, `src/features/auth/{components,hooks,services}/`).
- **Backend (`backend/`):** MVC-like layout with `src/index.ts` combining Express setup and server startup, `src/middleware/` (singular), and business logic living directly inside `src/controllers/`. No `services/` or `validators/` layers existed.
- **Root:** No root `package.json`, no root `package-lock.json`, no `docs/` directory.
- **Active background processes observed during audit:** Older Node/nodemon/Vite/esbuild processes started from the pre-move layout were holding directory handles (not terminated automatically to avoid disrupting the user's terminals).

*(Earlier in the conversation, the original project root layout had all frontend files at root with a 651-line `App.tsx`, `api/config.ts`, `components/`, `hooks/`, `server/` backend without controllers, missing `@types/react`, `.env.local` pointing to a timed-out Render URL, and multiple bugs fixed in that prior step.)*

## 2. Final Architecture
Cleanly separated into:
- **`client/`** — React 19 + TypeScript + Vite frontend organized into feature modules (`features/auth/`, `features/invoices/`) plus shared layers (`layouts/`, `hooks/`, `services/`, `constants/`, `types/`).
- **`server/`** — Express + TypeScript + MongoDB backend organized into `config/`, `routes/`, `middlewares/`, `validators/`, `controllers/`, `services/`, `models/`, `utils/`, `scripts/`, with separated `app.ts` and `server.ts`.
- **`docs/`** — Nine comprehensive Markdown documentation files.
- **Root** — Orchestration `package.json` (`concurrently`), `package-lock.json`, centralized `.gitignore`, and `README.md`.

## 3. File Migration Mapping Table

### Root Directory Moves
| Original Path | New Path | Change Type | Reason |
| --- | --- | --- | --- |
| `frontend/*` (source, configs, `.env*`, `metadata.json`, `node_modules`) | `client/*` | Move | Standardize frontend directory name to `client/` |
| `backend/*` (source, configs, `.env*`, `uploads/`, `node_modules`) | `server/*` | Move | Restore backend directory name to `server/` |
| `frontend/dist/` | Regenerated as `client/dist/` | Removed & Regenerated | Build output regenerated in new location |
| `backend/dist/` | Regenerated as `server/dist/` | Removed & Regenerated | Build output regenerated in new location |

### Client Internal Restructuring (`client/src/`)
| Original File Path | New File Path | Change Type | Reason |
| --- | --- | --- | --- |
| `frontend/src/components/auth/Login.tsx` | `client/src/features/auth/components/Login.tsx` | Move + import update | Feature-based `auth` module |
| `frontend/src/hooks/useAuth.ts` | `client/src/features/auth/hooks/useAuth.ts` | Move + import update | Feature-based `auth` module |
| `frontend/src/services/authService.ts` | `client/src/features/auth/services/authService.ts` | Move + import update | Feature-based `auth` module |
| `frontend/src/components/invoice/InvoiceForm.tsx` | `client/src/features/invoices/components/InvoiceForm.tsx` | Move + import update | Feature-based `invoices` module |
| `frontend/src/components/invoice/InvoicePreview.tsx` | `client/src/features/invoices/components/InvoicePreview.tsx` | Move + import update | Feature-based `invoices` module |
| `frontend/src/components/invoice/SavedInvoices.tsx` | `client/src/features/invoices/components/SavedInvoices.tsx` | Move + import update | Feature-based `invoices` module |
| `frontend/src/components/invoice/TemplateSelector.tsx` | `client/src/features/invoices/components/TemplateSelector.tsx` | Move + import update | Feature-based `invoices` module |
| `frontend/src/components/modals/EmailModal.tsx` | `client/src/features/invoices/components/EmailModal.tsx` | Move + import update | Domain-specific modal owned by `invoices` feature |
| `frontend/src/hooks/useInvoices.ts` | `client/src/features/invoices/hooks/useInvoices.ts` | Move + import update | Feature-based `invoices` module |
| `frontend/src/services/invoiceService.ts` | `client/src/features/invoices/services/invoiceService.ts` | Move + import update | Feature-based `invoices` module |
| `frontend/src/utils/invoice.ts` | `client/src/features/invoices/utils/invoice.ts` | Move + import update | Feature-based `invoices` module |
| `frontend/src/utils/pdf.ts` | `client/src/features/invoices/utils/pdf.ts` | Move | Feature-based `invoices` module |
| `frontend/src/components/layout/Header.tsx` | `client/src/layouts/Header.tsx` | Move + import update | Shared layout component |
| `frontend/src/App.tsx` | `client/src/App.tsx` | Move + import update | Updated imports to new feature/layout paths |
| `frontend/src/components/common/` (empty) | — | Removed | Unused empty placeholder directory |
| `frontend/src/components/`, `frontend/src/utils/` (empty after move) | — | Removed | Empty directories after migration |

### Server Internal Restructuring (`server/src/`)
| Original File Path | New File Path | Change Type | Reason |
| --- | --- | --- | --- |
| `backend/src/middleware/authMiddleware.ts` | `server/src/middlewares/authMiddleware.ts` | Move | Consistent plural naming (`middlewares/`) |
| `backend/src/middleware/errorHandler.ts` | `server/src/middlewares/errorHandler.ts` | Move + extend | Handle typed `HttpError` cleanly |
| `backend/src/index.ts` | `server/src/app.ts` + `server/src/server.ts` | Split | Separate Express app creation from DB/HTTP bootstrap |
| — | `server/src/utils/httpError.ts` | Created | Typed HTTP error class for service/validator layers |
| — | `server/src/validators/authValidator.ts` | Created | Extracted input validation from `authController.ts` |
| — | `server/src/validators/invoiceValidator.ts` | Created | Extracted ObjectId validation from `invoiceController.ts` |
| — | `server/src/services/authService.ts` | Created | Extracted auth business logic from `authController.ts` |
| — | `server/src/services/invoiceService.ts` | Created | Extracted invoice business logic & PDF handling from `invoiceController.ts` |
| `backend/src/controllers/authController.ts` | `server/src/controllers/authController.ts` | Modified | Simplified to thin HTTP layer delegating to validators & services |
| `backend/src/controllers/invoiceController.ts` | `server/src/controllers/invoiceController.ts` | Modified | Simplified to thin HTTP layer delegating to validators & services |
| `backend/src/routes/auth.ts` | `server/src/routes/auth.ts` | Modified | Updated middleware import path (`../middlewares/`) |
| `backend/src/routes/invoice.ts` | `server/src/routes/invoice.ts` | Modified | Updated middleware import path (`../middlewares/`) |
| — | `server/uploads/.gitkeep` | Created | Track empty `uploads/` folder while ignoring runtime PDFs |

## 4. Files Created
- Root: `package.json`, `package-lock.json`
- Server: `server/src/app.ts`, `server/src/server.ts`, `server/src/utils/httpError.ts`, `server/src/validators/authValidator.ts`, `server/src/validators/invoiceValidator.ts`, `server/src/services/authService.ts`, `server/src/services/invoiceService.ts`, `server/uploads/.gitkeep`
- Documentation: `docs/PROJECT_OVERVIEW.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md`, `docs/API_REFERENCE.md`, `docs/FEATURE_DOCUMENTATION.md`, `docs/BUSINESS_LOGIC.md`, `docs/DEVELOPMENT_SETUP.md`, `docs/RESTRUCTURING_REPORT.md`, `docs/AI_PROJECT_CONTEXT.md`

## 5. Configuration Changes
- Root `package.json`: Added scripts `dev`, `dev:client`, `dev:server`, `build`, `build:client`, `build:server`, `typecheck`, `typecheck:client`, `typecheck:server`, `install:all`.
- Root `.gitignore`: Centralized ignore rules covering `node_modules/`, `dist/`, `build/`, private `.env*` (keeping `.env.example` trackable), logs, caches, `server/uploads/*` (keeping `.gitkeep`), and OS/editor files.
- `server/package.json`: Updated `main` to `dist/server.js` and `start` to `node dist/server.js`.
- `server/nodemon.json`: Updated `exec` to `ts-node ./src/server.ts`.
- `server/README.md` and root `README.md`: Updated to reflect final structure and commands.

## 6. Dependencies Added / Removed
- **Root `package.json` (added):** `concurrently` `^9.1.2` (`devDependencies`) for cross-platform simultaneous client + server `npm run dev`.
- **Client `package.json`:** No changes during this restructuring phase.
- **Server `package.json`:** No changes during this restructuring phase.

## 7. Baseline vs Final Verification Results
| Check | Baseline (`frontend/` & `backend/`) | Final (`client/` & `server/`) |
| --- | --- | --- |
| Client TypeScript (`tsc --noEmit`) | Pass (`0` errors) | Pass (`0` errors) via `npm run typecheck:client` |
| Client Production Build (`vite build`) | Pass (`dist/assets/index-seEvSR4x.js`) | Pass (`dist/assets/index-Cs4NYZ3m.js`, 2.09s) via `npm run build:client` |
| Server TypeScript (`tsc --noEmit`) | Pass (`0` errors) | Pass (`0` errors) via `npm run typecheck:server` |
| Server Production Build (`tsc`) | Pass (`0` errors) | Pass (`0` errors) via `npm run build:server` |
| Server CLI (`npm --prefix server run list-users`) | Not run in phase baseline | Pass (connected to MongoDB, returned accounts) |
| API Smoke Test (`node dist/server.js` on port `5055`) | Verified in prior turn on `dist/index.js` | **All 16 checks passed** (`/health`, signup validation/normalization/409, login 401/200, `/auth/me` 401/200, `change-password`, invalid ObjectId 400, invoice create w/ `taxRate: 0`, list, authenticated PDF `%PDF`, update recalculation, delete, PDF cleanup) |

### Checks Not Executed
- **Interactive browser E2E testing:** Client UI interactions (login, form editing, template switching, client-side `jsPDF` download, `EmailModal` `mailto:`) were not driven in a live browser during this turn.
- **Automated unit/integration test suite & linter:** None are configured in the repository.
- **Root `npm run dev` live run:** Not left running because earlier orphaned dev processes were already occupying ports `3000`/`5000`.

## 8. Pre-existing & Remaining Issues
- **Empty root `src/` folder:** Locked on disk by an older running Vite/esbuild process from before the directory move. Once that process is stopped, empty `src/` can be deleted.
- **`server/.env` tracked in Git:** Historically tracked (`git ls-files server/.env`). Should be untracked (`git rm --cached server/.env`) before committing real secrets.
- **Missing automated tests & linter (ESLint/Prettier/Vitest/Jest).**
- **CDN runtime dependency** for Tailwind CSS, Poppins font, and `jsPDF` in `client/index.html`.
- **No SMTP email service** for automated invoice emailing or email-based password reset.
- **No UI for `PUT /auth/change-password` or `GET /invoice/:id/download`.**
- **No DB-level unique compound index** on `(user, invoiceNumber)`.
- **Rounding inconsistency edge case:** Client `calculateTotals` uses raw floats before `.toFixed(2)` display, while server rounds `taxAmount` and `amount` to 2 decimals.

## 9. Recommended Future Improvements
1. Stop old dev processes, remove empty root `src/`, and untrack `server/.env` from git history/index.
2. Add Vitest (client) and Jest/Supertest (server, using exported `createApp()` from `server/src/app.ts`) plus ESLint.
3. Bundle Tailwind CSS and `jsPDF` via npm instead of external CDNs.
4. Add a Settings modal wired to `PUT /auth/change-password`.
5. Add pagination/search/sorting to `SavedInvoices` and a button for JSON export.
6. Replace base64 image storage in MongoDB/localStorage with cloud object storage (e.g., S3/Cloudinary) if scaling beyond small usage.
7. Integrate an email provider (e.g., Resend/Nodemailer) for invoice sending and token-based password reset.
