# 04_PROCUREMENT_AND_ACCOUNTING — Node 4: закупки, НДС, счета клиентам и экспорт бухгалтерии (Слой L1)

> **Статус:** каноническая спецификация `Node 4` (`4. Procurement & Accounting`) платформы `DOS:CGM` `v1.0`.
> **Единый дом для:** `SparkReceipt`, `Split Allocation`, `Price Drift`, кипрские режимы НДС, биллинг `40/40/20`, счета клиентам, экспорт `QuickBooks` / `CyBooks`, журнал зарплат для бухгалтера, DDL и RLS `Node 4`.
> **Опирается на** `00_MASTER_CONTEXT.md`: инварианты `[INV-01]`..`[INV-09]`, контракты `[CTR-03]`, `[CTR-04]`, `[CTR-05]`, `[CTR-06]`, `[CTR-08]`, матрица ролей (раздел 6 мастера). Термины `code_key` — в `00_GLOSSARY_CODE_KEYS.md`; формулы карманов и правило остатка `Node 3` — в `03_MOTIVATION_AND_7POCKETS_LEDGER.md`; этапы монтажа — в `01_ENGINEERING_AND_QUOTING.md`.

---

## 1. Границы узла и принципы

| # | Принцип | Формулировка |
| :--- | :--- | :--- |
| 1 | Non-inventory procurement | Складской учёт и учёт остатков в фургонах не ведутся. Каждая закупка **полностью распределяется** (`allocation`) между проектами и расходами компании в момент утверждения накладной. Остаток закупленного, не использованный на объекте, остаётся расходом распределённого проекта. Возврат поставщику оформляется только его `CREDIT_NOTE`. |
| 2 | Human-in-the-Loop `[INV-06]` | `OCR` и любой ИИ-разбор накладной дают **предложение** (`ai_extraction`, статус `PENDING_APPROVAL`). Цены, количества, суммы, ставки НДС и аллокации записываются в типизированные колонки только действием человека (`ACCOUNTANT` или `DIRECTOR`) с `approved_by`, `approved_at`. Zero-AI в ценах, аллокациях, НДС, биллинге и хэшах экспорта. |
| 3 | Детерминизм `[INV-01]` | Деньги — `bigint` `*_cents`; ставки — `*_bps`; количества — `quantity_milli` (`1000` = одна единица). Типы `float`, `numeric`, `parseFloat` не используются. Округление — `roundDivHalfAway` (раздел 7.4); остаток деления — правило последней доли (раздел 4.3). |
| 4 | Historical Freeze `[INV-03]` | Утверждённая накладная (`APPROVED`+), выставленный счёт (`ISSUED`+), экспортированный пакет (`EXPORTED`+), слепок и журнал аудита неизменяемы (`trg_*_immutable`). Исправление — только сторнирующим документом (`CREDIT_NOTE`). |
| 5 | Финансовая изоляция `[INV-04]` | Все таблицы `Node 4` содержат денежные поля: доступ имеют только `DIRECTOR` и `ACCOUNTANT` (раздел 12). `ESTIMATOR`, `SUPERVISOR`, `EE`, `AE`, `E`, `EM`, `Apr` получают `0 rows`. |
| 6 | Одна истина по ставкам | Ставки НДС, порог `price_drift_threshold_bps`, словари счетов и кодов экспорта читаются из `Rules Engine` по `rules_version_id` (`[CTR-08]`). В DDL нет зашитых ставок. |
| 7 | Связи между узлами | Только `organizations(id)`, `employees(id)`, `projects(id)` и неизменяемые слепки. Прямых внешних ключей на таблицы `Node 1`/`Node 2`/`Node 3` нет; идентификаторы чужих сущностей хранятся как `uuid` без `FOREIGN KEY`. |

### 1.1. Каналы данных узла

```
  Node 1 --[CTR-03 billing_snapshot]--------------+
  Node 2 --[CTR-04 work_acceptance_snapshot]------+--> node4_snapshots (INBOUND, immutable)
  Node 2 --[CTR-05 field_change_snapshot]---------+            |
  Node 3 --[CTR-06 payroll_journal part]----------+            v
                                                   +--------------------------+
  SparkReceipt (OCR / CSV / manual)                |  Node 4 core             |
        |                                          |  customers, suppliers    |
        v                                          |  purchase_*  allocations |
  purchase_invoices -> allocations -> price drift  |  price_drift_alerts      |
        |                                          |  billing_milestones      |
        |  [CTR-06 purchases + price_drift part]   |  sales_invoices (+lines) |
        +----------------------------------------->|  accounting_export_*     |
                                                   +-----------+--------------+
                                                               |
                          QBO_INVOICE_CSV / CYBOOKS_INVOICE_CSV / DOS_JOURNAL_CSV
                                                               v
                                                      ACCOUNTANT (QuickBooks / CyBooks)
```

| Слепок | Роль в `Node 4` | Хранение |
| :--- | :--- | :--- |
| `[CTR-03]` `billing_snapshot` | Источник условий `40/40/20`, строк счетов, `tax_rule_code`, `estimation_fee_line` | `node4_snapshots` (`INBOUND`) |
| `[CTR-04]` `work_acceptance_snapshot` | Источник принятия этапов для триггеров вех `MS2_MID`, `MS3_HANDOVER` (проекция по этапам, раздел 8.3) | `node4_snapshots` (`INBOUND`, поля `source_snapshot_id`, `source_payload_hash`) |
| `[CTR-05]` `field_change_snapshot` | Утверждённые `extra_work` (`vo_id`, `approved_at`, `source_ref`) и `client_recovery` (`defect_id`, `photo_ref`) | `node4_snapshots` (`INBOUND`) |
| `[CTR-06]` `financial_journal_snapshot` | Исходящая часть: `purchases[]`, `price_drift[]`; входящая часть: `payroll_journal[]` | `node4_snapshots` (`OUTBOUND` / `INBOUND`) |

Каждая строка `node4_snapshots` содержит `snapshot_schema_version`, `rules_version_id`, `payload_hash` (`SHA-256` канонического JSON) и неизменяема; исправление — новый слепок со ссылкой `supersedes_snapshot_id`.

---

## 2. Модель закупок (non-inventory)

### 2.1. Что хранит узел

| Сущность | Таблица | Назначение |
| :--- | :--- | :--- |
| Поставщик | `suppliers` | Юрлицо-поставщик: `vat_id`, `vat_registered`, `is_subcontractor` (признак `ART_11B_REVERSE_CHARGE` на стороне закупки), условия оплаты |
| Накладная / счёт поставщика | `purchase_invoices` | Заголовок: поставщик, номер, дата, период, суммы, источник приёма, статус |
| Строка накладной | `purchase_invoice_lines` | `sku_code`, `quantity_milli`, `net_cents`, `vat_code`, `vat_bps`, `vat_cents`, `cost_basis_cents` |
| Аллокация | `purchase_allocations` | Разнесение строки по `0. Materials` (`PROJECT_MATERIAL`) и `6. Company Expenses` (`COMPANY_EXPENSE`) |
| База цен | `supplier_price_baselines` | Эталонная цена за единицу по паре `supplier_id` + `sku_code` (для `Price Drift`) |
| Тревога дрейфа | `price_drift_alerts` | Отклонение `price_drift_bps` выше порога `Rules Engine` |

### 2.2. Правила модели

1. **Нет остатков.** В схеме нет таблиц складских остатков, списаний, перемещений и инвентаризаций. Аллокация — единственный способ «потребить» закупку.
2. **Полнота.** Накладная не может достичь статуса `ALLOCATED`, пока `Σ allocation.amount_cents` каждой строки не равна `cost_basis_cents` строки (раздел 4).
3. **Две цели аллокации.** `PROJECT_MATERIAL` → карман `0. Materials` проекта (`project_id` обязателен); `COMPANY_EXPENSE` → карман `6. Company Expenses` (`expense_category` обязательна, `project_id` запрещён). Другие карманы закупки не наполняют (`[INV-08]`).
4. **Закупочная база строки.** `cost_basis_cents = net_cents` плюс невозвратный НДС (`vat_recoverable = FALSE`): возвратный входной НДС в стоимость проекта не входит.
5. **Закупка клиентского материала невозможна.** Позиции `CLIENT_SUPPLIED` не имеют закупочной стоимости для проекта (раздел 6).
6. **Периоды.** `period_key` (`YYYY-MM`) накладной задаётся человеком при утверждении (по умолчанию — месяц `invoice_date`). Закрытие периода переводит `ALLOCATED` накладные в `POSTED` и формирует исходящий слепок `[CTR-06]`.

---

## 3. Конвейер `SparkReceipt` (OCR / CSV / ручной ввод)

`SparkReceipt` — шлюз приёма документов поставщиков `Node 4`. Он принимает файл (фото, PDF, CSV) и превращает его в черновик `purchase_invoices` + `purchase_invoice_lines` в статусе `PENDING_APPROVAL`.

### 3.1. Блок-схема

```
 [photo / PDF]        [CSV file]            [manual form]
      |                   |                      |
      v                   v                      |
  Cloudflare R2     CSV parser (strict)          |
  org/{org_id}/     deterministic, no AI         |
  procurement/...         |                      |
      |                   |                      |
      v                   |                      |
  OCR extractor           |                      |
  (suggestions only)      |                      |
      |                   |                      |
      +---------+---------+----------+-----------+
                v
   Draft builder: header + lines
   ai_extraction jsonb (OCR), ocr_confidence_bps, is_ai_suggested
   dedupe: (supplier, supplier_invoice_no, kind), source_file_sha256
                |
                v
   status = PENDING_APPROVAL  <-- the only exit of the machine side
                |
   ACCOUNTANT / DIRECTOR: review screen
     - confirm or edit every price, quantity, VAT code
     - choose supplier, period_key
     - enter reason (approval_note) -> APPROVED
                |
                v
   Split Allocation (human): PROJECT_MATERIAL | COMPANY_EXPENSE
   validateSplitAllocation() == []   -> ALLOCATED
                |
                v
   Price Drift check (deterministic) -> price_drift_alerts
                |
   Period close -> [CTR-06] financial_journal_snapshot -> POSTED
```

### 3.2. Источники приёма (`ingestion_source`)

| `ingestion_source` | Разбор | Роль ИИ | Что обязан сделать человек |
| :--- | :--- | :--- | :--- |
| `SPARKRECEIPT_OCR` | `OCR`-движок возвращает JSON-черновик: поставщик, номер, дата, строки, суммы, НДС | Только предложение; сохраняется в `ai_extraction`, поле `extraction_engine` хранит идентификатор движка и версию; каждая строка имеет `ocr_confidence_bps` и `is_ai_suggested = TRUE` | Подтвердить или исправить **каждую** строку; пока `is_ai_suggested` строки не подтверждены, переход в `APPROVED` заблокирован |
| `SPARKRECEIPT_CSV` | Строгий детерминированный парсер колонок (раздел 3.3) | Не участвует | Просмотреть черновик и подтвердить |
| `MANUAL_ENTRY` | Форма ввода | Не участвует | Ввести и подтвердить |

Любое значение, пришедшее из `ai_extraction`, попадает в типизированные поля (`net_cents`, `quantity_milli`, `vat_code`, `sku_code`) **только** через явное действие «Принять значение» пользователя; сервер пишет `approved_by` и обнуляет `is_ai_suggested`. Автоматических принятий и таймеров авто-утверждения нет.

### 3.3. Контракт `SparkReceipt CSV` (версия `1`)

Кодировка `UTF-8`, разделитель `,`, десятичная точка, строка заголовка обязательна.

| Колонка | Тип | Обяз. | Правило |
| :--- | :--- | :---: | :--- |
| `supplier_vat_id` | text | да | Сопоставляется с `suppliers.vat_id`; неизвестный поставщик → строка в очередь «создать поставщика» |
| `supplier_invoice_no` | text | да | Часть ключа дедупликации |
| `document_type` | `INVOICE` \| `CREDIT_NOTE` | да | Определяет `invoice_kind` |
| `invoice_date` | `YYYY-MM-DD` | да | Дата документа |
| `line_no` | int | да | `1..n` без пропусков |
| `sku_code` | text | нет | Код каталога; пусто для общих расходов |
| `description` | text | да | Описание строки |
| `quantity` | decimal(`<=3` знаков) | да | Переводится в `quantity_milli` строковым разбором |
| `net_amount` | decimal(`<=2` знаков) | да | Переводится в `net_cents` (знак `-` для `CREDIT_NOTE`) |
| `vat_code` | `STANDARD_CY_19` \| `REDUCED_CY_5` \| `ART_11B_REVERSE_CHARGE` \| пусто | нет | Пусто допустимо только у поставщика с `vat_registered = FALSE` |
| `vat_amount` | decimal(`<=2` знаков) | да | Напечатанный в документе НДС |
| `project_hint` | text | нет | Подсказка кода проекта; превращается в **предложение** аллокации (`PENDING_APPROVAL`), не в аллокацию |

Разбор десятичных значений выполняется строковым парсером `parseDecimalToCents` (раздел 4.5), без `parseFloat`. Ошибка формата отклоняет файл целиком (`status = REJECTED`, причина в аудите).

### 3.4. FSM `purchase_invoices.status`

| From | Event | Guard | To | Actor | Side effect |
| :--- | :--- | :--- | :--- | :--- | :--- |
| — | `file_received` | дедупликация по `source_file_sha256` и ключу `(supplier, supplier_invoice_no, kind)` пройдена | `INGESTED` | система / `ACCOUNTANT` | Файл в `R2`, строка создана |
| `INGESTED` | `draft_built` | разбор завершён (OCR, CSV или форма) | `PENDING_APPROVAL` | система | Черновые строки; ИИ-значения помечены `is_ai_suggested` |
| `INGESTED` | `reject` | нечитаемый файл / дубликат; `reason` обязателен | `REJECTED` | `ACCOUNTANT`, `DIRECTOR` | Запись аудита |
| `PENDING_APPROVAL` | `reject` | `reason` обязателен | `REJECTED` | `ACCOUNTANT`, `DIRECTOR` | Запись аудита |
| `PENDING_APPROVAL` | `approve` | `Σ lines.net/vat == header`; нет строк с `is_ai_suggested = TRUE`; `vat_bps` равен значению `Rules Engine`; `approval_note` не пуст | `APPROVED` | `ACCOUNTANT`, `DIRECTOR` | `approved_by`, `approved_at`; строки заморожены; вычисляется `cost_basis_cents` |
| `APPROVED` | `allocate` | `validateSplitAllocation == []` для каждой строки | `ALLOCATED` | `ACCOUNTANT`, `DIRECTOR` | Запускается проверка `Price Drift` |
| `ALLOCATED` | `reopen` | период ещё не `POSTED`; `reason` обязателен | `APPROVED` | `ACCOUNTANT`, `DIRECTOR` | Аллокации снова редактируемы |
| `APPROVED`, `ALLOCATED` | `void` | период не `POSTED`; `reason` обязателен | `VOIDED` | `ACCOUNTANT`, `DIRECTOR` | Аллокации аннулируются; тревоги дрейфа закрываются как `DISMISSED` |
| `ALLOCATED` | `post` | закрытие периода `period_key` | `POSTED` | `ACCOUNTANT`, `DIRECTOR` | Попадает в исходящий `[CTR-06]`; запись полностью неизменяема |

`POSTED`, `REJECTED`, `VOIDED` — терминальные. Исправление `POSTED` накладной — новый документ `invoice_kind = CREDIT_NOTE` (с `corrects_invoice_id`), который проходит тот же конвейер с отрицательными суммами.

---

## 4. `Split Allocation`

### 4.1. Правила

| # | Правило |
| :--- | :--- |
| 1 | Каждая строка накладной разносится на **одну или более** долей (`split_no = 1..n`, без пропусков). |
| 2 | Доля имеет `alloc_kind`: `PROJECT_MATERIAL` (`project_id` обязателен, карман `0. Materials`), `COMPANY_EXPENSE` (`expense_category` обязательна, `project_id` запрещён, карман `6. Company Expenses`) или `WARRANTY_DLP` (`origin_project_id` обязателен только для read-only аналитики `P5` `POST_PROJECT_WARRANTY_COST`, прямое списание на корпоративный код гарантии кармана `7. Margin` без мутации закрытых проектов `[INV-03]`). |
| 3 | Допустимые `expense_category`: `FUEL_VEHICLES`, `TOOLS_CONSUMABLES`, `OFFICE_SOFTWARE`, `RENT_UTILITIES`, `ACCOUNTING_SERVICES`, `PRESALES_OVERHEAD`, `OTHER_OVERHEAD`. |
| 4 | **Закрытие в центах:** $\sum_{k} \text{amount\_cents}_k = \text{cost\_basis\_cents}$ строки — точное равенство, со знаком. |
| 5 | **Знак:** все доли строки имеют знак строки. Для `INVOICE` — положительные, для `CREDIT_NOTE` — отрицательные; нулевая доля запрещена. |
| 6 | **Уникальная цель:** две доли одной строки не могут иметь одинаковую цель (`alloc_kind`, `project_id`, `expense_category`) — они сливаются в одну. |
| 7 | **`CLIENT_SUPPLIED`:** доля `PROJECT_MATERIAL` на пару (`project_id`, `sku_code`), помеченную `CLIENT_SUPPLIED`, запрещена (раздел 6). |
| 8 | **Кредит-нота:** если строка имеет `corrects_line_id`, то для каждого проекта $\left|\sum \text{credit}\right| \le \sum \text{original} - \sum \text{previously credited}$ (кредит не превышает исходную аллокацию на этот проект). |
| 9 | Доли задаются суммой в центах либо долями `share_bps` (сумма `10000`). Перевод `share_bps` → центы выполняется правилом последней доли (4.3). |
| 10 | Аллокации редактируются только пока накладная в статусе `APPROVED`. |

### 4.2. Эффект на карманы `Node 3`

`PROJECT_MATERIAL` с положительной суммой увеличивает фактический расход `0. Materials` проекта; с отрицательной (`CREDIT_NOTE`) — уменьшает (дополнительно булев флаг `is_roughin_basket` помечает черновые материалы коробок, труб, лотков, кабелей и крепежа для объектного контроля корзины §5.6 без поэтапных BOM-блокировок). Сумма передаётся `Node 3` исходящим слепком `[CTR-06]` (`purchases[].kind`, `project_id`, `origin_project_id`, `is_roughin_basket`, `amount_cents`, `vat_code`). `COMPANY_EXPENSE` попадает в факт `6. Company Expenses` без привязки к проекту. `WARRANTY_DLP` направляется напрямую в корпоративный гарантийный расход `7. Margin` текущего периода (`POCKET_7_MARGIN`) без заморозки 12-месячного проектного кармана удержаний.

### 4.3. Правило остатка (правило последней доли)

При делении суммы по долям `bps` доли `1..n-1` получают `roundDown(|total| * bps_k / 10000)`, а последняя доля `n` получает остаток `total - Σ(первых n-1)`. Порядок долей фиксирован `split_no` (аллокации) либо ключом группы по возрастанию (счета, раздел 8). Знак суммы сохраняется. Тот же приём применяется к биллингу `40/40/20` (последний счёт получает остаток) и к распределению коммерческой корректировки по группам НДС.

### 4.4. Эталонный пример

Строка накладной: кабель и крепёж, `cost_basis_cents = 238 117` (`€2,381.17`). Доли: `PROJECT_MATERIAL` `TV01_PRJ` `6000 bps`, `PROJECT_MATERIAL` `TV02_PRJ` `3000 bps`, `COMPANY_EXPENSE` (`TOOLS_CONSUMABLES`) `1000 bps`.

| `split_no` | Цель | bps | Расчёт | `amount_cents` |
| :---: | :--- | ---: | :--- | ---: |
| 1 | `PROJECT_MATERIAL` `TV01_PRJ` | 6000 | `floor(238117 * 6000 / 10000) = 142870` | 142 870 |
| 2 | `PROJECT_MATERIAL` `TV02_PRJ` | 3000 | `floor(238117 * 3000 / 10000) = 71435` | 71 435 |
| 3 | `COMPANY_EXPENSE` `TOOLS_CONSUMABLES` | 1000 | остаток `238117 - 142870 - 71435` | 23 812 |

Проверка: `142870 + 71435 + 23812 = 238117`. Для `CREDIT_NOTE` на строку `-238 117` знак сохраняется: `-142 870`, `-71 435`, `-23 812`.

### 4.5. `TypeScript`-контракты и валидатор

