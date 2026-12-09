/**
 * Section 62: periods for Reports. A period is a range of US Eastern days, both included; its end is the start of the day
 * after its last day. A chart over time splits it into weeks (up to 93 days, a quarter) or months.
 */
export interface Range { from: string; to: string; start: Date; end: Date }
export interface Bucket { key: string; from: string; to: string; end: Date }

const TZ = 'America/New_York';
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** The US Eastern day of an instant, YYYY-MM-DD. */
export const easternDay = (at: Date) => dayFormat.format(at);
/** Midnight at the start of a US Eastern day (EST or EDT, whichever applies that night). */
export function easternStart(day: string): Date {
 const base = Date.parse(`${day}T00:00:00Z`);
 for (const hours of [5, 4]) {
  const at = new Date(base + hours * 3_600_000);
  if (easternDay(at) === day && timeFormat.format(at) === '00:00') return at;
 }
 return new Date(base + 5 * 3_600_000);
}
export function addDays(day: string, days: number) {
 const at = new Date(`${day}T12:00:00Z`); at.setUTCDate(at.getUTCDate() + days);
 return at.toISOString().slice(0, 10);
}
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
export const range = (from: string, to: string): Range => ({ from, to, start: easternStart(from), end: easternStart(addDays(to, 1)) });
export const inRange = (at: Date | null | undefined, r: Range) => !!at && at >= r.start && at < r.end;
export const dayInRange = (day: string | null | undefined, r: Range) => !!day && day >= r.from && day <= r.to;

/** Weeks (Monday first) for a period up to 93 days (a quarter), else months; the first and last are cut to the period. */
export function buckets(r: Range): { unit: 'week' | 'month'; list: Bucket[] } {
 const unit = daysBetween(r.from, r.to) + 1 > 93 ? 'month' : 'week';
 const list: Bucket[] = [];
 let start = r.from;
 while (start <= r.to) {
  const key = bucketKey(start, unit);
  const next = unit === 'month' ? nextMonth(key) : addDays(key, 7);
  const to = addDays(next, -1) < r.to ? addDays(next, -1) : r.to;
  list.push({ key, from: start, to, end: easternStart(addDays(to, 1)) });
  start = next;
 }
 return { unit, list };
}
/** The week (its Monday) or month (its first day) a day falls in. */
export function bucketKey(day: string, unit: 'week' | 'month') {
 if (unit === 'month') return `${day.slice(0, 7)}-01`;
 const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
 return addDays(day, -((weekday + 6) % 7));
}
function nextMonth(first: string) {
 const [year, month] = first.split('-').map(Number);
 return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
}

/** The middle value, to one decimal; null when there is nothing to measure. */
export function median(values: number[]): number | null {
 const sorted = values.filter(value => Number.isFinite(value)).sort((a, b) => a - b);
 if (!sorted.length) return null;
 const middle = Math.floor(sorted.length / 2);
 const value = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
 return Math.round(value * 10) / 10;
}
export const daysFrom = (from: Date, to: Date) => (to.getTime() - from.getTime()) / 86_400_000;
/** A share as a percentage to one decimal; null with nothing to divide by. */
export const share = (part: number, whole: number) => whole ? Math.round(part / whole * 1000) / 10 : null;
/** Rates show only from 10 people (the user's decision, Dec 9, 2026). */
export const RATE_MINIMUM = 10;
export interface Pair<T = number | null> { value: T; previous: T | null }
export const pair = <T>(value: T, previous: T | null | undefined): Pair<T> => ({ value, previous: previous === undefined ? null : previous });
/** Two US Eastern days as Reports send them ("2026-10-01..2026-12-31"), both included. */
export const DAY_RANGE = /^(19|20)\d{2}-\d{2}-\d{2}\.\.(19|20)\d{2}-\d{2}-\d{2}$/;
