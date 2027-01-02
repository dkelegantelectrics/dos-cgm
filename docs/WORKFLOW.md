# WORKFLOW — DOS:CGM: рабочий процесс, память, CI, красная команда, дорожная карта (Слой L1)

> **Статус:** канонический дом процесса разработки `DOS:CGM`: 4-слойная память, правила «одного дома» и «выпуска спецификаций», среда `Crostini`, тестирование `pglite`, `GitHub Actions`, делегирование `MA-XX <-> agy`, отладка, красная команда, панч-лист, волны запуска, дорожная карта Stage `0..7`.
> **Не здесь:** инварианты, контракты, роли — `00_MASTER_CONTEXT.md`; токены и плотности — `DESIGN.md`; правила узлов — `01`..`05`.
> **Живой указатель сессии:** `docs/SESSION_HANDOFF.md` (содержит `Open Punchlist`).

---

## 1. 4-Layer Memory Graph (`Слой L0..L3`)

Память проекта — граф из четырёх слоёв. Каждый слой отвечает на свой вопрос и имеет свой порядок чтения.

```
 L0  Истина верхнего уровня            00_MASTER_CONTEXT.md + 00_GLOSSARY_CODE_KEYS.md
      ^   [INV-*], [CTR-*], роли, узлы           (читается ВСЕГДА первым, <= 1 экран цитат)
      |
 L1  Спецификации модулей и системы    01..05 + DESIGN.md + WORKFLOW.md
      ^   правила узла, формулы, токены, процесс
      |   (читается по теме задачи)
      |
 L2  Код и миграции                    supabase/migrations/*, packages/*, apps/*
      ^   обратные теги: // @contract [CTR-*]   -- @invariant [INV-*]
      |
 L3  Cold Reasoning Archive            docs/archive/DECISIONS.md (реестр решений)
          почему принято решение, отвергнутые варианты, дата, автор
          (читается только при споре о причине; не источник правил)
```

| Слой | Содержание | Что отвечает | Кто меняет | Правило чтения |
| :--- | :--- | :--- | :--- | :--- |
| `L0` | `00_MASTER_CONTEXT.md`, `00_GLOSSARY_CODE_KEYS.md` | Что неизменно и как узлы связаны | Только человек (`DIRECTOR` проекта) через явный коммит | Каждая сессия начинает с `L0` |
| `L1` | `01`..`05`, `DESIGN.md`, `WORKFLOW.md` | Как устроен узел, экран, процесс | Агент по брифу, ревью человеком | Читается выборочно по теме |
| `L2` | Код, `0001_initial_schema.sql`, тесты | Как это реализовано | Агент, под защитой тестов | Читается через ссылки из `L1` |
| `L3` | `docs/archive/DECISIONS.md` | Почему выбрано именно так | Дописывается (append-only) | Не читается без вопроса «почему» |

### 1.1. Реестр решений `L3` (`Cold Reasoning Archive`)

Реестр — единый файл с записями `ADR-NNN`. Запись добавляется, но не переписывается.

| Поле | Содержание |
| :--- | :--- |
| `ADR-NNN` | Сквозной номер |
| `date` | Дата `YYYY-MM-DD` |
| `question` | Вопрос одной строкой |
| `decision` | Принятое решение (активная формулировка) |
| `alternatives` | Рассмотренные варианты и причины отказа |
| `home` | Ссылка на дом факта в `L0`/`L1` (после выпуска спецификации) |
| `status` | `OPEN`, `GRADUATED` (факт перенесён в `L0`/`L1`), `SUPERSEDED` (заменён записью `ADR-MMM`) |

Реестр не содержит правил, на которые ссылается код: правило живёт в `L0`/`L1`, а `ADR` объясняет причину.

---

## 2. `Single-Home Rule`

Каждый факт имеет **ровно один** дом. Остальные места ссылаются на него по ID (`[INV-nn]`, `[CTR-nn]`, `code_key`, имя файла и раздел).

| Факт | Дом |
| :--- | :--- |
| Инварианты, контракты, роли, топология | `00_MASTER_CONTEXT.md` |
| Определения `code_key` | `00_GLOSSARY_CODE_KEYS.md` |
| 6 этапов монтажа, каталог, граф, `cy_bs7671.ts`, `Node X-Ray` | `01_ENGINEERING_AND_QUOTING.md` |
| Офлайн-протокол, чек-листы, QA, медиа | `02_FIELD_EXECUTION_PWA.md` |
| Формулы карманов, зарплаты, переделки | `03_MOTIVATION_AND_7POCKETS_LEDGER.md` |
| `НДС`, `SparkReceipt`, экспорт бухгалтерии | `04_PROCUREMENT_AND_ACCOUNTING.md` |
| Роли и допуски, `employer_burden_bps`, активы | `05_HR_AND_ASSETS.md` |
| Токены, плотности, типографика, печать | `DESIGN.md` |
| Процесс, память, CI, дорожная карта | `WORKFLOW.md` |
| Состояние сессии и `Open Punchlist` | `SESSION_HANDOFF.md` |

Порядок применения при записи факта:

1. Найти дом по таблице; если факт принадлежит нескольким — разделить на части с собственными домами.
2. Записать полностью в доме; в остальных местах оставить ссылку вида `см. [INV-04]` или `см. 03, раздел «Остаток»`.
3. Если число или формула дублируется в двух файлах — это дефект `[ARCH]` (§12), исправляется удалением копии.
4. Тест, схема `Zod` или миграция, воспроизводящие правило, несут обратный тег (§4) на дом факта.

---

