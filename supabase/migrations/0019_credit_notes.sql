-- ============================================================================
-- 0019_credit_notes.sql
-- Closes a gap left open by earlier migrations: credit_notes/credit_note_items
-- (0003) and their RLS (0015) were created, but no function ever issued one
-- or fed it back into an invoice's own numbers. fn_recalc_invoice_totals
-- (0012) computed balance_due from amount_paid + advance_applied only, so
-- every receivables figure in the app (v_customer_receivables,
-- v_company_overview, the invoice detail page) would have kept showing an
-- invoice as fully owed even after a credit note reduced what the customer
-- actually owes — a correction that both this spec's "credit notes correct
-- issued invoices" requirement and ordinary GST practice depend on.
--
-- Fix: a cached `credit_applied` column on invoices (mirroring
-- amount_paid/advance_applied), summed from *issued* credit notes and
-- folded into balance_due by fn_recalc_invoice_totals; and the two status
-- transitions a credit note needs (fn_issue_credit_note, mirroring
-- fn_issue_invoice/fn_send_quotation's numbering pattern, and
-- fn_cancel_credit_note, mirroring fn_cancel_invoice) — both ending with a
-- call to fn_recalc_invoice_totals so the parent invoice's cached figures
-- stay correct with no separate reconciliation step required.
-- ============================================================================

alter table invoices add column if not exists credit_applied numeric(14,2) not null default 0;

create or replace function fn_recalc_invoice_totals(p_invoice_id uuid) returns void
language plpgsql as $$
declare
  v_paid numeric; v_advance numeric; v_credit numeric; v_grand numeric; v_status text; v_due date;
begin
  select coalesce(sum(amount), 0) into v_paid from payment_allocations where invoice_id = p_invoice_id;
  select coalesce(sum(amount), 0) into v_advance from advance_applications where invoice_id = p_invoice_id;
  select coalesce(sum(grand_total), 0) into v_credit from credit_notes where invoice_id = p_invoice_id and status = 'issued';
  select grand_total, status, due_date into v_grand, v_status, v_due from invoices where id = p_invoice_id;

  update invoices
     set amount_paid = v_paid,
         advance_applied = v_advance,
         credit_applied = v_credit,
         balance_due = v_grand - v_paid - v_advance - v_credit,
         status = case
           when status in ('draft','cancelled') then status
           -- A credit note is a correction to what was billed, not an
           -- ordinary collections event — once any issued credit note
           -- exists against this invoice, its status says so explicitly
           -- rather than quietly reporting 'paid' or 'partially_paid' off
           -- a balance that credit already reduced. Cancelling the credit
           -- note (v_credit back to 0) lets normal status resume.
           when v_credit > 0 then 'credit_adjusted'
           when v_grand - v_paid - v_advance <= 0 then 'paid'
           when v_paid + v_advance > 0 then 'partially_paid'
           when v_due is not null and v_due < current_date then 'overdue'
           else 'issued'
         end
   where id = p_invoice_id;
end;
$$;

create or replace function fn_issue_credit_note(p_credit_note_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_status text; v_invoice_id uuid; v_invoice_status text; v_number text;
begin
  select organization_id, status, invoice_id into v_org, v_status, v_invoice_id from credit_notes where id = p_credit_note_id for update;
  if v_status <> 'draft' then raise exception 'Only a draft credit note can be issued (current status: %).', v_status; end if;

  select status into v_invoice_status from invoices where id = v_invoice_id for update;
  if v_invoice_status in ('draft', 'cancelled') then
    raise exception 'Cannot issue a credit note against an invoice that is % — issue the invoice first.', v_invoice_status;
  end if;

  select fn_next_document_number(v_org, 'credit_note', (select credit_note_prefix from company_settings where organization_id = v_org), fn_financial_year_label(v_org)) into v_number;
  update credit_notes set credit_note_number = v_number, status = 'issued' where id = p_credit_note_id;

  perform fn_recalc_invoice_totals(v_invoice_id);
end;
$$;

create or replace function fn_cancel_credit_note(p_credit_note_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_status text; v_invoice_id uuid;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'A reason is required to cancel a credit note.'; end if;

  select organization_id, status, invoice_id into v_org, v_status, v_invoice_id from credit_notes where id = p_credit_note_id for update;
  if v_status <> 'issued' then raise exception 'Only an issued credit note can be cancelled (current status: %).', v_status; end if;

  update credit_notes set status = 'cancelled' where id = p_credit_note_id;
  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'reverse', 'credit_notes', p_credit_note_id, p_reason);

  perform fn_recalc_invoice_totals(v_invoice_id);
end;
$$;
