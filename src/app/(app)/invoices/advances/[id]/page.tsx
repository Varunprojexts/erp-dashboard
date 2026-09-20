import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Currency } from '@/components/currency';
import { PageHeader } from '@/components/page-header';
import { StatusBadge, statusLabel } from '@/components/status-badge';
import { getAdvance, listAdvanceApplications } from '../queries';
import { ApplyAdvanceDialog } from '../apply-advance-dialog';

export default async function AdvanceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const advance = await getAdvance(id);
  if (!advance) notFound();

  const applications = await listAdvanceApplications(id);

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Advance from ${advance.customer_name}`}
        description={new Date(advance.advance_date).toLocaleDateString('en-IN')}
        actions={
          <>
            <StatusBadge status={advance.status} />
            <ApplyAdvanceDialog advanceId={id} customerId={advance.customer_id} balance={advance.balance} />
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Customer">
              <Link href={`/customers/${advance.customer_id}`} className="hover:underline">{advance.customer_name}</Link>
            </Row>
            {advance.project_name && <Row label="Project">{advance.project_name}</Row>}
            <Row label="Method">{statusLabel(advance.payment_method)}</Row>
            <Row label="Reference">{advance.reference_number ?? '—'}</Row>
            <Row label="Amount"><Currency amount={advance.amount} className="font-semibold" /></Row>
            <Row label="Applied"><Currency amount={advance.amount_applied} /></Row>
            <Row label="Balance"><Currency amount={advance.balance} /></Row>
            {advance.notes && <Row label="Notes">{advance.notes}</Row>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Applied to</CardTitle></CardHeader>
          <CardContent className="p-0">
            {applications.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted-foreground">Not yet applied to any invoice.</p>
            ) : (
              <div className="divide-y">
                {applications.map((a) => (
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
