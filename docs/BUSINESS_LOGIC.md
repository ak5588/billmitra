# BillMitra — Business Logic

This document records the exact business rules and calculations implemented in the final codebase, referencing their source files and functions. No business logic was altered during this restructuring.

## 1. Invoice Billing & Tax Calculations
There are **no discounts**, **no inventory tracking**, **no product catalog**, **no standalone customer collection**, and **no payment/status tracking** in the current implementation. All invoices carry embedded line items and a single percentage tax rate.

### Client-Side Live Calculation
- **File:** `client/src/features/invoices/utils/invoice.ts`
- **Function:** `calculateTotals(items: LineItem[], taxRate: number): InvoiceTotals`
- **Formula:**
  - `subtotal = Σ ((Number(item.quantity) || 0) * (Number(item.price) || 0))`
  - `taxAmount = (subtotal * (Number(taxRate) || 0)) / 100`
  - `total = subtotal + taxAmount`
- **Display rounding:** Formatted with `.toFixed(2)` and prefixed with `₹` in `InvoiceForm.tsx`, `InvoicePreview.tsx`, and `SavedInvoices.tsx`.

### Server-Side Authoritative Calculation
- **File:** `server/src/utils/invoice.ts`
- **Function:** `calculateInvoiceTotals(items: ILineItem[], taxRate: number)`
- **Formula:**
  - `safeTaxRate = Math.max(0, Number(taxRate) || 0)`
  - `subtotal = Σ (item.quantity * item.price)`
  - `taxAmount = Number(((subtotal * safeTaxRate) / 100).toFixed(2))`
  - `amount = Number((subtotal + taxAmount).toFixed(2))`
- **Note:** Client-supplied `amount` and `taxAmount` are ignored on `POST /invoice/create` and `PUT /invoice/:id`; the server always recomputes them.
- **Minor rounding difference edge case:** Client `calculateTotals` keeps unrounded floats before display `.toFixed(2)`, whereas server rounds `taxAmount` and `amount` to 2 decimals via `.toFixed(2)`.

### Server PDF Subtotal Derivation
- **File:** `server/src/utils/pdf.ts`
- **Function:** `generateInvoicePdf(invoice, outputFilePath)`
- **Formula:** `subtotal = Math.max(0, amount - taxAmount)` (works correctly when `taxRate === 0`).

## 2. Line Item & Input Sanitization Rules
- **Client (`client/src/features/invoices/components/InvoiceForm.tsx`):**
  - Quantity, price, and tax rate inputs use `min="0"`, `step="any"`, and clamp via `Math.max(0, parseFloat(value) || 0)`.
  - Logo and signature uploads accept only `image/*` MIME types and reject files larger than `MAX_IMAGE_SIZE_BYTES` (`1024 * 1024` = 1 MB).
- **Server (`server/src/utils/invoice.ts`):**
  - `sanitizeItems(rawItems)` trims `name`, clamps `quantity >= 0` and `price >= 0`, coerces non-numeric values to `0`.
  - `sanitizeInvoicePayload(body)` whitelists only allowed invoice fields (prevents mass assignment of `user`, `_id`, `amount`, etc.).
  - `isSafeImageValue(value)` allows only strings starting with `data:image/`, `https://`, or `http://`. Passing `null` or `""` clears `companyLogo` or `signature`.
  - In `server/src/utils/pdf.ts`, `safeDataImage(value)` permits **only** `data:image/` URLs when rendering with Puppeteer (blocks external fetches / SSRF). All text values pass through `escapeHtml()`.

## 3. Invoice Numbering & Duplicate Handling
- **Automatic next number (`client/src/features/invoices/utils/invoice.ts`):**
  - Function: `getNextInvoiceNumber(savedInvoices: Invoice[]): string`
  - Scans saved invoices for trailing digits (`/(\d+)$/`), finds `maxNumber`, and returns `` `INV-${String(maxNumber + 1).padStart(3, '0')}` ``.
  - Default draft invoice number before saving or with no saved invoices is `'INV-001'`.
- **Save / Overwrite rules (`client/src/features/invoices/hooks/useInvoices.ts`):**
  1. If `invoice.id` matches an existing saved invoice's `id`, prompt confirmation and call `PUT /invoice/:id`.
  2. Else if `invoice.invoiceNumber` matches another saved invoice's `invoiceNumber`, prompt confirmation and call `PUT /invoice/:existingId`.
  3. Otherwise call `POST /invoice/create` and prepend the created invoice to state; `App.tsx` updates the active draft's `id`, `_id`, and `fileLink` to match the saved document.
- **Database uniqueness:** Not enforced at MongoDB level (`invoiceNumber` has no unique index).

## 4. Authentication & Authorization Rules
- **Email normalization:** Trimmed and lowercased on both client (`Login.tsx`) and server (`authValidator.ts`, `User` schema).
- **Password policy:** Minimum 6 characters (`MIN_PASSWORD_LENGTH = 6`), hashed with `bcryptjs` (salt rounds: `10`).
- **JWT tokens (`server/src/services/authService.ts`):** Signed with `env.jwtSecret`, payload `{ id, email }`, expiration `'7d'`.
- **Session validation (`client/src/features/auth/hooks/useAuth.ts`):** On mount, calls `GET /auth/me`. Clears stored token/user **only** on HTTP `401` (keeps session if the server is temporarily unreachable).
- **Ownership enforcement (`server/src/services/invoiceService.ts`):**
  - `findOwnedInvoice(id, userId)` checks document existence (`404`) and `invoice.user.toString() === userId` (`403`).
  - `listInvoicesForUser(userId)` filters strictly by `{ user: userId }`.

## 5. PDF Generation & Cleanup Rules
- **Client PDF (`client/src/features/invoices/utils/pdf.ts`):**
  - Clones invoice preview into an off-screen `794px` wide container, waits for images (5 s safety timeout per image), renders with `html2canvas` (scale `2` on desktop, `devicePixelRatio` on mobile), saves as `invoice-<sanitizedNumber>.pdf`.
  - If height exceeds A4 height, proportionally scales down width and height to fit one page.
- **Server PDF (`server/src/services/invoiceService.ts` & `server/src/utils/pdf.ts`):**
  - Generated on `create` and `update` to `server/uploads/invoice-<id>.pdf`.
  - PDF generation failures during `create`/`update` are logged but do **not** fail saving the invoice.
  - On `GET /invoice/:id/pdf`, if the PDF file is missing on disk, it is regenerated on demand.
  - On `DELETE /invoice/:id`, the database record is deleted first and the corresponding PDF file is unlinked if present.
- **Email handoff (`client/src/App.tsx`):**
  - Runs client-side PDF download first; aborts opening `mailto:` if PDF generation fails.
  - Encodes `to`, `subject`, and `body` with `encodeURIComponent` and reminds the user to attach the downloaded PDF manually.

## 6. Per-User Browser Persistence Rules
- **Hook:** `client/src/hooks/useLocalStorage.ts`
- **Keys (`client/src/constants/index.ts`):**
  - Auth: `billmitra_token`, `billmitra_current_user` (global)
  - Branding & theme: `<email>_billmitra_logo`, `<email>_billmitra_signature`, `<email>_billmitra_company_name`, `<email>_billmitra_theme`
- **Safety:** Passing `key = null` prevents writing `null_*` keys before login. `localStorage.setItem` errors (such as `QuotaExceededError`) are caught and logged without crashing React.
- **Draft isolation:** Changing `companyName`, `companyLogo`, or `companySignature` updates branding state and the active draft field without resetting other draft fields.
