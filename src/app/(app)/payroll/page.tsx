import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StatusBadge } from '@/components/status-badge';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { listPayrollPeriods } from './queries';
import { PeriodFormDialog } from './period-form-dialog';

export default async function PayrollPage() {
  const { profile } = await getCurrentProfile();
  const periods = await listPayrollPeriods(profile.organization_id);

  return (
    <div>
      <PageHeader
        title="Payroll"
        description="Calculate from approved attendance, review, approve, then lock — corrections after locking go through traceable adjustments."
        actions={<PeriodFormDialog />}
      />
      <Card>
        <CardContent className="p-0">
          {periods.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">No payroll periods yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Period</TableHead><TableHead>Dates</TableHead><TableHead>Day rule</TableHead><TableHead>Status</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {periods.map((p) => (
                  <TableRow key={p.id} className="cursor-pointer">
                    <TableCell className="font-medium">
                      <Link href={`/payroll/${p.id}`} className="hover:underline">{p.label}</Link>
                    </TableCell>
                    <TableCell>{new Date(p.start_date).toLocaleDateString('en-IN')} – {new Date(p.end_date).toLocaleDateString('en-IN')}</TableCell>
                    <TableCell className="capitalize">{p.payroll_day_rule.replace('_', ' ')}</TableCell>
                    <TableCell><StatusBadge status={p.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
