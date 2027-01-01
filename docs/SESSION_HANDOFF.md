# SESSION_HANDOFF — живой указатель сессии `DOS:CGM`

> Файл перезаписывается детерминированно по команде завершения рабочего дня (`<= 120` строк). Факты о системе живут в каноническом «доме» (`AGENTS.md` §1); здесь — только состояние работы.

## Current Stage

- **`Stage 0` (`Clean Docs & Repo Bootstrap`, `0.1..0.4`) = COMPLETE.**
- **`Stage 1A` (`Toolchain + Schema 0001 + PGlite Verification Suite`) = COMPLETE** — миграция `supabase/migrations/0001_initial_schema.sql` (`122` таблицы, `104` `ENUM`, `100 %` `ENABLE` + `FORCE RLS`), прослойка `supabase/tests/0000_pglite_auth_shim.sql` и пакет `packages/db-tests` (`18/18` проверок под `SET LOCAL ROLE authenticated`).
- **`Stage 1B` (`Snapshot Contracts [CTR-01..08], Unified Rules Engine, 0+7 Pockets Core, Cyprus Monthly Payroll 35(I)/2007, 3-Bucket Sub-Ledger, Rework Subrogation & Full TV-01..TV-07 Suite`, `1B-P1 + 1B-P2`) = COMPLETE** — заблокированы `[CTR-01]..[CTR-08]`, `ARCH-001` (`RulesParametersSchema` на `48` ключей без `.default()`), `0 + 7 Pockets`, `STAND_DOWN`, примитивы `Node 4`, суб-леджер `AVAILABLE / HELD / DEBT`, суброгация переделок с потолком `5000 bps` от `AVAILABLE`, ФОТ Кипра (`SHADOW_RUN`, `Rule F`, `Slip-First`, ИТР, `eop_bonus`, `closing sweep`, `My Pay`, `CyBooks`), `TV-01..TV-07` и `fast-check`.
- **`Stage 1C-P1` (`Normative Physical Core cy_bs7671.ts + Explain Calculation, Pass 1 ResourceClaim Bus & Deterministic Cyprus Seed Catalog Loader`) = COMPLETE** — физическое ядро `cy_bs7671.ts` (`MODULE_VERSION = '1.0.0'`, `0` `float`, `ExplainCard` с `0 *_cents`), шина `Pass 1` `claims.ts` (`6` `Zod`-схем `ResourceClaim`, `CLM-<26>`, `validateAndSortClaimsPass1`) и загрузчик `seed-catalog.ts` (`cyprus-seed-catalog.v1.json`).
- **`Stage 1C-P2` (`Pass 2 Unified Graph Solver S0..S17, compileBom with Block A Overrides, [CTR-01..03] Emitters & <15s Verify Optimization`) = COMPLETE** — в `@dos-cgm/engine` реализованы: (1) детерминированный графовый решатель `solver.ts` (`solveProjectGraph` `S0..S17`, `Dijkstra` с лексикографической кучей `(cost, vertexId, edgeId)` и `via_node_ids`, двухветочный `ABANDONED_IN_PLACE` `PURGED_UNPULLED` vs `RETAINED_DEAD_ISOLATED`, сегрегация `Band I/II` с `rip-up & reroute` и `Divider`, упаковка жил в трубы/лотки, монотонный цикл `CSA_UPSIZE`, `EXT_RING_10MM`, `RCBO` нули, локальные изоляторы, `balancePhases` `3P_TPN`, `ENCLOSURE_DIN`, `DALI`/`KNX`, `outputHash`); (2) компилятор `compile-bom.ts` (`compileQuoteBomAndSnapshots`, compile-safe `Project Override` Блока А и ручные строки всех `3` `cost_class`, `CLIENT_SUPPLIED`, `stripCompiledQuoteForEngineering` с `0 *_cents`, эмиссия и `Zod`-валидация `[CTR-01..03]` со стыковкой в `buildProjectBudgetFromSnapshot`); (3) оптимизация `vitest.config.ts` (`projects`: `in-memory` single-fork + `db-pglite` isolated, `11.00s < 15s`).

## Last Verified

| Проверка | Результат |
| :--- | :--- |
| `time npm run verify` (`2027-01-01`, `Stage 1C-P2`) | **`0 errors`, `75/75` passed (`8` snapshots + `49` engine + `18` SQL), `11.00s < 15s`** |
| `npm run typecheck` (`tsc -b tsconfig.json`) | `0 errors` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, включая `test/`) |
| `node scripts/verify-deterministic.mjs` | `Lint-Deterministic = 0 errors` (`19` prod TS-файлов: ноль `float`/`parseFloat`/`toFixed`/`.default()` на ставках) |
| `scripts/verify-zero-legacy.sh` | `Zero-Legacy Grep = 0 matches` |
| `scripts/verify-doc-schema-consistency.py` | `Doc-Schema-Consistency = 0 errors` (`122` `CREATE TABLE`, `104` `CREATE TYPE`, `447` `REFERENCES`) |
| `scripts/verify-sql-static.mjs` | `SQL-Static = 0 errors` (`122` таблиц, `104` `ENUM`, `108` `bigint *_cents`, `RLS ENABLE+FORCE 100%`) |
| `scripts/arch-lint.sh` (`currentStage = 1C`) | `Arch-Lint = 0 errors` (`38` файлов, `[INV-01..09]` и `[CTR-01..08]` + изоляция шины и ядра) |

