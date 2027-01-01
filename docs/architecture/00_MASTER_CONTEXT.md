# 00_MASTER_CONTEXT — DOS:CGM: мастер-контекст (Слой L0)

> **Статус:** канонический источник правды Слоя `L0` для платформы `DOS:CGM` (`Company Global Management`, версия `v1.0`).
> **Владелец:** `DK Elegant Electrics Ltd` (`info@dkelegantelectrics.com`), Республика Кипр.
> **Регуляторный профиль:** `CY_BS7671` (нормы `BS 7671` в кипрской редакции, сдача в `EAC` — Electricity Authority of Cyprus; инженерные пакеты для лицензированных инженеров `ETEK`).
> **Торговый пакет:** `trade_pack = 'electrical_cy'`.
> **Формат записи:** русское пояснение + точные английские термины и `code_key`. Все детали узлов — в `01`..`05`; здесь — только инварианты, границы узлов, контракты, роли и топология (Single-Home Rule).

---

## 1. Компания и регуляторный контекст

| Параметр | Значение |
| :--- | :--- |
| Юридическое лицо | `DK Elegant Electrics Ltd` |
| Контакт организации | `info@dkelegantelectrics.com` |
| Юрисдикция | Республика Кипр (EU) |
| `regulatory_profile_id` | `CY_BS7671` |
| Орган сдачи | `EAC` (инженерный пакет готовит лицензированный инженер `ETEK`) |
| Профиль объектов | Частные дома от ~`180 м²`, виллы, автоматика (`Shelly`, `DALI`, `KNX`), коммерческие помещения |
| Трудовое право | `Protection of Wages Law 35(I)/2007` (см. `[INV-05]`) |
| Защита данных и ИИ | `GDPR` + `EU AI Act` (см. `[INV-06]`) |
| Налоги | Кипрский НДС: `ART_11B_REVERSE_CHARGE` (`0 bps`), `STANDARD_CY_19` (`1900 bps`), `REDUCED_CY_5` (`500 bps`) |
| Язык интерфейса | Русский для офиса; термины и маркировка — `BS 7671 English`; в мобильном режиме — вторая строка перевода (`Helper Subtitle`: `Off | RU | Punjabi | Urdu | EL`) |

Платформа покрывает полный цикл: смета по PDF-плану → клиентское КП → полевое исполнение → мотивация и 7 карманов → закупки и бухгалтерский экспорт → кадры и приборы.

---

## 2. Центральный инвариант проекта

```
1 project = 1 route graph = 1 estimate = 1 budget (0. Materials + 7 operational pockets)
```

- **Единый полный расчёт.** Каждая смета строится на откалиброванном PDF-плане этажа (`PyMuPDF`, растеризация `150 DPI` для обзора и `300 DPI` для точных вырезок) сразу с полной 2.5D-укладкой труб (`containment`) и графом жил (`conductor graph`). Расчёт двухэтажного дома занимает `60–105 min`. Смет без PDF-плана нет.
- **Альтернативы — отдельные проекты.** Предложения `Classic` и `Hybrid KNX / DALI` — это разные проекты, создаваемые операцией `Clone Project`:
  1. Копируется рабочее состояние проекта (этажи, узлы, граф) в новый `project_id`; смета копии — ровно одна новая `quote_version` v1 в `DRAFT` (`frozen_at = NULL`), исторические замороженные версии не копируются.
  2. Оба проекта получают общий `project_group_id`.
  3. В копии выполняется `Purge Domain Containment & Wiring` — очистка кабелей и жил выбранных доменов; функциональные пины узлов сохраняются в состоянии `UNROUTED`, геометрия общих лотков сохраняется (см. `01`).
  4. Выполняется пакетная конверсия узлов (batch node conversion) в целевую обвязку (`Classic` ↔ `Hybrid KNX / DALI`).
  5. **Взаимное исключение подписания:** утверждение версии КП одного проекта группы (`SENT -> APPROVED`) переводит его в `SIGNED`, а остальные проекты с тем же `project_group_id` — в `SIGNING_LOCKED`; подписать их нельзя. Единственное снятие блокировки — `SIGNED -> CONTRACT_VOID` (`DIRECTOR`, до старта полевых работ; детали — `01` разд. 1.5).
- Бюджет проекта состоит из кармана `0. Materials` и семи операционных карманов (подробно — `03`).

### 2.1. Constitutional Principle Hierarchy (P0..P5 — Lexicographic Tie-Breaker)

При любом конфликте операционных правил, формул или коммерческих целей применяется строгий лексикографический порядок приоритетов **`P0 -> P1 > P2 > P3 > P4 + P5`** (вышестоящий принцип безусловно перекрывает нижестоящие; `P5` действует сквозным образом поверх `P0..P4`):

1. **`P0` — Safety & Statutory Compliance (Non-Negotiable Foundation):**
   - Электробезопасность по профилю `CY_BS7671 / EAC` (выбор сечений жил, коэффициенты группировки $C_g$, изоляция нейтралей, обязательные поверенные приборы на `STAGE_6_TESTING_EAC`) и императивное законодательство Республики Кипр (`Protection of Wages Law 35(I)/2007` — неприкосновенная почасовая база за фактически отработанные часы, `GDPR` — запись GPS строго в статусе `ON_SHIFT`, налоговые и зарплатные нормы Кипра) перекрывают любые коммерческие настройки.
