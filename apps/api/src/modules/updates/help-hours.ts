import { addBusinessDays, isBusinessDay } from '../it/due';

/** Section 69: IT's hours for help requests, Monday to Friday, 8 AM to 6 PM US Eastern, skipping US federal holidays. */
export const OPEN_HOUR = 8, CLOSE_HOUR = 18;
const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** The US Eastern day (YYYY-MM-DD) and hour of a moment. */
export function eastern(at: Date) {
  const get = (type: string) => parts.formatToParts(at).find(part => part.type === type)?.value ?? '00';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')), minute: Number(get('minute')) };
}
/** Whether IT is working at this moment. */
export function inBusinessHours(at: Date) {
  const { day, hour } = eastern(at);
  return isBusinessDay(day) && hour >= OPEN_HOUR && hour < CLOSE_HOUR;
}
const HOUR = 60 * 60_000, OPEN = OPEN_HOUR * HOUR, CLOSE = CLOSE_HOUR * HOUR;
/** The Eastern day and the time since its midnight on the clock (hours and minutes from the formatter, seconds from the moment). */
const clockOf = (at: number) => { const e = eastern(new Date(at)); return { day: e.day, clock: (e.hour * 60 + e.minute) * 60_000 + (at % 60_000) }; };
/** The moment itself while IT is working, else the next opening (8:00 Eastern on a business day), exactly. */
function nextOpening(at: number): number {
  for (;;) {
    const { day, clock } = clockOf(at);
    if (isBusinessDay(day) && clock >= OPEN && clock < CLOSE) return at;
    at += isBusinessDay(day) && clock < OPEN ? OPEN - clock : 24 * HOUR - clock + OPEN;
    // A night when the clocks change is an hour longer or shorter: land on 8:00 itself.
    at += OPEN - clockOf(at).clock;
  }
}
/**
 * When a request asked at start is due: the given number of IT's working hours later. Counted a working day at a time, so a
 * weekend or a night costs a few steps, and a time that crosses 6 PM carries on from 8:00 exactly.
 */
export function addBusinessHours(start: Date, hours: number): Date {
  let left = hours * HOUR, at = nextOpening(start.getTime());
  for (;;) {
    const span = CLOSE - clockOf(at).clock;
    if (left <= span) return new Date(at + left);
    left -= span;
    at = nextOpening(at + span);
  }
}
/** Whether a ticket waiting for its asker since then has waited the given number of whole business days (US Eastern). */
export function businessDaysPassed(since: Date, days: number, now = new Date()) {
  return eastern(now).day >= addBusinessDays(eastern(since).day, days);
}
/** Section 73: IT's working hours between two moments (for Reports' median time to IT's first answer). */
export function businessHoursBetween(start: Date, end: Date): number {
  let total = 0, at = nextOpening(start.getTime());
  const stop = end.getTime();
  while (at < stop) {
    const span = CLOSE - clockOf(at).clock;
    total += Math.min(at + span, stop) - at;
    at = nextOpening(at + span);
  }
  return total / HOUR;
}
