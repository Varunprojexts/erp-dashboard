'use client';

import Link from 'next/link';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { formatPercent } from '@/lib/calculations/currency';
import { AssignWorkerDialog } from './assign-worker-dialog';
import { ReleaseAssignmentButton } from './release-assignment-button';
import { TransferAssignmentButton } from './transfer-assignment-button';
import { BulkReleaseButton } from './bulk-release-button';
import { AllocateFundingDialog } from './allocate-funding-dialog';
import { QuotationFormDialog } from '@/app/(app)/quotations/quotation-form-dialog';
import { InvoiceFormDialog } from '@/app/(app)/invoices/invoice-form-dialog';
import type { Project, ProjectAssignment, ProjectFinancials, Expense, ProjectMilestone, InventoryMovement } from '@/lib/types/database';

interface Props {
  project: Project;
  financials: ProjectFinancials | null;
  assignments: (ProjectAssignment & { employee_name: string; employee_code: string })[];
  expenses: (Expense & { category_name: string })[];
  milestones: ProjectMilestone[];
  quotations: { id: string; quotation_number: string; status: string; grand_total: number; quotation_date: string }[];
  invoices: { id: string; invoice_number: string; status: string; grand_total: number; balance_due: number; invoice_date: string }[];
  inventoryMovements: (InventoryMovement & { item_name: string; item_code: string; item_unit: string })[];
}

