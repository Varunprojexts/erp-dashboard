'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { applyAdvanceToInvoice, getOpenInvoicesForAdvance } from './actions';
import { formatINR } from '@/lib/calculations/currency';
import { ArrowRightCircle } from 'lucide-react';

export function ApplyAdvanceDialog({ advanceId, customerId, balance }: { advanceId: string; customerId: string; balance: number }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [invoices, setInvoices] = useState<{ id: string; invoice_number: string; balance_due: number }[]>([]);
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (open) getOpenInvoicesForAdvance(customerId).then(setInvoices);
  }, [open, customerId]);

  const selectedInvoice = invoices.find((i) => i.id === invoiceId);
  const maxAmount = selectedInvoice ? Math.min(balance, selectedInvoice.balance_due) : balance;
  const valid = invoiceId && Number(amount) > 0 && Number(amount) <= maxAmount + 0.01;

  function submit() {
    startTransition(async () => {
      const result = await applyAdvanceToInvoice({ advance_id: advanceId, invoice_id: invoiceId, amount: Number(amount) });
      if (result.success) {
        toast({ title: 'Advance applied to invoice' });
        setOpen(false);
        setInvoiceId(''); setAmount('');
        router.refresh();
      } else {
        toast({ title: 'Could not apply advance', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5" disabled={balance <= 0}><ArrowRightCircle className="h-3.5 w-3.5" /> Apply to invoice</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Apply this advance to an invoice</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">Available balance: {formatINR(balance)}</p>
          <div>
            <Label>Invoice</Label>
            <Select value={invoiceId} onValueChange={(v) => { setInvoiceId(v); const inv = invoices.find((i) => i.id === v); if (inv) setAmount(String(Math.min(balance, inv.balance_due))); }}>
              <SelectTrigger><SelectValue placeholder="Select an open invoice" /></SelectTrigger>
              <SelectContent>
                {invoices.map((i) => <SelectItem key={i.id} value={i.id}>{i.invoice_number} — balance {formatINR(i.balance_due)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div><Label>Amount to apply</Label><Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending || !valid} onClick={submit}>{pending ? 'Applying…' : 'Apply advance'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
