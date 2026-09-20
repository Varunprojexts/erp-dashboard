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
import { createCreditNote, getCreditNoteFormOptions, getInvoiceItemsForCreditNote } from './actions';
import { formatINR } from '@/lib/calculations/currency';
import { computeLineItemTotals } from '@/lib/calculations/gst';
import { Plus, Trash2, FileMinus } from 'lucide-react';

interface LineDraft {
  description: string;
  hsn_sac: string;
  quantity: string;
  rate: string;
  gst_rate: string;
}

const BLANK_LINE: LineDraft = { description: '', hsn_sac: '', quantity: '1', rate: '0', gst_rate: '18' };

/**
 * Pass `invoiceId` when raising a credit note against a known invoice (the
 * invoice's own detail page) — the picker is skipped. With no `invoiceId`,
 * shown from the credit-notes list page, the user first picks which issued
 * invoice this corrects. Either way, selecting/loading the invoice prefills
 * the line-item grid from that invoice's own items (fully editable — a
 * credit note commonly corrects only part of what was billed).
 */
export function CreditNoteFormDialog({ invoiceId, invoiceNumber }: { invoiceId?: string; invoiceNumber?: string } = {}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [invoices, setInvoices] = useState<{ id: string; invoice_number: string; customer_name: string; balance_due: number; status: string }[]>([]);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState(invoiceId ?? '');
  const [creditNoteDate, setCreditNoteDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([{ ...BLANK_LINE }]);
  const [loadedForInvoice, setLoadedForInvoice] = useState<string | null>(null);

  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    if (!invoiceId) getCreditNoteFormOptions().then((o) => setInvoices(o.invoices));
  }, [open, invoiceId]);

  // Prefill the grid from the selected invoice's own line items the first
  // time it's chosen (or on mount, when opened from an invoice's own page) —
  // never re-overwrite lines the user is already editing for that invoice.
  useEffect(() => {
    if (!open || !selectedInvoiceId || loadedForInvoice === selectedInvoiceId) return;
    getInvoiceItemsForCreditNote(selectedInvoiceId).then(({ items }) => {
      setLines(
        items.length
          ? items.map((it) => ({
              description: it.description,
              hsn_sac: it.hsn_sac ?? '',
              quantity: String(it.quantity),
              rate: String(it.rate),
              gst_rate: String(it.gst_rate),
            }))
          : [{ ...BLANK_LINE }]
      );
      setLoadedForInvoice(selectedInvoiceId);
    });
  }, [open, selectedInvoiceId, loadedForInvoice]);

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
    computeLineItemTotals({ quantity: Number(l.quantity) || 0, rate: Number(l.rate) || 0, gstRate: Number(l.gst_rate) || 0 })
  );
  const taxableValue = computed.reduce((s, c) => s + c.taxableValue, 0);
  const gstTotal = computed.reduce((s, c) => s + c.gstAmount, 0);
  const grandTotal = computed.reduce((s, c) => s + c.total, 0);

  const valid =
    selectedInvoiceId &&
    creditNoteDate &&
    reason.trim().length >= 3 &&
    lines.every((l) => l.description && Number(l.quantity) > 0 && Number(l.rate) >= 0);

  function submit() {
    startTransition(async () => {
      const result = await createCreditNote({
        invoice_id: selectedInvoiceId,
        credit_note_date: creditNoteDate,
        reason,
        items: lines.map((l) => ({
          description: l.description,
          hsn_sac: l.hsn_sac || null,
          quantity: Number(l.quantity),
          rate: Number(l.rate),
          gst_rate: Number(l.gst_rate),
        })),
      });
      if (result.success) {
        toast({ title: 'Credit note created as draft' });
        setOpen(false);
        router.push(`/invoices/credit-notes/${result.data.id}`);
        router.refresh();
      } else {
        toast({ title: 'Could not create credit note', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5">
          <FileMinus className="h-3.5 w-3.5" /> New credit note
        </Button>
      </DialogTrigger>
      <DialogContent size="xl">
        <DialogHeader><DialogTitle>New credit note</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label>Invoice being credited</Label>
              {invoiceId ? (
                <Input value={invoiceNumber ?? invoiceId} disabled />
              ) : (
                <Select value={selectedInvoiceId} onValueChange={setSelectedInvoiceId}>
                  <SelectTrigger><SelectValue placeholder="Select an issued invoice" /></SelectTrigger>
                  <SelectContent>
                    {invoices.map((inv) => (
                      <SelectItem key={inv.id} value={inv.id}>
                        {inv.invoice_number} — {inv.customer_name} (balance {formatINR(inv.balance_due)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div><Label>Credit note date</Label><Input type="date" value={creditNoteDate} onChange={(e) => setCreditNoteDate(e.target.value)} /></div>
          </div>

          <div><Label>Reason</Label><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Rate correction, returned material, billing error…" /></div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label className="text-sm font-semibold">Line items being credited</Label>
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={addLine}><Plus className="h-3.5 w-3.5" /> Add line</Button>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-24">HSN/SAC</TableHead>
                  <TableHead className="w-20">Qty</TableHead>
                  <TableHead className="w-24">Rate</TableHead>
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
                    <TableCell><Input type="number" value={l.rate} onChange={(e) => updateLine(i, { rate: e.target.value })} /></TableCell>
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
                <div className="flex justify-between"><span className="text-muted-foreground">Taxable value</span><span>{formatINR(taxableValue)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">GST</span><span>{formatINR(gstTotal)}</span></div>
                <div className="flex justify-between font-semibold"><span>Credit total</span><span>{formatINR(grandTotal)}</span></div>
              </div>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending || !valid} onClick={submit}>{pending ? 'Saving…' : 'Create draft credit note'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
