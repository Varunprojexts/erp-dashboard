-- ============================================================================
-- 0012_functions_finance.sql
-- Cash accounts, invoicing/payments/advances (the balance-critical path),
-- expenses, purchases-to-inventory, and lead/quotation conversions.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Cash ledger. transaction_type 'transfer_out'/'transfer_in' move money
-- between the company's own accounts; 'project_allocation' earmarks funds
-- to a project. Neither is ever read as an expense or as revenue (spec
-- section 9) — the reporting views in 0013 only ever look at 'income' and
-- 'expense' rows for the profit-and-loss numbers.
-- ----------------------------------------------------------------------------
create or replace function fn_post_account_transaction(
  p_organization_id uuid, p_account_id uuid, p_date date, p_type text, p_amount numeric,
  p_related_table text, p_related_id uuid, p_counterparty_account_id uuid, p_description text, p_actor uuid
) returns uuid
language plpgsql
as $$
declare v_id uuid;
begin
  insert into account_transactions (organization_id, financial_account_id, transaction_date, transaction_type, amount, related_table, related_id, counterparty_account_id, description, created_by)
  values (p_organization_id, p_account_id, coalesce(p_date, current_date), p_type, p_amount, p_related_table, p_related_id, p_counterparty_account_id, p_description, p_actor)
  returning id into v_id;

  update financial_accounts
     set current_balance = current_balance + case when p_type in ('income','transfer_in') then p_amount else -p_amount end
   where id = p_account_id;

  if p_type = 'transfer_out' and p_counterparty_account_id is not null then
    insert into account_transactions (organization_id, financial_account_id, transaction_date, transaction_type, amount, related_table, related_id, counterparty_account_id, description, created_by)
    values (p_organization_id, p_counterparty_account_id, coalesce(p_date, current_date), 'transfer_in', p_amount, p_related_table, p_related_id, p_account_id, p_description, p_actor);

    update financial_accounts set current_balance = current_balance + p_amount where id = p_counterparty_account_id;
  end if;

  return v_id;
end;
$$;

create or replace function fn_transfer_funds(
  p_organization_id uuid, p_from_account_id uuid, p_to_account_id uuid, p_amount numeric, p_date date, p_notes text, p_actor uuid
) returns void language sql as $$
  select fn_post_account_transaction(p_organization_id, p_from_account_id, p_date, 'transfer_out', p_amount, 'financial_accounts', p_to_account_id, p_to_account_id, p_notes, p_actor);
$$;

-- ----------------------------------------------------------------------------
-- Invoice/advance/payment cache recalculation — the single place these
-- three cached figures are ever written (see 0003 file header).
-- ----------------------------------------------------------------------------
create or replace function fn_recalc_invoice_totals(p_invoice_id uuid) returns void
language plpgsql as $$
declare
  v_paid numeric; v_advance numeric; v_grand numeric; v_status text; v_due date;
begin
  select coalesce(sum(amount), 0) into v_paid from payment_allocations where invoice_id = p_invoice_id;
  select coalesce(sum(amount), 0) into v_advance from advance_applications where invoice_id = p_invoice_id;
  select grand_total, status, due_date into v_grand, v_status, v_due from invoices where id = p_invoice_id;

  update invoices
     set amount_paid = v_paid,
         advance_applied = v_advance,
         balance_due = v_grand - v_paid - v_advance,
         status = case
           when status in ('draft','cancelled','credit_adjusted') then status
           when v_grand - v_paid - v_advance <= 0 then 'paid'
           when v_paid + v_advance > 0 then 'partially_paid'
           when v_due is not null and v_due < current_date then 'overdue'
           else 'issued'
         end
   where id = p_invoice_id;
end;
$$;

-- Guarantees amount_paid/advance_applied/balance_due are correct from the
-- moment an invoice row exists, no matter which code path created it
-- (a plain draft insert, fn_convert_quotation_to_invoice, a future import,
-- ...) rather than relying on every insert path to remember to call
-- fn_recalc_invoice_totals itself.
create or replace function fn_trg_invoice_after_insert() returns trigger
language plpgsql as $$
begin
  perform fn_recalc_invoice_totals(new.id);
  return new;
