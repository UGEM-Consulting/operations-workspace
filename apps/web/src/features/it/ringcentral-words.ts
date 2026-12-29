import { phoneKeyOf, phoneLabel } from '../../lib/phone.ts';
/**
 * The four things IT turns off by hand in RingCentral when a number is closed (sections 40 and 95: NumberOffUpdateScreen,
 * NumberOffStatesScreen), and the words for them on the step, in Update and in the history.
 */
export type RingCentralOff = 'USER' | 'SMS' | 'INBOUND_RECORDING' | 'OUTBOUND_RECORDING';
/** label is the tick in Update; todo and done are the step's line, so its words change with it and not only its icon. */
export const RINGCENTRAL_OFF: { value: RingCentralOff; label: string; todo: string; done: string }[] = [
  { value: 'USER', label: 'User disabled', todo: 'Disable the user', done: 'User disabled' },
  { value: 'SMS', label: 'SMS', todo: 'Turn off SMS', done: 'SMS off' },
  { value: 'INBOUND_RECORDING', label: 'Inbound call recording', todo: 'Turn off inbound call recording', done: 'Inbound call recording off' },
  { value: 'OUTBOUND_RECORDING', label: 'Outbound call recording', todo: 'Turn off outbound call recording', done: 'Outbound call recording off' },
];
/** The API's own sentence, so the page and the API refuse in the same words. */
export const TICK_FIRST = 'Tick each one turned off first: the user, SMS, and inbound and outbound call recording.';
export const allOff = (off: readonly string[]) => RINGCENTRAL_OFF.every(item => off.includes(item.value));
/**
 * "User, SMS, inbound and outbound call recording off", for the history; null when nothing is recorded. short: both kinds of
 * recording as "call recording", where all four are one line.
 */
export function offWords(recorded: unknown, short = false): string | null {
  const off = typeof recorded === 'string' ? recorded.split(',') : [], inbound = off.includes('INBOUND_RECORDING'), outbound = off.includes('OUTBOUND_RECORDING');
  const parts = [...(off.includes('USER') ? ['user'] : []), ...(off.includes('SMS') ? ['SMS'] : []), ...(inbound && outbound && !short ? ['inbound'] : []),
    ...(inbound && outbound && short ? ['call recording'] : outbound ? ['outbound call recording'] : inbound ? ['inbound call recording'] : [])];
  if (!parts.length) return null;
  const words = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `${words[0].toUpperCase()}${words.slice(1)} off`;
}

/** The short form inside a sentence ("user, SMS and call recording off"), or beginning one. */
export function offPhrase(recorded: unknown, start = false): string | null {
  const words = offWords(recorded, true);
  return !words || start ? words : words.startsWith('SMS') ? words : `${words[0].toLowerCase()}${words.slice(1)}`;
}
/** A number at another company in the removal's history: the company and the parts, never the number. */
export const otherNumberTitle = (metadata: Record<string, unknown>) => metadata.reset ? `Number at ${String(metadata.company ?? 'another company')}: to record again, because the number or who uses it changed` : `Number at ${String(metadata.company ?? 'another company')}: ${offPhrase(metadata.ringCentralOff) ?? 'still to record'}`;

/** For an API from before the numbers had their own rows (section 95): the step names the companies, as nothing is listed under it. */
export const unlistedNumbers = (accounts: { company: string; kept: boolean }[]) => {
  const at = (kept: boolean) => [...new Set(accounts.filter(account => account.kept === kept).map(account => account.company))].join(', ');
  return [at(false) && ` Disable their user and turn off SMS and call recording at ${at(false)} too.`, at(true) && ` Keep the number at ${at(true)} open.`].filter(Boolean).join('');
};

