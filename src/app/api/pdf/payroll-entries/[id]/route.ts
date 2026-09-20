import { NextResponse } from 'next/server';
import { getCurrentProfile, getCompanySettings } from '@/lib/auth/get-profile';
import { createClient } from '@/lib/supabase/server';
import { getPayrollPeriod, listEntryAdjustments } from '@/app/(app)/payroll/queries';
import { generateSalarySlipPdf } from '@/lib/pdf/salary-slip-pdf';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile } = await getCurrentProfile();
  const supabase = await createClient();

  const { data: entryRow } = await supabase
    .from('payroll_entries')
    .select('*, employees(full_name, employee_code)')
    .eq('id', id)
    .maybeSingle();
  if (!entryRow) return new NextResponse('Not found', { status: 404 });

  const entry = {
    ...(entryRow as any),
    employee_name: (entryRow as any).employees?.full_name ?? 'Unknown',
    employee_code: (entryRow as any).employees?.employee_code ?? '',
  };

  const [period, adjustments, settings] = await Promise.all([
    getPayrollPeriod(entry.payroll_period_id),
    listEntryAdjustments(id),
    getCompanySettings(profile.organization_id),
  ]);
  if (!period) return new NextResponse('Not found', { status: 404 });

  const bytes = await generateSalarySlipPdf({ company: settings, period, entry, adjustments });

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="salary-slip-${entry.employee_code}-${period.label}.pdf"`,
    },
  });
}
