import type { AccountsRegister } from '../../lib/api-schemas.ts';
import type { StatusTone } from '../../components/ui/status-badge.tsx';
import { dayLabel } from '../../lib/navigation.ts';
import { phoneKeyOf, phoneLabel } from '../../lib/phone.ts';

// The Accounts register's words and search (section 87). The API decides why a row is flagged; this only words it.
export type Account = AccountsRegister['accounts'][number];
export type Holder = Account['holders'][number];
export type Board = AccountsRegister['boards'][number];
export type Seat = AccountsRegister['seats'][number];

const STATE: Record<string, [string, StatusTone]> = { IN_USE: ['In use', 'success'], LEFT_OPEN: ['Still open for someone who left', 'danger'], NO_OWNER: ['No owner', 'warning'],
  MAILBOX: ['Company mailbox', 'info'], CLOSED: ['Closed', 'neutral'] };
const SOURCE: Record<string, string> = { RECORD: 'Manager’s record', IT: 'IT setup', OTHER_COMPANY: 'At another company', HANDED_OVER: 'Handed over' };
export const accountId = (account: Pick<Account, 'kind' | 'value'>) => `reg-${account.kind}-${account.value.toLowerCase()}`;
export const showAccount = (account: { kind: string; value: string }) => account.kind === 'NUMBER' ? phoneLabel(account.value) : account.value;
export const kindWords = (kind: string) => kind === 'EMAIL' ? 'Company email' : 'RingCentral number';
/** Section 85: a number with no person is a company line, an email a company mailbox. */
export const owned = (kind: string) => kind === 'NUMBER' ? 'company line' : 'company mailbox';
export const stateOf = (account: Account): { label: string; tone: StatusTone } => {
  if (account.heldBy) return { label: `Held by ${account.heldBy.count} people`, tone: 'warning' };
  const [label, tone] = STATE[account.state] ?? ['Recorded', 'neutral' as const];
  return { label: account.state === 'MAILBOX' && account.kind === 'NUMBER' ? 'Company line' : label, tone };
};
const names = (people: { name: string }[]) => new Intl.ListFormat('en-US').format(people.map(person => person.name));
/** Flagged because nobody working here holds it. */
export const nobodyHere = (account: Account) => account.state === 'LEFT_OPEN' || account.state === 'NO_OWNER';
/** In Needs attention: nobody here holds it, or two people do and someone can correct it. */
export const flagged = (account: Account) => nobodyHere(account) || !!account.heldBy?.counted;

/** "Checked by Taylor Brooks, Dec 22, 2026", or what is known of it. */
const recordedBy = (what: string, closure: Account['closure']) => `${what}${closure?.by ? ` by ${closure.by}` : ''}${closure?.on ? `${closure.by ? ',' : ''} ${dayLabel(closure.on)}` : ''}`;

