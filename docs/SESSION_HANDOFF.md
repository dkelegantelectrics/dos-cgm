# SESSION_HANDOFF — живой указатель сессии `DOS:CGM`

> Файл перезаписывается детерминированно по команде завершения рабочего дня (`<= 120` строк). Факты о системе живут в каноническом «доме» (`AGENTS.md` §1); здесь — только состояние работы.

## Current Stage

- **`Stage 0` (`Clean Docs & Repo Bootstrap`, `0.1..0.4`) = COMPLETE.**
- **`Stage 1A` (`Toolchain + Schema 0001 + PGlite Verification Suite`) = COMPLETE** — миграция `supabase/migrations/0001_initial_schema.sql` (`122` таблицы, `104` `ENUM`, `100 %` `ENABLE` + `FORCE RLS`), прослойка `supabase/tests/0000_pglite_auth_shim.sql` и пакет `packages/db-tests` (`18/18` проверок под `SET LOCAL ROLE authenticated`).
- **`Stage 1B` (`Snapshot Contracts [CTR-01..08], Unified Rules Engine, 0+7 Pockets Core, Cyprus Monthly Payroll 35(I)/2007, 3-Bucket Sub-Ledger, Rework Subrogation & Full TV-01..TV-07 Suite`, `1B-P1 + 1B-P2`) = COMPLETE** — в `@dos-cgm/snapshots` заблокированы `[CTR-01]..[CTR-08]` и `ARCH-001` (`RulesParametersSchema` на `48` ключей без `.default()`); в `@dos-cgm/engine` реализованы `BigInt`-математика, раскладка `0 + 7 Pockets`, предохранитель `STAND_DOWN`, примитивы `Node 4`, append-only суб-леджер `AVAILABLE / HELD / DEBT` (`16` `LedgerTxType`, сторно, `HOLD_RELEASE` vs `ESCROW_RELEASE`), экономика переделок (суброгация `3. Buffer / AWP` по `origin_project_id`, единый потолок `5000 bps` строго от `AVAILABLE` для активных листков и при увольнении с `DEBT_WRITE_OFF -> unrecovered_loss`, детерминированный `rework_advisor` с `ENGINEERING_VIEW` `0 *_cents`), ежемесячный ФОТ Кипра (`SHADOW_RUN` без каннибализации + `HIGH_TRUST_BENCHMARK` шлюз, `Rule F` `prior_base_topup_offset_cents`, `Slip-First` взносы, сигналы `[P5]`, расчёт ИТР, ворота `eop_bonus` + `closing sweep`, проекции `My Pay` и `CyBooks` `[CTR-06]`, `Loss Attribution Matrix`), полностью заблокированные сквозными векторами `TV-01..TV-07` и `fast-check` законами сохранения.

## Last Verified

| Проверка | Результат |
| :--- | :--- |
| `time npm run verify` (`2027-01-01`, `Stage 1B`) | **`0 errors`, `52/52` passed (`8` snapshots + `26` engine + `18` SQL), `13.55s < 15s`** |
| `npm run typecheck` (`tsc -b tsconfig.json`) | `0 errors` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, включая `test/`) |
| `node scripts/verify-deterministic.mjs` | `Lint-Deterministic = 0 errors` (`14` prod TS-файлов: ноль `float`/`parseFloat`/`toFixed`/`.default()` на ставках) |
| `scripts/verify-zero-legacy.sh` | `Zero-Legacy Grep = 0 matches` |
| `scripts/verify-doc-schema-consistency.py` | `Doc-Schema-Consistency = 0 errors` (`122` `CREATE TABLE`, `104` `CREATE TYPE`, `447` `REFERENCES`) |
| `scripts/verify-sql-static.mjs` | `SQL-Static = 0 errors` (`122` таблиц, `104` `ENUM`, `108` `bigint *_cents`, `RLS ENABLE+FORCE 100%`) |
| `scripts/arch-lint.sh` (`currentStage = 1B`) | `Arch-Lint = 0 errors` (`28` файлов, `[INV-01..09]` и `[CTR-01..08]` покрыты в коде и тестах) |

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

**Stage 1C-P1: `cy_bs7671.ts` Physical Tables, Pass 1 `ResourceClaim` Schemas & Cyprus Seed Catalog Loader** — детерминированный нормативный модуль `cy_bs7671.ts` (таблицы сечений, падения напряжения, коэффициентов группировки $C_g$, заполнения труб и лотков), изолированные схемы `Pass 1 ResourceClaim` (`[INV-07]`) для 6 инженерных доменов и загрузчик стартового кипрского каталога `Cyprus Seed Catalog` (`SHADOW_RUN`).

## Open Punchlist

| Коридор | ID | Пункт | Статус |
| :--- | :--- | :--- | :--- |
| `[ARCH]` | `PL-001` | `S3`: синхронизировать иллюстративную ячейку балла `EMP_AE_1` (`-4000 -> -8000`) в ненормативной таблице `03_MOTIVATION_AND_7POCKETS_LEDGER.md` §10.1 `D16` с нормативной формулой `03` §5.5 (`20000 - 8000 - 20000 = -8000`) | `OPEN` |
| `[DATA]` | `DATA-001` | Бухгалтер подтверждает боевые значения `employer_burden_components` для `rules_versions` | `OPEN` |
| `[DATA]` | `DATA-002` | Директор вносит стартовые `seeded_norm_minutes` каталога (`Cyprus Seed Catalog` loader — `Stage 1C`) | `OPEN` |
| `[UI]` | `UI-001` | Прототип `Office Dense` (сетка `38px`, ящик `Shift+P`) на `localhost:5173` в `Stage 2` | `OPEN` |
| `[BUG]` | — | Пусто | — |

