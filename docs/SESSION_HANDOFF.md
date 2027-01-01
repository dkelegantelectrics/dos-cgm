# SESSION_HANDOFF — живой указатель сессии `DOS:CGM`

> Файл перезаписывается детерминированно по команде завершения рабочего дня. Факты о системе живут в каноническом «доме» (`AGENTS.md` §1); здесь — только состояние работы.

## Current Stage

**Stage 0 (`Clean Docs & Repo Bootstrap`) = COMPLETE.**

**Stage 0.1 (`18-Point Red-Team Reconciliation`) = COMPLETE** — общие ENUM в `00_MASTER_CONTEXT` §4.3, FSM версий КП и подписания проекта, `conductor_disposition`, неизменяемость `rules_versions`, `floor_calibrations`, `Openings & BWIC`, `resource_claim_kind`, словарь.

**Stage 0.2 (`Constitutional P0..P5 Hierarchy & Node 3 Ledger Hardening`) = COMPLETE** — иерархия `P0..P5` и `signal_severity`, правила леджера `Node 3` (`Accrual-Period Isolation`, суброгация `origin_project_id`, `Slip-First`, `eop_settlement_status`, `verification_cutoff_at`, `RULES_PARAMETER_MISSING`, `NEGATIVE_LINE_CONTRIBUTION`) и эталонные векторы `TV-01..TV-06`.

**Stage 0.3 = COMPLETE — Ready for Clean Notebook Sources Upload & Stage 1A** — кроссплатформенное `BYOD Mobile Web PWA` (`Android Chrome` и `iOS Safari`, режимы `BYOD_PERSONAL_PWA` / `BORROWED_DEVICE_SESSION` / `BENCH_DRAWING_VIEWER`), строгое отделение рабочих вкладок (`0 €`) от вкладки профиля `Мои начисления` (`My Pay`) с 1-тап шторкой приватности `•••• €` и вежливыми прямыми формулировками без слова «штраф», нативный камерный конвейер `2048–2560 px` (`0.5x`) с 4 мобильными защитами (`pending_photo_context`, PWA `ON_SHIFT` GPS-конверт, `CAPTURE_FRESH_VERIFIED` против `LATE_GALLERY_UPLOAD`, мгновенная очистка блоба из `IndexedDB` после `r2_uploaded_at`), предохранитель `STAND_DOWN` между `P0` и `P1` (с защитой подвального офлайна `OFFLINE_SYNC_STALE`), предзаливочный водораздел `First Fix` с протяжным шнуром внутри труб (`draw_rope_left_in_place`), двусторонняя передача участков простым языком (`task_handover_pacts`: `TRUST_FAST_TRACK` / `INCOMING_INSPECTION_WINDOW`), двухступенчатый фильтр помех `project_friction_events -> claim_candidates` (`VO / EOT` + `Real-Time Evidence SLA`), изолированный контур обкатки норм `SHADOW_RUN` строго на `HIGH_TRUST_BENCHMARK` (`SHADOW_RUN_TRUST_REQUIRED`, вектор `TV-07`), небалансовая природа переноса переделки и единый потолок `5000 bps` из `AVAILABLE`-бонусов как для активных сотрудников, так и при увольнении (обновлён `TV-03`), прямое списание `WARRANTY_DLP` на корпоративный `7. Margin` и контроль черновой корзины всего проекта `roughin_basket_ratio_bps` (`ROUGHIN_BASKET_DRIFT_ALERT`).

## Last Verified

| Проверка | Результат |
| :--- | :--- |
| `scripts/verify-zero-legacy.sh` | `Zero-Legacy Grep = 0 matches` |
| `scripts/verify-doc-schema-consistency.py` | `Doc-Schema-Consistency = 0 errors` (119 `CREATE TABLE`, 104 `CREATE TYPE`, 437 `REFERENCES`) |
| Набор векторов `TV-01..TV-07` (`TV01_PRJ`, целые центы, `floor`) | `TV-01` замкнутость `540500` (`7. Margin` `79688 -> 84537`); `TV-03` увольнение `5000 bps` (`51000` выплата, `2500` `unrecovered_loss`); `TV-07` `SHADOW_RUN` (`195000`, `12916 bps`) |
| Реестр владения таблицами `00` §4.2 ↔ DDL `01`..`05` | `35 / 28 / 19 / 18 / 19` (`119` таблиц) — полное совпадение |
| Выгрузка `~/dos-cgm-clean-sources/` | 10 плоских `.md` файлов канонического комплекта |
| Git-автор | `DK Elegant Electrics Ltd <info@dkelegantelectrics.com>` |

## Canonical File Index (10 документов)

