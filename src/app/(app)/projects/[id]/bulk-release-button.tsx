'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/use-toast';
import { bulkReleaseProject } from '../actions';

/** Spec: "Allow bulk release from a completed project." Releases every currently-active assignment on this project in one action. */
export function BulkReleaseButton({ projectId, activeCount }: { projectId: string; activeCount: number }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [releaseDate, setReleaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  if (activeCount === 0) return null;

  function confirm() {
    startTransition(async () => {
      const result = await bulkReleaseProject(projectId, releaseDate, reason || null);
      if (result.success) {
        toast({ title: `${result.data.releasedCount} worker(s) released` });
        setOpen(false);
        router.refresh();
      } else {
        toast({ title: 'Could not bulk-release workers', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Bulk release all ({activeCount})</Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Release all {activeCount} currently-assigned workers?</AlertDialogTitle>
        </AlertDialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Typically used once a project is completed or closed. Each worker gets their own release entry in assignment history and becomes available for new assignments.</p>
          <div className="space-y-1.5">
            <Label>Release date</Label>
            <Input type="date" value={releaseDate} onChange={(e) => setReleaseDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Reason (optional)</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. project completed" />
          </div>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={(e) => { e.preventDefault(); confirm(); }}>
            {pending ? 'Releasing…' : `Release all ${activeCount}`}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
