-- ============================================================================
-- 0023_salary_file.sql
-- Saves a salary sheet that was sent to the Telegram bot, after YES: new
-- workers first, then that month's pay. All or nothing. Safe to run more than
-- once.
--
-- The sheet's own figures are kept: base pay is the wage for the month with
-- bonus and leave wages in it, as in the sheet. The period becomes 'reviewed',
-- so "Calculate" cannot replace the figures with attendance by accident;
-- approving, paying and locking work as usual.
-- ============================================================================
create or replace function fn_confirm_salary_draft(p_draft_id uuid, p_sender_name text) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_draft bot_drafts%rowtype;
  v_org uuid;
  v_plan jsonb;
  v_row jsonb;
  v_method text;
  v_start date;
  v_end date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_period payroll_periods%rowtype;
  v_prefix text;
  v_seq int;
  v_emp uuid;
  v_entry uuid;
  v_amount numeric;
  v_days numeric;
  v_half numeric;
  v_leave text[];
  v_new int := 0;
  v_wages int := 0;
  v_paid int := 0;
begin
  select * into v_draft from bot_drafts where id = p_draft_id for update;
  if not found or v_draft.status <> 'pending' or v_draft.payload->>'kind' is distinct from 'salary' then return null; end if;
  v_org := v_draft.organization_id;
  v_plan := v_draft.payload;
  v_method := v_plan->>'method';

  if v_plan->>'month' is not null then
    v_start := ((v_plan->>'month') || '-01')::date;
    v_end := (v_start + interval '1 month - 1 day')::date;
    if v_start > v_today then raise exception 'This month has not started yet.'; end if;
    perform pg_advisory_xact_lock(hashtext('payroll_period:' || v_org));
    if exists (select 1 from payroll_periods where organization_id = v_org and start_date <= v_end and end_date >= v_start
                 and (start_date, end_date) is distinct from (v_start, v_end)) then
      raise exception 'The dashboard already has a payroll period with other dates in this month.';
    end if;
    insert into payroll_periods (organization_id, label, start_date, end_date)
    values (v_org, to_char(v_start, 'FMMonth YYYY'), v_start, v_end)
    on conflict (organization_id, start_date, end_date) do nothing;
    select * into v_period from payroll_periods
     where organization_id = v_org and start_date = v_start and end_date = v_end for update;
    if v_period.status not in ('draft', 'calculated', 'reviewed') then
      raise exception 'Payroll for this month is already approved.';
    end if;
    select half_day_pay_fraction, payable_leave_statuses into v_half, v_leave from company_settings where organization_id = v_org;
  end if;

  perform pg_advisory_xact_lock(hashtext('employee_code:' || v_org));
  select coalesce(employee_code_prefix, 'EMP') into v_prefix from company_settings where organization_id = v_org;
  v_prefix := coalesce(v_prefix, 'EMP');
  select coalesce(max(substring(employee_code from '(\d{1,8})$')::int), 0) into v_seq
    from employees where organization_id = v_org and employee_code like v_prefix || '-%';

  for v_row in select * from jsonb_array_elements(v_plan->'rows') loop
    if nullif(v_row->>'employee_id', '') is not null then
      select id into v_emp from employees
       where id = (v_row->>'employee_id')::uuid and organization_id = v_org and archived_at is null;
      if not found then raise exception 'Worker not found.'; end if;
      if (v_row->>'set_rate')::boolean and (v_row->>'rate')::numeric > 0 then
        update employees set base_rate = (v_row->>'rate')::numeric where id = v_emp;
        v_wages := v_wages + 1;
      end if;
    else
      if length(trim(coalesce(v_row->>'name', ''))) < 2 then raise exception 'The worker''s name is required.'; end if;
      if coalesce((v_row->>'rate')::numeric, 0) <= 0 then raise exception 'A wage is required for a new worker.'; end if;
      -- Added on the Daily entry page while this draft was waiting.
      if exists (select 1 from employees where organization_id = v_org and archived_at is null and not coalesce((v_row->>'is_new')::boolean, false)
                   and lower(trim(full_name)) = lower(trim(v_row->>'name'))) then
        raise exception 'A worker was added in the meantime. Please send the file again.';
      end if;
      v_seq := v_seq + 1;
      insert into employees (organization_id, employee_code, full_name, phone, trade, skill_level, joining_date,
                             wage_method, base_rate, payment_preference)
      values (v_org, v_prefix || '-' || lpad(v_seq::text, greatest(4, length(v_seq::text)), '0'), trim(v_row->>'name'),
              nullif(v_row->>'phone', ''), coalesce(nullif(v_row->>'trade', ''), nullif(v_plan->>'trade', ''), 'Worker'),
              nullif(v_row->>'skill', ''), coalesce(nullif(v_row->>'joined', ''), v_plan->>'joined')::date,
              v_method, (v_row->>'rate')::numeric, 'cash')
      returning id into v_emp;
      v_new := v_new + 1;
    end if;

    continue when v_start is null or not coalesce((v_row->>'pay')::boolean, false);
    if exists (select 1 from payroll_entries where payroll_period_id = v_period.id and employee_id = v_emp and paid_amount > 0) then
      raise exception 'Salary for % is already marked as paid.', v_row->>'name';
    end if;
    insert into payroll_entries (organization_id, payroll_period_id, employee_id, wage_method, rate_used, approved_units, base_pay,
                                 overtime_pay, statutory_pf, statutory_pt, statutory_esi, statutory_tds, notes)
    values (v_org, v_period.id, v_emp, v_method, coalesce((v_row->>'rate')::numeric, (select base_rate from employees where id = v_emp)), coalesce((v_row->>'days')::numeric, 0),
            (v_row->>'base')::numeric, coalesce((v_row->>'ot')::numeric, 0), coalesce((v_row->>'pf')::numeric, 0),
            coalesce((v_row->>'pt')::numeric, 0), coalesce((v_row->>'esi')::numeric, 0), coalesce((v_row->>'tds')::numeric, 0),
            left('From ' || coalesce(v_plan->>'file', 'the salary sheet') || ', sent by ' || p_sender_name || ' in Telegram. Base pay is the month''s wage as in the sheet, with any bonus and leave wages.', 500))
    on conflict (payroll_period_id, employee_id) do update set
      wage_method = excluded.wage_method, rate_used = excluded.rate_used, approved_units = excluded.approved_units,
      base_pay = excluded.base_pay, overtime_units = 0, overtime_rate = 0, overtime_pay = excluded.overtime_pay,
      statutory_pf = excluded.statutory_pf, statutory_pt = excluded.statutory_pt, statutory_esi = excluded.statutory_esi,
      statutory_tds = excluded.statutory_tds, notes = excluded.notes
    returning id, base_pay + overtime_pay into v_entry, v_amount;
    v_paid := v_paid + 1;

    -- Cost per site: by the approved attendance of that month, when there is any.
    delete from payroll_entry_project_allocations where payroll_entry_id = v_entry;
    select coalesce(sum(case when status = 'half_day' then v_half when status = any(v_leave) then 1 else 0 end), 0) into v_days
      from attendance where employee_id = v_emp and organization_id = v_org and approved_at is not null
       and attendance_date between v_start and v_end;
    if v_days > 0 then
      insert into payroll_entry_project_allocations (organization_id, payroll_entry_id, project_id, units, amount)
      select v_org, v_entry, a.project_id, a.days, round(v_amount * a.days / v_days, 2)
        from (select project_id, sum(case when status = 'half_day' then v_half when status = any(v_leave) then 1 else 0 end) as days
                from attendance where employee_id = v_emp and organization_id = v_org and approved_at is not null
                 and attendance_date between v_start and v_end group by project_id) a
       where a.days > 0;
    else
      insert into payroll_entry_project_allocations (organization_id, payroll_entry_id, project_id, units, amount)
      values (v_org, v_entry, null, coalesce((v_row->>'days')::numeric, 0), v_amount);
    end if;
    perform fn_recalc_payroll_entry_totals(v_entry);
  end loop;

  if v_paid > 0 then update payroll_periods set status = 'reviewed' where id = v_period.id; end if;
  update bot_drafts set status = 'saved', updated_at = now() where id = p_draft_id;
  return jsonb_build_object('new', v_new, 'wages', v_wages, 'paid', v_paid);
end;
$$;

revoke execute on function fn_confirm_salary_draft(uuid, text) from public, anon, authenticated;
grant execute on function fn_confirm_salary_draft(uuid, text) to service_role;

notify pgrst, 'reload schema';
