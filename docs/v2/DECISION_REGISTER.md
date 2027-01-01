# Decision register
**C = confirmed product requirement; P = proposed engineering default, requires review before affected implementation; O = unresolved decision.** No approval may be inferred from the presence of this file. All P/O entries begin unapproved. Phase 0 is documentation and audit only.

## Confirmed
| ID | Decision |
|---|---|
| C01 | BillMitra V2: simple invoices, quotations, challans for small businesses. |
| C02 | Only Super Admin creates accounts; single owner account per business. |
| C03 | Master catalog of products/services/job work, not stock tracking. Reusable customer/client master. |
| C04 | GST and non-GST invoices. |
| C05 | Admin assigns fixed template, not owner-selected; admin manages company details and controls profile visibility. |
| C06 | Free manual/native WhatsApp sharing initially. |
| C07 | No payment tracking; document generation only. |
| C08 | No generated PDFs stored persistently. Generate past documents on demand. |
| C09 | Easy print, PDF download, WhatsApp and email actions; dedicated document view and document history; business dashboard. |
| C10 | Desktop and mobile responsive views; keyboard friendly. |
| C11 | Continue client/ and server/ structure, React/Vite/TS, Node/Express/TS and MongoDB; no unnecessary rewrite. |
| C12 | Free-hosting-first while developing/piloting for approximately 2–3 clients; later VPS once validated. Use own trinetraweblab.in subdomain. |
| C13 | Development first; persist planning docs and proceed phase by phase only after instruction. |

## Proposed design decisions to review (recommended defaults)
| ID | Proposal | Gate |
|---|---|---|
| P01 | Modular monolith; one shared app/API/DB; tenant-scope by businessId and one unique owner relationship. | **Approved & implemented (Phase 1–2)** |
| P02 | Add separate V2 documents collection; preserve legacy invoices read-only until controlled migration; never recalculate legacy totals. | **V2 `documents` collection implemented (Phase 5)**; legacy migration deferred |
| P03 | New V2 /api/v2 routes; keep safe legacy routes during transition, retire public signup and URL tokens. No API drift without compatibility plan. | **Approved & implemented (Phase 1)** |
| P04 | Authenticated session via secure HttpOnly cookie with server-checked role, account and authVersion (JWT), CSRF protection; no URL tokens. | **Approved & implemented (Phase 1)** |
| P05 | Versioned admin-maintained templates (known renderer keys/config; not arbitrary executable code), immutable branding asset versions and snapshot on issuance. | **Approved & implemented (Phase 6)** — declarative JSON + code renderers, immutable versions, retirement keeps existing assignments |
| P06 | Draft may edit; issuance is explicit/idempotent; finalized document immutable, correction/cancel workflow not destructive. Draft has no issued number. | **Draft/issued lifecycle implemented (Phase 5)**; correction/cancel deferred |
| P07 | Server atomic per-business/per-type sequence, financial-year format optionally configurable; date/number rules approved before implementation. | **FY numbering & standalone-safe reservation implemented (Phase 5)** |
| P08 | Decimal arithmetic with exact minor-unit totals, single tested calculation contract, item-level tax class/rate and inclusive/exclusive tax; validate GST compliance independently. | **Engine `INR_LINE_V1` implemented (Phase 5)**; qualified GST review required before production |
| P09 | PDF engine benchmark; preferably structured output with readable text, consistent preview/print/download, no permanent files; keep current renderer until replacement tests pass. | **Approved & implemented (Phase 6)** — `pdfmake@0.3.16` selected over `PDFKit@0.21.0`; zero persistent PDF storage; production doc download deferred to Phase 10 |
| P10 | Optional bounded HTTP email adapter; free-tier only when approved; native/manual fallback. Browser print dialog; no QZ Tray initially. | Phase 10 |
| P11 | Add URL router, responsive shell, local bundled styling/fonts, reusable form/search/dialog primitives; keep native state unless real complexity justifies library. | **Approved & implemented (Phase 3)** |
| P12 | Searchable paginated history, duplicate and optional quote/challan-to-invoice conversion that copies data and does not claim payment. | Phase 8/9 |
| P13 | Suggested domains billmitra.trinetraweblab.in and api.billmitra.trinetraweblab.in; /admin in same SPA; external health monitoring only where provider policy permits. | Deployment |
| P14 | Admin activity records for provisioning, visibility, assignment, reset and suspension only; no secret values or unrestricted financial access. | **Approved & implemented (Phase 2)** |
| P15 | Versioned compressed image assets persisted once in MongoDB initially, or storage-neutral adapter if needed. No external URL fetch in renderer. | **Approved & implemented (Phase 2)** |
| P16 | Admin can recover/reset owner password through authenticated flow with temporary password/forced change; no plaintext storage or public reset initially. | **Approved & implemented (Phase 2)** |
| P17 | For V2 hard-delete drafts only, archive master records, preserve issued documents and cancellation reasons; financial/tax review before release. | **Master archival (Phase 4) & pre-intent draft deletion (Phase 5) approved & implemented**; cancellation workflow deferred |