2. **`P1` — Anti-Bankruptcy & Solvency (Priority 1):**
   - Ноль необеспеченных денежных выплат и скрытых дыр в балансе. Условный эскроу `HELD` не является деньгами к выплате до подписания `milestone_checklist`; превышение стоимости переделки над `HELD` виновника немедленно суброгируется за счёт `3. Buffer / AWP` исходного проекта (`origin_project_id`); заниженные строки сметы, где обязательные карманы `1..5` превышают чистую клиентскую цену, поднимают `HARD_BLOCK` (`NEGATIVE_LINE_CONTRIBUTION`), блокирующий переход `DRAFT -> SENT` (и прямой `DRAFT -> APPROVED`), если строка не переоценена или не утверждена явным решением `DIRECTOR` с обязательным `reason`.
3. **`P2` — Employee Fairness & Non-Infringement (Priority 2):**
   - Сотрудники не поглощают убытки, вызванные смежниками, задержками поставок, коммуникационными разрывами управления или неоткалиброванными сырыми нормами (`BLOCKED_BY_TRADE`, `PRE_EXISTING_DEFECT -> CLIENT_RECOVERY`, `UNCOMMUNICATED_CHANGE`, `mask_norms_in_field_app = TRUE`). Уже проверенные и заработанные в прошлых расчётных месяцах суммы эскроу (`ESCROW_RELEASE`) никогда не изымаются для субсидирования более низкой выработки последующего месяца.
4. **`P3` — Active Behavioural Alignment (Priority 3):**
   - Ноль мотивационных «мёртвых зон» на всём протяжении работы действующего сотрудника: при наличии исторического `bonus_debt` активный работник сохраняет не менее половины (`10000 - debt_recovery_cap_bps`, стандартно `5000 bps` = `50%`) каждого доступного к выплате (`AVAILABLE`) бонуса, включая `eop_bonus`, сохраняя высокий стимул вплоть до `STAGE_5_SECOND_FIX` и `STAGE_6_TESTING_EAC`.
5. **`P4` — Company Net Margin Protection (Priority 4):**
   - При соблюдении `P0..P3` система защищает и максимизирует `7. Margin` через дисциплину предварительно утверждённых `extra_work` (`VO`), оптимизацию грейда исполнителя в `rework_advisor`, сигналы закупочного отклонения `Price Drift` и свёрнутые коммерческие корректировки, доступные только `DIRECTOR`.
6. **`P5` — Total Observability & Early Signalling / Zero Silent Subsidies (Cross-Cutting across `P0..P4`):**
   - Финансовая защита сотрудника (`P2`) или поглощение расхода буфером (`P1`) никогда не скрывает само отклонение. Каждая межпроектная, межмесячная или буферная субсидия порождает структурированную запись одного из трёх уровней `signal_severity` (предотвращая усталость от уведомлений):
     - `'HARD_BLOCK'` — блокирует переход состояния до исправления или решения `DIRECTOR` (нарушения `P0 / P1`, `NEGATIVE_LINE_CONTRIBUTION`, просроченная калибровка прибора);
     - `'DECISION_SIGNAL'` — карточка управленческого сигнала в Control Tower (`PENDING_APPROVAL`, `PROJECT_BASE_SUBSIDY_ALERT`, `MONTHLY_BASE_TOPUP_SIGNAL`, `Price Drift`, `UNCOMMUNICATED_CHANGE`);
     - `'SILENT_LEDGER_TAG'` — аналитическая метка леджера без push-оповещения (`Largest Remainder` поправки округления на `1–2` цента, внутриэтапные дневные колебания выработки).

---

## 3. Системные инварианты `[INV-01]`..`[INV-09]`

