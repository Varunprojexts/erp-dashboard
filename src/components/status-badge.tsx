import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/**
 * One shared status→color mapping for every enum-like status column in the
 * app (lead status, project status, invoice status, attendance status, ...).
 * Centralised here so a status reads the same color everywhere it appears,
 * per the spec's "consistent, meaningful status indicators" requirement.
 */
const STATUS_STYLES: Record<string, string> = {
  // positive / done / paid
  won: 'bg-success/15 text-success border-success/30',
  active: 'bg-success/15 text-success border-success/30',
  completed: 'bg-success/15 text-success border-success/30',
  paid: 'bg-success/15 text-success border-success/30',
  approved: 'bg-success/15 text-success border-success/30',
  present: 'bg-success/15 text-success border-success/30',
  in_stock: 'bg-success/15 text-success border-success/30',
  received: 'bg-success/15 text-success border-success/30',
  confirmed: 'bg-success/15 text-success border-success/30',
  issued: 'bg-success/15 text-success border-success/30',
  fully_repaid: 'bg-success/15 text-success border-success/30',
  purchase: 'bg-success/15 text-success border-success/30',
  return: 'bg-success/15 text-success border-success/30',
  // caution / pending / in-progress
  new: 'bg-primary/10 text-primary border-primary/30',
  new_lead: 'bg-primary/10 text-primary border-primary/30',
  contacted: 'bg-primary/10 text-primary border-primary/30',
  requirement_received: 'bg-primary/10 text-primary border-primary/30',
  site_visit: 'bg-primary/10 text-primary border-primary/30',
  quotation_preparing: 'bg-warning/15 text-warning border-warning/30',
  quotation_sent: 'bg-warning/15 text-warning border-warning/30',
  qualified: 'bg-primary/10 text-primary border-primary/30',
  proposal: 'bg-primary/10 text-primary border-primary/30',
  negotiation: 'bg-primary/10 text-primary border-primary/30',
  planned: 'bg-primary/10 text-primary border-primary/30',
  in_progress: 'bg-warning/15 text-warning border-warning/30',
  pending: 'bg-warning/15 text-warning border-warning/30',
  partially_paid: 'bg-warning/15 text-warning border-warning/30',
  submitted: 'bg-warning/15 text-warning border-warning/30',
  draft: 'bg-muted text-muted-foreground border-border',
  on_hold: 'bg-warning/15 text-warning border-warning/30',
  half_day: 'bg-warning/15 text-warning border-warning/30',
  low_stock: 'bg-warning/15 text-warning border-warning/30',
  partially_received: 'bg-warning/15 text-warning border-warning/30',
  sent: 'bg-primary/10 text-primary border-primary/30',
  credit_adjusted: 'bg-primary/10 text-primary border-primary/30',
  issue_to_project: 'bg-primary/10 text-primary border-primary/30',
  issue_to_employee: 'bg-primary/10 text-primary border-primary/30',
  transfer: 'bg-primary/10 text-primary border-primary/30',
  consume: 'bg-warning/15 text-warning border-warning/30',
  adjust: 'bg-warning/15 text-warning border-warning/30',
  under_repair: 'bg-warning/15 text-warning border-warning/30',
  good: 'bg-success/15 text-success border-success/30',
  fair: 'bg-warning/15 text-warning border-warning/30',
  damaged: 'bg-destructive/10 text-destructive border-destructive/30',
  disposed: 'bg-destructive/10 text-destructive border-destructive/30',
  retired: 'bg-destructive/10 text-destructive border-destructive/30',
  // negative / overdue / cancelled
  lost: 'bg-destructive/10 text-destructive border-destructive/30',
  cancelled: 'bg-destructive/10 text-destructive border-destructive/30',
  overdue: 'bg-destructive/10 text-destructive border-destructive/30',
  absent: 'bg-destructive/10 text-destructive border-destructive/30',
  rejected: 'bg-destructive/10 text-destructive border-destructive/30',
  out_of_stock: 'bg-destructive/10 text-destructive border-destructive/30',
  inactive: 'bg-destructive/10 text-destructive border-destructive/30',
  terminated: 'bg-destructive/10 text-destructive border-destructive/30',
  expired: 'bg-destructive/10 text-destructive border-destructive/30',
  written_off: 'bg-destructive/10 text-destructive border-destructive/30',
  // neutral
  on_leave: 'bg-muted text-muted-foreground border-border',
  closed: 'bg-muted text-muted-foreground border-border',
  archived: 'bg-muted text-muted-foreground border-border',
};

export function statusLabel(status: string) {
  return status
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const style = STATUS_STYLES[status] ?? 'bg-muted text-muted-foreground border-border';
  return (
    <Badge variant="outline" className={cn(style, 'font-medium', className)}>
      {statusLabel(status)}
    </Badge>
  );
}
