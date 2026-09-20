'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { convertLeadToCustomer, markLeadWon, markLeadLost, getCustomerProjectsForLead } from '../actions';
import { CheckCircle2, XCircle, ArrowRightCircle } from 'lucide-react';
import type { LeadWithAssignee } from '../queries';

export function ConvertToCustomerButton({ lead }: { lead: LeadWithAssignee }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function onConvert() {
    startTransition(async () => {
      const result = await convertLeadToCustomer(lead.id);
      if (result.success) {
        toast({ title: 'Customer created', description: 'The lead is now linked to a customer record.' });
        router.refresh();
      } else {
        toast({ title: 'Could not convert lead', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Button size="sm" variant="outline" className="gap-1.5" disabled={pending} onClick={onConvert}>
      <ArrowRightCircle className="h-3.5 w-3.5" /> {pending ? 'Converting…' : 'Convert to customer'}
    </Button>
  );
}

export function MarkWonDialog({ lead }: { lead: LeadWithAssignee }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [projects, setProjects] = useState<{ id: string; project_code: string; project_name: string; status: string }[]>([]);
  const [projectId, setProjectId] = useState('');
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (open && lead.converted_customer_id) {
      getCustomerProjectsForLead(lead.converted_customer_id).then(setProjects);
    }
  }, [open, lead.converted_customer_id]);

  function onConfirm() {
    startTransition(async () => {
      // Won requires a linked customer — convert first if that hasn't
      // happened yet, then mark won against the resulting customer.
      let customerId = lead.converted_customer_id;
      if (!customerId) {
        const conv = await convertLeadToCustomer(lead.id);
        if (!conv.success) {
          toast({ title: 'Could not convert lead', description: conv.error, variant: 'destructive' });
          return;
        }
        customerId = conv.data.customerId;
      }
      const result = await markLeadWon(lead.id, customerId, projectId || null);
      if (result.success) {
        toast({ title: 'Lead marked won' });
        setOpen(false);
        router.refresh();
      } else {
        toast({ title: 'Could not mark lead won', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5 bg-success text-success-foreground hover:bg-success/90">
          <CheckCircle2 className="h-3.5 w-3.5" /> Mark won
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Mark this lead won</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          {!lead.converted_customer_id && (
            <p className="text-xs text-muted-foreground">
              This lead hasn&apos;t been converted to a customer yet — confirming here converts it automatically, using the lead&apos;s own contact details.
            </p>
          )}
          <div>
            <Label>Link an existing project (optional)</Label>
            <Select value={projectId} onValueChange={setProjectId} disabled={!lead.converted_customer_id || projects.length === 0}>
              <SelectTrigger><SelectValue placeholder={lead.converted_customer_id ? 'None yet — create one from Projects' : 'Convert to customer first'} /></SelectTrigger>
              <SelectContent>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.project_code} — {p.project_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">
              Leave blank and set this up as a new project workspace afterwards from Projects — every deal becomes its own project there.
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending} onClick={onConfirm}>{pending ? 'Saving…' : 'Confirm won'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function MarkLostDialog({ leadId }: { leadId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState('');
  const { toast } = useToast();
  const router = useRouter();

  function onConfirm() {
    if (!reason.trim()) return;
    startTransition(async () => {
      const result = await markLeadLost(leadId, { reason });
      if (result.success) {
        toast({ title: 'Lead marked lost' });
        setOpen(false);
        setReason('');
        router.refresh();
      } else {
        toast({ title: 'Could not mark lead lost', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5 text-destructive hover:text-destructive">
          <XCircle className="h-3.5 w-3.5" /> Mark lost
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Mark this lead lost</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Label>Reason</Label>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Lost to a competitor, budget cut, went quiet…" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="destructive" disabled={pending || !reason.trim()} onClick={onConfirm}>{pending ? 'Saving…' : 'Confirm lost'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
