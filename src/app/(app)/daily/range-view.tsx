import Link from 'next/link';
import { ArrowUpRight, CalendarDays, FileDown, IndianRupee, Users, Wallet } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { KpiCard } from '@/components/kpi-card';
import { Currency } from '@/components/currency';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatINR, formatIndianNumber } from '@/lib/calculations/currency';
import { formatDay } from '@/lib/daily/dates';
import { sumDays } from '@/lib/daily/queries';
import type { DailyEntryRow } from '@/lib/types/database';

/** Several days at once, newest first. Opening a day leads to the page where its entries can be changed. */
export function RangeView({ days, from, to, rows }: { days: number; from: string; to: string; rows: DailyEntryRow[] }) {
  const t = sumDays(rows);
  const byDay = new Map<string, DailyEntryRow[]>();
  for (const r of rows) byDay.set(r.entry_date, [...(byDay.get(r.entry_date) ?? []), r]);

  return (
    <div className="space-y-4">
      <PageHeader title={`Last ${days} days`} description={`${formatDay(from)} to ${formatDay(to)}`} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="lg" className="gap-2 text-base" asChild>
          <a href={`/api/pdf/daily?days=${days}`} target="_blank" rel="noreferrer"><FileDown className="h-5 w-5" /> PDF of these {days} days</a>
        </Button>
        <Button size="lg" variant="outline" className="gap-2 text-base" asChild>
          <Link href="/daily"><CalendarDays className="h-5 w-5" /> Go to today</Link>
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Workers" value={formatIndianNumber(t.workers)} icon={Users} hint={`${rows.length} entries on ${byDay.size} days`} />
        <KpiCard label="Spent" value={formatINR(t.expense)} icon={IndianRupee} />
        <KpiCard label="Advances given" value={formatINR(t.advance)} icon={Wallet} />
      </div>
      {rows.length === 0 && <Card><CardContent className="p-8 text-center text-muted-foreground">Nothing entered in these days yet.</CardContent></Card>}
      {[...byDay].map(([date, list]) => (
        <Card key={date}>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{formatDay(date)}</CardTitle>
              <p className="mt-1.5 text-sm text-muted-foreground">{list.length} worker{list.length === 1 ? '' : 's'} · <Currency amount={sumDays(list).expense} /></p>
            </div>
            <Button variant="outline" className="gap-1.5" asChild><Link href={`/daily?date=${date}`}><ArrowUpRight className="h-4 w-4" /> Open day</Link></Button>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y border-t">
              {list.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-4 px-5 py-3">
                  <div className="min-w-0">
                    <Link href={`/employees/${r.employee_id}`} className="font-medium text-primary hover:underline">{r.full_name}</Link>
                    <div className="text-sm text-muted-foreground">{[r.site, r.work ?? r.trade].filter(Boolean).join(' · ')}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Currency amount={r.total_expense} className="font-medium" />
                    {Number(r.advance) > 0 && <div className="text-xs text-muted-foreground">advance <Currency amount={r.advance} /></div>}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
