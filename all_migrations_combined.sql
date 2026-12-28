-- ============================================================
-- 0001_core.sql
-- ============================================================
-- ============================================================================
-- 0001_core.sql
-- Extensions, shared helper functions, and the organization/identity tables.
-- ============================================================================

create extension if not exists pgcrypto;
create extension if not exists btree_gist;   -- needed for the assignment overlap EXCLUDE constraint
create extension if not exists pg_trgm;      -- fuzzy matching for global search + duplicate-customer detection

-- ----------------------------------------------------------------------------
-- Shared trigger: keep updated_at current on every UPDATE.
-- ----------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- organizations — the tenant. v1 ships with exactly one row, but every
-- operational table below carries organization_id so a second company can
-- be added later without a schema change.
-- ----------------------------------------------------------------------------
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- company_settings — one row per organization. Everything an accountant
-- might need to change (tax behaviour, numbering, payroll defaults) lives
-- here rather than in code, per the spec's "must not hardcode legal
-- assumptions" instruction.
-- ----------------------------------------------------------------------------
create table company_settings (
  organization_id uuid primary key references organizations(id) on delete cascade,
  legal_name text not null,
  display_name text not null,
  logo_document_id uuid, -- FK added later once documents exists
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  state_code text,       -- 2-digit GST state code, e.g. '27' for Maharashtra
  pincode text,
  gstin text,
  pan text,
  phone text,
  email text,
  website text,
  bank_name text,
  bank_account_name text,
  bank_account_no text,
  bank_ifsc text,
  bank_branch text,
  upi_id text,
  default_payment_terms text default 'Due within 30 days',
  default_quotation_validity_days int not null default 30,
  authorised_signatory_name text,
  authorised_signatory_designation text,
  invoice_prefix text not null default 'INV',
  quotation_prefix text not null default 'QTN',
  purchase_order_prefix text not null default 'PO',
  credit_note_prefix text not null default 'CN',
  employee_code_prefix text not null default 'EMP',
  project_code_prefix text not null default 'PRJ',
  item_code_prefix text not null default 'ITM',
  financial_year_start_month int not null default 4 check (financial_year_start_month between 1 and 12),
  gst_enabled boolean not null default true,
  default_gst_rate numeric(5,2) not null default 18.00,
  gst_rate_options numeric(5,2)[] not null default array[0, 5, 12, 18, 28]::numeric(5,2)[],
  overtime_multiplier numeric(4,2) not null default 1.50,
  monthly_payroll_day_rule text not null default 'calendar_days'
    check (monthly_payroll_day_rule in ('calendar_days','fixed_26','fixed_30')),
  standard_working_hours_per_day numeric(4,2) not null default 8.00,
  half_day_hours_threshold numeric(4,2) not null default 4.00,
  half_day_pay_fraction numeric(3,2) not null default 0.50,
  payable_leave_statuses text[] not null default array['present','paid_leave','holiday','weekly_off'],
  statutory_pf_enabled boolean not null default false,
  statutory_pf_employee_percent numeric(5,2) not null default 0,
  statutory_esi_enabled boolean not null default false,
  statutory_esi_employee_percent numeric(5,2) not null default 0,
  statutory_pt_enabled boolean not null default false,
  statutory_tds_enabled boolean not null default false,
  low_stock_default_reorder_level numeric(12,2) not null default 5,
  budget_alert_thresholds int[] not null default array[75, 90, 100],
  shared_login_warning_acknowledged boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_company_settings_updated_at before update on company_settings
  for each row execute function set_updated_at();

-- ----------------------------------------------------------------------------
-- profiles — one per Supabase Auth user (auth.users.id). All five v1 users
-- get role = 'admin'; the column is ready for future Owner/Accountant/HR/
-- Site Supervisor roles without a schema change.
-- ----------------------------------------------------------------------------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid not null references organizations(id),
  display_name text not null,
  email text not null,
  phone text,
  role text not null default 'admin' check (role in ('admin','owner','accountant','hr','site_supervisor')),
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_profiles_updated_at before update on profiles
  for each row execute function set_updated_at();
create index idx_profiles_org on profiles(organization_id);

-- ----------------------------------------------------------------------------
-- document_number_sequences — atomic per-org/per-type/per-financial-year
-- counters. fn_next_document_number() (0009) does
--   UPDATE ... SET last_number = last_number + 1 RETURNING last_number
-- which takes a row lock, so concurrent requests never get the same number.
-- ----------------------------------------------------------------------------
create table document_number_sequences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  doc_type text not null check (doc_type in ('invoice','quotation','purchase_order','credit_note','employee','project','inventory_item')),
  financial_year text not null, -- e.g. '2026-27'; '' for sequences that don't reset yearly
  prefix text not null,
  last_number int not null default 0,
  unique (organization_id, doc_type, financial_year)
);


-- ============================================================
-- 0002_crm_projects.sql
-- ============================================================
-- ============================================================================
-- 0002_crm_projects.sql
-- Leads, sales activities, customers, and the project workspace tables.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- customers
-- ----------------------------------------------------------------------------
create table customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  legal_name text not null,
  display_name text not null,
  gstin text,
  pan text,
  billing_address_line1 text,
  billing_address_line2 text,
  billing_city text,
  billing_state text,
  billing_state_code text,
  billing_pincode text,
  shipping_same_as_billing boolean not null default true,
  shipping_address_line1 text,
  shipping_address_line2 text,
  shipping_city text,
  shipping_state text,
  shipping_state_code text,
  shipping_pincode text,
  payment_terms_days int not null default 30,
  credit_period_days int not null default 30,
  opening_balance numeric(14,2) not null default 0,
  status text not null default 'active' check (status in ('active','inactive')),
  notes text,
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create trigger trg_customers_updated_at before update on customers
  for each row execute function set_updated_at();
create index idx_customers_org on customers(organization_id) where archived_at is null;
create index idx_customers_gstin on customers(organization_id, gstin);
create index idx_customers_name_trgm on customers using gin (display_name gin_trgm_ops);

create table customer_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  customer_id uuid not null references customers(id) on delete cascade,
  name text not null,
  designation text,
  phone text,
  email text,
  is_primary boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);
create index idx_customer_contacts_customer on customer_contacts(customer_id) where archived_at is null;

-- ----------------------------------------------------------------------------
-- leads + sales_activities
-- ----------------------------------------------------------------------------
create table leads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  company_name text not null,
  contact_person text,
  phone text,
  email text,
  address text,
  city text,
  state text,
  pincode text,
  source text,
  referral text,
  service_required text check (service_required in ('manpower','fixed_project','hybrid','maintenance','other')),
  estimated_value numeric(14,2),
  expected_start_date date,
  assigned_to uuid references profiles(id),
  stage text not null default 'new_lead' check (stage in (
    'new_lead','contacted','requirement_received','site_visit','quotation_preparing',
    'quotation_sent','negotiation','won','lost','on_hold'
  )),
  next_follow_up_date date,
  lost_reason text,
  notes text,
  converted_customer_id uuid references customers(id),
  converted_project_id uuid, -- FK added in 0002 after projects table exists (see below)
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create trigger trg_leads_updated_at before update on leads
  for each row execute function set_updated_at();
create index idx_leads_org_stage on leads(organization_id, stage) where archived_at is null;
create index idx_leads_follow_up on leads(organization_id, next_follow_up_date) where archived_at is null and stage not in ('won','lost');

create table sales_activities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  lead_id uuid references leads(id) on delete cascade,
  customer_id uuid references customers(id) on delete cascade,
  activity_type text not null check (activity_type in ('call','meeting','note','email','site_visit','follow_up_task')),
  subject text,
  notes text,
  activity_date timestamptz not null default now(),
  due_date date,
  done boolean not null default false,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  check (lead_id is not null or customer_id is not null)
);
create index idx_sales_activities_lead on sales_activities(lead_id);
create index idx_sales_activities_customer on sales_activities(customer_id);

-- ----------------------------------------------------------------------------
-- projects — the "project workspace" the whole app is organized around.
-- ----------------------------------------------------------------------------
create table projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  project_code text not null,
  project_name text not null,
  customer_id uuid not null references customers(id),
  customer_contact_id uuid references customer_contacts(id),
  site_address text,
  site_city text,
  site_state text,
  site_pincode text,
  place_of_supply_state text not null,
  project_type text not null check (project_type in (
    'manpower_supply','fixed_price','milestone','rate_quantity','maintenance','hybrid'
  )),
  description text,
  scope_of_work text,
  status text not null default 'draft' check (status in (
    'draft','awaiting_approval','upcoming','active','on_hold','at_risk','completed','closed','cancelled'
  )),
  priority text not null default 'medium' check (priority in ('low','medium','high','critical')),
  tags text[] not null default '{}',
  contract_number text,
  contract_date date,
  work_order_number text,
  work_order_date date,
  start_date date,
  planned_end_date date,
  actual_end_date date,
  project_manager_id uuid references profiles(id),
  contract_value_excl_gst numeric(14,2) not null default 0,
  gst_rate numeric(5,2) not null default 0,
  planned_budget numeric(14,2) not null default 0,
  billing_method text not null default 'fixed' check (billing_method in (
    'hourly','daily','monthly','milestone','quantity','fixed'
  )),
  payment_terms text,
  retention_percent numeric(5,2) not null default 0,
  progress_percent numeric(5,2) not null default 0,
  progress_measurement_method text,
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (organization_id, project_code),
  check (planned_end_date is null or start_date is null or planned_end_date >= start_date)
);
create trigger trg_projects_updated_at before update on projects
  for each row execute function set_updated_at();
create index idx_projects_org_status on projects(organization_id, status) where archived_at is null;
create index idx_projects_customer on projects(customer_id) where archived_at is null;
create index idx_projects_name_trgm on projects using gin (project_name gin_trgm_ops);

alter table leads add constraint fk_leads_converted_project foreign key (converted_project_id) references projects(id);

create table project_staffing_requirements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  trade text not null,
  required_count int not null default 0 check (required_count >= 0),
  notes text,
  created_at timestamptz not null default now()
);
create index idx_staffing_req_project on project_staffing_requirements(project_id);

create table project_milestones (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  title text not null,
  description text,
  planned_date date,
  actual_date date,
  status text not null default 'pending' check (status in ('pending','in_progress','completed','delayed')),
  sequence int not null default 0,
  weight_percent numeric(5,2) not null default 0,
  responsible_person_id uuid references profiles(id),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_milestones_updated_at before update on project_milestones
  for each row execute function set_updated_at();
create index idx_milestones_project on project_milestones(project_id);

create table project_progress_updates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  milestone_id uuid references project_milestones(id),
  update_date date not null default current_date,
  progress_percent numeric(5,2),
  quantity_completed numeric(14,2),
  quantity_unit text,
  notes text,
  blockers text,
  responsible_person_id uuid references profiles(id),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_progress_updates_project on project_progress_updates(project_id, update_date desc);

-- Company funds earmarked internally for a project. This is NOT an expense
-- and must never appear in expense/profit views (spec section 9).
create table project_funding_allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  project_id uuid not null references projects(id) on delete cascade,
  financial_account_id uuid, -- FK added in 0004 once financial_accounts exists
  amount numeric(14,2) not null check (amount > 0),
  allocation_date date not null default current_date,
  notes text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_funding_allocations_project on project_funding_allocations(project_id);


-- ============================================================
-- 0003_commercial.sql
-- ============================================================
-- ============================================================================
-- 0003_commercial.sql
-- Quotations, invoices, payments, customer advances, credit notes.
--
-- Cached totals in this file (amount_paid, balance_due, advance_applied,
-- balance on customer_advances, allocated_total on payments) are written
-- ONLY by the functions in 0012_functions_finance.sql
-- (fn_recalc_invoice_totals, fn_recalc_advance_balance,
-- fn_recalc_payment_totals), called at the end of every mutation that can
-- affect them. v_customer_receivables (0013) recomputes the same figures
-- from first principles for drift detection.
-- ============================================================================

create table quotations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  quotation_number text not null default ('DRAFT-' || left(gen_random_uuid()::text, 8)), -- replaced with a real sequential number when sent, by fn_send_quotation
  customer_id uuid not null references customers(id),
  project_id uuid references projects(id),
  lead_id uuid references leads(id),
  quotation_date date not null default current_date,
  valid_until date,
  status text not null default 'draft' check (status in (
    'draft','sent','viewed','accepted','rejected','expired','converted'
  )),
  scope text,
  exclusions text,
  payment_terms text,
  notes text,
  subtotal numeric(14,2) not null default 0,
  discount_total numeric(14,2) not null default 0,
  taxable_value numeric(14,2) not null default 0,
  tax_total numeric(14,2) not null default 0,
  round_off numeric(6,2) not null default 0,
  grand_total numeric(14,2) not null default 0,
  converted_project_id uuid references projects(id),
  converted_invoice_id uuid, -- FK added below after invoices exists
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (organization_id, quotation_number)
);
create trigger trg_quotations_updated_at before update on quotations
  for each row execute function set_updated_at();
