-- ============================================================================
-- 0011_functions_inventory.sql
-- Inventory movements. inventory_items.quantity_on_hand and
-- quantity_issued are cache columns maintained ONLY by
-- fn_apply_inventory_movement below (called by every public wrapper
-- function in this file) — never written directly by application code.
-- v_inventory_reconciliation (0013) independently sums inventory_movements
-- from scratch so drift between the cache and the ledger is detectable.
--
-- Model: quantity_on_hand = everything the company currently owns.
-- quantity_issued = the portion of quantity_on_hand currently out with a
-- project or employee. "Available" = quantity_on_hand - quantity_issued,
-- computed at read time. Named/serialized tools also carry a single
-- item-level `condition`; bulk consumables are tracked purely by quantity.
-- ============================================================================

create or replace function fn_apply_inventory_movement(
  p_organization_id uuid,
  p_inventory_item_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_project_id uuid,
  p_employee_custodian_id uuid,
  p_from_location text,
  p_to_location text,
  p_unit_cost numeric,
  p_reason text,
  p_adjustment_direction text,
  p_override_negative_stock boolean,
  p_related_purchase_receipt_id uuid,
  p_movement_date date,
  p_actor uuid
) returns uuid
language plpgsql
as $$
declare
  v_item record;
  v_new_on_hand numeric;
  v_new_issued numeric;
  v_movement_id uuid;
begin
  select * into v_item from inventory_items where id = p_inventory_item_id for update;
  if not found then raise exception 'Inventory item not found'; end if;

  v_new_on_hand := v_item.quantity_on_hand;
  v_new_issued := v_item.quantity_issued;

  if p_movement_type = 'purchase' then
    v_new_on_hand := v_item.quantity_on_hand + p_quantity;

  elsif p_movement_type in ('issue_to_project','issue_to_employee') then
    v_new_issued := v_item.quantity_issued + p_quantity;

  elsif p_movement_type in ('return','transfer') then
    v_new_issued := v_item.quantity_issued - p_quantity;

  elsif p_movement_type = 'consume' then
    v_new_on_hand := v_item.quantity_on_hand - p_quantity;
    v_new_issued := greatest(v_item.quantity_issued - p_quantity, 0);

  elsif p_movement_type in ('damaged','lost','retired','disposed') then
    v_new_on_hand := v_item.quantity_on_hand - p_quantity;
    v_new_issued := greatest(v_item.quantity_issued - p_quantity, 0);

  elsif p_movement_type = 'under_repair' then
    null; -- informational: logged as a movement, no quantity change (see file header)

  elsif p_movement_type = 'adjust' then
    if p_adjustment_direction = 'decrease' then
      v_new_on_hand := v_item.quantity_on_hand - p_quantity;
    else
      v_new_on_hand := v_item.quantity_on_hand + p_quantity;
    end if;
    if p_reason is null or length(trim(p_reason)) = 0 then
      raise exception 'A reason is required for a manual stock adjustment.';
    end if;

  else
    raise exception 'Unknown movement type: %', p_movement_type;
  end if;

  if (v_new_on_hand < 0 or v_new_issued < 0 or v_new_issued > v_new_on_hand) and not p_override_negative_stock then
    raise exception 'This movement would take % below zero or issue more than is owned (on hand %, issued %). Confirm the override explicitly to proceed anyway.',
      v_item.name, v_new_on_hand, v_new_issued;
  end if;

  update inventory_items
     set quantity_on_hand = greatest(v_new_on_hand, 0),
         quantity_issued = greatest(v_new_issued, 0),
         condition = case
           when p_movement_type = 'damaged' then 'damaged'
           when p_movement_type = 'under_repair' then 'under_repair'
           when p_movement_type = 'retired' then 'retired'
           else condition
         end,
         updated_by = p_actor
   where id = p_inventory_item_id;

  insert into inventory_movements (
    organization_id, inventory_item_id, movement_type, quantity, project_id, employee_custodian_id,
    from_location, to_location, unit_cost, total_cost, reason, adjustment_direction,
    override_negative_stock, related_purchase_receipt_id, movement_date, created_by
  ) values (
    p_organization_id, p_inventory_item_id, p_movement_type, p_quantity, p_project_id, p_employee_custodian_id,
    p_from_location, p_to_location, p_unit_cost, p_unit_cost * p_quantity, p_reason, p_adjustment_direction,
    coalesce(p_override_negative_stock, false), p_related_purchase_receipt_id, coalesce(p_movement_date, current_date), p_actor
  ) returning id into v_movement_id;

  if p_movement_type in ('damaged','lost','retired','disposed','under_repair') then
    insert into audit_logs (organization_id, actor_id, action, table_name, record_id, reason)
    values (p_organization_id, p_actor, 'update', 'inventory_items', p_inventory_item_id,
            format('%s: %s', p_movement_type, coalesce(p_reason, 'no reason given')));
  end if;

  return v_movement_id;
