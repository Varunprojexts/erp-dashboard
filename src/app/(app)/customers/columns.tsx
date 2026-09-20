'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import type { Customer } from '@/lib/types/database';

export const customerColumns: ColumnDef<Customer>[] = [
  {
    accessorKey: 'display_name',
    header: () => <DataTableColumnHeader title="Customer" sortKey="display_name" />,
    cell: ({ row }) => (
      <div>
        <div className="font-medium">{row.original.display_name}</div>
        <div className="text-xs text-muted-foreground">{row.original.legal_name}</div>
      </div>
    ),
  },
  {
    accessorKey: 'gstin',
    header: 'GSTIN',
    cell: ({ row }) => row.original.gstin ?? <span className="text-muted-foreground">—</span>,
  },
  {
    accessorKey: 'billing_city',
    header: 'Location',
    cell: ({ row }) => [row.original.billing_city, row.original.billing_state].filter(Boolean).join(', ') || '—',
  },
  {
    accessorKey: 'payment_terms_days',
    header: 'Terms',
    cell: ({ row }) => `${row.original.payment_terms_days} days`,
  },
  {
    accessorKey: 'opening_balance',
    header: () => <DataTableColumnHeader title="Opening balance" sortKey="opening_balance" className="justify-end" />,
    cell: ({ row }) => (
      <div className="text-right">
        <Currency amount={row.original.opening_balance} />
      </div>
    ),
  },
  {
    accessorKey: 'status',
    header: () => <DataTableColumnHeader title="Status" sortKey="status" />,
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];
