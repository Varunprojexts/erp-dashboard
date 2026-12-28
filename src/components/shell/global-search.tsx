'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Search, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverAnchor } from '@/components/ui/popover';
import { globalSearch, type SearchResultGroup } from '@/lib/queries/global-search';

export function GlobalSearch() {
  const router = useRouter();
  const [query, setQuery] = React.useState('');
  const [groups, setGroups] = React.useState<SearchResultGroup[]>([]);
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const debounceRef = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  React.useEffect(() => {
    if (query.trim().length < 2) {
      setGroups([]);
      setOpen(false);
      return;
    }
    setLoading(true);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const results = await globalSearch(query);
      setGroups(results);
      setOpen(true);
      setLoading(false);
    }, 250);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function go(href: string) {
    setOpen(false);
    setQuery('');
    router.push(href);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="relative w-full min-w-0 max-w-sm">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          {loading && <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
          {!loading && !query && (
            <kbd className="pointer-events-none absolute right-1.5 top-1/2 hidden -translate-y-1/2 rounded-full border border-tint/10 bg-tint/[0.07] px-3 py-1.5 font-sans text-xs md:block">Ctrl + K</kbd>
          )}
          <Input
            ref={inputRef}
            aria-label="Search a worker, customer, project or invoice"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => groups.length > 0 && setOpen(true)}
            placeholder="Search"
            className="h-11 rounded-full pl-11"
          />
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="w-[min(26rem,calc(100vw-2rem))] max-h-96 overflow-y-auto p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {groups.length === 0 && (
          <p className="px-2 py-3 text-center text-sm text-muted-foreground">No matches for &quot;{query}&quot;</p>
        )}
        {groups.map((group) => (
          <div key={group.label} className="mb-1">
            <p className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</p>
            {group.items.map((item) => (
              <button
                key={item.id}
                onClick={() => go(item.href)}
                className="flex w-full flex-col items-start rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent"
              >
                <span className="font-medium">{item.title}</span>
                {item.subtitle && <span className="text-xs text-muted-foreground">{item.subtitle}</span>}
              </button>
            ))}
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}
