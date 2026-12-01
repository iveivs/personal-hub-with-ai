# PersonalHub — checklist before first authenticated release

**Status (01.12.2026): first release and owner login accepted per development log; full production acceptance pending.** Do not deploy from this checklist without explicit publication approval. The legacy GitHub Pages site and authenticated production Worker are independent. Sections 1–2 preserve the pre-release checklist for future review; do not repeat first installation or provisioning. The public Git repository must not contain credentials, user data or DB exports.

## 1. Local acceptance
- Both PR checks green for the same head SHA: frontend preview/server builds, unit tests, synthetic HTTP browser smoke, backend API/SQLite tests, local D1 migrations, full Worker dry run, local Worker static asset/API boundary smoke, and real session repository over local HTTPS/D1.
- Inspect desktop/mobile screenshots; test actual Safari on the user's iPhone and Mac, including safe areas, inputs, keyboard, navigation, installation, reopening, logout and failed writes.
- Browser tests with the synthetic HTTP server do not exercise real OAuth or production D1. Local Worker smoke exercises HTTP assets, unauthorized API and a separate HTTPS integration test with synthetic session hashes on local D1 (not actual GitHub OAuth).
- Offline mode is intentionally unavailable. No service worker, Cache Storage or persisted private query cache; HTTP private responses are no-store. Never add offline personal data without a separate design.
- Build icon design: navy tile, three light tiles and a mint check tile; vector favicon, generated opaque PNG 180/192/512. Relative manifest paths allow hosting in /app/. No paid tooling.

## 2. Historical deployment preparation / future release checks
- Default backend/wrangler.jsonc is retained. The separate backend/wrangler.release.jsonc includes the assets binding and directory; it is the documented release config. Verify actual dashboard settings before future releases. Keep existing production Worker name and D1 binding; never use the synthetic database ID on production or vice versa.
- Cloudflare build root currently backend; approved build command must build the sibling frontend with `VITE_DATA_MODE=server npm run build` after `npm ci`, then run `node scripts/stage-app.mjs` from backend. Stage refuses a preview build. No credentials in build output. Set deployment to the correct branch and disable unisolated preview builds.
- Worker serves shell at /app/; /app redirects there, / and /health keep health contract. Static assets never act as fallback for /api or /auth. Preserve legacy Pages URL until explicit switchover.
- Configure exact HTTPS APP_ORIGIN and dedicated GitHub OAuth app callback `APP_ORIGIN/auth/github/callback`; store GITHUB_CLIENT_SECRET as encrypted Worker secret. No secret in Git or chat.
- Verify actual GitHub OAuth PKCE and consent behavior with a dedicated application and the owner's actual numeric account ID. Explicitly provision only authorized user identity. No registration or test users in production. Provider access tokens are revoked after identity lookup; verify the token-delete endpoint works for the dedicated OAuth app. If revocation cannot be confirmed, login fails closed. Disable Worker observability (or prove query-string redaction and no sensitive request logs) before exposing the callback; the local candidate disables it.
- Verify backups and rollback path before applying 0001–0010 to production. Inspect existing D1 migrations/state first. Never apply remote migrations for testing. Do not put database dumps in Git. Do not run any real-data import automatically.

## 3. Remaining production verification
- Check /health, /app/, manifest, PNG icons, assets, 401 responses to unauthenticated API, missing asset 404, exact origin and CSRF rejection.
- Complete OAuth login, confirm only mapped identity can access personal API, logout revokes session, expiry/login gates hide private data. No synthetic write to production D1.
- On actual iPhone Safari open /app/, Share → Add to Home Screen → Open as Web App, launch from icon. Check actual OAuth navigation/return (standalone behavior may differ from Safari tab), theme, scroll, keyboard, logout and relaunch. Check Mac Safari too. If standalone OAuth session does not persist, diagnose before release acceptance.
- Verify data sync with explicitly approved real records only, then decide when to retire legacy publication.

## 4. Outstanding product work
- User-approved data export, migration preview and import; no silent import. Apple Health workout import and optional native bridge; ChatGPT integration feasibility/scoped API; future financial accounts, obligations/budgets if requested.
- Production OAuth login was accepted after PR #7 according to the development log. Do not claim real iOS installation, logout/re-login or multi-device persistence until verified.

References:
- https://developers.cloudflare.com/workers/static-assets/binding/
- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable
- https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27

For the ordered browser-oriented setup and explicit approval gates, see [first-launch.md](first-launch.md). Full local HTTPS/D1 acceptance now covers all feature APIs and two sessions of the same owner; actual results require green CI for the new head.
