import 'server-only';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';

/**
 * Service-role Supabase client. Bypasses RLS entirely — use it ONLY for
 * the handful of genuinely admin-only operations that must run outside
 * any single user's org scope, such as provisioning a new teammate's
 * auth.users row from Settings > Users (see
 * createUser() in src/app/(app)/settings/actions.ts). Never import this in a
 * Client Component (the `server-only` import makes that a build error),
 * and never use it as a shortcut around RLS for ordinary reads/writes —
 * those always go through server.ts or client.ts so RLS keeps doing its
 * job.
 */
export function createAdminClient() {
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}
