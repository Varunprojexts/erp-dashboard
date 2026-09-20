import { z } from 'zod';

/**
 * Mirrors company_settings' columns/CHECK constraints exactly (see
 * 0001_core.sql). This is the schema the spec means by "nothing hardcoded
 * that an accountant might need to change" — every GST/payroll rule an
 * accountant edits here, validated the same way on the client (fast
 * feedback) and again in the Server Action (defense in depth).
 */
export const companySettingsSchema = z.object({
  legal_name: z.string().min(2, 'Required'),
  display_name: z.string().min(2, 'Required'),
  address_line1: z.string().optional().nullable(),
  address_line2: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().min(1, 'Required — determines CGST+SGST vs IGST'),
  state_code: z.string().max(2).optional().nullable(),
  pincode: z.string().optional().nullable(),
  gstin: z
    .string()
    .optional()
    .nullable()
    .refine((v) => !v || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(v), 'Invalid GSTIN format'),
  pan: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  website: z.string().optional().nullable(),
  bank_name: z.string().optional().nullable(),
  bank_account_name: z.string().optional().nullable(),
  bank_account_no: z.string().optional().nullable(),
  bank_ifsc: z.string().optional().nullable(),
  bank_branch: z.string().optional().nullable(),
  upi_id: z.string().optional().nullable(),
  default_payment_terms: z.string().optional().nullable(),
  default_quotation_validity_days: z.coerce.number().int().min(0),
  authorised_signatory_name: z.string().optional().nullable(),
  authorised_signatory_designation: z.string().optional().nullable(),
  invoice_prefix: z.string().min(1),
  quotation_prefix: z.string().min(1),
  purchase_order_prefix: z.string().min(1),
  credit_note_prefix: z.string().min(1),
  employee_code_prefix: z.string().min(1),
  project_code_prefix: z.string().min(1),
  item_code_prefix: z.string().min(1),
  financial_year_start_month: z.coerce.number().int().min(1).max(12),
  gst_enabled: z.coerce.boolean(),
  default_gst_rate: z.coerce.number().min(0).max(100),
  gst_rate_options: z.array(z.coerce.number()).min(1),
  overtime_multiplier: z.coerce.number().min(1),
  monthly_payroll_day_rule: z.enum(['calendar_days', 'fixed_26', 'fixed_30']),
  standard_working_hours_per_day: z.coerce.number().min(1).max(24),
  half_day_hours_threshold: z.coerce.number().min(0).max(24),
  half_day_pay_fraction: z.coerce.number().min(0).max(1),
  statutory_pf_enabled: z.coerce.boolean(),
  statutory_pf_employee_percent: z.coerce.number().min(0).max(100),
  statutory_esi_enabled: z.coerce.boolean(),
  statutory_esi_employee_percent: z.coerce.number().min(0).max(100),
  statutory_pt_enabled: z.coerce.boolean(),
  statutory_tds_enabled: z.coerce.boolean(),
  low_stock_default_reorder_level: z.coerce.number().min(0),
});

export type CompanySettingsFormValues = z.infer<typeof companySettingsSchema>;
