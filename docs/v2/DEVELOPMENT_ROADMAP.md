# Incremental implementation roadmap

Status: **Phases 0–7 accepted; Phase 8, Phase 9, Phase 10 & Phase 10.1 implemented and automated-verified (`84/84` PASS across `24/24` suites, live `billmitra` DB verified with `invoices: 0`; awaiting owner manual browser QA). Phase 11 is not authorized.** Real document issuance remains blocked (`realIssuanceEnabled: false`, all 4 flags `false`) pending statutory review and explicit owner activation approval.

| Phase | Scope / requirements | Acceptance gate |
|---|---|---|
| 0 | Read-only repo audit, PRD, decisions, schema/API/lifecycle/migration review, baseline checks | Actual repo reconciled with V1 docs; risks/proposals reviewed; owner approves foundation scope. |
| 1 | Auth/security foundation AUTH-01/02/03, tenant guards, tests | No public signup or query token bypass; active identity and role guard; safe legacy access; secrets review; isolated test cases. |
| 2 | Admin provisioning and company profile ADM-01/02/03 | Admin-only creation/reset/suspend, single owner, separate company config & visibility, audit; owner API cannot mutate. |
| 3 | Responsive shell and routing UX-01/02 | Protected role URLs, page layout, reusable keyboard-friendly primitives; local bundled styles; verified browser navigation. |
| 4 | Customer/item masters MSTR-01/02 | CRUD/archive, scoped queries/search/pagination and selection contracts; no stock/payments. |
| 5 | Shared document data/calculation/lifecycle DOC-06/07 | Reviewed tax, numbering, validation and migration decisions; exact calculation fixtures, unique/idempotent generation, snapshots, secure draft/issue services. |
| 6 | Fixed versioned templates and rendering ADM-04 | Publish/preview/assign approved versions, history fidelity, canonical render contract and measured renderer choice. |
| 7 | Invoice editor and dedicated viewer DOC-01/05 | End-to-end invoice draft/issue/view with correct template, GST/non-GST scenarios, keyboard and mobile. |
| 8 | Quotation/challan DOC-02/03 | Type-specific fields/validation/numbering and rendering reuse; conversion only if approved. |
| 9 | Combined history & approved migration DOC-04/06 | Paginated searchable history + detail, controlled V1 reconciliation or preserved legacy view; no data loss. |
| 10 | Print/PDF/WhatsApp/email ACT-01..04 | Canonical multipage PDF on-demand, print and native/manual share fallbacks; approved email adapter if feasible; no disk PDF. |
| 11 | Business/admin dashboards DASH-01/ADM-01 | Accurate scoped metrics, recent docs, quick actions; never label invoiced as collected; privacy. |
| 12 | Release readiness INF-01/02 | Security/QA/performance/backups, verified hosting policy and staging, owner approves deployment. |

## Phase 0 — first Antigravity task (no source changes)
- Read docs and inspect repo, Git changes, packages, current schemas/routes/functions and deployment configs. Do not display .env contents or credentials. Identify current project state and compare with V1_BASELINE.md.
- Establish baseline in local/sandbox env: typecheck and build, lint/tests if present; if command pulls network packages, performs DB writes or touches production, stop/seek authorization or mark not run. Do not terminate someone's processes.
- Identify safe transition path for signup, role/tenant model, legacy invoices, account mapping, auth/session strategy and template/data migration. Document current indexes and sanitized counts only if safe/test DB authorized; no live DB access required.
- Review P/O items by phase; present explicit options and recommendation. O01 (legacy data ownership) and auth/migration decisions before Phase 1; tax/lifecycle before Phase 5; email/hosting at later gates.
- Deliver audit findings, approved-versus-proposed list, impact map, file-level Phase 1 plan, test cases and rollback plan. Only owner can authorize coding. Update planning state if allowed; no application code.

