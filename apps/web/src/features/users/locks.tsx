'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Alert } from '@/components/ui/alert';
import { Person } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import type { StaffSecurity } from '@/lib/api-schemas';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { lockOf, unlockLabel, type Lock } from './lock-words';
import { Refusal, unanswered } from './refusal';

type StaffPerson = StaffSecurity['people'][number];
const full = (person: StaffPerson) => `${person.firstName} ${person.lastName}`;
const Time = ({ iso }: { iso: string }) => <LocalTime iso={iso} format="time" />;
// Past this many people the alerts become one card with a row each.
const ALERTS = 3;

interface Props { people: StaffPerson[]; now: number; currentUserId: string; /** No buttons: an API from before section 92 would refuse them. */ readOnly: boolean; onSecure: (person: StaffPerson) => void; onUnlock: (person: StaffPerson, lock: Lock) => void }

/** Section 92 slice 3 (SecureAttentionScreen, SecureManyLocksScreen): one alert for each person who is locked out or has many wrong passwords. */
export function Locks(props: Props) {
  const { people, now } = props;
  if (people.length > ALERTS) return <LocksCard {...props} />;
  // Focusable, so the focus stays here when a lock ends and its Unlock button goes.
  return <div className="space-y-3">{people.map(person => <div key={person.id} data-lock tabIndex={-1} className="outline-none"><LockAlert {...props} person={person} lock={lockOf(person, now)!} /></div>)}</div>;
}

type One = Props & { person: StaffPerson; lock: Lock };
const securityLink = <Button asChild size="sm" variant="outline" className="max-sm:min-h-10"><Link href="/account/security">Open Account security</Link></Button>;
/** Secure account after wrong codes, also once they have ended; Unlock while there is something to unlock. */
function LockActions({ person, lock, onSecure, onUnlock }: One) {
  return <>{person.lockedUntil && <Button size="sm" variant="outline" className="max-sm:min-h-10" onClick={() => onSecure(person)}>Secure account<span className="sr-only">: {full(person)}</span></Button>}
    {!lock.ended && <Button size="sm" variant="outline" className="max-sm:min-h-10" onClick={() => onUnlock(person, lock)}>{unlockLabel(lock.kind)}<span className="sr-only">: {full(person)}</span></Button>}</>;
}

function LockAlert(props: One) {
  const { person, lock, currentUserId } = props, who = person.firstName;
  if (person.id === currentUserId) return <OwnAlert lock={lock} />;
  const actions = !props.readOnly && (person.lockedUntil || !lock.ended) ? <LockActions {...props} /> : undefined;
  if (lock.ended) return <Alert tone="info" title={lock.kind === 'many' ? `The wrong passwords for ${full(person)} no longer count` : `${full(person)}’s lock has ended`} actions={actions}>
    <p>{lock.kind === 'codes' ? `Someone typed 6 wrong codes. If it wasn’t ${who}, secure the account now.` : `Nobody got in. ${who} can sign in again.`}</p></Alert>;
  const ends = <Time iso={lock.until} />;
  // Their lock after wrong codes ended first: it stays the serious part, so it comes first and nothing says nobody got in.
  const codesToo = `Someone also typed 6 wrong codes, so they may be in the account. If it wasn’t ${who}, secure the account now. If it was ${who}, ${lock.kind === 'many' ? 'clear the wrong passwords' : 'unlock'}.`;
  if (lock.kind === 'codes') return <Alert tone="danger" title={`${full(person)} is locked out after wrong codes`} actions={actions}>
    <p>Someone typed 6 wrong codes. They had already signed in with {who}’s password or Google, or were at a browser where {who} was signed in. If it was {who}, unlock. If it wasn’t, secure the account now.{lock.passwords ? ` There were also ${lock.passwords.count} wrong passwords.` : ''} The lock ends at {ends}.</p></Alert>;
  if (lock.kind === 'passwords') return <Alert tone="danger" title={`${full(person)} is locked out after ${lock.passwords!.count} wrong passwords`} actions={actions}>
    <p>{lock.codesToo ? <>{codesToo} The lock ends at {ends}.</> : <>Nobody got in. If it was {who}, unlock. If it wasn’t, leave the lock: it ends at {ends}{person.canUseGoogle ? `, and ${who} can sign in with Google meanwhile` : ''}.</>}</p></Alert>;
  return <Alert tone="warning" title={<>{lock.passwords!.count} wrong passwords for {full(person)} since <Time iso={lock.passwords!.since} /></>} actions={actions}>
    <p>{lock.codesToo ? codesToo : 'Nobody got in.'} {who}’s password may be refused until {ends} on every computer using the same internet connection.{lock.codesToo ? '' : ` If it was ${who}, clear them.`}</p></Alert>;
}

