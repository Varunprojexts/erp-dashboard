'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { approveExpense, markExpensePaid, rejectExpense } from './actions';
import type { ExpenseStatus } from '@/lib/types/database';

export function ExpenseActions({ id, status, accounts }: { id: string; status: ExpenseStatus; accounts: { id: string; name: string }[] }) {
  const [pending, startTransition] = useTransition();
  const [payOpen, setPayOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [reason, setReason] = useState('');
  const { toast } = useToast();
  const router = useRouter();

  function run(fn: () => Promise<{ success: boolean; error?: string }>) {
    startTransition(async () => {
      const result = await fn();
      if (result.success) router.refresh();
      else toast({ title: 'Action failed', description: result.error, variant: 'destructive' });
    });
  }

  if (status === 'submitted') {
    return (
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="outline" disabled={pending} onClick={() => setRejectOpen(true)}>Reject</Button>
        <Button size="sm" disabled={pending} onClick={() => run(() => approveExpense(id))}>Approve</Button>
        <RejectDialog open={rejectOpen} setOpen={setRejectOpen} reason={reason} setReason={setReason} onConfirm={() => run(() => rejectExpense(id, reason))} />
      </div>
    );
  }

  if (status === 'approved') {
    return (
      <div className="flex justify-end">
        <Button size="sm" disabled={pending} onClick={() => setPayOpen(true)}>Mark paid</Button>
        <AlertDialog open={payOpen} onOpenChange={setPayOpen}>
          <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>Mark this expense paid</AlertDialogTitle></AlertDialogHeader>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger><SelectValue placeholder="Pay from account" /></SelectTrigger>
              <SelectContent>{accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
            </Select>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction disabled={!accountId} onClick={(e) => { e.preventDefault(); setPayOpen(false); run(() => markExpensePaid(id, accountId)); }}>
                Confirm payment
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  return null;
}

function RejectDialog({ open, setOpen, reason, setReason, onConfirm }: any) {
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Reject this expense</AlertDialogTitle></AlertDialogHeader>
        <Input placeholder="Reason (required)" value={reason} onChange={(e: any) => setReason(e.target.value)} />
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={!reason} onClick={(e) => { e.preventDefault(); setOpen(false); onConfirm(); }}>
            Reject
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
