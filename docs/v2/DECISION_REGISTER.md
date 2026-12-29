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
