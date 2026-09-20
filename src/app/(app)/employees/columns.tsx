'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import type { Employee } from '@/lib/types/database';

export const employeeColumns: ColumnDef<Employee>[] = [
  {
    accessorKey: 'full_name',
    header: () => <DataTableColumnHeader title="Employee" sortKey="full_name" />,
    cell: ({ row }) => (
      <div>
        <div className="font-medium">{row.original.full_name}</div>
        <div className="text-xs text-muted-foreground">{row.original.employee_code}</div>
      </div>
    ),
  },
  { accessorKey: 'trade', header: 'Trade' },
  {
    accessorKey: 'phone',
    header: 'Phone',
    cell: ({ row }) => row.original.phone ?? <span className="text-muted-foreground">—</span>,
  },
  {
    accessorKey: 'wage_method',
    header: 'Wage',
    cell: ({ row }) => (
      <span className="capitalize">
        {row.original.wage_method} · <Currency amount={row.original.base_rate} />
      </span>
    ),
  },
  {
    accessorKey: 'status',
    header: () => <DataTableColumnHeader title="Status" sortKey="status" />,
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];
