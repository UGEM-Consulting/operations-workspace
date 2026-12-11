'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CircleCheck, RefreshCw, X } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Input } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { errorMessage, mutate } from '@/lib/client-api';
import { failureWords, type GoogleSettings, type GoogleTest } from './types';

const STEP: Record<string, [string, string]> = {
  SIGN_IN: ['Signed in to Google', 'The service account key was accepted.'],
  READ_USERS: ['Read users across the domain', 'Every unit, with only the fields the checks use.'],
  READ_GROUP: ['Read the Dispatch group', 'Its direct members.'],
};

/**
 * Admin › Settings › Google Workspace (section 71: GoogleSettingsScreen, GoogleSettingsTestScreen, GoogleSettingsPhoneScreen).
 * The read-only checks, Sign in with Google and the one-click actions (part 3, approved Dec 11, 2026), each with its switch;
 * auto-reply isn't built. The key lives only in the API's secret settings and is never shown.
 */
export function GoogleSettingsView({ settings }: { settings: GoogleSettings }) {
  const router = useRouter(), toast = useToast();
  const [checksOn, setChecksOn] = useState(settings.checksOn), [group, setGroup] = useState(settings.dispatchGroup ?? '');
  const [signInOn, setSignInOn] = useState(settings.signIn?.on ?? false);
  const actions = settings.actions;
  const [actionsOn, setActionsOn] = useState(actions?.on ?? false), [licenses, setLicenses] = useState(!!actions?.licensesConfirmedAt), [forwardingOff, setForwardingOff] = useState(!!actions?.forwardingOffConfirmedAt);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [test, setTest] = useState<GoogleTest | null>(null);
  const changed = checksOn !== settings.checksOn || (group.trim().toLowerCase() || null) !== settings.dispatchGroup || (!!settings.signIn && signInOn !== settings.signIn.on)
    || (!!actions && (actionsOn !== actions.on || licenses !== !!actions.licensesConfirmedAt || forwardingOff !== !!actions.forwardingOffConfirmedAt));
  async function save() {
    setBusy(true); setError('');
    try { await mutate('google/settings', 'PATCH', { version: settings.version, checksOn, dispatchGroup: group.trim() || null, ...(settings.signIn ? { signInOn } : {}),
      ...(actions ? { actionsOn, licensesConfirmed: licenses, forwardingOffConfirmed: forwardingOff } : {}) }); toast({ title: 'Google settings saved' }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Couldn’t save. Try again.')); }
    finally { setBusy(false); }
  }
  async function runTest() {
    setBusy(true); setError('');
    try { setTest(await mutate<GoogleTest>('google/settings/test', 'POST')); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Couldn’t test the connection. Try again.')); }
    finally { setBusy(false); }
  }
  const lastTest = settings.lastTest;
  const testOk = lastTest ? lastTest.steps.every(step => step.ok) : null;
  return <div className="space-y-6">
    <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy || !settings.connected} onClick={() => void runTest()}><RefreshCw aria-hidden="true" className="size-4"/>{busy && !changed ? 'Testing…' : 'Test connection'}</Button></div>
    {!settings.connected && <Alert tone="info" title="Not connected">Add the service account key (GOOGLE_SERVICE_ACCOUNT_KEY_BASE64) and the company domain (GOOGLE_WORKSPACE_DOMAIN) in the API’s secret settings on Render, then deploy. The key is never shown here. docs/google-workspace-plan.md lists the Google-side setup.</Alert>}
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <Card><CardHeader title="Connection" actions={<Badge tone={settings.connected ? (settings.lastFailureCode ? 'warning' : 'success') : 'neutral'} label={settings.connected ? (settings.lastFailureCode ? 'Last read failed' : 'Connected') : 'Not connected'}/>}/>
        <CardBody><DescriptionList layout="rows" items={[
          { label: 'Domain', value: settings.domain ? `${settings.domain} only. Other MCs’ emails are in separate Google accounts and stay by hand` : 'Not set' },
          { label: 'Service account', value: settings.serviceAccount ? `${settings.serviceAccount} (a custom admin role; no robot user)` : 'Not set' },
          { label: 'May read', value: 'Every user and the Dispatch group’s members' },
          { label: 'May change', value: actions?.on ? 'Users in /Dispatch, /Support and /Leavers only, when IT presses a button (never groups or Gmail)' : 'Nothing while the actions are off' },
          { label: 'Credentials', value: 'Key in Render’s secret settings (never shown here); Google expires it after 90 days' },
          { label: 'Last test', value: settings.lastTestAt ? <><LocalTime iso={settings.lastTestAt}/> · {testOk ? 'everything worked' : 'something failed'}</> : 'Not tested yet' },
          { label: 'Last read', value: settings.lastReadAt ? <><LocalTime iso={settings.lastReadAt}/> · {settings.lastFailureCode ? failureWords(settings.lastFailureCode) : `${settings.lastReadUsers ?? settings.users} users`}</> : 'Not read yet' },
        ]}/></CardBody></Card>
      <Card><CardHeader title="Parts" description="Each part has its own switch and its own approval. Auto-reply isn’t built."/>
        <CardBody className="space-y-4">
          <Switch id="google-checks" label="Read-only checks" description="Every hour 7 AM to 7 PM Eastern, and when a checklist opens. Shows what Google says; never changes a step or Google." checked={checksOn} disabled={busy || (!checksOn && !settings.connected)} onCheckedChange={on => { setChecksOn(on); if (!on) setActionsOn(false); }}/>
          <Input id="google-group" label="Dispatch group" placeholder={settings.domain ? `dispatch@${settings.domain}` : 'dispatch@…'} value={group} onChange={event => setGroup(event.currentTarget.value)}
            hint="The group the checklists’ Dispatch group step means. Leave empty to skip the group checks." disabled={busy}/>
          {settings.groupFailureCode && settings.dispatchGroup && <Notice message={`The last read couldn’t read this group: ${failureWords(settings.groupFailureCode)}. Users were still read.`} error/>}
          {settings.signIn && <div className="space-y-2 border-t border-border pt-4">
            <Switch id="google-sign-in" label="Sign in with Google" description="Staff sign in with the company Google account they linked in Account security; two-step verification still applies. Never creates an account or changes a role."
              checked={signInOn} disabled={busy || (!signInOn && !settings.signIn.configured)} onCheckedChange={setSignInOn}/>
            <p className="text-[13px] text-muted-foreground">{settings.signIn.configured
              ? <>OAuth client set up. Its redirect {settings.signIn.redirectUris.length === 1 ? 'URI' : 'URIs, one per web address'}: {settings.signIn.redirectUris.map((uri, index) => <span key={uri}>{index ? ', ' : ''}<code className="break-all">{uri}</code></span>)}. {settings.signIn.linked} {settings.signIn.linked === 1 ? 'person has' : 'people have'} linked Google.</>
              : <>Not set up: add the OAuth client (GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET) in the API’s secret settings, with the redirect {settings.signIn.redirectUris.length === 1 ? 'URI' : 'URIs'} {settings.signIn.redirectUris.map((uri, index) => <span key={uri}>{index ? ', ' : ''}<code className="break-all">{uri}</code></span>)}.</>}</p>
          </div>}
          {actions && <div className="space-y-3 border-t border-border pt-4">
            <Switch id="google-actions" label="One-click actions" description="Buttons on IT’s checklists: Create, Archive or Suspend, Restore, and Sign out and set a new password for a kept email. Nothing runs by itself; each asks first and is recorded. Needs the read-only checks on."
              checked={actionsOn} disabled={busy || (!actionsOn && (!settings.connected || !checksOn))} onCheckedChange={setActionsOn}/>
            <p className="text-[13px] text-muted-foreground">Google can’t show these two settings, so an administrator confirms them:</p>
            <Checkbox id="google-licenses" label="/Dispatch and /Support give licenses automatically" description={actions.licensesConfirmedAt ? <>Confirmed <LocalTime iso={actions.licensesConfirmedAt}/>{actions.licensesConfirmedBy ? ` by ${actions.licensesConfirmedBy}` : ''}. Create in Google waits for this.</> : 'Create in Google waits for this.'} checked={licenses} disabled={busy} onChange={event => setLicenses(event.currentTarget.checked)}/>
            <Checkbox id="google-forwarding" label="Automatic forwarding to outside addresses is off for the domain" description={actions.forwardingOffConfirmedAt ? <>Confirmed <LocalTime iso={actions.forwardingOffConfirmedAt}/>{actions.forwardingOffConfirmedBy ? ` by ${actions.forwardingOffConfirmedBy}` : ''}.</> : 'Admin console › Apps › Gmail › End user access.'} checked={forwardingOff} disabled={busy} onChange={event => setForwardingOff(event.currentTarget.checked)}/>
          </div>}
          <p className="text-sm text-muted-foreground">Not built yet: Delete with moving Drive files, and auto-reply during leave. Not offered: forwarding and Dispatch group changes, which Google can’t limit to our people or group.</p>
          <Notice message={error} error/>
          <div className="flex flex-wrap items-center gap-3"><Button disabled={busy || !changed} onClick={() => void save()}>{busy && changed ? 'Saving…' : 'Save'}</Button>
            {settings.updatedAt && <span className="text-xs text-muted-foreground">Changed <LocalTime iso={settings.updatedAt}/>{settings.updatedBy ? ` by ${settings.updatedBy}` : ''}</span>}</div>
        </CardBody></Card>
    </div>
    <p className="text-sm text-muted-foreground">Only administrators change this. Each change is a staff security event (which setting, and who). Only the checklists’ buttons change Google, never this page.</p>
    {test && <Dialog open size="sm" onClose={() => setTest(null)} protectChanges={false} title="Test connection" description="Asked Google as the workspace’s service account. Nothing was changed." closeLabel="Close">
      <ul className="space-y-3">{test.steps.map(step => <li key={step.key} className="flex gap-3">
        {step.ok ? <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success"/> : <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger"/>}
        <span className="text-sm"><span className="font-medium">{STEP[step.key]?.[0] ?? step.key}</span>{step.ok ? '' : ': failed'}
          <span className="block text-muted-foreground">{step.ok ? `${STEP[step.key]?.[1] ?? ''}${step.count !== undefined ? ` ${step.count} found.` : ''}` : failureWords(step.code)}</span></span></li>)}</ul>
    </Dialog>}
  </div>;
}
