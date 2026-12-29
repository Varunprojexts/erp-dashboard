import { cn } from '@/lib/utils';

/** The company's symbol, redrawn from its logo picture so it stays sharp when small. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.625rem] bg-gradient-to-br from-[#24405f] to-[#0d1622] text-[#ecca94]', className)} aria-hidden>
      <svg viewBox="0 0 1050 1050" className="h-[92%] w-[92%]" fill="none" stroke="currentColor" strokeWidth="38" strokeLinejoin="round">
        <path d="M527 65 983 523 527 980 70 522Z" />
        <path d="M527 207 845 527 790 587 527 338 273 575 215 520Z" />
        <path d="M473 478C475 610 490 710 557 808L535 835 325 625Z" />
        <path d="M573 470 738 630 625 745C560 680 555 570 573 470Z" />
      </svg>
    </span>
  );
}

export function Brand() {
  return (
    <span className="flex items-center gap-3">
      <BrandMark />
      <span className="leading-tight">
        <span className="block text-base font-medium">Shrestha</span>
        <span className="block text-xs text-muted-foreground">Company</span>
      </span>
    </span>
  );
}
