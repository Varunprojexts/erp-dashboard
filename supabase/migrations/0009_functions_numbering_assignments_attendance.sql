-- ============================================================================
-- 0009_functions_numbering_assignments_attendance.sql
-- Document numbering, worker assignment (with overlap guard), bulk
-- attendance entry and the approve/reopen workflow.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- fn_next_document_number: atomically returns the next "PREFIX/FY/0001"
-- style number for a document type. The UPDATE takes a row lock, so two
-- concurrent callers can never receive the same number.
-- ----------------------------------------------------------------------------
create or replace function fn_next_document_number(
  p_organization_id uuid,
  p_doc_type text,
  p_prefix text,
  p_financial_year text default ''
) returns text
language plpgsql
as $$
declare
  v_next int;
begin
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

-- Returns the Indian financial year label (e.g. '2026-27') for a given date,
-- using company_settings.financial_year_start_month.
create or replace function fn_financial_year_label(p_organization_id uuid, p_date date default current_date)
returns text
language plpgsql
as $$
declare
  v_start_month int;
  v_fy_start_year int;
begin
  select financial_year_start_month into v_start_month
  from company_settings where organization_id = p_organization_id;
  v_start_month := coalesce(v_start_month, 4);

  if extract(month from p_date)::int >= v_start_month then
    v_fy_start_year := extract(year from p_date)::int;
  else
    v_fy_start_year := extract(year from p_date)::int - 1;
  end if;

  return v_fy_start_year::text || '-' || lpad(((v_fy_start_year + 1) % 100)::text, 2, '0');
end;
$$;

-- ----------------------------------------------------------------------------
-- fn_assign_worker: creates a project_assignments row. Relies on
-- excl_no_overlapping_active_assignment (0004) to reject an overlap unless
-- p_conflict_override is explicitly true, in which case the override and
-- its reason are recorded on the row AND written to audit_logs so the
-- exception is traceable (spec: "unless an authorised user explicitly
-- confirms an exception").
-- ----------------------------------------------------------------------------
create or replace function fn_assign_worker(
  p_organization_id uuid,
  p_project_id uuid,
  p_employee_id uuid,
  p_trade text,
  p_start_date date,
  p_end_date date,
  p_shift text,
  p_supervisor_employee_id uuid,
  p_billing_rate numeric,
  p_wage_method_override text,
  p_wage_rate_override numeric,
  p_transport_arrangement text,
  p_accommodation_provided boolean,
  p_notes text,
  p_conflict_override boolean,
  p_conflict_override_reason text,
  p_actor uuid
) returns uuid
language plpgsql
as $$
declare
  v_assignment_id uuid;
begin
  if p_conflict_override and (p_conflict_override_reason is null or length(trim(p_conflict_override_reason)) = 0) then
    raise exception 'A reason is required to assign a worker who already has an overlapping assignment.';
  end if;

  insert into project_assignments (
    organization_id, project_id, employee_id, trade_at_assignment, start_date, end_date,
    shift, supervisor_employee_id, billing_rate, wage_method_override, wage_rate_override,
    transport_arrangement, accommodation_provided, notes,
    conflict_override, conflict_override_reason, created_by, updated_by
  ) values (
    p_organization_id, p_project_id, p_employee_id, p_trade, p_start_date, p_end_date,
    p_shift, p_supervisor_employee_id, p_billing_rate, p_wage_method_override, p_wage_rate_override,
    p_transport_arrangement, p_accommodation_provided, p_notes,
    coalesce(p_conflict_override, false), p_conflict_override_reason, p_actor, p_actor
  ) returning id into v_assignment_id;

  insert into assignment_history (organization_id, project_assignment_id, employee_id, event_type, to_project_id, event_date, notes, created_by)
  values (p_organization_id, v_assignment_id, p_employee_id, 'created', p_project_id, p_start_date, p_notes, p_actor);

  update employees set status = 'on_project'
   where id = p_employee_id and status in ('available','active');

  if p_conflict_override then
    insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason, new_values)
    values (p_organization_id, p_actor, 'update', 'project_assignments', v_assignment_id,
            p_conflict_override_reason, jsonb_build_object('conflict_override', true));
  end if;

  return v_assignment_id;
