'use client';
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'next/navigation';
import { Maximize2, X } from 'lucide-react';
import { Button } from './ui/button';
import { PageHeader } from './workspace-ui';
import { SessionEndedAlert } from './session-ended-alert';
import { guardLeaving } from './back-guard';
import { TaskWindowContext, useShell } from './shell-context';

const TITLE = 'task-window-title';
const PHONE = '(max-width: 639px)';
const watchPhone = (changed: () => void) => { const media = window.matchMedia(PHONE); media.addEventListener('change', changed); return () => media.removeEventListener('change', changed); };
const usePhone = () => useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches, () => false);

/**
 * Section 95: an IT task over the list or board it was opened from, with the task's own page inside. The address is the task's, so
 * a refresh, a new tab or a link from elsewhere shows the full page. Not a browser dialog, which would switch off Co-driver and
 * messages: the shell makes the page behind inert instead (globals.css stops it scrolling, and hides the window while a dialog is
 * open). X and Esc go Back, so all three do the same.
 */
export function TaskWindow({ children }: { children: ReactNode }) {
  const router = useRouter(), pathname = usePathname(), phone = usePhone();
  const { windowHost, setWindowOpen, page, closeFirstRef } = useShell();
  const [title, setTitle] = useState<HTMLElement | null>(null), [tools, setTools] = useState<HTMLElement | null>(null), [says, setSays] = useState<HTMLElement | null>(null);
  const [saves, setSaves] = useState(0), saving = saves > 0;
  const closing = useRef(false), place = useRef({ task: pathname, page });
  useLayoutEffect(() => { setWindowOpen(true); return () => setWindowOpen(false); }, [setWindowOpen]);
  useEffect(() => { place.current = { task: pathname, page }; closing.current = false; }, [pathname, page]);
  // While something saves the window stays open, whichever way out is tried.
  useEffect(() => saving ? guardLeaving(() => false) : undefined, [saving]);
  const close = useCallback(() => {
    // Once per task: a second Esc before Back is done would leave the list as well.
    if (saving || closing.current) return;
    closing.current = true; setTimeout(() => { closing.current = false; }, 1000);
    router.back();
  }, [router, saving]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A menu has already taken its Esc, and an open dialog takes its own.
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      if (closeFirstRef.current) closeFirstRef.current(); else close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close, closeFirstRef]);
  // Closed: the list behind shows what changed, and the focus goes back to the task's row or card, or the page's title without one.
  useEffect(() => () => { const { task, page: behind } = place.current; requestAnimationFrame(() => {
    if (document.querySelector('[data-task-window]') || window.location.pathname !== behind) return;
    const link = [...document.querySelectorAll<HTMLElement>('main a[href]')].find(item => item.getAttribute('href') === task && item.checkVisibility());
    const heading = document.querySelector<HTMLElement>('main h1');
    if (!link && heading) heading.tabIndex = -1;
    (link ?? heading)?.focus({ preventScroll: true });
    router.refresh();
  }); }, [router]);
  const value = useMemo(() => ({ title, tools, says, phone, saving, setSaves }), [title, tools, says, phone, saving]);
  if (!windowHost) return null;
  return createPortal(<div data-task-window className="fixed inset-0 z-30 grid grid-cols-1 place-items-center bg-overlay sm:p-6">
    <div role="dialog" aria-labelledby={TITLE} aria-busy={saving} className="flex h-dvh w-full min-w-0 max-w-6xl flex-col overflow-hidden bg-background shadow-lg sm:h-auto sm:max-h-[90dvh] sm:rounded-lg sm:border">
      <div className="flex shrink-0 items-start gap-4 border-b bg-card px-4 py-4 sm:px-6">
        <div ref={setTitle} className="min-w-0 flex-1" />
        <div className="flex shrink-0 items-center gap-2">
          <div ref={setTools} className="hidden items-center gap-2 sm:flex" />
          <Button variant="ghost" size="icon" className="max-sm:size-11" aria-label="Close" title="Close" disabled={saving} onClick={close}><X aria-hidden="true" className="size-5" /></Button>
        </div>
      </div>
      {/* Outside the part that scrolls, so it is seen wherever the task was left. */}
      <div className="shrink-0 px-4 pt-4 empty:hidden sm:px-6 sm:pt-6 [&>div]:mb-0"><SessionEndedAlert /></div>
      {/* What Check now found, by its button: a long checklist is often scrolled past its start. */}
      <div ref={setSays} className="shrink-0 bg-card px-4 has-[p]:border-b has-[p]:pb-3 sm:px-6" />
      {/* Room at the end for the Co-driver button, as under a page. */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-24 pt-4 sm:px-6 sm:pt-6">
        <TaskWindowContext.Provider value={value}>{title && tools && says && children}</TaskWindowContext.Provider>
      </div>
    </div>
  </div>, windowHost);
}

