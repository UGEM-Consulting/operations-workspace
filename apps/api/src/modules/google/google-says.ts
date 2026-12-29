import { lastRead, type LastRead, type LeftHolder, type WorkingHere } from '../it/last-read';

interface GoogleRead {
  /** The Google user with the email, as its address or an alias; null: none has it. */
  user: { primaryEmail: string; suspended: boolean; archived: boolean } | null;
  /** When the read of it began; null: its domain isn't read, or hasn't been yet. */
  readAt: Date | null;
}
/**
 * Section 99: what the last read of Google says of a company email nobody here holds (lastRead). now: the address that proves it is
 * someone else's: itself, when it is an active staff sign-in, or the account's main address, when someone working here has it. An
 * alias of any other account is still the leaver's own, renamed.
 */
export function googleSays(email: string, holders: LeftHolder[], { user, readAt }: GoogleRead, here: WorkingHere): { says: LastRead; now: string | null } {
  const main = user && user.primaryEmail !== email ? user.primaryEmail : null;
  const now = here.staff(email) ? email : main && (here.staff(main) || here.holds(main)) ? main : null;
  return { says: lastRead(holders, { readAt, on: !!user && !user.suspended && !user.archived, someoneElse: now !== null }), now };
}
