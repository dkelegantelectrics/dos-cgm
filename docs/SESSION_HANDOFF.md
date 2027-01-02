# SESSION_HANDOFF — живой указатель сессии `DOS:CGM`

> Файл перезаписывается детерминированно по команде завершения рабочего дня (`<= 120` строк). Факты о системе живут в каноническом «доме» (`AGENTS.md` §1); здесь — только состояние работы.

## Current Stage

- **`Stage 0` (`Clean Docs & Repo Bootstrap`, `0.1..0.4`) = COMPLETE.**
- **`Stage 1A..1C` (`Schema 0001 + PGlite`, `[CTR-01..08] + 0+7 Pockets + Payroll 35(I)/2007`, `cy_bs7671 + Pass 1/2 Solver + compileBom`) = COMPLETE**; проведён независимый read-only аудит `.local/redteam-2027-01-02.md` (`RT-S1-001..035`: `19 S1`, `14 S2`, `2 S3`).
- **`Stage 1D-P1..P4` (`SQL Security/ACL/Freeze`, `@dos-cgm/snapshots & @dos-cgm/engine Hardening`, `Solver S0..S17, compileBom & Static AST/SQL Gates`) = COMPLETE** — закрыты все `19/19 S1`-блокеров и все кодовые/тестовые находки `RT-S1-001..035` (`05`, `06`, `redteam-snapshots`, `redteam-payroll-and-pockets`, `redteam-solver-bom-and-gates`).
- **`Stage 1D-P5` (`L0/L1/L3 Canonical Doc Sync, 1:1 Doc <-> 0001_initial_schema.sql Gate, docs-links CI Gate & Full 35/35 Closure`) = COMPLETE** — по протоколу `Failing Test First` усилен `scripts/verify-doc-schema-consistency.py` (`RT-S1-032b`, 1:1 сверка `122` таблиц, `2027` колонок/ограничений, `104` `ENUM`, `32` `VIEW`, `455` `REFERENCES`), создан и подключён в CI `scripts/verify-docs-links.py` (`RT-S1-034b`), синхронизированы `00..05`, `WORKFLOW.md`, `DECISIONS.md` (`ADR-003`) и `03 §10.1 D16` (`-8000`, `PL-001`); **`35/35` находок `RT-S1-001..035` + `PL-001` = `CLOSED` (`0 OPEN` в коридорах `[BUG]` и `[ARCH]`)**.

## Last Verified

| Проверка | Результат |
| :--- | :--- |
| `time npm run verify` (`2027-01-02`, `Stage 1D-P5`) | **`0 errors`, `123/123` passed (`15` snapshots + `70` engine + `38` SQL), `14.20s < 15s` (`SQL = 9.98s`)** |
| `npm run typecheck` (`tsc -b tsconfig.json`) | `0 errors` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) |
| `node scripts/verify-deterministic.mjs` | `AST Lint-Deterministic = 0 errors` (`19` prod TS-файлов: `TypeScript AST`, ноль `float`/`parseFloat`/`toFixed`/`Number(*_cents)`/`.default()`) |
| `scripts/verify-zero-legacy.sh` | `Zero-Legacy Grep = 0 matches` |
| `python3 scripts/verify-doc-schema-consistency.py` | `Doc-Schema-Consistency = 0 errors` (`1:1 Doc <-> 0001`: `122` таблиц, `2027` колонок, `104` `ENUM`, `32` `VIEW`, `455` `REFERENCES`) |
| `python3 scripts/verify-docs-links.py` | `Docs-Links = 0 errors` (`[INV-01..09]`, `[CTR-01..08]`, пути файлов, `@dos-cgm/*`, `SESSION_HANDOFF <= 120` строк) |
| `node scripts/verify-sql-static.mjs` | `SQL-Static = 0 errors` (`122` таблиц, `104` `ENUM`, `112` `bigint *_cents` колонок, `122` `RLS` политик) |
| `scripts/arch-lint.sh` (`currentStage = 1C`) | `Arch-Lint = 0 errors` (`43` файлов, `../tab/` импорты, `@dos-cgm/engine/claims` и пары `[CTR-01..08]`) |

