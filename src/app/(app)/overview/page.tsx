import Link from 'next/link';
import {
  FolderKanban,
  Users,
  Receipt,
  Wallet,
  TrendingUp,
  AlertTriangle,
  Boxes,
  IndianRupee,
} from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { KpiCard } from '@/components/kpi-card';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Currency } from '@/components/currency';
import { formatINR, formatIndianNumber, formatPercent } from '@/lib/calculations/currency';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { getCompanyOverview, getProjectStatusCounts, getReceivablesAging, getTopReceivables } from './queries';
import { ProjectStatusChart, ReceivablesAgingChart, WorkersTodayChart } from '@/components/charts/overview-charts';

export default async function OverviewPage() {
  const { profile } = await getCurrentProfile();
  const [overview, statusCounts, aging, topReceivables] = await Promise.all([
    getCompanyOverview(profile.organization_id),
    getProjectStatusCounts(profile.organization_id),
    getReceivablesAging(profile.organization_id),
    getTopReceivables(profile.organization_id),
  ]);

  const o = overview ?? {
    active_projects: 0, projects_at_risk: 0, projects_overdue: 0, total_workers: 0,
    workers_assigned_today: 0, workers_available_today: 0, workers_absent_today: 0,
    total_contract_value: 0, current_month_revenue_excl_gst: 0, customer_advances_outstanding: 0,
    amount_invoiced: 0, amount_collected: 0, outstanding_receivables: 0, overdue_receivables: 0,
    total_company_spending: 0, current_month_payroll_liability: 0, inventory_value: 0,
    low_stock_items: 0, forecast_gross_profit: 0, current_operating_margin_percent: 0,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="Live figures across every project, computed from real records — nothing here is hardcoded."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Active projects" value={formatIndianNumber(o.active_projects)} icon={FolderKanban} hint={`${o.projects_at_risk} at risk · ${o.projects_overdue} overdue`} />
        <KpiCard label="Total workers" value={formatIndianNumber(o.total_workers)} icon={Users} hint={`${o.workers_assigned_today} assigned today`} />
        <KpiCard label="This month's revenue" value={formatINR(o.current_month_revenue_excl_gst, { decimals: 0 })} icon={IndianRupee} hint="Excl. GST" />
        <KpiCard
          label="Outstanding receivables"
          value={formatINR(o.outstanding_receivables, { decimals: 0 })}
          icon={Receipt}
          tone={o.overdue_receivables > 0 ? 'warning' : 'default'}
          hint={o.overdue_receivables > 0 ? `${formatINR(o.overdue_receivables, { decimals: 0 })} overdue` : 'None overdue'}
        />
        <KpiCard label="Payroll liability (this month)" value={formatINR(o.current_month_payroll_liability, { decimals: 0 })} icon={Wallet} />
        <KpiCard label="Inventory value" value={formatINR(o.inventory_value, { decimals: 0 })} icon={Boxes} tone={o.low_stock_items > 0 ? 'warning' : 'default'} hint={o.low_stock_items > 0 ? `${o.low_stock_items} low on stock` : 'Stock healthy'} />
        <KpiCard label="Forecast gross profit" value={formatINR(o.forecast_gross_profit, { decimals: 0 })} icon={TrendingUp} tone={o.forecast_gross_profit >= 0 ? 'success' : 'destructive'} />
        <KpiCard label="Operating margin" value={formatPercent(o.current_operating_margin_percent)} icon={AlertTriangle} tone={o.current_operating_margin_percent >= 0 ? 'success' : 'destructive'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader><CardTitle>Workforce today</CardTitle></CardHeader>
          <CardContent>
            <WorkersTodayChart assigned={o.workers_assigned_today} available={o.workers_available_today} absent={o.workers_absent_today} />
          </CardContent>
        </Card>
        <Card className="lg:col-span-1">
          <CardHeader><CardTitle>Projects by status</CardTitle></CardHeader>
          <CardContent>
            <ProjectStatusChart counts={statusCounts} />
          </CardContent>
        </Card>
        <Card className="lg:col-span-1">
          <CardHeader><CardTitle>Receivables aging</CardTitle></CardHeader>
          <CardContent>
            <ReceivablesAgingChart aging={aging} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Top outstanding customers</CardTitle></CardHeader>
        <CardContent className="p-0">
          {topReceivables.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No outstanding balances.</p>
          ) : (
            <div className="divide-y">
              {topReceivables.map((r) => (
                <Link
                  key={r.customer_id}
                  href={`/customers/${r.customer_id}`}
                  className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-accent"
                >
                  <span className="font-medium">{r.display_name}</span>
                  <span className="flex items-center gap-3">
                    {r.overdue_0_30 + r.overdue_31_60 + r.overdue_61_90 + r.overdue_90_plus > 0 && (
                      <span className="text-xs text-destructive">
                        {formatINR(r.overdue_0_30 + r.overdue_31_60 + r.overdue_61_90 + r.overdue_90_plus, { decimals: 0 })} overdue
                      </span>
                    )}
                    <Currency amount={r.total_outstanding} className="font-semibold" />
                  </span>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
