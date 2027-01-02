# 02_FIELD_EXECUTION_PWA — `Node 2`: Field Execution PWA (Слой L1)

> **Статус:** каноническая спецификация `Node 2` платформы `DOS:CGM` (`v1.0`). Инварианты `[INV-01]`..`[INV-09]`, 9 ролей, реестр таблиц и контракты `[CTR-01]`..`[CTR-08]` определены в `00_MASTER_CONTEXT.md` и здесь только адресуются по ID (Single-Home Rule).
> **Что внутри:** кроссплатформенная архитектура `BYOD Mobile Web PWA` (`Android Chrome` и `iOS Safari`, режимы `field_session_mode`, 1-тап шторка `•••• €` в `Мои начисления`), `Offline Mutation Envelope v1` и `rpc_v1_sync_field_mutations`, жизненный цикл задач, `Node X-Ray` и pull-листы, проёмы, чужие дефекты, двухступенчатый накопитель помех `project_friction_events -> claim_candidates` (`VO / EOT`) и `Real-Time Evidence SLA`, `2-Tap Voice VO`, изменения ТЗ, двухконтурные чек-листы по 6 этапам с предзаливочным водоразделом `First Fix` (`PRE_COVER_CONTINUITY_IR` / `PRE_COVER_CONDUIT_ROPE_AND_CAPS` с протяжным шнуром), QA-вердикты по точкам невозврата, маскирование норм (включая `SHADOW_RUN`), согласованные замеры норм, переделки, нативный камерный конвейер `2048–2560 px` (`0.5x`) с 4 мобильными защитами, `crew_splits`, двусторонняя передача участков `task_handover_pacts`, табель, контракт `Field Rugged`, полный `PostgreSQL DDL` с `RLS`.
> **Источники правил:** `Node X-Ray` и генератор SVG — `01_ENGINEERING_AND_QUOTING.md`; формулы выплат, холды, `rework_advisor_scores`, правило остатка — `03_MOTIVATION_AND_7POCKETS_LEDGER.md`; роли, допуски, `ON_SHIFT`, приборы — `05_HR_AND_ASSETS.md`; токены и плотности — `DESIGN.md`; словарь `code_key` — `00_GLOSSARY_CODE_KEYS.md`.

---

## 1. Назначение, границы и контракты узла

`Node 2` превращает утверждённую смету в исполнение на объекте: задачи по 6 этапам, самопроверка исполнителя, приёмка, переделки, фото- и видеодоказательства, учёт часов. Узел **не содержит ни одного денежного поля** (`[INV-04]`): все суммы живут в `Node 3` и `Node 4`; полевая сторона оперирует количествами, минутами (`norm_minutes_tenths`), статусами и долями (`*_bps`).

### 1.1. Место узла в топологии

```
 Node 1 --[CTR-01 task_projection_snapshot]--> +---------------------------+
 Node 5 --[CTR-07 workforce_snapshot]--------> |        Node 2             |--[CTR-04 work_acceptance_snapshot]--> Node 3
 Rules Engine --[CTR-08 rules_snapshot]------> |  Field Execution PWA      |
                                               |  (BYOD Mobile Web PWA +   |--[CTR-05 field_change_snapshot]-----> Node 1
                                               |   Supabase RPC + RLS)     |
                                               +---------------------------+
```

| Контракт | Роль `Node 2` | Что обменивается | Таблица-носитель |
| :--- | :--- | :--- | :--- |
| `[CTR-01]` | Потребитель | `tasks[]`, `builder_work_items[]`, `conduit_pull_refs[]` -> `field_tasks`, `builder_work_items`, `conduit_pull_items`, `field_norm_values` | `node2_snapshots` (`direction = CONSUMED`) |
| `[CTR-04]` | Производитель | Принятый объём, `crew_splits`, переделки, вердикты QA, `escrow_gate_status`, `milestone_passed_at`, отработанные минуты | `node2_snapshots` (`direction = PRODUCED`) |
| `[CTR-05]` | Производитель | `extra_work`, `spec_changes`, `uncommunicated_changes`, `builder_hole_ready`, `client_recovery`, as-built | `node2_snapshots` (`direction = PRODUCED`) |
| `[CTR-07]` | Потребитель | Роли, грейды, допуски этапов, приборы и даты калибровки, `access_revoked_before` | `node2_snapshots` (`direction = CONSUMED`) |
| `[CTR-08]` | Потребитель | `rules_version_id`, `norms_masking_default`, расширение `field_thresholds` | `field_runtime_settings` + `node2_snapshots` |

Правило границ (`00_MASTER_CONTEXT.md`, §4.1): `Node 2` не читает таблицы `Node 1`, `Node 3`, `Node 4`, `Node 5`. Внешние ключи допускаются только на `organizations(id)`, `employees(id)`, `projects(id)`. Идентификаторы `Node 1` (`room_id`, `floor_id`, `opening_id`, `conduit_id`) хранятся как `uuid` без внешнего ключа; их достоверность гарантирует неизменяемый слепок `[CTR-01]`.

### 1.2. Принципы узла

| # | Принцип | Следствие |
| :--- | :--- | :--- |
| 1 | `Cross-Platform BYOD Web PWA`, `Offline-First` | Работает в `Android Chrome` и `iOS Safari` на личных смартфонах сотрудников без обязательного парка киоск-устройств; любое действие сначала фиксируется в `IndexedDB` |
| 2 | Идемпотентность | Каждая мутация имеет `client_mutation_id` (`UUIDv7`); повторная отправка не создаёт дублей |
| 3 | Zero-cents на рабочих вкладках + 1-тап шторка `•••• €` | Все рабочие вкладки (`WORKER_VIEW` / `ENGINEERING_VIEW`) не содержат `*_cents` и `€`; личная вкладка `Мои начисления` (`My Pay`) доступна только в `BYOD_PERSONAL_PWA` (читает проекцию `Node 3` `Rs`) за шторкой `•••• €` и полностью исключена из `BORROWED_DEVICE_SESSION` и `BENCH_DRAWING_VIEWER` |
| 4 | Нет автоматических решений о качестве | Таймеров авто-приёмки нет; `verification_sla` только подсвечивает просрочку |
| 5 | `Human-in-the-Loop` `[INV-06]` | Любое ИИ-предложение (транскрипт голоса, перевод заметки) — `PENDING_APPROVAL` до подтверждения человеком |
| 6 | GPS только `ON_SHIFT` `[INV-06]`, `[INV-09]` | Координаты снимаются исключительно в момент съёмки кадра в статусе смены `ON_SHIFT`; фоновой геолокации нет |
| 7 | Запись только через `RPC` | Данные исполнителей попадают в таблицы лишь через `SECURITY DEFINER` функции; прямые `INSERT/UPDATE/DELETE` для ролей `Apr`, `EM`, `E`, `AE` закрыты |

### 1.3. Перечни значений (`code_key` узла)

| Домен | Значения |
| :--- | :--- |
| `stage` | Общий ENUM `installation_stage` (`00_MASTER_CONTEXT` §4.3): `STAGE_1_BOXES`, `STAGE_2_CONTAINMENT`, `STAGE_3_CABLING`, `STAGE_4_DB_ENCLOSURES`, `STAGE_5_SECOND_FIX`, `STAGE_6_TESTING_EAC` |
| `cancellation_status` | `ACTIVE`, `CANCELLED_PRE_START`, `ABANDONED_IN_PLACE` |
| `field_tasks.status` | `PLANNED`, `ASSIGNED`, `IN_PROGRESS`, `BLOCKED_BY_TRADE`, `SUBMITTED`, `NEED_INSPECTION`, `REWORK`, `ACCEPTED`, `MILESTONE_CLEARED` |
| `field_tasks.task_origin_kind` | Общий ENUM `task_origin_kind`: `BASE_CONTRACT`, `EXTRA_WORK`, `CLIENT_RECOVERY`, `REWORK`, `WARRANTY_DLP`; у каждой задачи всегда есть физический `stage installation_stage NOT NULL`; холд эскроу `0 bps` для `EXTRA_WORK`, `CLIENT_RECOVERY` и `WARRANTY_DLP` |
| `field_tasks.norm_maturity_status` | Общий ENUM `norm_maturity_status`: `SHADOW_RUN` (строго `HIGH_TRUST_BENCHMARK`, плановая норма скрыта в `WORKER_VIEW`), `LIVE_VALIDATED` |
| `field_session_mode` | `BYOD_PERSONAL_PWA` (основной личный смартфон), `BORROWED_DEVICE_SESSION` (временный чужой телефон без `My Pay`), `BENCH_DRAWING_VIEWER` (read-only планшет чертежей на верстаке) |
| `pre_cover_verification_mode` | `NONE`, `PRE_COVER_CONTINUITY_IR` (приборный протокол $\Omega$ и $\text{M}\Omega$), `PRE_COVER_CONDUIT_ROPE_AND_CAPS` (проходимость + оставленный протяжной шнур `draw_rope_left_in_place` + заглушки `end_caps_sealed`) |
| `handover_mode` | `TRUST_FAST_TRACK` («Принять сразу на доверии»), `INCOMING_INSPECTION_WINDOW` («Сначала проверить (20 мин)») |
| `capture_freshness_status` | `CAPTURE_FRESH_VERIFIED` (мгновенный кадр камеры или подвальный снимок нативной камеры в пределах `fresh_gallery_window_minutes` смены `ON_SHIFT`), `LATE_GALLERY_UPLOAD` (блокируется на точках невозврата) |
| `qa verdict` | `APPROVED`, `NEED_INSPECTION`, `REWORK` |
| `mutation status` (ответ `RPC`) | `APPLIED`, `CONFLICT_QUEUED`, `REJECTED`, `ALREADY_APPLIED` |
| `batch_status` (ответ `RPC`) | `PROCESSED`, `UPGRADE_REQUIRED` |
| `pull_status` | `PLANNED`, `PULLED`, `VERIFIED` |
| `conductor_disposition` | Общий ENUM: `ACTIVE_CONDUCTOR`, `PURGED_UNPULLED`, `RETAINED_DEAD_ISOLATED` (правило — `01` разд. 2.4) |
| `geofence_status` | `VERIFIED`, `NO_EXIF`, `OUT_OF_GEOFENCE` |
| `queue` переделки | `SELF_REWORK`, `REWORK_ASSIGNEE` |
| `z_datum` | `TOP_OF_BOX_FFL` (`z_top_m`, прямоугольные коробки), `CENTER_AXIS_FFL` (`z_center_m`, штамп `CL`, круглые отверстия) |
| Роли | `Apr`, `EM`, `E`, `AE`, `EE`, `ESTIMATOR`, `SUPERVISOR`, `DIRECTOR`, `ACCOUNTANT` |

---

## 2. Клиентская архитектура: Cross-Platform BYOD Mobile Web PWA (`Android Chrome` & `iOS Safari`)

### 2.1. Платформа, три режима сессии (`field_session_mode`) и шторка приватности `•••• €`

Полевой клиент поставляется как стандартное кроссплатформенное веб-приложение **`BYOD Mobile Web PWA`** (`Cloudflare Pages` + `Service Worker` + `IndexedDB`), работающее в `Android Chrome` и `iOS Safari` на личных смартфонах сотрудников без обязательного парка корпоративных киоск-телефонов и без нативной `APK`-оболочки.

| Режим `field_session_mode` | Устройство и вход | Доступные вкладки и границы приватности |
| :--- | :--- | :--- |
| `BYOD_PERSONAL_PWA` (основной стандарт) | Личный смартфон `Android` или `iOS`; разовый вход `Google Workspace SSO` / magic link + опциональная привязка биометрии телефона (`WebAuthn / Passkey`: Face ID / отпечаток). **Ноль повторяющихся PIN-запросов во время полевой работы** | Все рабочие вкладки (`Задачи`, `Чертёж / Рентген узла`, `Протяжка`, `Чек-лист`, `Смена`, `Передача работы` — **ноль** полей `*_cents` и сумм в `€`) + отдельная вкладка профиля **`Мои начисления` (`My Pay`)**, закрытая по умолчанию 1-тап шторкой **`•••• €`** |
| `BENCH_DRAWING_VIEWER` (опциональный планшет верстака) | Общий планшет на объекте под учётной записью просмотра участка | Только чтение: план этажа, Z-высоты и интерактивный `Node X-Ray`; ноль зарплатных, кадровых и личных данных |
| `BORROWED_DEVICE_SESSION` (резервный вход с чужого телефона) | Эфемерная браузерная сессия (`sessionStorage`), когда личный смартфон разряжен | Рабочие вкладки смены и чек-листов; **вкладка и серверные эндпоинты `Мои начисления` (`My Pay`) полностью исключены из области токена сессии** |

**Строгое разделение + удобная 1-тап шторка приватности (`Мои начисления` / `My Pay`):**
1. Ни одна операционная вкладка не содержит личных начислений (`*_cents` / `€`), поэтому передача разблокированного смартфона напарнику для сверки схемы `Wago 221`, маршрута трубы или `pull-list` никогда не раскрывает доход.
2. Во вкладке профиля `Мои начисления` (`My Pay`, данные читаются напрямую из персональной проекции `Node 3` с вежливыми формулировками `00_MASTER_CONTEXT.md` §1.3) суммы по умолчанию скрыты за шторкой **`•••• €`** и открываются **одним касанием по иконке глаза** (при желании сотрудник включает в настройках биометрию телефона через `WebAuthn`, без обязательного второго PIN-кода).
3. Возврат на любую рабочую вкладку, сворачивание браузера (`visibilitychange -> hidden`, `pagehide`) или блокировка экрана автоматически закрывает шторку `•••• €` (`DESIGN.md` §7.6).

```
+--------------------------------------------------------------------------------+
|  UI: Field Rugged (DESIGN.md) — Задачи / Чертёж & Node X-Ray / Протяжка /       |
|  Чек-лист / Смена / Передача работы (zero €)  ||  Профиль: My Pay (•••• € 1-tap)|
+-----------------------------------+--------------------------------------------+
                                    | view-models (zero-cents operational DTO)
+-----------------------------------v--------------------------------------------+
|  Domain Core (TypeScript, Zod, BigInt): task FSM guards, checklist rules,      |
|  envelope builder, 2048-2560px canvas resizer, handover & friction validators  |
+-------------+-----------------------+-----------------------+------------------+
              |                       |                       |
+-------------v--------+  +-----------v-----------+  +--------v-----------------+
| IndexedDB (state)    |  | Native Camera Intent  |  | Sync Engine              |
| stores, outbox,      |  | capture="environment" |  | outbox -> RPC, pull,     |
| pending_photo_context|  | 0.5x/HDR -> 2048-2560 |  | TUS -> R2 -> evict blob  |
+----------------------+  +-----------------------+  +--------+-----------------+
                                                              |
                  rpc_v1_sync_field_mutations / rpc_v1_pull_field_state (Supabase)
                  TUS endpoint -> Cloudflare R2 (immediate local IDB blob eviction)
```

### 2.2. Хранилища `IndexedDB` (`DB name: dos_cgm_field_v1`)

Клиент запрашивает `navigator.storage.persist()` при первом входе `BYOD_PERSONAL_PWA`. Сжатые фотокадры (`2048–2560 px`, `~350–750 KB`) хранятся в `media_queue` только на время отправки и **немедленно вычищаются (`blob = null`) сразу после серверного подтверждения загрузки в `Cloudflare R2` (`r2_uploaded_at`)**, чтобы личные `iPhone` (`iOS Safari`) и `Android`-смартфоны никогда не упирались в квоту браузерного хранилища.

| Store | `keyPath` | Индексы | Содержимое | Очистка |
| :--- | :--- | :--- | :--- | :--- |
| `meta` | `key` | — | `device_id`, `field_session_mode`, `employee_id`, `organization_id`, `pull_cursor`, `server_clock_offset_ms`, `min_client_version`, `helper_subtitle`, `mask_norms_in_field_app`, `last_sync_at` | Никогда в `BYOD_PERSONAL_PWA` (при закрытии вкладки в `BORROWED_DEVICE_SESSION` и при `PURGED_REVOKED`) |
| `pending_photo_context` | `context_id` | `created_at` | Синхронный снимок контекста **до** вызова `<input capture="environment">`: активный маршрут, `project_id`, `floor_id`, `room_id`, `node_id`, `checklist_item_id`, черновик ответов чек-листа, штамп времени и `ON_SHIFT` GPS-координаты | Сразу после привязки возвращённого кадра или отмены съёмки |
| `tasks` | `task_id` | `project_id`, `status`, `room_id`, `planned_start_date`, `sync_state` | Строки `WORKER_VIEW` задач | После `ACCEPTED` + 14 дней |
| `rooms` | `room_id` | `project_id` | `room_label`, `floor_label`, высоты, `as-built` | Вместе с проектом |
| `checklist_templates` | `template_key+version` | `kind`, `stage` | Активные шаблоны и пункты | Заменяются новой версией |
| `checklist_runs` | `run_id` | `task_id`, `status` | Запуски `dod_checklist` / `milestone_checklist` (включая `pre_cover_verification_mode`) | После `locked_at` + 14 дней |
| `checklist_items` | `item_id` | `run_id`, `state` | Пункты с копией текста и триггерами доказательств | Вместе с запуском |
| `outbox` | `client_mutation_id` | `seq`, `status`, `kind`, `entity_id` | Очередь мутаций `Envelope v1` | После `ACKED_LOCAL` |
| `mutation_results` | `client_mutation_id` | `status` | Последний ответ сервера по мутации | 30 дней |
| `media_queue` | `client_media_id` | `state`, `task_id`, `priority` | Метаданные снимков/видео, временный сжатый блоб (`2048–2560 px`), `sha256_checksum`, `capture_freshness_status`, прогресс `TUS` | **Бинарный блоб удаляется мгновенно после `r2_uploaded_at`**; метаданные — через 14 дней |
| `xray_cache` | `xray_doc_key` | `plan_node_id`, `task_id` | `SVG`-документы `Node X-Ray` (генератор — `01`) | Вместе с задачей |
| `pull_lists` | `conduit_pull_item_id` | `conduit_id`, `pull_status`, `task_id` | Строки pull-листов по трубам | Вместе с проектом |
| `handover_pacts` | `pact_id` | `task_id`, `state` | Двусторонние пакты передачи участка (`TRUST_FAST_TRACK` / `INCOMING_INSPECTION_WINDOW`) и офлайн QR-токены | После закрытия задачи + 14 дней |
| `friction_events` | `friction_id` | `project_id`, `evidence_sla_met` | Полевые помехи и микро-простои (`SILENT_LEDGER_TAG` -> `CLAIM_CANDIDATE`) | После синхронизации + 30 дней |
| `defects` | `defect_id` | `project_id`, `state` | `pre_existing_defects` и снимки-эталоны (ссылки) | После `CLOSED` + 30 дней |
| `vo_requests` | `vo_id` | `state` | `voice_variation_orders` | После `CLOSED` + 30 дней |
| `spec_alerts` | `alert_id` | `task_id`, `acknowledged_at` | `spec_change_alerts` | После подтверждения + 14 дней |
| `blocked_events` | `blocked_event_id` | `task_id` | `BLOCKED_BY_TRADE` и список резервных задач | После `unblocked_at` + 14 дней |
| `time_entries` | `entry_id` | `work_date`, `employee_id` | Черновики и подтверждённые часы | После `CONFIRMED` + 30 дней |
| `benchmark_sessions` | `session_id` | `state`, `task_id` | Согласованные замеры норм | После `VALIDATED` + 30 дней |
| `rework_orders` | `rework_id` | `task_id`, `queue` | Переделки исполнителя | После `CLOSED` + 14 дней |

### 2.3. Модель состояния записи (`sync_state`)

Каждая строка `tasks`, `checklist_runs`, `checklist_items`, `defects`, `vo_requests`, `time_entries`, `benchmark_sessions` хранит клиентские поля `row_version` (последняя версия сервера) и `sync_state`.

| `sync_state` | Смысл | Правила UI |
| :--- | :--- | :--- |
| `CLEAN` | Совпадает с сервером на момент `pull_cursor` | Обычная карточка |
| `DIRTY_LOCAL` | Есть неотправленные или неподтверждённые мутации | Иконка «ждёт отправки», изменения доступны |
| `CONFLICT` | Сервер вернул `CONFLICT_QUEUED`; на сервере `has_sync_conflict = TRUE` | Красная плашка; правки в сущности заблокированы до решения `SUPERVISOR` |
| `STALE` | Строка старше `max_offline_hours` без синхронизации | Жёлтая плашка; чтение разрешено, `TASK_START` / `TASK_SUBMIT` запрашивают синхронизацию |

Клиентская запись применяется оптимистично (`DIRTY_LOCAL`); итоговая истина — ответ сервера. Локальные производные поля (`status`, счётчики пунктов) пересчитываются доменным ядром детерминированно.

### 2.4. Автономия, сессия и `kill-switch`

| Ситуация | Поведение клиента |
| :--- | :--- |
| Нет сети (подвал, бетон) | Полная работа: задачи, чек-листы, камера, `Node X-Ray`, pull-листы, таймер замера, табель. Все мутации — в `outbox` |
| Связь появилась | `Sync Engine` отправляет `outbox` пакетами `<= 20`, затем `pull`, затем запускает `TUS`-очередь |
| Истёк `JWT`, есть сеть | Тихое обновление по `refresh token`; при отказе — экран входа; `outbox` сохраняется |
| Оффлайн дольше `max_offline_hours` | Жёлтая плашка `STALE`; запуск и сдача задач требуют предварительной синхронизации |
| `RPC` вернул `SESSION_REVOKED` (`access_revoked_before > iat`, `[INV-02]`) | Клиент немедленно выполняет `PURGED_REVOKED`: стирает все `IndexedDB` stores и кэши `Service Worker`; доступ — только к экрану входа |
| `RPC` вернул `UPGRADE_REQUIRED` | Блокирующий экран обновления `Service Worker` / `Web PWA`; данные и `outbox` сохраняются (см. §3.7) |

Чтение сервером состояния сессии выполняется на каждом вызове `RPC` через `auth_guard.session_is_live()`; офлайн-клиент не может обойти отзыв доступа на следующей же синхронизации.

### 2.5. Расписание синхронизации

| Триггер | Действие |
| :--- | :--- |
| Появление сети | Немедленный цикл `push -> pull -> media` |
| Сдача задачи (`TASK_SUBMIT`) | Приоритетный `push` и приоритет в `TUS`-очереди для медиа этой задачи |
| Каждые 60 секунд при активном приложении и сети | Фоновый цикл |
| Возврат приложения на передний план | `pull` дельты по `pull_cursor` |
| Ручная кнопка «Синхронизировать» | Полный цикл |

---

## 3. Протокол синхронизации: `Offline Mutation Envelope v1`

### 3.1. Константы протокола `v1`

| Константа | Значение | Основание |
| :--- | :--- | :--- |
| `envelope_version` | `1` | Версия схемы конверта |
| `batch_max` | `20` мутаций на вызов `RPC` | Ограничение транзакционной нагрузки на `Supabase` |
| `client_mutation_id` | `UUIDv7`, генерируется на устройстве при создании мутации | Идемпотентность и порядок |
| `seq` | `bigint`, строго возрастает в пределах `device_id` | Детерминированный порядок применения |
| `row_version` | `bigint` строки сервера; клиент присылает `base_row_version` | Оптимистичная конкурентность |
| `max_concurrent_tus` | `1` | Одна загрузка `TUS` одновременно (экономия канала и батареи) |

Пороговые операционные значения (`verification_sla_minutes`, `geofence_radius_default_m`, допуски проёмов, `min_client_version`, `max_offline_hours`, `clock_skew_tolerance_ms`, `xray_prefetch_days`, `benchmark_agreement_ttl_hours`) читаются из `Rules Engine` (`rules_snapshot.field_thresholds`, `[CTR-08]`) и материализуются в `field_runtime_settings` (§21.2).

