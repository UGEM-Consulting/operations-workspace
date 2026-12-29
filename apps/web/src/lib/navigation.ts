/** A destination from /auth/me. `section` groups the sidebar; 'Account' items live in the account menu. */
export interface NavigationItem { key: string; href: string; label: string; section?: string | null }
export interface Crumb { label: string; href?: string }
/** A per-browser display preference (not identity): the server reads it so a collapsed sidebar renders collapsed. */
export const SIDEBAR_COOKIE = 'workspace-sidebar';
/** Work waiting for the signed-in person (GET /workspace/counts). */
export interface WorkspaceCounts { navigation: Record<string, number>; unreadNotifications: number | null }
const contains = (href: string, pathname: string) => pathname === href || pathname.startsWith(`${href}/`);
/** The most specific authorized destination for a path, so detail pages highlight their parent. */
export function activeNavigationItem<T extends NavigationItem>(items: readonly T[], pathname: string): T | undefined {
  return items.filter(({ href }) => contains(href, pathname)).sort((a, b) => b.href.length - a.href.length)[0];
}
/**
 * Breadcrumbs from the authorized destinations that contain the path, outermost first. A page below the deepest one
 * (a record) adds its own label, after the record it is under when it has one; the last crumb is the current page and has no link.
 */
export function breadcrumbTrail(items: readonly NavigationItem[], pathname: string, pageLabel?: string | null, parent?: Crumb | null): Crumb[] {
  const trail: Crumb[] = items.filter(({ href }) => contains(href, pathname)).sort((a, b) => a.href.length - b.href.length).map(({ label, href }) => ({ label, href }));
  if (trail.length && trail.at(-1)!.href !== pathname) trail.push(...(parent ? [parent] : []), { label: pageLabel || 'Details' });
  return trail.map((crumb, index) => index === trail.length - 1 ? { label: crumb.label } : crumb);
}
/** Sidebar groups in /auth/me order; unlabelled items come first. */
export function navigationSections(items: readonly NavigationItem[]) {
  const sections: { label: string | null; items: NavigationItem[] }[] = [];
  for (const item of items) {
    if (item.section === 'Account') continue;
    const label = item.section ?? null;
    const section = sections.find(entry => entry.label === label) ?? sections[sections.push({ label, items: [] }) - 1];
    section.items.push(item);
  }
  return sections;
}
/** A queue URL from the current filters plus changes; any change goes back to page 1. Usable on server and client. */
// URL filter defaults for lists filtered in the browser. They live here, not in the 'use client' list components, so server
// pages can read them (a server import from a client module gets a reference, not the object).
// created: invitations made between two days, from Reports (section 62).
export const INVITATION_DEFAULTS: Record<string, string> = { status: 'ALL', search: '', created: '' };
export const USER_DEFAULTS: Record<string, string> = { status: 'ALL', search: '', role: 'ALL' };
export const LIST_DEFAULTS: Record<string, string> = { status: 'ACTIVE', search: '' };
export const TEAM_DEFAULTS: Record<string, string> = { status: 'ACTIVE', search: '' };
// Dispatch › Dispatchers: the tab, search, filters, column sort and page, all in the URL.
export const MEMBER_DEFAULTS: Record<string, string> = { status: 'ACTIVE', search: '', mcId: '', teamId: '', leadId: '', position: '', jobTitleId: '', source: '', drivers: '', loadBoardAccountId: '', joined: '', joinedHow: '', left: '', leftDecision: '', leftCategory: '', starting: '', sort: '', direction: '', page: '1', pageSize: '20' };
/** A date picked in a form as a moment that shows as the same calendar day everywhere. */
export const middayIso = (day: string) => `${day}T12:00:00Z`;
/**
 * Whether a stored time is a picked day: days picked in forms are kept at midday UTC, and each later move or departure on
 * the same day starts one millisecond after the last, so anything in the first second after midday counts. Midday UTC is
 * the same date in every US time zone, so it shows as that date, with no time. A real event in that very second also shows
 * as its date only, which is that same day for US viewers.
 */
export const pickedDay = (date: Date) => date.getUTCHours() === 12 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0;
/** A picked day (YYYY-MM-DD, or an ISO time stored at its midday) as Nov 27, 2026, or Nov 27 with year false: read in UTC, so no viewer's time zone shows the next day. */
export const dayLabel = (day: string, year = true) => new Date(middayIso(day.slice(0, 10))).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
// finished, kind and late come from Reports (section 62).
// layout and only (section 73) are the page's own: the List or Board switch, and Only help requests on the board. opened, helpKind,
// helpSource and helpClosed come from Reports' help numbers.
export const IT_TASK_DEFAULTS: Record<string, string> = { view: 'open', search: '', finished: '', kind: '', late: '', opened: '', helpKind: '', helpSource: '', helpClosed: '', layout: 'board', only: '' };
// over (14: at this step over 14 days) and cleared (between two days) come from Reports (section 62).
export const DRIVER_DEFAULTS: Record<string, string> = { status: 'OPEN', search: '', over: '', cleared: '' };
export const LOAD_RECOVERY_DEFAULTS: Record<string, string> = { status: 'OPEN', search: '' };
export const PROMOTION_DEFAULTS: Record<string, string> = { status: 'PENDING', search: '' };
export const DISPATCH_DRIVER_DEFAULTS: Record<string, string> = { status: 'READY', search: '' };
export function queueHref(path: string, filters: Record<string, string>, changes: Record<string, string>) {
  return `${path}?${new URLSearchParams({ ...filters, page: '1', ...changes })}`;
}
// Safety › Units and the year-end permits page (section 34): kept here because server pages read them.
// show: the tile chosen above the list (IN_SERVICE, OUT_OF_SERVICE, ATTENTION, NO_DRIVER), or '' for every unit.
// status: ALL or ARCHIVED; kind: '' or SEMI or PICKUP; mine: '' or '1' (section 59: one row of tabs, the rest in the filter bar).
export const UNIT_DEFAULTS: Record<string, string> = { status: 'ALL', search: '', show: '', kind: '', mine: '' };
export const PERMIT_DEFAULTS: Record<string, string> = { status: 'MINE', search: '' };
