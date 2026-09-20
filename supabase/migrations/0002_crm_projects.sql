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