### 3.2. Схема конверта (`JSON Schema`, `draft 2020-12`)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "dos-cgm/field/offline-mutation-envelope-v1",
  "type": "object",
  "required": ["envelope_version", "envelope_id", "organization_id", "device_id", "employee_id",
               "client_app_version", "device_clock", "batch"],
  "additionalProperties": false,
  "properties": {
    "envelope_version": { "const": 1 },
    "envelope_id": { "type": "string", "format": "uuid", "description": "UUIDv7 пакета; один вызов RPC = один envelope" },
    "organization_id": { "type": "string", "format": "uuid" },
    "device_id": { "type": "string", "format": "uuid", "description": "UUIDv7 браузерного профиля BYOD PWA в IndexedDB meta" },
    "field_session_mode": { "type": "string", "enum": ["BYOD_PERSONAL_PWA", "BORROWED_DEVICE_SESSION", "BENCH_DRAWING_VIEWER"] },
    "employee_id": { "type": "string", "format": "uuid", "description": "Должен совпадать с auth.uid()" },
    "client_app_version": { "type": "string", "pattern": "^[0-9]+\\.[0-9]+\\.[0-9]+$" },
    "device_clock": {
      "type": "object",
      "required": ["sent_at_device", "monotonic_ms", "tz_offset_min", "server_clock_offset_ms"],
      "additionalProperties": false,
      "properties": {
        "sent_at_device": { "type": "string", "format": "date-time", "description": "UTC, миллисекунды" },
        "monotonic_ms": { "type": "integer", "minimum": 0, "description": "performance.now() с момента запуска приложения" },
        "tz_offset_min": { "type": "integer", "description": "Europe/Nicosia: 120 или 180" },
        "server_clock_offset_ms": { "type": "integer", "description": "server_time - device_time по последнему ответу сервера" }
      }
    },
    "batch": {
      "type": "array", "minItems": 1, "maxItems": 20,
      "items": { "$ref": "#/$defs/mutation" }
    }
  },
  "$defs": {
    "mutation": {
      "type": "object",
      "required": ["client_mutation_id", "seq", "kind", "entity_type", "entity_id", "created_at_device", "payload"],
      "additionalProperties": false,
      "properties": {
        "client_mutation_id": { "type": "string", "format": "uuid", "description": "UUIDv7" },
        "seq": { "type": "integer", "minimum": 1 },
        "kind": { "enum": ["TASK_START", "TASK_SET_PROGRESS", "TASK_SUBMIT", "TASK_BLOCK", "TASK_UNBLOCK",
                           "CHECKLIST_ITEM_SET", "MILESTONE_ITEM_SET", "MILESTONE_SIGN",
                           "MEDIA_REGISTER", "PULL_STATUS_SET", "BUILDER_HOLE_VERIFY",
                           "DEFECT_REPORT", "VO_REQUEST", "SPEC_ALERT_ACK",
                           "CREW_SPLIT_SET", "HANDOVER_INITIATE", "HANDOVER_ACCEPT_TRUST", "HANDOVER_OPEN_INSPECTION",
                           "FRICTION_EVENT_LOG", "TIME_ENTRY_SET",
                           "BENCHMARK_CONFIRM", "BENCHMARK_START", "BENCHMARK_PAUSE", "BENCHMARK_RESUME", "BENCHMARK_STOP",
                           "QA_VERDICT", "REWORK_ASSIGN", "REWORK_START", "REWORK_SUBMIT"] },
        "entity_type": { "enum": ["field_task", "task_checklist_run", "task_checklist_item", "task_media_asset",
                                  "conduit_pull_item", "builder_work_item", "pre_existing_defect",
                                  "voice_variation_order", "spec_change_alert", "task_crew_split_set",
                                  "task_handover_pact", "project_friction_event",
                                  "daily_time_entry", "norm_benchmark_session", "qa_verdict", "rework_order",
                                  "blocked_event"] },
        "entity_id": { "type": "string", "format": "uuid", "description": "UUIDv7; для новых сущностей генерируется на устройстве" },
        "base_row_version": { "type": ["integer", "null"], "minimum": 1, "description": "null для создания; иначе row_version, на которой основано действие" },
        "created_at_device": { "type": "string", "format": "date-time" },
        "shift_id": { "type": ["string", "null"], "format": "uuid", "description": "Смена ON_SHIFT на момент действия (для GPS-метаданных медиа)" },
        "depends_on": { "type": "array", "maxItems": 19, "items": { "type": "string", "format": "uuid" } },
        "media_refs": { "type": "array", "items": { "type": "string", "format": "uuid" }, "description": "client_media_id снимков, обязательных для мутации" },
        "payload": { "type": "object" }
      }
    }
  }
}
```

Серверные правила валидации конверта (до обработки мутаций): `employee_id = auth.uid()`, `organization_id` из `JWT`, `batch.length <= 20`, `seq` строго возрастает внутри пакета, `client_mutation_id` уникальны внутри пакета, `depends_on` ссылается на мутации с меньшим `seq`. Нарушение структуры — исключение уровня вызова (`SQLSTATE 22023`), мутации не обрабатываются и остаются в `outbox`.

### 3.3. Каталог мутаций

| `kind` | Исполнитель (роли) | Целевая сущность | Политика конфликта | Ключевые серверные проверки |
| :--- | :--- | :--- | :--- | :--- |
| `TASK_START` | `Apr`, `EM`, `E`, `AE` | `field_task` | `STATE_GUARD` (`status IN ASSIGNED`) | Проект не в `STAND_DOWN_ACTIVE` (`HARD_BLOCK`; активные `ON_SHIFT` задачи не прерываются), при `norm_maturity_status = 'SHADOW_RUN'` исполнитель обязан иметь `trust_level = 'HIGH_TRUST_BENCHMARK'` (`SHADOW_RUN_TRUST_REQUIRED`), назначение, допуск этапа (`[CTR-07]`), `cancellation_status = ACTIVE`, нет неподтверждённого `SPEC_CHANGE_ALERT`, для `EXTRA_WORK` — `approved_at` и фото `до` |
| `TASK_SET_PROGRESS` | исполнители | `field_task` | `LWW_MONOTONIC` (объём не уменьшается без причины) | `done_qty_milli <= qty_milli` |
| `TASK_SUBMIT` | исполнители | `field_task` | `STATE_GUARD` (`status IN IN_PROGRESS, REWORK`) | Контур А завершён, обязательные медиа зарегистрированы, `crew_splits` валидны для неделимых задач |
| `TASK_BLOCK` / `TASK_UNBLOCK` | исполнители | `blocked_event` | `APPEND_ONLY` | Причина, фото-доказательство, резервная задача допустима |
| `CHECKLIST_ITEM_SET` | исполнители | `task_checklist_item` | `PER_ITEM_LWW` | Пункт принадлежит `DOD`-запуску назначенной задачи; `requires_photo` -> `media_refs` |
| `MILESTONE_ITEM_SET` | `EE`, `SUPERVISOR` | `task_checklist_item` | `PER_ITEM_LWW` | Показание прибора, `instrument_id`, калибровка не просрочена |
| `MILESTONE_SIGN` | `EE`, `SUPERVISOR` | `task_checklist_run` | `STATE_GUARD` | Все блокирующие пункты `DONE`, подпись роли шаблона, `milestone_passed_at` |
| `MEDIA_REGISTER` | все полевые роли | `task_media_asset` | `APPEND_ONLY` | Разрешение `>= 1280x720` (`MIN_PHOTO_RESOLUTION_FLOOR`, целевой ресайз `2048–2560 px`), `capture_freshness_status` (`LATE_GALLERY_UPLOAD` блокируется на точках невозврата без override `SUPERVISOR`), `sha256_checksum`, GPS из PWA конверта строго при `ON_SHIFT` |
| `HANDOVER_*` | исполнители | `task_handover_pact` | `STATE_GUARD` | Двусторонняя передача участка простым языком: `TRUST_FAST_TRACK` или окно осмотра `INCOMING_INSPECTION_WINDOW` (§18.3) |
| `FRICTION_EVENT_LOG` | исполнители, `SUPERVISOR` | `project_friction_event` | `APPEND_ONLY` | Запись `event_started_at`, `evidence_captured_at`, вычисление `evidence_sla_met` и порогов `CLAIM_CANDIDATE` (§7.5) |
| `PULL_STATUS_SET` | `EM`, `E`, `AE` | `conduit_pull_item` | `STATE_GUARD` (`PLANNED -> PULLED -> VERIFIED`) | Элемент не `stripped_at`; `VERIFIED` — только проверяющим (`E`, `AE`, `EE`, `SUPERVISOR`) |
| `BUILDER_HOLE_VERIFY` | `E`, `AE`, `EE`, `SUPERVISOR` | `builder_work_item` | `STATE_GUARD` | Замеры диаметра и оси `CENTER_AXIS_FFL`, фото |
| `DEFECT_REPORT` | исполнители | `pre_existing_defect` | `APPEND_ONLY` | Фото повреждения, привязка к комнате |
| `VO_REQUEST` | `E`, `AE` | `voice_variation_order` | `APPEND_ONLY` | Обязательные `source_ref`, голосовая заметка, фото `до` |
| `SPEC_ALERT_ACK` | адресат | `spec_change_alert` | `IDEMPOTENT_SET` | `target_employee_id = auth.uid()` |
| `CREW_SPLIT_SET` | `AE`, `E` (лид бригады) | `task_crew_split_set` | `STATE_GUARD` + версия набора | Сумма `contribution_factor_bps = 10000` |
| `TIME_ENTRY_SET` | исполнители | `daily_time_entry` | `PER_ENTRY_LWW` до `CONFIRMED` | Период не заморожен, сумма за день `<= 1440` минут |
| `BENCHMARK_*` | исполнитель замера | `norm_benchmark_session` | `STATE_GUARD` | См. FSM §14 |
| `QA_VERDICT` | `SUPERVISOR` | `qa_verdict` | `APPEND_ONLY` | Задача `SUBMITTED`/`NEED_INSPECTION`, медиа `R2_COMPLETE` при `APPROVED` |
| `REWORK_ASSIGN` | `SUPERVISOR` | `rework_order` | `STATE_GUARD` | Очередь, причина смены очереди |
| `REWORK_START` / `REWORK_SUBMIT` | исполнитель переделки | `rework_order` | `STATE_GUARD` | Назначение на переделку |

Политики конфликтов: `STATE_GUARD` — применимо, если текущее состояние сущности допускает переход; иначе мутация идёт в `CONFLICT_QUEUED`. `PER_ITEM_LWW` — для разных пунктов конфликтов нет; для одного пункта побеждает мутация с большим `created_at_device + server_clock_offset_ms`, проигравшая записывается в журнал как `APPLIED` с пометкой `superseded_by`. `APPEND_ONLY` — конфликтов нет (дубликат отсекается идемпотентностью). `LWW_MONOTONIC` — принимается большее значение объёма.

### 3.4. Идемпотентность и порядок

1. Ключ идемпотентности — `(organization_id, client_mutation_id)` (`UNIQUE` в `offline_mutation_log`).
2. Повторная отправка мутации с **тем же** `payload_hash` возвращает сохранённый результат со статусом `ALREADY_APPLIED` (в `original_status` — исходный статус).
3. Повторная отправка с **другим** `payload_hash` — `REJECTED` с `reject_code = IDEMPOTENCY_PAYLOAD_MISMATCH`.
4. Мутации пакета обрабатываются строго по возрастанию `seq`, каждая в собственной субтранзакции (`BEGIN ... EXCEPTION` в `PL/pgSQL`): отказ одной мутации не откатывает соседние (`partial success`).
5. `depends_on`: если родитель завершился `REJECTED` — потомок получает `REJECTED` (`DEPENDENCY_REJECTED`); если родитель в `CONFLICT_QUEUED` — потомок получает `CONFLICT_QUEUED` (`DEPENDENCY_CONFLICT`).
6. Часы устройства: сервер сохраняет `device_captured_at` (из `created_at_device`) и `server_received_at`. Эффективное событие `occurred_at_effective = created_at_device + server_clock_offset_ms`. Если `abs(server_received_at - sent_at_device - server_clock_offset_ms)` превышает `clock_skew_tolerance_ms`, в журнал пишется `clock_skew_flag = TRUE`; порядок применения определяется `seq`, а не часами. Меткам `acknowledged_at`, `milestone_passed_at`, `approved_at` присваивается **серверное** время применения; время устройства хранится отдельным полем.

### 3.5. Серверный `RPC` и форма ответа

`rpc_v1_sync_field_mutations(p_envelope jsonb) returns jsonb` (полная сигнатура — §23).

```json
{
  "envelope_id": "uuid",
  "batch_status": "PROCESSED",
  "server_time": "2026-10-05T14:35:12.481Z",
  "min_client_version": "1.0.0",
  "has_sync_conflict": false,
  "results": [
    {
      "client_mutation_id": "uuid",
      "status": "APPLIED",
      "entity_id": "uuid",
      "server_row_version": 7,
      "post_flags": ["DEFERRED_MEDIA_PENDING"],
      "conflict": null,
      "reject_code": null,
      "original_status": null
    }
  ],
  "deferred_media": ["client_media_id"],
  "pull_hint": { "cursor_advanced": true }
}
```

| Поле/значение | Смысл |
| :--- | :--- |
| `status = APPLIED` | Мутация применена; `server_row_version` — новая версия сущности |
| `status = CONFLICT_QUEUED` | Состояние сущности на сервере несовместимо с `base_row_version`/ожидаемым состоянием; мутация сохранена в `offline_mutation_log` без применения; на сущности `has_sync_conflict = TRUE`; `conflict` содержит `server_row_version`, `server_status`, `reason_code` |
| `status = REJECTED` | Мутация нарушает правило домена (`reject_code`: `NOT_ASSIGNED`, `STAGE_NOT_ADMITTED`, `SPEC_ALERT_UNACKNOWLEDGED`, `VO_NOT_APPROVED`, `CHECKLIST_INCOMPLETE`, `MEDIA_MISSING`, `CREW_SPLIT_INVALID`, `PERIOD_FROZEN`, `CANCELLED_TASK`, `INSTRUMENT_NOT_CALIBRATED`, `IDEMPOTENCY_PAYLOAD_MISMATCH`, `DEPENDENCY_REJECTED`, `PERMISSION_DENIED`, `SCHEMA_INVALID`); повтор бесполезен, клиент показывает причину |
| `status = ALREADY_APPLIED` | Повтор уже обработанной мутации; результат берётся из журнала |
| `post_flags: DEFERRED_MEDIA_PENDING` | Мутация применена, но часть её обязательных медиа ещё не достигла `R2_COMPLETE`; задача входит в очередь `QA` без права на `APPROVED` (§12.4) |
| `has_sync_conflict` (корень) | `TRUE`, если в пакете есть хотя бы один `CONFLICT_QUEUED` |
| `batch_status = UPGRADE_REQUIRED` | Версия клиента ниже `min_client_version`; ни одна мутация не обработана (§3.7) |

### 3.6. Разрешение конфликтов

Мутации `CONFLICT_QUEUED` разрешает `SUPERVISOR` (или `DIRECTOR`) через `rpc_v1_resolve_field_conflict`: варианты `APPLY_AS_IS` (мутация применяется поверх текущего состояния), `APPLY_REBASED` (применяется с обновлённой базой), `DISCARD` (отбрасывается с `reason`). Любое решение пишется в `offline_mutation_log` (`resolved_by`, `resolved_at`, `resolution`, `resolution_reason`) и снимает флаг `has_sync_conflict`, когда не осталось других конфликтных мутаций по сущности. Автоматического разрешения нет.

### 3.7. `UPGRADE_REQUIRED`

Если `client_app_version < field_runtime_settings.min_client_version`, `RPC` возвращает `batch_status = UPGRADE_REQUIRED` и `min_client_version`, не трогая мутации. Клиент: блокирует рабочие экраны, показывает кнопку перезагрузки `Service Worker` (`Web PWA`), продолжает локальный сбор данных в `outbox` (только чтение, ввод новых мутаций запрещён), после обновления бандла выполняет миграцию `IndexedDB` и повторяет отправку. Мутации `v1`, созданные до обновления, остаются валидными благодаря `envelope_version`.

### 3.8. Скачивание изменений (`pull`)

`rpc_v1_pull_field_state(p_cursor jsonb, p_limit integer)` возвращает дельту строк проекций `WORKER_VIEW` (а для `EE` / `SUPERVISOR` — `ENGINEERING_VIEW`) по ключевому курсору `(updated_at, id)` на каждый store. Физического удаления нет: исчезновение из доступа выражается сменой `status` / `cancellation_status` / `released_at`. При `mask_norms_in_field_app = TRUE` поля плановых норм физически отсутствуют в ответе (политики `RLS` на `field_norm_values`, §13).

### 3.9. Жизненный цикл синхронизации мутации на устройстве

Состояния записи `outbox.status`:

| Из состояния | Событие | Условие | В состояние | Побочное действие |
| :--- | :--- | :--- | :--- | :--- |
| — | Действие пользователя | Валидация `Zod` пройдена | `QUEUED` | `client_mutation_id` и `seq` присвоены, локальная сущность -> `DIRTY_LOCAL` |
| `QUEUED` | Старт цикла отправки | Есть сеть, `JWT` валиден, `batch <= 20` | `IN_FLIGHT` | Отправка конверта |
| `IN_FLIGHT` | Сетевая ошибка / тайм-аут | Ответа нет | `RETRY_WAIT` | Экспоненциальная пауза `2^n` секунд, максимум 300 с |
| `RETRY_WAIT` | Таймер пауз истёк | — | `QUEUED` | Повторная отправка с тем же `client_mutation_id` |
| `IN_FLIGHT` | Ответ `APPLIED` | — | `ACKED_LOCAL` | `row_version` сущности обновлён, `sync_state = CLEAN` |
| `IN_FLIGHT` | Ответ `ALREADY_APPLIED` | — | `ACKED_LOCAL` | Как для `APPLIED` |
| `IN_FLIGHT` | Ответ `CONFLICT_QUEUED` | — | `CONFLICT_HELD` | Сущность -> `CONFLICT`; ожидание решения `SUPERVISOR` |
| `IN_FLIGHT` | Ответ `REJECTED` | — | `REJECTED_LOCAL` | Откат локального оптимистичного изменения, показ `reject_code` |
| `IN_FLIGHT` | `batch_status = UPGRADE_REQUIRED` | — | `BLOCKED_UPGRADE` | Блокирующий экран обновления |
| `BLOCKED_UPGRADE` | Установлена новая версия | `client_app_version >= min_client_version` | `QUEUED` | Миграция `IndexedDB` |
| `CONFLICT_HELD` | `pull` показал `resolved_at` | Решение `APPLY_*` | `ACKED_LOCAL` | `sync_state = CLEAN` |
| `CONFLICT_HELD` | `pull` показал `resolved_at` | Решение `DISCARD` | `REJECTED_LOCAL` | Откат локального изменения |
| любое | `RPC` вернул `SESSION_REVOKED` | — | `PURGED_REVOKED` | Полная очистка хранилищ (§2.4) |
| `ACKED_LOCAL` / `REJECTED_LOCAL` | Срок хранения результата | 30 дней | удалено | — |

### 3.10. Жизненный цикл задачи `field_tasks.status`

| Из | Событие (мутация / действие) | Условие (guard) | В | Кто |
| :--- | :--- | :--- | :--- | :--- |
| — | Приём `[CTR-01]` | `cancellation_status = ACTIVE` | `PLANNED` | Система (`ingest`) |
| `PLANNED` | Назначение (`task_assignments`) | Грейд `>= required_grade`, допуск этапа, `paired_lead_id` для `EM` | `ASSIGNED` | `DIRECTOR`, `SUPERVISOR` |
| `ASSIGNED` | `TASK_START` | Нет неподтверждённого `SPEC_CHANGE_ALERT`; для `EXTRA_WORK` — `approved_at` и фото `до`; предыдущие этапы комнаты не `ABANDONED_IN_PLACE` | `IN_PROGRESS` | Исполнитель |
| `IN_PROGRESS` | `TASK_BLOCK` | Причина и фото | `BLOCKED_BY_TRADE` | Исполнитель |
| `BLOCKED_BY_TRADE` | `TASK_UNBLOCK` | Блокировка снята | `IN_PROGRESS` | Исполнитель, `SUPERVISOR` |
| `IN_PROGRESS` | `TASK_SUBMIT` | Контур А закрыт, обязательные медиа зарегистрированы | `SUBMITTED` | Исполнитель |
| `SUBMITTED` | `QA_VERDICT = APPROVED` | Медиа `R2_COMPLETE` (или осмотр на месте) | `ACCEPTED` | `SUPERVISOR` |
| `SUBMITTED` | `QA_VERDICT = NEED_INSPECTION` | `photo_quality_score` выставлен | `NEED_INSPECTION` | `SUPERVISOR` |
| `NEED_INSPECTION` | `QA_VERDICT` (осмотр на месте) | `review_basis = ON_SITE_INSPECTION` | `ACCEPTED` или `REWORK` | `SUPERVISOR` |
| `SUBMITTED` | `QA_VERDICT = REWORK` | `failed_checklist_item_key` указан | `REWORK` | `SUPERVISOR` |
| `REWORK` | `REWORK_SUBMIT` (исполнитель переделки) | Контур А повторного запуска закрыт | `SUBMITTED` | Исполнитель переделки |
| `ACCEPTED` | `MILESTONE_SIGN` покрывающей вехи | Все блокирующие пункты `DONE` | `MILESTONE_CLEARED` | `EE`, `SUPERVISOR` |
| `ACCEPTED` / `MILESTONE_CLEARED` | Новая переделка (`escaped_qa_defect` или веха) | Обнаружен дефект | `REWORK` | `SUPERVISOR` |
| любое, кроме `ACCEPTED`, `MILESTONE_CLEARED` | Приём `[CTR-01]` с `cancellation_status = CANCELLED_PRE_START` | Работа не начата | заморожено (`cancellation_status`) | Система |
| любое | Приём `[CTR-01]` с `cancellation_status = ABANDONED_IN_PLACE` | Ранние этапы приняты | заморожено; принятые этапы сохраняются в истории | Система |

Задача с `cancellation_status <> ACTIVE` недоступна для `TASK_START`, `TASK_SUBMIT`, `CHECKLIST_ITEM_SET` (отказ `CANCELLED_TASK`); карточка помечается в `WORKER_VIEW` и убирается из списка «к выполнению». Принятые и закрытые строки истории не удаляются и участвуют в `[CTR-04]`.

---

## 4. Полевой `Node X-Ray` и живые pull-листы по трубам

### 4.1. `Node X-Ray` в поле

`Node X-Ray` («Рентген узла») — интерактивная карточка узла (пост выключателей, светильник, `LED Driver`, щит, мотор, `UFH Manifold`, `LOCAL_ENCLOSURE`): подсвечиваются только трубы выбранного узла с составом жил, ниже — `SVG`-схема клемм и `Wago` в цветах жил `BS 7671` с двуязычной подсказкой действия. **Генератор документов, цветовая палитра, правила схем и состав карточки определены в `01_ENGINEERING_AND_QUOTING.md`**; `Node 2` только доставляет, кэширует и отображает готовый документ.

| Аспект | Правило `Node 2` |
| :--- | :--- |
| Источник | Документы `SVG` публикуются `Node 1` в `R2` по ключу `org/{org_id}/xray/{project_id}/{quote_version_id}/{plan_node_id}.svg` одновременно со слепком `[CTR-01]`; ссылка `xray_ref { plan_node_id, xray_doc_key, xray_doc_version, content_hash }` хранится в `field_tasks.xray_ref` |
| Предзагрузка | Для задач, назначенных на сегодня и ближайшие `xray_prefetch_days` дней, документы кэшируются в `xray_cache` (`IndexedDB`) и проверяются по `content_hash` |
| Автономность | `Node X-Ray` работает без сети; при отсутствии кэша показывается плашка «документ не загружен» и кнопка запроса при появлении связи |
| Содержимое | Только объёмы, высоты (`TOP_OF_BOX_FFL`, `z_top_m`, полосы `--z-band-1-floor`..`--z-band-5-ceiling`; для круглых проёмов `CENTER_AXIS_FFL`, `z_center_m`, штамп `CL`), цвета жил, цвет трубы (красная — пол/стяжка, синяя — потолок). Денег и плановых норм в документе нет |
| `Helper Subtitle` | Вторая строка перевода подсказки действия по настройке пользователя: `Off`, `RU`, `Punjabi`, `Urdu`, `EL`; термины и маркировка остаются на `BS 7671 English`; для `Urdu` и `Punjabi` включён `dir="auto"` |
| Живой оверлей | Поверх статического документа клиент рисует состояние `pull_status` каждой жилы (§4.2) и маркер `ABANDONED_IN_PLACE`; оверлей строится из `pull_lists`, а не из `SVG`, поэтому обновляется без перегенерации документа |
| Привязка к задаче | Из карточки задачи доступны `Node X-Ray` всех узлов задачи (`conduit_pull_refs[].plan_node_id`) |

### 4.2. Живые pull-листы по каждой трубе (`conduit_pull_items`)

Pull-лист — список жил, которые должны лежать в конкретной трубе (`conduit_id`), по одной строке на жилу и задачу-владельца. Состав строк приходит из `[CTR-01]` (`conduit_pull_refs[]`): `conduit_id`, `plan_node_id`, `wire_tag_code`, `role`, `gauge_mm2`, `bs_color`, `layer` (`FLOOR_RED` / `CEILING_BLUE`), `diameter_mm`, `owner_task_key`.

| `pull_status` | Смысл | Кто переводит | Условие |
| :--- | :--- | :--- | :--- |
| `PLANNED` | Жила запланирована, в трубу не протянута | Система (ingest) | Строка создана из `[CTR-01]` |
| `PULLED` | Жила протянута, оба конца промаркированы | Исполнитель задачи-владельца (`EM`, `E`, `AE`) | Мутация `PULL_STATUS_SET`; запись `pulled_by`, `pulled_at` |
| `VERIFIED` | Жила проверена вторым лицом | `E`, `AE`, `EE`, `SUPERVISOR`; `verified_by <> pulled_by` | Мутация `PULL_STATUS_SET`; для `Apr` и `EM` проверка недоступна |

Правила листа:

1. Лист по трубе виден всем, кто назначен на любую задачу проекта (одна труба — общий транзит для нескольких задач и доменов), но менять статус строки может только исполнитель задачи-владельца (проверяющий — по таблице выше).
2. Обратный переход `PULLED -> PLANNED` и `VERIFIED -> PULLED` допускается только `SUPERVISOR` с записью причины (по результату переделки).
3. **`As-Built Photo Gate`.** Комната не получает отметку приёмки перед стяжкой или зашивкой, пока по каждой её активной трубе нет хотя бы одного снимка с `purpose IN ('AS_BUILT', 'PULL_PROOF')` на статусе не ниже `R2_COMPLETE`; проверка выполняется при `MILESTONE_SIGN` шаблона `MS_S2_PRE_CLOSE_V1` (§11).
4. **Отмена и покинутые жилы.** При приёме слепка `[CTR-01]`, где задача имеет `cancellation_status <> ACTIVE`, **в той же транзакции приёма** (`node2.strip_conductors_for_task`) все её строки pull-листов получают `stripped_at = now()` и `strip_reason`:

| `cancellation_status` задачи | `strip_reason` | `conductor_disposition` строки | Действие в листе |
| :--- | :--- | :--- | :--- |
| `CANCELLED_PRE_START` | `CANCELLED_PRE_START` | `PURGED_UNPULLED` | Жила исчезает из живого листа и из счётчиков заполнения |
| `ABANDONED_IN_PLACE`, жила `PLANNED` | `ABANDONED_IN_PLACE` | `PURGED_UNPULLED` | Жила исчезает из живого листа и из заполнения; протягивать её нельзя (`ABANDONED_CONDUCTOR_PURGED`) |
| `ABANDONED_IN_PLACE`, жила `PULLED` или `VERIFIED` | `ABANDONED_IN_PLACE` | `RETAINED_DEAD_ISOLATED` | Жила исчезает из листа протяжки; в шапке трубы и в `Node X-Ray` — флаг `DEAD_ISOLATE_BOTH_ENDS` «в трубе остаются неиспользуемые жилы: N» (отключить и заглушить `Wago` с обоих концов, не демонтировать); жила остаётся в механическом заполнении трубы |

   Строки не удаляются: история принятых этапов и объёмов сохраняется. Жилы других задач, лежащие в той же общей трубе, остаются в листе без изменений. Живой лист — представление `live_pull_list_v` (`stripped_at IS NULL`).
5. Задачи более поздних этапов того же узла получают `cancellation_status = ABANDONED_IN_PLACE` из слепка и недоступны для запуска; принятые и оплаченные ранние этапы (например, `STAGE_1_BOXES`) остаются в истории и в `[CTR-04]`.
6. Шапка трубы показывает: `diameter_mm`, слой (красная/синяя линия токеном цвета), число жил `PLANNED / PULLED / VERIFIED` и оставшееся число незавершённых протяжек.

---

## 5. Проёмы `BUILDER_BWIC` и статус `BUILDER_HOLE_READY`

Проёмы с `executed_by = BUILDER_BWIC` стоят в смете `0.00 €`; `Node 1` выгружает `Builders-Work Schedule` и передаёт позиции в `[CTR-01]` (`builder_work_items[]`: `opening_id`, `diameter_mm`, `z_center_m`, `status`). Круглые отверстия измеряются по оси трубы (`CENTER_AXIS_FFL`, `z_center_m`, штамп `CL`). Собственное сверление `DK_INHOUSE` допустимо только при `diameter_mm <= 32` и приходит как обычная задача `STAGE_2_CONTAINMENT`, а не как `builder_work_item`.

### 5.1. Верификация готовности

Монтажник подтверждает, что строители выполнили отверстие правильно, мутацией `BUILDER_HOLE_VERIFY`: измеренный диаметр `measured_diameter_mm`, измеренная высота оси `measured_z_center_mm` от чистого пола, фото с рулеткой/лазером (`purpose = HOLE_VERIFY`). Допуски — `opening_tolerance_diameter_mm`, `opening_tolerance_z_center_mm` из `field_runtime_settings`.

| Из | Событие | Условие | В | Кто |
| :--- | :--- | :--- | :--- | :--- |
| — | Приём `[CTR-01]` | `status` из слепка | `ISSUED` | Система |
| `ISSUED` | `BUILDER_HOLE_VERIFY` | Оба отклонения в допуске, фото есть | `BUILDER_HOLE_READY` | `E`, `AE`, `EE`, `SUPERVISOR` |
| `ISSUED` | `BUILDER_HOLE_VERIFY` | Любое отклонение вне допуска | `HOLE_DEVIATION` | `E`, `AE`, `EE`, `SUPERVISOR` |
| `ISSUED` | `TASK_BLOCK` с причиной `BUILDER_HOLE_NOT_READY` | Отверстие не выполнено | `NOT_DONE` | Исполнитель задачи |
| `NOT_DONE` | `BUILDER_HOLE_VERIFY` | Проверка прошла | `BUILDER_HOLE_READY` | Проверяющий |
| `HOLE_DEVIATION` | Решение `SUPERVISOR` | `ACCEPT_AS_IS` с `reason` | `ACCEPTED_AS_IS` | `SUPERVISOR` |
| `HOLE_DEVIATION` | Решение `SUPERVISOR` | `BUILDER_REDO_REQUESTED` | `BUILDER_REDO_REQUESTED` | `SUPERVISOR` |
| `BUILDER_REDO_REQUESTED` | Строитель переделал | Новая `BUILDER_HOLE_VERIFY` | `BUILDER_HOLE_READY` или `HOLE_DEVIATION` | Проверяющий |

### 5.2. Зависимость задач от проёма и выход в `[CTR-05]`

Задача, зависящая от проёма (рекуператор, вытяжной вентилятор, гильза стояка, проход трассы через бетон или кирпич), содержит `opening_id` (из `catalog_ref`). Пока статус позиции не `BUILDER_HOLE_READY` или `ACCEPTED_AS_IS`, `TASK_START` отклоняется кодом `BUILDER_HOLE_NOT_READY`, а клиент предлагает `TASK_BLOCK` с готовой причиной и резервную задачу (§7). Поля `builder_hole_ready[{opening_id, verified_at}]` попадают в слепок `[CTR-05]`; `verified_at` — серверное время применения мутации.

---

## 6. Чужой дефект: `PRE_EXISTING_DEFECT` -> `THIRD_PARTY_DAMAGE` -> `CLIENT_RECOVERY`

Назначение: исполнитель не платит за повреждения, нанесённые смежниками (штукатурами, сантехниками, плиточниками), а компания получает документальную основу для выставления восстановления заказчику.

### 6.1. Поток

```
 Монтажник видит дефект
        |
        v   DEFECT_REPORT: фото повреждения (purpose = DEFECT) + место + тип
 +-----------------+
 |  REPORTED       |
 +--------+--------+
          |  SUPERVISOR открывает карточку: фото повреждения СЛЕВА, эталон СПРАВА
          v  (эталон = уже принятый VERIFIED снимок той же комнаты из архива, purpose AS_BUILT / DOD_EVIDENCE / BASELINE)
 +-----------------+   comparison_result: DAMAGE_CONFIRMED_NEW | PRE_EXISTING_AT_BASELINE
 |  UNDER_REVIEW   |                      | NO_BASELINE | INCONCLUSIVE
 +--------+--------+
          |
   +------+-------------------+--------------------+
   v                          v                    v
 THIRD_PARTY_DAMAGE      INSTALLER_FAULT       DISMISSED
 (смежник)               (дефект наш ->        (не дефект)
   |                      Контур QA/rework)
   v  оценка трудоёмкости восстановления, уведомление заказчика
 CLIENT_RECOVERY  --> задача task_origin_kind = CLIENT_RECOVERY --> RESTORED --> CLOSED
