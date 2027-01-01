# SESSION_HANDOFF — живой указатель сессии `DOS:CGM`

> Файл перезаписывается детерминированно по команде завершения рабочего дня (`<= 120` строк). Факты о системе живут в каноническом «доме» (`AGENTS.md` §1); здесь — только состояние работы.

## Current Stage

**Stage 0 (`Clean Docs & Repo Bootstrap`, `0.1..0.4`) = COMPLETE.**

- **`Stage 0.1..0.3` = COMPLETE** — общие ENUM `00_MASTER_CONTEXT` §4.3, иерархия `P0 -> STAND_DOWN -> P1..P5`, `BYOD Mobile Web PWA` (`BYOD_PERSONAL_PWA` / `BORROWED_DEVICE_SESSION` / `BENCH_DRAWING_VIEWER`), шторка `•••• €`, камера `2048–2560 px` (`0.5x`), водораздел `First Fix` (`draw_rope_left_in_place`), `task_handover_pacts`, `project_friction_events -> claim_candidates`, контур `SHADOW_RUN` (`HIGH_TRUST_BENCHMARK`), единый потолок `5000 bps` и векторы `TV-01..TV-07`.
- **`Stage 0.4` (`L1 Canonical Spec Delta: Block A + Stage 7 Seams + RBAC Unification`) = COMPLETE** — ручные строки `quote_lines` для всех 3 `cost_class` (`[INV-08]`), двухтабличная изоляция `Project Override` (`quote_version_overrides` / `quote_version_cost_overrides`, `[INV-04]`), `catalog_price_audit_log` и атомарные RPC каталога (`ADR-001`), стыки `Stage 7` (`0002_academy_and_handbook.sql`, `Apr`/`EM` `learning_incentive_eligible`, финансирование `STANDARD_CONTRIBUTION` из `P6_COMPANY_EXPENSES`), правило `Downloadable Brief File Rule`, унификация `auth_guard.org_id()` / `auth_guard.has_perm()` и `Wave 4` `SOFT_WARNING` (`ADR-002`).

**Stage 1A (`Toolchain + Schema 0001 + PGlite Verification Suite`) = COMPLETE.**

- Собрана единая производственная миграция `supabase/migrations/0001_initial_schema.sql` (`122` таблицы, `104` `ENUM`, `ENABLE` + `FORCE ROW LEVEL SECURITY` на `100 %` таблиц, без переопределения `auth.*`) и тестовая прослойка `supabase/tests/0000_pglite_auth_shim.sql`.
- Настроен монорепозиторий (`TypeScript` `strict`, `Vitest` `maxForks: 2`, `@electric-sql/pglite`), статические ворота `verify-sql-static.mjs`, `arch-lint.sh`, `.github/workflows/verify.yml` и блокирующий пакет `packages/db-tests` (`18/18` зелёных проверок под `SET LOCAL ROLE authenticated`, полный `npm run verify` ~`8.8s` `< 15s`).

## Last Verified

| Проверка | Результат |
| :--- | :--- |
| `time npm run verify` (`2027-01-01`, база `15d9a18` + `Stage 0.4 / 1A`) | **`0 errors`, `18/18` passed, `real ~8.85s` (`< 15s`)** |
| `npm run typecheck` (`tsc -b tsconfig.json`) | `0 errors` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) |
| `scripts/verify-zero-legacy.sh` | `Zero-Legacy Grep = 0 matches` |
| `scripts/verify-doc-schema-consistency.py` | `Doc-Schema-Consistency = 0 errors` (`122` `CREATE TABLE`, `104` `CREATE TYPE`, `447` `REFERENCES`) |
| `scripts/verify-sql-static.mjs` | `SQL-Static = 0 errors` (`122` таблиц, `104` `ENUM`, `108` `bigint *_cents`, `RLS ENABLE+FORCE 100%`) |
| `scripts/arch-lint.sh` | `Arch-Lint = 0 errors` (`[INV-01]..[INV-09]` покрыты в коде и тестах) |
| Реестр владения таблицами `00` §4.2 ↔ DDL `01`..`05` ↔ `0001` | **`38 / 28 / 19 / 18 / 19` (`122` таблицы)** — полное совпадение |

