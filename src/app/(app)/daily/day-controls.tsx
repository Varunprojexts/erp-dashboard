'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { shiftDate } from '@/lib/daily/dates';
import { approveDay } from './actions';

export function DayPicker({ date, today }: { date: string; today: string }) {
  const router = useRouter();
  const go = (d: string) => d && router.push(`/daily?date=${d}`);
  return (
    <div className="flex items-center gap-1.5">
      <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => go(shiftDate(date, -1))}><ChevronLeft className="h-4 w-4" /></Button>
      <Input type="date" aria-label="Date" className="w-40" value={date} max={today} onChange={(e) => go(e.target.value)} />
      <Button variant="outline" size="icon" aria-label="Next day" disabled={date >= today} onClick={() => go(shiftDate(date, 1))}><ChevronRight className="h-4 w-4" /></Button>
      {date !== today && <Button variant="ghost" onClick={() => go(today)}>Today</Button>}
    </div>
  );
}

export function ApproveDayButton({ date }: { date: string }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();
  return (
    <Button
      variant="outline"
      className="gap-1.5"
      disabled={pending}
      onClick={() => startTransition(async () => {
        const result = await approveDay(date);
        toast(result.success
          ? { title: 'Day approved', description: 'Spending now counts in project costs, and attendance in payroll.' }
          : { title: 'Could not approve', description: result.error, variant: 'destructive' });
        router.refresh();
      })}
    >
      <Check className="h-4 w-4" /> {pending ? 'Approving…' : 'Approve this day'}
    </Button>
  );
}
