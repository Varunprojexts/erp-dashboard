'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/use-toast';
import { getDocumentSignedUrl, uploadDocumentVersion, archiveDocument } from './actions';
import { Eye, UploadCloud, Trash2 } from 'lucide-react';

export function DocumentActions({ id, fileName }: { id: string; fileName: string }) {
  const [pending, startTransition] = useTransition();
  const [versionOpen, setVersionOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const router = useRouter();

  function view() {
    startTransition(async () => {
      const result = await getDocumentSignedUrl(id);
      if (result.success) window.open(result.data.url, '_blank', 'noopener,noreferrer');
      else toast({ title: 'Could not open document', description: result.error, variant: 'destructive' });
    });
  }

  function uploadVersion() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.set('file', file);
    startTransition(async () => {
      const result = await uploadDocumentVersion(id, fd);
      if (result.success) { toast({ title: 'New version uploaded' }); setVersionOpen(false); router.refresh(); }
      else toast({ title: 'Could not upload version', description: result.error, variant: 'destructive' });
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await archiveDocument(id);
      if (result.success) { toast({ title: 'Document removed' }); router.refresh(); }
      else toast({ title: 'Could not remove document', description: result.error, variant: 'destructive' });
    });
  }

  return (
    <div className="flex justify-end gap-1">
      <Button size="icon" variant="ghost" disabled={pending} title="View" onClick={view}><Eye className="h-3.5 w-3.5" /></Button>
      <Button size="icon" variant="ghost" disabled={pending} title="Upload new version" onClick={() => setVersionOpen(true)}><UploadCloud className="h-3.5 w-3.5" /></Button>
      <Button size="icon" variant="ghost" disabled={pending} title="Remove" onClick={() => setRemoveOpen(true)}><Trash2 className="h-3.5 w-3.5" /></Button>

      <AlertDialog open={versionOpen} onOpenChange={setVersionOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Upload a new version</AlertDialogTitle>
            <AlertDialogDescription>Replaces {fileName} — the old version stays in its history.</AlertDialogDescription>
          </AlertDialogHeader>
          <Input ref={fileRef} type="file" />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); uploadVersion(); }}>Upload</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {fileName}?</AlertDialogTitle>
            <AlertDialogDescription>It's archived, not permanently deleted — still traceable in the audit trail.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); setRemoveOpen(false); remove(); }}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
