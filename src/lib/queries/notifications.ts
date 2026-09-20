'use server';

import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import type { Notification } from '@/lib/types/database';
import { revalidatePath } from 'next/cache';

export async function fetchNotifications(): Promise<{ notifications: Notification[]; unreadCount: number }> {
  const supabase = await createClient();
  const { profile } = await getCurrentProfile();

  const { data } = await supabase
    .from('notifications')
    .select('*')
    .eq('organization_id', profile.organization_id)
    .or(`user_id.eq.${profile.id},user_id.is.null`)
    .eq('is_dismissed', false)
    .order('created_at', { ascending: false })
    .limit(20);

  const notifications = (data ?? []) as Notification[];
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  return { notifications, unreadCount };
}

export async function markNotificationRead(notificationId: string) {
  const supabase = await createClient();
  await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', notificationId);
  revalidatePath('/', 'layout');
}

export async function markAllNotificationsRead() {
  const supabase = await createClient();
  const { profile } = await getCurrentProfile();
  await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('organization_id', profile.organization_id)
    .or(`user_id.eq.${profile.id},user_id.is.null`)
    .eq('is_read', false);
  revalidatePath('/', 'layout');
}
