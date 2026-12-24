import { queueHref } from '../../lib/navigation.ts';
import { SECURITY_PATH } from './history-address.ts';
import { lockedPeople, lockOf, type LockPerson } from './lock-words.ts';

// Admin › Security's People (section 94 slice 2): the address, who needs attention, the order and what an empty list says.
export const PEOPLE_DEFAULTS: Record<string, string> = { status: 'ACTIVE', search: '', role: 'ALL', sort: 'attention', direction: 'asc' };
export const PEOPLE_TABS = [{ key: 'NEEDS', label: 'Needs attention' }, { key: 'ACTIVE', label: 'Active' }, { key: 'INACTIVE', label: 'Inactive' }, { key: 'ALL', label: 'All' }];
export const PEOPLE_SORTS = [{ value: 'attention:asc', label: 'Needs attention first' }, { value: 'name:asc', label: 'Name' }, { value: 'signin:asc', label: 'Longest since last sign-in' }];
/** Needs attention: from the two-step alert and from the home page's two-step row. */
export const NEEDS_ATTENTION_HREF = queueHref(SECURITY_PATH, PEOPLE_DEFAULTS, { status: 'NEEDS' });

export interface ListPerson extends LockPerson { email: string; role: string; status: string; required: boolean; method: string | null; lastLoginAt: string | null }
/** The address with anything that isn't a tab, a sort or one of these people's roles left out. */
export function peopleFilters(query: Record<string, string | string[] | undefined>, people: { role: string }[]): Record<string, string> {
  const read = (key: string) => typeof query[key] === 'string' ? query[key].trim() : '';
  return { status: PEOPLE_TABS.some(tab => tab.key === read('status')) ? read('status') : PEOPLE_DEFAULTS.status, search: read('search').slice(0, 100),
    role: people.some(person => person.role === read('role')) ? read('role') : 'ALL', sort: PEOPLE_SORTS.some(sort => sort.value === `${read('sort')}:asc`) ? read('sort') : PEOPLE_DEFAULTS.sort, direction: 'asc' };
}
/** Two-step verification is required and they haven't set it up. Optional two-step that is off is nobody's to fix. */
export const missingTwoStep = (person: ListPerson) => person.status === 'ACTIVE' && person.required && !person.method;

const nameOf = (person: LockPerson) => `${person.firstName} ${person.lastName}`;
const byName = (a: ListPerson, b: ListPerson) => nameOf(a).localeCompare(nameOf(b), 'en', { sensitivity: 'base' });
/** The people the address asks for, in its order, and how many each tab would show with the same search and role. The locks are as the page was read, so nobody moves when one ends. */
export function peopleShown<T extends ListPerson>(people: T[], filters: Record<string, string>): { shown: T[]; counts: Record<string, number> } {
  const active = people.filter(person => person.status === 'ACTIVE'), needs = [...lockedPeople(active), ...active.filter(person => missingTwoStep(person) && !lockOf(person, 0))];
  const rank = new Map(needs.map(person => [person.id, lockOf(person, 0) ? ['codes', 'passwords', 'many'].indexOf(lockOf(person, 0)!.kind) : 3]));
  const search = filters.search.toLowerCase(), found = people.filter(person => `${nameOf(person)} ${person.email}`.toLowerCase().includes(search) && (filters.role === 'ALL' || person.role === filters.role));
  const on = (person: T, tab: string) => tab === 'ALL' || (tab === 'NEEDS' ? rank.has(person.id) : person.status === tab);
  // Never signed in comes first: there is no longer time since.
  const last = (person: T) => person.lastLoginAt ? Date.parse(person.lastLoginAt) : 0, attention = (person: T) => rank.get(person.id) ?? 4;
  const shown = found.filter(person => on(person, filters.status)).sort((a, b) => (filters.sort === 'attention' ? attention(a) - attention(b) : filters.sort === 'signin' ? last(a) - last(b) : 0) || byName(a, b));
  return { shown, counts: Object.fromEntries(PEOPLE_TABS.map(tab => [tab.key, found.filter(person => on(person, tab.key)).length])) };
}

/** At most 3 names, then how many more. */
export function someNames(people: LockPerson[]) {
  const names = people.map(nameOf);
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '';
}
/** What an empty list says: only what would really show more. */
export function emptyPeople(filters: Record<string, string>, counts: Record<string, number>) {
  if (!filters.search && filters.role === 'ALL') return filters.status === 'NEEDS'
    ? { filtered: false, title: 'Nobody needs attention', description: 'Nobody is locked out or has many wrong passwords, and everyone who must use two-step verification has set it up.' }
    : { filtered: false, title: filters.status === 'INACTIVE' ? 'No inactive accounts' : 'No accounts here', description: filters.status === 'INACTIVE' ? 'An account turned off in Staff accounts shows here.' : 'Accounts added in Staff accounts show here.' };
  return { filtered: true, title: 'No matching people', description: `Try another name, email or role${counts.ALL ? ', or choose All' : ''}.` };
}
/** What is read out after Open Needs attention and Clear filters. */
export function peopleSaid(people: ListPerson[], filters: Record<string, string>) {
  const { shown, counts } = peopleShown(people, filters);
  return shown.length ? `${shown.length} ${shown.length === 1 ? 'person' : 'people'}, ${PEOPLE_TABS.find(tab => tab.key === filters.status)!.label}` : emptyPeople(filters, counts).title;
}