## Open decisions (owner review)
| ID | Question | Recommended direction / risk |
|---|---|---|
| O01 | Are existing V1 records real client data or trial records? Are existing users owners of separate businesses? | **Confirmed (28 Dec 2026):** All existing local records (2 users, 4 invoices) are trial/testing records; only local MongoDB is used currently. Create a brand-new `super_admin` via interactive bootstrap; do not promote or delete legacy records. |
| O02 | Exact tax handling/required fields: registrations, exempt/nil/zero-rated cases, places of supply, HSN/SAC, discounts, rounding, financial year and challan rules? | Confirm with applicable official rules and qualified reviewer; no automatic legal assumptions. |
| O03 | Which finalized edit/cancel/correction and number-gap policy is acceptable? | Preserve historical totals and legally appropriate corrections; no overwrite by number. |
| O04 | Is company profile visibility page-only or field-specific? | **Confirmed (28 Dec 2026):** Page-only visibility (`visibility.showCompanyProfile`). Hidden profile blocks owner API/UI/assets; future authorized documents still print approved issuer fields. |
| O05 | Email provider, verified sender identity, recipient confirmation, audit retention and quotas? | Approve after local development; fail safe if not configured. |
| O06 | Template exact designs, supported columns/units/branding and multilingual requirements? | **Partially confirmed (Phase 6):** One A4 portrait standard family per type (`invoice` conditional GST/non-GST, `quotation` & `challan` preview foundations) + `industrial-invoice` code renderer; English labels + Unicode Roboto input. Full Hindi/Gujarati labels deferred. |
| O07 | Is admin authorized to access any tenant's document content or export? | **Confirmed (28 Dec 2026):** No. Super Admin manages company config and accounts only; cannot access client invoices/quotations/challans/customers/items. |
| O08 | Eligible commercial hosting tier and actual usage limits at pilot date? | Verify official terms; free plan is not a guaranteed SLA. |
| O09 | Exact backup retention/recovery policy, pilot uptime target and asset size limits? | Approve after measuring; before live onboarding. |
| O10 | Should quotations/challans convert to invoices or support expiry/delivery status in v2 initial release? | Useful optional enhancements after core creation/view works; approve before coding. |

## Decision update template
- ID / date / approved by:
- Decision and reason:
- Alternatives considered:
- Affected requirements, schema/API, tests and phases:
- Migration or compatibility consequences:
- Status: confirmed / superseded / deferred.