end;
$$;
create trigger trg_invoices_after_insert after insert on invoices
  for each row execute function fn_trg_invoice_after_insert();

create or replace function fn_recalc_advance_balance(p_advance_id uuid) returns void
language plpgsql as $$
declare v_applied numeric; v_amount numeric; v_status text;
begin
  select coalesce(sum(amount), 0) into v_applied from advance_applications where customer_advance_id = p_advance_id;
  select amount, status into v_amount, v_status from customer_advances where id = p_advance_id;
  update customer_advances
     set amount_applied = v_applied,
         balance = v_amount - v_applied,
         status = case when v_status = 'refunded' then 'refunded' when v_amount - v_applied <= 0 then 'fully_applied' else 'active' end
   where id = p_advance_id;
end;
$$;

create or replace function fn_recalc_payment_totals(p_payment_id uuid) returns void
language plpgsql as $$
declare v_allocated numeric; v_amount numeric;
begin
  select coalesce(sum(amount), 0) into v_allocated from payment_allocations where payment_id = p_payment_id;
  select amount into v_amount from payments where id = p_payment_id;
  update payments set allocated_total = v_allocated, unallocated_amount = v_amount - v_allocated where id = p_payment_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Recording a payment and allocating it across one or more invoices is one
-- atomic operation. p_allocations is an array of {"invoice_id":"...","amount":n}.
-- Guards: allocations can never exceed the payment total, and no single
-- allocation can exceed that invoice's current outstanding balance.
-- ----------------------------------------------------------------------------
create or replace function fn_record_payment(
  p_organization_id uuid, p_customer_id uuid, p_payment_date date, p_amount numeric, p_method text,
  p_account_id uuid, p_reference text, p_notes text, p_allocations jsonb, p_actor uuid
) returns uuid
language plpgsql as $$
declare
  v_payment_id uuid;
  v_alloc jsonb;
  v_running_total numeric := 0;
  v_invoice_id uuid;
  v_alloc_amount numeric;
  v_invoice_balance numeric;
  v_invoice_customer uuid;
begin
  insert into payments (organization_id, customer_id, payment_date, amount, payment_method, financial_account_id, reference_number, notes, created_by)
  values (p_organization_id, p_customer_id, coalesce(p_payment_date, current_date), p_amount, p_method, p_account_id, p_reference, p_notes, p_actor)
  returning id into v_payment_id;

  for v_alloc in select * from jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) loop
    v_invoice_id := (v_alloc->>'invoice_id')::uuid;
    v_alloc_amount := (v_alloc->>'amount')::numeric;
    v_running_total := v_running_total + v_alloc_amount;

    if v_running_total > p_amount then
      raise exception 'Allocated amount (%) exceeds the payment total (%).', v_running_total, p_amount;
    end if;

    select balance_due, customer_id into v_invoice_balance, v_invoice_customer from invoices where id = v_invoice_id for update;
    if v_invoice_customer <> p_customer_id then
      raise exception 'Invoice % does not belong to this customer.', v_invoice_id;
    end if;
    if v_alloc_amount > v_invoice_balance then
      raise exception 'Allocation (%) exceeds invoice %''s outstanding balance (%).', v_alloc_amount, v_invoice_id, v_invoice_balance;
    end if;

    insert into payment_allocations (organization_id, payment_id, invoice_id, amount, created_by)
    values (p_organization_id, v_payment_id, v_invoice_id, v_alloc_amount, p_actor);

    perform fn_recalc_invoice_totals(v_invoice_id);
  end loop;

  perform fn_recalc_payment_totals(v_payment_id);

  if p_account_id is not null then
    perform fn_post_account_transaction(p_organization_id, p_account_id, p_payment_date, 'income', p_amount, 'payments', v_payment_id, null, 'Customer payment', p_actor);
  end if;

  return v_payment_id;
end;
$$;

