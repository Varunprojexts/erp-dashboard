'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { formatINR } from '@/lib/calculations/currency';
import { formatDay } from '@/lib/daily/dates';
import { TRADES } from '@/lib/validation/employee';
import type { DailyEntryRow } from '@/lib/types/database';
import { saveDailyEntry } from './actions';

export interface WorkerChoice { id: string; full_name: string; employee_code: string; trade: string }
export interface SiteChoice { id: string; project_name: string }

const MONEY = [
  ['transport', 'Transport (₹)'],
  ['food', 'Food (₹)'],
  ['stay', 'Stay (₹)'],
  ['other', 'Other (₹)'],
] as const;

const BLANK = {
  worker: '', phone: '', address: '', trade: '', wage: '', site: '', work: '', days: '', from: '', stayDetails: '', notes: '',
  transport: '', food: '', stay: '', other: '', advance: '',
};
type Fields = typeof BLANK;

const amount = (n: number) => (Number(n) ? String(Number(n)) : '');
const fromRow = (r: DailyEntryRow): Fields => ({
  ...BLANK,
  worker: `${r.full_name} (${r.employee_code})`,
  site: r.site ?? '', work: r.work ?? '', days: r.days_planned ? String(r.days_planned) : '',
  from: r.coming_from ?? '', stayDetails: r.stay_details ?? '', notes: r.notes ?? '',
  transport: amount(r.transport), food: amount(r.food), stay: amount(r.stay), other: amount(r.other), advance: amount(r.advance),
});