## Canonical File Index (11 документов)

| № | Файл | Содержание |
| :---: | :--- | :--- |
| 1 | `docs/architecture/00_MASTER_CONTEXT.md` | `L0`: `P0 -> STAND_DOWN -> P1..P5`, `[INV-01]..[INV-09]`, реестр `122` таблиц, `[CTR-01]..[CTR-08]`, RBAC |
| 2 | `docs/architecture/00_GLOSSARY_CODE_KEYS.md` | `L0`: словарь канонических `code_key` (включая `Block A` overrides/audit и `STANDARD_CONTRIBUTION`) |
| 3 | `docs/architecture/01_ENGINEERING_AND_QUOTING.md` | `Node 1` (`38` таблиц): каталог, `Block A` overrides & RPC, 6 доменов, граф, `cy_bs7671.ts`, DDL, RLS |
| 4 | `docs/architecture/02_FIELD_EXECUTION_PWA.md` | `Node 2` (`28` таблиц): `BYOD Web PWA`, водораздел со шнуром, камера `2048–2560 px`, `Envelope v1`, DDL, RLS |
| 5 | `docs/architecture/03_MOTIVATION_AND_7POCKETS_LEDGER.md` | `Node 3` + `Rules Engine` (`19` таблиц): карманы `0 + 7`, `SHADOW_RUN`, потолок `5000 bps`, `TV-01..TV-07`, DDL, RLS |
| 6 | `docs/architecture/04_PROCUREMENT_AND_ACCOUNTING.md` | `Node 4` (`18` таблиц): закупки, `roughin_basket_ratio_bps`, НДС, `40/40/20`, экспорт `QuickBooks`/`CyBooks`, DDL |
| 7 | `docs/architecture/05_HR_AND_ASSETS.md` | `Node 5` (`19` таблиц): роли, `auth_guard`, kill-switch, `Wave 4` допуски, стык `Stage 7` (§16), активы, DDL |
| 8 | `docs/architecture/DESIGN.md` (+ симлинк `DESIGN.md`) | Токены, `Office Dense`, `Field Rugged`, шторка `•••• €`, камера `2048–2560 px` |
| 9 | `docs/WORKFLOW.md` | Память `L0..L3`, `Downloadable Brief File Rule`, CI Gates, `pglite`, волны, дорожная карта `Stage 0..7` |
| 10 | `docs/archive/DECISIONS.md` | `L3`: `ADR-001` (`Block A` + `Stage 7`), `ADR-002` (унификация `auth_guard`) |
| 11 | `docs/SESSION_HANDOFF.md` | Живой указатель сессии |

## Next Outcome

**Stage 1B (`@dos-cgm/engine — 0+7 Pockets, Rules Engine & Cyprus Monthly Payroll`)** — чистое детерминированное `BigInt`-ядро `Rules Engine` (без `.default()`, ошибка `RULES_PARAMETER_MISSING`), построчной раскладки `0 + 7 Pockets` (`NEGATIVE_LINE_CONTRIBUTION`, `Largest Remainder`), ежемесячного зарплатного леджера Кипра (`Accrual-Period Isolation`, `SHADOW_RUN` isolation, `Slip-First`, суброгация `origin_project_id`, единый потолок `5000 bps` `AVAILABLE`-cap, `WARRANTY_DLP`, `STAND_DOWN`), заблокированное векторами `TV-01..TV-07` и `fast-check` законами сохранения центов.

## Open Punchlist

| Коридор | ID | Пункт | Статус |
| :--- | :--- | :--- | :--- |
| `[ARCH]` | `ARCH-001` | Свести ключи `RulesParametersSchema` из `01`, `02`, `03`, `04`, `05` в единый `Zod`-реестр без `.default()` (`RULES_PARAMETER_MISSING`) в `Stage 1B` | `OPEN` |
| `[DATA]` | `DATA-001` | Бухгалтер подтверждает боевые значения `employer_burden_components` для `rules_versions` | `OPEN` |
| `[DATA]` | `DATA-002` | Директор вносит стартовые `seeded_norm_minutes` каталога (`Cyprus Seed Catalog` loader — `Stage 1C`) | `OPEN` |
| `[UI]` | `UI-001` | Прототип `Office Dense` (сетка `38px`, ящик `Shift+P`) на `localhost:5173` в `Stage 2` | `OPEN` |
| `[BUG]` | — | Пусто | — |

