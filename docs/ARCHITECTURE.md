# BillMitra — Architecture

## 1. Final Directory Structure

```text
Billmitra/
├── client/
│   ├── src/
│   │   ├── constants/
│   │   │   └── index.ts                      # Storage keys, upload limit, invoice template configs
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   │   ├── components/
│   │   │   │   │   └── Login.tsx             # Login/signup form & forgot-password help modal
│   │   │   │   ├── hooks/
│   │   │   │   │   └── useAuth.ts            # Session state, JWT verification, login/signup/logout
│   │   │   │   └── services/
│   │   │   │       └── authService.ts        # /auth/* API calls
│   │   │   └── invoices/
│   │   │       ├── components/
│   │   │       │   ├── EmailModal.tsx        # Email draft modal (triggers PDF + mailto)
│   │   │       │   ├── InvoiceForm.tsx       # Editor form, logo/signature upload, items, totals
│   │   │       │   ├── InvoicePreview.tsx    # Styled live preview across 5 templates
│   │   │       │   ├── SavedInvoices.tsx     # List, load, download PDF, delete saved invoices
│   │   │       │   └── TemplateSelector.tsx  # Template switcher buttons
│   │   │       ├── hooks/
│   │   │       │   └── useInvoices.ts        # Saved invoice CRUD state & 401 handling
│   │   │       ├── services/
│   │   │       │   └── invoiceService.ts     # /invoice/* API calls & normalization
│   │   │       └── utils/
│   │   │           ├── invoice.ts            # Totals, next invoice number, draft initializer
│   │   │           └── pdf.ts                # Off-screen html2canvas + jsPDF export
│   │   ├── hooks/
│   │   │   └── useLocalStorage.ts            # Safe JSON localStorage hook with null-key guard
│   │   ├── layouts/
│   │   │   └── Header.tsx                    # Responsive navbar, theme toggle, mobile menu
│   │   ├── services/
│   │   │   └── api.ts                        # Centralized fetch wrapper, timeout, auth header
│   │   ├── types/
│   │   │   └── index.ts                      # Shared TypeScript interfaces and union types
│   │   ├── App.tsx                           # Top-level orchestrator component
│   │   ├── main.tsx                          # React 19 root mount
│   │   └── vite-env.d.ts                     # Vite environment variable typings
│   ├── .env.example                          # Client env template
│   ├── .env.local                            # Local dev API URL (gitignored)
│   ├── index.html                            # HTML shell, Tailwind/jsPDF/font CDNs
│   ├── metadata.json                         # App metadata (originated from AI Studio template)
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── server/
│   ├── src/
│   │   ├── config/
│   │   │   ├── db.ts                         # Mongoose connection helper
│   │   │   └── env.ts                        # Centralized & validated env configuration
│   │   ├── controllers/
│   │   │   ├── authController.ts             # Thin HTTP handlers for /auth/*
│   │   │   └── invoiceController.ts          # Thin HTTP handlers for /invoice/*
│   │   ├── middlewares/
│   │   │   ├── authMiddleware.ts             # Bearer/query JWT verification
│   │   │   └── errorHandler.ts               # Centralized HTTP/Mongoose error mapper
│   │   ├── models/
│   │   │   ├── Invoice.ts                    # Mongoose Invoice schema & LineItem subschema
│   │   │   └── User.ts                       # Mongoose User schema
│   │   ├── routes/
│   │   │   ├── auth.ts                       # /auth route definitions
│   │   │   └── invoice.ts                    # /invoice route definitions (all protected)
│   │   ├── scripts/
│   │   │   ├── listUsers.ts                  # CLI: list user emails in MongoDB
│   │   │   └── resetPassword.ts              # CLI: reset a user's password locally
│   │   ├── services/
│   │   │   ├── authService.ts                # Auth business logic & bcrypt/JWT operations
│   │   │   └── invoiceService.ts             # Invoice CRUD, ownership checks, PDF management
│   │   ├── utils/
│   │   │   ├── httpError.ts                  # Typed HttpError class
│   │   │   ├── invoice.ts                    # Payload sanitization & authoritative totals
│   │   │   └── pdf.ts                        # Escaped HTML template + Puppeteer PDF renderer
│   │   ├── validators/
│   │   │   ├── authValidator.ts              # Signup, login, password-change validation
│   │   │   └── invoiceValidator.ts           # MongoDB ObjectId validation
│   │   ├── app.ts                            # Express app creation (middleware, CORS, routes)
│   │   └── server.ts                         # DB connect + HTTP server bootstrap
│   ├── uploads/                              # Runtime-generated invoice PDFs (gitignored)
│   │   └── .gitkeep
│   ├── .env                                  # Local server env (private)
│   ├── .env.example                          # Server env template
│   ├── nodemon.json                          # Dev watcher executing src/server.ts
│   ├── package.json
│   ├── package-lock.json
│   ├── README.md
│   └── tsconfig.json
├── docs/                                     # Project documentation suite
├── .gitignore                                # Root gitignore
├── package.json                              # Root orchestration scripts (concurrently)
├── package-lock.json
└── README.md
```

