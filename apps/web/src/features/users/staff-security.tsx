'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Ellipsis } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { Alert, Notice } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/field';
import { Table } from '@/components/ui/table';
import { Person } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/status-badge';
import { LocalTime } from '@/components/ui/local-time';
import { useToast } from '@/components/ui/toast';
import { mutate } from '@/lib/client-api';
import type { StaffSecurity } from '@/lib/api-schemas';
import { resetWords } from './reset-words';

type Person = StaffSecurity['people'][number];
const ROLE: Record<string, string> = { SYSTEM_ADMIN: 'Administrator', DISPATCHER_MANAGER: 'Dispatch manager', IT_SPECIALIST: 'IT specialist', TEAM_LEAD: 'Team lead', SAFETY_MANAGER: 'Safety Director',
  SAFETY_LEAD: 'Safety lead', SAFETY_STAFF: 'Safety Manager', VIEWER: 'View only', GENERAL_MANAGER: 'General manager', INSURANCE_CLAIMS_MANAGER: 'Claims manager' };
// What happened, in words; an event kind this page doesn't know shows as recorded.
const EVENT: Record<string, string> = { MFA_ENROLLED: 'Two-step verification set up', MFA_DISABLED: 'Two-step verification turned off', MFA_RESET_BY_ADMIN: 'Two-step verification reset',
  MFA_RECOVERY_CODE_USED: 'Recovery code used', MFA_RECOVERY_CODES_REGENERATED: 'New recovery codes', MFA_LOCKED_OUT: 'Locked out after wrong codes', MFA_UNLOCKED: 'Unlocked by an administrator', EMERGENCY_SIGN_IN: 'Emergency administrator signed in',
  MFA_POLICY_CHANGED: 'Two-step requirement changed', MFA_AUTHENTICATOR_REPLACED: 'New authenticator', USER_CREATED: 'Account created', USER_ROLE_CHANGED: 'Role changed', USER_STATUS_CHANGED: 'Turned on or off',
  USER_EMAIL_CHANGED: 'Email changed', USER_NAME_CHANGED: 'Name changed', USER_PASSWORD_SET: 'Password set by an administrator', PASSWORD_CHANGED: 'Password changed', USER_EMERGENCY_CHANGED: 'Emergency account changed',
  USER_VIEW_ACCESS_CHANGED: 'View-only access changed', GOOGLE_LINKED: 'Google account linked', GOOGLE_UNLINKED: 'Google account unlinked', GOOGLE_SIGN_IN_REFUSED: 'Google sign-in refused', TRUSTED_DEVICE_ADDED: 'Device trusted', TRUSTED_DEVICE_USED: 'Signed in on a trusted device', TRUSTED_DEVICE_FORGOTTEN: 'Trusted devices forgotten', GOOGLE_SETTINGS_CHANGED: 'Google Workspace settings changed', RC_SETTINGS_CHANGED: 'RingCentral settings changed', GOOGLE_CONNECTION_ADDED: 'MC Google account connected', GOOGLE_CONNECTION_KEY_REPLACED: 'MC Google key replaced', GOOGLE_CONNECTION_CHANGED: 'MC Google settings changed', GOOGLE_CONNECTION_REMOVED: 'MC Google account removed',
  STAFF_SIGNATURE_SAVED: 'Signature saved', STAFF_SIGNATURE_DELETED: 'Signature deleted', STAFF_SIGNATURE_CLEARED: 'Signature cleared', GOOGLE_GROUP_CHANGED: 'Dispatch group Add or Remove pressed (Compared with Google)' };
const name = (person: Person) => `${person.firstName} ${person.lastName}`;

/**
 * Section 67: sign-ins, two-step verification, trusted devices and the security history for every staff account. Unlock
 * clears a lockout early (never your own; the lock count stays); Forget devices makes them enter a code next time. Section 78
 * moved Reset two-step verification and Unlink Google here from Settings: each row's menu holds the actions that apply to it.
 */
