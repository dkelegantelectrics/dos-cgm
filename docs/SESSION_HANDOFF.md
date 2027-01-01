# SESSION_HANDOFF — живой указатель сессии `DOS:CGM`

> Файл перезаписывается детерминированно по команде завершения рабочего дня. Факты о системе живут в каноническом «доме» (`AGENTS.md` §1); здесь — только состояние работы.

## Current Stage

**Stage 0 (`Clean Docs & Repo Bootstrap`) = COMPLETE.**

**Stage 0.1 (`18-Point Red-Team Reconciliation`) = COMPLETE** — общие ENUM в `00_MASTER_CONTEXT` §4.3, FSM версий КП и подписания проекта, `conductor_disposition`, неизменяемость `rules_versions`, `floor_calibrations`, `Openings & BWIC`, `resource_claim_kind`, словарь.

**Stage 0.2 = COMPLETE — Ready for Clean Notebook Sources Upload & Stage 1A** — кодифицирована конституционная иерархия `P0 -> P1 > P2 > P3 > P4 + P5` и `signal_severity` в `00_MASTER_CONTEXT.md`, закреплены 7 детерминированных правил леджера `Node 3` (`Accrual-Period Isolation` для `ESCROW_RELEASE`, суброгация буфера по `origin_project_id`, потолок взыскания `5000 / 10000 bps` строго из `AVAILABLE`, `Slip-First` налоги + `PROJECT_BASE_SUBSIDY_ALERT`, `eop_settlement_status`, окно `verification_cutoff_at` с `prior_base_topup_offset_cents`, контракт Anti-Anchoring `RULES_PARAMETER_MISSING` + `HARD_BLOCK` `NEGATIVE_LINE_CONTRIBUTION`), оформлен ненормативный пакет тестовых векторов `TV-01..TV-06` (`TV01_PRJ`) и выгружен плоский комплект из 10 канонических файлов в `~/dos-cgm-clean-sources/`.

## Last Verified

| Проверка | Результат |
| :--- | :--- |
| `scripts/verify-zero-legacy.sh` | `Zero-Legacy Grep = 0 matches` |
| `scripts/verify-doc-schema-consistency.py` | `Doc-Schema-Consistency = 0 errors` (114 `CREATE TABLE`, 96 `CREATE TYPE`, 412 `REFERENCES`) |
| Набор векторов `TV-01..TV-06` (`TV01_PRJ`, целые центы, `floor`) | Замкнутость `540500`; `4. Taxes` `44373`; `7. Margin` `79688` до `eop_bonus`, `84537` после; микро-векторы `TV-02..TV-06` замкнуты |
| Реестр владения таблицами `00` §4.2 ↔ DDL `01`..`05` | `35 / 25 / 18 / 17 / 19` — полное совпадение |
| Выгрузка `~/dos-cgm-clean-sources/` | 10 плоских `.md` файлов канонического комплекта |
| Git-автор | `DK Elegant Electrics Ltd <info@dkelegantelectrics.com>` |

## Canonical File Index (10 документов)

| № | Файл | Содержание |
| :---: | :--- | :--- |
| 1 | `docs/architecture/00_MASTER_CONTEXT.md` | Иерархия `P0..P5`, `signal_severity`, инварианты `[INV-01]..[INV-09]`, 5 узлов + `Rules Engine`, контракты `[CTR-01]..[CTR-08]`, RBAC и `RLS`, топология |
| 2 | `docs/architecture/00_GLOSSARY_CODE_KEYS.md` | Словарь канонических `code_key` (`P0..P5`, сигналы, леджер, граф, этапы, роли) |
| 3 | `docs/architecture/01_ENGINEERING_AND_QUOTING.md` | `Node 1`: 6 доменов, `Two-Pass Shared Graph Bus`, `cy_bs7671.ts`, ворота `NEGATIVE_LINE_CONTRIBUTION`, TypeScript-типы, DDL, RLS |
| 4 | `docs/architecture/02_FIELD_EXECUTION_PWA.md` | `Node 2`: офлайн-PWA, чек-листы, QA, медиа, DDL, RLS |
| 5 | `docs/architecture/03_MOTIVATION_AND_7POCKETS_LEDGER.md` | `Node 3` + `Rules Engine`: карманы `0 + 7`, правила `A..G`, Anti-Anchoring, векторы `TV-01..TV-06`, DDL, RLS |
| 6 | `docs/architecture/04_PROCUREMENT_AND_ACCOUNTING.md` | `Node 4`: закупки, НДС, `40/40/20`, `Slip-First` журнал `QuickBooks` / `CyBooks`, DDL, RLS |
| 7 | `docs/architecture/05_HR_AND_ASSETS.md` | `Node 5`: роли, допуски, kill-switch, двухшаговое закрытие при увольнении, burden, эскалация, активы, DDL, RLS |
| 8 | `docs/architecture/DESIGN.md` (+ симлинк `DESIGN.md`) | Токены, `Office Dense`, `Field Rugged` |
| 9 | `docs/WORKFLOW.md` | Слои `L0..L3`, CI, `pglite`, `fast-check` законы сохранения, красная команда, волны cutover, дорожная карта |
| 10 | `docs/SESSION_HANDOFF.md` | Этот файл |

