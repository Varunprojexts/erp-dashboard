-- ============================================================================
-- 0013_views.sql
-- Read-time aggregation. Nothing here is cached — these are recomputed on
-- every query, which is fine at this business's scale (a few thousand rows
-- per table). They implement spec section 14's formulas exactly, and
-- v_inventory_reconciliation exists purely to detect drift in the cached
-- inventory_items columns.
--
-- Cost partition used throughout (so nothing is double-counted): labour
-- cost comes ONLY from payroll_entry_project_allocations; material/tool
-- cost comes ONLY from inventory_movements; formal vendor/subcontractor
-- cost comes ONLY from purchase_receipts; everything else chargeable to a
-- project (fuel, food, rent, ad-hoc vendor bills, misc) is `expenses`.
-- ============================================================================

create or replace view v_project_financials with (security_invoker = true) as
select
  p.id as project_id,
  p.organization_id,
  p.project_code,
  p.project_name,
  p.status,
  p.contract_value_excl_gst,
  p.gst_rate,
  round(p.contract_value_excl_gst * (1 + p.gst_rate / 100), 2) as contract_value_incl_gst,
  p.planned_budget,
  coalesce(funding.company_allocation, 0) as company_allocation,
  coalesce(adv.advances_received, 0) as customer_advances_received,
  coalesce(adv.advances_balance, 0) as customer_advances_balance,
  coalesce(inv.invoiced_revenue_excl_gst, 0) as invoiced_revenue_excl_gst,
  coalesce(inv.amount_collected, 0) as amount_collected,
  coalesce(inv.outstanding_receivables, 0) as outstanding_receivables,
  coalesce(inv.overdue_amount, 0) as overdue_amount,
  coalesce(labour.labour_cost, 0) as labour_cost,
  coalesce(exp.project_expenses, 0) as project_expenses,
  coalesce(mat.consumed_materials_cost, 0) as consumed_materials_cost,
  coalesce(tools.allocated_tools_cost, 0) as allocated_tools_cost,
  coalesce(vend.vendor_subcontractor_cost, 0) as vendor_subcontractor_cost,
  coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
    + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0) as actual_cost_to_date,
  coalesce(inv.invoiced_revenue_excl_gst, 0)
    - (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
       + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0)) as current_billed_margin,
  coalesce(committed.committed_unpaid_cost, 0) as committed_unpaid_cost,
  greatest(
    p.planned_budget
      - (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
         + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0))
      - coalesce(committed.committed_unpaid_cost, 0),
    0
  ) as estimated_remaining_cost,
  (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
    + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0))
    + coalesce(committed.committed_unpaid_cost, 0)
    + greatest(
        p.planned_budget
          - (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
             + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0))
          - coalesce(committed.committed_unpaid_cost, 0),
        0
      ) as forecast_final_cost,
  p.contract_value_excl_gst - (
    (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
      + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0))
    + coalesce(committed.committed_unpaid_cost, 0)
    + greatest(
        p.planned_budget
          - (coalesce(labour.labour_cost, 0) + coalesce(exp.project_expenses, 0) + coalesce(mat.consumed_materials_cost, 0)
             + coalesce(tools.allocated_tools_cost, 0) + coalesce(vend.vendor_subcontractor_cost, 0))
          - coalesce(committed.committed_unpaid_cost, 0),
        0
      )
  ) as forecast_margin
from projects p
left join lateral (
  select sum(amount) as company_allocation from project_funding_allocations f where f.project_id = p.id
) funding on true
left join lateral (
  select sum(amount) as advances_received, sum(balance) as advances_balance
  from customer_advances a where a.project_id = p.id and a.archived_at is null
) adv on true
left join lateral (
  select
    sum(i.taxable_value) as invoiced_revenue_excl_gst,
    sum(pa.collected) as amount_collected,
    sum(i.balance_due) as outstanding_receivables,
    sum(i.balance_due) filter (where i.status = 'overdue') as overdue_amount
  from invoices i
  left join lateral (select coalesce(sum(amount), 0) as collected from payment_allocations where invoice_id = i.id) pa on true
  where i.project_id = p.id and i.status not in ('draft', 'cancelled') and i.archived_at is null
) inv on true
left join lateral (
  select sum(amount) as labour_cost from payroll_entry_project_allocations where project_id = p.id
) labour on true
left join lateral (
  select sum(amount) as project_expenses from expenses e where e.project_id = p.id and e.status in ('approved', 'paid') and e.archived_at is null
) exp on true
left join lateral (
  select sum(total_cost) as consumed_materials_cost from inventory_movements m where m.project_id = p.id and m.movement_type = 'consume'
) mat on true
left join lateral (
  select sum(total_cost) as allocated_tools_cost from inventory_movements m where m.project_id = p.id and m.movement_type = 'issue_to_project'
) tools on true
left join lateral (
  select sum(r.amount) as vendor_subcontractor_cost
  from purchase_receipts r join purchase_orders po on po.id = r.purchase_order_id
  where po.project_id = p.id
) vend on true
left join lateral (
  select sum(greatest(po.grand_total - coalesce(rcv.received_amount, 0), 0)) as committed_unpaid_cost
  from purchase_orders po
  left join lateral (select sum(r.amount) as received_amount from purchase_receipts r where r.purchase_order_id = po.id) rcv on true
  where po.project_id = p.id and po.status in ('sent', 'partially_received')
) committed on true
where p.archived_at is null;

