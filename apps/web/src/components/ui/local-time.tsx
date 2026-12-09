'use client';
import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};
const formats = {
  datetime: { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' },
  date: { year: 'numeric', month: 'short', day: 'numeric' },
  /** A short day without the year, as in “left Dec 8”, for dates that are recent by their nature. */
  day: { month: 'short', day: 'numeric' },
  time: { hour: 'numeric', minute: '2-digit' },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

/**
 * A timestamp in the viewer's own time zone. The server and first client render show a stable UTC value, then the
 * browser's locale and zone replace it after mount, so server-rendered pages never show the server's zone or mismatch.
 */
export function LocalTime({ iso, format = 'datetime', fallback = '—', className }: { iso: string | null | undefined; format?: keyof typeof formats; fallback?: string; className?: string }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return <span className={className}>{fallback}</span>;
  const options: Intl.DateTimeFormatOptions = mounted ? formats[format] : { ...formats[format], timeZone: 'UTC', ...(format === 'date' || format === 'day' ? {} : { timeZoneName: 'short' }) };
  // A short day shows its year once it isn't this year ("left Dec 8, 2026" read in February).
  const withYear = format === 'day' && date.getFullYear() !== new Date().getFullYear() ? { ...options, year: 'numeric' as const } : options;
  const text = new Intl.DateTimeFormat(mounted ? undefined : 'en-US', withYear).format(date);
  const full = mounted && (format === 'date' || format === 'day') ? new Intl.DateTimeFormat(undefined, formats.datetime).format(date) : undefined;
  return <time dateTime={date.toISOString()} title={full} className={className}>{text}</time>;
}
