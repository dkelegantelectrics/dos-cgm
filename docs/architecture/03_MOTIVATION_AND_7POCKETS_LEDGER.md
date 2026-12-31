# 03_MOTIVATION_AND_7POCKETS_LEDGER — Узел 3: Motivation & 7-Pocket Ledger + `Rules Engine`

> **Статус:** канонический источник правды Слоя `L1` для бюджета `0. Materials` + 7 операционных карманов, ежемесячной зарплаты Кипра, леджера, переделок, ИТР-оплаты, аналитики и версионируемых правил (`rules_versions`).
> **Инварианты:** `[INV-01]` (`BigInt`), `[INV-03]` (Historical Freeze), `[INV-04]` (финансовая изоляция), `[INV-05]` (Закон `35(I)/2007`), `[INV-06]` (Human-in-the-Loop), `[INV-08]` (чистота карманов по `cost_class`). Определения — `00_MASTER_CONTEXT.md`.
> **Входящие контракты:** `[CTR-02]` (строки сметы), `[CTR-04]` (принятый объём), `[CTR-05]` (допработы), `[CTR-06]` (факт закупок), `[CTR-07]` (роли и комп-профили), `[CTR-08]` (правила). **Исходящие:** `[CTR-06]` (журнал выплат для бухгалтерии).

---

## 1. Назначение и границы узла

`Node 3` отвечает за деньги, которые зарабатывает и выплачивает компания по проекту:

1. Раскладка выручки проекта по карману `0. Materials` и карманам `1..7` (см. §2).
2. Ежемесячный расчёт оплаты полевой бригады `Apr`, `EM`, `E`, `AE` по формуле `PIECEWORK_WITH_BASE_FLOOR` (§3).
3. Append-only леджер `ledger_transactions` с корзинами `AVAILABLE` / `HELD` (§4).
4. Экономика переделок: `Очередь 1 (SELF_REWORK)`, `Очередь 2 (REWORK_ASSIGNEE)`, `bonus_debt`, `rework_advisor` (§5).
5. Почасовая оплата ИТР (`ESTIMATOR`, `SUPERVISOR`, `EE`) и `itr_quality_bonus` (§6).
6. `eop_bonus` (§7), `Rules Engine` (§8), `end_to_end_analytics` (§9), эталонная симуляция `PRJ-308` (§10), DDL и RLS (§11–§12).

Чего узел **не** делает: не принимает работу (это `Node 2`, слепок `[CTR-04]`), не выписывает счета клиентам и не ведёт закупки (`Node 4`), не хранит сотрудников и ставки грейдов (`Node 5`, слепок `[CTR-07]`). Любой ИИ в расчётах отсутствует `[INV-06]`: все формулы детерминированы.

---

## 2. Бюджет проекта: карман `0. Materials` + 7 операционных карманов

### 2.1. Состав бюджета (`1 project = 1 budget`)

| № | Карман | `pocket_key` | Назначение | Кто пополняет |
| :---: | :--- | :--- | :--- | :--- |
| `0` | `0. Materials` | `P0_MATERIALS` | Закупочная стоимость материалов проекта (`PROJECT_MATERIAL`); `0` центов при `CLIENT_SUPPLIED` | `MATERIAL_SUPPLY` |
| `1` | `1. BWP` | `P1_BWP` | Base Worker Pay: плановый фонд гарантированной базы за отработанные часы | `FIELD_LABOR` |
| `2` | `2. Motivation` | `P2_MOTIVATION` | Плановый фонд сдельной надбавки сверх базы, `zero_defect_bonus`; **изолирован по категории работ** | `FIELD_LABOR` |
| `3` | `3. Buffer / AWP` | `P3_BUFFER_AWP` | Буфер рисков и переделок: `unrecovered_loss`, `UNCOMMUNICATED_CHANGE`, `calibration_buffer`, источник `eop_bonus` | `FIELD_LABOR` |
| `4` | `4. Taxes` | `P4_TAXES` | Взносы работодателя Кипра (`employer_burden_bps`) поверх выплат труда | `FIELD_LABOR`, `ENGINEERING_SERVICE` |
| `5` | `5. Engineering & Supervision` | `P5_ENG_SUPERVISION` | Часы и бонусы качества `ESTIMATOR` (выигранные КП и `VO`), `SUPERVISOR`, `EE` | `FIELD_LABOR`, `ENGINEERING_SERVICE` |
| `6` | `6. Company Expenses` | `P6_COMPANY_EXPENSES` | Доля накладных компании (бухгалтер, офис, автопарк, приборы, ПО, предпродажные часы `ESTIMATOR`) | остаток строк, наценка материалов |
| `7` | `7. Margin` | `P7_MARGIN` | Чистая прибыль проекта | остаток строк, наценка материалов |

Проектный бюджет (`project_budgets`) хранит версию правил (`rules_version_id`), валюту (`EUR`), сумму выручки без НДС и статус `PLANNED` → `ACTIVE` → `CLOSED`. Карманы — строки `budget_pockets`, построчное наполнение — `budget_line_allocations`.

### 2.2. Маршрутизация по `cost_class` (`[INV-08]`)

| `cost_class` | `0. Materials` | `1. BWP` | `2. Motivation` | `3. Buffer / AWP` | `4. Taxes` | `5. Eng & Supervision` | `6. Company Expenses` | `7. Margin` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `MATERIAL_SUPPLY` | закупка (`0` при `CLIENT_SUPPLIED`) | — | — | — | — | — | доля наценки | доля наценки |
| `FIELD_LABOR` | — | да | да (по категории) | да | да | да (доля надзора) | остаток | остаток |
| `ENGINEERING_SERVICE` | — | **`0`** | **`0`** | — | да | да | остаток | остаток |

`ENGINEERING_SERVICE` (`ESTIMATION_FEE_SKU`, схемы `ETEK`, пусконаладка `EE`) направляет **ноль центов** в пул бригады (`1. BWP`, `2. Motivation`); пересчёт при смене PDF-ревизии — тоже `ENGINEERING_SERVICE`.

### 2.3. Параметры правил (читаются из `Rules Engine`, `[CTR-08]`)

| Параметр | `code_key` | Значение (для `rules_versions v1.0`) |
| :--- | :--- | :--- |
| Цена 1 нормо-часа | `standard_hour_rate_cents` | `2000` (`€20.00`) |
| Доля `1. BWP` от нормативной стоимости $V$ | `bwp_share_of_norm_bps` | `7500` |
| Доля `2. Motivation` от нормативной стоимости $V$ | `motivation_share_of_norm_bps` | `2600` (`2500` сдельная надбавка + `100` резерв `zero_defect_bonus`) |
| Доля `3. Buffer / AWP` | `buffer_bps` | `1000` |
| Доля `5. Eng & Supervision` (надзор) | `supervision_bps` | `500` |
| Взносы работодателя | `employer_burden_bps` | `3000` (состав — `05_HR_AND_ASSETS.md`) |
| Деление остатка: `6. Company Expenses` | `overhead_to_p6_bps` | `4000` (остаток `6000` — в `7. Margin`) |
| Наценка материалов | `material_markup_bps` | `1000` |
| Доля наценки материалов в `6.` | `markup_to_p6_bps` | `4000` |
| `ENGINEERING_SERVICE`: доля в `5.` | `eng_service_p5_bps` | `3500` |
| Холд по категориям | `escrow_hold_bps` | По `installation_stage`: `STAGE_1_BOXES` `10000`; `STAGE_2_CONTAINMENT` `5000`; `STAGE_3_CABLING` `5000`; `STAGE_4_DB_ENCLOSURES` `10000`; `STAGE_5_SECOND_FIX` `2500`; `STAGE_6_TESTING_EAC` `10000`. Переопределение по `task_origin_kind`: `EXTRA_WORK` `0`; `CLIENT_RECOVERY` `0`; `REWORK` `0` |
| Потолок гашения долга | `debt_recovery_cap_bps` | `5000` |
| Серия `zero_defect_bonus` | `zero_defect_nodes` / `zero_defect_bps` | `10` узлов / `500` |
| `eop_bonus`: доля остатка буфера бригаде | `eop_crew_share_bps` | `5000` |
| Бонус качества ИТР (цель) | `itr_bonus_target_bps` | `1500` |
| Флаг наставничества | `feature_flag.mentorship_bonus` | `OFF` |

Значения хранятся в колонке `rules_versions.parameters jsonb NOT NULL` (единое имя колонки для `00` `[CTR-08]`, `03`, `05`); узлы читают их слепком `rules_snapshot`. Обязательные ключи `Node 3` в `parameters`: `standard_hour_rate_cents`, `bwp_share_of_norm_bps`, `motivation_share_of_norm_bps`, `buffer_bps`, `supervision_bps`, `employer_burden_bps`, `overhead_to_p6_bps`, `material_markup_bps`, `markup_to_p6_bps`, `eng_service_p5_bps`, `escrow_hold_bps` (объект по `installation_stage` + переопределения по `task_origin_kind`), `debt_recovery_cap_bps`, `zero_defect_nodes`, `zero_defect_bps`, `eop_crew_share_bps`, `itr_bonus_target_bps`, `feature_flag.mentorship_bonus`; ключи других узлов перечислены в `00_MASTER_CONTEXT` `[CTR-08]`. Все значения — целые числа.

### 2.4. Формулы построчного наполнения (всё в `BigInt`)

Обозначения: `N` — `seeded_norm_minutes_tenths` строки (с учётом `qty`), `C` — клиентская цена строки без НДС в центах, `R = standard_hour_rate_cents`, $\lfloor\cdot\rfloor$ — целочисленное деление вниз, $\operatorname{rnd}(a,b)=\lfloor (2a+b)/(2b)\rfloor$ — деление с округлением половин вверх.

**`FIELD_LABOR`:**

$$V=\operatorname{rnd}(N\cdot R,\ 600)\qquad(60\text{ мин}=600\text{ десятых})$$
$$P_1=\left\lfloor \frac{V\cdot bwp\_share\_of\_norm\_bps}{10000}\right\rfloor,\ P_2=\left\lfloor \frac{V\cdot motivation\_share\_of\_norm\_bps}{10000}\right\rfloor,\ P_3=\left\lfloor \frac{V\cdot buffer\_bps}{10000}\right\rfloor,\ P_5=\left\lfloor \frac{V\cdot supervision\_bps}{10000}\right\rfloor$$
$$P_4=\left\lfloor \frac{(P_1+P_2+P_5)\cdot employer\_burden\_bps}{10000}\right\rfloor$$
$$\text{Rest}=C-(P_1+P_2+P_3+P_4+P_5),\quad P_6=\left\lfloor \frac{\text{Rest}\cdot overhead\_to\_p6\_bps}{10000}\right\rfloor,\quad P_7=\text{Rest}-P_6$$

**База долей `7500` / `2600`.** `bwp_share_of_norm_bps` (`7500`) и `motivation_share_of_norm_bps` (`2600`) умножаются на **нормативную стоимость труда** $V_{\text{labor\_cents}}$ (не на клиентскую цену $C_{\text{line\_cents}}$): $0.75\cdot V + 0.25\cdot V = 1.00\cdot V$ финансирует полную сдельную оплату по норме, ещё $0.01\cdot V$ — резерв `zero_defect_bonus`. Клиентская цена $C_{\text{line\_cents}}$ замыкается остатком через `6. Company Expenses` + `7. Margin`. Если карманы `1..5` превышают $C_{\text{line\_cents}}$ ($\text{Rest}<0$), движок выставляет `NEGATIVE_LINE_CONTRIBUTION` (блокирует `Freeze` версии сметы до решения `DIRECTOR` с `reason`).