| ID | Название | Формулировка (активное правило) | Механизм принуждения |
| :--- | :--- | :--- | :--- |
| `[INV-01]` | Целочисленный детерминизм | Все деньги — `BigInt` в `*_cents`; доли и ставки — `*_bps` (`10000 bps = 100 %`); нормы времени — десятые доли минуты (`norm_minutes_tenths`, `1 standard_hour = 600 tenths`). Типы `float`, `numeric`, `parseFloat` в расчётном коде запрещены. Остатки деления распределяются по детерминированному правилу остатка. | Zod-схемы `bigint`, `Vitest` property-тесты, статическая проверка SQL (`*_cents` только `bigint`) |
| `[INV-02]` | Тенант, права и kill-switch | Каждая таблица содержит `organization_id`; `id uuid` генерируется `public.gen_uuid_v7()`; `ENABLE` + `FORCE ROW LEVEL SECURITY`; доступ — через `auth_guard.has_perm()`. **0-секундный kill-switch:** строка `employees.access_revoked_before` сравнивается с `iat` текущего JWT на каждом запросе — отозванный доступ блокируется на следующем же запросе живой сессии. | `pglite` под `SET LOCAL ROLE authenticated` |
| `[INV-03]` | Historical Freeze | Утверждённая версия сметы (`quote_versions`), закрытый расчётный период (`LOCKED`/`PAID`) и `rules_versions` после активации неизменяемы: `UPDATE`/`DELETE` блокируются триггером (`trg_*_immutable`); изменения идут только новой версией. Обновление цен каталога влияет лишь на новые черновики. | Триггеры, `HistoricalFreezeError` |
| `[INV-04]` | Финансовая изоляция | Поля `*_cents`, ставки, маржа, цены и карманы бюджета не видны ролям `Apr`, `EM`, `E`, `AE`, `EE`, `SUPERVISOR` (жёсткий `RLS DENY`). Роль `ESTIMATOR` не имеет доступа к пространствам `finance.payroll.%`, `finance.comp.%`, `finance.ar.%`, `finance.cybooks.%`. `ENGINEERING_VIEW` содержит ноль денежных полей. | RLS + раздельные проекции (views) |
| `[INV-05]` | Закон Кипра `35(I)/2007` | Одна выплата в календарный месяц; формула `max(Base pay for worked hours, Piecework norm pay)`; базовая оплата за отработанные часы никогда не уменьшается; штрафов из базы нет; сверхурочные `1.5x` включает только `DIRECTOR` вручную; `bonus_debt` живёт только в бонусном суб-леджере. | Движок `Node 3`, append-only `ledger_transactions` |
| `[INV-06]` | `EU AI Act` / `GDPR`, Human-in-the-Loop | Любое ИИ-предложение (OCR накладной, чтение таблиц PDF, перевод заметок) и любое удержание, премия, сдвиг этапа или кадровое решение создаётся в статусе `PENDING_APPROVAL` и применяется только после подтверждения человеком с записью `reason` в append-only аудит. **Zero-AI** в ценообразовании, трассировке, расчёте бонусов и допусках. GPS работает только в статусе `ON_SHIFT`. | Статусные машины, `payroll_audit_log` |
| `[INV-07]` | `Two-Pass Shared Graph Bus` | Вкладки доменов изолированы (нулевой импорт соседних вкладок). Pass 1: каждая вкладка отдаёт только `ResourceClaim`. Pass 2: `Unified Graph Solver` единым проходом прокладывает трассы по `Trays + Risers + Conduits`, добавляет `EXT_RING_10MM`, проверяет заполнение, перегородки `Divider`, группировку $C_g$, изоляцию нулей `RCBO` и компилирует BOM. | Архитектурный линтер, граф зависимостей пакетов |
| `[INV-08]` | Чистота карманов по `cost_class` | Каждая строка сметы имеет ровно один `cost_class`: `MATERIAL_SUPPLY`, `FIELD_LABOR` или `ENGINEERING_SERVICE`. `ENGINEERING_SERVICE` направляет `0` центов в `1. BWP` и `2. Motivation`; `2. Motivation` изолирован по категориям работ; закупочная стоимость материалов попадает только в `0. Materials`. | `Node 3` движок + проверка замкнутости |
| `[INV-09]` | Токены и камера | Интерфейс использует две плотности: `Office Dense` и `Field Rugged`; цвета задаются только CSS-токенами (raw `#hex` / `rgb()` / `hsl()` в `.tsx` запрещены). Полевая камера — встроенная `720p`, `gallery_upload_allowed = FALSE`, GPS только `ON_SHIFT`. | Статическая проверка `.tsx`, `DESIGN.md` |

---

## 4. Пять изолированных бизнес-узлов и `Rules Engine`

```
                        +-------------------------------+
                        |  Rules Engine (rules_versions)|
                        |  тарифы, пороги, ставки, НДС  |
                        +---------------+---------------+
                                        | [CTR-08]
        +-------------+----------+------+-----+-------------+
        v             v          v            v             v
 +------------+ +-----------+ +-----------+ +------------+ +-----------+
 | Node 1     | | Node 2    | | Node 3    | | Node 4     | | Node 5    |
 | Engineering| | Field     | | Motivation| | Procurement| | HR &      |
 | & Quoting  | | Execution | | & 7-Pocket| | & Accounting| | Assets    |
 |            | | PWA       | | Ledger    | |            | |           |
 +-----+------+ +-----+-----+ +-----+-----+ +-----+------+ +-----+-----+
       | [CTR-01]     |             ^             ^              |
       +------------->+ [CTR-04]    |             |              | [CTR-07]
       | [CTR-02]     +-------------+ [CTR-06]    |              v
       +--------------------------->+<------------+        (все узлы)
       | [CTR-03]                                  
       +------------------------------------------>(Node 4)
       ^ [CTR-05] (Node 2 -> Node 1: допработы, изменения ТЗ, as-built)
```

