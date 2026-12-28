# Documented V1 baseline — do not confuse with V2
Source: the nine user-supplied existing docs (28 Dec 2026 context): docs/AI_PROJECT_CONTEXT.md, API_REFERENCE.md, ARCHITECTURE.md, BUSINESS_LOGIC.md, DATABASE_SCHEMA.md, DEVELOPMENT_SETUP.md, FEATURE_DOCUMENTATION.md, PROJECT_OVERVIEW.md and RESTRUCTURING_REPORT.md. These describe the prior restructuring; source code has not been inspected by the author of this pack. Verify against current repository.

## Current facts reported by Antigravity
- Root client/, server/, docs/, independent package.json/lockfiles, concurrently root orchestration. React 19, Vite 6, TypeScript strict, Express 4, Mongoose 7, bcryptjs, jsonwebtoken. Tailwind and jsPDF CDN, html2canvas, Puppeteer.
- Client entry client/src/main.tsx -> App.tsx. Feature auth and invoices; no React Router, global store or real page routing. AppView creator/saved. LocalStorage stores JWT, user and per-email branding/theme. Known draft isolation invariant: changing branding does not reset draft.
- Server createApp() in server/src/app.ts; server.ts connects DB and listens. Routes/controllers/services/models/validators/middlewares/utils/config. Central API fetch client, error handling and CORS.
- Only users and invoices collections. users: _id, name, email unique, passwordHash, timestamps. invoices: _id, user ref, invoiceNumber, companyName, companyLogo, signature, customerName, customerAddress, items[{name, quantity, price}], taxRate, taxAmount, amount, date, fileLink, timestamps. No customer or item master, role, tenant, payments or other document type.
- V1 server determines total: subtotal = sum(qty * price); tax = subtotal * rate/100 rounded to two decimals; total = subtotal + tax rounded. Client floating point display may differ by one paisa. V1 client next number scans saved invoice trailing digits; duplicate overwrite prompts, no DB uniqueness. This is legacy logic, NOT the V2 GST engine.
- API: GET /, GET /health, POST /auth/signup, POST /auth/login, GET /auth/me, PUT /auth/change-password, POST /invoice/create, GET /invoice/all, GET/PUT/DELETE /invoice/:id, GET /invoice/:id/pdf, GET /invoice/:id/download. All invoice routes check owner. JWT currently accepts Bearer and query token, expires 7d.
- Five selectable preview templates (Modern, Clean, Professional, Creative, Minimalist), server PDF separately renders escaped HTML through Puppeteer. Server writes invoice PDF to uploads on create/update; regenerates missing file. Client uses canvas screenshot fitted onto a single A4 page. Email is mailto/manual attach. No native WhatsApp capability verified.
- Antigravity report: client/server strict typecheck and build passed; 16 API smoke checks passed (including PDF and CRUD) and CLI DB connectivity. Not independently re-run. No browser E2E, linter, automated test suite; root dev not tested live due to ports occupied.

## Existing implementation anchors
| Area | Check first |
|---|---|
| App orchestration | client/src/App.tsx, layouts/Header.tsx |
| Auth | client/src/features/auth/{components/Login.tsx,hooks/useAuth.ts,services/authService.ts}; server/src/{routes/auth.ts,controllers/authController.ts,services/authService.ts,validators/authValidator.ts,middlewares/authMiddleware.ts,models/User.ts} |
| API transport | client/src/services/api.ts (apiRequest, apiFetchBlob, ApiError); server/src/app.ts, config/env.ts, middlewares/errorHandler.ts |
| Invoice UI | client/src/features/invoices/components/{InvoiceForm,InvoicePreview,SavedInvoices,TemplateSelector,EmailModal}.tsx |
| Invoice state | client/src/features/invoices/hooks/useInvoices.ts, services/invoiceService.ts, utils/invoice.ts (calculateTotals, getNextInvoiceNumber, createInitialInvoice) |
| Server invoice domain | server/src/{routes/invoice.ts,controllers/invoiceController.ts,services/invoiceService.ts,models/Invoice.ts,validators/invoiceValidator.ts,utils/invoice.ts} |
| PDF | server/src/utils/pdf.ts (generateInvoicePdf, resolveExecutablePath, escapeHtml); client/src/features/invoices/utils/pdf.ts |
| Persistence | client/src/hooks/useLocalStorage.ts, client/src/constants/index.ts; server/src/config/db.ts |
| Startup | server/src/server.ts; nodemon.json; root package scripts |

## Intentional V2 deviations (implement only at approved gate)
| V1 | V2 target |
|---|---|
| Public signup | Disabled UI AND server; admin-provisioned accounts |
| User-only ownership | Verify current user + role + active business; businessId scoping |
| Query JWT and browser token persistence | Review hardened session design; remove URL token route loopholes |
| Client-selected template / local branding | Admin-assigned version; authoritative company data |
| Invoice-only, single tax rate | Invoice/quotation/challan domain, verified tax engine |
| Persist generated PDF | Memory/stream on demand; no automatic PDF during save |
| Number overwrite by matching string | Atomic numbering + idempotency; do not overwrite by number |
| Single-page screenshot | Readable canonical paginated document |
| Creator/saved views | Real routes, desktop/mobile shell, dedicated detail/history |
| Email handoff | Optional direct HTTP email provider, clearly labeled fallback |
| Unbounded list | Indexed, paginated, scoped list |

## First audit concerns
Check whether server/.env remains tracked (do not display secrets; untracking does not erase old commits; rotate exposed credentials with owner approval); verify query auth, production CORS/proxy/secret defaults, rate limits, stale process locks, dependency/CDN risk, browser testing and existing records. Do not delete uploads or invoices in Phase 0. Legacy preservation takes precedence over premature cleanup.
