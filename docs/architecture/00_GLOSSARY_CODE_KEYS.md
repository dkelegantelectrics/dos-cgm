# 00_GLOSSARY_CODE_KEYS — Словарь канонических `code_key` (Слой L0)

> **Формат записи:** `Русский термин | English term | code_key | Тип / единица | Операционное правило`.
> Все `code_key` — латиница `UPPER_SNAKE` (значения перечислений) или `lower_snake` (поля и таблицы). Любой новый `code_key` сначала вносится сюда (Single-Home Rule), затем используется в `01`..`05`, DDL и коде.
> Денежные поля — `bigint` в центах (`*_cents`), доли — `integer` в базисных пунктах (`*_bps`, `10000 bps = 100 %`), нормы времени — `integer` в десятых долях минуты (`*_tenths`, `60 min = 600 tenths`) `[INV-01]`.

---

## 1. Архитектура, конституционная иерархия `P0..P5`, проект и 6 этапов монтажа

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Принцип P0: безопасность и закон | Safety & Statutory Compliance | `P0` | конституционный уровень `0` (`00` §2.1) | Неприкосновенный фундамент: `CY_BS7671 / EAC`, поверенные приборы `STAGE_6_TESTING_EAC`, закон Кипра `35(I)/2007` (почасовая база неприкосновенна), `GDPR` GPS только `ON_SHIFT`, НДС и статутные взносы Кипра |
| Статус предохранителя Stand-Down | Project Stand-Down Status | `project_stand_down_status` | enum (`00_MASTER_CONTEXT` §4.3) | Предохранитель `P0 <-> P1` на `public.projects`: `NORMAL_OPS`, `SYNC_STALE_WARNING`, `STAND_DOWN_ACTIVE`, `STAND_DOWN_OVERRIDDEN` |
| Блокировка новых смен Stand-Down | Stand-Down Active | `STAND_DOWN_ACTIVE` | значение `project_stand_down_status` / `HARD_BLOCK` | Активируется при превышении разрыва выгорания `stand_down_burn_gap_bps`; блокирует новые `CLOCK_IN` и старт новых задач на проекте без выброса уже активных `ON_SHIFT` сотрудников |
| Переопределение Stand-Down директором | Stand-Down Overridden | `STAND_DOWN_OVERRIDDEN` | значение `project_stand_down_status` | Временное разрешение `DIRECTOR` с обязательным `stand_down_reason` и `stand_down_override_until` |
| Сигнал устаревшей офлайн-синхронизации | Offline Sync Stale | `OFFLINE_SYNC_STALE` | `DECISION_SIGNAL` (`SYNC_STALE_WARNING`) | Выпускается вместо ложного `STAND_DOWN_ACTIVE`, если `last_sync_at` активного BYOD-устройства бригады старше `stand_down_sync_grace_minutes` |
| Порог разрыва выгорания Stand-Down | Stand-Down Burn Gap | `stand_down_burn_gap_bps` | `integer` (bps, `Rules Engine`) | Допустимое опережение `(Actual BWP + Paid Stage Bonuses + Subrogated Buffer + Employer Burden)` над принятой физической готовностью этапов |
| Окно ожидания синхронизации Stand-Down | Stand-Down Sync Grace | `stand_down_sync_grace_minutes` | `integer` (мин, `Rules Engine`) | Льготное окно `last_sync_at` активных BYOD-смартфонов перед проверкой `STAND_DOWN_ACTIVE` |
| Принцип P1: антибанкротство и платёжеспособность | Anti-Bankruptcy & Solvency | `P1` | конституционный приоритет `1` (`00` §2.1) | Ноль необеспеченных выплат и фиктивных активов: `HELD` условен до бездефектного `milestone_checklist`; перенос переделки `bonus_debt` не ставится на баланс как актив — дефицит немедленно списывается из `3. Buffer / AWP` (`origin_project_id`); заниженные строки КП поднимают `HARD_BLOCK` `NEGATIVE_LINE_CONTRIBUTION` |
| Принцип P2: справедливость и неущемление сотрудника | Employee Fairness & Non-Infringement | `P2` | конституционный приоритет `2` (`00` §2.1) | Работник не платит за простои смежников, срывы поставок, непереданные изменения и обкатку норм (`BLOCKED_BY_TRADE`, `CLIENT_RECOVERY`, `UNCOMMUNICATED_CHANGE`, изолированный `SHADOW_RUN`); `ESCROW_RELEASE` прошлых месяцев никогда не изымается под недобор текущего месяца |
| Принцип P3: активное выравнивание стимулов | Active Behavioural Alignment | `P3` | конституционный приоритет `3` (`00` §2.1) | Единый порог `<= 5000 bps` (не более `50%`) для активных сотрудников и при увольнении: при наличии `bonus_debt` удерживается максимум `debt_recovery_cap_bps` строго из вновь одобренных `AVAILABLE`-бонусов, оставляя минимум `50%` бонуса к выплате; непокрытый остаток при увольнении закрывается как `unrecovered_loss` |
| Принцип P4: защита чистой маржи компании | Company Net Margin Protection | `P4` | конституционный приоритет `4` (`00` §2.1) | При соблюдении `P0..P3` защищает `7. Margin`: пре-аппрув `VO` (`extra_work`), фильтр `CLAIM_CANDIDATE`, подбор грейда в `rework_advisor`, контроль `Price Drift` и `ROUGHIN_BASKET_DRIFT_ALERT`, прямое списание `WARRANTY_DLP`, корректировки `DIRECTOR` |
| Принцип P5: полная наблюдаемость и вежливый прямой язык | Total Observability & Polite Plain-Language Contract | `P5` | сквозной принцип поверх `P0..P4` (`00` §1.3, §2.1) | Классификация всех отклонений по `signal_severity` (`HARD_BLOCK`, `DECISION_SIGNAL`, `SILENT_LEDGER_TAG`) + вежливые и прямые формулировки в `My Pay` без слова «штраф» и без бюрократических эвфемизмов |
| Уровень серьёзности сигнала | Signal Severity | `signal_severity` | enum (`00_MASTER_CONTEXT` §4.3) | Трёхуровневая классификация `[P5]`: `HARD_BLOCK`, `DECISION_SIGNAL`, `SILENT_LEDGER_TAG` |
| Жёсткая блокировка перехода | Hard Block | `HARD_BLOCK` | значение `signal_severity` | Блокирует переход состояния до устранения причины или явного override `DIRECTOR` с `reason` (`STAND_DOWN_ACTIVE`, `NEGATIVE_LINE_CONTRIBUTION`, `SHADOW_RUN_TRUST_REQUIRED`, просроченная калибровка прибора) |
| Управленческий сигнал решения | Decision Signal | `DECISION_SIGNAL` | значение `signal_severity` | Карточка отклонения в Control Tower (`PENDING_APPROVAL`, `OFFLINE_SYNC_STALE`, `CLAIM_CANDIDATE`, `ROUGHIN_BASKET_DRIFT_ALERT`, `PROJECT_BASE_SUBSIDY_ALERT`, `MONTHLY_BASE_TOPUP_SIGNAL`, `Price Drift`, `UNCOMMUNICATED_CHANGE`) |
| Тихая аналитическая метка леджера | Silent Ledger Tag | `SILENT_LEDGER_TAG` | значение `signal_severity` | Запись в леджере/аналитике без push-уведомления (`Largest Remainder` поправки на `1–2` цента, внутриэтапные дневные колебания) |
| Проект | Project | `project_id` | `uuid` | `1 project = 1 route graph = 1 estimate = 1 budget (0. Materials + 7 pockets)` |
| Группа альтернатив | Project Group | `project_group_id` | `uuid` | Общий ключ клонов `Classic` и `Hybrid KNX / DALI`; утверждение версии КП одного проекта группы переводит его в `SIGNED`, остальные — в `SIGNING_LOCKED` |
| Клонирование проекта | Clone Project | `CLONE_PROJECT` | событие FSM проекта | Новый проект-брат с общим `project_group_id` и ровно одной новой `quote_version` v1 в `DRAFT` (`frozen_at = NULL`); замороженные версии не копируются; далее `PURGE_DOMAIN` и пакетная конверсия узлов |
| Очистка трасс и жил домена | Purge Domain Containment & Wiring | `PURGE_DOMAIN` | событие FSM проекта | Удаляет ответвления, жилы, кольца `EXT_RING_10MM`, `resource_claims` и дочерние модули `LOCAL_ENCLOSURE` выбранных доменов; пины `plan_nodes` сохраняются в `UNROUTED`; геометрия общих лотков сохраняется; пересчитывает $C_g$ и диагностику лотков |
| Состояние трассировки пина | Routing State | `routing_state` / `UNROUTED` | `plan_nodes` | `ROUTED` или `UNROUTED` (после `PURGE_DOMAIN`: координаты, комната и `z_top_mm` сохранены, ждут конверсии) |
| Статус подписания проекта | Project Signing Status | `project_signing_status` | enum | `OPEN`, `QUOTE_APPROVED` (только внутри транзакции утверждения), `SIGNED`, `SIGNING_LOCKED`, `CONTRACT_VOID`, `ARCHIVED` |
| Блокировка подписания | Signing Lock | `SIGNING_LOCKED` | значение `project_signing_status` | Присваивается альтернативам при утверждении версии КП одного проекта группы; исходный статус — в `locked_from_status` |
| Расторжение подписанного договора | Contract Void | `CONTRACT_VOID` | значение `project_signing_status` | Единственный переход снятия блокировки группы: `SIGNED -> CONTRACT_VOID`, только `DIRECTOR`, `reason` обязателен, до старта полевых задач; соседи возвращаются в `locked_from_status` |
| Статус до блокировки | Locked From Status | `locked_from_status` | `project_signing_status` | Заполнен тогда и только тогда, когда `signing_status = 'SIGNING_LOCKED'` |
| Статус версии КП | Quote Version Status | `quote_version_status` | enum | `DRAFT`, `SENT`, `APPROVED`, `REJECTED`, `EXPIRED`, `SUPERSEDED`; выход из `DRAFT` устанавливает `frozen_at` (`[INV-03]`); `[CTR-02]` — строго при переходе в `APPROVED` |
| Версия заменена | Superseded | `SUPERSEDED` | значение `quote_version_status` | Предыдущая `SENT`-версия при отправке `v(N+1)`; замороженный `payload` не меняется |
| Калибровка этажа | Floor Calibration | `floor_calibrations` | таблица (append-only) | Две точки (`point_a_*_px`, `point_b_*_px`), `measured_distance_mm`, `px_per_meter_micros`; повторная калибровка — новая строка |
| Бизнес-узел | Business Node | `Node 1`..`Node 5` | идентификатор | `Node 1` Engineering & Quoting; `Node 2` Field Execution PWA; `Node 3` Motivation & 7-Pocket Ledger; `Node 4` Procurement & Accounting; `Node 5` HR & Assets |
| Движок правил | Rules Engine | `rules_versions` | таблица | Версионированные тарифы и пороги; активная версия неизменяема `[INV-03]` |
| Слепок контракта | Contract Snapshot | `snapshot_schema_version` | `integer` | Обязательное поле каждого межузлового слепка `[CTR-01]`..`[CTR-08]` |
| Шина общего графа | Two-Pass Shared Graph Bus | `two_pass_graph_bus` | архитектура | Pass 1 — `ResourceClaim`; Pass 2 — `Unified Graph Solver` `[INV-07]` |
| Заявка на ресурс | Resource Claim | `resource_claims` / `resource_claim_kind` | таблица / enum | Единственный выход вкладки домена в Pass 1; виды: `BOX_VOLUME_CLAIM`, `DB_CIRCUIT_CLAIM`, `CABLE_RUN_CLAIM`, `OPENING_CLAIM`, `BUS_DEVICE_CLAIM`, `ENCLOSURE_DIN_CLAIM` |
| Заявка на цепь щита | DB Circuit Claim | `DB_CIRCUIT_CLAIM` | `resource_claim_kind` | Нагрузка и фаза на `dbWayId`; необязательный `local_isolator` (`Mandatory Local Isolation`) |
| Заявка на DIN-рейку | Enclosure DIN Claim | `ENCLOSURE_DIN_CLAIM` | `resource_claim_kind` | `enclosure_node_id`, `din_modules_tenths`, `dissipation_mw`, `voltage_band`; проверка Pass 2 / S14.7 |
| Переполнение рейки корпуса | Enclosure DIN Overflow | `ENCLOSURE_DIN_OVERFLOW` | alert (`ERROR`) | Модули с резервом `SPARE` или тепловыделение превышают ёмкость `DB` / `LOCAL_ENCLOSURE` |
| Нужна перегородка в корпусе | Enclosure Divider Required | `ENCLOSURE_DIVIDER_REQUIRED` | alert (`WARNING`) | В одном корпусе аппараты `BAND_I_ELV` и `BAND_II_LV`; перегородка добавляется в BOM |
| Единый решатель графа | Unified Graph Solver | `unified_graph_solver` | алгоритм | Прокладывает трассы по `Trays + Risers + Conduits`, добавляет `EXT_RING_10MM`, проверяет заполнение, `Divider`, $C_g$, изоляцию нулей `RCBO`, строит BOM |
| Этап 1: коробки | Stage 1 — Boxes | `STAGE_1_BOXES` | значение этапа | Разметка, штробы под посты, установка наборных подрозетников и корпусов по лазеру; холд до проверки лазером после штукатурки |
| Этап 2: трассы | Stage 2 — Containment | `STAGE_2_CONTAINMENT` | значение этапа | Красная гофра (пол/стяжка), синяя гофра (потолок), `Cable Trays`, `Trunking`, гильзы стояков, сверление `<= 32 mm`; холд до приёмки перед стяжкой/зашивкой |
| Этап 3: кабели | Stage 3 — Cabling | `STAGE_3_CABLING` | значение этапа | Протяжка силовых, слаботочных и шинных кабелей по графу, маркировка концов; холд до прозвонки |
| Этап 4: щиты | Stage 4 — DB & Enclosures | `STAGE_4_DB_ENCLOSURES` | значение этапа | Сборка, обжим, расключение, маркировка щитов `DB`, шкафов `LED Drivers`, `LOCAL_ENCLOSURE`; холд до инженерной приёмки |
| Этап 5: чистовой монтаж | Stage 5 — Second Fix | `STAGE_5_SECOND_FIX` | значение этапа | Механизмы, рамки, светильники, LED-ленты, подключение приборов |
| Этап 6: испытания | Stage 6 — Testing & EAC | `STAGE_6_TESTING_EAC` | значение этапа | `Dead / Live Tests` по `CY_BS7671`, адресация `DALI` / `KNX` / `Shelly`, пакет протоколов `EAC` |
| Этап монтажа (общий ENUM) | Installation Stage | `installation_stage` | enum = 6 этапов (`00_MASTER_CONTEXT` §4.3) | Колонки `stage` строк, задач, чек-листов и допусков; ключ изоляции подкармана `2. Motivation` 1:1 |
| Подгруппа каталога | Catalog Sub-Group | `catalog_sub_group` | `text` | Необязательная подметка для фильтров UI; в расчётах карманов не участвует |
| Происхождение задачи | Task Origin Kind | `task_origin_kind` | enum: `BASE_CONTRACT`, `EXTRA_WORK`, `CLIENT_RECOVERY`, `REWORK`, `WARRANTY_DLP` | У каждой задачи есть физический `stage`; холд `0 bps` для `EXTRA_WORK`, `CLIENT_RECOVERY` и `WARRANTY_DLP` |
| Задача по договору | Base Contract | `BASE_CONTRACT` | значение `task_origin_kind` | Задача из утверждённой сметы (`[CTR-01]`) |
| Гарантийный выезд DLP | Warranty / Defects Liability Period | `WARRANTY_DLP` | значение `task_origin_kind` | Постгарантийный выезд после закрытия проекта: связывает `origin_project_id` read-only для `POST_PROJECT_WARRANTY_COST` (`P5`) и списывает труд + `employer_burden_bps` + материалы напрямую на текущий корпоративный `7. Margin` без 12-месячного проектного резерва |
| Аналитическая метка гарантийных затрат | Post-Project Warranty Cost Tag | `POST_PROJECT_WARRANTY_COST` | `SILENT_LEDGER_TAG` | Метка `P5` в леджере и закупках для учёта стоимости `WARRANTY_DLP` в разрезе `origin_project_id` без мутации `SETTLED`-истории `[INV-03]` |
| Складская позиция каталога | Catalog Item | `catalog_item` | сущность | Элементарная единица материала и/или работы; ключ `sku_code`; обязателен `cost_class` |
| Артикул | SKU Code | `sku_code` | `text` | Уникален в организации; моноширинный шрифт в UI |
| Сборка точки | Point Assembly | `point_assembly` | сущность | Типовой узел точки на плане; состав — `assembly_components` |
| Компонент сборки | Assembly Component | `assembly_components` | таблица | Строки `catalog_item` с количеством и правилом `qty_rule` |
| Погонная сборка трасс | Containment Assembly | `containment_assembly` | сущность | Линейная сборка `Cable Tray` / `Trunking` с автодобором фасонины, крепежа, поворотов и перегородок |
| Сохранённый пресет | Saved Preset | `saved_presets` | таблица | Копирование при вставке (`Copy-on-Insert`): DB / `LOCAL_ENCLOSURE`, зоны гибридной автоматики, LED и лестницы, параметры этажа |
| Копирование при вставке | Copy-on-Insert | `copy_on_insert` | правило | Пресет не связан с вставленным экземпляром; последующие правки пресета не меняют проект |
| Класс затрат строки | Cost Class | `cost_class` | enum | `MATERIAL_SUPPLY`, `FIELD_LABOR`, `ENGINEERING_SERVICE`; ровно одно значение на строку `[INV-08]` |
| Материал и поставка | Material Supply | `MATERIAL_SUPPLY` | значение `cost_class` | Закупка → `0. Materials`; наценка → `6. Company Expenses` + `7. Margin` |
| Монтажный труд | Field Labor | `FIELD_LABOR` | значение `cost_class` | По `seeded_norm_minutes` наполняет `1..5`, остаток → `6.` + `7.` |
| Инженерная услуга | Engineering Service | `ENGINEERING_SERVICE` | значение `cost_class` | `0` центов в `1. BWP` и `2. Motivation` |
| Материал заказчика | Client Supplied | `CLIENT_SUPPLIED` | `boolean` | Материал `0` центов; полный `norm_minutes` монтажа; автоматическая оговорка о разграничении гарантии в PDF КП |
| Плата за подготовку сметы | Estimation Fee | `ESTIMATION_FEE_SKU` | `sku_code` | Самостоятельная платная `ENGINEERING_SERVICE` (включая платный пересчёт при новой PDF-ревизии); никогда не вычитается скидкой при подписании |
| Корректировка директора | Director Commercial Adjustment | `quote_adjustments` | таблица | Свёрнутый блок только для `DIRECTOR`; `reason` обязателен; печатается в PDF КП только при сумме `!= 0` |
| Переопределение клиентской цены и нормы в черновике | Draft Quote Client Price & Norm Override | `quote_version_overrides` | таблица `Node 1` | Compile-safe локальное переопределение клиентской цены и/или нормы времени на черновике `DRAFT` (`ESTIMATOR` и `DIRECTOR`); переживает пересборку `compileBom` и замораживается при выходе из `DRAFT` `[INV-03]`, `[INV-04]` |
| Переопределение закупочной цены в черновике | Draft Quote Purchase Cost Override | `quote_version_cost_overrides` | таблица `Node 1` | Compile-safe локальное переопределение закупочной стоимости материала на черновике `DRAFT` (`SELECT`: `DIRECTOR`/`ACCOUNTANT`; запись: строго `DIRECTOR`; `ESTIMATOR` видит `0 rows` `[INV-04]`) |
| Неизменяемый журнал цен мастер-каталога | Catalog Price Audit Log | `catalog_price_audit_log` | таблица `Node 1` (append-only) | Журнал всех обновлений мастер-каталога и создания новых позиций `SKU` с обязательной причиной `reason >= 3` символов (`[INV-03]`, `[INV-04]`) |
| Создание новой позиции каталога | Create New SKU | `NEW_SKU` | `action_kind` (`catalog_price_audit_log`) | Операция `+ New SKU` (строго `DIRECTOR`, стартовый статус `norm_maturity_status = 'SHADOW_RUN'`) |
| Сохранение ручной строки в каталог | Promote Manual Line to Catalog | `PROMOTE_MANUAL_LINE` | `action_kind` (`catalog_price_audit_log`) | Операция `+ Save to Catalog` из ручной строки черновика сметы (строго `DIRECTOR`, стартовый статус `'SHADOW_RUN'`) |
| Обновление мастер-каталога из сметы | Master Catalog Update from Quote | `MASTER_UPDATE_FROM_QUOTE` | `action_kind` (`catalog_price_audit_log`) | Атомарное обновление цены, себестоимости или нормы мастер-каталога из строки черновика решением `DIRECTOR` без мутации замороженных версий КП |
| Прямое редактирование позиции каталога | Direct Master Catalog Edit | `DIRECT_CATALOG_EDIT` | `action_kind` (`catalog_price_audit_log`) | Прямое обновление позиции в реестре мастер-каталога решением `DIRECTOR` с обязательным `reason` |
| Счётчик модулей | Total Modular Gangs / Accessories | `total_modular_gangs` | `integer` (шт.) | Живой счётчик шапки КП `Total Modular Gangs / Accessories: N pcs`; при дополнительной потребности — ручная строка `is_manual = TRUE` любого из 3 `cost_class` |
| Ручная строка сметы | Manual Quote Line | `is_manual` (`MATERIAL_SUPPLY` / `FIELD_LABOR` / `ENGINEERING_SERVICE`) | строка сметы | Допускается для всех 3 значений `cost_class` при строгом соблюдении одного `cost_class` на строку `[INV-08]` |
| Рамка/пост | Switch Post | `SWITCH_POST` | `PlanNode.kind` | Группа `1..4` коробок в рамке |
| Локальный бокс | Local Enclosure | `LOCAL_ENCLOSURE` | `PlanNode.kind` | Универсальный мини-щит с DIN-рейкой или клеммником в любой точке плана |
| Нормативный модуль | Normative Module | `cy_bs7671.ts` | файл кода | Типизированные таблицы токов, просадки, $C_a$, $C_g$, заполнения труб; PDF стандарта в Git не хранится |
| Карточка расшифровки | Explain Calculation | `explain_index` | UI-контракт / индекс `graph_solves.outputs` | Пошаговая расшифровка расчёта каждой цепи со ссылками на строки таблиц |
| Рентген узла | Node X-Ray | `xray_ref` | UI-режим / ссылка задачи | Подсветка труб узла, список протяжки и SVG-схема клемм `Wago 221`; флаг `DEAD_ISOLATE_BOTH_ENDS` для жил `RETAINED_DEAD_ISOLATED` |
| Профиль обвязки света | Switching Profile | `CLASSIC_1W_2W_INT`, `PUSH_DIN_RELAY`, `PUSH_BOX_SMART_MODULE`, `BUS_KNX_DALI` | enum | 4 детерминированных профиля раскладки жил |
| Профиль обвязки штор | Shading Profile | `BACKBOX_RELAY_SWITCH`, `MOTOR_RELAY_NO_SWITCH`, `DB_DIN_RELAY_SWITCH`, `DB_DIN_RELAY_NO_SWITCH`, `RF_SMART_MOTOR` | enum | 5 профилей `Shelly` и RF-моторов |
| Политика слаботочки | ELV Topology Policy | `RESIDENTIAL_FLEX`, `COMMERCIAL_STAR_STRUCTURED` | enum | `Home Multi-Floor Cascade` против `Office Star` |
| Система заземления | Earthing System | `TT_CYPRUS_EAC`, `TN_C_S`, `TN_S` | enum | По умолчанию `TT_CYPRUS_EAC` (электрод заземления $Z_e$) |
| Узел-актуатор KNX звездой | KNX Actuator Star | `KNX_ACTUATOR_STAR` | топология | Лучевая разводка к актуаторам в `DB` и локальным актуаторам `UFH Manifold` |
| Коллектор тёплого пола | UFH Manifold | `UFH_MANIFOLD` | `PlanNode.kind` | Узел локальных `KNX`-актуаторов гибридного профиля |

