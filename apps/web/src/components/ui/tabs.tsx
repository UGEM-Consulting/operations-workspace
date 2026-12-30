'use client';
import Link from 'next/link';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as RadixTabs from '@radix-ui/react-tabs';
import { ChevronDown } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Select } from './field';

/** shortLabel replaces the label below 640px, so every tab fits on a phone (section 58: Files for "Photos and documents"). */
export interface TabItem { key: string; label: string; shortLabel?: string; count?: number; href?: string }
const underlineList = 'flex gap-5 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--border)] [scrollbar-width:none]';
// The active tab has a 2px primary bar; links mark it with data-active, Radix triggers with data-state.
const underlineTab = "relative inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap px-0.5 text-sm font-medium text-muted-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-t-xs after:content-[''] hover:text-foreground data-[active=true]:text-foreground data-[active=true]:after:bg-primary data-[state=active]:text-foreground data-[state=active]:after:bg-primary";
const segmentList = 'inline-flex max-w-full gap-0.5 overflow-x-auto rounded-md bg-muted p-[3px] [scrollbar-width:none]';
// Segmented tabs and More share one text size.
const segmentText = 'text-[13px] font-medium';
const segmentTab = `inline-flex h-[30px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm px-3 ${segmentText} text-muted-foreground hover:text-foreground data-[active=true]:bg-card data-[active=true]:text-foreground data-[active=true]:shadow-xs`;
// More sits beside the segmented box at its height (30px tabs and 3px of padding each side).
const moreTrigger = `inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-muted px-3 ${segmentText} text-muted-foreground hover:text-foreground data-[state=open]:text-foreground`;
function Count({ value, active, segmented }: { value?: number; active: boolean; segmented: boolean }) {
  if (value === undefined) return null;
  return <span className={cn('min-w-5 rounded-full px-1.5 text-center text-xs font-semibold leading-5 tabular-nums', segmented ? 'bg-transparent' : active ? 'bg-brand-subtle text-brand-subtle-foreground' : 'bg-muted text-muted-foreground')}>{value}</span>;
}

/** Sections of one record, switched in place with arrow keys. Panels are given by key. */
export function Tabs({ items, value, defaultValue, onValueChange, label, panels, className, keepMounted = false }: {
  items: TabItem[]; value?: string; defaultValue?: string; onValueChange?: (value: string) => void; label: string; panels: Record<string, ReactNode>; className?: string;
  /** Keep every panel mounted and only hide the others, so unsaved work in a panel (a scanner, a dialog) survives switching. */
  keepMounted?: boolean;
}) {
  return <RadixTabs.Root value={value} defaultValue={defaultValue ?? items[0]?.key} onValueChange={onValueChange} className={className}>
    <RadixTabs.List aria-label={label} className={underlineList}>
      {items.map(item => <RadixTabs.Trigger key={item.key} value={item.key} className={cn(underlineTab, 'cursor-pointer')}>
        {item.shortLabel ? <><span className="sm:hidden">{item.shortLabel}</span><span className="max-sm:hidden">{item.label}</span></> : item.label}<Count value={item.count} active={false} segmented={false} />
      </RadixTabs.Trigger>)}
    </RadixTabs.List>
    {items.map(item => <RadixTabs.Content key={item.key} value={item.key} forceMount={keepMounted || undefined} className="mt-5 rounded-xs data-[state=inactive]:hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">{panels[item.key]}</RadixTabs.Content>)}
  </RadixTabs.Root>;
}

/** The same choice as a Show list on a phone, where counted tabs don't fit; the tabs themselves hide below 640px. className: another width to stop at. */
export function TabsSelect({ id, items, value, onValueChange, className = 'sm:hidden' }: { id: string; items: TabItem[]; value: string; onValueChange: (value: string) => void; className?: string }) {
  return <div className={cn('w-full', className)}><Select id={id} label="Show" width="full" value={value} onChange={event => onValueChange(event.currentTarget.value)} options={items.map(item => ({ value: item.key, label: item.count === undefined ? item.label : `${item.label} (${item.count})` }))} /></div>;
}

/** Views kept in the URL: underline tabs for record sections, `segmented` for queue filters (replaces a status select).
 *  Segmented tabs that don't fit on one line keep their order and put the rest in a More menu with their counts; the chosen
 *  tab always shows, taking the last place on the row (UX review of staging, slice C: Design System section 77). */
