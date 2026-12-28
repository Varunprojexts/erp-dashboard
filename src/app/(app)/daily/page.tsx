import Link from 'next/link';
import { FileDown, Users, IndianRupee, Wallet } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { KpiCard } from '@/components/kpi-card';
import { Currency } from '@/components/currency';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { formatINR, formatIndianNumber } from '@/lib/calculations/currency';
import { formatDay, pickDays, pickEntryDate, shiftDate, todayInIndia } from '@/lib/daily/dates';
import { listDailyEntries, listEntriesBetween, listWorkersWithoutEntry, sumDays } from '@/lib/daily/queries';
import { createClient } from '@/lib/supabase/server';
import { listActiveProjectsForSelect } from '../attendance/queries';
import { ApproveDayButton, DayPicker, DeleteEntryButton } from './day-controls';
import { RangeView } from './range-view';
import { DailyEntryDialog, type WorkerChoice } from './entry-dialog';

export default async function DailyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const today = todayInIndia();
  const date = pickEntryDate(params.date, today);
  const { profile } = await getCurrentProfile();
  const supabase = await createClient();
  const span = pickDays(params.days);
  if (span) {
    const from = shiftDate(today, 1 - span);
    return <RangeView days={span} from={from} to={today} rows={await listEntriesBetween(supabase, profile.organization_id, from, today)} />;
  }
  const [rows, missing, workers, sites] = await Promise.all([
    listDailyEntries(supabase, profile.organization_id, date),
    listWorkersWithoutEntry(supabase, profile.organization_id, date),
    supabase.from('employees').select('id, full_name, employee_code, trade').eq('organization_id', profile.organization_id)
      .is('archived_at', null).order('full_name').limit(1000),
    listActiveProjectsForSelect(profile.organization_id),
  ]);
  if (workers.error) throw workers.error;
  const choices = { workers: (workers.data ?? []) as WorkerChoice[], sites, rows, date };
  const t = sumDays(rows);
  const toApprove = rows.some((r) => r.expenses_to_approve > 0 || r.attendance_to_approve);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Daily entry"
        description={`Who worked where, and what was spent on them. ${formatDay(date)}`}
        actions={<DayPicker date={date} today={today} />}
      />

      <div className="flex flex-wrap items-center gap-2">
        <DailyEntryDialog key={date} {...choices} defaultOpen={params.new === '1'} />
        <Button size="lg" variant="outline" className="gap-2 text-base" asChild>
          <a href={`/api/pdf/daily?date=${date}`} target="_blank" rel="noreferrer"><FileDown className="h-5 w-5" /> PDF of this day</a>
        </Button>
        {toApprove && <ApproveDayButton date={date} />}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Workers" value={formatIndianNumber(t.workers)} icon={Users} />
        <KpiCard label="Spent" value={formatINR(t.expense)} icon={IndianRupee} />
        <KpiCard label="Advances given" value={formatINR(t.advance)} icon={Wallet} />
      </div>

      {missing.length > 0 && (
        <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          Assigned to a site but no entry yet: {missing.slice(0, 15).join(', ')}{missing.length > 15 ? ` and ${missing.length - 15} more` : ''}
        </p>
      )}

      <Card>
        <CardContent className="p-0">
          {rows.length === 0 ? (
            <p className="p-8 text-center text-muted-foreground">Nothing entered for this day yet.</p>
          ) : (
            <ul className="divide-y">
              {rows.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
                  <div className="min-w-48 flex-1">
                    <Link href={`/employees/${r.employee_id}`} className="text-base font-medium text-primary hover:underline">{r.full_name}</Link>
                    <div className="text-sm">
                      {[r.site && `${r.site}${r.site_name ? ' (not a project yet)' : ''}`, r.work ?? r.trade, r.days_planned && `${r.days_planned} day${r.days_planned > 1 ? 's' : ''}`].filter(Boolean).join(' · ')}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {[r.phone, r.coming_from && `from ${r.coming_from}`, r.stay_details && `staying: ${r.stay_details}`, r.notes].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className="flex w-full items-center justify-between gap-4 sm:ml-auto sm:w-auto sm:justify-end">
                    <div className="min-w-0 sm:text-right">
                      <Currency amount={r.total_expense} className="text-base font-semibold" />
                      <div className="text-xs text-muted-foreground">
                        {(['transport', 'food', 'stay', 'other'] as const).filter((k) => Number(r[k])).map((k, i) => (
                          <span key={k}>{i > 0 && ' · '}{k} <Currency amount={r[k]} /></span>
                        ))}
                      </div>
                      {Number(r.advance) > 0 && <div className="text-xs text-muted-foreground">advance <Currency amount={r.advance} /></div>}
                    </div>
                    <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                      <DailyEntryDialog {...choices} row={r} trigger={<Button variant="outline">Change</Button>} />
                      <DeleteEntryButton id={r.id} name={r.full_name} day={formatDay(date)} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
