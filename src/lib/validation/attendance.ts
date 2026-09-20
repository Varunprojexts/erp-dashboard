import { z } from 'zod';

export const attendanceRowSchema = z.object({
  employee_id: z.string().uuid(),
  project_id: z.string().uuid(),
  assignment_id: z.string().uuid().optional().nullable(),
  attendance_date: z.string().min(1),
  shift: z.string().optional().nullable(),
  check_in: z.string().optional().nullable(),
  check_out: z.string().optional().nullable(),
  status: z.enum(['present', 'absent', 'half_day', 'paid_leave', 'unpaid_leave', 'weekly_off', 'holiday', 'sick_leave', 'not_scheduled']),
  override_hours: z.coerce.boolean().default(false),
  override_regular_hours: z.coerce.number().optional().nullable(),
  override_overtime_hours: z.coerce.number().optional().nullable(),
  override_reason: z.string().optional().nullable(),
  supervisor_note: z.string().optional().nullable(),
});

export type AttendanceRowFormValues = z.infer<typeof attendanceRowSchema>;

export const ATTENDANCE_STATUSES = [
  'present', 'absent', 'half_day', 'paid_leave', 'unpaid_leave', 'weekly_off', 'holiday', 'sick_leave', 'not_scheduled',
] as const;
