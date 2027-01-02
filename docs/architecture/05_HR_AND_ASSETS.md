# 05_HR_AND_ASSETS — Node 5: HR & Assets (Слой L1)

> **Статус:** канонический документ `Node 5` (`5. HR & Assets`) платформы `DOS:CGM` `v1.0`.
> **Владеет:** `organizations`, `employees` и всем ядром идентичности (реестр — `00_MASTER_CONTEXT.md` §4.2), 9 ролями, допусками к этапам, лицензиями `ETEK / EAC`, табелем `ON_SHIFT`, `employer_burden_bps`, эскалацией по эффективности, активами, транспортом и калиброванными приборами.
> **Не дублирует:** инварианты `[INV-01]`..`[INV-09]`, контракты `[CTR-01]`..`[CTR-08]` и матрицу ролей §6.2 — они живут в `00_MASTER_CONTEXT.md`; здесь на них ссылки по ID. Формулы зарплаты, `bonus_debt`, `unrecovered_loss`, `itr_time_entries` — `03_MOTIVATION_AND_7POCKETS_LEDGER.md`. Замеры норм `norm_benchmark_sessions` и чек-листы `Контур Б (milestone_checklist)` — `02_FIELD_EXECUTION_PWA.md`.

---

## 1. Назначение и границы узла

`Node 5` отвечает на пять вопросов: **кто** работает в организации (роль, грейд, пара), **что ему разрешено** (права `auth_guard.has_perm()`, допуск к этапам `STAGE_1_BOXES`..`STAGE_6_TESTING_EAC`, лицензии), **как он оплачивается** (профиль `employee_comp_profiles`, статутный `employer_burden_bps`), **чем он пользуется** (телефон, автомобиль, прибор) и **когда доступ прекращается** (0-секундный kill-switch).

| Блок | Таблицы `Node 5` | Раздел |
| :--- | :--- | :--- |
| Тенант и членство | `organizations`, `employees`, `role_permissions` | §2, §3, §10 |
| Грейды и оплата | `employee_grade_history`, `employee_comp_profiles` | §2.4, §2.5 |
| Допуски и лицензии | `stage_admission_rules`, `employee_licenses` | §5, §6 |
| Табель | `attendance_shifts` | §7 |
| Burden | `employer_burden_components` | §8 |
| Эскалация и увольнение | `performance_escalations`, `pip_plans`, `employee_offboardings` | §4.4, §9 |
| Активы | `assets`, `asset_assignments`, `vehicles`, `test_instruments`, `instrument_calibrations` | §11, §12 |
| Аудит и слепки | `hr_audit_log`, `node5_snapshots` | §3.5, §13 |

Правила границ узла:

1. Любой другой узел ссылается на `Node 5` только через `organizations(id)`, `employees(id)` и слепок `[CTR-07]` `workforce_snapshot`. Таблицы узла другим узлам не читаются.
2. Складской учёт не ведётся: ни остатков в фургонах, ни расходников, ни барабанов кабеля. Учитываются только сериализованные единицы (`serial_number`) — телефоны, автомобили, инструменты, приборы.
3. Денежные поля узла (`*_cents` в `employee_comp_profiles`, `ceiling` в `employer_burden_components`) видимы только `DIRECTOR` (и `ACCOUNTANT` для burden) по `[INV-04]`; все остальные таблицы узла денег не содержат, поэтому проекция `ENGINEERING_VIEW` над ними содержит ноль `*_cents`.
4. Любое кадровое решение — смена грейда, комп-профиля, допуска вне матрицы, эскалация, увольнение — проходит статус `PENDING_APPROVAL` и фиксируется с `reason` в append-only `hr_audit_log` (`[INV-06]`). ИИ в кадровых решениях, допусках и расчёте burden не участвует.
5. Все ставки и пороги читаются из `Rules Engine` (`[CTR-08]`, список ключей — §14); значения в коде и в DDL не зашиваются.

---

## 2. Единая модель ролей и грейдов

### 2.1. Таблица ролей

Роль — единственный классификатор сотрудника: у полевой линейки роль равна грейду (`Apr` → `EM` → `E` → `AE`), `EE` — инженерный грейд, остальные роли — функциональные. Колонка `employees.role` (enum `employee_role`) содержит ровно 9 значений.

| Роль | `grade_rank` | Содержание | `pay_mode` | `base_daily_rate_cents` (эталон `Rules Engine`) | Особые поля `employees` |
| :--- | :---: | :--- | :--- | ---: | :--- |
| `Apr` | `0` | Ученик под надзором | `PIECEWORK_WITH_BASE_FLOOR` | `5000` (от 50 EUR / 8 ч) | `learning_incentive_eligible` (`Apr` и `EM`) |
| `EM` | `1` | Помощник на массовых операциях | `PIECEWORK_WITH_BASE_FLOOR` | `8500` (~85 EUR / 8 ч) | `paired_lead_id` → `E` или `AE`; `learning_incentive_eligible` (`Apr` и `EM`) |
| `E` | `2` | Самостоятельный электромонтажник | `PIECEWORK_WITH_BASE_FLOOR` | `10000` (~100 EUR / 8 ч) | — |
| `AE` | `3` | Ведущий мастер: сложные щиты, ведение участка, аварийные вызовы, надзор за `PIP` | `PIECEWORK_WITH_BASE_FLOOR` | `12000` (~120 EUR / 8 ч) | — |
| `EE` | `4` | Инженер: топология щитов, пусконаладка, приборные испытания `STAGE_6_TESTING_EAC` | `HOURLY_PLUS_QUALITY_BONUS` | нет; эталон `hourly_rate_cents = 3000` | лицензия `ETEK_REGISTRATION` |
| `ESTIMATOR` | — | Сметчик | `HOURLY_PLUS_QUALITY_BONUS` | нет; эталон `hourly_rate_cents = 2200` | — |
| `SUPERVISOR` | — | Супервайзер приёмки (`qa.%`) | `HOURLY_PLUS_QUALITY_BONUS` | нет; эталон `hourly_rate_cents = 1800` | — |
| `DIRECTOR` | — | Директор / владелец | `MANAGEMENT_FIXED` | нет (`monthly_fixed_cents`) | — |
| `ACCOUNTANT` | — | Бухгалтер | `MANAGEMENT_FIXED` | нет (`monthly_fixed_cents`) | — |

- **Эталонные ставки** (`reference_base_daily_rate_cents.<role>` для полевой линейки и `reference_hourly_rate_cents.<role>` для ИТР в `Rules Engine`; значения в таблице — `Apr 5000`, `EM 8500`, `E 10000`, `AE 12000` центов за 8-часовой день и `EE 3000`, `ESTIMATOR 2200`, `SUPERVISOR 1800` центов в час) подставляются как значения по умолчанию при создании профиля; фактическая контрактная база хранится в `employee_comp_profiles.base_daily_rate_cents` (`BigInt` в центах, `8 ч = standard_day_hours`).
- `pay_mode` определён ролью (триггер `hr.comp_profile_guard`): `Apr`/`EM`/`E`/`AE` → `PIECEWORK_WITH_BASE_FLOOR`; `EE`/`ESTIMATOR`/`SUPERVISOR` → `HOURLY_PLUS_QUALITY_BONUS`; `DIRECTOR`/`ACCOUNTANT` → `MANAGEMENT_FIXED` (фиксированное месячное вознаграждение, `Node 3` включает его в ведомость брутто без бонусных формул).
- Формула смены `PIECEWORK_WITH_BASE_FLOOR`, `escrow_hold`, `bonus_debt` и ИТР-бонус — `03`; `Node 5` хранит только исходные параметры профиля.

### 2.2. `employees` — единственный источник членства

1. Человек является членом организации ровно тогда, когда у него есть строка в `employees` с `organization_id` и статусом `ACTIVE` / `ON_LEAVE` / `SUSPENDED` / `OFFBOARDING`. Других списков участников (в `Node 1..4`) нет.
2. `employees.id` совпадает с идентификатором учётной записи `auth` (`auth.uid()`); `auth_guard.has_perm()` разрешает права только через эту строку и таблицу `role_permissions`.
3. Все узлы ссылаются на `employees(id)` внешним ключом; физическое удаление запрещено (права `DELETE` не выдаются) — завершение работы переводит строку в `ARCHIVED`.
4. Платформа не хранит национальный идентификатор, банковские реквизиты, адрес, дату рождения и медицинские данные (минимизация `GDPR`); эти данные остаются в `CyBooks`.

| `employment_status` | Смысл | Доступ (`session_is_live()`) |
| :--- | :--- | :--- |
| `ACTIVE` | Работает | да |
| `ON_LEAVE` | Отпуск, больничный | да (допуски к этапам приостановлены) |
| `SUSPENDED` | Временное отстранение директором | нет (`access_revoked_before = now()`) |
| `OFFBOARDING` | Принято решение о прекращении, идёт передача активов | да, до исполнения увольнения |
| `ARCHIVED` | Работа прекращена | нет навсегда (`access_revoked_before = infinity`) |

### 2.3. `EM`: пара с ведущим

- `employees.paired_lead_id` обязателен для рабочей смены `EM` и допустим **только** для роли `EM` (`CHECK`).
- Ведущий пары — активный сотрудник той же организации с ролью `E` или `AE` (триггер `hr.employees_guard` проверяет роль и статус; сменить пару может только `DIRECTOR`).
- Пока пара не назначена или ведущий не `ACTIVE`, допуск `EM` в `hr.check_stage_admission()` равен `DENY`; назначение задач `EM` возможно только вместе с его `paired_lead_id` (подробно — §5.3).
- `Apr` пары не имеет: его надзор — любой `E`/`AE` с допуском `FULL` к этапу на той же задаче (§5.3).

### 2.4. `employee_comp_profiles`

- Профиль версионируется: строка соответствует периоду `effective_from..effective_to`, новая версия закрывает прежнюю (`effective_to = effective_from − 1 день`).
- Суммы и режим неизменяемы после вставки; допустимы только переходы `PENDING_APPROVAL → APPROVED | REJECTED` и закрытие периода (триггер).
- **Защита базы (`[INV-05]`):** профиль с `base_daily_rate_cents` ниже действующего принимается к утверждению только при заполненном `employee_consent_ref` (ссылка на подписанное работником дополнение к договору). Односторонних снижений базы в схеме нет.
- `HOURLY_PLUS_QUALITY_BONUS`: `hourly_rate_cents` и `itr_quality_bonus_cap_bps` (максимум бонуса к начисленным часам; значение задаёт `DIRECTOR`, в `[0, 10000]`).
- Профиль `Apr` и `EM` содержит `probation_until` (учебный период); `learning_incentive_eligible` берётся из `employees` (`role in ('Apr','EM')`).
- В `[CTR-07]` уходит ссылка `comp_profile_ref` и (только для `Node 3`) суммы профиля.

### 2.5. История грейдов

`employee_grade_history` — append-only (`trg_employee_grade_history_immutable`, `[INV-03]`). Строка создаётся триггером `hr.employees_grade_history()` при `INSERT` сотрудника (`HIRE`) и при любой смене `employees.role`.

| `change_kind` | Когда | Обязательное |
| :--- | :--- | :--- |
| `HIRE` | Создание сотрудника | — |
| `PROMOTION` | Повышение грейда (`Apr → EM → E → AE`) | `reason`, `approved_by` (`DIRECTOR`) |
| `ROLE_CHANGE` | Смена функции (например, `AE → SUPERVISOR`) | `reason`, `approved_by` |
| `GRADE_DOWNGRADE` | Исход эскалации (§9) | `escalation_id`, `reason` |

Повышение — решение человека: `DIRECTOR` вызывает `hr.change_role()` с `reason`; подтверждающими данными служат принятые этапы, процент переделок и замеры `norm_benchmark_sessions`, но формулы автоповышения не существует.

### 2.6. Правила ростера ИТР (`ESTIMATOR`, `SUPERVISOR`, `EE`)

1. Режим оплаты — только `HOURLY_PLUS_QUALITY_BONUS`; в профиле обязателен `hourly_rate_cents`.
2. ИТР не входят в `task_crew_splits` и не получают сдельных минут: допуск к исполнению задач `STAGE_1..STAGE_5` равен `NONE` (§5.2); `EE` участвует в `STAGE_4_DB_ENCLOSURES` и `STAGE_6_TESTING_EAC` как инженер приёмки, часы фиксируются в `itr_time_entries`.
3. Каждый час ИТР привязан к артефакту (`quote_version_id`, веха, протокол `STAGE_6_TESTING_EAC`, визит `NEED_INSPECTION`); `Node 5` поставляет в `Node 3` только ростер, роль и `hourly_rate_cents` (`[CTR-07]`); распределение часов между `5. Engineering & Supervision` и `6. Company Expenses` — `03`.
4. Представление `v_itr_roster` (§15.6) даёт `Node 3` и `DIRECTOR` список активных ИТР без денежных полей.
5. `ESTIMATOR` не видит `finance.payroll.%`, `finance.comp.%`, `finance.ar.%`, `finance.cybooks.%` (`[INV-04]`); `hourly_rate_cents` других сотрудников для него недоступен.
6. Бонус за качество (`itr_quality_bonus`) утверждает `DIRECTOR` (`PENDING_APPROVAL → APPROVED`); `Node 5` хранит лишь `itr_quality_bonus_cap_bps`.
7. `EE` подписывает документы `STAGE_6_TESTING_EAC` и `STAGE_4_DB_ENCLOSURES` только при действующей лицензии `ETEK_REGISTRATION` (§6).

### 2.7. Уровень доверия `trust_level` (`HIGH_TRUST_BENCHMARK`) и вход BYOD (`SSO + WebAuthn`)

1. Каждый сотрудник имеет атрибут `employees.trust_level public.employee_trust_level NOT NULL DEFAULT 'STANDARD_TRUST'` (`00_MASTER_CONTEXT.md` §4.3: `'STANDARD_TRUST'`, `'VERIFIED_TRUST'`, `'HIGH_TRUST_BENCHMARK'`).
2. Повышение или понижение `trust_level` (включая присвоение `'HIGH_TRUST_BENCHMARK'`) выполняется **строго решением `DIRECTOR`** через `hr.set_trust_level(employee_id, trust_level, reason)` с обязательной записью `reason` в append-only `hr_audit_log` и немедленным выпуском слепка `[CTR-07]` (`trigger_reason = 'TRUST_LEVEL_CHANGE'`).
3. Только сотрудники со статусом `trust_level = 'HIGH_TRUST_BENCHMARK'` допускаются к назначению на задачи с новыми или стартовыми нормами `norm_maturity_status = 'SHADOW_RUN'` (§4.3).
4. **Аутентификация BYOD без лишних киоск-PIN колонок:** поскольку основным полевым клиентом служит личный смартфон сотрудника (`BYOD_PERSONAL_PWA` в `Android Chrome` и `iOS Safari`, `02` разд. 2.1), дополнительные колонки киоск-PIN в `employees` не создаются — используется единый вход `Google Workspace SSO` / magic link `Supabase Auth` с опциональной привязкой нативной биометрии смартфона (`WebAuthn / Passkey`: Face ID / отпечаток пальца).

---

## 3. 0-секундный kill-switch

### 3.1. Механизм

```
 JWT (Supabase Auth)                         employees
 +---------------------+                +-----------------------------+
 | sub  = employees.id |                | access_revoked_before       |
 | iat  = время выдачи |  сравнение на  | employment_status           |
 +----------+----------+  КАЖДОМ запросе+--------------+--------------+
            |                                         |
            +---------> auth_guard.session_is_live() <+
                              |
        live  <=>  access_revoked_before IS NULL
                   OR access_revoked_before <= to_timestamp(iat)
                              |
                    auth_guard.has_perm(key)  =  session_is_live() AND role_permissions(role)
                              |
                         RLS policies (все таблицы всех узлов)
```

- Проверка выполняется внутри политик `RLS`, поэтому запрет вступает в силу на следующем же SQL-запросе уже открытой сессии; кэшей и фоновых синхронизаций между действием директора и блокировкой нет.
- Токен, выданный **до** `access_revoked_before`, мёртв. Токен, выданный **после**, живой — это позволяет принудительно завершить все сессии (например, при потере телефона) без блокировки новой аутентификации.
- Постоянный запрет — `access_revoked_before = 'infinity'`: ни один `iat` не достигает этого значения.
- Для временного отзыва `hr.revoke_access()` ставит `date_trunc('second', clock_timestamp()) + 1 секунда`, чтобы граница не попала внутрь секунды выдачи нового токена (`iat` хранится с точностью до секунды).
- `access_revoked_before` монотонно не убывает (триггер `hr.employees_guard`); понижение допустимо только через `hr.reinstate_employee()` (`dos.reinstate = on`, `reason`, `DIRECTOR`).
- Функции `auth_guard.*` — `SECURITY DEFINER`, владелец — роль миграции с атрибутом `BYPASSRLS` (в `Supabase` — `postgres`, в `pglite` — суперпользователь), `search_path = ''`. Это исключает рекурсию политик `employees` ↔ `has_perm()`; сами таблицы с `FORCE ROW LEVEL SECURITY` проверяются на роли `authenticated`.
- Защита второго контура (выполняет `Edge Function` `hr_offboard_employee`): `auth.admin.signOut(user, 'global')` и бан учётной записи `auth` — на случай обращения к `Storage` / `TUS` по ещё не просроченному токену.

### 3.2. Функции проверки

| Функция | Контракт |
| :--- | :--- |
| `auth_guard.session_is_live()` | `boolean`: строка `employees` с `id = auth.uid()` существует, статус не `ARCHIVED`, `login_enabled`, и `access_revoked_before is null or access_revoked_before <= to_timestamp(iat)` |
| `auth_guard.current_org_id()` / `auth_guard.org_id()` | `uuid` организации живой сессии (`org_id()` — каноническая обёртка над `current_org_id()` для всех узлов `Nodes 1..5`), иначе `NULL` |
| `auth_guard.is_on_shift(employee_id uuid, at timestamptz)` | `boolean`: наличие открытой смены `ON_SHIFT` сотрудника на момент `at` (`[INV-06]`, `[INV-09]`) |
| `auth_guard.my_role()` | `employee_role` живой сессии, иначе `NULL` |
| `auth_guard.has_perm(permission_key text)` | `boolean`: сессия жива и роль имеет грант в `role_permissions` (§10.1–10.2) |

### 3.3. Поток увольнения (`employee_offboardings`)

```
 DIRECTOR              Node 5 (employees, assets)                 Node 3 (Ledger)
    |                                                                  |
    | 1. hr.request_offboarding(kind, date, reason)                    |
    |------> employee_offboardings.status = PENDING_APPROVAL           |
    | 2. hr.approve_offboarding(id, reason)  -> APPROVED               |
    |------> employees.employment_status = OFFBOARDING                 |
    |                                                                  |
    | 3. Возврат активов: asset_assignments.returned_at (+ condition_in)
    |                                                                  |
    | 4. hr.execute_offboarding(id) в одной транзакции:                |
    |    - employees.employment_status = ARCHIVED, terminated_on       |
    |    - employees.access_revoked_before = 'infinity'  (kill-switch) |
    |    - телефоны сотрудника: remote_wipe_requested_at = now()       |
    |    - закрытие открытых PIP (ABORTED), открытых смен (AUTO_CLOSED)|
    |    - hr_audit_log (reason) + pg_notify('node5_snapshot_requested')
    |------> node5_snapshots (CTR-07): access_revoked_before=infinity  |
    |                                                  ------------->  |
    |                                   5. final slip closeout (03 §5.3):
    |                                      - почасовая база и статутные выплаты 100% неприкосновенны [P0/P2]
    |                                      - единый зачёт <= 5000 bps (50% floor) финальных AVAILABLE-бонусов [P3]
    |                                      - непокрытый остаток -> PENDING_APPROVAL DEBT_WRITE_OFF (unrecovered_loss)
```

