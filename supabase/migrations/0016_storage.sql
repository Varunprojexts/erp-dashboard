-- ============================================================================
-- 0016_storage.sql
-- One private Supabase Storage bucket for every document in the system.
-- Objects are stored at "{organization_id}/{related_table}/{related_id}/
-- {filename}" so RLS can gate access purely on the first path segment
-- matching the caller's organization — the same pattern used everywhere
-- else in this schema. There is no public bucket anywhere (spec section 13).
-- The app never uses a public URL; every read goes through
-- supabase.storage.createSignedUrl() with a short expiry (src/lib/storage.ts).
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

create policy documents_bucket_select on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = fn_current_org()::text);

create policy documents_bucket_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = fn_current_org()::text);

create policy documents_bucket_update on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = fn_current_org()::text)
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = fn_current_org()::text);

-- No delete policy: superseded files are kept (documents.previous_version_id
-- preserves history per spec section 13), matching the archive-not-delete
-- pattern used for every other table.
