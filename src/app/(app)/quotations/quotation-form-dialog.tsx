'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/components/ui/use-toast';
import { createQuotation, updateQuotation, getQuotationFormOptions, getCustomerProjectsForDocument } from './actions';
import { getCustomerOptions } from '@/app/(app)/customers/actions';
import { formatINR } from '@/lib/calculations/currency';
import { computeLineItemTotals } from '@/lib/calculations/gst';
import { Plus, Trash2, Pencil } from 'lucide-react';
import type { Quotation, QuotationItem } from '@/lib/types/database';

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

function linesFromItems(items: QuotationItem[]): LineDraft[] {
  return items.map((it) => ({
    description: it.description,
    hsn_sac: it.hsn_sac ?? '',
    quantity: String(it.quantity),
    unit: it.unit,
    rate: String(it.rate),
    discount_percent: String(it.discount_percent),
    gst_rate: String(it.gst_rate),
  }));
}

/** Create mode by default; pass `quotation` + `items` to edit a draft in place (only a draft's own number is still a placeholder, so only a draft is safe to rewrite). */
export function QuotationFormDialog({
  leadId,
  defaultCustomerId,
  defaultProjectId,
  quotation,
  items,
}: { leadId?: string; defaultCustomerId?: string; defaultProjectId?: string; quotation?: Quotation; items?: QuotationItem[] } = {}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [customers, setCustomers] = useState<{ id: string; display_name: string }[]>([]);
  const [projects, setProjects] = useState<{ id: string; project_name: string; project_code: string }[]>([]);

  const [customerId, setCustomerId] = useState(quotation?.customer_id ?? defaultCustomerId ?? '');
  const [projectId, setProjectId] = useState(quotation?.project_id ?? defaultProjectId ?? '');
  const [quotationDate, setQuotationDate] = useState(quotation?.quotation_date ?? new Date().toISOString().slice(0, 10));
  const [validUntil, setValidUntil] = useState(quotation?.valid_until ?? '');
  const [scope, setScope] = useState(quotation?.scope ?? '');
  const [exclusions, setExclusions] = useState(quotation?.exclusions ?? '');
  const [paymentTerms, setPaymentTerms] = useState(quotation?.payment_terms ?? '');
  const [notes, setNotes] = useState(quotation?.notes ?? '');
  const [lines, setLines] = useState<LineDraft[]>(items && items.length ? linesFromItems(items) : [{ ...BLANK_LINE }]);

  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    getCustomerOptions().then(setCustomers);
    if (quotation) return; // editing a draft keeps its own saved validity/terms, not the org defaults
    getQuotationFormOptions().then((o) => {
      if (o.defaultValidityDays) {
        const d = new Date();
        d.setDate(d.getDate() + o.defaultValidityDays);
        setValidUntil(d.toISOString().slice(0, 10));
      }
      if (o.defaultPaymentTerms) setPaymentTerms(o.defaultPaymentTerms);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const [projectsLoadedForCustomer, setProjectsLoadedForCustomer] = useState<string | null>(null);
  useEffect(() => {
    if (customerId) {
      getCustomerProjectsForDocument(customerId).then(setProjects);
    } else {
      setProjects([]);
    }
    // Only clear the selected project on a customer *change* — not on the
    // first load when editing a draft that already has a project set.
    if (projectsLoadedForCustomer !== null && projectsLoadedForCustomer !== customerId) {
      setProjectId('');
    }
    setProjectsLoadedForCustomer(customerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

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

  const valid = customerId && quotationDate && lines.every((l) => l.description && Number(l.quantity) > 0 && Number(l.rate) >= 0);

  function submit() {
    const payload = {
      customer_id: customerId,
      project_id: projectId || null,
      lead_id: leadId || null,
      quotation_date: quotationDate,
      valid_until: validUntil || null,
      scope: scope || null,
      exclusions: exclusions || null,
      payment_terms: paymentTerms || null,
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
    };
    startTransition(async () => {
      // Split rather than sharing one `result` variable across both calls:
      // createQuotation returns { id }, updateQuotation returns nothing,
      // and a shared variable typed as the union of both loses the
      // connection between "which branch ran" and "which shape
      // result.data has".
      if (quotation) {
        const result = await updateQuotation(quotation.id, payload);
        if (result.success) {
          toast({ title: 'Quotation updated' });
          setOpen(false);
          router.refresh();
        } else {
          toast({ title: 'Could not update quotation', description: result.error, variant: 'destructive' });
        }
      } else {
        const result = await createQuotation(payload);
        if (result.success) {
          toast({ title: 'Quotation created as draft' });
          setOpen(false);
          setLines([{ ...BLANK_LINE }]);
          setScope(''); setExclusions(''); setNotes('');
          router.push(`/quotations/${result.data.id}`);
          router.refresh();
        } else {
          toast({ title: 'Could not create quotation', description: result.error, variant: 'destructive' });
        }
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {quotation ? (
          <Button size="sm" variant="outline" className="gap-1.5"><Pencil className="h-3.5 w-3.5" /> Edit</Button>
        ) : (
          <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> New quotation</Button>
        )}
      </DialogTrigger>
      <DialogContent size="xl">
        <DialogHeader><DialogTitle>{quotation ? `Edit ${quotation.quotation_number}` : 'New quotation'}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Label>Customer</Label>
              <Select value={customerId} onValueChange={setCustomerId}>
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
            <div><Label>Quotation date</Label><Input type="date" value={quotationDate} onChange={(e) => setQuotationDate(e.target.value)} /></div>
            <div><Label>Valid until</Label><Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} /></div>
            <div className="sm:col-span-2"><Label>Payment terms</Label><Input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} /></div>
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
                <div className="flex justify-between"><span className="text-muted-foreground">GST</span><span>{formatINR(gstTotal)}</span></div>
                <div className="flex justify-between font-semibold"><span>Grand total</span><span>{formatINR(grandTotal)}</span></div>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label>Scope of work</Label><Textarea value={scope} onChange={(e) => setScope(e.target.value)} /></div>
            <div><Label>Exclusions</Label><Textarea value={exclusions} onChange={(e) => setExclusions(e.target.value)} /></div>
          </div>
          <div><Label>Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending || !valid} onClick={submit}>{pending ? 'Saving…' : quotation ? 'Save changes' : 'Create draft quotation'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