```

### 6.2. Правила

| Правило | Содержание |
| :--- | :--- |
| Сверка | Решение «чужой дефект» принимает `SUPERVISOR` вручную по сравнению снимка повреждения со снимком-эталоном; автоматическая сверка изображений не выполняется (`[INV-06]`). Исход фиксируется в `comparison_result` и `comparison_note` |
| Эталон | `baseline_media_id` обязателен при `comparison_result IN (DAMAGE_CONFIRMED_NEW, PRE_EXISTING_AT_BASELINE)`; при `NO_BASELINE` решение возможно с обязательным `reason`, запись помечается `evidence_weak = TRUE` |
| Без санкций | Для статусов `THIRD_PARTY_DAMAGE`, `CLIENT_RECOVERY`, `RESTORED` строка не создаёт `rework_orders` с `fault_employee_id` и не сбрасывает счётчик `zero_defect_bonus`; серверный триггер `trg_rework_orders_no_fault_on_third_party` блокирует вину монтажника на элементе, закрытом таким решением |
| Восстановление | Для `CLIENT_RECOVERY` создаётся задача `task_origin_kind = CLIENT_RECOVERY` с плановой нормой в `field_norm_values` (`subject_kind = CLIENT_RECOVERY`, `norm_minutes_tenths`, оценка `SUPERVISOR`). Исполнитель — любой назначенный сотрудник нужного допуска (не обязательно заявитель) |
| Выход | `[CTR-05].client_recovery[{defect_id, photo_ref, norm_minutes_tenths}]`; клиентские суммы формируются в `Node 1` / `Node 4`, `Node 2` цен не знает |
| Срок | Задача восстановления доступна к `TASK_START` только после перехода дефекта в `CLIENT_RECOVERY` |

### 6.3. FSM `pre_existing_defects.state`

| Из | Событие | Guard | В |
| :--- | :--- | :--- | :--- |
| — | `DEFECT_REPORT` | Фото повреждения зарегистрировано | `REPORTED` |
| `REPORTED` | Открытие `SUPERVISOR` | — | `UNDER_REVIEW` |
| `UNDER_REVIEW` | Решение `THIRD_PARTY_DAMAGE` | `comparison_result` задан | `THIRD_PARTY_DAMAGE` |
| `UNDER_REVIEW` | Решение `INSTALLER_FAULT` | `reason` | `INSTALLER_FAULT` (далее обычный `REWORK`) |
| `UNDER_REVIEW` | Решение `DISMISSED` | `reason` | `DISMISSED` |
| `THIRD_PARTY_DAMAGE` | Оценка восстановления и создание задачи | `est_norm_minutes_tenths > 0` | `CLIENT_RECOVERY` |
| `CLIENT_RECOVERY` | Задача восстановления `ACCEPTED` | — | `RESTORED` |
| `RESTORED` | Закрытие | `reviewed_by` | `CLOSED` |

---

## 7. `BLOCKED_BY_TRADE` и правило `Zero Unpaid Idle`

`BLOCKED_BY_TRADE` фиксирует внешнюю задержку узла: смежник не освободил фронт, поставка не прибыла, стена не готова, заказчик не дал доступ, проём `BUILDER_BWIC` не выполнен.

### 7.1. Причины (`block_reason`)

`TRADE_NOT_READY`, `SUPPLY_MISSING`, `CLIENT_SUPPLIED_ITEM_MISSING`, `ACCESS_DENIED`, `BUILDER_HOLE_NOT_READY`, `DRAWING_CLARIFICATION`, `OTHER` (последняя требует текст).

### 7.2. Алгоритм (детерминированный, без ИИ)

1. Исполнитель нажимает «Блокировка»: выбирает причину, прикладывает фото-доказательство (`purpose = BLOCKER_EVIDENCE`), указывает ожидаемую дату снятия (необязательно). Мутация `TASK_BLOCK` переводит задачу в `BLOCKED_BY_TRADE`; пункты Контура А, которые невозможно закрыть, остаются открытыми (например, `Подключение всех аппаратов`).
2. Клиент мгновенно показывает **список резервных задач** (`backlog`) исполнителя. Кандидаты: `backlog_eligible = TRUE`, статус `ASSIGNED` или `PLANNED` с допустимым назначением, `cancellation_status = ACTIVE`, нет открытой блокировки, допуск этапа и грейд подходят. Порядок: (1) та же комната; (2) тот же этаж; (3) тот же проект; (4) меньший номер этапа; (5) раньше `planned_start_date`; (6) лексикографически `task_key`.
3. Исполнитель выбирает резервную задачу -> `TASK_START` по ней; ссылка сохраняется в `blocked_events.backlog_task_id`.
4. Формируется предложение сдвига календаря `calendar_shift_proposal` в статусе `PENDING_APPROVAL`: `{ project_id, stage, from_date, shift_working_days, basis: block_reason }`, где `shift_working_days` = число рабочих дней от даты блокировки до ожидаемой даты снятия (или `1`, если дата не указана). Применяет предложение только `DIRECTOR` с записью `reason` (`[INV-06]`); автоматического сдвига нет.
5. Снятие: `TASK_UNBLOCK` (исполнитель или `SUPERVISOR`) возвращает задачу в `IN_PROGRESS`; исполнитель продолжает с места остановки.

### 7.3. `Zero Unpaid Idle`

Сотрудник не простаивает без задачи по вине внешней блокировки: если резервных задач нет, `SUPERVISOR` получает оповещение «нужна работа для сотрудника» (`NO_BACKLOG_AVAILABLE`). Часы ожидания входят в отработанное время смены и фиксируются в `daily_time_entries.blocked_wait_minutes` как аналитика; базовая оплата за отработанные часы не уменьшается (`[INV-05]`, расчёт — `Node 3`). Время ожидания не вычитается из табеля и не создаёт штрафа.

### 7.4. FSM `blocked_events.state`

| Из | Событие | В |
| :--- | :--- | :--- |
| — | `TASK_BLOCK` | `OPEN` |
| `OPEN` | Выбор резервной задачи | `BACKLOG_ASSIGNED` |
| `OPEN` | Резервных задач нет | `NO_BACKLOG_ALERTED` |
| `OPEN`, `BACKLOG_ASSIGNED`, `NO_BACKLOG_ALERTED` | `TASK_UNBLOCK` | `RESOLVED` |

### 7.5. Двухступенчатый накопитель помех -> `CLAIM_CANDIDATE` (`VO / EOT`) и `Real-Time Evidence SLA`

Чтобы не заваливать `DIRECTOR` и заказчика десятками мелких уведомлений о 10-минутных задержках, но не терять юридическую доказательную базу для коммерческих претензий (`Variation Order` / `Extension of Time`), в узле действует двухступенчатый фильтр (`public.project_friction_events` -> `public.claim_candidates`):

1. **`Real-Time Evidence SLA`:** каждое событие помехи или простоя фиксирует `event_started_at`, штамп гео-фото `evidence_captured_at` и вычисляемый флаг `evidence_sla_met = (evidence_captured_at <= event_started_at + make_interval(mins => realtime_evidence_sla_minutes))` (ключ `realtime_evidence_sla_minutes` из `Rules Engine`).
2. **Ступень 1 — тихое накопление (`SILENT_LEDGER_TAG`):** одиночные микро-остановки ниже порога записываются в `project_friction_events` с `signal_severity = 'SILENT_LEDGER_TAG'` без push-шума в Control Tower.
3. **Ступень 2 — выпуск `CLAIM_CANDIDATE` (`DECISION_SIGNAL`):** карточка в `claim_candidates` (`claim_kind IN ('VARIATION_ORDER', 'EXTENSION_OF_TIME', 'COMBINED_VO_EOT')`) автоматически формируется тогда и только тогда, когда выполняется хотя бы одно из трёх условий:
   - длительность одиночной блокировки `duration_minutes_tenths >= claim_single_block_minutes_tenths`;
   - затронута задача критического пути (`is_critical_path = TRUE`);
   - кумулятивные потери трения по проекту/зоне в скользящем окне достигли `>= claim_cumulative_window_minutes_tenths`.
4. Пакет `claim_candidates` агрегирует привязанные гео-фото `2048–2560 px`, показатель `evidence_sla_met` и публикуется в `[CTR-05]` и удалённую очередь проверки `DIRECTOR / EE / SUPERVISOR`.

---

## 8. `2-Tap Voice VO` — допработы (`voice_variation_orders` / `extra_work`)

`VO` (`Variation Order`) — неучтённая в смете работа или усложнение, запрошенное заказчиком или возникшее на объекте. Исполнитель оформляет запрос двумя нажатиями; **клиент утверждает `VO` строго до начала работ**.

### 8.1. Двойное касание

| Касание | Действие в интерфейсе | Результат |
| :--- | :--- | :--- |
| `Tap 1` | Удержание кнопки «Голос»: запись голосовой заметки (`audio`, `purpose = VO_VOICE`); выбор источника из быстрого списка `source_kind` | Заметка зарегистрирована, `source_ref` подставлен по выбору |
| `Tap 2` | Кнопка «Фото до»: съёмка встроенной камерой места работ (`purpose = VO_BEFORE`) | Запрос готов, кнопка «Отправить» активна |

Затем — мутация `VO_REQUEST`. Транскрипт заметки и перевод — ИИ-предложения: поле `transcript_text` создаётся со статусом `transcript_status = PENDING_APPROVAL` и становится частью записи только после подтверждения `SUPERVISOR` (`[INV-06]`); цены, трассировка и бонусы ИИ не затрагивает.

### 8.2. Обязательные поля

| Поле | Правило |
| :--- | :--- |
| `source_ref` | Обязателен, непустой. Указывает основание: ссылка на ревизию чертежа, устное требование заказчика с датой и именем, письмо, распоряжение директора. Формат: `<source_kind>:<идентификатор>`, например `CLIENT_VERBAL:2026-10-06:OWNER` |
| `source_kind` | `CLIENT_VERBAL`, `CLIENT_WRITTEN`, `DESIGNER_REVISION`, `SITE_CONDITION`, `DIRECTOR_INSTRUCTION` |
| `voice_note_media_id` | Обязателен (аудио в `Cloudflare R2` по общему конвейеру) |
| `before_photo_media_id` | Обязателен: без фото «до» мутация отклоняется `MEDIA_MISSING` |
| `room_id` | Комната-контекст |

### 8.3. FSM `voice_variation_orders.state`

| Из | Событие | Guard | В | Кто |
| :--- | :--- | :--- | :--- | :--- |
| — | `VO_REQUEST` | `source_ref`, голос, фото `до` | `REQUESTED` | `E`, `AE` |
| `REQUESTED` | Оценка трудоёмкости | `est_norm_minutes_tenths > 0` | `ESTIMATED` | `SUPERVISOR` |
| `ESTIMATED` | Постановка цены и включение в клиентское предложение | Выполняется в `Node 1` / `Node 4` по слепку `[CTR-05]` | `PRICED_BY_OFFICE` | `DIRECTOR` |
| `PRICED_BY_OFFICE` | Фиксация согласия заказчика | `client_approval_ref` непуст; `approved_at = now()` | `CLIENT_APPROVED` | `DIRECTOR` |
| `PRICED_BY_OFFICE` | Отказ заказчика | `reason` | `CLIENT_REJECTED` | `DIRECTOR` |
| `CLIENT_APPROVED` | Создание задачи `task_origin_kind = EXTRA_WORK` и назначение | Допуск и грейд | `RELEASED_TO_CREW` | `DIRECTOR`, `SUPERVISOR` |
| `RELEASED_TO_CREW` | `TASK_START` задачи | `approved_at IS NOT NULL` | `IN_PROGRESS` | Исполнитель |
| `IN_PROGRESS` | `ACCEPTED` по задаче | — | `COMPLETED` | Система |
| `COMPLETED`, `CLIENT_REJECTED` | Закрытие | — | `CLOSED` | `SUPERVISOR` |
| `REQUESTED`, `ESTIMATED` | Отзыв | `reason` | `WITHDRAWN` | Автор, `SUPERVISOR` |

### 8.4. Жёсткие гарантии

1. **Утверждение до работ.** Триггер `trg_field_tasks_vo_gate` отклоняет переход задачи `task_origin_kind = EXTRA_WORK` в `IN_PROGRESS`, если связанная запись `voice_variation_orders.approved_at IS NULL`. Офлайн-клиент не позволяет начать такую задачу, пока утверждение не пришло по `pull`.
2. **Фото до работ.** Задача `EXTRA_WORK` не стартует без `before_photo_media_id`.
3. **Внутренний резерв не заменяет VO.** `calibration_buffer` (`Node 3`) расходуется только при собственной недооценке трудоёмкости узла в твёрдой смете, где клиент ничего не менял; любое изменение заказчика идёт только через `VO`.
4. **Выход.** `[CTR-05].extra_work[{vo_id, source_ref, approved_at, est_norm_minutes_tenths}]`; для записей `REQUESTED` и `ESTIMATED` слепок передаёт `approved_at = null` (офису для оценки цены), для утверждённых — серверную метку времени.
5. Плановая норма `VO` хранится в `field_norm_values` (`subject_kind = VO_ESTIMATE`) и скрыта от `WORKER_VIEW` при `mask_norms_in_field_app = TRUE`.

---

## 9. `SPEC_CHANGE_ALERT` и `UNCOMMUNICATED_CHANGE`

### 9.1. Уведомление об изменении задания

Если после разговора с заказчиком или по новой ревизии чертежа меняются размеры, высоты, схема, мебель или проёмы, `EE`, `SUPERVISOR` или `DIRECTOR` выпускает `SPEC_CHANGE_ALERT`. Для каждой пары «задача x назначенный исполнитель» создаётся отдельная строка `spec_change_alerts` (`alert_group_id` объединяет рассылку).

| Поле | Правило |
| :--- | :--- |
| `change_kind` | `DIMENSION`, `HEIGHT`, `SCHEME`, `FURNITURE`, `OPENING`, `OTHER` |
| `before_text_*` / `after_text_*` | Описание «до / после» в паре `ru` + `en` (`BS 7671 English` для терминов): `before_text_ru`, `before_text_en`, `after_text_ru`, `after_text_en` |
| `source_ref` | Обязателен: ревизия чертежа или реквизиты решения заказчика |
| `delivered_at` | Серверная отметка первого `pull`, который доставил строку на устройство |
| `acknowledged_at` | Серверная отметка нажатия кнопки **«Ознакомлен»** исполнителем (`SPEC_ALERT_ACK`); `acknowledged_at_device` — время на устройстве |

Поведение: в карточке комнаты и задачи показывается заметная красная плашка; пока `acknowledged_at IS NULL` по любой строке, адресованной исполнителю, мутации `TASK_START`, `TASK_SET_PROGRESS`, `TASK_SUBMIT` по затронутой задаче отклоняются с кодом `SPEC_ALERT_UNACKNOWLEDGED`.

### 9.2. Классификация переделки по связи

При создании `rework_orders` (§16) `SUPERVISOR` указывает, связан ли дефект с изменением задания. Сервер вычисляет коммуникационный статус `node2.change_communication_state(alert_id, task_id)`:

| Условие | Статус | Классификация переделки |
| :--- | :--- | :--- |
| Алерт выпущен до начала работ, `acknowledged_at` не позже `field_tasks.started_at_effective` | `COMMUNICATED_AND_ACKNOWLEDGED` | Обычный `WORKMANSHIP_DEFECT` (виновник — исполнитель) |
| Алерт выпущен, но `delivered_at` или `acknowledged_at` позже начала работ по затронутому объёму | `ISSUED_AFTER_WORK` | `UNCOMMUNICATED_CHANGE` |
| Алерт для изменения не выпускался (есть только `change_source_ref` от `SUPERVISOR`) | `NOT_ISSUED` | `UNCOMMUNICATED_CHANGE` |

`UNCOMMUNICATED_CHANGE`: переделка без вины исполнителя и без санкций (`fault_employee_id IS NULL`), очередь `REWORK_ASSIGNEE`, исполнитель — тот же или другой сотрудник с обычной оплатой; расходы принимает `3. Buffer / AWP` (расчёт — `Node 3`). Строка попадает в `[CTR-05].uncommunicated_changes[{rework_id}]` и в метрику `EE` по пропущенным оповещениям (`UNCOMMUNICATED_CHANGE = 0` — критерий бонуса качества в `Node 3`).

### 9.3. FSM `spec_change_alerts`

| Из | Событие | В |
| :--- | :--- | :--- |
| — | Выпуск | `ISSUED` |
| `ISSUED` | `pull` доставил строку | `DELIVERED` (`delivered_at`) |
| `ISSUED`, `DELIVERED` | `SPEC_ALERT_ACK` | `ACKNOWLEDGED` (`acknowledged_at`) |
| `ISSUED`, `DELIVERED`, `ACKNOWLEDGED` | Задача `CANCELLED_PRE_START` / `ABANDONED_IN_PLACE` | `VOIDED` (только по слепку) |

---

## 10. Двухконтурные универсальные чек-листы: правила

Качество проверяется двумя независимыми контурами:

| Контур | Код | Кто заполняет | Что подтверждает | Размер |
| :--- | :--- | :--- | :--- | :--- |
| `Контур А (dod_checklist)` | `run_kind = DOD` | Исполнитель задачи (`Apr`..`AE`) | Самопроверка перед сдачей задачи (`Definition of Done`) | `3–5` пунктов |
| `Контур Б (milestone_checklist)` | `run_kind = MILESTONE` | `EE` или `SUPERVISOR` (подпись роли шаблона) | Инженерная приёмка вехи этапа, блокирующие приборные и видео-шлюзы | По шаблону вехи |

### 10.1. Общие правила

1. **Универсальные шаблоны.** Шаблоны привязаны к этапу и категории работ (`checklist_templates.stage`, `applies_to`), версионируются (`template_key + version`) и не размножаются по проектам. Активная версия неизменяема (`[INV-03]`, `trg_checklist_templates_immutable`); правка — новая версия. Задача получает ключи шаблонов из `[CTR-01]` (`dod_template_key`, `milestone_template_key`).
2. **Копия текста в запуске.** При создании запуска (`task_checklist_runs`) текст каждого пункта копируется в `task_checklist_items`; изменение шаблона не меняет открытые и закрытые запуски.
3. **Спецпункты.** `EE` или `SUPERVISOR` могут добавить к конкретной задаче `1–2` собственных пункта (`origin = SPECIAL_EE` / `SPECIAL_SUPERVISOR`) в `dod_checklist` или `milestone_checklist` (пример — `«Проверка уставки реле напряжения»` для сборки щита). Спецпункты добавляются после пунктов шаблона, не отменяют и не ослабляют их; лимит `2` на запуск обеспечивает триггер `trg_task_checklist_items_special_limit`. Добавление — действие офиса: `rpc_v1_add_special_checklist_item` (§23).
4. **Пункт №1 `dod_checklist` — всегда.** `item_key = DRAWING_SYNC_CHECK`: «Проверены актуальные изменения чертежа и привязка на месте: мебель, высоты, проёмы». Пункт не может быть `DONE`, пока по задаче есть неподтверждённый `SPEC_CHANGE_ALERT`. Отсутствие пункта №1 в шаблоне `DOD` не допускается (`CHECK`-триггер шаблона).
5. **Триггеры доказательств.** Пункт шаблона имеет флаги `requires_photo` (минимум `min_photos` снимков), `requires_video`, `requires_reading` (значение прибора + `instrument_id`). Пункт нельзя перевести в `DONE` без соответствующих зарегистрированных медиа/показаний (`MEDIA_MISSING`).
6. **Показания приборов.** Значение хранится целым `reading_value_scaled` и числом знаков после запятой `reading_scale` (дробных типов нет, `[INV-01]`). Критерий приёмки задаётся ключом `acceptance_rule_key`, вычисляется детерминированной функцией нормативного модуля `cy_bs7671.ts` (`01`); результат `reading_verdict` (`PASS`, `FAIL`, `NOT_EVALUATED`) — подсказка, решение остаётся за подписывающим.
7. **Калибровка приборов.** `instrument_id` должен присутствовать в последнем слепке `[CTR-07]` с `calibration_due_date >= current_date` (`Europe/Nicosia`), иначе `INSTRUMENT_NOT_CALIBRATED`.
8. **Блокирующий пункт** (`is_blocking = TRUE`): закрытие вехи без него невозможно; снять блокировку («пропустить») нельзя.
9. **Повторяющиеся пункты** (`is_repeating = TRUE`, измерения по каждой цепи): подписывающий создаёт экземпляры пункта с `subject_ref` (метка цепи или комнаты).
10. **Провал пункта.** `FAILED` по любому пункту `milestone_checklist` переводит запуск в `FAILED` и открывает переделку (`QA_VERDICT = REWORK` по связанным задачам с `failed_checklist_item_key`).
11. **Холд.** Закрытие `milestone_checklist` (`PASSED`) устанавливает `milestone_passed_at` — единственный сигнал `Node 2` для снятия холда (`§15`).

### 10.2. Состояния запуска

| Из | Событие | Guard | В |
| :--- | :--- | :--- | :--- |
| — | Создание запуска | Шаблон активен | `OPEN` |
| `OPEN` | `TASK_SUBMIT` (для `DOD`) | Все пункты `DONE` | `PASSED` |
| `OPEN` | `MILESTONE_SIGN` (`MILESTONE`) | Все блокирующие пункты `DONE`, видео зарегистрированы, но часть блокирующих видео ещё не `R2_COMPLETE` | `SIGNED_MEDIA_PENDING` |
| `OPEN`, `SIGNED_MEDIA_PENDING` | `MILESTONE_SIGN` / дозагрузка | Все блокирующие пункты `DONE`, все блокирующие видео `R2_COMPLETE` | `PASSED` (`milestone_passed_at` = серверное время) |
| `OPEN` | Пункт `FAILED` | — | `FAILED` |
| `PASSED`, `FAILED` | Блокировка | — | неизменяем (`locked_at`) |

---

## 11. Шаблоны чек-листов по 6 этапам и предзаливочный водораздел `First Fix`

Обозначения доказательств: `PHOTO(n)` — не менее `n` снимков нативной камерой смартфона с клиентским ресайзом `2048–2560 px` (`0.5x`-capable; минимум `1280x720` `MIN_PHOTO_RESOLUTION_FLOOR`); `VIDEO` — видеозапись (до `90` секунд); `READING(unit)` — показание поверенного прибора с `instrument_id`; `—` — только отметка. Подпись `Контура Б`: `EE` — инженер, `SUP` — `SUPERVISOR`.

**Двухступенчатый предзаливочный водораздел `First Fix` (`STAGE_1_BOXES` / `STAGE_2_CONTAINMENT` до штукатурки и стяжки):**
Приёмка `milestone_checklist` на черновых этапах перед заходом штукатуров и стяжечников разделена на **визуальный контур (`Visual Gate`)** и **физико-инструментальный водораздел (`pre_cover_verification_mode`)**, проставляющий юридический штамп `pre_cover_verified_at`:
1. **`'PRE_COVER_CONTINUITY_IR'`** (замуровываемые кабели или нагревательные маты `UFH`): обязательный фото-протокол поверенного прибора с записью непрерывности ($\Omega$) и сопротивления изоляции ($\text{M}\Omega$).
2. **`'PRE_COVER_CONDUIT_ROPE_AND_CAPS'`** (пустые гофры/трубы до `STAGE_3_CABLING`): обязательная физическая проверка + гео-фото `2048–2560 px`, подтверждающие три булевых гейта на `task_checklist_runs`:
   - `bore_passability_verified = TRUE` — полная проходимость канала проверена кондуктором/калибром по всей длине;
   - **`draw_rope_left_in_place = TRUE`** — **протяжной шнур (draw rope / pull cord) оставлен заведённым внутри трубы и надёжно закреплён с обоих концов**;
   - `end_caps_sealed = TRUE` — на все торцы труб и коробок установлены защитные заглушки.
3. **Автоматическая презумпция `CLIENT_RECOVERY`:** любая смятая труба или перебитый/замурованный протяжной шнур, обнаруженные на `STAGE_3_CABLING` после штампа `pre_cover_verified_at`, автоматически квалифицируются как доказанное повреждение третьими лицами (`PRE_EXISTING_DEFECT -> THIRD_PARTY_DAMAGE -> CLIENT_RECOVERY`) без удержаний с электромонтажника.

### 11.1. `STAGE_1_BOXES` — подрозетники, посты, корпуса

Шаблон `DOD_S1_BOXES_V1` (`Контур А`, `applies_to`: наборные подрозетники `38+10` с `EXT_RING_10MM`, посты, корпуса `DB`/`LOCAL_ENCLOSURE`):

| № | `item_key` | Пункт (`ru` / `BS 7671 English`) | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `DRAWING_SYNC_CHECK` | Проверены актуальные изменения чертежа и привязка на месте: мебель, высоты, проёмы | — (гейт по `SPEC_CHANGE_ALERT`) | да |
| 2 | `BOX_ON_LASER_AXIS` | Выставлено по лазеру на рамки; оси совпадают с картой высот / `Set out on laser axis` | `PHOTO(1)` с лазерной линией и рулеткой | да |
| 3 | `BOX_TOP_HEIGHT` | Высота по верхнему краю `TOP_OF_BOX_FFL` соответствует `z_top_m` / `Top of box height as per height map` | `PHOTO(1)` с видимой отметкой, `READING(mm)` необязательно | да |
| 4 | `BOX_FIXED_RINGS` | Жёсткая фиксация; глубина набора и `EXT_RING_10MM` по паспорту узла / `Rigidly fixed, depth and extension rings per node card` | — | да |
| 5 | `BOX_ENTRIES_CLEAN` | Вводы труб открыты и защищены от штукатурки, корпуса целы / `Entries open and protected, backboxes intact` | `PHOTO(1)` | да |

Варианты: `DOD_S1_DB_NICHE_V1` заменяет пункты 3–5 пунктами `NICHE_SIZE_CHECK` (ниша по габаритам щита, `PHOTO(1)` с рулеткой), `NICHE_PIPE_ENTRIES` (вводы труб, `PHOTO(1)`), `NICHE_LEVEL` (отвес/уровень).

Шаблон `Контур Б` — веха `LASER_AFTER_PLASTER` (`MS_S1_LASER_AFTER_PLASTER_V1`), подпись `SUP` (допускается `EE`), охват: комната, `stage = STAGE_1_BOXES`:

| № | `item_key` | Проверка | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `AXIS_MATCH_LASER` | Совпадение осей с лазерной разметкой после штукатурки | `PHOTO(1)` с лазерной линией | да |
| 2 | `EDGE_FLUSH_WALL_PLANE` | Вылет кромок коробок в плоскости стены (нет завала, нет углубления) | `PHOTO(1)` на каждую проверенную точку выборки | да |
| 3 | `BOX_INTEGRITY` | Целостность корпусов и кабелей, нет сколов штукатуров | `PHOTO(1)` | да |
| 4 | `TOP_OF_BOX_MEASURED` | Контрольный замер `TOP_OF_BOX_FFL` лазерным дальномером (выборка) | `READING(mm)`, `acceptance_rule_key = HEIGHT_TOLERANCE_TOP_OF_BOX` | да |

Эффект: пока веха не `PASSED`, холд `HELD` по задачам `STAGE_1_BOXES` комнаты не снимается; `FAILED` по пункту 2 даёт структурированную причину `failed_checklist_item_key = EDGE_FLUSH_WALL_PLANE` для сквозной аналитики качества.

### 11.2. `STAGE_2_CONTAINMENT` — гофра, лотки, трассы, гильзы

Шаблон `DOD_S2_CONTAINMENT_V1` (красная гибкая гофра — пол/стяжка, синяя — потолок, `Cable Trays`, `Trunking`, гильзы стояков, сверление `<= 32 mm`):

| № | `item_key` | Пункт | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `DRAWING_SYNC_CHECK` | Проверены актуальные изменения чертежа и привязка на месте: мебель, высоты, проёмы | — | да |
| 2 | `ROUTE_COLOR_LAYER` | Трасса, слой и цвет соответствуют `Node X-Ray`: красная — пол/стяжка, синяя — потолок; диаметр и число труб по листу | `PHOTO(2)` | да |
| 3 | `FIXING_AND_RADII` | Крепление с проектным шагом, радиусы без заломов, стыки закрыты, протяжной зонд заведён | `PHOTO(1)` | да |
| 4 | `TRAY_DIVIDER_FILL` | Лотки и короба: крепёж, перегородка `Divider` при `Band I / Band II`, заполнение в норме (для задач лотков) | `PHOTO(1)` | нет |
| 5 | `PENETRATIONS_SLEEVED` | Проходы через перекрытия: гильза стояка или сверление `<= 32 mm`, уплотнение, маркировка; зависимый проём имеет `BUILDER_HOLE_READY` | `PHOTO(1)` | нет |

Шаблон `Контур Б` — веха `PRE_CLOSE_CONTAINMENT` (`MS_S2_PRE_CLOSE_V1`), подпись `SUP`, охват: комната до стяжки/зашивки:

| № | `item_key` | Проверка | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `ROUTE_VS_XRAY_WALK` | Обход комнаты: фактическая трасса соответствует `Node X-Ray` | `VIDEO` | да |
| 2 | `ASBUILT_PHOTO_COVERAGE` | `As-Built Photo Gate`: по каждой активной трубе есть снимок (§4.2) | система проверяет по `media` | да |
| 3 | `PULL_CORD_PASS` | Водораздел `PRE_COVER_CONDUIT_ROPE_AND_CAPS`: проходимость калибром (`bore_passability_verified = TRUE`), **протяжной шнур оставлен внутри трубы и закреплён с обоих концов (`draw_rope_left_in_place = TRUE`)**, торцы закрыты заглушками (`end_caps_sealed = TRUE`) | `PHOTO(2)` (`2048–2560 px`, `0.5x`/крупный план узлов крепления шнура и заглушек) -> ставит `pre_cover_verified_at` | да |
| 4 | `OPENINGS_READY` | Все зависимые проёмы `BUILDER_HOLE_READY` / `ACCEPTED_AS_IS` | система проверяет | да |

Дополнительная веха для комнат с тёплым полом `UFH_PRE_SCREED` (`MS_S2_UFH_PRE_SCREED_V1`), подпись `EE`, **блокирующий приборный и видео-шлюз перед стяжкой**:

| № | `item_key` | Проверка | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `UFH_LAYOUT_VIDEO` | Видеофиксация раскладки греющего кабеля/мата и трубы датчика | `VIDEO` | да |
| 2 | `UFH_RESISTANCE_PRE` | Сопротивление греющей части до стяжки | `READING(ohm)`, `acceptance_rule_key = UFH_RESISTANCE_VS_NAMEPLATE`; видео дисплея прибора | да |
| 3 | `UFH_INSULATION_PRE` | Сопротивление изоляции до стяжки | `READING(mohm)`, `acceptance_rule_key = IR_MIN_MOHM`; видео дисплея | да |
| 4 | `UFH_SENSOR_CONTINUITY` | Целостность цепи датчика, труба датчика проходима | `READING(ohm)` | да |

Эффект: пока `UFH_PRE_SCREED` не `PASSED`, веха `PRE_CLOSE_CONTAINMENT` для этой комнаты не может быть подписана; разрешение на стяжку выдаётся только после обоих статусов `PASSED`.

### 11.3. `STAGE_3_CABLING` — протяжка кабелей и шин

Шаблон `DOD_S3_CABLING_V1`:

| № | `item_key` | Пункт | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `DRAWING_SYNC_CHECK` | Проверены актуальные изменения чертежа и привязка на месте: мебель, высоты, проёмы | — | да |
| 2 | `PULL_LIST_COMPLETE` | Все жилы задачи в pull-листах труб переведены в `PULLED`; покинутые жилы не протягивались | система сверяет с `conduit_pull_items` | да |
| 3 | `ENDS_MARKED` | Маркировка обоих концов выполнена по кабельному журналу | `PHOTO(1)` (обязательный триггер) | да |
| 4 | `SLACK_AND_FIXING` | Технологический запас у коробок и щита, кабель без заломов, закреплён | `PHOTO(1)` | да |
| 5 | `ENDS_PROTECTED` | Свободные концы изолированы и защищены от строителей | — | нет |

Шаблон `Контур Б` — веха `DEAD_TEST` (`MS_S3_DEAD_TEST_V1`), подпись `EE`, **блокирующий приборный и видео-шлюз**:

| № | `item_key` | Проверка | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `CONTINUITY_CPC` | Непрерывность защитных проводников (`CPC`) и колец | `READING(ohm)` (`is_repeating`, `subject_ref` — цепь), видео дисплея | да |
| 2 | `IR_DEAD` | Сопротивление изоляции цепей (`Dead Test`) | `READING(mohm)`, `acceptance_rule_key = IR_MIN_MOHM`, видео дисплея | да |
| 3 | `POLARITY_DEAD` | Полярность подключений | отметка + `PHOTO(1)` | да |
| 4 | `PRESCREED_PULL_COMPLETE` | Все жилы `VERIFIED` в pull-листах веха-охвата | система проверяет | да |

Вторая веха этапа — `UFH_POST_SCREED` (`MS_S3_UFH_POST_SCREED_V1`), подпись `EE`, после стяжки:

| № | `item_key` | Проверка | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `UFH_RESISTANCE_POST` | Сопротивление греющей части после стяжки | `READING(ohm)`, сравнение с `UFH_RESISTANCE_PRE` (`acceptance_rule_key = UFH_POST_VS_PRE`), видео дисплея | да |
| 2 | `UFH_INSULATION_POST` | Сопротивление изоляции после стяжки | `READING(mohm)`, `IR_MIN_MOHM`, видео дисплея | да |
| 3 | `UFH_SCREED_VISUAL` | Целостность выводов и отсутствие повреждений после стяжки | `PHOTO(1)` | да |

Эффект: холд по задачам `STAGE_3_CABLING` снимается только после `DEAD_TEST = PASSED`; для комнат с `UFH` — и после `UFH_POST_SCREED = PASSED`.

### 11.4. `STAGE_4_DB_ENCLOSURES` — щиты, шкафы `LED Drivers`, `LOCAL_ENCLOSURE`

Шаблон `DOD_S4_DB_V1`:

| № | `item_key` | Пункт | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `DRAWING_SYNC_CHECK` | Проверены актуальные изменения чертежа и привязка на месте: мебель, высоты, проёмы | — | да |
| 2 | `TERMINATION_ALL_ENDS` | Терминация и оконцевание всех жил, момент затяжки клемм соблюдён | `PHOTO(2)` | да |
| 3 | `GROUP_LABELING` | Маркировка групп и аппаратов; однолинейная схема размещена | `PHOTO(1)` | да |
| 4 | `NEAT_LAYOUT_ENCLOSURE` | Аккуратная укладка, вводы, крышка и степень защиты корпуса | `PHOTO(1)` | нет |
| 5 | `ALL_DEVICES_CONNECTED` | Подключены все аппараты по однолинейной схеме | — (незакрытый пункт -> `TASK_BLOCK` при отсутствии поставки) | да |

Вариант `DOD_S4_LED_CABINET_V1`: пункт 5 заменяется `DRIVER_LOAD_HEADROOM` (запас `2500 bps` по нагрузке драйвера) с `PHOTO(1)` шильдика; вариант `DOD_S4_LOCAL_ENCLOSURE_V1`: пункт 5 заменяется `DIN_RAIL_TERMINALS` (рейка/клеммник, `PHOTO(1)`).

Шаблон `Контур Б` — веха `DB_ELECTRICAL_TEST` (`MS_S4_DB_ACCEPTANCE_V1`), подпись `EE`, **блокирующий приборный шлюз, допуск к подаче напряжения**:

| № | `item_key` | Проверка | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `TORQUE_RECHECK` | Протяжка клемм контрольным моментом | `READING(Nm)` необязательно, `PHOTO(1)` | да |
| 2 | `IR_BOARD` | Сопротивление изоляции шин и цепей щита | `READING(mohm)`, `IR_MIN_MOHM`, видео дисплея | да |
| 3 | `EARTH_LOOP_READING` | Контур/петля «фаза — защитный проводник» | `READING(ohm)` (`Zs`), видео дисплея | да |
| 4 | `FUNCTION_UNDER_LOAD` | Функциональный тест под нагрузкой | `VIDEO` | да |
| 5 | `SPECIAL_*` | Спецпункты `EE` (до двух), например `VOLTAGE_RELAY_SETPOINT` | по пункту | да |

### 11.5. `STAGE_5_SECOND_FIX` — механизмы, светильники, `LED`, приборы

Шаблон `DOD_S5_ACCESSORIES_V1`:

| № | `item_key` | Пункт | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `DRAWING_SYNC_CHECK` | Проверены актуальные изменения чертежа и привязка на месте: мебель, высоты, проёмы | — | да |
| 2 | `PLACEMENT_HEIGHT_MATCH` | Механизмы и светильники по `Node X-Ray` и карте высот; рамки без зазоров и перекосов | `PHOTO(1)` | да |
| 3 | `TERMINALS_PER_CARD` | Подключение по карточке клемм `Node X-Ray`: цвета жил `BS 7671`, защитный проводник подключён | `PHOTO(1)` до установки механизма | да |
| 4 | `FUNCTION_CHECK` | Функция включения/регулировки проверена (диммер, `Shelly`, датчик) | `VIDEO` или отметка | нет |

Вариант `DOD_S5_LED_STRIP_V1`: добавляется пункт 5 `STRIP_SOLDER_POLARITY_DRIVER` (пайка/коннекторы, полярность, драйвер на том же этаже, двусторонняя запитка при длине `> 5.0 m`), `PHOTO(2)`.

Шаблон `Контур Б` — веха `FINAL_HANDOVER` (`MS_S5_FINAL_HANDOVER_V1`), подпись `SUP`:

| № | `item_key` | Проверка | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `ROOM_WALKTHROUGH` | Обход комнаты: все механизмы установлены, нет повреждений | `PHOTO(2)` | да |
| 2 | `FUNCTION_SAMPLE` | Выборочная функциональная проверка | `VIDEO` | да |
| 3 | `NO_OPEN_DEFECTS` | Нет открытых `pre_existing_defects` и `rework_orders` по комнате | система проверяет | да |
| 4 | `CLEAN_HANDOVER_STATE` | Рабочее место очищено | `PHOTO(1)` | нет |

### 11.6. `STAGE_6_TESTING_EAC` — испытания и пакет `EAC`

Шаблон `DOD_S6_TESTING_V1` (исполнитель — `EE` либо `AE` с допуском):

| № | `item_key` | Пункт | Доказательство | Блок |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `DRAWING_SYNC_CHECK` | Проверены актуальные изменения чертежа и привязка на месте: мебель, высоты, проёмы | — | да |
| 2 | `INSTRUMENTS_CALIBRATED` | Использованные приборы выбраны из активных, калибровка действительна | `instrument_id` каждого прибора | да |
| 3 | `ADDRESSING_DONE` | Адресация `DALI` (`<= 64` адресов), `KNX`, `Shelly` выполнена, перечень адресов внесён | `PHOTO(1)` перечня | да |
| 4 | `KEY_TESTS_VIDEO` | Ключевые испытания засняты на видео | `VIDEO` | да |
| 5 | `READINGS_ENTERED` | Показания по цепям внесены в протокол | система сверяет с `Контуром Б` | да |

Шаблон `Контур Б` — вехи `LIVE_TEST` и `EAC_PROTOCOL_PACK` (`MS_S6_EAC_PACK_V1`), подпись `EE`, контр-подпись `SUP` для `EAC_PROTOCOL_PACK`, **все пункты блокирующие**:

| № | `item_key` | Проверка | Доказательство |
| :--- | :--- | :--- | :--- |
| 1 | `DEAD_TEST_ALL_CIRCUITS` | Полные `Dead Tests`: непрерывность, изоляция, полярность по каждой цепи (`is_repeating`) | `READING(ohm / mohm)` + видео дисплея |
| 2 | `ZS_EARTH_FAULT_LOOP` | Петля «фаза — земля» по каждой цепи | `READING(ohm)` + видео |
| 3 | `RCD_TRIP_TIME` | Время срабатывания `RCD` | `READING(ms)` + видео |
| 4 | `EARTH_ELECTRODE_RESISTANCE` | Сопротивление заземляющего электрода (профиль `TT` по `CY_BS7671`) | `READING(ohm)` + видео |
| 5 | `PHASE_ROTATION_POLARITY_LIVE` | Чередование фаз и полярность под напряжением | отметка + `PHOTO(1)` |
| 6 | `PROTOCOL_PACK_COMPLETE` | Протоколы по всем цепям сформированы для инженера `ETEK` и подачи в `EAC` (`Electrical Installation Certificate` данные) | система проверяет полноту |
| 7 | `EAC_FIRST_TIME_PASS_RECORD` | Результат инспекции `EAC` внесён (`passed_first_time`, замечания) | отметка |

Эффект: `EAC_PROTOCOL_PACK = PASSED` — условие снятия холда по задачам `STAGE_6_TESTING_EAC` и вход для `[CTR-04]`; сведения `passed_first_time` используются `Node 3` для бонуса качества `EE`.

### 11.7. Реестр шаблонов

| `template_key` | `kind` | `stage` | Подпись | Блокирующие шлюзы |
| :--- | :--- | :--- | :--- | :--- |
| `DOD_S1_BOXES_V1`, `DOD_S1_DB_NICHE_V1` | `DOD` | `STAGE_1_BOXES` | исполнитель | — |
| `MS_S1_LASER_AFTER_PLASTER_V1` | `MILESTONE` | `STAGE_1_BOXES` | `SUP` / `EE` | лазерный контроль после штукатурки |
| `DOD_S2_CONTAINMENT_V1` | `DOD` | `STAGE_2_CONTAINMENT` | исполнитель | — |
| `MS_S2_PRE_CLOSE_V1` | `MILESTONE` | `STAGE_2_CONTAINMENT` | `SUP` | `As-Built Photo Gate`, обход видео |
| `MS_S2_UFH_PRE_SCREED_V1` | `MILESTONE` | `STAGE_2_CONTAINMENT` | `EE` | `UFH_PRE_SCREED` |
| `DOD_S3_CABLING_V1` | `DOD` | `STAGE_3_CABLING` | исполнитель | — |
| `MS_S3_DEAD_TEST_V1` | `MILESTONE` | `STAGE_3_CABLING` | `EE` | `DEAD_TEST` |
| `MS_S3_UFH_POST_SCREED_V1` | `MILESTONE` | `STAGE_3_CABLING` | `EE` | `UFH_POST_SCREED` |
| `DOD_S4_DB_V1`, `DOD_S4_LED_CABINET_V1`, `DOD_S4_LOCAL_ENCLOSURE_V1` | `DOD` | `STAGE_4_DB_ENCLOSURES` | исполнитель | — |
| `MS_S4_DB_ACCEPTANCE_V1` | `MILESTONE` | `STAGE_4_DB_ENCLOSURES` | `EE` | `DB_ELECTRICAL_TEST` |
| `DOD_S5_ACCESSORIES_V1`, `DOD_S5_LED_STRIP_V1` | `DOD` | `STAGE_5_SECOND_FIX` | исполнитель | — |
| `MS_S5_FINAL_HANDOVER_V1` | `MILESTONE` | `STAGE_5_SECOND_FIX` | `SUP` | `FINAL_HANDOVER` |
| `DOD_S6_TESTING_V1` | `DOD` | `STAGE_6_TESTING_EAC` | исполнитель | — |
| `MS_S6_EAC_PACK_V1` | `MILESTONE` | `STAGE_6_TESTING_EAC` | `EE` + `SUP` | `LIVE_TEST`, `EAC_PROTOCOL_PACK` |

Коды шлюзов `gate_code`: `LASER_AFTER_PLASTER`, `PRE_CLOSE_CONTAINMENT`, `UFH_PRE_SCREED`, `DEAD_TEST`, `UFH_POST_SCREED`, `DB_ELECTRICAL_TEST`, `FINAL_HANDOVER`, `LIVE_TEST`, `EAC_PROTOCOL_PACK`.

### 11.8. Экран `dod_checklist` (Контур А) — единый экран

`dod_checklist` помещается на **одном экране** без прокрутки по пунктам шаблона (`3–5` строк): список пунктов с крупными переключателями, у каждого пункта с триггером — значок камеры/видео и счётчик загруженных кадров; внизу — одна кнопка «Сдать задачу», активная только при всех `DONE`. Пункт №1 сверху всегда. Спецпункты `EE` / `SUPERVISOR` выделены меткой. Для пунктов со статусом `requires_photo` нажатие открывает встроенную камеру (§17), возврат на экран выполняется автоматически после кадра.

---

## 12. Трёхстатусный QA-вердикт и фокус удалённой очереди на `Points of No Return`

Приёмку задач выполняет `SUPERVISOR` / `EE` / `DIRECTOR` (очередь `QA` в `ENGINEERING_VIEW`). Чтобы исключить микроменеджмент рутинных промежуточных операций, **удалённая очередь проверки (`qa_queue_v`) фильтруется строго по точкам невозврата (`is_point_of_no_return = TRUE`: замуровываемые коробки/трассы `First Fix` со шнуром и заглушками, расключение `DB`, приборные шлюзы `DEAD_TEST` / `UFH_PRE_SCREED` / `STAGE_6_TESTING_EAC`) и пакетам претензий `CLAIM_CANDIDATE`**, где чёткость снимков `2048–2560 px` (`0.5x` общие планы + читаемые номиналы автоматов, наконечники жил и дисплеи `Megger/Fluke`) позволяет закрывать вехи удалённо. Вердикт ставится человеком; автоматического вердикта и таймеров автоприёмки нет (`[INV-06]`).

### 12.1. Вердикты

| Вердикт | Смысл | Эффект на задачу | Эффект на смежные узлы |
| :--- | :--- | :--- | :--- |
| `APPROVED` | Работа принята | `SUBMITTED -> ACCEPTED` | Принятый объём входит в `[CTR-04].accepted[]`; холд снимается только вехой (§15) |
| `NEED_INSPECTION` | Доказательств недостаточно: снимок нечитаем или сомнителен | `SUBMITTED -> NEED_INSPECTION` | Начисления и санкции по задаче на паузе до личного осмотра `SUPERVISOR` на объекте |
| `REWORK` | Дефект подтверждён | `SUBMITTED -> REWORK` | Создаётся `rework_orders` (§16) с обязательным `failed_checklist_item_key` |

### 12.2. `photo_quality_score`

Шкала `1..5`, выставляется `SUPERVISOR` по доказательствам задачи (поле `qa_verdicts.photo_quality_score`; по отдельному кадру — `task_media_assets.photo_quality_score`).

| Оценка | Смысл | Допустимые вердикты |
| :---: | :--- | :--- |
| `5` | Резкий кадр, пункт чек-листа полностью читается | `APPROVED`, `REWORK` |
| `4` | Читается, мелкие недочёты кадра | `APPROVED`, `REWORK` |
| `3` | Читается с усилием, достаточно для решения | `APPROVED`, `REWORK` |
| `2` | Сомнительно: часть узла не видна, нет масштаба | только `NEED_INSPECTION` или `REWORK` |
| `1` | Нечитаемо | только `NEED_INSPECTION` |

Оценка `<= 2` исключает `APPROVED` по фото (`CHECK`-ограничение `qa_verdicts_quality_gate`); принять работу можно после осмотра на месте (`review_basis = ON_SITE_INSPECTION`).

### 12.3. `NEED_INSPECTION`: выезд супервайзера

1. Вердикт задаёт `inspection_due_at` (срок визита — метка для напоминаний, не триггер состояния).
2. На объекте `SUPERVISOR` снимает контрольные кадры встроенной камерой в статусе `ON_SHIFT` (`purpose = INSPECTION_VISIT`, GPS-метаданные входят в снимок) и ставит новый вердикт `review_basis = ON_SITE_INSPECTION`: `APPROVED` или `REWORK`.
3. Время визита учитывается `Node 3` в `itr_time_entries` по артефакту `verdict_id` (контракт часов — `03`; `Node 2` публикует `verdict_id`, `inspection_completed_at`).
4. Задача остаётся в статусе `NEED_INSPECTION` бессрочно до решения человека.

### 12.4. `verification_sla`: только сигнал

`field_tasks.verification_sla_due_at = submitted_at_server + verification_sla_minutes`. Представление `qa_queue_v` показывает `sla_state`: `ON_TIME`, `DUE_SOON` (осталось менее четверти срока), `OVERDUE_ALERT`. `OVERDUE_ALERT` — оповещение `SUPERVISOR` и `DIRECTOR`; **статус задачи и объём не меняются**, `APPROVED` автоматически не ставится. Просрочка учитывается `Node 3` как метрика добросовестности (`itr_quality_bonus`).

Правило `DEFERRED_MEDIA_PENDING`: пока обязательные для задачи медиа не достигли `R2_COMPLETE`, задача находится в очереди `QA` с флагом `submit_media_state = DEFERRED_MEDIA_PENDING`; вердикт `APPROVED` по фото невозможен (триггер `trg_qa_verdicts_media_gate`), доступны `NEED_INSPECTION`, `REWORK` и `APPROVED` с `review_basis = ON_SITE_INSPECTION`. Когда все обязательные медиа достигают `R2_COMPLETE`, флаг становится `COMPLETE`.

### 12.5. Хук `escaped_qa_defect`

Дефект, вскрывшийся после вердикта `APPROVED`, фиксируется как пропущенный приёмкой дефект. Хук записи:

| Поле `rework_orders` | Значение |
| :--- | :--- |
| `discovery_context` | `DAILY_REVIEW`, `SAME_STAGE_MILESTONE`, `LATER_STAGE_WORK`, `STAGE_6_TESTING`, `EAC_INSPECTION`, `CLIENT_HANDOVER` |
| `escaped_qa_defect` | `TRUE` (устанавливает триггер) при `discovery_context IN (LATER_STAGE_WORK, STAGE_6_TESTING, EAC_INSPECTION, CLIENT_HANDOVER)` и наличии предшествующего `qa_verdicts.verdict = APPROVED` по задаче |
| `escaped_verdict_id`, `escaped_reviewer_employee_id` | Вердикт и рецензент, давшие `APPROVED` |

Дефект, найденный на вехе своего же этапа (`SAME_STAGE_MILESTONE`), считается штатной работой второго контура и признаком пропущенного брака не является. Слепок `[CTR-04]` передаёт список `escaped_qa_defects[{rework_id, verdict_id, reviewer_employee_id, discovery_context}]` как дополнительный необязательный ключ полезной нагрузки (`snapshot_schema_version = 1`); `Node 3` использует его для критерия `escaped_qa_defect = 0` бонуса `SUPERVISOR`.

---

## 13. Проекции `WORKER_VIEW` и `ENGINEERING_VIEW`, маскирование норм

### 13.1. Принцип

Проекции — раздельные `SQL`-представления с `security_invoker = true`; фильтрацию строк делает `RLS` базовых таблиц. Плановые нормы (`norm_minutes_tenths`) вынесены из `field_tasks` в отдельную таблицу `field_norm_values`, поэтому маскирование выполняется политикой `RLS`, а не скрытием колонки на клиенте: при `mask_norms_in_field_app = TRUE` запрос исполнителя возвращает `0 rows` для норм.

| Проекция | Роли | Содержимое | Денежные поля |
| :--- | :--- | :--- | :--- |
| `WORKER_VIEW` | `Apr`, `EM`, `E`, `AE` | Назначенные задачи, комнаты, `dod_checklist`, `Node X-Ray`, pull-листы, дефекты, `VO`, оповещения, свой табель, свои замеры | Нет |
| `ENGINEERING_VIEW` | `EE`, `SUPERVISOR`, `DIRECTOR` | Объёмы, спецификации, `norm_minutes_tenths`, `Контур А`/`Контур Б`, вердикты, очередь `QA`, `rework_advisor` (ранги/часы/флаги), сверка замеров норм | **Ноль** `*_cents` |

### 13.2. Режим `seeded_norm_validation` (`mask_norms_in_field_app = TRUE`)

| Скрыто для `WORKER_VIEW` | Остаётся видимым |
| :--- | :--- |
| Плановые `norm_minutes_tenths` задач, переделок, `VO`, восстановлений; любые «нормо-часы» | Назначенные задачи, комнаты, высоты, `Node X-Ray`, pull-листы |
| Любые виджеты `€` (в `Node 2` денег нет; доступ к `payslip` определяется `03`) | `dod_checklist`, фото, статусы вердиктов, `REWORK` с причиной |
| Прогресс «выработка против нормы» и сравнения с плановым временем | Собственные часы табеля и таймер замера (только прошедшее время, без нормы) |

Флаг `mask_norms_in_field_app` задаётся `DIRECTOR` в `field_runtime_settings` (начальное значение из `rules_snapshot.norms_masking_default`). Дополнительно плановая норма **всегда скрыта** в `WORKER_VIEW` для любой задачи со статусом зрелости `norm_maturity_status = 'SHADOW_RUN'` (даже когда `mask_norms_in_field_app = FALSE` для проверенных норм `'LIVE_VALIDATED'`). Все рабочие ведут полный учёт задач, чек-листов и фото независимо от режима.

### 13.3. Zero-cents гарантия

1. В DDL `Node 2` нет колонок `*_cents`; статическая проверка `arch-lint` запрещает `*_cents` и знак валюты в `DTO` и `view-models` полевого клиента.
2. `ENGINEERING_VIEW` публикует нормы (`norm_minutes_tenths`) и часы, но не суммы; панель `rework_advisor` для `SUPERVISOR` содержит ранги, часы и флаги, строка с ключом `cents` в `advisor_panel` запрещена `CHECK`-ограничением (§21).
3. Тест `pglite` под `SET LOCAL ROLE authenticated`: для `Apr`/`EM`/`E`/`AE` запрос к `field_norm_values` при `mask = TRUE` возвращает `0 rows`; для `ESTIMATOR` и `ACCOUNTANT` — `0 rows` по всем таблицам узла.

---

## 14. Согласованные замеры норм: `norm_benchmark_sessions`

Стартовые нормы (`seeded_norm_minutes_tenths`) задаются директором вручную и проверяются на реальных объектах. Проверка выполняется **явным таймером `Start / Pause / Stop` по предварительной договорённости между директором и конкретным исполнителем**, только на согласованном чистом объёме. Сплошного посекундного хронометража ежедневных задач и анализа «смешанных смен» нет.

### 14.1. Правила

| Правило | Содержание |
| :--- | :--- |
| Согласование | Сессию предлагает `DIRECTOR` (`agreed_by_director_id`), выбирая исполнителя, задачу и согласованный чистый объём `agreed_qty_milli`; исполнитель подтверждает в приложении (`BENCHMARK_CONFIRM`, `worker_confirmed_at`). До подтверждения таймер недоступен |
| Срок договорённости | `agreement_valid_until = proposed_at + benchmark_agreement_ttl_hours`; по истечении `EXPIRED` |
| Старт | Только по `AGREED`-сессии, только на назначенной исполнителю задаче `IN_PROGRESS` |
| Одновременность | У сотрудника не более одной сессии в статусах `RUNNING` / `PAUSED` (частичный уникальный индекс) |
| Чистый объём | На `STOP` исполнитель вводит `executed_qty_milli` и подтверждает `volume_clean_confirmed`; при `FALSE` или расхождении объёма с согласованным сессия `DISCARDED` |
| Интервалы | Хранятся как массив `{started_at_device, ended_at_device}`; `measured_active_ms` — сумма интервалов, не более длительности между первым стартом и стопом |
| Результат | `measured_minutes_tenths = (measured_active_ms + 3000) / 6000` (целочисленное округление до десятой минуты) |
| Видимость | Исполнитель видит собственный таймер и прошедшее время; сравнение с плановой нормой видят только роли `ENGINEERING_VIEW` (`norm_benchmark_comparison_v`) |
| Влияние на оплату | Нет: сессия не меняет начисления; результат — аналитический вход `Node 3` (`[CTR-04].benchmark_sessions`, дополнительный ключ) для сверки `seeded_norm_minutes` и эталонов |
| ИИ | Не участвует; изменение стартовой нормы в каталоге выполняет `DIRECTOR` в `Node 1` |

### 14.2. FSM `norm_benchmark_sessions.state`

| Из | Событие | Guard | В | Кто |
| :--- | :--- | :--- | :--- | :--- |
| — | Предложение | `agreed_by_director_id`, `agreed_qty_milli > 0` | `PROPOSED` | `DIRECTOR` |
| `PROPOSED` | `BENCHMARK_CONFIRM` | Исполнитель = адресат | `AGREED` | Исполнитель |
| `PROPOSED`, `AGREED` | Срок `agreement_valid_until` истёк | — | `EXPIRED` | Система |
| `AGREED` | `BENCHMARK_START` | Нет другой активной сессии, задача `IN_PROGRESS` | `RUNNING` | Исполнитель |
| `RUNNING` | `BENCHMARK_PAUSE` | — | `PAUSED` | Исполнитель |
| `PAUSED` | `BENCHMARK_RESUME` | — | `RUNNING` | Исполнитель |
| `RUNNING`, `PAUSED` | `BENCHMARK_STOP` | `executed_qty_milli` введён | `STOPPED` | Исполнитель |
| `STOPPED` | Валидация | `volume_clean_confirmed = TRUE`, `executed_qty_milli = agreed_qty_milli` | `VALIDATED` | `SUPERVISOR`, `DIRECTOR` |
| `STOPPED` | Отказ | Объём не чистый, `reason` | `DISCARDED` | `SUPERVISOR`, `DIRECTOR` |
| `AGREED`, `RUNNING`, `PAUSED` | Отзыв `DIRECTOR` | `reason` | `CANCELLED` | `DIRECTOR` |

---

## 15. Интерфейс холда и `escrow` с `Node 3`

`Node 2` не считает суммы и не снимает холд. Он публикует два факта: приёмку (`qa_verdicts`) и вехи (`task_checklist_runs.milestone_passed_at`). Все проценты холда (`escrow_hold`), `AVAILABLE` / `HELD`, транзакции `HOLD_RELEASE` и `escrow_hold_bps` (по `installation_stage` с переопределением по `task_origin_kind`) принадлежат `03` и `Rules Engine`.

### 15.1. Статус шлюза

Функция `node2.escrow_gate_status(task_id)` и поле `escrow_gate_status` в `[CTR-04].accepted[]`:

| `escrow_gate_status` | Условие |
| :--- | :--- |
| `NO_GATE` | У задачи нет `milestone_template_key` |
| `GATE_PENDING` | Есть веха, и по ней ещё нет `PASSED`, либо задача не `ACCEPTED` |
| `GATE_PASSED` | Задача `ACCEPTED` (последний вердикт `APPROVED`) и все покрывающие вехи `PASSED` (`milestone_passed_at IS NOT NULL`) |
| `GATE_FAILED` | Покрывающая веха `FAILED` или по задаче открыта переделка |

### 15.2. Передача факта вехи

`milestone_passed_at` — серверное время применения последней подтверждающей мутации (`MILESTONE_SIGN` или дозагрузка блокирующего видео). Слепок `[CTR-04]` содержит `accepted[{task_id, qa_verdict, accepted_norm_minutes_tenths, crew_splits[], escrow_gate_status, milestone_passed_at}]`. `Node 3` по `GATE_PASSED` формирует разблокировку; повторная переделка после `GATE_PASSED` создаёт `GATE_FAILED` и новый слепок с `supersedes_snapshot_id`.

`accepted_norm_minutes_tenths = prorate(seeded_norm_minutes_tenths, accepted_qty_milli, qty_milli)` — пропорция вычисляется целочисленно с округлением до ближайшего целого (половина вверх): `(seeded * accepted_qty_milli + qty_milli / 2) / qty_milli`; остаток при делении между участниками (`crew_splits`) распределяется по правилу остатка `03`.

---

## 16. Переделки: `Очередь 1 (SELF_REWORK)` и `Очередь 2 (REWORK_ASSIGNEE)`

### 16.1. Операционный поток

```
 qa_verdict = REWORK  (+ failed_checklist_item_key, defect_qty)      либо дефект с вехи Контура Б
          |
          v   rework_orders создан: state = OPEN; w_rework_minutes_tenths рассчитан (field_norm_values)
 +---------------------------------------------------------------+
 | Очередь 1 (SELF_REWORK): assignee = fault_employee_id          |
 |   база смены оплачивается по закону; доп. сдельных минут = 0;  |
 |   piece_minutes_eligible = FALSE; zero_defect_bonus сброшен    |
 +-------------------------+-------------------------------------+
                           | виновник объективно недоступен: reassign_reason_code
                           v
 +---------------------------------------------------------------+
 | Очередь 2 (REWORK_ASSIGNEE): assignee = другой сотрудник       |
 |   обычная оплачиваемая задача; piece_minutes_eligible = TRUE;  |
 |   покрытие стоимости — решение Node 3 (холд виновника)         |
 +---------------------------------------------------------------+
