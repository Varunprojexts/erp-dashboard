import { z } from 'zod';

export const projectSchema = z.object({
  project_code: z.string().min(1, 'Required'),
  project_name: z.string().min(2, 'Required'),
  customer_id: z.string().uuid('Select a customer'),
  customer_contact_id: z.string().uuid().optional().nullable(),
  site_address: z.string().optional().nullable(),
  site_city: z.string().optional().nullable(),
  site_state: z.string().optional().nullable(),
  site_pincode: z.string().optional().nullable(),
  place_of_supply_state: z.string().min(1, 'Required — determines GST type on this project\'s invoices'),
  project_type: z.enum(['manpower_supply', 'fixed_price', 'milestone', 'rate_quantity', 'maintenance', 'hybrid']),
  description: z.string().optional().nullable(),
  scope_of_work: z.string().optional().nullable(),
  status: z.enum(['draft', 'awaiting_approval', 'upcoming', 'active', 'on_hold', 'at_risk', 'completed', 'closed', 'cancelled']).default('draft'),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  contract_number: z.string().optional().nullable(),
  contract_date: z.string().optional().nullable(),
  work_order_number: z.string().optional().nullable(),
  work_order_date: z.string().optional().nullable(),
  start_date: z.string().optional().nullable(),
  planned_end_date: z.string().optional().nullable(),
  contract_value_excl_gst: z.coerce.number().min(0).default(0),
  gst_rate: z.coerce.number().min(0).max(100).default(18),
  planned_budget: z.coerce.number().min(0).default(0),
  billing_method: z.enum(['hourly', 'daily', 'monthly', 'milestone', 'quantity', 'fixed']).default('fixed'),
  payment_terms: z.string().optional().nullable(),
  retention_percent: z.coerce.number().min(0).max(100).default(0),
});

export type ProjectFormValues = z.infer<typeof projectSchema>;

export const assignWorkerSchema = z.object({
  project_id: z.string().uuid(),
  employee_id: z.string().uuid('Select an employee'),
  trade: z.string().min(1, 'Required'),
  start_date: z.string().min(1, 'Required'),
  end_date: z.string().optional().nullable(),
  shift: z.string().optional().nullable(),
  billing_rate: z.coerce.number().min(0).optional().nullable(),
  wage_method_override: z.enum(['hourly', 'daily', 'monthly']).optional().nullable(),
  wage_rate_override: z.coerce.number().min(0).optional().nullable(),
  transport_arrangement: z.string().optional().nullable(),
  accommodation_provided: z.coerce.boolean().default(false),
  notes: z.string().optional().nullable(),
  conflict_override: z.coerce.boolean().default(false),
  conflict_override_reason: z.string().optional().nullable(),
});

export type AssignWorkerFormValues = z.infer<typeof assignWorkerSchema>;
