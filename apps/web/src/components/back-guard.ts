/**
 * Back and Forward for unsaved changes. Client navigation never fires beforeunload, and Next's router acts on popstate,
 * which can't be undone, so this uses the browser's Navigation API: a same-document traversal is cancelled before it
 * happens, the guards are asked, and on yes the same traversal runs again. Browsers without the API (or a traversal the
 * browser won't let a page cancel, such as a second Back with no click or key press in between) go back as before;
 * leaving the document still asks through beforeunload.
 *
 * Kept free of React so its decisions can be unit tested (back-guard.test.ts).
 */

/** Gets where the person is going; return false to stay. A guard may show its own question (a dialog's Discard alert) and return false. */
export type BackGuard = (href: string) => boolean;

interface TraverseEvent { navigationType: string; cancelable: boolean; destination: { key: string; url: string; sameDocument: boolean }; preventDefault(): void }
/** traverseTo answers { committed, finished }: promises that reject when the traversal is cut short. */
interface TraverseResult { committed?: Promise<unknown>; finished?: Promise<unknown> }
export interface NavigationLike {
  addEventListener(type: 'navigate', listener: (event: TraverseEvent) => void): void;
  traverseTo(key: string): TraverseResult | undefined;
}

/** The traversal a person agreed to is let through only if it starts this soon; later it asks again. */
const LET_THROUGH_MS = 1000;

export function createBackGuard(navigation: NavigationLike | null, later: (task: () => void) => void = task => setTimeout(task, 0), now: () => number = Date.now) {
  const guards: BackGuard[] = [];
  let listening = false, letThrough: { key: string; until: number } | null = null;
  function onNavigate(event: TraverseEvent) {
    if (event.navigationType !== 'traverse') return;
    const key = event.destination.key, agreed = letThrough;
    letThrough = null;
    // The traversal a person agreed to, run again: let it through once, and only now.
    if (agreed?.key === key && now() <= agreed.until) return;
    if (!guards.length || !event.destination.sameDocument || !event.cancelable) return;
    event.preventDefault();
    const href = event.destination.url;
    // Asked after this event, so a window.confirm never runs inside the browser's navigation step.
    later(() => {
      if (!askAll(guards, href)) return;
      letThrough = { key, until: now() + LET_THROUGH_MS };
      const forget = () => { if (letThrough?.key === key) letThrough = null; };
      try {
        const result = navigation?.traverseTo(key);
        result?.committed?.catch(forget); result?.finished?.catch(forget);
      } catch { forget(); }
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

/** The newest guard (an open dialog) answers first; one saying stay keeps the person here. */
export function askAll(guards: readonly BackGuard[], href: string) {
  return [...guards].reverse().every(ask => ask(href));
}

let agreedInThisRound = false;
/**
 * window.confirm for one page's unsaved changes, asked once per leaving: when several forms on a page guard (two cards,
 * two imports), the first yes answers for the others in the same round of asking instead of a second box.
 */
export function confirmOnce(message: string, ask: (message: string) => boolean = text => window.confirm(text), later: (task: () => void) => void = task => setTimeout(task, 0)) {
  if (agreedInThisRound) return true;
  if (!ask(message)) return false;
  agreedInThisRound = true;
  later(() => { agreedInThisRound = false; });
  return true;
}

let shared: ReturnType<typeof createBackGuard> | null = null;
/** The page's one controller; only in the browser. */
export function guardBack(guard: BackGuard) {
  if (typeof window === 'undefined') return () => {};
  shared ??= createBackGuard((window as unknown as { navigation?: NavigationLike }).navigation ?? null);
  return shared.add(guard);
}
