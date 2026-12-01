# PersonalHub frontend
React + TypeScript strict + Vite + CSS Modules + React Router + TanStack Query + Vitest. Модули GTD, финансы, сон, питание, спорт, самочувствие, обзор и Сегодня подключены к защищённому API в server mode. Hash routing и относительные assets. Preview использует изолированное локальное хранилище; production не использует preview-провайдеры.

Node 22.12+. Из frontend/: npm ci, npm run typecheck, npm test, npm run build. Server build: VITE_DATA_MODE=server npm run build. Публикация через backend npm run build:app и отдельную release-конфигурацию, только после согласования. Не публиковать preview build как production.

[Frontend CI PR #7](https://github.com/iveivs/personal-hub-with-ai/actions/runs/46538146087): 65 тестов, обе сборки, PWA assets, browser smoke и аудит успешны. Реальный iPhone/Safari и production-синхронизация остаются в приёмке. Legacy root index.html не удалять.