/** Your own account: no button that would be refused. */
function OwnAlert({ lock }: { lock: Lock }) {
  const ends = <Time iso={lock.until} />, wasnt = 'If it wasn’t you, open Account security now: change your password, and unlink Google if it is linked.';
  if (lock.kind === 'codes') return lock.ended ? <Alert tone="info" title="Your lock has ended" actions={securityLink}><p>Someone typed 6 wrong codes. {wasnt}</p></Alert>
    : <Alert tone="danger" title="Your account is locked out after wrong codes" actions={securityLink}>
      <p>Someone typed 6 wrong codes. They had your password or Google, or a browser where you were signed in. {wasnt} You can’t unlock yourself: wait until {ends}, or ask another administrator.</p></Alert>;
  if (lock.ended) return <Alert tone="info" title={lock.kind === 'many' ? 'The wrong passwords for your account no longer count' : 'Your lock has ended'}><p>Nobody got in.</p></Alert>;
  // A lock after wrong codes that ended first keeps its warning and its way out.
  const nobody = lock.codesToo ? `Someone also typed 6 wrong codes. ${wasnt}` : 'Nobody got in.', actions = lock.codesToo ? securityLink : undefined;
  if (lock.kind === 'passwords') return <Alert tone="danger" title={`Your account is locked out after ${lock.passwords!.count} wrong passwords`} actions={actions}>
    <p>{nobody} You are still signed in here. The lock ends at {ends}, or another administrator can unlock you.</p></Alert>;
  return <Alert tone="warning" title={<>{lock.passwords!.count} wrong passwords for your account since <Time iso={lock.passwords!.since} /></>} actions={actions}>
    <p>{nobody} You are still signed in here. The count ends at {ends}, or another administrator can clear it.</p></Alert>;
}

function whatHappened(lock: Lock, google: boolean): { tone: 'danger' | 'warning' | 'neutral'; label: string; detail: ReactNode } {
  const passwords = lock.passwords, ends = <Time iso={lock.until} />, also = lock.codesToo ? 'Also 6 wrong codes · ' : '';
  if (lock.ended) return { tone: 'neutral', label: lock.kind === 'many' ? 'No longer counted' : 'Lock ended', detail: lock.kind === 'codes' ? '6 wrong codes' : `${passwords!.count} wrong passwords · nobody got in` };
  if (lock.kind === 'codes') return { tone: 'danger', label: 'Locked out · wrong codes', detail: <>{passwords ? `Also ${passwords.count} wrong passwords · ends ` : 'Ends '}{ends}</> };
  if (lock.kind === 'passwords') return { tone: 'danger', label: `Locked out · ${passwords!.count} wrong passwords`, detail: also ? <>{also}ends {ends}</> : <>Ends {ends}{google && ' · can sign in with Google'}</> };
  return { tone: 'warning', label: `${passwords!.count} wrong passwords`, detail: <>{also}{also ? 'since' : 'Since'} <Time iso={passwords!.since} /> · until {ends}</> };
}
/** The row's Actions when there is no button, so the cell never stands empty (the focus can be on it when a lock ends). */
const noButton = (lock: Lock, yours: boolean) => lock.ended ? 'Nothing to do' : !yours ? null : lock.kind === 'many' ? 'Another administrator can clear them' : 'Another administrator can unlock you';
function LocksCard(props: Props) {
  const { people, now, currentUserId, readOnly } = props;
  return <Card>
    <CardHeader title={`${people.length} people have locks or many wrong passwords`} description="After wrong codes, someone may be in the account: check with the person now. After wrong passwords nobody got in. If the tries were theirs, unlock or clear the wrong passwords. If not, do nothing: it ends by itself." />
    <Table caption="Locks" rows={people} rowKey={person => person.id} className="mt-3 border-t border-border" columns={[
      { key: 'person', label: 'Person', primary: true, cell: person => <Person name={full(person)} secondary={person.id === currentUserId ? 'You' : person.email} /> },
      { key: 'what', label: 'What happened', cell: person => { const { tone, label, detail } = whatHappened(lockOf(person, now)!, person.canUseGoogle); return <span className="grid grid-cols-1 justify-items-start gap-0.5 max-sm:[&>span]:whitespace-normal"><Badge label={label} tone={tone} /><span className="text-xs text-muted-foreground">{detail}</span></span>; } },
      { key: 'actions', label: 'Actions', cell: person => {
        const lock = lockOf(person, now)!, yours = person.id === currentUserId, link = yours && (lock.kind === 'codes' || lock.codesToo), buttons = !yours && !readOnly && (!lock.ended || person.lockedUntil);
        return <div data-lock tabIndex={-1} className="flex flex-wrap gap-2 outline-none">{link ? securityLink : buttons ? <LockActions {...props} person={person} lock={lock} /> : <span className="text-xs text-muted-foreground">{noButton(lock, yours) ?? '—'}</span>}</div>; } },
    ]} />
  </Card>;
}

