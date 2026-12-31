# SESSION_HANDOFF — живой указатель сессии `DOS:CGM`

> Файл перезаписывается детерминированно по команде завершения рабочего дня. Факты о системе живут в каноническом «доме» (`AGENTS.md` §1); здесь — только состояние работы.

## Current Stage

**Stage 0 (`Clean Docs & Repo Bootstrap`) = COMPLETE.**

## Last Verified

| Проверка | Результат |
| :--- | :--- |
| `scripts/verify-zero-legacy.sh` | `Zero-Legacy Grep = 0 matches` |
| Маркеры незавершённости в каноническом наборе | `0` |
| Git-автор | `DK Elegant Electrics Ltd <info@dkelegantelectrics.com>` |

## Canonical File Index (10 документов)

| № | Файл | Содержание |
| :---: | :--- | :--- |
| 1 | `docs/architecture/00_MASTER_CONTEXT.md` | Инварианты `[INV-01]..[INV-09]`, 5 узлов + `Rules Engine`, контракты `[CTR-01]..[CTR-08]`, RBAC и `RLS`, топология |
| 2 | `docs/architecture/00_GLOSSARY_CODE_KEYS.md` | Словарь `code_key` |
| 3 | `docs/architecture/01_ENGINEERING_AND_QUOTING.md` | `Node 1`: 6 доменов, `Two-Pass Shared Graph Bus`, `cy_bs7671.ts`, TypeScript-типы, DDL, RLS |
| 4 | `docs/architecture/02_FIELD_EXECUTION_PWA.md` | `Node 2`: офлайн-PWA, чек-листы, QA, медиа, DDL, RLS |
| 5 | `docs/architecture/03_MOTIVATION_AND_7POCKETS_LEDGER.md` | `Node 3` + `Rules Engine`: карманы `0 + 7`, зарплата Кипра, переделки, `PRJ-308`, DDL, RLS |
| 6 | `docs/architecture/04_PROCUREMENT_AND_ACCOUNTING.md` | `Node 4`: закупки, НДС, `40/40/20`, экспорт `QuickBooks` / `CyBooks`, DDL, RLS |
| 7 | `docs/architecture/05_HR_AND_ASSETS.md` | `Node 5`: роли, допуски, kill-switch, burden, активы, DDL ядра, RLS |
| 8 | `docs/architecture/DESIGN.md` (+ симлинк `DESIGN.md`) | Токены, `Office Dense`, `Field Rugged` |
| 9 | `docs/WORKFLOW.md` | Слои `L0..L3`, CI, `pglite`, красная команда, волны cutover, дорожная карта |
| 10 | `docs/SESSION_HANDOFF.md` | Этот файл |

## Next Outcome

**Stage 1 (`Schema 0001 + Pure Graph/7-Pocket Engine`):**

1. Собрать `supabase/migrations/0001_initial_schema.sql` из DDL узлов: сначала ядро идентичности `Node 5` (`organizations`, `employees`, `auth_guard`, `public.gen_uuid_v7()`), затем `Node 1..4` и `Rules Engine`.
2. Прогнать весь SQL в `@electric-sql/pglite` под `SET LOCAL ROLE authenticated` (DDL в документах написан без запуска на сервере БД).
3. Реализовать чистое TypeScript-ядро: `Unified Graph Solver` и движок `0 + 7 Pockets` на `BigInt`; заблокировать тестами эталон `PRJ-308` (`€5,200.00 -> €5,405.00`, `7. Margin` = `€796.86`).

## Open Punchlist

| Коридор | ID | Пункт | Статус |
| :--- | :--- | :--- | :--- |
| `[ARCH]` | `ARCH-001` | Свести ключи `Rules Engine` из `01`, `04`, `05` в единый реестр параметров при сборке `0001` | `OPEN` |
| `[ARCH]` | `ARCH-002` | Проверить порядок создания таблиц `0001` (внешние ключи `attendance_shifts` → `projects`) | `OPEN` |
| `[DATA]` | `DATA-001` | Бухгалтер подтверждает значения `employer_burden_components` (в документах — примеры) | `OPEN` |
| `[DATA]` | `DATA-002` | Директор вносит стартовые `seeded_norm_minutes` каталога | `OPEN` |
| `[UI]` | `UI-001` | Прототип `Office Dense` (сетка `38px`, ящик `Shift+P`) на `localhost:5173` после готовности движка | `OPEN` |
| `[BUG]` | — | Пусто | — |

## Context Hints

- Деньги — `BigInt` `*_cents`; доли — `*_bps`; нормы — десятые доли минуты.
- Перед коммитом: `scripts/verify-zero-legacy.sh`.
- Scratch и логи — только в `.local/` (в `.gitignore`).

## Locked Tests (к реализации в Stage 1)

| Тест | Что фиксирует |
| :--- | :--- |
| `rls-matrix` | Матрицы `RLS` из `01`..`05` под ролью `authenticated` |
| `freeze` | `[INV-03]`: `quote_versions`, закрытые периоды, `rules_versions` |
| `prj-308-waterfall` | Замкнутость `0 + 7` и суммы эталонной симуляции |
| `piecework-floor` | $\max(B_{worked},P_{piece})$, холды, `bonus_debt` |
