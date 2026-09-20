'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { formatIndianNumber } from '@/lib/calculations/currency';
import type { InventoryItem } from '@/lib/types/database';

export const inventoryColumns: ColumnDef<InventoryItem>[] = [
  {
    accessorKey: 'name',
    header: () => <DataTableColumnHeader title="Item" sortKey="name" />,
    cell: ({ row }) => (
      <div>
        <div className="font-medium">{row.original.name}</div>
        <div className="text-xs text-muted-foreground">{row.original.item_code}{row.original.brand_model ? ` · ${row.original.brand_model}` : ''}</div>
      </div>
    ),
  },
  {
    accessorKey: 'item_type',
    header: 'Type',
    cell: ({ row }) => <span className="capitalize">{row.original.item_type}</span>,
  },
  { accessorKey: 'category', header: 'Category', cell: ({ row }) => row.original.category ?? <span className="text-muted-foreground">—</span> },
  {
    accessorKey: 'quantity_on_hand',
    header: () => <DataTableColumnHeader title="On hand" sortKey="quantity_on_hand" className="justify-end" />,
    cell: ({ row }) => <div className="text-right">{formatIndianNumber(row.original.quantity_on_hand)} {row.original.unit}</div>,
  },
  {
    id: 'issued',
    header: () => <div className="text-right">Issued</div>,
    cell: ({ row }) => <div className="text-right text-muted-foreground">{formatIndianNumber(row.original.quantity_issued)}</div>,
  },
  {
    id: 'available',
    header: () => <div className="text-right">Available</div>,
    cell: ({ row }) => {
      const available = row.original.quantity_on_hand - row.original.quantity_issued;
      const low = available <= row.original.reorder_level;
      return (
        <div className={`text-right font-semibold ${low ? 'text-destructive' : ''}`}>
          {formatIndianNumber(available)}
          {low && <Badge variant="outline" className="ml-2 border-destructive/30 bg-destructive/10 text-destructive">Low</Badge>}
        </div>
      );
    },
  },
  {
    accessorKey: 'condition',
    header: 'Condition',
    cell: ({ row }) => <StatusBadge status={row.original.condition} />,
  },
];
