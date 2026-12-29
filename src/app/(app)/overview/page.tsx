import Link from 'next/link';
import {
  FolderKanban,
  Users,
  Receipt,
  Wallet,
  TrendingUp,
  Percent,
  Plus,
  Boxes,
  IndianRupee,
} from 'lucide-react';
import { KpiCard } from '@/components/kpi-card';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Currency } from '@/components/currency';
import { formatINR, formatIndianNumber, formatPercent } from '@/lib/calculations/currency';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { getCompanyOverview, getDailySpending, getMonthlySpending, getProjectStatusCounts, getReceivablesAging, getTopReceivables } from './queries';
import { SpendingPanel } from './spending-panel';
import { SpendingCards, type SpendingCard } from './spending-cards';
import { formatDay, shiftDate, todayInIndia } from '@/lib/daily/dates';
import { sumDays } from '@/lib/daily/queries';
import { ProjectStatusChart, ReceivablesAgingChart, WorkersTodayChart } from '@/components/charts/overview-charts';

export default async function OverviewPage() {
  const { profile } = await getCurrentProfile();
  const today = todayInIndia();
  const daily = getDailySpending(profile.organization_id, today);
  const [overview, statusCounts, aging, topReceivables, { days, entries }, months] = await Promise.all([
    getCompanyOverview(profile.organization_id),
    getProjectStatusCounts(profile.organization_id),
    getReceivablesAging(profile.organization_id),
    getTopReceivables(profile.organization_id),
    daily,
    daily.then((d) => getMonthlySpending(profile.organization_id, today, d.entries, d.days[0]!.date)),
  ]);

  const o = overview ?? {
    active_projects: 0, projects_at_risk: 0, projects_overdue: 0, total_workers: 0,
    workers_assigned_today: 0, workers_available_today: 0, workers_absent_today: 0,
    total_contract_value: 0, current_month_revenue_excl_gst: 0, customer_advances_outstanding: 0,
    amount_invoiced: 0, amount_collected: 0, outstanding_receivables: 0, overdue_receivables: 0,
    total_company_spending: 0, current_month_payroll_liability: 0, inventory_value: 0,
    low_stock_items: 0, forecast_gross_profit: 0, current_operating_margin_percent: 0,
  };

  const yesterday = shiftDate(today, -1);
  const spentToday = days[days.length - 1]!;
  const enteredToday = entries.filter((e) => e.entry_date === today).slice(0, 5);
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const card = (key: SpendingCard['key'], label: string, from: string, to: string, query: string): SpendingCard => {
    const rows = entries.filter((e) => e.entry_date >= from && e.entry_date <= to);
    const t = sumDays(rows);
    const month = key === 'month';
    return {
      key, label, query, total: t.expense, count: rows.length,
      hint: t.workers === 0 ? 'No workers entered yet' : month ? `${plural(t.workers, 'worker')} on ${plural(new Set(rows.map((r) => r.entry_date)).size, 'day')}` : `${plural(t.workers, 'worker')} entered`,
      open: month ? 'Open 30 days' : 'Open day',
      // A day lists everyone. A month can run to hundreds, so it lists the newest and links to the rest.
      entries: (month ? rows.slice(0, 30) : rows).map((r) => ({
        id: r.id, name: r.full_name, total: Number(r.total_expense), href: `/daily?date=${r.entry_date}`,
        detail: month ? [formatDay(r.entry_date), r.site].filter(Boolean).join(' · ') : r.site ?? r.work ?? r.trade,
      })),
    };
  };
  const cards = [
    card('today', 'Today', today, today, `date=${today}`),
    card('yesterday', 'Yesterday', yesterday, yesterday, `date=${yesterday}`),
    card('month', 'Last 30 days', shiftDate(today, -29), today, 'days=30'),
  ];

  return (
    <div className="space-y-5">
      <h1 className="sr-only">Overview</h1>
      <SpendingPanel
        days={days}
        months={months}
        welcome={
          <Card className="ember-soft relative flex min-h-80 flex-col justify-between overflow-hidden text-white">
            <span className="orb -bottom-10 -right-12 h-48 w-48" aria-hidden />
            <span className="orb bottom-6 right-28 h-24 w-24" aria-hidden />
            <CardHeader className="relative">
              <p className="text-2xl font-medium leading-snug">Hi {profile.display_name.split(' ')[0]}!<br />Who worked today?</p>
              <p className="text-white/90">{formatDay(today)}</p>
              <div className="flex items-center pt-3">
                {enteredToday.map((e) => (
                  <span key={e.id} title={e.full_name} className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#5a250b] bg-[#ffd9b3] font-medium text-[#4a1c06]">{e.full_name.charAt(0).toUpperCase()}</span>
                ))}
                {spentToday.workers > enteredToday.length && <span className="ml-4 text-sm">+{spentToday.workers - enteredToday.length} more</span>}
              </div>
            </CardHeader>
            <CardContent className="relative">
              <Link href="/daily?new=1" className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white text-base font-medium text-[#2a1206] hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <Plus className="h-5 w-5" /> Add worker&apos;s day
              </Link>
            </CardContent>
          </Card>
        }
        today={<SpendingCards key="cards" cards={cards} />}
      />

      <h2 className="pt-2 text-xl font-medium">Business</h2>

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
        <KpiCard label="Operating margin" value={formatPercent(o.current_operating_margin_percent)} icon={Percent} tone={o.current_operating_margin_percent >= 0 ? 'success' : 'destructive'} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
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
          <CardHeader><CardTitle>Unpaid invoices, by days late</CardTitle></CardHeader>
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
