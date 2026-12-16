'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface SettingsNavItem { href: string; label: string; mark?: 'warning' | 'danger' }

/** Something on that page needs you: a diamond for broken, a dot for a warning, so colour isn't the only difference. */
export function NeedMark({ tone }: { tone: 'warning' | 'danger' }) {
  return <span role="img" aria-label={tone === 'danger' ? 'Broken, needs you' : 'Needs you'}
    className={cn('inline-block shrink-0', tone === 'danger' ? 'size-2 rotate-45 bg-danger' : 'size-2 rounded-full bg-warning')} />;
}

/**
 * Section 78: Settings' own list, the Lists page's pattern. On a computer it stays on the left of every Settings page; on a
 * phone the Overview is the list, so this is hidden there.
 */
export function SettingsNav({ items }: { items: SettingsNavItem[] }) {
  const pathname = usePathname();
  const current = (href: string) => href === '/settings' ? pathname === '/settings' : pathname === href || pathname.startsWith(`${href}/`);
  return <Card className="hidden p-2 lg:sticky lg:top-6 lg:block">
    <nav aria-label="Settings" className="grid">
      {items.map(item => <Link key={item.href} href={item.href} aria-current={current(item.href) ? 'page' : undefined}
        className={cn('flex h-9 items-center justify-between gap-3 rounded-sm px-3 text-sm', current(item.href) ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
        {item.label}{item.mark && <NeedMark tone={item.mark} />}</Link>)}
    </nav>
  </Card>;
}
