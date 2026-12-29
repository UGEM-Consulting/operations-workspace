/**
 * After a dialog's Reload: back to the step's Update once the page has redrawn (it is disabled while the page reloads), or to the
 * page's (or window's) title when the step can't be updated any more.
 */
export function focusAfterReload(id: string) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const target = document.getElementById(id) ?? document.getElementById('task-window-title') ?? document.querySelector<HTMLElement>('main h1');
    if (target?.tagName === 'H1') target.tabIndex = -1;
    target?.focus();
  }));
}
