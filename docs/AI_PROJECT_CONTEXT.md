# BillMitra — AI Project Context

This file is a **self-contained technical reference** for external AI assistants (ChatGPT, Claude, Gemini, etc.) working on BillMitra without direct repository access. It describes the exact final codebase without secrets, tokens, or real user data.

---

## 1. Project Identity & Domain
- **Name:** BillMitra (*"Simplifying Billing for Every Business."*)
- **Domain:** Web-based invoicing / billing SaaS-style MVP for freelancers, consultants, and small businesses.
- **Currency:** Indian Rupee (`₹`, hardcoded).
- **Maturity:** Functional MVP — clean modular structure and strict TypeScript on both client and server, ready for local use and controlled demos; lacks automated test suite, linter, SMTP email service, and bundled CSS/jsPDF.

## 2. Technology Stack & Versions
- **Root:** Node.js (v18+, tested v22.20.0), npm (v10.9.3), `concurrently ^9.1.2`.
- **Client (`client/`):** React `^19.2.0`, React DOM `^19.2.0`, TypeScript `~5.8.2` (`strict: true`), Vite `^6.2.0`, `@vitejs/plugin-react ^5.0.0`, `html2canvas ^1.4.1`, Tailwind CSS (CDN), `jsPDF 2.5.1` (CDN), Poppins font (Google Fonts).
- **Server (`server/`):** Express `^4.18.2`, TypeScript `^5.4.2` (`strict: true`), Mongoose `^7.4.0`, MongoDB, `bcryptjs ^2.4.3`, `jsonwebtoken ^9.0.0`, `cors ^2.8.5`, `dotenv ^16.3.1`, `puppeteer ^24.31.0`, `nodemon ^3.0.1`, `ts-node ^10.9.1`.

## 3. Final Directory Structure
```text
Billmitra/
├── client/
│   ├── src/
│   │   ├── constants/index.ts
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   │   ├── components/Login.tsx
│   │   │   │   ├── hooks/useAuth.ts
│   │   │   │   └── services/authService.ts
│   │   │   └── invoices/
│   │   │       ├── components/{EmailModal,InvoiceForm,InvoicePreview,SavedInvoices,TemplateSelector}.tsx
│   │   │       ├── hooks/useInvoices.ts
│   │   │       ├── services/invoiceService.ts
│   │   │       └── utils/{invoice,pdf}.ts
│   │   ├── hooks/useLocalStorage.ts
│   │   ├── layouts/Header.tsx
│   │   ├── services/api.ts
│   │   ├── types/index.ts
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── vite-env.d.ts
│   ├── .env.example, .env.local (gitignored), index.html, metadata.json
│   └── package.json, package-lock.json, tsconfig.json, vite.config.ts
├── server/
│   ├── src/
│   │   ├── config/{db,env}.ts
│   │   ├── controllers/{authController,invoiceController}.ts
│   │   ├── middlewares/{authMiddleware,errorHandler}.ts
│   │   ├── models/{Invoice,User}.ts
│   │   ├── routes/{auth,invoice}.ts
│   │   ├── scripts/{listUsers,resetPassword}.ts
│   │   ├── services/{authService,invoiceService}.ts
│   │   ├── utils/{httpError,invoice,pdf}.ts
│   │   ├── validators/{authValidator,invoiceValidator}.ts
│   │   ├── app.ts
│   │   └── server.ts
│   ├── uploads/.gitkeep (runtime PDFs gitignored)
│   └── .env (private), .env.example, nodemon.json, package.json, package-lock.json, README.md, tsconfig.json
├── docs/ (9 documentation files)
├── .gitignore
├── package.json, package-lock.json
└── README.md
```

## 4. Client Architecture
- **Entry point:** `client/index.html` → `client/src/main.tsx` → `client/src/App.tsx`.
- **Pattern:** Feature-based folders (`features/auth`, `features/invoices`) with shared `services/api.ts`, `hooks/useLocalStorage.ts`, `layouts/Header.tsx`, `constants/`, and `types/`.
- **State management:** Native React hooks only (`useState`, `useEffect`, `useCallback`, `useMemo`, `useRef`). No Redux/Zustand/React Router. Views switch via `AppView = 'creator' | 'saved'`.
- **API layer:** `client/src/services/api.ts` wraps `fetch` with base URL (`VITE_API_URL || 'http://localhost:5000'`), `AbortController` timeout (15s default), automatic `Authorization: Bearer <token>`, and typed `ApiError(message, status)`.
- **Browser persistence:** `billmitra_token` and `billmitra_current_user` in `localStorage`. Per-user branding/theme keys: `<email>_billmitra_{logo,signature,company_name,theme}`. `useLocalStorage` accepts `null` key to avoid writing `null_*` before login and catches `QuotaExceededError`.

