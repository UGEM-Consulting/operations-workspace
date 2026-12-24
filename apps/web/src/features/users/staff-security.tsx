'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Clock, Ellipsis, LockOpen, LogOut, ShieldAlert, ShieldCheck, SquareArrowOutUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';

import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { Alert } from '@/components/ui/alert';
import { Table } from '@/components/ui/table';
import { Person } from '@/components/ui/avatar';
import { Badge, roleLabel } from '@/components/ui/status-badge';
import { LocalTime } from '@/components/ui/local-time';
import { TabLinks } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';

import type { StaffSecurity } from '@/lib/api-schemas';
import { PasswordReadyDialog, type ReadyPassword } from './password-ready-dialog';
import { queueHref } from '@/lib/navigation';
import { HISTORY_DEFAULTS, SECURITY_PATH } from './history-address';
import { historySaid, SecurityHistoryCard } from './security-history';
import type { HistoryRead } from './read-history';
import { ResetTwoStepDialog, SecureAccountDialog, SignOutDialog, UnlinkGoogleDialog } from './secure-dialogs';
import { devicesForgotten } from './secure-words';
import { lockOf, lockedPeople, nextEnd, unlockLabel, type Lock } from './lock-words';
import { LockBadge, Locks, UnlockDialog } from './locks';

type Person = StaffSecurity['people'][number];
const name = (person: Person) => `${person.firstName} ${person.lastName}`;

/**
 * Section 67: sign-ins, two-step verification, trusted devices and the security history for every staff account. Unlock
 * clears a lockout early (never your own; the lock count stays). Section 78 moved Reset two-step verification and Unlink Google
 * here from Settings: each row's menu holds the actions that apply to it. Section 92: Secure account closes every way into an
 * account, Sign out everywhere is for a lost computer, wrong passwords show beside wrong codes, one alert for each person
 * (locks.tsx), and every action on an administrator but Unlock asks for your own code first (administrator-code.tsx).
 * Section 94: two tabs, People and Security history (security-history.tsx), with the lock alerts above both.
 */
