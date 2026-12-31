# 00_GLOSSARY_CODE_KEYS — Словарь канонических `code_key` (Слой L0)

> **Формат записи:** `Русский термин | English term | code_key | Тип / единица | Операционное правило`.
> Все `code_key` — латиница `UPPER_SNAKE` (значения перечислений) или `lower_snake` (поля и таблицы). Любой новый `code_key` сначала вносится сюда (Single-Home Rule), затем используется в `01`..`05`, DDL и коде.
> Денежные поля — `bigint` в центах (`*_cents`), доли — `integer` в базисных пунктах (`*_bps`, `10000 bps = 100 %`), нормы времени — `integer` в десятых долях минуты (`*_tenths`, `60 min = 600 tenths`) `[INV-01]`.

---

## 1. Архитектура, проект и 6 этапов монтажа

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Проект | Project | `project_id` | `uuid` | `1 project = 1 route graph = 1 estimate = 1 budget (0. Materials + 7 pockets)` |
| Группа альтернатив | Project Group | `project_group_id` | `uuid` | Общий ключ клонов `Classic` и `Hybrid KNX / DALI`; подписание одного проекта группы переводит остальные в `SIGNING_LOCKED` |
| Клонирование проекта | Clone Project | `clone_project` | операция | Полная копия проекта + общий `project_group_id`; далее `Purge Domain Containment & Wiring` и пакетная конверсия узлов |
| Очистка трасс и жил домена | Purge Domain Containment & Wiring | `purge_domain_containment` | операция | Удаляет кабели и жилы выбранных доменов; геометрия общих лотков сохраняется; пересчитывает $C_g$ и диагностику лотков |
| Блокировка подписания | Signing Lock | `SIGNING_LOCKED` | значение `status` | Присваивается альтернативам при подписании договора по одному проекту группы |
| Бизнес-узел | Business Node | `Node 1`..`Node 5` | идентификатор | `Node 1` Engineering & Quoting; `Node 2` Field Execution PWA; `Node 3` Motivation & 7-Pocket Ledger; `Node 4` Procurement & Accounting; `Node 5` HR & Assets |
| Движок правил | Rules Engine | `rules_versions` | таблица | Версионированные тарифы и пороги; активная версия неизменяема `[INV-03]` |
| Слепок контракта | Contract Snapshot | `snapshot_schema_version` | `integer` | Обязательное поле каждого межузлового слепка `[CTR-01]`..`[CTR-08]` |
| Шина общего графа | Two-Pass Shared Graph Bus | `two_pass_graph_bus` | архитектура | Pass 1 — `ResourceClaim`; Pass 2 — `Unified Graph Solver` `[INV-07]` |
| Заявка на ресурс | Resource Claim | `resource_claim` | таблица / тип | Единственный выход вкладки домена в Pass 1 |
| Единый решатель графа | Unified Graph Solver | `unified_graph_solver` | алгоритм | Прокладывает трассы по `Trays + Risers + Conduits`, добавляет `EXT_RING_10MM`, проверяет заполнение, `Divider`, $C_g$, изоляцию нулей `RCBO`, строит BOM |
| Этап 1: коробки | Stage 1 — Boxes | `STAGE_1_BOXES` | значение этапа | Разметка, штробы под посты, установка наборных подрозетников и корпусов по лазеру; холд до проверки лазером после штукатурки |
| Этап 2: трассы | Stage 2 — Containment | `STAGE_2_CONTAINMENT` | значение этапа | Красная гофра (пол/стяжка), синяя гофра (потолок), `Cable Trays`, `Trunking`, гильзы стояков, сверление `<= 32 mm`; холд до приёмки перед стяжкой/зашивкой |
| Этап 3: кабели | Stage 3 — Cabling | `STAGE_3_CABLING` | значение этапа | Протяжка силовых, слаботочных и шинных кабелей по графу, маркировка концов; холд до прозвонки |
| Этап 4: щиты | Stage 4 — DB & Enclosures | `STAGE_4_DB_ENCLOSURES` | значение этапа | Сборка, обжим, расключение, маркировка щитов `DB`, шкафов `LED Drivers`, `LOCAL_ENCLOSURE`; холд до инженерной приёмки |
| Этап 5: чистовой монтаж | Stage 5 — Second Fix | `STAGE_5_SECOND_FIX` | значение этапа | Механизмы, рамки, светильники, LED-ленты, подключение приборов |
| Этап 6: испытания | Stage 6 — Testing & EAC | `STAGE_6_TESTING_EAC` | значение этапа | `Dead / Live Tests` по `CY_BS7671`, адресация `DALI` / `KNX` / `Shelly`, пакет протоколов `EAC` |
| Категория работ | Work Category | `work_category` | enum = 6 этапов | Ключ изоляции подкармана `2. Motivation` |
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
| Счётчик модулей | Total Modular Gangs / Accessories | `total_modular_gangs` | `integer` (шт.) | Живой счётчик шапки КП `Total Modular Gangs / Accessories: N pcs`; при дополнительной трудоёмкости — ручная строка `FIELD_LABOR` |
| Ручная строка труда | Manual Field Labor Line | `FIELD_LABOR` (ручная строка) | строка сметы | Применяется для компенсации повышенной трудоёмкости модульных механизмов |
| Рамка/пост | Switch Post | `SWITCH_POST` | `PlanNode.kind` | Группа `1..4` коробок в рамке |
| Локальный бокс | Local Enclosure | `LOCAL_ENCLOSURE` | `PlanNode.kind` | Универсальный мини-щит с DIN-рейкой или клеммником в любой точке плана |
| Нормативный модуль | Normative Module | `cy_bs7671.ts` | файл кода | Типизированные таблицы токов, просадки, $C_a$, $C_g$, заполнения труб; PDF стандарта в Git не хранится |
| Карточка расшифровки | Explain Calculation | `explain_calculation` | UI-контракт | Пошаговая расшифровка расчёта каждой цепи со ссылками на строки таблиц |
| Рентген узла | Node X-Ray | `node_xray` | UI-режим | Подсветка труб узла, список протяжки и SVG-схема клемм `Wago 221` |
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
| Оставлено на месте | Abandoned In Place | `ABANDONED_IN_PLACE` | значение | Сохраняет принятые и оплаченные ранние этапы в истории и ФОТ; блокирует последующие этапы; немедленно удаляет брошенные жилы из списков протяжки общих транзитных труб |
| Список протяжки | Conduit Pull List | `conduit_pull_items` | таблица | Живой список жил по трубе; статусы `PLANNED`, `PULLED`, `VERIFIED` |
| Статус протяжки | Pull Status | `PLANNED`, `PULLED`, `VERIFIED` | enum | `VERIFIED` ставит приёмка |
| Переполнение лотка | Tray Overflow | `TRAY_OVERFLOW` | alert (блокирующий) | Заполнение лотка выше `tray_fill_max_bps` |
| Лоток недозагружен | Tray Underutilized | `TRAY_UNDERUTILIZED` | alert (предупреждение) | Заполнение ниже `tray_underutilized_bps`; предложение уменьшить типоразмер |
| Пустой отвод лотка | Empty Tray Spur | `EMPTY_TRAY_SPUR` | alert (предупреждение) | Участок лотка без единой жилы после `Purge Domain` или `ABANDONED_IN_PLACE` |
| Точка схода | Drop Node | `drop_nodes` | таблица | Выход кабеля из общего носителя в конечную трубу |
| Перегородка | Divider | `divider_required` | `boolean` | Требуется при совмещении `Band I` (силовые) и `Band II` (слаботочные) в одном носителе |
| Диапазон напряжений | Voltage Band | `BAND_I`, `BAND_II` | enum | Раздельная укладка силовых и слаботочных цепей |
| Групповой коэффициент | Grouping Factor | `c_g_bps` | `integer` (bps) | $C_g$ из `cy_bs7671.ts` по числу нагруженных цепей в носителе |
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
| Слишком много поворотов | Too Many Bends | `TOO_MANY_BENDS` | alert | Более двух поворотов `90°` на длинном участке без протяжной коробки |
| Запас хвостов длины | Tail Length | `tail_lengths_m` | `numeric` (м) | `DB` `1.50`, шкаф LED `0.50`, подрозетник/изолятор `0.30`, светильник/мотор/лента `0.40` |
| Инженерная длина | Engineering Length | `l_eng_m` | `numeric` (м) | $L_{eng}=L_{raw}\times1.05$; для просадки напряжения и экспорта `ETEK` |
| Закупочная длина | BOM Length | `l_bom_m` | `numeric` (м) | $L_{bom}=L_{raw}\times1.12$ для кабеля, $\times1.10$ для труб; `CEIL` до бухты `100 m` |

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
| Исполнитель отверстия | Opening Executor | `executed_by` | enum | `BUILDER_BWIC` (по умолчанию) или `DK_INHOUSE` |
| Работы строителей | Builder's Work (BWIC) | `BUILDER_BWIC` | значение | `0.00 €` в смете; формирует `Builders-Work Schedule` |
| Наше сверление | In-House Drilling | `DK_INHOUSE` | значение | Платный SKU бетон/кирпич; допустимо строго при `diameter_mm <= 32` |
| Диаметр отверстия | Opening Diameter | `diameter_mm` | `integer` (мм) | Ограничение `<= 32` для `DK_INHOUSE` |
| Отверстие готово | Builder Hole Ready | `BUILDER_HOLE_READY` | полевой статус | Подтверждение готовности отверстия строителями |
| Задание строителям | Builders-Work Schedule | `builder_work_items` | таблица / выгрузка | Генерируется для отверстий `BUILDER_BWIC` |
| Рекуператор настенный | Wall HRV | `WALL_HRV` | `PlanNode.kind` | Связь `1:1` с `Openings & BWIC`; RF-синхронизация пары без межблочной трубы |
| Вентилятор санузла | WC Extractor Fan | `WC_EXTRACTOR_FAN` | `PlanNode.kind` | Клавиша перманентного питания `L_perm` в жилых домах; DIN-таймер в офисах |
| Клавиша перманентного питания | Permanent Live Key | `L_perm`, `LP-FAN` | код жилы | `LP-FAN` — метка жилы клавиши вентилятора санузла |
| Локальный изолятор | Local Isolator | `FCU_3A_SW`, `FCU_13A_SW`, `DP_20A`, `DP_32A`, `DP_45A` | enum | Обязателен на каждый стационарный прибор независимо от донора питания по `BS 7671` |
| Драйвер LED | LED Driver | `led_drivers` | таблица | Единая таблица; `kind = STRIP_ZONE` или `STAIRCASE_UNIT`; драйвер всегда на одном этаже с лентой |
| Зона ленты | Strip Zone | `STRIP_ZONE` | значение `kind` | Обычная LED-лента |
| Узел лестницы | Staircase Unit | `STAIRCASE_UNIT` | значение `kind` | Привязан к нижнему стартовому этажу; поштучных пинов ступеней нет |
| Число ступеней | Step Count | `step_count` | `integer` | Параметр карточки `Staircase Unit` |
| Запас драйвера | Driver Headroom | `headroom_bps` | `integer` (bps) | `2500` (`+25 %`) |
| Двусторонняя запитка | Double-Ended Feed | `double_ended_feed_required` | `boolean` | Требуется при длине куска ленты `> 5.0 m` на `24 V` (`3.0 m` на `12 V`, `10.0 m` на `48 V`) |
| Просадка DC | DC Voltage Drop | `delta_v_dc_mv` | `integer` (мВ) | $\Delta V_{DC}=\frac{2 L I \rho}{S}$; сечение DC подбирается автоматически |
| Шина DALI | DALI Bus | `DALI_BUS` | категория трубы | IEC 62386; `<= 64` адресов, `<= 250 mA`, `<= 2 V` |
| Шина KNX | KNX TP Bus | `SELV_KNX` | категория трубы | `2x2x0.8 mm`, без колец, `<= 64` устройств, `350 / 700 / 1000 m` |
| Реле Shelly | Smart Relay | `SHELLY_PLUS_2PM`, `SHELLY_PRO_2PM` | SKU | `Plus 2PM` для DIN требует отдельный SKU кронштейна |
| Кронштейн DIN | DIN Rail Mount Bracket | `DIN_RAIL_BRACKET_SHELLY_PLUS` | SKU | Закупается отдельно к `Shelly Plus 2PM` |

