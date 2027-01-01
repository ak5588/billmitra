# BillMitra – Simplifying Billing for Every Business

Full-stack invoice generator built with **React + TypeScript + Vite** (`client/`) and **Express + TypeScript + MongoDB** (`server/`).

## Major Features (Current State)
- **BillMitra V2 Phase 1 Auth Foundation:** HttpOnly cookie-based JWT sessions (`/api/v2/auth/*`), DB-backed role/status/revocation (`authVersion`), disabled public signup, CSRF/Origin guards, Helmet, and auth rate limiting
- **BillMitra V2 Phase 2 Admin & Tenant Isolation:** Super Admin business provisioning (standalone-safe idempotent + orphan-owner recovery), company profile config, visibility control, suspension/reactivation, password reset, `sharp`-compressed MongoDB branding assets, activity logs, read-only owner company profile, and strict business tenant isolation
- **BillMitra V2 Phase 3 Frontend Shell & Design System:** React Router v7 protected routes with lazy loading, locally bundled Tailwind CSS v4 & Poppins fonts (zero styling/font CDN dependency), Navy/Blue light/dark/system themes, collapsible desktop sidebar, mobile drawer, contextual bottom nav, and reusable accessible UI primitives
- **BillMitra V2 Phase 4 Master Data (`customers`, unified `items`):** Tenant-isolated Customer Master (structured billing/shipping addresses, advisory duplicate warning & confirmation, archive/restore only) and unified Products, Services & Job Work Catalog (optional case-insensitive unique code, unit suggestions + custom units, exact `Decimal128` default rate up to 4 decimals, optional leading-zero HSN/SAC, `F2`/`Esc` shortcuts, no `DELETE` routes)
- **BillMitra V2 Phase 5 Unified Document Engine (`documents`, `document_sequences`):** Server-authoritative `decimal.js` `INR_LINE_V1` calculator (integer paise totals, GST excl/incl + non-GST, item-level discounts, `CGST`/`SGST`/`UTGST`/`IGST`), Indian FY (`Asia/Kolkata`) numbering w/ admin prefix & starting-number config, independent historical snapshots, standalone-safe 5-stage recoverable issuance behind independent `realIssuanceEnabled: false` gate (`503 REAL_ISSUANCE_DISABLED`), optional item tax defaults & admin tax config UI
- **BillMitra V2 Phase 6 Template System & PDF Engine (`templates`):** Two unified template creation paths (validated declarative JSON imported/edited in Super Admin portal + static developer TypeScript code renderers such as `industrial-invoice@v1`), immutable published versions, retirement preserving existing assignments & historical resolution, synthetic-only dummy-data PDF previews (`pdfmake@0.3.16`, bundled Apache-2.0 Roboto `.ttf`, SSRF/LFI locked, zero persistent PDF storage), Super Admin template management & business assignment UI. **Real GST invoicing remains blocked (`realIssuanceEnabled: false`).**
- **BillMitra V2 Phase 7 Invoice Editor, Draft Management & Shared PDF.js Viewer:** Owner-only `/invoices` workspace (`client/src/features/invoice-drafts/`) with desktop table + mobile editable cards sharing one server-authoritative calculation contract (`INR_LINE_V1`), customer/item autocomplete + quick-create modals, keyboard shortcuts (`F2`, `Esc`, `Alt+C`, `Alt+I`, `Enter`), explicit idempotent draft save/duplicate/delete, on-demand draft PDF preview (`DRAFT — NOT ISSUED` on every page), and shared lazy-loaded local `pdfjs-dist` viewer replacing native iframes in both Admin Template Preview and Invoice Draft Preview. **`realIssuanceEnabled: false` remains server-enforced.**
- **BillMitra V2 Phase 8–10.1 Quotations, Delivery Challans, History, Document Actions & Isolated Sandbox Completion:** Quotation & Delivery Challan editors/previews with `createBrowserRouter` unsaved-changes blocking, unified searchable `/documents/history` & read-only historical PDF rendering, shared `client/src/features/document-actions/` (native A4 PDF printing, safe standardized downloads, WhatsApp & Email sharing via Web Share Level 2 + manual fallback with draft confirmation gate, `Alt+P`/`Alt+D`), and shared `client/src/features/document-completion/` (`Complete Invoice / Quotation / Challan`, `DocumentCompletionDialog`, `Ctrl+Enter` vs `F2`, global master lock + 4 independent issuance flags, isolated loopback `billmitra_sandbox` via `npm run sandbox:setup` / `npm run sandbox:dev` with `TINV`/`TQT`/`TDC`, `TEST-` filenames, red `TEST DOCUMENT` watermark on every page, and mocked share handoffs). **Normal dev & production `realIssuanceEnabled: false` remains strictly enforced across all 4 categories.**
- **Legacy V1 Invoice Module:** Source preserved on disk; routes return `403 LEGACY_MODULE_DISABLED` pending approved V2 document engine phases
- Interactive local CLI scripts (`bootstrap:admin`, `list-users`, `reset-password`) with 15-character minimum password policy

