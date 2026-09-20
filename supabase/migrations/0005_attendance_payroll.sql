-- ============================================================================
-- 0005_attendance_payroll.sql
-- Attendance, payroll periods/entries, project cost allocation, advances.
-- ============================================================================

create table attendance (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null references employees(id),
  project_id uuid not null references projects(id),
  assignment_id uuid references project_assignments(id),
  attendance_date date not null,
  shift text,
  check_in time,
  check_out time,
  regular_hours numeric(5,2) not null default 0 check (regular_hours >= 0),
  overtime_hours numeric(5,2) not null default 0 check (overtime_hours >= 0),
  status text not null check (status in (
    'present','absent','half_day','paid_leave','unpaid_leave','weekly_off','holiday','sick_leave','not_scheduled'
  )),
  supervisor_note text,
  override_hours boolean not null default false,
  override_reason text,
  entered_by uuid references profiles(id),
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  payroll_period_id uuid, -- FK added below once payroll_periods exists; set when locked into a run
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_id, attendance_date)
);
create trigger trg_attendance_updated_at before update on attendance
  for each row execute function set_updated_at();
create index idx_attendance_project_date on attendance(project_id, attendance_date);
create index idx_attendance_employee_date on attendance(employee_id, attendance_date);
create index idx_attendance_org_date on attendance(organization_id, attendance_date);
create index idx_attendance_pending_approval on attendance(organization_id) where approved_at is null;

create table payroll_periods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  label text not null,
  start_date date not null,
  end_date date not null,
  payroll_day_rule text not null default 'calendar_days' check (payroll_day_rule in ('calendar_days','fixed_26','fixed_30')),
  status text not null default 'draft' check (status in (
    'draft','calculated','reviewed','approved','partially_paid','paid','locked'
  )),
  locked_at timestamptz,
  locked_by uuid references profiles(id),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, start_date, end_date),
  check (end_date >= start_date)
);
create trigger trg_payroll_periods_updated_at before update on payroll_periods
  for each row execute function set_updated_at();

alter table attendance add constraint fk_attendance_payroll_period foreign key (payroll_period_id) references payroll_periods(id);

create table payroll_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  payroll_period_id uuid not null references payroll_periods(id) on delete cascade,
  employee_id uuid not null references employees(id),
  wage_method text not null check (wage_method in ('hourly','daily','monthly')),
  rate_used numeric(12,2) not null,
  approved_units numeric(8,2) not null default 0, -- hours (hourly) or payable days (daily/monthly)
  base_pay numeric(14,2) not null default 0,
  overtime_units numeric(8,2) not null default 0,
  overtime_rate numeric(12,2) not null default 0,
  overtime_pay numeric(14,2) not null default 0,
  bonuses numeric(14,2) not null default 0,
  allowances numeric(14,2) not null default 0,
  reimbursements numeric(14,2) not null default 0,
  gross_earnings numeric(14,2) not null default 0,
  advances_recovered numeric(14,2) not null default 0,
  deductions numeric(14,2) not null default 0,
  statutory_pf numeric(14,2) not null default 0,
  statutory_esi numeric(14,2) not null default 0,
  statutory_pt numeric(14,2) not null default 0,
  statutory_tds numeric(14,2) not null default 0,
  other_recoveries numeric(14,2) not null default 0,
  net_pay numeric(14,2) not null default 0,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','partial','paid')),
  paid_amount numeric(14,2) not null default 0,
  payment_reference text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (payroll_period_id, employee_id)
);
create trigger trg_payroll_entries_updated_at before update on payroll_entries
  for each row execute function set_updated_at();
create index idx_payroll_entries_period on payroll_entries(payroll_period_id);
create index idx_payroll_entries_employee on payroll_entries(employee_id);

-- Splits one payroll entry's labour cost across the projects the employee
-- actually worked, in proportion to approved attendance (spec section 8).
-- project_id = null means unallocated overhead (e.g. bench time / leave pay).
create table payroll_entry_project_allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  payroll_entry_id uuid not null references payroll_entries(id) on delete cascade,
  project_id uuid references projects(id),
  units numeric(8,2) not null default 0,
  amount numeric(14,2) not null default 0
);
create index idx_payroll_alloc_entry on payroll_entry_project_allocations(payroll_entry_id);
create index idx_payroll_alloc_project on payroll_entry_project_allocations(project_id);

create table payroll_adjustments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  payroll_entry_id uuid not null references payroll_entries(id) on delete cascade,
  adjustment_type text not null check (adjustment_type in ('bonus','allowance','reimbursement','deduction','penalty','manual')),
  amount numeric(14,2) not null,
  reason text not null,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_payroll_adjustments_entry on payroll_adjustments(payroll_entry_id);

create table employee_advances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  employee_id uuid not null references employees(id),
  advance_date date not null default current_date,
  amount numeric(12,2) not null check (amount > 0),
  reason text,
  repayment_plan text,
  balance numeric(12,2) not null default 0, -- cached; maintained by fn_recalc_employee_advance_balance
  status text not null default 'active' check (status in ('active','fully_repaid','written_off')),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_employee_advances_employee on employee_advances(employee_id);

create table employee_advance_repayments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  employee_advance_id uuid not null references employee_advances(id),
  payroll_entry_id uuid references payroll_entries(id),
  amount numeric(12,2) not null check (amount > 0),
  repayment_date date not null default current_date,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_advance_repayments_advance on employee_advance_repayments(employee_advance_id);
