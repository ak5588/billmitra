# BillMitra V2 — Development blueprint
**Prepared:** 28 December 2026 | **Status:** planning baseline, not implemented | **Owner:** Trinetra Web Lab

This folder preserves the product requirements and engineering plan for future coding sessions, including Antigravity sessions that do not remember the original conversation. It complements, not overwrites, the nine existing V1 documents.

## Read order
| File | Purpose |
|---|---|
| [PRODUCT_REQUIREMENTS.md](PRODUCT_REQUIREMENTS.md) | Confirmed scope, workflows and acceptance |
| [DECISION_REGISTER.md](DECISION_REGISTER.md) | Confirmed choices, proposals, approval gates |
| [V1_BASELINE.md](V1_BASELINE.md) | Actual documented V1 and what must change |
| [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) | Target architecture and module boundaries |
| [DATABASE_DESIGN_V2.md](DATABASE_DESIGN_V2.md) | Proposed collections, constraints, migration |
| [API_DESIGN_V2.md](API_DESIGN_V2.md) | Proposed API contracts and permissions |
| [DOCUMENT_ENGINE.md](DOCUMENT_ENGINE.md) | Calculation policy, numbering, templates, PDF, actions |
| [UI_UX_GUIDELINES.md](UI_UX_GUIDELINES.md) | Pages, responsive layouts, interaction standards |
| [DEPLOYMENT_STRATEGY.md](DEPLOYMENT_STRATEGY.md) | Free-tier pilot, domains, portability |
| [DEVELOPMENT_RULES.md](DEVELOPMENT_RULES.md) | Coding and engineering constraints |
| [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) | Ordered implementation phases and gates |
| [TESTING_ACCEPTANCE.md](TESTING_ACCEPTANCE.md) | Release checks and regression scenarios |
| [IMPLEMENTATION_STATE.md](IMPLEMENTATION_STATE.md) | Living progress record |
| [ANTIGRAVITY_START_HERE.md](ANTIGRAVITY_START_HERE.md) | Copy-paste read-only Phase 0 task |

## Authority and change management
1. The latest explicit owner instruction, subject to safe engineering practices.
2. Confirmed product requirements and decision register.
3. Approved phase plans/design decisions.
4. Actual source code and observed tests for present implementation facts.
5. Existing V1 documentation for historical context; V2 proposals for intended behavior.

If the source disagrees with these plans, report both. Do not invent an implementation or overwrite the source to make the docs appear true. If two planning docs conflict, flag the conflict and obtain a decision. A plan is not evidence that a feature exists.

## Installation into repository
Extract the archive. Copy AGENTS.md to the repository root (merge with any existing AGENTS.md; never erase existing instructions blindly). Copy the entire docs/v2/ directory into the existing docs/ directory. Preserve the existing nine V1 documents and all application code. Inspect the Git diff. No secrets, actual user records or generated PDFs belong in the pack. Keep these files under source control. If there is already a docs/v2/ directory, compare, merge and retain user edits rather than overwrite.

Read [ANTIGRAVITY_START_HERE.md](ANTIGRAVITY_START_HERE.md) for the first task. Do not start coding yet.
