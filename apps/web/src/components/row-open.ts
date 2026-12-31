/**
 * Pressing anywhere on a row opens what its name links to (section 103), for every list in the workspace: a table's row or
 * a list's item. A list turns it on by putting data-row-link on the link its row opens. One listener on the page (the shell
 * starts it) passes a press on the row to that real link, so windows, unsaved-changes questions and Next's own navigation
 * work as from the name; the look is in globals.css. Kept free of React so its decisions can be unit tested.
 *
 * - data-row-quiet marks a group of buttons or contact controls: a press that misses one of them does nothing. A Table
 *   column of buttons gets it with quiet: true.
 * - A window, menu or form drawn inside a row is not part of the row.
 */
interface ElementLike { closest(selector: string): ElementLike | null; querySelector(selector: string): ElementLike | null; contains(other: ElementLike | null): boolean; parentElement: ElementLike | null }
interface LinkLike { href: string; click(): void; focus(options?: { preventScroll?: boolean }): void }
interface Press { target: unknown; button: number; detail: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean; preventDefault(): void }

const ROW = 'tr, li';
/** What does its own job, or none: a press on it, or inside it, is never the row's. */
const OWN_JOB = 'a, button, input, select, textarea, label, summary, dialog, form, [role="dialog"], [role="menu"], [role="button"], [contenteditable], [data-row-quiet]';

/** The link a press on this element opens, or null when the press isn't the row's. */
export function rowLink(target: ElementLike): ElementLike | null {
  const own = target.closest(OWN_JOB);
  for (let row = target.closest(ROW); row; row = row.parentElement?.closest(ROW) ?? null) {
    if (own && row.contains(own)) return null;
    const link = row.querySelector('[data-row-link]');
    // A link in a list inside this row belongs to that list's row, not to this one.
    if (link) return link.closest(ROW) === row ? link : null;
  }
  return null;
}

/** selected: whether text on the page is selected. newTab: opens an address in a new tab. */
export function createRowOpener({ selected, newTab }: { selected: () => boolean; newTab: (href: string) => void }) {
  let start: { link: ElementLike | null; selected: boolean } | null = null;
  const linkOf = (event: Press) => event.target && typeof (event.target as ElementLike).closest === 'function' ? rowLink(event.target as ElementLike) : null;
  return {
    down(event: Press) {
      start = { link: linkOf(event), selected: selected() };
      // The middle button on plain text starts the browser's scrolling cursor; on a row it opens a new tab instead.
      if (event.button === 1 && start.link) event.preventDefault();
    },
    click(event: Press) {
      const began = start; start = null;
      // The second press of a double-click is left out: the first one already opened the row.
      if (event.defaultPrevented || event.button !== 0 || event.detail > 1 || event.shiftKey || event.altKey) return;
      const link = linkOf(event);
      // Dragging over text, or the press that clears a selection, opens nothing; nor does a press begun somewhere else.
      if (!link || selected() || (began && (began.selected || began.link !== link))) return;
      const real = link as unknown as LinkLike;
      if (event.ctrlKey || event.metaKey) { newTab(real.href); return; }
      // As a press on the link itself: it has the focus, so a window that closes finds its way back.
      real.focus({ preventScroll: true });
      real.click();
    },
    middle(event: Press) {
      const began = start; start = null;
      if (event.defaultPrevented || event.button !== 1) return;
      const link = linkOf(event);
      if (link && (!began || began.link === link)) newTab((link as unknown as LinkLike).href);
    },
  };
}

type Focusable = Pick<HTMLElement, 'matches' | 'dataset' | 'addEventListener' | 'focus' | 'tabIndex'>;
/**
 * A window over a list closed: the focus goes to what it was opened from, or to the page's title when that has left the list.
 * A row's name shows the ring however the window was closed, until it loses the focus: a browser draws none after a mouse press.
 */
export function focusBack(link: Focusable | null | undefined, heading: Focusable | null) {
  if (link?.matches('[data-row-link]')) { link.dataset.focusRing = ''; link.addEventListener('blur', () => { delete link.dataset.focusRing; }, { once: true }); }
  if (!link && heading) heading.tabIndex = -1;
  (link ?? heading)?.focus({ preventScroll: true });
}

/** Starts it for the page; returns what stops it. */
export function listenForRows() {
  const opener = createRowOpener({
    selected: () => { const selection = window.getSelection(); return !!selection && !selection.isCollapsed; },
    newTab: href => { window.open(href, '_blank', 'noopener'); },
  });
  document.addEventListener('mousedown', opener.down, true);
  document.addEventListener('click', opener.click);
  document.addEventListener('auxclick', opener.middle);
  return () => {
    document.removeEventListener('mousedown', opener.down, true);
    document.removeEventListener('click', opener.click);
    document.removeEventListener('auxclick', opener.middle);
  };
}
