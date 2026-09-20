'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { Currency } from '@/components/currency';
import { statusLabel } from '@/components/status-badge';
import type { PaymentWithCustomer } from './queries';

export const paymentColumns: ColumnDef<PaymentWithCustomer>[] = [
  {
    accessorKey: 'customer_name',
    header: 'Customer',
  },
  {
    accessorKey: 'payment_date',
    header: () => <DataTableColumnHeader title="Date" sortKey="payment_date" />,
    cell: ({ row }) => new Date(row.original.payment_date).toLocaleDateString('en-IN'),
  },
  {
    accessorKey: 'payment_method',
    header: 'Method',
    cell: ({ row }) => statusLabel(row.original.payment_method),
  },
  {
    accessorKey: 'reference_number',
    header: 'Reference',
    cell: ({ row }) => row.original.reference_number ?? <span className="text-muted-foreground">—</span>,
  },
  {
    accessorKey: 'amount',
    header: () => <DataTableColumnHeader title="Amount" sortKey="amount" className="justify-end" />,
    cell: ({ row }) => <div className="text-right"><Currency amount={row.original.amount} /></div>,
  },
  {
    accessorKey: 'unallocated_amount',
    header: () => <DataTableColumnHeader title="Unallocated" className="justify-end" />,
    cell: ({ row }) => <div className="text-right">{row.original.unallocated_amount > 0 ? <Currency amount={row.original.unallocated_amount} colorize /> : '—'}</div>,
  },
];