```ts
// @contract [CTR-06]  (BigInt only: [INV-01])
export type AllocKind = 'PROJECT_MATERIAL' | 'COMPANY_EXPENSE' | 'WARRANTY_DLP';
export type ExpenseCategory =
  | 'FUEL_VEHICLES' | 'TOOLS_CONSUMABLES' | 'OFFICE_SOFTWARE' | 'RENT_UTILITIES'
  | 'ACCOUNTING_SERVICES' | 'PRESALES_OVERHEAD' | 'OTHER_OVERHEAD';

export function roundDivHalfAway(n: bigint, d: bigint): bigint {
  if (d === 0n) throw new RangeError('DIV_BY_ZERO');
  const negative = (n < 0n) !== (d < 0n);
  const an = n < 0n ? -n : n;
  const ad = d < 0n ? -d : d;
  const q = (an + ad / 2n) / ad;
  return negative ? -q : q;
}

/** Last-share remainder rule: shares 1..n-1 are floored, share n takes the rest. */
export function splitByBps(totalCents: bigint, bps: readonly bigint[]): bigint[] {
  if (bps.reduce((a, b) => a + b, 0n) !== 10000n) throw new RangeError('BPS_SUM_NOT_10000');
  const sign = totalCents < 0n ? -1n : 1n;
  const abs = totalCents < 0n ? -totalCents : totalCents;
  const out: bigint[] = [];
  let acc = 0n;
  for (let i = 0; i < bps.length - 1; i++) {
    const part = (abs * bps[i]) / 10000n;           // BigInt division floors for non-negative operands
    out.push(sign * part);
    acc += part;
  }
  out.push(sign * (abs - acc));
  return out;
}

export interface LineForSplit {
  lineId: string;
  costBasisCents: bigint;           // signed: negative on CREDIT_NOTE lines
  skuCode: string | null;
  correctsLineId: string | null;
}
export interface SplitInput {
  splitNo: number;
  kind: AllocKind;
  projectId: string | null;
  originProjectId?: string | null;  // обязателен для WARRANTY_DLP (read-only P5 POST_PROJECT_WARRANTY_COST)
  isRoughinBasket?: boolean;
  expenseCategory: ExpenseCategory | null;
  amountCents: bigint;
}
export interface SplitContext {
  /** projectId -> sku_code set flagged CLIENT_SUPPLIED (derived from the active billing_snapshot, section 6) */
  clientSuppliedByProject: ReadonlyMap<string, ReadonlySet<string>>;
  /** projectId -> remaining creditable cents (positive) of the corrected original line; only for credit lines */
  creditableByProject?: ReadonlyMap<string, bigint>;
}
export type SplitViolationCode =
  | 'SPLIT_SUM_MISMATCH' | 'SPLIT_SIGN_MISMATCH' | 'SPLIT_ZERO_AMOUNT' | 'SPLIT_NO_GAP'
  | 'PROJECT_REQUIRED' | 'PROJECT_FORBIDDEN_ON_EXPENSE' | 'EXPENSE_CATEGORY_REQUIRED'
  | 'DUPLICATE_TARGET' | 'CLIENT_SUPPLIED_NOT_ALLOCATABLE' | 'CREDIT_EXCEEDS_ORIGINAL';
export interface SplitViolation { code: SplitViolationCode; splitNo?: number; detail: string }

export function validateSplitAllocation(
  line: LineForSplit, splits: readonly SplitInput[], ctx: SplitContext,
): SplitViolation[] {
  const v: SplitViolation[] = [];
  const lineSign = line.costBasisCents < 0n ? -1n : 1n;
  const sorted = [...splits].sort((a, b) => a.splitNo - b.splitNo);
  let sum = 0n;
  const seen = new Set<string>();
  const creditByProject = new Map<string, bigint>();
  sorted.forEach((s, i) => {
    if (s.splitNo !== i + 1) v.push({ code: 'SPLIT_NO_GAP', splitNo: s.splitNo, detail: `expected ${i + 1}` });
    if (s.amountCents === 0n) v.push({ code: 'SPLIT_ZERO_AMOUNT', splitNo: s.splitNo, detail: 'zero share' });
    else if ((s.amountCents < 0n ? -1n : 1n) !== lineSign)
      v.push({ code: 'SPLIT_SIGN_MISMATCH', splitNo: s.splitNo, detail: 'sign differs from line' });
    if (s.kind === 'PROJECT_MATERIAL') {
      if (!s.projectId) v.push({ code: 'PROJECT_REQUIRED', splitNo: s.splitNo, detail: 'project_id missing' });
      else if (line.skuCode && ctx.clientSuppliedByProject.get(s.projectId)?.has(line.skuCode))
        v.push({ code: 'CLIENT_SUPPLIED_NOT_ALLOCATABLE', splitNo: s.splitNo, detail: line.skuCode });
      if (line.correctsLineId && s.projectId)
        creditByProject.set(s.projectId, (creditByProject.get(s.projectId) ?? 0n) + (s.amountCents < 0n ? -s.amountCents : s.amountCents));
    } else if (s.kind === 'WARRANTY_DLP') {
      if (s.projectId) v.push({ code: 'PROJECT_FORBIDDEN_ON_EXPENSE', splitNo: s.splitNo, detail: 'use originProjectId for WARRANTY_DLP' });
      if (!s.originProjectId) v.push({ code: 'PROJECT_REQUIRED', splitNo: s.splitNo, detail: 'origin_project_id missing on WARRANTY_DLP' });
    } else {
      if (s.projectId) v.push({ code: 'PROJECT_FORBIDDEN_ON_EXPENSE', splitNo: s.splitNo, detail: 'expense has project_id' });
      if (!s.expenseCategory) v.push({ code: 'EXPENSE_CATEGORY_REQUIRED', splitNo: s.splitNo, detail: 'category missing' });
    }
    const target = `${s.kind}|${s.projectId ?? ''}|${s.originProjectId ?? ''}|${s.expenseCategory ?? ''}`;
    if (seen.has(target)) v.push({ code: 'DUPLICATE_TARGET', splitNo: s.splitNo, detail: target });
    seen.add(target);
    sum += s.amountCents;
  });
  if (sum !== line.costBasisCents)
    v.push({ code: 'SPLIT_SUM_MISMATCH', detail: `sum=${sum} line=${line.costBasisCents}` });
  for (const [project, credited] of creditByProject) {
    if (credited > (ctx.creditableByProject?.get(project) ?? 0n))
      v.push({ code: 'CREDIT_EXCEEDS_ORIGINAL', detail: project });
  }
  return v;
}

/** Strict decimal parser: no floats. "12.5" -> 1250n, "-3,07" -> -307n. */
export function parseDecimalToCents(raw: string): bigint {
  const m = /^(-?)(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(raw.trim());
  if (!m) throw new RangeError(`BAD_DECIMAL:${raw}`);
  const cents = BigInt(m[2]) * 100n + BigInt((m[3] ?? '').padEnd(2, '0') || '0');
  return m[1] === '-' ? -cents : cents;
}
export function formatCents(c: bigint): string {
  const neg = c < 0n; const a = neg ? -c : c;
  return `${neg ? '-' : ''}${a / 100n}.${(a % 100n).toString().padStart(2, '0')}`;
}
```

Валидатор — чистая функция. Арифметические правила (сумма, знак, нумерация долей, лимит кредит-ноты) дублируются SQL-проверкой `public.n4_assert_fully_allocated()` (раздел 11.6), которая блокирует переход в `ALLOCATED` на уровне БД; структурные правила цели (`project_id` / `expense_category`) закреплены `CHECK` таблицы `purchase_allocations`.

---

## 5. `Price Drift`

### 5.1. Формула

Для строки накладной с `quantity_milli > 0` и `net_cents > 0`, у которой есть `sku_code` и эталон `baseline_unit_cost_cents > 0`:

$$\text{unit}_{\text{obs}} = \frac{\text{net\_cents} \cdot 1000}{\text{quantity\_milli}}, \qquad
\text{price\_drift\_bps} = \operatorname{round}\!\left(\frac{(\text{net\_cents}\cdot 1000 - \text{baseline}\cdot\text{quantity\_milli}) \cdot 10000}{\text{baseline}\cdot\text{quantity\_milli}}\right)$$

Вычисление — одно рациональное деление `BigInt` с единственным округлением `roundDivHalfAway`; промежуточного округления цены за единицу нет. Значение ограничено диапазоном `-10000 .. 1000000` bps (`MAX_DRIFT_BPS`).

```ts
// @contract [CTR-06]
export const MAX_DRIFT_BPS = 1_000_000n;
export function computePriceDriftBps(
  obs: { netCents: bigint; quantityMilli: bigint }, baselineUnitCostCents: bigint,
): bigint {
  if (obs.quantityMilli <= 0n || obs.netCents <= 0n || baselineUnitCostCents <= 0n)
    throw new RangeError('DRIFT_INPUT_NOT_POSITIVE');
  const den = baselineUnitCostCents * obs.quantityMilli;
  const num = (obs.netCents * 1000n - den) * 10000n;
  const raw = roundDivHalfAway(num, den);
  return raw < -10000n ? -10000n : raw > MAX_DRIFT_BPS ? MAX_DRIFT_BPS : raw;
}
export function isDriftAlert(driftBps: bigint, thresholdBps: bigint): boolean {
  return (driftBps < 0n ? -driftBps : driftBps) >= thresholdBps;
}
```

### 5.2. Порог и источник эталона

| Параметр | Источник | Правило |
| :--- | :--- | :--- |
| `price_drift_threshold_bps` | `Rules Engine` (`rules_snapshot.price_drift_threshold_bps`, `[CTR-08]`) | Читается по `rules_version_id` накладной; в код не зашит |
| Эталон `baseline_unit_cost_cents` | `supplier_price_baselines` (последняя запись по `effective_from` для пары `supplier_id` + `sku_code`) | Нет эталона → тревоги нет, строка становится первой записью `LAST_APPROVED_PURCHASE` |
| Какие строки проверяются | Только `INVOICE` в статусе `ALLOCATED`, `sku_code` не пуст, `quantity_milli > 0` | `CREDIT_NOTE` не порождает тревог |

### 5.3. Жизненный цикл эталона

1. Если `|price_drift_bps| < threshold`, эталон скользит: создаётся запись `LAST_APPROVED_PURCHASE` с наблюдаемой ценой за единицу (`roundDivHalfAway(net_cents * 1000, quantity_milli)`).
2. Если `|price_drift_bps| >= threshold`, создаётся `price_drift_alerts` (`status = OPEN`), эталон **не** сдвигается.
3. Директор решает: `ACKNOWLEDGED` (принято к сведению), `BASELINE_ACCEPTED` (создаётся запись эталона `DRIFT_ACCEPTED`) или `DISMISSED` (эталон прежний). Решения `BASELINE_ACCEPTED` и `DISMISSED` требуют `reason` и права `quote.price.write` (`DIRECTOR`).

### 5.4. FSM `price_drift_alerts.status`

| From | Event | Guard | To | Actor |
| :--- | :--- | :--- | :--- | :--- |
| — | `detected` | `isDriftAlert == TRUE` | `OPEN` | система (детерминированно) |
| `OPEN` | `acknowledge` | — | `ACKNOWLEDGED` | `ACCOUNTANT`, `DIRECTOR` |
| `OPEN`, `ACKNOWLEDGED` | `accept_baseline` | `reason`; `quote.price.write` | `BASELINE_ACCEPTED` | `DIRECTOR` |
| `OPEN`, `ACKNOWLEDGED` | `dismiss` | `reason`; `quote.price.write` | `DISMISSED` | `DIRECTOR` |

### 5.5. Что дрейф **не** делает

- `quote_versions` и утверждённые `quote_lines` **никогда не меняются** `[INV-03]`; `Node 4` не пишет в таблицы `Node 1`.
- Дрейф влияет на систему только двумя путями: (а) алерт в `DIRECTOR_VIEW` и поле `price_drift[]` исходящего `[CTR-06]` (`sku_code`, `price_drift_bps`), которое видит `Node 3`; (б) решение `DIRECTOR` обновить цену каталога в `Node 1` (ручная операция `catalog.%`), после чего новая цена действует **только на новые черновики**.
- Алерт не блокирует ни накладную, ни выставление счетов клиентам.

### 5.6. Нормализованная корзина черновых материалов по проекту целиком (`Whole-Project Rough-In Material Basket Control`, `#3.5`)

Вместо хрупкого поэтапного поштучного BOM-блокирования на стройке (которое создаёт ложные остановки при покупке бухт кабеля и пачек гофры впрок на несколько этажей), `Node 4` контролирует расход черновых материалов (`is_roughin_basket = TRUE`: подрозетники, гофра, лотки, кабель/жилы, крепёж) **на уровне всего проекта** по нормализованному отношению фактических чеков `SparkReceipt` к расчётному ожиданию графа `Node 1` (`graph_expected_roughin_cents` из `[CTR-02]`):

$$\text{roughin\_basket\_ratio\_bps} = \left\lfloor \frac{\text{actual\_sparkreceipt\_roughin\_cents} \times 10000}{\text{graph\_expected\_roughin\_cents}} \right\rfloor$$

- Сравнение ведётся как относительно графового эталона (`10000 bps`), так и между сопоставимыми объектами-аналогами (**`Project A vs Project A1`** — `comparator_project_id` в `public.roughin_basket_benchmarks`).
- Если отклонение `|roughin_basket_ratio_bps - coalesce(comparator_ratio_bps, 10000)|` превышает порог `roughin_basket_drift_threshold_bps` (`Rules Engine`), выпускается карточка `signal_severity = 'DECISION_SIGNAL'` с кодом **`ROUGHIN_BASKET_DRIFT_ALERT`** для разбора `DIRECTOR` и `ACCOUNTANT` (перерасход, пересортица или неучтённый перенос бухт между объектами), без остановки полевых смен.

---

## 6. `CLIENT_SUPPLIED` в закупках

| Правило | Описание |
| :--- | :--- |
| Закупочная стоимость | Позиция с `CLIENT_SUPPLIED` имеет `0` центов материала в смете и `0` закупочной стоимости для проекта: в `0. Materials` она не попадает. |
| Признак для `Node 4` | В `billing_snapshot` (`[CTR-03]`) позиция `CLIENT_SUPPLIED` представлена строкой `cost_class = MATERIAL_SUPPLY` с `unit_price_cents = 0` и непустым `sku_code`. Из таких строк `Node 4` строит множество `clientSuppliedByProject` для `validateSplitAllocation`. |
| Запрет | Доля `PROJECT_MATERIAL` на (`project_id`, `sku_code`) из этого множества отклоняется кодом `CLIENT_SUPPLIED_NOT_ALLOCATABLE`. |
| Если компания всё же купила позицию за клиента | Покупка переоформляется как оплаченная `extra_work` позиция со своей клиентской ценой (раздел 8.6) либо относится к `COMPANY_EXPENSE` с обоснованием в `approval_note`; в карман `0. Materials` она не попадает. |
| Счёт клиенту | Строки `CLIENT_SUPPLIED` не печатаются; монтажная часть выставляется полностью по нормам. Если в проекте есть хотя бы одна позиция `CLIENT_SUPPLIED`, на счёте печатается оговорка о разграничении гарантии (`has_client_supplied = TRUE`). |

---

## 7. Кипрский НДС (`VAT`)

### 7.1. Коды и ставки

| `code_key` | Ставка | Смысл | Продажи (строки счетов клиентам) | Закупки (строки накладных) |
| :--- | ---: | :--- | :--- | :--- |
| `ART_11B_REVERSE_CHARGE` | `0 bps` | Обратное начисление по `Art. 11B` | Счёт без НДС; обязательна оговорка `Reverse charge - Article 11B` и `customer_vat_id` покупателя | Поставщик (субподрядчик) выставил счёт без НДС; компания **начисляет НДС сама** (`reverse_charge_self_assessed_cents` по ставке `STANDARD_CY_19`) |
| `STANDARD_CY_19` | `1900 bps` | Стандартная ставка | Ставка по умолчанию для работ, поставок оборудования, `ESTIMATION_FEE_SKU`, `extra_work`, `CLIENT_RECOVERY` | Входной НДС `1900 bps` |
| `REDUCED_CY_5` | `500 bps` | Сниженная ставка | Только при выполнении условий из `Rules Engine` и наличии `customers.reduced_rate_evidence_ref` | Входной НДС `500 bps` |

Значения `bps` читаются из `rules_snapshot.vat_regimes` по `rules_version_id` документа (`[CTR-08]`). Документ хранит применённые `vat_bps` в строках, поэтому смена ставок в новой версии правил не меняет выставленные документы `[INV-03]`.

### 7.2. Применение к строкам продаж

| Условие | Предлагаемый код | Требования |
| :--- | :--- | :--- |
| Покупатель — физлицо или бизнес без права на обратное начисление; работы и оборудование | `STANDARD_CY_19` | — |
| Объект и работы удовлетворяют условиям сниженной ставки из `Rules Engine` | `REDUCED_CY_5` на строках класса `INSTALLATION_WORKS`, на которые условие распространяется | `customers.reduced_rate_evidence_ref` не пуст; подтверждение `DIRECTOR` |
| Покупатель — НДС-плательщик (`customer_vat_id` задан), компания выступает субподрядчиком по строительным работам | `ART_11B_REVERSE_CHARGE` на строках `INSTALLATION_WORKS` | `customer_vat_id` не пуст; оговорка печатается на счёте |
| Строка `EQUIPMENT_SUPPLY` (отдельная поставка оборудования) | `STANDARD_CY_19`, если иное явно не подтверждено `DIRECTOR` по политике `Rules Engine` | Подтверждение классификации записывается в `billing_plans.line_class_map` |
| `ESTIMATION_FEE_SKU` (`ENGINEERING_SERVICE`) | `STANDARD_CY_19` | — |

Код проставляет `Node 1` в `billing_snapshot.invoice_lines[].tax_rule_code` (решение человека на этапе сметы); `Node 4` **не выбирает** код сам, а проверяет: код входит в три допустимых; `vat_bps` равен значению `Rules Engine`; для `ART_11B_REVERSE_CHARGE` задан `customer_vat_id`; для `REDUCED_CY_5` задан `reduced_rate_evidence_ref`. Нарушение блокирует выпуск счёта (`ISSUED`).

### 7.3. Применение к строкам закупок

| Случай | `vat_code` | `vat_cents` | Особенности |
| :--- | :--- | :--- | :--- |
| Поставщик начислил `19` или `5` процентов | `STANDARD_CY_19` / `REDUCED_CY_5` | Как напечатано (допуск `±1` цент к расчёту строки) | `vat_recoverable = TRUE` по умолчанию |
| Субподрядчик, обратное начисление | `ART_11B_REVERSE_CHARGE` | `0` | `reverse_charge_self_assessed_cents = roundDivHalfAway(net_cents * standard_bps, 10000)`; в журнал идут проводки входной и выходной суммы |
| Поставщик не плательщик НДС | пусто (`NULL`) | `0` | Допустимо только при `suppliers.vat_registered = FALSE` |
| Невозвратный входной НДС | любой | как напечатано | `vat_recoverable = FALSE`: `cost_basis_cents = net_cents + vat_cents (+ reverse_charge_self_assessed_cents)` |

### 7.4. Правило округления в центах

1. **Единое округление:** `roundDivHalfAway(n, d)` — деление с округлением половины от нуля (симметрично по знаку).
2. **НДС строки:** `vat_cents = roundDivHalfAway(net_cents * vat_bps, 10000)`.
3. **Сумма строки:** `net_cents = roundDivHalfAway(quantity_milli * unit_price_cents, 1000)`.
4. **Итоги документа:** `net_cents`, `vat_cents`, `gross_cents` заголовка — суммы строк; пересчёта на уровне документа нет. `gross_cents = net_cents + vat_cents`.
5. **Кредит-ноты:** величины строки равны по модулю исходной, знак противоположный; симметричное округление гарантирует точное взаимное погашение.
6. **Контроль выгрузки:** `CyBooks` и `QuickBooks` получают `net` и `vat` с теми же правилами; контрольные суммы пакета (`total_net_cents`, `total_vat_cents`) проверяет `ACCOUNTANT` после импорта.

```ts
// @contract [CTR-03]
export function lineNetCents(quantityMilli: bigint, unitPriceCents: bigint): bigint {
  return roundDivHalfAway(quantityMilli * unitPriceCents, 1000n);
}
export function lineVatCents(netCents: bigint, vatBps: bigint): bigint {
  return roundDivHalfAway(netCents * vatBps, 10000n);
}
```

### 7.5. Смешанный НДС в одном счёте

Один счёт может содержать строки с разными `tax_rule_code` (например, `REDUCED_CY_5` работы и `STANDARD_CY_19` оборудование, либо `ART_11B_REVERSE_CHARGE` рядом с начисляющими НДС строками). Правила:

- НДС считается построчно (7.4); печатается сводка по кодам: `Net`, `VAT bps`, `VAT` на каждый код и общий итог.
- `ART_11B_REVERSE_CHARGE` строки включаются в `net`, но дают `vat_cents = 0`; оговорка печатается один раз, если есть хотя бы одна такая строка (`reverse_charge_statement = TRUE`).
- Группировка по коду обязательна при формировании вех (раздел 8.4): каждая группа делится независимо, поэтому НДС по каждому коду складывается из точных долей.

### 7.6. Класс `EQUIPMENT_SUPPLY`

`EQUIPMENT_SUPPLY` — класс строки продаж «поставка оборудования отдельной позицией» (шлюзы автоматики, контроллеры, готовые шкафы). Правила:

1. По умолчанию строки `MATERIAL_SUPPLY` из `billing_snapshot` входят в `INSTALLATION_WORKS` (поставка и монтаж единым комплектом; разделение «материал / работа» клиенту не раскрывается, `CLIENT_VIEW`).
2. Класс `EQUIPMENT_SUPPLY` назначается человеком (`ACCOUNTANT` или `DIRECTOR`) при создании `billing_plans` и сохраняется в `line_class_map` (`line_id` → `item_class`).
3. Строки `EQUIPMENT_SUPPLY` делятся вехами `40/40/20` как отдельная группа (`EQUIPMENT_SUPPLY|<tax_rule_code>`), имеют собственный счёт учёта (`line_account_code`) и собственный код `QuickBooks`-позиции.

---

## 8. Продажи: клиенты, счета, вехи `40/40/20`

### 8.1. Мастер-данные клиентов (`customers`)

| Группа | Поля `customers` | Примечание |
| :--- | :--- | :--- |
| Идентичность | `customer_account_number` (уникален в организации), `customer_type` (`INDIVIDUAL` \| `BUSINESS`), `display_name` (уникально без учёта регистра) | `display_name` — имя в `QuickBooks` (`*Customer`) и в `CyBooks` (`customer_name`) |
| Физлицо | `first_name`, `last_name` (обязательны при `INDIVIDUAL`) | — |
| Бизнес | `legal_name` (обязательно при `BUSINESS`), `vat_id`, `business_registration_number`, `tic`, `is_triangular`, `contact_person_*` | `vat_id` по маске `^[A-Z]{2}[A-Z0-9]{8,12}$`; нужен для `ART_11B_REVERSE_CHARGE` |
| Контакты | `email`, `phone`, `website` | — |
| Адреса | `billing_street`, `billing_street_2`, `billing_city`, `billing_state`, `billing_postcode`, `billing_country`; те же поля `shipping_*` (адрес объекта) | `country` — `ISO 3166-1 alpha-2` |
| Банк | `bank_account_name`, `iban`, `swift_code` | Только у `BUSINESS` (минимизация данных `GDPR`, `CHECK`) |
| Коммерция | `payment_terms` (`DUE_ON_RECEIPT`, `NET_15`, `NET_30`, `NET_60`), `reduced_rate_evidence_ref`, `customer_note` | По умолчанию `NET_15` |
| Жизненный цикл | `archived_at`, `erasure_requested_at` | Запрос на удаление данных обрабатывается обезличиванием полей `customers`; выставленные счета хранят замороженную копию `customer_snapshot` на момент выпуска (срок хранения бухгалтерских документов — по закону) |

Правка `customers` не меняет выставленные документы: при выпуске счёта копия записывается в `sales_invoices.customer_snapshot` и экспортируется именно из неё.

### 8.2. Классы строк продаж (`item_class`)

| `item_class` | Происхождение | Вид документа | Знак строки |
| :--- | :--- | :--- | :---: |
| `INSTALLATION_WORKS` | `FIELD_LABOR` и (по умолчанию) `MATERIAL_SUPPLY` из `billing_snapshot` | `MILESTONE` | `+` |
| `EQUIPMENT_SUPPLY` | `MATERIAL_SUPPLY`, помеченный в `line_class_map` | `MILESTONE` | `+` |
| `ENGINEERING_SERVICE` | `ENGINEERING_SERVICE` из `invoice_lines` (схемы `ETEK`, пусконаладка `EE`) | `MILESTONE` | `+` |
| `ESTIMATION_FEE` | `billing_snapshot.estimation_fee_line` (`sku_code = ESTIMATION_FEE_SKU`) | `ESTIMATION_FEE` | `+` |
| `EXTRA_WORK` | Строка с `sku_code = EXTRA_WORK`, `line_id = vo_id` | `EXTRA_WORK` | `+` |
| `CLIENT_RECOVERY` | Строка с `sku_code = CLIENT_RECOVERY`, `line_id = defect_id` | `CLIENT_RECOVERY` | `+` |
| `COMMERCIAL_ADJUSTMENT` | Строка с `sku_code = COMMERCIAL_ADJUSTMENT` (скидка `DIRECTOR`, `reason` в описании) | `MILESTONE` | `-` |

В `CREDIT_NOTE` знаки всех строк инвертируются.

### 8.3. Триггеры вех и проекция принятия этапов

`billing_plans` создаётся из `billing_snapshot` (`[CTR-03]`) и содержит три вехи:

| `seq` | `milestone_code` | `bps` | Метка клиенту | Триггер (`trigger_code`) |
| :---: | :--- | ---: | :--- | :--- |
| 1 | `MS1_START` | `4000` | `40 % on start` | `CONTRACT_SIGNED_START_CONFIRMED`: слепок `[CTR-03]` зарегистрирован (договор подписан) **и** `DIRECTOR` подтвердил дату начала работ |
| 2 | `MS2_MID` | `4000` | `40 % on mid milestone` | `STAGES_1_TO_3_ACCEPTED`: этапы `STAGE_1_BOXES`, `STAGE_2_CONTAINMENT`, `STAGE_3_CABLING` приняты (прокладка завершена до закрытия стен) |
| 3 | `MS3_HANDOVER` | `2000` | `20 % on handover` | `ALL_STAGES_ACCEPTED_EAC`: приняты все шесть этапов, включая `STAGE_6_TESTING_EAC` (пакет протоколов под `EAC` принят) |

Источник принятия — слепок `[CTR-04]` (`accepted[]` с `qa_verdict`, `milestone_passed_at`). `Node 4` регистрирует **проекцию** по этапам (поля `source_snapshot_id`, `source_payload_hash` указывают на исходный слепок; `worked_hours`, `crew_splits` и ставки в проекцию не копируются):

```ts
// @contract [CTR-04]
export type Stage = 'STAGE_1_BOXES' | 'STAGE_2_CONTAINMENT' | 'STAGE_3_CABLING'
  | 'STAGE_4_DB_ENCLOSURES' | 'STAGE_5_SECOND_FIX' | 'STAGE_6_TESTING_EAC';
export interface StageAcceptance {
  stage: Stage;
  requiredTasks: number;       // tasks with cancellation_status = ACTIVE
  approvedTasks: number;       // qa_verdict = APPROVED
  milestonePassedAt: string | null;  // Контур Б (milestone_checklist) passed
}
export const STAGE_ORDER: readonly Stage[] = [
  'STAGE_1_BOXES', 'STAGE_2_CONTAINMENT', 'STAGE_3_CABLING',
  'STAGE_4_DB_ENCLOSURES', 'STAGE_5_SECOND_FIX', 'STAGE_6_TESTING_EAC'];

export function isStageAccepted(s: StageAcceptance): boolean {
  return s.approvedTasks === s.requiredTasks && (s.requiredTasks === 0 || s.milestonePassedAt !== null);
}
export function evaluateMilestoneEligibility(
  code: 'MS1_START' | 'MS2_MID' | 'MS3_HANDOVER',
  stages: readonly StageAcceptance[], contractSignedAndStartConfirmed: boolean,
): boolean {
  const by = new Map(stages.map((s) => [s.stage, s]));
  const accepted = (list: readonly Stage[]) => list.every((k) => by.has(k) && isStageAccepted(by.get(k)!));
  const inScope = (list: readonly Stage[]) => list.some((k) => (by.get(k)?.requiredTasks ?? 0) > 0);
  if (code === 'MS1_START') return contractSignedAndStartConfirmed;
  if (code === 'MS2_MID') { const l = STAGE_ORDER.slice(0, 3); return accepted(l) && inScope(l); }
  return accepted(STAGE_ORDER) && inScope(['STAGE_6_TESTING_EAC']);
}
```

Правила:

1. `requiredTasks` не включает задачи со статусами `CANCELLED_PRE_START` и `ABANDONED_IN_PLACE`: такие задачи этап не блокируют.
2. Очередь вех строгая: счёт `MSk` можно выпустить только если `MS(k-1)` в статусе `INVOICED` или `WAIVED`.
3. Достижение триггера переводит веху в `ELIGIBLE` и создаёт черновик счёта; **выпуск** — действие человека (`ACCOUNTANT` или `DIRECTOR`).
4. Если проект прекращён (`cancellation_status = CANCELLED_PRE_START` либо `ABANDONED_IN_PLACE` у задач последующих этапов), `DIRECTOR` переводит невыставленные вехи в `WAIVED` с `reason`; итог по договору пересчитывает `Node 1` новым слепком `[CTR-03]` (раздел 8.4, п. 5).

### 8.4. Расчёт сумм вех

1. **Группы.** Строки `billing_snapshot` (кроме `ESTIMATION_FEE`, `EXTRA_WORK`, `CLIENT_RECOVERY`, `COMMERCIAL_ADJUSTMENT`) группируются по ключу `group_key = item_class|tax_rule_code` (сортировка по возрастанию). Сумма группы $G_g = \sum \text{line\_net}$.
2. **Корректировка.** Если есть строка `COMMERCIAL_ADJUSTMENT` с суммой $A \ne 0$, она распределяется по группам пропорционально $G_g$ правилом последней доли: группам `1..m-1` достаётся `floor(|A| * G_g / ΣG)`, последней — остаток (знак сохраняется).
3. **Деление по вехам.** Для каждой группы и для её доли корректировки: веха 1 = `floor(|X| * 4000 / 10000)`, веха 2 = то же, веха 3 = `X - сумма уже выставленных по этой группе` (с учётом кредит-нот). Остаток всегда достаётся **последнему** счёту.
4. **Строки счёта.** На каждую группу — одна строка `qty = 1000`, `unit_price_cents = сумма вехи`; при $A \ne 0$ — дополнительная строка `COMMERCIAL_ADJUSTMENT` той же группы. При $A = 0$ строки корректировки не создаются и не печатаются.
5. **Новый слепок после выставления вех.** Выставленные счета не изменяются. Невыставленные вехи пересчитываются на новом `billing_plans`; веха 3 равна $G^{\text{new}}_g - \sum$ уже выставленных. Если результат отрицателен, выпускается `CREDIT_NOTE` по решению `DIRECTOR`.
6. **База.** `ESTIMATION_FEE`, `EXTRA_WORK`, `CLIENT_RECOVERY` в базу `40/40/20` не входят и никогда не зачитываются в вехи.

```ts
// @contract [CTR-03]
export const MILESTONE_BPS = [4000n, 4000n, 2000n] as const;
export function milestoneAmounts(groupNetCents: bigint): [bigint, bigint, bigint] {
  const [ms1, ms2, ms3] = splitByBps(groupNetCents, MILESTONE_BPS);   // last-share remainder
  return [ms1, ms2, ms3];
}
export function lastMilestoneAmount(groupNetCents: bigint, alreadyInvoicedCents: bigint): bigint {
  return groupNetCents - alreadyInvoicedCents;
}
/** Spread an adjustment over groups by weights; last group (sorted by key) takes the remainder. */
export function spreadAdjustment(adjCents: bigint, weights: ReadonlyMap<string, bigint>): Map<string, bigint> {
  const keys = [...weights.keys()].sort();
  const total = keys.reduce((a, k) => a + weights.get(k)!, 0n);
  const sign = adjCents < 0n ? -1n : 1n; const abs = adjCents < 0n ? -adjCents : adjCents;
  const out = new Map<string, bigint>(); let acc = 0n;
  keys.forEach((k, i) => {
    const part = i === keys.length - 1 ? abs - acc : (abs * weights.get(k)!) / total;
    acc += part; out.set(k, sign * part);
  });
  return out;
}
```

**Пример распределения корректировки.** Группы: `EQUIPMENT_SUPPLY|STANDARD_CY_19` = `98 663`, `INSTALLATION_WORKS|REDUCED_CY_5` = `421 337` (сумма `520 000`), корректировка `-10 000`. Первая по ключу группа: `floor(10000 * 98663 / 520000) = 1897`; последняя: `10000 - 1897 = 8103`. Итог `-1897` и `-8103`, сумма `-10000`.

### 8.5. `ESTIMATION_FEE_SKU` — самостоятельный счёт

- Источник: `billing_snapshot.estimation_fee_line` (`sku_code = ESTIMATION_FEE_SKU`, `amount_cents`), класс `ENGINEERING_SERVICE`; `0` центов в `1. BWP` и `2. Motivation` (`[INV-08]`).
- Вид документа — `ESTIMATION_FEE`, отдельный номер, отдельная проводка; выпускается при выдаче сметы клиенту и **не** зачитывается скидкой или вычетом при подписании монтажного договора.
- Платный пересчёт при новой редакции архитектурного PDF — новый слепок `[CTR-03]` с новой `estimation_fee_line` и новый счёт `ESTIMATION_FEE`.
- В документе `ESTIMATION_FEE` допустимы только строки класса `ESTIMATION_FEE` (составной внешний ключ и `CHECK`): строка `COMMERCIAL_ADJUSTMENT` в таком счёте невозможна.

### 8.6. `extra_work`

1. Источник: утверждённое `extra_work` в `[CTR-05]` (`vo_id`, `approved_at`, `source_ref`) и цена клиента в уточнённом слепке `[CTR-03]` (строка `sku_code = EXTRA_WORK`, `line_id = vo_id`).
2. Условие выпуска: `approved_at` не пуст **и** `source_ref` не пуст; счёт на работу, не утверждённую до начала, выпустить нельзя.
3. Вид документа — `EXTRA_WORK`, класс строки `EXTRA_WORK`, свой номер; в базу вех не входит. Ставка НДС — из строки слепка.
4. Печатаются `vo_id` и описание; закупочная часть и нормы клиенту не раскрываются.

### 8.7. `CLIENT_RECOVERY`

1. Источник: `[CTR-05]` `client_recovery` (`defect_id`, `photo_ref`) и строка `[CTR-03]` (`sku_code = CLIENT_RECOVERY`, `line_id = defect_id`), например `+€25.00`.
2. Условие выпуска: `photo_ref` не пуст (фотофиксация чужого дефекта подтверждена `SUPERVISOR` в `Node 2`).
3. Вид документа — `CLIENT_RECOVERY`, класс строки `CLIENT_RECOVERY`; допускается включение в один документ нескольких дефектов одного проекта (по строке на `defect_id`).
4. На монтажника штраф не накладывается; затраты компании на устранение учитывает `Node 3`.

### 8.8. Коммерческая корректировка `DIRECTOR`

Скидка `DIRECTOR` (`quote_adjustments`, `kind = DIRECTOR_DISCOUNT`, обязательный `reason`) доставляется строкой `COMMERCIAL_ADJUSTMENT`. Правила: печатается **только при `amount != 0`**; распределяется по группам НДС (8.4) и делит вехи вместе с базой; никогда не применяется к `ESTIMATION_FEE`; не используется как «акция за подписание». В экспорте это обычная отрицательная строка, `line_discount` всегда `0.00`.

### 8.9. FSM `sales_invoices.status`

| From | Event | Guard | To | Actor | Side effect |
| :--- | :--- | :--- | :--- | :--- | :--- |
| — | `draft_created` | создан по `billing_plans` / `[CTR-05]` / вручную | `DRAFT` | `ACCOUNTANT`, `DIRECTOR` | Строки редактируемы |
| `DRAFT` | `discard` | `reason` обязателен | `DISCARDED` | `ACCOUNTANT`, `DIRECTOR` | Номер не присваивался |
| `DRAFT` | `issue` | проверки НДС (7.2); `Σ lines == header`; триггер вехи / `approved_at` / `photo_ref` выполнен; порядок вех соблюдён | `ISSUED` | `ACCOUNTANT`, `DIRECTOR` | Присваивается сквозной номер, записывается `customer_snapshot`, `issued_at`; документ замораживается |
| `ISSUED` | `payment_partial` | `0 < paid + credited < gross` | `PARTIALLY_PAID` | `ACCOUNTANT` | `sales_invoice_payments` + `paid_cents` |
| `ISSUED`, `PARTIALLY_PAID` | `payment_full` | `paid + credited == gross` | `PAID` | `ACCOUNTANT` | `paid_at` |
| `ISSUED` | `fully_credited` | `credited == gross`, `paid == 0` | `CREDITED` | система (по `CREDIT_NOTE`) | — |

`DISCARDED`, `PAID`, `CREDITED` — терминальные. Просрочка — вычисляемый признак `due_date < current_date` и баланс `> 0` (в представлении), а не состояние. Баланс: `gross_cents - paid_cents - credited_cents`.

### 8.10. Платежи и кредит-ноты

- Платёж — append-only запись `sales_invoice_payments` (`amount_cents > 0`, способ `BANK_TRANSFER`, `CARD`, `CASH`, `CHEQUE`, `bank_reference`); переплата невозможна (триггер).
- Исправление выставленного счёта — только `CREDIT_NOTE` (`kind = CREDIT_NOTE`, `corrects_invoice_id`), строки с обратным знаком; сумма кредитов не превышает `gross_cents` исходного счёта.
- Нумерация сквозная и без пропусков: номер присваивается при `issue` из `sales_invoice_counters` под блокировкой строки.

### 8.11. Печать клиентского счёта (`CLIENT_VIEW`)

Счёт содержит: реквизиты `DK Elegant Electrics Ltd`, номер, дату, срок оплаты, замороженные данные клиента, строки классов 8.2 (без разделения «материал / работа» и без `norm_minutes`), сводку НДС по кодам, итог, оговорку `Reverse charge - Article 11B` (при `reverse_charge_statement`), оговорку о разграничении гарантии (при `has_client_supplied`). Строка `COMMERCIAL_ADJUSTMENT` присутствует только при сумме `!= 0`.

---

## 9. Эталонная цепочка счетов `TV01_PRJ` (тестовый вектор `TV-01`)

Договор `TV01_PRJ` (`€5,200.00` без НДС): группа `INSTALLATION_WORKS|REDUCED_CY_5` = `421 337`, группа `EQUIPMENT_SUPPLY|STANDARD_CY_19` = `98 663`; корректировка `DIRECTOR` = `0` (строка не создаётся). Клиент: `Andreas Charalambous`, условия `NET_15`.

### 9.1. Разбиение вех (центы)

| Группа | Итого | `MS1` (`4000`) | `MS2` (`4000`) | `MS3` (остаток) |
| :--- | ---: | ---: | ---: | ---: |
| `INSTALLATION_WORKS`, `REDUCED_CY_5` | 421 337 | `floor(421337*4000/10000) = 168 534` | 168 534 | `421337 - 337068 = 84 269` |
| `EQUIPMENT_SUPPLY`, `STANDARD_CY_19` | 98 663 | `floor(98663*4000/10000) = 39 465` | 39 465 | `98663 - 78930 = 19 733` |

### 9.2. Налог по строкам (`roundDivHalfAway`)

| Счёт | Группа | Net, cents | НДС bps | НДС, cents (расчёт) |
| :--- | :--- | ---: | ---: | :--- |
| `MS1`, `MS2` | Работы | 168 534 | 500 | `8426.7 -> 8 427` |
| `MS1`, `MS2` | Оборудование | 39 465 | 1900 | `7498.35 -> 7 498` |
| `MS3` | Работы | 84 269 | 500 | `4213.45 -> 4 213` |
| `MS3` | Оборудование | 19 733 | 1900 | `3749.27 -> 3 749` |

### 9.3. Сводка документов проекта