```

Для `UNCOMMUNICATED_CHANGE` виновника нет (`fault_employee_id IS NULL`), очередь всегда `REWORK_ASSIGNEE`, оплата обычная, источник покрытия определяет `Node 3` (§9.2).

### 16.2. Правила

| Правило | Содержание |
| :--- | :--- |
| Очерёдность | Сначала `Очередь 1 (SELF_REWORK)`. Перевод в `Очередь 2 (REWORK_ASSIGNEE)` только `SUPERVISOR` и только с `reassign_reason_code` |
| Причины перевода | `BUSY_OTHER_SITE`, `ABSENT_SICK`, `ABSENT_LEAVE`, `STAGE_ADMISSION_MISSING`, `GRADE_INSUFFICIENT`, `LEFT_COMPANY`, `CRITICAL_PATH_TIME` |
| Объём | `defect_qty_milli`; `w_rework_minutes_tenths = prorate(seeded_norm_minutes_tenths, defect_qty_milli, qty_milli)` (формула §15.2), хранится в `field_norm_values` (`subject_kind = REWORK`) и подчиняется маскированию |
| Причина дефекта | `cause_code`: `WORKMANSHIP_DEFECT`, `UNCOMMUNICATED_CHANGE`; обязательные `failed_checklist_item_key` и `failed_checklist_item_id` (структурированная причина для аналитики качества) |
| Нет двойной оплаты | `Node 2` помечает `piece_minutes_eligible`; финансовое покрытие из `HELD`-бонуса виновника и `bonus_debt` рассчитывает `Node 3` |
| Чужой дефект | При решении `THIRD_PARTY_DAMAGE` на этом элементе виновный не назначается (§6.2) |
| Повторный брак | `FAILED_AGAIN` создаёт новую запись с `repeat_of_rework_id`, очередь определяется заново |

### 16.3. FSM `rework_orders.state`

| Из | Событие | Guard | В |
| :--- | :--- | :--- | :--- |
| — | Создание (`QA_VERDICT = REWORK` / веха `FAILED`) | `failed_checklist_item_key` | `OPEN` |
| `OPEN` | `REWORK_ASSIGN` (`queue = SELF_REWORK`) | `assignee = fault` | `ASSIGNED` |
| `OPEN`, `ASSIGNED` (`SELF_REWORK`) | `REWORK_ASSIGN` (`queue = REWORK_ASSIGNEE`) | `reassign_reason_code`, допуск этапа | `ASSIGNED` (очередь 2) |
| `ASSIGNED` | `REWORK_START` | Исполнитель = `assignee` | `IN_PROGRESS` |
| `IN_PROGRESS` | `REWORK_SUBMIT` | Контур А повторного запуска закрыт | `SUBMITTED` |
| `SUBMITTED` | Вердикт `APPROVED` по задаче | — | `VERIFIED_OK` |
| `SUBMITTED` | Вердикт `REWORK` | — | `FAILED_AGAIN` |
| `VERIFIED_OK` | Закрытие | — | `CLOSED` |

### 16.4. Панель `rework_advisor` для `SUPERVISOR`

Алгоритм ранжирования и экономический эффект принадлежат `03` (`rework_advisor_scores`, раздельные `RLS`-представления). `Node 2` хранит и показывает **только** безденежную панель `advisor_panel` (таблица `rework_advisor_panels`), рассчитанную чистой функцией движка (`packages/engine`) по данным задачи и слепку `[CTR-07]`.

```ts
// @contract [CTR-04]  (zero cents, [INV-04])
export type AdvisorFlag =
  | 'BUSY_OTHER_SITE' | 'SAME_SITE' | 'OFF_SITE_TRAVEL'
  | 'GRADE_MISMATCH' | 'CRITICAL_PATH_RISK' | 'STAGE_ADMISSION_MISSING' | 'ABSENT';

export interface ReworkAdvisorPanelRow {
  rank: number;                          // 1 = лучший кандидат
  candidate_employee_id: string;         // uuid
  queue: 'SELF_REWORK' | 'REWORK_ASSIGNEE';
  grade: 'Apr' | 'EM' | 'E' | 'AE' | 'EE';
  required_grade_match: 'EXACT' | 'ACCEPTABLE' | 'OVERQUALIFIED' | 'INSUFFICIENT';
  site_state: 'SAME_SITE' | 'OTHER_SITE' | 'UNKNOWN';
  distance_km: number | null;            // целые километры, null если SAME_SITE
  w_rework_minutes_tenths: number;       // часы только в десятых долях минуты
  flags: AdvisorFlag[];
  recommended: boolean;
}

export interface ReworkAdvisorPanel {
  rework_id: string;
  generated_at: string;                  // ISO-8601 UTC
  rules_version_id: string;
  rows: ReworkAdvisorPanelRow[];         // ранги, часы, флаги; никаких денежных полей
}
```

Панель показывает: для кандидата `SELF_REWORK` — статус виновника и причину недоступности; затем кандидатов `SAME_SITE` нужного допуска без переезда; затем остальных. Решение выбирает `SUPERVISOR`, система выбор не навязывает. Денежные последствия видит только `DIRECTOR` в `03`.

---

## 17. Медиа-конвейер: нативная камера `2048–2560 px` (`0.5x`) и 4 мобильные защиты

### 17.1. Нативная камера смартфона (`2048–2560 px`, `0.5x` Ultra-Wide) и 4 защиты краевых сценариев

| Параметр | Значение |
| :--- | :--- |
| Вызов камеры и автопривязка | Контекстные фото-кнопки UI вызывают **нативную камеру ОС смартфона** (`<input type="file" accept="image/*" capture="environment">`), открывая доступ к сверхширокоугольному объективу `0.5x`, HDR/ночному режиму, автофокусу и фонарику и автоматически привязывая кадр к `(project_id, floor_id, room_id, node_id, checklist_item_id, employee_id)` |
| Клиентский ресайз и качество | Длинная сторона кадра сжимается на клиенте до **`2048–2560 px`** (`~3.5–5 MP`, `WebP / JPEG` качество `0.80–0.82`, объём `~350–750 KB`, сохранение родного соотношения сторон `4:3` / `16:9`), обеспечивая чёткую читаемость номиналов автоматов `DB`, маркировки наконечников жил, цифр на ЖК-дисплеях `Megger/Fluke` и панорамных `0.5x`-снимков комнат для удалённой приёмки `DIRECTOR / EE / SUPERVISOR` |
| Нижний порог отклонения | Разрешение `1280x720` (`720p`) сохраняется строго как минимальный порог отбраковки `MIN_PHOTO_RESOLUTION_FLOOR` (`long_edge_px >= 1280` и `short_edge_px >= 720`); снимки ниже порога отклоняются |
| GPS и `GDPR` (`P0`) | Координаты снимаются PWA через `navigator.geolocation` **строго в момент триггера съёмки и только при активной смене `ON_SHIFT`** (`shift_id` из `Node 5`); фоновой и внесменной геолокации нет |
| Хэш | `SHA-256` сжатого файла (`2048–2560 px`) вычисляется на устройстве до постановки в `TUS` и проверяется сквозным образом в `R2` и на `Synology NAS` |

**Четыре обязательных мобильных механизма защиты (`4 Mobile Camera Edge-Case Safeguards`):**

1. **Защита от выгрузки фоновой вкладки при нехватке RAM (`pending_photo_context` в `IndexedDB`):** перед открытием системного интента нативной камеры (`48 MP + HDR` нередко вытесняет фоновую вкладку браузера на бюджетных `Android` и `iOS`), PWA синхронно записывает `pending_photo_context` в `IndexedDB` (активный маршрут, `project_id`, `floor_id`, `room_id`, `node_id`, `checklist_item_id`, черновик ответов чек-листа, штамп времени и `ON_SHIFT` GPS-фикс). Если ОС перезагрузила вкладку, при возврате из камеры PWA автоматически восстанавливает карточку и продолжает привязку снимка без потери данных.
2. **Защита от очистки `EXIF GPS` браузером (`PWA Native Geolocation Envelope`):** поскольку `iOS Safari` и современный `Android Chrome` вырезают `EXIF GPS` из файлов `<input capture>` ради приватности ОС, координаты фиксируются самим PWA через `navigator.geolocation` в момент нажатия кнопки камеры (строго в `ON_SHIFT`) и подписываются внутри `Offline Mutation Envelope v1`, а из исходного файла до ресайза читаются `EXIF DateTimeOriginal` и ориентация. Система **никогда не выставляет ложный флаг `NO_EXIF`** только из-за вырезанного ОС `EXIF GPS`, если координаты `ON_SHIFT` в конверте PWA валидны.
3. **Подвальный резерв свежего снимка без сигнала сети (`CAPTURE_FRESH_VERIFIED` против `LATE_GALLERY_UPLOAD`):** наряду с мгновенным вызовом камеры разрешается прикрепить свежий кадр, снятый штатной камерой телефона во время обхода подвала без связи или при перезагрузке вкладки. Валидатор проверяет доресайзный `EXIF DateTimeOriginal`: если снимок сделан внутри активной смены `ON_SHIFT` сотрудника в пределах окна `fresh_gallery_window_minutes` (параметр `Rules Engine`, например `15` мин), кадру присваивается `capture_freshness_status = 'CAPTURE_FRESH_VERIFIED'`; если кадр старше окна или не содержит `DateTimeOriginal` — присваивается `'LATE_GALLERY_UPLOAD'` и на точках невозврата (`Points of No Return`) сдача блокируется (`HARD_BLOCK`), кроме явного override `SUPERVISOR`.
4. **Гигиена квоты `IndexedDB` на `iOS Safari` и BYOD-смартфонах (`Immediate Post-R2 Blob Eviction`):** сразу после того как `TUS`-загрузка в `Cloudflare R2` возвращает серверное подтверждение (`r2_uploaded_at`), сжатый бинарный блоб изображения немедленно удаляется из локального `IndexedDB` (`media_queue`), оставляя только компактные метаданные и статус синхронизации — личные `iPhone` и `Android` никогда не переполняют браузерное хранилище.

### 17.2. Статусы метаданных и геозоны момента съёмки

Сервер перепроверяет статус на `MEDIA_REGISTER` по подписанным `ON_SHIFT` координатам конверта PWA, доресайзному `EXIF DateTimeOriginal` и `project_site_geofences` (радиус по умолчанию `geofence_radius_default_m`):

| `geofence_status` | Условие |
| :--- | :--- |
| `VERIFIED` | Подтверждено время съёмки (`CAPTURE_FRESH_VERIFIED`) и валидный `ON_SHIFT` GPS-фикс конверта PWA внутри геозоны проекта (даже если мобильная ОС очистила `EXIF GPS` из файла) |
| `NO_EXIF` | Нет GPS-фикса в конверте PWA (глухой бетонный подвал без спутников) или отсутствует `DateTimeOriginal` |
| `OUT_OF_GEOFENCE` | Фикс есть, точка вне геозоны проекта |

Статус показывается `SUPERVISOR` в очереди; при `capture_freshness_status = 'LATE_GALLERY_UPLOAD'` на точке невозврата срабатывает `HARD_BLOCK` до пересъёмки или явного override `SUPERVISOR`.

### 17.3. Транспорт

```
 Native OS Camera (<input capture="environment">, 0.5x/HDR) + pending_photo_context in IDB
        |  pre-resize EXIF DateTimeOriginal check + client resize 2048-2560px (WebP/JPEG 0.80-0.82)
        v
 MEDIA_REGISTER (Envelope v1 + ON_SHIFT PWA geolocation) --> task_media_assets.state = REGISTERED
        |
        v  TUS (resumable, max_concurrent_tus = 1, HEAD offset / PATCH chunks)
 Cloudflare R2   key = org/{org_id}/Projects/{project_code}_{project_slug}/Daily_Reports/{YYYY-MM-DD}/{HH-mm}_{task_key}_{employee_slug}_{NN}_{short8}.{ext}
        |  post-finish hook: SHA-256(R2 object) == sha256_checksum ? -> state = R2_COMPLETE (r2_uploaded_at)
        |  PWA hygiene hook: IMMEDIATELY evict binary image blob from local IndexedDB
        v
 Synology Cloud Sync (one-way R2 -> NAS)
        v
 Synology NAS   /DOS_CGM/Projects/{project_code}_{project_slug}/Daily_Reports/{YYYY-MM-DD}/...
        |  NAS verifier: SHA-256(file) == sha256_checksum ?  -> state = NAS_VERIFIED (nas_verified_at, nas_path)
