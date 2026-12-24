'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { guardedPush } from '../back-guard';
import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { queueHref } from '@/lib/navigation';
import { inputClass } from './field';
import { TabLinks, type TabItem } from './tabs';
import { ClearSearch, SearchSuggest } from '../search-suggest';

export interface SortOption { value: string; label: string }

/**
 * The toolbar above every queue: status tabs with counts, search, one sort menu and Clear. Filters live in the URL,
 * so the server renders the filtered list and links can be shared. Sort values are "field:direction"; without sortOptions
 * there is no sort menu.
 */
export function FilterBar({ path, filters, statuses, statusKey = 'status', searchLabel, sortOptions, defaults, wideSearch, suggest, phoneSelect, noSearch = false, tabsLabel = 'Status', keepScroll = false, children }: {
  path: string; filters: Record<string, string>; statuses: (TabItem & { key: string })[]; statusKey?: string; searchLabel: string;
  sortOptions?: SortOption[]; defaults: Record<string, string>;
  /** Every search box sizes to its hint, 288 to 360px (section 58); 'widest' makes it at least 352px (Safety Drivers, section 59); 360px is every box's maximum. */
  wideSearch?: 'widest';
  /** Below 640px the tabs become one Show select with each count, so none is hidden off the side (sections 57 to 59). On by itself
   *  when the tabs wouldn't fit on a 390px phone (UX review of staging, slice B); true or false decides it for a page. */
  phoneSelect?: boolean;
  /** No search box, where a search would find nothing more (one person's security history, section 94). */
  noSearch?: boolean;
  /** What the tabs choose, for screen readers. */
  tabsLabel?: string;
  /** A list that sits below other cards: filtering it leaves the page where it is, instead of going to the top (section 94). */
  keepScroll?: boolean;
  /** More controls after the search box (a select or a box, as on Units). */
  children?: React.ReactNode;
  /** Matches as you type (section 35); Enter still filters the list. */
  suggest?: 'dispatchers';
}) {
  const router = useRouter();
  // About 7px a character, 24px of padding a tab and 26px a count: past the 320px a 390px phone leaves, some tabs would be hidden.
  const showSelect = phoneSelect ?? statuses.reduce((width, status) => width + status.label.length * 7 + 24 + (status.count !== undefined ? 26 : 0), 0) > 320;
  // A filter that leaves this page (another path) asks first when the page has unsaved changes; the same page never asks.
  const push = (href: string) => guardedPush(next => router.push(next, { scroll: !keepScroll }), href);
  const [query, setQuery] = useState(filters.search ?? '');
  // Back/forward (or Clear) changes the search in the URL: show it. Typing alone never changes the URL, so it is kept.
  const [urlSearch, setUrlSearch] = useState(filters.search ?? '');
  if (urlSearch !== (filters.search ?? '')) { setUrlSearch(filters.search ?? ''); setQuery(filters.search ?? ''); }
  // The × empties the box and, when the list is filtered by that search, shows the list without it (tab and filters kept).
  const clearSearch = () => { setQuery(''); if (filters.search) push(queueHref(path, filters, { search: '' })); };
  // Clear undoes the search and the sort only: the tab and any other filters stay, each with its own way to remove it.
  const cleared = { search: '', ...('sort' in defaults ? { sort: defaults.sort } : {}), ...('direction' in defaults ? { direction: defaults.direction } : {}) };
  // The box is as wide as its hint, in characters of its own font (ch), so the hint never ends in … (section 58): at least 288px,
  // or 352px for wideSearch 'widest', and at most 360px for every box (Drivers' hint needs it; a longer hint is cut short).
  const hintWidth = { '--search-width': `clamp(${wideSearch === 'widest' ? '22rem' : '18rem'}, calc(${(searchLabel.length * 0.93).toFixed(1)}ch + 3rem), 22.5rem)` } as React.CSSProperties;
  const sortValue = `${filters.sort}:${filters.direction}`;
  // Clear undoes a search or a sort. The tab is where you are, not a filter: it stays, and a tab alone never shows Clear.
  const filtered = (filters.search ?? '') !== '' || filters.sort !== defaults.sort || filters.direction !== defaults.direction;
  // Tabs and controls share a row only on very wide screens, and only when every tab still fits beside them; otherwise the
  // controls sit below the tabs, and tabs that don't fit go into More (Design System section 77).
  const bar = useRef<HTMLDivElement>(null), controls = useRef<HTMLDivElement>(null);
  const [tabsWidth, setTabsWidth] = useState(0), [stacked, setStacked] = useState(false);
  useLayoutEffect(() => {
    const outer = bar.current, inner = controls.current;
    if (!outer || !inner) return;
    const check = () => {
      const style = getComputedStyle(outer), room = outer.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const parts = Array.from(inner.children as HTMLCollectionOf<HTMLElement>);
      const needed = parts.reduce((sum, part) => sum + part.offsetWidth, 0) + 8 * Math.max(0, parts.length - 1);
      setStacked(tabsWidth + 12 + needed > room);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(outer);
    return () => observer.disconnect();
  }, [tabsWidth]);
  return <div ref={bar} className={cn('flex flex-col gap-3 px-4 pb-3 pt-4 sm:px-5', !stacked && '2xl:flex-row 2xl:items-center 2xl:justify-between')}>
    {showSelect && <label className="grid gap-1.5 text-sm font-medium sm:hidden">Show
      <select value={filters[statusKey]} className={cn(inputClass, 'mt-0 w-full')} onChange={event => push(queueHref(path, filters, { [statusKey]: event.target.value }))}>
        {statuses.map(status => <option key={status.key} value={status.key}>{status.label}{status.count !== undefined ? ` (${status.count})` : ''}</option>)}
      </select></label>}
    <TabLinks onWidth={setTabsWidth} scroll={!keepScroll} className={cn(showSelect && 'max-sm:hidden')} variant="segmented" label={tabsLabel} value={filters[statusKey]} items={statuses.map(status => ({ ...status, href: queueHref(path, filters, { [statusKey]: status.key }) }))} />
    <div ref={controls} className="flex flex-wrap items-center gap-2 2xl:shrink-0 2xl:flex-nowrap">
      {noSearch ? null : suggest ? <SearchSuggest source={suggest} label={searchLabel} value={query} onChange={setQuery} onClear={clearSearch} className={cn('min-w-0 basis-full sm:basis-auto sm:flex-none', 'sm:w-(--search-width) sm:text-sm')} style={hintWidth}
        onSubmit={search => push(queueHref(path, filters, { search }))} filterHref={changes => queueHref(path, filters, changes)} />
      : <form role="search" className={cn('relative min-w-0 basis-full sm:basis-auto sm:flex-none', 'sm:w-(--search-width) sm:text-sm')} style={hintWidth} onSubmit={event => { event.preventDefault(); push(queueHref(path, filters, { search: query.trim() })); }}>
        <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input type="search" aria-label={searchLabel} placeholder={searchLabel} value={query} maxLength={100} onChange={event => setQuery(event.target.value)} className={cn(inputClass, 'mt-0 w-full pl-8', query && 'pr-9')} />
        {query && <ClearSearch onClear={clearSearch} />}
      </form>}
      {sortOptions && <><label className="sr-only" htmlFor="queue-sort">Sort</label>
      <div className="relative flex items-center"><select id="queue-sort" value={sortOptions.some(option => option.value === sortValue) ? sortValue : ''} className={cn(inputClass, 'mt-0 w-auto cursor-pointer appearance-none pr-9')}
        onChange={event => { const [sort, direction] = event.target.value.split(':'); push(queueHref(path, filters, { sort, direction })); }}>
        {!sortOptions.some(option => option.value === sortValue) && <option value="" disabled>Custom order</option>}
        {sortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select><ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 size-4 text-muted-foreground" /></div></>}
      {children}
      {filtered && <Link href={queueHref(path, filters, cleared)} scroll={!keepScroll} onClick={() => setQuery('')} className="inline-flex min-h-(--control) items-center gap-1 rounded-sm px-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"><X aria-hidden="true" className="size-4" />Clear</Link>}
    </div>
  </div>;
}
