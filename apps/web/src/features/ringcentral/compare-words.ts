import type { StatusTone } from '../../components/ui/status-badge.tsx';
import { dayLabel } from '../../lib/navigation.ts';
import { phoneKeyOf, phoneLabel } from '../../lib/phone.ts';
import { asideBadge, closedWhenMoved } from '../it/compare-link.ts';
import { n, possessive, readFailureWords } from './connection-words.ts';
import { STATUS as RC_STATUS } from './words.ts';
import { type RcCompare, type RcCompareAccount, type RcCompareKind, type RcCompareRow, type RcReadNow, type RcReadOne } from './types.ts';

/** Section 85, slice 3 (RcCompareScreen): each difference's badge. */
export const RC_KIND: Record<string, [string, StatusTone]> = {
  LEFT_ENABLED: ['Left, still enabled', 'danger'], NOT_IN_RC: ['Not in RingCentral', 'warning'], DISABLED_WORKING: ['Disabled, still working', 'warning'], ON_OTHER_USER: ['On another user', 'warning'],
  EXT_DIFFERS: ['Extension differs', 'warning'], NOT_RECORDED: ['Number not recorded', 'warning'], TWO_ACCOUNTS: ['In two accounts', 'info'], NOBODY_HERE: ['Not in the workspace', 'info'], MATCHING: ['Matches', 'success'], NOT_CHECKED: ['Not checked', 'neutral'] };
export const rcBadge = (row: RcCompareRow): [string, StatusTone] => closedWhenMoved(row) ? ['Closed here, still enabled', 'warning'] : asideBadge(row, 'enabled') ?? RC_KIND[row.kind] ?? ['Difference', 'neutral'];
/** The tiles, each a filter of Needs a look (?what=…); Needs you on IT's home opens the first. */
export const RC_TILES: { what: string; label: string; detail: string; tone: 'danger' | 'warning' | 'info'; kinds: RcCompareKind[] }[] = [
  { what: 'left', label: 'Left or leaving, still enabled', detail: 'They may still be able to use RingCentral', tone: 'danger', kinds: ['LEFT_ENABLED'] },
  { what: 'missing', label: 'Not in RingCentral', detail: 'A typo, or a number released', tone: 'warning', kinds: ['NOT_IN_RC'] },
  { what: 'differs', label: 'Differs or disabled', detail: 'Extension, user, number not recorded, two accounts, or disabled while working', tone: 'warning', kinds: ['DISABLED_WORKING', 'ON_OTHER_USER', 'EXT_DIFFERS', 'NOT_RECORDED', 'TWO_ACCOUNTS'] },
  { what: 'nobody', label: 'In RingCentral, not in the workspace', detail: 'Or a company line to record', tone: 'info', kinds: ['NOBODY_HERE'] }];

/** Section 89 slice 2b: each account compared. */
export const compareAccounts = (data: RcCompare): RcCompareAccount[] => data.accounts ?? [];
export const accountName = (account: { mcName: string } | undefined) => account?.mcName ?? 'Another account';
/** Whether a row shows under the chosen account: its own, both of two, and what was checked in none under every one. */
export const inAccount = (row: RcCompareRow, chosen: string) => chosen === 'all' || row.account === null || (row.sides ? row.sides.some(side => side.account === chosen) : row.account === chosen);
/** Why an account isn't read now, after its name. */
export const pausedWords = (account: { paused?: string | null; refusedCode?: string | null }) => account.paused === 'REFUSED' ? `RingCentral refused its ${account.refusedCode === 'RC_TOKEN_401' ? 'client ID or secret' : 'JWT'}`
  : account.paused === 'UNREADABLE' ? 'its credentials can’t be opened' : account.paused === 'NOT_TESTED' ? 'its credentials haven’t passed a test' : 'its checks are off';