```

| Правило `TUS` | Значение |
| :--- | :--- |
| Параллельность | `max_concurrent_tus = 1`: одна активная загрузка; следующий файл стартует после `R2_COMPLETE` предыдущего |
| Возобновление | Протокол `TUS` (`HEAD` для смещения, `PATCH` чанками по `1048576` байт), прерывание сети не теряет прогресс |
| Метаданные загрузки | `media_id`, `organization_id`, `sha256_checksum`, `size_bytes`, `purpose` |
| Приоритеты очереди | `P0` — видео блокирующих шлюзов и доказательства сданной задачи; `P1` — фото `dod_checklist`; `P2` — остальное; внутри класса `FIFO` |
| Повтор | Экспоненциальная пауза до 300 секунд; при `CHECKSUM_MISMATCH` файл загружается заново, после трёх неудач запись `QUARANTINED` и сигнал `SUPERVISOR` |

### 17.4. Раскладка ключей и путей

| Элемент | Правило |
| :--- | :--- |
| `R2` ключ | `org/{org_id}/Projects/{project_code}_{project_slug}/Daily_Reports/{YYYY-MM-DD}/{HH-mm}_{task_key}_{employee_slug}_{NN}_{short8}.{ext}`; дата и время — `Europe/Nicosia`; `NN` — порядковый номер кадра задачи на устройстве; `short8` — последние `8` hex-знаков `media_id` (защита от коллизий между устройствами) |
| Прочие префиксы | `org/{org_id}/xray/...` — документы `Node X-Ray`; голосовые заметки `VO` лежат в том же `Daily_Reports` с расширением `m4a` |
| `Synology Cloud Sync` | Односторонняя синхронизация префикса `org/{org_id}/` в корень общей папки `/DOS_CGM/`; обратной записи нет |
| Путь `NAS` | `/DOS_CGM/Projects/{project_code}_{project_slug}/Daily_Reports/{YYYY-MM-DD}/{HH-mm}_{task_key}_{employee_slug}_{NN}_{short8}.{ext}`, пример: `/DOS_CGM/Projects/TV01_PRJ_Villa/Daily_Reports/2026-10-05/17-35_EST-101_EMP-EM-1_01_7f3a9c2e.jpg` |
| Источник правды хэша | `task_media_assets.sha256_checksum`, вычисленный на устройстве |

### 17.5. FSM медиа `task_media_assets.state` и локальные состояния

| Из | Событие | Guard | В |
| :--- | :--- | :--- | :--- |
| (устройство) — | Кадр снят | Файл записан, `sha256` вычислен | `CAPTURED_LOCAL` |
| `CAPTURED_LOCAL` | `MEDIA_REGISTER` применён | — | `REGISTERED` |
| `REGISTERED` | Первый `PATCH` `TUS` | — | `UPLOADING` |
| `UPLOADING` | Обрыв связи | — | `UPLOADING` (возобновление) |
| `UPLOADING` | Post-finish хук: хэш совпал | `SHA-256(R2) = sha256_checksum` | `R2_COMPLETE` (`r2_uploaded_at`) |
| `UPLOADING` | Post-finish хук: хэш не совпал | — | `UPLOAD_RETRY` (повторная загрузка) |
| `UPLOAD_RETRY` | Три неудачи | — | `QUARANTINED` |
| `R2_COMPLETE` | Верификатор `NAS`: хэш совпал | `SHA-256(NAS) = sha256_checksum` | `NAS_VERIFIED` (`nas_verified_at`, `nas_path`) |
| `R2_COMPLETE` | Верификатор `NAS`: хэш не совпал | — | `QUARANTINED` (сигнал администратору) |
| (устройство) `R2_COMPLETE` подтверждён `pull` | — | — | `PURGED_LOCAL` (файл удалён, миниатюра `160 px` хранится `14` дней) |

Объект `R2` не удаляется логикой `Node 2` до `NAS_VERIFIED`. Верификатор `NAS` — плановая задача планировщика `Synology`, вызывающая функции `Supabase Edge Functions` `media-nas-pending` (список `R2_COMPLETE`) и `media-nas-verify` (результат хэша) по сервисному ключу; прямого доступа `NAS` к таблицам нет.

---

## 18. `crew_splits` и ежедневный табель

### 18.1. `crew_splits` и `contribution_factor`

Для **неделимых командных задач** (`is_indivisible_team_task = TRUE`, например затяжка тяжёлого магистрального кабеля) объём между напарниками делится не пополам автоматически, а по долям участия `contribution_factor_bps` (`10000 bps = 100 %`).

| Правило | Содержание |
| :--- | :--- |
| Кто вводит | Лид бригады (`AE`, право `field.lead.write`) мутацией `CREW_SPLIT_SET`; если в бригаде нет `AE`, набор вводит `SUPERVISOR`; остальные участники подтверждают свою долю (`confirmed_at`) |
| Валидация | Сумма долей набора ровно `10000 bps`; каждая доля `> 0`; участники — назначенные на задачу; `deferred constraint trigger` блокирует `TASK_SUBMIT` при нарушении |
| Версионирование | Набор имеет `split_set_version`; новая версия заменяет прежнюю до `SUBMITTED`, после `SUBMITTED` правит только `SUPERVISOR` с `reason` |
| Остаток от деления | Минуты между участниками распределяются по правилу остатка `03` (`crew_splits[]` в `[CTR-04]` передаёт доли `bps`, а не минуты; распределение минут выполняет `Node 3`) |
| Конфликт | Два лида предложили разные доли — вторая мутация `CONFLICT_QUEUED`, решает `SUPERVISOR` |
| Деньги | Нет; долевое участие — безденежный факт |

### 18.2. Ежедневный табель `daily_time_entries`

Исполнитель в конце смены вводит распределение отработанных часов по проектам и задачам; сумма за день не превышает `1440` минут. Эти данные — вход в расчёт месячной зарплаты `Node 3` по `worked_minutes` (`[CTR-04].worked_hours[{employee_id, date, worked_minutes}]`); формальный учёт смен `ON_SHIFT` ведёт `Node 5`, а сверка расхождений между `Node 2` и `Node 5` — задача `Node 3` / `Node 5`.

| Поле | Правило |
| :--- | :--- |
| `worked_minutes` | Целое, `0..1440`; ввод в часах и минутах, хранение в минутах |
| `blocked_wait_minutes` | Часть времени ожидания по `BLOCKED_BY_TRADE` (`Zero Unpaid Idle`), аналитика, входит в `worked_minutes` |
| Статусы | `DRAFT -> SUBMITTED -> CONFIRMED` (подтверждает `SUPERVISOR`) |
| Коррекция | После `CONFIRMED` правка — новая запись с `corrects_entry_id` |
| Заморозка | Закрытие расчётного периода (`LOCKED` / `PAID` в `03`) вызывает `rpc_v1_freeze_node2_period`; строки периода становятся неизменяемыми (`[INV-03]`, триггер `trg_daily_time_entries_frozen`), корректировки идут записями открытого периода |

### 18.3. Двусторонняя передача участка простым языком между личными смартфонами (`task_handover_pacts`)

Когда один электромонтажник передаёт незаконченный участок или комнату другому (между двумя личными BYOD-смартфонами через push/realtime онлайн либо офлайн через динамический QR-код / 6-символьный код передачи `handover_token`, сканируемый камерой коллеги), оформляется запись `public.task_handover_pacts` без юридического канцелярита:

1. **Подтверждение сдающего (`outgoing_confirmed_at`):** уходящий монтажник нажимает кнопку с прямой формулировкой:
   - **«Передаю участок — моя часть сделана по правилам»** (*"Handing over — my part is done to spec"*).
2. **Выбор принимающего (`handover_mode`):** заходящий на участок монтажник выбирает одно из двух понятных действий:
   - **`TRUST_FAST_TRACK` — «Принять сразу на доверии» (*"Accept right away"*):** *«Принимаю без осмотра. Если при сдаче этапа найдут общий недочёт — исправляем вместе пропорционально сделанному объёму»* (`incoming_confirmed_at` проставляется мгновенно; ответственность по вехе делится пропорционально долям `task_crew_splits`, а событие логируется в аналитику парного доверия `P5`).
   - **`INCOMING_INSPECTION_WINDOW` — «Сначала проверить (20 мин)» (*"Check first — 20 min"*):** *«Сейчас осмотрю участок и отмечу фото замечаний, чтобы отвечать только за свою работу»* (открывает окно `handover_inspection_window_minutes` из `Rules Engine` с `inspection_window_expires_at` для фотофиксации чужих недочётов в `pre_existing_defects`; **режим доступен сразу без ожидания**, если предыдущий монтажник уже уехал с объекта или недоступен — `outgoing_unreachable = TRUE`).

---

## 19. Контракт интерфейса `Field Rugged`

Полевое приложение использует плотность `Field Rugged` из `DESIGN.md` (токены, типографика, цвета; значения не дублируются здесь). Цвета задаются только пользовательскими свойствами `CSS`; литералы `#hex`, `rgb()`, `hsl()` в `.tsx` запрещены (`[INV-09]`).

| Требование | Правило |
| :--- | :--- |
| Цели касания | Не менее `48–52 px`; расстояние между действиями достаточное для работы в перчатках |
| Контраст | Дневной контраст для солнца; статусные цвета — только семантические токены `DESIGN.md` |
| Z-полосы | Высоты окрашиваются токенами `--z-band-1-floor`..`--z-band-5-ceiling` (`0–450`, `500–850`, `900–1250`, `1350–1750`, `1800+ mm`) |
| Цвета труб | Красная — пол/стяжка, синяя — потолок (токены `Node X-Ray`) |
| `dod_checklist` | Один экран, крупные переключатели, одна кнопка «Сдать задачу» (§11.8) |
| Навигация | Шесть рабочих вкладок без единого символа `€`: `Задачи`, `Чертёж / Рентген узла`, `Протяжка`, `Чек-лист`, `Смена`, `Передача работы`; личные данные — в отдельной вкладке профиля `Мои начисления` (`My Pay`, только `BYOD_PERSONAL_PWA`, шторка `•••• €` по умолчанию, `DESIGN.md` §7.6) |
| `Helper Subtitle` | Полоса выбора языка второй строки: `Off | RU | Punjabi | Urdu | EL`; выбор хранится в `meta.helper_subtitle`; основная строка — `BS 7671 English`; `dir="auto"` для письменностей справа налево |
| Состояние сети | Постоянный индикатор: `OFFLINE`, число `QUEUED` мутаций, число медиа в очереди `TUS` |
| Конфликт | Красная плашка `has_sync_conflict` с ссылкой на причину |
| Режим маскирования | При `mask_norms_in_field_app = TRUE` или `norm_maturity_status = 'SHADOW_RUN'` компоненты плановых норм не монтируются |
| Изоляция денег | На всех рабочих вкладках и в `DTO` узла `Node 2` отсутствуют `*_cents` и знак валюты; в `BORROWED_DEVICE_SESSION` и `BENCH_DRAWING_VIEWER` вкладка `Мои начисления` не существует |

---

## 20. Слепки `[CTR-01]` (приём), `[CTR-04]`, `[CTR-05]` (выпуск)

Общие поля слепка и канонический `SHA-256` JSON — по `00_MASTER_CONTEXT.md` §5. Таблица-носитель — `node2_snapshots`.

### 20.1. Приём `[CTR-01]` (`rpc_v1_ingest_task_projection`)

Идемпотентная функция: слепок с тем же `payload_hash` повторно не применяется. Шаги:

1. Проверка `payload_hash`, `snapshot_schema_version`, права `field.ingest` (системная роль `Edge Function`).
2. Для каждой записи `tasks[]` — `UPSERT` в `field_tasks` по `(organization_id, project_id, task_key)`; десятичное `qty` переводится в `qty_milli` точным разбором строки (без `float`).
3. Нормы `seeded_norm_minutes_tenths` записываются в `field_norm_values` (`subject_kind = TASK_SEEDED`).
4. Новая запись -> `PLANNED`; существующая — обновляются `qty_milli`, `z_*`, шаблоны, `required_grade`; открытые запуски чек-листов не пересоздаются.
5. `cancellation_status <> ACTIVE` -> `node2.strip_conductors_for_task` (§4.2) в той же транзакции.
6. `builder_work_items[]` -> `builder_work_items` по `opening_id`; `conduit_pull_refs[]` -> `conduit_pull_items`.
7. Запись слепка в `node2_snapshots` (`direction = CONSUMED`, `contract_id = CTR-01`).

### 20.2. Выпуск `[CTR-04]`

Публикуется за календарный период `period_key (YYYY-MM)` (и по событию закрытия вехи, если `Node 3` запрашивает досрочный слепок). Содержит структуру из `00_MASTER_CONTEXT.md` §5.1 и **дополнительные необязательные ключи** `snapshot_schema_version = 1`:

```json
{
  "project_id": "uuid",
  "period_key": "2026-10",
  "accepted": [ { "task_id": "uuid", "qa_verdict": "APPROVED", "accepted_norm_minutes_tenths": 960,
                  "crew_splits": [ { "employee_id": "uuid", "contribution_factor_bps": 6000 },
                                   { "employee_id": "uuid", "contribution_factor_bps": 4000 } ],
                  "escrow_gate_status": "GATE_PASSED", "milestone_passed_at": "2026-10-10T09:12:00Z" } ],
  "rework": [ { "rework_id": "uuid", "queue": "REWORK_ASSIGNEE", "fault_employee_id": "uuid",
                "assignee_employee_id": "uuid", "w_rework_minutes_tenths": 432,
                "cause_code": "WORKMANSHIP_DEFECT", "failed_checklist_item": "EDGE_FLUSH_WALL_PLANE" } ],
  "worked_hours": [ { "employee_id": "uuid", "date": "2026-10-05", "worked_minutes": 480 } ],
  "escaped_qa_defects": [ { "rework_id": "uuid", "verdict_id": "uuid", "reviewer_employee_id": "uuid", "discovery_context": "LATER_STAGE_WORK" } ],
  "benchmark_sessions": [ { "session_id": "uuid", "task_id": "uuid", "measured_minutes_tenths": 270, "executed_qty_milli": 10000 } ]
}
```

### 20.3. Выпуск `[CTR-05]`

Публикуется по событиям (новый `VO`, утверждение `VO`, `BUILDER_HOLE_READY`, подтверждение `CLIENT_RECOVERY`, выпуск и подтверждение `SPEC_CHANGE_ALERT`) и содержит `extra_work`, `spec_changes`, `uncommunicated_changes`, `builder_hole_ready`, `client_recovery` по `00_MASTER_CONTEXT.md` §5.1, плюс дополнительные необязательные ключи `calendar_shift_approvals[{blocked_event_id, project_id, stage, from_date, shift_working_days, approved_at}]` (утверждённые директором сдвиги календаря) и `as_built[{task_id, room_id, media_refs[]}]` (as-built для `Node 1`).

### 20.4. Правила выпуска

| Правило | Содержание |
| :--- | :--- |
| Неизменяемость | Слепок после записи неизменяем (`trg_node2_snapshots_immutable`); исправление — новый слепок с `supersedes_snapshot_id` |
| Хэш | `payload_hash = SHA-256` канонического JSON (ключи по алфавиту, без пробелов, `BigInt` как строки при необходимости) |
| Версия правил | `rules_version_id` фиксируется на момент выпуска |
| Нулевые деньги | Проверка при выпуске: сериализованная нагрузка не содержит ключей, оканчивающихся на `_cents` |
| Замороженный период | Выпуск `[CTR-04]` за `LOCKED`-период невозможен; поправки идут в открытый период новым слепком |

---

## 21. `PostgreSQL DDL` узла `Node 2`

Секция входит в единую миграцию `supabase/migrations/0001_initial_schema.sql` (блок `NODE_2`). Соглашения: `id uuid primary key default public.gen_uuid_v7()`, `organization_id uuid not null references organizations(id)`, `created_at`, `row_version bigint not null default 1` на изменяемых таблицах; ключи `*_cents` отсутствуют по `[INV-04]`; нормы — `*_tenths`; доли — `*_bps`; количества — `*_milli` (тысячные доли единицы, `bigint`). Внешние ключи ведут только на `organizations`, `employees`, `projects` и таблицы этого узла. Привилегированные функции принадлежат роли `app_rpc` (`NOLOGIN`, `BYPASSRLS`) и вызывают `auth_guard.session_is_live()` и `auth_guard.has_perm()` самостоятельно.

Помимо 18 таблиц реестра, узел содержит собственные таблицы: `field_norm_values` (плановые нормы вне `field_tasks` для маскирования), `milestone_run_tasks` (охват вех), `daily_time_entries` (ежедневный табель), `project_site_geofences` (геозоны объектов), `field_runtime_settings` (параметры узла), `rework_advisor_panels` (безденежные панели `rework_advisor`), `node2_snapshots` (слепки `[CTR-01]`, `[CTR-04]`, `[CTR-05]`, `[CTR-07]`, `[CTR-08]`).

### 21.1. Вспомогательные функции и триггерные функции

```sql
-- NODE_2 : prerequisites
create schema if not exists node2;
set local check_function_bodies = off;

-- @invariant [INV-02]
create or replace function node2.row_ok(p_org uuid, p_perm text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, auth_guard as $$
  select auth_guard.session_is_live() and p_org = auth_guard.org_id() and auth_guard.has_perm(p_perm)
$$;

create or replace function node2.is_assigned(p_task uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (select 1 from public.task_assignments ta
                 where ta.task_id = p_task and ta.employee_id = auth.uid() and ta.released_at is null)
$$;

create or replace function node2.is_on_project(p_project uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (select 1 from public.task_assignments ta join public.field_tasks ft on ft.id = ta.task_id
                 where ft.project_id = p_project and ta.employee_id = auth.uid() and ta.released_at is null)
$$;

create or replace function node2.norms_masked(p_org uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce((select s.mask_norms_in_field_app from public.field_runtime_settings s
                   where s.organization_id = p_org), true)
$$;

create or replace function node2.milestone_run_visible(p_run uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (select 1 from public.milestone_run_tasks m where m.run_id = p_run and node2.is_assigned(m.task_id))
$$;

-- @invariant [INV-03]
create or replace function node2.tg_immutable() returns trigger language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = format('HistoricalFreezeError: %I is immutable', tg_table_name);
end $$;

-- @invariant [INV-03]  (список неизменяемых колонок передаётся в TG_ARGV)
create or replace function node2.tg_frozen_columns() returns trigger language plpgsql as $$
declare c text;
begin
  foreach c in array tg_argv loop
    if to_jsonb(new) -> c is distinct from to_jsonb(old) -> c then
      raise exception using errcode = 'P0001', message = format('HistoricalFreezeError: %I.%I is immutable', tg_table_name, c);
    end if;
  end loop;
  return new;
end $$;

create or replace function node2.tg_bump_row_version() returns trigger language plpgsql as $$
begin
  new.row_version := old.row_version + 1;
  new.updated_at  := now();
  return new;
end $$;

create or replace function node2.semver_lt(p_a text, p_b text) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select pg_catalog.string_to_array(p_a, '.')::int[] < pg_catalog.string_to_array(p_b, '.')::int[]
$$;

create or replace function node2.canonical_json(p_val jsonb) returns text
language plpgsql immutable parallel safe set search_path = '' as $$
declare
  v_type text;
  v_out text;
begin
  if p_val is null then
    return '{}';
  end if;
  v_type := pg_catalog.jsonb_typeof(p_val);
  if v_type = 'object' then
    select '{' || coalesce(
      pg_catalog.string_agg(
        pg_catalog.to_json(e.k)::text || ':' || node2.canonical_json(e.v),
        ',' order by e.k collate "C" asc
      ),
      ''
    ) || '}'
      into v_out
      from pg_catalog.jsonb_each(p_val) as e(k, v);
    return v_out;
  elsif v_type = 'array' then
    select '[' || coalesce(
      pg_catalog.string_agg(
        node2.canonical_json(a.v),
        ',' order by a.ord asc
      ),
      ''
    ) || ']'
      into v_out
      from pg_catalog.jsonb_array_elements(p_val) with ordinality as a(v, ord);
    return v_out;
  else
    return p_val::text;
  end if;
end $$;

create or replace function node2.map_reject_code(p_sqlstate text, p_sqlerrm text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case
    when p_sqlstate = '42501' then 'PERMISSION_DENIED'
    when p_sqlerrm ~ '^[A-Z0-9_]+(:|$)' then substring(p_sqlerrm from '^([A-Z0-9_]+)')
    else 'SCHEMA_INVALID'
  end
$$;

create or replace function node2.validate_envelope(p_env jsonb, p_org uuid, p_emp uuid) returns void
language plpgsql stable set search_path = pg_catalog, public as $$
declare
  v_len int;
  v_prev_seq bigint := 0;
  v_seq bigint;
  v_seen uuid[] := '{}';
  v_cmid uuid;
  v_m jsonb;
begin
  if p_env is null or jsonb_typeof(p_env) <> 'object'
     or (p_env ->> 'envelope_version')::int is distinct from 1
     or (p_env ->> 'envelope_id') is null
     or (p_env ->> 'device_id') is null
     or (p_env ->> 'organization_id')::uuid is distinct from p_org
     or (p_env ->> 'employee_id')::uuid is distinct from p_emp
     or coalesce(p_env ->> 'client_app_version', '') !~ '^[0-9]+\.[0-9]+\.[0-9]+$'
     or jsonb_typeof(p_env -> 'device_clock') <> 'object'
     or jsonb_typeof(p_env -> 'batch') <> 'array' then
    raise exception using errcode = '22023', message = 'ENVELOPE_SCHEMA_INVALID';
  end if;
  v_len := jsonb_array_length(p_env -> 'batch');
  if v_len < 1 or v_len > 20 then
    raise exception using errcode = '22023', message = 'ENVELOPE_BATCH_BOUNDS';
  end if;
  for v_m in select e.value from jsonb_array_elements(p_env -> 'batch') as e(value) loop
    v_cmid := (v_m ->> 'client_mutation_id')::uuid;
    v_seq  := (v_m ->> 'seq')::bigint;
    if v_cmid is null or v_seq is null or v_seq <= v_prev_seq or v_cmid = any(v_seen)
       or (v_m ->> 'kind') is null or (v_m ->> 'entity_type') is null
       or (v_m ->> 'entity_id') is null or (v_m ->> 'created_at_device') is null
       or jsonb_typeof(v_m -> 'payload') <> 'object' then
      raise exception using errcode = '22023', message = 'ENVELOPE_MUTATION_INVALID';
    end if;
    v_prev_seq := v_seq;
    v_seen := array_append(v_seen, v_cmid);
  end loop;
end $$;

create or replace function node2.apply_mutation(
  p_org uuid,
  p_emp uuid,
  p_m jsonb,
  p_eff timestamptz,
  p_cfg public.field_runtime_settings
) returns jsonb
language plpgsql set search_path = pg_catalog, public, node2, auth_guard as $$
declare
  v_kind text := p_m ->> 'kind';
  v_entity uuid := (p_m ->> 'entity_id')::uuid;
  v_base bigint := (p_m ->> 'base_row_version')::bigint;
  v_pay jsonb := p_m -> 'payload';
  v_task public.field_tasks%rowtype;
  v_proj_sd public.project_stand_down_status;
  v_emp_trust public.employee_trust_level;
  v_new_ver bigint;
begin
  if v_kind = 'TASK_START' then
    select * into v_task from public.field_tasks where id = v_entity and organization_id = p_org for update;
    if not found then
      raise exception using errcode = 'P0001', message = 'NOT_ASSIGNED';
    end if;
    if not exists (select 1 from public.task_assignments ta
                    where ta.task_id = v_task.id and ta.employee_id = p_emp and ta.released_at is null) then
      raise exception using errcode = 'P0001', message = 'NOT_ASSIGNED';
    end if;
    select p.stand_down_status into v_proj_sd from public.projects p where p.id = v_task.project_id;
    if v_proj_sd = 'STAND_DOWN_ACTIVE' then
      raise exception using errcode = 'P0001', message = 'STAND_DOWN_ACTIVE';
    end if;
    if v_task.norm_maturity_status = 'SHADOW_RUN' then
      select e.trust_level into v_emp_trust from public.employees e where e.id = p_emp;
      if v_emp_trust is distinct from 'HIGH_TRUST_BENCHMARK' then
        raise exception using errcode = 'P0001', message = 'SHADOW_RUN_TRUST_REQUIRED';
      end if;
    end if;
    if v_base is not null and v_task.row_version <> v_base or v_task.status <> 'ASSIGNED' then
      update public.field_tasks set has_sync_conflict = true where id = v_task.id;
      return jsonb_build_object(
        'status', 'CONFLICT_QUEUED',
        'entity_id', v_task.id,
        'server_row_version', v_task.row_version,
        'conflict', jsonb_build_object('reason_code', 'ROW_VERSION_MISMATCH', 'server_row_version', v_task.row_version, 'server_status', v_task.status)
      );
    end if;
    update public.field_tasks
       set status = 'IN_PROGRESS',
           started_at = coalesce(started_at, now()),
           started_at_effective = coalesce(started_at_effective, p_eff)
     where id = v_task.id
     returning row_version into v_new_ver;
    return jsonb_build_object('status', 'APPLIED', 'entity_id', v_task.id, 'server_row_version', v_new_ver, 'post_flags', '[]'::jsonb);

  elsif v_kind = 'TASK_SET_PROGRESS' then
    select * into v_task from public.field_tasks where id = v_entity and organization_id = p_org for update;
    if not found or not exists (select 1 from public.task_assignments ta
                                 where ta.task_id = v_task.id and ta.employee_id = p_emp and ta.released_at is null) then
      raise exception using errcode = 'P0001', message = 'NOT_ASSIGNED';
    end if;
    update public.field_tasks
       set done_qty_milli = greatest(done_qty_milli, coalesce((v_pay ->> 'done_qty_milli')::bigint, done_qty_milli))
     where id = v_task.id
     returning row_version into v_new_ver;
    return jsonb_build_object('status', 'APPLIED', 'entity_id', v_task.id, 'server_row_version', v_new_ver, 'post_flags', '[]'::jsonb);

  elsif v_kind = 'SPEC_ALERT_ACK' then
    update public.spec_change_alerts
       set state = 'ACKNOWLEDGED',
           acknowledged_at = coalesce(acknowledged_at, now()),
           acknowledged_at_device = coalesce(acknowledged_at_device, p_eff)
     where id = v_entity and organization_id = p_org and target_employee_id = p_emp
     returning row_version into v_new_ver;
    if not found then
      raise exception using errcode = 'P0001', message = 'PERMISSION_DENIED';
    end if;
    return jsonb_build_object('status', 'APPLIED', 'entity_id', v_entity, 'server_row_version', v_new_ver, 'post_flags', '[]'::jsonb);

  elsif v_kind = 'TIME_ENTRY_SET' then
    insert into public.daily_time_entries (
      id, organization_id, employee_id, work_date, project_id, task_id,
      worked_minutes, blocked_wait_minutes, state, entered_by, period_key
    ) values (
      v_entity, p_org, p_emp, (v_pay ->> 'work_date')::date, (v_pay ->> 'project_id')::uuid, (v_pay ->> 'task_id')::uuid,
      (v_pay ->> 'worked_minutes')::int, coalesce((v_pay ->> 'blocked_wait_minutes')::int, 0),
      coalesce(v_pay ->> 'state', 'DRAFT'), p_emp, v_pay ->> 'period_key'
    )
    on conflict (id) do update
       set worked_minutes = excluded.worked_minutes,
           blocked_wait_minutes = excluded.blocked_wait_minutes,
           state = excluded.state
    returning row_version into v_new_ver;
    return jsonb_build_object('status', 'APPLIED', 'entity_id', v_entity, 'server_row_version', v_new_ver, 'post_flags', '[]'::jsonb);

  elsif v_kind = 'MEDIA_REGISTER' then
    if coalesce((v_pay ->> 'gps_captured')::boolean, false)
       and ((p_m ->> 'shift_id') is null or not auth_guard.is_on_shift(p_emp, p_eff)) then
      raise exception using errcode = 'P0001', message = 'GPS_REQUIRES_ON_SHIFT';
    end if;
    insert into public.task_media_assets (
      id, organization_id, project_id, task_id, subject_type, subject_id, client_media_id,
      captured_by, shift_id, purpose, media_type, capture_source, capture_freshness_status,
      width_px, height_px, resolution_label, size_bytes, sha256_checksum, captured_at_device,
      gps_captured, gps_lat_e7, gps_lon_e7, geofence_status
    ) values (
      v_entity, p_org, (v_pay ->> 'project_id')::uuid, (v_pay ->> 'task_id')::uuid,
      v_pay ->> 'subject_type', (v_pay ->> 'subject_id')::uuid, (v_pay ->> 'client_media_id')::uuid,
      p_emp, (p_m ->> 'shift_id')::uuid, v_pay ->> 'purpose', v_pay ->> 'media_type',
      coalesce(v_pay ->> 'capture_source', 'NATIVE_OS_CAMERA'),
      coalesce((v_pay ->> 'capture_freshness_status')::public.capture_freshness_status, 'CAPTURE_FRESH_VERIFIED'),
      (v_pay ->> 'width_px')::int, (v_pay ->> 'height_px')::int, v_pay ->> 'resolution_label',
      (v_pay ->> 'size_bytes')::bigint, v_pay ->> 'sha256_checksum', p_eff,
      coalesce((v_pay ->> 'gps_captured')::boolean, false),
      (v_pay ->> 'gps_lat_e7')::int, (v_pay ->> 'gps_lon_e7')::int,
      coalesce(v_pay ->> 'geofence_status', 'NO_EXIF')
    ) returning row_version into v_new_ver;
    return jsonb_build_object('status', 'APPLIED', 'entity_id', v_entity, 'server_row_version', v_new_ver, 'post_flags', '["DEFERRED_MEDIA_PENDING"]'::jsonb);

  else
    raise exception using errcode = 'P0001', message = 'UNSUPPORTED_MUTATION_KIND';
  end if;
end $$;
```

### 21.2. Параметры узла, перечисления, слепки, геозоны

