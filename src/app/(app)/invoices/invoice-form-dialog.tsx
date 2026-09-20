'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/components/ui/use-toast';
import { createInvoice, getInvoiceFormDefaults } from './actions';
import { getCustomerOptions } from '@/app/(app)/customers/actions';
import { getCustomerProjectsForDocument } from '@/app/(app)/quotations/actions';
import { formatINR } from '@/lib/calculations/currency';
import { computeLineItemTotals, determineTaxType, type TaxType } from '@/lib/calculations/gst';
import { Plus, Trash2, AlertTriangle } from 'lucide-react';

interface LineDraft {
  description: string;
  hsn_sac: string;
  quantity: string;
  unit: string;
  rate: string;
  discount_percent: string;
  gst_rate: string;
}

const BLANK_LINE: LineDraft = { description: '', hsn_sac: '', quantity: '1', unit: 'nos', rate: '0', discount_percent: '0', gst_rate: '18' };

/** Standalone invoice creation — a quotation already converts through its own flow (fn_convert_quotation_to_invoice); this dialog is for a project billed without one, or an ad-hoc invoice. */
export function InvoiceFormDialog({ defaultCustomerId, defaultProjectId }: { defaultCustomerId?: string; defaultProjectId?: string } = {}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [customers, setCustomers] = useState<{ id: string; display_name: string }[]>([]);
  const [projects, setProjects] = useState<{ id: string; project_name: string; project_code: string; place_of_supply_state: string; gst_rate: number }[]>([]);
  const [companyState, setCompanyState] = useState('');

  const [customerId, setCustomerId] = useState(defaultCustomerId ?? '');
  const [projectId, setProjectId] = useState(defaultProjectId ?? '');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [workOrderRef, setWorkOrderRef] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [overrideTaxType, setOverrideTaxType] = useState(false);
  const [taxTypeChoice, setTaxTypeChoice] = useState<TaxType>('intra_state');
  const [overrideReason, setOverrideReason] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([{ ...BLANK_LINE }]);

  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    getCustomerOptions().then((list) => {
      setCustomers(list);
      const c = list.find((x) => x.id === customerId);
      if (c) setPlaceOfSupply((c as any).billing_state ?? '');
    });
    getInvoiceFormDefaults().then((o) => setCompanyState(o.companyState));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const [projectsLoadedForCustomer, setProjectsLoadedForCustomer] = useState<string | null>(null);
  useEffect(() => {
    if (customerId) getCustomerProjectsForDocument(customerId).then(setProjects);
    else setProjects([]);
    if (projectsLoadedForCustomer !== null && projectsLoadedForCustomer !== customerId) setProjectId('');
    setProjectsLoadedForCustomer(customerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  // Place of supply defaults from the selected project, falling back to
  // the customer's billing state — same rule fn_convert_quotation_to_invoice
  // uses — but only while the field hasn't been hand-edited independently
  // of a project pick, so picking a project always refreshes it.
  useEffect(() => {
    const project = projects.find((p) => p.id === projectId);
    if (project) setPlaceOfSupply(project.place_of_supply_state);
  }, [projectId, projects]);

  const autoTaxType = determineTaxType(companyState, placeOfSupply);
  const effectiveTaxType = overrideTaxType ? taxTypeChoice : autoTaxType;

  function updateLine(i: number, patch: Partial<LineDraft>) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  function addLine() {
    setLines((prev) => [...prev, { ...BLANK_LINE }]);
  }
  function removeLine(i: number) {
    setLines((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev));
  }

  const computed = lines.map((l) =>
    computeLineItemTotals({
      quantity: Number(l.quantity) || 0,
      rate: Number(l.rate) || 0,
      discountPercent: Number(l.discount_percent) || 0,
      gstRate: Number(l.gst_rate) || 0,
    })
  );
  const subtotal = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.rate) || 0), 0);
  const taxableValue = computed.reduce((s, c) => s + c.taxableValue, 0);
  const gstTotal = computed.reduce((s, c) => s + c.gstAmount, 0);
  const grandTotal = computed.reduce((s, c) => s + c.total, 0);

  const valid =
    customerId &&
    invoiceDate &&
    placeOfSupply.trim() &&
    lines.every((l) => l.description && Number(l.quantity) > 0 && Number(l.rate) >= 0) &&
    (!overrideTaxType || overrideReason.trim());

  function submit() {
    startTransition(async () => {
      const result = await createInvoice({
        customer_id: customerId,
        project_id: projectId || null,
        invoice_date: invoiceDate,
        due_date: dueDate || null,
        work_order_reference: workOrderRef || null,
        place_of_supply_state: placeOfSupply,
        tax_type_override: overrideTaxType ? taxTypeChoice : null,
        tax_override_reason: overrideTaxType ? overrideReason : null,
        notes: notes || null,
        items: lines.map((l) => ({
          description: l.description,
          hsn_sac: l.hsn_sac || null,
          quantity: Number(l.quantity),
          unit: l.unit,
          rate: Number(l.rate),
          discount_percent: Number(l.discount_percent),
          gst_rate: Number(l.gst_rate),
        })),
      });
      if (result.success) {
        toast({ title: 'Invoice created as draft' });
        setOpen(false);
        setLines([{ ...BLANK_LINE }]);
        setNotes(''); setWorkOrderRef(''); setOverrideTaxType(false); setOverrideReason('');
        router.push(`/invoices/${result.data.id}`);
        router.refresh();
      } else {
        toast({ title: 'Could not create invoice', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> New invoice</Button>
      </DialogTrigger>
      <DialogContent size="xl">
        <DialogHeader><DialogTitle>New invoice</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Label>Customer</Label>
              <Select
                value={customerId}
                onValueChange={(v) => {
                  setCustomerId(v);
                  const c = customers.find((x) => x.id === v) as any;
                  if (c?.billing_state) setPlaceOfSupply(c.billing_state);
                }}
              >
                <SelectTrigger><SelectValue placeholder="Select customer" /></SelectTrigger>
                <SelectContent>{customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.display_name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label>Project (optional)</Label>
              <Select value={projectId} onValueChange={setProjectId} disabled={!customerId}>
                <SelectTrigger><SelectValue placeholder="Not project-specific" /></SelectTrigger>
                <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Invoice date</Label><Input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} /></div>
            <div><Label>Due date</Label><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div>
            <div className="sm:col-span-2"><Label>Work order reference</Label><Input value={workOrderRef} onChange={(e) => setWorkOrderRef(e.target.value)} /></div>
          </div>

          <div className="rounded-md border p-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label>Place of supply (state)</Label>
                <Input value={placeOfSupply} onChange={(e) => setPlaceOfSupply(e.target.value)} />
              </div>
              <div>
                <Label>GST type</Label>
                <p className="mt-1.5 text-sm">
                  {effectiveTaxType === 'intra_state' ? 'CGST + SGST (same state)' : effectiveTaxType === 'inter_state' ? 'IGST (different state)' : 'Exempt'}
                  {!overrideTaxType && <span className="ml-1 text-xs text-muted-foreground">(auto)</span>}
                </p>
              </div>
              <div className="flex items-end justify-between gap-2">
                <Label className="mb-0">Override</Label>
                <Switch checked={overrideTaxType} onCheckedChange={setOverrideTaxType} />
              </div>
            </div>
            {overrideTaxType && (
              <div className="mt-3 space-y-2">
                <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-warning-foreground">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                  Only override the automatically determined GST type if the company's usual state-comparison rule doesn't apply to this specific supply — a reason is required and stored on the invoice.
                </div>
                <Select value={taxTypeChoice} onValueChange={(v) => setTaxTypeChoice(v as TaxType)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="intra_state">CGST + SGST (intra-state)</SelectItem>
                    <SelectItem value="inter_state">IGST (inter-state)</SelectItem>
                    <SelectItem value="exempt">Exempt</SelectItem>
                  </SelectContent>
                </Select>
                <Textarea placeholder="Reason for override" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label className="text-sm font-semibold">Line items</Label>
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={addLine}><Plus className="h-3.5 w-3.5" /> Add line</Button>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-24">HSN/SAC</TableHead>
                  <TableHead className="w-20">Qty</TableHead>
                  <TableHead className="w-20">Unit</TableHead>
                  <TableHead className="w-24">Rate</TableHead>
                  <TableHead className="w-20">Disc %</TableHead>
                  <TableHead className="w-20">GST %</TableHead>
                  <TableHead className="w-28 text-right">Total</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l, i) => (
                  <TableRow key={i}>
                    <TableCell><Input value={l.description} onChange={(e) => updateLine(i, { description: e.target.value })} /></TableCell>
                    <TableCell><Input value={l.hsn_sac} onChange={(e) => updateLine(i, { hsn_sac: e.target.value })} /></TableCell>
                    <TableCell><Input type="number" value={l.quantity} onChange={(e) => updateLine(i, { quantity: e.target.value })} /></TableCell>
                    <TableCell><Input value={l.unit} onChange={(e) => updateLine(i, { unit: e.target.value })} /></TableCell>
                    <TableCell><Input type="number" value={l.rate} onChange={(e) => updateLine(i, { rate: e.target.value })} /></TableCell>
                    <TableCell><Input type="number" value={l.discount_percent} onChange={(e) => updateLine(i, { discount_percent: e.target.value })} /></TableCell>
                    <TableCell><Input type="number" value={l.gst_rate} onChange={(e) => updateLine(i, { gst_rate: e.target.value })} /></TableCell>
                    <TableCell className="text-right text-sm">{formatINR(computed[i]?.total ?? 0)}</TableCell>
                    <TableCell>
                      <Button type="button" size="icon" variant="ghost" disabled={lines.length === 1} onClick={() => removeLine(i)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="mt-2 flex justify-end">
              <div className="w-56 space-y-1 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{formatINR(subtotal)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Taxable value</span><span>{formatINR(taxableValue)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">GST ({effectiveTaxType === 'inter_state' ? 'IGST' : 'CGST+SGST'})</span><span>{formatINR(gstTotal)}</span></div>
                <div className="flex justify-between font-semibold"><span>Grand total</span><span>{formatINR(grandTotal)}</span></div>
              </div>
            </div>
          </div>

          <div><Label>Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending || !valid} onClick={submit}>{pending ? 'Saving…' : 'Create draft invoice'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
