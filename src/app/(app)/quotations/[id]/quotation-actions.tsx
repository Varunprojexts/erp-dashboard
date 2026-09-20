'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import { sendQuotation, markQuotationStatus, convertQuotationToInvoice, archiveQuotation } from '../actions';
import { Send, ArrowRightCircle, Trash2 } from 'lucide-react';
import type { QuotationStatus } from '@/lib/types/database';

export function SendQuotationButton({ id }: { id: string }) {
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
          const result = await sendQuotation(id);
          if (result.success) {
            toast({ title: 'Quotation sent', description: 'A quotation number has been assigned.' });
            router.refresh();
          } else {
            toast({ title: 'Could not send', description: result.error, variant: 'destructive' });
          }
        })
      }
    >
      <Send className="h-3.5 w-3.5" /> {pending ? 'Sending…' : 'Send to customer'}
    </Button>
  );
}

export function QuotationStatusSelect({ id, status }: { id: string; status: QuotationStatus }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function onChange(value: string) {
    startTransition(async () => {
      const result = await markQuotationStatus(id, value as 'viewed' | 'accepted' | 'rejected' | 'expired');
      if (result.success) {
        toast({ title: 'Status updated' });
        router.refresh();
      } else {
        toast({ title: 'Could not update status', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Select value={status} onValueChange={onChange} disabled={pending}>
      <SelectTrigger className="h-8 w-40 text-sm"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="sent">Sent</SelectItem>
        <SelectItem value="viewed">Viewed</SelectItem>
        <SelectItem value="accepted">Accepted</SelectItem>
        <SelectItem value="rejected">Rejected</SelectItem>
        <SelectItem value="expired">Expired</SelectItem>
      </SelectContent>
    </Select>
  );
}

export function ConvertToInvoiceButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();
  return (
    <Button
      size="sm"
      className="gap-1.5 bg-success text-success-foreground hover:bg-success/90"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await convertQuotationToInvoice(id);
          if (result.success) {
            toast({ title: 'Converted to invoice' });
            router.push(`/invoices/${result.data.invoiceId}`);
            router.refresh();
          } else {
            toast({ title: 'Could not convert', description: result.error, variant: 'destructive' });
          }
        })
      }
    >
      <ArrowRightCircle className="h-3.5 w-3.5" /> {pending ? 'Converting…' : 'Convert to invoice'}
    </Button>
  );
}

export function ArchiveQuotationButton({ id }: { id: string }) {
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
          const result = await archiveQuotation(id);
          if (result.success) {
            toast({ title: 'Quotation removed' });
            router.push('/quotations');
            router.refresh();
          } else {
            toast({ title: 'Could not remove', description: result.error, variant: 'destructive' });
          }
        })
      }
    >
      <Trash2 className="h-3.5 w-3.5" /> Discard draft
    </Button>
  );
}
