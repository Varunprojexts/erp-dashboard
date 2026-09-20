import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { PageHeader } from '@/components/page-header';
import { getCreditNote, listCreditNoteItems } from '../queries';
import { IssueCreditNoteButton, CancelCreditNoteDialog } from './credit-note-actions';

export default async function CreditNoteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const creditNote = await getCreditNote(id);
  if (!creditNote) notFound();

  const items = await listCreditNoteItems(id);
  const isDraft = creditNote.status === 'draft';
  const isIssued = creditNote.status === 'issued';

  return (
    <div className="space-y-4">
      <PageHeader
        title={creditNote.credit_note_number}
        description={creditNote.customer_name}
        actions={
          <>
            <StatusBadge status={creditNote.status} />
            {isDraft && <IssueCreditNoteButton id={id} invoiceId={creditNote.invoice_id} />}
            {isIssued && <CancelCreditNoteDialog id={id} invoiceId={creditNote.invoice_id} />}
            <Link href={`/invoices/${creditNote.invoice_id}`} className="text-sm text-primary hover:underline">View invoice</Link>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Customer">
              <Link href={`/customers/${creditNote.customer_id}`} className="hover:underline">{creditNote.customer_name}</Link>
            </Row>
            <Row label="Against invoice">
              <Link href={`/invoices/${creditNote.invoice_id}`} className="hover:underline">{creditNote.invoice_number}</Link>
            </Row>
            <Row label="Date">{new Date(creditNote.credit_note_date).toLocaleDateString('en-IN')}</Row>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Reason</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground whitespace-pre-wrap">{creditNote.reason}</CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Line items</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">GST %</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div>{item.description}</div>
                    {item.hsn_sac && <div className="text-xs text-muted-foreground">HSN/SAC {item.hsn_sac}</div>}
                  </TableCell>
                  <TableCell className="text-right">{item.quantity}</TableCell>
                  <TableCell className="text-right"><Currency amount={item.rate} /></TableCell>
                  <TableCell className="text-right">{item.gst_rate}%</TableCell>
                  <TableCell className="text-right"><Currency amount={item.total} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex justify-end border-t p-4">
            <div className="w-56 space-y-1 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Taxable value</span><span><Currency amount={creditNote.taxable_value} /></span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">GST</span><span><Currency amount={creditNote.tax_total} /></span></div>
              <div className="flex justify-between font-semibold"><span>Credit total</span><span><Currency amount={creditNote.grand_total} /></span></div>
            </div>
          </div>
        </CardContent>
      </Card>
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
