-- =============================================================================
-- DOS:CGM Canonical Baseline Schema — 0001_initial_schema.sql
-- Organization: DK Elegant Electrics Ltd (Republic of Cyprus, CY_BS7671 / EAC)
-- Ownership Split (Nodes 1/2/3/4/5): 38 / 28 / 19 / 18 / 19 = 122 Tables, 104 ENUMs
-- @invariant [INV-01] [INV-02] [INV-03] [INV-04] [INV-05] [INV-06] [INV-07] [INV-08] [INV-09]
-- =============================================================================

-- -----------------------------------------------------------------------------
-- BLOCK 0: Schemas, app_rpc Role Guard, Core Helpers & 15 Shared ENUMs
-- -----------------------------------------------------------------------------
create schema if not exists auth_guard;
create schema if not exists hr;
create schema if not exists engineering_view;
create schema if not exists client_view;
create schema if not exists node2;
create schema if not exists extensions;

do $$ begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'app_rpc') then
    if (select r.rolsuper from pg_catalog.pg_roles r where r.rolname = current_user) then
      create role app_rpc nologin nosuperuser bypassrls;
    end if;
  end if;

  execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on tables from public';
  execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on functions from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on tables from anon';
    execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on functions from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on tables from authenticated';
    execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on functions from authenticated';
  end if;
end $$;

do $$ begin
  if to_regprocedure('extensions.digest(bytea,text)') is null then
    execute $fn$
      create function extensions.digest(data bytea, algo text) returns bytea
      language sql immutable parallel safe set search_path = '' as $body$
        select case pg_catalog.lower(algo)
          when 'sha256' then pg_catalog.sha256(data)
          when 'sha224' then pg_catalog.sha224(data)
          when 'sha384' then pg_catalog.sha384(data)
          when 'sha512' then pg_catalog.sha512(data)
          else pg_catalog.sha256(data)
        end
      $body$
    $fn$;
  end if;
end $$;

-- @invariant [INV-02]
create or replace function public.gen_uuid_v7() returns uuid
language sql volatile parallel safe as $$
  select encode(
    set_bit(set_bit(
      overlay(uuid_send(gen_random_uuid())
              placing substring(int8send((extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
              from 1 for 6),
      52, 1), 53, 1), 'hex')::uuid
$$;

create or replace function public.touch_row() returns trigger language plpgsql as $$
begin
  new.row_version := old.row_version + 1;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.fn_bump_row_version() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    new.row_version := old.row_version + 1;
  end if;
  return new;
end $$;

-- @invariant [INV-03]
create or replace function public.reject_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'HistoricalFreezeError: % is immutable (%)', tg_table_name, tg_op using errcode = 'P0001';
end $$;

-- @invariant [INV-03]
create or replace function public.fn_forbid_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'HistoricalFreezeError: % on % is not allowed', tg_op, tg_table_name using errcode = 'P0001';
end $$;

create or replace function hr.today() returns date language sql stable as $$
  select (now() at time zone 'Asia/Nicosia')::date
$$;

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

-- -----------------------------------------------------------------------------
-- BLOCK 1: Node 5 Identity Core (19 Tables, 24 ENUMs, auth_guard, hr, RLS)
-- -----------------------------------------------------------------------------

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

create or replace function auth_guard.enforce_same_tenant_fk() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_idx integer := 0;
  v_row jsonb := pg_catalog.to_jsonb(new);
  v_col text;
  v_parent_tbl text;
  v_fk_id uuid;
  v_ok boolean;
begin
  while v_idx < tg_nargs loop
    v_col := tg_argv[v_idx];
    v_parent_tbl := tg_argv[v_idx + 1];
    v_fk_id := nullif(v_row ->> v_col, '')::uuid;
    if v_fk_id is not null then
      execute pg_catalog.format(
        'select exists (select 1 from public.%I p where p.id = $1 and p.organization_id = $2)',
        v_parent_tbl
      ) into v_ok using v_fk_id, new.organization_id;
      if not coalesce(v_ok, false) then
        raise exception 'CrossTenantReferenceForbidden: %.% (%) does not belong to organization %',
          tg_table_name, v_col, v_parent_tbl, new.organization_id
          using errcode = '42501';
      end if;
    end if;
    v_idx := v_idx + 2;
  end loop;
  return new;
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
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_org uuid := auth_guard.current_org_id();
  v_cnt integer;
  v_sum integer;
begin
  if not auth_guard.session_is_live() or v_org is null then
    raise exception 'SessionRevoked' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.rules_versions rv
     where rv.id = p_rules_version and rv.organization_id = v_org
  ) then
    raise exception 'RulesVersionAccessDenied: rules_version % not found in organization', p_rules_version
      using errcode = '42501';
  end if;
  select count(*)::integer, sum(c.rate_bps)::integer
    into v_cnt, v_sum
    from public.employer_burden_components c
   where c.rules_version_id = p_rules_version
     and c.organization_id = v_org;
  if coalesce(v_cnt, 0) = 0 then
    raise exception 'RULES_PARAMETER_MISSING: employer_burden_components for rules_version %', p_rules_version
      using errcode = 'P0001';
  end if;
  return v_sum;
end $$;

create or replace function hr.strip_comp(p jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_set(p, '{employees}', coalesce((
    select jsonb_agg(e #- '{comp_profile_ref,base_daily_rate_cents}' #- '{comp_profile_ref,hourly_rate_cents}'
                       #- '{comp_profile_ref,monthly_fixed_cents}')
    from jsonb_array_elements(p -> 'employees') e), '[]'::jsonb))
$$;

create or replace function hr.instrument_is_selectable(p_instrument uuid, p_on date default hr.today()) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.test_instruments t
    where t.id = p_instrument
      and t.instrument_status = 'ACTIVE'
      and (not t.calibration_required or (t.calibration_due_date is not null and t.calibration_due_date >= p_on))
      and (
        (
          auth.role() = 'service_role'
          and pg_catalog.current_setting('role', true) is distinct from 'authenticated'
          and session_user <> 'authenticated'
        )
        or (
          auth_guard.session_is_live()
          and t.organization_id = auth_guard.current_org_id()
        )
      )
  )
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
        v_is_service boolean := (
          auth.role() = 'service_role'
          and pg_catalog.current_setting('role', true) is distinct from 'authenticated'
          and session_user <> 'authenticated'
        );
begin
  if not v_is_service and not auth_guard.session_is_live() then return 'DENY'; end if;
  select * into e from public.employees x where x.id = p_employee;
  if not found or e.employment_status <> 'ACTIVE' then return 'DENY'; end if;
  if not v_is_service and e.organization_id is distinct from auth_guard.current_org_id() then
    return 'DENY';
  end if;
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
  if not (
    auth.role() = 'service_role'
    and pg_catalog.current_setting('role', true) is distinct from 'authenticated'
    and session_user <> 'authenticated'
  ) then
    if not (
      auth_guard.session_is_live()
      and auth_guard.has_perm('hr.roster.write')
      and p_org = auth_guard.current_org_id()
    ) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;
  select s.id into v_prev from public.node5_snapshots s where s.organization_id = p_org order by s.created_at desc limit 1;
  insert into public.node5_snapshots (organization_id, rules_version_id, trigger_reason, supersedes_snapshot_id, payload_hash, payload)
  values (p_org, p_rules_version, p_reason, v_prev, p_hash, p_payload) returning id into v_id;
  return v_id;
end $$;

create or replace function hr.reinstate_employee(p_employee uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'ReasonRequired' using errcode = 'P0001';
  end if;
  if not auth_guard.has_perm('hr.roster.write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform set_config('dos.reinstate', 'on', true);
  perform set_config('dos.change_reason', btrim(p_reason), true);
  update public.employees
     set employment_status = 'ACTIVE',
         access_revoked_before = null,
         access_revoked_reason = null,
         login_enabled = true
   where id = p_employee
     and organization_id = auth_guard.current_org_id()
     and employment_status = 'SUSPENDED';
  if not found then
    raise exception 'ReinstateInvalidState' using errcode = 'P0001';
  end if;
  perform set_config('dos.reinstate', 'off', true);
end $$;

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
    if new.role is distinct from old.role and length(btrim(coalesce(pg_catalog.current_setting('dos.change_reason', true), ''))) < 3 then
      raise exception 'ReasonRequired: role change' using errcode = 'P0001';
    end if;
    if new.trust_level is distinct from old.trust_level then
      if (
           auth.role() = 'authenticated'
           or coalesce(pg_catalog.current_setting('role', true), '') = 'authenticated'
         )
         and not auth_guard.has_perm('hr.roster.write') then
        raise exception 'PermissionDenied: trust_level change requires hr.roster.write' using errcode = '42501';
      end if;
      if length(btrim(coalesce(pg_catalog.current_setting('dos.change_reason', true), ''))) < 3 then
        raise exception 'ReasonRequired: trust_level change' using errcode = 'P0001';
      end if;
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
  v_old jsonb := case when tg_op = 'INSERT' then null else pg_catalog.to_jsonb(old) - 'updated_at' - 'row_version' end;
  v_new jsonb := pg_catalog.to_jsonb(new) - 'updated_at' - 'row_version';
  v_reason text := coalesce(
    nullif(btrim(pg_catalog.current_setting('dos.change_reason', true)), ''),
    nullif(btrim(v_new ->> 'reason'), ''),
    nullif(btrim(v_new ->> 'decision_reason'), '')
  );
  v_is_auth_client boolean := (
    auth.role() = 'authenticated'
    or coalesce(pg_catalog.current_setting('role', true), '') = 'authenticated'
    or session_user = 'authenticated'
  );
  v_is_system_engine boolean := (
    not v_is_auth_client
    and coalesce(pg_catalog.current_setting('dos.system_engine', true), '') = 'on'
  );
  v_entry_source text := case when v_is_system_engine then 'SYSTEM_ENGINE' else 'HUMAN_ACTION' end;
  v_approval_status public.approval_status;
begin
  if tg_op = 'UPDATE' and v_old = v_new then return new; end if;
  if v_reason is null or length(v_reason) < 3 then
    if tg_argv[0] = 'strict' then
      raise exception 'ReasonRequired: % on %', tg_op, tg_table_name using errcode = 'P0001';
    end if;
    v_reason := case
      when v_is_system_engine then 'SYSTEM: ' || tg_op || ' ' || tg_table_name
      else 'AUTO: ' || tg_op || ' ' || tg_table_name
    end;
  end if;
  if v_is_system_engine then
    v_approval_status := null;
  elsif (v_new ->> 'approval_status') in ('PENDING_APPROVAL', 'APPROVED', 'REJECTED') then
    v_approval_status := (v_new ->> 'approval_status')::public.approval_status;
  elsif (v_new ->> 'status') in ('PENDING_APPROVAL', 'APPROVED', 'REJECTED') then
    v_approval_status := (v_new ->> 'status')::public.approval_status;
  else
    v_approval_status := 'APPROVED'::public.approval_status;
  end if;
  insert into public.hr_audit_log (
    organization_id, actor_employee_id, action, subject_table, subject_id, subject_employee_id,
    entry_source, approval_status, reason, before_state, after_state
  ) values (
    new.organization_id, auth.uid(), tg_op || ':' || tg_table_name, tg_table_name, new.id,
    case when tg_table_name = 'employees' then new.id else (v_new ->> 'employee_id')::uuid end,
    v_entry_source, v_approval_status, v_reason, v_old, v_new
  );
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
     where p.employee_id = new.employee_id
       and p.organization_id = new.organization_id
       and p.approval_status = 'APPROVED'
       and p.id <> new.id
     order by p.effective_from desc, p.created_at desc
     limit 1;
    if found then
      if (
           (v_prev.base_daily_rate_cents is not null and new.base_daily_rate_cents < v_prev.base_daily_rate_cents)
           or (v_prev.hourly_rate_cents is not null and new.hourly_rate_cents < v_prev.hourly_rate_cents)
           or (v_prev.monthly_fixed_cents is not null and new.monthly_fixed_cents < v_prev.monthly_fixed_cents)
         )
         and length(btrim(coalesce(new.employee_consent_ref, ''))) < 3 then
        raise exception 'ConsentRequired: statutory rate cannot decrease without employee_consent_ref >= 3 chars (35(I)/2007)' using errcode = 'P0001';
      end if;
      update public.employee_comp_profiles
         set effective_to = new.effective_from - 1
       where employee_id = new.employee_id
         and organization_id = new.organization_id
         and approval_status = 'APPROVED'
         and effective_to is null
         and id <> new.id;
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

create or replace function hr.attendance_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_is_auth_client boolean := (
    auth.role() = 'authenticated'
    or coalesce(pg_catalog.current_setting('role', true), '') = 'authenticated'
  );
begin
  if tg_op = 'INSERT' then
    if new.project_id is not null
       and auth_guard.project_blocks_new_work(new.project_id, new.organization_id, now()) then
      raise exception 'STAND_DOWN_ACTIVE: new shift clock-in blocked' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.correction_status = 'PENDING_APPROVAL' and new.correction_status = 'APPROVED' then
      if v_is_auth_client and not auth_guard.has_perm('hr.attendance.write') then
        raise exception 'PermissionDenied: attendance correction approval requires hr.attendance.write' using errcode = '42501';
      end if;
      if (new.employee_id, new.organization_id, new.client_uuid, new.project_id, new.start_lat_e6, new.start_lon_e6)
         is distinct from (old.employee_id, old.organization_id, old.client_uuid, old.project_id, old.start_lat_e6, old.start_lon_e6) then
        raise exception 'ShiftStartImmutable: shift identity/GPS start fields are immutable' using errcode = 'P0001';
      end if;
      new.started_at := coalesce(new.corrected_started_at, new.started_at);
      new.ended_at := coalesce(new.corrected_ended_at, new.ended_at);
      new.decided_by := coalesce(new.decided_by, auth.uid());
      new.decided_at := coalesce(new.decided_at, now());
      return new;
    end if;

    if new.correction_status = 'APPROVED' and old.correction_status is distinct from 'APPROVED' then
      raise exception 'IllegalTransition: attendance correction requires PENDING_APPROVAL -> APPROVED' using errcode = 'P0001';
    end if;

    if old.status = 'ON_SHIFT' then
      if (new.started_at, new.employee_id, new.organization_id, new.client_uuid, new.project_id, new.start_lat_e6, new.start_lon_e6)
         is distinct from (old.started_at, old.employee_id, old.organization_id, old.client_uuid, old.project_id, old.start_lat_e6, old.start_lon_e6) then
        raise exception 'ShiftStartImmutable: shift start fields cannot be modified while ON_SHIFT' using errcode = 'P0001';
      end if;
    else
      if (new.started_at, new.ended_at, new.break_minutes, new.employee_id, new.organization_id, new.client_uuid, new.project_id, new.start_lat_e6, new.start_lon_e6)
         is distinct from (old.started_at, old.ended_at, old.break_minutes, old.employee_id, old.organization_id, old.client_uuid, old.project_id, old.start_lat_e6, old.start_lon_e6) then
        raise exception 'ShiftClosed: use the correction workflow' using errcode = 'P0001';
      end if;
    end if;
  end if;
  return new;
end $$;

create or replace function hr.asset_assignment_sync() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.assets a where a.id = new.asset_id and a.organization_id = new.organization_id) then
    raise exception 'CrossTenantAssetForbidden' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.employees e where e.id = new.employee_id and e.organization_id = new.organization_id and e.employment_status = 'ACTIVE') then
      raise exception 'AssigneeNotActive' using errcode = 'P0001';
    end if;
    update public.assets set asset_status = 'ASSIGNED'
     where id = new.asset_id and organization_id = new.organization_id and asset_status = 'AVAILABLE';
    if not found then raise exception 'AssetNotAvailable' using errcode = 'P0001'; end if;
  elsif old.returned_at is null and new.returned_at is not null then
    update public.assets set asset_status = 'AVAILABLE'
     where id = new.asset_id and organization_id = new.organization_id and asset_status = 'ASSIGNED';
  end if;
  return new;
end $$;

create or replace function hr.calibration_apply() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_prev date;
begin
  if not exists (select 1 from public.test_instruments t where t.id = new.instrument_id and t.organization_id = new.organization_id) then
    raise exception 'CrossTenantAssetForbidden' using errcode = '42501';
  end if;
  select max(c.calibrated_on) into v_prev
    from public.instrument_calibrations c
   where c.instrument_id = new.instrument_id and c.organization_id = new.organization_id;
  if new.result <> 'PASS' then new.suspect_since := v_prev; end if;
  return new;
end $$;

create or replace function hr.calibration_after() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.test_instruments t where t.id = new.instrument_id and t.organization_id = new.organization_id) then
    raise exception 'CrossTenantAssetForbidden' using errcode = '42501';
  end if;
  if new.result = 'FAIL' then
    update public.test_instruments set instrument_status = 'QUARANTINED', status_reason = 'CALIBRATION_FAIL'
     where id = new.instrument_id and organization_id = new.organization_id;
  else
    update public.test_instruments set calibration_due_date = new.next_due_date, instrument_status = 'ACTIVE', status_reason = null
     where id = new.instrument_id and organization_id = new.organization_id and instrument_status <> 'RETIRED';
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
  when ((old.role, old.employment_status, old.access_revoked_before, old.paired_lead_id, old.trust_level, old.login_enabled)
        is distinct from (new.role, new.employment_status, new.access_revoked_before, new.paired_lead_id, new.trust_level, new.login_enabled))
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
create trigger trg_attendance_shifts_guard before insert or update on attendance_shifts for each row execute function hr.attendance_guard();
create trigger trg_00_asset_assignments_tenant_fk before insert or update on asset_assignments for each row execute function auth_guard.enforce_same_tenant_fk('asset_id', 'assets');
create trigger trg_asset_assignments_sync before insert or update on asset_assignments for each row execute function hr.asset_assignment_sync();
create trigger trg_00_instrument_calibrations_tenant_fk before insert or update on instrument_calibrations for each row execute function auth_guard.enforce_same_tenant_fk('instrument_id', 'test_instruments');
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
  -- @invariant [INV-03] [INV-05]: запрет физического DELETE на операционных таблицах Node 5 (RT-S1-008)
  foreach t in array array['organizations','employees','employee_comp_profiles','attendance_shifts',
      'performance_escalations','pip_plans','employee_offboardings','employee_licenses',
      'assets','asset_assignments','vehicles','test_instruments'] loop
    execute format('create trigger trg_%s_no_delete before delete on public.%I for each row execute function public.reject_mutation()', t, t);
    execute format('create trigger trg_%s_no_delete_stmt before delete on public.%I for each statement execute function public.fn_forbid_mutation()', t, t);
  end loop;
end $$;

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

-- -----------------------------------------------------------------------------
-- BLOCK 2: Rules Engine Anchor (12 Node 3 ENUMs + public.rules_versions)
-- -----------------------------------------------------------------------------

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

-- @invariant [INV-02] [INV-03] [INV-04]
alter table public.rules_versions enable row level security;
alter table public.rules_versions force row level security;

create policy rules_director on public.rules_versions for all to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('rules.write'))
  with check (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and auth_guard.has_perm('rules.write'));

create policy rules_read_snapshot on public.rules_versions for select to authenticated
  using (organization_id = auth_guard.org_id() and auth_guard.session_is_live() and status = 'ACTIVE'
         and auth_guard.has_perm('finance.pockets.read'));

-- -----------------------------------------------------------------------------
-- BLOCK 3: Node 1 Engineering & Quoting + Block A (38 Tables, 29 ENUMs)
-- -----------------------------------------------------------------------------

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

-- @invariant [INV-03] [INV-06]
create or replace function public.fn_quote_versions_approve_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s public.solve_status;
  v_is_auth_client boolean := (
    auth.role() = 'authenticated'
    or coalesce(pg_catalog.current_setting('role', true), '') = 'authenticated'
  );
begin
  if new.graph_solve_id is not null then
    if not exists (
      select 1
        from public.quotes q
        join public.graph_solves gs
          on gs.id = new.graph_solve_id
         and gs.organization_id = new.organization_id
         and gs.project_id = q.project_id
       where q.id = new.quote_id
         and q.organization_id = new.organization_id
    ) then
      raise exception 'QuoteGraphSolveMismatch: graph_solve_id % does not belong to quote project', new.graph_solve_id
        using errcode = 'P0001';
    end if;
  end if;

  if v_is_auth_client then
    if tg_op = 'INSERT' then
      if (new.negative_contribution_override_by is not null or new.negative_contribution_override_reason is not null)
         and not auth_guard.has_perm('quote.approve') then
        raise exception 'PermissionDenied: negative_contribution_override requires quote.approve'
          using errcode = '42501';
      end if;
    elsif tg_op = 'UPDATE' then
      if (
           new.negative_contribution_override_by is distinct from old.negative_contribution_override_by
           or new.negative_contribution_override_reason is distinct from old.negative_contribution_override_reason
         )
         and not auth_guard.has_perm('quote.approve') then
        raise exception 'PermissionDenied: negative_contribution_override requires quote.approve'
          using errcode = '42501';
      end if;
      if old.has_negative_line_contribution
         and not new.has_negative_line_contribution
         and not auth_guard.has_perm('quote.price.write') then
        raise exception 'PermissionDenied: clearing has_negative_line_contribution requires quote.price.write'
          using errcode = '42501';
      end if;
    end if;
  end if;

  -- Historical Freeze: выход из DRAFT (DRAFT -> SENT или DRAFT -> APPROVED)
  if tg_op = 'UPDATE' and old.status = 'DRAFT' and new.status in ('SENT','APPROVED') then
    select status into s
      from public.graph_solves
     where id = new.graph_solve_id
       and organization_id = new.organization_id;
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
create trigger trg_quote_versions_approve_gate before insert or update on quote_versions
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
     or (to_jsonb(new) - 'status' - 'row_version') is distinct from (to_jsonb(old) - 'status' - 'row_version') then
    raise exception 'HistoricalFreezeError: quote_versions % is frozen (%)', old.id, old.status using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_quote_versions_immutable before update or delete on quote_versions
  for each row execute function public.fn_quote_versions_immutable();

-- Дочерние таблицы утверждённой версии не изменяются (RT-S1-007: OLD + NEW + запрет смены родителя)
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
       select 1
         from public.quote_lines l
         join public.quote_versions v on v.id = l.quote_version_id
        where l.id = v_old_id and v.status = 'DRAFT'
     ) then
    raise exception 'HistoricalFreezeError: % belongs to a frozen quote version', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and not exists (
       select 1
         from public.quote_lines l
         join public.quote_versions v on v.id = l.quote_version_id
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
create or replace function public.fn_node1_snapshots_require_approved() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.quote_versions where id = new.quote_version_id and status = 'APPROVED') then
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
create or replace function public.fn_projects_signing_lock() returns trigger
language plpgsql set search_path = '' as $$
declare g public.project_groups%rowtype;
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
      select * into g from public.project_groups where id = new.project_group_id for update;
      if g.signed_project_id is not null and g.signed_project_id <> new.id then
        raise exception 'SigningLockedError: group % already has a signed project', g.id using errcode = 'P0001';
      end if;
      update public.project_groups set signed_project_id = new.id where id = g.id;
      update public.projects set locked_from_status = signing_status, signing_status = 'SIGNING_LOCKED'   -- T5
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
      update public.project_groups set signed_project_id = null where id = new.project_group_id;
      perform set_config('dos.group_unlock', 'on', true);
      update public.projects set signing_status = locked_from_status, locked_from_status = null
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
create or replace function public.fn_projects_no_dangling_quote_approved() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.projects where id = new.id and signing_status = 'QUOTE_APPROVED') then
    raise exception 'SigningTransitionError: project % committed in QUOTE_APPROVED', new.id using errcode = 'P0001';
  end if;
  return null;
