'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { statusLabel } from '@/components/status-badge';

const PROJECT_STATUSES = ['draft', 'awaiting_approval', 'upcoming', 'active', 'on_hold', 'at_risk', 'completed', 'closed', 'cancelled'] as const;

export function ProjectStatusFilter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const status = searchParams.get('status') ?? 'all';

  function onChange(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === 'all') params.delete('status');
    else params.set('status', value);
    router.push(`?${params.toString()}`);
  }

  return (
    <Select value={status} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-44 text-sm"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All statuses</SelectItem>
        {PROJECT_STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
