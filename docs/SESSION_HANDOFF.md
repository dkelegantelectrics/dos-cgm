# SESSION_HANDOFF — живой указатель сессии `DOS:CGM`

> Файл перезаписывается детерминированно по команде завершения рабочего дня (`<= 120` строк). Факты о системе живут в каноническом «доме» (`AGENTS.md` §1); здесь — только состояние работы.

## Current Stage

- **`Stage 0` (`Clean Docs & Repo Bootstrap`, `0.1..0.4`) = COMPLETE.**
- **`Stage 1A..1C` (`Schema 0001 + PGlite`, `[CTR-01..08] + 0+7 Pockets + Payroll 35(I)/2007`, `cy_bs7671 + Pass 1/2 Solver + compileBom`) = COMPLETE**; проведён независимый read-only аудит `.local/redteam-2027-01-02.md` (`RT-S1-001..035`: `19 S1`, `14 S2`, `2 S3`).
- **`Stage 1D-P1` (`SQL Security, search_path Lockdown, Views/ACL Hardening, Privacy Curtain, Hosted Supabase Parity & Financial RLS`) = COMPLETE** (`05-redteam-security-and-acl.spec.ts`, закрыты `RT-S1-001..004`, `009`, `011`, `020`, `023a`, `024`, `033a`).
- **`Stage 1D-P2` (`SQL Historical Freeze, Parent-Repointing Locks, 35(I)/2007 Delete/Consent Guards, Field Safety/PONR Gates & Full 22/22 Append-Only Suite`) = COMPLETE** — по протоколу `Failing Test First` создан блокирующий сьют `06-redteam-freeze-and-gates.spec.ts` (`10/10` эксплойтов воспроизведены до правки схемы) и закрыты все оставшиеся SQL-находки (`RT-S1-005..008`, `RT-S1-010`, `RT-S1-021..023`, `RT-S1-033` + SQL-части `RT-S1-027` и `RT-S1-035`). `0001_initial_schema.sql` полностью закрыт по всем `35` пунктам аудита.

## Last Verified

| Проверка | Результат |
| :--- | :--- |
| `time npm run verify` (`2027-01-02`, `Stage 1D-P2`) | **`0 errors`, `95/95` passed (`8` snapshots + `49` engine + `38` SQL), `14.18s < 15s`** |
| `npm run typecheck` (`tsc -b tsconfig.json`) | `0 errors` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) |
| `node scripts/verify-deterministic.mjs` | `Lint-Deterministic = 0 errors` (`19` prod TS-файлов: ноль `float`/`parseFloat`/`toFixed`/`.default()`) |
| `scripts/verify-zero-legacy.sh` | `Zero-Legacy Grep = 0 matches` |
| `scripts/verify-doc-schema-consistency.py` | `Doc-Schema-Consistency = 0 errors` (`122` `CREATE TABLE`, `104` `CREATE TYPE`, `447` `REFERENCES`) |
| `scripts/verify-sql-static.mjs` | `SQL-Static = 0 errors` (`122` таблиц, `104` `ENUM`, `RLS ENABLE+FORCE 100%`) |
| `scripts/arch-lint.sh` (`currentStage = 1C`) | `Arch-Lint = 0 errors` (`40` файлов, `[INV-01..09]` и `[CTR-01..08]`) |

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

**Stage 1D-P3: @dos-cgm/snapshots & @dos-cgm/engine Payroll/Rework/Rules Remediation (RT-S1-012..015, 025..029, 031, 035-TS)**

## Open Punchlist (`.local/redteam-2027-01-02.md`)