exception
  when exclusion_violation then
    raise exception 'This worker already has an active assignment that overlaps these dates. Confirm the exception explicitly to proceed anyway.';
end;
$$;

-- Transfers a worker from their current project to a new one: releases the
-- old assignment (preserving it in history) and creates a fresh one, rather
-- than overwriting the past (spec: "Record every transfer in assignment
-- history rather than overwriting the past").
create or replace function fn_transfer_assignment(
  p_assignment_id uuid,
  p_new_project_id uuid,
  p_transfer_date date,
  p_notes text,
  p_actor uuid
) returns uuid
language plpgsql
as $$
declare
  v_old record;
  v_new_assignment_id uuid;
begin
  select * into v_old from project_assignments where id = p_assignment_id for update;
  if not found then
    raise exception 'Assignment not found';
  end if;

  update project_assignments
     set status = 'transferred', end_date = p_transfer_date - 1, updated_by = p_actor
   where id = p_assignment_id;

  insert into assignment_history (organization_id, project_assignment_id, employee_id, event_type, from_project_id, to_project_id, event_date, notes, created_by)
  values (v_old.organization_id, p_assignment_id, v_old.employee_id, 'transferred', v_old.project_id, p_new_project_id, p_transfer_date, p_notes, p_actor);

  v_new_assignment_id := fn_assign_worker(
    v_old.organization_id, p_new_project_id, v_old.employee_id, v_old.trade_at_assignment,
    p_transfer_date, null, v_old.shift, v_old.supervisor_employee_id, v_old.billing_rate,
    v_old.wage_method_override, v_old.wage_rate_override, v_old.transport_arrangement,
    v_old.accommodation_provided, p_notes, false, null, p_actor
  );

  return v_new_assignment_id;
end;
$$;

create or replace function fn_release_assignment(
  p_assignment_id uuid,
  p_release_date date,
  p_reason text,
  p_actor uuid
) returns void
language plpgsql
as $$
declare
  v_employee_id uuid;
  v_organization_id uuid;
begin
  select employee_id, organization_id into v_employee_id, v_organization_id
  from project_assignments where id = p_assignment_id for update;

  update project_assignments
     set status = 'released', end_date = p_release_date, released_reason = p_reason, updated_by = p_actor
   where id = p_assignment_id;

  insert into assignment_history (organization_id, project_assignment_id, employee_id, event_type, event_date, notes, created_by)
  values (v_organization_id, p_assignment_id, v_employee_id, 'released', p_release_date, p_reason, p_actor);

  if not exists (
    select 1 from project_assignments
    where employee_id = v_employee_id and status = 'active' and current_date <@ date_range
  ) then
    update employees set status = 'available' where id = v_employee_id and status = 'on_project';
  end if;
end;
$$;

-- Bulk release: everyone currently active on a completed project.
create or replace function fn_bulk_release_project(
  p_project_id uuid,
  p_release_date date,
  p_reason text,
  p_actor uuid
) returns int
language plpgsql
as $$
declare
  v_id uuid;
  v_count int := 0;
begin
  for v_id in select id from project_assignments where project_id = p_project_id and status = 'active' loop
    perform fn_release_assignment(v_id, p_release_date, p_reason, p_actor);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ----------------------------------------------------------------------------
-- Attendance: bulk upsert (one call handles "copy previous day, edit
-- exceptions" and fresh entry alike), duplicate-safe via the unique
-- constraint + ON CONFLICT, with automatic regular/OT split from company
-- settings unless the caller supplies an explicit override.
-- ----------------------------------------------------------------------------
create or replace function fn_upsert_attendance_row(
  p_organization_id uuid,
  p_employee_id uuid,
  p_project_id uuid,
  p_assignment_id uuid,
  p_attendance_date date,
  p_shift text,
  p_check_in time,
  p_check_out time,
  p_status text,
  p_override_hours boolean,
  p_override_regular_hours numeric,
  p_override_overtime_hours numeric,
  p_override_reason text,
  p_supervisor_note text,
  p_actor uuid
) returns uuid
language plpgsql
as $$
declare
  v_standard_hours numeric;
  v_worked_hours numeric;
  v_regular numeric;
  v_overtime numeric;
  v_id uuid;
  v_locked boolean;
begin
  select exists(
    select 1 from attendance a join payroll_periods pp on pp.id = a.payroll_period_id
    where a.employee_id = p_employee_id and a.attendance_date = p_attendance_date
      and pp.status = 'locked'
  ) into v_locked;
  if v_locked then
    raise exception 'This date falls in a locked payroll period. Use the reopen workflow to correct it.';
  end if;

  if p_override_hours then
    v_regular := coalesce(p_override_regular_hours, 0);
    v_overtime := coalesce(p_override_overtime_hours, 0);
    if p_override_reason is null or length(trim(p_override_reason)) = 0 then
      raise exception 'A reason is required when overriding calculated hours.';
    end if;
  elsif p_check_in is not null and p_check_out is not null then
    select standard_working_hours_per_day into v_standard_hours
    from company_settings where organization_id = p_organization_id;
    v_worked_hours := round(extract(epoch from (p_check_out - p_check_in)) / 3600.0, 2);
    if v_worked_hours < 0 then
      v_worked_hours := v_worked_hours + 24; -- overnight shift
    end if;
    v_regular := least(v_worked_hours, coalesce(v_standard_hours, 8));
    v_overtime := greatest(v_worked_hours - coalesce(v_standard_hours, 8), 0);
  else
    v_regular := 0;
    v_overtime := 0;
  end if;

  insert into attendance (
    organization_id, employee_id, project_id, assignment_id, attendance_date, shift,
    check_in, check_out, regular_hours, overtime_hours, status,
    override_hours, override_reason, supervisor_note, entered_by
  ) values (
    p_organization_id, p_employee_id, p_project_id, p_assignment_id, p_attendance_date, p_shift,
    p_check_in, p_check_out, v_regular, v_overtime, p_status,
    coalesce(p_override_hours, false), p_override_reason, p_supervisor_note, p_actor
  )
  on conflict (organization_id, employee_id, attendance_date) do update
    set project_id = excluded.project_id,
        assignment_id = excluded.assignment_id,
        shift = excluded.shift,
        check_in = excluded.check_in,
        check_out = excluded.check_out,
        regular_hours = excluded.regular_hours,
        overtime_hours = excluded.overtime_hours,
        status = excluded.status,
        override_hours = excluded.override_hours,
        override_reason = excluded.override_reason,
        supervisor_note = excluded.supervisor_note,
        approved_by = null,
        approved_at = null
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function fn_approve_attendance(p_attendance_ids uuid[], p_actor uuid) returns int
language plpgsql
as $$
declare
  v_count int;
begin
  update attendance
     set approved_by = p_actor, approved_at = now()
   where id = any(p_attendance_ids) and approved_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Reopening approved attendance is only allowed with a reason, and is
-- blocked once the row belongs to a locked payroll period (spec: "Lock
-- approved payroll periods from silent editing").
create or replace function fn_reopen_attendance(p_attendance_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql
as $$
declare
  v_period_status text;
  v_org uuid;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'A reason is required to reopen approved attendance.';
  end if;

  select pp.status, a.organization_id into v_period_status, v_org
  from attendance a left join payroll_periods pp on pp.id = a.payroll_period_id
  where a.id = p_attendance_id;

  if v_period_status = 'locked' then
    raise exception 'This attendance record belongs to a locked payroll period and cannot be reopened directly. Create a payroll adjustment instead.';
  end if;

  update attendance set approved_by = null, approved_at = null where id = p_attendance_id;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'reopen', 'attendance', p_attendance_id, p_reason);
end;
$$;
