'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { documentMetaSchema } from '@/lib/validation/document';
import { actionError, actionOk, type ActionResult } from '@/lib/actions/action-result';
import { documentStoragePath, getSignedDocumentUrl, DOCUMENTS_BUCKET } from '@/lib/storage';
import { getDocument } from './queries';

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB — generous for scanned contracts/photos, still bounded

/**
 * Every document is: 1) uploaded into the private Storage bucket at a
 * path keyed by org/related record, 2) recorded as a row in `documents`.
 * Not wrapped in a single DB transaction (Storage and Postgres are
 * separate systems here), so on a metadata-insert failure we best-effort
 * remove the just-uploaded object rather than leaving an orphaned file
 * with no database record pointing at it.
 */
export async function uploadDocument(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: 'Choose a file to upload.' };
  }
  if (file.size > MAX_FILE_BYTES) {
    return { success: false, error: 'File is larger than the 25 MB limit.' };
  }

  const raw = {
    related_table: formData.get('related_table'),
    related_id: formData.get('related_id') || null,
    category: formData.get('category'),
    description: formData.get('description') || null,
    tags: formData.get('tags') || null,
    document_date: formData.get('document_date') || null,
    expiry_date: formData.get('expiry_date') || null,
  };
  const parsed = documentMetaSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: 'Check the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors };
  }

  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const v = parsed.data;
    const path = documentStoragePath(profile.organization_id, v.related_table, v.related_id ?? null, file.name);

    const { error: uploadError } = await supabase.storage.from(DOCUMENTS_BUCKET).upload(path, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
    if (uploadError) throw uploadError;

    const { data, error: insertError } = await supabase
      .from('documents')
      .insert({
        organization_id: profile.organization_id,
        related_table: v.related_table,
        related_id: v.related_id ?? null,
        category: v.category,
        file_name: file.name,
        storage_path: path,
        file_size_bytes: file.size,
        mime_type: file.type || null,
        description: v.description || null,
        tags: v.tags ? v.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
        document_date: v.document_date || null,
        expiry_date: v.expiry_date || null,
        uploaded_by: profile.id,
      })
      .select('id')
      .single();

    if (insertError) {
      await supabase.storage.from(DOCUMENTS_BUCKET).remove([path]);
      throw insertError;
    }

    revalidatePath('/documents');
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not upload the document.');
  }
}

export async function uploadDocumentVersion(previousDocumentId: string, formData: FormData): Promise<ActionResult<{ id: string }>> {
  const previous = await getDocument(previousDocumentId);
  if (!previous) return { success: false, error: 'Original document not found.' };

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { success: false, error: 'Choose a file to upload.' };
  if (file.size > MAX_FILE_BYTES) return { success: false, error: 'File is larger than the 25 MB limit.' };

  try {
    const { profile } = await getCurrentProfile();
    const supabase = await createClient();
    const path = documentStoragePath(profile.organization_id, previous.related_table, previous.related_id, file.name);

    const { error: uploadError } = await supabase.storage.from(DOCUMENTS_BUCKET).upload(path, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
    if (uploadError) throw uploadError;

    const { data, error: insertError } = await supabase
      .from('documents')
      .insert({
        organization_id: profile.organization_id,
        related_table: previous.related_table,
        related_id: previous.related_id,
        category: previous.category,
        file_name: file.name,
        storage_path: path,
        file_size_bytes: file.size,
        mime_type: file.type || null,
        description: previous.description,
        tags: previous.tags,
        document_date: previous.document_date,
        expiry_date: previous.expiry_date,
        version: previous.version + 1,
        previous_version_id: previous.id,
        uploaded_by: profile.id,
      })
      .select('id')
      .single();

    if (insertError) {
      await supabase.storage.from(DOCUMENTS_BUCKET).remove([path]);
      throw insertError;
    }

    revalidatePath('/documents');
    return actionOk({ id: data.id as string });
  } catch (error) {
    return actionError(error, 'Could not upload the new version.');
  }
}

export async function getDocumentSignedUrl(documentId: string): Promise<ActionResult<{ url: string }>> {
  try {
    const supabase = await createClient();
    const { data: doc, error } = await supabase.from('documents').select('storage_path').eq('id', documentId).single();
    if (error || !doc) throw error ?? new Error('Document not found');
    const url = await getSignedDocumentUrl(supabase, doc.storage_path);
    if (!url) return actionError(null, 'Could not generate a link for this file.');
    return actionOk({ url });
  } catch (error) {
    return actionError(error, 'Could not open this document.');
  }
}

export async function archiveDocument(id: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('documents').update({ archived_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    revalidatePath('/documents');
    return actionOk(undefined);
  } catch (error) {
    return actionError(error, 'Could not remove the document.');
  }
}
