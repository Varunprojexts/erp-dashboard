'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { calculatePayrollPeriod, approvePayrollPeriod, lockPayrollPeriod } from '../actions';
import type { PayrollPeriodStatus } from '@/lib/types/database';
import { Calculator, CheckCircle2, Lock } from 'lucide-react';

export function PeriodActions({ periodId, status }: { periodId: string; status: PayrollPeriodStatus }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function run(fn: () => Promise<{ success: boolean; error?: string }>, successMsg: string) {
    startTransition(async () => {
      const result = await fn();
      if (result.success) {
        toast({ title: successMsg });
        router.refresh();
      } else {
        toast({ title: 'Action failed', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <div className="flex gap-2">
      {(status === 'draft' || status === 'calculated') && (
        <Button size="sm" variant="outline" disabled={pending} className="gap-1.5" onClick={() => run(() => calculatePayrollPeriod(periodId), 'Payroll calculated from approved attendance')}>
          <Calculator className="h-3.5 w-3.5" /> {status === 'draft' ? 'Calculate' : 'Recalculate'}
        </Button>
      )}
      {(status === 'calculated' || status === 'reviewed') && (
        <Button size="sm" disabled={pending} className="gap-1.5" onClick={() => run(() => approvePayrollPeriod(periodId), 'Payroll period approved')}>
          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
        </Button>
      )}
      {(status === 'approved' || status === 'partially_paid' || status === 'paid') && (
        <Button size="sm" variant="outline" disabled={pending} className="gap-1.5" onClick={() => run(() => lockPayrollPeriod(periodId), 'Payroll period locked')}>
          <Lock className="h-3.5 w-3.5" /> Lock
        </Button>
      )}
    </div>
  );
}