**`MATERIAL_SUPPLY`:** $P_0=$ закупочная цена (`0` при `CLIENT_SUPPLIED`); $M=C-P_0$ (наценка); $P_6=\lfloor M\cdot markup\_to\_p6\_bps/10000\rfloor$, $P_7=M-P_6$. Строка `CLIENT_SUPPLIED` имеет $C=0$ и $P_0=0$; нормо-минуты монтажа сохраняются в связанной строке `FIELD_LABOR`.

**`ENGINEERING_SERVICE`** (цена $S$): $P_5=\lfloor S\cdot eng\_service\_p5\_bps/10000\rfloor$, $P_4=\lfloor P_5\cdot employer\_burden\_bps/10000\rfloor$, $\text{Rest}=S-P_4-P_5$, $P_6=\lfloor \text{Rest}\cdot overhead\_to\_p6\_bps/10000\rfloor$, $P_7=\text{Rest}-P_6$, $P_1=P_2=0$.
Пример `ESTIMATION_FEE_SKU = €300.00` (`30000`): $P_5=10500$ (`€105.00`), $P_4=3150$, $\text{Rest}=16350$, $P_6=6540$, $P_7=9810$; сумма $10500+3150+6540+9810=30000$.

**Скидка `DIRECTOR`** (`quote_adjustments`, `reason` обязателен) уменьшает $C$ ровно одной отдельной строкой; её бремя полностью падает на `7. Margin` (карманы `0..6` не пересчитываются).

### 2.5. Детерминированное правило остатка центов

Любое деление, где сумма долей обязана равняться делимому (распределение `E` по строкам, `eop_bonus` по участникам, `Split Allocation`), выполняется методом наибольшего остатка:

1. Для весов $w_i$ и суммы $T$: $q_i=\lfloor T\cdot w_i / \sum w\rfloor$, $r_i=(T\cdot w_i) \bmod \sum w$.
2. Недостающие $T-\sum q_i$ центов раздаются по одному цента строкам с наибольшим $r_i$; при равенстве — строке с меньшим `id` (лексикографический порядок `uuid`).
3. Результат воспроизводим: одинаковый вход всегда даёт одинаковый выход; сумма долей всегда точно равна $T$.
4. **Упорядоченные доли.** Для заранее упорядоченных долей (`40/40/20` счетов, `Split Allocation` накладной, разнесение скидки по строкам) остаток центов получает последняя доля по позиции (`position`); это частный случай того же принципа — результат детерминирован и сумма долей равна делимому.

### 2.6. Изоляция `2. Motivation` по категории работ

`Motivation` ведётся отдельным подкарманом на пару (`project_id`, `stage`), где `stage` — общий ENUM `installation_stage` (`00_MASTER_CONTEXT` §4.3, ключ изоляции 1:1), этап `STAGE_1_BOXES`..`STAGE_6_TESTING_EAC`. Правила:

1. Надбавка за работу категории $X$ учитывается только против подкармана категории $X$.
2. Экономия в категории $X$ **не** покрывает перерасход в категории $Y$ (щиты не субсидируют подрозетники).
3. Перерасход категории фиксируется как отклонение (`variance_cents`) и относится на `7. Margin`; неиспользованный остаток категории возвращается в `7. Margin` при закрытии проекта.

### 2.7. Правило отклонений и закрытие проекта (`closing sweep`)

| Карман | Правило закрытия |
| :--- | :--- |
| `0. Materials` | Факт = сумма `purchase_allocations` вида `PROJECT_MATERIAL` ([CTR-06]); разница с планом — отклонение на `7. Margin` |
| `1. BWP` | Факт = $\sum B_{worked}$ по проекту; перерасход или экономия — на `7. Margin` |
| `2. Motivation` | Факт = надбавки сверх базы + `zero_defect_bonus` − удержания; остаток категории — в `7. Margin` |
| `3. Buffer / AWP` | Остаток **не** сметается автоматически: остаётся кандидатом для `eop_bonus` (§7); после решения `DIRECTOR` невыплаченная часть → `7. Margin` |
| `4. Taxes` | Факт = $\sum$ `employer_burden_cents`; отклонение — на `7. Margin` |
| `5. Eng & Supervision` | Факт = `itr_time_entries` + `itr_quality_bonus` проекта; отклонение — на `7. Margin` |
| `6. Company Expenses` | Фиксированная доля, начисленная строками при `Freeze`; отклонения нет |
| `7. Margin` | Остаток: выручка − `0..6` (с учётом остатка `3.`) |

Замкнутость: $\sum_{k=0}^{7}\text{факт}_k=$ выручка проекта (в центах, без НДС) — проверяется при каждой смене статуса проекта (`BUDGET_NOT_BALANCED` блокирует).

### 2.8. Допработы и калибровка

- `extra_work` (`voice_variation_orders`, `source_ref`, согласование клиентом **до** старта): после утверждения создаёт строки сметы с собственным `cost_class`; бюджет проекта пополняется теми же формулами §2.4, `stage` — по физическому этапу работ (`installation_stage`), задачи получают `task_origin_kind = 'EXTRA_WORK'`; холд `extra_work` = `0 bps`.
- `calibration_buffer` — часть `3. Buffer / AWP`, которую `DIRECTOR` использует только при недооценке трудоёмкости узла в твёрдой смете без изменений со стороны клиента. Выдача — запись `CALIBRATION_GRANT`: дополнительные `norm_minutes_tenths` задачи, средства переводятся из `3.` в подкарман `2.` категории задачи (`PENDING_APPROVAL` → `APPROVED`).
- `UNCOMMUNICATED_CHANGE`: переделка из-за непереданного изменения оплачивается исполнителю без санкций за счёт `3. Buffer / AWP`.
- `CLIENT_RECOVERY`: восстановление чужого дефекта оформляется строкой `FIELD_LABOR` на клиентский счёт; бюджет пополняется формулами §2.4 (клиент платит за работу), монтажник не штрафуется.

---

## 3. Ежемесячная зарплата Кипра (`PIECEWORK_WITH_BASE_FLOOR`)

### 3.1. Принципы `[INV-05]`

1. **Один расчётный период — календарный месяц** (`payroll_runs`, `period_key = YYYY-MM`). Выплата — один раз в месяц. Режимы `SHADOW` → `LIVE` (обязательный месяц `SHADOW`, см. `WORKFLOW.md`).
2. **Формула без «мёртвых зон»:** $\text{Gross}_{month}=\max(B_{worked},\,P_{piece})$. База за отработанные часы **никогда** не уменьшается; нет порога, ниже которого база урезается.
3. Превышение сделки над базой — **условная надбавка** за скорость и качество; она хранится в `HELD` до вехи `Контур Б (milestone_checklist)` и становится `AVAILABLE` только после приёмки.
4. Односторонних штрафов из базы нет; удержание за брак возможно только из надбавки (`HELD`) виновника (§5).
5. Сверхурочные: часы сверх `8` в день уже входят в $B_{worked}$ пропорционально; множитель $1.5\times$ включает **только `DIRECTOR` вручную** (`overtime_multiplier_bps = 15000`, статус `PENDING_APPROVAL` → `APPROVED`, `reason` обязателен).
6. `WORKER_VIEW` показывает рабочему собственный `payslip` после закрытия периода; при `mask_norms_in_field_app = TRUE` плановые нормы и суммы в `€` скрыты (`02`).

### 3.2. Точные уравнения

Для сотрудника $e$ в периоде $m$ (дни $d$, задачи $i$):

$$B_{\text{worked\_cents}}(e,m)=\sum_{d}\operatorname{rnd}\!\left(B_{day}(e)\cdot H_{min}(e,d),\ 480\right)$$

где $B_{day}$ — `base_daily_rate_cents` за `8` часов (`480` мин) из `employee_comp_profiles`, $H_{min}(e,d)$ — минуты, отработанные по табелю за день $d$ (частичный день масштабирует базу строго по часам).

$$P_{\text{piece\_cents}}(e,m)=\sum_{i}\operatorname{rnd}\!\Big(M_i\cdot s_{i,e}\cdot R\cdot K_i,\ 600\cdot10000\cdot10000\Big)$$

где $M_i$ — принятые `accepted_norm_minutes_tenths` задачи $i$ (`[CTR-04]`), $s_{i,e}$ — доля сотрудника в `bps` из `task_crew_splits` (поле `crew_splits[]` слепка `[CTR-04]`; `contribution_factor`, для неделимых командных задач сумма долей $=10000$; для одиночной задачи $s=10000$), $K_i$ — `conditions_multiplier` в `bps` (по умолчанию $K=10000$, т.е. $1.0$), $R$ — `standard_hour_rate_cents`.

$$\text{Gross}_{\text{month}}(e,m)=\max\big(B_{\text{worked\_cents}},\ P_{\text{piece\_cents}}\big)+ZDB_{\text{released}}+OT_{\text{approved}}$$

Надбавка (бонусная часть) сотрудника: $E(e,m)=\max(0,\ P_{\text{piece\_cents}}-B_{\text{worked\_cents}})$.

### 3.3. Распределение надбавки по задачам и холд

1. $E$ распределяется по принятым задачам пропорционально их сдельной стоимости $p_i$ методом наибольшего остатка (§2.5): $E_i$.
2. Для задачи $i$ категории $X$: $E_i^{HELD}=\lfloor E_i\cdot escrow\_hold\_bps_X/10000\rfloor$, $E_i^{AVAIL}=E_i-E_i^{HELD}$.
3. База $B_{worked}$ всегда `AVAILABLE` и входит в выплату ближайшего расчёта.
4. Когда `SUPERVISOR` или `EE` закрывает `Контур Б (milestone_checklist)` задачи с вердиктом `APPROVED`, записывается `HOLD_RELEASE`: $E_i^{HELD}$ переходит из `HELD` в `AVAILABLE`. Если веха не пройдена до конца месяца, `HELD` переносится на следующий период и выплачивается в расчёте месяца, в котором веха закрыта.
5. Статус `BLOCKED_BY_TRADE` (внешняя задержка) не уменьшает базу и не обнуляет сделку: холд остаётся `HELD` до вехи.

### 3.4. `zero_defect_bonus`

$$ZDB_{submission}=\left\lfloor \frac{task\_submission\_piece\_cents\cdot zero\_defect\_bps}{10000}\right\rfloor\quad\text{если}\quad streak_{before}\ge zero\_defect\_nodes$$

База начисления — сдельная стоимость **одной принятой (`APPROVED`) сдачи задачи** `task_submission_piece_cents` (доля сотрудника по `task_crew_splits`), а не стоимость всего узла или строки сметы.

`streak` (`zero_defect_counters`) — число подряд принятых с первого раза узлов сотрудника (по всем проектам); любой `REWORK` по вине сотрудника обнуляет серию. Надбавка начисляется поверх $\text{Gross}$, хранится в `HELD` до вехи узла и финансируется из резерва `zero_defect` подкармана `2. Motivation` категории узла.

