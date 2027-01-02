-- =============================================================================
-- DOS:CGM Test-Only Auth & Crypto Shim for @electric-sql/pglite (PostgreSQL 16)
-- DO NOT run in production Supabase (Supabase provides native auth.* & pgcrypto).
-- =============================================================================

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin nosuperuser nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin nosuperuser nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin nosuperuser bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'app_rpc') then
    create role app_rpc nologin nosuperuser bypassrls;
  end if;
end $$;

create schema if not exists auth;
create schema if not exists extensions;

create table if not exists auth.users (
  id uuid primary key,
  email text unique,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function auth.jwt() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

create or replace function auth.role() returns text
language sql stable as $$
  select coalesce(nullif(auth.jwt() ->> 'role', ''), current_user)
$$;

-- Pure PG16 digest(bytea, text) shim delegating to built-in pg_catalog.sha256/sha384/sha512
create or replace function extensions.digest(data bytea, algo text) returns bytea
language sql immutable parallel safe as $$
  select case lower(algo)
    when 'sha256' then pg_catalog.sha256(data)
    when 'sha224' then pg_catalog.sha224(data)
    when 'sha384' then pg_catalog.sha384(data)
    when 'sha512' then pg_catalog.sha512(data)
    else pg_catalog.sha256(data)
  end
$$;

grant usage on schema auth, extensions to anon, authenticated, service_role, app_rpc;
grant select on auth.users to service_role, app_rpc;
grant execute on function auth.jwt(), auth.uid(), auth.role() to anon, authenticated, service_role, app_rpc;
grant execute on function extensions.digest(bytea, text) to anon, authenticated, service_role, app_rpc;

-- Emulate hosted Supabase default privileges on public schema so 0001 must explicitly revoke & lockdown ACLs (RT-S1-003 / RT-S1-033)
do $$ begin
  execute format('grant temporary on database %I to authenticated', current_database());
end $$;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
