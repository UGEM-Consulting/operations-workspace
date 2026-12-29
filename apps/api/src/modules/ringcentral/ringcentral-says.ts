import { lastRead, type LastRead, type LeftHolder, type WorkingHere } from '../it/last-read';
import type { RcLineState } from './ringcentral-read';

interface RcReadUser { state: RcLineState; email: string | null }
interface RcRead {
  /** Whether the account has the number, on a user or on none. */
  held: boolean; user: RcReadUser | null;
  /** When the read of it began; null: not read yet. */
  readAt: Date | null;
  /** The account is known to be theirs and every user was read (staging reads only its test users): only then is the number missing. */
  complete: boolean;
}
/** A user that can be used, or could be: also one not activated yet, and a status the workspace doesn't know. */
const usable = (user: RcReadUser | null) => !!user && user.state !== 'DISABLED';
/** Whose user an email is now: an active staff sign-in's, or someone's who works here. */
const whose = (email: string | null, here: WorkingHere): 'STAFF' | 'HERE' | null => !email ? null : here.staff(email) ? 'STAFF' : here.holds(email) ? 'HERE' : null;
/** Section 99: what the last read of one MC's RingCentral says of a number nobody here holds (lastRead). now: whose user has it, when they work here. */
export function ringCentralSays(holders: LeftHolder[], { held, user, readAt, complete }: RcRead, here: WorkingHere): { says: LastRead; now: 'STAFF' | 'HERE' | null } {
  const now = whose(user?.email ?? null, here);
  return { says: !held && !complete ? 'NOT_CHECKED' : lastRead(holders, { readAt, on: usable(user), someoneElse: now !== null }), now };
}
/** A leaver's own user that can still be used, whatever became of their number: its email is one recorded for them, and nobody's here now. */
export const ownUserOn = (user: RcReadUser, isTheirs: (email: string) => boolean, here: WorkingHere) => usable(user) && !!user.email && isTheirs(user.email) && !whose(user.email, here);
