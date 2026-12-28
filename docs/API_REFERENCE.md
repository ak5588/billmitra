# BillMitra — API Reference

## Base URL
- Local development: `http://localhost:5000`
- Configured via `VITE_API_URL` on the client and `PORT` on the server.
- Content type: `application/json` (JSON body limit: `10mb`).

## Authentication Mechanism
Protected endpoints require a valid JWT issued by `POST /auth/signup` or `POST /auth/login` (expiry: `7d`).
- Preferred header: `Authorization: Bearer <token>`
- Fallback query parameter: `?token=<token>` (supported by `authMiddleware.ts`)

## Standard Error Responses
Handled centrally by `server/src/middlewares/errorHandler.ts`:
| Status | Condition | Body |
| --- | --- | --- |
| `400` | Validation error, invalid ObjectId (`CastError`), malformed JSON | `{ "message": "..." }` |
| `401` | Missing, invalid, or expired JWT; invalid login/current password | `{ "message": "..." }` |
| `403` | Authenticated user does not own the requested invoice | `{ "message": "Forbidden." }` |
| `404` | Resource or route not found | `{ "message": "..." }` |
| `409` | Duplicate email on signup or Mongo duplicate key (`11000`) | `{ "message": "..." }` |
| `413` | Request body exceeds `10mb` | `{ "message": "Request payload is too large. Try smaller images." }` |
| `500` | Unexpected server error | `{ "message": "Internal server error." }` |

---

## Health & Status Endpoints

### `GET /`
- **Auth:** None
- **Purpose:** Basic API liveness message.
- **Response (`200 OK`):**
  ```json
  { "message": "BillMitra API Running" }
  ```

### `GET /health`
- **Auth:** None
- **Purpose:** Health check endpoint.
- **Response (`200 OK`):**
  ```json
  { "status": "ok", "timestamp": "2026-01-01T00:00:00.000Z" }
  ```

---

## Authentication Endpoints (`/auth`)
Routes: `server/src/routes/auth.ts`
Controller: `server/src/controllers/authController.ts`
Service: `server/src/services/authService.ts`
Validator: `server/src/validators/authValidator.ts`

### `POST /auth/signup`
- **Purpose:** Register a new user account and issue a JWT.
- **Auth:** None
- **Request Body:**
  ```json
  {
    "name": "Optional Name",
    "email": "user@example.com",
    "password": "minimum-6-characters"
  }
  ```
- **Validation:** `email` required and must match email format (trimmed & lowercased); `password` required, minimum 6 characters.
- **Response (`201 Created`):**
  ```json
  {
    "token": "<jwt>",
    "user": { "id": "<objectId>", "email": "user@example.com", "name": "Optional Name" }
  }
  ```
- **Errors:** `400` (missing/invalid email or short password), `409` (email already exists).

### `POST /auth/login`
- **Purpose:** Authenticate an existing user and issue a JWT.
- **Auth:** None
- **Request Body:**
  ```json
  {
    "email": "user@example.com",
    "password": "your-password"
  }
  ```
- **Response (`200 OK`):**
  ```json
  {
    "token": "<jwt>",
    "user": { "id": "<objectId>", "email": "user@example.com", "name": "Optional Name" }
  }
  ```
- **Errors:** `400` (missing fields), `401` (`Invalid email or password.`).

### `GET /auth/me`
- **Purpose:** Retrieve the currently authenticated user's profile (without `passwordHash`).
- **Auth:** Required (JWT)
- **Response (`200 OK`):**
  ```json
  {
    "user": { "id": "<objectId>", "email": "user@example.com", "name": "Optional Name" }
  }
  ```
- **Errors:** `401` (missing/invalid token), `404` (`User not found.`).

### `PUT /auth/change-password`
- **Purpose:** Change the password for the authenticated user.
- **Auth:** Required (JWT)
- **Request Body:**
  ```json
  {
    "currentPassword": "old-password",
    "newPassword": "new-password-min-6-chars"
  }
  ```
- **Response (`200 OK`):**
  ```json
  { "message": "Password updated successfully." }
  ```
- **Errors:** `400` (missing fields or new password < 6 chars), `401` (missing token or incorrect current password), `404` (`User not found.`).

