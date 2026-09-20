'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { statusLabel } from '@/components/status-badge';
import { LEAD_STAGES } from '@/lib/validation/lead';

export function StageFilter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const stage = searchParams.get('stage') ?? 'all';

  function onChange(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === 'all') params.delete('stage');
    else params.set('stage', value);
    params.set('page', '1');
    router.push(`?${params.toString()}`);
  }

  return (
    <Select value={stage} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-44 text-sm"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All stages</SelectItem>
        {LEAD_STAGES.map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