---

## 2. Отмена, диагностика графа и лотков

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Статус отмены | Cancellation Status | `cancellation_status` | enum | Применяется к любой задаче, `catalog_item` и `point_assembly` |
| Штатно в работе | Active | `ACTIVE` | значение | Нормальное состояние |
| Отменено до начала | Cancelled Pre-Start | `CANCELLED_PRE_START` | значение | Исключается из нарядов, закупки и ФОТ |
| Оставлено на месте | Abandoned In Place | `ABANDONED_IN_PLACE` | значение | Сохраняет принятые и оплаченные ранние этапы в истории и ФОТ; блокирует последующие этапы; жилы обрабатываются двухветочным правилом `conductor_disposition` |
| Судьба жилы | Conductor Disposition | `conductor_disposition` | enum (`00_MASTER_CONTEXT` §4.3) | `ACTIVE_CONDUCTOR`, `PURGED_UNPULLED`, `RETAINED_DEAD_ISOLATED` (`01` разд. 2.4, Pass 2 `S4.2`) |
| Активная жила | Active Conductor | `ACTIVE_CONDUCTOR` | значение `conductor_disposition` | В `pull-list`, заполнении и $C_g$ |
| Непротянутая жила снята | Purged Unpulled | `PURGED_UNPULLED` | значение `conductor_disposition` | Ветвь A (`pull_status = 'PLANNED'`): исключена из `pull-list`, `Conduit/Tray Fill` и $C_g$; `ABANDONED_CONDUCTOR_PURGED` (`INFO`) |
| Оставленная обесточенная жила | Retained Dead Isolated | `RETAINED_DEAD_ISOLATED` | значение `conductor_disposition` | Ветвь B (`PULLED`/`VERIFIED`): `DEAD_ISOLATE_BOTH_ENDS`, $I_b = 0\text{ A}$; остаётся в `Conduit/Tray Fill`, исключена из $N_{\text{loaded}}$ для $C_g$ (`BS 7671` Appendix 4); `ABANDONED_CONDUCTOR_RETAINED_IN_FILL` (`WARNING`) |
| Обесточить с обоих концов | Dead Isolate Both Ends | `DEAD_ISOLATE_BOTH_ENDS` | флаг `Field PWA` / `Node X-Ray` | Отключить и заглушить `Wago` с обоих концов; не демонтировать |
| Список протяжки | Conduit Pull List | `conduit_pull_items` | таблица | Живой список жил по трубе; статусы `PLANNED`, `PULLED`, `VERIFIED` |
| Статус протяжки | Pull Status | `PLANNED`, `PULLED`, `VERIFIED` | enum | `VERIFIED` ставит приёмка |
| Переполнение лотка | Tray Overflow | `TRAY_OVERFLOW` | alert (блокирующий) | Заполнение лотка выше `tray_fill_max_bps` |
| Лоток недозагружен | Tray Underutilized | `TRAY_UNDERUTILIZED` | alert (предупреждение) | Заполнение ниже `tray_underutilized_bps`; предложение уменьшить типоразмер |
| Пустой отвод лотка | Empty Tray Spur | `EMPTY_TRAY_SPUR` | alert (предупреждение) | Участок лотка без единой жилы после `Purge Domain` или `ABANDONED_IN_PLACE` |
| Точка схода | Drop Node | `tray_drop_nodes` | таблица (геометрия носителя) | Выход кабеля из общего носителя в конечную трубу; вход `carriers` решателя |
| Перегородка | Divider | `divider_required` | `boolean` | Требуется при совмещении `Band I` (силовые) и `Band II` (слаботочные) в одном носителе |
| Диапазон напряжений | Voltage Band | `BAND_I_ELV`, `BAND_II_LV` | enum (`voltage_band` в `ENCLOSURE_DIN_CLAIM`) | `Band I` — сверхнизкое напряжение / слаботочка, `Band II` — низкое `230 V`; раздельная укладка, перегородка `Divider` в лотках и корпусах |
| Групповой коэффициент | Grouping Factor | `cg_bps` | `integer` (bps) | $C_g$ из `cy_bs7671.ts` по числу нагруженных цепей $N_{\text{loaded}}$ в носителе (жилы `RETAINED_DEAD_ISOLATED` не считаются) |
| Сегрегация сегментов | LV Power / SELV ELV Segregation | `LV_POWER`, `SELV_ELV` | enum | Запрет совмещения категорий в одной силовой трубе |
| Транзит через этаж | Pass Through | `PASS_THROUGH` | значение стояка | Сквозной транзит через промежуточные этажи с транзитным маркером |
| Вертикальная длина | Vertical Length | `vertical_length_m` | `numeric` (м, вводится вручную) | Длина стояка между этажами |
| Наружный хвост | External Tail | `external_tail_m` | `numeric` (м) | Длина трассы за рамкой PDF на граничных пинах |
| Лист шахты и лестниц | Vertical Stairwell & Riser View | `vertical_riser_view` | автолист | Автогенерируемый вертикальный лист стояков и лестниц |
| Дерево щитов | DB Tree | `distribution_boards` | таблица | Произвольная иерархия `DB`, включая ввод и счётчик |
| Баланс фаз | Phase Balance | `L1`, `L2`, `L3` | enum | Автобаланс по мощности + ручное переопределение |
| Экспорт для инженеров | ElectricalOM Export | `electricalom_export` | выгрузка | Однолинейные таблицы для инженеров `ETEK` под сдачу в `EAC` |
| Изоляция нулей | RCBO Neutral Isolation | `rcbo_neutral_isolation` | правило | Нули разных `RCBO` не объединяются (`N1 != N2`) |
| Переполнение заполнения трубы | Conduit Fill Exceeded | `CONDUIT_FILL_EXCEEDED` | alert | Заполнение сверх `conduit_fill_max_bps` |
| Превышено число поворотов | Conduit Max Bends Exceeded | `CONDUIT_MAX_BENDS_EXCEEDED` | alert | Более `conduit_max_bends_90` (`2`) поворотов `90°` на участке `>= conduit_long_run_mm` без протяжной коробки (Pass 2 / S7) |
| Запас хвостов длины | Tail Length | `tail_lengths_m` | `numeric` (м) | `DB` `1.50`, шкаф LED `0.50`, подрозетник/изолятор `0.30`, светильник/мотор/лента `0.40` |
| Инженерная длина | Engineering Length | `l_eng_m` | `numeric` (м) | $L_{eng}=L_{raw}\times1.05$; для просадки напряжения и экспорта `ETEK` |
| Закупочная длина | BOM Length | `l_bom_mm` | `integer` (мм) | $L_{bom}=L_{raw}\times1.12$ для кабеля, $\times1.10$ для труб (коэффициенты — `waste_factors_bps`); `CEIL` до бухты `100 m` |

