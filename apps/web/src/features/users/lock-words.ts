import type { Line } from '../health/job-view.ts';

/** Section 92 slice 3: 10 or more wrong passwords for an account in 15 minutes. locked: 20, so every password is refused until they end. */
export interface WrongPasswords { count: number; since: string; until: string; locked: boolean }
export interface LockPerson { id: string; firstName: string; lastName: string; lockedUntil: string | null; passwords?: WrongPasswords | null }
/** codes: refused after 6 wrong codes. passwords: after 20 wrong passwords. many: 10 to 19, refused where they were typed. */
export type LockKind = 'codes' | 'passwords' | 'many';
/** One for each person, the most serious first. passwords: theirs, also beside a lock after wrong codes while they still count. */
export interface Lock { kind: LockKind; until: string; ended: boolean; passwords: WrongPasswords | null;
  /** Their lock after wrong codes ended first, while wrong passwords still count: the wrong codes stay the serious part. */ codesToo?: true }

/** The button's name: 10 to 19 wrong passwords lock nobody out everywhere, so there is nothing to unlock, only tries to clear. */
export const unlockLabel = (kind: LockKind) => kind === 'many' ? 'Clear wrong passwords' : 'Unlock';

const kindOf = (passwords: WrongPasswords): LockKind => passwords.locked ? 'passwords' : 'many';
/** Someone's lock at a moment. One that has ended stays, as ended, until the page is read again; now 0 is as the page was read. */
export function lockOf(person: LockPerson, now: number): Lock | null {
  const passwords = person.passwords ?? null, live = (until: string) => Date.parse(until) > now;
  const counting = passwords && live(passwords.until) ? passwords : null;
  if (person.lockedUntil && live(person.lockedUntil)) return { kind: 'codes', until: person.lockedUntil, ended: false, passwords: counting };
  if (counting) return { kind: kindOf(counting), until: counting.until, ended: false, passwords: counting, ...(person.lockedUntil ? { codesToo: true as const } : {}) };
  if (person.lockedUntil) return { kind: 'codes', until: person.lockedUntil, ended: true, passwords: null };
  return passwords && { kind: kindOf(passwords), until: passwords.until, ended: true, passwords };
}
/** The most serious first: the alerts' order and People's. */
export const LOCK_ORDER: LockKind[] = ['codes', 'passwords', 'many'];
/** Everyone with a lock or many wrong passwords, the most serious first. The order is the page's as it was read, so nothing moves when one ends. */
export const lockedPeople = <T extends LockPerson>(people: T[]) => people.filter(person => lockOf(person, 0))
  .sort((a, b) => LOCK_ORDER.indexOf(lockOf(a, 0)!.kind) - LOCK_ORDER.indexOf(lockOf(b, 0)!.kind));
/** When the next one ends, or null with none left to wait for. */
export function nextEnd(people: LockPerson[], now: number): number | null {
  const ends = people.flatMap(person => [person.lockedUntil, person.passwords?.until]).filter(until => !!until).map(until => Date.parse(until!)).filter(until => until > now);
  return ends.length ? Math.min(...ends) : null;
}
/** Needs you's rows on the administrators' home: the locks only, since 10 to 19 wrong passwords lock nobody out everywhere. */
export function lockRows(people: LockPerson[]): { key: string; title: string; detail: Line[] }[] {
  return lockedPeople(people).flatMap(person => {
    const lock = lockOf(person, 0)!, name = `${person.firstName} ${person.lastName}`;
    if (lock.kind === 'many') return [];
    // The morning plan knows only the first key, so a lock after wrong passwords is never in it.
    return [lock.kind === 'codes' ? { key: `lock-${person.id}`, title: `Locked out after wrong codes: ${name}`, detail: [{ text: 'Check with them now' }, { text: 'ends', iso: lock.until }] }
      : { key: `passwords-${person.id}`, title: `Locked out after wrong passwords: ${name}`, detail: [{ text: 'Nobody got in' }, { text: 'ends', iso: lock.until }] }];
  });
}