end;
$$;

create or replace function fn_receive_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_unit_cost numeric,
  p_related_purchase_receipt_id uuid, p_movement_date date, p_actor uuid
) returns uuid language sql as $$
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'purchase', p_quantity,
    null, null, null, null, p_unit_cost, null, null, false, p_related_purchase_receipt_id, p_movement_date, p_actor);
$$;

create or replace function fn_issue_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_project_id uuid,
  p_employee_custodian_id uuid, p_override_negative_stock boolean, p_reason text, p_actor uuid
) returns uuid language sql as $$
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id,
    case when p_employee_custodian_id is not null then 'issue_to_employee' else 'issue_to_project' end,
    p_quantity, p_project_id, p_employee_custodian_id, null, null, null, p_reason, null,
    coalesce(p_override_negative_stock, false), null, current_date, p_actor);
$$;

create or replace function fn_return_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_project_id uuid,
  p_employee_custodian_id uuid, p_reason text, p_actor uuid
) returns uuid language sql as $$
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'return', p_quantity,
    p_project_id, p_employee_custodian_id, null, null, null, p_reason, null, false, null, current_date, p_actor);
$$;

create or replace function fn_consume_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_project_id uuid,
  p_override_negative_stock boolean, p_reason text, p_actor uuid
) returns uuid language sql as $$
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'consume', p_quantity,
    p_project_id, null, null, null, null, p_reason, null, coalesce(p_override_negative_stock, false), null, current_date, p_actor);
$$;

create or replace function fn_transfer_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric,
  p_from_project_id uuid, p_to_project_id uuid, p_reason text, p_actor uuid
) returns uuid language plpgsql as $$
declare v_from_name text; v_to_name text; v_movement_id uuid;
begin
  select project_name into v_from_name from projects where id = p_from_project_id;
  select project_name into v_to_name from projects where id = p_to_project_id;
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'transfer', p_quantity,
    p_to_project_id, null, v_from_name, v_to_name, null, p_reason, null, false, null, current_date, p_actor)
  into v_movement_id;
  -- 'transfer' releases from the old project and re-issues to the new one in one ledger step
  perform fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'issue_to_project', p_quantity,
    p_to_project_id, null, v_from_name, v_to_name, null, p_reason, null, false, null, current_date, p_actor);
  return v_movement_id;
end;
$$;

create or replace function fn_adjust_inventory(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_direction text, p_reason text, p_actor uuid
) returns uuid language sql as $$
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, 'adjust', p_quantity,
    null, null, null, null, null, p_reason, p_direction, false, null, current_date, p_actor);
$$;

create or replace function fn_mark_inventory_condition(
  p_organization_id uuid, p_inventory_item_id uuid, p_quantity numeric, p_movement_type text,
  p_project_id uuid, p_employee_custodian_id uuid, p_reason text, p_actor uuid
) returns uuid language plpgsql as $$
declare v_movement_id uuid;
begin
  if p_movement_type not in ('damaged','lost','retired','disposed','under_repair') then
    raise exception 'Invalid condition movement type: %', p_movement_type;
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'A reason is required to mark an item %.', p_movement_type;
  end if;
  select fn_apply_inventory_movement(p_organization_id, p_inventory_item_id, p_movement_type, p_quantity,
    p_project_id, p_employee_custodian_id, null, null, null, p_reason, null, false, null, current_date, p_actor)
  into v_movement_id;

  if p_movement_type = 'under_repair' then
    insert into maintenance_records (organization_id, inventory_item_id, scheduled_date, description, status, created_by)
    values (p_organization_id, p_inventory_item_id, current_date, p_reason, 'scheduled', p_actor);
  end if;
  return v_movement_id;
end;
$$;
