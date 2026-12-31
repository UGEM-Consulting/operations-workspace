'use client';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import type { Identity } from '@/lib/auth';
import { brand } from '@/lib/brand';
import { cn } from '@/lib/utils';
import { breadcrumbTrail, SIDEBAR_COOKIE, type WorkspaceCounts } from '@/lib/navigation';
import { SessionEndedAlert } from './session-ended-alert';
import { AppearanceSelect } from './appearance-select';
import { listenForRows } from './row-open';
import { NotificationBell } from './notification-bell';
import { SearchSuggest } from './search-suggest';
import { Sidebar } from './sidebar';
import { ShellProvider, useGuardedLink, useShell } from './shell-context';
import { Breadcrumbs } from './ui/breadcrumbs';
import { Button } from './ui/button';
import { CoDriver } from '@/features/co-driver/co-driver';
import { ClaimsCoDriver, isClaimsPage } from '@/features/co-driver/claims-co-driver';
import { StaffCoDriver } from '@/features/co-driver/staff-co-driver';

/** Sidebar, top bar (breadcrumbs, notifications, appearance) and page. Counts are null when they could not be loaded. */
export function WorkspaceShell({ identity, counts, collapsed = false, children }: { identity: Identity; counts: WorkspaceCounts | null; collapsed?: boolean; children: ReactNode }) {
  return <ShellProvider><Shell identity={identity} counts={counts} initiallyCollapsed={collapsed}>{children}</Shell></ShellProvider>;
}
const subscribeNothing = () => () => undefined;
// The top bar's search (SearchEverywhereScreen): for those it finds something for. The API applies each page's own rules; this only hides an empty box.
const SEARCHERS = ['SYSTEM_ADMIN', 'DISPATCHER_MANAGER', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF', 'GENERAL_MANAGER'];
function TopSearch() {
  const [query, setQuery] = useState('');
  return <SearchSuggest source="everywhere" label="Search people, drivers, teams…" value={query} onChange={setQuery} shortcut iconOnPhone className="sm:w-72 xl:w-80" />;
}
/**
 * One Co-driver button, and the page decides which (section 80): the claims Co-driver on Insurance pages and Reports › Insurance,
 * IT's everywhere else. Each keeps its own conversation and limits.
 */
function CoDriverDock({ identity }: { identity: Identity }) {
  const pathname = usePathname(), tab = useSearchParams().get('tab');
  if (identity.claimsCoDriver && isClaimsPage(pathname, tab, identity.user.role)) return <ClaimsCoDriver userId={identity.user.id} firstName={identity.user.firstName} />;
  if (identity.coDriver) return <CoDriver userId={identity.user.id} firstName={identity.user.firstName} />;
  // Section 81 slice 6: Co-driver for staff, only for those who have neither of the others (the API never gives both; never two buttons).
  return identity.staffCoDriver && !identity.claimsCoDriver ? <StaffCoDriver userId={identity.user.id} firstName={identity.user.firstName} /> : null;
}
function Shell({ identity, counts, initiallyCollapsed, children }: { identity: Identity; counts: WorkspaceCounts | null; initiallyCollapsed: boolean; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(initiallyCollapsed);
  // Remembered per browser for a year; a display preference only, never read for access decisions.
  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? 'collapsed' : 'expanded'}; path=/; max-age=31536000; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
  }
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLElement>(null);
  const { pageLabel, pageParent, page, windowOpen, setWindowHost } = useShell();
  const guarded = useGuardedLink();
  // The server cannot know a record page's name (its PageCrumb runs in the browser), so until hydration the record
  // crumb is a blank placeholder (see Breadcrumbs) instead of announcing the generic "Details" first.
  const hydrated = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const crumbs = breadcrumbTrail(identity.navigation, page, pageLabel ?? (hydrated ? null : ' '), pageParent);
  // Pressing anywhere on a row opens what its name links to (section 103).
  useEffect(listenForRows, []);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const close = () => { if (media.matches) drawer.current?.close(); };
    media.addEventListener('change', close);
    return () => media.removeEventListener('change', close);
  }, []);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [open]);
  function navigate() { drawer.current?.close(); requestAnimationFrame(() => main.current?.focus()); }
  const navigationCounts = counts?.navigation ?? {};
  return <div data-density="compact" className="min-h-dvh bg-background lg:flex">
    <a href="#main" inert={windowOpen} className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-4">Skip to content</a>
    <aside aria-label="Workspace" inert={windowOpen} className={cn('sticky top-0 hidden h-dvh shrink-0 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar lg:flex lg:w-16', !collapsed && 'xl:w-64')}>
      <Sidebar identity={identity} counts={navigationCounts} collapsed={collapsed} onToggle={toggleCollapsed} />
    </aside>
    <div className="flex min-w-0 flex-1 flex-col">
      <header inert={windowOpen} className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-card px-3 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Button variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Open navigation" aria-expanded={open} aria-controls="workspace-drawer" onClick={() => { drawer.current?.showModal(); setOpen(true); }}><Menu aria-hidden="true" className="size-5" /></Button>
          <Breadcrumbs items={crumbs} onLinkClick={guarded} />
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {(SEARCHERS.includes(identity.user.role) || identity.navigation.some(item => item.href.startsWith('/view/dispatch/') || item.href.startsWith('/view/safety/'))) && <TopSearch key={page} />}
          {counts && counts.unreadNotifications !== null && <NotificationBell unread={counts.unreadNotifications} allHref={identity.navigation.some(item => item.key === 'safetyhome') ? '/safety#updates' : '/dashboard#updates'} />}
          <AppearanceSelect />
        </div>
      </header>
      <main ref={main} id="main" tabIndex={-1} inert={windowOpen} className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6 outline-none sm:px-8 sm:py-8 xl:px-10"><SessionEndedAlert />{children}</main>
      {/* Room under the page for the Co-driver button, so it never covers a page's own buttons at the bottom. */}
      <footer inert={windowOpen} className={cn('mx-4 border-t py-5 text-xs text-muted-foreground sm:mx-8 xl:mx-10', (identity.coDriver || identity.claimsCoDriver || identity.staffCoDriver) && 'pb-24')}>{brand.displayName} · Internal workspace</footer>
      {/* An IT task's window (section 95): beside the page, which is inert while it is open; Co-driver and messages stay in use over it. */}
      <div ref={setWindowHost} />
      <div data-beside-window><CoDriverDock identity={identity} /></div>
    </div>
    <dialog ref={drawer} id="workspace-drawer" aria-label="Workspace navigation" onClose={() => setOpen(false)} className="fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-dvh w-[min(320px,90vw)] max-w-none border-0 bg-sidebar p-0 backdrop:bg-overlay">
      <div className="relative flex min-h-full flex-col">
        <button autoFocus onClick={() => drawer.current?.close()} aria-label="Close navigation" className="absolute right-2 top-1.5 z-10 grid size-11 place-items-center rounded-md text-sidebar-active-foreground hover:bg-sidebar-active focus-visible:outline-sidebar-accent"><X aria-hidden="true" className="size-4" /></button>
        {open && <Sidebar drawer identity={identity} counts={navigationCounts} onNavigate={navigate} />}
      </div>
    </dialog>
  </div>;
}
