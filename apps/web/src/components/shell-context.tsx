'use client';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { confirmOnce, guardBack } from './back-guard';

/** Return false to keep the person on the page (for example to confirm discarding unsaved changes). */
export type LeaveGuard = (href: string) => boolean;
interface ShellState { pageLabel: string | null; setPageLabel: (label: string | null, path?: string) => void; guardsRef: { current: LeaveGuard[] }; mayLeave: (href: string) => boolean }
const ShellContext = createContext<ShellState | null>(null);

export function ShellProvider({ children }: { children: ReactNode }) {
  const [label, setLabel] = useState<{ path: string; label: string | null } | null>(null);
  const pathname = usePathname();
  // Every guard on the page (two imports on one page each keep their own); the newest answers first.
  const guardsRef = useRef<LeaveGuard[]>([]);
  const mayLeave = useCallback((href: string) => [...guardsRef.current].reverse().every(ask => ask(href)), []);
  // A label belongs to the page that set it, so it never leaks into the next page's breadcrumbs.
  const pageLabel = label?.path === pathname ? label.label : null;
  const setPageLabel = useCallback((next: string | null, path = window.location.pathname) => setLabel(previous => {
    return previous?.path === path && previous.label === next ? previous : { path, label: next };
  }), []);
  const value = useMemo(() => ({ pageLabel, setPageLabel, guardsRef, mayLeave }), [pageLabel, setPageLabel, mayLeave]);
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
export function PageCrumb({ label }: { label: string }) {
  const { setPageLabel } = useShell();
  const pathname = usePathname();
  useLayoutEffect(() => { setPageLabel(label, pathname); return () => setPageLabel(null, pathname); }, [label, pathname, setPageLabel]);
  return null;
}
/** Asks before the shell's breadcrumb and sidebar links, or the browser's Back and Forward, leave this page. */
export function useLeaveGuard(guard: LeaveGuard | null) {
  const { guardsRef } = useShell();
  // Registered once when it turns on, asking whatever guard was passed last: a page passing a new function each render
  // keeps its place, so a dialog opened after it is still asked first.
  const latest = useRef(guard);
  useEffect(() => { latest.current = guard; });
  const active = guard !== null;
  useEffect(() => {
    if (!active) return;
    const ask: LeaveGuard = href => latest.current?.(href) ?? true;
    guardsRef.current = [...guardsRef.current, ask];
    const stopBack = guardBack(ask);
    return () => { guardsRef.current = guardsRef.current.filter(item => item !== ask); stopBack(); };
  }, [active, guardsRef]);
}
/**
 * A full-page form with unsaved changes: closing or reloading the tab (beforeunload), the shell's links and Back or
 * Forward all ask first. Pass active false once the form is saved or sent, so nothing asks after that.
 */
export function useUnsavedChanges(active: boolean, message = 'Leave without saving your changes?') {
  const guard = useCallback<LeaveGuard>(() => confirmOnce(message), [message]);
  useLeaveGuard(active ? guard : null);
  useWarnOnUnload(active);
}
/** Pages outside the workspace shell (the applicant and driver forms): closing or reloading the tab, and Back or Forward, ask first. */
export function useLeaveWarning(active: boolean, message: string) {
  useWarnOnUnload(active);
  useEffect(() => active ? guardBack(() => confirmOnce(message)) : undefined, [active, message]);
}
function useWarnOnUnload(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);
}
/** onClick for shell links: lets the page's guard keep the person here. */
export function useGuardedLink() {
  const { mayLeave } = useShell();
  return (href: string) => (event: React.MouseEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    if (!mayLeave(href)) event.preventDefault();
  };
}
