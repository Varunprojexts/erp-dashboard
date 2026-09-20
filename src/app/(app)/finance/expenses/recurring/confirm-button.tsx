'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import { confirmRecurringExpense, setRecurringTemplateActive } from './actions';

export function ConfirmRecurringExpenseButton({ templateId }: { templateId: string }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function confirm() {
    startTransition(async () => {
      const result = await confirmRecurringExpense(templateId);
      if (result.success) {
        toast({ title: 'Expense created', description: 'Submitted for the normal approve → pay flow.' });
        router.refresh();
      } else {
        toast({ title: 'Could not confirm', description: result.error, variant: 'destructive' });
      }
    });
  }

  return (
    <Button size="sm" disabled={pending} onClick={confirm}>
      {pending ? 'Confirming…' : 'Confirm due expense'}
    </Button>
  );
}

export function RecurringTemplateActiveToggle({ templateId, isActive }: { templateId: string; isActive: boolean }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const { toast } = useToast();

  function toggle(checked: boolean) {
    startTransition(async () => {
      const result = await setRecurringTemplateActive(templateId, checked);
      if (result.success) router.refresh();
      else toast({ title: 'Could not update', description: result.error, variant: 'destructive' });
    });
  }

  return <Switch checked={isActive} disabled={pending} onCheckedChange={toggle} />;
}
