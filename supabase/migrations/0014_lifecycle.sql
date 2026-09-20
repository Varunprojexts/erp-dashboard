-- ============================================================================
-- 0014_lifecycle.sql
-- Generic archive/restore for the tables that must never be hard-deleted
-- through the app (spec: "Use soft deletion or archival for important
-- business records"). Only tables that actually have an archived_at column
-- are allowed here — the allowlist doubles as a safety check against SQL
-- injection via a dynamic table name.
-- ============================================================================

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
  if not (p_table_name = any(v_allowed)) then
    raise exception 'Archiving is not supported for table %', p_table_name;
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'A reason is required to archive a record.';
  end if;

  execute format('update %I set archived_at = now() where id = $1', p_table_name) using p_record_id;
  execute format('select organization_id from %I where id = $1', p_table_name) into v_org using p_record_id;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'archive', p_table_name, p_record_id, p_reason);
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
  if not (p_table_name = any(v_allowed)) then
    raise exception 'Restoring is not supported for table %', p_table_name;
  end if;

  execute format('update %I set archived_at = null where id = $1', p_table_name) using p_record_id;
  execute format('select organization_id from %I where id = $1', p_table_name) into v_org using p_record_id;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'restore', p_table_name, p_record_id, p_reason);
end;
$$;

-- Records a login timestamp; called from the client right after a
-- successful Supabase Auth sign-in.
create or replace function fn_record_login(p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  update profiles set last_login_at = now() where id = p_user_id returning organization_id into v_org;
  insert into audit_logs (organization_id, actor_id, action, table_name, record_id)
  values (v_org, p_user_id, 'login', 'profiles', p_user_id);
end;
$$;

-- Records a data export for the audit trail (spec: action "export").
create or replace function fn_record_export(p_organization_id uuid, p_table_name text, p_reason text, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_logs (organization_id, actor_id, action, table_name, reason)
  values (p_organization_id, p_actor, 'export', p_table_name, p_reason);
end;
$$;