Передача `Node 5 → Node 3` идёт только через слепок: значение `employees[].access_revoked_before = infinity` вместе с `terminated_on` в `workforce_snapshot` (`[CTR-07]`) запускает в `Node 3` двухшаговое закрытие финального расчётного листа (`03` §5.3):
1. Отработанная почасовая база и законные статутные выплаты остаются на `100 %` неприкосновенными (`[P0] / [P2]`), а из финальных одобренных бонусов к выплате (`AVAILABLE`) удерживается **не более единого потолка `debt_recovery_cap_bps` (`5000 bps` = `50 %`, целочисленный `floor`, `[P3]`)** — уходящий сотрудник также гарантированно сохраняет минимум `50 %` заработанного финального бонуса (с маршрутизацией удержанной части в `3. Buffer / AWP` открытого `origin_project_id` либо в `6. Company Expenses`, если `origin_project_id` уже `SETTLED`).
2. Весь оставшийся непокрытый перенос закрывается внутри компании записью `DEBT_WRITE_OFF` (`PENDING_APPROVAL` → `APPROVED`, утверждает `DIRECTOR` с `reason`) как итоговый `unrecovered_loss` — без повторного удара по `P&L`, поскольку дефицит уже списан в `3. Buffer / AWP` `origin_project_id` в момент переделки. `Node 5` сам `bonus_debt` не читает и не изменяет. Последний расчётный лист (`payslip`) после `ARCHIVED` выдаётся `DIRECTOR`/`ACCOUNTANT` экспортом (`finance.payroll`), так как доступ самого работника закрыт.

**Таблица состояний `employment_status`:**

| Из | В | Кто / условие |
| :--- | :--- | :--- |
| `ACTIVE` | `ON_LEAVE` | `DIRECTOR`, отпуск / больничный |
| `ON_LEAVE` | `ACTIVE` | `DIRECTOR`, возврат |
| `ACTIVE`, `ON_LEAVE` | `SUSPENDED` | `DIRECTOR`, `reason`; одновременно `hr.revoke_access()` |
| `SUSPENDED` | `ACTIVE` | `hr.reinstate_employee()` (`reason`) |
| `ACTIVE`, `ON_LEAVE`, `SUSPENDED` | `OFFBOARDING` | утверждённый `employee_offboardings` |
| `OFFBOARDING` | `ARCHIVED` | `hr.execute_offboarding()` (необратимо; повторный приём — новая строка `employees`) |

Защита от потери управления: триггер `hr.employees_guard` запрещает отзыв, смену роли или архивацию последнего активного `DIRECTOR` организации (`LastDirectorProtected`).

### 3.4. BYOD-смартфоны, опциональные корпоративные устройства и kill-switch

На личных BYOD-смартфонах сотрудников (`BYOD_PERSONAL_PWA` в `Android Chrome` и `iOS Safari`) MDM-агенты не устанавливаются: 0-секундный kill-switch мгновенно блокирует JWT на уровне `RLS` и возвращает `SESSION_REVOKED` на следующем же запросе `rpc_v1_sync_field_mutations`, после чего PWA выполняет `PURGED_REVOKED` и стирает все локальные хранилища `IndexedDB` (`02` разд. 2.4). Если за сотрудником дополнительно числится выданный корпоративный актив `asset_kind = 'PHONE'` (резервный аппарат или планшет верстака `BENCH_DRAWING_VIEWER`), открытая строка `asset_assignments` получает `assets.remote_wipe_requested_at` при постоянном отзыве.

### 3.5. Аудит

`hr_audit_log` — append-only (`trg_hr_audit_log_immutable`), читается только `DIRECTOR` (`audit.read`). Каждая запись содержит `actor_employee_id`, `action`, `subject_table`, `subject_id`, `before_state`, `after_state`, `entry_source` (`HUMAN_ACTION` / `SYSTEM_ENGINE`), `approval_status` (общий ENUM `00_MASTER_CONTEXT` §4.3: `PENDING_APPROVAL` / `APPROVED` / `REJECTED`; у записей `SYSTEM_ENGINE` — `NULL`, так как детерминированная запись движка не требует подписи человека `[INV-06]`) и обязательный `reason` (`CHECK length >= 3`). Причина передаётся в сессионную переменную `dos.change_reason` внутри RPC-функций; триггер `hr.audit_row('strict')` отклоняет решения без причины (`ReasonRequired`). События, влияющие на выплаты, отражаются в `payroll_audit_log` узла `Node 3` его собственными триггерами по слепку `[CTR-07]`.

---

## 4. Матрица назначений: общие правила

### 4.1. Допуск проверяется в трёх местах

| Место | Что проверяет |
| :--- | :--- |
| `Node 1` (`[CTR-01]`) | у каждой задачи есть `required_grade`; при выборе исполнителя сверяется с `stage_admission[]` из `[CTR-07]` |
| `Node 2` (PWA) | при назначении / самоназначении применяется чистая функция допуска (зеркало `hr.check_stage_admission()` в TypeScript, паритетные тесты в `Vitest`); офлайн используется последний слепок |
| `Node 5` | эталонная SQL-функция `hr.check_stage_admission()` и политики таблиц узла |

### 4.2. Вердикты допуска

| Вердикт | Значение | Действие приложения |
| :--- | :--- | :--- |
| `ALLOW` | допуск соблюдён | назначение выполняется |
| `WARN` | нарушение при `gating_mode = SOFT_WARNING` | предупреждение в карточке; назначение возможно только `SUPERVISOR` или `DIRECTOR` с `reason`, запись в `hr_audit_log` |
| `DENY` | нарушение при `gating_mode = HARD_GATE`, нет лицензии, статус не `ACTIVE`, нет ведущего | назначение невозможно; обход — только повышение грейда / новая лицензия / новая версия матрицы |

### 4.3. Что задаёт какое правило

- Матрица допуска — по ролям и этапам (§5).
- Требование лицензии — всегда `HARD_GATE`, независимо от матрицы (§6).
- Калибровка прибора — всегда `HARD_GATE` на выбор прибора (§12).
- **Шлюз обкатки норм `SHADOW_RUN` (`HARD_BLOCK` `SHADOW_RUN_TRUST_REQUIRED`):** назначение и старт задачи со статусом `norm_maturity_status = 'SHADOW_RUN'` разрешены **строго** сотрудникам с `employees.trust_level = 'HIGH_TRUST_BENCHMARK'`; для `'STANDARD_TRUST'` и `'VERIFIED_TRUST'` возвращается `DENY` с кодом `HARD_BLOCK` `SHADOW_RUN_TRUST_REQUIRED` (никаких `SOFT_WARNING` для `SHADOW_RUN` нет).
- **Предохранитель `STAND_DOWN_ACTIVE` (`P0 <-> P1`):** если проект находится в `projects.stand_down_status = 'STAND_DOWN_ACTIVE'`, открытие **новых** смен `CLOCK_IN` и назначение новых активных стартов на этот проект отклоняются кодом `STAND_DOWN_ACTIVE`, при этом сотрудники, уже находящиеся в `ON_SHIFT`, спокойно дорабатывают смену, сдают чек-листы и штатно выполняют `CLOCK_OUT` (`P0`).

### 4.4. Эскалация и допуск

Пока у сотрудника открыт `pip_plans.status = 'ACTIVE'`, любой допуск `FULL` понижается до `SUPERVISED` с обязательным ведущим — `pip_plans.supervising_ae_id` (§9).

---

## 5. Матрица допуска к этапам

### 5.1. Определения

| Поле `stage_admission_rules` | Значения | Смысл |
| :--- | :--- | :--- |
| `admission` | `FULL` | работает самостоятельно |
| | `SUPERVISED` | только при наличии ведущего с `FULL` допуском на той же задаче (для `EM` — именно `paired_lead_id`) |
| | `NONE` | не допущен |
| `gating_mode` (`NULL` для `FULL`) | `SOFT_WARNING` | при нарушении — вердикт `WARN` (обход с `reason`) |
| | `HARD_GATE` | при нарушении — вердикт `DENY` |
| `self_assign_allowed` | `boolean` | вправе брать задачу из очереди сам; допустимо только при `FULL` |
| `required_license_kind` | `license_kind` или `NULL` | действующая лицензия обязательна (всегда `HARD_GATE`) |

### 5.2. Матрица по умолчанию (значения `Rules Engine`, настраиваются `DIRECTOR`)

Ячейка: `допуск / режим`; `SUP` — `SUPERVISED`, `SOFT` — `SOFT_WARNING`, `HARD` — `HARD_GATE`, `FULL*` — `FULL` с `self_assign_allowed = true`.

| Роль | `STAGE_1_BOXES` | `STAGE_2_CONTAINMENT` | `STAGE_3_CABLING` | `STAGE_4_DB_ENCLOSURES` | `STAGE_5_SECOND_FIX` | `STAGE_6_TESTING_EAC` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `Apr` | `SUP / SOFT` | `SUP / SOFT` | `SUP / SOFT` | `NONE / SOFT` | `NONE / SOFT` | `NONE / HARD` |
| `EM` | `SUP / SOFT` | `SUP / SOFT` | `SUP / SOFT` | `NONE / SOFT` | `NONE / SOFT` | `NONE / HARD` |
| `E` | `FULL*` | `FULL*` | `FULL*` | `SUP / SOFT` | `FULL*` | `NONE / HARD` |
| `AE` | `FULL*` | `FULL*` | `FULL*` | `FULL*` | `FULL*` | `SUP / HARD` |
| `EE` | `NONE / SOFT` | `NONE / SOFT` | `NONE / SOFT` | `FULL` + `ETEK_REGISTRATION` | `NONE / SOFT` | `FULL` + `ETEK_REGISTRATION` |
| `ESTIMATOR` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` |
| `SUPERVISOR` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` |
| `DIRECTOR` | `NONE / SOFT` | `NONE / SOFT` | `NONE / SOFT` | `NONE / SOFT` | `NONE / SOFT` | `NONE / SOFT` |
| `ACCOUNTANT` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` | `NONE / HARD` |

Пояснения (`Wave 4`, `docs/WORKFLOW.md` §15):

- В режиме мягкого запуска `Wave 4` внутренние допуски полевых грейдов по этапам `STAGE_1_BOXES..STAGE_5_SECOND_FIX` по умолчанию имеют `gating_mode = SOFT_WARNING` (`WARN`: разовый допуск возможен только решением `SUPERVISOR` или `DIRECTOR` через `hr.record_stage_admission_override(...)` с обязательной записью `reason >= 3` символов в `hr_audit_log`).
- Статутные и конституционные шлюзы `P0` остаются безусловными `HARD_GATE` / `HARD_BLOCK` без права мягкого обхода: действующая лицензия `ETEK_REGISTRATION` на `STAGE_6_TESTING_EAC` (`AE` снимает показания только под `EE` `SUP / HARD`, `Apr`/`EM`/`E` — `NONE / HARD`), действительная поверка прибора `test_instruments`, а также `trust_level = 'HIGH_TRUST_BENCHMARK'` для задач `SHADOW_RUN` (`SHADOW_RUN_TRUST_REQUIRED`).
- `EE` при `FULL` на `STAGE_4_DB_ENCLOSURES` и `STAGE_6_TESTING_EAC` — как инженер приёмки и испытаний: без действующей лицензии `ETEK_REGISTRATION` вердикт `DENY`.
- `NONE / SOFT` у `EE` и `DIRECTOR` позволяет единичный выход на объект (например, замену) с `reason`; у `ESTIMATOR`, `SUPERVISOR`, `ACCOUNTANT` исполнение задач закрыто жёстко. `SUPERVISOR` принимает этапы через `qa.%`, а не как исполнитель.
- Самоназначение (`self_assign_allowed`) — только для `E` и `AE` на этапах с `FULL`: резервные задачи при `BLOCKED_BY_TRADE` (`Zero Unpaid Idle`) они берут сами; `Apr` и `EM` назначаются ведущим (`AE` с правом `field.lead`) или `DIRECTOR`/`SUPERVISOR`. Кто вправе назначать — определяет `02` по правам `field.lead` и `qa.write`; `Node 5` задаёт только допуск исполнителя.

### 5.3. Надзор над учеником и помощником

| Правило | Значение |
| :--- | :--- |
| Ведущий `EM` | строго `employees.paired_lead_id` (роль `E` / `AE`, статус `ACTIVE`, допуск `FULL` к этапу) |
| Ведущий `Apr` | любой `E` / `AE` с допуском `FULL` к этапу, назначенный соисполнителем той же задачи |
| Предел нагрузки ведущего | `apprentice_supervision_max_per_lead` (ключ `Rules Engine`) одновременных `Apr` + `EM` на ведущего |
| Ведущий отсутствует (нет смены `ON_SHIFT`) | задача `SUPERVISED` для подопечного блокируется по режиму `gating_mode` |
| Учебный бонус | `learning_incentive_eligible = TRUE` у младших полевых грейдов `Apr` и `EM`; финансируется строго из корпоративного `6. Company Expenses` (`03` §2.1, §2.8) |

### 5.4. Эталонная функция допуска

Алгоритм `hr.check_stage_admission(employee_id, stage, lead_id)`:

1. Сотрудник не `ACTIVE` → `DENY`.
2. Берётся действующая строка матрицы (`max(effective_from) <= hr.today()`) по `(role, stage)`.
3. Если `required_license_kind` задан и нет лицензии `status = 'ACTIVE'` с `expires_on >= hr.today()` → `DENY`.
4. Если открыт `pip_plans.status = 'ACTIVE'` и допуск `FULL` → применяется как `SUPERVISED` с ведущим `supervising_ae_id`; без этого ведущего вердикт `DENY`.
5. `FULL` → `ALLOW`; `SUPERVISED` → `ALLOW` при допустимом ведущем, иначе `DENY` (`HARD_GATE`) или `WARN` (`SOFT_WARNING`); `NONE` → `DENY` / `WARN` по `gating_mode`.

```ts
// @contract [CTR-07]
export type StageCode =
  | 'STAGE_1_BOXES' | 'STAGE_2_CONTAINMENT' | 'STAGE_3_CABLING'
  | 'STAGE_4_DB_ENCLOSURES' | 'STAGE_5_SECOND_FIX' | 'STAGE_6_TESTING_EAC';
export type EmployeeRole =
  | 'Apr' | 'EM' | 'E' | 'AE' | 'EE' | 'ESTIMATOR' | 'SUPERVISOR' | 'DIRECTOR' | 'ACCOUNTANT';
export type AdmissionLevel = 'FULL' | 'SUPERVISED' | 'NONE';
export type GatingMode = 'SOFT_WARNING' | 'HARD_GATE';
export type AdmissionVerdict = 'ALLOW' | 'WARN' | 'DENY';

export interface StageAdmissionEntry {
  stage: StageCode;
  admission: AdmissionLevel;
  gating_mode: GatingMode | null;      // null <=> admission === 'FULL'
  self_assign_allowed: boolean;
  required_license_kind: 'ETEK_REGISTRATION' | 'EAC_ELECTRICIAN_LICENCE' | null;
}

export type EmployeeTrustLevel = 'STANDARD_TRUST' | 'VERIFIED_TRUST' | 'HIGH_TRUST_BENCHMARK';

export interface WorkforceEmployee {
  employee_id: string;
  role: EmployeeRole;
  grade: number | null;                 // grade_rank, null for functional roles
  trust_level: EmployeeTrustLevel;      // 'HIGH_TRUST_BENCHMARK' required for SHADOW_RUN tasks
  paired_lead_id: string | null;
  employment_status: 'ACTIVE' | 'ON_LEAVE' | 'SUSPENDED' | 'OFFBOARDING' | 'ARCHIVED';
  terminated_on: string | null;         // ISO date
  stage_admission: StageAdmissionEntry[];
  licenses: { kind: string; number: string; expires_on: string; status: string }[];
  access_revoked_before: string | null; // ISO instant or 'infinity'
  comp_profile_ref: {
    profile_id: string;
    pay_mode: 'PIECEWORK_WITH_BASE_FLOOR' | 'HOURLY_PLUS_QUALITY_BONUS' | 'MANAGEMENT_FIXED';
    base_daily_rate_cents?: bigint;     // Node 3 only
    hourly_rate_cents?: bigint;         // Node 3 only
    monthly_fixed_cents?: bigint;       // Node 3 only
  } | null;
}

export function checkStageAdmission(
  e: WorkforceEmployee, stage: StageCode, leadId: string | null, onDate: string,
): AdmissionVerdict; // чистая функция, зеркало hr.check_stage_admission()
```

---

## 6. Лицензии `ETEK / EAC`

| Поле | Содержание |
| :--- | :--- |
| `license_kind` | `ETEK_REGISTRATION` (регистрация инженера в `ETEK`), `EAC_ELECTRICIAN_LICENCE` (лицензия электромонтажника под `EAC`), `OTHER_CERTIFICATE` (прочие удостоверения; `label` обязателен) |
| `license_number`, `issuing_body`, `issued_on`, `expires_on` | реквизиты и срок |
| `status` | `ACTIVE` / `SUSPENDED` / `REVOKED` |
| `document_ref` | ключ объекта в `Cloudflare R2` (`org/{org_id}/licenses/...`) |
| `verified_by`, `verified_at` | человек, сверивший оригинал |
| `last_alert_days` | последний отправленный порог предупреждения (защита от дублей) |

Правила:

1. Действующая лицензия: `status = 'ACTIVE' and expires_on >= hr.today()`. Истёкшая лицензия не удаляется и не продлевается задним числом — вносится новая строка.
2. **Оповещения об истечении** — ежедневное задание `Edge Function` читает `v_license_expiry.days_to_expiry` и сравнивает с порогами `license_expiry_alert_days` (`Rules Engine`, по умолчанию `[60, 30, 7, 0]`); уведомление получают `DIRECTOR` и владелец лицензии; повтор для того же порога исключает `last_alert_days`. Уведомление не является кадровым решением и статуса `PENDING_APPROVAL` не требует.
3. Истечение лицензии влияет на допуск немедленно (`hr.check_stage_admission`, шаг 3) и порождает слепок `[CTR-07]` (`trigger_reason = 'LICENSE_CHANGE'`).
4. `SUPERVISOR` видит лицензии и сроки (`hr.licenses.read`), но не редактирует их; запись — `DIRECTOR`.
5. Инженерный пакет для `EAC` готовит лицензированный инженер `ETEK`; запись `ETEK_REGISTRATION` у `EE` — условие допуска к `STAGE_6_TESTING_EAC` (§5.2).

---

## 7. Табель `ON_SHIFT` и `GDPR`

### 7.1. Режим работы

```
 Шаг 1  Работник нажимает «Начать смену» (PWA) -> RPC rpc_v1_attendance_clock(client_uuid, SHIFT_START, fix)
 Шаг 2  attendance_shifts: status = ON_SHIFT, фиксируется ОДНА геоточка начала смены
 Шаг 3  Пока status = ON_SHIFT, камера и метки EXIF медиа могут использовать GPS (INV-09)
 Шаг 4  «Закончить смену» -> фиксируется ОДНА геоточка конца; status = CLOSED
 Шаг 5  Вне ON_SHIFT GPS приложением не запрашивается и сервером не принимается
