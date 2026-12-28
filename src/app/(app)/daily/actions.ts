'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { isIsoDate } from '@/lib/daily/dates';
import { dailyEntrySchema, type DailyEntryInput } from '@/lib/validation/daily-entry';
import type { Json } from '@/lib/types/database';

function refresh() {
  revalidatePath('/daily');
  for (const path of ['/employees', '/attendance', '/finance', '/payroll', '/projects']) revalidatePath(path, 'layout');
}

export async function saveDailyEntry(input: DailyEntryInput): Promise<ActionResult> {
  try {
    const parsed = dailyEntrySchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Please check the form.' };
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_save_daily_entry', {
      p_organization_id: profile.organization_id,
      p_entry: { ...parsed.data, source: 'dashboard', entered_by_name: profile.display_name } as unknown as Json,
      p_actor: profile.id,
    });
    if (error) throw error;
    refresh();
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not save this entry.');
  }
}

export async function deleteDailyEntry(id: string): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_delete_daily_entry', { p_organization_id: profile.organization_id, p_entry_id: id, p_actor: profile.id });
    if (error) throw error;
    refresh();
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not delete this entry.');
  }
}

export async function approveDay(date: string): Promise<ActionResult<number>> {
  try {
    if (!isIsoDate(date)) return { success: false, error: 'Invalid date.' };
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('fn_approve_daily_entries', {
      p_organization_id: profile.organization_id,
      p_date: date,
      p_actor: profile.id,
    });
    if (error) throw error;
    refresh();
    return actionOk(Number(data ?? 0));
  } catch (error) {
    return actionError(error, 'Could not approve this day.');
  }
}
