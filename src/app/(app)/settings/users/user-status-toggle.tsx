'use client';

import { useTransition } from 'react';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import { setUserActive } from '../actions';

export function UserStatusToggle({ userId, isActive }: { userId: string; isActive: boolean }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();

  return (
    <Switch
      checked={isActive}
      disabled={pending}
      onCheckedChange={(checked) =>
        startTransition(async () => {
          const result = await setUserActive(userId, checked);
          if (!result.success) {
            toast({ title: 'Could not update user', description: result.error, variant: 'destructive' });
          }
        })
      }
    />
  );
}
