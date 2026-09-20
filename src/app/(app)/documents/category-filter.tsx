'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DOCUMENT_CATEGORIES } from '@/lib/validation/document';

export function CategoryFilter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const current = searchParams.get('category') ?? 'all';

  function onChange(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === 'all') params.delete('category');
    else params.set('category', value);
    params.set('page', '1');
    router.push(`?${params.toString()}`);
  }

  return (
    <Select value={current} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-44 text-sm"><SelectValue placeholder="All categories" /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All categories</SelectItem>
        {DOCUMENT_CATEGORIES.map((c) => <SelectItem key={c} value={c} className="capitalize">{c.replace('_', ' ')}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