create index idx_quotations_customer on quotations(customer_id) where archived_at is null;
create index idx_quotations_project on quotations(project_id) where archived_at is null;
create index idx_quotations_status on quotations(organization_id, status) where archived_at is null;

create table quotation_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  quotation_id uuid not null references quotations(id) on delete cascade,
  sr_no int not null,
  description text not null,
  hsn_sac text,
  quantity numeric(14,3) not null default 1 check (quantity > 0),
  unit text not null default 'nos',
  rate numeric(14,2) not null default 0,
  discount_percent numeric(5,2) not null default 0,
  taxable_value numeric(14,2) not null default 0,
  gst_rate numeric(5,2) not null default 0,
  gst_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0
);
create index idx_quotation_items_quotation on quotation_items(quotation_id);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  invoice_number text not null default ('DRAFT-' || left(gen_random_uuid()::text, 8)), -- replaced with a real sequential number when issued, by fn_issue_invoice
  invoice_date date not null default current_date,
  due_date date,
  customer_id uuid not null references customers(id),
  project_id uuid references projects(id),
  billing_name text not null,
  billing_address text,
  customer_gstin text,
  place_of_supply_state text not null,
  work_order_reference text,
  tax_type text not null default 'intra_state' check (tax_type in ('intra_state','inter_state','exempt')),
  status text not null default 'draft' check (status in (
    'draft','issued','partially_paid','paid','overdue','cancelled','credit_adjusted'
  )),
  subtotal numeric(14,2) not null default 0,
  discount_total numeric(14,2) not null default 0,
  taxable_value numeric(14,2) not null default 0,
  cgst_amount numeric(14,2) not null default 0,
  sgst_amount numeric(14,2) not null default 0,
  igst_amount numeric(14,2) not null default 0,
  tax_total numeric(14,2) not null default 0,
  round_off numeric(6,2) not null default 0,
  grand_total numeric(14,2) not null default 0,
  amount_paid numeric(14,2) not null default 0,       -- cached, see file header
  advance_applied numeric(14,2) not null default 0,    -- cached, see file header
  balance_due numeric(14,2) not null default 0,        -- cached, see file header
  notes text,
  cancelled_reason text,
  tax_override_reason text, -- required when tax_type is manually corrected against the place-of-supply default
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (organization_id, invoice_number)
);
create trigger trg_invoices_updated_at before update on invoices
  for each row execute function set_updated_at();
create index idx_invoices_customer on invoices(customer_id) where archived_at is null;
create index idx_invoices_project on invoices(project_id) where archived_at is null;
create index idx_invoices_status on invoices(organization_id, status) where archived_at is null;
create index idx_invoices_due_date on invoices(organization_id, due_date) where status in ('issued','partially_paid','overdue');

alter table quotations add constraint fk_quotations_converted_invoice foreign key (converted_invoice_id) references invoices(id);

create table invoice_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  invoice_id uuid not null references invoices(id) on delete cascade,
  sr_no int not null,
  description text not null,
  hsn_sac text,
  quantity numeric(14,3) not null default 1 check (quantity > 0),
  unit text not null default 'nos',
  rate numeric(14,2) not null default 0,
  discount_percent numeric(5,2) not null default 0,
  taxable_value numeric(14,2) not null default 0,
  gst_rate numeric(5,2) not null default 0,
  cgst_amount numeric(14,2) not null default 0,
  sgst_amount numeric(14,2) not null default 0,
  igst_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0
);
create index idx_invoice_items_invoice on invoice_items(invoice_id);

-- Customer money received before final settlement. A liability until
-- applied to an invoice via advance_applications; applying it must never
-- create a second cash receipt (spec section 9).
create table customer_advances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  customer_id uuid not null references customers(id),
  project_id uuid references projects(id),
  advance_date date not null default current_date,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash','bank_transfer','upi','cheque','card','other')),
  financial_account_id uuid, -- FK added in 0004
  reference_number text,
  amount_applied numeric(14,2) not null default 0, -- cached, see file header
  balance numeric(14,2) not null default 0,          -- cached, see file header
  status text not null default 'active' check (status in ('active','fully_applied','refunded')),
  notes text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);
create index idx_advances_customer on customer_advances(customer_id) where archived_at is null;
create index idx_advances_project on customer_advances(project_id) where archived_at is null;

create table advance_applications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  customer_advance_id uuid not null references customer_advances(id),
  invoice_id uuid not null references invoices(id),
  amount numeric(14,2) not null check (amount > 0),
  applied_date date not null default current_date,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_advance_applications_advance on advance_applications(customer_advance_id);
create index idx_advance_applications_invoice on advance_applications(invoice_id);

create table payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  customer_id uuid not null references customers(id),
  payment_date date not null default current_date,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash','bank_transfer','upi','cheque','card','other')),
  financial_account_id uuid, -- FK added in 0004
  reference_number text,
  notes text,
  allocated_total numeric(14,2) not null default 0,   -- cached, see file header
  unallocated_amount numeric(14,2) not null default 0, -- cached, see file header
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);
create index idx_payments_customer on payments(customer_id) where archived_at is null;

create table payment_allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  payment_id uuid not null references payments(id),
  invoice_id uuid not null references invoices(id),
  amount numeric(14,2) not null check (amount > 0),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_payment_allocations_payment on payment_allocations(payment_id);
create index idx_payment_allocations_invoice on payment_allocations(invoice_id);

create table credit_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  credit_note_number text not null,
  invoice_id uuid not null references invoices(id),
  customer_id uuid not null references customers(id),
  project_id uuid references projects(id),
  credit_note_date date not null default current_date,
  reason text not null,
  taxable_value numeric(14,2) not null default 0,
  tax_total numeric(14,2) not null default 0,
  grand_total numeric(14,2) not null default 0,
  status text not null default 'draft' check (status in ('draft','issued','cancelled')),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  unique (organization_id, credit_note_number)
);
create index idx_credit_notes_invoice on credit_notes(invoice_id);

create table credit_note_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  credit_note_id uuid not null references credit_notes(id) on delete cascade,
  description text not null,
  hsn_sac text,
  quantity numeric(14,3) not null default 1,
  rate numeric(14,2) not null default 0,
  taxable_value numeric(14,2) not null default 0,
  gst_rate numeric(5,2) not null default 0,
  gst_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0
);


-- ============================================================
-- 0004_workforce.sql
-- ============================================================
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


-- ============================================================
-- 0005_attendance_payroll.sql
-- ============================================================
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


-- ============================================================
-- 0006_finance_procurement_inventory.sql
-- ============================================================
-- ============================================================================
-- 0006_finance_procurement_inventory.sql
-- Expenses, cash/bank accounts, vendors, purchase orders, inventory.
-- ============================================================================

create table expense_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  name text not null,
  parent_category_id uuid references expense_categories(id),
  is_miscellaneous boolean not null default false,
  is_system boolean not null default false,
  archived_at timestamptz,
  unique (organization_id, name, parent_category_id)
);
create index idx_expense_categories_org on expense_categories(organization_id) where archived_at is null;

create table financial_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  name text not null,
  account_type text not null check (account_type in ('cash','bank','upi')),
  account_number text,
  ifsc text,
  opening_balance numeric(14,2) not null default 0,
  current_balance numeric(14,2) not null default 0, -- cached; maintained by fn_post_account_transaction
  is_active boolean not null default true,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

alter table project_funding_allocations add constraint fk_funding_allocations_account foreign key (financial_account_id) references financial_accounts(id);
alter table customer_advances add constraint fk_advances_account foreign key (financial_account_id) references financial_accounts(id);
alter table payments add constraint fk_payments_account foreign key (financial_account_id) references financial_accounts(id);

-- Every cash movement, including transfers and project allocations, is
-- recorded here so account balances are always derivable. transaction_type
-- 'transfer_in'/'transfer_out'/'project_allocation' are explicitly excluded
-- from company profit views (spec: transfers/allocations are not expenses).
create table account_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  financial_account_id uuid not null references financial_accounts(id),
  transaction_date date not null default current_date,
  transaction_type text not null check (transaction_type in (
    'income','expense','transfer_in','transfer_out','project_allocation'
  )),
  amount numeric(14,2) not null check (amount > 0),
  related_table text,
  related_id uuid,
  counterparty_account_id uuid references financial_accounts(id),
  description text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_account_transactions_account on account_transactions(financial_account_id, transaction_date desc);
create index idx_account_transactions_related on account_transactions(related_table, related_id);

create table vendors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  legal_name text not null,
  display_name text not null,
  contact_person text,
  phone text,
  email text,
  gstin text,
  pan text,
  address text,
  materials_services_supplied text,
  payment_terms_days int default 30,
  bank_account_name text,
  bank_account_no text,
  bank_ifsc text,
  notes text,
  status text not null default 'active' check (status in ('active','inactive')),
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create trigger trg_vendors_updated_at before update on vendors
  for each row execute function set_updated_at();
create index idx_vendors_name_trgm on vendors using gin (display_name gin_trgm_ops);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  expense_date date not null default current_date,
  amount numeric(14,2) not null check (amount > 0),
  category_id uuid not null references expense_categories(id),
  subcategory_id uuid references expense_categories(id),
  project_id uuid references projects(id),
  vendor_id uuid references vendors(id),
  payee_name text,
  description text,
  quantity numeric(12,2),
  tax_amount numeric(12,2) not null default 0,
  payment_method text check (payment_method in ('cash','bank_transfer','upi','cheque','card','other')),
  paid_from_account_id uuid references financial_accounts(id),
  recurring_template_id uuid, -- FK added below once recurring_expense_templates exists
  is_recurring_instance boolean not null default false,
  status text not null default 'draft' check (status in ('draft','submitted','approved','paid','rejected','reversed')),
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  entered_by uuid references profiles(id),
  no_project_ack boolean not null default false,
  notes text,
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  check (project_id is not null or no_project_ack = true)
);
create trigger trg_expenses_updated_at before update on expenses
  for each row execute function set_updated_at();
create index idx_expenses_project on expenses(project_id) where archived_at is null;
create index idx_expenses_org_date on expenses(organization_id, expense_date) where archived_at is null;
create index idx_expenses_category on expenses(category_id);
create index idx_expenses_status on expenses(organization_id, status) where archived_at is null;

create table recurring_expense_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  name text not null,
  category_id uuid not null references expense_categories(id),
  project_id uuid references projects(id),
  amount numeric(14,2) not null check (amount > 0),
  frequency text not null check (frequency in ('weekly','monthly','quarterly','yearly')),
  start_date date not null,
  end_date date,
  next_due_date date not null,
  reminder_days_before int not null default 3,
  is_active boolean not null default true,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_recurring_expense_due on recurring_expense_templates(organization_id, next_due_date) where is_active = true;

alter table expenses add constraint fk_expenses_recurring_template foreign key (recurring_template_id) references recurring_expense_templates(id);

create table purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  po_number text not null default ('DRAFT-' || left(gen_random_uuid()::text, 8)), -- replaced with a real sequential number when sent, by fn_send_purchase_order
  vendor_id uuid not null references vendors(id),
  project_id uuid references projects(id),
  po_date date not null default current_date,
  expected_delivery_date date,
  status text not null default 'draft' check (status in ('draft','sent','partially_received','received','cancelled','closed')),
  subtotal numeric(14,2) not null default 0,
  tax_total numeric(14,2) not null default 0,
  grand_total numeric(14,2) not null default 0,
  notes text,
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (organization_id, po_number)
);
create trigger trg_purchase_orders_updated_at before update on purchase_orders
  for each row execute function set_updated_at();
create index idx_purchase_orders_vendor on purchase_orders(vendor_id);
create index idx_purchase_orders_project on purchase_orders(project_id);

