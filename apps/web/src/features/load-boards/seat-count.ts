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
/** A change to the number; known is false for one saved before section 86, which kept no numbers. */
export interface SeatCountChange { id: string; at: string; by: string | null; known: boolean; from: number | null; to: number | null }
export const seatChangeWords = (change: Pick<SeatCountChange, 'known' | 'from' | 'to'>) => !change.known ? 'Number of seats changed'
  : change.to === null ? 'Number of seats cleared' : change.from === null ? `Seats set to ${change.to}` : `Seats ${change.from} → ${change.to}`;