```

- Правовая основа — исполнение трудового договора (`GDPR` ст. 6(1)(b)) и обоснованный интерес охраны объекта и проверки присутствия (ст. 6(1)(f)); перед запуском выполняется оценка воздействия (`DPIA`), работники получают уведомление о целях и сроках хранения (`GDPR` ст. 13).
- **Минимизация:** хранятся только геоточка начала и геоточка конца (`start_*_e6`, `end_*_e6` — микроградусы типа `integer`, без `float`), точность `*_accuracy_m` и результат проверки геозоны; непрерывного трека, фоновой слежки и истории перемещений нет.
- **Геозона:** центр и радиус объекта копируются из проекта в строку смены при начале (`site_geofence_*`, `geofence_radius_m`; значение радиуса по умолчанию — `Rules Engine`); сравнение выполняет `Edge Function`, результат `INSIDE` / `OUTSIDE` / `NO_FIX` фиксируется в `start_geofence` / `end_geofence`. `OUTSIDE` не блокирует смену: рабочий видит предупреждение, `SUPERVISOR` — флаг для сверки.
- Один открытый `ON_SHIFT` на сотрудника (`attendance_shifts_one_open_uq`); идемпотентность по `client_uuid` (`UUIDv7`). При `SHIFT_START` (`CLOCK_IN`) проверяется `projects.stand_down_status`: если проект находится в `'STAND_DOWN_ACTIVE'`, открытие **новой** смены отклоняется (`HARD_BLOCK` `STAND_DOWN_ACTIVE`), но уже открытая смена `ON_SHIFT` никогда не прерывается принудительно (`00_MASTER_CONTEXT.md` §2.1).
- `worked_minutes` вычисляется как разность `ended_at − started_at − break_minutes` (колонка `GENERATED`); смена, не закрытая за `max_shift_hours` (`Rules Engine`), переводится заданием в `AUTO_CLOSED` и не идёт в ведомость до подтверждения.
- **Исправление табеля** — `correction_status`: `NONE → PENDING_APPROVAL → APPROVED | REJECTED`; закрытая смена меняется только после утверждения `DIRECTOR` (`reason` в `hr_audit_log`).
- Те же события `SHIFT_START` / `SHIFT_END` приходят и в `Node 2` (пакет `Offline Mutation Envelope v1`): `Edge Function` `hr_attendance_ingest` записывает событие в оба узла по `client_uuid`; поле `worked_hours[]` слепка `[CTR-04]` формирует `Node 2`, межузловых чтений нет.

### 7.2. Хранение и права субъекта

| Тема | Правило |
| :--- | :--- |
| Срок хранения геоточек | `attendance_gps_retention_days` (`Rules Engine`); по истечении задание обнуляет GPS-колонки и ставит `gps_purged_at`, часы смены остаются |
| Срок хранения строк табеля | `attendance_retention_months` (`Rules Engine`, значение подтверждает бухгалтер по требованиям хранения учётных документов) |
| Доступ | работник — к своим сменам (`hr.read_own`); `DIRECTOR` — ко всем (`hr.attendance.write` для исправлений); `SUPERVISOR`, `EE`, `ESTIMATOR` — только к своим |
| Право доступа субъекта (`GDPR` ст. 15) | `hr.export_subject_data(employee_id)` собирает JSON: строка `employees`, `employee_grade_history`, `employee_licenses`, `attendance_shifts` (включая GPS), `performance_escalations`, `pip_plans`, `asset_assignments`, записи `hr_audit_log` по субъекту; выдаётся в срок, установленный `GDPR` (один месяц) |
| Исправление и стирание (ст. 16–17) | исправление — через `PENDING_APPROVAL`; стирание после `ARCHIVED` и окончания срока хранения — псевдонимизация (`full_name = 'ERASED-<короткий id>'`, `work_email`, `work_phone_e164` = `NULL`, `pseudonymized_at`), идентификатор остаётся для целостности проводок `[INV-03]` |
| Автоматизированные решения (ст. 22, `EU AI Act`) | нет: геозона и табель — информация для человека; любое последствие — решение `DIRECTOR` со статусом `PENDING_APPROVAL` |

---

## 8. Статутные отчисления работодателя Кипра: `employer_burden_bps`

### 8.1. Компоненты

`employer_burden_components` хранит набор компонентов для конкретной версии правил (`rules_version_id`, `[CTR-08]`). Ставки — конфигурация `Rules Engine`: законодательные ставки, потолки застрахованного заработка и перечень применимых отчислений меняются, поэтому в схеме и коде они не зашиты, а значение каждой версии подтверждает бухгалтер и сверяет с `CyBooks`. Строки неизменяемы (`trg_employer_burden_components_immutable`); изменение ставки — новая версия правил с новым набором строк.

| `component_code` | Тип | Содержание | Пример значения для сверки с CyBooks (подтверждается бухгалтером), `rate_bps` |
| :--- | :--- | :--- | ---: |
| `SOCIAL_INSURANCE` | `STATUTORY_CONTRIBUTION` | Взнос работодателя в Social Insurance | `880` |
| `GESY` | `STATUTORY_CONTRIBUTION` | Взнос работодателя в GeSY (национальная система здравоохранения) | `290` |
| `SOCIAL_COHESION_FUND` | `STATUTORY_CONTRIBUTION` | Social Cohesion Fund | `200` |
| `REDUNDANCY_FUND` | `STATUTORY_CONTRIBUTION` | Redundancy Fund | `120` |
| `HRDA` | `STATUTORY_CONTRIBUTION` | Human Resource Development Authority | `50` |
| `ANNUAL_LEAVE_ACCRUAL` | `ACCRUAL` | Резерв оплачиваемого отпуска (отпускные дни / рабочие дни периода) | `627` |
| `THIRTEENTH_SALARY_ACCRUAL` | `ACCRUAL` | Резерв тринадцатой зарплаты (одна двенадцатая брутто) | `833` |
| **Сумма (`employer_burden_bps`)** | | | **`3000`** |

Колонка «пример значения для сверки с CyBooks (подтверждается бухгалтером)» — иллюстрация, а не юридический факт: все значения — конфигурация `Rules Engine`; рабочие значения вводит бухгалтер, утверждает `DIRECTOR`. Сумма примера `3000 bps` совпадает с синтетическим тестовым параметром `employer_burden_bps` вектора `TV-01` (`TV01_PRJ`) из `03`.

### 8.2. Правила суммы

1. $\text{employer\_burden\_bps} = \sum_{c \in \text{components}(v)} \text{rate\_bps}_c$ для версии правил $v$; функция `hr.employer_burden_bps(rules_version_id)` возвращает сумму, представление `v_employer_burden_totals` — сумму по версиям.
2. Каждый `rate_bps` в `[0, 10000]`; сумма не превышает `10000`; активация `rules_versions` (`03`) требует, чтобы ключ `employer_burden_bps` в `rules_versions.parameters` (`jsonb NOT NULL`, транслируется узлам слепком `rules_snapshot` `[CTR-08]`) равнялся `hr.employer_burden_bps(v)`.
3. Необязательный `monthly_ceiling_cents` задаёт потолок базы начисления компонента за месяц (`NULL` — без потолка): $\text{base}_c = \min(\text{gross\_cents}, \text{monthly\_ceiling\_cents}_c)$.
4. Карман `4. Taxes` бюджета проекта наполняется суммарным `employer_burden_bps` (`03`); компонент `ACCRUAL` — резерв обязательств, а не платёж государству, и в экспорт `CyBooks` (`04`) уходит отдельной проводкой.

### 8.3. Пример расчёта в центах

Формула компонента (целочисленно): $\text{component}_c = \left\lfloor \dfrac{\text{base}_c \times \text{rate\_bps}_c}{10000} \right\rfloor$; суммарный burden: $\left\lfloor \dfrac{\text{gross} \times \sum \text{rate\_bps}}{10000} \right\rfloor$; недостающие центы раздаются компонентам по наибольшему остатку (детерминированное правило остатка из `03`; при равенстве — по порядку `component_code`).

**Пример А** — `gross = 250000` центов (2 500,00 EUR), без потолков:

| Компонент | `rate_bps` | Расчёт | Центы |
| :--- | ---: | :--- | ---: |
| `SOCIAL_INSURANCE` | `880` | `250000 × 880 / 10000` | `22000` |
| `GESY` | `290` | `250000 × 290 / 10000` | `7250` |
| `SOCIAL_COHESION_FUND` | `200` | `250000 × 200 / 10000` | `5000` |
| `REDUNDANCY_FUND` | `120` | `250000 × 120 / 10000` | `3000` |
| `HRDA` | `50` | `250000 × 50 / 10000` | `1250` |
| `ANNUAL_LEAVE_ACCRUAL` | `627` | `250000 × 627 / 10000` | `15675` |
| `THIRTEENTH_SALARY_ACCRUAL` | `833` | `250000 × 833 / 10000` | `20825` |
| **Итого** | `3000` | `250000 × 3000 / 10000` | **`75000`** |

**Пример Б** — `gross = 123457` центов (остаток): суммарно `floor(123457 × 3000 / 10000) = 37037`; сумма целых частей компонентов `10864 + 3580 + 2469 + 1481 + 617 + 7740 + 10283 = 37034`, не хватает `3` центов. Остатки (в десятитысячных): `THIRTEENTH_SALARY_ACCRUAL` `9681`, `ANNUAL_LEAVE_ACCRUAL` `7539`, `REDUNDANCY_FUND` `4840`, `HRDA` `2850`, `GESY` `2530`, `SOCIAL_INSURANCE` `2160`, `SOCIAL_COHESION_FUND` `1400`. Три наибольших остатка получают по центу: `THIRTEENTH_SALARY_ACCRUAL = 10284`, `ANNUAL_LEAVE_ACCRUAL = 7741`, `REDUNDANCY_FUND = 1482`; сумма `37037` сходится с суммарным burden.


---

## 9. `performance_escalation`: Human-in-the-Loop протокол эффективности

Протокол применяется к полевой линейке (`Apr`, `EM`, `E`, `AE`); ИТР оцениваются через `itr_quality_bonus` (`03`). Цель — отделить **ошибочную норму** от **несоответствия навыка** и дать работнику месяц надзора до любого решения. ИИ в протоколе нет: сигналы считает детерминированная функция, решения принимает `DIRECTOR`.

### 9.1. Сигналы (`escalation_signal`)

Раздел — единственный дом определения `performance_escalation` (`03` ссылается сюда). **Все часы и задачи контура `norm_maturity_status = 'SHADOW_RUN'` полностью исключены из расчёта сигналов эффективности и `PIP`** (чтобы обкатка неоткалиброванных норм никогда не создавала кадровых рисков для эталонных мастеров `HIGH_TRUST_BENCHMARK`, `[P2]`). Выработочные сигналы вычисляются только по проверенному контуру `'LIVE_VALIDATED'` при `mask_norms_in_field_app = FALSE`; любой сигнал — лишь предложение для человека: перед любым решением обязательна проверка нормы `norm_benchmark_sessions` (§9.3), а решение создаётся в `PENDING_APPROVAL` (`Human-in-the-Loop`, `[INV-06]`).

| Сигнал | Условие по умолчанию (ключи `Rules Engine`, §14) | Источник |
| :--- | :--- | :--- |
| `LOW_OUTPUT_SHIFTS` | не менее `escalation_low_output_shift_count` (`3`) live-смен за скользящее окно `escalation_window_days` (`14`), в которых принятые нормы `'LIVE_VALIDATED'` ниже `pip_shift_output_floor_bps` (`7000`) дневной нормы (смены и часы `'SHADOW_RUN'` исключены) | `[CTR-04]` (`accepted_norm_minutes_tenths`, `worked_minutes`) |
| `LOW_MONTHLY_OUTPUT` | `2` подряд ежемесячных расчёта с `monthly_piece_to_base_bps` $= \lfloor P_{m,\text{live}}\cdot 10000 / B_{m,\text{live}}\rfloor$ ниже `pip_monthly_output_floor_bps` (`7000`); числитель $P_{m,\text{live}}$ и знаменатель $B_{m,\text{live}}$ включают **строго** контур `'LIVE_VALIDATED'` текущего месяца $m$ и исключают как часы `'SHADOW_RUN'`, так и размороженные холды прошлых месяцев (`ESCROW_RELEASE`, `03` §3.2) (`[P2] + [P5]`) | итоги периода `Node 3` (`payroll_entries`) |
| `HIGH_REWORK_RATE` | доля переделок по вине сотрудника выше `escalation_rework_rate_bps` (`800`) от принятого им объёма за период | `[CTR-04]` (`rework[]`, `fault_employee_id`) |
| `DEEP_BONUS_DEBT` | сальдо `bonus_debt` глубже `escalation_bonus_debt_floor_cents` (`15000`) `escalation_bonus_debt_periods` (`2`) периода подряд | итоги периода `Node 3` (`bonus_debt_balance_cents` по сотруднику, поставляет `Node 3` в журнале периода) |
| `SKILL_MISMATCH` | красная метка, поставленная `DIRECTOR` вручную | решение человека |

Вычисление выполняет чистая функция `evaluateEscalationSignals()` слоя оркестрации (`packages/engine`, `Vitest`): вход — слепки, выход — предложение со снимком метрик в `signal_payload` (целые числа, идентификаторы слепков). `Node 5` хранит результат и не читает таблицы `Node 2` / `Node 3`.

### 9.2. Состояния и переходы (ASCII-таблица)

Каждый переход — решение `DIRECTOR` с `reason`; триггер `hr.escalation_guard` проверяет допустимость перехода и пишет `hr_audit_log`.

| № | Из состояния | Событие | Условие (guard) | В состояние | Побочный эффект |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | — | сигнал сформирован функцией или `DIRECTOR` | нет открытой эскалации по сотруднику | `SIGNAL_OPEN` | уведомление `DIRECTOR` |
| 2 | `SIGNAL_OPEN` | `DIRECTOR` назначает сверку | `reason` | `BENCHMARK_REQUIRED` | запрос в `02`: согласованные замеры |
| 3 | `SIGNAL_OPEN` | `DIRECTOR` закрывает сигнал | `reason` | `DISMISSED_FALSE_SIGNAL` | — |
| 4 | `BENCHMARK_REQUIRED` | внесены замеры | `cardinality(benchmark_session_ids) >= 1`; минимум — `norm_benchmark_min_sessions` (проверяет движок) | `BENCHMARK_REVIEW` | — |
| 5 | `BENCHMARK_REVIEW` | вердикт `NORM_CONFIRMED` | `benchmark_verdict = NORM_CONFIRMED` | `PIP_PENDING_APPROVAL` | создан `pip_plans` (`PENDING_APPROVAL`) |
| 6 | `BENCHMARK_REVIEW` | вердикт `NORM_TOO_TIGHT` | `benchmark_verdict = NORM_TOO_TIGHT` | `DISMISSED_NORM_ISSUE` | запрос на пересмотр нормы в каталог `Node 1` (`reason`) |
| 7 | `BENCHMARK_REVIEW` | вердикт `INCONCLUSIVE` | — | `BENCHMARK_REQUIRED` | новые замеры |
| 8 | `PIP_PENDING_APPROVAL` | `DIRECTOR` утверждает `PIP` | `pip_plans.status = ACTIVE`, ведущий — `AE` | `PIP_ACTIVE` | допуски `FULL` → `SUPERVISED` под `supervising_ae_id` |
| 9 | `PIP_PENDING_APPROVAL` | `DIRECTOR` отклоняет `PIP` | `reason` | `DISMISSED_FALSE_SIGNAL` | `pip_plans.status = ABORTED` |
| 10 | `PIP_ACTIVE` | срок `PIP` истёк или досрочная оценка | `today >= end_date` либо `reason` | `OUTCOME_PENDING_APPROVAL` | предложение исхода |
| 11 | `OUTCOME_PENDING_APPROVAL` | цели достигнуты | `outcome = PASSED` | `CLOSED_PASSED` | допуски восстановлены |
| 12 | `OUTCOME_PENDING_APPROVAL` | понижение грейда | запись `employee_grade_history` (`GRADE_DOWNGRADE`) с этим `escalation_id` | `CLOSED_GRADE_DOWNGRADE` | новый комп-профиль (§9.4) |
| 13 | `OUTCOME_PENDING_APPROVAL` | прекращение работы | `employee_offboardings` (`APPROVED`/`EXECUTED`) с этим `escalation_id` | `CLOSED_TERMINATION` | передача списания `bonus_debt` (§3.3) |

```
 SIGNAL_OPEN --2--> BENCHMARK_REQUIRED --4--> BENCHMARK_REVIEW --5--> PIP_PENDING_APPROVAL
     |                     ^                       |    |                    |        |
     3                     +---------7-------------+    6                    8        9
     |                                                  |                    v        |
     v                                                  v                PIP_ACTIVE    |
 DISMISSED_FALSE_SIGNAL <------------------------------(+)-----------------+ |         |
                                       DISMISSED_NORM_ISSUE                  10        |
                                                                              v        |
                                       OUTCOME_PENDING_APPROVAL  <------------+        |
                                          |        |         |                         |
                                         11       12        13  (9 -> DISMISSED_FALSE_SIGNAL)
                                          v        v         v
                                 CLOSED_PASSED  CLOSED_GRADE_  CLOSED_TERMINATION
                                                DOWNGRADE
