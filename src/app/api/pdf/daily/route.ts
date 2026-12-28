import { NextResponse } from 'next/server';
import { getCurrentProfile, getCompanySettings } from '@/lib/auth/get-profile';
import { createClient } from '@/lib/supabase/server';
import { pickDays, pickEntryDate, shiftDate, todayInIndia } from '@/lib/daily/dates';
import { listDailyEntries, listEntriesBetween } from '@/lib/daily/queries';
import { generateDailyReportPdf } from '@/lib/pdf/daily-report-pdf';

export async function GET(req: Request) {
  const { profile } = await getCurrentProfile();
  const params = new URL(req.url).searchParams;
  const today = todayInIndia();
  const days = pickDays(params.get('days'));
  const date = days ? today : pickEntryDate(params.get('date'), today);
  const from = days ? shiftDate(today, 1 - days) : undefined;
  const supabase = await createClient();
  const [rows, company] = await Promise.all([
    from
      ? listEntriesBetween(supabase, profile.organization_id, from, date).then((r) => r.sort((a, b) => a.entry_date.localeCompare(b.entry_date))) // oldest first on paper
      : listDailyEntries(supabase, profile.organization_id, date),
    getCompanySettings(profile.organization_id),
  ]);
  const bytes = await generateDailyReportPdf({ company, date, from, rows });
  return new NextResponse(Buffer.from(bytes), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="daily-report-${from ? `${from}-to-${date}` : date}.pdf"`, 'Cache-Control': 'no-store' },
  });
}
