import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { PageHeader } from '@/components/page-header';
import { getVendor, listVendorPurchaseOrders } from '../queries';
import { VendorFormDialog } from '../vendor-form-dialog';
import { ArchiveRecordButton } from '@/components/archive-record-button';

export default async function VendorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = await getVendor(id);
  if (!vendor) notFound();

  const orders = await listVendorPurchaseOrders(id);

  return (
    <div className="space-y-4">
      <PageHeader
        title={vendor.display_name}
        description={vendor.legal_name}
        actions={
          <>
            <StatusBadge status={vendor.status} />
            <Link href={`/documents?related_table=vendors&related_id=${id}`} className="text-sm text-primary hover:underline">Documents</Link>
            <VendorFormDialog vendor={vendor} trigger={<button className="text-sm text-primary hover:underline">Edit</button>} />
            <ArchiveRecordButton table="vendors" recordId={id} archivedAt={vendor.archived_at} revalidate={['/vendors', `/vendors/${id}`]} label="vendor" />
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Contact</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Person">{vendor.contact_person ?? '—'}</Row>
            <Row label="Phone">{vendor.phone ?? '—'}</Row>
            <Row label="Email">{vendor.email ?? '—'}</Row>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Compliance</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="GSTIN">{vendor.gstin ?? '—'}</Row>
            <Row label="PAN">{vendor.pan ?? '—'}</Row>
            <Row label="Payment terms">{vendor.payment_terms_days} days</Row>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Supplies</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">{vendor.materials_services_supplied || '—'}</CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Purchase orders</CardTitle></CardHeader>
        <CardContent className="p-0">
          {orders.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No purchase orders raised with this vendor yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>PO number</TableHead><TableHead>Date</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((po) => (
                  <TableRow key={po.id}>
                    <TableCell>
                      <Link href={`/vendors/purchase-orders/${po.id}`} className="font-medium hover:underline">{po.po_number}</Link>
                    </TableCell>
                    <TableCell>{new Date(po.po_date).toLocaleDateString('en-IN')}</TableCell>
                    <TableCell><StatusBadge status={po.status} /></TableCell>
                    <TableCell className="text-right"><Currency amount={po.grand_total} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span>{children}</span>
    </div>
  );
}