## 5. Server Architecture
- **Entry points:** `server/src/server.ts` connects to MongoDB and listens on `env.port` (default `5000`); `server/src/app.ts` exports `createApp()` (Express instance, `trust proxy = 1`, JSON body limit `10mb`, dynamic CORS from `env.allowedOrigins`, routes, 404, `errorHandler`).
- **Request pipeline:** `Routes → authMiddleware → Controllers → Validators / Services → Models (MongoDB) / Puppeteer PDF → Response`. Errors flow to `middlewares/errorHandler.ts` via `next(err)`.

## 6. Database Schema (MongoDB / Mongoose)
- **`users` (`User`):**
  - `_id: ObjectId`, `name: string (trimmed, default '')`, `email: string (required, unique, lowercase, trimmed)`, `passwordHash: string (required, bcrypt 10 rounds)`, `createdAt`, `updatedAt`.
- **`invoices` (`Invoice`):**
  - `_id: ObjectId`, `user: ObjectId (required, indexed, ref 'User')`, `invoiceNumber: string (trimmed)`, `companyName: string (trimmed)`, `companyLogo?: string`, `signature?: string`, `customerName: string (trimmed)`, `customerAddress: string`, `items: LineItem[] ({ name, quantity >= 0, price >= 0 }, _id: false)`, `taxRate: number (>= 0)`, `amount: number (>= 0)`, `taxAmount: number (>= 0)`, `date: string (YYYY-MM-DD)`, `fileLink?: string`, `createdAt`, `updatedAt`.
- **No unique compound index** on `(user, invoiceNumber)`. No separate customer/product/payment collections.

## 7. API Endpoints Summary
| Method & Path | Auth | Request | Success Response |
| --- | --- | --- | --- |
| `GET /` | No | — | `200 { message: 'BillMitra API Running' }` |
| `GET /health` | No | — | `200 { status: 'ok', timestamp }` |
| `POST /auth/signup` | No | `{ name?, email, password (>=6) }` | `201 { token, user }` |
| `POST /auth/login` | No | `{ email, password }` | `200 { token, user }` |
| `GET /auth/me` | JWT | — | `200 { user }` |
| `PUT /auth/change-password` | JWT | `{ currentPassword, newPassword (>=6) }` | `200 { message }` |
| `POST /invoice/create` | JWT | Invoice payload | `201 Invoice` |
| `GET /invoice/all` | JWT | — | `200 Invoice[]` (sorted `createdAt: -1`) |
| `GET /invoice/:id` | JWT + Owner | — | `200 Invoice` |
| `PUT /invoice/:id` | JWT + Owner | Partial/full Invoice payload | `200 Invoice` |
| `DELETE /invoice/:id` | JWT + Owner | — | `200 { message: 'Invoice deleted.' }` (+ unlinks PDF) |
| `GET /invoice/:id/pdf` | JWT + Owner | — | `200 application/pdf` (regenerates if missing) |
| `GET /invoice/:id/download` | JWT + Owner | — | `200 application/json` attachment |

JWTs expire in `7d`, carry `{ id, email }`, and are accepted via `Authorization: Bearer <token>` or `?token=<token>`.

## 8. Module Mapping Table
| Module | Client Files | Server Files | API Endpoints | Database Models | Status |
| --- | --- | --- | --- | --- | --- |
| Auth & Session | `features/auth/{components/Login,hooks/useAuth,services/authService}.ts(x)`, `services/api.ts` | `routes/auth.ts`, `controllers/authController.ts`, `services/authService.ts`, `validators/authValidator.ts`, `middlewares/authMiddleware.ts`, `scripts/{listUsers,resetPassword}.ts` | `/auth/signup`, `/auth/login`, `/auth/me`, `/auth/change-password` | `User` | Complete (no SMTP reset or change-password UI) |
| Invoice Creator & Preview | `App.tsx`, `features/invoices/components/{InvoiceForm,InvoicePreview,TemplateSelector}.tsx`, `features/invoices/utils/invoice.ts`, `constants/index.ts` | — | — | — (branding in `localStorage`) | Complete |
| Invoice Persistence | `features/invoices/{hooks/useInvoices,services/invoiceService}.ts`, `features/invoices/components/SavedInvoices.tsx` | `routes/invoice.ts`, `controllers/invoiceController.ts`, `services/invoiceService.ts`, `validators/invoiceValidator.ts`, `utils/invoice.ts` | `/invoice/create`, `/invoice/all`, `/invoice/:id`, `/invoice/:id/download` | `Invoice` | Complete (JSON export API has no UI) |
| PDF Export (Client & Server) | `features/invoices/utils/pdf.ts` | `utils/pdf.ts`, `services/invoiceService.ts` | `/invoice/:id/pdf` | `Invoice` | Complete |
| Email Handoff | `features/invoices/components/EmailModal.tsx`, `App.tsx` | — | — | — | Complete (`mailto:` + manual attach) |
| Layout & Theme | `layouts/Header.tsx`, `hooks/useLocalStorage.ts`, `App.tsx` | — | — | — | Complete |

