'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { logout } from '@/app/(auth)/login/actions';
import { BrandMark } from '@/components/shell/brand';
import { NAV_ITEMS, type NavItem } from '@/config/nav';
import { cn } from '@/lib/utils';

const ROW = 'flex h-11 w-full shrink-0 items-center gap-3.5 rounded-xl px-[0.8125rem] text-base transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const IDLE = 'text-foreground/70 hover:bg-tint/[0.08] hover:text-foreground';
// In the slim menu the names appear when the mouse or keyboard is on it.
const NAME = 'whitespace-nowrap group-[.rail]/rail:opacity-0 group-[.rail]/rail:transition-opacity group-[.rail:hover]/rail:opacity-100 group-[.rail:focus-within]/rail:opacity-100';

function Row({ item }: { item: NavItem }) {
  const pathname = usePathname();
  const active = item.matchPrefix ? pathname.startsWith(item.href) : pathname === item.href;
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      title={item.title}
      aria-current={active ? 'page' : undefined}
      className={cn(ROW, active ? 'bg-primary bg-gradient-to-b from-white/20 to-transparent font-medium text-primary-foreground' : IDLE)}
    >
      <Icon className="h-[1.125rem] w-[1.125rem] shrink-0" />
      <span className={NAME}>{item.title}</span>
    </Link>
  );
}

function SignOut() {
  return (
    <form action={logout}>
      <button type="submit" title="Sign out" className={cn(ROW, IDLE)}>
        <LogOut className="h-[1.125rem] w-[1.125rem] shrink-0" />
        <span className={NAME}>Sign out</span>
      </button>
    </form>
  );
}

const settings = NAV_ITEMS.filter((i) => i.href === '/settings');
const modules = NAV_ITEMS.filter((i) => i.href !== '/settings');

/** Computer: a slim strip of icons that opens to show the names. */
export function Rail() {
  return (
    <aside className="relative z-40 hidden w-[5.5rem] shrink-0 lg:block">
      <div className="rail group/rail absolute inset-y-3 left-3 flex w-[4.25rem] flex-col overflow-hidden rounded-3xl p-3 transition-[width] duration-200 focus-within:w-60 hover:w-60 hover:shadow-2xl">
        <div className="mb-3 flex shrink-0 items-center gap-3 border-b pb-3 pl-1">
          <BrandMark />
          <span className={cn(NAME, 'font-medium')}>Shrestha Company</span>
        </div>
        <nav aria-label="Main" className="no-bar flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden [&>a]:min-h-[1.875rem] [&>a]:shrink">
          {modules.map((item, i) => (
            <Fragment key={item.href}>
              {i > 0 && item.group !== modules[i - 1]!.group && <hr className="mx-2 my-1" />}
              <Row item={item} />
            </Fragment>
          ))}
        </nav>
        <div className="mt-1.5 shrink-0 border-t pt-1.5">
          {settings.map((item) => <Row key={item.href} item={item} />)}
          <SignOut />
        </div>
      </div>
    </aside>
  );
}

/** Phone: the same items with their names always showing. */
export function MobileMenu({ onNavigate }: { onNavigate: () => void }) {
  return (
    <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 pb-6">
      {NAV_ITEMS.map((item, i) => (
        <Fragment key={item.href}>
          {item.group !== NAV_ITEMS[i - 1]?.group && <p className="px-3 pb-1 pt-4 text-sm text-muted-foreground">{item.group}</p>}
          <div onClick={onNavigate}><Row item={item} /></div>
        </Fragment>
      ))}
      <SignOut />
    </nav>
  );
}
