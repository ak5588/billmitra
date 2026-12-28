# BillMitra — Feature Documentation

## 1. Authentication & Session Management
- **Status:** Complete (Password Change UI and SMTP Forgot-Password are not implemented)
- **Purpose:** Allow users to sign up, sign in, stay authenticated across page reloads/tabs, and sign out safely.
- **User Workflow:**
  1. Unauthenticated visitors see the `Login` screen (toggle between **Sign in** and **Sign up**).
  2. On signup, users provide optional name, email, password (min 6 chars), and confirm password.
  3. On submit, the client displays a spinner, calls `/auth/signup` or `/auth/login`, stores the JWT and email in `localStorage`, and enters the Invoice Creator.
  4. On reload, `useAuth` verifies the stored token via `GET /auth/me` and clears the session on `401`.
  5. Clicking **Forgot password?** opens a modal documenting the local CLI recovery scripts (`npm run list-users` and `npm run reset-password`).
- **Client Files:** `client/src/features/auth/components/Login.tsx`, `client/src/features/auth/hooks/useAuth.ts`, `client/src/features/auth/services/authService.ts`, `client/src/services/api.ts`
- **Server Files:** `server/src/routes/auth.ts`, `server/src/controllers/authController.ts`, `server/src/services/authService.ts`, `server/src/validators/authValidator.ts`, `server/src/middlewares/authMiddleware.ts`, `server/src/scripts/listUsers.ts`, `server/src/scripts/resetPassword.ts`
- **Database Dependencies:** `users` collection (`User` model)
- **Validation Rules:** Valid email format (trimmed/lowercased), password >= 6 chars, matching confirm password on client, duplicate email returns `409`.
- **Limitations:** No email verification, no self-service password reset email, no UI screen for `PUT /auth/change-password`.

## 2. Invoice Creator & Live Preview
- **Status:** Complete
- **Purpose:** Edit invoice metadata, branding, customer details, line items, and tax rate with instant live preview.
- **User Workflow:**
  1. Edit Invoice No., Date, Company Name, Logo, E-Signature, Customer Name, Customer Address, line items (add/edit/remove), and Tax Rate (%).
  2. Changes to Company Name, Logo, and E-Signature persist per user in `localStorage` without resetting the active invoice draft.
  3. Switch among five templates (`Modern`, `Clean`, `Professional`, `Creative`, `Minimalist`).
  4. On mobile screens, switch between **Editor** and **Preview** tabs with sticky bottom actions.
- **Client Files:** `client/src/App.tsx`, `client/src/features/invoices/components/InvoiceForm.tsx`, `client/src/features/invoices/components/InvoicePreview.tsx`, `client/src/features/invoices/components/TemplateSelector.tsx`, `client/src/features/invoices/utils/invoice.ts`, `client/src/constants/index.ts`, `client/src/hooks/useLocalStorage.ts`
- **Validation Rules:** Image uploads must be `image/*` and `<= 1 MB`. Quantity, price, and tax rate are clamped to `>= 0`.
- **Limitations:** Currency symbol is fixed to `₹`. Long lists of items do not paginate in the preview.

## 3. Invoice Persistence & Saved Invoices
- **Status:** Complete (JSON download API exists without UI button)
- **Purpose:** Save, update, list, reload, download, and delete invoices stored in MongoDB per user.
- **User Workflow:**
  1. Click **Save Invoice**.
     - If `invoice.id` matches a saved invoice, confirm overwrite and call `PUT /invoice/:id`.
     - Else if `invoiceNumber` matches another saved invoice, confirm overwrite and call `PUT /invoice/:existingId`.
     - Otherwise call `POST /invoice/create` and replace the draft's `id` with the MongoDB `_id`.
  2. Open **My Invoices** to list saved invoices newest-first with date and total amount.
  3. Click **Load** to edit an invoice, **Download** to fetch the authenticated server PDF (`GET /invoice/:id/pdf`), or **Delete** to remove it (and its server PDF file).
  4. Click **New Invoice** to generate the next sequential `INV-###` number based on existing invoices and open a clean draft.
- **Client Files:** `client/src/features/invoices/hooks/useInvoices.ts`, `client/src/features/invoices/services/invoiceService.ts`, `client/src/features/invoices/components/SavedInvoices.tsx`
- **Server Files:** `server/src/routes/invoice.ts`, `server/src/controllers/invoiceController.ts`, `server/src/services/invoiceService.ts`, `server/src/validators/invoiceValidator.ts`, `server/src/utils/invoice.ts`, `server/src/utils/pdf.ts`
- **Database Dependencies:** `invoices` collection (`Invoice` model)
- **Limitations:** No search, filter, sort controls, or pagination; duplicate invoice numbers are not enforced by a DB index.

## 4. Client-Side PDF Export
- **Status:** Complete
- **Purpose:** Generate and download a visual PDF matching the selected invoice template directly in the browser.
- **Client Files:** `client/src/features/invoices/utils/pdf.ts`
- **Limitations:** Depends on external jsPDF CDN script in `client/index.html`. Scales entire invoice to fit a single A4 page.

## 5. Email Invoice Workflow
- **Status:** Complete (client-side `mailto:` handoff)
- **Purpose:** Prepare an invoice email draft with pre-filled subject/body while downloading the PDF.
- **User Workflow:**
  1. Click **Email Invoice** to open `EmailModal`.
  2. Enter recipient email, review/edit subject and body, submit **Prepare & Send**.
  3. Client downloads the PDF first; if successful, opens `mailto:` draft and alerts the user to attach the downloaded PDF.
- **Client Files:** `client/src/features/invoices/components/EmailModal.tsx`, `client/src/App.tsx`
- **Limitations:** Cannot attach PDFs automatically or send emails via a backend mail service.

## 6. Theme & Layout Navigation
- **Status:** Complete
- **Purpose:** Provide responsive desktop/mobile navigation and per-user light/dark mode toggle.
- **Client Files:** `client/src/layouts/Header.tsx`, `client/src/App.tsx`, `client/src/hooks/useLocalStorage.ts`
- **Limitations:** Navigation is state-driven (`creator`/`saved`) rather than URL-routed, so browser Back/Forward buttons do not switch views.
