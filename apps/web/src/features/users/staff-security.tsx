'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Ellipsis, LockOpen, LogOut, ShieldAlert, SquareArrowOutUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { Alert, Notice } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/field';
import { Table } from '@/components/ui/table';
import { Person } from '@/components/ui/avatar';
import { Badge, roleLabel } from '@/components/ui/status-badge';
import { LocalTime } from '@/components/ui/local-time';
import { useToast } from '@/components/ui/toast';
import { mutate } from '@/lib/client-api';
import type { StaffSecurity } from '@/lib/api-schemas';
import { PasswordReadyDialog, type ReadyPassword } from './password-ready-dialog';
import { eventWords } from './history-words';
import { resetWords } from './reset-words';
import { ResetTwoStepDialog, SecureAccountDialog, SignOutDialog } from './secure-dialogs';
import { devicesForgotten } from './secure-words';
import { lockOf, lockedPeople, nextEnd, type Lock } from './lock-words';
import { LockBadge, Locks, UnlockDialog } from './locks';

type Person = StaffSecurity['people'][number];
const name = (person: Person) => `${person.firstName} ${person.lastName}`;

/**
 * Section 67: sign-ins, two-step verification, trusted devices and the security history for every staff account. Unlock
 * clears a lockout early (never your own; the lock count stays); Forget devices makes them enter a code next time. Section 78
 * moved Reset two-step verification and Unlink Google here from Settings: each row's menu holds the actions that apply to it.
 * Section 92: Secure account closes every way into an account, and Sign out everywhere replaces Forget devices (kept for an
 * older API, which has neither), and wrong passwords show beside wrong codes, one alert for each person (locks.tsx).
 */