## Phase 1 — auth + tenant foundations (after approval)
Inspect existing useAuth, api.ts, auth middleware/service/routes, User model, env/app. Add approved role/effective business relationship, secure admin bootstrap, no public signup, hardened session/revocation and authorization, compatibility controls on V1 endpoints. Preserve current owners/data until mapped; legacy users fail safely or approved migration pathway, not implicit admin. Add regression tests using isolated DB. Gate: authentication, tenant A vs B attempts, suspension/reset/session and CORS/CSRF, no URL tokens; explicitly explain legacy auth behavior.

## Phase 2 — admin provisioning / company
Admin routes, controller/services/validators/models from approved schema; single owner atomic/recoverable onboarding; access/status, reset, admin-owned company and page visibility, asset validation; read-only owner context. Record safe activity. Admin shell may be minimal until Phase 3. Template assignment schema may be deferred to Phase 6, show setup required rather than fake assignment. Gate: no second owner, rollback failed creation, profile hidden via direct API, still render printable issuer fields, no admin leaking private financial data.

## Phase 3 — shell, routing, UI foundation
Implement actual role-specific route layouts and reusable accessible forms, searchable selects, dialog, list and feedback primitives. Keep existing invoice editor reachable only through approved transition path. Verify route reload/back, direct access, desktop/mobile, keyboard focus and no logout on timeout. No feature placeholders labeled complete. Avoid broad redesign that breaks operations.

## Phase 4 — masters
Customer and item/service/job-work endpoints and client lists/forms; bounded search, validation, pagination and archive; selectable reusable data; one-off entry remains possible later. Tests for invalid/foreign IDs and historical independence; do not add inventory or payment features.

## Phase 5 — shared document engine
Resolve O02/O03 and review P02/P06/P07/P08/P17 before coding. Implement approved model, exact tax calculation contract, per-type validation, atomic sequence, retry-safe issuance, snapshot persistence, revision control, draft/final rules, no PDF on save. Template reference may fail setup until Phase 6. Provide test fixtures and isolated migration dry-run plan; never modify existing invoice collection without explicit approval. Validate mixed/exempt/non-GST cases and concurrent issue.

## Phase 6 — template/renderer
Benchmark with sample data and actual constraints (free-tier memory, long docs, fonts/INR); get owner approval of layouts and format. Implement known renderer registry, immutable published versions, admin preview/assign and asset refs; verify historical output stays stable after profile/template edits. No arbitrary HTML scripts and no generated PDF file cache. Do not claim full PDF integration until Phase 10.

## Phases 7–9 — document experience
7: Invoice editor + live preview and dedicated detail. GST/non-GST based on approved rules; saved/manual customer/item, keyboard navigation, draft safety, correct totals, issuance. 8: Reuse engine for quotation/challan with distinct validation and design; only approved transitions/conversion. 9: Unified history and filters, specific view, access and pagination; legacy read-only support or approved migration with count/amount parity, isolation, restore rehearsal and no accidental deletion. Repeat browser and API tests.

## Phase 10 — direct actions
On-demand PDF bytes, renderer parity and multi-page output, browser print, native file share fallback and saved recipient WhatsApp text. Optional verified HTTP email provider with attachment and recipient confirmation; manually test fallback without sending real mail. Clearly reflect success/error/unknown, no duplicate invoice or email under retry. Prove no generated file created at rest after save/render.

## Phase 11 — dashboards
Business aggregates by date/type and issued status, recent docs, shortcuts; quote/challan never added to billed invoice total; admin business status/template counts. Efficient scoped queries; no payment reporting. Check sums with deterministic fixture.

## Phase 12 — release
Check TESTING_ACCEPTANCE.md, critical security/dependency review, browser QA, performance and host resource limits, backup/restore and migration rollback. Verify provider terms, configure custom domain only with approval, stage test, pilot onboarding checklist. Upgrade infrastructure if real demand/reliability warrants it.

## Phase report template
- Requested phase and requirement IDs:
- Approved decisions / open blockers:
- Summary and files created/modified/deleted:
- Schema/API changes + migration/backward compatibility:
- Dependencies/config changes:
- Tests (command, actual result, environment, evidence; not-run reason):
- Browser checks:
- Unresolved issues/risks and rollback:
- Docs/state updated:
- Completion status: blocked / partial / implemented-unverified / verified:
- Next phase recommendation (not authorization):
