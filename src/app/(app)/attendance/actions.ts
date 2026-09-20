'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { attendanceRowSchema, type AttendanceRowFormValues } from '@/lib/validation/attendance';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { getProjectRosterForDate, listActiveProjectsForSelect } from './queries';

export async function getProjectOptions() {
  const { profile } = await getCurrentProfile();
  return listActiveProjectsForSelect(profile.organization_id);
}

export async function getRoster(projectId: string, date: string) {
  return getProjectRosterForDate(projectId, date);
}

export async function markAttendanceRow(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = attendanceRowSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const v = parsed.data;
    const { data, error } = await supabase.rpc('fn_upsert_attendance_row', {
      p_organization_id: profile.organization_id,
      p_employee_id: v.employee_id,
      p_project_id: v.project_id,
      p_assignment_id: v.assignment_id ?? null,
      p_attendance_date: v.attendance_date,
      p_shift: v.shift || null,
      p_check_in: v.check_in || null,
      p_check_out: v.check_out || null,
      p_status: v.status,
      p_override_hours: v.override_hours,
      p_override_regular_hours: v.override_regular_hours ?? null,
      p_override_overtime_hours: v.override_overtime_hours ?? null,
      p_override_reason: v.override_reason || null,
      p_supervisor_note: v.supervisor_note || null,
      p_actor: profile.id,
    });
    if (error) throw error;
    return actionOk({ id: data as string });
  } catch (error) {
    return actionError(error, 'Could not save attendance.');
  }
}

/**
 * Bulk entry: one row per employee on the roster. Each call to
 * fn_upsert_attendance_row is itself atomic (INSERT...ON CONFLICT), so a
 * failure partway through (e.g. one employee's date falls in a locked
 * payroll period) leaves everything before it saved — the response lists
 * exactly which rows failed so the supervisor can fix just those.
 */
export async function bulkMarkAttendance(rows: AttendanceRowFormValues[]): Promise<ActionResult<{ saved: number; failed: { employee_id: string; error: string }[] }>> {
  const { profile } = await getCurrentProfile();
  const supabase = await createClient();
  let saved = 0;
  const failed: { employee_id: string; error: string }[] = [];

  for (const raw of rows) {
    const parsed = attendanceRowSchema.safeParse(raw);
    if (!parsed.success) {
      failed.push({ employee_id: raw.employee_id, error: 'Invalid row.' });
      continue;
    }
    const v = parsed.data;
    const { error } = await supabase.rpc('fn_upsert_attendance_row', {
      p_organization_id: profile.organization_id,
      p_employee_id: v.employee_id,
      p_project_id: v.project_id,
      p_assignment_id: v.assignment_id ?? null,
      p_attendance_date: v.attendance_date,
      p_shift: v.shift || null,
      p_check_in: v.check_in || null,
      p_check_out: v.check_out || null,
      p_status: v.status,
      p_override_hours: v.override_hours,
      p_override_regular_hours: v.override_regular_hours ?? null,
      p_override_overtime_hours: v.override_overtime_hours ?? null,
      p_override_reason: v.override_reason || null,
      p_supervisor_note: v.supervisor_note || null,
      p_actor: profile.id,
    });
    if (error) failed.push({ employee_id: v.employee_id, error: error.message });
    else saved += 1;
  }

  revalidatePath('/attendance');
  return actionOk({ saved, failed });
}

export async function approveAttendance(ids: string[]): Promise<ActionResult<{ approved: number }>> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('fn_approve_attendance', { p_attendance_ids: ids, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/attendance');
    return actionOk({ approved: data as number });
  } catch (error) {
    return actionError(error, 'Could not approve attendance.');
  }
}

export async function reopenAttendance(id: string, reason: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_reopen_attendance', { p_attendance_id: id, p_reason: reason, p_actor: profile.id });
    if (error) throw error;
    revalidatePath('/attendance');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not reopen attendance.');
  }
}