| № | Номер | Дата | Вид | Триггер | Net | НДС | Gross |
| :---: | :--- | :--- | :--- | :--- | ---: | ---: | ---: |
| 1 | `DK-2026-0041` | 28.09.2026 | `ESTIMATION_FEE` | Выдача сметы | `€150.00` | `€28.50` | `€178.50` |
| 2 | `DK-2026-0042` | 05.10.2026 | `MILESTONE` `MS1_START` | Договор и старт | `€2,079.99` | `€159.25` | `€2,239.24` |
| 3 | `DK-2026-0043` | 12.10.2026 | `EXTRA_WORK` | VO `EW-01` утверждён | `€180.00` | `€34.20` | `€214.20` |
| 4 | `DK-2026-0044` | 16.10.2026 | `MILESTONE` `MS2_MID` | Этапы 1–3 приняты | `€2,079.99` | `€159.25` | `€2,239.24` |
| 5 | `DK-2026-0045` | 27.10.2026 | `CLIENT_RECOVERY` | Фото повреждения подтверждено | `€25.00` | `€4.75` | `€29.75` |
| 6 | `DK-2026-0046` | 02.11.2026 | `MILESTONE` `MS3_HANDOVER` | Все этапы приняты, `EAC` | `€1,040.02` | `€79.62` | `€1,119.64` |

Проверки: `MS1 + MS2 + MS3 = 207 999 + 207 999 + 104 002 = 520 000` (`€5,200.00`); `Σ net` проекта без `ESTIMATION_FEE` = `5 200.00 + 180.00 + 25.00 = €5,405.00` — выручка `TV01_PRJ` (`TV-01`) по `03`. Чек `MS1`: `207999 + (8427 + 7498) = 223 924`; `MS3`: `104002 + (4213 + 3749) = 111 964`. Расчёт `ESTIMATION_FEE`: `15000 * 1900 / 10000 = 2850` (`€28.50`). `EXTRA_WORK`: `18000 * 1900 / 10000 = 3420`. `CLIENT_RECOVERY`: `2500 * 1900 / 10000 = 475`.

---

## 10. Идемпотентный экспорт в бухгалтерию

### 10.1. Общие правила трёх форматов

| Параметр | Значение |
| :--- | :--- |
| Форматы (`accounting_export_batches.format`) | `QBO_INVOICE_CSV` (`QuickBooks`), `CYBOOKS_INVOICE_CSV` (`CyBooks`), `DOS_JOURNAL_CSV` (журнал зарплат и закупок) |
| Кодировка и разделители | `UTF-8` без `BOM`, разделитель `,`, конец строки `CRLF`, поля с запятой, кавычкой или переводом строки берутся в `"..."` (удвоение `"`), переводы строк внутри значений заменяются пробелом |
| Числа | Десятичная точка, без разделителя тысяч, без символа валюты; деньги — ровно два знака (`formatCents`), количество — до трёх знаков без хвостовых нулей |
| Единица экспорта | Одна строка CSV на одну строку документа (`sales_invoice_lines`) или проводку журнала |
| Источник | Только выпущенные документы (`ISSUED`, `PARTIALLY_PAID`, `PAID`, `CREDITED`) — их содержимое неизменяемо; черновики не экспортируются |
| Идентификатор пакета | `export_batch_id` (`accounting_export_batches.id`) входит в имя файла `export_<format>_<export_batch_id>.csv` и в сопроводительный манифест; в колонки CSV не добавляется |
| Манифест | `export_<format>_<export_batch_id>.manifest.json`: `export_batch_id`, `format`, `external_accounting_hash`, `row_count`, `doc_count`, `total_net_cents`, `total_vat_cents`, `total_gross_cents` (журнал: `total_debit_cents`, `total_credit_cents`), `rules_version_id`, `exported_at` |
| Статус документов | В `CyBooks` экспортируется `status = sent` для всех документов: платежи фиксируются в бухгалтерской программе, а содержимое экспорта остаётся неизменным и хэш воспроизводим |
| Кредит-ноты | Выгружаются строками с отрицательным `quantity` и положительной ценой; в `Memo` / `reference` указан номер исходного счёта |

### 10.2. `QuickBooks` (`QBO_INVOICE_CSV`)

Точная строка заголовка (16 колонок, взята из образца `QBO_sample_invoice_import_tax..csv`):

```
*InvoiceNo,*Customer,*InvoiceDate,*DueDate,Terms,Location,Memo,Item(Product/Service),ItemDescription,ItemQuantity,ItemRate,*ItemAmount,*ItemTaxCode,ItemTaxAmount,Service Date,Note to customer
```

Колонки со звёздочкой `*` обязательны по контракту образца (`* denotes a mandatory column`). Формат дат — `dd/mm/yyyy`: в образце счёт `04/12/2026` с условием `Net 30` имеет срок `03/01/2027`, что возможно только при порядке «день/месяц/год». Строки-пояснения образца (пустая строка, `All data is for sample purposes only`, `* denotes a mandatory column`, `Keep your tax codes as you will be able to map them later`) в экспорт **не** попадают.

Правило группировки: счёт состоит из нескольких строк подряд; поля шапки (`*Customer`, `*InvoiceDate`, `*DueDate`, `Terms`, `Location`, `Memo`, `Note to customer`) заполняются **только в первой строке** счёта, в последующих строках они пусты; `*InvoiceNo` повторяется в каждой строке.

| # | Колонка | Обяз. | Тип | Источник `DOS:CGM` | Правило |
| :---: | :--- | :---: | :--- | :--- | :--- |
| 1 | `*InvoiceNo` | да | text | `sales_invoices.invoice_number` | В каждой строке счёта |
| 2 | `*Customer` | да | text | `customer_snapshot.display_name` | Только первая строка |
| 3 | `*InvoiceDate` | да | date `dd/mm/yyyy` | `invoice_date` | Только первая строка |
| 4 | `*DueDate` | да | date `dd/mm/yyyy` | `due_date` | Только первая строка |
| 5 | `Terms` | нет | text | `payment_terms` | `DUE_ON_RECEIPT -> Due on receipt`, `NET_15 -> Net 15`, `NET_30 -> Net 30`, `NET_60 -> Net 60`; первая строка |
| 6 | `Location` | нет | text | — | Всегда пусто |
| 7 | `Memo` | нет | text | `memo` | `<project_code> <метка вехи>`; для `ART_11B_REVERSE_CHARGE` добавляется `Reverse charge - Article 11B`; первая строка |
| 8 | `Item(Product/Service)` | нет | text | `item_class` | `INSTALLATION_WORKS -> Installation Works`, `EQUIPMENT_SUPPLY -> Equipment Supply`, `ENGINEERING_SERVICE -> Engineering Service`, `ESTIMATION_FEE -> Estimation Fee`, `EXTRA_WORK -> Extra Work`, `CLIENT_RECOVERY -> Client Recovery`, `COMMERCIAL_ADJUSTMENT -> Commercial Adjustment` |
| 9 | `ItemDescription` | нет | text | `description` | Клиентское описание строки |
| 10 | `ItemQuantity` | нет | decimal | `quantity_milli / 1000` | Отрицательное у `CREDIT_NOTE` |
| 11 | `ItemRate` | нет | decimal(2) | `unit_price_cents` | Цена без НДС |
| 12 | `*ItemAmount` | да | decimal(2) | `net_cents` | Сумма без НДС |
| 13 | `*ItemTaxCode` | да | text | `tax_rule_code` | `STANDARD_CY_19 -> 19%`, `REDUCED_CY_5 -> 5%`, `ART_11B_REVERSE_CHARGE -> Exempt`; сопоставление хранится в `Rules Engine` (`qbo_tax_code_map`), привязка к налоговым ставкам `QuickBooks` выполняется `ACCOUNTANT` один раз после первой загрузки (по указанию образца «keep your tax codes, you will be able to map them later») |
| 14 | `ItemTaxAmount` | нет | decimal(2) | `vat_cents` | Построчный НДС (7.4) |
| 15 | `Service Date` | нет | date `dd/mm/yyyy` | `service_date` | Дата вехи / принятия работ |
| 16 | `Note to customer` | нет | text | `customer_note` | Только первая строка |

#### Пример (счета `DK-2026-0042` и `DK-2026-0043`)

```
*InvoiceNo,*Customer,*InvoiceDate,*DueDate,Terms,Location,Memo,Item(Product/Service),ItemDescription,ItemQuantity,ItemRate,*ItemAmount,*ItemTaxCode,ItemTaxAmount,Service Date,Note to customer
DK-2026-0042,Andreas Charalambous,05/10/2026,20/10/2026,Net 15,,TV01_PRJ MS1 of 3 (40%),Installation Works,TV01_PRJ Milestone 1 of 3 (40%) - Electrical installation works,1,1685.34,1685.34,5%,84.27,05/10/2026,Thank you for choosing DK Elegant Electrics Ltd
DK-2026-0042,,,,,,,Equipment Supply,TV01_PRJ Milestone 1 of 3 (40%) - Equipment supply,1,394.65,394.65,19%,74.98,05/10/2026,
DK-2026-0043,Andreas Charalambous,12/10/2026,27/10/2026,Net 15,,TV01_PRJ VO EW-01,Extra Work,TV01_PRJ Extra work EW-01 - gate cable and automation,1,180.00,180.00,19%,34.20,12/10/2026,
```

### 10.3. `CyBooks` (`CYBOOKS_INVOICE_CSV`)

Точная строка заголовка (`45` колонок, от `invoice_number` до `line_account_code`, взята из `cybooks-invoice-import-template.csv`):

```
invoice_number,customer_name,invoice_date,currency,status,line_description,line_quantity,line_unit_price,line_tax_rule_code,customer_email,customer_vat_id,customer_type,customer_legal_name,customer_account_number,customer_first_name,customer_last_name,customer_phone,customer_website,customer_business_registration_number,customer_note,customer_bank_account_name,customer_iban,customer_swift_code,customer_tic,customer_is_triangular,customer_contact_person_first_name,customer_contact_person_last_name,customer_contact_person_email,customer_billing_street,customer_billing_street_2,customer_billing_city,customer_billing_state,customer_billing_postcode,customer_billing_country,customer_shipping_street,customer_shipping_street_2,customer_shipping_city,customer_shipping_state,customer_shipping_postcode,customer_shipping_country,due_date,reference,oss_supply_type,line_discount,line_account_code
```

Образец содержит только строку заголовка; признаков обязательности нет. Контракт экспорта `DOS:CGM`: `R` — колонка заполняется всегда, `C` — заполняется при условии, `O` — может быть пустой. Одна строка CSV — одна строка счёта; **поля счёта и клиента повторяются в каждой строке** (плоский формат), значения берутся из замороженной `customer_snapshot`. Даты — `YYYY-MM-DD`.

| # | Колонка | Тип | Обяз. | Источник `DOS:CGM` / правило |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `invoice_number` | text | `R` | `sales_invoices.invoice_number` |
| 2 | `customer_name` | text | `R` | `customer_snapshot.display_name` |
| 3 | `invoice_date` | date | `R` | `invoice_date` |
| 4 | `currency` | `ISO 4217` | `R` | Всегда `EUR` |
| 5 | `status` | enum | `R` | Всегда `sent` (раздел 10.1) |
| 6 | `line_description` | text | `R` | `sales_invoice_lines.description` |
| 7 | `line_quantity` | decimal(3) | `R` | `quantity_milli / 1000`; отрицательное у `CREDIT_NOTE` |
| 8 | `line_unit_price` | decimal(2) | `R` | `unit_price_cents` без НДС |
| 9 | `line_tax_rule_code` | enum | `R` | `STANDARD_CY_19`, `REDUCED_CY_5`, `ART_11B_REVERSE_CHARGE` — значения `code_key` передаются как есть; `ACCOUNTANT` один раз связывает их с правилами `CyBooks` |
| 10 | `customer_email` | email | `O` | `email` |
| 11 | `customer_vat_id` | text | `C` | `vat_id`; обязателен при `ART_11B_REVERSE_CHARGE` и для `BUSINESS` с НДС-номером |
| 12 | `customer_type` | enum | `R` | `INDIVIDUAL -> individual`, `BUSINESS -> business` |
| 13 | `customer_legal_name` | text | `C` | `legal_name`; обязателен при `business` |
| 14 | `customer_account_number` | text | `R` | `customer_account_number` |
| 15 | `customer_first_name` | text | `C` | `first_name`; обязателен при `individual` |
| 16 | `customer_last_name` | text | `C` | `last_name`; обязателен при `individual` |
| 17 | `customer_phone` | text | `O` | `phone` (формат `E.164`) |
| 18 | `customer_website` | url | `O` | `website` |
| 19 | `customer_business_registration_number` | text | `O` | `business_registration_number` |
| 20 | `customer_note` | text | `O` | `customer_note` |
| 21 | `customer_bank_account_name` | text | `O` | `bank_account_name` (только `BUSINESS`) |
| 22 | `customer_iban` | `IBAN` | `O` | `iban` (только `BUSINESS`) |
| 23 | `customer_swift_code` | `BIC` | `O` | `swift_code` (только `BUSINESS`) |
| 24 | `customer_tic` | text | `O` | `tic` (кипрский `TIC`) |
| 25 | `customer_is_triangular` | bool | `R` | `is_triangular` -> `true` / `false` |
| 26 | `customer_contact_person_first_name` | text | `O` | `contact_person_first_name` |
| 27 | `customer_contact_person_last_name` | text | `O` | `contact_person_last_name` |
| 28 | `customer_contact_person_email` | email | `O` | `contact_person_email` |
| 29 | `customer_billing_street` | text | `R` | `billing_street` |
| 30 | `customer_billing_street_2` | text | `O` | `billing_street_2` |
| 31 | `customer_billing_city` | text | `R` | `billing_city` |
| 32 | `customer_billing_state` | text | `O` | `billing_state` |
| 33 | `customer_billing_postcode` | text | `R` | `billing_postcode` |
| 34 | `customer_billing_country` | `ISO 3166-1 alpha-2` | `R` | `billing_country` |
| 35 | `customer_shipping_street` | text | `O` | `shipping_street` (адрес объекта) |
| 36 | `customer_shipping_street_2` | text | `O` | `shipping_street_2` |
| 37 | `customer_shipping_city` | text | `O` | `shipping_city` |
| 38 | `customer_shipping_state` | text | `O` | `shipping_state` |
| 39 | `customer_shipping_postcode` | text | `O` | `shipping_postcode` |
| 40 | `customer_shipping_country` | `ISO 3166-1 alpha-2` | `O` | `shipping_country` |
| 41 | `due_date` | date | `R` | `due_date` |
| 42 | `reference` | text | `R` | `<project_code>/<метка вехи>`, например `TV01_PRJ/MS1`; у кредит-ноты — номер исходного счёта |
| 43 | `oss_supply_type` | enum | `O` | Всегда пусто: все продажи — внутренние поставки и монтаж на Кипре |
| 44 | `line_discount` | decimal(2) | `R` | Всегда `0.00`: скидка выражается явной строкой `COMMERCIAL_ADJUSTMENT` (8.8) |
| 45 | `line_account_code` | text | `R` | `sales_invoice_lines.account_code` из `Rules Engine` (`accounting_account_map`): `INSTALLATION_WORKS -> 4000`, `EQUIPMENT_SUPPLY -> 4010`, `ENGINEERING_SERVICE` и `ESTIMATION_FEE -> 4020`, `EXTRA_WORK -> 4030`, `CLIENT_RECOVERY -> 4040`, `COMMERCIAL_ADJUSTMENT -> 4090` |

#### Пример (две строки счёта `DK-2026-0042`)

```
invoice_number,customer_name,invoice_date,currency,status,line_description,line_quantity,line_unit_price,line_tax_rule_code,customer_email,customer_vat_id,customer_type,customer_legal_name,customer_account_number,customer_first_name,customer_last_name,customer_phone,customer_website,customer_business_registration_number,customer_note,customer_bank_account_name,customer_iban,customer_swift_code,customer_tic,customer_is_triangular,customer_contact_person_first_name,customer_contact_person_last_name,customer_contact_person_email,customer_billing_street,customer_billing_street_2,customer_billing_city,customer_billing_state,customer_billing_postcode,customer_billing_country,customer_shipping_street,customer_shipping_street_2,customer_shipping_city,customer_shipping_state,customer_shipping_postcode,customer_shipping_country,due_date,reference,oss_supply_type,line_discount,line_account_code
DK-2026-0042,Andreas Charalambous,2026-10-05,EUR,sent,TV01_PRJ Milestone 1 of 3 (40%) - Electrical installation works,1,1685.34,REDUCED_CY_5,a.charalambous@example.com,,individual,,C-0017,Andreas,Charalambous,+35799123456,,,,,,,,false,,,,12 Pine Hill Road,,Limassol,,4108,CY,12 Pine Hill Road,,Limassol,,4108,CY,2026-10-20,TV01_PRJ/MS1,,0.00,4000
DK-2026-0042,Andreas Charalambous,2026-10-05,EUR,sent,TV01_PRJ Milestone 1 of 3 (40%) - Equipment supply,1,394.65,STANDARD_CY_19,a.charalambous@example.com,,individual,,C-0017,Andreas,Charalambous,+35799123456,,,,,,,,false,,,,12 Pine Hill Road,,Limassol,,4108,CY,12 Pine Hill Road,,Limassol,,4108,CY,2026-10-20,TV01_PRJ/MS1,,0.00,4010
```

### 10.4. Журнал `DOS_JOURNAL_CSV` (зарплаты и закупки)

Заголовок (13 колонок): 

```
journal_no,journal_date,period_key,line_no,account_code,debit,credit,currency,description,source_type,source_ref,project_code,vat_code
```

| # | Колонка | Тип | Правило |
| :---: | :--- | :--- | :--- |
| 1 | `journal_no` | text | `PAY-<period_key>` для зарплат, `PUR-<period_key>` для закупок |
| 2 | `journal_date` | date `YYYY-MM-DD` | Последний день периода |
| 3 | `period_key` | `YYYY-MM` | Период слепка `[CTR-06]` |
| 4 | `line_no` | int | Сквозной номер строки журнала с `1` |
| 5 | `account_code` | text | Из `Rules Engine` (`journal_account_map`) |
| 6 | `debit` | decimal(2) | `>= 0.00` |
| 7 | `credit` | decimal(2) | `>= 0.00`; в строке заполнена ровно одна сторона |
| 8 | `currency` | `ISO 4217` | `EUR` |
| 9 | `description` | text | Тип проводки |
| 10 | `source_type` | enum | `PAYROLL_ENTRY` \| `PURCHASE_ALLOCATION` \| `PURCHASE_VAT` \| `PURCHASE_PAYABLE` |
| 11 | `source_ref` | text | `<payroll_run_id>/<employee_id>` либо `<purchase_invoice_id>/<line_no>/<split_no>` |
| 12 | `project_code` | text | Только `PROJECT_MATERIAL` |
| 13 | `vat_code` | enum | Код НДС строки закупки или пусто |

**Журнал зарплат (`PAYROLL_ENTRY` — `Slip-First` и чистые статутные строки `CyBooks / QuickBooks`).** Источник — входящая часть `[CTR-06]` (`payroll_journal[]`: `payroll_run_id`, `employee_id`, `guaranteed_hourly_pay_cents`, `net_approved_period_bonus_cents`, `gross_cents`, `employer_burden_cents`, где `gross_cents = guaranteed_hourly_pay_cents + net_approved_period_bonus_cents`); период закрыт (`LOCKED` / `PAID` в `Node 3`). Экспорт в `CyBooks / QuickBooks` выводит строго **чистые статутные начисления (`Guaranteed Hourly Pay` + `Net Approved Period Bonus`)** и взносы работодателя (`Employer statutory burden`) — без каких-либо карательных ярлыков, внутренних зачётов переделок, `HELD`-остатков или `bonus_debt`, которые прозрачно расшифрованы сотруднику только в его личной карточке `Мои начисления` (`My Pay`, `00_MASTER_CONTEXT.md` §1.3). Суммы `gross_cents` (`slip_taxable_gross_cents`) и `employer_burden_cents` (`(slip_taxable_gross_cents * employer_burden_bps) / 10000n`, целочисленный `floor`) вычисляются в `Node 3` строго **`Slip-First`** по итоговому месячному расчётному листу сотрудника, поэтому экспорт в `CyBooks / QuickBooks` всегда сходится ровно в `0` центов без промежуточных строк расхождения округления между проектами (внутри `Node 3` доли `1. BWP`, `2. Motivation` и `4. Taxes` разносятся по проектам методом `Largest Remainder`, `03` §3.6). Для каждого сотрудника с положительным бонусом формируются чистые статутные строки брутто (`Guaranteed Hourly Pay` и `Net Approved Period Bonus`, суммарно `Dr 7000` / `Cr 2100` на `gross_cents`) и `Dr 7010` / `Cr 2110` на `employer_burden_cents`. Журнал сбалансирован: $\sum \text{debit} = \sum \text{credit}$ (проверяется `CHECK` на пакете). Ставки, нормы, часы, `HELD`-остатки, `bonus_debt` и комп-профили в слепок и файл не попадают (`[INV-04]`); сотрудник идентифицируется `employee_id`. Строки журнала зарплат читаются только при наличии прав `finance.cybooks.read` и `finance.payroll.read` (`ACCOUNTANT`; `DIRECTOR`).

