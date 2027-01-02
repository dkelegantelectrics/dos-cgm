# 00_MASTER_CONTEXT — DOS:CGM: мастер-контекст (Слой L0)

> **Статус:** канонический источник правды Слоя `L0` для платформы `DOS:CGM` (`Company Global Management`, версия `v1.0`).
> **Владелец:** `DK Elegant Electrics Ltd` (`info@dkelegantelectrics.com`), Республика Кипр.
> **Регуляторный профиль:** `CY_BS7671` (нормы `BS 7671` в кипрской редакции, сдача в `EAC` — Electricity Authority of Cyprus; инженерные пакеты для лицензированных инженеров `ETEK`).
> **Торговый пакет:** `trade_pack = 'electrical_cy'`.
> **Формат записи:** русское пояснение + точные английские термины и `code_key`. Все детали узлов — в `01`..`05`; здесь — только инварианты, границы узлов, контракты, роли и топология (Single-Home Rule).

---

## 1. Компания и регуляторный контекст

### 1.1. Юридический и регуляторный профиль

| Параметр | Значение |
| :--- | :--- |
| Юридическое лицо | `DK Elegant Electrics Ltd` |
| Контакт организации | `info@dkelegantelectrics.com` |
| Юрисдикция | Республика Кипр (EU) |
| `regulatory_profile_id` | `CY_BS7671` |
| Орган сдачи | `EAC` (инженерный пакет готовит лицензированный инженер `ETEK`) |
| Профиль объектов | Частные дома от ~`180 м²`, виллы, автоматика (`Shelly`, `DALI`, `KNX`), коммерческие помещения |
| Трудовое право | `Protection of Wages Law 35(I)/2007` (см. `[INV-05]`) |
| Защита данных и ИИ | `GDPR` + `EU AI Act` (см. `[INV-06]`) |
| Налоги | Кипрский НДС: `ART_11B_REVERSE_CHARGE` (`0 bps`), `STANDARD_CY_19` (`1900 bps`), `REDUCED_CY_5` (`500 bps`) |
| Язык интерфейса | Русский для офиса; термины и маркировка — `BS 7671 English`; в мобильном режиме — вторая строка перевода (`Helper Subtitle`: `Off | RU | Punjabi | Urdu | EL`) |

Платформа покрывает полный цикл: смета по PDF-плану → клиентское КП → полевое исполнение → мотивация и 7 карманов → закупки и бухгалтерский экспорт → кадры и приборы.

### 1.2. Полевая клиентская топология: Cross-Platform BYOD Mobile Web PWA

Полевой клиент работает как **кроссплатформенное мобильное веб-приложение `BYOD Mobile Web PWA` (`Android Chrome` и `iOS Safari`)** на личных смартфонах сотрудников без обязательного парка корпоративных киоск-телефонов или планшетов (`field_session_mode = 'BYOD_PERSONAL_PWA'`). Дополнительно поддерживаются два необязательных режима: стационарный планшет чтения чертежей и `Node X-Ray` на верстаке объекта (`'BENCH_DRAWING_VIEWER'`, ноль персональных и зарплатных данных) и временный вход с чужого телефона (`'BORROWED_DEVICE_SESSION'`, вкладка и эндпоинты `Мои начисления` / `My Pay` полностью исключены из области сессии; детали — `02` разд. 2).

### 1.3. Вежливая, прямая и понятная терминология начислений (`P5` Polite Plain-Language Compensation Contract)

Во всех экранах сотрудника (`Мои начисления` / `My Pay`), бонусных расшифровках и уведомлениях карательные ярлыки (*«штраф»*, *«penalty»*, *«fine»*) запрещены, а все формулировки обязаны оставаться **вежливыми, прямыми и мгновенно понятными электромонтажнику** (без туманных бюрократических эвфемизмов):

| Каноническая русская формулировка в `My Pay` | English label | Статус / источник |
| :--- | :--- | :--- |
| `Оплата за отработанные часы (гарантированная база)` | `Guaranteed Hourly Pay` | Неприкосновенная база за часы (`P0` / `[INV-05]`) |
| `Бонус за объём — ждёт приёмки этапа` | `Stage Bonus — Waiting for Sign-off` | Условный эскроу `HELD` до закрытия вехи `milestone_checklist` |
| `Одобренный бонус к выплате` | `Approved Bonus to Pay` | Подтверждённый бонус корзины `AVAILABLE` |
| `Стоимость переделки по акту (из бонуса)` | `Rework Cost — Deducted from Bonus` | Ссылка на конкретный акт `rework_orders`; вычитается строго из переменного бонуса |
| `Остаток переделки к переносу на будущие бонусы (не более 50%)` | `Rework Balance Carried to Future Bonuses — max 50%` | Внутренний перенос `bonus_debt` (удержание `<= 5000 bps` из будущих `AVAILABLE`-бонусов) |

Бухгалтерский зарплатный экспорт (`CyBooks / QuickBooks`, `04` разд. 10) выгружает чистые статутные строки начислений (`Guaranteed Hourly Pay` + `Net Approved Period Bonus`), тогда как личная карточка `Мои начисления` (`My Pay`) прозрачно показывает сотруднику всю бонусную арифметику с точностью до цента.

### 1.4. Locked Operational Anti-Drift Decisions

Семь зафиксированных операционных правил защиты от архитектурного и полевого дрейфа (детали — в домах узлов `01`..`05`):

