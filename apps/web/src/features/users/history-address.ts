// Admin › Security's address (section 94): the tab, and what the history shows. Read by the server page and by the page itself.
export const SECURITY_PATH = '/staff-security';
/** Everything the history's address holds but its page. devices: '1' or '0' once ticked or unticked, '' until then. */
export const HISTORY_DEFAULTS: Record<string, string> = { view: 'history', kind: 'ALL', search: '', person: '', devices: '' };
/** The API's tabs (HistoryTab in security-history.ts there); which event is on which is the API's to say. */
export const HISTORY_TABS = [{ key: 'ALL', label: 'All' }, { key: 'ACCOUNTS', label: 'Accounts' }, { key: 'WAYS_IN', label: 'Ways to sign in' }, { key: 'SIGN_INS', label: 'Sign-ins and locks' }, { key: 'SETTINGS', label: 'Settings' }];

type Query = Record<string, string | string[] | undefined>;
export const securityView = (query: Query) => query.view === 'history' ? 'history' as const : 'people' as const;
/** The address with anything the API would refuse left out. One person's history has no name search: it is all about them. */
export function historyFilters(query: Query): Record<string, string> {
  const read = (key: string) => typeof query[key] === 'string' ? query[key].trim() : '';
  const person = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(read('person')) ? read('person') : '';
  return { view: 'history', kind: HISTORY_TABS.some(tab => tab.key === read('kind')) ? read('kind') : 'ALL', search: person ? '' : read('search').slice(0, 100), person, devices: ['0', '1'].includes(read('devices')) ? read('devices') : '' };
}
export const historyPage = (query: Query) => typeof query.page === 'string' && /^[1-9]\d{0,5}$/.test(query.page) ? query.page : '1';
/** Sign-ins on trusted devices: left out of the full history, shown for one person, until the tick is changed. */
export const devicesShown = (filters: Record<string, string>) => filters.devices ? filters.devices === '1' : !!filters.person;
/** Only these tabs have sign-ins on trusted devices, so only they show the tick. */
export const hasDevices = (kind: string) => kind === 'ALL' || kind === 'SIGN_INS';
/** What an empty list says: only what would really show more. who: the one person's name. */
export function emptyHistory(filters: Record<string, string>, who: string | null) {
  const hidden = hasDevices(filters.kind) && !devicesShown(filters), otherTab = filters.kind !== 'ALL';
  const filtered = otherTab || !!filters.search || (!!who && hidden);
  if (!filtered) return who ? { filtered, title: `Nothing for ${who} here`, description: 'No event about them, or by them, is kept.' } : { filtered, title: 'Nothing here yet', description: 'Events show here as they happen.' };
  const ways = [!who && !!filters.search && 'try another name', otherTab && 'choose All', hidden && 'tick Show sign-ins on trusted devices'].filter(way => way !== false);
  const words = ways.length > 1 ? `${ways.slice(0, -1).join(', ')}, or ${ways.at(-1)}` : ways[0];
  return { filtered, title: who ? `Nothing for ${who} here` : 'No events match', description: `${words[0].toUpperCase()}${words.slice(1)}${who ? ' to see more about them' : ''}.` };
}
export const historyQuery = (filters: Record<string, string>, page: string) => new URLSearchParams({ tab: filters.kind, ...(filters.search ? { search: filters.search } : {}), ...(filters.person ? { person: filters.person } : {}),
  devices: String(devicesShown(filters)), page }).toString();