---

## 3. Высоты, коробки и отверстия

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Верхний край коробки от чистого пола | Top of Box from FFL | `TOP_OF_BOX_FFL` | `datum` | Единый стандарт высот прямоугольных подрозетников, постов, щитов и корпусов; значение — `z_top_m` |
| Верхняя отметка | Z Top | `z_top_m` | `numeric` (м) | Высота верхней грани коробки от `FFL +0.000` |
| Ось центра от чистого пола | Center Axis from FFL | `CENTER_AXIS_FFL` | `datum` | Единый стандарт высот круглых отверстий `Openings & BWIC`; значение — `z_center_m` |
| Отметка центра | Z Center | `z_center_m` | `numeric` (м) | Штамп на листах — `CL` |
| Штамп оси | Centre-Line Stamp | `CL` | печатный штамп | Маркирует высоты по оси центра на листах |
| Подрозетник наборный | Modular Backbox | `38+10 mm` | `48 mm` | Базовая глубина `38+10 mm` (`48 mm`) |
| Кольцо удлинения | Extension Ring | `EXT_RING_10MM` | SKU | Авто-добавление в Pass 2 для `Shelly`, диммеров, транзитных `Wago`; даёт `58 / 68 mm` |
| Пояс высоты 1 | Z Band 1 (Floor) | `--z-band-1-floor` | `0–450 mm` | У пола: нижние розетки, ТВ-тумбы |
| Пояс высоты 2 | Z Band 2 | `--z-band-2-low` | `500–850 mm` | Прикроватные, техника, низкие бра |
| Пояс высоты 3 | Z Band 3 | `--z-band-3-hand` | `900–1250 mm` | Выключатели, столешницы, умывальники |
| Пояс высоты 4 | Z Band 4 | `--z-band-4-eye` | `1350–1750 mm` | Пульты `AC`, термостаты, выводы зеркал |
| Пояс высоты 5 | Z Band 5 (Ceiling) | `--z-band-5-ceiling` | `1800+ mm` | Вытяжка, `AC`, моторы штор, рекуператоры |
| Режим окраски пинов | Plan Color Mode | `BY_SYSTEM`, `BY_HEIGHT_TOP_Z`, `BY_DB_CIRCUIT` | enum | 3 режима окраски; бейдж высоты — только при отличии от базового стандарта этажа |
| Реестр отверстий | Openings & BWIC Registry | `openings` | таблица | Стеновые рекуператоры, вентиляторы, гильзы стояков, проходы через бетон/кирпич |
| Вид отверстия | Opening Kind | `opening_kind` | enum | `WALL_HRV`, `EXTRACTOR_FAN`, `RISER_SLEEVE`, `CONDUIT_PASSAGE`, `TRAY_PASSAGE`, `EXTERIOR_SERVICE_SLEEVE` |
| Материал стены отверстия | Host Material | `host_material` | enum | `REINFORCED_CONCRETE`, `MASONRY_BRICK`, `DRYWALL`; `DK_INHOUSE` только для первых двух |
| Статус отверстия | Opening Status | `opening_status` | enum | `PLANNED`, `IN_BUILDERS_SCHEDULE`, `BUILDER_HOLE_READY`, `HOLE_REJECTED`, `DK_INHOUSE_PLANNED`, `DK_INHOUSE_DONE`, `CANCELLED` |
| Связанный узел отверстия | Linked Node | `linked_node_id` | `uuid` | Связь `1:1` отверстия `WALL_HRV` / `EXTRACTOR_FAN` с узлом `WALL_RECUPERATOR` / `WC_EXTRACTOR_FAN` |
| Исполнитель отверстия | Opening Executor | `executed_by` | enum | `BUILDER_BWIC` (по умолчанию) или `DK_INHOUSE` |
| Работы строителей | Builder's Work (BWIC) | `BUILDER_BWIC` | значение | `0.00 €` в смете; формирует `Builders-Work Schedule` |
| Наше сверление | In-House Drilling | `DK_INHOUSE` | значение | Платный SKU бетон/кирпич; допустимо строго при `diameter_mm <= 32` |
| Диаметр отверстия | Opening Diameter | `diameter_mm` | `integer` (мм) | Ограничение `<= 32` для `DK_INHOUSE` |
| Отверстие готово | Builder Hole Ready | `BUILDER_HOLE_READY` | полевой статус | Подтверждение готовности отверстия строителями |
| Задание строителям | Builders-Work Schedule | `builder_work_items` | таблица / выгрузка | Генерируется для отверстий `BUILDER_BWIC` |
| Отверстие настенного рекуператора | Wall HRV | `WALL_HRV` | значение `opening_kind` | Связь `1:1` с узлом `WALL_RECUPERATOR`; отметка `CENTER_AXIS_FFL` (`z_center_mm`, `CL`); RF-синхронизация пары без межблочной трубы |
| Вентилятор санузла | WC Extractor Fan | `WC_EXTRACTOR_FAN` | `PlanNode.kind` | Клавиша перманентного питания `L_perm` в жилых домах; DIN-таймер в офисах |
| Клавиша перманентного питания | Permanent Live Key | `L_perm`, `LP-FAN` | код жилы | `LP-FAN` — метка жилы клавиши вентилятора санузла |
| Локальный изолятор | Local Isolator | `FCU_3A_SW`, `FCU_13A_SW`, `DP_20A`, `DP_32A`, `DP_45A` | enum | Обязателен на каждый стационарный прибор независимо от донора питания по `BS 7671`; выбирается по `max(ib_ma, ceil(watts * 1000 / 230))` |
| Блокировка изолятора свыше 45 A | Dedicated Isolator Engineer Required | `DEDICATED_ISOLATOR_ENGINEER_REQUIRED` | alert (`ERROR`, blocking) | Выпускается на шаге `Pass 2 / S13.1`, когда эффективный ток цепи превышает `45000 mA` (`> 45 A`); требует ручного инженерного решения вместо автоподстановки `DP_45A` |
| Неразрешённый донор питания цепи | DB Donor Way Unresolved | `DB_DONOR_WAY_UNRESOLVED` | alert (`ERROR`, blocking) | Выпускается при циклической или висячей цепочке `NODE_DONOR` без разрешимого автомата `db_way_id` |
| Пороги решателя графа | Graph Solver Thresholds | `solver_thresholds` | объект `[CTR-08]` (`Rules Engine`) | Обязательная группа `RulesParametersSchema` без `.default()`: `phase_imbalance_limit_bps`, `tray_underutilized_bps`, `tray_fill_limit_bps`, `long_run_mm`, `enclosure_spare_bps`, `enclosure_dissipation_limit_mw` |
| Драйвер LED | LED Driver | `led_drivers` | таблица | Единая таблица; `kind = STRIP_ZONE` или `STAIRCASE_UNIT`; драйвер всегда на одном этаже с лентой |
| Зона ленты | Strip Zone | `STRIP_ZONE` | значение `kind` | Обычная LED-лента |
| Узел лестницы | Staircase Unit | `STAIRCASE_UNIT` | значение `kind` | Привязан к нижнему стартовому этажу; поштучных пинов ступеней нет |
| Число ступеней | Step Count | `step_count` | `integer` | Параметр карточки `Staircase Unit` |
| Запас драйвера | Driver Headroom | `headroom_bps` | `integer` (bps) | `2500` (`+25 %`) |
| Двусторонняя запитка | Double-Ended Feed | `LED_DOUBLE_FEED_REQUIRED` | alert | Требуется при длине куска ленты `> 5.0 m` на `24 V` (`3.0 m` на `12 V`, `10.0 m` на `48 V`) |
| Просадка DC | DC Voltage Drop | `computed_dc_drop_mv` | `integer` (мВ) | $\Delta V_{DC}=\frac{2 L I \rho}{S}$; сечение DC подбирается автоматически |
| Шина DALI | DALI Bus | `DALI_BUS` | категория трубы | IEC 62386; `<= 64` адресов, `<= 250 mA`, `<= 2 V` |
| Шина KNX | KNX TP Bus | `SELV_KNX` | категория трубы | `2x2x0.8 mm`, без колец, `<= 64` устройств, `350 / 700 / 1000 m` |
| Реле Shelly | Smart Relay | `SHELLY_PLUS_2PM`, `SHELLY_PRO_2PM` | SKU | `Plus 2PM` для DIN требует отдельный SKU кронштейна |
| Кронштейн DIN | DIN Rail Mount Bracket | `DIN_RAIL_BRACKET_SHELLY_PLUS` | SKU | Закупается отдельно к `Shelly Plus 2PM` |