---

## 4. Роли и грейды

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Ученик | Apprentice | `Apr` | роль / грейд | Под надзором; `learning_incentive_eligible = TRUE`; `PIECEWORK_WITH_BASE_FLOOR` |
| Помощник электромонтажника | Electrical Mate | `EM` | роль / грейд | Работает в паре с `paired_lead_id` (`E` или `AE`) |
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
| Живая сессия | Session Is Live | `auth_guard.session_is_live()` | функция | Проверяет kill-switch |
| Допуск к этапу | Stage Admission | `stage_admission_rules` | таблица | Матрица грейд × этап |
| Мягкое предупреждение | Soft Warning | `SOFT_WARNING` | `gating_mode` | Предупреждает о недопуске, не блокирует |
| Жёсткий шлюз | Hard Gate | `HARD_GATE` | `gating_mode` | Блокирует назначение без допуска |
| Лицензия | License | `employee_licenses` | таблица | Учёт лицензий `ETEK` / `EAC` и сроков |
| Проекция директора | Director View | `DIRECTOR_VIEW` | проекция | Все карманы, цены, ставки, маржа |
| Проекция клиента | Client View | `CLIENT_VIEW` | проекция | Клиентские цены, `40/40/20`, утверждённые `extra_work` |
| Инженерная проекция | Engineering View | `ENGINEERING_VIEW` | проекция | Объёмы, нормы, чек-листы; ноль `*_cents` |
| Проекция рабочего | Worker View | `WORKER_VIEW` | проекция | Задачи, комнаты, `Контур А`; нормы и `€` скрыты при `mask_norms_in_field_app = TRUE` |
| Расчётные ставки | Employer Burden | `employer_burden_bps` | `integer` (bps) | Взносы работодателя Кипра; пополняет `4. Taxes` |
| Эскалация эффективности | Performance Escalation | `performance_escalation` | процесс | `Human-in-the-Loop`: сверка норм → `PIP` `1` месяц → `grade_downgrade` или расторжение |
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
| Мотивация | Motivation | `P2_MOTIVATION` | карман `2. Motivation` | Сдельная надбавка; изолирована по `work_category` |
| Буфер и переделки | Buffer / AWP | `P3_BUFFER_AWP` | карман `3. Buffer / AWP` | `unrecovered_loss`, `calibration_buffer`, `UNCOMMUNICATED_CHANGE`, источник `eop_bonus` |
| Налоги | Taxes | `P4_TAXES` | карман `4. Taxes` | Взносы работодателя поверх выплат труда |
| Инженерия и надзор | Engineering & Supervision | `P5_ENG_SUPERVISION` | карман `5.` | Часы и бонусы `ESTIMATOR` / `SUPERVISOR` / `EE` |
| Накладные | Company Expenses | `P6_COMPANY_EXPENSES` | карман `6.` | Накладные компании; предпродажные часы `ESTIMATOR` |
| Маржа | Margin | `P7_MARGIN` | карман `7.` | Остаток; принимает отклонения и невыплаченные остатки |
| Нормо-минуты (десятые) | Norm Minutes Tenths | `norm_minutes_tenths` | `integer` | `60 min = 600 tenths`; хранится в целых десятых |
| Стартовая норма | Seeded Norm | `seeded_norm_minutes` | `integer` (десятые) | Норма, заданная директором вручную; проверяется `norm_benchmark_sessions` |
| Цена нормо-часа | Standard Hour Rate | `standard_hour_rate_cents` | `bigint` (центы) | Из `Rules Engine`; для `v1.0` — `2000` |
| Коэффициент условий | Conditions Multiplier | `conditions_bps` | `integer` (bps) | $K_{conditions}$; `10000` = `1.0` |
| Формула оплаты | Piecework with Base Floor | `PIECEWORK_WITH_BASE_FLOOR` | `pay_mode` | $\max(B_{worked},P_{piece})$ за месяц; база не урезается |
| Оплата ИТР | Hourly Plus Quality Bonus | `HOURLY_PLUS_QUALITY_BONUS` | `pay_mode` | Часы + бонус качества |
| База за часы | Base Worked | `base_worked_cents` | `bigint` | $B_{worked}=\sum\operatorname{rnd}(B_{day}\cdot H_{min},480)$ |
| Сдельная стоимость | Piece Pay | `piece_cents` | `bigint` | $P_{piece}$ по принятым нормам, `crew_splits`, $K_{conditions}$ |
| Базовая дневная ставка | Base Daily Rate | `base_daily_rate_cents` | `bigint` | За `8` часов, из `employee_comp_profiles` |
| Доля в командной задаче | Crew Splits | `crew_splits` / `split_bps` | `integer` (bps) | Сумма долей неделимой задачи `= 10000` |
| Коэффициент участия | Contribution Factor | `contribution_factor` | значение `crew_splits` | Распределение `norm_minutes` на неделимых командных задачах |
| Холд бонуса | Escrow Hold | `escrow_hold_bps` | `integer` (bps) | `0..10000`; надбавка в `HELD` до `Контур Б` |
| Доступно к выплате | Available | `AVAILABLE` | корзина | Подлежит выплате ближайшим расчётом |
| В холде | Held | `HELD` | корзина | Ждёт вехи `Контур Б` |
| Бонусный долг | Bonus Debt | `bonus_debt` / `DEBT` | корзина | Живёт только в бонусном суб-леджере; потолок гашения `5000 bps` |
| Потолок гашения | Debt Recovery Cap | `debt_recovery_cap_bps` | `integer` (bps) | `5000` |
| Непокрытая потеря | Unrecovered Loss | `unrecovered_loss` | `bigint` | Списание остатка долга при увольнении в `3. Buffer / AWP` |
| Бонус без брака | Zero-Defect Bonus | `zero_defect_bonus` | `bigint` | `500 bps` от стоимости узла при серии `>= 10` узлов без `REWORK` |
| Бонус наставника | Mentorship Bonus | `mentorship_bonus` | `feature_flag = OFF` | При `OFF` — ноль центов, записей нет |
| Финальный бонус проекта | End-of-Project Bonus | `eop_bonus` | `bigint` | Условие: `(Actual Base + Actual Bonuses) <= (Planned BWP + Planned Motivation)` и `Buffer > 0` |
| Сверхурочные | Overtime | `overtime_multiplier_bps` | `integer` (bps) | `15000` (`1.5x`) включает только `DIRECTOR` вручную |
| Расчётный период | Payroll Run | `payroll_runs` | таблица | Один календарный месяц; режимы `SHADOW`, `LIVE` |
| Режим тени | Shadow Mode | `SHADOW` | `payroll_mode` | Расчёт без выплаты; обязательный первый месяц |
| Боевой режим | Live Mode | `LIVE` | `payroll_mode` | Реальная выплата |
| Леджер | Ledger Transactions | `ledger_transactions` | таблица | Append-only; корзины `AVAILABLE`/`HELD`/`DEBT` |
| Разрешение удержания | Pending Approval | `PENDING_APPROVAL` | статус | Любое удержание, премия, кадровое решение — только после подтверждения человеком `[INV-06]` |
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
| Распознавание накладных | SparkReceipt | `SparkReceipt` | интеграция | OCR/CSV; результат — `PENDING_APPROVAL` |
| Пакет экспорта | Accounting Export Batch | `export_batch_id` | `uuid` | Идемпотентный экспорт в `QuickBooks` / `CyBooks` |
| Хэш экспорта | External Accounting Hash | `external_accounting_hash` | `text` (`SHA-256`) | Защита от повторной выгрузки |

