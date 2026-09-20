'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';

/**
 * Notifications are derived from live state (overdue invoices, low stock,
 * approaching project end dates, etc.) rather than hand-entered, so
 * "refresh" just re-runs that scan — fn_refresh_notifications is
 * idempotent (matches on type + related record before inserting), so
 * calling it repeatedly, including from this button, never creates
 * duplicates.
 */
export async function refreshNotifications(): Promise<ActionResult<{ created: number }>> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('fn_refresh_notifications', { p_organization_id: profile.organization_id });
    if (error) throw error;
    revalidatePath('/reports/notifications');
    revalidatePath('/', 'layout');
    return actionOk({ created: (data as number) ?? 0 });
  } catch (error) {
    return actionError(error, 'Could not refresh notifications.');
  }
}

export async function dismissNotification(id: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('notifications').update({ is_dismissed: true }).eq('id', id);
    if (error) throw error;
    revalidatePath('/reports/notifications');
    revalidatePath('/', 'layout');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not dismiss this notification.');
  }
}