`mentorship_bonus` заложен в схему (`feature_flag.mentorship_bonus = OFF`); при `OFF` расчёт даёт `0` центов и записей в леджере не создаёт. Разметка участка старшим мастером оформляется обычной задачей в смете.

### 3.5. Жизненный цикл расчётного периода (ASCII)

| Состояние | Событие | Новое состояние | Эффект |
| :--- | :--- | :--- | :--- |
| `OPEN` | Закрытие месяца `DIRECTOR` | `CALCULATED` | Движок считает `B`, `P`, `E`, холды; создаёт `payroll_entries` |
| `CALCULATED` | Проверка `DIRECTOR` (ввод `reason` при правках) | `APPROVED` | Все удержания и премии `PENDING_APPROVAL` → `APPROVED` |
| `APPROVED` | Выгрузка ведомости и `payslip` | `LOCKED` | Строки периода заморожены `[INV-03]` |
| `LOCKED` | Банковская выплата | `PAID` | Запись `PAYOUT` в леджере; слепок `[CTR-06]` для бухгалтерии |

Режим `SHADOW`: тот же цикл, но `PAYOUT` не создаётся; результаты сверяются с фактической выплатой.

---

## 4. Леджер `ledger_transactions` и корзины баланса

### 4.1. Append-only модель

`ledger_transactions` допускает только `INSERT`; `UPDATE` и `DELETE` блокируются триггером. Исправление — компенсирующая запись с `reverses_transaction_id`. Каждая запись: `employee_id`, `project_id` (nullable для базы), `period_key`, `bucket` (`AVAILABLE` | `HELD` | `DEBT`), `amount_cents` (знаковый `bigint`), `tx_type`, `source_ref`, `rules_version_id`.

### 4.2. Типы транзакций

| `tx_type` | Корзина | Знак | Описание |
| :--- | :--- | :---: | :--- |
| `BASE_ACCRUAL` | `AVAILABLE` | `+` | $B_{worked}$ за период |
| `PIECE_EXCESS_AVAILABLE` | `AVAILABLE` | `+` | Часть надбавки без холда |
| `PIECE_EXCESS_HELD` | `HELD` | `+` | Часть надбавки в холде |
| `HOLD_RELEASE` | `HELD` / `AVAILABLE` | `−` / `+` | Пара записей по вехе `Контур Б` |
| `ZERO_DEFECT_BONUS` | `HELD` → `AVAILABLE` | `+` | §3.4 |
| `REWORK_DEDUCT` | `HELD` | `−` | Удержание из надбавки виновника (§5) |
| `REWORK_FUNDING_CREDIT` | — (проектный) | `+` | Зачёт удержания в проектный фонд переделок |
| `BONUS_DEBT_OPEN` | `DEBT` | `−` | Недостающая часть удержания |
| `BONUS_DEBT_RECOVERY` | `DEBT` / `AVAILABLE` | `+` / `−` | Гашение долга из новых надбавок (потолок `debt_recovery_cap_bps`) |
| `DEBT_WRITE_OFF` | `DEBT` | `+` | Списание остатка при увольнении → `unrecovered_loss` |
| `CALIBRATION_GRANT` | — (проектный) | `±` | Перевод из `3.` в `2.` категории |
| `OVERTIME_APPROVED` | `AVAILABLE` | `+` | Ручной множитель `1.5x` |
| `EOP_BONUS` | `AVAILABLE` | `+` | §7 |
| `PAYOUT` | `AVAILABLE` | `−` | Месячная выплата |
| `ADJUSTMENT_APPROVED` | любая | `±` | Ручная правка `DIRECTOR` с `reason` |

### 4.3. Инварианты леджера

1. Баланс корзины $\ge 0$ для `AVAILABLE` и `HELD`; `DEBT` $\le 0$.
2. Базовая часть никогда не уменьшается записями типа `REWORK_DEDUCT` и `BONUS_DEBT_RECOVERY`: они адресуют только корзины `HELD` и бонусную часть `AVAILABLE` нового периода.
3. `payroll_audit_log` (append-only) хранит каждое решение `PENDING_APPROVAL` → `APPROVED | REJECTED` с `actor_id`, `reason`, `decided_at` `[INV-06]`.

---

## 5. Экономика переделок

### 5.1. Две очереди (без двойной оплаты)

| Очередь | Кто | Оплата | Бонусы |
| :--- | :--- | :--- | :--- |
| `Очередь 1 (SELF_REWORK)` | Виновник (`fault_employee_id`) | Гарантированная база за часы смены сохраняется; дополнительных сдельных минут за переделку **нет** | `0`; серия `zero_defect_bonus` обнуляется |
| `Очередь 2 (REWORK_ASSIGNEE)` | Другой сотрудник при объективной недоступности виновника (причина фиксируется, например `BUSY_OTHER_SITE`) | Обычная сдельная оплата с `crew_splits`, $K_{conditions}$ и правом досрочного закрытия | `zero_defect_bonus` исполнителя — из его категории `2. Motivation` |

### 5.2. Стоимость и финансирование

$$W_{rework}=\sum \text{норма}_{точек}\ [\text{в десятых минуты}],\qquad C_{rework}=\operatorname{rnd}(W_{rework}\cdot R\cdot K,\ 600\cdot 10000)$$

1. Из `HELD`-надбавки виновника удерживается $D=\min(C_{rework},\ HELD_{fault})$ (`REWORK_DEDUCT`). Если $C_{rework}>HELD_{fault}$, недостающая часть $C_{rework}-D$ открывает `bonus_debt` (§5.3). База виновника не затрагивается.
2. Исполнитель `Очереди 2` получает оплату как за обычную задачу. Чтобы не оплачивать точки дважды из бюджета задачи, стоимость его работы покрывается из удержания $D$ (`REWORK_FUNDING_CREDIT`).
3. **Правило предельной стоимости:** реальная добавка к выплате исполнителя $M=\text{Gross}_{with}-\text{Gross}_{without}$ (с переделкой и без неё в том же месяце). Из зачёта $D$ оплачивается $M$; остаток $D-M\ge 0$ (если исполнитель получает базу и переделка не увеличила его выплату) возвращается в `3. Buffer / AWP`.
4. Итог по проекту: чистый убыток от переделки равен нулю, пока удержания хватает ($D=C_{rework}$ и $M=D$); непокрытая часть $C_{rework}-D$ превращается в `bonus_debt` виновника, а её невозвращённый остаток — в `unrecovered_loss`.

### 5.3. `bonus_debt` — накопительный бонусный минус

- Живёт **только** в бонусном суб-леджере (корзина `DEBT`), не трогает базу.
- Потолок гашения: из новых бонусов месяца на погашение уходит не более $debt\_recovery\_cap\_bps=5000$ (`50 %`); остальное выплачивается на руки.

Пример (не `PRJ-308`): $C_{rework}=4000$ (`€40.00`), $HELD_{fault}=2750$ → удержано $2750$, долг $-1250$. В следующем месяце новые надбавки $3000$: к гашению $\min(1250,\ \lfloor3000\cdot5000/10000\rfloor=1500)=1250$, на руки $1750$, долг `0`. Если бы новые надбавки были $2000$: к гашению $\min(1250,1000)=1000$, остаток долга $250$.

- **Увольнение:** непогашенный остаток записывается `DEBT_WRITE_OFF` и относится на `3. Buffer / AWP` как `unrecovered_loss`.
- Любое удержание создаётся как `PENDING_APPROVAL` и применяется после подтверждения `DIRECTOR` `[INV-06]`.

### 5.4. Разделение причин потерь

| Причина | Код | Кто платит | Санкции |
| :--- | :--- | :--- | :--- |
| Брак монтажа | `SELF_REWORK` / `REWORK_ASSIGNEE` | Удержание из `HELD` виновника | Да (только из надбавки) |
| Чужое повреждение | `THIRD_PARTY_DAMAGE` → `CLIENT_RECOVERY` | Клиент (счёт, `Node 4`) | Нет |
| Непереданное изменение ТЗ | `UNCOMMUNICATED_CHANGE` | `3. Buffer / AWP` | Нет |
| Недооценка нормы фирмой | `calibration_buffer` | `3. Buffer / AWP` по решению `DIRECTOR` | Нет |
| Изменение клиентом | `extra_work` / `SPEC_CHANGE_ALERT` | Клиент (счёт `VO`) | Нет |

### 5.5. `rework_advisor` — детерминированная оценка кандидатов

Для каждого кандидата $c$ вычисляется целочисленный балл:

$$S_c=100000\cdot[\text{queue}=1]+20000\cdot[\text{SAME\_SITE}]+5000\cdot[\text{GRADE\_FIT}]-8000\cdot[\text{GRADE\_MISMATCH}]-20000\cdot[\text{CRITICAL\_PATH\_RISK}]-200\cdot\min(30,\ km_c)-1000\cdot[\text{ZERO\_DEFECT\_ACTIVE}]$$

| Флаг | Смысл |
| :--- | :--- |
| `SAME_SITE` | Кандидат уже на объекте проекта (нет переезда) |
| `GRADE_FIT` | Грейд равен `recommended_grade` задачи |
| `GRADE_MISMATCH` | Грейд выше рекомендованного (риск `grade_mismatch_cost`) |
| `CRITICAL_PATH_RISK` | Кандидат занят на критическом пути других задач проекта |
| `OFF_SITE_TRAVEL` | Кандидат на другом объекте; `km_c` — расстояние |
| `BUSY_OTHER_SITE` | Недоступен на текущий момент (причина для перехода в `Очередь 2`) |
| `ZERO_DEFECT_ACTIVE` | У кандидата действует серия: надбавка увеличит стоимость |
| `ADMISSION_OK` | Допуск к этапу (`SOFT_WARNING`/`HARD_GATE`, `05`); при `HARD_GATE` без допуска кандидат исключается |

Сортировка: по убыванию $S_c$, при равенстве — по меньшему `employee_id`. Кандидат с `BUSY_OTHER_SITE` отображается, но `selectable = FALSE`.

**Два раздельных представления (RLS-split):**

| Представление | Видит | Поля | Деньги |
| :--- | :--- | :--- | :--- |
| `rework_advisor_ranks` | `SUPERVISOR`, `EE` | `rank`, `candidate`, `queue`, `w_rework_minutes_tenths`, `flags[]`, `selectable` | **Нет** (`[INV-04]`) |
| `rework_advisor_economics` | `DIRECTOR` | всё из `ranks` + `payout_cents`, `deduct_cents`, `net_company_effect_cents`, `grade_mismatch_cost_cents` | Да |

`SUPERVISOR` назначает исполнителя и вводит причину; решение фиксируется в `rework_cost_entries` и `payroll_audit_log`.

---

## 6. Оплата ИТР: `HOURLY_PLUS_QUALITY_BONUS`

Роли `ESTIMATOR`, `SUPERVISOR`, `EE`. Никаких процентов от маржи, комиссий со сметы и окладов без учёта времени.

### 6.1. Часы и маршрутизация затрат

Каждый отработанный час записывается в `itr_time_entries` с обязательной ссылкой на артефакт (`quote_version_id`, `project_id`, `task_id`, протокол `STAGE_6_TESTING_EAC`, визит `NEED_INSPECTION`, внутренний код работ).

