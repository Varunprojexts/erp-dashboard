import { z } from 'zod';

export const payrollPeriodSchema = z.object({
  label: z.string().min(1, 'Required'),
  start_date: z.string().min(1, 'Required'),
  end_date: z.string().min(1, 'Required'),
  payroll_day_rule: z.enum(['calendar_days', 'fixed_26', 'fixed_30']),
});

export type PayrollPeriodFormValues = z.infer<typeof payrollPeriodSchema>;
