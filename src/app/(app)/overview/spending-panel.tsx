'use client';

import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FadeBars, SpendingChart } from '@/components/charts/overview-charts';
import { formatINR } from '@/lib/calculations/currency';
import { cn } from '@/lib/utils';
import type { DaySpend } from './queries';

const RANGES = [30, 14, 7] as const;
const KINDS = [['Transport', 'transport'], ['Food', 'food'], ['Stay', 'stay'], ['Other', 'other']] as const;
const sum = (days: DaySpend[], key: 'total' | (typeof KINDS)[number][1]) => days.reduce((t, d) => t + d[key], 0);

/** The period buttons drive both graphs. `days` holds twice the longest period, so each can be compared with the one before it. */
export function SpendingPanel({ days, welcome, today }: { days: DaySpend[]; welcome: ReactNode; today: ReactNode }) {
  const [range, setRange] = useState<number>(14);
  const shown = days.slice(-range);
  const total = sum(shown, 'total');
  const before = sum(days.slice(-range * 2, -range), 'total');
  const change = before > 0 ? Math.round(((total - before) / before) * 100) : null;
  const kinds = KINDS.map(([name, key]) => ({ name, value: sum(shown, key) }));
  const top = Math.max(...kinds.map((k) => k.value));
  const worked = shown.filter((d) => d.workers > 0).length;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="grid min-w-0 grid-cols-1 content-start gap-4 md:grid-cols-[2fr_3fr]">
        <Card className="md:col-span-2">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-normal">Money spent on workers</CardTitle>
              <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3">
                <span className="text-3xl">{formatINR(total, { decimals: 0 })}</span>
                {change !== null && (
                  <span className="flex items-center gap-1 text-sm text-muted-foreground">
                    {change >= 0 ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
                    {Math.abs(change)}% {change >= 0 ? 'more' : 'less'} than the {range} days before
                  </span>
                )}
              </p>
            </div>
            <div className="flex rounded-full bg-tint/[0.05] p-1" role="group" aria-label="Period">
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={range === r}
                  onClick={() => setRange(r)}
                  className={cn('h-9 rounded-full border px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    range === r ? 'border-tint/20 bg-tint/[0.12] font-medium' : 'border-transparent text-foreground/80 hover:bg-tint/[0.06]')}
                >
                  {r} days
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            <SpendingChart days={shown} />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
              <p className="text-muted-foreground">Average per working day <span className="ml-1 font-medium text-foreground">{formatINR(worked ? total / worked : 0, { decimals: 0 })}</span></p>
              <p className="flex flex-wrap gap-x-5 gap-y-1">
                <span className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-[hsl(var(--chart))]" />Money spent</span>
                <span className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-[hsl(var(--chart-good))]" />Day has entries</span>
              </p>
            </div>
          </CardContent>
        </Card>
        {welcome}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-normal">Where the money went</CardTitle>
            <p className="text-sm text-muted-foreground">Last {range} days</p>
          </CardHeader>
          <CardContent>
            <FadeBars money empty="No spending entered in these days yet." data={kinds.map((k) => ({ ...k, highlight: k.value === top }))} />
          </CardContent>
        </Card>
      </div>
      {today}
    </div>
  );
}
