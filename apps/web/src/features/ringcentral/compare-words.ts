import type { StatusTone } from '../../components/ui/status-badge.tsx';
import { dayLabel } from '../../lib/navigation.ts';
import { phoneLabel } from '../../lib/phone.ts';
import { STATUS as RC_STATUS } from './words.ts';
import type { RcCompareKind, RcCompareRow } from './types.ts';

/** Section 85, slice 3 (RcCompareScreen): each difference's badge. */
export const RC_KIND: Record<string, [string, StatusTone]> = {
  LEFT_ENABLED: ['Left, still enabled', 'danger'], NOT_IN_RC: ['Not in RingCentral', 'warning'], DISABLED_WORKING: ['Disabled, still working', 'warning'], ON_OTHER_USER: ['On another user', 'warning'],
  EXT_DIFFERS: ['Extension differs', 'warning'], NOBODY_HERE: ['Nobody here', 'info'], MATCHING: ['Matches', 'success'], NOT_CHECKED: ['Not checked', 'neutral'] };
/** The tiles, each a filter of Needs a look (?what=…); Needs you on IT's home opens the first. */
export const RC_TILES: { what: string; label: string; detail: string; tone: 'danger' | 'warning' | 'info'; kinds: RcCompareKind[] }[] = [
  { what: 'left', label: 'Left, still enabled', detail: 'They can still use RingCentral', tone: 'danger', kinds: ['LEFT_ENABLED'] },
  { what: 'missing', label: 'Not in RingCentral', detail: 'A typo, or a number released', tone: 'warning', kinds: ['NOT_IN_RC'] },
  { what: 'differs', label: 'Differs or disabled', detail: 'Extension, user, or disabled while working', tone: 'warning', kinds: ['DISABLED_WORKING', 'ON_OTHER_USER', 'EXT_DIFFERS'] },
  { what: 'nobody', label: 'In RingCentral, nobody here', detail: 'Or a company line to record', tone: 'info', kinds: ['NOBODY_HERE'] }];

const STATUS: Record<string, string> = { ACTIVE: 'Active', ONBOARDING: 'Onboarding', LEFT: 'Left' };
/** "Casey Hart · left Dec 19 · removal open": who the number is recorded for here. */
export function rcHere(row: RcCompareRow): string {
  if (row.companyLine) return 'Company line';
  if (!row.here) return 'No record';
  const { name, status, leftOn, removalId, setupId, userId } = row.here;
  return [name, userId ? 'staff sign-in' : status === 'LEFT' && leftOn ? `left ${dayLabel(leftOn, false)}` : STATUS[status] ?? 'Recorded', removalId ? 'removal open' : setupId ? 'setup open' : ''].filter(Boolean).join(' · ');
}
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** What RingCentral says about the number, or why it wasn't checked. */
export function rcSays(row: RcCompareRow): string {
  if (row.kind === 'NOT_CHECKED') return row.reason === 'NO_EMAIL' ? 'Not checked: no company email recorded, so which company’s RingCentral isn’t known' : 'Not checked: another company’s RingCentral';
  if (!row.rc) return row.kind === 'NOT_IN_RC' ? `No user has this number${row.extensionHas && row.extension ? ` (ext. ${row.extension} has ${phoneLabel(row.extensionHas)})` : ''}` : 'The company’s own number';
  const { state, extension, name, email } = row.rc, ext = extension ? `ext. ${extension}` : 'no extension', who = [name && `“${name}”`, email && `(${email})`].filter(Boolean).join(' ');
  if (row.kind === 'ON_OTHER_USER') return `On ${ext}, ${who || 'another user'}`;
  return upper([RC_STATUS[state] ?? 'status not clear', ext, row.kind === 'NOBODY_HERE' ? who : ''].filter(Boolean).join(', '));
}
export const rcNumber = (row: RcCompareRow) => `${phoneLabel(row.number)}${row.extension ?? row.rc?.extension ? ` · ext. ${row.extension ?? row.rc?.extension}` : ''}`;
/** A search by number (its digits, however typed), extension, or person here or in RingCentral. */
export function rcMatches(row: RcCompareRow, query: string): boolean {
  const q = query.trim().toLowerCase(), digits = q.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (!q) return true;
  if (/^[\d\s().+-]+$/.test(q) && digits) return row.key.includes(digits) || row.extension === digits || row.rc?.extension === digits;
  return [row.here?.name, row.rc?.name, row.rc?.email].some(value => value?.toLowerCase().includes(q)) || (q.startsWith('ext') && !!digits && (row.extension === digits || row.rc?.extension === digits));
}
