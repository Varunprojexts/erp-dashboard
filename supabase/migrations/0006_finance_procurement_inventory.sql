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
