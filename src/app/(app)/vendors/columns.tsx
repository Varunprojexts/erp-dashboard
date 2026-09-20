'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { StatusBadge } from '@/components/status-badge';
import type { Vendor } from '@/lib/types/database';

export const vendorColumns: ColumnDef<Vendor>[] = [
  {
    accessorKey: 'display_name',
    header: () => <DataTableColumnHeader title="Vendor" sortKey="display_name" />,
    cell: ({ row }) => (
      <div>
        <div className="font-medium">{row.original.display_name}</div>
        <div className="text-xs text-muted-foreground">{row.original.legal_name}</div>
      </div>
    ),
  },
  { accessorKey: 'contact_person', header: 'Contact', cell: ({ row }) => row.original.contact_person ?? <span className="text-muted-foreground">—</span> },
  { accessorKey: 'phone', header: 'Phone', cell: ({ row }) => row.original.phone ?? <span className="text-muted-foreground">—</span> },
  { accessorKey: 'gstin', header: 'GSTIN', cell: ({ row }) => row.original.gstin ?? <span className="text-muted-foreground">—</span> },
  { accessorKey: 'materials_services_supplied', header: 'Supplies', cell: ({ row }) => <span className="line-clamp-1 max-w-xs">{row.original.materials_services_supplied ?? '—'}</span> },
  { accessorKey: 'payment_terms_days', header: 'Terms', cell: ({ row }) => `${row.original.payment_terms_days} days` },
  { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];
