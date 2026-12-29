'use client';

import { useId, useState, type ReactNode } from 'react';
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatINR } from '@/lib/calculations/currency';
import { statusLabel } from '@/components/status-badge';
import { cn } from '@/lib/utils';

// Colours come from globals.css, so every chart follows the light and dark modes.
const ORANGE = 'hsl(var(--chart))';
const LINE = 'hsl(var(--chart-line))';
const CREAM = 'hsl(var(--chart-alt))';
const GREEN = 'hsl(var(--chart-good))';
const INK = 'hsl(var(--foreground))';
const QUIET = 'hsl(var(--muted-foreground))';
const TICK = { fontSize: 12, fill: QUIET };

const rupees = (n: number) => formatINR(n, { decimals: 0 });
const compact = (n: number) =>
  n >= 10_000_000 ? `${+(n / 10_000_000).toFixed(1)}Cr` : n >= 100_000 ? `${+(n / 100_000).toFixed(1)}L` : n >= 10_000 ? `${+(n / 1000).toFixed(1)}K` : n.toLocaleString('en-IN');

const useSvgId = () => useId().replace(/:/g, '');
const Empty = ({ children }: { children: ReactNode }) => (
  <p className="flex h-56 items-center justify-center px-4 text-center text-sm text-muted-foreground">{children}</p>
);

export interface SpendDay { date: string; label: string; total: number; workers: number }

const BUBBLE_W = 132;
const BUBBLE_H = 52;

/** The glowing dot with its bubble. The bubble slides sideways near the edges so it is never cut off. */
function Marker({ cx = 0, cy = 0, index = 0, payload, count }: { cx?: number; cy?: number; index?: number; payload?: SpendDay; count: number }) {
  if (!payload) return <g />;
  const x = cx - BUBBLE_W * (count > 1 ? 0.1 + 0.8 * (index / (count - 1)) : 0.5);
  const y = cy - BUBBLE_H - 16;
  return (
    <g pointerEvents="none">
      <circle cx={cx} cy={cy} r={16} fill={INK} opacity={0.12} />
      <circle cx={cx} cy={cy} r={9} fill={INK} opacity={0.22} />
      <circle cx={cx} cy={cy} r={4.5} fill={INK} />
      <path d={`M${cx - 7} ${y + BUBBLE_H - 1}h14l-7 8z`} fill={INK} />
      <rect x={x} y={y} width={BUBBLE_W} height={BUBBLE_H} rx={13} fill={INK} />
      <text x={x + 13} y={y + 21} fontSize={12} fill="hsl(var(--background))" opacity={0.75}>{`${payload.label} · ${payload.workers} worker${payload.workers === 1 ? '' : 's'}`}</text>
      <text x={x + 13} y={y + 40} fontSize={15} fontWeight={600} fill="hsl(var(--background))">{rupees(payload.total)}</text>
    </g>
  );
}

const hoveredIndex = (e: { activeTooltipIndex?: number | string | null }) => (e.activeTooltipIndex == null ? null : Number(e.activeTooltipIndex));

// Kept outside the chart: with new ones on every render, Recharts jumps back to the default point.
const noBox = () => null;
const GUIDE = { stroke: 'hsl(var(--tint) / 0.25)' };

export function SpendingChart({ days }: { days: SpendDay[] }) {
  const id = useSvgId();
  const [hovered, setHovered] = useState<number | null>(null);
  const [visit, setVisit] = useState(0);
  if (!days.some((d) => d.total > 0)) return <Empty>No spending entered in these days yet.</Empty>;
  const latest = days.reduce((found, d, i) => (d.total > 0 ? i : found), 0);
  const at = hovered !== null && hovered < days.length ? hovered : latest;
  const trail = Math.max(2, Math.round(days.length / 5));
  // A function, not a field in the data: new data would make the chart forget where the pointer is.
  const lit = (d: SpendDay) => { const i = days.indexOf(d); return i <= at && i >= at - trail ? d.total : null; };
  return (
    <div>
      <ResponsiveContainer width="100%" height={270}>
        <ComposedChart key={visit} data={days} margin={{ top: 72, right: 0, left: 0, bottom: 0 }} onMouseMove={(e) => setHovered(hoveredIndex(e))} onMouseLeave={() => { setHovered(null); setVisit(visit + 1); /* a fresh chart, back on the latest day */ }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={ORANGE} stopOpacity={0.7} />
              <stop offset="1" stopColor={ORANGE} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="hsl(var(--tint) / 0.1)" strokeDasharray="4 5" />
          <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} minTickGap={18} height={26} />
          <YAxis orientation="right" tick={TICK} tickLine={false} axisLine={false} width={50} tickCount={5} tickFormatter={(n: number) => `₹${compact(n)}`} />
          <Tooltip defaultIndex={latest} content={noBox} cursor={GUIDE} />
          {/* Draws nothing: a bar makes each day a slot, so points line up with their dates and the strip below. */}
          <Bar dataKey="workers" yAxisId="slots" fill="none" isAnimationActive={false} />
          <YAxis yAxisId="slots" hide />
          <Area
            type="linear"
            dataKey="total"
            stroke={LINE}
            strokeWidth={2}
            fill={`url(#${id})`}
            isAnimationActive={false}
            activeDot={false}
          />
          {/* The lit stretch that leads up to the marker. */}
          <Line type="linear" dataKey={lit} stroke={INK} strokeWidth={2} strokeLinecap="round" dot={false} activeDot={false} isAnimationActive={false} style={{ filter: `drop-shadow(0 0 5px ${LINE})` }} />
          {/* Draws only the marker. Last, so its bubble is on top of both lines. */}
          <Line
            dataKey="total"
            stroke="none"
            dot={false}
            isAnimationActive={false}
            activeDot={(p: object) => {
              const { key, ...rest } = p as { key?: string };
              return <Marker key={key} {...rest} count={days.length} />;
            }}
          />
        </ComposedChart>
      </ResponsiveContainer>
      <div className="mr-[50px] mt-1 flex gap-1" aria-hidden>
        {days.map((d, i) => <span key={d.date} className={cn('h-1.5 flex-1 rounded-full transition-opacity', d.workers ? 'bg-[hsl(var(--chart-good))]' : 'bg-tint/10', d.workers && i !== at && 'opacity-45')} />)}
      </div>
    </div>
  );
}

