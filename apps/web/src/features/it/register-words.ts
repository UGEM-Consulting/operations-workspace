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
  MAILBOX: ['Company mailbox', 'info'], CLOSED: ['Off', 'neutral'] };
const SOURCE: Record<string, string> = { RECORD: 'Manager’s record', IT: 'IT setup', OTHER_COMPANY: 'At another company', HANDED_OVER: 'Handed over to them' };
export const accountId = (account: Pick<Account, 'kind' | 'value'>) => `reg-${account.kind}-${account.value.toLowerCase()}`;
export const showAccount = (account: { kind: string; value: string }) => account.kind === 'NUMBER' ? phoneLabel(account.value) : account.value;
export const kindWords = (kind: string) => kind === 'EMAIL' ? 'Company email' : 'RingCentral number';
/** Section 85: a number with no person is a company line, an email a company mailbox. */
export const owned = (kind: string) => kind === 'NUMBER' ? 'company line' : 'company mailbox';
export const stateOf = (account: Account): { label: string; tone: StatusTone } => {
  if (account.heldBy) return { label: `Held by ${account.heldBy.count} people`, tone: 'warning' };
  if (account.aside) return { label: account.aside.why === 'REPLACED' ? 'Replaced' : 'Turned off by IT', tone: 'neutral' };
  // Recorded as the company's while someone here still has it: what was recorded shows, not only that it is in use.
  const state = account.state === 'IN_USE' && account.mailbox ? 'MAILBOX' : account.state, [label, tone] = STATE[state] ?? ['Recorded', 'neutral' as const];
  return { label: state === 'MAILBOX' && account.kind === 'NUMBER' ? 'Company line' : label, tone };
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
  if (account.aside) return asideWords(account, account.aside);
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
    case 'CHECKED': return [recordedBy('Confirmed off', account.closure), account.closure?.note].filter(Boolean).join(' · ');
    case 'CLOSED_ELSEWHERE': return recordedBy('Closed on their page', account.closure);
    default: return null;
  }
}
/** Section 99, slice 8 (today: US Eastern, as every last day here): whose main one it isn't now, and which is; or that a finished removal lists it, and when they leave. lists: how the removal is named first. */
export function asideWords(account: Pick<Account, 'kind'>, { why, people }: NonNullable<Account['aside']>, lists = 'On IT’s finished removal.', today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })): string {
  if (why === 'REPLACED') return people.map(({ name, main }) => `Not ${whose(name.split(' ')[0])} main ${account.kind === 'EMAIL' ? 'email' : 'number'} now${main ? `: ${showAccount({ kind: account.kind, value: main })} is` : ''}.`).join(' ');
  return [lists, ...people.flatMap(({ name, lastDay }) => lastDay ? `${people.length > 1 ? whose(name.split(' ')[0]) : 'Their'} last day ${lastDay < today ? 'was' : 'is'} ${dayLabel(lastDay, !lastDay.startsWith(today.slice(0, 4)))}.` : [])].join(' ');
}
/** Whose accounts a count is of; leaving: how many of them are of someone who hasn't left yet (an older API doesn't say). */
export const whoWords = (count: number, leaving = 0) => !leaving ? count === 1 ? 'someone who left' : 'people who left' : leaving < count ? 'people who left or are leaving' : count === 1 ? 'someone who is leaving' : 'people who are leaving';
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
    default: return { says: `The register treats it like any other ${what} again, and flags it if it was replaced and is still on.`, then: `It is under ${tabOf(account)}.` };
  }
}
/** Keep it on (section 99, slice 9): the window for a replaced account someone still needs. name: with its extension. */
export function keepWords(account: Account, name: string): { title: string; description: string; text: string } {
  const people = account.aside?.people ?? [], email = account.kind === 'EMAIL', where = email ? 'Google' : 'RingCentral';
  return { title: `Keep ${name} on?`, description: `${kindWords(account.kind)} · ${new Intl.ListFormat('en-US').format(people.map(one => one.name))}`,
    text: `Use this when someone still needs it, such as ${email ? 'for a load board sign-in' : 'drivers who call it'}. It leaves Needs attention until ${where} or ${new Intl.ListFormat('en-US', { type: 'disjunction' }).format(people.map(one => whose(one.name.split(' ')[0])))} record changes, and stays on the ${tabOf(account)} tab. Nothing changes in ${where}.` };
}
export const tabOf = (account: Pick<Account, 'kind'>) => account.kind === 'EMAIL' ? 'Company emails' : 'RingCentral numbers';
/** "Left Dec 19": a last day in another year shows its year; one that isn't known is only "Left". */
export const leftOnWords = (leftOn: string | null | undefined, year = new Date().getFullYear()) => `Left${leftOn ? ` ${dayLabel(leftOn, !leftOn.startsWith(String(year)))}` : ''}`;
/** Where it is recorded for them. */
export function sourceWords(holder: Holder, heldBy: Account['heldBy']): string {
  const openSetup = heldBy?.fix === 'SETUP' && heldBy.people.some(person => person.memberId === holder.memberId);
  return holder.sources.map(source => source === 'IT' && openSetup ? 'IT setup, open' : SOURCE[source] ?? 'Recorded').join(', ');
}
/** "Left Dec 19 · IT setup": the line under a holder's name; a last day in another year shows its year. */
export function heldWords(holder: Holder, { state, heldBy }: Pick<Account, 'state' | 'heldBy'>, year = new Date().getFullYear()): string {
  const left = holder.status === 'LEFT' ? `${leftOnWords(holder.leftOn, year)}${holder.closed && state !== 'CLOSED' ? ', IT removed access' : ''}` : '';
  return [left, sourceWords(holder, heldBy)].filter(Boolean).join(' · ');
}
/** "Also used by …", or "Used by …" with no holder. */
export const usedWords = (account: Account) => account.users.length ? `${account.holders.length ? 'Also used' : 'Used'} by ${account.users.map(user => user.name).join(', ')}` : null;

