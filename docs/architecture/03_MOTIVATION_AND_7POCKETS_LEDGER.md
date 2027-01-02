# 03_MOTIVATION_AND_7POCKETS_LEDGER — Узел 3: Motivation & 7-Pocket Ledger + `Rules Engine`

> **Статус:** канонический источник правды Слоя `L1` для бюджета `0. Materials` + 7 операционных карманов, ежемесячной зарплаты Кипра, леджера, переделок, ИТР-оплаты, аналитики и версионируемых правил (`rules_versions`).
> **Конституционная иерархия и инварианты:** `P0 -> P1 > P2 > P3 > P4 + P5` (`00_MASTER_CONTEXT.md` §2.1); `[INV-01]` (`BigInt`), `[INV-03]` (Historical Freeze), `[INV-04]` (финансовая изоляция), `[INV-05]` (Закон `35(I)/2007`), `[INV-06]` (Human-in-the-Loop), `[INV-08]` (чистота карманов по `cost_class`). Определения — `00_MASTER_CONTEXT.md`.
> **Входящие контракты:** `[CTR-02]` (строки сметы), `[CTR-04]` (принятый объём), `[CTR-05]` (допработы), `[CTR-06]` (факт закупок), `[CTR-07]` (роли и комп-профили), `[CTR-08]` (правила). **Исходящие:** `[CTR-06]` (журнал выплат для бухгалтерии).

---

## 1. Назначение и границы узла

`Node 3` отвечает за деньги, которые зарабатывает и выплачивает компания по проекту:

1. Раскладка выручки проекта по карману `0. Materials` и карманам `1..7` (см. §2).
2. Ежемесячный расчёт оплаты полевой бригады `Apr`, `EM`, `E`, `AE` по формуле `PIECEWORK_WITH_BASE_FLOOR` (§3).
3. Append-only леджер `ledger_transactions` с корзинами `AVAILABLE` / `HELD` (§4).
4. Экономика переделок: `Очередь 1 (SELF_REWORK)`, `Очередь 2 (REWORK_ASSIGNEE)`, `bonus_debt`, `rework_advisor` (§5).
5. Почасовая оплата ИТР (`ESTIMATOR`, `SUPERVISOR`, `EE`) и `itr_quality_bonus` (§6).
6. `eop_bonus` и `eop_settlement_status` (§7), `Rules Engine` и контракт Anti-Anchoring (§8), `end_to_end_analytics` (§9), ненормативный набор эталонных тестовых векторов `TV-01..TV-06` (§10), DDL и RLS (§11–§12).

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
| `6` | `6. Company Expenses` | `P6_COMPANY_EXPENSES` | Доля накладных компании (бухгалтер, офис, автопарк, приборы, ПО, предпродажные часы `ESTIMATOR`, а также учебные поощрения `Apr`/`EM` и вознаграждения `STANDARD_CONTRIBUTION` Академии `Stage 7` после утверждения `DIRECTOR`) | остаток строк, наценка материалов |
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

| Параметр | `code_key` | Синтетический пример (только вход `TV-01`; не `default`) |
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
| Холд по категориям | `escrow_hold_bps` | По `installation_stage`: `STAGE_1_BOXES` `10000`; `STAGE_2_CONTAINMENT` `5000`; `STAGE_3_CABLING` `5000`; `STAGE_4_DB_ENCLOSURES` `10000`; `STAGE_5_SECOND_FIX` `2500`; `STAGE_6_TESTING_EAC` `10000`. Переопределение по `task_origin_kind`: `EXTRA_WORK` `0`; `CLIENT_RECOVERY` `0`; `REWORK` `0`; `WARRANTY_DLP` `0` |
| Единый потолок зачёта переделки из бонуса (активный И увольнение) | `debt_recovery_cap_bps` | `5000` (`50 %` от вновь одобренных `AVAILABLE`-бонусов; действует одинаково на регулярном и финальном листе, §5.3) |
| Порог и окно предохранителя `STAND_DOWN` | `stand_down_burn_gap_bps` / `stand_down_sync_grace_minutes` | `1500` / `60` мин (`00_MASTER_CONTEXT.md` §2.1) |
| Серия `zero_defect_bonus` | `zero_defect_nodes` / `zero_defect_bps` | `10` узлов / `500` |
| `eop_bonus`: доля остатка буфера бригаде | `eop_crew_share_bps` | `5000` |
| Бонус качества ИТР (цель) | `itr_bonus_target_bps` | `1500` |
| Окно верификации конца месяца (рабочие дни) | `verification_cutoff_business_days` | `2` (`2–3` рабочих дня после конца месяца до `LOCKED`, §3.5) |
| Флаг наставничества | `feature_flag.mentorship_bonus` | `OFF` |

Значения хранятся в колонке `rules_versions.parameters jsonb NOT NULL` (единое имя колонки для `00` `[CTR-08]`, `03`, `05`); узлы читают их слепком `rules_snapshot`. Обязательные ключи `Node 3` в `parameters`: `standard_hour_rate_cents`, `bwp_share_of_norm_bps`, `motivation_share_of_norm_bps`, `buffer_bps`, `supervision_bps`, `employer_burden_bps`, `overhead_to_p6_bps`, `material_markup_bps`, `markup_to_p6_bps`, `eng_service_p5_bps`, `escrow_hold_bps` (объект по `installation_stage` + переопределения по `task_origin_kind`), `debt_recovery_cap_bps`, `stand_down_burn_gap_bps`, `stand_down_sync_grace_minutes`, `zero_defect_nodes`, `zero_defect_bps`, `eop_crew_share_bps`, `itr_bonus_target_bps`, `verification_cutoff_business_days`, `feature_flag.mentorship_bonus`; ключи других узлов перечислены в `00_MASTER_CONTEXT` `[CTR-08]`. Все числовые значения — целые числа. Зашитые значения ставок и `.default()` в `Zod`, `TypeScript` и `PostgreSQL` запрещены (§8, ошибка `RULES_PARAMETER_MISSING`).

### 2.4. Формулы построчного наполнения (всё в `BigInt`)

Обозначения: `N` — `seeded_norm_minutes_tenths` строки (с учётом `qty`), `C` — клиентская цена строки без НДС в центах, `R = standard_hour_rate_cents`, $\lfloor\cdot\rfloor$ — целочисленное деление вниз, $\operatorname{rnd}(a,b)=\lfloor (2a+b)/(2b)\rfloor$ — деление с округлением половин вверх.

**`FIELD_LABOR`:**

$$V=\operatorname{rnd}(N\cdot R,\ 600)\qquad(60\text{ мин}=600\text{ десятых})$$
$$P_1=\left\lfloor \frac{V\cdot bwp\_share\_of\_norm\_bps}{10000}\right\rfloor,\ P_2=\left\lfloor \frac{V\cdot motivation\_share\_of\_norm\_bps}{10000}\right\rfloor,\ P_3=\left\lfloor \frac{V\cdot buffer\_bps}{10000}\right\rfloor,\ P_5=\left\lfloor \frac{V\cdot supervision\_bps}{10000}\right\rfloor$$
$$P_4=\left\lfloor \frac{(P_1+P_2+P_5)\cdot employer\_burden\_bps}{10000}\right\rfloor$$
$$\text{Rest}=C-(P_1+P_2+P_3+P_4+P_5),\quad P_6=\left\lfloor \frac{\text{Rest}\cdot overhead\_to\_p6\_bps}{10000}\right\rfloor,\quad P_7=\text{Rest}-P_6$$

**База долей нормативного труда и `HARD_BLOCK` `NEGATIVE_LINE_CONTRIBUTION` (`[P1]`, `[P5]`).** Параметры `bwp_share_of_norm_bps` и `motivation_share_of_norm_bps` умножаются на **нормативную стоимость труда** $V_{\text{labor\_cents}}$ (не на клиентскую цену $C_{\text{line\_cents}}$): в синтетическом примере `7500` + `2600` bps сумма $0.75\cdot V + 0.25\cdot V = 1.00\cdot V$ финансирует полную сдельную оплату по норме, а $0.01\cdot V$ — резерв `zero_defect_bonus`. Клиентская цена $C_{\text{line\_cents}}$ замыкается остатком через `6. Company Expenses` + `7. Margin`. Если обязательные карманы `1..5` превышают чистую клиентскую цену строки ($\text{Rest} = C - (P_1+P_2+P_3+P_4+P_5) < 0$), движок поднимает сигнал уровня `signal_severity = 'HARD_BLOCK'` с кодом **`NEGATIVE_LINE_CONTRIBUTION`**, жёстко блокирующий переход версии сметы `DRAFT -> SENT` (и прямой `DRAFT -> APPROVED`, `01` разд. 9.4), пока строка не переоценена или не утверждена явным решением `DIRECTOR` с обязательным `reason` (при таком override полагается $P_6 = 0$, $P_7 = \text{Rest} < 0$, сохраняя точную замкнутость строки $\sum_{k=0}^7 P_k = C$).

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
- **`WARRANTY_DLP` (гарантийные выезды после сдачи без 12-месячного проектного кармана удержаний):** отдельный 12-месячный проектный карман удержаний отсутствует. Задачи с `task_origin_kind = 'WARRANTY_DLP'` (`escrow_hold_bps = 0`) связывают исходный проект через `origin_project_id` **только для аналитики чтения `P5`** (`SILENT_LEDGER_TAG` `POST_PROJECT_WARRANTY_COST`) и списывают прямой труд + взносы `employer_burden_bps` + материалы (`Node 4` `alloc_kind = 'WARRANTY_DLP'`) непосредственно на корпоративный `7. Margin` текущего расчётного периода, никогда не мутируя исторический `P&L` закрытых (`SETTLED`) проектов (`[INV-03]`).
- **Вознаграждения `STANDARD_CONTRIBUTION` и учебные поощрения `Apr`/`EM` (`Stage 7` seam):** разовые вознаграждения за принятые в `Corporate Academy` / `Field Handbook` полевые кейсы (`STANDARD_CONTRIBUTION`, `05_HR_AND_ASSETS.md` §16) и учебные выплаты младшим полевым грейдам `Apr` и `EM` (`learning_incentive_eligible = TRUE`) финансируются **исключительно из корпоративного кармана `6. Company Expenses` (`P6_COMPANY_EXPENSES`)** после явного утверждения человеком (`DIRECTOR`, `PENDING_APPROVAL -> APPROVED` с `reason`) и **никогда** не списываются из проектных карманов `2. Motivation` или `3. Buffer / AWP`.
- **Детектор предохранителя `STAND_DOWN` (`P0 <-> P1`, `00_MASTER_CONTEXT.md` §2.1):** при каждом пересчёте затрат проекта движок сравнивает долю кумулятивного выгорания `(Actual BWP + Paid Stage Bonuses + Subrogated Buffer + Employer Statutory Burden)` с подтверждённой физической готовностью этапов (`[CTR-04]`). При превышении разрыва над `stand_down_burn_gap_bps`:
  - если у активных BYOD-устройств бригады проекта `now() - min_active_device_last_sync_at > stand_down_sync_grace_minutes` (`[CTR-05]`), проект переводится в `stand_down_status = 'SYNC_STALE_WARNING'` с выпуском `DECISION_SIGNAL` `OFFLINE_SYNC_STALE` (защита от ложной блокировки подвального прогресса);
  - иначе проект переводится в `'STAND_DOWN_ACTIVE'` (`HARD_BLOCK` на новые `CLOCK_IN` и старт новых задач без выброса уже активных `ON_SHIFT` сотрудников).

---

## 3. Ежемесячная зарплата Кипра (`PIECEWORK_WITH_BASE_FLOOR`)

### 3.1. Принципы `[INV-05]`

