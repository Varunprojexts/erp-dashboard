'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import type { Project } from '@/lib/types/database';

export const projectColumns: ColumnDef<Project & { customer_name?: string }>[] = [
  {
    accessorKey: 'project_name',
    header: () => <DataTableColumnHeader title="Project" sortKey="project_name" />,
    cell: ({ row }) => (
      <div>
        <div className="font-medium">{row.original.project_name}</div>
        <div className="text-xs text-muted-foreground">{row.original.project_code}</div>
      </div>
    ),
  },
  {
    accessorKey: 'customer_name',
    header: 'Customer',
    cell: ({ row }) => row.original.customer_name ?? '—',
  },
  { accessorKey: 'project_type', header: 'Type', cell: ({ row }) => <span className="capitalize">{row.original.project_type.replace('_', ' ')}</span> },
  {
    accessorKey: 'contract_value_excl_gst',
    header: () => <DataTableColumnHeader title="Contract value" sortKey="contract_value_excl_gst" className="justify-end" />,
    cell: ({ row }) => (
      <div className="text-right"><Currency amount={row.original.contract_value_excl_gst} /></div>
    ),
  },
  {
    accessorKey: 'progress_percent',
    header: 'Progress',
    cell: ({ row }) => `${row.original.progress_percent}%`,
  },
  {
    accessorKey: 'status',
    header: () => <DataTableColumnHeader title="Status" sortKey="status" />,
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];
