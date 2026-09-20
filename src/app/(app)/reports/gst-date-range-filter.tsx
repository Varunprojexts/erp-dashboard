'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function GstDateRangeFilter({ defaultFrom, defaultTo }: { defaultFrom: string; defaultTo: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [from, setFrom] = useState(searchParams.get('gst_from') ?? defaultFrom);
  const [to, setTo] = useState(searchParams.get('gst_to') ?? defaultTo);

  function apply() {
    const params = new URLSearchParams(searchParams.toString());
    params.set('gst_from', from);
    params.set('gst_to', to);
    router.push(`?${params.toString()}`);
  }

  return (
    <div className="flex items-end gap-2">
      <div><label className="text-xs text-muted-foreground">From</label><Input type="date" className="h-8" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
      <div><label className="text-xs text-muted-foreground">To</label><Input type="date" className="h-8" value={to} onChange={(e) => setTo(e.target.value)} /></div>
      <Button size="sm" onClick={apply}>Apply</Button>
    </div>
  );
}