| Узел | Код | Ответственность | Документ |
| :--- | :--- | :--- | :--- |
| `Node 1` | `1. Engineering & Quoting` | PDF-планы, каталог, 6 доменов вкладок, граф, смета, клиентские и полевые листы | `01_ENGINEERING_AND_QUOTING.md` |
| `Node 2` | `2. Field Execution PWA` | Офлайн-приложение Android, задачи, чек-листы, QA, переделки, медиа, замеры норм | `02_FIELD_EXECUTION_PWA.md` |
| `Node 3` | `3. Motivation & 7-Pocket Ledger` | Бюджет `0 + 7`, ежемесячный расчёт зарплат Кипра, леджер, переделки, ИТР, аналитика | `03_MOTIVATION_AND_7POCKETS_LEDGER.md` |
| `Node 4` | `4. Procurement & Accounting` | `SparkReceipt`, аллокации, `Price Drift`, НДС, счета клиентам, экспорт `QuickBooks` / `CyBooks` | `04_PROCUREMENT_AND_ACCOUNTING.md` |
| `Node 5` | `5. HR & Assets` | `employees`, 9 ролей, допуски, лицензии, табель `ON_SHIFT`, burden, эскалации, активы и приборы | `05_HR_AND_ASSETS.md` |
| `Rules Engine` | `rules_versions` | Версионированные тарифы, пороги, ставки и словари; отдельный слой, читаемый всеми узлами | `03_...md` (DDL), этот файл (контракт) |

### 4.1. Правила границ

1. Узлы не читают таблицы друг друга. Обмен идёт **только** через неизменяемые слепки (`*_snapshots`) с обязательным полем `snapshot_schema_version`.
2. Единственные общие ключи идентичности: `organizations(id)`, `employees(id)` (владелец — `Node 5`), `projects(id)` (владелец — `Node 1`) и `rules_versions(id)` (владелец — `Rules Engine`, строка неизменяема после активации). На них допускаются внешние ключи из любого узла; для `rules_versions(id)` — с `ON DELETE RESTRICT`.
3. Любое число в тарифе, пороге или ставке читается из `Rules Engine` по `rules_version_id`; значения в коде не зашиваются (исключение — физические таблицы нормативного модуля `cy_bs7671.ts`, см. `01`).
4. Слепок фиксирует `rules_version_id` на момент создания — это гарантирует воспроизводимость `[INV-03]`.

### 4.2. Реестр владения таблицами (Table Ownership Registry)

| Владелец | Таблицы (минимальный состав; узел вправе добавлять свои) |
| :--- | :--- |
| `Node 5` (общее ядро идентичности) | `organizations`, `employees`, `employee_grade_history`, `employee_comp_profiles`, `stage_admission_rules`, `employee_licenses`, `attendance_shifts`, `performance_escalations`, `pip_plans`, `employer_burden_components`, `assets`, `asset_assignments`, `vehicles`, `test_instruments`, `instrument_calibrations`, `role_permissions`, `hr_audit_log`, `employee_offboardings`, `node5_snapshots` |
| `Node 1` | `projects`, `project_groups`, `floors`, `rooms`, `catalog_items`, `point_assemblies`, `assembly_components`, `containment_assemblies`, `saved_presets`, `plan_nodes`, `conduit_edges`, `conduit_wires`, `risers`, `openings`, `trays`, `tray_drop_nodes`, `distribution_boards`, `db_ways`, `led_drivers`, `led_strip_zones`, `staircase_units`, `bus_segments`, `resource_claims`, `graph_solves`, `quotes`, `quote_versions`, `quote_lines`, `quote_adjustments`, `floor_calibrations`, `catalog_item_prices`, `catalog_item_costs`, `quote_line_prices`, `quote_line_costs`, `quote_version_totals`, `node1_snapshots` |
| `Node 2` | `field_tasks`, `task_assignments`, `task_crew_splits`, `checklist_templates`, `checklist_template_items`, `task_checklist_runs`, `task_checklist_items`, `qa_verdicts`, `task_media_assets`, `offline_mutation_log`, `voice_variation_orders`, `spec_change_alerts`, `rework_orders`, `pre_existing_defects`, `blocked_events`, `norm_benchmark_sessions`, `builder_work_items`, `conduit_pull_items`, `field_norm_values`, `milestone_run_tasks`, `daily_time_entries`, `project_site_geofences`, `field_runtime_settings`, `rework_advisor_panels`, `node2_snapshots` |
| `Node 3` + `Rules Engine` | `rules_versions`, `project_budgets`, `budget_pockets`, `budget_line_allocations`, `payroll_runs`, `payroll_entries`, `ledger_transactions`, `bonus_debt_ledger`, `zero_defect_counters`, `rework_cost_entries`, `rework_advisor_scores`, `itr_time_entries`, `itr_quality_bonuses`, `eop_bonus_runs`, `payroll_audit_log`, `payroll_entry_tasks`, `budget_transfers`, `node3_snapshots` |
| `Node 4` | `customers`, `suppliers`, `purchase_invoices`, `purchase_invoice_lines`, `purchase_allocations`, `price_drift_alerts`, `sales_invoices`, `sales_invoice_lines`, `accounting_export_batches`, `accounting_export_lines`, `supplier_price_baselines`, `billing_plans`, `billing_milestones`, `sales_invoice_counters`, `sales_invoice_payments`, `node4_snapshots`, `node4_audit_log` |

