# PersonalHub API

Cloudflare Worker `personal-hub-api`, with D1 database `personal-hub-db` bound as `DB`.

## Deployment

Cloudflare Workers Builds: branch `main`, root directory `/backend`, deploy command `npx wrangler deploy`. Preview builds disabled per setup instructions; verify in dashboard before adding real data.

## Health check

`GET /health` (also `GET /`) performs a read-only `SELECT 1` against D1. Returns service status without personal data. Other paths are not implemented.

## Security

Do not commit credentials, tokens, personal records or database exports. Implement and verify authentication and authorization before adding personal-data endpoints or importing real data. Keep test and production databases separate before enabling previews. Do not log sensitive request payloads.

Frontend remains at the repository root for the existing GitHub Pages deployment. Do not relocate it without a separate deployment plan.

## Current scope

Health check only. Database schema, authentication, synchronization, finance and AI integration remain to be implemented. Automatic deployment has not yet been verified.
