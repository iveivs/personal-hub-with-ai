# PersonalHub API
Status (01.12.2026): authenticated application released at https://personal-hub-api.iveivs.workers.dev/app/; production login accepted after PR #7 per development log. Full production acceptance remains pending. All future deployments require explicit approval.

- Public GET / and /health: read-only SELECT 1.
- Browser login: GET /auth/github and callback; GitHub OAuth authorization code with S256 PKCE, random state, ten-minute HttpOnly cookie. Only explicitly mapped GitHub numeric account IDs can log in. No automatic registration. Requests only read:user, no repository scope. GitHub token is used transiently to obtain identity, then revoked through the token-specific provider endpoint; login fails closed if revocation fails. It is not stored. Provider registration and successful real callback are documented; logout/re-login and real iOS remain unverified.
- Browser session: 256-bit opaque random token in Secure HttpOnly SameSite=Lax __Host-ph_session cookie; only SHA-256 hash stored in D1, 30-day absolute expiry, POST /auth/logout revokes session. Cookie-authenticated mutations require exact configured Origin. GET /api/v1/session checks session; owner-scoped personal API implemented. Bearer tokens are not accepted for web sessions; AI credentials require separate scoped mechanism.
- Configuration (do not commit secrets): APP_ORIGIN exact HTTPS origin, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET Worker secret. Dedicated OAuth app callback APP_ORIGIN/auth/github/callback. Manually provision user and user_identities mapping (issuer https://github.com, subject numeric ID) only during approved deployment. No test accounts on production.
- Same-origin frontend at /app/ on Worker (avoids cross-site cookies on Safari). The legacy GitHub Pages site remains separate; the release config binds assets. Do not change production OAuth or publication without approval.
- All personal routes inside guarded API router. Query by authenticated user ID, never request-provided owner. Schema migrations 0001–0010; first production installation documented. CI uses local-only synthetic D1 and dry-run build.
- OAuth docs: https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps

Tasks API prototype: GET /api/v1/tasks?view=live|trash&limit=50&after=cursor; POST creates inbox title/notes; GET /tasks/:id reads one owner-scoped task; PATCH accepts editable fields and required numeric version; POST /tasks/:id/trash and /restore require version. Stale versions return 409. No permanent deletion. Tag/context list, create, rename and removal, project list, create, edit, close and reopen, and per-task tag link/unlink are implemented. Sleep, meals and daily metrics APIs implemented; sport and review APIs are implemented in the branch; frontend synchronization is implemented in the separate server build. Production verification must not use synthetic records.

Workspace API: GET/POST /api/v1/tags, /contexts, /projects; PATCH /:id; POST /tags/:id/remove or /contexts/:id/remove with version; POST /tasks/:id/tags/:tagId/link or /unlink with task version. A universal context cannot be renamed or removed. Project closure blocks open linked tasks; permanent project deletion remains pending. POST /projects/from-inbox atomically creates a project and converts the original task into its first action, retaining identity, tags and notes. POST /projects/:id/steps creates a next action only in an active project. POST /contexts/initialize provisions the five defaults once per owner, retaining deliberate removals. Migration 0008 records initialization. Migrations 0004 and 0005 enforce version increments, context detachment, active-project integrity and normalized context keys. Existing context rows without keys would require explicit backfill before importing data.

Diary API: GET/POST /api/v1/sleep and /meals; GET /:id; PUT /:id with {version,data}; POST /:id/trash or /restore with version. List accepts from/to (inclusive calendar dates), view, after and limit. Sleep input uses type,startMs,endMs,timezone,quality,notes; server computes wall times and wake date, rejects overlap (including restore). Meal input follows frontend draft; unknown nutrients are null. Metrics GET /metrics and /metrics/:day; PATCH /metrics/:day uses version:null for first record, numeric version thereafter, and only changed fields. All routes require the authenticated owner. Frontend is connected in server mode; full production acceptance remains pending.

Sport API: GET/POST /api/v1/workouts; GET /:id; PUT /:id with {version,data}; POST /:id/trash or /restore with version. List accepts the same date-range/cursor fields as other diaries. Type codes strength/cardio/mobility/other; bpm and nutrition amounts may be null; ordered sets are saved atomically in a D1 batch guarded by a unique write nonce. Manual creation only; Apple Health import is not enabled. The monthly dashboard aggregates selected records without graphs.
Review API: GET /api/v1/review returns checks,lastDone,version; PATCH with version,step,checked; POST /reset with version; POST /finish with version only when all nine checks are true. Completed history is retained. The API is connected to the server-mode UI.

Frontend preparation: same-origin API client, typed response decoding, paginated loading and session gate. Gate is deliberately not mounted around the local-preview application; server-only providers, logout/cache handling and local /app/ are implemented; production login accepted; full acceptance remains pending.

Tasks POST and PATCH additionally accept tagIds (up to 100 unique IDs; omitted PATCH field leaves links unchanged). Metadata and tag selection are saved in one owner-scoped D1 batch, guarded by a unique nonce and version. Migration 0009. Foreign tags or stale versions never partially update the task.

Finance: GET/POST /api/v1/finance, GET/PUT /:id and POST /:id/trash or /restore (same version/date-range contract as diaries). Migration 0010. amountMinor is positive integer RUB kopecks; direction income/expense, date, category, title, notes. This is a manual cash-flow ledger, not bank balance or multi-currency accounting. Frontend preview and authenticated API adapters implemented; full production acceptance remains pending.

## Local full-app candidate
From frontend run npm ci, VITE_DATA_MODE=server npm run build, node scripts/check-pwa.mjs --server. From backend run npm ci, npm run db:local, node scripts/stage-app.mjs, npx wrangler deploy --dry-run --config wrangler.pwa.local.jsonc --outdir .dry-run-pwa, node scripts/pwa-smoke.mjs. The local config uses synthetic D1 ID, run_worker_first, static assets under /app/, no SPA fallback for API, no service worker. Production wrangler.jsonc unchanged. See docs/release-checklist.md before any publication or real OAuth setup.

Local HTTPS session integration (CI only): node scripts/local-session-smoke.mjs seeds randomized synthetic hashes into the local D1 test state and checks real session verification, expiry, CSRF, owner isolation, optimistic updates and logout. No cloud or OAuth provider calls; no test authentication endpoint. Before production OAuth disable invocation/trace logging of callback URLs. Production config unchanged.

Release preparation: npm run build:app validates the separate wrangler.release.jsonc against the existing production and local configs and stages a server-mode frontend. No deployment, network database access or migrations. Current default config unchanged. CI dry-run and integration use only the local config. First release is recorded in the development log; subsequent changes remain explicitly approval-gated.

Development and CI require Node.js >=22.19.0 (Wrangler 4.176.0 and its dependencies). Use the existing reproducible npm ci installation; the high-severity audit remains mandatory.

### Календарь (миграция 0011)
Защищённые маршруты /api/v1/calendar; владелец определяется сессией, запись требует точного Origin. События не являются задачами GTD.
- GET /calendar?after=<id>&limit=20 — страницы рядов серий (включая корзину), GET /calendar/:id — одна серия. Ответы содержат id, createdAt, version, deletedAt, draft, exceptions, deletedTails. Ряды принадлежат только текущему владельцу.
- POST /calendar — {id: UUID клиента, data: EventDraft}. Повтор того же подтверждённого запроса с тем же ID не создаёт дубликат; конфликтующий ID возвращает 409. EventDraft: title, notes, allDay, start, end (локальные ISO дата либо дата и время до минуты), timezone (IANA), recurrence: {frequency: none/daily/weekly/monthly/yearly, until: YYYY-MM-DD либо null, count: целое число либо null}; until включительна, count и until взаимоисключающие. Для all-day end включительно; для timed end строго после start, конец интервала не включён.
- POST /calendar/:id/change — {version, kind: edit/trash/restore, scope: one/future/series, ordinal: 0-based номер существующего повтора, draft: EventDraft только для edit}. Ответ {current, next?}; next — отдельный ряд при разделении серии. Все изменения CAS; разделение — один атомарный D1 batch, 409 при старой версии. Удаление полностью восстановимо: deletedAt для серии, exceptions для одиночных повторов, deletedTails для хвостов. Никаких DELETE.
- Domain в shared/calendar/model.ts общий для API и изолированного preview. Локальные даты/время события остаются в IANA-зоне; просмотр в другой зоне преобразует момент, all-day не смещается. Пропущенная дата месяца/29 февраля пропускается и не расходует count. При DST gap время сдвигается вперёд, при неоднозначности берётся ранний момент; если границы совпали, сохраняется длительность. Отдельно изменённые повторы сохраняются при изменении серии; при разделении переносятся по порядковому номеру. Ранее удалённые хвосты не восстанавливаются неявно. Технические пределы: 250 символов названия, 10 000 заметки, интервал до 366 календарных дней, до 3 660 000 повторов, 200 КБ JSON на серию, страницы до 50 рядов. Бесконечные серии вычисляются только для диапазона отображения, а не материализуются.
- Миграция добавляет таблицу, не меняет существующие данные; перед production-миграцией — резервная копия D1 и отдельное утверждение релиза. При откате приложения оставить таблицу (никакого DROP); вернуть код предыдущего релиза, данные событий сохраняются до повторного обновления.

## AI/MCP — этап 1A (Issue #22, только локальная foundation)

Не является продуктовым релизом и не добавляет Calendar MCP. Изолированный тестовый origin `https://127.0.0.1:8791` + `AI_ENVIRONMENT=test` обязателен для обоих контуров. Без точного `AI_ENABLED=true` Bearer и выдача grants отключены (503); отсутствие переменной эквивалентно false. Даже с флагом true публичный origin/production environment отклоняется до D1. В local off можно смотреть и отзывать свои grants. Обычная cookie/Origin-авторизация не меняется; смешанные Authorization + cookie запрещены. Тестовые credentials никогда не предназначены для облака.

- `backend/migrations-ai-local/0012_ai_security_foundation.sql` — отдельная локальная миграция, **не** в production migration directory. `wrangler.ai.local.jsonc` использует dummy D1 ID, false по умолчанию; production-конфиги и стандартные миграции не менялись.
- `node scripts/local-ai-security-smoke.mjs` из backend: отдельная временная локальная D1, последовательное применение базовых миграций и локальной 0012 посредством Wrangler --local, HTTPS-loopback, случайные вымышленные владельцы и session hashes; затем очистка. Никаких внешних OAuth-запросов, Sites, облачной D1 или реальных credentials. Запуск включён в Backend CI.

### Контракт управления (только владелец, browser cookie, exact Origin на изменениях)

Для выдачи требуется новый вход через существующий `/auth/github` (сервер проверяет активную web_session с created_at не старше 5 минут, в самой SQL-записи); это свежий GitHub OAuth identity exchange, не гарантия ввода пароля/MFA на стороне GitHub. Никакой клиентской отметки о свежести. UI и реальные повторные OAuth-входы не входят в этап 1A. Явное подтверждение и строгий список scopes обязательны.

| Метод / маршрут под /api/v1/integrations | Ввод / результат |
|---|---|
| GET /grants?after=uuid | Свои метаданные, до 50, nextAfter; без hashes/secrets |
| POST /grants | JSON {label, scopes, ttlSeconds (1–604800), confirm:true}; 201, токен возвращается только здесь, no-store |
| PATCH /grants/:id | JSON {scopes,version}, строгое уменьшение; CAS, 409 при гонке. Расширение — новый grant после свежего OAuth |
| POST /grants/:id/revoke | Без тела; отзыв своего grant, повтор безопасен |
| POST /revoke-all | Без тела; отзывает все grants текущего владельца в test |
| GET /audit?before=integer | Свои безопасные записи, до 100, nextBefore |

Токен формата `phai_test.<grant-uuid>.<random-256-bit-secret>`: хранится только SHA-256 случайного секрета, сравнение Workers timingSafeEqual. Грант owner-scoped, не Session; raw token нельзя писать в лог, URL, source, prompt или клиентское хранилище. Logout браузера не отзыва́ет независимый grant. Смена/отзыв/истечение перечитываются из основной D1 без кеша. Синтетические проверки имитируют серверную сессию, не реальный провайдер.

### Контур AI

Только фиксированные GET `/api/v1/ai/probe/calendar.read`, `calendar.create`, `calendar.update`, `calendar.delete`, `calendar.restore` (тот же префикс). Каждый проверяет один независимый scope; запрос не принимает тело, параметры или owner ID и возвращает только {ok:true}. Нет calendar/events, operations, задач, заметок, записей или пользовательских данных. Любой неизвестный маршрут/метод завершается в AI-роутере; cookie и смешанные credentials отвергаются, bearer на browser API не авторизует. Ни один probe не выполняет действие календаря.

Аудит выдачи/уменьшения/отзыва — атомарные SQL triggers; успешный probe — один условный INSERT с повторной проверкой версии/scope/срока/отзыва и локальными лимитами 10 успехов/мин на грант и 60/час на владельца. Отказы после проверки известного секрета агрегируются не более одного на grant/scope/error/minute; неизвестные credentials не записываются (не создавать неограниченный журнал атак). Нет payload/hash/token/IP/email/заголовков; сбой БД/аудита — 503, без успешного ответа. Если отзыв не удалось записать, kill switch остаётся независимым от D1. Локальный аудит удаляется вместе с временной БД; production retention/cleanup, operation receipts и доменные лимиты — следующие согласованные этапы. Не подключать реальный календарь, Sites или production без отдельного поручения.

### #29 · локальный календарь
Из корня после установки backend-зависимостей запустить `node backend/scripts/calendar-local.mjs`.
Только новая синтетическая D1 (расширенный CHECK аудита 0012 и 0013), persist=false.
GET /api/v1/ai/calendar/events принимает from, to (исключая), timezone, cursor.
До 31 дня, 50 экземпляров на страницу, свыше 200 разрешённых экземпляров — 503.
Согласие на название и время задаёт локальная фикстура ai_visibility по владельцу, серии, версии и ordinal. Изменение серии требует нового согласия.
POST на тот же путь принимает UUID Idempotency-Key и JSON title, allDay, start, end, timezone.
Дата полного дня включительна, время с точностью до минуты, пропуски и повторы DST запрещены.
Ключ, хеш и минимальный результат хранятся до сброса тестовой БД. Для production срок не согласован.
Лимиты на владельца за час — 10 созданий, 60 чтений, по 60 повторов и конфликтов. Общий предел 10 операций в минуту на grant.

## Персональный календарь #41

Отдельный /api/v1/ph26 закрыт по умолчанию. Управление владельца, одноразовый claim, GET/POST calendar/events, схема 0012_personal + 0013_year, локальная проверка и откат описаны в [регламенте PH26](../integration/ph26/README.md). Не смешивать с локальными AI-миграциями и тестовыми маршрутами.

#45. При выдаче через форму POST /api/v1/ph26/manage/start?days=365 сервер принимает только фиксированный срок. Устаревшая форма получает 409. Точечная проверка из backend — `node ph26-year-check.mjs`.


### PH26 GTD (кандидат #58, 0.4.0)
Персональные POST /api/v1/ph26/gtd/read и /gtd/change: [схемы, доменные операции, подтверждения и выпуск](../docs/release-0.4.0.md). Не изменяет browser API и тестовые AI grants.


### Сон 0.5.0 (#64)
[Контракт сна, daily rating, цель, PH26 и миграции 0017/0018](../docs/release-0.5.0.md). Старые интервалы и quality сохраняются; duration-only и оценки отдельно.

### PersonalHub 0.6.0 — nutrition
See [release/API contract](../docs/release-0.6.0.md): meals positions, product snapshots, optional goals, completeness, REST and owner-only PH26. Migrations 0019/0020; workout schema unchanged.

## 0.6.1 — Activity
[API, migration and compatibility contract](../docs/release-0.6.1.md).


## Tyuttori schedule v1 (0.7.3, #102)
Read-only интеграция, миграция 0024, owner-only sync/status и совместимое календарное чтение: [контракт и инструкция подключения](../docs/release-0.7.3.md). Секреты и production не затрагиваются при испытаниях.


## 0.8.0 — календарные интервалы задач
[REST, подтверждения, миграция 0025 и совместимость](../docs/release-0.8.0.md).