## Canonical File Index (11 документов)

| № | Файл | Содержание |
| :---: | :--- | :--- |
| 1 | `docs/architecture/00_MASTER_CONTEXT.md` | `L0`: `P0 -> STAND_DOWN -> P1..P5`, `[INV-01]..[INV-09]`, реестр `122` таблиц, `[CTR-01]..[CTR-08]` (`50` ключей `[CTR-08]`), RBAC |
| 2 | `docs/architecture/00_GLOSSARY_CODE_KEYS.md` | `L0`: словарь канонических `code_key` (`Block A`, `STANDARD_CONTRIBUTION`, `solver_thresholds`, `billing_milestones_bps`) |
| 3 | `docs/architecture/01_ENGINEERING_AND_QUOTING.md` | `Node 1` (`38` таблиц): каталог, `Block A` overrides & RPC, 6 доменов, граф, `cy_bs7671.ts`, DDL, RLS |
| 4 | `docs/architecture/02_FIELD_EXECUTION_PWA.md` | `Node 2` (`28` таблиц): `BYOD Web PWA`, водораздел со шнуром, камера `2048–2560 px`, `Envelope v1`, DDL, RLS |
| 5 | `docs/architecture/03_MOTIVATION_AND_7POCKETS_LEDGER.md` | `Node 3` + `Rules Engine` (`19` таблиц): карманы `0 + 7`, `SHADOW_RUN`, потолок `5000 bps`, `TV-01..TV-07`, DDL, RLS |
| 6 | `docs/architecture/04_PROCUREMENT_AND_ACCOUNTING.md` | `Node 4` (`18` таблиц): закупки, `roughin_basket_ratio_bps`, НДС, `40/40/20`, экспорт `QuickBooks`/`CyBooks`, DDL |
| 7 | `docs/architecture/05_HR_AND_ASSETS.md` | `Node 5` (`19` таблиц): роли, `auth_guard`, kill-switch, `Wave 4` допуски, стык `Stage 7` (§16), активы, DDL |
| 8 | `docs/architecture/DESIGN.md` (+ симлинк `DESIGN.md`) | Токены, `Office Dense`, `Field Rugged`, шторка `•••• €`, камера `2048–2560 px` |
| 9 | `docs/WORKFLOW.md` | Память `L0..L3`, `Downloadable Brief File Rule`, CI Gates (`docs-links`), `pglite`, волны, `Stage 0..7` |
| 10 | `docs/archive/DECISIONS.md` | `L3`: `ADR-001` (`Block A` + `Stage 7`), `ADR-002` (`auth_guard`), `ADR-003` (`Stage 1D` hardening & `50`-key `[CTR-08]`) |
| 11 | `docs/SESSION_HANDOFF.md` | Живой указатель сессии |

## Next Outcome

**Stage 1 Exit Gate v2: Independent Read-Only Red-Team Audit v2 (agy --mode plan after /clear) -> Stage 2 Node 1 Web (Office Dense)**

## Open Punchlist (`.local/redteam-2027-01-02.md`)

| Коридор | ID | Срез / Severity / Содержание | Статус |
| :--- | :--- | :--- | :--- |
| `[DATA]` | `DATA-001..002` | Боевые ставки `employer_burden_components` от бухгалтера (`DATA-001`) и `seeded_norm_minutes` от директора (`DATA-002`) | `OPEN` |
| `[UI]` | `UI-001` | Прототип `Office Dense` (`38px`, `Shift+P`) на `localhost:5173` в `Stage 2` (`35/35` находок `RT-S1-001..035` закрыты) | `OPEN` |

### Closed in Stage 1A..1D-P5 (`2027-01-01..02` — `35/35` `RT-S1-001..035` + `PL-001` `CLOSED`, `0 OPEN` in `[BUG]` / `[ARCH]`)

