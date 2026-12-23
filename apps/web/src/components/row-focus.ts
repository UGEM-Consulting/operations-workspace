// Focus after a dialog about a list's row closes or saves (the Accounts register and Compared with RingCentral). A row's
// buttons sit in one element with the row's own id, so they are found again after the list refreshes.
/** A row's first button or link, or its last one (the menu). */
export const rowButton = (id: string, last = false) => { const all = document.getElementById(id)?.querySelectorAll<HTMLElement>('a, button'); return all?.[last ? all.length - 1 : 0]; };
/** The first of these rows still on the page gets the focus, or the list itself. */
export const focusRow = (ids: string[], list: string) => (ids.map(id => rowButton(id)).find(Boolean) ?? document.getElementById(list))?.focus();
