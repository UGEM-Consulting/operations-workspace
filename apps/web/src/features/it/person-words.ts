import type { AccountsRegister, RegisterSays } from '../../lib/api-schemas.ts';
import { accountId, kindWords, leftOnWords, showAccount, sourceWords, type Account } from './register-words.ts';
import { listsOf, saysId, showNumber, type ListRow } from './says-words.ts';

// Section 99, slice 6: one person's accounts, from the rows the page already has. The API says who they are; this only finds and words them.
export type Person = NonNullable<RegisterSays['people']>[number];
/** One account of theirs. row: as the register shows it. flagged: it is in Needs attention too. */
export interface PersonRow { row: ListRow; value: string; kind: string; flagged: boolean }

const POSITION: Record<string, string> = { DISPATCHER: 'Dispatcher', SUPPORT: 'Support', UPDATER: 'Updater' };
/** "Dispatcher · Left Dec 19", "Dispatcher · Setup open" or "Dispatcher · Bluebird Logistics". */
export const personLine = (person: Person, year?: number) => [POSITION[person.position], person.status === 'LEFT' ? leftOnWords(person.leftOn, year) : person.setupId ? 'Setup open' : person.company].filter(Boolean).join(' · ');
/** Their open removal, or else their open setup. */
export const personWork = (person: Person) => person.removalId ? { label: 'Open removal', href: `/it/tasks/removals/${person.removalId}` } : person.setupId ? { label: 'Open setup', href: `/it/tasks/${person.setupId}` } : null;

const list = (names: string[]) => new Intl.ListFormat('en-US').format(names);
/** Their own first, then at other companies, then what they share, then their seats; an email before a number. */
export function personRows(data: AccountsRegister, says: RegisterSays, memberId: string): PersonRow[] {
  const flagged = new Set(listsOf(data, says).flatMap(entry => entry.rows.map(row => row.id))), lines = new Map(says.lines.map(line => [line.id, line]));
  const places = new Map(says.places?.map(place => [place.id, place])), companyOf = (account: Account) => list((places.get(saysId(account))?.companies ?? []).flatMap(key => says.companies?.find(company => company.key === key)?.name ?? []));
  const own: PersonRow[] = [], elsewhere: PersonRow[] = [], shared: PersonRow[] = [];
  for (const account of data.accounts) {
    const holder = account.holders.find(one => one.memberId === memberId), keeps = account.keptFor?.some(one => one.memberId === memberId);
    if (!holder && !keeps && !account.users.some(one => one.memberId === memberId)) continue;
    const id = accountId(account), extension = places.get(saysId(account))?.extension, company = companyOf(account);
    const there = holder?.sources.length === 1 && holder.sources[0] === 'OTHER_COMPANY', holders = list(account.holders.map(one => one.name));
    const kind = there && company ? `${account.kind === 'EMAIL' ? 'Email' : 'RingCentral number'} at ${company}` : [kindWords(account.kind), holder ? sourceWords(holder, account.heldBy) : keeps ? 'Kept open for them' : 'Shared with them', !holder && holders ? `held by ${holders}` : ''].filter(Boolean).join(' · ');
    (there ? elsewhere : holder ? own : shared).push({ row: { id, type: 'ACCOUNT', account, line: lines.get(saysId(account)) }, value: `${showAccount(account)}${extension ? `, ext. ${extension}` : ''}`, kind, flagged: flagged.has(id) });
  }
  const extras = says.extras.filter(extra => extra.memberId === memberId).map((extra): PersonRow => ({ row: { id: `reg-${extra.id}`, type: 'EXTRA', extra }, value: showNumber(extra), kind: 'RingCentral number', flagged: flagged.has(`reg-${extra.id}`) }));
  const seats = data.seats.filter(seat => seat.memberId === memberId).map((seat): PersonRow => {
    const board = data.boards.find(one => one.id === seat.accountId), id = `reg-seat-${seat.id}`;
    return { row: { id, type: 'SEAT', seat, board }, value: board?.name ?? 'A load board account', kind: `Load board seat · signs in with ${seat.signInEmail}`, flagged: flagged.has(id) };
  });
  return [...own, ...extras, ...elsewhere, ...shared, ...seats];
}