## 3. `Spec Graduation Rule`

Правило имеет две половины. Обе обязательны к применению до закрытия работы.

### 3.1. Половина A — вверх: от решения к спецификации

Всякое решение, ставшее стабильным правилом (принято в обсуждении, найдено при отладке, выявлено красной командой), **выпускается** в дом `L0`/`L1`:

1. Правило формулируется активным предложением в доме (по `Single-Home Rule`).
2. В `L3` запись `ADR` получает `status = GRADUATED` и поле `home`.
3. Пока правило не записано в доме, код, опирающийся на него, не принимается в `main`.

### 3.2. Половина B — вниз: от спецификации к принуждению

Всякое нормативное правило в `L0`/`L1` обязано иметь механизм принуждения в `L2` (триггер, `CHECK`, схема `Zod`, `RLS`-политика, тест, линтер) с обратным тегом:

1. Правило без механизма принуждения помечается в доме строкой `Enforcement: PENDING (Stage N)` и входит в дорожную карту; в `L0` таких правил нет.
2. Правило `[INV-nn]` считается выпущенным вниз, когда существует минимум одно SQL-объявление `-- @invariant [INV-nn]` и один тест с тем же тегом.
3. Правило графа слепков `[CTR-nn]` считается выпущенным вниз, когда есть `// @contract [CTR-nn]` у производителя и потребителя слепка.

```
 ADR (L3) --Half A: GRADUATED--> дом (L0/L1) --Half B: ENFORCED--> код/тест (L2) с back-tag
     ^                                                                       |
     +------------------ красная команда / отладка находят дыру -------------+
```

---

## 4. Обратные теги `L2` и правило разрешения `arch-lint`

### 4.1. Формат тегов

| Где | Формат | Пример |
| :--- | :--- | :--- |
| `TypeScript` (контракты слепков, адаптеры) | `// @contract [CTR-nn]` на строке перед объявлением | `// @contract [CTR-01]` перед `taskProjectionSnapshotSchema` |
| `TypeScript` (расчёт, схемы, тесты) | `// @invariant [INV-nn]` | `// @invariant [INV-01]` перед функцией остатка |
| `SQL` (миграции, политики, триггеры) | `-- @invariant [INV-nn]` | `-- @invariant [INV-03]` перед `trg_quote_versions_immutable` |
| `SQL` (слепки) | `-- @contract [CTR-nn]` | `-- @contract [CTR-04]` перед `work_acceptance_snapshots` |
| Несколько ID | Через запятую в одной скобке или несколько тегов подряд | `// @invariant [INV-01], [INV-08]` |

### 4.2. Правило разрешения

`arch-lint` (Gate `arch-lint`) сканирует `*.ts`, `*.tsx`, `*.sql` и применяет три правила.

| Правило | Содержание | Результат нарушения |
| :--- | :--- | :--- |
| Разрешение вперёд | Каждый тег `[INV-nn]` / `[CTR-nn]` обязан находить определение в `00_MASTER_CONTEXT.md` (таблицы разделов 3 и 5) | Висячий тег: код выхода `1` |
| Разрешение назад | Каждый `[INV-01]`..`[INV-09]` имеет минимум один SQL- или TS-тег и минимум один тестовый файл с тем же тегом, начиная со Stage, указанного в `scripts/arch-lint.config.json` (`enforcedFromStage`) | Непокрытый инвариант: код выхода `1` |
| Разрешение пар | Каждый `[CTR-nn]` имеет теги у производителя и потребителя слепка, начиная со Stage реализации пары | Непарный контракт: код выхода `1` |
| Границы вкладок | Вкладки доменов не импортируют друг друга (`[INV-07]`); общий путь — `ResourceClaim` и `Unified Graph Solver` | Запрещённый импорт: код выхода `1` |
| Границы узлов | Узел импортирует чужое только из пакета слепков (`@dos-cgm/snapshots`) | Запрещённый импорт: код выхода `1` |

---

## 5. Живой указатель `docs/SESSION_HANDOFF.md`

Файл — единственное место состояния «где мы сейчас». Он короткий (`<= 120` строк) и переписывается в конце каждой сессии.

| Раздел | Содержание |
| :--- | :--- |
| `Current Stage` | Номер Stage, цель, критерии выхода (ссылка на §14) |
| `Last Verified` | Дата, хеш коммита, статус Gates |
| `Next Outcome` | Следующий результат одной строкой (формулировка исхода, не шагов) |
| `Open Punchlist` | Открытые пункты `[BUG] | [UI] | [DATA] | [ARCH]` (§12) |
| `Context Hints` | Какие файлы читать первыми для следующего исхода |
| `Locked Tests` | Список тестов, которые менять нельзя без решения человека |

Правила: файл хранит только состояние; факты (правила, формулы) живут в своих домах; при `ctx > 60 %` (§8) агент обновляет файл и завершает сессию.

---

## 6. Среда `Crostini` (`dkaskurs@penguin`)

| Правило | Содержание |
| :--- | :--- |
| Передача данных | Между шагами и агентами — только файлами: скрипты и `cat << 'EOF'` в файл |
| Буфер обмена | Утилиты буфера обмена графической оболочки не используются; вставка многострочного текста в терминал не применяется |
| Длинные команды | Команда длиннее `15` строк оформляется `.sh`-файлом с `set -euo pipefail` |
| Scratch | Логи, черновики, репро-скрипты, планы анализа — только в `.local/` (в `.gitignore`) |
| Docker | Не требуется: база для тестов — `@electric-sql/pglite` в процессе `Node.js` |
| Память | Chromebook с ограниченной `RAM`: один процесс `pglite` на файл тестов, пул через `SAVEPOINT` (§7.2) |
| Порт предпросмотра | `localhost:5173` (dev-сервер `Vite`) |

