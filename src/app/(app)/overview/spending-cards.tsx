'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, FileDown, IndianRupee } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatINR } from '@/lib/calculations/currency';
import { cn } from '@/lib/utils';

export interface SpendingCard {
  key: 'today' | 'yesterday' | 'month';
  label: string;
  total: number;
  hint: string;
  /** goes on both /daily and the PDF, so the two always match the card */
  query: string;
  open: string;
  count: number;
  entries: { id: string; name: string; detail: string; href: string; total: number }[];
}

const rupees = (n: number) => formatINR(n, { decimals: 0 });
// Back, middle, front.
const PLACE = [
  'z-0 inset-x-5 top-0 bg-[#4a220f] text-white/90 hover:bg-[#5a2a13]',
  'z-10 inset-x-2.5 top-11 bg-[#33180c] hover:bg-[#432010]',
  'z-20 inset-x-0 top-[5.5rem] bg-[#1c100a] shadow-xl',
];

/** The card in front decides the entries listed and where PDF and Open go. */
export function SpendingCards({ cards }: { cards: SpendingCard[] }) {
  const [order, setOrder] = useState<SpendingCard['key'][]>(['month', 'yesterday', 'today']);
  const front = cards.find((c) => c.key === order[2])!;

  return (
    <Card className="ember flex flex-col text-white">
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="text-xl font-normal">Spending</CardTitle>
        <Link href="/finance" className="rounded-full border border-white/25 bg-white/15 px-4 py-2 text-sm hover:bg-white/25">See all</Link>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        <div className="relative h-[16.25rem]" role="group" aria-label="Choose a period">
          {cards.map((c) => {
            const place = order.indexOf(c.key);
            const isFront = place === 2;
            return (
              <button
                key={c.key}
                type="button"
                aria-pressed={isFront}
                onClick={() => !isFront && setOrder([...order.filter((k) => k !== c.key), c.key])}
                className={cn(
                  'absolute flex h-[10.75rem] flex-col rounded-2xl border border-white/15 px-5 pt-3 text-left transition-[top,left,right] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none',
                  PLACE[place]
                )}
              >
                <span className="flex w-full items-center justify-between">
                  <span>{c.label}</span>
                  {isFront ? <IndianRupee className="h-5 w-5" /> : <span>{rupees(c.total)}</span>}
                </span>
                {isFront && (
                  <>
                    <span className="mt-7 text-4xl">{rupees(c.total)}</span>
                    <span className="mt-1 text-sm text-white/80">{c.hint}</span>
                  </>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <a href={`/api/pdf/daily?${front.query}`} target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-white/30 bg-white/15 hover:bg-white/25"><FileDown className="h-4 w-4" /> PDF</a>
          <Link href={`/daily?${front.query}`} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#d4540f] font-medium hover:bg-[#c04a0b]"><ArrowUpRight className="h-4 w-4" /> {front.open}</Link>
        </div>

        <div className="mb-3 mt-5 flex items-center justify-between" aria-live="polite">
          <h2 className="text-lg">{front.label} <span className="text-sm text-white/70">· {front.count} {front.count === 1 ? 'entry' : 'entries'}</span></h2>
          {front.count > front.entries.length && <Link href={`/daily?${front.query}`} className="text-sm hover:underline">View all</Link>}
        </div>
        {front.entries.length === 0 && <p className="rounded-2xl bg-white/[0.07] px-4 py-8 text-center text-sm text-white/85">Nothing entered yet.</p>}
        <div key={front.key} className="max-h-[23.25rem] space-y-2.5 overflow-y-auto">
          {front.entries.map((e) => (
            <Link key={e.id} href={e.href} className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.07] p-2.5 hover:bg-white/[0.12]">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-lg text-[#ffb87a]" aria-hidden>{e.name.charAt(0).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{e.name}</span>
                <span className="block truncate text-sm text-white/70">{e.detail}</span>
              </span>
              <span className="shrink-0 pr-1">{rupees(e.total)}</span>
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
