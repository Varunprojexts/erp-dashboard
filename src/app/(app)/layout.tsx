import { getCurrentProfile } from '@/lib/auth/get-profile';
import { Rail } from '@/components/shell/sidebar';
import { Topbar } from '@/components/shell/topbar';
import { Toaster } from '@/components/ui/toaster';

/**
 * Shared shell for everything under (app): slim icon menu (a drawer on phones),
 * top bar (search/notifications/quick-create/user menu), and the toast
 * host. getCurrentProfile() redirects to /login itself if there's no
 * session — middleware.ts already does this too, but this is the real,
 * RLS-respecting check (middleware is a UX convenience, not the boundary).
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile, email } = await getCurrentProfile();

  return (
    <div className="flex h-screen app-backdrop overflow-hidden">
      <Rail />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar profile={profile} email={email} />
        <main className="flex-1 overflow-y-auto p-4 pt-1 lg:px-6 lg:pb-6 lg:pt-1">{children}</main>
      </div>
      <Toaster />
    </div>
  );
}
