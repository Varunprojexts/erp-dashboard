import { formatINR } from '@/lib/calculations/currency';
import { cn } from '@/lib/utils';

/**
 * Every ₹ amount in the UI renders through this so sign-coloring (e.g.
 * negative = destructive-red for a shortfall) is consistent everywhere,
 * and so formatINR's Indian digit grouping is never re-implemented ad hoc.
 */
export function Currency({
  amount,
  className,
  colorize = false,
  decimals = 2,
}: {
  amount: number;
  className?: string;
  /** tint red if negative, green if positive — for margin/balance-style figures */
  colorize?: boolean;
  decimals?: number;
}) {
  return (
    <span
      className={cn(
        'tabular-nums',
        colorize && amount < 0 && 'text-destructive',
        colorize && amount > 0 && 'text-success',
        className
      )}
    >
      {formatINR(amount, { decimals })}
    </span>
  );
}
