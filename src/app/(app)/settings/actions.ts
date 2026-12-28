'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { companySettingsSchema } from '@/lib/validation/settings';
import { recordExport } from '@/lib/actions/record-export';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';

export async function updateCompanySettings(raw: unknown): Promise<ActionResult> {
  const parsed = companySettingsSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }

  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase
      .from('company_settings')
      .update(parsed.data)
      .eq('organization_id', profile.organization_id);

    if (error) throw error;
    revalidatePath('/settings');
    revalidatePath('/', 'layout');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not save company settings.');
  }
}

export interface CreateUserInput {
  email: string;
  displayName: string;
  role: 'admin' | 'owner' | 'accountant' | 'hr' | 'site_supervisor';
  temporaryPassword: string;
}

/**
 * Provisions a new teammate: creates the auth.users row (service-role only
 * — this is the one legitimate use of admin.ts) and the matching profiles
 * row in the same organization. The temporary password is shown once in
 * the success toast; there's no email delivery in this build (see
 * ARCHITECTURE.md assumption #4), so the admin communicates it directly.
 */
export async function createUser(input: CreateUserInput): Promise<ActionResult> {
  try {
    const { profile: actor } = await getCurrentProfile();
    if (!input.email || !input.displayName || input.temporaryPassword.length < 8) {
      return { success: false, error: 'Email, name, and an 8+ character temporary password are required.' };
    }

    const { createAdminClient } = await import('@/lib/supabase/admin');
    const admin = createAdminClient();

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: input.email,
      password: input.temporaryPassword,
      email_confirm: true,
      user_metadata: { organization_id: actor.organization_id, display_name: input.displayName },
    });
    if (createError || !created.user) {
      throw new Error(createError?.message ?? 'Could not create the auth user.');
    }

    // This is what grants access: since 0020, new auth users get no profile
    // from the database trigger. It stays an upsert so it also works against
    // a database where 0020 has not been applied yet and the older trigger
    // has already created the row.
    const { error: profileError } = await admin.from('profiles').upsert(
      {
        id: created.user.id,
        organization_id: actor.organization_id,
        display_name: input.displayName,
        email: input.email,
        role: input.role,
        is_active: true,
      },
      { onConflict: 'id' }
    );

    if (profileError) {
      // Roll back the orphaned auth user rather than leaving a login with no profile.
      await admin.auth.admin.deleteUser(created.user.id);
      throw profileError;
    }

    revalidatePath('/settings/users');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not create the user.');
  }
}

export async function setUserActive(userId: string, isActive: boolean): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    if (userId === profile.id && !isActive) {
      return { success: false, error: 'You cannot deactivate your own account. Ask another user to do it.' };
    }
    const supabase = await createClient();
    const { error } = await supabase.from('profiles').update({ is_active: isActive }).eq('id', userId);
    if (error) throw error;
    revalidatePath('/settings/users');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update the user.');
  }
}

/** Leaves a line in the change history each time someone downloads everything. */
export async function recordFullDownload(): Promise<void> {
  const { profile } = await getCurrentProfile();
  await recordExport(profile.organization_id, profile.id, 'all_data');
}
