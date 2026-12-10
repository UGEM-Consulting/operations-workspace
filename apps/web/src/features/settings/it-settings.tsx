'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Notice } from '@/components/ui/alert';
import { Input } from '@/components/ui/field';
import { Badge } from '@/components/ui/status-badge';
import { LocalTime } from '@/components/ui/local-time';
import { useToast } from '@/components/ui/toast';
import { mutate } from '@/lib/client-api';
import type { ItCover, ItTargets } from '@/lib/api-schemas';

const TARGETS = [['setupDays', 'New hire setup', 'After approval, when no first day was recorded'], ['accountDays', 'Company account requests', 'Closing an account, or a move’s new accounts'],
  ['signInDays', 'Team lead sign-ins', 'Creating or turning off a sign-in'], ['seatDays', 'Load board seats', 'From when IT was asked']] as const;
type Key = (typeof TARGETS)[number][0];

/**
 * Section 67 part 2: IT's due-date targets in business days (weekends and US federal holidays skipped). Removals, leave, a
 * rehire and a recorded first day have their own day and aren't changed here.
 */
export function ItTargetsCard({ targets }: { targets: ItTargets }) {
  const router = useRouter(), toast = useToast();
  const [values, setValues] = useState<Record<Key, string>>(() => Object.fromEntries(TARGETS.map(([key]) => [key, String(targets[key])])) as Record<Key, string>);
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const valid = TARGETS.every(([key]) => /^\d{1,2}$/.test(values[key]) && Number(values[key]) >= 1 && Number(values[key]) <= 15);
  const changed = TARGETS.some(([key]) => values[key] !== String(targets[key]));
  async function save() {
    setPending(true); setError('');
    try {
      await mutate('settings/it-targets', 'PATCH', { version: targets.version, ...Object.fromEntries(TARGETS.map(([key]) => [key, Number(values[key])])) });
      toast({ title: 'IT targets saved', description: 'Every IT task’s due day uses them now.' }); router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed'); }
    finally { setPending(false); }
  }
  return <Card>
    <CardHeader title="IT targets" description="How many business days IT has for each kind of task. Removals and leave are due on their own day; a recorded first day makes setup due the day before." />
    <CardBody className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">{TARGETS.map(([key, label, hint]) => <Input key={key} id={`target-${key}`} label={`${label} (business days)`} hint={hint} inputMode="numeric" width="full"
        value={values[key]} onChange={event => { const value = event.currentTarget.value; setValues(current => ({ ...current, [key]: value })); }} />)}</div>
      {!valid && <p className="text-[13px] text-danger">Each target is 1 to 15 business days.</p>}
      <Notice message={error} error />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">{targets.updatedAt ? <>Last changed <LocalTime iso={targets.updatedAt} format="date" />{targets.updatedBy ? ` by ${targets.updatedBy}` : ''}.</> : 'The suggested targets, not changed yet.'}</p>
        <Button disabled={!changed || !valid || pending} onClick={() => void save()}>{pending ? 'Saving…' : 'Save targets'}</Button>
      </div>
    </CardBody>
  </Card>;
}

/** Cover when IT is away (section 67): who gets IT's alerts now, the GM's daily overdue count and the emergency administrator. */
export function ItCoverCard({ cover }: { cover: ItCover }) {
  const names = (people: ItCover['itPeople']) => people.length ? people.map(person => <span key={person.id} className="mr-3 inline-flex items-center gap-1.5">{person.name}
    {!person.telegram && <Badge label="Not on Telegram" tone="warning" />}</span>) : <span className="text-danger">Nobody</span>;
  return <Card>
    <CardHeader title="Cover when IT is away" description="What keeps IT’s work moving when the IT person is away or unreachable." />
    <CardBody className="space-y-4 text-sm">
      <div><p className="font-medium">IT’s alerts go to</p><p className="text-muted-foreground">{!cover.itSpecialists ? 'Every administrator, since there is no IT specialist.' : cover.itConnected === 0 ? 'Every IT specialist, and every administrator too, since no IT specialist has connected Telegram yet.' : 'Every IT specialist; administrators too whenever no IT specialist is on Telegram.'} Alerts reach only people who connected Telegram in Account security.</p>
        <p className="mt-1">{names(cover.itPeople)}</p></div>
      <div><p className="font-medium">Overdue removals</p><p className="text-muted-foreground">IT gets a reminder each business morning; once a removal is a full day overdue, every general manager gets a daily count.</p>
        <p className="mt-1">{names(cover.gms)}</p></div>
      <div><p className="font-medium">Emergency administrator</p>
        {cover.emergency.length ? cover.emergency.map(account => <p key={account.id} className="text-muted-foreground">{account.name}{account.status !== 'ACTIVE' ? ' (off)' : ''} · last signed in {account.lastLoginAt ? <LocalTime iso={account.lastLoginAt} format="datetime" /> : 'never'}. Each sign-in alerts the other administrators.</p>)
          : <p className="text-muted-foreground">None marked. Create a second administrator, keep its password and authenticator sealed, and mark it in <Link className="underline underline-offset-4" href="/staff-accounts">Staff accounts</Link>. Without one, nobody can manage staff accounts if you’re away or lose your authenticator and recovery codes.</p>}</div>
    </CardBody>
  </Card>;
}