end $$;
create constraint trigger trg_projects_no_dangling_quote_approved after insert or update of signing_status on projects
  deferrable initially deferred for each row execute function public.fn_projects_no_dangling_quote_approved();

-- [CTR-02]: утверждение версии (SENT -> APPROVED или DRAFT -> APPROVED) подписывает проект и блокирует группу
create or replace function public.fn_quote_versions_sign_on_approval() returns trigger
language plpgsql set search_path = '' as $$
declare p_id uuid;
begin
  if new.status = 'SENT' and old.status = 'DRAFT' then
    update public.quote_versions set status = 'SUPERSEDED'
     where quote_id = new.quote_id and id <> new.id and status = 'SENT';
  elsif new.status = 'APPROVED' and old.status in ('SENT','DRAFT') then
    if not auth_guard.has_perm('quote.approve') then
      raise exception 'QuoteApprovalForbidden: DIRECTOR only' using errcode = '42501';
    end if;
    select q.project_id into p_id from public.quotes q where q.id = new.quote_id;
    update public.projects set signing_status = 'QUOTE_APPROVED' where id = p_id;   -- T2
    update public.projects set signing_status = 'SIGNED' where id = p_id;           -- T3 (+ T5 для соседей)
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

-- @invariant [INV-03]: заморозка 15 таблиц графа трасс после выхода проекта из OPEN (RT-S1-023b)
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

create trigger trg_00_quote_lines_tenant_fk before insert or update on public.quote_lines
  for each row execute function auth_guard.enforce_same_tenant_fk(
    'catalog_item_id', 'catalog_items',
    'point_assembly_id', 'point_assemblies',
    'quote_version_id', 'quote_versions',
    'room_id', 'rooms',
    'floor_id', 'floors'
  );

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

  select coalesce(lp.unit_price_cents, 0) into v_cur_price
    from public.quote_line_prices lp
   where lp.quote_line_id = v_line.id and lp.organization_id = v_org;
  select coalesce(lc.material_purchase_cents, 0) into v_cur_cost
    from public.quote_line_costs lc
   where lc.quote_line_id = v_line.id and lc.organization_id = v_org;

  if v_line.catalog_item_id is not null then
    select ci.norm_minutes_tenths, coalesce(cp.client_price_cents, 0), coalesce(cc.purchase_cost_cents, 0)
      into v_cat_norm, v_cat_price, v_cat_cost
      from public.catalog_items ci
      left join public.catalog_item_prices cp
        on cp.catalog_item_id = ci.id and cp.organization_id = v_org
      left join public.catalog_item_costs cc
        on cc.catalog_item_id = ci.id and cc.organization_id = v_org
     where ci.id = v_line.catalog_item_id
       and ci.organization_id = v_org;
    if not found then
      raise exception 'CrossTenantCatalogAccessDenied: catalog_item % does not belong to organization %',
        v_line.catalog_item_id, v_org using errcode = '42501';
    end if;
  else
    v_cat_norm := v_line.norm_minutes_tenths;
    v_cat_price := coalesce(v_cur_price, 0);
    v_cat_cost := coalesce(v_cur_cost, 0);
  end if;

  if p_reset_override then
    delete from public.quote_version_overrides
     where quote_version_id = v_qv.id and organization_id = v_org and override_target_key = p_override_target_key;
    update public.quote_lines
       set norm_minutes_tenths = case when cost_class = 'FIELD_LABOR' then v_cat_norm else 0 end,
           is_price_overridden = false,
           is_norm_overridden = false
     where id = v_line.id and organization_id = v_org;
    update public.quote_line_prices
       set unit_price_cents = case when v_line.client_supplied and v_line.cost_class = 'MATERIAL_SUPPLY' then 0 else v_cat_price end,
           line_total_cents = (case when v_line.client_supplied and v_line.cost_class = 'MATERIAL_SUPPLY' then 0 else v_cat_price end) * v_line.qty
     where quote_line_id = v_line.id and organization_id = v_org;
    if auth_guard.has_perm('quote.price.write') then
      delete from public.quote_version_cost_overrides
       where quote_version_id = v_qv.id and organization_id = v_org and override_target_key = p_override_target_key;
      update public.quote_line_costs
         set material_purchase_cents = case when v_line.cost_class = 'MATERIAL_SUPPLY' and not v_line.client_supplied then v_cat_cost else 0 end,
             is_cost_overridden = false
       where quote_line_id = v_line.id and organization_id = v_org;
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
       where id = v_line.id and organization_id = v_org;

      insert into public.quote_line_prices (quote_line_id, organization_id, client_supplied, cost_class, unit_price_cents, line_total_cents)
      values (v_line.id, v_org, v_line.client_supplied, v_line.cost_class, v_eff_price, v_eff_price * v_line.qty)
      on conflict (quote_line_id) do update
         set unit_price_cents = excluded.unit_price_cents,
             line_total_cents = excluded.line_total_cents
       where public.quote_line_prices.organization_id = v_org;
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
             updated_at = now()
       where public.quote_version_cost_overrides.organization_id = v_org;

      insert into public.quote_line_costs (quote_line_id, organization_id, client_supplied, cost_class, material_purchase_cents, is_cost_overridden)
      values (v_line.id, v_org, v_line.client_supplied, v_line.cost_class, p_override_material_purchase_cents, true)
      on conflict (quote_line_id) do update
         set material_purchase_cents = excluded.material_purchase_cents,
             is_cost_overridden = true
       where public.quote_line_costs.organization_id = v_org;
    end if;

    if p_also_update_master then
      if p_override_norm_minutes_tenths is not null then
        update public.catalog_items
           set norm_minutes_tenths = p_override_norm_minutes_tenths
         where id = v_line.catalog_item_id and organization_id = v_org;
        if not found then
          raise exception 'CrossTenantCatalogAccessDenied' using errcode = '42501';
        end if;
      end if;
      if p_override_unit_price_cents is not null then
        insert into public.catalog_item_prices (catalog_item_id, organization_id, client_supplied, cost_class, client_price_cents)
        values (v_line.catalog_item_id, v_org, v_line.client_supplied, v_line.cost_class, p_override_unit_price_cents)
        on conflict (catalog_item_id) do update
           set client_price_cents = excluded.client_price_cents
         where public.catalog_item_prices.organization_id = v_org;
        if not found then
          raise exception 'CrossTenantCatalogAccessDenied' using errcode = '42501';
        end if;
      end if;
      if p_override_material_purchase_cents is not null then
        insert into public.catalog_item_costs (catalog_item_id, organization_id, client_supplied, cost_class, purchase_cost_cents)
        values (v_line.catalog_item_id, v_org, v_line.client_supplied, v_line.cost_class, p_override_material_purchase_cents)
        on conflict (catalog_item_id) do update
           set purchase_cost_cents = excluded.purchase_cost_cents
         where public.catalog_item_costs.organization_id = v_org;
        if not found then
          raise exception 'CrossTenantCatalogAccessDenied' using errcode = '42501';
        end if;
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

  if exists (select 1 from public.quote_version_totals where quote_version_id = v_qv.id and organization_id = v_org) then
    select coalesce(sum(lp.line_total_cents), 0) into v_sub
      from public.quote_lines ql join public.quote_line_prices lp on lp.quote_line_id = ql.id and lp.organization_id = v_org
     where ql.quote_version_id = v_qv.id and ql.organization_id = v_org and ql.cancellation_status <> 'CANCELLED_PRE_START';
    update public.quote_version_totals
       set subtotal_cents = v_sub,
           total_cents = greatest(0, v_sub - adjustments_cents)
     where quote_version_id = v_qv.id and organization_id = v_org;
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
    if v_line.catalog_item_id is not null and not exists (
      select 1 from public.catalog_items ci where ci.id = v_line.catalog_item_id and ci.organization_id = v_org
    ) then
      raise exception 'CrossTenantCatalogAccessDenied' using errcode = '42501';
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
     where id = p_quote_line_id and organization_id = v_org;
    if not found then
      raise exception 'CrossTenantCatalogAccessDenied' using errcode = '42501';
    end if;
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

create policy p_quote_versions_del on public.quote_versions for delete to authenticated
  using (organization_id = auth_guard.current_org_id() and auth_guard.session_is_live()
         and (auth_guard.has_perm('quote.write') or auth_guard.has_perm('quote.draft.write')));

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

-- -----------------------------------------------------------------------------
-- BLOCK 4: Node 2 Field Execution PWA (28 Tables, 5 ENUMs, Projections, Sync RPC)
-- -----------------------------------------------------------------------------

create or replace function node2.tg_immutable() returns trigger language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = format('HistoricalFreezeError: %I is immutable', tg_table_name);
end $$;

create or replace function node2.tg_frozen_columns() returns trigger language plpgsql as $$
declare c text;
begin
  foreach c in array tg_argv loop
    if to_jsonb(new) -> c is distinct from to_jsonb(old) -> c then
      raise exception using errcode = 'P0001', message = format('HistoricalFreezeError: %I.%I is immutable', tg_table_name, c);
    end if;
  end loop;
  return new;
end $$;

create or replace function node2.tg_bump_row_version() returns trigger language plpgsql as $$
begin
  new.row_version := old.row_version + 1;
  new.updated_at  := now();
  return new;
end $$;

-- Shared ENUM installation_stage declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM task_origin_kind declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM cancellation_status declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM conductor_disposition declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM pull_status declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM signal_severity declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM norm_maturity_status declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM employee_trust_level declared in 00_MASTER_CONTEXT §4.3
-- Shared ENUM project_stand_down_status declared in 00_MASTER_CONTEXT §4.3

create type public.field_session_mode as enum ('BYOD_PERSONAL_PWA','BORROWED_DEVICE_SESSION','BENCH_DRAWING_VIEWER');
create type public.capture_freshness_status as enum ('CAPTURE_FRESH_VERIFIED','LATE_GALLERY_UPLOAD');
create type public.pre_cover_verification_mode as enum ('NONE','PRE_COVER_CONTINUITY_IR','PRE_COVER_CONDUIT_ROPE_AND_CAPS');
create type public.handover_mode as enum ('TRUST_FAST_TRACK','INCOMING_INSPECTION_WINDOW');
create type public.claim_candidate_kind as enum ('VARIATION_ORDER','EXTENSION_OF_TIME','COMBINED_VO_EOT');

-- @invariant [INV-02] [INV-09]
create table field_runtime_settings (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null unique references organizations(id),
  mask_norms_in_field_app boolean not null default true,
  min_photo_long_edge_px integer not null default 1280,     -- MIN_PHOTO_RESOLUTION_FLOOR (1280x720)
  min_photo_short_edge_px integer not null default 720,
  target_photo_long_edge_min_px integer not null default 2048,
  target_photo_long_edge_max_px integer not null default 2560,
  fresh_gallery_window_minutes integer not null,            -- из rules_snapshot (CTR-08), без .default()
  handover_inspection_window_minutes integer not null,      -- из rules_snapshot (CTR-08)
  realtime_evidence_sla_minutes integer not null,           -- из rules_snapshot (CTR-08)
  claim_single_block_minutes_tenths integer not null,       -- из rules_snapshot (CTR-08)
  claim_cumulative_window_minutes_tenths integer not null,  -- из rules_snapshot (CTR-08)
  rules_version_id uuid not null,                           -- rules_snapshot (CTR-08), без FK между узлами
  verification_sla_minutes integer not null,
  geofence_radius_default_m integer not null,
  opening_tolerance_diameter_mm integer not null,
  opening_tolerance_z_center_mm integer not null,
  min_client_version text not null,
  max_offline_hours integer not null,
  benchmark_agreement_ttl_hours integer not null,
  xray_prefetch_days smallint not null,
  clock_skew_tolerance_ms integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint frs_photo_bounds check (min_photo_long_edge_px >= 1280 and min_photo_short_edge_px >= 720
    and target_photo_long_edge_min_px >= 2048 and target_photo_long_edge_max_px <= 2560
    and target_photo_long_edge_min_px <= target_photo_long_edge_max_px),
  constraint frs_positive check (verification_sla_minutes > 0 and geofence_radius_default_m > 0
    and fresh_gallery_window_minutes > 0 and handover_inspection_window_minutes > 0
    and realtime_evidence_sla_minutes > 0 and claim_single_block_minutes_tenths > 0
    and claim_cumulative_window_minutes_tenths > 0
    and opening_tolerance_diameter_mm >= 0 and opening_tolerance_z_center_mm >= 0
    and max_offline_hours > 0 and benchmark_agreement_ttl_hours > 0
    and xray_prefetch_days >= 0 and clock_skew_tolerance_ms > 0),
  constraint frs_semver check (min_client_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$')
);

-- @invariant [INV-03]  @contract [CTR-01] [CTR-04] [CTR-05] [CTR-07] [CTR-08]
create table node2_snapshots (
  id uuid primary key default public.gen_uuid_v7(),     -- snapshot_id
  organization_id uuid not null references organizations(id),
  contract_id text not null check (contract_id in ('CTR-01','CTR-04','CTR-05','CTR-07','CTR-08')),
  direction text not null check (direction in ('CONSUMED','PRODUCED')),
  project_id uuid references projects(id),
  period_key text check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  snapshot_schema_version integer not null check (snapshot_schema_version >= 1),
  rules_version_id uuid not null,
  payload jsonb not null,
  payload_hash char(64) not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  supersedes_snapshot_id uuid references node2_snapshots(id),
  created_at timestamptz not null default now(),
  constraint n2s_direction check (
    (contract_id in ('CTR-04','CTR-05') and direction = 'PRODUCED') or
    (contract_id in ('CTR-01','CTR-07','CTR-08') and direction = 'CONSUMED')),
  constraint n2s_zero_cents check (contract_id not in ('CTR-01','CTR-04','CTR-05') or payload::text !~ '_cents"'),
  unique (organization_id, contract_id, payload_hash)
);
create trigger trg_node2_snapshots_immutable before update or delete on node2_snapshots
  for each row execute function node2.tg_immutable();

-- @invariant [INV-06] [INV-09]
create table project_site_geofences (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  center_lat_e7 integer not null check (center_lat_e7 between -900000000 and 900000000),
  center_lon_e7 integer not null check (center_lon_e7 between -1800000000 and 1800000000),
  radius_m integer not null check (radius_m > 0),
  set_by uuid not null references employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, project_id)
);

-- @invariant [INV-03]
create table checklist_templates (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  template_key text not null,
  version integer not null check (version >= 1),
  kind text not null check (kind in ('DOD','MILESTONE')),
  stage installation_stage not null,
  applies_to text not null,
  gate_code text check (gate_code in ('LASER_AFTER_PLASTER','PRE_CLOSE_CONTAINMENT','UFH_PRE_SCREED','DEAD_TEST',
                                      'UFH_POST_SCREED','DB_ELECTRICAL_TEST','FINAL_HANDOVER','LIVE_TEST','EAC_PROTOCOL_PACK')),
  signer_role text check (signer_role in ('EE','SUPERVISOR','EE_AND_SUPERVISOR')),
  title_ru text not null,
  title_en text not null,
  status text not null default 'DRAFT' check (status in ('DRAFT','ACTIVE','RETIRED')),
  activated_at timestamptz,
  created_by uuid not null references employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, template_key, version),
  constraint ct_kind_shape check (
    (kind = 'DOD' and signer_role is null and gate_code is null) or
    (kind = 'MILESTONE' and signer_role is not null and gate_code is not null)),
  constraint ct_active_stamp check (status = 'DRAFT' or activated_at is not null)
);

create table checklist_template_items (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  template_id uuid not null references checklist_templates(id),
  seq smallint not null check (seq >= 1),
  item_key text not null,
  text_ru text not null,
  text_en text not null,
  min_photos smallint not null default 0 check (min_photos between 0 and 5),
  requires_video boolean not null default false,
  requires_reading boolean not null default false,
  reading_unit text check (reading_unit in ('MM','MOHM','OHM','MS','NM','V','A')),
  reading_scale smallint not null default 0 check (reading_scale between 0 and 4),
  acceptance_rule_key text,
  is_blocking boolean not null default false,
  is_repeating boolean not null default false,
  system_check_key text check (system_check_key in ('NO_UNACKNOWLEDGED_SPEC_ALERT','PULL_LIST_COMPLETE',
        'ASBUILT_PHOTO_COVERAGE','OPENINGS_READY','NO_OPEN_DEFECTS','PROTOCOL_PACK_COMPLETE','PRESCREED_PULL_COMPLETE')),
  created_at timestamptz not null default now(),
  unique (template_id, seq),
  unique (template_id, item_key),
  constraint cti_reading_shape check (requires_reading = (reading_unit is not null))
);

