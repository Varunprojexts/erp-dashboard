/**
 * What "Download all data" saves, most-used lists first. The label becomes the
 * Excel sheet name (31 characters at most, none of []:*?/\).
 * tests/backup.test.ts fails when a migration adds a table that is not listed
 * here or in NOT_IN_BACKUP.
 */
export interface BackupTable {
  table: string;
  label: string;
  /** Unique column used to read the list page by page. */
  key?: string;
}

export const BACKUP_TABLES: BackupTable[] = [
  { table: 'v_daily_entries', label: 'Daily entries' },
  { table: 'employees', label: 'Workers' },
  { table: 'projects', label: 'Projects' },
  { table: 'customers', label: 'Customers' },
  { table: 'expenses', label: 'Expenses' },
  { table: 'attendance', label: 'Attendance' },
  { table: 'employee_advances', label: 'Worker advances' },
  { table: 'employee_advance_repayments', label: 'Advance repayments' },
  { table: 'employee_wage_history', label: 'Wage history' },
  { table: 'employee_skills', label: 'Worker skills' },
  { table: 'payroll_periods', label: 'Payroll periods' },
  { table: 'payroll_entries', label: 'Payroll' },
  { table: 'payroll_adjustments', label: 'Payroll adjustments' },
  { table: 'payroll_entry_project_allocations', label: 'Payroll by project' },
  { table: 'invoices', label: 'Invoices' },
  { table: 'invoice_items', label: 'Invoice items' },
  { table: 'payments', label: 'Payments' },
  { table: 'payment_allocations', label: 'Payment allocations' },
  { table: 'customer_advances', label: 'Customer advances' },
  { table: 'advance_applications', label: 'Advances used' },
  { table: 'credit_notes', label: 'Credit notes' },
  { table: 'credit_note_items', label: 'Credit note items' },
  { table: 'quotations', label: 'Quotations' },
  { table: 'quotation_items', label: 'Quotation items' },
  { table: 'financial_accounts', label: 'Accounts' },
  { table: 'account_transactions', label: 'Account transactions' },
  { table: 'project_funding_allocations', label: 'Project funding' },
  { table: 'expense_categories', label: 'Expense categories' },
  { table: 'recurring_expense_templates', label: 'Recurring expenses' },
  { table: 'vendors', label: 'Vendors' },
  { table: 'purchase_orders', label: 'Purchase orders' },
  { table: 'purchase_order_items', label: 'Purchase order items' },
  { table: 'purchase_receipts', label: 'Purchase receipts' },
  { table: 'purchase_receipt_items', label: 'Purchase receipt items' },
  { table: 'inventory_items', label: 'Inventory' },
  { table: 'inventory_movements', label: 'Inventory movements' },
  { table: 'maintenance_records', label: 'Maintenance' },
  { table: 'project_assignments', label: 'Project assignments' },
  { table: 'assignment_history', label: 'Assignment history' },
  { table: 'project_staffing_requirements', label: 'Staffing needs' },
  { table: 'project_milestones', label: 'Project milestones' },
  { table: 'project_progress_updates', label: 'Project progress' },
  { table: 'customer_contacts', label: 'Customer contacts' },
  { table: 'leads', label: 'Leads' },
  { table: 'sales_activities', label: 'Sales activities' },
  { table: 'tasks', label: 'Tasks' },
  { table: 'documents', label: 'Document list' },
  { table: 'notifications', label: 'Notifications' },
  { table: 'daily_entries', label: 'Daily entries (raw)' },
  { table: 'bot_senders', label: 'Bot senders' },
  { table: 'profiles', label: 'Dashboard users' },
  { table: 'organizations', label: 'Company' },
  { table: 'company_settings', label: 'Company settings', key: 'organization_id' },
  { table: 'document_number_sequences', label: 'Number sequences' },
  { table: 'audit_logs', label: 'Change history' },
];

/** Signed-in users cannot read these: unconfirmed bot drafts and the bot's raw message log. */
export const NOT_IN_BACKUP = ['bot_drafts', 'bot_messages'];