| Коридор | ID | Срез / Severity / Содержание | Статус |
| :--- | :--- | :--- | :--- |
| `[BUG]` | `RT-S1-012..015` | **`1D-P3` (`4 S1`)**: `SafeInt`, проверка `payload_hash` в конвертах, `[CTR-07]` `'MANAGEMENT_FIXED'` и границы `[CTR-08]` (`012`); однократный `REWORK_DEDUCT` и пропуск долга месяца открытия (`013`); HITL-гейты в `@dos-cgm/engine` (`014`); `WARRANTY_DLP` -> корп. `P7_MARGIN` и `ORIGIN_PROJECT_STATUS_REQUIRED` (`015`) | `OPEN` |
| `[BUG]` | `RT-S1-025..029` | **`1D-P3` (`5 S2`, SQL `027` закрыт в `1D-P2`)**: сверка `Rule F` по пакету отложенного периода (`025`); сброс `ZERO_DEFECT_BONUS` при дефекте (`026`); обязательный `viewerEmployeeId` и gross-бонус `projectMyPayCard` в TS (`027-TS`); `STAND_DOWN` при `0n` конверте и `DIRECTOR_DISCOUNT <= P7_MARGIN` (`028`); эксклюзивность сплитов и инварианты `[CTR-03/04/06]` (`029`) | `OPEN` |
| `[ARCH]` | `RT-S1-031`, `RT-S1-035-TS` | **`1D-P3/P4` (`1 S2 + 1 S3`, SQL `035` закрыт в `1D-P2`)**: вынос порогов решателя и вех `40/40/20` в `[CTR-08]` без fallback (`031`); `findZeroCentsViolations`/`CentsBigIntSchema` `"-0"` и мелкие уточнения решателя/BOM (`035-TS`) | `OPEN` |
| `[ARCH]` | `RT-S1-016`, `RT-S1-019` | **`1D-P4` (`2 S1`)**: перенос `negative_contribution_override` в `[CTR-02]` и поэтажная/покомнатная гранулярность `[CTR-01]` с `z_m_mm` (`016`); `arch-lint.sh` на относительные `../tab/` импорты и `@dos-cgm/engine/claims` (`019`) | `OPEN` |
| `[BUG]` | `RT-S1-017..018` | **`1D-P4` (`2 S1`)**: `ABANDONED_IN_PLACE` на лотках/замороженных рёбрах, `ExplainCard` после `CSA_UPSIZE` и слияние `BOX_VOLUME_CLAIM` (`017`); `P0` `S13` изоляторы `>45A`, `NODE_DONOR`, `RIGID_PVC` и сид-SKU `16..35mm²` (`018`) | `OPEN` |
| `[BUG]` | `RT-S1-030`, `RT-S1-032` | **`1D-P4` (`2 S2`)**: `S3` тупиковые отводы `via_node_ids`, `S15` `DALI`/`KNX` и фильтр алертов `ENGINEERING_VIEW` (`030`); AST/SQL/Doc усиление статических скриптов (`032`) | `OPEN` |
| `[ARCH]` | `RT-S1-034`, `PL-001` | **`1D-P4` (`2 S3`)**: паритет `WORKFLOW.md`/CI (`034`); синхронизация L1 DDL + `03 §10.1 D16` (`PL-001`) | `OPEN` |
| `[DATA]` | `DATA-001..002` | Боевые ставки `employer_burden_components` от бухгалтера (`DATA-001`) и `seeded_norm_minutes` от директора (`DATA-002`) | `OPEN` |
| `[UI]` | `UI-001` | Прототип `Office Dense` (`38px`, `Shift+P`) на `localhost:5173` в `Stage 2` (после закрытия всех `S1` `Stage 1D`) | `OPEN` |

### Closed in Stage 1A..1D-P2 (`2027-01-01..02`)

