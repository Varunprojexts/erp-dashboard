import { NextResponse } from 'next/server';
import { getCurrentProfile, getCompanySettings } from '@/lib/auth/get-profile';
import { createClient } from '@/lib/supabase/server';
import { getQuotation, listQuotationItems } from '@/app/(app)/quotations/queries';
import { generateQuotationPdf } from '@/lib/pdf/quotation-pdf';

/**
 * Streams a quotation as a PDF. RLS already scopes getQuotation() to the
 * caller's own organization (same client/session as every Server
 * Component), so a quotation id from another org simply comes back null
 * here — same as it would 404 on the quotation's own page.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile } = await getCurrentProfile();
  const quotation = await getQuotation(id);
  if (!quotation) return new NextResponse('Not found', { status: 404 });

  const [items, settings] = await Promise.all([listQuotationItems(id), getCompanySettings(profile.organization_id)]);

  const supabase = await createClient();
  const { data: customer } = await supabase
    .from('customers')
    .select('billing_address_line1, billing_city, billing_state, billing_pincode, gstin')
    .eq('id', quotation.customer_id)
    .maybeSingle();
  const customerAddress = customer
    ? [customer.billing_address_line1, customer.billing_city, customer.billing_state, customer.billing_pincode].filter(Boolean).join(', ')
    : null;

  const bytes = await generateQuotationPdf({
    company: settings,
    quotation,
    items,
    customerAddress,
    customerGstin: customer?.gstin ?? null,
  });

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${quotation.quotation_number}.pdf"`,
    },
  });
}
