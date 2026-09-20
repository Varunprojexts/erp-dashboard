import 'server-only';
import { createClient } from '@/lib/supabase/server';

/**
 * Best-effort audit-trail entry for a CSV export (spec section 17 lists
 * "export" as an audit action). Called from each exportXCsv Server Action
 * right after the export data is fetched successfully. Never throws — an
 * export the user already has in hand should never be undone by a logging
 * failure.
 */
export async function recordExport(organizationId: string, actorId: string, tableName: string): Promise<void> {
  try {
    const supabase = await createClient();
    await supabase.rpc('fn_record_export', {
      p_organization_id: organizationId,
      p_table_name: tableName,
      p_reason: null,
      p_actor: actorId,
    });
  } catch {
    // non-fatal
  }
}