export function ProjectWorkspaceTabs({ project, financials, assignments, expenses, milestones, quotations, invoices, inventoryMovements }: Props) {
  const f = financials;
  const activeAssignments = assignments.filter((a) => a.status === 'active');
  const pastAssignments = assignments.filter((a) => a.status !== 'active');

  return (
    <Tabs defaultValue="overview">
      <TabsList className="flex-wrap">
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="workers">Workers ({activeAssignments.length})</TabsTrigger>
        <TabsTrigger value="progress">Work Progress</TabsTrigger>
        <TabsTrigger value="finance">Budget &amp; Finance</TabsTrigger>
        <TabsTrigger value="expenses">Expenses</TabsTrigger>
        <TabsTrigger value="tools">Tools &amp; Materials</TabsTrigger>
        <TabsTrigger value="commercial">Quotations &amp; Invoices</TabsTrigger>
        <TabsTrigger value="documents">Documents</TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Contract</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Type"><span className="capitalize">{project.project_type.replace('_', ' ')}</span></Row>
            <Row label="Billing method"><span className="capitalize">{project.billing_method}</span></Row>
            <Row label="Contract value"><Currency amount={project.contract_value_excl_gst} /></Row>
            <Row label="GST rate">{project.gst_rate}%</Row>
            <Row label="Payment terms">{project.payment_terms ?? '—'}</Row>
            <Row label="Retention">{project.retention_percent}%</Row>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Site &amp; schedule</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Site">{[project.site_address, project.site_city, project.site_state].filter(Boolean).join(', ') || '—'}</Row>
            <Row label="Place of supply">{project.place_of_supply_state}</Row>
            <Row label="Start date">{project.start_date ? new Date(project.start_date).toLocaleDateString('en-IN') : '—'}</Row>
            <Row label="Planned end">{project.planned_end_date ? new Date(project.planned_end_date).toLocaleDateString('en-IN') : '—'}</Row>
            <Row label="Progress">{project.progress_percent}%</Row>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Quick financial snapshot</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Invoiced revenue"><Currency amount={f?.invoiced_revenue_excl_gst ?? 0} /></Row>
            <Row label="Collected"><Currency amount={f?.amount_collected ?? 0} /></Row>
            <Row label="Actual cost to date"><Currency amount={f?.actual_cost_to_date ?? 0} /></Row>
            <Row label="Current billed margin"><Currency amount={f?.current_billed_margin ?? 0} colorize /></Row>
          </CardContent>
        </Card>
        {project.scope_of_work && (
          <Card className="lg:col-span-3">
            <CardHeader><CardTitle>Scope of work</CardTitle></CardHeader>
            <CardContent><p className="whitespace-pre-wrap text-sm">{project.scope_of_work}</p></CardContent>
          </Card>
        )}
      </TabsContent>

      <TabsContent value="workers" className="space-y-4">
        <div className="flex justify-end gap-2">
          <BulkReleaseButton projectId={project.id} activeCount={activeAssignments.length} />
          <AssignWorkerDialog projectId={project.id} />
        </div>
        <Card>
          <CardHeader><CardTitle>Currently assigned ({activeAssignments.length})</CardTitle></CardHeader>
          <CardContent className="p-0">
            {activeAssignments.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted-foreground">No one currently assigned.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead><TableHead>Trade</TableHead><TableHead>Since</TableHead><TableHead>Shift</TableHead><TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeAssignments.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>
                        <Link href={`/employees/${a.employee_id}`} className="font-medium hover:underline">{a.employee_name}</Link>
                        <div className="text-xs text-muted-foreground">{a.employee_code}</div>
                      </TableCell>
                      <TableCell>{a.trade_at_assignment}</TableCell>
                      <TableCell>{new Date(a.start_date).toLocaleDateString('en-IN')}</TableCell>
                      <TableCell>{a.shift ?? '—'}</TableCell>
                      <TableCell className="flex justify-end gap-2 text-right">
                        <TransferAssignmentButton assignmentId={a.id} projectId={project.id} />
                        <ReleaseAssignmentButton assignmentId={a.id} projectId={project.id} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        {pastAssignments.length > 0 && (
          <Card>
            <CardHeader><CardTitle>History</CardTitle></CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Employee</TableHead><TableHead>Period</TableHead><TableHead>Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {pastAssignments.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>{a.employee_name}</TableCell>
                      <TableCell>
                        {new Date(a.start_date).toLocaleDateString('en-IN')} – {a.end_date ? new Date(a.end_date).toLocaleDateString('en-IN') : '—'}
                      </TableCell>
                      <TableCell><StatusBadge status={a.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </TabsContent>

      <TabsContent value="progress">
        <Card>
          <CardHeader><CardTitle>Milestones</CardTitle></CardHeader>
          <CardContent className="p-0">
            {milestones.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted-foreground">No milestones recorded. Attendance-driven progress is tracked in the Attendance module.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Milestone</TableHead><TableHead>Planned</TableHead><TableHead>Actual</TableHead><TableHead>Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {milestones.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell>{m.title}</TableCell>
                      <TableCell>{m.planned_date ? new Date(m.planned_date).toLocaleDateString('en-IN') : '—'}</TableCell>
                      <TableCell>{m.actual_date ? new Date(m.actual_date).toLocaleDateString('en-IN') : '—'}</TableCell>
                      <TableCell><StatusBadge status={m.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <p className="mt-3 text-sm text-muted-foreground">
          Full attendance history for this project is in <Link href={`/attendance?project=${project.id}`} className="text-primary hover:underline">Attendance</Link>.
        </p>
      </TabsContent>

      <TabsContent value="finance" className="space-y-4">
        <div className="flex items-center justify-end">
          <AllocateFundingDialog projectId={project.id} />
        </div>
        {!f ? (
          <p className="text-sm text-muted-foreground">No financial data yet.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Contract &amp; budget</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <Row label="Contract value (incl. GST)"><Currency amount={f.contract_value_incl_gst} /></Row>
                <Row label="Planned budget"><Currency amount={f.planned_budget} /></Row>
                <Row label="Company allocation"><Currency amount={f.company_allocation} /></Row>
                <Row label="Customer advances received"><Currency amount={f.customer_advances_received} /></Row>
                <Row label="Advances balance (unapplied)"><Currency amount={f.customer_advances_balance} /></Row>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Billing &amp; collections</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <Row label="Invoiced revenue (excl. GST)"><Currency amount={f.invoiced_revenue_excl_gst} /></Row>
                <Row label="Amount collected"><Currency amount={f.amount_collected} /></Row>
                <Row label="Outstanding receivables"><Currency amount={f.outstanding_receivables} /></Row>
                <Row label="Overdue"><Currency amount={f.overdue_amount} colorize /></Row>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Cost breakdown (actual to date)</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <Row label="Labour cost"><Currency amount={f.labour_cost} /></Row>
                <Row label="Project expenses"><Currency amount={f.project_expenses} /></Row>
                <Row label="Consumed materials"><Currency amount={f.consumed_materials_cost} /></Row>
                <Row label="Allocated tools cost"><Currency amount={f.allocated_tools_cost} /></Row>
                <Row label="Vendor/subcontractor cost"><Currency amount={f.vendor_subcontractor_cost} /></Row>
                <Row label="Total actual cost"><Currency amount={f.actual_cost_to_date} className="font-semibold" /></Row>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Margin &amp; forecast</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <Row label="Current billed margin"><Currency amount={f.current_billed_margin} colorize /></Row>
                <Row label="Committed unpaid cost"><Currency amount={f.committed_unpaid_cost} /></Row>
                <Row label="Estimated remaining cost"><Currency amount={f.estimated_remaining_cost} /></Row>
                <Row label="Forecast final cost"><Currency amount={f.forecast_final_cost} /></Row>
                <Row label="Forecast margin"><Currency amount={f.forecast_margin} colorize /></Row>
                {f.contract_value_excl_gst > 0 && (
                  <Row label="Forecast margin %">{formatPercent((f.forecast_margin / f.contract_value_excl_gst) * 100)}</Row>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </TabsContent>

      <TabsContent value="expenses">
        <div className="mb-3 flex justify-end">
          <Link href={`/finance/expenses?project=${project.id}&new=1`} className="text-sm text-primary hover:underline">Add expense →</Link>
        </div>
        <Card>
          <CardContent className="p-0">
            {expenses.length === 0 ? (
              <p className="px-4 py-4 text-sm text-muted-foreground">No expenses logged against this project yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Date</TableHead><TableHead>Category</TableHead><TableHead>Description</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Amount</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {expenses.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell>{new Date(e.expense_date).toLocaleDateString('en-IN')}</TableCell>
                      <TableCell>{e.category_name}</TableCell>
                      <TableCell className="max-w-xs truncate">{e.description ?? '—'}</TableCell>
                      <TableCell><StatusBadge status={e.status} /></TableCell>
                      <TableCell className="text-right"><Currency amount={e.amount} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="tools">
        <div className="mb-3 flex justify-end">
          <Link href="/inventory" className="text-sm text-primary hover:underline">Manage inventory →</Link>
        </div>
        <Card>
          <CardContent className="p-0">
            {inventoryMovements.length === 0 ? (
              <p className="px-4 py-4 text-sm text-muted-foreground">No tools or materials issued or consumed on this project yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead><TableHead>Item</TableHead><TableHead>Movement</TableHead>
                    <TableHead className="text-right">Quantity</TableHead><TableHead className="text-right">Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inventoryMovements.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell>{new Date(m.movement_date).toLocaleDateString('en-IN')}</TableCell>
                      <TableCell>
                        <span className="font-medium">{m.item_name}</span>
                        <span className="ml-1 text-xs text-muted-foreground">{m.item_code}</span>
                      </TableCell>
                      <TableCell><StatusBadge status={m.movement_type} /></TableCell>
                      <TableCell className="text-right">{m.quantity} {m.item_unit}</TableCell>
                      <TableCell className="text-right">{m.total_cost != null ? <Currency amount={m.total_cost} /> : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <p className="mt-3 text-sm text-muted-foreground">
          Consumed materials and allocated tool costs here roll up into this project&apos;s <span className="font-medium">Budget &amp; Finance</span> tab automatically.
        </p>
      </TabsContent>

      <TabsContent value="commercial" className="space-y-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Quotations</CardTitle>
            <QuotationFormDialog defaultCustomerId={project.customer_id} defaultProjectId={project.id} />
          </CardHeader>
          <CardContent className="p-0">
            {quotations.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted-foreground">No quotations for this project.</p>
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Number</TableHead><TableHead>Date</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
                <TableBody>
                  {quotations.map((q) => (
                    <TableRow key={q.id} className="cursor-pointer" onClick={() => (window.location.href = `/quotations/${q.id}`)}>
                      <TableCell className="font-medium">{q.quotation_number}</TableCell>
                      <TableCell>{new Date(q.quotation_date).toLocaleDateString('en-IN')}</TableCell>
                      <TableCell><StatusBadge status={q.status} /></TableCell>
                      <TableCell className="text-right"><Currency amount={q.grand_total} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Invoices</CardTitle>
            <InvoiceFormDialog defaultCustomerId={project.customer_id} defaultProjectId={project.id} />
          </CardHeader>
          <CardContent className="p-0">
            {invoices.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted-foreground">No invoices for this project.</p>
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Number</TableHead><TableHead>Date</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Balance</TableHead></TableRow></TableHeader>
                <TableBody>
                  {invoices.map((i) => (
                    <TableRow key={i.id} className="cursor-pointer" onClick={() => (window.location.href = `/invoices/${i.id}`)}>
                      <TableCell className="font-medium">{i.invoice_number}</TableCell>
                      <TableCell>{new Date(i.invoice_date).toLocaleDateString('en-IN')}</TableCell>
                      <TableCell><StatusBadge status={i.status} /></TableCell>
                      <TableCell className="text-right"><Currency amount={i.grand_total} /></TableCell>
                      <TableCell className="text-right"><Currency amount={i.balance_due} colorize /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="documents">
        <Card>
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            <p>
              Contracts, work orders, drawings and site photos for this project live in{' '}
              <Link href={`/documents?related_table=projects&related_id=${project.id}`} className="text-primary hover:underline">
                Documents
              </Link>
              , scoped to this project.
            </p>
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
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
