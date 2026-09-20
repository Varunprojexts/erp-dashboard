'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { uploadDocument } from './actions';
import { DOCUMENT_RELATED_TABLES, DOCUMENT_CATEGORIES } from '@/lib/validation/document';
import { Upload } from 'lucide-react';

export function UploadDialog({
  relatedTable, relatedId, relatedLabel,
}: { relatedTable?: string; relatedId?: string; relatedLabel?: string }) {
  const scoped = !!relatedTable && relatedTable !== 'company';
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [table, setTable] = useState(relatedTable ?? 'company');
  const [relId, setRelId] = useState(relatedId ?? '');
  const [category, setCategory] = useState('other');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [documentDate, setDocumentDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const router = useRouter();

  function submit() {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      toast({ title: 'Choose a file first', variant: 'destructive' });
      return;
    }
    if (table !== 'company' && !relId) {
      toast({ title: 'This document type needs a related record ID', variant: 'destructive' });
      return;
    }
    const fd = new FormData();
    fd.set('file', file);
    fd.set('related_table', table);
    if (relId) fd.set('related_id', relId);
    fd.set('category', category);
    if (description) fd.set('description', description);
    if (tags) fd.set('tags', tags);
    if (documentDate) fd.set('document_date', documentDate);
    if (expiryDate) fd.set('expiry_date', expiryDate);

    startTransition(async () => {
      const result = await uploadDocument(fd);
      if (result.success) {
        toast({ title: 'Document uploaded' });
        setOpen(false);
        setDescription(''); setTags(''); setDocumentDate(''); setExpiryDate('');
        if (fileRef.current) fileRef.current.value = '';
        router.refresh();
      } else {
        toast({ title: 'Could not upload', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5"><Upload className="h-4 w-4" /> Upload document</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Upload document</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>File</Label>
            <Input ref={fileRef} type="file" />
          </div>

          {scoped ? (
            <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
              Attaching to <span className="font-medium capitalize">{relatedTable}</span>{relatedLabel ? `: ${relatedLabel}` : ''}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Relates to</Label>
                <Select value={table} onValueChange={setTable}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DOCUMENT_RELATED_TABLES.map((t) => <SelectItem key={t} value={t} className="capitalize">{t.replace('_', ' ')}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {table !== 'company' && (
                <div>
                  <Label>Record ID</Label>
                  <Input value={relId} onChange={(e) => setRelId(e.target.value)} placeholder="Paste the record's ID" />
                </div>
              )}
            </div>
          )}

          <div>
            <Label>Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {DOCUMENT_CATEGORIES.map((c) => <SelectItem key={c} value={c} className="capitalize">{c.replace('_', ' ')}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Document date</Label><Input type="date" value={documentDate} onChange={(e) => setDocumentDate(e.target.value)} /></div>
            <div><Label>Expiry date (optional)</Label><Input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} /></div>
          </div>
          <div><Label>Tags (comma-separated)</Label><Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="site-a, urgent" /></div>
          <div><Label>Description</Label><Textarea value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending} onClick={submit}>{pending ? 'Uploading…' : 'Upload'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