## Next Outcome

**Stage 1A (`Schema 0001 + Pure Graph / 7-Pocket Engine`):**

1. Загрузить 10 чистых источников из `~/dos-cgm-clean-sources/` в Notebook и собрать `supabase/migrations/0001_initial_schema.sql` из DDL узлов: преамбула общих ENUM (`00_MASTER_CONTEXT` §4.3), ядро идентичности `Node 5` (`organizations`, `employees`, `auth_guard`, `public.gen_uuid_v7()`), `Rules Engine` (`rules_versions`), затем `Node 1..4`.
2. Прогнать весь SQL в `@electric-sql/pglite` под `SET LOCAL ROLE authenticated` (`RLS`, `Freeze`, kill-switch, `NEGATIVE_LINE_CONTRIBUTION` gate).
3. Реализовать чистое TypeScript-ядро без зашитых `.default()` ставок (`RULES_PARAMETER_MISSING`): `Unified Graph Solver` и движок `0 + 7 Pockets` + зарплатного леджера на `BigInt`; заблокировать тестами набор эталонных векторов `TV-01..TV-06` и законы сохранения центов на `fast-check`.

## Open Punchlist

| Коридор | ID | Пункт | Статус |
| :--- | :--- | :--- | :--- |
| `[ARCH]` | `ARCH-001` | Свести ключи `RulesParametersSchema` из `01`, `03`, `04`, `05` в единый реестр параметров без `.default()` при сборке `0001` | `OPEN` |
| `[ARCH]` | `ARCH-002` | Проверить порядок создания таблиц `0001` (внешние ключи `attendance_shifts`, `project_budgets`, `bonus_debt_ledger` → `projects`) | `OPEN` |
| `[ARCH]` | `ARCH-003` | Прогнать триггеры `fn_projects_signing_lock`, `fn_quote_versions_approve_gate`, `fn_quote_versions_sign_on_approval`, `fn_plan_nodes_cancellation`, `fn_rules_versions_immutable` в `pglite` | `OPEN` |
| `[DATA]` | `DATA-001` | Бухгалтер подтверждает боевые значения `employer_burden_components` для `rules_versions` | `OPEN` |
| `[DATA]` | `DATA-002` | Директор вносит стартовые `seeded_norm_minutes` каталога | `OPEN` |
| `[UI]` | `UI-001` | Прототип `Office Dense` (сетка `38px`, ящик `Shift+P`) на `localhost:5173` после готовности движка | `OPEN` |
| `[BUG]` | — | Пусто | — |

## Context Hints

- Деньги — `BigInt` `*_cents`; доли — `*_bps`; нормы — десятые доли минуты; ноль `.default()` на финансовых и налоговых ставках.
- Перед коммитом: `scripts/verify-zero-legacy.sh` и `python3 scripts/verify-doc-schema-consistency.py`.
- Scratch и логи — только в `.local/` (в `.gitignore`).

## Locked Tests (к реализации в Stage 1A)

| Тест | Что фиксирует |
| :--- | :--- |
| `rls-matrix` | Матрицы `RLS` из `01`..`05` под ролью `authenticated` + 0-секундный kill-switch |
| `freeze` | `[INV-03]`: `quote_versions` (включая `NEGATIVE_LINE_CONTRIBUTION` `HARD_BLOCK`), закрытые периоды, `rules_versions` |
| `tv-01..tv-06-vectors` | Полный набор эталонных векторов `TV-01..TV-06` (`TV01_PRJ` `520000 -> 540500`, `79688 -> 84537` и микро-векторы `TV-02..TV-06`) |
| `fast-check-conservation` | Законы сохранения центов (`0 + 7`, `Largest Remainder`, `Slip-First`, `Accrual-Period Isolation`, `5000 / 10000 bps` `AVAILABLE`-cap, `RULES_PARAMETER_MISSING`) |
