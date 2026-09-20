-- ============================================================================
-- 0018_functions_notifications.sql
-- Notifications are derived from live state, not hand-entered. Calling
-- fn_refresh_notifications(org_id) scans the tables named in spec section
-- 15 and inserts any notification that doesn't already exist (matched on
-- type + related record), so it's safe to call repeatedly (e.g. from a
-- scheduled Edge Function, pg_cron, or on dashboard load — see README).
-- ============================================================================

create or replace function fn_refresh_notifications(p_organization_id uuid) returns int
language plpgsql
security definer set search_path = public
as $$
declare
  v_count int := 0;
  v_settings record;
  r record;
begin
  select * into v_settings from company_settings where organization_id = p_organization_id;

  -- Overdue / soon-due invoices
  for r in
    select id, invoice_number, due_date, balance_due from invoices
    where organization_id = p_organization_id and status in ('issued','partially_paid','overdue')
      and due_date is not null and due_date <= current_date + 7 and archived_at is null
  loop
    if not exists (select 1 from notifications where organization_id = p_organization_id and related_table = 'invoices' and related_id = r.id
                    and notification_type in ('invoice_due','invoice_overdue') and is_dismissed = false) then
      insert into notifications (organization_id, notification_type, title, message, related_table, related_id, severity)
      values (p_organization_id,
        case when r.due_date < current_date then 'invoice_overdue' else 'invoice_due' end,
        case when r.due_date < current_date then format('Invoice %s is overdue', r.invoice_number) else format('Invoice %s is due soon', r.invoice_number) end,
        format('Balance of %s due %s', r.balance_due, r.due_date),
        'invoices', r.id, case when r.due_date < current_date then 'critical' else 'warning' end);
      v_count := v_count + 1;
    end if;
  end loop;

  -- Project end dates approaching
  for r in
    select id, project_name, planned_end_date from projects
    where organization_id = p_organization_id and status in ('active','at_risk')
      and planned_end_date between current_date and current_date + 14 and archived_at is null
  loop
    if not exists (select 1 from notifications where organization_id = p_organization_id and related_table = 'projects' and related_id = r.id
                    and notification_type = 'project_end_date' and is_dismissed = false) then
      insert into notifications (organization_id, notification_type, title, message, related_table, related_id, severity)
      values (p_organization_id, 'project_end_date', format('%s is due to finish soon', r.project_name),
        format('Planned end date: %s', r.planned_end_date), 'projects', r.id, 'warning');
      v_count := v_count + 1;
    end if;
  end loop;

  -- Delayed milestones
  for r in
    select m.id, m.title, p.project_name from project_milestones m join projects p on p.id = m.project_id
    where m.organization_id = p_organization_id and m.status = 'delayed'
  loop
    if not exists (select 1 from notifications where organization_id = p_organization_id and related_table = 'project_milestones' and related_id = r.id
                    and notification_type = 'milestone_delayed' and is_dismissed = false) then
      insert into notifications (organization_id, notification_type, title, message, related_table, related_id, severity)
      values (p_organization_id, 'milestone_delayed', format('Milestone delayed: %s', r.title), r.project_name, 'project_milestones', r.id, 'warning');
      v_count := v_count + 1;
    end if;
  end loop;

  -- Missing attendance yesterday for anyone with an active assignment
  for r in
    select distinct pa.employee_id, e.full_name
    from project_assignments pa
    join employees e on e.id = pa.employee_id
    where pa.organization_id = p_organization_id and pa.status = 'active' and (current_date - 1) <@ pa.date_range
      and not exists (select 1 from attendance a where a.employee_id = pa.employee_id and a.attendance_date = current_date - 1)
  loop
    if not exists (select 1 from notifications where organization_id = p_organization_id and related_table = 'employees' and related_id = r.employee_id
                    and notification_type = 'missing_attendance' and is_dismissed = false and created_at::date = current_date) then
      insert into notifications (organization_id, notification_type, title, message, related_table, related_id, severity)
      values (p_organization_id, 'missing_attendance', format('No attendance recorded for %s', r.full_name), 'Yesterday', 'employees', r.employee_id, 'warning');
      v_count := v_count + 1;
    end if;
  end loop;

  -- Payroll waiting for review/payment
  for r in
    select id, label, status from payroll_periods where organization_id = p_organization_id and status in ('calculated','reviewed','approved','partially_paid')
  loop
    if not exists (select 1 from notifications where organization_id = p_organization_id and related_table = 'payroll_periods' and related_id = r.id
                    and notification_type = 'payroll_review' and is_dismissed = false) then
      insert into notifications (organization_id, notification_type, title, message, related_table, related_id, severity)
      values (p_organization_id, 'payroll_review', format('Payroll period "%s" needs attention', r.label), format('Status: %s', r.status), 'payroll_periods', r.id, 'info');
      v_count := v_count + 1;
    end if;
  end loop;

  -- Low stock
  for r in
    select id, item_code, name, quantity_on_hand, quantity_issued, reorder_level from inventory_items
    where organization_id = p_organization_id and archived_at is null and (quantity_on_hand - quantity_issued) <= reorder_level
  loop
    if not exists (select 1 from notifications where organization_id = p_organization_id and related_table = 'inventory_items' and related_id = r.id
                    and notification_type = 'low_stock' and is_dismissed = false) then
      insert into notifications (organization_id, notification_type, title, message, related_table, related_id, severity)
      values (p_organization_id, 'low_stock', format('Low stock: %s (%s)', r.name, r.item_code),
        format('%s available, reorder level %s', r.quantity_on_hand - r.quantity_issued, r.reorder_level), 'inventory_items', r.id, 'warning');
      v_count := v_count + 1;
    end if;
  end loop;

  -- Document / certificate expiry within 30 days
  for r in
    select id, file_name, expiry_date from documents
    where organization_id = p_organization_id and archived_at is null and expiry_date between current_date and current_date + 30
  loop
    if not exists (select 1 from notifications where organization_id = p_organization_id and related_table = 'documents' and related_id = r.id
                    and notification_type = 'document_expiry' and is_dismissed = false) then
      insert into notifications (organization_id, notification_type, title, message, related_table, related_id, severity)
      values (p_organization_id, 'document_expiry', format('%s expires soon', r.file_name), format('Expiry date: %s', r.expiry_date), 'documents', r.id, 'warning');
      v_count := v_count + 1;
    end if;
  end loop;

  -- Recurring expenses due
  for r in
    select id, name, next_due_date from recurring_expense_templates
    where organization_id = p_organization_id and is_active = true and next_due_date <= current_date + reminder_days_before
  loop
    if not exists (select 1 from notifications where organization_id = p_organization_id and related_table = 'recurring_expense_templates' and related_id = r.id
                    and notification_type = 'recurring_expense_due' and is_dismissed = false) then
      insert into notifications (organization_id, notification_type, title, message, related_table, related_id, severity)
      values (p_organization_id, 'recurring_expense_due', format('%s is due', r.name), format('Due date: %s', r.next_due_date), 'recurring_expense_templates', r.id, 'info');
      v_count := v_count + 1;
    end if;
  end loop;

  -- Follow-up tasks due
  for r in
    select id, title, due_date from tasks
    where organization_id = p_organization_id and status not in ('done','cancelled') and due_date <= current_date + 3
  loop
    if not exists (select 1 from notifications where organization_id = p_organization_id and related_table = 'tasks' and related_id = r.id
                    and notification_type = 'follow_up_task' and is_dismissed = false) then
      insert into notifications (organization_id, notification_type, title, message, related_table, related_id, severity, user_id)
      values (p_organization_id, 'follow_up_task', format('Follow-up due: %s', r.title), format('Due date: %s', r.due_date), 'tasks', r.id, 'info',
        (select assigned_to from tasks where id = r.id));
      v_count := v_count + 1;
    end if;
  end loop;

  -- Project budget thresholds (75/90/100% of planned budget consumed)
  for r in
    select project_id, project_name, planned_budget, actual_cost_to_date from v_project_financials
    where organization_id = p_organization_id and status in ('active','at_risk') and planned_budget > 0
  loop
    declare v_pct numeric := round(r.actual_cost_to_date / r.planned_budget * 100);
            v_threshold int;
    begin
      select max(t) into v_threshold from unnest(v_settings.budget_alert_thresholds) t where v_pct >= t;
      if v_threshold is not null and not exists (
        select 1 from notifications where organization_id = p_organization_id and related_table = 'projects' and related_id = r.project_id
          and notification_type = 'budget_threshold' and message = format('%s%% of planned budget consumed', v_threshold) and is_dismissed = false
      ) then
        insert into notifications (organization_id, notification_type, title, message, related_table, related_id, severity)
        values (p_organization_id, 'budget_threshold', format('%s has crossed %s%% of budget', r.project_name, v_threshold),
          format('%s%% of planned budget consumed', v_threshold), 'projects', r.project_id,
          case when v_threshold >= 100 then 'critical' when v_threshold >= 90 then 'warning' else 'info' end);
        v_count := v_count + 1;
      end if;
    end;
  end loop;

  return v_count;
end;
$$;
