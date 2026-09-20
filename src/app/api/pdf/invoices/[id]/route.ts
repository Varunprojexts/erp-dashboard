import { NextResponse } from 'next/server';
import { getCurrentProfile, getCompanySettings } from '@/lib/auth/get-profile';
import { createClient } from '@/lib/supabase/server';
import { getInvoice, listInvoiceItems } from '@/app/(app)/invoices/queries';
import { generateInvoicePdf } from '@/lib/pdf/invoice-pdf';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile } = await getCurrentProfile();
  const invoice = await getInvoice(id);
  if (!invoice) return new NextResponse('Not found', { status: 404 });

  const [items, settings] = await Promise.all([listInvoiceItems(id), getCompanySettings(profile.organization_id)]);

  const supabase = await createClient();
  const { data: customer } = await supabase
    .from('customers')
    .select('billing_address_line1, billing_city, billing_state, billing_pincode')
    .eq('id', invoice.customer_id)
    .maybeSingle();
  const customerAddress = customer
    ? [customer.billing_address_line1, customer.billing_city, customer.billing_state, customer.billing_pincode].filter(Boolean).join(', ')
    : invoice.billing_address;

  const bytes = await generateInvoicePdf({
    company: settings,
    invoice,
    items,
    customerAddress,
  });

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${invoice.invoice_number}.pdf"`,
    },
  });
}
