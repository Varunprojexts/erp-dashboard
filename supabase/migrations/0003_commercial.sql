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
