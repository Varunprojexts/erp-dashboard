import { notFound } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/status-badge';
import { Currency } from '@/components/currency';
import { PageHeader } from '@/components/page-header';
import { formatIndianNumber } from '@/lib/calculations/currency';
import { getInventoryItem, listItemMovements, getItemReconciliation } from '../queries';
import { ItemFormDialog } from '../item-form-dialog';
import { InventoryActions } from './inventory-actions';
import { MovementsTable } from './movements-table';
import { AlertTriangle } from 'lucide-react';

export default async function InventoryItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await getInventoryItem(id);
  if (!item) notFound();

  const [movements, reconciliation] = await Promise.all([listItemMovements(id), getItemReconciliation(id)]);
  const available = item.quantity_on_hand - item.quantity_issued;
  const low = available <= item.reorder_level;
  const drift = reconciliation && (
    Math.abs(reconciliation.cached_on_hand - reconciliation.computed_on_hand) > 0.01 ||
    Math.abs(reconciliation.cached_issued - reconciliation.computed_issued) > 0.01
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title={item.name}
        description={`${item.item_code} · ${item.item_type}${item.brand_model ? ` · ${item.brand_model}` : ''}`}
        actions={
          <>
            <StatusBadge status={item.condition} />
            <ItemFormDialog item={item} trigger={<button className="text-sm text-primary hover:underline">Edit</button>} />
            <InventoryActions itemId={id} itemType={item.item_type} />
          </>
        }
      />

      {drift && (
        <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            The cached stock figures don&apos;t match what the movement ledger computes (on hand: {formatIndianNumber(reconciliation!.cached_on_hand)} vs {formatIndianNumber(reconciliation!.computed_on_hand)},
            issued: {formatIndianNumber(reconciliation!.cached_issued)} vs {formatIndianNumber(reconciliation!.computed_issued)}). Review this item&apos;s movement history below.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">On hand</p><p className="text-lg font-semibold">{formatIndianNumber(item.quantity_on_hand)} {item.unit}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Issued out</p><p className="text-lg font-semibold">{formatIndianNumber(item.quantity_issued)} {item.unit}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Available</p><p className={`text-lg font-semibold ${low ? 'text-destructive' : ''}`}>{formatIndianNumber(available)} {item.unit}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Reorder level</p><p className="text-lg font-semibold">{formatIndianNumber(item.reorder_level)} {item.unit}</p></CardContent></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Category">{item.category ?? '—'}</Row>
            <Row label="Serial number">{item.serial_number ?? '—'}</Row>
            <Row label="Storage location">{item.storage_location ?? '—'}</Row>
            <Row label="Purchase price"><Currency amount={item.purchase_price ?? 0} /></Row>
            <Row label="Current value"><Currency amount={item.current_value ?? item.purchase_price ?? 0} /></Row>
            <Row label="Purchase date">{item.purchase_date ? new Date(item.purchase_date).toLocaleDateString('en-IN') : '—'}</Row>
            <Row label="Warranty expiry">{item.warranty_expiry ? new Date(item.warranty_expiry).toLocaleDateString('en-IN') : '—'}</Row>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Notes</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">{item.notes || 'No notes.'}</CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Movement history</CardTitle></CardHeader>
        <CardContent className="p-0">
          <MovementsTable movements={movements} />
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span>{children}</span>
    </div>
  );
}
