'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { allocateProjectFunding, getExpenseFormOptions } from '@/app/(app)/finance/expenses/actions';
import { Wallet } from 'lucide-react';

export function AllocateFundingDialog({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (open) getExpenseFormOptions().then((o) => setAccounts(o.accounts));
  }, [open]);

  function submit() {
    if (!amount || Number(amount) <= 0) return;
    startTransition(async () => {
      const result = await allocateProjectFunding(projectId, accountId || null, Number(amount), date, notes || null);
      if (result.success) {
        toast({ title: 'Funds allocated to project' });
        setOpen(false);
        setAmount(''); setNotes('');
        router.refresh();
      } else {
        toast({ title: 'Could not allocate funds', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5"><Wallet className="h-3.5 w-3.5" /> Allocate funds</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Allocate company funds to this project</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            An internal transfer, not an expense — it funds the project's working budget without touching profit or spend.
          </p>
          <div><Label>Amount</Label><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div>
            <Label>From account (optional)</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger><SelectValue placeholder="Not tied to a specific account" /></SelectTrigger>
              <SelectContent>{accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Date</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><Label>Notes</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending || !amount || Number(amount) <= 0} onClick={submit}>Save allocation</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
