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