### 4.3. Shared Foundation DDL Preamble

Общие `ENUM`, на которые ссылаются `>= 2` узла, объявляются ровно один раз — здесь. Блок открывает `supabase/migrations/0001_initial_schema.sql` (до ядра идентичности `Node 5`); DDL узлов `01`..`05` ссылается на них комментарием `-- Shared ENUM <name> declared in 00_MASTER_CONTEXT §4.3` и не повторяет `CREATE TYPE`. Узловые `ENUM` (один узел-потребитель) живут в DDL своего узла.

```sql
-- @invariant [INV-01] [INV-06] [INV-08]
-- 6 этапов монтажа: Node 1 (строки, каталог), Node 2 (задачи, чек-листы), Node 3 (изоляция 2. Motivation 1:1), Node 5 (допуски)
create type public.installation_stage as enum (
  'STAGE_1_BOXES','STAGE_2_CONTAINMENT','STAGE_3_CABLING',
  'STAGE_4_DB_ENCLOSURES','STAGE_5_SECOND_FIX','STAGE_6_TESTING_EAC');
-- Происхождение задачи (Node 2, Node 3): холд эскроу 0 bps для EXTRA_WORK и CLIENT_RECOVERY
create type public.task_origin_kind as enum ('BASE_CONTRACT','EXTRA_WORK','CLIENT_RECOVERY','REWORK');
-- [INV-08] чистота карманов (Node 1, Node 3)
create type public.cost_class as enum ('MATERIAL_SUPPLY','FIELD_LABOR','ENGINEERING_SERVICE');
-- [INV-06] Human-in-the-Loop: строго 3 человеческих значения (Node 3, Node 5); записи движка без подписи
-- человека не используют approval_status или помечаются record_origin / entry_source
create type public.approval_status as enum ('PENDING_APPROVAL','APPROVED','REJECTED');
-- 9 ролей платформы (§6; владелец членства — Node 5, читают все узлы через [CTR-07])
create type public.employee_role as enum ('Apr','EM','E','AE','EE','ESTIMATOR','SUPERVISOR','DIRECTOR','ACCOUNTANT');
-- Кипрский НДС (Node 1 [CTR-03], Node 4); ставки — в Rules Engine (vat_regimes)
create type public.cy_vat_code as enum ('ART_11B_REVERSE_CHARGE','STANDARD_CY_19','REDUCED_CY_5');
-- Отмена узлов, строк и задач (Node 1, Node 2)
create type public.cancellation_status as enum ('ACTIVE','CANCELLED_PRE_START','ABANDONED_IN_PLACE');
-- Жилы после ABANDONED_IN_PLACE (Node 1 conduit_wires, Node 2 conduit_pull_items; правило — 01 разд. 2.4)
create type public.conductor_disposition as enum ('ACTIVE_CONDUCTOR','PURGED_UNPULLED','RETAINED_DEAD_ISOLATED');
-- Протяжка и маркировка жил BS 7671 (Node 1, Node 2)
create type public.pull_status as enum ('PLANNED','PULLED','VERIFIED');
create type public.wire_role as enum ('PERM_LIVE','NEUTRAL','CPC_EARTH','SWITCHED_LIVE','STRAPPER_2W','PUSH_SIGNAL','MOTOR_DIR','LED_DC_FEED','BUS_PAIR');
create type public.bs_color as enum ('BROWN','BLACK_SLEEVED_BROWN','GREY_SLEEVED_BROWN','BLUE','GREEN_YELLOW','DC_RED_BLACK');
-- [P5] Три уровня классификации сигналов, субсидий и блокировок (Nodes 1..5)
create type public.signal_severity as enum ('HARD_BLOCK','DECISION_SIGNAL','SILENT_LEDGER_TAG');
```

---

## 5. Версионные контракты-слепки `[CTR-01]`..`[CTR-08]`

Общие поля каждого слепка: `snapshot_id uuid` (`gen_uuid_v7()`), `organization_id`, `snapshot_schema_version int`, `rules_version_id`, `created_at`, `payload_hash` (`SHA-256` канонического JSON), `payload jsonb`. Слепок после создания неизменяем `[INV-03]`; исправление — новый слепок с `supersedes_snapshot_id`.

