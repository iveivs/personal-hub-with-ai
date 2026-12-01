# PersonalHub
Личный GTD-хаб и дневник задач, финансов, сна, питания, спорта и самочувствия.

[Рабочее приложение](https://personal-hub-api.iveivs.workers.dev/app/) · [Health](https://personal-hub-api.iveivs.workers.dev/health)

## Состояние на 01.12.2026
React frontend и защищённый REST API опубликованы на Cloudflare Workers/D1. Вход владельца через GitHub OAuth подтверждён после PR #7. Полная production-приёмка ещё предстоит. ChatGPT не подключён; цель — независимая безопасная интеграция без дополнительных затрат и без переноса приложения. Legacy index.html сохраняется отдельно.

## Устройство
- frontend/: React, TypeScript strict, Vite, CSS Modules, React Router, TanStack Query.
- backend/: TypeScript, Hono, Zod, REST API, Cloudflare Workers/D1, миграции 0001–0010.
- CI: Vitest, локальные D1/HTTPS проверки, browser smoke, аудит зависимостей.
- PWA: manifest и иконки, без offline-хранения личных данных; реальный iPhone ещё проверить.

## Документация
- [Правила агентов](AGENTS.md)
- [Мастер-план](docs/master-plan.md)
- [Журнал разработки](docs/development-log.md)
- [Frontend](frontend/README.md) и [Backend](backend/README.md)
- [Приёмка релиза](docs/release-checklist.md) и [Первый запуск](docs/first-launch.md)

Репозиторий публичный: не добавлять секреты, личные записи или выгрузки базы. Тестовые записи только в изолированном локальном окружении; production-изменения после явного согласования.
