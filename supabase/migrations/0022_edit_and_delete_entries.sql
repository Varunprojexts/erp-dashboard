-- ============================================================================
-- 0022_edit_and_delete_entries.sql
-- Deleting a daily entry (dashboard and bot), and changing one after its day
-- was approved. Safe to run more than once.
-- ============================================================================

-- Undoes everything fn_save_daily_entry did for one worker's day: spending,
-- advance, attendance and the assignment it created. The worker stays. Money
-- rows are archived / written off, not erased, and the audit log keeps the
-- entry itself. Refused once the money is paid or wages for the day are locked.
-- Security definer because dashboard users have no delete rights on these
-- tables; fn_assert_org_access is the check instead.
create or replace function fn_delete_daily_entry(p_organization_id uuid, p_entry_id uuid, p_actor uuid, p_by_name text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_entry daily_entries%rowtype;
  v_name text;
  v_actor uuid := coalesce(auth.uid(), p_actor);
begin
  perform fn_assert_org_access(p_organization_id);
  select * into v_entry from daily_entries where id = p_entry_id and organization_id = p_organization_id for update;
  if not found then raise exception 'This entry was not found. It may already be deleted.'; end if;
  select full_name into v_name from employees where id = v_entry.employee_id;

  if exists (select 1 from expenses where daily_entry_id = v_entry.id and archived_at is null and status = 'paid') then
    raise exception 'Money for % on this day is already marked as paid. Reverse it in Expenses first.', v_name;
  end if;
  if exists (select 1 from employee_advances where daily_entry_id = v_entry.id and status <> 'written_off' and balance <> amount) then
    raise exception 'Part of the advance for % has already been recovered from wages, so this entry cannot be deleted.', v_name;
  end if;
  if exists (select 1 from attendance where organization_id = p_organization_id and employee_id = v_entry.employee_id
               and attendance_date = v_entry.entry_date and payroll_period_id is not null) then
    raise exception 'Wages for % for this day are already locked in payroll, so this entry cannot be deleted.', v_name;
  end if;

  update expenses set archived_at = coalesce(archived_at, now()), daily_entry_id = null, updated_by = v_actor where daily_entry_id = v_entry.id;
  update employee_advances set status = 'written_off', balance = 0, reason = 'Daily entry deleted' where daily_entry_id = v_entry.id and status <> 'written_off';
  update employee_advances set daily_entry_id = null where daily_entry_id = v_entry.id;
  -- Only attendance this feature created; a row typed on the Attendance page stays.
  delete from attendance where organization_id = p_organization_id and employee_id = v_entry.employee_id
    and attendance_date = v_entry.entry_date and override_reason = 'Full day from daily entry';
  update project_assignments set status = 'cancelled', updated_by = v_actor
   where organization_id = p_organization_id and employee_id = v_entry.employee_id and status = 'active'
     and notes = 'From daily entry' and start_date = v_entry.entry_date;
  if found and not exists (select 1 from project_assignments where employee_id = v_entry.employee_id and status = 'active'
                             and (now() at time zone 'Asia/Kolkata')::date <@ date_range) then
    update employees set status = 'available' where id = v_entry.employee_id and status = 'on_project';
  end if;
  delete from daily_entries where id = v_entry.id;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (p_organization_id, v_actor, 'delete', 'daily_entries', v_entry.id,
          'Daily entry of ' || v_name || ' for ' || to_char(v_entry.entry_date, 'DD Mon YYYY') || ' deleted' || coalesce(' in Telegram by ' || p_by_name, ''));
end;
$$;

-- Same as in 0021, except: amounts that are approved but not yet paid can be
-- corrected (the new amount waits for approval again), and a changed site also
-- moves approved spending and attendance.
create or replace function fn_save_daily_entry(p_organization_id uuid, p_entry jsonb, p_actor uuid) returns uuid
language plpgsql set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_date date := (p_entry->>'entry_date')::date;
  v_mode text := coalesce(p_entry->>'mode', 'add');
  v_new jsonb := p_entry->'new_employee';
  v_emp employees%rowtype;
  v_entry daily_entries%rowtype;
  v_project uuid := nullif(p_entry->>'project_id', '')::uuid;
  v_days int := nullif(p_entry->>'days_planned', '')::int;
  v_prefix text;
  v_seq int;
  v_type text;
  v_amount numeric;
  v_current numeric;
  v_adv record;
  v_hours numeric;
begin
  perform fn_assert_org_access(p_organization_id);
  if v_date is null then raise exception 'A date is required.'; end if;
  if v_date > v_today then raise exception 'A daily entry cannot be for a future date.'; end if;
  if v_mode not in ('add', 'set') then raise exception 'Unknown mode %', v_mode; end if;

  -- Worker
  if nullif(p_entry->>'employee_id', '') is not null then
    select * into v_emp from employees
     where id = (p_entry->>'employee_id')::uuid and organization_id = p_organization_id and archived_at is null;
    if not found then raise exception 'Worker not found.'; end if;
    update employees set
      phone = coalesce(nullif(phone, ''), nullif(p_entry->>'phone', '')),
      address = coalesce(nullif(address, ''), nullif(p_entry->>'address', ''))
    where id = v_emp.id
      and ((coalesce(phone, '') = '' and nullif(p_entry->>'phone', '') is not null)
        or (coalesce(address, '') = '' and nullif(p_entry->>'address', '') is not null));
  else
    if length(trim(coalesce(v_new->>'full_name', ''))) < 2 then raise exception 'The worker''s name is required.'; end if;
    if coalesce((v_new->>'daily_wage')::numeric, 0) <= 0 then raise exception 'A daily wage is required for a new worker.'; end if;
    perform pg_advisory_xact_lock(hashtext('employee_code:' || p_organization_id));
    select coalesce(employee_code_prefix, 'EMP') into v_prefix from company_settings where organization_id = p_organization_id;
    v_prefix := coalesce(v_prefix, 'EMP');
    select coalesce(max(substring(employee_code from '(\d{1,8})$')::int), 0) + 1 into v_seq
      from employees where organization_id = p_organization_id and employee_code like v_prefix || '-%';
    insert into employees (organization_id, employee_code, full_name, phone, address, trade, joining_date,
                           wage_method, base_rate, payment_preference, created_by, updated_by)
    values (p_organization_id, v_prefix || '-' || lpad(v_seq::text, greatest(4, length(v_seq::text)), '0'), trim(v_new->>'full_name'),
            nullif(v_new->>'phone', ''), nullif(v_new->>'address', ''), coalesce(nullif(trim(v_new->>'trade'), ''), 'Helper'),
            v_date, 'daily', (v_new->>'daily_wage')::numeric, 'cash', p_actor, p_actor)
    returning * into v_emp;
  end if;

  if v_project is not null and not exists (
    select 1 from projects where id = v_project and organization_id = p_organization_id and archived_at is null
  ) then raise exception 'Site not found.'; end if;

  -- The day itself. Details that are not mentioned keep their old value.
  insert into daily_entries (organization_id, employee_id, entry_date, project_id, site_name, work, days_planned,
                             coming_from, stay_details, notes, source, entered_by_name, created_by, updated_by)
  values (p_organization_id, v_emp.id, v_date, v_project,
          case when v_project is null then nullif(trim(p_entry->>'site_name'), '') end,
          nullif(trim(p_entry->>'work'), ''), v_days, nullif(trim(p_entry->>'coming_from'), ''),
          nullif(trim(p_entry->>'stay_details'), ''), nullif(trim(p_entry->>'notes'), ''),
          coalesce(p_entry->>'source', 'dashboard'), nullif(p_entry->>'entered_by_name', ''), p_actor, p_actor)
  on conflict (organization_id, employee_id, entry_date) do update set
    project_id = case when excluded.project_id is null and excluded.site_name is null then daily_entries.project_id else excluded.project_id end,
    site_name = case when excluded.project_id is null and excluded.site_name is null then daily_entries.site_name else excluded.site_name end,
    work = coalesce(excluded.work, daily_entries.work),
    days_planned = coalesce(excluded.days_planned, daily_entries.days_planned),
    coming_from = coalesce(excluded.coming_from, daily_entries.coming_from),
    stay_details = coalesce(excluded.stay_details, daily_entries.stay_details),
    notes = coalesce(excluded.notes, daily_entries.notes),
    updated_by = p_actor, updated_at = now()
  returning * into v_entry;

  -- In 'set' mode a key that is present but empty clears the field.
  if v_mode = 'set' then
    update daily_entries set
      project_id = case when p_entry ? 'project_id' or p_entry ? 'site_name' then v_project else project_id end,
      site_name = case when p_entry ? 'project_id' or p_entry ? 'site_name'
                       then case when v_project is null then nullif(trim(p_entry->>'site_name'), '') end else site_name end,
      work = case when p_entry ? 'work' then nullif(trim(p_entry->>'work'), '') else work end,
      days_planned = case when p_entry ? 'days_planned' then v_days else days_planned end,
      coming_from = case when p_entry ? 'coming_from' then nullif(trim(p_entry->>'coming_from'), '') else coming_from end,
      stay_details = case when p_entry ? 'stay_details' then nullif(trim(p_entry->>'stay_details'), '') else stay_details end,
      notes = case when p_entry ? 'notes' then nullif(trim(p_entry->>'notes'), '') else notes end
    where id = v_entry.id returning * into v_entry;
  end if;

  -- Money given that day
  foreach v_type in array array['transport', 'food', 'stay', 'other'] loop
    v_amount := nullif(p_entry->>v_type, '')::numeric;
    continue when v_amount is null;
    if v_amount < 0 or v_amount > 1000000 then raise exception 'The % amount does not look right.', v_type; end if;
    if v_mode = 'set' then
      select coalesce(sum(amount), 0) into v_current from expenses
       where daily_entry_id = v_entry.id and spend_type = v_type and archived_at is null and status not in ('rejected', 'reversed');
      continue when v_current = v_amount;
      if exists (select 1 from expenses where daily_entry_id = v_entry.id and spend_type = v_type
                   and archived_at is null and status = 'paid') then
        raise exception 'The % amount for % is already marked as paid. Reverse it in Expenses first.', v_type, v_emp.full_name;
      end if;
      update expenses set archived_at = now(), updated_by = p_actor
       where daily_entry_id = v_entry.id and spend_type = v_type and archived_at is null and status not in ('rejected', 'reversed');
    end if;
    continue when v_amount = 0;
    insert into expenses (organization_id, expense_date, amount, category_id, project_id, no_project_ack, payee_name,
                          description, payment_method, status, employee_id, daily_entry_id, spend_type,
                          entered_by, created_by, updated_by)
    values (p_organization_id, v_date, v_amount, fn_daily_spend_category(p_organization_id, v_type),
            v_entry.project_id, v_entry.project_id is null, v_emp.full_name,
            initcap(v_type) || ' for ' || v_emp.full_name, 'cash', 'submitted', v_emp.id, v_entry.id, v_type,
            p_actor, p_actor, p_actor);
  end loop;

  -- The site may have changed or only now been linked to a project.
  update expenses set project_id = v_entry.project_id, no_project_ack = (v_entry.project_id is null)
   where daily_entry_id = v_entry.id and status in ('submitted', 'approved') and archived_at is null
     and project_id is distinct from v_entry.project_id;

  -- Advance: recovered from wages through payroll, never an expense.
  v_amount := nullif(p_entry->>'advance', '')::numeric;
  if v_amount is not null then
    if v_amount < 0 or v_amount > 1000000 then raise exception 'The advance amount does not look right.'; end if;
    if v_mode = 'set' then
      select coalesce(sum(amount), 0) into v_current from employee_advances where daily_entry_id = v_entry.id and status <> 'written_off';
      if v_current is distinct from v_amount then
        for v_adv in select * from employee_advances where daily_entry_id = v_entry.id and status <> 'written_off' for update loop
          if v_adv.balance <> v_adv.amount then
            raise exception 'Part of this advance for % has already been recovered from wages, so it cannot be changed here.', v_emp.full_name;
          end if;
          update employee_advances set status = 'written_off', balance = 0, reason = 'Corrected daily entry' where id = v_adv.id;
        end loop;
      else
        v_amount := 0;
      end if;
    end if;
    if v_amount > 0 then
      insert into employee_advances (organization_id, employee_id, advance_date, amount, balance, reason, daily_entry_id, created_by)
      values (p_organization_id, v_emp.id, v_date, v_amount, v_amount, 'Given on ' || to_char(v_date, 'DD Mon YYYY'), v_entry.id, p_actor);
    end if;
  end if;

  -- A day at a known site also means: present that day (still needs approval
  -- before payroll uses it) and assigned there for the days mentioned.
  if v_entry.project_id is not null then
    update attendance set project_id = v_entry.project_id, assignment_id = null, updated_at = now()
     where organization_id = p_organization_id and employee_id = v_emp.id and attendance_date = v_date
       and payroll_period_id is null and project_id <> v_entry.project_id;
    update project_assignments set project_id = v_entry.project_id
     where organization_id = p_organization_id and employee_id = v_emp.id and status = 'active'
       and notes = 'From daily entry' and start_date = v_date and project_id <> v_entry.project_id;
    if not exists (select 1 from attendance where organization_id = p_organization_id and employee_id = v_emp.id and attendance_date = v_date) then
      select coalesce(standard_working_hours_per_day, 8) into v_hours from company_settings where organization_id = p_organization_id;
      perform fn_upsert_attendance_row(p_organization_id, v_emp.id, v_entry.project_id, null::uuid, v_date, null::text, null::time, null::time,
        'present', true, coalesce(v_hours, 8), 0::numeric, 'Full day from daily entry', null::text, p_actor);
    end if;
    if not exists (
      select 1 from project_assignments where employee_id = v_emp.id and status = 'active'
        and date_range && daterange(v_date, v_date + coalesce(v_entry.days_planned, 1) - 1, '[]')
    ) then
      perform fn_assign_worker(p_organization_id, v_entry.project_id, v_emp.id, coalesce(v_entry.work, v_emp.trade),
        v_date, v_date + coalesce(v_entry.days_planned, 1) - 1, null::text, null::uuid, null::numeric, null::text, null::numeric,
        null::text, v_entry.stay_details is not null, 'From daily entry', false, null::text, p_actor);
    end if;
  end if;

  return v_entry.id;
end;
$$;

-- Same as in 0021, plus drafts that delete a saved entry.
create or replace function fn_confirm_bot_draft(p_draft_id uuid, p_sender_name text) returns int
language plpgsql set search_path = public as $$
declare
  v_draft bot_drafts%rowtype;
  v_item jsonb;
  v_count int := 0;
begin
  select * into v_draft from bot_drafts where id = p_draft_id for update;
  if not found or v_draft.status <> 'pending' then return 0; end if;
  for v_item in select * from jsonb_array_elements(v_draft.payload->'entries') loop
    if v_item->>'mode' = 'delete' then
      -- Already gone (deleted in the dashboard meanwhile) is fine: that is what was asked for.
      perform fn_delete_daily_entry(v_draft.organization_id, d.id, null, p_sender_name) from daily_entries d
       where d.organization_id = v_draft.organization_id and d.employee_id = (v_item->>'employee_id')::uuid
         and d.entry_date = (v_item->>'entry_date')::date;
    else
      perform fn_save_daily_entry(v_draft.organization_id,
        v_item || jsonb_build_object('source', 'telegram', 'entered_by_name', p_sender_name), null);
    end if;
    v_count := v_count + 1;
  end loop;
  update bot_drafts set status = 'saved', updated_at = now() where id = p_draft_id;
  return v_count;
end;
$$;

-- `create or replace` keeps the access rights set in 0021; only the new one needs them.
revoke execute on function fn_delete_daily_entry(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function fn_delete_daily_entry(uuid, uuid, uuid, text) to authenticated, service_role;

notify pgrst, 'reload schema';
