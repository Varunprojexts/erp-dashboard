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
import { createPurchaseOrder, getVendorOptionsForOrg, getInventoryItemOptions } from '../actions';
import { getProjectOptions } from '@/app/(app)/attendance/actions';
import { formatINR } from '@/lib/calculations/currency';
import { Plus, Trash2 } from 'lucide-react';

interface LineDraft {
  inventory_item_id: string;
  description: string;
  quantity: string;
  unit: string;
  rate: string;
  tax_rate: string;
}

const BLANK_LINE: LineDraft = { inventory_item_id: '', description: '', quantity: '1', unit: 'nos', rate: '0', tax_rate: '18' };

export function PoFormDialog() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [vendors, setVendors] = useState<{ id: string; display_name: string }[]>([]);
  const [projects, setProjects] = useState<{ id: string; project_name: string; project_code: string }[]>([]);
  const [inventoryItems, setInventoryItems] = useState<{ id: string; name: string; item_code: string; unit: string }[]>([]);

  const [vendorId, setVendorId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [poDate, setPoDate] = useState(new Date().toISOString().slice(0, 10));
  const [expectedDelivery, setExpectedDelivery] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([{ ...BLANK_LINE }]);

  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (open) {
      getVendorOptionsForOrg().then(setVendors);
      getProjectOptions().then(setProjects);
      getInventoryItemOptions().then(setInventoryItems);
    }
  }, [open]);

  function updateLine(i: number, patch: Partial<LineDraft>) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  function addLine() {
    setLines((prev) => [...prev, { ...BLANK_LINE }]);
  }
  function removeLine(i: number) {
    setLines((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev));
  }
  function pickInventoryItem(i: number, itemId: string) {
    const item = inventoryItems.find((it) => it.id === itemId);
    const current = lines[i];
    updateLine(i, {
      inventory_item_id: itemId,
      description: item ? item.name : current?.description ?? '',
      unit: item?.unit ?? current?.unit ?? '',
    });
  }

  const computed = lines.map((l) => {
    const qty = Number(l.quantity) || 0;
    const rate = Number(l.rate) || 0;
    const taxRate = Number(l.tax_rate) || 0;
    const lineSubtotal = qty * rate;
    const taxAmount = (lineSubtotal * taxRate) / 100;
    return { lineSubtotal, taxAmount, total: lineSubtotal + taxAmount };
  });
  const subtotal = computed.reduce((s, c) => s + c.lineSubtotal, 0);
  const taxTotal = computed.reduce((s, c) => s + c.taxAmount, 0);
  const grandTotal = subtotal + taxTotal;

  const valid = vendorId && poDate && lines.every((l) => l.description && Number(l.quantity) > 0 && Number(l.rate) >= 0);

  function submit() {
    startTransition(async () => {
      const result = await createPurchaseOrder({
        vendor_id: vendorId,
        project_id: projectId || null,
        po_date: poDate,
        expected_delivery_date: expectedDelivery || null,
        notes: notes || null,
        items: lines.map((l) => ({
          inventory_item_id: l.inventory_item_id || null,
          description: l.description,
          quantity: Number(l.quantity),
          unit: l.unit,
          rate: Number(l.rate),
          tax_rate: Number(l.tax_rate),
        })),
      });
      if (result.success) {
        toast({ title: 'Purchase order created as draft' });
        setOpen(false);
        setVendorId(''); setProjectId(''); setNotes(''); setLines([{ ...BLANK_LINE }]);
        router.push(`/vendors/purchase-orders/${result.data.id}`);
        router.refresh();
      } else {
        toast({ title: 'Could not create purchase order', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> New purchase order</Button>
      </DialogTrigger>
      <DialogContent size="xl">
        <DialogHeader><DialogTitle>New purchase order</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Label>Vendor</Label>
              <Select value={vendorId} onValueChange={setVendorId}>
                <SelectTrigger><SelectValue placeholder="Select vendor" /></SelectTrigger>
                <SelectContent>{vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.display_name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label>Project (optional)</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger><SelectValue placeholder="Not project-specific" /></SelectTrigger>
                <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>PO date</Label><Input type="date" value={poDate} onChange={(e) => setPoDate(e.target.value)} /></div>
            <div><Label>Expected delivery</Label><Input type="date" value={expectedDelivery} onChange={(e) => setExpectedDelivery(e.target.value)} /></div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label className="text-sm font-semibold">Line items</Label>
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={addLine}><Plus className="h-3.5 w-3.5" /> Add line</Button>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-56">Item</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-20">Qty</TableHead>
                  <TableHead className="w-20">Unit</TableHead>
                  <TableHead className="w-24">Rate</TableHead>
                  <TableHead className="w-20">Tax %</TableHead>
                  <TableHead className="w-28 text-right">Total</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <Select value={l.inventory_item_id || undefined} onValueChange={(v) => pickInventoryItem(i, v)}>
                        <SelectTrigger><SelectValue placeholder="Not linked" /></SelectTrigger>
                        <SelectContent>{inventoryItems.map((it) => <SelectItem key={it.id} value={it.id}>{it.name} ({it.item_code})</SelectItem>)}</SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell><Input value={l.description} onChange={(e) => updateLine(i, { description: e.target.value })} /></TableCell>
                    <TableCell><Input type="number" value={l.quantity} onChange={(e) => updateLine(i, { quantity: e.target.value })} /></TableCell>
                    <TableCell><Input value={l.unit} onChange={(e) => updateLine(i, { unit: e.target.value })} /></TableCell>
                    <TableCell><Input type="number" value={l.rate} onChange={(e) => updateLine(i, { rate: e.target.value })} /></TableCell>
                    <TableCell><Input type="number" value={l.tax_rate} onChange={(e) => updateLine(i, { tax_rate: e.target.value })} /></TableCell>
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
                <div className="flex justify-between"><span className="text-muted-foreground">Tax</span><span>{formatINR(taxTotal)}</span></div>
                <div className="flex justify-between font-semibold"><span>Grand total</span><span>{formatINR(grandTotal)}</span></div>
              </div>
            </div>
          </div>

          <div><Label>Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending || !valid} onClick={submit}>{pending ? 'Saving…' : 'Create draft PO'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
