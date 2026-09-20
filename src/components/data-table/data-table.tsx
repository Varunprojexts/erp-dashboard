'use client';

import { useRouter } from 'next/navigation';
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DataTablePagination } from '@/components/data-table/data-table-pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  page: number;
  pageSize: number;
  totalCount: number;
  /**
   * Row is clickable and navigates to `${rowHrefBase}/${row[rowIdKey ?? 'id']}`.
   *
   * This is a plain string (not a function) on purpose: this component is
   * `'use client'`, and its caller is always an `async` Server Component
   * page. A function prop can't cross that Server->Client boundary — Next.js
   * can only serialize plain values (strings, numbers, plain objects/arrays)
   * across it, so passing `(row) => ...` here throws "Functions cannot be
   * passed directly to Client Components". Building the href from a base
   * path + an id field, both serializable, avoids that entirely.
   */
  rowHrefBase?: string;
  /** Which field of each row supplies the id used in the href above. Defaults to 'id'. */
  rowIdKey?: keyof TData;
  emptyMessage?: string;
  loading?: boolean;
}

/**
 * Server-paginated/sorted/filtered data table shared by every module (spec:
 * "robust, server-paginated data tables"). It renders whatever `data` the
 * caller's Server Component already fetched for the current page — this
 * component owns no fetching itself, only rendering + the URL-driven
 * pagination controls, keeping every module's queries.ts in charge of the
 * actual Supabase query (search/sort/filter all read back from the same URL
 * via parseTableSearchParams).
 */
export function DataTable<TData, TValue>({
  columns,
  data,
  page,
  pageSize,
  totalCount,
  rowHrefBase,
  rowIdKey,
  emptyMessage = 'No records found.',
  loading = false,
}: DataTableProps<TData, TValue>) {
  const router = useRouter();
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="rounded-md border bg-card">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead key={header.id}>
                  {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {loading ? (
            Array.from({ length: Math.min(pageSize, 8) }).map((_, i) => (
              <TableRow key={i}>
                {columns.map((_, j) => (
                  <TableCell key={j}>
                    <Skeleton className="h-4 w-full max-w-[10rem]" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : table.getRowModel().rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={columns.length} className="h-24 text-center text-sm text-muted-foreground">
                {emptyMessage}
              </TableCell>
            </TableRow>
          ) : (
            table.getRowModel().rows.map((row) => {
              const idValue = rowHrefBase
                ? (row.original as Record<string, unknown>)[(rowIdKey as string) ?? 'id']
                : undefined;
              const href = rowHrefBase && idValue != null ? `${rowHrefBase}/${String(idValue)}` : undefined;
              return (
                <TableRow
                  key={row.id}
                  className={cn(href && 'cursor-pointer')}
                  onClick={href ? () => router.push(href) : undefined}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                  ))}
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
      <div className="border-t px-2">
        <DataTablePagination page={page} pageSize={pageSize} totalCount={totalCount} />
      </div>
    </div>
  );
}
