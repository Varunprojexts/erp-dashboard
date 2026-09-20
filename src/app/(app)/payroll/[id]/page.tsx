import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { getPayrollPeriod, listPayrollEntries, payrollPeriodTotals } from '../queries';
import { listFinancialAccounts } from '@/app/(app)/finance/expenses/queries';
import { PeriodActions } from './period-actions';
import { EntriesTable } from './entries-table';

export default async function PayrollPeriodPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const period = await getPayrollPeriod(id);
  if (!period) notFound();

  const { profile } = await getCurrentProfile();
  const [entries, totals, accounts] = await Promise.all([
    listPayrollEntries(id),
    payrollPeriodTotals(id),
    listFinancialAccounts(profile.organization_id),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={period.label}
        description={`${new Date(period.start_date).toLocaleDateString('en-IN')} – ${new Date(period.end_date).toLocaleDateString('en-IN')}`}
        actions={
          <>
            <StatusBadge status={period.status} />
            <PeriodActions periodId={id} status={period.status} />
          </>
        }
      />

      <div className="grid grid-cols-3 gap-4">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total gross</p><Currency amount={totals.gross} className="text-lg font-semibold" /></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total net pay</p><Currency amount={totals.net} className="text-lg font-semibold" /></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Paid so far</p><Currency amount={totals.paid} className="text-lg font-semibold" /></CardContent></Card>
      </div>

      <Card>
        <CardContent className="p-0">
          <EntriesTable entries={entries} accounts={accounts} locked={period.status === 'locked'} />
        </CardContent>
      </Card>
    </div>
  );
}