```

### 9.3. Верификация нормы (`norm_benchmark_sessions`, `02`)

1. Замер — явный таймер `Start / Pause / Stop` на конкретном узле по договорённости директора и работника (`agreed_by_director_id` + подтверждение работника) на чистом объёме; сплошного хронометража задач нет.
2. Для эскалации нужно не менее `norm_benchmark_min_sessions` замеров сотрудника на узлах не менее `norm_benchmark_min_distinct_nodes` разных типов и, для сравнения, замеры не менее двух коллег того же грейда на том же типе узла.
3. Вердикт (`benchmark_verdict`) формирует детерминированная сводка из `02`, а в `performance_escalations` его **переносит `DIRECTOR`** (`benchmark_session_ids` — мягкие ссылки на замеры; межузловых связей нет):
   - `NORM_CONFIRMED` — коллеги укладываются в норму в пределах `escalation_norm_tolerance_bps`, а отклонение сотрудника выше допуска;
   - `NORM_TOO_TIGHT` — норму не выполняют и коллеги (ошибка нормы, не работника): эскалация закрывается, норма идёт на пересмотр в `Node 1`;
   - `INCONCLUSIVE` — замеров недостаточно или разброс выше допуска.
4. Отклонение: $\text{benchmark\_deviation\_bps} = \left\lfloor \dfrac{\text{measured\_minutes\_tenths} \times 10000}{\text{reference\_minutes\_tenths}} \right\rfloor - 10000$ (целые числа; `reference` — норма `seeded_norm_minutes_tenths` узла).

### 9.4. `PIP`, исходы и защита заработной платы

- **`PIP`** (`pip_plans`) — ровно один календарный месяц (`end_date = start_date + 1 месяц`, `pip_duration_months`) под надзором `AE` (`supervising_ae_id`, роль `AE`, статус `ACTIVE`, не сам сотрудник). Цели измеримы: `target_output_bps` и `target_rework_max_bps`.
- Во время `PIP` база не уменьшается, бонусные формулы `Node 3` не меняются (`[INV-05]`); меняется только допуск (`FULL → SUPERVISED`).
- **`grade_downgrade`:** `DIRECTOR` вызывает `hr.change_role()` с `dos.grade_change_kind = 'GRADE_DOWNGRADE'` и `escalation_id`; затем создаётся новый `employee_comp_profiles` (`PENDING_APPROVAL`). Профиль с меньшей `base_daily_rate_cents` принимается только при заполненном `employee_consent_ref` — подписанном работником дополнении к договору. Если согласия нет, понижение не применяется, и решение остаётся за `DIRECTOR` по законной процедуре (исход `CLOSED_PASSED` с продлением надзора либо увольнение); система базу в одностороннем порядке не снижает.
- **Увольнение:** исход `CLOSED_TERMINATION` требует `employee_offboardings` (`kind = TERMINATION_PERFORMANCE`, `escalation_id`); остаток `bonus_debt` списывается `Node 3` в `unrecovered_loss` в кармане `3. Buffer / AWP` со статусом `PENDING_APPROVAL` (механика и потолок `debt_recovery_cap_bps = 5000` — `03`).
- Сотрудник видит собственную эскалацию с состояния `PIP_PENDING_APPROVAL` и собственный `pip_plans` (прозрачность решения, `GDPR`); `DIRECTOR` видит всё.
- Эскалации не запускаются автоматически: сигнал — это предложение; без решения `DIRECTOR` (`SIGNAL_OPEN → BENCHMARK_REQUIRED`) никаких ограничений допуска не возникает.

---

## 10. RBAC: `role_permissions` и `auth_guard.has_perm()`

### 10.1. Ключи прав

Ключ имеет вид `<namespace>.<action>`: `namespace` — из §6.1 `00_MASTER_CONTEXT.md` (допускаются подпространства, например `hr.licenses`), `action` — одно из:

| `action` | Требуемый грант в `role_permissions.access` |
| :--- | :--- |
| `read` | `R`, `W` или `Wd` |
| `read_own` | `Rs`, `R` или `W` (только собственные строки; фильтр по владельцу задают политики таблицы) |
| `write_draft` / `quote.draft.write` | `Wd` на `quote` (`ESTIMATOR`) или явный грант `W` на `quote.draft` (`DIRECTOR`) |
| `solve`, `clone` (`quote.solve`, `quote.clone`) | `W` или `Wd` на `quote` (`EE`, `ESTIMATOR`, `DIRECTOR`) |
| `write` | `W` |
| `sync`, `publish`, `approve`, `sign`, `adjust` | Явный подпространственный грант `W` (`field.sync`, `qa.snapshot`, `quote.approve`, `quote.sign`, `quote.adjust`) |

Грант на `namespace` действует на вложенные подпространства того же контура (`hr` покрывает `hr.licenses`), однако **два контура жёстко изолированы от наследования сверху (`ADR-002`)**:
1. Ценовое поддерево `quote.price.%` изолировано от инженерного гранта `quote` (`[INV-04]`, поэтому `EE` с `quote = W` и `SUPERVISOR` с `quote = R` никогда не получают `quote.price.*`).
2. Привилегированные ключи жизненного цикла (`quote.approve`, `quote.sign`, `quote.adjust`, `qa.template.write`, `qa.snapshot.publish`) разрешаются строго по явным подпространственным грантам роли `DIRECTOR` в `hr.seed_org_defaults` (поэтому `EE` не может утверждать КП или подписывать договор, а `SUPERVISOR` не правит эталонные шаблоны и не публикует слепки закрытия).

### 10.2. Отображение «роль → ключи» (реализация `§6.2` `00_MASTER_CONTEXT.md`)

Строки заводятся функцией `hr.seed_org_defaults(organization_id)` и неизменяемы (`trg_role_permissions_immutable`); добавление права — новая миграция.

| Роль | Гранты `namespace = access` |
| :--- | :--- |
| `Apr` | `field=Rs`, `field.sync=W`, `finance.payroll=Rs`, `hr=Rs`, `assets=Rs` |
| `EM` | `field=Rs`, `field.sync=W`, `finance.payroll=Rs`, `hr=Rs`, `assets=Rs` |
| `E` | `field=Rs`, `field.sync=W`, `field.vo=W`, `finance.payroll=Rs`, `hr=Rs`, `assets=Rs` |
| `AE` | `field=Rs`, `field.sync=W`, `field.vo=W`, `field.lead=W`, `finance.payroll=Rs`, `hr=Rs`, `assets=Rs` |
| `EE` | `catalog=R`, `quote=W`, `field=R`, `field.sync=W`, `qa.milestone=W`, `qa.spec_change=W`, `finance.payroll=Rs`, `hr=Rs`, `assets=R` |
| `ESTIMATOR` | `catalog=R`, `quote=Wd`, `quote.price.client=R`, `hr=Rs` |
| `SUPERVISOR` | `catalog=R`, `quote=R`, `field=R`, `field.sync=W`, `qa=W`, `finance.payroll=Rs`, `hr=Rs`, `hr.roster=R`, `hr.licenses=R`, `hr.admission=R`, `assets=R` |
| `DIRECTOR` | `catalog=W`, `quote=W`, `quote.draft=W`, `quote.approve=W`, `quote.sign=W`, `quote.adjust=W`, `quote.price=W`, `field=R`, `qa=W`, `qa.template=W`, `qa.snapshot=W`, `finance.pockets=W`, `finance.payroll=W`, `finance.comp=W`, `finance.ar=W`, `finance.cybooks=R`, `procurement=W`, `hr=W`, `assets=W`, `rules=W`, `audit=R` |
| `ACCOUNTANT` | `catalog=R`, `quote=R`, `quote.price=R`, `finance.pockets=R`, `finance.payroll=R`, `finance.ar=W`, `finance.cybooks=W`, `procurement=W`, `assets=R` |

Сверка с §6.2 `00_MASTER_CONTEXT.md`:

- `catalog.%`: `EE`/`ESTIMATOR`/`SUPERVISOR`/`ACCOUNTANT` — `R`, `DIRECTOR` — `W`, остальные — запрет.
- `quote.%`: `EE` и `DIRECTOR` — `W`, `ESTIMATOR` — `Wd` (черновик), `SUPERVISOR` и `ACCOUNTANT` — `R`; `quote.price.%`: `ESTIMATOR` — только клиентские цены (`quote.price.client`), `ACCOUNTANT` — `R`, `DIRECTOR` — `W`; закупочные цены `ESTIMATOR` недоступны.
- `field.%`: `Apr`/`EM` — `Rs`; `E` — `Rs` + `field.vo`; `AE` — `Rs` + `field.vo` + `field.lead`; `EE`/`SUPERVISOR`/`DIRECTOR` — `R`; `ESTIMATOR` и `ACCOUNTANT` — запрет.
- `qa.%`: `EE` — только `qa.milestone` (веха); `SUPERVISOR`, `DIRECTOR` — `W`.
- `finance.*`: `finance.pockets.%` — `DIRECTOR` `W`, `ACCOUNTANT` только `summary` (итоги); `finance.payroll.%` — `Rs` (собственный `payslip`) для всех, кроме `ESTIMATOR` и `ACCOUNTANT` (`R`), `DIRECTOR` — `W`; `finance.comp.%` — только `DIRECTOR`; `finance.ar.%` — `DIRECTOR`, `ACCOUNTANT`; `finance.cybooks.%` — `DIRECTOR` `R`, `ACCOUNTANT` `W`.
- `hr.%`: `Apr`..`ESTIMATOR` — `Rs`; `SUPERVISOR` — `R` на ростер, допуски и лицензии; `DIRECTOR` — `W`; `ACCOUNTANT` — запрет.
- `assets.%`: `Apr`..`AE` — `Rs`; `EE`, `SUPERVISOR`, `ACCOUNTANT` — `R`; `DIRECTOR` — `W`; `ESTIMATOR` — запрет.
- `rules.%`, `audit.%`: только `DIRECTOR`.

Подпространства `Node 5`, используемые политиками:

| Ключ | Назначение | Кто |
| :--- | :--- | :--- |
| `hr.roster.read` / `.write` | ростер `employees`, снимки `node5_snapshots` | `SUPERVISOR` (чтение), `DIRECTOR` |
| `hr.admission.read` / `.write` | `stage_admission_rules` | `SUPERVISOR` (чтение), `DIRECTOR` |
| `hr.licenses.read` / `.write` | `employee_licenses` | `SUPERVISOR` (чтение), `DIRECTOR` |
| `hr.attendance.write` | исправления табеля | `DIRECTOR` |
| `hr.escalation.read` / `.write` | `performance_escalations`, `pip_plans`, `employee_offboardings` | `DIRECTOR` |
| `finance.comp.read` / `.write` | `employee_comp_profiles`, `node5_snapshots` с суммами | `DIRECTOR` |
| `finance.payroll.burden.read` / `.write` | `employer_burden_components` | `ACCOUNTANT` (чтение), `DIRECTOR` |
| `assets.read` / `.write` / `.read_own` | активы, приборы, калибровка | см. выше |
| `audit.read` | `hr_audit_log` | `DIRECTOR` |

### 10.3. Свойства реализации

- `has_perm()` не принимает идентификатор организации: тенант и роль берутся из строки `employees` вызывающего, а не из заявленных клиентом данных.
- Каждая политика `RLS` каждой таблицы `Node 5` включает `organization_id = auth_guard.current_org_id()`; `has_perm()` и `session_is_live()` обеспечивают kill-switch.
- Права на запись выдаются ролям `authenticated` только на нужные таблицы (§15.9); `DELETE` не выдаётся нигде.
- Привилегированные операции без пользовательской сессии (создание организации, заведение первого `DIRECTOR`, MDM-сброс, публикация слепка) выполняет `service_role` (`Edge Functions`).

---

## 11. Корпоративные активы: телефоны, автомобили

### 11.1. Модель

| Сущность | Таблица | Идентификация |
| :--- | :--- | :--- |
| Любая сериализованная единица | `assets` | `asset_tag` (уникален в организации), `serial_number` (уникален в `asset_kind`), `asset_kind` (`PHONE`, `VEHICLE`, `POWER_TOOL`, `LAPTOP`, `TEST_INSTRUMENT`, `OTHER_SERIALIZED`) |
| Выдача сотруднику | `asset_assignments` | открытая строка (`returned_at is null`) — не более одной на актив |
| Автомобиль | `vehicles` (1:1 с `assets`) | `plate_number`, `vin`, сроки документов |
| Телефон | `assets` (`asset_kind = PHONE`) | `imei`, `mdm_enrolled`, `pwa_profile_version`, поля `remote_wipe_*` |
| Прибор испытаний | `test_instruments` (1:1 с `assets`) | §12 |

Статус актива (`asset_status`): `AVAILABLE` → `ASSIGNED` (триггер при открытии выдачи) → `AVAILABLE` (при возврате); `IN_REPAIR`, `LOST`, `RETIRED` назначает `DIRECTOR`.

### 11.2. Опциональные корпоративные телефоны и планшеты верстака (`BENCH_DRAWING_VIEWER`)

- Основной полевой клиент работает на личных смартфонах сотрудников (`BYOD_PERSONAL_PWA` в `Android Chrome` и `iOS Safari`, `02` разд. 2.1), поэтому корпоративный парк телефонов не является обязательным.
- Если компания выдаёт резервный аппарат или стационарный планшет чтения чертежей на верстаке (`BENCH_DRAWING_VIEWER`), устройство регистрируется как `PHONE` в `assets` с актом приёма-передачи (`condition_out`, `handover_note`).
- **Kill-switch и выданный аппарат:** при `hr.revoke_access(..., p_remote_wipe => true)` или исполнении увольнения у выданных корпоративных устройств сотрудника проставляется `remote_wipe_requested_at`.
- Сжатые фотокадры (`2048–2560 px`) находятся в `IndexedDB` смартфона только до подтверждения загрузки `TUS` → `Cloudflare R2` (`r2_uploaded_at`), после чего бинарный блоб немедленно удаляется (`02` разд. 17.1).

### 11.3. Автомобили

- Хранятся реквизиты и сроки: `insurance_expiry_date`, `roadworthiness_expiry_date`, `road_tax_expiry_date`, `odometer_km` (целое число). Оповещения — тем же ежедневным заданием, что и для лицензий, по порогам `license_expiry_alert_days`.
- Закреплённый водитель — открытая строка `asset_assignments`; топливо, ремонт и амортизация — расходы `6. Company Expenses` (`04`), в `Node 5` они не хранятся.
- Складских остатков в автомобилях нет: расходные материалы, фурнитура и катушки кабеля не учитываются (`00_MASTER_CONTEXT.md` §7).

### 11.4. Передача и возврат

| Шаг | Действие | Проверка |
| :-: | :--- | :--- |
| 1 | `DIRECTOR` создаёт `asset_assignments` | сотрудник `ACTIVE`; актив `AVAILABLE`; нет открытой выдачи |
| 2 | Подтверждение приёма | запись `condition_out` |
| 3 | Возврат | `returned_at`, `condition_in`; актив → `AVAILABLE` |
| 4 | Увольнение | `hr.execute_offboarding()` невозможен, пока есть открытые выдачи, не помеченные как `LOST` с `reason` |

---

## 12. Калиброванные приборы `STAGE_6_TESTING_EAC`

### 12.1. Модель

`test_instruments` описывает прибор испытаний (`instrument_type`: `MULTIFUNCTION_INSTALLATION_TESTER`, `INSULATION_RESISTANCE_TESTER`, `LOOP_IMPEDANCE_TESTER`, `RCD_TESTER`, `CONTINUITY_TESTER`, `EARTH_ELECTRODE_TESTER`, `CLAMP_METER`, `LASER_LEVEL`). `calibration_required` — признак обязательной поверки (по умолчанию `TRUE`; для лазерного уровня задаётся директором). `calibration_due_date` — дата окончания действия последней калибровки, поддерживается триггером по `instrument_calibrations` (append-only, `[INV-03]`). Сертификат (`certificate_number`, `calibration_lab`, `certificate_ref` в `Cloudflare R2`) вносится при каждой калибровке.

### 12.2. `HARD GATE` по сроку калибровки

Прибор доступен для выбора (`hr.instrument_is_selectable`) только если одновременно:

1. `instrument_status = 'ACTIVE'`;
2. `calibration_required = FALSE` **или** `calibration_due_date >= дата показания`.

Дата сравнения — дата **снятия показания** (локальное время `Asia/Nicosia`), а не дата синхронизации офлайн-очереди.

| Контекст | Правило |
| :--- | :--- |
| `Контур Б (milestone_checklist)`, поле «показание прибора» (`DEAD_TEST`, `UFH_PRE_SCREED`, `UFH_POST_SCREED`, протоколы `STAGE_6_TESTING_EAC`) | выпадающий список содержит только годные приборы; прибор с истёкшим сроком недоступен, вручную ввести его идентификатор нельзя |
| Синхронизация (`rpc_v1_sync_field_mutations`) | сервер повторно проверяет по последнему слепку `[CTR-07]` `instruments[]`; мутация с просроченным прибором отклоняется кодом `INSTRUMENT_CALIBRATION_EXPIRED`, пункт вехи остаётся незакрытым |
| Прибор в `QUARANTINED` | доступ закрыт полностью |
| Оповещение | за `calibration_alert_days` (`Rules Engine`, `[60, 30, 7, 0]`) до `calibration_due_date` уведомление `DIRECTOR` и держателю прибора |

Узлы не читают таблицы друг друга, поэтому `Node 2` применяет правило по слепку: `Node 5` публикует новый `workforce_snapshot` при каждой калибровке, карантине и смене держателя, а также ежесуточно в `00:00` `Asia/Nicosia` (переход даты через `calibration_due_date`).

### 12.3. Исходы калибровки (`calibration_result`)

| Результат | Действие триггера `hr.calibration_apply` |
| :--- | :--- |
| `PASS` | `calibration_due_date = next_due_date`, `instrument_status = ACTIVE` |
| `ADJUSTED_PASS` | то же; `suspect_since = предыдущая calibrated_on` — показания с этой даты помечаются на проверку (`NEED_INSPECTION` по решению `SUPERVISOR`) |
| `FAIL` | `instrument_status = QUARANTINED`, `suspect_since` проставляется; прибор не выбирается до новой успешной калибровки |

### 12.4. Состояния прибора (ASCII)

| № | Из | Событие | Условие | В |
| :-: | :--- | :--- | :--- | :--- |
| 1 | — | регистрация прибора | `calibration_required` | `QUARANTINED` (`AWAITING_FIRST_CALIBRATION`) |
| 2 | `QUARANTINED` | калибровка `PASS` / `ADJUSTED_PASS` | `next_due_date > calibrated_on` | `ACTIVE` |
| 3 | `ACTIVE` | наступила `calibration_due_date + 1 день` | автоматически (слепок, а не изменение статуса) | `ACTIVE`, но не годен к выбору (`is_selectable = FALSE`) |
| 4 | `ACTIVE` (просрочен) | калибровка `PASS` / `ADJUSTED_PASS` | — | `ACTIVE`, годен |
| 5 | `ACTIVE`, `QUARANTINED` | калибровка `FAIL` | — | `QUARANTINED` |
| 6 | любое | `DIRECTOR` выводит прибор | `reason` | `RETIRED` (необратимо) |

```
        регистрация
            v
      QUARANTINED --PASS/ADJUSTED_PASS--> ACTIVE (годен) --срок вышел--> ACTIVE (не годен к выбору)
            ^                                  ^   |                          |
            +-----------FAIL------------------+   +----PASS/ADJUSTED_PASS-----+
                      (любая калибровка FAIL)
```

---

## 13. Слепок `[CTR-07]` `workforce_snapshot`

`node5_snapshots` — append-only (`trg_node5_snapshots_immutable`). Общие поля — `00_MASTER_CONTEXT.md` §5; для этого слепка `snapshot_schema_version = 1`.

```ts
// @contract [CTR-07]
export interface WorkforceSnapshotPayloadV1 {
  employees: WorkforceEmployee[];        // см. §5.4
  instruments: {
    instrument_id: string;
    calibration_due_date: string | null; // ISO date
    instrument_status: 'ACTIVE' | 'QUARANTINED' | 'RETIRED';
    calibration_required: boolean;
  }[];
}
```

| Поле строки | Значение |
| :--- | :--- |
| `trigger_reason` | `SCHEDULED`, `ROLE_CHANGE`, `TRUST_LEVEL_CHANGE`, `ACCESS_REVOKED`, `OFFBOARDING`, `LICENSE_CHANGE`, `COMP_CHANGE`, `CALIBRATION_CHANGE`, `ADMISSION_RULES_CHANGE`, `PERIOD_CLOSE` |
| `supersedes_snapshot_id` | предыдущий слепок организации |
| `payload_hash` | `SHA-256` канонического JSON `payload` (64 hex-символа) |
| `rules_version_id` | активная версия правил на момент создания |

- Публикацию выполняет `Edge Function` `hr_publish_workforce_snapshot` по сигналу `pg_notify('node5_snapshot_requested')` из триггеров `hr.notify_snapshot()` (смена `employees`, `employee_licenses`, `employee_comp_profiles`, `test_instruments`, `instrument_calibrations`) и по расписанию; запись — функцией `hr.insert_workforce_snapshot()`.
- Суммы `comp_profile_ref.*_cents` присутствуют в `payload` и доступны `finance.comp.read` (`DIRECTOR`, сервис `Node 3`). Проекция для остальных ролей — представление `v_workforce_snapshot_engineering`, в котором функция `hr.strip_comp()` удаляет все `*_cents` (§15.6).
- Потребители пересчитывают допуск локально по слепку; `access_revoked_before` в слепке — информационное поле: реальный запрет действует через `session_is_live()` без задержки на публикацию.

---

## 14. Ключи `Rules Engine`, читаемые `Node 5` (`[CTR-08]`)

Значения — настраиваемая конфигурация версии правил; указанные числа — значения по умолчанию для первичной настройки.

| Ключ | Тип | По умолчанию | Использование |
| :--- | :--- | ---: | :--- |
| `reference_base_daily_rate_cents.Apr/EM/E/AE` | `bigint` | `5000 / 8500 / 10000 / 12000` | эталон базы за 8 ч, §2.1 |
| `reference_hourly_rate_cents.EE/ESTIMATOR/SUPERVISOR` | `bigint` | `3000 / 2200 / 1800` | эталон часовой ставки ИТР |
| `employer_burden_bps` | `integer` | сумма `employer_burden_components` | §8, равенство проверяется при активации |
| `stage_admission_matrix` | набор строк | §5.2 | `stage_admission_rules` |
| `apprentice_supervision_max_per_lead` | `integer` | `2` | предел подопечных на ведущего, §5.3 |
| `license_expiry_alert_days` | `integer[]` | `{60,30,7,0}` | §6, §11.3 |
| `calibration_alert_days` | `integer[]` | `{60,30,7,0}` | §12.2 |
| `attendance_gps_retention_days` | `integer` | настраивается по `DPIA` | §7.2 |
| `attendance_retention_months` | `integer` | подтверждает бухгалтер | §7.2 |
| `max_shift_hours` | `integer` | `16` | автозакрытие смены |
| `default_geofence_radius_m` | `integer` | `150` | геозона объекта |
| `pip_shift_output_floor_bps` | `integer` | `7000` | §9.1 (`LOW_OUTPUT_SHIFTS`) |
| `pip_monthly_output_floor_bps` | `integer` | `7000` | §9.1 (`LOW_MONTHLY_OUTPUT`) |
| `escalation_low_output_shift_count` / `escalation_window_days` | `integer` | `3` / `14` | §9.1 |
| `escalation_rework_rate_bps` | `integer` | `800` | §9.1 |
| `escalation_bonus_debt_floor_cents` / `escalation_bonus_debt_periods` | `bigint` / `integer` | `15000` / `2` | §9.1 |
| `norm_benchmark_min_sessions` / `norm_benchmark_min_distinct_nodes` | `integer` | `3` / `2` | §9.3 |
| `escalation_norm_tolerance_bps` | `integer` | `1500` | §9.3 |
| `pip_duration_months` | `integer` | `1` | §9.4 |
| `debt_recovery_cap_bps` | `integer` | `5000` | только для ссылки; владелец — `03` |


---

## 15. PostgreSQL DDL `Node 5` (начало `0001_initial_schema.sql`)

Блок самодостаточен: он создаёт схемы, роли, функцию `public.gen_uuid_v7()`, всё общее ядро идентичности и выполняется **первым** в единой базовой миграции. Порядок: пролог → типы → таблицы → функции → триггеры → `RLS` → представления → сидирование → отложенные ограничения → права. Исключение из соглашения об `organization_id`: у `organizations` тенантом служит сам `id`.

### 15.0. Пролог

```sql
-- @invariant [INV-02]
create schema if not exists auth_guard;
create schema if not exists hr;

-- На управляемом Supabase роль миграции не имеет SUPERUSER (но имеет BYPASSRLS);
-- схема auth.* предоставляется платформой нативно (для локальных тестов pglite изолирована в supabase/tests/0000_pglite_auth_shim.sql).
do $$ begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'app_rpc') then
    if (select r.rolsuper from pg_catalog.pg_roles r where r.rolname = current_user) then
      create role app_rpc nologin nosuperuser bypassrls;
    end if;
  end if;
  execute 'alter default privileges in schema public, auth_guard, hr revoke all on tables from public';
  execute 'alter default privileges in schema public, auth_guard, hr revoke all on functions from public';
end $$;