## Recorded approvals (28 December 2026 — Phase 1 authorization)
- **Approved by:** Project owner (explicit Phase 1 prompt).
- **Decisions confirmed for Phase 1:**
  - `O01`: Existing local MongoDB users (2) and invoices (4) are trial/testing records; preserve locally without deleting or auto-assigning roles; create a completely new `super_admin` via `npm --prefix server run bootstrap:admin`.
  - `P03` & `AUTH-01`: Disable public signup on both server (`/auth/signup`, `/api/v2/auth/signup`) and client UI; introduce `/api/v2` versioning.
  - `P04` & `AUTH-02/03`: HttpOnly cookie-based JWT authentication (`__Host-billmitra_session` in prod, `billmitra_session` in dev, `SameSite=Lax`, 8h TTL, `HS256`, `iss`/`aud`), DB-backed `status`/`role`/`authVersion` verification, logout-all-sessions revocation, Origin + custom CSRF header (`X-BillMitra-CSRF: 1`). No URL tokens, no Bearer fallback, no JWT in response body or browser storage.
  - **Password policy:** Minimum 15 characters for newly created/reset accounts, max 72 UTF-8 bytes (bcrypt safe limit), passphrases/spaces allowed, never trimmed/altered; preserve compatibility with existing hashes.
  - **Testing & deps:** Node.js built-in `node:test` + `supertest`; approved `cookie-parser`, `helmet`, `express-rate-limit`, `@types/cookie-parser`, `@types/supertest`.
  - **Git hygiene:** Untrack `server/.env` and 3 `server/uploads/*.pdf` files via `git rm --cached` while keeping local files intact.
- **Unchanged / deferred:** `P02`, `P05`–`P13`, `P17`, `O02`, `O03`, `O05`, `O06`, and `O08`–`O10` remain unapproved pending their respective phases. No deployment authorized.

## Recorded approvals (28 December 2026 — Phase 2 authorization)
- **Approved by:** Project owner (explicit Phase 2 prompt; Phase 1 manual browser verification and local Super Admin bootstrap confirmed complete).
- **Decisions confirmed for Phase 2:**
  - `P01`: Single owner per business via unique `businesses.ownerUserId`; one shared app/API/DB; no staff accounts or membership collection.
  - `O04`: Page-only company profile visibility (`visibility.showCompanyProfile`), enforced in both backend API/asset routes and frontend UI; owners cannot edit company info.
  - `O07`: Super Admin has NO automatic access to client financial documents, customers, or items.
  - `P14`: Administrative `activity_logs` collection recording business creation, profile/owner updates, suspension/reactivation, password reset, visibility, and branding asset updates — no secrets/hashes/tokens/full bank account numbers/raw images.
  - `P15`: Compressed, immutable, versioned branding assets (`logo`, `signature`, `stamp`, `payment_qr`) stored in MongoDB `assets` collection via `sharp` (`<= 2 MiB` upload, `<= 512 KiB` stored, `<= 1600 px`, `<= 16 MP`). No generated PDFs stored.
  - `P16`: Temporary password on onboarding and admin reset (15–72B policy), `mustChangePassword: true`, `authVersion` revocation of all prior sessions.

## Recorded approvals (28 December 2026 — Phase 3 authorization)
- **Approved by:** Project owner (explicit Phase 3 prompt; Phase 1 and Phase 2 manual browser verification confirmed complete).
- **Decisions confirmed (`P11`):**
  - React Router (`react-router-dom`) for URL-based protected routing with role guards.
  - Locally bundled Tailwind CSS v4 (`@tailwindcss/vite`) and locally bundled Poppins (`@fontsource/poppins`, OFL); runtime Tailwind/Google Fonts CDNs removed.
  - Navy (`#172554`) and Blue (`#2563EB`) design tokens with Light, Dark, and System theme support (`ThemeProvider`).
  - Collapsible desktop sidebar, compact sticky header, accessible mobile drawer, and contextual mobile bottom navigation containing only real implemented routes.
  - Custom reusable accessible UI components (`Button`, `ConfirmDialog`, `StatusBadge`, `Pagination`, `FeedbackStates`, `Icons`); no external UI framework or global state library (native React hooks + Context only).