**Журнал закупок (`PURCHASE_*`, включая `WARRANTY_DLP`).** Источник — `ALLOCATED` накладные периода: по одной проводке на долю аллокации (`Dr 5000` для `PROJECT_MATERIAL`, `Dr 60xx` для `COMPANY_EXPENSE` по категории, `Dr 7950` корпоративный код гарантии `7. Margin` для `WARRANTY_DLP` с аналитическим тегом `POST_PROJECT_WARRANTY_COST`), `Dr 1400` на возвратный входной НДС, `Cr 2200` на `gross`. Для `ART_11B_REVERSE_CHARGE`: `Dr 1400` / `Cr 2300` на `reverse_charge_self_assessed_cents`. У `CREDIT_NOTE` стороны меняются местами, суммы остаются неотрицательными.

#### Пример журнала (`PAY-2026-10`, два сотрудника)

```
journal_no,journal_date,period_key,line_no,account_code,debit,credit,currency,description,source_type,source_ref,project_code,vat_code
PAY-2026-10,2026-10-31,2026-10,1,7000,3650.00,0.00,EUR,Gross pay,PAYROLL_ENTRY,0198c0de-0000-7000-8000-00000000b001/0198c0de-0001-7000-8000-00000000a001,,
PAY-2026-10,2026-10-31,2026-10,2,2100,0.00,3650.00,EUR,Payroll payable,PAYROLL_ENTRY,0198c0de-0000-7000-8000-00000000b001/0198c0de-0001-7000-8000-00000000a001,,
PAY-2026-10,2026-10-31,2026-10,3,7010,438.00,0.00,EUR,Employer statutory burden,PAYROLL_ENTRY,0198c0de-0000-7000-8000-00000000b001/0198c0de-0001-7000-8000-00000000a001,,
PAY-2026-10,2026-10-31,2026-10,4,2110,0.00,438.00,EUR,Statutory contributions payable,PAYROLL_ENTRY,0198c0de-0000-7000-8000-00000000b001/0198c0de-0001-7000-8000-00000000a001,,
PAY-2026-10,2026-10-31,2026-10,5,7000,3120.50,0.00,EUR,Gross pay,PAYROLL_ENTRY,0198c0de-0000-7000-8000-00000000b001/0198c0de-0002-7000-8000-00000000a002,,
PAY-2026-10,2026-10-31,2026-10,6,2100,0.00,3120.50,EUR,Payroll payable,PAYROLL_ENTRY,0198c0de-0000-7000-8000-00000000b001/0198c0de-0002-7000-8000-00000000a002,,
PAY-2026-10,2026-10-31,2026-10,7,7010,374.46,0.00,EUR,Employer statutory burden,PAYROLL_ENTRY,0198c0de-0000-7000-8000-00000000b001/0198c0de-0002-7000-8000-00000000a002,,
PAY-2026-10,2026-10-31,2026-10,8,2110,0.00,374.46,EUR,Statutory contributions payable,PAYROLL_ENTRY,0198c0de-0000-7000-8000-00000000b001/0198c0de-0002-7000-8000-00000000a002,,
```

Итого: `Σ debit = Σ credit = 7 582.96`.

#### Пример журнала закупок (накладная из 4.4: `net €2,381.17`, `STANDARD_CY_19`, НДС `€452.42`, `gross €2,833.59`)

```
journal_no,journal_date,period_key,line_no,account_code,debit,credit,currency,description,source_type,source_ref,project_code,vat_code
PUR-2026-10,2026-10-31,2026-10,1,5000,1428.70,0.00,EUR,Project material,PURCHASE_ALLOCATION,0198c0de-0003-7000-8000-00000000c001/1/1,TV01_PRJ,STANDARD_CY_19
PUR-2026-10,2026-10-31,2026-10,2,5000,714.35,0.00,EUR,Project material,PURCHASE_ALLOCATION,0198c0de-0003-7000-8000-00000000c001/1/2,TV02_PRJ,STANDARD_CY_19
PUR-2026-10,2026-10-31,2026-10,3,6020,238.12,0.00,EUR,Tools and consumables,PURCHASE_ALLOCATION,0198c0de-0003-7000-8000-00000000c001/1/3,,STANDARD_CY_19
PUR-2026-10,2026-10-31,2026-10,4,1400,452.42,0.00,EUR,Input VAT,PURCHASE_VAT,0198c0de-0003-7000-8000-00000000c001/1,,STANDARD_CY_19
PUR-2026-10,2026-10-31,2026-10,5,2200,0.00,2833.59,EUR,Trade payables,PURCHASE_PAYABLE,0198c0de-0003-7000-8000-00000000c001,,STANDARD_CY_19
```

Проверка НДС: `238117 * 1900 / 10000 = 45242.23 -> 45 242`.

### 10.5. `external_accounting_hash` и идемпотентность

**Канонизация строки:** каждая ячейка → `NFC`, переводы строк → пробел, `trim`; ячейки соединяются символом `U+001F`. **Канонизация набора:** `formatId` + `U+001D` + строки (по возрастанию `doc_ref`, затем `line_no`), соединённые символом `U+001E`. `external_accounting_hash = SHA-256(UTF-8(набор))` в нижнем регистре `hex`. В хэш **не** входят `export_batch_id`, время и пользователи.

```ts
// @contract [CTR-03] [CTR-06]
import { createHash } from 'node:crypto';
export interface ExportRow { docRef: string; lineNo: number; cells: readonly string[] }
export const canonicalCell = (v: string): string => v.normalize('NFC').replace(/\r\n|\r|\n/g, ' ').trim();
export const canonicalRow = (cells: readonly string[]): string => cells.map(canonicalCell).join('\u001F');
export function externalAccountingHash(formatId: string, rows: readonly ExportRow[]): string {
  const sorted = [...rows].sort((a, b) => (a.docRef < b.docRef ? -1 : a.docRef > b.docRef ? 1 : a.lineNo - b.lineNo));
  const body = sorted.map((r) => canonicalRow(r.cells)).join('\u001E');
  return createHash('sha256').update(`${formatId}\u001D${body}`, 'utf8').digest('hex');
}
```

**Правила идемпотентности:**

1. Пакет собирается детерминированно из неизменяемых документов; повторный запуск на том же наборе даёт идентичные строки и тот же `external_accounting_hash`.
2. Если активный пакет (`EXPORTED` или `ACKNOWLEDGED`) с тем же `(organization_id, format, external_accounting_hash)` существует, запрос возвращает его (`ALREADY_EXPORTED`) и новый пакет не создаётся (уникальный индекс).
3. Документ, входящий в активный пакет того же формата, не попадает в новую выборку (триггер `n4_assert_no_double_export`).
4. `VOIDED` пакет освобождает документы; повторный экспорт создаёт новый `export_batch_id` с тем же хэшем набора.
5. Каждая строка `accounting_export_lines` хранит `row_sha256`; пакет хранит `total_*_cents` и `row_count` для сверки после импорта.
6. Исправление выпущенного документа — `CREDIT_NOTE` + новый счёт, которые попадают в следующий пакет; изменить уже экспортированные строки нельзя.

### 10.6. FSM `accounting_export_batches.status`

```
   +-------+   export()    +----------+  acknowledge()  +--------------+
   | DRAFT | ------------> | EXPORTED | --------------> | ACKNOWLEDGED |
   +---+---+               +----+-----+                 +--------------+
       |                        |
       | void()                 | void()
       v                        v
   +--------+              +--------+
   | VOIDED |              | VOIDED |
   +--------+              +--------+
```

| From | Event | Guard | To | Actor | Side effect |
| :--- | :--- | :--- | :--- | :--- | :--- |
| — | `create` | выборка непуста; все документы в допустимом статусе | `DRAFT` | `ACCOUNTANT` | Строки `accounting_export_lines` собираются; редактирование состава допустимо |
| `DRAFT` | `export` | `external_accounting_hash` вычислен; `total_*` сходятся с строками; журнал сбалансирован; нет двойного экспорта | `EXPORTED` | `ACCOUNTANT` | Пакет и строки замораживаются; `sales_invoices.last_export_batch_id`, `external_accounting_hash` проставляются |
| `EXPORTED` | `acknowledge` | `ACCOUNTANT` ввёл `external_batch_ref` и подтвердил совпадение контрольных сумм | `ACKNOWLEDGED` | `ACCOUNTANT` | `acknowledged_at`, `acknowledged_by` |
| `DRAFT`, `EXPORTED` | `void` | `reason` обязателен | `VOIDED` | `ACCOUNTANT` | Документы освобождены для нового пакета |

`ACKNOWLEDGED` и `VOIDED` — терминальные. `DIRECTOR` читает пакеты (`finance.cybooks.read`), но не изменяет.

---

## 11. PostgreSQL DDL `Node 4`

Фрагмент входит в единую базовую миграцию `supabase/migrations/0001_initial_schema.sql`. Таблицы `Node 4`: `customers`, `suppliers`, `purchase_invoices`, `purchase_invoice_lines`, `purchase_allocations`, `supplier_price_baselines`, `price_drift_alerts`, `roughin_basket_benchmarks`, `billing_plans`, `billing_milestones`, `sales_invoice_counters`, `sales_invoices`, `sales_invoice_lines`, `sales_invoice_payments`, `accounting_export_batches`, `accounting_export_lines`, `node4_snapshots` (`[CTR-03]`..`[CTR-06]`), `node4_audit_log`. Внешние ключи ведут только на `organizations`, `employees`, `projects` и внутри `Node 4`; ссылки на `rules_versions`, `payroll_runs`, задачи и ваучеры других узлов — `uuid` без `FOREIGN KEY`.

### 11.1. Перечисления и вспомогательные функции

```sql
-- @invariant [INV-01] [INV-03]
-- Shared ENUM cy_vat_code declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM signal_severity declared in 00_MASTER_CONTEXT §4.3
create type public.n4_customer_type     as enum ('INDIVIDUAL','BUSINESS');
create type public.n4_payment_terms     as enum ('DUE_ON_RECEIPT','NET_15','NET_30','NET_60');
create type public.n4_purchase_kind     as enum ('INVOICE','CREDIT_NOTE');
create type public.n4_purchase_status   as enum ('INGESTED','PENDING_APPROVAL','APPROVED','ALLOCATED','POSTED','REJECTED','VOIDED');
create type public.n4_ingestion_source  as enum ('SPARKRECEIPT_OCR','SPARKRECEIPT_CSV','MANUAL_ENTRY');
create type public.n4_alloc_kind        as enum ('PROJECT_MATERIAL','COMPANY_EXPENSE','WARRANTY_DLP');
create type public.n4_expense_category  as enum ('FUEL_VEHICLES','TOOLS_CONSUMABLES','OFFICE_SOFTWARE','RENT_UTILITIES','ACCOUNTING_SERVICES','PRESALES_OVERHEAD','OTHER_OVERHEAD');
create type public.n4_baseline_source   as enum ('LAST_APPROVED_PURCHASE','DIRECTOR_SET','DRIFT_ACCEPTED');
create type public.n4_drift_status      as enum ('OPEN','ACKNOWLEDGED','BASELINE_ACCEPTED','DISMISSED');
create type public.n4_plan_status       as enum ('ACTIVE','SUPERSEDED','CLOSED');
create type public.n4_milestone_code    as enum ('MS1_START','MS2_MID','MS3_HANDOVER');
create type public.n4_milestone_status  as enum ('PLANNED','ELIGIBLE','INVOICED','WAIVED','SUPERSEDED');
create type public.n4_sales_kind        as enum ('MILESTONE','ESTIMATION_FEE','EXTRA_WORK','CLIENT_RECOVERY','CREDIT_NOTE');
create type public.n4_sales_status      as enum ('DRAFT','ISSUED','PARTIALLY_PAID','PAID','CREDITED','DISCARDED');
create type public.n4_item_class        as enum ('INSTALLATION_WORKS','EQUIPMENT_SUPPLY','ENGINEERING_SERVICE','ESTIMATION_FEE','EXTRA_WORK','CLIENT_RECOVERY','COMMERCIAL_ADJUSTMENT');
create type public.n4_payment_method    as enum ('BANK_TRANSFER','CARD','CASH','CHEQUE');
create type public.n4_export_format     as enum ('QBO_INVOICE_CSV','CYBOOKS_INVOICE_CSV','DOS_JOURNAL_CSV');
create type public.n4_export_status     as enum ('DRAFT','EXPORTED','ACKNOWLEDGED','VOIDED');
create type public.n4_snapshot_direction as enum ('INBOUND','OUTBOUND');

-- Деление с округлением половины от нуля: единственное правило округления Node 4 (раздел 7.4)
create or replace function public.n4_round_div_half_away(n bigint, d bigint) returns bigint
language sql immutable parallel safe as $$
  select case when d = 0 then null::bigint
              else (case when (n < 0) <> (d < 0) then -1 else 1 end)::bigint * ((abs(n) + abs(d) / 2) / abs(d)) end
$$;
```

### 11.2. Идентичность: слепки, клиенты, поставщики

```sql
-- @invariant [INV-02] [INV-03]  (CTR-03 / CTR-04 / CTR-05 / CTR-06, неизменяемый слепок)
create table public.node4_snapshots (
  id                       uuid primary key default public.gen_uuid_v7(),
  organization_id          uuid not null references public.organizations(id),
  contract_id              text not null check (contract_id in ('CTR-03','CTR-04','CTR-05','CTR-06')),
  direction                public.n4_snapshot_direction not null,
  snapshot_schema_version  integer not null check (snapshot_schema_version >= 1),
  rules_version_id         uuid not null,                       -- ссылка по id, без FK (Rules Engine)
  project_id               uuid references public.projects(id),
  period_key               text check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  source_snapshot_id       uuid,                                -- исходный слепок отправителя (CTR-04 / CTR-05 проекции)
  source_payload_hash      text check (source_payload_hash ~ '^[0-9a-f]{64}$'),
  supersedes_snapshot_id   uuid references public.node4_snapshots(id),
  payload_hash             text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  payload                  jsonb not null,
  created_at               timestamptz not null default now(),
  check ((contract_id in ('CTR-03','CTR-04','CTR-05') and direction = 'INBOUND' and project_id is not null)
      or (contract_id = 'CTR-06' and period_key is not null))
);
create unique index ux_node4_snapshots_dedupe on public.node4_snapshots
  (organization_id, contract_id, direction, coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(period_key, ''), payload_hash);

-- @invariant [INV-02] [INV-04]
create table public.customers (
  id                                  uuid primary key default public.gen_uuid_v7(),
  organization_id                     uuid not null references public.organizations(id),
  customer_account_number             text not null,
  customer_type                       public.n4_customer_type not null,
  display_name                        text not null,
  legal_name                          text,
  first_name                          text,
  last_name                           text,
  email                               text,
  phone                               text,
  website                             text,
  vat_id                              text check (vat_id is null or vat_id ~ '^[A-Z]{2}[A-Z0-9]{8,12}$'),
  business_registration_number        text,
  tic                                 text,
  is_triangular                       boolean not null default false,
  contact_person_first_name           text,
  contact_person_last_name            text,
  contact_person_email                text,
  billing_street text, billing_street_2 text, billing_city text, billing_state text, billing_postcode text,
  billing_country                     char(2) not null default 'CY',
  shipping_street text, shipping_street_2 text, shipping_city text, shipping_state text, shipping_postcode text,
  shipping_country                    char(2),
  bank_account_name text, iban text, swift_code text,
  customer_note                       text,
  payment_terms                       public.n4_payment_terms not null default 'NET_15',
  reduced_rate_evidence_ref           text,
  archived_at                         timestamptz,
  erasure_requested_at                timestamptz,
  created_at                          timestamptz not null default now(),
  row_version                         bigint not null default 1,
  unique (organization_id, customer_account_number),
  check (customer_type <> 'BUSINESS'   or legal_name is not null),
  check (customer_type <> 'INDIVIDUAL' or (first_name is not null and last_name is not null)),
  check (customer_type = 'BUSINESS' or (iban is null and swift_code is null and bank_account_name is null))
);
create unique index ux_customers_display_name on public.customers (organization_id, lower(display_name));

-- @invariant [INV-02] [INV-04]
create table public.suppliers (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references public.organizations(id),
  display_name     text not null,
  legal_name       text not null,
  vat_id           text check (vat_id is null or vat_id ~ '^[A-Z]{2}[A-Z0-9]{8,12}$'),
  vat_registered   boolean not null default true,
  is_subcontractor boolean not null default false,
  country          char(2) not null default 'CY',
  email text, phone text, iban text,
  payment_terms    public.n4_payment_terms not null default 'NET_30',
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  row_version      bigint not null default 1,
  check (not vat_registered or vat_id is not null)
);
create unique index ux_suppliers_vat  on public.suppliers (organization_id, vat_id) where vat_id is not null;
create unique index ux_suppliers_name on public.suppliers (organization_id, lower(display_name));
```

### 11.3. Закупки, аллокации, `Price Drift`

