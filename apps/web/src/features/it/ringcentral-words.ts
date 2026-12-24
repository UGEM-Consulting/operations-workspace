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
/** "User, SMS, inbound and outbound call recording off", for the history; null when nothing is recorded. */
export function offWords(recorded: unknown): string | null {
  const off = typeof recorded === 'string' ? recorded.split(',') : [], inbound = off.includes('INBOUND_RECORDING'), outbound = off.includes('OUTBOUND_RECORDING');
  const parts = [...(off.includes('USER') ? ['user'] : []), ...(off.includes('SMS') ? ['SMS'] : []), ...(inbound && outbound ? ['inbound'] : []),
    ...(outbound ? ['outbound call recording'] : inbound ? ['inbound call recording'] : [])];
  if (!parts.length) return null;
  const words = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `${words[0].toUpperCase()}${words.slice(1)} off`;
}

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

const list = (words: string[]) => words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0];
/** Numbers at other companies by company, with the number itself where one company has several. */
const places = (accounts: { company: string; number: string }[], all: { company: string }[]) =>
  list(accounts.map(account => all.filter(other => other.company === account.company).length > 1 ? `${account.company} (${phoneLabel(account.number)})` : account.company));
/**
 * What a removal's RingCentral step says (section 95). "Do the same" follows only the sentence that closes a number: after one that
 * keeps a number, or someone else's, closing is written out, and with nothing to close it isn't asked for.
 */
export function ringCentralStep({ name, description, main, borrowed, handOver, others }: { name: string; description: string; main: { number: string; kept: boolean } | null; borrowed: { owner: string | null; value: string } | null; handOver: string | null;
  others: { company: string; number: string; kept: boolean }[] }) {
  const closing = others.filter(item => !item.kept), kept = handOver ? others.filter(item => item.kept) : [], closes = !!main && !main.kept;
  const lead = main?.kept ? `Keep ${phoneLabel(main.number)} for ${handOver}: remove ${name}’s user and give the number to ${handOver}’s.`
    : !main && borrowed ? `${name} used ${borrowed.owner ?? 'someone else'}’s number ${phoneLabel(borrowed.value)}. Remove their access to it; don’t release the number.`
    : closes || !others.length ? description : '';
  return [lead,
    closing.length ? closes ? `Do the same for their user at ${places(closing, others)}.` : `At ${places(closing, others)}, disable their user and turn off SMS and call recording. Don’t delete it: the number stays with the disabled user.` : '',
    kept.length ? `Keep the number at ${places(kept, others)} for ${handOver}: remove ${name}’s user there and give the number to ${handOver}’s.` : ''].filter(Boolean).join(' ');
}
