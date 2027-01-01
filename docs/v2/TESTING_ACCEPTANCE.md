# Verification and release acceptance matrix

Testing must be evidence-based. Use isolated local/test MongoDB and synthetic accounts/records, not existing business data. Existing V1 had typecheck/build and 16 reported API smoke tests, no configured automated suite or interactive E2E. Capture new baseline. Choose minimal tools in Phase 0/1 (e.g. unit test runner and Supertest using createApp; browser E2E later). Do not claim a tool already installed.

| Test ID | Requirement | Scenario and expected result |
|---|---|---|
| T01 | AUTH-01 | Direct POST legacy or new signup: no account created; UI no signup. |
| T02 | AUTH-02 | Login admin routes only as admin; owner guard returns wrong-role error for admin APIs; admin no default private-doc access. |
| T03 | AUTH-02 | Provision one owner; repeated email/duplicate ownership conflict; interrupted create recovers safely. |
| T04 | AUTH-03 | Suspended owner cannot login or act with previous cookie/token; reset invalidates old sessions; reactivation policy explicit. |
| T05 | AUTH | Invalid/expired session and query token rejected; secure cookie / Bearer design verified, CSRF/origin and CORS negative tests, no leakage; login rate limits. |
| T06 | Isolation | Seed A/B: each CRUD/list/search/filter/detail/PDF/render/email/asset/sequence and aggregate returns only A or B. Use valid foreign IDs in URL, body, conversion/duplicate and references. No existence leak; legacy path cannot bypass. |
| T07 | ADM-02/03 | Owner PATCH company rejected; admin edits succeed; hidden profile API blocked, route hidden, printable issuer context still available. Private admin notes absent. |
| T08 | ADM-04 | Owner cannot choose template via UI or payload; assignment only allowed published matching type; unassigned prevents issue; retiring version does not break old documents. **Pass (automated API/DB, `phase6.test.ts`, 29 Dec 2026); manual browser QA pending.** |
| T09 | MSTR-01/02 | Search/create/edit/archive/restore customer and unified item/service/job-work; duplicate warning/confirm; case-insensitive item code uniqueness (incl. archived); exact `Decimal128` rate round-trip; invalid payloads rejected; cross-tenant `404`; Super Admin `403`; no `DELETE`. **Pass (automated API/DB, `phase4.test.ts` 4/4, 28 Dec 2026); manual browser QA pending.** |
| T10 | DOC-01 | Exact `decimal.js` `INR_LINE_V1` fixtures: exclusive/inclusive, non-GST, mixed rates, intra/inter (`CGST+SGST`/`CGST+UTGST`/`IGST`), discounts, half-up fractional, odd-paise allocation, invalid bounds, overflows. **Pass (`documentCalculation.test.ts` 3/3, 28 Dec 2026); qualified GST review pending.** |
| T11 | DOC-01 | Server-authoritative calculation; tampered totals rejected (`400`). **Pass (`phase5.test.ts`, 28 Dec 2026).** |
| T12 | DOC-01/02/03 | Invoice draft/calc enabled; `quotation`/`challan` blocked (`403 DOCUMENT_TYPE_NOT_ENABLED`). **Pass (`phase5.test.ts`, 28 Dec 2026).** |
| T13 | DOC-06 | Concurrent same-draft & separate-draft issuance, idempotent replay/conflict, Indian FY (`Asia/Kolkata`) boundary, prefix conflict & lock. **Pass (`documentNumbering.test.ts` 3/3, `phase5-recovery.test.ts` 2/2, 28 Dec 2026).** |
| T14 | DOC-06 | Revision conflict, pre-intent draft delete only, `issuance_pending` & `issued` immutable locks, mandatory preview `expectedRevision`, post-delete duplicate idempotent recovery. **Pass (`phase5.test.ts`, `phase5-recovery.test.ts`, `phase7.test.ts`, `phase7-reliability.test.ts`, 29 Dec 2026).** |
| T15 | DOC-06 | Mutating customer/item/company post-issuance leaves issued snapshot unchanged. **Pass (`phase5.test.ts`, 28 Dec 2026).** |
| T16 | DOC-07 | Save never writes generated PDF; download/email generate buffer or stream, authenticated; no server/uploads writes or persistent PDF assets; restart still renders. |
| T17 | DOC-04/05 | Paginated mixed docs stable sort, type/date/search filters, direct deep link, back/reload; details correct for each type. |
| T18 | ACT-01/02 | A4 single + multiple page with long line descriptions, logo/stamp, INR and approved language scripts; readable text, repeated headers, no clipping/overflow; print excludes app UI and matches saved values. |
| T19 | ACT-03 | Native share supported case yields PDF file; unsupported/desktop case downloads and prepares WhatsApp text; no false automatic attachment or sent state; unauthorized document never shared. |
| T20 | ACT-04 | Mock HTTP mail provider acceptance, rejection, timeout/unknown, retry/idempotency and disabled config; confirmed recipient; correct PDF; fallback mailto/download manual. No real recipient send in tests. |
| T21 | DASH-01 | Counts by type/date/status and exact issued-invoice sum matches seeded fixtures; not receipts; cross-tenant aggregation blocked. |
| T22 | UX-01 | At 360/390/768/1024/1440px editor/history/view/admin/master flows, touch targets, mobile keyboard, stable editor-preview state, no hidden actions. |
| T23 | UX-02 | Complete creation/selection/save with keyboard; Tab/Shift+Tab, Enter, arrows, dialog Esc, focus return, text input not hijacked, dirty draft warning, no duplicate action on held key. |
| T24 | INF-01 | Sleeping/unavailable API simulation: no logout except confirmed auth failure, real connection/loading state and retry with draft preserved; no duplicate writes. |
| T25 | INF-01/02 | Build reproducible with configured env, exact CORS, SPA refresh fallback, secure HTTPS/session; no dependency on disk; actual provider policy and quota verified before pilot. |
| T26 | Migration | Legacy counts/IDs/ownership/values preserved, original tax not recalculated, duplicates quarantined, dry-run/rerun idempotent, old rendering uncertainty documented; prove restore and verify rollback. |
| T27 | Security | Invalid/oversized ids/body/asset bytes, malicious HTML, remote image URLs, mass assignment, password/hash/secret leaks; sanitize output, restrict renderer resources, production defaults safe. |
| T28 | Reliability | Render/email failure after save leaves saved document intact; bounded resource use/concurrency, timeout closes resources, no unhandled rejections. |
| T29 | Regression | Existing supported auth, invoice and PDF use cases work after each compatible phase; intentional deviations documented. |
| T30 | Performance | Measure searches, issue, dashboard and PDF at representative pilot volumes; report actual p50/p95, memory, payload size and cold start; set targets after baseline, no invented results. |