create table inventory_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  item_code text not null,
  name text not null,
  item_type text not null check (item_type in ('tool','consumable','asset')),
  category text,
  brand_model text,
  serial_number text,
  unit text not null default 'nos',
  quantity_on_hand numeric(14,2) not null default 0,  -- cached, see 0011 fn_* comments
  quantity_issued numeric(14,2) not null default 0,    -- cached
  reorder_level numeric(14,2) not null default 0,
  purchase_price numeric(14,2),
  current_value numeric(14,2),
  supplier_vendor_id uuid references vendors(id),
  purchase_date date,
  warranty_expiry date,
  storage_location text,
  condition text not null default 'good' check (condition in ('good','fair','damaged','under_repair','retired')),
  qr_code_value text,
  photo_document_id uuid,
  notes text,
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (organization_id, item_code)
);
create trigger trg_inventory_items_updated_at before update on inventory_items
  for each row execute function set_updated_at();
create index idx_inventory_items_org_type on inventory_items(organization_id, item_type) where archived_at is null;
create index idx_inventory_items_low_stock on inventory_items(organization_id) where archived_at is null;
create index idx_inventory_items_name_trgm on inventory_items using gin (name gin_trgm_ops);

create table purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  purchase_order_id uuid not null references purchase_orders(id) on delete cascade,
  inventory_item_id uuid references inventory_items(id),
  description text not null,
  quantity numeric(14,2) not null check (quantity > 0),
  unit text not null default 'nos',
  rate numeric(14,2) not null default 0,
  tax_rate numeric(5,2) not null default 0,
  tax_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  quantity_received numeric(14,2) not null default 0
);
create index idx_po_items_po on purchase_order_items(purchase_order_id);

create table purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  purchase_order_id uuid references purchase_orders(id),
  vendor_id uuid not null references vendors(id),
  receipt_date date not null default current_date,
  receipt_number text,
  invoice_reference text,
  amount numeric(14,2) not null default 0,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','partial','paid')),
  amount_paid numeric(14,2) not null default 0,
  financial_account_id uuid references financial_accounts(id),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_purchase_receipts_po on purchase_receipts(purchase_order_id);
create index idx_purchase_receipts_vendor on purchase_receipts(vendor_id);

create table purchase_receipt_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  purchase_receipt_id uuid not null references purchase_receipts(id) on delete cascade,
  purchase_order_item_id uuid references purchase_order_items(id),
  inventory_item_id uuid references inventory_items(id),
  quantity_received numeric(14,2) not null check (quantity_received > 0),
  unit_cost numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0
);
create index idx_purchase_receipt_items_receipt on purchase_receipt_items(purchase_receipt_id);

create table inventory_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  inventory_item_id uuid not null references inventory_items(id),
  movement_type text not null check (movement_type in (
    'purchase','issue_to_project','issue_to_employee','return','transfer',
    'consume','adjust','damaged','lost','under_repair','retired','disposed'
  )),
  quantity numeric(14,2) not null check (quantity > 0),
  project_id uuid references projects(id),
  employee_custodian_id uuid references employees(id),
  from_location text,
  to_location text,
  unit_cost numeric(14,2),
  total_cost numeric(14,2),
  reason text,
  adjustment_direction text check (adjustment_direction in ('increase','decrease')), -- only used when movement_type = 'adjust'
  override_negative_stock boolean not null default false,
  related_purchase_receipt_id uuid references purchase_receipts(id),
  movement_date date not null default current_date,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_inventory_movements_item on inventory_movements(inventory_item_id, movement_date desc);
create index idx_inventory_movements_project on inventory_movements(project_id);
create index idx_inventory_movements_custodian on inventory_movements(employee_custodian_id);

create table maintenance_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  inventory_item_id uuid not null references inventory_items(id),
  scheduled_date date,
  completed_date date,
  cost numeric(12,2),
  description text,
  performed_by text,
  status text not null default 'scheduled' check (status in ('scheduled','in_progress','completed','cancelled')),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_maintenance_item on maintenance_records(inventory_item_id);


-- ============================================================
-- 0007_documents_ops.sql
-- ============================================================
-- ============================================================================
-- 0007_documents_ops.sql
-- Generic document storage, tasks, notifications, audit log.
--
-- documents.related_table/related_id is a polymorphic reference (Postgres
-- has no polymorphic FK) covering company, customer, project, employee,
-- vendor, expense, purchase, quotation, invoice, payment, inventory-item
-- and payroll levels, per spec section 13 — one table instead of twelve
-- near-identical join tables, consistent with the spec's own instruction
-- to "use project foreign keys consistently instead of creating a separate
-- table set" applied to documents generally. The spec's "employee_documents"
-- is this table filtered to related_table = 'employees'. Integrity is
-- enforced by the CHECK below plus application code; there is no
-- database-level FK across the polymorphic boundary.
-- ============================================================================

create table documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  related_table text not null check (related_table in (
    'company','customers','projects','employees','vendors','expenses',
    'purchase_orders','quotations','invoices','payments','inventory_items',
    'payroll_periods','project_progress_updates','leads'
  )),
  related_id uuid, -- null only when related_table = 'company'
  category text not null default 'other' check (category in (
    'contracts','work_orders','drawings','ids','certificates','invoices',
    'receipts','site_photos','attendance_proof','payroll','compliance','other'
  )),
  file_name text not null,
  storage_path text not null, -- path inside the private Supabase Storage bucket
  file_size_bytes bigint,
  mime_type text,
  description text,
  tags text[] not null default '{}',
  document_date date,
  expiry_date date,
  version int not null default 1,
  previous_version_id uuid references documents(id),
  uploaded_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  check (related_table = 'company' or related_id is not null)
);
create index idx_documents_related on documents(related_table, related_id) where archived_at is null;
create index idx_documents_org_category on documents(organization_id, category) where archived_at is null;
create index idx_documents_expiry on documents(organization_id, expiry_date) where expiry_date is not null and archived_at is null;
create index idx_documents_tags on documents using gin (tags);

alter table company_settings add constraint fk_company_settings_logo foreign key (logo_document_id) references documents(id);
alter table employees add constraint fk_employees_photo foreign key (photo_document_id) references documents(id);
alter table inventory_items add constraint fk_inventory_items_photo foreign key (photo_document_id) references documents(id);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  title text not null,
  description text,
  related_table text,
  related_id uuid,
  assigned_to uuid references profiles(id),
  due_date date,
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  status text not null default 'open' check (status in ('open','in_progress','done','cancelled')),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index idx_tasks_assigned on tasks(assigned_to, status);
create index idx_tasks_due on tasks(organization_id, due_date) where status not in ('done','cancelled');
create index idx_tasks_related on tasks(related_table, related_id);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  user_id uuid references profiles(id), -- null = visible to every user in the org
  notification_type text not null check (notification_type in (
    'invoice_due','invoice_overdue','project_end_date','milestone_delayed',
    'missing_attendance','payroll_review','payroll_payment','tool_return_due',
    'low_stock','document_expiry','recurring_expense_due','follow_up_task',
    'budget_threshold'
  )),
  title text not null,
  message text,
  related_table text,
  related_id uuid,
  severity text not null default 'info' check (severity in ('info','warning','critical')),
  is_read boolean not null default false,
  read_at timestamptz,
  is_dismissed boolean not null default false,
  created_at timestamptz not null default now()
);
create index idx_notifications_user_unread on notifications(user_id, is_read) where is_dismissed = false;
create index idx_notifications_org on notifications(organization_id, created_at desc);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  actor_id uuid references profiles(id),
  action text not null check (action in (
    'create','update','approve','reopen','reverse','archive','restore','upload','download','login','export','delete'
  )),
  table_name text not null,
  record_id uuid,
  reason text,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz not null default now()
);
create index idx_audit_logs_record on audit_logs(table_name, record_id);
create index idx_audit_logs_actor on audit_logs(actor_id, created_at desc);
create index idx_audit_logs_org_date on audit_logs(organization_id, created_at desc);


-- ============================================================
-- 0008_audit_triggers.sql
-- ============================================================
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


-- ============================================================
-- 0009_functions_numbering_assignments_attendance.sql
-- ============================================================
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


-- ============================================================
-- 0010_functions_payroll.sql
-- ============================================================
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


-- ============================================================
-- 0011_functions_inventory.sql
-- ============================================================
-- ============================================================================
-- 0011_functions_inventory.sql
-- Inventory movements. inventory_items.quantity_on_hand and
-- quantity_issued are cache columns maintained ONLY by
-- fn_apply_inventory_movement below (called by every public wrapper
-- function in this file) — never written directly by application code.
-- v_inventory_reconciliation (0013) independently sums inventory_movements
-- from scratch so drift between the cache and the ledger is detectable.
--
-- Model: quantity_on_hand = everything the company currently owns.
-- quantity_issued = the portion of quantity_on_hand currently out with a
-- project or employee. "Available" = quantity_on_hand - quantity_issued,
-- computed at read time. Named/serialized tools also carry a single
-- item-level `condition`; bulk consumables are tracked purely by quantity.
-- ============================================================================

create or replace function fn_apply_inventory_movement(
  p_organization_id uuid,
  p_inventory_item_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_project_id uuid,
  p_employee_custodian_id uuid,
  p_from_location text,
  p_to_location text,
  p_unit_cost numeric,
  p_reason text,
  p_adjustment_direction text,
  p_override_negative_stock boolean,
  p_related_purchase_receipt_id uuid,
  p_movement_date date,
  p_actor uuid
) returns uuid
language plpgsql
as $$
declare
  v_item record;
  v_new_on_hand numeric;
  v_new_issued numeric;
  v_movement_id uuid;
begin
  select * into v_item from inventory_items where id = p_inventory_item_id for update;
  if not found then raise exception 'Inventory item not found'; end if;

  v_new_on_hand := v_item.quantity_on_hand;
  v_new_issued := v_item.quantity_issued;

  if p_movement_type = 'purchase' then
    v_new_on_hand := v_item.quantity_on_hand + p_quantity;

  elsif p_movement_type in ('issue_to_project','issue_to_employee') then
    v_new_issued := v_item.quantity_issued + p_quantity;

  elsif p_movement_type in ('return','transfer') then
    v_new_issued := v_item.quantity_issued - p_quantity;

  elsif p_movement_type = 'consume' then
    v_new_on_hand := v_item.quantity_on_hand - p_quantity;
    v_new_issued := greatest(v_item.quantity_issued - p_quantity, 0);

  elsif p_movement_type in ('damaged','lost','retired','disposed') then
    v_new_on_hand := v_item.quantity_on_hand - p_quantity;
    v_new_issued := greatest(v_item.quantity_issued - p_quantity, 0);

  elsif p_movement_type = 'under_repair' then
    null; -- informational: logged as a movement, no quantity change (see file header)

  elsif p_movement_type = 'adjust' then
    if p_adjustment_direction = 'decrease' then
      v_new_on_hand := v_item.quantity_on_hand - p_quantity;
    else
      v_new_on_hand := v_item.quantity_on_hand + p_quantity;
    end if;
    if p_reason is null or length(trim(p_reason)) = 0 then
      raise exception 'A reason is required for a manual stock adjustment.';
    end if;

  else
    raise exception 'Unknown movement type: %', p_movement_type;
  end if;

  if (v_new_on_hand < 0 or v_new_issued < 0 or v_new_issued > v_new_on_hand) and not p_override_negative_stock then
    raise exception 'This movement would take % below zero or issue more than is owned (on hand %, issued %). Confirm the override explicitly to proceed anyway.',
      v_item.name, v_new_on_hand, v_new_issued;
  end if;

  update inventory_items
     set quantity_on_hand = greatest(v_new_on_hand, 0),
         quantity_issued = greatest(v_new_issued, 0),
         condition = case
           when p_movement_type = 'damaged' then 'damaged'
           when p_movement_type = 'under_repair' then 'under_repair'
           when p_movement_type = 'retired' then 'retired'
           else condition
         end,
         updated_by = p_actor
   where id = p_inventory_item_id;

  insert into inventory_movements (
    organization_id, inventory_item_id, movement_type, quantity, project_id, employee_custodian_id,
    from_location, to_location, unit_cost, total_cost, reason, adjustment_direction,
    override_negative_stock, related_purchase_receipt_id, movement_date, created_by
  ) values (
    p_organization_id, p_inventory_item_id, p_movement_type, p_quantity, p_project_id, p_employee_custodian_id,
    p_from_location, p_to_location, p_unit_cost, p_unit_cost * p_quantity, p_reason, p_adjustment_direction,
    coalesce(p_override_negative_stock, false), p_related_purchase_receipt_id, coalesce(p_movement_date, current_date), p_actor
  ) returning id into v_movement_id;

  if p_movement_type in ('damaged','lost','retired','disposed','under_repair') then
    insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
    values (p_organization_id, p_actor, 'update', 'inventory_items', p_inventory_item_id,
            format('%s: %s', p_movement_type, coalesce(p_reason, 'no reason given')));
  end if;

  return v_movement_id;
