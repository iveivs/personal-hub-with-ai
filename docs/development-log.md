# Журнал разработки PersonalHub

Новые записи сверху, одна запись на завершённую задачу каждого агента. Историю не удалять. Записывать фактическую дату и время МСК, роль, задачу, версию (если применима), ветку/PR, реальные SHA изменений, результат, проверки, ограничения и следующего исполнителя. Не дублировать Git/CI и профильные документы. Не помещать личные данные и секреты. Если SHA ещё не существует, указать это явно и добавить реальный SHA отдельной записью/коммитом после создания; не пытаться включить собственный хэш в тот же коммит. При отсутствии изменений продукта отметить это. Не переписывать чужие записи.

## 28.12.2026, 16:04:29 МСК — 09 | #49, PH26 bridge 0.3.0 (опубликовано)
- По [поручению 00](https://github.com/iveivs/personal-hub-with-ai/pull/52#issuecomment-8150976582) опубликован существующий приватный Site PH26 bridge №10, SHA Site f46c4283d4c909ec461993279fe4c27806a6ae94, релизный SHA PersonalHub 834ff2427ef14f2cfffbc126793194f6cf7e187d; deployment appgdep_6b325e56cd10819185710e04af0489ae, status succeeded/has_mcp=true; время 2026-12-28T13:04:29.631247Z. Предыдущий Site №9 / 5f2ef3f2d7a055e2921111572a2e63f50c2fcb78 сохранён.
- Из проверенных blob собран ESM esbuild 0.28.2 (integrity lockfile, без полной установки зависимостей); sha256 bf1c85a986b1ff9d6a776a92f392bf4d0aa3f07af9a45c353279734de4973c8c. Синтаксис, штатные build/validate успешны. Единственный изменённый tracked файл worker/index.js. MCP, D1 binding, vault, env revision 10 и owner-only access policy сохранены; срок привязки 28.12.2027 12:04:11 МСК не изменялся, runtime отдельно не проверялся. Ни перепривязки, ни права, ни миграции, ни вызовы PersonalHub/MCP, ни повторные испытания. Бюджет 0 ₽; бесплатный хостинг до 31.01.2027 подтверждён официальной справкой. [Отчёт 00](https://github.com/iveivs/personal-hub-with-ai/pull/52#issuecomment-8151167305). Далее 00 — согласовать opt-in и ограниченное облачное испытание. Worker PersonalHub не изменён.

## 28.12.2026, 15:55:09 МСК — 03 | Выкладчик — PR #50, 0.3.0 (опубликовано)
- По [поручению 00](https://github.com/iveivs/personal-hub-with-ai/pull/50#issuecomment-8150817458) опубликован SHA 834ff2427ef14f2cfffbc126793194f6cf7e187d, проверенный HEAD c2e7564a9f460064ea4726f2fa0ba7f1774f200d, дерево совпадает по отчёту 00, Backend CI 52297253693 и Frontend CI 52297253680 success. Cloudflare build de931610-7abb-486f-ae9f-635ec473e615, Worker 6090c1d7-fc9d-4771-b1e6-3eb9a3870580, предыдущий 8059cfd0-a942-4e6c-8b88-88e8a4c012cb. Сборка 28.12.2026, 15:51 МСК (2026-12-28T12:51:39.968Z), 100% трафика с 15:55:09 МСК (2026-12-28T12:55:09.775Z).
- Production personal-hub-db, DB binding подтверждён; сохранена точка Time Travel около 15:53 МСК, 7 дней. До миграции 14/14 определений 0013 совпали, объектов 0014 нет, PRAGMA foreign_keys=1. Только 0014_availability.sql, единожды через D1 Studio Run all in transaction: Executed 6/6. После — 20/20 ожидаемых определений (14 прежних + 6 новых), PRAGMA foreign_key_check: 0 строк. Счётчики grants/operations/audit/visibility/calendar_series одинаковы до и после, активный срок совпал; новые permissions/audit 0/0. 0012/0013 не повторялись, ledger не правился.
- /health ok, database connected. /app/ server, фактический футер «Версия 0.3.0 · 28.12.2026, 15:51 МСК», HTML-метаданные совпали. /api/v1/ph26/manage подтвердил действующую привязку, прежний срок (сверен с агрегатом D1) и кнопку «Разрешить проверку занятости»; opt-in не включён. Секреты, флаги, Site PH26, привязка и права не менялись; личные записи не извлекались, тестовых записей нет. Откат не потребовался.
- Далее 00 — принять отчёт и документационный PR; 09 — отдельно согласованная публикация PH26 bridge из того же SHA по регламенту 0.3.0, без перепривязки; opt-in владельца и испытание отдельно. Новая облачная операция сейчас не проверялась и не активирована. Бюджет 0 ₽.

## 28.12.2026, 15:40:28 МСК — 02 | PR #50 — единый релизный кандидат 0.3.0
- По поручению 00 в PR #51. Ветка feat/49-calendar-availability, исходный backend SHA 295c5f46a9ea5f1c153af7f69ba6bfc45f7982e1, принятый bridge HEAD c2b2e6b2dd2953c42edaed505a00761b0b7b6c2c и SHA кода 664fb58b341d7f6f1b5539b235162ebb76ff6ccd. Снимок #51 перенесён с сохранением журнала, без слияния в main и закрытия #51. Версия frontend/package.json и lock 0.3.0. Backend CI включает целевую проверку bridge и esbuild Site без публикации. [Регламент релиза](release-0.3.0.md): только 0014 для существующей production, отдельный Worker, отдельный Site, отдельный opt-in и откат. Итоговый SHA и фактический CI фиксируются в отчёте PR #50 после создания коммита; не повторять отдельные испытания. Бюджет 0 ₽, production 0.2.1, прав, Site и данных не касались. Далее 00 — техническая приёмка и отдельное согласие владельца, 03 и 09 ожидают.

## 28.12.2026, 14:40:55 МСК — 09 | #49 / PR #50 — адаптация PH26 bridge
- Ветка `feat/49-ph26-availability-bridge`, база PR #50 `295c5f46a9ea5f1c153af7f69ba6bfc45f7982e1`, SHA кода `664fb58b341d7f6f1b5539b235162ebb76ff6ccd`. Кандидат 0.3.0, текущий production 0.2.1 без изменений. Новый read-only MCP ph26_availability, явная зона, проверка UTC/DST, busy/free без скрытых деталей, строгие ответы и отказ без ложного «свободно». Сохранены read/create, vault, права и срок существующей привязки. Без изменений backend и миграций.
- Локально Node 24: node --check worker.mjs / availability.mjs, node integration/ph26/availability-check.mjs (30 синтетических transport-вызовов плюс отклонённые до сети запросы) прошли. Без облака и повторения #45. Сборку Site/обязательные CI здесь не подтверждали. [Контракт и порядок выпуска](../integration/ph26/availability-bridge.md). 0 ₽. Далее 00 — приёмка отдельного PR к ветке #50; выпуск, согласие владельца и испытание только по отдельному поручению.

## 28.12.2026, 13:53:39 МСК — 02 | Issue #49 — проверка занятости PH26
- Ветка `feat/49-calendar-availability`, SHA кандидата фиксируется в PR после коммита. База main `8d01249942f0add80844535153dbd9c0b500c64d`, production 0.2.1 не изменён. Кандидат 0.3.0 (номер предлагается штабу, источник версии пока 0.2.1 до согласования). Добавочный REST endpoint, атомарное разрешение/снимок/квота, отдельное согласие в существующем управлении, миграция PH26 0014, [контракт 09](../integration/ph26/availability.md). Site, текущие credentials и production не затронуты. Локальная проверка actual SQL на изолированной SQLite (0012–0014), opt-in/отзыв/квота, приватность и модель интервалов (границы, повторы, DST, all-day) прошла. Полный Hono/Miniflare сценарий добавлен в Backend CI (локальные npm-зависимости недоступны). Новые синтетические сценарии включены в Backend CI; итог проверок в PR. Следующий исполнитель — 00, затем отдельное поручение 09; не сливать и не выкладывать без согласования. 0 ₽.

## 28.12.2026, 11:17:51 МСК — 03 | Выкладчик — PR #47, 0.2.1 (опубликовано)
- По [поручению 00](https://github.com/iveivs/personal-hub-with-ai/pull/47#issuecomment-8143924249) опубликован SHA e273995d4bd8b42fdbeb62d56a02c803984246f7, проверенный HEAD f0e7c456733b293bc4b477843da68419d1a24507 (оба CI success согласно отчёту 09). Cloudflare build cf6ee699-d590-4f57-bf87-5e7ba09405ff, Worker 8059cfd0-a942-4e6c-8b88-88e8a4c012cb, предыдущий 94f61439-9f7c-49d5-9320-3ea074257dbf. Сборка 28.12.2026 11:14 МСК (2026-12-28T08:14:31.756Z), 100% трафика с 11:17:51 МСК (2026-12-28T08:17:51.912Z).
- Production personal-hub-db, DB binding подтверждён; сохранена точка Time Travel около 11:15 МСК, 7 дней. До миграции 14/14 определений 0012 совпали, PRAGMA foreign_keys=1. Только 0013_year.sql, один раз через D1 Studio Run all in transaction: Executed 21/21. После — 14/14 ожидаемых определений (5 таблиц, 6 индексов, 3 триггера), PRAGMA foreign_key_check: 0 строк. Счётчики grants/operations/audit/visibility одинаковы до и после; прежний срок действующей привязки сохранён. 0012 не повторялась, ledger не правился.
- /health ok, database connected. /app/ server, фактический футер «Версия 0.2.1 · 28.12.2026, 11:14 МСК», метаданные совпали. /api/v1/ph26/manage подтвердил действующую привязку и неизменный срок (совпадает с агрегатом D1). Секреты, флаги, Site, действующее разрешение не менялись; личные записи не читались, тестовых записей и новых прав не создавалось. Откат не потребовался.
- Готово к новой привязке на 365 суток, которую выполняет владелец, без автопродления. Для досрочного перехода сначала отключить прежнюю привязку, войти заново, получить новый код и повторно указать видимость; год срока не гарантирует бесплатность хостинга. Далее 00 — принять отчёт и документационный PR, 09/владелец — привязка. Без повторных пилотов.

## 28.12.2026, 11:09:13 МСК — 09 | #45, срок персонального разрешения
- feat/45-year-grants от main e7f4f288992afc8b3f58bd9bafeb68592ef41c01. Код 8ea308af10cde5655b85e725661394f8eaf681df, кандидат 0.2.1. Новая выдача на 365 суток без автопродления. Для перехода нужна одна новая привязка. Старые даты и отзывы сохранены.
- tsc --noEmit и node ph26-year-check.mjs прошли локально. На синтетической D1 проверены 0012 → 0013_year, сохранение строк, связей, аудита, индексов, триггеров и ключей операций, отказ старой форме и коду, отзыв, день 8 и граница истечения на сервере и в bridge. Облачные испытания не проводились. Site, рабочая БД и production не менялись.
- Далее 00 — согласование, 03 — только после разрешения по [инструкции](../integration/ph26/README.md). Год доступа не гарантирует бесплатный хостинг.

## 28.12.2026, 01:30:53 МСК — 03 | Выкладчик — PR #42, 0.2.0 (опубликовано)
- После [заключения 01](https://github.com/iveivs/personal-hub-with-ai/pull/42#issuecomment-8131916360) и [повторного разрешения владельца/штаба](https://github.com/iveivs/personal-hub-with-ai/pull/42#issuecomment-8132031073) возобновлена публикация. SHA b57eb27ba72f55c7da477acfcd525a2255803c0b; HEAD c58a3d797875a78ee1914c365166f202bdf08cbc, оба CI success; готовый Worker 9daec37a-a314-40ea-82e6-585c4b5d0054, предыдущий 2540533f. Сборка 28.12.2026, 01:05 МСК (2026-12-27T22:05:15.980Z).
- D1 personal-hub-db, binding DB совпадает. Перед повторной попыткой контрольный SELECT: control=1, integration_objects=0, ledger=0011_calendar.sql, calendar_table=1. Свежая точка восстановления Time Travel около 01:29 МСК (7 дней; bookmark не публикуется). Единственная разрешённая повторная отправка точного файла backend/migrations-ph26/0012_personal.sql в D1 Studio через Run all in transaction: Executed 14/14. Read-only сверка sqlite_schema: 14/14 определений совпадают с релизным SQL (5 таблиц, 6 индексов, 3 триггера). Ledger вручную не изменялся, migrations-ai-local не применялись.
- Worker активирован на 100% трафика 28.12.2026, 01:30:53 МСК (2026-12-27T22:30:53.767Z). /health: status=ok, database=connected; /app/ метаданные server/0.2.0 и дата сборки совпали, футер «Версия 0.2.0 · 28.12.2026, 01:05 МСК». GET /api/v1/ph26/calendar/events без реквизитов вернул {"error":"disabled"}; PH26_ENABLED не включён. Site, секреты и права не изменялись. Нет чтения личных записей и тестовых записей в production. Откат не потребовался.
- Далее 00 — принять отчёт и документационный PR #43. Для дальнейшего включения интеграции требуется отдельное согласование и проверка приватности/autofill по инструкции; #26 и draft #27 оставить открытыми.

## 28.12.2026, 01:16 МСК — 03 | Выкладчик — PR #42, 0.2.0 (остановлено)
- Согласованный релиз b57eb27ba72f55c7da477acfcd525a2255803c0b, проверенный HEAD c58a3d797875a78ee1914c365166f202bdf08cbc (Backend CI и Frontend CI success). Cloudflare build 1a5bf7b9-4ea5-4770-8d55-bf715ab41db5, готовый Worker 9daec37a-a314-40ea-82e6-585c4b5d0054, сборка 28.12.2026, 01:05 МСК (2026-12-27T22:05:15.980Z). Лог подтверждает DB = personal-hub-db, preview отключены. Не активирован.
- До миграции журнал D1 содержал 0001–0011 (0011_calendar.sql), число объектов ai_*/ph26_* = 0. Получена точка восстановления Time Travel (семь дней; около 01:13 МСК, bookmark не публикуется). Предыдущий Worker 2540533f, 100% трафика. SQL backend/migrations-ph26/0012_personal.sql отправлен один раз через Console. Однозначного ответа нет; последующий read-only запрос схемы не показал результат, Explore Data показал No schemas found. Фактическое применение и полнота схемы неизвестны. Повторного исполнения и записи в ledger не было. migrations-ai-local не применялись.
- Выкладка остановлена по [поручению штаба](https://github.com/iveivs/personal-hub-with-ai/pull/42#issuecomment-8131604261). /health отвечает status=ok, database=connected; /app/ фактически 0.1.2 · 22.12.2026, 09:55 МСК (2026-12-22T06:55:46.803Z). Worker не переключался, откат кода не требовался; восстановление D1 не выполнялось во избежание потери новых записей. Site, секреты и права не изменены, интеграция не активирована; проверка нового endpoint отложена до публикации. Личные данные не читались, тестовых записей нет.
- Далее 00 → 01/02: восстановить достоверное чтение схемы production D1, установить точное состояние 0012 без повторного выполнения; при частичном применении согласовать безопасное исправление/откат отдельно. Только после подтверждения схемы и отключённого PH26_ENABLED продолжить публикацию. #26 и draft #27 оставить открытыми. 

## 27.12.2026, 22:14 МСК — 09 | #41, персональный календарь
- feat/41-private-calendar от main 4cdc6a65e8094f78e45446fafc84d0f15e65bd3d. Код eb9f2270ef4948c3954f1ef9c9054692ad90796d. Предложена 0.2.0, без публикации. Отдельная миграция 0012_personal, оба флага по умолчанию выключены.
- После решения 8128179915 подготовлены короткая привязка из PersonalHub, зашифрованное хранилище Site, разовое создание, видимость по экземпляру и версии, отзыв и указание неполноты расписания. [Инструкция](../integration/ph26/README.md).
- Локально прошли TypeScript backend, сборка адаптера и node ph26-check.mjs на двух изолированных D1 с синтетическим ключом. Одна запись через обычный API при повторе, конфликт 409, до согласия пусто, после согласия одно событие, после отключения 401 и очистка. Существующий Site и реальные данные не затронуты.
- Следующий исполнитель 00. До активации проверить прямое автозаполнение менеджером паролей, приватность, бесплатные лимиты и получить отдельное разрешение. #26 и #27 открыты.

## 24.12.2026, 10:07:56 МСК · 02 | Разработчик — MVP, dev/33-cloud, PR #34
- Код 0640b52a461d9de3e8f277c98c11db757520adea. Одноразовое окно AppKit и явная активация календаря после ручной сверки ревизии. Версия 0.1.2 без релиза.
- Локально tsc -p stand, gate-check.mjs, имитация stdin окна и diff --check прошли. SIGKILL тестового клиента до возврата ID, GET/POST 403, несовпадение ревизии, отказ после stop без ID и 0 активных грантов. При обрыве блокировка не заменяет отзыв.
- Linux, окно на Mac не собрано и не испытано. Облако, Sites, production не затронуты, 0 ₽. Далее 00 — ревью, до реального допуска проверить окно на Mac на синтетике. #35 на паузе.

## 24.12.2026, 09:23:01 МСК · 02 | Разработчик — #33
- dev/33-cloud, код 615add3112e83e8f857c8f757787085c0698e38a, база 2bfd81ab77232444be29ec47cb6edb256a70549e. [Сборка, управление и передача 09](../backend/stand/cloud/README.md). Без продуктового релиза, версия 0.1.2.
- Локально прошли tsc -p stand, stand/check.mjs, stand/cloud/check.mjs и diff --check. Фиктивный реестр, SQLite и имитация Cloudflare. При отказе HTTP проверены независимое выключение и очистка, отказ при чужой базе и неподтверждённом выключении.
- Реальные права, ответы управления, доставка реквизитов и фактическое отключение в облаке не проверялись. Облачный прогон не использован, ресурсов и расходов нет. Далее 00 — ревью, 09 — закрытая доставка. #26 и #27 оставить открытыми.

## 23.12.2026, 19:20:34 МСК · 02 | Разработчик — #31
- dev/31-stand, код 7cc5fe667ddf7fa95334870b43a72bc3e43d5e75, база f3010be04fd712e0655003396a9d6efdc5a8b5a2. [Локальный вход и контракт 09](../backend/stand/README.md), закрытые команды сессии, гранта, точечного согласия и остановки. Версия 0.1.2 без релиза.
- TypeScript backend и стенда, 56 тестов, stand/check.mjs и diff --check прошли. Новая D1 0001–0013, один вымышленный владелец, исходные счётчики нулевые. Проверены изоляция сборки, отказы при чужом origin, неверной метке, отсутствии допуска, истечении времени и смене версии. После отзыва GET/POST 401, осталась одна тестовая серия. После остановки 403, активных сессий, грантов и согласий 0. Локальная D1 освобождена.
- 0 ₽. Без внешнего стенда, MCP, реальных данных и production. Далее 00 — ревью. Запуск в облаке требует отдельного решения. #26 и #27 открыты.

## 23.12.2026, 18:57:10 МСК · 02 | Разработчик — #29
- dev/29-calendar, SHA ff2ffaf73f19eda479c761f443499b398b87cc4b. GET/POST календаря, opt-in по экземпляру и версии, атомарные аудит, квота и защита от дублей. Только чистая локальная схема 0012–0013, синтетические данные. Продуктового релиза нет, версия 0.1.2 без изменений.
- TypeScript, 56 тестов, calendar-local.mjs (сверка API, границы, DST, потеря ответа, гонка, отказ аудита, видимость, пагинация, отзыв до записи), HTTPS smoke #25 прошли. Для Wrangler список интерфейсов процесса ограничен loopback из-за ошибки uv_interface_addresses. Git diff --check чист.
- UI, MCP, production и облачные миграции не менялись. Хранение операций до сброса тестовой БД. Далее — согласование 00, #26 и #27 остаются открытыми.


## 23.12.2026, 02:46:09 МСК · 03 | Выкладчик — опубликован релиз PR #20
- Версия приложения **0.1.2**, Issue #18, [PR #20](https://github.com/iveivs/personal-hub-with-ai/pull/20). [Поручение штаба](https://github.com/iveivs/personal-hub-with-ai/pull/20#issuecomment-7940426582); публикация утверждена. Проверенный SHA e058b93ce2bc225ed6d1d1ae64de89c2cf4de7ae, итоговый SHA 33b0935fb3d8b61822a9c1cb25ef4dab27c2da07; патчи всех 8 файлов совпадают. Frontend CI 50992644083 и Backend CI 50992644098 — success, повторно не запускались.
- Существующая интеграция Cloudflare с main собрала Worker 2540533f для указанного итогового SHA (Ready, 56s); активирован на 100% трафика 23.12.2026, 02:46:09 МСК. Предыдущий Worker для отката 8e4c0ef3. Миграций нет, D1 и инфраструктура не изменялись.
- Фактический момент production-сборки из HTML personalhub-built-at: 2026-12-22T06:55:46.803Z (22.12.2026, 09:55:46.803 МСК), mode server; в интерфейсе подтверждена строка «Версия 0.1.2 · 22.12.2026, 09:55 МСК». /health — status ok, database connected; /app/ открывается. Только read-only smoke; личных записей не вносилось.
- Ограничения: полное повторное тестирование и визуальная приёмка навигатора на реальном iPhone не проводились; последняя — владельцем. Следующий исполнитель: главный штаб — принять отчёт и согласовать документационную запись. Код не изменён; SHA записи будет в PR/Git.

## 22.12.2026, 10:18:25 МСК · 02 | Разработчик — Issue #22: AI/MCP stage 1A, локальная security foundation
- Ветка feat/ai-security-foundation; база 0e2896f8ce388b0981b1a277c9c7ad2078ad3c1d (PR #21); SHA реализации 324c480a07d89334b17a027fb4395ddce07ecb3c. Версия приложения 0.1.2 не повышалась: локальная foundation, не продуктовый релиз.
- Раздельные терминальные /api/v1/ai и /api/v1/integrations, test-only HTTPS loopback, AI_ENABLED=false по умолчанию, независимые scopes и grant tokens (256-bit secret, hash only, expiry, revoke); выдача со свежей действительной OAuth session (5 мин), явным подтверждением и Origin, уменьшение через CAS, revoke-all, безопасный owner-only audit. Условный INSERT audit повторно проверяет grant на успех probe; issuance/reduce/revoke и аудит атомарны. Миграция backend/migrations-ai-local/0012_ai_security_foundation.sql отдельно от production, отдельный локальный конфиг. Доменные маршруты Calendar MCP отсутствуют.
- Локально: 56 backend-тестов, 6 SQLite-проверок, TypeScript, миграции в отдельной временной D1, dry-run — успешно. HTTPS Wrangler в текущей среде не запустился (uv_interface_addresses, системное ограничение). Реальная local Wrangler D1 проверка в Backend CI (issue/reduce/revoke/expiry, race, закрытые endpoints, cookie != bearer, cross-env, audit rollback, quota и kill switch); финальные CI/SHA — в PR. OAuth в испытаниях только синтетические сессии, реальные GitHub повторные входы не проверялись.
- Production Worker/D1, настройки Sites, тарифы, frontend version не менялись; нулевой бюджет. Внешний HTTPS-transport, календарь и реальные данные не включены, production migration/retention требуют отдельного поручения. Профильная документация обновлена. Следующий исполнитель — главный штаб для технической приёмки, затем инженер интеграции по отдельному заданию.


## 22.12.2026, 09:32:31 МСК · 02 | Разработчик — Issue #18: выравнивание навигатора месяца
- Ветка fix/month-navigator-layout; база 6d32788921c6646a48a5dfa50f3e1b44f97ea01b. Предложенная версия 0.1.2 (предыдущая 0.1.1); согласование номера и слияния у штаба/владельца. SHA реализации: 24589c80fd3c54942c6a4926baa486bc9c686ec1.
- Общий MonthNavigator для «Спорта» и «Финансов»: подпись связана с нативным Select, вынесена над рядом; квадратные стрелки и поле равной высоты на токенах v1, gap 8 px, поле занимает остаток ширины. Возврат к текущему месяцу отдельной строкой; reflow при недостаточной ширине относительно текста. Логика навигации, данные и API не изменены.
- Локально 75 frontend-тестов, TypeScript, preview/server Vite и PWA — успешно. Добавлен Chromium smoke для обоих потребителей на 320/390/440/1440 CSS px, обеих тем, 200% размера текста и клавиатуры. Локальный Chromium без исполняемого бинарника, результат browser smoke и обязательных CI фиксируется в PR. Реальный iPhone не проверялся; скриншот владельца не публиковался.
- Документ frontend-architecture обновлён. Production/main не изменены, миграций нет. Следующий исполнитель после зелёного CI — главный штаб для согласования PR и версии.
- 22.12.2026, 09:40:59 МСК: PR #20 синхронизирован с main 7f4f97ec7d13f4917da3dde207d3b385cd800919 после PR #19; разрешён единственный конфликт журнала с сохранением обеих записей. Код и тесты идентичны проверенному SHA bd0ae2e7a98ed254a8eb30e880b65856045173dd (Frontend CI 50991678227, Backend CI 50991678293 — success). Версия 0.1.2 и публикация утверждены владельцем; итоговый SHA и CI синхронизации фиксируются в PR #20. Следующий исполнитель — главный штаб для слияния.

## 22.12.2026, 09:24:05 МСК · 03 | Выкладчик — опубликован релиз PR #17
- Версия приложения **0.1.1**, Issue #14, [PR #17](https://github.com/iveivs/personal-hub-with-ai/pull/17). [Поручение штаба](https://github.com/iveivs/personal-hub-with-ai/pull/17#issuecomment-7939570495); публикация утверждена. Проверенный SHA 7b2ec43cfaaafd74a76e4935e0408dd077017b1a, итоговый SHA 6d32788921c6646a48a5dfa50f3e1b44f97ea01b; патчи всех 17 файлов совпадают. Frontend CI 50930553278, Backend CI 50930553351 — success, повторно не запускались.
- Существующая интеграция Cloudflare с main собрала Worker 8e4c0ef3 для указанного итогового SHA (Ready, 35s). Активирован на 100% трафика 22.12.2026 09:24:05 МСК; предыдущая версия для отката 46b239cf. Миграций нет, D1 и инфраструктура не изменялись.
- Фактический момент production-сборки из HTML personalhub-built-at: 2026-12-22T06:20:26.544Z (22.12.2026 09:20:26.544 МСК), mode server; в интерфейсе подтверждена строка «Версия 0.1.1 · 22.12.2026, 09:20 МСК». /health — status ok, database connected; /app/ открывается. Активный Worker 8e4c0ef3, 100%. Только read-only smoke; личных записей не вносилось.
- Ограничения: полное повторное тестирование и визуальная проверка iPhone не проводились; последняя — владельцем. Следующий исполнитель: главный штаб — принять отчёт и согласовать документационную запись. Код не изменён; SHA записи будет в PR/Git.

## 22.12.2026, 02:59:09 МСК · 02 | Разработчик — задача №3 (Issue #14): версия фактической сборки
- Ветка feat/build-version, базовый SHA 9bb9c222ba4f1eb9ff45f5dcbfddd7f893641753; выкладка PR #13 подтверждена принятым PR #16. Предложенная версия 0.1.1 (предыдущий продуктовый релиз 0.1.0); согласование номера и слияния у штаба/владельца. SHA реализации формируется при коммите; подтверждение в PR.
- Реализован единый источник версии (frontend/package.json и синхронизированный lock), автоматический неизменный момент реальной сборки Vite в МСК, строка без SHA в нижней части общей оболочки над навигацией. Dev/test не имитируют сборку. HTML содержит версию и UTC-момент, скрипты build/PWA/stage проверяют и фиксируют данные фактического артефакта. API/D1 и продуктовые модули не менялись.
- Локально: 73 frontend-теста, обе сборки TypeScript/Vite, проверки PWA и staging server-assets — успешно. Пример проверенной локальной server-сборки 0.1.1 · 22.12.2026, 02:58 МСК (UTC 2026-12-21T23:58:21.132Z), не production. Новые browser-smoke сценарии в CI; итог CI фиксируется в PR. Реальный iPhone не проверялся.
- Профильные документы обновлены. Production и main не изменены; миграций нет. Следующий исполнитель после зелёного CI — главный штаб (согласование версии/PR), далее выкладчик с фиксацией метаданных production-сборки по регламенту.

## 22.12.2026, 02:48:48 МСК · 03 | Выкладчик — опубликован релиз PR #13
- Релиз Mobile First и календаря, frontend package **0.1.0** (версия согласована штабом до реализации Issue #14). [PR #13](https://github.com/iveivs/personal-hub-with-ai/pull/13), проверенный SHA 7710d59ec1b2f64c06d9e179e5c640c0f51b17a1, опубликованный squash SHA 1e7cb46402f5a5382e40a62f547f1f36b3d378e1; соответствие изменений подтверждено сравнением patch и SHA файлов. Frontend CI 50810868495 и Backend CI 50810868595 — success, повторно не запускались.
- Владелец утвердил merge, миграцию и публикацию; [поручение штаба](https://github.com/iveivs/personal-hub-with-ai/pull/13#issuecomment-7930102131). Существующая интеграция Cloudflare с main автоматически собрала Worker 46b239cf (Ready, 45s), привязанный к указанному итоговому SHA; предыдущий активный Worker e36178ef.
- Production D1: подтверждены 0001–0010 и отсутствие calendar_series; до изменения получен Time Travel bookmark (окно восстановления 7 дней, идентификатор не публикуется). В dashboard выполнен точный добавочный SQL 0011_calendar.sql и зарегистрировано применённое имя в d1_migrations. Проверка: migration_applied=1, table_exists=1. Личных данных и тестовых записей не вносилось. При откате вернуть Worker e36178ef, сохранить calendar_series; восстановление D1 только при отдельном согласовании.
- Worker 46b239cf активирован на 100% трафика 22.12.2026, 02:48:48 МСК. Read-only smoke: /health status ok, database connected; /app/ открывается, в существующей сессии виден календарь и доступен GET /api/v1/calendar (пустой список, без записи). Неавторизованный запрос, реальные изменения событий, визуальная приёмка iPhone и функция строки версии (Issue #14) не проверены. Не заявляется полная функциональная production-приёмка. Инфраструктура и код не перенастраивались; legacy Pages не изменены.
- Следующий исполнитель: главный штаб — принять отчёт; разработчик — Issue #14. Документационная запись в отдельной ветке, SHA её коммита ещё не существует на момент записи; см. PR/Git.

## 22.12.2026, 02:27:29 МСК · 00 | Главный штаб — общий регламент версионирования
- Владелец уточнил формат строки приложения: только версия, дата и время МСК; без хэшей. Issue #14 актуализирован. Обязательные правила для всех ролей добавлены в AGENTS.md.
- Ветка docs/release-versioning; базовый SHA 1e7cb46402f5a5382e40a62f547f1f36b3d378e1; SHA документационного коммита ещё не существует на момент записи; см. подтверждение ниже. Код, production и D1 не изменяются; номер следующего продуктового релиза ещё не согласован.
- Следующий исполнитель: разработчик по Issue #14 после завершения выкладки PR #13 и согласования регламента; выкладчик продолжает текущий релиз без изменений.

Подтверждение SHA документационного изменения: c637c9688824cc881dc3fb162128ddfcf83ffc9c.

## 21.12.2026, 16:25:55 МСК · 02 | Разработчик — задача №2: календарь, события и повторяющиеся серии
- PR #13, ветка feat/mobile-first-calendar-shell. Этап 1: SHA 375abb93ca5484bed23f5b1285b0bd56a1974f47, Frontend CI 50807255373 и Backend CI 50807255425 — success. SHA завершения формируется при коммите, подтверждение проверенного SHA и CI — в PR.
- Реализован календарь с отдельными событиями: день/неделя/месяц, all-day/временные интервалы, быстрый ввод, отображение задач без дублей, все утверждённые частоты/окончания/области изменения, календарь «Сегодня», восстановимая корзина. API защищён сессией, owner scope и CAS; миграция 0011 добавочная, разделение серии атомарно. Общая модель повторов в shared/calendar, изолированный preview.
- Локально: 51 backend-тест, 70 frontend-тестов, 6 SQLite-тестов, обе сборки/PWA, миграции локальной D1 0001–0011, Worker dry-run успешны. Сквозные сценарии добавлены в существующий CI, окончательная приёмка по результатам CI. Визуальная приёмка на настоящем iPhone не проводилась. Production, main и production D1 не изменены.
- Технические решения и пределы (DST, отсутствующие даты, исключения, размер агрегата, стратегия отката): backend README и docs/frontend-architecture.md. Следующий исполнитель после зелёного CI — главный штаб/владелец для согласования PR, затем выкладчик по регламенту; production-миграция требует резервной копии и утверждения.

## 21.12.2026, 16:06:05 МСК · 02 | Разработчик — задача №2, этап 1: мобильная оболочка и календарь задач
- Ветка feat/mobile-first-calendar-shell, база d3b575e2a134263adbea6109f7bb174fc5ccd3a1 (PR #12). SHA изменений формируется при коммите, подтверждение в PR.
- Реализованы нижняя навигация, листы задач и модулей, глобальный быстрый ввод, адаптация боковой панели, день/неделя/месяц для GTD. Сохранены существующие маршруты и старый список календарных задач; изменён только frontend.
- Локально: 70 тестов, TypeScript, preview-сборка и PWA — успешно. Chromium в среде без исполняемого бинарника, браузерный smoke ожидает CI. Визуальную приёмку владельцем не подменять автоматическим тестом.
- Ограничения: отдельные события и повторы ещё не реализованы (правила утверждены владельцем); не готовый релиз. Production, main, API и D1 не изменены. Следующий исполнитель: разработчик — CI и реализация событий после этого этапа; merge/выкладка только после согласования.

## 20.12.2026, 14:43:04 МСК · 01 | Дизайнер — задача №2: Mobile First и календарь
- Владелец согласовал UX-концепцию. Ветка design/mobile-first-calendar-v2, базовый SHA PR #11 87a0b9c427bfc1b04e5b1d704423d4fd760ea4dd, SHA макетов и спецификации ff0d81ddcdcc9f923f7b0d04b54fd4ae559c7e60. Сохраняется дизайн-система v1. Двенадцать SVG в [временной папке](design/tmp/mobile-first-v2/README.md), правила и критерии приёмки в [frontend-архитектуре](frontend-architecture.md).
- Проверка: 12 SVG разобраны XML-парсером и отрисованы Inkscape; обзор компоновки, затем исправлено затемнение модальных окон и повторно отрисованы 2 SVG. Только документационные изменения; код приложения, API, БД, токены и production не изменялись. Реальный iOS/WCAG и функциональность приложения не проверялись: это визуальные референсы, не работающий UI.
- Следующий исполнитель: 02 | Разработчик — реализация после передачи владельцем; согласовать модель событий и повторы, проверить технически. PR #11 должен быть принят первым, затем этот PR. Владелец проводит визуальную оценку на iPhone; выкладка только по регламенту.

## 20.12.2026, 14:19:53 МСК · 00 | Главный штаб — приоритеты Mobile First, календарь и интеграция ИИ
- Владелец согласовал направления и последовательность работ. Обновлён мастер-план: мобильная навигация и сценарии, календарь, будущий защищённый коннектор ИИ (включая Dot при подтверждении поддержки).
- Ветка docs/calendar-mobile-first; базовый SHA 4cc5d167fc63363418a89261d43030e59bf91534. SHA документационного коммита ещё не существует на момент записи; см. подтверждение ниже.
- Проверка: прочитаны актуальные регламент, мастер-план и журнал; дизайн-система v1 объединена с main (PR #10). Код, production и D1 не изменяются; возможности коннектора и мобильная приёмка не проверялись.
- Следующий исполнитель: дизайнер — UX-концепция и согласование с владельцем. Разработка и выкладка только после соответствующей передачи.

Подтверждение SHA документационного изменения: b7ec04e65e5db2a2a90248b7a6c59c9cf4010751.

## 20.12.2026, 11:50:06 МСК · 02 | Разработчик — техническая приёмка дизайн-системы v1
- PR #10, ветка design/system-v1; проверенный SHA e9c8dc959af44c106a7707004de9d06e2f432939. Устранён блокер Backend CI (GHSA-37g9-w4hg-h9qr): Wrangler 4.169.0 → 4.176.0; miniflare 5.20261216.0, ws 8.23.1. Lock-файл сгенерирован npm, минимум Node.js 22.19.0 указан в package.json и backend README. Порог аудита не снижен.
- Добавлены 3 теста React primitives: связи label/hint/error, нативные контролы, доступные статусы и таблица. Визуальные компоненты и бизнес-логика не изменены.
- Frontend CI 50603869200 — success (68 тестов, typecheck, обе сборки, preview/server browser smoke, PWA, аудит 0). Backend CI 50603869198 — success (41 API-тест, 5 SQLite, локальные миграции, dry-run, PWA, HTTPS/D1 integration, аудит 0). Проверки относятся к указанному SHA; настоящий iOS/Safari и WCAG остаются у дизайнера.
- Техническая приёмка пройдена. Production, D1 и main не изменены. Следующий исполнитель: дизайнер — визуальная приёмка; штаб/владелец — разрешение на merge. До утверждения не использовать как интегрированную систему в main.

## 20.12.2026, 04:04:15 МСК · Главный штаб — регламент команды
- Задача: документационная реорганизация по образцу Тьюттори, согласована владельцем.
- Ветка: docs/agent-workflow; базовый SHA: dca3bb2739a5e81af10d2de1b9a576fcea60f426; SHA текущего документационного коммита ещё не существует на момент записи; точный SHA будет в PR/Git.
- Выполнено: общий регламент, архитектура, backend/frontend правила, выкладка, мастер-план и формат журнала. Код, инфраструктура и D1 не изменяются.
- Проверки: подготовка документации на основе существующих правил и карты main; CI и слияние ещё не подтверждены.
- Следующий исполнитель: штаб — согласование PR, затем профильные чаты.

## Исторические записи (исходный порядок сохранён)
## 30.11.2026 — инфраструктура и организация
- Исходный frontend адаптирован для работы вне Claude (коммит 513b09c): localStorage и экспорт JSON; пользователь подтвердил работоспособность локального сохранения.
- Созданы Worker personal-hub-api и D1 personal-hub-db; DB binding подтверждён скриншотом.
- В GitHub добавлены backend/src/index.js (0f9a014), backend/wrangler.jsonc (c4ddc40), backend/README.md (65d6dc1).
- Подключена нативная интеграция Cloudflare с выбранным репозиторием, main, /backend. Первый автоматический деплой Ready, версия 12fb6fdc, 48 секунд; пользователь подтвердил ответ /health: status ok, database connected.
- Документация проекта: AGENTS.md, docs/master-plan.md, docs/development-log.md. Код приложения в рамках этого шага не изменяется.

### Ограничения
Проверка health выполнена пользователем в браузере; полноценные автоматические тесты не настроены. Отсутствуют авторизация, миграции, API данных и интеграция ИИ. Отключение preview builds необходимо перепроверить до работы с реальными данными.

### Следующий шаг
Согласовать схему базы и API; подготовить изолированное тестовое окружение. Не вносить личные данные до проверки авторизации.

## 30.11.2026 — решение о модернизации
- Пользователь согласовал общую модель данных и REST API. Первая миграция подготовлена в feat/initial-d1-schema; production не изменён. Проверка D1/Wrangler остаётся открытой.
- Пользователь согласовал React, TypeScript, Vite, CSS Modules, React Router, TanStack Query, Vitest; backend TypeScript, Hono, Zod, Vitest на Workers/D1.
- Сохраняем рабочую версию, переносим модули постепенно. От отдельной облачной тестовой базы пока отказались в пользу локального Wrangler.
- В этом шаге только документация; новый стек ещё не установлен и не проверен. Далее: каркас frontend в отдельной ветке.

## 30.11.2026 — frontend foundation
- Added frontend/ skeleton on feat/frontend-foundation (7456da7): React/TS strict/Vite, CSS Modules, HashRouter, QueryClientProvider, route placeholders and navigation unit test.
- Node v22.16.0 and npm 10.9.2 available. npm ping failed EAI_AGAIN registry.npmjs.org. Dependencies, lockfile, typecheck, tests and build not verified. Dependency versions provisional; resolve and audit before merge.
- No change to root index.html, main, Cloudflare or production database. No merge or deployment requested. Next: restore package registry access, generate lockfile and run checks; then migrate original design and navigation.

## Frontend CI
- User chose browser-only development with GitHub Actions, no local terminal required. Added .github/workflows/frontend-ci.yml (2929cd5) to feature branch: Node 22, dependency install (npm ci once lockfile exists), typecheck, unit tests, build, high-severity audit and lockfile artifact. No deploy or production credentials.
- First run and lockfile retrieval not yet verified. Do not merge until checks pass and lockfile is committed. Next: inspect Actions run and resolve failures.

## Frontend CI audit remediation
- Run 46464678664: install, typecheck, one navigation test and Vite build passed; npm audit failed (8 vulnerabilities). Upgraded router, Vite and Vitest in 676440b.
- Run 46465413203: install, typecheck, test and build passed; audit failed with three remaining vulnerabilities in the Vitest dependency chain (two critical, one moderate).
- Upgraded official CI actions to v7, removed persisted checkout credentials and excluded docs-only pushes (3710d9d); upgraded Vitest to 5.1.2 as recommended by the second audit (4d895e7). Audit remains mandatory. Draft PR #2 opened for inspection; no merge or production deployment. New run not yet verified; lockfile still needs retrieval and commit. No production data changes.

## Frontend CI — reproducible installation
- Run 46466103701 passed all checks and generated lockfile. One-time workflow run 46466471250 verified its artifact and committed frontend/package-lock.json (9e638ed); separate verification job checked out that exact commit and passed npm ci, typecheck, one test, Vite build and npm audit (0 vulnerabilities).
- Removed one-time write-capable workflow (32406e7); permanent read-only CI now requires npm ci (3e8557e). Updated frontend README (45bdb06). Permanent CI after cleanup still needs verification on latest head. Draft PR #2 not merged. Legacy site, backend and D1 untouched.

## Frontend foundation acceptance
- Final permanent CI run 46466783423 passed on 6562a0c (npm ci, typecheck, test, build and audit). User approved continuation; PR #2 squash-merged as 40cfebc. Verified root index.html unchanged and frontend/package-lock.json present on main.
- GitHub Pages publishing settings and backend code unchanged. Post-merge hosting deployment not verified. Browser UI parity not yet tested; new frontend remains a scaffold. Next: port original navigation, layout and design tokens in a separate branch; add browser-level checks. Extend CI push scope to main and future frontend branches as appropriate.

## Frontend layout migration
- Branch feat/frontend-layout: extracted original design tokens, responsive sidebar, layout, shared Button/PageHeading/EmptyState and isolated theme preference logic. Restored all legacy navigation sections and added a finance placeholder. Capture deliberately disabled until inbox is ported; no module data is accessed. App composition remains small; routes have one typed configuration.
- Added route/theme tests and server-rendered shell tests (1b819d0). CI push scope extended to main; PR checks remain enabled. Browser interaction and visual parity not verified. No legacy frontend, database or production settings changed.
- User explicitly requested reusable components and architecture accommodating changing requirements and scaling. Rules extended in AGENTS.md: modular domains, clear dependency direction, separate UI/business rules/data access, tested contracts, no premature abstraction. Next: verify CI, review layout then migrate inbox/GTD in increments.

## Authentication and plugin planning; browser verification
- CI 46468047313 passed for layout commit 9c247e4 (7 tests, build, 0 audit vulnerabilities). User confirmed mandatory application login and interest in an optional no-extra-cost ChatGPT plugin. Updated master plan (7885783): real server authentication/authorization before personal data, protected UI routes, separate scoped integration identity, shared domain services, research actual plan eligibility and cost before enabling MCP. No authentication or MCP code implemented yet.
- Added browser smoke script (6521de7), wired into CI: local built frontend, isolated Chrome profile, desktop/mobile navigation, theme persistence and screenshots. No new dependencies; browser test result pending. Existing production untouched. PR #3 remains draft.

## Layout browser review
- CI 46468624893 passed: npm ci, typecheck, seven tests, build, zero reported vulnerabilities, desktop/mobile browser smoke and screenshot artifact. Inspected desktop-light and mobile-dark screenshots; mobile navigation was vertically stretched and active tab was outside the visible strip despite passing smoke tests.
- Fixed mobile grid row sizing and auto-reveal of active navigation link (0787d45, b7bd081); added regression checks for compact header and active link visibility (7467468). Revised CI and screenshots still need verification. PR #3 remains draft; no changes to main, live legacy app, backend or database.

## Mobile/PWA requirements
- Final mobile regression CI 46469150445 passed on 2836444 (including compact navigation and active-link visibility). User requested iPhone home-screen installation and custom icon, as in previous projects. Added PWA requirements to master plan and AGENTS. Manifest, icon, real iOS installation and session handling are not implemented or verified yet; separate step before switching production. No live changes.

## Layout acceptance and GTD domain model
- PR #3 final CI 46469393682 passed (7 tests, browser smoke, zero audit vulnerabilities). Inspected updated mobile and desktop-light screenshots; compact menu and active mobile tab confirmed. User directed continuation; squash-merged PR #3 as 743bfc3. Verified root index.html unchanged. Real Safari/PWA and post-merge deployment not verified.
- Started feat/gtd-model: extracted legacy-compatible task type, pure inbox creation, status changes, completion/restore and inbox selector with six unit tests. No persistence, actual records, UI changes or API yet. Next: verify CI, review, then implement isolated preview inbox storage and UI separately. No production changes.

## GTD inbox and done preview
- Model CI 46469933058 passed. Expanded PR #4 as one atomic commit: capture, inbox list/count, title and notes editing, completion and restoration, test-only versioned localStorage adapter, storage validation/failure handling and tests. No old storage import, no real data, auth or API. Full processing wizard and remaining GTD screens deferred. CI concurrency cancellation and 7-day screenshot retention added per user request. New checks pending; do not merge until verified.

## GTD custom tags and inbox triage
- Previous inbox CI 46470772128 passed. Added user-defined multi-tag directory with stable IDs, reusable inline tag menu (create/select/rename/delete), search, untagged filter, AND multi-tag filter and chronological sorting. Tag deletion removes links, never tasks. Versioned preview snapshot supports v1 records without overwriting on read. Added domain, repository and browser tests. No production changes. User authorized autonomous implementation and iterative UX decisions. Next: verify current CI, then transfer GTD processing and remaining modules. Real data and publication remain gated by authentication and verification.

## GTD guided processing and action lists
- Tags CI 46472698914 passed all stages including actual Chrome tag flow. Added guided single-action processing (clarify, idea/reference, two-minute rule, delegate, date, next context/time/energy), filtered queue and skip/back; status lists, next-action filters, calendar groups, waiting/reference/someday and task-only Today focus. Project branch of wizard, trash, editable context catalogue, urgent strip and non-task Today data still pending. Added pure domain and browser tests. No production data. Current CI pending.

## GTD projects, contexts and urgent tasks
- CI 46473509212 passed typecheck, 29 unit tests, build and audit; browser stage failed at Chrome startup (timeout before app interaction). Increased startup window and enabled Chrome diagnostics. No claim of browser success for that commit.
- Added atomic project creation from inbox with first action, project cards/editing/steps/closure/reopening, custom context creation/rename/removal with task preservation, urgent editing and global strip. Project completion is blocked while open linked actions remain (no automatic completion of tasks). Preview schema v3 retains v1/v2 reads. Added tests for project/context rules; extended browser scenario. Pending CI. No production changes. Remaining legacy parity: trash/deletion, full task metadata editing, review, sleep/food/metrics, auth and backend. 

## GTD metadata, reversible trash and weekly review
- CI 46474842680 passed 32 tests, typecheck, build, audit (zero findings), desktop/mobile Chrome. Added full task metadata editor, reversible trash and restore (no permanent deletion), old done cleanup to trash, original nine-step review with live counts, persistent checks and seven-day Today reminder, Help page with truthful preview limitations. Review completion requires all nine steps (UX decision). Snapshot v4 retains prior versions. New domain/browser checks pending. Project deletion, export/import, full legacy visual parity, diary modules and backend/auth still outstanding. Production untouched.

## Sleep and daily check-in preview
- CI 46476214241 passed 35 tests, typecheck/build/audit and Chrome. Ported sleep diary (night, morning nap, day, optional quality/notes, wake-date grouping, elapsed duration captured at entry, no overlapping segments, history and reversible trash); 7-day statistics, 14-day stacked chart and Today's sleep summary. Added separate daily metrics (energy, wellbeing, summary), explicit save for notes; generic versioned preview repository, shared local dates and reusable chart for nutrition/finance. Original personalized bedtime goal not hard-coded; future configurable goals. No personal records, API, production or legacy storage access. New CI pending. Actual iOS not verified.

- Corrected earlier review browser script path: removed unused frontend/src/scripts/browser-smoke.mjs and put review/sleep/check-in persistence scenarios into actual frontend/scripts/browser-smoke.mjs. Earlier green review CI did not run its new browser scenario (unit tests passed). Current full CI still pending.

## Nutrition diary preview
- Ported meal types, date navigation, optional weight/time/notes, manually entered nutrition and provenance, editing, reversible trash and restore; Today nutrition summary, 14-day calories/macronutrients charts. Unknown nutrient values are null, not zero; partial sums explicitly marked. Reused diary storage, date utilities, chart and styles; added reusable day navigator. Automatic photo/text analysis not implemented, only source label. No personal data, no production changes. Added unit and actual CI browser scenarios. New CI pending.

- Prior sleep CI 46477448883 passed 40 tests, typecheck/build/audit (zero findings); browser reached review persistence and sleep save/reload, then timed out waiting for daily check-in. Corrected wait expression to return a boolean rather than a DOM object and added diagnostics (cause not yet verified). Nutrition and corrected browser flow require green CI before acceptance.

## Frontend acceptance and backend foundation
- Frontend CI 46477982712 passed 44 tests, build, audit, browser flows including review, sleep, daily check-in and nutrition. PR #4 squash merged as dcd0825. Root index.html verified unchanged. Live deployment and real iOS not verified. Separate feat/backend-foundation based on accepted main.
- Reused unmerged initial SQL migration; additive 0002 covers user-defined tags and owner-bound links, reversible trash, daily summary, local sleep times, external identities and hashed/revocable sessions. Added TypeScript Hono/Zod foundation, guarded session probe and local-only CI (API unit tests, SQLite schema constraints, Wrangler D1 local migrations and dry-run). No login issuance, no personal CRUD endpoints, no production secrets/data or migration application. Dependency lock pending generation/verification; no merge until committed and CI passes. Browser provider/session flow still to be implemented; do not treat bearer verifier as a completed login. 

## Browser authentication prototype and lockfile
- Backend CI 46485592694 passed five API tests, four SQLite constraint tests, two local D1 migrations, dry-run build and zero audit findings; frontend CI 46485592574 passed 44 tests and browser scenarios. Downloaded lockfile artifact 15408543366 and verified archive SHA-256; one-time workflow imports exact verified lockfile and replaces fallback npm install with npm ci. No remote deployment.
- Implemented GitHub OAuth authorization code/PKCE, state cookie, allowlisted identity mapping, HttpOnly cookie session issuance/expiry/revocation, strict same-origin CSRF boundary. Changed web session probe to cookie only. Added synthetic tests. Real OAuth app registration, same-origin frontend hosting, real Safari and personal CRUD remain outstanding. New CI pending.

- First lockfile import failed because GITHUB_TOKEN cannot modify workflow files (run 46486180290); archive and extracted lock checksum verified. Corrected importer to commit only backend/package-lock.json; permanent npm ci switch and removal of importer will be done separately through connector after verification. No permission escalation.

## Sport module and CI stabilization
- User requested sports/gym log and possible Apple Watch integration. Added separate Sport route, manual workouts and per-set logging, repeat set, exercise name suggestions/history, weekly statistics, 14-day chart, Today summary, reversible trash and pure tests. Preview storage isolated; 0003 adds owner-bound workout/set tables and external ID uniqueness. Preview uses Russian type labels; server uses stable type codes, API mapper required. Apple Health import is planned, not implemented. Added mobile browser scenario and SQLite tests. No production changes.
- Lockfile committed by importer as 71d1218; bot-triggered PR checks required action, importer verification failed on an auth test. Corrected test URL to configured HTTPS origin (relative URL failed before session verifier). Removed temporary importer and switched backend CI to npm ci in this connector commit. Full new CI pending.

## Monthly sport dashboard
- User requested no charts in Sport, monthly informational dashboard instead. Removed sport chart, added reusable month navigator, month-scoped totals and type breakdown, monthly workout list and collapsible exercise history; entry form collapsible. Added calendar boundary and statistics tests, browser month navigation and absence-of-chart check. Prior Sport frontend CI 46487343873 passed. Backend CI 46487343834 failed at npm ci due to inconsistent @types/node/undici-types lockfile, unrelated to this UI change; remains to fix before backend acceptance. No production changes.

## First protected task API and dependency repair
- Monthly sport frontend CI 46488217887 passed, including browser month navigation and absence of chart. Backend CI 46488218056 failed npm ci because transitive Cloudflare SDK selected @types/node 18, incompatible with Vitest/Vite peer ranges. Added explicit Node 22 types, one-time branch-only regeneration workflow that verifies clean install and all backend tests before committing only lockfile. No bypass or relaxed audit.
- Added separate task schema/repository/routes: owner-scoped list (cursor pagination), get, inbox create, metadata update, reversible trash and restore; strict validation, optimistic version check, session identity only, existing CSRF guard. Tag/project/context writes and diary APIs not yet implemented. Pending tests; production untouched.

## Owner-scoped workspace API
- Frontend CI 46489226962 passed. Backend lock repair 46489217798 reached typecheck after successful dependency regeneration and npm ci; Node-only SQLite tests lacked Node typings. Added separate Worker/test TypeScript configs and pinned Node 22.20.7 types (observed resolved version), rerun regeneration without weakening checks.
- Added catalogue and project API with normalized names, optimistic versions, owner checks, task tag links and database triggers for safe context/tag removal and project closure. Extracted shared bounded JSON reader and SQLite test fixture. Added integration scenarios with two synthetic owners. Remaining: atomic inbox-to-project conversion, default context provisioning, permanent project deletion (not approved), diary APIs and frontend sync. No production changes. Current checks pending.

## Protected sleep, nutrition and metrics API
- Frontend CI 46490211416 passed. Backend lock regeneration 46490200774 reached typecheck but failed on unsupported Worker TextDecoder constructor options. Corrected shared reader and separated verified dependency-lock commit from application verification in the one-time workflow; typecheck/tests/build/audit still mandatory. No merge while failing.
- Added shared repository/routes for simple diary records, separate Zod sleep and meal schemas, owner-scoped date-range pagination, optimistic updates, reversible trash. Sleep derives wake date from explicit timezone/instants and enforces non-overlap with 0006 triggers; unknown nutrition values remain null. Added daily metrics field patch with optimistic version and separate persistence. Integration tests exercise owner isolation, partial values, date filters, stale writes and restore overlap. Sport API and review/atomic conversion remain pending. No production changes. Current CI pending.

## Protected workout and weekly review API
- Lock regeneration run 46491095048 successfully committed backend/package-lock.json (ae9cd23); subsequent verification of that exact commit passed clean npm ci, typecheck, 18 API tests, 5 SQLite checks, six local D1 migrations, dry-run build and zero audit vulnerabilities. Removed temporary repair workflow. Bot-triggered PR checks had action_required, so a normal connector commit triggers fresh CI.
- Added owner-scoped workout CRUD/trash/restore and date-range pagination with ordered exercise sets; 0007 adds write nonce so stale writes cannot change children. All child changes and workout update run in one D1 batch; integration fixture emulates batch transactions and tests rollback. Manual source only, no Apple Health ingestion. Added review checklist API with version guards, reset and completion only after all nine steps; completed history retained. Added synthetic API tests. Frontend still preview-only; atomic inbox-to-project conversion and context provisioning remain, followed by session-aware frontend sync. No production changes. Current CI pending.

## GTD project operations and frontend API foundation
- CI 46491753488 passed 23 backend tests, 5 SQLite checks, local migrations, dry-run build and zero audit vulnerabilities; frontend CI 46491753434 passed browser checks and build. No production deploy.
- Added atomic project creation from inbox (preserves task ID, notes, tags) and active-project next-action creation, plus one-time default-context initialization (0008). Added synthetic rollback, stale write, owner isolation and initialization tests. Permanent project deletion remains excluded.
- Added frontend same-origin API client with bounded cursor collection, response decoding, typed errors, no redirects/no cache, session query/logout hooks and independent session gate. Server mode not enabled or mounted around preview providers. Actual remote data adapters and asynchronous form transitions remain, as do real OAuth setup and iOS verification. New CI pending.

## GTD remote data adapters and atomic tag editing
- CI 46492766972 passed 26 API tests, 5 SQLite checks, local migrations, dry-run build and zero audit vulnerabilities; frontend CI 46492766982 passed. No production deploy.
- Added atomic task create/edit with tagIds in one D1 batch (0009 write nonce; owner/version guarded), rollback and foreign-tag tests. Existing separate link/unlink API retained. Added frontend remote contracts, shared validators, cursor loading, explicit context ID/name mapping, full workspace operations (tasks, tags, contexts, projects, review), and TanStack Query hooks with serialized mutations, conflict messages and refresh. Added synthetic client contract tests. No automatic import, no personal data. UI provider/form conversion to asynchronous confirmed writes remains pending; adapters are not yet activated. New CI pending.

## Server GTD interface
- CI 46498945816 and 46498945758 passed frontend, 28 server tests, 5 SQLite checks, local migrations and audits. Connected existing GTD components to a separate remote provider with awaited mutations, busy/error states, and versions captured when editors open. Server build opt-in VITE_DATA_MODE=server; default build remains isolated preview. Server routes for diaries/finance explicitly unavailable; no preview providers mounted in server mode. Session gate clears workspace cache on logout/expiry/failed checks. Bulk trash uses individual requests and reports partial completion. New CI pending; remote browser integration, actual Worker static hosting/OAuth and diary adapters remain. No production changes or real data imports.

- Added separate server-mode build and local synthetic HTTP browser smoke to CI for auth gate, failed save with draft retention, conflict and reopening, confirmed write, persistence on reload, no local preview data and logout. This is not a real OAuth/D1 browser integration test. Logout disabled while workspace write is pending. Session expiry or invalid session can unmount forms; unsaved drafts are not persisted for security. Browser checks pending.

## Authenticated diaries frontend
- Backend CI 46500103820 passed 28 API tests, 5 SQLite checks, local migrations, build and audit. Frontend CI 46500103878 passed typecheck, unit tests, preview browser smoke and both builds; server smoke stopped at a heading selector that omitted the icon. Corrected selector.
- Added shared remote diary contracts, version-aware asynchronous mutations, per-module loading/error boundaries, sleep/meal/workout adapters and providers, remote daily metrics and today summaries. Server mode now routes all existing diaries through API only; preview mode remains isolated. Sleep retains original timezone for unchanged times, refuses changing times in another zone rather than silently shifting instants. Forms retain draft on rejected writes; conflicts require reopening record. Metrics text baseline prevents overwriting remote text while preserving immediate energy selection. Cache stays in memory under workspace prefix, cleared by session gate. Finance not connected. Extended synthetic browser fixture and tests across diaries; new CI pending. No production changes, real OAuth or Apple Health import.

## Finance ledger
- CI 46501026499 passed 62 frontend tests, preview and authenticated synthetic HTTP browser scenarios; backend CI 46501026507 passed 28 API tests, 5 SQLite checks, local migrations, dry-run build and audit. No production deploy.
- Added manual RUB cash-flow ledger: exact integer kopecks, date/direction/category/title/notes, monthly totals and category breakdown, filtering, reversible trash and Today summary. Generic default categories plus suggestions from entries; no personal records committed. 0010 migration and protected finance API reuse versioned diary CRUD, owner isolation and tests. Both preview and server routes connected; tests for amount parsing and monthly totals, API isolation/stale edits, server browser create/edit/trash/restore. New CI pending. No accounts/transfers, recurring obligations, bank connection, budgets, or import. No real OAuth/production changes.

## PWA and same-origin release candidate
- Finance CI 46502035017 passed 65 frontend tests and preview/server synthetic browser scenarios; backend CI 46502035055 passed 30 API tests, 5 SQLite checks, local migrations, dry-run build and zero audit vulnerabilities.
- Added relative standalone manifest, SVG favicon and deterministic generated opaque PNG 180/192/512, iOS metadata/safe-area/form zoom handling. Both builds validate manifest/icon sizes and data-mode marker. No service worker, offline capability or private persistent cache.
- Added optional Worker ASSETS binding and /app/ route with no-store/security headers, explicit redirect and no API fallback; staging script refuses preview builds. New local-only Wrangler configuration, full dry-run, local Worker HTTP smoke and route tests. Existing production Wrangler config and root index remain unchanged. Added release-checklist with approval, real OAuth, backups, iPhone/Mac verification and data migration gates. Current CI pending. No production changes.

## Release hardening and real local session integration
- CI 46504032533 and 46504032505 passed 65 frontend tests, 32 API tests, 5 SQLite checks, PWA assets, both browser flows, full local Worker dry run and local HTTP smoke. No actual Safari/OAuth/cloud verification.
- Checked current official GitHub OAuth PKCE and token deletion documentation, and Cloudflare Worker logging documentation. Added timeout-bound identity exchange and provider-token revocation (not grant deletion), fail-closed tests, global no-referrer and frame denial, disabled observability in local full-app candidate. Production logging must be disabled or verified redacted before OAuth setup; production configuration unchanged.
- Added real HTTPS local Worker/D1 smoke seeded with randomized synthetic token hashes; exercises real session repository, expiry, CSRF, owner separation, task persistence, optimistic conflict and logout revocation. Test TLS exception scoped to loopback only. No test auth route, no production writes. Updated release checklist. Current CI pending; actual GitHub app registration, cloud settings/backup, real iOS installation and import approval remain.

## Full local D1 acceptance
- CI 46505258254 / 46505258304 passed on 4001ad6: 65 frontend, 35 server tests, 5 SQLite checks, real HTTPS local session integration, PWA build and zero audit vulnerabilities. This verifies local D1, not production or actual GitHub login.
- Expanded local HTTPS integration to two independent sessions of one synthetic owner plus a second owner: task/tag/project/context workflow, diary create/read/update/conflict/trash/restore, sleep overlap, exact finance minor units, metrics, review and per-device logout. No cloud writes. New CI pending.

- Added browser-oriented first-launch runbook with exact OAuth URLs, runtime secret handling, build configuration, non-production build checks, explicit migration/provisioning approval and rollback. Verified official GitHub/Cloudflare documentation; actual dashboard state not accessible from current tools. Existing production files not modified in this commit. No deployment approval inferred from continuation messages.

## Release configuration and reproducible build
- CI 46506219508 and 46506219854 passed on e3ae8d0: 65 frontend, 35 server, 5 SQLite checks; real local D1 full-module integration with two sessions and separate owner passed, plus PWA and audits. Production OAuth/D1/Safari remain untested.
- Added separate release config preserving current Worker and database binding, disabling observability and adding tested assets. Added offline config validation and single build:app command reused by CI; no remote commands or migration/deployment trigger. Updated stale README statements and first-launch runbook. No change to default production config or legacy index. New CI pending.

## Approved first schema installation preparation
- CI 46507057802/46507057920 green for fb6fbc1: 65 frontend, 35 backend, 5 SQLite checks and real local D1 integration, release config and PWA.
- User approved production schema initialization only. Dashboard evidence: only _cf_KV, restore bookmark obtained, OAuth runtime settings saved, preview builds disabled. No cloud writes performed by agent.
- Added first-install script with exact reviewed migration blob hashes, target and explicit remote mode checks, empty schema preflight and migration history/empty user verification. Added fresh local rehearsal to backend CI and temporary manually dispatched environment-gated job to existing frontend CI (avoids modifying main). Needs environment setup and green CI, explicit owner approval, short-lived D1 token; remove job and revoke token after success. No deploy or user creation. New CI pending.

## First production schema and release preparation
- Initial D1 installation succeeded (Frontend CI #59); all 16 application tables confirmed in dashboard. Owner identity provisioned and verified. Temporary D1 token/secret removed by user; one-time job removed from branch.
- Production builds disabled by user. Release config preserves runtime variables and requires OAuth secret; first upload must be inspected before activation. Old Pages unchanged. CI pending; no release or real OAuth verification yet.

## First release / OAuth fix
- PR #5 merged; Worker version 89e5887b activated. Real OAuth callback failed after state validation. Fixed potential detached fetch in Workers and added safe failure-stage diagnostics; fail-closed token revocation and session checks remain. Real login still unverified; CI pending.

## OAuth redirect compatibility
- PR #6 merged and Worker version af07ba1c activated; user observed token_exchange failure. Cloudflare documents redirect:error as opt-in before compatibility date 2026-12-22; current release uses 2026-11-30 without that flag. Changed provider requests to manual redirects with existing explicit status rejection, retaining no credential forwarding and fail-closed revocation. Added regression tests for redirects at all three stages. CI and real login pending; no production or secret changes. Reference: https://developers.cloudflare.com/changelog/post/2026-11-28-fetch-redirect-error/
- Acceptance (01.12.2026): PR #7 passed frontend/backend CI and was merged; user activated Worker e36178ef and confirmed successful GitHub login in production. This supports redirect compatibility as the cause of the remaining failure. No schema or credential changes. Production persistence, logout/re-login, and real iPhone Safari/PWA remain unverified. Next: read-only production checks, local synthetic-data regression if needed, then explicitly agreed normal-use verification without synthetic production D1 writes.

## 01.12.2026 — аудит главного штаба и актуализация документации
- Проверены main 29f303e, структура модулей, PR и журналы CI PR #7 (65 frontend, 41 API, 5 SQLite; локальная HTTPS/D1 интеграция, сборки и аудит успешны). PR #1 остаётся открытым, не объединять без отдельного review. Состояние production основано на предыдущей приёмке входа и подтверждении пользователя о сохранении сессии; облачные настройки независимо не проверены.
- Актуализированы правила, мастер-план, README и инструкции приёмки; код и конфигурация не изменены. Зафиксированы нулевой дополнительный бюджет, независимость интеграции ИИ и последовательность приёмки. Следующий шаг: 01 | Инфраструктура, read-only проверка production, затем авторизация и iOS; синтетические записи только локально.


## 2026-12-20T01:16:26.225Z — 01 | Дизайнер — дизайн-система v1
- Коммит a0ae68b30bcad5463eeb3b7df58c36eef0d45dd6: семантические токены, Button CSS, общий Primitives.module.css, каталог и правила frontend-архитектуры. Существующие страницы не мигрированы, бизнес-логика и production не изменены. Это основа, не завершённый аудит WCAG. CI и визуальная проверка ожидаются; draft PR для review.

## 2026-12-20T01:18:48.276Z — 01 | Дизайнер — React primitives
- d1d05974551f667f9cec17dbc18eaae19caf222b: Panel, Stack, Actions, Field, TextInput, Select, TextArea, Checkbox, Notice, LoadingState, DataTable; документация API.
- PR #10: предыдущий frontend CI успешен, backend CI упал только на Audit (run 50563969559); исправление зависимостей — разработчик. Новый CI и визуальная проверка не подтверждены. Слияние не разрешено.

## 2026-12-20T01:21:07.726Z — 01 | Дизайнер — передача разработчику
- PR #10, проверенный SHA c1932f3f0da287dcc454e91faf57da38155f96bc: Frontend CI success (50564187644), Backend CI failure (50564187634).
- Следующий исполнитель: 02 | Разработчик. Проверить причину backend CI, устранить блокер согласованным минимальным изменением, провести техническую приёмку и запросить разрешение на merge. Новые страницы строить по docs/frontend-architecture.md после интеграции. Визуальная проверка и WCAG остаются у дизайнера. Production не изменён.

## 22.12.2026 — 09 | Интеграция ChatGPT: результаты Sandbox и проект подключения
- Независимый приватный Sites-hosted MCP Plugin PersonalHub Sandbox, только вымышленные записи. Локальные проверки чтения, записи, повтора маркера и отказа без identity; подключение плагина на действующем Plus. В обычном ChatGPT фактический MCP-вызов `add_test_record` сохранил TEST-CHAT-20261222-A01 в 09:51:34 МСК; `list_test_records` вернул count=1. Dot прочитал, сохранил TEST-DOT-20261222-A01 в 09:52:52 МСК и повторно прочитал список (скриншот владельца). Последующее чтение из ChatGPT вернуло оба точных маркера, count=2. Это подтверждает интерактивное чтение/запись и общую песочницу в обоих клиентах, не доступ к production. Дополнительных расходов в эксперименте не было; платный OpenAI API и production API/D1 не использовались. Повторный эксперимент не проводился.
- Итоговый отчёт принят, Sites-hosted MCP Plugin утверждён штабом как основное направление. На базе main `33b0935fb3d8b61822a9c1cb25ef4dab27c2da07` (0.1.2) изучены AGENTS.md, действующая архитектура, сессионная авторизация, код календаря и миграция 0011. Подготовлен [проект архитектуры](ai-integration-architecture.md): отдельный отзывной scoped REST grant, server-only secret, owner opt-in, раздельные права, CAS/idempotency/duplicate control, независимые подтверждения опасных команд, атомарный аудит, phased rollout с календаря. Мастер-план и ссылка в архитектуре актуализированы. Статус — предлагается на согласование, не реализовано.
- Ограничения: внешний HTTP-переход Sites → PersonalHub, guarantees identity/secret, безопасность реального API, обработка персональных данных и фоновые writes Dot не подтверждены. Официальная справка Sites на 22.12.2026 указывает бесплатный хостинг до 31.01.2027; после этой даты бесплатность не гарантирована, запуск/продление только при подтверждённом бюджете 0 ₽. Документационные изменения: без новой версии продукта, без изменений кода/конфигурации/миграций, без выкладки или обращения к production; runtime-тесты не запускались.
- Следующий исполнитель — главный штаб: review документационного PR. После утверждения — отдельное поручение разработчику на foundation и инженеру интеграции на новый транспортный тест с синтетикой; production и реальные данные остаются закрыты до отдельной приёмки.


## 22.12.2026 — 09 | Issue #23, транспорт Sites
- База 0e2896f8ce388b0981b1a277c9c7ad2078ad3c1d, версия 0.1.2 без продуктовых изменений. [Отчёт, SHA и время публикаций МСК](issue-23/README.md). Опубликованы два приватных синтетических Site. Локально пройдены 14 сценариев и 3 проверки до запроса. Сервисный POST вернул 401, авторизованный MCP-вызов и исходящий TLS пока не подтверждены. Production, D1 и прежняя песочница не затронуты. Бюджет 0 ₽.
- Статус частичный. После подключения PH23 probe владельцем инженер интеграции сверяет вызов и логи, обновляет PR. Не включать доступ к реальным данным.

## 22.12.2026, 10:24:16 МСК — 09 | Issue #23, контрольный вызов
- [PR #24](https://github.com/iveivs/personal-hub-with-ai/pull/24), проверенные исходники 4c2147e1d696fd146a3f35cbecaef473520ebcd5. ChatGPT → MCP → приватная HTTPS-фикстура, 14/14 ожидаемых результатов, isError=false. Журналы обоих Sites сверены. [Доказательства и ограничения](issue-23/README.md). Наличие ID подтверждено, надёжная привязка владельца остаётся открытой. Версия 0.1.2 без изменений, 0 ₽, без production и D1. Следующий исполнитель — главный штаб для оценки ограничений.

## 23.12.2026, 03:20 МСК — 09 | Синхронизация PR #24
- Объединены 6c54ab4edc1b06e26792d3438d11d741db8ca17f и main 26c8402ea3ff7864f85038c95f20bf470d51324c. Сохранены записи #23, #25 и #28. Только документация и исходные проверки стенда, без изменений приложения 0.1.2, повторения эксперимента и выкладки. Итоговый CI проверяется в PR.
