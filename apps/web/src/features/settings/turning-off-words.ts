import type { TurningOff } from '../../lib/api-schemas.ts';
import { dayLabel } from '../../lib/navigation.ts';
import { showAccount, whose, whoWords } from '../it/register-words.ts';

// Section 99, slice 3: the words of the window before a connection's checks go off, or it is removed. The API counts, by the
// register's own rows; this only words it.
export type Service = 'GOOGLE' | 'RINGCENTRAL';
type Row = TurningOff['stillOn'][number];
const list = (items: string[]) => new Intl.ListFormat('en-US').format(items), first = (name: string) => name.split(' ')[0];
const NAME = { GOOGLE: 'Google', RINGCENTRAL: 'RingCentral' };
const day = (value: string, year: number) => dayLabel(value, !value.startsWith(String(year)));

/** The red part's title; a read more than 24 hours old gives its date after it. */
export function stillOnTitle({ counts, since }: TurningOff): string {
  const one = counts.stillOn === 1, be = since ? one ? 'was' : 'were' : one ? 'is' : 'are';
  return `${counts.stillOn} ${one ? 'account' : 'accounts'} ${be} still on for ${whoWords(counts.stillOn, counts.leaving)}${since ? ', at the last read, ' : ''}`;
}
/** What to do first. used: a row names someone here who still uses it; unnamed: some have no line here, so only the register can say. */
export function stillOnText(service: Service, { counts, since, stillOn }: TurningOff): string {
  const one = counts.stillOn === 1, it = one ? 'it' : 'them', unnamed = counts.stillOn > stillOn.length, used = stillOn.some(row => row.users.length);
  if (since) return `The workspace can’t read this ${NAME[service]} account now. Check ${it} there first.`;
  return `Turn ${it} off in ${NAME[service]} first${unnamed ? ', unless the Accounts register says someone here still uses it' : used ? ', unless a line below says someone here still uses it' : ''}. After this, the workspace can’t see that ${one ? 'it is' : 'they are'} on.`;
}
/** One account still on: whose it was, then what else to know before turning it off. */
export function rowWords(row: Row, year = new Date().getFullYear()): { value: string; who: string; lines: string[] } {
  const users = row.users.length ? `${list(row.users)} still ${row.users.length === 1 ? 'uses' : 'use'}` : '', theirs = row.people[0] ? whose(first(row.people[0].name)) : 'Their';
  const why = row.why === 'REMOVAL' || row.why === 'EARLY' ? 'IT’s finished removal lists it' : row.why === 'CONFIRMED' ? 'IT confirmed it off' : row.why === 'CLOSED' ? 'Its record is closed' : '';
  return { value: showAccount(row), who: list(row.people.map(person => `${person.name}${person.leftOn ? `, left ${day(person.leftOn, year)}` : ''}`)), lines: [
    row.ownUser ? `${theirs} own RingCentral user is on, without this number. Disable that user, not the one with this number.${users ? ` ${users} the number.` : ''}` : users ? `${users} it, so don’t turn it off.` : '',
    ...row.signsIn.map(seat => `${seat.name} signs in to ${seat.board} with it. Move that sign-in first.`),
    row.known ? 'Marked as known.' : '',
    row.after === 'OFF' ? why && `${why}, so after this the register shows it as ${row.why === 'EARLY' ? 'Turned off by IT' : 'Off'}.` : row.after === 'FIX' ? 'After this it is under Records to correct on the register.' : row.after === 'GONE' ? 'After this the register no longer lists it.' : row.after === 'KEPT' ? 'After this the register no longer asks about it.' : '',
  ].filter(Boolean) };
}
/** How many the read has as off, and where every one of them goes. dated: the read's day comes after the first sentence. */
export function restWords(service: Service, { counts, since }: TurningOff, removed: boolean): string[] {
  const { stillOn, off, someoneElse, byHand, untilRead } = counts, all = stillOn + off + someoneElse, more = stillOn > 0, lines: string[] = [];
  const group = (count: number, extra: boolean) => extra ? `${count} more` : `${count} ${count === 1 ? 'account of someone' : 'accounts of people'} who left`;
  if (off) lines.push(`${group(off, more)} ${off === 1 ? 'was' : 'were'} off at ${since && more ? 'that' : 'the last'} read.${removed ? '' : ` Without the checks, the workspace can’t be sure ${off === 1 ? 'it stays' : 'they stay'} off.`}`);
  if (someoneElse) lines.push(`${group(someoneElse, more || off > 0)} ${someoneElse === 1 ? 'is' : 'are'} someone else’s now, by ${since ? 'that' : 'the last'} read.`);
  if (byHand) {
    const who = all === 1 ? 'It goes' : byHand === all ? all === 2 ? 'Both go' : `All ${byHand} go` : byHand === off + someoneElse ? byHand === 1 ? 'That one goes' : 'They go' : `${byHand} of these ${all} accounts ${byHand === 1 ? 'goes' : 'go'}`;
    lines.push(`${who} to Check by hand on the Accounts register until ${!removed && untilRead === byHand ? 'the checks are on again' : `IT confirms ${byHand === 1 ? 'it' : 'each one'}${removed ? '' : ', or until the checks are on again'}`}.`);
  }
  if (lines.length && !removed) lines.push(`Nothing changes in ${NAME[service]}.`);
  return lines;
}
/** What a screen reader hears once Remove has its answer: the same as the window shows, never that an old read's account is on now. */
export function heardWords(service: Service, answer: TurningOff): string {
  if (answer.counts.stillOn) return stillOnTitle(answer).replace(/, $/, '.');
  return restWords(service, answer, true).join(' ') || 'This moves no account of someone who left to Check by hand.';
}
/** What else stops with an MC's Google checks: only what is on now. */
export function partsWords(parts: { actions: boolean; signIn: boolean }, mcName: string | null, removed = false): string | null {
  if (removed) return parts.signIn && parts.actions ? 'Its staff can’t sign in with Google any more, and one-click actions stop.' : parts.signIn ? 'Its staff can’t sign in with Google any more.' : parts.actions ? 'One-click actions stop.' : null;
  const what = [parts.actions && 'One-click actions', parts.signIn && 'Sign in with Google'].filter((item): item is string => !!item);
  if (!what.length) return null;
  return `${what.join(' and ')}${mcName ? ` for ${mcName}` : ''} ${what.length > 1 || parts.actions ? 'turn' : 'turns'} off too${parts.signIn ? ': its staff then sign in with their password' : ''}.`;
}
