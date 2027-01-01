# DECISIONS — DOS:CGM: реестр архитектурных решений (Слой L3, Cold Reasoning Archive)

> **Статус:** append-only архив причин решений (`Слой L3`, `docs/WORKFLOW.md` §1.1).
> **Правило чтения:** реестр не является источником действующих правил для кода — каждое действующее правило выпущено в свой дом `L0`/`L1` (`status = GRADUATED`), а запись `ADR-NNN` фиксирует вопрос, принятое решение, отвергнутые альтернативы и ссылку `home`.

---

## ADR-001 — Двухтабличная изоляция `Project Override` (`Block A`, `[INV-04]`) и выделение `Corporate Academy` в `Stage 7`

| Поле | Содержание |
| :--- | :--- |
| `ADR-001` | `Block A` compile-safe overrides + `Stage 7` (`0002_academy_and_handbook.sql`) |
| `date` | `2027-01-01` (`Stage 0.4`) |
| `question` | Как сохранить локальные черновые переопределения цен/норм при пересборке `compileBom` без утечки закупочных цен роли `ESTIMATOR` и без раздувания базовой миграции `0001_initial_schema.sql` таблицами Академии? |
| `decision` | 1) Разрешить ручные строки `quote_lines` (`is_manual = true`) для всех трёх значений `cost_class` (`MATERIAL_SUPPLY`, `FIELD_LABOR`, `ENGINEERING_SERVICE`) при сохранении строго одного `cost_class` на строку (`[INV-08]`). 2) Разделить compile-safe черновые переопределения на две таблицы под `fn_guard_version_child()`: `quote_version_overrides` (клиентская цена и норма времени — доступ `ESTIMATOR` и `DIRECTOR`) и `quote_version_cost_overrides` (закупочная себестоимость — чтение `DIRECTOR`/`ACCOUNTANT`, запись строго `DIRECTOR`, `0 rows` для `ESTIMATOR` по `[INV-04]`). 3) Ввести неизменяемый журнал `catalog_price_audit_log` и атомарные RPC `rpc_n1_apply_line_override_and_optional_master` / `rpc_n1_promote_manual_line_to_catalog` (`DIRECTOR` + `reason >= 3`, стартовый статус `SHADOW_RUN`). 4) Зафиксировать стыки обучения (`Apr`/`EM` `learning_incentive_eligible`, финансирование `STANDARD_CONTRIBUTION` строго из `P6_COMPANY_EXPENSES`) и вынести 8–10 таблиц `Corporate Academy & Field Handbook` в `Stage 7` (`0002_academy_and_handbook.sql`). |
| `alternatives` | 1) Хранить переопределения прямо в `quote_lines` / `quote_line_prices` / `quote_line_costs` — отвергнуто: повторный проход `Unified Graph Solver` + `compileBom` пересобирает автостроки и затирает ручные правки черновика. 2) Единая таблица `quote_version_overrides` с колонкой `override_material_purchase_cents` — отвергнуто: PostgreSQL `RLS` фильтрует строки, а не отдельные колонки базовой таблицы, что привело бы к утечке закупочной цены роли `ESTIMATOR` (`[INV-04]`). 3) Включить таблицы Академии сразу в `0001_initial_schema.sql` — отвергнуто по правилу `YAGNI` (`WORKFLOW.md` §16): утяжеляет ядро `Stage 1` до запуска смет, поля и зарплатного контура. |
| `home` | `00_MASTER_CONTEXT.md` §4.2; `00_GLOSSARY_CODE_KEYS.md` §1, §4, §5; `01_ENGINEERING_AND_QUOTING.md` §2, §9.6, §14.4–14.8; `03_MOTIVATION_AND_7POCKETS_LEDGER.md` §2.1, §2.8; `05_HR_AND_ASSETS.md` §2.1, §16; `docs/WORKFLOW.md` §14 |
| `status` | `GRADUATED` |

---

## ADR-002 — Унификация `auth_guard.has_perm()` и `auth_guard.org_id()` между узлами `Nodes 1..5`

| Поле | Содержание |
| :--- | :--- |
| `ADR-002` | Сквозное разрешение ключей прав и контекста тенанта в `auth_guard` |
| `date` | `2027-01-01` (`Stage 0.4`) |
| `question` | Как согласовать вызовы `auth_guard.org_id()` / `auth_guard.current_org_id()` и все 50+ ключей `auth_guard.has_perm(...)` в DDL `Nodes 1..5`, исключив наследование привилегированных и ценовых подпространств ролями `EE` и `SUPERVISOR`? |
| `decision` | 1) Определить `auth_guard.org_id()` как `SECURITY DEFINER`-обёртку над `auth_guard.current_org_id()` и использовать её во всех узлах (включая `Node 4` вместо чтения `organization_id` из клиентского `JWT`). 2) В `auth_guard.has_perm(permission_key)` поддержать действия `read`, `read_own`, `write_draft`, `write`, `solve`, `clone`, `sync`, `publish`, изолировать ценовое дерево `quote.price.%` от инженерного гранта `quote = W`/`R` (`[INV-04]`), разрешать `quote.draft.write` строго для `ESTIMATOR` (`quote = Wd`) и `DIRECTOR`, а привилегированные ключи жизненного цикла (`quote.approve`, `quote.sign`, `quote.adjust`, `qa.template.write`, `qa.snapshot.publish`) требовать как явные гранты `DIRECTOR` в `hr.seed_org_defaults`. 3) Согласовать гранты `ACCOUNTANT` (`finance.pockets = R`, `0 rows` на `finance.comp.%`) с матрицей `03` §12 и выровнять дефолты `stage_admission_rules` с `Wave 4` (`SOFT_WARNING` для внутренних этапов `STAGE_1..STAGE_5`, безусловный `HARD_GATE` для статутных шлюзов `P0`: `STAGE_6_TESTING_EAC` / `ETEK_REGISTRATION`, поверки `test_instruments`, `HIGH_TRUST_BENCHMARK` на `SHADOW_RUN`). |
| `alternatives` | 1) Простое префиксное сопоставление `quote` -> `quote.*` — отвергнуто: давало бы `EE` (`quote = W`) доступ к `quote.approve`, `quote.sign` и `quote.price.*`, нарушая `[INV-04]` и коммерческий контроль `DIRECTOR`. 2) Чтение `(auth.jwt() ->> 'organization_id')::uuid` в политиках `Node 4` — отвергнуто: нарушает принцип единственного источника членства `public.employees` (`Node 5` §2.2, §10.3). |
| `home` | `05_HR_AND_ASSETS.md` §5.2, §10.1–10.2, §15.3, §15.7; `02_FIELD_EXECUTION_PWA.md` §21.1, §23.1; `03_MOTIVATION_AND_7POCKETS_LEDGER.md` §11.6, §12; `04_PROCUREMENT_AND_ACCOUNTING.md` §11.7–11.8 |
| `status` | `GRADUATED` |