export interface SpendMonth { date: string; label: string; name: string; salary: number; daily: number; total: number }

function MonthBubble({ active, payload }: { active?: boolean; payload?: { payload: SpendMonth }[] }) {
  const m = payload?.[0]?.payload;
  if (!active || !m) return null;
  return (
    <div className="min-w-44 rounded-xl border bg-popover px-3 py-2.5 text-sm text-popover-foreground shadow-lg">
      <p className="mb-1 text-muted-foreground">{m.name}</p>
      {([['Salaries', m.salary, ORANGE], ['Daily spending', m.daily, CREAM]] as const).map(([name, value, color]) => (
        <p key={name} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />{name}<span className="ml-auto pl-4 font-medium">{rupees(value)}</span></p>
      ))}
      <p className="mt-1 flex justify-between border-t pt-1"><span>Total</span><span className="font-medium">{rupees(m.total)}</span></p>
    </div>
  );
}

/**
 * One see-through bar a month: salaries, with that month's daily spending on top. The month under
 * the pointer, or else the most expensive one, stands out and has its total in green.
 */
export function MonthsChart({ months }: { months: SpendMonth[] }) {
  const id = useSvgId();
  const [hovered, setHovered] = useState<number | null>(null);
  if (!months.some((m) => m.total > 0)) return <Empty>No salaries or daily spending in these months yet.</Empty>;
  const at = hovered ?? months.reduce((found, m, i) => (m.total > months[found]!.total ? i : found), 0);
  const shape = (p: unknown) => {
    const { x = 0, y = 0, width = 0, height = 0, payload } = p as { x?: number; y?: number; width?: number; height?: number; payload?: SpendMonth };
    if (!payload || payload.total <= 0) return <g />;
    const lit = months[at]?.date === payload.date;
    const daily = (height * payload.daily) / payload.total;
    const salary = height - daily;
    const top = y + daily;
    return (
      <g>
        <g opacity={lit ? 1 : 0.6}>
          {salary > 0 && <rect x={x} y={top} width={width} height={salary} rx={Math.min(5, salary / 2)} fill={`url(#${id}s)`} />}
          {salary > 0 && <rect x={x} y={top} width={width} height={3} rx={1.5} fill={ORANGE} />}
          {daily > 0 && <rect x={x} y={y} width={width} height={Math.max(0, daily - 2)} rx={Math.min(5, daily / 2)} fill={`url(#${id}d)`} />}
          {daily > 0 && <rect x={x} y={y} width={width} height={Math.min(3, daily)} rx={1.5} fill={CREAM} />}
        </g>
        <BarTotal mid={x + width / 2} y={y} text={`₹${compact(payload.total)}`} lit={lit} />
      </g>
    );
  };
  return (
    <ResponsiveContainer width="100%" height={279}>
      <BarChart data={months} margin={{ top: 36, right: 0, left: 0, bottom: 0 }} barCategoryGap="4%" onMouseMove={(e) => setHovered(hoveredIndex(e))} onMouseLeave={() => setHovered(null)}>
        <defs>
          <Fade id={`${id}s`} color={ORANGE} from={0.5} />
          <Fade id={`${id}d`} color={CREAM} from={0.5} to={0.2} />
        </defs>
        <CartesianGrid stroke="hsl(var(--tint) / 0.1)" strokeDasharray="4 5" vertical={false} />
        <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} interval={0} height={26} />
        <YAxis orientation="right" tick={TICK} tickLine={false} axisLine={false} width={50} tickCount={5} tickFormatter={(n: number) => `₹${compact(n)}`} />
        <Tooltip content={<MonthBubble />} cursor={false} />
        <Bar dataKey="total" maxBarSize={96} shape={shape} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

const shortRupees = (n: number) => (n >= 100_000 ? `₹${compact(n)}` : rupees(n));

const Fade = ({ id, color, from, to = 0 }: { id: string; color: string; from: number; to?: number }) => (
  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stopColor={color} stopOpacity={from} />
    <stop offset="1" stopColor={color} stopOpacity={to} />
  </linearGradient>
);

/** The number above a bar; the bar that stands out has it in a green pill. */
function BarTotal({ mid, y, text, lit = false }: { mid: number; y: number; text: string; lit?: boolean }) {
  const pill = Math.max(46, text.length * 8 + 18);
  return (
    <>
      {lit && <rect x={mid - pill / 2} y={y - 32} width={pill} height={24} rx={9} fill={GREEN} />}
      <text x={mid} y={y - 15} textAnchor="middle" fontSize={13} fontWeight={500} fill={lit ? 'hsl(var(--success-foreground))' : INK}>{text}</text>
    </>
  );
}

interface BarItem { name: string; value: number; highlight?: boolean }
interface BarShape { x?: number; y?: number; width?: number; height?: number; payload?: BarItem }

/** Bars that fade out downwards, each with its number on top; one can be picked out in green. */
export function FadeBars({ data, money = false, empty, height = 250 }: { data: BarItem[]; money?: boolean; empty: string; height?: number }) {
  const id = useSvgId();
  if (!data.some((d) => d.value > 0)) return <Empty>{empty}</Empty>;
  const show = (n: number) => (money ? shortRupees(n) : n.toLocaleString('en-IN'));
  const shape = (p: unknown) => {
    const { x = 0, y = 0, width = 0, height: h = 0, payload } = p as BarShape;
    if (!payload) return <g />;
    return (
      <g>
        <rect x={x} y={y} width={width} height={h} rx={5} fill={`url(#${id}${payload.highlight ? 'g' : 'o'})`} />
        <rect x={x} y={y} width={width} height={3} rx={1.5} fill={payload.highlight ? GREEN : ORANGE} />
        <BarTotal mid={x + width / 2} y={y} text={show(payload.value)} lit={payload.highlight} />
      </g>
    );
  };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 36, right: 0, left: 0, bottom: 0 }} barCategoryGap="4%">
        <defs>
          <Fade id={`${id}o`} color={ORANGE} from={0.35} />
          <Fade id={`${id}g`} color={GREEN} from={0.6} />
        </defs>
        <XAxis dataKey="name" tick={TICK} tickLine={false} axisLine={false} interval={0} />
        <YAxis hide domain={[0, 'dataMax']} />
        <Bar dataKey="value" maxBarSize={96} shape={shape} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function WorkersTodayChart({ assigned, available, absent }: { assigned: number; available: number; absent: number }) {
  return (
    <FadeBars
      empty="No workers yet."
      data={[
        { name: 'Assigned', value: assigned, highlight: assigned > 0 },
        { name: 'Available', value: available },
        { name: 'Absent', value: absent },
      ]}
    />
  );
}

