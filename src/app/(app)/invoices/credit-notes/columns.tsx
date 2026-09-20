'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import type { CreditNoteWithRelations } from './queries';

export const creditNoteColumns: ColumnDef<CreditNoteWithRelations>[] = [
  {
    accessorKey: 'credit_note_number',
    header: () => <DataTableColumnHeader title="Credit note #" sortKey="credit_note_number" />,
    cell: ({ row }) => <span className="font-medium">{row.original.credit_note_number}</span>,
  },
  {
    accessorKey: 'invoice_number',
    header: 'Against invoice',
  },
  {
    accessorKey: 'customer_name',
    header: 'Customer',
  },
  {
    accessorKey: 'credit_note_date',
    header: () => <DataTableColumnHeader title="Date" sortKey="credit_note_date" />,
    cell: ({ row }) => new Date(row.original.credit_note_date).toLocaleDateString('en-IN'),
  },
  {
    accessorKey: 'grand_total',
    header: () => <DataTableColumnHeader title="Amount" sortKey="grand_total" className="justify-end" />,
    cell: ({ row }) => <div className="text-right"><Currency amount={row.original.grand_total} /></div>,
  },
  {
    accessorKey: 'status',
    header: () => <DataTableColumnHeader title="Status" sortKey="status" />,
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];
