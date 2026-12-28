import { NextResponse } from 'next/server';
import { rejectUnlessBot } from '@/lib/bot/auth';
import { getBotOrganizationId } from '@/lib/bot/handler';
import { pickEntryDate } from '@/lib/daily/dates';
import { listDailyEntries } from '@/lib/daily/queries';
import { generateDailyReportPdf } from '@/lib/pdf/daily-report-pdf';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const denied = rejectUnlessBot(req);
  if (denied) return denied;
  const date = pickEntryDate(new URL(req.url).searchParams.get('date'));
  const admin = createAdminClient();
  const org = await getBotOrganizationId(admin);
  const [rows, company] = await Promise.all([
    listDailyEntries(admin, org, date),
    admin.from('company_settings').select('legal_name').eq('organization_id', org).single(),
  ]);
  if (company.error) throw company.error;
  const bytes = await generateDailyReportPdf({ company: company.data as { legal_name: string }, date, rows });
  return new NextResponse(Buffer.from(bytes), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="daily-report-${date}.pdf"`, 'Cache-Control': 'no-store' },
  });
}
