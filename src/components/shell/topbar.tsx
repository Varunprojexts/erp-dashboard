import { GlobalSearch } from '@/components/shell/global-search';
import { NotificationsBell } from '@/components/shell/notifications-bell';
import { QuickCreateMenu } from '@/components/shell/quick-create-menu';
import { UserMenu } from '@/components/shell/user-menu';
import { MobileNav } from '@/components/shell/mobile-nav';
import type { Profile } from '@/lib/types/database';

export function Topbar({ profile, email }: { profile: Profile; email: string }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b bg-card px-4">
      <MobileNav />
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-2">
        <QuickCreateMenu />
        <NotificationsBell organizationId={profile.organization_id} />
        <UserMenu name={profile.display_name} email={email} role={profile.role} />
      </div>
    </header>
  );
}
