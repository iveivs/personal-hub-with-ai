# PersonalHub API — backend foundation
Production remains unchanged until review and deployment approval.

- Public GET / and /health: read-only SELECT 1.
- Browser login: GET /auth/github and callback; GitHub OAuth authorization code with S256 PKCE, random state, ten-minute HttpOnly cookie. Only explicitly mapped GitHub numeric account IDs can log in. No automatic registration. Requests only read:user, no repository scope. GitHub token is used transiently to obtain the authenticated identity and is not stored. Provider registration and real callback are not verified.
- Browser session: 256-bit opaque random token in Secure HttpOnly SameSite=Lax __Host-ph_session cookie; only SHA-256 hash stored in D1, 30-day absolute expiry, POST /auth/logout revokes session. Cookie-authenticated mutations require exact configured Origin. GET /api/v1/session checks session; first owner-scoped tasks API implemented in this branch. Bearer tokens are not accepted for web sessions; AI credentials require separate scoped mechanism.
- Configuration (do not commit secrets): APP_ORIGIN exact HTTPS origin, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET Worker secret. Dedicated OAuth app callback APP_ORIGIN/auth/github/callback. Manually provision user and user_identities mapping (issuer https://github.com, subject numeric ID) only during approved deployment. No test accounts on production.
- Planned same-origin frontend at /app/ on Worker (avoids cross-site cookies on Safari). Existing GitHub Pages remains untouched; /app/ and login UI not served yet. Do not configure production OAuth until frontend/API and deployment plan reviewed.
- All personal routes inside guarded API router. Query by authenticated user ID, never request-provided owner. Schema migration 0001 + additive 0002 and 0003 (sport). CI uses local-only synthetic D1 and dry-run build.
- OAuth docs: https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps

Tasks API prototype: GET /api/v1/tasks?view=live|trash&limit=50&after=cursor; POST creates inbox title/notes; GET /tasks/:id reads one owner-scoped task; PATCH accepts editable fields and required numeric version; POST /tasks/:id/trash and /restore require version. Stale versions return 409. No permanent deletion. Tags/project/context CRUD, diary routes and frontend synchronization are not yet connected. No real data before deployment checks.
