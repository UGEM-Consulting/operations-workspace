// Words for a load board account's seats (section 86), shared by the Accounts register and the account's page in Lists so the
// two never word the same numbers differently. Pages say "seats", never "paid".
export interface SeatNumbers { used: number; seats: number | null }
export interface SeatState { label: string; tone: 'danger' | 'neutral' | 'info' }
/** Full, free or over, for an account with a number of seats. */
export function seatState({ used, seats }: { used: number; seats: number }): SeatState {
  const free = seats - used;
  return free < 0 ? { label: `Over by ${-free}`, tone: 'danger' } : free === 0 ? { label: 'Full', tone: 'neutral' } : { label: `${free} free`, tone: 'info' };
}
/** The one way the numbers are written in a sentence: "7 of 7 seats used · Full". */
export const seatWords = (numbers: { used: number; seats: number }) => `${numbers.used} of ${numbers.seats} seats used · ${seatState(numbers).label}`;
/** An account's seats as the API sends them to IT and administrators: its open sign-ins once per seat, in small letters. */
export interface SeatPool { billing: 'FIXED' | 'PER_SEAT'; seats: number | null; used: number; signIns: string[] }
/** What one save does to an account's seats: the numbers now, and one line. warn: no seat is free for it. */
export interface SeatLine { account: string; numbers: string; text: string; warn: boolean }
/**
 * The one line for adding or ending a seat (section 86, slice 2). A seat is one sign-in: adding one already in use takes none, and
 * ending one someone else still uses there frees none. Nothing when the API sent no pool (an older one, or an account not recorded).
 */
export function seatLine(account: string, pool: SeatPool | null | undefined, change: 'ADD' | 'END', signIn: string): SeatLine | null {
  if (!pool) return null;
  const { seats, used } = pool, email = signIn.trim().toLowerCase(), open = pool.signIns.filter(item => item === email).length, perSeat = pool.billing === 'PER_SEAT';
  const line = (text: string, warn = false): SeatLine => ({ account, text, warn, numbers: perSeat ? `${used} used · billed per seat` : seats === null ? 'Number of seats not recorded' : seatWords({ used, seats }) });
  if (change === 'END' && !open) return null;
  if (change === 'ADD' ? open > 0 : open > 1) return line(`${change === 'ADD' ? `${email} already has a seat on ${account}` : `Another open seat on ${account} uses ${email}`}. The number of seats used stays the same.`);
  if (perSeat) return line(`Truckstop bills per seat: ask Truckstop to ${change === 'ADD' ? 'add' : 'remove'} this user.`);
  if (seats === null) return line('Record the number of seats from the invoice in the Accounts register to see free seats here.');
  if (change === 'ADD') {
    const free = seats - used;
    return free <= 0 ? line('No free seat. In DAT, remove another user first and record that seat as ended. If the company has more seats now, change the number with Edit in the Accounts register.', true)
      : line(free === 1 ? 'Uses the last free seat.' : `Uses 1 of the ${free} free seats.`);
  }
  const after = used - 1, { label } = seatState({ used: after, seats });
  return line(`Frees a seat: ${account} will ${after > seats ? 'still be' : after === seats ? 'be' : 'have'} ${label}.`);
}
/** What doing a seat request does to the seats: the seat it ends, then the one it adds. Someone who left can't get one, so only ending theirs counts. */
export function requestSeatLines({ kind, account, seatAccount, signInEmail, seatSignIn }: { kind: string; account: string | null; seatAccount: string | null; signInEmail: string | null; seatSignIn: string | null },
  pools: { from?: SeatPool | null; to?: SeatPool | null } | null | undefined, left: boolean): SeatLine[] {
  const ends = kind !== 'ADD' && !(left && kind === 'MOVE'), adds = kind !== 'END' && !left;
  return [ends ? seatLine(seatAccount ?? '', pools?.from, 'END', seatSignIn ?? '') : null, adds ? seatLine(account ?? '', pools?.to, 'ADD', signInEmail ?? seatSignIn ?? '') : null].filter(line => line !== null);
}
/** A change to the number; known is false for one saved before section 86, which kept no numbers. */
export interface SeatCountChange { id: string; at: string; by: string | null; known: boolean; from: number | null; to: number | null }
export const seatChangeWords = (change: Pick<SeatCountChange, 'known' | 'from' | 'to'>) => !change.known ? 'Number of seats changed'
  : change.to === null ? 'Number of seats cleared' : change.from === null ? `Seats set to ${change.to}` : `Seats ${change.from} → ${change.to}`;