| Коридор | ID | Закрытие | Статус |
| :--- | :--- | :--- | :--- |
| `[ARCH]` | `ARCH-001..003` | `RulesParametersSchema` без `.default()`; топология и базовые триггеры `0001` в `pglite` (`01`, `03`) | `CLOSED` |
| `[BUG]` | `RT-S1-001..004`, `RT-S1-009`, `020`, `024` | `SET search_path = ''` на `100%` `SECURITY DEFINER`; read-only `VIEW` ACL; белый список `EXECUTE`; кросс-тенантные FK-триггеры; fail-closed `field_session_mode()`; `security_barrier` `v_workforce_snapshot_engineering`; ошибки sync/Node 4/`employer_burden_bps` (`05`) | `CLOSED` |
| `[BUG]` | `RT-S1-005..008`, `RT-S1-010`, `027-SQL` | Изоляция `TIME_ENTRY_SET` + `trg_00_daily_time_entries_freeze` (`005`); freeze `payroll_runs`/`payroll_entries`/`payroll_entry_tasks`/`CLOSED` `project_budgets` (`006`); блокировка `OLD->NEW` FK repointing в Nodes 1/2/4 (`007`); запрет `DELETE` в Node 5 + согласие `35(I)/2007` на снижение всех ставок (`008`); `STAND_DOWN` `CLOCK_IN`/`TASK_START`, живой `ON_SHIFT` GPS и PONR `HARD_BLOCK` `LATE_GALLERY_UPLOAD` (`010`); gross-бонус и `HELD` в `payslip_self` (`027-SQL`, `06`) | `CLOSED` |
| `[BUG]` | `RT-S1-021..022` | `reason >= 3` + авто-аудит `payroll_audit_log` и охрана `quote_versions` (`021`); аудит `trust_level`/`login_enabled`, защита `SYSTEM_ENGINE` и сохранение `'REJECTED'` в `hr.audit_row` (`022`, `06`) | `CLOSED` |
| `[ARCH]` | `RT-S1-023`, `RT-S1-035-SQL` | `session_is_live()` `SUSPENDED`/дробный `iat` (`023a`, `05`) + заморозка 15 таблиц графа вне `OPEN` (`023b`, `06`); лексикографический `node2.canonical_json` = `@dos-cgm/snapshots` (`035-SQL`, `06`) | `CLOSED` |
| `[DATA]` | `RT-S1-011`, `RT-S1-033` | Совместимость `0001` с `NOSUPERUSER CREATEROLE BYPASSRLS` (`011`); стек `asUser`, перевод `04` на `asUser` (`SECURITY DEFINER` `tg_crew_split_sum`), невакуумный сид `35/35` `*_cents` и `22/22` append-only таблиц + всех `VIEW` (`033`, `02/04/05/06`) | `CLOSED` |

## Context Hints

- Для `Stage 1D-P3`: читать `.local/redteam-2027-01-02.md` (`RT-S1-012..015`, `025..029`, `031`, `035`), строго соблюдать `Failing Test First` и `time npm run verify < 15s`.
- Все деньги — `BigInt` `*_cents`; ноль `float`/`numeric`/`parseFloat` и ноль `.default()` на ставках.

## Locked Tests