1. **Двухступенчатый водораздел `First Fix` до штукатурки и стяжки (`Visual + Physical/Instrumental Pre-Cover Watershed`):** веха `STAGE_1_BOXES` / `STAGE_2_CONTAINMENT` разделена на визуальный осмотр и предзаливочный шлюз `pre_cover_verification_mode` — приборный фото-протокол целостности и сопротивления изоляции (`'PRE_COVER_CONTINUITY_IR'`) для замуровываемых кабелей и матов тёплого пола либо проверка проходимости канала, **оставленный внутри пустой трубы и закреплённый с двух концов протяжной шнур (`draw_rope_left_in_place = TRUE`)** и защитные заглушки (`'PRE_COVER_CONDUIT_ROPE_AND_CAPS'`) до `STAGE_3_CABLING` (`02` разд. 11).
2. **Обязательный контур `SHADOW_RUN` для стартовых и новых норм только на `HIGH_TRUST_BENCHMARK`:** каждая новая или стартовая норма каталога стартует в `norm_maturity_status = 'SHADOW_RUN'`, назначается строго сотрудникам с `trust_level = 'HIGH_TRUST_BENCHMARK'` (`HARD_BLOCK` `SHADOW_RUN_TRUST_REQUIRED`), оплачивается по гарантированной почасовой базе без каннибализации сдельного бонуса `LIVE_VALIDATED`-задач и переводится в `'LIVE_VALIDATED'` решением `DIRECTOR` только вперёд — ноль ретроактивных пересчётов (`01` разд. 2.1, `03` разд. 3.2, `05` разд. 2.4).
3. **Двухступенчатый фильтр помех `Friction Accumulator -> CLAIM_CANDIDATE` (`VO / EOT`):** мелкие задержки копятся как `SILENT_LEDGER_TAG` в `project_friction_events` и поднимаются в `claim_candidates` (`DECISION_SIGNAL` для оформления `VO / EOT`) только при превышении разового порога `claim_single_block_minutes_tenths`, флага критического пути `is_critical_path = TRUE` или кумулятивного окна `claim_cumulative_window_minutes_tenths` (`02` разд. 7).
4. **Гарантийные выезды `WARRANTY_DLP` из текущего корпоративного `7. Margin`:** 12-месячный проектный карман удержаний отсутствует; задачи и чеки `task_origin_kind = 'WARRANTY_DLP'` связываются с `origin_project_id` только для аналитики `P5` (`POST_PROJECT_WARRANTY_COST`) и списываются напрямую на текущий корпоративный `7. Margin`, не затрагивая закрытые (`SETTLED`) проекты `[INV-03]` (`03` разд. 2.8, `04` разд. 4).
5. **Нормализованная корзина черновых материалов по проекту целиком (`Whole-Project Rough-In Basket`):** поэтапные поштучные BOM-блокировки на стройке не применяются; закупочный контроль сравнивает полную черновую корзину сопоставимых объектов (`Project A vs Project A1`) через `roughin_basket_ratio_bps` и поднимает `DECISION_SIGNAL` `ROUGHIN_BASKET_DRIFT_ALERT` при выходе за порог (`04` разд. 5.6).
6. **Двусторонняя передача участка простым языком между личными смартфонами (`Work Handover`):** при смене исполнителя в `task_handover_pacts` передающий подтверждает «Передаю участок — моя часть сделана по правилам», а принимающий выбирает либо `TRUST_FAST_TRACK` («Принять сразу на доверии» с пропорциональной общей ответственностью по `task_crew_splits`), либо `INCOMING_INSPECTION_WINDOW` («Сначала проверить (20 мин)» с фотофиксацией замечаний; доступно сразу, если передающий уже недоступен на объекте) (`02` разд. 18.3).
7. **Бережливый ИТР-контроль `Real-Time Evidence SLA`, нативная камера `2048–2560 px` (`0.5x`) и шторка приватности `•••• €`:** полевые фото снимаются нативной камерой смартфона (включая сверхширокоугольный объектив `0.5x`) с клиентским ресайзом длинной стороны до `2048–2560 px` и проверкой `realtime_evidence_sla_minutes`, удалённая очередь QA фокусируется строго на точках невозврата (`Points of No Return`) и пакетах `CLAIM_CANDIDATE`, а личный доход в `Мои начисления` (`My Pay`) отделён от рабочих вкладок и скрыт за 1-тап шторкой `•••• €` (`02` разд. 2, 12, 17; `DESIGN.md` разд. 7).

---

## 2. Центральный инвариант проекта

```
1 project = 1 route graph = 1 estimate = 1 budget (0. Materials + 7 operational pockets)
```

- **Единый полный расчёт.** Каждая смета строится на откалиброванном PDF-плане этажа (`PyMuPDF`, растеризация `150 DPI` для обзора и `300 DPI` для точных вырезок) сразу с полной 2.5D-укладкой труб (`containment`) и графом жил (`conductor graph`). Расчёт двухэтажного дома занимает `60–105 min`. Смет без PDF-плана нет.
- **Альтернативы — отдельные проекты.** Предложения `Classic` и `Hybrid KNX / DALI` — это разные проекты, создаваемые операцией `Clone Project`:
  1. Копируется рабочее состояние проекта (этажи, узлы, граф) в новый `project_id`; смета копии — ровно одна новая `quote_version` v1 в `DRAFT` (`frozen_at = NULL`), исторические замороженные версии не копируются.
  2. Оба проекта получают общий `project_group_id`.
  3. В копии выполняется `Purge Domain Containment & Wiring` — очистка кабелей и жил выбранных доменов; функциональные пины узлов сохраняются в состоянии `UNROUTED`, геометрия общих лотков сохраняется (см. `01`).
  4. Выполняется пакетная конверсия узлов (batch node conversion) в целевую обвязку (`Classic` ↔ `Hybrid KNX / DALI`).
  5. **Взаимное исключение подписания:** утверждение версии КП одного проекта группы (`SENT -> APPROVED`) переводит его в `SIGNED`, а остальные проекты с тем же `project_group_id` — в `SIGNING_LOCKED`; подписать их нельзя. Единственное снятие блокировки — `SIGNED -> CONTRACT_VOID` (`DIRECTOR`, до старта полевых работ; детали — `01` разд. 1.5).
- Бюджет проекта состоит из кармана `0. Materials` и семи операционных карманов (подробно — `03`).

### 2.1. Constitutional Principle Hierarchy (`P0 -> STAND_DOWN -> P1 > P2 > P3 > P4 + P5` — Lexicographic Tie-Breaker)

При любом конфликте операционных правил, формул или коммерческих целей применяется строгий лексикографический порядок приоритетов **`P0 -> [STAND_DOWN Fuse] -> P1 > P2 > P3 > P4 + P5`** (вышестоящий принцип безусловно перекрывает нижестоящие; предохранитель `STAND_DOWN` действует на стыке `P0 <-> P1`; `P5` действует сквозным образом поверх `P0..P4`):

1. **`P0` — Safety & Statutory Compliance (Non-Negotiable Foundation):**
   - Электробезопасность по профилю `CY_BS7671 / EAC` (выбор сечений жил, коэффициенты группировки $C_g$, изоляция нейтралей, обязательные поверенные приборы на `STAGE_6_TESTING_EAC`) и императивное законодательство Республики Кипр (`Protection of Wages Law 35(I)/2007` — неприкосновенная почасовая база за фактически отработанные часы, `GDPR` — запись GPS строго в статусе `ON_SHIFT`, налоговые и зарплатные нормы Кипра) перекрывают любые коммерческие настройки.
2. **Предохранитель `STAND_DOWN` между `P0` и `P1` (`Stand-Down Circuit Breaker`):**
   - Когда кумулятивное выгорание труда и буфера проекта `(Actual BWP + Paid Stage Bonuses + Subrogated Buffer + Employer Statutory Burden)` опережает подтверждённую физическую готовность этапов сверх порога `stand_down_burn_gap_bps` (`Rules Engine`), проект переводится в `stand_down_status = 'STAND_DOWN_ACTIVE'` (`HARD_BLOCK` на открытие **новых** смен `CLOCK_IN` и старт новых задач на этом проекте до разбора `DIRECTOR`, выпуска `Variation Order` или явного `STAND_DOWN_OVERRIDE` → `'STAND_DOWN_OVERRIDDEN'` с обязательным `reason` и сроком `stand_down_override_until`).
   - **Офлайн-защита и охрана `P0` (`Offline-First & P0 Guard`):** сотрудники, уже находящиеся в активной смене `ON_SHIFT`, никогда не выбрасываются посреди смены — отработанные часы защищены `P0`, чек-листы и фото штатно выгружаются, смена закрывается обычным `CLOCK_OUT`. Перед переводом в `'STAND_DOWN_ACTIVE'` детектор проверяет `last_sync_at` BYOD-устройств активной бригады проекта: если хотя бы одно активное устройство не синхронизировалось дольше `stand_down_sync_grace_minutes`, вместо ложной блокировки несинхронизированного подвального прогресса проект получает `stand_down_status = 'SYNC_STALE_WARNING'` и выпускается `DECISION_SIGNAL` `OFFLINE_SYNC_STALE`.
