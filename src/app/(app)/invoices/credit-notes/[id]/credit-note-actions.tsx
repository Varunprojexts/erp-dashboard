'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { issueCreditNote, cancelCreditNote } from '../actions';
import { Send, Ban } from 'lucide-react';

export function IssueCreditNoteButton({ id, invoiceId }: { id: string; invoiceId: string }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();
  return (
    <Button
      size="sm"
      className="gap-1.5"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await issueCreditNote(id, invoiceId);
          if (result.success) {
            toast({ title: 'Credit note issued', description: 'The invoice balance has been adjusted.' });
            router.refresh();
          } else {
            toast({ title: 'Could not issue credit note', description: result.error, variant: 'destructive' });
          }
        })
      }
    >
      <Send className="h-3.5 w-3.5" /> {pending ? 'Issuing…' : 'Issue credit note'}
    </Button>
  );
}

export function CancelCreditNoteDialog({ id, invoiceId }: { id: string; invoiceId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState('');
  const { toast } = useToast();
  const router = useRouter();

  function onConfirm() {
    if (!reason.trim()) return;
    startTransition(async () => {
      const result = await cancelCreditNote(id, invoiceId, { reason });
      if (result.success) {
        toast({ title: 'Credit note cancelled', description: "The invoice's balance has been restored." });
        setOpen(false);
        setReason('');
        router.refresh();
      } else {
        toast({ title: 'Could not cancel credit note', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5 text-destructive hover:text-destructive">
          <Ban className="h-3.5 w-3.5" /> Cancel credit note
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Cancel this credit note</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            The invoice's balance due will revert to what it was before this credit note — the credit note itself stays on record as cancelled, never deleted.
          </p>
          <Label>Reason</Label>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Raised in error, wrong invoice, duplicate…" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Back</Button>
          <Button variant="destructive" disabled={pending || !reason.trim()} onClick={onConfirm}>{pending ? 'Cancelling…' : 'Confirm cancel'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
