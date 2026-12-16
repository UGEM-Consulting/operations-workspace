'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Link from 'next/link';
import { CircleCheck, RefreshCw, X } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Input } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { Disclosure } from '@/components/ui/disclosure';
import { Switch } from '@/components/ui/switch';
import { errorMessage, mutate } from '@/lib/client-api';
import { failureWords, type GoogleSettings, type GoogleTest } from './types';
import { UnsavedMark, useSettingsPart } from '@/features/settings/save-bar';

const STEP: Record<string, [string, string]> = {
  SIGN_IN: ['Signed in to Google', 'The service account key was accepted.'],
  READ_USERS: ['Read users across the domain', 'Every unit, with only the fields the checks use.'],
  READ_GROUP: ['Read the Dispatch group', 'Its direct members.'],
};

/**
 * Settings › Google Workspace › Main company (sections 71 and 78). The read-only checks, the Dispatch group and the one-click
 * actions with the two confirmations are one part of the page's form; Sign in with Google is turned on and off on Settings ›
 * Sign-in. The key lives only in the API's secret settings and is never shown.
 */
export function GoogleSettingsView({ settings }: { settings: GoogleSettings }) {
  const router = useRouter();
  const actions = settings.actions;
  const initial = () => ({ checksOn: settings.checksOn, group: settings.dispatchGroup ?? '', actionsOn: actions?.on ?? false, licenses: !!actions?.licensesConfirmedAt, forwardingOff: !!actions?.forwardingOffConfirmedAt });
  const [form, setForm] = useState(initial);
  const patch = (next: Partial<ReturnType<typeof initial>>) => setForm(current => ({ ...current, ...next }));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [test, setTest] = useState<GoogleTest | null>(null);
  const changes = +(form.checksOn !== settings.checksOn) + +((form.group.trim().toLowerCase() || null) !== settings.dispatchGroup)
    + (actions ? +(form.actionsOn !== actions.on) + +(form.licenses !== !!actions.licensesConfirmedAt) + +(form.forwardingOff !== !!actions.forwardingOffConfirmedAt) : 0);
  useSettingsPart({ label: 'Google Workspace', order: 10, changes, discard: () => setForm(initial()),
    save: () => mutate('google/settings', 'PATCH', { version: settings.version, checksOn: form.checksOn, dispatchGroup: form.group.trim() || null,
      ...(actions ? { actionsOn: form.actionsOn, licensesConfirmed: form.licenses, forwardingOffConfirmed: form.forwardingOff } : {}) }).then(() => undefined) });
  async function runTest() {
    setBusy(true); setError('');
    try { setTest(await mutate<GoogleTest>('google/settings/test', 'POST')); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Couldn’t test the connection. Try again.')); }
    finally { setBusy(false); }
  }
  const lastTest = settings.lastTest;
  const testOk = lastTest ? lastTest.steps.every(step => step.ok) : null;
  return <div className="space-y-6">
    {!settings.connected && <Alert tone="info" title="Not connected">Add the service account key (GOOGLE_SERVICE_ACCOUNT_KEY_BASE64) and the company domain (GOOGLE_WORKSPACE_DOMAIN) in the API’s secret settings on Render, then deploy. The key is never shown here. docs/google-workspace-plan.md lists the Google-side setup.</Alert>}
    <Card><CardHeader title={<>Checks<UnsavedMark show={+(form.checksOn !== settings.checksOn) + +((form.group.trim().toLowerCase() || null) !== settings.dispatchGroup) > 0}/></>}
      description={<>Reads Google every hour from 7 AM to 7 PM Eastern and when a checklist opens. Never changes Google. {settings.connected ? <Badge tone={settings.lastFailureCode ? 'warning' : 'success'} label={settings.lastFailureCode ? 'Last read failed' : 'Connected'}/> : null}</>}
      actions={<Button size="sm" variant="outline" disabled={busy || !settings.connected} onClick={() => void runTest()}><RefreshCw aria-hidden="true" className="size-4"/>{busy ? 'Testing…' : 'Test connection'}</Button>}/>
      <CardBody className="space-y-4">
        <Switch id="google-checks" label="Read-only checks" description="Shows what Google says on IT’s checklists and in Compared with Google. Turning it off turns one-click actions off too." checked={form.checksOn}
          disabled={!form.checksOn && !settings.connected} onCheckedChange={on => patch(on ? { checksOn: true } : { checksOn: false, actionsOn: false })}/>
        <Input id="google-group" label="Dispatch group" placeholder={settings.domain ? `dispatch@${settings.domain}` : 'dispatch@…'} value={form.group} onChange={event => patch({ group: event.currentTarget.value })}
          hint="The group the checklists’ Dispatch group step means. Empty skips the group checks."/>
        {settings.groupFailureCode && settings.dispatchGroup && <Notice message={`The last read couldn’t read this group: ${failureWords(settings.groupFailureCode)}. Users were still read.`} error/>}
        <Notice message={error} error/>
      </CardBody></Card>
    {settings.signIn && <Card><CardHeader className="pb-4" title="Sign in with Google" description={`${settings.signIn.on ? 'On' : 'Off'} · ${settings.signIn.linked} ${settings.signIn.linked === 1 ? 'person has' : 'people have'} linked Google. Turned on and off on Sign-in, with the other Google accounts.`}
      actions={<Button asChild size="sm" variant="ghost"><Link href="/settings/sign-in">Change on Sign-in</Link></Button>}/></Card>}
    {actions && <Card><CardHeader title={<>One-click actions<UnsavedMark show={+(form.actionsOn !== actions.on) + +(form.licenses !== !!actions.licensesConfirmedAt) + +(form.forwardingOff !== !!actions.forwardingOffConfirmedAt) > 0}/></>}
      description="Buttons on IT’s checklists that change Google: Create, Archive or Suspend, Restore, and a new password for a kept email. Nothing runs by itself; each asks first and is recorded."/>
      <CardBody className="space-y-4">
        <Switch id="google-actions" label="One-click actions on IT checklists" description="Needs the read-only checks on." checked={form.actionsOn} disabled={!form.actionsOn && (!settings.connected || !form.checksOn)} onCheckedChange={on => patch({ actionsOn: on })}/>
        <fieldset className="space-y-3 border-t border-border pt-4"><legend className="text-sm font-medium">Before Create in Google</legend>
          <p className="text-sm text-muted-foreground">Google can’t show these two settings, so you confirm them. Create waits for both.</p>
          <Checkbox id="google-licenses" label="/Dispatch and /Support give licenses automatically" description={actions.licensesConfirmedAt ? <>Confirmed <LocalTime iso={actions.licensesConfirmedAt}/>{actions.licensesConfirmedBy ? ` by ${actions.licensesConfirmedBy}` : ''}.</> : 'Not confirmed yet.'} checked={form.licenses} onChange={event => patch({ licenses: event.currentTarget.checked })}/>
          <Checkbox id="google-forwarding" label="Automatic forwarding to outside addresses is off for the domain" description={actions.forwardingOffConfirmedAt ? <>Confirmed <LocalTime iso={actions.forwardingOffConfirmedAt}/>{actions.forwardingOffConfirmedBy ? ` by ${actions.forwardingOffConfirmedBy}` : ''}.</> : 'Admin console › Apps › Gmail › End user access.'} checked={form.forwardingOff} onChange={event => patch({ forwardingOff: event.currentTarget.checked })}/>
        </fieldset>
      </CardBody></Card>}
    <Disclosure title="Technical details" summary="Service account, key, what it may read and change, sign-in addresses">
      <div className="pt-2"><DescriptionList layout="rows" items={[
        { label: 'Domain', value: settings.domain ? `${settings.domain} only. Other MCs’ emails are in separate Google accounts and stay by hand` : 'Not set' },
        { label: 'Service account', value: settings.serviceAccount ? `${settings.serviceAccount} (a custom admin role; no robot user)` : 'Not set' },
        { label: 'May read', value: 'Every user and the Dispatch group’s members' },
        { label: 'May change', value: actions?.on ? 'Users in /Dispatch, /Support and /Leavers only, when IT presses a button (never groups or Gmail)' : 'Nothing while the actions are off' },
        { label: 'Key', value: 'In the server’s secret settings (never shown here); Google expires it after 90 days' },
        ...(settings.signIn ? [{ label: 'Sign-in client', value: settings.signIn.configured ? <>Set up. Its redirect {settings.signIn.redirectUris.length === 1 ? 'address' : 'addresses'}: {settings.signIn.redirectUris.map((uri, index) => <span key={uri}>{index ? ', ' : ''}<code className="break-all">{uri}</code></span>)}</>
          : <>Not set up: GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in the server’s secret settings, with the redirect {settings.signIn.redirectUris.map((uri, index) => <span key={uri}>{index ? ', ' : ''}<code className="break-all">{uri}</code></span>)}</> }] : []),
        { label: 'Last test', value: settings.lastTestAt ? <><LocalTime iso={settings.lastTestAt}/> · {testOk ? 'everything worked' : 'something failed'}</> : 'Not tested yet' },
        { label: 'Last read', value: settings.lastReadAt ? <><LocalTime iso={settings.lastReadAt}/> · {settings.lastFailureCode ? failureWords(settings.lastFailureCode) : `${settings.lastReadUsers ?? settings.users} users`}</> : 'Not read yet' },
        ...(settings.updatedAt ? [{ label: 'Last changed', value: <><LocalTime iso={settings.updatedAt}/>{settings.updatedBy ? ` by ${settings.updatedBy}` : ''}</> }] : []),
      ]}/></div>
    </Disclosure>
    <p className="text-sm text-muted-foreground">Each change is a staff security event (which setting, and who). Only the checklists’ buttons change Google, never this page. Not built: Delete with moving Drive files, and auto-reply during leave.</p>
    {test && <Dialog open size="sm" onClose={() => setTest(null)} protectChanges={false} title="Test connection" description="Asked Google as the workspace’s service account. Nothing was changed." closeLabel="Close">
      <ul className="space-y-3">{test.steps.map(step => <li key={step.key} className="flex gap-3">
        {step.ok ? <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success"/> : <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger"/>}
        <span className="text-sm"><span className="font-medium">{STEP[step.key]?.[0] ?? step.key}</span>{step.ok ? '' : ': failed'}
          <span className="block text-muted-foreground">{step.ok ? `${STEP[step.key]?.[1] ?? ''}${step.count !== undefined ? ` ${step.count} found.` : ''}` : failureWords(step.code)}</span></span></li>)}</ul>
    </Dialog>}
  </div>;
}