3. **`P1` — Anti-Bankruptcy & Solvency (Priority 1):**
   - Ноль необеспеченных денежных выплат и скрытых дыр в балансе. Условный бонус `HELD` (`Stage Bonus — Waiting for Sign-off`) юридически условен и не является суммой к выплате до бездефектного подписания вехи `milestone_checklist`. Переходящий остаток переделок (`bonus_debt`) **никогда не учитывается как балансовый актив**: любое превышение стоимости переделки над непогашенным `HELD` дефектного этапа немедленно списывается/суброгируется за счёт `3. Buffer / AWP` исходного проекта (`origin_project_id`), а последующие удержания из будущих `AVAILABLE`-бонусов лишь восстанавливают `3. Buffer / AWP` (или `6. Company Expenses`, если проект уже `SETTLED`). Заниженные строки сметы, где обязательные карманы `1..5` превышают чистую клиентскую цену, поднимают `HARD_BLOCK` (`NEGATIVE_LINE_CONTRIBUTION`), блокирующий переход `DRAFT -> SENT` (и прямой `DRAFT -> APPROVED`), если строка не переоценена или не утверждена явным решением `DIRECTOR` с обязательным `reason`.
4. **`P2` — Employee Fairness & Non-Infringement (Priority 2):**
   - Сотрудники не поглощают убытки, вызванные смежниками, задержками поставок, коммуникационными разрывами управления или неоткалиброванными стартовыми нормами (`BLOCKED_BY_TRADE`, `PRE_EXISTING_DEFECT -> CLIENT_RECOVERY`, `UNCOMMUNICATED_CHANGE`, изолированный контур `SHADOW_RUN` без каннибализации live-бонуса, `mask_norms_in_field_app = TRUE`). Уже проверенные и заработанные в прошлых расчётных месяцах суммы эскроу (`ESCROW_RELEASE`) никогда не изымаются для субсидирования более низкой выработки последующего месяца.
5. **`P3` — Active Behavioural Alignment & Unified `5000 bps` Bonus Floor (Priority 3):**
   - Ноль мотивационных «мёртвых зон» на всём протяжении работы **и при завершении сотрудничества**: при наличии переходящего остатка переделки (`bonus_debt`) удержание составляет не более `debt_recovery_cap_bps` (`5000 bps` = `50%`, целочисленный `floor`) строго из вновь одобренных `AVAILABLE`-бонусов (включая `eop_bonus`). **Единый порог `5000 bps` действует как для активных расчётных листков, так и при увольнении (offboarding):** сотрудник всегда получает на руки минимум `50%` (`5000 bps`) любого одобренного `AVAILABLE`-бонуса даже в финальном расчёте, а непокрытый остаток закрывается внутри компании как `unrecovered_loss` без малейшего прикосновения к гарантированной почасовой базе.
6. **`P4` — Company Net Margin Protection (Priority 4):**
   - При соблюдении `P0..P3` система защищает и максимизирует `7. Margin` через дисциплину предварительно утверждённых `extra_work` (`VO`), двухступенчатый фильтр претензий `CLAIM_CANDIDATE` (`VO / EOT`), оптимизацию грейда исполнителя в `rework_advisor`, контроль `Price Drift` и нормализованной черновой корзины `ROUGHIN_BASKET_DRIFT_ALERT`, прямое списание постгарантийных выездов `WARRANTY_DLP` без заморозки 12-месячного проектного резерва и свёрнутые коммерческие корректировки `DIRECTOR`.
7. **`P5` — Total Observability, Early Signalling & Polite Plain-Language Contract (Cross-Cutting across `P0..P4`):**
   - Финансовая защита сотрудника (`P2`) или поглощение расхода буфером (`P1`) никогда не скрывает само отклонение, а интерфейс сотрудника говорит вежливым и прямым языком без слова *«штраф»* и без бюрократических эвфемизмов (§1.3). Каждое отклонение и субсидия порождает структурированную запись одного из трёх уровней `signal_severity` (предотвращая усталость от уведомлений):
     - `'HARD_BLOCK'` — блокирует переход состояния до исправления или решения `DIRECTOR` (`STAND_DOWN_ACTIVE`, `NEGATIVE_LINE_CONTRIBUTION`, `SHADOW_RUN_TRUST_REQUIRED`, `LATE_GALLERY_UPLOAD` на точках невозврата, просроченная калибровка прибора);
     - `'DECISION_SIGNAL'` — карточка управленческого сигнала в Control Tower (`PENDING_APPROVAL`, `OFFLINE_SYNC_STALE`, `CLAIM_CANDIDATE`, `ROUGHIN_BASKET_DRIFT_ALERT`, `PROJECT_BASE_SUBSIDY_ALERT`, `MONTHLY_BASE_TOPUP_SIGNAL`, `Price Drift`, `UNCOMMUNICATED_CHANGE`);
     - `'SILENT_LEDGER_TAG'` — аналитическая метка леджера без push-оповещения (`Largest Remainder` поправки округления на `1–2` цента, микро-простои до порога `CLAIM_CANDIDATE`, аналитика `POST_PROJECT_WARRANTY_COST` и парного доверия `TRUST_FAST_TRACK`).

---

## 3. Системные инварианты `[INV-01]`..`[INV-09]`

