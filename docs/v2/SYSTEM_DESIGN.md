# Target system design (Phase 1–2 implemented; Phase 3+ proposed)

**As-built note (28 December 2026 — after Phase 5):**
- **Implemented:** Modular monolith (`client/` + `server/`), React Router v7, `ThemeProvider`, `AuthProvider`, local Tailwind CSS v4 + `@fontsource/poppins`, HttpOnly cookie JWT (`HS256`), CSRF/Origin guard, `helmet`, rate limiting, `businesses` (additive tax config) + `assets` (`sharp`) + `activity_logs` + `customers` + `items` (additive optional tax defaults) + `documents` + `document_sequences`, pure `decimal.js` `INR_LINE_V1` calculator, Indian FY (`Asia/Kolkata`) numbering, and standalone-safe 5-stage recoverable issuance behind Phase 6 template feature gate.
- **Still proposed (NOT implemented):** Template registry/renderer (Phase 6), invoice/quotation/challan UIs, document history, PDF/print/WhatsApp/email, dashboards, deployment.
- **Known limitation:** On standalone MongoDB (without replica-set transactions), non-provisioning admin mutations return `auditRecorded: false` if `ActivityLog.create` fails after the primary write; full atomic audit guarantees require replica-set transactions (standard on Atlas) or a future approved pending-audit/outbox mechanism.

## Architecture
Keep a single modular monolith. Both roles use the same SPA and API. Independent client/server package manifests and lockfiles; existing root scripts retained. No npm workspaces, Nx, Turborepo, microservices, Redis or Kubernetes for initial scope.

```mermaid
flowchart TD
  B[Business owner] --> C[React Vite client]
  A[Super Admin] --> C
  C --> API[Express API: auth and tenant guards]
  API --> S[Domain services]
  S --> M[(MongoDB Atlas)]
  S --> R[Document renderer]
  R --> C
  R --> E[Optional HTTP email adapter]
  C --> P[Browser print and PDF download]
  C --> W[Native file sharing / manual WhatsApp]
```

## Client module map (illustrative, create as needed)
```text
client/src/
  app/                   # router, providers; App.tsx stays thin
  layouts/               # business and admin shell, responsive navigation
  components/            # truly shared forms, dialogs, table, search, feedback
  features/
    auth/
    admin/               # business provisioning, profile, template assignments
    dashboard/
    customers/
    items/
    company/
    documents/           # shared editor, history, detail, calculation preview
      components/
      hooks/
      services/
      types/
      utils/
      templates/         # only if canonical rendering architecture needs client definitions
    settings/
  services/api.ts        # existing central transport, evolve not duplicate
  hooks/
  types/
  utils/
```
Logical invoice/quotation/challan editors can be typed configurations/components within documents. Avoid three copies of the same editor. Old features/invoices remains until migration/cutover compatibility is approved. Pages compose domain components; generic controls have no invoice/tax knowledge. Use real URL routes, lazy load admin and heavy renderer where useful, account-scoped data/cache. Maintain draft state across preview or layout changes. Bundle CSS/fonts/runtime assets when practically possible (no CDN-only critical functionality).

## Server module map (illustrative)
```text
server/src/
  app.ts, server.ts
  config/
  middlewares/           # auth, tenant, role, CSRF/origin, error, rate limiting
  routes/                # auth, admin, business, customers, items, documents, templates
  controllers/           # HTTP mapping only
  validators/            # allowlists, request schemas, ID/date/number validation
  services/              # auth, business, customers, items, documents,
                         # calculation, numbering, template, rendering, sharing
  models/                # existing User/Invoice plus approved additions
  utils/                 # pure functions, not business service grab bag
  scripts/               # controlled bootstrap/migrations; no exposed secrets
  tests/                 # or co-located equivalent
```
Preserve the existing createApp() factory. Controllers never calculate invoices or decide authorization from untrusted request values. Services take a trusted actor context (userId, role, businessId) and use scoped DB queries/projections. Model validation is defense-in-depth, not a substitute for service guards. Dedicated typed interfaces for payloads, views and snapshots. Only create folders/files justified by an actual implemented feature.