| Коридор | ID | Закрытие | Статус |
| :--- | :--- | :--- | :--- |
| `[ARCH]` | `ARCH-001..003` | `RulesParametersSchema` без `.default()`; топология и базовые триггеры `0001` в `pglite` (`01`, `03`) | `CLOSED` |
| `[BUG]` | `RT-S1-001..011`, `020..024`, `033` | SQL-ядро `0001`: `NOSUPERUSER` `v_definer_owner`, `search_path=''`, read-only `VIEW` ACL, `EXECUTE` whitelist, кросс-тенантные FK, freeze ФОТ/бюджетов/15 таблиц графа/parent-repointing, запрет `DELETE` + `35(I)/2007`, `STAND_DOWN`/GPS/PONR, HITL аудит, `100%` `asUser`, сид `35/35` `*_cents` и `22/22` append-only (`05`, `06`) | `CLOSED` |
| `[BUG]` | `RT-S1-012..015`, `025..029` | `SafeIntSchema`, `payload_hash`, `[CTR-07]` `'MANAGEMENT_FIXED'` + ставки `> 0n` (`012`); однократный `REWORK_DEDUCT` (`013`); `assertDirectorApproval` `[INV-06]` (`014`); `WARRANTY_DLP` -> корп. `P7_MARGIN` (`015`); пакетный `Rule F` (`025`); сброс `ZDB` (`026`); `projectMyPayCard` (`027`); `STAND_DOWN` `0n` + `DISCOUNT_EXCEEDS_PROJECT_MARGIN` (`028`); инварианты `[CTR-03/04/06]`, потолки ИТР и `SHADOW_RUN` `EoP` (`029`) | `CLOSED` |
| `[ARCH]` | `RT-S1-016..019`, `030..031`, `035` | `negative_contribution_override` в `[CTR-02]` и покомнатный `[CTR-01]` с `z_m_mm` (`016`); `ABANDONED_IN_PLACE`, `ExplainCard`/`S11` после `CSA_UPSIZE`, `S6.5` `Divider` и слияние `BOX_VOLUME_CLAIM` (`017`); `S13` `>45A`, `NODE_DONOR`, `RIGID_PVC`/`16..35mm²` (`018`); `@dos-cgm/engine/claims` + `arch-lint.sh` (`019`); `S3` spur + `S15` `bus_segment_key` + фильтр алертов (`030`); `50` ключей `[CTR-08]` (`031`); `node2.canonical_json`, `CentsBigIntSchema`, `+1` крепёж, DC `+V/-V`, `computeClaimId` (`035`) | `CLOSED` |
| `[ARCH]` | `RT-S1-032`, `RT-S1-034`, `PL-001` | AST `verify-deterministic.mjs`, `112`-кол. `verify-sql-static.mjs`, 1:1 `verify-doc-schema-consistency.py` (`00..05` <-> `0001`), `verify-docs-links.py` в `verify` + CI, синхронизация `00..05`/`WORKFLOW.md`/`ADR-003` и балл `-8000` в `03 §10.1 D16` (`PL-001`) | `CLOSED` |

## Context Hints

- Перед переходом к `Stage 2` (`Node 1 Web — Office Dense`): выполнить `/clear` и запустить независимый read-only аудит `Red-Team v2` (`agy --mode plan`, `WORKFLOW.md` §13) начиная с `00_MASTER_CONTEXT.md` и `00_GLOSSARY_CODE_KEYS.md`.
- Все деньги — `BigInt` `*_cents`; ноль `float`/`numeric`/`parseFloat` и ноль `.default()` на ставках (`50` ключей `RulesParametersSchema`).

## Locked Tests