| ID | Направление | Имя слепка | Назначение | Денежные поля |
| :--- | :--- | :--- | :--- | :--- |
| `[CTR-01]` | `Node 1 -> Node 2` | `task_projection_snapshot` | Утверждённая смета превращается в задачи по 6 этапам | Нет (`[INV-04]`) |
| `[CTR-02]` | `Node 1 -> Node 3` | `budget_allocation_snapshot` | Строки сметы с `cost_class` для наполнения карманов | Да (только `Node 3`) |
| `[CTR-03]` | `Node 1 -> Node 4` | `billing_snapshot` | Условия счетов `40/40/20`, строки, НДС-режимы | Да |
| `[CTR-04]` | `Node 2 -> Node 3` | `work_acceptance_snapshot` | Принятый объём, доли бригады `task_crew_splits` (поле `crew_splits[]`), переделки, вердикты QA | Нет (минуты, статусы) |
| `[CTR-05]` | `Node 2 -> Node 1` | `field_change_snapshot` | `extra_work`, `SPEC_CHANGE_ALERT`, as-built, `BUILDER_HOLE_READY` | Нет |
| `[CTR-06]` | `Node 4 <-> Node 3` | `financial_journal_snapshot` | Фактические материалы, `price_drift_bps`, журнал выплат для бухгалтерии | Да |
| `[CTR-07]` | `Node 5 -> Nodes 1..4` | `workforce_snapshot` | Роли, грейды, допуски, комп-профили, эпоха kill-switch | Только `Node 3` |
| `[CTR-08]` | `Rules Engine -> Nodes 1..5` | `rules_snapshot` | Активные тарифы, пороги, ставки, НДС | Да (читают узлы с правом) |

### 5.1. Схемы полезной нагрузки (`snapshot_schema_version = 1`)

**`[CTR-01]` `task_projection_snapshot`** (zero cents):
```
{ project_id, quote_version_id, stages: [STAGE_1_BOXES..STAGE_6_TESTING_EAC],
  tasks: [ { task_key, stage, task_origin_kind, room_id, floor_id, catalog_ref {sku_code|assembly_id},
             qty, seeded_norm_minutes_tenths, required_grade, cancellation_status,
             z_datum {TOP_OF_BOX_FFL|CENTER_AXIS_FFL}, z_m_mm, dod_template_key,
             milestone_template_key, conduit_pull_refs[], source_ref } ],
  builder_work_items: [ { opening_id, diameter_mm, z_center_m, status } ] }
```
`seeded_norm_minutes_tenths` в этом слепке виден только `ENGINEERING_VIEW`; для `WORKER_VIEW` при `mask_norms_in_field_app = TRUE` поле не передаётся клиенту.

**`[CTR-02]` `budget_allocation_snapshot`:**
```
{ project_id, quote_version_id, vat_regime,
  lines: [ { line_id, cost_class, stage, qty,
             client_price_cents, material_purchase_cents, client_supplied,
             seeded_norm_minutes_tenths, labor_rate_ref } ],
  adjustments: [ { kind {DIRECTOR_DISCOUNT}, amount_cents, reason } ] }
```

**`[CTR-03]` `billing_snapshot`:**
```
{ project_id, customer_id, milestones: [ {label {40|40|20}, bps, trigger}, ... ],
  invoice_lines: [ { line_id, description, qty, unit_price_cents, tax_rule_code,
                     vat_bps, sku_code, cost_class } ],
  estimation_fee_line: { sku_code: ESTIMATION_FEE_SKU, amount_cents } }
```

**`[CTR-04]` `work_acceptance_snapshot`:**
```
{ project_id, period_key (YYYY-MM),
  accepted: [ { task_id, qa_verdict, accepted_norm_minutes_tenths, crew_splits[],
                escrow_gate_status, milestone_passed_at } ],
  rework: [ { rework_id, queue {SELF_REWORK|REWORK_ASSIGNEE}, fault_employee_id,
              assignee_employee_id, w_rework_minutes_tenths, cause_code,
              failed_checklist_item } ],
  worked_hours: [ { employee_id, date, worked_minutes } ],
  escaped_qa_defects: [ { task_id, approved_by, detected_stage } ],
  benchmark_sessions: [ { session_id, task_key, benchmark_norm_minutes_tenths } ] }
```

**`[CTR-05]` `field_change_snapshot`:**
```
{ project_id, extra_work: [ { vo_id, source_ref, approved_at, est_norm_minutes_tenths } ],
  spec_changes: [ { alert_id, acknowledged_at } ],
  uncommunicated_changes: [ { rework_id } ],
  builder_hole_ready: [ { opening_id, verified_at } ],
  client_recovery: [ { defect_id, photo_ref, norm_minutes_tenths } ],
  calendar_shift_approvals: [ { approval_id, status } ], as_built: [ { room_id, media_ref } ],
  field_progress: { first_task_started_at } }
```
`field_progress.first_task_started_at` — момент, когда первая задача проекта вошла в `IN_PROGRESS` (далее `SUBMITTED`, `ACCEPTED`, `MILESTONE_CLEARED`); `Node 1` записывает его в `projects.field_work_started_at` и блокирует `SIGNED -> CONTRACT_VOID` и `REINSTATE` (`01` разд. 1.5, 2.4).

**`[CTR-06]` `financial_journal_snapshot`:**
```
{ period_key, purchases: [ { allocation_id, kind {PROJECT_MATERIAL|COMPANY_EXPENSE},
        project_id, amount_cents, vat_code } ],
  price_drift: [ { sku_code, price_drift_bps } ],
  payroll_journal: [ { payroll_run_id, employee_id, gross_cents, employer_burden_cents } ] }
```