Шаблон скрипта в `.local/`:

```bash
#!/usr/bin/env bash
set -euo pipefail
cd "$HOME/dos-cgm"
npm run typecheck
npm run test -- --run
bash scripts/verify-zero-legacy.sh
```

Многострочный файл создаётся через heredoc, а не через буфер обмена:

```bash
cat << 'EOF' > .local/repro-001.sh
#!/usr/bin/env bash
set -euo pipefail
npx vitest run packages/engine/test/pockets-and-vectors.spec.ts
EOF
bash .local/repro-001.sh
```

---

## 7. Тестирование `SQL / RLS / Freeze` на `pglite`

### 7.1. Принципы

| Принцип | Содержание |
| :--- | :--- |
| Docker-free | `@electric-sql/pglite` внутри `Vitest`, без контейнеров и внешних сервисов |
| Бюджет | Полный пакет `SQL`-тестов `< 15s` на Chromebook |
| Непривилегированная роль | Каждая проверка политики выполняется после `SET LOCAL ROLE authenticated`; суперпользователь обходит `FORCE ROW LEVEL SECURITY`, поэтому тест под ним недействителен |
| Единая миграция | Тест применяет `supabase/migrations/0001_initial_schema.sql` один раз на файл тестов |
| Изоляция | `SAVEPOINT` / `ROLLBACK TO SAVEPOINT` между тестами внутри одной долгой транзакции |
| Покрытие | Для каждой таблицы: `RLS` (чужой `organization_id` -> `0 rows`), kill-switch (`access_revoked_before` против `iat`), `Freeze` (`UPDATE`/`DELETE` -> `HistoricalFreezeError`), `bigint` для `*_cents` |
| Проверка роли | Каждый тест вызывает `assertNotSuperuser()`; запуск под суперпользователем падает |

### 7.2. Каркас теста (`TypeScript`)

```ts
// packages/db-tests/src/harness.ts
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export interface Claims { sub: string; organization_id: string; role: string; iat: number }

export function useDb() {
  const state: { db: PGlite | null } = { db: null };

  beforeAll(async () => {
    const db = new PGlite();                              // один процесс на файл тестов
    await db.exec(readFileSync('supabase/migrations/0001_initial_schema.sql', 'utf8'));
    await db.exec(readFileSync('packages/db-tests/seed/base.sql', 'utf8')); // сид под суперпользователем
    await db.exec('BEGIN');                                // долгая внешняя транзакция
    state.db = db;
  });

  beforeEach(async () => { await state.db!.exec('SAVEPOINT t'); });
  afterEach(async () => { await state.db!.exec('ROLLBACK TO SAVEPOINT t; RELEASE SAVEPOINT t'); });
  afterAll(async () => { await state.db!.exec('ROLLBACK'); await state.db!.close(); });

  return {
    get db(): PGlite { return state.db!; },

    /** Выполняет блок под ролью authenticated с JWT-контекстом; роль и claims откатываются вместе с SAVEPOINT. */
    async asUser<T>(claims: Claims, fn: (db: PGlite) => Promise<T>): Promise<T> {
      const db = state.db!;
      await db.exec('SET LOCAL ROLE authenticated');
      await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      const sup = await db.query<{ rolsuper: boolean }>(
        'SELECT rolsuper FROM pg_roles WHERE rolname = current_user',
      );
      expect(sup.rows[0].rolsuper).toBe(false);            // assertNotSuperuser
      return fn(db);
    },
  };
}
```

```ts
// packages/db-tests/src/02-rls-killswitch-and-isolation.spec.ts
// @invariant [INV-02]
import { describe, expect, it } from 'vitest';
import { useDb } from './harness';

const h = useDb();

describe('quote_versions: RLS и Freeze', () => {
  it('чужая организация видит 0 строк', async () => {
    const rows = await h.asUser(
      { sub: 'u-other', organization_id: 'org-b', role: 'ESTIMATOR', iat: 1_000 },
      (db) => db.query('SELECT id FROM public.quote_versions'),
    );
    expect(rows.rows).toHaveLength(0);
  });

  it('kill-switch: iat старше access_revoked_before блокирует запрос', async () => {
    await expect(
      h.asUser({ sub: 'u-revoked', organization_id: 'org-a', role: 'ESTIMATOR', iat: 1 }, (db) =>
        db.query('SELECT id FROM public.quote_versions'),
      ),
    ).resolves.toHaveProperty('rows.length', 0);
  });

  it('Historical Freeze: UPDATE утверждённой версии отклоняется', async () => {
    await expect(
      h.asUser({ sub: 'u-director', organization_id: 'org-a', role: 'DIRECTOR', iat: 5_000 }, (db) =>
        db.query("UPDATE public.quote_versions SET label = 'x' WHERE status = 'FROZEN'"),
      ),
    ).rejects.toThrow(/HistoricalFreezeError/);
  });
});
```

### 7.3. Правила SQL-тестов

1. Сид выполняется один раз под суперпользователем **до** внешней транзакции; все проверки — после `SET LOCAL ROLE authenticated`.
2. Тест, меняющий данные, не очищает за собой: откат делает `ROLLBACK TO SAVEPOINT`.
3. Параллелизм `Vitest` ограничен `1` воркером на тяжёлых файлах (`poolOptions.forks.singleFork = true`) для экономии `RAM`.
4. Тест на каждую новую таблицу добавляется в тот же коммит, что и `DDL` (`Failing Test First`, §10).
5. Статическая проверка `SQL`: каждая колонка `*_cents` — `bigint`; тип `numeric` и `float` в миграции даёт ошибку Gate `sql-static`.