```sql
-- @invariant [INV-01] [INV-03] [INV-06]
create table public.purchase_invoices (
  id                    uuid primary key default public.gen_uuid_v7(),
  organization_id       uuid not null references public.organizations(id),
  supplier_id           uuid not null references public.suppliers(id),
  invoice_kind          public.n4_purchase_kind not null default 'INVOICE',
  status                public.n4_purchase_status not null default 'INGESTED',
  ingestion_source      public.n4_ingestion_source not null,
  supplier_invoice_no   text not null,
  invoice_date          date not null,
  period_key            text not null check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  currency              char(3) not null default 'EUR' check (currency = 'EUR'),
  rules_version_id      uuid not null,
  source_file_ref       text,                                              -- R2: org/{org_id}/procurement/...
  source_file_sha256    text check (source_file_sha256 ~ '^[0-9a-f]{64}$'),
  ai_extraction         jsonb,                                             -- предложения OCR (PENDING_APPROVAL), не читаются расчётным кодом
  extraction_engine     text,
  net_cents             bigint not null default 0,
  vat_cents             bigint not null default 0,
  gross_cents           bigint not null default 0,
  corrects_invoice_id   uuid references public.purchase_invoices(id),
  approval_note         text,
  approved_by           uuid references public.employees(id),
  approved_at           timestamptz,
  posted_snapshot_id    uuid references public.node4_snapshots(id),
  created_by            uuid references public.employees(id),
  created_at            timestamptz not null default now(),
  row_version           bigint not null default 1,
  unique (organization_id, supplier_id, supplier_invoice_no, invoice_kind),
  check (gross_cents = net_cents + vat_cents),
  check ((invoice_kind = 'INVOICE' and net_cents >= 0 and vat_cents >= 0)
      or (invoice_kind = 'CREDIT_NOTE' and net_cents <= 0 and vat_cents <= 0)),
  check (status in ('INGESTED','PENDING_APPROVAL','REJECTED')
      or (approved_by is not null and approved_at is not null and nullif(btrim(approval_note), '') is not null)),
  check (status <> 'POSTED' or posted_snapshot_id is not null)
);
create unique index ux_purchase_invoices_file on public.purchase_invoices (organization_id, source_file_sha256)
  where source_file_sha256 is not null and status <> 'REJECTED';

-- @invariant [INV-01] [INV-06]
create table public.purchase_invoice_lines (
  id                                  uuid primary key default public.gen_uuid_v7(),
  organization_id                     uuid not null references public.organizations(id),
  purchase_invoice_id                 uuid not null references public.purchase_invoices(id),
  line_no                             integer not null check (line_no > 0),
  sku_code                            text,
  description                         text not null,
  quantity_milli                      bigint not null check (quantity_milli <> 0),
  net_cents                           bigint not null,
  vat_code                            public.cy_vat_code,
  vat_bps                             integer not null default 0 check (vat_bps between 0 and 10000),
  vat_cents                           bigint not null default 0,
  vat_recoverable                     boolean not null default true,
  reverse_charge_self_assessed_cents  bigint not null default 0,
  cost_basis_cents                    bigint generated always as
      (net_cents + case when vat_recoverable then 0 else vat_cents + reverse_charge_self_assessed_cents end) stored,
  corrects_line_id                    uuid references public.purchase_invoice_lines(id),
  is_ai_suggested                     boolean not null default false,
  ocr_confidence_bps                  integer check (ocr_confidence_bps between 0 and 10000),
  created_at                          timestamptz not null default now(),
  row_version                         bigint not null default 1,
  unique (purchase_invoice_id, line_no),
  check (abs(vat_cents - public.n4_round_div_half_away(net_cents * vat_bps, 10000)) <= 1),
  check (vat_code is distinct from 'ART_11B_REVERSE_CHARGE' or (vat_bps = 0 and vat_cents = 0)),
  check (vat_code is not null or (vat_bps = 0 and vat_cents = 0)),
  check (reverse_charge_self_assessed_cents = 0 or coalesce(vat_code = 'ART_11B_REVERSE_CHARGE', false))
);

-- @invariant [INV-01] [INV-08]  (0. Materials / 6. Company Expenses / 7. Margin WARRANTY_DLP)
create table public.purchase_allocations (
  id                        uuid primary key default public.gen_uuid_v7(),
  organization_id           uuid not null references public.organizations(id),
  purchase_invoice_id       uuid not null references public.purchase_invoices(id),
  purchase_invoice_line_id  uuid not null references public.purchase_invoice_lines(id),
  split_no                  integer not null check (split_no > 0),
  alloc_kind                public.n4_alloc_kind not null,
  project_id                uuid references public.projects(id),
  origin_project_id         uuid references public.projects(id),         -- read-only аналитика POST_PROJECT_WARRANTY_COST для WARRANTY_DLP
  is_roughin_basket         boolean not null default false,
  expense_category          public.n4_expense_category,
  amount_cents              bigint not null check (amount_cents <> 0),
  share_bps                 integer check (share_bps between 1 and 10000),
  pocket_code               text generated always as
      (case alloc_kind
         when 'PROJECT_MATERIAL' then 'POCKET_0_MATERIALS'
         when 'WARRANTY_DLP'     then 'POCKET_7_MARGIN'
         else 'POCKET_6_COMPANY_EXPENSES'
       end) stored,
  created_by                uuid references public.employees(id),
  created_at                timestamptz not null default now(),
  row_version               bigint not null default 1,
  unique (purchase_invoice_line_id, split_no),
  check ((alloc_kind = 'PROJECT_MATERIAL') = (project_id is not null)),
  check ((alloc_kind = 'WARRANTY_DLP')     = (origin_project_id is not null)),
  check ((alloc_kind = 'COMPANY_EXPENSE')  = (expense_category is not null))
);
create unique index ux_purchase_alloc_project on public.purchase_allocations (purchase_invoice_line_id, project_id)
  where alloc_kind = 'PROJECT_MATERIAL';
create unique index ux_purchase_alloc_warranty on public.purchase_allocations (purchase_invoice_line_id, origin_project_id)
  where alloc_kind = 'WARRANTY_DLP';
create unique index ux_purchase_alloc_expense on public.purchase_allocations (purchase_invoice_line_id, expense_category)
  where alloc_kind = 'COMPANY_EXPENSE';

-- @invariant [INV-01] [INV-03]  (эталон цен: версии только добавляются)
create table public.supplier_price_baselines (
  id                        uuid primary key default public.gen_uuid_v7(),
  organization_id           uuid not null references public.organizations(id),
  supplier_id               uuid not null references public.suppliers(id),
  sku_code                  text not null,
  baseline_unit_cost_cents  bigint not null check (baseline_unit_cost_cents > 0),
  source                    public.n4_baseline_source not null,
  source_line_id            uuid references public.purchase_invoice_lines(id),
  effective_from            timestamptz not null default now(),
  set_by                    uuid references public.employees(id),
  created_at                timestamptz not null default now()
);
create index ix_baselines_lookup on public.supplier_price_baselines (organization_id, supplier_id, sku_code, effective_from desc);

-- @invariant [INV-01] [INV-03] [INV-06]
create table public.price_drift_alerts (
  id                        uuid primary key default public.gen_uuid_v7(),
  organization_id           uuid not null references public.organizations(id),
  purchase_invoice_line_id  uuid not null unique references public.purchase_invoice_lines(id),
  supplier_id               uuid not null references public.suppliers(id),
  sku_code                  text not null,
  baseline_id               uuid not null references public.supplier_price_baselines(id),
  baseline_unit_cost_cents  bigint not null check (baseline_unit_cost_cents > 0),
  observed_net_cents        bigint not null check (observed_net_cents > 0),
  observed_quantity_milli   bigint not null check (observed_quantity_milli > 0),
  price_drift_bps           integer not null check (price_drift_bps between -10000 and 1000000),
  threshold_bps             integer not null check (threshold_bps > 0),
  rules_version_id          uuid not null,
  direction                 text generated always as (case when price_drift_bps >= 0 then 'INCREASE' else 'DECREASE' end) stored,
  status                    public.n4_drift_status not null default 'OPEN',
  resolved_by               uuid references public.employees(id),
  resolved_at               timestamptz,
  resolution_reason         text,
  director_notified_at      timestamptz,
  created_at                timestamptz not null default now(),
  row_version               bigint not null default 1,
  check (abs(price_drift_bps) >= threshold_bps),
  check (status in ('OPEN','ACKNOWLEDGED')
      or (resolved_by is not null and resolved_at is not null and nullif(btrim(resolution_reason), '') is not null))
);

-- @invariant [INV-01] [INV-02] — контроль нормализованной черновой корзины всего проекта (Project A vs Project A1, §5.6)
create table public.roughin_basket_benchmarks (
  id                                uuid primary key default public.gen_uuid_v7(),
  organization_id                   uuid not null references public.organizations(id),
  project_id                        uuid not null references public.projects(id),
  comparator_project_id             uuid references public.projects(id),
  actual_sparkreceipt_roughin_cents bigint not null check (actual_sparkreceipt_roughin_cents >= 0),
  graph_expected_roughin_cents      bigint not null check (graph_expected_roughin_cents > 0),
  roughin_basket_ratio_bps          integer generated always as
      (((actual_sparkreceipt_roughin_cents * 10000) / graph_expected_roughin_cents)::integer) stored,
  comparator_ratio_bps              integer check (comparator_ratio_bps is null or comparator_ratio_bps > 0),
  threshold_bps                     integer not null check (threshold_bps > 0),
  rules_version_id                  uuid not null,
  drift_alert_active                boolean not null default false,
  severity                          public.signal_severity not null default 'SILENT_LEDGER_TAG',
  status                            public.n4_drift_status not null default 'OPEN',
  resolved_by                       uuid references public.employees(id),
  resolved_at                       timestamptz,
  resolution_reason                 text,
  created_at                        timestamptz not null default now(),
  row_version                       bigint not null default 1,
  check (comparator_project_id is null or comparator_project_id <> project_id),
  check (not drift_alert_active or severity = 'DECISION_SIGNAL')
);
create index ix_roughin_baskets_project on public.roughin_basket_benchmarks (organization_id, project_id, created_at desc);
```

### 11.4. Биллинг, счета клиентам, платежи

```sql
-- @invariant [INV-01] [INV-03]  ([CTR-03] -> план вех)
create table public.billing_plans (
  id                      uuid primary key default public.gen_uuid_v7(),
  organization_id         uuid not null references public.organizations(id),
  project_id              uuid not null references public.projects(id),
  project_code            text not null,
  customer_id             uuid not null references public.customers(id),
  billing_snapshot_id     uuid not null references public.node4_snapshots(id),
  supersedes_plan_id      uuid references public.billing_plans(id),
  line_class_map          jsonb not null default '{}'::jsonb,       -- line_id -> item_class (назначает человек)
  group_totals            jsonb not null,                            -- group_key -> net_cents до корректировки
  adjustment_by_group     jsonb not null default '{}'::jsonb,        -- group_key -> signed cents
  adjustment_reason       text,
  status                  public.n4_plan_status not null default 'ACTIVE',
  created_by              uuid references public.employees(id),
  created_at              timestamptz not null default now(),
  row_version             bigint not null default 1,
  unique (billing_snapshot_id)
);

-- @invariant [INV-01] [INV-03]
create table public.billing_milestones (
  id                    uuid primary key default public.gen_uuid_v7(),
  organization_id       uuid not null references public.organizations(id),
  plan_id               uuid not null references public.billing_plans(id),
  project_id            uuid not null references public.projects(id),
  seq                   smallint not null check (seq between 1 and 3),
  milestone_code        public.n4_milestone_code not null,
  bps                   integer not null check (bps > 0 and bps <= 10000),
  trigger_code          text not null check (trigger_code in ('CONTRACT_SIGNED_START_CONFIRMED','STAGES_1_TO_3_ACCEPTED','ALL_STAGES_ACCEPTED_EAC')),
  status                public.n4_milestone_status not null default 'PLANNED',
  trigger_snapshot_id   uuid references public.node4_snapshots(id),
  triggered_at          timestamptz,
  waived_reason         text,
  created_at            timestamptz not null default now(),
  row_version           bigint not null default 1,
  unique (plan_id, seq),
  check ((seq = 1 and milestone_code = 'MS1_START') or (seq = 2 and milestone_code = 'MS2_MID') or (seq = 3 and milestone_code = 'MS3_HANDOVER')),
  check (status <> 'ELIGIBLE' or triggered_at is not null),
  check (status <> 'WAIVED'   or nullif(btrim(waived_reason), '') is not null)
);

create table public.sales_invoice_counters (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references public.organizations(id),
  series           text not null,
  fiscal_year      integer not null,
  last_number      bigint not null default 0 check (last_number >= 0),
  created_at       timestamptz not null default now(),
  row_version      bigint not null default 1,
  unique (organization_id, series, fiscal_year)
);

-- @invariant [INV-01] [INV-03] [INV-04]
create table public.sales_invoices (
  id                        uuid primary key default public.gen_uuid_v7(),
  organization_id           uuid not null references public.organizations(id),
  kind                      public.n4_sales_kind not null,
  status                    public.n4_sales_status not null default 'DRAFT',
  invoice_number            text,
  customer_id               uuid not null references public.customers(id),
  customer_snapshot         jsonb not null default '{}'::jsonb,
  project_id                uuid not null references public.projects(id),
  project_code              text not null,
  plan_id                   uuid references public.billing_plans(id),
  milestone_id              uuid unique references public.billing_milestones(id),
  billing_snapshot_id       uuid references public.node4_snapshots(id),
  source_ref                text,                                    -- vo_id / defect_id / estimation fee marker
  corrects_invoice_id       uuid references public.sales_invoices(id),
  rules_version_id          uuid not null,
  currency                  char(3) not null default 'EUR' check (currency = 'EUR'),
  invoice_date              date not null,
  due_date                  date not null,
  payment_terms             public.n4_payment_terms not null,
  service_date              date,
  memo                      text,
  customer_note             text,
  net_cents                 bigint not null default 0,
  vat_cents                 bigint not null default 0,
  gross_cents               bigint not null default 0,
  paid_cents                bigint not null default 0 check (paid_cents >= 0),
  credited_cents            bigint not null default 0 check (credited_cents >= 0),
  reverse_charge_statement  boolean not null default false,
  has_client_supplied       boolean not null default false,
  issued_at                 timestamptz,
  issued_by                 uuid references public.employees(id),
  paid_at                   timestamptz,
  last_export_batch_id      uuid,
  external_accounting_hash  text check (external_accounting_hash ~ '^[0-9a-f]{64}$'),
  created_by                uuid references public.employees(id),
  created_at                timestamptz not null default now(),
  row_version               bigint not null default 1,
  unique (organization_id, invoice_number),
  unique (id, kind),
  check (due_date >= invoice_date),
  check (gross_cents = net_cents + vat_cents),
  check ((kind = 'CREDIT_NOTE') = (corrects_invoice_id is not null)),
  check ((kind = 'CREDIT_NOTE' and gross_cents <= 0) or (kind <> 'CREDIT_NOTE' and gross_cents >= 0)),
  check (kind = 'CREDIT_NOTE' or paid_cents + credited_cents <= gross_cents),
  check (status in ('DRAFT','DISCARDED') or (invoice_number is not null and issued_at is not null and customer_snapshot <> '{}'::jsonb)),
  check (kind <> 'MILESTONE' or milestone_id is not null or status in ('DRAFT','DISCARDED'))
);

-- @invariant [INV-01] [INV-03]
create table public.sales_invoice_lines (
  id                 uuid primary key default public.gen_uuid_v7(),
  organization_id    uuid not null references public.organizations(id),
  invoice_id         uuid not null,
  invoice_kind       public.n4_sales_kind not null,
  line_no            integer not null check (line_no > 0),
  item_class         public.n4_item_class not null,
  billing_group_key  text,
  sku_code           text,
  source_line_id     uuid,                                            -- line_id снимка / vo_id / defect_id
  description        text not null,
  quantity_milli     bigint not null check (quantity_milli <> 0),
  unit_price_cents   bigint not null,
  net_cents          bigint not null,
  vat_code           public.cy_vat_code not null,
  vat_bps            integer not null check (vat_bps between 0 and 10000),
  vat_cents          bigint not null,
  account_code       text not null,
  service_date       date,
  created_at         timestamptz not null default now(),
  row_version        bigint not null default 1,
  foreign key (invoice_id, invoice_kind) references public.sales_invoices(id, kind),
  unique (invoice_id, line_no),
  check (net_cents = public.n4_round_div_half_away(quantity_milli * unit_price_cents, 1000)),
  check (vat_cents = public.n4_round_div_half_away(net_cents * vat_bps, 10000)),
  check (vat_code <> 'ART_11B_REVERSE_CHARGE' or (vat_bps = 0 and vat_cents = 0)),
  check ((case when item_class = 'COMMERCIAL_ADJUSTMENT' then -1 else 1 end)
       * (case when invoice_kind = 'CREDIT_NOTE' then -1 else 1 end) * net_cents > 0),
  check (invoice_kind = 'CREDIT_NOTE' or (invoice_kind = 'ESTIMATION_FEE') = (item_class = 'ESTIMATION_FEE')),
  check (invoice_kind = 'CREDIT_NOTE' or (invoice_kind = 'EXTRA_WORK')      = (item_class = 'EXTRA_WORK')),
  check (invoice_kind = 'CREDIT_NOTE' or (invoice_kind = 'CLIENT_RECOVERY') = (item_class = 'CLIENT_RECOVERY'))
);

-- @invariant [INV-01] [INV-03]  (append-only)
create table public.sales_invoice_payments (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references public.organizations(id),
  invoice_id       uuid not null references public.sales_invoices(id),
  amount_cents     bigint not null check (amount_cents > 0),
  paid_on          date not null,
  method           public.n4_payment_method not null,
  bank_reference   text,
  recorded_by      uuid not null references public.employees(id),
  created_at       timestamptz not null default now()
);
```

### 11.5. Пакеты экспорта и аудит

```sql
-- @invariant [INV-01] [INV-03]  (export_batch_id = accounting_export_batches.id)
create table public.accounting_export_batches (
  id                        uuid primary key default public.gen_uuid_v7(),
  organization_id           uuid not null references public.organizations(id),
  format                    public.n4_export_format not null,
  status                    public.n4_export_status not null default 'DRAFT',
  period_key                text check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  rules_version_id          uuid not null,
  row_count                 integer not null default 0 check (row_count >= 0),
  doc_count                 integer not null default 0 check (doc_count >= 0),
  total_net_cents           bigint not null default 0,
  total_vat_cents           bigint not null default 0,
  total_gross_cents         bigint not null default 0,
  total_debit_cents         bigint not null default 0,
  total_credit_cents        bigint not null default 0,
  external_accounting_hash  text check (external_accounting_hash ~ '^[0-9a-f]{64}$'),
  file_name                 text,
  file_sha256               text check (file_sha256 ~ '^[0-9a-f]{64}$'),
  exported_at               timestamptz,
  exported_by               uuid references public.employees(id),
  acknowledged_at           timestamptz,
  acknowledged_by           uuid references public.employees(id),
  external_batch_ref        text,
  void_reason               text,
  voided_at                 timestamptz,
  voided_by                 uuid references public.employees(id),
  created_by                uuid references public.employees(id),
  created_at                timestamptz not null default now(),
  row_version               bigint not null default 1,
  unique (id, format),
  check (status = 'DRAFT' or status = 'VOIDED' or (external_accounting_hash is not null and exported_at is not null)),
  check (status <> 'ACKNOWLEDGED' or (acknowledged_at is not null and nullif(btrim(external_batch_ref), '') is not null)),
  check (status <> 'VOIDED' or nullif(btrim(void_reason), '') is not null),
  check (format <> 'DOS_JOURNAL_CSV' or status in ('DRAFT','VOIDED') or total_debit_cents = total_credit_cents)
);
create unique index ux_export_batches_idempotent on public.accounting_export_batches (organization_id, format, external_accounting_hash)
  where status in ('EXPORTED','ACKNOWLEDGED');
alter table public.sales_invoices add constraint fk_sales_invoices_export_batch
  foreign key (last_export_batch_id) references public.accounting_export_batches(id);

create table public.accounting_export_lines (
  id                uuid primary key default public.gen_uuid_v7(),
  organization_id   uuid not null references public.organizations(id),
  export_batch_id   uuid not null,
  format            public.n4_export_format not null,
  data_class        text not null check (data_class in ('SALES','PAYROLL','PURCHASES')),
  row_no            integer not null check (row_no > 0),
  doc_ref           text not null,
  line_no           integer not null check (line_no > 0),
  source_table      text not null,
  source_id         uuid,
  cells             text[] not null,
  row_sha256        text not null check (row_sha256 ~ '^[0-9a-f]{64}$'),
  created_at        timestamptz not null default now(),
  foreign key (export_batch_id, format) references public.accounting_export_batches(id, format),
  unique (export_batch_id, row_no),
  check (array_length(cells, 1) = case format when 'QBO_INVOICE_CSV' then 16 when 'CYBOOKS_INVOICE_CSV' then 45 else 13 end),
  check ((format = 'DOS_JOURNAL_CSV') = (data_class in ('PAYROLL','PURCHASES')))
);

-- @invariant [INV-03] [INV-06]  (append-only аудит переходов; запись делает триггер)
create table public.node4_audit_log (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references public.organizations(id),
  entity_table     text not null,
  entity_id        uuid not null,
  from_status      text,
  to_status        text not null,
  actor_id         uuid references public.employees(id),
  reason           text,
  created_at       timestamptz not null default now()
);
```

### 11.6. Триггеры: заморозка, переходы, аудит, проверки