-- UUIDv7: 48 бит unix-времени в мс + случайные биты; версия 7 (время, не деньги).
create or replace function public.gen_uuid_v7() returns uuid language sql volatile parallel safe as $$
  select encode(
    set_bit(set_bit(
      overlay(uuid_send(gen_random_uuid())
              placing substring(int8send((extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
              from 1 for 6),
      52, 1), 53, 1), 'hex')::uuid
$$;

create or replace function public.touch_row() returns trigger language plpgsql as $$
begin new.row_version := old.row_version + 1; new.updated_at := now(); return new; end $$;

create or replace function public.reject_mutation() returns trigger language plpgsql as $$
begin raise exception 'HistoricalFreezeError: % is immutable (%)', tg_table_name, tg_op using errcode = 'P0001'; end $$;

create or replace function hr.today() returns date language sql stable as
$$ select (now() at time zone 'Asia/Nicosia')::date $$;
```

### 15.1. Типы

```sql
-- Shared ENUM employee_role declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM employee_trust_level declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM norm_maturity_status declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM project_stand_down_status declared in 00_MASTER_CONTEXT §4.3
create type employment_status  as enum ('ACTIVE','ON_LEAVE','SUSPENDED','OFFBOARDING','ARCHIVED');
create type pay_mode           as enum ('PIECEWORK_WITH_BASE_FLOOR','HOURLY_PLUS_QUALITY_BONUS','MANAGEMENT_FIXED');
-- Shared ENUM approval_status declared in 00_MASTER_CONTEXT §4.3
create type grade_change_kind  as enum ('HIRE','PROMOTION','ROLE_CHANGE','GRADE_DOWNGRADE');
-- Shared ENUM installation_stage declared in 00_MASTER_CONTEXT §4.3
create type admission_level    as enum ('FULL','SUPERVISED','NONE');
create type gating_mode        as enum ('SOFT_WARNING','HARD_GATE');
create type license_kind       as enum ('ETEK_REGISTRATION','EAC_ELECTRICIAN_LICENCE','OTHER_CERTIFICATE');
create type license_status     as enum ('ACTIVE','SUSPENDED','REVOKED');
create type shift_status       as enum ('ON_SHIFT','CLOSED','AUTO_CLOSED');
create type correction_status  as enum ('NONE','PENDING_APPROVAL','APPROVED','REJECTED');
create type geofence_result    as enum ('INSIDE','OUTSIDE','NO_FIX');
create type escalation_signal  as enum ('LOW_OUTPUT_SHIFTS','LOW_MONTHLY_OUTPUT','HIGH_REWORK_RATE','DEEP_BONUS_DEBT','SKILL_MISMATCH');
create type escalation_state   as enum ('SIGNAL_OPEN','BENCHMARK_REQUIRED','BENCHMARK_REVIEW','DISMISSED_FALSE_SIGNAL',
  'DISMISSED_NORM_ISSUE','PIP_PENDING_APPROVAL','PIP_ACTIVE','OUTCOME_PENDING_APPROVAL',
  'CLOSED_PASSED','CLOSED_GRADE_DOWNGRADE','CLOSED_TERMINATION');
create type benchmark_verdict  as enum ('NORM_CONFIRMED','NORM_TOO_TIGHT','INCONCLUSIVE');
create type pip_status         as enum ('PENDING_APPROVAL','ACTIVE','PASSED','FAILED','ABORTED');
create type offboarding_kind   as enum ('RESIGNATION','TERMINATION_PERFORMANCE','TERMINATION_OTHER','CONTRACT_END');
create type offboarding_status as enum ('PENDING_APPROVAL','APPROVED','EXECUTED','REJECTED');
create type burden_component   as enum ('SOCIAL_INSURANCE','GESY','SOCIAL_COHESION_FUND','REDUNDANCY_FUND','HRDA',
                                        'ANNUAL_LEAVE_ACCRUAL','THIRTEENTH_SALARY_ACCRUAL');
create type burden_kind        as enum ('STATUTORY_CONTRIBUTION','ACCRUAL');
create type asset_kind         as enum ('PHONE','VEHICLE','POWER_TOOL','LAPTOP','TEST_INSTRUMENT','OTHER_SERIALIZED');
create type asset_status       as enum ('AVAILABLE','ASSIGNED','IN_REPAIR','LOST','RETIRED');
create type instrument_type    as enum ('MULTIFUNCTION_INSTALLATION_TESTER','INSULATION_RESISTANCE_TESTER','LOOP_IMPEDANCE_TESTER',
  'RCD_TESTER','CONTINUITY_TESTER','EARTH_ELECTRODE_TESTER','CLAMP_METER','LASER_LEVEL');
create type instrument_status  as enum ('ACTIVE','QUARANTINED','RETIRED');
create type calibration_result as enum ('PASS','ADJUSTED_PASS','FAIL');
create type snapshot_trigger   as enum ('SCHEDULED','ROLE_CHANGE','TRUST_LEVEL_CHANGE','ACCESS_REVOKED','OFFBOARDING','LICENSE_CHANGE',
                                        'COMP_CHANGE','CALIBRATION_CHANGE','ADMISSION_RULES_CHANGE','PERIOD_CLOSE');
```

### 15.2. Таблицы

```sql
-- @invariant [INV-02]
create table organizations (
  id uuid primary key default public.gen_uuid_v7(),
  legal_name text not null,
  contact_email text not null,
  jurisdiction_code text not null default 'CY' check (jurisdiction_code ~ '^[A-Z]{2}$'),
  regulatory_profile_id text not null default 'CY_BS7671',
  trade_pack text not null default 'electrical_cy',
  timezone text not null default 'Asia/Nicosia',
  default_locale text not null default 'ru',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1
);

-- @invariant [INV-02] [INV-06]
create table employees (
  id uuid primary key default public.gen_uuid_v7(),           -- = auth.users.id для сотрудников с входом
  organization_id uuid not null references organizations(id),
  employee_code text not null,
  full_name text not null check (length(btrim(full_name)) > 0),
  work_email text,
  work_phone_e164 text check (work_phone_e164 is null or work_phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  role employee_role not null,
  trust_level public.employee_trust_level not null default 'STANDARD_TRUST',
  employment_status employment_status not null default 'ACTIVE',
  hired_on date not null,
  terminated_on date,
  paired_lead_id uuid,
  learning_incentive_eligible boolean not null default false,
  helper_subtitle_lang text not null default 'OFF' check (helper_subtitle_lang in ('OFF','RU','PA','UR','EL')),
  login_enabled boolean not null default true,
  access_revoked_before timestamptz,                           -- kill-switch, [INV-02]
  access_revoked_reason text,
  pseudonymized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint employees_code_uq unique (organization_id, employee_code),
  constraint employees_id_org_uq unique (id, organization_id),
  constraint employees_paired_lead_fk foreign key (paired_lead_id, organization_id) references employees (id, organization_id),
  constraint employees_paired_lead_role_chk check (role = 'EM' or paired_lead_id is null),
  constraint employees_paired_lead_self_chk check (paired_lead_id is distinct from id),
  constraint employees_learning_chk check (not learning_incentive_eligible or role in ('Apr','EM')),
  constraint employees_archived_chk check ((employment_status = 'ARCHIVED') = (terminated_on is not null)),
  constraint employees_archived_revoked_chk check (employment_status <> 'ARCHIVED' or access_revoked_before = 'infinity'::timestamptz)
);
create index employees_org_role_idx on employees (organization_id, role) where employment_status = 'ACTIVE';
create index employees_paired_lead_idx on employees (paired_lead_id) where paired_lead_id is not null;

-- @invariant [INV-02] [INV-04]
create table role_permissions (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  role employee_role not null,
  namespace text not null check (namespace ~ '^[a-z]+(\.[a-z_]+)*$'),
  access text not null check (access in ('R','W','Rs','Wd')),
  created_at timestamptz not null default now(),
  constraint role_permissions_uq unique (organization_id, role, namespace)
);

-- @invariant [INV-03] [INV-06]
create table hr_audit_log (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  occurred_at timestamptz not null default now(),
  actor_employee_id uuid,
  action text not null,
  subject_table text not null,
  subject_id uuid not null,
  subject_employee_id uuid,
  entry_source text not null default 'HUMAN_ACTION' check (entry_source in ('HUMAN_ACTION','SYSTEM_ENGINE')),
  approval_status approval_status,                             -- NULL только для SYSTEM_ENGINE, [INV-06]
  reason text not null check (length(btrim(reason)) >= 3),
  constraint hr_audit_log_source_chk check ((entry_source = 'SYSTEM_ENGINE') = (approval_status is null)),
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz not null default now()
);
create index hr_audit_log_subject_idx on hr_audit_log (organization_id, subject_employee_id, occurred_at desc);

-- @invariant [INV-06]
create table performance_escalations (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null,
  signals escalation_signal[] not null check (cardinality(signals) >= 1),
  signal_payload jsonb not null default '{}'::jsonb,           -- целые метрики и id слепков, без float
  state escalation_state not null default 'SIGNAL_OPEN',
  opened_by uuid references employees(id),                     -- NULL: сформировано функцией сигналов
  benchmark_session_ids uuid[] not null default '{}',          -- мягкие ссылки на norm_benchmark_sessions (Node 2)
  benchmark_verdict benchmark_verdict,
  benchmark_deviation_bps integer,
  outcome_role_to employee_role,
  decision_reason text,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint escalations_employee_fk foreign key (employee_id, organization_id) references employees (id, organization_id),
  constraint escalations_pip_verdict_chk check (state not in ('PIP_PENDING_APPROVAL','PIP_ACTIVE','OUTCOME_PENDING_APPROVAL',
    'CLOSED_PASSED','CLOSED_GRADE_DOWNGRADE','CLOSED_TERMINATION') or benchmark_verdict = 'NORM_CONFIRMED'),
  constraint escalations_norm_issue_chk check (state <> 'DISMISSED_NORM_ISSUE' or benchmark_verdict = 'NORM_TOO_TIGHT'),
  constraint escalations_downgrade_chk check (state <> 'CLOSED_GRADE_DOWNGRADE' or outcome_role_to is not null),
  constraint escalations_closed_chk check ((state in ('DISMISSED_FALSE_SIGNAL','DISMISSED_NORM_ISSUE','CLOSED_PASSED',
    'CLOSED_GRADE_DOWNGRADE','CLOSED_TERMINATION')) = (closed_at is not null))
);
create unique index escalations_one_open_uq on performance_escalations (employee_id)
  where state not in ('DISMISSED_FALSE_SIGNAL','DISMISSED_NORM_ISSUE','CLOSED_PASSED','CLOSED_GRADE_DOWNGRADE','CLOSED_TERMINATION');

-- @invariant [INV-03] [INV-06]
create table employee_grade_history (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null,
  change_kind grade_change_kind not null,
  role_from employee_role,
  role_to employee_role not null,
  effective_date date not null default current_date,
  reason text not null check (length(btrim(reason)) >= 3),
  approved_by uuid references employees(id),
  escalation_id uuid references performance_escalations(id),
  paired_lead_id uuid,
  created_at timestamptz not null default now(),
  constraint grade_history_employee_fk foreign key (employee_id, organization_id) references employees (id, organization_id),
  constraint grade_history_approver_chk check (change_kind = 'HIRE' or approved_by is not null),
  constraint grade_history_downgrade_chk check (change_kind <> 'GRADE_DOWNGRADE' or escalation_id is not null)
);
create index grade_history_employee_idx on employee_grade_history (employee_id, effective_date desc);

-- @invariant [INV-01] [INV-04] [INV-05] [INV-06]
create table employee_comp_profiles (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null,
  pay_mode pay_mode not null,
  base_daily_rate_cents bigint check (base_daily_rate_cents > 0),
  standard_day_hours integer not null default 8 check (standard_day_hours = 8),
  hourly_rate_cents bigint check (hourly_rate_cents > 0),
  monthly_fixed_cents bigint check (monthly_fixed_cents > 0),
  itr_quality_bonus_cap_bps integer check (itr_quality_bonus_cap_bps between 0 and 10000),
  probation_until date,
  effective_from date not null,
  effective_to date,
  approval_status approval_status not null default 'PENDING_APPROVAL',
  reason text not null check (length(btrim(reason)) >= 3),
  employee_consent_ref text,
  proposed_by uuid not null references employees(id),
  decided_by uuid references employees(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint comp_profiles_employee_fk foreign key (employee_id, organization_id) references employees (id, organization_id),
  constraint comp_profiles_period_uq unique (employee_id, effective_from),
  constraint comp_profiles_dates_chk check (effective_to is null or effective_to >= effective_from),
  constraint comp_profiles_decided_chk check ((approval_status = 'PENDING_APPROVAL') = (decided_by is null)),
  constraint comp_profiles_shape_chk check (
    (pay_mode = 'PIECEWORK_WITH_BASE_FLOOR' and base_daily_rate_cents is not null and hourly_rate_cents is null
       and monthly_fixed_cents is null and itr_quality_bonus_cap_bps is null)
    or (pay_mode = 'HOURLY_PLUS_QUALITY_BONUS' and hourly_rate_cents is not null and base_daily_rate_cents is null
       and monthly_fixed_cents is null)
    or (pay_mode = 'MANAGEMENT_FIXED' and monthly_fixed_cents is not null and base_daily_rate_cents is null
       and hourly_rate_cents is null and itr_quality_bonus_cap_bps is null))
);
create unique index comp_profiles_one_current_uq on employee_comp_profiles (employee_id)
  where approval_status = 'APPROVED' and effective_to is null;

-- @invariant [INV-03] [INV-06]
create table stage_admission_rules (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  rules_version_id uuid not null,                              -- мягкая ссылка на rules_versions(id), [CTR-08]
  role employee_role not null,
  stage installation_stage not null,
  admission admission_level not null,
  gating_mode gating_mode,
  self_assign_allowed boolean not null default false,
  required_license_kind license_kind,
  effective_from date not null default current_date,
  created_at timestamptz not null default now(),
  constraint admission_rules_uq unique (organization_id, role, stage, effective_from),
  constraint admission_rules_mode_chk check ((admission = 'FULL') = (gating_mode is null)),
  constraint admission_rules_self_chk check (not self_assign_allowed or admission = 'FULL')
);

-- @invariant [INV-06]
create table employee_licenses (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null,
  license_kind license_kind not null,
  label text,
  license_number text not null,
  issuing_body text not null,
  issued_on date not null,
  expires_on date not null,
  status license_status not null default 'ACTIVE',
  document_ref text,
  verified_by uuid references employees(id),
  verified_at timestamptz,
  last_alert_days integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint licenses_employee_fk foreign key (employee_id, organization_id) references employees (id, organization_id),
  constraint licenses_uq unique (organization_id, employee_id, license_kind, license_number),
  constraint licenses_dates_chk check (expires_on > issued_on),
  constraint licenses_label_chk check (license_kind <> 'OTHER_CERTIFICATE' or label is not null)
);
create index licenses_expiry_idx on employee_licenses (organization_id, expires_on) where status = 'ACTIVE';

-- @invariant [INV-06] [INV-09]
create table attendance_shifts (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null,
  client_uuid uuid not null,                                   -- UUIDv7 клиента, идемпотентность
  project_id uuid,                                             -- общий ключ projects(id); FK — §15.8
  started_at timestamptz not null,
  ended_at timestamptz,
  status shift_status not null default 'ON_SHIFT',
  break_minutes integer not null default 0 check (break_minutes >= 0),
  worked_minutes integer generated always as (
    case when ended_at is null then null
         else greatest(0, extract(epoch from (ended_at - started_at))::integer / 60 - break_minutes) end) stored,
  start_lat_e6 integer check (start_lat_e6 between -90000000 and 90000000),
  start_lon_e6 integer check (start_lon_e6 between -180000000 and 180000000),
  start_accuracy_m integer check (start_accuracy_m >= 0),
  start_geofence geofence_result not null default 'NO_FIX',
  end_lat_e6 integer check (end_lat_e6 between -90000000 and 90000000),
  end_lon_e6 integer check (end_lon_e6 between -180000000 and 180000000),
  end_accuracy_m integer check (end_accuracy_m >= 0),
  end_geofence geofence_result,
  site_geofence_lat_e6 integer,
  site_geofence_lon_e6 integer,
  geofence_radius_m integer check (geofence_radius_m > 0),
  gps_purged_at timestamptz,
  correction_status correction_status not null default 'NONE',
  corrected_started_at timestamptz,
  corrected_ended_at timestamptz,
  correction_reason text,
  decided_by uuid references employees(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint shifts_employee_fk foreign key (employee_id, organization_id) references employees (id, organization_id),
  constraint shifts_client_uq unique (organization_id, client_uuid),
  constraint shifts_closed_chk check ((status = 'ON_SHIFT') = (ended_at is null)),
  constraint shifts_time_chk check (ended_at is null or ended_at >= started_at),
  constraint shifts_end_gps_chk check (status <> 'ON_SHIFT' or (end_lat_e6 is null and end_lon_e6 is null)),
  constraint shifts_correction_chk check (correction_status = 'NONE' or length(btrim(coalesce(correction_reason, ''))) >= 3)
);
create unique index attendance_shifts_one_open_uq on attendance_shifts (employee_id) where status = 'ON_SHIFT';

-- @invariant [INV-06]
create table pip_plans (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  escalation_id uuid not null unique references performance_escalations(id),
  employee_id uuid not null,
  supervising_ae_id uuid not null references employees(id),
  status pip_status not null default 'PENDING_APPROVAL',
  start_date date not null,
  end_date date not null,
  target_output_bps integer not null check (target_output_bps between 0 and 20000),
  target_rework_max_bps integer not null check (target_rework_max_bps between 0 and 10000),
  objectives_text text not null,
  decision_reason text,
  outcome_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint pip_employee_fk foreign key (employee_id, organization_id) references employees (id, organization_id),
  constraint pip_one_month_chk check (end_date = (start_date + interval '1 month')::date),
  constraint pip_supervisor_chk check (supervising_ae_id <> employee_id)
);
create unique index pip_one_active_uq on pip_plans (employee_id) where status in ('PENDING_APPROVAL','ACTIVE');

-- @invariant [INV-03]
create table node5_snapshots (
  id uuid primary key default public.gen_uuid_v7(),            -- snapshot_id
  organization_id uuid not null references organizations(id),
  snapshot_schema_version integer not null default 1,
  rules_version_id uuid not null,
  trigger_reason snapshot_trigger not null,
  supersedes_snapshot_id uuid references node5_snapshots(id),
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index node5_snapshots_latest_idx on node5_snapshots (organization_id, created_at desc);

-- @invariant [INV-06]
create table employee_offboardings (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null,
  kind offboarding_kind not null,
  status offboarding_status not null default 'PENDING_APPROVAL',
  escalation_id uuid references performance_escalations(id),
  planned_effective_date date not null,
  executed_at timestamptz,
  reason text not null check (length(btrim(reason)) >= 3),
  requested_by uuid not null references employees(id),
  decided_by uuid references employees(id),
  decided_at timestamptz,
  bonus_debt_writeoff_handoff boolean not null default true,   -- сигнал Node 3 через [CTR-07]
  handoff_snapshot_id uuid references node5_snapshots(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint offboardings_employee_fk foreign key (employee_id, organization_id) references employees (id, organization_id),
  constraint offboardings_perf_chk check (kind <> 'TERMINATION_PERFORMANCE' or escalation_id is not null),
  constraint offboardings_exec_chk check ((status = 'EXECUTED') = (executed_at is not null))
);
create unique index offboardings_one_open_uq on employee_offboardings (employee_id) where status in ('PENDING_APPROVAL','APPROVED');

-- @invariant [INV-01] [INV-03] [INV-04]
create table employer_burden_components (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  rules_version_id uuid not null,                              -- мягкая ссылка на rules_versions(id), [CTR-08]
  component_code burden_component not null,
  kind burden_kind not null,
  label_ru text not null,
  rate_bps integer not null check (rate_bps between 0 and 10000),
  monthly_ceiling_cents bigint check (monthly_ceiling_cents > 0),
  valid_from date not null,
  created_at timestamptz not null default now(),
  constraint burden_components_uq unique (organization_id, rules_version_id, component_code)
);

-- @invariant [INV-02]
create table assets (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  asset_tag text not null,
  asset_kind asset_kind not null,
  serial_number text not null,
  manufacturer text,
  model text,
  purchased_on date,
  asset_status asset_status not null default 'AVAILABLE',
  imei text check (imei is null or imei ~ '^[0-9]{15}$'),
  mdm_enrolled boolean not null default false,
  pwa_profile_version text,
  remote_wipe_requested_at timestamptz,
  remote_wipe_confirmed_at timestamptz,
  retired_on date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint assets_tag_uq unique (organization_id, asset_tag),
  constraint assets_serial_uq unique (organization_id, asset_kind, serial_number),
  constraint assets_typed_uq unique (id, organization_id, asset_kind),
  constraint assets_phone_only_chk check (asset_kind = 'PHONE' or
    (imei is null and not mdm_enrolled and pwa_profile_version is null and remote_wipe_requested_at is null)),
  constraint assets_wipe_chk check (remote_wipe_confirmed_at is null or remote_wipe_requested_at is not null)
);

-- @invariant [INV-02]
create table asset_assignments (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  asset_id uuid not null,
  employee_id uuid not null,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references employees(id),
  returned_at timestamptz,
  condition_out text,
  condition_in text,
  handover_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint assignments_asset_fk foreign key (asset_id) references assets(id),
  constraint assignments_employee_fk foreign key (employee_id, organization_id) references employees (id, organization_id),
  constraint assignments_time_chk check (returned_at is null or returned_at >= assigned_at)
);
create unique index asset_assignments_one_open_uq on asset_assignments (asset_id) where returned_at is null;
create index asset_assignments_employee_idx on asset_assignments (employee_id) where returned_at is null;

-- @invariant [INV-02]
create table vehicles (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  asset_id uuid not null unique,
  asset_kind asset_kind not null default 'VEHICLE' check (asset_kind = 'VEHICLE'),
  plate_number text not null,
  vin text check (vin is null or length(vin) = 17),
  make text,
  model text,
  model_year integer check (model_year between 1980 and 2100),
  insurance_expiry_date date,
  roadworthiness_expiry_date date,
  road_tax_expiry_date date,
  odometer_km integer check (odometer_km >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint vehicles_asset_fk foreign key (asset_id, organization_id, asset_kind) references assets (id, organization_id, asset_kind),
  constraint vehicles_plate_uq unique (organization_id, plate_number)
);

-- @invariant [INV-02] [INV-03]
create table test_instruments (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  asset_id uuid not null unique,
  asset_kind asset_kind not null default 'TEST_INSTRUMENT' check (asset_kind = 'TEST_INSTRUMENT'),
  instrument_type instrument_type not null,
  calibration_required boolean not null default true,
  calibration_interval_months integer check (calibration_interval_months between 1 and 60),
  calibration_due_date date,
  instrument_status instrument_status not null default 'QUARANTINED',
  status_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint instruments_asset_fk foreign key (asset_id, organization_id, asset_kind) references assets (id, organization_id, asset_kind),
  constraint instruments_interval_chk check (not calibration_required or calibration_interval_months is not null),
  constraint instruments_due_chk check (not calibration_required or instrument_status <> 'ACTIVE' or calibration_due_date is not null)
);

-- @invariant [INV-03]
create table instrument_calibrations (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  instrument_id uuid not null references test_instruments(id),
  calibrated_on date not null,
  next_due_date date not null,
  result calibration_result not null,
  certificate_number text not null,
  calibration_lab text not null,
  certificate_ref text,                                        -- ключ в Cloudflare R2: org/{org_id}/calibration/...
  suspect_since date,
  recorded_by uuid references employees(id),
  created_at timestamptz not null default now(),
  constraint calibrations_due_chk check (result = 'FAIL' or next_due_date > calibrated_on),
  constraint calibrations_uq unique (instrument_id, calibrated_on, certificate_number)
);
```

### 15.3. Функции

```sql
-- Функции auth_guard: SECURITY DEFINER, владелец — роль миграции с BYPASSRLS; search_path пуст.
create or replace function auth_guard.session_is_live() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_jwt jsonb := auth.jwt();
  v_iat bigint;
begin
  if pg_catalog.jsonb_typeof(v_jwt -> 'iat') is distinct from 'number' then
    return false;
  end if;
  v_iat := pg_catalog.floor((v_jwt ->> 'iat')::pg_catalog.numeric)::bigint;
  return exists (
    select 1 from public.employees e
    where e.id = auth.uid()
      and e.login_enabled
      and e.employment_status not in ('SUSPENDED', 'ARCHIVED')
      and (
        e.access_revoked_before is null
        or e.access_revoked_before <= pg_catalog.to_timestamp(v_iat)
      )
  );
end $$;

create or replace function auth_guard.field_session_mode() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    auth.jwt() -> 'app_metadata' ->> 'field_session_mode',
    auth.jwt() ->> 'field_session_mode'
  )
$$;

create or replace function auth_guard.current_org_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select e.organization_id from public.employees e where e.id = auth.uid() and auth_guard.session_is_live()
$$;

create or replace function auth_guard.org_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select auth_guard.current_org_id()
$$;

create or replace function auth_guard.is_on_shift(p_employee_id uuid, p_at timestamptz default now()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.attendance_shifts s
    where s.employee_id = p_employee_id
      and s.status = 'ON_SHIFT'
      and s.started_at <= p_at
      and (s.ended_at is null or s.ended_at >= p_at)
      and (
        (
          auth.role() = 'service_role'
          and pg_catalog.current_setting('role', true) is distinct from 'authenticated'
          and session_user <> 'authenticated'
        )
        or (
          auth_guard.session_is_live()
          and s.organization_id = auth_guard.current_org_id()
        )
      )
  )
$$;

create or replace function auth_guard.project_blocks_new_work(
  p_project_id uuid,
  p_org_id uuid,
  p_at timestamptz default now()
) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_status text;
  v_until timestamptz;
begin
  if p_project_id is null or p_org_id is null then
    return true;
  end if;
  select p.stand_down_status::text, p.stand_down_override_until
    into v_status, v_until
    from public.projects p
   where p.id = p_project_id
     and p.organization_id = p_org_id;
  if not found then
    return true;
  end if;
  if v_status = 'STAND_DOWN_ACTIVE' then
    return true;
  end if;
  if v_status = 'STAND_DOWN_OVERRIDDEN' and (v_until is null or v_until <= coalesce(p_at, now())) then
    return true;
  end if;
  return false;
end $$;

create or replace function auth_guard.my_role() returns public.employee_role
language sql stable security definer set search_path = '' as $$
  select e.role from public.employees e where e.id = auth.uid() and auth_guard.session_is_live()
$$;

create or replace function auth_guard.has_perm(permission_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth_guard.session_is_live() and exists (
    select 1
    from public.employees e
    join public.role_permissions rp on rp.organization_id = e.organization_id and rp.role = e.role
    where e.id = auth.uid()
      and case
            -- Привилегированные ключи жизненного цикла: строго явный грант (только DIRECTOR)
            when permission_key in ('quote.approve','quote.sign','quote.adjust') then
              rp.namespace = permission_key and rp.access = 'W'
            when permission_key = 'qa.template.write' then
              rp.namespace = 'qa.template' and rp.access = 'W'
            when permission_key = 'qa.snapshot.publish' then
              rp.namespace = 'qa.snapshot' and rp.access = 'W'
            -- Полевая синхронизация Envelope v1: явный грант field.sync
            when permission_key = 'field.sync' then
              rp.namespace = 'field.sync' and rp.access = 'W'
            -- Черновая запись сметы: ESTIMATOR (quote = Wd) и DIRECTOR (quote.draft = W), без EE
            when permission_key = 'quote.draft.write' then
              (rp.namespace = 'quote' and rp.access = 'Wd')
              or (rp.namespace = 'quote.draft' and rp.access = 'W')
            -- Решатель графа и клонирование проекта: EE, ESTIMATOR, DIRECTOR
            when permission_key in ('quote.solve','quote.clone') then
              rp.namespace = 'quote' and rp.access in ('W','Wd')
            else
              (
                rp.namespace = regexp_replace(permission_key, '\.[a-z_]+$', '')
                or (
                  left(regexp_replace(permission_key, '\.[a-z_]+$', ''), length(rp.namespace) + 1) = rp.namespace || '.'
                  -- Изоляция ценового дерева quote.price.% от инженерного гранта quote [INV-04]
                  and not (rp.namespace = 'quote' and permission_key like 'quote.price.%')
                  and not (rp.namespace = 'qa' and (permission_key like 'qa.template.%' or permission_key like 'qa.snapshot.%'))
                )
              )
              and case substring(permission_key from '\.([a-z_]+)$')
                    when 'read'        then rp.access in ('R','W','Wd')
                    when 'read_own'    then rp.access in ('Rs','R','W')
                    when 'write_draft' then rp.access in ('Wd','W')
                    when 'write'       then rp.access = 'W'
                    else false end
          end
  )
$$;

create or replace function hr.employer_burden_bps(p_rules_version uuid) returns integer
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(c.rate_bps), 0)::integer from public.employer_burden_components c where c.rules_version_id = p_rules_version
$$;

create or replace function hr.strip_comp(p jsonb) returns jsonb language sql immutable as $$
  select jsonb_set(p, '{employees}', coalesce((
    select jsonb_agg(e #- '{comp_profile_ref,base_daily_rate_cents}' #- '{comp_profile_ref,hourly_rate_cents}'
                       #- '{comp_profile_ref,monthly_fixed_cents}')
    from jsonb_array_elements(p -> 'employees') e), '[]'::jsonb))
$$;

create or replace function hr.instrument_is_selectable(p_instrument uuid, p_on date default hr.today()) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.test_instruments t
    where t.id = p_instrument and t.instrument_status = 'ACTIVE'
      and (not t.calibration_required or (t.calibration_due_date is not null and t.calibration_due_date >= p_on)))
$$;

create or replace function hr.check_stage_admission(
  p_employee uuid,
  p_stage public.installation_stage,
  p_lead uuid default null,
  p_norm_maturity public.norm_maturity_status default 'LIVE_VALIDATED'
)
returns text language plpgsql stable security definer set search_path = '' as $$
declare e public.employees%rowtype; r public.stage_admission_rules%rowtype; v_lead_ok boolean := false;
        v_adm public.admission_level; v_pip uuid;
begin
  select * into e from public.employees x where x.id = p_employee;
  if not found or e.employment_status <> 'ACTIVE' then return 'DENY'; end if;
  if p_norm_maturity = 'SHADOW_RUN' and e.trust_level <> 'HIGH_TRUST_BENCHMARK' then
    return 'DENY_SHADOW_RUN_TRUST_REQUIRED';
  end if;
  select * into r from public.stage_admission_rules a
   where a.organization_id = e.organization_id and a.role = e.role and a.stage = p_stage and a.effective_from <= hr.today()
   order by a.effective_from desc limit 1;
  if not found then return 'DENY'; end if;
  if r.required_license_kind is not null and not exists (
       select 1 from public.employee_licenses l where l.employee_id = e.id and l.license_kind = r.required_license_kind
          and l.status = 'ACTIVE' and l.expires_on >= hr.today()) then return 'DENY'; end if;
  v_adm := r.admission;
  select p.supervising_ae_id into v_pip from public.pip_plans p where p.employee_id = e.id and p.status = 'ACTIVE';
  if v_adm = 'FULL' and v_pip is not null then
    if p_lead is not null and p_lead = v_pip then v_lead_ok := true; end if;
    return case when v_lead_ok then 'ALLOW' else 'DENY' end;       -- PIP: надзор AE обязателен
  end if;
  if v_adm = 'FULL' then return 'ALLOW'; end if;
  if v_adm = 'SUPERVISED' and p_lead is not null then
    select exists (
      select 1 from public.employees l
      join public.stage_admission_rules la on la.organization_id = l.organization_id and la.role = l.role
           and la.stage = p_stage and la.admission = 'FULL' and la.effective_from <= hr.today()
      where l.id = p_lead and l.organization_id = e.organization_id and l.employment_status = 'ACTIVE'
        and l.role in ('E','AE') and (e.role <> 'EM' or e.paired_lead_id = l.id)) into v_lead_ok;
    if v_lead_ok then return 'ALLOW'; end if;
  end if;
  return case when r.gating_mode = 'HARD_GATE' then 'DENY' else 'WARN' end;
end $$;

create or replace function hr.record_stage_admission_override(
  p_employee uuid,
  p_stage public.installation_stage,
  p_task_id uuid,
  p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := auth_guard.current_org_id();
  v_verdict text;
  v_log_id uuid;
begin
  if not auth_guard.session_is_live() or v_org is null then
    raise exception 'SessionRevoked' using errcode = '42501';
  end if;
  if not (auth_guard.has_perm('qa.dispatch.write') or auth_guard.has_perm('hr.admission.write')) then
    raise exception 'PermissionDenied: stage admission override requires SUPERVISOR or DIRECTOR' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'ReasonRequired' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.employees e where e.id = p_employee and e.organization_id = v_org) then
    raise exception 'EmployeeNotFound' using errcode = 'P0001';
  end if;
  v_verdict := hr.check_stage_admission(p_employee, p_stage, null, 'LIVE_VALIDATED');
  if v_verdict in ('DENY','DENY_SHADOW_RUN_TRUST_REQUIRED') then
    raise exception 'StageAdmissionHardGate: statutory P0 / HARD_GATE admission (%) cannot be overridden', v_verdict using errcode = 'P0001';
  end if;
  insert into public.hr_audit_log (
    organization_id, actor_employee_id, action, subject_table, subject_id, subject_employee_id,
    entry_source, approval_status, reason, after_state
  ) values (
    v_org, auth.uid(), 'STAGE_ADMISSION_WARN_OVERRIDE', 'stage_admission_rules', p_task_id, p_employee,
    'HUMAN_ACTION', 'APPROVED', btrim(p_reason),
    jsonb_build_object('stage', p_stage, 'verdict', v_verdict)
  ) returning id into v_log_id;
  return v_log_id;
end $$;

create or replace function hr.revoke_access(p_employee uuid, p_reason text, p_permanent boolean default false,
                                            p_remote_wipe boolean default null) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_until timestamptz;
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'ReasonRequired' using errcode = 'P0001'; end if;
  if not auth_guard.has_perm('hr.roster.write') then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.employees where id = p_employee and organization_id = auth_guard.current_org_id()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_until := case when p_permanent then 'infinity'::timestamptz
                  else date_trunc('second', clock_timestamp()) + interval '1 second' end;
  perform set_config('dos.change_reason', p_reason, true);
  update public.employees
     set access_revoked_before = greatest(coalesce(access_revoked_before, '-infinity'::timestamptz), v_until),
         access_revoked_reason = p_reason,
         login_enabled = case when p_permanent then false else login_enabled end
   where id = p_employee;
  if coalesce(p_remote_wipe, p_permanent) then
    update public.assets a set remote_wipe_requested_at = coalesce(a.remote_wipe_requested_at, now())
     where a.asset_kind = 'PHONE' and a.organization_id = auth_guard.current_org_id()
       and exists (select 1 from public.asset_assignments s where s.asset_id = a.id and s.employee_id = p_employee and s.returned_at is null);
  end if;
  perform pg_notify('node5_snapshot_requested',
    jsonb_build_object('reason', 'ACCESS_REVOKED', 'employee_id', p_employee)::text);
  return v_until;
end $$;

create or replace function hr.change_role(p_employee uuid, p_role public.employee_role, p_kind public.grade_change_kind,
                                          p_reason text, p_escalation uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not auth_guard.has_perm('hr.roster.write') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_kind not in ('PROMOTION','ROLE_CHANGE','GRADE_DOWNGRADE') then raise exception 'InvalidChangeKind' using errcode = 'P0001'; end if;
  if p_kind = 'GRADE_DOWNGRADE' and p_escalation is null then raise exception 'EscalationRequired' using errcode = 'P0001'; end if;
  perform set_config('dos.change_reason', p_reason, true);
  perform set_config('dos.grade_change_kind', p_kind::text, true);
  perform set_config('dos.escalation_id', coalesce(p_escalation::text, ''), true);
  update public.employees set role = p_role where id = p_employee and organization_id = auth_guard.current_org_id();
  if not found then raise exception 'EmployeeNotFound' using errcode = 'P0001'; end if;
end $$;

create or replace function hr.insert_workforce_snapshot(p_org uuid, p_rules_version uuid, p_reason public.snapshot_trigger,
                                                        p_payload jsonb, p_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_prev uuid; v_id uuid;
begin
  if auth.role() is distinct from 'service_role' and not auth_guard.has_perm('hr.roster.write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select s.id into v_prev from public.node5_snapshots s where s.organization_id = p_org order by s.created_at desc limit 1;
  insert into public.node5_snapshots (organization_id, rules_version_id, trigger_reason, supersedes_snapshot_id, payload_hash, payload)
  values (p_org, p_rules_version, p_reason, v_prev, p_hash, p_payload) returning id into v_id;
  return v_id;
end $$;
```

Функции `auth.uid()`, `auth.jwt()`, `auth.role()` предоставляет `Supabase`; для `pglite` их воспроизводит оболочка `auth` из §15.0 (чтение `request.jwt.claims`).

### 15.4. Триггеры

```sql
create or replace function hr.employees_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_lead record;
begin
  if new.role <> 'EM' then new.paired_lead_id := null; end if;
  if new.paired_lead_id is not null then
    select l.role, l.employment_status into v_lead from public.employees l
     where l.id = new.paired_lead_id and l.organization_id = new.organization_id;
    if not found or v_lead.role not in ('E','AE') or v_lead.employment_status <> 'ACTIVE' then
      raise exception 'PairedLeadInvalid: lead must be an active E or AE of the same organization' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    if old.access_revoked_before is not null
       and (new.access_revoked_before is null or new.access_revoked_before < old.access_revoked_before)
       and coalesce(current_setting('dos.reinstate', true), '') <> 'on' then
      raise exception 'KillSwitchMonotonic: access_revoked_before may only increase' using errcode = 'P0001';
    end if;
    if new.role is distinct from old.role and nullif(btrim(coalesce(current_setting('dos.change_reason', true), '')), '') is null then
      raise exception 'ReasonRequired: role change' using errcode = 'P0001';
    end if;
    if old.role = 'DIRECTOR' and old.employment_status = 'ACTIVE'
       and (new.role <> 'DIRECTOR' or new.employment_status <> 'ACTIVE' or new.access_revoked_before = 'infinity')
       and not exists (select 1 from public.employees d where d.organization_id = old.organization_id and d.id <> old.id
                         and d.role = 'DIRECTOR' and d.employment_status = 'ACTIVE'
                         and d.access_revoked_before is distinct from 'infinity'::timestamptz) then
      raise exception 'LastDirectorProtected' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create or replace function hr.employees_grade_history() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_kind public.grade_change_kind;
begin
  if tg_op = 'INSERT' then v_kind := 'HIRE';
  elsif new.role is distinct from old.role then
    v_kind := coalesce(nullif(current_setting('dos.grade_change_kind', true), '')::public.grade_change_kind, 'ROLE_CHANGE');
  else return new; end if;
  insert into public.employee_grade_history (organization_id, employee_id, change_kind, role_from, role_to, reason, approved_by, escalation_id, paired_lead_id)
  values (new.organization_id, new.id, v_kind, case when tg_op = 'UPDATE' then old.role end, new.role,
          coalesce(nullif(btrim(current_setting('dos.change_reason', true)), ''), 'HIRE: initial role'),
          auth.uid(), nullif(current_setting('dos.escalation_id', true), '')::uuid, new.paired_lead_id);
  return new;
end $$;

create or replace function hr.audit_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) - 'updated_at' - 'row_version' end;
  v_new jsonb := to_jsonb(new) - 'updated_at' - 'row_version';
  v_reason text := coalesce(nullif(btrim(current_setting('dos.change_reason', true)), ''),
                            nullif(btrim(v_new ->> 'reason'), ''), nullif(btrim(v_new ->> 'decision_reason'), ''));
begin
  if tg_op = 'UPDATE' and v_old = v_new then return new; end if;
  if v_reason is null then
    if tg_argv[0] = 'strict' then raise exception 'ReasonRequired: % on %', tg_op, tg_table_name using errcode = 'P0001'; end if;
    v_reason := 'SYSTEM: ' || tg_op || ' ' || tg_table_name;
  end if;
  insert into public.hr_audit_log (organization_id, actor_employee_id, action, subject_table, subject_id, subject_employee_id,
                                   entry_source, approval_status, reason, before_state, after_state)
  values (new.organization_id, auth.uid(), tg_op || ':' || tg_table_name, tg_table_name, new.id,
          case when tg_table_name = 'employees' then new.id else (v_new ->> 'employee_id')::uuid end,
          case when v_reason like 'SYSTEM:%' then 'SYSTEM_ENGINE' else 'HUMAN_ACTION' end,
          case when v_reason like 'SYSTEM:%' then null
               when v_new::text like '%"PENDING_APPROVAL"%' then 'PENDING_APPROVAL' else 'APPROVED' end::public.approval_status,
          v_reason, v_old, v_new);
  return new;
end $$;

create or replace function hr.comp_profile_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_role public.employee_role; v_prev public.employee_comp_profiles%rowtype;
begin
  select e.role into v_role from public.employees e where e.id = new.employee_id and e.organization_id = new.organization_id;
  if v_role is null then raise exception 'EmployeeNotFound' using errcode = 'P0001'; end if;
  if new.pay_mode <> (case when v_role in ('Apr','EM','E','AE') then 'PIECEWORK_WITH_BASE_FLOOR'
                           when v_role in ('EE','ESTIMATOR','SUPERVISOR') then 'HOURLY_PLUS_QUALITY_BONUS'
                           else 'MANAGEMENT_FIXED' end)::public.pay_mode then
    raise exception 'PayModeRoleMismatch: role % requires another pay_mode', v_role using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    if (new.employee_id, new.pay_mode, new.base_daily_rate_cents, new.hourly_rate_cents, new.monthly_fixed_cents,
        new.itr_quality_bonus_cap_bps, new.effective_from, new.employee_consent_ref)
       is distinct from (old.employee_id, old.pay_mode, old.base_daily_rate_cents, old.hourly_rate_cents, old.monthly_fixed_cents,
        old.itr_quality_bonus_cap_bps, old.effective_from, old.employee_consent_ref) then
      raise exception 'CompProfileImmutable: create a new profile version' using errcode = 'P0001';
    end if;
    if old.approval_status <> 'PENDING_APPROVAL' and new.approval_status is distinct from old.approval_status then
      raise exception 'ApprovalFinal' using errcode = 'P0001';
    end if;
  end if;
  if new.approval_status <> 'PENDING_APPROVAL' and new.decided_by is null then
    new.decided_by := auth.uid(); new.decided_at := now();
  end if;
  if new.approval_status = 'APPROVED' and (tg_op = 'INSERT' or old.approval_status = 'PENDING_APPROVAL') then
    select * into v_prev from public.employee_comp_profiles p
     where p.employee_id = new.employee_id and p.approval_status = 'APPROVED' and p.effective_to is null and p.id <> new.id
     order by p.effective_from desc limit 1;
    if found then
      if v_prev.base_daily_rate_cents is not null and new.base_daily_rate_cents < v_prev.base_daily_rate_cents
         and new.employee_consent_ref is null then
        raise exception 'ConsentRequired: base_daily_rate_cents cannot decrease without employee consent' using errcode = 'P0001';
      end if;
      update public.employee_comp_profiles set effective_to = new.effective_from - 1 where id = v_prev.id;
    end if;
  end if;
  return new;
end $$;

create or replace function hr.escalation_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.employees e where e.id = new.employee_id and e.role in ('Apr','EM','E','AE')) then
      raise exception 'EscalationSubjectInvalid: field roles only' using errcode = 'P0001';
    end if;
    if new.state <> 'SIGNAL_OPEN' then raise exception 'InitialStateInvalid' using errcode = 'P0001'; end if;
    return new;
  end if;
  if new.state is distinct from old.state then
    if not exists (select 1 from (values
        ('SIGNAL_OPEN','BENCHMARK_REQUIRED'),('SIGNAL_OPEN','DISMISSED_FALSE_SIGNAL'),
        ('BENCHMARK_REQUIRED','BENCHMARK_REVIEW'),
        ('BENCHMARK_REVIEW','PIP_PENDING_APPROVAL'),('BENCHMARK_REVIEW','DISMISSED_NORM_ISSUE'),('BENCHMARK_REVIEW','BENCHMARK_REQUIRED'),
        ('PIP_PENDING_APPROVAL','PIP_ACTIVE'),('PIP_PENDING_APPROVAL','DISMISSED_FALSE_SIGNAL'),
        ('PIP_ACTIVE','OUTCOME_PENDING_APPROVAL'),
        ('OUTCOME_PENDING_APPROVAL','CLOSED_PASSED'),('OUTCOME_PENDING_APPROVAL','CLOSED_GRADE_DOWNGRADE'),
        ('OUTCOME_PENDING_APPROVAL','CLOSED_TERMINATION')) t(f, t2)
        where t.f = old.state::text and t.t2 = new.state::text) then
      raise exception 'EscalationTransitionInvalid: % -> %', old.state, new.state using errcode = 'P0001';
    end if;
    if new.decision_reason is null or new.decision_reason is not distinct from old.decision_reason then
      raise exception 'ReasonRequired: escalation transition' using errcode = 'P0001';
    end if;
    if new.state = 'CLOSED_GRADE_DOWNGRADE' and not exists
       (select 1 from public.employee_grade_history h where h.escalation_id = new.id and h.change_kind = 'GRADE_DOWNGRADE') then
      raise exception 'GradeHistoryMissing' using errcode = 'P0001';
    end if;
    if new.state = 'CLOSED_TERMINATION' and not exists
       (select 1 from public.employee_offboardings o where o.escalation_id = new.id and o.status in ('APPROVED','EXECUTED')) then
      raise exception 'OffboardingMissing' using errcode = 'P0001';
    end if;
    if new.state in ('DISMISSED_FALSE_SIGNAL','DISMISSED_NORM_ISSUE','CLOSED_PASSED','CLOSED_GRADE_DOWNGRADE','CLOSED_TERMINATION') then
      new.closed_at := now();
    end if;
  end if;
  return new;
end $$;

create or replace function hr.pip_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.employees a where a.id = new.supervising_ae_id
                  and a.organization_id = new.organization_id and a.role = 'AE' and a.employment_status = 'ACTIVE') then
    raise exception 'PipSupervisorInvalid: supervisor must be an active AE' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function hr.attendance_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.status <> 'ON_SHIFT'
     and (new.started_at, new.ended_at, new.break_minutes) is distinct from (old.started_at, old.ended_at, old.break_minutes) then
    raise exception 'ShiftClosed: use the correction workflow' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and old.correction_status = 'PENDING_APPROVAL' and new.correction_status = 'APPROVED' then
    new.started_at := coalesce(new.corrected_started_at, new.started_at);
    new.ended_at := coalesce(new.corrected_ended_at, new.ended_at);
    new.decided_by := auth.uid(); new.decided_at := now();
  end if;
  return new;
end $$;

create or replace function hr.asset_assignment_sync() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.employees e where e.id = new.employee_id and e.employment_status = 'ACTIVE') then
      raise exception 'AssigneeNotActive' using errcode = 'P0001';
    end if;
    update public.assets set asset_status = 'ASSIGNED' where id = new.asset_id and asset_status = 'AVAILABLE';
    if not found then raise exception 'AssetNotAvailable' using errcode = 'P0001'; end if;
  elsif old.returned_at is null and new.returned_at is not null then
    update public.assets set asset_status = 'AVAILABLE' where id = new.asset_id and asset_status = 'ASSIGNED';
  end if;
  return new;
end $$;

create or replace function hr.calibration_apply() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_prev date;
begin
  select max(c.calibrated_on) into v_prev from public.instrument_calibrations c where c.instrument_id = new.instrument_id;
  if new.result <> 'PASS' then new.suspect_since := v_prev; end if;
  return new;
end $$;

create or replace function hr.calibration_after() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.result = 'FAIL' then
    update public.test_instruments set instrument_status = 'QUARANTINED', status_reason = 'CALIBRATION_FAIL' where id = new.instrument_id;
  else
    update public.test_instruments set calibration_due_date = new.next_due_date, instrument_status = 'ACTIVE', status_reason = null
     where id = new.instrument_id and instrument_status <> 'RETIRED';
  end if;
  return new;
end $$;

create or replace function hr.notify_snapshot() returns trigger language plpgsql as $$
begin
  perform pg_notify('node5_snapshot_requested', jsonb_build_object('table', tg_table_name, 'organization_id', new.organization_id)::text);
  return new;
end $$;

create trigger trg_employees_guard before insert or update on employees for each row execute function hr.employees_guard();
create trigger trg_employees_grade_history after insert or update of role on employees for each row execute function hr.employees_grade_history();
create trigger trg_employees_audit_ins after insert on employees for each row execute function hr.audit_row('plain');
create trigger trg_employees_audit_upd after update on employees for each row
  when ((old.role, old.employment_status, old.access_revoked_before, old.paired_lead_id)
        is distinct from (new.role, new.employment_status, new.access_revoked_before, new.paired_lead_id))
  execute function hr.audit_row('strict');
create trigger trg_employee_comp_profiles_guard before insert or update on employee_comp_profiles for each row execute function hr.comp_profile_guard();
create trigger trg_employee_comp_profiles_audit after insert or update on employee_comp_profiles for each row execute function hr.audit_row('strict');
create trigger trg_performance_escalations_guard before insert or update on performance_escalations for each row execute function hr.escalation_guard();
create trigger trg_performance_escalations_audit_ins after insert on performance_escalations for each row execute function hr.audit_row('plain');
create trigger trg_performance_escalations_audit_upd after update on performance_escalations for each row execute function hr.audit_row('strict');
create trigger trg_pip_plans_guard before insert or update of supervising_ae_id on pip_plans for each row execute function hr.pip_guard();
create trigger trg_pip_plans_audit_ins after insert on pip_plans for each row execute function hr.audit_row('plain');
create trigger trg_pip_plans_audit_upd after update on pip_plans for each row execute function hr.audit_row('strict');
create trigger trg_employee_offboardings_audit after insert or update on employee_offboardings for each row execute function hr.audit_row('strict');
create trigger trg_employee_licenses_audit after insert or update on employee_licenses for each row execute function hr.audit_row('plain');
create trigger trg_attendance_shifts_guard before update on attendance_shifts for each row execute function hr.attendance_guard();
create trigger trg_asset_assignments_sync before insert or update on asset_assignments for each row execute function hr.asset_assignment_sync();
create trigger trg_instrument_calibrations_apply before insert on instrument_calibrations for each row execute function hr.calibration_apply();
create trigger trg_instrument_calibrations_after after insert on instrument_calibrations for each row execute function hr.calibration_after();

do $$ declare t text; begin
  foreach t in array array['employees','employee_licenses','test_instruments','instrument_calibrations','employee_comp_profiles'] loop
    execute format('create trigger trg_%s_snapshot after insert or update on public.%I for each row execute function hr.notify_snapshot()', t, t);
  end loop;
  foreach t in array array['organizations','employees','employee_comp_profiles','employee_licenses','attendance_shifts',
      'performance_escalations','pip_plans','employee_offboardings','assets','asset_assignments','vehicles','test_instruments'] loop
    execute format('create trigger trg_%s_touch before update on public.%I for each row execute function public.touch_row()', t, t);
  end loop;
  -- @invariant [INV-03]: неизменяемые таблицы
  foreach t in array array['employee_grade_history','stage_admission_rules','employer_burden_components','role_permissions',
      'instrument_calibrations','node5_snapshots','hr_audit_log'] loop
    execute format('create trigger trg_%s_immutable before update or delete on public.%I for each row execute function public.reject_mutation()', t, t);
  end loop;
  -- @invariant [INV-03] [INV-05]: запрет физического DELETE на операционных таблицах Node 5 (защита истории и 35(I)/2007)
  foreach t in array array['organizations','employees','employee_comp_profiles','attendance_shifts',
      'performance_escalations','pip_plans','employee_offboardings','employee_licenses',
      'assets','asset_assignments','vehicles','test_instruments'] loop
    execute format('create trigger trg_%s_no_delete before delete on public.%I for each row execute function public.reject_mutation()', t, t);
    execute format('create trigger trg_%s_no_delete_stmt before delete on public.%I for each statement execute function public.fn_forbid_mutation()', t, t);
  end loop;
end $$;
```

### 15.5. `RLS`: включение и политики

```sql
alter table organizations enable row level security;             alter table organizations force row level security;
alter table employees enable row level security;                 alter table employees force row level security;
alter table role_permissions enable row level security;          alter table role_permissions force row level security;
alter table hr_audit_log enable row level security;              alter table hr_audit_log force row level security;
alter table performance_escalations enable row level security;   alter table performance_escalations force row level security;
alter table employee_grade_history enable row level security;    alter table employee_grade_history force row level security;
alter table employee_comp_profiles enable row level security;    alter table employee_comp_profiles force row level security;
alter table stage_admission_rules enable row level security;     alter table stage_admission_rules force row level security;
alter table employee_licenses enable row level security;         alter table employee_licenses force row level security;
alter table attendance_shifts enable row level security;         alter table attendance_shifts force row level security;
alter table pip_plans enable row level security;                 alter table pip_plans force row level security;
alter table node5_snapshots enable row level security;           alter table node5_snapshots force row level security;
alter table employee_offboardings enable row level security;     alter table employee_offboardings force row level security;
alter table employer_burden_components enable row level security; alter table employer_burden_components force row level security;
alter table assets enable row level security;                    alter table assets force row level security;
alter table asset_assignments enable row level security;         alter table asset_assignments force row level security;
alter table vehicles enable row level security;                  alter table vehicles force row level security;
alter table test_instruments enable row level security;          alter table test_instruments force row level security;
alter table instrument_calibrations enable row level security;   alter table instrument_calibrations force row level security;

-- organizations / employees
create policy organizations_select on organizations for select to authenticated
  using (id = auth_guard.current_org_id());
create policy organizations_update on organizations for update to authenticated
  using (id = auth_guard.current_org_id() and auth_guard.has_perm('hr.roster.write'))
  with check (id = auth_guard.current_org_id());
create policy employees_select_self on employees for select to authenticated
  using (id = auth.uid() and auth_guard.session_is_live());
create policy employees_select_roster on employees for select to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.roster.read'));
create policy employees_write on employees for all to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.roster.write'))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.roster.write'));

-- role_permissions, audit
create policy role_permissions_select on role_permissions for select to authenticated
  using (organization_id = auth_guard.current_org_id() and (role = auth_guard.my_role() or auth_guard.has_perm('audit.read')));
create policy hr_audit_log_select on hr_audit_log for select to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('audit.read'));

-- история грейдов (запись — только триггер)
create policy grade_history_select_self on employee_grade_history for select to authenticated
  using (employee_id = auth.uid() and auth_guard.has_perm('hr.read_own'));
create policy grade_history_select_roster on employee_grade_history for select to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.roster.read'));

-- комп-профили: только DIRECTOR ([INV-04])
create policy comp_profiles_all on employee_comp_profiles for all to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('finance.comp.read'))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('finance.comp.write'));

-- матрица допуска
create policy admission_select on stage_admission_rules for select to authenticated
  using (organization_id = auth_guard.current_org_id()
         and ((role = auth_guard.my_role() and auth_guard.has_perm('hr.read_own')) or auth_guard.has_perm('hr.admission.read')));
create policy admission_insert on stage_admission_rules for insert to authenticated
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.admission.write'));

-- лицензии
create policy licenses_select_self on employee_licenses for select to authenticated
  using (employee_id = auth.uid() and auth_guard.has_perm('hr.read_own'));
create policy licenses_select_roster on employee_licenses for select to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.licenses.read'));
create policy licenses_write on employee_licenses for all to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.licenses.write'))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.licenses.write'));

