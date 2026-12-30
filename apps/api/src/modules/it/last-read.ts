/**
 * Section 99: what the last read of Google or RingCentral says of an account nobody here holds. The one rule for Compared with Google
 * (googleSays), Compared with RingCentral (ringCentralSays) and, from slice 2, the Accounts register; each service says only whether
 * the account is on, and whether it is someone else's now.
 * ON: it can still be used. ANSWERED: on, but IT answered for it after that read (confirmed off, a removal finished, or closed at
 * another company), so nothing is flagged until the next one. OFF. SOMEONE_ELSE: theirs who work here now. NOT_CHECKED: no read says.
 */
export type LastRead = 'ON' | 'ANSWERED' | 'OFF' | 'SOMEONE_ELSE' | 'NOT_CHECKED';
/** A leaver as the register names them on an account (AccountsRegisterService.register). open: nobody has closed or answered for it. */
export interface LeftHolder { status: string; open: boolean; leftWhen: Date | null; answeredAt: Date | null; setupAt: Date | null }

export const latest = (times: (Date | null | undefined)[]): Date | null => times.reduce<Date | null>((last, time) => time && (!last || time > last) ? time : last, null);
/** Whether IT answered for every leaver who held it, the last time after this read. */
export function answeredSince(holders: LeftHolder[], readAt: Date | null): boolean {
  const left = holders.filter(holder => holder.status === 'LEFT'), last = latest(left.map(holder => holder.answeredAt));
  return !!readAt && left.length > 0 && left.every(holder => !holder.open) && !!last && last > readAt;
}
/** readAt: when the read of it began; null: no read covers it. On counts from any read. Whatever clears it needs one from after they last left, and after the last finished setup that lists it. */
export function lastRead(holders: LeftHolder[], { readAt, on, someoneElse }: { readAt: Date | null; on: boolean; someoneElse: boolean }): LastRead {
  if (!readAt) return 'NOT_CHECKED';
  if (on && !someoneElse) return answeredSince(holders, readAt) ? 'ANSWERED' : 'ON';
  const since = latest(holders.filter(holder => holder.status === 'LEFT').flatMap(holder => [holder.leftWhen, holder.setupAt]));
  return since && readAt <= since ? 'NOT_CHECKED' : someoneElse ? 'SOMEONE_ELSE' : 'OFF';
}
/** Who works here now, by email: an active staff sign-in, or the company email someone here holds. */
export interface WorkingHere { staff: (email: string) => boolean; holds: (email: string) => boolean }
/** Slice 2: what one service's last read says of a leaver's account, for its row on the Accounts register. */
export interface Said {
  says: LastRead;
  /** The account there. NO_USER: RingCentral has the number, on no user. */
  state: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED' | 'ENABLED' | 'NOT_ACTIVATED' | 'UNKNOWN' | 'DISABLED' | 'NO_USER' | 'NOT_FOUND';
  readAt: Date;
  /** Whose Google or RingCentral it is (null: the main company's), and its account on the compare page. */
  mcName: string | null; account: string;
  /** Google: the account's own address, when this is another one of it, and the day of its last sign-in. */
  main?: string | null; signedIn?: string | null;
  /** RingCentral: the number is off, moved or gone, and their own user is on. */
  ownUser?: { extension: string | null };
  /** Someone else's now: who, by what the workspace has. SIGN_IN: their staff sign-in; ALIAS: another address of their Google account; USER: on their RingCentral user. */
  now?: { name: string; by: 'SIGN_IN' | 'ALIAS' | 'USER' };
  /** The compare page's row it comes from (RingCentral). */
  row?: string;
  /** Marked as known on the compare page; for a replaced one, kept on here (slice 9). */
  known?: { note: string; by: string | null; at: Date } | null;
  /** A replaced one that is on: what Keep it on is for (keptIn). */
  keep?: string;
}
/** Why no read covers an account. TEST_USERS: only its test users are read, so a missing one proves nothing. */
/** NOT_AGAIN: its copy has ended, and nothing was read since. */
export interface Unread { why: 'NO_ACCOUNT' | 'CHECKS_OFF' | 'NOT_READ' | 'NOT_AGAIN' | 'TEST_USERS'; mcName: string | null }
/** One Google or RingCentral account's last good read. on: its checks. failing: it can't be read since. */
export interface ServiceRead { mcName: string | null; on: boolean; goodAt: Date | null; failing: boolean }
/** Slice 5: an account Google or RingCentral has and nobody in the workspace does, a row of the compare page (Not in the workspace). former: whose sign-in here is turned off; moved: who it was closed for when they moved. Never the name the service has. */
export interface Outside { value: string; state: Said['state']; account: string; known: boolean; former: string | null; moved: string | null }
/** By keyOf: an email in lower case, a number's digits. seenOn: on when a copy that has ended last saw it, and nobody has answered for it since. */
export interface ServiceSays { outside: Outside[]; /** The MC of an account of the compare page; null: the main company's. */ mcOf: (account: string | null) => { id: string; name: string } | null;
  /** RingCentral: the MCs whose account has each number. */ companies?: Map<string, { id: string; name: string }[]>;
  said: Map<string, Said>; reads: ServiceRead[]; unread: (key: string) => Unread; seenOn: Set<string>;
  /** RingCentral: those of seenOn whose number wasn't on it: only the leaver's own user was. */
  ownSeen?: Set<string>;
  /** RingCentral: every leaver's user that is on, as the compare page lists it. key: the number's; the register gives one a row of its own when it has none. ended: only a copy that has ended saw it on, and why nothing is read now. */
  extra?: { id: string; key: string; number: string; extension: string | null; memberId: string; name: string; leftOn: string | null; ended: Unread | null; state: Said['state']; readAt: Date; known: Said['known'] & {} | null; account: string; ownUser: boolean }[] }
