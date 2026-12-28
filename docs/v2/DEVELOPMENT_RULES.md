# Mandatory development rules

## Before each phase
1. Read root AGENTS.md and docs/v2/README.md, PRODUCT_REQUIREMENTS.md, DECISION_REGISTER.md and IMPLEMENTATION_STATE.md; then relevant design, roadmap and test docs.
2. Inspect actual repository tree, package manifests, Git status and relevant source. V1 docs are dated evidence and V2 plans are not current code. Report discrepancy instead of pretending.
3. Identify exact requirement IDs, scope, files expected to change, dependencies, schema/API changes, test strategy and open decisions. Do not proceed with material unresolved decisions. Confirm migration specifically before changes to actual database records, existing names/fields or incompatible contracts.
4. Establish baseline builds/typecheck/tests where available. Use synthetic test data isolated from production. Protect uncommitted work. No reset/clean/force operations, no automatic commits/pushes, no deployment or live provider actions.

## Architecture and quality
- Keep modular client and server, existing stack and strict TypeScript; small cohesive units, explicit types, correct error states. Avoid any, ts-ignore and disabling checks to make build pass.
- Reuse existing API transport, validation, shared controls and services; no duplicate calculators or template definitions. One clear responsibility per layer. Avoid unnecessary new dependencies or framework migration. Document rationale, impact and pinned/lockfile version if adding dependency.
- Server authoritative for identity/tenant, calculations, document numbers, profile/assignments, lifecycle and validation; client for presentation and live estimates.
- Use exact decimal/paise contract once approved. Avoid hardcoded tax rates/defaults, URLs, secret values, company names, sample data in production. Seed/mock data only in explicit fixtures.
- Security: strict role/tenant checks on every path including legacy, uploads, PDFs, searches, aggregations; own-reference validation, allowlisted inputs, sanitized outputs; no URL tokens, secrets, real PII or password hashes in output/logs/docs; no arbitrary template execution or renderer URL fetch; safe file types/sizes; rate limiting, CORS/CSRF, auth expiry/revocation.
- Performance: paginate, bound requests and PDF resource use; avoid N+1 where appropriate; indexes based on actual queries; no unbounded history downloads or eager render during save. Protect against repeat submission and stale network results.
- Accessibility: predictable keyboard/touch behavior, no stealing focus, no global shortcut hijacks; preserve desktop/mobile and draft states. User-facing errors honest and actionable.
- Development-only first; no paid providers, background requests, production write, secret rotations or DNS changes without approval.
- Keep existing application working during incremental migration; intentional V2 deviations must be documented and tested. No broad refactor outside asked scope.

## After implementation
Run relevant focused tests (including negative and cross-tenant cases), typecheck, build, lint if configured, and browser verification when applicable. Record command, environment, actual pass/fail/not-run and specific reason. Distinguish pre-existing failures. Remove unrelated changes, inspect Git diff, document new files/contracts/config/schema; report risks and rollback. Update IMPLEMENTATION_STATE.md and approved decision entries; update as-built docs accurately (don't mislabel V2 plan as actual). Stop after requested phase. Do not silently proceed to the next phase. No "100% complete" if tests missing, blockers or unverified requirements.

## Context handoff
Every new Antigravity session receives a phase scope and reads state before editing. New confirmed decisions include date, source instruction, impacted requirements, approval and migration consequences. If plan requires change, write proposed change rather than quietly editing confirmed requirements. Keep documentation concise enough to maintain but accurate enough to reconstruct design. Mark proposed, confirmed, implemented and verified separately.
