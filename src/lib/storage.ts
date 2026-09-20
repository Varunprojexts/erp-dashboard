import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * The one private bucket every document lives in (see supabase/migrations/
 * 0016_storage.sql). Objects are keyed "{organization_id}/{related_table}/
 * {related_id|'company'}/{timestamp}-{filename}" so the bucket's RLS
 * policies can gate access purely on the first path segment matching the
 * caller's organization — nothing here is ever served from a public URL.
 */
export const DOCUMENTS_BUCKET = 'documents';

/** Strips characters Storage keys don't like and collapses whitespace. */
function sanitizeFileName(name: string): string {
  return name.trim().replace(/[^a-zA-Z0-9.\-_]+/g, '_').slice(-180);
}

export function documentStoragePath(organizationId: string, relatedTable: string, relatedId: string | null, fileName: string): string {
  const segment = relatedId ?? 'company';
  return `${organizationId}/${relatedTable}/${segment}/${Date.now()}-${sanitizeFileName(fileName)}`;
}

/**
 * Every read goes through a short-lived signed URL (spec section 13: no
 * document is ever public) rather than a public bucket URL.
 */
export async function getSignedDocumentUrl(supabase: SupabaseClient, storagePath: string, expiresInSeconds = 300): Promise<string | null> {
  const { data, error } = await supabase.storage.from(DOCUMENTS_BUCKET).createSignedUrl(storagePath, expiresInSeconds);
  if (error || !data) return null;
  return data.signedUrl;
}
