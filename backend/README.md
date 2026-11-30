# PersonalHub API — backend foundation
Existing production Worker remains on main until review and approval. This branch is a TypeScript/Hono/Zod foundation, not a deployed login or personal-data API.

- Public GET / and /health: read-only SELECT 1, status only.
- GET /api/v1/session: requires a 256-bit opaque bearer token, checks SHA-256 hash against D1 and expiry/revocation. No token issuance or user provisioning yet; no real user can log in at this stage.
- All personal routes must be added under the guarded API router. Identity comes from validated sessions, never request parameters. Future repos must scope every query by authenticated user ID.
- No cross-origin credentials or permissive CORS. Browser identity provider and Safari-compatible session flow are next; prefer same-origin hosting/HttpOnly session if approved. Do not store tokens in localStorage. AI authorization will be separate and scoped.
- Schema: original 0001 plus additive 0002 (tags/owner-bound links, reversible deletion, sleep wall time, daily summary, identities and hashed sessions).
- CI uses local-only wrangler config with a synthetic database ID, no account credentials, plus SQLite constraints tests and dry-run build. Never apply remote migrations for testing. First CI generates lockfile; commit verified lockfile and require npm ci before merge.
- No production settings, secrets, database contents, or legacy browser data are changed by this branch.
