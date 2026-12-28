import { GlobalSearch } from '@/components/shell/global-search';
import { NotificationsBell } from '@/components/shell/notifications-bell';
import { QuickCreateMenu } from '@/components/shell/quick-create-menu';
import { UserMenu } from '@/components/shell/user-menu';
import { MobileNav } from '@/components/shell/mobile-nav';
import { RefreshButton, ThemeButton } from '@/components/shell/top-buttons';
import type { Profile } from '@/lib/types/database';

export function Topbar({ profile, email }: { profile: Profile; email: string }) {
  return (
    <header className="flex h-20 shrink-0 items-center gap-2 px-4 sm:gap-3 lg:px-6">
      <MobileNav />
      <GlobalSearch />
      <span className="hidden sm:block"><QuickCreateMenu /></span>
      <div className="ml-auto flex items-center gap-2">
        <RefreshButton />
        <NotificationsBell organizationId={profile.organization_id} />
        <ThemeButton />
        <UserMenu name={profile.display_name} email={email} role={profile.role} />
      </div>
    </header>
  );
}
