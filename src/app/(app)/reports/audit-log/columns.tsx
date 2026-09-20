'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { Badge } from '@/components/ui/badge';
import { AuditDetailDialog } from './audit-detail-dialog';
import type { AuditLogWithActor } from './queries';

const ACTION_STYLE: Record<string, string> = {
  create: 'bg-success/15 text-success border-success/30',
  update: 'bg-primary/10 text-primary border-primary/30',
  reverse: 'bg-destructive/10 text-destructive border-destructive/30',
  delete: 'bg-destructive/10 text-destructive border-destructive/30',
  approve: 'bg-success/15 text-success border-success/30',
  archive: 'bg-muted text-muted-foreground border-border',
};

export const auditLogColumns: ColumnDef<AuditLogWithActor>[] = [
  {
    accessorKey: 'created_at',
    header: () => <DataTableColumnHeader title="When" sortKey="created_at" />,
    cell: ({ row }) => new Date(row.original.created_at).toLocaleString('en-IN'),
  },
  {
    accessorKey: 'actor_name',
    header: 'By',
  },
  {
    accessorKey: 'action',
    header: () => <DataTableColumnHeader title="Action" sortKey="action" />,
    cell: ({ row }) => <Badge variant="outline" className={ACTION_STYLE[row.original.action] ?? ''}>{row.original.action}</Badge>,
  },
  {
    accessorKey: 'table_name',
    header: () => <DataTableColumnHeader title="Table" sortKey="table_name" />,
  },
  {
    accessorKey: 'record_id',
    header: 'Record',
    cell: ({ row }) => (row.original.record_id ? <span className="text-xs text-muted-foreground">{row.original.record_id.slice(0, 8)}…</span> : '—'),
  },
  {
    accessorKey: 'reason',
    header: 'Reason',
    cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.reason ?? '—'}</span>,
  },
  {
    id: 'details',
    header: '',
    cell: ({ row }) => <AuditDetailDialog log={row.original} />,
  },
];
