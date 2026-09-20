-- ============================================================================
-- 0015_rls.sql
-- Row-level security. Every table is scoped to the caller's organization
-- via fn_current_org(). No table has a DELETE policy except the short,
-- explicit allowlist at the bottom (draft/planning records only) — this is
-- the "no important record can be hard-deleted through ordinary UI
-- actions" guarantee from spec sections 4 and 17, enforced by the
-- database, not just app code. 0017_grants.sql revokes DELETE at the grant
-- level too, as a second line of defense.
-- ============================================================================

create or replace function fn_current_org() returns uuid
language sql stable security definer set search_path = public
as $$ select organization_id from profiles where id = auth.uid() $$;

create or replace function fn_current_role() returns text
language sql stable security definer set search_path = public
as $$ select role from profiles where id = auth.uid() $$;

-- Auto-create a profile row when a new Supabase Auth user is created. The
-- organization_id is read from the invite's user metadata (set by whoever
-- provisions the account) so a brand-new user lands in the right org.
create or replace function fn_handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, organization_id, display_name, email, role)
  values (
    new.id,
    coalesce((new.raw_user_meta_data->>'organization_id')::uuid, (select id from organizations order by created_at limit 1)),
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    new.email,
    'admin'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger trg_on_auth_user_created after insert on auth.users
  for each row execute function fn_handle_new_auth_user();

do $$
declare
  t text;
  standard_tables text[] := array[
    'customers','customer_contacts','leads','sales_activities','projects',
    'project_staffing_requirements','project_milestones','project_progress_updates',
    'project_funding_allocations','quotations','quotation_items','invoices','invoice_items',
    'customer_advances','advance_applications','payments','payment_allocations',
    'credit_notes','credit_note_items','employees','employee_wage_history','employee_skills',
    'project_assignments','assignment_history','attendance','payroll_periods','payroll_entries',
    'payroll_entry_project_allocations','payroll_adjustments','employee_advances',
    'employee_advance_repayments','expense_categories','expenses','recurring_expense_templates',
    'financial_accounts','account_transactions','vendors','purchase_orders','purchase_order_items',
    'purchase_receipts','purchase_receipt_items','inventory_items','inventory_movements',
    'maintenance_records','tasks','document_number_sequences'
  ];
begin
  foreach t in array standard_tables loop
    execute format('alter table %I enable row level security;', t);
    execute format('create policy %1$s_select on %1$I for select to authenticated using (organization_id = fn_current_org());', t);
    execute format('create policy %1$s_insert on %1$I for insert to authenticated with check (organization_id = fn_current_org());', t);
    execute format('create policy %1$s_update on %1$I for update to authenticated using (organization_id = fn_current_org()) with check (organization_id = fn_current_org());', t);
  end loop;
end
$$;

-- ---- Specials ----

alter table organizations enable row level security;
create policy organizations_select on organizations for select to authenticated using (id = fn_current_org());

alter table profiles enable row level security;
create policy profiles_select on profiles for select to authenticated using (organization_id = fn_current_org());
create policy profiles_update on profiles for update to authenticated using (organization_id = fn_current_org()) with check (organization_id = fn_current_org());

alter table company_settings enable row level security;
create policy company_settings_select on company_settings for select to authenticated using (organization_id = fn_current_org());
create policy company_settings_update on company_settings for update to authenticated using (organization_id = fn_current_org()) with check (organization_id = fn_current_org());

alter table documents enable row level security;
create policy documents_select on documents for select to authenticated using (organization_id = fn_current_org());
create policy documents_insert on documents for insert to authenticated with check (organization_id = fn_current_org());
create policy documents_update on documents for update to authenticated using (organization_id = fn_current_org()) with check (organization_id = fn_current_org());

alter table notifications enable row level security;
create policy notifications_select on notifications for select to authenticated
  using (organization_id = fn_current_org() and (user_id is null or user_id = auth.uid()));
create policy notifications_insert on notifications for insert to authenticated with check (organization_id = fn_current_org());
create policy notifications_update on notifications for update to authenticated
  using (organization_id = fn_current_org() and (user_id is null or user_id = auth.uid()))
  with check (organization_id = fn_current_org());

-- audit_logs: select only. No update/insert/delete policy at all (rows are
-- written exclusively by SECURITY DEFINER trigger/functions, which run as
-- the table owner and therefore bypass RLS) — the log cannot be edited or
-- deleted through the API in any circumstance.
alter table audit_logs enable row level security;
create policy audit_logs_select on audit_logs for select to authenticated using (organization_id = fn_current_org());

-- ----------------------------------------------------------------------------
-- The narrow, explicit DELETE allowlist: draft/planning records only, never
-- an issued commercial document or anything with money already moved
-- against it. Item-level tables are further guarded by a WHERE clause that
-- checks the parent document is still in Draft.
-- ----------------------------------------------------------------------------
create policy customer_contacts_delete on customer_contacts for delete to authenticated using (organization_id = fn_current_org());
create policy sales_activities_delete on sales_activities for delete to authenticated using (organization_id = fn_current_org());
create policy project_staffing_requirements_delete on project_staffing_requirements for delete to authenticated using (organization_id = fn_current_org());
create policy project_milestones_delete on project_milestones for delete to authenticated using (organization_id = fn_current_org());
create policy employee_skills_delete on employee_skills for delete to authenticated using (organization_id = fn_current_org());
create policy tasks_delete on tasks for delete to authenticated using (organization_id = fn_current_org());

create policy quotation_items_delete on quotation_items for delete to authenticated using (
  organization_id = fn_current_org()
  and exists (select 1 from quotations q where q.id = quotation_items.quotation_id and q.status = 'draft')
);
create policy purchase_order_items_delete on purchase_order_items for delete to authenticated using (
  organization_id = fn_current_org()
  and exists (select 1 from purchase_orders po where po.id = purchase_order_items.purchase_order_id and po.status = 'draft')
);
create policy credit_note_items_delete on credit_note_items for delete to authenticated using (
  organization_id = fn_current_org()
  and exists (select 1 from credit_notes cn where cn.id = credit_note_items.credit_note_id and cn.status = 'draft')
);
create policy invoice_items_delete on invoice_items for delete to authenticated using (
  organization_id = fn_current_org()
  and exists (select 1 from invoices i where i.id = invoice_items.invoice_id and i.status = 'draft')
);