**`[CTR-07]` `workforce_snapshot`:**
```
{ employees: [ { employee_id, role, grade, employment_status, terminated_on, paired_lead_id,
                 stage_admission[], licenses[], access_revoked_before,
                 comp_profile_ref { pay_mode, base_daily_rate_cents | hourly_rate_cents | monthly_fixed_cents } } ],
  instruments: [ { instrument_id, instrument_status, calibration_required, calibration_due_date } ] }
```
Передача `comp_profile_ref` с суммами доступна только `Node 3`. Увольнение (`access_revoked_before = 'infinity'` + `terminated_on`) запускает в `Node 3` списание остатка `bonus_debt` (`PENDING_APPROVAL`).

**`[CTR-08]` `rules_snapshot`:** проекция колонки `rules_versions.parameters jsonb NOT NULL` (единое имя колонки во всех узлах; обязательные ключи `Node 3` — `03` §2.3) активной версии: `{ rules_version_id, standard_hour_rate_cents, bwp_share_of_norm_bps (7500), motivation_share_of_norm_bps (2600), escrow_hold_bps {installation_stage -> bps; task_origin_kind EXTRA_WORK / CLIENT_RECOVERY / REWORK -> 0}, debt_recovery_cap_bps (5000), employer_burden_bps, vat_regimes{ART_11B_REVERSE_CHARGE:0, STANDARD_CY_19:1900, REDUCED_CY_5:500}, price_drift_threshold_bps, tail_lengths_m, waste_factors_bps, headroom_bps (2500), stair_collector_fill_headroom_bps (2500), pip_shift_output_floor_bps (7000), pip_monthly_output_floor_bps (7000), norms_masking_default }`. Состав `rules_snapshot` включает также все ключи правил из `01` (хвосты длин `tail_lengths_mm`, `waste_factors_bps`, пороги решателя, лимиты заполнения), `04` (`vat_regimes`, `qbo_tax_code_map`, `accounting_account_map`, `journal_account_map`) и `05` (`escalation_*`, сроки оповещений лицензий и поверки, `employer_burden_components`, `stage_admission_matrix`, эталонные ставки); значения хранятся целыми (`mm`, `bps`, центы).

---

## 6. 9-ролевая модель RBAC и матрица `RLS`

Роли (единый список для всей платформы): `Apr`, `EM`, `E`, `AE`, `EE`, `ESTIMATOR`, `SUPERVISOR`, `DIRECTOR`, `ACCOUNTANT`.
Членство задаёт только `employees` (`Node 5`). Права проверяет `auth_guard.has_perm(permission_key text)` по JWT-контексту организации.

### 6.1. Пространства прав (`auth_guard.has_perm()` namespaces)

| Namespace | Содержание |
| :--- | :--- |
| `catalog.%` | Каталог (`catalog_item`, `point_assembly`, `containment_assembly`), цены, `saved_presets` |
| `quote.%` | Проекты, этажи, узлы, граф, версии смет, клонирование |
| `quote.price.%` | Видимость клиентских цен и закупочных цен |
| `field.%` | Задачи, чек-листы, медиа, синхронизация, VO |
| `qa.%` | Вердикты приёмки, `milestone_checklist`, `rework_advisor` (ранги/часы/флаги) |
| `finance.pockets.%` | 7 карманов + `0. Materials`, маржа |
| `finance.payroll.%` | Расчётные ведомости, `ledger_transactions` |
| `finance.comp.%` | Ставки, комп-профили, `bonus_debt`, `itr_quality_bonus` |
| `finance.ar.%` | Счета клиентам, дебиторка |
| `finance.cybooks.%` | Экспорт `QuickBooks` / `CyBooks` |
| `procurement.%` | Накладные, аллокации, `Price Drift` |
| `hr.%` | Сотрудники, допуски, эскалации |
| `assets.%` | Активы, приборы, калибровка |
| `rules.%` | `rules_versions` |
| `audit.%` | Чтение append-only аудита |

### 6.2. Матрица ролей (`W` — запись, `R` — чтение, `Rs` — чтение своего, `—` — запрет)

| Namespace | `Apr` | `EM` | `E` | `AE` | `EE` | `ESTIMATOR` | `SUPERVISOR` | `DIRECTOR` | `ACCOUNTANT` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `catalog.%` | — | — | — | — | `R` | `R` | `R` | `W` | `R` |
| `quote.%` (без цен) | — | — | — | — | `W` | `W` (черновик) | `R` | `W` | `R` |
| `quote.price.%` | — | — | — | — | — | `R` (клиентские) | — | `W` | `R` |
| `field.%` | `Rs` | `Rs` | `Rs`+VO | `Rs`+VO+лид | `R` | — | `R` | `R` | — |
| `qa.%` | — | — | — | — | `W` (веха) | — | `W` | `W` | — |
| `finance.pockets.%` | — | — | — | — | — | — | — | `W` | `R` (итоги) |
| `finance.payroll.%` | `Rs` (`payslip`) | `Rs` | `Rs` | `Rs` | `Rs` | — | `Rs` | `W` | `R` |
| `finance.comp.%` | — | — | — | — | — | — | — | `W` | — |
| `finance.ar.%` | — | — | — | — | — | — | — | `W` | `W` |
| `finance.cybooks.%` | — | — | — | — | — | — | — | `R` | `W` |
| `procurement.%` | — | — | — | — | — | — | — | `W` | `W` |
| `hr.%` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `R` (допуски) | `W` | — |
| `assets.%` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `R` | `W` | `R` |
| `rules.%` | — | — | — | — | — | — | — | `W` | — |
| `audit.%` | — | — | — | — | — | — | — | `R` | — |