| ID | Название | Формулировка (активное правило) | Механизм принуждения |
| :--- | :--- | :--- | :--- |
| `[INV-01]` | Целочисленный детерминизм | Все деньги — `BigInt` в `*_cents`; доли и ставки — `*_bps` (`10000 bps = 100 %`); нормы времени — десятые доли минуты (`norm_minutes_tenths`, `1 standard_hour = 600 tenths`). Типы `float`, `numeric`, `parseFloat` в расчётном коде запрещены. Остатки деления распределяются по детерминированному правилу остатка. | Zod-схемы `bigint`, `Vitest` property-тесты, статическая проверка SQL (`*_cents` только `bigint`) |
| `[INV-02]` | Тенант, права и kill-switch | Каждая таблица содержит `organization_id`; `id uuid` генерируется `public.gen_uuid_v7()`; `ENABLE` + `FORCE ROW LEVEL SECURITY`; доступ — через `auth_guard.has_perm()`. **0-секундный kill-switch:** строка `employees.access_revoked_before` сравнивается с `iat` текущего JWT на каждом запросе — отозванный доступ блокируется на следующем же запросе живой сессии. | `pglite` под `SET LOCAL ROLE authenticated` |
| `[INV-03]` | Historical Freeze | Утверждённая версия сметы (`quote_versions`), закрытый расчётный период (`LOCKED`/`PAID`) и `rules_versions` после активации неизменяемы: `UPDATE`/`DELETE` блокируются триггером (`trg_*_immutable`); изменения идут только новой версией. Обновление цен каталога влияет лишь на новые черновики. | Триггеры, `HistoricalFreezeError` |
| `[INV-04]` | Финансовая изоляция | Поля `*_cents`, ставки, маржа, цены и карманы бюджета не видны ролям `Apr`, `EM`, `E`, `AE`, `EE`, `SUPERVISOR` (жёсткий `RLS DENY`). Роль `ESTIMATOR` не имеет доступа к пространствам `finance.payroll.%`, `finance.comp.%`, `finance.ar.%`, `finance.cybooks.%`. `ENGINEERING_VIEW` содержит ноль денежных полей. | RLS + раздельные проекции (views) |
| `[INV-05]` | Закон Кипра `35(I)/2007` | Одна выплата в календарный месяц; формула `max(Base pay for worked hours, Piecework norm pay)`; базовая оплата за отработанные часы никогда не уменьшается; штрафов из базы нет; сверхурочные `1.5x` включает только `DIRECTOR` вручную; `bonus_debt` живёт только в бонусном суб-леджере. | Движок `Node 3`, append-only `ledger_transactions` |
| `[INV-06]` | `EU AI Act` / `GDPR`, Human-in-the-Loop | Любое ИИ-предложение (OCR накладной, чтение таблиц PDF, перевод заметок) и любое удержание, премия, сдвиг этапа или кадровое решение создаётся в статусе `PENDING_APPROVAL` и применяется только после подтверждения человеком с записью `reason` в append-only аудит. **Zero-AI** в ценообразовании, трассировке, расчёте бонусов и допусках. GPS работает только в статусе `ON_SHIFT`. | Статусные машины, `payroll_audit_log` |
| `[INV-07]` | `Two-Pass Shared Graph Bus` | Вкладки доменов изолированы (нулевой импорт соседних вкладок). Pass 1: каждая вкладка отдаёт только `ResourceClaim`. Pass 2: `Unified Graph Solver` единым проходом прокладывает трассы по `Trays + Risers + Conduits`, добавляет `EXT_RING_10MM`, проверяет заполнение, перегородки `Divider`, группировку $C_g$, изоляцию нулей `RCBO` и компилирует BOM. | Архитектурный линтер, граф зависимостей пакетов |
| `[INV-08]` | Чистота карманов по `cost_class` | Каждая строка сметы имеет ровно один `cost_class`: `MATERIAL_SUPPLY`, `FIELD_LABOR` или `ENGINEERING_SERVICE`. `ENGINEERING_SERVICE` направляет `0` центов в `1. BWP` и `2. Motivation`; `2. Motivation` изолирован по категориям работ; закупочная стоимость материалов попадает только в `0. Materials`. | `Node 3` движок + проверка замкнутости |
| `[INV-09]` | Токены, шторка приватности и камера `2048–2560 px` | Две плотности (`Office Dense`, `Field Rugged`); цвета — только CSS-токенами (raw `#hex` / `rgb()` / `hsl()` в `.tsx` запрещены). Рабочие вкладки BYOD PWA не содержат `*_cents` / `€`, а вкладка `Мои начисления` (`My Pay`) по умолчанию закрыта шторкой `•••• €` (1 тап). Съёмка — нативной камерой смартфона (`capture="environment"`, включая `0.5x`) с клиентским ресайзом длинной стороны до `2048–2560 px` (`1280x720` — минимальный порог отклонения `MIN_PHOTO_RESOLUTION_FLOOR`), проверкой свежести кадра (`CAPTURE_FRESH_VERIFIED` внутри `fresh_gallery_window_minutes` против блокирующего `LATE_GALLERY_UPLOAD` на точках невозврата) и записью GPS строго в `ON_SHIFT`. | Статическая проверка `.tsx`, `DESIGN.md`, `02` разд. 2 и 17 |

---

## 4. Пять изолированных бизнес-узлов и `Rules Engine`

```
                        +-------------------------------+
                        |  Rules Engine (rules_versions)|
                        |  тарифы, пороги, ставки, НДС  |
                        +---------------+---------------+
                                        | [CTR-08]
        +-------------+----------+------+-----+-------------+
        v             v          v            v             v
 +------------+ +-----------+ +-----------+ +------------+ +-----------+
 | Node 1     | | Node 2    | | Node 3    | | Node 4     | | Node 5    |
 | Engineering| | Field     | | Motivation| | Procurement| | HR &      |
 | & Quoting  | | Execution | | & 7-Pocket| | & Accounting| | Assets    |
 |            | | PWA       | | Ledger    | |            | |           |
 +-----+------+ +-----+-----+ +-----+-----+ +-----+------+ +-----+-----+
       | [CTR-01]     |             ^             ^              |
       +------------->+ [CTR-04]    |             |              | [CTR-07]
       | [CTR-02]     +-------------+ [CTR-06]    |              v
       +--------------------------->+<------------+        (все узлы)
       | [CTR-03]                                  
       +------------------------------------------>(Node 4)
       ^ [CTR-05] (Node 2 -> Node 1: допработы, изменения ТЗ, as-built)
```

| Узел | Код | Ответственность | Документ |
| :--- | :--- | :--- | :--- |
| `Node 1` | `1. Engineering & Quoting` | PDF-планы, каталог, 6 доменов вкладок, граф, смета, клиентские и полевые листы | `01_ENGINEERING_AND_QUOTING.md` |
| `Node 2` | `2. Field Execution PWA` | Кроссплатформенное BYOD Web PWA (`Android Chrome` / `iOS Safari`), задачи, чек-листы, передача участков, помехи/`CLAIM_CANDIDATE`, QA, переделки, камера `2048–2560 px` | `02_FIELD_EXECUTION_PWA.md` |
| `Node 3` | `3. Motivation & 7-Pocket Ledger` | Бюджет `0 + 7`, ежемесячный расчёт зарплат Кипра, леджер, переделки, ИТР, аналитика | `03_MOTIVATION_AND_7POCKETS_LEDGER.md` |
| `Node 4` | `4. Procurement & Accounting` | `SparkReceipt`, аллокации, `Price Drift`, НДС, счета клиентам, экспорт `QuickBooks` / `CyBooks` | `04_PROCUREMENT_AND_ACCOUNTING.md` |
| `Node 5` | `5. HR & Assets` | `employees`, 9 ролей, допуски, лицензии, табель `ON_SHIFT`, burden, эскалации, активы и приборы | `05_HR_AND_ASSETS.md` |
| `Rules Engine` | `rules_versions` | Версионированные тарифы, пороги, ставки и словари; отдельный слой, читаемый всеми узлами | `03_...md` (DDL), этот файл (контракт) |

### 4.1. Правила границ

1. Узлы не читают таблицы друг друга. Обмен идёт **только** через неизменяемые слепки (`*_snapshots`) с обязательным полем `snapshot_schema_version`.
2. Единственные общие ключи идентичности: `organizations(id)`, `employees(id)` (владелец — `Node 5`), `projects(id)` (владелец — `Node 1`) и `rules_versions(id)` (владелец — `Rules Engine`, строка неизменяема после активации). На них допускаются внешние ключи из любого узла; для `rules_versions(id)` — с `ON DELETE RESTRICT`.
3. Любое число в тарифе, пороге или ставке читается из `Rules Engine` по `rules_version_id`; значения в коде не зашиваются (исключение — физические таблицы нормативного модуля `cy_bs7671.ts`, см. `01`).
4. Слепок фиксирует `rules_version_id` на момент создания — это гарантирует воспроизводимость `[INV-03]`.

### 4.2. Реестр владения таблицами (Table Ownership Registry)

