# PersonalHub frontend foundation

React + TypeScript strict + Vite + CSS Modules + React Router + TanStack Query + Vitest. Hash routing and relative asset base are chosen for eventual GitHub Pages compatibility. Only a shell with placeholder routes; no migration of legacy data or modules yet.

Node 22.12+; run npm install, npm run typecheck, npm test, npm run build from frontend/. Commit the generated package-lock.json after successful installation; use npm ci thereafter. Dependency versions are provisional until registry resolution and audit; update vulnerable dependencies before merge. Current environment cannot reach npm registry. No lockfile or successful build yet. Do not merge or publish until checks pass. Root index.html remains the live app.
