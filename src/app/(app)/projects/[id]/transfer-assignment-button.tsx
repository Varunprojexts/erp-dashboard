'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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
import { transferAssignment, getOtherProjectOptions } from '../actions';

interface ProjectOption {
  id: string;
  project_name: string;
  project_code: string;
}

export function TransferAssignmentButton({ assignmentId, projectId }: { assignmentId: string; projectId: string }) {
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [newProjectId, setNewProjectId] = useState('');
  const [notes, setNotes] = useState('');
  const [transferDate, setTransferDate] = useState(new Date().toISOString().slice(0, 10));
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (open) getOtherProjectOptions(projectId).then(setProjects);
  }, [open, projectId]);

  function confirm() {
    if (!newProjectId) {
      toast({ title: 'Pick a project to transfer to', variant: 'destructive' });
      return;
    }
    startTransition(async () => {
      const result = await transferAssignment(assignmentId, projectId, newProjectId, transferDate, notes || null);
      if (result.success) {
        toast({ title: 'Worker transferred' });
        setOpen(false);
        setNewProjectId('');
        setNotes('');
        router.refresh();
      } else {
        toast({ title: 'Could not transfer worker', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Transfer</Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Transfer this worker to another project</AlertDialogTitle>
        </AlertDialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>New project</Label>
            <Select value={newProjectId} onValueChange={setNewProjectId}>
              <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
              <SelectContent>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.project_name} ({p.project_code})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Transfer date</Label>
            <Input type="date" value={transferDate} onChange={(e) => setTransferDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Notes (optional)</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. reassigned to a higher-priority site" />
          </div>
          <p className="text-xs text-muted-foreground">
            The current assignment ends the day before and a new one opens on the selected project — the move is recorded in this worker&apos;s assignment history, not overwritten.
          </p>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={(e) => { e.preventDefault(); confirm(); }}>
            {pending ? 'Transferring…' : 'Transfer worker'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
