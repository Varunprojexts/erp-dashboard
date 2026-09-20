'use client';

import { ExportCsvButton } from '@/lib/csv/export-csv';
import type { CsvColumn } from '@/lib/csv/to-csv';
import type { ProjectFinancials, CustomerReceivables } from '@/lib/types/database';

/**
 * Column definitions (which contain `value` functions) have to live in a
 * client component — passing them as a prop from the Server Component
 * page.tsx crosses the server→client boundary with a function, which Next.js
 * rejects ("Functions cannot be passed directly to Client Components...").
 * Keeping the definitions here and only accepting plain `rows` data as a
 * prop avoids that entirely, same fix pattern as the Expenses page columns.
 */

const projectFinancialsColumns: CsvColumn<ProjectFinancials>[] = [
  { header: 'Project code', value: (r) => r.project_code },
  { header: 'Project name', value: (r) => r.project_name },
  { header: 'Status', value: (r) => r.status },
  { header: 'Contract value (excl GST)', value: (r) => r.contract_value_excl_gst },
  { header: 'Planned budget', value: (r) => r.planned_budget },
  { header: 'Invoiced revenue (excl GST)', value: (r) => r.invoiced_revenue_excl_gst },
  { header: 'Amount collected', value: (r) => r.amount_collected },
  { header: 'Outstanding receivables', value: (r) => r.outstanding_receivables },
  { header: 'Actual cost to date', value: (r) => r.actual_cost_to_date },
  { header: 'Current billed margin', value: (r) => r.current_billed_margin },
  { header: 'Forecast final cost', value: (r) => r.forecast_final_cost },
  { header: 'Forecast margin', value: (r) => r.forecast_margin },
];

export function ProjectFinancialsExportButton({ rows }: { rows: ProjectFinancials[] }) {
  return <ExportCsvButton filename="project-financials" rows={rows} columns={projectFinancialsColumns} />;
}

const receivablesColumns: CsvColumn<CustomerReceivables>[] = [
  { header: 'Customer', value: (r) => r.display_name },
  { header: 'Total outstanding', value: (r) => r.total_outstanding },
  { header: 'Not due', value: (r) => r.not_due },
  { header: 'Overdue 0-30d', value: (r) => r.overdue_0_30 },
  { header: 'Overdue 31-60d', value: (r) => r.overdue_31_60 },
  { header: 'Overdue 61-90d', value: (r) => r.overdue_61_90 },
  { header: 'Overdue 90d+', value: (r) => r.overdue_90_plus },
];

export function ReceivablesExportButton({ rows }: { rows: CustomerReceivables[] }) {
  return <ExportCsvButton filename="receivables-ageing" rows={rows} columns={receivablesColumns} />;
}
