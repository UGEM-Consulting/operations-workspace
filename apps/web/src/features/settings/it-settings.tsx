'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/field';
import { Badge } from '@/components/ui/status-badge';
import { LocalTime } from '@/components/ui/local-time';
import { mutate } from '@/lib/client-api';
import type { ItCover, ItTargets } from '@/lib/api-schemas';
import { UnsavedMark, useSettingsPart } from './save-bar';

const TARGETS = [['setupDays', 'New hire setup', 'When no first day was recorded. With one, setup is due the day before.'], ['accountDays', 'Company account requests', 'Closing an account, or new accounts for a move.'],
  ['signInDays', 'Team lead sign-ins', 'Creating or turning off a sign-in.'], ['seatDays', 'Load board seats', 'From when IT was asked.']] as const;
type Key = (typeof TARGETS)[number][0];
const valid = (value: string) => /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= 15;

/**
 * Settings › IT work (sections 67 and 78): IT's due dates in business days (weekends and US federal holidays skipped), saved
 * with the page's save bar. Removals, leave, a rehire and a recorded first day have their own day and aren't changed here.
 */
export function ItTargetsCard({ targets }: { targets: ItTargets }) {
  const start = () => Object.fromEntries(TARGETS.map(([key]) => [key, String(targets[key])])) as Record<Key, string>;
  const [values, setValues] = useState(start);
  const changes = TARGETS.filter(([key]) => values[key] !== String(targets[key])).length;
  const firstBad = TARGETS.find(([key]) => !valid(values[key]));
  useSettingsPart({ label: 'Due dates for IT tasks', order: 10, changes, invalidId: firstBad ? `target-${firstBad[0]}` : null, discard: () => setValues(start()),
    save: () => mutate('settings/it-targets', 'PATCH', { version: targets.version, ...Object.fromEntries(TARGETS.map(([key]) => [key, Number(values[key])])) }).then(() => undefined) });
  return <Card>
    <CardHeader title={<>Due dates for IT tasks<UnsavedMark show={changes > 0} /></>} description="Business days from when the task is created. Weekends and US federal holidays don’t count. Removals and leave are due on their own day." />
    <CardBody className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">{TARGETS.map(([key, label, hint]) => <Input key={key} id={`target-${key}`} label={`${label} (business days)`} hint={hint} inputMode="numeric" width="full"
        error={valid(values[key]) ? undefined : 'From 1 to 15 business days.'}
        value={values[key]} onChange={event => { const value = event.currentTarget.value; setValues(current => ({ ...current, [key]: value })); }} />)}</div>
      <p className="text-sm text-muted-foreground">{targets.updatedAt ? <>Last changed <LocalTime iso={targets.updatedAt} format="date" />{targets.updatedBy ? ` by ${targets.updatedBy}` : ''}.</> : 'The suggested targets, not changed yet.'}</p>
    </CardBody>
  </Card>;
}

/** When IT is away (sections 67 and 78): who keeps IT's work moving. Nothing to set here; each line says where it changes. */
export function ItCoverCard({ cover }: { cover: ItCover }) {
  const people = (list: ItCover['itPeople']) => list.length ? list.map(person => person.name).join(', ') : 'Nobody';
  const onTelegram = (list: ItCover['itPeople']) => list.length > 0 && list.every(person => person.telegram);
  const emergency = cover.emergency.filter(account => account.status === 'ACTIVE');
  const line = (title: string, text: React.ReactNode, end: React.ReactNode) => <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 first:pt-0 last:border-b-0 last:pb-0">
    <div className="min-w-0 flex-1 basis-72"><p className="text-sm font-medium">{title}</p><p className="text-sm text-muted-foreground">{text}</p></div>{end}</div>;
  return <Card id="it-cover">
    <CardHeader title="When IT is away" description="Who keeps IT’s work moving. Nothing to set here; each line says where it changes." />
    <CardBody>
      {line('IT’s alerts go to', <>{people(cover.itPeople)}. {!cover.itSpecialists ? 'Every administrator gets them, since there is no IT specialist.' : 'Administrators get them too whenever no IT specialist is on Telegram.'} Alerts reach only people who connected Telegram in Account security.</>,
        <Badge label={onTelegram(cover.itPeople) ? 'On Telegram' : 'Not all on Telegram'} tone={onTelegram(cover.itPeople) ? 'success' : 'warning'} />)}
      {line('Overdue removals', <>IT gets a reminder each business morning; after a full day the GM ({people(cover.gms)}) gets a daily count.</>,
        <Badge label={onTelegram(cover.gms) ? 'On Telegram' : 'Not all on Telegram'} tone={onTelegram(cover.gms) ? 'success' : 'warning'} />)}
      {line('Emergency administrator', emergency.length
        ? <>{emergency.map((account, index) => <span key={account.id}>{index ? '; ' : ''}{account.name} · last signed in {account.lastLoginAt ? <LocalTime iso={account.lastLoginAt} format="date" /> : 'never'}</span>)}. Each sign-in alerts the other administrators.</>
        : 'None. A second administrator whose password and authenticator stay sealed, for when you are away or locked out. Without one, nobody can manage staff accounts.',
        emergency.length ? <Badge label="Set" tone="success" /> : <Button asChild size="sm" variant="outline"><Link href="/staff-accounts">Set one up in Staff accounts</Link></Button>)}
    </CardBody>
  </Card>;
}
