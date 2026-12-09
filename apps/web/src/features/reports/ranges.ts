import { dayLabel } from '../../lib/navigation.ts';

/**
 * Section 62: a list opened from a report count carries the report's filter in its address ("2026-10-01..2026-12-31", two US
 * Eastern days, both included). The list shows it as a chip, like its other filters, with a way to remove it.
 */
export const RANGE = /^(19|20)\d{2}-\d{2}-\d{2}\.\.(19|20)\d{2}-\d{2}-\d{2}$/;
/** A range from the address, or '' when it isn't one, so a hand-edited link never breaks the page. */
export const readRange = (value: unknown) => typeof value === 'string' && RANGE.test(value) ? value : '';
/** "Oct 1 – Dec 31, 2026". */
export function rangeLabel(range: string) {
  const [from, to] = range.split('..');
  if (!from || !to) return range;
  return from.slice(0, 4) === to.slice(0, 4) ? `${dayLabel(from, false)} – ${dayLabel(to)}` : `${dayLabel(from)} – ${dayLabel(to)}`;
}
const EASTERN = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
/** Whether a moment falls on one of the range's US Eastern days, as Reports count it. */
export function inDayRange(iso: string | null | undefined, range: string) {
  if (!range) return true;
  if (!iso) return false;
  const [from, to] = range.split('..'), day = EASTERN.format(new Date(iso));
  return day >= from && day <= to;
}
/** A list's address with these query fields, without a bare "?" when there are none. */
export function listHref(path: string, fields: [string, string][]) {
  const query = new URLSearchParams(fields).toString();
  return query ? `${path}?${query}` : path;
}
