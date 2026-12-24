import { phoneKeyOf } from '../../lib/phone.ts';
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

/** Whose email or number others use too: the main one, or the company it is at, so one never reads as the other (section 95). */
export function usedByLabel(item: { kind: 'EMAIL' | 'RINGCENTRAL'; value: string }, profile: { companyEmail?: string | null; ringCentralNumber?: string | null; companyAccounts?: { company: string; companyEmail: string | null; ringCentralNumber: string | null }[] }) {
  const email = item.kind === 'EMAIL', key = (value: string | null | undefined) => !value ? '' : email ? value.trim().toLowerCase() : phoneKeyOf(value), own = key(item.value);
  const at = key(email ? profile.companyEmail : profile.ringCentralNumber) === own ? undefined : profile.companyAccounts?.find(account => key(email ? account.companyEmail : account.ringCentralNumber) === own)?.company;
  return at ? `${at} ${email ? 'email' : 'number'} also used by` : `${email ? 'Email' : 'Number'} also used by`;
}
