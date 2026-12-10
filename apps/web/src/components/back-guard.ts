/**
 * Back and Forward for unsaved changes. Client navigation never fires beforeunload, and Next's router acts on popstate,
 * which can't be undone, so this uses the browser's Navigation API: a same-document traversal is cancelled before it
 * happens, the guards are asked, and on yes the same traversal runs again. Browsers without the API (or a traversal the
 * browser won't let a page cancel, such as a second Back with no click or key press in between) go back as before;
 * leaving the document still asks through beforeunload.
 *
 * Kept free of React so its decisions can be unit tested (back-guard.test.ts).
 */

/** Return false to stay. A guard may show its own question (a dialog's Discard alert) and return false. */
export type BackGuard = () => boolean;

interface TraverseEvent { navigationType: string; cancelable: boolean; destination: { key: string; sameDocument: boolean }; preventDefault(): void }
export interface NavigationLike {
  addEventListener(type: 'navigate', listener: (event: TraverseEvent) => void): void;
  traverseTo(key: string): unknown;
}

export function createBackGuard(navigation: NavigationLike | null, later: (task: () => void) => void = task => setTimeout(task, 0)) {
  const guards: BackGuard[] = [];
  let listening = false, letThrough: string | null = null;
  function onNavigate(event: TraverseEvent) {
    if (event.navigationType !== 'traverse') return;
    const key = event.destination.key;
    // The traversal a person agreed to, run again: let it through once.
    if (letThrough === key) { letThrough = null; return; }
    if (!guards.length || !event.destination.sameDocument || !event.cancelable) return;
    event.preventDefault();
    // Asked after this event, so a window.confirm never runs inside the browser's navigation step.
    later(() => {
      // The newest guard (an open dialog) answers first; one saying stay keeps the person here.
      if (![...guards].reverse().every(ask => ask())) return;
      letThrough = key;
      try { void Promise.resolve(navigation?.traverseTo(key)).catch(() => { letThrough = null; }); } catch { letThrough = null; }
    });
  }
  return {
    /** Adds a guard until the returned function is called. */
    add(guard: BackGuard) {
      if (navigation && !listening) { navigation.addEventListener('navigate', onNavigate); listening = true; }
      guards.push(guard);
      return () => { const at = guards.lastIndexOf(guard); if (at >= 0) guards.splice(at, 1); };
    },
    get size() { return guards.length; },
  };
}

let shared: ReturnType<typeof createBackGuard> | null = null;
/** The page's one controller; only in the browser. */
export function guardBack(guard: BackGuard) {
  if (typeof window === 'undefined') return () => {};
  shared ??= createBackGuard((window as unknown as { navigation?: NavigationLike }).navigation ?? null);
  return shared.add(guard);
}
