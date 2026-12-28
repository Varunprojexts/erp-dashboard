import { cn } from '@/lib/utils';

export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ffb066] to-[#c9480f] text-[#1c0a02]', className)} aria-hidden>
      <svg viewBox="0 0 24 24" className="h-1/2 w-1/2" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 20V9l8-5 8 5v11" />
        <path d="M9 20v-7h6v7" />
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
