/**
 * Hand-written Supabase Database types, matching supabase/migrations/*.sql
 * column-for-column for every table/view/function the application code
 * actually touches. In a real project this file is normally regenerated
 * with `supabase gen types typescript --local > src/lib/types/database.ts`
 * once a Supabase project exists (see README.md) — do that after the
 * first migration run and this file becomes redundant/auto-maintained;
 * it's checked in by hand here only because this sandbox has no live
 * Supabase project to generate it from.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

// ---------------------------------------------------------------------------
// Shared enum-like string unions (mirrors the CHECK constraints in the SQL)
// ---------------------------------------------------------------------------
export type ProjectStatus =
  | 'draft' | 'awaiting_approval' | 'upcoming' | 'active' | 'on_hold' | 'at_risk'
  | 'completed' | 'closed' | 'cancelled';
export type ProjectType = 'manpower_supply' | 'fixed_price' | 'milestone' | 'rate_quantity' | 'maintenance' | 'hybrid';
export type LeadStage =
  | 'new_lead' | 'contacted' | 'requirement_received' | 'site_visit' | 'quotation_preparing'
  | 'quotation_sent' | 'negotiation' | 'won' | 'lost' | 'on_hold';
export type EmployeeStatus = 'active' | 'inactive' | 'available' | 'on_project' | 'on_leave';
export type WageMethod = 'hourly' | 'daily' | 'monthly';
export type AttendanceStatus =
  | 'present' | 'absent' | 'half_day' | 'paid_leave' | 'unpaid_leave'
  | 'weekly_off' | 'holiday' | 'sick_leave' | 'not_scheduled';
export type PayrollPeriodStatus = 'draft' | 'calculated' | 'reviewed' | 'approved' | 'partially_paid' | 'paid' | 'locked';
export type ExpenseStatus = 'draft' | 'submitted' | 'approved' | 'paid' | 'rejected' | 'reversed';
export type InvoiceStatus = 'draft' | 'issued' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled' | 'credit_adjusted';
export type QuotationStatus = 'draft' | 'sent' | 'viewed' | 'accepted' | 'rejected' | 'expired' | 'converted';
export type PurchaseOrderStatus = 'draft' | 'sent' | 'partially_received' | 'received' | 'cancelled' | 'closed';
export type InventoryItemType = 'tool' | 'consumable' | 'asset';
export type InventoryMovementType =
  | 'purchase' | 'issue_to_project' | 'issue_to_employee' | 'return' | 'transfer'
  | 'consume' | 'adjust' | 'damaged' | 'lost' | 'under_repair' | 'retired' | 'disposed';
export type DocumentCategory =
  | 'contracts' | 'work_orders' | 'drawings' | 'ids' | 'certificates' | 'invoices'
  | 'receipts' | 'site_photos' | 'attendance_proof' | 'payroll' | 'compliance' | 'other';
export type PaymentMethod = 'cash' | 'bank_transfer' | 'upi' | 'cheque' | 'card' | 'other';

interface TableDef<Row, Insert, Update = Partial<Insert>> {
  Row: Row;
  Insert: Insert;
  Update: Update;
}

// ---------------------------------------------------------------------------
// Core row shapes used throughout the UI
// ---------------------------------------------------------------------------
export interface Organization {
  id: string;
  name: string;
  created_at: string;
}

export interface CompanySettings {
  organization_id: string;
  legal_name: string;
  display_name: string;
  logo_document_id: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  state_code: string | null;
  pincode: string | null;
  gstin: string | null;
  pan: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  bank_name: string | null;
  bank_account_name: string | null;
  bank_account_no: string | null;
  bank_ifsc: string | null;
  bank_branch: string | null;
  upi_id: string | null;
  default_payment_terms: string | null;
  default_quotation_validity_days: number;
  authorised_signatory_name: string | null;
  authorised_signatory_designation: string | null;
  invoice_prefix: string;
  quotation_prefix: string;
  purchase_order_prefix: string;
  credit_note_prefix: string;
  employee_code_prefix: string;
  project_code_prefix: string;
  item_code_prefix: string;
  financial_year_start_month: number;
  gst_enabled: boolean;
  default_gst_rate: number;
  gst_rate_options: number[];
  overtime_multiplier: number;
  monthly_payroll_day_rule: 'calendar_days' | 'fixed_26' | 'fixed_30';
  standard_working_hours_per_day: number;
  half_day_hours_threshold: number;
  half_day_pay_fraction: number;
  payable_leave_statuses: string[];
  statutory_pf_enabled: boolean;
  statutory_pf_employee_percent: number;
  statutory_esi_enabled: boolean;
  statutory_esi_employee_percent: number;
  statutory_pt_enabled: boolean;
  statutory_tds_enabled: boolean;
  low_stock_default_reorder_level: number;
  budget_alert_thresholds: number[];
}

export interface Profile {
  id: string;
  organization_id: string;
  display_name: string;
  email: string;
  phone: string | null;
  role: 'admin' | 'owner' | 'accountant' | 'hr' | 'site_supervisor';
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface Customer {
  id: string;
  organization_id: string;
  legal_name: string;
  display_name: string;
  gstin: string | null;
  pan: string | null;
  billing_address_line1: string | null;
  billing_address_line2: string | null;
  billing_city: string | null;
  billing_state: string | null;
  billing_state_code: string | null;
  billing_pincode: string | null;
  shipping_same_as_billing: boolean;
  payment_terms_days: number;
  credit_period_days: number;
  opening_balance: number;
  status: 'active' | 'inactive';
  notes: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface Project {
  id: string;
  organization_id: string;
  project_code: string;
  project_name: string;
  customer_id: string;
  customer_contact_id: string | null;
  site_address: string | null;
  site_city: string | null;
  site_state: string | null;
  site_pincode: string | null;
  place_of_supply_state: string;
  project_type: ProjectType;
  description: string | null;
  scope_of_work: string | null;
  status: ProjectStatus;
  priority: 'low' | 'medium' | 'high' | 'critical';
  tags: string[];
  contract_number: string | null;
  contract_date: string | null;
  work_order_number: string | null;
  work_order_date: string | null;
  start_date: string | null;
  planned_end_date: string | null;
  actual_end_date: string | null;
  project_manager_id: string | null;
  contract_value_excl_gst: number;
  gst_rate: number;
  planned_budget: number;
  billing_method: 'hourly' | 'daily' | 'monthly' | 'milestone' | 'quantity' | 'fixed';
  payment_terms: string | null;
  retention_percent: number;
  progress_percent: number;
  progress_measurement_method: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface Employee {
  id: string;
  organization_id: string;
  employee_code: string;
  full_name: string;
  phone: string | null;
  alternate_phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  trade: string;
  custom_trade: string | null;
  skill_level: 'helper' | 'semi_skilled' | 'skilled' | 'highly_skilled' | 'supervisor' | null;
  years_experience: number | null;
  employment_type: 'permanent' | 'temporary' | 'contract' | 'casual' | 'subcontracted';
  joining_date: string;
  leaving_date: string | null;
  status: EmployeeStatus;
  wage_method: WageMethod;
  base_rate: number;
  overtime_multiplier_override: number | null;
  default_shift: string | null;
  bank_account_name: string | null;
  bank_account_no: string | null;
  bank_ifsc: string | null;
  upi_id: string | null;
  payment_preference: 'bank' | 'upi' | 'cash';
  payroll_notes: string | null;
  aadhaar_last4: string | null;
  pan_number: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface ProjectAssignment {
  id: string;
  organization_id: string;
  project_id: string;
  employee_id: string;
  trade_at_assignment: string;
  start_date: string;
  end_date: string | null;
  shift: string | null;
  supervisor_employee_id: string | null;
  billing_rate: number | null;
  wage_method_override: WageMethod | null;
  wage_rate_override: number | null;
  transport_arrangement: string | null;
  accommodation_provided: boolean;
  notes: string | null;
  status: 'active' | 'transferred' | 'released' | 'cancelled';
  released_reason: string | null;
  conflict_override: boolean;
  conflict_override_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface Attendance {
  id: string;
  organization_id: string;
  employee_id: string;
  project_id: string;
  assignment_id: string | null;
  attendance_date: string;
  shift: string | null;
  check_in: string | null;
  check_out: string | null;
  regular_hours: number;
  overtime_hours: number;
  status: AttendanceStatus;
  supervisor_note: string | null;
  override_hours: boolean;
  override_reason: string | null;
  entered_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  payroll_period_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PayrollPeriod {
  id: string;
  organization_id: string;
  label: string;
  start_date: string;
  end_date: string;
  payroll_day_rule: 'calendar_days' | 'fixed_26' | 'fixed_30';
  status: PayrollPeriodStatus;
  locked_at: string | null;
  locked_by: string | null;
  created_at: string;
}

export interface PayrollEntry {
  id: string;
  organization_id: string;
  payroll_period_id: string;
  employee_id: string;
  wage_method: WageMethod;
  rate_used: number;
  approved_units: number;
  base_pay: number;
  overtime_units: number;
  overtime_rate: number;
  overtime_pay: number;
  bonuses: number;
  allowances: number;
  reimbursements: number;
  gross_earnings: number;
  advances_recovered: number;
  deductions: number;
  statutory_pf: number;
  statutory_esi: number;
  statutory_pt: number;
  statutory_tds: number;
  other_recoveries: number;
  net_pay: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
  paid_amount: number;
  payment_reference: string | null;
  notes: string | null;
}

export interface Expense {
  id: string;
  organization_id: string;
  expense_date: string;
  amount: number;
  category_id: string;
  subcategory_id: string | null;
  project_id: string | null;
  vendor_id: string | null;
  payee_name: string | null;
  description: string | null;
  quantity: number | null;
  tax_amount: number;
  payment_method: PaymentMethod | null;
  paid_from_account_id: string | null;
  status: ExpenseStatus;
  approved_by: string | null;
  approved_at: string | null;
  entered_by: string | null;
  no_project_ack: boolean;
  notes: string | null;
  employee_id: string | null;
  daily_entry_id: string | null;
  spend_type: 'transport' | 'food' | 'stay' | 'other' | null;
  created_at: string;
  archived_at: string | null;
}

export interface DailyEntry {
  id: string;
  organization_id: string;
  employee_id: string;
  entry_date: string;
  project_id: string | null;
  site_name: string | null;
  work: string | null;
  days_planned: number | null;
  coming_from: string | null;
  stay_details: string | null;
  notes: string | null;
  source: 'dashboard' | 'telegram';
  entered_by_name: string | null;
  created_at: string;
}

/** v_daily_entries (0021): one worker's day with the money linked to it. */
export interface DailyEntryRow extends DailyEntry {
  site: string | null;
  full_name: string;
  employee_code: string;
  phone: string | null;
  trade: string;
  address: string | null;
  transport: number;
  food: number;
  stay: number;
  other: number;
  advance: number;
  total_expense: number;
  expenses_to_approve: number;
  attendance_status: AttendanceStatus | null;
  attendance_to_approve: boolean;
}

