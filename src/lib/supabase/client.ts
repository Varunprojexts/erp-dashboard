'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/lib/types/database';

/**
 * Browser-side Supabase client. Uses the anon key only — every table is
 * protected by RLS (supabase/migrations/0015_rls.sql), so the anon key
 * alone never exposes another organization's data. The service-role key
 * is never imported here or in any file under src/app or src/components;
 * it only ever lives in src/lib/supabase/admin.ts, which is server-only.
 */
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