type Kind = 'unlock' | 'forget' | 'reset' | 'unlink';
export function StaffSecurityPage({ data, google, currentUserId }: { data: StaffSecurity; google: Record<string, { emailDiffers: boolean }> | null; currentUserId: string }) {
  const router = useRouter(), toast = useToast();
  const [action, setAction] = useState<{ kind: Kind; person: Person } | null>(null);
  const [checked, setChecked] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState('');
  const locked = data.people.filter(person => person.lockedUntil);
  const missing = data.people.filter(person => person.required && !person.method && person.status === 'ACTIVE');
  const open = (kind: Kind, person: Person) => { setAction({ kind, person }); setChecked(false); setError(''); };
  // Each menu item shows only when it applies; never on your own row (use Account security).
  const menu = (person: Person): MenuEntry[] => person.id === currentUserId ? [] : [
    ...(person.lockedUntil ? [{ label: 'Unlock…', onSelect: () => open('unlock', person) }] : []),
    ...(person.devices ? [{ label: 'Forget devices', onSelect: () => open('forget', person) }] : []),
    ...(person.method ? [{ label: 'Reset two-step verification…', danger: true, onSelect: () => open('reset', person) }] : []),
    ...(google?.[person.id] ? [{ label: 'Unlink Google…', danger: true, onSelect: () => open('unlink', person) }] : [])];
  async function confirm() {
    if (!action) return;
    setPending(true); setError('');
    const { kind, person } = action;
    try {
      // Reset and Unlink keep the calls and words Settings used (section 71 and the MFA reset).
      if (kind === 'reset') await mutate(`users/${person.id}/mfa/reset`, 'POST');
      else if (kind === 'unlink') await mutate(`users/${person.id}/google/unlink`, 'POST', {});
      else await mutate(kind === 'unlock' ? `users/${person.id}/mfa/unlock` : `users/${person.id}/devices/forget-all`, 'POST', { confirmed: true });
      toast({ title: { unlock: `${name(person)} is unlocked`, forget: `${name(person)}’s trusted devices are forgotten`, reset: 'Two-step verification reset', unlink: 'Google unlinked' }[kind],
        description: { unlock: 'They can enter their code again. A new lock would last an hour.', forget: 'They enter a code at their next sign-in.', reset: resetWords(person, name(person)).toast, unlink: `${person.email} signs in with their password.` }[kind] });
      setAction(null); router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Request failed'); }
    finally { setPending(false); }
  }
  return <div className="space-y-6">
    {locked.map(person => <Alert key={person.id} tone="danger" title={`${name(person)} is locked out after wrong codes`}
      action={person.id !== currentUserId ? <Button size="sm" variant="outline" onClick={() => open('unlock', person)}>Unlock</Button> : undefined}>
      <p>The lock ends at <LocalTime iso={person.lockedUntil!} format="time" />. Unlock only after checking with them that the tries were theirs.{person.id === currentUserId ? ' You can’t unlock your own account: wait until the lock ends, or ask another administrator.' : ''}</p></Alert>)}
    {missing.length > 0 && <Alert tone="warning" title={`${missing.length} ${missing.length === 1 ? 'person is' : 'people are'} required to use two-step verification and haven’t set it up`}>
      <p>{missing.map(name).join(', ')}. Their next sign-in asks them to set it up.</p></Alert>}
    <Card>
      <CardHeader title="People" description="Each person’s second step, trusted devices and last sign-in. Never codes, passwords or devices’ details." />
      <Table caption="Staff security" rows={data.people} rowKey={person => person.id} className="mt-3 border-t border-border" columns={[
        { key: 'person', label: 'Person', primary: true, cell: person => <Person name={name(person)} secondary={person.email} /> },
        { key: 'role', label: 'Role', hideBelow: 'md', cell: person => <span className="flex flex-wrap items-center gap-2">{ROLE[person.role] ?? person.role}{person.emergency && <Badge label="Emergency account" tone="warning" />}{person.status !== 'ACTIVE' && <Badge label="Off" tone="neutral" />}</span> },
        { key: 'mfa', label: 'Two-step', cell: person => person.method ? <Badge label={person.method === 'EMAIL' ? 'Email codes' : 'Authenticator'} tone="success" /> : <Badge label={person.required ? 'Required, not set up' : 'Off'} tone={person.required ? 'danger' : 'neutral'} /> },
        { key: 'devices', label: 'Trusted devices', hideBelow: 'lg', cell: person => person.devices ? person.devices : <span className="text-muted-foreground">None</span> },
        ...(google ? [{ key: 'google', label: 'Google', hideBelow: 'md' as const, cell: (person: Person) => google[person.id] ? <Badge label={google[person.id].emailDiffers ? 'Linked · email differs' : 'Linked'} tone="success" /> : null }] : []),
        { key: 'last', label: 'Last sign-in', nowrap: true, muted: true, cell: person => person.lastLoginAt ? <LocalTime iso={person.lastLoginAt} format="date" /> : 'Never' },
        { key: 'action', label: 'Actions', srOnly: true, action: true, align: 'right', cell: person => { const items = menu(person);
          return items.length ? <DropdownMenu label={`Actions for ${name(person)}`} triggerIcon={Ellipsis} triggerVariant="ghost" align="end" items={items} /> : null; } },
      ]} />
    </Card>
    <Card>
      <CardHeader title="Security history" description="The latest 100 events: what happened, to which account and who did it." />
      <Table caption="Security history" rows={data.events} rowKey={event => event.id} className="mt-3 border-t border-border" columns={[
        { key: 'when', label: 'When', nowrap: true, muted: true, cell: event => <LocalTime iso={event.createdAt} format="datetime" /> },
        { key: 'what', label: 'What', primary: true, cell: event => EVENT[event.type] ?? 'Recorded' },
        { key: 'account', label: 'Account', cell: event => event.account ?? '—' },
        { key: 'by', label: 'By', hideBelow: 'md', muted: true, cell: event => event.actor ?? '—' },
      ]} />
    </Card>
    {action && (action.kind === 'reset' || action.kind === 'unlink') && <Dialog open size="sm" tone="danger" onClose={() => setAction(null)} busy={pending} protectChanges={false}
      title={action.kind === 'reset' ? 'Reset two-step verification?' : 'Unlink Google?'}
      description={action.kind === 'reset' ? resetWords(action.person, name(action.person)).dialog : `${name(action.person)} will be signed out everywhere and sign in with their password until they link Google again.`}
      actions={<Button variant="destructive" disabled={pending} onClick={() => void confirm()}>{pending ? (action.kind === 'reset' ? 'Resetting…' : 'Unlinking…') : action.kind === 'reset' ? 'Reset two-step verification' : 'Unlink Google'}</Button>}>
      <div className="space-y-3 text-sm"><p>{action.kind === 'reset' ? 'Do this only after confirming who they are outside this app, for example by phone or in person, when they lost their phone and their recovery codes. If someone else may know their password, reset it in Staff accounts first: two-step verification is what keeps them out.' : 'Their workspace account stays as it is; only signing in with Google stops.'}</p><Notice message={error} error /></div>
    </Dialog>}
    {action && (action.kind === 'unlock' || action.kind === 'forget') && <Dialog open size="sm" tone={action.kind === 'unlock' ? undefined : 'danger'} onClose={() => setAction(null)} busy={pending} protectChanges={false}
      title={action.kind === 'unlock' ? `Unlock ${name(action.person)}?` : `Forget ${name(action.person)}’s trusted devices?`}
      description={action.kind === 'unlock' ? 'They can try their code again at once. The wrong tries stay in the history, and a new lock would last an hour.' : 'They enter a code at their next sign-in on each device. Nobody is signed out.'}
      actions={<Button disabled={!checked || pending} onClick={() => void confirm()}>{pending ? 'Saving…' : action.kind === 'unlock' ? 'Unlock' : 'Forget devices'}</Button>}>
      <div className="space-y-3 text-sm">
        <Checkbox label={`I checked with ${action.person.firstName} by phone or in person`} checked={checked} onChange={event => setChecked(event.currentTarget.checked)} />
        <p className="text-muted-foreground">Recorded as done by you.</p><Notice message={error} error /></div>
    </Dialog>}
  </div>;
}
