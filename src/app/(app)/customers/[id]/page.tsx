import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { ArchiveRecordButton } from '@/components/archive-record-button';
import { CustomerFormDialog } from '../customer-form-dialog';
import { ContactFormDialog } from './contact-form-dialog';
import { QuotationFormDialog } from '@/app/(app)/quotations/quotation-form-dialog';
import { listQuotationsForCustomer } from '@/app/(app)/quotations/queries';
import { InvoiceFormDialog } from '@/app/(app)/invoices/invoice-form-dialog';
import { listInvoicesForCustomer } from '@/app/(app)/invoices/queries';
import { AdvanceFormDialog } from '@/app/(app)/invoices/advances/advance-form-dialog';
import { listAdvancesForCustomer } from '@/app/(app)/invoices/advances/queries';
import {
  getCustomer,
  listCustomerContacts,
  listCustomerProjects,
  getCustomerReceivables,
} from '../queries';
import type { CustomerReceivables } from '@/lib/types/database';

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const customer = await getCustomer(id);
  if (!customer) notFound();

  const [contacts, projects, receivables, quotations, invoices, advances] = await Promise.all([
    listCustomerContacts(id),
    listCustomerProjects(id),
    getCustomerReceivables(id),
    listQuotationsForCustomer(id),
    listInvoicesForCustomer(id),
    listAdvancesForCustomer(id),
  ]);
  const r = receivables as CustomerReceivables | null;

  return (
    <div className="space-y-4">
      <PageHeader
        title={customer.display_name}
        description={customer.legal_name}
        actions={
          <>
            <Link href={`/documents?related_table=customers&related_id=${id}`} className="text-sm text-primary hover:underline">Documents</Link>
            <CustomerFormDialog customer={customer} trigger={<button className="text-sm text-primary hover:underline">Edit</button>} />
            <ArchiveRecordButton table="customers" recordId={id} archivedAt={customer.archived_at} revalidate={['/customers', `/customers/${id}`]} label="customer" />
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Status"><StatusBadge status={customer.status} /></Row>
            <Row label="GSTIN">{customer.gstin ?? '—'}</Row>
            <Row label="PAN">{customer.pan ?? '—'}</Row>
            <Row label="Billing address">
              {[customer.billing_address_line1, customer.billing_city, customer.billing_state, customer.billing_pincode]
                .filter(Boolean)
                .join(', ') || '—'}
            </Row>
            <Row label="Payment terms">{customer.payment_terms_days} days</Row>
            <Row label="Credit period">{customer.credit_period_days} days</Row>
            <Row label="Opening balance"><Currency amount={customer.opening_balance} /></Row>
            {customer.notes && <Row label="Notes">{customer.notes}</Row>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Receivables</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Total outstanding"><Currency amount={r?.total_outstanding ?? 0} className="font-semibold" /></Row>
            <Row label="Not yet due"><Currency amount={r?.not_due ?? 0} /></Row>
            <Row label="Overdue 0–30d"><Currency amount={r?.overdue_0_30 ?? 0} colorize /></Row>
            <Row label="Overdue 31–60d"><Currency amount={r?.overdue_31_60 ?? 0} colorize /></Row>
            <Row label="Overdue 61–90d"><Currency amount={r?.overdue_61_90 ?? 0} colorize /></Row>
            <Row label="Overdue 90d+"><Currency amount={r?.overdue_90_plus ?? 0} colorize /></Row>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Contacts</CardTitle>
            <ContactFormDialog customerId={id} />
          </CardHeader>
          <CardContent className="space-y-3">
            {contacts.length === 0 && <p className="text-sm text-muted-foreground">No contacts yet.</p>}
            {contacts.map((c) => (
              <div key={c.id} className="rounded-md border p-2 text-sm">
                <div className="flex items-center gap-1.5 font-medium">
                  {c.name}
                  {c.is_primary && <Badge className="px-1.5 py-0 text-[10px]">Primary</Badge>}
                </div>
                {c.designation && <div className="text-xs text-muted-foreground">{c.designation}</div>}
                <div className="mt-1 flex flex-col text-xs text-muted-foreground">
                  {c.phone && <span>{c.phone}</span>}
                  {c.email && <span>{c.email}</span>}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Quotations</CardTitle>
          <QuotationFormDialog defaultCustomerId={id} />
        </CardHeader>
        <CardContent className="p-0">
          {quotations.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No quotations for this customer yet.</p>
          ) : (
            <div className="divide-y">
              {quotations.map((q) => (
                <Link key={q.id} href={`/quotations/${q.id}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-accent">
                  <div>
                    <span className="font-medium">{q.quotation_number}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{new Date(q.quotation_date).toLocaleDateString('en-IN')}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Currency amount={q.grand_total} />
                    <StatusBadge status={q.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Invoices</CardTitle>
          <InvoiceFormDialog defaultCustomerId={id} />
        </CardHeader>
        <CardContent className="p-0">
          {invoices.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No invoices for this customer yet.</p>
          ) : (
            <div className="divide-y">
              {invoices.map((inv) => (
                <Link key={inv.id} href={`/invoices/${inv.id}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-accent">
                  <div>
                    <span className="font-medium">{inv.invoice_number}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{new Date(inv.invoice_date).toLocaleDateString('en-IN')}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Currency amount={inv.grand_total} />
                    <Currency amount={inv.balance_due} colorize className="text-xs" />
                    <StatusBadge status={inv.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Advances</CardTitle>
          <AdvanceFormDialog defaultCustomerId={id} />
        </CardHeader>
        <CardContent className="p-0">
          {advances.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No advances recorded for this customer yet.</p>
          ) : (
            <div className="divide-y">
              {advances.map((a) => (
                <Link key={a.id} href={`/invoices/advances/${a.id}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-accent">
                  <span>{new Date(a.advance_date).toLocaleDateString('en-IN')}</span>
                  <div className="flex items-center gap-3">
                    <Currency amount={a.amount} /> advanced · <Currency amount={a.balance} /> balance
                    <StatusBadge status={a.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Projects</CardTitle></CardHeader>
        <CardContent className="p-0">
          {projects.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No projects for this customer yet.</p>
          ) : (
            <div className="divide-y">
              {projects.map((p) => (
                <Link key={p.id} href={`/projects/${p.id}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-accent">
                  <div>
                    <span className="font-medium">{p.project_name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{p.project_code}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Currency amount={p.contract_value_excl_gst} />
                    <StatusBadge status={p.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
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
