-- ============================================================================
-- 0004_workforce.sql
-- Employees and worker assignments, including the database-level guarantee
-- that a worker cannot be unknowingly double-booked (acceptance criterion).
-- ============================================================================

create table employees (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  employee_code text not null,
  full_name text not null,
  phone text,
  alternate_phone text,
  address text,
  city text,
  state text,
  pincode text,
  emergency_contact_name text,
  emergency_contact_phone text,
  trade text not null,
  custom_trade text,
  skill_level text check (skill_level in ('helper','semi_skilled','skilled','highly_skilled','supervisor')),
  years_experience numeric(4,1),
  employment_type text not null default 'temporary' check (employment_type in (
    'permanent','temporary','contract','casual','subcontracted'
  )),
  joining_date date not null default current_date,
  leaving_date date,
  status text not null default 'available' check (status in (
    'active','inactive','available','on_project','on_leave'
  )),
  wage_method text not null check (wage_method in ('hourly','daily','monthly')),
  base_rate numeric(12,2) not null check (base_rate >= 0),
  overtime_multiplier_override numeric(4,2),
  default_shift text,
  bank_account_name text,
  bank_account_no text,
  bank_ifsc text,
  upi_id text,
  payment_preference text default 'bank' check (payment_preference in ('bank','upi','cash')),
  payroll_notes text,
  aadhaar_last4 text,
  pan_number text,
  photo_document_id uuid,
  notes text,
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (organization_id, employee_code),
  check (leaving_date is null or leaving_date >= joining_date)
);
create trigger trg_employees_updated_at before update on employees
  for each row execute function set_updated_at();
create index idx_employees_org_status on employees(organization_id, status) where archived_at is null;
create index idx_employees_trade on employees(organization_id, trade) where archived_at is null;
create index idx_employees_phone on employees(organization_id, phone);
create index idx_employees_name_trgm on employees using gin (full_name gin_trgm_ops);

-- Historical rate record so a payroll run always reflects the rate that was
-- actually in force at the time, even after the employee's current rate changes.
create table employee_wage_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null references employees(id) on delete cascade,
  wage_method text not null check (wage_method in ('hourly','daily','monthly')),
  rate numeric(12,2) not null check (rate >= 0),
  effective_from date not null,
  effective_to date,
  reason text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);
create index idx_wage_history_employee on employee_wage_history(employee_id, effective_from desc);

create table employee_skills (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null references employees(id) on delete cascade,
  skill_name text not null,
  certificate_number text,
  issuing_authority text,
  issue_date date,
  expiry_date date,
  notes text,
  created_at timestamptz not null default now()
);
create index idx_employee_skills_employee on employee_skills(employee_id);
create index idx_employee_skills_expiry on employee_skills(organization_id, expiry_date) where expiry_date is not null;

-- ----------------------------------------------------------------------------
-- project_assignments — one worker on one project for a date range.
-- date_range is a generated column purely so the EXCLUDE constraint below
-- can use it; application code still reads/writes start_date/end_date.
-- ----------------------------------------------------------------------------
create table project_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id),
  employee_id uuid not null references employees(id),
  trade_at_assignment text not null,
  start_date date not null,
  end_date date, -- null = ongoing
  shift text,
  supervisor_employee_id uuid references employees(id),
  billing_rate numeric(12,2),
  wage_method_override text check (wage_method_override in ('hourly','daily','monthly')),
  wage_rate_override numeric(12,2),
  transport_arrangement text,
  accommodation_provided boolean not null default false,
  notes text,
  status text not null default 'active' check (status in ('active','transferred','released','cancelled')),
  released_reason text,
  conflict_override boolean not null default false,
  conflict_override_reason text,
  date_range daterange generated always as (
    daterange(start_date, coalesce(end_date, 'infinity'::date), '[]')
  ) stored,
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create trigger trg_assignments_updated_at before update on project_assignments
  for each row execute function set_updated_at();
create index idx_assignments_project on project_assignments(project_id);
create index idx_assignments_employee on project_assignments(employee_id);
create index idx_assignments_dates on project_assignments(organization_id, start_date, end_date);

-- The acceptance-criterion guarantee: two ACTIVE, non-overridden assignments
-- for the same employee can never have overlapping date ranges. An
-- authorised user can still create an overlap by explicitly setting
-- conflict_override = true (captured with conflict_override_reason and
-- logged to audit_logs by fn_assign_worker), which is excluded from this
-- constraint by the WHERE clause.
alter table project_assignments
  add constraint excl_no_overlapping_active_assignment
  exclude using gist (employee_id with =, date_range with &&)
  where (status = 'active' and conflict_override = false);

create table assignment_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  project_assignment_id uuid not null references project_assignments(id),
  employee_id uuid not null references employees(id),
  event_type text not null check (event_type in (
    'created','transferred','released','rate_changed','extended','cancelled'
  )),
  from_project_id uuid references projects(id),
  to_project_id uuid references projects(id),
  event_date date not null default current_date,
  notes text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_assignment_history_assignment on assignment_history(project_assignment_id);
create index idx_assignment_history_employee on assignment_history(employee_id);
