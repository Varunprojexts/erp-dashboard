'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import type { AdvanceWithCustomer } from './queries';

export const advanceColumns: ColumnDef<AdvanceWithCustomer>[] = [
  {
    accessorKey: 'customer_name',
    header: 'Customer',
    cell: ({ row }) => (
      <div>
        <div>{row.original.customer_name}</div>
        {row.original.project_name && <div className="text-xs text-muted-foreground">{row.original.project_name}</div>}
      </div>
    ),
  },
  {
    accessorKey: 'advance_date',
    header: () => <DataTableColumnHeader title="Date" sortKey="advance_date" />,
    cell: ({ row }) => new Date(row.original.advance_date).toLocaleDateString('en-IN'),
  },
  {
    accessorKey: 'amount',
    header: () => <DataTableColumnHeader title="Amount" sortKey="amount" className="justify-end" />,
    cell: ({ row }) => <div className="text-right"><Currency amount={row.original.amount} /></div>,
  },
  {
    accessorKey: 'balance',
    header: () => <DataTableColumnHeader title="Balance" sortKey="balance" className="justify-end" />,
    cell: ({ row }) => <div className="text-right"><Currency amount={row.original.balance} /></div>,
  },
  {
    accessorKey: 'status',
    header: () => <DataTableColumnHeader title="Status" sortKey="status" />,
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];