---

## 6. Чек-листы, QA, переделки, отклонения

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Контур А | Contour A: Definition of Done Checklist | `dod_checklist` | чек-лист | `3–5` пунктов самопроверки; пункт №`1` всегда «Проверены актуальные изменения чертежа и привязка на месте: мебель, высоты, проёмы»; ключевые пункты требуют фото/видео |
| Контур Б | Contour B: Milestone & Testing Gate Checklist | `milestone_checklist` | чек-лист | Инженерная приёмка этапа для `SUPERVISOR` / `EE`; закрытие снимает `escrow_hold` |
| Видео-шлюз Dead Test | Dead Test Gate | `DEAD_TEST` | блокирующий шлюз | Видео и показания прибора |
| Видео-шлюз тёплого пола до стяжки | UFH Pre-Screed Gate | `UFH_PRE_SCREED` | блокирующий шлюз | Измерения до заливки |
| Видео-шлюз тёплого пола после стяжки | UFH Post-Screed Gate | `UFH_POST_SCREED` | блокирующий шлюз | Измерения после заливки |
| Проверка лазером | Laser Check | `LASER_CHECK` | шлюз | После штукатурки (`STAGE_1_BOXES`) |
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
| Резервная задача | Backlog Task | `backlog_task` | задача | Берётся при `BLOCKED_BY_TRADE` |
| Перерасход на переделку | Rework Cost Overrun | `rework_cost_overrun` | `bigint` | Прямые потери; нетто после удержания |
| Переплата за грейд | Grade Mismatch Cost | `grade_mismatch_cost` | `bigint` | Потеря при выполнении простой задачи дорогим специалистом |
| Отклонение стоимости задачи | Task Cost Variance | `task_cost_variance` | `bigint` | Любые причины; в аналитике |
| Список проваленных пунктов | Failed Checklist Item | `failed_checklist_item` | `text` | Структурированная причина брака; идёт в аналитику |

