-- ============================================================================
-- 0020_security_and_permissions.sql
-- Closes data-access holes and unblocks actions that failed for every
-- signed-in user. Safe to run more than once.
--
-- Unblocks:
--   * Issuing invoices/credit notes and sending quotations/purchase orders.
--     fn_next_document_number ran with the caller's rights, but 0017 revokes
--     writes on document_number_sequences from callers.
--   * Cancelling invoices/credit notes, rejecting/reversing expenses,
--     reopening attendance, assignment conflict overrides, and marking stock
--     damaged/lost/etc. All write a reason to audit_logs, which had no
--     INSERT policy.
--
-- Closes:
--   * fn_* functions were executable by anon (Postgres grants EXECUTE to
--     PUBLIC by default), including SECURITY DEFINER ones that bypass RLS.
--   * SECURITY DEFINER functions did not check the caller's organization.
--   * Any new auth user, including a self-service sign-up, became an admin.
--   * Deactivated users (profiles.is_active = false) kept full access.
--
-- Any later migration that adds a function must also revoke EXECUTE from
-- public and anon, as the loop at the bottom of this file does.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Deactivated users resolve to no organization, so every RLS policy (tables
-- and Storage) denies them immediately, even with a live session.
-- ----------------------------------------------------------------------------
create or replace function fn_current_org() returns uuid
language sql stable security definer set search_path = public
as $$ select organization_id from profiles where id = auth.uid() and is_active $$;

create or replace function fn_current_role() returns text
language sql stable security definer set search_path = public
as $$ select role from profiles where id = auth.uid() and is_active $$;

-- Guard for SECURITY DEFINER functions, which bypass RLS. auth.uid() is null
-- only for trusted callers (service role, SQL editor, seed.sql): anon cannot
-- execute any fn_* function after this migration.
create or replace function fn_assert_org_access(p_organization_id uuid) returns void
language plpgsql stable security definer set search_path = public
as $$
begin
  if auth.uid() is not null and p_organization_id is distinct from fn_current_org() then
    raise exception 'Record not found, or you do not have access to it.';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- New auth users no longer get a profile automatically. The only exception
-- is the very first user of a new installation. Everyone else is added from
-- Settings > Users, where createUser() writes the profile itself. Without a
-- profile a login can read and write nothing. User metadata is deliberately
-- not trusted: whoever signs up chooses it.
-- ----------------------------------------------------------------------------
create or replace function fn_handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles) then
    return new;
  end if;

  insert into profiles (id, organization_id, display_name, email, role)
  select new.id, o.id,
         coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
         new.email, 'admin'
  from organizations o
  order by o.created_at
  limit 1
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Document numbering: same behaviour as 0009, now running as the table owner.
-- ----------------------------------------------------------------------------
create or replace function fn_next_document_number(
  p_organization_id uuid,
  p_doc_type text,
  p_prefix text,
  p_financial_year text default ''
) returns text
language plpgsql
security definer set search_path = public
as $$
declare
  v_next int;
begin
  perform fn_assert_org_access(p_organization_id);

  insert into document_number_sequences (organization_id, doc_type, financial_year, prefix, last_number)
  values (p_organization_id, p_doc_type, p_financial_year, p_prefix, 0)
  on conflict (organization_id, doc_type, financial_year) do nothing;

  update document_number_sequences
     set last_number = last_number + 1
   where organization_id = p_organization_id
     and doc_type = p_doc_type
     and financial_year = p_financial_year
   returning last_number into v_next;

  if p_financial_year = '' then
    return format('%s-%s', p_prefix, lpad(v_next::text, 4, '0'));
  end if;
  return format('%s/%s/%s', p_prefix, p_financial_year, lpad(v_next::text, 4, '0'));
end;
$$;