-- табель
create policy shifts_select_self on attendance_shifts for select to authenticated
  using (employee_id = auth.uid() and auth_guard.has_perm('hr.read_own'));
create policy shifts_insert_self on attendance_shifts for insert to authenticated
  with check (employee_id = auth.uid() and organization_id = auth_guard.current_org_id()
              and status = 'ON_SHIFT' and auth_guard.has_perm('hr.read_own'));
create policy shifts_update_self on attendance_shifts for update to authenticated
  using (employee_id = auth.uid() and status = 'ON_SHIFT' and auth_guard.has_perm('hr.read_own'))
  with check (employee_id = auth.uid() and organization_id = auth_guard.current_org_id());
create policy shifts_director on attendance_shifts for all to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.attendance.write'))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.attendance.write'));

-- эскалации и PIP
create policy escalations_select_subject on performance_escalations for select to authenticated
  using (employee_id = auth.uid() and auth_guard.has_perm('hr.read_own')
         and state in ('PIP_PENDING_APPROVAL','PIP_ACTIVE','OUTCOME_PENDING_APPROVAL','CLOSED_PASSED','CLOSED_GRADE_DOWNGRADE','CLOSED_TERMINATION'));
create policy escalations_director on performance_escalations for all to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.escalation.write'))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.escalation.write'));
create policy pip_select_involved on pip_plans for select to authenticated
  using ((employee_id = auth.uid() or supervising_ae_id = auth.uid()) and auth_guard.has_perm('hr.read_own'));
