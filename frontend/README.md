# PersonalHub frontend foundation

React + TypeScript strict + Vite + CSS Modules + React Router + TanStack Query + Vitest. Hash routing and relative asset base are chosen for eventual GitHub Pages compatibility. Only a shell with placeholder routes; no migration of legacy data or modules yet.

Node 22.12+. From frontend/, use npm ci, npm run typecheck, npm test and npm run build. Dependencies are pinned by the committed package-lock.json. GitHub Actions performs all checks, including npm audit --audit-level=high, without requiring the user to run local commands. Reproducible installation, typecheck, one route test, build and zero reported vulnerabilities were verified in run 46466471250 against commit 9e638ed. The permanent CI configuration was subsequently simplified; its next run must be checked before merging. Root index.html remains the live app.
