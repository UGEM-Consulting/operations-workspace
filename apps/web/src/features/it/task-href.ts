/** The kinds built for the window (section 95): opened from IT tasks, the page behind keeps its place. */
export const opensWindow = (href: string) => /^\/it\/tasks\/((accounts|seats|removals|leave|help)\/)?[0-9a-f-]{36}$/.test(href);
/**
 * A link's scroll: a page starts at its top; a window leaves the page behind where it is. from: the page it is pressed on, for a
 * link that can be anywhere (Co-driver's): only IT tasks and the tasks' own pages open a window.
 */
export const taskScroll = (href: string, from = '/it/tasks') => opensWindow(href) && /^\/it\/tasks(\/|$)/.test(from) ? false : undefined;
const LEAVE = ['SUSPEND', 'RESTORE'], ACCOUNTS = ['CLOSE_ACCOUNT', 'MOVE_ACCOUNTS'];
/**
 * Where an IT task opens, for the list, the board and Needs you. A team lead sign-in is one step done from the list and has no
 * page of its own, so it opens the list that shows it: Sign-ins while it waits, Finished once done.
 */
export function taskHref({ kind, id, completedAt }: { kind: string; id: string; completedAt?: string | null }): string {
  if (kind === 'SIGN_IN') return `/it/tasks?view=${completedAt ? 'finished' : 'signin'}`;
  if (kind === 'HELP') return `/it/tasks/help/${id}`;
  if (kind === 'SEAT') return `/it/tasks/seats/${id}`;
  if (kind === 'REMOVAL') return `/it/tasks/removals/${id}`;
  if (LEAVE.includes(kind)) return `/it/tasks/leave/${id}`;
  if (ACCOUNTS.includes(kind)) return `/it/tasks/accounts/${id}`;
  if (kind === 'SETUP') return `/it/tasks/${id}`;
  // A kind this page doesn't know yet (a newer API): the list, never a page that isn't there.
  return '/it/tasks';
}