-- активная версия неизменяема; DOD: 3..5 пунктов, пункт №1 = DRAWING_SYNC_CHECK
create or replace function node2.tg_checklist_templates_guard() returns trigger
language plpgsql set search_path = '' as $$
declare n integer; k text;
begin
  if tg_op = 'DELETE' then
    if old.status in ('ACTIVE','RETIRED') then
      raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: checklist_templates active/retired version is immutable';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.status in ('ACTIVE','RETIRED') then
    if new.status = 'RETIRED' and old.status = 'ACTIVE' and
       (pg_catalog.to_jsonb(new) - 'status' - 'updated_at' - 'row_version') = (pg_catalog.to_jsonb(old) - 'status' - 'updated_at' - 'row_version') then
      return new;
    end if;
    raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: checklist_templates active version is immutable';
  end if;
  if new.status = 'ACTIVE' and new.kind = 'DOD' then
    select count(*) into n from public.checklist_template_items where template_id = new.id;
    select item_key into k from public.checklist_template_items where template_id = new.id and seq = 1;
    if n < 3 or n > 5 or k is distinct from 'DRAWING_SYNC_CHECK' then
      raise exception using errcode = 'P0001', message = 'CHECKLIST_TEMPLATE_INVALID: DOD needs 3..5 items and item 1 = DRAWING_SYNC_CHECK';
    end if;
  end if;
  return new;
end $$;
create trigger trg_checklist_templates_immutable before update or delete on checklist_templates
  for each row execute function node2.tg_checklist_templates_guard();

create or replace function node2.tg_template_items_guard() returns trigger
language plpgsql set search_path = '' as $$
declare s text;
begin
  if tg_op = 'UPDATE' and new.template_id is distinct from old.template_id then
    raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: checklist_template_items.template_id parent key is immutable';
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    select status into s from public.checklist_templates where id = old.template_id;
    if s is distinct from 'DRAFT' then
      raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: checklist_template_items of a non-draft template are immutable';
    end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    select status into s from public.checklist_templates where id = new.template_id;
    if s is distinct from 'DRAFT' then
      raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: checklist_template_items of a non-draft template are immutable';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_checklist_template_items_immutable before insert or update or delete on checklist_template_items
  for each row execute function node2.tg_template_items_guard();

-- @invariant [INV-02] [INV-04]  @contract [CTR-01]
create table field_tasks (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  origin_project_id uuid references projects(id),                    -- для WARRANTY_DLP (read-only аналитика P5)
  source_snapshot_id uuid references node2_snapshots(id),           -- CTR-01 snapshot (task_origin_kind = BASE_CONTRACT)
  task_key text not null,
  task_origin_kind task_origin_kind not null default 'BASE_CONTRACT',
  norm_maturity_status public.norm_maturity_status not null default 'SHADOW_RUN',
  is_point_of_no_return boolean not null default false,
  is_critical_path boolean not null default false,
  stage installation_stage not null,
  floor_id uuid, room_id uuid, floor_label text, room_label text,   -- идентификаторы Node 1 без FK
  catalog_ref jsonb not null,                                        -- {sku_code | assembly_id}
  opening_id uuid,                                                   -- зависимость от проёма (BUILDER_BWIC)
  qty_milli bigint not null check (qty_milli > 0),
  done_qty_milli bigint not null default 0,
  required_grade text not null check (required_grade in ('Apr','EM','E','AE','EE')),
  cancellation_status cancellation_status not null default 'ACTIVE',
  status text not null default 'PLANNED' check (status in ('PLANNED','ASSIGNED','IN_PROGRESS','BLOCKED_BY_TRADE',
    'SUBMITTED','NEED_INSPECTION','REWORK','ACCEPTED','MILESTONE_CLEARED')),
  z_datum text check (z_datum in ('TOP_OF_BOX_FFL','CENTER_AXIS_FFL')),
  z_mm integer,
  dod_template_key text not null,
  milestone_template_key text,
  source_ref text,
  vo_id uuid,                                                        -- FK добавляется после voice_variation_orders
  parent_task_id uuid references field_tasks(id),
  is_indivisible_team_task boolean not null default false,
  backlog_eligible boolean not null default true,
  planned_start_date date,
  xray_ref jsonb,
  has_sync_conflict boolean not null default false,
  submit_media_state text not null default 'NOT_SUBMITTED'
    check (submit_media_state in ('NOT_SUBMITTED','DEFERRED_MEDIA_PENDING','COMPLETE')),
  started_at timestamptz, started_at_effective timestamptz,
  submitted_at timestamptz, verification_sla_due_at timestamptz, accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, project_id, task_key),
  constraint ft_done_qty check (done_qty_milli >= 0 and done_qty_milli <= qty_milli),
  constraint ft_z_pair check ((z_datum is null) = (z_mm is null)),
  constraint ft_vo_link check (task_origin_kind <> 'EXTRA_WORK' or vo_id is not null),
  constraint ft_warranty_origin check (task_origin_kind <> 'WARRANTY_DLP' or origin_project_id is not null),
  constraint ft_quote_snapshot check (task_origin_kind <> 'BASE_CONTRACT' or source_snapshot_id is not null)
);
create index ft_project_stage_idx on field_tasks (organization_id, project_id, stage, status);

create table task_assignments (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  task_id uuid not null references field_tasks(id),
  employee_id uuid not null references employees(id),
  assignment_role text not null default 'EXECUTOR' check (assignment_role in ('EXECUTOR','CREW_MEMBER')),
  paired_lead_employee_id uuid references employees(id),             -- обязателен для EM (проверка в RPC по CTR-07)
  admission_snapshot_id uuid not null references node2_snapshots(id), -- слепок CTR-07, по которому проверен допуск
  assigned_by uuid not null references employees(id),
  assigned_at timestamptz not null default now(),
  released_at timestamptz, release_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint ta_release_reason check (released_at is null or release_reason is not null)
);
create unique index ta_active_uidx on task_assignments (task_id, employee_id) where released_at is null;

-- @contract [CTR-04]
create table task_crew_splits (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  task_id uuid not null references field_tasks(id),
  split_set_version integer not null check (split_set_version >= 1),
  employee_id uuid not null references employees(id),
  contribution_factor_bps integer not null check (contribution_factor_bps > 0 and contribution_factor_bps <= 10000),
  proposed_by uuid not null references employees(id),
  confirmed_at timestamptz,
  is_current boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (task_id, split_set_version, employee_id)
);

create or replace function node2.tg_crew_split_sum() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s bigint;
begin
  select coalesce(sum(contribution_factor_bps), 0) into s
    from public.task_crew_splits
   where organization_id = new.organization_id
     and task_id = new.task_id
     and split_set_version = new.split_set_version;
  if s <> 10000 then
    raise exception using errcode = 'P0001', message = 'CREW_SPLIT_INVALID: sum of contribution_factor_bps must be 10000';
  end if;
  return null;
end $$;
create constraint trigger trg_task_crew_splits_sum after insert or update on task_crew_splits
  deferrable initially deferred for each row execute function node2.tg_crew_split_sum();

-- плановые нормы вынесены из field_tasks: маскирование выполняется RLS  @invariant [INV-04]
create table field_norm_values (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  subject_kind text not null check (subject_kind in ('TASK_SEEDED','REWORK','VO_ESTIMATE','CLIENT_RECOVERY')),
  subject_id uuid not null,                                          -- task_id / rework_id / vo_id / defect_id
  task_id uuid references field_tasks(id),                           -- контекст для проверки назначения
  norm_minutes_tenths integer not null check (norm_minutes_tenths >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, subject_kind, subject_id)
);

-- @invariant [INV-03]
create table task_checklist_runs (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  run_kind text not null check (run_kind in ('DOD','MILESTONE')),
  task_id uuid references field_tasks(id),
  project_id uuid not null references projects(id),
  stage installation_stage not null,
  room_id uuid,
  template_id uuid not null references checklist_templates(id),
  template_key text not null,
  template_version integer not null,
  gate_code text,
  pre_cover_verification_mode public.pre_cover_verification_mode not null default 'NONE',
  bore_passability_verified boolean not null default false,
  draw_rope_left_in_place boolean not null default false,
  end_caps_sealed boolean not null default false,
  pre_cover_verified_at timestamptz,
  run_seq integer not null default 1,
  status text not null default 'OPEN' check (status in ('OPEN','SIGNED_MEDIA_PENDING','PASSED','FAILED')),
  started_by uuid references employees(id),
  signed_by_employee_id uuid references employees(id),
  signed_role text check (signed_role in ('EE','SUPERVISOR')),
  signed_at timestamptz,
  submitted_at timestamptz,
  milestone_passed_at timestamptz,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint tcr_shape check ((run_kind = 'DOD' and task_id is not null) or (run_kind = 'MILESTONE' and task_id is null)),
  constraint tcr_passed_stamp check (milestone_passed_at is null or (run_kind = 'MILESTONE' and status = 'PASSED')),
  constraint tcr_precover_conduit_gate check (
    pre_cover_verification_mode <> 'PRE_COVER_CONDUIT_ROPE_AND_CAPS' or status <> 'PASSED'
    or (bore_passability_verified and draw_rope_left_in_place and end_caps_sealed and pre_cover_verified_at is not null)),
  constraint tcr_precover_ir_gate check (
    pre_cover_verification_mode <> 'PRE_COVER_CONTINUITY_IR' or status <> 'PASSED'
    or pre_cover_verified_at is not null),
  constraint tcr_sign_stamp check (run_kind = 'DOD' or status = 'OPEN' or (signed_by_employee_id is not null and signed_role is not null))
);
create unique index tcr_dod_seq_uidx on task_checklist_runs (task_id, run_seq) where run_kind = 'DOD';

create table task_checklist_items (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  run_id uuid not null references task_checklist_runs(id),
  template_item_id uuid references checklist_template_items(id),
  origin text not null default 'TEMPLATE' check (origin in ('TEMPLATE','SPECIAL_EE','SPECIAL_SUPERVISOR')),
  seq smallint not null,
  item_key text not null,
  subject_ref text,                                                  -- метка цепи/комнаты для повторяющихся пунктов
  text_ru text not null,
  text_en text not null,
  min_photos smallint not null default 0,
  requires_video boolean not null default false,
  requires_reading boolean not null default false,
  reading_unit text check (reading_unit in ('MM','MOHM','OHM','MS','NM','V','A')),
  reading_scale smallint not null default 0,
  acceptance_rule_key text,
  is_blocking boolean not null default false,
  state text not null default 'PENDING' check (state in ('PENDING','DONE','FAILED')),
  done_at timestamptz,
  done_by uuid references employees(id),
  reading_value_scaled bigint,                                       -- целое: значение x 10^reading_scale
  instrument_id uuid,                                                -- test_instruments (Node 5), без FK
  reading_verdict text check (reading_verdict in ('PASS','FAIL','NOT_EVALUATED')),
  note text,
  added_by uuid references employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint tci_origin_link check ((origin = 'TEMPLATE') = (template_item_id is not null)),
  constraint tci_special_author check (origin = 'TEMPLATE' or added_by is not null),
  constraint tci_done_reading check (state <> 'DONE' or not requires_reading
                                     or (reading_value_scaled is not null and instrument_id is not null)),
  constraint tci_done_stamp check (state = 'PENDING' or (done_at is not null and done_by is not null))
);
create index tci_run_idx on task_checklist_items (run_id, seq);

create table milestone_run_tasks (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  run_id uuid not null references task_checklist_runs(id),
  task_id uuid not null references field_tasks(id),
  created_at timestamptz not null default now(),
  unique (run_id, task_id)
);

-- спецпункты: не более 2 на запуск; закрытый запуск неизменяем (RT-S1-007: OLD + NEW + запрет смены run_id)
create or replace function node2.tg_checklist_items_rules() returns trigger
language plpgsql set search_path = '' as $$
declare
  locked timestamptz;
  v_st text;
  n integer;
begin
  if tg_op = 'UPDATE' and new.run_id is distinct from old.run_id then
    raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: task_checklist_items.run_id parent key is immutable';
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    select locked_at, status into locked, v_st from public.task_checklist_runs where id = old.run_id;
    if not found or locked is not null or v_st in ('PASSED', 'FAILED') then
      raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: checklist run is locked';
    end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    select locked_at, status into locked, v_st from public.task_checklist_runs where id = new.run_id;
    if not found or locked is not null or v_st in ('PASSED', 'FAILED') then
      raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: checklist run is locked';
    end if;
  end if;
  if tg_op in ('INSERT','UPDATE') and new.origin <> 'TEMPLATE' then
    select count(*) into n from public.task_checklist_items
      where run_id = new.run_id and origin <> 'TEMPLATE' and id <> new.id;
    if n >= 2 then
      raise exception using errcode = 'P0001', message = 'CHECKLIST_SPECIAL_LIMIT: at most 2 special items per run';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_task_checklist_items_special_limit before insert or update or delete on task_checklist_items
  for each row execute function node2.tg_checklist_items_rules();

-- @invariant [INV-06] [INV-09]
create table task_media_assets (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  task_id uuid references field_tasks(id),
  floor_id uuid,
  room_id uuid,
  node_id uuid,
  subject_type text not null check (subject_type in ('TASK','CHECKLIST_ITEM','DEFECT','VO','BLOCKED_EVENT',
                                                     'BUILDER_ITEM','PULL_ITEM','INSPECTION','REWORK','HANDOVER','FRICTION_EVENT')),
  subject_id uuid not null,
  checklist_item_id uuid references task_checklist_items(id),
  client_media_id uuid not null,
  captured_by uuid not null references employees(id),
  shift_id uuid,                                                     -- смена Node 5 в статусе ON_SHIFT
  purpose text not null check (purpose in ('DOD_EVIDENCE','MILESTONE_EVIDENCE','AS_BUILT','PULL_PROOF','DEFECT',
    'BASELINE','VO_BEFORE','VO_VOICE','BLOCKER_EVIDENCE','HOLE_VERIFY','INSTRUMENT_VIDEO','REWORK_AFTER',
    'INSPECTION_VISIT','HANDOVER_INSPECTION','FRICTION_EVIDENCE')),
  media_type text not null check (media_type in ('PHOTO','VIDEO','AUDIO')),
  capture_source text not null default 'NATIVE_OS_CAMERA'
    check (capture_source in ('NATIVE_OS_CAMERA','FRESH_ON_SHIFT_GALLERY')),
  capture_freshness_status public.capture_freshness_status not null default 'CAPTURE_FRESH_VERIFIED',
  width_px integer,
  height_px integer,
  resolution_label text not null,
  duration_ms integer check (duration_ms is null or (duration_ms > 0 and duration_ms <= 90000)),
  size_bytes bigint not null check (size_bytes > 0),
  sha256_checksum char(64) not null check (sha256_checksum ~ '^[0-9a-f]{64}$'),
  captured_at_device timestamptz not null,
  exif_datetime_original timestamptz,
  exif_present boolean not null default false,
  gps_captured boolean not null default false,                       -- координаты конверта PWA (navigator.geolocation ON_SHIFT)
  gps_lat_e7 integer, gps_lon_e7 integer, gps_accuracy_dm integer,
  geofence_status text not null check (geofence_status in ('VERIFIED','NO_EXIF','OUT_OF_GEOFENCE')),
  photo_quality_score smallint check (photo_quality_score between 1 and 5),
  state text not null default 'REGISTERED'
    check (state in ('REGISTERED','UPLOADING','R2_COMPLETE','UPLOAD_RETRY','NAS_VERIFIED','QUARANTINED')),
  r2_object_key text, tus_upload_id text, r2_uploaded_at timestamptz,
  nas_path text, nas_sha256 char(64), nas_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, client_media_id),
  constraint tma_photo_min_floor check (
    media_type <> 'PHOTO' or (width_px is not null and height_px is not null
      and greatest(width_px, height_px) >= 1280 and least(width_px, height_px) >= 720
      and greatest(width_px, height_px) <= 2560)),
  constraint tma_gps_shape check (gps_captured = (gps_lat_e7 is not null and gps_lon_e7 is not null)),
  constraint tma_gps_on_shift check (not gps_captured or shift_id is not null),
  constraint tma_geofence_verified check (geofence_status <> 'VERIFIED'
    or (gps_captured and capture_freshness_status = 'CAPTURE_FRESH_VERIFIED')),
  constraint tma_r2_stamp check (state not in ('R2_COMPLETE','NAS_VERIFIED') or (r2_uploaded_at is not null and r2_object_key is not null)),
  constraint tma_nas_stamp check (state <> 'NAS_VERIFIED' or (nas_verified_at is not null and nas_sha256 = sha256_checksum)),
  constraint tma_key_prefix check (r2_object_key is null or r2_object_key like ('org/' || organization_id::text || '/%'))
);
create index tma_task_idx on task_media_assets (task_id, purpose, state);
create trigger trg_task_media_assets_frozen_cols before update on task_media_assets
  for each row execute function node2.tg_frozen_columns(
    'sha256_checksum','captured_at_device','captured_by','gps_lat_e7','gps_lon_e7','gps_captured','capture_source',
    'capture_freshness_status','client_media_id','purpose','media_type','shift_id');

-- @invariant [INV-06] [INV-09]: проверка живой смены ON_SHIFT для GPS и серверный HARD_BLOCK LATE_GALLERY_UPLOAD на PONR (RT-S1-010)
create or replace function node2.tg_task_media_assets_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_fresh_window integer;
  v_task_id uuid;
  v_is_ponr boolean := false;
begin
  if new.gps_captured or new.shift_id is not null then
    if new.shift_id is null or not exists (
      select 1
        from public.attendance_shifts s
       where s.id = new.shift_id
         and s.organization_id = new.organization_id
         and s.employee_id = new.captured_by
         and s.status = 'ON_SHIFT'
         and s.started_at <= new.captured_at_device
         and (s.ended_at is null or s.ended_at >= new.captured_at_device)
    ) then
      raise exception using errcode = 'P0001',
        message = 'GPS_REQUIRES_LIVE_ON_SHIFT: live ON_SHIFT attendance_shifts row required (tma_gps_on_shift)';
    end if;
  end if;

  if tg_op = 'INSERT' then
    select s.fresh_gallery_window_minutes
      into v_fresh_window
      from public.field_runtime_settings s
     where s.organization_id = new.organization_id;
    if v_fresh_window is null then
      raise exception using errcode = 'P0001',
        message = 'RULES_PARAMETER_MISSING: field_runtime_settings.fresh_gallery_window_minutes';
    end if;

    if new.capture_freshness_status = 'LATE_GALLERY_UPLOAD'
       or (
         new.exif_datetime_original is not null
         and new.exif_datetime_original < (new.captured_at_device - pg_catalog.make_interval(mins => v_fresh_window))
       )
       or (
         new.capture_source = 'FRESH_ON_SHIFT_GALLERY'
         and new.exif_datetime_original is null
       ) then
      new.capture_freshness_status := 'LATE_GALLERY_UPLOAD';
      if new.geofence_status = 'VERIFIED' then
        new.geofence_status := 'NO_EXIF';
      end if;
    end if;

    v_task_id := coalesce(
      new.task_id,
      (
        select r.task_id
          from public.task_checklist_items ci
          join public.task_checklist_runs r on r.id = ci.run_id
         where ci.id = new.checklist_item_id
           and ci.organization_id = new.organization_id
      )
    );
    v_is_ponr := (new.purpose = 'MILESTONE_EVIDENCE') or coalesce(
      (
        select ft.is_point_of_no_return
          from public.field_tasks ft
         where ft.id = v_task_id
           and ft.organization_id = new.organization_id
      ),
      false
    );

    if v_is_ponr and new.capture_freshness_status = 'LATE_GALLERY_UPLOAD' then
      if not (
        coalesce(pg_catalog.current_setting('node2.supervisor_late_media_override', true), '') = 'on'
        and auth_guard.has_perm('qa.verdict.write')
        and length(btrim(coalesce(pg_catalog.current_setting('dos.change_reason', true), ''))) >= 3
      ) then
        raise exception using errcode = 'P0001',
          message = 'LATE_GALLERY_UPLOAD_BLOCKED_ON_PONR: late gallery upload is blocked on point of no return';
      end if;
    end if;
  end if;

  return new;
end $$;
create trigger trg_00_task_media_assets_guard before insert or update on public.task_media_assets
  for each row execute function node2.tg_task_media_assets_guard();

