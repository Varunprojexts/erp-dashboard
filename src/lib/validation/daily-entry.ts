import { z } from 'zod';
import { isIsoDate } from '@/lib/daily/dates';

const text = (max: number) => z.string().trim().max(max).nullable();
const money = z.number({ invalid_type_error: 'Enter amounts as numbers' }).min(0, 'Amounts cannot be negative').max(1_000_000, 'That amount looks too large');

/** Matches the keys fn_save_daily_entry reads (0021). */
export const dailyEntrySchema = z.object({
  mode: z.enum(['add', 'set']),
  entry_date: z.string().refine(isIsoDate, 'Choose a valid date'),
  employee_id: z.string().uuid().nullable(),
  new_employee: z
    .object({
      full_name: z.string().trim().min(2, 'Enter the worker\'s name').max(80),
      phone: text(20),
      address: text(200),
      trade: z.string().trim().min(1, 'Choose the job').max(80),
      daily_wage: z.number({ invalid_type_error: 'Enter the daily wage' }).positive('Enter the daily wage').max(100_000),
    })
    .nullable(),
  project_id: z.string().uuid().nullable(),
  site_name: text(120),
  work: text(80),
  days_planned: z.number().int('Days must be a whole number').min(1).max(365).nullable(),
  coming_from: text(80),
  stay_details: text(120),
  notes: text(300),
  transport: money,
  food: money,
  stay: money,
  other: money,
  advance: money,
}).refine((v) => Boolean(v.employee_id) !== Boolean(v.new_employee), 'Choose a worker');

export type DailyEntryInput = z.input<typeof dailyEntrySchema>;
