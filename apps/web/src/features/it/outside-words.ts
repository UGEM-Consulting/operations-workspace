import type { RegisterSays } from '../../lib/api-schemas.ts';
import { phoneKeyOf, phoneLabel } from '../../lib/phone.ts';
import { whose } from './register-words.ts';

// Section 99, slice 5: the Company filter and the accounts that aren't in the workspace. The API says whose each account is; this only filters and words it.
export type Outside = NonNullable<RegisterSays['outside']>[number];
export interface Place { extension: string | null; companies: string[] }
export const ALL = 'all', NOT_KNOWN = 'none';

/** What the Company list offers; nothing from an older API, which sends no companies. */
export const companyOptions = (says?: RegisterSays) => says?.companies && says.places ? [{ value: ALL, label: 'All companies' }, ...says.companies.map(company => ({ value: company.key, label: company.name })), { value: NOT_KNOWN, label: 'Company not known' }] : null;
/** The company the address asks for; one that isn't there (any more) shows every company. */
export const companyAsked = (options: ReturnType<typeof companyOptions>, asked: string | null) => options?.some(option => option.value === asked) ? asked! : ALL;
export const placesOf = (says?: RegisterSays) => new Map<string, Place>(says?.places?.map(place => [place.id, place]));
export const atCompany = (place: Place | undefined, company: string) => company === ALL || (company === NOT_KNOWN ? !place?.companies.length : !!place?.companies.includes(company));

/** "231", "ext. 231", or a number copied with its extension, as the row shows it. */
export function extensionMatches(value: string, extension: string | null | undefined, search: string): boolean {
  if (!extension) return false;
  const [, number, ext] = /^(.*?)[\s,]*(?:ext\.?|x)\s*(\d+)$/i.exec(search.trim()) ?? [null, '', /^\d+$/.test(search.trim()) ? search.trim() : ''];
  return !!ext && extension.startsWith(ext) && (!number || (/\d/.test(number) && phoneKeyOf(value).includes(phoneKeyOf(number))));
}

/** " at Bluebird", or where the company isn't known; nothing with every company. */
export const atWords = (company: string, name: string | undefined) => company === ALL ? '' : company === NOT_KNOWN ? ' where the company isn’t known' : ` at ${name}`;
const NONE: Record<string, string> = { attention: 'Nothing needs attention', emails: 'No company emails', numbers: 'No RingCentral numbers', boards: 'No load board accounts', people: 'Nobody' };
export const nothingWords = (tab: string, search: string, at: string) => search ? `Nothing matches “${search}”${at || ' here'}.` : at ? `${NONE[tab] ?? 'Nothing'}${at}.` : 'Nothing here.';
/** The rows a search or a company leaves, for screen readers. */
export const countWords = (count: number, label: string, at: string) => `${count} found under ${label}${at}`;

const SERVICE: Record<string, string> = { GOOGLE: 'Google', RINGCENTRAL: 'RingCentral' };
export const serviceOf = (one: Pick<Outside, 'service'>) => SERVICE[one.service] ?? one.service;
export const showOutside = (one: Outside) => one.service === 'RINGCENTRAL' ? phoneLabel(one.value) : one.value;
export function outsideMatches(one: Outside, search: string): boolean {
  const q = search.trim().toLowerCase(), digits = one.service === 'RINGCENTRAL' && /^[\d\s()+.-]+$/.test(q) ? phoneKeyOf(q) : '';
  return !!q && (one.value.toLowerCase().includes(q) || [one.former, one.moved].some(name => name?.toLowerCase().includes(q)) || (!!digits && phoneKeyOf(one.value).includes(digits)));
}
const STATE: Record<string, string> = { ACTIVE: 'active', SUSPENDED: 'suspended', ARCHIVED: 'archived', ENABLED: 'enabled', NOT_ACTIVATED: 'not activated' };
const isIn = (one: Outside) => STATE[one.state] ? `${STATE[one.state]} in ${serviceOf(one)}` : `in ${serviceOf(one)}`;
const formerWords = (one: Outside) => `${whose(one.former!)} sign-in here is turned off, but ${showOutside(one)} is still ${isIn(one)}.`;
/** What a search says of one with no row. moved: closed here when they changed company, so the workspace does know it. */
export const outsideWords = (one: Outside): { title: string; text: string } => ((words: { title: string; text: string }) => one.known ? { ...words, text: `${words.text} It is marked as known.` } : words)(
  one.former ? { title: `${whose(one.former)} sign-in here is turned off`, text: `${showOutside(one)} is still ${isIn(one)}.` }
  : one.moved ? { title: `${showOutside(one)} is closed in the workspace`, text: `It was closed here when ${one.moved} moved, but it is still ${isIn(one)}.` }
    : { title: `${showOutside(one)} isn’t in the workspace`, text: `It is ${isIn(one)}, but nobody in the workspace has it.` });

/** For screen readers: the title, and for a former office worker also that the account is still on, which their title doesn't say. */
export const outsideHeard = (one: Outside) => { const { title, text } = outsideWords(one); return one.former ? `${title}. ${text.replace(/\.$/, '')}` : title; };

/** Former office staff, by name; more than 3 are counted. */
export function formerLines(outside: Outside[]): string[] {
  const former = outside.filter(one => one.former);
  return former.length > 3 ? [`${former.length} former office staff are still active in Google.`] : former.map(formerWords);
}
/** The compare page at the list that holds them: only these, or the ones marked as known. account: null for every account. */
export const outsideHref = (service: string, account: string | null, known = false) => `/it/accounts-register/${service === 'GOOGLE' ? 'google' : 'ringcentral'}?list=${known ? 'known' : 'outside'}${account ? `&account=${encodeURIComponent(account)}` : ''}`;
/** The card below the lists: what isn't marked as known, one button for each service, with the number the list it opens has. */
export function outsideCard(outside: Outside[], company: string) {
  const open = outside.filter(one => !one.known && atCompany({ extension: null, companies: [one.company] }, company));
  const buttons = Object.keys(SERVICE).flatMap(service => {
    const mine = open.filter(one => one.service === service), accounts = new Set(mine.map(one => one.account));
    return mine.length ? [{ label: `See ${mine.length} in ${SERVICE[service]}`, href: outsideHref(service, company !== ALL && accounts.size === 1 ? mine[0].account : null) }] : [];
  });
  return { count: open.length, former: formerLines(open), buttons };
}
