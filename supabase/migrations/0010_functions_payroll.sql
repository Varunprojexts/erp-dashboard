-- ============================================================================
-- 0010_functions_payroll.sql
-- The payroll engine. Implements spec section 8's formulas exactly:
--   Hourly base pay      = approved regular hours x hourly rate
--   Daily base pay       = approved payable days x daily rate (configurable half-day)
--   Monthly base pay     = monthly salary adjusted by payroll-day rule and approved unpaid absence
--   Overtime              = approved overtime units x configured rate/multiplier
--   Gross earnings        = base pay + overtime + bonuses + allowances + reimbursements
--   Net pay                = gross earnings - advances recovered - deductions - other recoveries
-- Only approved attendance feeds these numbers (spec section 7/8).
-- Labour cost is split across the projects an employee actually worked,
-- in proportion to approved attendance (spec section 8, "Allocate labour
-- cost across projects").
-- ============================================================================

-- Recomputes gross_earnings/net_pay for one entry from its already-stored
-- component columns, and refreshes bonuses/allowances/reimbursements/
-- deductions/advances_recovered from their source tables (payroll_adjustments,
-- employee_advance_repayments) so those are never double-counted by a
-- stray manual UPDATE. Statutory columns (PF/ESI/PT/TDS) are set
-- explicitly by fn_set_payroll_statutory_amounts and left untouched here.
create or replace function fn_recalc_payroll_entry_totals(p_entry_id uuid) returns void
language plpgsql
as $$
declare
  v_bonuses numeric; v_allowances numeric; v_reimbursements numeric; v_deductions numeric;
  v_advances_recovered numeric;
  v_base numeric; v_ot numeric; v_pf numeric; v_esi numeric; v_pt numeric; v_tds numeric; v_other numeric;
begin
  select coalesce(sum(amount) filter (where adjustment_type = 'bonus'), 0),
         coalesce(sum(amount) filter (where adjustment_type = 'allowance'), 0),
         coalesce(sum(amount) filter (where adjustment_type = 'reimbursement'), 0),
         coalesce(sum(amount) filter (where adjustment_type in ('deduction','penalty','manual')), 0)
    into v_bonuses, v_allowances, v_reimbursements, v_deductions
  from payroll_adjustments where payroll_entry_id = p_entry_id;

  select coalesce(sum(amount), 0) into v_advances_recovered
  from employee_advance_repayments where payroll_entry_id = p_entry_id;

  update payroll_entries
     set bonuses = v_bonuses,
         allowances = v_allowances,
         reimbursements = v_reimbursements,
         deductions = v_deductions,
         advances_recovered = v_advances_recovered
   where id = p_entry_id
   returning base_pay, overtime_pay, statutory_pf, statutory_esi, statutory_pt, statutory_tds, other_recoveries
    into v_base, v_ot, v_pf, v_esi, v_pt, v_tds, v_other;

  update payroll_entries
     set gross_earnings = v_base + v_ot + v_bonuses + v_allowances + v_reimbursements,
         net_pay = (v_base + v_ot + v_bonuses + v_allowances + v_reimbursements)
                    - v_advances_recovered - v_deductions - v_pf - v_esi - v_pt - v_tds - v_other
   where id = p_entry_id;
end;
$$;

-- The main payroll run. Safe to call repeatedly while the period is
-- 'draft' or 'calculated' (e.g. after correcting attendance); blocked once
-- the period is approved or locked, per "Lock approved payroll periods
-- from silent editing".
create or replace function fn_calculate_payroll_period(p_period_id uuid, p_actor uuid) returns void
language plpgsql
as $$
declare
  v_period record;
  v_settings record;
  v_denominator numeric;
  v_period_days numeric;
  v_emp record;
  v_entry_id uuid;
  v_rate numeric;
  v_wage_method text;
  v_regular_hours numeric;
  v_overtime_hours numeric;
  v_payable_days numeric;
  v_unpaid_day_equivalents numeric;
  v_base_pay numeric;
  v_overtime_rate numeric;
  v_overtime_pay numeric;
  v_proj record;
  v_total_weight numeric;
begin
  select * into v_period from payroll_periods where id = p_period_id for update;
  if not found then raise exception 'Payroll period not found'; end if;
  if v_period.status not in ('draft','calculated') then
    raise exception 'This payroll period is % and can no longer be recalculated from attendance. Use payroll adjustments for corrections.', v_period.status;
  end if;

  select * into v_settings from company_settings where organization_id = v_period.organization_id;

  v_period_days := (v_period.end_date - v_period.start_date + 1);
  v_denominator := case v_period.payroll_day_rule
    when 'fixed_26' then 26
    when 'fixed_30' then 30
    else v_period_days
  end;

  for v_emp in
    select distinct e.id, e.wage_method, e.base_rate, e.overtime_multiplier_override
    from employees e
    join attendance a on a.employee_id = e.id
    where a.organization_id = v_period.organization_id
      and a.attendance_date between v_period.start_date and v_period.end_date
      and a.approved_at is not null
  loop
    -- rate in force during this period: prefer wage history, fall back to the employee's current rate
    select rate, wage_method into v_rate, v_wage_method
    from employee_wage_history
    where employee_id = v_emp.id
      and effective_from <= v_period.end_date
      and (effective_to is null or effective_to >= v_period.start_date)
    order by effective_from desc limit 1;

    if not found then
      v_rate := v_emp.base_rate;
      v_wage_method := v_emp.wage_method;
    end if;

    select coalesce(sum(regular_hours), 0), coalesce(sum(overtime_hours), 0)
      into v_regular_hours, v_overtime_hours
    from attendance
    where employee_id = v_emp.id and organization_id = v_period.organization_id
      and attendance_date between v_period.start_date and v_period.end_date and approved_at is not null;

    select coalesce(sum(case
             when status = 'half_day' then v_settings.half_day_pay_fraction
             when status = any(v_settings.payable_leave_statuses) then 1
             else 0 end), 0)
      into v_payable_days
    from attendance
    where employee_id = v_emp.id and organization_id = v_period.organization_id
      and attendance_date between v_period.start_date and v_period.end_date and approved_at is not null;

    select coalesce(sum(case
             when status = 'half_day' then (1 - v_settings.half_day_pay_fraction)
             when status = 'not_scheduled' then 0
             when status = any(v_settings.payable_leave_statuses) then 0
             else 1 end), 0)
      into v_unpaid_day_equivalents
    from attendance
    where employee_id = v_emp.id and organization_id = v_period.organization_id
      and attendance_date between v_period.start_date and v_period.end_date and approved_at is not null;

    if v_wage_method = 'hourly' then
      v_base_pay := v_regular_hours * v_rate;
      v_overtime_rate := v_rate * coalesce(v_emp.overtime_multiplier_override, v_settings.overtime_multiplier);
    elsif v_wage_method = 'daily' then
      v_base_pay := v_payable_days * v_rate;
      v_overtime_rate := (v_rate / nullif(v_settings.standard_working_hours_per_day, 0))
                          * coalesce(v_emp.overtime_multiplier_override, v_settings.overtime_multiplier);
    else -- monthly
      v_base_pay := greatest(v_rate - (v_rate / nullif(v_denominator, 0)) * v_unpaid_day_equivalents, 0);
      v_overtime_rate := (v_rate / nullif(v_denominator, 0) / nullif(v_settings.standard_working_hours_per_day, 0))
                          * coalesce(v_emp.overtime_multiplier_override, v_settings.overtime_multiplier);
    end if;

    v_overtime_pay := v_overtime_hours * coalesce(v_overtime_rate, 0);

    insert into payroll_entries (
      organization_id, payroll_period_id, employee_id, wage_method, rate_used,
      approved_units, base_pay, overtime_units, overtime_rate, overtime_pay
    ) values (
      v_period.organization_id, p_period_id, v_emp.id, v_wage_method, v_rate,
      case when v_wage_method = 'hourly' then v_regular_hours else v_payable_days end,
      round(v_base_pay, 2), v_overtime_hours, round(coalesce(v_overtime_rate,0), 2), round(v_overtime_pay, 2)
    )
    on conflict (payroll_period_id, employee_id) do update
      set wage_method = excluded.wage_method,
          rate_used = excluded.rate_used,
          approved_units = excluded.approved_units,
          base_pay = excluded.base_pay,
          overtime_units = excluded.overtime_units,
          overtime_rate = excluded.overtime_rate,
          overtime_pay = excluded.overtime_pay
    returning id into v_entry_id;

    -- Split base + overtime pay across the projects this employee actually
    -- worked, weighted by the same payable measure used for base pay.
    delete from payroll_entry_project_allocations where payroll_entry_id = v_entry_id;

    if v_wage_method = 'hourly' then
      v_total_weight := v_regular_hours + v_overtime_hours;
    else
      v_total_weight := v_payable_days;
    end if;

    if v_total_weight is null or v_total_weight = 0 then
      insert into payroll_entry_project_allocations (organization_id, payroll_entry_id, project_id, units, amount)
      values (v_period.organization_id, v_entry_id, null, 0, round(v_base_pay + v_overtime_pay, 2));
    else
      for v_proj in
        select project_id,
               coalesce(sum(regular_hours), 0) as reg_hours,
               coalesce(sum(overtime_hours), 0) as ot_hours,
               coalesce(sum(case
                 when status = 'half_day' then v_settings.half_day_pay_fraction
                 when status = any(v_settings.payable_leave_statuses) then 1
                 else 0 end), 0) as payable
        from attendance
        where employee_id = v_emp.id and organization_id = v_period.organization_id
          and attendance_date between v_period.start_date and v_period.end_date and approved_at is not null
        group by project_id
      loop
        insert into payroll_entry_project_allocations (organization_id, payroll_entry_id, project_id, units, amount)
        values (
          v_period.organization_id, v_entry_id, v_proj.project_id,
          case when v_wage_method = 'hourly' then v_proj.reg_hours + v_proj.ot_hours else v_proj.payable end,
          round(
            (v_base_pay + v_overtime_pay) *
            (case when v_wage_method = 'hourly' then v_proj.reg_hours + v_proj.ot_hours else v_proj.payable end / v_total_weight),
            2)
        );
      end loop;
    end if;

    perform fn_recalc_payroll_entry_totals(v_entry_id);
  end loop;

  update payroll_periods set status = 'calculated' where id = p_period_id;
end;
$$;

create or replace function fn_add_payroll_adjustment(
  p_entry_id uuid, p_adjustment_type text, p_amount numeric, p_reason text, p_actor uuid
) returns uuid
language plpgsql
as $$
declare
  v_id uuid; v_org uuid;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'A reason is required for every payroll adjustment.';
  end if;
  select organization_id into v_org from payroll_entries where id = p_entry_id;
  insert into payroll_adjustments (organization_id, payroll_entry_id, adjustment_type, amount, reason, created_by)
  values (v_org, p_entry_id, p_adjustment_type, p_amount, p_reason, p_actor)
  returning id into v_id;
  perform fn_recalc_payroll_entry_totals(p_entry_id);
  return v_id;
end;
$$;

-- Statutory figures are never auto-computed from a hardcoded slab (spec:
-- "must not silently hardcode current legal thresholds"). PF/ESI get a
-- suggested starting value from the settings percentage; the accountant
-- confirms or overwrites all four before approving.
create or replace function fn_set_payroll_statutory_amounts(
  p_entry_id uuid, p_pf numeric, p_esi numeric, p_pt numeric, p_tds numeric, p_actor uuid
) returns void
language plpgsql
as $$
begin
  update payroll_entries
     set statutory_pf = coalesce(p_pf, 0),
         statutory_esi = coalesce(p_esi, 0),
         statutory_pt = coalesce(p_pt, 0),
         statutory_tds = coalesce(p_tds, 0)
   where id = p_entry_id;
  perform fn_recalc_payroll_entry_totals(p_entry_id);
end;
$$;

create or replace function fn_record_advance_repayment(
  p_employee_advance_id uuid, p_payroll_entry_id uuid, p_amount numeric, p_actor uuid
) returns void
language plpgsql
as $$
declare
  v_org uuid; v_balance numeric;
begin
  select organization_id, balance into v_org, v_balance from employee_advances where id = p_employee_advance_id for update;
  if p_amount > v_balance then
    raise exception 'Repayment amount (%) exceeds the outstanding advance balance (%).', p_amount, v_balance;
  end if;

  insert into employee_advance_repayments (organization_id, employee_advance_id, payroll_entry_id, amount, created_by)
  values (v_org, p_employee_advance_id, p_payroll_entry_id, p_amount, p_actor);

  update employee_advances
     set balance = balance - p_amount,
         status = case when balance - p_amount <= 0 then 'fully_repaid' else status end
   where id = p_employee_advance_id;

  if p_payroll_entry_id is not null then
    perform fn_recalc_payroll_entry_totals(p_payroll_entry_id);
  end if;
end;
$$;

create or replace function fn_approve_payroll_period(p_period_id uuid, p_actor uuid) returns void
language plpgsql
as $$
declare v_status text;
begin
  select status into v_status from payroll_periods where id = p_period_id for update;
  if v_status not in ('calculated','reviewed') then
    raise exception 'Only a calculated or reviewed payroll period can be approved (current status: %).', v_status;
  end if;
  update payroll_periods set status = 'approved' where id = p_period_id;
end;
$$;

-- Locking stamps every included attendance row with payroll_period_id (so
-- fn_upsert_attendance_row's lock-check protects them going forward) and
-- marks the period locked. Corrections after this point go through
-- fn_add_payroll_adjustment / fn_record_advance_repayment, which remain
-- available on a locked period by design (traceable correction entries).
create or replace function fn_lock_payroll_period(p_period_id uuid, p_actor uuid) returns void
language plpgsql
as $$
declare v_status text; v_org uuid; v_start date; v_end date;
begin
  select status, organization_id, start_date, end_date into v_status, v_org, v_start, v_end
  from payroll_periods where id = p_period_id for update;
  if v_status not in ('approved','partially_paid','paid') then
    raise exception 'Only an approved payroll period can be locked (current status: %).', v_status;
  end if;

  update attendance set payroll_period_id = p_period_id
   where organization_id = v_org and attendance_date between v_start and v_end and approved_at is not null;

  update payroll_periods set status = 'locked', locked_at = now(), locked_by = p_actor where id = p_period_id;
end;
$$;

create or replace function fn_record_payroll_payment(
  p_entry_id uuid, p_amount numeric, p_reference text, p_financial_account_id uuid, p_actor uuid
) returns void
language plpgsql
as $$
declare
  v_org uuid; v_period_id uuid; v_net numeric; v_paid numeric; v_new_paid numeric;
  v_unpaid_count int; v_partial_or_paid_count int; v_total_count int;
begin
  select organization_id, payroll_period_id, net_pay, paid_amount
    into v_org, v_period_id, v_net, v_paid
  from payroll_entries where id = p_entry_id for update;

  v_new_paid := v_paid + p_amount;
  if v_new_paid > v_net then
    raise exception 'Payment (%) would exceed net pay (%).', v_new_paid, v_net;
  end if;

  update payroll_entries
     set paid_amount = v_new_paid,
         payment_status = case when v_new_paid >= v_net then 'paid' when v_new_paid > 0 then 'partial' else 'unpaid' end,
         payment_reference = coalesce(p_reference, payment_reference)
   where id = p_entry_id;

  if p_financial_account_id is not null then
    perform fn_post_account_transaction(v_org, p_financial_account_id, current_date, 'expense', p_amount, 'payroll_entries', p_entry_id, null, 'Salary payment', p_actor);
  end if;

  select count(*) filter (where payment_status = 'paid'),
         count(*) filter (where payment_status in ('paid','partial')),
         count(*)
    into v_unpaid_count, v_partial_or_paid_count, v_total_count
  from payroll_entries where payroll_period_id = v_period_id;
  -- v_unpaid_count is reused here to mean "fully paid entries" for brevity

  update payroll_periods
     set status = case
       when v_unpaid_count = v_total_count then 'paid'
       when v_partial_or_paid_count > 0 then 'partially_paid'
       else status
     end
   -- Once locked, payment progress is tracked on payroll_entries.payment_status;
   -- the period-level status stays 'locked' rather than flip-flopping back.
   where id = v_period_id and status <> 'locked';
end;
$$;