```sql
-- Shared ENUM installation_stage declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM task_origin_kind declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM cancellation_status declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM conductor_disposition declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM pull_status declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM signal_severity declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM norm_maturity_status declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM employee_trust_level declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM project_stand_down_status declared in 00_MASTER_CONTEXT §4.3

create type public.field_session_mode as enum ('BYOD_PERSONAL_PWA','BORROWED_DEVICE_SESSION','BENCH_DRAWING_VIEWER');
create type public.capture_freshness_status as enum ('CAPTURE_FRESH_VERIFIED','LATE_GALLERY_UPLOAD');
create type public.pre_cover_verification_mode as enum ('NONE','PRE_COVER_CONTINUITY_IR','PRE_COVER_CONDUIT_ROPE_AND_CAPS');
create type public.handover_mode as enum ('TRUST_FAST_TRACK','INCOMING_INSPECTION_WINDOW');
create type public.claim_candidate_kind as enum ('VARIATION_ORDER','EXTENSION_OF_TIME','COMBINED_VO_EOT');

-- @invariant [INV-02] [INV-09]
create table field_runtime_settings (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null unique references organizations(id),
  mask_norms_in_field_app boolean not null default true,
  min_photo_long_edge_px integer not null default 1280,     -- MIN_PHOTO_RESOLUTION_FLOOR (1280x720)
  min_photo_short_edge_px integer not null default 720,
  target_photo_long_edge_min_px integer not null default 2048,
  target_photo_long_edge_max_px integer not null default 2560,
  fresh_gallery_window_minutes integer not null,            -- из rules_snapshot (CTR-08), без .default()
  handover_inspection_window_minutes integer not null,      -- из rules_snapshot (CTR-08)
  realtime_evidence_sla_minutes integer not null,           -- из rules_snapshot (CTR-08)
  claim_single_block_minutes_tenths integer not null,       -- из rules_snapshot (CTR-08)
  claim_cumulative_window_minutes_tenths integer not null,  -- из rules_snapshot (CTR-08)
  rules_version_id uuid not null,                           -- rules_snapshot (CTR-08), без FK между узлами
  verification_sla_minutes integer not null,
  geofence_radius_default_m integer not null,
  opening_tolerance_diameter_mm integer not null,
  opening_tolerance_z_center_mm integer not null,
  min_client_version text not null,
  max_offline_hours integer not null,
  benchmark_agreement_ttl_hours integer not null,
  xray_prefetch_days smallint not null,
  clock_skew_tolerance_ms integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint frs_photo_bounds check (min_photo_long_edge_px >= 1280 and min_photo_short_edge_px >= 720
    and target_photo_long_edge_min_px >= 2048 and target_photo_long_edge_max_px <= 2560
    and target_photo_long_edge_min_px <= target_photo_long_edge_max_px),
  constraint frs_positive check (verification_sla_minutes > 0 and geofence_radius_default_m > 0
    and fresh_gallery_window_minutes > 0 and handover_inspection_window_minutes > 0
    and realtime_evidence_sla_minutes > 0 and claim_single_block_minutes_tenths > 0
    and claim_cumulative_window_minutes_tenths > 0
    and opening_tolerance_diameter_mm >= 0 and opening_tolerance_z_center_mm >= 0
    and max_offline_hours > 0 and benchmark_agreement_ttl_hours > 0
    and xray_prefetch_days >= 0 and clock_skew_tolerance_ms > 0),
  constraint frs_semver check (min_client_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$')
);

-- @invariant [INV-03]  @contract [CTR-01] [CTR-04] [CTR-05] [CTR-07] [CTR-08]
create table node2_snapshots (
  id uuid primary key default public.gen_uuid_v7(),     -- snapshot_id
  organization_id uuid not null references organizations(id),
  contract_id text not null check (contract_id in ('CTR-01','CTR-04','CTR-05','CTR-07','CTR-08')),
  direction text not null check (direction in ('CONSUMED','PRODUCED')),
  project_id uuid references projects(id),
  period_key text check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  snapshot_schema_version integer not null check (snapshot_schema_version >= 1),
  rules_version_id uuid not null,
  payload jsonb not null,
  payload_hash char(64) not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  supersedes_snapshot_id uuid references node2_snapshots(id),
  created_at timestamptz not null default now(),
  constraint n2s_direction check (
    (contract_id in ('CTR-04','CTR-05') and direction = 'PRODUCED') or
    (contract_id in ('CTR-01','CTR-07','CTR-08') and direction = 'CONSUMED')),
  constraint n2s_zero_cents check (contract_id not in ('CTR-01','CTR-04','CTR-05') or payload::text !~ '_cents"'),
  unique (organization_id, contract_id, payload_hash)
);
create trigger trg_node2_snapshots_immutable before update or delete on node2_snapshots
  for each row execute function node2.tg_immutable();

-- @invariant [INV-06] [INV-09]
create table project_site_geofences (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  center_lat_e7 integer not null check (center_lat_e7 between -900000000 and 900000000),
  center_lon_e7 integer not null check (center_lon_e7 between -1800000000 and 1800000000),
  radius_m integer not null check (radius_m > 0),
  set_by uuid not null references employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, project_id)
);
```

### 21.3. Шаблоны чек-листов

```sql
-- @invariant [INV-03]
create table checklist_templates (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  template_key text not null,
  version integer not null check (version >= 1),
  kind text not null check (kind in ('DOD','MILESTONE')),
  stage installation_stage not null,
  applies_to text not null,
  gate_code text check (gate_code in ('LASER_AFTER_PLASTER','PRE_CLOSE_CONTAINMENT','UFH_PRE_SCREED','DEAD_TEST',
                                      'UFH_POST_SCREED','DB_ELECTRICAL_TEST','FINAL_HANDOVER','LIVE_TEST','EAC_PROTOCOL_PACK')),
  signer_role text check (signer_role in ('EE','SUPERVISOR','EE_AND_SUPERVISOR')),
  title_ru text not null,
  title_en text not null,
  status text not null default 'DRAFT' check (status in ('DRAFT','ACTIVE','RETIRED')),
  activated_at timestamptz,
  created_by uuid not null references employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, template_key, version),
  constraint ct_kind_shape check (
    (kind = 'DOD' and signer_role is null and gate_code is null) or
    (kind = 'MILESTONE' and signer_role is not null and gate_code is not null)),
  constraint ct_active_stamp check (status = 'DRAFT' or activated_at is not null)
);

create table checklist_template_items (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  template_id uuid not null references checklist_templates(id),
  seq smallint not null check (seq >= 1),
  item_key text not null,
  text_ru text not null,
  text_en text not null,
  min_photos smallint not null default 0 check (min_photos between 0 and 5),
  requires_video boolean not null default false,
  requires_reading boolean not null default false,
  reading_unit text check (reading_unit in ('MM','MOHM','OHM','MS','NM','V','A')),
  reading_scale smallint not null default 0 check (reading_scale between 0 and 4),
  acceptance_rule_key text,
  is_blocking boolean not null default false,
  is_repeating boolean not null default false,
  system_check_key text check (system_check_key in ('NO_UNACKNOWLEDGED_SPEC_ALERT','PULL_LIST_COMPLETE',
        'ASBUILT_PHOTO_COVERAGE','OPENINGS_READY','NO_OPEN_DEFECTS','PROTOCOL_PACK_COMPLETE','PRESCREED_PULL_COMPLETE')),
  created_at timestamptz not null default now(),
  unique (template_id, seq),
  unique (template_id, item_key),
  constraint cti_reading_shape check (requires_reading = (reading_unit is not null))
);

-- активная версия неизменяема; DOD: 3..5 пунктов, пункт №1 = DRAWING_SYNC_CHECK
create or replace function node2.tg_checklist_templates_guard() returns trigger language plpgsql as $$
declare n integer; k text;
begin
  if tg_op = 'UPDATE' and old.status in ('ACTIVE','RETIRED') then
    if new.status = 'RETIRED' and old.status = 'ACTIVE' and
       (to_jsonb(new) - 'status' - 'updated_at' - 'row_version') = (to_jsonb(old) - 'status' - 'updated_at' - 'row_version') then
      return new;
    end if;
    raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: checklist_templates active version is immutable';
  end if;
  if new.status = 'ACTIVE' and new.kind = 'DOD' then
    select count(*) into n from checklist_template_items where template_id = new.id;
    select item_key into k from checklist_template_items where template_id = new.id and seq = 1;
    if n < 3 or n > 5 or k is distinct from 'DRAWING_SYNC_CHECK' then
      raise exception using errcode = 'P0001', message = 'CHECKLIST_TEMPLATE_INVALID: DOD needs 3..5 items and item 1 = DRAWING_SYNC_CHECK';
    end if;
  end if;
  return new;
end $$;
create trigger trg_checklist_templates_immutable before update on checklist_templates
  for each row execute function node2.tg_checklist_templates_guard();
```

```sql
create or replace function node2.tg_template_items_guard() returns trigger language plpgsql as $$
declare s text; t uuid;
begin
  t := case when tg_op = 'DELETE' then old.template_id else new.template_id end;
  select status into s from checklist_templates where id = t;
  if s is distinct from 'DRAFT' then
    raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: checklist_template_items of a non-draft template are immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_checklist_template_items_immutable before insert or update or delete on checklist_template_items
  for each row execute function node2.tg_template_items_guard();
```

### 21.4. Задачи, назначения, доли, нормы

```sql
-- @invariant [INV-02] [INV-04]  @contract [CTR-01]
create table field_tasks (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  origin_project_id uuid references projects(id),                    -- для WARRANTY_DLP (read-only аналитика P5)
  source_snapshot_id uuid references node2_snapshots(id),           -- CTR-01 snapshot (task_origin_kind = BASE_CONTRACT)
  task_key text not null,
  task_origin_kind task_origin_kind not null default 'BASE_CONTRACT',
  norm_maturity_status public.norm_maturity_status not null default 'SHADOW_RUN',
  is_point_of_no_return boolean not null default false,
  is_critical_path boolean not null default false,
  stage installation_stage not null,
  floor_id uuid, room_id uuid, floor_label text, room_label text,   -- идентификаторы Node 1 без FK
  catalog_ref jsonb not null,                                        -- {sku_code | assembly_id}
  opening_id uuid,                                                   -- зависимость от проёма (BUILDER_BWIC)
  qty_milli bigint not null check (qty_milli > 0),
  done_qty_milli bigint not null default 0,
  required_grade text not null check (required_grade in ('Apr','EM','E','AE','EE')),
  cancellation_status cancellation_status not null default 'ACTIVE',
  status text not null default 'PLANNED' check (status in ('PLANNED','ASSIGNED','IN_PROGRESS','BLOCKED_BY_TRADE',
    'SUBMITTED','NEED_INSPECTION','REWORK','ACCEPTED','MILESTONE_CLEARED')),
  z_datum text check (z_datum in ('TOP_OF_BOX_FFL','CENTER_AXIS_FFL')),
  z_mm integer,
  dod_template_key text not null,
  milestone_template_key text,
  source_ref text,
  vo_id uuid,                                                        -- FK добавляется после voice_variation_orders
  parent_task_id uuid references field_tasks(id),
  is_indivisible_team_task boolean not null default false,
  backlog_eligible boolean not null default true,
  planned_start_date date,
  xray_ref jsonb,
  has_sync_conflict boolean not null default false,
  submit_media_state text not null default 'NOT_SUBMITTED'
    check (submit_media_state in ('NOT_SUBMITTED','DEFERRED_MEDIA_PENDING','COMPLETE')),
  started_at timestamptz, started_at_effective timestamptz,
  submitted_at timestamptz, verification_sla_due_at timestamptz, accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, project_id, task_key),
  constraint ft_done_qty check (done_qty_milli >= 0 and done_qty_milli <= qty_milli),
  constraint ft_z_pair check ((z_datum is null) = (z_mm is null)),
  constraint ft_vo_link check (task_origin_kind <> 'EXTRA_WORK' or vo_id is not null),
  constraint ft_warranty_origin check (task_origin_kind <> 'WARRANTY_DLP' or origin_project_id is not null),
  constraint ft_quote_snapshot check (task_origin_kind <> 'BASE_CONTRACT' or source_snapshot_id is not null)
);
create index ft_project_stage_idx on field_tasks (organization_id, project_id, stage, status);

create table task_assignments (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  task_id uuid not null references field_tasks(id),
  employee_id uuid not null references employees(id),
  assignment_role text not null default 'EXECUTOR' check (assignment_role in ('EXECUTOR','CREW_MEMBER')),
  paired_lead_employee_id uuid references employees(id),             -- обязателен для EM (проверка в RPC по CTR-07)
  admission_snapshot_id uuid not null references node2_snapshots(id), -- слепок CTR-07, по которому проверен допуск
  assigned_by uuid not null references employees(id),
  assigned_at timestamptz not null default now(),
  released_at timestamptz, release_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint ta_release_reason check (released_at is null or release_reason is not null)
);
create unique index ta_active_uidx on task_assignments (task_id, employee_id) where released_at is null;

-- @contract [CTR-04]
create table task_crew_splits (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  task_id uuid not null references field_tasks(id),
  split_set_version integer not null check (split_set_version >= 1),
  employee_id uuid not null references employees(id),
  contribution_factor_bps integer not null check (contribution_factor_bps > 0 and contribution_factor_bps <= 10000),
  proposed_by uuid not null references employees(id),
  confirmed_at timestamptz,
  is_current boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (task_id, split_set_version, employee_id)
);

create or replace function node2.tg_crew_split_sum() returns trigger language plpgsql as $$
declare s bigint;
begin
  select coalesce(sum(contribution_factor_bps), 0) into s
    from task_crew_splits where task_id = new.task_id and split_set_version = new.split_set_version;
  if s <> 10000 then
    raise exception using errcode = 'P0001', message = 'CREW_SPLIT_INVALID: sum of contribution_factor_bps must be 10000';
  end if;
  return null;
end $$;
create constraint trigger trg_task_crew_splits_sum after insert or update on task_crew_splits
  deferrable initially deferred for each row execute function node2.tg_crew_split_sum();

-- плановые нормы вынесены из field_tasks: маскирование выполняется RLS  @invariant [INV-04]
create table field_norm_values (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  subject_kind text not null check (subject_kind in ('TASK_SEEDED','REWORK','VO_ESTIMATE','CLIENT_RECOVERY')),
  subject_id uuid not null,                                          -- task_id / rework_id / vo_id / defect_id
  task_id uuid references field_tasks(id),                           -- контекст для проверки назначения
  norm_minutes_tenths integer not null check (norm_minutes_tenths >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, subject_kind, subject_id)
);
```

### 21.5. Чек-листы: запуски, пункты, охват вех

```sql
-- @invariant [INV-03]
create table task_checklist_runs (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  run_kind text not null check (run_kind in ('DOD','MILESTONE')),
  task_id uuid references field_tasks(id),
  project_id uuid not null references projects(id),
  stage installation_stage not null,
  room_id uuid,
  template_id uuid not null references checklist_templates(id),
  template_key text not null,
  template_version integer not null,
  gate_code text,
  pre_cover_verification_mode public.pre_cover_verification_mode not null default 'NONE',
  bore_passability_verified boolean not null default false,
  draw_rope_left_in_place boolean not null default false,
  end_caps_sealed boolean not null default false,
  pre_cover_verified_at timestamptz,
  run_seq integer not null default 1,
  status text not null default 'OPEN' check (status in ('OPEN','SIGNED_MEDIA_PENDING','PASSED','FAILED')),
  started_by uuid references employees(id),
  signed_by_employee_id uuid references employees(id),
  signed_role text check (signed_role in ('EE','SUPERVISOR')),
  signed_at timestamptz,
  submitted_at timestamptz,
  milestone_passed_at timestamptz,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint tcr_shape check ((run_kind = 'DOD' and task_id is not null) or (run_kind = 'MILESTONE' and task_id is null)),
  constraint tcr_passed_stamp check (milestone_passed_at is null or (run_kind = 'MILESTONE' and status = 'PASSED')),
  constraint tcr_precover_conduit_gate check (
    pre_cover_verification_mode <> 'PRE_COVER_CONDUIT_ROPE_AND_CAPS' or status <> 'PASSED'
    or (bore_passability_verified and draw_rope_left_in_place and end_caps_sealed and pre_cover_verified_at is not null)),
  constraint tcr_precover_ir_gate check (
    pre_cover_verification_mode <> 'PRE_COVER_CONTINUITY_IR' or status <> 'PASSED'
    or pre_cover_verified_at is not null),
  constraint tcr_sign_stamp check (run_kind = 'DOD' or status = 'OPEN' or (signed_by_employee_id is not null and signed_role is not null))
);
create unique index tcr_dod_seq_uidx on task_checklist_runs (task_id, run_seq) where run_kind = 'DOD';

create table task_checklist_items (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  run_id uuid not null references task_checklist_runs(id),
  template_item_id uuid references checklist_template_items(id),
  origin text not null default 'TEMPLATE' check (origin in ('TEMPLATE','SPECIAL_EE','SPECIAL_SUPERVISOR')),
  seq smallint not null,
  item_key text not null,
  subject_ref text,                                                  -- метка цепи/комнаты для повторяющихся пунктов
  text_ru text not null,
  text_en text not null,
  min_photos smallint not null default 0,
  requires_video boolean not null default false,
  requires_reading boolean not null default false,
  reading_unit text check (reading_unit in ('MM','MOHM','OHM','MS','NM','V','A')),
  reading_scale smallint not null default 0,
  acceptance_rule_key text,
  is_blocking boolean not null default false,
  state text not null default 'PENDING' check (state in ('PENDING','DONE','FAILED')),
  done_at timestamptz,
  done_by uuid references employees(id),
  reading_value_scaled bigint,                                       -- целое: значение x 10^reading_scale
  instrument_id uuid,                                                -- test_instruments (Node 5), без FK
  reading_verdict text check (reading_verdict in ('PASS','FAIL','NOT_EVALUATED')),
  note text,
  added_by uuid references employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint tci_origin_link check ((origin = 'TEMPLATE') = (template_item_id is not null)),
  constraint tci_special_author check (origin = 'TEMPLATE' or added_by is not null),
  constraint tci_done_reading check (state <> 'DONE' or not requires_reading
                                     or (reading_value_scaled is not null and instrument_id is not null)),
  constraint tci_done_stamp check (state = 'PENDING' or (done_at is not null and done_by is not null))
);
create index tci_run_idx on task_checklist_items (run_id, seq);

create table milestone_run_tasks (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  run_id uuid not null references task_checklist_runs(id),
  task_id uuid not null references field_tasks(id),
  created_at timestamptz not null default now(),
  unique (run_id, task_id)
);

-- спецпункты: не более 2 на запуск; закрытый запуск неизменяем
create or replace function node2.tg_checklist_items_rules() returns trigger language plpgsql as $$
declare locked timestamptz; n integer; r uuid;
begin
  r := case when tg_op = 'DELETE' then old.run_id else new.run_id end;
  select locked_at into locked from task_checklist_runs where id = r;
  if locked is not null then
    raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: checklist run is locked';
  end if;
  if tg_op in ('INSERT','UPDATE') and new.origin <> 'TEMPLATE' then
    select count(*) into n from task_checklist_items
      where run_id = new.run_id and origin <> 'TEMPLATE' and id <> new.id;
    if n >= 2 then
      raise exception using errcode = 'P0001', message = 'CHECKLIST_SPECIAL_LIMIT: at most 2 special items per run';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_task_checklist_items_special_limit before insert or update or delete on task_checklist_items
  for each row execute function node2.tg_checklist_items_rules();
```

### 21.6. Медиа и вердикты QA

```sql
-- @invariant [INV-06] [INV-09]
create table task_media_assets (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  task_id uuid references field_tasks(id),
  floor_id uuid,
  room_id uuid,
  node_id uuid,
  subject_type text not null check (subject_type in ('TASK','CHECKLIST_ITEM','DEFECT','VO','BLOCKED_EVENT',
                                                     'BUILDER_ITEM','PULL_ITEM','INSPECTION','REWORK','HANDOVER','FRICTION_EVENT')),
  subject_id uuid not null,
  checklist_item_id uuid references task_checklist_items(id),
  client_media_id uuid not null,
  captured_by uuid not null references employees(id),
  shift_id uuid,                                                     -- смена Node 5 в статусе ON_SHIFT
  purpose text not null check (purpose in ('DOD_EVIDENCE','MILESTONE_EVIDENCE','AS_BUILT','PULL_PROOF','DEFECT',
    'BASELINE','VO_BEFORE','VO_VOICE','BLOCKER_EVIDENCE','HOLE_VERIFY','INSTRUMENT_VIDEO','REWORK_AFTER',
    'INSPECTION_VISIT','HANDOVER_INSPECTION','FRICTION_EVIDENCE')),
  media_type text not null check (media_type in ('PHOTO','VIDEO','AUDIO')),
  capture_source text not null default 'NATIVE_OS_CAMERA'
    check (capture_source in ('NATIVE_OS_CAMERA','FRESH_ON_SHIFT_GALLERY')),
  capture_freshness_status public.capture_freshness_status not null default 'CAPTURE_FRESH_VERIFIED',
  width_px integer,
  height_px integer,
  resolution_label text not null,
  duration_ms integer check (duration_ms is null or (duration_ms > 0 and duration_ms <= 90000)),
  size_bytes bigint not null check (size_bytes > 0),
  sha256_checksum char(64) not null check (sha256_checksum ~ '^[0-9a-f]{64}$'),
  captured_at_device timestamptz not null,
  exif_datetime_original timestamptz,
  exif_present boolean not null default false,
  gps_captured boolean not null default false,                       -- координаты конверта PWA (navigator.geolocation ON_SHIFT)
  gps_lat_e7 integer, gps_lon_e7 integer, gps_accuracy_dm integer,
  geofence_status text not null check (geofence_status in ('VERIFIED','NO_EXIF','OUT_OF_GEOFENCE')),
  photo_quality_score smallint check (photo_quality_score between 1 and 5),
  state text not null default 'REGISTERED'
    check (state in ('REGISTERED','UPLOADING','R2_COMPLETE','UPLOAD_RETRY','NAS_VERIFIED','QUARANTINED')),
  r2_object_key text, tus_upload_id text, r2_uploaded_at timestamptz,
  nas_path text, nas_sha256 char(64), nas_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, client_media_id),
  constraint tma_photo_min_floor check (
    media_type <> 'PHOTO' or (width_px is not null and height_px is not null
      and greatest(width_px, height_px) >= 1280 and least(width_px, height_px) >= 720
      and greatest(width_px, height_px) <= 2560)),
  constraint tma_gps_shape check (gps_captured = (gps_lat_e7 is not null and gps_lon_e7 is not null)),
  constraint tma_gps_on_shift check (not gps_captured or shift_id is not null),
  constraint tma_geofence_verified check (geofence_status <> 'VERIFIED'
    or (gps_captured and capture_freshness_status = 'CAPTURE_FRESH_VERIFIED')),
  constraint tma_r2_stamp check (state not in ('R2_COMPLETE','NAS_VERIFIED') or (r2_uploaded_at is not null and r2_object_key is not null)),
  constraint tma_nas_stamp check (state <> 'NAS_VERIFIED' or (nas_verified_at is not null and nas_sha256 = sha256_checksum)),
  constraint tma_key_prefix check (r2_object_key is null or r2_object_key like ('org/' || organization_id::text || '/%'))
);
create index tma_task_idx on task_media_assets (task_id, purpose, state);
create trigger trg_task_media_assets_frozen_cols before update on task_media_assets
  for each row execute function node2.tg_frozen_columns(
    'sha256_checksum','captured_at_device','captured_by','gps_lat_e7','gps_lon_e7','gps_captured','capture_source',
    'client_media_id','purpose','media_type','shift_id');

-- append-only  @invariant [INV-03] [INV-06]
create table qa_verdicts (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  task_id uuid not null references field_tasks(id),
  verdict text not null check (verdict in ('APPROVED','NEED_INSPECTION','REWORK')),
  reviewer_employee_id uuid not null references employees(id),
  reviewer_role text not null check (reviewer_role in ('SUPERVISOR','DIRECTOR')),
  review_basis text not null check (review_basis in ('PHOTO_REVIEW','ON_SITE_INSPECTION')),
  photo_quality_score smallint check (photo_quality_score between 1 and 5),
  accepted_qty_milli bigint check (accepted_qty_milli >= 0),
  failed_checklist_item_key text,
  failed_checklist_item_id uuid references task_checklist_items(id),
  defect_qty_milli bigint check (defect_qty_milli > 0),
  reason_text text,
  inspection_due_at timestamptz,
  inspection_completed_at timestamptz,
  supersedes_verdict_id uuid references qa_verdicts(id),
  reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint qv_quality_gate check (not (verdict = 'APPROVED' and review_basis = 'PHOTO_REVIEW'
                                         and (photo_quality_score is null or photo_quality_score <= 2))),
  constraint qv_need_inspection check (verdict <> 'NEED_INSPECTION'
        or (photo_quality_score is not null and inspection_due_at is not null and review_basis = 'PHOTO_REVIEW')),
  constraint qv_rework_shape check (verdict <> 'REWORK' or (failed_checklist_item_key is not null and defect_qty_milli is not null)),
  constraint qv_approved_qty check (verdict <> 'APPROVED' or accepted_qty_milli is not null),
  constraint qv_onsite_chain check (review_basis <> 'ON_SITE_INSPECTION' or supersedes_verdict_id is not null),
  constraint qv_low_score_no_approve check (photo_quality_score is null or photo_quality_score > 1 or verdict = 'NEED_INSPECTION')
);
create index qv_task_idx on qa_verdicts (task_id, reviewed_at desc);
create trigger trg_qa_verdicts_immutable before update or delete on qa_verdicts
  for each row execute function node2.tg_immutable();

-- APPROVED по фото невозможен, пока обязательные медиа не достигли R2_COMPLETE (DEFERRED_MEDIA_PENDING)
create or replace function node2.tg_qa_verdicts_media_gate() returns trigger language plpgsql as $$
begin
  if new.verdict = 'APPROVED' and new.review_basis = 'PHOTO_REVIEW' and exists (
       select 1 from task_media_assets m
       where m.task_id = new.task_id
         and m.purpose in ('DOD_EVIDENCE','MILESTONE_EVIDENCE','AS_BUILT','REWORK_AFTER','INSTRUMENT_VIDEO')
         and m.state in ('REGISTERED','UPLOADING','UPLOAD_RETRY','QUARANTINED')) then
    raise exception using errcode = 'P0001', message = 'MEDIA_MISSING: DEFERRED_MEDIA_PENDING';
  end if;
  return new;
end $$;
create trigger trg_qa_verdicts_media_gate before insert on qa_verdicts
  for each row execute function node2.tg_qa_verdicts_media_gate();
```

### 21.7. Дефекты, `VO`, блокировки, изменения ТЗ

```sql
-- @invariant [INV-06]  @contract [CTR-05]
create table pre_existing_defects (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  room_id uuid,
  task_id uuid references field_tasks(id),
  reported_by uuid not null references employees(id),
  reported_at timestamptz not null default now(),
  defect_kind text not null check (defect_kind in ('PLASTER_DAMAGE','BOX_DAMAGED','CONDUIT_CRUSHED','CABLE_CUT','WALL_NOT_READY','OTHER')),
  description_text text,
  damage_media_id uuid not null references task_media_assets(id),
  baseline_media_id uuid references task_media_assets(id),
  comparison_result text check (comparison_result in ('DAMAGE_CONFIRMED_NEW','PRE_EXISTING_AT_BASELINE','NO_BASELINE','INCONCLUSIVE')),
  comparison_note text,
  evidence_weak boolean not null default false,
  state text not null default 'REPORTED' check (state in ('REPORTED','UNDER_REVIEW','THIRD_PARTY_DAMAGE',
    'CLIENT_RECOVERY','RESTORED','CLOSED','INSTALLER_FAULT','DISMISSED')),
  decision_reason text,
  reviewed_by uuid references employees(id),
  reviewed_at timestamptz,
  recovery_task_id uuid references field_tasks(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint ped_baseline check (comparison_result is null or comparison_result not in ('DAMAGE_CONFIRMED_NEW','PRE_EXISTING_AT_BASELINE')
                                 or baseline_media_id is not null),
  constraint ped_third_party check (state not in ('THIRD_PARTY_DAMAGE','CLIENT_RECOVERY','RESTORED')
                                    or (comparison_result is not null and reviewed_by is not null)),
  constraint ped_weak_reason check (comparison_result is distinct from 'NO_BASELINE' or state in ('REPORTED','UNDER_REVIEW')
                                    or (evidence_weak and decision_reason is not null))
);
create trigger trg_pre_existing_defects_frozen_cols before update on pre_existing_defects
  for each row execute function node2.tg_frozen_columns('damage_media_id','reported_by','reported_at','project_id');

-- @invariant [INV-06]  @contract [CTR-05]
create table voice_variation_orders (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  room_id uuid,
  requested_by uuid not null references employees(id),
  requested_at timestamptz not null default now(),
  source_kind text not null check (source_kind in ('CLIENT_VERBAL','CLIENT_WRITTEN','DESIGNER_REVISION','SITE_CONDITION','DIRECTOR_INSTRUCTION')),
  source_ref text not null,
  voice_note_media_id uuid not null references task_media_assets(id),
  before_photo_media_id uuid not null references task_media_assets(id),
  transcript_text text,
  transcript_status text not null default 'NONE' check (transcript_status in ('NONE','PENDING_APPROVAL','CONFIRMED')),
  transcript_confirmed_by uuid references employees(id),
  state text not null default 'REQUESTED' check (state in ('REQUESTED','ESTIMATED','PRICED_BY_OFFICE','CLIENT_APPROVED',
    'CLIENT_REJECTED','RELEASED_TO_CREW','IN_PROGRESS','COMPLETED','CLOSED','WITHDRAWN')),
  estimated_by uuid references employees(id),
  client_approval_ref text,
  approved_at timestamptz,
  approved_by uuid references employees(id),
  rejected_reason text,
  released_task_id uuid references field_tasks(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint vvo_source_ref check (length(btrim(source_ref)) > 0),
  constraint vvo_approval check (state not in ('CLIENT_APPROVED','RELEASED_TO_CREW','IN_PROGRESS','COMPLETED')
                                 or (approved_at is not null and approved_by is not null and client_approval_ref is not null)),
  constraint vvo_transcript check (transcript_status <> 'CONFIRMED' or transcript_confirmed_by is not null),
  constraint vvo_reject check (state <> 'CLIENT_REJECTED' or rejected_reason is not null)
);
alter table field_tasks add constraint ft_vo_fk foreign key (vo_id) references voice_variation_orders(id);
create trigger trg_voice_variation_orders_frozen_cols before update on voice_variation_orders
  for each row execute function node2.tg_frozen_columns('source_ref','source_kind','voice_note_media_id',
    'before_photo_media_id','requested_by','requested_at');

-- approved_at и client_approval_ref задаются один раз (переход NULL -> значение)
create or replace function node2.tg_vo_approval_once() returns trigger language plpgsql as $$
begin
  if old.approved_at is not null and (new.approved_at is distinct from old.approved_at
     or new.client_approval_ref is distinct from old.client_approval_ref) then
    raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: VO approval is immutable';
  end if;
  return new;
end $$;
create trigger trg_voice_variation_orders_approval_once before update on voice_variation_orders
  for each row execute function node2.tg_vo_approval_once();

create or replace function node2.tg_field_tasks_vo_gate() returns trigger language plpgsql as $$
declare v voice_variation_orders;
begin
  if new.task_origin_kind = 'EXTRA_WORK' and new.status = 'IN_PROGRESS' and old.status is distinct from 'IN_PROGRESS' then
    select * into v from voice_variation_orders where id = new.vo_id;
    if v.id is null or v.approved_at is null or v.client_approval_ref is null then
      raise exception using errcode = 'P0001', message = 'VO_NOT_APPROVED';
    end if;
    if v.before_photo_media_id is null then
      raise exception using errcode = 'P0001', message = 'MEDIA_MISSING: before photo';
    end if;
  end if;
  return new;
end $$;
create trigger trg_field_tasks_vo_gate before update of status on field_tasks
  for each row execute function node2.tg_field_tasks_vo_gate();

create table blocked_events (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  task_id uuid not null references field_tasks(id),
  reported_by uuid not null references employees(id),
  blocked_at timestamptz not null default now(),
  block_reason text not null check (block_reason in ('TRADE_NOT_READY','SUPPLY_MISSING','CLIENT_SUPPLIED_ITEM_MISSING',
    'ACCESS_DENIED','BUILDER_HOLE_NOT_READY','DRAWING_CLARIFICATION','OTHER')),
  reason_text text,
  evidence_media_id uuid not null references task_media_assets(id),
  expected_unblock_on date,
  unblocked_at timestamptz,
  unblocked_by uuid references employees(id),
  backlog_task_id uuid references field_tasks(id),
  state text not null default 'OPEN' check (state in ('OPEN','BACKLOG_ASSIGNED','NO_BACKLOG_ALERTED','RESOLVED')),
  calendar_shift_proposal jsonb,
  proposal_status text not null default 'NONE' check (proposal_status in ('NONE','PENDING_APPROVAL','APPROVED','REJECTED')),
  proposal_decided_by uuid references employees(id),
  proposal_decided_at timestamptz,
  proposal_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint be_other_text check (block_reason <> 'OTHER' or reason_text is not null),
  constraint be_proposal_body check (proposal_status = 'NONE' or calendar_shift_proposal is not null),
  constraint be_proposal_human check (proposal_status not in ('APPROVED','REJECTED')
                                      or (proposal_decided_by is not null and proposal_reason is not null))
);

-- @contract [CTR-05]
create table spec_change_alerts (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  alert_group_id uuid not null,
  project_id uuid not null references projects(id),
  room_id uuid,
  task_id uuid not null references field_tasks(id),
  target_employee_id uuid not null references employees(id),
  change_kind text not null check (change_kind in ('DIMENSION','HEIGHT','SCHEME','FURNITURE','OPENING','OTHER')),
  before_text_ru text not null, before_text_en text not null,
  after_text_ru text not null, after_text_en text not null,
  source_ref text not null check (length(btrim(source_ref)) > 0),
  diagram_media_id uuid references task_media_assets(id),
  issued_by uuid not null references employees(id),
  issued_at timestamptz not null default now(),
  delivered_at timestamptz,
  acknowledged_at timestamptz,
  acknowledged_at_device timestamptz,
  state text not null default 'ISSUED' check (state in ('ISSUED','DELIVERED','ACKNOWLEDGED','VOIDED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint sca_ack_state check ((state = 'ACKNOWLEDGED') = (acknowledged_at is not null)),
  unique (alert_group_id, task_id, target_employee_id)
);
create trigger trg_spec_change_alerts_frozen_cols before update on spec_change_alerts
  for each row execute function node2.tg_frozen_columns('change_kind','before_text_ru','before_text_en','after_text_ru',
    'after_text_en','source_ref','issued_by','issued_at','task_id','target_employee_id');

-- блокирует работу при неподтверждённом оповещении (время эффекта задаёт RPC: set_config('node2.effective_at', ...))
create or replace function node2.tg_field_tasks_spec_alert_gate() returns trigger language plpgsql as $$
declare eff timestamptz := coalesce(nullif(current_setting('node2.effective_at', true), '')::timestamptz, now());
begin
  if (new.status in ('IN_PROGRESS','SUBMITTED') and new.status is distinct from old.status)
     or new.done_qty_milli is distinct from old.done_qty_milli then
    if exists (select 1 from spec_change_alerts a
               where a.task_id = new.id and a.state in ('ISSUED','DELIVERED') and a.issued_at <= eff) then
      raise exception using errcode = 'P0001', message = 'SPEC_ALERT_UNACKNOWLEDGED';
    end if;
  end if;
  return new;
end $$;
create trigger trg_field_tasks_spec_alert_gate before update of status, done_qty_milli on field_tasks
  for each row execute function node2.tg_field_tasks_spec_alert_gate();

-- задача с cancellation_status <> ACTIVE неподвижна (кроме системного приёма CTR-01)
create or replace function node2.tg_field_tasks_cancel_guard() returns trigger language plpgsql as $$
begin
  if old.cancellation_status <> 'ACTIVE' and coalesce(current_setting('node2.ingest', true), '') <> 'on'
     and (new.status is distinct from old.status or new.done_qty_milli is distinct from old.done_qty_milli) then
    raise exception using errcode = 'P0001', message = 'CANCELLED_TASK';
  end if;
  return new;
end $$;
create trigger trg_field_tasks_cancel_guard before update on field_tasks
  for each row execute function node2.tg_field_tasks_cancel_guard();
```

