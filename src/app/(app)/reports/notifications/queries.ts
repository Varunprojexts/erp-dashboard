import { createClient } from '@/lib/supabase/server';
import type { Notification } from '@/lib/types/database';

export async function listAllNotifications(
  organizationId: string,
  profileId: string,
  filters: { unreadOnly?: boolean } = {}
): Promise<Notification[]> {
  const supabase = await createClient();
  let query = supabase
    .from('notifications')
    .select('*')
    .eq('organization_id', organizationId)
    .or(`user_id.eq.${profileId},user_id.is.null`)
    .eq('is_dismissed', false)
    .order('created_at', { ascending: false })
    .limit(200);

  if (filters.unreadOnly) query = query.eq('is_read', false);

  const { data } = await query;
  return (data ?? []) as Notification[];
}
