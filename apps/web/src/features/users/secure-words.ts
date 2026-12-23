/** What Secure account did (section 92): the ways in it closed, and how many trusted devices it forgot. */
export interface Secured { devices: number; google: boolean; telegram: boolean; twoStep: boolean; signature: boolean }

export const devicesForgotten = (count: number) => count ? `${count} trusted device${count === 1 ? '' : 's'} forgotten` : null;
/** Who Reset two-step verification is for: codes come by email or on a phone, as the sign-in page says it. long: not once a try was refused. */
export const resetFor = (method: string | null, long: boolean) => method === 'EMAIL'
  ? `For someone who can’t get into the email they get codes on${long ? ', and lost their recovery codes' : ''}.`
  : `For someone who lost the phone they get codes on${long ? ', and their recovery codes' : ''}.`;
/** The Done line after Reset two-step verification (slice 2). twoStep is false when an earlier try, whose answer was lost, had reset it. */
export function resetDoneLine(done: Pick<Secured, 'devices' | 'twoStep' | 'signature'>) {
  return `Done: ${['new password', 'signed out everywhere', devicesForgotten(done.devices), done.twoStep && 'two-step verification reset', done.signature && 'saved signature deleted'].filter(Boolean).join(', ')}.`;
}
/** The password screen's Done line: only what was really done, including something connected after the dialog opened. */
export function doneLine(done: Secured) {
  return `Done: ${['signed out everywhere', devicesForgotten(done.devices), done.google && 'Google unlinked', done.telegram && 'Telegram disconnected',
    done.twoStep && 'two-step verification reset', done.signature && 'saved signature deleted'].filter(Boolean).join(', ')}.`;
}
/**
 * What the request keeps: every way in the dialog showed that isn't ticked, with the time it last changed. One that wasn't
 * there is never named, so the API removes it if it appeared meanwhile.
 */
export function keepOf(ways: { google: string | null; telegram: string | null; twoStep: string | null }, remove: { google: boolean; telegram: boolean; twoStep: boolean }) {
  return Object.fromEntries((['google', 'telegram', 'twoStep'] as const).filter(way => ways[way] && !remove[way]).map(way => [way, ways[way]!]));
}
/**
 * A computer they were signed in on may still get back in: through Google, through emailed codes, or with the password it saved
 * when there is no second step. google: null when the page couldn't read it, which counts as linked.
 */
export const mayGetBackIn = (person: { method: string | null; google: boolean | null }) => person.google !== false || person.method !== 'TOTP';
/** Why it may, in words: without two-step the saved password is enough, whatever else it is signed in to. */
export const backInWords = (person: { method: string | null; google: boolean | null }) => person.method
  ? { title: 'That computer may still be signed in to their Google or email', text: 'If it is, whoever has it can get back in.' }
  : { title: 'That computer may have saved their password', text: `Two-step verification is off, so whoever has it can sign in again.${person.google === false ? '' : ' It may also be signed in to their Google.'}` };
