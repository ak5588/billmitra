# Product requirements — BillMitra V2
Status: confirmed product scope with explicitly marked proposed refinements. Target: first 2–3 pilot businesses in India.

## Goal
A small business owner should be able to create a professional invoice, quotation or delivery challan quickly using information entered once, then view, print, download or share it without retyping. BillMitra is simpler than LB Trader: documents, not full accounting or inventory. Use INR and Indian business context initially.

## Actors and permissions
| Actor | Can | Cannot by default |
|---|---|---|
| Super Admin (platform owner) | Create business, create/reset owner credentials, edit company profile, enable/suspend access, control Company Profile page visibility, assign fixed templates per document type, see business configuration and operational summaries | Read owners' passwords; unrestricted access to customer lists or private financial documents |
| Business Owner | Login, manage own customers/catalog, create and access own documents, dashboard, approved document actions, read permitted company profile | Signup, create staff, manage other businesses, change company branding/profile, choose templates, administer platform |

Single owner per business. One account per business is the initial requirement; no staff or business switching. Super Admin controls account access, including suspension; existing session must stop working when suspended. Owner password change and admin password reset are proposed safety features. All authorization enforced on server.

## Requirements (IDs for tests and phase tracking)
| ID | Requirement | Acceptance outcome |
|---|---|---|
| AUTH-01 | Admin-created accounts only | Public signup is absent from UI and cannot create users via any API. |
| AUTH-02 | One owner per business | Admin creates business and one login; role routes and tenant data remain isolated. |
| AUTH-03 | Central access control | Admin can activate/suspend account; suspended account cannot login or use existing session. |
| ADM-01 | Admin dashboard and business directory | Admin can locate a business, see company details and account state; no password/hash exposed. |
| ADM-02 | Company profile managed by admin | Admin edits validated legal/business identity, address, contacts and branding; owner cannot change via direct requests. |
| ADM-03 | Profile visibility toggle | Owner can view the separate Company Profile page only when allowed; required issuer details remain on documents. |
| ADM-04 | Fixed per-business templates | Admin previews and assigns one supported invoice, quotation and challan template; editor has no free selector. |
| MSTR-01 | Customer/client master | Search, create, update, archive/restore customer info with advisory duplicate confirmation; historical documents independent of later edits (**Phase 4 implemented; awaiting manual QA**). |
| MSTR-02 | Item/service/job-work catalog | Unified catalog (`product`, `service`, `job_work`), optional unique code, custom units, optional exact `Decimal128` rate (0–4 decimals), optional leading-zero HSN/SAC; no stock movement or GST calculations (**Phase 4 implemented; awaiting manual QA**). |
| DOC-01 | Invoice | User selects GST or non-GST mode when permitted, selects customer, adds catalog or manual lines, sees totals and saves. |
| DOC-02 | Quotation | User prepares clear itemized quote with applicable taxes/terms; not counted as an issued invoice. |
| DOC-03 | Delivery challan | User prepares a delivery/job-work document with recipient/delivery details and quantities; distinct validation and tax treatment. |
| DOC-04 | Document history | One page with document-type filters, search, date filters, pagination and direct actions; tenant scoped. |
| DOC-05 | Dedicated document view | Stable authenticated view for each saved document type, responsive desktop/mobile, assigned template. |
| DOC-06 | Historical fidelity | Finalized record retains original issuer/recipient/line/tax/asset/template-version snapshot; no unintended changes after master edits. |
| DOC-07 | Data-only persistence | Save structured records, not generated PDF files; view, download, email or print generate on demand. |
| ACT-01 | Print | Clearly labeled print action opens platform-supported print flow without re-entry; no silent print promise. |
| ACT-02 | Download | One action provides a valid readable PDF with correct totals, numbering and page breaks. |
| ACT-03 | WhatsApp | Free native share of PDF when supported; download + prefilled WhatsApp text/manual attachment otherwise. No paid API dependency. |
| ACT-04 | Email | One-click send with generated attachment if configured and recipient valid; explicit recipient/confirmation where needed, manual email draft + attachment fallback. Never falsely claim sent. |
| DASH-01 | Business dashboard | Document counts, issued invoice value and recent documents plus new-document shortcuts; no payment/outstanding revenue claims. |
| UX-01 | Desktop/mobile | One responsive web client with optimal desktop editor+preview and mobile editor/preview/quick actions. |
| UX-02 | Keyboard accessibility | Predictable focus, keyboard-only editor/master/dialog workflows, visible focus and touch support. |
| INF-01 | Free-tier-first and portability | Develop cheaply on eligible free services; no persistent disk dependency; later migrate to VPS. |
| INF-02 | Custom subdomain | Use Trinetra-owned domain; development remains possible on localhost. |

## Pages and workflows
### Business portal
- Dashboard: date range, counts by document type, total finalized invoice value (not receipts), recent documents and quick actions.
- Invoices, Quotations, Challans: dedicated creation entries with shared editor, type-specific fields. New/continue draft when applicable. Document list/history may be reached by these entries.
- Documents: combined history with search, type/date/status filtering where implemented; separate read-only view for an individual document. Actions print, download, share, duplicate if approved; edit/cancel governed by lifecycle.
- Customers: searchable list, form, active/archive behavior; selection auto-fills document data and allows one-off manual recipient. No requirement to save every recipient.
- Items & Services: product/service/job-work types, item name, description, code, unit, default rate, tax defaults and active status; one-off manual lines allowed. No stock quantity tracking.
- Company Profile: read-only when admin enabled it; no route/API access when disallowed. Visibility does not remove required document header, branding or bank details that are intentionally printed.
- Settings: account identity, password change, reasonable appearance preferences. No admin-only switches.

### Super Admin portal
- Admin dashboard: business counts, active/suspended accounts, template counts; no fabricated usage.
- Businesses and Accounts: create business plus owner, assign/reset credentials securely, activate/suspend; avoid hard-deletion.
- Company configuration: company identity and branding, tax configuration, profile visibility, document defaults and numbering proposal. Owner view is not editable.
- Templates: supported template catalog, preview using synthetic data, versioning and one fixed assignment per business/type. Full visual designer is out of scope.
- Administrative activity: meaningful changes (business created, credentials reset, suspended, profile/template updated); no credentials or document contents in logs.

### Primary workflow
Admin onboards → owner signs in → selects document type → selects saved or manual recipient → picks saved or manual lines → reviews totals and preview → saves/finalizes → opens dedicated view → print/download/share. Keep draft intact during master selection, error, retry and responsive layout changes; avoid duplicate submissions.

## Scope exclusions
No stock counting, inventory transactions, purchasing, accounting/ledger, paid/unpaid/partial payment tracking, payment gateway, public signup, staff roles, native mobile apps, paid WhatsApp automation, subscriptions, AI, full template designer, or permanently stored PDF. No hard dependency on third-party service for core editing/saving/printing. Features not requested must not be implemented simply because a competitor has them.

## Candidate refinements requiring approval
Draft/final lifecycle and correction/cancellation behavior; conversion/duplication; financial-year numbering; exact GST and challan fields and statutory treatment; business-level feature flags; actual template format/assets; email provider and manual fallback copy. See DECISION_REGISTER.md. Do not treat suggestions as confirmed.