-- append-only  @invariant [INV-03] [INV-06]
create table qa_verdicts (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  task_id uuid not null references field_tasks(id),
  verdict text not null check (verdict in ('APPROVED','NEED_INSPECTION','REWORK')),
  reviewer_employee_id uuid not null references employees(id),
  reviewer_role text not null check (reviewer_role in ('SUPERVISOR','DIRECTOR')),
  review_basis text not null check (review_basis in ('PHOTO_REVIEW','ON_SITE_INSPECTION')),
  photo_quality_score smallint check (photo_quality_score between 1 and 5),
  accepted_qty_milli bigint check (accepted_qty_milli >= 0),
  failed_checklist_item_key text,
  failed_checklist_item_id uuid references task_checklist_items(id),
  defect_qty_milli bigint check (defect_qty_milli > 0),
  reason_text text,
  inspection_due_at timestamptz,
  inspection_completed_at timestamptz,
  supersedes_verdict_id uuid references qa_verdicts(id),
  reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint qv_quality_gate check (not (verdict = 'APPROVED' and review_basis = 'PHOTO_REVIEW'
                                         and (photo_quality_score is null or photo_quality_score <= 2))),
  constraint qv_need_inspection check (verdict <> 'NEED_INSPECTION'
        or (photo_quality_score is not null and inspection_due_at is not null and review_basis = 'PHOTO_REVIEW')),
  constraint qv_rework_shape check (verdict <> 'REWORK' or (failed_checklist_item_key is not null and defect_qty_milli is not null)),
  constraint qv_approved_qty check (verdict <> 'APPROVED' or accepted_qty_milli is not null),
  constraint qv_onsite_chain check (review_basis <> 'ON_SITE_INSPECTION' or supersedes_verdict_id is not null),
  constraint qv_low_score_no_approve check (photo_quality_score is null or photo_quality_score > 1 or verdict = 'NEED_INSPECTION')
);
create index qv_task_idx on qa_verdicts (task_id, reviewed_at desc);
create trigger trg_qa_verdicts_immutable before update or delete on qa_verdicts
  for each row execute function node2.tg_immutable();

-- APPROVED по фото невозможен, пока обязательные медиа не достигли R2_COMPLETE (DEFERRED_MEDIA_PENDING)
-- и на задачах is_point_of_no_return = true при LATE_GALLERY_UPLOAD без причины оверрайда >= 3 символов
create or replace function node2.tg_qa_verdicts_media_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.verdict = 'APPROVED' and new.review_basis = 'PHOTO_REVIEW' and exists (
       select 1 from public.task_media_assets m
       where m.task_id = new.task_id
         and m.purpose in ('DOD_EVIDENCE','MILESTONE_EVIDENCE','AS_BUILT','REWORK_AFTER','INSTRUMENT_VIDEO')
         and m.state in ('REGISTERED','UPLOADING','UPLOAD_RETRY','QUARANTINED')) then
    raise exception using errcode = 'P0001', message = 'MEDIA_MISSING: DEFERRED_MEDIA_PENDING';
  end if;
  if new.verdict = 'APPROVED'
     and exists (
       select 1 from public.field_tasks ft
        where ft.id = new.task_id
          and ft.organization_id = new.organization_id
          and ft.is_point_of_no_return = true
     )
     and exists (
       select 1 from public.task_media_assets m
        where m.organization_id = new.organization_id
          and m.capture_freshness_status = 'LATE_GALLERY_UPLOAD'
          and (
            m.task_id = new.task_id
            or m.checklist_item_id in (
              select ci.id
                from public.task_checklist_items ci
                join public.task_checklist_runs r on r.id = ci.run_id
               where r.task_id = new.task_id
            )
          )
     )
     and length(btrim(coalesce(new.reason_text, ''))) < 3 then
    raise exception using errcode = 'P0001',
      message = 'LATE_GALLERY_UPLOAD_BLOCKED_ON_PONR: override reason_text >= 3 chars required on PONR approval';
  end if;
  return new;
end $$;
create trigger trg_qa_verdicts_media_gate before insert on qa_verdicts
  for each row execute function node2.tg_qa_verdicts_media_gate();

