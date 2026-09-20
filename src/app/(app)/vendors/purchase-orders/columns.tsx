'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import type { PurchaseOrder } from '@/lib/types/database';

type Row = PurchaseOrder & { vendor_name: string };

export const purchaseOrderColumns: ColumnDef<Row>[] = [
  {
    accessorKey: 'po_number',
    header: () => <DataTableColumnHeader title="PO number" sortKey="po_date" />,
    cell: ({ row }) => (
      <div>
        <div className="font-medium">{row.original.po_number}</div>
        <div className="text-xs text-muted-foreground">{new Date(row.original.po_date).toLocaleDateString('en-IN')}</div>
      </div>
    ),
  },
  { accessorKey: 'vendor_name', header: 'Vendor' },
  { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  {
    accessorKey: 'grand_total',
    header: () => <DataTableColumnHeader title="Total" sortKey="grand_total" className="justify-end" />,
    cell: ({ row }) => <div className="text-right"><Currency amount={row.original.grand_total} /></div>,
  },
];