```sql
-- @invariant [INV-03]  Историческая заморозка: общие функции
create or replace function public.n4_forbid_mutation() returns trigger language plpgsql as $$
begin raise exception 'AppendOnlyError: % is append-only', tg_table_name using errcode = 'P0001'; end $$;

create or replace function public.n4_freeze_columns() returns trigger language plpgsql
set search_path = public, pg_temp as $$
declare v_mutable text[] := coalesce(string_to_array(tg_argv[0], ','), '{}');
begin
  if tg_op = 'DELETE' or (to_jsonb(old) - v_mutable) is distinct from (to_jsonb(new) - v_mutable) then
    raise exception 'HistoricalFreezeError: % row % is frozen', tg_table_name, old.id using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Строки-потомки редактируются только пока родитель в разрешённом статусе (argv: родитель, колонка FK, статусы; OLD + NEW + запрет смены родителя)
create or replace function public.n4_lines_parent_guard() returns trigger language plpgsql
set search_path = '' as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_allowed text[] := pg_catalog.string_to_array(tg_argv[2], ',');
  v_status text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old := pg_catalog.to_jsonb(old);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new := pg_catalog.to_jsonb(new);
  end if;
  if tg_op = 'UPDATE' then
    if (v_new ->> tg_argv[1])::uuid is distinct from (v_old ->> tg_argv[1])::uuid then
      raise exception 'HistoricalFreezeError: %.% parent key is immutable', tg_table_name, tg_argv[1]
        using errcode = 'P0001';
    end if;
    if tg_table_name = 'purchase_allocations'
       and (v_new ->> 'purchase_invoice_line_id')::uuid is distinct from (v_old ->> 'purchase_invoice_line_id')::uuid then
      raise exception 'HistoricalFreezeError: purchase_allocations.purchase_invoice_line_id parent key is immutable'
        using errcode = 'P0001';
    end if;
  end if;
  if tg_table_name = 'purchase_allocations' and tg_op in ('INSERT', 'UPDATE') then
    if not exists (
      select 1 from public.purchase_invoice_lines l
       where l.id = (v_new ->> 'purchase_invoice_line_id')::uuid
         and l.purchase_invoice_id = (v_new ->> 'purchase_invoice_id')::uuid
         and l.organization_id = (v_new ->> 'organization_id')::uuid
    ) then
      raise exception 'HistoricalFreezeError: purchase_allocations line does not belong to purchase_invoice_id'
        using errcode = 'P0001';
    end if;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    execute pg_catalog.format('select status::text from public.%I where id = $1', tg_argv[0])
      into v_status using (v_old ->> tg_argv[1])::uuid;
    if v_status is null or v_status <> all (v_allowed) then
      raise exception 'HistoricalFreezeError: parent % is % (editable only in %)', tg_argv[0], v_status, tg_argv[2]
        using errcode = 'P0001';
    end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    execute pg_catalog.format('select status::text from public.%I where id = $1', tg_argv[0])
      into v_status using (v_new ->> tg_argv[1])::uuid;
    if v_status is null or v_status <> all (v_allowed) then
      raise exception 'HistoricalFreezeError: parent % is % (editable only in %)', tg_argv[0], v_status, tg_argv[2]
        using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create or replace function public.fn_guard_billing_milestone() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_plan_status text;
begin
  if tg_op = 'UPDATE' then
    if new.plan_id is distinct from old.plan_id or new.project_id is distinct from old.project_id then
      raise exception 'HistoricalFreezeError: billing_milestones parent key is immutable' using errcode = 'P0001';
    end if;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    select status::text into v_plan_status from public.billing_plans where id = old.plan_id;
    if v_plan_status is distinct from 'ACTIVE' then
      raise exception 'HistoricalFreezeError: parent billing_plans is %', coalesce(v_plan_status, 'MISSING') using errcode = 'P0001';
    end if;
    if exists (select 1 from public.sales_invoices si where si.milestone_id = old.id and si.status not in ('DRAFT', 'DISCARDED')) then
      if tg_op = 'DELETE' or old.status <> 'ELIGIBLE' or new.status <> 'INVOICED'
         or (pg_catalog.to_jsonb(new) - 'status' - 'row_version') is distinct from (pg_catalog.to_jsonb(old) - 'status' - 'row_version') then
        raise exception 'HistoricalFreezeError: billing_milestones % is linked to an ISSUED sales invoice', old.id using errcode = 'P0001';
      end if;
    end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    select status::text into v_plan_status from public.billing_plans where id = new.plan_id;
    if v_plan_status is distinct from 'ACTIVE' then
      raise exception 'HistoricalFreezeError: parent billing_plans is %', coalesce(v_plan_status, 'MISSING') using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create or replace function public.n4_bump_row_version() returns trigger language plpgsql as $$
begin new.row_version := old.row_version + 1; return new; end $$;

-- Допустимые переходы FSM (разделы 3.4, 5.4, 8.3, 8.9, 10.6)
create or replace function public.n4_transition_allowed(p_table text, p_from text, p_to text) returns boolean
language sql immutable as $$
  select exists (select 1 from (values
    ('purchase_invoices','INGESTED','PENDING_APPROVAL'), ('purchase_invoices','INGESTED','REJECTED'),
    ('purchase_invoices','PENDING_APPROVAL','REJECTED'), ('purchase_invoices','PENDING_APPROVAL','APPROVED'),
    ('purchase_invoices','APPROVED','ALLOCATED'),        ('purchase_invoices','ALLOCATED','APPROVED'),
    ('purchase_invoices','APPROVED','VOIDED'),           ('purchase_invoices','ALLOCATED','VOIDED'),
    ('purchase_invoices','ALLOCATED','POSTED'),
    ('sales_invoices','DRAFT','ISSUED'),   ('sales_invoices','DRAFT','DISCARDED'),
    ('sales_invoices','ISSUED','PARTIALLY_PAID'), ('sales_invoices','ISSUED','PAID'),
    ('sales_invoices','PARTIALLY_PAID','PAID'),   ('sales_invoices','ISSUED','CREDITED'),
    ('billing_milestones','PLANNED','ELIGIBLE'),  ('billing_milestones','ELIGIBLE','INVOICED'),
    ('billing_milestones','PLANNED','WAIVED'),    ('billing_milestones','ELIGIBLE','WAIVED'),
    ('billing_milestones','PLANNED','SUPERSEDED'),('billing_milestones','ELIGIBLE','SUPERSEDED'),
    ('price_drift_alerts','OPEN','ACKNOWLEDGED'), ('price_drift_alerts','OPEN','BASELINE_ACCEPTED'),
    ('price_drift_alerts','OPEN','DISMISSED'),    ('price_drift_alerts','ACKNOWLEDGED','BASELINE_ACCEPTED'),
    ('price_drift_alerts','ACKNOWLEDGED','DISMISSED'),
    ('accounting_export_batches','DRAFT','EXPORTED'),    ('accounting_export_batches','DRAFT','VOIDED'),
    ('accounting_export_batches','EXPORTED','ACKNOWLEDGED'), ('accounting_export_batches','EXPORTED','VOIDED')
  ) as v(tbl, from_s, to_s) where v.tbl = p_table and v.from_s = p_from and v.to_s = p_to)
$$;

create or replace function public.n4_enforce_transition() returns trigger language plpgsql as $$
begin
  if new.status::text is distinct from old.status::text
     and not public.n4_transition_allowed(tg_table_name, old.status::text, new.status::text) then
    raise exception 'IllegalTransition: %.status % -> %', tg_table_name, old.status, new.status using errcode = 'P0001';
  end if;
  return new;
end $$;

-- @invariant [INV-06]  Подтверждение человеком: reason в append-only аудите
create or replace function public.n4_audit_status_change() returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_reason text := nullif(btrim(current_setting('app.transition_reason', true)), '');
begin
  if new.status::text is distinct from old.status::text then
    if v_reason is null and (tg_table_name, new.status::text) in (values
         ('purchase_invoices','APPROVED'), ('purchase_invoices','REJECTED'), ('purchase_invoices','VOIDED'),
         ('sales_invoices','DISCARDED'), ('billing_milestones','WAIVED'),
         ('price_drift_alerts','BASELINE_ACCEPTED'), ('price_drift_alerts','DISMISSED'),
         ('accounting_export_batches','VOIDED')) then
      raise exception 'ReasonRequired: % -> %', tg_table_name, new.status using errcode = 'P0001';
    end if;
    insert into public.node4_audit_log (organization_id, entity_table, entity_id, from_status, to_status, actor_id, reason)
    values (new.organization_id, tg_table_name, new.id, old.status::text, new.status::text, auth.uid(), v_reason);
  end if;
  return new;
end $$;

-- Закрытие аллокации в центах: сумма долей == cost_basis_cents, знак, нумерация, лимит кредита (раздел 4)
create or replace function public.n4_assert_fully_allocated() returns trigger language plpgsql
set search_path = public, pg_temp as $$
begin
  if new.status = 'ALLOCATED' and old.status <> 'ALLOCATED' then
    if exists (
      select 1 from public.purchase_invoice_lines l
      left join (select purchase_invoice_line_id, sum(amount_cents) as s, count(*) as c, min(split_no) as mn, max(split_no) as mx
                   from public.purchase_allocations where purchase_invoice_id = new.id group by purchase_invoice_line_id) a
             on a.purchase_invoice_line_id = l.id
      where l.purchase_invoice_id = new.id
        and (a.s is distinct from l.cost_basis_cents or a.mn <> 1 or a.mx <> a.c)) then
      raise exception 'SplitAllocationError: SPLIT_SUM_MISMATCH or SPLIT_NO_GAP on invoice %', new.id using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.purchase_allocations a join public.purchase_invoice_lines l on l.id = a.purchase_invoice_line_id
      where a.purchase_invoice_id = new.id and (a.amount_cents < 0) <> (l.cost_basis_cents < 0)) then
      raise exception 'SplitAllocationError: SPLIT_SIGN_MISMATCH on invoice %', new.id using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.purchase_invoice_lines cl
      join public.purchase_allocations ca on ca.purchase_invoice_line_id = cl.id and ca.alloc_kind = 'PROJECT_MATERIAL'
      where cl.purchase_invoice_id = new.id and cl.corrects_line_id is not null
      group by cl.corrects_line_id, ca.project_id
      having -sum(ca.amount_cents) >
        coalesce((select sum(oa.amount_cents) from public.purchase_allocations oa
                   where oa.purchase_invoice_line_id = cl.corrects_line_id and oa.alloc_kind = 'PROJECT_MATERIAL'
                     and oa.project_id = ca.project_id), 0)
        + coalesce((select sum(pa.amount_cents) from public.purchase_allocations pa
                      join public.purchase_invoice_lines pl on pl.id = pa.purchase_invoice_line_id
                      join public.purchase_invoices pi on pi.id = pl.purchase_invoice_id
                     where pl.corrects_line_id = cl.corrects_line_id and pa.alloc_kind = 'PROJECT_MATERIAL'
                       and pa.project_id = ca.project_id and pi.id <> new.id and pi.status in ('ALLOCATED','POSTED')), 0)) then
      raise exception 'SplitAllocationError: CREDIT_EXCEEDS_ORIGINAL on invoice %', new.id using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

-- Решение по тревоге дрейфа: только DIRECTOR (quote.price.write); принятие создаёт новый эталон
create or replace function public.n4_drift_resolution_guard() returns trigger language plpgsql
set search_path = public, pg_temp as $$
begin
  if new.status in ('BASELINE_ACCEPTED','DISMISSED') and old.status not in ('BASELINE_ACCEPTED','DISMISSED') then
    if not auth_guard.has_perm('quote.price.write') then
      raise exception 'PermissionDenied: drift resolution requires quote.price.write' using errcode = '42501';
    end if;
    new.resolved_by := auth.uid(); new.resolved_at := now();
    new.resolution_reason := coalesce(nullif(btrim(current_setting('app.transition_reason', true)), ''), new.resolution_reason);
    if new.status = 'BASELINE_ACCEPTED' then
      insert into public.supplier_price_baselines (organization_id, supplier_id, sku_code, baseline_unit_cost_cents, source, source_line_id, set_by)
      values (new.organization_id, new.supplier_id, new.sku_code,
              public.n4_round_div_half_away(new.observed_net_cents * 1000, new.observed_quantity_milli),
              'DRIFT_ACCEPTED', new.purchase_invoice_line_id, auth.uid());
    end if;
  end if;
  return new;
end $$;

-- Пакет не может содержать документ, уже входящий в активный пакет того же формата
create or replace function public.n4_assert_no_double_export() returns trigger language plpgsql
set search_path = public, pg_temp as $$
begin
  if new.status = 'EXPORTED' and old.status = 'DRAFT' then
    if new.row_count <> (select count(*) from public.accounting_export_lines where export_batch_id = new.id) then
      raise exception 'ExportError: row_count differs from lines in batch %', new.id using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.accounting_export_lines nl
      join public.accounting_export_lines ol on ol.format = nl.format and ol.source_table = nl.source_table
                                           and ol.source_id = nl.source_id and ol.export_batch_id <> nl.export_batch_id
      join public.accounting_export_batches ob on ob.id = ol.export_batch_id and ob.status in ('EXPORTED','ACKNOWLEDGED')
      where nl.export_batch_id = new.id and nl.source_id is not null) then
      raise exception 'DoubleExportError: documents already exported in format %', new.format using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

-- Платёж и кредит-нота обновляют выставленный счёт (разрешённые изменяемые поля: status, paid_cents, credited_cents, paid_at)
create or replace function public.n4_apply_payment() returns trigger language plpgsql
set search_path = public, pg_temp as $$
declare v_inv public.sales_invoices; v_paid bigint; v_done boolean;
begin
  select * into v_inv from public.sales_invoices where id = new.invoice_id for update;
  if v_inv.kind = 'CREDIT_NOTE' or v_inv.status not in ('ISSUED','PARTIALLY_PAID') then
    raise exception 'PaymentError: invoice % is not payable', v_inv.id using errcode = 'P0001';
  end if;
  v_paid := v_inv.paid_cents + new.amount_cents;
  if v_paid + v_inv.credited_cents > v_inv.gross_cents then
    raise exception 'PaymentError: overpayment on invoice %', v_inv.id using errcode = 'P0001';
  end if;
  v_done := (v_paid + v_inv.credited_cents = v_inv.gross_cents);
  update public.sales_invoices
     set paid_cents = v_paid,
         status = (case when v_done then 'PAID' else 'PARTIALLY_PAID' end)::public.n4_sales_status,
         paid_at = case when v_done then now() else paid_at end
   where id = v_inv.id;
  return null;
end $$;

create or replace function public.n4_apply_credit_note() returns trigger language plpgsql
set search_path = public, pg_temp as $$
declare v_orig public.sales_invoices; v_cred bigint;
begin
  if new.kind = 'CREDIT_NOTE' and new.status = 'ISSUED' and old.status = 'DRAFT' then
    select * into v_orig from public.sales_invoices where id = new.corrects_invoice_id for update;
    v_cred := v_orig.credited_cents - new.gross_cents;                 -- gross_cents кредит-ноты отрицателен
    if v_orig.status not in ('ISSUED','PARTIALLY_PAID') or v_orig.paid_cents + v_cred > v_orig.gross_cents then
      raise exception 'CreditNoteError: credit exceeds unpaid balance of invoice %', v_orig.id using errcode = 'P0001';
    end if;
    update public.sales_invoices
       set credited_cents = v_cred,
           status = (case when v_cred = v_orig.gross_cents and v_orig.paid_cents = 0 then 'CREDITED'
                          when v_orig.paid_cents > 0 and v_orig.paid_cents + v_cred = v_orig.gross_cents then 'PAID'
                          else v_orig.status::text end)::public.n4_sales_status
     where id = v_orig.id;
  end if;
  return null;
end $$;

-- Триггеры неизменяемости и версий
create trigger trg_node4_snapshots_immutable        before update or delete on public.node4_snapshots        for each row execute function public.n4_forbid_mutation();
create trigger trg_node4_audit_log_immutable        before update or delete on public.node4_audit_log        for each row execute function public.n4_forbid_mutation();
create trigger trg_supplier_price_baselines_immutable before update or delete on public.supplier_price_baselines for each row execute function public.n4_forbid_mutation();
create trigger trg_sales_invoice_payments_immutable before update or delete on public.sales_invoice_payments for each row execute function public.n4_forbid_mutation();

create trigger trg_purchase_invoices_immutable before update or delete on public.purchase_invoices
  for each row when (old.status in ('APPROVED','ALLOCATED')) execute function public.n4_freeze_columns('status,row_version,posted_snapshot_id');
create trigger trg_purchase_invoices_immutable_terminal before update or delete on public.purchase_invoices
  for each row when (old.status in ('POSTED','REJECTED','VOIDED')) execute function public.n4_freeze_columns('');
create trigger trg_purchase_invoice_lines_immutable before insert or update or delete on public.purchase_invoice_lines
  for each row execute function public.n4_lines_parent_guard('purchase_invoices','purchase_invoice_id','INGESTED,PENDING_APPROVAL');
create trigger trg_purchase_allocations_immutable before insert or update or delete on public.purchase_allocations
  for each row execute function public.n4_lines_parent_guard('purchase_invoices','purchase_invoice_id','APPROVED');
create trigger trg_price_drift_alerts_immutable before update or delete on public.price_drift_alerts
  for each row execute function public.n4_freeze_columns('status,resolved_by,resolved_at,resolution_reason,director_notified_at,row_version');
create trigger trg_billing_plans_immutable before update or delete on public.billing_plans
  for each row execute function public.n4_freeze_columns('status,row_version');
create trigger trg_billing_milestones_parent_guard before insert or update or delete on public.billing_milestones
  for each row execute function public.fn_guard_billing_milestone();
create trigger trg_billing_milestones_immutable before update or delete on public.billing_milestones
  for each row when (old.status in ('INVOICED','WAIVED','SUPERSEDED')) execute function public.n4_freeze_columns('');
create trigger trg_sales_invoices_immutable before update or delete on public.sales_invoices
  for each row when (old.status <> 'DRAFT')
  execute function public.n4_freeze_columns('status,paid_cents,credited_cents,paid_at,last_export_batch_id,external_accounting_hash,row_version');
create trigger trg_sales_invoice_lines_immutable before insert or update or delete on public.sales_invoice_lines
  for each row execute function public.n4_lines_parent_guard('sales_invoices','invoice_id','DRAFT');
create trigger trg_accounting_export_batches_immutable before update or delete on public.accounting_export_batches
  for each row when (old.status <> 'DRAFT')
  execute function public.n4_freeze_columns('status,acknowledged_at,acknowledged_by,external_batch_ref,void_reason,voided_at,voided_by,row_version');
create trigger trg_accounting_export_lines_immutable before insert or update or delete on public.accounting_export_lines
  for each row execute function public.n4_lines_parent_guard('accounting_export_batches','export_batch_id','DRAFT');

-- FSM, аудит и версии (порядок имён: audit -> enforce -> immutable -> ... -> row_version)
create trigger trg_purchase_invoices_audit_status before update on public.purchase_invoices for each row execute function public.n4_audit_status_change();
create trigger trg_purchase_invoices_enforce_transition before update on public.purchase_invoices for each row execute function public.n4_enforce_transition();
create trigger trg_purchase_invoices_fully_allocated before update on public.purchase_invoices for each row execute function public.n4_assert_fully_allocated();
create trigger trg_sales_invoices_audit_status before update on public.sales_invoices for each row execute function public.n4_audit_status_change();
create trigger trg_sales_invoices_enforce_transition before update on public.sales_invoices for each row execute function public.n4_enforce_transition();
create trigger trg_billing_milestones_audit_status before update on public.billing_milestones for each row execute function public.n4_audit_status_change();
create trigger trg_billing_milestones_enforce_transition before update on public.billing_milestones for each row execute function public.n4_enforce_transition();
create trigger trg_price_drift_alerts_audit_status before update on public.price_drift_alerts for each row execute function public.n4_audit_status_change();
create trigger trg_price_drift_alerts_enforce_transition before update on public.price_drift_alerts for each row execute function public.n4_enforce_transition();
create trigger trg_price_drift_alerts_resolution before update on public.price_drift_alerts for each row execute function public.n4_drift_resolution_guard();
create trigger trg_accounting_export_batches_audit_status before update on public.accounting_export_batches for each row execute function public.n4_audit_status_change();
create trigger trg_accounting_export_batches_enforce_transition before update on public.accounting_export_batches for each row execute function public.n4_enforce_transition();
create trigger trg_accounting_export_batches_no_double_export before update on public.accounting_export_batches for each row execute function public.n4_assert_no_double_export();
create trigger trg_sales_invoice_payments_apply after insert on public.sales_invoice_payments for each row execute function public.n4_apply_payment();
create trigger trg_sales_invoices_apply_credit_note after update on public.sales_invoices for each row execute function public.n4_apply_credit_note();

create trigger trg_customers_row_version before update on public.customers for each row execute function public.n4_bump_row_version();
create trigger trg_suppliers_row_version before update on public.suppliers for each row execute function public.n4_bump_row_version();
create trigger trg_purchase_invoices_row_version before update on public.purchase_invoices for each row execute function public.n4_bump_row_version();
create trigger trg_purchase_invoice_lines_row_version before update on public.purchase_invoice_lines for each row execute function public.n4_bump_row_version();
create trigger trg_purchase_allocations_row_version before update on public.purchase_allocations for each row execute function public.n4_bump_row_version();
create trigger trg_price_drift_alerts_row_version before update on public.price_drift_alerts for each row execute function public.n4_bump_row_version();
create trigger trg_billing_plans_row_version before update on public.billing_plans for each row execute function public.n4_bump_row_version();
create trigger trg_billing_milestones_row_version before update on public.billing_milestones for each row execute function public.n4_bump_row_version();
create trigger trg_sales_invoice_counters_row_version before update on public.sales_invoice_counters for each row execute function public.n4_bump_row_version();
create trigger trg_sales_invoices_row_version before update on public.sales_invoices for each row execute function public.n4_bump_row_version();
create trigger trg_sales_invoice_lines_row_version before update on public.sales_invoice_lines for each row execute function public.n4_bump_row_version();
create trigger trg_accounting_export_batches_row_version before update on public.accounting_export_batches for each row execute function public.n4_bump_row_version();
```

### 11.7. RLS: `ENABLE`, `FORCE`, политики

