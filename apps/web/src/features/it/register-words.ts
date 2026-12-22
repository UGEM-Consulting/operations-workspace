import type { AccountsRegister } from '../../lib/api-schemas.ts';
import type { StatusTone } from '../../components/ui/status-badge.tsx';
import { dayLabel } from '../../lib/navigation.ts';
import { phoneLabel } from '../../lib/phone.ts';

// The Accounts register's words and search (section 87). The API decides why a row is flagged; this only words it.
export type Account = AccountsRegister['accounts'][number];
export type Holder = Account['holders'][number];
export type Board = AccountsRegister['boards'][number];
export type Seat = AccountsRegister['seats'][number];

const STATE: Record<string, [string, StatusTone]> = { IN_USE: ['In use', 'success'], LEFT_OPEN: ['Still open for someone who left', 'danger'], NO_OWNER: ['No owner', 'warning'],
  MAILBOX: ['Company mailbox', 'info'], CLOSED: ['Closed', 'neutral'] };
const SOURCE: Record<string, string> = { RECORD: 'Manager’s record', IT: 'IT setup', OTHER_COMPANY: 'At another company', HANDED_OVER: 'Handed over' };
export const accountId = (account: Pick<Account, 'kind' | 'value'>) => `reg-${account.kind}-${account.value.toLowerCase().replace(/[^a-z0-9@.+-]/g, '')}`;
export const showAccount = (account: Pick<Account, 'kind' | 'value'>) => account.kind === 'NUMBER' ? phoneLabel(account.value) : account.value;
export const kindWords = (kind: string) => kind === 'EMAIL' ? 'Company email' : 'RingCentral number';
/** Section 85: a number with no person is a company line, an email a company mailbox. */
export const owned = (kind: string) => kind === 'NUMBER' ? 'company line' : 'company mailbox';
export const stateOf = (account: Account): { label: string; tone: StatusTone } => {
  const [label, tone] = STATE[account.state] ?? ['Recorded', 'neutral' as const];
  return { label: account.state === 'MAILBOX' && account.kind === 'NUMBER' ? 'Company line' : label, tone };
};
const names = (people: { name: string }[]) => new Intl.ListFormat('en-US').format(people.map(person => person.name));
export const flagged = (account: Account) => account.state === 'LEFT_OPEN' || account.state === 'NO_OWNER';

/** Why a row is in its state; nothing when the state says it all, or from an API that sends no reason. */
export function whyWords(account: Account): string | null {
  switch (account.reason) {
    case 'ON_REMOVAL': return 'On their open removal.';
    case 'NOT_ON_REMOVAL': return 'Their open removal doesn’t list it.';
    case 'MISSED_BY_REMOVAL': return 'IT’s finished removal didn’t list it.';
    case 'NO_REMOVAL': return 'No removal lists it.';
    case 'USED_HERE': return `${names(account.users)} still ${account.users.length === 1 ? 'uses' : 'use'} it. If it is theirs now, ask their manager to record it.`;
    case 'NO_OWNER': return 'People here use it, but it is on nobody’s record.';
    case 'CLOSED_BY_REMOVAL': return 'On IT’s finished removal.';
    default: return null;
  }
}
/** Whether the row offers Record as company mailbox: never while an open removal lists it, since that hides an account still on. */
export const offersMailbox = (account: Account) => flagged(account) && account.reason !== 'ON_REMOVAL' && !(account.reason === 'USED_HERE' && account.removalId);
/** "Left Dec 19 · IT setup": the line under a holder's name. */
export function heldWords(holder: Holder, state: string): string {
  const left = holder.status === 'LEFT' ? `Left${holder.leftOn ? ` ${dayLabel(holder.leftOn, false)}` : ''}${holder.closed && state !== 'CLOSED' ? ', IT removed access' : ''}` : '';
  return [left, holder.sources.map(source => SOURCE[source] ?? 'Recorded').join(', ')].filter(Boolean).join(' · ');
}
/** "Also used by …", or "Used by …" with no holder. */
export const usedWords = (account: Account) => account.users.length ? `${account.holders.length ? 'Also used' : 'Used'} by ${account.users.map(user => user.name).join(', ')}` : null;

export const provider = (board: Pick<Board, 'provider'>) => board.provider === 'DAT' ? 'DAT' : 'Truckstop';
export const isOver = (board: Board) => board.paidSeats !== null && board.used > board.paidSeats;
/** Has a number of seats IT types in: a real DAT account. */
export const hasSeatNumber = (board: Board) => !board.placeholder && board.provider === 'DAT';
/** What the register can't check: DAT accounts with no number of seats, and sign-ins on an account not recorded. */
export const unchecked = (boards: Board[]) => ({ noSeats: boards.filter(board => hasSeatNumber(board) && board.paidSeats === null), unknown: boards.filter(board => board.placeholder && board.used > 0) });

const has = (text: string | null | undefined, q: string) => !!text && text.toLowerCase().includes(q);
/** A search for digits also finds a number however it is written; one with letters never matches a number by its digits alone. */
export function accountMatches(account: Account, search: string): boolean {
  const q = search.trim().toLowerCase(), digits = /^[\d\s()+.-]+$/.test(q) ? q.replace(/\D/g, '') : '';
  return !q || has(account.value, q) || (!!digits && account.value.replace(/\D/g, '').includes(digits)) || [...account.holders, ...account.users].some(person => has(person.name, q));
}
const accountNamed = (board: Board, q: string) => has(board.name, q) || has(board.company, q) || has(provider(board), q);
const seatNamed = (seat: Seat, q: string) => has(seat.name, q) || has(seat.signInEmail, q);
export function boardMatches(board: Board, seats: Seat[], search: string): boolean {
  const q = search.trim().toLowerCase();
  return !q || accountNamed(board, q) || seats.some(seat => seat.accountId === board.id && seatNamed(seat, q));
}
export function seatMatches(seat: Seat, board: Board | undefined, search: string): boolean {
  const q = search.trim().toLowerCase();
  return !q || seatNamed(seat, q) || (!!board && accountNamed(board, q));
}
