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
import { recordPayment, getPaymentFormOptions, getOpenInvoicesForCustomer } from './actions';
import { getCustomerOptions } from '@/app/(app)/customers/actions';
import { formatINR, roundCurrency } from '@/lib/calculations/currency';
import { Plus, Wand2 } from 'lucide-react';

export function PaymentFormDialog({ defaultCustomerId }: { defaultCustomerId?: string } = {}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [customers, setCustomers] = useState<{ id: string; display_name: string }[]>([]);
  const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);
  const [openInvoices, setOpenInvoices] = useState<{ id: string; invoice_number: string; balance_due: number; due_date: string | null }[]>([]);

  const [customerId, setCustomerId] = useState(defaultCustomerId ?? '');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('bank_transfer');
  const [accountId, setAccountId] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [allocations, setAllocations] = useState<Record<string, string>>({});

  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    getCustomerOptions().then(setCustomers);
    getPaymentFormOptions().then((o) => setAccounts(o.accounts));
  }, [open]);

  useEffect(() => {
    if (customerId) getOpenInvoicesForCustomer(customerId).then((list) => { setOpenInvoices(list); setAllocations({}); });
    else { setOpenInvoices([]); setAllocations({}); }
  }, [customerId]);

  const allocatedTotal = Object.values(allocations).reduce((s, v) => s + (Number(v) || 0), 0);
  const unallocated = roundCurrency((Number(amount) || 0) - allocatedTotal);

  function setAllocation(invoiceId: string, value: string) {
    setAllocations((prev) => ({ ...prev, [invoiceId]: value }));
  }

  /** Convenience: fills the oldest-due invoices first up to the payment amount — still fully editable afterward, and the RPC re-validates every allocation server-side regardless. */
  function autoAllocate() {
    let remaining = Number(amount) || 0;
    const next: Record<string, string> = {};
    for (const inv of openInvoices) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, inv.balance_due);
      if (take > 0) {
        next[inv.id] = String(roundCurrency(take));
        remaining = roundCurrency(remaining - take);
      }
    }
    setAllocations(next);
  }

  const valid = customerId && paymentDate && Number(amount) > 0 && allocatedTotal <= Number(amount) + 0.01;

  function submit() {
    startTransition(async () => {
      const result = await recordPayment({
        customer_id: customerId,
        payment_date: paymentDate,
        amount: Number(amount),
        payment_method: method,
        financial_account_id: accountId || null,
        reference_number: reference || null,
        notes: notes || null,
        allocations: Object.entries(allocations)
          .filter(([, v]) => Number(v) > 0)
          .map(([invoice_id, v]) => ({ invoice_id, amount: Number(v) })),
      });
      if (result.success) {
        toast({ title: 'Payment recorded' });
        setOpen(false);
        setAmount(''); setReference(''); setNotes(''); setAllocations({});
        router.push(`/invoices/payments/${result.data.id}`);
        router.refresh();
      } else {
        toast({ title: 'Could not record payment', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> Record payment</Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader><DialogTitle>Record a customer payment</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Customer</Label>
              <Select value={customerId} onValueChange={setCustomerId}>
                <SelectTrigger><SelectValue placeholder="Select customer" /></SelectTrigger>
                <SelectContent>{customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.display_name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Amount received</Label><Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div><Label>Payment date</Label><Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} /></div>
            <div>
              <Label>Method</Label>
              <Select value={method} onValueChange={setMethod}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="bank_transfer">Bank transfer</SelectItem>
                  <SelectItem value="upi">UPI</SelectItem>
                  <SelectItem value="cheque">Cheque</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Deposited to account (optional)</Label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger><SelectValue placeholder="Not tied to an account" /></SelectTrigger>
                <SelectContent>{accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Reference / UTR</Label><Input value={reference} onChange={(e) => setReference(e.target.value)} /></div>
          </div>

          {customerId && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <Label className="text-sm font-semibold">Allocate to invoices (optional)</Label>
                <Button type="button" size="sm" variant="outline" className="gap-1.5" disabled={!amount || openInvoices.length === 0} onClick={autoAllocate}>
                  <Wand2 className="h-3.5 w-3.5" /> Auto-allocate oldest first
                </Button>
              </div>
              {openInvoices.length === 0 ? (
                <p className="text-sm text-muted-foreground">No open invoices for this customer — the payment will be recorded unallocated.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow><TableHead>Invoice</TableHead><TableHead className="text-right">Balance due</TableHead><TableHead className="w-32 text-right">Allocate</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {openInvoices.map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell>{inv.invoice_number}</TableCell>
                        <TableCell className="text-right">{formatINR(inv.balance_due)}</TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            className="text-right"
                            value={allocations[inv.id] ?? ''}
                            onChange={(e) => setAllocation(inv.id, e.target.value)}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              <div className="mt-2 flex justify-end text-sm">
                <span className={unallocated < 0 ? 'text-destructive' : 'text-muted-foreground'}>
                  {unallocated < 0 ? `Over-allocated by ${formatINR(Math.abs(unallocated))}` : `Unallocated: ${formatINR(unallocated)}`}
                </span>
              </div>
            </div>
          )}

          <div><Label>Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending || !valid} onClick={submit}>{pending ? 'Saving…' : 'Record payment'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
