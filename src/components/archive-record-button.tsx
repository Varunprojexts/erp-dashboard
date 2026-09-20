'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { archiveRecord, restoreRecord, type ArchivableTable } from '@/lib/actions/archive';

/**
 * Generic archive/restore control for any record on the shared allowlist
 * (fn_archive_record/fn_restore_record, 0014_lifecycle.sql). Archiving
 * requires a short reason and is always reversible from the same button —
 * nothing behind it is a hard delete.
 */
export function ArchiveRecordButton({
  table,
  recordId,
  archivedAt,
  revalidate,
  label = 'record',
}: {
  table: ArchivableTable;
  recordId: string;
  archivedAt: string | null;
  revalidate: string[];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  if (archivedAt) {
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await restoreRecord(table, recordId, revalidate);
            if (result.success) {
              toast({ title: `${label} restored` });
              router.refresh();
            } else {
              toast({ title: 'Could not restore', description: result.error, variant: 'destructive' });
            }
          })
        }
      >
        {pending ? 'Restoring…' : 'Restore'}
      </Button>
    );
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => setOpen(true)}>Archive</Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive this {label}?</AlertDialogTitle>
        </AlertDialogHeader>
        <p className="text-sm text-muted-foreground">
          It disappears from lists and pickers but nothing is deleted — restore it from here any time.
        </p>
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (required)"
        />
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending || reason.trim().length < 3}
            onClick={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const result = await archiveRecord(table, recordId, reason, revalidate);
                if (result.success) {
                  toast({ title: `${label} archived` });
                  setOpen(false);
                  router.refresh();
                } else {
                  toast({ title: 'Could not archive', description: result.error, variant: 'destructive' });
                }
              });
            }}
          >
            {pending ? 'Archiving…' : 'Archive'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