type Kind = 'unlock' | 'reset' | 'unlink' | 'secure' | 'signout';
export function StaffSecurityPage({ data, history, google, currentUserId }: { data: StaffSecurity; /** null on People. */ history: HistoryRead | null; google: Record<string, { emailDiffers: boolean }> | null; currentUserId: string }) {
  const router = useRouter(), toast = useToast();
  const [action, setAction] = useState<{ kind: Kind; person: Person; lock?: Lock } | null>(null);

  const [ready, setReady] = useState<ReadyPassword | null>(null);
  const alerts = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null), acted = useRef(false), row = useRef<string | null>(null);
  // Once the page has reloaded after an action, focus that was lost goes back to the row's menu button it was started from. From an
  // alert, which may be gone, it goes to the next alert's button or, with none left, to the card's heading.
  useEffect(() => {
    if (!acted.current) return;
    acted.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    ((row.current && document.getElementById(`security-row-${row.current}`)?.querySelector<HTMLElement>('button')) || alerts.current?.querySelector<HTMLElement>('button') || heading.current)?.focus();
  }, [data]);
  // See history, Show everyone, Clear filters, Try again and a page number: what was pressed is gone, so the focus goes to the history's heading and the result is read out.
  const moved = useRef(false), [said, setSaid] = useState('');
  const go = (href: string | null) => { moved.current = true; setSaid(''); if (href) router.push(href, { scroll: false }); else router.refresh(); };
  useEffect(() => {
    // Any other move (a tab, a search) leaves nothing old to read.
    if (!moved.current || !history) { setSaid(''); return; }
    moved.current = false;
    heading.current?.focus();
    setSaid(historySaid(history));
  }, [history]);
  const reload = () => { acted.current = true; setAction(null); setReady(null); router.refresh(); };
  // Cancelled from a row's menu: the item that opened it is gone, so focus goes back to the row's button. The same for an alert whose lock ended meanwhile.
  const cancel = () => { setAction(null); const id = row.current; requestAnimationFrame(() => {
    if (id) document.getElementById(`security-row-${id}`)?.querySelector<HTMLElement>('button')?.focus();
    else if (!document.activeElement || document.activeElement === document.body) (alerts.current?.querySelector<HTMLElement>('button') ?? heading.current)?.focus();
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

  // An API from before section 92 (while a release is under way) knows none of these actions, so only Staff accounts is offered.
  const told = data.administratorsTold, updating = told === undefined;
  const locked = lockedPeople(data.people);
  const emergency = !!data.people.find(person => person.id === currentUserId)?.emergency;
  const missing = data.people.filter(person => person.required && !person.method && person.status === 'ACTIVE');
  // from: the row whose menu opened it, or null from an alert.
  const open = (kind: Kind, person: Person, from: string | null = person.id, lock?: Lock) => { row.current = from; setAction({ kind, person, lock }); };
  // Each menu item shows only when it applies; your own row has no actions here (use Account security).
  const menu = (person: Person): MenuEntry[] => {
    // An API from before section 92 has no history to open either.
    const seeHistory = updating ? [] : [{ label: 'See history', icon: Clock, onSelect: () => go(queueHref(SECURITY_PATH, HISTORY_DEFAULTS, { person: person.id })) }];
    if (person.id === currentUserId) return [...seeHistory, { label: 'Account security', icon: ShieldCheck, onSelect: () => router.push('/account/security') }];
    const staffAccount = { label: 'Open in Staff accounts', icon: SquareArrowOutUpRight, onSelect: () => router.push(`/staff-accounts?search=${encodeURIComponent(person.email)}`) };
    if (person.status !== 'ACTIVE' || updating) return [...seeHistory, staffAccount];
    const lock = lockOf(person, now);
    const unlock = lock && !lock.ended ? [{ label: `${unlockLabel(lock.kind)}…`, icon: LockOpen, onSelect: () => open('unlock', person, person.id, lock) }] : [];
    const remove = [...(person.method ? [{ label: 'Reset two-step verification…', danger: true, onSelect: () => open('reset', person) }] : []),
      ...(google?.[person.id] ? [{ label: 'Unlink Google…', danger: true, onSelect: () => open('unlink', person) }] : [])];

    return [{ label: 'Secure account…', icon: ShieldAlert, onSelect: () => open('secure', person) }, ...unlock, { label: 'Sign out everywhere…', icon: LogOut, onSelect: () => open('signout', person) }, ...seeHistory,
      ...(remove.length ? [{ separator: true as const }, ...remove] : []), { separator: true }, staffAccount];
  };
  return <div className="space-y-6">
    {locked.length > 0 && <div ref={alerts}><Locks people={locked} now={now} currentUserId={currentUserId} readOnly={updating}
      onSecure={person => open('secure', person, null)} onUnlock={(person, lock) => open('unlock', person, null, lock)} /></div>}
    <TabLinks label="Security" value={history ? 'history' : 'people'} items={[{ key: 'people', label: 'People', href: SECURITY_PATH }, { key: 'history', label: 'Security history', href: `${SECURITY_PATH}?view=history` }]} />
    <p role="status" className="sr-only">{said}</p>
    {history ? <SecurityHistoryCard history={history} headingRef={heading} onGo={go} /> : <>
    {missing.length > 0 && <Alert tone="warning" title={`${missing.length} ${missing.length === 1 ? 'person is' : 'people are'} required to use two-step verification and haven’t set it up`}>
      <p>{missing.map(name).join(', ')}. Their next sign-in asks them to set it up.</p></Alert>}
    {updating && <Alert tone="info" title="The workspace is being updated"><p>Secure account, Unlock and the other actions come back in a few minutes. Reload the page then.</p></Alert>}
    {told === false && <Alert tone="warning" title="Nobody is told when an administrator is added or changed" actions={emergency ? undefined : <Button asChild size="sm" variant="outline" className="max-sm:min-h-10"><Link href="/account/security">Open Account security</Link></Button>}>
      <p>{emergency ? 'This emergency account never gets the message. Ask another administrator to connect Telegram in Account security.' : 'To get the message, connect Telegram in Account security. If Telegram is off for this workspace, nobody can get it.'}</p></Alert>}
    <Card>
      <CardHeader title="People" headingRef={heading} description="Each person’s two-step verification, Google link and last sign-in. Never codes or passwords." />
      <Table caption="Staff security" rows={data.people} rowKey={person => person.id} className="mt-3 border-t border-border" columns={[
        { key: 'person', label: 'Person', primary: true, cell: person => <Person name={name(person)} secondary={person.email} /> },
        { key: 'role', label: 'Role', hideBelow: 'md', cell: person => <span className="flex flex-wrap items-center gap-2">{roleLabel(person.role)}{person.id === currentUserId && <span className="text-xs text-muted-foreground">You</span>}<LockBadge lock={lockOf(person, now)} />{person.emergency && <Badge label="Emergency account" tone="warning" />}{person.status !== 'ACTIVE' && <Badge label="Off" tone="neutral" />}</span> },
        { key: 'mfa', label: 'Two-step', cell: person => <span className="grid justify-items-start gap-0.5">{person.method ? <Badge label={person.method === 'EMAIL' ? 'Email codes' : 'Authenticator'} tone="success" /> : <Badge label={person.required ? 'Required, not set up' : 'Off'} tone={person.required ? 'danger' : 'neutral'} />}
          {person.devices > 0 && <span className="text-xs text-muted-foreground">{person.devices} trusted device{person.devices === 1 ? '' : 's'}</span>}</span> },
        ...(google ? [{ key: 'google', label: 'Google', hideBelow: 'md' as const, cell: (person: Person) => google[person.id] ? <span className="grid justify-items-start gap-0.5"><Badge label="Linked" tone="success" />{google[person.id].emailDiffers && <span className="text-xs text-muted-foreground">Email differs</span>}</span> : <span className="text-muted-foreground">Not linked</span> }] : []),
        { key: 'last', label: 'Last sign-in', nowrap: true, muted: true, cell: person => person.lastLoginAt ? <LocalTime iso={person.lastLoginAt} format="monthDay" /> : 'Never' },
        { key: 'action', label: 'Actions', srOnly: true, action: true, align: 'right', cell: person => <span id={`security-row-${person.id}`}><DropdownMenu label={person.id === currentUserId ? 'Actions for your account' : `Actions for ${name(person)}`} triggerIcon={Ellipsis} triggerVariant="ghost" align="end" items={menu(person)} /></span> },
      ]} />
    </Card>
    </>}
    {action?.kind === 'secure' && <SecureAccountDialog person={action.person} told={told} onClose={cancel} onReload={reload} onSecured={password => { setAction(null); setReady(password); }} />}
    {action?.kind === 'signout' && <SignOutDialog person={action.person} told={told} google={google ? !!google[action.person.id] : null} onClose={cancel} onReload={reload} onSecure={() => open('secure', action.person, row.current)}
      onDone={devices => { toast({ title: `${name(action.person)} is signed out everywhere`, description: `${devices ? `${devicesForgotten(devices)}. ` : ''}They sign in again with the same password.` }); reload(); }} />}
    {action?.kind === 'reset' && <ResetTwoStepDialog person={action.person} told={told} onClose={cancel} onReload={reload} onReset={password => { setAction(null); setReady(password); }} />}
    {action?.kind === 'unlink' && <UnlinkGoogleDialog person={action.person} told={told} onClose={cancel} onReload={reload}
      onDone={() => { toast({ title: 'Google unlinked', description: `${action.person.email} signs in with their password.` }); reload(); }} />}
    {action?.kind === 'unlock' && action.lock && <UnlockDialog person={action.person} lock={action.lock} onClose={cancel} onReload={reload}
      onDone={() => { toast({ title: action.lock!.kind === 'many' ? `${name(action.person)}’s wrong passwords are cleared` : `${name(action.person)} is unlocked`, description: action.lock!.kind === 'codes' ? 'They can enter their code again. A new lock would last an hour.' : 'They can try their password again.' }); reload(); }} />}
    {ready && <PasswordReadyDialog ready={ready} onClose={reload} />}
  </div>;
}
