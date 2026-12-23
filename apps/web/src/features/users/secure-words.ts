/** What Secure account did (section 92): the ways in it closed, and how many trusted devices it forgot. */
export interface Secured { devices: number; google: boolean; telegram: boolean; twoStep: boolean; signature: boolean }
const DAY = 86_400_000;

export const devicesForgotten = (count: number) => count ? `${count} trusted device${count === 1 ? '' : 's'} forgotten` : null;
/** The password screen's Done line: only what was really done, including something connected after the dialog opened. */
export function doneLine(done: Secured) {
  return `Done: ${['signed out everywhere', devicesForgotten(done.devices), done.google && 'Google unlinked', done.telegram && 'Telegram disconnected',
    done.twoStep && 'two-step verification reset', done.signature && 'saved signature deleted'].filter(Boolean).join(', ')}.`;
}
/** Two-step verification, or its recovery codes, changed in the last 7 days: Reset starts ticked, since a thief may have done it. */
export const changedThisWeek = (at: string | null | undefined, now = Date.now()) => !!at && now - new Date(at).getTime() < 7 * DAY;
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