-- ----------------------------------------------------------------------------
-- Audit log: business functions may add reason entries, but only for the
-- caller's own organization, under the caller's own name, stamped now, and
-- only for the actions those functions use. Still no update or delete.
-- ----------------------------------------------------------------------------
drop policy if exists audit_logs_insert on audit_logs;
create policy audit_logs_insert on audit_logs for insert to authenticated
  with check (
    organization_id = fn_current_org()
    and actor_id = auth.uid()
    and action in ('update', 'reopen', 'reverse')
    and created_at = now()
  );

-- ----------------------------------------------------------------------------
-- Lifecycle functions from 0014, now checking organization. The recorded
-- actor is the signed-in user, not whatever the caller passes in.
-- ----------------------------------------------------------------------------
create or replace function fn_archive_record(p_table_name text, p_record_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_allowed text[] := array[
    'customers','leads','projects','employees','quotations','invoices','payments',
    'customer_advances','vendors','purchase_orders','inventory_items','documents',
    'expense_categories'
  ];
  v_org uuid;
begin
  if p_table_name is null or not (p_table_name = any(v_allowed)) then
    raise exception 'Archiving is not supported for table %', p_table_name;
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'A reason is required to archive a record.';
  end if;

  execute format('select organization_id from %I where id = $1', p_table_name) into v_org using p_record_id;
  if v_org is null then raise exception 'Record not found, or you do not have access to it.'; end if;
  perform fn_assert_org_access(v_org);

  execute format('update %I set archived_at = now() where id = $1', p_table_name) using p_record_id;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, coalesce(auth.uid(), p_actor), 'archive', p_table_name, p_record_id, p_reason);
end;
$$;

create or replace function fn_restore_record(p_table_name text, p_record_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_allowed text[] := array[
    'customers','leads','projects','employees','quotations','invoices','payments',
    'customer_advances','vendors','purchase_orders','inventory_items','documents',
    'expense_categories'
  ];
  v_org uuid;
begin
  if p_table_name is null or not (p_table_name = any(v_allowed)) then
    raise exception 'Restoring is not supported for table %', p_table_name;
  end if;

  execute format('select organization_id from %I where id = $1', p_table_name) into v_org using p_record_id;
  if v_org is null then raise exception 'Record not found, or you do not have access to it.'; end if;
  perform fn_assert_org_access(v_org);

  execute format('update %I set archived_at = null where id = $1', p_table_name) using p_record_id;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, coalesce(auth.uid(), p_actor), 'restore', p_table_name, p_record_id, p_reason);
end;
$$;

create or replace function fn_record_login(p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  if auth.uid() is not null and p_user_id is distinct from auth.uid() then
    raise exception 'A login can only be recorded for the signed-in user.';
  end if;

  update profiles set last_login_at = now() where id = p_user_id and is_active returning organization_id into v_org;
  if v_org is null then return; end if;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id)
  values (v_org, p_user_id, 'login', 'profiles', p_user_id);
end;
$$;

create or replace function fn_record_export(p_organization_id uuid, p_table_name text, p_reason text, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform fn_assert_org_access(p_organization_id);
  insert into audit_logs (organization_id, actor_id, action, table_name, reason)
  values (p_organization_id, coalesce(auth.uid(), p_actor), 'export', p_table_name, p_reason);
end;
$$;

-- Notification scan: the 0018 body is kept as is under a new name that
-- clients cannot call, behind a wrapper that checks the organization.
do $$
begin
  if to_regprocedure('public.fn_refresh_notifications_unchecked(uuid)') is null then
    alter function public.fn_refresh_notifications(uuid) rename to fn_refresh_notifications_unchecked;
  end if;
end
$$;

create or replace function fn_refresh_notifications(p_organization_id uuid) returns int
language plpgsql security definer set search_path = public as $$
begin
  perform fn_assert_org_access(p_organization_id);
  return fn_refresh_notifications_unchecked(p_organization_id);
end;
$$;

-- ----------------------------------------------------------------------------
-- Function permissions: signed-in users and the service role only. Limited
-- to this app's fn_* functions so extension functions are left alone.
-- ----------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'fn\_%'
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end
$$;

revoke execute on function fn_refresh_notifications_unchecked(uuid) from authenticated;