| Тест | Что фиксирует |
| :--- | :--- |
| `packages/snapshots/test/contracts-and-rules.spec.ts` | `ARCH-001`, `[CTR-01..08]`, `[INV-01]`, `[INV-03]`, `[INV-04]`: `RULES_PARAMETER_MISSING` (`50` ключей), `ZERO_CENTS_VIOLATION`, `canonicalJson` + `SHA-256`, `stripWorkforceCompForEngineering` |
| `packages/snapshots/test/redteam-snapshots.spec.ts` | `RT-S1-012`, `029`, `031a`, `035a`: `SafeIntSchema`, `CentsBigIntSchema` (`"-0"`/`"00100"`), `SNAPSHOT_PAYLOAD_HASH_MISMATCH`, `[CTR-07]` `'MANAGEMENT_FIXED'`, `[CTR-08]` `50` ключей/zero-hold/waste `>=10000`, инварианты `[CTR-03/04/06]`, токены `findZeroCentsViolations` |
| `packages/engine/test/pockets-and-vectors.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-05]`, `[INV-06]`, `[INV-08]`: `TV-01` Day 0 (`520000 -> 538000 -> 540500`), `ESTIMATION_FEE_SKU`, `Largest Remainder`, `TV-06a/b`, `WARRANTY_DLP`, `STAND_DOWN`, `Node 4` |
| `packages/engine/test/conservation.property.spec.ts` | `[INV-01]`, `[INV-08]`: законы сохранения центов `0 + 7 Pockets`, изоляции `ENGINEERING_SERVICE`/`FIELD_LABOR` и идемпотентности `allocateLargestRemainder` / `splitByBps` (`fast-check`, `250` прогонов) |
| `packages/engine/test/tv01-lifecycle.spec.ts` | `[INV-01]`, `[INV-03..06]`, `[INV-08]`, `[INV-09]`, `[CTR-02/04/06/07/08]`: двухмесячный цикл `TV-01` (`D1..D21`), `Slip-First`, ИТР, `rework_advisor`, `ESCROW_RELEASE=656n`, `eop_bonus` и `SETTLED` водопад (`540500n`) |
| `packages/engine/test/tv02-to-tv07.spec.ts` | `[INV-01]`, `[INV-03..06]`, `[INV-08]`, `[INV-09]`: векторы `TV-02..TV-07`, потолок `5000 bps` + `DEBT_WRITE_OFF`, `Rule F`, `SHADOW_RUN`, все `16` `LedgerTxType`, сторно и шторка `•••• €` |
| `packages/engine/test/payroll-conservation.property.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-05]`, `[INV-08]`: `fast-check` (`250` прогонов) законы базы `35(I)/2007`, неканнибализации `SHADOW_RUN` (`Rule A`), `Rule F` и замкнутости `closing sweep` |
| `packages/engine/test/redteam-payroll-and-pockets.spec.ts` | `RT-S1-012..015`, `025..029`, `031a`: запрет ставок `0n`, однократный `REWORK_DEDUCT` + пропуск долга месяца открытия, `assertDirectorApproval` `[INV-06]`, изоляция `WARRANTY_DLP` -> `P7_MARGIN`, пакетный `Rule F`, сброс `ZDB`, `projectMyPayCard`, `STAND_DOWN` `0n`, `DISCOUNT_EXCEEDS_PROJECT_MARGIN`, потолки ИТР и `SHADOW_RUN` `EoP` |
| `packages/engine/test/cy-bs7671.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-06]`: примеры `01 §12.12` (`20A Radial`, `32A Ring Final` upsize `2.5->4.0`, `24V LED DC`), `ExplainCard` (`0 *_cents`) + `ReferenceTableViewer`, `S11` `38+10`, `S13`, `S15` |
| `packages/engine/test/claims-pass1.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-07]`: `6` `Zod`-схем `ResourceClaim`, Crockford Base32 `^CLM-[0-9A-HJKMNP-TV-Z]{26}$`, инвариантность сортировки `Pass 1` (`fast-check`), `OPENING_DK_INHOUSE_OVER_32` |
| `packages/engine/test/seed-catalog.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-06]`, `[INV-08]`: `cyprus-seed-catalog.v1.json` (`SHADOW_RUN`, все `6` этапов, `RIGID_PVC` и `16..35mm²`), CSV round-trip без `parseFloat`, `auditCatalogMarginAgainstRules` (`0` блокировок) |
| `packages/engine/test/unified-graph-solver.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-06]`, `[INV-07]`: `Pass 2` `solveProjectGraph` (`S0..S17`), `Tray+Riser+Conduit`, `rip-up & reroute` + `Divider`, `ABANDONED_IN_PLACE`, `CSA_UPSIZE`, `RCBO`, `balancePhases` |
| `packages/engine/test/compile-bom-and-snapshots.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-06]`, `[INV-08]`, `[CTR-01..03]`: сквозная 2-этажная вилла Кипра (`GF+1F`, `sum(P0..P7)===totalCents`, `0 *_cents` в `CTR-01`), выживаемость `Block A` overrides, `CLIENT_SUPPLIED` |
| `packages/engine/test/redteam-solver-bom-and-gates.spec.ts` | `RT-S1-016..019`, `028b`, `030`, `031b`, `032a`, `035c`: `negative_contribution_override` в `[CTR-02]` + покомнатный `[CTR-01]` с `z_m_mm`, двухветочный `ABANDONED_IN_PLACE`, `ExplainCard`/`S11` после `CSA_UPSIZE`, `S6.5` `Divider`, слияние `BOX_VOLUME_CLAIM`, `S13` `>45A`, `NODE_DONOR`, `RIGID_PVC`/`16..35mm²`, `@dos-cgm/engine/claims` + `arch-lint.sh`, `S3` spur + `S15` `bus_segment_key`, AST/112-col SQL гейты, `+1` крепёж, DC `+V/-V` бухты, `computeClaimId` |
| `packages/db-tests/src/01-schema-introspection.spec.ts` | `[INV-01]`, `[INV-02]`, `[INV-07]`: `122` таблицы `public` с `ENABLE`+`FORCE RLS`, `104` `ENUM`, `gen_uuid_v7()`, `100 %` `*_cents` = `bigint` |
| `packages/db-tests/src/02-rls-killswitch-and-isolation.spec.ts` | `[INV-02]`, `[INV-04]`, `[INV-09]`, `RT-S1-033a`: изоляция тенантов, 0-сек kill-switch, невакуумный `DIRECTOR >= 1` + `0 rows` по всем `35` `*_cents` таблицам для `Apr..SUPERVISOR`, `payslip_self` в `BYOD_PERSONAL_PWA` |
| `packages/db-tests/src/03-freeze-gates-and-catalog-ops.spec.ts` | `[INV-03]`, `[INV-05]`, `[INV-08]`, `ARCH-003`, `Block A`: заморозка версий/периодов/счетов, `NEGATIVE_LINE_CONTRIBUTION`, `SIGNING_LOCKED`, `Block A` RPC, `SplitAllocationError` |
| `packages/db-tests/src/04-operational-gates.spec.ts` | `[INV-06]`, `[INV-09]`, `RT-S1-033b`: `100%` `h.asUser` (`0` `asAdmin`) на `hr.check_stage_admission`, `10000 bps` `task_crew_splits`, `draw_rope_left_in_place`, медиа `1280x720..2560` + `ON_SHIFT` GPS |
| `packages/db-tests/src/05-redteam-security-and-acl.spec.ts` | `[INV-01..04]`, `[INV-06]`, `[INV-09]`, `RT-S1-001..004/009/011/020/023a/024/033a`: `NOSUPERUSER` накат `0001`, `100%` `SECURITY DEFINER` `search_path=''`, read-only `VIEW` ACL, белый список `EXECUTE`, кросс-тенантные FK, fail-closed `field_session_mode()` |
| `packages/db-tests/src/06-redteam-freeze-and-gates.spec.ts` | `[INV-01..06]`, `[INV-08..09]`, `RT-S1-005..008/010/021..023b/027-SQL/033b/035-SQL`: изоляция/freeze `daily_time_entries`, `LOCKED`/`PAID` ФОТ и `CLOSED` бюджеты, блокировка parent-repointing, запрет `DELETE` и согласие `35(I)/2007`, `STAND_DOWN`/GPS/PONR, HITL аудит, freeze графа `SIGNED`, `payslip_self`, `node2.canonical_json`, `22/22` append-only + `32` `VIEW` |
