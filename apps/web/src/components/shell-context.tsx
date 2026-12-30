'use client';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from 'react';
import { usePathname, useSelectedLayoutSegments } from 'next/navigation';
import type { Crumb } from '@/lib/navigation';
import { comesBack, confirmOnce, guardLeaving, leftRecently, mayLeave, wasAsked, type BackGuard } from './back-guard';

/** Return false to keep the person on the page (for example to confirm discarding unsaved changes). */
export type LeaveGuard = (href: string) => boolean;
interface ShellState { pageLabel: string | null; /** The record a page below it belongs to. */ pageParent: Crumb | null; setPageLabel: (label: string | null, path?: string, parent?: Crumb) => void; mayLeave: (href: string) => boolean;
  /** The page's path: while an IT task's window is open, the page behind it (the address is the task's). */ page: string;
  windowOpen: boolean; /** over: the page a form's window belongs over, for when its address was opened directly. */ setWindowOpen: (open: boolean, over?: string) => void;
  /** The window's own address was opened directly: no page was under it, so closing can't go Back. */ windowDirect: boolean; /** Where the window is drawn: beside the page, which is inert meanwhile. */ windowHost: HTMLElement | null; setWindowHost: (host: HTMLElement | null) => void;
  /** Co-driver open over the window: Esc closes it before the window. */ closeFirstRef: RefObject<(() => void) | null> }
const ShellContext = createContext<ShellState | null>(null);
/** Set inside an IT task's window (components/task-window.tsx); null on a page. */
export const TaskWindowContext = createContext<{ title: HTMLElement | null; tools: HTMLElement | null; says: HTMLElement | null; phone: boolean; saving: boolean; setSaves: Dispatch<SetStateAction<number>>;
  /** A form's window (section 100): its footer, closing it, and its question about what was typed. */ foot: HTMLElement | null; close: () => void; asking: boolean; ask: BackGuard } | null>(null);

export function ShellProvider({ children }: { children: ReactNode }) {
  const [label, setLabel] = useState<{ path: string; label: string | null; parent?: Crumb } | null>(null);
  const pathname = usePathname();
  const [openOver, setOpenOver] = useState<{ over?: string } | null>(null), windowOpen = openOver !== null;
  const setWindowOpen = useCallback((open: boolean, over?: string) => setOpenOver(open ? { over } : null), []);
  const [windowHost, setWindowHost] = useState<HTMLElement | null>(null), closeFirstRef = useRef<(() => void) | null>(null);
  // The router's own answer for the page behind a window, right after Back too. This provider is in the workspace's layout, whose
  // segments follow the page and never the window's slot; a route group's name isn't part of the address.
  const behind = '/' + useSelectedLayoutSegments().filter(segment => !segment.startsWith('(')).join('/');
  const windowDirect = !!openOver?.over && behind === pathname;
  const page = windowOpen ? (windowDirect ? openOver.over! : behind) : pathname;
  // A label belongs to the page that set it, so it never leaks into the next page's breadcrumbs.
  const pageLabel = label?.path === page ? label.label : null, pageParent = label?.path === page ? label.parent ?? null : null;
  const setPageLabel = useCallback((next: string | null, path = window.location.pathname, parent?: Crumb) => setLabel(previous => {
    return previous?.path === path && previous.label === next && previous.parent?.href === parent?.href && previous.parent?.label === parent?.label ? previous : { path, label: next, parent };
  }), []);
  // Every guard on the page lives in back-guard.ts, so links, Back and code that navigates ask them in one order.
  const value = useMemo(() => ({ pageLabel, pageParent, setPageLabel, mayLeave, page, windowOpen, setWindowOpen, windowDirect, windowHost, setWindowHost, closeFirstRef }), [pageLabel, pageParent, setPageLabel, page, windowOpen, setWindowOpen, windowDirect, windowHost]);
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}
export function useShell() {
  const context = useContext(ShellContext);
  if (!context) throw new Error('useShell must be used inside the workspace shell');
  return context;
}
/**
 * Names a record page (an applicant, an IT request) as the last breadcrumb. Renders nothing. A layout effect sets it
 * before the browser paints, so a client navigation never shows the generic label first; the shell leaves the crumb
 * blank until hydration for the same reason.
 */