create policy pip_director on pip_plans for all to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.escalation.write'))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.escalation.write'));
create policy offboardings_director on employee_offboardings for all to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.escalation.write'))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('hr.escalation.write'));

-- burden и слепки
create policy burden_select on employer_burden_components for select to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('finance.payroll.burden.read'));
create policy burden_insert on employer_burden_components for insert to authenticated
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('finance.payroll.burden.write'));
create policy node5_snapshots_select on node5_snapshots for select to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('finance.comp.read'));

-- активы: чтение по assets.read либо по собственной открытой выдаче
create policy assets_select on assets for select to authenticated
  using (organization_id = auth_guard.current_org_id() and (auth_guard.has_perm('assets.read') or (auth_guard.has_perm('assets.read_own')
         and exists (select 1 from asset_assignments s where s.asset_id = assets.id and s.employee_id = auth.uid() and s.returned_at is null))));
create policy assets_write on assets for all to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('assets.write'))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('assets.write'));
create policy assignments_select on asset_assignments for select to authenticated
  using (organization_id = auth_guard.current_org_id() and (auth_guard.has_perm('assets.read')
         or (employee_id = auth.uid() and auth_guard.has_perm('assets.read_own'))));
create policy assignments_write on asset_assignments for all to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('assets.write'))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('assets.write'));
create policy vehicles_select on vehicles for select to authenticated
  using (organization_id = auth_guard.current_org_id() and (auth_guard.has_perm('assets.read') or (auth_guard.has_perm('assets.read_own')
         and exists (select 1 from asset_assignments s where s.asset_id = vehicles.asset_id and s.employee_id = auth.uid() and s.returned_at is null))));
create policy vehicles_write on vehicles for all to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('assets.write'))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('assets.write'));
create policy instruments_select on test_instruments for select to authenticated
  using (organization_id = auth_guard.current_org_id() and (auth_guard.has_perm('assets.read') or (auth_guard.has_perm('assets.read_own')
         and exists (select 1 from asset_assignments s where s.asset_id = test_instruments.asset_id and s.employee_id = auth.uid() and s.returned_at is null))));
create policy instruments_write on test_instruments for all to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('assets.write'))
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('assets.write'));
create policy calibrations_select on instrument_calibrations for select to authenticated
  using (organization_id = auth_guard.current_org_id() and (auth_guard.has_perm('assets.read') or (auth_guard.has_perm('assets.read_own')
         and exists (select 1 from test_instruments t join asset_assignments s on s.asset_id = t.asset_id
                      where t.id = instrument_calibrations.instrument_id and s.employee_id = auth.uid() and s.returned_at is null))));
create policy calibrations_insert on instrument_calibrations for insert to authenticated
  with check (organization_id = auth_guard.current_org_id() and auth_guard.has_perm('assets.write'));
```

### 15.6. Представления (`security_invoker`, ноль `*_cents` кроме `DIRECTOR_VIEW`)

```sql
create view v_employee_roster with (security_invoker = true) as
  select id, organization_id, employee_code, full_name, role, employment_status, paired_lead_id, learning_incentive_eligible, hired_on
  from employees;

create view v_itr_roster with (security_invoker = true) as
  select id as employee_id, organization_id, role, employment_status
  from employees where role in ('ESTIMATOR','SUPERVISOR','EE') and employment_status in ('ACTIVE','ON_LEAVE');

create view v_employee_admission with (security_invoker = true) as
  select e.id as employee_id, e.organization_id, a.stage, a.admission, a.gating_mode, a.self_assign_allowed, a.required_license_kind
  from employees e
  join lateral (select distinct on (r.stage) r.* from stage_admission_rules r
                 where r.organization_id = e.organization_id and r.role = e.role and r.effective_from <= hr.today()
                 order by r.stage, r.effective_from desc) a on true;

