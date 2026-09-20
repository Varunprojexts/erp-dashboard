// Temporary diagnostic route used once while fixing the Quotations page crash.
// Not linked from anywhere in the app — safe to delete this whole
// `debug-quotations` folder at any time.
import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({ ok: true });
}
