import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { PageHeader } from '@/components/page-header';
import { getLead, listLeadActivities } from '../queries';
import { LeadFormDialog } from '../lead-form-dialog';
import { ConvertToCustomerButton, MarkWonDialog, MarkLostDialog } from './lead-actions';
import { ActivityLog } from './activity-log';
import { QuotationFormDialog } from '@/app/(app)/quotations/quotation-form-dialog';

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lead = await getLead(id);
  if (!lead) notFound();

  const activities = await listLeadActivities(id);
  const closed = lead.stage === 'won' || lead.stage === 'lost';

  return (
    <div className="space-y-4">
      <PageHeader
        title={lead.company_name}
        description={lead.contact_person ?? undefined}
        actions={
          <>
            <StatusBadge status={lead.stage} />
            {!closed && (
              <>
                {!lead.converted_customer_id && <ConvertToCustomerButton lead={lead} />}
                {lead.converted_customer_id && (
                  <>
                    <Link href={`/customers/${lead.converted_customer_id}`} className="text-sm text-primary hover:underline">
                      View customer
                    </Link>
                    <QuotationFormDialog leadId={lead.id} defaultCustomerId={lead.converted_customer_id} />
                  </>
                )}
                <MarkWonDialog lead={lead} />
                <MarkLostDialog leadId={lead.id} />
              </>
            )}
            {closed && lead.converted_customer_id && (
              <Link href={`/customers/${lead.converted_customer_id}`} className="text-sm text-primary hover:underline">
                View customer
              </Link>
            )}
            <Link href={`/documents?related_table=leads&related_id=${id}`} className="text-sm text-primary hover:underline">Documents</Link>
            <LeadFormDialog lead={lead} trigger={<button className="text-sm text-primary hover:underline">Edit</button>} />
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Contact</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Phone">{lead.phone ?? '—'}</Row>
            <Row label="Email">{lead.email ?? '—'}</Row>
            <Row label="Location">{[lead.city, lead.state].filter(Boolean).join(', ') || '—'}</Row>
            <Row label="Source">{lead.source ?? '—'}</Row>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Opportunity</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Service">{lead.service_required?.replace('_', ' ') ?? '—'}</Row>
            <Row label="Estimated value">{lead.estimated_value ? <Currency amount={lead.estimated_value} /> : '—'}</Row>
            <Row label="Expected start">{lead.expected_start_date ? new Date(lead.expected_start_date).toLocaleDateString('en-IN') : '—'}</Row>
            <Row label="Owner">{lead.assignee_name ?? 'Unassigned'}</Row>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Pipeline</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Stage"><StatusBadge status={lead.stage} /></Row>
            <Row label="Next follow-up">{lead.next_follow_up_date ? new Date(lead.next_follow_up_date).toLocaleDateString('en-IN') : '—'}</Row>
            {lead.stage === 'lost' && lead.lost_reason && <Row label="Lost reason">{lead.lost_reason}</Row>}
          </CardContent>
        </Card>
      </div>

      {lead.notes && (
        <Card>
          <CardHeader><CardTitle>Notes</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground whitespace-pre-wrap">{lead.notes}</CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="pt-4">
          <ActivityLog leadId={id} activities={activities} />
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