| Запись | Куда относится затрата |
| :--- | :--- |
| `EE`: проверка топологии щитов, программирование `Shelly` / `DALI` / `KNX`, приборные испытания `STAGE_6_TESTING_EAC`, выпуск `SPEC_CHANGE_ALERT` | `5. Engineering & Supervision` проекта |
| `SUPERVISOR`: ежедневная приёмка QA, выезды по `NEED_INSPECTION`, вехи `Контур Б (milestone_checklist)`, фиксация `BLOCKED_BY_TRADE` / `PRE_EXISTING_DEFECT` | `5. Engineering & Supervision` проекта |
| `ESTIMATOR`: расчёт выигранного КП (`quote.status = APPROVED`) и утверждённых `VO` | `5. Engineering & Supervision` проекта |
| `ESTIMATOR`: КП со статусом `REJECTED` / `EXPIRED` | `6. Company Expenses`, подкатегория `Pre-Sales Estimating Overhead` |
| `EE` / `SUPERVISOR`: внутренние задачи (эталоны, калибровка приборов) | `6. Company Expenses` |

Оплата часа: $\text{ITR pay}=\operatorname{rnd}(\text{minutes}\cdot hourly\_rate\_cents,\ 60)$.

### 6.2. `itr_quality_bonus` (`PENDING_APPROVAL` → `APPROVED`)

$$\text{Bonus}=\left\lfloor \frac{\text{ITR pay}\cdot itr\_bonus\_target\_bps\cdot coefficient\_bps}{10000\cdot10000}\right\rfloor$$

$coefficient\_bps\in[0,10000]$ вычисляется детерминированно по метрикам (баллы за метрику суммируются до `10000`); итог утверждает `DIRECTOR` вручную.

| Роль | Метрики (баллы `bps`) | Снижение |
| :--- | :--- | :--- |
| `ESTIMATOR` | Полный обход комнат без пропусков (`3500`); заполненный `source_ref` на каждой позиции (`2500`); ноль обращений к `calibration_buffer` из-за ошибок объёмов (`4000`) | Пропуск точек при сверке с чертежом; неверный `wall_type`; ручные позиции вместо сборок |
| `SUPERVISOR` | `escaped_qa_defect = 0` (`5000`); соблюдение `verification_sla` (`2000`); честный выезд при нечитаемом фото (`1500`); своевременная фиксация `PRE_EXISTING_DEFECT` (`1500`) | `escaped_qa_defect`: `APPROVED`, затем дефект вскрылся на `STAGE_5_SECOND_FIX`, `STAGE_6_TESTING_EAC` или при сдаче; просрочка SLA; формальный аппрув без геометки/резкости |
| `EE` | Сдача `STAGE_6_TESTING_EAC` с первого раза (`4000`); достоверные видео-замеры `DEAD_TEST` / `UFH` (`3000`); своевременный `SPEC_CHANGE_ALERT` (`UNCOMMUNICATED_CHANGE = 0`, `3000`) | Ошибки селективности и нагрузок; аварии при пусконаладке; переделки из-за непереданных изменений |

Бонус проектных ИТР финансируется из `5. Engineering & Supervision` проекта (по предпродажной работе `ESTIMATOR` — из `6. Company Expenses`), не затрагивая `2. Motivation` бригады.

---

## 7. `eop_bonus` — финальный бонус проекта

Условие (проверяется после сдачи и закрытия гарантийных замечаний):

$$(\text{Actual Base}+\text{Actual Bonuses})\ \le\ (\text{Planned BWP}+\text{Planned Motivation})\ \ \wedge\ \ \text{Remaining Buffer}>0$$

где $\text{Actual Base}=\sum B_{worked}$ по проекту, $\text{Actual Bonuses}=$ надбавки сверх базы + `zero_defect_bonus` − удержания; плановые значения — с учётом утверждённых `extra_work` и `CALIBRATION_GRANT`.

Распределение (после подтверждения `DIRECTOR`, `PENDING_APPROVAL`):

1. Пул бригады $Pool=\lfloor Buffer_{rem}\cdot eop\_crew\_share\_bps/10000\rfloor$ — потолок списания с учётом взносов работодателя: $Wages=\lfloor Pool\cdot10000/(10000+employer\_burden\_bps)\rfloor$, $Burden=\lfloor Wages\cdot employer\_burden\_bps/10000\rfloor$ (каноническое целочисленное отсечение `floor`, `05_HR_AND_ASSETS.md` §8.3), $Draw=Wages+Burden\le Pool$.
2. $Wages$ делится между участниками проекта пропорционально их сдельной стоимости методом наибольшего остатка (§2.5).
3. Остаток $Buffer_{rem}-Draw$ переходит в `7. Margin`.

Условие проверяет суммарный прямой труд, поэтому быстрая и медленная бригада не создают перекос между собой.

---

## 8. `Rules Engine` (`rules_versions`)

`Rules Engine` — отдельный слой версионированных значений (`rules_versions.parameters jsonb NOT NULL`, обязательные ключи — §2.3). Жизненный цикл строго односторонний: `DRAFT -> ACTIVE -> RETIRED`. После активации запись неизменяема и не удаляется `[INV-03]` (`fn_rules_versions_immutable`): запрещены `DELETE`, изменение `parameters`, `version_label`, `organization_id`, `activated_at` и возврат в `DRAFT`; единственное допустимое изменение — `ACTIVE -> RETIRED` с установкой `retired_at`. Новая версия создаётся с `effective_from`. Каждый слепок, бюджет, версия сметы и расчётный период хранит `rules_version_id` с `REFERENCES rules_versions(id) ON DELETE RESTRICT`.

Группы параметров: денежные ставки и доли карманов (§2.3), холды по категориям, ставки `ITR`, пороги `price_drift_bps`, режимы НДС Кипра (`ART_11B_REVERSE_CHARGE` `0`, `STANDARD_CY_19` `1900`, `REDUCED_CY_5` `500`), потолок гашения долга, серии `zero_defect`, доля `eop`, флаги функций (`mentorship_bonus = OFF`), `mask_norms_in_field_app` по умолчанию, физические хвосты и коэффициенты запаса длин. Активация новой версии выполняется только `DIRECTOR` (`rules.%`) с `reason`.

---

## 9. Сквозная аналитика (`end_to_end_analytics`) — 5 срезов

| № | Срез | Содержание | Источники |
| :---: | :--- | :--- | :--- |
| `1` | `P&L Waterfall` | Выручка → `0. Materials` → `1..7` с планом, планом после изменений, фактом и отклонением | `budget_pockets`, `ledger_transactions` |
| `2` | `Loss Attribution Matrix` | Четыре первопричины: ошибка сметы (`calibration_buffer`), брак (`rework_cost_overrun`), переплата за грейд (`grade_mismatch_cost`), чужие повреждения (`CLIENT_RECOVERY`); плюс `UNCOMMUNICATED_CHANGE` | `rework_cost_entries`, `[CTR-05]` |
| `3` | Калибровка норм и `Estimation Feedback Loop` | Сверка `seeded_norm_minutes_tenths` с `norm_benchmark_sessions`; доля переделок против нормы; предложения по подкатегориям каталога | `[CTR-04]`, `Node 2` |
| `4` | Качество и чек-листы | Топ проваленных пунктов `Контур А` / `Контур Б`; `verification_sla`; доля фото с флагом `NO_EXIF` | `Node 2` |
| `5` | ИТР и `performance_escalation` | `escaped_qa_defect`, SLA, точность смет, `itr_quality_bonus`; сигналы эскалации по бригаде (`GREEN` / `AMBER` / `RED`) | `itr_time_entries`, `Node 5` |

Все срезы — только для `DIRECTOR` (`DIRECTOR_VIEW`); `SUPERVISOR` и `EE` видят срезы `3` и `4` без денежных полей.

---

## 10. Эталонная симуляция `PRJ-308` (сквозной пересчёт по ежемесячной зарплате Кипра и `0 + 7 Pockets`)

**Объект:** электромонтаж частного дома «Сосновый», `180 м²`. **Режим:** `LIVE`. **Горизонт:** `21` рабочий день (`2026-10-05` .. `2026-11-02`), **два** месячных расчёта: `2026-10` и `2026-11`. Все суммы — без НДС, в евро; внутреннее представление — целые центы `[INV-01]`.
Стоимость `ESTIMATION_FEE_SKU` и часы `ESTIMATOR` по этому КП ведутся отдельным подучётом `ENGINEERING_SERVICE` (§2.4) и в сумму договора `€5,200.00` не входят.

### 10.1. Участники и параметры

Параметры правил — §2.3 (`rules_versions v1.0`). Режим `mask_norms_in_field_app = FALSE` (нормы уже сверены, `WORKER_VIEW` показывает свои задачи и объём).

| Роль | Сотрудник | `base_daily_rate_cents` | Дневная норма | Режим оплаты | Роль в проекте |
| :--- | :--- | ---: | ---: | :--- | :--- |
| `AE` | Андрей | `12000` | `8.0` н/ч | `PIECEWORK_WITH_BASE_FLOOR` | Щит, разметка, неделимая трасса |
| `E` | Дмитрий | `10000` | `7.0` н/ч | `PIECEWORK_WITH_BASE_FLOOR` | Трассы, допработы, `Очередь 2 (REWORK_ASSIGNEE)` |
| `EM` | Максим | `8500` | `6.0` н/ч | `PIECEWORK_WITH_BASE_FLOOR` | Подрозетники под лазер, трассы |
| `EE` | Игорь | `3000` в час | — | `HOURLY_PLUS_QUALITY_BONUS` | `Контур Б` щита, испытания |
| `SUPERVISOR` | Сергей | `1800` в час | — | `HOURLY_PLUS_QUALITY_BONUS` | Ежедневная приёмка |
| `DIRECTOR` | Владелец | — | — | — | Утверждения, `end_to_end_analytics` |

### 10.2. День 0 — смета и раскладка по карманам

Одна замороженная версия сметы (`quote_versions`), `Historical Freeze` `[INV-03]`. Проекции:

| Позиция (`line`) | Этап (категория) | `WORKER_VIEW` | `ENGINEERING_VIEW` | `CLIENT_VIEW` | `DIRECTOR_VIEW` |
| :--- | :--- | :--- | :--- | ---: | :--- |
| `EST-101` Трассы (`600` м) | `STAGE_3_CABLING` | `0.05` н/ч/м, холд `5000` bps, `Контур А` (3 пункта) | `30.0` н/ч, `recommended_grade` `EM`/`E`, веха до зашивки | €1,350.00 | Раскладка ниже |
| `EST-102` Подрозетники под лазер (`100` шт.) | `STAGE_1_BOXES` | `0.12` н/ч/шт, холд `10000` bps, `Контур А` (3 пункта) | `12.0` н/ч, веха лазер после штукатурки | €580.00 | Раскладка ниже |
| `EST-201` Сборка главного щита (`40` модулей) | `STAGE_4_DB_ENCLOSURES` | `0.25` н/ч/мод., холд `10000` bps, `Контур А` (4 пункта) | `10.0` н/ч, `recommended_grade` `AE`, `ELECTRICAL_TEST` + реле | €520.00 | Раскладка ниже |
| `EST-301` Чистовой монтаж (`80` шт.) | `STAGE_5_SECOND_FIX` | `0.15` н/ч/шт, холд `2500` bps, `Контур А` (3 пункта) | `12.0` н/ч, `FINAL_HANDOVER` | €550.00 | Раскладка ниже |
| `MAT-ALL` Материалы | `MATERIAL_SUPPLY` | — | — | €2,200.00 | Закупка €2,000.00, наценка €200.00 (`1000` bps) |
| **Итого** | | | **`64.0` н/ч** (`V = €1,280.00`) | **€5,200.00** | |