-- Applying an advance reduces the invoice balance WITHOUT creating a second
-- cash receipt — the cash was already posted when the advance itself was
-- recorded (fn_record_customer_advance).
create or replace function fn_apply_advance(p_advance_id uuid, p_invoice_id uuid, p_amount numeric, p_actor uuid) returns uuid
language plpgsql as $$
declare
  v_org uuid; v_advance_balance numeric; v_advance_customer uuid; v_invoice_balance numeric; v_invoice_customer uuid; v_id uuid;
begin
  select organization_id, balance, customer_id into v_org, v_advance_balance, v_advance_customer from customer_advances where id = p_advance_id for update;
  select balance_due, customer_id into v_invoice_balance, v_invoice_customer from invoices where id = p_invoice_id for update;

  if v_advance_customer <> v_invoice_customer then
    raise exception 'This advance belongs to a different customer than the invoice.';
  end if;
  if p_amount > v_advance_balance then
    raise exception 'Amount (%) exceeds the advance''s remaining balance (%).', p_amount, v_advance_balance;
  end if;
  if p_amount > v_invoice_balance then
    raise exception 'Amount (%) exceeds the invoice''s outstanding balance (%).', p_amount, v_invoice_balance;
  end if;

  insert into advance_applications (organization_id, customer_advance_id, invoice_id, amount, created_by)
  values (v_org, p_advance_id, p_invoice_id, p_amount, p_actor)
  returning id into v_id;

  perform fn_recalc_advance_balance(p_advance_id);
  perform fn_recalc_invoice_totals(p_invoice_id);
  return v_id;
end;
$$;

