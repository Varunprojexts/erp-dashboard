import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { PageHeader } from '@/components/page-header';
import { getQuotation, listQuotationItems } from '../queries';
import { QuotationFormDialog } from '../quotation-form-dialog';
import { SendQuotationButton, QuotationStatusSelect, ConvertToInvoiceButton, ArchiveQuotationButton } from './quotation-actions';

export default async function QuotationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const quotation = await getQuotation(id);
  if (!quotation) notFound();

  const items = await listQuotationItems(id);
  const isDraft = quotation.status === 'draft';
  const isSentLike = ['sent', 'viewed'].includes(quotation.status);

  return (
    <div className="space-y-4">
      <PageHeader
        title={quotation.quotation_number}
        description={quotation.customer_name}
        actions={
          <>
            <StatusBadge status={quotation.status} />
            <a href={`/api/pdf/quotations/${id}`} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">PDF</a>
            {isDraft && <SendQuotationButton id={id} />}
            {isSentLike && <QuotationStatusSelect id={id} status={quotation.status} />}
            {quotation.status === 'accepted' && <ConvertToInvoiceButton id={id} />}
            {quotation.converted_invoice_id && (
              <Link href={`/invoices/${quotation.converted_invoice_id}`} className="text-sm text-primary hover:underline">
                View invoice
              </Link>
            )}
            {isDraft && <QuotationFormDialog quotation={quotation} items={items} />}
            {isDraft && <ArchiveQuotationButton id={id} />}
            <Link href={`/documents?related_table=quotations&related_id=${id}`} className="text-sm text-primary hover:underline">Documents</Link>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Customer</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Customer">
              <Link href={`/customers/${quotation.customer_id}`} className="hover:underline">{quotation.customer_name}</Link>
            </Row>
            {quotation.project_name && (
              <Row label="Project">
                <Link href={`/projects/${quotation.project_id}`} className="hover:underline">{quotation.project_name} ({quotation.project_code})</Link>
              </Row>
            )}
            <Row label="Date">{new Date(quotation.quotation_date).toLocaleDateString('en-IN')}</Row>
            <Row label="Valid until">{quotation.valid_until ? new Date(quotation.valid_until).toLocaleDateString('en-IN') : '—'}</Row>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Terms</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Payment terms">{quotation.payment_terms ?? '—'}</Row>
            {quotation.scope && <p className="text-muted-foreground">{quotation.scope}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Totals</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Subtotal"><Currency amount={quotation.subtotal} /></Row>
            <Row label="Discount"><Currency amount={quotation.discount_total} /></Row>
            <Row label="Taxable value"><Currency amount={quotation.taxable_value} /></Row>
            <Row label="GST"><Currency amount={quotation.tax_total} /></Row>
            <Row label="Grand total"><Currency amount={quotation.grand_total} className="font-semibold" /></Row>
          </CardContent>
        </Card>
      </div>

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
                  <TableCell className="text-right"><Currency amount={item.total} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {(quotation.exclusions || quotation.notes) && (
        <Card>
          <CardContent className="space-y-2 pt-4 text-sm">
            {quotation.exclusions && (
              <div><p className="font-medium">Exclusions</p><p className="text-muted-foreground">{quotation.exclusions}</p></div>
            )}
            {quotation.notes && (
              <div><p className="font-medium">Notes</p><p className="text-muted-foreground whitespace-pre-wrap">{quotation.notes}</p></div>
            )}
          </CardContent>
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