`EE` Игорь добавляет к `EST-201` один индивидуальный пункт в `Контур Б (milestone_checklist)`: «Проверка уставки реле напряжения».

**Раскладка строк по карманам (центы → евро):**

| Строка | $V$ | `1. BWP` | `2. Motivation` | `3. Buffer / AWP` | `4. Taxes` | `5. Eng & Sup` | `6. Company Exp.` | `7. Margin` | Сумма $=C$ |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `EST-101` | 600.00 | 450.00 | 156.00 | 60.00 | 190.80 | 30.00 | 185.28 | 277.92 | 1,350.00 |
| `EST-102` | 240.00 | 180.00 | 62.40 | 24.00 | 76.32 | 12.00 | 90.11 | 135.17 | 580.00 |
| `EST-201` | 200.00 | 150.00 | 52.00 | 20.00 | 63.60 | 10.00 | 89.76 | 134.64 | 520.00 |
| `EST-301` | 240.00 | 180.00 | 62.40 | 24.00 | 76.32 | 12.00 | 78.11 | 117.17 | 550.00 |
| Σ работы | **1,280.00** | **960.00** | **332.80** | **128.00** | **407.04** | **64.00** | **443.26** | **664.90** | **3,000.00** |
| `MAT-ALL` | | `0. Materials` **2,000.00** | | | | | 80.00 | 120.00 | 2,200.00 |
| **Σ бюджет** | | `0:` 2,000.00; `1:` 960.00 | `2:` 332.80 | `3:` 128.00 | `4:` 407.04 | `5:` 64.00 | `6:` 523.26 | `7:` 784.90 | **5,200.00** |

Проверка замкнутости: $2000.00+960.00+332.80+128.00+407.04+64.00+523.26+784.90=5200.00$.
Плановая валовая доля `6.+7.` — `€1,308.16`; плановая `7. Margin` — `€784.90`.

Открывается месяц `2026-10`; на `Synology NAS` создаётся каталог `org/{org_id}/projects/PRJ-308/daily/`.

### 10.3. Хронология

| День | Дата | Событие | Эффект на леджер и карманы |
| :---: | :--- | :--- | :--- |
| `1` | `2026-10-05` | Андрей и Максим вместе тянут магистраль в цоколе (`EST-101`, `200` м = `10.0` н/ч) — неделимая задача, `task_crew_splits` `6000 / 4000` bps → `6.0` н/ч Андрею и `4.0` н/ч Максиму. Максим один: `60` м спален (`3.0` н/ч). `Контур А` трасс: (1) проверены актуальные изменения чертежа и привязка на месте; (2) кабель закреплён с проектным шагом; (3) концы заведены с запасом; (4) маркировка концов [фото]. Офлайн в цоколе: 6 снимков встроенной камерой `720p`; GPS-фиксации в подвале нет, один снимок получает метку `NO_EXIF`, пять — `VERIFIED`. `SUPERVISOR` вечером: `APPROVED` в пределах `verification_sla` | Принятый объём записывается в `[CTR-04]`; надбавка рассчитывается только по итогам месяца |
| `2` | `2026-10-06` | Максим: `80` подрозетников (`EST-102`, `9.6` н/ч), `Контур А` закрыт. Андрей: `32` из `40` модулей щита (`8.0` н/ч); пункт «подключение аппаратов» не закрыт — реле напряжения не привёз клиент → `BLOCKED_BY_TRADE` (`Zero Unpaid Idle`: база за часы сохраняется) | Холды `EST-102` и `EST-201` остаются в `HELD` |
| `3`–`5` | `2026-10-07`..`09` | Дмитрий (`D3`, `D4`) — остаток трасс `EST-101` (`12.0` н/ч, `6.0` н/ч в день). Максим (`D3`..`D5`) — `5.0` н/ч трасс + `20` подрозетников (`2.4` н/ч) | — |
| `6`–`7` | `2026-10-12`..`13` | `extra_work`: Андрей отправляет `2-Tap Voice VO` с фото траншеи **до** начала работ; `SUPERVISOR` оценивает `4.0` н/ч; `DIRECTOR` добавляет в `CLIENT_VIEW` **+€180.00** (работы €120.00 + материалы €60.00 по цене закупки, `markup_bps = 0`, `reason = VO_AT_COST`). Позиция `EXT-01` появляется у бригады с холдом `0`; Дмитрий выполняет за `4` часа. Реле привезли, схема сложнее типовой → `DIRECTOR` выдаёт `CALIBRATION_GRANT` `+2.0` н/ч (`€40.00`) из `3. Buffer / AWP` в подкарман `2. Motivation` категории `STAGE_4_DB_ENCLOSURES` | Бюджет проекта растёт на `€180.00`; буфер `3.` уменьшается на `40.00` |
| `10` | `2026-10-16` | `SUPERVISOR` закрывает `Контур Б` по трассам `EST-101` до зашивки | `HOLD_RELEASE` холдов `EST-101` (Андрей `10.00`, Максим `13.75`, Дмитрий `26.25`) |
| `14`–`16` | `2026-10-22`..`26` | Веха `AFTER_PLASTER` для `EST-102`: найдено `10` точек. `4` — расколоты штукатурами (`THIRD_PARTY_DAMAGE`): сверка с `VERIFIED`-снимком `D2` → `CLIENT_RECOVERY`, **+€25.00** клиенту, Максим не штрафуется. `6` — завалены по плоскости (`REWORK`, `failed_checklist_item = «Вылет кромок в плоскости стены»`, виновник Максим): `batch_defect_rate_bps = 6 × 10000 / 80 = 750` (сдача Максима дня `2`, `80` подрозетников) и `node_total_defect_rate_bps = 6 × 10000 / 100 = 600` (все `100` подрозетников проекта) | $W_{rework}=6\times0.12=0.72$ н/ч $=$ `432` десятых минуты (`w_rework_minutes_tenths`), $C_{rework}=\lfloor 432\cdot 2000/600\rfloor=1440$ центов $=\text{€}14.40$ |
| `16` | `2026-10-26` | `rework_advisor` (см. ниже). `SUPERVISOR` назначает Дмитрия в `Очередь 2 (REWORK_ASSIGNEE)`, причина `BUSY_OTHER_SITE`. Дмитрий за `2` часа восстанавливает `4` точки (`0.48` н/ч, `REC-01`: `CLIENT_RECOVERY`, этап `STAGE_1_BOXES`, `task_origin_kind = 'CLIENT_RECOVERY'`, холд `0 bps` — надбавка `AVAILABLE` сразу после `APPROVED` от `SUPERVISOR`) и переделывает `6` (`0.72` н/ч) | `REWORK_DEDUCT −14.40` из `HELD` Максима по `EST-102` (`27.50 → 13.10`); `HOLD_RELEASE 13.10`; серия `zero_defect_bonus` Максима обнулена |
| `17` | `2026-10-27` | Андрей `4` часа: оставшиеся `8` модулей (`2.0` н/ч по смете + `2.0` н/ч `CALIBRATION_GRANT`); `Контур А` закрыт на `100 %` | — |
| `18` | `2026-10-28` | `EE` Игорь проходит `Контур Б` `ELECTRICAL_TEST` (протяжка клемм, сопротивление изоляции `> 500 МОм`, петля «фаза–ноль», индивидуальный пункт «уставка реле `195–250 В`», тест под нагрузкой; `0` замечаний) | `HOLD_RELEASE` `EST-201` Андрея (`26.67 + 13.33`); узел №`12` подряд без брака при `streak_before = 11 >= 10` → `ZERO_DEFECT_BONUS` `+4.00` (база — принятая сдача остатка `EST-201`, `task_submission_piece_cents = 8000`: `8000 × 500 / 10000 = 400`) |
| `20` | `2026-10-30` | Дмитрий (`7` часов): `40` механизмов `EST-301` (`6.0` н/ч) | Холд `2500` bps остаётся до `FINAL_HANDOVER` |
| `—` | `2026-10-31` | Закрытие месяца `2026-10`: `OPEN → CALCULATED → APPROVED → LOCKED`; выплата `2026-11-05` | Строки периода заморожены `[INV-03]` |
| `21` | `2026-11-02` | Максим (`8` часов): `40` механизмов `EST-301` (`6.0` н/ч). `SUPERVISOR` подписывает `FINAL_HANDOVER` | `HOLD_RELEASE` холдов `EST-301` (Максим `8.75`, Дмитрий `6.56`) |
| `—` | `2026-11-30` | Закрытие месяца `2026-11` | Выплата `2026-12-04` |

**`rework_advisor` (день 16).** Баллы по §5.5; «пульт `SUPERVISOR`» (`rework_advisor_ranks`) показывает ранг, `w_rework_minutes_tenths` (`432` десятых минуты на `6` точек: `0.72` н/ч $=43.2$ мин; `432 × 2000 / 600 = 1440` центов $=$ `€14.40` видны только `DIRECTOR`) и флаги без денег; «пульт `DIRECTOR`» (`rework_advisor_economics`) — эффект в евро.

| Ранг | Кандидат | Очередь | Флаги | Балл | `selectable` | Нетто-эффект для компании (`DIRECTOR`) |
| :---: | :--- | :--- | :--- | ---: | :---: | ---: |
| `1` | Максим (`EM`) | `Очередь 1 (SELF_REWORK)` | `GRADE_FIT`, `BUSY_OTHER_SITE` | `105000` | `FALSE` | `€0.00` (бонусов `0`, удержание `−14.40`) |
| `2` | Дмитрий (`E`) | `Очередь 2 (REWORK_ASSIGNEE)` | `SAME_SITE`, `GRADE_FIT` | `25000` | `TRUE` | `€0.00` (выплата `+14.40` покрыта удержанием) |
| `3` | Олег (`EM`) | `Очередь 2 (REWORK_ASSIGNEE)` | `GRADE_FIT`, `OFF_SITE_TRAVEL` (`18` км), `ZERO_DEFECT_ACTIVE` | `400` | `TRUE` | `−€0.72` и дорога |
| `4` | Андрей (`AE`) | `Очередь 2 (REWORK_ASSIGNEE)` | `SAME_SITE`, `GRADE_MISMATCH`, `CRITICAL_PATH_RISK` | `−4000` | `TRUE` | риск по срокам |

### 10.4. Месячный расчёт: `2026-10`

`B` — база по часам; `P` — сделка (`R = 20.00 €/н/ч`); `E = max(0, P − B)`.

