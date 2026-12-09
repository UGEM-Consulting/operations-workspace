/**
 * Section 62: the Reports period, in US Eastern days. A preset runs from the start of this month, quarter or year to today and
 * is compared with the same days of the period before; custom dates are compared with the days just before them, the same
 * dates a year earlier, or nothing. Everything lives in the address, so a link opens on the same dates.
 */
export type Preset = 'month' | 'quarter' | 'year' | 'custom';
export type CompareWith = 'before' | 'year' | 'none';
export interface Period { preset: Preset; from: string; to: string; compareFrom: string | null; compareTo: string | null; compare: CompareWith }

const easternFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
export const easternToday = (now = new Date()) => easternFormat.format(now);
const DAY = /^\d{4}-\d{2}-\d{2}$/, LONGEST_DAYS = 3 * 366 + 1;
// A real day only: Feb 31 doesn't come back as itself, so it falls back to This quarter.
const valid = (value: unknown): value is string => typeof value === 'string' && DAY.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
export function addDays(day: string, days: number) {
 const at = new Date(`${day}T12:00:00Z`); at.setUTCDate(at.getUTCDate() + days);
 return at.toISOString().slice(0, 10);
}
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
/** The same day some months earlier, kept inside that month (May 31 three months back is Feb 28). */
function monthsBack(day: string, months: number) {
 const [y, m, d] = day.split('-').map(Number), total = y * 12 + (m - 1) - months, year = Math.floor(total / 12), month = total % 12;
 const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
 return `${year}-${String(month + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
function presetRange(preset: Exclude<Preset, 'custom'>, today: string): [string, string, string, string] {
 const [y, m] = today.split('-').map(Number);
 if (preset === 'year') return [`${y}-01-01`, today, `${y - 1}-01-01`, monthsBack(today, 12)];
 const startMonth = preset === 'month' ? m : Math.floor((m - 1) / 3) * 3 + 1, back = preset === 'month' ? 1 : 3;
 const from = `${y}-${String(startMonth).padStart(2, '0')}-01`;
 return [from, today, monthsBack(from, back), monthsBack(today, back)];
}

/** The period a Reports address asks for; anything unreadable falls back to This quarter (the user's decision, Dec 9, 2026). */
export function readPeriod(query: Record<string, string | string[] | undefined>, today = easternToday()): Period {
 const get = (key: string) => typeof query[key] === 'string' ? query[key] as string : undefined;
 const compare: CompareWith = get('compare') === 'year' ? 'year' : get('compare') === 'none' ? 'none' : 'before';
 const from = get('from'), to = get('to');
 // Custom dates the API takes: from 2020, never after today, up to 3 years; anything else opens This quarter.
 if (get('period') === 'custom' && valid(from) && valid(to) && from <= to && from >= '2020-01-01' && from <= today && daysBetween(from, to > today ? today : to) + 1 <= LONGEST_DAYS) {
  const end = to > today ? today : to, length = daysBetween(from, end) + 1;
  const [compareFrom, compareTo] = compare === 'none' ? [null, null] : compare === 'year' ? [monthsBack(from, 12), monthsBack(end, 12)] : [addDays(from, -length), addDays(from, -1)];
  // Comparisons reach back to 2017 at most; one that would start earlier is left out, so the report still loads.
  if (compareFrom && compareFrom < '2017-01-01') return { preset: 'custom', from, to: end, compareFrom: null, compareTo: null, compare: 'none' };
  return { preset: 'custom', from, to: end, compareFrom, compareTo, compare };
 }
 const preset = (['month', 'quarter', 'year'] as const).find(key => key === get('period')) ?? 'quarter';
 const [start, end, compareFrom, compareTo] = presetRange(preset, today);
 return { preset, from: start, to: end, compareFrom, compareTo, compare: 'before' };
}
/** The query the API takes for a period. */
export const periodQuery = (p: Period) => `from=${p.from}&to=${p.to}${p.compareFrom && p.compareTo ? `&compareFrom=${p.compareFrom}&compareTo=${p.compareTo}` : ''}`;
/** The address of a tab with a period. */
export function reportsHref(tab: string, p: Pick<Period, 'preset' | 'from' | 'to' | 'compare'>) {
 const params = new URLSearchParams({ tab });
 if (p.preset !== 'quarter') params.set('period', p.preset);
 if (p.preset === 'custom') { params.set('from', p.from); params.set('to', p.to); if (p.compare !== 'before') params.set('compare', p.compare); }
 return `/reports?${params}`;
}
const monthName = (day: string, year: boolean) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
/** "Oct 1 – Dec 8, 2026"; the year once when both days share it. */
export function rangeLabel(from: string, to: string) {
 return from.slice(0, 4) === to.slice(0, 4) ? `${monthName(from, false)} – ${monthName(to, true)}` : `${monthName(from, true)} – ${monthName(to, true)}`;
}
/** What the comparison is, in words, for the period bar. */
export function compareWords(p: Period) {
 if (p.preset === 'custom') return p.compare === 'year' ? 'the same dates a year earlier' : p.compare === 'none' ? null : `the ${daysBetween(p.from, p.to) + 1} days before`;
 return p.preset === 'year' ? 'the same days a year before' : p.preset === 'month' ? 'the same days of the month before' : 'the same days of the quarter before';
}
/** The label of a week or month in a chart. */
export function bucketLabel(key: string, unit: 'week' | 'month', from?: string) {
 // The first week or month starts on the period's first day, not before it.
 const at = new Date(`${from && key < from ? from : key}T12:00:00Z`);
 return unit === 'month' ? at.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) : at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
