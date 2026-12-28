# BillMitra repository instructions

## Start every task here
Read [docs/v2/README.md](docs/v2/README.md), [PRODUCT_REQUIREMENTS](docs/v2/PRODUCT_REQUIREMENTS.md), [DECISION_REGISTER](docs/v2/DECISION_REGISTER.md), [DEVELOPMENT_RULES](docs/v2/DEVELOPMENT_RULES.md), [DEVELOPMENT_ROADMAP](docs/v2/DEVELOPMENT_ROADMAP.md) and [IMPLEMENTATION_STATE](docs/v2/IMPLEMENTATION_STATE.md) before proposing or modifying code. Read the design and testing documents relevant to the requested phase. If your tool does not automatically load AGENTS.md, explicitly read it at the beginning of each session.

## Non-negotiable product direction
BillMitra V2 is a lightweight Indian business document platform owned by Trinetra Web Lab, not an ERP or a payment system. One Super Admin creates one owner account per business; no public registration or staff accounts. Build invoices (GST and non-GST), quotations, delivery challans, one searchable document history, reusable customers and products/services/job-work catalog, company profile managed by admin with owner visibility control, a business dashboard and a Super Admin portal. Admin assigns a fixed template per document type; the owner cannot select or override it. Generate PDFs on demand, never persist generated PDFs. Print/download/share from the canonical document view. Initially use free native/manual WhatsApp sharing; provide email with honest delivery status and a manual fallback. Responsive desktop and mobile views, keyboard-friendly interactions. Free-tier-first pilot, existing Trinetra domain, VPS portability.

## Work boundaries
- Retain client/ (React, TypeScript, Vite) and server/ (Express, TypeScript, Mongoose/MongoDB) and root orchestration. No rewrite, microservices, new frameworks, or speculative layers.
- Existing docs/*.md describe V1; V2 documents are plans, not evidence of implementation. Inspect source and Git state. Explain conflicts and preserve user edits. No claims of implementation without code/test evidence.
- The owner's latest explicit decision overrides older plans. Confirmed decisions outrank proposals. Never treat a proposal as migration approval. If a decision is open and materially affects the phase, pause for approval; continue only safe independent work.
- Implement ONLY the explicitly requested phase; no silent scope escalation, database migration, schema rename, deletion, automatic commit/push, deployment, live email or production data tests.
- Server must authorize every action and enforce tenant isolation, including downloads, search, references and legacy routes. UI visibility is not authorization. Never disclose credentials, real user data, tokens, password hashes, or env values.
- Changes to existing database fields, API contracts, and business calculations are permitted only in the agreed V2 phase after an explicit reviewed plan; preserve legacy data and rollback.
- Run focused tests, typecheck and builds and report actual results. Do not call a test passed if not run.
- Update docs/v2/IMPLEMENTATION_STATE.md with scope, files, contract changes, test results, remaining issues and next gate. Record newly confirmed decisions in DECISION_REGISTER.md. Update actual V1/as-built docs or a versioned replacement as features really ship; never describe plans as shipped.