## 9. Critical File Reference Table
| File Path | Responsibility | Important Functions | Dependencies |
| --- | --- | --- | --- |
| `client/src/App.tsx` | Top-level state orchestration & view switching | `App`, `handleSaveInvoice`, `handleNewInvoice`, `handleGeneratePdf`, `handleSendEmail` | `useAuth`, `useInvoices`, `useLocalStorage`, feature components |
| `client/src/services/api.ts` | Fetch wrapper with timeout & auth header | `apiRequest`, `apiFetchBlob`, `ApiError` | `STORAGE_KEYS`, `VITE_API_URL` |
| `client/src/features/auth/hooks/useAuth.ts` | Session management & token verification | `useAuth`, `login`, `signup`, `logout`, `clearSession` | `authService`, `ApiError`, `localStorage` |
| `client/src/features/invoices/hooks/useInvoices.ts` | Invoice CRUD & duplicate overwrite confirmation | `useInvoices`, `saveInvoice`, `deleteInvoice`, `downloadInvoicePdf` | `invoiceService`, `ApiError` |
| `client/src/features/invoices/utils/invoice.ts` | Client calculations & numbering | `calculateTotals`, `getNextInvoiceNumber`, `createInitialInvoice` | `types` |
| `client/src/features/invoices/utils/pdf.ts` | Client DOM-to-PDF export | `generateInvoicePdfFromElement` | `html2canvas`, CDN `window.jspdf` |
| `server/src/app.ts` | Express middleware, CORS, routing | `createApp` | `cors`, `env`, `errorHandler`, routes |
| `server/src/server.ts` | DB connect + HTTP listen | `startServer` | `connectDB`, `createApp`, `env` |
| `server/src/config/env.ts` | Env validation & CORS allowlist | `env` | `dotenv` |
| `server/src/services/authService.ts` | Auth logic, hashing, JWT | `registerUser`, `authenticateUser`, `getUserProfile`, `updateUserPassword` | `User`, `bcryptjs`, `jsonwebtoken`, `env` |
| `server/src/services/invoiceService.ts` | Invoice CRUD, ownership, PDF lifecycle | `createInvoiceForUser`, `updateInvoiceForUser`, `deleteInvoiceForUser`, `ensureInvoicePdfFile`, `getInvoiceJsonExport` | `Invoice`, `utils/invoice`, `utils/pdf` |
| `server/src/utils/invoice.ts` | Sanitization & server-side math | `sanitizeItems`, `calculateInvoiceTotals`, `sanitizeInvoicePayload` | `ILineItem` |
| `server/src/utils/pdf.ts` | Escaped HTML + Puppeteer PDF renderer | `generateInvoicePdf`, `resolveExecutablePath`, `escapeHtml` | `puppeteer`, `fs`, `path` |
| `server/src/middlewares/authMiddleware.ts` | JWT authentication guard | `authMiddleware` | `jsonwebtoken`, `env` |
| `server/src/middlewares/errorHandler.ts` | Central error-to-HTTP mapper | `errorHandler` | `HttpError` |

## 10. Core Business Logic & Invariants to Preserve
- **Calculations:** `subtotal = sum(qty * price)`, `taxAmount = subtotal * taxRate / 100`, `total = subtotal + taxAmount`. Server is authoritative and always recomputes on `create`/`update` (rounds `taxAmount` and `amount` to 2 decimals).
- **Invoice numbering:** Next number scans trailing digits via `/(\d+)$/` and pads to 3 digits (`INV-001`).
- **Draft isolation invariant:** `App.tsx` tracks `prevUserRef` so editing `companyName`, `companyLogo`, or `signature` NEVER resets the active invoice draft or re-fetches `/invoice/all`.
- **Ownership invariant:** Every `/invoice/:id*` operation verifies `invoice.user.toString() === req.userId` (`403` otherwise) and `ObjectId.isValid(id)` (`400` otherwise).
- **Session invariant:** `useAuth` only clears stored credentials on HTTP `401` (not transient network failures).
- **PDF security invariants:** `server/src/utils/pdf.ts` escapes all HTML fields and embeds only `data:image/` URLs.