---

## 8. `GitHub Actions`: Gates (ворота качества)

Запускаются на каждом `push` и `pull request`. Слияние в `main` возможно только при зелёных Gates.

| Gate | Что принуждает | Инструмент |
| :--- | :--- | :--- |
| `typecheck` | Строгий `tsc --noEmit`; запрет `any` в расчётных пакетах | `TypeScript` |
| `lint-deterministic` | Запрет `parseFloat`, `toFixed`, `Math.round` над деньгами, `number` в `*_cents`, `*_bps`, `norm_minutes_tenths` и `.default()` на ставках (`[INV-01]`) | `node scripts/verify-deterministic.mjs` (`TypeScript AST`) |
| `unit` | Чистое ядро: граф, правило остатка, `0 + 7` карманов, леджер `Node 3`, изолированный контур `SHADOW_RUN`, единый потолок `5000 bps` `AVAILABLE`-cap (активный и увольнение), векторы `TV-01..TV-07` (`03` §10) и законы сохранения центов на `fast-check` (включая Anti-Anchoring `RULES_PARAMETER_MISSING` без `.default()`) | `Vitest` + `fast-check` |
| `sql` | `0001_initial_schema.sql` на `pglite`: `RLS` под `authenticated`, kill-switch, `Freeze`, `< 15s` | `Vitest` + `pglite` |
| `sql-static` | `*_cents` только `bigint`; у каждой таблицы `organization_id`, `gen_uuid_v7()`, `ENABLE` + `FORCE ROW LEVEL SECURITY`; сверка 1:1 `00..05` DDL с `0001_initial_schema.sql` | `node scripts/verify-sql-static.mjs` + `python3 scripts/verify-doc-schema-consistency.py` |
| `arch-lint` | Границы вкладок и узлов; обратные теги (§4) | `scripts/arch-lint.sh` |
| `lint-ui` | Запрет сырых цветов в `.tsx`, запрет webfont, запрет `:hover` в полевом слое (`DESIGN.md`) | `scripts/check-*` |
| `snapshot-contracts` | Каждый слепок `[CTR-nn]` проходит схему `Zod`, содержит `snapshot_schema_version` и сверку `payload_hash`; слепки без денежных полей (`CTR-01`, `CTR-04`, `CTR-05`) не содержат `*_cents` | `Vitest` |
| `zero-legacy` | `scripts/verify-zero-legacy.sh` выводит `Zero-Legacy Grep = 0 matches` | `bash` |
| `build` | Сборка веб-приложения (`Cloudflare Pages`) и `PWA` | `Vite` |
| `docs-links` | Ссылки на `[INV-nn]`, `[CTR-nn]`, пути файлов и пакеты `@dos-cgm/*` разрешаются; `docs/SESSION_HANDOFF.md <= 120` строк и обновлён при смене Stage | `python3 scripts/verify-docs-links.py` |

Порядок: `typecheck` -> `lint-deterministic` -> `unit` -> `sql-static` -> `sql` -> `arch-lint` -> `lint-ui` -> `snapshot-contracts` -> `zero-legacy` -> `docs-links` -> `build`. Gates до `sql` дешёвые и падают первыми.

```
 push --> [typecheck] --> [lint-deterministic] --> [unit] --> [sql-static] --> [sql]
                                                                                 |
 merge <-- [build] <-- [docs-links] <-- [zero-legacy] <-- [snapshot-contracts] <-- [lint-ui] <-- [arch-lint]
```

Перед коммитом локально выполняется `bash scripts/verify-zero-legacy.sh`.

---

## 9. Делегирование `MA-XX <-> agy`

`MA-XX` (`MA-01`..) — ведущий агент-планировщик; `agy` — исполнитель (`Antigravity CLI`). Между ними передаётся **исход** (outcome), а не список шагов.

### 9.1. `Outcome Delegation` и правило скачиваемого брифа (`Downloadable Brief File Rule`)

| Правило | Содержание |
| :--- | :--- |
| Бриф как исход | Бриф описывает желаемое состояние системы, критерии приёмки (тесты, Gates) и границы; не предписывает порядок правок |
| Структура брифа | `Goal`, `Acceptance` (команды проверки и ожидаемый результат), `Scope` (файлы и слои `L0..L2`), `Out of scope`, `Context` (ссылки на дома фактов) |
| **Downloadable Brief File Rule (`Crostini dkaskurs@penguin`)** | Каждый технический бриф от `MA-XX` передаётся как **скачиваемый `.md`-файл**, сохраняемый в папку Linux (`~/dos-cgm/.local/briefs/` или `~/` через `Linux files` ChromeOS), и **всегда сопровождается точной однострочной командой copy-paste для `agy`**, читающей и исполняющей этот файл (инструменты буфера обмена графической оболочки Wayland не используются) |
| Контекст | Рабочий контекст сессии `ctx <= 60 %`; при достижении порога агент пишет `SESSION_HANDOFF.md`, завершает сессию, следующий исход начинается с `/clear` |
| Границы полномочий | Агент не меняет `L0` и `Locked Tests` без явного разрешения человека |
| Возврат результата | Агент возвращает отчёт файлом в `.local/reports/`: что изменено, какие Gates зелёные, новые пункты панч-листа |
| Один исход — один коммит-набор | Исход закрывается, когда все `Acceptance`-проверки зелёные |