| № | Файл | Содержание |
| :---: | :--- | :--- |
| 1 | `docs/architecture/00_MASTER_CONTEXT.md` | Иерархия `P0 -> STAND_DOWN -> P1..P5`, вежливый словарь `My Pay`, `Anti-Drift §1.4`, `[INV-01]..[INV-09]`, 5 узлов + `Rules Engine`, `[CTR-01]..[CTR-08]`, RBAC и `RLS`, BYOD топология |
| 2 | `docs/architecture/00_GLOSSARY_CODE_KEYS.md` | Словарь канонических `code_key` (`P0..P5`, `STAND_DOWN`, `SHADOW_RUN`, `draw_rope_left_in_place`, передача участков, камера, леджер, граф, этапы, роли) |
| 3 | `docs/architecture/01_ENGINEERING_AND_QUOTING.md` | `Node 1`: 6 доменов, `norm_maturity_status`, `stand_down_status`, `Two-Pass Shared Graph Bus`, `cy_bs7671.ts`, `NEGATIVE_LINE_CONTRIBUTION`, TS-типы, DDL, RLS |
| 4 | `docs/architecture/02_FIELD_EXECUTION_PWA.md` | `Node 2`: кроссплатформенное `BYOD Web PWA`, `field_session_mode`, водораздел `First Fix` со шнуром, камера `2048–2560 px` + 4 защиты, `task_handover_pacts`, `claim_candidates`, DDL, RLS |
| 5 | `docs/architecture/03_MOTIVATION_AND_7POCKETS_LEDGER.md` | `Node 3` + `Rules Engine`: карманы `0 + 7`, контур `SHADOW_RUN`, единый потолок `5000 bps` (активный и увольнение), `WARRANTY_DLP`, векторы `TV-01..TV-07`, DDL, RLS |
| 6 | `docs/architecture/04_PROCUREMENT_AND_ACCOUNTING.md` | `Node 4`: закупки, черновая корзина `roughin_basket_ratio_bps`, `WARRANTY_DLP`, НДС, `40/40/20`, чистый статутный журнал `QuickBooks` / `CyBooks`, DDL, RLS |
| 7 | `docs/architecture/05_HR_AND_ASSETS.md` | `Node 5`: роли, `trust_level` (`HIGH_TRUST_BENCHMARK`), допуски (`SHADOW_RUN_TRUST_REQUIRED`), kill-switch, увольнение `5000 bps`, burden, эскалация без `SHADOW_RUN`, активы, DDL, RLS |
| 8 | `docs/architecture/DESIGN.md` (+ симлинк `DESIGN.md`) | Токены, `Office Dense`, `Field Rugged`, шторка `•••• €` (1 тап) в `My Pay`, нативная камера `2048–2560 px` |
| 9 | `docs/WORKFLOW.md` | Слои `L0..L3`, CI, `pglite`, `fast-check` законы сохранения, красная команда, волны cutover, дорожная карта |
| 10 | `docs/SESSION_HANDOFF.md` | Этот файл |

## Next Outcome

**Stage 1A (`Schema 0001 + Pure Graph / 7-Pocket Engine`):**

1. Загрузить 10 чистых источников из `~/dos-cgm-clean-sources/` в Notebook и собрать `supabase/migrations/0001_initial_schema.sql` из DDL узлов: преамбула общих ENUM (`00_MASTER_CONTEXT` §4.3), ядро идентичности `Node 5` (`organizations`, `employees`, `auth_guard`, `public.gen_uuid_v7()`), `Rules Engine` (`rules_versions`), затем `Node 1..4`.
2. Прогнать весь SQL в `@electric-sql/pglite` под `SET LOCAL ROLE authenticated` (`RLS`, `Freeze`, kill-switch, `NEGATIVE_LINE_CONTRIBUTION`, `STAND_DOWN_ACTIVE` и `SHADOW_RUN_TRUST_REQUIRED` gates).
3. Реализовать чистое TypeScript-ядро без зашитых `.default()` ставок (`RULES_PARAMETER_MISSING`): `Unified Graph Solver` и движок `0 + 7 Pockets` + зарплатного леджера на `BigInt` (с контуром `SHADOW_RUN` и единым потолком `5000 bps`); заблокировать тестами набор эталонных векторов `TV-01..TV-07` и законы сохранения центов на `fast-check`.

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
| `tv-01..tv-07-vectors` | Полный набор эталонных векторов `TV-01..TV-07` (`TV01_PRJ` `520000 -> 540500`, `79688 -> 84537`, увольнение `TV-03` `51000 / 2500`, `SHADOW_RUN` `TV-07` `195000 / 12916`) |
| `fast-check-conservation` | Законы сохранения центов (`0 + 7`, `Largest Remainder`, `Slip-First`, `Accrual-Period Isolation`, `SHADOW_RUN` non-cannibalizing isolation, единый `5000 bps` `AVAILABLE`-cap, `RULES_PARAMETER_MISSING`) |
