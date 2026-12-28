-- ============================================================================
-- 0021_daily_entries_and_bot.sql
-- One row per worker per day (site, job, stay, money given), entered on the
-- Daily entry page or by the Telegram bot. Safe to run more than once.
--
-- Money is never stored on daily_entries itself. Transport/food/stay/other
-- are ordinary `expenses` rows and advances are ordinary `employee_advances`
-- rows, both linked back to the entry, so finance, project cost and payroll
-- keep a single source of truth.
-- ============================================================================

create table if not exists daily_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null references employees(id),
  entry_date date not null,
  project_id uuid references projects(id),
  site_name text,            -- what was typed, when it is not (yet) a project
  work text,                 -- job for that day
  days_planned int check (days_planned between 1 and 365),
  coming_from text,
  stay_details text,
  notes text,
  source text not null default 'dashboard' check (source in ('dashboard', 'telegram')),
  entered_by_name text,
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_id, entry_date)
);
create index if not exists idx_daily_entries_date on daily_entries(organization_id, entry_date);
create index if not exists idx_daily_entries_employee on daily_entries(employee_id, entry_date desc);

alter table expenses add column if not exists employee_id uuid references employees(id);
alter table expenses add column if not exists daily_entry_id uuid references daily_entries(id);
alter table expenses add column if not exists spend_type text;
alter table expenses drop constraint if exists expenses_spend_type_check;
alter table expenses add constraint expenses_spend_type_check
  check (spend_type in ('transport', 'food', 'stay', 'other'));
create index if not exists idx_expenses_daily_entry on expenses(daily_entry_id) where daily_entry_id is not null;

alter table employee_advances add column if not exists daily_entry_id uuid references daily_entries(id);
create index if not exists idx_employee_advances_daily_entry on employee_advances(daily_entry_id) where daily_entry_id is not null;

-- People allowed to write to the bot. A new chat starts inactive and is
-- switched on from Settings > Telegram bot.
create table if not exists bot_senders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  chat_id text not null unique,
  display_name text not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- What the bot has understood but the sender has not confirmed yet.
create table if not exists bot_drafts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  chat_id text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'saved', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists idx_bot_drafts_one_pending on bot_drafts(chat_id) where status = 'pending';

-- Every message once: a retry from Make.com gets the same reply back instead
-- of being processed again.
create table if not exists bot_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  chat_id text not null,
  message_id text not null,
  body text,
  reply jsonb,
  created_at timestamptz not null default now(),
  unique (chat_id, message_id)
);

-- ---- Access ----------------------------------------------------------------
alter table daily_entries enable row level security;
alter table bot_senders enable row level security;
alter table bot_drafts enable row level security;
alter table bot_messages enable row level security;

drop policy if exists daily_entries_select on daily_entries;
create policy daily_entries_select on daily_entries for select to authenticated using (organization_id = fn_current_org());
drop policy if exists daily_entries_insert on daily_entries;
create policy daily_entries_insert on daily_entries for insert to authenticated with check (organization_id = fn_current_org());
drop policy if exists daily_entries_update on daily_entries;
create policy daily_entries_update on daily_entries for update to authenticated
  using (organization_id = fn_current_org()) with check (organization_id = fn_current_org());

drop policy if exists bot_senders_select on bot_senders;
create policy bot_senders_select on bot_senders for select to authenticated using (organization_id = fn_current_org());
drop policy if exists bot_senders_update on bot_senders;
create policy bot_senders_update on bot_senders for update to authenticated
  using (organization_id = fn_current_org()) with check (organization_id = fn_current_org());

-- bot_drafts and bot_messages have no policies on purpose: only the bot's own
-- server route (service role) touches them.
revoke all on daily_entries, bot_senders, bot_drafts, bot_messages from public, anon, authenticated;
grant select, insert, update on daily_entries to authenticated;
grant select, update on bot_senders to authenticated;
grant select, insert, update on daily_entries, bot_senders, bot_drafts, bot_messages to service_role;

drop trigger if exists trg_audit_daily_entries on daily_entries;
create trigger trg_audit_daily_entries after insert or update or delete on daily_entries
  for each row execute function fn_audit_row();
drop trigger if exists trg_audit_bot_senders on bot_senders;
create trigger trg_audit_bot_senders after insert or update or delete on bot_senders
  for each row execute function fn_audit_row();

-- ---- Reading ---------------------------------------------------------------
create or replace view v_daily_entries with (security_invoker = true) as
select
  d.id, d.organization_id, d.employee_id, d.entry_date, d.project_id,
  coalesce(p.project_name, d.site_name) as site,
  d.site_name, d.work, d.days_planned, d.coming_from, d.stay_details, d.notes,
  d.source, d.entered_by_name, d.created_at,
  e.full_name, e.employee_code, e.phone, e.trade,
  nullif(concat_ws(', ', nullif(e.address, ''), nullif(e.city, ''), nullif(e.state, ''), nullif(e.pincode, '')), '') as address,
  coalesce(x.transport, 0) as transport,
  coalesce(x.food, 0) as food,
  coalesce(x.stay, 0) as stay,
  coalesce(x.other, 0) as other,
  coalesce(adv.amount, 0) as advance,
  coalesce(x.total, 0) as total_expense,
  coalesce(x.to_approve, 0) as expenses_to_approve,
  a.status as attendance_status,
  (a.id is not null and a.approved_at is null) as attendance_to_approve
