'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { actionError, actionOk, type ActionResult } from './action-result';

/**
 * Generic soft-delete/undo, shared across every module that needs it
 * rather than reimplemented per table — mirrors fn_archive_record /
 * fn_restore_record's own allowlist (0014_lifecycle.sql). Spec: "Use soft
 * deletion or archival for important business records" — nothing here is
 * ever a hard DELETE, and both actions are always audit-logged with a
 * human-entered reason (archive) or note (restore).
 */
export type ArchivableTable =
  | 'customers' | 'leads' | 'projects' | 'employees' | 'quotations' | 'invoices' | 'payments'
  | 'customer_advances' | 'vendors' | 'purchase_orders' | 'inventory_items' | 'documents' | 'expense_categories';

export async function archiveRecord(tableName: ArchivableTable, recordId: string, reason: string, revalidate: string[]): Promise<ActionResult> {
  if (!reason || reason.trim().length < 3) {
    return { success: false, error: 'A reason is required to archive a record.' };
  }
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_archive_record', {
      p_table_name: tableName,
      p_record_id: recordId,
      p_reason: reason,
      p_actor: profile.id,
    });
    if (error) throw error;
    for (const path of revalidate) revalidatePath(path);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not archive this record.');
  }
}

export async function restoreRecord(tableName: ArchivableTable, recordId: string, revalidate: string[]): Promise<ActionResult> {
  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const { error } = await supabase.rpc('fn_restore_record', {
      p_table_name: tableName,
      p_record_id: recordId,
      p_reason: 'Restored from archive',
      p_actor: profile.id,
    });
    if (error) throw error;
    for (const path of revalidate) revalidatePath(path);
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not restore this record.');
  }
}