*(Excluded: `node_modules/`, `dist/`, `.git/`, and runtime PDFs inside `server/uploads/`.)*

## 2. Application Entry Points
- **Client:** `client/index.html` loads `/src/main.tsx`, which mounts `App` inside `React.StrictMode`.
- **Server (dev):** `server/nodemon.json` runs `ts-node ./src/server.ts`.
- **Server (prod):** `server/package.json` `main` and `start` execute `node dist/server.js`.
- **Express app factory:** `server/src/app.ts` exports `createApp()`, cleanly separated from `server/src/server.ts` so the app can be mounted or tested without starting a listening socket.

## 3. Client Architecture
The client uses a **feature-based modular layout** without overengineering:
- **`features/auth/`:** Everything related to authentication (`Login`, `useAuth`, `authService`).
- **`features/invoices/`:** Everything related to creating, previewing, saving, downloading, and emailing invoices (`InvoiceForm`, `InvoicePreview`, `TemplateSelector`, `SavedInvoices`, `EmailModal`, `useInvoices`, `invoiceService`, `utils/invoice.ts`, `utils/pdf.ts`).
- **Shared layers:** `services/api.ts` (HTTP transport), `hooks/useLocalStorage.ts` (browser persistence), `layouts/Header.tsx` (top navigation bar), `constants/` (template metadata & storage keys), `types/` (shared TypeScript contracts).
- **No external state library:** State is managed with React hooks (`useState`, `useEffect`, `useCallback`, `useMemo`, `useRef`).

### Component Hierarchy
```mermaid
flowchart TD
    Main["main.tsx"] --> App["App.tsx"]
    App -->|"isCheckingSession"| Spinner["Session Check Spinner"]
    App -->|"!currentUser"| Login["features/auth/components/Login.tsx"]
    App -->|"currentUser"| Header["layouts/Header.tsx"]
    App -->|"view === creator"| Creator["Creator Workspace"]
    Creator --> Form["InvoiceForm.tsx"]
    Creator --> Selector["TemplateSelector.tsx"]
    Creator --> Preview["InvoicePreview.tsx"]
    App -->|"view === saved"| Saved["SavedInvoices.tsx"]
    App -->|"isEmailModalOpen"| Email["EmailModal.tsx"]
```

## 4. Server Architecture
The server follows a lightweight layered request pipeline:

```mermaid
flowchart LR
    Req["Client Request"] --> App["app.ts (CORS, JSON, Proxy)"]
    App --> Route["routes/"]
    Route --> MW["middlewares/authMiddleware"]
    MW --> Ctrl["controllers/"]
    Ctrl --> Val["validators/"]
    Ctrl --> Svc["services/"]
    Svc --> Model["models/ (Mongoose)"]
    Model --> DB[("MongoDB")]
    Svc --> PDF["utils/pdf.ts (Puppeteer)"]
    Ctrl -.->|"next(err)"| Err["middlewares/errorHandler"]
```

- **Routes** bind URL paths and `authMiddleware`.
- **Validators** check request formats, required fields, and MongoDB ObjectId validity, throwing `HttpError(400, ...)`.
- **Controllers** remain thin: extract params/body/userId, invoke validators and services, return HTTP status + JSON or file download.
- **Services** own business rules, password hashing, JWT creation, ownership checks (`invoice.user.toString() === userId`), authoritative totals calculation, and PDF lifecycle management.
- **Models** define Mongoose schemas (`User`, `Invoice`) and indexes.
- **Middlewares** handle JWT authentication (`authMiddleware`) and error mapping (`errorHandler`).