| Владелец | Таблицы (минимальный состав; узел вправе добавлять свои) |
| :--- | :--- |
| `Node 5` (общее ядро идентичности) | `organizations`, `employees`, `employee_grade_history`, `employee_comp_profiles`, `stage_admission_rules`, `employee_licenses`, `attendance_shifts`, `performance_escalations`, `pip_plans`, `employer_burden_components`, `assets`, `asset_assignments`, `vehicles`, `test_instruments`, `instrument_calibrations`, `role_permissions`, `hr_audit_log`, `employee_offboardings`, `node5_snapshots` |
| `Node 1` | `projects`, `project_groups`, `floors`, `rooms`, `catalog_items`, `point_assemblies`, `assembly_components`, `containment_assemblies`, `saved_presets`, `plan_nodes`, `conduit_edges`, `conduit_wires`, `risers`, `openings`, `trays`, `tray_drop_nodes`, `distribution_boards`, `db_ways`, `led_drivers`, `led_strip_zones`, `staircase_units`, `bus_segments`, `resource_claims`, `graph_solves`, `quotes`, `quote_versions`, `quote_lines`, `quote_adjustments`, `floor_calibrations`, `catalog_item_prices`, `catalog_item_costs`, `quote_line_prices`, `quote_line_costs`, `quote_version_totals`, `quote_version_overrides`, `quote_version_cost_overrides`, `catalog_price_audit_log`, `node1_snapshots` |
| `Node 2` | `field_tasks`, `task_assignments`, `task_crew_splits`, `checklist_templates`, `checklist_template_items`, `task_checklist_runs`, `task_checklist_items`, `qa_verdicts`, `task_media_assets`, `offline_mutation_log`, `voice_variation_orders`, `spec_change_alerts`, `rework_orders`, `pre_existing_defects`, `blocked_events`, `norm_benchmark_sessions`, `builder_work_items`, `conduit_pull_items`, `field_norm_values`, `milestone_run_tasks`, `daily_time_entries`, `project_site_geofences`, `field_runtime_settings`, `rework_advisor_panels`, `task_handover_pacts`, `project_friction_events`, `claim_candidates`, `node2_snapshots` |
| `Node 3` + `Rules Engine` | `rules_versions`, `project_budgets`, `budget_pockets`, `budget_line_allocations`, `payroll_runs`, `payroll_entries`, `ledger_transactions`, `bonus_debt_ledger`, `zero_defect_counters`, `rework_cost_entries`, `rework_advisor_scores`, `itr_time_entries`, `itr_quality_bonuses`, `eop_bonus_runs`, `payroll_audit_log`, `payroll_entry_tasks`, `budget_transfers`, `shadow_run_observations`, `node3_snapshots` |
| `Node 4` | `customers`, `suppliers`, `purchase_invoices`, `purchase_invoice_lines`, `purchase_allocations`, `price_drift_alerts`, `roughin_basket_benchmarks`, `sales_invoices`, `sales_invoice_lines`, `accounting_export_batches`, `accounting_export_lines`, `supplier_price_baselines`, `billing_plans`, `billing_milestones`, `sales_invoice_counters`, `sales_invoice_payments`, `node4_snapshots`, `node4_audit_log` |

### 4.3. Shared Foundation DDL Preamble

Общие `ENUM`, на которые ссылаются `>= 2` узла, объявляются ровно один раз — здесь. Блок открывает `supabase/migrations/0001_initial_schema.sql` (до ядра идентичности `Node 5`); DDL узлов `01`..`05` ссылается на них комментарием `-- Shared ENUM <name> declared in 00_MASTER_CONTEXT §4.3` и не повторяет `CREATE TYPE`. Узловые `ENUM` (один узел-потребитель) живут в DDL своего узла.

```sql
-- @invariant [INV-01] [INV-06] [INV-08]
-- 6 этапов монтажа: Node 1 (строки, каталог), Node 2 (задачи, чек-листы), Node 3 (изоляция 2. Motivation 1:1), Node 5 (допуски)
create type public.installation_stage as enum (
  'STAGE_1_BOXES','STAGE_2_CONTAINMENT','STAGE_3_CABLING',
  'STAGE_4_DB_ENCLOSURES','STAGE_5_SECOND_FIX','STAGE_6_TESTING_EAC');
-- Происхождение задачи (Node 2, Node 3, Node 4): холд эскроу 0 bps для EXTRA_WORK, CLIENT_RECOVERY и WARRANTY_DLP
create type public.task_origin_kind as enum ('BASE_CONTRACT','EXTRA_WORK','CLIENT_RECOVERY','REWORK','WARRANTY_DLP');
-- [INV-08] чистота карманов (Node 1, Node 3)
create type public.cost_class as enum ('MATERIAL_SUPPLY','FIELD_LABOR','ENGINEERING_SERVICE');
-- [INV-06] Human-in-the-Loop: строго 3 человеческих значения (Node 3, Node 5); записи движка без подписи
-- человека не используют approval_status или помечаются record_origin / entry_source
create type public.approval_status as enum ('PENDING_APPROVAL','APPROVED','REJECTED');
-- 9 ролей платформы (§6; владелец членства — Node 5, читают все узлы через [CTR-07])
create type public.employee_role as enum ('Apr','EM','E','AE','EE','ESTIMATOR','SUPERVISOR','DIRECTOR','ACCOUNTANT');
-- Кипрский НДС (Node 1 [CTR-03], Node 4); ставки — в Rules Engine (vat_regimes)
create type public.cy_vat_code as enum ('ART_11B_REVERSE_CHARGE','STANDARD_CY_19','REDUCED_CY_5');
-- Отмена узлов, строк и задач (Node 1, Node 2)
create type public.cancellation_status as enum ('ACTIVE','CANCELLED_PRE_START','ABANDONED_IN_PLACE');
-- Жилы после ABANDONED_IN_PLACE (Node 1 conduit_wires, Node 2 conduit_pull_items; правило — 01 разд. 2.4)
create type public.conductor_disposition as enum ('ACTIVE_CONDUCTOR','PURGED_UNPULLED','RETAINED_DEAD_ISOLATED');
-- Протяжка и маркировка жил BS 7671 (Node 1, Node 2)
create type public.pull_status as enum ('PLANNED','PULLED','VERIFIED');
create type public.wire_role as enum ('PERM_LIVE','NEUTRAL','CPC_EARTH','SWITCHED_LIVE','STRAPPER_2W','PUSH_SIGNAL','MOTOR_DIR','LED_DC_FEED','BUS_PAIR');
create type public.bs_color as enum ('BROWN','BLACK_SLEEVED_BROWN','GREY_SLEEVED_BROWN','BLUE','GREEN_YELLOW','DC_RED_BLACK');
-- [P5] Три уровня классификации сигналов, субсидий и блокировок (Nodes 1..5)
create type public.signal_severity as enum ('HARD_BLOCK','DECISION_SIGNAL','SILENT_LEDGER_TAG');
-- Зрелость нормы времени (Node 1 каталог и [CTR-01]/[CTR-02], Node 2 задачи, Node 3 изолированный контур, Node 5 допуск)
create type public.norm_maturity_status as enum ('SHADOW_RUN','LIVE_VALIDATED');
-- Уровень доверия и допуска сотрудника к эталонной обкатке SHADOW_RUN (Node 5, читают Node 2 и Node 3 через [CTR-07])
create type public.employee_trust_level as enum ('STANDARD_TRUST','VERIFIED_TRUST','HIGH_TRUST_BENCHMARK');
-- Статус предохранителя Stand-Down на стыке P0 <-> P1 (Node 1 projects, Node 2/5 смены и старт задач, Node 3 детектор burn gap)
create type public.project_stand_down_status as enum ('NORMAL_OPS','SYNC_STALE_WARNING','STAND_DOWN_ACTIVE','STAND_DOWN_OVERRIDDEN');
```

