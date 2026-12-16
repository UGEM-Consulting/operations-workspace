'use client';
import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useShell } from '@/components/shell-context';
import { cn } from '@/lib/utils';
import { SEARCH_INDEX, searchSettings, type SearchEntry } from './search-index';

export interface SettingsNavItem { href: string; label: string; mark?: 'warning' | 'danger' }

/** Something on that page needs you: a diamond for broken, a dot for a warning, so colour isn't the only difference. */
export function NeedMark({ tone }: { tone: 'warning' | 'danger' }) {
  return <span role="img" aria-label={tone === 'danger' ? 'Broken, needs you' : 'Needs you'}
    className={cn('inline-block shrink-0', tone === 'danger' ? 'size-2 rotate-45 bg-danger' : 'size-2 rounded-full bg-warning')} />;
}

/**
 * Brings a field into view and marks it for two seconds (data-settings-found, styled in globals.css); waits up to 10 seconds for it
 * while its page loads. A newer pick cancels an older wait. A Danger zone row gets focus itself, never its button, so Enter can't
 * open its dialog by accident.
 */
let picked = 0;
function highlight(id: string, pick = ++picked, tries = 100) {
  if (pick !== picked) return;
  const element = document.getElementById(id);
  if (!element) { if (tries > 0) window.setTimeout(() => highlight(id, pick, tries - 1), 100); return; }
  element.scrollIntoView({ block: 'center' });
  if (id.startsWith('danger-')) { element.tabIndex = -1; element.focus({ preventScroll: true }); }
  else (element.matches('input, textarea, select, button') ? element : element.querySelector<HTMLElement>('input, textarea, select, button'))?.focus({ preventScroll: true });
  element.setAttribute('data-settings-found', '');
  window.setTimeout(() => element.removeAttribute('data-settings-found'), 2000);
}

/**
 * Section 78's search: finds any setting by its name or a common word (2FA, AI, cost, limit, key), including those on other
 * Admin pages, from a fixed list in the browser. Nothing typed is sent anywhere. The arrows and Enter pick; Escape clears.
 */
function SettingsSearch({ pages, nav, features }: { pages: string[]; nav: string[]; features: string[] }) {
  const router = useRouter(), { mayLeave } = useShell();
  const [query, setQuery] = useState(''), [active, setActive] = useState(0), [open, setOpen] = useState(false);
  const listId = useId(), input = useRef<HTMLInputElement>(null);
  const onPage = (href: string) => pages.some(page => href === page || href.startsWith(`${page}#`) || href.startsWith(`${page}/`));
  const available = SEARCH_INDEX.filter(entry => (!entry.needs || features.includes(entry.needs)) && (entry.nav ? nav.includes(entry.nav) : onPage(entry.href)));
  const results = searchSettings(query, available).slice(0, 8);
  const shown = open && !!query.trim();
  function go(entry: SearchEntry) {
    const [path, id] = entry.href.split('#');
    if (!mayLeave(path)) return;
    setQuery(''); setOpen(false);
    router.push(path);
    if (id) highlight(id);
  }
  return <div className="relative">
    <label htmlFor={`${listId}-input`} className="sr-only">Search settings</label>
    <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
    <input ref={input} id={`${listId}-input`} type="search" role="combobox" aria-expanded={shown && results.length > 0} aria-controls={listId} aria-autocomplete="list" placeholder="Search settings"
      aria-activedescendant={shown && results.length ? `${listId}-${active}` : undefined} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} value={query} autoComplete="off"
      className="h-(--control) w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm"
      onChange={event => { setQuery(event.currentTarget.value); setActive(0); setOpen(true); }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); setActive(index => Math.min(index + 1, results.length - 1)); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(index - 1, 0)); }
        else if (event.key === 'Enter' && results[active]) { event.preventDefault(); go(results[active]); }
        else if (event.key === 'Escape') { if (query) setQuery(''); else input.current?.blur(); }
      }} />
    {/* Always mounted, so a screen reader hears how many were found. */}
    <p className="sr-only" aria-live="polite">{query.trim() ? (results.length ? `${results.length} ${results.length === 1 ? 'setting' : 'settings'} found` : 'No setting matches') : ''}</p>
    {shown && <div className="absolute inset-x-0 top-full z-30 mt-1 rounded-md border border-border bg-popover p-1 shadow-md">
      {results.length ? <ul id={listId} role="listbox" aria-label="Settings found">{results.map((entry, index) => <li key={entry.href + entry.label} id={`${listId}-${index}`} role="option" aria-selected={index === active}
        className={cn('cursor-pointer rounded-sm px-3 py-2', index === active ? 'bg-accent' : 'hover:bg-accent')} onMouseEnter={() => setActive(index)} onMouseDown={event => { event.preventDefault(); go(entry); }}>
        <span className="block text-sm font-medium">{entry.label}</span><span className="block text-xs text-muted-foreground">{entry.where}</span></li>)}</ul>
        : <p className="px-3 py-2 text-sm text-muted-foreground">No setting matches “{query.trim()}”. Try another word, or open a page from the list.</p>}
    </div>}
  </div>;
}

/**
 * Section 78: Settings' own list (the Lists page's pattern) with search above it. On a computer it stays on the left of every
 * Settings page; on a phone the Overview is the list, so only the search shows there, and only on the Overview.
 */
export function SettingsNav({ items, nav, features }: { items: SettingsNavItem[]; nav: string[]; features: string[] }) {
  const pathname = usePathname();
  const current = (href: string) => href === '/settings' ? pathname === '/settings' : pathname === href || pathname.startsWith(`${href}/`);
  return <div className={cn('space-y-3 lg:sticky lg:top-6 lg:block', pathname !== '/settings' && 'hidden')}>
    <SettingsSearch pages={items.filter(item => item.href !== '/settings').map(item => item.href)} nav={nav} features={features} />
    <Card className="hidden p-2 lg:block">
      <nav aria-label="Settings" className="grid">
        {items.map(item => <Link key={item.href} href={item.href} aria-current={current(item.href) ? 'page' : undefined}
          className={cn('flex h-9 items-center justify-between gap-3 rounded-sm px-3 text-sm', current(item.href) ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
          {item.label}{item.mark && <NeedMark tone={item.mark} />}</Link>)}
      </nav>
    </Card>
  </div>;
}