-- @invariant [INV-06]  @contract [CTR-05]
create table pre_existing_defects (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  room_id uuid,
  task_id uuid references field_tasks(id),
  reported_by uuid not null references employees(id),
  reported_at timestamptz not null default now(),
  defect_kind text not null check (defect_kind in ('PLASTER_DAMAGE','BOX_DAMAGED','CONDUIT_CRUSHED','CABLE_CUT','WALL_NOT_READY','OTHER')),
  description_text text,
  damage_media_id uuid not null references task_media_assets(id),
  baseline_media_id uuid references task_media_assets(id),
  comparison_result text check (comparison_result in ('DAMAGE_CONFIRMED_NEW','PRE_EXISTING_AT_BASELINE','NO_BASELINE','INCONCLUSIVE')),
  comparison_note text,
  evidence_weak boolean not null default false,
  state text not null default 'REPORTED' check (state in ('REPORTED','UNDER_REVIEW','THIRD_PARTY_DAMAGE',
    'CLIENT_RECOVERY','RESTORED','CLOSED','INSTALLER_FAULT','DISMISSED')),
  decision_reason text,
  reviewed_by uuid references employees(id),
  reviewed_at timestamptz,
  recovery_task_id uuid references field_tasks(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint ped_baseline check (comparison_result is null or comparison_result not in ('DAMAGE_CONFIRMED_NEW','PRE_EXISTING_AT_BASELINE')
                                 or baseline_media_id is not null),
  constraint ped_third_party check (state not in ('THIRD_PARTY_DAMAGE','CLIENT_RECOVERY','RESTORED')
                                    or (comparison_result is not null and reviewed_by is not null)),
  constraint ped_weak_reason check (comparison_result is distinct from 'NO_BASELINE' or state in ('REPORTED','UNDER_REVIEW')
                                    or (evidence_weak and decision_reason is not null))
);
create trigger trg_pre_existing_defects_frozen_cols before update on pre_existing_defects
  for each row execute function node2.tg_frozen_columns('damage_media_id','reported_by','reported_at','project_id');

-- @invariant [INV-06]  @contract [CTR-05]
create table voice_variation_orders (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  room_id uuid,
  requested_by uuid not null references employees(id),
  requested_at timestamptz not null default now(),
  source_kind text not null check (source_kind in ('CLIENT_VERBAL','CLIENT_WRITTEN','DESIGNER_REVISION','SITE_CONDITION','DIRECTOR_INSTRUCTION')),
  source_ref text not null,
  voice_note_media_id uuid not null references task_media_assets(id),
  before_photo_media_id uuid not null references task_media_assets(id),
  transcript_text text,
  transcript_status text not null default 'NONE' check (transcript_status in ('NONE','PENDING_APPROVAL','CONFIRMED')),
  transcript_confirmed_by uuid references employees(id),
  state text not null default 'REQUESTED' check (state in ('REQUESTED','ESTIMATED','PRICED_BY_OFFICE','CLIENT_APPROVED',
    'CLIENT_REJECTED','RELEASED_TO_CREW','IN_PROGRESS','COMPLETED','CLOSED','WITHDRAWN')),
  estimated_by uuid references employees(id),
  client_approval_ref text,
  approved_at timestamptz,
  approved_by uuid references employees(id),
  rejected_reason text,
  released_task_id uuid references field_tasks(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint vvo_source_ref check (length(btrim(source_ref)) > 0),
  constraint vvo_approval check (state not in ('CLIENT_APPROVED','RELEASED_TO_CREW','IN_PROGRESS','COMPLETED')
                                 or (approved_at is not null and approved_by is not null and client_approval_ref is not null)),
  constraint vvo_transcript check (transcript_status <> 'CONFIRMED' or transcript_confirmed_by is not null),
  constraint vvo_reject check (state <> 'CLIENT_REJECTED' or rejected_reason is not null)
);
alter table field_tasks add constraint ft_vo_fk foreign key (vo_id) references voice_variation_orders(id);
create trigger trg_voice_variation_orders_frozen_cols before update on voice_variation_orders
  for each row execute function node2.tg_frozen_columns('source_ref','source_kind','voice_note_media_id',
    'before_photo_media_id','requested_by','requested_at');

-- approved_at и client_approval_ref задаются один раз (переход NULL -> значение)
create or replace function node2.tg_vo_approval_once() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.approved_at is not null and (new.approved_at is distinct from old.approved_at
     or new.client_approval_ref is distinct from old.client_approval_ref) then
    raise exception using errcode = 'P0001', message = 'HistoricalFreezeError: VO approval is immutable';
  end if;
  return new;
end $$;
create trigger trg_voice_variation_orders_approval_once before update on voice_variation_orders
  for each row execute function node2.tg_vo_approval_once();

create or replace function node2.tg_field_tasks_vo_gate() returns trigger
language plpgsql set search_path = '' as $$
declare v public.voice_variation_orders;
begin
  if new.task_origin_kind = 'EXTRA_WORK' and new.status = 'IN_PROGRESS' and old.status is distinct from 'IN_PROGRESS' then
    select * into v from public.voice_variation_orders where id = new.vo_id;
    if v.id is null or v.approved_at is null or v.client_approval_ref is null then
      raise exception using errcode = 'P0001', message = 'VO_NOT_APPROVED';
    end if;
    if v.before_photo_media_id is null then
      raise exception using errcode = 'P0001', message = 'MEDIA_MISSING: before photo';
    end if;
  end if;
  return new;
end $$;
create trigger trg_field_tasks_vo_gate before update of status on field_tasks
  for each row execute function node2.tg_field_tasks_vo_gate();

create table blocked_events (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  task_id uuid not null references field_tasks(id),
  reported_by uuid not null references employees(id),
  blocked_at timestamptz not null default now(),
  block_reason text not null check (block_reason in ('TRADE_NOT_READY','SUPPLY_MISSING','CLIENT_SUPPLIED_ITEM_MISSING',
    'ACCESS_DENIED','BUILDER_HOLE_NOT_READY','DRAWING_CLARIFICATION','OTHER')),
  reason_text text,
  evidence_media_id uuid not null references task_media_assets(id),
  expected_unblock_on date,
  unblocked_at timestamptz,
  unblocked_by uuid references employees(id),
  backlog_task_id uuid references field_tasks(id),
  state text not null default 'OPEN' check (state in ('OPEN','BACKLOG_ASSIGNED','NO_BACKLOG_ALERTED','RESOLVED')),
  calendar_shift_proposal jsonb,
  proposal_status text not null default 'NONE' check (proposal_status in ('NONE','PENDING_APPROVAL','APPROVED','REJECTED')),
  proposal_decided_by uuid references employees(id),
  proposal_decided_at timestamptz,
  proposal_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint be_other_text check (block_reason <> 'OTHER' or reason_text is not null),
  constraint be_proposal_body check (proposal_status = 'NONE' or calendar_shift_proposal is not null),
  constraint be_proposal_human check (proposal_status not in ('APPROVED','REJECTED')
                                      or (proposal_decided_by is not null and proposal_reason is not null))
);

-- @contract [CTR-05]
create table spec_change_alerts (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  alert_group_id uuid not null,
  project_id uuid not null references projects(id),
  room_id uuid,
  task_id uuid not null references field_tasks(id),
  target_employee_id uuid not null references employees(id),
  change_kind text not null check (change_kind in ('DIMENSION','HEIGHT','SCHEME','FURNITURE','OPENING','OTHER')),
  before_text_ru text not null, before_text_en text not null,
  after_text_ru text not null, after_text_en text not null,
  source_ref text not null check (length(btrim(source_ref)) > 0),
  diagram_media_id uuid references task_media_assets(id),
  issued_by uuid not null references employees(id),
  issued_at timestamptz not null default now(),
  delivered_at timestamptz,
  acknowledged_at timestamptz,
  acknowledged_at_device timestamptz,
  state text not null default 'ISSUED' check (state in ('ISSUED','DELIVERED','ACKNOWLEDGED','VOIDED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint sca_ack_state check ((state = 'ACKNOWLEDGED') = (acknowledged_at is not null)),
  unique (alert_group_id, task_id, target_employee_id)
);
create trigger trg_spec_change_alerts_frozen_cols before update on spec_change_alerts
  for each row execute function node2.tg_frozen_columns('change_kind','before_text_ru','before_text_en','after_text_ru',
    'after_text_en','source_ref','issued_by','issued_at','task_id','target_employee_id');

-- блокирует работу при неподтверждённом оповещении (время эффекта задаёт RPC: set_config('node2.effective_at', ...))
create or replace function node2.tg_field_tasks_spec_alert_gate() returns trigger
language plpgsql set search_path = '' as $$
declare eff timestamptz := coalesce(nullif(current_setting('node2.effective_at', true), '')::timestamptz, now());
begin
  if (new.status in ('IN_PROGRESS','SUBMITTED') and new.status is distinct from old.status)
     or new.done_qty_milli is distinct from old.done_qty_milli then
    if exists (select 1 from public.spec_change_alerts a
               where a.task_id = new.id and a.state in ('ISSUED','DELIVERED') and a.issued_at <= eff) then
      raise exception using errcode = 'P0001', message = 'SPEC_ALERT_UNACKNOWLEDGED';
    end if;
  end if;
  return new;
end $$;
create trigger trg_field_tasks_spec_alert_gate before update of status, done_qty_milli on field_tasks
  for each row execute function node2.tg_field_tasks_spec_alert_gate();

-- задача с cancellation_status <> ACTIVE неподвижна (кроме системного приёма CTR-01)
create or replace function node2.tg_field_tasks_cancel_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.cancellation_status <> 'ACTIVE' and coalesce(current_setting('node2.ingest', true), '') <> 'on'
     and (new.status is distinct from old.status or new.done_qty_milli is distinct from old.done_qty_milli) then
    raise exception using errcode = 'P0001', message = 'CANCELLED_TASK';
  end if;
  return new;
end $$;
create trigger trg_field_tasks_cancel_guard before update on field_tasks
  for each row execute function node2.tg_field_tasks_cancel_guard();

-- @invariant [INV-04] [INV-05]  @contract [CTR-04]
create table rework_orders (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  task_id uuid not null references field_tasks(id),
  queue text not null check (queue in ('SELF_REWORK','REWORK_ASSIGNEE')),
  cause_code text not null check (cause_code in ('WORKMANSHIP_DEFECT','UNCOMMUNICATED_CHANGE')),
  fault_employee_id uuid references employees(id),
  assignee_employee_id uuid references employees(id),
  reassign_reason_code text check (reassign_reason_code in ('BUSY_OTHER_SITE','ABSENT_SICK','ABSENT_LEAVE',
    'STAGE_ADMISSION_MISSING','GRADE_INSUFFICIENT','LEFT_COMPANY','CRITICAL_PATH_TIME')),
  failed_checklist_item_key text not null,
  failed_checklist_item_id uuid references task_checklist_items(id),
  defect_qty_milli bigint not null check (defect_qty_milli > 0),
  piece_minutes_eligible boolean not null,
  originating_verdict_id uuid references qa_verdicts(id),
  milestone_run_id uuid references task_checklist_runs(id),
  discovery_context text not null default 'DAILY_REVIEW' check (discovery_context in ('DAILY_REVIEW','SAME_STAGE_MILESTONE',
    'LATER_STAGE_WORK','STAGE_6_TESTING','EAC_INSPECTION','CLIENT_HANDOVER')),
  escaped_qa_defect boolean not null default false,
  escaped_verdict_id uuid references qa_verdicts(id),
  escaped_reviewer_employee_id uuid references employees(id),
  spec_change_alert_id uuid references spec_change_alerts(id),
  change_source_ref text,
  repeat_of_rework_id uuid references rework_orders(id),
  state text not null default 'OPEN' check (state in ('OPEN','ASSIGNED','IN_PROGRESS','SUBMITTED','VERIFIED_OK','FAILED_AGAIN','CLOSED')),
  created_by uuid not null references employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint ro_self_shape check (queue <> 'SELF_REWORK' or (cause_code = 'WORKMANSHIP_DEFECT' and fault_employee_id is not null
      and assignee_employee_id = fault_employee_id and piece_minutes_eligible = false)),
  constraint ro_second_shape check (queue <> 'REWORK_ASSIGNEE' or piece_minutes_eligible = true),
  constraint ro_second_reason check (not (queue = 'REWORK_ASSIGNEE' and cause_code = 'WORKMANSHIP_DEFECT')
                                     or reassign_reason_code is not null),
  constraint ro_uncommunicated check (cause_code <> 'UNCOMMUNICATED_CHANGE'
      or (fault_employee_id is null and queue = 'REWORK_ASSIGNEE'
          and (spec_change_alert_id is not null or change_source_ref is not null))),
  constraint ro_escaped check (not escaped_qa_defect or (escaped_verdict_id is not null and escaped_reviewer_employee_id is not null)),
  constraint ro_assignee check (state = 'OPEN' or assignee_employee_id is not null)
);
create index ro_task_idx on rework_orders (task_id, state);

create or replace function node2.tg_rework_orders_rules() returns trigger
language plpgsql set search_path = '' as $$
declare v record;
begin
  -- чужой дефект: вина монтажника на задаче с подтверждённым THIRD_PARTY_DAMAGE запрещена
  if new.fault_employee_id is not null and exists (
       select 1 from public.pre_existing_defects d where d.task_id = new.task_id
         and d.state in ('THIRD_PARTY_DAMAGE','CLIENT_RECOVERY','RESTORED')) then
    raise exception using errcode = 'P0001', message = 'THIRD_PARTY_NO_FAULT';
  end if;
  -- хук escaped_qa_defect
  if tg_op = 'INSERT' and new.discovery_context in ('LATER_STAGE_WORK','STAGE_6_TESTING','EAC_INSPECTION','CLIENT_HANDOVER') then
    select q.id, q.reviewer_employee_id into v from public.qa_verdicts q
      where q.task_id = new.task_id and q.verdict = 'APPROVED' order by q.reviewed_at desc limit 1;
    if v.id is not null then
      new.escaped_qa_defect := true;
      new.escaped_verdict_id := v.id;
      new.escaped_reviewer_employee_id := v.reviewer_employee_id;
    end if;
  end if;
  return new;
end $$;
create trigger trg_rework_orders_no_fault_on_third_party before insert or update on rework_orders
  for each row execute function node2.tg_rework_orders_rules();

create table rework_advisor_panels (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  rework_id uuid not null references rework_orders(id),
  rules_version_id uuid not null,
  panel jsonb not null,
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint rap_zero_cents check (panel::text !~* 'cents')
);
create trigger trg_rework_advisor_panels_immutable before update or delete on rework_advisor_panels
  for each row execute function node2.tg_immutable();

create table norm_benchmark_sessions (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  task_id uuid not null references field_tasks(id),
  employee_id uuid not null references employees(id),
  agreed_by_director_id uuid not null references employees(id),
  proposed_at timestamptz not null default now(),
  worker_confirmed_at timestamptz,
  agreement_valid_until timestamptz not null,
  agreed_qty_milli bigint not null check (agreed_qty_milli > 0),
  state text not null default 'PROPOSED' check (state in ('PROPOSED','AGREED','RUNNING','PAUSED','STOPPED',
    'VALIDATED','DISCARDED','EXPIRED','CANCELLED')),
  intervals jsonb not null default '[]'::jsonb check (jsonb_typeof(intervals) = 'array'),
  pause_count smallint not null default 0,
  executed_qty_milli bigint,
  volume_clean_confirmed boolean,
  measured_active_ms bigint check (measured_active_ms >= 0),
  measured_minutes_tenths integer check (measured_minutes_tenths >= 0),
  validated_by uuid references employees(id),
  validated_at timestamptz,
  decision_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint nbs_confirmed check (state not in ('AGREED','RUNNING','PAUSED','STOPPED','VALIDATED') or worker_confirmed_at is not null),
  constraint nbs_validated check (state <> 'VALIDATED' or (measured_minutes_tenths is not null and volume_clean_confirmed
      and executed_qty_milli = agreed_qty_milli and validated_by is not null)),
  constraint nbs_discard_reason check (state not in ('DISCARDED','CANCELLED') or decision_reason is not null),
  constraint nbs_not_self_validated check (validated_by is null or validated_by <> employee_id)
);
create unique index nbs_one_active_uidx on norm_benchmark_sessions (employee_id) where state in ('RUNNING','PAUSED');
create trigger trg_norm_benchmark_sessions_frozen_cols before update on norm_benchmark_sessions
  for each row execute function node2.tg_frozen_columns('agreed_by_director_id','agreed_qty_milli','task_id','employee_id','proposed_at');

-- @contract [CTR-01] [CTR-05]
create table builder_work_items (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  opening_id uuid not null,                                          -- Node 1 openings(id), без FK
  source_snapshot_id uuid not null references node2_snapshots(id),
  diameter_mm integer not null check (diameter_mm > 0),
  z_datum text not null default 'CENTER_AXIS_FFL' check (z_datum = 'CENTER_AXIS_FFL'),
  z_center_mm integer not null,
  status text not null default 'ISSUED' check (status in ('ISSUED','BUILDER_HOLE_READY','HOLE_DEVIATION','NOT_DONE',
    'ACCEPTED_AS_IS','BUILDER_REDO_REQUESTED')),
  measured_diameter_mm integer,
  measured_z_center_mm integer,
  verified_by uuid references employees(id),
  verified_at timestamptz,
  verify_media_id uuid references task_media_assets(id),
  decision_reason text,
  decided_by uuid references employees(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, project_id, opening_id),
  constraint bwi_ready check (status <> 'BUILDER_HOLE_READY' or (verified_at is not null and verify_media_id is not null
      and measured_diameter_mm is not null and measured_z_center_mm is not null)),
  constraint bwi_decision check (status not in ('ACCEPTED_AS_IS','BUILDER_REDO_REQUESTED')
      or (decision_reason is not null and decided_by is not null))
);

create table conduit_pull_items (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  conduit_id uuid not null,                                          -- Node 1 conduit_edges(id), без FK
  plan_node_id uuid,
  layer text not null check (layer in ('FLOOR_RED','CEILING_BLUE')),
  diameter_mm smallint not null check (diameter_mm in (16,20,25,32)),
  wire_tag_code text not null,
  wire_role wire_role not null,
  gauge_mm2_tenths integer not null check (gauge_mm2_tenths in (10,15,25,40,60,100)),
  bs_color bs_color not null,
  owner_task_id uuid not null references field_tasks(id),
  pull_status pull_status not null default 'PLANNED',
  pulled_by uuid references employees(id), pulled_at timestamptz,
  verified_by uuid references employees(id), verified_at timestamptz,
  stripped_at timestamptz,
  strip_reason text check (strip_reason in ('CANCELLED_PRE_START','ABANDONED_IN_PLACE')),
  conductor_disposition conductor_disposition not null default 'ACTIVE_CONDUCTOR',   -- 01 разд. 2.4
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  unique (organization_id, project_id, conduit_id, wire_tag_code, owner_task_id),
  constraint cpi_strip_pair check ((stripped_at is null) = (strip_reason is null)),
  constraint cpi_physical check ((stripped_at is null and conductor_disposition = 'ACTIVE_CONDUCTOR')
                                 or (stripped_at is not null and conductor_disposition in ('PURGED_UNPULLED','RETAINED_DEAD_ISOLATED'))),
  constraint cpi_pulled check (pull_status = 'PLANNED' or (pulled_by is not null and pulled_at is not null)),
  constraint cpi_verified check (pull_status <> 'VERIFIED' or (verified_by is not null and verified_at is not null
                                                              and verified_by <> pulled_by))
);
create index cpi_conduit_idx on conduit_pull_items (organization_id, project_id, conduit_id) where stripped_at is null;

-- снятие покинутых жил из pull-листов: вызывается rpc_v1_ingest_task_projection в той же транзакции
create or replace function node2.strip_conductors_for_task(p_task uuid, p_reason text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
  v_org uuid;
begin
  if pg_catalog.current_setting('node2.internal_rpc', true) is distinct from 'on' then
    if not (auth_guard.session_is_live() and auth_guard.has_perm('qa.dispatch.write')) then
      raise exception 'PermissionDenied: strip_conductors_for_task' using errcode = '42501';
    end if;
    v_org := auth_guard.org_id();
    update public.conduit_pull_items
       set stripped_at = now(), strip_reason = p_reason,
           conductor_disposition = case when pull_status = 'PLANNED' or p_reason = 'CANCELLED_PRE_START'
                                        then 'PURGED_UNPULLED' else 'RETAINED_DEAD_ISOLATED' end::public.conductor_disposition
     where owner_task_id = p_task and organization_id = v_org and stripped_at is null;
  else
    update public.conduit_pull_items
       set stripped_at = now(), strip_reason = p_reason,
           conductor_disposition = case when pull_status = 'PLANNED' or p_reason = 'CANCELLED_PRE_START'
                                        then 'PURGED_UNPULLED' else 'RETAINED_DEAD_ISOLATED' end::public.conductor_disposition
     where owner_task_id = p_task and stripped_at is null;
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- @invariant [INV-03] [INV-05]  @contract [CTR-04]
create table daily_time_entries (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null references employees(id),
  work_date date not null,
  project_id uuid not null references projects(id),
  task_id uuid references field_tasks(id),
  worked_minutes integer not null check (worked_minutes between 0 and 1440),
  blocked_wait_minutes integer not null default 0 check (blocked_wait_minutes >= 0),
  state text not null default 'DRAFT' check (state in ('DRAFT','SUBMITTED','CONFIRMED')),
  entered_by uuid not null references employees(id),
  confirmed_by uuid references employees(id),
  confirmed_at timestamptz,
  corrects_entry_id uuid references daily_time_entries(id),
  period_key text not null check (period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  period_frozen boolean not null default false,
  frozen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint dte_blocked_le_worked check (blocked_wait_minutes <= worked_minutes),
  constraint dte_confirmed check (state <> 'CONFIRMED' or (confirmed_by is not null and confirmed_at is not null))
);
create unique index dte_entry_uidx on daily_time_entries
  (employee_id, work_date, project_id, coalesce(task_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where corrects_entry_id is null;

create or replace function node2.tg_daily_time_entries_rules() returns trigger
language plpgsql set search_path = '' as $$
declare s integer;
begin
  if new.frozen_at is not null and not new.period_frozen then
    new.period_frozen := true;
  elsif new.period_frozen and new.frozen_at is null then
    new.frozen_at := now();
  end if;
  select coalesce(sum(e.worked_minutes), 0) into s from public.daily_time_entries e
    where e.employee_id = new.employee_id and e.work_date = new.work_date and e.id <> new.id
      and e.id is distinct from new.corrects_entry_id
      and not exists (select 1 from public.daily_time_entries c where c.corrects_entry_id = e.id);
  if s + new.worked_minutes > 1440 then
    raise exception using errcode = 'P0001', message = 'TIME_ENTRY_DAY_CAP: more than 1440 minutes per day';
  end if;
  return new;
end $$;
create trigger trg_daily_time_entries_frozen before insert or update on daily_time_entries
  for each row execute function node2.tg_daily_time_entries_rules();

create or replace function node2.tg_daily_time_entries_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = 'P0001',
      message = 'HistoricalFreezeError: daily_time_entries is immutable (DELETE)';
  end if;
  if old.period_frozen or old.frozen_at is not null then
    raise exception using errcode = 'P0001',
      message = 'HistoricalFreezeError: period is frozen';
  end if;
  if new.period_frozen and new.frozen_at is null then
    new.frozen_at := now();
  elsif new.frozen_at is not null and not new.period_frozen then
    new.period_frozen := true;
  end if;
  if old.state = 'CONFIRMED' then
    if not new.period_frozen
       or (pg_catalog.to_jsonb(new) - 'period_frozen' - 'frozen_at' - 'updated_at' - 'row_version')
          is distinct from
          (pg_catalog.to_jsonb(old) - 'period_frozen' - 'frozen_at' - 'updated_at' - 'row_version') then
      raise exception using errcode = 'P0001',
        message = 'HistoricalFreezeError: confirmed time entry is immutable; insert a correcting row';
    end if;
  end if;
  return new;
end $$;
create trigger trg_00_daily_time_entries_freeze before update or delete on public.daily_time_entries
  for each row execute function node2.tg_daily_time_entries_freeze();
create trigger trg_00_daily_time_entries_no_delete_stmt before delete on public.daily_time_entries
  for each statement execute function public.fn_forbid_mutation();

-- @invariant [INV-02]  журнал идемпотентности Envelope v1
create table offline_mutation_log (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references organizations(id),
  client_mutation_id uuid not null,
  envelope_id uuid not null,
  device_id uuid not null,
  employee_id uuid not null references employees(id),
  seq bigint not null,
  kind text not null,
  entity_type text not null,
  entity_id uuid not null,
  base_row_version bigint,
  payload jsonb not null,
  payload_hash char(64) not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  device_captured_at timestamptz not null,
  occurred_at_effective timestamptz not null,
  clock_skew_flag boolean not null default false,
  server_received_at timestamptz not null default now(),
  status text not null check (status in ('APPLIED','CONFLICT_QUEUED','REJECTED')),
  applied_row_version bigint,
  reject_code text,
  conflict jsonb,
  superseded_by_mutation_id uuid,
  resolution text check (resolution in ('APPLY_AS_IS','APPLY_REBASED','DISCARD')),
  resolution_reason text,
  resolved_by uuid references employees(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, client_mutation_id),
  constraint oml_reject_code check (status <> 'REJECTED' or reject_code is not null),
  constraint oml_conflict_body check (status <> 'CONFLICT_QUEUED' or conflict is not null),
  constraint oml_resolution check ((resolution is null) = (resolved_at is null))
);
create index oml_employee_idx on offline_mutation_log (employee_id, seq);
create index oml_conflict_idx on offline_mutation_log (organization_id, entity_id) where status = 'CONFLICT_QUEUED' and resolved_at is null;
create trigger trg_offline_mutation_log_frozen_cols before update on offline_mutation_log
  for each row execute function node2.tg_frozen_columns('client_mutation_id','payload','payload_hash','kind','entity_id',
    'device_captured_at','employee_id','seq','envelope_id');
create trigger trg_offline_mutation_log_no_delete before delete on offline_mutation_log
  for each row execute function node2.tg_immutable();

-- @invariant [INV-02] [INV-04]  @contract [CTR-04]
-- Двусторонняя передача участка простым языком между личными BYOD-смартфонами (§18.3)
create table public.task_handover_pacts (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references public.organizations(id),
  project_id uuid not null references public.projects(id),
  task_id uuid not null references public.field_tasks(id),
  room_id uuid,
  outgoing_employee_id uuid references public.employees(id),
  outgoing_unreachable boolean not null default false,
  outgoing_confirmed_at timestamptz,
  incoming_employee_id uuid not null references public.employees(id),
  handover_mode public.handover_mode not null,
  handover_token char(6),
  incoming_confirmed_at timestamptz,
  inspection_window_opened_at timestamptz,
  inspection_window_expires_at timestamptz,
  flagged_defect_count integer not null default 0 check (flagged_defect_count >= 0),
  state text not null default 'PENDING_INCOMING'
    check (state in ('PENDING_INCOMING','INSPECTION_OPEN','COMPLETED','SUPERSEDED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint thp_outgoing_shape check (outgoing_unreachable or outgoing_employee_id is not null),
  constraint thp_distinct_peers check (outgoing_employee_id is null or outgoing_employee_id <> incoming_employee_id),
  constraint thp_trust_requires_outgoing check (handover_mode <> 'TRUST_FAST_TRACK'
    or (not outgoing_unreachable and outgoing_confirmed_at is not null)),
  constraint thp_window_bounds check (handover_mode <> 'INCOMING_INSPECTION_WINDOW'
    or (inspection_window_opened_at is not null and inspection_window_expires_at > inspection_window_opened_at))
);
create index thp_task_idx on public.task_handover_pacts (organization_id, task_id, state);

-- @invariant [INV-01] [INV-02]  @contract [CTR-05]
-- Ступень 1 фильтра помех: микро-простои и проверка Real-Time Evidence SLA (§7.5)
create table public.project_friction_events (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references public.organizations(id),
  project_id uuid not null references public.projects(id),
  task_id uuid references public.field_tasks(id),
  blocked_event_id uuid references public.blocked_events(id),
  reported_by uuid not null references public.employees(id),
  friction_reason text not null,
  is_critical_path boolean not null default false,
  duration_minutes_tenths integer not null check (duration_minutes_tenths > 0),
  event_started_at timestamptz not null,
  evidence_captured_at timestamptz,
  evidence_sla_met boolean not null default false,
  severity public.signal_severity not null default 'SILENT_LEDGER_TAG',
  claim_candidate_id uuid,                                           -- FK ниже на claim_candidates(id)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1
);
create index pfe_project_idx on public.project_friction_events (organization_id, project_id, event_started_at);

-- Ступень 2 фильтра помех: карточка управленческого сигнала CLAIM_CANDIDATE (VO / EOT, §7.5)
create table public.claim_candidates (
  id uuid primary key default public.gen_uuid_v7(),
  organization_id uuid not null references public.organizations(id),
  project_id uuid not null references public.projects(id),
  claim_kind public.claim_candidate_kind not null,
  trigger_reason text not null check (trigger_reason in ('SINGLE_BLOCK_THRESHOLD','CRITICAL_PATH','CUMULATIVE_WINDOW')),
  accumulated_minutes_tenths integer not null check (accumulated_minutes_tenths > 0),
  all_evidence_sla_met boolean not null default false,
  severity public.signal_severity not null default 'DECISION_SIGNAL' check (severity = 'DECISION_SIGNAL'),
  status text not null default 'OPEN' check (status in ('OPEN','PROMOTED_TO_VO_EOT','DISMISSED')),
  decided_by uuid references public.employees(id),
  decided_at timestamptz,
  decision_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  constraint cc_decision_reason check (status = 'OPEN'
    or (decided_by is not null and decided_at is not null and length(btrim(decision_reason)) >= 3))
);
alter table public.project_friction_events add constraint fk_pfe_claim_candidate
  foreign key (claim_candidate_id) references public.claim_candidates(id);
create index cc_project_status_idx on public.claim_candidates (organization_id, project_id, status);

-- NODE_2 : prerequisites
create schema if not exists node2;

-- @invariant [INV-02]
create or replace function node2.row_ok(p_org uuid, p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth_guard.session_is_live() and p_org = auth_guard.org_id() and auth_guard.has_perm(p_perm)
$$;

create or replace function node2.is_assigned(p_task uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth_guard.session_is_live() and exists (
    select 1 from public.task_assignments ta
     where ta.task_id = p_task
       and ta.organization_id = auth_guard.current_org_id()
       and ta.employee_id = auth.uid()
       and ta.released_at is null
  )
$$;

create or replace function node2.is_on_project(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth_guard.session_is_live() and exists (
    select 1
      from public.task_assignments ta
      join public.field_tasks ft on ft.id = ta.task_id and ft.organization_id = ta.organization_id
     where ft.project_id = p_project
       and ta.organization_id = auth_guard.current_org_id()
       and ta.employee_id = auth.uid()
       and ta.released_at is null
  )
$$;

create or replace function node2.norms_masked(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.mask_norms_in_field_app
      from public.field_runtime_settings s
     where s.organization_id = p_org
       and (
         (
           auth.role() = 'service_role'
           and pg_catalog.current_setting('role', true) is distinct from 'authenticated'
           and session_user <> 'authenticated'
         )
         or (
           auth_guard.session_is_live()
           and p_org = auth_guard.current_org_id()
         )
       )
  ), true)
$$;

create or replace function node2.milestone_run_visible(p_run uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth_guard.session_is_live() and exists (
    select 1 from public.milestone_run_tasks m
     where m.run_id = p_run
       and m.organization_id = auth_guard.current_org_id()
       and node2.is_assigned(m.task_id)
  )
$$;

-- @invariant [INV-03]
create or replace function node2.tg_immutable() returns trigger language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = format('HistoricalFreezeError: %I is immutable', tg_table_name);
end $$;

-- @invariant [INV-03]  (список неизменяемых колонок передаётся в TG_ARGV)
create or replace function node2.tg_frozen_columns() returns trigger language plpgsql as $$
declare c text;
begin
  foreach c in array tg_argv loop
    if to_jsonb(new) -> c is distinct from to_jsonb(old) -> c then
      raise exception using errcode = 'P0001', message = format('HistoricalFreezeError: %I.%I is immutable', tg_table_name, c);
    end if;
  end loop;
  return new;
end $$;

create or replace function node2.tg_bump_row_version() returns trigger language plpgsql as $$
begin
  new.row_version := old.row_version + 1;
  new.updated_at  := now();
  return new;
end $$;

create or replace function node2.semver_lt(p_a text, p_b text) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select pg_catalog.string_to_array(p_a, '.')::int[] < pg_catalog.string_to_array(p_b, '.')::int[]
$$;

create or replace function node2.canonical_json(p_val jsonb) returns text
language plpgsql immutable parallel safe set search_path = '' as $$
declare
  v_type text;
  v_out text;
begin
  if p_val is null then
    return '{}';
  end if;
  v_type := pg_catalog.jsonb_typeof(p_val);
  if v_type = 'object' then
    select '{' || coalesce(
      pg_catalog.string_agg(
        pg_catalog.to_json(e.k)::text || ':' || node2.canonical_json(e.v),
        ',' order by e.k collate "C" asc
      ),
      ''
    ) || '}'
      into v_out
      from pg_catalog.jsonb_each(p_val) as e(k, v);
    return v_out;
  elsif v_type = 'array' then
    select '[' || coalesce(
      pg_catalog.string_agg(
        node2.canonical_json(a.v),
        ',' order by a.ord asc
      ),
      ''
    ) || ']'
      into v_out
      from pg_catalog.jsonb_array_elements(p_val) with ordinality as a(v, ord);
    return v_out;
  else
    return p_val::text;
  end if;
end $$;

create or replace function node2.map_reject_code(p_sqlstate text, p_sqlerrm text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case
    when p_sqlstate = '42501' then 'PERMISSION_DENIED'
    when p_sqlerrm like 'HistoricalFreezeError%' then 'HISTORICAL_FREEZE'
    when p_sqlerrm ~ '^[A-Z0-9_]+(:|$)' then pg_catalog.substring(p_sqlerrm, '^([A-Z0-9_]+)')
    else 'SCHEMA_INVALID'
  end
$$;

create or replace function node2.validate_envelope(p_env jsonb, p_org uuid, p_emp uuid) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_len int;
  v_prev_seq bigint := 0;
  v_seq bigint;
  v_seen uuid[] := '{}';
  v_cmid uuid;
  v_m jsonb;
begin
  if p_env is null or jsonb_typeof(p_env) <> 'object'
     or (p_env ->> 'envelope_version')::int is distinct from 1
     or (p_env ->> 'envelope_id') is null
     or (p_env ->> 'device_id') is null
     or (p_env ->> 'organization_id')::uuid is distinct from p_org
     or (p_env ->> 'employee_id')::uuid is distinct from p_emp
     or coalesce(p_env ->> 'client_app_version', '') !~ '^[0-9]+\.[0-9]+\.[0-9]+$'
     or jsonb_typeof(p_env -> 'device_clock') <> 'object'
     or jsonb_typeof(p_env -> 'batch') <> 'array' then
    raise exception using errcode = '22023', message = 'ENVELOPE_SCHEMA_INVALID';
  end if;
  v_len := jsonb_array_length(p_env -> 'batch');
  if v_len < 1 or v_len > 20 then
    raise exception using errcode = '22023', message = 'ENVELOPE_BATCH_BOUNDS';
  end if;
  for v_m in select e.value from jsonb_array_elements(p_env -> 'batch') as e(value) loop
    v_cmid := (v_m ->> 'client_mutation_id')::uuid;
    v_seq  := (v_m ->> 'seq')::bigint;
    if v_cmid is null or v_seq is null or v_seq <= v_prev_seq or v_cmid = any(v_seen)
       or (v_m ->> 'kind') is null or (v_m ->> 'entity_type') is null
       or (v_m ->> 'entity_id') is null or (v_m ->> 'created_at_device') is null
       or jsonb_typeof(v_m -> 'payload') <> 'object' then
      raise exception using errcode = '22023', message = 'ENVELOPE_MUTATION_INVALID';
    end if;
    v_prev_seq := v_seq;
    v_seen := array_append(v_seen, v_cmid);
  end loop;
end $$;

create or replace function node2.apply_mutation(
  p_org uuid,
  p_emp uuid,
  p_m jsonb,
  p_eff timestamptz,
  p_cfg public.field_runtime_settings
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_kind text := p_m ->> 'kind';
  v_entity uuid := (p_m ->> 'entity_id')::uuid;
  v_base bigint := (p_m ->> 'base_row_version')::bigint;
  v_pay jsonb := p_m -> 'payload';
  v_pay_project uuid := nullif(v_pay ->> 'project_id', '')::uuid;
  v_pay_task uuid := nullif(v_pay ->> 'task_id', '')::uuid;
  v_pay_ci uuid := nullif(v_pay ->> 'checklist_item_id', '')::uuid;
  v_task public.field_tasks%rowtype;
  v_existing_dte public.daily_time_entries%rowtype;
  v_dte_state text;
  v_emp_trust public.employee_trust_level;
  v_new_ver bigint;
begin
  -- Универсальная изоляция ссылок project_id / task_id / checklist_item_id внутри тенанта p_org (RT-S1-005)
  if v_pay ? 'project_id' and v_pay_project is not null then
    if not exists (
      select 1 from public.projects p where p.id = v_pay_project and p.organization_id = p_org
    ) then
      raise exception using errcode = '42501', message = 'CrossTenantEntityForbidden: project_id';
    end if;
  end if;
  if v_pay ? 'task_id' and v_pay_task is not null then
    if not exists (
      select 1
        from public.field_tasks ft
       where ft.id = v_pay_task
         and ft.organization_id = p_org
         and (v_pay_project is null or ft.project_id = v_pay_project)
    ) then
      raise exception using errcode = '42501', message = 'CrossTenantEntityForbidden: task_id';
    end if;
  end if;
  if v_pay ? 'checklist_item_id' and v_pay_ci is not null then
    if not exists (
      select 1 from public.task_checklist_items ci where ci.id = v_pay_ci and ci.organization_id = p_org
    ) then
      raise exception using errcode = '42501', message = 'CrossTenantEntityForbidden: checklist_item_id';
    end if;
  end if;

  if v_kind = 'TASK_START' then
    select * into v_task from public.field_tasks where id = v_entity and organization_id = p_org for update;
    if not found then
      raise exception using errcode = 'P0001', message = 'NOT_ASSIGNED';
    end if;
    if not exists (select 1 from public.task_assignments ta
                    where ta.task_id = v_task.id and ta.employee_id = p_emp and ta.released_at is null) then
      raise exception using errcode = 'P0001', message = 'NOT_ASSIGNED';
    end if;
    if auth_guard.project_blocks_new_work(v_task.project_id, p_org, now()) then
      raise exception using errcode = 'P0001', message = 'STAND_DOWN_ACTIVE';
    end if;
    if v_task.norm_maturity_status = 'SHADOW_RUN' then
      select e.trust_level into v_emp_trust from public.employees e where e.id = p_emp;
      if v_emp_trust is distinct from 'HIGH_TRUST_BENCHMARK' then
        raise exception using errcode = 'P0001', message = 'SHADOW_RUN_TRUST_REQUIRED';
      end if;
    end if;
    if v_base is not null and v_task.row_version <> v_base or v_task.status <> 'ASSIGNED' then
      update public.field_tasks set has_sync_conflict = true where id = v_task.id;
      return jsonb_build_object(
        'status', 'CONFLICT_QUEUED',
        'entity_id', v_task.id,
        'server_row_version', v_task.row_version,
        'conflict', jsonb_build_object('reason_code', 'ROW_VERSION_MISMATCH', 'server_row_version', v_task.row_version, 'server_status', v_task.status)
      );
    end if;
    update public.field_tasks
       set status = 'IN_PROGRESS',
           started_at = coalesce(started_at, now()),
           started_at_effective = coalesce(started_at_effective, p_eff)
     where id = v_task.id
     returning row_version into v_new_ver;
    return jsonb_build_object('status', 'APPLIED', 'entity_id', v_task.id, 'server_row_version', v_new_ver, 'post_flags', '[]'::jsonb);

  elsif v_kind = 'TASK_SET_PROGRESS' then
    select * into v_task from public.field_tasks where id = v_entity and organization_id = p_org for update;
    if not found or not exists (select 1 from public.task_assignments ta
                                 where ta.task_id = v_task.id and ta.employee_id = p_emp and ta.released_at is null) then
      raise exception using errcode = 'P0001', message = 'NOT_ASSIGNED';
    end if;
    update public.field_tasks
       set done_qty_milli = greatest(done_qty_milli, coalesce((v_pay ->> 'done_qty_milli')::bigint, done_qty_milli))
     where id = v_task.id
     returning row_version into v_new_ver;
    return jsonb_build_object('status', 'APPLIED', 'entity_id', v_task.id, 'server_row_version', v_new_ver, 'post_flags', '[]'::jsonb);

  elsif v_kind = 'SPEC_ALERT_ACK' then
    update public.spec_change_alerts
       set state = 'ACKNOWLEDGED',
           acknowledged_at = coalesce(acknowledged_at, now()),
           acknowledged_at_device = coalesce(acknowledged_at_device, p_eff)
     where id = v_entity and organization_id = p_org and target_employee_id = p_emp
     returning row_version into v_new_ver;
    if not found then
      raise exception using errcode = 'P0001', message = 'PERMISSION_DENIED';
    end if;
    return jsonb_build_object('status', 'APPLIED', 'entity_id', v_entity, 'server_row_version', v_new_ver, 'post_flags', '[]'::jsonb);

  elsif v_kind = 'TIME_ENTRY_SET' then
    if v_pay_project is null then
      raise exception using errcode = '42501', message = 'CrossTenantEntityForbidden: project_id is required';
    end if;
    v_dte_state := coalesce(v_pay ->> 'state', 'DRAFT');
    if v_dte_state not in ('DRAFT', 'SUBMITTED') then
      raise exception using errcode = 'P0001', message = 'INVALID_TIME_ENTRY_STATE: client may only submit DRAFT or SUBMITTED';
    end if;

    select * into v_existing_dte from public.daily_time_entries where id = v_entity for update;
    if found then
      if v_existing_dte.organization_id <> p_org or v_existing_dte.employee_id <> p_emp then
        raise exception using errcode = '42501',
          message = 'TIME_ENTRY_FROZEN_OR_FORBIDDEN: cross-tenant or other-employee time entry';
      elsif v_existing_dte.period_frozen or v_existing_dte.frozen_at is not null then
        raise exception using errcode = 'P0001',
          message = 'HistoricalFreezeError: TIME_ENTRY_FROZEN_OR_FORBIDDEN (period is frozen)';
      elsif v_existing_dte.state not in ('DRAFT', 'SUBMITTED') then
        raise exception using errcode = 'P0001',
          message = 'TIME_ENTRY_FROZEN_OR_FORBIDDEN: HistoricalFreezeError confirmed time entry is immutable';
      end if;
    end if;

    insert into public.daily_time_entries (
      id, organization_id, employee_id, work_date, project_id, task_id,
      worked_minutes, blocked_wait_minutes, state, entered_by, period_key
    ) values (
      v_entity, p_org, p_emp, (v_pay ->> 'work_date')::date, v_pay_project, v_pay_task,
      (v_pay ->> 'worked_minutes')::int, coalesce((v_pay ->> 'blocked_wait_minutes')::int, 0),
      v_dte_state, p_emp, v_pay ->> 'period_key'
    )
    on conflict (id) do update
       set worked_minutes = excluded.worked_minutes,
           blocked_wait_minutes = excluded.blocked_wait_minutes,
           state = excluded.state
     where public.daily_time_entries.organization_id = p_org
       and public.daily_time_entries.employee_id = p_emp
       and public.daily_time_entries.state in ('DRAFT', 'SUBMITTED')
       and not public.daily_time_entries.period_frozen
       and public.daily_time_entries.frozen_at is null
    returning row_version into v_new_ver;

    if not found then
      raise exception using errcode = 'P0001',
        message = 'TIME_ENTRY_FROZEN_OR_FORBIDDEN: conflict on frozen or unauthorized row';
    end if;
    return jsonb_build_object('status', 'APPLIED', 'entity_id', v_entity, 'server_row_version', v_new_ver, 'post_flags', '[]'::jsonb);

  elsif v_kind = 'MEDIA_REGISTER' then
    if v_pay_project is null then
      raise exception using errcode = '42501', message = 'CrossTenantEntityForbidden: project_id is required';
    end if;
    insert into public.task_media_assets (
      id, organization_id, project_id, task_id, subject_type, subject_id, checklist_item_id, client_media_id,
      captured_by, shift_id, purpose, media_type, capture_source, capture_freshness_status,
      width_px, height_px, resolution_label, size_bytes, sha256_checksum, captured_at_device,
      exif_datetime_original, exif_present,
      gps_captured, gps_lat_e7, gps_lon_e7, geofence_status
    ) values (
      v_entity, p_org, v_pay_project, v_pay_task,
      v_pay ->> 'subject_type', (v_pay ->> 'subject_id')::uuid, v_pay_ci, (v_pay ->> 'client_media_id')::uuid,
      p_emp, nullif(p_m ->> 'shift_id', '')::uuid, v_pay ->> 'purpose', v_pay ->> 'media_type',
      coalesce(v_pay ->> 'capture_source', 'NATIVE_OS_CAMERA'),
      coalesce((v_pay ->> 'capture_freshness_status')::public.capture_freshness_status, 'CAPTURE_FRESH_VERIFIED'),
      (v_pay ->> 'width_px')::int, (v_pay ->> 'height_px')::int, v_pay ->> 'resolution_label',
      (v_pay ->> 'size_bytes')::bigint, v_pay ->> 'sha256_checksum', p_eff,
      nullif(v_pay ->> 'exif_datetime_original', '')::timestamptz,
      coalesce((v_pay ->> 'exif_present')::boolean, (v_pay ->> 'exif_datetime_original') is not null),
      coalesce((v_pay ->> 'gps_captured')::boolean, false),
      (v_pay ->> 'gps_lat_e7')::int, (v_pay ->> 'gps_lon_e7')::int,
      coalesce(v_pay ->> 'geofence_status', 'NO_EXIF')
    ) returning row_version into v_new_ver;
    return jsonb_build_object('status', 'APPLIED', 'entity_id', v_entity, 'server_row_version', v_new_ver, 'post_flags', '["DEFERRED_MEDIA_PENDING"]'::jsonb);

  else
    raise exception using errcode = 'P0001', message = 'UNSUPPORTED_MUTATION_KIND';
  end if;
end $$;

-- @invariant [INV-02]
do $$
declare t text;
begin
  foreach t in array array[
    'field_runtime_settings','node2_snapshots','project_site_geofences','checklist_templates','checklist_template_items',
    'field_tasks','task_assignments','task_crew_splits','field_norm_values','task_checklist_runs','task_checklist_items',
    'milestone_run_tasks','task_media_assets','qa_verdicts','pre_existing_defects','voice_variation_orders',
    'blocked_events','spec_change_alerts','rework_orders','rework_advisor_panels','norm_benchmark_sessions',
    'builder_work_items','conduit_pull_items','daily_time_entries','offline_mutation_log',
    'task_handover_pacts','project_friction_events','claim_candidates']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;

  -- версия строки и updated_at на изменяемых таблицах
  foreach t in array array[
    'field_runtime_settings','project_site_geofences','checklist_templates','field_tasks','task_assignments',
    'task_crew_splits','field_norm_values','task_checklist_runs','task_checklist_items','task_media_assets',
    'pre_existing_defects','voice_variation_orders','blocked_events','spec_change_alerts','rework_orders',
    'norm_benchmark_sessions','builder_work_items','conduit_pull_items','daily_time_entries',
    'task_handover_pacts','project_friction_events','claim_candidates']
  loop
    execute format('create trigger trg_%s_row_version before update on public.%I
                    for each row execute function node2.tg_bump_row_version()', t, t);
  end loop;
end $$;

-- прямые записи офисных ролей (остальные записи — только через RPC SECURITY DEFINER)
grant insert, update on checklist_templates, checklist_template_items, rework_orders, project_site_geofences to authenticated;
grant insert on qa_verdicts, spec_change_alerts to authenticated;
grant update on field_runtime_settings to authenticated;

-- ===== field_tasks =====
create policy field_tasks_sel_eng on field_tasks for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy field_tasks_sel_own on field_tasks for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(id));

-- ===== task_assignments / task_crew_splits =====
create policy task_assignments_sel_eng on task_assignments for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_assignments_sel_own on task_assignments for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(task_id));
create policy task_crew_splits_sel_eng on task_crew_splits for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_crew_splits_sel_own on task_crew_splits for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(task_id));
create policy task_crew_splits_ins on task_crew_splits for insert to authenticated
  with check (
    (node2.row_ok(organization_id, 'field.lead.write') or node2.row_ok(organization_id, 'qa.dispatch.write'))
    and proposed_by = auth.uid()
  );
create trigger trg_00_task_crew_splits_tenant_fk before insert or update on public.task_crew_splits
  for each row execute function auth_guard.enforce_same_tenant_fk('task_id', 'field_tasks', 'employee_id', 'employees');

-- ===== field_norm_values: маскирование норм (WORKER_VIEW и SHADOW_RUN) =====
create policy field_norm_values_sel_eng on field_norm_values for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy field_norm_values_sel_own on field_norm_values for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and not node2.norms_masked(organization_id)
         and task_id is not null and node2.is_assigned(task_id)
         and exists (select 1 from field_tasks ft where ft.id = task_id and ft.norm_maturity_status = 'LIVE_VALIDATED'));

-- ===== шаблоны =====
create policy checklist_templates_sel on checklist_templates for select to authenticated
  using (node2.row_ok(organization_id, 'field.read') or
         (node2.row_ok(organization_id, 'field.read_own') and status = 'ACTIVE'));
create policy checklist_templates_ins on checklist_templates for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.template.write') and created_by = auth.uid());
create policy checklist_templates_upd on checklist_templates for update to authenticated
  using (node2.row_ok(organization_id, 'qa.template.write'))
  with check (node2.row_ok(organization_id, 'qa.template.write'));
create policy checklist_template_items_sel on checklist_template_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read') or node2.row_ok(organization_id, 'field.read_own'));
create policy checklist_template_items_ins on checklist_template_items for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.template.write'));
create policy checklist_template_items_upd on checklist_template_items for update to authenticated
  using (node2.row_ok(organization_id, 'qa.template.write'))
  with check (node2.row_ok(organization_id, 'qa.template.write'));
create policy checklist_templates_del on checklist_templates for delete to authenticated
  using (node2.row_ok(organization_id, 'qa.template.write'));
create policy checklist_template_items_del on checklist_template_items for delete to authenticated
  using (node2.row_ok(organization_id, 'qa.template.write'));

-- ===== запуски и пункты чек-листов =====
create policy task_checklist_runs_sel_eng on task_checklist_runs for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_checklist_runs_sel_own on task_checklist_runs for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and ((run_kind = 'DOD' and node2.is_assigned(task_id)) or (run_kind = 'MILESTONE' and node2.milestone_run_visible(id))));
create policy task_checklist_items_sel_eng on task_checklist_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_checklist_items_sel_own on task_checklist_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and exists (select 1 from task_checklist_runs r where r.id = run_id));   -- наследует видимость запуска (security_invoker)
create policy task_checklist_runs_ins on task_checklist_runs for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.milestone.write'));
create policy task_checklist_runs_upd on task_checklist_runs for update to authenticated
  using (node2.row_ok(organization_id, 'qa.milestone.write'))
  with check (node2.row_ok(organization_id, 'qa.milestone.write'));
create trigger trg_00_task_checklist_runs_tenant_fk before insert or update on public.task_checklist_runs
  for each row execute function auth_guard.enforce_same_tenant_fk('project_id', 'projects', 'template_id', 'checklist_templates', 'task_id', 'field_tasks');
create policy task_checklist_items_ins on task_checklist_items for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.milestone.write'));
create policy task_checklist_items_upd on task_checklist_items for update to authenticated
  using (node2.row_ok(organization_id, 'qa.milestone.write'))
  with check (node2.row_ok(organization_id, 'qa.milestone.write'));
create policy task_checklist_items_del on task_checklist_items for delete to authenticated
  using (node2.row_ok(organization_id, 'qa.milestone.write'));
create trigger trg_00_task_checklist_items_tenant_fk before insert or update on public.task_checklist_items
  for each row execute function auth_guard.enforce_same_tenant_fk('run_id', 'task_checklist_runs');
create policy milestone_run_tasks_sel_eng on milestone_run_tasks for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy milestone_run_tasks_sel_own on milestone_run_tasks for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(task_id));

-- ===== медиа =====
create policy task_media_assets_sel_eng on task_media_assets for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_media_assets_sel_own on task_media_assets for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and (captured_by = auth.uid() or (task_id is not null and node2.is_assigned(task_id))));
create policy task_media_assets_ins on task_media_assets for insert to authenticated
  with check (
    (node2.row_ok(organization_id, 'field.sync') or node2.row_ok(organization_id, 'qa.verdict.write'))
    and captured_by = auth.uid()
  );
create trigger trg_00_task_media_assets_tenant_fk before insert or update on public.task_media_assets
  for each row execute function auth_guard.enforce_same_tenant_fk('project_id', 'projects', 'task_id', 'field_tasks', 'checklist_item_id', 'task_checklist_items');

-- ===== вердикты QA =====
create policy qa_verdicts_sel_eng on qa_verdicts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy qa_verdicts_sel_own on qa_verdicts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(task_id));
create policy qa_verdicts_ins on qa_verdicts for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.verdict.write') and reviewer_employee_id = auth.uid());

-- ===== чужие дефекты, VO, блокировки =====
create policy pre_existing_defects_sel_eng on pre_existing_defects for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy pre_existing_defects_sel_own on pre_existing_defects for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and (reported_by = auth.uid() or (task_id is not null and node2.is_assigned(task_id))));
create policy voice_variation_orders_sel_eng on voice_variation_orders for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy voice_variation_orders_sel_own on voice_variation_orders for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and requested_by = auth.uid());
create policy blocked_events_sel_eng on blocked_events for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy blocked_events_sel_own on blocked_events for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_assigned(task_id));

-- ===== изменения ТЗ =====
create policy spec_change_alerts_sel_eng on spec_change_alerts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy spec_change_alerts_sel_own on spec_change_alerts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and target_employee_id = auth.uid());
create policy spec_change_alerts_ins on spec_change_alerts for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.spec_change.write') and issued_by = auth.uid() and state = 'ISSUED');

-- ===== переделки =====
create policy rework_orders_sel_eng on rework_orders for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy rework_orders_sel_own on rework_orders for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and (assignee_employee_id = auth.uid() or fault_employee_id = auth.uid()));
create policy rework_orders_ins on rework_orders for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.rework.write') and created_by = auth.uid());
create policy rework_orders_upd on rework_orders for update to authenticated
  using (node2.row_ok(organization_id, 'qa.rework.write'))
  with check (node2.row_ok(organization_id, 'qa.rework.write'));
create policy rework_advisor_panels_sel on rework_advisor_panels for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));                    -- только ENGINEERING_VIEW

