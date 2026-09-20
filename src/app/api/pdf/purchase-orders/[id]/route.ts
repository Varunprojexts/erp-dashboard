import { NextResponse } from 'next/server';
import { getCurrentProfile, getCompanySettings } from '@/lib/auth/get-profile';
import { createClient } from '@/lib/supabase/server';
import { getPurchaseOrder, listPurchaseOrderItems } from '@/app/(app)/vendors/queries';
import { generatePurchaseOrderPdf } from '@/lib/pdf/purchase-order-pdf';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile } = await getCurrentProfile();
  const po = await getPurchaseOrder(id);
  if (!po) return new NextResponse('Not found', { status: 404 });

  const [items, settings] = await Promise.all([listPurchaseOrderItems(id), getCompanySettings(profile.organization_id)]);

  const supabase = await createClient();
  const { data: vendor } = await supabase.from('vendors').select('address').eq('id', po.vendor_id).maybeSingle();

  const bytes = await generatePurchaseOrderPdf({
    company: settings,
    po,
    items,
    vendorAddress: vendor?.address ?? null,
    vendorGstin: po.vendor_gstin,
  });

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${po.po_number}.pdf"`,
    },
  });
}