---

## 4. Роли и грейды

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Ученик | Apprentice | `Apr` | роль / грейд | Под надзором; `learning_incentive_eligible = TRUE`; `PIECEWORK_WITH_BASE_FLOOR` |
| Помощник электромонтажника | Electrical Mate | `EM` | роль / грейд | Работает в паре с `paired_lead_id` (`E` или `AE`); младший полевой грейд с правом на `learning_incentive_eligible` (наряду с `Apr`) |
| Электромонтажник | Electrician | `E` | роль / грейд | Самостоятельный монтажник основного цикла |
| Старший сертифицированный | Approved Electrician | `AE` | роль / грейд | Сложные щиты, ведение участка, наставничество, `PIP`-надзор |
| Инженер-электрик | Electrical Engineer | `EE` | роль / грейд | Проверка щитов, программирование автоматики, `STAGE_6_TESTING_EAC`; `HOURLY_PLUS_QUALITY_BONUS` |
| Сметчик | Estimator | `ESTIMATOR` | роль | Расчёт КП; нет доступа к `finance.payroll.%`, `finance.comp.%`, `finance.ar.%`, `finance.cybooks.%` |
| Супервайзер | Supervisor | `SUPERVISOR` | роль | Приёмка QA, вехи; `HOURLY_PLUS_QUALITY_BONUS`; нет денежных полей `[INV-04]` |
| Директор | Director | `DIRECTOR` | роль | Полный доступ; утверждения `PENDING_APPROVAL`, правила, премии |
| Бухгалтер | Accountant | `ACCOUNTANT` | роль | `finance.ar.%`, `finance.cybooks.%`, `procurement.%`; чтение ведомостей |
| Единственный источник членства | Employees Source of Membership | `employees` | таблица | Любая роль и доступ определяются строкой `employees` |
| Парный руководитель | Paired Lead | `paired_lead_id` | `uuid` | Обязателен для `EM`; указывает на `E` или `AE` |
| Нулевой kill-switch | Zero-Second Kill-Switch | `access_revoked_before` | `timestamptz` | Сравнивается с `iat` JWT на каждом запросе; блокирует доступ немедленно |
| Проверка права | Permission Check | `auth_guard.has_perm()` | функция | Проверка права по namespace; `[INV-02]` |
| Организация текущей сессии | Session Organization ID | `auth_guard.org_id()` | функция | Единая обёртка над `auth_guard.current_org_id()` во всех узлах `Nodes 1..5` |
| Живая сессия | Session Is Live | `auth_guard.session_is_live()` | функция | Проверяет kill-switch (`access_revoked_before <= to_timestamp(iat)`), обязательный числовой `iat` и исключает `SUSPENDED` / `ARCHIVED` |
| Режим полевой сессии JWT | Session Field Mode Guard | `auth_guard.field_session_mode()` | функция | Fail-closed чтение `field_session_mode` из `app_metadata` / корня JWT без подстановки `BYOD_PERSONAL_PWA` по умолчанию |
| Шлюз блокировки новых работ проекта | Project Blocks New Work Guard | `auth_guard.project_blocks_new_work()` | функция | Блокирует открытие новых смен `ON_SHIFT` и старт новых задач при `STAND_DOWN_ACTIVE` или истёкшем `STAND_DOWN_OVERRIDDEN` |
| Допуск к этапу | Stage Admission | `stage_admission_rules` | таблица | Матрица грейд × этап |
| Мягкое предупреждение | Soft Warning | `SOFT_WARNING` | `gating_mode` | Предупреждает о недопуске, не блокирует |
| Жёсткий шлюз | Hard Gate | `HARD_GATE` | `gating_mode` | Блокирует назначение без допуска |
| Лицензия | License | `employee_licenses` | таблица | Учёт лицензий `ETEK` / `EAC` и сроков |
| Проекция директора | Director View | `DIRECTOR_VIEW` | проекция | Все карманы, цены, ставки, маржа |
| Проекция клиента | Client View | `CLIENT_VIEW` | проекция | Клиентские цены, `40/40/20`, утверждённые `extra_work` |
| Инженерная проекция | Engineering View | `ENGINEERING_VIEW` | проекция | Объёмы, нормы, чек-листы; ноль `*_cents` |
| Проекция рабочего | Worker View | `WORKER_VIEW` | проекция | Рабочие вкладки (задачи, комнаты, `Контур А`, `Node X-Ray`, протяжка, смена, передача участка) — ноль `*_cents` / `€`, плановые нормы скрыты при `mask_norms_in_field_app = TRUE` или `SHADOW_RUN`; личная вкладка `Мои начисления` (`My Pay`) — только в `BYOD_PERSONAL_PWA` за 1-тап шторкой `•••• €` |
| Уровень доверия сотрудника | Employee Trust Level | `employee_trust_level` | enum (`00_MASTER_CONTEXT` §4.3) | `STANDARD_TRUST` (по умолчанию), `VERIFIED_TRUST`, `HIGH_TRUST_BENCHMARK` (повышается строго `DIRECTOR` с записью `reason` в `hr_audit_log`) |
| Эталонный уровень доверия для обкатки норм | High-Trust Benchmark | `HIGH_TRUST_BENCHMARK` | значение `employee_trust_level` | Единственный уровень `employees.trust_level`, допускаемый к назначению на задачи с `norm_maturity_status = 'SHADOW_RUN'` |
| Блокировка назначения SHADOW_RUN без допуска | Shadow-Run Trust Required | `SHADOW_RUN_TRUST_REQUIRED` | `HARD_BLOCK` | Отклоняет назначение задачи `'SHADOW_RUN'` сотруднику с `trust_level <> 'HIGH_TRUST_BENCHMARK'` (`05` разд. 4) |
| Расчётные ставки | Employer Burden | `employer_burden_bps` | `integer` (bps) | Взносы работодателя Кипра; пополняет `4. Taxes` |
| Эскалация эффективности | Performance Escalation | `performance_escalation` | процесс | Единственный дом — `05` §9.1: часы и задачи `SHADOW_RUN` полностью исключены; по контуру `LIVE_VALIDATED` при `mask_norms_in_field_app = FALSE` — `>= 3` смен за `14` дней ниже `pip_shift_output_floor_bps` (`7000`) или `2` месяца подряд `monthly_piece_to_base_bps < pip_monthly_output_floor_bps` (`7000`); сверка норм `norm_benchmark_sessions` → `PENDING_APPROVAL` → `PIP` `1` месяц → `grade_downgrade` или расторжение |
| Низкая месячная выработка | Low Monthly Output | `LOW_MONTHLY_OUTPUT` | `escalation_signal` | `2` подряд расчёта с `monthly_piece_to_base_bps < pip_monthly_output_floor_bps` |
| План коррекции | Performance Improvement Plan | `PIP` | процесс | Месяц под надзором `AE` |
| Понижение грейда | Grade Downgrade | `grade_downgrade` | решение | Только после подтверждения `DIRECTOR` с `reason` |
| Прибор с поверкой | Calibrated Test Instrument | `test_instruments` | таблица | `calibration_due_date` — жёсткий шлюз для `STAGE_6_TESTING_EAC` |
| Дата поверки | Calibration Due Date | `calibration_due_date` | `date` | Просроченный прибор нельзя выбрать в `Контур Б` |
| Табель на смене | On-Shift Attendance | `ON_SHIFT` | статус | GPS работает только в статусе `ON_SHIFT` |