/** Why a row is in its state; nothing when the state says it all, or from an API that sends no reason. */
export function whyWords(account: Account): string | null {
  if (account.heldBy) return heldByWords(account.heldBy);
  switch (account.reason) {
    case 'ON_REMOVAL': return 'On their open removal.';
    case 'NOT_ON_REMOVAL': return 'Their open removal doesn’t list it.';
    case 'MISSED_BY_REMOVAL': return 'IT’s finished removal didn’t list it.';
    case 'NO_REMOVAL': return 'No removal lists it.';
    case 'USED_HERE': {
      const [first] = account.users[0]?.name.split(' ') ?? [''];
      return account.users.length === 1 ? `${account.users[0].name} still uses it. If it is ${first}’s now, ask ${first}’s manager to record it.`
        : `${names(account.users)} still use it. If it belongs to one of them now, ask that person’s manager to record it.`;
    }
    case 'NO_OWNER': return 'People here use it, but it is on nobody’s record.';
    case 'KEPT_FOR': return account.keptFor?.length ? `Kept for ${names(account.keptFor)}.` : 'IT kept it open for someone here.';
    case 'KEPT_OPEN': return 'IT kept it open, but nobody here needs it now.';
    case 'CLOSED_BY_REMOVAL': return 'On IT’s finished removal.';
    case 'CHECKED': return [recordedBy('Checked', account.closure), account.closure?.note].filter(Boolean).join(' · ');
    case 'CLOSED_ELSEWHERE': return recordedBy('Recorded as closed', account.closure);
    default: return null;
  }
}
/** Two people here have it on their own records: who corrects it, and where. */
function heldByWords({ fix, count, people }: NonNullable<Account['heldBy']>): string | null {
  const [first, ...more] = people;
  if (fix === 'IT') return `IT set up ${count === 2 ? 'both' : 'all of them'}. It can’t be corrected here yet.`;
  if (!first) return null;
  switch (fix) {
    case 'SETUP': return more.length ? `It is on the open setups of ${names(people)}. Correct the wrong one.` : `Correct it on ${whose(first.name)} setup.`;
    case 'RECORD': return more.length ? `Ask the managers of ${names(people)} whose it is. If it isn’t their person’s, they remove it from the record. If that person uses it too, they then add it again as shared.`
      : `Ask ${whose(first.name)} manager to remove it from ${whose(first.name.split(' ')[0])} record. If ${first.name.split(' ')[0]} uses it too, they then add it again as shared.`;
    case 'OTHER_COMPANY': return `Ask ${whose(first.name)} manager to correct the account at ${first.company}${more.map(person => `, or ${whose(person.name)} manager the one at ${person.company}`).join('')}.`;
    default: return null;
  }
}
/** Whether the row offers Record as company mailbox: the API decides, and refuses the save by the same rule; an older one offered it on every flagged row. */
export const offersMailbox = (account: Account) => account.canRecordMailbox ?? nobodyHere(account);
/** What Not a mailbox does to the row, as the API says (null: no record names it, so it leaves the register); an older API doesn't say. */
export function withoutMailbox(account: Account): { says: string; then: string } {
  const what = account.kind === 'NUMBER' ? 'number' : 'email';
  switch (account.mailbox?.without) {
    case undefined: return { says: `The register treats it like any other ${what} again, and flags it if nobody here holds it.`, then: '' };
    case null: return { says: `Nobody here holds or uses this ${what}, so it leaves the register.`, then: 'It left the register, because no record names it.' };
    case 'LEFT_OPEN': case 'NO_OWNER': return { says: 'The register flags it again, because nobody here holds it.', then: 'It is under Needs attention.' };
    default: return { says: `The register treats it like any other ${what} again.`, then: `It is under ${tabOf(account)}.` };
  }
}
export const tabOf = (account: Pick<Account, 'kind'>) => account.kind === 'EMAIL' ? 'Company emails' : 'RingCentral numbers';
/** "Left Dec 19 · IT setup": the line under a holder's name; a last day in another year shows its year. */
export function heldWords(holder: Holder, { state, heldBy }: Pick<Account, 'state' | 'heldBy'>, year = new Date().getFullYear()): string {
  const openSetup = heldBy?.fix === 'SETUP' && heldBy.people.some(person => person.memberId === holder.memberId);
  const left = holder.status === 'LEFT' ? `Left${holder.leftOn ? ` ${dayLabel(holder.leftOn, !holder.leftOn.startsWith(String(year)))}` : ''}${holder.closed && state !== 'CLOSED' ? ', IT removed access' : ''}` : '';
  return [left, holder.sources.map(source => source === 'IT' && openSetup ? 'IT setup, open' : SOURCE[source] ?? 'Recorded').join(', ')].filter(Boolean).join(' · ');
}
/** "Also used by …", or "Used by …" with no holder. */
export const usedWords = (account: Account) => account.users.length ? `${account.holders.length ? 'Also used' : 'Used'} by ${account.users.map(user => user.name).join(', ')}` : null;

