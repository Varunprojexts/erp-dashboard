'use client';

import { useTransition } from 'react';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import { setBotSenderActive } from './actions';

export function SenderToggle({ id, name, isActive }: { id: string; name: string; isActive: boolean }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  return (
    <Switch
      aria-label={`Allow ${name} to use the bot`}
      checked={isActive}
      disabled={pending}
      onCheckedChange={(checked) => startTransition(async () => {
        const result = await setBotSenderActive(id, checked);
        if (!result.success) toast({ title: 'Could not change this person', description: result.error, variant: 'destructive' });
      })}
    />
  );
}