export function TabLinks({ items, value, label, variant = 'underline', className, onWidth, scroll }: {
  items: (TabItem & { href: string })[]; value: string; label: string; variant?: 'underline' | 'segmented'; className?: string;
  /** Segmented only: the width every tab needs on one line, so a toolbar can put its search below when both don't fit. */
  onWidth?: (width: number) => void;
  /** false: the page stays where it is scrolled to. */
  scroll?: boolean;
}) {
  const segmented = variant === 'segmented', nav = useRef<HTMLElement>(null), box = useRef<HTMLDivElement>(null), ruler = useRef<HTMLDivElement>(null);
  // The number of tabs shown before More; null shows them all (before the first measure, and whenever they fit).
  const [fit, setFit] = useState<number | null>(null);
  const activeIndex = items.findIndex(item => item.key === value);
  const shape = items.map(item => `${item.key}:${item.label}:${item.count ?? ''}`).join('|');
  useLayoutEffect(() => {
    const outer = box.current, measure = ruler.current;
    if (!segmented || !outer || !measure) return;
    const compute = () => {
      const widths = Array.from(measure.querySelectorAll<HTMLElement>('[data-tab]'), tab => tab.offsetWidth);
      const more = measure.querySelector<HTMLElement>('[data-more]')?.offsetWidth ?? 0;
      // 3px of padding each side of the segmented box and 2px between tabs (gap-0.5), as segmentList draws them.
      const row = (count: number) => 6 + widths.slice(0, count).reduce((sum, width) => sum + width, 0) + 2 * Math.max(0, count - 1);
      const all = row(widths.length);
      onWidth?.(all);
      const room = outer.clientWidth;
      if (all <= room) { setFit(null); return; }
      // Room for More (and the 2px before it), and for the chosen tab when it would fall past the cut.
      let count = 0;
      while (count < widths.length) {
        const chosen = activeIndex > count ? widths[activeIndex] + 2 : 0;
        if (row(count + 1) + chosen + 2 + more > room) break;
        count += 1;
      }
      setFit(Math.max(1, count));
    };
    compute();
    const observer = new ResizeObserver(compute);
    observer.observe(outer);
    return () => observer.disconnect();
    // shape stands for items: a new array each render, the same tabs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segmented, shape, activeIndex]);
  // On a phone underline tabs scroll sideways, so the chosen one is brought into view instead of sitting cut off at the edge.
  useEffect(() => {
    const list = nav.current, active = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !active) return;
    if (active.offsetLeft < list.scrollLeft || active.offsetLeft + active.offsetWidth > list.scrollLeft + list.clientWidth) list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
  }, [value, fit]);
  const tab = (item: TabItem & { href: string }) => {
    const active = item.key === value;
    return <Link key={item.key} href={item.href} scroll={scroll} aria-current={active ? 'page' : undefined} data-active={active} className={segmented ? segmentTab : underlineTab}>
      {item.label}<Count value={item.count} active={active} segmented={segmented} />
    </Link>;
  };
  if (!segmented) return <nav ref={nav} aria-label={label} className={cn(underlineList, 'relative', className)}>{items.map(tab)}</nav>;
  const shown = fit === null ? items : activeIndex >= fit ? [...items.slice(0, fit), items[activeIndex]] : items.slice(0, fit);
  const hidden = items.filter(item => !shown.includes(item));
  return <div ref={box} className={cn('relative flex w-full min-w-0 items-center gap-0.5', className)}>
    <nav ref={nav} aria-label={label} className={cn(segmentList, 'relative')}>{shown.map(tab)}</nav>
    {hidden.length > 0 && <Menu.Root>
      <Menu.Trigger className={cn(moreTrigger, 'cursor-pointer')}>More<span className="sr-only">, {hidden.length} more</span><ChevronDown aria-hidden="true" className="size-4" /></Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} aria-label={`More ${label.toLowerCase()}`} className="z-50 min-w-48 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md">
          {hidden.map(item => <Menu.Item key={item.key} asChild>
            <Link href={item.href} scroll={scroll} className="flex h-8 cursor-pointer select-none items-center gap-6 rounded-sm px-2 text-sm outline-none data-[highlighted]:bg-accent">
              <span className="flex-1">{item.label}</span>{item.count !== undefined && <span className="tabular-nums text-muted-foreground">{item.count}</span>}
            </Link>
          </Menu.Item>)}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>}
    {/* Every tab at its own width, out of sight, so the row can be fitted to the room it has. */}
    <div ref={ruler} aria-hidden="true" className="invisible absolute left-0 top-0 flex h-0 w-max gap-0.5 overflow-hidden">
      {items.map(item => <span key={item.key} data-tab className={segmentTab}>{item.label}<Count value={item.count} active={false} segmented /></span>)}
      <span data-more className={moreTrigger}>More<ChevronDown aria-hidden="true" className="size-4" /></span>
    </div>
  </div>;
}
