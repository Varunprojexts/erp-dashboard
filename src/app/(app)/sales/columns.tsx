'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import type { LeadWithAssignee } from './queries';

export const leadColumns: ColumnDef<LeadWithAssignee>[] = [
  {
    accessorKey: 'company_name',
    header: () => <DataTableColumnHeader title="Company" sortKey="company_name" />,
    cell: ({ row }) => (
      <div>
        <div className="font-medium">{row.original.company_name}</div>
        {row.original.contact_person && <div className="text-xs text-muted-foreground">{row.original.contact_person}</div>}
      </div>
    ),
  },
  {
    accessorKey: 'stage',
    header: () => <DataTableColumnHeader title="Stage" sortKey="stage" />,
    cell: ({ row }) => <StatusBadge status={row.original.stage} />,
  },
  {
    accessorKey: 'estimated_value',
    header: () => <DataTableColumnHeader title="Est. value" sortKey="estimated_value" className="justify-end" />,
    cell: ({ row }) =>
      row.original.estimated_value ? (
        <div className="text-right"><Currency amount={row.original.estimated_value} /></div>
      ) : (
        <div className="text-right text-muted-foreground">—</div>
      ),
  },
  {
    accessorKey: 'assignee_name',
    header: 'Owner',
    cell: ({ row }) => row.original.assignee_name ?? <span className="text-muted-foreground">Unassigned</span>,
  },
  {
    accessorKey: 'next_follow_up_date',
    header: () => <DataTableColumnHeader title="Next follow-up" sortKey="next_follow_up_date" />,
    cell: ({ row }) => {
      const d = row.original.next_follow_up_date;
      if (!d) return <span className="text-muted-foreground">—</span>;
      const overdue = new Date(d) < new Date() && !['won', 'lost'].includes(row.original.stage);
      return <span className={overdue ? 'text-destructive' : ''}>{new Date(d).toLocaleDateString('en-IN')}</span>;
    },
  },
];
