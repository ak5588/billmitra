# Legacy V1 Data Audit & Trial PDF Preservation (Phase 9)

**Date:** 31 December 2026
**Mode:** Strictly read-only. **No migration executed, no records modified, no files deleted, no legacy routes re-enabled.**

## 1. Legacy V1 Routes & Schema Status
- **Legacy routes (`server/src/routes/invoice.ts`):** Confirmed disabled. All requests pass through `authMiddleware`, `requireRole('business_owner')`, `requireBusinessContext`, and return HTTP **`403 LEGACY_MODULE_DISABLED`**.
- **Legacy schema (`server/src/models/Invoice.ts`):** Flat single-user schema (`user: ObjectId`, `invoiceNumber`, `companyName`, `companyLogo`, `signature`, `customerName`, `customerAddress`, `items[]` with float `price`/`quantity`, `taxRate`, `amount`, `taxAmount`, `date`, `fileLink`). Lacks `businessId`, GSTIN/HSN/SAC, CGST/SGST/IGST split, exact decimal/paise storage, template version, and immutable snapshots.

## 2. Development Database (`billmitra`) Audit Status
- **Freshly verified live snapshot (31 Dec 2026, read-only, `MongoDB` service `Running`):**
  - `users: 3`, `businesses: 2`, `assets: 3`, `activity_logs: 23`, `customers: 2`, `items: 1`, `documents: 3` (all unnumbered `invoice` / `draft`; +1 new draft `6b3692570346b0e0cc4e46e1` rev `0` since 29 Dec), `document_sequences: 1` (`invoice`, FY `26-27`, `INV`, `lastAllocated: 0`, `hasPending: false`), `templates: 6`, **`invoices: 0`**.
  - All 3 additive Phase 9 history indexes confirmed live on `billmitra.documents`.
- **Migration eligibility assessment:** **Zero eligible legacy V1 invoice records exist** in the freshly verified live `billmitra` database. Therefore, **no migration framework and no dry-run script were created, and no migration was executed**.

## 3. Original Legacy Trial PDFs Preservation (`server/uploads/`)
All 4 entries remain untouched, untracked in Git (`git ls-files "server/uploads/*.pdf"` empty), and excluded from any public route:

| File | Size (Bytes) | SHA-256 |
|---|---|---|
| `.gitkeep` | — | — |
| `invoice-691f59d9ca840948fd18b6fb.pdf` | `55410` | `BE0C8BC314DEFBF5D051FE590FFBF9B110EAFDC923D1CD4CDD9805603FF25FA9` |
| `invoice-691f59dcca840948fd18b6fe.pdf` | `55410` | `0D7F81026F7FC6572FBC455C1FE0BF64511DE5F4159B5C3EA35EF6A63DB2728B` |
| `invoice-691f5a24ca840948fd18b706.pdf` | `56790` | `BE6629E5A9362CBE5A7F78EE2CB747DD4D5687DC0EE5C78928CDDA9F0B27D7C0` |

## 4. Future Migration Approval Gates (If Records Ever Appear)
Any future V1 → V2 migration requires: (1) verified source backup, (2) verified destination backup, (3) documented restore procedure, (4) isolated restore test, (5) reviewed field & ownership mapping (never inferred by name/email), (6) duplicate & numbering strategy, (7) non-mutating dry-run review, and (8) explicit owner execution approval.
