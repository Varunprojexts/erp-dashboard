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
import { releaseAssignment } from '../actions';

export function ReleaseAssignmentButton({ assignmentId, projectId }: { assignmentId: string; projectId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [releaseDate, setReleaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function confirm() {
    startTransition(async () => {
      const result = await releaseAssignment(assignmentId, projectId, releaseDate, reason || null);
      if (result.success) {
        toast({ title: 'Worker released' });
        setOpen(false);
        router.refresh();
      } else {
        toast({ title: 'Could not release worker', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Release</Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Release this worker from the project?</AlertDialogTitle>
        </AlertDialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Release date</Label>
            <Input type="date" value={releaseDate} onChange={(e) => setReleaseDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Reason (optional)</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. work completed, reassigned" />
          </div>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={(e) => { e.preventDefault(); confirm(); }}>
            {pending ? 'Releasing…' : 'Release worker'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
