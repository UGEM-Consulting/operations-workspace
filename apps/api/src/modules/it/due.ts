/**
 * When IT work is due (section 67, decided Dec 9, 2026). One rule for IT tasks, Needs you and Reports › IT:
 * - a removal: the day a manager asked to remove access now, else the last day (dueOn);
 * - leave: the first day away to suspend, the day back to restore (dueOn);
 * - neither before the day IT was asked: a last day recorded after it passed is due the day it reaches IT (datedDueSql);
 * - a setup: 3 business days after it was asked for (the approval); company account requests 3; team lead sign-ins 1;
 *   load board seats 2 (from when the request reached IT).
 * Business days are Monday to Friday, skipping US federal holidays (observed). Days are US Eastern calendar days.
 * Overdue from the day after the due day.
 */
export const BUSINESS_DAYS = { SETUP: 3, CLOSE_ACCOUNT: 3, MOVE_ACCOUNTS: 3, SIGN_IN: 1, SEAT: 2 } as const;

const iso = (date: Date) => date.toISOString().slice(0, 10);
const utc = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day));
/** The nth given weekday (0 Sunday) of a month; n = -1 for the last. */
function nthWeekday(year: number, month: number, weekday: number, n: number) {
  if (n > 0) { const first = utc(year, month, 1); return utc(year, month, 1 + ((weekday - first.getUTCDay() + 7) % 7) + (n - 1) * 7); }
  const last = utc(year, month + 1, 0); return utc(year, month, last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7));
}
/** A fixed-date holiday on a weekend is observed on the Friday before or the Monday after. */
function observed(date: Date) {
  const day = date.getUTCDay();
  return day === 6 ? utc(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - 1) : day === 0 ? utc(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1) : date;
}
/** The eleven US federal holidays of a year, as observed (YYYY-MM-DD). */
export function usFederalHolidays(year: number): string[] {
  return [observed(utc(year, 0, 1)), nthWeekday(year, 0, 1, 3), nthWeekday(year, 1, 1, 3), nthWeekday(year, 4, 1, -1), observed(utc(year, 5, 19)),
    observed(utc(year, 6, 4)), nthWeekday(year, 8, 1, 1), nthWeekday(year, 9, 1, 2), observed(utc(year, 10, 11)), nthWeekday(year, 10, 4, 4), observed(utc(year, 11, 25))].map(iso);
}
/** Holidays around a day, for SQL that counts business days (passed as a parameter). */
export function holidaysAround(day: string): string[] {
  const year = Number(day.slice(0, 4));
  return [year - 1, year, year + 1].flatMap(usFederalHolidays);
}
export const isBusinessDay = (day: string) => {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay(), year = Number(day.slice(0, 4));
  // Next year's list too: New Year's Day on a Saturday is observed on Friday Dec 31 of this year (as holidaysAround gives SQL).
  return weekday !== 0 && weekday !== 6 && !usFederalHolidays(year).includes(day) && !usFederalHolidays(year + 1).includes(day);
};
/** The business day n business days after a day (a day itself never counts). */
export function addBusinessDays(day: string, n: number): string {
  let date = new Date(`${day}T12:00:00Z`), left = n;
  while (left > 0) { date = new Date(date.getTime() + 86_400_000); if (isBusinessDay(iso(date))) left -= 1; }
  return iso(date);
}
/**
 * The same rule in SQL, for lists that sort and count by it: the Eastern day of `start` plus n business days, skipping the
 * holidays given as a text[] parameter (holidaysAround).
 */
export const businessDaySql = (start: string, n: string, holidays: string) => `(SELECT d::date FROM generate_series((${start} AT TIME ZONE 'America/New_York')::date + 1, (${start} AT TIME ZONE 'America/New_York')::date + 30, interval '1 day') d
  WHERE extract(isodow FROM d) < 6 AND d::date::text <> ALL(${holidays}) ORDER BY d OFFSET (${n}) - 1 LIMIT 1)`;
/**
 * The day a removal had to be done by (Reports › IT uses the same): the remove-now day, else the last day, but never before the
 * US Eastern day IT was asked (createdAt). A leaving recorded after the last day reaches IT due that day, not already overdue.
 * datedDueSql is its SQL twin (remove now sets dueOn to that day): change both together.
 */
export const removalDueDay = (row: { dueOn: string; removeNowAt: Date | null; createdAt: Date }, easternDay: (at: Date) => string) => {
  const day = row.removeNowAt ? easternDay(row.removeNowAt) : row.dueOn, asked = easternDay(row.createdAt);
  return day > asked ? day : asked;
};
/** The same in SQL for removals and leave (a "dueOn" day and the "createdAt" IT was asked), with an optional table alias. */
export const datedDueSql = (alias = '') => `GREATEST(${alias}"dueOn"::date, (${alias}"createdAt" AT TIME ZONE 'America/New_York')::date)`;