## Authentication and isolation (P01/P04)
- Admin bootstrap out of band via secure local operator command or protected environment-based initialization (interactive secret, no default credential, no public bootstrap endpoint; do not use secret CLI arguments).
- Admin creates business + one owner atomically or via recoverable staged provisioning; unique normalized email and owner relationship; no abandoned account or duplicate business under retries.
- Proposed single first-party session: signed JWT set in HttpOnly, Secure production, host-only cookie, appropriate SameSite and expiration; no token in URL or localStorage for V2. Confirm same-site subdomain behavior and local development CORS. Use explicit allowed origin + credentialed fetch; reject unsafe cross-origin mutations, enforce CSRF token or robust origin defense, including auth/login; avoid wildcard CORS. Consider same-origin proxy if cross-site deployment needs it. If keeping a bearer mechanism temporarily, isolate legacy and do not accept query tokens.
- On each protected request validate token signature, expiry, authVersion, current user, role, business relation and ACTIVE state from server. Suspension, reset, logout/revocation and role changes invalidate appropriate sessions; do not trust claims alone. Error mapping and no accidental logout for a transient network timeout. Passwords hashed only, secure strength/length, login/reset limits, generic login failures. Never return hashes, secrets or transient credentials through list responses.
- Admin endpoints require super_admin role; business endpoints require business_owner + active business; deny admin-as-owner by default. Every document/master/asset/sequence request including aggregates and PDF scopes by trusted businessId. Verify referenced resources in same business. Reject or ignore supplied businessId, role, totals, assignment and company fields as appropriate. Do not disclose whether another business's resource exists.
- Profile visibility checked by server before returning full company profile; rendering gets only intended public/printable fields. Owner sees the issuer data necessary to produce a permitted document even when profile hidden. Explicitly exclude private admin notes/personal info.

## Rendering and sharing
Save/issue only structured data. One deterministic render model from snapshots + template version. Separate rendering from document persistence; a rendering failure never deletes a successfully saved record. View historical data at any time; PDF byte buffer/stream only on explicit request. No public upload folder or unauthenticated PDF links. Benchmark renderer options before choosing; secure assets, wrap/paginate, embed fonts. Shared render model and one renderer/verified output contract rather than separate drifting templates. See DOCUMENT_ENGINE.md.

## Performance and reliability
Bound page size and document lines/asset size; projections for list cards; query indexes; debounced search with abort/stale response protection. Dashboard aggregates within tenant with filters. Document save idempotence and optimistic concurrency. No background billing mutations or silent retries of unsafe requests. Log correlation ID and safe error code, not document text or credentials. Heavy renderer bounded concurrency, timeout and cleanup; no persistent cache or unbounded memory. Graceful shutdown and Mongo connection reuse; health endpoint remains lightweight. V1 build/test scripts remain until explicit migration.

## Architectural responsibilities
Client presentation and live estimate; server authoritative validation and calculation; MongoDB source of truth; renderer only presentation; delivery adapters only delivery; admin config controls defaults. Changes to company/master/template must never mutate issued documents. No runtime framework/vendor dependence in domain logic.

## Phase 6 As-Built — Template & PDF Rendering Boundary
- Selected engine: **`pdfmake@0.3.16`** (see [RENDERER_BENCHMARK.md](RENDERER_BENCHMARK.md)), bundled local Apache-2.0 Roboto `.ttf` fonts (`server/src/assets/fonts/`), zero headless browser runtime, zero disk persistence.
- `pdfmake.setUrlAccessPolicy(() => false)` and `pdfmake.setLocalAccessPolicy(...)` restrict access strictly to bundled fonts (zero SSRF/LFI).
- Bounded render pool: max `3` concurrent renders, max `10` queued (`503 RENDER_OVERLOADED`), `5 MiB` / `50 pages` ceilings (`413`).
- Two unified creation paths (`declarative` JSON import + static `code_renderer` TypeScript modules) feed one `templates` collection, one `RenderDocumentDTO`, and one rendering adapter. See [TEMPLATE_SYSTEM_DESIGN.md](TEMPLATE_SYSTEM_DESIGN.md).
- Real invoice issuance remains independently gated (`realIssuanceEnabled: false`) pending Phase 7 UI + qualified GST statutory review.
