'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Moon, RotateCcw, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Loads the newest figures without losing the page you are on. */
export function RefreshButton() {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label="Refresh"
      title="Refresh"
      className="shrink-0"
      disabled={busy}
      onClick={() => {
        window.dispatchEvent(new Event('app:refresh')); // the bell listens for this
        start(() => router.refresh());
      }}
    >
      <RotateCcw className={cn('h-4 w-4', busy && 'animate-spin [animation-direction:reverse]')} />
    </Button>
  );
}

/** The choice is kept on this device; src/app/layout.tsx applies it before the page shows. */
export function ThemeButton() {
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label="Switch between light and dark"
      title="Light or dark"
      className="shrink-0"
      onClick={() => {
        const light = document.documentElement.classList.toggle('light');
        try {
          localStorage.setItem('theme', light ? 'light' : 'dark');
        } catch {
          // storage is blocked: the change still lasts until the page is reloaded
        }
      }}
    >
      <Moon className="h-4 w-4 light:hidden" />
      <Sun className="hidden h-4 w-4 light:block" />
    </Button>
  );
}