---

## 5. Версионные контракты-слепки `[CTR-01]`..`[CTR-08]`

Общие поля каждого слепка: `snapshot_id uuid` (`gen_uuid_v7()`), `organization_id`, `snapshot_schema_version int`, `rules_version_id`, `created_at`, `payload_hash` (`SHA-256` канонического JSON), `payload jsonb`. Слепок после создания неизменяем `[INV-03]`; исправление — новый слепок с `supersedes_snapshot_id`.

| ID | Направление | Имя слепка | Назначение | Денежные поля |
| :--- | :--- | :--- | :--- | :--- |
| `[CTR-01]` | `Node 1 -> Node 2` | `task_projection_snapshot` | Утверждённая смета превращается в задачи по 6 этапам | Нет (`[INV-04]`) |
| `[CTR-02]` | `Node 1 -> Node 3` | `budget_allocation_snapshot` | Строки сметы с `cost_class` для наполнения карманов | Да (только `Node 3`) |
| `[CTR-03]` | `Node 1 -> Node 4` | `billing_snapshot` | Условия счетов `40/40/20`, строки, НДС-режимы | Да |
| `[CTR-04]` | `Node 2 -> Node 3` | `work_acceptance_snapshot` | Принятый объём, доли бригады `task_crew_splits` (поле `crew_splits[]`), переделки, вердикты QA | Нет (минуты, статусы) |
| `[CTR-05]` | `Node 2 -> Node 1` | `field_change_snapshot` | `extra_work`, `SPEC_CHANGE_ALERT`, as-built, `BUILDER_HOLE_READY` | Нет |
| `[CTR-06]` | `Node 4 <-> Node 3` | `financial_journal_snapshot` | Фактические материалы, `price_drift_bps`, журнал выплат для бухгалтерии | Да |
| `[CTR-07]` | `Node 5 -> Nodes 1..4` | `workforce_snapshot` | Роли, грейды, допуски, комп-профили, эпоха kill-switch | Только `Node 3` |
| `[CTR-08]` | `Rules Engine -> Nodes 1..5` | `rules_snapshot` | Активные тарифы, пороги, ставки, НДС | Да (читают узлы с правом) |

### 5.1. Схемы полезной нагрузки (`snapshot_schema_version = 1`)

**`[CTR-01]` `task_projection_snapshot`** (zero cents):
```
{ project_id, quote_version_id, stand_down_status, stages: [STAGE_1_BOXES..STAGE_6_TESTING_EAC],
  tasks: [ { task_key, stage, task_origin_kind, norm_maturity_status, room_id, floor_id,
             catalog_ref {sku_code|assembly_id}, qty, seeded_norm_minutes_tenths,
             required_grade, cancellation_status, z_datum {TOP_OF_BOX_FFL|CENTER_AXIS_FFL},
             z_m_mm, dod_template_key, milestone_template_key, conduit_pull_refs[], source_ref } ],
  builder_work_items: [ { opening_id, diameter_mm, z_center_m, status } ] }
```
Задачи проецируются с поэтажной и покомнатной гранулярностью `(stage, floor_id, room_id, sku_code)` и целочисленной отметкой высоты `z_m_mm` (`z_top_mm` / `z_center_mm`). `seeded_norm_minutes_tenths` в этом слепке виден только `ENGINEERING_VIEW`; для `WORKER_VIEW` поле не передаётся клиенту при `mask_norms_in_field_app = TRUE` или `norm_maturity_status = 'SHADOW_RUN'`.

**`[CTR-02]` `budget_allocation_snapshot` (`ApprovedEstimateSnapshot`):**
```
{ project_id, quote_version_id, vat_regime, graph_expected_roughin_cents,
  lines: [ { line_id, cost_class, stage, norm_maturity_status, qty,
             client_price_cents, material_purchase_cents, client_supplied,
             seeded_norm_minutes_tenths, labor_rate_ref, cancellation_status?,
             negative_contribution_override? { approved_by_employee_id, actor_role: DIRECTOR,
                                               status: APPROVED, reason } } ],
  adjustments: [ { kind {DIRECTOR_DISCOUNT}, amount_cents, reason } ] }
```
Поле `negative_contribution_override` передаёт подтверждённое `DIRECTOR` (`reason >= 3`) разрешение на строку с `NEGATIVE_LINE_CONTRIBUTION` из `Node 1` в `Node 3` (`[INV-06]`, `[INV-08]`).

**`[CTR-03]` `billing_snapshot`:**
```
{ project_id, customer_id, milestones: [ {label {40|40|20}, bps, trigger}, ... ],
  invoice_lines: [ { line_id, description, qty, unit_price_cents, tax_rule_code,
                     vat_bps, sku_code, cost_class } ],
  estimation_fee_line: { sku_code: ESTIMATION_FEE_SKU, amount_cents } }
```

**`[CTR-04]` `work_acceptance_snapshot`:**
```
{ project_id, origin_project_id?, period_key (YYYY-MM),
  accepted: [ { task_id, task_origin_kind, norm_maturity_status, qa_verdict,
                accepted_norm_minutes_tenths, crew_splits[],
                escrow_gate_status, pre_cover_verified_at, milestone_passed_at } ],
  rework: [ { rework_id, queue {SELF_REWORK|REWORK_ASSIGNEE}, fault_employee_id,
              assignee_employee_id, w_rework_minutes_tenths, cause_code,
              failed_checklist_item } ],
  worked_hours: [ { employee_id, date, norm_maturity_status, task_origin_kind, worked_minutes } ],
  handover_pacts: [ { pact_id, task_id, outgoing_employee_id, incoming_employee_id,
                      handover_mode {TRUST_FAST_TRACK|INCOMING_INSPECTION_WINDOW} } ],
  escaped_qa_defects: [ { task_id, approved_by, detected_stage } ],
  benchmark_sessions: [ { session_id, task_key, benchmark_norm_minutes_tenths } ] }
```

**`[CTR-05]` `field_change_snapshot`:**
```
{ project_id, extra_work: [ { vo_id, source_ref, approved_at, est_norm_minutes_tenths } ],
  claim_candidates: [ { candidate_id, claim_kind {VARIATION_ORDER|EXTENSION_OF_TIME|COMBINED_VO_EOT},
                        accumulated_minutes_tenths, evidence_sla_met } ],
  spec_changes: [ { alert_id, acknowledged_at } ],
  uncommunicated_changes: [ { rework_id } ],
  builder_hole_ready: [ { opening_id, verified_at } ],
  client_recovery: [ { defect_id, photo_ref, norm_minutes_tenths } ],
  calendar_shift_approvals: [ { approval_id, status } ], as_built: [ { room_id, media_ref } ],
  field_progress: { first_task_started_at, min_active_device_last_sync_at } }
```
`field_progress.first_task_started_at` — момент, когда первая задача проекта вошла в `IN_PROGRESS` (далее `SUBMITTED`, `ACCEPTED`, `MILESTONE_CLEARED`); `Node 1` записывает его в `projects.field_work_started_at` и блокирует `SIGNED -> CONTRACT_VOID` и `REINSTATE` (`01` разд. 1.5, 2.4). `min_active_device_last_sync_at` используется предохранителем `STAND_DOWN` (§2.1) для защиты от ложной блокировки при офлайн-работе в подвале (`OFFLINE_SYNC_STALE`).

