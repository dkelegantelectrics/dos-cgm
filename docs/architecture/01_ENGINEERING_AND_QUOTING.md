# 01_ENGINEERING_AND_QUOTING — Узел 1: Engineering & Quoting

> **Статус:** канонический источник правды `Node 1` (`1. Engineering & Quoting`) платформы `DOS:CGM` `v1.0`.
> **Профиль:** `CY_BS7671` / `EAC`, `trade_pack = 'electrical_cy'`, владелец — `DK Elegant Electrics Ltd`.
> **Применимые инварианты:** `[INV-01]` (целочисленный детерминизм), `[INV-03]` (Historical Freeze), `[INV-04]` (финансовая изоляция), `[INV-06]` (Zero-AI, `PENDING_APPROVAL`), `[INV-07]` (`Two-Pass Shared Graph Bus`), `[INV-08]` (`cost_class`), `[INV-09]` (токены) — определения в `00_MASTER_CONTEXT.md`, здесь не копируются.
> **Формат:** русское пояснение + точные английские термины и `code_key`. Ключи тревог — `UPPER_SNAKE`; уровни: `INFO`, `WARNING`, `ERROR` (`ERROR` блокирует утверждение версии сметы).
> **Единицы:** длины — целые миллиметры (`*_mm`), деньги — `BigInt` `*_cents`, коэффициенты — `*_bps` (`10000 bps = 1.00`), нормы — `norm_minutes_tenths`. Десятичные значения в тексте (`1.05`, `2.5 mm²`) — человекочитаемая запись; в коде и БД они хранятся целыми.

## Оглавление

| № | Раздел |
| :--- | :--- |
| 1 | Единый однофазный рабочий процесс — PDF-план, `Clone Project`, `Saved Presets`, формулы длин |
| 2 | Каталог, 6 этапов, отмена и коммерческая прозрачность |
| 3 | Коробки, высоты, отметки |
| 4 | Домен 1 — `Building & Backbone` |
| 5 | Домен 2 — `Lighting & Shading` |
| 6 | Домен 3 — `Power & Mechanical` |
| 7 | Домен 4 — `Smart & Bus`: `Smart Relays (Shelly)`, `DALI Bus`, `KNX Bus`, гибридные профили, `LOCAL_ENCLOSURE` |
| 8 | Домен 5 — `ELV / Network`: `IT & Wi-Fi`, `CCTV & Access`, `Coax / TV` |
| 9 | Домен 6 — `Estimate & Output`: `Compiled BOM & 7 Pockets`, `Client & Field Sheets` |
| 10 | Интерактивный «Рентген узла» (`Node X-Ray`) |
| 11 | `Two-Pass Shared Graph Bus` — формальная архитектура |
| 12 | Нормативный модуль `cy_bs7671.ts` и `Explain Calculation` |
| 13 | Доменные TypeScript-интерфейсы |
| 14 | PostgreSQL DDL `Node 1` и матрица `RLS` |

---

## 1. Единый однофазный рабочий процесс — PDF-план

### 1.1. Принцип

Каждая смета строится **одним** проходом на откалиброванном PDF-плане этажа и сразу содержит полную 2.5D-укладку труб (`containment`) и граф жил (`conductor graph`). Режима «смета без PDF» и режима «смета без труб» не существует; любой проект в статусе `DRAFT` уже имеет граф, который пересчитывается `Unified Graph Solver` (разд. 11) после каждого изменения.

```
1 project = 1 route graph = 1 estimate = 1 budget (0. Materials + 7 operational pockets)
```

| Следствие инварианта | Правило |
| :--- | :--- |
| Одна смета на проект | У `projects` ровно один действующий `quotes` и цепочка `quote_versions`; несколько вариантов внутри проекта запрещены |
| Один граф на проект | Таблицы `plan_nodes`, `conduit_edges`, `conduit_wires`, `trays`, `risers`, `openings` принадлежат одному `project_id` |
| Один бюджет на проект | Слепок `[CTR-02]` создаётся из утверждённой версии сметы и наполняет `0. Materials` + `1..7` (разд. `03`) |
| Альтернативы | Только через `Clone Project` (разд. 1.5): отдельный проект, общий `project_group_id` |

Целевое время полной оценки двухэтажного дома (~`180 м²`): **`60–105 min`** на оператора `ESTIMATOR`/`EE`.

| Шаг | Что делается | Время, min |
| :--- | :--- | :--- |
| 1 | Загрузка PDF, растеризация `PyMuPDF` (`150 DPI` обзор, `300 DPI` вырезки), классификация листов (разд. 1.2) | `5–8` |
| 2 | Отбор листов, привязка развёрток стен к комнатам | `5–10` |
| 3 | Калибровка масштаба по двум точкам на каждом этаже | `3–5` (оба этажа) |
| 4 | Комнаты: тип стен, тип потолка, высота потолка, контуры/центроиды | `8–12` |
| 5 | Расстановка пинов (`plan_nodes`) по доменам со стандартом высот | `15–25` |
| 6 | Дерево щитов, стояки, отверстия, лотки (`Domain 1`) | `8–15` |
| 7 | Прокладка труб (красные/синие), группы, шины, драйверы | `10–20` |
| 8 | Прогон решателя, разбор тревог `ERROR`/`WARNING`, утверждение версии | `6–10` |
| | **Итого** | **`60–105`** |

```
 PDF (40–45 листов)
      |
      v   [шаг 1–2]  PyMuPDF 150 DPI (обзор) / 300 DPI (вырезки)
 +-----------------------+      +-------------------------+
 | Sheet Classifier      |----->| rooms, wall_type,       |
 | (ручной выбор групп)  |      | ceiling, elevation pages|
 +-----------+-----------+      +------------+------------+
             | [шаг 3] scalePxPerMeter (2 точки)
             v
 +-----------------------+   Pass 1: ResourceClaim   +------------------------+
 | Domain tabs 1..5      |-------------------------->| Unified Graph Solver   |
 | (изолированные)       |                           | Pass 2: трассы, кольца,|
 +-----------------------+                           | fill, Divider, C_g,    |
             ^                                       | RCBO-нули, BOM         |
             |            alerts / BOM / graph       +-----------+------------+
             +-----------------------------------------------+
                                                     |
                                                     v
                              Domain 6: Compiled BOM & 7 Pockets, Client & Field Sheets
```

### 1.2. Фильтрация листов дизайн-проекта

Из типового комплекта `40–45` листов в проект загружаются только рабочие группы. Классификацию листа выбирает человек (чекбокс группы на миниатюре); чтение таблиц и подписей с листа машиной — вспомогательное и всегда в статусе `PENDING_APPROVAL` (`[INV-06]`).

| Группа листов | Что извлекается | Роль в `DOS:CGM` |
| :--- | :--- | :--- |
| Обмерные планы | Габаритные размеры стен в мм | Однократная калибровка масштаба этажа `scalePxPerMeter` линейкой по двум точкам |
| Монтаж перегородок | Кирпич/бетон (`MASONRY`) и ГКЛ (`DRYWALL`) | `rooms.wall_type` → тип подрозетников, коэффициент часов на штробление/бурение, допустимость `DK_INHOUSE` (разд. 4.3) |
| Планы потолков | Высоты (`2.35–2.70 m` типично), ГКЛ, натяжной потолок, балки | `rooms.ceiling_height_mm`, `ceiling_type`; высота для подъёмов $\Delta Z$ и трудоёмкости потолочных трасс |
| Свет, выключатели, розетки | Группы, клавиши, LED-ленты, диммеры `D`, датчики `S`, шторы, техника `AC`, `HF`, слаботочка | Ядро штучного BOM, расчёта `LED Drivers`, нагрузок щитов `DB`, список вопросов к заказчику (`RFI`) |
| Развёртки стен | Привязки в мм от углов и чистого пола | Прикрепляются к карточкам комнат; отметки переводятся в `TOP_OF_BOX_FFL` для разметки на `STAGE_1_BOXES` |
| Мебель и сантехника | Кухонный остров, шкафы с подсветкой, ниши под БП, коллекторы | Проверка выводов, мест `LED Drivers`, конфликтов мокрых зон |

**Развёртки стен.** Каждая страница-развёртка получает ссылку `rooms.elevation_pdf_pages[]`. Дизайнерская отметка вводится с указанием базы (`DIM_BASE = TOP | CENTER`). База `TOP` фиксируется как есть; база `CENTER` переводится в `TOP_OF_BOX_FFL` по формуле разд. 3.7. Развёртка без отметки базы не принимается (`ELEVATION_DATUM_UNSPECIFIED`, `ERROR`).

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `SHEET_CLASS_MISSING` | `WARNING` | Загруженная страница не отнесена ни к одной группе |
| `NO_MEASUREMENT_SHEET_FOR_FLOOR` | `ERROR` | У этажа нет обмерного плана — калибровка невозможна |
| `ELEVATION_DATUM_UNSPECIFIED` | `ERROR` | Отметка развёртки без базы `TOP`/`CENTER` |
| `PDF_RASTER_DPI_MISMATCH` | `WARNING` | Вырезка выполнена не на `300 DPI` там, где требуется точная привязка |

### 1.3. Калибровка масштаба по двум точкам

Масштаб этажа — число пикселей `150 DPI`-растра на метр: `scalePxPerMeter`. Хранится целым с тремя знаками (`scale_px_per_m_e3`).

$$\text{scale\_px\_per\_m\_e3}=\operatorname{round}\!\left(\frac{d_{px\_milli}\cdot 1000}{d_{mm}}\right),\qquad d_{px\_milli}=1000\cdot\sqrt{(x_2-x_1)^2+(y_2-y_1)^2}$$

Перевод длины пикселей в миллиметры: $\text{len\_mm}=\operatorname{round}\!\left(\dfrac{d_{px\_milli}\cdot 1000}{\text{scale\_px\_per\_m\_e3}}\right)$. Целочисленный корень — `isqrt` над квадратом расстояния в $10^{6}$-шкале; округление — «половина вверх» (`round_half_up`).

| Правило | Значение |
| :--- | :--- |
| Эталон | Размер стены с обмерного плана (`d_mm`) между двумя явными точками |
| Контрольная вторая линейка | Рекомендуется измерить второй независимый размер (по другой оси) |
| Допуск контроля | Отклонение двух масштабов `≤ 50 bps` (пороговое значение — `Rules Engine`, ключ `calibration_check_tolerance_bps`) |
| Повторная калибровка | Создаёт новую запись `floor_calibrations` (append-only); `plan_nodes` хранят координаты в пикселях, поэтому после изменения масштаба длины пересчитываются автоматически |

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `CALIBRATION_MISSING` | `ERROR` | У этажа нет калибровки — любые длины недоступны |
| `CALIBRATION_CHECK_DEVIATION` | `WARNING` | Контрольный размер расходится более чем на `calibration_check_tolerance_bps` |
| `CALIBRATION_POINTS_TOO_CLOSE` | `ERROR` | Расстояние между точками `< 1500 mm` (ошибка пикселизации) |

### 1.4. Формулы 2.5D-длин

3D-модель здания не строится: `85–90 %` себестоимости и маржинальных рисков определяют штучные позиции и трудоёмкость по типам стен и потолков. Длина трассы считается манхэттенской метрикой плюс вертикальные плечи и фиксированные хвосты.

$$L_{raw}=|X_2-X_1|+|Y_2-Y_1|+\Delta Z+L_{tails}$$

Плавный изгиб трубы радиусом $R$ короче прямого угла манхэттенской трассы ($\tfrac{\pi}{2}R<2R$), поэтому надбавка на радиус поворота не вводится.

**Вертикальные плечи $\Delta Z$.** Для ребра `conduit_edges` между узлами $a$ и $b$ слой (`layer`) определяет плечо каждого конца:

| Слой | Плечо конца у узла с отметкой $z_{top}$ | Вход в коробку |
| :--- | :--- | :--- |
| `FLOOR_RED` (пол/стяжка) | $z_{top}$ (вниз до пола) | снизу |
| `CEILING_BLUE` (потолок) | $H_{ceil}-z_{top}$ (вверх до потолка) | сверху |

$\Delta Z=\text{leg}_a+\text{leg}_b$. Для межэтажных участков вертикальная длина берётся из `Inter-Floor Risers` (`vertical_length_m`, разд. 4.2).

**Хвосты $L_{tails}$** — фиксированный запас на разделку **каждого оконцованного конца жилы**; значения читаются из `Rules Engine` (`tail_lengths_m`, `[CTR-08]`).

| Ключ хвоста | Где | Значение |
| :--- | :--- | :--- |
| `tail_db_mm` | Щит `DB` | `1500` (`1.50 m`) |
| `tail_led_cabinet_mm` | Шкаф `LED Drivers` | `500` (`0.50 m`) |
| `tail_box_mm` | Подрозетник/изолятор/транзитная коробка | `300` (`0.30 m`) |
| `tail_fixture_mm` | Светильник, мотор, лента | `400` (`0.40 m`) |

Транзитная жила, проходящая коробку без разрезания, хвостов не получает; жила, разрезанная в `Wago`, получает `tail_box_mm` с каждой стороны. Граничный пин с `external_tail_m` (разд. 4.1) добавляет внешний участок к $L_{raw}$ жилы.

**Два значения длины на жилу и на ребро:**

| Величина | Формула (целые mm, `bps`) | Назначение |
| :--- | :--- | :--- |
| Инженерная длина | $L_{eng}=\lceil L_{raw}\cdot 10500/10000\rceil$ | Падение напряжения AC/DC, выгрузка `ElectricalOM` для `ETEK`; без округления до бухт |
| Закупочная длина кабеля | $L_{bom,cable}=\lceil L_{raw}\cdot 11200/10000\rceil$ | BOM кабеля |
| Закупочная длина трубы | $L_{bom,conduit}=\lceil L_{raw}\cdot 11000/10000\rceil$ | BOM труб |
| Бухты | $N_{reels}=\left\lceil \dfrac{\sum L_{bom,cable}}{100\,000\ \text{mm}}\right\rceil$ по каждому артикулу кабеля | Закупка `CEIL` до целых бухт по `100 m` |

Округление `CEIL` до бухт выполняется **по сумме** закупочных длин одного артикула кабеля по проекту, а не по каждому ребру. Коэффициенты `1.05`, `1.12`, `1.10` хранятся как `engineering_detour_bps = 10500`, `bom_cable_waste_bps = 11200`, `bom_conduit_waste_bps = 11000` в `Rules Engine`.

Пример: ребро `Δ(|X|+|Y|) = 6400 mm`, плечи `1050 mm` и `1400 mm` (`FLOOR_RED`), хвосты `300 + 300` мм: $L_{raw}=6400+1050+1400+600=9450$ мм; $L_{eng}=9923$ мм; $L_{bom,cable}=10584$ мм; $L_{bom,conduit}=10395$ мм.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `EDGE_LENGTH_NEGATIVE_OR_ZERO` | `ERROR` | $L_{raw}\le 0$ (совпадающие узлы без плеч) |
| `ENGINEERING_LENGTH_EXCEEDS_MAX_RUN` | `WARNING` | $L_{eng}$ превышает `maxEngineeringLengthM` цепи (падение напряжения, разд. 4.5) |

### 1.5. `Clone Project`, `project_group_id`, `Purge Domain Containment & Wiring`

Альтернативные коммерческие предложения (`Classic` и `Hybrid KNX / DALI`) — отдельные проекты. Операция `Clone Project`:

1. Копируется рабочее состояние проекта (этажи, комнаты, узлы, граф, настройки) в новый `project_id`; все `id` внутренних сущностей получают новые `uuidv7`, внутренние ссылки переписываются. Смета копии — ровно одна новая `quote_version` v1 в `DRAFT` (`frozen_at = NULL`); исторические замороженные версии источника (`SENT`, `APPROVED`, `REJECTED`, `EXPIRED`, `SUPERSEDED`) никогда не копируются.
2. Источник и копия получают один `project_group_id` (запись `project_groups`; создаётся при первом клонировании).
3. В копии выполняется `Purge Domain Containment & Wiring` по выбранным доменам.
4. Выполняется пакетная конверсия узлов (`Classic` ↔ `Hybrid KNX / DALI`).
5. **Блокировка подписания:** утверждение версии КП одного проекта группы (`SENT -> APPROVED` или прямое `DRAFT -> APPROVED`, разд. 9.4) в одной транзакции переводит этот проект в `signing_status = 'SIGNED'`, а остальные проекты с тем же `project_group_id` — в `SIGNING_LOCKED` (исходный статус сохраняется в `locked_from_status`); в группе не может быть двух `SIGNED`. Единственный переход снятия блокировки группы — `SIGNED -> CONTRACT_VOID`.

**`Purge Domain Containment & Wiring`** — очистка кабелей и жил выбранных доменов в копии:

| Объект | Действие при очистке домена $D$ |
| :--- | :--- |
| `conduit_wires` с `domain = D` | Удаляются (жилы/проводники домена) |
| Приватные `conduit_edges`, у которых все жилы принадлежат $D$ (ответвления домена) | Удаляются вместе с `conduit_wires` |
| Кольца `EXT_RING_10MM`, добавленные решателем под жилы домена $D$ | Удаляются из `backboxes` и BOM |
| `resource_claims` домена $D$ | Удаляются; вкладки домена заново публикуют заявки после конверсии |
| Дочерние модули домена $D$ внутри `LOCAL_ENCLOSURE` | Удаляются; корпус `LOCAL_ENCLOSURE` и модули других доменов сохраняются |
| Общие носители: `trays` (лотки, короба), `risers`, транзитные `conduit_edges` с жилами нескольких доменов | **Геометрия сохраняется**; выгружаются только жилы домена $D$ |
| `plan_nodes` домена $D$ | Сохраняются как функциональные пины (координаты `pos_x_px`/`pos_y_px`, комната, высота `z_top_mm`, тип узла) в состоянии `routing_state = 'UNROUTED'`, готовые к пакетной конверсии; профиль обвязки сбрасывается до целевого конверсией |
| `openings`, `distribution_boards` (дерево) | Сохраняются; нагрузки `db_ways`, связанные с очищенными жилами, переходят в `UNASSIGNED` |

После очистки решатель обязан выполнить повторные проверки на всех сохранённых общих носителях:

1. пересчёт коэффициента группировки $C_g$ каждого общего маршрута (разд. 4.4) — число цепей уменьшилось;
2. `TRAY_OVERFLOW` — снимается, если заполнение опустилось ниже порога;
3. `TRAY_UNDERUTILIZED` — выставляется, если заполнение упало ниже порога недоиспользования;
4. `EMPTY_TRAY_SPUR` — выставляется на ответвление `Drop Node` ↔ магистраль без жил; автоматического удаления нет, решение принимает человек (`REMOVE_EMPTY_SPUR` — явное действие);
5. проверка `Divider` (`Band I` / `Band II`): перегородка снимается из BOM, если в лотке остался один диапазон.

**Пакетная конверсия узлов (`batch node conversion`)** выполняется детерминированной таблицей соответствий; пункты без однозначного соответствия получают `CONVERSION_MANUAL_DECISION_REQUIRED` и не пропускаются тихо.

| Узел/профиль в `Classic` | Целевой в `Hybrid KNX / DALI` | Побочные действия |
| :--- | :--- | :--- |
| `SwitchingProfile = CLASSIC_1W_2W_INT` | `BUS_KNX_DALI` | Силовые перемычки `2W` удаляются; посты становятся шинными панелями; нагрузка — актуатор в `DB` или адрес в `DALI`-шлейфе |
| `SwitchingProfile = PUSH_DIN_RELAY` | `BUS_KNX_DALI` | Реле/контактор в `DB` заменяются актуатором `KNX` или `DALI`-шлюзом |
| `LedDriver.controlProtocol = SWITCHED_230V` или `PHASE_CUT_TRIAC` | `DALI_DT6_DT8` | Драйвер: постоянное питание + шина `DA+/DA-`; адрес `DALI` вносится в бюджет шины |
| `ShadingProfile = BACKBOX_RELAY_SWITCH` / `DB_DIN_RELAY_SWITCH` | Привод шторы на актуаторе `KNX` в `DB` | Выключатель — шинная панель; управляющая труба до поста заменяется шинным кабелем |
| UFH-термостат на 230 V | Термостат `KNX TP` + актуатор у `UFH Manifold` (`KNX_ACTUATOR_STAR`) | Добавляется узел-актуатор в зоне коллектора |
| Прочие силовые линии (розетки, `AC`, бойлер) | Без изменений | Объём не затрагивается |

Обратная конверсия `Hybrid KNX / DALI` → `Classic` использует ту же таблицу в обратном порядке; шинные кабели очищаются `Purge Domain`, на постах формируется профиль `CLASSIC_1W_2W_INT` и пересчитываются жилы, число кликов клавиш сохраняется.

**Жизненный цикл `Clone` / `Convert` / `Sign`** (ASCII-таблица переходов; статусы проекта):

Статус проекта живёт в `projects.signing_status` (ENUM `project_signing_status`: `OPEN`, `QUOTE_APPROVED`, `SIGNED`, `SIGNING_LOCKED`, `CONTRACT_VOID`, `ARCHIVED`) и `projects.locked_from_status` (заполнен ровно тогда, когда `signing_status = 'SIGNING_LOCKED'`). Статус версии КП — в `quote_versions.status` (разд. 9.4).

| № | Событие | Из статуса | В статус | Guard | Эффект |
| :--- | :--- | :--- | :--- | :--- | :--- |
| T1 | `CREATE_PROJECT` | — | `OPEN` | PDF загружен, калибровка выполнена | Создаётся граф и смета (`quote_versions` v1 в `DRAFT`, `frozen_at = NULL`) |
| T2 | `APPROVE_QUOTE_VERSION` | `OPEN` | `QUOTE_APPROVED` (промежуточный шаг транзакции) | Версия КП переходит `SENT -> APPROVED` или `DRAFT -> APPROVED` (разд. 9.4); нет `ERROR`-тревог; `ESTIMATION_FEE_SKU` присутствует (разд. 2.6) | Версия заморожена `[INV-03]`; формируются слепки `[CTR-01]`, `[CTR-02]`, `[CTR-03]` |
| T3 | `SIGN_ON_APPROVAL` | `QUOTE_APPROVED` | `SIGNED` | Та же транзакция, что T2; в группе нет другого `SIGNED` | `project_groups.signed_project_id = project_id`; соседи группы — событие T5. Зафиксированная (committed) строка в `QUOTE_APPROVED` запрещена отложенным триггером `trg_projects_no_dangling_quote_approved` |
| T4 | `CLONE_PROJECT` | `OPEN`, `SIGNING_LOCKED` | источник без изменений; копия `OPEN` | `SIGNED`-проект клонировать нельзя (`CLONE_OF_SIGNED_FORBIDDEN`) | Новый `project_id`; общий `project_group_id`; в копии ровно одна новая `quote_version` v1 в `DRAFT` (`frozen_at = NULL`); исторические замороженные версии источника не копируются |
| T5 | `LOCK_SIBLING` | `OPEN` | `SIGNING_LOCKED` | Событие T3 в группе | `locked_from_status = 'OPEN'`; утверждение версий КП запрещено (`SIGNING_LOCKED_BY_SIBLING`); просмотр и `Clone Project` разрешены |
| T6 | `PURGE_DOMAIN` | `OPEN` (копия) | `OPEN` | У проекта есть только версия `DRAFT` (нет замороженных версий) | Очистка кабелей/жил выбранных доменов |
| T7 | `CONVERT_NODES` | `OPEN` | `OPEN` | Выполнен T6 для затрагиваемых доменов | Пакетная конверсия по таблице выше |
| T8 | `VOID_SIGNED_CONTRACT` | `SIGNED` | `CONTRACT_VOID` | Только `DIRECTOR`; обязательный `reason`; ни одна полевая задача проекта не входила в `IN_PROGRESS`, `SUBMITTED` или принятые статусы (`ACCEPTED`, `MILESTONE_CLEARED`) — `projects.field_work_started_at IS NULL` по слепку `[CTR-05]` | Соседи группы из `SIGNING_LOCKED` возвращаются в сохранённый `locked_from_status`, `locked_from_status = NULL`; `project_groups.signed_project_id = NULL`; утверждённая версия КП остаётся замороженной |
| T9 | `ARCHIVE_PROJECT` | `OPEN`, `SIGNING_LOCKED`, `CONTRACT_VOID` | `ARCHIVED` | `DIRECTOR` | Только чтение; `locked_from_status = NULL` |

Запрещённые переходы: `SIGNING_LOCKED → SIGNED`, `SIGNED → OPEN`, `CONTRACT_VOID →` любой кроме `ARCHIVED`, `ARCHIVED → *`. `CANCELLED_PRE_START` относится только к `cancellation_status` узлов, строк и задач и блокировку группы не снимает. Уникальность `SIGNED` в группе обеспечивается частичным уникальным индексом по `(project_group_id) where signing_status = 'SIGNED'` (DDL — разд. 14).

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `SIGNING_LOCKED_BY_SIBLING` | `ERROR` | Попытка подписания проекта, чей брат по группе уже `SIGNED` |
| `CLONE_OF_SIGNED_FORBIDDEN` | `ERROR` | Клонирование подписанного проекта |
| `PURGE_ON_APPROVED_QUOTE_FORBIDDEN` | `ERROR` | `PURGE_DOMAIN` на проекте с замороженной версией (любой статус, кроме `DRAFT`) |
| `CONTRACT_VOID_AFTER_FIELD_START` | `ERROR` | `VOID_SIGNED_CONTRACT` при `projects.field_work_started_at IS NOT NULL` |
| `CONVERSION_MANUAL_DECISION_REQUIRED` | `WARNING` | Узел без однозначного соответствия в таблице конверсии |
| `EMPTY_TRAY_SPUR` | `WARNING` | Ответвление лотка без жил после очистки (разд. 4.4) |
| `STAND_DOWN_ACTIVE` | `HARD_BLOCK` | Превышен порог `stand_down_burn_gap_bps` (`00_MASTER_CONTEXT.md` §2.1): запрет новых `CLOCK_IN` и старта новых задач на проекте до разбора `DIRECTOR` / `VO` / `STAND_DOWN_OVERRIDDEN` с обязательным `stand_down_reason` |
| `OFFLINE_SYNC_STALE` | `DECISION_SIGNAL` | `last_sync_at` активного BYOD-устройства бригады проекта старше `stand_down_sync_grace_minutes` (`stand_down_status = 'SYNC_STALE_WARNING'`, защита от ложной блокировки при работе в подвале) |

**Предохранитель `Stand-Down` на `public.projects` (`00_MASTER_CONTEXT.md` §2.1).** Таблица `projects` хранит `stand_down_status public.project_stand_down_status NOT NULL DEFAULT 'NORMAL_OPS'` (`'NORMAL_OPS'`, `'SYNC_STALE_WARNING'`, `'STAND_DOWN_ACTIVE'`, `'STAND_DOWN_OVERRIDDEN'`), а также `stand_down_reason text`, `stand_down_override_until timestamptz` и `stand_down_overridden_by uuid REFERENCES public.employees(id)`. Переход в `'STAND_DOWN_OVERRIDDEN'` разрешён только `DIRECTOR` с непустым `stand_down_reason` и явным сроком `stand_down_override_until`.

### 1.6. `Saved Presets` и семантика `Copy-on-Insert`

`Saved Presets` — сохранённые типовые сборки, которые вставляются в проект копированием. Связи с источником после вставки нет.

| Вид пресета (`preset_kind`) | Содержимое |
| :--- | :--- |
| `DB` | Щит: дерево ячеек, `db_ways`, вводной аппарат, `SPD`, `SPARE`, DIN-модули |
| `LOCAL_ENCLOSURE` | Локальный бокс/мини-щит с DIN-рейкой или клеммником (универсальный узел любого плана) |
| `HYBRID_AUTOMATION_ZONE` | Зона гибридной автоматики: `KNX TP` панели + `DALI` драйверы/реле + локальные `KNX`-актуаторы (`UFH Manifold`) |
| `LED_UNIT` | Блок `led_drivers` вида `STRIP_ZONE` со своими зонами ленты |
| `STAIRCASE_UNIT` | Блок `led_drivers` вида `STAIRCASE_UNIT` с параметрами марша |
| `FLOOR_DEFAULTS` | Параметры этажа: высоты потолков, стандартные верхние отметки розеток/выключателей, `external_tail_m`, тип стен |

Семантика `Copy-on-Insert`:

1. Вставка создаёт **глубокую копию** `payload` с новыми `uuidv7` для всех сущностей; ссылки внутри копии переписываются.
2. В копии записывается только аудит-связь: `source_preset_id`, `source_preset_version`; поведением она не управляет.
3. Последующее изменение пресета не затрагивает уже вставленные экземпляры; изменение экземпляра не затрагивает пресет.
4. Пресет хранит `sku_code` и идентификаторы сборок, но **не цены**: стоимость определяется текущим каталогом в момент вставки `[INV-03]`, `[INV-04]`.
5. Пресет, ссылающийся на `sku_code` с `cancellation_status != ACTIVE`, вставляется с тревогой `PRESET_SKU_NOT_ACTIVE` (`WARNING`) и позицией, требующей замены.
6. Создание/правка пресетов — право `catalog.%` `W` (`DIRECTOR`); вставка — право `quote.%` `W` (`EE`, `ESTIMATOR`, `DIRECTOR`).

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `PRESET_SKU_NOT_ACTIVE` | `WARNING` | В пресете присутствует неактивный SKU |
| `PRESET_FLOOR_DEFAULTS_CONFLICT` | `WARNING` | Вставка `FLOOR_DEFAULTS` на этаж с уже расставленными пинами: значения применяются только к новым пинам |
| `PRESET_SCHEMA_VERSION_UNSUPPORTED` | `ERROR` | `snapshot_schema_version` пресета выше поддерживаемой |

### 1.7. Платный пересчёт при ревизии PDF

Каждая новая версия архитектурного PDF (`pdf_revision_no`) запускает **платный пересчёт**:

1. Загружается новая ревизия листа; оператор повторно калибрует этаж (новая запись `floor_calibrations`).
2. Пины привязываются к комнатам по якорю комнаты (`room_id`), а не к абсолютным координатам; сместившиеся комнаты переносятся целиком вместе с пинами, остальные получают тревогу `PIN_OUT_OF_ROOM_AFTER_REVISION`.
3. Создаётся новая версия сметы (`quote_versions.version_no + 1`); утверждённые версии не изменяются `[INV-03]`.
4. В смету добавляется строка `ESTIMATION_FEE_SKU` с событием `fee_event = REVISION` (разд. 2.6); счёт выставляется отдельно, не вычитается из договорной суммы.

Попиксельное сравнение ревизий (`PDF Visual Diff`) — вспомогательный просмотр, не изменяющий граф сам.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `REVISION_REESTIMATE_REQUIRED` | `WARNING` | Загружена новая ревизия PDF, пересчёт ещё не выполнен |
| `PIN_OUT_OF_ROOM_AFTER_REVISION` | `WARNING` | Пин оказался вне контура своей комнаты после смены ревизии |
| `REVISION_FEE_LINE_MISSING` | `ERROR` | Версия сметы по ревизии PDF создана без строки `ESTIMATION_FEE_SKU` |

### 1.8. Интерактивный план и детерминированный движок правил

**Чистый план.** В обычном режиме холст показывает пины, коробки и комнаты без подписей жил: цвета пинов и бейджи высот управляются режимом раскраски (разд. 3.4). Клик по любому узлу (пост выключателей, светильник, `LED Drivers`, щит, мотор) вызывает `Node X-Ray`: подсвечиваются только его трубы с составом жил, открывается паспорт со списком протяжки и схемой клемм. Правила построения карточки, SVG-схем и подсказок — в разд. 10.

**Zero-AI.** Трассировка жил по трубам, обвязка проходных, подбор мощности `LED Drivers`, балансировка фаз щита, проверка сечений, нулей `RCBO` и заполнения гофры выполняются исключительно детерминированными алгоритмами по нормам `CY_BS7671` (`[INV-06]`, `[INV-07]`). Любой машинный ввод (чтение таблиц PDF, перевод заметок) попадает в статус `PENDING_APPROVAL` и не меняет граф без подтверждения человеком с записью `reason`. Один и тот же вход всегда даёт побитно тот же граф: упорядочение — по `(floor_index, y_px, x_px, id)`, ничьи в жадных алгоритмах решаются по возрастанию `id`.

---

## 2. Каталог, 6 этапов, отмена и коммерческая прозрачность

### 2.1. Три сущности каталога

| Сущность | Что это | Ключевые поля |
| :--- | :--- | :--- |
| `catalog_item` | Элементарная единица материала, работы или услуги | `sku_code` (уникален в организации), `item_kind` (`MATERIAL`, `LABOR`, `SERVICE`), `cost_class`, `unit`, `purchase_cost_cents`, `sale_price_cents`, `norm_minutes_tenths`, `norm_maturity_status`, `stage`, `catalog_sub_group`, `cancellation_status` |
| `point_assembly` | Типовой сборочный узел точки на плане | `assembly_code`, `assembly_components[]` (`sku_code`, `qty`, `condition`), `stage_split`, `norm_maturity_status`, `cancellation_status` |
| `containment_assembly` | Погонная сборка линейной трассы (`Cable Tray`, `Trunking`) | `assembly_code`, `carrier_kind`, `width_mm`, `height_mm`, `norm_maturity_status`, автодобор крепежа, фасонины (углы, тройники, переходы), перегородок `Divider` |

**Зрелость нормы (`norm_maturity_status`).** Все три сущности каталога (`catalog_items`, `point_assemblies`, `containment_assemblies`) несут колонку `norm_maturity_status public.norm_maturity_status NOT NULL DEFAULT 'SHADOW_RUN'` (`00_MASTER_CONTEXT.md` §4.3: `'SHADOW_RUN'`, `'LIVE_VALIDATED'`). Значение переносится в каждую строку `quote_lines`, в задачи слепка `[CTR-01]` и построчно в `[CTR-02]` (`ApprovedEstimateSnapshot`). Перевод `'SHADOW_RUN' -> 'LIVE_VALIDATED'` требует явного утверждения `DIRECTOR` (с опорой на накопленные `shadow_run_observations` / `norm_benchmark_sessions`) и действует **строго перспективно** на новые черновики смет — ретроактивный пересчёт замороженных смет и закрытых периодов запрещён (`[INV-03]`).

**`assembly_components`.** Состав точки задаётся детерминированно: `{sku_code, qty_formula, condition}`; `qty_formula` — целочисленное выражение над параметрами узла (число клавиш, глубина бокса, наличие `Wago`). Сборка раскрывается в строки сметы: материальные компоненты (`MATERIAL_SUPPLY`) и одну трудовую строку (`FIELD_LABOR`) на этап (`stage_split` задаёт, какая часть `norm_minutes_tenths` принадлежит какому этапу).

**`containment_assembly`.** Для каждого погонного участка лотка/короба решатель добавляет:

| Автокомпонент | Правило |
| :--- | :--- |
| Крепёж | Один комплект на каждый шаг `fastener_pitch_mm` (из `Rules Engine`) $\Rightarrow \lceil L/\text{pitch}\rceil + 1$ |
| Фасонина | Угол/тройник/переход на каждой вершине графа лотка (по степени вершины и углу) |
| Перегородка `Divider` | Погонная, если в лотке обнаружены `Band I` и `Band II` (разд. 4.4) |
| Крышка | По признаку открытого лотка в публичной зоне (`cover_required`) |

**`cancellation_status`** определён для задач, `catalog_item`, `point_assembly` (разд. 2.4).

**Стартовый кипрский каталог и 1-клик рост (`Cyprus Seed Catalog` & `catalog_price_audit_log`).** Детерминированный JSON/CSV-загрузчик и `Zod`-валидатор стартового каталога Кипра (`ESTIMATION_FEE_SKU`, `EXT_RING_10MM`, `DIN_RAIL_BRACKET_SHELLY_PLUS` и базовые позиции профиля `CY_BS7671`) поставляются в **Stage 1C** вместе с алгоритмом `compileBom` (разд. 9.6). В операционной работе мастер-каталог пополняется атомарными процедурами `+ Save to Catalog` и `+ New SKU` (`rpc_n1_promote_manual_line_to_catalog`, строго `DIRECTOR`, стартовый `norm_maturity_status = 'SHADOW_RUN'`) с обязательной причиной `reason >= 3` символов и записью в append-only журнал `catalog_price_audit_log` (`[INV-03]`, `[INV-04]`).

### 2.2. Шесть этапов монтажа

| Код этапа | Что выполняется | Hold / gate перед приёмкой |
| :--- | :--- | :--- |
| `STAGE_1_BOXES` | Разметка, штробы под посты, установка наборных подрозетников `38+10 mm` и корпусов щитов/боксов по лазеру | Проверка лазером после штукатурки (`milestone_checklist`) |
| `STAGE_2_CONTAINMENT` | Гофра (**красная** — пол/стяжка, **синяя** — потолок), `Cable Trays`, `Trunking`, гильзы стояков, собственное сверление `<= 32 mm` | Приёмка трасс **до** заливки стяжки и зашивки потолка/стен |
| `STAGE_3_CABLING` | Протяжка силовых, слаботочных и шинных кабелей по графу, маркировка концов | Прозвонка жил (`PLANNED → PULLED → VERIFIED`) |
| `STAGE_4_DB_ENCLOSURES` | Сборка, обжим, расключение и маркировка щитов `DB`, шкафов `LED Drivers`, `LOCAL_ENCLOSURE` | Инженерная приёмка (`SUPERVISOR`/`EE`) |
| `STAGE_5_SECOND_FIX` | Чистовая установка механизмов, рамок, светильников, монтаж/пайка LED-лент, подключение приборов | Сверка факта с `Total Modular Gangs / Accessories`, фотофиксация, маркировка |
| `STAGE_6_TESTING_EAC` | `Dead / Live Tests` по `CY_BS7671`, адресация `DALI`/`KNX`/`Shelly`, пакет протоколов под `EAC` | Протоколы подписаны допущенным инженером; приборы с действующей поверкой |

Правила привязки: каждая трудовая строка сметы и каждая задача (`[CTR-01]`) принадлежит ровно одному этапу; этап определяется `catalog_item.stage`/`stage_split`. Узел не может быть принят на этапе $k$, если для него этап $k-1$ не принят (кроме сквозных услуг `ENGINEERING_SERVICE`).

**Цвет гофры как инженерный атрибут.** `ConduitLayer = FLOOR_RED | CEILING_BLUE` — часть данных трассы, а не оформления: красная гофра заходит в коробку снизу, синяя — сверху (разд. 3.5). Смена слоя ребра пересчитывает плечи $\Delta Z$ и длину.

**Собственное сверление.** Стадия `STAGE_2_CONTAINMENT` включает платные операции `DK_INHOUSE` только при `diameter_mm <= 32` (валидация — разд. 4.3).

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `STAGE_ORDER_VIOLATION` | `ERROR` | Задача этапа $k$ помечена принятой при непринятом этапе $k-1$ |
| `STAGE_UNASSIGNED_LINE` | `ERROR` | Трудовая строка сметы без этапа |
| `CONTAINMENT_NOT_ACCEPTED_BEFORE_COVER` | `ERROR` | Закрытие стяжки/потолка отмечено при непринятом `STAGE_2_CONTAINMENT` |

### 2.3. Правила `cost_class` по строкам

Каждая строка сметы (`quote_lines`) имеет **ровно один** `cost_class` (`[INV-08]`). Определение — по типу строки; ручное переопределение запрещено ролям, кроме `DIRECTOR`, и логируется.

| Тип строки | `cost_class` | Примечания |
| :--- | :--- | :--- |
| Материал (кабель, труба, лоток, механизм, автомат, драйвер, профиль, `EXT_RING_10MM`, `Wago`) | `MATERIAL_SUPPLY` | Закупка в `0. Materials`; при `CLIENT_SUPPLIED` закупочная и клиентская цена материала `0 cents` |
| Монтажный труд по нормам (`norm_minutes_tenths`) | `FIELD_LABOR` | Наполняет `1. BWP`, `2. Motivation` и далее по `03` |
| Ручная строка сметы (`is_manual = true`: материал, труд или инженерная услуга) | `MATERIAL_SUPPLY` / `FIELD_LABOR` / `ENGINEERING_SERVICE` | Разрешена для всех 3 значений `cost_class` при строгом соблюдении **ровно одного** `cost_class` на строку (`norm_minutes_tenths = 0` при `cost_class <> 'FIELD_LABOR'`; `material_purchase_cents = 0` при `cost_class <> 'MATERIAL_SUPPLY'`); может быть сохранена в каталог 1-клик действием `+ Save to Catalog` (`DIRECTOR`) |
| Платное сверление `DK_INHOUSE` (бетон/кирпич) | `FIELD_LABOR` | Расходники сверления — отдельный `MATERIAL_SUPPLY` SKU |
| Подготовка сметы, платный пересчёт (`ESTIMATION_FEE_SKU`) | `ENGINEERING_SERVICE` | `0` центов в `1. BWP` и `2. Motivation` |
| Схемы `ETEK` (`ElectricalOM`), пусконаладка `EE`, программирование `KNX`/`DALI` | `ENGINEERING_SERVICE` | Только `5. Engineering & Supervision`, `4. Taxes`, `6. Company Expenses`, `7. Margin` |
| Строка договорной скидки | не строка: `quote_adjustments` | Блок `DIRECTOR` (разд. 2.7) |

Сборка (`point_assembly`) раскрывается на строки с разными `cost_class`; смешанная строка невозможна. Проверка замкнутости: сумма клиентских цен всех строк равна подитогу сметы до корректировки.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `COST_CLASS_MISSING` | `ERROR` | Строка без `cost_class` |
| `COST_CLASS_MIXED_LINE` | `ERROR` | Строка содержит и материал, и труд |
| `ENGINEERING_SERVICE_HAS_NORM` | `ERROR` | У `ENGINEERING_SERVICE` задан `norm_minutes_tenths` для пула бригады |

### 2.4. Отмена: `cancellation_status`

`cancellation_status ∈ {ACTIVE, CANCELLED_PRE_START, ABANDONED_IN_PLACE}` определён для любой задачи, `catalog_item` и `point_assembly` проекта.

| Событие | Из | В | Guard | Эффект |
| :--- | :--- | :--- | :--- | :--- |
| `CANCEL_BEFORE_START` | `ACTIVE` | `CANCELLED_PRE_START` | На сущности нет ни одного начатого/принятого этапа | Исключение из нарядов, закупки и ФОТ |
| `ABANDON_IN_PLACE` | `ACTIVE` | `ABANDONED_IN_PLACE` | Хотя бы один этап начат или принят | Сохранение принятых и оплаченных ранних этапов; блокировка последующих; немедленное изъятие жил из общих транзитных труб |
| `REINSTATE` | `CANCELLED_PRE_START` | `ACTIVE` | `DIRECTOR`; текущая версия сметы проекта — `DRAFT` (проект `OPEN`); ни одной начатой полевой задачи (`field_work_started_at IS NULL`) | Возвращает в граф, BOM и наряды черновика; жилы узла получают `conductor_disposition = 'ACTIVE_CONDUCTOR'` |
| — | `ABANDONED_IN_PLACE` | — | Терминальное состояние | Возврат только через новую сущность |

**Последствия:**

| Объект | `CANCELLED_PRE_START` | `ABANDONED_IN_PLACE` |
| :--- | :--- | :--- |
| Наряды (`field_tasks`) | Исключаются, [CTR-01] не включает задачу | Задачи ранних принятых этапов остаются в истории; последующие этапы помечаются `BLOCKED_ABANDONED` и не выдаются |
| Закупка | Позиции исключаются из спецификаций | Закупается только то, что ещё нужно для сохраняемых этапов |
| ФОТ и выплаты | Нет начислений | Принятые и оплаченные этапы остаются в ФОТ (`[CTR-04]`); неначатые — нет |
| Жилы в общих транзитных трубах | Удаляются из графа | Две ветви по `pull_status` (ниже): `PURGED_UNPULLED` или `RETAINED_DEAD_ISOLATED` |
| Смета | Строки уходят в `0`; в истории строка сохраняется с признаком отмены | Выполненная часть сохраняется строкой «выполнено», остальное — `0` |

**Изъятие жил из общих труб при `ABANDONED_IN_PLACE`** (единое двухветочное физическое правило; то же правило исполняет `Pass 2`, шаг `S4.2`, разд. 11.5). Для каждого `conduit_wires` с `owner_node_id` отменяемого объекта колонка `conductor_disposition` (ENUM `conductor_disposition`: `ACTIVE_CONDUCTOR`, `PURGED_UNPULLED`, `RETAINED_DEAD_ISOLATED`) получает значение по состоянию протяжки `STAGE_3_CABLING`:

| Ветвь | Условие | `conductor_disposition` | `pull-list` | Механическое заполнение `Conduit/Tray Fill` (`area_mm2`) | Группировка $C_g$ ($N_{\text{loaded}}$) | Диагностика |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| A | `pull_status = 'PLANNED'` (жила не протянута) | `PURGED_UNPULLED` | Немедленно удаляется из `conduit_pull_items` всех общих транзитных труб (та же транзакция) | Исключается | Исключается | `ABANDONED_CONDUCTOR_PURGED` (`INFO`) |
| B | `pull_status IN ('PULLED', 'VERIFIED')` (жила физически в трубе) | `RETAINED_DEAD_ISOLATED` | Удаляется из активной очереди протяжки; в `Field PWA` и `Node X-Ray` помечается `DEAD_ISOLATE_BOTH_ENDS` (отключить и заизолировать в `Wago` с обоих концов, $I_b = 0\text{ A}$) | **Сохраняется**: жила занимает сечение трубы, пока не извлечена физически | **Исключается** из $N_{\text{loaded}}$ по `BS 7671` Appendix 4: $I_b = 0\text{ A}$ даёт нулевое тепло $I^2R$ | `ABANDONED_CONDUCTOR_RETAINED_IN_FILL` (`WARNING`) |

После любой ветви пересчитываются $C_g$ и `fill` всех затронутых труб/лотков, повторно проверяются `TRAY_OVERFLOW`, `TRAY_UNDERUTILIZED`, `EMPTY_TRAY_SPUR`. Извлечение жилы ветви B оформляется отдельной задачей `extra_work`; после её приёмки жила уходит из заполнения.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `ABANDONED_CONDUCTOR_PURGED` | `INFO` | Ветвь A: непротянутая жила `ABANDONED_IN_PLACE` удалена из `pull-list`, `fill` и $C_g$ |
| `ABANDONED_CONDUCTOR_RETAINED_IN_FILL` | `WARNING` | Ветвь B: жила `ABANDONED_IN_PLACE` физически осталась в трубе (учитывается в `fill`, не учитывается в $C_g$) |
| `CANCEL_PRE_START_AFTER_STAGE_STARTED` | `ERROR` | Попытка `CANCELLED_PRE_START` при начатом этапе |
| `LATER_STAGE_ON_ABANDONED_FORBIDDEN` | `ERROR` | Попытка выдать/принять поздний этап на `ABANDONED_IN_PLACE` |
| `SHARED_CONDUIT_PULL_LIST_STALE` | `ERROR` | Список протяжки содержит жилу объекта со статусом отмены |

### 2.5. `CLIENT_SUPPLIED`

Флаг `client_supplied` доступен у любой материальной строки/сборки.

| Параметр | Значение при `CLIENT_SUPPLIED = true` |
| :--- | :--- |
| Цена материала (клиентская и закупочная) | `0 cents`; `MATERIAL_SUPPLY` в `0. Materials` не создаётся |
| Трудовая строка монтажа | Сохраняется полностью, `norm_minutes_tenths` без скидок |
| Клиентский PDF | Автоматически печатается оговорка о разграничении гарантии: гарантия на материал, поставленный заказчиком, лежит на заказчике/поставщике; гарантия на работу монтажа действует при соблюдении документации |
| `Node 4` | Закупка не создаётся; `[CTR-03]` содержит строку с `unit_price_cents = 0` и `cost_class` материала |

Оговорка печатается один раз на документ при наличии хотя бы одной строки `CLIENT_SUPPLIED`. Тревога `CLIENT_SUPPLIED_ON_LABOR_LINE` (`ERROR`) — флаг на трудовой строке недопустим.

### 2.6. `ESTIMATION_FEE_SKU`

`ESTIMATION_FEE_SKU` — самостоятельный платный SKU класса `ENGINEERING_SERVICE`: подготовка сметы по PDF-плану и платный пересчёт при каждой ревизии архитектурного PDF (разд. 1.7).

| Правило | Значение |
| :--- | :--- |
| Событие `fee_event` | `INITIAL` (первая смета), `REVISION` (каждая новая ревизия PDF) |
| Класс | `ENGINEERING_SERVICE`: `0` центов в `1. BWP`, `2. Motivation` |
| Счёт | Отдельная строка `estimation_fee_line` в `[CTR-03]` |
| Скидка | **Никогда** не вычитается из договорной суммы при подписании монтажа и не маскируется скидкой |
| Утверждение версии | `APPROVE_QUOTE_VERSION` требует присутствия строки для события, соответствующего версии |
| Корректировка | `quote_adjustments` не может иметь базой строку `ESTIMATION_FEE_SKU` |

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `ESTIMATION_FEE_MISSING` | `ERROR` | Версия сметы без строки `ESTIMATION_FEE_SKU` |
| `ESTIMATION_FEE_DEDUCTION_FORBIDDEN` | `ERROR` | Попытка вычесть сбор скидкой/зачётом при подписании |
| `ADJUSTMENT_ON_FEE_FORBIDDEN` | `ERROR` | `quote_adjustments` применена к строке сбора |

### 2.7. Коммерческая корректировка `DIRECTOR`

Договорная скидка находится в **свёрнутом блоке** `Commercial Adjustment` сметы и доступна только роли `DIRECTOR` (`quote.price.%` `W`). Блок скрыт для остальных ролей и не попадает в `ENGINEERING_VIEW`.

| Поле | Правило |
| :--- | :--- |
| `kind` | `DIRECTOR_DISCOUNT` |
| `amount_cents` | `BigInt >= 0`; уменьшает итог сметы |
| `reason` | Обязательный текст `>= 10` символов; без причины сохранить нельзя |
| База | Подитог строк, кроме `ESTIMATION_FEE_SKU` |
| Верхняя граница | `amount_cents <= подитог базы` |
| Печать | Строка скидки и `reason` печатаются в `CLIENT_VIEW` PDF **только при** `amount_cents != 0`; при нуле блок отсутствует |
| Раскладка по карманам | Выполняется `Node 3` по `[CTR-02]` (`adjustments[]`) |

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `COMMERCIAL_ADJUSTMENT_REASON_REQUIRED` | `ERROR` | `amount_cents != 0` и `reason` пуст/короче порога |
| `COMMERCIAL_ADJUSTMENT_EXCEEDS_BASE` | `ERROR` | Скидка больше базы |
| `COMMERCIAL_ADJUSTMENT_ROLE_FORBIDDEN` | `ERROR` | Попытка изменить блок ролью, не являющейся `DIRECTOR` |

### 2.8. Счётчик `Total Modular Gangs / Accessories` и ручная `FIELD_LABOR`

Заголовок сметы показывает живой счётчик:

```
Total Modular Gangs / Accessories: N pcs
```

$N=\sum_{\text{boxes}}\#\text{gangs}+\#\text{standalone accessories}$, где `gangs` — все механизмы в рамках `European modular accessories` и `BS 1363` (розетки, выключатели, диммеры, клавиши шторы, `WC_FAN_PERM_LIVE`), а standalone — одиночные устройства вне рамки (`Switched FCU`, `DP Switch`, термостат). Счётчик пересчитывается при каждом изменении пина (`Pass 2`) и не содержит денег.

Глобального коэффициента на тип аксессуаров нет. Если проект требует позиции, нестандартной трудоёмкости или разовой инженерной услуги сверх автосборки графа, оператор добавляет **ручную строку** (`is_manual = true`) любого из трёх классов `cost_class` (`MATERIAL_SUPPLY`, `FIELD_LABOR`, `ENGINEERING_SERVICE`) со строго одним `cost_class` на строку (`[INV-08]`). Ручная строка наполняет карманы по общим правилам своего `cost_class` (`03`) и по решению `DIRECTOR` (`+ Save to Catalog`) превращается в постоянный SKU каталога (`SHADOW_RUN`).

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `ACCESSORY_COUNTER_STALE` | `ERROR` | Версия сметы утверждена при устаревшем счётчике (решатель не выполнен) |
| `MANUAL_FIELD_LABOR_WITHOUT_REASON` | `ERROR` | Ручная строка без `reason` |

---

## 3. Коробки, высоты, отметки

### 3.1. Наборные подрозетники `38+10 mm`

По умолчанию на каждый пост закладывается глубокий наборный подрозетник кипрского модуля: базовая глубина `38 mm` + модуль `10 mm` = **`48 mm`**. Глубина — расчётный параметр, а не жёстко фиксированная величина; кольцо удлинения `EXT_RING_10MM` добавляет `10 mm` за штуку.

| Содержимое коробки | Колец `EXT_RING_10MM` | Итоговая глубина |
| :--- | :--- | :--- |
| Механизм(ы) без электроники и без транзита | `0` | `48 mm` |
| Умный модуль (`Shelly Plus 1PM`, `Shelly Plus 2PM`, `Shelly Dimmer 2`) **или** диммер | `1` | `58 mm` |
| Транзитные соединения `Wago` (неразрывные жилы, перемычки) | `1` | `58 mm` |
| Умный модуль/диммер **и** транзитные `Wago` в одной коробке | `2` | `68 mm` |
| Больше двух колец | — | Недопустимо: `BACKBOX_DEPTH_EXCEEDED`, узел переносится в `LOCAL_ENCLOSURE` |

**`Pass 1` / `Pass 2`.** Вкладка домена отдаёт `ResourceClaim` на коробку (число механизмов, наличие умного модуля/диммера, число транзитных групп `Wago`). Кольца добавляет только `Unified Graph Solver` на `Pass 2` (разд. 11): вкладки домена кольца не назначают и не знают друг о друге. Каждое кольцо — `catalog_item` `EXT_RING_10MM` в BOM и строка труда `STAGE_1_BOXES`.

**Тонкие перегородки и встречные посты.** Если глубина стены меньше глубины коробки (тонкая ГКЛ-перегородка) или два поста расположены встречно по разные стороны одной стены, система не выбирает смещение автоматически: узел получает флаг `ON_SITE_DECISION`, пункт попадает в `dod_checklist` задачи `STAGE_1_BOXES`, решение (смещение по высоте/в сторону, замена на мелкую коробку, перенос `Wago` в соседний бокс) принимает исполнитель вместе с `SUPERVISOR` и фиксирует фото.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `BACKBOX_DEPTH_EXCEEDED` | `ERROR` | Требуется больше двух колец |
| `THIN_PARTITION_ON_SITE_DECISION` | `INFO` | Коробка в стене, толщина которой меньше глубины коробки |
| `BACK_TO_BACK_POSTS_ON_SITE_DECISION` | `INFO` | Два поста расстоянием `< 150 mm` с противоположных сторон одной стены |
| `EXT_RING_WITHOUT_CLAIM` | `ERROR` | Кольцо в BOM без соответствующего `ResourceClaim` (нарушение `[INV-07]`) |

### 3.2. Два стандарта высот

| Что | Стандарт | Поле | Штамп |
| :--- | :--- | :--- | :--- |
| Прямоугольные подрозетники, посты, щиты, шкафы, боксы | По **верхнему краю** корпуса от чистого пола | `TOP_OF_BOX_FFL` → `z_top_m` | `[‾‾] H = Top of Backbox from FFL` |
| Круглые отверстия `Openings & BWIC` (гильзы, отверстия под рекуператоры, вентиляторы, проходы) | По **оси центра** отверстия | `CENTER_AXIS_FFL` → `z_center_m` | Штамп `CL` |

Привязка прямоугольного корпуса «по центру» запрещена: отметка хранится только как `z_top_m`. Лазерный уровень на стройке выставляется по отметке $H$; верхняя грань подрозетника прикладывается строго под луч.

### 3.3. Пять поясов высоты `Z`

Пять поясов применяются нативно к `TOP_OF_BOX_FFL`: пояс определяется по верхнему краю (`z_top_mm`) прямоугольного корпуса от чистого пола (`plan_nodes`, `distribution_boards`, узлы `LOCAL_ENCLOSURE`; везде `z_top_mm BETWEEN 0 AND 8000`). Цвета задаются токенами `DESIGN.md`.

| Пояс | Диапазон `z_top`, mm | Токен | Оттенок | Типичное применение |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `0–450` | `--z-band-1-floor` | красный | Стандартные нижние розетки, выводы в низких ТВ-тумбах |
| 2 | `500–850` | `--z-band-2-low` | оранжевый | Розетки над тумбочками, духовка/варочная, низкие бра |
| 3 | `900–1250` | `--z-band-3-hand` | зелёный | Стандартные выключатели, розетки фартука кухни и умывальников |
| 4 | `1350–1750` | `--z-band-4-eye` | бирюзовый | Высокие выключатели, пульты `AC`, термостаты `HF`, выводы зеркал, розетки за настенным ТВ |
| 5 | `1800+` | `--z-band-5-ceiling` | синий | Вытяжка, силовые выводы кондиционеров, моторы штор/рольставней |

Значения в зазорах (`451–499`, `851–899`, `1251–1349`, `1751–1799`) относятся к ближайшему поясу по середине зазора: пояс 1 — `<= 474`, пояс 2 — `475–874`, пояс 3 — `875–1299`, пояс 4 — `1300–1774`, пояс 5 — `>= 1775`; попадание в зазор помечается `Z_IN_BAND_GAP` (`INFO`). Цвета в `.tsx` задаются только через `var(--z-band-N-*)` `[INV-09]`.

**Круглые отверстия `CENTER_AXIS_FFL` (`z_center_mm`, штамп `CL`).** Отверстия `Openings & BWIC` хранят отметку оси, а не верха:

| Отверстие (`opening_kind`) | Отметка | Штамп | Типичное применение |
| :--- | :--- | :--- | :--- |
| `WALL_HRV` | `z_center_mm` оси гильзы | `CL` | Стеновые рекуператоры (диаметр и высота — по паспорту прибора) |
| `EXTRACTOR_FAN` | `z_center_mm` | `CL` | Вытяжные вентиляторы санузлов |
| `RISER_SLEEVE`, `CONDUIT_PASSAGE`, `TRAY_PASSAGE`, `EXTERIOR_SERVICE_SLEEVE` | `z_center_mm` | `CL` | Гильзы стояков, проходы трасс и лотков, вводы `EV` / `PV` |

В режиме раскраски `BY_HEIGHT_TOP_Z` (Z-band overlay) отверстие рисуется круглым маркером с пунктирной обводкой и штампом `CL`: пояс считается теми же границами, но по `z_center_mm` (колонка `openings.z_band`), а легенда показывает отдельную строку «ось `CL`», чтобы ось отверстия не смешивалась с верхом корпуса. Всплывающая подсказка выводит `CL = z_center_mm`, диаметр и `host_material`.

### 3.4. Три режима раскраски пинов холста

`PlanColorMode`:

| Режим | Окраска | Назначение |
| :--- | :--- | :--- |
| `BY_SYSTEM` | По домену/системе (свет, силовые, шторы, `HVAC`, `ELV`, шина) | Обычная работа |
| `BY_HEIGHT_TOP_Z` | По поясу высоты `z_top_m` (разд. 3.3) | Разметка штроб и лазерная разметка |
| `BY_DB_CIRCUIT` | По группе/фазе щита `DB` (`dbWayId`, `L1/L2/L3`) | Контроль цепей и баланса фаз |

**Бейдж высоты.** В режиме `BY_SYSTEM` рядом с пином показывается цветной бейдж высоты (`H1400`, `H600`, `H1600`) **только** если `z_top_m` отличается от этажного стандарта: стандартная верхняя отметка розетки/выключателя бейдж не получает. Формально: бейдж показан $\iff z_{top}\ne z_{default}(\text{kind},\text{floor})$, где $z_{default}$ — `socketTopDefault` для розеточных механизмов и `switchTopDefault` для выключателей (разд. 3.8). В режиме `BY_HEIGHT_TOP_Z` бейджи не нужны: пояс виден по цвету.

### 3.5. Цвета труб: «земля внизу, небо наверху»

| Слой | Цвет | Правило входа в коробку | Токен |
| :--- | :--- | :--- | :--- |
| `FLOOR_RED` | красный | Труба из пола/стяжки; на диаграммах коробки **всегда заходит снизу** | токен красной гофры (`DESIGN.md`) |
| `CEILING_BLUE` | синий | Труба по потолку; на диаграммах коробки **всегда заходит сверху** | токен синей гофры (`DESIGN.md`) |

Смена слоя ребра меняет геометрию входа на SVG-схемах `Node X-Ray` (разд. 10) и плечи $\Delta Z$ (разд. 1.4).

### 3.6. Лазерная разметка

1. `STAGE_1_BOXES` выдаётся с картой высот: каждая коробка помечена `z_top_m`, поясом и штампом `[‾‾]`.
2. Для круглых отверстий (`Openings & BWIC`) выдаётся отметка `z_center_m` со штампом `CL`.
3. Проверка лазером после штукатурки (`LASER_ALIGNMENT_CHECK`: веха `LASER_AFTER_PLASTER`, пункт `AXIS_MATCH_LASER`, `02`) — блокирующий пункт `milestone_checklist` `STAGE_1_BOXES`; отклонение по высоте от задания `> 5 mm` — отклонение приёмки (допуск — `Rules Engine`, ключ `box_height_tolerance_mm`).

### 3.7. Необязательный перевод «центр → верх» при импорте

Если дизайнер указал высоту до центра механизма, оператор выбирает при вводе:

| Режим | Формула | Примечание |
| :--- | :--- | :--- |
| `KEEP_DIM_AS_TOP` | $z_{top}=z_{dim}$ | Отметка уже верхняя |
| `CONVERT_CENTER_TO_TOP` | $z_{top}=z_{center}+35\ \text{mm}$ | Опциональный автопересчёт для модульных рамок стандартной высоты |
| `ROUND_TO_COMPANY_STANDARD` | $z_{top}=$ ближайшее значение из `company_height_grid_mm` | Привязка к сетке компании (например, шаг `50 mm`) |

Режим фиксируется в `rooms.elevation_conversion_mode` и в истории пина. Значения, введённые как `CENTER`, не сохраняются как центры: в БД остаётся только `z_top_m`.

### 3.8. Стандартные верхние отметки этажа

Этаж хранит `standard_top_heights`: `socket_top_default_mm` (типично `300` или `350`) и `switch_top_default_mm` (типично `900` или `1000`); значения задаются `FLOOR_DEFAULTS` (разд. 1.6). Новый пин получает отметку по умолчанию в зависимости от `kind`:

| `kind` | Значение по умолчанию |
| :--- | :--- |
| Розеточный механизм | `socket_top_default_mm` |
| Выключатель, диммер, панель | `switch_top_default_mm` |
| Термостат `HF`, пульт `AC` | Пояс 4 (`1350–1750`), по умолчанию `1500` |
| Мотор шторы/рольставни, коробка питания вытяжки | Пояс 5 (`1800+`) по значению пользователя; гильза `Wall HRV` — `CENTER_AXIS_FFL` (`z_center_mm`, разд. 3.3) |

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `Z_TOP_ABOVE_CEILING` | `ERROR` | $z_{top}\ge H_{ceil}$ |
| `Z_TOP_NEGATIVE_OR_ZERO` | `ERROR` | $z_{top}\le 0$ |
| `CENTER_DATUM_ON_RECT_BOX` | `ERROR` | Попытка сохранить `CENTER_AXIS_FFL` для прямоугольного корпуса |
| `TOP_DATUM_ON_CIRCULAR_OPENING` | `ERROR` | Попытка сохранить `TOP_OF_BOX_FFL` для круглого отверстия |
| `Z_IN_BAND_GAP` | `INFO` | `z_top` в зазоре между поясами |

---

## 4. Домен 1 — `Building & Backbone`

Домен 1 задаёт несущую структуру здания: этажи и масштаб, межэтажные стояки, реестр отверстий, магистральные носители и дерево щитов. Все остальные домены потребляют его геометрию через `Pass 1`/`Pass 2` и не импортируют соседние вкладки. Пять подвкладок: `Floors & Scale`, `Inter-Floor Risers`, `Openings & BWIC`, `Cable Trays & Trunking`, `DB Boards & ETEK/EAC`.

### 4.1. `Floors & Scale`

| Поле `floors` | Тип | Правило |
| :--- | :--- | :--- |
| `floor_index` | `int` | `-1` (подвал) ... `N`, `roof` — отдельный индекс; уникален в проекте |
| `name` | `text` | Подпись этажа |
| `pdf_page_ref` | `int` | Страница PDF с обмерным планом |
| `scale_px_per_m_e3` | `int` | Масштаб по двум точкам (разд. 1.3) |
| `default_ceiling_height_mm` | `int` | Высота потолка по умолчанию для комнат этажа |
| `slab_thickness_mm` | `int` | Толщина перекрытия (участвует в длине стояков) |
| `standard_top_heights` | `jsonb` | `socket_top_default_mm`, `switch_top_default_mm` (разд. 3.8) |
| `enabled_modules` | `text[]` | `SMART_RELAY`, `DALI`, `KNX` |
| `external_tail_m` | `int (mm)` | Внешний хвост трасс за рамкой PDF (ниже) |

**Высоты потолков.** `rooms.ceiling_height_mm` — из планов потолков (типично `2350–2700`); отличается от `default` — значение комнаты имеет приоритет. Высота потолка применяется к плечам $\Delta Z$ слоя `CEILING_BLUE` (разд. 1.4) и к оценке трудоёмкости потолочных трасс по `ceiling_type` (`PLASTER`, `DRYWALL`, `STRETCH`).

**`external_tail_m`.** Атрибут на **граничном пине** (`boundary_pin = true`), от которого трасса уходит за рамку PDF (внешний щит, бассейн, въезд, фасадная подсветка, ввод `EAC`). Значение хранится целым мм (`external_tail_mm`) на пине; для всех трасс, оканчивающихся в этом пине, $L_{raw}$ увеличивается на `external_tail_mm`. Значение по умолчанию — `0`; ограничения: `0 ≤ external_tail_mm ≤ 100 000`.

**Привязка развёрток к комнатам.** Каждая комната хранит `elevation_pdf_pages[]` (ссылки на страницы развёрток стен) и `as_built_photos[]` (фото укладки труб, штроб, ниш БП для `As-Built Photo Gate`). Развёртки используются для вычисления `z_top_m` пинов комнаты (разд. 3.7) и показываются во вкладке комнаты, `Node X-Ray` и полевых листах.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `CEILING_HEIGHT_OUT_OF_RANGE` | `WARNING` | `ceiling_height_mm < 2200` или `> 6000` |
| `EXTERNAL_TAIL_ON_INTERIOR_PIN` | `WARNING` | `external_tail_mm > 0` у пина, не отмеченного как граничный |
| `EXTERNAL_TAIL_OUT_OF_RANGE` | `ERROR` | Значение вне `0..100000` |
| `ROOM_ELEVATION_LINK_MISSING` | `WARNING` | У комнаты с пинами выше пояса 3 нет страницы развёртки |
| `FLOOR_INDEX_DUPLICATE` | `ERROR` | Дублирующийся `floor_index` |

### 4.2. `Inter-Floor Risers`

Стояк (`risers`) — вертикальный носитель трасс между этажами.

| Поле | Правило |
| :--- | :--- |
| `riser_code` | Уникальный код (`R-01`, ...) |
| `segregation_class` | `LV_POWER` (силовые `230/400 V`) или `SELV_ELV` (`KNX`, `DALI`, слаботочка, датчики) |
| `from_floor_index`, `to_floor_index` | Крайние этажи стояка |
| `vertical_length_mm` | **Ручная** вертикальная длина участка; по умолчанию вычисляется подсказкой |
| `transit_floors[]` | Промежуточные этажи (`PASS_THROUGH`) |
| `sleeve_diameter_mm` | Диаметр гильзы (`32–50` для силовых стояков, `PV`/`EV`) |

**Расчётная подсказка вертикальной длины.**

$$V_{suggest}=\sum_{i=a}^{b-1}\bigl(H_{ceil,i}+T_{slab,i}\bigr)+\text{tail}_{riser}$$

Пользователь вправе ввести `vertical_length_mm` вручную; при расхождении с подсказкой более `1000 bps` выставляется `RISER_LENGTH_MISMATCH` (`WARNING`). Для длин трасс используется введённое значение.

**`PASS_THROUGH`.** Если стояк пересекает промежуточный этаж, на плане этого этажа ставится **транзитный маркер** (`RISER_TRANSIT_MARKER`) в точке пересечения. Жилы такого стояка **не оконцовываются** на промежуточном этаже и не получают хвостов; пин транзита занимает место в плане, чтобы не допустить ставки мебели/ниши/перекрытий. Маркер обязателен: стояк без маркера на промежуточном этаже блокирует утверждение.

**Сегрегация.** Силовые (`LV_POWER`) и слаботочные/безопасные (`SELV_ELV`) жилы укладываются в **отдельные** стояки (разные трубы/лотки или разные отсеки одного лотка с `Divider`, разд. 4.4). Любая попытка поместить `SELV_ELV` жилу в стояк `LV_POWER` блокируется. `KNX TP` и `DALI` — класс `SELV_ELV`.

**`Vertical Stairwell & Riser View`** (`vertical_riser_view`). Автогенерируемый вертикальный лист шахты и лестниц: разрез по этажам с каждым стояком, отметками `z`, гильзами, транзитными маркерами, лотками шахты, стояками `SELV_ELV` и `LV_POWER`, заполнением и $C_g$ ключевых участков; лист входит в `Field Execution Pack` и `Client & Field Sheets` (разд. 9).

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `RISER_SEGREGATION_VIOLATION` | `ERROR` | В стояке `LV_POWER` проложена жила `SELV_ELV` или наоборот в одном отсеке без `Divider` |
| `RISER_TRANSIT_MARKER_MISSING` | `ERROR` | Нет маркера `PASS_THROUGH` на промежуточном этаже |
| `RISER_LENGTH_MISMATCH` | `WARNING` | Ручная длина расходится с подсказкой более `1000 bps` |
| `RISER_SLEEVE_TOO_SMALL` | `ERROR` | Заполнение стояка > `conduit_fill_max_bps` для заданного `sleeve_diameter_mm` |
| `RISER_VERTICAL_LENGTH_MISSING` | `ERROR` | Стояк без ручной/расчётной длины |

### 4.3. `Openings & BWIC`

`openings` — единый реестр круглых отверстий: стеновые рекуператоры, вытяжные вентиляторы, гильзы стояков, проходы трасс через бетон/кирпич/блок. Высота — только `z_center_m` (`CENTER_AXIS_FFL`, штамп `CL`, разд. 3.2).

| Поле | Значения |
| :--- | :--- |
| `opening_kind` | `WALL_HRV`, `EXTRACTOR_FAN`, `RISER_SLEEVE`, `CONDUIT_PASSAGE`, `TRAY_PASSAGE`, `EXTERIOR_SERVICE_SLEEVE` (гильзы `EV` / `PV` и вводов) |
| `host_material` | `REINFORCED_CONCRETE`, `MASONRY_BRICK` (кирпич и блок), `DRYWALL` |
| `diameter_mm` | Диаметр отверстия |
| `z_center_m` / `z_center_mm` | Ось от чистого пола |
| `executed_by` | `BUILDER_BWIC` (по умолчанию) или `DK_INHOUSE` |
| `linked_node_id` | Ссылка `1:1` на узел `WALL_RECUPERATOR`/`WC_EXTRACTOR_FAN` (для их отверстий) |
| `status` | ENUM `opening_status` — все 7 состояний таблицы переходов ниже |

**Режим `BUILDER_BWIC` (по умолчанию).** Отверстие выполняют строители. В смете строка `0.00 €` (`0 cents`), в `Domain 6` генерируется **`Builders-Work Schedule`**: перечень отверстий по этажам/комнатам с `z_center_m`, диаметром, материалом стены, привязкой к осям и штампом `CL`. На полевом этапе статус `BUILDER_HOLE_READY` ставится исполнителем после проверки отверстия (диаметр, положение, ось, отсутствие арматуры) с фото; слепок `[CTR-05]` передаёт `builder_hole_ready` в `Node 1`.

**Режим `DK_INHOUSE` (платный SKU).** Собственное сверление выбирается как платный SKU (бетон/кирпич) `FIELD_LABOR` + расходники `MATERIAL_SUPPLY`. Допустимо **строго** при выполнении предиката:

$$\text{DK\_INHOUSE\_ALLOWED}\iff \text{diameter\_mm}\le 32\ \wedge\ \text{host\_material}\in\{\text{REINFORCED\_CONCRETE},\text{MASONRY\_BRICK}\}$$

Предикат принуждается одинаково в DDL `CHECK` (`openings`, разд. 14.3) и в Zod `.superRefine()` (`OpeningClaim`, разд. 11.3).

Для `diameter_mm > 32` режим принудительно `BUILDER_BWIC`, выбор `DK_INHOUSE` блокируется. Для `DRYWALL` `DK_INHOUSE` не имеет платного SKU (вырез в ГКЛ входит в обычный труд `STAGE_1_BOXES`/`STAGE_2_CONTAINMENT`).

**Связь `1:1` с `Wall HRV` и вытяжными вентиляторами.** Каждый узел `WALL_RECUPERATOR` и `WC_EXTRACTOR_FAN` (разд. 6.2) **обязан** иметь ровно одно отверстие в реестре, и каждое отверстие `WALL_HRV`/`EXTRACTOR_FAN` — ровно один владелец-узел. Создание/удаление узла создаёт/удаляет отверстие; перенос узла переносит отверстие; диаметр берётся из паспорта прибора. Нарушение `1:1` блокирует утверждение.

**Статусы отверстия (ASCII-таблица переходов):**

| Событие | Из | В | Guard |
| :--- | :--- | :--- | :--- |
| `CREATE_OPENING` | — | `PLANNED` | Диаметр, материал, `z_center_m` заданы |
| `SCHEDULE_FOR_BUILDER` | `PLANNED` | `IN_BUILDERS_SCHEDULE` | `executed_by = BUILDER_BWIC` |
| `MARK_BUILDER_HOLE_READY` | `IN_BUILDERS_SCHEDULE` | `BUILDER_HOLE_READY` | Полевая проверка с фото (`Node 2`) |
| `REJECT_BUILDER_HOLE` | `IN_BUILDERS_SCHEDULE`, `BUILDER_HOLE_READY` | `HOLE_REJECTED` | Диаметр/ось вне допуска или арматура |
| `RESCHEDULE_FOR_BUILDER` | `HOLE_REJECTED` | `IN_BUILDERS_SCHEDULE` | Выдано новое задание строителям |
| `SWITCH_TO_INHOUSE` | `PLANNED`, `IN_BUILDERS_SCHEDULE`, `HOLE_REJECTED` | `DK_INHOUSE_PLANNED` | `DK_INHOUSE_ALLOWED` истинно |
| `DRILL_INHOUSE_DONE` | `DK_INHOUSE_PLANNED` | `DK_INHOUSE_DONE` | Приёмка `STAGE_2_CONTAINMENT` |
| `CANCEL_OPENING` | любой, кроме `*_DONE` | `CANCELLED` | Отмена владельца (разд. 2.4) |

Допуски: отклонение оси `z_center_m` — `<= 10 mm` по высоте и `<= 15 mm` по горизонтали, диаметр — `+5/-0 mm` (`Rules Engine`: `opening_axis_tolerance_mm`, `opening_diameter_tolerance_mm`).

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `OPENING_INHOUSE_DIAMETER_EXCEEDED` | `ERROR` | `DK_INHOUSE` при `diameter_mm > 32` |
| `OPENING_INHOUSE_WALL_NOT_MASONRY` | `ERROR` | `DK_INHOUSE` платный SKU для `DRYWALL` |
| `OPENING_OWNER_LINK_BROKEN` | `ERROR` | Нарушено `1:1` с `WALL_RECUPERATOR`/`WC_EXTRACTOR_FAN` |
| `OPENING_CENTER_DATUM_REQUIRED` | `ERROR` | Высота задана без `CENTER_AXIS_FFL` |
| `OPENING_REBAR_RISK` | `WARNING` | Отверстие в железобетонной стене без отметки о сканировании арматуры (для `DK_INHOUSE`) |
| `BUILDER_HOLE_NOT_READY_BEFORE_STAGE_2` | `WARNING` | `STAGE_2_CONTAINMENT` по трассе через отверстие начат при статусе `!= BUILDER_HOLE_READY` |

### 4.4. `Cable Trays & Trunking`

Лотки (`trays`) и короба — общие магистральные носители. Трассы сходят на лоток и покидают его в **точках схода** `Drop Nodes` (`tray_drop_nodes`): узел с координатой, отметкой и ссылкой на ветку-ответвление (`spur`) к потребителю/коробке.

```
 DB ===[ trunk tray 200x60 ]==========[ Drop Node D1 ]=========[ Drop Node D2 ]==== end
                                            |                         |
                                          spur S1                   spur S2
                                            |                         |
                                         room box                  room box
```

**Расчёт заполнения.** Для носителя с внутренней площадью $A_{usable}$ и набором кабелей $i$ с внешними площадями $A_i$:

$$\text{fill}_{bps}=\left\lceil\frac{\sum_i A_i\cdot 10000}{A_{usable}}\right\rceil,\qquad A_i=\text{outer\_area\_mm2\_x100}_i/100$$

(внешние площади кабелей/жил — таблицы `cy_bs7671.ts`, разд. 12). Для труб тот же расчёт использует $A_{usable}$ = внутренняя площадь трубы `Ø16/20/25/32 mm`.

| Порог (`Rules Engine`) | Значение по умолчанию | Применение |
| :--- | :--- | :--- |
| `conduit_fill_max_bps` | `4000` | Труба: допустимое заполнение (диапазон нормативов `40–45 %`) |
| `tray_fill_max_bps` | `4500` | `TRAY_OVERFLOW` |
| `tray_underutilized_bps` | `1500` | `TRAY_UNDERUTILIZED` |
| `conduit_long_run_mm` | `10000` | Длинный участок для проверки изгибов |
| `conduit_max_bends_90` | `2` | Число поворотов `90°` на длинном участке без протяжной коробки |

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `TRAY_OVERFLOW` | `ERROR` | `fill_bps > tray_fill_max_bps` — решатель предлагает следующий типоразмер ряда |
| `TRAY_UNDERUTILIZED` | `WARNING` | `fill_bps < tray_underutilized_bps` **и** при следующем меньшем типоразмере `fill_bps <= tray_fill_max_bps` (т. е. лоток можно уменьшить) |
| `EMPTY_TRAY_SPUR` | `WARNING` | Ответвление (`spur`) от `Drop Node` не содержит ни одной жилы |
| `CONDUIT_FILL_EXCEEDED` | `ERROR` | `fill_bps > conduit_fill_max_bps` для трубы; решатель увеличивает диаметр (`16 → 20 → 25 → 32`) или добавляет параллельную трубу |
| `CONDUIT_MAX_BENDS_EXCEEDED` | `WARNING` | Участок `>= conduit_long_run_mm` содержит более `conduit_max_bends_90` поворотов `90°` без протяжной коробки |

**Перегородка `Divider` (`Band I` / `Band II`).** Силовые жилы (`Band II`: `230/400 V`, `LV_POWER`) и безопасные/слаботочные (`Band I`: `SELV_ELV`, `KNX`, `DALI`, данные, датчики, `LED_DC_LOW_VOLT`) в одном носителе разделяются продольной перегородкой:

| Условие | Действие |
| :--- | :--- |
| В лотке присутствуют жилы обоих диапазонов | Автодобавление `Divider` (по длине участка) в `containment_assembly`, площадь делится на два отсека; заполнение считается **по отсекам** |
| Присутствует один диапазон | `Divider` не добавляется и снимается из BOM |
| Нет места на перегородку (ширина `< ширина_минимум_двух_отсеков`) | `TRAY_DIVIDER_NO_SPACE` (`ERROR`) — требуется следующий типоразмер или отдельный лоток |
| Жила не отнесена к диапазону | `WIRE_BAND_UNCLASSIFIED` (`ERROR`) |

**Групповой коэффициент нагрева $C_g$.** Для группы цепей, проложенных вместе (в одной трубе или на одном лотке без свободного пространства), номинальная длительно допустимая токовая нагрузка кабеля снижается:

$$I_z=I_t\cdot C_a\cdot C_g,\qquad I_b\le I_n\le I_z$$

Значения $C_g$ — по таблице группировки `BS 7671` (`cy_bs7671.ts`); для числа цепей $n$ берётся значение для ближайшего **не меньшего** табличного $n$ (консервативно):

| $n$ цепей | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 12 | 16 | 20 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| $C_g$, bps | `10000` | `8000` | `7000` | `6500` | `6000` | `5700` | `5400` | `5200` | `5000` | `4500` | `4100` | `3800` |

Пример: `n = 10` → табличное значение для `n = 12` → `4500 bps`. Проверка выполняется для каждой общей трассы после каждого изменения; сечение жилы повышается ступенчато из ряда `1.0 / 1.5 / 2.5 / 4.0 / 6.0 / 10.0 / 16.0 / 35.0 mm²`, пока не выполнится $I_n\le I_z$.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `CG_DERATING_UNDERSIZED` | `ERROR` | $I_n>I_z$ при выбранном сечении после применения $C_g$ |
| `CG_CIRCUIT_COUNT_CHANGED` | `INFO` | После `Purge Domain` число цепей на трассе изменилось, $C_g$ пересчитан |
| `TRAY_CAPACITY_BY_BAND_EXCEEDED` | `ERROR` | Заполнение отсека `Band I` или `Band II` выше порога |

### 4.5. `DB Boards & ETEK/EAC`

#### 4.5.1. Дерево щитов

Щиты образуют произвольное дерево `distribution_boards` (глубина не ограничена; ссылки `parent_board_id`).

```
 EAC Supply Intake / Meter   (+ опц. Generator / Changeover, UPS, PV)
              |
          DB-MAIN (DB 0)
              +-- DB-GF
              +-- DB-1F
              +-- DB-ROOF
              +-- DB-POOL
              +-- DB-LED
```

| Параметр щита | Правило |
| :--- | :--- |
| Корень | `EAC Supply Intake / Meter` (счётчик/ввод), далее `DB-MAIN` |
| Питающий кабель субщита | `supply_cable_spec` (`4Cx10mm2 SWA/XLPE90/Cu, LSZH`, CPC — броня); сечение подбирается по нагрузке, $C_a$, $C_g$, падению напряжения |
| Фазность | `1P` или `3P_TPN` |
| Вводной аппарат | `ISOLATOR`, `MCCB`, `RCD_TIME_DELAYED`; полюса `2/3/4`; номинал `40/63/80/100/125/160/250 A` |
| Фазные нагрузки | Накопление по `L1/L2/L3` с каскадным суммированием вверх по дереву |

Каждый щит имеет `floor_id`, положение пина (`z_top_m` — верхний край корпуса), `enclosure` (размеры) и `niche` (ручные размеры ниши). Хвост `tail_db_mm = 1500` применяется к каждому концу жилы в щите (разд. 1.4).

#### 4.5.2. Система заземления: `TT` (Кипр) и $Z_e$

По умолчанию — `earthingSystem = TT_CYPRUS_EAC` (электрод заземления потребителя, `Z_e`). Допускаются `TN_C_S`, `TN_S` с явным выбором. Для `TT`:

$$R_A\cdot I_{\Delta n}\le 50\ \text{V}\ \Rightarrow\ R_{A,max}=\left\lfloor \frac{50\,000}{I_{\Delta n}\ [\text{mA}]}\right\rfloor\ \Omega$$

| $I_{\Delta n}$ вводного селективного УЗО | $R_{A,max}$, Ω |
| :--- | :--- |
| `100 mA` | `500` |
| `300 mA` | `166` |
| `500 mA` | `100` |
| `30 mA` (конечные `RCBO`) | `1666` |

$R_A$ — сопротивление заземлителя плюс защитных проводников (`z_e_ohm` вносится/измеряется). Превышение блокирует утверждение (`TT_EARTH_RESISTANCE_EXCEEDED`). Для `TT` вводной аппарат — **селективное УЗО с задержкой** `100–500 mA` (`rcdDelayMs = 100 | 1000`) для защиты фидеров; для `TN` (если выбрано) УЗО на вводе не обязательно, но селективность контролируется.

**`SPD 3+1`.** Для `TT` Кипра УЗИП подключается по схеме `3+1` (три фазных ограничителя и разрядник `N–PE`) через защитный автомат `MCB 4P 40 A` или `63 A`; `connection = '3+1'` обязательно, вариант `4+0` блокируется при `TT_CYPRUS_EAC`. Тип — `T1_T2`, `T2` или `T2_T3` (по условиям здания).

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `TT_EARTH_RESISTANCE_EXCEEDED` | `ERROR` | `z_e_ohm > R_A_max` для выбранного $I_{\Delta n}$ |
| `TT_INCOMER_NOT_SELECTIVE` | `ERROR` | При `TT_CYPRUS_EAC` вводной аппарат не `RCD_TIME_DELAYED` |
| `SPD_CONNECTION_NOT_3_PLUS_1` | `ERROR` | `TT_CYPRUS_EAC` с `connection != '3+1'` |
| `SPD_BACKUP_MCB_INVALID` | `ERROR` | Резервный автомат УЗИП не `MCB 4P 40/63 A` (для `3+1`) |

#### 4.5.3. Нумерация групп и автоподбор защиты

| Режим | Нумерация | Пример |
| :--- | :--- | :--- |
| `TPN Vertical Spine` | `k.L1, k.L2, k.L3` для $k=1\dots N$ (вертикальный столбец гребёнки по фазам) | `1.L1, 1.L2, 1.L3, 2.L1, ...` |
| `SPN` | `Way 1 ... N` | `1, 2, 3, ...` |

Для каждой группы (`db_ways`) защита подбирается детерминированно:

| Вид нагрузки | Защита | Сечение жилы |
| :--- | :--- | :--- |
| Освещение | `RCBO C 1P 6/10 A, 6 kA, 30 mA, Class A (Inst)` | `1.0` (по умолчанию) / `1.5 mm²` |
| Розеточная радиаль | `RCBO C 1P 20 A` | `2.5 mm²` |
| `32A Ring Final Circuit` | `RCBO C 1P 32 A` | `2.5 mm²` |
| Выделенная линия `16–32 A` | `RCBO C 1P 16/20/32 A` | `2.5/4.0/6.0 mm²` |
| Трёхфазная нагрузка | `RCBO 4P` или `MCB 4P + RCD 30 mA Class A` | по расчёту |

Номинал: $I_b=\left\lceil \dfrac{P_W\cdot 1000}{230}\right\rceil\ \text{mA}$ (однофазная нагрузка; для трёхфазной $I_b=\lceil P_W\cdot 1000/(\sqrt3\cdot 400)\rceil$, `isqrt`-реализация). $I_n$ — наименьшее значение ряда `{6, 10, 16, 20, 32, 40, 45, 63}` с $I_n\ge I_b$ с учётом коэффициента разновременности `diversity_bps` (`Rules Engine`), затем проверка $I_n\le I_z$ по $C_a$, $C_g$ и падения напряжения. Кривая — `C` по умолчанию; `B`/`D` — по явному выбору. Отключающая способность `6 kA` (допускается `10`, `16 kA` для щитов у ввода). В щитовые линии можно добавить встроенное управление (`CONTACTOR`, `TIMER`, `IMPULSE_RELAY`).

**Падение напряжения AC.** Лимит: освещение $\le 3\%$ ($6.9\ \text{V}$), силовые линии $\le 5\%$ ($11.5\ \text{V}$) по инженерной длине $L_{eng}$:

$$\Delta V_{AC}=\frac{(mV/A/m)\cdot I_b\cdot L_{eng}[\text{m}]}{1000}$$

Таблица `mV/A/m` — `cy_bs7671.ts`. Максимальная инженерная длина цепи `maxEngineeringLengthM` — решение неравенства $\Delta V_{AC}\le \Delta V_{max}$ относительно $L_{eng}$ (вносится в `ElectricalOM`).

**Резервные группы `SPARE`.** В каждом щите автоматически резервируется `+20 %` от занятых мест, выраженное как `spare_ways_bps = 2000`:

$$N_{spare}=\left\lceil \frac{N_{used}\cdot 2000}{10000}\right\rceil$$

Для `TPN` резервные места распределяются по фазам по кругу `L1 → L2 → L3` начиная с наименее загруженной фазы, чтобы сохранить баланс. Каждая `SPARE` группа — полноценная `db_ways` запись (`is_spare = true`, `circuitCode = 'SPARE'`) и учитывается в габарите.

#### 4.5.4. Автобалансировка фаз `L1 / L2 / L3`

Детерминированная жадная балансировка однофазных нагрузок на трёхфазном щите (LPT):

1. Зафиксированные вручную цепи (`phase_locked = true`) назначаются своим фазам первыми.
2. Трёхфазные (`3P`, `RCBO 4P`) цепи добавляют `P/3` в каждую фазу.
3. Остальные однофазные цепи сортируются по убыванию подключённой мощности $P_W$; при равенстве — по возрастанию `circuit_code`, затем `id`.
4. Каждая цепь назначается фазе с минимальной накопленной нагрузкой; при равенстве — по порядку `L1 < L2 < L3`.

```
function balancePhases(circuits, phaseLoads = {L1:0n, L2:0n, L3:0n}):
  locked   = circuits.filter(c => c.phaseLocked)
  threeP   = circuits.filter(c => c.is3P)
  free     = circuits.filter(c => !c.phaseLocked && !c.is3P)
                     .sort((a,b) => b.watts - a.watts
                                 || cmp(a.circuitCode, b.circuitCode)
                                 || cmp(a.id, b.id))
  for c in locked: phaseLoads[c.phase] += c.watts
  for c in threeP: for p in [L1,L2,L3]: phaseLoads[p] += c.watts / 3   // остаток: к L1, затем L2
  for c in free:
      p = argmin(phaseLoads, tieBreak: L1 < L2 < L3)
      c.phase = p
      phaseLoads[p] += c.watts
  return phaseLoads
```

Остаток от деления трёхфазной мощности на `3` (вт) присваивается фазам `L1`, затем `L2` (детерминированное правило остатка). Метрика дисбаланса:

$$\text{imbalance\_bps}=\left\lceil\frac{(P_{max}-P_{min})\cdot 10000}{P_{max}}\right\rceil$$

Порог `phase_imbalance_max_bps` (`Rules Engine`, по умолчанию `1500`). Ручная правка допустима в любой момент: цепь получает `phase_locked = true`, остальные пересчитываются; ручное решение, ухудшающее дисбаланс выше порога, не блокируется, а помечается.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `PHASE_IMBALANCE_EXCEEDED` | `WARNING` | `imbalance_bps > phase_imbalance_max_bps` |
| `PHASE_MANUAL_OVERRIDE_ACTIVE` | `INFO` | Есть цепи с `phase_locked = true` |
| `DB_WAY_OVERLOAD` | `ERROR` | $I_b>I_n$ |
| `DB_WAY_VOLTAGE_DROP_EXCEEDED` | `ERROR` | $\Delta V_{AC}$ выше лимита для типа нагрузки |
| `DB_NO_FREE_WAYS` | `ERROR` | Нужна новая группа, а свободных нет и размер корпуса не позволяет |

#### 4.5.5. Габарит корпуса и ниши (ручная проверка)

Размер ниши вводится **вручную** (`niche_w_mm`, `niche_h_mm`, `niche_d_mm`); система только проверяет:

$$M_{req}=\left\lceil\frac{\sum_j w_j\cdot(10000+2000)}{10000}\right\rceil\ \text{модулей},\qquad M_{cap}=\text{rows}\cdot\text{modules\_per\_row}$$

где $w_j$ — ширина аппарата $j$ в модулях (`1P RCBO` — `2` модуля для компактного корпуса `RCBO`, если иное не задано каталогом; `MCB 4P` — `4`; `Shelly Pro 2PM` — по каталогу; `Shelly Plus 2PM` + DIN-кронштейн — по габариту кронштейна). Условие: $M_{cap}\ge M_{req}$. Для ниши: $niche_w\ge encl_w+2c$, $niche_h\ge encl_h+2c$, $niche_d\ge encl_d$, где $c$ — зазор `niche_clearance_mm` (`Rules Engine`).

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `DB_ENCLOSURE_TOO_SMALL` | `ERROR` | $M_{cap}<M_{req}$ |
| `DB_NICHE_TOO_SMALL` | `ERROR` | Ниша не вмещает корпус с зазором |
| `DB_NICHE_NOT_ENTERED` | `WARNING` | Ниша не введена вручную |

#### 4.5.6. Умные DIN-модули и `Shelly`

| Модель (`model`) | Размещение | Требование BOM |
| :--- | :--- | :--- |
| `SHELLY_PRO_2PM` | Нативная DIN-рейка | Отдельный SKU кронштейна не нужен |
| `SHELLY_PLUS_2PM_WITH_DIN_ADAPTER` | `Plus 2PM` + `DIN Rail Mount Bracket` | **Отдельный** закупочный SKU кронштейна, добавляется автоматически (`requiresSeparateDinBracketSku = true`) |
| `IMPULSE_RELAY`, `CONTACTOR`, `TIMER` | DIN | Каталожные SKU |

При щитовом размещении оператор выбирает вариант; смена модели автоматически добавляет/убирает кронштейн и пересчитывает габарит (разд. 4.5.5).

#### 4.5.7. Экспорт `ElectricalOM` для инженеров `ETEK` / `EAC`

Из утверждённой версии сметы формируется пакет `ETEK / EAC Consulting Engineer Pack` (`electricalom_export`):

| Документ | Содержание |
| :--- | :--- |
| `SLD Schematics PDF` | Однолинейные схемы ввода и всех щитов `DB`: `TPN (k.L1..k.L3)` или `SPN`, система `TT`, вводной аппарат/селективное УЗО, `SPD 3+1`, все `RCBO Class A (Inst)`, контакторы/таймеры, марки кабелей + `CPC`, резервы `SPARE`, штамп с полем под печать инженера `ETEK` |
| `EAC Circuit-Tagged Floor Plans PDF` | Чистые планы с адресными метками (`DB-GF / 1.L1 [S1]`) у каждого потребителя и шкафа БП |
| `ElectricalOM Load & Length Schedule` (`XLSX` / `CSV`) | Ведомость мощностей, фазных токов `L1/L2/L3`, способов прокладки, $L_{eng}$ по цепям |

Колонки `Load & Length Schedule`: `db_id`, `way_number`, `phase`, `circuit_code`, `description`, `protection`, `rating_a`, `curve`, `breaking_ka`, `rcd_ma`, `rcd_class`, `cable_construction`, `live_mm2`, `cpc_mm2`, `ref_method`, `topology`, `connected_load_w`, `ib_ma`, `ig_derated_ma`, `l_eng_m`, `max_eng_length_m`, `delta_v_v`, `delta_v_bps`. Пакет **не содержит денег** (`ENGINEERING_VIEW`, `[INV-04]`); его подготовка — услуга `ENGINEERING_SERVICE`. Печать и подпись инженера `ETEK` выполняются вне системы.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `ETEK_EXPORT_ERRORS_PENDING` | `ERROR` | Экспорт запрошен при непогашенных `ERROR`-тревогах щитов |
| `ETEK_EXPORT_FROM_UNAPPROVED_VERSION` | `ERROR` | Экспорт из версии сметы со статусом, отличным от `APPROVED` |

---

## 5. Домен 2 — `Lighting & Shading`

Домен 2 охватывает освещение `230 V`, низковольтные LED-контуры, подсветку лестниц и привода штор/рольставней. Вкладки: `Lighting & Switches`, `LED Drivers`, `Staircase Lighting`, `Blinds & Shutters`. Каждая вкладка отдаёт `ResourceClaim` (коробка, донорская цепь `DB`, трасса `A → B`, отверстие) и не импортирует соседние вкладки (`[INV-07]`).

### 5.1. `Lighting & Switches`

#### 5.1.1. Четыре детерминированных профиля обвязки

Профиль (`SwitchingProfile`) выбирается на пост выключателей. Раскладка жил, число труб и BOM определяются таблицей; ручной ввод состава жил запрещён.

| Профиль | Автоматическая раскладка жил | Влияние на BOM |
| :--- | :--- | :--- |
| `CLASSIC_1W_2W_INT` | `1` пост: $L\to SL$. `2` поста: $L$ в пост A, пара перемычек `2W-A/B` ($2\times1.0$ или $2\times1.5\ \text{mm}^2$) между A и B, $SL$ из B к нагрузке. `3+` постов: цепочка пар перемычек через `Intermediate` (`INT`): одна пара на каждую связь, всего $k-1$ пар на $k$ постов | Механизмы `1W`, `2W`, `INT`; обычные коробки с кольцами по разд. 3.1 |
| `PUSH_DIN_RELAY` | Все посты — звонковые кнопки `Push NO` в параллель: между постами и до `DB` идут только `2` жилы ($L+PB$). Силовая часть ($SL+N+E$) идёт к нагрузке **от `DB`** | Кнопки `Push`, импульсное реле / контактор / DIN-диммер в `DB` |
| `PUSH_BOX_SMART_MODULE` | Инженер указывает пост-хост модуля. Решатель гарантирует приход $L+N+E$ в хост-коробку; из хоста идёт $SL$ к нагрузке; от остальных постов к хосту — пара ($L+PB$) | Реле/диммер (`Shelly`) + кнопки `Push`; хост-коробка получает кольцо `EXT_RING_10MM` (`58`/`68 mm`, разд. 3.1) |
| `BUS_KNX_DALI` | Силовые перемычки между постами отсутствуют. К постам идёт только шина (`KNX TP` или `DALI`, класс `SELV_ELV`), нагрузка подключается к актуатору в `DB` или в `DALI`-шлейф | Шинный кабель, панели, актуаторы/драйверы |

**Состав жил по роли ребра (`CLASSIC_1W_2W_INT`, $k$ постов):**

| Роль ребра | Жилы (тег, цвет `BS 7671`) | Сечение |
| :--- | :--- | :--- |
| `FEED_TO_POST_1` (`DB` → пост A) | $L$ (коричневый), $E$ (зелёно-жёлтый, для металлической коробки) | `1.0` (по умолчанию) / `1.5 mm²` |
| `POST_LINK` (между постами) | `2W-nA`, `2W-nB` (чёрный/серый с коричневым кембриком на концах) | как у $L$ |
| `POST_TO_LOAD` (последний пост → нагрузка) | $SL$ (коричневый) | как у $L$ |
| `LOAD_SUPPLY` (`DB` или шлейф группы → нагрузка) | $N$ (синий), $E$ (зелёно-жёлтый) | `1.0` / `1.5 mm²` |

В профиле `PUSH_DIN_RELAY` `FEED_TO_POST_1` и `POST_LINK` содержат `L` и `PB-n`; $SL$ приходит от `DB`. В профиле `PUSH_BOX_SMART_MODULE` ребро `HOST_FEED` содержит $L$, $N$, $E$, ребро `HOST_TO_LOAD` — $SL$ (+ $N$, $E$, если нагрузка питается через хост), ребро `POST_TO_HOST` — $L$ и `PB-n`.

**Сечения Кипра для освещения.** По умолчанию `1.0 mm²` для одножильных проводов в трубах; допускается `1.5 mm²`. Решатель выбирает наименьшее сечение из `{1.0, 1.5}`, для которого одновременно $I_n\le I_z$ (с $C_a$, $C_g$, разд. 4.4) и $\Delta V_{AC}\le 3\%$ ($6.9\ \text{V}$); если $1.5\ \text{mm}^2$ недостаточно, группа делится на две цепи (`LIGHTING_GROUP_SPLIT_REQUIRED`).

**Маркеры групп.** Группа светильников `230 V` отображается **одним маркером на группу** с числом точек (`16`, `9x D` для диммируемых); точки, разнесённые по разным ветвям труб, дробятся на отдельные маркеры (`26L`, `26R`). Если группа — низковольтная LED-лента, клавиша поста связывается напрямую с драйвером из вкладки `LED Drivers` (разд. 5.2); тег `LED-nn` связывает пост и зону.

**Теги жил (общий словарь, разд. 5.4):** `L<n>`, `N<n>`, `E`, `SL-<n>`, `2W-<n>A`/`2W-<n>B`, `PB-<n>`, `LED-<n>+`/`LED-<n>-`, `UP-<n>`/`DN-<n>`, `LP-FAN`.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `SWITCHING_PROFILE_UNSET` | `ERROR` | Пост без профиля обвязки |
| `PUSH_BOX_HOST_NOT_SELECTED` | `ERROR` | `PUSH_BOX_SMART_MODULE` без пост-хоста |
| `HOST_BOX_NO_NEUTRAL` | `ERROR` | В хост-коробку не доходит $N$ |
| `LIGHTING_GROUP_SPLIT_REQUIRED` | `WARNING` | Группа не укладывается в `3 %` падения при `1.5 mm²` |
| `LIGHTING_RCBO_RATING_INVALID` | `ERROR` | Номинал `RCBO` группы освещения вне `{6, 10}` |
| `BUS_ONLY_POST_HAS_POWER_CONDUCTOR` | `ERROR` | В профиле `BUS_KNX_DALI` на пост проложена силовая жила `230 V` |

### 5.2. `LED Drivers`

Единый реестр `led_drivers` содержит драйверы двух видов: `driver_kind ∈ {STRIP_ZONE, STAIRCASE_UNIT}`. Все драйверы подчиняются одним правилам мощности, места, протокола, питания и падения.

#### 5.2.1. Драйвер на том же этаже, что и лента

Драйвер **всегда** располагается на одном этаже со своими лентами:

$$\text{floor}(driver)=\text{floor}(strip)\ \Rightarrow\ \text{inter-floor DC runs}=0$$

Межэтажных DC-линий нет; питание драйвера `230 V` приходит стояком `LV_POWER` (разд. 4.2) или отдельной цепью `DB` этажа драйвера. Для `STAIRCASE_UNIT` правило относится к нижнему стартовому этажу (разд. 5.3).

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `LED_DRIVER_FLOOR_MISMATCH` | `ERROR` | Этаж драйвера не совпадает с этажом ленты |
| `LED_DC_INTER_FLOOR_RUN` | `ERROR` | Построено DC-ребро, пересекающее этаж |

#### 5.2.2. Подбор мощности и стандартный ряд

$$P_{req}=\left\lceil \frac{\bigl(\sum P_{strips}\bigr)\cdot(10000+2500)}{10000}\right\rceil\ \text{W},\qquad P_{driver}=\min\{R\in\{35,60,100,150,200,240,320\}: R\ge P_{req}\}$$

`headroom_bps = 2500` (запас на нагрев с учётом климата Кипра). Мощность зоны: $P_{zone}=\lceil L_{strip}[\text{mm}]\cdot w_{x10}/10000\rceil$ Вт, где $w_{x10}$ — удельная мощность в десятых долях Вт/м (`48`, `96`, `144`, `192`, `240`). Допустимая мощность ленты на драйвер ряда:

| Рейтинг драйвера, W | `35` | `60` | `100` | `150` | `200` | `240` | `320` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Макс. $\sum P_{strips}$, W (`R·10000/12500`) | `28` | `48` | `80` | `120` | `160` | `192` | `256` |

Если $P_{req}>320$, решатель разбивает зоны по нескольким драйверам жадным алгоритмом (сортировка зон по убыванию мощности, затем первая подходящая корзина; ничьи — по `id`); в одну корзину попадают только зоны с одним протоколом управления и напряжением.

#### 5.2.3. Зоны монтажа

| `mounting_zone` | Размещение | Эффект в BOM |
| :--- | :--- | :--- |
| `CENTRAL_PSU_CABINET` | Централизованный вентилируемый шкаф БП (гардеробная, серверная, кладовая, у `DB`) | Автодобавление вентилируемого бокса/перфорированной панели; группировка `cabinetGroupId`; хвост `tail_led_cabinet_mm` |
| `LOCAL_SERVICE_HATCH` | Ревизионный лючок потолка, ниша кондиционера, карниз | Ревизионный люк в BOM; хвост `tail_fixture_mm` у зоны |
| `FURNITURE_NICHE` | Цоколь кухни, верхний шкаф, тумба умывальника | Паспорт ниши фиксирует размеры; `Node X-Ray` показывает ниши |

#### 5.2.4. Протоколы управления

| `control_protocol` | Питание драйвера | Управление |
| :--- | :--- | :--- |
| `SWITCHED_230V` | Коммутируемая фаза `SL` (от выключателя или реле) + `N` + `E` | `On/Off` |
| `PHASE_CUT_TRIAC` | Диммирование по питанию `230 V` (стенной диммер или `Shelly Dimmer 2`) | Фазовое |
| `DALI_DT6_DT8` | Постоянное `230 V` + шина `DA+/DA-` | Адрес автоматически вносится в бюджет шины `DALI` (`1` для `DT6`, `1..2` для `DT8`) |
| `PWM_DC_CONTROLLER` | Постоянный БП `24 V` + низковольтный контроллер/диммер между БП и лентой (`Shelly Plus RGBW PM`, `Zigbee`/`KNX` CV-диммер) | `PWM` по DC-стороне |
| `STAIR_CASCADE_SENSOR` | Контроллер ступеней с входами датчиков движения `S` сверху и снизу марша | Каскад по ступеням |

Для постоянно запитанных драйверов (`DALI_DT6_DT8`, `PWM_DC_CONTROLLER`, а также любых драйверов в режиме постоянного питания) вводится правило локального отключения (разд. 6.2): автодобавление `3A Switched FCU` на питающей жиле драйвера.

#### 5.2.5. Паспорт зоны ленты (`led_strip_zones`)

| Поле | Значения |
| :--- | :--- |
| `circuit_label` | Метка зоны (`18в`, `13`, `4`) |
| `driver_id` | Питающий драйвер (`led_drivers.id`) |
| `strip_length_mm` | Длина ленты |
| `watts_per_m_x10` | `48`, `96`, `144`, `192`, `240` |
| `voltage_dc` | `12`, `24`, `48` |
| `channel_type` | `SINGLE_2C`, `CCT_3C`, `RGB_4C`, `RGBW_5C` (число жил кабеля: `2/3/4/5`) |
| `ip_rating` | `IP20`, `IP65`, `IP67` |
| `profile_type` | `RECESSED_ALU`, `SURFACE_ALU`, `CORNER_ALU`, `SHADOW_GAP`, `NONE_COVE` |
| `dc_feed_points_count` | $\ge 1$, вычисляется (разд. 5.2.6) |
| `selected_dc_cable_mm2` | `1.5`, `2.5`, `4.0` |
| `computed_dc_drop_mv` | Расчётное падение, mV |

**Профиль в BOM.** Для `profile_type != NONE_COVE`: погонаж профиля, рассеиватель, заглушки (`2` на кусок), крепёж (клипсы по `fastener_pitch_mm`). Кусок профиля — «хлыст» `2000` или `3000 mm`:

$$N_{sticks}(S)=\lceil L_{strip}/S\rceil,\qquad \text{waste}(S)=N_{sticks}(S)\cdot S-L_{strip}$$

Выбирается $S\in\{2000,3000\}$ с минимальным отходом; при равенстве — меньшее число хлыстов, затем $S=3000$. Углы (`CORNER_ALU`) и тени (`SHADOW_GAP`) считаются по длине сегментов.

#### 5.2.6. Двусторонняя запитка длинной ленты

Предельная длина одного куска ленты без дополнительной запитки зависит от напряжения:

| `voltage_dc` | `L_max` одного питания, mm |
| :--- | :--- |
| `12 V` | `3000` |
| `24 V` | `5000` |
| `48 V` | `10000` |

$$N_{feed}=\max\bigl(1,\lceil L_{strip}/L_{max}(V)\rceil\bigr)$$

При $L_{strip}>L_{max}$ решатель требует `>= 2` точки запитки (`2+ DC Feed Tails`: двусторонняя запитка или промежуточные вводы), чтобы исключить затухание яркости; число хвостов `LED-nn-T1`, `T2`, ... равно $N_{feed}$. Ток на один ввод: $I_{feed}=\lceil P_{zone}\cdot 1000/(V\cdot N_{feed})\rceil\ \text{mA}$.

#### 5.2.7. Сечение DC-линии и падение напряжения

Для линии DC используется инженерная длина $L_{eng,DC}$ (разд. 1.4) от драйвера до точки ввода:

$$\Delta V_{DC}=\frac{2\,L_{eng,DC}\,I_{DC}\,\rho_{Cu}}{S_{DC}}$$

В целых числах (`rho_cu_uohm_mm2_per_m = 17500`, $S_{x10}\in\{15,25,40\}$):

$$\Delta V_{mV}=\left\lceil\frac{20\cdot L_{eng,DC}[\text{mm}]\cdot I_{DC}[\text{mA}]\cdot 17500}{10^{9}\cdot S_{x10}}\right\rceil$$

Пример: $L=10000\ \text{mm}$, $I=4000\ \text{mA}$, $S=2.5\ \text{mm}^2$: $\Delta V=560\ \text{mV}$.

| Параметр | Значение |
| :--- | :--- |
| Рабочий лимит | `dc_drop_target_bps = 3333` (`0.8 V` при `24 V`; `0.4 V` при `12 V`; `1.6 V` при `48 V`) |
| Допустимый предел | `dc_drop_hard_bps = 4000` |
| Сечения (авто) | `2 x 1.5`, `2 x 2.5`, `2 x 4.0 mm²` (для `CCT`/`RGB`/`RGBW` — многожильный кабель с числом жил по `channel_type`) |

Алгоритм: перебрать $S\in\{1.5,2.5,4.0\}$; взять наименьшее, при котором $\Delta V\le V\cdot 3333/10000$; если оно не найдено, но $4.0\ \text{mm}^2$ даёт $\Delta V\le V\cdot 4000/10000$ — выбрать `4.0` и выставить `LED_DC_DROP_MARGINAL`; иначе — `LED_DC_DROP_EXCEEDED`. Предписание решателя: приблизить драйвер, увеличить число вводов $N_{feed}$, перейти на `48 V`.

#### 5.2.8. Питание первичной стороны

Первичная сторона `230 V AC`: трасса от `DB`/поста до драйвера кабелем `1.0` / `1.5 mm²`. Для постоянно запитанных БП — локальный изолятор `3A Switched FCU` (разд. 6.2). Для шкафа с драйверами от разных `RCBO` — раздельные нейтрали (разд. 5.4).

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `LED_DRIVER_RATING_SERIES_EXCEEDED` | `INFO` | $P_{req}>320$, зоны разделены на несколько драйверов |
| `LED_FEED_POINTS_REQUIRED` | `ERROR` | $L_{strip}>L_{max}(V)$ и `dc_feed_points_count < 2` |
| `LED_DC_DROP_MARGINAL` | `WARNING` | $\Delta V$ между `3333` и `4000 bps` при `4.0 mm²` |
| `LED_DC_DROP_EXCEEDED` | `ERROR` | $\Delta V>4000\ \text{bps}$ при `4.0 mm²` |
| `LED_PROTOCOL_MIXED_ON_DRIVER` | `ERROR` | Зоны с разными протоколами/напряжением на одном драйвере |
| `LED_PERMLIVE_PSU_NO_ISOLATOR` | `ERROR` | Постоянно запитанный БП без `3A Switched FCU` |
| `LED_DALI_ADDRESS_BUDGET_EXCEEDED` | `ERROR` | Адреса `DALI` превышают бюджет шины (валидатор — Domain 4) |

### 5.3. `Staircase Lighting`

`Staircase Unit` — единый узел подсветки марша, привязанный к **нижнему** (стартовому) этажу. Поштучные пины ступеней не создаются.

| Параметр | Правило |
| :--- | :--- |
| Якорь | `anchor_floor_index = start floor` (нижний этаж марша); драйвер и коллектор на этом этаже |
| `step_count` | Число ступеней, `step_count BETWEEN 2 AND 80` (одинаково в Zod `StaircaseUnitSpecSchema` и DDL `staircase_units`) |
| `step_strip_length_mm` | Длина ленты на ступень |
| `watts_per_meter_x10` | Удельная мощность |
| `tread_mm`, `riser_mm` | Проступь и подъём (для длины труб) |
| `distribution` | `FLEX_D16_FAN` (веер гофры `Ø16 mm` от коллекторной коробки) или `TRUNKING_50X50_SPINE` (пластиковый короб-хребет `50x50` под маршем) |
| Драйвер | Встроенная карточка записи `led_drivers` (`driver_kind = STAIRCASE_UNIT`, `control_protocol = STAIR_CASCADE_SENSOR`) |
| Датчики | Верхний и нижний датчики движения `S` |

**Мощность узла.** $P_{step}=\lceil step\_strip\_length\_mm\cdot w_{x10}/10000\rceil$ Вт; $P_{unit}=step\_count\cdot P_{step}$; драйвер подбирается по разд. 5.2.2.

**Вариант `FLEX_D16_FAN`.** От коллекторной коробки к каждой ступени идёт отдельная гофра `Ø16 mm` с DC-парой. Проверка площади коллектора:

$$A_{req}=\left\lceil\frac{step\_count\cdot a_{entry}(\varnothing16)\cdot(10000+stair\_collector\_fill\_headroom\_bps)}{10000}\right\rceil\ \text{mm}^2,\qquad A_{collector}\ge A_{req}$$

где $a_{entry}$ — площадь ввода гофры `Ø16` (`Rules Engine`, `collector_entry_area_mm2`, по умолчанию `400`), `stair_collector_fill_headroom_bps` — запас заполнения коллектора из `rules_versions.parameters` (по умолчанию `2500`). Если один коллектор не подходит, решатель выбирает больший типоразмер каталога; если и он мал — разбивает веер на $n_{collectors}=\lceil A_{req}/A_{max}\rceil$ коллекторов; если не удаётся (`> 2` коллекторов) — предлагает `TRUNKING_50X50_SPINE`.

Длина гофры к ступени $i$ (манхэттенская, вдоль марша): $L_i = L_{c\to 1} + (i-1)\cdot(tread\_mm+riser\_mm) + \text{tails}$, где хвосты — `tail_box_mm` у коллектора и `tail_fixture_mm` у ступени; закупочная длина — по $\times 11000/10000$.

**Вариант `TRUNKING_50X50_SPINE`.** Пластиковый короб `50x50` прокладывается под маршем вдоль лестницы; от короба к каждой ступени — короткий отвод; длина короба $L_{spine}=step\_count\cdot(tread\_mm+riser\_mm)$, плюс фасонина; заполнение — по формуле лотка (разд. 4.4).

**Падение DC.** Проверка выполняется по самой длинной ступени:

$$L_{eng,DC,max}=L_{eng}(\text{driver}\to\text{collector})+L_{eng}(\text{collector}\to\text{step}_{n})$$

Остальное — разд. 5.2.7.

**Датчики.** Нижний датчик — на нижнем этаже. Верхний датчик находится на верхнем этаже; его **управляющая** (не силовая DC) связь идёт через стояк класса `SELV_ELV` или шину (разд. 4.2) — межэтажных **DC-линий** по-прежнему `0`.

**Прогресс заполнения.** Индикатор в заголовке карточки: $\text{progress\_bps}=\lfloor\text{filled\_required}\cdot 10000/8\rfloor$ из `8` обязательных элементов (`step_count`, длина и мощность ступени, напряжение, `distribution`, коллектор/короб, драйвер, оба датчика). Утверждение блокируется при `progress_bps < 10000`.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `STAIR_UNIT_ANCHOR_NOT_LOWER_FLOOR` | `ERROR` | Якорь не на нижнем стартовом этаже |
| `STAIR_STEP_PIN_FORBIDDEN` | `ERROR` | Создан поштучный пин ступени |
| `STAIR_COLLECTOR_AREA_INSUFFICIENT` | `ERROR` | $A_{collector}<A_{req}$ |
| `STAIR_COLLECTORS_SPLIT` | `INFO` | Веер разбит на несколько коллекторов |
| `STAIR_SENSOR_MISSING` | `ERROR` | Нет верхнего или нижнего датчика |
| `STAIR_UNIT_INCOMPLETE` | `ERROR` | `progress_bps < 10000` при утверждении |

### 5.4. `Blinds & Shutters`

#### 5.4.1. Пять профилей

Пять профилей (`ShadingProfile`) определяют размещение реле, выключатель и жилы труб.

| Профиль | Размещение реле | Выключатель | Трубы и жилы |
| :--- | :--- | :--- | :--- |
| `BACKBOX_RELAY_SWITCH` | `Shelly Plus 2PM` в коробке за клавишей | Есть (`Up/Down`) | Коробка `48 mm` + `EXT_RING_10MM` → `58 mm` (с транзитным `Wago` — `68 mm`); приход $L+N+E$ (`3` жилы); труба к мотору — `4` жилы (`UP`, `DN`, `N`, `E`) |
| `MOTOR_RELAY_NO_SWITCH` | `Shelly Plus 2PM` у мотора | Нет (приложение, `BLU`) | Без спуска на стену; подвод $L+N+E$ (`3` жилы) через локальный `3A Switched FCU` к коробке мотора |
| `DB_DIN_RELAY_SWITCH` | `Pro 2PM` или `Plus 2PM` + `DIN Bracket` в `DB` | Есть | Силовая труба `DB` → мотор — `4` жилы (`UP`, `DN`, `N`, `E`); управляющая труба `DB` → пост — `3` жилы ($L$, $S_1$, $S_2$) |
| `DB_DIN_RELAY_NO_SWITCH` | `Pro 2PM` или `Plus 2PM` + `DIN Bracket` в `DB` | Нет | Силовая труба `DB` → мотор — `4` жилы (`UP`, `DN`, `N`, `E`) |
| `RF_SMART_MOTOR` | Встроен в мотор | Радиопульт | Постоянное питание — `3` жилы ($L+N+E$) через локальный `3A Switched FCU` к мотору |

Размещение `DIN`-реле: вариант `SHELLY_PRO_2PM` (нативная рейка) либо `SHELLY_PLUS_2PM_WITH_DIN_ADAPTER` + отдельный закупочный SKU кронштейна (разд. 4.5.6).

#### 5.4.2. Выбор донора питания

Для каждого мотора оператор выбирает `power_donor_kind ∈ {DEDICATED_DB_WAY, LIGHTING_NODE, SOCKET_GROUP}` и конкретный узел-донор. Решатель проверяет:

1. суммарную нагрузку донора: $\sum I_b\le I_n$ донорской цепи (мотор учитывается мощностью паспорта);
2. донорский `RCBO` определяет `dbWayId` мотора и его нейтраль;
3. класс цепи: донор `LIGHTING_NODE` — только цепи освещения `6/10 A`; донор `SOCKET_GROUP` — только радиаль/кольцо.

Мотор — стационарный прибор: локальный изолятор `3A Switched FCU` обязателен **независимо от донора** (разд. 6.2); в профилях `MOTOR_RELAY_NO_SWITCH` и `RF_SMART_MOTOR` FCU — единственное локальное отключение; в остальных профилях FCU добавляется на питающую жилу моторной цепи (у мотора или в `DB`).

#### 5.4.3. Изоляция нулей `RCBO` (`Anti-Borrowed-Neutral`)

Каждая нагрузка жёстко привязана к `dbWayId`. Правило **`N1 != N2`** (`rcbo_neutral_isolation`): нулевые жилы разных `RCBO` не объединяются.

$$\forall\, \text{box } b:\ \text{neutral\_groups}(b)=\bigl|\{\text{dbWayId}(w):w\in W_N(b)\}\bigr|$$

В коробке/раме/шкафу `LED Drivers` создаётся ровно `neutral_groups(b)` отдельных клемм `Wago` для `N`; жилы $N_i$ и $N_j$ с `dbWayId_i != dbWayId_j` не могут быть соединены. Для мотора шторы `N` обязана иметь тот же `dbWayId`, что и $L$ того же мотора (`tag N<n>` и `L<n>` одной цепи). Если в многопостовую рамку заходят фазы от разных `RCBO`, решатель разводит нули на отдельные клеммы и выводит предупреждение на схеме сборки.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `NEUTRAL_JOIN_ACROSS_RCBO` | `ERROR` | Нули разных `RCBO` соединены в одной клемме/жиле |
| `NEUTRAL_MULTI_RCBO_IN_FRAME` | `WARNING` | В одной рамке/боксе/шкафу присутствуют `>= 2` `RCBO`; нули разведены |
| `SHADING_DONOR_OVERLOAD` | `ERROR` | Нагрузка донора превышает $I_n$ цепи |
| `SHADING_PROFILE_UNSET` | `ERROR` | Мотор без профиля |
| `SHADING_FCU_MISSING` | `ERROR` | Нет `3A Switched FCU` на моторной цепи |
| `SHADING_MOTOR_NEUTRAL_WAY_MISMATCH` | `ERROR` | `dbWayId` нейтрали отличается от `dbWayId` фазы мотора |

#### 5.4.4. Теги бирок

| Тег | Смысл |
| :--- | :--- |
| `L1`, `L2`, ... | Постоянная фаза от соответствующей группы `DB` (для клавиши вентилятора санузла — `LP-FAN`) |
| `N1`, `N2`, ... | Рабочий ноль строго этой же группы `RCBO` |
| `E` | Защитное заземление (`CPC`) |
| `SL-12` | Коммутируемая фаза на светильник или вход БП группы `12` |
| `2W-16A`, `2W-16B` | Пара перемычек проходного выключателя группы `16` |
| `PB-16` | Сигнальный возврат кнопочного выключателя группы `16` |
| `UP-09`, `DN-09` | Направления мотора шторы/рольставни `09` |
| `LED-18+`, `LED-18-` (`LED-18-T1/T2` при двусторонней запитке) | Низковольтные DC-хвосты драйвер → лента `18` |

Цвета изоляции жил `AC` — зашитый стандарт `BS 7671`: коричневый — $L$ и $SL$; чёрный/серый с коричневым кембриком — перемычки `2W`, сигналы кнопок и управления; синий — $N$; зелёно-жёлтый — $E$/`CPC`.

---

## 6. Домен 3 — `Power & Mechanical`

Вкладки: `Sockets & Dedicated Power`, `HVAC, Boilers & UFH`.

### 6.1. `Sockets & Dedicated Power`

| Схема | Защита | Сечение | Правила |
| :--- | :--- | :--- | :--- |
| `20A Radial` | `RCBO C 1P 20 A` (также `16 A`) | `2.5 mm²` | Площадь обслуживаемой зоны `<= 50 m²` (`radial_area_max_m2`) |
| `32A Ring Final Circuit` | `RCBO C 1P 32 A` | `2.5 mm²` | Зона `<= 100 m²` (`ring_area_max_m2`); оба конца кольца на одном аппарате |
| Выделенная линия (кухня, стирка, духовка, плита, душ) | `RCBO C 1P 16/20/32 A` | `4.0–6.0 mm²` | Подбор по $I_b$, $C_a$, $C_g$ и $\Delta V$ |
| `DP Switch` `20/32/45 A` (с неоном) | Главный аппарат — `DB` | по линии | Разд. 6.2 |
| `Switched FCU` | Предохранитель `3/13 A` | — | Ответвление от кольца/радиали или локальный изолятор |
| Розетки `BS 1363` | — | — | Механизмы в рамках `European modular accessories` или в накладных блоках `BS 1363`; учитываются в `Total Modular Gangs / Accessories` |

**Кольцо.** Длина кольца $L_{ring}=\sum L_{eng}$ ребра по контуру. Максимальное падение при сосредоточенной нагрузке в середине:

$$\Delta V_{ring}=\frac{(mV/A/m)\cdot I_b\cdot (L_{ring}/4)}{1000}\le 5\%\ (11.5\ \text{V})$$

($mV/A/m = 18$ для `2.5 mm²`, таблица `cy_bs7671.ts`). Ответвления (`spurs`): нефьюзированный спур — не более одной одинарной/двойной розетки или стационарного прибора, число спуров не больше числа розеток на самом кольце; длинные/множественные ответвления — через `Switched FCU` (фьюзированный спур). Кольцо проходит проверку целостности: оба конца замкнуты на один `RCBO`, кольцевая топология без пересечения нейтралей других цепей.

**Выделенные линии.** Сечение выбирается наименьшим из `{4.0, 6.0, 10.0}` при $I_n\le I_z$ и $\Delta V\le 5\%$; для плиты/душа — `DP Switch` `32/45 A` с неоном на линии; номинал `RCBO` — по $I_b$ с учётом разновременности.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `RING_AREA_EXCEEDED` | `ERROR` | Обслуживаемая площадь кольца `> 100 m²` |
| `RADIAL_AREA_EXCEEDED` | `ERROR` | Радиаль `20 A` обслуживает `> 50 m²` |
| `RING_SPUR_LIMIT_EXCEEDED` | `ERROR` | Нефьюзированных спуров больше числа розеток кольца |
| `RING_VOLTAGE_DROP_EXCEEDED` | `ERROR` | $\Delta V_{ring}>5\%$ |
| `DEDICATED_LINE_UNDERSIZED` | `ERROR` | $I_n>I_z$ |
| `DP_SWITCH_RATING_MISMATCH` | `ERROR` | `DP Switch` ниже $I_n$ линии |
| `SOCKET_MIXED_CIRCUIT_TYPE` | `ERROR` | Розетка `BS 1363` включена в освещение или `ELV`-трубу |

### 6.2. `HVAC, Boilers & UFH`

#### 6.2.1. Обязательное локальное отключение (`Mandatory Local Isolation`)

Любой **стационарно подключаемый прибор** обязан иметь локальное устройство отключения по `BS 7671` **независимо от источника питания** (выделенная цепь `DB`, цепь освещения или розеточная группа). Исключение — санузловой вентилятор жилого дома, отключаемый клавишей `L_perm` (разд. 6.2.3).

Подбор изолятора по расчётному току прибора $I_b=\lceil P_W\cdot 1000/230\rceil\ \text{mA}$ (для трёхфазных — по разд. 4.5.3):

| Класс | $I_b$, mA | Изолятор |
| :--- | :--- | :--- |
| `A` | `<= 3000` | `3A Switched FCU` |
| `B` | `3001–13000` | `13A Switched FCU` |
| `C` | `13001–20000` | `20A DP Isolator Switch` (с неоном) |
| `D` | `20001–32000` | `32A DP Isolator Switch` |
| `E` | `32001–45000` | `45A DP Isolator Switch` |
| `F` | `> 45000` | Отдельное решение инженера: `DEDICATED_ISOLATOR_ENGINEER_REQUIRED` |

Типовые назначения: стеновые рекуператоры, приводы штор, постоянно запитанные выносные БП LED, вытяжки кухни, биокамины — класс `A`/`B`; бойлер, плита, духовка, кондиционеры — `C`–`E`; уличный блок кондиционера — `Isolator Switch` у блока. Изолятор — узел `LOCAL_ISOLATOR` с `hostNodeId`, высота — по поясу (разд. 3.3), входит в `Total Modular Gangs / Accessories`.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `LOCAL_ISOLATOR_MISSING` | `ERROR` | Стационарный прибор без изолятора |
| `LOCAL_ISOLATOR_RATING_MISMATCH` | `ERROR` | Рейтинг ниже требуемого класса |
| `DEDICATED_ISOLATOR_ENGINEER_REQUIRED` | `ERROR` | Прибор `> 45 A` |
| `LOCAL_ISOLATOR_NOT_ACCESSIBLE` | `WARNING` | Изолятор расположен в закрытой нише без доступа |

#### 6.2.2. Кондиционеры, рекуператоры

**Кондиционеры (`AC`).** Силовое питание + уличный `Isolator Switch`. Для настенной панели управления закладывается **отдельная труба `Ø16/20 mm` напрямую от внутреннего блока** (`AC_PANEL_DEDICATED`): без ответвлений и без объединения с другими цепями; режимы `EMPTY_PULL_WIRE` (пустая труба с протяжкой) или `CONDUIT_WITH_SHIELDED_CABLE` (труба + экранированный кабель).

**Стеновые рекуператоры (`Wall HRV`).** Выбор донора (`DEDICATED_DB_WAY`, `LIGHTING_NODE`, `SOCKET_GROUP`) + обязательный локальный `3A Switched FCU` при любом источнике питания. Связь `1:1` с `Openings & BWIC` (разд. 4.3): узел и отверстие создаются/переносятся/удаляются вместе, высота отверстия — `z_center_m` (штамп `CL`). Пара рекуператоров синхронизируется по **радиоканалу (RF)** без межблочной трубы; решатель не создаёт трубу между блоками пары (`WALL_HRV_PAIR_CONDUIT_FORBIDDEN`).

**Вытяжные вентиляторы** общего типа: `1:1` к `Openings & BWIC`, изолятор по классу прибора.

#### 6.2.3. Санузловые вентиляторы и клавиша `L_perm`

В жилых домах отдельный изолятор над дверью санузла не ставится; на посту выключателей санузла выделяется **клавиша перманентного питания вентилятора** `WC_FAN_PERM_LIVE` (тег `LP-FAN`). Набор жил на трубу «пост → вентилятор»:

| Вариант вентилятора | Жилы | Число |
| :--- | :--- | :--- |
| С таймером | `LP-FAN` (постоянная фаза от своей клавиши), $SL$ (от света), $N$, $E$ | `4` (`3` жилы + $E$) |
| Без таймера | `SL`-fan, $N$, $E$ | `3` (`2` жилы + $E$) |
| Офис (`COMMERCIAL`) | `DIN Timer` в щите; клавиша `L_perm` не используется | по схеме таймера |

Режим определяется `building_type ∈ {RESIDENTIAL, COMMERCIAL}` проекта и флагом `has_timer` на узле. Вентилятор связан `1:1` с отверстием.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `WC_FAN_LPERM_KEY_MISSING` | `ERROR` | Жилой проект с вентилятором с таймером, но на посту нет клавиши `L_perm` |
| `WC_FAN_CONDUCTOR_SET_MISMATCH` | `ERROR` | Число жил не соответствует варианту (с/без таймера) |
| `WC_FAN_LOCAL_ISOLATOR_REDUNDANT` | `INFO` | В жилом проекте поставлен отдельный изолятор в дополнение к `L_perm` |
| `WALL_HRV_PAIR_CONDUIT_FORBIDDEN` | `ERROR` | Между блоками пары `Wall HRV` проложена труба |
| `AC_PANEL_CONDUIT_SHARED` | `ERROR` | Труба панели `AC` объединена с другой цепью |
| `AC_PANEL_CONDUIT_NOT_FROM_INDOOR_UNIT` | `ERROR` | Труба панели не идёт напрямую от внутреннего блока |

#### 6.2.4. Тёплые полы, бойлер, закладные `EV` / `PV`

**Тёплый пол (`HF`, `UFH`).** Термостат на посту (пояс 4, разд. 3.3) + **отдельная труба** датчика пола (`UFH_SENSOR`, `Ø16 mm`) от термостата до зоны стяжки; связь с коллектором: термостат управляет актуатором у `UFH Manifold` (классический — `230 V` линия `AC_PANEL_DEDICATED`-класса; гибридный — шина `KNX TP`, `KNX_ACTUATOR_STAR`, домен 4). Датчик пола должен быть вытянут в трубу под стяжкой; приёмка `UFH_PRE_SCREED` / `UFH_POST_SCREED` — блокирующие пункты `milestone_checklist` (`Node 2`). Нагрузка термостата — на отдельный изолятор по классу (разд. 6.2.1).

**Бойлер.** Выделенная линия + `20A DP Isolator Switch` (при мощности до `4.6 kW`; при большей — `32A DP`).

**Закладные под `EV` и `PV`.** Гильзы `Ø32–50 mm` (`EXTERIOR_SERVICE_SLEEVE`) закладываются в `STAGE_2_CONTAINMENT`; сеть `All Conduits` показывает трассу гильзы, высота — по оси (`CENTER_AXIS_FFL` для проходов через стену) или по верхнему краю бокса.

| Alert-ключ | Уровень | Условие |
| :--- | :--- | :--- |
| `UFH_SENSOR_CONDUIT_MISSING` | `ERROR` | У зоны `UFH` нет трубы датчика пола |
| `UFH_MANIFOLD_LINK_MISSING` | `ERROR` | Термостат не связан с коллектором |
| `BOILER_ISOLATOR_RATING_MISMATCH` | `ERROR` | Изолятор бойлера ниже требуемого класса |
| `EV_PV_SLEEVE_DIAMETER_INVALID` | `ERROR` | Гильза вне `32–50 mm` |
| `EV_PV_SLEEVE_NO_ROUTE` | `ERROR` | Гильза не связана трассой с `DB`/узлом `PV` |


---

## 7. Домен 4 — `Smart & Bus`: `Smart Relays (Shelly)`, `DALI Bus`, `KNX Bus`, гибридные профили, `LOCAL_ENCLOSURE`

Домен 4 включается модульно: вкладки `SMART_RELAY`, `DALI`, `KNX` активны, если соответствующее значение присутствует в `floors.enabled_modules`. Вкладка домена **не импортирует** соседние вкладки `[INV-07]`: она публикует в Pass 1 только `ResourceClaim`, а `Unified Graph Solver` (Pass 2, см. раздел 11) прокладывает трассы, добавляет `EXT_RING_10MM`, проверяет заполнение труб, перегородки `Divider`, $C_g$ и компилирует BOM. Все числовые пороги домена (лимиты шин, длины, запасы) читаются из `Rules Engine` по `rules_version_id` `[CTR-08]`; физические таблицы (сечения, удельное сопротивление меди) — из `cy_bs7671.ts` (раздел 12).

### 7.1. Что домен публикует в Pass 1 (`ResourceClaim`)

| `resource_claim_kind` | Источник | Что резервируется | Кто разрешает в Pass 2 |
| :--- | :--- | :--- | :--- |
| `BOX_VOLUME_CLAIM` | `Smart Relays (Shelly)` в подрозетнике | Глубина/объём коробки; `min_box_depth_mm` модуля; число транзитных `Wago 221` | Решатель: подбор `EXT_RING_10MM` (`0..2` шт.) |
| `DB_CIRCUIT_CLAIM` | Реле, мотор, драйвер, блок питания шины | Мощность и фаза на `dbWayId`-доноре; необязательный `local_isolator` | Решатель: нагрузка группы, `RCBO` neutral isolation, локальный изолятор |
| `CABLE_RUN_CLAIM` | Любая связь `A -> B` (силовая, шинная, сигнальная) | Тип кабеля, сечение, число жил, категория `conduitCategory` | Решатель: трасса по `Trays + Risers + Conduits` |
| `BUS_DEVICE_CLAIM` | Устройство `DALI` / `KNX` | `bus_segment_id`, ток шины `bus_current_ma`, адресный слот | Валидатор шины (разделы 7.3, 7.4) |
| `ENCLOSURE_DIN_CLAIM` | Устройство в `DB` или `LOCAL_ENCLOSURE` | Модули DIN-рейки `din_modules_tenths`, тепловыделение `dissipation_mw`, диапазон `voltage_band` | Решатель: габарит и перегородка щита/мини-щита (S14.7) |
| `OPENING_CLAIM` | Не используется доменом | — | (домен 1) |

Домен не пишет в `plan_nodes` соседних доменов. Связь с осветительными постами (`Lighting & Switches`, профиль `Push + Smart Module in Box`, профиль `Bus (KNX / DALI)`) идёт только через идентификаторы `target_load_id` и `bus_segment_id` внутри `ResourceClaim`.

### 7.2. `Smart Relays (Shelly)` — пять профилей штор и рольставней

Один мотор шторы/рольставни управляется **одним** двухканальным реле: канал `O1` = `UP`, канал `O2` = `DN` (режим `shutter` реле, механическая и программная блокировка встречного включения). Число реле равно числу моторов: $N_{\text{relay}} = N_{\text{motor}}$ (для профиля `RF_SMART_MOTOR` реле нет, $N_{\text{relay}} = 0$). Профиль задаётся в `loadSpec.shadingProfile` узла `SHUTTER_MOTOR`.

#### 7.2.1. Сводная таблица профилей

| Профиль (`shadingProfile`) | Размещение реле | Выключатель | Тип питания реле | Связь управления |
| :--- | :--- | :---: | :--- | :--- |
| `BACKBOX_RELAY_SWITCH` | `Shelly Plus 2PM` в подрозетнике поста за клавишей | Есть (`SHUTTER_UP_DN`) | Постоянная фаза `L`, `N`, `E` из `DB`/донора | Проводная: клавиша -> входы `S1`/`S2` реле в той же коробке |
| `MOTOR_RELAY_NO_SWITCH` | `Shelly Plus 2PM` у мотора (коробка мотора) | Нет | `L`, `N`, `E` через локальный `3A Switched FCU` | Беспроводная: приложение / `BLU`-пульт |
| `DB_DIN_RELAY_SWITCH` | В `DB`: нативный `Shelly Pro 2PM` **или** `Shelly Plus 2PM` + отдельный SKU DIN-кронштейна | Есть (`SHUTTER_UP_DN`) | `L`, `N` с рейки `DB` | Проводная: управляющая труба `DB -> пост` (`L`, `S1`, `S2`) |
| `DB_DIN_RELAY_NO_SWITCH` | В `DB`: `Pro 2PM` **или** `Plus 2PM` + DIN-кронштейн | Нет | `L`, `N` с рейки `DB` | Беспроводная: приложение / `BLU`-пульт |
| `RF_SMART_MOTOR` | Встроен в мотор (внешнего реле нет) | Радиопульт | Постоянное питание `L`, `N`, `E` через локальный `3A Switched FCU` | Радио (`RF`) |

#### 7.2.2. Маршруты труб и число жил по профилям

Все жилы управления (`S1`, `S2`) и силовые (`L`, `N`, `UP`, `DN`) в профилях домена находятся под потенциалом `230 V`, поэтому укладываются в трубы категории `POWER_230V`. Сечения: силовые жилы мотора и питания — `1.5 mm²` по умолчанию, сигнальные `S1`/`S2` — `1.0 mm²` по умолчанию; окончательный выбор сечения и проверка просадки — раздел 12.

| Профиль | Участок | Категория трубы | Жилы (число) | Состав и теги |
| :--- | :--- | :--- | :---: | :--- |
| `BACKBOX_RELAY_SWITCH` | донор (`DB`/линия) -> пост-хост | `POWER_230V` | `3` | `L1`, `N1`, `E` |
| `BACKBOX_RELAY_SWITCH` | пост-хост -> мотор | `POWER_230V` | `4` | `UP-09`, `DN-09`, `N1`, `E` |
| `MOTOR_RELAY_NO_SWITCH` | донор -> `3A Switched FCU` | `POWER_230V` | `3` | `L1`, `N1`, `E` |
| `MOTOR_RELAY_NO_SWITCH` | `FCU` -> коробка мотора с реле | `POWER_230V` | `3` | `L1`, `N1`, `E` |
| `DB_DIN_RELAY_SWITCH` | `DB` -> мотор (силовая труба) | `POWER_230V` | `4` | `UP-09`, `DN-09`, `N1`, `E` |
| `DB_DIN_RELAY_SWITCH` | `DB` -> пост (управляющая труба) | `POWER_230V` | `3` | `L1`, `S1-09`, `S2-09` |
| `DB_DIN_RELAY_NO_SWITCH` | `DB` -> мотор | `POWER_230V` | `4` | `UP-09`, `DN-09`, `N1`, `E` |
| `RF_SMART_MOTOR` | донор -> `3A Switched FCU` | `POWER_230V` | `3` | `L1`, `N1`, `E` |
| `RF_SMART_MOTOR` | `FCU` -> мотор | `POWER_230V` | `3` | `L1`, `N1`, `E` |

Правила маршрутизации:

1. **Слой трубы.** Участок `пост -> мотор` в нише шторы идёт по потолку (`CEILING_BLUE`, вход в коробку сверху); участок донора по умолчанию выбирается решателем по кратчайшему пути на `Trays + Risers + Conduits`; для рольставней с мотором в нише над окном — потолочный слой, для моторов у пола (двери-ролеты) — `FLOOR_RED`.
2. **Одна труба на связь.** Силовая труба `DB -> мотор` и управляющая труба `DB -> пост` — отдельные `ConduitEdge`; объединение в одну трубу разрешено, только если оба участка совпадают по трассе, суммарная заполненность `fillRatio` в норме (раздел 12), а `Divider` не требуется (оба в категории `POWER_230V`).
3. **Металлическая коробка.** Если подрозетник/коробка поста металлические, к управляющей трубе `DB -> пост` добавляется жила `E` (`4` жилы), а клемма заземления коробки подключается к `CPC` (см. раздел 10, `Wago 221` земля).
4. **Хвосты.** Каждый конец трассы получает фиксированный хвост из `tail_lengths_m` (`Rules Engine`): `+1.50 m` в `DB`, `+0.30 m` в подрозетнике/изоляторе, `+0.40 m` у мотора; инженерная длина $L_{\text{eng}} = L_{\text{raw}} \times 1.05$ (раздел 9).
5. **Донор питания.** Реле и мотор — `ResourceClaim` типа `DB_CIRCUIT_CLAIM` на `dbWayId`. Если в одну коробку входят фазы от разных `RCBO`, нули разных групп не объединяются (`N1 != N2`), см. `RCBO` neutral isolation (раздел 10, Wago-нули).

#### 7.2.3. Профиль `BACKBOX_RELAY_SWITCH` — подрозетник `48 mm + EXT_RING_10MM`

```
 Потолок (синяя труба, вход сверху)         Пост-хост шторы
        |  мотор: UP-09 DN-09 N1 E            +--------------------------+
        |                                     |  Shelly Plus 2PM         |
   +----+----+                                |  N | L | L | O1 S1 O2 S2 |
   |  MOTOR  |<--- 4 жилы (UP,DN,N,E) --------|  |   |   |  |  |  |  |  |
   +---------+                                |  N1  L1  L1 UP S1 DN S2 |
                                              |      клавиша SHUTTER_UP_DN|
        вход снизу/сверху: L1 N1 E (3 жилы)   +--------------------------+
```

Правила коробки:

- Базовая глубина — наборный подрозетник `38+10 mm` = `48 mm`. Реле в коробке — всегда `BOX_VOLUME`-claim, поэтому решатель добавляет **минимум одно** кольцо `EXT_RING_10MM` (`58 mm`).
- Глубина определяется как $D_{\text{req}} = \max_i(\texttt{min\_box\_depth\_mm}_i)$ по компонентам коробки (реле, диммер, `Wago 221`-транзиты, механизмы), число колец $n_{\text{ring}} = \lceil (D_{\text{req}} - 48) / 10 \rceil$, ограничение $0 \le n_{\text{ring}} \le 2$ (максимум `68 mm`). Таблица базовых значений `min_box_depth_mm` из `catalog_item.attributes`:

| Компонент в коробке | `min_box_depth_mm` | Результат |
| :--- | :---: | :--- |
| Только механизмы (без модулей, без транзитных `Wago`) | `48` | `0` колец |
| `Shelly Plus 1PM` / `Plus 2PM` / `Dimmer 2` | `58` | `1` кольцо -> `58 mm` |
| Модуль + не менее `3` транзитных `Wago 221` | `68` | `2` кольца -> `68 mm` |
| Два модуля в одной коробке | `68` | `2` кольца -> `68 mm` |
| Модуль + сквозной транзитный пучок для соседнего поста | `68` | `2` кольца -> `68 mm` |

- Если $D_{\text{req}} > 68$, решатель выдаёт `BACKBOX_DEPTH_EXCEEDED` (блокер): реле переносится в `DB`, к мотору или в `LOCAL_ENCLOSURE` (раздел 7.6).
- Тонкие перегородки и встречные посты «спина к спине» решаются на месте: каждое кольцо добавляет к карточке поста флаг `BACKBOX_THIN_WALL_CHECK` (информация для `STAGE_1_BOXES`, закрывается пунктом `dod_checklist`).
- Высота коробки — `TOP_OF_BOX_FFL` (`z_top_m`), пояс `900–1250 mm`/`1350–1750 mm` по этажному стандарту; клавиша `SHUTTER_UP_DN` занимает один модульный пост в счётчике `Total Modular Gangs / Accessories: N pcs`.

#### 7.2.4. Профили `DB_DIN_RELAY_SWITCH` и `DB_DIN_RELAY_NO_SWITCH` — DIN-варианты

В `DB` поддерживаются **две взаимоисключающие** позиции BOM для одного реле (`din_relay_sku`):

| Вариант | Позиции BOM | Модули DIN-рейки |
| :--- | :--- | :---: |
| `NATIVE_PRO` | `SHELLY_PRO_2PM` (нативная DIN-установка) | по `catalog_item.attributes.din_modules` (`2`) |
| `PLUS_WITH_BRACKET` | `SHELLY_PLUS_2PM` + **отдельный закупочный SKU** `DIN_RAIL_BRACKET_SHELLY_PLUS` (qty `= 1` на каждое `Plus 2PM`) | по габариту кронштейна (`din_modules` из SKU кронштейна) |

Правила:

1. Кронштейн — самостоятельный `catalog_item` с собственным `sku_code`, не включённый в цену реле: при выборе `PLUS_WITH_BRACKET` позиция кронштейна добавляется автоматически и отображается отдельной строкой BOM (`MATERIAL_SUPPLY`).
2. Вариант выбирается инженером на карточке узла (`din_relay_variant`), по умолчанию — `NATIVE_PRO`.
3. `ResourceClaim` типа `ENCLOSURE_DIN_CLAIM` резервирует `din_modules_tenths` (десятые доли модуля) рейки; решатель (S14.7) суммирует занятые модули щита и проверяет, что резерв `SPARE` (`2000 bps` от занятого, домен 1, `DB Boards & ETEK/EAC`) не нарушен: при переполнении — `ENCLOSURE_DIN_OVERFLOW`.
4. Нагрузка реле на `dbWayId`: мотор штор — отдельная группа `RCBO` (по умолчанию `6 A`/`10 A`) либо донор `Lighting`/`Sockets`; тип донора проверяется `RCBO` neutral isolation.
5. Для `DB_DIN_RELAY_SWITCH` управляющая труба `DB -> пост` (`3` жилы) заканчивается на посту с механизмом `SHUTTER_UP_DN`; клавиша подключается как проходной контакт: общий `L1`, возвраты `S1-09`, `S2-09`.
6. Для профилей `DB_DIN_RELAY_*` локальное отключение мотора обеспечивает **запираемый** `RCBO` выделенной группы шторы в `DB` с этикеткой `ISOLATE AT DB-xx WAY yy`; невыполнение условия даёт `SHADING_DB_WAY_NOT_LOCKABLE`.

#### 7.2.5. Профили `MOTOR_RELAY_NO_SWITCH` и `RF_SMART_MOTOR`

- Реле/мотор запитываются **только** через локальный `3A Switched FCU` (`FCU_3A_SW`), размещаемый на выходе донора: спуск по стене к мотору не требуется, труба идёт по потолочному слою от донора до коробки мотора. `FCU` — `BS 1363` аксессуар в счётчике `Total Modular Gangs / Accessories: N pcs`.
- `MOTOR_RELAY_NO_SWITCH`: `Shelly Plus 2PM` с `48 mm + EXT_RING_10MM` в коробке мотора (если конструкция ниши не допускает коробку, реле размещается во вспомогательном `LOCAL_ENCLOSURE`).
- `RF_SMART_MOTOR`: реле не закупается, парное управление — радиопультом; обязательный `FCU` остаётся, число жил `3`, мотор программируется на `STAGE_6_TESTING_EAC` (пункт `milestone_checklist`).
- Отсутствие `FCU` на таких приводах — `SHADING_LOCAL_ISOLATION_MISSING` (блокер).

#### 7.2.6. BOM-правила `Smart Relays (Shelly)`

| Профиль | Позиции `MATERIAL_SUPPLY` | Позиции `FIELD_LABOR` (`point_assembly`) | Этап |
| :--- | :--- | :--- | :--- |
| `BACKBOX_RELAY_SWITCH` | `SHELLY_PLUS_2PM`, механизм `SHUTTER_UP_DN`, `EXT_RING_10MM` x `n_ring`, `Wago 221` по составу, труба `Ø16 mm`, жилы | Установка поста с реле; расключение; маркировка тегами | `STAGE_1_BOXES`, `STAGE_3_CABLING`, `STAGE_5_SECOND_FIX` |
| `MOTOR_RELAY_NO_SWITCH` | `SHELLY_PLUS_2PM`, `FCU_3A_SW`, `EXT_RING_10MM` x `n_ring`, труба | Установка `FCU`, реле у мотора | `STAGE_1_BOXES`, `STAGE_5_SECOND_FIX` |
| `DB_DIN_RELAY_SWITCH` | `SHELLY_PRO_2PM` **или** `SHELLY_PLUS_2PM` + `DIN_RAIL_BRACKET_SHELLY_PLUS`, механизм `SHUTTER_UP_DN`, две трубы, жилы | Монтаж в `DB`, прозвонка двух труб | `STAGE_3_CABLING`, `STAGE_4_DB_ENCLOSURES` |
| `DB_DIN_RELAY_NO_SWITCH` | `SHELLY_PRO_2PM` **или** `SHELLY_PLUS_2PM` + `DIN_RAIL_BRACKET_SHELLY_PLUS`, силовая труба | Монтаж в `DB` | `STAGE_3_CABLING`, `STAGE_4_DB_ENCLOSURES` |
| `RF_SMART_MOTOR` | `FCU_3A_SW`, труба | Установка `FCU`, подключение мотора | `STAGE_1_BOXES`, `STAGE_5_SECOND_FIX` |

Дополнительные правила: каждый кабель/труба/жилы агрегируются по правилам раздела 9 (округление бухт после суммирования по проекту); автоматическая позиция `EXT_RING_10MM` — `MATERIAL_SUPPLY` с `qty = Σ n_ring`; для `CLIENT_SUPPLIED`-реле закупка = `0` центов, норма монтажа сохраняется и в КП печатается оговорка о разграничении гарантии; профессиональная настройка `Shelly` (привязка `BLU`, сцены) — `ENGINEERING_SERVICE`-строка `EE` в `STAGE_6_TESTING_EAC`.

#### 7.2.7. Валидации и коды тревог `Smart Relays`

| Код | Серьёзность | Условие |
| :--- | :--- | :--- |
| `SHADING_PROFILE_UNSET` | `ERROR` | У `SHUTTER_MOTOR` не выбран `shadingProfile` |
| `SHADING_RELAY_COUNT_MISMATCH` | `ERROR` | $N_{\text{relay}} \ne N_{\text{motor}}$ (кроме `RF_SMART_MOTOR`) |
| `SHADING_LOCAL_ISOLATION_MISSING` | `BLOCKER` | Нет `FCU_3A_SW` в профилях `MOTOR_RELAY_NO_SWITCH` / `RF_SMART_MOTOR` |
| `SHADING_DB_WAY_NOT_LOCKABLE` | `BLOCKER` | DIN-профиль без запираемого `RCBO` выделенной группы |
| `SHADING_SWITCH_REQUIRED` | `ERROR` | Профиль с выключателем без поста `SHUTTER_UP_DN` на плане |
| `SHADING_CONDUCTOR_COUNT_MISMATCH` | `ERROR` | Число жил в трубе не совпадает с таблицей 7.2.2 |
| `DIN_BRACKET_MISSING` | `ERROR` | `Plus 2PM` в `DB` без позиции `DIN_RAIL_BRACKET_SHELLY_PLUS` |
| `ENCLOSURE_DIN_OVERFLOW` | `ERROR` | Нехватка модулей рейки с учётом `SPARE` (S14.7) |
| `BACKBOX_DEPTH_EXCEEDED` | `BLOCKER` | $D_{\text{req}} > 68$ |
| `BACKBOX_THIN_WALL_CHECK` | `INFO` | Коробка с кольцом: проверка толщины стены на месте |
| `SHADING_NEUTRAL_BORROWED` | `BLOCKER` | В коробке пересекаются нули разных `RCBO` |

### 7.3. `DALI Bus` (IEC 62386)

#### 7.3.1. Модель шины

Одна шина `DALI` = один `bus_segment` (`bus_type = 'DALI'`) с одним блоком питания шины/шлюзом (`DALI PSU` / `Gateway`). Граф шины: вершины — устройства и точки ответвления (клеммники, коробки), рёбра — участки кабеля пары `DA+`/`DA-` (категория трубы `DALI_BUS`, роль жил `BUS_PAIR`). В сегмент попадают:

- светильники и драйверы со протоколом управления `DALI_DT6_DT8` (включая блоки питания лент из `LED Drivers`: драйвер автоматически регистрирует адрес и ток в бюджете шины, `daliAddressesUsed`: `1` для `DT6`, `1..2` для `DT8`);
- ON/OFF-реле и релейные модули `DALI` (гибридные профили, раздел 7.5);
- датчики присутствия/освещённости и шлюзы/клавишные интерфейсы `DALI`.

#### 7.3.2. Лимиты (проверяются `DALI`-валидатором)

| Параметр | Предел | Формула / правило | Код тревоги |
| :--- | :--- | :--- | :--- |
| Адреса (ECG, `short address`) | $\le 64$ на сегмент | $A_{\text{used}} = \sum_i a_i + A_{\text{manual\_reserve}}$ | `DALI_ADDRESS_LIMIT_EXCEEDED` |
| Приближение к лимиту | порог предупреждения | $A_{\text{used}} \ge 56$ (из `Rules Engine`: `dali_address_warn`) | `DALI_ADDRESS_NEAR_LIMIT` |
| Ток шины | $\le 250 \text{ mA}$ | $I_{\text{bus}} = \sum_i \texttt{bus\_current\_ma}_i$ | `DALI_BUS_CURRENT_EXCEEDED` |
| Падение напряжения | $\le 2 \text{ V}$ ($2000000 \text{ µV}$) | $\Delta V_{\text{DALI}}$ по самому длинному пути (7.3.4) | `DALI_VOLTAGE_DROP_EXCEEDED` |
| Длина пути, `1.0 mm²` | $\le 200 \text{ m}$ | $L_{\text{path,max}}$ от PSU до самого дальнего устройства | `DALI_LENGTH_LIMIT_EXCEEDED` |
| Длина пути, `1.5 mm²` | $\le 300 \text{ m}$ | то же | `DALI_LENGTH_LIMIT_EXCEEDED` |
| Топология | линия или маловетвистое дерево | см. 7.3.3 | `DALI_RING_TOPOLOGY_FORBIDDEN`, `DALI_LONG_STAR_FORBIDDEN` |
| Сечение пары | `1.0` или `1.5 mm²` | иные сечения не поддерживаются | `DALI_CABLE_SECTION_UNSUPPORTED` |

**Ручной учёт 64 адресов.** Адреса не назначаются автоматически: назначение `short address` выполняется командой адресации на этапе `STAGE_6_TESTING_EAC`. На этапе проекта система только **считает** занятые слоты:

- каждое устройство несёт `a_i` слотов (`1` для `DT6`-драйвера и ON/OFF-реле; `1..2` для `DT8`-драйвера `CCT`/`RGBW`; для многоканальных шлюзов — по числу каналов);
- инженер вводит `manual_address_reserve` (резерв под будущие светильники, по умолчанию `0`) и может переопределить `a_i` для нетиповых SKU (`address_override`, с обязательным `reason`);
- счётчик «Адреса: N / 64» отображается на карточке сегмента и в шапке вкладки `DALI`; свободный остаток $64 - A_{\text{used}}$ — цветом токена `--alert-warn` при `A_used >= 56` и `--alert-error` при превышении.

**Токи устройств.** `bus_current_ma` берётся из `catalog_item.attributes` (значение по каталогу, целое, в `mA`); при отсутствии значения в каталоге позиция не проходит валидацию: `DALI_DEVICE_CURRENT_UNKNOWN` (`ERROR`).

#### 7.3.3. Топология: линия, малая глубина дерева, запрет длинных звёзд и колец

Определения (все длины — целые миллиметры, `*_mm`):

- **Ветвление** — вершина степени $\deg(v) \ge 3$.
- **Луч** (`leg`) — путь от точки ветвления до листа без дальнейших ветвлений.
- **Короткий локальный луч** — луч длиной $\le L_{\text{leg,max}}$, где `dali_leg_max_mm = 10000` (`10 m`, `Rules Engine`) и который целиком лежит в одной комнате (`room_id` вершин совпадает).
- **Глубина дерева** $d$ — максимальное число ветвлений на пути от PSU до листа; допускается $d \le 2$ (`dali_tree_depth_max`).

Правила:

1. **Кольцо запрещено**: компонент графа с числом рёбер $E \ge V$ (цикл) -> `DALI_RING_TOPOLOGY_FORBIDDEN` (`BLOCKER`).
2. **Длинная звезда запрещена**: вершина степени $\ge 3$, у которой хотя бы один луч длиннее `dali_leg_max_mm` или выходит за пределы комнаты -> `DALI_LONG_STAR_FORBIDDEN` (`BLOCKER`).
3. **Глубина дерева** $d > 2$ -> `DALI_TREE_TOO_DEEP` (`ERROR`).
4. **Единственный PSU:** ровно один источник питания шины на сегмент; два источника в одном графе -> `DALI_MULTIPLE_PSU` (`BLOCKER`); больше одной компоненты связности (изолированный остров) -> `DALI_SEGMENT_DISCONNECTED` (`ERROR`).
5. **Сегрегация.** Пара `DALI` по умолчанию прокладывается в отдельной трубе `DALI_BUS`. Совместная труба с `230 V` допускается только на локальном ответвлении к светильнику длиной не более `5 m` и только если изоляция кабеля шины рассчитана на `300/500 V` (`insulation_rating_ok = TRUE`); иначе — `DALI_SEGREGATION_VIOLATION` (`BLOCKER`).

ASCII-пример допустимой топологии (линия с короткими лучами в комнатах) и запрещённых:

```
 ДОПУСТИМО: линия + короткие лучи (<= 10 m, одна комната)
   [PSU]===o======o======o======o===[последний драйвер]
            |      |      |
          (LED)  (LED)  (LED)      лучи <= 10 m, d = 1

 ЗАПРЕЩЕНО: длинная звезда               ЗАПРЕЩЕНО: кольцо
   [PSU]===o=========(LED)                 [PSU]===o======o
          /|\                                       |      |
   лучи  / | \ длиннее 10 m                         o======o
        (LED)(LED)(LED)                       замкнутый контур
```

#### 7.3.4. Алгоритм `validateDaliSegment` (детерминированный, целочисленный)

Вход: `BusSegment` (вершины, рёбра с `length_mm` и `cross_section_x10`, устройства с `a_i`, `bus_current_ma`, `manual_address_reserve`). Выход: `BusValidationResult` (список тревог + метрики). Арифметика — только целые; удельное сопротивление меди $\rho = 17500 \text{ µΩ·mm}^2/\text{m}$ (`cy_bs7671.ts`, раздел 12), сечение $S_{x10} \in \{10, 15\}$ (десятые доли $\text{mm}^2$).

```
1. build_graph(segment)                       -> G(V,E)
2. components(G) > 1                          -> DALI_SEGMENT_DISCONNECTED
3. psu_count != 1                             -> DALI_MULTIPLE_PSU | DALI_PSU_MISSING
4. cycle_detect(G): E >= V - components       -> DALI_RING_TOPOLOGY_FORBIDDEN
5. for v in V where deg(v) >= 3:
      for leg in legs(v): if leg.length_mm > dali_leg_max_mm
                             or leg.rooms != {room(v)}  -> DALI_LONG_STAR_FORBIDDEN
   depth = max_branching_on_path(PSU -> leaf); depth > 2 -> DALI_TREE_TOO_DEEP
6. A_used = sum(a_i) + manual_address_reserve
      A_used > 64  -> DALI_ADDRESS_LIMIT_EXCEEDED ; A_used >= 56 -> DALI_ADDRESS_NEAR_LIMIT
7. I_bus_ma = sum(bus_current_ma_i)
      I_bus_ma > 250 -> DALI_BUS_CURRENT_EXCEEDED
8. L_path_mm = max over leaves of path_length(PSU, leaf) + tails
      limit_mm(S) = 200000 if S_x10 == 10 ; 300000 if S_x10 == 15
      L_path_mm > limit_mm(S) -> DALI_LENGTH_LIMIT_EXCEEDED
9. R_uohm = ceil( 2 * (L_path_mm/1000) * 17500 / (S_x10/10) )     // петля туда-обратно
   dV_uV  = ceil( I_bus_ma * R_uohm / 1000 )
      dV_uV > 2_000_000 -> DALI_VOLTAGE_DROP_EXCEEDED
10. emit metrics { A_used, I_bus_ma, L_path_mm, dV_uV, depth }
```

Расчёт падения консервативен: полный ток сегмента $I_{\text{bus}}$ считается протекающим по всему пути до самого дальнего устройства. Для проверки: при `250 mA`, `200 m`, `1.0 mm²` — $R = 7 \text{ Ω}$, $\Delta V = 1.75 \text{ V} \le 2 \text{ V}$; при `300 m`, `1.5 mm²` результат тот же — пределы длин соответствуют лимиту `2 V`. Длина пути использует инженерную длину $L_{\text{eng}}$ (раздел 9); карточка `Explain Calculation` показывает путь, суммы токов и итоговый $\Delta V$.

#### 7.3.5. BOM и жилы `DALI`

- Позиции: `DALI_PSU` (или шлюз), кабель пары `DA+`/`DA-` по сечению (`1.0` либо `1.5 mm²`, обычно `5-core` `3x1.5 + 2x...` решается каталогом `catalog_item`), коробки ответвлений/клеммы, шлюзы/интерфейсы.
- Для каждого драйвера на первичной стороне остаются `230 V` `L`, `N`, `E` из `DB`/донора (постоянная фаза, управление — по шине), вторичная — `DC` к ленте (см. домен 2, `LED Drivers`).
- Адресация, группы и сцены — `ENGINEERING_SERVICE` `EE` в `STAGE_6_TESTING_EAC`.

### 7.4. `KNX Bus` (`KNX TP`, SELV)

#### 7.4.1. Модель и кабель

Сегмент `bus_type = 'KNX'` — одна линия `KNX TP` с одним блоком питания шины `KNX PSU` (`I_PSU`, `mA`, из каталога). Кабель — `2x2x0.8 mm` (SELV, `KNX`-сертифицированный); категория трубы `SELV_KNX`, роль жил `BUS_PAIR`. Шина всегда прокладывается **в отдельной трубе** от `230 V`: объединение `SELV_KNX` и `POWER_230V` в одной трубе запрещено на любых участках; в лотках — только через перегородку `Divider` (`Band I / Band II`, домен 1).

#### 7.4.2. Лимиты

| Параметр | Предел | Формула | Код тревоги |
| :--- | :--- | :--- | :--- |
| Топология | без колец (линия/звезда/дерево) | цикл в графе недопустим | `KNX_RING_TOPOLOGY_FORBIDDEN` |
| Устройства | $\le 64$ | $N_{\text{dev}} = \sum_i 1$ (каждое устройство-член линии) | `KNX_DEVICE_LIMIT_EXCEEDED` |
| Ток PSU | $\sum I_{\text{dev}} \le I_{\text{PSU}}$ | $I_{\text{dev}}$ в `mA` из каталога | `KNX_PSU_CURRENT_EXCEEDED` |
| PSU -> устройство | $\le 350 \text{ m}$ | $\max_v \text{dist}(\text{PSU}, v)$ | `KNX_PSU_DISTANCE_EXCEEDED` |
| Устройство <-> устройство | $\le 700 \text{ m}$ | $\max_{u,v} \text{dist}(u,v)$ (диаметр дерева) | `KNX_DEVICE_DISTANCE_EXCEEDED` |
| Суммарная длина кабеля сегмента | $\le 1000 \text{ m}$ | $\sum_e \text{length}(e)$ | `KNX_TOTAL_LENGTH_EXCEEDED` |
| Сегрегация | отдельная труба от `230 V` | категория `SELV_KNX` в `POWER_230V`-трубе | `KNX_SEGREGATION_VIOLATION` |
| Кабель | `2x2x0.8 mm` | иной тип шины | `KNX_CABLE_TYPE_UNSUPPORTED` |
| PSU | ровно один в линии | `psu_count != 1` | `KNX_PSU_MISSING` / `KNX_MULTIPLE_PSU` |

Запас по лимиту устройств: предупреждение `KNX_DEVICE_NEAR_LIMIT` (`INFO`) при $N_{\text{dev}} \ge 56$ (`knx_device_warn`, `Rules Engine`). Второй сегмент — отдельный `bus_segment` со своим `KNX PSU`; линейный соединитель вводится как обычная позиция каталога в `DB` или `LOCAL_ENCLOSURE`, области/линии и физические адреса назначаются инструментом программирования `KNX` на `STAGE_6_TESTING_EAC`.

#### 7.4.3. Алгоритм `validateKnxSegment`

```
1. build_graph(segment) -> G(V,E); components(G) > 1 -> KNX_SEGMENT_DISCONNECTED
2. psu_count != 1 -> KNX_PSU_MISSING | KNX_MULTIPLE_PSU
3. cycle_detect(G): E >= V - components -> KNX_RING_TOPOLOGY_FORBIDDEN
4. N_dev > 64 -> KNX_DEVICE_LIMIT_EXCEEDED
5. I_dev_sum_ma = sum(bus_current_ma_i); I_dev_sum_ma > I_PSU_ma -> KNX_PSU_CURRENT_EXCEEDED
6. d_psu_max_mm  = max_v dist_mm(PSU, v)        ; > 350000  -> KNX_PSU_DISTANCE_EXCEEDED
7. d_pair_max_mm = tree_diameter_mm(G)          ; > 700000  -> KNX_DEVICE_DISTANCE_EXCEEDED
8. L_total_mm    = sum(edge.length_mm + tails)  ; > 1000000 -> KNX_TOTAL_LENGTH_EXCEEDED
9. for e in E: conduit(e).category != SELV_KNX or shares POWER_230V conduit -> KNX_SEGREGATION_VIOLATION
10. emit metrics { N_dev, I_dev_sum_ma, d_psu_max_mm, d_pair_max_mm, L_total_mm }
```

Длины — инженерные $L_{\text{eng}}$, целые миллиметры; сравнение строго целочисленное. Все пять метрик выводятся в карточку `Explain Calculation` и в таблицу вкладки `KNX`.

#### 7.4.4. BOM `KNX`

`KNX PSU`, кабель `2x2x0.8` (бухты — раздел 9), панели/датчики/термостаты, актуаторы (`DB` на DIN-рейке, `din_modules_tenths` в `ENCLOSURE_DIN_CLAIM`), шинные коннекторы. Программирование — `ENGINEERING_SERVICE` (`EE`), нули центов в `1. BWP` и `2. Motivation` `[INV-08]`.

### 7.5. Гибридные профили управления

Гибридный профиль — смесь шин и реле на уровне группы/зоны: каждая зона (`automation_zone`) назначает «кто управляет входами» и «кто коммутирует нагрузку».

| Роль в зоне | Носитель | Примеры устройств |
| :--- | :--- | :--- |
| Вход (выключатели, датчики, панели, термостаты) | `KNX TP` | Кнопочные панели, датчики присутствия, комнатные термостаты |
| Диммируемая нагрузка | `DALI` | Драйверы светильников и лент (`DALI_DT6_DT8`) |
| Нагрузка `ON/OFF` | `DALI` | Реле `DALI` для не диммируемых групп |
| Локальные исполнительные устройства | `KNX` (локально) | Актуаторы клапанов тёплого пола в узле `UFH Manifold` |
| Централизованные силовые выходы | `KNX` в `DB` | Актуаторы `ON/OFF`, жалюзи; разводка `KNX_ACTUATOR_STAR` |

**Эталонный пресет** (`Saved Presets`, `Copy-on-Insert`, ключ `HYBRID_KNX_TP_DALI_UFH`):

```
  Панели/датчики/термостаты (KNX TP)        Драйверы + реле ON/OFF (DALI)
        |  SELV_KNX                                |  DALI_BUS
        +----------[ DB: KNX PSU + KNX/DALI gateway ]----------+
                    |                       |
          KNX-актуаторы в DB          UFH Manifold (KNX-актуатор клапанов
          (KNX_ACTUATOR_STAR)          на локальной ветви KNX)
```

Правила гибрида:

1. **Границы шин.** Один узел входит не более чем в одну шину каждого типа; шлюз `KNX/DALI` — устройство-член обоих сегментов и учитывается в обоих бюджетах (адрес `DALI`, ток и место в `KNX`).
2. **`KNX_ACTUATOR_STAR`.** Режим лучевой разводки: актуаторы `KNX` сосредоточены в `DB`/`LOCAL_ENCLOSURE`, а от каждого актуатора канала радиально идёт силовая труба `POWER_230V` к своей нагрузке (светильник, мотор, клапан). В отличие от локального размещения (актуатор у нагрузки, ветвь шины идёт к месту), в звезде шина не покидает щит — это экономит устройства на линии, но увеличивает число силовых труб и их общую длину. Решатель считает оба варианта и показывает дельту длин `L_eng`.
3. **`UFH Manifold`.** Узел типа `UFH Manifold` — `LOCAL_ENCLOSURE` с клапанными актуаторами `KNX`: на нём `230 V`-питание (через `FCU 3A` или от донора, если применимо), локальная ветвь шины `SELV_KNX` и датчик пола (категория `UFH_SENSOR`).
4. **Профиль освещения.** Посты в гибриде имеют `switchingProfile = BUS_KNX_DALI`: силовые перемычки между постами не создаются, к посту идёт только шина (`SELV_KNX`), нагрузка — драйвер `DALI` или актуатор `KNX`.
5. **Конверсия.** Пакетная конверсия узлов (`Classic` <-> `Hybrid KNX / DALI`) выполняется после `Clone Project` + `Purge Domain Containment & Wiring`: узлы получают профиль `BUS_KNX_DALI`, бесшинные силовые перемычки очищаются, шины и актуаторы добавляются, общая геометрия лотков сохраняется.
6. **Раздельный подсчёт.** `ResourceClaim` `BUS_DEVICE_CLAIM` каждого устройства указывает `bus_type`, `bus_segment_id`, `bus_current_ma`, адресные слоты; решатель не допускает устройство без сегмента (`BUS_DEVICE_UNASSIGNED`, `ERROR`).

### 7.6. Универсальный узел `LOCAL_ENCLOSURE`

`LOCAL_ENCLOSURE` — локальный бокс/мини-щит с DIN-рейкой или клеммником, размещаемый **в любой точке плана** (ниша, потолочный люк, гардеробная, коллекторный шкаф, мотор-бокс).

| Поле | Значения / правило |
| :--- | :--- |
| `enclosure_kind` | `DIN_RAIL` \| `TERMINAL_BLOCK` |
| `din_modules` | Целое число модулей рейки (для `DIN_RAIL`); занятые = $\sum$ `din_modules` устройств |
| `feed` | Донор `230 V` (`dbWayId`) и локальный изолятор `FCU_3A_SW`/`DP` по правилу `Mandatory Local Isolation` |
| `hosts` | `Shelly`, актуаторы `KNX`, шлюзы `DALI`, блоки питания, `Wago 221`, клеммы |
| Высота | `TOP_OF_BOX_FFL` (`z_top_m`), `z`-пояс по общему правилу |
| Хвост жилы | `local_enclosure` из `tail_lengths_m` (`Rules Engine`), по умолчанию `+0.50 m` |
| Preset | `Saved Presets` (`Copy-on-Insert`): типовые наполнения, `UFH Manifold`, шкаф штор |

Правила:

1. Заполнение: $\sum \texttt{din\_modules}_{\text{устройств}} \le \texttt{din\_modules}_{\text{ёмкость}} \times (10000 - \texttt{spare\_bps}) / 10000$, где `spare_bps = 2000` (резерв `SPARE`); превышение — `ENCLOSURE_DIN_OVERFLOW` (`ERROR`).
2. `LOCAL_ENCLOSURE` — полноценная вершина графа: через него могут проходить трубы `POWER_230V`, `SELV_KNX`, `DALI_BUS`; сегрегация применяется внутри бокса: если в одном корпусе есть заявки `ENCLOSURE_DIN_CLAIM` и `BAND_I_ELV`, и `BAND_II_LV`, решатель выставляет `ENCLOSURE_DIVIDER_REQUIRED` и добавляет перегородку в BOM (S14.7).
3. Принадлежность этапу: сборка и маркировка — `STAGE_4_DB_ENCLOSURES`; установка бокса в стене — `STAGE_1_BOXES`.
4. Бокс без донора `230 V` при наличии в нём устройств с питанием — `ENCLOSURE_NO_POWER_DONOR` (`ERROR`).
5. Если реле нельзя разместить в подрозетнике глубиной не более `68 mm` (`BACKBOX_DEPTH_EXCEEDED`), решатель предлагает перенос в ближайший `LOCAL_ENCLOSURE` или в `DB`.

### 7.7. Реестр тревог домена `Smart & Bus` (сводка)

| Группа | Коды |
| :--- | :--- |
| Реле | `SHADING_PROFILE_UNSET`, `SHADING_RELAY_COUNT_MISMATCH`, `SHADING_LOCAL_ISOLATION_MISSING`, `SHADING_DB_WAY_NOT_LOCKABLE`, `SHADING_SWITCH_REQUIRED`, `SHADING_CONDUCTOR_COUNT_MISMATCH`, `SHADING_NEUTRAL_BORROWED`, `DIN_BRACKET_MISSING`, `ENCLOSURE_DIN_OVERFLOW`, `BACKBOX_DEPTH_EXCEEDED`, `BACKBOX_THIN_WALL_CHECK` |
| `DALI` | `DALI_ADDRESS_LIMIT_EXCEEDED`, `DALI_ADDRESS_NEAR_LIMIT`, `DALI_BUS_CURRENT_EXCEEDED`, `DALI_VOLTAGE_DROP_EXCEEDED`, `DALI_LENGTH_LIMIT_EXCEEDED`, `DALI_RING_TOPOLOGY_FORBIDDEN`, `DALI_LONG_STAR_FORBIDDEN`, `DALI_TREE_TOO_DEEP`, `DALI_MULTIPLE_PSU`, `DALI_PSU_MISSING`, `DALI_SEGMENT_DISCONNECTED`, `DALI_SEGREGATION_VIOLATION`, `DALI_CABLE_SECTION_UNSUPPORTED`, `DALI_DEVICE_CURRENT_UNKNOWN` |
| `KNX` | `KNX_RING_TOPOLOGY_FORBIDDEN`, `KNX_DEVICE_LIMIT_EXCEEDED`, `KNX_DEVICE_NEAR_LIMIT`, `KNX_PSU_CURRENT_EXCEEDED`, `KNX_PSU_DISTANCE_EXCEEDED`, `KNX_DEVICE_DISTANCE_EXCEEDED`, `KNX_TOTAL_LENGTH_EXCEEDED`, `KNX_SEGREGATION_VIOLATION`, `KNX_CABLE_TYPE_UNSUPPORTED`, `KNX_PSU_MISSING`, `KNX_MULTIPLE_PSU`, `KNX_SEGMENT_DISCONNECTED` |
| Гибрид / бокс | `BUS_DEVICE_UNASSIGNED`, `ENCLOSURE_DIN_OVERFLOW`, `ENCLOSURE_NO_POWER_DONOR`, `ENCLOSURE_DIVIDER_REQUIRED` |

Серьёзности: `BLOCKER` блокирует `Freeze` версии сметы (`DRAFT -> SENT`, раздел 9), `ERROR` блокирует выдачу `Field Execution Pack`, `WARN` и `INFO` не блокируют, но попадают в лист допущений.

### 7.8. Граничные случаи домена 4

| Случай | Правило |
| :--- | :--- |
| Шторы нескольких моторов в одной нише | Одно реле на мотор; один пост может нести несколько `SHUTTER_UP_DN`-механизмов (каждый — отдельный `Shelly` в соседней коробке или в `LOCAL_ENCLOSURE`); для двух реле в одной коробке $D_{\text{req}} = 68$ |
| Драйвер `DALI_DT6_DT8` на ленте `RGBW` | `daliAddressesUsed = 2` (`DT8`), 2 слота в бюджете сегмента |
| Нулевой сегмент (устройств нет) | Пустой `bus_segment` удаляется; `Freeze` не блокируется |
| `DALI` и `KNX` на одной трассе | Категории `DALI_BUS` и `SELV_KNX` не делят одну трубу: прокладываются раздельными трубами; общий носитель допустим только в лотке с перегородкой `Divider` |
| Удаление домена (`Purge Domain Containment & Wiring`) | Кабели шин, реле и боксы домена очищаются; `bus_segments` пересоздаются при следующей расстановке; общая геометрия лотков сохраняется |
| `cancellation_status = ABANDONED_IN_PLACE` для реле/привода | Принятые `STAGE_1_BOXES`/`STAGE_2_CONTAINMENT` сохраняются в истории; жилы связи, снятой с выполнения (`UP`, `DN`, `S1`, `S2`), немедленно удаляются из `conduit_pull_items` общих труб (см. раздел 10, транзит) |
| Мотор в клиентской поставке (`CLIENT_SUPPLIED`) | `0` центов материал, норма монтажа сохраняется, оговорка о гарантии в КП |

## 8. Домен 5 — `ELV / Network`: `IT & Wi-Fi`, `CCTV & Access`, `Coax / TV`

Домен 5 покрывает слаботочные системы: структурированную кабельную сеть (`RJ45`, `Wi-Fi AP`), видеонаблюдение и контроль доступа, коаксиальное ТВ. Политика топологии проекта задаётся полем `elvTopologyPolicy`: `COMMERCIAL_STAR_STRUCTURED` (профиль `Office Star`) или `RESIDENTIAL_FLEX` (профиль `Home Multi-Floor Cascade`). Число этажей произвольно: `1, 2, 3 .. N`, подвал, крыша (`floorIndex = -1..N`).

### 8.1. Узлы сети (`NetworkHub`) и их роли

```typescript
export type NetworkHubRole =
  | 'ISP_ROUTER' | 'SWITCH' | 'POE_SWITCH'
  | 'SERVER_DATA_RACK' | 'IDF_PATCH_RACK' | 'NVR';

export interface NetworkHub {
  id: string;
  floorId: string;                    // 1..N этажей
  role: NetworkHubRole;
  pos: { x_px: number; y_px: number; z_top_mm: number };      // целые; z — TOP_OF_BOX_FFL
  parentHubId?: string;               // восходящая связь
  spareUplinkCat6: boolean;           // резервная жила/линия восходящей связи
  patchPanelPorts?: 24 | 48;
  poeBudgetWatts?: number;            // целые W
  powerDonorNodeId?: string;          // розетка 230 V, питающая хаб
}
```

| Роль | Назначение | Допустимые родители | Обязательные условия |
| :--- | :--- | :--- | :--- |
| `ISP_ROUTER` | Ввод провайдера, маршрутизатор/шлюз | — (корень) | Донор `230 V` (`HUB_NO_230V_DONOR`); место ввода провайдера (`external_tail_m` на границе PDF для наружной трассы) |
| `SWITCH` | Коммутатор без `PoE` | `ISP_ROUTER`, `SWITCH`, `POE_SWITCH` (`RESIDENTIAL_FLEX`) | Донор `230 V`; порты по 8.4 |
| `POE_SWITCH` | Коммутатор с `PoE` для `AP`, камер, панелей | `ISP_ROUTER`, `SWITCH`, `POE_SWITCH` | Донор `230 V`; бюджет `PoE` по 8.5 |
| `SERVER_DATA_RACK` | Серверная стойка / `MDF` | `ISP_ROUTER` или корень | Донор `230 V` (отдельная группа), питание стойки, патч-панели `24/48 p` |
| `IDF_PATCH_RACK` | Этажный кросс (`IDF`) | `SERVER_DATA_RACK` | Восходящая связь в `MDF`, `spareUplinkCat6 = TRUE`, донор `230 V` |
| `NVR` | Видеорегистратор | `POE_SWITCH` или `SERVER_DATA_RACK` | Донор `230 V`, порты по 8.6 |

**Универсальные правила хаба:**

1. **Розетка `230 V` у каждого хаба.** Каждый `NetworkHub` обязан иметь `powerDonorNodeId` — розеточный выход (`SOCKET_OUTLET` отдельной группы) либо выделенную розетку стойки; отсутствие — `HUB_NO_230V_DONOR` (`ERROR`). Для `SERVER_DATA_RACK` / `IDF_PATCH_RACK` розетка выделяется отдельной группой `RCBO` (радиал), в BOM — блок розеток (`RACK_PDU`) и, при необходимости, `UPS`.
2. **Высота.** Хаб размещается по `TOP_OF_BOX_FFL`: настенный шкаф — по верхней кромке корпуса, розетка донора — по верхней кромке подрозетника.
3. **Изоляция нуля** хаба от розеток других групп: `RCBO` neutral isolation (раздел 10, транзитные нули).

### 8.2. Правило сегрегации: слаботочка не идёт в силовых трубах

Строгий запрет: любой кабель категории `ELV_DATA`, `SELV_KNX`, `DALI_BUS`, `UFH_SENSOR` и коаксиал не укладывается в трубы категории `POWER_230V`, `AC_PANEL_DEDICATED` и `LED_DC_LOW_VOLT`. Исключение отсутствует.

| Нарушение | Код | Серьёзность |
| :--- | :--- | :--- |
| Кабель `ELV_DATA`/коаксиал в трубе `POWER_230V` | `ELV_IN_POWER_CONDUIT` | `BLOCKER` |
| `ELV_DATA` и `POWER_230V` в одном лотке без `Divider` | `ELV_TRAY_DIVIDER_MISSING` | `BLOCKER` |
| `ELV_DATA` рядом с `230 V` в одной нише коробки без перегородки | `ELV_BOX_SEGREGATION_MISSING` | `ERROR` |
| Параллельный пробег `ELV` и `230 V` в одном канале (штроба) $> 0.3 \text{ m}$ без разделения | `ELV_PARALLEL_RUN_CLOSE` | `WARN` |

Межэтажные слаботочные линии идут по `Inter-Floor Risers` с сегрегацией `SELV_ELV` (домен 1); `PASS_THROUGH` стояков отражается транзитным маркером на промежуточных этажах.

### 8.3. Профили топологии

#### 8.3.1. `Office Star` (`COMMERCIAL_STAR_STRUCTURED`)

Каждая точка `RJ45`, каждая `Wi-Fi AP` и каждая камера `CCTV` сводятся **звездой** в серверную стойку `SERVER_DATA_RACK` (`MDF`) либо в этажный `IDF_PATCH_RACK` с восходящей связью `IDF -> MDF`. Каскады на мини-свитчах запрещены.

```
              +-----------------------+
              |  SERVER_DATA_RACK     |
              |  MDF: патч-панели     |
              |  24/48 p, PDU, UPS    |
              +----+-----+------+-----+
         Cat6 звезда|    |      |  uplink Cat6 (+ spare)
     +--------------+    |      +-----------------+
     v                   v                        v
  RJ45/AP/CCTV      RJ45/AP/CCTV        +--------------------+
  (этаж GF)         (этаж 1F)           | IDF_PATCH_RACK 2F  |
                                        +----+---+---+-------+
                                             v   v   v  RJ45/AP/CCTV
```

Правила `Office Star`:

1. **Звезда.** `ConduitEdge` каждой конечной точки заканчивается в порту патч-панели `MDF` или `IDF`; конечная точка не может иметь `parentHubId` типа `SWITCH`/`POE_SWITCH` (мини-свитч на этаже) — `COMMERCIAL_CASCADE_FORBIDDEN` (`BLOCKER`).
2. **Патч-панели.** Число портов $P_{\text{needed}} = \lceil P_{\text{endpoints}} \times (10000 + \texttt{elv\_spare\_ports\_bps}) / 10000 \rceil$ с `elv_spare_ports_bps = 2000` (`Rules Engine`). Панели подбираются детерминированно: $n_{48} = \lfloor P_{\text{needed}} / 48 \rfloor$, остаток $r = P_{\text{needed}} - 48 n_{48}$; при $r = 0$ — панелей нет, при $0 < r \le 24$ — одна панель `24 p`, при $r > 24$ — одна панель `48 p`. Результат фиксируется в `patchPanelPorts` и в BOM (`PATCH_PANEL_24`, `PATCH_PANEL_48`, органайзеры, шнуры).
3. **Питание стойки.** Стойка/`IDF` получают `RACK_PDU`, выделенную группу `RCBO` и, при указании, `UPS`; сумма мощности стойки учитывается в донорской группе: $P_{\text{rack}} = \sum P_{\text{active}} \times (10000 + \texttt{headroom\_bps}) / 10000$ (`headroom_bps = 2500`, `Rules Engine`).
4. **Каскад заблокирован.** Все «лишние» хабы-свитчи в этаже — ошибка маршрутизации; активные порты (`SWITCH`/`POE_SWITCH`) размещаются только внутри стойки.
5. **Восходящая связь `IDF -> MDF`.** Основная `Cat6` + резервная линия (`spareUplinkCat6 = TRUE`), иначе `UPLINK_SPARE_MISSING` (`WARN`).
6. **Длина.** Постоянная линия $L_{\text{eng}} \le 90 \text{ m}$ (канал с шнурами — $100 \text{ m}$); превышение — `ELV_CHANNEL_LENGTH_EXCEEDED` (`ERROR`).

#### 8.3.2. `Home Multi-Floor Cascade` (`RESIDENTIAL_FLEX`)

Допускаются любые каскадные схемы между этажами: лучи из хаба первого этажа либо шлейф `Daisy-Chain`.

```
 1F: ISP_ROUTER --(Cat6, riser)--> 2F: POE_SWITCH --(Cat6, riser)--> 3F: SWITCH
       |                                 |                               |
   RJ45 / TV                        AP / CCTV / RJ45                  RJ45 / AP
```

Правила `Home Multi-Floor Cascade`:

1. **Цепочка родителей.** Каждый хаб (кроме корня `ISP_ROUTER`) имеет `parentHubId`; граф хабов — дерево без циклов (`HUB_PARENT_CYCLE`, `BLOCKER`).
2. **Межэтажный стояк.** Связь `этаж N -> этаж N+1` идёт по `Inter-Floor Risers` (категория `ELV_DATA`, сегрегация `SELV_ELV`); длина стояка — `vertical_length_m` (вручную) плюс горизонтальные участки.
3. **Резервная линия.** `spareUplinkCat6 = TRUE` рекомендуется на каждой восходящей связи; без неё — `UPLINK_SPARE_MISSING` (`INFO`).
4. **Глубина каскада.** Больше `4` последовательных коммутаторов подряд — `CASCADE_DEPTH_WARN` (`WARN`).
5. **Порты и `PoE`** — по 8.4 и 8.5 для каждого хаба независимо.
6. **Размещение хаба на этаже.** Предпочтительно в нише/шкафу рядом с розеткой донора; если ниши нет, добавляется `LOCAL_ENCLOSURE` (раздел 7.6) под активное оборудование.

### 8.4. Подсчёт портов

Для хаба $h$:

$$P_{\text{needed}}(h) = P_{\text{endpoints}}(h) + P_{\text{down}}(h) + P_{\text{up}}(h) + P_{\text{spare}}(h), \quad P_{\text{spare}}(h) = \left\lceil \frac{(P_{\text{endpoints}} + P_{\text{down}} + P_{\text{up}}) \cdot \texttt{elv\_spare\_ports\_bps}}{10000} \right\rceil$$

где $P_{\text{endpoints}}$ — оконечные точки (`RJ45`, `AP`, камера, панель, датчик), $P_{\text{down}}$ — нисходящие линки на дочерние хабы (`1` на каждого + `1` при `spareUplinkCat6`), $P_{\text{up}}$ — восходящий линк (`1` + `1` резервный). Размер коммутатора выбирается из стандартного ряда: `8, 16, 24, 48` (минимальный $\ge P_{\text{needed}}$); если $P_{\text{needed}} > 48$ — `2+` коммутатора в одном хабе, каскад разрешён только в `RESIDENTIAL_FLEX`, в `Office Star` — стек в стойке.

| Код | Условие | Серьёзность |
| :--- | :--- | :--- |
| `HUB_PORTS_EXCEEDED` | $P_{\text{needed}}$ превышает максимально выбираемый размер без стека | `ERROR` |
| `HUB_PORTS_NEAR_LIMIT` | Заполнение $\ge 9000 \text{ bps}$ выбранного размера | `INFO` |
| `ENDPOINT_UNASSIGNED` | Оконечная точка без хаба/панели | `ERROR` |
| `UPLINK_SPARE_MISSING` | Нет резервной восходящей линии | `WARN` / `INFO` |

### 8.5. Бюджет `PoE`

Каждая оконечная точка имеет `poe_draw_w` (целые ватты, из `catalog_item.attributes`) и класс порта `PoE_CLASS` (`AF` $\le 15$ W, `AT` $\le 30$ W, `BT` $\le 60$ W на порту; `poe_port_max_w` из каталога).

$$W_{\text{poe}}(h) = \sum_{e \in \text{endpoints}(h)} \texttt{poe\_draw\_w}_e, \qquad W_{\text{poe}}(h) \le \left\lfloor \frac{\texttt{poeBudgetWatts}(h) \cdot (10000 - \texttt{poe\_headroom\_bps})}{10000} \right\rfloor$$

`poe_headroom_bps = 2000` (`Rules Engine`). Проверка по портам: $\texttt{poe\_draw\_w}_e \le \texttt{poe\_port\_max\_w}$.

| Код | Условие | Серьёзность |
| :--- | :--- | :--- |
| `POE_BUDGET_EXCEEDED` | $W_{\text{poe}} > $ допустимого | `ERROR` |
| `POE_PORT_CLASS_EXCEEDED` | Потребление точки выше класса порта | `ERROR` |
| `POE_BUDGET_UNKNOWN` | `POE_SWITCH` без `poeBudgetWatts` | `ERROR` |
| `POE_ON_NON_POE_HUB` | `PoE`-точка подключена к `SWITCH` без `PoE` | `ERROR` |

Питание `NVR` и точек доступа через `PoE` складывается в общий бюджет коммутатора, к которому они подключены.

### 8.6. `CCTV & Access`

**CCTV.** Камеры — `PoE`-оконечные точки с `poe_draw_w`; запись — `NVR` (`role = NVR`). Дисковый объём и каналы не рассчитываются планом (параметры каталога); количество каналов `NVR`: $C_{\text{nvr}} \ge N_{\text{cam}}$ из каталога (`NVR_CHANNELS_EXCEEDED`, `ERROR`). Камеры монтируются на `TOP_OF_BOX_FFL`-стандартах для потолочных/настенных коробок; выходы в стену — круглые отверстия по `CENTER_AXIS_FFL` (`CL`) в реестре `Openings & BWIC`.

**Access.** Контроллер двери, считыватель, электрозамок/защёлка, кнопка выхода (`REX`), блок питания замка:

| Компонент | Кабель / труба | Категория | Правило |
| :--- | :--- | :--- | :--- |
| Считыватель -> контроллер | `Cat6` или экранированный многожильный | `ELV_DATA` | Отдельная труба от `230 V` |
| Замок/защёлка | `DC` пара `2 x 1.0 mm²` | `LED_DC_LOW_VOLT` (низковольтная `DC`) | Просадка `DC` по формуле раздела 12 |
| Кнопка `REX`, магнитный контакт | `2 x 0.5 mm²` | `ELV_DATA` | Одна труба с кабелем считывателя допустима |
| Блок питания контроллера/замка | `230 V` первичная | `POWER_230V` | Локальный изолятор `FCU_3A_SW`; донор — отдельная группа |

Код `ACCESS_LOCK_DC_DROP_EXCEEDED` (`ERROR`) выдаётся, если просадка на линии замка превышает лимит `DC` (раздел 12).

### 8.7. `Coax / TV`

- Топология — **звезда**: каждая розетка `TV` (`RG6` коаксиал, категория `ELV_DATA`) идёт отдельной линией в узел `TV head-end` (`LOCAL_ENCLOSURE` или `SERVER_DATA_RACK`) с распределителем/усилителем.
- Максимальная длина линии без усилителя `coax_max_run_m = 60` (`Rules Engine`); превышение — `COAX_RUN_LENGTH_EXCEEDED` (`WARN`, в BOM автоматически добавляется усилитель `TV_AMPLIFIER`).
- Число выходов пассивного делителя $\le 8$ (`coax_splitter_fanout_max`); при превышении — `COAX_SPLITTER_FANOUT_EXCEEDED` (`ERROR`), решатель предлагает каскад делителей через усилитель.
- Коаксиал не размещается в трубах `POWER_230V` (`ELV_IN_POWER_CONDUIT`); пересечения с `230 V` — под прямым углом.
- Питание усилителя — розетка `230 V` у узла (`HUB_NO_230V_DONOR` применяется к узлам `TV head-end`).

### 8.8. BOM домена 5

| Позиция | `cost_class` | Правило количества |
| :--- | :--- | :--- |
| Розетка `RJ45` / панель `TV` / накладка | `MATERIAL_SUPPLY` | По числу оконечных точек, в `Total Modular Gangs / Accessories: N pcs` как модульные посты |
| Кабель `Cat6`, `RG6`, прочие | `MATERIAL_SUPPLY` | Агрегирование по проекту, бухты (раздел 9) |
| Патч-панели `24/48 p`, органайзеры | `MATERIAL_SUPPLY` | По 8.3.1 |
| Коммутатор/`PoE`-коммутатор | `MATERIAL_SUPPLY` | Размер по 8.4 |
| Монтаж точек, протяжка, обжим | `FIELD_LABOR` | `point_assembly` + нормы |
| Конфигурирование сети, `NVR`, `Wi-Fi`-план | `ENGINEERING_SERVICE` | `EE`-услуга, `0` центов в `BWP`/`Motivation` |

### 8.9. Сводка кодов тревог домена `ELV / Network`

`ELV_IN_POWER_CONDUIT`, `ELV_TRAY_DIVIDER_MISSING`, `ELV_BOX_SEGREGATION_MISSING`, `ELV_PARALLEL_RUN_CLOSE`, `COMMERCIAL_CASCADE_FORBIDDEN`, `HUB_PARENT_CYCLE`, `HUB_NO_230V_DONOR`, `HUB_PORTS_EXCEEDED`, `HUB_PORTS_NEAR_LIMIT`, `ENDPOINT_UNASSIGNED`, `UPLINK_SPARE_MISSING`, `CASCADE_DEPTH_WARN`, `ELV_CHANNEL_LENGTH_EXCEEDED`, `POE_BUDGET_EXCEEDED`, `POE_PORT_CLASS_EXCEEDED`, `POE_BUDGET_UNKNOWN`, `POE_ON_NON_POE_HUB`, `NVR_CHANNELS_EXCEEDED`, `ACCESS_LOCK_DC_DROP_EXCEEDED`, `COAX_RUN_LENGTH_EXCEEDED`, `COAX_SPLITTER_FANOUT_EXCEEDED`.

### 8.10. Алгоритм `validateElvGraph`

```
1. policy = project.elvTopologyPolicy
2. for hub in hubs: if hub.powerDonorNodeId is null -> HUB_NO_230V_DONOR
3. parent graph: cycle -> HUB_PARENT_CYCLE
4. for edge in conduits where category in ELV set:
      host conduit category == POWER_230V|AC_PANEL_DEDICATED|LED_DC_LOW_VOLT -> ELV_IN_POWER_CONDUIT
      tray without Divider shared with POWER_230V                          -> ELV_TRAY_DIVIDER_MISSING
      L_eng_mm > 90000                                                     -> ELV_CHANNEL_LENGTH_EXCEEDED
5. if policy == COMMERCIAL_STAR_STRUCTURED:
      for endpoint: terminate_hub.role not in {SERVER_DATA_RACK, IDF_PATCH_RACK} -> COMMERCIAL_CASCADE_FORBIDDEN
      patch panel counts by 8.3.1 ; IDF uplink spare check
   else (RESIDENTIAL_FLEX):
      cascade depth, ports per hub (8.4), PoE budget (8.5)
6. emit metrics { P_needed[h], W_poe[h], panels, depth, alerts[] }
```

Все метрики — целочисленные; результаты передаются в `Estimate & Output` (раздел 9) и в `Explain Calculation` для каждого хаба.

## 9. Домен 6 — `Estimate & Output`: `Compiled BOM & 7 Pockets`, `Client & Field Sheets`

Домен 6 — единственная вкладка, которая читает результат `Unified Graph Solver` (раздел 11): она не создаёт геометрию, а **компилирует** выходы Pass 2 в BOM, смету, слепки и документы. Домен изолирован от остальных вкладок `[INV-07]`: данные приходят только через `graph_solves` (неизменяемый результат прохода) и версию сметы.

### 9.1. `Compiled BOM & 7 Pockets`

#### 9.1.1. Строка BOM (`BomLine`)

```typescript
// @contract [CTR-02]
export type CostClass = 'MATERIAL_SUPPLY' | 'FIELD_LABOR' | 'ENGINEERING_SERVICE';
export type StageKey =
  | 'STAGE_1_BOXES' | 'STAGE_2_CONTAINMENT' | 'STAGE_3_CABLING'
  | 'STAGE_4_DB_ENCLOSURES' | 'STAGE_5_SECOND_FIX' | 'STAGE_6_TESTING_EAC';

export type NormMaturityStatus = 'SHADOW_RUN' | 'LIVE_VALIDATED';
export type ProjectStandDownStatus = 'NORMAL_OPS' | 'SYNC_STALE_WARNING' | 'STAND_DOWN_ACTIVE' | 'STAND_DOWN_OVERRIDDEN';

export interface BomLine {
  line_id: string;                       // детерминированный ключ: sha256(source_key + sku_code + stage)
  source_kind: 'CATALOG_ITEM' | 'POINT_ASSEMBLY' | 'CONTAINMENT_ASSEMBLY' | 'MANUAL';
  sku_code: string | null;
  cost_class: CostClass;                 // ровно один класс на строку [INV-08]
  stage: StageKey;
  norm_maturity_status: NormMaturityStatus; // переносится в [CTR-01] и [CTR-02] (ApprovedEstimateSnapshot)
  catalog_sub_group: string | null;      // необязательная подметка каталога, только фильтр UI
  qty_milli: bigint;                     // количество в тысячных долях единицы
  unit: 'PCS' | 'M' | 'REEL' | 'STICK' | 'COIL' | 'SET' | 'H';
  material_purchase_cents: bigint;       // 0n для CLIENT_SUPPLIED и для не-MATERIAL_SUPPLY
  client_price_cents: bigint;
  client_supplied: boolean;
  seeded_norm_minutes_tenths: bigint;    // 0n для MATERIAL_SUPPLY и ENGINEERING_SERVICE
  labor_rate_ref: string | null;
  cancellation_status: 'ACTIVE' | 'CANCELLED_PRE_START' | 'ABANDONED_IN_PLACE';
  origin_node_ids: string[];             // plan_nodes / conduit_edges
}
```

#### 9.1.2. Назначение `cost_class` (правила разбора позиции)

Источник (`catalog_item`, `point_assembly`, `containment_assembly`) раскладывается в одну или несколько строк; каждая строка получает **ровно один** `cost_class` `[INV-08]`.

| Источник | Строка | `cost_class` | `material_purchase_cents` | `seeded_norm_minutes_tenths` |
| :--- | :--- | :--- | :--- | :--- |
| `catalog_item` с физическим материалом | Закупка | `MATERIAL_SUPPLY` | цена закупки $\times$ qty; `0n` при `CLIENT_SUPPLIED` | `0n` |
| `catalog_item` (трудовой SKU) | Монтаж | `FIELD_LABOR` | `0n` | норма каталога $\times$ qty |
| `point_assembly` (`assembly_components`) | Материалы компонентов | `MATERIAL_SUPPLY` (по каждому компоненту) | сумма | `0n` |
| `point_assembly` | Труд по сборке | `FIELD_LABOR` (одна строка на точку и этап) | `0n` | $\sum$ норм компонентов |
| `containment_assembly` | Труба/лоток/фасонина/крепёж/перегородки | `MATERIAL_SUPPLY` | сумма | `0n` |
| `containment_assembly` | Прокладка | `FIELD_LABOR` | `0n` | норма на метр $\times L_{\text{raw}}$ |
| `ESTIMATION_FEE_SKU`, схема `ETEK`, пусконаладка `EE` | Услуга | `ENGINEERING_SERVICE` | `0n` | `0n` |
| Ручная строка `FIELD_LABOR` (доплата за дополнительные модульные посты) | Труд | `FIELD_LABOR` | `0n` | введённая норма |

Правила:

1. Изоляция кармана `2. Motivation` в `Node 3` и в `[CTR-02]` идёт 1:1 по `stage` (общий ENUM `installation_stage`, `00_MASTER_CONTEXT` §4.3). `catalog_sub_group` — необязательная текстовая подметка каталога для фильтров UI; в расчётах карманов не участвует (см. `03`).
2. `ENGINEERING_SERVICE` не имеет нормы: в `[CTR-02]` у такой строки `seeded_norm_minutes_tenths = 0` — карман `1. BWP` и `2. Motivation` получают `0` центов.
3. Строка `CLIENT_SUPPLIED`: `material_purchase_cents = 0n`, `client_price_cents` материала `= 0n`, труд монтажа остаётся полным; в КП печатается автоматическая оговорка о разграничении гарантии.
4. Строка с `cancellation_status = CANCELLED_PRE_START` исключается из BOM, нарядов, закупки и ФОТ; `ABANDONED_IN_PLACE` сохраняет принятые и оплаченные ранние этапы в истории и ФОТ, но блокирует последующие этапы строки и немедленно снимает жилы снятых связей из `conduit_pull_items` (раздел 10, транзит).
5. Коэффициенты запаса (`waste_factors_bps`, `Rules Engine`) применяются **до** формирования строк закупки, а не к цене.
6. Ценообразование не использует ИИ `[INV-06]`: цены берутся из `catalog_item` по версии каталога, зафиксированной в версии сметы.

#### 9.1.3. Правила длин и округления (кабельные бухты, трубы, профили)

Для каждой трассы решатель хранит $L_{\text{raw}}$ (целые миллиметры):

$$L_{\text{raw}} = |X_2 - X_1| + |Y_2 - Y_1| + \Delta Z + L_{\text{tails}}$$

Два производных значения:

$$L_{\text{eng}} = \left\lceil \frac{L_{\text{raw}} \times 10500}{10000} \right\rceil, \qquad L_{\text{bom}}^{\text{cable}} = \left\lceil \frac{L_{\text{raw}} \times (10000 + w_{\text{cable}})}{10000} \right\rceil, \qquad L_{\text{bom}}^{\text{conduit}} = \left\lceil \frac{L_{\text{raw}} \times (10000 + w_{\text{conduit}})}{10000} \right\rceil$$

где `w_cable = 1200`, `w_conduit = 1000` (`waste_factors_bps`, `Rules Engine`). $L_{\text{eng}}$ идёт в расчёт падения напряжения (раздел 12) и в выгрузку `ElectricalOM`; $L_{\text{bom}}$ — только в закупку.

**Округление до упаковок — после агрегирования по проекту:**

| Категория | Ключ агрегирования | Единица упаковки | Формула закупки |
| :--- | :--- | :--- | :--- |
| Кабель/жилы (силовые, шины, `ELV`) | `sku_code` + сечение + число жил | бухта `100 m` (`100000 mm`) | $n_{\text{reel}} = \lceil \sum L_{\text{bom}}^{\text{cable}} / 100000 \rceil$ |
| Гофра/труба `Ø16 / 20 / 25 / 32 mm` | `sku_code` + диаметр + цвет (`FLOOR_RED` / `CEILING_BLUE`) | бухта/хлыст по `pack_len_mm` каталога | $n_{\text{pack}} = \lceil \sum L_{\text{bom}}^{\text{conduit}} / \texttt{pack\_len\_mm} \rceil$ |
| Алюминиевый профиль для `LED` | тип профиля (врезной / накладной / угловой / теневой) | хлыст `2 m` / `3 m` | $n_{\text{stick}} = \lceil \sum L_{\text{strip}} / \texttt{stick\_len\_mm} \rceil$ (подбор хлыстов минимизирует остаток; при равенстве — меньшее число хлыстов) |
| Лотки и короба (`containment_assembly`) | `sku_code` | штука `2 m` / `3 m` | $\lceil L_{\text{raw}} \times 10000 / (10000 \cdot \texttt{pack\_len\_mm}) \rceil$ + фасонина |
| Штучные позиции | `sku_code` | `PCS` | сумма количеств |

Ключевые правила:

1. **Округление один раз.** Сначала суммируются $L_{\text{bom}}$ по всему проекту по ключу агрегирования, затем применяется `CEIL`; округление «по трассе» запрещено.
2. **Остаток бухты** (неиспользованный хвост) — часть `material_purchase_cents` кармана `0. Materials`; клиентская цена строки печатается по проданным упаковкам.
3. **Разные сечения — разные ключи.** `1.0 mm²` и `1.5 mm²` не объединяются; многожильные кабели (`DALI`, `KNX`, `Cat6`, `RG6`) учитываются каждый по своему `sku_code`.
4. **Одножильные провода в трубах** группируются по цвету изоляции и тегу: `Brown`, `Blue`, `Green/Yellow`, `Black`, `Grey` — отдельные ключи; рукава `Brown sleeving` — отдельная штучная позиция, число: два на конец жилы `Black`/`Grey` в строках `2W-xx`, `PB-xx`, `S1-xx`, `S2-xx`.
5. **Фасонина, крепёж, перегородки** `containment_assembly` добавляются автоматически (отводы, клипсы, `Divider`-ленты по `Band I / Band II`).
6. **Отдельные строки `EXT_RING_10MM`**: $\sum n_{\text{ring}}$ из решателя.
7. **Инженерная длина `ElectricalOM`:** $L_{\text{eng}}$ каждой линии $\le$ `maxEngineeringLengthM` группы (раздел 12).

#### 9.1.4. Живой счётчик в шапке сметы

В шапке экрана `Estimate & Output` и в шапке КП отображается:

```
Total Modular Gangs / Accessories: N pcs
```

$$N = \sum_{b \in \text{backboxes}} \sum_{g \in \text{gangs}(b)} \mathbb{1}[g \text{ — модульная или } \texttt{BS 1363} \text{ позиция}]$$

Правила счётчика:

- Считается каждая занятая модульная позиция механизмов (`1W`, `2W`, `INT`, `PUSH_NO`, `SHUTTER_UP_DN`, `WC_FAN_PERM_LIVE`, розетки, `RJ45`, `TV`, заглушки модулей) в наборных подрозетниках; `BS 1363` аксессуары (розетки, `Switched FCU`) считаются отдельно от `European modular accessories`, но входят в общую сумму `N`.
- DIN-устройства `DB` и светильники в счётчик не входят.
- Счётчик обновляется живым пересчётом на каждое изменение `plan_nodes`; значение — целое.
- Если для проекта требуется доплата за дополнительный модульный труд (пост с высокой плотностью механизмов), инженер добавляет **ручную строку `FIELD_LABOR`** с нормой и запасом; глобального коэффициента нет.

#### 9.1.5. Поток в `[CTR-02]` и карман-панель `Shift+P`

```
 [Solver Pass 2] -> [BomLine[]] -> [quote_lines] -> [DRAFT -> SENT: quote_versions Freeze]
                                                       |
                                                       v
                                       [CTR-02 budget_allocation_snapshot]
                                       { lines[], adjustments[], vat_regime }
                                                       |
                                                       v
                                        Node 3: 0. Materials + 1..7 pockets
```

Сборка слепка `budget_allocation_snapshot` (`ApprovedEstimateSnapshot`, `snapshot_schema_version = 1`) выполняется строго при переходе `SENT -> APPROVED` (или прямом `DRAFT -> APPROVED`, разд. 9.4): каждая `BomLine` становится `lines[i]` с полями `cost_class`, `stage`, `norm_maturity_status`, `qty`, `client_price_cents`, `material_purchase_cents`, `client_supplied`, `seeded_norm_minutes_tenths`, `labor_rate_ref`, а в шапке слепка фиксируется `graph_expected_roughin_cents` (ожидаемая по графу закупочная стоимость черновой корзины материалов объекта для контроля `Node 4` `#3.5`); скидка директора — в `adjustments[]` (`kind = DIRECTOR_DISCOUNT`, `amount_cents`, обязательный `reason`). Строки `ENGINEERING_SERVICE` передаются с `seeded_norm_minutes_tenths = 0`.

Формулы распределения по карманам (`0. Materials`, `1. BWP`, `2. Motivation`, `3. Buffer / AWP`, `4. Taxes`, `5. Engineering & Supervision`, `6. Company Expenses`, `7. Margin`) и правило остатка центов — **только в `03_MOTIVATION_AND_7POCKETS_LEDGER.md`** (Single-Home Rule); этот раздел не дублирует формул.

**Контракт Anti-Anchoring (`Rules Engine`) и ворота `Quote Approval Gate` (`[P1]`, `[P5]`):**

1. **Ноль зашитых ставок (`.default()` запрещён).** В `Zod`-схемах (`RulesParametersSchema`), расчётном коде `TypeScript` и `DEFAULT`-выражениях столбцов `PostgreSQL` запрещены любые зашитые числовые значения финансовых, налоговых, карманных и наценочных ставок (`*_cents`, `*_bps`). При отсутствии любого обязательного ключа в `rules_versions.parameters` (`rules_snapshot`) валидатор немедленно выбрасывает `RULES_PARAMETER_MISSING`.
2. **`HARD_BLOCK` `NEGATIVE_LINE_CONTRIBUTION`.** Если в любой строке `FIELD_LABOR` или `ENGINEERING_SERVICE` сумма обязательных карманов `1..5` превышает чистую клиентскую цену строки без НДС ($\text{Rest} = C - (P_1+P_2+P_3+P_4+P_5) < 0$), компилятор сметы выставляет сигнал уровня `signal_severity = 'HARD_BLOCK'` с кодом `NEGATIVE_LINE_CONTRIBUTION`, блокирующий переходы `DRAFT -> SENT` (T1) и `DRAFT -> APPROVED` (T3), пока строка не переоценена или не утверждена явным решением `DIRECTOR` (`quote.approve`) с обязательным `reason`.

**`Shift+P` — ящик 7 карманов (только `DIRECTOR_VIEW`).** Клавиша `Shift+P` открывает боковой ящик с предпросмотром бюджета на основе текущей версии сметы: чистая функция `previewBudgetPockets(lines[], rules_snapshot)` вызывает ядро `03` (тот же код, что и в `Node 3`) и показывает `0. Materials` и `1..7` с суммами в `€` через `formatEurCents()`; значения — `bigint`. Ящик доступен только `DIRECTOR`; для остальных ролей клавиша не выполняет действий, а прямое чтение таблиц карманов возвращает `0 rows` `[INV-04]`. Ящик содержит ссылку `Explain Calculation` по каждой строке.

### 9.2. `Client & Field Sheets` — четыре режима выдачи

Режим выдачи выбирает проекцию данных (`DIRECTOR_VIEW`, `CLIENT_VIEW`, `ENGINEERING_VIEW`, `WORKER_VIEW`, см. `00_MASTER_CONTEXT.md`).

| # | Режим | Адресат | Проекция | Формат | Цены `€` |
| :--- | :--- | :--- | :--- | :--- | :---: |
| 1 | `Engineer X-Ray View` | `EE`, `ESTIMATOR`, `SUPERVISOR` | `ENGINEERING_VIEW` | Интерактивный план (экран) | Нет |
| 2 | `ETEK / EAC Consulting Engineer Pack` | Лицензированный инженер `ETEK` | `ENGINEERING_VIEW` | `PDF` + `XLSX / CSV` | Нет |
| 3 | `Client Approval View` | Клиент | `CLIENT_VIEW` | `PDF` под подпись | Только в таблице КП |
| 4 | `Field Execution Pack` | `Apr`, `EM`, `E`, `AE` и `SUPERVISOR` | `WORKER_VIEW` | Мобильные карточки + `PDF` | Нет |

#### 9.2.1. Режим 1 — `Engineer X-Ray View`

Интерактивный рабочий план: все вкладки доменов, переключатель окраски пинов (`BY_SYSTEM`, `BY_HEIGHT_TOP_Z`, `BY_DB_CIRCUIT`), таблица `LED Drivers`, редактор щитов и труб, клик по узлу открывает `Node X-Ray` (раздел 10). Нет денежных полей `[INV-04]`. Бейдж высоты `H1400`, `H600` отображается только при отличии от стандарта этажа; режим `BY_HEIGHT_TOP_Z` окрашивает пины по поясам `0–450`, `500–850`, `900–1250`, `1350–1750`, `1800+ mm` (токены `--z-band-1-floor`..`--z-band-5-ceiling`).

#### 9.2.2. Режим 2 — `ETEK / EAC Consulting Engineer Pack`

Пакет для лицензированного инженера `ETEK` под подачу в `EAC`:

| Документ | Формат | Содержание |
| :--- | :--- | :--- |
| `SLD Schematics` (стиль `ElectricalOM`) | `PDF` | Однолинейные схемы ввода и всех щитов `DB`: вертикальный ствол `TPN (1.L1..N.L3)` или `SPN`; система заземления `TT`; параметры вводного аппарата/селективного `RCD`; `SPD 3+1`; `RCBO Class A (Inst)`; контакторы/таймеры; марки кабелей + `CPC`; резервы `SPARE`; штамп с полем под печать инженера `ETEK` |
| `EAC Circuit-Tagged Floor Plans` | `PDF` | Чистые планы с адресными метками групп щита (`DB-GF / 1.L1 [S1]`) у каждого потребителя и шкафа блоков питания |
| `ElectricalOM Load & Length Schedule` | `XLSX / CSV` | Ведомость мощностей, токов по фазам `L1 / L2 / L3`, способов прокладки и максимальных инженерных длин $L_{\text{eng}}$ (`m`) |

Нулевые денежные поля. Схемы собираются из `distribution_boards` / `db_ways` и результата решателя (`graph_solves`); экспорт — детерминированный (одинаковый вход -> побайтово одинаковый файл).

**`ElectricalOM` XLSX/CSV — колонки (порядок фиксирован):**

| # | Колонка | Тип | Единица |
| :--- | :--- | :--- | :--- |
| 1 | `db_id` | text | — |
| 2 | `way_label` (`1.L1`, `2.L2`, `N.L3`) | text | — |
| 3 | `circuit_code` (`S1`, `L1`, `P5`, `SPARE`) | text | — |
| 4 | `description` | text | — |
| 5 | `protection` (`RCBO C 1P 16A/6kA/30mA Class A (Inst)`) | text | — |
| 6 | `connected_load_w` | integer | `W` |
| 7 | `phase` (`L1` / `L2` / `L3`) | text | — |
| 8 | `design_current_ma` | integer | `mA` |
| 9 | `cable_construction` | text | — |
| 10 | `live_mm2_x10` | integer | десятые `mm²` |
| 11 | `cpc_mm2_x10` | integer | десятые `mm²` |
| 12 | `ref_method` (`B`/`C`/`E`) | text | — |
| 13 | `topology` (`RADIAL` / `RING_FINAL`) | text | — |
| 14 | `max_length_eng_mm` | integer | `mm` |
| 15 | `actual_length_eng_mm` | integer | `mm` |
| 16 | `vdrop_mv` | integer | `mV` |

Фазные суммы токов и дисбаланс `L1 / L2 / L3` печатаются итоговой строкой по каждому `DB`.

#### 9.2.3. Режим 3 — `Client Approval View`

Чистый план **без труб, кодов жил и цен на самом плане**; на плане — только позиции механизмов и светильников; явная отметка высоты `H = Top of Backbox` (штамп `[‾‾] H = Top of Backbox from FFL`) для прямоугольных коробок и `CL` для круглых отверстий; интерактивная подсветка включаемого света и LED-ниш по клику на клавишу; PDF под подпись (`Approved by Client`).

**Структура КП:**

1. Титульный блок: проект, адрес, `quote_number`, `valid_until`, версия `quote_versions`.
2. Счётчик `Total Modular Gangs / Accessories: N pcs`.
3. Таблица позиций (клиентские цены), сгруппированная по этапам/комнатам; `ENGINEERING_SERVICE`-строки, включая `ESTIMATION_FEE_SKU`, выделены отдельным блоком **без вычета скидкой**.
4. Блок `CLIENT_SUPPLIED` с оговоркой о разграничении гарантии (для каждой клиентской позиции).
5. Строка скидки печатается **только** если `amount_cents != 0` и содержит `reason`.
6. График платежей `40/40/20` (9.2.6) и НДС по строкам (`tax_rule_code`).
7. Допущения/список вопросов (`RFI`), поле подписи `Approved by Client`.

#### 9.2.4. Режим 4 — `Field Execution Pack`

Карта высот штробления (`Top of Backbox from FFL`), раздельные карты красных (пол) и синих (потолок) труб, ведомость сборки шкафов `LED Drivers`, кабельный журнал по постам, карточки клемм `Node X-Ray` (раздел 10) и `Builders-Work Schedule` (круглые отверстия, `CENTER_AXIS_FFL`, `BUILDER_HOLE_READY`). `WORKER_VIEW`: при `mask_norms_in_field_app = TRUE` в пакет не попадают `€` и плановые `norm_minutes`.

**Правила печати/экрана полевых листов:** чёрная рамка/крупный шрифт `Field Rugged`; вертикаль — `TOP_OF_BOX_FFL`; круглые отверстия — штамп `CL`; бригада получает `As-Built Photo Gate` перед зашивкой (`dod_checklist`); задания разбиваются на дни за `3–5` дней до этапа.

#### 9.2.5. Языковая стратегия

| Слой | Язык | Правило |
| :--- | :--- | :--- |
| Термины, маркировка, схемы, теги жил | `BS 7671 English` | Всегда; не переводится |
| Интерфейс офиса / КП | `EN` / `RU` / `EL` | Переключатель пользователя/клиента |
| Мобильный режим бригады | основная строка — `EN`; вторая строка — `Helper Subtitle` | Значения `Off` \| `RU` \| `Punjabi` \| `Urdu` \| `EL` |

`Helper Subtitle` рендерится вторым элементом с `dir="auto"` (поддержка письма справа налево для `Urdu`); основная английская строка всегда присутствует. Перевод подсказок выбирается из справочника `hint_key` -> `{en, ru, pa, ur, el}` (раздел 10), а не создаётся ИИ `[INV-06]`; если для выбранного языка перевода нет, вторая строка не показывается и фиксируется `HINT_TRANSLATION_MISSING` (`INFO`).

#### 9.2.6. Лист платежей `40/40/20`

Слепок `billing_snapshot` (`[CTR-03]`) содержит три вехи; клиентский лист показывает их в виде таблицы:

| Веха | `label` | `bps` | Триггер (`trigger`) | Условие срабатывания |
| :--- | :---: | :---: | :--- | :--- |
| `MS1` | `40` | `4000` | `CONTRACT_SIGNED_START_CONFIRMED` | Подписание договора (после `APPROVED` версии сметы) |
| `MS2` | `40` | `4000` | `STAGES_1_TO_3_ACCEPTED` | `STAGE_1_BOXES`, `STAGE_2_CONTAINMENT`, `STAGE_3_CABLING` приняты (`APPROVED` по `milestone_checklist`) |
| `MS3` | `20` | `2000` | `ALL_STAGES_ACCEPTED_EAC` | `STAGE_6_TESTING_EAC` принят, протоколы испытаний переданы |

Инварианты листа: $\sum \texttt{bps} = 10000$; суммы вех — целые центы:

$$\text{Amount}_{MS1} = \left\lfloor \frac{T \cdot 4000}{10000} \right\rfloor, \quad \text{Amount}_{MS2} = \left\lfloor \frac{T \cdot 4000}{10000} \right\rfloor, \quad \text{Amount}_{MS3} = T - \text{Amount}_{MS1} - \text{Amount}_{MS2}$$

Остаток при делении закрывается последней вехой (детерминированное правило остатка, согласовано с `03`). $T$ — клиентский итог без `ESTIMATION_FEE_SKU` (он выставляется отдельной строкой при подписании без вычета скидкой) и без `extra_work`/`CLIENT_RECOVERY` (выставляются отдельными счетами по утверждённым актам). НДС рассчитывается по строкам (`tax_rule_code`: `ART_11B_REVERSE_CHARGE`, `STANDARD_CY_19`, `REDUCED_CY_5`) и печатается внутри каждой вехи; формирование счетов — `04`. Условия вех и `bps` читаются из `rules_snapshot`, а не зашиваются.

#### 9.2.7. ASCII-макет клиентского листа (`Client Approval View`)

```
+==============================================================================+
| DK ELEGANT ELECTRICS LTD            QUOTE Q-2026-0142 / v3        valid: 30 d |
| Project: Villa Sosnovyi, Limassol                  Language: [EN] RU EL      |
+------------------------------------------------------------------------------+
| Total Modular Gangs / Accessories: 148 pcs                                   |
+------------------------------------------------------------------------------+
|                                    [ clean floor plan, no conduits ]         |
|  [S]  switch  H = Top of Backbox from FFL +1.000   [O] opening CL +2.200     |
|  (tap a key to highlight the light / LED niche)                              |
+------------------------------------------------------------------------------+
| #  Room        Item                              Qty   Unit €       Line €   |
|----+-----------+---------------------------------+-----+-----------+--------|
|  1 Kitchen     Modular 2-gang post (BS 7671)     6     ........    ........ |
|  2 Living      Shutter relay + switch profile    3     ........    ........ |
|  . ...                                                                       |
|  E ENGINEERING_SERVICE  ESTIMATION_FEE_SKU  (separate, not discounted)       |
|  C CLIENT_SUPPLIED  Motor x2  -> warranty demarcation clause printed         |
|  D Commercial adjustment (printed only if != 0, with reason)                 |
+------------------------------------------------------------------------------+
| Payment schedule   MS1 40 % Contract signed                                   |
|                    MS2 40 % Rough-in accepted (Stage 1..3)                    |
|                    MS3 20 % EAC handover (Stage 6)                            |
| VAT: STANDARD_CY_19 / REDUCED_CY_5 / ART_11B_REVERSE_CHARGE per line         |
+------------------------------------------------------------------------------+
| Approved by Client: ______________________   Date: __________                |
+==============================================================================+
```

#### 9.2.8. ASCII-макет полевого листа (`Field Execution Pack`)

```
+==============================================================================+
| FIELD SHEET  ROOM: Kitchen / Floor GF          STAGE_5_SECOND_FIX            |
| Subtitle: [Off | RU | Punjabi | Urdu | EL]   (second line, dir="auto")       |
+------------------------------------------------------------------------------+
| POST P-12  H = Top of Backbox from FFL +1.100      [‾‾]  band 900-1250       |
| Box: 48 mm + EXT_RING_10MM -> 58 mm                                          |
| Mechanism: 2 gang  [2W] [PUSH_NO]                                            |
|  Conduits:  blue(ceiling) x1 -> top    red(floor) x1 -> bottom               |
|  Pull-list: L1 N1 E SL-16 2W-16A 2W-16B                                      |
+------------------------------------------------------------------------------+
| DO: Connect COM to SL-16.                                                    |
|  RU: Подключите COM к SL-16.                          (Helper Subtitle)      |
+------------------------------------------------------------------------------+
| OPENING O-3  Ø 110 mm  CL +2.350   executed_by: BUILDER_BWIC                 |
| Status: [ ] BUILDER_HOLE_READY  (verify before STAGE_2_CONTAINMENT)          |
+------------------------------------------------------------------------------+
| dod_checklist (1 screen, >= 48 px targets):                                  |
|  [1] Drawing / furniture alignment checked  (photo)                          |
|  [2] ...                                                                     |
+==============================================================================+
```

### 9.3. Четыре проекции данных, применяемые к выходам

| Выход | `DIRECTOR_VIEW` | `CLIENT_VIEW` | `ENGINEERING_VIEW` | `WORKER_VIEW` |
| :--- | :---: | :---: | :---: | :---: |
| `Compiled BOM` с закупочными ценами и `Explain Calculation` | Да | — | — | — |
| Ящик `Shift+P` (0. Materials + 7 карманов) | Да | — | — | — |
| КП `Client Approval View` (клиентские цены) | Да | Да | — | — |
| Лист `40/40/20` (суммы в `€`) | Да | Да | — | — |
| `Engineer X-Ray View` | Да | — | Да (без `*_cents`) | — |
| `ETEK / EAC Consulting Engineer Pack` | Да | — | Да (без `*_cents`) | — |
| `Field Execution Pack` | Да | — | Да | Да (при `mask_norms_in_field_app = TRUE` — без `€` и `norm_minutes`) |
| `Node X-Ray` / карточки клемм | Да | — | Да | Да |
| `rework_advisor` ранги/флаги | Да | — | Да (без `€`) | — |

Проекции реализуются раздельными SQL-представлениями (`security_invoker`): генератор документа обращается только к представлению своей проекции и никогда к базовой таблице с `*_cents`; тест `output_projection_no_cents` проверяет, что сериализованные `ENGINEERING_VIEW`-выходы не содержат ключей `*_cents`.

### 9.4. Жизненный цикл КП (FSM)

Статус живёт в `quote_versions.status` (ENUM `quote_version_status`: `DRAFT`, `SENT`, `APPROVED`, `REJECTED`, `EXPIRED`, `SUPERSEDED`). Выход из `DRAFT` замораживает версию (`frozen_at`, `trg_quote_versions_immutable`, `[INV-03]`); далее меняется только `status` по таблице ниже. Статус проекта (`SIGNED`, `SIGNING_LOCKED`, `CONTRACT_VOID`) — в `projects.signing_status` (разд. 1.5).

| Состояние | Описание | Допустимые события |
| :--- | :--- | :--- |
| `DRAFT` | Рабочая версия, правки допускаются; `frozen_at IS NULL` | `SEND`, `APPROVE_DIRECT`, `DISCARD` |
| `SENT` | Версия заморожена (`frozen_at IS NOT NULL`); клиент получил КП | `APPROVE`, `REJECT`, `EXPIRE`, `SUPERSEDE`, `REVISE` |
| `APPROVED` | Клиент подписал; проект `SIGNED`, соседи группы `SIGNING_LOCKED` | — (терминальное) |
| `REJECTED` | Клиент отказался | `REVISE` |
| `EXPIRED` | Истёк срок `valid_until` | `REVISE` |
| `SUPERSEDED` | Отправлена версия `v(N+1)`; замороженный `payload` не меняется | — (терминальное) |

| # | Из | Событие | Условие (guard) | В | Побочные эффекты |
| :--- | :--- | :--- | :--- | :--- | :--- |
| T1 | `DRAFT` | `SEND` | Нет `BLOCKER`/`HARD_BLOCK`-тревог (разделы 7, 8, 10, 12); нет `NEGATIVE_LINE_CONTRIBUTION` без явного override `DIRECTOR` с `reason` (разд. 9.1.5); `graph_solves.status` `OK` или `WARN`; пройдена проверка `0 + 7` замкнутости; все ключи `rules_snapshot` валидны (иначе `RULES_PARAMETER_MISSING`); роль `DIRECTOR`/`ESTIMATOR` | `SENT` | `Historical Freeze`: `frozen_at`, `frozen_by`, `snapshot_hash`, `rules_version_id`, версия каталога; предыдущая версия сметы в `SENT` получает `SUPERSEDED` (T6). Слепки `[CTR-01..03]` не создаются |
| T2 | `SENT` | `APPROVE` | Подпись клиента; `DIRECTOR` (`quote.approve`); проект не в `SIGNING_LOCKED`; в группе нет `SIGNED` | `APPROVED` | В одной транзакции: слепки `[CTR-01]`, `[CTR-02]` (`ApprovedEstimateSnapshot`), `[CTR-03]`; проект `OPEN -> QUOTE_APPROVED -> SIGNED`; соседи `project_group_id` → `SIGNING_LOCKED` (разд. 1.5) |
| T3 | `DRAFT` | `APPROVE_DIRECT` | Условия T1 + T2 (подпись клиента на встрече без отправки) | `APPROVED` | Эффекты T1 (заморозка) + T2 (слепки, подписание, блокировка группы) |
| T4 | `SENT` | `REJECT` | Клиент отклонил | `REJECTED` | Причина в аудит `reason` |
| T5 | `SENT` | `EXPIRE` | Текущая дата $>$ `valid_until` (`quote_validity_days`, `Rules Engine`) | `EXPIRED` | Уведомление `ESTIMATOR` |
| T6 | `SENT` | `SUPERSEDE` | Автоматически при T1 версии `v(N+1)` той же сметы | `SUPERSEDED` | Замороженный `payload` и `snapshot_hash` не изменяются |
| T7 | `SENT` / `REJECTED` / `EXPIRED` | `REVISE` | Любая роль с правом `quote.%`; в смете нет другого `DRAFT`; при смене PDF-ревизии — платная пересчётная услуга `ESTIMATION_FEE_SKU` | новая версия `v(N+1)` в `DRAFT` | Исходная версия сохраняет свой статус и замороженный `payload`; `supersedes_version_id` указывает на неё |
| T8 | `DRAFT` | `DISCARD` | Версия не выходила из `DRAFT` | (удаление черновика) | — |

Запрещены: правки версии в любом статусе, кроме `DRAFT` (изменения — только новой версией), возврат любого статуса в `DRAFT`, утверждение версии проекта в `SIGNING_LOCKED` (`SIGNING_LOCKED_BY_SIBLING`). Блокировка и снятие блокировки группы живут только в `projects.signing_status`: единственный переход снятия — `SIGNED -> CONTRACT_VOID` (разд. 1.5, T8). Проверка группы выполняется в одной транзакции с `APPROVE`: одновременное утверждение двух проектов группы невозможно (детерминированно выигрывает первая транзакция, захватившая `project_groups ... for update`; вторая получает `SigningLockedError`).

### 9.5. `quote_versions` и `Historical Freeze`

`quote_versions` хранит неизменяемый слепок на момент выхода из `DRAFT` (`DRAFT -> SENT` или прямое `DRAFT -> APPROVED`) `[INV-03]`; инвариант `CHECK ((status = 'DRAFT' AND frozen_at IS NULL) OR (status <> 'DRAFT' AND frozen_at IS NOT NULL))`:

| Поле | Назначение |
| :--- | :--- |
| `quote_id`, `version_no` | Идентичность версии |
| `rules_version_id`, `catalog_snapshot_ref` | Тарифы и цены на момент заморозки |
| `payload jsonb` | Строки BOM (`BomLine[]`), скидка, налоговые коды, вехи `40/40/20`, `graph_solve_id` |
| `payload_hash` | `SHA-256` канонического `JSON` |
| `snapshot_schema_version` | Версия схемы слепка |
| `frozen_at`, `frozen_by` | Момент и автор заморозки |

Правила: для версии вне `DRAFT` триггер `trg_quote_versions_immutable` блокирует `DELETE` и любой `UPDATE`, кроме смены `status` по таблице разд. 9.4 (`HistoricalFreezeError`); изменение цен каталога влияет только на новые черновики; повторный расчёт той же версии воспроизводим побайтово ($\texttt{payload\_hash}$ совпадает) при тех же `rules_version_id` и версии каталога; смена PDF-ревизии плана требует `REVISE` и платной пересчётной услуги `ESTIMATION_FEE_SKU`.

### 9.6. Алгоритм `compileBom`

```
1. read graph_solves.result  (immutable)         -> routes, claims_resolved, wires
2. expand sources: catalog_item / point_assembly / containment_assembly -> lines[]
3. assign cost_class by 9.1.2; drop CANCELLED_PRE_START; mark ABANDONED_IN_PLACE
4. aggregate by key (sku_code, section, colour/polarity — single-core DC `+V`/`-V` tracked in separate coil buckets); apply L_bom; CEIL to packs (9.1.3)
5. add auto lines: EXT_RING_10MM, DIN_RAIL_BRACKET_SHELLY_PLUS, sleeves, fasteners (ceil(len / spacing) + 1 per run), Divider
6. apply CLIENT_SUPPLIED zeroing; overlay compile-safe Project Overrides (quote_version_overrides + quote_version_cost_overrides) and preserve manual draft lines (is_manual = true across all 3 cost_class values with reason >= 3); compute client_price_cents per rule from rules_snapshot
7. count Total Modular Gangs / Accessories (9.1.4)
8. build [CTR-01] (per-floor / per-room `(stage, floor_id, room_id, sku_code)` tasks with integer `z_m_mm`), [CTR-02] (carrying confirmed `DIRECTOR` `negative_contribution_override` per line), and [CTR-03] (using `billing_milestones_bps` from `[CTR-08]`); order lines by (stage, sku_code, line_id)
9. emit { lines[], totals, alerts[] }  -- same input => byte-identical output; strip commercial alerts in ENGINEERING_VIEW
```

**Compile-Safe `Project Override` и размещение `Cyprus Seed Catalog` (`Stage 1C`).** Поскольку шаг `compileBom` пересобирает автогенерируемые строки `quote_lines` после каждого прохода `Unified Graph Solver`, локальные переопределения черновика `DRAFT` хранятся отдельно по ключу `(quote_version_id, override_target_key)` в двух роле-изолированных таблицах (`[INV-03]`, `[INV-04]`): `quote_version_overrides` (клиентская цена и норма времени — чтение `quote.price.client.read`, запись на `DRAFT` у `ESTIMATOR` и `DIRECTOR`) и `quote_version_cost_overrides` (закупочная цена материала — чтение `quote.price.purchase.read`, запись строго `DIRECTOR`, `ESTIMATOR` получает `0 rows`). Обновление мастер-каталога из карточки строки (`p_also_update_master = true` в `rpc_n1_apply_line_override_and_optional_master`) доступно строго `DIRECTOR` с `reason >= 3`, пишет неизменяемую запись `MASTER_UPDATE_FROM_QUOTE` в `catalog_price_audit_log` и никогда не изменяет замороженные `quote_versions`. Детерминированный JSON/CSV-загрузчик и `Zod`-валидатор стартового каталога Кипра (`ESTIMATION_FEE_SKU`, `EXT_RING_10MM`, `DIN_RAIL_BRACKET_SHELLY_PLUS` и базовые SKU Кипра, включая `CONDUIT_RIGID_PVC_D*` и силовые жилы `16..35 mm²`) реализуются в **Stage 1C** вместе с `compileBom`.

Алерты домена 6: `BOM_UNPRICED_SKU` (`BLOCKER`, нет цены в каталоге), `BOM_COST_CLASS_MISSING` (`BLOCKER`), `BOM_COST_CLASS_AMBIGUOUS` (`BLOCKER`, строка совмещает классы), `BOM_NORM_MISSING` (`ERROR`, `FIELD_LABOR` без нормы), `BOM_ENGINEERING_SERVICE_HAS_NORM` (`ERROR`), `BOM_PACK_LENGTH_UNKNOWN` (`ERROR`), `NEGATIVE_LINE_CONTRIBUTION` (`HARD_BLOCK` / `BLOCKER`, обязательные карманы `1..5` превышают клиентскую цену строки — блокирует `DRAFT -> SENT` и `DRAFT -> APPROVED` без переоценки или явного override `DIRECTOR` с `reason >= 3`, передаваемого в `[CTR-02]`), `DISCOUNT_EXCEEDS_PROJECT_MARGIN` (`HARD_BLOCK` / `BLOCKER`, `DIRECTOR_DISCOUNT` превышает доступный карман `P7_MARGIN`), `RULES_PARAMETER_MISSING` (`HARD_BLOCK` / `BLOCKER`, отсутствует обязательный ключ из `50` параметров `rules_versions.parameters`), `QUOTE_FREEZE_BLOCKED` (`BLOCKER`, есть `BLOCKER` в доменах), `QUOTE_GROUP_LOCKED` (`ERROR`), `QUOTE_EXPIRED` (`INFO`), `DISCOUNT_REASON_MISSING` (`BLOCKER`), `OUTPUT_PROJECTION_LEAK` (`BLOCKER`, поле `*_cents` в `ENGINEERING_VIEW`/`WORKER_VIEW`-выходе; коммерческие алерты `NEGATIVE_LINE_CONTRIBUTION`, `DISCOUNT_EXCEEDS_PROJECT_MARGIN` и `COMMERCIAL_ADJUSTMENT_*` фильтруются в `stripCompiledQuoteForEngineering`).

## 10. Интерактивный «Рентген узла» (`Node X-Ray`): клик по узлу, SVG-клеммники и диаграммы `Wago 221`

`Node X-Ray` заменяет ручное черчение схем: план остаётся чистым (без подписей проводов), а клик по любому узлу (пост выключателей, светильник, `LED Driver`, щит `DB`, мотор, хаб, `LOCAL_ENCLOSURE`) включает режим рентгена. Генератор — **чистая детерминированная функция** `generateXRayScene(node, edges, wires, ctx)` без ИИ `[INV-06]`: один и тот же вход всегда даёт побайтово одинаковую SVG-сцену.

### 10.1. Поведение при клике на узел

```
 Клик по узлу -> highlight(edges of node) -> dim(all other conduits)
              -> открывается панель-паспорт (3 вкладки)
                  [Conduits]   состав жил каждой трубы узла
                  [Pull-list]  список протяжки по трубам (PLANNED -> PULLED -> VERIFIED)
                  [Terminal Hookup]  SVG-карточка расключения + Wago 221 + транзиты
```

Правила режима:

1. **Подсветка только своих труб.** Подсвечиваются `ConduitEdge`, у которых `fromNodeId` или `toNodeId` равны узлу; остальные трубы гасятся (`opacity` токена `--xray-dim`). Красные (пол, `FLOOR_RED`) — токен `--conduit-floor-red`, синие (потолок, `CEILING_BLUE`) — токен `--conduit-ceiling-blue`.
2. **Состав жил на трубе.** Рядом с подсвеченной трубой — компактный бейдж `3 x 1.5 mm² (L1 N1 E)`; полный состав — в панели `[Conduits]`.
3. **Pull-list.** Для каждой трубы узла выводится список жил (`ComputedWire[]`): `qty x gauge x colour x tagCode`, статус протяжки трубы (`PLANNED | PULLED | VERIFIED`) и длина $L_{\text{eng}}$ (м). Транзитные жилы общих труб отображаются отдельным блоком. Жилы связей `ABANDONED_IN_PLACE` исключаются из списка немедленно; `CANCELLED_PRE_START` — не выводятся.
4. **Паспорт-карточка (`wiring card`).** Таблица `Terminal -> Wire tag -> Colour -> From/To`, по которой монтажник расключает механизм.
5. **В обычном режиме план без подписей жил.** `Client Approval View` не содержит рентгена (раздел 9).
6. **Доступность.** Режим доступен в `Engineer X-Ray View` и `Field Execution Pack`; на телефоне бригады (`Field Rugged`) панель открывается полноэкранно, цели касания $\ge 48 \text{ px}$.

### 10.2. Входы и выходы генератора

```typescript
// @contract [CTR-01]
export interface XRayInput {
  node: PlanNode;                        // узел: посты, механизмы, драйверы, моторы, щит
  edges: ConduitEdge[];                  // только трубы, инцидентные узлу
  wires: ComputedWire[];                 // жилы этих труб (плоский список, ссылки на edge.id)
  neighbours: Record<string, PlanNode>;  // соседние узлы для подписи концов ("-> P-14")
  lang: { primary: 'EN'; helper: 'Off' | 'RU' | 'Punjabi' | 'Urdu' | 'EL' };
}

export interface XRayScene {
  scene_schema_version: 1;
  viewBox: { w: number; h: number };     // целые «пиксели сцены»
  box: { depth_mm: number; ring_count: 0 | 1 | 2; material: 'PLASTIC' | 'METAL' };
  layers: XRayLayer[];                   // порядок отрисовки фиксирован (10.8)
  pull_list: PullListRow[];
  wiring_card: WiringCardRow[];
  transit_list: TransitRow[];
  hints: BilingualHint[];
  alerts: string[];                      // коды тревог (UPPER_SNAKE)
  scene_hash: string;                    // SHA-256 канонического JSON сцены
}
```

Типы `PlanNode`, `ConduitEdge`, `ComputedWire` — полные определения в разделе 13. Валюта сцены: только целые числа; координаты — целые единицы сцены (`1 unit = 0.1 mm` модели механизма).

### 10.3. География входа труб в коробку

| Слой трубы | Сторона входа в коробку | Токен цвета | Положение точки входа |
| :--- | :--- | :--- | :--- |
| `CEILING_BLUE` (потолок) | **Сверху** (north) | `--conduit-ceiling-blue` | Горизонтальные позиции равномерно по верхней кромке |
| `FLOOR_RED` (пол / стяжка) | **Снизу** (south) | `--conduit-floor-red` | Горизонтальные позиции равномерно по нижней кромке |
| `Tray`/`Trunking` (общий короб) | Сверху (как потолочные) либо снизу по слою спуска | по слою `ConduitEdge.layer` | Как слой |

Правила порядка (детерминированные): внутри одной стороны трубы упорядочиваются по ключу `(conduitCategory_rank, toNodeId, id)` слева направо; ранг категорий: `POWER_230V` = 1, `AC_PANEL_DEDICATED` = 2, `LED_DC_LOW_VOLT` = 3, `SELV_KNX` = 4, `DALI_BUS` = 5, `ELV_DATA` = 6, `UFH_SENSOR` = 7. Ширина слота входа — `box_w / (n + 1)` на `n` труб стороны. Если на стороне более `6` труб, сцена показывает `+k more` и помечает `XRAY_ENTRY_OVERFLOW` (`INFO`).

### 10.4. Механизмы и реальные клеммные колодки

Клеммники выводятся точными колодками (порядок слева направо, сверху вниз):

| Механизм (`mechanism` / SKU) | Колодка (терминалы) | Примечание |
| :--- | :--- | :--- |
| `1W` (одноклавишный проходной контакт) | `COM`, `L1` | Однопостовое управление: `L -> COM`, `SL <- L1` |
| `2W` (проходной выключатель) | `COM`, `L1`, `L2` | Две перемычки `2W-xx A/B` на `L1`/`L2` |
| `INT` (перекрёстный, `Intermediate`) | `PAIR IN` (`IN1`, `IN2`), `PAIR OUT` (`OUT1`, `OUT2`) | Пара приходит с предыдущего поста, уходит на следующий; внутреннее пересечение показывается стрелкой |
| `PUSH_NO` (кнопка) | `COM`, `NO` | Общий `L`, возврат `PB-xx` |
| `SHUTTER_UP_DN` (клавиша шторы) | `COM`, `UP`, `DN` | Подключается к `S1`/`S2` реле `Shelly` |
| `WC_FAN_PERM_LIVE` | `COM`, `L1` | Клавиша постоянного питания `LP-FAN` |
| `Shelly Plus 2PM` / `Pro 2PM` | `N`, `L`, `L`, `O1`, `S1`, `O2`, `S2` | Две `L` (питание и общий для входов), `O1` = `UP`, `O2` = `DN`, `S1`/`S2` — входы |
| `DP Switch` (`20A` / `32A` / `45A`) | `L-IN`, `N-IN`, `L-OUT`, `N-OUT`, `E` | Двухполюсный изолятор |
| `Switched FCU` (`3A` / `13A`, `BS 1363`) | `LINE L`, `LINE N`, `LINE E`, `LOAD L`, `LOAD N`, `LOAD E` | Локальный изолятор |
| `LED Driver` — первичная колодка | `AC L`, `AC N`, `AC PE`, `DA+`, `DA-` | `DA+`/`DA-` только у `DALI_DT6_DT8` |
| `LED Driver` — вторичная, 2 провода | `DC +V`, `DC -V` | `SINGLE_2C` |
| `LED Driver` — вторичная, многоканальная | `+24V`, `CW`, `WW`, `R`, `G`, `B` | `CCT_3C`, `RGB_4C`, `RGBW_5C` |

Метки клемм подписываются **английскими** кодами на SVG; русские пояснения даёт только `Helper Subtitle` (10.9).

### 10.5. `Wago 221` в глубине коробки

Транзиты и разветвления собираются на клеммах `Wago 221` (рычажные, `2` / `3` / `5` проводников). Глубина коробки показывается боковым срезом (`depth strip`): механизм — в передней части, `Wago` — в тыльной.

**Цепи (`nets`)** формируются из жил по правилам:

| Цепь | Ключ группировки | Цвет жилы | Правило |
| :--- | :--- | :--- | :--- |
| Постоянная фаза | `tagCode` (`L1`, `L2`.. и `LP-FAN`) + `dbWayId` | `BROWN` | Своя цепь на группу |
| Коммутируемая фаза | `tagCode` (`SL-xx`) | `BROWN` | Одна цепь на выход выключателя |
| Нейтраль | `tagCode` (`N1`, `N2`..) + `dbWayId` | `BLUE` | **Изолированные нули `RCBO`:** цепи `N` разных `dbWayId` никогда не объединяются |
| Земля `CPC` | `E` | `GREEN_YELLOW` | Одна общая цепь + клемма корпуса металлической коробки |
| Перемычки `2W-xx A/B` | `tagCode` | `BLACK_SLEEVED_BROWN` / `GREY_SLEEVED_BROWN` | Не объединяются между собой |
| Сигнал `PB-xx`, `S1-xx`, `S2-xx` | `tagCode` | `BLACK_SLEEVED_BROWN` / `GREY_SLEEVED_BROWN` | Своя цепь |
| `UP-xx`, `DN-xx` | `tagCode` | `BLACK_SLEEVED_BROWN` / `GREY_SLEEVED_BROWN` | Направление мотора |
| `LED-xx+`, `LED-xx-` (и `-T1`/`-T2`) | `tagCode` | `DC_RED_BLACK` | Низковольтный `DC`, не смешивается с `AC` в одном `Wago` |

**Подбор клеммы `Wago 221`:** число подключаемых проводников цепи $k$ (включая заводы в механизм по терминалам):

| $k$ | Клемма | Примечание |
| :---: | :--- | :--- |
| `2` | `WAGO_221_412` | Соединение пары |
| `3` | `WAGO_221_413` | |
| `4..5` | `WAGO_221_415` | |
| `> 5` | Две соединённые клеммы | Цепочка с перемычкой-линком (`link wire`) между блоками; число блоков $\lceil (k - 1) / 4 \rceil$ |

Цепь с $k = 2$ (прямое подключение провода «труба -> терминал») клемм не использует. Цепь без терминалов механизма (проход через коробку) — **транзит**: жилы не разрываются.

**Транзитный список (`transit_list`)**: перечень жил, проходящих через коробку без разреза: `tagCode`, `gauge`, из какой трубы (`edge A`) в какую (`edge B`). Жилы `ABANDONED_IN_PLACE`-связей исключаются.

**Земля и металлическая коробка.** При `box.material = METAL` добавляется клемма заземления корпуса: все `E` соединяются на одной цепи `E` с клеммой корпуса; пластиковая коробка клеммы корпуса не имеет. Число `E` в трубе управления `DB -> пост` увеличивается на `1`.

### 10.6. Цвета изоляции `BS 7671` через CSS-токены

Цвета жил — **строго** по `BS 7671`, без ручных настроек, и выражаются только CSS custom properties (raw `#hex` / `rgb()` / `hsl()` в `.tsx` запрещены, `[INV-09]`); значения токенов живут в каталоге `DESIGN.md`.

| `bsColor` | Назначение | Токен(ы) |
| :--- | :--- | :--- |
| `BROWN` | Постоянная фаза `L`, коммутируемая `SL`, `LP-FAN` | `--wire-brown` |
| `BLACK_SLEEVED_BROWN` | Перемычки `2W`, сигнальные жилы `PB`, `S1`/`S2`, `UP`/`DN` | `--wire-black` + манжета `--wire-sleeve-brown` |
| `GREY_SLEEVED_BROWN` | То же (серая жила для второй из пары) | `--wire-grey` + манжета `--wire-sleeve-brown` |
| `BLUE` | Нейтраль `N` | `--wire-blue` |
| `GREEN_YELLOW` | `E` / `CPC` | `--wire-earth-green` + `--wire-earth-yellow` (диагональная полоса) |
| `DC_RED_BLACK` | `LED-xx+` / `LED-xx-` | `--wire-dc-red` (`+V`), `--wire-dc-black` (`-V`) |
| каналы `CCT`/`RGB(W)` | `CW`, `WW`, `R`, `G`, `B` | `--wire-dc-ch-cw`, `--wire-dc-ch-ww`, `--wire-dc-ch-r`, `--wire-dc-ch-g`, `--wire-dc-ch-b` |
| пара `DALI` | `DA+` / `DA-` | `--wire-bus-dali-a`, `--wire-bus-dali-b` |
| пара `KNX` | `KNX+` (красная) / `KNX-` (чёрная) | `--wire-bus-knx-red`, `--wire-bus-knx-black` |

Правила:

1. **Две жилы `Black`/`Grey` с манжетой `Brown sleeving`** на концах: SVG рисует манжету коротким сегментом `--wire-sleeve-brown` на каждом конце жилы (`sleeve_len = 40` единиц сцены).
2. **Цвет** определяется детерминированно по `ComputedWire.role` и `tagCode`; ручной смены цвета нет.
3. **Контраст.** Токены проверяются на минимальный контраст на фоне `--xray-box-bg` (`Field Rugged` — повышенный контраст); рамки жил имеют `--xray-wire-outline`.
4. **Цвет шин** (`DALI`, `KNX`) задаётся жилами кабеля, а не `BS 7671`; токены названы отдельно.

### 10.7. `Wire Tag Codes` — полный стандарт бирок

Бирка = короткий идентификатор жилы на её концах. Формат — `ASCII`, регистр верхний; ключ группы `DB`/цепи `xx` — двузначное число (`01..99`, при `> 99` — три цифры).

| Код (`tagCode`) | Роль (`role`) | Смысл | Цвет (`bsColor`) | Правило |
| :--- | :--- | :--- | :--- | :--- |
| `L1`, `L2`, `L3`, ... | `PERM_LIVE` | Постоянная фаза от соответствующей группы `DB` (индекс = номер группы/`way`, не номер фазы сети) | `BROWN` | Одна цепь на `dbWayId` |
| `LP-FAN` | `PERM_LIVE` | Постоянное питание вентилятора санузла от своей клавиши | `BROWN` | Только `WC_FAN_PERM_LIVE`; для таймера: `LP-FAN` + `SL` света + `N` + `E` (`3` жилы + `E`); без таймера: `SL_fan + N + E` (`2` жилы + `E`) |
| `N1`, `N2`, ... | `NEUTRAL` | Рабочий ноль **строго той же группы `RCBO`** | `BLUE` | Нули разных `dbWayId` не объединяются |
| `E` | `CPC_EARTH` | Защитное заземление / `CPC` | `GREEN_YELLOW` | Включая клемму металлической коробки |
| `SL-12` | `SWITCHED_LIVE` | Коммутируемая фаза на светильник или вход блока питания группы `12` | `BROWN` | `xx` — номер группы света |
| `2W-16A`, `2W-16B` | `STRAPPER_2W` | Пара перемычек проходного выключателя группы `16`; следующая пара между следующими постами — `2W-16C`, `2W-16D` | `BLACK_SLEEVED_BROWN` / `GREY_SLEEVED_BROWN` | `A` = чёрная, `B` = серая |
| `PB-16` | `PUSH_SIGNAL` | Сигнальный возврат от кнопочного выключателя группы `16` | `BLACK_SLEEVED_BROWN` | |
| `S1-09`, `S2-09` | `PUSH_SIGNAL` | Возвраты клавиши шторы `09` на входы `S1`/`S2` реле | `BLACK_SLEEVED_BROWN` / `GREY_SLEEVED_BROWN` | |
| `UP-09`, `DN-09` | `MOTOR_DIR` | Направления мотора шторы/рольставни `09` | `BLACK_SLEEVED_BROWN` / `GREY_SLEEVED_BROWN` | |
| `LED-18+`, `LED-18-` | `LED_DC_FEED` | Низковольтные хвосты `DC` от драйвера к ленте `18` | `DC_RED_BLACK` | |
| `LED-18+T1`, `LED-18-T1`, `LED-18+T2`, `LED-18-T2` | `LED_DC_FEED` | Двухсторонняя запитка ленты `18`: хвосты `T1` и `T2` | `DC_RED_BLACK` | Обязательны при `dcFeedPointsCount >= 2` |
| `DALI-02+`, `DALI-02-` | `BUS_PAIR` | Пара шины `DALI` сегмента `02` | цвета жил кабеля | |
| `KNX-01+`, `KNX-01-` | `BUS_PAIR` | Пара шины `KNX` сегмента `01` | цвета жил кабеля | |

Для светильников, `LED`-хвостов и прочих целей используется общий регулярный шаблон:

```
^(L[1-9][0-9]*|N[1-9][0-9]*|E|LP-FAN
 |SL-[0-9]{2,3}|2W-[0-9]{2,3}[A-Z]|PB-[0-9]{2,3}
 |S[12]-[0-9]{2,3}|UP-[0-9]{2,3}|DN-[0-9]{2,3}
 |LED-[0-9]{2,3}[+-](T[12])?|DALI-[0-9]{2}[+-]|KNX-[0-9]{2}[+-])$
```

Код тревоги `WIRE_TAG_INVALID` (`ERROR`) выдаётся, если `tagCode` не соответствует шаблону; `WIRE_TAG_DUPLICATE_IN_CONDUIT` (`ERROR`) — если в одной трубе два провода с одним `tagCode` одного назначения; `WIRE_COLOUR_MISMATCH` (`ERROR`) — если `bsColor` не соответствует `role`.

### 10.8. Детерминированный алгоритм генератора

Вход: `PlanNode` + `ConduitEdge[]` + `ComputedWire[]`. Выход: `XRayScene` (граф сцены SVG). Все вычисления — целочисленные; порядок обхода задан ключами сортировки (без зависимости от порядка вставки).

```
generateXRayScene(input):
 1. edges := sort(input.edges, key = (side, category_rank, toNodeId, id))
    side(e) := TOP if e.layer == CEILING_BLUE else BOTTOM
 2. box := resolveBox(node.backboxes[0])  // depth 48 + rings (раздел 7.2.3 / раздел 4), material
 3. mechanisms := flatten(node.backboxes[*].gangs[*]) -> TerminalBlock[]  (10.4)
 4. wires := group(input.wires by edge.id), sort by (tagCode_rank, tagCode)
 5. nets := buildNets(wires, mechanisms)              (10.5 таблица цепей)
      - net key = (netKind, tagCode, dbWayId)
      - N-nets: ключ включает dbWayId -> нули разных RCBO не сливаются
 6. connections := applyConnectionTemplate(node.loadSpec.switchingProfile | shadingProfile, mechanisms, nets)  (10.10)
 7. for each net: members := terminals(net) + wire_ends(net)
      k := |members|
      if net.kind is transit (no terminals): transit_list += wires; continue
      if k == 2: direct_link
      else: wago := chooseWago(k)                    (таблица 10.5)
 8. layout (целые координаты):
      box_rect = (0,0,box_w,box_h), box_w, box_h из таблицы размеров по числу постов
      mechanism row y = box_h/2 ; Wago row y = box_h*3/4 ; entries per 10.3
      x positions: floor(slot_index * box_w / (n+1))
      wire path = ortho polyline (entry -> Wago/terminal), crossings минимизируются порядком сортировки (6.)
 9. paint(wire) := colour tokens по таблице 10.6; sleeves на концах для BLACK/GREY
10. pull_list := rows(edge, wire group)
    wiring_card := rows(terminal, tagCode, colour, from_to)
11. hints := hintsFor(node, profile)                  (10.9)
12. alerts := validate(scene)                         (10.11)
13. scene_hash := sha256(canonical_json(scene))
14. return scene
```

Свойства алгоритма: сортировка ключами исключает зависимость от порядка массивов; нет случайных чисел, нет `Date`, нет `Math.random`; координаты целые, поэтому результат побайтово воспроизводим; сцена содержит только токены цветов (`var(--...)`), без `#hex`.

**Размеры коробки сцены (единицы сцены, `1 unit = 0.1 mm` сжатого масштаба):**

| Число постов/гэнгов | `box_w` | `box_h` |
| :---: | :---: | :---: |
| 1 | `1200` | `1200` |
| 2 | `2000` | `1200` |
| 3 | `2800` | `1200` |
| 4 | `3600` | `1200` |
| `LED`-шкаф / `LOCAL_ENCLOSURE` | `4800` | `2800` |

**Типы элементов сцены (`SceneElement`):**

```typescript
export type SceneElement =
  | { kind: 'BOX_FRAME'; x: number; y: number; w: number; h: number; token: string }
  | { kind: 'CONDUIT_ENTRY'; side: 'TOP' | 'BOTTOM'; x: number; edge_id: string;
      conduit_token: '--conduit-ceiling-blue' | '--conduit-floor-red'; wire_count: number }
  | { kind: 'TERMINAL_BLOCK'; mech_id: string; x: number; y: number; terminals: string[] }
  | { kind: 'WAGO'; id: string; model: 'WAGO_221_412' | 'WAGO_221_413' | 'WAGO_221_415';
      x: number; y: number; net_key: string; members: string[] }
  | { kind: 'WIRE'; tag: string; role: string; colour_tokens: string[]; sleeves: boolean;
      points: Array<[number, number]> }
  | { kind: 'TRANSIT'; tag: string; edge_a: string; edge_b: string }
  | { kind: 'EARTH_BOX_TERMINAL'; x: number; y: number }
  | { kind: 'DEPTH_STRIP'; depth_mm: number; ring_count: number }
  | { kind: 'LABEL'; x: number; y: number; text_en: string; text_helper?: string };
```

Порядок слоёв (`layers`): `1 BOX_FRAME` -> `2 CONDUIT_ENTRY` -> `3 TRANSIT` -> `4 WIRE` -> `5 WAGO` -> `6 TERMINAL_BLOCK` -> `7 EARTH_BOX_TERMINAL` -> `8 DEPTH_STRIP` -> `9 LABEL`.

### 10.9. Двуязычные подсказки бригаде

Каждая подсказка — запись справочника: основная строка `EN` всегда, вторая строка `Helper Subtitle` (`RU`, `Punjabi`, `Urdu`, `EL`) выбирается пользователем (`Off` скрывает вторую строку); вторая строка выводится с `dir="auto"`.

```typescript
export interface BilingualHint {
  hint_key: string;                   // 'CONNECT_COM_TO_SL' ...
  params: Record<string, string>;     // { tag: 'SL-16', term: 'COM' }
  text_en: string;                    // основная строка (генерируется по шаблону, не ИИ)
  helper: { lang: 'RU' | 'Punjabi' | 'Urdu' | 'EL'; text: string; dir: 'auto' } | null;
}
```

| `hint_key` | `EN` (основная) | `RU` (`Helper Subtitle`) |
| :--- | :--- | :--- |
| `CONNECT_COM_TO_SL` | `Connect COM to {tag}.` | `Подключите COM к {tag}.` |
| `STRAPPER_PAIR_L1_L2` | `Connect strappers {tagA} and {tagB} to L1 and L2.` | `Перемычки {tagA} и {tagB} — на L1 и L2.` |
| `NEUTRAL_ISOLATED` | `Do not join neutrals from different RCBO ways ({n1}, {n2}).` | `Не объединяйте нули разных групп RCBO ({n1}, {n2}).` |
| `SLEEVE_BROWN` | `Fit brown sleeving to both ends of {tag}.` | `Наденьте коричневый кембрик на оба конца {tag}.` |
| `EARTH_BOX` | `Connect E to the metal box earth terminal.` | `Подключите E к клемме заземления металлической коробки.` |
| `SHELLY_L_TERMINALS` | `Shelly: L to both L terminals; UP-{g} to O1, DN-{g} to O2.` | `Shelly: фаза на обе клеммы L; UP-{g} на O1, DN-{g} на O2.` |
| `DRIVER_SECONDARY` | `LED driver output {tag}+ to +V, {tag}- to -V.` | `Выход драйвера {tag}+ на +V, {tag}- на -V.` |
| `ADD_RING` | `Box depth {d} mm: fit {n} EXT_RING_10MM.` | `Глубина коробки {d} мм: установите колец EXT_RING_10MM — {n}.` |
| `TRANSIT_KEEP` | `Pass {tag} through unbroken.` | `Проведите {tag} без разрыва.` |

Правила справочника:

1. **Нет ИИ-перевода** `[INV-06]`: тексты `text_en` и `Helper Subtitle` — записи справочника, подтверждённые человеком (`PENDING_APPROVAL` -> утверждено); генератор только подставляет параметры.
2. Если для выбранного языка запись отсутствует, вторая строка не выводится, `alerts += HINT_TRANSLATION_MISSING` (`INFO`).
3. Строки `Punjabi` и `Urdu` хранятся в справочнике в виде `UTF-8`; вывод — тег `<span dir="auto">`; `Urdu` (письмо справа налево) отображается корректно.
4. Теги, клеммы и номера групп **всегда** латиницей и не переводятся.

### 10.10. Шаблоны подключения (`connection templates`)

Шаблон отображает «клемма механизма -> тег жилы» для каждого профиля. Приведены основные шаблоны; полный набор встраивается в `packages/engine`.

| Профиль / механизм | Клемма | Тег |
| :--- | :--- | :--- |
| `Classic` `1W` (один пост) | `COM` | `L1` |
| | `L1` | `SL-xx` |
| `Classic` `2W`, пост A | `COM` | `L1` (фаза от `DB`) |
| | `L1` / `L2` | `2W-xxA` / `2W-xxB` |
| `Classic` `2W`, пост B | `COM` | `SL-xx` (на светильник) |
| | `L1` / `L2` | `2W-xxA` / `2W-xxB` |
| `Classic` `INT` (между A и B) | `IN1` / `IN2` | `2W-xxA` / `2W-xxB` (от предыдущего поста) |
| | `OUT1` / `OUT2` | `2W-xxC` / `2W-xxD` (к следующему посту) |
| `Push + DIN Relay` `PUSH_NO` | `COM` | `L1` |
| | `NO` | `PB-xx` |
| `Push + Smart Module in Box` (хост) | `Shelly L` (x2), `N` | `L1`, `N1` |
| | `O1` | `SL-xx` |
| `Push + Smart Module in Box` `PUSH_NO` | `COM` / `NO` | `L1` / `PB-xx` (на вход `S1`) |
| `WC_FAN_PERM_LIVE` | `COM` / `L1` | `L1` / `LP-FAN` |
| `Shutter` в `BACKBOX_RELAY_SWITCH` | `Shelly L`, `N`, `O1`, `O2` | `L1`, `N1`, `UP-09`, `DN-09` |
| | `S1` / `S2` | `S1-09` / `S2-09` (локальные перемычки от `SHUTTER_UP_DN`) |
| `DB_DIN_RELAY_SWITCH` пост | `COM`, `UP`, `DN` | `L1`, `S1-09`, `S2-09` |
| `Switched FCU` | `LINE L/N/E` | `L1`, `N1`, `E` |
| | `LOAD L/N/E` | `L1`, `N1`, `E` (на нагрузку) |
| `LED Driver` (`SWITCHED_230V`) | `AC L`, `AC N`, `AC PE` | `SL-xx`, `N1`, `E` |
| `LED Driver` (`DALI_DT6_DT8`) | `AC L`, `AC N`, `AC PE`, `DA+`, `DA-` | `L1`, `N1`, `E`, `DALI-xx+`, `DALI-xx-` |
| `LED Driver` вторичная, 2 провода | `DC +V` / `DC -V` | `LED-xx+` / `LED-xx-` |
| `LED Driver` вторичная, двухсторонняя | `+V` / `-V` | `LED-xx+T1`, `LED-xx+T2` / `LED-xx-T1`, `LED-xx-T2` |

### 10.11. Валидации и коды тревог `Node X-Ray`

| Код | Серьёзность | Условие |
| :--- | :--- | :--- |
| `XRAY_NET_NEUTRAL_MERGE` | `BLOCKER` | Цель слияния нулей разных `dbWayId` |
| `XRAY_WAGO_CAPACITY_EXCEEDED` | `ERROR` | Цепь $k > 5$ без каскада блоков |
| `XRAY_BOX_DEPTH_INSUFFICIENT` | `ERROR` | `Wago` + модули не помещаются в `depth_mm` (см. раздел 7.2.3) |
| `XRAY_TERMINAL_UNMAPPED` | `ERROR` | Клемма механизма без жилы по шаблону |
| `XRAY_WIRE_UNPLACED` | `ERROR` | Жила `ComputedWire` не попала ни в терминал, ни в транзит |
| `XRAY_ENTRY_OVERFLOW` | `INFO` | Более `6` труб на стороне входа |
| `XRAY_EARTH_BOX_MISSING` | `ERROR` | Металлическая коробка без клеммы корпуса |
| `XRAY_DC_AC_MIX` | `BLOCKER` | `DC`-жилы и `AC`-жилы в одном `Wago` |
| `XRAY_SCENE_NONDETERMINISTIC` | `BLOCKER` | Повторная генерация даёт иной `scene_hash` (тест) |
| `WIRE_TAG_INVALID`, `WIRE_TAG_DUPLICATE_IN_CONDUIT`, `WIRE_COLOUR_MISMATCH` | `ERROR` | См. 10.7 |
| `HINT_TRANSLATION_MISSING` | `INFO` | Нет перевода подсказки |

### 10.12. ASCII-макет карточки `Node X-Ray` — пост на две клавиши (`2W` + `PUSH_NO`)

```
  Entry (ceiling, blue)  ||| 3 x 1.5 mm2  (L1 N1 E)         Entry (floor, red) ||| 4 x 1.0 mm2
                           v                                                       ^
 +=============================================================================================+
 |  BOX: plastic   depth 48 mm + 1 x EXT_RING_10MM = 58 mm        H = Top of Backbox +1.100  |
 |                                                                                             |
 |   [WAGO_221_413  L1]   [WAGO_221_412  N1]   [EARTH  E -> box PE]                            |
 |     |    |    |          |    |               |                                             |
 |  ---+----+----+----------+----+---------------+---------------------------------------------|
 |  +-----------------+  +-----------------+                                                  |
 |  | 2W   gang 1     |  | PUSH_NO gang 2  |                                                  |
 |  | COM  L1   L2    |  | COM  NO         |                                                  |
 |  |  |    |    |     |  |  |    |         |                                                  |
 |  | L1  2W-16A 2W-16B| | L1  PB-16        |                                                  |
 |  +-----------------+  +-----------------+                                                  |
 |  Transit (unbroken): SL-16 (edge A -> edge B), N2 (edge A -> edge B)                       |
 +=============================================================================================+
 Pull-list: edge E-101 [PLANNED]  3x1.5 L1 N1 E  | edge E-102 [PLANNED]  4x1.0 SL-16 2W-16A 2W-16B PB-16
 Wire colours: L1 brown | N1 blue | E green/yellow | 2W-16A black+brown sleeve | 2W-16B grey+brown sleeve
 EN : Connect COM to L1; strappers 2W-16A / 2W-16B to L1 / L2.
 RU : Подключите COM к L1; перемычки 2W-16A / 2W-16B — на L1 / L2.   (Helper Subtitle, dir="auto")
```

### 10.13. Тесты и критерии приёмки

| # | Критерий | Проверка |
| :--- | :--- | :--- |
| AC-1 | **Детерминизм:** одинаковый вход -> одинаковый `scene_hash` | `Vitest`: `generateXRayScene` `100` запусков, перетасованные массивы входа |
| AC-2 | Геометрия входа: `CEILING_BLUE` только сверху, `FLOOR_RED` только снизу | Юнит-тест на `CONDUIT_ENTRY.side` |
| AC-3 | Нули разных `dbWayId` не соединяются в одну цепь | Property-тест: для любой пары нулей из разных `dbWayId` нет общего `WAGO` |
| AC-4 | Каждая жила `ComputedWire` встречается ровно один раз (терминал, Wago или транзит) | Инвариант полноты `XRAY_WIRE_UNPLACED = 0` |
| AC-5 | Выбор `Wago 221` совпадает с таблицей 10.5 | Табличный тест $k = 2..9$ |
| AC-6 | Цвета: каждый `bsColor` -> ожидаемые токены; манжета у `BLACK`/`GREY` | Юнит-тест таблицы 10.6 |
| AC-7 | Статическая проверка: нет `#hex` / `rgb()` / `hsl()` в генераторе и `.tsx` | Линтер `[INV-09]` |
| AC-8 | Каждый `tagCode` проходит регулярный шаблон 10.7 | Юнит-тест + `fast-check` |
| AC-9 | Глубина: `ring_count` совпадает с решением `Pass 2` | Интеграционный тест с `ResourceClaim` `BOX_VOLUME` |
| AC-10 | `ABANDONED_IN_PLACE`-жилы исключены из `pull_list` и `transit_list` | Тест по статусу связи |
| AC-11 | `ENGINEERING_VIEW`/`WORKER_VIEW`-сцена не содержит ключей `*_cents` и (при маске) `norm_minutes` | Тест проекции |
| AC-12 | Подсказки: `EN` строка всегда есть, `Helper` выводится с `dir="auto"` | Тест рендера |
| AC-13 | Производительность: сцена поста до `4` гэнгов $\le 50 \text{ ms}$, шкаф $\le 150 \text{ ms}$ | Бенчмарк `Vitest` |
| AC-14 | Золотые снимки (`golden SVG`) для всех профилей `Classic 1W/2W/INT`, `Push + DIN`, `Push + Smart`, `Bus`, `5` профилей штор, `LED Driver` | Снимок сравнивается по `scene_hash` |

### 10.14. Ссылки на физические лимиты (только по ссылке на раздел 12)

`Node X-Ray` не вычисляет сечения и просадки: сечение жилы, предельная длина и падение напряжения берутся из карточки `Explain Calculation` и таблиц `cy_bs7671.ts` (раздел 12). Лимиты падения напряжения `AC` (освещение — `300 bps` от `230 V`, то есть `6.9 V`; силовые группы — `500 bps`, то есть `11.5 V`) определяются и проверяются **только** в разделе 12. Карточка узла показывает уже рассчитанное значение `vdrop_mv` и ссылку «Explain Calculation»; при превышении лимита сцена не дублирует проверку, а отображает тревогу семейства `VDROP_*` из раздела 12.


---

## 11. `Two-Pass Shared Graph Bus` — формальная архитектура

Раздел формализует `[INV-07]` из `00_MASTER_CONTEXT.md` (`code_key`: `two_pass_graph_bus`, решатель — `unified_graph_solver`). Шина состоит из двух строго разделённых проходов: **Pass 1** — каждая вкладка домена независимо превращает своё состояние в список `ResourceClaim`; **Pass 2** — единый `Unified Graph Solver` принимает объединённый отсортированный список заявок и за один детерминированный проход строит граф, прокладывает трассы, упаковывает жилы, проверяет заполнение и компилирует BOM. Решатель — чистая функция: одинаковый вход даёт побайтово одинаковый выход. ИИ в проходе не участвует `[INV-06]`.

### 11.1. Правило изоляции вкладок (Tab Isolation Rule)

1. Каждая вкладка домена изолирована в собственном подмодуле вкладок `Node 1`. Нулевой импорт соседних вкладок: модуль вкладки вправе импортировать только изолированную точку входа `@dos-cgm/engine/claims` (`packages/engine/src/claims.ts` — схемы и идентификаторы `ResourceClaim`), нормативные константы `cy_bs7671.ts` из `@dos-cgm/engine` (раздел 12) и контракты слепков из `@dos-cgm/snapshots`.
2. Каждая вкладка экспортирует ровно одну точку входа — чистую функцию:

```ts
// claim(tabState) -> ResourceClaim[]   (без побочных эффектов, без чтения других вкладок)
export type TabClaimFn<S> = (tabState: Readonly<S>, ctx: ClaimContext) => ReadonlyArray<ResourceClaim>;

export interface ClaimContext {
  readonly projectId: string;
  readonly rulesVersionId: string;      // слепок [CTR-08], только чтение
  readonly floors: ReadonlyArray<Pick<FloorPlan, 'id' | 'floorIndex' | 'scalePxPerMeter' | 'defaultCeilingHeightM'>>;
}
```
3. Вкладка не знает, сколько других вкладок существует, не читает чужие `plan_nodes` и не видит результатов `Pass 2`. Реакция на результат решателя (алерты, `fill_bps`, `EXT_RING_10MM`) отображается слоем `Canvas Overlay`, который читает `graph_solves`, а не вкладкой.
4. Архитектурный линтер (`scripts/arch-lint.sh`, часть CI) проверяет импорты модулей вкладок и падает при любом прямом или относительном (`../<other_tab>/`) ребре между соседними вкладками и при любом импорте `Unified Graph Solver` (`packages/engine/src/solver.ts`) из модулей вкладок (разрешена строго точка входа `@dos-cgm/engine/claims`). Решатель не импортирует вкладки: он знает только схемы заявок.
5. Domain 6 (`Estimate & Output`) не эмитит заявок: вкладки `Compiled BOM & 7 Pockets` и `Client & Field Sheets` читают выход решателя и слепки `[CTR-01]`..`[CTR-03]`.

### 11.2. Домены и вкладки-эмитенты

| Домен | `DomainTabKey` (подвкладки) | Эмитируемые типы заявок |
| :--- | :--- | :--- |
| Domain 1 `Building & Backbone` | `FLOORS_SCALE`, `INTER_FLOOR_RISERS`, `OPENINGS_BWIC`, `CABLE_TRAYS_TRUNKING`, `DB_BOARDS_ETEK_EAC` | `OPENING_CLAIM`, `DB_CIRCUIT_CLAIM`, `ENCLOSURE_DIN_CLAIM` (аппараты щитов), `BOX_VOLUME_CLAIM` (корпуса щитов), `CABLE_RUN_CLAIM` (питающие кабели щитов, стояки). Лотки, стояки и `tray_drop_nodes` — геометрия носителей (вход `carriers` решателя, S1), а не заявки |
| Domain 2 `Lighting & Shading` | `LIGHTING_SWITCHES`, `LED_DRIVERS`, `STAIRCASE_LIGHTING`, `BLINDS_SHUTTERS` | `BOX_VOLUME_CLAIM`, `CABLE_RUN_CLAIM`, `DB_CIRCUIT_CLAIM` (в т.ч. `local_isolator`), `BUS_DEVICE_CLAIM` (драйверы `DALI`), `ENCLOSURE_DIN_CLAIM` (реле и блоки питания на рейке) |
| Domain 3 `Power & Mechanical` | `SOCKETS_DEDICATED_POWER`, `HVAC_BOILERS_UFH` | `BOX_VOLUME_CLAIM`, `CABLE_RUN_CLAIM`, `DB_CIRCUIT_CLAIM` (в т.ч. `local_isolator`), `OPENING_CLAIM` (`Wall HRV`, вытяжные вентиляторы) |
| Domain 4 `Smart & Bus` | `SMART_RELAYS_SHELLY`, `DALI_BUS`, `KNX_BUS`, `HYBRID_LOCAL_ENCLOSURE` | `BOX_VOLUME_CLAIM`, `BUS_DEVICE_CLAIM`, `CABLE_RUN_CLAIM`, `DB_CIRCUIT_CLAIM`, `ENCLOSURE_DIN_CLAIM` |
| Domain 5 `ELV / Network` | `IT_WIFI`, `CCTV_ACCESS`, `COAX_TV` | `CABLE_RUN_CLAIM` (класс `SELV_ELV`), `BOX_VOLUME_CLAIM`, `DB_CIRCUIT_CLAIM` (питание хабов), `ENCLOSURE_DIN_CLAIM` (`BAND_I_ELV`) |
| Domain 6 `Estimate & Output` | `COMPILED_BOM_7_POCKETS`, `CLIENT_FIELD_SHEETS` | — (читает выход `Pass 2`) |

Сводный вид всех труб (`ALL_CONDUITS`) — режим холста (`canvas layer`), а не вкладка: он рисует `conduit_edges` и `conduit_wires` из последнего `graph_solves`.

### 11.3. Pass 1 — схемы `ResourceClaim` (Zod)

Единицы измерения на шине: длина — целые `mm`; ток — целые `mA`; мощность — целые `W` (для лент — `mW`); сечение — `csa_x10` (десятые доли `mm²`: `10 = 1.0`, `15 = 1.5`, `25 = 2.5`); доли — целые `bps`. Float на шине запрещён: Zod-схемы используют `z.number().int()`.

```ts
import { z } from 'zod';

const Uuid = z.string().uuid();
const Mm = z.number().int().nonnegative();
const Ma = z.number().int().nonnegative();
const Bps = z.number().int().min(0).max(100000);
const CsaX10 = z.union([z.literal(10), z.literal(15), z.literal(25), z.literal(40), z.literal(60),
                        z.literal(100), z.literal(160), z.literal(250), z.literal(350)]);

export const DomainTabKey = z.enum([
  'FLOORS_SCALE', 'INTER_FLOOR_RISERS', 'OPENINGS_BWIC', 'CABLE_TRAYS_TRUNKING', 'DB_BOARDS_ETEK_EAC',
  'LIGHTING_SWITCHES', 'LED_DRIVERS', 'STAIRCASE_LIGHTING', 'BLINDS_SHUTTERS',
  'SOCKETS_DEDICATED_POWER', 'HVAC_BOILERS_UFH',
  'SMART_RELAYS_SHELLY', 'DALI_BUS', 'KNX_BUS', 'HYBRID_LOCAL_ENCLOSURE',
  'IT_WIFI', 'CCTV_ACCESS', 'COAX_TV',
]);

export const CancellationStatus = z.enum(['ACTIVE', 'CANCELLED_PRE_START', 'ABANDONED_IN_PLACE']);
export const CableClass = z.enum(['LV_POWER', 'SELV_ELV']);
export const ConduitCategory = z.enum([
  'POWER_230V', 'LED_DC_LOW_VOLT', 'ELV_DATA', 'SELV_KNX', 'DALI_BUS', 'AC_PANEL_DEDICATED', 'UFH_SENSOR',
]);
export const WireRole = z.enum([
  'PERM_LIVE', 'NEUTRAL', 'CPC_EARTH', 'SWITCHED_LIVE', 'STRAPPER_2W',
  'PUSH_SIGNAL', 'MOTOR_DIR', 'LED_DC_FEED', 'BUS_PAIR',
]);

const ClaimBase = z.object({
  schema_version: z.literal(1),
  claim_id: z.string().regex(/^CLM-[0-9A-HJKMNP-TV-Z]{26}$/),   // см. 11.4
  tab: DomainTabKey,
  owner_entity_id: Uuid,                 // plan_node / opening / tray / board / ...
  floor_id: Uuid,
  ordinal: z.number().int().min(0),      // порядковый номер заявки внутри (tab, claim_kind, owner)
  cancellation_status: CancellationStatus.default('ACTIVE'),
});

export const ResourceClaimKind = z.enum([
  'BOX_VOLUME_CLAIM', 'DB_CIRCUIT_CLAIM', 'CABLE_RUN_CLAIM', 'OPENING_CLAIM', 'BUS_DEVICE_CLAIM', 'ENCLOSURE_DIN_CLAIM',
]);

// --- Заявка на объём коробки и кольца ---------------------------------------------------
export const BoxVolumeClaim = ClaimBase.extend({
  claim_kind: z.literal('BOX_VOLUME_CLAIM'),
  box_id: Uuid,
  gangs: z.number().int().min(1).max(6),
  base_shell_mm: z.literal(38),          // глубина по умолчанию 38 + 10 = 48 mm
  modular_insert_mm: z.literal(10),
  mechanisms: z.array(z.object({ mechanism_key: z.string(), volume_mm3: z.number().int().positive() })),
  devices: z.array(z.object({ device_key: z.string(), volume_mm3: z.number().int().positive() })),
  conductors: z.array(z.object({ csa_x10: CsaX10, count: z.number().int().positive() })),
  transit_wago_count: z.number().int().min(0),
  embedded_smart_module: z.enum(['SHELLY_PLUS_2PM', 'SHELLY_PLUS_1PM', 'SHELLY_DIMMER_2']).optional(),
  has_dimmer_mechanism: z.boolean(),
  entries_required: z.number().int().min(0),    // число вводов труб (коллекторные коробки)
  wall_type: z.enum(['MASONRY', 'DRYWALL']),
  z_top_mm: Mm,                          // TOP_OF_BOX_FFL
});

// --- Заявка на нагрузку, фазу и локальное отключение цепи DB --------------------------
export const DbCircuitClaim = ClaimBase.extend({
  claim_kind: z.literal('DB_CIRCUIT_CLAIM'),
  load_id: Uuid,
  donor_kind: z.enum(['DB_WAY', 'NODE_DONOR']),     // NODE_DONOR: питание от узла света/розеточной группы
  db_id: Uuid,
  db_way_id: Uuid.nullable(),
  donor_node_id: Uuid.nullable(),
  watts: z.number().int().nonnegative(),
  diversity_bps: Bps.default(10000),
  phase_hint: z.enum(['L1', 'L2', 'L3', '3P']).nullable(),
  phase_locked: z.boolean().default(false),         // ручная правка фазы
  load_kind: z.enum(['LIGHTING', 'SOCKET', 'DEDICATED', 'MOTOR', 'LED_PSU', 'ELV_HUB']),
  local_isolator: z.object({                        // Mandatory Local Isolation (разд. 6.2.1), S13
    appliance_node_id: Uuid,
    appliance_kind: z.enum(['FIXED_APPLIANCE', 'WALL_RECUPERATOR', 'SHUTTER_MOTOR', 'AC_INDOOR',
                            'LED_PSU_PERMANENT', 'KITCHEN_HOOD', 'WC_EXTRACTOR_FAN', 'BOILER', 'COOKER']),
    ib_ma: Ma,
    power_source: z.enum(['DEDICATED_DB_WAY', 'LIGHT_LINE', 'SOCKET_GROUP']),
    existing_isolator_node_id: Uuid.nullable(),
    exemption: z.enum(['NONE', 'WC_FAN_PERM_LIVE_GANG']).default('NONE'),
  }).nullable().default(null),
});

// --- Заявка на кабельную трассу A -> B ---------------------------------------------------
export const CableRunClaim = ClaimBase.extend({
  claim_kind: z.literal('CABLE_RUN_CLAIM'),
  run_id: Uuid,
  from_node_id: Uuid,
  to_node_id: Uuid,
  via_node_ids: z.array(Uuid).default([]),          // обязательные промежуточные узлы (транзит)
  category: ConduitCategory,
  cable_class: CableClass,                          // совпадает с картой категорий из 11.5, шаг S3
  conductors: z.array(z.object({
    role: WireRole,
    tag_code: z.string(),                           // 'L1', 'LP-FAN', 'N1', 'E', 'SL-12', '2W-16A', 'LED-18+'
    csa_x10: CsaX10,
    db_way_id: Uuid.nullable(),
  })).min(1),
  end_kinds: z.object({
    from: z.enum(['DB', 'LED_CABINET', 'BOX', 'FIXTURE', 'EXTERNAL']),
    to: z.enum(['DB', 'LED_CABINET', 'BOX', 'FIXTURE', 'EXTERNAL']),
  }),
  load_kind: z.enum(['LIGHTING', 'POWER', 'DC_LED', 'SELV', 'BUS']),
  topology: z.enum(['RADIAL', 'RING_FINAL', 'DC_FEED', 'BUS_LINE']),
  design_current_ma: Ma,
  protective_rating_a: z.number().int().nonnegative(),
  ref_method_hint: z.enum(['B', 'C', 'E']).nullable(),
  layer_hint: z.enum(['FLOOR_RED', 'CEILING_BLUE']).nullable(),
  external_tail_mm: Mm.default(0),                  // external_tail_m этажа, в mm
  riser_id: Uuid.nullable(),
  fan_group_id: Uuid.nullable(),                    // пучок Ø16 к ступеням Staircase Unit
  dc: z.object({
    strip_zone_id: Uuid, voltage_dc: z.union([z.literal(12), z.literal(24), z.literal(48)]),
    current_ma: Ma, feed_index: z.number().int().min(0), feed_points: z.number().int().min(1),
  }).nullable(),
});

// --- Заявка Openings & BWIC (ось центра трубы, CENTER_AXIS_FFL) ---------------------------
export const OpeningClaim = ClaimBase.extend({
  claim_kind: z.literal('OPENING_CLAIM'),
  opening_id: Uuid,
  kind: z.enum(['WALL_HRV', 'EXTRACTOR_FAN', 'RISER_SLEEVE', 'CONDUIT_PASSAGE', 'TRAY_PASSAGE', 'EXTERIOR_SERVICE_SLEEVE']),
  diameter_mm: z.number().int().positive(),
  z_center_mm: Mm,                                   // CENTER_AXIS_FFL, штамп CL
  executed_by: z.enum(['BUILDER_BWIC', 'DK_INHOUSE']),
  host_material: z.enum(['REINFORCED_CONCRETE', 'MASONRY_BRICK', 'DRYWALL']),
  linked_node_id: Uuid.nullable(),                   // связь 1:1 с Wall HRV / Extractor Fan
}).superRefine((c, ctx) => {
  if (c.executed_by !== 'DK_INHOUSE') return;
  if (c.diameter_mm > 32) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'OPENING_DK_INHOUSE_OVER_32' });
  if (!['REINFORCED_CONCRETE', 'MASONRY_BRICK'].includes(c.host_material))
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'OPENING_INHOUSE_WALL_NOT_MASONRY' });
});

// --- Заявка на DIN-рейку щита / LOCAL_ENCLOSURE (модули, тепло, диапазон) ----------------
export const EnclosureDinClaim = ClaimBase.extend({
  claim_kind: z.literal('ENCLOSURE_DIN_CLAIM'),
  enclosure_node_id: Uuid,                           // distribution_board.anchor_node_id или LOCAL_ENCLOSURE
  device_key: z.string(),
  din_modules_tenths: z.number().int().positive(),   // 10 = 1 модуль 18 mm
  dissipation_mw: z.number().int().nonnegative(),    // тепловыделение аппарата, mW
  voltage_band: z.enum(['BAND_I_ELV', 'BAND_II_LV']),
});

// --- Заявка шинного устройства DALI / KNX -------------------------------------------------
export const BusDeviceClaim = ClaimBase.extend({
  claim_kind: z.literal('BUS_DEVICE_CLAIM'),
  device_id: Uuid,
  bus_kind: z.enum(['DALI', 'KNX']),
  node_id: Uuid,
  device_role: z.enum(['PSU', 'DEVICE', 'GATEWAY', 'DRIVER', 'ACTUATOR']),
  segment_key: z.string(),
  bus_current_ma: Ma,
  manual_address: z.number().int().min(0).max(63).nullable(),   // DALI: ручной учёт 64 адресов
  psu_rating_ma: Ma.nullable(),                                  // KNX PSU
});

export const ResourceClaim = z.union([            // OpeningClaim содержит superRefine, поэтому union, а не discriminatedUnion
  BoxVolumeClaim, DbCircuitClaim, CableRunClaim, OpeningClaim, BusDeviceClaim, EnclosureDinClaim,
]);
export type ResourceClaim = z.infer<typeof ResourceClaim>;
```

Заявка со статусом `cancellation_status != 'ACTIVE'` участвует в `Pass 2` особым образом: `CANCELLED_PRE_START` исключается из графа, BOM и нарядов; `ABANDONED_IN_PLACE` исключается из активного `pull-list` и обрабатывается двухветочным правилом `conductor_disposition` (разд. 2.4; шаг S4.2): непротянутые жилы — `PURGED_UNPULLED`, протянутые — `RETAINED_DEAD_ISOLATED`; геометрия и уже принятые этапы сохраняются в истории.

### 11.4. Идентификаторы заявок и детерминированный порядок

1. **`claim_id`** вычисляется, а не генерируется случайно:

```
canonical = canonical_json({ k: claim_kind, n: ordinal, o: owner_entity_id, p: project_id, t: tab })
claim_id  = "CLM-" + crockford_base32( first_16_bytes( SHA-256(canonical) ) )      -- 26 символов
```
Пересборка тех же вкладок даёт те же `claim_id`; изменение владельца или порядкового номера даёт новый.
2. **Ранг типа заявки** (`claim_kind_rank`, по `resource_claim_kind`): `BOX_VOLUME_CLAIM = 10`, `OPENING_CLAIM = 20`, `BUS_DEVICE_CLAIM = 30`, `ENCLOSURE_DIN_CLAIM = 40`, `DB_CIRCUIT_CLAIM = 50`, `CABLE_RUN_CLAIM = 60`.
3. **Ключ сортировки** шины: `(claim_kind_rank, floor_index, tab_rank, owner_entity_id, ordinal, claim_id)`, где `tab_rank` — позиция `DomainTabKey` в перечислении выше; сравнение строк — побайтовое (`UTF-8`), `floor_index` — целое со знаком.
4. Дубль `claim_id` → `CLAIM_DUPLICATE_ID` (блокирующая ошибка). Нарушение схемы → `CLAIM_SCHEMA_INVALID`.
5. `claims_hash = SHA-256( canonical_json( sorted_claims ) )`; он входит в `input_hash` решения (11.6).

### 11.5. Pass 2 — `Unified Graph Solver`: полный алгоритм

Вход решателя:

```ts
export interface SolveInput {
  projectId: string;
  rulesVersionId: string;
  rules: RulesSolverSlice;                // срез [CTR-08]: tail_lengths_mm, waste_factors_bps, thresholds
  tables: CyBs7671Tables;                 // раздел 12, версия модуля фиксируется в solver_version
  floors: FloorPlan[];
  carriers: { trays: TraySpec[]; risers: RiserSpec[]; conduits: ConduitEdge[]; openings: OpeningSpec[] };
  boards: DistributionBoard[];
  catalog: ReadonlyArray<Pick<CatalogItem, 'id' | 'skuCode'>>;
  containmentAssemblies: ContainmentAssembly[];
  claims: ReadonlyArray<ResourceClaim>;   // уже отсортированы по 11.4
  manualPhaseOverrides: ReadonlyArray<{ dbWayId: string; phase: 'L1' | 'L2' | 'L3' }>;
}
```

Классы кабелей и ярусы полос (`Band`): категории `POWER_230V` → `LV_POWER` (Band II); `LED_DC_LOW_VOLT`, `ELV_DATA`, `SELV_KNX`, `DALI_BUS`, `AC_PANEL_DEDICATED`, `UFH_SENSOR` → `SELV_ELV` (Band I). Кабели `Band I` и `Band II` не делят одну гофру; в лотке или коробе они сосуществуют только при установленной перегородке `Divider`.

```
SOLVE(input):
 S0  ВАЛИДАЦИЯ И КАНОНИЗАЦИЯ
     0.1  для каждой claim: ResourceClaim.parse(claim) иначе ALERT CLAIM_SCHEMA_INVALID (blocking)
     0.2  проверить уникальность claim_id иначе ALERT CLAIM_DUPLICATE_ID
     0.3  input_hash = SHA-256(canonical_json({ solver_version, rules_version_id, claims_hash,
                                                 carriers, boards, floors, tables_hash, manualPhaseOverrides }))
     0.4  если graph_solves содержит строку (project_id, input_hash, solver_version) -> вернуть её (идемпотентность)
     0.5  отбросить claims со статусом CANCELLED_PRE_START; пометить ABANDONED_IN_PLACE (см. S4)

 S1  ПОСТРОЕНИЕ ГРАФА G = (V, E) ПО Trays + Risers + Conduits
     1.1  V := { plan_node.anchor } ∪ { tray_drop_node } ∪ { tray_junction } ∪ { riser_port(floor) }
              ∪ { opening_node } ∪ { board_node }
     1.2  E_conduit := все ConduitEdge (ручные трассы A -> B)           kind=CONDUIT, layer, cap=area(Ø*parallelCount)
          E_tray    := сегменты TraySpec между junction/drop-узлами    kind=TRAY|TRUNKING, cap=area(width*height)
          E_riser   := RiserSpec: ребро между riser_port соседних этажей, length = vertical_length_mm
                       для каждого промежуточного этажа добавляется PASS_THROUGH-вершина (транзит)
          E_drop    := ребро drop_node -> target_node (spur_diameter_mm)
     1.3  length_mm(e): горизонталь = |dx| + |dy| (манхэттен) через scalePxPerMeter этажа, округление ceil до mm;
                         вертикаль = Δz по слою: FLOOR_RED -> z_top_mm узла;  CEILING_BLUE -> ceilingHeight - z_top_mm
     1.4  OPENING_CLAIM связывается с рёбрами, пересекающими перекрытие или стену: ребро получает opening_node
          (RISER_SLEEVE, CONDUIT_PASSAGE, TRAY_PASSAGE, EXTERIOR_SERVICE_SLEEVE); если связь отсутствует у WALL_HRV/EXTRACTOR_FAN -> OPENING_LINK_MISSING
     1.5  ABANDONED_IN_PLACE-носители остаются в графе с флагом frozen=true (геометрия сохраняется)

 S2  ЛОКАЛЬНЫЕ ПРОВЕРКИ ЗАЯВОК (до маршрутизации)
     2.1  OPENING_CLAIM: executed_by = DK_INHOUSE и diameter_mm > 32 -> OPENING_DK_INHOUSE_OVER_32 (blocking);
          executed_by = DK_INHOUSE и host_material NOT IN (REINFORCED_CONCRETE, MASONRY_BRICK) -> OPENING_INHOUSE_WALL_NOT_MASONRY (blocking)
     2.2  LED: драйвер и лента на разных этажах (cable_run.dc, driver.floor != strip.floor) -> LED_DRIVER_CROSS_FLOOR
     2.3  LED: headroom: selected_driver_W * 1000 < total_strip_mW * (10000 + headroom_bps) / 10000 -> LED_HEADROOM_INSUFFICIENT
     2.4  LED: длина куска ленты > 5000 mm (24 V) / 3000 mm (12 V) / 10000 mm (48 V) и feed_points < 2 -> LED_DOUBLE_FEED_REQUIRED
     2.5  Staircase: entries_required > capacity(collector_box) -> STAIRCASE_COLLECTOR_AREA_INSUFFICIENT

 S3  МАРШРУТИЗАЦИЯ (кратчайший путь с сегрегацией категорий)
     3.1  runs := CableRunClaim, отсортированные по 11.4
     3.2  для каждого run r (в порядке сортировки):
            allowed(e, r) := e.kind in {CONDUIT, TRAY, TRUNKING, RISER, DROP}
                             and not e.frozen
                             and (r.layer_hint = null or e.layer = r.layer_hint or e.kind != CONDUIT)
                             and carrier_accepts(e, r.cable_class)        -- 3.3
            cost(e, r) := length_mm(e) * wcost(e) / 10000 + bend_penalty(e, prev) + layer_change_penalty(e)
                          wcost: CONDUIT = 10000;  TRAY/TRUNKING (общий носитель) = 9000;  RISER = 10000
                          bend_penalty = 300 (mm-эквивалент) за каждый поворот >= 60 градусов
                          layer_change_penalty = вертикальная длина перехода пол <-> потолок
            путь := DIJKSTRA(G, r.from_node_id, r.to_node_id, via=r.via_node_ids, allowed, cost)
                    очередь: двоичная куча с полным порядком (cost, vertex_id, edge_id) -- без неоднозначностей
            если путь не найден -> ALERT ROUTE_NOT_FOUND (blocking), перейти к следующему run
     3.3  carrier_accepts(e, class):
            CONDUIT : e.carrier_class = null (пустая) или e.carrier_class = class;  при смешении -> запрет
            TRAY|TRUNKING : допускает оба класса; если после S5 на ребре оба класса -> нужен Divider (S6)
            RISER : класс задан RiserSpec (LV_POWER | SELV_ELV)
     3.4  После выбора пути: r.route := [edge_id...]; edge.load[r.cable_class] += r.run_id

 S4  РАЗВЁРТКА ЖИЛ И ОТМЕНА
     4.1  для каждого run r и каждого edge e на r.route: wires(e) += expand(r.conductors, e)
          ComputedWire: tagCode, role, dbWayId, gaugeMm2 = csa_x10 / 10, bsColor по таблице раздела 12.1
     4.2  если r.cancellation_status = ABANDONED_IN_PLACE (единое правило разд. 2.4), для каждой жилы w:
          A) w.pull_status = PLANNED -> w.conductor_disposition := PURGED_UNPULLED:
             удалить из wires(e) и pull-list; исключить из S6 (fill area_mm2) и S8 (Cg);
             ALERT ABANDONED_CONDUCTOR_PURGED (info)
          B) w.pull_status IN (PULLED, VERIFIED) -> w.conductor_disposition := RETAINED_DEAD_ISOLATED:
             удалить из активного pull-list; флаг DEAD_ISOLATE_BOTH_ENDS (Field PWA, Node X-Ray; I_b = 0 A);
             ОСТАВИТЬ в S6 (механическое заполнение area_mm2);
             ИСКЛЮЧИТЬ из N_loaded в S8 (Cg, BS 7671 Appendix 4: I_b = 0 A -> нет тепла I^2R);
             ALERT ABANDONED_CONDUCTOR_RETAINED_IN_FILL (warning)
     4.3  PASS_THROUGH: для каждого пересекаемого промежуточного этажа добавляется транзитный маркер (transit=true)
          с теми же жилами; вертикаль учитывается ровно один раз (RiserSpec.vertical_length_mm)

 S5  СЕГРЕГАЦИЯ И ПЕРЕГОРОДКА Band I / Band II
     5.1  для e in E_conduit: если wires(e) содержит оба класса -> попытка перемаршрутизации (rip-up & reroute,
          S11 цикл, макс. 3 итерации) с запретом e для минорного класса; иначе CATEGORY_MIX_IN_CONDUIT (blocking)
     5.2  для e in E_tray|E_trunking: если оба класса присутствуют:
            если ContainmentAssembly.divider_capable -> e.divider_required = true; BOM += divider(length_mm(e)); INFO DIVIDER_REQUIRED
            иначе -> TRAY_DIVIDER_MISSING (blocking)

 S6  УПАКОВКА ЖИЛ В ТРУБЫ (Wire-to-Conduit Packing) И ЗАПОЛНЕНИЕ
     6.1  для e in E_conduit (по возрастанию edge_id):
            wires_sorted := сортировка активных жил по (cable_class, db_way_id, area DESC, tagCode)
            pack := first-fit-decreasing в слоты e.parallelCount; жилы одной цепи (db_way_id) держатся в одной трубе;
                    жилы разных классов никогда не делят трубу
            fill_bps(slot) := floor( sum(area_e4mm2(wire)) * 10000 / inner_area_e4mm2(diameter, material) )
     6.2  limit := fill_limit_bps(slot): 4000 по умолчанию; 4500 для прямого участка <= 3000 mm без поворотов (раздел 12.7)
     6.3  если fill_bps > limit и e.diameterLocked = false:
            вариант A: увеличить диаметр по ряду 16 -> 20 -> 25 -> 32 (INFO CONDUIT_DIAMETER_UPSIZED)
            вариант B: если Ø32 недостаточно: parallelCount += 1 до 4 (INFO CONDUIT_PARALLEL_ADDED)
            выбирается вариант с минимальной стоимостью catalog-length * unit_factor; ничья -> меньший диаметр
        иначе если fill_bps > limit -> CONDUIT_FILL_EXCEEDED (blocking)
     6.4  метод факторов кабеля (cable factor): Σ cable_factor <= conduit_factor(diameter, длина, повороты);
          для RIGID_PVC превышение -> CONDUIT_FILL_EXCEEDED; для FLEX_CORRUGATED значение справочное
     6.5  для e in E_tray|E_trunking: fill_bps(e) = Σ area(wire) * 10000 / cross_section; предел 4500:
            > limit -> TRAY_OVERFLOW (blocking); < underutilized_bps на магистрали -> TRAY_UNDERUTILIZED (warning)
            ребро-ответвление drop-узла с пустым wires -> EMPTY_TRAY_SPUR (warning)

 S7  ПОВОРОТЫ (Bends)
     7.1  bends90(e) := max(e.bends90Count, derived_bends(e)),  derived_bends = число углов полилинии >= 60 градусов
                        + число переходов горизонталь <-> вертикаль
     7.2  если bends90(e) > 2 и length_mm(e) > long_run_mm (10000) и нет pull_box на ребре -> CONDUIT_MAX_BENDS_EXCEEDED
          (warning, в BOM предлагается протяжная коробка: PULL_BOX_REQUIRED)

 S8  ГРУППИРОВКА C_g И ТОКОНЕСУЩАЯ СПОСОБНОСТЬ
     8.1  для каждого носителя c (труба-слот, лоток, короб): n_loaded(c) := число различных db_way_id
          класса LV_POWER с ненулевым током в c (кольцо = 1 цепь; SELV_ELV не считается)
     8.2  для каждой цепи w: Cg(w) := min по c на маршруте w  of  Cg_table(carrier_kind(c), n_loaded(c))
          n_loaded > 20 для труб -> CG_OUT_OF_TABLE (blocking)
     8.3  Ca(w) := ambient_table(ambient_c(layer(c))): FLOOR_RED -> 35 C, CEILING_BLUE -> 40 C (константы раздела 12.5)
     8.4  Iz(w) := floor( It_table(csa, ref_method) * Ca_bps * Cg_bps / 10^8 )   [mA]
          условие: Iz >= protective_rating_a * 1000;  кольцо: Iz >= protective_rating_a * 1000 * 6700 / 10000  -- 12.6
          нарушение -> CSA_UPSIZE (S10) либо CG_DERATING_FAIL, если больше нет строки таблицы

 S9  ПАДЕНИЕ НАПРЯЖЕНИЯ
     9.1  L_eng(w) := ceil( L_raw(w) * 10500 / 10000 ),   L_raw(w) = Σ length_mm(e) + tails(from) + tails(to) + external_tail_mm
     9.2  AC:  dV_mV := ceil( mvPerAmpM_uV(csa) * I_mA * L_mm / 10^9 )   (формула раздела 12.4); кольцо: I/2, L/2
     9.3  DC:  dV_mV := ceil( 2 * L_mm * I_mA * rho_uOhm_mm2_per_m * 10 / (10^9 * S_x10) )
     9.4  пределы: LIGHTING 300 bps, POWER 500 bps от 230000 mV; LED DC цель 300 bps, жёсткий 400 bps от Uout
     9.5  превышение -> CSA_UPSIZE; если строки таблицы исчерпаны -> VOLTAGE_DROP_EXCEEDED / VOLTAGE_DROP_DC_EXCEEDED

 S10 ЦИКЛ УСТОЙЧИВОСТИ (CSA_UPSIZE)
     10.1 effective_csa(w) := max(declared_csa(w), минимальная строка, проходящая S8 и S9)
     10.2 если effective_csa(w) изменилась хотя бы у одной цепи -> повторить S6..S9 (площади жил изменились)
     10.3 итераций не более 4; сечения только растут (монотонность) => сходимость; иначе SOLVER_NOT_CONVERGED (blocking)
     10.4 INFO CSA_UPSIZED фиксирует каждое изменение для Explain Calculation (раздел 12.8)

 S11 КОЛЬЦА EXT_RING_10MM В КОРОБКАХ
     11.1 все активные BoxVolumeClaim с общим box_id из разных вкладок аддитивно сливаются по box_id
          (сумма mechanisms, devices, conductors и transit_wago_count, gangs = max(gangs), учёт финальных effective_csa_x10 после S10 CSA_UPSIZE):
            base_depth = 38 + 10 = 48 mm
            required_mm3 := Σ mechanisms + Σ devices + Σ conductors(count * conductor_volume_mm3(csa_x10)) + transit_wago * wago_volume_mm3
            capacity(rings) := gangs * 4900 * (48 + 10 * rings)           -- внутренняя площадь 70 x 70 mm на пост
            rings := min r in {0,1,2} : capacity(r) >= required_mm3
            rings := max(rings, 1) если b.embedded_smart_module != null или b.has_dimmer_mechanism
     11.2 rings > 0 -> BOM += rings * EXT_RING_10MM;  эффективная глубина 58 mm (1 кольцо) или 68 mm (2 кольца); INFO BOX_RING_ADDED
     11.3 даже при rings = 2 capacity < required -> BOX_VOLUME_EXCEEDED (blocking; рекомендация: многопостовая коробка или LOCAL_ENCLOSURE)
     11.4 тонкие стены и встречные посты (DRYWALL / back-to-back) не блокируют решение; поле field_resolution = 'ON_SITE'

 S12 НУЛИ RCBO (Anti-Borrowed Neutral)
     12.1 для каждой коробки / шкафа LED / LOCAL_ENCLOSURE: ways(b) := различные db_way_id входящих LV_POWER-жил
     12.2 если |ways(b)| > 1: neutral_groups(b) := по одной группе N на каждый db_way_id (N1 != N2); INFO NEUTRAL_GROUPS_ISOLATED
     12.3 если в b стоит устройство с общим нулём (многоканальное реле, драйвер с общим N) и оно питается от нескольких ways(b)
          -> RCBO_NEUTRAL_CONFLICT (blocking)
     12.4 BLINDS_SHUTTERS: донор мотора != донор поста при общем N -> RCBO_NEUTRAL_CONFLICT

 S13 ЛОКАЛЬНЫЕ ИЗОЛЯТОРЫ
     13.1 для каждой DbCircuitClaim c с local_isolator i, где i.existing_isolator_node_id = null и i.exemption = NONE:
            ib_eff_ma := max(i.ib_ma, ceil(c.watts * 1000 / 230))        -- защита P0 от занижения номинала по мощности
            c.watts <= 690 и ib_eff_ma <= 3000   -> FCU_3A_SW ;
            c.watts <= 2990 и ib_eff_ma <= 13000 -> FCU_13A_SW ;
            ib_eff_ma <= 20000 -> DP_20A ;  ib_eff_ma <= 32000 -> DP_32A ;  ib_eff_ma <= 45000 -> DP_45A ;
            ib_eff_ma > 45000  -> DEDICATED_ISOLATOR_ENGINEER_REQUIRED (blocking; > 45 A запрещено сажать на DP_45A)
            BOM += isolator; INFO LOCAL_ISOLATOR_AUTO_ADDED
     13.2 exemption = WC_FAN_PERM_LIVE_GANG: изолятор не добавляется, проверить наличие клавиши L_perm (иначе LOCAL_ISOLATOR_MISSING)

 S14 ЩИТЫ: НАГРУЗКА И БАЛАНС ФАЗ
     14.1 цепочки NODE_DONOR рекурсивно разрешаются до корневого db_way_id (цикл или висячий донор -> DB_DONOR_WAY_UNRESOLVED, blocking);
          load(way) := Σ watts * diversity_bps / 10000 по DB_CIRCUIT_CLAIM; Ib := load * 1000 / 230 [mA]
     14.2 Ib > rating * 1000 -> DB_WAY_OVERLOAD (blocking)
     14.3 3P_TPN: BALANCE_PHASES(ways, manualPhaseOverrides) (см. ниже) -> phase per way, imbalance_bps
     14.4 imbalance_bps > thresholds.phase_imbalance_limit_bps -> PHASE_IMBALANCE (warning)
     14.5 SPARE: spare_ways := ceil( used_ways * 2000 / 10000 ) (запас 2000 bps)
     14.6 габарит ниши щита: данные для ручной проверки; ALERT DB_NICHE_SIZE_MANUAL_CHECK (warning) до ручного подтверждения
     14.7 ENCLOSURE_DIN_CLAIM: для каждого корпуса X (DB или LOCAL_ENCLOSURE) по заявкам c с c.enclosure_node_id = X:
            used_tenths := Σ c.din_modules_tenths;  cap_tenths := din_modules_capacity(X) * 10
            used_tenths * (10000 + spare_bps) > cap_tenths * 10000 (spare_bps = 2000) -> ENCLOSURE_DIN_OVERFLOW (blocking)
            Σ c.dissipation_mw > enclosure_dissipation_limit_mw(X) (Rules Engine) -> ENCLOSURE_DIN_OVERFLOW (blocking)
            {c.voltage_band} = {BAND_I_ELV, BAND_II_LV} -> ENCLOSURE_DIVIDER_REQUIRED (warning); BOM += перегородка DIN

 S15 ШИНЫ DALI / KNX
     15.1 DALI: |devices| <= 64, Σ bus_current_ma <= 250, dV_bus <= 2000 mV, топология: линия или маловетвистое дерево;
          звезда с длинными лучами или кольцо -> DALI_TOPOLOGY_FORBIDDEN
     15.2 KNX: |devices| <= 64, Σ I_dev <= I_PSU, PSU<->device <= 350 m, device<->device <= 700 m, сегмент <= 1000 m;
          кольцо -> KNX_RING_FORBIDDEN
     15.3 результат записывается в bus_segments (адреса DALI — ручной учёт; автоматическая выдача адресов запрещена)

 S16 КОМПИЛЯЦИЯ BOM (L_eng и L_bom)
     16.1 для каждой цепи w: L_raw(w) = Σ_e length_mm(e) + tails + external_tail_mm
          L_eng(w)  = ceil( L_raw * 10500 / 10000 )                          -- падение напряжения и экспорт ETEK/EAC
          L_bom_cable(w) = ceil( L_raw * 11200 / 10000 ) ;  L_bom_conduit(e) = ceil( length_mm(e) * 11000 / 10000 )
          tails: DB 1500 mm, LED_CABINET 500 mm, BOX 300 mm, FIXTURE 400 mm (значения из rules_snapshot.tail_lengths_mm)
     16.2 агрегация по (sku_code, диаметр/сечение/конструкция): total_mm = Σ L_bom; coils = ceil( total_mm / coil_mm ), coil_mm = 100000
     16.3 fittings из ContainmentAssembly: крепёж каждые fastener_spacing_mm, повороты -> bend fittings,
          тройники на junction, перегородки по длине, муфты по длине хлыста; кольца EXT_RING_10MM; изоляторы; протяжные коробки
     16.4 BOM = [ { sku_code, qty (целое), uom, stage, source_claim_ids[] } ] -- без цен; цены применяет Domain 6 по каталогу
     16.5 сортировка BOM: (stage, sku_code); ничьи -> source_claim_ids[0]

 S17 СЕРИАЛИЗАЦИЯ
     17.1 outputs := { computed_edges, computed_wires, boxes, boards, bus_segments, isolators, bom, explain_index }
     17.2 alerts := отсортированный список (severity DESC, alert_key, subject_id)
     17.3 status := BLOCKED если есть blocking-алерт; иначе WARN если есть warning; иначе OK
     17.4 output_hash := SHA-256(canonical_json(outputs, alerts)); строка graph_solves записывается неизменяемо ([INV-03])
```

`BALANCE_PHASES(ways, overrides)` — отдельная детерминированная функция:

```
1. fixed := ways с phase_locked или manualPhaseOverrides  -> фаза зафиксирована
2. sum[L1] = sum[L2] = sum[L3] := Σ load(fixed ways) по своим фазам
3. free := остальные ways (однофазные), сортировка по (load DESC, db_way_id ASC)
4. для w в free: p := argmin(sum[p]) с ничьёй по порядку L1 < L2 < L3; sum[p] += load(w); assign(w, p)
5. 3P-ways (трёхфазные) добавляют load / 3 в каждую фазу заранее (деление с остатком в L1, затем L2: детерминированно)
6. imbalance_bps := floor( (max(sum) - min(sum)) * 10000 / max(1, max(sum)) )
```

### 11.6. Выходы решателя: `graph_solves`

Каждое решение сохраняется неизменяемой строкой `graph_solves` (DDL — раздел 14.3) и содержит:

| Поле | Содержание |
| :--- | :--- |
| `input_hash` | `SHA-256` канонического входа (S0.3) |
| `output_hash` | `SHA-256` канонического выхода (S17.4) |
| `solver_version` | семантическая версия решателя и модуля `cy_bs7671.ts` |
| `rules_version_id` | идентификатор активного набора `Rules Engine` (`[CTR-08]`) |
| `status` | `OK` / `WARN` / `BLOCKED` |
| `alerts` | список алертов из реестра 11.9 |
| `outputs` | `computed_edges`, `computed_wires`, `boxes` (кольца), `boards` (фазы, `Ib`), `bus_segments`, `isolators`, `bom`, `explain_index` |
| `metrics` | время шагов, число вершин и рёбер (не входит в `output_hash`) |

Только решение со статусом `OK` или `WARN` допускает утверждение версии сметы (`quote_versions.status = 'APPROVED'`, триггер раздела 14.6). Решение `BLOCKED` блокирует утверждение, выдачу `[CTR-01]`..`[CTR-03]` и экспорт `ElectricalOM`.

### 11.7. Гарантии детерминизма

1. Нет `Date.now()`, `Math.random()`, обхода `Map`/`Set` по порядку вставки без явной сортировки, сравнения строк по локали.
2. Все промежуточные величины — целые числа. Защитная функция `assertSafeInt(x)` падает при `!Number.isSafeInteger(x)`; произведения, способные выйти за `2^53`, считаются в `BigInt`.
3. Деление — только целочисленное с явным правилом: `floor` для долей и заполнения, `ceil` для длин, падений напряжения и закупки.
4. Все множества (вершины, рёбра, жилы, заявки) обходятся в порядке полного лексикографического ключа; ничьи в `Dijkstra` разрешаются `(cost, vertex_id, edge_id)`.
5. `canonical_json`: ключи отсортированы, числа без экспоненты, `bigint` — десятичные строки, без пробелов.
6. Идемпотентность: повторный вызов с тем же `input_hash` и `solver_version` возвращает сохранённую строку; расхождение `output_hash` при равном `input_hash` — дефект решателя (тест `Vitest` property-based с перестановкой входных массивов).
7. Решатель не читает время, сеть, БД и локаль; всё необходимое передано в `SolveInput`.

### 11.8. Блок-схема шины

```
  Domain 1            Domain 2           Domain 3          Domain 4         Domain 5
 Building&Backbone  Lighting&Shading  Power&Mechanical   Smart&Bus       ELV/Network
 +--------------+   +-------------+   +-------------+   +-----------+   +-----------+
 | FLOORS_SCALE |   | LIGHTING_SW |   | SOCKETS_PWR |   | SHELLY    |   | IT_WIFI   |
 | RISERS       |   | LED_DRIVERS |   | HVAC_UFH    |   | DALI_BUS  |   | CCTV      |
 | OPENINGS     |   | STAIRCASE   |   +------+------+   | KNX_BUS   |   | COAX_TV   |
 | TRAYS        |   | BLINDS      |          |          | LOCAL_ENC |   +-----+-----+
 | DB_BOARDS    |   +------+------+          |          +-----+-----+         |
 +------+-------+          |                 |                |               |
        |  claim(state)    | claim(state)    | claim(state)   | claim(state)  | claim(state)
        v                  v                 v                v               v
 =====================  PASS 1: ResourceClaim[]  (zod, int units, claim_id = f(SHA-256))  =====
        |                  |                 |                |               |
        +------------------+--------+--------+----------------+---------------+
                                    v
                    +-------------------------------+
                    |  Shared Graph Bus             |
                    |  sort(claim_kind_rank, floor, |
                    |       tab_rank, owner, ord)   |
                    |  claims_hash / input_hash     |
                    +---------------+---------------+
                                    v
 =====================  PASS 2: Unified Graph Solver  ==========================================
   S0 validate -> S1 graph(Trays+Risers+Conduits) -> S2 checks -> S3 route(Dijkstra, LV_POWER|SELV_ELV)
   -> S4 wires -> S5 Divider(Band I/II) -> S6 pack+fill -> S7 bends -> S8 Cg/Ca -> S9 dV -> S10 CSA loop
   -> S11 EXT_RING_10MM -> S12 RCBO N-isolation -> S13 isolators -> S14 phases -> S15 DALI/KNX -> S16 BOM
                                    v
                    +-------------------------------+
                    | graph_solves (immutable)      |  alerts, outputs, input_hash, output_hash
                    +---------------+---------------+
          +-------------------------+-----------------------------+
          v                         v                             v
   Canvas Overlay            Domain 6 compile               ETEK/EAC ElectricalOM
   (alerts, fill, rings)     BOM -> quote_lines             export (zero cents)
                             [CTR-01] [CTR-02] [CTR-03]
```

### 11.9. Реестр ошибок и алертов

`Blocking = да` означает `graph_solves.status = BLOCKED` и запрет утверждения версии сметы. `Severity`: `INFO`, `WARN`, `ERROR`.

| `alert_key` | Severity | Источник (проход / шаг) | Blocking | Смысл |
| :--- | :---: | :--- | :---: | :--- |
| `CLAIM_SCHEMA_INVALID` | `ERROR` | Pass 1 / S0.1 | да | Заявка не прошла Zod-схему |
| `CLAIM_DUPLICATE_ID` | `ERROR` | Pass 1 / S0.2 | да | Повтор `claim_id` |
| `ROUTE_NOT_FOUND` | `ERROR` | Pass 2 / S3 | да | Нет допустимого пути A→B по `Trays + Risers + Conduits` |
| `CATEGORY_MIX_IN_CONDUIT` | `ERROR` | Pass 2 / S5.1 | да | Классы `LV_POWER` и `SELV_ELV` в одной трубе |
| `DIVIDER_REQUIRED` | `INFO` | Pass 2 / S5.2 | нет | Перегородка `Band I / Band II` добавлена в BOM |
| `TRAY_DIVIDER_MISSING` | `ERROR` | Pass 2 / S5.2 | да | Носитель без поддержки перегородки несёт оба класса |
| `CONDUIT_FILL_EXCEEDED` | `ERROR` | Pass 2 / S6 | да | Заполнение трубы выше предела при заблокированном диаметре |
| `CONDUIT_DIAMETER_UPSIZED` | `INFO` | Pass 2 / S6.3 | нет | Диаметр увеличен автоматически |
| `CONDUIT_PARALLEL_ADDED` | `INFO` | Pass 2 / S6.3 | нет | Добавлена параллельная труба |
| `TRAY_OVERFLOW` | `ERROR` | Pass 2 / S6.5 | да | Заполнение лотка или короба выше предела |
| `TRAY_UNDERUTILIZED` | `WARN` | Pass 2 / S6.5 | нет | Магистральный носитель заполнен ниже порога |
| `EMPTY_TRAY_SPUR` | `WARN` | Pass 2 / S6.5 | нет | Ответвление `Drop Node` без кабелей |
| `CONDUIT_MAX_BENDS_EXCEEDED` | `WARN` | Pass 2 / S7 | нет | Более двух поворотов `90°` на длинном участке без протяжной коробки |
| `PULL_BOX_REQUIRED` | `WARN` | Pass 2 / S7.2 | нет | Рекомендация протяжной коробки в BOM |
| `CG_DERATING_FAIL` | `ERROR` | Pass 2 / S8 | да | `I_z` с учётом $C_a$ и $C_g$ ниже защиты при максимальном сечении |
| `CG_OUT_OF_TABLE` | `ERROR` | Pass 2 / S8.2 | да | Число цепей вне таблицы $C_g$ |
| `CSA_UPSIZED` | `INFO` | Pass 2 / S10 | нет | Сечение увеличено автоматически |
| `VOLTAGE_DROP_EXCEEDED` | `ERROR` | Pass 2 / S9 | да | Падение AC выше `300 / 500 bps` |
| `VOLTAGE_DROP_DC_EXCEEDED` | `ERROR` | Pass 2 / S9 | да | Падение DC выше жёсткого `400 bps` |
| `SOLVER_NOT_CONVERGED` | `ERROR` | Pass 2 / S10.3 | да | Цикл сечений не сошёлся за 4 итерации |
| `BOX_RING_ADDED` | `INFO` | Pass 2 / S11 | нет | `EXT_RING_10MM`: глубина `58 / 68 mm` |
| `BOX_VOLUME_EXCEEDED` | `ERROR` | Pass 2 / S11.3 | да | Объём недостаточен даже с двумя кольцами |
| `NEUTRAL_GROUPS_ISOLATED` | `INFO` | Pass 2 / S12 | нет | Нули разных `RCBO` разведены по группам |
| `RCBO_NEUTRAL_CONFLICT` | `ERROR` | Pass 2 / S12 | да | Общий нуль у фаз разных `RCBO` |
| `LOCAL_ISOLATOR_AUTO_ADDED` | `INFO` | Pass 2 / S13 | нет | Изолятор добавлен по `BS 7671` |
| `LOCAL_ISOLATOR_MISSING` | `ERROR` | Pass 2 / S13.2 | да | Нет изолятора и нет клавиши `L_perm` |
| `DEDICATED_ISOLATOR_ENGINEER_REQUIRED` | `ERROR` | Pass 2 / S13.1 | да | Эффективный ток стационарного прибора `> 45 A` (`> 45000 mA`): запрет автоподстановки `DP_45A`, требуется инженерное решение |
| `DB_DONOR_WAY_UNRESOLVED` | `ERROR` | Pass 2 / S14.1 | да | Циклическая или неразрешимая цепочка `NODE_DONOR` без корневого `db_way_id` |
| `DB_WAY_OVERLOAD` | `ERROR` | Pass 2 / S14.2 | да | Ток цепи выше номинала автомата |
| `PHASE_IMBALANCE` | `WARN` | Pass 2 / S14.4 | нет | Небаланс фаз выше порога |
| `DB_NICHE_SIZE_MANUAL_CHECK` | `WARN` | Pass 2 / S14.6 | нет | Габарит ниши щита требует ручного подтверждения |
| `OPENING_DK_INHOUSE_OVER_32` | `ERROR` | Pass 1 и S2.1 | да | `DK_INHOUSE` допустим только при `diameter_mm <= 32` |
| `OPENING_INHOUSE_WALL_NOT_MASONRY` | `ERROR` | Pass 1 и S2.1 | да | `DK_INHOUSE` допустим только при `host_material IN ('REINFORCED_CONCRETE', 'MASONRY_BRICK')` |
| `OPENING_LINK_MISSING` | `ERROR` | Pass 2 / S1.4 | да | `Wall HRV` или вентилятор без связи `1:1` с `Openings & BWIC` |
| `LED_DRIVER_CROSS_FLOOR` | `ERROR` | Pass 2 / S2.2 | да | Драйвер не на этаже своей ленты |
| `LED_HEADROOM_INSUFFICIENT` | `ERROR` | Pass 2 / S2.3 | да | Запас мощности драйвера ниже `2500 bps` |
| `LED_DOUBLE_FEED_REQUIRED` | `ERROR` | Pass 2 / S2.4 | да | Кусок ленты выше предела без двусторонней запитки |
| `STAIRCASE_COLLECTOR_AREA_INSUFFICIENT` | `ERROR` | Pass 2 / S2.5 | да | Недостаточно вводов в коллекторной коробке |
| `DALI_ADDRESS_LIMIT` | `ERROR` | Pass 2 / S15.1 | да | Более `64` адресов |
| `DALI_CURRENT_LIMIT` | `ERROR` | Pass 2 / S15.1 | да | Ток шины выше `250 mA` |
| `DALI_DROP_LIMIT` | `ERROR` | Pass 2 / S15.1 | да | Падение на шине выше `2 V` |
| `DALI_TOPOLOGY_FORBIDDEN` | `ERROR` | Pass 2 / S15.1 | да | Длинная звезда или кольцо |
| `KNX_DEVICE_LIMIT` | `ERROR` | Pass 2 / S15.2 | да | Более `64` устройств |
| `KNX_PSU_CURRENT` | `ERROR` | Pass 2 / S15.2 | да | $\sum I_{dev} > I_{PSU}$ |
| `KNX_LENGTH_LIMIT` | `ERROR` | Pass 2 / S15.2 | да | Превышены `350 / 700 / 1000 m` |
| `KNX_RING_FORBIDDEN` | `ERROR` | Pass 2 / S15.2 | да | Кольцо на шине `KNX` |
| `ABANDONED_CONDUCTOR_PURGED` | `INFO` | Pass 2 / S4.2 | нет | Ветвь A: непротянутые жилы `ABANDONED_IN_PLACE` (`PURGED_UNPULLED`) исключены из `pull-list`, `fill` и $C_g$ |
| `ABANDONED_CONDUCTOR_RETAINED_IN_FILL` | `WARNING` | Pass 2 / S4.2 | нет | Ветвь B: протянутые жилы (`RETAINED_DEAD_ISOLATED`) остаются в `fill`, исключены из $N_{\text{loaded}}$ для $C_g$ |
| `ENCLOSURE_DIN_OVERFLOW` | `ERROR` | Pass 2 / S14.7 | да | $\sum$ `din_modules_tenths` с резервом `SPARE` или $\sum$ `dissipation_mw` превышают ёмкость корпуса (`DB` / `LOCAL_ENCLOSURE`) |
| `ENCLOSURE_DIVIDER_REQUIRED` | `WARNING` | Pass 2 / S14.7 | нет | В одном корпусе есть `ENCLOSURE_DIN_CLAIM` с `BAND_I_ELV` и `BAND_II_LV`; перегородка добавлена в BOM |
| `TAB_IMPORT_VIOLATION` | `ERROR` | CI `arch-lint` | да (сборка) | Импорт соседней вкладки |

Пороговые значения (`phase_imbalance_limit_bps`, `tray_underutilized_bps`, `long_run_mm`, `tray_fill_limit_bps`) читаются из `rules_snapshot` `[CTR-08]` (ключи `solver_thresholds.*`); физические таблицы — из `cy_bs7671.ts` (раздел 12).

### 11.10. Бюджет производительности

| Метрика | Цель для двухэтажного дома (`<= 600` заявок, `<= 1500` вершин, `<= 4000` рёбер) |
| :--- | :--- |
| `claim()` одной вкладки (Pass 1) | `<= 50 ms` |
| Полное решение `Pass 2` (p95, 2 vCPU Chromebook) | `<= 1500 ms` |
| Аппаратный предел (`SOLVER_BUDGET`) | `5000 ms`; при превышении решение прерывается алертом `SOLVER_NOT_CONVERGED` |
| Инкрементальный пересчёт | только затронутый подграф (измененные рёбра и их цепи), цель `<= 300 ms` |
| Память | `<= 64 MB` кучи, исполнение в `Web Worker` без блокировки холста |
| Асимптотика маршрутизации | $O(R \cdot (E \log V))$, $R \le 1200$ трасс |
| Размер `graph_solves.outputs` | `<= 4 MB` сжатого `jsonb`; контролируется тестом `Vitest` на эталонном проекте |

## 12. Нормативный модуль `cy_bs7671.ts` + `Explain Calculation`

`cy_bs7671.ts` (пакет `@dos-cgm/engine`, файл `packages/engine/src/cy_bs7671.ts`) — типизированный модуль физических таблиц и формул профиля `CY_BS7671`. Книги стандарта (PDF) в Git не хранятся: репозиторий содержит только данные `table_row`, принадлежащие модулю, и их происхождение (`source_note`). Модуль — единственное исключение из правила «числа только из `Rules Engine`» (`00_MASTER_CONTEXT.md`, раздел 4.1, п. 3): физика кабеля не является коммерческим тарифом. Значения строк проверяет инженер `EE` при каждом выпуске модуля; выпуск фиксируется `module_version` и `module_hash` (`SHA-256` канонического JSON всех таблиц), которые входят в `solver_version` (раздел 11) и в каждую карточку `Explain Calculation`.

### 12.1. Масштабы, целочисленная арифметика и цвета жил

Инженерная арифметика — целые числа в фиксированной точке; `float` и `parseFloat` запрещены `[INV-01]`. Денежные поля к модулю не относятся.

| Величина | Единица хранения | Масштаб | Пример |
| :--- | :--- | :--- | :--- |
| Длина | `mm` | `1 m = 1000` | `28 m = 28000` |
| Ток | `mA` | `1 A = 1000` | `20 A = 20000` |
| Напряжение | `mV` | `1 V = 1000` | `230 V = 230000` |
| Мощность | `W` (ленты — `mW`) | `1 W = 1000 mW` | `69.12 W = 69120` |
| Сечение жилы | `csa_x10` | `1.0 mm² = 10` | `2.5 mm² = 25` |
| Удельное падение | `uV_per_A_m` | `мВ/А/м × 1000` | `18 mV/A/m = 18000` |
| Удельное сопротивление Cu | `uOhm_mm2_per_m` | `Ом·мм²/м × 10^6` | `0.02063 -> 20630` |
| Коэффициент | `bps` (целое) | `10000 = 1.0` | $C_a = 0.94 \to 9400$ |
| Площадь сечения | `e4mm2` | `10^-4 mm²` | `7.0686 mm² = 70686` |
| Диаметр | `cmm` (сотые доли `mm`) | `1 mm = 100` | `3.00 mm = 300` |
| Температура | `C` | целые градусы | `35` |

Защитные функции: `assertSafeInt(x)`; произведения трёх и более множителей — в `BigInt` с возвратом в `number` после деления; деление только через `divCeil(a, b)` и `divFloor(a, b)`.

```ts
export type CsaX10 = 10 | 15 | 25 | 40 | 60 | 100 | 160 | 250 | 350;
export type RefMethod = 'B' | 'C' | 'E';
export type Bps10k = number;                       // целое, 10000 = 1.0 (физический коэффициент)
export const MODULE_VERSION = '1.0.0' as const;

export const divCeil  = (a: number, b: number): number => Math.floor((a + b - 1) / b);   // a >= 0, b > 0
export const divFloor = (a: number, b: number): number => Math.floor(a / b);
export const divCeilBig = (a: bigint, b: bigint): bigint => (a + b - 1n) / b;                // a >= 0, b > 0

// Стандарт цветов жил AC (зашит, ручных настроек нет)
export type BsColor = 'BROWN' | 'BLACK_SLEEVED_BROWN' | 'GREY_SLEEVED_BROWN' | 'BLUE' | 'GREEN_YELLOW' | 'DC_RED_BLACK';
export type WireRole = 'PERM_LIVE' | 'NEUTRAL' | 'CPC_EARTH' | 'SWITCHED_LIVE' | 'STRAPPER_2W'
                     | 'PUSH_SIGNAL' | 'MOTOR_DIR' | 'LED_DC_FEED' | 'BUS_PAIR';

export interface ConductorColourRow { role: WireRole; color: BsColor; tagPrefix: string; token: string; note: string }
export const CONDUCTOR_COLOURS: ReadonlyArray<ConductorColourRow> = [
  { role: 'PERM_LIVE',     color: 'BROWN',               tagPrefix: 'L',   token: '--wire-brown',       note: 'постоянная фаза; клавиша вентилятора санузла — LP-FAN' },
  { role: 'SWITCHED_LIVE', color: 'BROWN',               tagPrefix: 'SL',  token: '--wire-brown',       note: 'коммутируемая фаза на светильник или вход БП' },
  { role: 'STRAPPER_2W',   color: 'BLACK_SLEEVED_BROWN', tagPrefix: '2W',  token: '--wire-black',       note: 'перемычки проходных; коричневый кембрик на концах' },
  { role: 'PUSH_SIGNAL',   color: 'GREY_SLEEVED_BROWN',  tagPrefix: 'PB',  token: '--wire-grey',        note: 'сигнальный возврат кнопки; коричневый кембрик' },
  { role: 'MOTOR_DIR',     color: 'BLACK_SLEEVED_BROWN', tagPrefix: 'UP',  token: '--wire-black',       note: 'UP / DN привода шторы (UP-09, DN-09)' },
  { role: 'NEUTRAL',       color: 'BLUE',                tagPrefix: 'N',   token: '--wire-blue',        note: 'рабочий ноль строго группы своего RCBO' },
  { role: 'CPC_EARTH',     color: 'GREEN_YELLOW',        tagPrefix: 'E',   token: '--wire-green-yellow',note: 'защитное заземление, включая металлические коробки' },
  { role: 'LED_DC_FEED',   color: 'DC_RED_BLACK',        tagPrefix: 'LED', token: '--wire-dc',          note: 'хвосты DC: LED-18+, LED-18-, LED-18-T1 / T2' },
  { role: 'BUS_PAIR',      color: 'GREY_SLEEVED_BROWN',  tagPrefix: 'BUS', token: '--wire-bus',         note: 'пара шины DALI / KNX TP' },
];
```

Цвета в `SVG` `Node X-Ray` берутся из CSS-токенов `DESIGN.md` (колонка `token`); шестнадцатеричных значений в модуле нет.

### 12.2. Сечения по умолчанию

| Назначение | Сечение по умолчанию | Допустимые значения | Примечание |
| :--- | :--- | :--- | :--- |
| Освещение (`RCBO 6 A / 10 A`) | `1.0 mm²` (`csa_x10 = 10`) | `1.0`, `1.5` | Опция `1.5 mm²`; для `FlatTwin+E / XLPE90 LSZH` учитывается фактическая жила `CPC` |
| Розетки и бытовая сила (`32A Ring`, `16A / 20A Radial`) | `2.5 mm²` (`25`) | `2.5`, `4.0` | `4.0` выставляет цикл `CSA_UPSIZE` |
| Кухня, постирочная, выделенные линии | `4.0 .. 6.0 mm²` | `4.0`, `6.0` | |
| Мощные радиалы и субмагистрали | `4.0 / 6.0 / 10.0 / 16.0 / 35.0 mm²` | ряд `CsaX10` | `25.0 mm²` — промежуточная строка таблиц |
| Низковольтные линии LED DC | `1.5 / 2.5 / 4.0 mm²` | `15`, `25`, `40` | Минимальное сечение, проходящее предел $\Delta V_{\text{DC}}$ |

```ts
export const DEFAULT_CSA_X10 = {
  LIGHTING: 10, SOCKET_RADIAL: 25, RING_FINAL: 25, DEDICATED_MIN: 40, DC_LED_MIN: 15,
} as const satisfies Record<string, CsaX10>;
export const CSA_LADDER: ReadonlyArray<CsaX10> = [10, 15, 25, 40, 60, 100, 160, 250, 350];
export const DC_CSA_LADDER: ReadonlyArray<CsaX10> = [15, 25, 40];
export const PROTECTIVE_RATINGS_A = [6, 10, 16, 20, 32, 40, 45, 63] as const;
```

### 12.3. Пределы падения напряжения

| Цепь | Предел (bps от номинала) | Абсолютное значение | Применение |
| :--- | :---: | :--- | :--- |
| Освещение, `AC` | `300 bps` ($\le 3\,\%$) | `6900 mV` при `230000 mV` | `VOLTAGE_DROP_EXCEEDED` |
| Силовые цепи, `AC` | `500 bps` ($\le 5\,\%$) | `11500 mV` | `VOLTAGE_DROP_EXCEEDED` |
| LED `DC`, целевой | `300 bps` | `720 mV` при `24000 mV` | выбор сечения |
| LED `DC`, жёсткий | `400 bps` ($4\,\%$) | `960 mV` при `24000 mV` | `VOLTAGE_DROP_DC_EXCEEDED` |
| Шина `DALI` | — | `2000 mV` | `DALI_DROP_LIMIT` |

```ts
export const NOMINAL_U0_MV = 230000 as const;
export const VD_LIMIT_BPS = { LIGHTING: 300, POWER: 500, DC_TARGET: 300, DC_HARD: 400 } as const;
export const limitMv = (nominalMv: number, bps: number): number => divFloor(nominalMv * bps, 10000);
// limitMv(230000, 300) = 6900 ; limitMv(230000, 500) = 11500 ; limitMv(24000, 300) = 720
```

### 12.4. Формулы падения напряжения в целочисленном виде

**`AC`, по таблице удельного падения** (`mV/A/m` хранится в `uV_per_A_m`):

$$\Delta V_{\text{AC}} = \frac{k_{\mu V/A/m} \cdot I_{mA} \cdot L_{mm}}{10^{9}}\ \ [\text{mV}],\qquad \text{округление вверх}$$

**`DC`, по удельному сопротивлению меди:**

$$\Delta V_{\text{DC}} = \frac{2 \cdot L_{mm} \cdot I_{mA} \cdot \rho_{\mu\Omega\,mm^2/m} \cdot 10}{10^{9} \cdot S_{x10}}\ \ [\text{mV}],\qquad \text{округление вверх}$$

Вывод: $\Delta V = 2 L I \rho / S$, где $L$ в `m`, $I$ в `A`, $\rho$ в `Ohm·mm²/m`, $S$ в `mm²`; подстановка масштабов даёт делитель $10^9 \cdot S_{x10}$ при множителе `10` для перевода $S_{x10}$ в `mm²`. Для кольца `32A Ring Final Circuit` расчёт ведётся по худшему случаю сосредоточенной нагрузки на середине кольца: $I_{eff} = I_b/2$, $L_{eff} = L_{ring}/2$.

```ts
export interface VoltageDropRow { table_row: string; csa_x10: CsaX10; uV_per_A_m: number }  // 2 нагруженные жилы, Cu, PVC 70 C
export const VD_AC_PER_AM: ReadonlyArray<VoltageDropRow> = [
  { table_row: '1.0',  csa_x10: 10,  uV_per_A_m: 44000 }, { table_row: '1.5',  csa_x10: 15,  uV_per_A_m: 29000 },
  { table_row: '2.5',  csa_x10: 25,  uV_per_A_m: 18000 }, { table_row: '4.0',  csa_x10: 40,  uV_per_A_m: 11000 },
  { table_row: '6.0',  csa_x10: 60,  uV_per_A_m: 7300  }, { table_row: '10.0', csa_x10: 100, uV_per_A_m: 4400  },
  { table_row: '16.0', csa_x10: 160, uV_per_A_m: 2800  }, { table_row: '25.0', csa_x10: 250, uV_per_A_m: 1750  },
  { table_row: '35.0', csa_x10: 350, uV_per_A_m: 1250  },
];
export const RHO_CU_70C_UOHM_MM2_PER_M = 20630 as const;     // для DC-цепей LED

export function dropAcMv(csa: CsaX10, iMa: number, lMm: number): number {
  const k = VD_AC_PER_AM.find(r => r.csa_x10 === csa)!.uV_per_A_m;
  return Number(divCeilBig(BigInt(k) * BigInt(iMa) * BigInt(lMm), 1_000_000_000n));
}
export function dropRingMv(csa: CsaX10, ibMa: number, ringLenMm: number): number {
  return dropAcMv(csa, divFloor(ibMa, 2), divFloor(ringLenMm, 2));
}
export function dropDcMv(csa: CsaX10, iMa: number, lMm: number): number {
  const num = 2n * BigInt(lMm) * BigInt(iMa) * BigInt(RHO_CU_70C_UOHM_MM2_PER_M) * 10n;
  return Number(divCeilBig(num, 1_000_000_000n * BigInt(csa)));
}
/** Подбор минимального сечения DC: цель 300 bps, жёсткий предел 400 bps. */
export function pickDcCsa(vOutMv: number, iMa: number, lMm: number):
  { csa: CsaX10; dropMv: number; band: 'TARGET' | 'HARD_ONLY' } | null {
  const target = limitMv(vOutMv, VD_LIMIT_BPS.DC_TARGET);
  const hard = limitMv(vOutMv, VD_LIMIT_BPS.DC_HARD);
  let hardOnly: { csa: CsaX10; dropMv: number; band: 'HARD_ONLY' } | null = null;
  for (const csa of DC_CSA_LADDER) {                      // по возрастанию сечения
    const dropMv = dropDcMv(csa, iMa, lMm);
    if (dropMv <= target) return { csa, dropMv, band: 'TARGET' };
    if (dropMv <= hard) hardOnly = { csa, dropMv, band: 'HARD_ONLY' };
  }
  return hardOnly;                                        // null -> VOLTAGE_DROP_DC_EXCEEDED
}
```

Правила подбора `pickDcCsa`: берётся наименьшее сечение из `DC_CSA_LADDER` с `dropDcMv <= limitMv(vOutMv, 300)` (`band = 'TARGET'`); если такого нет, но есть сечение с `dropMv <= limitMv(vOutMv, 400)`, возвращается наибольшее допустимое по жёсткому пределу (`band = 'HARD_ONLY'`, алерт `WARN`); иначе `null` → `VOLTAGE_DROP_DC_EXCEEDED`. Ток ленты: $I_{mA} = \lceil P_{mW} / V_{out} \rceil$ при $P_{mW} = \lceil L_{mm} \cdot W_{x10} / 10 \rceil$ (`W_x10` — десятые доли `W/m`: `144 = 14.4 W/m`; `1 mm` ленты даёт `W_x10 / 10 mW`).

### 12.5. Токонесущая способность, $C_a$ и $C_g$

**Базовые токи** `It` — кабель с медной жилой, изоляция `PVC 70 °C`, две нагруженные жилы, температура `30 °C`; способы прокладки: `B` — в трубе в стене/на стене, `C` — открыто на стене или непосредственно на поверхности, `E` — в свободном воздухе или на перфорированном лотке. Значения — данные `table_row`, принадлежащие модулю (`mA`).

| `table_row` (мм²) | `csa_x10` | `It` метод `B` (mA) | `It` метод `C` (mA) | `It` метод `E` (mA) |
| :--- | :---: | ---: | ---: | ---: |
| `1.0` | `10` | `13500` | `15500` | `17000` |
| `1.5` | `15` | `17500` | `20000` | `22000` |
| `2.5` | `25` | `24000` | `27000` | `30000` |
| `4.0` | `40` | `32000` | `37000` | `40000` |
| `6.0` | `60` | `41000` | `47000` | `51000` |
| `10.0` | `100` | `57000` | `65000` | `70000` |
| `16.0` | `160` | `76000` | `87000` | `94000` |
| `25.0` | `250` | `101000` | `114000` | `119000` |
| `35.0` | `350` | `125000` | `141000` | `148000` |

```ts
export interface CccRow { table_id: 'CCC_PVC70_CU_2L'; table_row: string; csa_x10: CsaX10; base_ma: Record<RefMethod, number> }
export const CCC_PVC70_CU_2L: ReadonlyArray<CccRow> = [
  { table_id: 'CCC_PVC70_CU_2L', table_row: '1.0',  csa_x10: 10,  base_ma: { B: 13500,  C: 15500,  E: 17000  } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '1.5',  csa_x10: 15,  base_ma: { B: 17500,  C: 20000,  E: 22000  } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '2.5',  csa_x10: 25,  base_ma: { B: 24000,  C: 27000,  E: 30000  } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '4.0',  csa_x10: 40,  base_ma: { B: 32000,  C: 37000,  E: 40000  } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '6.0',  csa_x10: 60,  base_ma: { B: 41000,  C: 47000,  E: 51000  } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '10.0', csa_x10: 100, base_ma: { B: 57000,  C: 65000,  E: 70000  } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '16.0', csa_x10: 160, base_ma: { B: 76000,  C: 87000,  E: 94000  } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '25.0', csa_x10: 250, base_ma: { B: 101000, C: 114000, E: 119000 } },
  { table_id: 'CCC_PVC70_CU_2L', table_row: '35.0', csa_x10: 350, base_ma: { B: 125000, C: 141000, E: 148000 } },
];
```

**Температурный коэффициент $C_a$** (`bps`, опорная температура `30 °C`). Климат Кипра: расчётная температура среды `35 °C` для труб в стяжке пола (`FLOOR_RED`) и `40 °C` для потолочных пустот (`CEILING_BLUE`); перегретые кровельные пустоты задаются явно строкой `50 °C`.

| `ambient_c` | 30 | 35 | 40 | 45 | 50 | 55 | 60 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| $C_a$ (`bps`) | `10000` | `9400` | `8700` | `7900` | `7100` | `6100` | `5000` |

```ts
export const CA_PVC70: ReadonlyArray<{ table_id: 'CA_PVC70'; table_row: string; ambient_c: number; ca_bps: Bps10k }> = [
  { table_id: 'CA_PVC70', table_row: '30', ambient_c: 30, ca_bps: 10000 }, { table_id: 'CA_PVC70', table_row: '35', ambient_c: 35, ca_bps: 9400 },
  { table_id: 'CA_PVC70', table_row: '40', ambient_c: 40, ca_bps: 8700 },  { table_id: 'CA_PVC70', table_row: '45', ambient_c: 45, ca_bps: 7900 },
  { table_id: 'CA_PVC70', table_row: '50', ambient_c: 50, ca_bps: 7100 },  { table_id: 'CA_PVC70', table_row: '55', ambient_c: 55, ca_bps: 6100 },
  { table_id: 'CA_PVC70', table_row: '60', ambient_c: 60, ca_bps: 5000 },
];
export const CYPRUS_AMBIENT_C = { FLOOR_RED: 35, CEILING_BLUE: 40, ROOF_VOID: 50 } as const;
```

**Коэффициент группировки $C_g$** (`bps`) по числу нагруженных цепей $n$ в одной трубе / коробе (`ENCLOSED`) или на одном лотке (`TRAY_TOUCHING`, одна полка). Для $n$ между строками берётся значение следующей большей строки (консервативно).

| $n$ цепей | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 12 | 14 | 16 | 18 | 20 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `ENCLOSED` | `10000` | `8000` | `7000` | `6500` | `6000` | `5700` | `5400` | `5200` | `5000` | `4800` | `4500` | `4300` | `4100` | `3900` | `3800` |
| `TRAY_TOUCHING` | `10000` | `8800` | `8200` | `7700` | `7500` | `7300` | `7300` | `7200` | `7200` | `7000` | `7000` | `7000` | `7000` | `7000` | `7000` |

```ts
export interface CgRow { table_id: 'CG_ENCLOSED' | 'CG_TRAY_TOUCHING'; table_row: string; n_max: number; cg_bps: Bps10k }
export const CG_ENCLOSED: ReadonlyArray<CgRow> = [
  { table_id: 'CG_ENCLOSED', table_row: '1',  n_max: 1,  cg_bps: 10000 }, { table_id: 'CG_ENCLOSED', table_row: '2',  n_max: 2,  cg_bps: 8000 },
  { table_id: 'CG_ENCLOSED', table_row: '3',  n_max: 3,  cg_bps: 7000 },  { table_id: 'CG_ENCLOSED', table_row: '4',  n_max: 4,  cg_bps: 6500 },
  { table_id: 'CG_ENCLOSED', table_row: '5',  n_max: 5,  cg_bps: 6000 },  { table_id: 'CG_ENCLOSED', table_row: '6',  n_max: 6,  cg_bps: 5700 },
  { table_id: 'CG_ENCLOSED', table_row: '7',  n_max: 7,  cg_bps: 5400 },  { table_id: 'CG_ENCLOSED', table_row: '8',  n_max: 8,  cg_bps: 5200 },
  { table_id: 'CG_ENCLOSED', table_row: '9',  n_max: 9,  cg_bps: 5000 },  { table_id: 'CG_ENCLOSED', table_row: '10', n_max: 10, cg_bps: 4800 },
  { table_id: 'CG_ENCLOSED', table_row: '12', n_max: 12, cg_bps: 4500 },  { table_id: 'CG_ENCLOSED', table_row: '14', n_max: 14, cg_bps: 4300 },
  { table_id: 'CG_ENCLOSED', table_row: '16', n_max: 16, cg_bps: 4100 },  { table_id: 'CG_ENCLOSED', table_row: '18', n_max: 18, cg_bps: 3900 },
  { table_id: 'CG_ENCLOSED', table_row: '20', n_max: 20, cg_bps: 3800 },
];
export const CG_TRAY_TOUCHING: ReadonlyArray<CgRow> = [
  { table_id: 'CG_TRAY_TOUCHING', table_row: '1', n_max: 1, cg_bps: 10000 }, { table_id: 'CG_TRAY_TOUCHING', table_row: '2', n_max: 2, cg_bps: 8800 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '3', n_max: 3, cg_bps: 8200 },  { table_id: 'CG_TRAY_TOUCHING', table_row: '4', n_max: 4, cg_bps: 7700 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '5', n_max: 5, cg_bps: 7500 },  { table_id: 'CG_TRAY_TOUCHING', table_row: '6', n_max: 6, cg_bps: 7300 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '8', n_max: 8, cg_bps: 7200 },  { table_id: 'CG_TRAY_TOUCHING', table_row: '9', n_max: 9, cg_bps: 7200 },
  { table_id: 'CG_TRAY_TOUCHING', table_row: '20', n_max: 20, cg_bps: 7000 },
];
export function cgFor(kind: 'ENCLOSED' | 'TRAY_TOUCHING', n: number): Bps10k | null {
  const rows = kind === 'ENCLOSED' ? CG_ENCLOSED : CG_TRAY_TOUCHING;
  const row = rows.find(r => n <= r.n_max);
  return row ? row.cg_bps : null;                      // null -> CG_OUT_OF_TABLE
}
```

Правила подсчёта $n$: считается число различных `db_way_id` класса `LV_POWER` с током в носителе; кольцо `32A Ring Final Circuit` — одна цепь; цепи `SELV_ELV` не считаются; цепь, проходящая несколько носителей, получает минимальный $C_g$ среди них.

### 12.6. Проверка $I_z$ и кольцевых цепей

$$I_z = \left\lfloor \frac{I_{t,mA} \cdot C_{a,bps} \cdot C_{g,bps}}{10^{8}} \right\rfloor\ \ [\text{mA}],\qquad I_z \ge I_n \cdot 1000$$

Для `32A Ring Final Circuit` (два параллельных пути) требование смягчено: $I_z \ge I_n \cdot 1000 \cdot 6700 / 10000$ (`RING_MIN_IZ_BPS = 6700`, для `In = 32 A` это `21440 mA`).

```ts
export const RING_MIN_IZ_BPS = 6700 as const;
export function izMa(csa: CsaX10, m: RefMethod, caBps: Bps10k, cgBps: Bps10k): number {
  const base = CCC_PVC70_CU_2L.find(r => r.csa_x10 === csa)!.base_ma[m];
  return Number((BigInt(base) * BigInt(caBps) * BigInt(cgBps)) / 100_000_000n);
}
export function izRequiredMa(inA: number, topology: 'RADIAL' | 'RING_FINAL'): number {
  return topology === 'RING_FINAL' ? divFloor(inA * 1000 * RING_MIN_IZ_BPS, 10000) : inA * 1000;
}
```

### 12.7. Заполнение труб, повороты, объём коробок

**Геометрический предел заполнения.** Сумма площадей наружных сечений жил не выше доли внутреннего сечения трубы: `4000 bps` для трёх и более жил и `4500 bps` для прямого участка длиной до `3000 mm` без поворотов. Диаметры трубы `Ø16 / 20 / 25 / 32`.

$$\text{fill}_{bps} = \left\lfloor \frac{\sum_i A_i \cdot 10000}{A_{inner}} \right\rfloor,\qquad A = \left\lfloor \frac{d_{cmm}^{2} \cdot 7854}{10000} \right\rfloor\ [e4mm2]$$

**Метод факторов кабеля** (`cable factor method`): $\sum F_{cable} \le F_{conduit}$ для прямых участков; факторы труб для прямых участков, укладываемых вместе с поворотами, уменьшаются коэффициентом строки `bends_factor_bps`.

```ts
export type ConduitMaterial = 'FLEX_CORRUGATED' | 'RIGID_PVC';
export type ConduitDiameterMm = 16 | 20 | 25 | 32;
export interface CableGeomRow { table_id: 'CABLE_GEOM_PVC_SINGLE'; table_row: string; csa_x10: CsaX10; outer_cmm: number; cable_factor: number }
export const CABLE_GEOM_PVC_SINGLE: ReadonlyArray<CableGeomRow> = [
  { table_id: 'CABLE_GEOM_PVC_SINGLE', table_row: '1.0',  csa_x10: 10,  outer_cmm: 280,  cable_factor: 16  },
  { table_id: 'CABLE_GEOM_PVC_SINGLE', table_row: '1.5',  csa_x10: 15,  outer_cmm: 300,  cable_factor: 22  },
  { table_id: 'CABLE_GEOM_PVC_SINGLE', table_row: '2.5',  csa_x10: 25,  outer_cmm: 390,  cable_factor: 30  },
  { table_id: 'CABLE_GEOM_PVC_SINGLE', table_row: '4.0',  csa_x10: 40,  outer_cmm: 450,  cable_factor: 43  },
  { table_id: 'CABLE_GEOM_PVC_SINGLE', table_row: '6.0',  csa_x10: 60,  outer_cmm: 520,  cable_factor: 58  },
  { table_id: 'CABLE_GEOM_PVC_SINGLE', table_row: '10.0', csa_x10: 100, outer_cmm: 670,  cable_factor: 105 },
  { table_id: 'CABLE_GEOM_PVC_SINGLE', table_row: '16.0', csa_x10: 160, outer_cmm: 790,  cable_factor: 145 },
  { table_id: 'CABLE_GEOM_PVC_SINGLE', table_row: '25.0', csa_x10: 250, outer_cmm: 970,  cable_factor: 217 },
  { table_id: 'CABLE_GEOM_PVC_SINGLE', table_row: '35.0', csa_x10: 350, outer_cmm: 1090, cable_factor: 280 },
];
export interface ConduitGeomRow { table_id: 'CONDUIT_GEOM'; table_row: string; diameter_mm: ConduitDiameterMm;
  inner_cmm: Record<ConduitMaterial, number>; conduit_factor_straight: number }
export const CONDUIT_GEOM: ReadonlyArray<ConduitGeomRow> = [
  { table_id: 'CONDUIT_GEOM', table_row: 'D16', diameter_mm: 16, inner_cmm: { FLEX_CORRUGATED: 1070, RIGID_PVC: 1360 }, conduit_factor_straight: 290  },
  { table_id: 'CONDUIT_GEOM', table_row: 'D20', diameter_mm: 20, inner_cmm: { FLEX_CORRUGATED: 1420, RIGID_PVC: 1740 }, conduit_factor_straight: 460  },
  { table_id: 'CONDUIT_GEOM', table_row: 'D25', diameter_mm: 25, inner_cmm: { FLEX_CORRUGATED: 1860, RIGID_PVC: 2260 }, conduit_factor_straight: 800  },
  { table_id: 'CONDUIT_GEOM', table_row: 'D32', diameter_mm: 32, inner_cmm: { FLEX_CORRUGATED: 2440, RIGID_PVC: 2940 }, conduit_factor_straight: 1400 },
];
export const BENDS_FACTOR_BPS: Readonly<Record<0 | 1 | 2, Bps10k>> = { 0: 10000, 1: 8500, 2: 7000 };   // для >2 поворотов — алерт
export const FILL_LIMIT_BPS = { DEFAULT: 4000, STRAIGHT_SHORT: 4500 } as const;
export const STRAIGHT_SHORT_MAX_MM = 3000 as const;
export const LONG_RUN_MM = 10000 as const;
export const MAX_BENDS_90_WITHOUT_PULL_BOX = 2 as const;

export const areaE4Mm2 = (dCmm: number): number => divFloor(dCmm * dCmm * 7854, 10000);
export const fillBps = (sumAreaE4: number, innerCmm: number): number => divFloor(sumAreaE4 * 10000, areaE4Mm2(innerCmm));
```

**Повороты.** Более двух поворотов `90°` на участке длиннее `LONG_RUN_MM` (`10000 mm`) без протяжной коробки → `CONDUIT_MAX_BENDS_EXCEEDED`. Два поворота `45°` считаются за один `90°`; перегиб `180°` — за два.

**Объём коробок для `EXT_RING_10MM`** (`mm³`, принадлежит модулю): площадь внутреннего пространства поста — `70 x 70 mm = 4900 mm²`; глубина `38 + 10 = 48 mm`, каждое кольцо `EXT_RING_10MM` добавляет `10 mm` (`58 / 68 mm`).

| Ключ | `volume_mm3` | | Ключ | `volume_mm3` |
| :--- | ---: | :--- | :--- | ---: |
| `CONDUCTOR_10` (`1.0 mm²`) | `18000` | | `MODULAR_MECHANISM` | `25000` |
| `CONDUCTOR_15` (`1.5 mm²`) | `22000` | | `PUSH_MECHANISM` | `25000` |
| `CONDUCTOR_25` (`2.5 mm²`) | `30000` | | `DIMMER_MECHANISM` | `40000` |
| `CONDUCTOR_40` (`4.0 mm²`) | `42000` | | `SHELLY_PLUS_1PM` | `55000` |
| `CONDUCTOR_60` (`6.0 mm²`) | `56000` | | `SHELLY_PLUS_2PM`, `SHELLY_DIMMER_2` | `70000` |
| `WAGO_221_3W` | `14000` | | `WAGO_221_5W` | `20000` |

```ts
export const BOX_GEOM = { INNER_AREA_MM2_PER_GANG: 4900, BASE_SHELL_MM: 38, MODULAR_INSERT_MM: 10, RING_MM: 10, MAX_RINGS: 2,
                          SMART_MODULE_MIN_RINGS: 1, ENTRY_PITCH_MM: 22, ENTRY_EDGE_MARGIN_MM: 10 } as const;
export const effectiveDepthMm = (rings: 0 | 1 | 2): number => 38 + 10 + 10 * rings;        // 48 / 58 / 68
export const boxCapacityMm3 = (gangs: number, rings: 0 | 1 | 2): number => gangs * BOX_GEOM.INNER_AREA_MM2_PER_GANG * effectiveDepthMm(rings);
export const collectorEntriesCapacity = (sidesMm: [number, number, number, number]): number =>
  sidesMm.reduce((s, side) => s + divFloor(Math.max(0, side - 2 * BOX_GEOM.ENTRY_EDGE_MARGIN_MM), BOX_GEOM.ENTRY_PITCH_MM), 0);
```

**Шины и изоляторы** (константы, используемые решателем):

```ts
export const BUS_LIMITS = {
  DALI: { MAX_DEVICES: 64, MAX_CURRENT_MA: 250, MAX_DROP_MV: 2000, MAX_LEN_MM_BY_CSA: { 10: 200000, 15: 300000 } },
  KNX:  { MAX_DEVICES: 64, PSU_TO_DEVICE_MM: 350000, DEVICE_TO_DEVICE_MM: 700000, SEGMENT_TOTAL_MM: 1000000 },
} as const;
export const LED_FEED_LIMIT_MM = { 12: 3000, 24: 5000, 48: 10000 } as const;        // выше — двусторонняя запитка
export const LED_DRIVER_RATINGS_W = [35, 60, 100, 150, 200, 240, 320] as const;
export const ISOLATOR_SELECTION = { FCU_3A_MAX_W: 690, FCU_13A_MAX_W: 2990, DP_20A_MAX_MA: 20000, DP_32A_MAX_MA: 32000 } as const;
export const SPARE_WAYS_BPS = 2000 as const;
```

### 12.8. Хвосты, запасы и длины (ссылка на раздел 1)

Формулы длин ($L_{raw}$, $L_{eng}$, $L_{bom}$ — целые `mm`, `l_bom_mm`) определены в разделе 1. Типизированные значения читаются из `rules_snapshot` `[CTR-08]` (ключи `tail_lengths_m` и `waste_factors_bps`, в решателе — в `mm` и `bps`); модуль хранит только посевные значения для тестов и начальной миграции `Rules Engine`.

```ts
export interface LengthFormulaConfig {
  tailDbMm: number;               // 1500 : DB
  tailLedCabinetMm: number;       // 500  : шкаф LED-драйверов
  tailBoxMm: number;              // 300  : подрозетник / изолятор
  tailFixtureMm: number;          // 400  : светильник / мотор / лента
  engineeringLengthFactorBps: bigint;   // 10500 : L_eng = L_raw * 10500 / 10000 (без округления до бухт)
  bomCableWasteFactorBps: bigint;       // 11200 : L_bom кабеля
  bomConduitWasteFactorBps: bigint;     // 11000 : L_bom труб
  coilLengthMm: number;                 // 100000 : бухта 100 m, CEIL
}
export const LENGTH_FORMULA_SEED: LengthFormulaConfig = {
  tailDbMm: 1500, tailLedCabinetMm: 500, tailBoxMm: 300, tailFixtureMm: 400,
  engineeringLengthFactorBps: 10500n, bomCableWasteFactorBps: 11200n, bomConduitWasteFactorBps: 11000n, coilLengthMm: 100000,
};
export const lEngMm  = (lRawMm: number, f: LengthFormulaConfig): number => Number(divCeilBig(BigInt(lRawMm) * f.engineeringLengthFactorBps, 10000n));
export const lBomCableMm   = (lRawMm: number, f: LengthFormulaConfig): number => Number(divCeilBig(BigInt(lRawMm) * f.bomCableWasteFactorBps, 10000n));
export const lBomConduitMm = (lMm: number, f: LengthFormulaConfig): number => Number(divCeilBig(BigInt(lMm) * f.bomConduitWasteFactorBps, 10000n));
export const coils = (totalMm: number, f: LengthFormulaConfig): number => divCeil(totalMm, f.coilLengthMm);
```

### 12.9. Заземление `TT` (правила проверки)

Базовая схема объектов Кипра — `TT_CYPRUS_EAC`: электрод заземления с сопротивлением $R_A$, вводное селективное `RCD` (`100 / 300 / 500 mA`, задержка `100` или `1000 ms`), `SPD 3+1` через защитный `MCB 4P 40 A / 63 A`, розеточные цепи — `RCBO 30 mA Class A (Inst)`. Модуль даёт проверочные величины, а не проектирует электрод.

| Правило | Формула / значение | Тип в модуле |
| :--- | :--- | :--- |
| Условие касательного напряжения `TT` | $R_A \cdot I_{\Delta n} \le 50\ \text{V}$ | `ttMaxRaMilliohm(idnMa) = divFloor(50_000_000, idnMa)` в `mΩ` |
| Предельное $R_A$ для `100 mA` / `300 mA` / `500 mA` | `500 Ω` / `166 Ω` / `100 Ω` | таблица `TT_RA_MAX` |
| `SPD` в `TT` | схема `3+1`, `connection = '3+1'` обязательна | валидатор `DistributionBoard.spdSpec` |
| Цепи розеток | `RCBO 30 mA`, класс `A_INST` | валидатор `DbCircuitWay.protection` |
| Системы `TN_C_S`, `TN_S` | допустимы по выбору проекта; `SPD` — `3+1` или `4+0` | `EarthingSystem` |

```ts
export const TT_RA_MAX_MILLIOHM: Readonly<Record<100 | 300 | 500, number>> = { 100: 500000, 300: 166666, 500: 100000 };
```

### 12.10. Контракт карточки `Explain Calculation`

`Explain Calculation` — детерминированная расшифровка расчёта каждой цепи: упорядоченные шаги, снимок входа, ссылки на строки таблиц, строка формулы, результат с единицами и вердикт. Карточка генерируется решателем и сохраняется в `graph_solves.outputs.explain_index`; открывается из `DIRECTOR_VIEW` и `ENGINEERING_VIEW`. Текст карточки не генерируется ИИ `[INV-06]`.

```ts
export type ExplainSubject = 'DB_WAY' | 'LED_STRIP_ZONE' | 'BUS_SEGMENT' | 'CONDUIT_EDGE' | 'BOX';
export type ExplainStepKey =
  | 'LENGTH_ENG' | 'DESIGN_CURRENT' | 'AMBIENT_CA' | 'GROUPING_CG' | 'BASE_CURRENT_IT' | 'IZ_CHECK'
  | 'VOLTAGE_DROP_AC' | 'VOLTAGE_DROP_DC' | 'CONDUIT_FILL' | 'BENDS' | 'BOX_VOLUME' | 'LED_HEADROOM' | 'BUS_LIMITS';

export interface TableRowRef { table_id: string; table_row: string; module_version: string; column?: string }
export interface ExplainQuantity { value: number; unit: 'mm' | 'mA' | 'mV' | 'mW' | 'W' | 'bps' | 'e4mm2' | 'csa_x10' | 'count' | 'mm3'; scale: number }

export interface ExplainInput { name: string; q: ExplainQuantity; source: 'PLAN' | 'RULES' | 'TABLE' | 'DERIVED'; ref?: TableRowRef; claim_id?: string }

export interface ExplainStep {
  ordinal: number;                         // 1..N, строго возрастающий
  key: ExplainStepKey;
  title_key: string;                       // ключ i18n (RU / EN)
  formula_tex: string;                     // LaTeX для экрана
  formula_string: string;                  // машинная строка, например 'ceil(18000*20000*28000/1e9)'
  inputs: ExplainInput[];
  table_refs: TableRowRef[];
  result: ExplainQuantity;
  limit?: ExplainQuantity;                 // предел или требование
  verdict: 'PASS' | 'FAIL' | 'INFO';
  alert_key?: string;                      // ссылка на реестр раздела 11.9
}

export interface ExplainCalculationCard {
  schema_version: 1;
  card_id: string;                         // 'XPL-' + base32(SHA-256(solve_id|subject|subject_id))
  project_id: string;
  solve_id: string;
  rules_version_id: string;
  module_version: string;                  // MODULE_VERSION
  module_hash: string;
  subject: { kind: ExplainSubject; id: string; label: string };
  input_snapshot_hash: string;             // SHA-256 канонического JSON всех ExplainInput карточки
  steps: ExplainStep[];                    // порядок фиксирован решателем
  overall: 'PASS' | 'WARN' | 'FAIL';
  effective_csa_x10?: number;
  upsize_history?: Array<{ iteration: number; from_csa_x10: number; to_csa_x10: number; trigger_step: ExplainStepKey }>;
}
```

Правила карточки: (1) шаги идут в порядке расчёта `LENGTH_ENG → DESIGN_CURRENT → AMBIENT_CA → GROUPING_CG → BASE_CURRENT_IT → IZ_CHECK → VOLTAGE_DROP_*`; (2) каждая величина имеет единицу и масштаб; (3) `input_snapshot_hash` совпадает при одинаковых входах — по нему кэшируется карточка; (4) `overall = FAIL`, если есть шаг `FAIL`; `WARN`, если есть шаг с предупреждением из реестра 11.9; (5) в `ENGINEERING_VIEW` карточка не содержит денежных полей — карточки содержат только физику.

### 12.11. Контракт просмотрщика справочных таблиц (`Reference Table Viewer`)

Просмотрщик — экран `Office Dense` (`DESIGN.md`) только для чтения: показывает таблицы модуля вместе с происхождением (`source_note`: «расчётная политика» или «табличная величина профиля `CY_BS7671`»), не воспроизводя текст книг стандарта.

```ts
export interface ReferenceTableDescriptor {
  table_id: string;                        // 'CCC_PVC70_CU_2L', 'CA_PVC70', 'CG_ENCLOSED', 'VD_AC_PER_AM', 'CONDUIT_GEOM', ...
  title_key: string;
  module_version: string;
  columns: Array<{ key: string; title_key: string; unit?: string; scale?: number; align: 'left' | 'right' }>;
  row_count: number;
  source_note: 'DESIGN_POLICY' | 'PROFILE_TABLE_VALUE';
}
export interface ReferenceTableViewer {
  listTables(): ReadonlyArray<ReferenceTableDescriptor>;
  getTable(tableId: string): { descriptor: ReferenceTableDescriptor; rows: ReadonlyArray<Record<string, string | number>> };
  resolve(ref: TableRowRef): { row: Record<string, string | number>; highlightKey: string } | null;
  search(query: string): ReadonlyArray<TableRowRef>;
}
```

Маршрут экрана `/ref/:table_id?row=:table_row&v=:module_version`; строка из `TableRowRef` в карточке `Explain Calculation` открывает таблицу с подсвеченной строкой. Правила: числа выровнены вправо с классом `.tabular-nums`; режим только для чтения; экспорт таблицы в файл отключён; версия модуля выводится в шапке; при несовпадении `module_version` карточки и текущего модуля экран показывает баннер «таблица версии X».

### 12.12. Сквозные примеры расчёта

**Пример 1. `20A Radial`, `2.5 mm²`, `L_raw = 26666 mm`, `Ib = 20 A`, метод `C`, гофра в стяжке пола (`FLOOR_RED`, `35 °C`), 2 цепи в трубе.**

| № | Шаг | Формула | Результат | Вердикт |
| :---: | :--- | :--- | :--- | :---: |
| 1 | `LENGTH_ENG` | `ceil(26666 * 10500 / 10000)` | `28000 mm` | — |
| 2 | `AMBIENT_CA` | `CA_PVC70 / '35'` (пол `FLOOR_RED`) | `9400 bps` | — |
| 3 | `GROUPING_CG` | `CG_ENCLOSED / '2'` | `8000 bps` | — |
| 4 | `BASE_CURRENT_IT` | `CCC_PVC70_CU_2L / '2.5' / C` | `27000 mA` | — |
| 5 | `IZ_CHECK` | `floor(27000 * 9400 * 8000 / 10^8)` | `20304 mA >= 20000 mA` | `PASS` |
| 6 | `VOLTAGE_DROP_AC` | `ceil(18000 * 20000 * 28000 / 10^9)` | `10080 mV` | `PASS` |
| 7 | предел | `limitMv(230000, 500)` | `11500 mV` | `PASS` (`438 bps`) |

**Пример 2. `32A Ring Final Circuit`, `2.5 mm²`, `Ring Length = 64 m`, `Ib = 24 A`, метод `C`, `35 °C`, 2 цепи в одной трубе.**

| № | Шаг | Формула | Результат | Вердикт |
| :---: | :--- | :--- | :--- | :---: |
| 1 | `IZ_CHECK`, `2.5 mm²` | `floor(27000 * 9400 * 8000 / 10^8)`; требование `32000 * 6700 / 10000 = 21440` | `20304 mA < 21440 mA` | `FAIL` -> `CSA_UPSIZED` |
| 2 | `IZ_CHECK`, `4.0 mm²` | `floor(37000 * 9400 * 8000 / 10^8)` | `27824 mA >= 21440 mA` | `PASS` |
| 3 | `VOLTAGE_DROP_AC`, `4.0 mm²` | `dropRingMv`: `ceil(11000 * 12000 * 32000 / 10^9)` | `4224 mV` | `PASS` |
| 4 | предел | `limitMv(230000, 500)` | `11500 mV` | `PASS` |

Итог: `effective_csa_x10 = 40`, `upsize_history = [{ iteration: 1, from: 25, to: 40, trigger_step: 'IZ_CHECK' }]`. Для `2.5 mm²` падение было бы `6912 mV` (проходит), поэтому сечение определяет $I_z$, а не падение.

**Пример 3. LED `DC`: `24 V`, зона `4.8 m` ленты `14.4 W/m`, кабель драйвер → лента `L_eng = 18000 mm`.**

| № | Шаг | Формула | Результат | Вердикт |
| :---: | :--- | :--- | :--- | :---: |
| 1 | мощность ленты | `ceil(4800 * 144 / 10)` | `69120 mW` | — |
| 2 | `LED_HEADROOM` | `69120 * (10000 + 2500) / 10000 = 86400 mW` -> ряд `[35,60,100,...]` | драйвер `100 W` | `PASS` |
| 3 | ток DC | `ceil(69120 / 24)` | `2880 mA` | — |
| 4 | `VOLTAGE_DROP_DC`, `1.5 mm²` | `ceil(2*18000*2880*20630*10 / (10^9*15))` | `1426 mV` (`594 bps`) | `FAIL` |
| 5 | `VOLTAGE_DROP_DC`, `2.5 mm²` | то же, `S_x10 = 25` | `856 mV` (`356 bps`) | выше цели `300 bps` |
| 6 | `VOLTAGE_DROP_DC`, `4.0 mm²` | то же, `S_x10 = 40` | `535 mV` (`222 bps`) | `PASS` |
| 7 | длина куска ленты | `4800 mm <= LED_FEED_LIMIT_MM[24] = 5000` | одна точка запитки | `PASS` |

Итог: выбрано `4.0 mm²` (`2 x 4.0 mm²`), `band = 'TARGET'`. Для кабеля `L_eng = 6000 mm` проходит `1.5 mm²` (`476 mV`, `198 bps`).

## 13. Полный набор очищенных TypeScript-интерфейсов

Раздел — единственный дом доменных типов `Node 1` (`@dos-cgm/engine` и `@dos-cgm/snapshots`). Правила типов:

1. **Деньги и доли.** Все поля `*Cents` и `*Bps` — `bigint` (Zod `z.bigint()`); при передаче через `JSON` кодируются десятичной строкой. Тип `number` допустим только для инженерной геометрии (`mm`, `m`, пиксели плана), мощности в `W`, токов в `mA`, нормативных целых величин и счётчиков. Физические коэффициенты решателя — целые `number` в масштабе `bps` (тип `Bps10k`, раздел 12).
2. **Единицы геометрии.** Интерфейсы хранят метры в полях с суффиксом `M` и миллиметры в полях `Mm`; на границе решателя метры переводятся в целые `mm`: `mm = Math.round(m * 1000)`. В БД все длины и высоты хранятся целыми `mm` (`z_top_m` -> колонка `z_top_mm`, `z_center_m` -> `z_center_mm`, `external_tail_m` -> `external_tail_mm`, `vertical_length_m` -> `vertical_length_mm`).
3. **Единственная фаза проекта.** Поле фазы проекта отсутствует: каждый проект — полная графовая смета по откалиброванному PDF-плану.
4. **Нормы** — `*Tenths` (`norm_minutes_tenths`), целое `number`; `60 min = 600 tenths`.
5. Идентификаторы — `uuid` (`string`), порядок вычисляется `public.gen_uuid_v7()`; удобочитаемые коды (`DB-MAIN`) лежат в отдельном поле `code`.

| Поле / тип | Единица / форма | Колонка БД |
| :--- | :--- | :--- |
| `tailDbMm`, `tailLedCabinetMm`, `tailBoxMm`, `tailFixtureMm` | `mm` | `rules_snapshot.tail_lengths_mm` |
| `engineeringLengthFactorBps`, `bomCableWasteFactorBps`, `bomConduitWasteFactorBps` | `bigint` `bps` | `rules_snapshot.waste_factors_bps` |
| `headroomBps` | `bigint`, `2500n` | `led_drivers.headroom_bps` |
| `wattsPerMeterX10` | `48 / 96 / 144 / 192 / 240` | `led_strip_zones.watts_per_meter_x10` |
| `selectedDcCsaX10` | `15 / 25 / 40` | `led_strip_zones.selected_dc_csa_x10` |
| `computedDcDropMv` | `mV` | `led_strip_zones.computed_dc_drop_mv` |
| `computedTotalStripMw` | `mW` | `led_drivers.computed_total_strip_mw` |
| `fillRatioBps` | `bigint` `bps` | `conduit_edges.fill_ratio_bps` |
| `engineeringLengthMm`, `bomLengthMm` | `mm` | `conduit_edges.engineering_length_mm`, `bom_length_mm` |

### 13.1. Словарные типы и перечисления

```ts
// @contract [CTR-01]
export type InstallationStage =
  | 'STAGE_1_BOXES' | 'STAGE_2_CONTAINMENT' | 'STAGE_3_CABLING'
  | 'STAGE_4_DB_ENCLOSURES' | 'STAGE_5_SECOND_FIX' | 'STAGE_6_TESTING_EAC';

export type CostClass = 'MATERIAL_SUPPLY' | 'FIELD_LABOR' | 'ENGINEERING_SERVICE';
export type CancellationStatus = 'ACTIVE' | 'CANCELLED_PRE_START' | 'ABANDONED_IN_PLACE';
export type ConductorDisposition = 'ACTIVE_CONDUCTOR' | 'PURGED_UNPULLED' | 'RETAINED_DEAD_ISOLATED';

export type EarthingSystem = 'TT_CYPRUS_EAC' | 'TN_C_S' | 'TN_S';
export type ElvTopologyPolicy = 'RESIDENTIAL_FLEX' | 'COMMERCIAL_STAR_STRUCTURED';
export type PlanColorMode = 'BY_SYSTEM' | 'BY_HEIGHT_TOP_Z' | 'BY_DB_CIRCUIT';

// Единый стандарт высот: прямоугольные коробки, посты, щиты — по верхнему краю от чистого пола
export type BackboxHeightDatum = 'TOP_OF_BOX_FFL';
// Круглые отверстия Openings & BWIC — по оси центра трубы, штамп CL
export type OpeningHeightDatum = 'CENTER_AXIS_FFL';
export const OPENING_STAMP = 'CL' as const;

// Пять поясов Z (токены --z-band-1-floor .. --z-band-5-ceiling), мм от FFL
export type ZBand = 1 | 2 | 3 | 4 | 5;     // 0–450, 500–850, 900–1250, 1350–1750, 1800+

export type DomainKey =
  | 'BUILDING_BACKBONE' | 'LIGHTING_SHADING' | 'POWER_MECHANICAL' | 'SMART_BUS' | 'ELV_NETWORK' | 'ESTIMATE_OUTPUT';

// Вкладки шести доменов (подвкладки), пригодные для эмиссии заявок
export type ClaimTabKey =
  | 'FLOORS_SCALE' | 'INTER_FLOOR_RISERS' | 'OPENINGS_BWIC' | 'CABLE_TRAYS_TRUNKING' | 'DB_BOARDS_ETEK_EAC'
  | 'LIGHTING_SWITCHES' | 'LED_DRIVERS' | 'STAIRCASE_LIGHTING' | 'BLINDS_SHUTTERS'
  | 'SOCKETS_DEDICATED_POWER' | 'HVAC_BOILERS_UFH'
  | 'SMART_RELAYS_SHELLY' | 'DALI_BUS' | 'KNX_BUS' | 'HYBRID_LOCAL_ENCLOSURE'
  | 'IT_WIFI' | 'CCTV_ACCESS' | 'COAX_TV';
export type OutputTabKey = 'COMPILED_BOM_7_POCKETS' | 'CLIENT_FIELD_SHEETS';
export type DomainTabKey = ClaimTabKey | OutputTabKey;                      // SystemTab в шести доменах

export const DOMAIN_TABS: Readonly<Record<DomainKey, ReadonlyArray<DomainTabKey>>> = {
  BUILDING_BACKBONE: ['FLOORS_SCALE', 'INTER_FLOOR_RISERS', 'OPENINGS_BWIC', 'CABLE_TRAYS_TRUNKING', 'DB_BOARDS_ETEK_EAC'],
  LIGHTING_SHADING:  ['LIGHTING_SWITCHES', 'LED_DRIVERS', 'STAIRCASE_LIGHTING', 'BLINDS_SHUTTERS'],
  POWER_MECHANICAL:  ['SOCKETS_DEDICATED_POWER', 'HVAC_BOILERS_UFH'],
  SMART_BUS:         ['SMART_RELAYS_SHELLY', 'DALI_BUS', 'KNX_BUS', 'HYBRID_LOCAL_ENCLOSURE'],
  ELV_NETWORK:       ['IT_WIFI', 'CCTV_ACCESS', 'COAX_TV'],
  ESTIMATE_OUTPUT:   ['COMPILED_BOM_7_POCKETS', 'CLIENT_FIELD_SHEETS'],
};

export type ConduitLayer = 'FLOOR_RED' | 'CEILING_BLUE';                   // красная гофра — пол/стяжка, синяя — потолок
export type ConduitMaterial = 'FLEX_CORRUGATED' | 'RIGID_PVC';
export type ConduitCategory =
  | 'POWER_230V' | 'LED_DC_LOW_VOLT' | 'ELV_DATA' | 'SELV_KNX' | 'DALI_BUS' | 'AC_PANEL_DEDICATED' | 'UFH_SENSOR';
export type CableClass = 'LV_POWER' | 'SELV_ELV';                          // Band II / Band I

export type SwitchingProfile =
  | 'CLASSIC_1W_2W_INT' | 'PUSH_DIN_RELAY' | 'PUSH_BOX_SMART_MODULE' | 'BUS_KNX_DALI';

export type ShadingProfile =
  | 'BACKBOX_RELAY_SWITCH' | 'MOTOR_RELAY_NO_SWITCH' | 'DB_DIN_RELAY_SWITCH'
  | 'DB_DIN_RELAY_NO_SWITCH' | 'RF_SMART_MOTOR';

export type CsaMm2 = 1.0 | 1.5 | 2.5 | 4.0 | 6.0 | 10.0 | 16.0 | 25.0 | 35.0;   // метка сечения; расчёт — csa_x10
export type WireRole =
  | 'PERM_LIVE' | 'NEUTRAL' | 'CPC_EARTH' | 'SWITCHED_LIVE' | 'STRAPPER_2W'
  | 'PUSH_SIGNAL' | 'MOTOR_DIR' | 'LED_DC_FEED' | 'BUS_PAIR';
export type BsColor =
  | 'BROWN' | 'BLACK_SLEEVED_BROWN' | 'GREY_SLEEVED_BROWN' | 'BLUE' | 'GREEN_YELLOW' | 'DC_RED_BLACK';
export type PullStatus = 'PLANNED' | 'PULLED' | 'VERIFIED';
```

Профили `SwitchingProfile` и `ShadingProfile` — детерминированные схемы обвязки (раскладка жил и состав BOM описаны в доменных разделах этого документа). Тип `SystemTab` — алиас `DomainTabKey` (`export type SystemTab = DomainTabKey;`): подвкладки шести доменов; сводный вид `ALL_CONDUITS` — режим холста, а не вкладка.

### 13.2. Конфигурация проекта, группа проектов и этаж

```ts
// @contract [CTR-01]
export type SigningStatus = 'OPEN' | 'QUOTE_APPROVED' | 'SIGNED' | 'SIGNING_LOCKED' | 'CONTRACT_VOID' | 'ARCHIVED';
export type QuoteVersionStatus = 'DRAFT' | 'SENT' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'SUPERSEDED';

export interface ProjectGroup {
  id: string;
  organizationId: string;
  name: string;                            // например 'Villa A — альтернативы'
  memberProjectIds: string[];              // проекты с общим project_group_id
  signedProjectId: string | null;          // не более одного подписанного проекта в группе
  createdAt: string;
}

export interface LengthFormulaConfig {     // зеркало раздела 12.8
  tailDbMm: number; tailLedCabinetMm: number; tailBoxMm: number; tailFixtureMm: number;
  engineeringLengthFactorBps: bigint; bomCableWasteFactorBps: bigint; bomConduitWasteFactorBps: bigint;
  coilLengthMm: number;
}

export interface ProjectElectricalConfig {
  projectId: string;
  projectGroupId: string | null;           // Clone Project: общий идентификатор группы альтернатив
  signingStatus: SigningStatus;
  lockedFromStatus: SigningStatus | null;  // заполнен только при signingStatus = 'SIGNING_LOCKED'
  standDownStatus: ProjectStandDownStatus; // предохранитель P0 <-> P1 ('NORMAL_OPS' по умолчанию)
  standDownReason: string | null;
  standDownOverrideUntil: string | null;
  standDownOverriddenBy: string | null;
  rulesVersionId: string;
  earthingSystem: EarthingSystem;          // по умолчанию 'TT_CYPRUS_EAC'
  elvTopologyPolicy: ElvTopologyPolicy;    // гибкий каскад по этажам (дом) или звезда в серверную (офис)
  backboxHeightDatum: BackboxHeightDatum;  // всегда 'TOP_OF_BOX_FFL'
  openingHeightDatum: OpeningHeightDatum;  // всегда 'CENTER_AXIS_FFL'
  planColorMode: PlanColorMode;
  lengthFormula: LengthFormulaConfig;      // значения активирует Rules Engine (rules_snapshot)
  standardTopHeightsM: {
    socketTopDefaultM: number;             // верх нижних розеток от FFL (например 0.35 / 0.30)
    switchTopDefaultM: number;             // верх выключателей от FFL (например 1.00 / 0.90)
  };
  boards: DistributionBoard[];
  netHubs: NetworkHub[];
  floors: FloorPlan[];
  risers: RiserSpec[];
  claimsSchemaVersion: 1;
}

export interface FloorPlan {
  id: string;
  floorIndex: number;                      // -1..N
  name: string;
  pdfPageRef: number;
  rasterDpi: 150 | 300;                    // 150 — обзор, 300 — точные вырезки (PyMuPDF)
  scalePxPerMeter: number;                 // результат калибровки по двум точкам
  scaleCalibration: { p1Px: { xPx: number; yPx: number }; p2Px: { xPx: number; yPx: number }; knownDistanceMm: number };
  defaultCeilingHeightM: number;
  externalTailM: number;                   // запас для наружных трасс за рамкой PDF (граничные пины)
  enabledModules: Array<'SMART_RELAY' | 'DALI' | 'KNX'>;
  rooms: RoomZone[];
  nodes: PlanNode[];
  conduits: ConduitEdge[];
  trays: TraySpec[];
  openings: OpeningSpec[];
}

export interface RoomZone {
  id: string;
  dictKey: string;
  wallType: 'MASONRY' | 'DRYWALL';
  ceilingType: 'PLASTER' | 'DRYWALL' | 'STRETCH';
  ceilingHeightM: number;
  centroidPos?: { xPx: number; yPx: number };
  elevationPdfPages: number[];             // ссылки на развёртки стен комнаты
  asBuiltPhotos: string[];
}
```

### 13.3. Узлы плана, коробки, трубы, жилы

```ts
// @contract [CTR-01]
export type PlanNodeKind =
  | 'SWITCH_POST' | 'LIGHT_GROUP' | 'LED_DRIVER_UNIT' | 'LED_STRIP_ZONE'
  | 'SOCKET_OUTLET' | 'LOCAL_ISOLATOR' | 'FIXED_APPLIANCE'
  | 'WC_EXTRACTOR_FAN' | 'SHUTTER_MOTOR' | 'AC_INDOOR'
  | 'AC_WALL_PANEL' | 'WALL_RECUPERATOR' | 'UFH_THERMOSTAT' | 'ELV_ENDPOINT'
  | 'LOCAL_ENCLOSURE' | 'STAIRCASE_UNIT' | 'UFH_MANIFOLD' | 'BUS_DEVICE' | 'NETWORK_HUB' | 'PULL_BOX' | 'DB_ANCHOR';

export type EmbeddedSmartModule = 'SHELLY_PLUS_2PM' | 'SHELLY_PLUS_1PM' | 'SHELLY_DIMMER_2';
export type GangMechanism = '1W' | '2W' | 'INT' | 'PUSH_NO' | 'SHUTTER_UP_DN' | 'WC_FAN_PERM_LIVE';
export type IsolatorType = 'FCU_3A_SW' | 'FCU_13A_SW' | 'DP_20A' | 'DP_32A' | 'DP_45A';

// Модель глубины 38 + 10: базовая глубина 48 mm; кольца EXT_RING_10MM добавляются решателем (58 / 68 mm)
export interface BackboxSpec {
  boxId: string;
  baseShellMm: 38;
  modularInsertMm: 10;
  extRingsCount: 0 | 1 | 2;                // результат Pass 2, шаг S11
  effectiveDepthMm: 48 | 58 | 68;          // 38 + 10 + 10 * extRingsCount
  embeddedSmartModule?: EmbeddedSmartModule;
  fieldResolution?: 'ON_SITE';             // тонкие стены и встречные посты решаются на месте
  gangs: Array<{
    targetLoadId: string;                  // LIGHT_GROUP, LED_DRIVER_UNIT, SHUTTER_MOTOR, WC_EXTRACTOR_FAN
    mechanism: GangMechanism;
  }>;
}

export interface PlanNode {
  id: string;
  tab: ClaimTabKey;
  kind: PlanNodeKind;
  roomId: string;
  floorId: string;
  heightDatum: BackboxHeightDatum;
  // zTopM — для всех подрозетников, постов и настенных коробок СТРОГО верхний край от чистого пола (FFL)
  pos: { xPx: number; yPx: number; zTopM: number };
  externalTailM?: number;                  // граничный пин: наружная трасса за рамкой PDF
  dbId?: string;
  dbWayId?: string;
  powerDonorNodeId?: string;
  pointAssemblyId?: string;
  cancellationStatus: CancellationStatus;

  localIsolator?: {
    required: boolean;
    isolatorType: IsolatorType;
    hostNodeId: string;
  };

  backboxes?: BackboxSpec[];

  loadSpec?: {
    circuitLabel: string;
    fixtureSymbol: 'SPOT' | 'PENDANT' | 'TRACK' | 'WALL' | 'OUTDOOR' | 'FAN';
    pointCount: number;
    wattsTotal: number;
    isDimmable?: boolean;
    hasMotionSensor?: boolean;
    hasOverrunTimer?: boolean;
    switchingProfile?: SwitchingProfile;
    shadingProfile?: ShadingProfile;
  };

  ledDriverSpec?: LedDriverSpec;
  ledStripSpec?: LedStripZoneSpec;
  networkHubSpec?: NetworkHub;
}

export interface ComputedWire {
  tagCode: string;                         // 'L1', 'LP-FAN', 'N1', 'E', 'SL-12', '2W-16A', 'LED-18+'
  role: WireRole;
  dbWayId?: string;
  gaugeMm2: 1.0 | 1.5 | 2.5 | 4.0 | 6.0 | 10.0;
  bsColor: BsColor;
  cancellationStatus: CancellationStatus;  // ABANDONED_IN_PLACE исключает жилу из pull-list
  conductorDisposition: ConductorDisposition;  // разд. 2.4: PURGED_UNPULLED вне fill и Cg; RETAINED_DEAD_ISOLATED в fill, вне Cg
  transit?: boolean;                       // PASS_THROUGH на промежуточном этаже
  claimId?: string;
}

export interface ConduitEdge {
  id: string;
  layer: ConduitLayer;                     // 'FLOOR_RED' (низ) | 'CEILING_BLUE' (верх)
  conduitCategory: ConduitCategory;
  material: ConduitMaterial;
  diameterMm: 16 | 20 | 25 | 32;
  diameterLocked: boolean;                 // true: решатель не меняет диаметр (только алерт)
  parallelCount: number;                   // 1..4
  fromNodeId: string;
  toNodeId: string;
  polylinePx: Array<{ xPx: number; yPx: number }>;
  pullBoxNodeId?: string;
  bends90Count: number;
  engineeringLengthMm: number;             // L_eng
  bomLengthMm: number;                     // L_bom
  computedWires: ComputedWire[];
  fillRatioBps: bigint;
  validationAlerts: string[];              // alert_key из реестра раздела 11.9
  pullStatus: PullStatus;
  cancellationStatus: CancellationStatus;
}
```

### 13.4. Щиты `DB` и цепи

```ts
// @contract [CTR-01]
export interface DistributionBoard {
  id: string;
  code: string;                            // 'DB-MAIN', 'DB-GF', 'DB-1F', 'DB-ROOF', 'DB-G/UPS'
  name: string;
  floorId: string;
  heightDatum: BackboxHeightDatum;
  zTopM: number;                           // TOP_OF_BOX_FFL
  parentBoardId?: string;
  parentFeedWayLabel?: string;             // 'Way: 1.L1,L2,L3'
  supplyCableSpec?: string;                // '4Cx10mm2 SWA/XLPE90/Cu,LSZH CPC armour'
  phases: '1P' | '3P_TPN';
  incomerSpec: {
    device: 'ISOLATOR' | 'MCCB' | 'RCD_TIME_DELAYED';
    poles: 2 | 3 | 4;
    ratingAmps: 40 | 63 | 80 | 100 | 125 | 160 | 250;
    rcdSensitivityMa?: 100 | 300 | 500;
    rcdDelayMs?: 100 | 1000;
  };
  spdSpec?: {
    type: 'T1_T2' | 'T2' | 'T2_T3';
    connection: '3+1' | '4+0';             // '3+1' обязательно для TT Cyprus
    backupMcbAmps: 32 | 40 | 63;
  };
  nicheCheck: { widthMm: number; heightMm: number; depthMm: number; confirmedBy: string | null };   // ручной контроль габарита ниши
  ways: DbCircuitWay[];
  dinSmartModules: Array<{
    id: string;
    model: 'SHELLY_PRO_2PM' | 'SHELLY_PLUS_2PM_WITH_DIN_ADAPTER' | 'IMPULSE_RELAY' | 'CONTACTOR' | 'TIMER';
    requiresSeparateDinBracketSku: boolean;
  }>;
  savedPresetId?: string;                  // Copy-on-Insert: ссылка на источник пресета (только метка)
}

export interface DbCircuitWay {
  id: string;
  wayNumber: string;                       // '1.L1', '1.L2', '1.L3' (TPN) или '1', '2' (SPN)
  phase: 'L1' | 'L2' | 'L3' | '3P';
  phaseLocked: boolean;                    // ручная правка фазы пережимает автобаланс
  circuitCode: string;                     // 'S1', 'L1', 'P5', 'SPARE'
  description: string;
  isSpare: boolean;
  protection: {
    kind: 'RCBO_1P' | 'RCBO_4P' | 'MCB_PLUS_RCD' | 'MCB';
    curve: 'B' | 'C' | 'D';
    ratingAmps: 6 | 10 | 16 | 20 | 32 | 40 | 45 | 63;
    breakingCapacityKa: 6 | 10 | 16;
    rcdMa?: 30;
    rcdClass?: 'A_INST';
  };
  inlineControl?: 'CONTACTOR' | 'TIMER';
  cableSpec: {
    construction: 'SINGLES_CONDUIT_6491X' | 'FLAT_TWIN_E_LSZH' | 'SWA_XLPE_LSZH';
    liveMm2: 1.0 | 1.5 | 2.5 | 4.0 | 6.0 | 10.0 | 16.0 | 35.0;
    cpcMm2: 1.0 | 1.5 | 2.5 | 4.0 | 6.0 | 10.0 | 16.0;
    refMethod: 'B' | 'C' | 'E';
    topology: 'RADIAL' | 'RING_FINAL';
  };
  connectedLoadWatts: number;
  maxEngineeringLengthM: number;           // потолок L_eng для цепи, колонка max_engineering_length_mm
}
```

### 13.5. `LED Drivers`, зоны лент, лестничные узлы, сетевые хабы

Драйвер всегда на одном этаже со своей лентой: межэтажных `DC`-линий нет. Единая таблица `led_drivers` содержит оба вида: `STRIP_ZONE` и `STAIRCASE_UNIT`.

```ts
// @contract [CTR-01]
import { z } from 'zod';
export type LedDriverKind = 'STRIP_ZONE' | 'STAIRCASE_UNIT';
export type LedMountingZone = 'CENTRAL_PSU_CABINET' | 'LOCAL_SERVICE_HATCH' | 'FURNITURE_NICHE';
export type LedControlProtocol =
  | 'SWITCHED_230V' | 'PHASE_CUT_TRIAC' | 'DALI_DT6_DT8' | 'PWM_DC_CONTROLLER' | 'STAIR_CASCADE_SENSOR';

export interface LedDriverSpec {
  kind: LedDriverKind;
  floorId: string;                         // этаж драйвера = этаж ленты / нижний этаж Staircase Unit
  mountingZone: LedMountingZone;
  cabinetGroupId?: string;                 // группировка нескольких БП в один вентилируемый шкаф
  outputVoltageDc: 12 | 24 | 48;
  controlProtocol: LedControlProtocol;
  daliAddressesUsed?: number;              // 1 для DT6, 1..2 для DT8 (ручной учёт 64 адресов)
  headroomBps: bigint;                     // 2500n: запас +25 % на нагрев (климат Кипра)
  computedTotalStripMw: number;            // сумма мощностей лент, mW
  selectedDriverRatingWatts: 35 | 60 | 100 | 150 | 200 | 240 | 320;
  ipRating: 'IP20' | 'IP67';
  staircase?: StaircaseUnitSpec;           // присутствует только при kind = 'STAIRCASE_UNIT'
}

export interface StaircaseUnitSpec {
  anchorFloorId: string;                   // нижний (стартовый) этаж марша, без поштучных пинов ступеней
  stepCount: number;                       // 2..80 (StaircaseUnitSpecSchema, DDL)
  stepStripLengthMm: number;
  treadMm: number;
  riserMm: number;
  wattsPerMeterX10: 48 | 96 | 144 | 192 | 240;
  distribution: 'FLEX_D16_FAN' | 'TRUNKING_50X50_SPINE';
  flexDiameterMm: 16;                      // пучок Ø16 mm flex conduit к каждой ступени
  collectorBoxNodeId?: string;             // коллекторная коробка достаточной площади (вводов >= stepCount + 1)
  sensors: { lowerNodeId?: string; upperNodeId?: string };
  progress: { stepsFlexPulled: number; stepsStripInstalled: number };   // проекция из [CTR-05]
}

export const StaircaseUnitSpecSchema = z.object({  // валидация карточки Staircase Unit (разд. 5.3)
  anchorFloorId: z.string().uuid(),
  stepCount: z.number().int().min(2).max(80),
  stepStripLengthMm: z.number().int().positive(),
  treadMm: z.number().int().positive(),
  riserMm: z.number().int().positive(),
  wattsPerMeterX10: z.union([z.literal(48), z.literal(96), z.literal(144), z.literal(192), z.literal(240)]),
  distribution: z.enum(['FLEX_D16_FAN', 'TRUNKING_50X50_SPINE']),
  flexDiameterMm: z.literal(16),
  collectorBoxNodeId: z.string().uuid().optional(),
}).refine(s => s.distribution !== 'FLEX_D16_FAN' || s.collectorBoxNodeId !== undefined,
          { message: 'STAIR_COLLECTOR_AREA_INSUFFICIENT' });

export interface LedStripZoneSpec {
  circuitLabel: string;                    // '18в', '13', '4'
  driverNodeId: string;                    // питающий узел LED_DRIVER_UNIT
  floorId: string;
  stripLengthMm: number;
  wattsPerMeterX10: 48 | 96 | 144 | 192 | 240;
  voltageDc: 12 | 24 | 48;
  channelType: 'SINGLE_2C' | 'CCT_3C' | 'RGB_4C' | 'RGBW_5C';
  ipRating: 'IP20' | 'IP65' | 'IP67';
  profileType: 'RECESSED_ALU' | 'SURFACE_ALU' | 'CORNER_ALU' | 'SHADOW_GAP' | 'NONE_COVE';
  dcFeedPointsCount: number;               // >= 2 при длине куска выше LED_FEED_LIMIT_MM
  selectedDcCsaX10: 15 | 25 | 40;          // автоподбор по лимиту просадки DC
  computedDcDropMv: number;
}

export interface NetworkHub {
  id: string;
  floorId: string;                         // 1..N этажей
  role: 'ISP_ROUTER' | 'SWITCH' | 'POE_SWITCH' | 'SERVER_DATA_RACK' | 'IDF_PATCH_RACK' | 'NVR';
  pos: { xPx: number; yPx: number; zTopM: number };
  parentHubId?: string;
  spareUplinkCat6: boolean;
  patchPanelPorts?: 24 | 48;
  poeBudgetWatts?: number;
  powerDonorNodeId?: string;
}
```

### 13.6. Каталог, сборки, пресеты

Три сущности каталога: `catalog_item` (элементарная единица материала или работы с `sku_code` и `cost_class`), `point_assembly` (сборка точки из `assembly_components`), `containment_assembly` (погонная сборка лотка, короба, гофры с автодобором фасонины, крепежа, поворотов и перегородок). Цены — `bigint` `*Cents`.

```ts
// @contract [CTR-02]
export interface CatalogItem {
  id: string;
  organizationId: string;
  skuCode: string;                         // 'ESTIMATION_FEE_SKU' — только ENGINEERING_SERVICE
  name: string;
  costClass: CostClass;
  stage: InstallationStage | null;         // null допустим только для ENGINEERING_SERVICE
  workCategory: string;                    // категория изоляции 2. Motivation
  uom: 'PCS' | 'MM' | 'SET' | 'LOT';
  normMinutesTenths: number;               // 0 для MATERIAL_SUPPLY и ENGINEERING_SERVICE
  normMaturityStatus: NormMaturityStatus;  // 'SHADOW_RUN' (default) -> 'LIVE_VALIDATED' (DIRECTOR, prospectively)
  clientSupplied: boolean;                 // вариант SKU «поставка заказчика»: материал 0 центов
  warrantyClauseKey: string | null;        // оговорка о разграничении гарантии в PDF
  cancellationStatus: CancellationStatus;
  clientPriceCents: bigint;                // видно ролям с quote.price.client.read
  purchaseCostCents: bigint;               // видно ролям с quote.price.purchase.read
  isActive: boolean;
}

export interface AssemblyComponent {
  id: string;
  pointAssemblyId: string;
  catalogItemId: string;
  qty: number;                             // целое; для uom MM — миллиметры
  role: 'MATERIAL' | 'LABOR' | 'AUTO_FASTENER' | 'BOX' | 'MECHANISM' | 'FRAME';
  conditionKey: string | null;             // правило включения (например 'EMBEDDED_SMART_MODULE')
  countsAsModularGang: boolean;            // питает счётчик Total Modular Gangs / Accessories
  sortOrder: number;
}

export interface PointAssembly {
  id: string;
  code: string;
  name: string;
  tab: ClaimTabKey;
  nodeKind: PlanNodeKind;
  components: AssemblyComponent[];
  normMaturityStatus: NormMaturityStatus;
  cancellationStatus: CancellationStatus;
}

export interface ContainmentAssembly {
  id: string;
  code: string;
  kind: 'CABLE_TRAY' | 'TRUNKING' | 'FLEX_CONDUIT' | 'RIGID_CONDUIT';
  widthMm: number;
  heightMm: number;
  pieceLengthMm: number;
  fastenerSpacingMm: number;
  dividerCapable: boolean;                 // допускает перегородку Band I / Band II
  maxFillBps: bigint;                      // 4500n для лотков и коробов
  fittings: {
    bendSku: string | null; teeSku: string | null; couplerSku: string | null;
    dividerSku: string | null; fastenerSku: string | null; pullBoxSku: string | null;
  };
  normMaturityStatus: NormMaturityStatus;
  cancellationStatus: CancellationStatus;
}

export type PresetKind =
  | 'DISTRIBUTION_BOARD' | 'LOCAL_ENCLOSURE' | 'HYBRID_AUTOMATION_ZONE' | 'LED_ZONE' | 'STAIRCASE_UNIT' | 'FLOOR_DEFAULTS';

// Copy-on-Insert: при вставке payload копируется в проект; последующие правки пресета проект не меняют
export interface SavedPreset {
  id: string;
  organizationId: string;
  kind: PresetKind;
  name: string;
  payloadSchemaVersion: 1;
  payload: unknown;                        // валидируется Zod-схемой по kind
  copyOnInsert: true;
  createdBy: string;
}
```

### 13.7. Openings & BWIC, стояки, лотки

```ts
// @contract [CTR-01] [CTR-05]
export type OpeningKind = 'WALL_HRV' | 'EXTRACTOR_FAN' | 'RISER_SLEEVE' | 'CONDUIT_PASSAGE' | 'TRAY_PASSAGE' | 'EXTERIOR_SERVICE_SLEEVE';
export type OpeningExecutor = 'BUILDER_BWIC' | 'DK_INHOUSE';
export type OpeningHostMaterial = 'REINFORCED_CONCRETE' | 'MASONRY_BRICK' | 'DRYWALL';
export type OpeningStatus = 'PLANNED' | 'IN_BUILDERS_SCHEDULE' | 'BUILDER_HOLE_READY' | 'HOLE_REJECTED'
  | 'DK_INHOUSE_PLANNED' | 'DK_INHOUSE_DONE' | 'CANCELLED';

export interface OpeningSpec {
  id: string;
  floorId: string;
  roomId?: string;
  kind: OpeningKind;
  diameterMm: number;                      // DK_INHOUSE допустим только при <= 32
  heightDatum: OpeningHeightDatum;         // 'CENTER_AXIS_FFL'
  pos: { xPx: number; yPx: number; zCenterM: number };      // ось центра трубы, штамп CL
  hostMaterial: OpeningHostMaterial;
  executedBy: OpeningExecutor;             // по умолчанию 'BUILDER_BWIC' (0 центов в смете)
  inhouseSkuId: string | null;             // платный SKU бетон / кирпич при DK_INHOUSE
  linkedNodeId: string | null;             // связь 1:1 с Wall HRV / Extractor Fan
  status: OpeningStatus;                   // BUILDER_HOLE_READY — подтверждает Node 2 ([CTR-05])
  cancellationStatus: CancellationStatus;
}

export interface RiserSpec {
  id: string;
  fromFloorId: string;
  toFloorId: string;
  verticalLengthM: number;                 // ручная вертикальная длина
  cableClass: CableClass;                  // LV_POWER | SELV_ELV
  carrier: 'CONDUIT' | 'TRAY' | 'SLEEVE';
  diameterMm: 16 | 20 | 25 | 32 | 50;
  passThroughFloorIds: string[];           // PASS_THROUGH: транзитные этажи с маркером на планах
  sleeveOpeningIds: string[];
  pos: { xPx: number; yPx: number };       // положение для Vertical Stairwell & Riser View
}

export interface TrayDropNode {
  id: string;
  trayId: string;
  stationMm: number;
  targetNodeId: string;
  accepts: CableClass[];
  spurDiameterMm: 16 | 20 | 25 | 32;
}

export interface TraySpec {
  id: string;
  floorId: string;
  containmentAssemblyId: string;
  kind: 'CABLE_TRAY' | 'TRUNKING';
  widthMm: number;
  heightMm: number;
  zMm: number;
  polylinePx: Array<{ xPx: number; yPx: number }>;
  dividerInstalled: boolean;               // перегородка Band I / Band II
  dropNodes: TrayDropNode[];
  cancellationStatus: CancellationStatus;
}
```

### 13.8. Смета, строки и заявки

```ts
// @contract [CTR-02] [CTR-03]
export interface QuoteLine {
  id: string;
  quoteVersionId: string;
  lineNo: number;
  stage: InstallationStage | null;         // null только для ENGINEERING_SERVICE
  costClass: CostClass;                    // ровно один класс на строку [INV-08]
  workCategory: string;
  catalogItemId: string | null;
  pointAssemblyId: string | null;
  skuCode: string;
  description: string;
  roomId: string | null;
  floorId: string | null;
  qty: number;                             // целое
  uom: 'PCS' | 'MM' | 'SET' | 'LOT';
  gangsCount: number;                      // вклад в Total Modular Gangs / Accessories
  isManual: boolean;                       // ручная строка FIELD_LABOR
  normMinutesTenths: number;
  normMaturityStatus: NormMaturityStatus;  // переносится в [CTR-01] и [CTR-02]
  cancellationStatus: CancellationStatus;
  clientSupplied: boolean;                 // true: материал 0 центов, норма монтажа сохраняется
  sourceClaimIds: string[];
  unitPriceCents: bigint;                  // 0n при clientSupplied && MATERIAL_SUPPLY
  lineTotalCents: bigint;
  materialPurchaseCents: bigint;           // 0n при clientSupplied
}

export interface QuoteAdjustment {
  id: string;
  quoteVersionId: string;
  kind: 'DIRECTOR_DISCOUNT';
  amountCents: bigint;                     // >= 0n; печатается в CLIENT_VIEW только при != 0n
  reason: string;                          // обязателен при amountCents != 0n
  createdBy: string;
}

// ResourceClaim — дискриминированное объединение Pass 1 (схемы Zod: раздел 11.3)
export type ResourceClaimKind =
  | 'BOX_VOLUME_CLAIM' | 'DB_CIRCUIT_CLAIM' | 'CABLE_RUN_CLAIM' | 'OPENING_CLAIM'
  | 'BUS_DEVICE_CLAIM' | 'ENCLOSURE_DIN_CLAIM';
export type { ResourceClaim } from '@dos-cgm/engine/claims';

export interface GraphSolveSummary {
  id: string;
  projectId: string;
  inputHash: string;
  outputHash: string;
  solverVersion: string;
  rulesVersionId: string;
  status: 'OK' | 'WARN' | 'BLOCKED';
  alerts: Array<{ alertKey: string; severity: 'INFO' | 'WARN' | 'ERROR'; subjectId: string; blocking: boolean }>;
}
```

Счётчик в шапке сметы: `Total Modular Gangs / Accessories: N pcs` = $\sum$ `gangsCount * qty` по активным строкам; для проектов, где нужна дополнительная модульная работа, добавляется ручная строка `FIELD_LABOR` (`isManual = true`). Скидка директора хранится только в `QuoteAdjustment`; `ESTIMATION_FEE_SKU` — отдельная строка `ENGINEERING_SERVICE`.


## 14. Узел 1 — PostgreSQL DDL и матрица RLS

Раздел — единственный дом схемы `Node 1`; блоки входят в единую базовую миграцию `supabase/migrations/0001_initial_schema.sql` в порядке 14.1 → 14.7. Правила схемы:

1. Каждая таблица: `id uuid primary key default public.gen_uuid_v7()`, `organization_id uuid not null references organizations(id)`, `created_at timestamptz not null default now()`, на изменяемых таблицах — `row_version bigint not null default 1` (увеличивает триггер `fn_bump_row_version`). `ENABLE` + `FORCE ROW LEVEL SECURITY` на каждой таблице, 0-секундный kill-switch — `auth_guard.session_is_live()` в каждой политике `[INV-02]`.
2. Деньги — `bigint` в `*_cents`, доли — `integer` в `*_bps`, нормы — `integer` в `*_tenths`; типов `numeric` и `float` нет `[INV-01]`. Длины и высоты — целые `mm` (`z_top_m` -> `z_top_mm`, `z_center_m` -> `z_center_mm`, `external_tail_m` -> `external_tail_mm`, `vertical_length_m` -> `vertical_length_mm`).
3. Таблицы с `*_cents` отделены от инженерных таблиц: `catalog_item_prices`, `catalog_item_costs`, `catalog_price_audit_log`, `quote_line_prices`, `quote_line_costs`, `quote_version_overrides`, `quote_version_cost_overrides`, `quote_version_totals`, `quote_adjustments`. Роли без права на деньги получают `0 rows` при прямом `SELECT` и работают через `ENGINEERING_VIEW` над таблицами без денег `[INV-04]`.
4. Внешние ключи на другие узлы запрещены: допустимы только `organizations(id)`, `employees(id)` (`Node 5`), `projects(id)` и `rules_versions(id)` (`Rules Engine`). Ссылки `rules_version_id` в `projects`, `graph_solves`, `quote_versions` и `node1_snapshots` — явный `REFERENCES public.rules_versions(id) ON DELETE RESTRICT`: активированная версия правил неизменяема и не удаляется `[INV-03]`.
5. Предполагаются функции общего блока `auth_guard` базовой миграции: `auth_guard.current_org_id()`, `auth_guard.has_perm(text)`, `auth_guard.session_is_live()`.

Ключи прав `auth_guard.has_perm()`, используемые `Node 1`:

| Ключ | Пространство | Роли-держатели |
| :--- | :--- | :--- |
| `catalog.read` / `catalog.write` | `catalog.%` | `EE`, `ESTIMATOR`, `SUPERVISOR`, `DIRECTOR`, `ACCOUNTANT` / `DIRECTOR` |
| `quote.read` | `quote.%` | `EE`, `ESTIMATOR`, `SUPERVISOR`, `DIRECTOR`, `ACCOUNTANT` |
| `quote.write` | `quote.%` | `EE`, `DIRECTOR` |
| `quote.draft.write` | `quote.%` | `ESTIMATOR` (черновики) |
| `quote.solve` | `quote.%` | `EE`, `ESTIMATOR`, `DIRECTOR` |
| `quote.clone` | `quote.%` | `EE`, `ESTIMATOR`, `DIRECTOR` |
| `quote.approve`, `quote.sign` | `quote.%` | `DIRECTOR` |
| `quote.price.client.read` | `quote.price.%` | `ESTIMATOR`, `DIRECTOR`, `ACCOUNTANT` |
| `quote.price.purchase.read` | `quote.price.%` | `DIRECTOR`, `ACCOUNTANT` |
| `quote.price.write`, `quote.adjust` | `quote.price.%` | `DIRECTOR` |
| `finance.pockets.read` | `finance.pockets.%` | `DIRECTOR`, `ACCOUNTANT` (итоги) |

Роли `Apr`, `EM`, `E`, `AE` не имеют прямого доступа к таблицам `Node 1`: задачи приходят в `Node 2` слепком `[CTR-01]`.

### 14.1. Служебные функции и типы

```sql
-- @invariant [INV-01] [INV-02] [INV-03]
create schema if not exists engineering_view;
create schema if not exists client_view;

create or replace function public.fn_bump_row_version() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then new.row_version := old.row_version + 1; end if;
  return new;
end $$;

create or replace function public.fn_forbid_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'HistoricalFreezeError: % on % is not allowed', tg_op, tg_table_name using errcode = 'P0001';
end $$;

create or replace function public.fn_alerts_have_blocking(a jsonb) returns boolean language sql immutable as $$
  select jsonb_path_exists(a, '$[*] ? (@.blocking == true)');
$$;

-- Допустимая модель глубины коробки 38 + 10 (+ 0..2 кольца EXT_RING_10MM)
create or replace function public.fn_backboxes_valid(b jsonb) returns boolean language sql immutable as $$
  select b is null or (jsonb_typeof(b) = 'array' and not exists (
    select 1 from jsonb_array_elements(b) e
    where (e->>'baseShellMm')::int is distinct from 38
       or (e->>'modularInsertMm')::int is distinct from 10
       or (e->>'extRingsCount')::int is null or (e->>'extRingsCount')::int not between 0 and 2
       or (e->>'effectiveDepthMm')::int is distinct from 48 + 10 * (e->>'extRingsCount')::int));
$$;

-- Перечисления Node 1. Общие ENUM узлов объявлены один раз в преамбуле 00_MASTER_CONTEXT §4.3:
-- Shared ENUM installation_stage declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM cost_class declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM cancellation_status declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM conductor_disposition declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM norm_maturity_status declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM project_stand_down_status declared in 00_MASTER_CONTEXT §4.3
create type height_datum as enum ('TOP_OF_BOX_FFL','CENTER_AXIS_FFL');
create type project_signing_status as enum ('OPEN','QUOTE_APPROVED','SIGNED','SIGNING_LOCKED','CONTRACT_VOID','ARCHIVED');
create type earthing_system as enum ('TT_CYPRUS_EAC','TN_C_S','TN_S');
create type elv_topology_policy as enum ('RESIDENTIAL_FLEX','COMMERCIAL_STAR_STRUCTURED');
create type plan_color_mode as enum ('BY_SYSTEM','BY_HEIGHT_TOP_Z','BY_DB_CIRCUIT');
create type wall_type as enum ('MASONRY','DRYWALL');
create type ceiling_type as enum ('PLASTER','DRYWALL','STRETCH');
create type catalog_uom as enum ('PCS','MM','SET','LOT');
create type containment_kind as enum ('CABLE_TRAY','TRUNKING','FLEX_CONDUIT','RIGID_CONDUIT');
create type preset_kind as enum ('DISTRIBUTION_BOARD','LOCAL_ENCLOSURE','HYBRID_AUTOMATION_ZONE','LED_ZONE','STAIRCASE_UNIT','FLOOR_DEFAULTS');
create type claim_tab_key as enum (
  'FLOORS_SCALE','INTER_FLOOR_RISERS','OPENINGS_BWIC','CABLE_TRAYS_TRUNKING','DB_BOARDS_ETEK_EAC',
  'LIGHTING_SWITCHES','LED_DRIVERS','STAIRCASE_LIGHTING','BLINDS_SHUTTERS','SOCKETS_DEDICATED_POWER','HVAC_BOILERS_UFH',
  'SMART_RELAYS_SHELLY','DALI_BUS','KNX_BUS','HYBRID_LOCAL_ENCLOSURE','IT_WIFI','CCTV_ACCESS','COAX_TV');
create type plan_node_kind as enum (
  'SWITCH_POST','LIGHT_GROUP','LED_DRIVER_UNIT','LED_STRIP_ZONE','SOCKET_OUTLET','LOCAL_ISOLATOR','FIXED_APPLIANCE',
  'WC_EXTRACTOR_FAN','SHUTTER_MOTOR','AC_INDOOR','AC_WALL_PANEL','WALL_RECUPERATOR','UFH_THERMOSTAT','ELV_ENDPOINT',
  'LOCAL_ENCLOSURE','STAIRCASE_UNIT','UFH_MANIFOLD','BUS_DEVICE','NETWORK_HUB','PULL_BOX','DB_ANCHOR');
create type opening_kind as enum ('WALL_HRV','EXTRACTOR_FAN','RISER_SLEEVE','CONDUIT_PASSAGE','TRAY_PASSAGE','EXTERIOR_SERVICE_SLEEVE');
create type opening_executor as enum ('BUILDER_BWIC','DK_INHOUSE');
create type opening_status as enum ('PLANNED','IN_BUILDERS_SCHEDULE','BUILDER_HOLE_READY','HOLE_REJECTED',
  'DK_INHOUSE_PLANNED','DK_INHOUSE_DONE','CANCELLED');
create type opening_host_material as enum ('REINFORCED_CONCRETE','MASONRY_BRICK','DRYWALL');
create type led_driver_kind as enum ('STRIP_ZONE','STAIRCASE_UNIT');
create type led_mounting_zone as enum ('CENTRAL_PSU_CABINET','LOCAL_SERVICE_HATCH','FURNITURE_NICHE');
create type led_control_protocol as enum ('SWITCHED_230V','PHASE_CUT_TRIAC','DALI_DT6_DT8','PWM_DC_CONTROLLER','STAIR_CASCADE_SENSOR');
create type conduit_layer as enum ('FLOOR_RED','CEILING_BLUE');
create type conduit_material as enum ('FLEX_CORRUGATED','RIGID_PVC');
create type conduit_category as enum ('POWER_230V','LED_DC_LOW_VOLT','ELV_DATA','SELV_KNX','DALI_BUS','AC_PANEL_DEDICATED','UFH_SENSOR');
create type cable_class as enum ('LV_POWER','SELV_ELV');
-- Shared ENUM wire_role declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM bs_color declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM pull_status declared in 00_MASTER_CONTEXT §4.3
create type bus_kind as enum ('DALI','KNX');
create type resource_claim_kind as enum ('BOX_VOLUME_CLAIM','DB_CIRCUIT_CLAIM','CABLE_RUN_CLAIM','OPENING_CLAIM',
  'BUS_DEVICE_CLAIM','ENCLOSURE_DIN_CLAIM');
create type solve_status as enum ('OK','WARN','BLOCKED');
create type quote_version_status as enum ('DRAFT','SENT','APPROVED','REJECTED','EXPIRED','SUPERSEDED');
create type adjustment_kind as enum ('DIRECTOR_DISCOUNT');
create type snapshot_kind as enum ('TASK_PROJECTION','BUDGET_ALLOCATION','BILLING');   -- [CTR-01] [CTR-02] [CTR-03]
```

### 14.2. Основные таблицы: проекты, этажи, каталог, пресеты

```sql
-- @invariant [INV-02] [INV-07]
create table project_groups (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  name text not null check (length(btrim(name)) > 0),
  signed_project_id uuid,                                  -- заполняет trg_projects_signing_lock
  created_at timestamptz not null default now(),
  row_version bigint not null default 1
);

-- 1 project = 1 route graph = 1 estimate = 1 budget
create table projects (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_group_id uuid references project_groups(id),
  cloned_from_project_id uuid references projects(id),
  code text not null,
  name text not null,
  client_display_name text not null,
  signing_status project_signing_status not null default 'OPEN',
  locked_from_status project_signing_status,               -- статус до SIGNING_LOCKED (разд. 1.5)
  stand_down_status public.project_stand_down_status not null default 'NORMAL_OPS',
  stand_down_reason text,
  stand_down_override_until timestamptz,
  stand_down_overridden_by uuid references public.employees(id),
  field_work_started_at timestamptz,                       -- из [CTR-05]: первая задача вошла в IN_PROGRESS
  contract_void_reason text,
  regulatory_profile_id text not null default 'CY_BS7671',
  earthing_system earthing_system not null default 'TT_CYPRUS_EAC',
  elv_topology_policy elv_topology_policy not null default 'RESIDENTIAL_FLEX',
  plan_color_mode plan_color_mode not null default 'BY_SYSTEM',
  backbox_height_datum height_datum not null default 'TOP_OF_BOX_FFL' check (backbox_height_datum = 'TOP_OF_BOX_FFL'),
  opening_height_datum height_datum not null default 'CENTER_AXIS_FFL' check (opening_height_datum = 'CENTER_AXIS_FFL'),
  rules_version_id uuid not null references public.rules_versions(id) on delete restrict,   -- слепок [CTR-08]
  length_formula jsonb not null,                           -- LengthFormulaConfig (раздел 12.8)
  standard_socket_top_mm integer not null default 350 check (standard_socket_top_mm between 0 and 1250),
  standard_switch_top_mm integer not null default 1000 check (standard_switch_top_mm between 0 and 1750),
  created_by uuid not null references employees(id),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, code),
  check (signing_status <> 'SIGNING_LOCKED' or project_group_id is not null),
  check ((signing_status = 'SIGNING_LOCKED' and locked_from_status is not null)
      or (signing_status <> 'SIGNING_LOCKED' and locked_from_status is null)),
  check (locked_from_status is null or locked_from_status in ('OPEN','QUOTE_APPROVED')),
  check (signing_status <> 'CONTRACT_VOID' or length(btrim(contract_void_reason)) >= 3),
  check (stand_down_status <> 'STAND_DOWN_OVERRIDDEN'
      or (stand_down_overridden_by is not null and stand_down_override_until is not null
          and length(btrim(stand_down_reason)) >= 3))
);
alter table project_groups add constraint fk_project_groups_signed
  foreign key (signed_project_id) references projects(id) deferrable initially deferred;
-- не более одного подписанного проекта в группе альтернатив
create unique index uq_projects_one_signed_per_group on projects (project_group_id)
  where signing_status = 'SIGNED' and project_group_id is not null;
create index ix_projects_group on projects (project_group_id);

-- @invariant [INV-01] [INV-02]
create table floors (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  floor_index smallint not null,                           -- -1..N
  name text not null,
  pdf_page_ref integer not null check (pdf_page_ref >= 0),
  raster_dpi smallint not null default 150 check (raster_dpi in (150, 300)),
  scale_milli_px_per_m integer not null check (scale_milli_px_per_m > 0),   -- scalePxPerMeter * 1000; копия последней floor_calibrations
  scale_calibration jsonb not null,                        -- { p1Px, p2Px, knownDistanceMm } последней floor_calibrations
  default_ceiling_height_mm integer not null check (default_ceiling_height_mm between 1800 and 8000),
  external_tail_mm integer not null default 0 check (external_tail_mm >= 0),
  enabled_modules text[] not null default '{}' check (enabled_modules <@ array['SMART_RELAY','DALI','KNX']),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (project_id, floor_index),
  unique (id, project_id)
);

-- @invariant [INV-01] [INV-02] [INV-03]
-- Калибровка масштаба по двум точкам (разд. 1.3): append-only, повторная калибровка — новая строка
create table floor_calibrations (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  floor_id uuid not null,
  point_a_x_px integer not null check (point_a_x_px >= 0),
  point_a_y_px integer not null check (point_a_y_px >= 0),
  point_b_x_px integer not null check (point_b_x_px >= 0),
  point_b_y_px integer not null check (point_b_y_px >= 0),
  measured_distance_mm integer not null check (measured_distance_mm > 0),
  px_per_meter_micros bigint not null check (px_per_meter_micros > 0),   -- scalePxPerMeter * 1 000 000
  calibrated_by uuid not null references employees(id),
  calibrated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (floor_id, project_id) references floors (id, project_id) on delete cascade,
  check (point_a_x_px <> point_b_x_px or point_a_y_px <> point_b_y_px)
);
create index ix_floor_calibrations_floor on floor_calibrations (floor_id, calibrated_at desc);

create table rooms (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  floor_id uuid not null references floors(id) on delete cascade,
  dict_key text not null,
  wall_type wall_type not null,
  ceiling_type ceiling_type not null,
  ceiling_height_mm integer not null check (ceiling_height_mm between 1800 and 8000),
  centroid_x_px integer, centroid_y_px integer,
  elevation_pdf_pages integer[] not null default '{}',      -- привязка развёрток стен
  as_built_photo_refs text[] not null default '{}',
  created_at timestamptz not null default now(),
  row_version bigint not null default 1
);

-- @invariant [INV-08]
-- catalog_item: инженерная часть без денег; цены лежат в catalog_item_prices / catalog_item_costs
create table catalog_items (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  sku_code text not null,
  name text not null,
  cost_class cost_class not null,
  stage installation_stage,
  catalog_sub_group text,                                   -- только фильтр UI; изоляция 2. Motivation — по stage
  uom catalog_uom not null default 'PCS',
  norm_minutes_tenths integer not null default 0 check (norm_minutes_tenths >= 0),
  norm_maturity_status public.norm_maturity_status not null default 'SHADOW_RUN',
  client_supplied boolean not null default false,          -- вариант SKU «поставка заказчика»
  warranty_clause_key text,
  cancellation_status cancellation_status not null default 'ACTIVE',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, sku_code),
  unique (id, client_supplied, cost_class),
  check (cost_class = 'ENGINEERING_SERVICE' or stage is not null),
  check (cost_class = 'FIELD_LABOR' or norm_minutes_tenths = 0),
  check (sku_code <> 'ESTIMATION_FEE_SKU' or cost_class = 'ENGINEERING_SERVICE'),
  check (not client_supplied or cost_class = 'MATERIAL_SUPPLY'),
  check (not client_supplied or warranty_clause_key is not null)
);

-- @invariant [INV-01] [INV-04]
create table catalog_item_prices (
  catalog_item_id uuid primary key,
  organization_id uuid not null references organizations(id),
  client_supplied boolean not null,
  cost_class cost_class not null,
  client_price_cents bigint not null default 0 check (client_price_cents >= 0),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  foreign key (catalog_item_id, client_supplied, cost_class)
    references catalog_items (id, client_supplied, cost_class) on update cascade on delete cascade,
  -- CLIENT_SUPPLIED: материал стоит 0 центов
  check (not (client_supplied and cost_class = 'MATERIAL_SUPPLY') or client_price_cents = 0)
);
create table catalog_item_costs (
  catalog_item_id uuid primary key,
  organization_id uuid not null references organizations(id),
  client_supplied boolean not null,
  cost_class cost_class not null,
  purchase_cost_cents bigint not null default 0 check (purchase_cost_cents >= 0),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  foreign key (catalog_item_id, client_supplied, cost_class)
    references catalog_items (id, client_supplied, cost_class) on update cascade on delete cascade,
  check (not client_supplied or purchase_cost_cents = 0),
  check (cost_class = 'MATERIAL_SUPPLY' or purchase_cost_cents = 0)
);

create table point_assemblies (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  code text not null,
  name text not null,
  tab claim_tab_key not null,
  node_kind plan_node_kind not null,
  norm_maturity_status public.norm_maturity_status not null default 'SHADOW_RUN',
  cancellation_status cancellation_status not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, code)
);
create table assembly_components (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  point_assembly_id uuid not null references point_assemblies(id) on delete cascade,
  catalog_item_id uuid not null references catalog_items(id),
  qty integer not null check (qty > 0),                    -- для uom MM — миллиметры
  role text not null check (role in ('MATERIAL','LABOR','AUTO_FASTENER','BOX','MECHANISM','FRAME')),
  condition_key text,
  counts_as_modular_gang boolean not null default false,   -- питает Total Modular Gangs / Accessories
  sort_order integer not null,
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (point_assembly_id, sort_order)
);
create table containment_assemblies (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  code text not null,
  kind containment_kind not null,
  width_mm integer not null check (width_mm > 0),
  height_mm integer not null check (height_mm > 0),
  piece_length_mm integer not null check (piece_length_mm > 0),
  fastener_spacing_mm integer not null check (fastener_spacing_mm > 0),
  divider_capable boolean not null default false,
  max_fill_bps integer not null default 4500 check (max_fill_bps between 1 and 10000),
  fittings jsonb not null default '{}',                    -- bendSku, teeSku, couplerSku, dividerSku, fastenerSku, pullBoxSku
  norm_maturity_status public.norm_maturity_status not null default 'SHADOW_RUN',
  cancellation_status cancellation_status not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, code)
);

-- Saved Presets (Copy-on-Insert): payload копируется в проект при вставке
create table saved_presets (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  kind preset_kind not null,
  name text not null check (length(btrim(name)) > 0),
  payload_schema_version smallint not null default 1,
  payload jsonb not null,
  copy_on_insert boolean not null default true check (copy_on_insert),
  created_by uuid not null references employees(id),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, kind, name)
);
```

### 14.3. Таблицы графа: щиты, узлы, драйверы, носители, заявки, решения

```sql
-- @invariant [INV-02] [INV-07]
create table distribution_boards (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  floor_id uuid not null references floors(id),
  parent_board_id uuid references distribution_boards(id),
  anchor_node_id uuid,                                      -- plan_nodes.kind = 'DB_ANCHOR' (FK ниже)
  code text not null,                                       -- 'DB-MAIN', 'DB-GF', 'DB-1F'
  name text not null,
  parent_feed_way_label text,
  supply_cable_spec text,
  phases text not null check (phases in ('1P','3P_TPN')),
  incomer_device text not null check (incomer_device in ('ISOLATOR','MCCB','RCD_TIME_DELAYED')),
  incomer_poles smallint not null check (incomer_poles in (2,3,4)),
  incomer_rating_a smallint not null check (incomer_rating_a in (40,63,80,100,125,160,250)),
  rcd_sensitivity_ma smallint check (rcd_sensitivity_ma in (100,300,500)),
  rcd_delay_ms smallint check (rcd_delay_ms in (100,1000)),
  spd_type text check (spd_type in ('T1_T2','T2','T2_T3')),
  spd_connection text check (spd_connection in ('3+1','4+0')),
  spd_backup_mcb_a smallint check (spd_backup_mcb_a in (32,40,63)),
  height_datum height_datum not null default 'TOP_OF_BOX_FFL' check (height_datum = 'TOP_OF_BOX_FFL'),
  z_top_mm integer not null check (z_top_mm between 0 and 8000),
  z_band smallint generated always as (case when z_top_mm < 475 then 1 when z_top_mm < 875 then 2
                                            when z_top_mm < 1300 then 3 when z_top_mm < 1775 then 4 else 5 end) stored,
  niche_width_mm integer, niche_height_mm integer, niche_depth_mm integer,   -- ручной контроль габарита ниши
  niche_confirmed_by uuid references employees(id),
  din_smart_modules jsonb not null default '[]',
  saved_preset_id uuid references saved_presets(id) on delete set null,
  cancellation_status cancellation_status not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (project_id, code),
  check ((spd_type is null) = (spd_connection is null)),
  check (parent_board_id is null or parent_board_id <> id)
);

create table db_ways (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  distribution_board_id uuid not null references distribution_boards(id) on delete cascade,
  way_number text not null,                                 -- '1.L1' (TPN) или '1' (SPN)
  phase text not null check (phase in ('L1','L2','L3','3P')),
  phase_locked boolean not null default false,              -- ручная правка фазы
  circuit_code text not null,
  description text not null default '',
  is_spare boolean not null default false,
  protection_kind text not null check (protection_kind in ('RCBO_1P','RCBO_4P','MCB_PLUS_RCD','MCB')),
  curve text not null check (curve in ('B','C','D')),
  rating_a smallint not null check (rating_a in (6,10,16,20,32,40,45,63)),
  breaking_capacity_ka smallint not null check (breaking_capacity_ka in (6,10,16)),
  rcd_ma smallint check (rcd_ma = 30),
  rcd_class text check (rcd_class = 'A_INST'),
  inline_control text check (inline_control in ('CONTACTOR','TIMER')),
  cable_construction text not null check (cable_construction in ('SINGLES_CONDUIT_6491X','FLAT_TWIN_E_LSZH','SWA_XLPE_LSZH')),
  live_csa_x10 smallint not null check (live_csa_x10 in (10,15,25,40,60,100,160,350)),
  cpc_csa_x10 smallint not null check (cpc_csa_x10 in (10,15,25,40,60,100,160)),
  ref_method text not null check (ref_method in ('B','C','E')),
  topology text not null check (topology in ('RADIAL','RING_FINAL')),
  connected_load_w integer not null default 0 check (connected_load_w >= 0),
  max_engineering_length_mm integer not null default 0 check (max_engineering_length_mm >= 0),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (distribution_board_id, way_number),
  check (protection_kind not in ('RCBO_1P','RCBO_4P') or (rcd_ma = 30 and rcd_class = 'A_INST')),
  check (not is_spare or connected_load_w = 0),
  check (topology <> 'RING_FINAL' or (live_csa_x10 >= 25 and rating_a <= 32))
);

-- @invariant [INV-07]
create table plan_nodes (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  floor_id uuid not null references floors(id) on delete cascade,
  room_id uuid references rooms(id) on delete set null,
  tab claim_tab_key not null,
  kind plan_node_kind not null,
  pos_x_px integer not null, pos_y_px integer not null,
  height_datum height_datum not null default 'TOP_OF_BOX_FFL' check (height_datum = 'TOP_OF_BOX_FFL'),
  z_top_mm integer not null check (z_top_mm between 0 and 8000),
  z_band smallint generated always as (case when z_top_mm < 475 then 1 when z_top_mm < 875 then 2
                                            when z_top_mm < 1300 then 3 when z_top_mm < 1775 then 4 else 5 end) stored,
  external_tail_mm integer check (external_tail_mm >= 0),   -- граничный пин
  db_id uuid references distribution_boards(id),
  db_way_id uuid references db_ways(id),
  power_donor_node_id uuid references plan_nodes(id),
  point_assembly_id uuid references point_assemblies(id),
  local_isolator jsonb,                                     -- { required, isolatorType, hostNodeId }
  backboxes jsonb check (public.fn_backboxes_valid(backboxes)),   -- модель 38 + 10, кольца 0..2
  load_spec jsonb,
  network_hub_spec jsonb,
  cancellation_status cancellation_status not null default 'ACTIVE',
  routing_state text not null default 'ROUTED' check (routing_state in ('ROUTED','UNROUTED')),   -- UNROUTED после Purge Domain (разд. 1.5)
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (id, project_id),
  check (kind <> 'NETWORK_HUB' or network_hub_spec is not null)
);
alter table distribution_boards add constraint fk_boards_anchor
  foreign key (anchor_node_id) references plan_nodes(id) deferrable initially deferred;

-- @invariant [INV-07]
-- Драйвер и лента на одном этаже: ноль межэтажных DC-линий (составные внешние ключи ниже)
create table led_drivers (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  floor_id uuid not null references floors(id),
  plan_node_id uuid not null references plan_nodes(id),
  kind led_driver_kind not null,
  mounting_zone led_mounting_zone not null,
  cabinet_group_id uuid,
  output_voltage_dc smallint not null check (output_voltage_dc in (12,24,48)),
  control_protocol led_control_protocol not null,
  dali_addresses_used smallint check (dali_addresses_used between 1 and 2),
  headroom_bps integer not null default 2500 check (headroom_bps >= 2500),
  computed_total_strip_mw integer not null check (computed_total_strip_mw >= 0),
  selected_driver_rating_w smallint not null check (selected_driver_rating_w in (35,60,100,150,200,240,320)),
  ip_rating text not null check (ip_rating in ('IP20','IP67')),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (id, floor_id),
  unique (id, floor_id, kind),
  -- выбранный драйвер покрывает мощность лент с запасом headroom_bps
  check (selected_driver_rating_w::bigint * 10000000 >= computed_total_strip_mw::bigint * (10000 + headroom_bps)),
  check (control_protocol <> 'DALI_DT6_DT8' or dali_addresses_used is not null)
);

create table led_strip_zones (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  floor_id uuid not null references floors(id),
  plan_node_id uuid not null references plan_nodes(id),
  led_driver_id uuid not null,
  driver_kind led_driver_kind not null default 'STRIP_ZONE' check (driver_kind = 'STRIP_ZONE'),
  circuit_label text not null,
  strip_length_mm integer not null check (strip_length_mm > 0),
  watts_per_meter_x10 smallint not null check (watts_per_meter_x10 in (48,96,144,192,240)),
  voltage_dc smallint not null check (voltage_dc in (12,24,48)),
  channel_type text not null check (channel_type in ('SINGLE_2C','CCT_3C','RGB_4C','RGBW_5C')),
  ip_rating text not null check (ip_rating in ('IP20','IP65','IP67')),
  profile_type text not null check (profile_type in ('RECESSED_ALU','SURFACE_ALU','CORNER_ALU','SHADOW_GAP','NONE_COVE')),
  dc_feed_points_count smallint not null default 1 check (dc_feed_points_count >= 1),
  selected_dc_csa_x10 smallint not null check (selected_dc_csa_x10 in (15,25,40)),
  computed_dc_drop_mv integer not null default 0 check (computed_dc_drop_mv >= 0),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  foreign key (led_driver_id, floor_id, driver_kind) references led_drivers (id, floor_id, kind),
  -- двусторонняя запитка: кусок ленты выше предела требует >= 2 точек подачи (12 V: 3 m, 24 V: 5 m, 48 V: 10 m)
  check (dc_feed_points_count >= case when strip_length_mm >
           case voltage_dc when 12 then 3000 when 24 then 5000 else 10000 end then 2 else 1 end)
);

create table staircase_units (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  led_driver_id uuid not null unique,
  anchor_floor_id uuid not null references floors(id),     -- нижний стартовый этаж марша
  driver_kind led_driver_kind not null default 'STAIRCASE_UNIT' check (driver_kind = 'STAIRCASE_UNIT'),
  step_count smallint not null check (step_count between 2 and 80),
  step_strip_length_mm integer not null check (step_strip_length_mm > 0),
  tread_mm integer not null check (tread_mm > 0),
  riser_mm integer not null check (riser_mm > 0),
  watts_per_meter_x10 smallint not null check (watts_per_meter_x10 in (48,96,144,192,240)),
  distribution text not null check (distribution in ('FLEX_D16_FAN','TRUNKING_50X50_SPINE')),
  flex_diameter_mm smallint not null default 16 check (flex_diameter_mm = 16),
  collector_box_node_id uuid references plan_nodes(id),
  lower_sensor_node_id uuid references plan_nodes(id),
  upper_sensor_node_id uuid references plan_nodes(id),
  steps_flex_pulled smallint not null default 0,
  steps_strip_installed smallint not null default 0,
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  foreign key (led_driver_id, anchor_floor_id, driver_kind) references led_drivers (id, floor_id, kind),
  check (distribution <> 'FLEX_D16_FAN' or collector_box_node_id is not null),
  check (steps_flex_pulled between 0 and step_count and steps_strip_installed between 0 and step_count)
);

-- @invariant [INV-07] [INV-03]
create table graph_solves (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  input_hash text not null check (input_hash ~ '^[0-9a-f]{64}$'),
  output_hash text not null check (output_hash ~ '^[0-9a-f]{64}$'),
  solver_version text not null,
  rules_version_id uuid not null references public.rules_versions(id) on delete restrict,
  status solve_status not null,
  alerts jsonb not null default '[]' check (jsonb_typeof(alerts) = 'array'),
  outputs jsonb not null,                                   -- computed_edges, computed_wires, boxes, boards, bus_segments, isolators, bom, explain_index
  metrics jsonb not null default '{}',                      -- не входит в output_hash
  created_by uuid not null references employees(id),
  created_at timestamptz not null default now(),
  unique (project_id, input_hash, solver_version),
  check ((status = 'BLOCKED') = public.fn_alerts_have_blocking(alerts))
);

create table resource_claims (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  solve_id uuid not null references graph_solves(id),
  claim_id text not null check (claim_id ~ '^CLM-[0-9A-HJKMNP-TV-Z]{26}$'),
  claim_kind resource_claim_kind not null,
  tab claim_tab_key not null,
  owner_entity_id uuid not null,
  floor_id uuid not null,
  ordinal integer not null check (ordinal >= 0),
  cancellation_status cancellation_status not null default 'ACTIVE',
  payload jsonb not null check (payload->>'claim_kind' = claim_kind::text),
  -- ENCLOSURE_DIN_CLAIM: обязательные поля паспорта аппарата на рейке
  check (claim_kind <> 'ENCLOSURE_DIN_CLAIM' or (
         payload ? 'enclosure_node_id' and (payload->>'din_modules_tenths')::int > 0
         and (payload->>'dissipation_mw')::int >= 0
         and (payload->>'voltage_band') in ('BAND_I_ELV','BAND_II_LV'))),
  claim_hash text not null check (claim_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  unique (solve_id, claim_id)
);

-- Носители и трассы
create table risers (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  from_floor_id uuid not null references floors(id),
  to_floor_id uuid not null references floors(id),
  vertical_length_mm integer not null check (vertical_length_mm > 0),
  cable_class cable_class not null,
  carrier text not null check (carrier in ('CONDUIT','TRAY','SLEEVE')),
  diameter_mm smallint not null check (diameter_mm in (16,20,25,32,50)),
  pass_through_floor_ids uuid[] not null default '{}',     -- транзит PASS_THROUGH
  sleeve_opening_ids uuid[] not null default '{}',
  pos_x_px integer not null, pos_y_px integer not null,
  cancellation_status cancellation_status not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  check (from_floor_id <> to_floor_id)
);

-- Openings & BWIC: круглые отверстия по оси центра трубы (CENTER_AXIS_FFL, z_center_m, штамп CL)
-- @invariant [INV-02] [INV-07]
create table openings (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  floor_id uuid not null references floors(id),
  room_id uuid references rooms(id) on delete set null,
  kind opening_kind not null,
  diameter_mm integer not null check (diameter_mm > 0),
  height_datum height_datum not null default 'CENTER_AXIS_FFL' check (height_datum = 'CENTER_AXIS_FFL'),
  z_center_mm integer not null check (z_center_mm between 0 and 8000),
  z_band smallint generated always as (case when z_center_mm < 475 then 1 when z_center_mm < 875 then 2
                                            when z_center_mm < 1300 then 3 when z_center_mm < 1775 then 4 else 5 end) stored,
  pos_x_px integer not null, pos_y_px integer not null,
  host_material opening_host_material not null,
  executed_by opening_executor not null default 'BUILDER_BWIC',
  inhouse_sku_id uuid references catalog_items(id),         -- платный SKU при DK_INHOUSE
  linked_node_id uuid references plan_nodes(id),            -- связь 1:1 с Wall HRV / Extractor Fan
  status opening_status not null default 'PLANNED',         -- FSM разд. 4.3; BUILDER_HOLE_READY из [CTR-05]
  cancellation_status cancellation_status not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  -- собственное сверление строго до 32 mm включительно и только в бетоне / кирпиче (не DRYWALL)
  check (executed_by <> 'DK_INHOUSE' or (diameter_mm <= 32 and host_material in ('REINFORCED_CONCRETE','MASONRY_BRICK'))),
  check ((executed_by = 'DK_INHOUSE') = (inhouse_sku_id is not null)),
  check (kind not in ('WALL_HRV','EXTRACTOR_FAN') or linked_node_id is not null),
  check (status not in ('IN_BUILDERS_SCHEDULE','BUILDER_HOLE_READY','HOLE_REJECTED') or executed_by = 'BUILDER_BWIC'),
  check (status not in ('DK_INHOUSE_PLANNED','DK_INHOUSE_DONE') or executed_by = 'DK_INHOUSE')
);
create unique index uq_openings_linked_node on openings (linked_node_id) where linked_node_id is not null;

create table trays (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  floor_id uuid not null references floors(id),
  containment_assembly_id uuid not null references containment_assemblies(id),
  kind containment_kind not null check (kind in ('CABLE_TRAY','TRUNKING')),
  width_mm integer not null check (width_mm > 0),
  height_mm integer not null check (height_mm > 0),
  z_mm integer not null check (z_mm >= 0),
  polyline_px jsonb not null check (jsonb_typeof(polyline_px) = 'array'),
  divider_installed boolean not null default false,         -- перегородка Band I / Band II
  cancellation_status cancellation_status not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (id, floor_id)
);
create table tray_drop_nodes (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  tray_id uuid not null references trays(id) on delete cascade,
  station_mm integer not null check (station_mm >= 0),
  target_node_id uuid not null references plan_nodes(id),
  accepts cable_class[] not null check (cardinality(accepts) >= 1),
  spur_diameter_mm smallint not null check (spur_diameter_mm in (16,20,25,32)),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1
);

-- @invariant [INV-07]
create table conduit_edges (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  floor_id uuid not null references floors(id),
  layer conduit_layer not null,                             -- красная гофра: пол/стяжка; синяя: потолок
  conduit_category conduit_category not null,
  carrier_class cable_class,                                -- класс, занявший трубу (одна труба — один класс)
  material conduit_material not null default 'FLEX_CORRUGATED',
  diameter_mm smallint not null check (diameter_mm in (16,20,25,32)),
  diameter_locked boolean not null default false,
  parallel_count smallint not null default 1 check (parallel_count between 1 and 4),
  from_node_id uuid not null references plan_nodes(id),
  to_node_id uuid not null references plan_nodes(id),
  polyline_px jsonb not null default '[]',
  pull_box_node_id uuid references plan_nodes(id),
  bends_90_count smallint not null default 0 check (bends_90_count >= 0),
  engineering_length_mm integer not null default 0 check (engineering_length_mm >= 0),
  bom_length_mm integer not null default 0 check (bom_length_mm >= 0),
  fill_ratio_bps integer not null default 0 check (fill_ratio_bps between 0 and 20000),
  validation_alerts text[] not null default '{}',
  pull_status pull_status not null default 'PLANNED',
  cancellation_status cancellation_status not null default 'ACTIVE',
  computed_by_solve_id uuid references graph_solves(id),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  check (from_node_id <> to_node_id)
);

create table conduit_wires (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  conduit_edge_id uuid not null references conduit_edges(id) on delete cascade,
  owner_node_id uuid references plan_nodes(id),             -- нагрузка, которой служит жила
  tag_code text not null,                                   -- 'L1', 'LP-FAN', 'N1', 'E', 'SL-12', '2W-16A', 'LED-18+'
  role wire_role not null,
  cable_class cable_class not null,
  db_way_id uuid references db_ways(id),
  csa_x10 smallint not null check (csa_x10 in (10,15,25,40,60,100)),
  bs_color bs_color not null,
  transit boolean not null default false,                   -- PASS_THROUGH на промежуточном этаже
  claim_id text,
  cancellation_status cancellation_status not null default 'ACTIVE',
  conductor_disposition public.conductor_disposition not null default 'ACTIVE_CONDUCTOR',   -- разд. 2.4, Pass 2 S4.2
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  check (role <> 'NEUTRAL' or db_way_id is not null),       -- нуль всегда привязан к своей цепи RCBO
  check ((cancellation_status = 'ACTIVE') = (conductor_disposition = 'ACTIVE_CONDUCTOR')),
  check (cancellation_status <> 'CANCELLED_PRE_START' or conductor_disposition = 'PURGED_UNPULLED')
);

-- Шины DALI / KNX (результат Pass 2, шаг S15)
create table bus_segments (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  kind bus_kind not null,
  name text not null,
  floor_ids uuid[] not null default '{}',
  topology text not null check (topology in ('LINE','TREE_SHALLOW')),   -- звезда с длинными лучами и кольца запрещены
  device_count smallint not null check (device_count >= 0),
  current_ma integer not null default 0 check (current_ma >= 0),
  psu_rating_ma integer,
  drop_mv integer not null default 0 check (drop_mv >= 0),
  total_length_mm integer not null default 0 check (total_length_mm >= 0),
  address_assignments jsonb not null default '[]',          -- DALI: ручной учёт 64 адресов
  computed_by_solve_id uuid references graph_solves(id),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  check (kind <> 'DALI' or (device_count <= 64 and current_ma <= 250 and drop_mv <= 2000)),
  check (kind <> 'KNX' or (device_count <= 64 and (psu_rating_ma is null or current_ma <= psu_rating_ma) and total_length_mm <= 1000000))
);

create index ix_node1_project_floor on plan_nodes (project_id, floor_id);
create index ix_conduit_edges_project on conduit_edges (project_id, floor_id);
create index ix_conduit_wires_edge on conduit_wires (conduit_edge_id);
create index ix_conduit_wires_active on conduit_wires (conduit_edge_id) where cancellation_status = 'ACTIVE';
create index ix_resource_claims_solve on resource_claims (solve_id, claim_kind);
create index ix_graph_solves_project on graph_solves (project_id, created_at desc);
```


Примечание к `z_band`: границы поясов `0–450`, `500–850`, `900–1250`, `1350–1750`, `1800+ mm` для промежуточных значений выбираются по ближайшему поясу (пороги `475 / 875 / 1300 / 1775`); пояс определяет токен `--z-band-1-floor` .. `--z-band-5-ceiling` и режим холста `BY_HEIGHT_TOP_Z`.

### 14.4. Таблицы смет: версии, строки, цены, корректировки, слепки

```sql
-- @invariant [INV-03] [INV-08]
create table quotes (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null unique references projects(id),  -- 1 project = 1 estimate
  currency char(3) not null default 'EUR' check (currency = 'EUR'),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1
);

create table quote_versions (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  quote_id uuid not null references quotes(id),
  version_no integer not null check (version_no >= 1),
  status quote_version_status not null default 'DRAFT',
  rules_version_id uuid not null references public.rules_versions(id) on delete restrict,   -- [CTR-08]
  graph_solve_id uuid references graph_solves(id),
  snapshot_schema_version integer not null default 1,
  total_modular_gangs integer not null default 0 check (total_modular_gangs >= 0),   -- Total Modular Gangs / Accessories: N pcs
  has_negative_line_contribution boolean not null default false,
  negative_contribution_override_by uuid references employees(id),
  negative_contribution_override_reason text,
  snapshot_hash text check (snapshot_hash ~ '^[0-9a-f]{64}$'),
  supersedes_version_id uuid references quote_versions(id),
  frozen_at timestamptz,
  frozen_by uuid references employees(id),
  created_by uuid not null references employees(id),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (quote_id, version_no),
  check ((status = 'DRAFT' and frozen_at is null) or (status <> 'DRAFT' and frozen_at is not null)),
  check (status = 'DRAFT' or (graph_solve_id is not null and snapshot_hash is not null and frozen_by is not null)),
  check (negative_contribution_override_reason is null or length(btrim(negative_contribution_override_reason)) >= 3),
  check (negative_contribution_override_by is null or length(btrim(coalesce(negative_contribution_override_reason, ''))) >= 3)
);
-- одновременно существует не более одного черновика на смету; предыдущая SENT-версия получает SUPERSEDED
-- в trg_quote_versions_sign_on_approval при отправке v(N+1)
create unique index uq_quote_versions_one_draft on quote_versions (quote_id) where status = 'DRAFT';

-- @invariant [INV-01] [INV-04]
create table quote_version_totals (
  quote_version_id uuid primary key references quote_versions(id),
  organization_id uuid not null references organizations(id),
  subtotal_cents bigint not null check (subtotal_cents >= 0),
  adjustments_cents bigint not null default 0 check (adjustments_cents >= 0),
  estimation_fee_cents bigint not null default 0 check (estimation_fee_cents >= 0),
  total_cents bigint not null check (total_cents >= 0),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  check (total_cents = subtotal_cents - adjustments_cents)  -- ESTIMATION_FEE_SKU входит в subtotal отдельной строкой и не вычитается скидкой
);

-- @invariant [INV-08]
-- Ровно один cost_class на строку; деньги лежат в quote_line_prices / quote_line_costs
create table quote_lines (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  quote_version_id uuid not null references quote_versions(id),
  line_no integer not null check (line_no >= 1),
  stage installation_stage,
  cost_class cost_class not null,
  catalog_sub_group text,                                   -- только фильтр UI; изоляция 2. Motivation — по stage
  catalog_item_id uuid references catalog_items(id),
  point_assembly_id uuid references point_assemblies(id),
  sku_code text not null,
  description text not null,
  room_id uuid references rooms(id) on delete set null,
  floor_id uuid references floors(id) on delete set null,
  qty integer not null check (qty > 0),
  uom catalog_uom not null default 'PCS',
  gangs_count integer not null default 0 check (gangs_count >= 0),
  is_manual boolean not null default false,                 -- ручная строка любого из 3 cost_class [INV-08]
  is_price_overridden boolean not null default false,
  is_norm_overridden boolean not null default false,
  norm_minutes_tenths integer not null default 0 check (norm_minutes_tenths >= 0),
  norm_maturity_status public.norm_maturity_status not null default 'SHADOW_RUN',
  cancellation_status cancellation_status not null default 'ACTIVE',
  client_supplied boolean not null default false,
  source_claim_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (quote_version_id, line_no),
  unique (id, client_supplied, cost_class),
  check (cost_class = 'ENGINEERING_SERVICE' or stage is not null),
  check (cost_class = 'FIELD_LABOR' or norm_minutes_tenths = 0),
  check (not client_supplied or cost_class = 'MATERIAL_SUPPLY'),
  check (catalog_item_id is null or point_assembly_id is null)
);

create table quote_line_prices (
  quote_line_id uuid primary key,
  organization_id uuid not null references organizations(id),
  client_supplied boolean not null,
  cost_class cost_class not null,
  unit_price_cents bigint not null check (unit_price_cents >= 0),
  line_total_cents bigint not null check (line_total_cents >= 0),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  foreign key (quote_line_id, client_supplied, cost_class)
    references quote_lines (id, client_supplied, cost_class) on update cascade on delete cascade,
  -- CLIENT_SUPPLIED: материал 0 центов, норма монтажа сохраняется в quote_lines
  check (not (client_supplied and cost_class = 'MATERIAL_SUPPLY') or (unit_price_cents = 0 and line_total_cents = 0))
);
create table quote_line_costs (
  quote_line_id uuid primary key,
  organization_id uuid not null references organizations(id),
  client_supplied boolean not null,
  cost_class cost_class not null,
  material_purchase_cents bigint not null default 0 check (material_purchase_cents >= 0),
  is_cost_overridden boolean not null default false,
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  foreign key (quote_line_id, client_supplied, cost_class)
    references quote_lines (id, client_supplied, cost_class) on update cascade on delete cascade,
  check (cost_class = 'MATERIAL_SUPPLY' or material_purchase_cents = 0),   -- закупка только в 0. Materials
  check (not client_supplied or material_purchase_cents = 0)
);

-- @invariant [INV-01] [INV-03] [INV-04] [INV-08]
-- Compile-safe переопределение клиентской цены и нормы на черновике (SELECT: quote.price.client.read; запись DRAFT: ESTIMATOR и DIRECTOR)
create table public.quote_version_overrides (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references public.organizations(id),
  quote_version_id uuid not null references public.quote_versions(id) on delete cascade,
  override_target_key text not null,
  sku_code text not null,
  stage public.installation_stage,
  cost_class public.cost_class not null,
  client_supplied boolean not null default false,
  catalog_unit_price_cents bigint not null check (catalog_unit_price_cents >= 0),
  override_unit_price_cents bigint check (override_unit_price_cents is null or override_unit_price_cents >= 0),
  catalog_norm_minutes_tenths integer not null default 0 check (catalog_norm_minutes_tenths >= 0),
  override_norm_minutes_tenths integer check (override_norm_minutes_tenths is null or override_norm_minutes_tenths >= 0),
  reason text,
  overridden_by uuid not null references public.employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (quote_version_id, override_target_key),
  check (cost_class = 'FIELD_LABOR' or (catalog_norm_minutes_tenths = 0 and override_norm_minutes_tenths is null)),
  check (override_unit_price_cents is not null or override_norm_minutes_tenths is not null)
);

-- @invariant [INV-01] [INV-03] [INV-04]
-- Compile-safe переопределение закупочной цены материала на черновике (SELECT: quote.price.purchase.read; запись DRAFT: строго DIRECTOR; ESTIMATOR = 0 rows)
create table public.quote_version_cost_overrides (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references public.organizations(id),
  quote_version_id uuid not null references public.quote_versions(id) on delete cascade,
  override_target_key text not null,
  sku_code text not null,
  catalog_material_purchase_cents bigint not null check (catalog_material_purchase_cents >= 0),
  override_material_purchase_cents bigint not null check (override_material_purchase_cents >= 0),
  reason text,
  overridden_by uuid not null references public.employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (quote_version_id, override_target_key)
);

-- @invariant [INV-01] [INV-03] [INV-04]
-- Неизменяемый журнал обновлений мастер-каталога и создания новых позиций SKU
create table public.catalog_price_audit_log (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references public.organizations(id),
  catalog_item_id uuid not null references public.catalog_items(id),
  sku_code text not null,
  action_kind text not null check (action_kind in ('NEW_SKU','PROMOTE_MANUAL_LINE','MASTER_UPDATE_FROM_QUOTE','DIRECT_CATALOG_EDIT')),
  source_quote_version_id uuid references public.quote_versions(id),
  old_client_price_cents bigint,
  new_client_price_cents bigint,
  old_material_purchase_cents bigint,
  new_material_purchase_cents bigint,
  old_norm_minutes_tenths integer,
  new_norm_minutes_tenths integer,
  reason text not null check (length(btrim(reason)) >= 3),
  actor_employee_id uuid not null references public.employees(id),
  created_at timestamptz not null default now()
);

-- Договорная скидка: сворачиваемый блок, только DIRECTOR, обязательная reason
create table quote_adjustments (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  quote_version_id uuid not null references quote_versions(id),
  kind adjustment_kind not null default 'DIRECTOR_DISCOUNT',
  amount_cents bigint not null default 0 check (amount_cents >= 0),
  reason text not null default '',
  print_on_client_pdf boolean generated always as (amount_cents <> 0) stored,
  created_by uuid not null references employees(id),
  created_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (quote_version_id, kind),
  check (amount_cents = 0 or length(btrim(reason)) > 0)
);

-- @invariant [INV-03] [INV-04]
-- Слепки Node 1: [CTR-01] TASK_PROJECTION (ноль денег), [CTR-02] BUDGET_ALLOCATION, [CTR-03] BILLING
create table node1_snapshots (
  id uuid primary key default public.gen_uuid_v7(),         -- snapshot_id
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  quote_version_id uuid not null references quote_versions(id),
  kind snapshot_kind not null,
  snapshot_schema_version integer not null default 1,
  rules_version_id uuid not null references public.rules_versions(id) on delete restrict,
  payload jsonb not null,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  supersedes_snapshot_id uuid references node1_snapshots(id),
  created_at timestamptz not null default now(),
  -- [INV-04]: слепок [CTR-01] не содержит ключей *_cents
  check (kind <> 'TASK_PROJECTION' or payload::text !~* '_cents"')
);
create unique index uq_node1_snapshots_current on node1_snapshots (quote_version_id, kind)
  where supersedes_snapshot_id is null;
```

### 14.5. Триггеры: заморозка, подписание, отмена, неизменяемость

```sql
-- @invariant [INV-03]
create or replace function public.fn_quote_versions_approve_gate() returns trigger
language plpgsql set search_path = '' as $$
declare s public.solve_status;
begin
  -- Historical Freeze: выход из DRAFT (DRAFT -> SENT или DRAFT -> APPROVED)
  if old.status = 'DRAFT' and new.status in ('SENT','APPROVED') then
    select status into s from public.graph_solves where id = new.graph_solve_id;
    if s is null or s = 'BLOCKED' then
      raise exception 'QuoteFreezeBlocked: graph_solves.status must be OK or WARN' using errcode = 'P0001';
    end if;
    if new.has_negative_line_contribution
       and (new.negative_contribution_override_by is null
            or coalesce(length(btrim(new.negative_contribution_override_reason)), 0) < 3
            or not auth_guard.has_perm('quote.approve')) then
      raise exception 'NEGATIVE_LINE_CONTRIBUTION: mandatory pockets 1..5 exceed client line price (HARD_BLOCK requires repricing or explicit DIRECTOR override with reason)' using errcode = 'P0001';
    end if;
    new.frozen_at := now();
  end if;
  return new;
end $$;
create trigger trg_quote_versions_approve_gate before update on quote_versions
  for each row execute function public.fn_quote_versions_approve_gate();

create or replace function public.fn_quote_versions_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'DRAFT' then
    if tg_op = 'DELETE' then return old; end if;
    if new.status not in ('DRAFT','SENT','APPROVED') then
      raise exception 'QuoteTransitionError: DRAFT -> % is not allowed', new.status using errcode = 'P0001';
    end if;
    return new;
  end if;
  -- замороженная версия: разрешена только смена status из SENT
  if tg_op = 'DELETE'
     or old.status <> 'SENT'
     or new.status not in ('APPROVED','REJECTED','EXPIRED','SUPERSEDED')
     or (pg_catalog.to_jsonb(new) - 'status' - 'row_version') is distinct from (pg_catalog.to_jsonb(old) - 'status' - 'row_version') then
    raise exception 'HistoricalFreezeError: quote_versions % is frozen (%)', old.id, old.status using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_quote_versions_immutable before update or delete on quote_versions
  for each row execute function public.fn_quote_versions_immutable();

-- Дочерние таблицы утверждённой версии не изменяются (OLD + NEW + запрет смены родителя)
create or replace function public.fn_guard_version_child() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_old_id uuid;
  v_new_id uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old_id := (pg_catalog.to_jsonb(old) ->> 'quote_version_id')::uuid;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new_id := (pg_catalog.to_jsonb(new) ->> 'quote_version_id')::uuid;
  end if;
  if tg_op = 'UPDATE' and v_new_id is distinct from v_old_id then
    raise exception 'HistoricalFreezeError: %.quote_version_id parent key is immutable', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_op in ('UPDATE', 'DELETE')
     and not exists (select 1 from public.quote_versions where id = v_old_id and status = 'DRAFT') then
    raise exception 'HistoricalFreezeError: % belongs to a frozen quote version', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and not exists (select 1 from public.quote_versions where id = v_new_id and status = 'DRAFT') then
    raise exception 'HistoricalFreezeError: % belongs to a frozen quote version', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create or replace function public.fn_guard_line_child() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_old_id uuid;
  v_new_id uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old_id := (pg_catalog.to_jsonb(old) ->> 'quote_line_id')::uuid;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new_id := (pg_catalog.to_jsonb(new) ->> 'quote_line_id')::uuid;
  end if;
  if tg_op = 'UPDATE' and v_new_id is distinct from v_old_id then
    raise exception 'HistoricalFreezeError: %.quote_line_id parent key is immutable', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_op in ('UPDATE', 'DELETE')
     and not exists (
       select 1 from public.quote_lines l join public.quote_versions v on v.id = l.quote_version_id
        where l.id = v_old_id and v.status = 'DRAFT'
     ) then
    raise exception 'HistoricalFreezeError: % belongs to a frozen quote version', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and not exists (
       select 1 from public.quote_lines l join public.quote_versions v on v.id = l.quote_version_id
        where l.id = v_new_id and v.status = 'DRAFT'
     ) then
    raise exception 'HistoricalFreezeError: % belongs to a frozen quote version', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_quote_lines_frozen_parent before insert or update or delete on quote_lines
  for each row execute function public.fn_guard_version_child();
create trigger trg_quote_adjustments_frozen_parent before insert or update or delete on quote_adjustments
  for each row execute function public.fn_guard_version_child();
create trigger trg_quote_version_totals_frozen_parent before insert or update or delete on quote_version_totals
  for each row execute function public.fn_guard_version_child();
create trigger trg_quote_line_prices_frozen_parent before insert or update or delete on quote_line_prices
  for each row execute function public.fn_guard_line_child();
create trigger trg_quote_line_costs_frozen_parent before insert or update or delete on quote_line_costs
  for each row execute function public.fn_guard_line_child();
create trigger trg_quote_version_overrides_frozen_parent before insert or update or delete on public.quote_version_overrides
  for each row execute function public.fn_guard_version_child();
create trigger trg_quote_version_cost_overrides_frozen_parent before insert or update or delete on public.quote_version_cost_overrides
  for each row execute function public.fn_guard_version_child();
create trigger trg_catalog_price_audit_log_immutable before update or delete on public.catalog_price_audit_log
  for each row execute function public.fn_forbid_mutation();

-- Слепки создаются только для утверждённой версии
create or replace function public.fn_node1_snapshots_require_approved() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from quote_versions where id = new.quote_version_id and status = 'APPROVED') then
    raise exception 'SnapshotRequiresApprovedVersion' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_node1_snapshots_require_approved before insert on node1_snapshots
  for each row execute function public.fn_node1_snapshots_require_approved();

-- Полная неизменяемость: слепки, решения решателя, заявки Pass 1
create trigger trg_node1_snapshots_immutable before update or delete on node1_snapshots
  for each row execute function public.fn_forbid_mutation();
create trigger trg_graph_solves_immutable before update or delete on graph_solves
  for each row execute function public.fn_forbid_mutation();
create trigger trg_resource_claims_immutable before update or delete on resource_claims
  for each row execute function public.fn_forbid_mutation();
create trigger trg_floor_calibrations_immutable before update or delete on floor_calibrations
  for each row execute function public.fn_forbid_mutation();

-- Взаимное исключение подписания проектов одной группы альтернатив (разд. 1.5)
create or replace function public.fn_projects_signing_lock() returns trigger language plpgsql as $$
declare g project_groups%rowtype;
begin
  if new.signing_status is not distinct from old.signing_status then return new; end if;
  if old.signing_status = 'ARCHIVED' then
    raise exception 'SigningTransitionError: ARCHIVED is final' using errcode = 'P0001';
  elsif old.signing_status = 'CONTRACT_VOID' and new.signing_status <> 'ARCHIVED' then
    raise exception 'SigningTransitionError: CONTRACT_VOID -> % is not allowed', new.signing_status using errcode = 'P0001';
  end if;

  if old.signing_status = 'SIGNING_LOCKED' and new.signing_status in ('OPEN','QUOTE_APPROVED') then
    if current_setting('dos.group_unlock', true) is distinct from 'on'          -- только из T8 соседа
       or new.signing_status is distinct from old.locked_from_status then
      raise exception 'SigningLockedError: unlock only via SIGNED -> CONTRACT_VOID' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.signing_status = 'QUOTE_APPROVED' then                  -- T2: промежуточный шаг транзакции утверждения
    if old.signing_status <> 'OPEN' then
      raise exception 'SigningLockedError: project % is %', old.id, old.signing_status using errcode = 'P0001';
    end if;
  elsif new.signing_status = 'SIGNED' then                       -- T3
    if old.signing_status <> 'QUOTE_APPROVED' then
      raise exception 'SigningLockedError: SIGNED requires QUOTE_APPROVED, got %', old.signing_status using errcode = 'P0001';
    end if;
    if new.project_group_id is not null then
      select * into g from project_groups where id = new.project_group_id for update;
      if g.signed_project_id is not null and g.signed_project_id <> new.id then
        raise exception 'SigningLockedError: group % already has a signed project', g.id using errcode = 'P0001';
      end if;
      update project_groups set signed_project_id = new.id where id = g.id;
      update projects set locked_from_status = signing_status, signing_status = 'SIGNING_LOCKED'   -- T5
       where project_group_id = g.id and id <> new.id and signing_status = 'OPEN';
    end if;
  elsif new.signing_status = 'SIGNING_LOCKED' then               -- T5 только из триггера соседа
    if old.signing_status <> 'OPEN' or new.locked_from_status is distinct from old.signing_status then
      raise exception 'SigningLockedError: invalid lock of project %', old.id using errcode = 'P0001';
    end if;
  elsif new.signing_status = 'CONTRACT_VOID' then                -- T8: единственное снятие блокировки группы
    if old.signing_status <> 'SIGNED' then
      raise exception 'SigningTransitionError: CONTRACT_VOID requires SIGNED' using errcode = 'P0001';
    end if;
    if not auth_guard.has_perm('quote.sign') then
      raise exception 'ContractVoidForbidden: DIRECTOR only' using errcode = '42501';
    end if;
    if old.field_work_started_at is not null then
      raise exception 'CONTRACT_VOID_AFTER_FIELD_START: field work started at %', old.field_work_started_at using errcode = 'P0001';
    end if;
    if new.project_group_id is not null then
      update project_groups set signed_project_id = null where id = new.project_group_id;
      perform set_config('dos.group_unlock', 'on', true);
      update projects set signing_status = locked_from_status, locked_from_status = null
       where project_group_id = new.project_group_id and id <> new.id and signing_status = 'SIGNING_LOCKED';
      perform set_config('dos.group_unlock', 'off', true);
    end if;
  elsif new.signing_status = 'ARCHIVED' then                     -- T9
    if old.signing_status in ('SIGNED','QUOTE_APPROVED') then
      raise exception 'SigningTransitionError: % cannot be archived', old.signing_status using errcode = 'P0001';
    end if;
    new.locked_from_status := null;
  else
    raise exception 'SigningTransitionError: % -> % is not allowed', old.signing_status, new.signing_status using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_projects_signing_lock before update of signing_status on projects
  for each row execute function public.fn_projects_signing_lock();

-- QUOTE_APPROVED существует только внутри транзакции утверждения (T2 -> T3)
create or replace function public.fn_projects_no_dangling_quote_approved() returns trigger language plpgsql as $$
begin
  if exists (select 1 from projects where id = new.id and signing_status = 'QUOTE_APPROVED') then
    raise exception 'SigningTransitionError: project % committed in QUOTE_APPROVED', new.id using errcode = 'P0001';
  end if;
  return null;
end $$;
create constraint trigger trg_projects_no_dangling_quote_approved after insert or update of signing_status on projects
  deferrable initially deferred for each row execute function public.fn_projects_no_dangling_quote_approved();

-- [CTR-02]: утверждение версии (SENT -> APPROVED или DRAFT -> APPROVED) подписывает проект и блокирует группу
create or replace function public.fn_quote_versions_sign_on_approval() returns trigger language plpgsql as $$
declare p_id uuid;
begin
  if new.status = 'SENT' and old.status = 'DRAFT' then
    update quote_versions set status = 'SUPERSEDED'
     where quote_id = new.quote_id and id <> new.id and status = 'SENT';
  elsif new.status = 'APPROVED' and old.status in ('SENT','DRAFT') then
    if not auth_guard.has_perm('quote.approve') then
      raise exception 'QuoteApprovalForbidden: DIRECTOR only' using errcode = '42501';
    end if;
    select q.project_id into p_id from quotes q where q.id = new.quote_id;
    update projects set signing_status = 'QUOTE_APPROVED' where id = p_id;   -- T2
    update projects set signing_status = 'SIGNED' where id = p_id;           -- T3 (+ T5 для соседей)
  end if;
  return null;
end $$;
create trigger trg_quote_versions_sign_on_approval after update of status on quote_versions
  for each row execute function public.fn_quote_versions_sign_on_approval();

-- Отмена узла: двухветочное правило conductor_disposition (разд. 2.4); REINSTATE только из CANCELLED_PRE_START в DRAFT
create or replace function public.fn_plan_nodes_cancellation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.cancellation_status is not distinct from old.cancellation_status then return new; end if;
  if old.cancellation_status = 'ABANDONED_IN_PLACE' then
    raise exception 'CancellationIsFinal: node % is ABANDONED_IN_PLACE', old.id using errcode = 'P0001';
  end if;
  if old.cancellation_status = 'CANCELLED_PRE_START' then
    if new.cancellation_status <> 'ACTIVE' then
      raise exception 'CancellationTransitionError: CANCELLED_PRE_START -> %', new.cancellation_status using errcode = 'P0001';
    end if;
    if not auth_guard.has_perm('quote.approve')
       or exists (select 1 from public.projects p where p.id = new.project_id
                   and (p.signing_status <> 'OPEN' or p.field_work_started_at is not null))
       or not exists (select 1 from public.quotes q join public.quote_versions v on v.quote_id = q.id
                       where q.project_id = new.project_id and v.status = 'DRAFT') then
      raise exception 'ReinstateForbidden: node % requires DIRECTOR, DRAFT quote and zero started field tasks', old.id using errcode = 'P0001';
    end if;
    perform pg_catalog.set_config('dos.plan_node_cancel_cascade', 'on', true);
    update public.conduit_wires set cancellation_status = 'ACTIVE', conductor_disposition = 'ACTIVE_CONDUCTOR'
     where owner_node_id = new.id;
    perform pg_catalog.set_config('dos.plan_node_cancel_cascade', 'off', true);
    return new;
  end if;
  -- ACTIVE -> CANCELLED_PRE_START | ABANDONED_IN_PLACE
  perform pg_catalog.set_config('dos.plan_node_cancel_cascade', 'on', true);
  update public.conduit_wires w
     set cancellation_status = new.cancellation_status,
         conductor_disposition = case
           when new.cancellation_status = 'CANCELLED_PRE_START' or e.pull_status = 'PLANNED' then 'PURGED_UNPULLED'
           else 'RETAINED_DEAD_ISOLATED' end::public.conductor_disposition
    from public.conduit_edges e
   where e.id = w.conduit_edge_id and w.owner_node_id = new.id;
  perform pg_catalog.set_config('dos.plan_node_cancel_cascade', 'off', true);
  return new;
end $$;
create trigger trg_plan_nodes_cancellation before update of cancellation_status on plan_nodes
  for each row execute function public.fn_plan_nodes_cancellation();

-- @invariant [INV-03]: заморозка 15 таблиц графа трасс после выхода проекта из OPEN
create or replace function public.fn_guard_project_open_graph() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old_json jsonb;
  v_new_json jsonb;
  v_proj_id uuid;
  v_signing text;
  v_allow_as_built boolean;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old_json := pg_catalog.to_jsonb(old);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new_json := pg_catalog.to_jsonb(new);
  end if;
  if tg_op = 'UPDATE' and (v_new_json ->> 'project_id')::uuid is distinct from (v_old_json ->> 'project_id')::uuid then
    raise exception 'HistoricalFreezeError: %.project_id parent key is immutable', tg_table_name
      using errcode = 'P0001';
  end if;

  v_proj_id := (case when tg_op = 'DELETE' then v_old_json else v_new_json end ->> 'project_id')::uuid;
  select p.signing_status::text into v_signing from public.projects p where p.id = v_proj_id;

  if v_signing is distinct from 'OPEN' then
    v_allow_as_built := (
      coalesce(pg_catalog.current_setting('dos.allow_signed_as_built', true), '') = 'on'
      and (
        (
          coalesce(pg_catalog.current_setting('role', true), '') <> 'authenticated'
          and auth.role() <> 'authenticated'
        )
        or auth_guard.has_perm('quote.approve')
      )
    );
    if not v_allow_as_built then
      if tg_op = 'UPDATE' and v_signing = 'SIGNED' then
        if tg_table_name = 'plan_nodes'
           and (v_new_json - 'cancellation_status' - 'z_band' - 'row_version' - 'updated_at')
             = (v_old_json - 'cancellation_status' - 'z_band' - 'row_version' - 'updated_at') then
          return new;
        elsif tg_table_name = 'conduit_wires'
           and coalesce(pg_catalog.current_setting('dos.plan_node_cancel_cascade', true), '') = 'on'
           and (v_new_json - 'cancellation_status' - 'conductor_disposition' - 'row_version' - 'updated_at')
             = (v_old_json - 'cancellation_status' - 'conductor_disposition' - 'row_version' - 'updated_at') then
          return new;
        elsif tg_table_name = 'openings'
           and (v_new_json - 'status' - 'z_band' - 'row_version' - 'updated_at')
             = (v_old_json - 'status' - 'z_band' - 'row_version' - 'updated_at') then
          return new;
        elsif tg_table_name = 'conduit_edges'
           and (v_new_json - 'pull_status' - 'row_version' - 'updated_at')
             = (v_old_json - 'pull_status' - 'row_version' - 'updated_at') then
          return new;
        elsif tg_table_name = 'staircase_units'
           and (v_new_json - 'steps_flex_pulled' - 'steps_strip_installed' - 'row_version' - 'updated_at')
             = (v_old_json - 'steps_flex_pulled' - 'steps_strip_installed' - 'row_version' - 'updated_at') then
          return new;
        end if;
      end if;
      raise exception 'HistoricalFreezeError: project route graph % is frozen (signing_status=%)',
        tg_table_name, coalesce(v_signing, 'UNKNOWN')
        using errcode = 'P0001';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'floors','rooms','plan_nodes','conduit_edges','conduit_wires','risers','openings',
    'trays','tray_drop_nodes','distribution_boards','db_ways','led_drivers',
    'led_strip_zones','staircase_units','bus_segments'
  ] loop
    execute format(
      'create trigger trg_00_%s_open_graph_guard before insert or update or delete on public.%I for each row execute function public.fn_guard_project_open_graph()',
      t, t
    );
  end loop;
end $$;

-- row_version на всех изменяемых таблицах
do $$
declare t text;
begin
  foreach t in array array['project_groups','projects','floors','rooms','catalog_items','catalog_item_prices',
    'catalog_item_costs','point_assemblies','assembly_components','containment_assemblies','saved_presets',
    'distribution_boards','db_ways','plan_nodes','led_drivers','led_strip_zones','staircase_units','risers','openings',
    'trays','tray_drop_nodes','conduit_edges','conduit_wires','bus_segments','quotes','quote_versions',
    'quote_version_totals','quote_lines','quote_line_prices','quote_line_costs','quote_version_overrides',
    'quote_version_cost_overrides','quote_adjustments']
  loop
    execute format('create trigger trg_%s_row_version before update on %I for each row execute function public.fn_bump_row_version()', t, t);
  end loop;
end $$;

-- @invariant [INV-01] [INV-03] [INV-04] [INV-08]
-- Block A RPC 1: сохранение/сброс чернового Project Override и опциональное атомарное обновление мастер-каталога (DIRECTOR)
create or replace function public.rpc_n1_apply_line_override_and_optional_master(
  p_quote_line_id uuid,
  p_override_target_key text,
  p_override_unit_price_cents bigint default null,
  p_override_norm_minutes_tenths integer default null,
  p_override_material_purchase_cents bigint default null,
  p_reset_override boolean default false,
  p_also_update_master boolean default false,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := auth_guard.current_org_id();
  v_actor uuid := auth.uid();
  v_line public.quote_lines%rowtype;
  v_qv public.quote_versions%rowtype;
  v_cat_price bigint := 0;
  v_cat_cost bigint := 0;
  v_cat_norm integer := 0;
  v_cur_price bigint := 0;
  v_cur_cost bigint := 0;
  v_eff_price bigint;
  v_eff_norm integer;
  v_sub bigint;
begin
  if not auth_guard.session_is_live() or v_org is null then
    raise exception 'SessionRevoked' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_override_target_key, ''))) = 0 then
    raise exception 'OverrideTargetKeyRequired' using errcode = 'P0001';
  end if;

  select l.* into v_line from public.quote_lines l where l.id = p_quote_line_id and l.organization_id = v_org;
  if not found then
    raise exception 'QuoteLineNotFound' using errcode = 'P0001';
  end if;
  select v.* into v_qv from public.quote_versions v where v.id = v_line.quote_version_id and v.organization_id = v_org;
  if v_qv.status <> 'DRAFT' then
    raise exception 'HistoricalFreezeError: quote_versions % is frozen (%)', v_qv.id, v_qv.status using errcode = 'P0001';
  end if;

  if p_also_update_master then
    if not (auth_guard.has_perm('catalog.write') and auth_guard.has_perm('quote.price.write')) then
      raise exception 'PermissionDenied: master catalog update requires DIRECTOR (catalog.write + quote.price.write)' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_reason, ''))) < 3 then
      raise exception 'ReasonRequired: master catalog update requires reason >= 3 chars' using errcode = 'P0001';
    end if;
    if v_line.catalog_item_id is null then
      raise exception 'CatalogItemRequired: line is not linked to catalog_items' using errcode = 'P0001';
    end if;
  end if;

  if p_override_material_purchase_cents is not null then
    if not auth_guard.has_perm('quote.price.write') then
      raise exception 'PermissionDenied: purchase cost override requires DIRECTOR (quote.price.write)' using errcode = '42501';
    end if;
    if v_line.cost_class <> 'MATERIAL_SUPPLY' or v_line.client_supplied then
      raise exception 'CostOverrideInvalidClass: purchase cost override requires non-client-supplied MATERIAL_SUPPLY' using errcode = 'P0001';
    end if;
  end if;

  if p_override_unit_price_cents is not null or p_override_norm_minutes_tenths is not null or p_reset_override then
    if not (auth_guard.has_perm('quote.price.client.read')
            and (auth_guard.has_perm('quote.draft.write') or auth_guard.has_perm('quote.price.write'))) then
      raise exception 'PermissionDenied: draft override requires ESTIMATOR or DIRECTOR' using errcode = '42501';
    end if;
  elsif p_override_material_purchase_cents is null then
    raise exception 'OverridePayloadEmpty' using errcode = 'P0001';
  end if;

  if p_override_norm_minutes_tenths is not null and v_line.cost_class <> 'FIELD_LABOR' then
    raise exception 'NormOverrideRequiresFieldLabor' using errcode = 'P0001';
  end if;

  select coalesce(lp.unit_price_cents, 0) into v_cur_price from public.quote_line_prices lp where lp.quote_line_id = v_line.id;
  select coalesce(lc.material_purchase_cents, 0) into v_cur_cost from public.quote_line_costs lc where lc.quote_line_id = v_line.id;

  if v_line.catalog_item_id is not null then
    select ci.norm_minutes_tenths, coalesce(cp.client_price_cents, 0), coalesce(cc.purchase_cost_cents, 0)
      into v_cat_norm, v_cat_price, v_cat_cost
      from public.catalog_items ci
      left join public.catalog_item_prices cp on cp.catalog_item_id = ci.id
      left join public.catalog_item_costs cc on cc.catalog_item_id = ci.id
     where ci.id = v_line.catalog_item_id;
  else
    v_cat_norm := v_line.norm_minutes_tenths;
    v_cat_price := coalesce(v_cur_price, 0);
    v_cat_cost := coalesce(v_cur_cost, 0);
  end if;

  if p_reset_override then
    delete from public.quote_version_overrides
     where quote_version_id = v_qv.id and override_target_key = p_override_target_key;
    update public.quote_lines
       set norm_minutes_tenths = case when cost_class = 'FIELD_LABOR' then v_cat_norm else 0 end,
           is_price_overridden = false,
           is_norm_overridden = false
     where id = v_line.id;
    update public.quote_line_prices
       set unit_price_cents = case when v_line.client_supplied and v_line.cost_class = 'MATERIAL_SUPPLY' then 0 else v_cat_price end,
           line_total_cents = (case when v_line.client_supplied and v_line.cost_class = 'MATERIAL_SUPPLY' then 0 else v_cat_price end) * v_line.qty
     where quote_line_id = v_line.id;
    if auth_guard.has_perm('quote.price.write') then
      delete from public.quote_version_cost_overrides
       where quote_version_id = v_qv.id and override_target_key = p_override_target_key;
      update public.quote_line_costs
         set material_purchase_cents = case when v_line.cost_class = 'MATERIAL_SUPPLY' and not v_line.client_supplied then v_cat_cost else 0 end,
             is_cost_overridden = false
       where quote_line_id = v_line.id;
    end if;
  else
    if p_override_unit_price_cents is not null or p_override_norm_minutes_tenths is not null then
      insert into public.quote_version_overrides (
        organization_id, quote_version_id, override_target_key, sku_code, stage, cost_class, client_supplied,
        catalog_unit_price_cents, override_unit_price_cents, catalog_norm_minutes_tenths, override_norm_minutes_tenths,
        reason, overridden_by, updated_at
      ) values (
        v_org, v_qv.id, p_override_target_key, v_line.sku_code, v_line.stage, v_line.cost_class, v_line.client_supplied,
        v_cat_price, p_override_unit_price_cents,
        case when v_line.cost_class = 'FIELD_LABOR' then v_cat_norm else 0 end,
        p_override_norm_minutes_tenths,
        nullif(btrim(coalesce(p_reason, '')), ''), v_actor, now()
      )
      on conflict (quote_version_id, override_target_key) do update
         set override_unit_price_cents = coalesce(excluded.override_unit_price_cents, public.quote_version_overrides.override_unit_price_cents),
             override_norm_minutes_tenths = coalesce(excluded.override_norm_minutes_tenths, public.quote_version_overrides.override_norm_minutes_tenths),
             reason = coalesce(excluded.reason, public.quote_version_overrides.reason),
             overridden_by = v_actor,
             updated_at = now();

      v_eff_price := coalesce(p_override_unit_price_cents, v_cur_price);
      v_eff_norm := case when v_line.cost_class = 'FIELD_LABOR' then coalesce(p_override_norm_minutes_tenths, v_line.norm_minutes_tenths) else 0 end;

      update public.quote_lines
         set norm_minutes_tenths = v_eff_norm,
             is_price_overridden = is_price_overridden or (p_override_unit_price_cents is not null),
             is_norm_overridden = is_norm_overridden or (p_override_norm_minutes_tenths is not null)
       where id = v_line.id;

      insert into public.quote_line_prices (quote_line_id, organization_id, client_supplied, cost_class, unit_price_cents, line_total_cents)
      values (v_line.id, v_org, v_line.client_supplied, v_line.cost_class, v_eff_price, v_eff_price * v_line.qty)
      on conflict (quote_line_id) do update
         set unit_price_cents = excluded.unit_price_cents,
             line_total_cents = excluded.line_total_cents;
    end if;

    if p_override_material_purchase_cents is not null then
      insert into public.quote_version_cost_overrides (
        organization_id, quote_version_id, override_target_key, sku_code,
        catalog_material_purchase_cents, override_material_purchase_cents, reason, overridden_by, updated_at
      ) values (
        v_org, v_qv.id, p_override_target_key, v_line.sku_code,
        v_cat_cost, p_override_material_purchase_cents, nullif(btrim(coalesce(p_reason, '')), ''), v_actor, now()
      )
      on conflict (quote_version_id, override_target_key) do update
         set override_material_purchase_cents = excluded.override_material_purchase_cents,
             reason = coalesce(excluded.reason, public.quote_version_cost_overrides.reason),
             overridden_by = v_actor,
             updated_at = now();

      insert into public.quote_line_costs (quote_line_id, organization_id, client_supplied, cost_class, material_purchase_cents, is_cost_overridden)
      values (v_line.id, v_org, v_line.client_supplied, v_line.cost_class, p_override_material_purchase_cents, true)
      on conflict (quote_line_id) do update
         set material_purchase_cents = excluded.material_purchase_cents,
             is_cost_overridden = true;
    end if;

    if p_also_update_master then
      if p_override_norm_minutes_tenths is not null then
        update public.catalog_items set norm_minutes_tenths = p_override_norm_minutes_tenths where id = v_line.catalog_item_id;
      end if;
      if p_override_unit_price_cents is not null then
        insert into public.catalog_item_prices (catalog_item_id, organization_id, client_supplied, cost_class, client_price_cents)
        values (v_line.catalog_item_id, v_org, v_line.client_supplied, v_line.cost_class, p_override_unit_price_cents)
        on conflict (catalog_item_id) do update set client_price_cents = excluded.client_price_cents;
      end if;
      if p_override_material_purchase_cents is not null then
        insert into public.catalog_item_costs (catalog_item_id, organization_id, client_supplied, cost_class, purchase_cost_cents)
        values (v_line.catalog_item_id, v_org, v_line.client_supplied, v_line.cost_class, p_override_material_purchase_cents)
        on conflict (catalog_item_id) do update set purchase_cost_cents = excluded.purchase_cost_cents;
      end if;

      insert into public.catalog_price_audit_log (
        organization_id, catalog_item_id, sku_code, action_kind, source_quote_version_id,
        old_client_price_cents, new_client_price_cents,
        old_material_purchase_cents, new_material_purchase_cents,
        old_norm_minutes_tenths, new_norm_minutes_tenths,
        reason, actor_employee_id
      ) values (
        v_org, v_line.catalog_item_id, v_line.sku_code, 'MASTER_UPDATE_FROM_QUOTE', v_qv.id,
        v_cat_price, coalesce(p_override_unit_price_cents, v_cat_price),
        v_cat_cost, coalesce(p_override_material_purchase_cents, v_cat_cost),
        v_cat_norm, coalesce(p_override_norm_minutes_tenths, v_cat_norm),
        btrim(p_reason), v_actor
      );
    end if;
  end if;

  if exists (select 1 from public.quote_version_totals where quote_version_id = v_qv.id) then
    select coalesce(sum(lp.line_total_cents), 0) into v_sub
      from public.quote_lines ql join public.quote_line_prices lp on lp.quote_line_id = ql.id
     where ql.quote_version_id = v_qv.id and ql.cancellation_status <> 'CANCELLED_PRE_START';
    update public.quote_version_totals
       set subtotal_cents = v_sub,
           total_cents = greatest(0, v_sub - adjustments_cents)
     where quote_version_id = v_qv.id;
  end if;

  return jsonb_build_object(
    'quote_version_id', v_qv.id,
    'quote_line_id', v_line.id,
    'override_target_key', p_override_target_key,
    'master_updated', p_also_update_master,
    'reset', p_reset_override
  );
end $$;

-- Block A RPC 2: + Save to Catalog (PROMOTE_MANUAL_LINE) & + New SKU (NEW_SKU) — строго DIRECTOR, старт в SHADOW_RUN
create or replace function public.rpc_n1_promote_manual_line_to_catalog(
  p_sku_code text,
  p_name text,
  p_cost_class public.cost_class,
  p_stage public.installation_stage default null,
  p_uom public.catalog_uom default 'PCS',
  p_client_price_cents bigint default 0,
  p_purchase_cost_cents bigint default 0,
  p_norm_minutes_tenths integer default 0,
  p_client_supplied boolean default false,
  p_warranty_clause_key text default null,
  p_catalog_sub_group text default null,
  p_quote_line_id uuid default null,
  p_reason text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := auth_guard.current_org_id();
  v_actor uuid := auth.uid();
  v_cat_id uuid;
  v_line public.quote_lines%rowtype;
  v_qv public.quote_versions%rowtype;
  v_action text := 'NEW_SKU';
  v_qv_id uuid := null;
  v_eff_norm integer := case when p_cost_class = 'FIELD_LABOR' then coalesce(p_norm_minutes_tenths, 0) else 0 end;
  v_eff_cost bigint := case when p_cost_class = 'MATERIAL_SUPPLY' and not coalesce(p_client_supplied, false) then coalesce(p_purchase_cost_cents, 0) else 0 end;
  v_eff_price bigint := case when coalesce(p_client_supplied, false) and p_cost_class = 'MATERIAL_SUPPLY' then 0 else coalesce(p_client_price_cents, 0) end;
begin
  if not auth_guard.session_is_live() or v_org is null then
    raise exception 'SessionRevoked' using errcode = '42501';
  end if;
  if not (auth_guard.has_perm('catalog.write') and auth_guard.has_perm('quote.price.write')) then
    raise exception 'PermissionDenied: catalog promotion requires DIRECTOR (catalog.write + quote.price.write)' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'ReasonRequired: catalog creation requires reason >= 3 chars' using errcode = 'P0001';
  end if;

  if p_quote_line_id is not null then
    select l.* into v_line from public.quote_lines l where l.id = p_quote_line_id and l.organization_id = v_org;
    if not found then
      raise exception 'QuoteLineNotFound' using errcode = 'P0001';
    end if;
    select v.* into v_qv from public.quote_versions v where v.id = v_line.quote_version_id and v.organization_id = v_org;
    if v_qv.status <> 'DRAFT' then
      raise exception 'HistoricalFreezeError: quote_versions % is frozen (%)', v_qv.id, v_qv.status using errcode = 'P0001';
    end if;
    v_action := 'PROMOTE_MANUAL_LINE';
    v_qv_id := v_qv.id;
  end if;

  insert into public.catalog_items (
    organization_id, sku_code, name, cost_class, stage, catalog_sub_group, uom,
    norm_minutes_tenths, norm_maturity_status, client_supplied, warranty_clause_key
  ) values (
    v_org, btrim(p_sku_code), btrim(p_name), p_cost_class, p_stage, p_catalog_sub_group, p_uom,
    v_eff_norm, 'SHADOW_RUN', coalesce(p_client_supplied, false), p_warranty_clause_key
  ) returning id into v_cat_id;

  insert into public.catalog_item_prices (catalog_item_id, organization_id, client_supplied, cost_class, client_price_cents)
  values (v_cat_id, v_org, coalesce(p_client_supplied, false), p_cost_class, v_eff_price);

  insert into public.catalog_item_costs (catalog_item_id, organization_id, client_supplied, cost_class, purchase_cost_cents)
  values (v_cat_id, v_org, coalesce(p_client_supplied, false), p_cost_class, v_eff_cost);

  if p_quote_line_id is not null then
    update public.quote_lines
       set catalog_item_id = v_cat_id,
           sku_code = btrim(p_sku_code),
           norm_maturity_status = 'SHADOW_RUN'
     where id = p_quote_line_id;
  end if;

  insert into public.catalog_price_audit_log (
    organization_id, catalog_item_id, sku_code, action_kind, source_quote_version_id,
    old_client_price_cents, new_client_price_cents,
    old_material_purchase_cents, new_material_purchase_cents,
    old_norm_minutes_tenths, new_norm_minutes_tenths,
    reason, actor_employee_id
  ) values (
    v_org, v_cat_id, btrim(p_sku_code), v_action, v_qv_id,
    null, v_eff_price,
    null, v_eff_cost,
    null, v_eff_norm,
    btrim(p_reason), v_actor
  );

  return v_cat_id;
end $$;
```

Таблица переходов `projects.signing_status`:

| Из \ В | `QUOTE_APPROVED` | `SIGNED` | `SIGNING_LOCKED` | `CONTRACT_VOID` | `OPEN` | `ARCHIVED` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `OPEN` | T2 (только в транзакции утверждения версии) | запрещено | T5 (триггер подписания соседа; `locked_from_status = 'OPEN'`) | запрещено | — | T9 |
| `QUOTE_APPROVED` | — | T3 (та же транзакция) | запрещено | запрещено | запрещено | запрещено |
| `SIGNED` | запрещено | — | запрещено | T8 (`DIRECTOR`, `reason`, `field_work_started_at IS NULL`) | запрещено | запрещено |
| `SIGNING_LOCKED` | восстановление `locked_from_status` только из T8 соседа | запрещено | — | запрещено | восстановление `locked_from_status` только из T8 соседа | T9 |
| `CONTRACT_VOID` | запрещено | запрещено | запрещено | — | запрещено | T9 |
| `ARCHIVED` | запрещено | запрещено | запрещено | запрещено | запрещено | — |

Таблица переходов `quote_versions.status`:

| Из \ В | `DRAFT` | `SENT` | `APPROVED` | `REJECTED` / `EXPIRED` | `SUPERSEDED` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `DRAFT` | правка строк, цен, корректировок | разрешено при `graph_solves.status` `OK` или `WARN`; устанавливается `frozen_at` | разрешено (`quote.approve`, прямое утверждение); `frozen_at`, `[CTR-01..03]`, `SIGNED` | запрещено | запрещено |
| `SENT` | запрещено (`HistoricalFreezeError`) | — | разрешено (`quote.approve`); `[CTR-01..03]`, `SIGNED`, соседи `SIGNING_LOCKED` | разрешено | автоматически при отправке `v(N+1)` |
| `APPROVED`, `REJECTED`, `EXPIRED`, `SUPERSEDED` | запрещено (`HistoricalFreezeError`); исправление — новая версия с `supersedes_version_id` | запрещено | запрещено | запрещено | запрещено |

### 14.6. `RLS`: включение, принуждение и политики

```sql
-- @invariant [INV-02] [INV-04]
-- Фабрика политик: select / insert / update / delete с проверкой организации, kill-switch и права has_perm
create or replace function public.fn_install_policies(
  t text, rd text, wr text[], cmds text[] default array['sel','ins','upd','del']) returns void
language plpgsql as $$
declare
  base text := 'organization_id = auth_guard.current_org_id() and auth_guard.session_is_live()';
  wr_expr text;
begin
  execute format('alter table %I enable row level security', t);
  execute format('alter table %I force row level security', t);
  if 'sel' = any(cmds) then
    execute format('create policy %I on %I for select to authenticated using (%s and auth_guard.has_perm(%L))',
                   'p_' || t || '_sel', t, base, rd);
  end if;
  if wr is not null then
    select string_agg(format('auth_guard.has_perm(%L)', p), ' or ') into wr_expr from unnest(wr) p;
    if 'ins' = any(cmds) then
      execute format('create policy %I on %I for insert to authenticated with check (%s and (%s))',
                     'p_' || t || '_ins', t, base, wr_expr);
    end if;
    if 'upd' = any(cmds) then
      execute format('create policy %I on %I for update to authenticated using (%s and (%s)) with check (%s and (%s))',
                     'p_' || t || '_upd', t, base, wr_expr, base, wr_expr);
    end if;
    if 'del' = any(cmds) then
      execute format('create policy %I on %I for delete to authenticated using (%s and (%s))',
                     'p_' || t || '_del', t, base, wr_expr);
    end if;
  end if;
end $$;

-- Инженерные таблицы графа и сметы без денег
select public.fn_install_policies(t, 'quote.read', array['quote.write','quote.draft.write'])
  from unnest(array['floors','rooms','plan_nodes','conduit_edges','conduit_wires','risers','openings','trays',
                    'tray_drop_nodes','distribution_boards','db_ways','led_drivers','led_strip_zones',
                    'staircase_units','bus_segments','saved_presets','quote_lines']) as t;
select public.fn_install_policies('quotes', 'quote.read', array['quote.write','quote.draft.write'], array['sel','ins','upd']);
-- floor_calibrations: append-only (чтение и вставка; UPDATE/DELETE блокирует trg_floor_calibrations_immutable)
select public.fn_install_policies('floor_calibrations', 'quote.read', array['quote.write','quote.draft.write'], array['sel','ins']);
select public.fn_install_policies('project_groups', 'quote.read', array['quote.clone','quote.write','quote.draft.write'], array['sel','ins','upd']);

-- Каталог
select public.fn_install_policies(t, 'catalog.read', array['catalog.write'])
  from unnest(array['catalog_items','point_assemblies','assembly_components','containment_assemblies']) as t;

-- Деньги: раздельные права на клиентские и закупочные суммы [INV-04]
select public.fn_install_policies('catalog_item_prices', 'quote.price.client.read',   array['quote.price.write']);
select public.fn_install_policies('catalog_item_costs',  'quote.price.purchase.read', array['quote.price.write']);
select public.fn_install_policies('quote_line_prices',   'quote.price.client.read',   array['quote.price.write']);
select public.fn_install_policies('quote_line_costs',    'quote.price.purchase.read', array['quote.price.write']);
select public.fn_install_policies('quote_version_totals','quote.price.client.read',   array['quote.price.write']);
select public.fn_install_policies('quote_version_overrides', 'quote.price.client.read', array['quote.draft.write','quote.price.write']);
select public.fn_install_policies('quote_version_cost_overrides', 'quote.price.purchase.read', array['quote.price.write']);
select public.fn_install_policies('catalog_price_audit_log', 'quote.price.purchase.read', array['catalog.write'], array['sel','ins']);
select public.fn_install_policies('quote_adjustments',   'quote.price.purchase.read', array['quote.adjust']);

-- Решения решателя и заявки Pass 1: только чтение и вставка, обновления нет
select public.fn_install_policies(t, 'quote.read', array['quote.solve'], array['sel','ins'])
  from unnest(array['graph_solves','resource_claims']) as t;

-- projects: создание только в статусе OPEN, подписание — только quote.sign
select public.fn_install_policies('projects', 'quote.read', null, array['sel']);
create policy p_projects_ins on projects for insert to authenticated
  with check (organization_id = auth_guard.current_org_id() and auth_guard.session_is_live()
              and signing_status = 'OPEN'
              and (auth_guard.has_perm('quote.write') or auth_guard.has_perm('quote.clone') or auth_guard.has_perm('quote.draft.write')));
create policy p_projects_upd on projects for update to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.session_is_live()
         and (auth_guard.has_perm('quote.write') or auth_guard.has_perm('quote.draft.write')))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.session_is_live()
              and (signing_status not in ('SIGNED','CONTRACT_VOID','ARCHIVED') or auth_guard.has_perm('quote.sign')));

-- quote_versions: утверждение только quote.approve
select public.fn_install_policies('quote_versions', 'quote.read', null, array['sel']);
create policy p_quote_versions_ins on quote_versions for insert to authenticated
  with check (organization_id = auth_guard.current_org_id() and auth_guard.session_is_live() and status = 'DRAFT'
              and (auth_guard.has_perm('quote.write') or auth_guard.has_perm('quote.draft.write')));
create policy p_quote_versions_upd on quote_versions for update to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.session_is_live()
         and (auth_guard.has_perm('quote.write') or auth_guard.has_perm('quote.draft.write')))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.session_is_live()
              and (status <> 'APPROVED' or auth_guard.has_perm('quote.approve')));

-- node1_snapshots: [CTR-01] читают квотные роли, [CTR-02] и [CTR-03] содержат деньги — только finance.pockets.read
alter table node1_snapshots enable row level security;
alter table node1_snapshots force row level security;
create policy p_node1_snapshots_sel on node1_snapshots for select to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.session_is_live()
         and ((kind = 'TASK_PROJECTION' and auth_guard.has_perm('quote.read'))
              or (kind in ('BUDGET_ALLOCATION','BILLING') and auth_guard.has_perm('finance.pockets.read'))));
create policy p_node1_snapshots_ins on node1_snapshots for insert to authenticated
  with check (organization_id = auth_guard.current_org_id() and auth_guard.session_is_live()
              and auth_guard.has_perm('quote.approve'));
```

Проверка в `pglite`-тестах выполняется под `SET LOCAL ROLE authenticated`: суперпользователь обходит `FORCE ROW LEVEL SECURITY`, поэтому тест под ним недействителен.

### 14.7. Проекции `ENGINEERING_VIEW` и `CLIENT_VIEW`

`ENGINEERING_VIEW` — представления с `security_invoker = true` над таблицами без денег; список колонок не содержит ни одного имени `*cents`. `CLIENT_VIEW` — представления только над утверждёнными версиями; содержат клиентские суммы, не содержат закупочных цен, норм и карманов. `DIRECTOR_VIEW` — прямой доступ к базовым таблицам.

```sql
-- ENGINEERING_VIEW: ноль денежных полей [INV-04]
create view engineering_view.quote_lines with (security_invoker = true) as
  select l.id, l.quote_version_id, l.line_no, l.stage, l.cost_class, l.catalog_sub_group, l.sku_code, l.description,
         l.room_id, l.floor_id, l.qty, l.uom, l.gangs_count, l.is_manual, l.norm_minutes_tenths,
         l.cancellation_status, l.client_supplied, l.source_claim_ids
    from quote_lines l;

create view engineering_view.catalog_items with (security_invoker = true) as
  select c.id, c.sku_code, c.name, c.cost_class, c.stage, c.catalog_sub_group, c.uom, c.norm_minutes_tenths,
         c.client_supplied, c.cancellation_status, c.is_active
    from catalog_items c;

create view engineering_view.graph_solves with (security_invoker = true) as
  select s.id, s.project_id, s.input_hash, s.output_hash, s.solver_version, s.rules_version_id, s.status, s.alerts, s.created_at
    from graph_solves s;

-- Живой pull-list: только ACTIVE_CONDUCTOR; PURGED_UNPULLED и RETAINED_DEAD_ISOLATED исключены из очереди протяжки
create view engineering_view.conduit_pull_list with (security_invoker = true) as
  select e.id as conduit_edge_id, e.project_id, e.floor_id, e.layer, e.diameter_mm, e.parallel_count, e.pull_status,
         w.id as wire_id, w.tag_code, w.role, w.csa_x10, w.bs_color, w.db_way_id, w.transit
    from conduit_edges e
    join conduit_wires w on w.conduit_edge_id = e.id
   where e.cancellation_status = 'ACTIVE' and w.conductor_disposition = 'ACTIVE_CONDUCTOR';

-- CLIENT_VIEW: клиентские цены утверждённой версии; строка скидки только при amount != 0
create view client_view.quote_lines with (security_invoker = true) as
  select l.quote_version_id, l.line_no, l.sku_code, l.description, l.qty, l.uom,
         p.unit_price_cents, p.line_total_cents, l.client_supplied,
         case when l.client_supplied then ci.warranty_clause_key end as warranty_clause_key
    from quote_lines l
    join quote_line_prices p on p.quote_line_id = l.id
    join quote_versions v on v.id = l.quote_version_id and v.status = 'APPROVED'
    left join catalog_items ci on ci.id = l.catalog_item_id
   where l.cancellation_status <> 'CANCELLED_PRE_START';

create view client_view.quote_adjustments with (security_invoker = true) as
  select a.quote_version_id, a.amount_cents, a.reason
    from quote_adjustments a
    join quote_versions v on v.id = a.quote_version_id and v.status = 'APPROVED'
   where a.amount_cents <> 0;

create view client_view.quote_header with (security_invoker = true) as
  select v.id as quote_version_id, v.version_no, v.total_modular_gangs, t.subtotal_cents, t.adjustments_cents, t.total_cents
    from quote_versions v join quote_version_totals t on t.quote_version_id = v.id
   where v.status = 'APPROVED';

revoke all on all tables in schema engineering_view, client_view from public, anon;
grant usage on schema engineering_view, client_view to authenticated;
grant select on all tables in schema engineering_view, client_view to authenticated;
```

### 14.8. Матрица RLS: роли × таблицы

Обозначения: `R` — чтение, `W` — чтение и запись, `W*` — запись только в черновиках (`quote.draft.write`), `I` — только чтение и вставка, `—` — запрет (`0 rows`). Роли `Apr`, `EM`, `E`, `AE` не имеют прямого доступа к таблицам `Node 1` и получают задачи слепком `[CTR-01]` через `Node 2`.

| Таблица | `Apr`/`EM`/`E`/`AE` | `EE` | `ESTIMATOR` | `SUPERVISOR` | `DIRECTOR` | `ACCOUNTANT` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `projects`, `project_groups`, `quotes` | — | `W` | `W*` | `R` | `W` (`quote.sign`) | `R` |
| `floors`, `rooms`, `saved_presets` | — | `W` | `W*` | `R` | `W` | `R` |
| `plan_nodes`, `distribution_boards`, `db_ways` | — | `W` | `W*` | `R` | `W` | `R` |
| `led_drivers`, `led_strip_zones`, `staircase_units` | — | `W` | `W*` | `R` | `W` | `R` |
| `conduit_edges`, `conduit_wires`, `risers`, `trays`, `tray_drop_nodes` | — | `W` | `W*` | `R` | `W` | `R` |
| `openings`, `bus_segments` | — | `W` | `W*` | `R` | `W` | `R` |
| `resource_claims`, `graph_solves` | — | `I` | `I` | `R` | `I` | `R` |
| `floor_calibrations` (append-only) | — | `I` | `I` | `R` | `I` | `R` |
| `catalog_items`, `point_assemblies`, `assembly_components`, `containment_assemblies` | — | `R` | `R` | `R` | `W` | `R` |
| `catalog_item_prices` (клиентские цены) | — | — | `R` | — | `W` | `R` |
| `catalog_item_costs` (закупка) | — | — | — | — | `W` | `R` |
| `quote_versions` | — | `W` (`DRAFT`) | `W*` | `R` | `W` (`APPROVED`: `quote.approve`) | `R` |
| `quote_lines` (без денег) | — | `W` | `W*` | `R` | `W` | `R` |
| `quote_line_prices`, `quote_version_totals` | — | — | `R` | — | `W` | `R` |
| `quote_version_overrides` (клиентская цена / норма `DRAFT`) | — | — | `W*` | — | `W` | `R` |
| `quote_line_costs`, `quote_version_cost_overrides` (закупка `DRAFT`) | — | — | — | — | `W` | `R` |
| `catalog_price_audit_log` (append-only) | — | — | — | — | `I` | `R` |
| `quote_adjustments` | — | — | — | — | `W` (`quote.adjust`) | `R` |
| `node1_snapshots` `TASK_PROJECTION` `[CTR-01]` | — | `R` | `R` | `R` | `I` | `R` |
| `node1_snapshots` `BUDGET_ALLOCATION` `[CTR-02]`, `BILLING` `[CTR-03]` | — | — | — | — | `I` | `R` |
| `engineering_view.*` | — | `R` | `R` | `R` | `R` | `R` |
| `client_view.quote_lines`, `client_view.quote_header` | — | — | `R` | — | `R` | `R` |
| `client_view.quote_adjustments` | — | — | — | — | `R` | `R` |

Согласованность с `00_MASTER_CONTEXT.md`, раздел 6.2: `quote.%` — `EE` `W`, `ESTIMATOR` `W` (черновик), `SUPERVISOR` `R`; `quote.price.%` — `ESTIMATOR` `R` (клиентские), `DIRECTOR` `W`, `ACCOUNTANT` `R`; `catalog.%` — `DIRECTOR` `W`, остальные допущенные `R`; `finance.pockets.%` — `DIRECTOR` `W`, `ACCOUNTANT` `R` (итоги). Расчёт цен строк (`quote_line_prices`, `quote_line_costs`) выполняет серверная процедура компиляции `Domain 6` с ключом `quote.price.write`; роль `ESTIMATOR` получает результат только на чтение.

### 14.9. Индекс обратных тегов

| Тег | Где применён в разделе 14 |
| :--- | :--- |
| `[INV-01]` | `*_cents bigint`, `*_bps integer`, `norm_minutes_tenths`, `z_*_mm integer`; отсутствие `numeric` |
| `[INV-02]` | `organization_id`, `gen_uuid_v7()`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, `auth_guard.session_is_live()` в каждой политике |
| `[INV-03]` | `trg_quote_versions_immutable`, `trg_quote_versions_approve_gate`, `trg_*_frozen_parent`, `trg_graph_solves_immutable`, `trg_resource_claims_immutable`, `trg_node1_snapshots_immutable` |
| `[INV-04]` | `catalog_item_prices` / `catalog_item_costs` / `quote_line_prices` / `quote_line_costs` / `quote_version_totals`; `ENGINEERING_VIEW`; проверка отсутствия `_cents` в `[CTR-01]` |
| `[INV-07]` | `resource_claims`, `graph_solves`, `conduit_edges`, `conduit_wires`, `bus_segments`; составные ключи `led_drivers` / `led_strip_zones` |
| `[INV-08]` | `cost_class not null` в `catalog_items` и `quote_lines`; `CHECK` чистоты по классам; `catalog_item_costs`, `quote_line_costs` |
| `[CTR-01]` | `node1_snapshots.kind = 'TASK_PROJECTION'`, `openings.status` |
| `[CTR-02]` | `node1_snapshots.kind = 'BUDGET_ALLOCATION'` |
| `[CTR-03]` | `node1_snapshots.kind = 'BILLING'` |
| `[CTR-05]` | `openings.status` (`BUILDER_HOLE_READY`), `staircase_units.steps_*` |
| `[CTR-08]` | `projects.rules_version_id`, `quote_versions.rules_version_id`, `graph_solves.rules_version_id` |
