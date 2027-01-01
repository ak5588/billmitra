# BillMitra V2 — Isolated Local Sandbox Development Guide (Phase 10.1)

The isolated local sandbox allows full browser QA of **Invoice (GST & non-GST)**, **Quotation**, and **Delivery Challan** completion workflows without touching the normal `billmitra` database or unlocking real issuance.

## 1. Isolation Guarantees
- **Separate entrypoint:** `server/src/sandbox/sandboxServer.ts` (never imported by `server/src/server.ts` or production builds).
- **Separate database:** `billmitra_sandbox` (refuses `billmitra`, missing URI, or any DB name not containing `sandbox`).
- **Loopback only:** API `http://127.0.0.1:5100`, Client `http://127.0.0.1:3100` (refuses non-loopback hosts and normal ports `5000`/`3000`).
- **Production blocked:** Refuses to start when `NODE_ENV=production`.
- **Session isolation:** Separate cookie (`billmitra_sandbox_session`) and unique `SANDBOX_JWT_SECRET`.
- **Unremovable PDF watermark:** Every page of every sandbox PDF carries a red header banner: `TEST DOCUMENT — NOT FOR BUSINESS USE` (plus `DRAFT — NOT ISSUED` for drafts), enforced by `supportsSandboxWatermark` in `documentRenderingService.ts`.
- **Test filenames & numbering:** Prefixed `TEST-` (filenames) and `TINV` / `TQT` / `TDC` (FY sequences).
- **Mocked external sharing:** `DocumentShareDialog` simulates WhatsApp & Email handoffs when `sandboxMode === true` so no real recipient is contacted.

*(Note: If your local MongoDB instance runs without authentication, isolation is enforced by explicit URI/DB-name guards in `sandboxConfig.ts` and `sandboxServer.ts`.)*

## 2. One-Time Configuration (No Secrets Committed)
```powershell
Copy-Item server\.env.sandbox.example server\.env.sandbox
Copy-Item client\.env.sandbox.example client\.env.sandbox
```
Edit `server\.env.sandbox` and replace `SANDBOX_JWT_SECRET` with a unique 32+ character secret (different from `server\.env`). Both `.env.sandbox` files are gitignored.

## 3. Seed Synthetic Data (Idempotent)
Set strong local passwords (15+ characters) in your current shell session and run setup:
```powershell
$env:SANDBOX_ADMIN_PASSWORD = "<your-15+-char-admin-password>"
$env:SANDBOX_OWNER_PASSWORD = "<your-15+-char-owner-password>"
npm run sandbox:setup
```
Synthetic accounts created (passwords are never printed):
- Sandbox Super Admin: `sandbox-admin@billmitra.local`
- Sandbox GST Owner: `sandbox-gst@billmitra.local` (`Sandbox GST Demo Traders`)
- Sandbox Non-GST Owner: `sandbox-nongst@billmitra.local` (`Sandbox Non-GST Services`)

## 4. Start Normal App vs Sandbox
- **Normal (locked) app:** `npm run dev` → Client `http://localhost:3000`, API `http://localhost:5000`
- **Isolated sandbox:** `npm run sandbox:dev` → Client `http://127.0.0.1:3100`, API `http://127.0.0.1:5100`

A persistent red **`SANDBOX — TEST MODE`** banner appears at the top of every business page in the sandbox.

## 5. Safe Reset Policy
`sandbox:setup` never drops databases or deletes records. To reset sandbox test data manually, verify the exact database name is `billmitra_sandbox` before dropping only that database in `mongosh`. Never touch `billmitra`.
