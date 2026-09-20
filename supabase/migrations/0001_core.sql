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