### 21.8. Переделки, замеры норм, проёмы, pull-листы

```sql
-- @invariant [INV-04] [INV-05]  @contract [CTR-04]
create table rework_orders (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  task_id uuid not null references field_tasks(id),
  queue text not null check (queue in ('SELF_REWORK','REWORK_ASSIGNEE')),
  cause_code text not null check (cause_code in ('WORKMANSHIP_DEFECT','UNCOMMUNICATED_CHANGE')),
  fault_employee_id uuid references employees(id),
  assignee_employee_id uuid references employees(id),
  reassign_reason_code text check (reassign_reason_code in ('BUSY_OTHER_SITE','ABSENT_SICK','ABSENT_LEAVE',
    'STAGE_ADMISSION_MISSING','GRADE_INSUFFICIENT','LEFT_COMPANY','CRITICAL_PATH_TIME')),
  failed_checklist_item_key text not null,
  failed_checklist_item_id uuid references task_checklist_items(id),
  defect_qty_milli bigint not null check (defect_qty_milli > 0),
  piece_minutes_eligible boolean not null,
  originating_verdict_id uuid references qa_verdicts(id),
  milestone_run_id uuid references task_checklist_runs(id),
  discovery_context text not null default 'DAILY_REVIEW' check (discovery_context in ('DAILY_REVIEW','SAME_STAGE_MILESTONE',
    'LATER_STAGE_WORK','STAGE_6_TESTING','EAC_INSPECTION','CLIENT_HANDOVER')),
  escaped_qa_defect boolean not null default false,
  escaped_verdict_id uuid references qa_verdicts(id),
  escaped_reviewer_employee_id uuid references employees(id),
  spec_change_alert_id uuid references spec_change_alerts(id),
  change_source_ref text,
  repeat_of_rework_id uuid references rework_orders(id),
  state text not null default 'OPEN' check (state in ('OPEN','ASSIGNED','IN_PROGRESS','SUBMITTED','VERIFIED_OK','FAILED_AGAIN','CLOSED')),
  created_by uuid not null references employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint ro_self_shape check (queue <> 'SELF_REWORK' or (cause_code = 'WORKMANSHIP_DEFECT' and fault_employee_id is not null
      and assignee_employee_id = fault_employee_id and piece_minutes_eligible = false)),
  constraint ro_second_shape check (queue <> 'REWORK_ASSIGNEE' or piece_minutes_eligible = true),
  constraint ro_second_reason check (not (queue = 'REWORK_ASSIGNEE' and cause_code = 'WORKMANSHIP_DEFECT')
                                     or reassign_reason_code is not null),
  constraint ro_uncommunicated check (cause_code <> 'UNCOMMUNICATED_CHANGE'
      or (fault_employee_id is null and queue = 'REWORK_ASSIGNEE'
          and (spec_change_alert_id is not null or change_source_ref is not null))),
  constraint ro_escaped check (not escaped_qa_defect or (escaped_verdict_id is not null and escaped_reviewer_employee_id is not null)),
  constraint ro_assignee check (state = 'OPEN' or assignee_employee_id is not null)
);
create index ro_task_idx on rework_orders (task_id, state);

create or replace function node2.tg_rework_orders_rules() returns trigger language plpgsql as $$
declare v record;
begin
  -- чужой дефект: вина монтажника на задаче с подтверждённым THIRD_PARTY_DAMAGE запрещена
  if new.fault_employee_id is not null and exists (
       select 1 from pre_existing_defects d where d.task_id = new.task_id
         and d.state in ('THIRD_PARTY_DAMAGE','CLIENT_RECOVERY','RESTORED')) then
    raise exception using errcode = 'P0001', message = 'THIRD_PARTY_NO_FAULT';
  end if;
  -- хук escaped_qa_defect
  if tg_op = 'INSERT' and new.discovery_context in ('LATER_STAGE_WORK','STAGE_6_TESTING','EAC_INSPECTION','CLIENT_HANDOVER') then
    select q.id, q.reviewer_employee_id into v from qa_verdicts q
      where q.task_id = new.task_id and q.verdict = 'APPROVED' order by q.reviewed_at desc limit 1;
    if v.id is not null then
      new.escaped_qa_defect := true;
      new.escaped_verdict_id := v.id;
      new.escaped_reviewer_employee_id := v.reviewer_employee_id;
    end if;
  end if;
  return new;
end $$;
create trigger trg_rework_orders_no_fault_on_third_party before insert or update on rework_orders
  for each row execute function node2.tg_rework_orders_rules();

create table rework_advisor_panels (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  rework_id uuid not null references rework_orders(id),
  rules_version_id uuid not null,
  panel jsonb not null,
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint rap_zero_cents check (panel::text !~* 'cents')
);
create trigger trg_rework_advisor_panels_immutable before update or delete on rework_advisor_panels
  for each row execute function node2.tg_immutable();

create table norm_benchmark_sessions (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  task_id uuid not null references field_tasks(id),
  employee_id uuid not null references employees(id),
  agreed_by_director_id uuid not null references employees(id),
  proposed_at timestamptz not null default now(),
  worker_confirmed_at timestamptz,
  agreement_valid_until timestamptz not null,
  agreed_qty_milli bigint not null check (agreed_qty_milli > 0),
  state text not null default 'PROPOSED' check (state in ('PROPOSED','AGREED','RUNNING','PAUSED','STOPPED',
    'VALIDATED','DISCARDED','EXPIRED','CANCELLED')),
  intervals jsonb not null default '[]'::jsonb check (jsonb_typeof(intervals) = 'array'),
  pause_count smallint not null default 0,
  executed_qty_milli bigint,
  volume_clean_confirmed boolean,
  measured_active_ms bigint check (measured_active_ms >= 0),
  measured_minutes_tenths integer check (measured_minutes_tenths >= 0),
  validated_by uuid references employees(id),
  validated_at timestamptz,
  decision_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint nbs_confirmed check (state not in ('AGREED','RUNNING','PAUSED','STOPPED','VALIDATED') or worker_confirmed_at is not null),
  constraint nbs_validated check (state <> 'VALIDATED' or (measured_minutes_tenths is not null and volume_clean_confirmed
      and executed_qty_milli = agreed_qty_milli and validated_by is not null)),
  constraint nbs_discard_reason check (state not in ('DISCARDED','CANCELLED') or decision_reason is not null),
  constraint nbs_not_self_validated check (validated_by is null or validated_by <> employee_id)
);
create unique index nbs_one_active_uidx on norm_benchmark_sessions (employee_id) where state in ('RUNNING','PAUSED');
create trigger trg_norm_benchmark_sessions_frozen_cols before update on norm_benchmark_sessions
  for each row execute function node2.tg_frozen_columns('agreed_by_director_id','agreed_qty_milli','task_id','employee_id','proposed_at');

-- @contract [CTR-01] [CTR-05]
create table builder_work_items (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  opening_id uuid not null,                                          -- Node 1 openings(id), без FK
  source_snapshot_id uuid not null references node2_snapshots(id),
  diameter_mm integer not null check (diameter_mm > 0),
  z_datum text not null default 'CENTER_AXIS_FFL' check (z_datum = 'CENTER_AXIS_FFL'),
  z_center_mm integer not null,
  status text not null default 'ISSUED' check (status in ('ISSUED','BUILDER_HOLE_READY','HOLE_DEVIATION','NOT_DONE',
    'ACCEPTED_AS_IS','BUILDER_REDO_REQUESTED')),
  measured_diameter_mm integer,
  measured_z_center_mm integer,
  verified_by uuid references employees(id),
  verified_at timestamptz,
  verify_media_id uuid references task_media_assets(id),
  decision_reason text,
  decided_by uuid references employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, project_id, opening_id),
  constraint bwi_ready check (status <> 'BUILDER_HOLE_READY' or (verified_at is not null and verify_media_id is not null
      and measured_diameter_mm is not null and measured_z_center_mm is not null)),
  constraint bwi_decision check (status not in ('ACCEPTED_AS_IS','BUILDER_REDO_REQUESTED')
      or (decision_reason is not null and decided_by is not null))
);

create table conduit_pull_items (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  conduit_id uuid not null,                                          -- Node 1 conduit_edges(id), без FK
  plan_node_id uuid,
  layer text not null check (layer in ('FLOOR_RED','CEILING_BLUE')),
  diameter_mm smallint not null check (diameter_mm in (16,20,25,32)),
  wire_tag_code text not null,
  wire_role wire_role not null,
  gauge_mm2_tenths integer not null check (gauge_mm2_tenths in (10,15,25,40,60,100)),
  bs_color bs_color not null,
  owner_task_id uuid not null references field_tasks(id),
  pull_status pull_status not null default 'PLANNED',
  pulled_by uuid references employees(id), pulled_at timestamptz,
  verified_by uuid references employees(id), verified_at timestamptz,
  stripped_at timestamptz,
  strip_reason text check (strip_reason in ('CANCELLED_PRE_START','ABANDONED_IN_PLACE')),
  conductor_disposition conductor_disposition not null default 'ACTIVE_CONDUCTOR',   -- 01 разд. 2.4
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, project_id, conduit_id, wire_tag_code, owner_task_id),
  constraint cpi_strip_pair check ((stripped_at is null) = (strip_reason is null)),
  constraint cpi_physical check ((stripped_at is null and conductor_disposition = 'ACTIVE_CONDUCTOR')
                                 or (stripped_at is not null and conductor_disposition in ('PURGED_UNPULLED','RETAINED_DEAD_ISOLATED'))),
  constraint cpi_pulled check (pull_status = 'PLANNED' or (pulled_by is not null and pulled_at is not null)),
  constraint cpi_verified check (pull_status <> 'VERIFIED' or (verified_by is not null and verified_at is not null
                                                              and verified_by <> pulled_by))
);
create index cpi_conduit_idx on conduit_pull_items (organization_id, project_id, conduit_id) where stripped_at is null;

-- снятие покинутых жил из pull-листов: вызывается rpc_v1_ingest_task_projection в той же транзакции
create or replace function node2.strip_conductors_for_task(p_task uuid, p_reason text) returns integer
language plpgsql security definer set search_path = pg_catalog, public as $$
declare n integer;
begin
  update conduit_pull_items
     set stripped_at = now(), strip_reason = p_reason,
         conductor_disposition = case when pull_status = 'PLANNED' or p_reason = 'CANCELLED_PRE_START'
                                      then 'PURGED_UNPULLED' else 'RETAINED_DEAD_ISOLATED' end::public.conductor_disposition
   where owner_task_id = p_task and stripped_at is null;
  get diagnostics n = row_count;
  return n;
end $$;
```

### 21.9. Табель и журнал мутаций

```sql
-- @invariant [INV-03] [INV-05]  @contract [CTR-04]
create table daily_time_entries (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null references employees(id),
  work_date date not null,
  project_id uuid not null references projects(id),
  task_id uuid references field_tasks(id),
  worked_minutes integer not null check (worked_minutes between 0 and 1440),
  blocked_wait_minutes integer not null default 0 check (blocked_wait_minutes >= 0),
  state text not null default 'DRAFT' check (state in ('DRAFT','SUBMITTED','CONFIRMED')),
  entered_by uuid not null references employees(id),
  confirmed_by uuid references employees(id),
  confirmed_at timestamptz,
  corrects_entry_id uuid references daily_time_entries(id),
  period_key text not null check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  period_frozen boolean not null default false,
  frozen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint dte_blocked_le_worked check (blocked_wait_minutes <= worked_minutes),
  constraint dte_confirmed check (state <> 'CONFIRMED' or (confirmed_by is not null and confirmed_at is not null))
);
create unique index dte_entry_uidx on daily_time_entries
  (employee_id, work_date, project_id, coalesce(task_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where corrects_entry_id is null;

create or replace function node2.tg_daily_time_entries_rules() returns trigger
language plpgsql set search_path = '' as $$
declare s integer;
begin
  if new.frozen_at is not null and not new.period_frozen then
    new.period_frozen := true;
  elsif new.period_frozen and new.frozen_at is null then
    new.frozen_at := now();
  end if;
  select coalesce(sum(e.worked_minutes), 0) into s from public.daily_time_entries e
    where e.employee_id = new.employee_id and e.work_date = new.work_date and e.id <> new.id
      and e.id is distinct from new.corrects_entry_id
      and not exists (select 1 from public.daily_time_entries c where c.corrects_entry_id = e.id);
  if s + new.worked_minutes > 1440 then
    raise exception using errcode = 'P0001', message = 'TIME_ENTRY_DAY_CAP: more than 1440 minutes per day';
  end if;
  return new;
end $$;
create trigger trg_daily_time_entries_frozen before insert or update on daily_time_entries
  for each row execute function node2.tg_daily_time_entries_rules();

create or replace function node2.tg_daily_time_entries_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = 'P0001',
      message = 'HistoricalFreezeError: daily_time_entries is immutable (DELETE)';
  end if;
  if old.period_frozen or old.frozen_at is not null then
    raise exception using errcode = 'P0001',
      message = 'HistoricalFreezeError: period is frozen';
  end if;
  if new.period_frozen and new.frozen_at is null then
    new.frozen_at := now();
  elsif new.frozen_at is not null and not new.period_frozen then
    new.period_frozen := true;
  end if;
  if old.state = 'CONFIRMED' then
    if not new.period_frozen
       or (pg_catalog.to_jsonb(new) - 'period_frozen' - 'frozen_at' - 'updated_at' - 'row_version')
          is distinct from
          (pg_catalog.to_jsonb(old) - 'period_frozen' - 'frozen_at' - 'updated_at' - 'row_version') then
      raise exception using errcode = 'P0001',
        message = 'HistoricalFreezeError: confirmed time entry is immutable; insert a correcting row';
    end if;
  end if;
  return new;
end $$;
create trigger trg_00_daily_time_entries_freeze before update or delete on public.daily_time_entries
  for each row execute function node2.tg_daily_time_entries_freeze();
create trigger trg_00_daily_time_entries_no_delete_stmt before delete on public.daily_time_entries
  for each statement execute function public.fn_forbid_mutation();

-- @invariant [INV-02]  журнал идемпотентности Envelope v1
create table offline_mutation_log (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  client_mutation_id uuid not null,
  envelope_id uuid not null,
  device_id uuid not null,
  employee_id uuid not null references employees(id),
  seq bigint not null,
  kind text not null,
  entity_type text not null,
  entity_id uuid not null,
  base_row_version bigint,
  payload jsonb not null,
  payload_hash char(64) not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  device_captured_at timestamptz not null,
  occurred_at_effective timestamptz not null,
  clock_skew_flag boolean not null default false,
  server_received_at timestamptz not null default now(),
  status text not null check (status in ('APPLIED','CONFLICT_QUEUED','REJECTED')),
  applied_row_version bigint,
  reject_code text,
  conflict jsonb,
  superseded_by_mutation_id uuid,
  resolution text check (resolution in ('APPLY_AS_IS','APPLY_REBASED','DISCARD')),
  resolution_reason text,
  resolved_by uuid references employees(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, client_mutation_id),
  constraint oml_reject_code check (status <> 'REJECTED' or reject_code is not null),
  constraint oml_conflict_body check (status <> 'CONFLICT_QUEUED' or conflict is not null),
  constraint oml_resolution check ((resolution is null) = (resolved_at is null))
);
create index oml_employee_idx on offline_mutation_log (employee_id, seq);
create index oml_conflict_idx on offline_mutation_log (organization_id, entity_id) where status = 'CONFLICT_QUEUED' and resolved_at is null;
create trigger trg_offline_mutation_log_frozen_cols before update on offline_mutation_log
  for each row execute function node2.tg_frozen_columns('client_mutation_id','payload','payload_hash','kind','entity_id',
    'device_captured_at','employee_id','seq','envelope_id');
create trigger trg_offline_mutation_log_no_delete before delete on offline_mutation_log
  for each row execute function node2.tg_immutable();

-- @invariant [INV-02] [INV-04]  @contract [CTR-04]
-- Двусторонняя передача участка простым языком между личными BYOD-смартфонами (§18.3)
create table public.task_handover_pacts (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references public.organizations(id),
  project_id uuid not null references public.projects(id),
  task_id uuid not null references public.field_tasks(id),
  room_id uuid,
  outgoing_employee_id uuid references public.employees(id),
  outgoing_unreachable boolean not null default false,
  outgoing_confirmed_at timestamptz,
  incoming_employee_id uuid not null references public.employees(id),
  handover_mode public.handover_mode not null,
  handover_token char(6),
  incoming_confirmed_at timestamptz,
  inspection_window_opened_at timestamptz,
  inspection_window_expires_at timestamptz,
  flagged_defect_count integer not null default 0 check (flagged_defect_count >= 0),
  state text not null default 'PENDING_INCOMING'
    check (state in ('PENDING_INCOMING','INSPECTION_OPEN','COMPLETED','SUPERSEDED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint thp_outgoing_shape check (outgoing_unreachable or outgoing_employee_id is not null),
  constraint thp_distinct_peers check (outgoing_employee_id is null or outgoing_employee_id <> incoming_employee_id),
  constraint thp_trust_requires_outgoing check (handover_mode <> 'TRUST_FAST_TRACK'
    or (not outgoing_unreachable and outgoing_confirmed_at is not null)),
  constraint thp_window_bounds check (handover_mode <> 'INCOMING_INSPECTION_WINDOW'
    or (inspection_window_opened_at is not null and inspection_window_expires_at > inspection_window_opened_at))
);
create index thp_task_idx on public.task_handover_pacts (organization_id, task_id, state);

-- @invariant [INV-01] [INV-02]  @contract [CTR-05]
-- Ступень 1 фильтра помех: микро-простои и проверка Real-Time Evidence SLA (§7.5)
create table public.project_friction_events (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references public.organizations(id),
  project_id uuid not null references public.projects(id),
  task_id uuid references public.field_tasks(id),
  blocked_event_id uuid references public.blocked_events(id),
  reported_by uuid not null references public.employees(id),
  friction_reason text not null,
  is_critical_path boolean not null default false,
  duration_minutes_tenths integer not null check (duration_minutes_tenths > 0),
  event_started_at timestamptz not null,
  evidence_captured_at timestamptz,
  evidence_sla_met boolean not null default false,
  severity public.signal_severity not null default 'SILENT_LEDGER_TAG',
  claim_candidate_id uuid,                                           -- FK ниже на claim_candidates(id)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1
);
create index pfe_project_idx on public.project_friction_events (organization_id, project_id, event_started_at);

-- Ступень 2 фильтра помех: карточка управленческого сигнала CLAIM_CANDIDATE (VO / EOT, §7.5)
create table public.claim_candidates (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references public.organizations(id),
  project_id uuid not null references public.projects(id),
  claim_kind public.claim_candidate_kind not null,
  trigger_reason text not null check (trigger_reason in ('SINGLE_BLOCK_THRESHOLD','CRITICAL_PATH','CUMULATIVE_WINDOW')),
  accumulated_minutes_tenths integer not null check (accumulated_minutes_tenths > 0),
  all_evidence_sla_met boolean not null default false,
  severity public.signal_severity not null default 'DECISION_SIGNAL' check (severity = 'DECISION_SIGNAL'),
  status text not null default 'OPEN' check (status in ('OPEN','PROMOTED_TO_VO_EOT','DISMISSED')),
  decided_by uuid references public.employees(id),
  decided_at timestamptz,
  decision_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint cc_decision_reason check (status = 'OPEN'
    or (decided_by is not null and decided_at is not null and length(btrim(decision_reason)) >= 3))
);
alter table public.project_friction_events add constraint fk_pfe_claim_candidate
  foreign key (claim_candidate_id) references public.claim_candidates(id);
create index cc_project_status_idx on public.claim_candidates (organization_id, project_id, status);
```

### 21.10. `ENABLE` + `FORCE ROW LEVEL SECURITY`, версии строк, права

```sql
-- @invariant [INV-02]
do $$
declare t text;
begin
  foreach t in array array[
    'field_runtime_settings','node2_snapshots','project_site_geofences','checklist_templates','checklist_template_items',
    'field_tasks','task_assignments','task_crew_splits','field_norm_values','task_checklist_runs','task_checklist_items',
    'milestone_run_tasks','task_media_assets','qa_verdicts','pre_existing_defects','voice_variation_orders',
    'blocked_events','spec_change_alerts','rework_orders','rework_advisor_panels','norm_benchmark_sessions',
    'builder_work_items','conduit_pull_items','daily_time_entries','offline_mutation_log',
    'task_handover_pacts','project_friction_events','claim_candidates']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;

  -- версия строки и updated_at на изменяемых таблицах
  foreach t in array array[
    'field_runtime_settings','project_site_geofences','checklist_templates','field_tasks','task_assignments',
    'task_crew_splits','field_norm_values','task_checklist_runs','task_checklist_items','task_media_assets',
    'pre_existing_defects','voice_variation_orders','blocked_events','spec_change_alerts','rework_orders',
    'norm_benchmark_sessions','builder_work_items','conduit_pull_items','daily_time_entries',
    'task_handover_pacts','project_friction_events','claim_candidates']
  loop
    execute format('create trigger trg_%s_row_version before update on public.%I
                    for each row execute function node2.tg_bump_row_version()', t, t);
  end loop;
end $$;

-- прямые записи офисных ролей (остальные записи — только через RPC SECURITY DEFINER)
grant insert, update on checklist_templates, checklist_template_items, rework_orders, project_site_geofences to authenticated;
grant insert on qa_verdicts, spec_change_alerts to authenticated;
grant update on field_runtime_settings to authenticated;
```

### 21.11. Политики `RLS`

Ключи прав узла (`auth_guard.has_perm`): `field.read`, `field.read_own`, `field.sync`, `field.vo.write`, `field.lead.write`, `field.ingest`, `qa.verdict.write`, `qa.milestone.write`, `qa.rework.write`, `qa.dispatch.write`, `qa.spec_change.write`, `qa.template.write`, `qa.geofence.write`, `qa.conflict.write`, `qa.snapshot.publish`, `rules.field_runtime.write` (раздаются по матрице §24.1). Все политики включают `auth_guard.session_is_live()` и проверку организации через `node2.row_ok`.

```sql
-- ===== field_tasks =====
create policy field_tasks_sel_eng on field_tasks for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy field_tasks_sel_own on field_tasks for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(id));

-- ===== task_assignments / task_crew_splits =====
create policy task_assignments_sel_eng on task_assignments for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_assignments_sel_own on task_assignments for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(task_id));
create policy task_crew_splits_sel_eng on task_crew_splits for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_crew_splits_sel_own on task_crew_splits for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(task_id));

-- ===== field_norm_values: маскирование норм (WORKER_VIEW и SHADOW_RUN) =====
create policy field_norm_values_sel_eng on field_norm_values for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy field_norm_values_sel_own on field_norm_values for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and not node2.norms_masked(organization_id)
         and task_id is not null and node2.is_assigned(task_id)
         and exists (select 1 from field_tasks ft where ft.id = task_id and ft.norm_maturity_status = 'LIVE_VALIDATED'));

-- ===== шаблоны =====
create policy checklist_templates_sel on checklist_templates for select to authenticated
  using (node2.row_ok(organization_id, 'field.read') or
         (node2.row_ok(organization_id, 'field.read_own') and status = 'ACTIVE'));
create policy checklist_templates_ins on checklist_templates for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.template.write') and created_by = auth.uid());
create policy checklist_templates_upd on checklist_templates for update to authenticated
  using (node2.row_ok(organization_id, 'qa.template.write'))
  with check (node2.row_ok(organization_id, 'qa.template.write'));
create policy checklist_template_items_sel on checklist_template_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read') or node2.row_ok(organization_id, 'field.read_own'));
create policy checklist_template_items_ins on checklist_template_items for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.template.write'));
create policy checklist_template_items_upd on checklist_template_items for update to authenticated
  using (node2.row_ok(organization_id, 'qa.template.write'))
  with check (node2.row_ok(organization_id, 'qa.template.write'));

-- ===== запуски и пункты чек-листов =====
create policy task_checklist_runs_sel_eng on task_checklist_runs for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_checklist_runs_sel_own on task_checklist_runs for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and ((run_kind = 'DOD' and node2.is_assigned(task_id)) or (run_kind = 'MILESTONE' and node2.milestone_run_visible(id))));
create policy task_checklist_items_sel_eng on task_checklist_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_checklist_items_sel_own on task_checklist_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and exists (select 1 from task_checklist_runs r where r.id = run_id));   -- наследует видимость запуска (security_invoker)
create policy milestone_run_tasks_sel_eng on milestone_run_tasks for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy milestone_run_tasks_sel_own on milestone_run_tasks for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(task_id));

-- ===== медиа =====
create policy task_media_assets_sel_eng on task_media_assets for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_media_assets_sel_own on task_media_assets for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and (captured_by = auth.uid() or (task_id is not null and node2.is_assigned(task_id))));

-- ===== вердикты QA =====
create policy qa_verdicts_sel_eng on qa_verdicts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy qa_verdicts_sel_own on qa_verdicts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(task_id));
create policy qa_verdicts_ins on qa_verdicts for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.verdict.write') and reviewer_employee_id = auth.uid());

-- ===== чужие дефекты, VO, блокировки =====
create policy pre_existing_defects_sel_eng on pre_existing_defects for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy pre_existing_defects_sel_own on pre_existing_defects for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and (reported_by = auth.uid() or (task_id is not null and node2.is_assigned(task_id))));
create policy voice_variation_orders_sel_eng on voice_variation_orders for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy voice_variation_orders_sel_own on voice_variation_orders for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and requested_by = auth.uid());
create policy blocked_events_sel_eng on blocked_events for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy blocked_events_sel_own on blocked_events for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(task_id));

-- ===== изменения ТЗ =====
create policy spec_change_alerts_sel_eng on spec_change_alerts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy spec_change_alerts_sel_own on spec_change_alerts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and target_employee_id = auth.uid());
create policy spec_change_alerts_ins on spec_change_alerts for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.spec_change.write') and issued_by = auth.uid() and state = 'ISSUED');

-- ===== переделки =====
create policy rework_orders_sel_eng on rework_orders for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy rework_orders_sel_own on rework_orders for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and (assignee_employee_id = auth.uid() or fault_employee_id = auth.uid()));
create policy rework_orders_ins on rework_orders for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.rework.write') and created_by = auth.uid());
create policy rework_orders_upd on rework_orders for update to authenticated
  using (node2.row_ok(organization_id, 'qa.rework.write'))
  with check (node2.row_ok(organization_id, 'qa.rework.write'));
create policy rework_advisor_panels_sel on rework_advisor_panels for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));                    -- только ENGINEERING_VIEW

-- ===== замеры норм, проёмы, pull-листы =====
create policy norm_benchmark_sessions_sel_eng on norm_benchmark_sessions for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy norm_benchmark_sessions_sel_own on norm_benchmark_sessions for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and employee_id = auth.uid());
create policy builder_work_items_sel_eng on builder_work_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy builder_work_items_sel_own on builder_work_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_on_project(project_id));
create policy conduit_pull_items_sel_eng on conduit_pull_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy conduit_pull_items_sel_own on conduit_pull_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_on_project(project_id));

-- ===== табель =====
create policy daily_time_entries_sel_eng on daily_time_entries for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy daily_time_entries_sel_own on daily_time_entries for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and employee_id = auth.uid());

-- ===== журнал мутаций =====
create policy offline_mutation_log_sel_eng on offline_mutation_log for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy offline_mutation_log_sel_own on offline_mutation_log for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and employee_id = auth.uid());

-- ===== параметры, геозоны, слепки =====
create policy field_runtime_settings_sel on field_runtime_settings for select to authenticated
  using (node2.row_ok(organization_id, 'field.read') or node2.row_ok(organization_id, 'field.read_own'));
create policy field_runtime_settings_upd on field_runtime_settings for update to authenticated
  using (node2.row_ok(organization_id, 'rules.field_runtime.write'))
  with check (node2.row_ok(organization_id, 'rules.field_runtime.write'));
create policy project_site_geofences_sel on project_site_geofences for select to authenticated
  using (node2.row_ok(organization_id, 'field.read')
         or (node2.row_ok(organization_id, 'field.read_own') and node2.is_on_project(project_id)));
create policy project_site_geofences_ins on project_site_geofences for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.geofence.write') and set_by = auth.uid());
create policy project_site_geofences_upd on project_site_geofences for update to authenticated
  using (node2.row_ok(organization_id, 'qa.geofence.write'))
  with check (node2.row_ok(organization_id, 'qa.geofence.write'));
create policy node2_snapshots_sel on node2_snapshots for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));

-- ===== передача участков и двухступенчатый фильтр помех -> CLAIM_CANDIDATE =====
create policy task_handover_pacts_sel_eng on task_handover_pacts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_handover_pacts_sel_own on task_handover_pacts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and (outgoing_employee_id = auth.uid() or incoming_employee_id = auth.uid() or node2.is_assigned(task_id)));
create policy project_friction_events_sel_eng on project_friction_events for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy project_friction_events_sel_own on project_friction_events for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and reported_by = auth.uid());
create policy claim_candidates_sel_eng on claim_candidates for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy claim_candidates_upd_dir on claim_candidates for update to authenticated
  using (node2.row_ok(organization_id, 'qa.dispatch.write'))
  with check (node2.row_ok(organization_id, 'qa.dispatch.write'));
```