## Recorded approvals (28 December 2026 — Phase 4 authorization)
- **Approved by:** Project owner (explicit Phase 4 prompt; owner confirmed *"All Phase 3 manual browser tests passed successfully."*).
- **Decisions confirmed for Phase 4:**
  - **Customer duplicate handling:** Advisory tenant-scoped warning (includes archived matches, excludes self on edit) with explicit owner confirmation (`confirmDuplicates: true`); never auto-merge.
  - **Unified item master:** Single `items` collection covering `product`, `service`, and `job_work`.
  - **Master-record deletion (`P17` partial):** Archive and restore only; NO permanent deletion and NO `DELETE` endpoints. (Document lifecycle/cancellation portions of `P17` remain unapproved for Phase 5.)
  - **Optional item codes:** Trimmed, display preserved, case-insensitive unique per business (including archived) via partial unique compound index; items without codes never collide; no auto-generation.
  - **Units:** Common UI suggestions (`PCS, NOS, KG, G, MTR, SQM, LTR, BOX, SET, HR, DAY, JOB, LOT`) plus custom unit input; no separate unit collection.
  - **Default rate (INR):** Optional, editable in future documents, exact `Decimal128` storage serialized as decimal string or `null`, 0–4 decimal places (max `999999999.9999`); blank `null` distinct from `'0'`; reject negatives, scientific notation, >4 decimals, > max.
  - **HSN/SAC field:** Optional digits-only string preserving leading zeroes; GST rates, lookups, and calculations deferred to Phase 5.
  - **Forms & keyboard shortcuts:** Dedicated URL-based responsive pages; `F2` to save, `Escape` to safely cancel, native keyboard navigation.
  - **Excel import/export:** Deferred until core billing features are complete.
  - **Zero new dependencies** added in Phase 4.

## Recorded approvals (28 December 2026 — Phase 5 authorization)
- **Approved by:** Project owner (explicit Phase 5 prompt; owner confirmed *"All Phase 4 final reliability verification and manual browser tests passed successfully."*).
- **Approved portions (`P02`, `P06`, `P07`, `P08`, `P17`, `O02`, `O03` partial):**
  - Unified V2 `documents` & `document_sequences` collections; single engine for invoice/quotation/challan (only invoice draft/calculation workflows enabled in Phase 5).
  - Ordinary domestic GST (regular GST-registered supplier only, inclusive & exclusive modes) and approved non-GST commercial invoices. Special regimes (composition, bill of supply, export/SEZ, zero-rated, RCM, cess) deferred.
  - Optional item-level tax defaults (`taxClassification`, `defaultGstRate`, `priceIncludesGst`) with validated transaction overrides.
  - Item-level percentage and fixed discounts only; overall/post-supply discounts deferred.
  - Server-authoritative `decimal.js` arithmetic (`INR_LINE_V1`) + integer paise totals; two-decimal totals with no automatic whole-rupee round-off.
  - Indian financial-year (`Asia/Kolkata`, April–March) numbering with admin-controlled prefix (`1..4` uppercase alphanumeric) and starting number (`1..99999`), locked after first reservation, `<= 16` chars (Rule 46(b)).
  - Current India business date captured at acceptance (no owner backdating/future dating).
  - Saved or one-time customer & saved or manual lines; editable drafts + immutable issued records; draft deletion only prior to accepted issuance intent; standalone-safe durable reservation & recovery.
- **Still deferred/unapproved:** Statutory corrections/cancellations, legacy migration, special tax regimes, production GST compliance sign-off, production PDF download/print/sharing (Phase 10).