-- ----------------------------------------------------------------------------
-- Customer receivables + ageing, per spec's "Customer receivables and
-- ageing" report.
-- ----------------------------------------------------------------------------
create or replace view v_customer_receivables with (security_invoker = true) as
select
  c.id as customer_id,
  c.organization_id,
  c.display_name,
  sum(i.balance_due) as total_outstanding,
  sum(i.balance_due) filter (where i.due_date is null or i.due_date >= current_date) as not_due,
  sum(i.balance_due) filter (where i.due_date < current_date and i.due_date >= current_date - 30) as overdue_0_30,
  sum(i.balance_due) filter (where i.due_date < current_date - 30 and i.due_date >= current_date - 60) as overdue_31_60,
  sum(i.balance_due) filter (where i.due_date < current_date - 60 and i.due_date >= current_date - 90) as overdue_61_90,
  sum(i.balance_due) filter (where i.due_date < current_date - 90) as overdue_90_plus
from customers c
join invoices i on i.customer_id = c.id and i.status not in ('draft', 'cancelled') and i.balance_due > 0 and i.archived_at is null
where c.archived_at is null
group by c.id, c.organization_id, c.display_name;

-- ----------------------------------------------------------------------------
-- Company-wide overview (one row per organization). Powers the Overview
-- dashboard's summary cards.
-- ----------------------------------------------------------------------------
create or replace view v_company_overview with (security_invoker = true) as
select
  o.id as organization_id,
  (select count(*) from projects where organization_id = o.id and status = 'active' and archived_at is null) as active_projects,
  (select count(*) from projects where organization_id = o.id and status in ('at_risk') and archived_at is null) as projects_at_risk,
  (select count(*) from projects where organization_id = o.id and status not in ('completed','closed','cancelled','draft') and planned_end_date < current_date and archived_at is null) as projects_overdue,
  (select count(*) from employees where organization_id = o.id and archived_at is null and status <> 'inactive') as total_workers,
  (select count(distinct employee_id) from project_assignments where organization_id = o.id and status = 'active' and current_date <@ date_range) as workers_assigned_today,
  (select count(*) from employees where organization_id = o.id and archived_at is null and status = 'available') as workers_available_today,
  (select count(*) from attendance where organization_id = o.id and attendance_date = current_date and status = 'absent') as workers_absent_today,
  (select coalesce(sum(contract_value_excl_gst), 0) from projects where organization_id = o.id and archived_at is null and status not in ('draft','cancelled')) as total_contract_value,
  (select coalesce(sum(taxable_value), 0) from invoices where organization_id = o.id and status not in ('draft','cancelled') and archived_at is null
     and date_trunc('month', invoice_date) = date_trunc('month', current_date)) as current_month_revenue_excl_gst,
  (select coalesce(sum(balance), 0) from customer_advances where organization_id = o.id and archived_at is null and status = 'active') as customer_advances_outstanding,
  (select coalesce(sum(taxable_value), 0) from invoices where organization_id = o.id and status not in ('draft','cancelled') and archived_at is null) as amount_invoiced,
  (select coalesce(sum(amount_paid), 0) from invoices where organization_id = o.id and status not in ('draft','cancelled') and archived_at is null) as amount_collected,
  (select coalesce(sum(balance_due), 0) from invoices where organization_id = o.id and status not in ('draft','cancelled') and archived_at is null) as outstanding_receivables,
  (select coalesce(sum(balance_due), 0) from invoices where organization_id = o.id and status = 'overdue' and archived_at is null) as overdue_receivables,
  (select coalesce(sum(amount), 0) from expenses where organization_id = o.id and status in ('approved','paid') and archived_at is null) as total_company_spending,
  (select coalesce(sum(pe.net_pay), 0) from payroll_entries pe join payroll_periods pp on pp.id = pe.payroll_period_id
     where pp.organization_id = o.id and pp.start_date <= (current_date + interval '0 day') and pp.end_date >= date_trunc('month', current_date)::date) as current_month_payroll_liability,
  (select coalesce(sum(coalesce(current_value, purchase_price, 0) * quantity_on_hand), 0) from inventory_items where organization_id = o.id and archived_at is null) as inventory_value,
  (select count(*) from inventory_items where organization_id = o.id and archived_at is null and (quantity_on_hand - quantity_issued) <= reorder_level) as low_stock_items,
  (select coalesce(sum(forecast_margin), 0) from v_project_financials where organization_id = o.id and status in ('active','at_risk','upcoming')) as forecast_gross_profit,
  (select case when sum(invoiced_revenue_excl_gst) > 0
     then round(sum(current_billed_margin) / sum(invoiced_revenue_excl_gst) * 100, 2) else 0 end
   from v_project_financials where organization_id = o.id) as current_operating_margin_percent