export function PageCrumb({ label, parent }: { label: string; /** The record this page is under, as a link before it. */ parent?: { label: string; href: string } }) {
  const { setPageLabel, page } = useShell();
  // In a window the breadcrumbs stay the page's behind it.
  const inWindow = useContext(TaskWindowContext) !== null;
  const parentLabel = parent?.label, parentHref = parent?.href;
  useLayoutEffect(() => { if (inWindow) return; setPageLabel(label, page, parentLabel ? { label: parentLabel, href: parentHref } : undefined); return () => setPageLabel(null, page); }, [inWindow, label, page, parentLabel, parentHref, setPageLabel]);
  return null;
}
/** Keeps an IT task's window open while something saves; nothing outside it. A Dialog does it by itself with its busy. */
export function useKeepWindowOpen(saving: boolean) {
  const setSaves = useContext(TaskWindowContext)?.setSaves;
  useEffect(() => {
    if (!saving || !setSaves) return;
    setSaves(count => count + 1);
    return () => setSaves(count => count - 1);
  }, [saving, setSaves]);
}
/** Co-driver, while it is open: over an IT task's window, Esc closes it first and the window next. */
export function useCloseBeforeWindow(open: boolean, close: () => void) {
  const { closeFirstRef } = useShell(), latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    if (!open) return;
    closeFirstRef.current = () => latest.current();
    return () => { closeFirstRef.current = null; };
  }, [open, closeFirstRef]);
}
/** Asks before the shell's breadcrumb and sidebar links, or the browser's Back and Forward, leave this page. */
export function useLeaveGuard(guard: LeaveGuard | null) {
  // Registered once when it turns on, asking whatever guard was passed last: a page passing a new function each render
  // keeps its place, so a dialog opened after it is still asked first.
  const latest = useRef(guard);
  useEffect(() => { latest.current = guard; });
  const active = guard !== null;
  useEffect(() => {
    if (!active) return;
    return guardLeaving(href => latest.current?.(href) ?? true);
  }, [active]);
}
/**
 * A full-page form with unsaved changes: closing or reloading the tab (beforeunload), the shell's links and Back or
 * Forward all ask first. Pass active false once the form is saved or sent, so nothing asks after that.
 */
export function useUnsavedChanges(active: boolean, message = 'Leave without saving your changes?') {
  // This page's address: a window opened over it closes back to it and loses nothing. In a window the text goes with it.
  const shell = useContext(ShellContext)?.page, page = useContext(TaskWindowContext) ? undefined : shell;
  const guard = useCallback<LeaveGuard>(href => comesBack(href, page, window.location) || confirmOnce(message), [message, page]);
  useLeaveGuard(active ? guard : null);
  useWarnOnUnload(active);
}
/** What was typed in a form's window (section 100): every way out asks in the window itself, as a Dialog does. */
export function useWindowChanges(active: boolean) {
  const ask = useContext(TaskWindowContext)?.ask;
  useEffect(() => active && ask ? guardLeaving(ask, true) : undefined, [active, ask]);
  useWarnOnUnload(active);
}
/** Pages outside the workspace shell (the applicant and driver forms): closing or reloading the tab, and Back or Forward, ask first. */
export function useLeaveWarning(active: boolean, message: string) {
  useWarnOnUnload(active);
  useEffect(() => active ? guardLeaving(() => confirmOnce(message)) : undefined, [active, message]);
}
function useWarnOnUnload(active: boolean) {
  useEffect(() => {
    if (!active) return;
    // Quiet when the person just agreed to leave here (a link that loads a whole page), so they aren't asked twice.
    const warn = (event: BeforeUnloadEvent) => { if (!leftRecently()) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);
}
/** onClick for shell links: lets the page's guard keep the person here. Clicks back-guard.ts already put to the guards aren't asked twice. */
export function useGuardedLink() {
  return (href: string) => (event: React.MouseEvent) => {
    if (event.defaultPrevented || wasAsked(event.nativeEvent) || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    if (!mayLeave(href)) event.preventDefault();
  };
}
