'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { DataTable } from '@/components/data-table/data-table';
import { ExpenseActions } from './expense-actions';
import type { Expense } from '@/lib/types/database';

type Row = Expense & { category_name: string; project_name: string | null };

function getExpenseColumns(accounts: { id: string; name: string }[]): ColumnDef<Row>[] {
  return [
    { accessorKey: 'expense_date', header: 'Date', cell: ({ row }) => new Date(row.original.expense_date).toLocaleDateString('en-IN') },
    { accessorKey: 'category_name', header: 'Category' },
    { accessorKey: 'project_name', header: 'Project', cell: ({ row }) => row.original.project_name ?? <span className="text-muted-foreground italic">No project</span> },
    { accessorKey: 'description', header: 'Description', cell: ({ row }) => <span className="line-clamp-1 max-w-xs">{row.original.description ?? '—'}</span> },
    {
      accessorKey: 'amount',
      header: () => <div className="text-right">Amount</div>,
      cell: ({ row }) => <div className="text-right"><Currency amount={row.original.amount} /></div>,
    },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <div onClick={(e) => e.stopPropagation()}>
          <ExpenseActions id={row.original.id} status={row.original.status} accounts={accounts} />
        </div>
      ),
    },
  ];
}

interface ExpensesTableProps {
  data: Row[];
  page: number;
  pageSize: number;
  totalCount: number;
  accounts: { id: string; name: string }[];
  emptyMessage?: string;
}

/**
 * Wraps DataTable so the accounts-dependent column defs are built here, on
 * the client. `getExpenseColumns` returns cell-render functions, and this
 * whole module is 'use client' — calling it from the Server Component page
 * (as the code used to) tries to invoke a function that only exists as a
 * client reference on the server, throwing "getExpenseColumns is not a
 * function". Passing the plain `accounts` data in and building the columns
 * here avoids that entirely.
 */
export function ExpensesTable({ data, page, pageSize, totalCount, accounts, emptyMessage }: ExpensesTableProps) {
  return (
    <DataTable
      columns={getExpenseColumns(accounts)}
      data={data}
      page={page}
      pageSize={pageSize}
      totalCount={totalCount}
      emptyMessage={emptyMessage}
    />
  );
}
