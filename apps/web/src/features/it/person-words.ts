import type { AccountsRegister, RegisterSays } from '../../lib/api-schemas.ts';
import { kindWords, leftOnWords, showAccount, sourceWords, type Account, type Holder } from './register-words.ts';
import { accountRow, extraRow, listsOf, saysId, seatRow, showNumber, type ListRow } from './says-words.ts';

// Section 99, slice 6: one person's accounts, from the rows the page already has. The API says who they are; this only finds and words them.
export type Person = NonNullable<RegisterSays['people']>[number];
/** One account of theirs. row: as the register shows it. flagged: it is in Needs attention too. kept: only kept open for them, not theirs. */
export interface PersonRow { row: ListRow; value: string; kind: string; flagged: boolean; kept?: boolean }

const POSITION: Record<string, string> = { DISPATCHER: 'Dispatcher', SUPPORT: 'Support', UPDATER: 'Updater' };
/** "Dispatcher · Left Dec 19", "Dispatcher · Setup open", "Dispatcher · Bluebird Logistics" or "Dispatcher · No MC yet". */
export const personLine = (person: Person, year?: number) => [POSITION[person.position], person.status === 'LEFT' ? leftOnWords(person.leftOn, year) : person.setupId ? 'Setup open' : person.company ?? 'No MC yet'].filter(Boolean).join(' · ');
/** Their open removal, or else their open setup. */
export const personWork = (person: Person) => person.removalId ? { label: 'Open removal', href: `/it/tasks/removals/${person.removalId}` } : person.setupId ? { label: 'Open setup', href: `/it/tasks/${person.setupId}` } : null;

const list = (names: string[]) => new Intl.ListFormat('en-US').format(names);
/** Who else has it: the window has no Held by column, and "In use" on a leaver's account is about whoever has it now. */
function alsoHeld(account: Account, holder: Holder): string[] {
  const here = account.holders.filter(one => one.memberId !== holder.memberId && one.status !== 'LEFT').map(one => one.name);
  if (holder.status !== 'LEFT') return here.length ? [`also held by ${list(here)}`] : [];
  return [holder.closed && account.state !== 'CLOSED' ? 'IT removed access' : '', here.length ? `held by ${list(here)} now` : ''].filter(Boolean);
}
/** What Show in Needs attention cleared to show the row, for the status line; nothing when nothing hid it. */
export const clearedWords = (search: boolean, company: boolean, name: string) => search || company ? `${search && company ? 'The search and the company were' : search ? 'The search was' : 'The company was'} cleared to show ${name}.` : '';
/** One person's rows, for the window. */
export const personRows = (data: AccountsRegister, says: RegisterSays, memberId: string): PersonRow[] => rowsReader(data, says)(memberId);
/** Everyone's rows: what they share is worked out once, however many people are asked for. Their own first, then at other companies, then what they share, then their seats; an email before a number. */
export function rowsReader(data: AccountsRegister, says: RegisterSays): (memberId: string) => PersonRow[] {
  const flagged = new Set(listsOf(data, says).flatMap(entry => entry.rows.map(row => row.id))), lines = new Map(says.lines.map(line => [line.id, line]));
  const places = new Map(says.places?.map(place => [place.id, place])), companyOf = (account: Account) => list((places.get(saysId(account))?.companies ?? []).flatMap(key => says.companies?.find(company => company.key === key)?.name ?? []));
  const theirs = new Map<string, Account[]>();
  for (const account of data.accounts) for (const id of new Set([...account.holders, ...account.users, ...(account.keptFor ?? [])].map(one => one.memberId))) if (id) theirs.set(id, [...theirs.get(id) ?? [], account]);
  return memberId => {
    const own: PersonRow[] = [], elsewhere: PersonRow[] = [], shared: PersonRow[] = [];
    for (const account of theirs.get(memberId) ?? []) {
      const holder = account.holders.find(one => one.memberId === memberId), keeps = account.keptFor?.some(one => one.memberId === memberId);
      const row = accountRow(account, lines.get(saysId(account))), extension = places.get(saysId(account))?.extension, company = companyOf(account);
      const there = holder?.sources.length === 1 && holder.sources[0] === 'OTHER_COMPANY', holders = list(account.holders.map(one => one.name));
      const kind = [...(there && company ? [`${account.kind === 'EMAIL' ? 'Email' : 'RingCentral number'} at ${company}`] : [kindWords(account.kind), holder ? sourceWords(holder, account.heldBy) : keeps ? 'Kept open for them' : 'Shared with them']),
        ...(holder ? alsoHeld(account, holder) : holders ? [`held by ${holders}`] : [])].join(' · ');
      (there ? elsewhere : holder ? own : shared).push({ row, value: `${showAccount(account)}${extension ? `, ext. ${extension}` : ''}`, kind, flagged: flagged.has(row.id), ...(!holder && !account.users.some(one => one.memberId === memberId) ? { kept: true } : {}) });
    }
    const extras = says.extras.filter(extra => extra.memberId === memberId).map((extra): PersonRow => { const row = extraRow(extra); return { row, value: showNumber(extra), kind: 'RingCentral number', flagged: flagged.has(row.id) }; });
    const seats = data.seats.filter(seat => seat.memberId === memberId).map((seat): PersonRow => {
      const board = data.boards.find(one => one.id === seat.accountId), row = seatRow(seat, board, says);
      return { row, value: board?.name ?? 'A load board account', kind: `Load board seat · signs in with ${seat.signInEmail}`, flagged: flagged.has(row.id) };
    });
    // One that isn't theirs to use now comes after the ones of its kind that are.
    const aside = ({ row }: PersonRow) => row.type === 'ACCOUNT' && row.account.aside ? 1 : 0, number = ({ row }: PersonRow) => row.type === 'ACCOUNT' && row.account.kind === 'NUMBER' ? 1 : 0;
    own.sort((a, b) => number(a) - number(b) || aside(a) - aside(b));
    return [...own, ...extras, ...elsewhere, ...shared, ...seats];
  };
}