---

## Invoice Endpoints (`/invoice`)
Routes: `server/src/routes/invoice.ts` (all routes protected by `router.use(authMiddleware)`)
Controller: `server/src/controllers/invoiceController.ts`
Service: `server/src/services/invoiceService.ts`
Validator: `server/src/validators/invoiceValidator.ts`

All single-invoice endpoints verify both valid MongoDB `ObjectId` format (`400`) and resource ownership (`invoice.user === req.userId`, otherwise `403`).

### `POST /invoice/create`
- **Purpose:** Create a new invoice, compute totals server-side, attempt PDF generation, and return the saved invoice.
- **Auth:** Required (JWT)
- **Request Body (fields optional; sanitized server-side):**
  ```json
  {
    "invoiceNumber": "INV-001",
    "companyName": "Acme Studio",
    "companyLogo": "data:image/png;base64,...",
    "signature": "data:image/png;base64,...",
    "customerName": "Jane Doe",
    "customerAddress": "123 Market St, City",
    "date": "2026-01-15",
    "items": [{ "name": "Web Design", "quantity": 2, "price": 5000 }],
    "taxRate": 18
  }
  ```
- **Response (`201 Created`):** Saved Mongoose invoice document including `_id`, `user`, `taxAmount`, `amount`, `fileLink` (if PDF succeeded), `createdAt`, `updatedAt`.
- **Errors:** `401`, `413` (payload > 10 MB), `500`.
- **Note:** If Puppeteer PDF generation fails, the invoice is still saved and returned; `fileLink` may be omitted.

### `GET /invoice/all`
- **Purpose:** List all invoices belonging to the authenticated user, sorted newest first (`createdAt: -1`).
- **Auth:** Required (JWT)
- **Response (`200 OK`):** JSON array of invoice documents.
- **Errors:** `401`, `500`.

### `GET /invoice/:id`
- **Purpose:** Fetch a single invoice owned by the authenticated user.
- **Auth:** Required (JWT + owner)
- **Path Param:** `id` (MongoDB `ObjectId`)
- **Response (`200 OK`):** Invoice document.
- **Errors:** `400` (invalid ID), `401`, `403`, `404`.

### `PUT /invoice/:id`
- **Purpose:** Update fields on an existing invoice, recalculate totals server-side, regenerate PDF, and return the updated invoice.
- **Auth:** Required (JWT + owner)
- **Path Param:** `id` (MongoDB `ObjectId`)
- **Request Body:** Partial or full invoice fields (same schema as `POST /invoice/create`). Sending `companyLogo: null | ""` or `signature: null | ""` clears the field.
- **Response (`200 OK`):** Updated invoice document.
- **Errors:** `400`, `401`, `403`, `404`, `413`, `500`.

### `DELETE /invoice/:id`
- **Purpose:** Delete an invoice owned by the authenticated user and unlink its PDF file in `server/uploads/` if present.
- **Auth:** Required (JWT + owner)
- **Path Param:** `id` (MongoDB `ObjectId`)
- **Response (`200 OK`):**
  ```json
  { "message": "Invoice deleted." }
  ```
- **Errors:** `400`, `401`, `403`, `404`, `500`.

### `GET /invoice/:id/pdf`
- **Purpose:** Download the invoice as an A4 PDF attachment. Regenerates the PDF via Puppeteer if the file is missing on disk.
- **Auth:** Required (JWT + owner)
- **Path Param:** `id` (MongoDB `ObjectId`)
- **Response (`200 OK`):** Binary PDF (`application/pdf`) with `Content-Disposition: attachment; filename="invoice-<sanitizedNumber>.pdf"`.
- **Errors:** `400`, `401`, `403`, `404`, `500` (if PDF rendering fails).

### `GET /invoice/:id/download`
- **Purpose:** Export the invoice document as a formatted JSON attachment.
- **Auth:** Required (JWT + owner)
- **Path Param:** `id` (MongoDB `ObjectId`)
- **Response (`200 OK`):** JSON file (`application/json`) with `Content-Disposition: attachment; filename="invoice-<sanitizedNumber>.json"`.
- **Errors:** `400`, `401`, `403`, `404`, `500`.
