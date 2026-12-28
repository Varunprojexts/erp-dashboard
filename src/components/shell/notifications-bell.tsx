'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { fetchNotifications, markAllNotificationsRead, markNotificationRead } from '@/lib/queries/notifications';
import { createClient } from '@/lib/supabase/client';
import type { Notification } from '@/lib/types/database';

const SEVERITY_DOT: Record<Notification['severity'], string> = {
  info: 'bg-primary',
  warning: 'bg-warning',
  critical: 'bg-destructive',
};

export function NotificationsBell({ organizationId }: { organizationId: string }) {
  const [notifications, setNotifications] = React.useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [open, setOpen] = React.useState(false);

  const load = React.useCallback(async () => {
    const { notifications, unreadCount } = await fetchNotifications();
    setNotifications(notifications);
    setUnreadCount(unreadCount);
  }, []);

  React.useEffect(() => {
    load();
    window.addEventListener('app:refresh', load);
    return () => window.removeEventListener('app:refresh', load);
  }, [load]);

  // Narrow realtime usage per ARCHITECTURE.md: only the notification bell
  // subscribes live, so a teammate's action (e.g. an invoice going overdue)
  // shows up without a manual refresh.
  React.useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`notifications:${organizationId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `organization_id=eq.${organizationId}` },
        () => load()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [organizationId, load]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Notifications" className="relative shrink-0">
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-semibold">Notifications</span>
          {unreadCount > 0 && (
            <button
              className="text-xs text-primary hover:underline"
              onClick={async () => {
                await markAllNotificationsRead();
                load();
              }}
            >
              Mark all read
            </button>
          )}
        </div>
        <div className="max-h-96 overflow-y-auto">
          {notifications.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">You&apos;re all caught up.</p>
          )}
          {notifications.map((n) => (
            <button
              key={n.id}
              onClick={async () => {
                if (!n.is_read) {
                  await markNotificationRead(n.id);
                  load();
                }
              }}
              className={cn(
                'flex w-full items-start gap-2 border-b px-3 py-2.5 text-left last:border-0 hover:bg-accent',
                !n.is_read && 'bg-primary/5'
              )}
            >
              <span className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', SEVERITY_DOT[n.severity])} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{n.title}</p>
                {n.message && <p className="line-clamp-2 text-xs text-muted-foreground">{n.message}</p>}
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                </p>
              </div>
              {!n.is_read && <Badge className="mt-0.5 h-fit shrink-0 px-1.5 py-0 text-[10px]">New</Badge>}
            </button>
          ))}
        </div>
        <div className="border-t p-2 text-center">
          <Link href="/reports/notifications" className="text-xs text-primary hover:underline" onClick={() => setOpen(false)}>
            View all
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