1. **Один расчётный период — календарный месяц** (`payroll_runs`, `period_key = YYYY-MM`). Выплата — один раз в месяц. Режимы `SHADOW` → `LIVE` (обязательный месяц `SHADOW`, см. `WORKFLOW.md`).
2. **Формула без «мёртвых зон»:** $\text{Gross}_{month}=\max(B_{worked},\,P_{piece})$. База за отработанные часы **никогда** не уменьшается; нет порога, ниже которого база урезается.
3. Превышение сделки над базой — **условная надбавка** за скорость и качество; она хранится в `HELD` до вехи `Контур Б (milestone_checklist)` и становится `AVAILABLE` только после приёмки.
4. Односторонних штрафов из базы нет; удержание за брак возможно только из надбавки (`HELD`) виновника (§5).
5. Сверхурочные: часы сверх `8` в день уже входят в $B_{worked}$ пропорционально; множитель $1.5\times$ включает **только `DIRECTOR` вручную** (`overtime_multiplier_bps = 15000`, статус `PENDING_APPROVAL` → `APPROVED`, `reason` обязателен).
6. Рабочие вкладки `WORKER_VIEW` содержат **ноль** сумм в `€`, а плановые нормы скрыты при `mask_norms_in_field_app = TRUE` и всегда на задачах `SHADOW_RUN` (`02`). Личная карточка `Мои начисления` (`My Pay`) доступна сотруднику только в сессии `BYOD_PERSONAL_PWA` за 1-тап шторкой приватности `•••• €` и использует строго вежливые и прямые формулировки `00_MASTER_CONTEXT.md` §1.3 (без слова *«штраф»* и без бюрократических эвфемизмов).

### 3.2. Точные уравнения, неканнибализирующий контур `SHADOW_RUN` и изоляция расчётного периода (`Accrual-Period Isolation`, `[P2] + [P5]`)

Для сотрудника $e$ в расчётном периоде (месяце) $m$ отработанные минуты табеля делятся на два изолированных контура по статусу зрелости нормы `norm_maturity_status` (`00_MASTER_CONTEXT.md` §4.3): **`'SHADOW_RUN'`** (обкатка стартовых и новых норм каталога, доступная строго сотрудникам `trust_level = 'HIGH_TRUST_BENCHMARK'`) и **`'LIVE_VALIDATED'`** (проверенные боевые нормы):

$$B_{m,\text{shadow}} = \sum_{d}\operatorname{rnd}\!\left(B_{day}(e)\cdot H_{min,\text{shadow}}(e,d),\ 480\right),\qquad B_{m,\text{live}} = \sum_{d}\operatorname{rnd}\!\left(B_{day}(e)\cdot H_{min,\text{live}}(e,d),\ 480\right)$$

$$B_m = B_{\text{worked\_cents}}(e,m) = B_{m,\text{shadow}} + B_{m,\text{live}}$$

где $B_{day}$ — `base_daily_rate_cents` за `8` часов (`480` мин) из `employee_comp_profiles`, $H_{min,\text{shadow}}$ и $H_{min,\text{live}}$ — минуты табеля по контурам `'SHADOW_RUN'` и `'LIVE_VALIDATED'`. Сдельная сумма начисляется **только по проверенному контуру `'LIVE_VALIDATED'`**:

$$P_{m,\text{live}} = P_{\text{piece\_live\_cents}}(e,m)=\sum_{i \in \text{LIVE\_VALIDATED}}\operatorname{rnd}\!\Big(M_i\cdot s_{i,e}\cdot R\cdot K_i,\ 600\cdot10000\cdot10000\Big)$$

где $M_i$ — принятые `accepted_norm_minutes_tenths` live-задачи $i$ текущего месяца $m$ (`[CTR-04]`), $s_{i,e}$ — доля сотрудника в `bps` из `task_crew_splits` (`crew_splits[]`), $K_i$ — `conditions_multiplier` в `bps`, $R$ — `standard_hour_rate_cents`. Задачи `'SHADOW_RUN'` оплачиваются по гарантированной почасовой базе $B_{m,\text{shadow}}$ **без вычитания из заработанного сдельного бонуса live-контура**, скрывают плановую норму в `WORKER_VIEW` и записывают фактические наблюдения в `public.shadow_run_observations` для последующего перспективного перевода нормы в `'LIVE_VALIDATED'` решением `DIRECTOR`.

**Правила изоляции контура `SHADOW_RUN` и расчётного периода (`Rule A`):**

