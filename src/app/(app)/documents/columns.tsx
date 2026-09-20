'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { Badge } from '@/components/ui/badge';
import { statusLabel } from '@/components/status-badge';
import { DocumentActions } from './document-actions';
import type { DocumentRow } from '@/lib/types/database';
import { FileText } from 'lucide-react';

export const documentColumns: ColumnDef<DocumentRow>[] = [
  {
    accessorKey: 'file_name',
    header: () => <DataTableColumnHeader title="File" sortKey="file_name" />,
    cell: ({ row }) => (
      <div className="flex items-center gap-2">
        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
        <div>
          <div className="font-medium">{row.original.file_name}{row.original.version > 1 ? ` (v${row.original.version})` : ''}</div>
          <div className="text-xs text-muted-foreground capitalize">{row.original.related_table.replace('_', ' ')}</div>
        </div>
      </div>
    ),
  },
  { accessorKey: 'category', header: 'Category', cell: ({ row }) => <Badge variant="outline" className="capitalize">{statusLabel(row.original.category)}</Badge> },
  { accessorKey: 'document_date', header: () => <DataTableColumnHeader title="Date" sortKey="document_date" />, cell: ({ row }) => row.original.document_date ? new Date(row.original.document_date).toLocaleDateString('en-IN') : '—' },
  {
    accessorKey: 'expiry_date',
    header: () => <DataTableColumnHeader title="Expiry" sortKey="expiry_date" />,
    cell: ({ row }) => {
      if (!row.original.expiry_date) return '—';
      const expiry = new Date(row.original.expiry_date);
      const soon = expiry.getTime() - Date.now() < 30 * 24 * 60 * 60 * 1000;
      return <span className={soon ? 'font-medium text-destructive' : ''}>{expiry.toLocaleDateString('en-IN')}</span>;
    },
  },
  { accessorKey: 'created_at', header: () => <DataTableColumnHeader title="Uploaded" sortKey="created_at" />, cell: ({ row }) => new Date(row.original.created_at).toLocaleDateString('en-IN') },
  {
    id: 'actions',
    header: '',
    cell: ({ row }) => (
      <div onClick={(e) => e.stopPropagation()}>
        <DocumentActions id={row.original.id} fileName={row.original.file_name} />
      </div>
    ),
  },
];