---

## 5. Финансы: бюджет `0 + 7`, леджер, НДС Кипра

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Карман материалов | Materials Pocket | `P0_MATERIALS` | карман `0. Materials` | Закупка проектных материалов; `0` при `CLIENT_SUPPLIED` |
| Базовый ФОТ | Base Worker Pay | `P1_BWP` | карман `1. BWP` | Гарантированная база за часы; неприкосновенна |
| Мотивация | Motivation | `P2_MOTIVATION` | карман `2. Motivation` | Сдельная надбавка; изолирована 1:1 по `installation_stage`; доля `motivation_share_of_norm_bps` (`2600`) от $V_{\text{labor\_cents}}$ |
| Доли сдельного фонда | Norm Value Shares | `bwp_share_of_norm_bps` / `motivation_share_of_norm_bps` | `integer` (bps) | Читаются из `Rules Engine` (без `.default()`); умножаются на нормативную стоимость труда $V_{\text{labor\_cents}}$, а не на клиентскую цену |
| Отрицательный вклад строки | Negative Line Contribution | `NEGATIVE_LINE_CONTRIBUTION` | `HARD_BLOCK` (`signal_severity`) | Обязательные карманы `1..5` превышают клиентскую цену строки $C_{\text{line\_cents}}$ ($\text{Rest} < 0$); блокирует `DRAFT -> SENT` и `DRAFT -> APPROVED` без переоценки или явного override `DIRECTOR` с обязательным `reason` |
| Отсутствует параметр правил | Rules Parameter Missing | `RULES_PARAMETER_MISSING` | ошибка валидации `Rules Engine` | Выбрасывается `RulesParametersSchema` при отсутствии любого обязательного ключа в `rules_versions.parameters` (контракт Anti-Anchoring: ноль `.default()` на ставках) |
| Параметры версии правил | Rules Parameters | `parameters` | `jsonb NOT NULL` | Единая колонка `rules_versions.parameters`; цикл `DRAFT -> ACTIVE -> RETIRED`, после активации неизменяема |
| Буфер и переделки | Buffer / AWP | `P3_BUFFER_AWP` | карман `3. Buffer / AWP` | `unrecovered_loss`, `calibration_buffer`, `UNCOMMUNICATED_CHANGE`, источник `eop_bonus` |
| Налоги | Taxes | `P4_TAXES` | карман `4. Taxes` | Взносы работодателя поверх выплат труда |
| Инженерия и надзор | Engineering & Supervision | `P5_ENG_SUPERVISION` | карман `5.` | Часы и бонусы `ESTIMATOR` / `SUPERVISOR` / `EE` |
| Накладные | Company Expenses | `P6_COMPANY_EXPENSES` | карман `6.` | Накладные компании; предпродажные часы `ESTIMATOR`; единственный источник финансирования учебных поощрений `Apr`/`EM` и вознаграждений `STANDARD_CONTRIBUTION` (`Stage 7`) после утверждения `DIRECTOR` |
| Вознаграждение за вклад в стандарт Академии | Standard Contribution Reward | `STANDARD_CONTRIBUTION` | вид поощрения (`Stage 7`) | Разовое вознаграждение за принятый полевой кейс `Corporate Academy` / `Field Handbook`; финансируется строго из корпоративного `6. Company Expenses` (`P6_COMPANY_EXPENSES`) после утверждения `DIRECTOR`, никогда из `2. Motivation` или `3. Buffer / AWP` |
| Маржа | Margin | `P7_MARGIN` | карман `7.` | Остаток; принимает отклонения и невыплаченные остатки |
| Нормо-минуты (десятые) | Norm Minutes Tenths | `norm_minutes_tenths` | `integer` | `60 min = 600 tenths`; хранится в целых десятых |
| Стартовая норма | Seeded Norm | `seeded_norm_minutes` | `integer` (десятые) | Норма, заданная директором вручную; проверяется `norm_benchmark_sessions` |
| Цена нормо-часа | Standard Hour Rate | `standard_hour_rate_cents` | `bigint` (центы) | Из `Rules Engine` (`rules_versions.parameters`); зашитые значения и `.default()` запрещены |
| Коэффициент условий | Conditions Multiplier | `conditions_bps` | `integer` (bps) | $K_{conditions}$; `10000` = `1.0` |
| Формула оплаты | Piecework with Base Floor | `PIECEWORK_WITH_BASE_FLOOR` | `pay_mode` | $\max(B_{worked},P_{piece})$ за месяц; база не урезается |
| Оплата ИТР | Hourly Plus Quality Bonus | `HOURLY_PLUS_QUALITY_BONUS` | `pay_mode` | Часы + бонус качества |
| База за часы | Base Worked | `base_worked_cents` | `bigint` | $B_{worked}=\sum\operatorname{rnd}(B_{day}\cdot H_{min},480)$ |
| Сдельная стоимость | Piece Pay | `piece_cents` | `bigint` | $P_{piece}$ по принятым нормам, `task_crew_splits`, $K_{conditions}$ |
| Базовая дневная ставка | Base Daily Rate | `base_daily_rate_cents` | `bigint` | За `8` часов, из `employee_comp_profiles` |
| Доля в командной задаче | Crew Splits | `task_crew_splits` / `split_bps` | таблица `Node 2` / `integer` (bps) | Сумма долей неделимой задачи `= 10000`; в `[CTR-04]` передаётся полем `crew_splits[]` |
| Коэффициент участия | Contribution Factor | `contribution_factor` | значение `task_crew_splits` | Распределение `norm_minutes` на неделимых командных задачах |
| Холд бонуса | Escrow Hold | `escrow_hold_bps` | `integer` (bps) | `0..10000`; надбавка в `HELD` до `Контур Б` |
| Доступно к выплате | Available | `AVAILABLE` | корзина | Подлежит выплате ближайшим расчётом |
| В холде | Held | `HELD` | корзина | Ждёт вехи `Контур Б`; в `DIRECTOR_VIEW` фактический `held_cents` показывается рядом с `escrow_hold_bps` (`Base-Absorbed Escrow Ceiling`) |
| Разморозка эскроу прошлых периодов | Escrow Release | `ESCROW_RELEASE` | `ledger_tx_type` | Перевод `HELD -> AVAILABLE` по вехе `Контур Б` для начислений прошлых месяцев $m' < m$; выплачивается отдельной строкой **поверх** $\max(B_m, P_{m,\text{avail}})$ и не входит в числитель `monthly_piece_to_base_bps` |
| Сигнал доплаты до месячной базы | Monthly Base Top-Up Signal | `MONTHLY_BASE_TOPUP_SIGNAL` | `DECISION_SIGNAL` | Выпускается при $P_m < B_m$ (`topup_cents = B_m - P_m`) по итогам текущего месяца $m$ `[P5]` |
| Сигнал проектной субсидии базы | Project Base Subsidy Alert | `PROJECT_BASE_SUBSIDY_ALERT` | `DECISION_SIGNAL` | Выпускается для каждой пары `(employee_id, project_id)` при $P_{m,k} < B_{m,k}$ (`base_floor_subsidy_cents = B_{m,k} - P_{m,k}`), даже если избыток на другом проекте перекрыл месячную базу `[P5]` |
| Исходный проект суброгации долга | Origin Project ID | `origin_project_id` | `uuid NOT NULL` (`bonus_debt_ledger`) | Ссылка на `projects(id)`, чей `3. Buffer / AWP` суброгировал дефицит переделки; возвраты идут в `3. Buffer / AWP` при `eop_settlement_status <> 'SETTLED'`, иначе в `6. Company Expenses` |
| Переходящий остаток переделки (бонусный суб-леджер) | Rework Balance Carryover / Bonus Debt | `bonus_debt` / `DEBT` | корзина | Не является балансовым активом: дефицит переделки списывается из `3. Buffer / AWP` сразу, а будущие зачёты (`<= 5000 bps` строго из `AVAILABLE` как у активного сотрудника, так и при увольнении) восстанавливают `3. Buffer / AWP` или `6. Company Expenses` |
| Потолок гашения из бонуса | Debt Recovery Cap | `debt_recovery_cap_bps` | `integer` (bps) | Единый потолок зачёта (`5000 bps` = `50%`, `floor`) из вновь одобренных `AVAILABLE`-бонусов и для активных расчётных листков, и при финальном расчёте увольнения |
| Непокрытая потеря | Unrecovered Loss | `unrecovered_loss` | `bigint` | Внутреннее закрытие остатка `bonus_debt` при увольнении (`DEBT_WRITE_OFF`) после удержания не более `debt_recovery_cap_bps` (`5000 bps`) из финальных одобренных `AVAILABLE`-бонусов; почасовая база неприкосновенна |
| Бонус без брака | Zero-Defect Bonus | `zero_defect_bonus` | `bigint` | `zero_defect_bps` от `task_submission_piece_cents` принятой сдачи задачи при серии `>= zero_defect_nodes` узлов без `REWORK` |
| Сдельная стоимость сдачи | Task Submission Piece Value | `task_submission_piece_cents` | `bigint` | Доля сотрудника в сдельной стоимости одной принятой (`APPROVED`) сдачи; база `zero_defect_bonus` |
| Доля брака сдачи / узла | Batch / Node Defect Rate | `batch_defect_rate_bps` / `node_total_defect_rate_bps` | `integer` (bps) | Брак к объёму одной сдачи / ко всему объёму узла проекта (`TV-01`: `750` / `600`) |
| Бонус наставника | Mentorship Bonus | `mentorship_bonus` | `feature_flag = OFF` | При `OFF` — ноль центов, записей нет |
| Финальный бонус проекта | End-of-Project Bonus | `eop_bonus` | `bigint` | Проверяется и выплачивается на закрытии месячного расчётного периода при `(Actual Base + Actual Bonuses) <= (Planned BWP + Planned Motivation)` и `Buffer > 0` |
| Статус расчёта EoP проекта | EoP Settlement Status | `eop_settlement_status` | enum (`Node 3`) | `'NOT_ELIGIBLE'`, `'PENDING_MONTH_CLOSE'` (техническая сдача внутри месяца ждёт закрытия периода), `'SETTLED'` (финальный расчёт закрыт) |
| Сверхурочные | Overtime | `overtime_multiplier_bps` | `integer` (bps) | `15000` (`1.5x`) включает только `DIRECTOR` вручную |
| Расчётный период | Payroll Run / Period | `payroll_runs` | таблица | Один календарный месяц (`payroll_periods`); режимы `SHADOW`, `LIVE`; взносы `employer_burden_bps` считаются `Slip-First` |
| Отсечка верификации периода | Verification Cutoff At | `verification_cutoff_at` | `timestamptz NOT NULL` (`payroll_runs`) | Окно `2–3` рабочих дня после конца месяца до `LOCKED`; задачи в `NEED_INSPECTION` после отсечки переносят сдельные минуты в следующий месяц при оплате часов в базе текущего месяца |
| Зачёт прошлой доплаты до базы | Prior Base Top-Up Offset | `prior_base_topup_offset_cents` | `bigint NOT NULL DEFAULT 0` | Доля доплаты до базы Месяца 1 за не проверенные до `verification_cutoff_at` часы; вычитается из отложенного сдельного кредита после `APPROVED` в Месяце 2 (исключая двойную оплату смены) |
| Режим тени | Shadow Mode | `SHADOW` | `payroll_mode` | Расчёт без выплаты; обязательный первый месяц |
| Боевой режим | Live Mode | `LIVE` | `payroll_mode` | Реальная выплата |
| Леджер | Ledger Transactions | `ledger_transactions` | таблица | Append-only; корзины `AVAILABLE`/`HELD`/`DEBT` |
| Разрешение удержания | Pending Approval | `PENDING_APPROVAL` | статус | Любое удержание, премия, кадровое решение — только после подтверждения человеком `[INV-06]` |
| Статус утверждения | Approval Status | `approval_status` | enum (`00_MASTER_CONTEXT` §4.3) | Строго `PENDING_APPROVAL`, `APPROVED`, `REJECTED`; записи движка без подписи человека помечаются `entry_source = 'SYSTEM_ENGINE'` с `approval_status = NULL` |
| Источник записи аудита | Entry Source | `entry_source` | `text` | `HUMAN_ACTION` или `SYSTEM_ENGINE` (`hr_audit_log`) |
| Аудит решений | Payroll Audit Log | `payroll_audit_log` | таблица | Append-only; `reason` обязателен |
| Выдача калибровки | Calibration Grant | `CALIBRATION_GRANT` | `tx_type` | Перевод из `3.` в `2.` категории при недооценке нормы фирмой |
| Резерв калибровки | Calibration Buffer | `calibration_buffer` | часть `3. Buffer / AWP` | Расходуется только при собственной недооценке в твёрдой смете |
| Допработа | Extra Work | `extra_work` | сущность | Утверждается клиентом до старта; обязателен `source_ref` |
| Голосовой VO | Voice Variation Order | `voice_variation_orders` | таблица | `2-Tap Voice VO` из поля |
| Ведомость ИТР | ITR Time Entry | `itr_time_entries` | таблица | Часы, привязанные к артефакту |
| Бонус качества ИТР | ITR Quality Bonus | `itr_quality_bonus` | `bigint` | `PENDING_APPROVAL` → `APPROVED`; цель `1500 bps` часов |
| Пропущенный брак | Escaped QA Defect | `escaped_qa_defect` | `integer` | `APPROVED`, но дефект вскрылся позже; снижает бонус `SUPERVISOR` |
| Режим НДС: обратное начисление | Art. 11B Reverse Charge | `ART_11B_REVERSE_CHARGE` | `0 bps` | Применяется к соответствующим строкам согласно `Node 4` |
| Режим НДС: стандартный | Standard Cyprus 19 | `STANDARD_CY_19` | `1900 bps` | Стандартная ставка |
| Режим НДС: сниженный | Reduced Cyprus 5 | `REDUCED_CY_5` | `500 bps` | Сниженная ставка |
| Класс оборудования | Equipment Supply | `EQUIPMENT_SUPPLY` | класс позиции | Смешанный НДС на `19 %` для оборудования |
| Вехи оплаты | Milestone Billing | `40/40/20` | `4000/4000/2000 bps` | Остаток в центах — в последний счёт |
| Распределение закупки | Split Allocation | `purchase_allocations` | таблица | `PROJECT_MATERIAL` против `COMPANY_EXPENSE`; сумма долей `=` строка накладной |
| Дрейф цены | Price Drift | `price_drift_bps` | `integer` (bps) | Порог из `Rules Engine`; не меняет замороженные версии |
| Контроль черновой корзины проекта | Rough-In Basket Benchmarks | `roughin_basket_benchmarks` | таблица `Node 4` | Сравнение нормализованной корзины черновых материалов всего объекта с эталонным графом и объектом-аналогом (`Project A vs Project A1`) без поэтапных BOM-блокировок |
| Коэффициент черновой корзины | Rough-In Basket Ratio | `roughin_basket_ratio_bps` | `integer` (bps) | `(actual_sparkreceipt_roughin_cents * 10000) / graph_expected_roughin_cents` (целочисленное деление `BigInt`) |
| Сигнал отклонения черновой корзины | Rough-In Basket Drift Alert | `ROUGHIN_BASKET_DRIFT_ALERT` | `DECISION_SIGNAL` | Выпускается при отклонении `roughin_basket_ratio_bps` сверх `roughin_basket_drift_threshold_bps` относительно графа или сопоставимого проекта |
| Распознавание накладных | SparkReceipt | `SparkReceipt` | интеграция | OCR/CSV; результат — `PENDING_APPROVAL` |
| Пакет экспорта | Accounting Export Batch | `export_batch_id` | `uuid` | Идемпотентный экспорт в `QuickBooks` / `CyBooks` |
| Хэш экспорта | External Accounting Hash | `external_accounting_hash` | `text` (`SHA-256`) | Защита от повторной выгрузки |
| Фиксированный оклад руководства | Management Fixed Pay Mode | `MANAGEMENT_FIXED` | значение `pay_mode` (`[CTR-07]`) | Режим оплаты руководства в `employee_comp_profiles` и `[CTR-07]` (`monthly_fixed_cents > 0`) |
| Подтверждённый override отрицательного вклада | Negative Contribution Override | `negative_contribution_override` | объект строки `[CTR-02]` | Передаёт решение `DIRECTOR` (`status = 'APPROVED'`, `reason >= 3`) из `Node 1` в `Node 3` для строк с `NEGATIVE_LINE_CONTRIBUTION` |
| Скидка превышает маржу проекта | Discount Exceeds Project Margin | `DISCOUNT_EXCEEDS_PROJECT_MARGIN` | `HARD_BLOCK` (`signal_severity`) | Блокирует заморозку и утверждение КП (`canFreezeAndApprove = false`), когда `DIRECTOR_DISCOUNT` превышает расчётный карман `P7_MARGIN`; скрывается в `ENGINEERING_VIEW` |
| Пропорции вех выставления счетов | Billing Milestones Shares | `billing_milestones_bps` | кортеж `[int, int, int]` (`[CTR-08]`) | Обязательный ключ `RulesParametersSchema` без `.default()` (например `[4000, 4000, 2000]`, сумма строго `= 10000 bps`) |

