import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Plain div-based separator (no @radix-ui/react-separator dependency pinned)
 * to avoid adding another package. Purely decorative, so no ARIA is needed.
 */
const Separator = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { orientation?: 'horizontal' | 'vertical' }
>(({ className, orientation = 'horizontal', ...props }, ref) => (
  <div
    ref={ref}
    role="separator"
    className={cn('shrink-0 bg-border', orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px', className)}
    {...props}
  />
));
Separator.displayName = 'Separator';

export { Separator };
