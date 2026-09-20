'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { projectSchema, assignWorkerSchema } from '@/lib/validation/project';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { getNextProjectCode, listActiveCustomersForSelect, listAvailableEmployeesForSelect, listOtherProjectsForSelect } from './queries';

export async function createProject(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = projectSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('projects')
      .insert({ ...parsed.data, organization_id: profile.organization_id, created_by: profile.id, updated_by: profile.id })
      .select('id')
      .single();
    if (error) throw error;
    revalidatePath('/projects');
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not create project — check the project code is unique.');
  }
}

export async function updateProject(id: string, raw: unknown): Promise<ActionResult> {
  const parsed = projectSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.from('projects').update({ ...parsed.data, updated_by: profile.id }).eq('id', id);
    if (error) throw error;
    revalidatePath('/projects');
    revalidatePath(`/projects/${id}`);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not update project.');
  }
}

export async function suggestNextProjectCode(): Promise<string> {
  const { profile } = await getCurrentProfile();
  return getNextProjectCode(profile.organization_id);
}

export async function getCustomerOptions() {
  const { profile } = await getCurrentProfile();
  return listActiveCustomersForSelect(profile.organization_id);
}

export async function getEmployeeOptions() {
  const { profile } = await getCurrentProfile();
  return listAvailableEmployeesForSelect(profile.organization_id);
}

export async function assignWorker(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = assignWorkerSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const v = parsed.data;
    const { data, error } = await supabase.rpc('fn_assign_worker', {
      p_organization_id: profile.organization_id,
      p_project_id: v.project_id,
      p_employee_id: v.employee_id,
      p_trade: v.trade,
      p_start_date: v.start_date,
      p_end_date: v.end_date || null,
      p_shift: v.shift || null,
      p_supervisor_employee_id: null,
      p_billing_rate: v.billing_rate ?? null,
      p_wage_method_override: v.wage_method_override ?? null,
      p_wage_rate_override: v.wage_rate_override ?? null,
      p_transport_arrangement: v.transport_arrangement || null,
      p_accommodation_provided: v.accommodation_provided,
      p_notes: v.notes || null,
      p_conflict_override: v.conflict_override,
      p_conflict_override_reason: v.conflict_override_reason || null,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/projects/${v.project_id}`);
    revalidatePath('/scheduling');
    return actionOk({ id: data as string });
  } catch (error) {
    return actionError(error, 'Could not assign worker.');
  }
}

export async function releaseAssignment(assignmentId: string, projectId: string, releaseDate: string, reason: string | null): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_release_assignment', {
      p_assignment_id: assignmentId,
      p_release_date: releaseDate,
      p_reason: reason,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/projects/${projectId}`);
    revalidatePath('/scheduling');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not release worker.');
  }
}

export async function getOtherProjectOptions(currentProjectId: string) {
  const { profile } = await getCurrentProfile();
  return listOtherProjectsForSelect(profile.organization_id, currentProjectId);
}

/**
 * Moves a worker off their current assignment onto a new project as of
 * transferDate — spec: "Support ... transfers between projects. Record
 * every transfer in assignment history rather than overwriting the past."
 * fn_transfer_assignment (0009) ends the old assignment (status
 * 'transferred'), writes an assignment_history row, and opens a fresh
 * assignment on the new project in one transaction.
 */
export async function transferAssignment(
  assignmentId: string,
  currentProjectId: string,
  newProjectId: string,
  transferDate: string,
  notes: string | null
): Promise<ActionResult<{ newAssignmentId: string }>> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('fn_transfer_assignment', {
      p_assignment_id: assignmentId,
      p_new_project_id: newProjectId,
      p_transfer_date: transferDate,
      p_notes: notes,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/projects/${currentProjectId}`);
    revalidatePath(`/projects/${newProjectId}`);
    revalidatePath('/scheduling');
    return actionOk({ newAssignmentId: data as string });
  } catch (error) {
    return actionError(error, 'Could not transfer this worker.');
  }
}

/**
 * Releases every currently-active assignment on a project in one call —
 * spec: "Allow bulk release from a completed project." Loops
 * fn_release_assignment per worker (0009) so each one still gets its own
 * assignment_history row and availability update; nothing here is a
 * shortcut around that per-worker bookkeeping.
 */
export async function bulkReleaseProject(projectId: string, releaseDate: string, reason: string | null): Promise<ActionResult<{ releasedCount: number }>> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('fn_bulk_release_project', {
      p_project_id: projectId,
      p_release_date: releaseDate,
      p_reason: reason,
      p_actor: profile.id,
    });
    if (error) throw error;
    revalidatePath(`/projects/${projectId}`);
    revalidatePath('/scheduling');
    return actionOk({ releasedCount: (data as number) ?? 0 });
  } catch (error) {
    return actionError(error, 'Could not bulk-release workers from this project.');
  }
}