end;
$$;

create or replace function fn_receive_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_unit_cost numeric,
  p_related_purchase_receipt_id uuid, p_movement_date date, p_actor uuid
) returns uuid language sql as $$
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'purchase', p_quantity,
    null, null, null, null, p_unit_cost, null, null, false, p_related_purchase_receipt_id, p_movement_date, p_actor);
$$;

create or replace function fn_issue_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_project_id uuid,
  p_employee_custodian_id uuid, p_override_negative_stock boolean, p_reason text, p_actor uuid
) returns uuid language sql as $$
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id,
    case when p_employee_custodian_id is not null then 'issue_to_employee' else 'issue_to_project' end,
    p_quantity, p_project_id, p_employee_custodian_id, null, null, null, p_reason, null,
    coalesce(p_override_negative_stock, false), null, current_date, p_actor);
$$;

create or replace function fn_return_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_project_id uuid,
  p_employee_custodian_id uuid, p_reason text, p_actor uuid
) returns uuid language sql as $$
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'return', p_quantity,
    p_project_id, p_employee_custodian_id, null, null, null, p_reason, null, false, null, current_date, p_actor);
$$;

create or replace function fn_consume_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_project_id uuid,
  p_override_negative_stock boolean, p_reason text, p_actor uuid
) returns uuid language sql as $$
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'consume', p_quantity,
    p_project_id, null, null, null, null, p_reason, null, coalesce(p_override_negative_stock, false), null, current_date, p_actor);
$$;

create or replace function fn_transfer_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric,
  p_from_project_id uuid, p_to_project_id uuid, p_reason text, p_actor uuid
) returns uuid language plpgsql as $$
declare v_from_name text; v_to_name text; v_movement_id uuid;
begin
  select project_name into v_from_name from projects where id = p_from_project_id;
  select project_name into v_to_name from projects where id = p_to_project_id;
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'transfer', p_quantity,
    p_to_project_id, null, v_from_name, v_to_name, null, p_reason, null, false, null, current_date, p_actor)
  into v_movement_id;
  -- 'transfer' releases from the old project and re-issues to the new one in one ledger step
  perform fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'issue_to_project', p_quantity,
    p_to_project_id, null, v_from_name, v_to_name, null, p_reason, null, false, null, current_date, p_actor);
  return v_movement_id;
end;
$$;

create or replace function fn_adjust_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_direction text, p_reason text, p_actor uuid
) returns uuid language sql as $$
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'adjust', p_quantity,
    null, null, null, null, null, p_reason, p_direction, false, null, current_date, p_actor);
$$;

create or replace function fn_mark_inventory_condition(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_movement_type text,
  p_project_id uuid, p_employee_custodian_id uuid, p_reason text, p_actor uuid
) returns uuid language plpgsql as $$
declare v_movement_id uuid;
begin
  if p_movement_type not in ('damaged','lost','retired','disposed','under_repair') then
    raise exception 'Invalid condition movement type: %', p_movement_type;
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'A reason is required to mark an item %.', p_movement_type;
  end if;
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, p_movement_type, p_quantity,
    p_project_id, p_employee_custodian_id, null, null, null, p_reason, null, false, null, current_date, p_actor)
  into v_movement_id;

  if p_movement_type = 'under_repair' then
    insert into maintenance_records (organization_id, inventory_item_id, scheduled_date, description, status, created_by)
    values (p_organization_id, p_inventory_item_id, current_date, p_reason, 'scheduled', p_actor);
  end if;
  return v_movement_id;
end;
$$;


-- ============================================================
-- 0012_functions_finance.sql
-- ============================================================
-- ============================================================================
-- 0012_functions_finance.sql
-- Cash accounts, invoicing/payments/advances (the balance-critical path),
-- expenses, purchases-to-inventory, and lead/quotation conversions.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Cash ledger. transaction_type 'transfer_out'/'transfer_in' move money
-- between the company's own accounts; 'project_allocation' earmarks funds
-- to a project. Neither is ever read as an expense or as revenue (spec
-- section 9) — the reporting views in 0013 only ever look at 'income' and
-- 'expense' rows for the profit-and-loss numbers.
-- ----------------------------------------------------------------------------
create or replace function fn_post_account_transaction(
  p_organization_id uuid, p_account_id uuid, p_date date, p_type text, p_amount numeric,
  p_related_table text, p_related_id uuid, p_counterparty_account_id uuid, p_description text, p_actor uuid
) returns uuid
language plpgsql
as $$
declare v_id uuid;
begin
  insert into account_transactions (organization_id, financial_account_id, transaction_date, transaction_type, amount, related_table, related_id, counterparty_account_id, description, created_by)
  values (p_organization_id, p_account_id, coalesce(p_date, current_date), p_type, p_amount, p_related_table, p_related_id, p_counterparty_account_id, p_description, p_actor)
  returning id into v_id;

  update financial_accounts
     set current_balance = current_balance + case when p_type in ('income','transfer_in') then p_amount else -p_amount end
   where id = p_account_id;

  if p_type = 'transfer_out' and p_counterparty_account_id is not null then
    insert into account_transactions (organization_id, financial_account_id, transaction_date, transaction_type, amount, related_table, related_id, counterparty_account_id, description, created_by)
    values (p_organization_id, p_counterparty_account_id, coalesce(p_date, current_date), 'transfer_in', p_amount, p_related_table, p_related_id, p_account_id, p_description, p_actor);

    update financial_accounts set current_balance = current_balance + p_amount where id = p_counterparty_account_id;
  end if;

  return v_id;
end;
$$;

create or replace function fn_transfer_funds(
  p_organization_id uuid, p_from_account_id uuid, p_to_account_id uuid, p_amount numeric, p_date date, p_notes text, p_actor uuid
) returns void language sql as $$
  select fn_post_account_transaction(p_organization_id, p_from_account_id, p_date, 'transfer_out', p_amount, 'financial_accounts', p_to_account_id, p_to_account_id, p_notes, p_actor);
$$;

-- ----------------------------------------------------------------------------
-- Invoice/advance/payment cache recalculation — the single place these
-- three cached figures are ever written (see 0003 file header).
-- ----------------------------------------------------------------------------
create or replace function fn_recalc_invoice_totals(p_invoice_id uuid) returns void
language plpgsql as $$
declare
  v_paid numeric; v_advance numeric; v_grand numeric; v_status text; v_due date;
begin
  select coalesce(sum(amount), 0) into v_paid from payment_allocations where invoice_id = p_invoice_id;
  select coalesce(sum(amount), 0) into v_advance from advance_applications where invoice_id = p_invoice_id;
  select grand_total, status, due_date into v_grand, v_status, v_due from invoices where id = p_invoice_id;

  update invoices
     set amount_paid = v_paid,
         advance_applied = v_advance,
         balance_due = v_grand - v_paid - v_advance,
         status = case
           when status in ('draft','cancelled','credit_adjusted') then status
           when v_grand - v_paid - v_advance <= 0 then 'paid'
           when v_paid + v_advance > 0 then 'partially_paid'
           when v_due is not null and v_due < current_date then 'overdue'
           else 'issued'
         end
   where id = p_invoice_id;
end;
$$;

-- Guarantees amount_paid/advance_applied/balance_due are correct from the
-- moment an invoice row exists, no matter which code path created it
-- (a plain draft insert, fn_convert_quotation_to_invoice, a future import,
-- ...) rather than relying on every insert path to remember to call
-- fn_recalc_invoice_totals itself.
create or replace function fn_trg_invoice_after_insert() returns trigger
language plpgsql as $$
begin
  perform fn_recalc_invoice_totals(new.id);
  return new;
end;
$$;
create trigger trg_invoices_after_insert after insert on invoices
  for each row execute function fn_trg_invoice_after_insert();

create or replace function fn_recalc_advance_balance(p_advance_id uuid) returns void
language plpgsql as $$
declare v_applied numeric; v_amount numeric; v_status text;
begin
  select coalesce(sum(amount), 0) into v_applied from advance_applications where customer_advance_id = p_advance_id;
  select amount, status into v_amount, v_status from customer_advances where id = p_advance_id;
  update customer_advances
     set amount_applied = v_applied,
         balance = v_amount - v_applied,
         status = case when v_status = 'refunded' then 'refunded' when v_amount - v_applied <= 0 then 'fully_applied' else 'active' end
   where id = p_advance_id;
end;
$$;

create or replace function fn_recalc_payment_totals(p_payment_id uuid) returns void
language plpgsql as $$
declare v_allocated numeric; v_amount numeric;
begin
  select coalesce(sum(amount), 0) into v_allocated from payment_allocations where payment_id = p_payment_id;
  select amount into v_amount from payments where id = p_payment_id;
  update payments set allocated_total = v_allocated, unallocated_amount = v_amount - v_allocated where id = p_payment_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Recording a payment and allocating it across one or more invoices is one
-- atomic operation. p_allocations is an array of {"invoice_id":"...","amount":n}.
-- Guards: allocations can never exceed the payment total, and no single
-- allocation can exceed that invoice's current outstanding balance.
-- ----------------------------------------------------------------------------
create or replace function fn_record_payment(
  p_organization_id uuid, p_customer_id uuid, p_payment_date date, p_amount numeric, p_method text,
  p_account_id uuid, p_reference text, p_notes text, p_allocations jsonb, p_actor uuid
) returns uuid
language plpgsql as $$
declare
  v_payment_id uuid;
  v_alloc jsonb;
  v_running_total numeric := 0;
  v_invoice_id uuid;
  v_alloc_amount numeric;
  v_invoice_balance numeric;
  v_invoice_customer uuid;
begin
  insert into payments (organization_id, customer_id, payment_date, amount, payment_method, financial_account_id, reference_number, notes, created_by)
  values (p_organization_id, p_customer_id, coalesce(p_payment_date, current_date), p_amount, p_method, p_account_id, p_reference, p_notes, p_actor)
  returning id into v_payment_id;

  for v_alloc in select * from jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) loop
    v_invoice_id := (v_alloc->>'invoice_id')::uuid;
    v_alloc_amount := (v_alloc->>'amount')::numeric;
    v_running_total := v_running_total + v_alloc_amount;

    if v_running_total > p_amount then
      raise exception 'Allocated amount (%) exceeds the payment total (%).', v_running_total, p_amount;
    end if;

    select balance_due, customer_id into v_invoice_balance, v_invoice_customer from invoices where id = v_invoice_id for update;
    if v_invoice_customer <> p_customer_id then
      raise exception 'Invoice % does not belong to this customer.', v_invoice_id;
    end if;
    if v_alloc_amount > v_invoice_balance then
      raise exception 'Allocation (%) exceeds invoice %''s outstanding balance (%).', v_alloc_amount, v_invoice_id, v_invoice_balance;
    end if;

    insert into payment_allocations (organization_id, payment_id, invoice_id, amount, created_by)
    values (p_organization_id, v_payment_id, v_invoice_id, v_alloc_amount, p_actor);

    perform fn_recalc_invoice_totals(v_invoice_id);
  end loop;

  perform fn_recalc_payment_totals(v_payment_id);

  if p_account_id is not null then
    perform fn_post_account_transaction(p_organization_id, p_account_id, p_payment_date, 'income', p_amount, 'payments', v_payment_id, null, 'Customer payment', p_actor);
  end if;

  return v_payment_id;
end;
$$;

-- Applying an advance reduces the invoice balance WITHOUT creating a second
-- cash receipt — the cash was already posted when the advance itself was
-- recorded (fn_record_customer_advance).
create or replace function fn_apply_advance(p_advance_id uuid, p_invoice_id uuid, p_amount numeric, p_actor uuid) returns uuid
language plpgsql as $$
declare
  v_org uuid; v_advance_balance numeric; v_advance_customer uuid; v_invoice_balance numeric; v_invoice_customer uuid; v_id uuid;
begin
  select organization_id, balance, customer_id into v_org, v_advance_balance, v_advance_customer from customer_advances where id = p_advance_id for update;
  select balance_due, customer_id into v_invoice_balance, v_invoice_customer from invoices where id = p_invoice_id for update;

  if v_advance_customer <> v_invoice_customer then
    raise exception 'This advance belongs to a different customer than the invoice.';
  end if;
  if p_amount > v_advance_balance then
    raise exception 'Amount (%) exceeds the advance''s remaining balance (%).', p_amount, v_advance_balance;
  end if;
  if p_amount > v_invoice_balance then
    raise exception 'Amount (%) exceeds the invoice''s outstanding balance (%).', p_amount, v_invoice_balance;
  end if;

  insert into advance_applications (organization_id, customer_advance_id, invoice_id, amount, created_by)
  values (v_org, p_advance_id, p_invoice_id, p_amount, p_actor)
  returning id into v_id;

  perform fn_recalc_advance_balance(p_advance_id);
  perform fn_recalc_invoice_totals(p_invoice_id);
  return v_id;