const listed = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
/** Read now's line for one account, named when there are others: another may be chosen by the time it answers. */
export function readOneWords(result: Partial<RcReadNow>, account: { mcName: string }, named: boolean): string {
  const name = accountName(account), counts = typeof result.users === 'number' ? `${n(result.users, 'user')}, ${n(result.numbers, 'number')}` : null;
  if (result.read) return named ? `Read ${name}${counts ? `: ${counts}` : ''}.` : counts ? `Read ${counts}.` : 'RingCentral was read. The list below is up to date.';
  if (result.recent) return named ? `${name}: read a moment ago, showing that read.` : 'Read a moment ago: showing that read.';
  if (result.reading) return named ? `${name}: being read now, reload in a minute to see it.` : 'RingCentral is being read now. Reload in a minute to see it.';
  return `Couldn’t read ${named ? name : 'RingCentral'}${named ? ':' : '.'} ${readFailureWords(result.failureCode)}`;
}
/** Read all now's one line: what was read, then each account that wasn't, with why. */
export function readAllWords(reads: RcReadOne[]): string {
  const names = (which: (one: RcReadOne) => unknown) => reads.filter(which).map(accountName), read = names(one => one.read), recent = names(one => one.recent), reading = names(one => one.reading);
  return [read.length ? `Read ${listed(read)}.` : '', recent.length ? `${listed(recent)}: read a moment ago, showing that read.` : '', reading.length ? `${listed(reading)}: being read now, reload in a minute to see it.` : '',
    ...reads.filter(one => one.paused).map(one => `${accountName(one)} skipped: ${pausedWords(one)}.`),
    ...reads.filter(one => one.failureCode).map(one => `Couldn’t read ${accountName(one)}: ${readFailureWords(one.failureCode)}`)].filter(Boolean).join(' ');
}

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const STATUS: Record<string, string> = { ACTIVE: 'Active', ONBOARDING: 'Onboarding', LEFT: 'Left' };
/** "Casey Hart · left Dec 19 · removal open": who the number is recorded for here. */
export function rcHere(row: RcCompareRow): string {
  if (row.companyLine) return 'Company line';
  const others = row.usedBy.filter(user => user !== row.here?.name), used = others.length ? `${others.length < row.usedBy.length ? 'also ' : ''}used by ${others.join(', ')}` : '';
  if (!row.here) return upper(used) || 'No record';
  const { name, status, leftOn, removalId, setupId, userId } = row.here;
  return [name, userId ? 'staff sign-in' : status === 'LEFT' && leftOn ? `left ${dayLabel(leftOn, !leftOn.startsWith(String(new Date().getFullYear())))}` : STATUS[status] ?? 'Recorded', removalId ? 'removal open' : setupId ? 'setup open' : '', used].filter(Boolean).join(' · ');
}
/** What RingCentral says about the number, or why it wasn't checked. */
export function rcSays(row: RcCompareRow, accounts: Pick<RcCompareAccount, 'key' | 'mcName'>[] = []): string {
  if (row.kind === 'NOT_CHECKED') return row.reason === 'NO_EMAIL' ? 'Not checked: no company email recorded, so which company’s RingCentral isn’t known' : row.reason === 'NO_ACCOUNT' ? 'Not checked: we don’t know which company’s RingCentral has it'
    : row.mcName ? `Not checked: ${possessive(row.mcName)} RingCentral isn’t read` : 'Not checked: another company’s RingCentral';
  if (row.kind === 'TWO_ACCOUNTS' && row.sides) return row.sides.map(({ account, rc }) => `${accountName(accounts.find(one => one.key === account))}: ${rc ? `${rc.extension ? `ext. ${rc.extension}` : 'no extension'}, ${RC_STATUS[rc.state] ?? 'status not clear'}` : 'on no user'}.`).join(' ');
  if (row.ownUser && row.rc) return `Their own user: ${RC_STATUS[row.rc.state] ?? 'status not clear'}, ${row.rc.extension ? `ext. ${row.rc.extension}` : 'no extension'}. This number isn’t on it`;
  if (!row.rc) return row.kind === 'NOT_IN_RC' ? `No user has this number${row.extensionHas && row.extension ? ` (ext. ${row.extension} has ${phoneLabel(row.extensionHas)})` : ''}` : 'In RingCentral, on no user';
  const { state, extension, name, email } = row.rc, ext = extension ? `ext. ${extension}` : 'no extension', who = [name && `“${name}”`, email && `(${email})`].filter(Boolean).join(' ');
  if (row.kind === 'ON_OTHER_USER') return `On ${ext}, ${who || 'another user'}`;
  return upper([RC_STATUS[state] ?? 'status not clear', ext, row.kind === 'NOBODY_HERE' ? who : ''].filter(Boolean).join(', '));
}
export function rcNumber(row: RcCompareRow): string {
  // The extension of a leaver's own user isn't this number's.
  const extension = row.extension ?? (row.ownUser ? null : row.rc?.extension);
  return `${phoneLabel(row.number)}${extension ? ` · ext. ${extension}` : ''}`;
}
/** A search by number (its digits, however typed), extension, or person here or in RingCentral. */
export function rcMatches(row: RcCompareRow, query: string): boolean {
  const q = query.trim().toLowerCase(), digits = q.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (!q) return true;
  if (/^[\d\s().+-]+$/.test(q) && digits) return phoneKeyOf(row.number).includes(digits) || row.extension === digits || row.rc?.extension === digits;
  return [row.here?.name, row.rc?.name, row.rc?.email].some(value => value?.toLowerCase().includes(q)) || (q.startsWith('ext') && !!digits && (row.extension === digits || row.rc?.extension === digits));
}
/** Who puts a row right when no checklist is open for it: IT in the Admin Portal when RingCentral is wrong, the manager when the record is. */
export function rcFix(row: RcCompareRow, mcName: string | null = null): { text: string; portal: boolean } {
  const portal = mcName ? `${possessive(mcName)} Admin Portal` : 'the Admin Portal';
  switch (row.kind) {
    // Their own user isn't found by the row's number, which may be someone else's now.
    case 'LEFT_ENABLED': return { text: row.ownUser ? `Disable their own user${row.rc?.extension ? ` (ext. ${row.rc.extension})` : ''} in ${portal}, not the one with this number` : `Disable the user in ${portal}`, portal: true };
    case 'DISABLED_WORKING': return { text: `Enable the user in ${portal}, if they still work here`, portal: true };
    case 'ON_OTHER_USER': return { text: `Check ${portal}, or ask their manager to correct the record`, portal: false };
    // Named: closed here when they moved to another company, never offered as a company line.
    case 'NOBODY_HERE': return { text: `Closed here when they moved. Disable the user in ${portal}`, portal: true };
    // Moving between accounts: it goes by itself once one of them drops it.
    case 'TWO_ACCOUNTS': return { text: '', portal: false };
    case 'NOT_RECORDED': return { text: 'Ask their manager to record the number', portal: false };
    default: return { text: 'Ask their manager to correct the record', portal: false };
  }
}
/** Whether the number being saved is one Use these offered, however it is typed: then one recorded for someone else is refused. */
export const fromRingCentral = (filled: { number: string; others: string[] } | null, typed: string) => !!filled && [filled.number, ...filled.others].some(number => phoneKeyOf(number) === phoneKeyOf(typed));