Пример брифа:

```
Goal:        Утверждённая версия сметы неизменяема (INV-03) на уровне БД.
Acceptance:  npx vitest run packages/db-tests -t "Freeze"  -> все зелёные, < 15s
             bash scripts/verify-zero-legacy.sh            -> Zero-Legacy Grep = 0 matches
Scope:       supabase/migrations/0001_initial_schema.sql, packages/db-tests
Out of scope: UI, Node 3
Context:     00_MASTER_CONTEXT.md [INV-03]; 01_ENGINEERING_AND_QUOTING.md (quote_versions)
```

### 9.2. Политика моделей (quality-first)

| Работа | Политика |
| :--- | :--- |
| Архитектура, `SQL`/`RLS`, движки расчётов, красная команда, разбор спорных причин | Сильнейшая доступная модель; экономия токенов не критерий |
| Реализация по готовым спецификациям и закреплённым тестам | Сильнейшая доступная модель по умолчанию; выбор более лёгкой допускается решением человека для механических правок |
| Механические задачи (переименование, форматирование, перенос) | Лёгкая модель допускается только при наличии зелёных `Locked Tests`, которые проверят результат |
| Любая модель | Результат принимается по Gates и тестам, а не по уверенности ответа |

---

## 10. Последовательность `SQL + Engine + Locked Tests -> Preview-First UI`

Каждый модуль строится в строгом порядке слоёв; интерфейс появляется последним.

```
 1. SQL      схема + RLS + Freeze + триггеры      (pglite тесты, Docker-free)
 2. Engine   чистое ядро на BigInt                (property-тесты, детерминизм)
 3. Locked   тесты фиксируются (Locked Tests)     (меняются только с одобрения человека)
 4. UI       Preview-First: localhost:5173        (человек смотрит живой экран до приёмки)
```

| Шаг | Условие входа | Условие выхода |
| :--- | :--- | :--- |
| `SQL` | Спецификация узла в `L1` | Тесты `RLS`/`Freeze` зелёные под `authenticated` |
| `Engine` | `SQL` принят | Эталонные векторы `TV-01..TV-07` и `fast-check` законы сохранения центов зелёные (`0 + 7` замкнутость, `Largest Remainder`, `Slip-First` `0`-цент сверка, изоляция `ESCROW_RELEASE` и неканнибализирующий контур `SHADOW_RUN`, единый потолок `5000 bps` строго из `AVAILABLE` для активных и увольняемых); нулевые `float`/`numeric` и нулевые `.default()` ставок |
| `Locked Tests` | `Engine` принят | Список в `SESSION_HANDOFF.md`; изменения только по решению человека |
| `Preview-First UI` | `Locked Tests` зелёные | Экран открыт на `localhost:5173`, осмотрен человеком, затем автоматические проверки `lint-ui` |

Preview-First: агент поднимает dev-сервер на `localhost:5173`, человек открывает экран и подтверждает вид и поведение до коммита UI. Экраны строятся по `DESIGN.md` и потребляют только готовые проекции данных.

---

## 11. `Two-Step Debug Protocol` и `Failing Test First`

### 11.1. Два шага

| Шаг | Что делает агент | Артефакт |
| :--- | :--- | :--- |
| `1. Analyze Root Cause & Plan` | Только анализ: воспроизводит, находит причину, пишет план исправления; код не меняет | Файл `.local/debug-<id>.md` (симптом, воспроизведение, причина, план, затронутые дома `L0/L1`) |
| `2. Fix` | После явного подтверждения человеком выполняет план | Коммит с тестом и исправлением |

### 11.2. `Failing Test First`

1. Каждый bugfix начинается с минимального падающего теста, который воспроизводит дефект.
2. Падение подтверждается запуском до правок production-кода и фиксируется в отчёте.
3. Исправление минимально; тест становится зелёным; остальные Gates остаются зелёными.
4. Тест несёт обратный тег (`@invariant` / `@contract`) нарушенного правила.
5. Если дефект раскрыл пробел в спецификации — применяется `Spec Graduation Rule`, половина A (§3.1).

---

## 12. Панч-лист и коридоры

`Open Punchlist` живёт в `docs/SESSION_HANDOFF.md`. Каждый пункт принадлежит ровно одному коридору.

| Коридор | Назначение | Пример |
| :--- | :--- | :--- |
| `[BUG]` | Код ведёт себя не так, как требует спецификация | Остаток центов распределён не детерминированно |
| `[UI]` | Дефект экрана, токена, доступности, печати | Колонка `qty` не выровнена вправо |
| `[DATA]` | Данные, сид, каталог, миграция, слепок | Строка каталога без `cost_class` |
| `[ARCH]` | Дубль факта, нарушение границы, пробел в спецификации | Формула повторена в `01` и `03` |

### 12.1. Ввод пункта

1. Запись `PL-NNN` в одну строку: `[КОРИДОР] PL-NNN | заголовок | evidence | owner | severity (S1..S3)`.
2. `evidence` — путь к воспроизведению (`.local/...`), тест или `ID` инварианта; пункт без воспроизведения не вносится.
3. Пункт, найденный красной командой, вносится с ссылкой на отчёт `.local/redteam-<date>.md`.
4. Дубликат объединяется с существующим пунктом.
5. `S1` (нарушение `[INV-01]`..`[INV-09]`, утечка денег, обход `RLS`) блокирует слияние до закрытия.

### 12.2. Закрытие пункта