-- ===== замеры норм, проёмы, pull-листы =====
create policy norm_benchmark_sessions_sel_eng on norm_benchmark_sessions for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy norm_benchmark_sessions_sel_own on norm_benchmark_sessions for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and employee_id = auth.uid());
create policy builder_work_items_sel_eng on builder_work_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy builder_work_items_sel_own on builder_work_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_on_project(project_id));
create policy conduit_pull_items_sel_eng on conduit_pull_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy conduit_pull_items_sel_own on conduit_pull_items for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and node2.is_on_project(project_id));

-- ===== табель =====
create policy daily_time_entries_sel_eng on daily_time_entries for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy daily_time_entries_sel_own on daily_time_entries for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and employee_id = auth.uid());
create policy daily_time_entries_ins_qa on daily_time_entries for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.verdict.write'));
create policy daily_time_entries_upd_qa on daily_time_entries for update to authenticated
  using (node2.row_ok(organization_id, 'qa.verdict.write'))
  with check (node2.row_ok(organization_id, 'qa.verdict.write'));

-- ===== журнал мутаций =====
create policy offline_mutation_log_sel_eng on offline_mutation_log for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy offline_mutation_log_sel_own on offline_mutation_log for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and employee_id = auth.uid());

-- ===== параметры, геозоны, слепки =====
create policy field_runtime_settings_sel on field_runtime_settings for select to authenticated
  using (node2.row_ok(organization_id, 'field.read') or node2.row_ok(organization_id, 'field.read_own'));
create policy field_runtime_settings_upd on field_runtime_settings for update to authenticated
  using (node2.row_ok(organization_id, 'rules.field_runtime.write'))
  with check (node2.row_ok(organization_id, 'rules.field_runtime.write'));
create policy project_site_geofences_sel on project_site_geofences for select to authenticated
  using (node2.row_ok(organization_id, 'field.read')
         or (node2.row_ok(organization_id, 'field.read_own') and node2.is_on_project(project_id)));