## Build and release checks
- root npm run typecheck and npm run build; verify both client and server. Run actual lint/test scripts only if present; root npm run dev and separate commands locally. Check production startup from compiled server and client route fallback.
- Dependency/security review, exact runtime and lockfile compatibility, no tracked secrets, safe env examples, no production PII fixtures. Test account reset/suspension and auth boundary failure.
- Browser tests desktop and mobile before release, not only API smoke. PDF inspect actual output including pages and assets.
- Confirm commercial host terms and backup restore; migration owner approval before any data writes. No deployment without separate approval.
- Status definitions: Not run / Pass / Fail / Blocked. Report command/date/test env/evidence, failure reason, existing vs introduced issue. A build passing is not proof of functionality or production readiness.

## Phase 10 Manual Browser QA Checklist (pending owner verification)
- Preview/Print/Download/WhatsApp/Email visible on Invoice, Quotation, Challan previews, Document Details, and overflow menu on Document History rows/cards (hidden for `issuance_pending`).
- Print opens native browser A4 PDF print dialog with crisp PDF content (not app shell or dark-mode chrome); fallback `Open PDF in New Tab` works if blocked.
- Download saves safe standardized filenames (`Invoice-DRAFT-YYYY-MM-DD-rN.pdf`, `Invoice-INV-26-27-00001.pdf`, etc.).
- WhatsApp & Email dialogs require explicit draft confirmation checkbox before external sharing; `+91` default toggle works; non-Indian `+44...` accepted; invalid phone/email rejected.
- On HTTPS/mobile browser, 2-step **Prepare PDF → Share PDF** opens OS share sheet and handles cancel honestly; on desktop/HTTP, manual `Download PDF` + `Open WhatsApp Chat` / `Open Email Composer` + Copy buttons work cleanly.
- `Alt+P` and `Alt+D` trigger Print/Download on preview/details pages and are ignored inside inputs/dialogs.
- Dark/light modes and `360px`–`1440px` viewports show no clipping or horizontal overflow.

## Phase 10.1 Manual Browser QA Checklist (pending owner verification)
- Normal app (`npm run dev`, `localhost:3000`): confirm **Complete Invoice / Quotation / Challan** are visibly disabled with clear lock reason; `Save & Preview` + Print/Download/WhatsApp/Email continue working on drafts.
- Isolated sandbox (`npm run sandbox:setup` then `npm run sandbox:dev`, `127.0.0.1:3100`): confirm persistent red **`SANDBOX — TEST MODE`** banner across all business pages.
- Test completing: GST invoice, non-GST invoice, quotation, qty-only challan, and valued challan using **`F2`** (Save Draft) and **`Ctrl+Enter`** (opens confirmation; never auto-confirms).
- Confirm independent `TINV`, `TQT`, `TDC` numbers, completion success view on `/documents/history/:id?completed=1`, `TEST-` filenames, red `TEST DOCUMENT — NOT FOR BUSINESS USE` banner on every PDF page, mocked WhatsApp/Email share handoffs, history filtering, issued-doc duplication, and zero impact on normal `billmitra` DB.
