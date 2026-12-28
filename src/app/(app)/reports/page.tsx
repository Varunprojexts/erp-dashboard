import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Bell, History } from 'lucide-react';
import { getCurrentProfile, getCompanySettings } from '@/lib/auth/get-profile';
import { formatINR, formatIndianNumber } from '@/lib/calculations/currency';
import { getCurrentFinancialYearRange, financialYearLabel } from '@/lib/calculations/financial-year';
import {
  listProjectFinancials,
  listCustomerReceivablesReport,
  getGstSummary,
  getPayrollCostSummary,
  listInventoryReconciliation,
} from './queries';
import { ProjectStatusFilter } from './project-status-filter';
import { GstDateRangeFilter } from './gst-date-range-filter';
import { ProjectFinancialsExportButton, ReceivablesExportButton } from './export-buttons';

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { profile } = await getCurrentProfile();
  const settings = await getCompanySettings(profile.organization_id);

  const statusFilter = typeof sp.status === 'string' ? sp.status : undefined;
  const defaultRange = getCurrentFinancialYearRange(settings.financial_year_start_month);
  const gstFrom = typeof sp.gst_from === 'string' ? sp.gst_from : defaultRange.from;
  const gstTo = typeof sp.gst_to === 'string' ? sp.gst_to : defaultRange.to;

  const [financials, receivables, gst, payrollCost, inventoryRecon] = await Promise.all([
    listProjectFinancials(profile.organization_id, statusFilter),
    listCustomerReceivablesReport(profile.organization_id),
    getGstSummary(profile.organization_id, gstFrom, gstTo),
    getPayrollCostSummary(profile.organization_id),
    listInventoryReconciliation(profile.organization_id),
  ]);

  const receivablesTotals = receivables.reduce(
    (acc, r) => ({
      total: acc.total + r.total_outstanding,
      notDue: acc.notDue + r.not_due,
      d30: acc.d30 + r.overdue_0_30,
      d60: acc.d60 + r.overdue_31_60,
      d90: acc.d90 + r.overdue_61_90,
      d90plus: acc.d90plus + r.overdue_90_plus,
    }),
    { total: 0, notDue: 0, d30: 0, d60: 0, d90: 0, d90plus: 0 }
  );

  const driftCount = inventoryRecon.filter((r) => r.drift).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports"
        description="Every figure below is computed live from real records — nothing here is hardcoded or cached."
        actions={
          <>
            <Button variant="outline" size="sm" asChild><Link href="/reports/notifications"><Bell className="mr-1.5 h-3.5 w-3.5" /> Notifications</Link></Button>
            <Button variant="outline" size="sm" asChild><Link href="/reports/audit-log"><History className="mr-1.5 h-3.5 w-3.5" /> Activity log</Link></Button>
          </>
        }
      />

      <Tabs defaultValue="financials">
        <TabsList className="flex-wrap">
          <TabsTrigger value="financials">Project Financials</TabsTrigger>
          <TabsTrigger value="receivables">Receivables &amp; Ageing</TabsTrigger>
          <TabsTrigger value="gst">GST Summary</TabsTrigger>
          <TabsTrigger value="payroll">Payroll Cost</TabsTrigger>
          <TabsTrigger value="inventory">Inventory Reconciliation {driftCount > 0 && <span className="ml-1 text-destructive">({driftCount})</span>}</TabsTrigger>
        </TabsList>

        <TabsContent value="financials" className="space-y-3">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Project financials</CardTitle>
              <div className="flex items-center gap-2">
                <ProjectStatusFilter />
                <ProjectFinancialsExportButton rows={financials} />
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Contract value</TableHead>
                    <TableHead className="text-right">Invoiced</TableHead>
                    <TableHead className="text-right">Collected</TableHead>
                    <TableHead className="text-right">Outstanding</TableHead>
                    <TableHead className="text-right">Actual cost</TableHead>
                    <TableHead className="text-right">Billed margin</TableHead>
                    <TableHead className="text-right">Forecast margin</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {financials.length === 0 && (
                    <TableRow><TableCell colSpan={9} className="text-center text-sm text-muted-foreground">No projects match this filter.</TableCell></TableRow>
                  )}
                  {financials.map((p) => (
                    <TableRow key={p.project_id}>
                      <TableCell>
                        <Link href={`/projects/${p.project_id}`} className="hover:underline">
                          <div className="font-medium">{p.project_name}</div>
                          <div className="text-xs text-muted-foreground">{p.project_code}</div>
                        </Link>
                      </TableCell>
                      <TableCell><StatusBadge status={p.status} /></TableCell>
                      <TableCell className="text-right"><Currency amount={p.contract_value_excl_gst} /></TableCell>
                      <TableCell className="text-right"><Currency amount={p.invoiced_revenue_excl_gst} /></TableCell>
                      <TableCell className="text-right"><Currency amount={p.amount_collected} /></TableCell>
                      <TableCell className="text-right"><Currency amount={p.outstanding_receivables} colorize /></TableCell>
                      <TableCell className="text-right"><Currency amount={p.actual_cost_to_date} /></TableCell>
                      <TableCell className="text-right"><Currency amount={p.current_billed_margin} colorize /></TableCell>
                      <TableCell className="text-right"><Currency amount={p.forecast_margin} colorize /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="receivables" className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <MiniKpi label="Total outstanding" value={formatINR(receivablesTotals.total, { decimals: 0 })} />
            <MiniKpi label="Not yet due" value={formatINR(receivablesTotals.notDue, { decimals: 0 })} />
            <MiniKpi label="0–30 days" value={formatINR(receivablesTotals.d30, { decimals: 0 })} />
            <MiniKpi label="31–90 days" value={formatINR(receivablesTotals.d60 + receivablesTotals.d90, { decimals: 0 })} />
            <MiniKpi label="90+ days" value={formatINR(receivablesTotals.d90plus, { decimals: 0 })} tone="destructive" />
          </div>
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Customer receivables &amp; ageing</CardTitle>
              <ReceivablesExportButton rows={receivables} />
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead className="text-right">Not due</TableHead>
                    <TableHead className="text-right">0–30d</TableHead>
                    <TableHead className="text-right">31–60d</TableHead>
                    <TableHead className="text-right">61–90d</TableHead>
                    <TableHead className="text-right">90d+</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {receivables.length === 0 && (
                    <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">No outstanding balances.</TableCell></TableRow>
                  )}
                  {receivables.map((r) => (
                    <TableRow key={r.customer_id}>
                      <TableCell><Link href={`/customers/${r.customer_id}`} className="font-medium hover:underline">{r.display_name}</Link></TableCell>
                      <TableCell className="text-right"><Currency amount={r.not_due} /></TableCell>
                      <TableCell className="text-right"><Currency amount={r.overdue_0_30} colorize={r.overdue_0_30 > 0} /></TableCell>
                      <TableCell className="text-right"><Currency amount={r.overdue_31_60} colorize={r.overdue_31_60 > 0} /></TableCell>
                      <TableCell className="text-right"><Currency amount={r.overdue_61_90} colorize={r.overdue_61_90 > 0} /></TableCell>
                      <TableCell className="text-right"><Currency amount={r.overdue_90_plus} colorize={r.overdue_90_plus > 0} /></TableCell>
                      <TableCell className="text-right"><Currency amount={r.total_outstanding} className="font-semibold" /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="gst" className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">{financialYearLabel(settings.financial_year_start_month)} by default — adjust the range below.</p>
            <GstDateRangeFilter defaultFrom={defaultRange.from} defaultTo={defaultRange.to} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <MiniKpi label="Taxable value billed" value={formatINR(gst.totals.taxableValue, { decimals: 0 })} />
            <MiniKpi label="Output tax billed (CGST+SGST+IGST)" value={formatINR(gst.totals.cgst + gst.totals.sgst + gst.totals.igst, { decimals: 0 })} />
            <MiniKpi label="Net output tax (after credit notes)" value={formatINR(gst.netOutputTax, { decimals: 0 })} />
          </div>
          <Card>
            <CardHeader><CardTitle>By supply type</CardTitle></CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Supply type</TableHead>
                    <TableHead className="text-right">Invoices</TableHead>
                    <TableHead className="text-right">Taxable value</TableHead>
                    <TableHead className="text-right">CGST</TableHead>
                    <TableHead className="text-right">SGST</TableHead>
                    <TableHead className="text-right">IGST</TableHead>
                    <TableHead className="text-right">Grand total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {gst.rows.length === 0 && (
                    <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">No invoices in this date range.</TableCell></TableRow>
                  )}
                  {gst.rows.map((r) => (
                    <TableRow key={r.taxType}>
                      <TableCell className="capitalize">{r.taxType.replace('_', ' ')}</TableCell>
                      <TableCell className="text-right">{formatIndianNumber(r.invoiceCount)}</TableCell>
                      <TableCell className="text-right"><Currency amount={r.taxableValue} /></TableCell>
                      <TableCell className="text-right"><Currency amount={r.cgst} /></TableCell>
                      <TableCell className="text-right"><Currency amount={r.sgst} /></TableCell>
                      <TableCell className="text-right"><Currency amount={r.igst} /></TableCell>
                      <TableCell className="text-right"><Currency amount={r.grandTotal} className="font-semibold" /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          {gst.creditNotes.count > 0 && (
            <Card>
              <CardContent className="pt-4 text-sm text-muted-foreground">
                {formatIndianNumber(gst.creditNotes.count)} credit note(s) issued in this range, totalling <Currency amount={gst.creditNotes.grandTotal} className="font-medium" /> ({formatINR(gst.creditNotes.taxTotal, { decimals: 0 })} tax) — already netted out of "Net output tax" above.
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="payroll" className="space-y-3">
          <Card>
            <CardHeader><CardTitle>Payroll cost by period</CardTitle></CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Period</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Workers paid</TableHead>
                    <TableHead className="text-right">Gross earnings</TableHead>
                    <TableHead className="text-right">Statutory deductions</TableHead>
                    <TableHead className="text-right">Net pay</TableHead>
                    <TableHead className="text-right">Paid so far</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payrollCost.length === 0 && (
                    <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">No payroll periods yet.</TableCell></TableRow>
                  )}
                  {payrollCost.map((row) => (
                    <TableRow key={row.period.id}>
                      <TableCell><Link href={`/payroll/${row.period.id}`} className="font-medium hover:underline">{row.period.label}</Link></TableCell>
                      <TableCell><StatusBadge status={row.period.status} /></TableCell>
                      <TableCell className="text-right">{formatIndianNumber(row.entryCount)}</TableCell>
                      <TableCell className="text-right"><Currency amount={row.grossEarnings} /></TableCell>
                      <TableCell className="text-right"><Currency amount={row.statutoryDeductions} /></TableCell>
                      <TableCell className="text-right"><Currency amount={row.netPay} className="font-semibold" /></TableCell>
                      <TableCell className="text-right"><Currency amount={row.paidAmount} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="inventory" className="space-y-3">
          {driftCount > 0 && (
            <Card className="border-warning/40">
              <CardContent className="flex items-center gap-2 pt-4 text-sm text-warning">
                <AlertTriangle className="h-4 w-4" /> {driftCount} item(s) show a cached quantity that no longer matches their movement ledger — investigate before trusting the on-hand figure shown elsewhere in the app.
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader><CardTitle>Stock reconciliation</CardTitle></CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="text-right">On hand (cached)</TableHead>
                    <TableHead className="text-right">On hand (from ledger)</TableHead>
                    <TableHead className="text-right">Issued (cached)</TableHead>
                    <TableHead className="text-right">Issued (from ledger)</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inventoryRecon.length === 0 && (
                    <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">No inventory items yet.</TableCell></TableRow>
                  )}
                  {inventoryRecon.map((r) => (
                    <TableRow key={r.inventory_item_id} className={r.drift ? 'bg-destructive/5' : undefined}>
                      <TableCell>
                        <Link href="/inventory" className="hover:underline">
                          <div className="font-medium">{r.name}</div>
                          <div className="text-xs text-muted-foreground">{r.item_code}</div>
                        </Link>
                      </TableCell>
                      <TableCell className="text-right">{r.cached_on_hand}</TableCell>
                      <TableCell className="text-right">{r.computed_on_hand}</TableCell>
                      <TableCell className="text-right">{r.cached_issued}</TableCell>
                      <TableCell className="text-right">{r.computed_issued}</TableCell>
                      <TableCell>
                        {r.drift ? <span className="text-xs font-medium text-destructive">Mismatch</span> : <span className="text-xs text-muted-foreground">OK</span>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function MiniKpi({ label, value, tone }: { label: string; value: string; tone?: 'destructive' }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`text-lg font-semibold ${tone === 'destructive' ? 'text-destructive' : ''}`}>{value}</p>
      </CardContent>
    </Card>
  );
}