create policy project_site_geofences_ins on project_site_geofences for insert to authenticated
  with check (node2.row_ok(organization_id, 'qa.geofence.write') and set_by = auth.uid());
create policy project_site_geofences_upd on project_site_geofences for update to authenticated
  using (node2.row_ok(organization_id, 'qa.geofence.write'))
  with check (node2.row_ok(organization_id, 'qa.geofence.write'));
create policy node2_snapshots_sel on node2_snapshots for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));

-- ===== передача участков и двухступенчатый фильтр помех -> CLAIM_CANDIDATE =====
create policy task_handover_pacts_sel_eng on task_handover_pacts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy task_handover_pacts_sel_own on task_handover_pacts for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own')
         and (outgoing_employee_id = auth.uid() or incoming_employee_id = auth.uid() or node2.is_assigned(task_id)));
create policy project_friction_events_sel_eng on project_friction_events for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy project_friction_events_sel_own on project_friction_events for select to authenticated
  using (node2.row_ok(organization_id, 'field.read_own') and reported_by = auth.uid());
create policy claim_candidates_sel_eng on claim_candidates for select to authenticated
  using (node2.row_ok(organization_id, 'field.read'));
create policy claim_candidates_upd_dir on claim_candidates for update to authenticated
  using (node2.row_ok(organization_id, 'qa.dispatch.write'))
  with check (node2.row_ok(organization_id, 'qa.dispatch.write'));

-- @contract [CTR-04]
create or replace function node2.escrow_gate_status(p_task uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when t.milestone_template_key is null then 'NO_GATE'
    when exists (select 1 from public.rework_orders r where r.task_id = t.id and r.state <> 'CLOSED') then 'GATE_FAILED'
    when exists (select 1 from public.milestone_run_tasks m join public.task_checklist_runs r on r.id = m.run_id
                 where m.task_id = t.id and r.status = 'FAILED') then 'GATE_FAILED'
    when t.status in ('ACCEPTED','MILESTONE_CLEARED')
         and exists (select 1 from public.milestone_run_tasks m where m.task_id = t.id)
         and not exists (select 1 from public.milestone_run_tasks m join public.task_checklist_runs r on r.id = m.run_id
                         where m.task_id = t.id and r.status <> 'PASSED') then 'GATE_PASSED'
    else 'GATE_PENDING'
  end
  from public.field_tasks t
 where t.id = p_task
   and (
     (
       auth.role() = 'service_role'
       and pg_catalog.current_setting('role', true) is distinct from 'authenticated'
       and session_user <> 'authenticated'
     )
     or (
       auth_guard.session_is_live()
       and t.organization_id = auth_guard.current_org_id()
     )
   )
$$;

-- ===== WORKER_VIEW  (Apr, EM, E, AE) =====
create view worker_tasks_v with (security_invoker = true) as
select ft.id as task_id, ft.project_id, ft.task_key, ft.task_origin_kind, ft.stage, ft.floor_id, ft.room_id,
       ft.floor_label, ft.room_label, ft.catalog_ref, ft.opening_id, ft.qty_milli, ft.done_qty_milli,
       ft.status, ft.cancellation_status, ft.z_datum, ft.z_mm, ft.dod_template_key, ft.xray_ref,
       ft.is_indivisible_team_task, ft.has_sync_conflict, ft.submit_media_state, ft.row_version, ft.updated_at,
       nv.norm_minutes_tenths as planned_norm_minutes_tenths      -- NULL при mask_norms_in_field_app = TRUE
from field_tasks ft
left join field_norm_values nv on nv.subject_kind = 'TASK_SEEDED' and nv.subject_id = ft.id;

create view worker_checklist_v with (security_invoker = true) as
select i.id as item_id, i.run_id, r.run_kind, r.task_id, r.status as run_status, i.seq, i.item_key, i.subject_ref,
       i.text_ru, i.text_en, i.origin, i.min_photos, i.requires_video, i.requires_reading, i.reading_unit,
       i.reading_scale, i.is_blocking, i.state, i.reading_value_scaled, i.reading_verdict, i.row_version
from task_checklist_items i join task_checklist_runs r on r.id = i.run_id;

create view live_pull_list_v with (security_invoker = true) as
select p.id as conduit_pull_item_id, p.project_id, p.conduit_id, p.plan_node_id, p.layer, p.diameter_mm,
       p.wire_tag_code, p.wire_role, p.gauge_mm2_tenths, p.bs_color, p.owner_task_id, p.pull_status,
       p.pulled_at, p.verified_at, p.row_version
from conduit_pull_items p where p.stripped_at is null;

create view conduit_pull_summary_v with (security_invoker = true) as
select p.project_id, p.conduit_id,
       count(*) filter (where p.stripped_at is null and p.pull_status = 'PLANNED')  as planned_count,
       count(*) filter (where p.stripped_at is null and p.pull_status = 'PULLED')   as pulled_count,
       count(*) filter (where p.stripped_at is null and p.pull_status = 'VERIFIED') as verified_count,
       count(*) filter (where p.conductor_disposition = 'RETAINED_DEAD_ISOLATED')    as remains_in_place_count
from conduit_pull_items p group by p.project_id, p.conduit_id;

create view worker_alerts_v with (security_invoker = true) as
select a.id as alert_id, a.task_id, a.room_id, a.change_kind, a.before_text_ru, a.before_text_en,
       a.after_text_ru, a.after_text_en, a.source_ref, a.state, a.issued_at, a.delivered_at, a.acknowledged_at
from spec_change_alerts a;

create view worker_rework_v with (security_invoker = true) as          -- без нормы, без advisor_panel
select r.id as rework_id, r.task_id, r.queue, r.state, r.failed_checklist_item_key, r.defect_qty_milli,
       r.piece_minutes_eligible, r.cause_code, r.row_version
from rework_orders r;

-- ===== ENGINEERING_VIEW  (EE, SUPERVISOR, DIRECTOR; ноль *_cents) =====
create view engineering_tasks_v with (security_invoker = true) as
select ft.*, nv.norm_minutes_tenths as seeded_norm_minutes_tenths, node2.escrow_gate_status(ft.id) as escrow_gate_status
from field_tasks ft
left join field_norm_values nv on nv.subject_kind = 'TASK_SEEDED' and nv.subject_id = ft.id;

create view qa_queue_v with (security_invoker = true) as
select ft.id as task_id, ft.project_id, ft.task_key, ft.stage, ft.room_label, ft.status, ft.submitted_at,
       ft.is_point_of_no_return, ft.verification_sla_due_at, ft.submit_media_state,
       case when ft.verification_sla_due_at is null then 'ON_TIME'
            when now() >= ft.verification_sla_due_at then 'OVERDUE_ALERT'
            when now() >= ft.verification_sla_due_at - (ft.verification_sla_due_at - ft.submitted_at) / 4 then 'DUE_SOON'
            else 'ON_TIME' end as sla_state,                          -- только сигнал, статус задачи не меняется
       (select count(*) from task_media_assets m where m.task_id = ft.id
          and (m.geofence_status <> 'VERIFIED' or m.capture_freshness_status <> 'CAPTURE_FRESH_VERIFIED')) as media_flag_count
from field_tasks ft
where ft.status in ('SUBMITTED','NEED_INSPECTION')
  and (ft.is_point_of_no_return = true or ft.status = 'NEED_INSPECTION'); -- фокус удалённой очереди строго на точках невозврата

create view engineering_rework_panel_v with (security_invoker = true) as
select r.id as rework_id, r.task_id, r.queue, r.cause_code, r.fault_employee_id, r.assignee_employee_id,
       r.reassign_reason_code, r.failed_checklist_item_key, r.state, r.escaped_qa_defect,
       nv.norm_minutes_tenths as w_rework_minutes_tenths,
       (select p.panel from rework_advisor_panels p where p.rework_id = r.id order by p.generated_at desc limit 1) as advisor_panel
from rework_orders r
left join field_norm_values nv on nv.subject_kind = 'REWORK' and nv.subject_id = r.id;

create view norm_benchmark_comparison_v with (security_invoker = true) as
select s.id as session_id, s.task_id, s.employee_id, s.executed_qty_milli, s.measured_minutes_tenths,
       ((nv.norm_minutes_tenths::bigint * s.executed_qty_milli + ft.qty_milli / 2) / ft.qty_milli) as seeded_prorated_minutes_tenths,
       case when nv.norm_minutes_tenths = 0 then null else
         ((s.measured_minutes_tenths::bigint - ((nv.norm_minutes_tenths::bigint * s.executed_qty_milli + ft.qty_milli / 2) / ft.qty_milli))
          * 10000) / ((nv.norm_minutes_tenths::bigint * s.executed_qty_milli + ft.qty_milli / 2) / ft.qty_milli) end as delta_bps
from norm_benchmark_sessions s
join field_tasks ft on ft.id = s.task_id
join field_norm_values nv on nv.subject_kind = 'TASK_SEEDED' and nv.subject_id = ft.id
where s.state = 'VALIDATED';

create view node2_worked_hours_v with (security_invoker = true) as
select e.employee_id, e.work_date, e.period_key, sum(e.worked_minutes) as worked_minutes
from daily_time_entries e
where e.state = 'CONFIRMED' and not exists (select 1 from daily_time_entries c where c.corrects_entry_id = e.id)
group by e.employee_id, e.work_date, e.period_key;

grant select on worker_tasks_v, worker_checklist_v, live_pull_list_v, conduit_pull_summary_v, worker_alerts_v, worker_rework_v,
                engineering_tasks_v, qa_queue_v, engineering_rework_panel_v, norm_benchmark_comparison_v,
                node2_worked_hours_v to authenticated;

grant usage on schema node2 to authenticated;
grant execute on function node2.row_ok(uuid, text), node2.is_assigned(uuid), node2.is_on_project(uuid),
                          node2.norms_masked(uuid), node2.milestone_run_visible(uuid),
                          node2.escrow_gate_status(uuid) to authenticated;

-- @invariant [INV-02] [INV-03] [INV-06]  @contract [CTR-04] [CTR-05]
create or replace function public.rpc_v1_sync_field_mutations(p_envelope jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid := auth_guard.org_id();
  v_emp     uuid := auth.uid();
  v_cfg     public.field_runtime_settings;
  v_m       jsonb;
  v_cmid    uuid;
  v_hash    text;
  v_dup     public.offline_mutation_log;
  v_eff     timestamptz;
  v_off_ms  bigint;
  v_res     jsonb;
  v_results jsonb := '[]'::jsonb;
  v_by_id   jsonb := '{}'::jsonb;                    -- client_mutation_id -> статус внутри пакета
  v_dep     text;
  v_dep_st  text;
  v_conflict boolean := false;
  v_deferred jsonb := '[]'::jsonb;
begin
  if not auth_guard.session_is_live() then            -- 0-секундный kill-switch
    raise exception using errcode = 'DK401', message = 'SESSION_REVOKED';
  end if;
  if not auth_guard.has_perm('field.sync') then
    raise exception using errcode = '42501', message = 'PERMISSION_DENIED';
  end if;

  perform node2.validate_envelope(p_envelope, v_org, v_emp);     -- структура, batch <= 20, seq, employee_id = auth.uid()
  select * into v_cfg from public.field_runtime_settings where organization_id = v_org;

  if node2.semver_lt(p_envelope ->> 'client_app_version', v_cfg.min_client_version) then
    return jsonb_build_object('envelope_id', p_envelope ->> 'envelope_id', 'batch_status', 'UPGRADE_REQUIRED',
                              'min_client_version', v_cfg.min_client_version, 'server_time', now(),
                              'has_sync_conflict', false, 'results', '[]'::jsonb, 'deferred_media', '[]'::jsonb);
  end if;

  v_off_ms := (p_envelope #>> '{device_clock,server_clock_offset_ms}')::bigint;

  for v_m in select e.value from jsonb_array_elements(p_envelope -> 'batch') as e(value)
             order by (e.value ->> 'seq')::bigint
  loop
    v_cmid := (v_m ->> 'client_mutation_id')::uuid;
    v_hash := pg_catalog.encode(
      extensions.digest(pg_catalog.convert_to(node2.canonical_json(v_m -> 'payload'), 'UTF8'), 'sha256'),
      'hex'
    );
    v_eff  := (v_m ->> 'created_at_device')::timestamptz + v_off_ms * interval '1 millisecond';

    -- 1) идемпотентность
    select * into v_dup from public.offline_mutation_log where organization_id = v_org and client_mutation_id = v_cmid;
    if found then
      v_res := case when v_dup.payload_hash = v_hash
        then jsonb_build_object('client_mutation_id', v_cmid, 'status', 'ALREADY_APPLIED', 'original_status', v_dup.status,
               'entity_id', v_dup.entity_id, 'server_row_version', v_dup.applied_row_version,
               'reject_code', v_dup.reject_code, 'conflict', v_dup.conflict)
        else jsonb_build_object('client_mutation_id', v_cmid, 'status', 'REJECTED', 'reject_code', 'IDEMPOTENCY_PAYLOAD_MISMATCH')
      end;
      v_results := v_results || v_res;
      v_by_id := v_by_id || jsonb_build_object(v_cmid::text, v_res ->> 'status');
      continue;
    end if;

    -- 2) зависимости
    v_res := null;
    for v_dep in select jsonb_array_elements_text(coalesce(v_m -> 'depends_on', '[]'::jsonb)) loop
      v_dep_st := coalesce(v_by_id ->> v_dep,
                  (select l.status from public.offline_mutation_log l where l.organization_id = v_org and l.client_mutation_id = v_dep::uuid));
      if v_dep_st = 'REJECTED' then
        v_res := jsonb_build_object('status', 'REJECTED', 'reject_code', 'DEPENDENCY_REJECTED'); exit;
      elsif v_dep_st = 'CONFLICT_QUEUED' then
        v_res := jsonb_build_object('status', 'CONFLICT_QUEUED', 'conflict', jsonb_build_object('reason_code', 'DEPENDENCY_CONFLICT')); exit;
      end if;
    end loop;

    -- 3) применение в собственной субтранзакции (partial success)
    if v_res is null then
      begin
        perform pg_catalog.set_config('node2.effective_at', v_eff::text, true);
        v_res := node2.apply_mutation(v_org, v_emp, v_m, v_eff, v_cfg);   -- диспетчер по kind, см. §3.3
      exception when others then
        if sqlstate in ('40001','40P01','55P03','42703','42883','42P01')
           or pg_catalog.left(sqlstate, 2) in ('53','57','58','XX') then
          raise;
        end if;
        v_res := pg_catalog.jsonb_build_object(
          'status', 'REJECTED',
          'reject_code', node2.map_reject_code(sqlstate, sqlerrm)
        );
      end;
    end if;

    -- 4) журнал (append-only)
    insert into public.offline_mutation_log
      (organization_id, client_mutation_id, envelope_id, device_id, employee_id, seq, kind, entity_type, entity_id,
       base_row_version, payload, payload_hash, device_captured_at, occurred_at_effective, clock_skew_flag,
       status, applied_row_version, reject_code, conflict)
    values
      (v_org, v_cmid, (p_envelope ->> 'envelope_id')::uuid, (p_envelope ->> 'device_id')::uuid, v_emp,
       (v_m ->> 'seq')::bigint, v_m ->> 'kind', v_m ->> 'entity_type', (v_m ->> 'entity_id')::uuid,
       (v_m ->> 'base_row_version')::bigint, v_m -> 'payload', v_hash,
       (v_m ->> 'created_at_device')::timestamptz, v_eff,
       abs(extract(epoch from ((p_envelope #>> '{device_clock,sent_at_device}')::timestamptz
                               + v_off_ms * interval '1 millisecond' - now())) * 1000) > v_cfg.clock_skew_tolerance_ms,
       v_res ->> 'status', (v_res ->> 'server_row_version')::bigint, v_res ->> 'reject_code', v_res -> 'conflict');

    v_conflict := v_conflict or (v_res ->> 'status' = 'CONFLICT_QUEUED');
    if v_res -> 'post_flags' ? 'DEFERRED_MEDIA_PENDING' then
      v_deferred := v_deferred || coalesce(v_m -> 'media_refs', '[]'::jsonb);
    end if;
    v_results := v_results || (v_res || jsonb_build_object('client_mutation_id', v_cmid));
    v_by_id := v_by_id || jsonb_build_object(v_cmid::text, v_res ->> 'status');
  end loop;

  perform set_config('node2.effective_at', '', true);
  return jsonb_build_object('envelope_id', p_envelope ->> 'envelope_id', 'batch_status', 'PROCESSED',
                            'server_time', now(), 'min_client_version', v_cfg.min_client_version,
                            'has_sync_conflict', v_conflict, 'results', v_results, 'deferred_media', v_deferred);
end $$;

revoke all on function public.rpc_v1_sync_field_mutations(jsonb) from public, anon;
grant execute on function public.rpc_v1_sync_field_mutations(jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- BLOCK 5: Node 3 Remaining Ledger & Payroll Tables (18 Tables, Views, RLS)
-- -----------------------------------------------------------------------------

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
  raise exception 'HistoricalFreezeError: % is append-only; use a reversing entry', tg_table_name using errcode = 'P0001';
end $$;
create trigger trg_ledger_no_update before update or delete on ledger_transactions
  for each row execute function trg_ledger_append_only();

create or replace function public.fn_ledger_balance(p_org uuid, p_emp uuid, p_bucket public.ledger_bucket)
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

-- @invariant [INV-03] [INV-06]: полная заморозка закрытых payroll_runs, дочерних таблиц ФОТ, CLOSED/SETTLED бюджетов и авто-аудит решений (RT-S1-006 / RT-S1-021)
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
    raise exception 'HistoricalFreezeError: PAID payroll_runs % is immutable', old.id
      using errcode = 'P0001';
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
declare
  v_st public.payroll_status;
begin
  if tg_table_name = 'payroll_entries' then
    if tg_op = 'UPDATE' and new.payroll_run_id is distinct from old.payroll_run_id then
      raise exception 'HistoricalFreezeError: payroll_entries.payroll_run_id parent key is immutable'
        using errcode = 'P0001';
    end if;
    if tg_op in ('UPDATE', 'DELETE') then
      select status into v_st from public.payroll_runs where id = old.payroll_run_id;
      if v_st is null or v_st in ('LOCKED', 'PAID') then
        raise exception 'HistoricalFreezeError: payroll run is %', coalesce(v_st::text, 'MISSING')
          using errcode = 'P0001';
      end if;
    end if;
    if tg_op in ('INSERT', 'UPDATE') then
      select status into v_st from public.payroll_runs where id = new.payroll_run_id;
      if v_st is null or v_st in ('LOCKED', 'PAID') then
        raise exception 'HistoricalFreezeError: payroll run is %', coalesce(v_st::text, 'MISSING')
          using errcode = 'P0001';
      end if;
    end if;
  elsif tg_table_name = 'payroll_entry_tasks' then
    if tg_op = 'UPDATE' and new.payroll_entry_id is distinct from old.payroll_entry_id then
      raise exception 'HistoricalFreezeError: payroll_entry_tasks.payroll_entry_id parent key is immutable'
        using errcode = 'P0001';
    end if;
    if tg_op in ('UPDATE', 'DELETE') then
      select r.status into v_st
        from public.payroll_entries e
        join public.payroll_runs r on r.id = e.payroll_run_id
       where e.id = old.payroll_entry_id;
      if v_st is null or v_st in ('LOCKED', 'PAID') then
        raise exception 'HistoricalFreezeError: payroll run is %', coalesce(v_st::text, 'MISSING')
          using errcode = 'P0001';
      end if;
    end if;
    if tg_op in ('INSERT', 'UPDATE') then
      select r.status into v_st
        from public.payroll_entries e
        join public.payroll_runs r on r.id = e.payroll_run_id
       where e.id = new.payroll_entry_id;
      if v_st is null or v_st in ('LOCKED', 'PAID') then
        raise exception 'HistoricalFreezeError: payroll run is %', coalesce(v_st::text, 'MISSING')
          using errcode = 'P0001';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_payroll_entries_immutable before insert or update or delete on public.payroll_entries
  for each row execute function public.trg_payroll_locked_immutable();
create trigger trg_payroll_entry_tasks_immutable before insert or update or delete on public.payroll_entry_tasks
  for each row execute function public.trg_payroll_locked_immutable();

create or replace function public.fn_project_budgets_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'CLOSED' or old.eop_settlement_status = 'SETTLED' then
    raise exception 'HistoricalFreezeError: project_budgets % is frozen (status=%, eop=%)',
      old.id, old.status, old.eop_settlement_status
      using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_project_budgets_immutable before update or delete on public.project_budgets
  for each row execute function public.fn_project_budgets_immutable();

create or replace function public.fn_guard_budget_child() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_old_id uuid;
  v_new_id uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old_id := (pg_catalog.to_jsonb(old) ->> 'budget_id')::uuid;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new_id := (pg_catalog.to_jsonb(new) ->> 'budget_id')::uuid;
  end if;
  if tg_op = 'UPDATE' and v_new_id is distinct from v_old_id then
    raise exception 'HistoricalFreezeError: %.budget_id parent key is immutable', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_op in ('UPDATE', 'DELETE')
     and exists (
       select 1 from public.project_budgets b
        where b.id = v_old_id
          and (b.status = 'CLOSED' or b.eop_settlement_status = 'SETTLED')
     ) then
    raise exception 'HistoricalFreezeError: % belongs to a CLOSED or SETTLED project_budgets row', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and exists (
       select 1 from public.project_budgets b
        where b.id = v_new_id
          and (b.status = 'CLOSED' or b.eop_settlement_status = 'SETTLED')
     ) then
    raise exception 'HistoricalFreezeError: % belongs to a CLOSED or SETTLED project_budgets row', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_budget_pockets_frozen_parent before insert or update or delete on public.budget_pockets
  for each row execute function public.fn_guard_budget_child();
create trigger trg_budget_line_allocations_frozen_parent before insert or update or delete on public.budget_line_allocations
  for each row execute function public.fn_guard_budget_child();
create trigger trg_budget_transfers_frozen_parent before insert or update or delete on public.budget_transfers
  for each row execute function public.fn_guard_budget_child();

create or replace function public.fn_n3_log_approval_decision() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new_json jsonb := pg_catalog.to_jsonb(new);
  v_actor uuid;
  v_is_auth_client boolean := (
    auth.role() = 'authenticated'
    or coalesce(pg_catalog.current_setting('role', true), '') = 'authenticated'
  );
begin
  if new.status in ('APPROVED', 'REJECTED')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    v_actor := coalesce(nullif(v_new_json ->> 'decided_by', '')::uuid, auth.uid());
    if v_actor is null and not v_is_auth_client then
      select e.id into v_actor
        from public.employees e
       where e.organization_id = new.organization_id
         and e.role = 'DIRECTOR'
         and e.employment_status = 'ACTIVE'
       order by e.created_at asc
       limit 1;
    end if;
    if v_actor is null then
      raise exception 'ApprovalActorRequired: actor_id required for % decision', tg_table_name
        using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from public.employees e where e.id = v_actor and e.organization_id = new.organization_id
    ) then
      raise exception 'CrossTenantActorForbidden: actor_id % not in organization', v_actor
        using errcode = '42501';
    end if;
    insert into public.payroll_audit_log (
      organization_id, entity_type, entity_id, decision, actor_id, reason, decided_at
    ) values (
      new.organization_id,
      tg_table_name,
      new.id,
      new.status,
      v_actor,
      btrim(new.reason),
      coalesce(nullif(v_new_json ->> 'decided_at', '')::timestamptz, now())
    );
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['rework_cost_entries', 'itr_quality_bonuses', 'eop_bonus_runs', 'budget_transfers'] loop
    execute format(
      'create trigger trg_%s_audit_decision after insert or update on public.%I for each row execute function public.fn_n3_log_approval_decision()',
      t, t
    );
  end loop;
end $$;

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

-- -----------------------------------------------------------------------------
-- BLOCK 6: Node 4 Procurement & Accounting (18 Tables, 19 ENUMs, RPCs, RLS)
-- -----------------------------------------------------------------------------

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

-- @invariant [INV-03]  Историческая заморозка: общие функции
create or replace function public.n4_forbid_mutation() returns trigger language plpgsql as $$
begin raise exception 'HistoricalFreezeError (AppendOnlyError): % is append-only', tg_table_name using errcode = 'P0001'; end $$;

create or replace function public.n4_freeze_columns() returns trigger language plpgsql
set search_path = public, pg_temp as $$
declare v_mutable text[] := coalesce(string_to_array(tg_argv[0], ','), '{}');
begin
  if tg_op = 'DELETE' or (to_jsonb(old) - v_mutable) is distinct from (to_jsonb(new) - v_mutable) then
    raise exception 'HistoricalFreezeError: % row % is frozen', tg_table_name, old.id using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Строки-потомки редактируются только пока родитель в разрешённом статусе (argv: родитель, колонка FK, статусы; RT-S1-007)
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
      raise exception 'HistoricalFreezeError: billing_milestones parent key is immutable'
        using errcode = 'P0001';
    end if;
  end if;

  if tg_op in ('UPDATE', 'DELETE') then
    select status::text into v_plan_status from public.billing_plans where id = old.plan_id;
    if v_plan_status is distinct from 'ACTIVE' then
      raise exception 'HistoricalFreezeError: parent billing_plans is %', coalesce(v_plan_status, 'MISSING')
        using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.sales_invoices si
       where si.milestone_id = old.id
         and si.status not in ('DRAFT', 'DISCARDED')
    ) then
      if tg_op = 'DELETE'
         or old.status <> 'ELIGIBLE'
         or new.status <> 'INVOICED'
         or (pg_catalog.to_jsonb(new) - 'status' - 'row_version')
            is distinct from
            (pg_catalog.to_jsonb(old) - 'status' - 'row_version') then
        raise exception 'HistoricalFreezeError: billing_milestones % is linked to an ISSUED sales invoice', old.id
          using errcode = 'P0001';
      end if;
    end if;
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    select status::text into v_plan_status from public.billing_plans where id = new.plan_id;
    if v_plan_status is distinct from 'ACTIVE' then
      raise exception 'HistoricalFreezeError: parent billing_plans is %', coalesce(v_plan_status, 'MISSING')
        using errcode = 'P0001';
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
set search_path = '' as $$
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