| Сотрудник | Отработано | $B_{worked}$ | $P_{piece}$ | $E$ | Холд (в `HELD`) | Удержание / бонус | `AVAILABLE` в выплату `2026-10` | Взносы `30.00 %` |
| :--- | ---: | ---: | ---: | ---: | ---: | :--- | ---: | ---: |
| Андрей (`AE`) | `20.0` ч (`8+8+4`) | 300.00 | 360.00 | 60.00 | 50.00 (все снятые вехами `D10`, `D18`) | `ZERO_DEFECT_BONUS +4.00` | **364.00** | 109.20 |
| Максим (`EM`) | `40.0` ч (`5×8`) | 425.00 | 480.00 | 55.00 | 41.25 (снято: `13.75` на `D10`, `27.50 − 14.40` на `D16`) | `REWORK_DEDUCT −14.40` | **465.60** | 139.68 |
| Дмитрий (`E`) | `29.0` ч (`8+8+4+2+7`) | 362.50 | 464.00 | 101.50 | 32.81 (`26.25` снято на `D10`; `6.56` остаётся) | — | **457.44** | 137.23 |
| **Итого field** | | 1,087.50 | 1,304.00 | 217.00 | | | **1,287.04** | **386.11** |

Детали сделки:

| Сотрудник | Состав $P_{piece}$ (`€`) | Распределение $E$ по задачам (`€`) |
| :--- | :--- | :--- |
| Андрей | `EST-101` 120.00 (`6.0` н/ч); `EST-201` 160.00 (`8.0`); `EST-201` остаток 80.00 (`4.0`) | `20.00` / `26.67` / `13.33` |
| Максим | `EST-101` 240.00 (`12.0`); `EST-102` 240.00 (`12.0`) | `27.50` / `27.50` |
| Дмитрий | `EST-101` 240.00 (`12.0`); `EXT-01` 80.00 (`4.0`); `REWORK` 14.40 (`0.72`); `REC-01` 9.60 (`0.48`); `EST-301` 120.00 (`6.0`) | `52.50` / `17.50` / `3.15` / `2.10` / `26.25` |

Проверка **правила предельной стоимости** (§5.2): без переделки $E_{Dmitry}=87.10$, с переделкой $101.50$, то есть $M=14.40=D$ — остаток $D-M=0$. Проверка `CALIBRATION_GRANT`: без выдачи $E_{Andrey}=20.00$, с выдачей $60.00$, то есть расход буфера $=40.00$ — ровно выданная сумма.

**ИТР за `2026-10`** (`HOURLY_PLUS_QUALITY_BONUS`): Игорь `1.0` ч × `30.00` = `30.00`; Сергей `1.5` ч × `18.00` = `27.00`; `itr_quality_bonus` при $coefficient\_bps=10000$ и `itr_bonus_target_bps = 1500`: `4.50 + 4.05 = 8.55` (`escaped_qa_defect = 0`, SLA соблюдён); всего `65.55`, взносы `19.66` (`floor(6555 × 3000 / 10000) = 1966`). Источник — `5. Engineering & Supervision` проекта.

### 10.5. Месячный расчёт: `2026-11`

| Сотрудник | Отработано | $B_{worked}$ | $P_{piece}$ | $E$ | Холд | К выплате `2026-11` | Взносы |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Максим (`EM`) | `8.0` ч | 85.00 | 120.00 | 35.00 | `8.75` (снят `FINAL_HANDOVER`) | **120.00** | 36.00 |
| Дмитрий (`E`) | `0.0` ч | 0.00 | 0.00 | 0.00 | `HOLD_RELEASE` `6.56` с `2026-10` | **6.56** | 1.96 |

Взносы работодателя считаются каноническим целочисленным отсечением `floor` (`05_HR_AND_ASSETS.md` §8.3): `(gross_taxable_cents * employer_burden_bps) / 10000n`; например, Дмитрий `2026-11`: `656 × 3000 / 10000 = 196` центов. `employer_burden_bps = 3000` в `PRJ-308` и состав ставок в `05` — модельные эталонные значения до подтверждения бухгалтером.

Суммарный прямой труд проекта: $\text{field}=1287.04+126.56=1413.60$; налоги `4. Taxes` факт: $386.11+36.00+1.96+19.66=443.73$.

**`mentorship_bonus = €0.00 [OFF]`** (`feature_flag = OFF`, записей в леджере нет).

### 10.6. Сквозной `P&L Waterfall` (срез `1`): выручка `€5,200.00 → €5,405.00`

Выручка: `5,200.00` (договор) `+ 120.00` (`extra_work`, работы) `+ 60.00` (`extra_work`, материалы по закупке) `+ 25.00` (`CLIENT_RECOVERY`) $=\textbf{5,405.00}$.

| Карман | План день 0 | План после изменений | Факт | Отклонение (факт − план после изменений) | Причина |
| :--- | ---: | ---: | ---: | ---: | :--- |
| `0. Materials` | 2,000.00 | 2,060.00 | 2,060.00 | 0.00 | `+60.00` на `EXT-01` |
| `1. BWP` | 960.00 | 1,027.20 | 1,172.50 | +145.30 | База за часы выше нормативной доли: бригада была на объекте дольше плановых дней |
| `2. Motivation` | 332.80 | 396.09 | 241.10 | −154.99 | Надбавки `251.50` + `ZERO_DEFECT_BONUS 4.00` − удержание `14.40`; план включает `CALIBRATION_GRANT 40.00` |
| `3. Buffer / AWP` | 128.00 | 96.96 | 96.96 | 0.00 | Остаток: `128.00 + 8.00 + 0.96 − 40.00` (кандидат `eop_bonus`) |
| `4. Taxes` | 407.04 | 435.53 | 443.73 | +8.20 | Взносы `30.00 %` на фактические выплаты (`floor` по каждой выплате) |
| `5. Eng & Supervision` | 64.00 | 68.48 | 65.55 | −2.93 | `57.00` часов + `8.55` бонус качества |
| `6. Company Expenses` | 523.26 | 528.28 | 528.28 | 0.00 | Фиксированная доля при `Freeze` |
| `7. Margin` | 784.90 | 792.46 | **796.88** | +4.42 | Сумма отклонений `0..6` (`+145.30 −154.99 +8.20 −2.93`) |
| **Итого** | **5,200.00** | **5,405.00** | **5,405.00** | **0.00** | Замкнутость выполнена |

`6. Company Expenses` + `7. Margin` фактически `€1,325.16` (`24.52 %` выручки); `7. Margin` — `14.74 %`. Прямой труд `1. + 2.` $=1172.50+241.10=1413.60$.

### 10.7. Срез `2`: `Loss Attribution Matrix`

| Первопричина | Сумма | Комментарий |
| :--- | ---: | :--- |
| Ошибка сметы (`calibration_buffer`) | `€40.00` | `EST-201`, схема сложнее типовой; расход буфера = выданные минуты |
| Брак монтажа (`rework_cost_overrun`) | `€14.40` брутто → `€0.00` нетто | Удержано у виновника Максима, выплачено Дмитрию |
| Переплата за грейд (`grade_mismatch_cost`) | `€0.00` | `rework_advisor` не отдал задачу уровня `EM` специалисту `AE` |
| Чужие повреждения (`CLIENT_RECOVERY`) | затраты `€9.60`, клиенту `€25.00` | Чистый плюс `+€15.40` благодаря фотоархиву |
| `UNCOMMUNICATED_CHANGE` | `€0.00` | Все изменения подтверждены `SPEC_CHANGE_ALERT` |
| `mentorship_bonus` | `€0.00 [OFF]` | Флаг выключен |

### 10.8. Срезы `3`, `4`, `5`

- **Срез `3` (`Estimation Feedback Loop`):** `EST-102` — `seeded_norm = 0.12` н/ч/шт, согласованный замер `norm_benchmark_sessions` дал `0.105` н/ч/шт (норма адекватна, запас мотивирует на скорость); фактическое время переделки `0.22` н/ч/шт против `0.12`. `EST-201` — факт превысил план на `2.0` н/ч из `10.0` (`2000` bps): система предлагает подкатегорию `assembly` «Щит с автоматикой» с нормой `0.30` н/ч/модуль.
- **Срез `4` (качество):** №1 проваленный пункт — «Вылет кромок в плоскости стены» (`6` шт., `EST-102`); среднее время приёмки `SUPERVISOR` `4.5` ч при `verification_sla = 24` ч; доля снимков с `NO_EXIF` `3.2 %` (`1` из `31`).
- **Срез `5` (ИТР и эскалация):** `escaped_qa_defect = 0`, SLA соблюдён. Условия `performance_escalation` определены только в `05_HR_AND_ASSETS.md` §9.1 (единственный дом); здесь — только входные метрики `PRJ-308`: `monthly_piece_to_base_bps` Андрей `36000 × 10000 / 30000 = 12000`, Максим `48000 × 10000 / 42500 = 11294`, Дмитрий `46400 × 10000 / 36250 = 12800`; брак Максима `batch_defect_rate_bps = 750` (`6 / 80`, сдача дня `2`) и `node_total_defect_rate_bps = 600` (`6 / 100`, все подрозетники проекта); `bonus_debt = 0.00` → сигналов нет, статус `GREEN` у всей бригады.

### 10.9. `eop_bonus` (иллюстрация, `PENDING_APPROVAL`)

Условие: фактический труд `1413.60` $\le$ план `1,027.20 + 396.09 = 1,423.29` — выполнено; остаток буфера `96.96` (`9696` центов) `> 0`. При `eop_crew_share_bps = 5000` (§7): $Pool=\lfloor 9696\cdot5000/10000\rfloor=4848$; $Wages=\lfloor 4848\cdot10000/13000\rfloor=3729$ (`37.29`); $Burden=\lfloor 3729\cdot3000/10000\rfloor=1118$ (`11.18`); списание из `3. Buffer / AWP` $Draw=3729+1118=4847$ (`48.47`). Распределение зарплаты по сдельной стоимости (Андрей `36000`, Максим `60000`, Дмитрий `46400`): `9.43` / `15.71` / `12.15` (метод наибольшего остатка, сумма `37.29`). Остаток буфера $9696-4847=4849$ (`48.49`) → `7. Margin`: итоговая `7. Margin` $=796.88+48.49=845.37$.

Замкнутость после `eop_bonus` (центы): `206000 + 117250 + (24110 + 3729) + 0 + (44373 + 1118) + 6555 + 52828 + 84537 = 540500`.

---

## 11. Node 3 + `Rules Engine`: PostgreSQL DDL

Единая база (`0001_initial_schema.sql`), блоки применяются после ядра идентичности `Node 5`. Все таблицы: `organization_id`, `id uuid default public.gen_uuid_v7()`, `FORCE ROW LEVEL SECURITY`, `-- @invariant [INV-xx]`.

### 11.1. Типы