export function ProjectStatusChart({ counts }: { counts: Record<string, number> }) {
  const data = Object.entries(counts).map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count);
  if (data.length === 0) return <Empty>No projects yet.</Empty>;
  const max = data[0]!.count;
  return (
    <ul className="space-y-4 pt-3">
      {data.map(({ status, count }) => (
        <li key={status}>
          <div className="mb-1.5 flex justify-between text-sm"><span className="text-muted-foreground">{statusLabel(status)}</span><span className="font-medium">{count}</span></div>
          <div className="h-2 rounded-full bg-tint/[0.08]">
            <div className="h-2 rounded-full" style={{ width: `${(count / max) * 100}%`, background: `linear-gradient(90deg, transparent -30%, ${status === 'active' ? GREEN : ORANGE})` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ReceivablesAgingChart({
  aging,
}: {
  aging: { not_due: number; overdue_0_30: number; overdue_31_60: number; overdue_61_90: number; overdue_90_plus: number };
}) {
  return (
    <FadeBars
      money
      empty="Nobody owes you money right now."
      data={[
        { name: 'Not due', value: aging.not_due, highlight: aging.not_due > 0 },
        { name: '0–30', value: aging.overdue_0_30 },
        { name: '31–60', value: aging.overdue_31_60 },
        { name: '61–90', value: aging.overdue_61_90 },
        { name: '90+', value: aging.overdue_90_plus },
      ]}
    />
  );
}
