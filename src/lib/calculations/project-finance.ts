/**
 * Project cost/margin math, mirroring the v_project_financials view in
 * supabase/migrations/0013_views.sql exactly (spec section 14's formulas).
 * The view is the authoritative source once data is saved; this module is
 * for instant client-side previews (e.g. a "what would this cost estimate
 * look like" panel) built from figures already fetched from the API.
 */
import { roundCurrency } from './currency';

export interface ProjectCostInputs {
  labourCost: number;
  projectExpenses: number;
  consumedMaterialsCost: number;
  allocatedToolsCost: number;
  vendorSubcontractorCost: number;
}

/** Actual project cost = labour + expenses + consumed materials + allocated tools + vendor/subcontractor cost. */
export function computeActualCost(inputs: ProjectCostInputs): number {
  return roundCurrency(
    inputs.labourCost +
      inputs.projectExpenses +
      inputs.consumedMaterialsCost +
      inputs.allocatedToolsCost +
      inputs.vendorSubcontractorCost
  );
}

/** Current billed margin = invoiced revenue excl. GST - actual project cost to date. */
export function computeCurrentBilledMargin(invoicedRevenueExclGst: number, actualCostToDate: number): number {
  return roundCurrency(invoicedRevenueExclGst - actualCostToDate);
}

export interface ForecastInputs {
  actualCostToDate: number;
  committedUnpaidCost: number;
  plannedBudget: number;
}

/** First-order remaining-cost estimate: whatever of the planned budget isn't already spent or committed. */
export function estimateRemainingCost(inputs: ForecastInputs): number {
  return Math.max(
    roundCurrency(inputs.plannedBudget - inputs.actualCostToDate - inputs.committedUnpaidCost),
    0
  );
}

/** Forecast final cost = actual cost to date + committed unpaid cost + estimated remaining cost. */
export function computeForecastFinalCost(inputs: ForecastInputs): number {
  const remaining = estimateRemainingCost(inputs);
  return roundCurrency(inputs.actualCostToDate + inputs.committedUnpaidCost + remaining);
}

/** Forecast project margin = contract value excl. GST - forecast final cost. */
export function computeForecastMargin(contractValueExclGst: number, forecastFinalCost: number): number {
  return roundCurrency(contractValueExclGst - forecastFinalCost);
}

export function computeBudgetConsumedPercent(actualCostToDate: number, plannedBudget: number): number {
  if (plannedBudget <= 0) return 0;
  return roundCurrency((actualCostToDate / plannedBudget) * 100);
}