## Technology Stack
- **Client (`client/`):** React 19, TypeScript (`strict`), Vite 6, React Router v7, Tailwind CSS v4 (`@tailwindcss/vite`), `@fontsource/poppins`, `pdfjs-dist` (`6.5.438`, lazy local worker), `html2canvas`, legacy jsPDF (CDN)
- **Server (`server/`):** Express 4, TypeScript (`strict`), Mongoose 7 / MongoDB, `decimal.js`, `pdfmake` (`0.3.16`), `sharp`, `bcryptjs`, `jsonwebtoken`, `helmet`, `express-rate-limit`, Puppeteer (legacy)
- **Root orchestration:** npm scripts + `concurrently`

## Project Structure

```text
Billmitra/
├── client/                  # React + TypeScript + Vite frontend
│   ├── src/
│   │   ├── constants/       # Storage keys & invoice template definitions
│   │   ├── features/
│   │   │   ├── auth/        # Login, useAuth, authService
│   │   │   └── invoices/    # Form, Preview, SavedInvoices, TemplateSelector, EmailModal, hooks, services, utils
│   │   ├── hooks/           # Shared useLocalStorage hook
│   │   ├── layouts/         # Responsive Header
│   │   ├── services/        # Centralized fetch API client
│   │   ├── types/           # Shared TypeScript interfaces
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── vite-env.d.ts
│   ├── .env.example
│   ├── index.html
│   ├── metadata.json
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── server/                  # Express + TypeScript + MongoDB backend
│   ├── src/
│   │   ├── config/          # Environment validation & MongoDB connection
│   │   ├── controllers/     # Thin HTTP handlers
│   │   ├── middlewares/     # JWT auth & centralized error handler
│   │   ├── models/          # Mongoose User & Invoice schemas
│   │   ├── routes/          # Express route definitions
│   │   ├── scripts/         # Local CLI recovery scripts
│   │   ├── services/        # Business logic & DB operations
│   │   ├── utils/           # HttpError, invoice helpers, Puppeteer PDF generator
│   │   ├── validators/      # Input & ObjectId validation
│   │   ├── app.ts           # Express app factory
│   │   └── server.ts        # DB connection & HTTP server bootstrap
│   ├── uploads/             # Generated invoice PDFs (gitignored)
│   ├── .env.example
│   ├── nodemon.json
│   ├── package.json
│   ├── README.md
│   └── tsconfig.json
├── docs/                    # Comprehensive project documentation
├── .gitignore
├── package.json
├── package-lock.json
└── README.md
```

## Quick Start

### 1. Install Dependencies
```powershell
npm run install:all
```

### 2. Configure Environment Variables
- **Client:** copy `client/.env.example` to `client/.env.local` and set `VITE_API_URL` (default: `http://localhost:5000`).
- **Server:** copy `server/.env.example` to `server/.env` and configure `MONGO_URI`, `JWT_SECRET`, `PORT`, and `CLIENT_URL`.

> Never commit private `.env` or `.env.local` files containing real credentials.

### 3. Start MongoDB & Run Development Servers
Make sure MongoDB is running, then from the project root:
```powershell
npm run dev
```
- Client: `http://localhost:3000`
- Server: `http://localhost:5000`

Individual commands:
```powershell
npm run dev:client
npm run dev:server
```

## Build & Typecheck Commands
```powershell
npm run typecheck          # Type-check client and server
npm run typecheck:client
npm run typecheck:server

npm run build              # Production build for client and server
npm run build:client
npm run build:server
```

## Super Admin Bootstrap & Account Recovery Scripts
Run interactively from `server/` (passwords are hidden and never passed as CLI arguments; minimum 15 characters, max 72 UTF-8 bytes):
```powershell
cd server
npm run bootstrap:admin   # Create the single Super Admin account
npm run seed:templates    # Explicitly seed starter draft templates (no auto-assign)
npm run list-users        # List account emails
npm run reset-password    # Interactively reset password & revoke all sessions
```

## Automated Tests
```powershell
npm --prefix server test  # Runs node:test + Supertest against an isolated local test DB
```

## Documentation
- [Project Overview](docs/PROJECT_OVERVIEW.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [API Reference](docs/API_REFERENCE.md)
- [Feature Documentation](docs/FEATURE_DOCUMENTATION.md)
- [Business Logic](docs/BUSINESS_LOGIC.md)
- [Development Setup](docs/DEVELOPMENT_SETUP.md)
- [Restructuring Report](docs/RESTRUCTURING_REPORT.md)
- [AI Project Context](docs/AI_PROJECT_CONTEXT.md)
