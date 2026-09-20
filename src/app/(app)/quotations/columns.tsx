'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import type { QuotationWithRelations } from './queries';

export const quotationColumns: ColumnDef<QuotationWithRelations>[] = [
  {
    accessorKey: 'quotation_number',
    header: () => <DataTableColumnHeader title="Quotation #" sortKey="quotation_number" />,
    cell: ({ row }) => <span className="font-medium">{row.original.quotation_number}</span>,
  },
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
    accessorKey: 'quotation_date',
    header: () => <DataTableColumnHeader title="Date" sortKey="quotation_date" />,
    cell: ({ row }) => new Date(row.original.quotation_date).toLocaleDateString('en-IN'),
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