type Shared = { kind: 'EMAIL' | 'RINGCENTRAL'; value: string };
type Accounts = { companyEmail?: string | null; ringCentralNumber?: string | null; companyAccounts?: { company: string; companyEmail: string | null; ringCentralNumber: string | null }[] };
/** Where a shared email or number is: '' for their main one, the company of another one, null when it matches none of theirs. */
function sharedAt(item: Shared, profile: Accounts) {
  const email = item.kind === 'EMAIL', key = (value: string | null | undefined) => !value ? '' : email ? value.trim().toLowerCase() : phoneKeyOf(value), own = key(item.value);
  return key(email ? profile.companyEmail : profile.ringCentralNumber) === own ? '' : profile.companyAccounts?.find(account => key(email ? account.companyEmail : account.ringCentralNumber) === own)?.company ?? null;
}
/** Whose email or number others use too: the main one, or the company it is at, so one never reads as the other (section 95). */
export function usedByLabel(item: Shared, profile: Accounts) {
  const at = sharedAt(item, profile), word = item.kind === 'EMAIL' ? 'email' : 'number';
  return at ? `${at} ${word} also used by` : `${word[0].toUpperCase()}${word.slice(1)} also used by`;
}
/** What is handed over, each by where it is: "company email" is only ever their main one. One that matches none of theirs isn't named. */
export const handedWords = (usedBy: Shared[], profile: Accounts) => [...new Set(usedBy.flatMap(item => { const at = sharedAt(item, profile);
  return at === null ? [] : at ? `${item.kind === 'EMAIL' ? 'email' : 'RingCentral number'} at ${at}` : item.kind === 'EMAIL' ? 'company email' : 'RingCentral number'; }))];

/** Numbers at other companies by company, with the number itself where one company has several. */
export const numberPlaces = (accounts: { company: string; number: string }[], all: { company: string }[]) =>
  accounts.map(account => all.filter(other => other.company === account.company).length > 1 ? `${account.company} (${phoneLabel(account.number)})` : account.company);
/**
 * What a removal's RingCentral step says (section 95). The numbers at other companies are listed under it, each saying what to do;
 * "Do the same" follows only the sentence that closes a number: after one that keeps a number, closing is written out.
 */
export function ringCentralStep({ name, description, main, borrowed, handOver, others }: { name: string; description: string; main: { number: string; kept: boolean } | null; borrowed: { owner: string | null; value: string } | null; handOver: string | null;
  others: { kept: boolean }[] }): string {
  const closing = others.some(item => !item.kept), kept = others.filter(item => item.kept).length, closes = !!main && !main.kept, except = kept ? ', except one marked Keep open' : '';
  const lead = main?.kept ? `Keep ${phoneLabel(main.number)} for ${handOver}: remove ${name}’s user and give the number to ${handOver}’s.`
    : !main && borrowed ? `${name} used ${borrowed.owner ?? 'someone else'}’s number ${phoneLabel(borrowed.value)}. Remove their access to it; don’t release the number.`
    : closes || !others.length ? description : '';
  return [lead,
    closing ? closes ? `Do the same for each number below${except}.` : `For each number below${except}, disable their user and turn off SMS and call recording. Don’t delete it: the number stays with the disabled user.`
      : kept ? `Keep the ${kept > 1 ? 'numbers' : 'number'} below open.` : ''].filter(Boolean).join(' ');
}
/**
 * An email or number handed over to the leaver that the step doesn't close as their main one (they have another, or the removal
 * was opened before Dec 28, 2026) or list as another company's: the step says it, so it isn't left open.
 */
export function handedOverToo(kind: 'EMAIL' | 'RINGCENTRAL', uses: readonly { kind: string; value: string; handedOver: boolean }[] | undefined, listed: readonly (string | null | undefined)[]): string {
  const key = (value: string) => kind === 'EMAIL' ? value.trim().toLowerCase() : phoneKeyOf(value), known = new Set(listed.flatMap(value => value ? [key(value)] : []));
  const more = (uses ?? []).filter(item => item.kind === kind && item.handedOver && !known.has(key(item.value))).map(item => kind === 'EMAIL' ? item.value : phoneLabel(item.value));
  if (!more.length) return '';
  return kind === 'EMAIL' ? ` Also close ${more.join(' and ')}, which was handed over to them.` : ` Also disable the user of ${more.join(' and ')}, which was handed over to them, and turn off SMS and call recording there.`;
}