from organizations o;

-- ----------------------------------------------------------------------------
-- Inventory reconciliation aid (see file header). Flags items where the
-- cached quantity_on_hand/quantity_issued drift from the movement ledger.
-- ----------------------------------------------------------------------------
create or replace view v_inventory_reconciliation with (security_invoker = true) as
select
  i.id as inventory_item_id,
  i.organization_id,
  i.item_code,
  i.name,
  i.quantity_on_hand as cached_on_hand,
  i.quantity_issued as cached_issued,
  coalesce(m.purchased, 0) - coalesce(m.consumed, 0) - coalesce(m.removed, 0)
    + coalesce(m.adjusted_up, 0) - coalesce(m.adjusted_down, 0) as computed_on_hand,
  greatest(
    coalesce(m.issued, 0) - coalesce(m.returned, 0)
      - least(coalesce(m.consumed, 0) + coalesce(m.removed, 0), greatest(coalesce(m.issued, 0) - coalesce(m.returned, 0), 0)),
    0
  ) as computed_issued
from inventory_items i
left join lateral (
  select
    sum(quantity) filter (where movement_type = 'purchase') as purchased,
    sum(quantity) filter (where movement_type = 'consume') as consumed,
    sum(quantity) filter (where movement_type in ('damaged','lost','retired','disposed')) as removed,
    sum(quantity) filter (where movement_type = 'adjust' and adjustment_direction = 'increase') as adjusted_up,
    sum(quantity) filter (where movement_type = 'adjust' and adjustment_direction = 'decrease') as adjusted_down,
    sum(quantity) filter (where movement_type in ('issue_to_project','issue_to_employee')) as issued,
    -- 'transfer' decrements issued in fn_apply_inventory_movement exactly like
    -- 'return' does (the compensating re-issue is its own 'issue_to_project'
    -- row, already counted in `issued` above) — must be grouped with it here
    -- or a transferred item looks over-issued by one unit.
    sum(quantity) filter (where movement_type in ('return', 'transfer')) as returned
  from inventory_movements where inventory_item_id = i.id
) m on true;

-- ----------------------------------------------------------------------------
-- Small operational panels used on the Overview dashboard and Reports.
-- ----------------------------------------------------------------------------
create or replace view v_today_assignments with (security_invoker = true) as
select pa.*, e.full_name as employee_name, e.trade as employee_trade, p.project_name, p.project_code
from project_assignments pa
join employees e on e.id = pa.employee_id
join projects p on p.id = pa.project_id
where pa.status = 'active' and current_date <@ pa.date_range;

create or replace view v_staffing_vs_requirement with (security_invoker = true) as
select
  r.project_id, r.trade, r.required_count,
  coalesce(a.actual_count, 0) as actual_count
from project_staffing_requirements r
left join lateral (
  select count(*) as actual_count from project_assignments pa
  where pa.project_id = r.project_id and pa.trade_at_assignment = r.trade and pa.status = 'active' and current_date <@ pa.date_range
) a on true;

create or replace view v_overdue_invoices with (security_invoker = true) as
select i.*, c.display_name as customer_name
from invoices i join customers c on c.id = i.customer_id
where i.status = 'overdue' and i.archived_at is null;

create or replace view v_tools_due_for_return with (security_invoker = true) as
select
  i.id as inventory_item_id, i.organization_id, i.item_code, i.name,
  m.project_id, m.employee_custodian_id, m.movement_date as issued_date
from inventory_items i
join lateral (
  select * from inventory_movements m2
  where m2.inventory_item_id = i.id and m2.movement_type in ('issue_to_project','issue_to_employee')
  order by m2.movement_date desc limit 1
) m on true
where i.item_type = 'tool'
  and i.quantity_issued > 0 -- currently has something out
  and i.archived_at is null;

create or replace view v_document_expiry with (security_invoker = true) as
select d.*, coalesce(
    (select full_name from employees where id = d.related_id and d.related_table = 'employees'),
    (select display_name from customers where id = d.related_id and d.related_table = 'customers'),
    (select project_name from projects where id = d.related_id and d.related_table = 'projects')
  ) as related_name
from documents d
where d.expiry_date is not null and d.archived_at is null;

create or replace view v_pending_attendance_approvals with (security_invoker = true) as
select a.*, e.full_name as employee_name, p.project_name
from attendance a join employees e on e.id = a.employee_id join projects p on p.id = a.project_id
where a.approved_at is null;
