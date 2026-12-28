# First prompt for Antigravity (copy below)

> Act as the senior full-stack architect for BillMitra V2. This is **Phase 0 only: read-only codebase audit and implementation planning**.
>
> Read root AGENTS.md and every Markdown file in docs/v2/. Review the existing nine V1 docs under docs/ as historical reference. Then inspect the actual repository tree, package manifests, current source, API routes, validators/controllers/services, Mongoose schemas/indexes, authentication, PDF flow, UI architecture, configuration and Git status. Do not expose secrets, tokens, password hashes or actual customer data. Do not query or modify production data.
>
> The V2 product direction and confirmed decisions in PRODUCT_REQUIREMENTS.md and DECISION_REGISTER.md are the requirements. P/O entries are proposed or unresolved, not implementation authority. Do not assume V2 features exist. Verify V1 facts against source; report conflicts with exact file paths and functions.
>
> Check current build/typecheck/tests safely on local/test environment where possible; report actual results and unexecuted checks. Preserve all existing Git changes. Do not install unnecessary dependencies, edit application code, change schemas, migrate records, delete files, change deployment, commit or push. Only add/update planning/audit documentation if required; do not overwrite confirmed decisions.
>
> Deliver docs/v2/PHASE_0_REPOSITORY_AUDIT.md and a proposed Phase 1 implementation plan. Include current file/module and route map, actual database schema/ownership and compatibility, security issues (public signup, URL JWTs, tracked environment files without values), legacy invoice migration risks, recommended auth/tenant strategy, exact files proposed for Phase 1, decisions requiring my approval, baseline test results, negative/isolation test plan, rollback and dependencies.
>
> End with a structured report: VERIFIED FACTS / DOCUMENT CONFLICTS / PROPOSED DECISIONS / OPEN QUESTIONS / PHASE 1 SCOPE / TESTS / BLOCKERS. Update docs/v2/IMPLEMENTATION_STATE.md with Phase 0 audit findings, not claims of code completion. Stop and wait for my approval. Do not implement Phase 1 or later phases automatically.
