/**
 * Asking before unsaved changes are lost, in one place for every way out of a page in the app:
 * - Back and Forward. Client navigation never fires beforeunload, and Next's router acts on popstate, which can't be
 *   undone, so this uses the browser's Navigation API: a same-document traversal is cancelled before it happens, the
 *   guards are asked, and on yes the same traversal runs again. Browsers without the API (or a traversal the browser
 *   won't let a page cancel, such as a second Back with no click or key press in between) go back as before.
 * - Links anywhere on the page (the shell's, a page's own "Back to claims", one inside a dialog), checked as the click
 *   starts, before the link's own handler.
 * - Code that navigates itself (a notification, Account security) asks mayLeave first.
 * Closing or reloading the tab still asks through beforeunload; leftRecently() lets it stay quiet when the person has
 * just agreed to leave here.
 *
 * Dialog guards are asked before page guards, whatever became dirty first, since the dialog is on top; within each,
 * the newest first. Kept free of React so its decisions can be unit tested (back-guard.test.ts).
 */

/** Gets where the person is going; return false to stay. A guard may show its own question (a dialog's Discard alert) and return false. */
export type BackGuard = (href: string) => boolean;
interface Entry { guard: BackGuard; modal: boolean }

interface TraverseEvent { navigationType: string; cancelable: boolean; destination: { key: string; url: string; sameDocument: boolean }; preventDefault(): void }
/** traverseTo answers { committed, finished }: promises that reject when the traversal is cut short. */
interface TraverseResult { committed?: Promise<unknown>; finished?: Promise<unknown> }
export interface NavigationLike {
  addEventListener(type: 'navigate', listener: (event: TraverseEvent) => void): void;
  traverseTo(key: string): TraverseResult | undefined;
}
interface LinkElement { getAttribute(name: string): string | null }
interface LinkClick { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean; target: unknown; preventDefault(): void; stopImmediatePropagation(): void }
interface Place { href: string; origin: string; pathname: string }

/** The traversal a person agreed to is let through only if it starts this soon; later it asks again. */
const LET_THROUGH_MS = 1000;
/** After a yes, closing the tab or a full page load this soon doesn't ask a second time. */
const AGREED_MS = 2000;

/**
 * The link leaves this page in this tab: an ordinary web link on this site, opened here. Phone, email and other apps'
 * links (tel:, mailto:, t.me), links to other sites (the browser's own Leave site? asks), new tabs, downloads and links
 * marked data-own-leave-check (one that asks with its own dialog, or acts in place) are left alone.
 */
export function leavesPage(link: LinkElement, here: Place) {
  const href = link.getAttribute('href'), target = link.getAttribute('target');
  if (href === null || link.getAttribute('download') !== null || link.getAttribute('data-own-leave-check') !== null) return false;
  if (target !== null && target !== '' && target.toLowerCase() !== '_self') return false;
  try {
    const to = new URL(href, here.href);
    return (to.protocol === 'http:' || to.protocol === 'https:') && to.origin === here.origin && !samePage(to.href, here);
  } catch { return false; }
}
/** A move within the same page (only the part after ? or # differs) loses nothing, so it never asks. */
export function samePage(href: string, here: Place) {
  try { const to = new URL(href, here.href); return to.origin === here.origin && to.pathname === here.pathname; } catch { return false; }
}

export function createLeaveGuard(navigation: NavigationLike | null, options: { later?: (task: () => void) => void; now?: () => number; here?: () => Place } = {}) {
  const later = options.later ?? (task => setTimeout(task, 0)), now = options.now ?? Date.now;
  const here = options.here ?? (() => window.location);
  const entries: Entry[] = [];
  let listening = false, letThrough: { key: string; until: number } | null = null, agreedAt = -Infinity;
  const asked = new WeakSet<object>();
  /** Asks every guard, dialogs first, newest first; one saying stay keeps the person here. */
  function mayLeave(href: string) {
    if (!entries.length || samePage(href, here())) return true;
    const order = [...entries.filter(entry => entry.modal).reverse(), ...entries.filter(entry => !entry.modal).reverse()];
    if (!order.every(entry => entry.guard(href))) return false;
    agreedAt = now();
    return true;
  }
  function onNavigate(event: TraverseEvent) {
    if (event.navigationType !== 'traverse') return;
    const key = event.destination.key, agreed = letThrough;
    letThrough = null;
    // The traversal a person agreed to, run again: let it through once, and only now.
    if (agreed?.key === key && now() <= agreed.until) return;
    if (!entries.length || !event.destination.sameDocument || !event.cancelable || samePage(event.destination.url, here())) return;
    event.preventDefault();
    const href = event.destination.url;
    // Asked after this event, so a window.confirm never runs inside the browser's navigation step.
    later(() => {
      if (!mayLeave(href)) return;
      letThrough = { key, until: now() + LET_THROUGH_MS };
      const forget = () => { if (letThrough?.key === key) letThrough = null; };
      try {
        const result = navigation?.traverseTo(key);
        result?.committed?.catch(forget); result?.finished?.catch(forget);
      } catch { forget(); }
    });
  }
  /** A click on a link that would leave this page: asked before the link's own handler runs (document, capture). */
  function onClick(event: LinkClick) {
    if (!entries.length || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target as { closest?: (selector: string) => LinkElement | null } | null;
    const link = target?.closest?.('a[href]');
    if (!link || !leavesPage(link, here())) return;
    const href = link.getAttribute('href')!;
    asked.add(event);
    if (!mayLeave(href)) { event.preventDefault(); event.stopImmediatePropagation(); }
  }
  return {
    /** Adds a guard until the returned function is called. modal: a dialog's, asked before the page's. */
    add(guard: BackGuard, modal = false) {
      if (navigation && !listening) { navigation.addEventListener('navigate', onNavigate); listening = true; }
      const entry = { guard, modal };
      entries.push(entry);
      return () => { const at = entries.lastIndexOf(entry); if (at >= 0) entries.splice(at, 1); };
    },
    mayLeave,
    onClick,
    /** True when this click was already put to the guards by onClick. */
    wasAsked: (event: object) => asked.has(event),
    /** The person agreed to leave a moment ago: beforeunload stays quiet instead of asking again. */
    leftRecently: () => now() - agreedAt <= AGREED_MS,
    get size() { return entries.length; },
  };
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

let shared: ReturnType<typeof createLeaveGuard> | null = null;
function controller() {
  if (!shared) {
    shared = createLeaveGuard((window as unknown as { navigation?: NavigationLike }).navigation ?? null);
    document.addEventListener('click', event => shared!.onClick(event), true);
  }
  return shared;
}
/** Adds a guard for Back, links and code that navigates; only in the browser. */
export function guardLeaving(guard: BackGuard, modal = false) {
  if (typeof window === 'undefined') return () => {};
  return controller().add(guard, modal);
}
export function mayLeave(href: string) { return typeof window === 'undefined' || controller().mayLeave(href); }
export function wasAsked(event: object) { return typeof window !== 'undefined' && controller().wasAsked(event); }
export function leftRecently() { return typeof window !== 'undefined' && controller().leftRecently(); }