| Коридор | Условие закрытия |
| :--- | :--- |
| `[BUG]` | Падающий тест добавлен, исправление слито, Gates зелёные, указан хеш коммита |
| `[UI]` | Экран осмотрен на `localhost:5173`, `lint-ui` зелёный, для `Field` проверен контраст и цели касания |
| `[DATA]` | Исправлены сид или миграция, тест данных зелёный, снимки (`*_snapshots`) не изменены задним числом (`[INV-03]`) |
| `[ARCH]` | Факт переписан в единственном доме, копии заменены ссылками, `arch-lint` и `docs-links` зелёные; при необходимости запись `ADR` с `status = GRADUATED` |

Закрытый пункт переносится в `Closed` секции `SESSION_HANDOFF.md` с датой и хешем коммита; в конце Stage закрытые пункты архивируются в `docs/archive/DECISIONS.md` (если несут решение) и удаляются из указателя.

---

## 13. `Read-Only Red-Team` (красная команда)

Обязательный контрольный проход перед закрытием каждого Stage `1..7` и перед каждой волной запуска (§15).

| Параметр | Значение |
| :--- | :--- |
| Режим | `agy --mode plan` (только чтение, без правок) |
| Подготовка | `/clear`; сессия читает `L0`, затем целевые `L1` и `L2`; предыдущие рассуждения не переносятся |
| Область | `[INV-01]`..`[INV-09]`; тихие пути ошибок (`catch` без обработки, проглоченные `Promise`, `COALESCE` скрывающий `NULL`, молчаливый fallback); границы `RBAC` и `RLS` по матрице ролей `00_MASTER_CONTEXT.md` |
| Результат | Файл `.local/redteam-<date>.md`: найденные дефекты с воспроизведением и ID нарушенного правила |
| Следующий шаг | Человек разбирает отчёт; подтверждённые дефекты вносятся в панч-лист (§12) по коридорам |
| Запрет | Красная команда не правит файлы и не запускает мутирующих команд |

Чек-лист прохода:

1. `[INV-01]`: поиск `parseFloat`, `Number(` над деньгами, `numeric`, `float`, деления без правила остатка.
2. `[INV-02]`: таблицы без `organization_id`, `FORCE ROW LEVEL SECURITY`; политики, не проверяющие `access_revoked_before`.
3. `[INV-03]`: пути `UPDATE`/`DELETE` в обход `trg_*_immutable`.
4. `[INV-04]`: представления и RPC, возвращающие `*_cents` ролям без права.
5. `[INV-05]`: выплаты более одной в месяц, уменьшение базовой оплаты, штрафы из базы.
6. `[INV-06]`: ИИ-результаты, применяемые без `PENDING_APPROVAL`; GPS вне `ON_SHIFT`.
7. `[INV-07]`: импорты между вкладками, обход `ResourceClaim`.
8. `[INV-08]`: строки без `cost_class` или направляющие стоимость в неверный карман.
9. `[INV-09]`: сырые цвета в `.tsx`, утечка `*_cents` / `€` на рабочие вкладки или обход 1-тап шторки `•••• €` в `Мои начисления` (`My Pay`), обход конвейера нативной камеры `2048–2560 px` (`0.5x`) / порога `MIN_PHOTO_RESOLUTION_FLOOR` (`1280x720`) / проверки `CAPTURE_FRESH_VERIFIED` против `LATE_GALLERY_UPLOAD` или очистки блоба из `IndexedDB` после `r2_uploaded_at`.
10. Тихие пути: `catch {}`, `.catch(() => undefined)`, `ON CONFLICT DO NOTHING` без учёта, пустые `else`.

---

## 14. Дорожная карта Stage `0..7`

