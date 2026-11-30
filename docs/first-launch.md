# Первый запуск PersonalHub

Статус: подготовка, **не разрешение на публикацию**. Все действия, меняющие production, выполняются только после явного согласования. Действующий GitHub Pages остаётся доступен независимо от нового Worker. Терминал пользователя не требуется: регистрация OAuth, секреты, настройки сборки и публикация — в веб-панелях; при необходимости отдельный согласованный GitHub Actions workflow для миграций, без автоматического изменения базы при каждом деплое.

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
- Build command (root backend): `npm ci && npm run build:app`. Он проверяет release config, собирает server-mode frontend из lock-файла, проверяет PWA и копирует assets. Не выполняет миграции и не публикует. После отдельного согласования проверить настройку version upload с `--config wrangler.release.jsonc` в Cloudflare; не менять текущую deploy command заранее.
- Отдельно проверить список миграций в production D1 и точку восстановления Time Travel; если обнаружены существующие таблицы без ожидаемой истории миграций, остановиться и сопоставить схему. Применить только отсутствующие миграции 0001–0010 к конкретной базе после одобрения. Не применять SQL через обычную сборку; для веб-ориентированного процесса подготовить одноразовый ручной workflow с минимально ограниченным токеном D1 и отдельной защитой от случайного запуска. Подготовлено отдельное ручное задание в существующем Frontend CI для feat/backend-foundation. См. раздел ниже; main не изменён.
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

## Одноразовая инициализация D1 через GitHub Actions
- Владелец подтвердил создание структуры таблиц в production; в панели D1 до операции видна только _cf_KV и получен Time Travel bookmark. Сам bookmark не хранить в публичном репозитории. OAuth App зарегистрирован, runtime variables сохранены, preview branch builds отключены. Это не подтверждает реальную авторизацию или активацию версии Worker.
- GitHub Settings → Environments: создать d1-first-install, Required reviewers = владелец, разрешить self-review для единственного владельца, Selected branches and tags → только branch feat/backend-foundation, не теги. Не использовать repository-wide secret. Создать environment variable PH_D1_FIRST_INSTALL=personal-hub-db, CLOUDFLARE_ACCOUNT_ID из Cloudflare и environment secret CLOUDFLARE_D1_TOKEN (временный токен Account / D1 / Edit, ограниченный нужным аккаунтом, короткий срок; не Workers edit). Не передавать токен агенту или в чат. Уточнить фактическую область доступа токена в Cloudflare; не считать account-level permission ограниченным одной БД.
- Только после зелёных проверок текущего head и review: Actions → Frontend CI → Run workflow → feat/backend-foundation. Существующий workflow_dispatch на main позволяет запуск указанной ветки; main не изменяется. Обычные PR/push не запускают задание миграций. После frontend verify проверить SHA и вручную одобрить environment job Approved first installation of D1 schema.
- Скрипт проверяет точный DB binding/name/id, SHA-1 Git blob каждой из десяти утверждённых миграций, отсутствие всех прикладных таблиц и истории. Затем запускает Wrangler migrations apply --remote, проверяет историю и ожидаемую схему; не создаёт пользователей или тестовые записи, не публикует Worker. CI выполняет тот же скрипт с --local в отдельном временном хранилище. При любой ошибке не повторять автоматически: возможно, часть миграций применена; проверить таблицы и d1_migrations. Не выполнять restore без отдельного согласования.
- После успеха удалить environment secret, отозвать токен в Cloudflare и убрать временное ручное задание до слияния. Проверить таблицы через D1 Console. Создание единственного пользователя и настройка release остаются отдельным этапом. 
