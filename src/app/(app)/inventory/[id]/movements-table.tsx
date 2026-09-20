import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { formatIndianNumber } from '@/lib/calculations/currency';
import type { InventoryMovement } from '@/lib/types/database';

type Row = InventoryMovement & {
  project_name: string | null;
  project_code: string | null;
  employee_name: string | null;
  employee_code: string | null;
};

const INCREASES = new Set(['purchase', 'return', 'transfer']);

export function MovementsTable({ movements }: { movements: Row[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Type</TableHead>
          <TableHead className="text-right">Quantity</TableHead>
          <TableHead>Where</TableHead>
          <TableHead>Reason</TableHead>
          <TableHead className="text-right">Value</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {movements.length === 0 && (
          <TableRow><TableCell colSpan={6} className="h-24 text-center text-sm text-muted-foreground">No movements recorded yet.</TableCell></TableRow>
        )}
        {movements.map((m) => (
          <TableRow key={m.id}>
            <TableCell>{new Date(m.movement_date).toLocaleDateString('en-IN')}</TableCell>
            <TableCell><StatusBadge status={m.movement_type} /></TableCell>
            <TableCell className={`text-right font-medium ${INCREASES.has(m.movement_type) ? 'text-success' : ''}`}>
              {INCREASES.has(m.movement_type) ? '+' : '−'}{formatIndianNumber(m.quantity)}
            </TableCell>
            <TableCell className="text-sm text-muted-foreground">
              {m.project_name ? `${m.project_name} (${m.project_code})` : m.employee_name ? `${m.employee_name} · ${m.employee_code}` : '—'}
              {m.from_location && m.to_location ? ` — ${m.from_location} → ${m.to_location}` : ''}
            </TableCell>
            <TableCell className="max-w-xs truncate text-sm text-muted-foreground">{m.reason ?? '—'}</TableCell>
            <TableCell className="text-right">{m.total_cost != null ? <Currency amount={m.total_cost} /> : '—'}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