**`[CTR-06]` `financial_journal_snapshot`:**
```
{ period_key, purchases: [ { allocation_id, kind {PROJECT_MATERIAL|COMPANY_EXPENSE|WARRANTY_DLP},
        project_id, origin_project_id?, is_roughin_basket, amount_cents, vat_code } ],
  price_drift: [ { sku_code, price_drift_bps } ],
  roughin_baskets: [ { project_id, comparator_project_id, roughin_basket_ratio_bps } ],
  payroll_journal: [ { payroll_run_id, employee_id, guaranteed_hourly_pay_cents,
                       net_approved_period_bonus_cents, gross_cents, employer_burden_cents } ] }
```

**`[CTR-07]` `workforce_snapshot`:**
```
{ employees: [ { employee_id, role, grade, trust_level, employment_status, terminated_on, paired_lead_id,
                 stage_admission[], licenses[], access_revoked_before,
                 comp_profile_ref { pay_mode {PIECEWORK_WITH_BASE_FLOOR|HOURLY_PLUS_QUALITY_BONUS|MANAGEMENT_FIXED},
                                    base_daily_rate_cents | hourly_rate_cents | monthly_fixed_cents (> 0),
                                    itr_quality_bonus_cap_bps? } } ],
  instruments: [ { instrument_id, instrument_status, calibration_required, calibration_due_date } ] }
```
Передача `comp_profile_ref` с суммами (`> 0` центов) доступна только `Node 3`; проекция `stripWorkforceCompForEngineering` для `Nodes 1, 2, 4` оставляет только `pay_mode` без `*_cents` (`[INV-04]`). Увольнение (`access_revoked_before = 'infinity'` + `terminated_on`) запускает в `Node 3` закрытие переходящего остатка `bonus_debt` как `unrecovered_loss` (`PENDING_APPROVAL`) после единого удержания не более `debt_recovery_cap_bps` (`5000 bps`) из финальных одобренных `AVAILABLE`-бонусов.

**`[CTR-08]` `rules_snapshot`:** проекция колонки `rules_versions.parameters jsonb NOT NULL` (единое имя колонки во всех узлах; **`50` обязательных ключей `RulesParametersSchema` без `.default()`** — отсутствие любого ключа выбрасывает `RULES_PARAMETER_MISSING`) активной версии: `{ rules_version_id, standard_hour_rate_cents, bwp_share_of_norm_bps (7500), motivation_share_of_norm_bps (2600), buffer_bps, supervision_bps, employer_burden_bps, overhead_to_p6_bps, material_markup_bps, markup_to_p6_bps, eng_service_p5_bps, escrow_hold_bps {by_stage: installation_stage -> bps; by_origin_override: EXTRA_WORK / CLIENT_RECOVERY / REWORK / WARRANTY_DLP -> 0}, debt_recovery_cap_bps (5000), stand_down_burn_gap_bps, stand_down_sync_grace_minutes, zero_defect_nodes, zero_defect_bps, eop_crew_share_bps, itr_bonus_target_bps, verification_cutoff_business_days, 'feature_flag.mentorship_bonus', quote_validity_days, headroom_bps (2500), stair_collector_fill_headroom_bps (2500), tail_lengths_mm {db_mm, led_cabinet_mm, box_mm, fixture_mm}, waste_factors_bps {engineering_length_factor_bps, bom_cable_waste_factor_bps, bom_conduit_waste_factor_bps (>= 10000), coil_length_mm}, solver_thresholds {phase_imbalance_limit_bps, tray_underutilized_bps, tray_fill_limit_bps, long_run_mm, enclosure_spare_bps, enclosure_dissipation_limit_mw}, norms_masking_default, fresh_gallery_window_minutes, handover_inspection_window_minutes, realtime_evidence_sla_minutes, claim_single_block_minutes_tenths, claim_cumulative_window_minutes_tenths, verification_sla_minutes, geofence_radius_default_m, opening_tolerance_diameter_mm, opening_tolerance_z_center_mm, min_client_version, max_offline_hours, benchmark_agreement_ttl_hours, xray_prefetch_days, clock_skew_tolerance_ms, vat_regimes {ART_11B_REVERSE_CHARGE:0, STANDARD_CY_19:1900, REDUCED_CY_5:500}, billing_milestones_bps ([4000, 4000, 2000], сумма = 10000), price_drift_threshold_bps, roughin_basket_drift_threshold_bps, pip_shift_output_floor_bps (7000), pip_monthly_output_floor_bps (7000), apprentice_supervision_max_per_lead, license_expiry_alert_days, calibration_due_alert_days }`. Все значения хранятся целыми (`mm`, `bps`, центы `BigInt`, минуты / десятые доли минуты).

---

## 6. 9-ролевая модель RBAC и матрица `RLS`

Роли (единый список для всей платформы): `Apr`, `EM`, `E`, `AE`, `EE`, `ESTIMATOR`, `SUPERVISOR`, `DIRECTOR`, `ACCOUNTANT`.
Членство задаёт только `employees` (`Node 5`). Права проверяет `auth_guard.has_perm(permission_key text)` по JWT-контексту организации.

### 6.1. Пространства прав (`auth_guard.has_perm()` namespaces)

| Namespace | Содержание |
| :--- | :--- |
| `catalog.%` | Каталог (`catalog_item`, `point_assembly`, `containment_assembly`), цены, `saved_presets` |
| `quote.%` | Проекты, этажи, узлы, граф, версии смет, клонирование |
| `quote.price.%` | Видимость клиентских цен и закупочных цен |
| `field.%` | Задачи, чек-листы, медиа, синхронизация, VO |
| `qa.%` | Вердикты приёмки, `milestone_checklist`, `rework_advisor` (ранги/часы/флаги) |
| `finance.pockets.%` | 7 карманов + `0. Materials`, маржа |
| `finance.payroll.%` | Расчётные ведомости, `ledger_transactions` |
| `finance.comp.%` | Ставки, комп-профили, `bonus_debt`, `itr_quality_bonus` |
| `finance.ar.%` | Счета клиентам, дебиторка |
| `finance.cybooks.%` | Экспорт `QuickBooks` / `CyBooks` |
| `procurement.%` | Накладные, аллокации, `Price Drift` |
| `hr.%` | Сотрудники, допуски, эскалации |
| `assets.%` | Активы, приборы, калибровка |
| `rules.%` | `rules_versions` |
| `audit.%` | Чтение append-only аудита |

### 6.2. Матрица ролей (`W` — запись, `R` — чтение, `Rs` — чтение своего, `—` — запрет)