export interface BotSender {
  id: string;
  organization_id: string;
  chat_id: string;
  display_name: string;
  is_active: boolean;
  created_at: string;
}

export interface Invoice {
  id: string;
  organization_id: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string | null;
  customer_id: string;
  project_id: string | null;
  billing_name: string;
  billing_address: string | null;
  customer_gstin: string | null;
  place_of_supply_state: string;
  work_order_reference: string | null;
  tax_type: 'intra_state' | 'inter_state' | 'exempt';
  status: InvoiceStatus;
  subtotal: number;
  discount_total: number;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  tax_total: number;
  round_off: number;
  grand_total: number;
  amount_paid: number;
  advance_applied: number;
  credit_applied: number;
  balance_due: number;
  notes: string | null;
  cancelled_reason: string | null;
  tax_override_reason: string | null;
  created_by: string | null;
  updated_by: string | null;
  updated_at: string;
  created_at: string;
  archived_at: string | null;
}

export interface InvoiceItem {
  id: string;
  organization_id: string;
  invoice_id: string;
  sr_no: number;
  description: string;
  hsn_sac: string | null;
  quantity: number;
  unit: string;
  rate: number;
  discount_percent: number;
  taxable_value: number;
  gst_rate: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total: number;
}

export interface InventoryItem {
  id: string;
  organization_id: string;
  item_code: string;
  name: string;
  item_type: InventoryItemType;
  category: string | null;
  brand_model: string | null;
  serial_number: string | null;
  unit: string;
  quantity_on_hand: number;
  quantity_issued: number;
  reorder_level: number;
  purchase_price: number | null;
  current_value: number | null;
  supplier_vendor_id: string | null;
  purchase_date: string | null;
  warranty_expiry: string | null;
  storage_location: string | null;
  condition: 'good' | 'fair' | 'damaged' | 'under_repair' | 'retired';
  qr_code_value: string | null;
  photo_document_id: string | null;
  notes: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface Vendor {
  id: string;
  organization_id: string;
  legal_name: string;
  display_name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  pan: string | null;
  address: string | null;
  materials_services_supplied: string | null;
  payment_terms_days: number | null;
  status: 'active' | 'inactive';
  archived_at: string | null;
}

export interface Lead {
  id: string;
  organization_id: string;
  company_name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  source: string | null;
  referral: string | null;
  service_required: 'manpower' | 'fixed_project' | 'hybrid' | 'maintenance' | 'other' | null;
  estimated_value: number | null;
  expected_start_date: string | null;
  assigned_to: string | null;
  stage: LeadStage;
  next_follow_up_date: string | null;
  lost_reason: string | null;
  notes: string | null;
  converted_customer_id: string | null;
  converted_project_id: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface DocumentRow {
  id: string;
  organization_id: string;
  related_table: string;
  related_id: string | null;
  category: DocumentCategory;
  file_name: string;
  storage_path: string;
  file_size_bytes: number | null;
  mime_type: string | null;
  description: string | null;
  tags: string[];
  document_date: string | null;
  expiry_date: string | null;
  version: number;
  previous_version_id: string | null;
  uploaded_by: string | null;
  created_at: string;
  archived_at: string | null;
}

export interface Notification {
  id: string;
  organization_id: string;
  user_id: string | null;
  notification_type: string;
  title: string;
  message: string | null;
  related_table: string | null;
  related_id: string | null;
  severity: 'info' | 'warning' | 'critical';
  is_read: boolean;
  read_at: string | null;
  is_dismissed: boolean;
  created_at: string;
}

export interface AuditLog {
  id: string;
  organization_id: string;
  actor_id: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
  reason: string | null;
  old_values: Json;
  new_values: Json;
  created_at: string;
}

// ---------------------------------------------------------------------------
// CRM / commercial / finance / procurement row shapes (grown incrementally
// as each module was built — see file header)
// ---------------------------------------------------------------------------
export interface CustomerContact {
  id: string;
  organization_id: string;
  customer_id: string;
  name: string;
  designation: string | null;
  phone: string | null;
  email: string | null;
  is_primary: boolean;
  notes: string | null;
  created_at: string;
  archived_at: string | null;
}

export interface SalesActivity {
  id: string;
  organization_id: string;
  lead_id: string | null;
  customer_id: string | null;
  activity_type: 'call' | 'meeting' | 'note' | 'email' | 'site_visit' | 'follow_up_task';
  subject: string | null;
  notes: string | null;
  activity_date: string;
  due_date: string | null;
  done: boolean;
  created_by: string | null;
  created_at: string;
}

export interface ProjectFundingAllocation {
  id: string;
  organization_id: string;
  project_id: string;
  financial_account_id: string | null;
  amount: number;
  allocation_date: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Quotation {
  id: string;
  organization_id: string;
  quotation_number: string;
  customer_id: string;
  project_id: string | null;
  lead_id: string | null;
  quotation_date: string;
  valid_until: string | null;
  status: QuotationStatus;
  scope: string | null;
  exclusions: string | null;
  payment_terms: string | null;
  notes: string | null;
  subtotal: number;
  discount_total: number;
  taxable_value: number;
  tax_total: number;
  round_off: number;
  grand_total: number;
  converted_project_id: string | null;
  converted_invoice_id: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface QuotationItem {
  id: string;
  organization_id: string;
  quotation_id: string;
  sr_no: number;
  description: string;
  hsn_sac: string | null;
  quantity: number;
  unit: string;
  rate: number;
  discount_percent: number;
  taxable_value: number;
  gst_rate: number;
  gst_amount: number;
  total: number;
}

export interface CustomerAdvance {
  id: string;
  organization_id: string;
  customer_id: string;
  project_id: string | null;
  advance_date: string;
  amount: number;
  payment_method: PaymentMethod;
  financial_account_id: string | null;
  reference_number: string | null;
  amount_applied: number;
  balance: number;
  status: 'active' | 'fully_applied' | 'refunded';
  notes: string | null;
  created_by: string | null;
  created_at: string;
  archived_at: string | null;
}

export interface AdvanceApplication {
  id: string;
  organization_id: string;
  customer_advance_id: string;
  invoice_id: string;
  amount: number;
  applied_date: string;
  created_by: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  organization_id: string;
  customer_id: string;
  payment_date: string;
  amount: number;
  payment_method: PaymentMethod;
  financial_account_id: string | null;
  reference_number: string | null;
  notes: string | null;
  allocated_total: number;
  unallocated_amount: number;
  created_by: string | null;
  created_at: string;
  archived_at: string | null;
}

export interface PaymentAllocation {
  id: string;
  organization_id: string;
  payment_id: string;
  invoice_id: string;
  amount: number;
  created_by: string | null;
  created_at: string;
}

export interface CreditNote {
  id: string;
  organization_id: string;
  credit_note_number: string;
  invoice_id: string;
  customer_id: string;
  project_id: string | null;
  credit_note_date: string;
  reason: string;
  taxable_value: number;
  tax_total: number;
  grand_total: number;
  status: 'draft' | 'issued' | 'cancelled';
  created_by: string | null;
  created_at: string;
}

export interface CreditNoteItem {
  id: string;
  organization_id: string;
  credit_note_id: string;
  description: string;
  hsn_sac: string | null;
  quantity: number;
  rate: number;
  taxable_value: number;
  gst_rate: number;
  gst_amount: number;
  total: number;
}

export interface ExpenseCategory {
  id: string;
  organization_id: string;
  name: string;
  parent_category_id: string | null;
  is_miscellaneous: boolean;
  is_system: boolean;
  archived_at: string | null;
}

export interface FinancialAccount {
  id: string;
  organization_id: string;
  name: string;
  account_type: 'cash' | 'bank' | 'upi';
  account_number: string | null;
  ifsc: string | null;
  opening_balance: number;
  current_balance: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

export interface AccountTransaction {
  id: string;
  organization_id: string;
  financial_account_id: string;
  transaction_date: string;
  transaction_type: 'income' | 'expense' | 'transfer_in' | 'transfer_out' | 'project_allocation';
  amount: number;
  related_table: string | null;
  related_id: string | null;
  counterparty_account_id: string | null;
  description: string | null;
  created_by: string | null;
  created_at: string;
}

export interface RecurringExpenseTemplate {
  id: string;
  organization_id: string;
  name: string;
  category_id: string;
  project_id: string | null;
  amount: number;
  frequency: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  start_date: string;
  end_date: string | null;
  next_due_date: string;
  reminder_days_before: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

export interface PurchaseOrder {
  id: string;
  organization_id: string;
  po_number: string;
  vendor_id: string;
  project_id: string | null;
  po_date: string;
  expected_delivery_date: string | null;
  status: PurchaseOrderStatus;
  subtotal: number;
  tax_total: number;
  grand_total: number;
  notes: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface PurchaseOrderItem {
  id: string;
  organization_id: string;
  purchase_order_id: string;
  inventory_item_id: string | null;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  quantity_received: number;
}

export interface PurchaseReceipt {
  id: string;
  organization_id: string;
  purchase_order_id: string | null;
  vendor_id: string;
  receipt_date: string;
  receipt_number: string | null;
  invoice_reference: string | null;
  amount: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
  amount_paid: number;
  financial_account_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface PurchaseReceiptItem {
  id: string;
  organization_id: string;
  purchase_receipt_id: string;
  purchase_order_item_id: string | null;
  inventory_item_id: string | null;
  quantity_received: number;
  unit_cost: number;
  total: number;
}

export interface InventoryMovement {
  id: string;
  organization_id: string;
  inventory_item_id: string;
  movement_type: InventoryMovementType;
  quantity: number;
  project_id: string | null;
  employee_custodian_id: string | null;
  from_location: string | null;
  to_location: string | null;
  unit_cost: number | null;
  total_cost: number | null;
  reason: string | null;
  adjustment_direction: 'increase' | 'decrease' | null;
  override_negative_stock: boolean;
  related_purchase_receipt_id: string | null;
  movement_date: string;
  created_by: string | null;
  created_at: string;
}

export interface MaintenanceRecord {
  id: string;
  organization_id: string;
  inventory_item_id: string;
  scheduled_date: string | null;
  completed_date: string | null;
  cost: number | null;
  description: string | null;
  performed_by: string | null;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  created_by: string | null;
  created_at: string;
}

export interface EmployeeAdvance {
  id: string;
  organization_id: string;
  employee_id: string;
  advance_date: string;
  amount: number;
  reason: string | null;
  repayment_plan: string | null;
  balance: number;
  status: 'active' | 'fully_repaid' | 'written_off';
  created_by: string | null;
  created_at: string;
}

export interface EmployeeAdvanceRepayment {
  id: string;
  organization_id: string;
  employee_advance_id: string;
  payroll_entry_id: string | null;
  amount: number;
  repayment_date: string;
  created_by: string | null;
  created_at: string;
}

export interface PayrollAdjustment {
  id: string;
  organization_id: string;
  payroll_entry_id: string;
  adjustment_type: 'bonus' | 'allowance' | 'reimbursement' | 'deduction' | 'penalty' | 'manual';
  amount: number;
  reason: string;
  created_by: string | null;
  created_at: string;
}

export interface PayrollEntryProjectAllocation {
  id: string;
  organization_id: string;
  payroll_entry_id: string;
  project_id: string | null;
  units: number;
  amount: number;
}

export interface ProjectMilestone {
  id: string;
  organization_id: string;
  project_id: string;
  title: string;
  description: string | null;
  planned_date: string | null;
  actual_date: string | null;
  status: 'pending' | 'in_progress' | 'completed' | 'delayed';
  sequence: number;
  weight_percent: number;
  responsible_person_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectProgressUpdate {
  id: string;
  organization_id: string;
  project_id: string;
  milestone_id: string | null;
  update_date: string;
  progress_percent: number | null;
  quantity_completed: number | null;
  quantity_unit: string | null;
  notes: string | null;
  blockers: string | null;
  responsible_person_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface ProjectStaffingRequirement {
  id: string;
  organization_id: string;
  project_id: string;
  trade: string;
  required_count: number;
  notes: string | null;
  created_at: string;
}

export interface Task {
  id: string;
  organization_id: string;
  title: string;
  description: string | null;
  related_table: string | null;
  related_id: string | null;
  assigned_to: string | null;
  due_date: string | null;
  priority: 'low' | 'medium' | 'high';
  status: 'open' | 'in_progress' | 'done' | 'cancelled';
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
}

// ---------------------------------------------------------------------------
// Report/dashboard views (read-only)
// ---------------------------------------------------------------------------
export interface ProjectFinancials {
  project_id: string;
  organization_id: string;
  project_code: string;
  project_name: string;
  status: ProjectStatus;
  contract_value_excl_gst: number;
  gst_rate: number;
  contract_value_incl_gst: number;
  planned_budget: number;
  company_allocation: number;
  customer_advances_received: number;
  customer_advances_balance: number;
  invoiced_revenue_excl_gst: number;
  amount_collected: number;
  outstanding_receivables: number;
  overdue_amount: number;
  labour_cost: number;
  project_expenses: number;
  consumed_materials_cost: number;
  allocated_tools_cost: number;
  vendor_subcontractor_cost: number;
  actual_cost_to_date: number;
  current_billed_margin: number;
  committed_unpaid_cost: number;
  estimated_remaining_cost: number;
  forecast_final_cost: number;
  forecast_margin: number;
}

export interface CompanyOverview {
  organization_id: string;
  active_projects: number;
  projects_at_risk: number;
  projects_overdue: number;
  total_workers: number;
  workers_assigned_today: number;
  workers_available_today: number;
  workers_absent_today: number;
  total_contract_value: number;
  current_month_revenue_excl_gst: number;
  customer_advances_outstanding: number;
  amount_invoiced: number;
  amount_collected: number;
  outstanding_receivables: number;
  overdue_receivables: number;
  total_company_spending: number;
  current_month_payroll_liability: number;
  inventory_value: number;
  low_stock_items: number;
  forecast_gross_profit: number;
  current_operating_margin_percent: number;
}

export interface CustomerReceivables {
  customer_id: string;
  organization_id: string;
  display_name: string;
  total_outstanding: number;
  not_due: number;
  overdue_0_30: number;
  overdue_31_60: number;
  overdue_61_90: number;
  overdue_90_plus: number;
}

// ---------------------------------------------------------------------------
// Database type: only the tables/views/functions the UI code references are
// spelled out in full; grow this incrementally as more modules are built
// (see the file header — `supabase gen types` supersedes this by hand).
// ---------------------------------------------------------------------------
export interface Database {
  public: {
    Tables: {
      organizations: TableDef<Organization, Partial<Organization> & { name: string }>;
      company_settings: TableDef<CompanySettings, Partial<CompanySettings> & { organization_id: string; legal_name: string; display_name: string }>;
      profiles: TableDef<Profile, Partial<Profile> & { id: string; organization_id: string; display_name: string; email: string }>;
      customers: TableDef<Customer, Partial<Customer> & { organization_id: string; legal_name: string; display_name: string }>;
      projects: TableDef<Project, Partial<Project> & { organization_id: string; project_code: string; project_name: string; customer_id: string; place_of_supply_state: string; project_type: ProjectType }>;
      employees: TableDef<Employee, Partial<Employee> & { organization_id: string; employee_code: string; full_name: string; trade: string; wage_method: WageMethod; base_rate: number }>;
      project_assignments: TableDef<ProjectAssignment, Partial<ProjectAssignment> & { organization_id: string; project_id: string; employee_id: string; trade_at_assignment: string; start_date: string }>;
      attendance: TableDef<Attendance, Partial<Attendance> & { organization_id: string; employee_id: string; project_id: string; attendance_date: string; status: AttendanceStatus }>;
      payroll_periods: TableDef<PayrollPeriod, Partial<PayrollPeriod> & { organization_id: string; label: string; start_date: string; end_date: string }>;
      payroll_entries: TableDef<PayrollEntry, Partial<PayrollEntry> & { organization_id: string; payroll_period_id: string; employee_id: string }>;
      expenses: TableDef<Expense, Partial<Expense> & { organization_id: string; expense_date: string; amount: number; category_id: string }>;
      invoices: TableDef<Invoice, Partial<Invoice> & { organization_id: string; customer_id: string; place_of_supply_state: string; billing_name: string }>;
      invoice_items: TableDef<InvoiceItem, Partial<InvoiceItem> & { organization_id: string; invoice_id: string; sr_no: number; description: string }>;
      inventory_items: TableDef<InventoryItem, Partial<InventoryItem> & { organization_id: string; item_code: string; name: string; item_type: InventoryItemType }>;
      vendors: TableDef<Vendor, Partial<Vendor> & { organization_id: string; legal_name: string; display_name: string }>;
      leads: TableDef<Lead, Partial<Lead> & { organization_id: string; company_name: string }>;
      documents: TableDef<DocumentRow, Partial<DocumentRow> & { organization_id: string; related_table: string; category: DocumentCategory; file_name: string; storage_path: string }>;
      notifications: TableDef<Notification, Partial<Notification> & { organization_id: string; notification_type: string; title: string; severity: 'info' | 'warning' | 'critical' }>;
      audit_logs: TableDef<AuditLog, Partial<AuditLog> & { organization_id: string; action: string; table_name: string }>;
      customer_contacts: TableDef<CustomerContact, Partial<CustomerContact> & { organization_id: string; customer_id: string; name: string }>;
      sales_activities: TableDef<SalesActivity, Partial<SalesActivity> & { organization_id: string; activity_type: SalesActivity['activity_type'] }>;
      project_funding_allocations: TableDef<ProjectFundingAllocation, Partial<ProjectFundingAllocation> & { organization_id: string; project_id: string; amount: number }>;
      project_milestones: TableDef<ProjectMilestone, Partial<ProjectMilestone> & { organization_id: string; project_id: string; title: string }>;
      project_progress_updates: TableDef<ProjectProgressUpdate, Partial<ProjectProgressUpdate> & { organization_id: string; project_id: string }>;
      project_staffing_requirements: TableDef<ProjectStaffingRequirement, Partial<ProjectStaffingRequirement> & { organization_id: string; project_id: string; trade: string }>;
      quotations: TableDef<Quotation, Partial<Quotation> & { organization_id: string; customer_id: string }>;
      quotation_items: TableDef<QuotationItem, Partial<QuotationItem> & { organization_id: string; quotation_id: string; sr_no: number; description: string }>;
      customer_advances: TableDef<CustomerAdvance, Partial<CustomerAdvance> & { organization_id: string; customer_id: string; amount: number; payment_method: PaymentMethod }>;
      advance_applications: TableDef<AdvanceApplication, Partial<AdvanceApplication> & { organization_id: string; customer_advance_id: string; invoice_id: string; amount: number }>;
      payments: TableDef<Payment, Partial<Payment> & { organization_id: string; customer_id: string; amount: number; payment_method: PaymentMethod }>;
      payment_allocations: TableDef<PaymentAllocation, Partial<PaymentAllocation> & { organization_id: string; payment_id: string; invoice_id: string; amount: number }>;
      credit_notes: TableDef<CreditNote, Partial<CreditNote> & { organization_id: string; invoice_id: string; customer_id: string; reason: string }>;
      credit_note_items: TableDef<CreditNoteItem, Partial<CreditNoteItem> & { organization_id: string; credit_note_id: string; description: string }>;
      expense_categories: TableDef<ExpenseCategory, Partial<ExpenseCategory> & { organization_id: string; name: string }>;
      financial_accounts: TableDef<FinancialAccount, Partial<FinancialAccount> & { organization_id: string; name: string; account_type: FinancialAccount['account_type'] }>;
      account_transactions: TableDef<AccountTransaction, Partial<AccountTransaction> & { organization_id: string; financial_account_id: string; transaction_type: AccountTransaction['transaction_type']; amount: number }>;
      recurring_expense_templates: TableDef<RecurringExpenseTemplate, Partial<RecurringExpenseTemplate> & { organization_id: string; name: string; category_id: string; amount: number; frequency: RecurringExpenseTemplate['frequency']; start_date: string; next_due_date: string }>;
      purchase_orders: TableDef<PurchaseOrder, Partial<PurchaseOrder> & { organization_id: string; vendor_id: string }>;
      purchase_order_items: TableDef<PurchaseOrderItem, Partial<PurchaseOrderItem> & { organization_id: string; purchase_order_id: string; description: string; quantity: number }>;
      purchase_receipts: TableDef<PurchaseReceipt, Partial<PurchaseReceipt> & { organization_id: string; vendor_id: string }>;
      purchase_receipt_items: TableDef<PurchaseReceiptItem, Partial<PurchaseReceiptItem> & { organization_id: string; purchase_receipt_id: string; quantity_received: number }>;
      inventory_movements: TableDef<InventoryMovement, Partial<InventoryMovement> & { organization_id: string; inventory_item_id: string; movement_type: InventoryMovementType; quantity: number }>;
      maintenance_records: TableDef<MaintenanceRecord, Partial<MaintenanceRecord> & { organization_id: string; inventory_item_id: string }>;
      employee_advances: TableDef<EmployeeAdvance, Partial<EmployeeAdvance> & { organization_id: string; employee_id: string; amount: number }>;
      employee_advance_repayments: TableDef<EmployeeAdvanceRepayment, Partial<EmployeeAdvanceRepayment> & { organization_id: string; employee_advance_id: string; amount: number }>;
      payroll_adjustments: TableDef<PayrollAdjustment, Partial<PayrollAdjustment> & { organization_id: string; payroll_entry_id: string; adjustment_type: PayrollAdjustment['adjustment_type']; amount: number; reason: string }>;
      payroll_entry_project_allocations: TableDef<PayrollEntryProjectAllocation, Partial<PayrollEntryProjectAllocation> & { organization_id: string; payroll_entry_id: string }>;
      tasks: TableDef<Task, Partial<Task> & { organization_id: string; title: string }>;
      daily_entries: TableDef<DailyEntry, Partial<DailyEntry> & { organization_id: string; employee_id: string; entry_date: string }>;
      bot_senders: TableDef<BotSender, Partial<BotSender> & { organization_id: string; chat_id: string; display_name: string }>;
      bot_drafts: TableDef<
        { id: string; organization_id: string; chat_id: string; payload: Json; status: 'pending' | 'saved' | 'cancelled'; created_at: string; updated_at: string },
        { organization_id: string; chat_id: string; payload: Json; status?: 'pending' | 'saved' | 'cancelled'; updated_at?: string }
      >;
      bot_messages: TableDef<
        { id: string; organization_id: string; chat_id: string; message_id: string; body: string | null; reply: Json | null; created_at: string },
        { organization_id: string; chat_id: string; message_id: string; body?: string | null; reply?: Json | null }
      >;
      // Deliberately no catch-all index signature here (there used to be
      // one: `[key: string]: TableDef<Record<string, unknown>, ...>`).
      // Every table this app actually queries is listed above by name, and
      // that catch-all was silently winning over the specific entries in
      // `Views` below for every view query (e.g. `.from('v_company_overview')`)
      // — because an index signature makes `keyof Tables` just `string`,
      // the Supabase client resolved every view name as if it were an
      // unknown *table*, typing its rows as bare `Record<string, unknown>`
      // instead of the real view shape. That's what caused the "neither
      // type sufficiently overlaps" build errors on the view queries.
      // Removing it lets `.from('v_whatever')` fall through to `Views`
      // (below) and get its real, specific Row type.
    };
    Views: {
      v_project_financials: { Row: ProjectFinancials };
      v_daily_entries: { Row: DailyEntryRow };
      v_company_overview: { Row: CompanyOverview };
      v_customer_receivables: { Row: CustomerReceivables };
      v_document_expiry: { Row: DocumentRow & { related_name: string | null } };
      v_inventory_reconciliation: {
        Row: {
          inventory_item_id: string;
          organization_id: string;
          item_code: string;
          name: string;
          cached_on_hand: number;
          cached_issued: number;
          computed_on_hand: number;
          computed_issued: number;
        };
      };
      // No catch-all here either, for the same reason as Tables above —
      // every view actually queried is listed by name.
    };
    Functions: {
      // -- daily entries and Telegram bot (0021) ---------------------------
      fn_save_daily_entry: { Args: { p_organization_id: string; p_entry: Json; p_actor: string | null }; Returns: string };
      fn_approve_daily_entries: { Args: { p_organization_id: string; p_date: string; p_actor: string }; Returns: number };
      fn_delete_daily_entry: { Args: { p_organization_id: string; p_entry_id: string; p_actor: string }; Returns: undefined };
      fn_confirm_bot_draft: { Args: { p_draft_id: string; p_sender_name: string }; Returns: number };
      fn_confirm_salary_draft: { Args: { p_draft_id: string; p_sender_name: string }; Returns: Json };
      fn_assign_worker: {
        Args: {
          p_organization_id: string; p_project_id: string; p_employee_id: string; p_trade: string;
          p_start_date: string; p_end_date: string | null; p_shift: string | null; p_supervisor_employee_id: string | null;
          p_billing_rate: number | null; p_wage_method_override: string | null; p_wage_rate_override: number | null;
          p_transport_arrangement: string | null; p_accommodation_provided: boolean; p_notes: string | null;
          p_conflict_override: boolean; p_conflict_override_reason: string | null; p_actor: string;
        };
        Returns: string;
      };
      fn_record_payment: {
        Args: {
          p_organization_id: string; p_customer_id: string; p_payment_date: string; p_amount: number;
          p_method: string; p_account_id: string | null; p_reference: string | null; p_notes: string | null;
          p_allocations: Json; p_actor: string;
        };
        Returns: string;
      };
      fn_issue_invoice: { Args: { p_invoice_id: string; p_actor: string }; Returns: void };
      fn_calculate_payroll_period: { Args: { p_period_id: string; p_actor: string }; Returns: void };
      fn_refresh_notifications: { Args: { p_organization_id: string }; Returns: number };
      // -- assignments / attendance (0009) --------------------------------
      fn_next_document_number: { Args: { p_organization_id: string; p_doc_type: string; p_prefix: string; p_financial_year?: string }; Returns: string };
      fn_financial_year_label: { Args: { p_organization_id: string; p_date?: string }; Returns: string };
      fn_transfer_assignment: { Args: { p_assignment_id: string; p_new_project_id: string; p_transfer_date: string; p_notes: string | null; p_actor: string }; Returns: string };
      fn_release_assignment: { Args: { p_assignment_id: string; p_release_date: string; p_reason: string | null; p_actor: string }; Returns: void };
      fn_bulk_release_project: { Args: { p_project_id: string; p_release_date: string; p_reason: string | null; p_actor: string }; Returns: number };
      fn_upsert_attendance_row: {
        Args: {
          p_organization_id: string; p_employee_id: string; p_project_id: string; p_assignment_id: string | null;
          p_attendance_date: string; p_shift: string | null; p_check_in: string | null; p_check_out: string | null;
          p_status: string; p_override_hours: boolean; p_override_regular_hours: number | null;
          p_override_overtime_hours: number | null; p_override_reason: string | null; p_supervisor_note: string | null;
          p_actor: string;
        };
        Returns: string;
      };
      fn_approve_attendance: { Args: { p_attendance_ids: string[]; p_actor: string }; Returns: number };
      fn_reopen_attendance: { Args: { p_attendance_id: string; p_reason: string; p_actor: string }; Returns: void };
      // -- payroll (0010) --------------------------------------------------
      fn_add_payroll_adjustment: { Args: { p_entry_id: string; p_adjustment_type: string; p_amount: number; p_reason: string; p_actor: string }; Returns: string };
      fn_set_payroll_statutory_amounts: { Args: { p_entry_id: string; p_pf: number | null; p_esi: number | null; p_pt: number | null; p_tds: number | null; p_actor: string }; Returns: void };
      fn_record_advance_repayment: { Args: { p_employee_advance_id: string; p_payroll_entry_id: string | null; p_amount: number; p_actor: string }; Returns: void };
      fn_approve_payroll_period: { Args: { p_period_id: string; p_actor: string }; Returns: void };
      fn_lock_payroll_period: { Args: { p_period_id: string; p_actor: string }; Returns: void };
      fn_record_payroll_payment: { Args: { p_entry_id: string; p_amount: number; p_reference: string | null; p_financial_account_id: string | null; p_actor: string }; Returns: void };
      // -- inventory (0011) --------------------------------------------------
      fn_receive_inventory: { Args: { p_organization_id: string; p_inventory_item_id: string; p_quantity: number; p_unit_cost: number | null; p_related_purchase_receipt_id: string | null; p_movement_date: string | null; p_actor: string }; Returns: string };
      fn_issue_inventory: { Args: { p_organization_id: string; p_inventory_item_id: string; p_quantity: number; p_project_id: string | null; p_employee_custodian_id: string | null; p_override_negative_stock: boolean; p_reason: string | null; p_actor: string }; Returns: string };
      fn_return_inventory: { Args: { p_organization_id: string; p_inventory_item_id: string; p_quantity: number; p_project_id: string | null; p_employee_custodian_id: string | null; p_reason: string | null; p_actor: string }; Returns: string };
      fn_consume_inventory: { Args: { p_organization_id: string; p_inventory_item_id: string; p_quantity: number; p_project_id: string | null; p_override_negative_stock: boolean; p_reason: string | null; p_actor: string }; Returns: string };
      fn_transfer_inventory: { Args: { p_organization_id: string; p_inventory_item_id: string; p_quantity: number; p_from_project_id: string | null; p_to_project_id: string; p_reason: string | null; p_actor: string }; Returns: string };
      fn_adjust_inventory: { Args: { p_organization_id: string; p_inventory_item_id: string; p_quantity: number; p_direction: 'increase' | 'decrease'; p_reason: string; p_actor: string }; Returns: string };
      fn_mark_inventory_condition: { Args: { p_organization_id: string; p_inventory_item_id: string; p_quantity: number; p_movement_type: string; p_project_id: string | null; p_employee_custodian_id: string | null; p_reason: string; p_actor: string }; Returns: string };
      // -- finance / commercial (0012) --------------------------------------
      fn_post_account_transaction: { Args: { p_organization_id: string; p_account_id: string; p_date: string | null; p_type: string; p_amount: number; p_related_table: string | null; p_related_id: string | null; p_counterparty_account_id: string | null; p_description: string | null; p_actor: string }; Returns: string };
      fn_transfer_funds: { Args: { p_organization_id: string; p_from_account_id: string; p_to_account_id: string; p_amount: number; p_date: string | null; p_notes: string | null; p_actor: string }; Returns: void };
      fn_apply_advance: { Args: { p_advance_id: string; p_invoice_id: string; p_amount: number; p_actor: string }; Returns: string };
      fn_record_customer_advance: { Args: { p_organization_id: string; p_customer_id: string; p_project_id: string | null; p_date: string; p_amount: number; p_method: string; p_account_id: string | null; p_reference: string | null; p_notes: string | null; p_actor: string }; Returns: string };
      fn_allocate_project_funding: { Args: { p_organization_id: string; p_project_id: string; p_account_id: string | null; p_amount: number; p_date: string | null; p_notes: string | null; p_actor: string }; Returns: string };
      fn_approve_expense: { Args: { p_expense_id: string; p_actor: string }; Returns: void };
      fn_mark_expense_paid: { Args: { p_expense_id: string; p_account_id: string; p_actor: string }; Returns: void };
      fn_reject_expense: { Args: { p_expense_id: string; p_reason: string; p_actor: string }; Returns: void };
      fn_reverse_expense: { Args: { p_expense_id: string; p_reason: string; p_actor: string }; Returns: void };
      fn_confirm_recurring_expense: { Args: { p_template_id: string; p_actor: string }; Returns: string };
      fn_receive_purchase_order: { Args: { p_purchase_order_id: string; p_receipt_date: string | null; p_receipt_number: string | null; p_invoice_reference: string | null; p_lines: Json; p_actor: string }; Returns: string };
      fn_record_purchase_payment: { Args: { p_purchase_receipt_id: string; p_amount: number; p_account_id: string | null; p_actor: string }; Returns: void };
      fn_send_quotation: { Args: { p_quotation_id: string; p_actor: string }; Returns: void };
      fn_cancel_invoice: { Args: { p_invoice_id: string; p_reason: string; p_actor: string }; Returns: void };
      fn_issue_credit_note: { Args: { p_credit_note_id: string; p_actor: string }; Returns: void };
      fn_cancel_credit_note: { Args: { p_credit_note_id: string; p_reason: string; p_actor: string }; Returns: void };
      fn_send_purchase_order: { Args: { p_po_id: string; p_actor: string }; Returns: void };
      fn_convert_lead_to_customer: { Args: { p_lead_id: string; p_actor: string }; Returns: string };
      fn_mark_lead_won: { Args: { p_lead_id: string; p_customer_id: string; p_project_id: string | null; p_actor: string }; Returns: void };
      fn_mark_lead_lost: { Args: { p_lead_id: string; p_reason: string; p_actor: string }; Returns: void };
      fn_convert_quotation_to_invoice: { Args: { p_quotation_id: string; p_actor: string }; Returns: string };
      // -- lifecycle (0014) --------------------------------------------------
      fn_archive_record: { Args: { p_table_name: string; p_record_id: string; p_reason: string | null; p_actor: string }; Returns: void };
      fn_restore_record: { Args: { p_table_name: string; p_record_id: string; p_reason: string | null; p_actor: string }; Returns: void };
      fn_record_login: { Args: { p_user_id: string }; Returns: void };
      fn_record_export: { Args: { p_organization_id: string; p_table_name: string; p_reason: string | null; p_actor: string }; Returns: void };
      [key: string]: { Args: Record<string, unknown>; Returns: unknown };
    };
  };
}
