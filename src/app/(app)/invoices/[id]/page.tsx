import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { PageHeader } from '@/components/page-header';
import { getInvoice, listInvoiceItems, listCreditNotesForInvoice } from '../queries';
import { IssueInvoiceButton, CancelInvoiceDialog, ArchiveInvoiceButton } from './invoice-actions';
import { CreditNoteFormDialog } from '../credit-notes/credit-note-form-dialog';

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const invoice = await getInvoice(id);
  if (!invoice) notFound();

  const [items, creditNotes] = await Promise.all([listInvoiceItems(id), listCreditNotesForInvoice(id)]);
  const isDraft = invoice.status === 'draft';
  const canCancel = ['issued', 'partially_paid', 'overdue'].includes(invoice.status);
  const canCredit = !['draft', 'cancelled'].includes(invoice.status);

  return (
    <div className="space-y-4">
      <PageHeader
        title={invoice.invoice_number}
        description={invoice.customer_name}
        actions={
          <>
            <StatusBadge status={invoice.status} />
            <a href={`/api/pdf/invoices/${id}`} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">PDF</a>
            {isDraft && <IssueInvoiceButton id={id} />}
            {canCancel && <CancelInvoiceDialog id={id} />}
            {isDraft && <ArchiveInvoiceButton id={id} />}
            <Link href={`/documents?related_table=invoices&related_id=${id}`} className="text-sm text-primary hover:underline">Documents</Link>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Billing</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Customer">
              <Link href={`/customers/${invoice.customer_id}`} className="hover:underline">{invoice.customer_name}</Link>
            </Row>
            {invoice.project_name && (
              <Row label="Project">
                <Link href={`/projects/${invoice.project_id}`} className="hover:underline">{invoice.project_name} ({invoice.project_code})</Link>
              </Row>
            )}
            <Row label="Invoice date">{new Date(invoice.invoice_date).toLocaleDateString('en-IN')}</Row>
            <Row label="Due date">{invoice.due_date ? new Date(invoice.due_date).toLocaleDateString('en-IN') : '—'}</Row>
            {invoice.work_order_reference && <Row label="Work order">{invoice.work_order_reference}</Row>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>GST</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Place of supply">{invoice.place_of_supply_state}</Row>
            <Row label="GST type">{invoice.tax_type === 'intra_state' ? 'CGST + SGST' : invoice.tax_type === 'inter_state' ? 'IGST' : 'Exempt'}</Row>
            {invoice.tax_type === 'intra_state' ? (
              <>
                <Row label="CGST"><Currency amount={invoice.cgst_amount} /></Row>
                <Row label="SGST"><Currency amount={invoice.sgst_amount} /></Row>
              </>
            ) : (
              <Row label="IGST"><Currency amount={invoice.igst_amount} /></Row>
            )}
            {invoice.tax_override_reason && (
              <p className="text-xs text-muted-foreground">Tax type manually overridden: {invoice.tax_override_reason}</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Totals</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Taxable value"><Currency amount={invoice.taxable_value} /></Row>
            <Row label="Tax total"><Currency amount={invoice.tax_total} /></Row>
            <Row label="Grand total"><Currency amount={invoice.grand_total} className="font-semibold" /></Row>
            <Row label="Amount paid"><Currency amount={invoice.amount_paid} /></Row>
            <Row label="Advance applied"><Currency amount={invoice.advance_applied} /></Row>
            {invoice.credit_applied > 0 && <Row label="Credit applied"><Currency amount={invoice.credit_applied} /></Row>}
            <Row label="Balance due"><Currency amount={invoice.balance_due} colorize className="font-semibold" /></Row>
          </CardContent>
        </Card>
      </div>

      {invoice.status === 'cancelled' && invoice.cancelled_reason && (
        <Card className="border-destructive/40">
          <CardContent className="pt-4 text-sm text-destructive">Cancelled: {invoice.cancelled_reason}</CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Line items</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>#</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">GST %</TableHead>
                <TableHead className="text-right">CGST</TableHead>
                <TableHead className="text-right">SGST</TableHead>
                <TableHead className="text-right">IGST</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{item.sr_no}</TableCell>
                  <TableCell>
                    <div>{item.description}</div>
                    {item.hsn_sac && <div className="text-xs text-muted-foreground">HSN/SAC {item.hsn_sac}</div>}
                  </TableCell>
                  <TableCell className="text-right">{item.quantity} {item.unit}</TableCell>
                  <TableCell className="text-right"><Currency amount={item.rate} /></TableCell>
                  <TableCell className="text-right">{item.gst_rate}%</TableCell>
                  <TableCell className="text-right"><Currency amount={item.cgst_amount} /></TableCell>
                  <TableCell className="text-right"><Currency amount={item.sgst_amount} /></TableCell>
                  <TableCell className="text-right"><Currency amount={item.igst_amount} /></TableCell>
                  <TableCell className="text-right"><Currency amount={item.total} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {canCredit && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Credit notes against this invoice</CardTitle>
            <CreditNoteFormDialog invoiceId={id} invoiceNumber={invoice.invoice_number} />
          </CardHeader>
          <CardContent className="p-0">
            {creditNotes.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted-foreground">No credit notes raised against this invoice yet.</p>
            ) : (
              <div className="divide-y">
                {creditNotes.map((cn) => (
                  <Link key={cn.id} href={`/invoices/credit-notes/${cn.id}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-accent">
                    <div>
                      <span className="font-medium">{cn.credit_note_number}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{new Date(cn.credit_note_date).toLocaleDateString('en-IN')}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <Currency amount={cn.grand_total} />
                      <StatusBadge status={cn.status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {invoice.notes && (
        <Card>
          <CardContent className="pt-4 text-sm text-muted-foreground whitespace-pre-wrap">{invoice.notes}</CardContent>
        </Card>
      )}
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
