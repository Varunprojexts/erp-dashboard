import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { PageHeader } from '@/components/page-header';
import { ArchiveRecordButton } from '@/components/archive-record-button';
import { EmployeeFormDialog } from '../employee-form-dialog';
import { getEmployee, listEmployeeAssignments, getEmployeeAttendanceSummary, listEmployeeAdvances } from '../queries';
import { formatIndianNumber } from '@/lib/calculations/currency';
import { AdvanceDialog } from './advance-dialog';
import { createClient } from '@/lib/supabase/server';
import { formatDay, todayInIndia } from '@/lib/daily/dates';
import { listEmployeeDays, sumDays } from '@/lib/daily/queries';

export default async function EmployeeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const employee = await getEmployee(id);
  if (!employee) notFound();

  const today = todayInIndia();
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const supabase = await createClient();

  const [assignments, attendanceSummary, advances, days, monthDays] = await Promise.all([
    listEmployeeAssignments(id),
    getEmployeeAttendanceSummary(id, firstOfMonth, today),
    listEmployeeAdvances(id),
    listEmployeeDays(supabase, id),
    listEmployeeDays(supabase, id, { from: firstOfMonth }),
  ]);
  const month = sumDays(monthDays);
  const outstandingBalance = advances.filter((a) => a.status === 'active').reduce((sum, a) => sum + Number(a.balance), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title={employee.full_name}
        description={`${employee.employee_code} · ${employee.trade}`}
        actions={
          <>
            <Link href={`/documents?related_table=employees&related_id=${id}`} className="text-sm text-primary hover:underline">Documents</Link>
            <EmployeeFormDialog employee={employee} trigger={<button className="text-sm text-primary hover:underline">Edit</button>} />
            <ArchiveRecordButton table="employees" recordId={id} archivedAt={employee.archived_at} revalidate={['/employees', `/employees/${id}`]} label="employee" />
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Status"><StatusBadge status={employee.status} /></Row>
            <Row label="Phone">
              {employee.phone ? <a href={`tel:${employee.phone}`} className="text-primary hover:underline">{employee.phone}</a> : '—'}
            </Row>
            <Row label="Skill level">{employee.skill_level?.replace('_', ' ') ?? '—'}</Row>
            <Row label="Employment type">{employee.employment_type}</Row>
            <Row label="Joining date">{new Date(employee.joining_date).toLocaleDateString('en-IN')}</Row>
            <Row label="Address">{[employee.address, employee.city, employee.state, employee.pincode].filter(Boolean).join(', ') || '—'}</Row>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Wages</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Method"><span className="capitalize">{employee.wage_method}</span></Row>
            <Row label="Base rate"><Currency amount={employee.base_rate} /></Row>
            <Row label="Payment mode"><span className="capitalize">{employee.payment_preference}</span></Row>
            {employee.payment_preference === 'bank' && (
              <>
                <Row label="Account">{employee.bank_account_no ?? '—'}</Row>
                <Row label="IFSC">{employee.bank_ifsc ?? '—'}</Row>
              </>
            )}
            {employee.payment_preference === 'upi' && <Row label="UPI">{employee.upi_id ?? '—'}</Row>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>This month&apos;s attendance</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Present">{formatIndianNumber(attendanceSummary.present)} days</Row>
            <Row label="Half day">{formatIndianNumber(attendanceSummary.half_day)} days</Row>
            <Row label="Absent">{formatIndianNumber(attendanceSummary.absent)} days</Row>
            <Row label="Paid leave">{formatIndianNumber(attendanceSummary.paid_leave)} days</Row>
            <Row label="Regular hours">{attendanceSummary.totalRegularHours.toFixed(1)}</Row>
            <Row label="Overtime hours">{attendanceSummary.totalOvertimeHours.toFixed(1)}</Row>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Day by day</CardTitle>
          <span className="text-sm text-muted-foreground">
            This month: <Currency amount={month.expense} className="font-semibold text-foreground" /> spent (transport <Currency amount={month.transport} />,
            food <Currency amount={month.food} />, stay <Currency amount={month.stay} />, other <Currency amount={month.other} />)
          </span>
        </CardHeader>
        <CardContent className="p-0">
          {days.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No daily entries yet.</p>
          ) : (
            <div className="divide-y">
              {days.map((d) => (
                <Link key={d.id} href={`/daily?date=${d.entry_date}`} className="flex items-start justify-between gap-4 px-4 py-2.5 text-sm hover:bg-accent">
                  <div className="min-w-0">
                    <div className="font-medium">{formatDay(d.entry_date)}{d.site ? `, ${d.site}` : ''}</div>
                    <div className="text-xs text-muted-foreground">
                      {[
                        d.work,
                        d.days_planned && `${d.days_planned} day${d.days_planned > 1 ? 's' : ''}`,
                        d.coming_from && `from ${d.coming_from}`,
                        d.stay_details && `staying: ${d.stay_details}`,
                        d.notes,
                        d.source === 'telegram' && `by Telegram${d.entered_by_name ? ` (${d.entered_by_name})` : ''}`,
                      ].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Currency amount={d.total_expense} className="font-semibold" />
                    <div className="text-xs text-muted-foreground">
                      {(['transport', 'food', 'stay', 'other'] as const).filter((k) => Number(d[k])).map((k, i) => (
                        <span key={k}>{i > 0 && ' · '}{k} <Currency amount={d[k]} /></span>
                      ))}
                    </div>
                    {Number(d.advance) > 0 && <div className="text-xs text-muted-foreground">advance <Currency amount={d.advance} /></div>}
                  </div>
                </Link>
              ))}
              {days.length === 60 && <p className="px-4 py-2.5 text-xs text-muted-foreground">Showing the latest 60 days.</p>}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Advances</CardTitle>
          <div className="flex items-center gap-3">
            {outstandingBalance > 0 && (
              <span className="text-sm text-muted-foreground">
                Outstanding: <Currency amount={outstandingBalance} className="font-semibold text-foreground" />
              </span>
            )}
            <AdvanceDialog employeeId={id} />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {advances.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No advances recorded.</p>
          ) : (
            <div className="divide-y">
              {advances.map((a) => (
                <div key={a.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <div>
                    <div>{new Date(a.advance_date).toLocaleDateString('en-IN')}</div>
                    {a.reason && <div className="text-xs text-muted-foreground">{a.reason}</div>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground">
                      <Currency amount={a.amount} /> advanced · <Currency amount={a.balance} /> balance
                    </span>
                    <StatusBadge status={a.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Assignment history</CardTitle></CardHeader>
        <CardContent className="p-0">
          {assignments.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">Never been assigned to a project yet.</p>
          ) : (
            <div className="divide-y">
              {assignments.map((a) => (
                <Link key={a.id} href={`/projects/${a.project_id}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-accent">
                  <div>
                    <span className="font-medium">{a.project_name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{a.project_code}</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>
                      {new Date(a.start_date).toLocaleDateString('en-IN')} –{' '}
                      {a.end_date ? new Date(a.end_date).toLocaleDateString('en-IN') : 'ongoing'}
                    </span>
                    <StatusBadge status={a.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}