export function DailyEntryDialog({ date, workers, sites, rows, row, defaultOpen = false, trigger }: {
  date: string;
  workers: WorkerChoice[];
  sites: SiteChoice[];
  /** Everyone already entered for this date, so choosing them again edits instead of adding twice. */
  rows: DailyEntryRow[];
  row?: DailyEntryRow;
  defaultOpen?: boolean;
  trigger?: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [f, setF] = useState<Fields>(row ? fromRow(row) : BLANK);
  const [editing, setEditing] = useState<DailyEntryRow | null>(row ?? null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  const labelOf = (w: WorkerChoice) => `${w.full_name} (${w.employee_code})`;
  const chosen = useMemo(() => {
    const typed = f.worker.trim().toLowerCase();
    if (!typed) return null;
    const byLabel = workers.find((w) => labelOf(w).toLowerCase() === typed);
    if (byLabel) return byLabel;
    const byName = workers.filter((w) => w.full_name.trim().toLowerCase() === typed);
    return byName.length === 1 ? byName[0]! : null;
  }, [f.worker, workers]);
  const isNew = !editing && f.worker.trim().length >= 2 && !chosen;
  const total = MONEY.reduce((sum, [k]) => sum + (Number(f[k]) || 0), 0);
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  function openChange(next: boolean) {
    setOpen(next);
    if (next) {
      setF(row ? fromRow(row) : BLANK);
      setEditing(row ?? null);
      setError(null);
    }
  }

  function leaveWorker() {
    const existing = chosen && !editing ? rows.find((r) => r.employee_id === chosen.id) : null;
    if (existing) {
      setEditing(existing);
      setF(fromRow(existing));
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // An untouched site keeps its project, even one that has since been closed and is no longer listed.
    const projectId = editing?.project_id && f.site === editing.site
      ? editing.project_id
      : sites.find((s) => s.project_name.trim().toLowerCase() === f.site.trim().toLowerCase())?.id ?? null;
    const already = chosen && !editing ? rows.find((r) => r.employee_id === chosen.id) : null;
    if (already) return leaveWorker(); // submitted with Enter before the field lost focus
    setError(null);
    startTransition(async () => {
      const result = await saveDailyEntry({
        mode: editing ? 'set' : 'add',
        entry_date: date,
        employee_id: editing?.employee_id ?? chosen?.id ?? null,
        new_employee: isNew
          ? { full_name: f.worker, phone: f.phone || null, address: f.address || null, trade: f.trade, daily_wage: Number(f.wage) }
          : null,
        project_id: projectId,
        site_name: projectId ? null : f.site || null,
        work: f.work || null,
        days_planned: f.days ? Number(f.days) : null,
        coming_from: f.from || null,
        stay_details: f.stayDetails || null,
        notes: f.notes || null,
        transport: Number(f.transport) || 0,
        food: Number(f.food) || 0,
        stay: Number(f.stay) || 0,
        other: Number(f.other) || 0,
        advance: Number(f.advance) || 0,
      });
      if (!result.success) return setError(result.error);
      toast({ title: 'Saved', description: `${(chosen?.full_name ?? editing?.full_name ?? f.worker).trim()}, ${formatDay(date)}` });
      setOpen(false);
      router.refresh();
    });
  }

  const field = (k: keyof Fields, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`daily-${k}`}>{label}</Label>
      <Input id={`daily-${k}`} className="h-11 text-base" value={f[k]} onChange={set(k)} {...props} />
    </div>
  );
  const rupees = { type: 'number', min: 0, step: '0.01', inputMode: 'decimal' as const, placeholder: '0' };

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogTrigger asChild>{trigger ?? <Button size="lg" className="gap-2 text-base"><Plus className="h-5 w-5" /> Add worker&apos;s day</Button>}</DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Change ${editing.full_name}'s day` : 'Add a worker\'s day'}</DialogTitle>
          <DialogDescription>{formatDay(date)}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5">
          {!editing && (
            <div className="space-y-1.5">
              <Label htmlFor="daily-worker">Worker&apos;s name</Label>
              <Input id="daily-worker" list="daily-workers" autoComplete="off" required minLength={2} className="h-11 text-base"
                placeholder="Type the name" value={f.worker} onChange={set('worker')} onBlur={leaveWorker} />
              <datalist id="daily-workers">{workers.map((w) => <option key={w.id} value={labelOf(w)}>{w.trade}</option>)}</datalist>
              {chosen && <p className="text-sm text-muted-foreground">{chosen.full_name}, {chosen.trade}</p>}
            </div>
          )}

          {isNew && (
            <div className="space-y-3 rounded-md border bg-muted/40 p-3">
              <p className="text-sm font-medium">New worker. These are asked only once.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {field('wage', 'Daily wage (₹)', { ...rupees, required: true, min: 1 })}
                <div className="space-y-1.5">
                  <Label htmlFor="daily-trade">Main job</Label>
                  <select id="daily-trade" required value={f.trade} onChange={set('trade')} className="h-11 w-full rounded-md border border-input bg-background px-3 text-base">
                    <option value="">Choose</option>
                    {TRADES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
                {field('phone', 'Phone number', { type: 'tel', maxLength: 20 })}
                {field('address', 'Address', { maxLength: 200 })}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {field('site', 'Site', { list: 'daily-sites', autoComplete: 'off', maxLength: 120, placeholder: 'Where they worked' })}
            <datalist id="daily-sites">{sites.map((s) => <option key={s.id} value={s.project_name} />)}</datalist>
            {field('days', 'For how many days?', { type: 'number', min: 1, max: 365, inputMode: 'numeric' })}
            {field('work', 'Job that day', { maxLength: 80 })}
            {field('from', 'Coming from', { maxLength: 80 })}
          </div>

          <div className="space-y-3">
            <p className="text-sm font-semibold">Money spent on this worker that day</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {MONEY.map(([k, label]) => <div key={k}>{field(k, label, rupees)}</div>)}
            </div>
            <p className="text-sm">Total: <span className="font-semibold tabular-nums">{formatINR(total)}</span></p>
            {field('advance', 'Advance (₹), cut from wages later', rupees)}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {field('stayDetails', 'Where are they staying?', { maxLength: 120 })}
            {field('notes', 'Notes', { maxLength: 300 })}
          </div>

          {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" size="lg" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