const leftWords = (holder: Holder, year: number) => `left${holder.leftOn ? ` ${dayLabel(holder.leftOn, !holder.leftOn.startsWith(String(year)))}` : ''}`;
export const whose = (name: string) => `${name}’${name.endsWith('s') ? '' : 's'}`;
/** Who Confirm it’s off answers for: those who left whose account is still open, or, of one closed already, everyone who left (the API's rule). */
export const leavers = (account: Account) => account.holders.filter(holder => holder.status === 'LEFT' && (!holder.closed || account.state === 'CLOSED'));
/** Off already before IT confirmed it again: taking that back leaves the older answer. */
export const olderAnswer = (account: Account) => account.state === 'CLOSED' && leavers(account).length > 0 && leavers(account).every(holder => holder.closed);
type Closing = NonNullable<Account['closing']>;
const listOf = (items: string[]) => new Intl.ListFormat('en-US').format(items), service = (kind: string) => kind === 'NUMBER' ? 'RingCentral' : 'Google';
/** A read says it is off, or someone else's now, or IT recorded it as the company's own: nothing to look up, and it isn't this answer's. */
const isOff = (value: Closing['values'][number]) => ['OFF', 'SOMEONE_ELSE', 'MAILBOX'].includes(value.read ?? '');
/** What closing their accounts at other companies does on their pages: Confirm it’s off and Close the record say it alike. */
function pageWords(companies: Closing['companies']): string {
  if (!companies.length) return '';
  const names = [...new Set(companies.map(item => item.name))];
  return names.length === 1 ? `On ${whose(names[0].split(' ')[0])} page, the ${companies.length > 1 ? 'accounts' : 'account'} at ${listOf(companies.map(item => item.company))} then ${companies.length > 1 ? 'show' : 'shows'} as Closed. Only an administrator can undo that, with Open again on that page.`
    : `On their pages, ${listOf(companies.map(item => `${whose(item.name)} account at ${item.company}`))} then show as Closed. Only an administrator can undo that, with Open again there.`;
}
/** Who left, and when. */
const whoLeft = (account: Account, year: number) => leavers(account).map(holder => `${holder.name}, ${leftWords(holder, year)}`).join('; ');
const stillSigns = (closing: Closing) => closing.values.filter(value => !value.here.length && value.seats.length).map(value => `${closing.values.length > 1 ? showAccount(value) : 'It'} still signs in to ${listOf(value.seats)}. Move or end that seat first if someone still needs it.`);
/** What the Confirm it’s off window says: the API decides what it closes and what the reads say; this only words it. mcName: whose Google or RingCentral the row says wasn’t checked; ownSeen: whether their own RingCentral user was still on, without that number. */
export function closeWords(account: Account, closing: Closing, { mcName = null, ownSeen = () => false }: { mcName?: string | null; ownSeen?: (value: { kind: string; value: string }) => boolean } = {}, year = new Date().getFullYear()): { title: string; description: string; lines: string[]; signsIn: string[]; unchecked: { title: string; text: string } } {
  const { values, companies } = closing, check = values.filter(value => !value.here.length && !isOff(value)), answered = check.filter(value => value.closes), named = answered.length > 1 ? answered : [account];
  const where = (kind: string) => { const mc = companies.length === 1 ? companies[0].company : mcName; return `${mc ? `${whose(mc)} ` : ''}${service(kind)}`; };
  // What counts as off, never as if a read had said so.
  const many = check.length > 1, theirs = leavers(account).length === 1 ? whose(leavers(account)[0].name.split(' ')[0]) : 'their';
  const off = (value: Closing['values'][number]) => value.kind === 'EMAIL' ? many ? `${showAccount(value)} counts as off if it is suspended, archived or deleted` : 'suspended, archived or deleted all count as off'
    : ownSeen(value) ? `${theirs} own user must be disabled or deleted. It isn’t enough that ${many ? showAccount(value) : 'this number'} was released`
      : `${many ? showAccount(value) : 'it'} counts as off if ${many ? 'its' : 'the'} user is disabled or deleted, or the number was released`;
  const lines = check.map((value, index) => `${index ? 'Then look' : 'Look'} in ${where(value.kind)}${index ? '' : ' first'}: ${off(value)}.`);
  // The other half of the same account: off by a read already, or someone's here now.
  for (const value of values.filter(item => !item.here.length && isOff(item))) lines.push(value.read === 'MAILBOX' ? `${showAccount(value)} is recorded as a ${owned(value.kind)}, so leave it on in ${service(value.kind)}.` : `${service(value.kind)} says ${showAccount(value)} is ${value.read === 'OFF' ? 'off already' : 'someone else’s now'}.`);
  for (const value of values.filter(item => item.here.length)) lines.push(`${listOf(value.here)} ${value.here.length > 1 ? 'hold or use' : 'holds or uses'} ${showAccount(value)} now, so leave it on in ${service(value.kind)}.`);
  lines.push([`This saves your answer in the workspace and changes nothing in ${listOf([...new Set((check.length ? check : [account]).map(value => service(value.kind)))]).replace(' and ', ' or ')}.`, pageWords(companies)].filter(Boolean).join(' '));
  return { title: `Confirm ${listOf(named.map(showAccount))} ${named.length > 1 ? 'are' : 'is'} off?`, description: `${named.length > 1 ? 'Company email and RingCentral number' : kindWords(account.kind)} · ${whoLeft(account, year)}`,
    lines, signsIn: stillSigns(closing), unchecked: named.length > 1 ? { title: 'The workspace can’t check these accounts', text: 'Nothing flags them again while that is so.' } : { title: 'The workspace can’t check this account', text: 'Nothing flags it again while that is so.' } };
}
const SAID: Record<string, string> = { SUSPENDED: 'it is suspended', ARCHIVED: 'it is archived', DISABLED: 'it is disabled', NOT_FOUND: 'it isn’t there', NO_USER: 'the number has no user' };
/** What the Close the record window says: the reads say everything on the account is off, and only the workspace’s record is still open. */
export function recordWords(account: Account, closing: Closing, year = new Date().getFullYear()): { title: string; description: string; lines: string[]; signsIn: string[] } {
  const { companies, values } = closing, own = values.find(value => value.kind === account.kind && showAccount(value) === showAccount(account)), email = values.find(value => value.kind === 'EMAIL' && value.read === 'OFF'), other = values.find(value => value !== own && value.closes);
  const at = companies.map(item => companies.length > 1 ? `${whose(item.name)} account at ${item.company}` : `the account at ${item.company}`);
  return { title: `Close the record of ${showAccount(account)}?`, description: `${whoLeft(account, year)} · Account at ${listOf(companies.map(item => item.company))}`,
    lines: [`${service(account.kind)} says ${SAID[own?.state ?? ''] ?? 'it is off'}. This closes the workspace’s record of ${listOf(at)}.${email ? ` ${email === own ? 'Its email' : showAccount(email)} can then be given to someone else.` : ''}`,
      ...(other ? [`${service(other.kind)} says ${showAccount(other)} is ${other.read === 'SOMEONE_ELSE' ? 'someone else’s now' : 'off already'}. The record holds both, so both are closed.`] : []),
      `It changes nothing in ${other ? 'Google or RingCentral' : service(account.kind)}. ${pageWords(companies)}`], signsIn: stillSigns(closing) };
}

/** The line after Confirm it’s off, or Close the record: each email or number it answers for, and the list it is under. */
export function closedWords(account: Account, closing: Closing, record = false): string {
  const closed = closing.values.filter(value => value.closes && (record || !isOff(value))), rows = closed.length ? closed : [account], unique = (items: string[]) => listOf([...new Set(items)]);
  return `${record ? `The record of ${unique(rows.map(showAccount))} is closed` : `${unique(rows.map(showAccount))} ${rows.length > 1 ? 'are' : 'is'} confirmed off`}. ${rows.length > 1 ? 'They are' : 'It is'} under ${unique(rows.map(tabOf))}.`;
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
