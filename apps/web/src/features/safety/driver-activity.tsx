'use client';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { Timeline } from '@/components/ui/timeline';
import type { DriverEventRow } from './types';

const PAGE = 50;
// Someone opening or downloading a file: shown only with Show who opened files, as a dispatcher's History does. A full SSN
// view isn't a file view and always shows.
const VIEWS = new Set(['DOCUMENT_VIEWED', 'MVR_VIEWED', 'PSP_VIEWED', 'OWNER_DOCUMENT_VIEWED', 'CONSENT_VIEWED', 'NOTICE_LETTER_DOWNLOADED']);
const month = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'America/New_York' });

/** The driver's Activity tab (SafetyDriverActivityScreen): grouped by month in US Eastern time, 50 at a time with Show older. */
export function DriverActivity({ activity, title, meta }: { activity: DriverEventRow[]; title: (row: DriverEventRow) => string; meta: (row: DriverEventRow) => ReactNode }) {
  const [shown, setShown] = useState(PAGE), [views, setViews] = useState(false);
  const rows = activity.filter(row => views || !VIEWS.has(row.event));
  const months: { label: string; rows: DriverEventRow[] }[] = [];
  for (const row of rows.slice(0, shown)) {
    const label = month.format(new Date(row.createdAt));
    if (months.at(-1)?.label !== label) months.push({ label, rows: [] });
    months.at(-1)!.rows.push(row);
  }
  const hiddenViews = activity.length - activity.filter(row => !VIEWS.has(row.event)).length;
  return <Card>
    <CardHeader title="Activity" description="What changed and who did it." />
    <CardBody className="space-y-5">
      {hiddenViews > 0 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={views} onChange={event => setViews(event.target.checked)} />
        Show who opened files ({hiddenViews})</label>}
      {months.length ? months.map(group => <section key={group.label} className="space-y-3"><h3 className="text-sm font-medium text-muted-foreground">{group.label}</h3>
        <Timeline items={group.rows.map(row => ({ id: row.id, title: title(row), meta: meta(row), tone: row.event === 'WITHDRAWN' ? 'neutral' : row.event === 'CREATED' ? 'info' : undefined }))} /></section>)
        : <EmptyState compact title="Nothing yet" />}
      {rows.length > shown && <div className="space-y-1"><Button variant="outline" onClick={() => setShown(count => count + PAGE)}>Show older ({rows.length - shown})</Button>
        <p className="text-[13px] text-muted-foreground">Showing {shown} of {rows.length}.</p></div>}
    </CardBody>
  </Card>;
}
