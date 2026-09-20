'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatINR } from '@/lib/calculations/currency';
import { statusLabel } from '@/components/status-badge';

const STATUS_COLORS: Record<string, string> = {
  draft: '#94a3b8',
  awaiting_approval: '#f59e0b',
  upcoming: '#3b82f6',
  active: '#16a34a',
  on_hold: '#f59e0b',
  at_risk: '#dc2626',
  completed: '#0ea5e9',
  closed: '#64748b',
  cancelled: '#ef4444',
};

export function ProjectStatusChart({ counts }: { counts: Record<string, number> }) {
  const data = Object.entries(counts).map(([status, count]) => ({ status: statusLabel(status), rawStatus: status, count }));

  if (data.length === 0) {
    return <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">No projects yet.</p>;
  }

  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} layout="vertical" margin={{ left: 16, right: 16 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
        <YAxis type="category" dataKey="status" width={110} tick={{ fontSize: 11 }} />
        <Tooltip />
        <Bar dataKey="count" radius={[0, 4, 4, 0]}>
          {data.map((entry) => (
            <Cell key={entry.rawStatus} fill={STATUS_COLORS[entry.rawStatus] ?? '#64748b'} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

const AGING_COLORS = ['#16a34a', '#eab308', '#f59e0b', '#f97316', '#dc2626'];

export function ReceivablesAgingChart({
  aging,
}: {
  aging: { not_due: number; overdue_0_30: number; overdue_31_60: number; overdue_61_90: number; overdue_90_plus: number };
}) {
  const data = [
    { bucket: 'Not due', value: aging.not_due },
    { bucket: '0–30d', value: aging.overdue_0_30 },
    { bucket: '31–60d', value: aging.overdue_31_60 },
    { bucket: '61–90d', value: aging.overdue_61_90 },
    { bucket: '90d+', value: aging.overdue_90_plus },
  ];

  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) {
    return <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">No outstanding receivables.</p>;
  }

  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ left: 8, right: 8 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatINR(v, { withSymbol: false, decimals: 0 })} width={70} />
        <Tooltip formatter={(v: number) => formatINR(v)} />
        <Bar dataKey="value" radius={[4, 4, 0, 0]}>
          {data.map((_, i) => (
            <Cell key={i} fill={AGING_COLORS[i]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function WorkersTodayChart({
  assigned,
  available,
  absent,
}: {
  assigned: number;
  available: number;
  absent: number;
}) {
  const data = [
    { name: 'Assigned', value: assigned, color: '#16a34a' },
    { name: 'Available', value: available, color: '#3b82f6' },
    { name: 'Absent', value: absent, color: '#dc2626' },
  ].filter((d) => d.value > 0);

  if (data.length === 0) {
    return <p className="flex h-56 items-center justify-center text-sm text-muted-foreground">No workforce data yet.</p>;
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}>
          {data.map((entry) => (
            <Cell key={entry.name} fill={entry.color} />
          ))}
        </Pie>
        <Tooltip />
      </PieChart>
    </ResponsiveContainer>
  );
}