| Stage | Название | Содержание | Критерии выхода |
| :--- | :--- | :--- | :--- |
| `0` | Clean Docs & Repo Bootstrap (`0.1..0.4`) | Комплект `L0`, `01`..`05`, `DESIGN.md`, `WORKFLOW.md`, `AGENTS.md`, `SESSION_HANDOFF.md`, `docs/archive/DECISIONS.md`, `Block A` overrides + стыки `Stage 7`, унификация `auth_guard`, скрипты `verify-zero-legacy.sh` и `verify-doc-schema-consistency.py` | `Zero-Legacy Grep = 0 matches`; `122` таблицы и `104` `ENUM` согласованы; все ссылки `[INV-nn]`, `[CTR-nn]`, `code_key` разрешаются; каждый факт в одном доме |
| `1` | Schema `0001` + Pure Graph / 7-Pocket Engine (`1A / 1B / 1C`) | **`1A`**: `0001_initial_schema.sql` (`122` таблицы, `104` `ENUM`, `RLS`, `Freeze`, kill-switch, `Block A` RPC) + `pglite`-пакет `< 15s` + CI Gates. **`1B`**: `@dos-cgm/engine` — `0 + 7` карманов, `Rules Engine` без `.default()`, ежемесячный зарплатный леджер Кипра (`TV-01..TV-07`, `fast-check`). **`1C`**: `Unified Graph Solver`, `cy_bs7671.ts`, `compileBom` (с наложением `Project Override`) и детерминированный JSON/CSV-загрузчик + `Zod`-валидатор `Cyprus Seed Catalog` (`ESTIMATION_FEE_SKU`, `EXT_RING_10MM`, `DIN_RAIL_BRACKET_SHELLY_PLUS`) | Gates `sql`, `sql-static`, `unit`, `arch-lint` зелёные; `SQL`-пакет `< 15s`; векторы `TV-01..TV-07` и `fast-check` законы сохранения карманов и остатка центов; обратные теги для `[INV-01]`..`[INV-09]`; красная команда без `S1` |
| `2` | Node 1 Web (`Office Dense`) | Каталог (`norm_maturity_status`, `+ Save to Catalog`, `+ New SKU`), 6 вкладок доменов, редактор плана, смета (`Project Override`), КП, `Explain Calculation`, `Shift+P`, `Saved Presets`, `cy_bs7671.ts` viewer; печать `A4` | Gate `lint-ui` зелёный; экраны осмотрены на `localhost:5173`; клиентское КП без утечек (тест `zero leak`); расчёт двухэтажного дома `60–105 min` воспроизводим; `[CTR-01]`..`[CTR-03]` производитель реализован; Wave 1 готова (§15) |
| `3` | Node 2 BYOD Field Web PWA | Кроссплатформенное `BYOD Mobile Web PWA` (`Android Chrome` и `iOS Safari`, режимы `field_session_mode`), `Field Rugged`, офлайн-очередь, `dod_checklist`, предзаливочный водораздел `First Fix` со шнуром `draw_rope_left_in_place`, нативная камера `2048–2560 px` (`0.5x`) с 4 защитами, `TUS` -> `R2` (с очисткой блоба из `IndexedDB`) -> `NAS`, двусторонняя передача участков `task_handover_pacts`, фильтр помех `project_friction_events -> claim_candidates` (`VO / EOT`) | Офлайн-сценарии синхронизации зелёные; ноль `€` на рабочих вкладках + 1-тап шторка `•••• €` в `My Pay` (`BYOD_PERSONAL_PWA`); контраст `>= 7:1`, цели `>= 48–52px`; `[CTR-04]`, `[CTR-05]` реализованы; Wave 2 готова |
| `4` | Node 3 payroll `SHADOW -> LIVE` | Движок зарплат Кипра, `7-Pocket Ledger`, неканнибализирующий контур `SHADOW_RUN` (`shadow_run_observations`), предохранитель `STAND_DOWN` (`P0 <-> P1`), `ledger_transactions`, переходящий остаток `bonus_debt` (`origin_project_id`, единый потолок `5000 bps`), `WARRANTY_DLP` -> `7. Margin`, `verification_cutoff_at`, ИТР, аналитика | Векторы `TV-01..TV-07` и `fast-check` законы сохранения (`Accrual-Period Isolation`, `SHADOW_RUN` isolation, `Slip-First`, единый `5000 bps` `AVAILABLE`-cap, `eop_settlement_status`); одна выплата в месяц; `[INV-05]` в SQL и тестах; режим `SHADOW` развёрнут и сверяется; красная команда без `S1` по `[INV-04]`/`[INV-05]`/`[INV-06]` |
| `5` | Node 4 exports | `SparkReceipt`, аллокации (включая `WARRANTY_DLP`), `Price Drift`, контроль черновой корзины объекта `roughin_basket_ratio_bps` (`ROUGHIN_BASKET_DRIFT_ALERT`), счета клиентам `40/40/20`, `НДС`, чистый статутный экспорт `QuickBooks` / `CyBooks` | Экспортные пакеты детерминированы и воспроизводимы; `[CTR-03]`, `[CTR-06]` реализованы; сверка с бухгалтером `ACCOUNTANT` на тестовом периоде |
| `6` | Node 5 + hardening / cutover | `employees` (`trust_level`, `HIGH_TRUST_BENCHMARK`, `SHADOW_RUN_TRUST_REQUIRED`), допуски, лицензии, табель `ON_SHIFT` (с защитой `STAND_DOWN_ACTIVE`), эскалация (без часов `SHADOW_RUN`), активы и приборы; усиление: нагрузочные проверки, резервные копии, красная команда по всей системе, волны запуска | `[CTR-07]` реализован; все `[INV-01]`..`[INV-09]` покрыты тегами и тестами; полный проход красной команды без `S1`/`S2`; Wave 3 и Wave 4 выполнены по условиям §15 |
| `7` | Corporate Academy & Field Handbook (`0002_academy_and_handbook.sql`) | Расширение `Node 5` (`05_HR_AND_ASSETS.md` §16): потолок `80–120` активных полевых кейсов Кипра с автоархивом, 1-клик `★ В Академию` через очередь `PII scrub`, двуязычный `Field Handbook` (`0 €`), изолированный офисный экзамен (`RLS DENY` на `rubric_json` + `SECURITY DEFINER` ticket RPC + карта пробелов `LLMGateway` строго `PENDING_DIRECTOR_REVIEW`), сертификаты `+365d` и `skill_audit_log`; выплаты `STANDARD_CONTRIBUTION` и учебные поощрения `Apr`/`EM` строго из `P6_COMPANY_EXPENSES` | Миграция `0002_academy_and_handbook.sql` проходит `pglite`-тесты (`RLS DENY` на `rubric_json`, `0 €` в `Field Handbook`, `[INV-06]` `PENDING_DIRECTOR_REVIEW`, финансирование строго из `6. Company Expenses`); красная команда без `S1` |

Правило переходов: Stage закрывается, когда выполнены критерии выхода, красная команда проведена, `Open Punchlist` не содержит `S1`, `SESSION_HANDOFF.md` обновлён и принято решение человека.

Таблица зависимостей Stage:

```
 Stage 0 --> Stage 1 (1A->1B->1C) --> Stage 2 --> Stage 3 --> Stage 4 --> Stage 5 --> Stage 6 --> Stage 7
 (docs)      (SQL + Engine + BOM)     (Node 1)    (Node 2)    (Node 3)    (Node 4)    (Node 5)    (0002 Academy)
                                       |            |            |
                                       +-- Wave 1 --+            +-- SHADOW 1 month --> Wave 3 LIVE
                                                    +-- Wave 2
```