### 21.12. Функция статуса шлюза холда

```sql
-- @contract [CTR-04]
create or replace function node2.escrow_gate_status(p_task uuid) returns text
language sql stable security definer set search_path = pg_catalog, public as $$
  select case
    when t.milestone_template_key is null then 'NO_GATE'
    when exists (select 1 from rework_orders r where r.task_id = t.id and r.state <> 'CLOSED') then 'GATE_FAILED'
    when exists (select 1 from milestone_run_tasks m join task_checklist_runs r on r.id = m.run_id
                 where m.task_id = t.id and r.status = 'FAILED') then 'GATE_FAILED'
    when t.status in ('ACCEPTED','MILESTONE_CLEARED')
         and exists (select 1 from milestone_run_tasks m where m.task_id = t.id)
         and not exists (select 1 from milestone_run_tasks m join task_checklist_runs r on r.id = m.run_id
                         where m.task_id = t.id and r.status <> 'PASSED') then 'GATE_PASSED'
    else 'GATE_PENDING'
  end
  from field_tasks t where t.id = p_task
$$;
```

---

## 22. Проекции (`security_invoker`)

Представления выполняются с правами вызывающего, поэтому `RLS` базовых таблиц определяет видимость. Прямой `SELECT` по базовым таблицам ролями без права возвращает `0 rows`.

```sql
-- ===== WORKER_VIEW  (Apr, EM, E, AE) =====
create view worker_tasks_v with (security_invoker = true) as
select ft.id as task_id, ft.project_id, ft.task_key, ft.task_origin_kind, ft.stage, ft.floor_id, ft.room_id,
       ft.floor_label, ft.room_label, ft.catalog_ref, ft.opening_id, ft.qty_milli, ft.done_qty_milli,
       ft.status, ft.cancellation_status, ft.z_datum, ft.z_mm, ft.dod_template_key, ft.xray_ref,
       ft.is_indivisible_team_task, ft.has_sync_conflict, ft.submit_media_state, ft.row_version, ft.updated_at,
       nv.norm_minutes_tenths as planned_norm_minutes_tenths      -- NULL при mask_norms_in_field_app = TRUE
from field_tasks ft
left join field_norm_values nv on nv.subject_kind = 'TASK_SEEDED' and nv.subject_id = ft.id;

create view worker_checklist_v with (security_invoker = true) as
select i.id as item_id, i.run_id, r.run_kind, r.task_id, r.status as run_status, i.seq, i.item_key, i.subject_ref,
       i.text_ru, i.text_en, i.origin, i.min_photos, i.requires_video, i.requires_reading, i.reading_unit,
       i.reading_scale, i.is_blocking, i.state, i.reading_value_scaled, i.reading_verdict, i.row_version
from task_checklist_items i join task_checklist_runs r on r.id = i.run_id;

create view live_pull_list_v with (security_invoker = true) as
select p.id as conduit_pull_item_id, p.project_id, p.conduit_id, p.plan_node_id, p.layer, p.diameter_mm,
       p.wire_tag_code, p.wire_role, p.gauge_mm2_tenths, p.bs_color, p.owner_task_id, p.pull_status,
       p.pulled_at, p.verified_at, p.row_version
from conduit_pull_items p where p.stripped_at is null;

create view conduit_pull_summary_v with (security_invoker = true) as
select p.project_id, p.conduit_id,
       count(*) filter (where p.stripped_at is null and p.pull_status = 'PLANNED')  as planned_count,
       count(*) filter (where p.stripped_at is null and p.pull_status = 'PULLED')   as pulled_count,
       count(*) filter (where p.stripped_at is null and p.pull_status = 'VERIFIED') as verified_count,
       count(*) filter (where p.conductor_disposition = 'RETAINED_DEAD_ISOLATED')    as remains_in_place_count
from conduit_pull_items p group by p.project_id, p.conduit_id;

create view worker_alerts_v with (security_invoker = true) as
select a.id as alert_id, a.task_id, a.room_id, a.change_kind, a.before_text_ru, a.before_text_en,
       a.after_text_ru, a.after_text_en, a.source_ref, a.state, a.issued_at, a.delivered_at, a.acknowledged_at
from spec_change_alerts a;

create view worker_rework_v with (security_invoker = true) as          -- без нормы, без advisor_panel
select r.id as rework_id, r.task_id, r.queue, r.state, r.failed_checklist_item_key, r.defect_qty_milli,
       r.piece_minutes_eligible, r.cause_code, r.row_version
from rework_orders r;

-- ===== ENGINEERING_VIEW  (EE, SUPERVISOR, DIRECTOR; ноль *_cents) =====
create view engineering_tasks_v with (security_invoker = true) as
select ft.*, nv.norm_minutes_tenths as seeded_norm_minutes_tenths, node2.escrow_gate_status(ft.id) as escrow_gate_status
from field_tasks ft
left join field_norm_values nv on nv.subject_kind = 'TASK_SEEDED' and nv.subject_id = ft.id;

create view qa_queue_v with (security_invoker = true) as
select ft.id as task_id, ft.project_id, ft.task_key, ft.stage, ft.room_label, ft.status, ft.submitted_at,
       ft.is_point_of_no_return, ft.verification_sla_due_at, ft.submit_media_state,
       case when ft.verification_sla_due_at is null then 'ON_TIME'
            when now() >= ft.verification_sla_due_at then 'OVERDUE_ALERT'
            when now() >= ft.verification_sla_due_at - (ft.verification_sla_due_at - ft.submitted_at) / 4 then 'DUE_SOON'
            else 'ON_TIME' end as sla_state,                          -- только сигнал, статус задачи не меняется
       (select count(*) from task_media_assets m where m.task_id = ft.id
          and (m.geofence_status <> 'VERIFIED' or m.capture_freshness_status <> 'CAPTURE_FRESH_VERIFIED')) as media_flag_count
from field_tasks ft
where ft.status in ('SUBMITTED','NEED_INSPECTION')
  and (ft.is_point_of_no_return = true or ft.status = 'NEED_INSPECTION'); -- фокус удалённой очереди строго на точках невозврата

create view engineering_rework_panel_v with (security_invoker = true) as
select r.id as rework_id, r.task_id, r.queue, r.cause_code, r.fault_employee_id, r.assignee_employee_id,
       r.reassign_reason_code, r.failed_checklist_item_key, r.state, r.escaped_qa_defect,
       nv.norm_minutes_tenths as w_rework_minutes_tenths,
       (select p.panel from rework_advisor_panels p where p.rework_id = r.id order by p.generated_at desc limit 1) as advisor_panel
from rework_orders r
left join field_norm_values nv on nv.subject_kind = 'REWORK' and nv.subject_id = r.id;

create view norm_benchmark_comparison_v with (security_invoker = true) as
select s.id as session_id, s.task_id, s.employee_id, s.executed_qty_milli, s.measured_minutes_tenths,
       ((nv.norm_minutes_tenths::bigint * s.executed_qty_milli + ft.qty_milli / 2) / ft.qty_milli) as seeded_prorated_minutes_tenths,
       case when nv.norm_minutes_tenths = 0 then null else
         ((s.measured_minutes_tenths::bigint - ((nv.norm_minutes_tenths::bigint * s.executed_qty_milli + ft.qty_milli / 2) / ft.qty_milli))
          * 10000) / ((nv.norm_minutes_tenths::bigint * s.executed_qty_milli + ft.qty_milli / 2) / ft.qty_milli) end as delta_bps
from norm_benchmark_sessions s
join field_tasks ft on ft.id = s.task_id
join field_norm_values nv on nv.subject_kind = 'TASK_SEEDED' and nv.subject_id = ft.id
where s.state = 'VALIDATED';

create view node2_worked_hours_v with (security_invoker = true) as
select e.employee_id, e.work_date, e.period_key, sum(e.worked_minutes) as worked_minutes
from daily_time_entries e
where e.state = 'CONFIRMED' and not exists (select 1 from daily_time_entries c where c.corrects_entry_id = e.id)
group by e.employee_id, e.work_date, e.period_key;

grant select on worker_tasks_v, worker_checklist_v, live_pull_list_v, conduit_pull_summary_v, worker_alerts_v, worker_rework_v,
                engineering_tasks_v, qa_queue_v, engineering_rework_panel_v, norm_benchmark_comparison_v,
                node2_worked_hours_v to authenticated;
```

Замечания к проекциям:

1. `worker_tasks_v.planned_norm_minutes_tenths` — `NULL` при маскировании, потому что политика `field_norm_values_sel_own` возвращает `0 rows`.
2. `engineering_tasks_v` не содержит денежных колонок; статическая проверка `*_cents` в `Node 2` дополняется тестом `information_schema`: ни в одной таблице и представлении узла нет колонки с суффиксом `_cents`.
3. Для ролей `ESTIMATOR` и `ACCOUNTANT` все представления возвращают `0 rows` (нет ни `field.read`, ни `field.read_own`).
4. `node2_worked_hours_v` — вход функции публикации `[CTR-04]`; видимость строк определяют политики `daily_time_entries` (исполнитель видит только своё, `EE` / `SUPERVISOR` / `DIRECTOR` — все по `field.read`).

---

## 23. `SQL`-контракты `RPC`

```sql
grant usage on schema node2 to authenticated;
grant execute on function node2.row_ok(uuid, text), node2.is_assigned(uuid), node2.is_on_project(uuid),
                          node2.norms_masked(uuid), node2.milestone_run_visible(uuid),
                          node2.escrow_gate_status(uuid) to authenticated;
```

### 23.1. `rpc_v1_sync_field_mutations`

```sql
-- @invariant [INV-02] [INV-03] [INV-06]  @contract [CTR-04] [CTR-05]
create or replace function public.rpc_v1_sync_field_mutations(p_envelope jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid := auth_guard.org_id();
  v_emp     uuid := auth.uid();
  v_cfg     public.field_runtime_settings;
  v_m       jsonb;
  v_cmid    uuid;
  v_hash    text;
  v_dup     public.offline_mutation_log;
  v_eff     timestamptz;
  v_off_ms  bigint;
  v_res     jsonb;
  v_results jsonb := '[]'::jsonb;
  v_by_id   jsonb := '{}'::jsonb;                    -- client_mutation_id -> статус внутри пакета
  v_dep     text;
  v_dep_st  text;
  v_conflict boolean := false;
  v_deferred jsonb := '[]'::jsonb;
begin
  if not auth_guard.session_is_live() then            -- 0-секундный kill-switch
    raise exception using errcode = 'DK401', message = 'SESSION_REVOKED';
  end if;
  if not auth_guard.has_perm('field.sync') then
    raise exception using errcode = '42501', message = 'PERMISSION_DENIED';
  end if;

  perform node2.validate_envelope(p_envelope, v_org, v_emp);     -- структура, batch <= 20, seq, employee_id = auth.uid()
  select * into v_cfg from public.field_runtime_settings where organization_id = v_org;

  if node2.semver_lt(p_envelope ->> 'client_app_version', v_cfg.min_client_version) then
    return jsonb_build_object('envelope_id', p_envelope ->> 'envelope_id', 'batch_status', 'UPGRADE_REQUIRED',
                              'min_client_version', v_cfg.min_client_version, 'server_time', now(),
                              'has_sync_conflict', false, 'results', '[]'::jsonb, 'deferred_media', '[]'::jsonb);
  end if;

  v_off_ms := (p_envelope #>> '{device_clock,server_clock_offset_ms}')::bigint;

  for v_m in select e.value from jsonb_array_elements(p_envelope -> 'batch') as e(value)
             order by (e.value ->> 'seq')::bigint
  loop
    v_cmid := (v_m ->> 'client_mutation_id')::uuid;
    v_hash := pg_catalog.encode(extensions.digest(pg_catalog.convert_to(node2.canonical_json(v_m -> 'payload'), 'UTF8'), 'sha256'), 'hex');
    v_eff  := (v_m ->> 'created_at_device')::timestamptz + v_off_ms * interval '1 millisecond';

    -- 1) идемпотентность
    select * into v_dup from public.offline_mutation_log where organization_id = v_org and client_mutation_id = v_cmid;
    if found then
      v_res := case when v_dup.payload_hash = v_hash
        then jsonb_build_object('client_mutation_id', v_cmid, 'status', 'ALREADY_APPLIED', 'original_status', v_dup.status,
               'entity_id', v_dup.entity_id, 'server_row_version', v_dup.applied_row_version,
               'reject_code', v_dup.reject_code, 'conflict', v_dup.conflict)
        else jsonb_build_object('client_mutation_id', v_cmid, 'status', 'REJECTED', 'reject_code', 'IDEMPOTENCY_PAYLOAD_MISMATCH')
      end;
      v_results := v_results || v_res;
      v_by_id := v_by_id || jsonb_build_object(v_cmid::text, v_res ->> 'status');
      continue;
    end if;

    -- 2) зависимости
    v_res := null;
    for v_dep in select jsonb_array_elements_text(coalesce(v_m -> 'depends_on', '[]'::jsonb)) loop
      v_dep_st := coalesce(v_by_id ->> v_dep,
                  (select l.status from public.offline_mutation_log l where l.organization_id = v_org and l.client_mutation_id = v_dep::uuid));
      if v_dep_st = 'REJECTED' then
        v_res := jsonb_build_object('status', 'REJECTED', 'reject_code', 'DEPENDENCY_REJECTED'); exit;
      elsif v_dep_st = 'CONFLICT_QUEUED' then
        v_res := jsonb_build_object('status', 'CONFLICT_QUEUED', 'conflict', jsonb_build_object('reason_code', 'DEPENDENCY_CONFLICT')); exit;
      end if;
    end loop;

    -- 3) применение в собственной субтранзакции (partial success)
    if v_res is null then
      begin
        perform set_config('node2.effective_at', v_eff::text, true);
        v_res := node2.apply_mutation(v_org, v_emp, v_m, v_eff, v_cfg);   -- диспетчер по kind, см. §3.3
      exception when others then
        v_res := jsonb_build_object('status', 'REJECTED', 'reject_code', node2.map_reject_code(sqlstate, sqlerrm));
      end;
    end if;

    -- 4) журнал (append-only)
    insert into public.offline_mutation_log
      (organization_id, client_mutation_id, envelope_id, device_id, employee_id, seq, kind, entity_type, entity_id,
       base_row_version, payload, payload_hash, device_captured_at, occurred_at_effective, clock_skew_flag,
       status, applied_row_version, reject_code, conflict)
    values
      (v_org, v_cmid, (p_envelope ->> 'envelope_id')::uuid, (p_envelope ->> 'device_id')::uuid, v_emp,
       (v_m ->> 'seq')::bigint, v_m ->> 'kind', v_m ->> 'entity_type', (v_m ->> 'entity_id')::uuid,
       (v_m ->> 'base_row_version')::bigint, v_m -> 'payload', v_hash,
       (v_m ->> 'created_at_device')::timestamptz, v_eff,
       abs(extract(epoch from ((p_envelope #>> '{device_clock,sent_at_device}')::timestamptz
                               + v_off_ms * interval '1 millisecond' - now())) * 1000) > v_cfg.clock_skew_tolerance_ms,
       v_res ->> 'status', (v_res ->> 'server_row_version')::bigint, v_res ->> 'reject_code', v_res -> 'conflict');

    v_conflict := v_conflict or (v_res ->> 'status' = 'CONFLICT_QUEUED');
    if v_res -> 'post_flags' ? 'DEFERRED_MEDIA_PENDING' then
      v_deferred := v_deferred || coalesce(v_m -> 'media_refs', '[]'::jsonb);
    end if;
    v_results := v_results || (v_res || jsonb_build_object('client_mutation_id', v_cmid));
    v_by_id := v_by_id || jsonb_build_object(v_cmid::text, v_res ->> 'status');
  end loop;

  perform set_config('node2.effective_at', '', true);
  return jsonb_build_object('envelope_id', p_envelope ->> 'envelope_id', 'batch_status', 'PROCESSED',
                            'server_time', now(), 'min_client_version', v_cfg.min_client_version,
                            'has_sync_conflict', v_conflict, 'results', v_results, 'deferred_media', v_deferred);
end $$;

revoke all on function public.rpc_v1_sync_field_mutations(jsonb) from public, anon;
grant execute on function public.rpc_v1_sync_field_mutations(jsonb) to authenticated;
alter function public.rpc_v1_sync_field_mutations(jsonb) owner to app_rpc;
```

Диспетчер `node2.apply_mutation(p_org uuid, p_emp uuid, p_m jsonb, p_eff timestamptz, p_cfg field_runtime_settings) returns jsonb` содержит `CASE (p_m ->> 'kind')` по значениям §3.3; каждая ветка вызывает функцию `node2.apply_<kind_lower>`, которая (1) проверяет роль и назначение, (2) сравнивает `base_row_version` с `row_version` сущности по политике конфликта §3.3 и при расхождении возвращает `{status: CONFLICT_QUEUED, conflict: {...}}` и ставит `has_sync_conflict = TRUE`, (3) выполняет изменение, (4) возвращает `{status: APPLIED, entity_id, server_row_version, post_flags}`. Исключения домена несут `message` с `reject_code` (`VO_NOT_APPROVED`, `SPEC_ALERT_UNACKNOWLEDGED`, `CANCELLED_TASK`, `PERIOD_FROZEN`, `CREW_SPLIT_INVALID`, `MEDIA_MISSING`, `INSTRUMENT_NOT_CALIBRATED`, ...), которые `node2.map_reject_code` преобразует в значение `reject_code` ответа. Проверка `ON_SHIFT` для GPS-метаданных (`MEDIA_REGISTER`) использует `auth_guard.is_on_shift(p_employee_id uuid, p_at timestamptz) returns boolean` (дом — `05`).

### 23.2. Остальные `RPC` узла

| Функция | Аргументы | Возврат | Право | Назначение |
| :--- | :--- | :--- | :--- | :--- |
| `rpc_v1_pull_field_state` | `(p_cursor jsonb default '{}', p_limit integer default 500)` | `jsonb` (дельта по stores + новый курсор) | `field.read_own` или `field.read` | Скачивание проекций `WORKER_VIEW` / `ENGINEERING_VIEW`, отметка `delivered_at` для `spec_change_alerts` |
| `rpc_v1_resolve_field_conflict` | `(p_client_mutation_id uuid, p_resolution text, p_reason text)` | `jsonb` | `qa.conflict.write` | `APPLY_AS_IS`, `APPLY_REBASED`, `DISCARD` для `CONFLICT_QUEUED` |
| `rpc_v1_ingest_task_projection` | `(p_snapshot_id uuid)` | `jsonb` (счётчики созданных/обновлённых/снятых жил) | `field.ingest` (сервисная роль) | Идемпотентный приём `[CTR-01]` (§20.1) |
| `rpc_v1_assign_task` | `(p_task_id uuid, p_employee_id uuid, p_paired_lead_id uuid default null)` | `uuid` | `qa.dispatch.write` | Назначение с проверкой грейда и допуска по `[CTR-07]` |
| `rpc_v1_add_special_checklist_item` | `(p_run_id uuid, p_text_ru text, p_text_en text, p_min_photos smallint, p_requires_video boolean, p_is_blocking boolean)` | `uuid` | `qa.milestone.write` | Добавление спецпункта `EE` / `SUPERVISOR` (до двух на запуск) |
| `rpc_v1_vo_record_client_approval` | `(p_vo_id uuid, p_client_approval_ref text)` | `jsonb` | `qa.dispatch.write` | Фиксация согласия заказчика (`approved_at` серверное) |
| `rpc_v1_propose_benchmark_session` | `(p_task_id uuid, p_employee_id uuid, p_agreed_qty_milli bigint)` | `uuid` | `qa.dispatch.write` (`DIRECTOR`) | Предложение согласованного замера (`agreed_by_director_id = auth.uid()`) |
| `rpc_v1_decide_calendar_shift` | `(p_blocked_event_id uuid, p_decision text, p_reason text)` | `jsonb` | `qa.dispatch.write` (`DIRECTOR`) | Утверждение/отклонение сдвига календаря |
| `rpc_v1_publish_node2_snapshot` | `(p_contract_id text, p_project_id uuid, p_period_key text default null)` | `uuid` (`snapshot_id`) | `qa.snapshot.publish` | Сборка и запись `[CTR-04]` / `[CTR-05]` |
| `rpc_v1_freeze_node2_period` | `(p_period_key text)` | `integer` (число замороженных строк) | `qa.snapshot.publish` | Заморозка табеля при закрытии периода в `03` |

Все функции — `SECURITY DEFINER`, владелец `app_rpc`, `search_path` зафиксирован, первая операция — `auth_guard.session_is_live()`.

---

## 24. Права и матрица `RLS`

### 24.1. Ключи прав по ролям (согласованы с §6.2 `00_MASTER_CONTEXT.md`)

`Node 2` не вводит новых букв матрицы: уточняющие ключи раскрывают пометки «`+VO`», «`+лид`», «`W` (веха)» из §6.2.

| Ключ | `Apr` | `EM` | `E` | `AE` | `EE` | `ESTIMATOR` | `SUPERVISOR` | `DIRECTOR` | `ACCOUNTANT` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `field.read_own` | да | да | да | да | — | — | — | — | — |
| `field.read` | — | — | — | — | да | — | да | да | — |
| `field.sync` | да | да | да | да | да | — | да | — | — |
| `field.vo.write` | — | — | да | да | — | — | — | — | — |
| `field.lead.write` | — | — | — | да | — | — | — | — | — |
| `qa.milestone.write` | — | — | — | — | да | — | да | да | — |
| `qa.verdict.write` | — | — | — | — | — | — | да | да | — |
| `qa.rework.write` | — | — | — | — | — | — | да | да | — |
| `qa.dispatch.write` | — | — | — | — | — | — | да | да | — |
| `qa.spec_change.write` | — | — | — | — | да | — | да | да | — |
| `qa.geofence.write` | — | — | — | — | — | — | да | да | — |
| `qa.conflict.write` | — | — | — | — | — | — | да | да | — |
| `qa.template.write` | — | — | — | — | — | — | — | да | — |
| `qa.snapshot.publish` | — | — | — | — | — | — | — | да | — |
| `rules.field_runtime.write` | — | — | — | — | — | — | — | да | — |
| `field.ingest` | сервисная роль `Edge Function` | | | | | | | | |

### 24.2. Матрица `role x table`

Обозначения: `Rs` — чтение собственных/назначенных строк; `R` — чтение всех строк организации; `RW` — чтение и прямая запись по политике; `W*` — запись только через `RPC` `SECURITY DEFINER`; `—` — `0 rows` и запрет записи; `Rs*` — чтение, только когда `mask_norms_in_field_app = FALSE`.

| Таблица | `Apr` | `EM` | `E` | `AE` | `EE` | `ESTIMATOR` | `SUPERVISOR` | `DIRECTOR` | `ACCOUNTANT` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `field_tasks` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `R` + `W*` | — | `R` + `W*` | `R` + `W*` | — |
| `task_assignments` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `R` + `W*` | `R` + `W*` | — |
| `task_crew_splits` | `Rs` | `Rs` | `Rs` | `Rs` + `W*` | `R` | — | `R` + `W*` | `R` | — |
| `field_norm_values` | `Rs*` | `Rs*` | `Rs*` | `Rs*` | `R` | — | `R` | `R` | — |
| `checklist_templates` | `Rs` (активные) | `Rs` | `Rs` | `Rs` | `R` | — | `R` | `RW` | — |
| `checklist_template_items` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `R` | `RW` | — |
| `task_checklist_runs` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `R` + `W*` | — | `R` + `W*` | `R` | — |
| `task_checklist_items` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `R` + `W*` | — | `R` + `W*` | `R` | — |
| `milestone_run_tasks` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `R` | `R` | — |
| `qa_verdicts` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `RW` (insert) | `RW` (insert) | — |
| `task_media_assets` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `R` + `W*` | — | `R` + `W*` | `R` | — |
| `offline_mutation_log` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` / `R` | — | `R` | `R` | — |
| `voice_variation_orders` | `Rs` | `Rs` | `Rs` + `W*` | `Rs` + `W*` | `R` | — | `R` + `W*` | `R` + `W*` | — |
| `spec_change_alerts` | `Rs` + `W*` (ack) | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `RW` (issue) | — | `RW` (issue) | `RW` (issue) | — |
| `rework_orders` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `R` | — | `RW` + `W*` | `RW` + `W*` | — |
| `rework_advisor_panels` | — | — | — | — | `R` | — | `R` | `R` | — |
| `pre_existing_defects` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `R` | — | `R` + `W*` | `R` | — |
| `blocked_events` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `R` | — | `R` + `W*` | `R` + `W*` | — |
| `norm_benchmark_sessions` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `R` | — | `R` + `W*` | `R` + `W*` | — |
| `builder_work_items` | `Rs` | `Rs` | `Rs` + `W*` | `Rs` + `W*` | `R` + `W*` | — | `R` + `W*` | `R` | — |
| `conduit_pull_items` | `Rs` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `R` + `W*` | — | `R` + `W*` | `R` | — |
| `daily_time_entries` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | — | `R` + `W*` | `R` | — |
| `project_site_geofences` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `RW` | `RW` | — |
| `task_handover_pacts` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `R` | — | `R` + `W*` | `R` | — |
| `project_friction_events` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `Rs` + `W*` | `R` | — | `R` + `W*` | `R` | — |
| `claim_candidates` | — | — | — | — | `R` | — | `RW` | `RW` | — |
| `field_runtime_settings` | `R` | `R` | `R` | `R` | `R` | — | `R` | `RW` | — |
| `node2_snapshots` | — | — | — | — | `R` | — | `R` | `R` | — |

Согласование с `00_MASTER_CONTEXT.md` §6.2: `field.%` — `Rs` для `Apr`..`AE`, `R` для `EE`/`SUPERVISOR`/`DIRECTOR`, `—` для `ESTIMATOR`/`ACCOUNTANT`; `qa.%` — `W` для `EE` (веха), `SUPERVISOR`, `DIRECTOR`. Денежные поля в узле отсутствуют, поэтому `[INV-04]` обеспечивается структурой данных; роли без права на `field.%` получают `0 rows` по всем таблицам.

---

## 25. Контрактные тесты (`Vitest` + `@electric-sql/pglite`)

Все проверки RLS выполняются под непривилегированной ролью (`SET LOCAL ROLE authenticated` с подставленным `JWT`-контекстом); суперпользователь обходит `FORCE ROW LEVEL SECURITY` и для проверки политик не используется.

| # | Тест | Ожидаемый результат |
| :--- | :--- | :--- |
| 1 | Повтор конверта с теми же `client_mutation_id` и содержимым | Все мутации `ALREADY_APPLIED`, число строк в данных не меняется |
| 2 | Повтор `client_mutation_id` с изменённым `payload` | `REJECTED`, `IDEMPOTENCY_PAYLOAD_MISMATCH` |
| 3 | Пакет из 21 мутации | Исключение вызова `22023`, ни одна мутация не применена |
| 4 | Пакет: одна мутация нарушает правило, остальные валидны | `partial success`: валидные `APPLIED`, нарушитель `REJECTED` |
| 5 | `TASK_START` с устаревшим `base_row_version` | `CONFLICT_QUEUED`, `field_tasks.has_sync_conflict = TRUE` |
| 6 | `client_app_version < min_client_version` | `batch_status = UPGRADE_REQUIRED`, `offline_mutation_log` не изменён |
| 7 | `access_revoked_before > iat` | `SESSION_REVOKED` на следующем вызове |
| 8 | `mask_norms_in_field_app = TRUE`, `SELECT` по `field_norm_values` под `E` | `0 rows`; `worker_tasks_v.planned_norm_minutes_tenths IS NULL` |
| 9 | Под `ESTIMATOR` и `ACCOUNTANT` любой `SELECT` по таблицам узла | `0 rows` |
| 10 | Схема: колонок с суффиксом `_cents` в таблицах и представлениях узла | `0` |
| 11 | Сумма `contribution_factor_bps` набора `<> 10000` | Отказ при `COMMIT` (`CREW_SPLIT_INVALID`) |
| 12 | Переход задачи `EXTRA_WORK` в `IN_PROGRESS` без `approved_at` | `VO_NOT_APPROVED` |
| 13 | `TASK_START` при неподтверждённом `spec_change_alert` | `SPEC_ALERT_UNACKNOWLEDGED`; для алерта, выпущенного после `created_at_device`, — `APPLIED` |
| 14 | Приём `[CTR-01]` с `ABANDONED_IN_PLACE` | Жилы задачи: `stripped_at IS NOT NULL`, `live_pull_list_v` без них, принятые строки истории сохранены |
| 15 | `qa_verdicts` `UPDATE` / `DELETE` | `HistoricalFreezeError` |
| 16 | `APPROVED` по фото при оценке `<= 2` или медиа вне `R2_COMPLETE` | Отказ `CHECK` / `MEDIA_MISSING` |
| 17 | `INSERT` в `task_media_assets` с разрешением ниже `1280x720` (`MIN_PHOTO_RESOLUTION_FLOOR`) или с GPS без `shift_id` | Нарушение `CHECK` |
| 18 | Вторая активная сессия `norm_benchmark_sessions` у сотрудника | Нарушение уникального индекса |
| 19 | `rework_orders` с `fault_employee_id` на задаче с `THIRD_PARTY_DAMAGE` | `THIRD_PARTY_NO_FAULT` |
| 20 | `rework_orders` при `discovery_context = LATER_STAGE_WORK` после `APPROVED` | `escaped_qa_defect = TRUE`, заполнены `escaped_verdict_id` и рецензент |
| 21 | `daily_time_entries` суммарно `> 1440` минут за день; правка замороженной строки | `TIME_ENTRY_DAY_CAP`; `PERIOD_FROZEN` |
| 22 | `rework_advisor_panels.panel` с ключом `cents` | Нарушение `CHECK` |

---

## 26. Межузловые допущения `Node 2`

| Допущение | Адресат | Содержание |
| :--- | :--- | :--- |
| `rules_snapshot.field_thresholds` | `03` / `Rules Engine` | Аддитивный ключ: `verification_sla_minutes`, `geofence_radius_default_m`, `opening_tolerance_diameter_mm`, `opening_tolerance_z_center_mm`, `min_client_version`, `max_offline_hours`, `benchmark_agreement_ttl_hours`, `xray_prefetch_days`, `clock_skew_tolerance_ms` |
| `[CTR-04]` дополнительные ключи | `03` | `escaped_qa_defects[]`, `benchmark_sessions[]`; значения `escrow_gate_status`: `NO_GATE`, `GATE_PENDING`, `GATE_PASSED`, `GATE_FAILED`; `cause_code`: `WORKMANSHIP_DEFECT`, `UNCOMMUNICATED_CHANGE` |
| `[CTR-05]` дополнительные ключи | `01` | `calendar_shift_approvals[]`, `as_built[]`; записи `extra_work` со статусом до утверждения передаются с `approved_at = null` |
| `[CTR-01]` состав | `01` | `conduit_pull_refs[]` содержит `conduit_id`, `plan_node_id`, `wire_tag_code`, `wire_role`, `gauge_mm2`, `bs_color`, `layer`, `diameter_mm`; `catalog_ref` может нести `opening_id`; `Node 1` публикует `SVG`-документы `Node X-Ray` в `R2` (`org/{org_id}/xray/...`); `qty` передаётся десятичной строкой |
| `auth_guard.org_id()`, `auth_guard.is_on_shift(employee, at)` | `05` | Общие функции безопасности: организация сессии и проверка смены `ON_SHIFT` |
| Роль владельца функций | общая миграция | `app_rpc` (`NOLOGIN`, `BYPASSRLS`) для `SECURITY DEFINER` функций всех узлов |
| `rework_advisor` | `03` | `Node 2` хранит безденежную панель (`rework_advisor_panels`); ранжирование и эффект в центах — `rework_advisor_scores` (`03`) |
| Табель | `03`, `05` | `worked_hours` из `Node 2` сверяется с `attendance_shifts` (`05`) в `03` |
