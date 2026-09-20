import { getCurrentProfile } from '@/lib/auth/get-profile';
import { Sidebar } from '@/components/shell/sidebar';
import { Topbar } from '@/components/shell/topbar';
import { Toaster } from '@/components/ui/toaster';

/**
 * Shared shell for everything under (app): collapsible-on-mobile sidebar,
 * top bar (search/notifications/quick-create/user menu), and the toast
 * host. getCurrentProfile() redirects to /login itself if there's no
 * session — middleware.ts already does this too, but this is the real,
 * RLS-respecting check (middleware is a UX convenience, not the boundary).
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile, email } = await getCurrentProfile();

  return (
    <div className="flex h-screen overflow-hidden bg-muted/30">
      <aside className="hidden w-60 shrink-0 flex-col border-r bg-card lg:flex">
        <div className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
            BO
          </div>
          <span className="truncate text-sm font-semibold">Business Operations</span>
        </div>
        <Sidebar className="flex-1" />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar profile={profile} email={email} />
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
      </div>
      <Toaster />
    </div>
  );
}
