-- ============================================================================
-- 0017_grants.sql
-- Privilege grants. This is the second line of defense behind RLS: even if
-- a policy were ever misconfigured, `authenticated` simply does not hold
-- the DELETE privilege on financial/workforce tables at all, and `anon`
-- holds nothing anywhere (spec: "anonymous visitors must have no access").
-- ============================================================================

grant usage on schema public to authenticated;
revoke all on schema public from anon;

-- Base: select/insert/update everywhere RLS policies exist for them.
-- (DELETE is granted only on the short allowlist below.)
do $$
declare t text;
begin
  for t in
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
  loop
    execute format('grant select, insert, update on %I to authenticated;', t);
  end loop;

  for t in
    select table_name from information_schema.views where table_schema = 'public'
  loop
    execute format('grant select on %I to authenticated;', t);
  end loop;
end
$$;

-- audit_logs is select+insert only (no update, ever — see 0015's comment);
-- revoke the update this loop just granted.
revoke update on audit_logs from authenticated;

-- organizations and document_number_sequences are never written directly
-- by the app (organizations via seed/provisioning; sequences only via
-- fn_next_document_number, a SECURITY DEFINER-equivalent path that runs as
-- table owner regardless of grants).
revoke insert, update on organizations from authenticated;
revoke insert, update on document_number_sequences from authenticated;

-- The narrow DELETE allowlist, matching the RLS delete policies in 0015.
grant delete on customer_contacts, sales_activities, project_staffing_requirements,
  project_milestones, employee_skills, tasks, quotation_items, purchase_order_items,
  credit_note_items, invoice_items to authenticated;

-- Every RPC function is reachable by any authenticated org member (all
-- five users have equal access in v1); each function still enforces its
-- own business rules (balance checks, reasons-required, status guards).
grant execute on all functions in schema public to authenticated;