end;
$$;

create or replace function fn_record_customer_advance(
  p_organization_id uuid, p_customer_id uuid, p_project_id uuid, p_date date, p_amount numeric,
  p_method text, p_account_id uuid, p_reference text, p_notes text, p_actor uuid
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into customer_advances (organization_id, customer_id, project_id, advance_date, amount, payment_method, financial_account_id, reference_number, balance, notes, created_by)
  values (p_organization_id, p_customer_id, p_project_id, coalesce(p_date, current_date), p_amount, p_method, p_account_id, p_reference, p_amount, p_notes, p_actor)
  returning id into v_id;

  if p_account_id is not null then
    perform fn_post_account_transaction(p_organization_id, p_account_id, p_date, 'income', p_amount, 'customer_advances', v_id, null, 'Customer advance received', p_actor);
  end if;
  return v_id;
end;
$$;

-- Internal earmark of company funds to a project. Not an expense (spec
-- section 9) — excluded from v_company_overview's spend figures.
create or replace function fn_allocate_project_funding(
  p_organization_id uuid, p_project_id uuid, p_account_id uuid, p_amount numeric, p_date date, p_notes text, p_actor uuid
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into project_funding_allocations (organization_id, project_id, financial_account_id, amount, allocation_date, notes, created_by)
  values (p_organization_id, p_project_id, p_account_id, p_amount, coalesce(p_date, current_date), p_notes, p_actor)
  returning id into v_id;

  if p_account_id is not null then
    perform fn_post_account_transaction(p_organization_id, p_account_id, p_date, 'project_allocation', p_amount, 'project_funding_allocations', v_id, null, 'Funds allocated to project', p_actor);
  end if;
  return v_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Expenses: draft -> submitted -> approved -> paid, with reject/reverse.
-- Any of the five users may approve (spec: "approvals may be performed by
-- any active user, but the approver and timestamp must be recorded").
-- ----------------------------------------------------------------------------
create or replace function fn_approve_expense(p_expense_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_status text;
begin
  select status into v_status from expenses where id = p_expense_id for update;
  if v_status not in ('draft','submitted') then
    raise exception 'Only a draft or submitted expense can be approved (current status: %).', v_status;
  end if;
  update expenses set status = 'approved', approved_by = p_actor, approved_at = now() where id = p_expense_id;
end;
$$;

create or replace function fn_mark_expense_paid(p_expense_id uuid, p_account_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_status text; v_org uuid; v_amount numeric; v_project_id uuid; v_description text;
begin
  select status, organization_id, amount, project_id, description into v_status, v_org, v_amount, v_project_id, v_description
  from expenses where id = p_expense_id for update;
  if v_status <> 'approved' then
    raise exception 'Only an approved expense can be marked paid (current status: %).', v_status;
  end if;
  update expenses set status = 'paid', paid_from_account_id = coalesce(p_account_id, paid_from_account_id) where id = p_expense_id;
  if p_account_id is not null then
    perform fn_post_account_transaction(v_org, p_account_id, current_date, 'expense', v_amount, 'expenses', p_expense_id, null, coalesce(v_description, 'Expense payment'), p_actor);
  end if;
end;
$$;

create or replace function fn_reject_expense(p_expense_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'A reason is required to reject an expense.'; end if;
  select organization_id into v_org from expenses where id = p_expense_id;
  update expenses set status = 'rejected' where id = p_expense_id;
  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'reverse', 'expenses', p_expense_id, p_reason);
end;
$$;

-- Reversing a paid expense posts an offsetting cash-in so the account
-- balance stays correct, and requires a reason (financial records are
-- never silently altered — spec section 17).
create or replace function fn_reverse_expense(p_expense_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql as $$
declare v_status text; v_org uuid; v_account uuid; v_amount numeric;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'A reason is required to reverse an expense.'; end if;
  select status, organization_id, paid_from_account_id, amount into v_status, v_org, v_account, v_amount from expenses where id = p_expense_id for update;
  if v_status <> 'paid' then raise exception 'Only a paid expense can be reversed (current status: %).', v_status; end if;

  update expenses set status = 'reversed' where id = p_expense_id;
  if v_account is not null then
    perform fn_post_account_transaction(v_org, v_account, current_date, 'income', v_amount, 'expenses', p_expense_id, null, 'Reversal of expense', p_actor);
  end if;
  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'reverse', 'expenses', p_expense_id, p_reason);
end;
$$;

-- A scheduled recurring item is not a paid expense until a human confirms
-- it (spec section 9). This creates the real expenses row and advances
-- next_due_date; the normal approve/pay flow still applies to it.
create or replace function fn_confirm_recurring_expense(p_template_id uuid, p_actor uuid) returns uuid
language plpgsql as $$
declare v_t record; v_expense_id uuid; v_next date;
begin
  select * into v_t from recurring_expense_templates where id = p_template_id for update;
  if not found then raise exception 'Recurring expense template not found'; end if;

  insert into expenses (organization_id, expense_date, amount, category_id, project_id, description, status, recurring_template_id, is_recurring_instance, entered_by, no_project_ack, created_by)
  values (v_t.organization_id, v_t.next_due_date, v_t.amount, v_t.category_id, v_t.project_id, v_t.name, 'submitted', p_template_id, true, p_actor, v_t.project_id is null, p_actor)
  returning id into v_expense_id;

  v_next := case v_t.frequency
    when 'weekly' then v_t.next_due_date + interval '7 days'
    when 'monthly' then v_t.next_due_date + interval '1 month'
    when 'quarterly' then v_t.next_due_date + interval '3 months'
    else v_t.next_due_date + interval '1 year'
  end;

  update recurring_expense_templates
     set next_due_date = v_next,
         is_active = case when end_date is not null and v_next > end_date then false else is_active end
   where id = p_template_id;

  return v_expense_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Purchase orders -> goods receipt -> inventory. Receiving updates
-- purchase_order_items.quantity_received and, for any line linked to an
-- inventory_item_id, posts a real 'purchase' inventory movement so stock
-- and the purchase ledger reconcile.
-- ----------------------------------------------------------------------------
-- Note: purchase_receipts.amount is the goods value from the receipt lines
-- (quantity x unit_cost), excluding GST — this is a lightweight operational
-- AP flow (spec section 11 explicitly says to avoid full double-entry
-- accounting unless deliberately implemented), not a three-way match
-- against the vendor's tax invoice. fn_record_purchase_payment tracks
-- payment against this ex-tax goods value; the tax component from
-- purchase_order_items.tax_amount is available for GST reporting
-- separately and isn't re-added here.
create or replace function fn_receive_purchase_order(
  p_purchase_order_id uuid, p_receipt_date date, p_receipt_number text, p_invoice_reference text,
  p_lines jsonb, -- [{"purchase_order_item_id":"...","quantity_received":n,"unit_cost":n}]
  p_actor uuid
) returns uuid
language plpgsql as $$
declare
  v_po record;
  v_receipt_id uuid;
  v_line jsonb;
  v_poi record;
  v_qty numeric;
  v_unit_cost numeric;
  v_total numeric := 0;
  v_all_received boolean;
begin
  select * into v_po from purchase_orders where id = p_purchase_order_id for update;
  if not found then raise exception 'Purchase order not found'; end if;

  insert into purchase_receipts (organization_id, purchase_order_id, vendor_id, receipt_date, receipt_number, invoice_reference, created_by)
  values (v_po.organization_id, p_purchase_order_id, v_po.vendor_id, coalesce(p_receipt_date, current_date), p_receipt_number, p_invoice_reference, p_actor)
  returning id into v_receipt_id;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    select * into v_poi from purchase_order_items where id = (v_line->>'purchase_order_item_id')::uuid for update;
    v_qty := (v_line->>'quantity_received')::numeric;
    v_unit_cost := coalesce((v_line->>'unit_cost')::numeric, v_poi.rate);
    v_total := v_total + (v_qty * v_unit_cost);

    if v_poi.quantity_received + v_qty > v_poi.quantity then
      raise exception 'Received quantity (%) would exceed ordered quantity (%) for line %.', v_poi.quantity_received + v_qty, v_poi.quantity, v_poi.description;
    end if;

    insert into purchase_receipt_items (organization_id, purchase_receipt_id, purchase_order_item_id, inventory_item_id, quantity_received, unit_cost, total)
    values (v_po.organization_id, v_receipt_id, v_poi.id, v_poi.inventory_item_id, v_qty, v_unit_cost, v_qty * v_unit_cost);

    update purchase_order_items set quantity_received = quantity_received + v_qty where id = v_poi.id;

    if v_poi.inventory_item_id is not null then
      perform fn_receive_inventory(v_po.organization_id, v_poi.inventory_item_id, v_qty, v_unit_cost, v_receipt_id, p_receipt_date, p_actor);
    end if;
  end loop;

  update purchase_receipts set amount = v_total where id = v_receipt_id;

  select not exists (select 1 from purchase_order_items where purchase_order_id = p_purchase_order_id and quantity_received < quantity)
    into v_all_received;

  update purchase_orders
     set status = case when v_all_received then 'received' else 'partially_received' end
   where id = p_purchase_order_id;

  return v_receipt_id;
end;
$$;

create or replace function fn_record_purchase_payment(p_purchase_receipt_id uuid, p_amount numeric, p_account_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_amount numeric; v_paid numeric; v_new_paid numeric; v_vendor_id uuid;
begin
  select organization_id, amount, amount_paid, vendor_id into v_org, v_amount, v_paid, v_vendor_id from purchase_receipts where id = p_purchase_receipt_id for update;
  v_new_paid := v_paid + p_amount;
  if v_new_paid > v_amount then
    raise exception 'Payment (%) would exceed the receipt total (%).', v_new_paid, v_amount;
  end if;
  update purchase_receipts
     set amount_paid = v_new_paid,
         payment_status = case when v_new_paid >= v_amount then 'paid' when v_new_paid > 0 then 'partial' else 'unpaid' end
   where id = p_purchase_receipt_id;

  if p_account_id is not null then
    perform fn_post_account_transaction(v_org, p_account_id, current_date, 'expense', p_amount, 'purchase_receipts', p_purchase_receipt_id, null, 'Vendor payment', p_actor);
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- Document numbering transitions (draft placeholder -> real sequential number)
-- ----------------------------------------------------------------------------
create or replace function fn_send_quotation(p_quotation_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_status text; v_number text;
begin
  select organization_id, status into v_org, v_status from quotations where id = p_quotation_id for update;
  if v_status <> 'draft' then raise exception 'Only a draft quotation can be sent (current status: %).', v_status; end if;
  select fn_next_document_number(v_org, 'quotation', (select quotation_prefix from company_settings where organization_id = v_org), fn_financial_year_label(v_org)) into v_number;
  update quotations set quotation_number = v_number, status = 'sent' where id = p_quotation_id;
end;
$$;

create or replace function fn_issue_invoice(p_invoice_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_status text; v_number text;
begin
  select organization_id, status into v_org, v_status from invoices where id = p_invoice_id for update;
  if v_status <> 'draft' then raise exception 'Only a draft invoice can be issued (current status: %).', v_status; end if;
  select fn_next_document_number(v_org, 'invoice', (select invoice_prefix from company_settings where organization_id = v_org), fn_financial_year_label(v_org)) into v_number;
  update invoices set invoice_number = v_number, status = 'issued' where id = p_invoice_id;
  perform fn_recalc_invoice_totals(p_invoice_id);
end;
$$;

-- An issued invoice is never deleted (spec: "Never silently renumber or
-- permanently delete an issued invoice"); cancelling keeps the number and
-- the full history, just flips status with a mandatory reason.
create or replace function fn_cancel_invoice(p_invoice_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_paid numeric;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'A reason is required to cancel an invoice.'; end if;
  select organization_id, amount_paid + advance_applied into v_org, v_paid from invoices where id = p_invoice_id;
  if v_paid > 0 then
    raise exception 'This invoice already has payments or advances applied; issue a credit note instead of cancelling it.';
  end if;
  update invoices set status = 'cancelled', cancelled_reason = p_reason where id = p_invoice_id;
  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'reverse', 'invoices', p_invoice_id, p_reason);
end;
$$;

create or replace function fn_send_purchase_order(p_po_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_status text; v_number text;
begin
  select organization_id, status into v_org, v_status from purchase_orders where id = p_po_id for update;
  if v_status <> 'draft' then raise exception 'Only a draft purchase order can be sent (current status: %).', v_status; end if;
  select fn_next_document_number(v_org, 'purchase_order', (select purchase_order_prefix from company_settings where organization_id = v_org), fn_financial_year_label(v_org)) into v_number;
  update purchase_orders set po_number = v_number, status = 'sent' where id = p_po_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Sales conversions — turn a won lead or an accepted quotation into real
-- records without re-typing the same data (spec sections 2 and 12).
-- ----------------------------------------------------------------------------
create or replace function fn_convert_lead_to_customer(p_lead_id uuid, p_actor uuid) returns uuid
language plpgsql as $$
declare v_lead record; v_customer_id uuid;
begin
  select * into v_lead from leads where id = p_lead_id;
  insert into customers (organization_id, legal_name, display_name, billing_address_line1, billing_city, billing_state, billing_pincode, created_by, updated_by)
  values (v_lead.organization_id, v_lead.company_name, v_lead.company_name, v_lead.address, v_lead.city, v_lead.state, v_lead.pincode, p_actor, p_actor)
  returning id into v_customer_id;

  if v_lead.contact_person is not null then
    insert into customer_contacts (organization_id, customer_id, name, phone, email, is_primary)
    values (v_lead.organization_id, v_customer_id, v_lead.contact_person, v_lead.phone, v_lead.email, true);
  end if;

  update leads set converted_customer_id = v_customer_id where id = p_lead_id;
  return v_customer_id;
end;
$$;

create or replace function fn_mark_lead_won(p_lead_id uuid, p_customer_id uuid, p_project_id uuid, p_actor uuid) returns void
language plpgsql as $$
begin
  update leads set stage = 'won', converted_customer_id = p_customer_id, converted_project_id = p_project_id where id = p_lead_id;
end;
$$;

create or replace function fn_mark_lead_lost(p_lead_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql as $$
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'A reason is required to mark a lead lost.'; end if;
  update leads set stage = 'lost', lost_reason = p_reason where id = p_lead_id;
end;
$$;

create or replace function fn_convert_quotation_to_invoice(p_quotation_id uuid, p_actor uuid) returns uuid
language plpgsql as $$
declare v_q record; v_invoice_id uuid; v_customer record; v_item record; v_place_of_supply text; v_tax_type text;
  v_item_cgst numeric; v_item_sgst numeric; v_item_igst numeric;
  v_header_cgst numeric; v_header_sgst numeric; v_header_igst numeric;
begin
  select * into v_q from quotations where id = p_quotation_id;
  if v_q.status <> 'accepted' then raise exception 'Only an accepted quotation can be converted to an invoice (current status: %).', v_q.status; end if;

  select * into v_customer from customers where id = v_q.customer_id;
  select coalesce(p.place_of_supply_state, v_customer.billing_state) into v_place_of_supply from projects p where p.id = v_q.project_id;
  v_place_of_supply := coalesce(v_place_of_supply, v_customer.billing_state);

  select case when v_place_of_supply = (select state from company_settings where organization_id = v_q.organization_id)
    then 'intra_state' else 'inter_state' end into v_tax_type;

  insert into invoices (organization_id, customer_id, project_id, billing_name, billing_address, customer_gstin, place_of_supply_state, tax_type,
    subtotal, discount_total, taxable_value, tax_total, round_off, grand_total, status, created_by, updated_by)
  values (v_q.organization_id, v_q.customer_id, v_q.project_id, v_customer.display_name, v_customer.billing_address_line1, v_customer.gstin, v_place_of_supply, v_tax_type,
    v_q.subtotal, v_q.discount_total, v_q.taxable_value, v_q.tax_total, v_q.round_off, v_q.grand_total, 'draft', p_actor, p_actor)
  returning id into v_invoice_id;

  for v_item in select * from quotation_items where quotation_id = p_quotation_id order by sr_no loop
    -- Split each line's flat gst_amount into CGST+SGST (remainder paisa
    -- goes to SGST so the two halves always sum back to gst_amount
    -- exactly, never off by a paisa on an odd amount) or IGST — matches
    -- src/lib/calculations/gst.ts's splitGst so a quotation converted here
    -- and an invoice created directly by the app compute identically.
    if v_tax_type = 'intra_state' then
      v_item_cgst := round(v_item.gst_amount / 2, 2);
      v_item_sgst := v_item.gst_amount - v_item_cgst;
      v_item_igst := 0;
    else
      v_item_cgst := 0;
      v_item_sgst := 0;
      v_item_igst := v_item.gst_amount;
    end if;

    insert into invoice_items (organization_id, invoice_id, sr_no, description, hsn_sac, quantity, unit, rate, discount_percent, taxable_value,
      gst_rate, cgst_amount, sgst_amount, igst_amount, total)
    values (v_q.organization_id, v_invoice_id, v_item.sr_no, v_item.description, v_item.hsn_sac, v_item.quantity, v_item.unit, v_item.rate, v_item.discount_percent, v_item.taxable_value,
      v_item.gst_rate, v_item_cgst, v_item_sgst, v_item_igst, v_item.total);
  end loop;

  -- The invoice header's own cgst/sgst/igst columns (what a GST summary
  -- report reads, rather than re-summing every line item) were previously
  -- left at their 0 default — never written here at all. Set them from
  -- what was actually inserted into invoice_items above, so the header
  -- always agrees with its own lines.
  select coalesce(sum(cgst_amount), 0), coalesce(sum(sgst_amount), 0), coalesce(sum(igst_amount), 0)
    into v_header_cgst, v_header_sgst, v_header_igst
    from invoice_items where invoice_id = v_invoice_id;
  update invoices set cgst_amount = v_header_cgst, sgst_amount = v_header_sgst, igst_amount = v_header_igst where id = v_invoice_id;

  update quotations set status = 'converted', converted_invoice_id = v_invoice_id where id = p_quotation_id;
  return v_invoice_id;
end;
$$;


-- ============================================================
-- 0013_views.sql
-- ============================================================
-- ============================================================================
-- 0013_views.sql
-- Read-time aggregation. Nothing here is cached — these are recomputed on
-- every query, which is fine at this business's scale (a few thousand rows
-- per table). They implement spec section 14's formulas exactly, and
-- v_inventory_reconciliation exists purely to detect drift in the cached
-- inventory_items columns.
--
-- Cost partition used throughout (so nothing is double-counted): labour
-- cost comes ONLY from payroll_entry_project_allocations; material/tool
-- cost comes ONLY from inventory_movements; formal vendor/subcontractor
-- cost comes ONLY from purchase_receipts; everything else chargeable to a
-- project (fuel, food, rent, ad-hoc vendor bills, misc) is `expenses`.
-- ============================================================================

create or replace view v_project_financials with (security_invoker = true) as
select
  p.id as project_id,
  p.organization_id,
  p.project_code,
  p.project_name,
  p.status,
  p.contract_value_excl_gst,
  p.gst_rate,
  round(p.contract_value_excl_gst * (1 + p.gst_rate / 100), 2) as contract_value_incl_gst,
  p.planned_budget,
  coalesce(funding.company_allocation, 0) as company_allocation,
  coalesce(adv.advances_received, 0) as customer_advances_received,
  coalesce(adv.advances_balance, 0) as customer_advances_balance,
  coalesce(inv.invoiced_revenue_excl_gst, 0) as invoiced_revenue_excl_gst,
  coalesce(inv.amount_collected, 0) as amount_collected,
  coalesce(inv.outstanding_receivables, 0) as outstanding_receivables,
  coalesce(inv.overdue_amount, 0) as overdue_amount,
  coalesce(labour.labour_cost, 0) as labour_cost,
  coalesce(exp.project_expenses, 0) as project_expenses,
  coalesce(mat.consumed_materials_cost, 0) as consumed_materials_cost,
  coalesce(tools.allocated_tools_cost, 0) as allocated_tools_cost,
  coalesce(vend.vendor_subcontractor_cost, 0) as vendor_subcontractor_cost,
  coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
    + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0) as actual_cost_to_date,
  coalesce(inv.invoiced_revenue_excl_gst, 0)
    - (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
       + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0)) as current_billed_margin,
  coalesce(committed.committed_unpaid_cost, 0) as committed_unpaid_cost,
  greatest(
    p.planned_budget
      - (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
         + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0))
      - coalesce(committed.committed_unpaid_cost, 0),
    0
  ) as estimated_remaining_cost,
  (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
    + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0))
    + coalesce(committed.committed_unpaid_cost, 0)
    + greatest(
        p.planned_budget
          - (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
             + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0))
          - coalesce(committed.committed_unpaid_cost, 0),
        0
      ) as forecast_final_cost,
  p.contract_value_excl_gst - (
    (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
      + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0))
    + coalesce(committed.committed_unpaid_cost, 0)
    + greatest(
        p.planned_budget
          - (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
             + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0))
          - coalesce(committed.committed_unpaid_cost, 0),
        0
      )
  ) as forecast_margin
from projects p
left join lateral (
  select sum(amount) as company_allocation from project_funding_allocations f where f.project_id = p.id
) funding on true
left join lateral (
  select sum(amount) as advances_received, sum(balance) as advances_balance
  from customer_advances a where a.project_id = p.id and a.archived_at is null
) adv on true
left join lateral (
  select
    sum(i.taxable_value) as invoiced_revenue_excl_gst,
    sum(pa.collected) as amount_collected,
    sum(i.balance_due) as outstanding_receivables,
    sum(i.balance_due) filter (where i.status = 'overdue') as overdue_amount
  from invoices i
  left join lateral (select coalesce(sum(amount), 0) as collected from payment_allocations where invoice_id = i.id) pa on true
  where i.project_id = p.id and i.status not in ('draft', 'cancelled') and i.archived_at is null
) inv on true
left join lateral (
  select sum(amount) as labour_cost from payroll_entry_project_allocations where project_id = p.id
) labour on true
left join lateral (
  select sum(amount) as project_expenses from expenses e where e.project_id = p.id and e.status in ('approved', 'paid') and e.archived_at is null
) exp on true
left join lateral (
  select sum(total_cost) as consumed_materials_cost from inventory_movements m where m.project_id = p.id and m.movement_type = 'consume'
) mat on true
left join lateral (
  select sum(total_cost) as allocated_tools_cost from inventory_movements m where m.project_id = p.id and m.movement_type = 'issue_to_project'
) tools on true
left join lateral (
  select sum(r.amount) as vendor_subcontractor_cost
  from purchase_receipts r join purchase_orders po on po.id = r.purchase_order_id
  where po.project_id = p.id
) vend on true
left join lateral (
  select sum(greatest(po.grand_total - coalesce(rcv.received_amount, 0), 0)) as committed_unpaid_cost
  from purchase_orders po
  left join lateral (select sum(r.amount) as received_amount from purchase_receipts r where r.purchase_order_id = po.id) rcv on true
  where po.project_id = p.id and po.status in ('sent', 'partially_received')
) committed on true
where p.archived_at is null;

-- ----------------------------------------------------------------------------
-- Customer receivables + ageing, per spec's "Customer receivables and
-- ageing" report.
-- ----------------------------------------------------------------------------
create or replace view v_customer_receivables with (security_invoker = true) as
select
  c.id as customer_id,
  c.organization_id,
  c.display_name,
  sum(i.balance_due) as total_outstanding,
  sum(i.balance_due) filter (where i.due_date is null or i.due_date >= current_date) as not_due,
  sum(i.balance_due) filter (where i.due_date < current_date and i.due_date >= current_date - 30) as overdue_0_30,
  sum(i.balance_due) filter (where i.due_date < current_date - 30 and i.due_date >= current_date - 60) as overdue_31_60,
  sum(i.balance_due) filter (where i.due_date < current_date - 60 and i.due_date >= current_date - 90) as overdue_61_90,
  sum(i.balance_due) filter (where i.due_date < current_date - 90) as overdue_90_plus
from customers c
join invoices i on i.customer_id = c.id and i.status not in ('draft', 'cancelled') and i.balance_due > 0 and i.archived_at is null
where c.archived_at is null
group by c.id, c.organization_id, c.display_name;

-- ----------------------------------------------------------------------------
-- Company-wide overview (one row per organization). Powers the Overview
-- dashboard's summary cards.
-- ----------------------------------------------------------------------------
create or replace view v_company_overview with (security_invoker = true) as
select
  o.id as organization_id,
  (select count(*) from projects where organization_id = o.id and status = 'active' and archived_at is null) as active_projects,
  (select count(*) from projects where organization_id = o.id and status in ('at_risk') and archived_at is null) as projects_at_risk,
  (select count(*) from projects where organization_id = o.id and status not in ('completed','closed','cancelled','draft') and planned_end_date < current_date and archived_at is null) as projects_overdue,
  (select count(*) from employees where organization_id = o.id and archived_at is null and status <> 'inactive') as total_workers,
  (select count(distinct employee_id) from project_assignments where organization_id = o.id and status = 'active' and current_date <@ date_range) as workers_assigned_today,
  (select count(*) from employees where organization_id = o.id and archived_at is null and status = 'available') as workers_available_today,
  (select count(*) from attendance where organization_id = o.id and attendance_date = current_date and status = 'absent') as workers_absent_today,
  (select coalesce(sum(contract_value_excl_gst), 0) from projects where organization_id = o.id and archived_at is null and status not in ('draft','cancelled')) as total_contract_value,
  (select coalesce(sum(taxable_value), 0) from invoices where organization_id = o.id and status not in ('draft','cancelled') and archived_at is null
     and date_trunc('month', invoice_date) = date_trunc('month', current_date)) as current_month_revenue_excl_gst,
  (select coalesce(sum(balance), 0) from customer_advances where organization_id = o.id and archived_at is null and status = 'active') as customer_advances_outstanding,
  (select coalesce(sum(taxable_value), 0) from invoices where organization_id = o.id and status not in ('draft','cancelled') and archived_at is null) as amount_invoiced,
  (select coalesce(sum(amount_paid), 0) from invoices where organization_id = o.id and status not in ('draft','cancelled') and archived_at is null) as amount_collected,
  (select coalesce(sum(balance_due), 0) from invoices where organization_id = o.id and status not in ('draft','cancelled') and archived_at is null) as outstanding_receivables,
  (select coalesce(sum(balance_due), 0) from invoices where organization_id = o.id and status = 'overdue' and archived_at is null) as overdue_receivables,
  (select coalesce(sum(amount), 0) from expenses where organization_id = o.id and status in ('approved','paid') and archived_at is null) as total_company_spending,
  (select coalesce(sum(pe.net_pay), 0) from payroll_entries pe join payroll_periods pp on pp.id = pe.payroll_period_id
     where pp.organization_id = o.id and pp.start_date <= (current_date + interval '0 day') and pp.end_date >= date_trunc('month', current_date)::date) as current_month_payroll_liability,
  (select coalesce(sum(coalesce(current_value, purchase_price, 0) * quantity_on_hand), 0) from inventory_items where organization_id = o.id and archived_at is null) as inventory_value,
  (select count(*) from inventory_items where organization_id = o.id and archived_at is null and (quantity_on_hand - quantity_issued) <= reorder_level) as low_stock_items,
  (select coalesce(sum(forecast_margin), 0) from v_project_financials where organization_id = o.id and status in ('active','at_risk','upcoming')) as forecast_gross_profit,
  (select case when sum(invoiced_revenue_excl_gst) > 0
     then round(sum(current_billed_margin) / sum(invoiced_revenue_excl_gst) * 100, 2) else 0 end
   from v_project_financials where organization_id = o.id) as current_operating_margin_percent
from organizations o;

-- ----------------------------------------------------------------------------
-- Inventory reconciliation aid (see file header). Flags items where the
-- cached quantity_on_hand/quantity_issued drift from the movement ledger.
-- ----------------------------------------------------------------------------
create or replace view v_inventory_reconciliation with (security_invoker = true) as
select
  i.id as inventory_item_id,
  i.organization_id,
  i.item_code,
  i.name,
  i.quantity_on_hand as cached_on_hand,
  i.quantity_issued as cached_issued,
  coalesce(m.purchased, 0) - coalesce(m.consumed, 0) - coalesce(m.removed, 0)
    + coalesce(m.adjusted_up, 0) - coalesce(m.adjusted_down, 0) as computed_on_hand,
  greatest(
    coalesce(m.issued, 0) - coalesce(m.returned, 0)
      - least(coalesce(m.consumed, 0) + coalesce(m.removed, 0), greatest(coalesce(m.issued, 0) - coalesce(m.returned, 0), 0)),
    0
  ) as computed_issued
from inventory_items i
left join lateral (
  select
    sum(quantity) filter (where movement_type = 'purchase') as purchased,
    sum(quantity) filter (where movement_type = 'consume') as consumed,
    sum(quantity) filter (where movement_type in ('damaged','lost','retired','disposed')) as removed,
    sum(quantity) filter (where movement_type = 'adjust' and adjustment_direction = 'increase') as adjusted_up,
    sum(quantity) filter (where movement_type = 'adjust' and adjustment_direction = 'decrease') as adjusted_down,
    sum(quantity) filter (where movement_type in ('issue_to_project','issue_to_employee')) as issued,
    -- 'transfer' decrements issued in fn_apply_inventory_movement exactly like
    -- 'return' does (the compensating re-issue is its own 'issue_to_project'
    -- row, already counted in `issued` above) — must be grouped with it here
    -- or a transferred item looks over-issued by one unit.
    sum(quantity) filter (where movement_type in ('return', 'transfer')) as returned
  from inventory_movements where inventory_item_id = i.id
) m on true;

-- ----------------------------------------------------------------------------
-- Small operational panels used on the Overview dashboard and Reports.
-- ----------------------------------------------------------------------------
create or replace view v_today_assignments with (security_invoker = true) as
select pa.*, e.full_name as employee_name, e.trade as employee_trade, p.project_name, p.project_code
from project_assignments pa
join employees e on e.id = pa.employee_id
join projects p on p.id = pa.project_id
where pa.status = 'active' and current_date <@ pa.date_range;

create or replace view v_staffing_vs_requirement with (security_invoker = true) as
select
  r.project_id, r.trade, r.required_count,
  coalesce(a.actual_count, 0) as actual_count
from project_staffing_requirements r
left join lateral (
  select count(*) as actual_count from project_assignments pa
  where pa.project_id = r.project_id and pa.trade_at_assignment = r.trade and pa.status = 'active' and current_date <@ pa.date_range
) a on true;

create or replace view v_overdue_invoices with (security_invoker = true) as
select i.*, c.display_name as customer_name
from invoices i join customers c on c.id = i.customer_id
where i.status = 'overdue' and i.archived_at is null;

create or replace view v_tools_due_for_return with (security_invoker = true) as
select
  i.id as inventory_item_id, i.organization_id, i.item_code, i.name,
  m.project_id, m.employee_custodian_id, m.movement_date as issued_date
from inventory_items i
join lateral (
  select * from inventory_movements m2
  where m2.inventory_item_id = i.id and m2.movement_type in ('issue_to_project','issue_to_employee')
  order by m2.movement_date desc limit 1
) m on true
where i.item_type = 'tool'
  and i.quantity_issued > 0 -- currently has something out
  and i.archived_at is null;

create or replace view v_document_expiry with (security_invoker = true) as
select d.*, coalesce(
    (select full_name from employees where id = d.related_id and d.related_table = 'employees'),
    (select display_name from customers where id = d.related_id and d.related_table = 'customers'),
    (select project_name from projects where id = d.related_id and d.related_table = 'projects')
  ) as related_name
from documents d
where d.expiry_date is not null and d.archived_at is null;

create or replace view v_pending_attendance_approvals with (security_invoker = true) as
select a.*, e.full_name as employee_name, p.project_name
from attendance a join employees e on e.id = a.employee_id join projects p on p.id = a.project_id
where a.approved_at is null;


-- ============================================================
-- 0014_lifecycle.sql
-- ============================================================
-- ============================================================================
-- 0014_lifecycle.sql
-- Generic archive/restore for the tables that must never be hard-deleted
-- through the app (spec: "Use soft deletion or archival for important
-- business records"). Only tables that actually have an archived_at column
-- are allowed here — the allowlist doubles as a safety check against SQL
-- injection via a dynamic table name.
-- ============================================================================

create or replace function fn_archive_record(p_table_name text, p_record_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_allowed text[] := array[
    'customers','leads','projects','employees','quotations','invoices','payments',
    'customer_advances','vendors','purchase_orders','inventory_items','documents',
    'expense_categories'
  ];
  v_org uuid;
begin
  if not (p_table_name = any(v_allowed)) then
    raise exception 'Archiving is not supported for table %', p_table_name;
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'A reason is required to archive a record.';
  end if;

  execute format('update %I set archived_at = now() where id = $1', p_table_name) using p_record_id;
  execute format('select organization_id from %I where id = $1', p_table_name) into v_org using p_record_id;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'archive', p_table_name, p_record_id, p_reason);
end;
$$;

create or replace function fn_restore_record(p_table_name text, p_record_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_allowed text[] := array[
    'customers','leads','projects','employees','quotations','invoices','payments',
    'customer_advances','vendors','purchase_orders','inventory_items','documents',
    'expense_categories'
  ];
  v_org uuid;
begin
  if not (p_table_name = any(v_allowed)) then
    raise exception 'Restoring is not supported for table %', p_table_name;
  end if;

  execute format('update %I set archived_at = null where id = $1', p_table_name) using p_record_id;
  execute format('select organization_id from %I where id = $1', p_table_name) into v_org using p_record_id;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'restore', p_table_name, p_record_id, p_reason);
end;
$$;

-- Records a login timestamp; called from the client right after a
-- successful Supabase Auth sign-in.
create or replace function fn_record_login(p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  update profiles set last_login_at = now() where id = p_user_id returning organization_id into v_org;
  insert into audit_logs (organization_id, actor_id, action, table_name, record_id)
  values (v_org, p_user_id, 'login', 'profiles', p_user_id);
end;
$$;

-- Records a data export for the audit trail (spec: action "export").
create or replace function fn_record_export(p_organization_id uuid, p_table_name text, p_reason text, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_logs (organization_id, actor_id, action, table_name, reason)
  values (p_organization_id, p_actor, 'export', p_table_name, p_reason);
end;
$$;


-- ============================================================
-- 0015_rls.sql
-- ============================================================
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


-- ============================================================
-- 0016_storage.sql
-- ============================================================
-- ============================================================================
-- 0016_storage.sql
-- One private Supabase Storage bucket for every document in the system.
-- Objects are stored at "{organization_id}/{related_table}/{related_id}/
-- {filename}" so RLS can gate access purely on the first path segment
-- matching the caller's organization — the same pattern used everywhere
-- else in this schema. There is no public bucket anywhere (spec section 13).
-- The app never uses a public URL; every read goes through
-- supabase.storage.createSignedUrl() with a short expiry (src/lib/storage.ts).
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

create policy documents_bucket_select on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = fn_current_org()::text);

create policy documents_bucket_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = fn_current_org()::text);

create policy documents_bucket_update on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = fn_current_org()::text)
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = fn_current_org()::text);