-- Регистрация слепка: единственный путь записи в node4_snapshots; идемпотентна по (контракт, проект, период, payload_hash)
create or replace function public.rpc_n4_register_snapshot(
  p_contract text, p_direction public.n4_snapshot_direction, p_schema_version integer, p_rules_version uuid,
  p_project uuid, p_period text, p_source_id uuid, p_source_hash text, p_supersedes uuid, p_payload jsonb, p_payload_hash text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_org uuid := auth_guard.org_id();
  v_existing_id uuid;
  v_existing_hash text;
  v_nil constant uuid := '00000000-0000-0000-0000-000000000000'::uuid;
begin
  if not auth_guard.session_is_live() or v_org is null then
    raise exception 'SessionRevoked' using errcode = '42501';
  end if;
  if not ((p_contract = 'CTR-06' and p_direction = 'OUTBOUND' and auth_guard.has_perm('procurement.write'))
       or (p_contract = 'CTR-06' and p_direction = 'INBOUND' and auth_guard.has_perm('finance.payroll.read') and auth_guard.has_perm('finance.cybooks.write'))
       or (p_contract in ('CTR-03','CTR-04','CTR-05') and auth_guard.has_perm('finance.ar.write'))) then
    raise exception 'PermissionDenied: register % %', p_contract, p_direction using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.rules_versions rv
     where rv.id = p_rules_version and rv.organization_id = v_org
  ) then
    raise exception 'CrossTenantRulesForbidden: rules_version % not in organization', p_rules_version
      using errcode = '42501';
  end if;
  if p_project is not null and not exists (
    select 1 from public.projects p
     where p.id = p_project and p.organization_id = v_org
  ) then
    raise exception 'CrossTenantProjectForbidden: project % not in organization', p_project
      using errcode = '42501';
  end if;
  if p_supersedes is not null and not exists (
    select 1 from public.node4_snapshots s
     where s.id = p_supersedes and s.organization_id = v_org
  ) then
    raise exception 'CrossTenantSnapshotForbidden: supersedes snapshot % not in organization', p_supersedes
      using errcode = '42501';
  end if;

  select s.id, s.payload_hash
    into v_existing_id, v_existing_hash
    from public.node4_snapshots s
   where s.organization_id = v_org
     and s.contract_id = p_contract
     and s.direction = p_direction
     and coalesce(s.project_id, v_nil) = coalesce(p_project, v_nil)
     and coalesce(s.period_key, '') = coalesce(p_period, '')
   order by s.created_at desc, s.id desc
   limit 1;

  if v_existing_id is not null then
    if v_existing_hash = p_payload_hash then
      return v_existing_id;
    elsif p_supersedes is distinct from v_existing_id then
      raise exception 'SnapshotHashCollision: natural key (% / % / % / %) already registered with a different payload_hash',
        p_contract, p_direction, coalesce(p_project::text, '-'), coalesce(p_period, '-')
        using errcode = 'P0001';
    end if;
  end if;

  insert into public.node4_snapshots (organization_id, contract_id, direction, snapshot_schema_version, rules_version_id, project_id,
                                      period_key, source_snapshot_id, source_payload_hash, supersedes_snapshot_id, payload_hash, payload)
  values (v_org, p_contract, p_direction, p_schema_version, p_rules_version, p_project, p_period, p_source_id, p_source_hash,
          p_supersedes, p_payload_hash, p_payload)
  on conflict (
    organization_id,
    contract_id,
    direction,
    coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(period_key, ''),
    payload_hash
  ) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.node4_snapshots
     where organization_id = v_org and contract_id = p_contract and direction = p_direction and payload_hash = p_payload_hash
       and coalesce(project_id, v_nil) = coalesce(p_project, v_nil)
       and coalesce(period_key, '') = coalesce(p_period, '');
  end if;
  if v_id is null then
    raise exception 'SnapshotRegistrationFailed: unable to persist node4_snapshots' using errcode = 'P0001';
  end if;
  return v_id;
end $$;

-- Закрытие периода закупок: ALLOCATED -> POSTED после регистрации исходящего слепка CTR-06
create or replace function public.rpc_n4_post_purchase_period(p_period_key text, p_snapshot_id uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_n integer;
  v_org uuid := auth_guard.org_id();
begin
  if not auth_guard.session_is_live() or v_org is null then
    raise exception 'SessionRevoked' using errcode = '42501';
  end if;
  if not auth_guard.has_perm('procurement.write') then
    raise exception 'PermissionDenied: procurement.write required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.node4_snapshots s
     where s.id = p_snapshot_id
       and s.organization_id = v_org
       and s.contract_id = 'CTR-06'
       and s.direction = 'OUTBOUND'
       and s.period_key = p_period_key
  ) then
    raise exception 'PostingError: outbound CTR-06 snapshot for % not found', p_period_key using errcode = 'P0001';
  end if;
  update public.purchase_invoices
     set status = 'POSTED', posted_snapshot_id = p_snapshot_id
   where organization_id = v_org
     and period_key = p_period_key
     and status = 'ALLOCATED';
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Выпуск счёта: проверки НДС, порядок вех, сквозная нумерация, заморозка данных клиента
create or replace function public.rpc_n4_issue_sales_invoice(p_invoice_id uuid, p_reason text default null) returns text
language plpgsql set search_path = '' as $$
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

-- -----------------------------------------------------------------------------
-- BLOCK 7: Deferred Cross-Node FKs, Statement Append-Only Guards & Role Grants
-- -----------------------------------------------------------------------------
alter table public.attendance_shifts
  add constraint attendance_shifts_project_fk foreign key (project_id) references public.projects(id);
create trigger trg_00_attendance_shifts_tenant_fk before insert or update on public.attendance_shifts
  for each row execute function auth_guard.enforce_same_tenant_fk('project_id', 'projects');

-- Statement-level append-only freeze guards so UPDATE/DELETE under authenticated always raises HistoricalFreezeError
do $$
declare t text;
begin
  foreach t in array array[
    'catalog_price_audit_log','floor_calibrations','graph_solves','resource_claims','node1_snapshots',
    'node2_snapshots','qa_verdicts','rework_advisor_panels',
    'ledger_transactions','payroll_audit_log','node3_snapshots',
    'node4_snapshots','node4_audit_log','supplier_price_baselines','sales_invoice_payments',
    'employee_grade_history','stage_admission_rules','employer_burden_components','role_permissions',
    'instrument_calibrations','node5_snapshots','hr_audit_log'
  ] loop
    execute format(
      'create trigger trg_%s_stmt_immutable before update or delete on public.%I for each statement execute function public.fn_forbid_mutation()',
      t, t
    );
  end loop;
end $$;

-- Dynamic SECURITY DEFINER / owner-barrier view role assignment compatible with hosted Supabase (RT-S1-011)
do $$
declare
  v_definer_owner text;
  rec record;
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'app_rpc' and rolbypassrls)
     and (
       (select r.rolsuper from pg_catalog.pg_roles r where r.rolname = current_user)
       or pg_catalog.pg_has_role(current_user, 'app_rpc', 'SET')
     ) then
    v_definer_owner := 'app_rpc';
  elsif exists (select 1 from pg_catalog.pg_roles where rolname = current_user and rolbypassrls) then
    v_definer_owner := current_user;
  else
    raise exception 'DefinerOwnerMissingBypassRls: neither app_rpc nor current_user (%) holds BYPASSRLS',
      current_user using errcode = '42501';
  end if;

  execute pg_catalog.format(
    'grant usage on schema public, auth_guard, hr, engineering_view, client_view, node2, extensions to %I',
    v_definer_owner
  );
  execute pg_catalog.format(
    'grant select, insert, update, delete on all tables in schema public to %I',
    v_definer_owner
  );
  execute pg_catalog.format(
    'grant select on all tables in schema engineering_view, client_view to %I',
    v_definer_owner
  );
  execute pg_catalog.format(
    'grant execute on all functions in schema public, auth_guard, hr, node2, extensions to %I',
    v_definer_owner
  );

  if pg_catalog.to_regnamespace('auth') is not null then
    execute pg_catalog.format('grant usage on schema auth to %I', v_definer_owner);
    execute pg_catalog.format('grant execute on all functions in schema auth to %I', v_definer_owner);
    if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
      execute 'grant usage on schema auth to authenticated';
      execute 'grant execute on all functions in schema auth to authenticated';
    end if;
    if exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
      execute 'grant usage on schema auth to service_role';
      execute 'grant execute on all functions in schema auth to service_role';
    end if;
  end if;

  for rec in
    select p.oid::pg_catalog.regprocedure as sig
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where p.prosecdef
       and n.nspname in ('public', 'auth_guard', 'hr', 'node2')
  loop
    execute pg_catalog.format('alter function %s owner to %I', rec.sig, v_definer_owner);
  end loop;

  foreach v_definer_owner in array array[v_definer_owner] loop
    execute pg_catalog.format('alter view public.v_workforce_snapshot_engineering owner to %I', v_definer_owner);
    execute pg_catalog.format('alter view public.payslip_self owner to %I', v_definer_owner);
    execute pg_catalog.format('alter view public.rework_advisor_ranks owner to %I', v_definer_owner);
  end loop;
end $$;

-- Role Privilege Lockdown: views strictly read-only, PUBLIC/anon/authenticated function ACL whitelisted (RT-S1-002 / RT-S1-003)
do $$
declare
  rec record;
  v_has_anon boolean := exists (select 1 from pg_catalog.pg_roles where rolname = 'anon');
  v_has_auth boolean := exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated');
  v_has_svc  boolean := exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role');
begin
  execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on tables from public';
  execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on functions from public';
  execute 'revoke all on all functions in schema public, auth_guard, hr, node2, extensions from public';

  if v_has_anon then
    execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on tables from anon';
    execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on functions from anon';
    execute 'revoke all on all tables in schema public, engineering_view, client_view from anon';
    execute 'revoke all on all functions in schema public, auth_guard, hr, node2, extensions from anon';
  end if;

  if v_has_auth then
    execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on tables from authenticated';
    execute 'alter default privileges in schema public, auth_guard, hr, engineering_view, client_view, node2, extensions revoke all on functions from authenticated';
    execute 'revoke all on all functions in schema public, auth_guard, hr, node2, extensions from authenticated';
    execute 'grant usage on schema public, auth_guard, hr, engineering_view, client_view, node2, extensions to authenticated';
  end if;

  -- Base tables (relkind = 'r'): grant DML only to authenticated (excluding rework_advisor_scores [INV-04])
  for rec in
    select c.relname
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute pg_catalog.format('revoke all on table public.%I from public', rec.relname);
    if v_has_anon then
      execute pg_catalog.format('revoke all on table public.%I from anon', rec.relname);
    end if;
    if v_has_auth then
      execute pg_catalog.format('revoke all on table public.%I from authenticated', rec.relname);
      if rec.relname <> 'rework_advisor_scores' then
        execute pg_catalog.format(
          'grant select, insert, update, delete on table public.%I to authenticated',
          rec.relname
        );
      end if;
    end if;
  end loop;

  -- Views (relkind = 'v'): revoke all DML/TRUNCATE from PUBLIC, anon, authenticated; grant SELECT only to authenticated
  for rec in
    select n.nspname, c.relname
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'engineering_view', 'client_view')
       and c.relkind = 'v'
  loop
    execute pg_catalog.format(
      'revoke insert, update, delete, truncate on table %I.%I from public',
      rec.nspname, rec.relname
    );
    execute pg_catalog.format('revoke all on table %I.%I from public', rec.nspname, rec.relname);
    if v_has_anon then
      execute pg_catalog.format('revoke all on table %I.%I from anon', rec.nspname, rec.relname);
    end if;
    if v_has_auth then
      execute pg_catalog.format('revoke all on table %I.%I from authenticated', rec.nspname, rec.relname);
      execute pg_catalog.format('grant select on table %I.%I to authenticated', rec.nspname, rec.relname);
    end if;
  end loop;

  -- Strict EXECUTE whitelist for authenticated (internal helpers remain owner / service_role only)
  if v_has_auth then
    execute 'grant execute on function
      public.gen_uuid_v7(),
      public.fn_alerts_have_blocking(jsonb),
      public.fn_backboxes_valid(jsonb),
      public.fn_budget_balanced(uuid),
      public.n4_round_div_half_away(bigint, bigint),
      public.n4_transition_allowed(text, text, text),
      auth_guard.session_is_live(),
      auth_guard.field_session_mode(),
      auth_guard.current_org_id(),
      auth_guard.org_id(),
      auth_guard.is_on_shift(uuid, timestamptz),
      auth_guard.my_role(),
      auth_guard.has_perm(text),
      hr.today(),
      hr.strip_comp(jsonb),
      hr.employer_burden_bps(uuid),
      hr.instrument_is_selectable(uuid, date),
      hr.check_stage_admission(uuid, public.installation_stage, uuid, public.norm_maturity_status),
      hr.record_stage_admission_override(uuid, public.installation_stage, uuid, text),
      hr.revoke_access(uuid, text, boolean, boolean),
      hr.change_role(uuid, public.employee_role, public.grade_change_kind, text, uuid),
      hr.reinstate_employee(uuid, text),
      node2.row_ok(uuid, text),
      node2.is_assigned(uuid),
      node2.is_on_project(uuid),
      node2.norms_masked(uuid),
      node2.milestone_run_visible(uuid),
      node2.escrow_gate_status(uuid),
      public.rpc_n1_apply_line_override_and_optional_master(uuid, text, bigint, integer, bigint, boolean, boolean, text),
      public.rpc_n1_promote_manual_line_to_catalog(text, text, public.cost_class, public.installation_stage, public.catalog_uom, bigint, bigint, integer, boolean, text, text, uuid, text),
      public.rpc_v1_sync_field_mutations(jsonb),
      public.fn_rework_economics(uuid),
      public.rpc_n4_register_snapshot(text, public.n4_snapshot_direction, integer, uuid, uuid, text, uuid, text, uuid, jsonb, text),
      public.rpc_n4_post_purchase_period(text, uuid),
      public.rpc_n4_issue_sales_invoice(uuid, text)
    to authenticated';
  end if;

  if v_has_svc then
    execute 'grant usage on schema public, auth_guard, hr, engineering_view, client_view, node2, extensions to service_role';
    execute 'grant all privileges on all tables in schema public, engineering_view, client_view to service_role';
    execute 'grant execute on all functions in schema public, auth_guard, hr, node2, extensions to service_role';
  end if;
end $$;