## Recorded approvals (29 December 2026 — Phase 6 authorization)
- **Approved by:** Project owner (explicit Phase 6 prompt; owner confirmed *"All Phase 5 final reliability verification and manual browser tests passed successfully. Proceed with Phase 6 template management and rendering architecture planning. Keep real GST invoicing blocked until the required statutory review is completed."*).
- **Decisions confirmed (`P05`, `P09`, `O06` partial):**
  - Two unified template creation methods sharing one `templates` collection, registry, DTO, security rules, and PDF engine: (1) validated declarative JSON imported/edited in Super Admin portal (no deploy required); (2) developer-created TypeScript renderers registered statically in codebase (`industrial-invoice@v1`).
  - No drag-and-drop designer, no arbitrary JS/TS execution, no permanent PDF storage.
  - One A4 portrait standard template family per document type (`invoice` conditional GST/non-GST, `quotation` and `challan` preview foundations).
  - Benchmarked `pdfmake@0.3.16` vs `PDFKit@0.21.0`; selected **`pdfmake@0.3.16`** (lower RSS delta `32.16 MB` vs `88.38 MB`, native declarative layout, built-in `setUrlAccessPolicy`/`setLocalAccessPolicy`, bundled Apache-2.0 Roboto `.ttf` with `₹`). Only `pdfmake` is installed in `server/package.json`.
  - Super Admin assigns exact published template version per business and document type; Business Owners cannot override. Published versions are immutable; retirement blocks new assignments while keeping existing assignments and historical rendering intact.
  - Synthetic dummy-data previews only for Super Admin (`businessId`/`customerId`/`documentId` rejected).
  - English document labels with tested Unicode input (`Roboto`); full Hindi/Gujarati label localization deferred.
  - **Independent real-issuance gate remains closed:** `realIssuanceEnabled: false` even with `resolveAssignedTemplateVersion` connected. GST statutory review remains pending.

## Recorded approvals (29 December 2026 — Phase 7 authorization)
- **Approved by:** Project owner (explicit Phase 7 implementation prompt).
- **Approved dependency:** `pdfjs-dist` (`6.5.438`, client-only, local Vite worker, lazy-loaded, zero CDN) for shared responsive PDF viewing in both Super Admin template previews and Business Owner invoice draft previews. No second PDF generation engine.
- **Confirmed boundaries:** Invoices only (`quotation`/`challan` deferred to Phase 8, full history to Phase 9, production print/download/WhatsApp/email to Phase 10, dashboards to Phase 11); explicit draft saving only; zero `localStorage`/`sessionStorage` financial persistence; **`realIssuanceEnabled: false`** strictly preserved until statutory review and explicit activation approval.

## Recorded approvals (29 December 2026 — Phase 8 authorization)
- **Approved by:** Project owner (explicit Phase 8 implementation prompt; owner accepted Phase 7).
- **Decisions confirmed for Phase 8:**
  - Single shared `documents` collection with immutable `type: 'invoice' | 'quotation' | 'challan'`.
  - Quotations reuse `INR_LINE_V1` for **estimated** totals only; optional `validityDate`, `referenceNumber`, `deliveryLeadTime`; draft lifecycle only (conversion to invoice and commercial statuses deferred).
  - Delivery challans use a separate quantity-first `CHALLAN_VAL_V1` valuation engine with optional `declaredUnitValue` (`null` distinct from explicit `'0'`), `none | partial | complete` summary, movement purpose, delivery address, and optional transport details; zero GST/discount/stock/e-way-bill logic.
  - Independent `INV`/`QT`/`DC` financial-year sequences; zero sequence allocation during draft/preview/blocked issuance.
  - Validated template publication and fixed admin assignment unlocked for `quotation` and `challan` (lifting Phase 6 `PREVIEW_ONLY_DOCUMENT_TYPE` block).
  - **Non-negotiable:** `realIssuanceEnabled: false` strictly enforced server-side for GST invoices, non-GST invoices, quotations, and delivery challans.

