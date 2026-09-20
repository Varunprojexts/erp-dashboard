'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { issueInvoice, cancelInvoice, archiveInvoice } from '../actions';
import { Send, Ban, Trash2 } from 'lucide-react';

export function IssueInvoiceButton({ id }: { id: string }) {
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
          const result = await issueInvoice(id);
          if (result.success) {
            toast({ title: 'Invoice issued', description: 'An invoice number has been assigned.' });
            router.refresh();
          } else {
            toast({ title: 'Could not issue invoice', description: result.error, variant: 'destructive' });
          }
        })
      }
    >
      <Send className="h-3.5 w-3.5" /> {pending ? 'Issuing…' : 'Issue invoice'}
    </Button>
  );
}

export function CancelInvoiceDialog({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState('');
  const { toast } = useToast();
  const router = useRouter();

  function onConfirm() {
    if (!reason.trim()) return;
    startTransition(async () => {
      const result = await cancelInvoice(id, { reason });
      if (result.success) {
        toast({ title: 'Invoice cancelled' });
        setOpen(false);
        setReason('');
        router.refresh();
      } else {
        toast({ title: 'Could not cancel invoice', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5 text-destructive hover:text-destructive">
          <Ban className="h-3.5 w-3.5" /> Cancel invoice
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Cancel this invoice</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            If any payment or advance has already been applied, this will be blocked — issue a credit note instead so the original invoice number stays intact.
          </p>
          <Label>Reason</Label>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Raised in error, wrong customer, duplicate…" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Back</Button>
          <Button variant="destructive" disabled={pending || !reason.trim()} onClick={onConfirm}>{pending ? 'Cancelling…' : 'Confirm cancel'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ArchiveInvoiceButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant="outline"
      className="gap-1.5 text-destructive hover:text-destructive"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await archiveInvoice(id);
          if (result.success) {
            toast({ title: 'Invoice removed' });
            router.push('/invoices');
            router.refresh();
          } else {
            toast({ title: 'Could not remove invoice', description: result.error, variant: 'destructive' });
          }
        })
      }
    >
      <Trash2 className="h-3.5 w-3.5" /> Discard draft
    </Button>
  );
}
