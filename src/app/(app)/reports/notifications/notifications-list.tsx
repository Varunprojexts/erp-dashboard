'use client';

import { useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/ui/use-toast';
import { markNotificationRead, markAllNotificationsRead } from '@/lib/queries/notifications';
import { refreshNotifications, dismissNotification } from './actions';
import { RefreshCw, X } from 'lucide-react';
import type { Notification } from '@/lib/types/database';

const SEVERITY_STYLE: Record<Notification['severity'], string> = {
  info: 'bg-primary/10 text-primary border-primary/30',
  warning: 'bg-warning/15 text-warning border-warning/30',
  critical: 'bg-destructive/10 text-destructive border-destructive/30',
};

/** related_table -> a route that can show that record; anything not listed here (milestones, tasks, recurring templates — whose id alone isn't enough to build a working link) renders with no link. */
const RELATED_LINK: Record<string, (id: string) => string> = {
  invoices: (id) => `/invoices/${id}`,
  projects: (id) => `/projects/${id}`,
  employees: (id) => `/employees/${id}`,
  payroll_periods: (id) => `/payroll/${id}`,
  inventory_items: () => `/inventory`,
  documents: () => `/documents`,
};

export function NotificationsList({ notifications, unreadOnly }: { notifications: Notification[]; unreadOnly: boolean }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  function setFilter(unread: boolean) {
    const params = new URLSearchParams(searchParams.toString());
    if (unread) params.set('unread', '1');
    else params.delete('unread');
    router.push(`?${params.toString()}`);
  }

  function refresh() {
    startTransition(async () => {
      const result = await refreshNotifications();
      if (result.success) {
        toast({ title: result.data.created > 0 ? `${result.data.created} new notification(s)` : 'Up to date', description: result.data.created > 0 ? undefined : 'No new notifications from live data.' });
        router.refresh();
      } else {
        toast({ title: 'Could not refresh', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          <Button size="sm" variant={unreadOnly ? 'outline' : 'default'} onClick={() => setFilter(false)}>All</Button>
          <Button size="sm" variant={unreadOnly ? 'default' : 'outline'} onClick={() => setFilter(true)}>Unread</Button>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="gap-1.5" disabled={pending} onClick={refresh}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh from live data
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              startTransition(async () => {
                await markAllNotificationsRead();
                router.refresh();
              })
            }
          >
            Mark all read
          </Button>
        </div>
      </div>

      <div className="divide-y rounded-md border">
        {notifications.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nothing to show here.</p>
        )}
        {notifications.map((n) => {
          const href = RELATED_LINK[n.related_table ?? '']?.(n.related_id ?? '');
          const content = (
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-medium">{n.title}</p>
                <Badge variant="outline" className={cn(SEVERITY_STYLE[n.severity], 'text-[10px]')}>{n.severity}</Badge>
                {!n.is_read && <Badge className="text-[10px]">New</Badge>}
              </div>
              {n.message && <p className="mt-0.5 text-sm text-muted-foreground">{n.message}</p>}
              <p className="mt-1 text-xs text-muted-foreground">{formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}</p>
            </div>
          );
          return (
            <div key={n.id} className={cn('flex items-start gap-3 px-4 py-3', !n.is_read && 'bg-primary/5')}>
              {href ? (
                <Link
                  href={href}
                  className="flex flex-1 items-start gap-3"
                  onClick={() => {
                    if (!n.is_read) startTransition(async () => { await markNotificationRead(n.id); });
                  }}
                >
                  {content}
                </Link>
              ) : (
                <button
                  className="flex flex-1 items-start gap-3 text-left"
                  onClick={() => {
                    if (!n.is_read) startTransition(async () => { await markNotificationRead(n.id); router.refresh(); });
                  }}
                >
                  {content}
                </button>
              )}
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7 shrink-0"
                title="Dismiss"
                onClick={() =>
                  startTransition(async () => {
                    await dismissNotification(n.id);
                    router.refresh();
                  })
                }
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