---

## 6. Чек-листы, QA, переделки, отклонения

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Контур А | Contour A: Definition of Done Checklist | `dod_checklist` | чек-лист | `3–5` пунктов самопроверки; пункт №`1` всегда «Проверены актуальные изменения чертежа и привязка на месте: мебель, высоты, проёмы»; ключевые пункты требуют фото/видео |
| Контур Б | Contour B: Milestone & Testing Gate Checklist | `milestone_checklist` | чек-лист | Инженерная приёмка этапа для `SUPERVISOR` / `EE`; на `First Fix` включает визуальный контур + предзаливочный водораздел `pre_cover_verification_mode`; закрытие снимает `escrow_hold` |
| Режим предзаливочного водораздела First Fix | Pre-Cover Verification Mode | `pre_cover_verification_mode` | enum (`Node 2`) | `'NONE'`, `'PRE_COVER_CONTINUITY_IR'`, `'PRE_COVER_CONDUIT_ROPE_AND_CAPS'`; закрытие проставляет `pre_cover_verified_at` |
| Приборный водораздел кабелей и матов до заливки | Pre-Cover Continuity & IR Gate | `PRE_COVER_CONTINUITY_IR` | значение `pre_cover_verification_mode` | Фото-протокол поверенного прибора (целостность $\Omega$ и сопротивление изоляции $\text{M}\Omega$) для замуровываемых кабелей и матов тёплого пола до штукатурки/стяжки |
| Водораздел пустых труб со шнуром и заглушками | Pre-Cover Conduit Rope & Caps Gate | `PRE_COVER_CONDUIT_ROPE_AND_CAPS` | значение `pre_cover_verification_mode` | Обязательная проверка пустых труб до `STAGE_3_CABLING` с гео-фото: проходимость канала (`bore_passability_verified`), протяжной шнур внутри (`draw_rope_left_in_place`) и заглушки (`end_caps_sealed`) |
| Проходимость канала подтверждена | Bore Passability Verified | `bore_passability_verified` | `boolean` | Протяжка кондуктора/калибра по всей длине трубы до закрытия стен или стяжки |
| Протяжной шнур оставлен внутри трубы | Draw Rope Left In Place | `draw_rope_left_in_place` | `boolean` | Протяжной шнур оставлен внутри пустой трубы и закреплён с обоих концов; обрыв шнура или смятие трубы после `pre_cover_verified_at` квалифицируется как `PRE_EXISTING_DEFECT -> CLIENT_RECOVERY` |
| Защитные заглушки установлены | End Caps Sealed | `end_caps_sealed` | `boolean` | Торцы труб и коробок закрыты штатными заглушками перед штукатуркой/стяжкой |
| Штамп предзаливочной верификации | Pre-Cover Verified At | `pre_cover_verified_at` | `timestamptz` | Юридический водораздел `First Fix` перед заходом смежников |
| Видео-шлюз Dead Test | Dead Test Gate | `DEAD_TEST` | блокирующий шлюз | Видео и показания прибора |
| Видео-шлюз тёплого пола до стяжки | UFH Pre-Screed Gate | `UFH_PRE_SCREED` | блокирующий шлюз | Измерения до заливки |
| Видео-шлюз тёплого пола после стяжки | UFH Post-Screed Gate | `UFH_POST_SCREED` | блокирующий шлюз | Измерения после заливки |
| Проверка лазером | Laser Alignment Check | `LASER_ALIGNMENT_CHECK` | шлюз | Блокирующая проверка после штукатурки (`STAGE_1_BOXES`): веха `LASER_AFTER_PLASTER`, пункт `AXIS_MATCH_LASER`; допуск `box_height_tolerance_mm` |
| Вердикт приёмки | QA Verdict | `APPROVED`, `NEED_INSPECTION`, `REWORK` | enum | Трёхстатусный; автоприёмки по таймеру нет |
| Нужен осмотр | Need Inspection | `NEED_INSPECTION` | значение вердикта | Выплата и санкции на паузе до осмотра `SUPERVISOR` |
| Оценка фото | Photo Quality Score | `photo_quality_score` | `integer` `1..5` | Нечитаемое фото снижает балл |
| Срок проверки | Verification SLA | `verification_sla` | `interval` | Только предупреждение; не автоматическая приёмка |
| Оповещение об изменении задания | Spec Change Alert | `SPEC_CHANGE_ALERT` | сущность | Требует «Ознакомлен» (`acknowledged_at`) до продолжения монтажа |
| Время ознакомления | Acknowledged At | `acknowledged_at` | `timestamptz` | Фиксирует прочтение |
| Непереданное изменение | Uncommunicated Change | `UNCOMMUNICATED_CHANGE` | причина переделки | Без санкций; за счёт `3. Buffer / AWP` |
| Очередь 1 | Queue 1: Self Rework | `SELF_REWORK` | `rework_queue` | Виновник; база сохраняется; бонусов за переделку `0` |
| Очередь 2 | Queue 2: Rework Assignee | `REWORK_ASSIGNEE` | `rework_queue` | Другой сотрудник при недоступности виновника |
| Подсказчик переделок | Rework Advisor | `rework_advisor` | алгоритм | Ранжирует кандидатов; `SUPERVISOR` видит ранги/часы/флаги, `DIRECTOR` — суммы |
| Занят на другом объекте | Busy Other Site | `BUSY_OTHER_SITE` | флаг | Причина перехода в `Очередь 2` |
| Тот же объект | Same Site | `SAME_SITE` | флаг | Нет переезда |
| Переезд | Off-Site Travel | `OFF_SITE_TRAVEL` | флаг | Штраф по расстоянию |
| Несоответствие грейда | Grade Mismatch | `GRADE_MISMATCH` | флаг | Риск `grade_mismatch_cost` |
| Риск критического пути | Critical Path Risk | `CRITICAL_PATH_RISK` | флаг | Кандидат занят критичными задачами |
| Серия активна | Zero-Defect Active | `ZERO_DEFECT_ACTIVE` | флаг | Назначение удорожает переделку |
| Предсуществующий дефект | Pre-Existing Defect | `PRE_EXISTING_DEFECT` | фиксация | Фото чужого дефекта со сверкой с исходным снимком |
| Повреждение смежниками | Third-Party Damage | `THIRD_PARTY_DAMAGE` | причина | Переводится в `CLIENT_RECOVERY` |
| Восстановление за счёт клиента | Client Recovery | `CLIENT_RECOVERY` | строка счёта | Оплачивается клиентом; монтажник не штрафуется |
| Блокировка смежниками | Blocked By Trade | `BLOCKED_BY_TRADE` | статус | `Zero Unpaid Idle`: переключение на резервные задачи, предложение сдвига в календаре `PENDING_APPROVAL` |
| Резервная задача | Backlog Task | `backlog_eligible` | `boolean` (`field_tasks`) | Задача берётся из резерва при `BLOCKED_BY_TRADE` |
| Журнал полевых помех | Project Friction Events | `project_friction_events` | таблица `Node 2` | Первая ступень накопителя помех (`SILENT_LEDGER_TAG`): фиксирует `event_started_at`, `evidence_captured_at`, `evidence_sla_met` против `realtime_evidence_sla_minutes` |
| Кандидат на претензию VO / EOT | Claim Candidate | `claim_candidates` / `CLAIM_CANDIDATE` | таблица `Node 2` / `DECISION_SIGNAL` | Вторая ступень фильтра (`'VARIATION_ORDER'`, `'EXTENSION_OF_TIME'`, `'COMBINED_VO_EOT'`): создаётся при разовой блокировке `>= claim_single_block_minutes_tenths`, `is_critical_path = TRUE` или кумулятивном трении `>= claim_cumulative_window_minutes_tenths` |
| SLA оперативного фото-доказательства | Real-Time Evidence SLA | `realtime_evidence_sla_minutes` | `integer` (мин, `Rules Engine`) | Максимальный интервал между `event_started_at` и `evidence_captured_at` для `evidence_sla_met = TRUE` |
| Пакт двусторонней передачи участка | Task Handover Pacts | `task_handover_pacts` | таблица `Node 2` | Передача участка между двумя личными смартфонами (push/realtime или офлайн QR / 6-символьный токен): передающий подтверждает «Передаю участок — моя часть сделана по правилам» (`outgoing_confirmed_at`) |
| Приёмка участка сразу на доверии | Trust Fast-Track Handover | `TRUST_FAST_TRACK` | режим `task_handover_pacts` | «Принять сразу на доверии» (`incoming_confirmed_at`): без осмотра, возможный общий недочёт на вехе делится пропорционально объёму по `task_crew_splits`, событие пишется в аналитику парного доверия `P5` |
| Входное окно осмотра участка | Incoming Inspection Window | `INCOMING_INSPECTION_WINDOW` | режим `task_handover_pacts` | «Сначала проверить (20 мин)»: открывает окно `handover_inspection_window_minutes` для фотофиксации чужих замечаний (доступно сразу без ожидания, если передающий уже вне объекта/недоступен) |
| Перерасход на переделку | Rework Cost Overrun | `rework_cost_overrun` | `bigint` | Прямые потери; нетто после удержания |
| Переплата за грейд | Grade Mismatch Cost | `grade_mismatch_cost` | `bigint` | Потеря при выполнении простой задачи дорогим специалистом |
| Отклонение стоимости | Cost Variance | `variance_cents` | `bigint` | Любые причины; факт − план после изменений; в аналитике |
| Список проваленных пунктов | Failed Checklist Item | `failed_checklist_item` | `text` | Структурированная причина брака; идёт в аналитику |