| Тест | Что фиксирует |
| :--- | :--- |
| `packages/snapshots/test/contracts-and-rules.spec.ts` | `ARCH-001`, `[CTR-01..08]`, `[INV-01]`, `[INV-03]`, `[INV-04]`: `RULES_PARAMETER_MISSING` (`48` ключей), `ZERO_CENTS_VIOLATION`, `canonicalJson` + `SHA-256`, `stripWorkforceCompForEngineering` |
| `packages/engine/test/pockets-and-vectors.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-05]`, `[INV-06]`, `[INV-08]`: `TV-01` Day 0 (`520000 -> 538000 -> 540500`), `ESTIMATION_FEE_SKU`, `Largest Remainder`, `TV-06a/b`, `WARRANTY_DLP`, `STAND_DOWN`, `Node 4` |
| `packages/engine/test/conservation.property.spec.ts` | `[INV-01]`, `[INV-08]`: законы сохранения центов `0 + 7 Pockets`, изоляции `ENGINEERING_SERVICE`/`FIELD_LABOR` и идемпотентности `allocateLargestRemainder` / `splitByBps` (`fast-check`, `250` прогонов) |
| `packages/engine/test/tv01-lifecycle.spec.ts` | `[INV-01]`, `[INV-03..06]`, `[INV-08]`, `[INV-09]`, `[CTR-02/04/06/07/08]`: двухмесячный цикл `TV-01` (`D1..D21`), `Slip-First`, ИТР, `rework_advisor`, `ESCROW_RELEASE=656n`, `eop_bonus` и `SETTLED` водопад (`540500n`) |
| `packages/engine/test/tv02-to-tv07.spec.ts` | `[INV-01]`, `[INV-03..06]`, `[INV-08]`, `[INV-09]`: векторы `TV-02..TV-07`, потолок `5000 bps` + `DEBT_WRITE_OFF`, `Rule F`, `SHADOW_RUN`, все `16` `LedgerTxType`, сторно и шторка `•••• €` |
| `packages/engine/test/payroll-conservation.property.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-05]`, `[INV-08]`: `fast-check` (`250` прогонов) законы базы `35(I)/2007`, неканнибализации `SHADOW_RUN` (`Rule A`), `Rule F` и замкнутости `closing sweep` |
| `packages/engine/test/cy-bs7671.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-06]`: примеры `01 §12.12` (`20A Radial`, `32A Ring Final` upsize `2.5->4.0`, `24V LED DC`), `ExplainCard` (`0 *_cents`) + `ReferenceTableViewer`, `S11` `38+10`, `S13`, `S15` |
| `packages/engine/test/claims-pass1.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-07]`: `6` `Zod`-схем `ResourceClaim`, Crockford Base32 `^CLM-[0-9A-HJKMNP-TV-Z]{26}$`, инвариантность сортировки `Pass 1` (`fast-check`), `OPENING_DK_INHOUSE_OVER_32` |
| `packages/engine/test/seed-catalog.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-06]`, `[INV-08]`: `cyprus-seed-catalog.v1.json` (`SHADOW_RUN`, все `6` этапов и системные SKU), CSV round-trip без `parseFloat`, `auditCatalogMarginAgainstRules` (`0` блокировок) |
| `packages/engine/test/unified-graph-solver.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-06]`, `[INV-07]`: `Pass 2` `solveProjectGraph` (`S0..S17`), `Tray+Riser+Conduit`, `rip-up & reroute` + `Divider`, `ABANDONED_IN_PLACE`, `CSA_UPSIZE`, `RCBO`, `balancePhases` |
| `packages/engine/test/compile-bom-and-snapshots.spec.ts` | `[INV-01]`, `[INV-03]`, `[INV-04]`, `[INV-06]`, `[INV-08]`, `[CTR-01..03]`: сквозная 2-этажная вилла Кипра (`GF+1F`, `sum(P0..P7)===totalCents`, `0 *_cents` в `CTR-01`), выживаемость `Block A` overrides, `CLIENT_SUPPLIED` |
| `packages/db-tests/src/01-schema-introspection.spec.ts` | `[INV-01]`, `[INV-02]`, `[INV-07]`: `122` таблицы `public` с `ENABLE`+`FORCE RLS`, `104` `ENUM`, `gen_uuid_v7()`, `100 %` `*_cents` = `bigint` |
| `packages/db-tests/src/02-rls-killswitch-and-isolation.spec.ts` | `[INV-02]`, `[INV-04]`, `[INV-09]`, `RT-S1-033a`: изоляция тенантов, 0-сек kill-switch, невакуумный `DIRECTOR >= 1` + `0 rows` по всем `35` `*_cents` таблицам для `Apr..SUPERVISOR`, `payslip_self` в `BYOD_PERSONAL_PWA` |
| `packages/db-tests/src/03-freeze-gates-and-catalog-ops.spec.ts` | `[INV-03]`, `[INV-05]`, `[INV-08]`, `ARCH-003`, `Block A`: заморозка версий/периодов/счетов, `NEGATIVE_LINE_CONTRIBUTION`, `SIGNING_LOCKED`, `Block A` RPC, `SplitAllocationError` |
| `packages/db-tests/src/04-operational-gates.spec.ts` | `[INV-06]`, `[INV-09]`, `RT-S1-033b`: `100%` `h.asUser` (`0` `asAdmin`) на `hr.check_stage_admission`, `10000 bps` `task_crew_splits`, `draw_rope_left_in_place`, медиа `1280x720..2560` + `ON_SHIFT` GPS |
| `packages/db-tests/src/05-redteam-security-and-acl.spec.ts` | `[INV-01..04]`, `[INV-06]`, `[INV-09]`, `RT-S1-001..004/009/011/020/023a/024/033a`: `NOSUPERUSER` накат `0001`, `100%` `SECURITY DEFINER` `search_path=''`, read-only `VIEW` ACL, белый список `EXECUTE`, кросс-тенантные FK, fail-closed `field_session_mode()` |
| `packages/db-tests/src/06-redteam-freeze-and-gates.spec.ts` | `[INV-01..06]`, `[INV-08..09]`, `RT-S1-005..008/010/021..023b/027-SQL/033b/035-SQL`: изоляция/freeze `daily_time_entries`, `LOCKED`/`PAID` ФОТ и `CLOSED` бюджеты, блокировка parent-repointing, запрет `DELETE` и согласие `35(I)/2007` в Node 5, `STAND_DOWN`/живой GPS/`LATE_GALLERY_UPLOAD` PONR, HITL аудит, заморозка графа `SIGNED`, `payslip_self`, `node2.canonical_json`, `22/22` append-only + `32` `VIEW` |