```sql
-- @invariant [INV-02] [INV-04]  (kill-switch инкапсулирован в auth_guard.session_is_live())
alter table public.node4_snapshots           enable row level security;  alter table public.node4_snapshots           force row level security;
alter table public.customers                 enable row level security;  alter table public.customers                 force row level security;
alter table public.suppliers                 enable row level security;  alter table public.suppliers                 force row level security;
alter table public.purchase_invoices         enable row level security;  alter table public.purchase_invoices         force row level security;
alter table public.purchase_invoice_lines    enable row level security;  alter table public.purchase_invoice_lines    force row level security;
alter table public.purchase_allocations      enable row level security;  alter table public.purchase_allocations      force row level security;
alter table public.supplier_price_baselines  enable row level security;  alter table public.supplier_price_baselines  force row level security;
alter table public.price_drift_alerts        enable row level security;  alter table public.price_drift_alerts        force row level security;
alter table public.roughin_basket_benchmarks enable row level security;  alter table public.roughin_basket_benchmarks force row level security;
alter table public.billing_plans             enable row level security;  alter table public.billing_plans             force row level security;
alter table public.billing_milestones        enable row level security;  alter table public.billing_milestones        force row level security;
alter table public.sales_invoice_counters    enable row level security;  alter table public.sales_invoice_counters    force row level security;
alter table public.sales_invoices            enable row level security;  alter table public.sales_invoices            force row level security;
alter table public.sales_invoice_lines       enable row level security;  alter table public.sales_invoice_lines       force row level security;
alter table public.sales_invoice_payments    enable row level security;  alter table public.sales_invoice_payments    force row level security;
alter table public.accounting_export_batches enable row level security;  alter table public.accounting_export_batches force row level security;
alter table public.accounting_export_lines   enable row level security;  alter table public.accounting_export_lines   force row level security;
alter table public.node4_audit_log           enable row level security;  alter table public.node4_audit_log           force row level security;

-- Закупки: namespace procurement.% (DIRECTOR W, ACCOUNTANT W)
create policy suppliers_select on public.suppliers for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.read'));
create policy suppliers_write on public.suppliers for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'));
create policy purchase_invoices_select on public.purchase_invoices for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.read'));
create policy purchase_invoices_write on public.purchase_invoices for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'));
create policy purchase_invoice_lines_select on public.purchase_invoice_lines for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.read'));
create policy purchase_invoice_lines_write on public.purchase_invoice_lines for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'));
create policy purchase_allocations_select on public.purchase_allocations for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.read'));
create policy purchase_allocations_write on public.purchase_allocations for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'));
create policy supplier_price_baselines_select on public.supplier_price_baselines for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.read'));
create policy supplier_price_baselines_insert on public.supplier_price_baselines for insert to authenticated
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'));
create policy price_drift_alerts_select on public.price_drift_alerts for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.read'));
create policy price_drift_alerts_write on public.price_drift_alerts for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'));
create policy roughin_basket_benchmarks_select on public.roughin_basket_benchmarks for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.read'));
create policy roughin_basket_benchmarks_write on public.roughin_basket_benchmarks for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('procurement.write'));

-- Счета клиентам: namespace finance.ar.% (DIRECTOR W, ACCOUNTANT W)
create policy customers_select on public.customers for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.read'));
create policy customers_write on public.customers for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'));
create policy billing_plans_select on public.billing_plans for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.read'));
create policy billing_plans_write on public.billing_plans for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'));
create policy billing_milestones_select on public.billing_milestones for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.read'));
create policy billing_milestones_write on public.billing_milestones for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'));
create policy sales_invoice_counters_write on public.sales_invoice_counters for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'));
create policy sales_invoices_select on public.sales_invoices for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.read'));
create policy sales_invoices_write on public.sales_invoices for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'));
create policy sales_invoice_lines_select on public.sales_invoice_lines for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.read'));
create policy sales_invoice_lines_write on public.sales_invoice_lines for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'));
create policy sales_invoice_payments_select on public.sales_invoice_payments for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.read'));
create policy sales_invoice_payments_insert on public.sales_invoice_payments for insert to authenticated
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.ar.write'));

-- Экспорт: namespace finance.cybooks.% (DIRECTOR R, ACCOUNTANT W); журнал зарплат дополнительно требует finance.payroll.read
create policy accounting_export_batches_select on public.accounting_export_batches for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.cybooks.read'));
create policy accounting_export_batches_write on public.accounting_export_batches for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.cybooks.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.cybooks.write'));
create policy accounting_export_lines_select on public.accounting_export_lines for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.cybooks.read')
         and (data_class <> 'PAYROLL' or auth_guard.has_perm('finance.payroll.read')));
create policy accounting_export_lines_write on public.accounting_export_lines for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.cybooks.write')
         and (data_class <> 'PAYROLL' or auth_guard.has_perm('finance.payroll.read')))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.cybooks.write')
         and (data_class <> 'PAYROLL' or auth_guard.has_perm('finance.payroll.read')));

-- Слепки (чтение по контракту; запись только через rpc_n4_register_snapshot) и аудит (audit.%)
create policy node4_snapshots_select on public.node4_snapshots for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live()
         and case when contract_id = 'CTR-06' and direction = 'INBOUND' then auth_guard.has_perm('finance.payroll.read')
                  when contract_id = 'CTR-06' then auth_guard.has_perm('procurement.read')
                  else auth_guard.has_perm('finance.ar.read') end);
create policy node4_audit_log_select on public.node4_audit_log for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('audit.read'));
```

Право `W` включает `R`: `has_perm('x.write')` истинно при `W`, `has_perm('x.read')` — при `R` или `W`. Роли без прав в соответствующем namespace получают `0 rows` на `SELECT` и ошибку политики на запись (`[INV-04]`).

### 11.8. RPC, представления

```sql
-- Регистрация слепка: единственный путь записи в node4_snapshots; идемпотентна по (контракт, проект, период, payload_hash)
create or replace function public.rpc_n4_register_snapshot(
  p_contract text, p_direction public.n4_snapshot_direction, p_schema_version integer, p_rules_version uuid,
  p_project uuid, p_period text, p_source_id uuid, p_source_hash text, p_supersedes uuid, p_payload jsonb, p_payload_hash text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_org uuid := auth_guard.org_id();
begin
  if not auth_guard.session_is_live() then raise exception 'SessionRevoked' using errcode = '42501'; end if;
  if not ((p_contract = 'CTR-06' and p_direction = 'OUTBOUND' and auth_guard.has_perm('procurement.write'))
       or (p_contract = 'CTR-06' and p_direction = 'INBOUND' and auth_guard.has_perm('finance.payroll.read') and auth_guard.has_perm('finance.cybooks.write'))
       or (p_contract in ('CTR-03','CTR-04','CTR-05') and auth_guard.has_perm('finance.ar.write'))) then
    raise exception 'PermissionDenied: register % %', p_contract, p_direction using errcode = '42501';
  end if;
  insert into public.node4_snapshots (organization_id, contract_id, direction, snapshot_schema_version, rules_version_id, project_id,
                                      period_key, source_snapshot_id, source_payload_hash, supersedes_snapshot_id, payload_hash, payload)
  values (v_org, p_contract, p_direction, p_schema_version, p_rules_version, p_project, p_period, p_source_id, p_source_hash,
          p_supersedes, p_payload_hash, p_payload)
  on conflict do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from public.node4_snapshots
     where organization_id = v_org and contract_id = p_contract and direction = p_direction and payload_hash = p_payload_hash
       and coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(p_project, '00000000-0000-0000-0000-000000000000'::uuid)
       and coalesce(period_key, '') = coalesce(p_period, '');
  end if;
  return v_id;
end $$;

-- Закрытие периода закупок: ALLOCATED -> POSTED после регистрации исходящего слепка CTR-06
create or replace function public.rpc_n4_post_purchase_period(p_period_key text, p_snapshot_id uuid) returns integer
language plpgsql set search_path = public, pg_temp as $$
declare v_n integer;
begin
  if not exists (select 1 from public.node4_snapshots s where s.id = p_snapshot_id and s.contract_id = 'CTR-06'
                  and s.direction = 'OUTBOUND' and s.period_key = p_period_key) then
    raise exception 'PostingError: outbound CTR-06 snapshot for % not found', p_period_key using errcode = 'P0001';
  end if;
  update public.purchase_invoices set status = 'POSTED', posted_snapshot_id = p_snapshot_id
   where period_key = p_period_key and status = 'ALLOCATED';
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Выпуск счёта: проверки НДС, порядок вех, сквозная нумерация, заморозка данных клиента
create or replace function public.rpc_n4_issue_sales_invoice(p_invoice_id uuid, p_reason text default null) returns text
language plpgsql set search_path = public, pg_temp as $$
declare inv public.sales_invoices; cust public.customers; ms public.billing_milestones;
        v_net bigint; v_vat bigint; v_rc boolean; v_red boolean; v_year integer; v_no bigint; v_num text;
begin
  select * into inv from public.sales_invoices where id = p_invoice_id for update;
  if not found or inv.status <> 'DRAFT' then raise exception 'IssueError: invoice % is not DRAFT', p_invoice_id using errcode = 'P0001'; end if;
  select * into cust from public.customers where id = inv.customer_id;
  select coalesce(sum(net_cents), 0), coalesce(sum(vat_cents), 0),
         coalesce(bool_or(vat_code = 'ART_11B_REVERSE_CHARGE'), false), coalesce(bool_or(vat_code = 'REDUCED_CY_5'), false)
    into v_net, v_vat, v_rc, v_red from public.sales_invoice_lines where invoice_id = inv.id;
  if not exists (select 1 from public.sales_invoice_lines where invoice_id = inv.id) then
    raise exception 'IssueError: invoice % has no lines', inv.id using errcode = 'P0001'; end if;
  if v_rc and cust.vat_id is null then raise exception 'IssueError: ART_11B_REVERSE_CHARGE requires customer vat_id' using errcode = 'P0001'; end if;
  if v_red and cust.reduced_rate_evidence_ref is null then raise exception 'IssueError: REDUCED_CY_5 requires reduced_rate_evidence_ref' using errcode = 'P0001'; end if;
  if inv.kind in ('EXTRA_WORK','CLIENT_RECOVERY') and nullif(btrim(inv.source_ref), '') is null then
    raise exception 'IssueError: % requires source_ref (vo_id / photo evidence)', inv.kind using errcode = 'P0001'; end if;
  if inv.milestone_id is not null then
    select * into ms from public.billing_milestones where id = inv.milestone_id for update;
    if ms.status <> 'ELIGIBLE' then raise exception 'IssueError: milestone % is not ELIGIBLE', ms.milestone_code using errcode = 'P0001'; end if;
    if ms.seq > 1 and not exists (select 1 from public.billing_milestones p
        where p.plan_id = ms.plan_id and p.seq = ms.seq - 1 and p.status in ('INVOICED','WAIVED')) then
      raise exception 'IssueError: previous milestone is not invoiced' using errcode = 'P0001'; end if;
  end if;
  v_year := extract(year from inv.invoice_date)::integer;
  insert into public.sales_invoice_counters (organization_id, series, fiscal_year, last_number)
  values (inv.organization_id, 'DK', v_year, 1)
  on conflict (organization_id, series, fiscal_year) do update set last_number = public.sales_invoice_counters.last_number + 1
  returning last_number into v_no;
  v_num := format('DK-%s-%s', v_year, lpad(v_no::text, 4, '0'));
  perform set_config('app.transition_reason', coalesce(nullif(btrim(p_reason), ''), 'issue'), true);
  update public.sales_invoices
     set status = 'ISSUED', invoice_number = v_num, net_cents = v_net, vat_cents = v_vat, gross_cents = v_net + v_vat,
         reverse_charge_statement = v_rc, customer_snapshot = to_jsonb(cust), issued_at = now(), issued_by = auth.uid()
   where id = inv.id;
  if inv.milestone_id is not null then
    update public.billing_milestones set status = 'INVOICED' where id = inv.milestone_id;
  end if;
  return v_num;
end $$;

-- Клиентская проекция строк счёта (CLIENT_VIEW): без sku_code, источников и счетов учёта
create view public.v_client_invoice_lines with (security_invoker = true) as
select i.organization_id, i.invoice_number, l.line_no, l.item_class, l.description, l.quantity_milli,
       l.unit_price_cents, l.net_cents, l.vat_code, l.vat_bps, l.vat_cents
  from public.sales_invoice_lines l join public.sales_invoices i on i.id = l.invoice_id
 where i.status in ('ISSUED','PARTIALLY_PAID','PAID','CREDITED');

-- Дебиторка: баланс и просрочка вычисляются, не хранятся
create view public.v_n4_sales_balances with (security_invoker = true) as
select id, organization_id, invoice_number, customer_id, project_id, kind, status, due_date, gross_cents, paid_cents, credited_cents,
       gross_cents - paid_cents - credited_cents as balance_cents,
       (status in ('ISSUED','PARTIALLY_PAID') and due_date < current_date) as is_overdue
  from public.sales_invoices where kind <> 'CREDIT_NOTE' and status not in ('DRAFT','DISCARDED');

-- Текущий эталон цены за единицу по паре поставщик + SKU
create view public.v_n4_current_price_baselines with (security_invoker = true) as
select distinct on (organization_id, supplier_id, sku_code)
       organization_id, supplier_id, sku_code, id as baseline_id, baseline_unit_cost_cents, source, effective_from
  from public.supplier_price_baselines order by organization_id, supplier_id, sku_code, effective_from desc, id desc;

-- Сводка НДС для декларации: OUTPUT (продажи) и INPUT (закупки)
create view public.v_n4_vat_summary with (security_invoker = true) as
select 'OUTPUT'::text as side, i.organization_id, to_char(i.invoice_date, 'YYYY-MM') as period_key,
       l.vat_code::text as vat_code, l.vat_bps, sum(l.net_cents)::bigint as net_cents, sum(l.vat_cents)::bigint as vat_cents
  from public.sales_invoice_lines l join public.sales_invoices i on i.id = l.invoice_id
 where i.status in ('ISSUED','PARTIALLY_PAID','PAID','CREDITED') group by 1, 2, 3, 4, 5
union all
select 'INPUT'::text, p.organization_id, p.period_key, coalesce(l.vat_code::text, 'NO_VAT'), l.vat_bps, sum(l.net_cents)::bigint, sum(l.vat_cents)::bigint
  from public.purchase_invoice_lines l join public.purchase_invoices p on p.id = l.purchase_invoice_id
 where p.status in ('ALLOCATED','POSTED') group by 1, 2, 3, 4, 5;
```

Выпуск `CREDIT_NOTE` проходит тот же `rpc_n4_issue_sales_invoice`; уменьшение долга исходного счёта выполняет триггер `n4_apply_credit_note`. Кредит-нота ограничена **неоплаченным остатком** исходного счёта: возврат оплаченной части оформляется вне `Node 4` и не меняет выставленные документы.

---

## 12. Матрица `RLS` роль × таблица

`W` — запись (включает чтение), `R` — чтение, `—` — запрет (`0 rows`, `[INV-04]`). Источник прав — раздел 6.2 `00_MASTER_CONTEXT.md`: `procurement.%`, `finance.ar.%`, `finance.cybooks.%`, `finance.payroll.%`, `audit.%`.

| Таблица | Namespace | `Apr` | `EM` | `E` | `AE` | `EE` | `ESTIMATOR` | `SUPERVISOR` | `DIRECTOR` | `ACCOUNTANT` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `suppliers` | `procurement.%` | — | — | — | — | — | — | — | `W` | `W` |
| `purchase_invoices` | `procurement.%` | — | — | — | — | — | — | — | `W` | `W` |
| `purchase_invoice_lines` | `procurement.%` | — | — | — | — | — | — | — | `W` | `W` |
| `purchase_allocations` | `procurement.%` | — | — | — | — | — | — | — | `W` | `W` |
| `supplier_price_baselines` | `procurement.%` | — | — | — | — | — | — | — | `W` (insert) | `W` (insert) |
| `price_drift_alerts` | `procurement.%` | — | — | — | — | — | — | — | `W` (решение) | `W` (`ACKNOWLEDGED`) |
| `roughin_basket_benchmarks` | `procurement.%` | — | — | — | — | — | — | — | `W` (решение) | `W` (расчёт/`ACKNOWLEDGED`) |
| `customers` | `finance.ar.%` | — | — | — | — | — | — | — | `W` | `W` |
| `billing_plans` | `finance.ar.%` | — | — | — | — | — | — | — | `W` | `W` |
| `billing_milestones` | `finance.ar.%` | — | — | — | — | — | — | — | `W` | `W` |
| `sales_invoice_counters` | `finance.ar.%` | — | — | — | — | — | — | — | `W` | `W` |
| `sales_invoices` | `finance.ar.%` | — | — | — | — | — | — | — | `W` | `W` |
| `sales_invoice_lines` | `finance.ar.%` | — | — | — | — | — | — | — | `W` | `W` |
| `sales_invoice_payments` | `finance.ar.%` | — | — | — | — | — | — | — | `W` (insert) | `W` (insert) |
| `accounting_export_batches` | `finance.cybooks.%` | — | — | — | — | — | — | — | `R` | `W` |
| `accounting_export_lines` (`SALES`, `PURCHASES`) | `finance.cybooks.%` | — | — | — | — | — | — | — | `R` | `W` |
| `accounting_export_lines` (`PAYROLL`) | `finance.cybooks.%` + `finance.payroll.%` | — | — | — | — | — | — | — | `R` | `W` |
| `node4_snapshots` (`CTR-03/04/05`) | `finance.ar.%` | — | — | — | — | — | — | — | `R` | `R` |
| `node4_snapshots` (`CTR-06` `OUTBOUND`) | `procurement.%` | — | — | — | — | — | — | — | `R` | `R` |
| `node4_snapshots` (`CTR-06` `INBOUND`, зарплаты) | `finance.payroll.%` | — | — | — | — | — | — | — | `R` | `R` |
| `node4_audit_log` | `audit.%` | — | — | — | — | — | — | — | `R` | — |
| `v_client_invoice_lines`, `v_n4_sales_balances` | `finance.ar.%` | — | — | — | — | — | — | — | `R` | `R` |
| `v_n4_current_price_baselines` | `procurement.%` | — | — | — | — | — | — | — | `R` | `R` |
| `v_n4_vat_summary` | `finance.ar.%` + `procurement.%` | — | — | — | — | — | — | — | `R` | `R` |

Пояснения: `ESTIMATOR` не имеет доступа к `finance.ar.%` и `finance.cybooks.%` (`[INV-04]`), поэтому клиентов и счета не видит; запись в `node4_snapshots` — только через `rpc_n4_register_snapshot`; изменение статуса `BASELINE_ACCEPTED` / `DISMISSED` дополнительно требует `quote.price.write` (`DIRECTOR`).

---

## 13. Проверки (`Vitest` + `pglite`, роль `authenticated`)

| # | Проверка | Ожидание |
| :---: | :--- | :--- |
| 1 | `splitByBps(238117n, [6000n, 3000n, 1000n])` и знак у `CREDIT_NOTE` | `[142870n, 71435n, 23812n]`, сумма равна входу |
| 2 | `validateSplitAllocation` на каждый код нарушения (раздел 4.5) | Ровно один код на сценарий |
| 3 | `computePriceDriftBps` на границе порога и при `MAX_DRIFT_BPS` | Равенство порогу даёт тревогу; верхняя граница зажата |
| 4 | `milestoneAmounts(421337n)` и `milestoneAmounts(98663n)` | `[168534n, 168534n, 84269n]`, `[39465n, 39465n, 19733n]` |
| 5 | `spreadAdjustment(-10000n, ...)` | `-1897n` и `-8103n` по ключам по возрастанию |
| 6 | `lineVatCents` для `168534n`/`500n` и `-168534n`/`500n` | `8427n` и `-8427n` (симметрия) |
| 7 | Одинаковый набор строк, разный порядок вставки → `externalAccountingHash` | Хэши равны |
| 8 | `UPDATE sales_invoices SET net_cents` у `ISSUED` счёта под `SET LOCAL ROLE authenticated` | `HistoricalFreezeError` |
| 9 | `ALLOCATED` при `Σ allocations != cost_basis_cents` | `SplitAllocationError` |
| 10 | Двойной экспорт того же счёта в активный пакет того же формата | `DoubleExportError` |
| 11 | Повтор `rpc_n4_register_snapshot` с тем же `payload_hash` | Тот же `id`, новой строки нет |
| 12 | `SELECT` из всех таблиц `Node 4` под `ESTIMATOR`, `SUPERVISOR`, `EE`, `AE`, `E`, `EM`, `Apr` | `0 rows` |
| 13 | `access_revoked_before > iat` у `ACCOUNTANT` | Следующий запрос на том же JWT блокируется (`[INV-02]`) |
| 14 | `rpc_n4_issue_sales_invoice` при `ART_11B_REVERSE_CHARGE` без `vat_id` | `IssueError` |
| 15 | Строка `COMMERCIAL_ADJUSTMENT` в документе `ESTIMATION_FEE` | Нарушение `CHECK` |
| 16 | `sales_invoice_payments` на сумму больше баланса | `PaymentError` |