---

## 7. Замер, зрелость норм и контур `SHADOW_RUN`

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Статус зрелости нормы | Norm Maturity Status | `norm_maturity_status` | enum (`00_MASTER_CONTEXT` §4.3) | На позициях каталога/сборках, строках `[CTR-02]` и задачах `[CTR-01]`: `'SHADOW_RUN'` (по умолчанию) или `'LIVE_VALIDATED'` |
| Теневая обкатка нормы | Shadow Run | `SHADOW_RUN` | значение `norm_maturity_status` | Назначается строго `HIGH_TRUST_BENCHMARK`; плановая норма скрыта в `WORKER_VIEW`; часы оплачиваются по гарантированной базе $B_{m,\text{shadow}}$ без каннибализации live-бонуса и не входят в `PIP` |
| Проверенная боевая норма | Live Validated | `LIVE_VALIDATED` | значение `norm_maturity_status` | Утверждается `DIRECTOR` строго перспективно (ноль ретроактивных пересчётов); участвует в сдельной формуле $\max(B_{m,\text{live}}, P_{m,\text{live},\text{avail}})$ |
| Наблюдения обкатки норм | Shadow-Run Observations | `shadow_run_observations` | таблица `Node 3` | Журнал фактических замеров и выработки по задачам `'SHADOW_RUN'` для принятия `DIRECTOR` решения о переводе нормы в `'LIVE_VALIDATED'` |
| Согласованный таймер-замер | Norm Benchmark Session | `norm_benchmark_sessions` | таблица | `Start / Pause / Stop` на конкретном узле по предварительной договорённости директора и рабочего |
| Согласовал директор | Agreed By Director | `agreed_by_director_id` | `uuid` | Обязателен; плюс подтверждение рабочего |
| Подтверждение рабочего | Worker Confirmation | `worker_confirmed_at` | `timestamptz` | Без него сессия не стартует |
| Сверка ручных норм | Seeded Norm Validation | `seeded_norm_validation` | режим | Период обкатки норм |
| Маскировка норм | Mask Norms In Field App | `mask_norms_in_field_app` | `boolean` | При `TRUE` в `WORKER_VIEW` скрыты и `€`, и плановые `norm_minutes` |
| Сквозная аналитика | End-to-End Analytics | `end_to_end_analytics` | витрины | `5` срезов (`03`) |
| Эталон бригады | Benchmark Norm | `benchmark_norm_minutes_tenths` | `integer` (десятые доли минуты) | Результат согласованного замера |