Пояснения: `Rs` в `finance.payroll.%` — каждый видит только собственную расчётную ведомость (`payslip`) после закрытия периода; `Apr`..`AE` при `mask_norms_in_field_app = TRUE` не видят плановые `norm_minutes` и суммы в `€` в полевом приложении (см. `02`).

### 6.3. Четыре проекции данных (`data projections`)

| Проекция | Кто видит | Содержание | Денежные поля |
| :--- | :--- | :--- | :--- |
| `DIRECTOR_VIEW` | `DIRECTOR` (клавиша `Shift+P` — ящик 7 карманов) | Все карманы, закупочные цены, ставки, маржа, `Explain Calculation` | Все `*_cents` |
| `CLIENT_VIEW` | Клиент (PDF КП, акты, счета) | Клиентские цены, `40/40/20`, утверждённые `extra_work`, `CLIENT_RECOVERY`, строка скидки только при `!= 0` | Только клиентские суммы |
| `ENGINEERING_VIEW` | `EE`, `SUPERVISOR`, `ESTIMATOR` (в части объёмов) | Объёмы, спецификации, `norm_minutes`, чек-листы, отклонения в часах, `rework_advisor` ранги | **Ноль** `*_cents` |
| `WORKER_VIEW` | `Apr`, `EM`, `E`, `AE` | Назначенные задачи, комнаты, `dod_checklist`, `Node X-Ray`; при `mask_norms_in_field_app = TRUE` скрыты `€` и плановые `norm_minutes` | Ноль до закрытия периода |

Проекции реализуются раздельными SQL-представлениями (`security_invoker`) над таблицами; прямой `SELECT` по таблицам с `*_cents` для ролей без права `[INV-04]` возвращает `0 rows`.

---

## 7. Cloud и edge-топология

```
 Chromebook Crostini (dkaskurs@penguin)          Android corporate phones
 TypeScript / Zod / Vitest / pglite              Offline-First PWA / APK
        |                                                  |
        | git push                                         | Offline Mutation Envelope v1
        v                                                  v     (rpc_v1_sync_field_mutations)
   GitHub (CI)                                  +----------------------+
        |                                       |      Supabase        |
        v                                       |  PostgreSQL + Auth   |
 Cloudflare Pages  <--- web app (Office Dense)  |  RLS, Edge Functions |
                                                +----------+-----------+
 720p in-app camera ---- TUS ---->  Cloudflare R2 (org/{org_id}/...)
                                          |
                                          | Synology Cloud Sync (one-way)
                                          v
                                   Synology NAS  (SHA-256 -> nas_verified_at)
```

| Слой | Технология | Роль |
| :--- | :--- | :--- |
| Язык и валидация | `TypeScript`, `Zod`, `Vitest` | Чистое детерминированное ядро расчётов (`BigInt`) |
| База | `Supabase` (`PostgreSQL`, `Auth`, `Edge Functions`) | Единая миграция `0001_initial_schema.sql`, `FORCE ROW LEVEL SECURITY` |
| Веб | `Cloudflare Pages` | Офисное приложение (`Office Dense`), статическая сборка |
| Поле | Android `PWA` / `APK` (Capacitor) | Офлайн-очередь `IndexedDB`, `Field Rugged` |
| Медиа | `TUS` → `Cloudflare R2` → `Synology Cloud Sync` → `Synology NAS` | Резюмируемая загрузка, односторонняя репликация, верификация `SHA-256` (`nas_verified_at`) |
| CI | `GitHub Actions` | Сборка, типы, `pglite`-тесты, линтеры |

Складской учёт остатков в фургонах не ведётся: закупки только распределяются по проектам и накладным (`Node 4`).

---

## 8. Сводная карта правил-«домов» (Single-Home Rule)

| Факт | Дом |
| :--- | :--- |
| Определения `code_key` | `00_GLOSSARY_CODE_KEYS.md` |
| 6 этапов, каталог, домены, граф, `cy_bs7671.ts`, `Node X-Ray` | `01_ENGINEERING_AND_QUOTING.md` |
| Офлайн-протокол, чек-листы, QA, медиа | `02_FIELD_EXECUTION_PWA.md` |
| Формулы карманов, зарплаты, переделки, тестовые векторы `TV-01..TV-06` | `03_MOTIVATION_AND_7POCKETS_LEDGER.md` |
| НДС, `SparkReceipt`, экспорт бухгалтерии | `04_PROCUREMENT_AND_ACCOUNTING.md` |
| Роли и допуски, `employer_burden_bps`, активы | `05_HR_AND_ASSETS.md` |
| Токены, плотности, типографика | `DESIGN.md` |
| Процесс, память, CI, красная команда, дорожная карта | `docs/WORKFLOW.md` |
