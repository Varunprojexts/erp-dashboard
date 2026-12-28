'use client';

import * as React from 'react';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Brand } from '@/components/shell/brand';
import { MobileMenu } from '@/components/shell/sidebar';

export function MobileNav() {
  const [open, setOpen] = React.useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Menu" className="shrink-0 lg:hidden">
          <Menu className="h-5 w-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="flex flex-col p-0">
        <SheetTitle className="px-6 pb-2 pt-5">
          <Brand />
        </SheetTitle>
        <MobileMenu onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
