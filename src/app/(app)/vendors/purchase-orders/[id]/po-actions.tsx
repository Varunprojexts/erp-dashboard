'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/components/ui/use-toast';
import { sendPurchaseOrder, receivePurchaseOrder, recordPurchasePayment } from '../../actions';
import type { PurchaseOrderItem, PurchaseOrderStatus, PurchaseReceipt } from '@/lib/types/database';
import { Send, PackageCheck, IndianRupee } from 'lucide-react';

export function PoActions({
  poId, status, items, receipts, accounts,
}: {
  poId: string;
  status: PurchaseOrderStatus;
  items: PurchaseOrderItem[];
  receipts: PurchaseReceipt[];
  accounts: { id: string; name: string }[];
}) {
  const [pending, startTransition] = useTransition();
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const { toast } = useToast();
  const router = useRouter();

  function run(fn: () => Promise<{ success: boolean; error?: string }>, successMsg: string) {
    startTransition(async () => {
      const result = await fn();
      if (result.success) { toast({ title: successMsg }); router.refresh(); }
      else toast({ title: 'Action failed', description: result.error, variant: 'destructive' });
    });
  }

  const payableReceipts = receipts.filter((r) => r.payment_status !== 'paid');

  return (
    <div className="flex gap-2">
      {status === 'draft' && (
        <Button size="sm" disabled={pending} className="gap-1.5" onClick={() => run(() => sendPurchaseOrder(poId), 'Purchase order sent to vendor')}>
          <Send className="h-3.5 w-3.5" /> Send to vendor
        </Button>
      )}
      {(status === 'sent' || status === 'partially_received') && (
        <Button size="sm" disabled={pending} className="gap-1.5" onClick={() => setReceiveOpen(true)}>
          <PackageCheck className="h-3.5 w-3.5" /> Receive goods
        </Button>
      )}
      {payableReceipts.length > 0 && (
        <Button size="sm" variant="outline" disabled={pending} className="gap-1.5" onClick={() => setPayOpen(true)}>
          <IndianRupee className="h-3.5 w-3.5" /> Record payment
        </Button>
      )}

      {receiveOpen && (
        <ReceiveDialog poId={poId} items={items} onClose={() => setReceiveOpen(false)} />
      )}
      {payOpen && (
        <PayDialog poId={poId} receipts={payableReceipts} accounts={accounts} onClose={() => setPayOpen(false)} />
      )}
    </div>
  );
}

function ReceiveDialog({ poId, items, onClose }: { poId: string; items: PurchaseOrderItem[]; onClose: () => void }) {
  const pending_items = items.filter((it) => it.quantity_received < it.quantity);
  const [qty, setQty] = useState<Record<string, string>>(
    Object.fromEntries(pending_items.map((it) => [it.id, String(it.quantity - it.quantity_received)]))
  );
  const [unitCost, setUnitCost] = useState<Record<string, string>>(Object.fromEntries(pending_items.map((it) => [it.id, String(it.rate)])));
  const [receiptDate, setReceiptDate] = useState(new Date().toISOString().slice(0, 10));
  const [receiptNumber, setReceiptNumber] = useState('');
  const [invoiceRef, setInvoiceRef] = useState('');
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function submit() {
    const lines = pending_items
      .map((it) => ({ purchase_order_item_id: it.id, quantity_received: Number(qty[it.id] || 0), unit_cost: unitCost[it.id] ? Number(unitCost[it.id]) : null }))
      .filter((l) => l.quantity_received > 0);
    if (lines.length === 0) return;
    startTransition(async () => {
      const result = await receivePurchaseOrder(poId, {
        receipt_date: receiptDate || null, receipt_number: receiptNumber || null, invoice_reference: invoiceRef || null, lines,
      });
      if (result.success) { toast({ title: 'Goods receipt recorded' }); router.refresh(); onClose(); }
      else toast({ title: 'Could not record receipt', description: result.error, variant: 'destructive' });
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="lg">
        <DialogHeader><DialogTitle>Receive goods</DialogTitle></DialogHeader>
        <div className="grid grid-cols-3 gap-3">
          <div><Label>Receipt date</Label><Input type="date" value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} /></div>
          <div><Label>Receipt / DC number</Label><Input value={receiptNumber} onChange={(e) => setReceiptNumber(e.target.value)} /></div>
          <div><Label>Vendor invoice reference</Label><Input value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} /></div>
        </div>
        <Table>
          <TableHeader>
            <TableRow><TableHead>Item</TableHead><TableHead className="w-24">Pending</TableHead><TableHead className="w-28">Receiving now</TableHead><TableHead className="w-28">Unit cost</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {pending_items.map((it) => (
              <TableRow key={it.id}>
                <TableCell>{it.description}</TableCell>
                <TableCell>{it.quantity - it.quantity_received} {it.unit}</TableCell>
                <TableCell><Input type="number" value={qty[it.id] ?? ''} onChange={(e) => setQty((p) => ({ ...p, [it.id]: e.target.value }))} /></TableCell>
                <TableCell><Input type="number" value={unitCost[it.id] ?? ''} onChange={(e) => setUnitCost((p) => ({ ...p, [it.id]: e.target.value }))} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={pending} onClick={submit}>Save receipt</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PayDialog({
  poId, receipts, accounts, onClose,
}: { poId: string; receipts: PurchaseReceipt[]; accounts: { id: string; name: string }[]; onClose: () => void }) {
  const [receiptId, setReceiptId] = useState(receipts[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  const selected = receipts.find((r) => r.id === receiptId);
  const balance = selected ? selected.amount - selected.amount_paid : 0;

  function submit() {
    if (!receiptId || !amount) return;
    startTransition(async () => {
      const result = await recordPurchasePayment(poId, receiptId, Number(amount), accountId || null);
      if (result.success) { toast({ title: 'Payment recorded' }); router.refresh(); onClose(); }
      else toast({ title: 'Could not record payment', description: result.error, variant: 'destructive' });
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Record vendor payment</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Goods receipt</Label>
            <Select value={receiptId} onValueChange={setReceiptId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {receipts.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.receipt_number ?? new Date(r.receipt_date).toLocaleDateString('en-IN')} — balance ₹{(r.amount - r.amount_paid).toFixed(2)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {selected && <p className="text-xs text-muted-foreground">Outstanding balance: ₹{balance.toFixed(2)}</p>}
          <div><Label>Amount</Label><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div>
            <Label>Pay from account</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
              <SelectContent>{accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={pending || !amount || !receiptId} onClick={submit}>Save payment</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
