import { PageHeader } from '@/components/page-header';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { listAllNotifications } from './queries';
import { NotificationsList } from './notifications-list';

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const unreadOnly = sp.unread === '1';
  const notifications = await listAllNotifications(profile.organization_id, profile.id, { unreadOnly });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Notifications"
        description="Derived from live data — overdue invoices, low stock, approaching deadlines and more. Nothing here is hand-entered."
      />
      <NotificationsList notifications={notifications} unreadOnly={unreadOnly} />
    </div>
  );
}