## Canonical File Index (11 документов)

| № | Файл | Содержание |
| :---: | :--- | :--- |
| 1 | `docs/architecture/00_MASTER_CONTEXT.md` | `L0`: `P0 -> STAND_DOWN -> P1..P5`, `[INV-01]..[INV-09]`, реестр `122` таблиц, `[CTR-01]..[CTR-08]`, RBAC |
| 2 | `docs/architecture/00_GLOSSARY_CODE_KEYS.md` | `L0`: словарь канонических `code_key` (`Block A` overrides/audit, `STANDARD_CONTRIBUTION`) |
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

**Stage 1 Exit Gate: Independent Read-Only Red-Team Audit (`agy --mode plan` after `/clear`) -> Stage 2 Node 1 Web (`Office Dense`)** — независимая read-only красная команда всего фундамента `Stage 1` (`0001_initial_schema.sql`, `pglite` RLS/Freeze, `@dos-cgm/snapshots` `[CTR-01..08]`, `@dos-cgm/engine` `Node 1/3/4` + `Pass 1/2` + `compileBom`), закрытие находок и переход к `Stage 2` (`Node 1` `Office Dense` Web UI).

## Open Punchlist

| Коридор | ID | Пункт | Статус |
| :--- | :--- | :--- | :--- |
| `[ARCH]` | `PL-001` | `S3`: синхронизировать иллюстративную ячейку балла `EMP_AE_1` (`-4000 -> -8000`) в ненормативной таблице `03_MOTIVATION_AND_7POCKETS_LEDGER.md` §10.1 `D16` с нормативной формулой `03` §5.5 (`20000 - 8000 - 20000 = -8000`) | `OPEN` |
| `[DATA]` | `DATA-001` | Бухгалтер подтверждает боевые значения `employer_burden_components` для `rules_versions` | `OPEN` |
| `[DATA]` | `DATA-002` | Директор вносит боевые `seeded_norm_minutes` в `DATA_002_CY_SEED_CATALOG_V1.json` (загрузчик `seed-catalog.ts` готов в `Stage 1C-P1`) | `OPEN` |
| `[UI]` | `UI-001` | Прототип `Office Dense` (сетка `38px`, ящик `Shift+P`) на `localhost:5173` в `Stage 2` | `OPEN` |
| `[BUG]` | — | Пусто | — |

### Closed in Stage 1A..1B (`2027-01-01`)

| Коридор | ID | Закрытие | Статус |
| :--- | :--- | :--- | :--- |
| `[ARCH]` | `ARCH-001` | `RulesParametersSchema` (`48` ключей без `.default()`, `RULES_PARAMETER_MISSING`) в `@dos-cgm/snapshots` | `CLOSED` |
| `[ARCH]` | `ARCH-002` | Топологический порядок `0001_initial_schema.sql` проверен в `pglite` (`01-schema-introspection.spec.ts`) | `CLOSED` |
| `[ARCH]` | `ARCH-003` | Триггеры заморозки и каталога проверены в `pglite` (`03-freeze-gates-and-catalog-ops.spec.ts`) | `CLOSED` |

## Context Hints

- Для `Stage 1 Red-Team`: запускать чистой сессией `agy --mode plan` после `/clear` и коммита `Stage 1C-P2` (`docs/WORKFLOW.md` §13).
- Все деньги — `BigInt` `*_cents`; ноль `float`/`numeric`/`parseFloat` и ноль `.default()` на ставках; проверка — `time npm run verify` (`< 15s`).

## Locked Tests

