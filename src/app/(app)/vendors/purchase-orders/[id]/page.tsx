import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { PageHeader } from '@/components/page-header';
import { getCurrentProfile } from '@/lib/auth/get-profile';
import { getPurchaseOrder, listPurchaseOrderItems, listPurchaseReceipts } from '../../queries';
import { listFinancialAccounts } from '@/app/(app)/finance/expenses/queries';
import { PoActions } from './po-actions';

export default async function PurchaseOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const po = await getPurchaseOrder(id);
  if (!po) notFound();

  const { profile } = await getCurrentProfile();
  const [items, receipts, accounts] = await Promise.all([
    listPurchaseOrderItems(id),
    listPurchaseReceipts(id),
    listFinancialAccounts(profile.organization_id),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={po.po_number}
        description={`${po.vendor_name}${po.project_name ? ` · ${po.project_name}` : ''} · ${new Date(po.po_date).toLocaleDateString('en-IN')}`}
        actions={
          <>
            <StatusBadge status={po.status} />
            <a href={`/api/pdf/purchase-orders/${id}`} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">PDF</a>
            <PoActions poId={id} status={po.status} items={items} receipts={receipts} accounts={accounts} />
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Subtotal</p><p className="text-lg font-semibold"><Currency amount={po.subtotal} /></p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Tax</p><p className="text-lg font-semibold"><Currency amount={po.tax_total} /></p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Grand total</p><p className="text-lg font-semibold"><Currency amount={po.grand_total} /></p></CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Line items</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Description</TableHead><TableHead className="text-right">Ordered</TableHead>
                <TableHead className="text-right">Received</TableHead><TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">Tax</TableHead><TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((it) => (
                <TableRow key={it.id}>
                  <TableCell>{it.description}</TableCell>
                  <TableCell className="text-right">{it.quantity} {it.unit}</TableCell>
                  <TableCell className="text-right">{it.quantity_received} {it.unit}</TableCell>
                  <TableCell className="text-right"><Currency amount={it.rate} /></TableCell>
                  <TableCell className="text-right"><Currency amount={it.tax_amount} /></TableCell>
                  <TableCell className="text-right"><Currency amount={it.total} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Goods receipts &amp; payments</CardTitle></CardHeader>
        <CardContent className="p-0">
          {receipts.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No goods received against this order yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead><TableHead>Receipt no.</TableHead><TableHead>Invoice ref</TableHead>
                  <TableHead className="text-right">Amount</TableHead><TableHead className="text-right">Paid</TableHead><TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {receipts.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{new Date(r.receipt_date).toLocaleDateString('en-IN')}</TableCell>
                    <TableCell>{r.receipt_number ?? '—'}</TableCell>
                    <TableCell>{r.invoice_reference ?? '—'}</TableCell>
                    <TableCell className="text-right"><Currency amount={r.amount} /></TableCell>
                    <TableCell className="text-right"><Currency amount={r.amount_paid} /></TableCell>
                    <TableCell><StatusBadge status={r.payment_status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {po.notes && (
        <Card>
          <CardHeader><CardTitle>Notes</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">{po.notes}</CardContent>
        </Card>
      )}

      <p className="text-sm text-muted-foreground">
        <Link href={`/vendors/${po.vendor_id}`} className="text-primary hover:underline">View vendor</Link>
        {po.project_id && <> · <Link href={`/projects/${po.project_id}`} className="text-primary hover:underline">View project</Link></>}
      </p>
    </div>
  );
}