-- No delete policy: superseded files are kept (documents.previous_version_id
-- preserves history per spec section 13), matching the archive-not-delete
-- pattern used for every other table.


-- ============================================================
-- 0017_grants.sql
-- ============================================================
-- ============================================================================
-- 0017_grants.sql
-- Privilege grants. This is the second line of defense behind RLS: even if
-- a policy were ever misconfigured, `authenticated` simply does not hold
-- the DELETE privilege on financial/workforce tables at all, and `anon`
-- holds nothing anywhere (spec: "anonymous visitors must have no access").
-- ============================================================================

grant usage on schema public to authenticated;
revoke all on schema public from anon;

-- Base: select/insert/update everywhere RLS policies exist for them.
-- (DELETE is granted only on the short allowlist below.)
do $$
declare t text;
begin
  for t in
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
  loop
    execute format('grant select, insert, update on %I to authenticated;', t);
  end loop;

  for t in
    select table_name from information_schema.views where table_schema = 'public'
  loop
    execute format('grant select on %I to authenticated;', t);
  end loop;
end
$$;

-- audit_logs is select+insert only (no update, ever — see 0015's comment);
-- revoke the update this loop just granted.
revoke update on audit_logs from authenticated;

-- organizations and document_number_sequences are never written directly
-- by the app (organizations via seed/provisioning; sequences only via
-- fn_next_document_number, a SECURITY DEFINER-equivalent path that runs as
-- table owner regardless of grants).
revoke insert, update on organizations from authenticated;
revoke insert, update on document_number_sequences from authenticated;

-- The narrow DELETE allowlist, matching the RLS delete policies in 0015.
grant delete on customer_contacts, sales_activities, project_staffing_requirements,
  project_milestones, employee_skills, tasks, quotation_items, purchase_order_items,
  credit_note_items, invoice_items to authenticated;

-- Every RPC function is reachable by any authenticated org member (all
-- five users have equal access in v1); each function still enforces its
-- own business rules (balance checks, reasons-required, status guards).
grant execute on all functions in schema public to authenticated;


-- ============================================================
-- 0018_functions_notifications.sql
-- ============================================================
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


-- ============================================================
-- 0019_credit_notes.sql
-- ============================================================
-- ============================================================================
-- 0019_credit_notes.sql
-- Closes a gap left open by earlier migrations: credit_notes/credit_note_items
-- (0003) and their RLS (0015) were created, but no function ever issued one
-- or fed it back into an invoice's own numbers. fn_recalc_invoice_totals
-- (0012) computed balance_due from amount_paid + advance_applied only, so
-- every receivables figure in the app (v_customer_receivables,
-- v_company_overview, the invoice detail page) would have kept showing an
-- invoice as fully owed even after a credit note reduced what the customer
-- actually owes — a correction that both this spec's "credit notes correct
-- issued invoices" requirement and ordinary GST practice depend on.
--
-- Fix: a cached `credit_applied` column on invoices (mirroring
-- amount_paid/advance_applied), summed from *issued* credit notes and
-- folded into balance_due by fn_recalc_invoice_totals; and the two status
-- transitions a credit note needs (fn_issue_credit_note, mirroring
-- fn_issue_invoice/fn_send_quotation's numbering pattern, and
-- fn_cancel_credit_note, mirroring fn_cancel_invoice) — both ending with a
-- call to fn_recalc_invoice_totals so the parent invoice's cached figures
-- stay correct with no separate reconciliation step required.
-- ============================================================================

alter table invoices add column if not exists credit_applied numeric(14,2) not null default 0;

create or replace function fn_recalc_invoice_totals(p_invoice_id uuid) returns void
language plpgsql as $$
declare
  v_paid numeric; v_advance numeric; v_credit numeric; v_grand numeric; v_status text; v_due date;
begin
  select coalesce(sum(amount), 0) into v_paid from payment_allocations where invoice_id = p_invoice_id;
  select coalesce(sum(amount), 0) into v_advance from advance_applications where invoice_id = p_invoice_id;
  select coalesce(sum(grand_total), 0) into v_credit from credit_notes where invoice_id = p_invoice_id and status = 'issued';
  select grand_total, status, due_date into v_grand, v_status, v_due from invoices where id = p_invoice_id;

  update invoices
     set amount_paid = v_paid,
         advance_applied = v_advance,
         credit_applied = v_credit,
         balance_due = v_grand - v_paid - v_advance - v_credit,
         status = case
           when status in ('draft','cancelled') then status
           -- A credit note is a correction to what was billed, not an
           -- ordinary collections event — once any issued credit note
           -- exists against this invoice, its status says so explicitly
           -- rather than quietly reporting 'paid' or 'partially_paid' off
           -- a balance that credit already reduced. Cancelling the credit
           -- note (v_credit back to 0) lets normal status resume.
           when v_credit > 0 then 'credit_adjusted'
           when v_grand - v_paid - v_advance <= 0 then 'paid'
           when v_paid + v_advance > 0 then 'partially_paid'
           when v_due is not null and v_due < current_date then 'overdue'
           else 'issued'
         end
   where id = p_invoice_id;
end;
$$;

create or replace function fn_issue_credit_note(p_credit_note_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_status text; v_invoice_id uuid; v_invoice_status text; v_number text;
begin
  select organization_id, status, invoice_id into v_org, v_status, v_invoice_id from credit_notes where id = p_credit_note_id for update;
  if v_status <> 'draft' then raise exception 'Only a draft credit note can be issued (current status: %).', v_status; end if;

  select status into v_invoice_status from invoices where id = v_invoice_id for update;
  if v_invoice_status in ('draft', 'cancelled') then
    raise exception 'Cannot issue a credit note against an invoice that is % — issue the invoice first.', v_invoice_status;
  end if;

  select fn_next_document_number(v_org, 'credit_note', (select credit_note_prefix from company_settings where organization_id = v_org), fn_financial_year_label(v_org)) into v_number;
  update credit_notes set credit_note_number = v_number, status = 'issued' where id = p_credit_note_id;

  perform fn_recalc_invoice_totals(v_invoice_id);
end;
$$;

create or replace function fn_cancel_credit_note(p_credit_note_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_status text; v_invoice_id uuid;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'A reason is required to cancel a credit note.'; end if;

  select organization_id, status, invoice_id into v_org, v_status, v_invoice_id from credit_notes where id = p_credit_note_id for update;
  if v_status <> 'issued' then raise exception 'Only an issued credit note can be cancelled (current status: %).', v_status; end if;

  update credit_notes set status = 'cancelled' where id = p_credit_note_id;
  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'reverse', 'credit_notes', p_credit_note_id, p_reason);

  perform fn_recalc_invoice_totals(v_invoice_id);
end;
$$;

-- ============================================================
-- 0020_security_and_permissions.sql
-- ============================================================
-- ============================================================================
-- 0020_security_and_permissions.sql
-- Closes data-access holes and unblocks actions that failed for every
-- signed-in user. Safe to run more than once.
--
-- Unblocks:
--   * Issuing invoices/credit notes and sending quotations/purchase orders.
--     fn_next_document_number ran with the caller's rights, but 0017 revokes
--     writes on document_number_sequences from callers.
--   * Cancelling invoices/credit notes, rejecting/reversing expenses,
--     reopening attendance, assignment conflict overrides, and marking stock
--     damaged/lost/etc. All write a reason to audit_logs, which had no
--     INSERT policy.
--
-- Closes:
--   * fn_* functions were executable by anon (Postgres grants EXECUTE to
--     PUBLIC by default), including SECURITY DEFINER ones that bypass RLS.
--   * SECURITY DEFINER functions did not check the caller's organization.
--   * Any new auth user, including a self-service sign-up, became an admin.
--   * Deactivated users (profiles.is_active = false) kept full access.
--
-- Any later migration that adds a function must also revoke EXECUTE from
-- public and anon, as the loop at the bottom of this file does.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Deactivated users resolve to no organization, so every RLS policy (tables
-- and Storage) denies them immediately, even with a live session.
-- ----------------------------------------------------------------------------
create or replace function fn_current_org() returns uuid
language sql stable security definer set search_path = public
as $$ select organization_id from profiles where id = auth.uid() and is_active $$;

create or replace function fn_current_role() returns text
language sql stable security definer set search_path = public
as $$ select role from profiles where id = auth.uid() and is_active $$;

-- Guard for SECURITY DEFINER functions, which bypass RLS. auth.uid() is null
-- only for trusted callers (service role, SQL editor, seed.sql): anon cannot
-- execute any fn_* function after this migration.
create or replace function fn_assert_org_access(p_organization_id uuid) returns void
language plpgsql stable security definer set search_path = public
as $$
begin
  if auth.uid() is not null and p_organization_id is distinct from fn_current_org() then
    raise exception 'Record not found, or you do not have access to it.';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- New auth users no longer get a profile automatically. The only exception
-- is the very first user of a new installation. Everyone else is added from
-- Settings > Users, where createUser() writes the profile itself. Without a
-- profile a login can read and write nothing. User metadata is deliberately
-- not trusted: whoever signs up chooses it.
-- ----------------------------------------------------------------------------
create or replace function fn_handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles) then
    return new;
  end if;

  insert into profiles (id, organization_id, display_name, email, role)
  select new.id, o.id,
         coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
         new.email, 'admin'
  from organizations o
  order by o.created_at
  limit 1
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Document numbering: same behaviour as 0009, now running as the table owner.
-- ----------------------------------------------------------------------------
create or replace function fn_next_document_number(
  p_organization_id uuid,
  p_doc_type text,
  p_prefix text,
  p_financial_year text default ''
) returns text
language plpgsql
security definer set search_path = public
as $$
declare
  v_next int;
begin
  perform fn_assert_org_access(p_organization_id);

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

-- ----------------------------------------------------------------------------
-- Audit log: business functions may add reason entries, but only for the
-- caller's own organization, under the caller's own name, stamped now, and
-- only for the actions those functions use. Still no update or delete.
-- ----------------------------------------------------------------------------
drop policy if exists audit_logs_insert on audit_logs;
create policy audit_logs_insert on audit_logs for insert to authenticated
  with check (
    organization_id = fn_current_org()
    and actor_id = auth.uid()
    and action in ('update', 'reopen', 'reverse')
    and created_at = now()
  );

-- ----------------------------------------------------------------------------
-- Lifecycle functions from 0014, now checking organization. The recorded
-- actor is the signed-in user, not whatever the caller passes in.
-- ----------------------------------------------------------------------------
create or replace function fn_archive_record(p_table_name text, p_record_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_allowed text[] := array[
    'customers','leads','projects','employees','quotations','invoices','payments',
    'customer_advances','vendors','purchase_orders','inventory_items','documents',
    'expense_categories'
  ];
  v_org uuid;
begin
  if p_table_name is null or not (p_table_name = any(v_allowed)) then
    raise exception 'Archiving is not supported for table %', p_table_name;
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'A reason is required to archive a record.';
  end if;

  execute format('select organization_id from %I where id = $1', p_table_name) into v_org using p_record_id;
  if v_org is null then raise exception 'Record not found, or you do not have access to it.'; end if;
  perform fn_assert_org_access(v_org);

  execute format('update %I set archived_at = now() where id = $1', p_table_name) using p_record_id;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, coalesce(auth.uid(), p_actor), 'archive', p_table_name, p_record_id, p_reason);
end;
$$;

create or replace function fn_restore_record(p_table_name text, p_record_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_allowed text[] := array[
    'customers','leads','projects','employees','quotations','invoices','payments',
    'customer_advances','vendors','purchase_orders','inventory_items','documents',
    'expense_categories'
  ];
  v_org uuid;
begin
  if p_table_name is null or not (p_table_name = any(v_allowed)) then
    raise exception 'Restoring is not supported for table %', p_table_name;
  end if;

  execute format('select organization_id from %I where id = $1', p_table_name) into v_org using p_record_id;
  if v_org is null then raise exception 'Record not found, or you do not have access to it.'; end if;
  perform fn_assert_org_access(v_org);

  execute format('update %I set archived_at = null where id = $1', p_table_name) using p_record_id;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, coalesce(auth.uid(), p_actor), 'restore', p_table_name, p_record_id, p_reason);
end;
$$;

create or replace function fn_record_login(p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  if auth.uid() is not null and p_user_id is distinct from auth.uid() then
    raise exception 'A login can only be recorded for the signed-in user.';
  end if;

  update profiles set last_login_at = now() where id = p_user_id and is_active returning organization_id into v_org;
  if v_org is null then return; end if;

  insert into audit_logs (organization_id, actor_id, action, table_name, record_id)
  values (v_org, p_user_id, 'login', 'profiles', p_user_id);
end;
$$;

create or replace function fn_record_export(p_organization_id uuid, p_table_name text, p_reason text, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform fn_assert_org_access(p_organization_id);
  insert into audit_logs (organization_id, actor_id, action, table_name, reason)
  values (p_organization_id, coalesce(auth.uid(), p_actor), 'export', p_table_name, p_reason);
end;
$$;

-- Notification scan: the 0018 body is kept as is under a new name that
-- clients cannot call, behind a wrapper that checks the organization.
do $$
begin
  if to_regprocedure('public.fn_refresh_notifications_unchecked(uuid)') is null then
    alter function public.fn_refresh_notifications(uuid) rename to fn_refresh_notifications_unchecked;
  end if;
end
$$;

create or replace function fn_refresh_notifications(p_organization_id uuid) returns int
language plpgsql security definer set search_path = public as $$
begin
  perform fn_assert_org_access(p_organization_id);
  return fn_refresh_notifications_unchecked(p_organization_id);
end;
$$;

-- ----------------------------------------------------------------------------
-- Function permissions: signed-in users and the service role only. Limited
-- to this app's fn_* functions so extension functions are left alone.
-- ----------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'fn\_%'
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end
$$;

revoke execute on function fn_refresh_notifications_unchecked(uuid) from authenticated;

-- ============================================================
-- 0021_daily_entries_and_bot.sql
-- ============================================================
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

-- ============================================================
-- 0022_edit_and_delete_entries.sql
-- ============================================================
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