| Namespace | `Apr` | `EM` | `E` | `AE` | `EE` | `ESTIMATOR` | `SUPERVISOR` | `DIRECTOR` | `ACCOUNTANT` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `catalog.%` | — | — | — | — | `R` | `R` | `R` | `W` | `R` |
| `quote.%` (без цен) | — | — | — | — | `W` | `W` (черновик) | `R` | `W` | `R` |
| `quote.price.%` | — | — | — | — | — | `R` (клиентские) | — | `W` | `R` |
| `field.%` | `Rs` | `Rs` | `Rs`+VO | `Rs`+VO+лид | `R` | — | `R` | `R` | — |
| `qa.%` | — | — | — | — | `W` (веха) | — | `W` | `W` | — |
| `finance.pockets.%` | — | — | — | — | — | — | — | `W` | `R` (итоги) |
| `finance.payroll.%` | `Rs` (`payslip`) | `Rs` | `Rs` | `Rs` | `Rs` | — | `Rs` | `W` | `R` |
| `finance.comp.%` | — | — | — | — | — | — | — | `W` | — |
| `finance.ar.%` | — | — | — | — | — | — | — | `W` | `W` |
| `finance.cybooks.%` | — | — | — | — | — | — | — | `R` | `W` |
| `procurement.%` | — | — | — | — | — | — | — | `W` | `W` |
| `hr.%` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `R` (допуски) | `W` | — |
| `assets.%` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `R` | `W` | `R` |
| `rules.%` | — | — | — | — | — | — | — | `W` | — |
| `audit.%` | — | — | — | — | — | — | — | `R` | — |

Пояснения: `Rs` в `finance.payroll.%` — каждый видит только собственную карточку начислений и расчётную ведомость (`Мои начисления` / `My Pay`, вежливая терминология §1.3) строго в личной сессии `BYOD_PERSONAL_PWA` за шторкой `•••• €` (1 тап); в режимах `BORROWED_DEVICE_SESSION` и `BENCH_DRAWING_VIEWER` эндпоинты `My Pay` исключены из области сессии. В рабочих вкладках `Apr`..`AE` отсутствуют суммы в `€` и скрыты плановые `norm_minutes` при `mask_norms_in_field_app = TRUE` или `norm_maturity_status = 'SHADOW_RUN'` (см. `02`).

### 6.3. Четыре проекции данных (`data projections`)

| Проекция | Кто видит | Содержание | Денежные поля |
| :--- | :--- | :--- | :--- |
| `DIRECTOR_VIEW` | `DIRECTOR` (клавиша `Shift+P` — ящик 7 карманов) | Все карманы, закупочные цены, ставки, маржа, `Explain Calculation` | Все `*_cents` |
| `CLIENT_VIEW` | Клиент (PDF КП, акты, счета) | Клиентские цены, `40/40/20`, утверждённые `extra_work`, `CLIENT_RECOVERY`, строка скидки только при `!= 0` | Только клиентские суммы |
| `ENGINEERING_VIEW` | `EE`, `SUPERVISOR`, `ESTIMATOR` (в части объёмов) | Объёмы, спецификации, `norm_minutes`, чек-листы, отклонения в часах, `rework_advisor` ранги | **Ноль** `*_cents` |
| `WORKER_VIEW` | `Apr`, `EM`, `E`, `AE` | Рабочие вкладки (задачи, комнаты, `dod_checklist`, `Node X-Ray`, протяжка, смена, передача участка) — **ноль** `*_cents` / `€`; плановые `norm_minutes` скрыты при `mask_norms_in_field_app = TRUE` или `SHADOW_RUN`. Личная вкладка `Мои начисления` (`My Pay`, только `BYOD_PERSONAL_PWA`) — за 1-тап шторкой `•••• €` | **Ноль** на рабочих вкладках; личный `My Pay` только `Rs` за шторкой `•••• €` |

Проекции реализуются раздельными SQL-представлениями (`security_invoker`) над таблицами; прямой `SELECT` по таблицам с `*_cents` для ролей без права `[INV-04]` возвращает `0 rows`.

---

## 7. Cloud и edge-топология

```
 Chromebook Crostini (dkaskurs@penguin)          Personal BYOD Smartphones (Android Chrome / iOS Safari)
 TypeScript / Zod / Vitest / pglite              Cross-Platform Offline-First Web PWA (1-tap •••• € curtain)
        |                                                  |
        | git push                                         | Offline Mutation Envelope v1
        v                                                  v     (rpc_v1_sync_field_mutations)
   GitHub (CI)                                  +----------------------+
        |                                       |      Supabase        |
        v                                       |  PostgreSQL + Auth   |
 Cloudflare Pages  <--- web app (Office Dense   |  RLS, Edge Functions |
                    + BYOD Mobile Web PWA)      +----------+-----------+
 Native 2048-2560px (0.5x) camera -- TUS --> Cloudflare R2 (org/{org_id}/... -> evict local IDB blob)
                                                   |
                                                   | Synology Cloud Sync (one-way)
                                                   v
                                            Synology NAS  (SHA-256 -> nas_verified_at)
```

| Слой | Технология | Роль |
| :--- | :--- | :--- |
| Язык и валидация | `TypeScript`, `Zod`, `Vitest` | Чистое детерминированное ядро расчётов (`BigInt`) |
| База | `Supabase` (`PostgreSQL`, `Auth`, `Edge Functions`) | Единая миграция `0001_initial_schema.sql`, `FORCE ROW LEVEL SECURITY` |
| Веб | `Cloudflare Pages` | Офисное приложение (`Office Dense`) и полевой клиент, статическая сборка |
| Поле | Кроссплатформенное `BYOD Mobile Web PWA` (`Android Chrome` и `iOS Safari`) | Личные смартфоны сотрудников (`Google Workspace SSO` / magic link + опциональный `WebAuthn / Passkey`), офлайн-очередь `IndexedDB` (`pending_photo_context` + автоочистка блобов после `R2`), `Field Rugged`; опциональные `BENCH_DRAWING_VIEWER` и `BORROWED_DEVICE_SESSION` |
| Медиа | Нативная камера `2048–2560 px` (`0.5x`) → `TUS` → `Cloudflare R2` → `Synology Cloud Sync` → `Synology NAS` | Клиентский ресайз до `2048–2560 px` (`WebP / JPEG` `0.80–0.82`), резюмируемая загрузка, мгновенное удаление бинарного блоба из `IndexedDB` после подтверждения `R2`, односторонняя репликация, верификация `SHA-256` (`nas_verified_at`) |
| CI | `GitHub Actions` | Сборка, типы, `pglite`-тесты, линтеры |

Складской учёт остатков в фургонах не ведётся: закупки только распределяются по проектам и накладным (`Node 4`).

---

## 8. Сводная карта правил-«домов» (Single-Home Rule)

| Факт | Дом |
| :--- | :--- |
| Определения `code_key` | `00_GLOSSARY_CODE_KEYS.md` |
| 6 этапов, каталог, домены, граф, `cy_bs7671.ts`, `Node X-Ray` | `01_ENGINEERING_AND_QUOTING.md` |
| BYOD Web PWA, офлайн-протокол, чек-листы, передача участков, камера `2048–2560 px` | `02_FIELD_EXECUTION_PWA.md` |
| Формулы карманов, зарплаты, `SHADOW_RUN`, переделки, тестовые векторы `TV-01..TV-07` | `03_MOTIVATION_AND_7POCKETS_LEDGER.md` |
| НДС, `SparkReceipt`, черновая корзина `roughin_basket_ratio_bps`, экспорт бухгалтерии | `04_PROCUREMENT_AND_ACCOUNTING.md` |
| Роли, `trust_level`, допуски, `employer_burden_bps`, активы | `05_HR_AND_ASSETS.md` |
| Токены, плотности, шторка `•••• €`, типографика | `DESIGN.md` |
| Процесс, память, CI, красная команда, дорожная карта | `docs/WORKFLOW.md` |