/** Why they need attention, on their row in People. */
export function LockBadge({ lock }: { lock: Lock | null }) {
  if (!lock) return null;
  if (lock.kind === 'many') return lock.ended ? <Badge label="Wrong passwords no longer count" tone="neutral" /> : <Badge label={`${lock.passwords!.count} wrong passwords`} tone="warning" />;
  return lock.ended ? <Badge label="Lock ended" tone="neutral" /> : <Badge label="Locked out" tone="danger" />;
}

/** SecureUnlockScreen: ends every lock the person has, once the administrator checked with them. */
export function UnlockDialog({ person, lock, onClose, onDone, onReload }: { person: StaffPerson; lock: Lock; onClose: () => void; onDone: () => void; onReload: () => void }) {
  const [checked, setChecked] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState<unknown>(null), [lost, setLost] = useState(false);
  const who = person.firstName, codes = lock.kind === 'codes', many = lock.kind === 'many', ends = <Time iso={lock.until} />;
  async function unlock() {
    if (pending) return;
    setPending(true);
    // codes: whether this page showed a lock after wrong codes.
    try { await mutate(`users/${person.id}/mfa/unlock`, 'POST', { confirmed: true, codes }); onDone(); }
    catch (failure) { setError(failure); setLost(value => value || unanswered(failure)); setPending(false); }
  }
  // The page is out of date: closing reloads it too, or a lock that is gone would stay on it.
  const stale = error instanceof ApiError && ['ACCOUNT_OFF', 'NOTHING_LOCKED', 'CODES_LOCKED'].includes(error.reason?.code ?? '') ? error : null;
  // With nothing left to unlock, no time it would end is shown.
  const over = stale?.reason?.code === 'NOTHING_LOCKED';
  return <Dialog open size="sm" onClose={lost || stale ? onReload : onClose} busy={pending} protectChanges={false}
    title={many ? `Clear ${full(person)}’s wrong passwords?` : `Unlock ${full(person)}?`}
    description={many ? <>{lock.passwords!.count} wrong passwords since <Time iso={lock.passwords!.since} />.{!over && <> The count ends by itself at {ends}.</>}</>
      : <>Locked after {codes ? '6 wrong codes' : `${lock.passwords!.count} wrong passwords`}.{!over && <> The lock ends by itself at {ends}.</>}</>}
    actions={stale ? <Button type="button" onClick={onReload}>Reload</Button> : <Button type="button" disabled={!checked || pending} onClick={() => void unlock()}>{pending ? many ? 'Clearing…' : 'Unlocking…' : lost ? many ? 'Clear again' : 'Unlock again' : unlockLabel(lock.kind)}</Button>}>
    <div className="space-y-4 text-sm">
      {stale ? <Refusal error={stale} tone={over ? 'info' : 'danger'} title={over && many ? 'There is nothing to clear any more' : stale.reason?.title}>{stale.message}</Refusal> : <>
        {error ? unanswered(error) ? <Refusal error={error} title="We don’t know if it worked">The connection was lost. {many ? 'Clear them' : 'Unlock'} again to be sure: doing it twice does no harm.</Refusal> : <Refusal error={error}>{errorMessage(error)}</Refusal> : null}
        <p>{codes ? `${who} can enter a code again at once. A new lock would last an hour.${lock.passwords ? ` The ${lock.passwords.count} wrong passwords stop counting too.` : ''}`
          : `${who} can try again at once, from any computer.${lock.kind === 'passwords' ? ' The history keeps that there were many wrong passwords.' : ''}`}</p>
        <Checkbox label={`I checked with ${who}: the tries were theirs`} checked={checked} onChange={event => setChecked(event.currentTarget.checked)} /></>}
    </div>
  </Dialog>;
}