create or replace function fn_record_customer_advance(
  p_organization_id uuid, p_customer_id uuid, p_project_id uuid, p_date date, p_amount numeric,
  p_method text, p_account_id uuid, p_reference text, p_notes text, p_actor uuid
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into customer_advances (organization_id, customer_id, project_id, advance_date, amount, payment_method, financial_account_id, reference_number, balance, notes, created_by)
  values (p_organization_id, p_customer_id, p_project_id, coalesce(p_date, current_date), p_amount, p_method, p_account_id, p_reference, p_amount, p_notes, p_actor)
  returning id into v_id;

  if p_account_id is not null then
    perform fn_post_account_transaction(p_organization_id, p_account_id, p_date, 'income', p_amount, 'customer_advances', v_id, null, 'Customer advance received', p_actor);
  end if;
  return v_id;
end;
$$;

-- Internal earmark of company funds to a project. Not an expense (spec
-- section 9) — excluded from v_company_overview's spend figures.
create or replace function fn_allocate_project_funding(
  p_organization_id uuid, p_project_id uuid, p_account_id uuid, p_amount numeric, p_date date, p_notes text, p_actor uuid
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into project_funding_allocations (organization_id, project_id, financial_account_id, amount, allocation_date, notes, created_by)
  values (p_organization_id, p_project_id, p_account_id, p_amount, coalesce(p_date, current_date), p_notes, p_actor)
  returning id into v_id;

  if p_account_id is not null then
    perform fn_post_account_transaction(p_organization_id, p_account_id, p_date, 'project_allocation', p_amount, 'project_funding_allocations', v_id, null, 'Funds allocated to project', p_actor);
  end if;
  return v_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Expenses: draft -> submitted -> approved -> paid, with reject/reverse.
-- Any of the five users may approve (spec: "approvals may be performed by
-- any active user, but the approver and timestamp must be recorded").
-- ----------------------------------------------------------------------------
create or replace function fn_approve_expense(p_expense_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_status text;
begin
  select status into v_status from expenses where id = p_expense_id for update;
  if v_status not in ('draft','submitted') then
    raise exception 'Only a draft or submitted expense can be approved (current status: %).', v_status;
  end if;
  update expenses set status = 'approved', approved_by = p_actor, approved_at = now() where id = p_expense_id;
end;
$$;

create or replace function fn_mark_expense_paid(p_expense_id uuid, p_account_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_status text; v_org uuid; v_amount numeric; v_project_id uuid; v_description text;
begin
  select status, organization_id, amount, project_id, description into v_status, v_org, v_amount, v_project_id, v_description
  from expenses where id = p_expense_id for update;
  if v_status <> 'approved' then
    raise exception 'Only an approved expense can be marked paid (current status: %).', v_status;
  end if;
  update expenses set status = 'paid', paid_from_account_id = coalesce(p_account_id, paid_from_account_id) where id = p_expense_id;
  if p_account_id is not null then
    perform fn_post_account_transaction(v_org, p_account_id, current_date, 'expense', v_amount, 'expenses', p_expense_id, null, coalesce(v_description, 'Expense payment'), p_actor);
  end if;
end;
$$;

create or replace function fn_reject_expense(p_expense_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'A reason is required to reject an expense.'; end if;
  select organization_id into v_org from expenses where id = p_expense_id;
  update expenses set status = 'rejected' where id = p_expense_id;
  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'reverse', 'expenses', p_expense_id, p_reason);
end;
$$;

-- Reversing a paid expense posts an offsetting cash-in so the account
-- balance stays correct, and requires a reason (financial records are
-- never silently altered — spec section 17).
create or replace function fn_reverse_expense(p_expense_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql as $$
declare v_status text; v_org uuid; v_account uuid; v_amount numeric;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'A reason is required to reverse an expense.'; end if;
  select status, organization_id, paid_from_account_id, amount into v_status, v_org, v_account, v_amount from expenses where id = p_expense_id for update;
  if v_status <> 'paid' then raise exception 'Only a paid expense can be reversed (current status: %).', v_status; end if;

  update expenses set status = 'reversed' where id = p_expense_id;
  if v_account is not null then
    perform fn_post_account_transaction(v_org, v_account, current_date, 'income', v_amount, 'expenses', p_expense_id, null, 'Reversal of expense', p_actor);
  end if;
  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'reverse', 'expenses', p_expense_id, p_reason);
end;
$$;

-- A scheduled recurring item is not a paid expense until a human confirms
-- it (spec section 9). This creates the real expenses row and advances
-- next_due_date; the normal approve/pay flow still applies to it.
create or replace function fn_confirm_recurring_expense(p_template_id uuid, p_actor uuid) returns uuid
language plpgsql as $$
declare v_t record; v_expense_id uuid; v_next date;
begin
  select * into v_t from recurring_expense_templates where id = p_template_id for update;
  if not found then raise exception 'Recurring expense template not found'; end if;

  insert into expenses (organization_id, expense_date, amount, category_id, project_id, description, status, recurring_template_id, is_recurring_instance, entered_by, no_project_ack, created_by)
  values (v_t.organization_id, v_t.next_due_date, v_t.amount, v_t.category_id, v_t.project_id, v_t.name, 'submitted', p_template_id, true, p_actor, v_t.project_id is null, p_actor)
  returning id into v_expense_id;

  v_next := case v_t.frequency
    when 'weekly' then v_t.next_due_date + interval '7 days'
    when 'monthly' then v_t.next_due_date + interval '1 month'
    when 'quarterly' then v_t.next_due_date + interval '3 months'
    else v_t.next_due_date + interval '1 year'
  end;

  update recurring_expense_templates
     set next_due_date = v_next,
         is_active = case when end_date is not null and v_next > end_date then false else is_active end
   where id = p_template_id;

  return v_expense_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Purchase orders -> goods receipt -> inventory. Receiving updates
-- purchase_order_items.quantity_received and, for any line linked to an
-- inventory_item_id, posts a real 'purchase' inventory movement so stock
-- and the purchase ledger reconcile.
-- ----------------------------------------------------------------------------
-- Note: purchase_receipts.amount is the goods value from the receipt lines
-- (quantity x unit_cost), excluding GST — this is a lightweight operational
-- AP flow (spec section 11 explicitly says to avoid full double-entry
-- accounting unless deliberately implemented), not a three-way match
-- against the vendor's tax invoice. fn_record_purchase_payment tracks
-- payment against this ex-tax goods value; the tax component from
-- purchase_order_items.tax_amount is available for GST reporting
-- separately and isn't re-added here.
create or replace function fn_receive_purchase_order(
  p_purchase_order_id uuid, p_receipt_date date, p_receipt_number text, p_invoice_reference text,
  p_lines jsonb, -- [{"purchase_order_item_id":"...","quantity_received":n,"unit_cost":n}]
  p_actor uuid
) returns uuid
language plpgsql as $$
declare
  v_po record;
  v_receipt_id uuid;
  v_line jsonb;
  v_poi record;
  v_qty numeric;
  v_unit_cost numeric;
  v_total numeric := 0;
  v_all_received boolean;
begin
  select * into v_po from purchase_orders where id = p_purchase_order_id for update;
  if not found then raise exception 'Purchase order not found'; end if;

  insert into purchase_receipts (organization_id, purchase_order_id, vendor_id, receipt_date, receipt_number, invoice_reference, created_by)
  values (v_po.organization_id, p_purchase_order_id, v_po.vendor_id, coalesce(p_receipt_date, current_date), p_receipt_number, p_invoice_reference, p_actor)
  returning id into v_receipt_id;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    select * into v_poi from purchase_order_items where id = (v_line->>'purchase_order_item_id')::uuid for update;
    v_qty := (v_line->>'quantity_received')::numeric;
    v_unit_cost := coalesce((v_line->>'unit_cost')::numeric, v_poi.rate);
    v_total := v_total + (v_qty * v_unit_cost);

    if v_poi.quantity_received + v_qty > v_poi.quantity then
      raise exception 'Received quantity (%) would exceed ordered quantity (%) for line %.', v_poi.quantity_received + v_qty, v_poi.quantity, v_poi.description;
    end if;

    insert into purchase_receipt_items (organization_id, purchase_receipt_id, purchase_order_item_id, inventory_item_id, quantity_received, unit_cost, total)
    values (v_po.organization_id, v_receipt_id, v_poi.id, v_poi.inventory_item_id, v_qty, v_unit_cost, v_qty * v_unit_cost);

    update purchase_order_items set quantity_received = quantity_received + v_qty where id = v_poi.id;

    if v_poi.inventory_item_id is not null then
      perform fn_receive_inventory(v_po.organization_id, v_poi.inventory_item_id, v_qty, v_unit_cost, v_receipt_id, p_receipt_date, p_actor);
    end if;
  end loop;

  update purchase_receipts set amount = v_total where id = v_receipt_id;

  select not exists (select 1 from purchase_order_items where purchase_order_id = p_purchase_order_id and quantity_received < quantity)
    into v_all_received;

  update purchase_orders
     set status = case when v_all_received then 'received' else 'partially_received' end
   where id = p_purchase_order_id;

  return v_receipt_id;
end;
$$;

create or replace function fn_record_purchase_payment(p_purchase_receipt_id uuid, p_amount numeric, p_account_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_amount numeric; v_paid numeric; v_new_paid numeric; v_vendor_id uuid;
begin
  select organization_id, amount, amount_paid, vendor_id into v_org, v_amount, v_paid, v_vendor_id from purchase_receipts where id = p_purchase_receipt_id for update;
  v_new_paid := v_paid + p_amount;
  if v_new_paid > v_amount then
    raise exception 'Payment (%) would exceed the receipt total (%).', v_new_paid, v_amount;
  end if;
  update purchase_receipts
     set amount_paid = v_new_paid,
         payment_status = case when v_new_paid >= v_amount then 'paid' when v_new_paid > 0 then 'partial' else 'unpaid' end
   where id = p_purchase_receipt_id;

  if p_account_id is not null then
    perform fn_post_account_transaction(v_org, p_account_id, current_date, 'expense', p_amount, 'purchase_receipts', p_purchase_receipt_id, null, 'Vendor payment', p_actor);
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- Document numbering transitions (draft placeholder -> real sequential number)
-- ----------------------------------------------------------------------------
create or replace function fn_send_quotation(p_quotation_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_status text; v_number text;
begin
  select organization_id, status into v_org, v_status from quotations where id = p_quotation_id for update;
  if v_status <> 'draft' then raise exception 'Only a draft quotation can be sent (current status: %).', v_status; end if;
  select fn_next_document_number(v_org, 'quotation', (select quotation_prefix from company_settings where organization_id = v_org), fn_financial_year_label(v_org)) into v_number;
  update quotations set quotation_number = v_number, status = 'sent' where id = p_quotation_id;
end;
$$;

create or replace function fn_issue_invoice(p_invoice_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_status text; v_number text;
begin
  select organization_id, status into v_org, v_status from invoices where id = p_invoice_id for update;
  if v_status <> 'draft' then raise exception 'Only a draft invoice can be issued (current status: %).', v_status; end if;
  select fn_next_document_number(v_org, 'invoice', (select invoice_prefix from company_settings where organization_id = v_org), fn_financial_year_label(v_org)) into v_number;
  update invoices set invoice_number = v_number, status = 'issued' where id = p_invoice_id;
  perform fn_recalc_invoice_totals(p_invoice_id);
end;
$$;

-- An issued invoice is never deleted (spec: "Never silently renumber or
-- permanently delete an issued invoice"); cancelling keeps the number and
-- the full history, just flips status with a mandatory reason.
create or replace function fn_cancel_invoice(p_invoice_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_paid numeric;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'A reason is required to cancel an invoice.'; end if;
  select organization_id, amount_paid + advance_applied into v_org, v_paid from invoices where id = p_invoice_id;
  if v_paid > 0 then
    raise exception 'This invoice already has payments or advances applied; issue a credit note instead of cancelling it.';
  end if;
  update invoices set status = 'cancelled', cancelled_reason = p_reason where id = p_invoice_id;
  insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
  values (v_org, p_actor, 'reverse', 'invoices', p_invoice_id, p_reason);
end;
$$;

create or replace function fn_send_purchase_order(p_po_id uuid, p_actor uuid) returns void
language plpgsql as $$
declare v_org uuid; v_status text; v_number text;
begin
  select organization_id, status into v_org, v_status from purchase_orders where id = p_po_id for update;
  if v_status <> 'draft' then raise exception 'Only a draft purchase order can be sent (current status: %).', v_status; end if;
  select fn_next_document_number(v_org, 'purchase_order', (select purchase_order_prefix from company_settings where organization_id = v_org), fn_financial_year_label(v_org)) into v_number;
  update purchase_orders set po_number = v_number, status = 'sent' where id = p_po_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Sales conversions — turn a won lead or an accepted quotation into real
-- records without re-typing the same data (spec sections 2 and 12).
-- ----------------------------------------------------------------------------
create or replace function fn_convert_lead_to_customer(p_lead_id uuid, p_actor uuid) returns uuid
language plpgsql as $$
declare v_lead record; v_customer_id uuid;
begin
  select * into v_lead from leads where id = p_lead_id;
  insert into customers (organization_id, legal_name, display_name, billing_address_line1, billing_city, billing_state, billing_pincode, created_by, updated_by)
  values (v_lead.organization_id, v_lead.company_name, v_lead.company_name, v_lead.address, v_lead.city, v_lead.state, v_lead.pincode, p_actor, p_actor)
  returning id into v_customer_id;

  if v_lead.contact_person is not null then
    insert into customer_contacts (organization_id, customer_id, name, phone, email, is_primary)
    values (v_lead.organization_id, v_customer_id, v_lead.contact_person, v_lead.phone, v_lead.email, true);
  end if;

  update leads set converted_customer_id = v_customer_id where id = p_lead_id;
  return v_customer_id;
end;
$$;

create or replace function fn_mark_lead_won(p_lead_id uuid, p_customer_id uuid, p_project_id uuid, p_actor uuid) returns void
language plpgsql as $$
begin
  update leads set stage = 'won', converted_customer_id = p_customer_id, converted_project_id = p_project_id where id = p_lead_id;
end;
$$;

create or replace function fn_mark_lead_lost(p_lead_id uuid, p_reason text, p_actor uuid) returns void
language plpgsql as $$
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'A reason is required to mark a lead lost.'; end if;
  update leads set stage = 'lost', lost_reason = p_reason where id = p_lead_id;
end;
$$;

create or replace function fn_convert_quotation_to_invoice(p_quotation_id uuid, p_actor uuid) returns uuid
language plpgsql as $$
declare v_q record; v_invoice_id uuid; v_customer record; v_item record; v_place_of_supply text; v_tax_type text;
  v_item_cgst numeric; v_item_sgst numeric; v_item_igst numeric;
  v_header_cgst numeric; v_header_sgst numeric; v_header_igst numeric;
begin
  select * into v_q from quotations where id = p_quotation_id;
  if v_q.status <> 'accepted' then raise exception 'Only an accepted quotation can be converted to an invoice (current status: %).', v_q.status; end if;

  select * into v_customer from customers where id = v_q.customer_id;
  select coalesce(p.place_of_supply_state, v_customer.billing_state) into v_place_of_supply from projects p where p.id = v_q.project_id;
  v_place_of_supply := coalesce(v_place_of_supply, v_customer.billing_state);

  select case when v_place_of_supply = (select state from company_settings where organization_id = v_q.organization_id)
    then 'intra_state' else 'inter_state' end into v_tax_type;

  insert into invoices (organization_id, customer_id, project_id, billing_name, billing_address, customer_gstin, place_of_supply_state, tax_type,
    subtotal, discount_total, taxable_value, tax_total, round_off, grand_total, status, created_by, updated_by)
  values (v_q.organization_id, v_q.customer_id, v_q.project_id, v_customer.display_name, v_customer.billing_address_line1, v_customer.gstin, v_place_of_supply, v_tax_type,
    v_q.subtotal, v_q.discount_total, v_q.taxable_value, v_q.tax_total, v_q.round_off, v_q.grand_total, 'draft', p_actor, p_actor)
  returning id into v_invoice_id;

  for v_item in select * from quotation_items where quotation_id = p_quotation_id order by sr_no loop
    -- Split each line's flat gst_amount into CGST+SGST (remainder paisa
    -- goes to SGST so the two halves always sum back to gst_amount
    -- exactly, never off by a paisa on an odd amount) or IGST — matches
    -- src/lib/calculations/gst.ts's splitGst so a quotation converted here
    -- and an invoice created directly by the app compute identically.
    if v_tax_type = 'intra_state' then
      v_item_cgst := round(v_item.gst_amount / 2, 2);
      v_item_sgst := v_item.gst_amount - v_item_cgst;
      v_item_igst := 0;
    else
      v_item_cgst := 0;
      v_item_sgst := 0;
      v_item_igst := v_item.gst_amount;
    end if;

    insert into invoice_items (organization_id, invoice_id, sr_no, description, hsn_sac, quantity, unit, rate, discount_percent, taxable_value,
      gst_rate, cgst_amount, sgst_amount, igst_amount, total)
    values (v_q.organization_id, v_invoice_id, v_item.sr_no, v_item.description, v_item.hsn_sac, v_item.quantity, v_item.unit, v_item.rate, v_item.discount_percent, v_item.taxable_value,
      v_item.gst_rate, v_item_cgst, v_item_sgst, v_item_igst, v_item.total);
  end loop;

  -- The invoice header's own cgst/sgst/igst columns (what a GST summary
  -- report reads, rather than re-summing every line item) were previously
  -- left at their 0 default — never written here at all. Set them from
  -- what was actually inserted into invoice_items above, so the header
  -- always agrees with its own lines.
  select coalesce(sum(cgst_amount), 0), coalesce(sum(sgst_amount), 0), coalesce(sum(igst_amount), 0)
    into v_header_cgst, v_header_sgst, v_header_igst
    from invoice_items where invoice_id = v_invoice_id;
  update invoices set cgst_amount = v_header_cgst, sgst_amount = v_header_sgst, igst_amount = v_header_igst where id = v_invoice_id;

  update quotations set status = 'converted', converted_invoice_id = v_invoice_id where id = p_quotation_id;
  return v_invoice_id;
end;
$$;
