'use client';
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Maximize2, X } from 'lucide-react';
import { Button } from './ui/button';
import { DiscardQuestion } from './ui/discard-question';
import { PageHeader } from './workspace-ui';
import { SessionEndedAlert } from './session-ended-alert';
import { guardedBack, guardLeaving, mayReload, type BackGuard } from './back-guard';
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
 * Section 100: over makes it a form's window (New claim). It has a footer (WindowFoot), asks about what was typed in the window
 * itself (useWindowChanges), and, opened by its own address, closes to over instead of going Back.
 */
export function TaskWindow({ children, over }: { children: ReactNode; over?: string }) {
  const router = useRouter(), pathname = usePathname(), query = useSearchParams().toString(), phone = usePhone();
  const { windowHost, setWindowOpen, windowDirect, page, closeFirstRef } = useShell();
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const [asking, setAsking] = useState<{ go: () => void } | null>(null), keep = useRef<HTMLButtonElement>(null), lastField = useRef<HTMLElement | null>(null), agreed = useRef(false);
  const [title, setTitle] = useState<HTMLElement | null>(null), [tools, setTools] = useState<HTMLElement | null>(null), [says, setSays] = useState<HTMLElement | null>(null);
  const [saves, setSaves] = useState(0), saving = saves > 0;
  const closing = useRef(false), place = useRef({ task: pathname, query, page });
  useLayoutEffect(() => { setWindowOpen(true, over); return () => setWindowOpen(false); }, [setWindowOpen, over]);
  useEffect(() => { place.current = { task: pathname, query, page }; closing.current = false; }, [pathname, query, page]);
  // While something saves the window stays open, whichever way out is tried.
  useEffect(() => saving ? guardLeaving(() => false) : undefined, [saving]);
  const leave = useCallback(() => { if (windowDirect) router.replace(place.current.page); else router.back(); }, [router, windowDirect]);
  const ask = useCallback<BackGuard>((href, retry) => {
    if (agreed.current) return true;
    // An open Co-driver closes first where it would hide the question: up to 1279px it covers the window (globals.css makes room
    // from there), and at any width its own dialog hides it.
    if (document.querySelector('dialog[open]') || !window.matchMedia('(min-width: 1280px)').matches) closeFirstRef.current?.();
    setAsking({ go: retry ?? (() => { if (href === place.current.page) leave(); else router.push(href); }) });
    return false;
  }, [closeFirstRef, leave, router]);
  // Again in the next frame: Co-driver, just closed, gives the focus to its button.
  useEffect(() => { if (!asking) return; keep.current?.focus(); const frame = requestAnimationFrame(() => keep.current?.focus()); return () => cancelAnimationFrame(frame); }, [asking]);
  function keepEditing() {
    setAsking(null);
    requestAnimationFrame(() => { lastField.current?.focus(); if (document.activeElement !== lastField.current) document.getElementById(TITLE)?.focus(); });
  }
  function discard() {
    const go = asking?.go;
    // The Back or link that was stopped runs again; its guards are asked once more and now say yes.
    agreed.current = true; setTimeout(() => { agreed.current = false; }, 1000);
    setAsking(null); go?.();
  }
  const close = useCallback(() => {
    // Once per task: a second Esc before Back is done would leave the list as well.
    if (saving || closing.current) return;
    if (!guardedBack(leave, place.current.page)) return;
    closing.current = true; setTimeout(() => { closing.current = false; }, 1000);
  }, [leave, saving]);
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
  useEffect(() => () => { const { task, query: asked, page: behind } = place.current; requestAnimationFrame(() => {
    if (document.querySelector('[data-task-window]') || window.location.pathname !== behind) return;
    // By its whole address first: From Telegram has a Start a claim for each report.
    const links = [...document.querySelectorAll<HTMLElement>('main a[href]')].filter(item => item.checkVisibility());
    const link = links.find(item => item.getAttribute('href') === `${task}?${asked}`) ?? links.find(item => item.getAttribute('href') === task);
    const heading = document.querySelector<HTMLElement>('main h1');
    if (!link && heading) heading.tabIndex = -1;
    // A row's name shows where the list was left, however the window was closed: a browser draws no ring after a mouse press (section 103).
    if (link?.matches('[data-row-link]')) { link.dataset.focusRing = ''; link.addEventListener('blur', () => { delete link.dataset.focusRing; }, { once: true }); }
    (link ?? heading)?.focus({ preventScroll: true });
    router.refresh();
  }); }, [router]);
  const value = useMemo(() => ({ title, tools, says, phone, saving, setSaves, foot, close, asking: asking !== null, ask }), [title, tools, says, phone, saving, foot, close, asking, ask]);
  if (!windowHost) return null;
  return createPortal(<div data-task-window data-form-window={over ? '' : undefined} className="fixed inset-0 z-30 grid grid-cols-1 place-items-center bg-overlay sm:p-6">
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
        {asking && <DiscardQuestion keepRef={keep} onKeep={keepEditing} onDiscard={discard} />}
        <div inert={asking !== null} onFocusCapture={event => { /* Cancel and the title are drawn elsewhere, though React sends their focus here. */ if (event.target instanceof HTMLElement && event.currentTarget.contains(event.target)) lastField.current = event.target; }}>
          <TaskWindowContext.Provider value={value}>{title && tools && says && (!over || foot) && children}</TaskWindowContext.Provider>
        </div>
      </div>
      {over && <div ref={setFoot} className="flex shrink-0 items-center justify-between gap-3 border-t bg-card px-4 py-4 empty:hidden sm:px-6" />}
    </div>
  </div>, windowHost);
}

/** A form's window: closing on the left, always in sight, and its main button on the right. */
export function WindowFoot({ closeLabel = 'Cancel', children }: { closeLabel?: string; children?: ReactNode }) {
  const place = useContext(TaskWindowContext);
  if (!place?.foot) return null;
  return createPortal(<><Button type="button" variant="outline" disabled={place.saving} onClick={place.close}>{closeLabel}</Button>
    {children && <fieldset disabled={place.saving || place.asking} className="min-w-0 max-sm:flex-1 [&_button]:w-full sm:[&_button]:w-auto">{children}</fieldset>}</>, place.foot);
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
      {!noTask && <Button asChild variant="ghost" size="icon"><a href={pathname} aria-label="Open as a page" title="Open as a page" onClick={event => { const newTab = event.metaKey || event.ctrlKey || event.shiftKey; if (place.saving || (!newTab && !mayReload())) event.preventDefault(); }}><Maximize2 aria-hidden="true" className="size-4" /></a></Button>}</>, place.tools)}
  </>;
}

/** The window while its task loads. */
export function TaskWindowLoading() {
  return <><TaskHeader noTask title="Loading the task…" /><p role="status" className="text-sm text-muted-foreground">This can take up to a minute if the service is starting up.</p></>;
}
/** The task was removed since the list loaded. */
export function TaskWindowGone() {
  return <><TaskHeader noTask title="This task isn’t here" /><p className="text-sm">It may have been removed since the list loaded. Close this and refresh the list.</p></>;
}