1. Сравнение со сдельным полом применяется **исключительно внутри live-контура** текущего месяца $m$: $\max(B_{m,\text{live}},\; P_{m,\text{live}})$, а часы $B_{m,\text{shadow}}$ прибавляются сверху отдельной защищённой базовой компонентой.
2. Надбавка live-контура текущего месяца $E_m = \max(0,\; P_{m,\text{live}} - B_{m,\text{live}})$ делится на удерживаемую в эскроу часть $E_m^{\text{held}}$ (`Бонус за объём — ждёт приёмки этапа` / `Stage Bonus — Waiting for Sign-off`) и доступную к выплате часть $E_m^{\text{avail}} = E_m - E_m^{\text{held}}$ (`P_{m,\text{live},\text{avail}} = P_{m,\text{live}} - E_m^{\text{held}} = B_{m,\text{live}} + E_m^{\text{avail}}$).
3. Размороженные в месяце $m$ остатки `HELD`, заработанные в предыдущих периодах $m' < m$ (**`ESCROW_RELEASE`**), выплачиваются отдельной аддитивной строкой **поверх** текущего месяца (`[P2]`):

$$\text{GrossBeforeReworkOffset}_m = B_{m,\text{shadow}} + \max(B_{m,\text{live}},\; P_{m,\text{live},\text{avail}}) + \text{ZeroDefect}_{m,\text{avail}} + \text{EscrowRelease}_{\text{prior}\to m} + \text{EoPBonus}_m + \text{NetDeferredCredit}_m + OT_{m,\text{approved}}$$

4. Если $P_{m,\text{live}} < B_{m,\text{live}}$ (при $B_{m,\text{live}} > 0$), движок выпускает `DECISION_SIGNAL` **`MONTHLY_BASE_TOPUP_SIGNAL`** (`topup_cents = B_{m,\text{live}} - P_{m,\text{live}}`, `[P5]`). В метрике эффективности `monthly_piece_to_base_bps` $= \lfloor P_{m,\text{live}} \cdot 10000 / B_{m,\text{live}} \rfloor$ (`05_HR_AND_ASSETS.md` §9.1) часы `SHADOW_RUN` и суммы `ESCROW_RELEASE` прошлых месяцев **не** участвуют.

### 3.3. Распределение надбавки по задачам, холд и `Base-Absorbed Escrow Ceiling`

1. Надбавка текущего месяца $E_m = \max(0, P_m - B_m)$ распределяется по принятым задачам месяца $m$ пропорционально их сдельной стоимости $p_i$ методом наибольшего остатка (§2.5): $E_i$ ($\sum_i E_i = E_m$).
2. Для задачи $i$ категории $X$: $E_i^{\text{HELD}}=\lfloor E_i\cdot escrow\_hold\_bps_X/10000\rfloor$, $E_i^{\text{AVAIL}}=E_i-E_i^{\text{HELD}}$.
3. **`Base-Absorbed Escrow Ceiling`:** поскольку гарантированная почасовая база $B_m$ неприкосновенна (`[P0]`), в эскроу `HELD` может быть направлена только часть превышения $E_m = \max(0, P_m - B_m)$, которая при невысоком отрыве сделки от базы меньше номинального процента `escrow_hold_bps` от полной стоимости задачи $p_i$. Поэтому в проекции `DIRECTOR_VIEW` рядом с номинальным `escrow_hold_bps` всегда отображается фактический остаток `held_cents` ($E_i^{\text{HELD}}$).
4. База $B_m$ всегда `AVAILABLE` и входит в выплату текущего месяца.
5. Когда `SUPERVISOR` или `EE` закрывает `Контур Б (milestone_checklist)` задачи с вердиктом `APPROVED`:
   - внутри того же открытого месяца $m$ (до `verification_cutoff_at`) записывается `HOLD_RELEASE`, переводящий $E_i^{\text{HELD}}$ в $E_m^{\text{avail}}$ ($P_{m,\text{avail}}$);
   - в последующем месяце $m > m'$ (после закрытия периода начисления $m'$) записывается **`ESCROW_RELEASE`**, выплачиваемый поверх $\max(B_m, P_{m,\text{avail}})$ по формуле §3.2.
6. Статус `BLOCKED_BY_TRADE` (внешняя задержка) не уменьшает базу и не обнуляет сделку: холд остаётся `HELD` до вехи (`[P2]`).

### 3.4. `zero_defect_bonus`

$$ZDB_{submission}=\left\lfloor \frac{task\_submission\_piece\_cents\cdot zero\_defect\_bps}{10000}\right\rfloor\quad\text{если}\quad streak_{before}\ge zero\_defect\_nodes$$

База начисления — сдельная стоимость **одной принятой (`APPROVED`) сдачи задачи** `task_submission_piece_cents` (доля сотрудника по `task_crew_splits`), а не стоимость всего узла или строки сметы.

`streak` (`zero_defect_counters`) — число подряд принятых с первого раза узлов сотрудника (по всем проектам); любой `REWORK` по вине сотрудника обнуляет серию. Надбавка начисляется поверх $\text{Gross}$, хранится в `HELD` до вехи узла и финансируется из резерва `zero_defect` подкармана `2. Motivation` категории узла.

`mentorship_bonus` заложен в схему (`feature_flag.mentorship_bonus = OFF`); при `OFF` расчёт даёт `0` центов и записей в леджере не создаёт. Разметка участка старшим мастером оформляется обычной задачей в смете.

### 3.5. Жизненный цикл расчётного периода и окно `verification_cutoff_at` (ASCII)

Каждый расчётный период `payroll_runs` (`payroll_periods`, `period_key = YYYY-MM`) имеет дедлайн приёмки **`verification_cutoff_at timestamptz NOT NULL`** (`verification_cutoff_business_days` — настраиваемые `2–3` рабочих дня после календарного конца месяца перед фиксацией `LOCKED`).

| Состояние | Событие | Новое состояние | Эффект |
| :--- | :--- | :--- | :--- |
| `OPEN` | Наступление `verification_cutoff_at` и расчёт `DIRECTOR` | `CALCULATED` | Движок фиксирует принятые задачи, откладывает `NEED_INSPECTION`, считает `B`, `P`, холды, `Slip-First` налоги; создаёт `payroll_entries` |
| `CALCULATED` | Проверка `DIRECTOR` (ввод `reason` при правках) | `APPROVED` | Все удержания, премии и расчёты `eop_bonus` `PENDING_APPROVAL` → `APPROVED` |
| `APPROVED` | Выгрузка ведомости и `payslip` | `LOCKED` | Строки периода заморожены `[INV-03]` |
| `LOCKED` | Банковская выплата | `PAID` | Запись `PAYOUT` в леджере; слепок `[CTR-06]` для бухгалтерии |

Режим `SHADOW`: тот же цикл, но `PAYOUT` не создаётся; результаты сверяются с фактической выплатой.

**Правило пограничных задач `NEED_INSPECTION` и зачёта `prior_base_topup_offset_cents` (`Rule F`, `[P0] + [P1] + [P2]`):**

1. Если сданная в конце Месяца 1 задача остаётся в статусе `NEED_INSPECTION` после `verification_cutoff_at`, её отработанные по табелю часы смены **оплачиваются в Месяце 1** внутри гарантированной почасовой базы $B_1$ (`[P0]`), а сдельные минуты задачи ($P_{\text{def}}$) переносятся на Месяц 2.
2. Если в Месяце 1 из-за переноса образовалась доплата до базы $\text{TopUp}_1 = \max(0,\; B_1 - P_{1,\text{settled}}) > 0$, пакетный зачёт вычисляется относительно гипотетической полной сделки месяца $\text{Offset}_{\text{batch}} = \min(\text{TopUp}_1,\; \sum P_{\text{def}})$ (то есть ровно части доплаты до базы, вызванной переносом задач за `verification_cutoff_at`), распределяется между всеми отложенными задачами пакета методом `Largest Remainder` и фиксируется в поле **`prior_base_topup_offset_cents bigint NOT NULL DEFAULT 0`**.
3. Когда в Месяце 2 задача проходит инспекцию (`APPROVED`), к выплате Месяца 2 начисляется чистый отложенный сдельный кредит $\text{NetDeferredCredit}_2 = \max(0,\; P_{\text{def}} - \text{prior\_base\_topup\_offset\_cents})$, причём процент эскроу-холда этапа применяется строго к чистому остатку $\text{NetDeferredCredit}_2$ (исключая избыточное удержание в `HELD`). В результате сумма выплат за Месяц 1 + Месяц 2 для любого смешанного пакета проверенных и отложенных задач с точностью до цента равна истинно заработанной сумме без ущемления работника в Месяце 1 и без двойной оплаты одной и той же смены в Месяце 2.

### 3.6. `Slip-First` налоги работодателя и сигнал `PROJECT_BASE_SUBSIDY_ALERT` (`Rule D`, `[P1] + [P5]`)

1. **Расчёт `Slip-First`.** Налогооблагаемое брутто к выплате (`slip_taxable_gross_cents = payable_cents = GrossBeforeDebt_m - DebtRecovery_m`) и взносы работодателя Кипра
   $$\text{EmployerBurden}_{\text{slip},m} = \left\lfloor \frac{\text{slip\_taxable\_gross\_cents} \cdot \text{employer\_burden\_bps}}{10000} \right\rfloor$$
   вычисляются **один раз на месячный расчётный лист сотрудника** (`Slip-First`, `BigInt` `floor`), благодаря чему бухгалтерский журнал `[CTR-06]` (`DOS_JOURNAL_CSV` → `CyBooks / QuickBooks`, `04_PROCUREMENT_AND_ACCOUNTING.md` §10.4) сходится ровно в `0` центов без строк расхождения округления.
2. **Разнесение по проектам (`SILENT_LEDGER_TAG`).** Суммы расчётного листа (`1. BWP`, сдельное превышение `2. Motivation` и взносы `4. Taxes`) распределяются между проектами, на которых сотрудник работал в месяце $m$ (прямые выплаты `ESCROW_RELEASE` и `EoPBonus` относятся на свой проект, общие суммы распределяются по весам проекта), методом **`Largest Remainder`** (§2.5; равенство остатков разрешается по `project_id` по возрастанию; запись помечается `signal_severity = 'SILENT_LEDGER_TAG'`).
3. **Прямой сигнал межпроектной субсидии (`PROJECT_BASE_SUBSIDY_ALERT`).** Независимо от итогового сальдо месяца для каждой пары `(employee_id, project_id)` в месяце $m$, где сдельная выработка на проекте $k$ ниже почасовой базы за часы на этом проекте ($P_{m,k} < B_{m,k}$), движок выпускает сигнал уровня `signal_severity = 'DECISION_SIGNAL'` **`PROJECT_BASE_SUBSIDY_ALERT`** (`base_floor_subsidy_cents = B_{m,k} - P_{m,k}`), **даже если** сверхвыработка сотрудника на другом проекте перекрыла его суммарную месячную базу (`[P5]`: ноль скрытых субсидий).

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
| `HOLD_RELEASE` | `HELD` / `AVAILABLE` | `−` / `+` | Внутрипериодное снятие холда по вехе `Контур Б` в том же открытом месяце $m$ |
| `ESCROW_RELEASE` | `HELD` / `AVAILABLE` | `−` / `+` | Разморозка `HELD` прошлых месяцев $m' < m$ по вехе `Контур Б` — выплачивается поверх $\max(B_m, P_{m,\text{avail}})$ (§3.2) |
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

### 5.2. Стоимость, финансирование и суброгация буфера `origin_project_id` (`Rule B`, `[P1]`)

$$W_{rework}=\sum \text{норма}_{точек}\ [\text{в десятых минуты}],\qquad C_{rework}=\operatorname{rnd}(W_{rework}\cdot R\cdot K,\ 600\cdot 10000)$$

1. **Поглощение эскроу дефектной вехи (`Step 1`).** Из неоплаченного `HELD` виновника по дефектной вехе удерживается до `100 %`: $D=\min(C_{rework},\ HELD_{fault})$ (`REWORK_DEDUCT`). Почасовая база виновника не затрагивается (`[P0]`).
2. **Немедленная суброгация из `3. Buffer / AWP` исходного проекта (`Rule B`).** Если стоимость `REWORK_ASSIGNEE` превышает $HELD_{fault}$ ($C_{rework} > D$), карман `3. Buffer / AWP` проекта `origin_project_id` **немедленно поглощает (суброгирует)** дефицит $C_{rework} - D$ (`[P1]`: ноль необеспеченных выплат исполнителю переделки) и одновременно открывает на виновнике запись `bonus_debt` (`BONUS_DEBT_OPEN`) с обязательной привязкой **`origin_project_id UUID NOT NULL REFERENCES public.projects(id)`**.
3. **Оплата исполнителя и предельная стоимость.** Исполнитель `Очереди 2` получает оплату как за обычную задачу без двойного списания из `2. Motivation` этапа: удержанная часть $D$ (`REWORK_FUNDING_CREDIT`) и суброгация из `3. Buffer / AWP` покрывают реальную предельную добавку к выплате исполнителя $M=\text{Gross}_{with}-\text{Gross}_{without}$; если $M < D$ (исполнитель остался на базе), остаток $D - M > 0$ возвращается в `3. Buffer / AWP`.
4. **Маршрутизация будущих возвратов по `origin_project_id`.** Когда в последующих месяцах часть `bonus_debt` удерживается из доступных к выплате бонусов виновника (`BONUS_DEBT_RECOVERY`, даже во время его работы на другом Проекте B, чей собственный карман `2. Motivation` несёт `100 %` сдельной надбавки Проекта B):
   - если проект `origin_project_id` ещё не закрыл расчёт `EoP` (`eop_settlement_status <> 'SETTLED'`), возвращённые центы восстанавливают `3. Buffer / AWP` проекта `origin_project_id`;
   - если проект `origin_project_id` уже переведён в `eop_settlement_status = 'SETTLED'` (исторический `P&L` заморожен `[INV-03]`), возвращённые центы зачисляются в корпоративный возврат кармана `6. Company Expenses` с сохранением ссылки `origin_project_id` для сквозной аналитики `end_to_end_analytics`.

### 5.3. Переходящий остаток переделки (`bonus_debt`) — небалансовая природа и единый потолок `5000 bps` (активный и увольнение, `Rule C`, `[P1] + [P3] + [P5]`)

Переходящий остаток переделки (`bonus_debt`, корзина `DEBT`) **никогда не учитывается как балансовый актив компании** (`[P1]`): дефицит сверх `HELD` дефектной вехи уже списан в расход `3. Buffer / AWP` исходного проекта в момент переделки (§5.2), а будущие зачёты из новых бонусов лишь регенерируют `3. Buffer / AWP` (или `6. Company Expenses` для `SETTLED`-проекта). Запись живёт строго в бонусном суб-леджере и никогда не уменьшает гарантированную почасовую базу $B_m$ (`[P0] / [P2]`). Любое открытие, зачёт или закрытие проходит `PENDING_APPROVAL -> APPROVED` решением `DIRECTOR` с `reason` `[INV-06]`.

1. **Шаг 1 — Условный бонус дефектной вехи (`до 100 % HELD` самой вехи):** `HELD` (`Бонус за объём — ждёт приёмки этапа` / `Stage Bonus — Waiting for Sign-off`) юридически условен до бездефектного подписания вехи. Переделка открытой вехи списывает до `100 %` неоплаченного `HELD` виновника по этой вехе до открытия переходящего остатка `bonus_debt` (со ссылкой на конкретный акт `rework_orders`).
2. **Шаг 2 — Единый потолок `debt_recovery_cap_bps` (`5000 bps` = `50 %`, `floor`) для активных листков И при увольнении (`[P3]`):** как в регулярных ежемесячных расчётах, так и в **финальном расчётном листе при увольнении (offboarding)** зачёт переходящего остатка переделки производится **исключительно из вновь одобренных к выплате бонусов `AVAILABLE`**:
   $$\text{AvailableBonusPool}_m = E_m^{\text{avail}} + \text{ZeroDefect}_{m,\text{avail}} + \text{EscrowRelease}_{\text{prior}\to m} + \text{EoPBonus}_m + \text{NetDeferredCredit}_{m,\text{avail}}$$
   с единым потолком `debt_recovery_cap_bps` (стандартно `5000 bps` = `50 %` через целочисленный `floor`):
   $$\text{DebtRecovery}_m = \min\!\left(|\text{DebtBalance}|,\; \left\lfloor \frac{\text{AvailableBonusPool}_m \cdot \text{debt\_recovery\_cap\_bps}}{10000} \right\rfloor\right)$$
   Вновь начисленный условный эскроу `HELD` ($E_m^{\text{held}}$) никогда не затрагивается. **Даже при увольнении сотрудник гарантированно получает на руки минимум `50 %` (`5000 bps`) любого финального одобренного `AVAILABLE`-бонуса**, а весь оставшийся непокрытый перенос закрывается внутри компании записью `DEBT_WRITE_OFF` как `unrecovered_loss` без прикосновения к почасовой базе (`100 %` неприкосновенна).
3. **Вежливая и прозрачная расшифровка в `Мои начисления` (`My Pay`) против чистого бухгалтерского экспорта (`[P5]`):** карточка сотрудника `My Pay` (проекция `payslip_self`, доступная только в `BYOD_PERSONAL_PWA` за 1-тап шторкой `•••• €`) показывает расчёт до цента строго каноническими вежливыми и прямыми строками `00_MASTER_CONTEXT.md` §1.3 (`Оплата за отработанные часы (гарантированная база)`, `Бонус за объём — ждёт приёмки этапа`, `Одобренный бонус к выплате`, `Стоимость переделки по акту (из бонуса)`, `Остаток переделки к переносу на будущие бонусы (не более 50%)`), тогда как экспорт в `CyBooks / QuickBooks` (`04` §10.4) выводит только чистые статутные строки брутто (`Guaranteed Hourly Pay` + `Net Approved Period Bonus`).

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

## 7. `eop_bonus` и статус расчёта `eop_settlement_status` (`Rule E`, `[P1]`)

Жизненный цикл расчёта финального бонуса проекта хранится в `eop_settlement_status` (`'NOT_ELIGIBLE' | 'PENDING_MONTH_CLOSE' | 'SETTLED'`):

1. **`NOT_ELIGIBLE`** — проект в работе до технической сдачи `STAGE_6_TESTING_EAC`.
2. **`PENDING_MONTH_CLOSE`** — когда `STAGE_6_TESTING_EAC` (`FINAL_HANDOVER`) завершается внутри месяца (например, 12-го числа), техническая сдача объекта закрывается немедленно, но оценка ворот и выплата `eop_bonus` **откладываются до закрытия месячного расчётного периода** `payroll_runs` (`payroll_period`), когда `Slip-First` прямой труд (`1. BWP`, `2. Motivation`) и `4. Taxes` за месяц окончательно зафиксированы (`[P1]`).
3. **`SETTLED`** — на закрытии месячного периода проверяются ворота `eop_bonus`, выполняется выплата (при выполнении условия и утверждении `DIRECTOR`) и остаток `3. Buffer / AWP` окончательно переносится в `7. Margin`; дальнейшие возвраты старого `bonus_debt` по этому `origin_project_id` направляются в `6. Company Expenses` (§5.2).

Ворота `eop_bonus` (проверяются строго на закрытии месячного расчётного периода при `eop_settlement_status = 'PENDING_MONTH_CLOSE'`):

$$(\text{Actual Base}+\text{Actual Bonuses})\ \le\ (\text{Planned BWP}+\text{Planned Motivation})\ \ \wedge\ \ \text{Remaining Buffer}>0$$

где $\text{Actual Base}=\sum B_{worked}$ по проекту, $\text{Actual Bonuses}=$ надбавки сверх базы + `zero_defect_bonus` − удержания; плановые значения — с учётом утверждённых `extra_work` и `CALIBRATION_GRANT`. Если прямой труд превысил плановую сумму `Planned BWP + Planned Motivation` даже при положительном `Remaining Buffer`, ворота не пройдены: `eop_bonus = 0`, весь остаток буфера уходит в `7. Margin` и проект переходит в `'SETTLED'`.

Распределение при пройденных воротах (после подтверждения `DIRECTOR`, `PENDING_APPROVAL` → `APPROVED`):

1. Пул бригады $Pool=\lfloor Buffer_{rem}\cdot eop\_crew\_share\_bps/10000\rfloor$ — потолок списания с учётом взносов работодателя: $Wages=\lfloor Pool\cdot10000/(10000+employer\_burden\_bps)\rfloor$, $Burden=\lfloor Wages\cdot employer\_burden\_bps/10000\rfloor$ (каноническое целочисленное отсечение `floor`, `05_HR_AND_ASSETS.md` §8.3), $Draw=Wages+Burden\le Pool$.
2. $Wages$ делится между участниками проекта пропорционально их сдельной стоимости методом наибольшего остатка (§2.5); у активных сотрудников с открытым `bonus_debt` доля `eop_bonus` входит в `AvailableBonusPool_m` под стандартный потолок `5000 bps` (`[P3]`, §5.3).
3. Остаток $Buffer_{rem}-Draw$ переходит в `7. Margin`, а `eop_settlement_status` фиксируется в `'SETTLED'`.

Условие проверяет суммарный прямой труд, поэтому быстрая и медленная бригада не создают перекос между собой.

---

## 8. `Rules Engine` (`rules_versions`) и контракт Anti-Anchoring (`Rule G`)

`Rules Engine` — отдельный слой версионированных значений (`rules_versions.parameters jsonb NOT NULL`, обязательные ключи — §2.3). Жизненный цикл строго односторонний: `DRAFT -> ACTIVE -> RETIRED`. После активации запись неизменяема и не удаляется `[INV-03]` (`fn_rules_versions_immutable`): запрещены `DELETE`, изменение `parameters`, `version_label`, `organization_id`, `activated_at` и возврат в `DRAFT`; единственное допустимое изменение — `ACTIVE -> RETIRED` с установкой `retired_at`. Новая версия создаётся с `effective_from`. Каждый слепок, бюджет, версия сметы и расчётный период хранит `rules_version_id` с `REFERENCES rules_versions(id) ON DELETE RESTRICT`.

**Контракт Anti-Anchoring (`RulesParametersSchema`):**

- В `Zod`-схемах (`RulesParametersSchema`), расчётном коде `TypeScript` и `DEFAULT`-ограничениях таблиц `PostgreSQL` **запрещены любые зашитые финансовые, карманные, холдовые и налоговые ставки** (`.default(...)` на `*_cents` / `*_bps` ставках запрещён).
- Отсутствие любого обязательного ключа при чтении `rules_versions.parameters` немедленно выбрасывает детерминированную ошибку **`RULES_PARAMETER_MISSING`**.

```ts
// @contract [CTR-08] [INV-01] — ноль .default() на финансовых и налоговых ставках
export const RulesParametersSchema = z.object({
  standard_hour_rate_cents: z.bigint().positive(),
  bwp_share_of_norm_bps: z.number().int().min(0).max(10000),
  motivation_share_of_norm_bps: z.number().int().min(0).max(10000),
  buffer_bps: z.number().int().min(0).max(10000),
  supervision_bps: z.number().int().min(0).max(10000),
  employer_burden_bps: z.number().int().min(0).max(10000),
  overhead_to_p6_bps: z.number().int().min(0).max(10000),
  material_markup_bps: z.number().int().min(0).max(50000),
  markup_to_p6_bps: z.number().int().min(0).max(10000),
  eng_service_p5_bps: z.number().int().min(0).max(10000),
  escrow_hold_bps: z.object({
    by_stage: z.record(InstallationStageSchema, z.number().int().min(0).max(10000)),
    by_origin_override: z.record(TaskOriginKindSchema, z.number().int().min(0).max(10000)),
  }),
  debt_recovery_cap_bps: z.number().int().min(0).max(5000),
  stand_down_burn_gap_bps: z.number().int().positive(),
  stand_down_sync_grace_minutes: z.number().int().positive(),
  roughin_basket_drift_threshold_bps: z.number().int().positive(),
  fresh_gallery_window_minutes: z.number().int().positive(),
  handover_inspection_window_minutes: z.number().int().positive(),
  realtime_evidence_sla_minutes: z.number().int().positive(),
  claim_single_block_minutes_tenths: z.number().int().positive(),
  claim_cumulative_window_minutes_tenths: z.number().int().positive(),
  zero_defect_nodes: z.number().int().positive(),
  zero_defect_bps: z.number().int().min(0).max(10000),
  eop_crew_share_bps: z.number().int().min(0).max(10000),
  itr_bonus_target_bps: z.number().int().min(0).max(10000),
  verification_cutoff_business_days: z.number().int().min(1).max(5),
  'feature_flag.mentorship_bonus': z.enum(['ON', 'OFF']),
});

export function parseRulesParameters(raw: unknown) {
  const parsed = RulesParametersSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`RULES_PARAMETER_MISSING: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
  }
  return parsed.data;
}
```

Группы параметров: денежные ставки и доли карманов (§2.3), холды по категориям, ставки `ITR`, пороги `price_drift_bps`, режимы НДС Кипра (`ART_11B_REVERSE_CHARGE`, `STANDARD_CY_19`, `REDUCED_CY_5`), потолок гашения долга, серии `zero_defect`, доля `eop`, окно `verification_cutoff_business_days`, флаги функций (`mentorship_bonus`), `mask_norms_in_field_app`, физические хвосты и коэффициенты запаса длин. Активация новой версии выполняется только `DIRECTOR` (`rules.%`) с `reason`.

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

## 10. Non-Normative Reference Test Vector Suite (`TV-01..TV-07`)

> **NON-NORMATIVE INPUTS CONTRACT:** All monetary amounts, hourly/daily wages, norm durations, and `*_bps` parameters (`7500`, `2600`, `3000`, `5000`, `500`) inside `TV-01..TV-07` are synthetic test inputs used strictly to verify deterministic `BigInt` state transitions and cent conservation in `Vitest`. Copying any numeric rate from `TV-01..TV-07` into production constants, `Zod` `.default()`, or SQL `DEFAULT` clauses is forbidden.

Все семь векторов `TV-01..TV-07` используют нейтральные идентификаторы проектов (`TV01_PRJ`, `TV02_PRJ_A`, `TV02_PRJ_B`, `TV03_PRJ_A`, `TV03_PRJ_B`, `TV05_PRJ`, `TV07_PRJ`) и ролевые идентификаторы сотрудников (`EMP_AE_1`, `EMP_E_1`, `EMP_E_STD_1`, `EMP_E_HT_1`, `EMP_EM_1`, `EMP_EM_2`, `EMP_EE_1`, `EMP_SUP_1`, `EMP_DIR_1`). Все расчёты ведутся строго в целых центах (`BigInt` `*_cents`), базисных пунктах (`*_bps`) и десятых долях минуты (`norm_minutes_tenths`) `[INV-01]`.

---

### 10.1. `TV-01` — `Multi-Month Lifecycle & 7-Pocket Conservation Vector` (`TV01_PRJ`)

**Назначение вектора:** сквозная двухмесячная сверка (`2026-10` и `2026-11`, режим `LIVE`, `mask_norms_in_field_app = FALSE`) замкнутости бюджета `0 + 7 Pockets` (`520000 -> 540500` центов), `Slip-First` взносов работодателя (`floor`), изоляции `ESCROW_RELEASE` между месяцами, `CALIBRATION_GRANT`, `CLIENT_RECOVERY`, переделки `REWORK_ASSIGNEE` с `rework_advisor`, `ZERO_DEFECT_BONUS` и закрытия `eop_bonus` на конце второго месяца. Строка `ESTIMATION_FEE_SKU` (`ENGINEERING_SERVICE`) ведётся отдельным счётом (`04` §9.3) и направляет **`0` центов** в `1. BWP` и `2. Motivation` `[INV-08]`; `feature_flag.mentorship_bonus = 'OFF'` (`mentorship_bonus = 0` центов, `0` записей леджера).

#### A. Синтетические входы `TV-01`: акторы и параметры `rules_snapshot`

Параметры `rules_snapshot` для `TV-01` берутся из колонки синтетического примера §2.3 (`standard_hour_rate_cents = 2000`, `bwp_share_of_norm_bps = 7500`, `motivation_share_of_norm_bps = 2600`, `buffer_bps = 1000`, `supervision_bps = 500`, `employer_burden_bps = 3000`, `overhead_to_p6_bps = 4000`, `material_markup_bps = 1000`, `markup_to_p6_bps = 4000`, `debt_recovery_cap_bps = 5000`, `zero_defect_nodes = 10`, `zero_defect_bps = 500`, `eop_crew_share_bps = 5000`, `itr_bonus_target_bps = 1500`). Каталог медиа на `Synology NAS`: `org/{org_id}/projects/TV01_PRJ/daily/`.

| `actor_id` | Роль | Ставка (`*_cents`) | Дневная база / норма | Режим оплаты | Функция в `TV-01` |
| :--- | :--- | ---: | :--- | :--- | :--- |
| `EMP_AE_1` | `AE` | `base_daily_rate_cents = 12000` | `480` мин / `4800` десятых (`8.0` н/ч) | `PIECEWORK_WITH_BASE_FLOOR` | Щит `EST-201`, неделимая магистраль `EST-101` |
| `EMP_E_1` | `E` | `base_daily_rate_cents = 10000` | `480` мин / `4200` десятых (`7.0` н/ч) | `PIECEWORK_WITH_BASE_FLOOR` | Трассы `EST-101`, `EXT-01`, `REC-01`, `REWORK_ASSIGNEE`, `EST-301` |
| `EMP_EM_1` | `EM` | `base_daily_rate_cents = 8500` | `480` мин / `3600` десятых (`6.0` н/ч) | `PIECEWORK_WITH_BASE_FLOOR` | Подрозетники `EST-102`, трассы `EST-101`, `EST-301` |
| `EMP_EM_2` | `EM` | `base_daily_rate_cents = 8500` | — | `PIECEWORK_WITH_BASE_FLOOR` | Внешний кандидат №3 в `rework_advisor` (`18` км, активная серия) |
| `EMP_EE_1` | `EE` | `hourly_rate_cents = 3000` | почасовой учёт | `HOURLY_PLUS_QUALITY_BONUS` | Индивидуальный пункт `Контур Б` реле, `ELECTRICAL_TEST` |
| `EMP_SUP_1` | `SUPERVISOR` | `hourly_rate_cents = 1800` | почасовой учёт | `HOURLY_PLUS_QUALITY_BONUS` | Ежедневная приёмка `Контур А` и вехи `Контур Б` |
| `EMP_DIR_1` | `DIRECTOR` | — | — | — | Утверждение `VO`, `CALIBRATION_GRANT`, периодов и `eop_bonus` |

#### B. День 0: входные строки замороженной сметы и ожидаемая раскладка `0 + 7 Pockets` (`cents`)

| `line_key` | `cost_class` / `stage` | `norm_minutes_tenths` | `escrow_hold_bps` | $V$ | `P0` | `P1` | `P2` | `P3` | `P4` | `P5` | `P6` | `P7` | $C$ (`client_price_cents`) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `EST-101` (`600` м) | `FIELD_LABOR` / `STAGE_3_CABLING` | `18000` (`30.0` н/ч) | `5000` | `60000` | `0` | `45000` | `15600` | `6000` | `19080` | `3000` | `18528` | `27792` | `135000` (`€1,350.00`) |
| `EST-102` (`100` шт.) | `FIELD_LABOR` / `STAGE_1_BOXES` | `7200` (`12.0` н/ч) | `10000` | `24000` | `0` | `18000` | `6240` | `2400` | `7632` | `1200` | `9011` | `13517` | `58000` (`€580.00`) |
| `EST-201` (`40` мод.) | `FIELD_LABOR` / `STAGE_4_DB_ENCLOSURES` | `6000` (`10.0` н/ч) | `10000` | `20000` | `0` | `15000` | `5200` | `2000` | `6360` | `1000` | `8976` | `13464` | `52000` (`€520.00`) |
| `EST-301` (`80` шт.) | `FIELD_LABOR` / `STAGE_5_SECOND_FIX` | `7200` (`12.0` н/ч) | `2500` | `24000` | `0` | `18000` | `6240` | `2400` | `7632` | `1200` | `7811` | `11717` | `55000` (`€550.00`) |
| `MAT-ALL` | `MATERIAL_SUPPLY` / — | `0` | — | `0` | `200000` | `0` | `0` | `0` | `0` | `0` | `8000` | `12000` | `220000` (`€2,200.00`) |
| **Итого День 0** | | **`38400`** (`64.0` н/ч) | | **`128000`** | **`200000`** | **`96000`** | **`33280`** | **`12800`** | **`40704`** | **`6400`** | **`52326`** | **`78490`** | **`520000`** (`€5,200.00`) |

Проверка замкнутости Дня 0: `200000 + 96000 + 33280 + 12800 + 40704 + 6400 + 52326 + 78490 = 520000`.

#### C. Входной поток событий (`2026-10-05 .. 2026-11-30`) и ожидаемые переходы состояния

| Шаг / Дата | Входное событие | Ожидаемый детерминированный выход (`cents` / `bps` / статус) |
| :--- | :--- | :--- |
| `D1` (`2026-10-05`) | `EST-101` магистраль `200` м (`6000` десятых = `10.0` н/ч), неделимый `task_crew_splits` `EMP_AE_1 = 6000 bps` (`3600` десятых), `EMP_EM_1 = 4000 bps` (`2400` десятых); `EMP_EM_1` соло `60` м (`1800` десятых); 6 фото `2048–2560 px` (`1` `NO_EXIF` в подвале с `CAPTURE_FRESH_VERIFIED`, `5` `VERIFIED`), `EMP_SUP_1` → `APPROVED` | Объём зафиксирован в `[CTR-04]` |
| `D2` (`2026-10-06`) | `EMP_EM_1`: `80` шт. `EST-102` (`5760` десятых = `9.6` н/ч). `EMP_AE_1`: `32/40` мод. `EST-201` (`4800` десятых = `8.0` н/ч), задержка поставки реле клиента → `BLOCKED_BY_TRADE` | База за часы `EMP_AE_1` сохранена (`[P2]`); холды `EST-102` и `EST-201` в `HELD` |
| `D3..D5` (`2026-10-07..09`) | `EMP_E_1` (`D3..D4`): остаток `EST-101` (`7200` десятых = `12.0` н/ч). `EMP_EM_1` (`D3..D5`): `3000` десятых (`5.0` н/ч) `EST-101` + `20` шт. `EST-102` (`1440` десятых = `2.4` н/ч) | Завершён `Контур А` по `EST-101` и `EST-102` |
| `D6..D7` (`2026-10-12..13`) | `EXT-01` (`EXTRA_WORK`, `STAGE_3_CABLING`, холд `0 bps`): согласовано до старта работ `+18000` (`12000` труд `2400` десятых, $V=8000$ + `6000` материал по закупке, `markup_bps = 0`, `reason = 'VO_AT_COST'`), выполнил `EMP_E_1` за `240` мин. `EMP_DIR_1` утверждает `CALIBRATION_GRANT` на `EST-201`: `+1200` десятых (`+4000` центов `P3_BUFFER_AWP -> P2_MOTIVATION[STAGE_4_DB_ENCLOSURES]`) | Выручка проекта `520000 -> 538000`; плановый `P3` уменьшен на `4000` |
| `D10` (`2026-10-16`) | `EMP_SUP_1` закрывает `Контур Б` по `EST-101` (`APPROVED`) | Внутримесячный `HOLD_RELEASE` холдов `EST-101` (`EMP_AE_1: 1000`, `EMP_EM_1: 1375`, `EMP_E_1: 2625`) |
| `D14..D16` (`2026-10-22..26`) | Веха `AFTER_PLASTER` `EST-102`: `4` точки разбиты смежниками (`THIRD_PARTY_DAMAGE` → `REC-01` `CLIENT_RECOVERY`, `+2500` выручка, `288` десятых, $V=960$, холд `0 bps`); `6` точек — брак плоскости `EMP_EM_1` (`batch_defect_rate_bps = 750`, `node_total_defect_rate_bps = 600`, `w_rework_minutes_tenths = 432`, `c_rework_cents = 1440`). Назначен `EMP_E_1` (`REWORK_ASSIGNEE`, `120` мин на `REC-01` + `REWORK`) | Выручка `538000 -> 540500`; `REWORK_DEDUCT = -1440` из `HELD` `EMP_EM_1` (`2750 -> 1310`, `HOLD_RELEASE = 1310`); серия `zero_defect` `EMP_EM_1 -> 0` |
| `D17..D18` (`2026-10-27..28`) | `EMP_AE_1` (`240` мин): оставшиеся `8` мод. `EST-201` (`1200` смета + `1200` грант = `2400` десятых, `task_submission_piece_cents = 8000`). `EMP_EE_1` закрывает `Контур Б` `ELECTRICAL_TEST` (`0` замечаний) | `HOLD_RELEASE` `EST-201` `EMP_AE_1` (`2667 + 1333 = 4000`); при `streak_before = 11 >= 10` начислен `ZERO_DEFECT_BONUS = floor(8000 * 500 / 10000) = 400` |
| `D20` (`2026-10-30`) | `EMP_E_1` (`420` мин): `40` шт. `EST-301` (`3600` десятых = `6.0` н/ч, `piece_cents = 12000`) | Холд `2500 bps` от доли превышения (`floor(2625 * 2500 / 10000) = 656`) остаётся в `HELD` на конец `2026-10` |
| `2026-10-31` | Закрытие периода `2026-10` после `verification_cutoff_at` (`LOCKED`) | Заморожены строки `payroll_entries` за `2026-10` `[INV-03]` |
| `D21` (`2026-11-02`) | `EMP_EM_1` (`480` мин): оставшиеся `40` шт. `EST-301` (`3600` десятых = `6.0` н/ч). Подписан `FINAL_HANDOVER` (`STAGE_6_TESTING_EAC`) | Техническая сдача закрыта; `eop_settlement_status = 'PENDING_MONTH_CLOSE'`; `HOLD_RELEASE = 875` (`EMP_EM_1` в `2026-11`) и **`ESCROW_RELEASE = 656`** (`EMP_E_1` из `2026-10 -> 2026-11`) |
| `2026-11-30` | Закрытие периода `2026-11` (`LOCKED`) и расчёт `eop_bonus` | `eop_settlement_status = 'SETTLED'`; финальный `closing sweep` |

**Ожидаемая матрица `rework_advisor` на шаге `D16` (`w_rework_minutes_tenths = 432`, `c_rework_cents = 1440`):**

| `rank` | `candidate_employee_id` | `queue` | `flags` | `score` | `selectable` | `net_company_effect_cents` (`DIRECTOR_VIEW`) |
| :---: | :--- | :--- | :--- | ---: | :---: | ---: |
| `1` | `EMP_EM_1` (`EM`) | `SELF_REWORK` | `GRADE_FIT`, `BUSY_OTHER_SITE` | `105000` | `FALSE` | `0` (сделки `0`, удержание `-1440`) |
| `2` | `EMP_E_1` (`E`) | `REWORK_ASSIGNEE` | `SAME_SITE`, `GRADE_FIT` | `25000` | `TRUE` | `0` (выплата `+1440` полностью покрыта `REWORK_DEDUCT = 1440`) |
| `3` | `EMP_EM_2` (`EM`) | `REWORK_ASSIGNEE` | `GRADE_FIT`, `OFF_SITE_TRAVEL` (`18` км), `ZERO_DEFECT_ACTIVE` | `400` | `TRUE` | `-72` (`zero_defect` надбавка) + переезд |
| `4` | `EMP_AE_1` (`AE`) | `REWORK_ASSIGNEE` | `SAME_SITE`, `GRADE_MISMATCH`, `CRITICAL_PATH_RISK` | `-8000` | `TRUE` | риск срыва критического пути |

#### D. Ожидаемые расчётные листы `Slip-First` (`2026-10` и `2026-11`, все суммы в `cents`)

**Период `2026-10` — полевая бригада:**

| `actor_id` | `worked_minutes` | `base_worked_cents` ($B_1$) | `piece_cents` ($P_1$) | `excess_cents` ($E_1$) | Декомпозиция $P_1$ → доли $E_1$ (`Largest Remainder`) | Неснятый `HELD` на `2026-10-31` | Удержание / `ZDB` | `payable_cents` (`slip_taxable_gross`) | `employer_burden_cents` (`floor(gross*3000/10000)`) | `monthly_piece_to_base_bps` |
| :--- | ---: | ---: | ---: | ---: | :--- | ---: | ---: | ---: | ---: | ---: |
| `EMP_AE_1` | `1200` (`20.0` ч) | `30000` | `36000` | `6000` | `12000 / 16000 / 8000` → `2000 / 2667 / 1333` | `0` | `+400` (`ZDB`) | **`36400`** | **`10920`** | `12000` |
| `EMP_EM_1` | `2400` (`40.0` ч) | `42500` | `48000` | `5500` | `24000 / 24000` → `2750 / 2750` | `0` | `-1440` (`REWORK`) | **`46560`** | **`13968`** | `11294` |
| `EMP_E_1` | `1740` (`29.0` ч) | `36250` | `46400` | `10150` | `24000 / 8000 / 1440 / 960 / 12000` → `5250 / 1750 / 315 / 210 / 2625` | `656` (`EST-301`) | `0` | **`45744`** | **`13723`** | `12800` |
| **Итого field `2026-10`** | **`5340`** | **`108750`** | **`130400`** | **`21650`** | | **`656`** | **`-1040`** | **`128704`** | **`38611`** | — |

Инварианты шага `2026-10`:
- Предельная стоимость `REWORK_ASSIGNEE` у `EMP_E_1`: без задачи переделки $E = 8710$, с переделкой $E = 10150 \implies M = 1440 = D \implies D - M = 0$.
- Эффект `CALIBRATION_GRANT` у `EMP_AE_1`: без гранта $E = 2000$, с грантом $E = 6000 \implies \Delta E = 4000$ (ровно сумма гранта из `3. Buffer / AWP`).
- **ИТР `2026-10`** (`P5_ENG_SUPERVISION`): `EMP_EE_1` `60` мин = `3000` + `itr_quality_bonus` `450`; `EMP_SUP_1` `90` мин = `2700` + `itr_quality_bonus` `405` (`coefficient_bps = 10000`, `escaped_qa_defects = 0`). Итого выплата ИТР **`6555` центов**, взносы `Slip-First` `floor(6555 * 3000 / 10000)` = **`1966` центов** (`4. Taxes`).

**Период `2026-11` — полевая бригада (`Accrual-Period Isolation`):**

| `actor_id` | `worked_minutes` | `base_worked_cents` ($B_2$) | `piece_cents` ($P_2$) | `excess_cents` ($E_2$) | `escrow_release_cents` (`2026-10 -> 2026-11`) | `payable_cents` (`slip_taxable_gross`) | `employer_burden_cents` (`floor`) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `EMP_EM_1` | `480` (`8.0` ч) | `8500` | `12000` | `3500` (`875` снят внутри `2026-11`) | `0` | **`12000`** | **`3600`** |
| `EMP_E_1` | `0` (`0.0` ч) | `0` | `0` | `0` | **`656`** (`ESCROW_RELEASE`) | **`656`** | **`196`** (`floor(656*3000/10000)`) |
| **Итого field `2026-11`** | **`480`** | **`8500`** | **`12000`** | **`3500`** | **`656`** | **`12656`** | **`3796`** |

Суммарный прямой труд до `eop_bonus`: `128704 + 12656 = 141360` центов (`P1 = 117250`, `P2 = 24110`). Суммарный факт `4. Taxes` до `eop_bonus`: `38611 + 3600 + 196 + 1966 =` **`44373` цента**.

#### E. Ожидаемый `7-Pocket Waterfall` до и после `eop_bonus` (`520000 -> 540500` центов)

| Карман (`pocket_key`) | `planned_day0_cents` | `planned_cents` (после `EXT-01`, `REC-01`, гранта) | Факт до `eop_bonus` (`cents`) | Отклонение до `eop_bonus` | `eop_bonus` & `closing sweep` (`2026-11-30`) | Итоговый факт `SETTLED` (`cents`) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `0. Materials` (`P0_MATERIALS`) | `200000` | `206000` | `206000` | `0` | `0` | **`206000`** |
| `1. BWP` (`P1_BWP`) | `96000` | `102720` | `117250` | `+14530` | `0` | **`117250`** |
| `2. Motivation` (`P2_MOTIVATION`) | `33280` | `39609` | `24110` | `-15499` | `+3729` (`eop_bonus` wages) | **`27839`** |
| `3. Buffer / AWP` (`P3_BUFFER_AWP`) | `12800` | `9696` | `9696` | `0` | `-4847` (`draw`) `-4849` (`sweep`) | **`0`** |
| `4. Taxes` (`P4_TAXES`) | `40704` | `43553` | `44373` | `+820` | `+1118` (`eop_bonus` burden) | **`45491`** |
| `5. Eng & Supervision` (`P5_ENG_SUPERVISION`) | `6400` | `6848` | `6555` | `-293` | `0` | **`6555`** |
| `6. Company Expenses` (`P6_COMPANY_EXPENSES`) | `52326` | `52828` | `52828` | `0` | `0` | **`52828`** |
| `7. Margin` (`P7_MARGIN`) | `78490` | `79246` | **`79688`** | `+442` | `+4849` (остаток буфера) | **`84537`** |
| **Итого выручка** | **`520000`** | **`540500`** | **`540500`** | **`0`** | **`0`** | **`540500`** |

Проверка расчёта `eop_bonus` на закрытии `2026-11`:
- Ворота: `Actual Direct Labor = 117250 + 24110 = 141360 <= Planned (102720 + 39609 = 142329)` и `Remaining Buffer = 9696 > 0` → `condition_met = TRUE`.
- `Pool = floor(9696 * 5000 / 10000) = 4848`; `Wages = floor(4848 * 10000 / 13000) = 3729`; `Burden = floor(3729 * 3000 / 10000) = 1118`; `Draw = 3729 + 1118 = 4847 <= 4848`.
- Доли `Wages = 3729` по сдельной базе проекта (`EMP_AE_1: 36000`, `EMP_EM_1: 60000`, `EMP_E_1: 46400`, сумма `142400`) методом `Largest Remainder`: **`943` / `1571` / `1215`** (`943 + 1571 + 1215 = 3729`).
- Остаток буфера `9696 - 4847 = +4849` переходит в `7. Margin`: `79688 + 4849 =` **`84537` центов** (`€845.37`).
- Тождество сохранения центов после `SETTLED`: `206000 + 117250 + 27839 + 0 + 45491 + 6555 + 52828 + 84537 = 540500`.
- Срезы аналитики `2..5` (`end_to_end_analytics`): `calibration_buffer = 4000`, `rework_cost_overrun = 1440 gross -> 0 net`, `grade_mismatch_cost = 0`, `CLIENT_RECOVERY = +1540 net` (`2500 - 960`), `UNCOMMUNICATED_CHANGE = 0`, `mentorship_bonus = 0 [OFF]`, `NO_EXIF = 1/31`, `escaped_qa_defects = 0`, статус эскалации всей бригады — `GREEN`.

---

### 10.2. Компактные детерминированные микро-векторы `TV-02..TV-07` (`Input -> Expected Cent Outputs`)

#### `TV-02` — `Accrual-Period Isolation, Base Floor & Cross-Project Subsidy Alert` (`Rules A & D`, `[P2] + [P5]`)

| Поле | Вход (`cents` / `bps`) | Ожидаемый детерминированный выход |
| :--- | :--- | :--- |
| Активность текущего месяца $m$ | `EMP_E_2` на `TV02_PRJ_A`: $B_{m,A} = 80000$, $P_{m,A} = 95000$ (холд `0`); на `TV02_PRJ_B`: $B_{m,B} = 40000$, $P_{m,B} = 20000$ | Суммарно за месяц $m$: $B_m = 120000$, $P_m = 115000$; базовый пол месяца $\max(120000,\; 115000) = \mathbf{120000}$ |
| Эскроу прошлого месяца $m' < m$ | Разморожен вехой в месяце $m$ на `TV02_PRJ_A`: `ESCROW_RELEASE = 30000` | Добавляется **поверх** $\max(B_m, P_m)$: `payable_cents = 120000 + 30000 =` **`150000` центов** (`0` центов изъято в пользу недобора месяца $m$) |
| Метрика эскалации и сигналы `[P5]` | Пороги `05` §9.1 и правила `03` §3.2, §3.6 | `monthly_piece_to_base_bps = floor(115000 * 10000 / 120000) =` **`9583`** (`ESCROW_RELEASE` исключён из числителя); выпускаются `DECISION_SIGNAL` **`MONTHLY_BASE_TOPUP_SIGNAL = 5000`** (`120000 - 115000`) и `DECISION_SIGNAL` **`PROJECT_BASE_SUBSIDY_ALERT = 20000`** по `TV02_PRJ_B` (`40000 - 20000`) |

#### `TV-03` — `Buffer Subrogation & Unified 5000 bps Payable-Only Cap (Active & Offboarding)` (`Rules B & C`, `[P0..P3]`)

| Период | Вход (`cents` / `bps` / статус) | Ожидаемый детерминированный выход |
| :--- | :--- | :--- |
| **Месяц 1** (брак на `TV03_PRJ_A`) | Стоимость `REWORK_ASSIGNEE` `c_rework_cents = 10000`; неоплаченный `HELD` виновника `EMP_EM_3` на дефектной вехе `= 2000` | `2000` списано через `REWORK_DEDUCT` из `HELD`; дефицит **`-8000`** немедленно суброгирован/списан в расход `3. Buffer / AWP` проекта `TV03_PRJ_A` (`[P1]`, не ставится на баланс как актив); открыт переходящий остаток `bonus_debt = 8000` с `origin_project_id = TV03_PRJ_A` |
| **Месяц 2** (активный сотрудник на `TV03_PRJ_B`, `TV03_PRJ_A` ещё `NOT_ELIGIBLE`) | $B_2 = 100000$, $P_2 = 115000$ ($E_2 = 15000$: новый `HELD = 6000`, `AVAILABLE = 9000`); `debt_recovery_cap_bps = 5000` | Потолок `5000 bps` применяется **строго к `AVAILABLE`** (`floor(9000 * 5000 / 10000) =` **`4500`** удержано; `0` из `6000` `HELD`); на руки выплачено `100000 + 9000 - 4500 =` **`104500` центов** (`[P3]`); `2. Motivation` `TV03_PRJ_B` списан на полные `15000`; **`+4500`** регенерировано в открытый `3. Buffer / AWP` проекта `TV03_PRJ_A`; переходящий остаток **`3500`** |
| **Месяц 3** (увольнение / offboarding, `TV03_PRJ_A` уже `'SETTLED'`) | Финальный лист: $B_3 = 50000$, финальные одобренные `AVAILABLE`-бонусы `= 2000`; **единый потолок `debt_recovery_cap_bps = 5000` (`50 %`)** | Почасовая база `50000` на `100 %` неприкосновенна (`[P0 / P2]`); единый потолок `5000 bps` удерживает **`floor(2000 * 5000 / 10000) = 1000` центов** из `AVAILABLE`, гарантируя сотруднику выплату **`50000 + 1000 = 51000` центов** (`€510.00`, минимум `50 %` финального бонуса сохранено, `[P3]`); так как `TV03_PRJ_A` уже `'SETTLED'`, **`+1000`** зачисляются в возврат `6. Company Expenses` с меткой `origin_project_id = TV03_PRJ_A`; остаток **`3500 - 1000 = 2500` центов** закрывается внутри компании записью `DEBT_WRITE_OFF` как `unrecovered_loss` (`0` вторичного удара по `P&L`) |

#### `TV-04` — `Uncommunicated Spec Change & Verification Cutoff Offset` (`Rules P2/P5 & F`)

| Подвектор | Вход (`cents`) | Ожидаемый детерминированный выход |
| :--- | :--- | :--- |
| **`TV-04a`** (`UNCOMMUNICATED_CHANGE`) | Переделка стоимостью `3000` центов из-за не доведённого до бригады изменения чертежа | Удержание с рабочего = **`0`**, серия `zero_defect_bonus` не сбрасывается (`[P2]`); расход **`3000`** относится на `3. Buffer / AWP` + выпускается `DECISION_SIGNAL` `UNCOMMUNICATED_CHANGE` (`[P5]`) |
| **`TV-04b`** (окно `verification_cutoff_at`) | **Месяц 1:** $B_1 = 100000$, принятая до `verification_cutoff_at` сделка $P_1 = 92000$, задача в `NEED_INSPECTION` после отсечки имеет отложенную сделку $P_{\text{def}} = 18000$ (холд `0`). **Месяц 2:** $B_2 = 100000$, текущая сделка $P_2 = 105000$, отложенная задача получает `APPROVED` (`18000`) | **Месяц 1:** выплачивается база **`100000` центов** (`base_topup_cents = 8000`, `[P0]`) и записывается **`prior_base_topup_offset_cents = 8000`**. **Месяц 2:** чистый отложенный кредит `18000 - 8000 =` **`10000`**, брутто к выплате `max(100000, 105000) + 10000 =` **`115000` центов**. Сумма за 2 месяца: `100000 + 115000 =` **`215000 == 110000 + 105000`** (`0` двойной оплаты смены, `[P1 + P2]`) |

#### `TV-05` — `EoP Bonus Gate Block & Mid-Month Deferral` (`Rule E`, `[P1]`)

| Шаг | Вход (`cents` / статус) | Ожидаемый детерминированный выход |
| :--- | :--- | :--- |
| День 12 месяца (`STAGE_6_TESTING_EAC`) | Техническая сдача `FINAL_HANDOVER` проекта `TV05_PRJ` подписана в середине месяца | Технический акт закрыт немедленно; `eop_settlement_status` переходит `'NOT_ELIGIBLE' -> 'PENDING_MONTH_CLOSE'`; выплата `eop_bonus` внутри месяца = **`0`** |
| Конец месяца (`payroll_runs` close) | `Actual Direct Labor = 131000` `>` `Planned (BWP + Motivation) = 128000`, при этом `Remaining Buffer = 8800 > 0` | Ворота `131000 <= 128000` **не пройдены** (`condition_met = FALSE`): **`eop_bonus = 0`**, весь остаток буфера **`+8800` центов** переносится в `7. Margin`, `eop_settlement_status = 'SETTLED'` |

#### `TV-06` — `CLIENT_SUPPLIED & NEGATIVE_LINE_CONTRIBUTION Hard Block` (`[INV-08]` & `Rule G`, `[P1]`)

| Подвектор | Вход (`cents` / `norm_minutes_tenths`) | Ожидаемый детерминированный выход |
| :--- | :--- | :--- |
| **`TV-06a`** (`CLIENT_SUPPLIED = TRUE`) | Позиция светильника поставки заказчика + связанная строка монтажа `FIELD_LABOR` на `300` `norm_minutes_tenths` | Строка `MATERIAL_SUPPLY` получает `client_price_cents = 0` и **`p0_cents = 0`** в `0. Materials`; строка `FIELD_LABOR` сохраняет полные **`300` `norm_minutes_tenths`** и штатно наполняет карманы `1..7` |
| **`TV-06b`** (`NEGATIVE_LINE_CONTRIBUTION`) | Строка `FIELD_LABOR` с ценой `client_price_cents = 2000`, для которой обязательные карманы `1..5` требуют `P_1 + P_2 + P_3 + P_4 + P_5 = 2450` (`Rest = -450`) | Движок выпускает **`HARD_BLOCK` `NEGATIVE_LINE_CONTRIBUTION`**, блокирующий `DRAFT -> SENT` (и `DRAFT -> APPROVED`) до переоценки строки либо явного override `DIRECTOR` с обязательным `reason` (при override: `p6_cents = 0`, `p7_cents = -450`, сумма `2450 + 0 - 450 = 2000`) |

#### `TV-07` — `SHADOW_RUN High-Trust Gate & Non-Cannibalizing Payroll Isolation` (`#3.2`, `[P0] + [P2] + [P5]`)

| Шаг | Вход (`cents` / `bps` / `trust_level`) | Ожидаемый детерминированный выход |
| :--- | :--- | :--- |
| **`TV-07a`** (шлюз допуска `HIGH_TRUST_BENCHMARK`) | Попытка назначить задачу с `norm_maturity_status = 'SHADOW_RUN'` на `TV07_PRJ` сотруднику `EMP_E_STD_1` (`trust_level = 'STANDARD_TRUST'`) | Назначение и `TASK_START` отклоняются с **`HARD_BLOCK` `SHADOW_RUN_TRUST_REQUIRED`** (`0` мутаций применено) |
| **`TV-07b`** (изоляция расчёта без каннибализации бонуса) | Сотрудник `EMP_E_HT_1` (`trust_level = 'HIGH_TRUST_BENCHMARK'`, часовой эквивалент базы `€10.00/ч` = `1000` центов/ч): `120` ч на проверенных задачах `'LIVE_VALIDATED'` ($B_{\text{live}} = 120000$, $P_{\text{live,avail}} = 155000$, холд `0`) + `40` ч на обкатке новой сборки `'SHADOW_RUN'` ($B_{\text{shadow}} = 40000$, плановая норма скрыта в `WORKER_VIEW`) | $\text{GrossBeforeReworkOffset} = B_{\text{shadow}} + \max(B_{\text{live}},\; P_{\text{live,avail}}) = 40000 + \max(120000,\; 155000) =$ **`195000` центов** (`€1,950.00` — полный live-бонус **`+35000` центов** сохранён на `100 %`, ноль каннибализации часами `SHADOW_RUN`); метрика эффективности `monthly_piece_to_base_bps = floor(155000 * 10000 / 120000) =` **`12916`** (часы `SHADOW_RUN` исключены из `PIP`); фактические замеры `40` ч записаны в `shadow_run_observations` |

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
-- Shared ENUM signal_severity declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM norm_maturity_status declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM employee_trust_level declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM project_stand_down_status declared in 00_MASTER_CONTEXT §4.3
create type rules_status as enum ('DRAFT','ACTIVE','RETIRED');
create type budget_status as enum ('PLANNED','ACTIVE','CLOSED');
create type eop_settlement_status as enum ('NOT_ELIGIBLE','PENDING_MONTH_CLOSE','SETTLED');
create type payroll_status as enum ('OPEN','CALCULATED','APPROVED','LOCKED','PAID');
create type payroll_mode as enum ('SHADOW','LIVE');
create type ledger_bucket as enum ('AVAILABLE','HELD','DEBT');
create type ledger_tx_type as enum (
  'BASE_ACCRUAL','PIECE_EXCESS_AVAILABLE','PIECE_EXCESS_HELD','HOLD_RELEASE','ESCROW_RELEASE',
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
  project_id       uuid not null references public.projects(id),   -- shared identity key (Node 1)
  quote_version_id uuid not null,                       -- ссылка по значению, слепок [CTR-02]
  rules_version_id uuid not null references rules_versions(id) on delete restrict,
  revenue_cents    bigint not null check (revenue_cents >= 0),
  status           budget_status not null default 'PLANNED',
  eop_settlement_status eop_settlement_status not null default 'NOT_ELIGIBLE',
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
  director_override_reason text,
  created_at       timestamptz not null default now(),
  -- чистота карманов и защита NEGATIVE_LINE_CONTRIBUTION [P1]
  check (cost_class <> 'ENGINEERING_SERVICE' or (p1_cents = 0 and p2_cents = 0)),
  check (cost_class <> 'MATERIAL_SUPPLY' or (p1_cents = 0 and p2_cents = 0 and p3_cents = 0 and p4_cents = 0 and p5_cents = 0)),
  check (cost_class <> 'FIELD_LABOR' or p0_cents = 0),
  check (not client_supplied or (cost_class <> 'MATERIAL_SUPPLY') or (p0_cents = 0 and client_price_cents = 0)),
  check ((p1_cents + p2_cents + p3_cents + p4_cents + p5_cents <= client_price_cents)
         or (p6_cents = 0 and length(btrim(coalesce(director_override_reason, ''))) > 0)),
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
  check (to_pocket <> 'P2_MOTIVATION' or stage is not null),
  check (length(btrim(reason)) >= 3),
  check (status = 'PENDING_APPROVAL' or (decided_by is not null and length(btrim(coalesce(reason, ''))) >= 3))
);

create function public.fn_budget_balanced(p_budget uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(sum(actual_cents),0) = (select revenue_cents from public.project_budgets where id = p_budget)
  from public.budget_pockets where budget_id = p_budget;
$$;
```

### 11.4. Зарплата и леджер

```sql
-- @invariant [INV-05] — ежемесячные расчётные периоды (payroll_periods)
create table payroll_runs (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  period_key       text not null check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  mode             payroll_mode not null default 'SHADOW',
  status           payroll_status not null default 'OPEN',
  rules_version_id uuid not null references rules_versions(id) on delete restrict,
  verification_cutoff_at timestamptz not null,         -- окно 2–3 рабочих дня после конца месяца до LOCKED (§3.5)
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
  worked_minutes_shadow integer not null default 0 check (worked_minutes_shadow >= 0),
  worked_minutes_live   integer not null default 0 check (worked_minutes_live >= 0),
  base_shadow_cents  bigint not null default 0 check (base_shadow_cents >= 0),
  base_live_cents    bigint not null default 0 check (base_live_cents >= 0),
  base_worked_cents  bigint not null check (base_worked_cents >= 0),
  piece_cents        bigint not null check (piece_cents >= 0),   -- только контур LIVE_VALIDATED (§3.2)
  excess_cents       bigint generated always as (greatest(piece_cents - base_live_cents, 0)) stored,
  base_topup_cents   bigint generated always as (greatest(base_live_cents - piece_cents, 0)) stored,
  held_excess_cents  bigint not null default 0 check (held_excess_cents >= 0),
  avail_excess_cents bigint not null default 0 check (avail_excess_cents >= 0),
  zero_defect_cents  bigint not null default 0 check (zero_defect_cents >= 0),
  overtime_cents     bigint not null default 0 check (overtime_cents >= 0),
  escrow_release_cents bigint not null default 0 check (escrow_release_cents >= 0),   -- ESCROW_RELEASE прошлых месяцев m' < m
  eop_bonus_cents    bigint not null default 0 check (eop_bonus_cents >= 0),
  deferred_piece_net_cents bigint not null default 0 check (deferred_piece_net_cents >= 0),
  prior_base_topup_offset_cents bigint not null default 0 check (prior_base_topup_offset_cents >= 0),
  rework_deduct_cents bigint not null default 0 check (rework_deduct_cents >= 0),
  gross_before_debt_cents bigint not null check (gross_before_debt_cents >= 0),
  debt_recovery_cents bigint not null default 0 check (debt_recovery_cents >= 0),
  payable_cents      bigint not null,                  -- slip_taxable_gross_cents (Slip-First)
  employer_burden_cents bigint not null check (employer_burden_cents >= 0),
  unique (payroll_run_id, employee_id),
  check (worked_minutes = worked_minutes_shadow + worked_minutes_live),
  check (base_worked_cents = base_shadow_cents + base_live_cents),
  check (payable_cents = gross_before_debt_cents - debt_recovery_cents),
  -- база неприкосновенна [P0 / INV-05]: выплата не меньше полной базы за отработанные часы (shadow + live)
  check (payable_cents >= base_worked_cents)
);

create table payroll_entry_tasks (                      -- разбор P_piece и отложенных задач NEED_INSPECTION
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  payroll_entry_id uuid not null references payroll_entries(id),
  task_id          uuid not null,
  project_id       uuid not null references public.projects(id),
  origin_project_id uuid references public.projects(id), -- для WARRANTY_DLP (POST_PROJECT_WARRANTY_COST)
  stage            installation_stage not null,
  task_origin_kind task_origin_kind not null,
  norm_maturity_status public.norm_maturity_status not null default 'LIVE_VALIDATED',
  accepted_norm_minutes_tenths integer not null,
  split_bps        integer not null check (split_bps between 1 and 10000),
  conditions_bps   integer not null check (conditions_bps > 0),
  piece_cents      bigint not null,
  deferred_from_period text,
  prior_base_topup_offset_cents bigint not null default 0 check (prior_base_topup_offset_cents >= 0),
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

create or replace function fn_ledger_balance(p_org uuid, p_emp uuid, p_bucket ledger_bucket)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_cents)::bigint, 0)
    from public.ledger_transactions
   where organization_id = p_org
     and employee_id = p_emp
     and bucket = p_bucket
     and status = 'APPROVED'
     and (
       (
         auth.role() = 'service_role'
         and pg_catalog.current_setting('role', true) is distinct from 'authenticated'
         and session_user <> 'authenticated'
       )
       or (
         auth_guard.session_is_live()
         and p_org = auth_guard.org_id()
         and (
           auth_guard.has_perm('finance.payroll.read')
           or (
             p_emp = auth.uid()
             and auth_guard.has_perm('finance.payroll.read_own')
             and auth_guard.field_session_mode() = 'BYOD_PERSONAL_PWA'
           )
         )
       )
     );
$$;

create table bonus_debt_ledger (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  employee_id      uuid not null references employees(id),
  origin_project_id uuid not null references public.projects(id),   -- суброгация 3. Buffer / AWP [P1] (§5.2)
  opened_period    text not null,
  opening_cents    bigint not null check (opening_cents > 0),
  recovered_cents  bigint not null default 0 check (recovered_cents >= 0),
  written_off_cents bigint not null default 0 check (written_off_cents >= 0),
  recovery_cap_bps integer not null check (recovery_cap_bps between 0 and 5000),  -- единый потолок <= 5000 bps (активный И увольнение, §5.3)
  status           text not null default 'OPEN' check (status in ('OPEN','CLEARED','WRITTEN_OFF')),
  written_off_to_budget uuid references project_budgets(id),   -- внутреннее закрытие unrecovered_loss (не балансовый актив)
  created_at       timestamptz not null default now(),
  check (recovered_cents + written_off_cents <= opening_cents)
);

-- @invariant [INV-01] [INV-06] — наблюдения контура SHADOW_RUN (HIGH_TRUST_BENCHMARK) для перспективной калибровки норм
create table public.shadow_run_observations (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references public.organizations(id),
  project_id       uuid not null references public.projects(id),
  employee_id      uuid not null references public.employees(id),
  period_key       text not null check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  task_id          uuid not null,
  catalog_sku_or_assembly text not null,
  stage            public.installation_stage not null,
  seeded_norm_minutes_tenths integer not null check (seeded_norm_minutes_tenths >= 0),
  observed_worked_minutes_tenths integer not null check (observed_worked_minutes_tenths > 0),
  base_shadow_paid_cents bigint not null check (base_shadow_paid_cents >= 0),
  graduated_to_live_at timestamptz,
  graduated_by     uuid references public.employees(id),
  graduation_reason text,
  created_at       timestamptz not null default now(),
  check (graduated_to_live_at is null or (graduated_by is not null and length(btrim(graduation_reason)) >= 3))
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
  conditions_bps   integer not null check (conditions_bps > 0),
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
  check (queue is null or cause = 'SELF_DEFECT'),
  check (status = 'PENDING_APPROVAL' or length(btrim(coalesce(reason, ''))) >= 3)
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
  unique (employee_id, period_key),
  check (status = 'PENDING_APPROVAL' or (decided_by is not null and length(btrim(coalesce(reason, ''))) >= 3))
);

create table eop_bonus_runs (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  budget_id        uuid not null references project_budgets(id),
  payroll_run_id   uuid references payroll_runs(id),
  eop_settlement_status eop_settlement_status not null default 'PENDING_MONTH_CLOSE',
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
  check (wages_cents + burden_cents <= pool_cents),
  check (status = 'PENDING_APPROVAL' or (decided_by is not null and length(btrim(coalesce(reason, ''))) >= 3))
);

-- @invariant [INV-06]
create table payroll_audit_log (
  id               uuid primary key default public.gen_uuid_v7(),
  organization_id  uuid not null references organizations(id),
  entity_type      text not null,
  entity_id        uuid not null,
  decision         approval_status not null,
  actor_id         uuid not null references employees(id),
  reason           text not null check (length(btrim(reason)) >= 3),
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
create trigger trg_node3_snapshots_immutable before update or delete on public.node3_snapshots
  for each row execute function public.fn_forbid_mutation();
```

### 11.6. Блокировки и RLS

```sql
-- @invariant [INV-03]: полная заморозка закрытых payroll_runs и дочерних строк ведомости
create or replace function public.fn_payroll_runs_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('APPROVED', 'LOCKED', 'PAID') or (old.mode = 'LIVE' and old.status <> 'OPEN') then
      raise exception 'HistoricalFreezeError: payroll_runs % (% / %) cannot be deleted', old.id, old.mode, old.status
        using errcode = 'P0001';
    end if;
    return old;
  end if;
  if old.status = 'PAID' then
    raise exception 'HistoricalFreezeError: PAID payroll_runs % is immutable', old.id using errcode = 'P0001';
  end if;
  if old.status = 'LOCKED' then
    if new.status <> 'PAID'
       or new.payout_date is null
       or (pg_catalog.to_jsonb(new) - 'status' - 'payout_date' - 'row_version' - 'updated_at')
          is distinct from
          (pg_catalog.to_jsonb(old) - 'status' - 'payout_date' - 'row_version' - 'updated_at') then
      raise exception 'HistoricalFreezeError: LOCKED payroll_runs % allows only LOCKED -> PAID payout_date transition', old.id
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger trg_payroll_runs_immutable before update or delete on public.payroll_runs
  for each row execute function public.fn_payroll_runs_immutable();

create or replace function public.trg_payroll_locked_immutable() returns trigger
language plpgsql set search_path = '' as $$
declare v_st public.payroll_status;
begin
  if tg_table_name = 'payroll_entries' then
    if tg_op = 'UPDATE' and new.payroll_run_id is distinct from old.payroll_run_id then
      raise exception 'HistoricalFreezeError: payroll_entries.payroll_run_id parent key is immutable' using errcode = 'P0001';
    end if;
    select status into v_st from public.payroll_runs where id = coalesce(new.payroll_run_id, old.payroll_run_id);
  else
    if tg_op = 'UPDATE' and new.payroll_entry_id is distinct from old.payroll_entry_id then
      raise exception 'HistoricalFreezeError: payroll_entry_tasks.payroll_entry_id parent key is immutable' using errcode = 'P0001';
    end if;
    select r.status into v_st
      from public.payroll_entries pe join public.payroll_runs r on r.id = pe.payroll_run_id
     where pe.id = coalesce(new.payroll_entry_id, old.payroll_entry_id);
  end if;
  if v_st in ('LOCKED','PAID') then
    raise exception 'HistoricalFreezeError: payroll run is %', v_st using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_payroll_entries_immutable before insert or update or delete on payroll_entries
  for each row execute function public.trg_payroll_locked_immutable();
create trigger trg_payroll_entry_tasks_immutable before insert or update or delete on payroll_entry_tasks
  for each row execute function public.trg_payroll_locked_immutable();

-- @invariant [INV-02]
do $$
declare t text;
begin
  foreach t in array array[
    'rules_versions','project_budgets','budget_pockets','budget_line_allocations','budget_transfers',
    'payroll_runs','payroll_entries','payroll_entry_tasks','ledger_transactions','bonus_debt_ledger',
    'shadow_run_observations','zero_defect_counters','rework_cost_entries','rework_advisor_scores','itr_time_entries',
    'itr_quality_bonuses','eop_bonus_runs','payroll_audit_log','node3_snapshots']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
  end loop;
end $$;

-- @invariant [INV-04] [INV-05]: явные политики RLS для всех 19 таблиц Node 3 по матрице §12
create policy rules_director on rules_versions for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('rules.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('rules.write'));
create policy rules_read_snapshot on rules_versions for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and status = 'ACTIVE'
         and auth_guard.has_perm('finance.pockets.read'));

create policy budgets_director_all on project_budgets for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'));
create policy budgets_accountant_read on project_budgets for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.read'));

create policy budget_pockets_director_all on budget_pockets for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'));
create policy budget_pockets_accountant_read on budget_pockets for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.read'));

create policy budget_lines_director_all on budget_line_allocations for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'));
create policy budget_lines_accountant_read on budget_line_allocations for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.read'));

create policy budget_transfers_director_all on budget_transfers for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'));
create policy budget_transfers_accountant_read on budget_transfers for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.read'));

create policy payroll_runs_director on payroll_runs for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.write'));
create policy payroll_runs_accountant_read on payroll_runs for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.read'));

create policy payroll_entries_director on payroll_entries for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.write'));
create policy payroll_entries_accountant_read on payroll_entries for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.read'));

create policy payroll_entry_tasks_director on payroll_entry_tasks for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.write'));
create policy payroll_entry_tasks_accountant_read on payroll_entry_tasks for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.read'));

create policy ledger_accountant_director_read on ledger_transactions for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.read'));
create policy ledger_insert_engine on ledger_transactions for insert to authenticated
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.write'));

create policy comp_director on bonus_debt_ledger for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'));

create policy shadow_obs_director on shadow_run_observations for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'));

create policy zero_defect_director on zero_defect_counters for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'));

create policy rework_costs_director on rework_cost_entries for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'));

create policy rework_advisor_scores_director on rework_advisor_scores for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'));

create policy itr_time_director on itr_time_entries for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.write'));
create policy itr_time_accountant_read on itr_time_entries for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.read'));

create policy itr_bonuses_director on itr_quality_bonuses for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.comp.write'));

create policy eop_bonus_director on eop_bonus_runs for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'));
create policy eop_bonus_accountant_read on eop_bonus_runs for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.read'));

create policy payroll_audit_director_read on payroll_audit_log for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('audit.read'));
create policy payroll_audit_director_insert on payroll_audit_log for insert to authenticated
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.payroll.write'));

create policy node3_snapshots_director on node3_snapshots for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('finance.pockets.write'));
create policy node3_snapshots_accountant_read on node3_snapshots for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live()
         and contract = 'CTR-06' and auth_guard.has_perm('finance.pockets.read'));
