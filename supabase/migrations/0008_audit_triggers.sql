-- ============================================================================
-- 0008_audit_triggers.sql
-- Generic audit trail: every INSERT/UPDATE/DELETE on an important table
-- writes one row to audit_logs with the actor, a JSONB diff, and a
-- timestamp. Actions that need a human-entered reason (reopen, reverse,
-- override) are additionally logged explicitly, with that reason, by the
-- functions in 0009-0012 — this trigger is the safety net that guarantees
-- nothing slips through uncaptured even if a future code path forgets to.
-- ============================================================================

create or replace function fn_audit_row() returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_org uuid;
  v_action text;
  v_record_id uuid;
begin
  -- Extracted via jsonb rather than NEW.id/OLD.id so this one function
  -- works for the one table whose primary key isn't called "id"
  -- (company_settings, keyed on organization_id).
  if tg_op = 'INSERT' then
    v_action := 'create';
    v_org := new.organization_id;
    v_record_id := coalesce((to_jsonb(new)->>'id')::uuid, new.organization_id);
  elsif tg_op = 'UPDATE' then
    v_action := 'update';
    v_org := new.organization_id;
    v_record_id := coalesce((to_jsonb(new)->>'id')::uuid, new.organization_id);
  else
    v_action := 'delete';
    v_org := old.organization_id;
    v_record_id := coalesce((to_jsonb(old)->>'id')::uuid, old.organization_id);
  end if;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, old_values, new_values)
  values (
    v_org,
    auth.uid(),
    v_action,
    tg_table_name,
    v_record_id,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
  audited_tables text[] := array[
    'customers','customer_contacts','leads','projects','project_milestones',
    'project_funding_allocations','employees','project_assignments','attendance',
    'payroll_periods','payroll_entries','payroll_adjustments','employee_advances',
    'expenses','recurring_expense_templates','financial_accounts','account_transactions',
    'vendors','purchase_orders','inventory_items','inventory_movements','maintenance_records',
    'quotations','invoices','payments','customer_advances','advance_applications','credit_notes',
    'documents','company_settings','profiles'
  ];
begin
  foreach t in array audited_tables loop
    execute format(
      'create trigger trg_audit_%1$s after insert or update or delete on %1$s
       for each row execute function fn_audit_row();',
      t
    );
  end loop;
end
$$;
