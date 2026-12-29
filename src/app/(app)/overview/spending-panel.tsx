'use client';

import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FadeBars, MonthsChart, SpendingChart } from '@/components/charts/overview-charts';
import { formatINR } from '@/lib/calculations/currency';
import { cn } from '@/lib/utils';
import type { DaySpend, MonthSpend } from './queries';

const MONTHS = 0;
const RANGES = [[MONTHS, 'Months'], [30, '30 days'], [14, '14 days'], [7, '7 days']] as const;
const KINDS = [['Transport', 'transport'], ['Food', 'food'], ['Stay', 'stay'], ['Other', 'other']] as const;
type Kind = 'total' | (typeof KINDS)[number][1];
const sum = (rows: Record<Kind, number>[], key: Kind) => rows.reduce((t, d) => t + d[key], 0);

/** The period buttons drive both graphs. `days` holds twice the longest period, so each can be compared with the one before it. */
export function SpendingPanel({ days, months, welcome, today }: { days: DaySpend[]; months: MonthSpend[]; welcome: ReactNode; today: ReactNode }) {
  // Opens on the months when nothing was entered lately but there are salaries to show.
  const [range, setRange] = useState<number>(() => (sum(days.slice(-30), 'total') === 0 && sum(months, 'total') > 0 ? MONTHS : 14));
  const monthly = range === MONTHS;
  const shown = monthly ? [] : days.slice(-range);
  const total = sum(monthly ? months : shown, 'total');
  const before = monthly ? 0 : sum(days.slice(-range * 2, -range), 'total');
  const change = before > 0 ? Math.round(((total - before) / before) * 100) : null;
  const kinds = [
    ...(monthly ? [{ name: 'Salaries', value: months.reduce((t, m) => t + m.salary, 0) }] : []),
    ...KINDS.map(([name, key]) => ({ name, value: sum(monthly ? months : shown, key) })),
  ];
  const top = Math.max(...kinds.map((k) => k.value));
  const counted = monthly ? months.filter((m) => m.total > 0).length : shown.filter((d) => d.workers > 0).length;
  const legend = monthly ? [['--chart', 'Salaries'], ['--chart-alt', 'Daily spending']] : [['--chart', 'Money spent'], ['--chart-good', 'Day has entries']];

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
              {RANGES.map(([r, name]) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={range === r}
                  onClick={() => setRange(r)}
                  className={cn('h-9 whitespace-nowrap rounded-full border px-3 text-sm sm:px-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    range === r ? 'border-tint/20 bg-tint/[0.12] font-medium' : 'border-transparent text-foreground/80 hover:bg-tint/[0.06]')}
                >
                  {name}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {monthly ? <MonthsChart months={months} /> : <SpendingChart key={range} days={shown} />}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
              <p className="text-muted-foreground">Average per {monthly ? 'month' : 'working day'} <span className="ml-1 font-medium text-foreground">{formatINR(counted ? total / counted : 0, { decimals: 0 })}</span></p>
              <p className="flex flex-wrap gap-x-5 gap-y-1">
                {legend.map(([color, name]) => <span key={name} className="flex items-center gap-2"><span className="h-3 w-3 rounded" style={{ background: `hsl(var(${color}))` }} />{name}</span>)}
              </p>
            </div>
            {monthly && <p className="mt-2 text-sm text-muted-foreground">Salaries are the full amount, before PF and PT are taken off.</p>}
          </CardContent>
        </Card>
        {welcome}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-normal">Where the money went</CardTitle>
            <p className="text-sm text-muted-foreground">Last {monthly ? '6 months' : `${range} days`}</p>
          </CardHeader>
          <CardContent>
            <FadeBars money empty={`No spending entered in these ${monthly ? 'months' : 'days'} yet.`} data={kinds.map((k) => ({ ...k, highlight: k.value === top }))} />
          </CardContent>
        </Card>
      </div>
      {today}
    </div>
  );
}
