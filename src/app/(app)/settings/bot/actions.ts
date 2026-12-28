'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';

export async function setBotSenderActive(id: string, isActive: boolean): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.from('bot_senders').update({ is_active: isActive }).eq('id', id).eq('organization_id', profile.organization_id);
    if (error) throw error;
    revalidatePath('/settings/bot');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not change this person.');
  }
}