type Kind = 'unlock' | 'forget' | 'reset' | 'unlink' | 'secure' | 'signout';
export function StaffSecurityPage({ data, google, currentUserId }: { data: StaffSecurity; google: Record<string, { emailDiffers: boolean }> | null; currentUserId: string }) {
  const router = useRouter(), toast = useToast();
  const [action, setAction] = useState<{ kind: Kind; person: Person; lock?: Lock } | null>(null);
  const [checked, setChecked] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState('');
  const [ready, setReady] = useState<ReadyPassword | null>(null);
  const alerts = useRef<HTMLDivElement>(null), people = useRef<HTMLHeadingElement>(null), acted = useRef(false), row = useRef<string | null>(null);
  // Once the page has reloaded after an action, focus that was lost goes back to the row's menu button it was started from. From an
  // alert, which may be gone, it goes to the next alert's button or, with none left, to the People heading.
  useEffect(() => {
    if (!acted.current) return;
    acted.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    ((row.current && document.getElementById(`security-row-${row.current}`)?.querySelector<HTMLElement>('button')) || alerts.current?.querySelector<HTMLElement>('button') || people.current)?.focus();
  }, [data]);
  const reload = () => { acted.current = true; setAction(null); setReady(null); router.refresh(); };
  // Cancelled from a row's menu: the item that opened it is gone, so focus goes back to the row's button. The same for an alert whose lock ended meanwhile.
  const cancel = () => { setAction(null); const id = row.current; requestAnimationFrame(() => {
    if (id) document.getElementById(`security-row-${id}`)?.querySelector<HTMLElement>('button')?.focus();
    else if (!document.activeElement || document.activeElement === document.body) (alerts.current?.querySelector<HTMLElement>('button') ?? people.current)?.focus();
  }); };
  // A lock that ends while the page is open stays in its place, as ended, until the page is read again. 0: as it was read.
  const [now, setNow] = useState(0);
  useEffect(() => {
    const next = nextEnd(data.people, now);
    if (next === null) return;
    const timer = setTimeout(() => {
      const inside = document.activeElement?.closest<HTMLElement>('[data-lock]');
      setNow(Date.now());
      // Its Unlock button goes: the focus stays on the alert.
      if (inside) requestAnimationFrame(() => { if (document.activeElement === document.body) inside.focus(); });
    }, Math.max(0, next - Date.now()));
    return () => clearTimeout(timer);
  }, [data, now]);
  const canSecure = data.secureAccounts === true;
  // Section 92 slice 2: this API makes a new password with a reset; an older one gets the earlier dialog.
  const resetMakesPassword = data.resetMakesPassword === true;
  const locked = lockedPeople(data.people);
  const missing = data.people.filter(person => person.required && !person.method && person.status === 'ACTIVE');
  // from: the row whose menu opened it, or null from an alert.
  const open = (kind: Kind, person: Person, from: string | null = person.id, lock?: Lock) => { row.current = from; setAction({ kind, person, lock }); setChecked(false); setError(''); };
  // Each menu item shows only when it applies; never on your own row (use Account security).
  const menu = (person: Person): MenuEntry[] => {
    if (person.id === currentUserId) return [];
    const staffAccount = { label: 'Open in Staff accounts', icon: SquareArrowOutUpRight, onSelect: () => router.push(`/staff-accounts?search=${encodeURIComponent(person.email)}`) };
    if (canSecure && person.status !== 'ACTIVE') return [staffAccount];
    const lock = lockOf(person, now);
    const unlock = lock && !lock.ended ? [{ label: 'Unlock…', icon: LockOpen, onSelect: () => open('unlock', person, person.id, lock) }] : [];
    const remove = [...(person.method ? [{ label: 'Reset two-step verification…', danger: true, onSelect: () => open('reset', person) }] : []),
      ...(google?.[person.id] ? [{ label: 'Unlink Google…', danger: true, onSelect: () => open('unlink', person) }] : [])];
    if (!canSecure) return [...unlock, ...(person.devices ? [{ label: 'Forget devices', onSelect: () => open('forget', person) }] : []), ...remove];
    return [{ label: 'Secure account…', icon: ShieldAlert, onSelect: () => open('secure', person) }, ...unlock, { label: 'Sign out everywhere…', icon: LogOut, onSelect: () => open('signout', person) },
      ...(remove.length ? [{ separator: true as const }, ...remove] : []), { separator: true }, staffAccount];
  };
  async function confirm() {
    if (!action || action.kind === 'secure' || action.kind === 'signout' || action.kind === 'unlock') return;
    setPending(true); setError('');
    const { kind, person } = action;
    try {
      // Reset and Unlink keep the calls and words Settings used (section 71 and the MFA reset).
      if (kind === 'reset') await mutate(`users/${person.id}/mfa/reset`, 'POST');
      else if (kind === 'unlink') await mutate(`users/${person.id}/google/unlink`, 'POST', {});
      else await mutate(`users/${person.id}/devices/forget-all`, 'POST', { confirmed: true });
      toast({ title: { forget: `${name(person)}’s trusted devices are forgotten`, reset: 'Two-step verification reset', unlink: 'Google unlinked' }[kind],
        description: { forget: 'They enter a code at their next sign-in.', reset: resetWords(person, name(person)).toast, unlink: `${person.email} signs in with their password.` }[kind] });
      reload();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed'); }
    finally { setPending(false); }
  }
  return <div className="space-y-6">
    {locked.length > 0 && <div ref={alerts}><Locks people={locked} now={now} currentUserId={currentUserId} google={google} canSecure={canSecure}
      onSecure={person => open('secure', person, null)} onUnlock={(person, lock) => open('unlock', person, null, lock)} /></div>}
    {missing.length > 0 && <Alert tone="warning" title={`${missing.length} ${missing.length === 1 ? 'person is' : 'people are'} required to use two-step verification and haven’t set it up`}>
      <p>{missing.map(name).join(', ')}. Their next sign-in asks them to set it up.</p></Alert>}
    <Card>
      <CardHeader title="People" headingRef={people} description="Each person’s two-step verification, Google link and last sign-in. Never codes or passwords." />
      <Table caption="Staff security" rows={data.people} rowKey={person => person.id} className="mt-3 border-t border-border" columns={[
        { key: 'person', label: 'Person', primary: true, cell: person => <Person name={name(person)} secondary={person.email} /> },
        { key: 'role', label: 'Role', hideBelow: 'md', cell: person => <span className="flex flex-wrap items-center gap-2">{roleLabel(person.role)}{person.id === currentUserId && <span className="text-xs text-muted-foreground">You</span>}<LockBadge lock={lockOf(person, now)} />{person.emergency && <Badge label="Emergency account" tone="warning" />}{person.status !== 'ACTIVE' && <Badge label="Off" tone="neutral" />}</span> },
        { key: 'mfa', label: 'Two-step', cell: person => <span className="grid justify-items-start gap-0.5">{person.method ? <Badge label={person.method === 'EMAIL' ? 'Email codes' : 'Authenticator'} tone="success" /> : <Badge label={person.required ? 'Required, not set up' : 'Off'} tone={person.required ? 'danger' : 'neutral'} />}
          {person.devices > 0 && <span className="text-xs text-muted-foreground">{person.devices} trusted device{person.devices === 1 ? '' : 's'}</span>}</span> },
        ...(google ? [{ key: 'google', label: 'Google', hideBelow: 'md' as const, cell: (person: Person) => google[person.id] ? <span className="grid justify-items-start gap-0.5"><Badge label="Linked" tone="success" />{google[person.id].emailDiffers && <span className="text-xs text-muted-foreground">Email differs</span>}</span> : <span className="text-muted-foreground">Not linked</span> }] : []),
        { key: 'last', label: 'Last sign-in', nowrap: true, muted: true, cell: person => person.lastLoginAt ? <LocalTime iso={person.lastLoginAt} format="monthDay" /> : 'Never' },
        { key: 'action', label: 'Actions', srOnly: true, action: true, align: 'right', cell: person => { if (person.id === currentUserId) return <Link href="/account/security" className="inline-flex items-center whitespace-nowrap text-sm underline underline-offset-4 max-sm:min-h-10">Account security</Link>;
          const items = menu(person);
          return items.length ? <span id={`security-row-${person.id}`}><DropdownMenu label={`Actions for ${name(person)}`} triggerIcon={Ellipsis} triggerVariant="ghost" align="end" items={items} /></span> : null; } },
      ]} />
    </Card>
    <Card>
      <CardHeader title="Security history" description="The latest 100 events: what happened, to which account and who did it." />
      <Table caption="Security history" rows={data.events} rowKey={event => event.id} className="mt-3 border-t border-border" columns={[
        { key: 'when', label: 'When', nowrap: true, muted: true, cell: event => <LocalTime iso={event.createdAt} format="datetime" /> },
        { key: 'what', label: 'What', primary: true, cell: event => { const { what, detail } = eventWords(event.type, event.metadata, roleLabel); return <span className="grid gap-0.5">{what}{detail && <span className="max-w-md text-xs font-normal text-muted-foreground">{detail}</span>}</span>; } },
        { key: 'account', label: 'Account', cell: event => event.account ?? '—' },
        { key: 'by', label: 'By', hideBelow: 'md', muted: true, cell: event => event.actor ?? '—' },
      ]} />
    </Card>
    {action?.kind === 'secure' && <SecureAccountDialog person={action.person} onClose={cancel} onReload={reload} onSecured={password => { setAction(null); setReady(password); }} />}
    {action?.kind === 'signout' && <SignOutDialog person={action.person} google={google ? !!google[action.person.id] : null} onClose={cancel} onReload={reload} onSecure={() => open('secure', action.person, row.current)}
      onDone={devices => { toast({ title: `${name(action.person)} is signed out everywhere`, description: `${devices ? `${devicesForgotten(devices)}. ` : ''}They sign in again with the same password.` }); reload(); }} />}
    {action?.kind === 'reset' && resetMakesPassword && <ResetTwoStepDialog person={action.person} onClose={cancel} onReload={reload} onReset={password => { setAction(null); setReady(password); }}
      onNoPassword={() => { toast({ title: 'Two-step verification reset', description: resetWords(action.person, name(action.person)).toast }); reload(); }} />}
    {action?.kind === 'unlock' && action.lock && <UnlockDialog person={action.person} lock={action.lock} onClose={cancel} onReload={reload}
      onDone={() => { toast({ title: action.lock!.kind === 'many' ? `${name(action.person)}’s wrong passwords are cleared` : `${name(action.person)} is unlocked`, description: action.lock!.kind === 'codes' ? 'They can enter their code again. A new lock would last an hour.' : 'They can try their password again.' }); reload(); }} />}
    {ready && <PasswordReadyDialog ready={ready} onClose={reload} />}
    {action && (action.kind === 'reset' && !resetMakesPassword || action.kind === 'unlink') && <Dialog open size="sm" tone="danger" onClose={cancel} busy={pending} protectChanges={false}
      title={action.kind === 'reset' ? 'Reset two-step verification?' : 'Unlink Google?'}
      description={action.kind === 'reset' ? resetWords(action.person, name(action.person)).dialog : `${name(action.person)} will be signed out everywhere and sign in with their password until they link Google again.`}
      actions={<Button variant="destructive" disabled={pending} onClick={() => void confirm()}>{pending ? (action.kind === 'reset' ? 'Resetting…' : 'Unlinking…') : action.kind === 'reset' ? 'Reset two-step verification' : 'Unlink Google'}</Button>}>
      <div className="space-y-3 text-sm"><p>{action.kind === 'reset' ? 'Do this only after confirming who they are outside this app, for example by phone or in person, when they lost their phone and their recovery codes. ' + (canSecure ? 'If someone else may know their password, use Secure account instead: two-step verification is what keeps them out.' : 'If someone else may know their password, reset it in Staff accounts first: two-step verification is what keeps them out.') : 'Their workspace account stays as it is; only signing in with Google stops.'}</p><Notice message={error} error /></div>
    </Dialog>}
    {action?.kind === 'forget' && <Dialog open size="sm" tone="danger" onClose={cancel} busy={pending} protectChanges={false}
      title={`Forget ${name(action.person)}’s trusted devices?`}
      description="They enter a code at their next sign-in on each device. Nobody is signed out."
      actions={<Button disabled={!checked || pending} onClick={() => void confirm()}>{pending ? 'Saving…' : 'Forget devices'}</Button>}>
      <div className="space-y-3 text-sm">
        <Checkbox label={`I checked with ${action.person.firstName} by phone or in person`} checked={checked} onChange={event => setChecked(event.currentTarget.checked)} />
        <p className="text-muted-foreground">Recorded as done by you.</p><Notice message={error} error /></div>
    </Dialog>}
  </div>;
}
