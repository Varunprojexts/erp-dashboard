import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Profile, CompanySettings } from '@/lib/types/database';

/**
 * Every server component/action that needs "who is this and which
 * organization's data should they see" calls this instead of hitting
 * auth.getUser()+profiles directly, so the shape is consistent everywhere.
 * organization_id is what every query filters on — RLS enforces it too,
 * this just saves an extra round trip and keeps the call site simple.
 */
export async function getCurrentProfile(): Promise<{ profile: Profile; email: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile, error } = await supabase.from('profiles').select('*').eq('id', user.id).single();

  if (error || !profile) {
    // Either this user was deactivated while signed in (RLS then hides their
    // profile) or was never added from Settings > Users. Not a normal
    // "not logged in" state — fail loudly rather than looping
    // back to /login, which would look like an auth failure to the user.
    throw new Error(
      `Signed in as ${user.email} but this account has no active profile. Ask an admin to add or reactivate you from Settings > Users.`
    );
  }

  return { profile: profile as Profile, email: user.email ?? profile.email };
}

/** Company settings are read constantly (currency/GST/payroll config) — one place to fetch them. */
export async function getCompanySettings(organizationId: string): Promise<CompanySettings> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('company_settings')
    .select('*')
    .eq('organization_id', organizationId)
    .single();

  if (error || !data) {
    throw new Error('Company settings row is missing for this organization — this should have been seeded at signup.');
  }

  return data as CompanySettings;
}