---

## 7. Замер и калибровка норм

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Согласованный таймер-замер | Norm Benchmark Session | `norm_benchmark_sessions` | таблица | `Start / Pause / Stop` на конкретном узле по предварительной договорённости директора и рабочего |
| Согласовал директор | Agreed By Director | `agreed_by_director_id` | `uuid` | Обязателен; плюс подтверждение рабочего |
| Подтверждение рабочего | Worker Confirmation | `worker_confirmed_at` | `timestamptz` | Без него сессия не стартует |
| Сверка ручных норм | Seeded Norm Validation | `seeded_norm_validation` | режим | Период обкатки норм |
| Маскировка норм | Mask Norms In Field App | `mask_norms_in_field_app` | `boolean` | При `TRUE` в `WORKER_VIEW` скрыты и `€`, и плановые `norm_minutes` |
| Сквозная аналитика | End-to-End Analytics | `end_to_end_analytics` | витрины | `5` срезов (`03`) |
| Эталон бригады | Benchmark Norm | `benchmark_norm_minutes` | `integer` (десятые) | Результат согласованного замера |

---

## 8. Офлайн-синхронизация и медиа

| Русский термин | English term | `code_key` | Тип / единица | Операционное правило |
| :--- | :--- | :--- | :--- | :--- |
| Конверт офлайн-мутаций | Offline Mutation Envelope v1 | `offline_mutation_envelope_v1` | JSON-контракт | Пакет `<= 20` мутаций с `UUIDv7` и `row_version` |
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
| Встроенная камера | In-App Camera | `camera_720p` | профиль | `720p`; галерея запрещена |
| Запрет галереи | Gallery Upload Allowed | `gallery_upload_allowed` | `boolean = FALSE` | Загрузка из галереи отключена |
| Метка метаданных кадра | Capture Metadata Flag | `VERIFIED`, `NO_EXIF`, `OUT_OF_GEOFENCE` | enum | Метка при съёмке; `OUT_OF_GEOFENCE` предупреждает `SUPERVISOR` |
| Резюмируемая загрузка | TUS Upload | `TUS` | протокол | `max_concurrent_tus = 1`; `sha256_checksum` |
| Контрольная сумма | SHA-256 Checksum | `sha256_checksum` | `text` | Проверяется на каждом этапе |
| Объектное хранилище | Cloudflare R2 Object | `org/{org_id}/...` | ключ | Раскладка ключей по организации |
| Верификация на NAS | NAS Verified At | `nas_verified_at` | `timestamptz` | Проставляется после проверки `SHA-256` на `Synology NAS` |
| Медиа-ассет задачи | Task Media Asset | `task_media_assets` | таблица | Состояние файла и его проверка |
| Очередь офлайн | Offline Queue | `offline_mutation_log` | таблица | Журнал мутаций на сервере |