```

Представления (прямой `SELECT` по базовым `*_cents` таблицам для ролей `Apr..SUPERVISOR` и `ESTIMATOR` возвращает `0 rows` `[INV-04]`; личная проекция `Мои начисления` / `My Pay` и безденежное ранжирование `rework_advisor_ranks` выполняются с правами владельца и явным предикатом `auth_guard.session_is_live()`, `auth_guard.org_id()` и `auth_guard.has_perm()`, строго в личной сессии `BYOD_PERSONAL_PWA` с вежливыми формулировками `00_MASTER_CONTEXT.md` §1.3 за 1-тап шторкой `•••• €`):

```sql
create view payslip_self with (security_invoker = false, security_barrier = true) as
  select e.payroll_run_id, r.period_key, e.employee_id, e.worked_minutes,
         e.base_worked_cents as guaranteed_hourly_pay_cents,                  -- Оплата за отработанные часы (гарантированная база)
         greatest(
           e.held_excess_cents,
           coalesce((
             select sum(lt.amount_cents)::bigint
               from public.ledger_transactions lt
              where lt.organization_id = e.organization_id
                and lt.employee_id = e.employee_id
                and lt.period_key = r.period_key
                and lt.bucket = 'HELD'
                and lt.status = 'APPROVED'
           ), 0::bigint)
         ) as stage_bonus_waiting_signoff_cents,                              -- Бонус за объём — ждёт приёмки этапа (HELD)
         (e.gross_before_debt_cents + e.rework_deduct_cents - e.base_worked_cents) as approved_bonus_to_pay_cents, -- Одобренный бонус к выплате (валовый до вычета переделки)
         (e.rework_deduct_cents + e.debt_recovery_cents) as rework_cost_deducted_from_bonus_cents, -- Стоимость переделки по акту (из бонуса)
         coalesce((
           select abs(sum(lt.amount_cents))::bigint
             from public.ledger_transactions lt
            where lt.organization_id = e.organization_id
              and lt.employee_id = e.employee_id
              and lt.bucket = 'DEBT'
              and lt.status = 'APPROVED'
         ), 0::bigint) as rework_balance_carried_max_50pct_cents,
         e.payable_cents
    from public.payroll_entries e join public.payroll_runs r on r.id = e.payroll_run_id
   where auth_guard.session_is_live()
     and e.organization_id = auth_guard.org_id()
     and e.employee_id = auth.uid()
     and auth_guard.has_perm('finance.payroll.read_own')
     and r.status in ('LOCKED','PAID')
     and auth_guard.field_session_mode() = 'BYOD_PERSONAL_PWA';

