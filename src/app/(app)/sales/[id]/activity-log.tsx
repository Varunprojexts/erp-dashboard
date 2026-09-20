'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { createSalesActivity, completeSalesActivity } from '../actions';
import type { SalesActivity } from '@/lib/types/database';
import { Plus, Check, Phone, Users, StickyNote, Mail, MapPin, ListTodo } from 'lucide-react';

const ACTIVITY_ICONS: Record<string, typeof Phone> = {
  call: Phone,
  meeting: Users,
  note: StickyNote,
  email: Mail,
  site_visit: MapPin,
  follow_up_task: ListTodo,
};

export function ActivityLog({ leadId, activities }: { leadId: string; activities: (SalesActivity & { created_by_name: string | null })[] }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Activity</h3>
        <LogActivityDialog leadId={leadId} />
      </div>
      {activities.length === 0 ? (
        <p className="text-sm text-muted-foreground">No calls, meetings or notes logged yet.</p>
      ) : (
        <div className="space-y-2">
          {activities.map((a) => {
            const Icon = ACTIVITY_ICONS[a.activity_type] ?? StickyNote;
            return (
              <div key={a.id} className="flex items-start gap-2.5 rounded-md border p-2.5 text-sm">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">{a.subject || a.activity_type.replace('_', ' ')}</p>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {new Date(a.activity_date).toLocaleDateString('en-IN')}
                    </span>
                  </div>
                  {a.notes && <p className="mt-0.5 text-muted-foreground">{a.notes}</p>}
                  <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                    {a.created_by_name && <span>{a.created_by_name}</span>}
                    {a.due_date && !a.done && <span>Due {new Date(a.due_date).toLocaleDateString('en-IN')}</span>}
                    {a.activity_type === 'follow_up_task' && !a.done && (
                      <CompleteButton id={a.id} leadId={leadId} />
                    )}
                    {a.done && <span className="text-success">Done</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CompleteButton({ id, leadId }: { id: string; leadId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <button
      disabled={pending}
      className="flex items-center gap-1 text-primary hover:underline disabled:opacity-50"
      onClick={() =>
        startTransition(async () => {
          await completeSalesActivity(id, leadId);
          router.refresh();
        })
      }
    >
      <Check className="h-3 w-3" /> Mark done
    </button>
  );
}

function LogActivityDialog({ leadId }: { leadId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [activityType, setActivityType] = useState('call');
  const [subject, setSubject] = useState('');
  const [notes, setNotes] = useState('');
  const [dueDate, setDueDate] = useState('');
  const { toast } = useToast();
  const router = useRouter();

  function onSubmit() {
    startTransition(async () => {
      const result = await createSalesActivity({
        lead_id: leadId,
        activity_type: activityType,
        subject: subject || null,
        notes: notes || null,
        due_date: dueDate || null,
      });
      if (result.success) {
        toast({ title: 'Activity logged' });
        setOpen(false);
        setSubject(''); setNotes(''); setDueDate('');
        router.refresh();
      } else {
        toast({ title: 'Could not log activity', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5"><Plus className="h-3.5 w-3.5" /> Log activity</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Log an activity</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Type</Label>
            <Select value={activityType} onValueChange={setActivityType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="call">Call</SelectItem>
                <SelectItem value="meeting">Meeting</SelectItem>
                <SelectItem value="site_visit">Site visit</SelectItem>
                <SelectItem value="email">Email</SelectItem>
                <SelectItem value="note">Note</SelectItem>
                <SelectItem value="follow_up_task">Follow-up task</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div><Label>Subject</Label><Input value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
          <div><Label>Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          {activityType === 'follow_up_task' && (
            <div><Label>Due date</Label><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending} onClick={onSubmit}>{pending ? 'Saving…' : 'Log activity'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
