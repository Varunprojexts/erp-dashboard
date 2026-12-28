import { NextResponse } from 'next/server';
import { getCurrentProfile, getCompanySettings } from '@/lib/auth/get-profile';
import { createClient } from '@/lib/supabase/server';
import { pickEntryDate } from '@/lib/daily/dates';
import { listDailyEntries } from '@/lib/daily/queries';
import { generateDailyReportPdf } from '@/lib/pdf/daily-report-pdf';

export async function GET(req: Request) {
  const { profile } = await getCurrentProfile();
  const date = pickEntryDate(new URL(req.url).searchParams.get('date'));
  const supabase = await createClient();
  const [rows, company] = await Promise.all([listDailyEntries(supabase, profile.organization_id, date), getCompanySettings(profile.organization_id)]);
  const bytes = await generateDailyReportPdf({ company, date, rows });
  return new NextResponse(Buffer.from(bytes), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="daily-report-${date}.pdf"`, 'Cache-Control': 'no-store' },
  });
}
