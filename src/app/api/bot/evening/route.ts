import { NextResponse } from 'next/server';
import { rejectUnlessBot } from '@/lib/bot/auth';
import { eveningSummary } from '@/lib/bot/handler';
import { pickEntryDate } from '@/lib/daily/dates';

export const dynamic = 'force-dynamic';

/** For the scheduled evening scenario: the text to send, who to send it to, and where the PDF is. */
export async function GET(req: Request) {
  const denied = rejectUnlessBot(req);
  if (denied) return denied;
  const url = new URL(req.url);
  const date = pickEntryDate(url.searchParams.get('date'));
  return NextResponse.json({ ok: true, date, ...(await eveningSummary(date)), pdf_url: `${url.origin}/api/bot/daily-pdf?date=${date}` });
}
