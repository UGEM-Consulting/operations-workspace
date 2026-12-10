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
const STEP = 5 * 60_000;
/** When a request asked at start is due: the given number of IT's working hours later (counted in 5-minute steps). */
export function addBusinessHours(start: Date, hours: number): Date {
  let left = hours * 60 * 60_000, at = start.getTime();
  // Into the first working step, so a request asked at 7:58 counts from 8:00.
  if (!inBusinessHours(new Date(at))) {
    while (!inBusinessHours(new Date(at))) at += STEP;
    // Back to the opening minute itself (8:00, not 8:03): the steps from the asking time rarely land on it.
    const opened = eastern(new Date(at));
    if (opened.hour === OPEN_HOUR) at -= opened.minute * 60_000 + (at % 60_000);
  }
  while (left > 0) { if (inBusinessHours(new Date(at))) left -= STEP; at += STEP; }
  return new Date(at);
}
/** Whether a ticket waiting for its asker since then has waited the given number of whole business days (US Eastern). */
export function businessDaysPassed(since: Date, days: number, now = new Date()) {
  return eastern(now).day >= addBusinessDays(eastern(since).day, days);
}