create view v_license_expiry with (security_invoker = true) as
  select l.id, l.organization_id, l.employee_id, l.license_kind, l.license_number, l.status, l.expires_on,
         (l.expires_on - hr.today()) as days_to_expiry, (l.expires_on < hr.today()) as is_expired, l.last_alert_days
  from employee_licenses l;

create view v_instrument_calibration_status with (security_invoker = true) as
  select t.id as instrument_id, t.organization_id, a.asset_tag, a.serial_number, t.instrument_type, t.instrument_status,
         t.calibration_required, t.calibration_due_date, (t.calibration_due_date - hr.today()) as days_to_due,
         coalesce(t.instrument_status = 'ACTIVE' and (not t.calibration_required or t.calibration_due_date >= hr.today()), false) as is_selectable
  from test_instruments t join assets a on a.id = t.asset_id;

create view v_employer_burden_totals with (security_invoker = true) as
  select organization_id, rules_version_id, sum(rate_bps)::integer as employer_burden_bps, count(*) as components
  from employer_burden_components group by organization_id, rules_version_id;

-- DIRECTOR_VIEW: действующие комп-профили (finance.comp.read)
create view v_employee_comp_current with (security_invoker = true) as
  select p.id as profile_id, p.organization_id, p.employee_id, e.role, p.pay_mode, p.base_daily_rate_cents,
         p.hourly_rate_cents, p.monthly_fixed_cents, p.itr_quality_bonus_cap_bps, p.effective_from
  from employee_comp_profiles p join employees e on e.id = p.employee_id
  where p.approval_status = 'APPROVED' and p.effective_to is null;

-- ENGINEERING_VIEW слепка: представление с правами владельца и security_barrier; предикат исключает ACCOUNTANT [INV-04]
create view v_workforce_snapshot_engineering with (security_invoker = false, security_barrier = true) as
  select s.id, s.organization_id, s.snapshot_schema_version, s.rules_version_id, s.trigger_reason, s.payload_hash,
         hr.strip_comp(s.payload) as payload, s.created_at
  from public.node5_snapshots s
  where s.organization_id = auth_guard.current_org_id()
    and (
      auth_guard.has_perm('hr.roster.read')
      or auth_guard.has_perm('field.read')
      or (auth_guard.has_perm('quote.read') and auth_guard.my_role() in ('EE','ESTIMATOR','SUPERVISOR','DIRECTOR'))
    );
```

### 15.7. Сидирование организации

```sql
create or replace function hr.seed_org_defaults(p_org uuid, p_rules_version uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.role_permissions (organization_id, role, namespace, access)
  select p_org, g.role::public.employee_role, g.ns, g.acc from (values
    ('Apr','field','Rs'),('Apr','field.sync','W'),('Apr','finance.payroll','Rs'),('Apr','hr','Rs'),('Apr','assets','Rs'),
    ('EM','field','Rs'),('EM','field.sync','W'),('EM','finance.payroll','Rs'),('EM','hr','Rs'),('EM','assets','Rs'),
    ('E','field','Rs'),('E','field.sync','W'),('E','field.vo','W'),('E','finance.payroll','Rs'),('E','hr','Rs'),('E','assets','Rs'),
    ('AE','field','Rs'),('AE','field.sync','W'),('AE','field.vo','W'),('AE','field.lead','W'),('AE','finance.payroll','Rs'),('AE','hr','Rs'),('AE','assets','Rs'),
    ('EE','catalog','R'),('EE','quote','W'),('EE','field','R'),('EE','field.sync','W'),('EE','qa.milestone','W'),('EE','qa.spec_change','W'),('EE','finance.payroll','Rs'),('EE','hr','Rs'),('EE','assets','R'),
    ('ESTIMATOR','catalog','R'),('ESTIMATOR','quote','Wd'),('ESTIMATOR','quote.price.client','R'),('ESTIMATOR','hr','Rs'),
    ('SUPERVISOR','catalog','R'),('SUPERVISOR','quote','R'),('SUPERVISOR','field','R'),('SUPERVISOR','field.sync','W'),('SUPERVISOR','qa','W'),
    ('SUPERVISOR','finance.payroll','Rs'),('SUPERVISOR','hr','Rs'),('SUPERVISOR','hr.roster','R'),('SUPERVISOR','hr.licenses','R'),
    ('SUPERVISOR','hr.admission','R'),('SUPERVISOR','assets','R'),
    ('DIRECTOR','catalog','W'),('DIRECTOR','quote','W'),('DIRECTOR','quote.draft','W'),('DIRECTOR','quote.approve','W'),
    ('DIRECTOR','quote.sign','W'),('DIRECTOR','quote.adjust','W'),('DIRECTOR','quote.price','W'),('DIRECTOR','field','R'),
    ('DIRECTOR','qa','W'),('DIRECTOR','qa.template','W'),('DIRECTOR','qa.snapshot','W'),
    ('DIRECTOR','finance.pockets','W'),('DIRECTOR','finance.payroll','W'),('DIRECTOR','finance.comp','W'),('DIRECTOR','finance.ar','W'),
    ('DIRECTOR','finance.cybooks','R'),('DIRECTOR','procurement','W'),('DIRECTOR','hr','W'),('DIRECTOR','assets','W'),
    ('DIRECTOR','rules','W'),('DIRECTOR','audit','R'),
    ('ACCOUNTANT','catalog','R'),('ACCOUNTANT','quote','R'),('ACCOUNTANT','quote.price','R'),('ACCOUNTANT','finance.pockets','R'),
    ('ACCOUNTANT','finance.payroll','R'),('ACCOUNTANT','finance.ar','W'),('ACCOUNTANT','finance.cybooks','W'),
    ('ACCOUNTANT','procurement','W'),('ACCOUNTANT','assets','R')
  ) as g(role, ns, acc);

  -- Wave 4: внутренние этапы STAGE_1..STAGE_5 по умолчанию SOFT_WARNING; статутный P0 STAGE_6_TESTING_EAC (ETEK_REGISTRATION) — HARD_GATE
  -- F+ : FULL с самоназначением; F : FULL; S:<режим> : SUPERVISED; N:<режим> : NONE
  insert into public.stage_admission_rules (organization_id, rules_version_id, role, stage, admission, gating_mode, self_assign_allowed, required_license_kind)
  select p_org, p_rules_version, m.role::public.employee_role,
         (array['STAGE_1_BOXES','STAGE_2_CONTAINMENT','STAGE_3_CABLING','STAGE_4_DB_ENCLOSURES','STAGE_5_SECOND_FIX','STAGE_6_TESTING_EAC'])[c.i::int]::public.installation_stage,
         (case left(c.cell, 1) when 'F' then 'FULL' when 'S' then 'SUPERVISED' else 'NONE' end)::public.admission_level,
         (case split_part(c.cell, ':', 2) when 'SOFT' then 'SOFT_WARNING' when 'HARD' then 'HARD_GATE' end)::public.gating_mode,
         c.cell = 'F+',
         (case when m.role = 'EE' and left(c.cell, 1) = 'F' then 'ETEK_REGISTRATION' end)::public.license_kind
  from (values
    ('Apr',        array['S:SOFT','S:SOFT','S:SOFT','N:SOFT','N:SOFT','N:HARD']),
    ('EM',         array['S:SOFT','S:SOFT','S:SOFT','N:SOFT','N:SOFT','N:HARD']),
    ('E',          array['F+','F+','F+','S:SOFT','F+','N:HARD']),
    ('AE',         array['F+','F+','F+','F+','F+','S:HARD']),
    ('EE',         array['N:SOFT','N:SOFT','N:SOFT','F','N:SOFT','F']),
    ('ESTIMATOR',  array['N:HARD','N:HARD','N:HARD','N:HARD','N:HARD','N:HARD']),
    ('SUPERVISOR', array['N:HARD','N:HARD','N:HARD','N:HARD','N:HARD','N:HARD']),
    ('DIRECTOR',   array['N:SOFT','N:SOFT','N:SOFT','N:SOFT','N:SOFT','N:SOFT']),
    ('ACCOUNTANT', array['N:HARD','N:HARD','N:HARD','N:HARD','N:HARD','N:HARD'])
  ) as m(role, cells) cross join lateral unnest(m.cells) with ordinality as c(cell, i);
end $$;
```

### 15.8. Отложенные ограничения (выполняются после DDL `Node 1`)

```sql
alter table attendance_shifts add constraint attendance_shifts_project_fk foreign key (project_id) references projects(id);
```

### 15.9. Владелец `SECURITY DEFINER` и права (`VIEW` read-only + белый список `EXECUTE`)

```sql
-- Адаптивный выбор владельца SECURITY DEFINER и представлений с security_invoker = false для управляемого Supabase:
-- использует 'app_rpc' (если rolsuper или членство SET), иначе current_user с rolbypassrls.
do $$
declare v_definer_owner text;
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'app_rpc' and rolbypassrls)
     and ((select r.rolsuper from pg_catalog.pg_roles r where r.rolname = current_user)
          or pg_catalog.pg_has_role(current_user, 'app_rpc', 'SET')) then
    v_definer_owner := 'app_rpc';
  elsif exists (select 1 from pg_catalog.pg_roles where rolname = current_user and rolbypassrls) then
    v_definer_owner := current_user;
  else
    raise exception 'DefinerOwnerMissingBypassRls' using errcode = '42501';
  end if;
  execute pg_catalog.format('alter view public.v_workforce_snapshot_engineering owner to %I', v_definer_owner);
end $$;

revoke all on all tables in schema public from public, anon;
revoke all on all functions in schema public, auth_guard, hr from public, anon, authenticated;
grant usage on schema auth_guard, hr to authenticated;
grant select on organizations, employees, role_permissions, hr_audit_log, employee_grade_history, employee_comp_profiles,
  stage_admission_rules, employee_licenses, attendance_shifts, performance_escalations, pip_plans, node5_snapshots,
  employee_offboardings, employer_burden_components, assets, asset_assignments, vehicles, test_instruments,
  instrument_calibrations to authenticated;
-- Все представления строго read-only (REVOKE INSERT, UPDATE, DELETE, TRUNCATE от PUBLIC, anon, authenticated)
revoke insert, update, delete, truncate on v_employee_roster, v_itr_roster, v_employee_admission, v_license_expiry,
  v_instrument_calibration_status, v_employer_burden_totals, v_employee_comp_current, v_workforce_snapshot_engineering
  from public, anon, authenticated;
grant select on v_employee_roster, v_itr_roster, v_employee_admission, v_license_expiry,
  v_instrument_calibration_status, v_employer_burden_totals, v_employee_comp_current, v_workforce_snapshot_engineering
  to authenticated;
grant insert, update on organizations, employees, employee_comp_profiles, employee_licenses, attendance_shifts,
  performance_escalations, pip_plans, employee_offboardings, assets, asset_assignments, vehicles, test_instruments to authenticated;
grant insert on stage_admission_rules, employer_burden_components, instrument_calibrations to authenticated;
grant execute on function auth_guard.session_is_live(), auth_guard.field_session_mode(), auth_guard.current_org_id(),
  auth_guard.org_id(), auth_guard.is_on_shift(uuid, timestamptz), auth_guard.my_role(), auth_guard.has_perm(text),
  hr.today(), hr.strip_comp(jsonb), hr.revoke_access(uuid, text, boolean, boolean), hr.reinstate_employee(uuid, text),
  hr.change_role(uuid, public.employee_role, public.grade_change_kind, text, uuid),
  hr.check_stage_admission(uuid, public.installation_stage, uuid, public.norm_maturity_status),
  hr.record_stage_admission_override(uuid, public.installation_stage, uuid, text),
  hr.instrument_is_selectable(uuid, date), hr.employer_burden_bps(uuid) to authenticated;
-- DELETE и TRUNCATE не поддерживаются триггерами; внутренние функции seed_org_defaults и insert_workforce_snapshot закрыты от PUBLIC/authenticated и исполняются только service_role.
grant execute on function hr.seed_org_defaults(uuid, uuid), hr.insert_workforce_snapshot(uuid, uuid, public.snapshot_trigger, jsonb, text) to service_role;
```

---

## 16. Reserved Extension — Stage 7: Corporate Academy & Field Handbook (`0002_academy_and_handbook.sql`)

Таблицы корпоративной Академии и полевого справочника **не входят** в базовую миграцию `0001_initial_schema.sql` (`122` таблицы) и зарезервированы за отдельной миграцией **`supabase/migrations/0002_academy_and_handbook.sql` (`Stage 7`, `docs/WORKFLOW.md` §14)**; все стыки идентичности, допусков и финансирования зафиксированы уже в `0001`:

| Стык / контур `Stage 7` | Зафиксированное архитектурное правило |
| :--- | :--- |
| Лимит активных кейсов | Жёсткий потолок **`80–120` активных полевых кейсов Кипра** (`CY_BS7671 / EAC`) с детерминированным автоархивированием устаревших версий при выпуске заменяющего стандарта |
| `1-click ★ В Академию` и `PII scrub` | Номинация реального полевого разбора из карточки `QA` (`SUPERVISOR` / `DIRECTOR`) попадает строго в очередь `PII scrub` (обязательная очистка лиц, имён клиентов, адресов и координат до публикации в справочнике `[INV-06]`) |
| `Field Handbook` (`0 €`) | Двуязычный офлайн-справочник узлов и этапов в `BYOD_PERSONAL_PWA` и `BENCH_DRAWING_VIEWER` без денежных полей (`[INV-04]`, `[INV-09]`) |
| Изолированный офисный экзамен | Прямой `RLS DENY` на `rubric_json` и эталонные ответы для всех сдающих; выдача билета и проверка выполняются строго через `SECURITY DEFINER` ticket RPC; опциональная карта пробелов `LLMGateway` сохраняется исключительно в статусе `PENDING_DIRECTOR_REVIEW` (`[INV-06]`, ноль автоизменений грейда, оплаты или допуска) |
| Сертификаты `+365d` и аудит | Успешно подтверждённые сертификаты узлов/этапов со сроком действия `+365d` связываются с `stage_admission_rules` и append-only журналом `skill_audit_log` (`[INV-03]`) |
| Источник финансирования | Вознаграждения `STANDARD_CONTRIBUTION` и учебные выплаты младших полевых грейдов `Apr`/`EM` (`employees.learning_incentive_eligible = TRUE`) финансируются **исключительно из корпоративного кармана `6. Company Expenses` (`P6_COMPANY_EXPENSES`)** после утверждения `DIRECTOR` (`03` §2.1, §2.8), никогда из `2. Motivation` или `3. Buffer / AWP` |

---

## 17. Матрица `RLS`: роль × таблица (`Node 5`)

Обозначения: `W` — чтение и запись, `R` — чтение всех строк организации, `Rs` — только собственные строки, `Ws` — собственные строки на запись, `—` — запрет (`0 rows`). Столбец «Ключ политики» — права `auth_guard.has_perm()`; везде добавляется `organization_id = auth_guard.current_org_id()` и kill-switch.

| Таблица | `Apr` | `EM` | `E` | `AE` | `EE` | `ESTIMATOR` | `SUPERVISOR` | `DIRECTOR` | `ACCOUNTANT` | Ключ политики |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `organizations` | `R` | `R` | `R` | `R` | `R` | `R` | `R` | `W` | `R` | `hr.roster.write` |
| `employees` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | `W` | `Rs` | `hr.roster.read/.write` |
| `role_permissions` | `Rs` (своя роль) | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | `Rs` | `audit.read` |
| `hr_audit_log` | — | — | — | — | — | — | — | `R` | — | `audit.read` |
| `employee_grade_history` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | `R` | — | `hr.read_own`, `hr.roster.read` |
| `employee_comp_profiles` | — | — | — | — | — | — | — | `W` | — | `finance.comp.*` |
| `stage_admission_rules` | `Rs` (своя роль) | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | `W` | — | `hr.admission.*` |
| `employee_licenses` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | `W` | — | `hr.licenses.*` |
| `attendance_shifts` | `Rs`/`Ws` | `Rs`/`Ws` | `Rs`/`Ws` | `Rs`/`Ws` | `Rs`/`Ws` | `Rs`/`Ws` | `Rs`/`Ws` | `W` | — | `hr.read_own`, `hr.attendance.write` |
| `performance_escalations` | `Rs`* | `Rs`* | `Rs`* | `Rs`* | — | — | — | `W` | — | `hr.escalation.*` |
| `pip_plans` | `Rs` | `Rs` | `Rs` | `Rs` (в т.ч. как ведущий) | — | — | — | `W` | — | `hr.escalation.*` |
| `employee_offboardings` | — | — | — | — | — | — | — | `W` | — | `hr.escalation.write` |
| `employer_burden_components` | — | — | — | — | — | — | — | `W` | `R` | `finance.payroll.burden.*` |
| `assets` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `R` | `W` | `R` | `assets.*` |
| `asset_assignments` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `R` | `W` | `R` | `assets.*` |
| `vehicles` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `R` | `W` | `R` | `assets.*` |
| `test_instruments` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `R` | `W` | `R` | `assets.*` |
| `instrument_calibrations` | `Rs` | `Rs` | `Rs` | `Rs` | `R` | — | `R` | `W` (вставка) | `R` | `assets.*` |
| `node5_snapshots` (таблица) | — | — | — | — | — | — | — | `W` (через RPC) | — | `finance.comp.read` |
| `v_workforce_snapshot_engineering` | — | — | — | — | `R` | `R` | `R` | `R` | — | `hr.roster.read` / `quote.read` / `field.read` |

`*` — только с состояния `PIP_PENDING_APPROVAL`. Все таблицы содержат ноль `*_cents`, кроме `employee_comp_profiles` и `employer_burden_components.monthly_ceiling_cents` (только `DIRECTOR`; `ACCOUNTANT` видит ставки burden); `ENGINEERING_VIEW`-безопасные представления — `v_employee_roster`, `v_itr_roster`, `v_employee_admission`, `v_license_expiry`, `v_instrument_calibration_status`, `v_workforce_snapshot_engineering`. Тесты `pglite` выполняются под `SET LOCAL ROLE authenticated` с `request.jwt.claims` (`sub`, `iat`) и покрывают: kill-switch (`iat` до/после `access_revoked_before`, `infinity`), отсутствие `*_cents` для каждой роли кроме `DIRECTOR`, запрет `UPDATE`/`DELETE` неизменяемых таблиц, один открытый `ON_SHIFT`, переходы эскалации, `ConsentRequired`, `LastDirectorProtected`.

---

## 18. RPC-контракты `Node 5`

| Функция | Вызывает | Действие | Статус / аудит |
| :--- | :--- | :--- | :--- |
| `hr.revoke_access(employee, reason, permanent, remote_wipe)` | `DIRECTOR` | ставит `access_revoked_before`, запрашивает сброс телефонов | `reason` → `hr_audit_log` |
| `hr.reinstate_employee(employee, reason)` | `DIRECTOR` | `dos.reinstate = on`, возвращает `ACTIVE` из `SUSPENDED` | `reason` |
| `hr.change_role(employee, role, kind, reason, escalation)` | `DIRECTOR` | смена роли с записью `employee_grade_history` | `reason`; `GRADE_DOWNGRADE` требует `escalation_id` |
| `hr.request_offboarding` / `hr.approve_offboarding` / `hr.execute_offboarding` | `DIRECTOR` | §3.3 | `PENDING_APPROVAL → APPROVED → EXECUTED` |
| `hr.propose_comp_profile` / `hr.decide_comp_profile` | `DIRECTOR` | новая версия профиля; решение `APPROVED` / `REJECTED` | `reason`, `employee_consent_ref` при снижении базы |
| `hr.check_stage_admission(employee, stage, lead)` | любой с правом чтения | `ALLOW` / `WARN` / `DENY` (§5.4) | — |
| `hr.instrument_is_selectable(instrument, date)` | `assets.read` | годность прибора (§12.2) | — |
| `hr.export_subject_data(employee)` | `DIRECTOR`; сам работник — о себе | JSON права доступа субъекта (§7.2) | запись в `hr_audit_log` |
| `rpc_v1_attendance_clock(client_uuid, event, fix)` | работник (PWA) | `SHIFT_START` / `SHIFT_END`, идемпотентно по `client_uuid` | — |
| `hr.insert_workforce_snapshot(...)` | `service_role` | запись `[CTR-07]` | неизменяемая строка |
| `hr.seed_org_defaults(org, rules_version)` | `service_role` | `role_permissions` и матрица допуска | при создании организации |