## 5. State Management Architecture (Client)
- **Authentication state (`useAuth`):** Persists `billmitra_token` and `billmitra_current_user` in `localStorage` (also reads/clears legacy `sessionStorage` key). Verifies token via `GET /auth/me` on mount.
- **User preferences (`useLocalStorage`):** Namespaced per email (`<email>_billmitra_logo`, `<email>_billmitra_signature`, `<email>_billmitra_company_name`, `<email>_billmitra_theme`). Safe `try/catch` guards against corrupted JSON and `QuotaExceededError`.
- **Draft invoice state (`App.tsx`):** Kept in `useState<Invoice>`. Resets **only** when `currentUser` changes (via `prevUserRef`), never when editing `companyName`, `companyLogo`, or `companySignature`.
- **Saved invoices state (`useInvoices`):** Fetches once per authenticated user from `GET /invoice/all`, updates optimistically/from API response on create/update/delete, and clears auth session on HTTP `401`.

## 6. API Communication & Authentication Flow
```mermaid
sequenceDiagram
    participant U as User
    participant C as Client (api.ts)
    participant S as Server (/auth, /invoice)
    participant DB as MongoDB

    U->>C: Submit Login / Signup
    C->>S: POST /auth/login or /auth/signup (skipAuth)
    S->>DB: Query / Create User (bcryptjs)
    DB-->>S: User Document
    S-->>C: { token (7d JWT), user }
    C->>C: Store token & email in localStorage
    C->>S: GET /invoice/all (Authorization: Bearer <token>)
    S->>S: authMiddleware verifies JWT
    S->>DB: Invoice.find({ user: userId }).sort({ createdAt: -1 })
    DB-->>S: Invoices[]
    S-->>C: JSON Invoices[]
```

- Every API call flows through `client/src/services/api.ts`, which applies:
  - Base URL from `VITE_API_URL` (default `http://localhost:5000`, trailing slashes stripped).
  - `AbortController` timeout (default 15 s; 8 s for `/auth/me`; 20–30 s for PDF/create/update).
  - Automatic `Authorization: Bearer <token>` header unless `skipAuth: true`.
  - Typed `ApiError(message, status)` normalization for HTTP errors, timeouts, and network failures.

## 7. File Upload & PDF Architecture
- **Logo & E-Signature uploads:** Read in the browser via `FileReader.readAsDataURL`, validated client-side to be `image/*` and `<= 1 MB`. Stored as data URLs in per-user `localStorage` and optionally saved inside the MongoDB `Invoice` document (`sanitizeInvoicePayload` accepts `data:image/`, `https://`, or `http://`).
- **Client-side PDF export (`client/src/features/invoices/utils/pdf.ts`):** Clones the invoice preview DOM node into an off-screen container (`width: 794px`), waits for images, captures a canvas with bundled `html2canvas`, encodes as JPEG, scales to fit A4, and saves via CDN `window.jspdf.jsPDF`.
- **Server-side PDF generation (`server/src/utils/pdf.ts`):** Builds escaped HTML (prevents XSS; restricts embedded images to `data:image/`), renders to A4 PDF via Puppeteer (auto-detecting `PUPPETEER_EXECUTABLE_PATH`, Puppeteer cache, or system Chrome/Edge), writes to `server/uploads/invoice-<id>.pdf`, and serves via authenticated `GET /invoice/:id/pdf` (regenerating if the file is missing). Deleting an invoice unlinks its PDF file.

## 8. Key Architectural Decisions & Reasoning
| Decision | Reason |
| --- | --- |
| Separate `client/` and `server/` with independent `package.json` and root `concurrently` | Clean isolation without npm workspace hoisting quirks or monorepo tool overhead |
| Feature folders only for `auth` and `invoices` | Matches the two actual domains in the app; avoids speculative or empty folders |
| `app.ts` separated from `server.ts` | Allows clean Express instantiation independent of DB connection and port binding |
| `services/` + `validators/` layer in server | Keeps controllers focused on HTTP and isolates business/DB logic |
| No Redux / Zustand / React Router | App has only two views and simple state; native hooks keep complexity low |
| Authenticated `GET /invoice/:id/pdf` instead of static `/uploads` | Prevents unauthenticated access to invoice PDFs by ID and supports on-demand regeneration |
| Local CLI password reset scripts | Provides safe forgotten-password recovery when no SMTP/email service is configured |
| `app.set('trust proxy', 1)` | Ensures `req.protocol` reflects `https` behind reverse proxies such as Render |
