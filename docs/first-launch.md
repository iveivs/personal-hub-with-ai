# Первый запуск PersonalHub

Статус на 01.12.2026: историческая инструкция первого запуска. Первая схема D1 и владелец установлены, PR #5–7 объединены, версия Worker e36178ef активирована и вход подтверждён по журналу. Не повторять первичную установку или provisioning. Для дальнейших релизов сверять текущие настройки; **эта инструкция не разрешение на публикацию**. Все действия, меняющие production, выполняются только после явного согласования. Действующий GitHub Pages остаётся доступен независимо от нового Worker. Терминал пользователя не требуется: регистрация OAuth, секреты, настройки сборки и публикация — в веб-панелях; при необходимости отдельный согласованный GitHub Actions workflow для миграций, без автоматического изменения базы при каждом деплое.

## 1. Проверка перед изменениями

- PR #5: обе проверки должны быть зелёными для одного head SHA, включая полную локальную HTTPS/D1 интеграцию. Не объединять draft до согласования.
- Проверить в Cloudflare Workers & Pages → personal-hub-api → Settings → Build: репозиторий iveivs/personal-hub-with-ai, production branch main, root directory backend. Убедиться, что non-production branch builds/previews отключены. Не полагаться только на preview_urls в файле Wrangler.
- Зафиксировать действующую версию Worker (Deployments) для отката, текущее состояние GitHub Pages и D1 (схема, список миграций, доступная точка восстановления). Не экспортировать реальные данные в GitHub.
- Для контролируемой первой публикации после согласования предпочтительно загрузить версию без немедленного переключения: deploy command `npx wrangler versions upload`. Проверить совместимость этого режима с текущими настройками Worker; миграции выполняются отдельно, не как часть повседневной сборки.

## 2. OAuth

В GitHub: Settings → Developer settings → OAuth Apps → New OAuth App. Это отдельное приложение, не GitHub App и не PAT.

- Application name: PersonalHub.
- Homepage URL: https://personal-hub-api.iveivs.workers.dev/app/
- Authorization callback URL: https://personal-hub-api.iveivs.workers.dev/auth/github/callback
- Не включать wildcard callback matching, если доступна такая настройка. Использовать выделенное приложение только для PersonalHub.
- Получить Client ID и создать Client Secret. **Секрет вставить непосредственно в Cloudflare, не в чат, Git, скриншоты или build logs.**
- Cloudflare → personal-hub-api → Settings → Variables and Secrets: APP_ORIGIN = https://personal-hub-api.iveivs.workers.dev; GITHUB_CLIENT_ID = полученный Client ID; GITHUB_CLIENT_SECRET = encrypted secret. Это runtime variables, не публичные VITE_* переменные.
- До включения callback отключить observability/invocation logs либо документально подтвердить отсутствие URL query и чувствительных полей в логах.
- Приложение не имеет открытой регистрации: требуется явная связка владельца с числовым GitHub ID (issuer https://github.com). Проверить ID владельца, создать единственного пользователя и запись user_identities в согласованной миграции/операции provisioning. Не использовать логин вместо числового ID.

## 3. Сборка и D1 (после разрешения)

- Подготовлен отдельный `backend/wrangler.release.jsonc` с тем же Worker и production D1 binding DB, проверенными assets и отключёнными журналами. `wrangler.jsonc` не заменён. CI проверяет соответствие конфигураций без обращения к облаку. После разрешения использовать явно указанный release config; не копировать синтетический ID базы.
- Build command (root backend): `npm ci && npm run build:app`. Он проверяет release config, собирает server-mode frontend из lock-файла, проверяет PWA и копирует assets. Не выполняет миграции и не публикует. Первый upload: `npx wrangler versions upload --config wrangler.release.jsonc`. Конфигурация сохраняет dashboard vars (`keep_vars`) и требует OAuth secret; перед активацией проверить все три runtime bindings. После приёмки можно перейти на `npx wrangler deploy --config wrangler.release.jsonc`.
- Отдельно проверить список миграций в production D1 и точку восстановления Time Travel; если обнаружены существующие таблицы без ожидаемой истории миграций, остановиться и сопоставить схему. Применить только отсутствующие миграции 0001–0010 к конкретной базе после одобрения. Не применять SQL через обычную сборку; для веб-ориентированного процесса подготовить одноразовый ручной workflow с минимально ограниченным токеном D1 и отдельной защитой от случайного запуска. Первичная установка завершена; см. журнал. Одноразовое задание удалено.
- После проверки, явного разрешения и согласованной настройки сборки — объединить PR; загрузить новую версию, убедиться в настройках (binding DB, ASSETS, секреты, no preview), затем переключить Worker на эту версию. Если текущая версия health-only, старый Pages остаётся независимо доступен.
- Не использовать production для синтетических операций. Для отката сначала вернуть ранее зафиксированную версию Worker; не восстанавливать D1 из Time Travel автоматически, особенно после появления реальных записей.

## 4. Приёмка

- Проверить /health, /app/, manifest, PNG, CSS/JS, отсутствие приватных данных без cookie. Проверить вход владельца, отзыв provider token, выход, повторный вход, работу второй сессии.
- На iPhone открыть /app/ в Safari, добавить на домашний экран, открыть и проверить режим отдельного приложения, вход, клавиатуру, навигацию и сохранение. На Mac открыть тот же URL. Проверять облачную синхронизацию только на согласованных реальных записях, не тестовых.
- Не удалять старый сайт и не импортировать старые записи автоматически. Экспорт и миграция пользовательских данных — отдельный этап с явным согласованием.

Официальные инструкции:
- https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app
- https://developers.cloudflare.com/workers/ci-cd/builds/configuration/
- https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/
- https://developers.cloudflare.com/d1/reference/migrations/
- https://developers.cloudflare.com/d1/wrangler-commands/

