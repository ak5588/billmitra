# Development and deployment strategy

Confirmed intent: start with free software/services and MongoDB Atlas while developing and operating a small pilot (around 2–3 businesses); move to VPS if validated. Existing domain trinetraweblab.in belongs to Trinetra Web Lab. Development comes first; do not configure live hosting/DNS now.

## Proposed environments
| Environment | Client | API | DB |
|---|---|---|---|
| Local development | Vite localhost (existing default port 3000; verify) | Express localhost:5000 | local/sandbox MongoDB, never production by default |
| Dev/staging | Eligible static hosting (e.g. Vercel or Render Static Site) | Render free web service if eligible | isolated Atlas dev DB |
| Pilot | Commercial-use-permitted static host | Eligible free/low-cost Render service | Atlas appropriately sized |
| Later | Nginx static SPA on VPS | Nginx reverse proxy -> Node/Express (PM2 or Docker, choose at migration) | Keep Atlas initially; move only after separate approved backup/migration |

Suggested URLs (not configured): https://billmitra.trinetraweblab.in and https://api.billmitra.trinetraweblab.in. Admin at /admin on same client. Exact DNS/TLS records supplied by actual host at deployment, not guessed. Custom domain removes need to buy another domain; do not disturb main company website. SPA deep-link fallback to index.html except API/assets; use HTTPS and exact CORS allowlists. Cookie/CSRF behavior must work between subdomains.

## Free-tier limits and reliability
Previous discussion identified Vercel Hobby non-commercial restriction, Render inactivity spin-down/ephemeral storage/instance-hour allowance, Atlas free resource limits and Render SMTP restrictions. These are planning assumptions from earlier conversation, not freshly verified current terms/quotas. Before pilot, verify provider's current official docs and commercial-use eligibility; do not host paying businesses where not allowed. Budget ₹0 during eligible development; paid domain already owned, no guaranteed ₹0 production.

- Design for cold starts with clear connecting state, bounded request timeout/retry for safe reads, ability to retry failed save using same idempotency key. No loss of draft or auth due to transient timeout.
- Keep existing GET /health lightweight (no DB query, PDF, sensitive data). A separate readiness check may report dependencies without details if needed.
- User suggested a scheduled request about every 10 minutes. External monitoring is optional, only if permitted by actual provider terms/limits and useful for availability alerts. Do not build a dummy traffic loop into the app or evade host caps. Verify shared workspace hours and commercial use. Service may restart despite monitoring. Do not enable scheduler before deploying and getting explicit approval.
- Upgrade based on real availability, resource/memory, document volume, cost and business dependence, not just client count. No SLA guarantee on free tiers.
- Avoid paid always-on workers, Redis, unnecessary background jobs or multiple services initially. Monitor DB storage, memory, p95 response/PDF times, uptime and error rates with measured data.

## Storage and rendering
Stateless API: MongoDB persists structured records and small persistent versioned branding assets via reviewed storage approach. No server/uploads dependency for V2; no generated PDF disk cache, object storage or DB blobs. Generate on demand in memory/stream. Runtime temporary files only if unavoidable and immediately cleaned, preferably none. Benchmark resource usage on actual host. Persist asset references once; keep historical asset versions. No unbounded PDF concurrency. Back up essential data and assets, not regenerable PDFs.

## Deployment configuration (names existing unless marked proposed)
| Variable | Destination | Meaning |
|---|---|---|
| VITE_API_URL | client build | API origin, no secrets (Vite public bundle) |
| MONGO_URI | server secret | environment-specific least-privilege DB connection |
| JWT_SECRET | server secret | strong unique per env, no defaults in production |
| PORT | server | assigned host port |
| CLIENT_URL | server | exact allowlist of client origin(s), review existing dev defaults |
| NODE_ENV | server | production/development |
| PUPPETEER_EXECUTABLE_PATH | server existing optional | only while actual renderer needs it |
| EMAIL_PROVIDER / EMAIL_API_KEY / EMAIL_FROM | proposed server | optional approved HTTP sender; verified domain, quotas, disabled if unset |
| SESSION_* / CSRF settings | proposed only | finalize with auth design; keep secret server-side |
Never put MongoDB credentials/API keys in VITE variables. Maintain .env.example placeholders and ignore all real secrets; check tracked server/.env, rotate if exposed. Redact logs and admin UI. Mongo least privilege, TLS, approved network access and separate dev/pilot databases.

## Current scripts and host setup targets
Verify current package scripts: npm run install:all, npm run dev, npm run dev:client, npm run dev:server, npm run build, npm run typecheck. Prefer lockfile-reproducible npm ci for builds where supported.
- Client root client; npm ci && npm run build; publish dist; set VITE_API_URL at build time; configure route fallback, CSP and assets as compatible.
- Server root server; install/build with pinned supported Node version and required dev build deps; npm start (documented node dist/server.js); configure env and /health. Ensure PDF dependencies supported; no Docker required until beneficial.
- No permanent server disk. Free atlas backup features may be limited: design encrypted export/restore and retention with operator, test restores; never claim backups exist without evidence.

## VPS migration checklist
1. Inspect actual hosting/traffic/DB limits, choose sized VPS and approved migration window.
2. Build/test same commit against staging DB; configure Nginx HTTPS, env secrets, reverse proxy/SPA fallback, process supervisor/restarts/timeouts/log retention, firewall and backups.
3. Keep Atlas connection unchanged where possible; test credentials and origin/session behavior. If moving DB, take verified backup and rehearse restore with parity; freeze writes or plan sync/cutover; no duplicate uncontrolled writers.
4. Smoke test domain via staging, auth role isolation, CRUD, document render, PDF share/email, responsive UI.
5. Cut DNS after review; keep old service temporarily for rollback with safe single-writer strategy. Verify TLS/DNS, document output and latency; monitor errors; retire old only after acceptance. No data migration just to move app hosts.