## Recorded approvals (31 December 2026 — Phase 9 authorization)
- **Approved by:** Project owner (explicit Phase 9 implementation prompt).
- **Decisions confirmed for Phase 9:**
  - Single unified Document History page (`/documents/history`) backed by the existing `documents` collection (no duplicate history collection); dedicated draft lists preserved.
  - All document types & statuses shown by default with type, status, number/customer snapshot search, explicit date-field (`updatedAt|createdAt|documentDate`), inclusive India date range, financial-year intersection, and bounded pagination (`limit <= 50`).
  - Read-only document details & immutable on-demand historical PDF rendering (`GET /api/v2/documents/:id/historical-preview`) using captured snapshots, captured `templateVersionId` (incl. retired), and captured tenant-scoped `brandingAssetIds`.
  - Eligible `draft` and `issued` documents can be copied into new independent validated drafts; `issuance_pending` remains strictly read-only.
  - Quotation/challan-to-invoice conversion remains deferred.
  - Legacy V1 read-only audit only (no migration framework/execution without eligible records, verified backups, and separate approval). Original trial PDFs untouched.
  - **Non-negotiable:** `realIssuanceEnabled: false` strictly preserved across all document types and tax modes.

- **Decisions confirmed for Phase 10 (31 December 2026):**
  - Shared document action architecture across invoices, quotations, and delivery challans (preview, print, download, WhatsApp, email) reusing the authoritative server PDF pipeline and lazy local `PdfCanvasViewer`.
  - Native browser A4 PDF printing of the server PDF Blob (hidden same-origin iframe with honest `Open PDF` fallback) and direct Blob download with safe standardized filenames (`Invoice-INV-26-27-00001.pdf` / `Invoice-DRAFT-YYYY-MM-DD-rN.pdf`; pending reserved numbers never exposed).
  - Draft printing/downloading allowed with mandatory `DRAFT` watermark; external sharing of drafts requires an explicit confirmation checkbox before native share or manual composer actions activate.
  - Free sharing only initially: Web Share Level 2 PDF file sharing (2-step **Prepare PDF → Share PDF** on HTTPS/supported browsers) with manual download-and-attach fallbacks (`wa.me` and `mailto:`) and copyable recipient/subject/message. No paid messaging APIs, no SMTP, no public document URLs, no permanent PDF storage.
  - Conservative international phone normalization with explicit `+91` default toggle for 10-digit numbers; email validation rejecting header-injection characters.
  - Scoped `Alt+P` (Print) and `Alt+D` (Download) shortcuts on preview/details pages only (ignored inside inputs, textareas, selects, `contentEditable`, dialogs, or busy/ineligible states).
  - Honest status messaging only — zero fabricated sent, delivered, read, or printed tracking.
  - **Non-negotiable:** `realIssuanceEnabled: false` strictly preserved across all document types and tax modes.

- **Decisions confirmed for Phase 10.1 (1 January 2027):**
  - Global master issuance lock (`realIssuanceEnabled`) + independent per-category controls (`gstInvoice`, `nonGstInvoice`, `quotation`, `challan`), all defaulting to `false` and failing closed.
  - Shared 5-stage recoverable completion workflow extended across Invoice, Quotation, and Delivery Challan (dedicated `CHALLAN_VAL_V1` branch), reusing `draft → issuance_pending → issued` lifecycle and immutable historical snapshots.
  - Keyboard contract: `F2` remains **Save Draft**; `Ctrl+Enter` opens the **DocumentCompletionDialog** (never auto-confirms).
  - Completion success reuses `/documents/history/:id?type=<type>&completed=1` (presentation-only; checks authoritative `doc.status === 'issued'`).
  - Isolated local sandbox (`billmitra_sandbox`, loopback `127.0.0.1:5100` / `127.0.0.1:3100`, distinct cookie `billmitra_sandbox_session`, `TINV`/`TQT`/`TDC` prefixes, unremovable red `TEST DOCUMENT — NOT FOR BUSINESS USE` banner on every PDF page, `TEST-` filenames, mocked external share handoffs).
  - **Non-negotiable:** Normal dev & production real issuance remains strictly disabled (`503 REAL_ISSUANCE_DISABLED`) pending statutory review and explicit activation approval.