```sql
-- @invariant [INV-08]
create type pocket_key as enum (
  'P0_MATERIALS','P1_BWP','P2_MOTIVATION','P3_BUFFER_AWP','P4_TAXES',
  'P5_ENG_SUPERVISION','P6_COMPANY_EXPENSES','P7_MARGIN');
-- Shared ENUM cost_class declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM installation_stage declared in 00_MASTER_CONTEXT §4.3 (ключ изоляции 2. Motivation)
-- Shared ENUM task_origin_kind declared in 00_MASTER_CONTEXT §4.3
create type rules_status as enum ('DRAFT','ACTIVE','RETIRED');
create type budget_status as enum ('PLANNED','ACTIVE','CLOSED');
create type payroll_status as enum ('OPEN','CALCULATED','APPROVED','LOCKED','PAID');
create type payroll_mode as enum ('SHADOW','LIVE');
create type ledger_bucket as enum ('AVAILABLE','HELD','DEBT');
create type ledger_tx_type as enum (
  'BASE_ACCRUAL','PIECE_EXCESS_AVAILABLE','PIECE_EXCESS_HELD','HOLD_RELEASE',
  'ZERO_DEFECT_BONUS','REWORK_DEDUCT','REWORK_FUNDING_CREDIT','BONUS_DEBT_OPEN',
  'BONUS_DEBT_RECOVERY','DEBT_WRITE_OFF','CALIBRATION_GRANT','OVERTIME_APPROVED',
  'EOP_BONUS','PAYOUT','ADJUSTMENT_APPROVED');
-- Shared ENUM approval_status declared in 00_MASTER_CONTEXT §4.3
create type rework_queue as enum ('SELF_REWORK','REWORK_ASSIGNEE');
create type rework_cause as enum (
  'SELF_DEFECT','THIRD_PARTY_DAMAGE','UNCOMMUNICATED_CHANGE','CALIBRATION','CLIENT_CHANGE');
create type itr_cost_target as enum ('P5_ENG_SUPERVISION','P6_PRESALES_OVERHEAD','P6_INTERNAL');
create type itr_role as enum ('ESTIMATOR','SUPERVISOR','EE');
```

### 11.2. `Rules Engine`

```sql
-- @invariant [INV-03]
create table rules_versions (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  version_label    text not null,                       -- 'v1.0'
  status           rules_status not null default 'DRAFT',
  effective_from   date not null,
  parameters       jsonb not null,                      -- ключи из §2.3, значения bigint/integer в виде числа
  activated_by     uuid references employees(id),
  activated_at     timestamptz,
  retired_at       timestamptz,
  reason           text,
  created_at       timestamptz not null default now(),
  unique (organization_id, version_label),
  check (status <> 'ACTIVE' or (activated_by is not null and activated_at is not null and reason is not null)),
  check ((status = 'RETIRED') = (retired_at is not null))
);
create unique index rules_one_active_per_date on rules_versions (organization_id, effective_from)
  where status = 'ACTIVE';

-- [INV-03]: строго односторонний цикл DRAFT -> ACTIVE -> RETIRED
create function fn_rules_versions_immutable() returns trigger language plpgsql as $$
begin
  if old.status in ('ACTIVE','RETIRED') then
    if tg_op = 'DELETE' then
      raise exception 'HistoricalFreezeError: rules_versions % is % and cannot be deleted', old.id, old.status using errcode = 'P0001';
    end if;
    -- единственное допустимое изменение: ACTIVE -> RETIRED с установкой retired_at
    if not (old.status = 'ACTIVE' and new.status = 'RETIRED' and new.retired_at is not null
            and (to_jsonb(new) - 'status' - 'retired_at') = (to_jsonb(old) - 'status' - 'retired_at')) then
      raise exception 'HistoricalFreezeError: rules_versions % is % (parameters, version_label, organization_id, activated_at are frozen; DRAFT rollback forbidden)',
        old.id, old.status using errcode = 'P0001';
    end if;
    return new;
  end if;
  -- old.status = 'DRAFT': правки и удаление допустимы; из DRAFT можно перейти только в ACTIVE
  if tg_op = 'UPDATE' and new.status = 'RETIRED' then
    raise exception 'RulesTransitionError: DRAFT -> RETIRED is not allowed' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger trg_rules_versions_immutable before update or delete on rules_versions
  for each row execute function fn_rules_versions_immutable();
```

### 11.3. Бюджет проекта

```sql
-- @invariant [INV-08]
create table project_budgets (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  project_id       uuid not null,                       -- projects(id), Node 1 (shared identity key)
  quote_version_id uuid not null,                       -- ссылка по значению, слепок [CTR-02]
  rules_version_id uuid not null references rules_versions(id) on delete restrict,
  revenue_cents    bigint not null check (revenue_cents >= 0),
  status           budget_status not null default 'PLANNED',
  row_version      bigint not null default 1,
  created_at       timestamptz not null default now(),
  closed_at        timestamptz,
  unique (organization_id, project_id)
);

create table budget_pockets (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  budget_id        uuid not null references project_budgets(id),
  pocket           pocket_key not null,
  stage            installation_stage,                   -- обязателен только для P2_MOTIVATION
  planned_day0_cents   bigint not null default 0,
  planned_cents        bigint not null default 0,        -- план после утверждённых изменений
  actual_cents         bigint not null default 0,
  row_version      bigint not null default 1,
  created_at       timestamptz not null default now(),
  check ((pocket = 'P2_MOTIVATION') = (stage is not null)),
  unique (budget_id, pocket, stage)
);

create table budget_line_allocations (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  budget_id        uuid not null references project_budgets(id),
  line_id          uuid not null,                        -- quote_lines.id по значению ([CTR-02])
  cost_class       cost_class not null,
  stage            installation_stage,
  client_price_cents bigint not null,
  norm_minutes_tenths integer not null default 0 check (norm_minutes_tenths >= 0),
  norm_value_cents bigint not null default 0,
  p0_cents bigint not null default 0, p1_cents bigint not null default 0,
  p2_cents bigint not null default 0, p3_cents bigint not null default 0,
  p4_cents bigint not null default 0, p5_cents bigint not null default 0,
  p6_cents bigint not null default 0, p7_cents bigint not null default 0,
  client_supplied  boolean not null default false,
  created_at       timestamptz not null default now(),
  -- чистота карманов
  check (cost_class <> 'ENGINEERING_SERVICE' or (p1_cents = 0 and p2_cents = 0)),
  check (cost_class <> 'MATERIAL_SUPPLY' or (p1_cents = 0 and p2_cents = 0 and p3_cents = 0 and p4_cents = 0 and p5_cents = 0)),
  check (cost_class <> 'FIELD_LABOR' or p0_cents = 0),
  check (not client_supplied or (cost_class <> 'MATERIAL_SUPPLY') or (p0_cents = 0 and client_price_cents = 0)),
  -- замкнутость строки
  check (p0_cents + p1_cents + p2_cents + p3_cents + p4_cents + p5_cents + p6_cents + p7_cents = client_price_cents),
  unique (budget_id, line_id)
);

create table budget_transfers (                         -- CALIBRATION_GRANT и прочие переводы между карманами
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  budget_id        uuid not null references project_budgets(id),
  from_pocket      pocket_key not null,
  to_pocket        pocket_key not null,
  stage            installation_stage,
  amount_cents     bigint not null check (amount_cents > 0),
  grant_norm_minutes_tenths integer,
  task_id          uuid,
  status           approval_status not null default 'PENDING_APPROVAL',
  reason           text not null,
  decided_by       uuid references employees(id),
  decided_at       timestamptz,
  created_at       timestamptz not null default now(),
  check (from_pocket <> to_pocket),
  check (to_pocket <> 'P2_MOTIVATION' or stage is not null)
);

create function fn_budget_balanced(p_budget uuid) returns boolean language sql stable as $$
  select coalesce(sum(actual_cents),0) = (select revenue_cents from project_budgets where id = p_budget)
  from budget_pockets where budget_id = p_budget;
$$;
```

### 11.4. Зарплата и леджер

```sql
-- @invariant [INV-05]
create table payroll_runs (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  period_key       text not null check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  mode             payroll_mode not null default 'SHADOW',
  status           payroll_status not null default 'OPEN',
  rules_version_id uuid not null references rules_versions(id) on delete restrict,
  approved_by      uuid references employees(id),
  approved_at      timestamptz,
  payout_date      date,
  row_version      bigint not null default 1,
  created_at       timestamptz not null default now(),
  unique (organization_id, period_key, mode)          -- ровно одна выплата в месяц на режим
);

create table payroll_entries (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  payroll_run_id   uuid not null references payroll_runs(id),
  employee_id      uuid not null references employees(id),
  worked_minutes   integer not null check (worked_minutes >= 0),
  base_worked_cents  bigint not null check (base_worked_cents >= 0),
  piece_cents        bigint not null check (piece_cents >= 0),
  excess_cents       bigint generated always as (greatest(piece_cents - base_worked_cents, 0)) stored,
  gross_cents        bigint generated always as (greatest(piece_cents, base_worked_cents)) stored,
  zero_defect_cents  bigint not null default 0,
  overtime_cents     bigint not null default 0,
  released_hold_cents bigint not null default 0,
  rework_deduct_cents bigint not null default 0,
  debt_recovery_cents bigint not null default 0,
  payable_cents      bigint not null,
  employer_burden_cents bigint not null,
  unique (payroll_run_id, employee_id),
  -- база неприкосновенна: выплата не меньше базы
  check (payable_cents >= base_worked_cents)
);

create table payroll_entry_tasks (                      -- разбор P_piece по задачам
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  payroll_entry_id uuid not null references payroll_entries(id),
  task_id          uuid not null,
  project_id       uuid not null,
  stage            installation_stage not null,
  task_origin_kind task_origin_kind not null,
  accepted_norm_minutes_tenths integer not null,
  split_bps        integer not null check (split_bps between 1 and 10000),
  conditions_bps   integer not null default 10000 check (conditions_bps > 0),
  piece_cents      bigint not null,
  excess_share_cents bigint not null default 0,
  held_cents       bigint not null default 0
);

-- @invariant [INV-05]
create table ledger_transactions (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  employee_id      uuid not null references employees(id),
  project_id       uuid,
  period_key       text not null,
  bucket           ledger_bucket not null,
  tx_type          ledger_tx_type not null,
  amount_cents     bigint not null,
  source_ref       text not null,
  rules_version_id uuid not null references rules_versions(id) on delete restrict,
  reverses_transaction_id uuid references ledger_transactions(id),
  status           approval_status not null default 'APPROVED',
  created_by       uuid references employees(id),
  created_at       timestamptz not null default now(),
  check (bucket <> 'DEBT' or amount_cents <> 0)
);
create index ledger_by_employee on ledger_transactions (organization_id, employee_id, period_key);

create function trg_ledger_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'ledger_transactions is append-only; use a reversing entry';
end $$;
create trigger trg_ledger_no_update before update or delete on ledger_transactions
  for each row execute function trg_ledger_append_only();

create function fn_ledger_balance(p_org uuid, p_emp uuid, p_bucket ledger_bucket)
returns bigint language sql stable as $$
  select coalesce(sum(amount_cents),0) from ledger_transactions
  where organization_id = p_org and employee_id = p_emp and bucket = p_bucket and status = 'APPROVED';
$$;

create table bonus_debt_ledger (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  employee_id      uuid not null references employees(id),
  opened_period    text not null,
  opening_cents    bigint not null check (opening_cents > 0),
  recovered_cents  bigint not null default 0 check (recovered_cents >= 0),
  written_off_cents bigint not null default 0 check (written_off_cents >= 0),
  recovery_cap_bps integer not null default 5000 check (recovery_cap_bps between 0 and 5000),
  status           text not null default 'OPEN' check (status in ('OPEN','CLEARED','WRITTEN_OFF')),
  written_off_to_budget uuid references project_budgets(id),   -- 3. Buffer / AWP, unrecovered_loss
  created_at       timestamptz not null default now(),
  check (recovered_cents + written_off_cents <= opening_cents)
);

create table zero_defect_counters (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  employee_id      uuid not null references employees(id),
  streak_nodes     integer not null default 0 check (streak_nodes >= 0),
  last_reset_reason text,
  updated_at       timestamptz not null default now(),
  unique (organization_id, employee_id)
);
```

