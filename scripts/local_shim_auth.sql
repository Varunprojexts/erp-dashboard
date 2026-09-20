-- ============================================================================
-- LOCAL DEVELOPMENT / CI SHIM ONLY.
-- Do NOT run this against a real Supabase project — Supabase already
-- provides a real `auth` schema (auth.users, auth.uid(), etc.) managed by
-- Supabase Auth. This file exists purely so the migrations in
-- supabase/migrations/*.sql (which assume `auth.users` exists, exactly as
-- it does on Supabase) can be executed and verified against a plain local
-- PostgreSQL instance during development.
-- ============================================================================

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  encrypted_password text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Mimics Supabase's auth.uid(), which normally reads the JWT claim of the
-- authenticated request. Locally we drive it from a session variable so
-- test scripts can "log in as" a given user with:
--   select set_config('request.jwt.claim.sub', '<uuid>', false);
create or replace function auth.uid() returns uuid
language sql stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.role() returns text
language sql stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon');
$$;

-- Supabase exposes an `authenticated` and `anon` role; RLS policies in our
-- migrations reference `authenticated`. Create them locally if missing.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$$;
