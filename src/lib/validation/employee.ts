import { z } from 'zod';

export const employeeSchema = z.object({
  employee_code: z.string().min(1, 'Required'),
  full_name: z.string().min(2, 'Required'),
  phone: z.string().optional().nullable(),
  alternate_phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  pincode: z.string().optional().nullable(),
  emergency_contact_name: z.string().optional().nullable(),
  emergency_contact_phone: z.string().optional().nullable(),
  trade: z.string().min(1, 'Required'),
  custom_trade: z.string().optional().nullable(),
  skill_level: z.enum(['helper', 'semi_skilled', 'skilled', 'highly_skilled', 'supervisor']).optional().nullable(),
  years_experience: z.coerce.number().min(0).optional().nullable(),
  employment_type: z.enum(['permanent', 'temporary', 'contract', 'casual', 'subcontracted']).default('temporary'),
  joining_date: z.string().min(1, 'Required'),
  leaving_date: z.string().optional().nullable(),
  status: z.enum(['active', 'inactive', 'available', 'on_project', 'on_leave']).default('available'),
  wage_method: z.enum(['hourly', 'daily', 'monthly']),
  base_rate: z.coerce.number().min(0, 'Required'),
  overtime_multiplier_override: z.coerce.number().min(1).optional().nullable(),
  default_shift: z.string().optional().nullable(),
  bank_account_name: z.string().optional().nullable(),
  bank_account_no: z.string().optional().nullable(),
  bank_ifsc: z.string().optional().nullable(),
  upi_id: z.string().optional().nullable(),
  payment_preference: z.enum(['bank', 'upi', 'cash']).default('cash'),
  payroll_notes: z.string().optional().nullable(),
  aadhaar_last4: z.string().max(4).optional().nullable(),
  pan_number: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export type EmployeeFormValues = z.infer<typeof employeeSchema>;

export const TRADES = [
  'Mason', 'Carpenter', 'Electrician', 'Plumber', 'Welder', 'Helper', 'Painter',
  'Bar Bender', 'Scaffolder', 'Fitter', 'Operator', 'Supervisor', 'Rigger', 'Other',
];
