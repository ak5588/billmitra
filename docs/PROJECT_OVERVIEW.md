# BillMitra — Project Overview

## 1. Project Name & Purpose
**BillMitra** (*"Simplifying Billing for Every Business"*) is a full-stack web-based invoice generator that enables small businesses, freelancers, and shopkeepers to create, customize, preview, sign, save, download as PDF, and email invoices from a responsive web interface.

## 2. Business Problem Solved
Small business owners and freelancers often rely on manual spreadsheets or document editors to generate invoices. BillMitra streamlines the workflow into a single browser-based tool that provides:
- Instant live invoice preview with five selectable templates.
- Automatic subtotal, tax, and grand total calculations.
- Company branding persistence (company name, logo, and e-signature per user in browser storage and persisted in MongoDB per invoice).
- Secure per-user invoice persistence in MongoDB with server-side PDF generation and download.

## 3. Target Users
- Freelancers and independent consultants.
- Small retail businesses and service providers.
- Solo founders needing quick GST/tax-rate-based INR (`₹`) invoices.

## 4. Technology Stack & Versions

### Root Workspace Orchestration
| Tool | Version | Purpose |
| --- | --- | --- |
| Node.js | 18+ (tested on 22.20.0) | Runtime |
| npm | 10.x | Package manager |
| `concurrently` | `^9.1.2` | Runs client and server dev servers simultaneously |

### Frontend (`client/`)
| Package | Version | Purpose |
| --- | --- | --- |
| React | `^19.2.0` | UI library |
| React DOM | `^19.2.0` | DOM rendering |
| TypeScript | `~5.8.2` | Static typing (`strict: true`) |
| Vite | `^6.2.0` | Dev server and bundler |
| `@vitejs/plugin-react` | `^5.0.0` | React Fast Refresh / JSX transform |
| `html2canvas` | `^1.4.1` | DOM-to-canvas rendering for client-side PDF export |
| Tailwind CSS | CDN (`cdn.tailwindcss.com`) | Utility-first styling + class-based dark mode |
| jsPDF | CDN (`2.5.1`) | Client-side PDF file assembly from canvas image |
| Google Fonts | Poppins | Typography |

### Backend (`server/`)
| Package | Version | Purpose |
| --- | --- | --- |
| Express | `^4.18.2` | HTTP framework & routing |
| TypeScript | `^5.4.2` | Static typing (`strict: true`) |
| Mongoose | `^7.4.0` | MongoDB ODM |
| MongoDB | Local or Atlas (`MONGO_URI`) | Persistent document database |
| `bcryptjs` | `^2.4.3` | Password hashing & verification |
| `jsonwebtoken` | `^9.0.0` | JWT issuance and verification |
| `cors` | `^2.8.5` | Cross-origin resource sharing |
| `dotenv` | `^16.3.1` | Environment variable loading |
| `puppeteer` | `^24.31.0` | Server-side HTML-to-PDF rendering |
| `nodemon` | `^3.0.1` | Development auto-reload |
| `ts-node` | `^10.9.1` | Direct TypeScript execution for dev & CLI scripts |

## 5. Existing Features
| Feature | Status | Summary |
| --- | --- | --- |
| User Registration & Login | Complete | Email/password signup & login with JWT, normalized lowercase emails, password visibility toggle, loading states, and error feedback |
| Session Restoration & Verification | Complete | Validates stored JWT against `GET /auth/me` on startup and clears session automatically on HTTP `401` |
| Authenticated Password Change (API) | Partial (API only) | `PUT /auth/change-password` exists on server; no UI form wired in client yet |
| Forgotten Password Recovery (CLI) | Complete (local CLI) | `npm run list-users` and `npm run reset-password` in `server/`; UI shows instructions modal (no SMTP/email reset) |
| Invoice Creation & Live Editing | Complete | Invoice number, date, company name/logo, e-signature, customer name/address, dynamic line items, and tax rate |
| Five Invoice Templates | Complete | Modern, Clean, Professional, Creative, and Minimalist themes |
| Automatic Billing Calculations | Complete | Client-side live calculation and server-side authoritative recalculation |
| Save / Update / Overwrite Invoices | Complete | Create new or overwrite existing saved invoice with confirmation dialogs |
| Saved Invoices List | Complete | View saved invoices with date and total, load into editor, download server PDF, or delete |
| Client-Side PDF Download | Complete | Captures off-screen cloned preview via `html2canvas` + CDN `jsPDF` |
| Server-Side PDF Generation & Download | Complete | Generates A4 PDF via Puppeteer (with system Chrome/Edge fallback) and serves via authenticated `GET /invoice/:id/pdf` |
| JSON Invoice Export (API) | Partial (API only) | `GET /invoice/:id/download` returns JSON attachment; not exposed as a UI button |
| Email Invoice Workflow | Complete (mailto-based) | Downloads PDF and opens user's default mail client via `mailto:` with pre-filled subject/body |
| Light / Dark Theme | Complete | Persisted per user in `localStorage` |
| Responsive Desktop & Mobile UI | Complete | Split grid on desktop, Editor/Preview tabs + sticky action bar on mobile |

## 6. Current Development Status
The application is a **functional MVP** suitable for local use and controlled demos. Code structure is now separated into modular `client/` and `server/` applications with strict TypeScript enabled on both sides.

## 7. Major Limitations
- **No email delivery service (SMTP):** Neither invoice emailing (uses `mailto:` + manual attachment) nor self-service password reset emails are implemented.
- **No automated test suite or linter configured:** Verification currently relies on TypeScript compilation, Vite/TSC builds, and manual/scripted API smoke tests.
- **CDN dependencies in client:** Tailwind CSS, Poppins font, and `jsPDF` are loaded from external CDNs in `client/index.html`; offline or blocked CDN access degrades styling and breaks client-side PDF export.
- **Single currency (`₹`):** Currency formatting is hardcoded to Indian Rupee (`₹`).
- **No pagination, search, or filtering** in Saved Invoices list.
- **Single-page PDF capture:** Long invoices scale down to fit one A4 page in client-side export.
- **Base64 image storage:** Company logos and signatures (capped at 1 MB client-side) are stored as data URLs in `localStorage` and MongoDB documents rather than object storage.
- **Ephemeral disk storage on free hosting:** Server PDFs written to `server/uploads/` are lost on container restart on platforms like Render (mitigated partially because `GET /invoice/:id/pdf` regenerates missing PDFs on demand).
- **No client-side router:** View navigation (`creator` vs `saved`) uses React state (`useState`).

## 8. Application Overview
Authenticated users land in the **Invoice Creator** view, edit invoice fields and line items on the left (or Editor tab on mobile), preview the styled invoice live on the right (or Preview tab on mobile), and trigger **Download PDF**, **Email Invoice**, or **Save Invoice**. Switching to **My Invoices** displays invoices persisted in MongoDB for that user with **Load**, **Download** (server PDF), and **Delete** actions.