create view rework_advisor_ranks with (security_invoker = false, security_barrier = true) as   -- SUPERVISOR / EE: без денег
  select rework_id, candidate_employee_id, queue, rank, w_rework_minutes_tenths, flags, selectable
    from public.rework_advisor_scores
   where auth_guard.session_is_live()
     and organization_id = auth_guard.org_id()
     and (auth_guard.has_perm('qa.read') or auth_guard.has_perm('qa.milestone.write'));

create or replace function public.fn_rework_economics(p_rework_id uuid)
returns setof public.rework_advisor_scores
language sql stable security definer set search_path = '' as $$
  select s.*
    from public.rework_advisor_scores s
   where auth_guard.session_is_live()
     and s.organization_id = auth_guard.org_id()
     and auth_guard.has_perm('finance.comp.read')
     and s.rework_id = p_rework_id
   order by s.rank asc
$$;

revoke all on rework_advisor_scores from authenticated;
grant select on payslip_self, rework_advisor_ranks to authenticated;
grant execute on function public.fn_rework_economics(uuid) to authenticated;
```

Доступ к экономике кандидатов `rework_advisor_scores` получает только `DIRECTOR` (`finance.comp.read`) через `SECURITY DEFINER`-функцию `fn_rework_economics(rework_id)`, тогда как `authenticated` не имеет прямого `SELECT` на базовую таблицу `rework_advisor_scores`.

---

## 12. Матрица `RLS` Node 3 (`W` — запись, `R` — чтение, `Rs` — свои строки, `—` — запрет)

| Таблица | `Apr`/`EM`/`E`/`AE` | `EE` | `ESTIMATOR` | `SUPERVISOR` | `DIRECTOR` | `ACCOUNTANT` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `rules_versions` | — | — | — | — | `W` | `R` (активная) |
| `project_budgets`, `budget_pockets`, `budget_line_allocations`, `budget_transfers` | — | — | — | — | `W` | `R` (итоги) |
| `payroll_runs` | — | — | — | — | `W` | `R` |
| `payroll_entries`, `payroll_entry_tasks` | `Rs` (после `LOCKED`, через `payslip_self`) | `Rs` | — | `Rs` | `W` | `R` |
| `ledger_transactions` | `Rs` | `Rs` | — | `Rs` | `W` (вставка) | `R` |
| `bonus_debt_ledger`, `zero_defect_counters`, `shadow_run_observations` | — | — | — | — | `W` | — |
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