const leftWords = (holder: Holder, year: number) => `left${holder.leftOn ? ` ${dayLabel(holder.leftOn, !holder.leftOn.startsWith(String(year)))}` : ''}`;
export const whose = (name: string) => `${name}’${name.endsWith('s') ? '' : 's'}`;
/** Who Record as closed answers for: those who left whose account is still open, or, of one closed already, everyone who left (the API's rule). */
export const leavers = (account: Account) => account.holders.filter(holder => holder.status === 'LEFT' && (!holder.closed || account.state === 'CLOSED'));
/** Closed already before IT recorded it as closed again: taking that back leaves the older answer. */
export const olderAnswer = (account: Account) => account.state === 'CLOSED' && leavers(account).length > 0 && leavers(account).every(holder => holder.closed);
/** What the Record as closed dialog says: the API decides what it closes and what a read covers, this only words it. */
export function closeWords(account: Account, closing: NonNullable<Account['closing']>, year = new Date().getFullYear()): { title: string; description: string; lines: string[]; signsIn: string[]; unchecked: { title: string; text: string } | null } {
  const { values, companies } = closing, one = companies.length === 1 && !closing.note ? companies[0] : null, people = leavers(account);
  const check = values.filter(value => !value.here.length), both = values.length > 1, first = (name: string) => name.split(' ')[0], list = (items: string[]) => new Intl.ListFormat('en-US').format(items);
  // "the email", or the address itself when there is more than one.
  const named = (value: (typeof values)[number]) => values.filter(item => item.kind === value.kind).length > 1 ? showAccount(value) : value.kind === 'NUMBER' ? 'the number' : 'the email';
  const compared = (kind: string) => `Compared with ${kind === 'NUMBER' ? 'RingCentral' : 'Google'}`;
  const lines: string[] = [], others = values.slice(1).filter(value => value.closes);
  // Not "together" when someone here has one of them now, or another record still holds it: that row stays as it is.
  if (one) lines.push(both ? values.every(value => value.closes) ? `This closes the email and the number together, here and on ${whose(first(one.name))} page.` : `This closes ${whose(first(one.name))} record of the email and the number, here and on ${whose(first(one.name))} page.` : `This closes it here and on ${whose(first(one.name))} page.`);
  else if (companies.length) lines.push(`This also closes ${list(companies.map(item => `${whose(item.name)} account at ${item.company}`))}${others.length ? `, with ${list(others.map(showAccount))}` : ''}.`);
  if (companies.length) lines.push(`Only an administrator can open it again, on ${one ? `${whose(first(one.name))} page` : 'the person’s page'}.`);
  if (check.length === 1 && !one) lines.push(check[0].kind === 'NUMBER' ? `First check in RingCentral that the user is disabled or deleted, or that the number was released. This only changes the ${companies.length ? 'workspace' : 'register'}, not RingCentral.`
    : `First check in Google that the account is suspended, archived or deleted. This only changes the ${companies.length ? 'workspace' : 'register'}, not Google.`);
  else if (check.length) lines.push(`First check ${check.map(value => value.kind === 'NUMBER' ? `that the user${named(value) === 'the number' ? '' : ` of ${showAccount(value)}`} in ${one ? `${whose(one.company)} ` : ''}RingCentral is disabled or deleted, or the number was released`
    : `that ${named(value)} is suspended, archived or deleted in ${one ? `${whose(one.company)} Google` : 'Google'}`).join(', and ')}. This only changes the workspace, not ${[['EMAIL', 'Google'], ['NUMBER', 'RingCentral']].filter(([kind]) => check.some(value => value.kind === kind)).map(([, name]) => name).join(' or ')}.`);
  for (const value of values.filter(item => item.here.length)) lines.push(`${list(value.here)} ${value.here.length > 1 ? 'hold or use' : 'holds or uses'} ${showAccount(value)} now, so leave it on in ${value.kind === 'NUMBER' ? 'RingCentral' : 'Google'}.`);
  for (const value of check.filter(item => item.covered)) lines.push(`If ${check.length > 1 ? named(value) : 'it'} is still on, ${compared(value.kind)} keeps showing it.`);
  const blind = check.filter(item => !item.covered && item.closes);
  return { title: one ? `Record ${whose(one.name)} account at ${one.company} as closed?` : `Record ${showAccount(account)} as closed?`,
    description: one ? [...values.map(showAccount), ...people.slice(0, 1).map(holder => leftWords(holder, year))].join(' · ') : `${kindWords(account.kind)} · ${people.map(holder => `${holder.name}, ${leftWords(holder, year)}`).join('; ')}`,
    lines, signsIn: check.filter(value => value.seats.length).map(value => `${both ? showAccount(value) : 'It'} still signs in to ${list(value.seats)}. Move or end that seat first if someone still needs it.`),
    unchecked: blind.length ? { title: `The workspace can’t check ${blind.length === check.length ? 'this account' : list(blind.map(named))}`, text: 'Once closed here, nothing else will flag it.' } : null };
}

/** The line after Record as closed: each email or number that is closed now, and the list it is under. */
export function closedWords(account: Account, closing: NonNullable<Account['closing']>): string {
  const closed = closing.values.filter(value => value.closes), rows = closed.length ? closed : [account], list = (items: string[]) => new Intl.ListFormat('en-US').format([...new Set(items)]);
  return `${list(rows.map(showAccount))}: recorded as closed. ${rows.length > 1 ? 'They are' : 'It is'} under ${list(rows.map(tabOf))}.`;
}

export const provider = (board: Pick<Board, 'provider'>) => board.provider === 'DAT' ? 'DAT' : 'Truckstop';
export const isOver = (board: Board) => board.paidSeats !== null && board.used > board.paidSeats;
/** Has a number of seats IT types in: a real DAT account. */
export const hasSeatNumber = (board: Board) => !board.placeholder && (board.billing ?? (board.provider === 'DAT' ? 'FIXED' : 'PER_SEAT')) === 'FIXED';
/** What the register can't check: DAT accounts with no number of seats, and sign-ins on an account not recorded. */
export const unchecked = (boards: Board[]) => ({ noSeats: boards.filter(board => hasSeatNumber(board) && board.paidSeats === null), unknown: boards.filter(board => board.placeholder && board.used > 0) });

const has = (text: string | null | undefined, q: string) => !!text && text.toLowerCase().includes(q);
/** A search for digits also finds a number however it is written; one with letters never matches a number by its digits alone. */
export function accountMatches(account: { value: string; holders: readonly { name: string }[]; users: readonly { name: string }[] }, search: string): boolean {
  const q = search.trim().toLowerCase(), digits = /^[\d\s()+.-]+$/.test(q) ? phoneKeyOf(q) : '';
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
