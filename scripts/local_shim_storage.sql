-- ============================================================================
-- LOCAL DEVELOPMENT / CI SHIM ONLY — see local_shim_auth.sql header.
-- Supabase Storage already provides a real `storage` schema (buckets,
-- objects, storage.foldername()). This stub exists only so
-- supabase/migrations/0016_storage.sql's RLS policies can be created and
-- exercised against a plain local PostgreSQL instance.
-- ============================================================================

create schema if not exists storage;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create or replace function storage.foldername(name text) returns text[]
language sql immutable as $$
  select string_to_array(name, '/');
$$;