/** Of two accounts that have it: still on in either is on, and an "off" one of them can't prove isn't off. */
const ORDER: LastRead[] = ['ON', 'ANSWERED', 'NOT_CHECKED', 'SOMEONE_ELSE', 'OFF'];
export function putSaid(all: Map<string, Said>, key: string, said: Said) {
  const has = all.get(key);
  if (!has || ORDER.indexOf(said.says) < ORDER.indexOf(has.says)) all.set(key, said);
}
/** The register's states of an account a read is asked about. */
export const askedAbout = (state: string) => ['LEFT_OPEN', 'CLOSED', 'NO_OWNER'].includes(state);
/** A leaver's account nobody working here holds: what a read is asked about. */
export const leaversOnly = (account: { state: string; holders: { status: string }[] }) => askedAbout(account.state) && account.holders.length > 0 && account.holders.every(holder => holder.status === 'LEFT');
/**
 * Slice 8: an account of someone working here that they aren't meant to use now. TURNED_OFF: IT's finished removal lists it, before
 * their last day. REPLACED: they have another main one (main: its key). people: whose; lastDay: their open notice's.
 */
export interface Aside { why: 'TURNED_OFF' | 'REPLACED'; people: { memberId: string; name: string; main: string | null; lastDay: string | null }[] }
/** Whom a read of an account is judged by (lastRead); null: it is in use, so nothing is asked. A finished removal answers for one turned off early, as for a leaver's; nothing answers for a replaced one. */
export function askedOf<T extends LeftHolder>(account: { state: string; holders: T[]; aside?: Aside | null }): T[] | null {
  if (account.aside) return account.holders.map(holder => ({ ...holder, status: 'LEFT', open: account.aside!.why === 'REPLACED' }));
  return leaversOnly(account) ? account.holders : null;
}
/** Who works here now, as one account sees it: what its own people have doesn't make it someone else's. others: the working people who hold an email; own: whether an email is one of theirs. */
export const besides = (here: WorkingHere, aside: Aside | null | undefined, others: (email: string, people: Set<string>) => boolean, own: (email: string, people: Set<string>) => boolean): WorkingHere => {
  if (!aside) return here;
  const people = new Set(aside.people.map(person => person.memberId));
  return { staff: email => here.staff(email) && !own(email, people), holds: email => others(email, people) };
};