---

## 8. Офлайн-синхронизация и медиа

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Конверт офлайн-мутаций | Offline Mutation Envelope v1 | `rpc_v1_sync_field_mutations` | RPC / JSON-контракт | Пакет `<= 20` мутаций с `UUIDv7` и `row_version` |
| Синхронизация полевых мутаций | Sync Field Mutations RPC | `rpc_v1_sync_field_mutations` | RPC | Идемпотентна |
| Применено | Applied | `APPLIED` | результат | Мутация выполнена |
| Конфликт в очереди | Conflict Queued | `CONFLICT_QUEUED` | результат | Требует разрешения человеком |
| Отклонено | Rejected | `REJECTED` | результат | Нарушение правил |
| Уже применено | Already Applied | `ALREADY_APPLIED` | результат | Повтор идемпотентной мутации |
| Есть конфликт | Has Sync Conflict | `has_sync_conflict` | `boolean` | Флаг на записи |
| Медиа ожидает | Deferred Media Pending | `DEFERRED_MEDIA_PENDING` | результат | Мутация принята, файл ещё загружается |
| Требуется обновление | Upgrade Required | `UPGRADE_REQUIRED` | результат | Версия клиента устарела |
| Версия строки | Row Version | `row_version` | `bigint` | Оптимистичная конкуренция |
| Идентификатор | UUID v7 | `public.gen_uuid_v7()` | функция | Генератор первичных ключей |
| Режим полевой сессии BYOD PWA | Field Session Mode | `field_session_mode` | enum (`Node 2`) | `'BYOD_PERSONAL_PWA'`, `'BORROWED_DEVICE_SESSION'`, `'BENCH_DRAWING_VIEWER'` |
| Личная сессия смартфона сотрудника | BYOD Personal PWA Session | `BYOD_PERSONAL_PWA` | значение `field_session_mode` | Основной стандарт (`Android Chrome` / `iOS Safari`): разовый вход `Google Workspace SSO` / magic link + опциональный `WebAuthn / Passkey` без повторных PIN-запросов в работе; вкладка `Мои начисления` (`My Pay`) закрыта 1-тап шторкой `•••• €` |
| Временная сессия на чужом телефоне | Borrowed Device Session | `BORROWED_DEVICE_SESSION` | значение `field_session_mode` | Эфемерная сессия резервного смартфона: вкладка и эндпоинты `Мои начисления` (`My Pay`) полностью исключены из области сессии |
| Планшет просмотра чертежей на верстаке | Bench Drawing Viewer | `BENCH_DRAWING_VIEWER` | значение `field_session_mode` | Опциональный read-only режим просмотра планов этажей, Z-высот и `Node X-Ray` без персональных и зарплатных данных |
| Сохранённый контекст съёмки в IndexedDB | Pending Photo Context | `pending_photo_context` | хранилище `IndexedDB` | Синхронно записывается перед вызовом нативной камеры (`capture="environment"`): маршрут, `node_id`/`checklist_item_id`, черновик ответов, штамп времени и `ON_SHIFT` GPS для восстановления при выгрузке вкладки ОС из-за нехватки RAM |
| Минимальный порог разрешения кадра | Minimum Photo Resolution Floor | `MIN_PHOTO_RESOLUTION_FLOOR` | константа `1280x720` | Кадры ниже `1280x720` отклоняются; рабочая съёмка идёт нативной камерой смартфона (`0.5x`-capable) с клиентским ресайзом длинной стороны до `2048–2560 px` (`WebP / JPEG` `0.80–0.82`) |
| Статус свежести кадра | Capture Freshness Status | `capture_freshness_status` | enum (`Node 2`) | `'CAPTURE_FRESH_VERIFIED'` или `'LATE_GALLERY_UPLOAD'` (проверяется по доресайзному `EXIF DateTimeOriginal` внутри активной смены `ON_SHIFT`) |
| Подтверждённый свежий кадр смены | Capture Fresh Verified | `CAPTURE_FRESH_VERIFIED` | значение `capture_freshness_status` | Мгновенный кадр камеры или подвальный снимок нативной камеры телефона, снятый в активной смене `ON_SHIFT` в пределах `fresh_gallery_window_minutes` |
| Просроченная загрузка из галереи | Late Gallery Upload | `LATE_GALLERY_UPLOAD` | значение `capture_freshness_status` | Кадр старше `fresh_gallery_window_minutes` или без `EXIF DateTimeOriginal`; блокируется (`HARD_BLOCK`) на точках невозврата без явного override `SUPERVISOR` |
| Окно свежего подвального кадра | Fresh Gallery Window Minutes | `fresh_gallery_window_minutes` | `integer` (мин, `Rules Engine`) | Допустимый возраст `EXIF DateTimeOriginal` внутри активной смены `ON_SHIFT` при отсутствии сети/перезагрузке вкладки (например, `15` мин) |
| Метка метаданных кадра | Capture Metadata Flag | `VERIFIED`, `NO_EXIF`, `OUT_OF_GEOFENCE` | enum | Геолокация берётся из `navigator.geolocation` в момент съёмки (`ON_SHIFT`) и подписывается в конверте; OS-очистка `EXIF GPS` на iOS/Android не даёт ложный `NO_EXIF` при валидных координатах конверта |
| Резюмируемая загрузка | TUS Upload | `TUS` | протокол | `max_concurrent_tus = 1`; `sha256_checksum`; сразу после подтверждения `r2_uploaded_at` бинарный блоб удаляется из локального `IndexedDB` смартфона |
| Подтверждение загрузки в R2 | R2 Uploaded At | `r2_uploaded_at` | `timestamptz` | Серверное подтверждение приёма объекта в `Cloudflare R2`; триггер немедленной очистки бинарного блоба из `IndexedDB` |
| Контрольная сумма | SHA-256 Checksum | `sha256_checksum` | `text` | Проверяется на каждом этапе |
| Объектное хранилище | Cloudflare R2 Object | `org/{org_id}/...` | ключ | Раскладка ключей по организации |
| Верификация на NAS | NAS Verified At | `nas_verified_at` | `timestamptz` | Проставляется после проверки `SHA-256` на `Synology NAS` |
| Медиа-ассет задачи | Task Media Asset | `task_media_assets` | таблица | Состояние файла и его проверка |
| Очередь офлайн | Offline Queue | `offline_mutation_log` | таблица | Журнал мутаций на сервере |
