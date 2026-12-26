'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export interface LoginState {
  error?: string;
}

export async function login(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const next = String(formData.get('next') ?? '/overview');

  if (!email || !password) {
    return { error: 'Enter your email and password.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: 'Incorrect email or password.' };
  }

  // Deactivated users, and logins never added from Settings > Users, have no
  // profile visible to them (fn_current_org, 0020). RLS blocks their data
  // either way; this gives them a clear message instead of an error page.
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', data.user.id)
    .maybeSingle();
  if (!profileError && !profile) {
    await supabase.auth.signOut();
    return { error: 'This account does not have access. Ask an admin to activate it.' };
  }

  // Best-effort: records the login in profiles.last_login_at + audit_logs
  // (spec section 17 lists "login" as an audit action). Never blocks
  // sign-in if it fails for any reason.
  if (data.user) {
    try {
      await supabase.rpc('fn_record_login', { p_user_id: data.user.id });
    } catch {
      // non-fatal — sign-in already succeeded above
    }
  }

  redirect(next.startsWith('/') ? next : '/overview');
}

export async function requestPasswordReset(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim();
  if (!email) return { error: 'Enter your email.' };

  const supabase = await createClient();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? '';
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl}/reset-password`,
  });

  // Deliberately don't reveal whether the address exists — same message either way.
  if (error) {
    return { error: 'Something went wrong. Try again in a moment.' };
  }
  return {};
}

export async function updatePassword(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');

  if (password.length < 8) {
    return { error: 'Password must be at least 8 characters.' };
  }
  if (password !== confirm) {
    return { error: 'Passwords do not match.' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return { error: 'Could not update password. Your reset link may have expired — request a new one.' };
  }

  redirect('/overview');
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
