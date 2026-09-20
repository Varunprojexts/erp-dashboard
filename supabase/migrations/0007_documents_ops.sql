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
