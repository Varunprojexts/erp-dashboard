import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Currency } from '@/components/currency';
import { PageHeader } from '@/components/page-header';
import { statusLabel } from '@/components/status-badge';
import { getPayment, listPaymentAllocations } from '../queries';

export default async function PaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const payment = await getPayment(id);
  if (!payment) notFound();

  const allocations = await listPaymentAllocations(id);

  return (
    <div className="space-y-4">
      <PageHeader title={`Payment from ${payment.customer_name}`} description={new Date(payment.payment_date).toLocaleDateString('en-IN')} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Customer">
              <Link href={`/customers/${payment.customer_id}`} className="hover:underline">{payment.customer_name}</Link>
            </Row>
            <Row label="Method">{statusLabel(payment.payment_method)}</Row>
            <Row label="Reference">{payment.reference_number ?? '—'}</Row>
            <Row label="Amount"><Currency amount={payment.amount} className="font-semibold" /></Row>
            <Row label="Allocated"><Currency amount={payment.allocated_total} /></Row>
            <Row label="Unallocated"><Currency amount={payment.unallocated_amount} colorize /></Row>
            {payment.notes && <Row label="Notes">{payment.notes}</Row>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Allocated to</CardTitle></CardHeader>
          <CardContent className="p-0">
            {allocations.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted-foreground">Not yet allocated to any invoice.</p>
            ) : (
              <div className="divide-y">
                {allocations.map((a) => (
                  <Link key={a.id} href={`/invoices/${a.invoice_id}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-accent">
                    <span className="font-medium">{a.invoice_number}</span>
                    <Currency amount={a.amount} />
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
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