### Closed in Stage 1A (`2027-01-01`)

| Коридор | ID | Закрытие | Статус |
| :--- | :--- | :--- | :--- |
| `[ARCH]` | `ARCH-002` | Топологический порядок `0001_initial_schema.sql` (`Block 0..7`, отложенный FK `attendance_shifts_project_fk`, `project_budgets`/`bonus_debt_ledger` → `projects`) проверен в `pglite` (`01-schema-introspection.spec.ts`) | `CLOSED` |
| `[ARCH]` | `ARCH-003` | Триггеры `fn_projects_signing_lock`, `fn_quote_versions_approve_gate`, `fn_quote_versions_sign_on_approval`, `fn_plan_nodes_cancellation`, `fn_rules_versions_immutable` проверены в `pglite` (`03-freeze-gates-and-catalog-ops.spec.ts`) | `CLOSED` |

## Context Hints

- Читать первыми для `Stage 1B`: `docs/architecture/00_MASTER_CONTEXT.md` (§2.1, §3, §5.1 `[CTR-02]`/`[CTR-04]`/`[CTR-08]`), `docs/architecture/03_MOTIVATION_AND_7POCKETS_LEDGER.md` (§2–§10, векторы `TV-01..TV-07`), `packages/snapshots/src/index.ts`, `packages/engine/src/index.ts`.
- Все деньги — `BigInt` `*_cents`; ноль `float`/`numeric`/`parseFloat` и ноль `.default()` на ставках; проверка — `time npm run verify` (`< 15s`).

## Locked Tests

| Тест | Что фиксирует |
| :--- | :--- |
| `packages/db-tests/src/01-schema-introspection.spec.ts` | `[INV-01]`, `[INV-02]`, `[INV-07]`: `122` таблицы `public` с `ENABLE`+`FORCE RLS`, `104` `ENUM`, монотонность `gen_uuid_v7()`, `100 %` `*_cents` = `bigint` (ноль `numeric`/`float`) |
| `packages/db-tests/src/02-rls-killswitch-and-isolation.spec.ts` | `[INV-02]`, `[INV-04]`, `[INV-09]`: изоляция тенантов, 0-сек kill-switch (`iat`, `infinity`, `KillSwitchMonotonic`, `LastDirectorProtected`), `0 rows` по всем `*_cents` таблицам для `Apr..SUPERVISOR`, двухтабличная изоляция `ESTIMATOR`/`ACCOUNTANT`, `payslip_self` строго в `BYOD_PERSONAL_PWA` |
| `packages/db-tests/src/03-freeze-gates-and-catalog-ops.spec.ts` | `[INV-03]`, `[INV-05]`, `[INV-08]`, `ARCH-003`, `Block A`: заморозка `rules_versions` / `quote_versions` / `payroll_runs` / `sales_invoices`, `NEGATIVE_LINE_CONTRIBUTION`, `SIGNING_LOCKED`, ручные строки 3 `cost_class`, `Block A` RPC и `catalog_price_audit_log`, `conductor_disposition`, `SplitAllocationError` |
| `packages/db-tests/src/04-operational-gates.spec.ts` | `[INV-06]`, `[INV-09]`: `hr.check_stage_admission` (`SHADOW_RUN`, `ETEK_REGISTRATION`, `Wave 4` `WARN` override), `trg_task_crew_splits_sum` (`10000 bps`), `PRE_COVER_CONDUIT_ROPE_AND_CAPS` (`draw_rope_left_in_place`), медиа `1280x720..2560` + `ON_SHIFT` GPS, `rpc_v1_sync_field_mutations` |
