'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const ACTIONS = ['create', 'update', 'approve', 'reopen', 'reverse', 'archive', 'restore', 'upload', 'download', 'login', 'export', 'delete'];

function useFilterParam(key: string) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const value = searchParams.get(key) ?? 'all';
  function onChange(v: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (v === 'all') params.delete(key);
    else params.set(key, v);
    params.set('page', '1');
    router.push(`?${params.toString()}`);
  }
  return { value, onChange };
}

export function TableNameFilter({ tableNames }: { tableNames: string[] }) {
  const { value, onChange } = useFilterParam('table');
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-44 text-sm"><SelectValue placeholder="All tables" /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All tables</SelectItem>
        {tableNames.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export function ActionFilter() {
  const { value, onChange } = useFilterParam('action');
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-40 text-sm"><SelectValue placeholder="All actions" /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All actions</SelectItem>
        {ACTIONS.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