---

## 15. Волны запуска (`Cutover Waves`)

| Волна | Область | Режим | Условия |
| :--- | :--- | :--- | :--- |
| `Wave 1` | Estimates (Node 1) | Быстрый запуск (fast cutover) | Новые сметы создаются в системе; `Stage 2` принят; клиентское КП проходит проверку без утечек |
| `Wave 2` | Field (Node 2) | Чистый запуск на новых проектах (clean cutover) | Полевое приложение включается только на проектах, созданных после запуска волны; `Stage 3` принят |
| `Wave 3` | Payroll (Node 3) | Обязательный `SHADOW` не менее `1` месяца, затем `LIVE` | Жёсткая красная линия: переход `SHADOW` -> `LIVE` возможен только после полного календарного месяца параллельного расчёта, сверки с фактическими выплатами и подтверждения `DIRECTOR`; до `LIVE` система не выплачивает и не списывает |
| `Wave 4` | HR / Admission (Node 5) | Мягкий запуск: `SOFT_WARNING`, затем `HARD_GATE` | Сначала допуски к этапам только предупреждают (`SOFT_WARNING`); после периода наблюдения и очистки данных допуск блокирует назначение (`HARD_GATE`) |

Правила волн:

1. Волна стартует только после красной команды соответствующего Stage и записи в `SESSION_HANDOFF.md`.
2. Режим `SHADOW` для `Wave 3` вычисляет зарплаты теми же функциями, пишет в теневые записи леджера и сравнивает с фактическими выплатами; расхождения вносятся в панч-лист `[DATA]` или `[BUG]`.
3. Откат любой волны — возврат флага режима, данные не удаляются (`[INV-03]`).
4. Закрытый расчётный период в `SHADOW` не блокируется для коррекции; в `LIVE` период после `LOCKED`/`PAID` неизменяем.

---

## 16. `YAGNI`: срезы и отложенное

### 16.1. Принцип

Реализуется только то, что требует действующая спецификация и текущий Stage. Всё остальное фиксируется как отложенное с **триггером масштабирования** — измеримым событием, после которого пункт пересматривается.

### 16.2. Срезы (не реализуются)

| Срез | Причина |
| :--- | :--- |
| Альтернативные варианты внутри одной сметы | Альтернативы — отдельные проекты через `Clone Project` (`00_MASTER_CONTEXT.md`) |
| Смета без PDF-плана | Смета строится на откалиброванном плане этажа |
| ИИ в ценообразовании, трассировке, бонусах | Запрещено `[INV-06]` |
| Складской учёт остатков в фургонах | Закупки распределяются по проектам и накладным (`Node 4`) |
| Загрузка старых/произвольных фото из галереи | Разрешены только мгновенная съёмка нативной камерой (`2048–2560 px`, `0.5x`) и подвальный свежий кадр смены в окне `fresh_gallery_window_minutes` (`CAPTURE_FRESH_VERIFIED`); старые кадры `LATE_GALLERY_UPLOAD` блокируются на точках невозврата (`[INV-09]`) |
| Поэтапные поштучные BOM-блокировки на стройке | Применяется контроль нормализованной черновой корзины по проекту целиком (`roughin_basket_ratio_bps`, `Node 4` §5.6) |
| 12-месячный проектный карман гарантийных удержаний | Гарантийные выезды `WARRANTY_DLP` списываются напрямую на текущий корпоративный `7. Margin` с аналитической меткой `POST_PROJECT_WARRANTY_COST` |
| Тёмная тема в `Field Rugged` | Дневной контраст (`DESIGN.md`) |

### 16.3. Отложенное (`Parked`) и триггеры

| Пункт | Триггер пересмотра |
| :--- | :--- |
| Второй тенант-организация и выбор организации в интерфейсе | Подписан договор со второй организацией |
| Отдельные нативные оболочки магазинов приложений (`App Store` / `Google Play`) | Кроссплатформенное `BYOD Mobile Web PWA` (`Android Chrome` и `iOS Safari`) перестаёт покрывать требования нового полевого сценария |
| Одновременное совместное редактирование сметы | `> 2` сметчика регулярно правят один проект одновременно |
| Партиционирование `ledger_transactions` | Таблица превышает `10,000,000` строк или `SQL`-пакет теряет бюджет `15s` из-за объёма |
| Автоматический импорт каталога поставщиков | Ручное обновление цен занимает `> 4` часов в месяц |
| Расширение `trade_pack` на другое ремесло | Решение `DIRECTOR` и подписанный объект в новом ремесле |
| Выделенная аналитическая витрина | Запросы `Node 3` аналитики превышают `2s` на рабочих данных |

Отложенный пункт получает запись `ADR` (`status = OPEN`) с триггером; при наступлении триггера пункт вносится в панч-лист `[ARCH]`.

---

## 17. Чек-лист завершения исхода

1. Все `Acceptance`-проверки брифа зелёные.
2. Gates §8 зелёные локально (`typecheck`, `unit`, `sql`) и в `GitHub Actions`.
3. Факт записан в единственном доме; обратные теги добавлены (§3, §4).
4. `scripts/verify-zero-legacy.sh` вывел `Zero-Legacy Grep = 0 matches`.
5. `SESSION_HANDOFF.md` обновлён: `Last Verified`, `Next Outcome`, `Open Punchlist`.
6. Для перехода Stage: красная команда проведена (§13), решение человека записано.