### Closed in Stage 1A..1B (`2027-01-01`)

| Коридор | ID | Закрытие | Статус |
| :--- | :--- | :--- | :--- |
| `[ARCH]` | `ARCH-001` | Единый `Zod`-реестр `RulesParametersSchema` (`48` ключей узлов `01..05` без `.default()`, `RULES_PARAMETER_MISSING`) реализован в `@dos-cgm/snapshots` и заблокирован `contracts-and-rules.spec.ts` + `verify-deterministic.mjs` | `CLOSED` |
| `[ARCH]` | `ARCH-002` | Топологический порядок `0001_initial_schema.sql` проверен в `pglite` (`01-schema-introspection.spec.ts`) | `CLOSED` |
| `[ARCH]` | `ARCH-003` | Триггеры заморозки и каталога проверены в `pglite` (`03-freeze-gates-and-catalog-ops.spec.ts`) | `CLOSED` |

## Context Hints

- Читать первыми для `Stage 1C-P1`: `docs/architecture/01_ENGINEERING_AND_QUOTING.md` (каталог, 6 доменов, `Pass 1 ResourceClaim`, `cy_bs7671.ts`), `docs/architecture/00_GLOSSARY_CODE_KEYS.md`, `packages/snapshots/src/contracts.ts`.
- Все деньги — `BigInt` `*_cents`; ноль `float`/`numeric`/`parseFloat` и ноль `.default()` на ставках; проверка — `time npm run verify` (`< 15s`).

## Locked Tests

| Тест | Что фиксирует |
| :--- | :--- |
| `packages/snapshots/test/contracts-and-rules.spec.ts` | `ARCH-001`, `[CTR-01..08]`, `[INV-01]`, `[INV-03]`, `[INV-04]`: `RULES_PARAMETER_MISSING` (`48` ключей), `ZERO_CENTS_VIOLATION` на `CTR-01/04/05`, `canonicalJson` + `SHA-256`, `stripWorkforceCompForEngineering` |
| `packages/engine/test/pockets-and-vectors.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-05]`, `[INV-06]`, `[INV-08]`: `TV-01` Day 0 и `planned_cents` (`520000 -> 538000 -> 540500`), `ESTIMATION_FEE_SKU`, `Largest Remainder`, `TV-06a/b`, `WARRANTY_DLP` & `Stage 7` routing, `STAND_DOWN`, `Node 4` (`04` §13) |
| `packages/engine/test/conservation.property.spec.ts` | `[INV-01]`, `[INV-08]`: генеративные законы сохранения центов `0 + 7 Pockets`, изоляции `ENGINEERING_SERVICE`/`FIELD_LABOR` и идемпотентности `allocateLargestRemainder` / `splitByBps` (`fast-check`, `250` прогонов) |
| `packages/engine/test/tv01-lifecycle.spec.ts` | `[INV-01]`, `[INV-03..06]`, `[INV-08]`, `[INV-09]`, `[CTR-02/04/06/07/08]`: двухмесячный цикл `TV-01` (`2026-10` и `2026-11`, `D1..D21`), `Slip-First` листы (`128704n` / `38611n` и `12656n` / `3796n`), ИТР (`6555n` / `1966n`), `rework_advisor`, `ESCROW_RELEASE=656n`, `eop_bonus` (`943n/1571n/1215n`) и `SETTLED` водопад `P7: 78490n -> 79246n -> 79688n -> 84537n` (`540500n`) |
| `packages/engine/test/tv02-to-tv07.spec.ts` | `[INV-01]`, `[INV-03..06]`, `[INV-08]`, `[INV-09]`: эталонные векторы `TV-02`, `TV-03` (активный и offboarding `5000 bps` cap + `DEBT_WRITE_OFF`), `TV-04a/b` (`Rule F`), `TV-05`, `TV-06a/b`, `TV-07a/b` (`SHADOW_RUN`), все `16` `LedgerTxType`, сторно и шторка `My Pay` `•••• €` |
| `packages/engine/test/payroll-conservation.property.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-05]`, `[INV-08]`: `fast-check` (`250` прогонов) законы неприкосновенности базы `35(I)/2007`, неканнибализации `SHADOW_RUN`/`ESCROW_RELEASE` (`Rule A`), нулевой двойной оплаты `Rule F` и замкнутости `closing sweep` |
| `packages/db-tests/src/01-schema-introspection.spec.ts` | `[INV-01]`, `[INV-02]`, `[INV-07]`: `122` таблицы `public` с `ENABLE`+`FORCE RLS`, `104` `ENUM`, `gen_uuid_v7()`, `100 %` `*_cents` = `bigint` |
| `packages/db-tests/src/02-rls-killswitch-and-isolation.spec.ts` | `[INV-02]`, `[INV-04]`, `[INV-09]`: изоляция тенантов, 0-сек kill-switch, `0 rows` по `*_cents` для `Apr..SUPERVISOR`, `payslip_self` в `BYOD_PERSONAL_PWA` |
| `packages/db-tests/src/03-freeze-gates-and-catalog-ops.spec.ts` | `[INV-03]`, `[INV-05]`, `[INV-08]`, `ARCH-003`, `Block A`: заморозка версий/периодов/счетов, `NEGATIVE_LINE_CONTRIBUTION`, `SIGNING_LOCKED`, `Block A` RPC, `SplitAllocationError` |
| `packages/db-tests/src/04-operational-gates.spec.ts` | `[INV-06]`, `[INV-09]`: `hr.check_stage_admission` (`SHADOW_RUN`, `ETEK_REGISTRATION`), `10000 bps`, `draw_rope_left_in_place`, медиа `1280x720..2560` + `ON_SHIFT` GPS |