/**
 * An IT task's header: the page's own on its full page; in the window, its title and buttons go in the window's header (on a phone the
 * buttons lead the content). status: a line that stays in sight under the header (Check now's answer). noTask: the window shows a task that is loading, failed or gone, so it has no page to open.
 */
export function TaskHeader({ noTask = false, status, ...props }: Parameters<typeof PageHeader>[0] & { noTask?: boolean; status?: ReactNode }) {
  const place = useContext(TaskWindowContext);
  if (place?.title && place.tools && place.says) return <><WindowHeader {...props} title={props.title} noTask={noTask} place={{ ...place, title: place.title, tools: place.tools }} />{createPortal(status, place.says)}</>;
  return status ? <div><PageHeader {...props} />{status}</div> : <PageHeader {...props} />;
}
function WindowHeader({ title, badge, meta, description, action, noTask, place }: Parameters<typeof PageHeader>[0] & { noTask: boolean; place: { title: HTMLElement; tools: HTMLElement; phone: boolean; saving: boolean } }) {
  const heading = useRef<HTMLHeadingElement>(null), pathname = usePathname();
  // The window opened, or shows another task or state: its title is heard first. Someone typing in Co-driver keeps their place.
  useEffect(() => {
    const now = document.activeElement;
    if (now?.closest('[data-beside-window]') && now.tagName !== 'A') return;
    heading.current?.focus({ preventScroll: true });
  }, []);
  return <>
    {createPortal(<>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h2 ref={heading} id={TITLE} data-task={noTask ? undefined : ''} tabIndex={-1} className="text-lg font-semibold outline-none wrap-anywhere">{title}</h2>{badge}</div>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      {meta && <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">{meta.map((item, index) => <li key={index} className="min-w-0 wrap-anywhere">{item}</li>)}</ul>}
    </>, place.title)}
    {place.phone ? action && <div className="[&_button]:min-h-11 [&_button]:flex-1">{action}</div> : createPortal(<>{action}
      {/* The same address, so the saving guard isn't asked about it. */}
      {!noTask && <Button asChild variant="ghost" size="icon"><a href={pathname} aria-label="Open as a page" title="Open as a page" onClick={event => { if (place.saving) event.preventDefault(); }}><Maximize2 aria-hidden="true" className="size-4" /></a></Button>}</>, place.tools)}
  </>;
}

/** Keeps the window open while a task saves; nothing on its full page. */
export function useKeepWindowOpen(saving: boolean) {
  const setSaves = useContext(TaskWindowContext)?.setSaves;
  useEffect(() => {
    if (!saving || !setSaves) return;
    setSaves(count => count + 1);
    return () => setSaves(count => count - 1);
  }, [saving, setSaves]);
}

/** The window while its task loads. */
export function TaskWindowLoading() {
  return <><TaskHeader noTask title="Loading the task…" /><p role="status" className="text-sm text-muted-foreground">This can take up to a minute if the service is starting up.</p></>;
}
/** The task was removed since the list loaded. */
export function TaskWindowGone() {
  return <><TaskHeader noTask title="This task isn’t here" /><p className="text-sm">It may have been removed since the list loaded. Close this and refresh the list.</p></>;
}