### 11.5. Переделки, ИТР, `eop`, аудит

```sql
create table rework_cost_entries (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  project_id       uuid not null,
  rework_id        uuid not null,                        -- rework_orders.id (Node 2) по значению
  cause            rework_cause not null,
  queue            rework_queue,
  fault_employee_id    uuid references employees(id),
  assignee_employee_id uuid references employees(id),
  w_rework_minutes_tenths integer not null check (w_rework_minutes_tenths >= 0),
  conditions_bps   integer not null default 10000,
  c_rework_cents   bigint not null check (c_rework_cents >= 0),
  deducted_cents   bigint not null default 0 check (deducted_cents >= 0),
  debt_opened_cents bigint not null default 0 check (debt_opened_cents >= 0),
  assignee_marginal_cents bigint not null default 0 check (assignee_marginal_cents >= 0),
  returned_to_buffer_cents bigint not null default 0 check (returned_to_buffer_cents >= 0),
  unrecovered_loss_cents bigint not null default 0 check (unrecovered_loss_cents >= 0),
  failed_checklist_item text,
  status           approval_status not null default 'PENDING_APPROVAL',
  reason           text,
  created_at       timestamptz not null default now(),
  check (deducted_cents + debt_opened_cents = c_rework_cents or cause <> 'SELF_DEFECT'),
  check (queue is null or cause = 'SELF_DEFECT')
);

create table rework_advisor_scores (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  rework_id        uuid not null,
  candidate_employee_id uuid not null references employees(id),
  queue            rework_queue not null,
  score            integer not null,
  rank             integer not null,
  w_rework_minutes_tenths integer not null check (w_rework_minutes_tenths >= 0),   -- 600 = 1 нормо-час
  flags            text[] not null default '{}',
  selectable       boolean not null,
  payout_cents     bigint,                                -- только DIRECTOR_VIEW
  deduct_cents     bigint,
  net_company_effect_cents bigint,
  grade_mismatch_cost_cents bigint,
  computed_at      timestamptz not null default now(),
  unique (rework_id, candidate_employee_id)
);

create table itr_time_entries (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  employee_id      uuid not null references employees(id),
  itr_role         itr_role not null,
  work_date        date not null,
  minutes          integer not null check (minutes > 0),
  artifact_type    text not null,                         -- quote_version_id | project_id | task_id | stage6_protocol | inspection_visit | internal_code
  artifact_ref     text not null,
  project_id       uuid,
  cost_target      itr_cost_target not null,
  hourly_rate_cents bigint not null,
  pay_cents        bigint not null,
  period_key       text not null,
  status           approval_status not null default 'PENDING_APPROVAL',
  created_at       timestamptz not null default now(),
  check ((cost_target = 'P5_ENG_SUPERVISION') = (project_id is not null))
);

create table itr_quality_bonuses (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  employee_id      uuid not null references employees(id),
  period_key       text not null,
  itr_pay_cents    bigint not null,
  coefficient_bps  integer not null check (coefficient_bps between 0 and 10000),
  target_bps       integer not null,
  bonus_cents      bigint not null,
  metrics          jsonb not null,
  escaped_qa_defects integer not null default 0 check (escaped_qa_defects >= 0),
  status           approval_status not null default 'PENDING_APPROVAL',
  decided_by       uuid references employees(id),
  decided_at       timestamptz,
  reason           text,
  unique (employee_id, period_key)
);

create table eop_bonus_runs (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  budget_id        uuid not null references project_budgets(id),
  actual_direct_labor_cents bigint not null,
  planned_bwp_motivation_cents bigint not null,
  buffer_remaining_cents bigint not null,
  crew_share_bps   integer not null,
  pool_cents       bigint not null,
  wages_cents      bigint not null,
  burden_cents     bigint not null,
  condition_met    boolean not null,
  status           approval_status not null default 'PENDING_APPROVAL',
  decided_by       uuid references employees(id),
  decided_at       timestamptz,
  reason           text,
  check (not condition_met or buffer_remaining_cents > 0),
  check (pool_cents = wages_cents + burden_cents)
);

-- @invariant [INV-06]
create table payroll_audit_log (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  entity_type      text not null,
  entity_id        uuid not null,
  decision         approval_status not null,
  actor_id         uuid not null references employees(id),
  reason           text not null,
  decided_at       timestamptz not null default now()
);
create trigger trg_payroll_audit_no_update before update or delete on payroll_audit_log
  for each row execute function trg_ledger_append_only();

create table node3_snapshots (                           -- потребитель [CTR-02]/[CTR-04]/[CTR-05]/[CTR-06]
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  contract         text not null check (contract in ('CTR-02','CTR-04','CTR-05','CTR-06')),
  direction        text not null check (direction in ('IN','OUT')),
  snapshot_schema_version integer not null,
  rules_version_id uuid references rules_versions(id) on delete restrict,
  payload_hash     text not null,
  payload          jsonb not null,
  supersedes_snapshot_id uuid references node3_snapshots(id),
  created_at       timestamptz not null default now()
);
```

### 11.6. Блокировки и RLS

```sql
-- @invariant [INV-03]
create function trg_payroll_locked_immutable() returns trigger language plpgsql as $$
declare st payroll_status;
begin
  select status into st from payroll_runs
   where id = coalesce(new.payroll_run_id, old.payroll_run_id);
  if st in ('LOCKED','PAID') then
    raise exception 'HistoricalFreezeError: payroll run is %', st;
  end if;
  return coalesce(new, old);
end $$;
create trigger trg_payroll_entries_immutable before update or delete on payroll_entries
  for each row execute function trg_payroll_locked_immutable();

-- @invariant [INV-02]
do $$
declare t text;
begin
  foreach t in array array[
    'rules_versions','project_budgets','budget_pockets','budget_line_allocations','budget_transfers',
    'payroll_runs','payroll_entries','payroll_entry_tasks','ledger_transactions','bonus_debt_ledger',
    'zero_defect_counters','rework_cost_entries','rework_advisor_scores','itr_time_entries',
    'itr_quality_bonuses','eop_bonus_runs','payroll_audit_log','node3_snapshots']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
  end loop;
end $$;

-- Типовая пара политик (повторяется для каждой таблицы с соответствующим namespace)
create policy budgets_director_all on project_budgets for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.has_perm('finance.pockets.write'));
create policy budgets_accountant_read on project_budgets for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.read'));

create policy payroll_runs_director on payroll_runs for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.has_perm('finance.payroll.write'));
create policy payroll_runs_accountant_read on payroll_runs for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.read'));

create policy ledger_self_read on ledger_transactions for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live()
         and (employee_id = auth.uid() or auth_guard.has_perm('finance.payroll.read')));
create policy ledger_insert_engine on ledger_transactions for insert to authenticated
  with check (organization_id = auth_guard.org_id() and auth_guard.has_perm('finance.payroll.write'));

create policy rules_director on rules_versions for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('rules.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.has_perm('rules.write'));
create policy rules_read_snapshot on rules_versions for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and status = 'ACTIVE'
         and auth_guard.has_perm('finance.pockets.read'));

create policy comp_director on bonus_debt_ledger for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.has_perm('finance.comp.write'));
```

Представления (`security_invoker = true`):

```sql
create view payslip_self with (security_invoker = true) as
  select e.payroll_run_id, r.period_key, e.employee_id, e.worked_minutes,
         e.base_worked_cents, e.piece_cents, e.gross_cents, e.payable_cents
    from payroll_entries e join payroll_runs r on r.id = e.payroll_run_id
   where e.employee_id = auth.uid() and r.status in ('LOCKED','PAID');

create view rework_advisor_ranks with (security_invoker = true) as   -- SUPERVISOR / EE: без денег
  select rework_id, candidate_employee_id, queue, rank, w_rework_minutes_tenths, flags, selectable
    from rework_advisor_scores;

create view rework_advisor_economics with (security_invoker = true) as  -- DIRECTOR
  select * from rework_advisor_scores;
revoke all on rework_advisor_scores from authenticated;
grant select on rework_advisor_ranks to authenticated;
```

`rework_advisor_economics` доступна только владельцам права `finance.comp.read` через политику на базовую таблицу (`authenticated` напрямую не читает таблицу, роль `DIRECTOR` получает доступ через `SECURITY DEFINER`-функцию `fn_rework_economics(rework_id)` с `search_path = public, auth_guard`).

---

## 12. Матрица `RLS` Node 3 (`W` — запись, `R` — чтение, `Rs` — свои строки, `—` — запрет)

| Таблица | `Apr`/`EM`/`E`/`AE` | `EE` | `ESTIMATOR` | `SUPERVISOR` | `DIRECTOR` | `ACCOUNTANT` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `rules_versions` | — | — | — | — | `W` | `R` (активная) |
| `project_budgets`, `budget_pockets`, `budget_line_allocations`, `budget_transfers` | — | — | — | — | `W` | `R` (итоги) |
| `payroll_runs` | — | — | — | — | `W` | `R` |
| `payroll_entries`, `payroll_entry_tasks` | `Rs` (после `LOCKED`, через `payslip_self`) | `Rs` | — | `Rs` | `W` | `R` |
| `ledger_transactions` | `Rs` | `Rs` | — | `Rs` | `W` (вставка) | `R` |
| `bonus_debt_ledger`, `zero_defect_counters` | — | — | — | — | `W` | — |
| `rework_cost_entries` | — | — | — | — | `W` | — |
| `rework_advisor_scores` (база) | — | — | — | — | `W` | — |
| `rework_advisor_ranks` (представление) | — | `R` | — | `R` | `R` | — |
| `itr_time_entries` | — | `Rs` + ввод | `Rs` + ввод | `Rs` + ввод | `W` | `R` (агрегаты) |
| `itr_quality_bonuses` | — | — | — | — | `W` | — |
| `eop_bonus_runs` | — | — | — | — | `W` | `R` |
| `payroll_audit_log` | — | — | — | — | `R` | — |
| `node3_snapshots` | — | — | — | — | `R` | `R` (`CTR-06`) |

Дополнительные правила:

1. Любой `SELECT` по таблицам с `*_cents` от роли без права `[INV-04]` возвращает `0 rows`.
2. `ESTIMATOR` не имеет доступа к `finance.payroll.%`, `finance.comp.%`, `finance.ar.%`, `finance.cybooks.%`.
3. `ENGINEERING_VIEW` (`EE`, `SUPERVISOR`) получает только представления без денежных столбцов (`rework_advisor_ranks`, часы и статусы).
4. Запись в закрытые периоды (`LOCKED`, `PAID`) блокируется триггером независимо от роли `[INV-03]`.
5. `-- @invariant [INV-04]` проставляется на каждой политике с `*_cents`; `-- @invariant [INV-05]` — на `payroll_runs`, `payroll_entries`, `ledger_transactions`.
