'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export function DataTableColumnHeader({
  title,
  sortKey,
  className,
}: {
  title: string;
  /** the URL `sort` value this column corresponds to; omit for a non-sortable header */
  sortKey?: string;
  className?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  if (!sortKey) {
    return <span className={className}>{title}</span>;
  }

  const currentSort = searchParams.get('sort');
  const currentDir = searchParams.get('dir') === 'asc' ? 'asc' : 'desc';
  const active = currentSort === sortKey;

  function toggle() {
    const params = new URLSearchParams(searchParams.toString());
    params.set('sort', sortKey!);
    params.set('dir', active && currentDir === 'asc' ? 'desc' : 'asc');
    params.set('page', '1');
    router.push(`?${params.toString()}`);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className={cn('flex items-center gap-1 hover:text-foreground', active && 'text-foreground', className)}
    >
      {title}
      {active ? (
        currentDir === 'asc' ? (
          <ArrowUp className="h-3.5 w-3.5" />
        ) : (
          <ArrowDown className="h-3.5 w-3.5" />
        )
      ) : (
        <ChevronsUpDown className="h-3.5 w-3.5 opacity-40" />
      )}
    </button>
  );
}
