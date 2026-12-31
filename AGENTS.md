# AGENTS.md — DOS:CGM

Постоянные правила для агента репозитория. Короткий указатель: факты живут в каноническом «доме», здесь только ссылки и запреты.

## 1. Канонический поиск документов

| Что нужно | Где искать |
| :--- | :--- |
| Инварианты `[INV-01]..[INV-09]`, 5 бизнес-узлов, контракты `[CTR-01]..[CTR-08]`, RBAC/RLS | `docs/architecture/00_MASTER_CONTEXT.md` |
| Словарь `code_key` | `docs/architecture/00_GLOSSARY_CODE_KEYS.md` |
| Дизайн-токены, `Office Dense`, `Field Rugged` | `docs/architecture/DESIGN.md` (симлинк `DESIGN.md` в корне) |
| Рабочий процесс, память, CI, красная команда | `docs/WORKFLOW.md` |
| Живой указатель сессии и `Open Punchlist` | `docs/SESSION_HANDOFF.md` |
| Узел 1 (Engineering & Quoting) | `docs/architecture/01_ENGINEERING_AND_QUOTING.md` |
| Узел 2 (Field Execution PWA) | `docs/architecture/02_FIELD_EXECUTION_PWA.md` |
| Узел 3 (Motivation & 7-Pocket Ledger) + `Rules Engine` | `docs/architecture/03_MOTIVATION_AND_7POCKETS_LEDGER.md` |
| Узел 4 (Procurement & Accounting) | `docs/architecture/04_PROCUREMENT_AND_ACCOUNTING.md` |
| Узел 5 (HR & Assets) | `docs/architecture/05_HR_AND_ASSETS.md` |

Single-Home Rule: каждый факт имеет ровно один дом; остальные места ссылаются по ID.

## 2. База данных и тесты

- Единая базовая миграция: `supabase/migrations/0001_initial_schema.sql`. Новые таблицы добавляются в неё до первого релиза схемы.
- Тесты SQL/RLS/Freeze — Docker-free на `@electric-sql/pglite` внутри `Vitest`. Проверка политик выполняется под непривилегированной ролью: `SET LOCAL ROLE authenticated` (суперпользователь обходит `FORCE ROW LEVEL SECURITY`, поэтому тест под ним недействителен).
- Каждая таблица: `organization_id`, `id uuid default public.gen_uuid_v7()`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, 0-секундный kill-switch через `employees.access_revoked_before`.

## 3. Детерминизм

- Деньги — `BigInt` в `*_cents`; проценты — `*_bps`; нормы — десятые доли минуты (`norm_minutes_tenths`). Никаких `number`-float, `numeric`, `parseFloat`.
- Остаток от деления центов распределяется детерминированно (правило остатка из `03_MOTIVATION_AND_7POCKETS_LEDGER.md`).
- ИИ не участвует в ценообразовании, трассировке и бонусах; любое ИИ-предложение имеет статус `PENDING_APPROVAL` до подтверждения человеком.

## 4. Архитектурные границы

- `Two-Pass Shared Graph Bus`: вкладки доменов изолированы, нулевой импорт между соседними вкладками. Pass 1 — `ResourceClaim`; Pass 2 — `Unified Graph Solver`.
- 5 бизнес-узлов общаются только через версионные слепки с `snapshot_schema_version`; тарифы и пороги живут в `Rules Engine` (`rules_versions`).
- Raw `#hex` / `rgb()` / `hsl()` в `.tsx` запрещены; цвета — только CSS custom properties.

## 5. Среда Crostini (`dkaskurs@penguin`)

- Передача данных между шагами — файлами (скрипты, `cat << 'EOF'`), без буфера обмена графической оболочки.
- Scratch, логи, репро-скрипты — только в `.local/` (в `.gitignore`).
- Длинные команды (> 15 строк) оформляются `.sh`-файлом.

## 6. Two-Step Debug Protocol

1. `Analyze Root Cause & Plan` — агент только анализирует причину и пишет план в `.local/`, код не меняет.
2. После явного подтверждения человеком — исправление.
3. `Failing Test First`: каждый bugfix начинается с минимального падающего теста до правок production-кода.

## 7. Чистота словаря

- Каждый файл читается так, будто `DOS:CGM` спроектирован с чистого листа: только действующие правила, без исторических сравнений.
- Перед коммитом: `scripts/verify-zero-legacy.sh` должен вывести `Zero-Legacy Grep = 0 matches`.
- Роли: `Apr`, `EM`, `E`, `AE`, `EE`, `ESTIMATOR`, `SUPERVISOR`, `DIRECTOR`, `ACCOUNTANT`. Этапы монтажа: `STAGE_1_BOXES` .. `STAGE_6_TESTING_EAC`. Узлы: `Node 1` .. `Node 5` + `Rules Engine`.