from daily_entries d
join employees e on e.id = d.employee_id
left join projects p on p.id = d.project_id
left join attendance a on a.organization_id = d.organization_id and a.employee_id = d.employee_id and a.attendance_date = d.entry_date
left join lateral (
  select
    sum(amount) filter (where spend_type = 'transport') as transport,
    sum(amount) filter (where spend_type = 'food') as food,
    sum(amount) filter (where spend_type = 'stay') as stay,
    sum(amount) filter (where spend_type = 'other') as other,
    sum(amount) as total,
    count(*) filter (where status = 'submitted') as to_approve
  from expenses where daily_entry_id = d.id and archived_at is null and status not in ('rejected', 'reversed')
) x on true
left join lateral (
  select sum(amount) as amount from employee_advances where daily_entry_id = d.id and status <> 'written_off'
) adv on true;
revoke all on v_daily_entries from public, anon, authenticated;
grant select on v_daily_entries to authenticated, service_role;

-- ---- Writing ---------------------------------------------------------------
-- Finds the category used for a kind of spending, creating it if the company
-- has none with a matching name.
create or replace function fn_daily_spend_category(p_organization_id uuid, p_spend_type text) returns uuid
language plpgsql set search_path = public as $$
declare
  v_names text[] := case p_spend_type
    when 'transport' then array['Vehicle / Transport', 'Transport', 'Taxi and Local Travel']
    when 'food' then array['Food and Worker Meals', 'Food']
    when 'stay' then array['Accommodation', 'Stay']
    else array['Miscellaneous', 'Other'] end;
  v_id uuid;
begin
  select c.id into v_id from expense_categories c
   where c.organization_id = p_organization_id and c.archived_at is null and c.name = any(v_names)
   order by array_position(v_names, c.name) limit 1;
  if v_id is null then
    insert into expense_categories (organization_id, name, is_miscellaneous)
    values (p_organization_id, v_names[1], p_spend_type = 'other') returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- Saves one worker's day in a single transaction. p_entry keys:
--   employee_id, or new_employee {full_name, phone, address, trade, daily_wage}
--   entry_date (required), project_id, site_name, work, days_planned,
--   coming_from, stay_details, notes, phone, address
--   transport, food, stay, other, advance   (numbers)
--   mode: 'add'  money is added to what the day already has (bot messages)
--         'set'  money given here replaces what the day has; keys that are
--                missing are left alone (corrections and the edit form)
--   source, entered_by_name
-- Runs with the caller's rights, so RLS applies to dashboard users. The
-- explicit organization checks cover the bot, whose role bypasses RLS.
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
                   and archived_at is null and status in ('approved', 'paid')) then
        raise exception 'The % amount for % is already approved. Reverse it in Expenses first.', v_type, v_emp.full_name;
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
   where daily_entry_id = v_entry.id and status = 'submitted' and archived_at is null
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
       and approved_at is null and payroll_period_id is null and project_id <> v_entry.project_id;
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

-- One click for the whole day: approves its expenses and attendance.
create or replace function fn_approve_daily_entries(p_organization_id uuid, p_date date, p_actor uuid) returns int
language plpgsql set search_path = public as $$
declare
  v_id uuid;
  v_count int := 0;
  v_attendance uuid[];
begin
  perform fn_assert_org_access(p_organization_id);
  for v_id in
    select x.id from expenses x join daily_entries d on d.id = x.daily_entry_id
     where d.organization_id = p_organization_id and d.entry_date = p_date and x.status = 'submitted' and x.archived_at is null
  loop
    perform fn_approve_expense(v_id, p_actor);
    v_count := v_count + 1;
  end loop;
  select array_agg(a.id) into v_attendance
    from attendance a join daily_entries d
      on d.organization_id = a.organization_id and d.employee_id = a.employee_id and d.entry_date = a.attendance_date
   where d.organization_id = p_organization_id and d.entry_date = p_date and a.approved_at is null;
  if v_attendance is not null then
    v_count := v_count + fn_approve_attendance(v_attendance, p_actor);
  end if;
  return v_count;
end;
$$;

-- Saves everything in a confirmed bot draft, once. A second YES (or a retry)
-- finds the draft no longer pending and returns 0.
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
    perform fn_save_daily_entry(v_draft.organization_id,
      v_item || jsonb_build_object('source', 'telegram', 'entered_by_name', p_sender_name), null);
    v_count := v_count + 1;
  end loop;
  update bot_drafts set status = 'saved', updated_at = now() where id = p_draft_id;
  return v_count;
end;
$$;

do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('fn_daily_spend_category', 'fn_save_daily_entry', 'fn_approve_daily_entries', 'fn_confirm_bot_draft')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end
$$;
grant execute on function fn_daily_spend_category(uuid, text), fn_save_daily_entry(uuid, jsonb, uuid),
  fn_approve_daily_entries(uuid, date, uuid) to authenticated;

-- PostgREST caches the schema; without this the new table can 404 briefly.
notify pgrst, 'reload schema';
