'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { StatusBadge } from '@/components/status-badge';
import type { ProjectAssignment } from '@/lib/types/database';

type Row = ProjectAssignment & { employee_name: string; employee_code: string; project_name: string; project_code: string };

export const scheduleColumns: ColumnDef<Row>[] = [
  {
    accessorKey: 'employee_name',
    header: 'Worker',
    cell: ({ row }) => (
      <div>
        <div className="font-medium">{row.original.employee_name}</div>
        <div className="text-xs text-muted-foreground">{row.original.employee_code}</div>
      </div>
    ),
  },
  {
    accessorKey: 'project_name',
    header: 'Project',
    cell: ({ row }) => (
      <div>
        <div>{row.original.project_name}</div>
        <div className="text-xs text-muted-foreground">{row.original.project_code}</div>
      </div>
    ),
  },
  { accessorKey: 'trade_at_assignment', header: 'Trade' },
  { accessorKey: 'shift', header: 'Shift', cell: ({ row }) => row.original.shift ?? '—' },
  {
    accessorKey: 'start_date',
    header: 'Period',
    cell: ({ row }) => (
      <span>
        {new Date(row.original.start_date).toLocaleDateString('en-IN')} –{' '}
        {row.original.end_date ? new Date(row.original.end_date).toLocaleDateString('en-IN') : 'ongoing'}
      </span>
    ),
  },
  { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];