## 11. Feature Status Table
| Feature | Implementation Status | Known Issues | Dependencies |
| --- | --- | --- | --- |
| Signup / Login / Logout | Complete | No rate limiting or email verification | MongoDB, `bcryptjs`, `jsonwebtoken` |
| Session check (`/auth/me`) | Complete | None | `authMiddleware` |
| Change password | Partial (API only) | No client UI form | `PUT /auth/change-password` |
| Forgot password | Partial (local CLI only) | No SMTP/token email reset flow | `server/src/scripts/resetPassword.ts` |
| Invoice editor & 5 templates | Complete | Currency hardcoded to `₹` | `INVOICE_TEMPLATES` |
| Save / Load / Delete invoices | Complete | No DB unique index on `(user, invoiceNumber)`; no pagination/search | MongoDB `invoices` |
| Client PDF download | Complete | Requires jsPDF CDN; single-page scaling | `html2canvas`, CDN `jsPDF` |
| Server PDF download | Complete | Requires Chrome/Edge or Puppeteer Chromium on host; ephemeral disk on Render | `puppeteer`, `server/uploads/` |
| JSON invoice export | Partial (API only) | No client UI button | `GET /invoice/:id/download` |
| Email invoice | Complete (`mailto:`) | Manual PDF attachment required | Client PDF export |
| Dark mode & responsive UI | Complete | State-based routing (no URL paths) | Tailwind CDN |

## 12. Technical Debt Table
| Issue | Affected Files | Severity | Impact | Recommended Solution |
| --- | --- | --- | --- | --- |
| `server/.env` tracked in git | `server/.env` | High | Risk of accidentally committing secrets | `git rm --cached server/.env` and keep only `.env.example` tracked |
| No automated tests / linter | Whole workspace | Medium | Refactors require manual/script verification | Add Vitest (client), Supertest/Jest (server via `createApp()`), and ESLint |
| External CDN deps (Tailwind, jsPDF, fonts) | `client/index.html` | Medium | Offline/blocked CDN breaks styling & client PDF | Bundle Tailwind CSS and `jspdf` via npm |
| No rate limiting / security headers | `server/src/app.ts` | Medium | Auth endpoints exposed to brute force | Add `helmet` and `express-rate-limit` |
| Base64 images in DB/localStorage | `InvoiceForm.tsx`, `models/Invoice.ts` | Low–Medium | Bloats DB documents & localStorage quota | Move uploads to object storage (S3/Cloudinary) |
| No compound unique index on invoice number | `server/src/models/Invoice.ts` | Low | Concurrent saves can duplicate `invoiceNumber` | Add optional unique index after checking legacy duplicates |
| Client/server rounding nuance | `utils/invoice.ts` (client vs server) | Low | Edge-case 1-paisa difference in preview vs saved | Round `taxAmount` and `amount` to 2 decimals on client too |
| Empty root `src/` locked by old dev process | `src/` | Low | Leftover empty directory | Stop old Vite process and delete empty `src/` |

## 13. Environment, Commands & Constraints
- **Root commands:** `npm run dev` (starts both via `concurrently`), `npm run dev:client`, `npm run dev:server`, `npm run build`, `npm run typecheck`, `npm run install:all`.
- **Env vars:** Client uses `VITE_API_URL` (`client/.env.local`). Server uses `MONGO_URI`, `JWT_SECRET`, `PORT`, `CLIENT_URL`, `NODE_ENV`, optional `PUPPETEER_EXECUTABLE_PATH` (`server/.env`).
- **Development constraints for future AI changes:**
  - Keep `client/` and `server/` independent (no npm workspaces/Nx/Turborepo unless explicitly requested).
  - Preserve API endpoints, Mongoose schema field names, and business calculation rules unless approved.
  - Never expose `.env` values or user credentials.
  - Do not remove `server/uploads/` or re-introduce static unauthenticated serving of PDFs.

## 14. Verification Status
- Verified on final structure:
  - `npm run typecheck` (client + server, `strict: true`): **PASS**
  - `npm run build` (client Vite + server `tsc`): **PASS**
  - `npm --prefix server run list-users`: **PASS**
  - 16-check API smoke test against `server/dist/server.js` (health, auth, password change, ObjectId validation, create/list/update/delete, authenticated PDF `%PDF` output, PDF cleanup): **PASS**
- Not verified: interactive browser UI tests (client `jsPDF` download, `EmailModal`, drag/resize responsive checks) and live `npm run dev` run (old processes occupied ports `3000`/`5000`).

## 15. Recommended Future Priorities
1. Untrack `server/.env` and stop old dev processes to clear empty root `src/`.
2. Add ESLint + automated tests (leveraging `createApp()`).
3. Bundle Tailwind CSS & `jsPDF` locally via npm.
4. Add UI for `PUT /auth/change-password` and `GET /invoice/:id/download`.
5. Add search/pagination in `SavedInvoices` and multi-page PDF support.
6. Integrate SMTP email service for automated invoice emailing and self-service password reset.