| Тест | Что фиксирует |
| :--- | :--- |
| `packages/snapshots/test/contracts-and-rules.spec.ts` | `ARCH-001`, `[CTR-01..08]`, `[INV-01]`, `[INV-03]`, `[INV-04]`: `RULES_PARAMETER_MISSING` (`48` ключей), `ZERO_CENTS_VIOLATION` на `CTR-01/04/05`, `canonicalJson` + `SHA-256`, `stripWorkforceCompForEngineering` |
| `packages/engine/test/pockets-and-vectors.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-05]`, `[INV-06]`, `[INV-08]`: `TV-01` Day 0 (`520000 -> 538000 -> 540500`), `ESTIMATION_FEE_SKU`, `Largest Remainder`, `TV-06a/b`, `WARRANTY_DLP` & `Stage 7`, `STAND_DOWN`, `Node 4` |
| `packages/engine/test/conservation.property.spec.ts` | `[INV-01]`, `[INV-08]`: законы сохранения центов `0 + 7 Pockets`, изоляции `ENGINEERING_SERVICE`/`FIELD_LABOR` и идемпотентности `allocateLargestRemainder` / `splitByBps` (`fast-check`, `250` прогонов) |
| `packages/engine/test/tv01-lifecycle.spec.ts` | `[INV-01]`, `[INV-03..06]`, `[INV-08]`, `[INV-09]`, `[CTR-02/04/06/07/08]`: двухмесячный цикл `TV-01` (`D1..D21`), `Slip-First`, ИТР, `rework_advisor`, `ESCROW_RELEASE=656n`, `eop_bonus` и `SETTLED` водопад (`540500n`) |
| `packages/engine/test/tv02-to-tv07.spec.ts` | `[INV-01]`, `[INV-03..06]`, `[INV-08]`, `[INV-09]`: векторы `TV-02..TV-07`, потолок `5000 bps` + `DEBT_WRITE_OFF`, `Rule F`, `SHADOW_RUN`, все `16` `LedgerTxType`, сторно и шторка `•••• €` |
| `packages/engine/test/payroll-conservation.property.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-05]`, `[INV-08]`: `fast-check` (`250` прогонов) законы базы `35(I)/2007`, неканнибализации `SHADOW_RUN` (`Rule A`), `Rule F` и замкнутости `closing sweep` |
| `packages/engine/test/cy-bs7671.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-06]`: примеры `01 §12.12` (`20A Radial`, `32A Ring Final` upsize `2.5->4.0`, `24V LED DC`), `ExplainCard` (`0 *_cents`) + `ReferenceTableViewer`, `S11` `38+10`, `S13` изоляторы, `S15` `DALI`/`KNX` |
| `packages/engine/test/claims-pass1.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-07]`: `6` `Zod`-схем `ResourceClaim`, Crockford Base32 `^CLM-[0-9A-HJKMNP-TV-Z]{26}$`, инвариантность сортировки `Pass 1` (`fast-check`), `OPENING_DK_INHOUSE_OVER_32`, `CLAIM_DUPLICATE_ID` |
| `packages/engine/test/seed-catalog.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-06]`, `[INV-08]`: `cyprus-seed-catalog.v1.json` (`SHADOW_RUN`, все `6` этапов и системные SKU), CSV round-trip без `parseFloat`, `auditCatalogMarginAgainstRules` (`0` блокировок) |
| `packages/engine/test/unified-graph-solver.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-06]`, `[INV-07]`: `Pass 2` `solveProjectGraph` (`S0..S17`), `Tray+Riser+Conduit` + `PASS_THROUGH`, `rip-up & reroute` + `Divider`, 2-веточный `ABANDONED_IN_PLACE`, `CSA_UPSIZE`, `RCBO`, `balancePhases`, `fast-check` (`100` перестановок) |
| `packages/engine/test/compile-bom-and-snapshots.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-06]`, `[INV-08]`, `[CTR-01..03]`: сквозная 2-этажная вилла Кипра (`GF+1F`, `sum(P0..P7)===totalCents`, `0 *_cents` в `CTR-01`/`ENGINEERING_VIEW`, `BUILDER_BWIC`), выживаемость `Block A` overrides при пересчёте графа, `CLIENT_SUPPLIED`, `NEGATIVE_LINE_CONTRIBUTION` |
| `packages/db-tests/src/01-schema-introspection.spec.ts` | `[INV-01]`, `[INV-02]`, `[INV-07]`: `122` таблицы `public` с `ENABLE`+`FORCE RLS`, `104` `ENUM`, `gen_uuid_v7()`, `100 %` `*_cents` = `bigint` |
| `packages/db-tests/src/02-rls-killswitch-and-isolation.spec.ts` | `[INV-02]`, `[INV-04]`, `[INV-09]`: изоляция тенантов, 0-сек kill-switch, `0 rows` по `*_cents` для `Apr..SUPERVISOR`, `payslip_self` в `BYOD_PERSONAL_PWA` |
| `packages/db-tests/src/03-freeze-gates-and-catalog-ops.spec.ts` | `[INV-03]`, `[INV-05]`, `[INV-08]`, `ARCH-003`, `Block A`: заморозка версий/периодов/счетов, `NEGATIVE_LINE_CONTRIBUTION`, `SIGNING_LOCKED`, `Block A` RPC, `SplitAllocationError` |
| `packages/db-tests/src/04-operational-gates.spec.ts` | `[INV-06]`, `[INV-09]`: `hr.check_stage_admission` (`SHADOW_RUN`, `ETEK_REGISTRATION`), `10000 bps`, `draw_rope_left_in_place`, медиа `1280x720..2560` + `ON_SHIFT` GPS |
