'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { recordCustomerAdvance, getAdvanceFormOptions } from './actions';
import { getCustomerOptions } from '@/app/(app)/customers/actions';
import { getCustomerProjectsForDocument } from '@/app/(app)/quotations/actions';
import { Plus } from 'lucide-react';

export function AdvanceFormDialog({ defaultCustomerId }: { defaultCustomerId?: string } = {}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [customers, setCustomers] = useState<{ id: string; display_name: string }[]>([]);
  const [projects, setProjects] = useState<{ id: string; project_name: string; project_code: string }[]>([]);
  const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);

  const [customerId, setCustomerId] = useState(defaultCustomerId ?? '');
  const [projectId, setProjectId] = useState('');
  const [advanceDate, setAdvanceDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('bank_transfer');
  const [accountId, setAccountId] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');

  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    getCustomerOptions().then(setCustomers);
    getAdvanceFormOptions().then((o) => setAccounts(o.accounts));
  }, [open]);

  useEffect(() => {
    if (customerId) getCustomerProjectsForDocument(customerId).then(setProjects);
    else setProjects([]);
  }, [customerId]);

  const valid = customerId && advanceDate && Number(amount) > 0;

  function submit() {
    startTransition(async () => {
      const result = await recordCustomerAdvance({
        customer_id: customerId,
        project_id: projectId || null,
        advance_date: advanceDate,
        amount: Number(amount),
        payment_method: method,
        financial_account_id: accountId || null,
        reference_number: reference || null,
        notes: notes || null,
      });
      if (result.success) {
        toast({ title: 'Advance recorded' });
        setOpen(false);
        setAmount(''); setReference(''); setNotes('');
        router.push(`/invoices/advances/${result.data.id}`);
        router.refresh();
      } else {
        toast({ title: 'Could not record advance', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> Record advance</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Record a customer advance</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">Money received before a final invoice — apply it to an invoice later; it isn&apos;t revenue until then.</p>
          <div>
            <Label>Customer</Label>
            <Select value={customerId} onValueChange={setCustomerId}>
              <SelectTrigger><SelectValue placeholder="Select customer" /></SelectTrigger>
              <SelectContent>{customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.display_name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label>Project (optional)</Label>
            <Select value={projectId} onValueChange={setProjectId} disabled={!customerId}>
              <SelectTrigger><SelectValue placeholder="Not project-specific" /></SelectTrigger>
              <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Amount</Label><Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div><Label>Date</Label><Input type="date" value={advanceDate} onChange={(e) => setAdvanceDate(e.target.value)} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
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
              <Label>Account (optional)</Label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger><SelectValue placeholder="Not tied to an account" /></SelectTrigger>
                <SelectContent>{accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div><Label>Reference</Label><Input value={reference} onChange={(e) => setReference(e.target.value)} /></div>
          <div><Label>Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending || !valid} onClick={submit}>{pending ? 'Saving…' : 'Record advance'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
