import type { AccountsRegister, RegisterSays } from '../../lib/api-schemas.ts';
import { ALL, atCompany, extensionMatches, NOT_KNOWN, placesOf, type Place } from './outside-words.ts';
import { personRows, type Person, type PersonRow } from './person-words.ts';
import { accountMatches, seatMatches, whose } from './register-words.ts';
import { saysId, type ListRow } from './says-words.ts';

// Section 99, slice 7: the People tab. The API says who works here and what is missing; this finds, filters and words them, in the browser, so nothing typed is sent.
/** One person's row. email, number: their main ones as shown. more: how many other emails and numbers they have. flagged: something of theirs is in Needs attention. */
export interface PersonEntry { person: Person; email: string | null; number: string | null; moreEmails: number; moreNumbers: number; boards: string[]; flagged: boolean; rows: PersonRow[]; companies: string[] }

/** The tab's people; null from an API that names only who holds an account: then there is no tab. */
export const everyone = (says?: RegisterSays): Person[] | null => says?.people?.every(person => person.missing) ? says.people : null;

const PROVIDER: Record<string, string> = { DAT: 'DAT', TRUCKSTOP: 'Truckstop' };
const isKind = (row: ListRow, kind: string) => row.type === 'ACCOUNT' ? row.account.kind === kind : row.type === 'EXTRA' && kind === 'NUMBER';
export function peopleEntries(data: AccountsRegister, says: RegisterSays): PersonEntry[] {
  const places = placesOf(says), placeId = (row: ListRow) => row.type === 'ACCOUNT' ? saysId(row.account) : row.type === 'SEAT' ? row.seat.accountId : row.type === 'BOARD' ? row.board.id : row.extra.id;
  return (everyone(says) ?? []).map(person => {
    const rows = personRows(data, says, person.memberId), of = (kind: string) => rows.filter(({ row }) => isKind(row, kind));
    const main = (id: string | null | undefined, kind: string) => (of(kind).find(({ row }) => row.type === 'ACCOUNT' && saysId(row.account) === id) ?? of(kind)[0])?.value ?? null;
    return { person, rows, email: main(person.email, 'EMAIL'), number: main(person.number, 'NUMBER'), moreEmails: Math.max(0, of('EMAIL').length - 1), moreNumbers: Math.max(0, of('NUMBER').length - 1),
      boards: [...new Set(rows.flatMap(({ row }) => row.type === 'SEAT' && row.board ? [PROVIDER[row.board.provider] ?? row.board.provider] : []))].sort(), flagged: rows.some(row => row.flagged),
      companies: [...new Set([...(person.companyKey ? [person.companyKey] : []), ...rows.flatMap(({ row }) => places.get(placeId(row))?.companies ?? [])])] };
  });
}
/** By name, or by an email, number, extension or load board sign-in of theirs: never by who else has it. */
function entryMatches({ person, rows }: PersonEntry, places: Map<string, Place>, search: string): boolean {
  const q = search.trim();
  return !q || person.name.toLowerCase().includes(q.toLowerCase()) || rows.some(({ row }) => row.type === 'ACCOUNT' ? accountMatches({ value: row.account.value, holders: [], users: [] }, q) || extensionMatches(row.account.value, places.get(saysId(row.account))?.extension, q)
    : row.type === 'EXTRA' ? accountMatches({ value: row.extra.number, holders: [], users: [] }, q) || extensionMatches(row.extra.number, row.extra.extension, q) : row.type === 'SEAT' && seatMatches({ ...row.seat, name: '' }, row.board, q));
}
/** Everyone: who works here, and who left with something in Needs attention; a search also finds whoever else left and is on the register. missing goes by their own company only. */
export function peopleFound(entries: PersonEntry[], says: RegisterSays, search: string, company: string): { all: PersonEntry[]; missing: PersonEntry[] } {
  const places = placesOf(says), found = entries.filter(entry => entryMatches(entry, places, search));
  return { all: found.filter(entry => (entry.person.status !== 'LEFT' || entry.flagged || !!search.trim()) && atCompany({ extension: null, companies: entry.companies }, company)),
    missing: found.filter(entry => entry.person.missing?.length && (company === ALL || (company === NOT_KNOWN ? !entry.person.companyKey : entry.person.companyKey === company))) };
}
/** "Ask Avery Cole’s manager to record the email and number." */
export function missingWords(person: Pick<Person, 'name' | 'missing'>): string | null {
  const what = [person.missing?.includes('EMAIL') ? 'email' : '', person.missing?.includes('NUMBER') ? 'number' : ''].filter(Boolean).join(' and ');
  return what ? `Ask ${whose(person.name)} manager to record the ${what}.` : null;
}
/** What a cell with no email or number says; missing: in amber. */
export function emptyWords(person: Pick<Person, 'missing' | 'setupId' | 'status'>, kind: 'EMAIL' | 'NUMBER'): { text: string; missing: boolean } {
  const missing = !!person.missing?.includes(kind);
  return { missing, text: missing ? 'Not recorded' : person.setupId && person.status !== 'LEFT' ? 'Not yet' : 'None' };
}
/** When No email or number has nobody. */
export const nobodyMissing = (search: string, company: string, at: string) => search ? `Nobody missing an email or number matches “${search}”${at}.` : company === ALL ? 'Nobody is missing an email or number.' : company === NOT_KNOWN ? `Nobody is missing an email or number${at}.` : `Nobody${at} is missing an email or number.`;
