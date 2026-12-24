'use client';
import { useSyncExternalStore } from 'react';
import { pickedDay } from '@/lib/navigation';

const subscribe = () => () => {};
const formats = {
  datetime: { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' },
  date: { year: 'numeric', month: 'short', day: 'numeric' },
  /** A date in the next few weeks: without its year in this year (Dec 19), with it otherwise (Jan 8, 2027). */
  monthDay: { month: 'short', day: 'numeric' },
  time: { hour: 'numeric', minute: '2-digit' },
  /** A recent moment: its day and time, without this year (Dec 22, 10:14 AM). */
  dayTime: { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
  /** The same, but only the time when it is today. */
  when: { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

/**
 * A timestamp in the viewer's own time zone. The server and first client render show a stable UTC value, then the
 * browser's locale and zone replace it after mount, so server-rendered pages never show the server's zone or mismatch.
 * With format date, a picked day (pickedDay) shows as that date only.
 */
export function LocalTime({ iso, format = 'datetime', fallback = '—', className }: { iso: string | null | undefined; format?: keyof typeof formats; fallback?: string; className?: string }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return <span className={className}>{fallback}</span>;
  const day = (format === 'date' || format === 'monthDay') && pickedDay(date);
  // monthDay names the year when it isn't this one, so a link sent in late December says which January it runs to.
  const otherYear = mounted && !day ? date.getFullYear() !== new Date().getFullYear() : date.getUTCFullYear() !== new Date().getUTCFullYear();
  const now = new Date(), today = mounted ? date.toDateString() === now.toDateString() : date.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);
  const shown = format === 'monthDay' && otherYear ? 'date' : (format === 'dayTime' || format === 'when') && otherYear ? 'datetime' : format === 'when' && today ? 'time' : format;
  const options: Intl.DateTimeFormatOptions = mounted && !day ? formats[shown] : { ...formats[shown], timeZone: 'UTC', ...(format === 'date' || format === 'monthDay' ? {} : { timeZoneName: 'short' }) };
  const text = new Intl.DateTimeFormat(mounted ? undefined : 'en-US', options).format(date);
  const full = mounted && (format === 'date' || format === 'monthDay') && !day ? new Intl.DateTimeFormat(undefined, formats.datetime).format(date) : undefined;
  return <time dateTime={day ? date.toISOString().slice(0, 10) : date.toISOString()} title={full} className={className}>{text}</time>;
}
