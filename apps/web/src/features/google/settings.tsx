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
import { useToast } from '@/components/ui/toast';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { failureWords, type GoogleSettings, type GoogleTest } from './types';
import { UnsavedMark, useSettingsPart } from '@/features/settings/save-bar';
import { DangerRow, DangerZone } from '@/features/settings/danger-zone';
import { useTurningOffQuestion } from '@/features/settings/turning-off';
import { partsWords } from '@/features/settings/turning-off-words';

const STEP: Record<string, [string, string]> = {
  SIGN_IN: ['Signed in to Google', 'The service account key was accepted.'],
  READ_USERS: ['Read users across the domain', 'Every unit, with only the fields the checks use.'],
  READ_GROUP: ['Read the Dispatch group', 'Its direct members.'],
  MANAGE_GROUP: ['Manage the Dispatch group', 'The service account is a Manager of the group: the group buttons are on with one-click actions.'],
};
/** Section 83: the group step is optional; failing it leaves the group by hand and never fails the connection. */
const OPTIONAL = new Set(['MANAGE_GROUP']);

/**
 * Settings › Google Workspace › Main company (sections 71 and 78). The read-only checks, the Dispatch group and the one-click
 * actions with the two confirmations are one part of the page's form; Sign in with Google is turned on and off on Settings ›
 * Sign-in. The key lives only in the API's secret settings and is never shown.
 */
export function GoogleSettingsView({ settings }: { settings: GoogleSettings }) {
  const router = useRouter();
  const actions = settings.actions;
  const initial = () => ({ checksOn: settings.checksOn, group: settings.dispatchGroup ?? '', licenses: !!actions?.licensesConfirmedAt, forwardingOff: !!actions?.forwardingOffConfirmedAt });
  const [form, setForm] = useState(initial);
  const patch = (next: Partial<ReturnType<typeof initial>>) => setForm(current => ({ ...current, ...next }));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [test, setTest] = useState<GoogleTest | null>(null);
  const changes = +(form.checksOn !== settings.checksOn) + +((form.group.trim().toLowerCase() || null) !== settings.dispatchGroup)
    + (actions ? +(form.licenses !== !!actions.licensesConfirmedAt) + +(form.forwardingOff !== !!actions.forwardingOffConfirmedAt) : 0);
  // Turning the checks off: whose accounts the workspace stops seeing, asked at Save changes (RegisterSaysChecksOffScreen).
  const { waiting, confirm, describedBy, readAgain } = useTurningOffQuestion({ path: settings.checksOn && !form.checksOn ? 'google/main/checks' : null, service: 'GOOGLE', also: partsWords({ actions: !!actions?.on, signIn: false }, null) });
  useSettingsPart({ label: 'Google Workspace', order: 10, changes, discard: () => setForm(initial()), waiting, readAgain, confirm, confirmWords: { title: 'Turn off Google checks?', action: 'Turn off', description: 'The main company’s Google account', describedBy },
    save: () => mutate('google/settings', 'PATCH', { version: settings.version, checksOn: form.checksOn, dispatchGroup: form.group.trim() || null,
      // The actions switch is in the Danger zone; the form sends it as saved, except that turning the checks off turns it off (as the API does).
      ...(actions ? { actionsOn: actions.on && form.checksOn, licensesConfirmed: form.licenses, forwardingOffConfirmed: form.forwardingOff } : {}) }).then(() => undefined) });
  async function runTest() {
    setBusy(true); setError('');
    try { setTest(await mutate<GoogleTest>('google/settings/test', 'POST')); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Couldn’t test the connection. Try again.')); }
    finally { setBusy(false); }
  }
  const lastTest = settings.lastTest;
  const testOk = lastTest ? lastTest.steps.filter(step => !OPTIONAL.has(step.key)).every(step => step.ok) : null;
  const groupManaged = !!actions?.groupManagePassedAt;
  return <div className="space-y-6">
    {!settings.connected && <Alert tone="info" title="Not connected">Add the service account key (GOOGLE_SERVICE_ACCOUNT_KEY_BASE64) and the company domain (GOOGLE_WORKSPACE_DOMAIN) in the API’s secret settings on Render, then deploy. The key is never shown here. docs/google-workspace-plan.md lists the Google-side setup.</Alert>}
    <Card><CardHeader title={<>Checks<UnsavedMark show={+(form.checksOn !== settings.checksOn) + +((form.group.trim().toLowerCase() || null) !== settings.dispatchGroup) > 0}/></>}
      description={<>Reads Google every hour from 7 AM to 7 PM Eastern and when a checklist opens. Never changes Google. {settings.connected ? <Badge tone={settings.lastFailureCode ? 'warning' : 'success'} label={settings.lastFailureCode ? 'Last read failed' : 'Connected'}/> : null}</>}
      actions={<Button size="sm" variant="outline" disabled={busy || !settings.connected} onClick={() => void runTest()}><RefreshCw aria-hidden="true" className="size-4"/>{busy ? 'Testing…' : 'Test connection'}</Button>}/>
      <CardBody className="space-y-4">
        <Switch id="google-checks" label="Read-only checks" description="Shows what Google says on IT’s checklists and in Compared with Google. Turning it off turns one-click actions off too." checked={form.checksOn}
          disabled={!form.checksOn && !settings.connected} onCheckedChange={on => patch({ checksOn: on })}/>
        <Input id="google-group" label="Dispatch group" placeholder={settings.domain ? `dispatch@${settings.domain}` : 'dispatch@…'} value={form.group} onChange={event => patch({ group: event.currentTarget.value })}
          hint="The group the checklists’ Dispatch group step means. Empty skips the group checks."/>
        {settings.groupFailureCode && settings.dispatchGroup && <Notice message={`The last read couldn’t read this group: ${failureWords(settings.groupFailureCode)}. Users were still read.`} error/>}
        <Notice message={error} error/>
      </CardBody></Card>
    {settings.signIn && <Card><CardHeader className="pb-4" title="Sign in with Google" description={`${settings.signIn.on ? 'On' : 'Off'} · ${settings.signIn.linked} ${settings.signIn.linked === 1 ? 'person has' : 'people have'} linked Google. Turned on and off on Sign-in, with the other Google accounts.`}
      actions={<Button asChild size="sm" variant="ghost"><Link href="/settings/sign-in">Change on Sign-in</Link></Button>}/></Card>}
    {actions && <Card><CardHeader title={<>Before Create in Google<UnsavedMark show={+(form.licenses !== !!actions.licensesConfirmedAt) + +(form.forwardingOff !== !!actions.forwardingOffConfirmedAt) > 0}/></>}
      description="Google can’t show these two settings, so you confirm them. Create in Google waits for both."/>
      <CardBody className="space-y-4">
        <fieldset className="space-y-3"><legend className="sr-only">Before Create in Google</legend>
          <Checkbox id="google-licenses" label="/Dispatch and /Support give licenses automatically" description={actions.licensesConfirmedAt ? <>Confirmed <LocalTime iso={actions.licensesConfirmedAt}/>{actions.licensesConfirmedBy ? ` by ${actions.licensesConfirmedBy}` : ''}.</> : 'Not confirmed yet.'} checked={form.licenses} onChange={event => patch({ licenses: event.currentTarget.checked })}/>
          <Checkbox id="google-forwarding" label="Automatic forwarding to outside addresses is off for the domain" description={actions.forwardingOffConfirmedAt ? <>Confirmed <LocalTime iso={actions.forwardingOffConfirmedAt}/>{actions.forwardingOffConfirmedBy ? ` by ${actions.forwardingOffConfirmedBy}` : ''}.</> : 'Admin console › Apps › Gmail › End user access.'} checked={form.forwardingOff} onChange={event => patch({ forwardingOff: event.currentTarget.checked })}/>
        </fieldset>
      </CardBody></Card>}
    <Disclosure title="Technical details" summary="Service account, key, what it may read and change, sign-in addresses">
      <div className="pt-2"><DescriptionList layout="rows" items={[
        { label: 'Domain', value: settings.domain ? `${settings.domain} only. Other MCs’ emails are in separate Google accounts and stay by hand` : 'Not set' },
        { label: 'Service account', value: settings.serviceAccount ? `${settings.serviceAccount} (a custom admin role; no robot user)` : 'Not set' },
        { label: 'May read', value: 'Every user and the Dispatch group’s members' },
        { label: 'May change', value: actions?.on ? `Users in /Dispatch, /Support and /Leavers${groupManaged && settings.dispatchGroup ? `, and members of ${settings.dispatchGroup} (as its Manager)` : ''} only, when IT presses a button (never other groups or Gmail)` : 'Nothing while the actions are off' },
        // An older API sends no groupManagePassedAt: nothing is said about the group buttons then.
        ...(settings.dispatchGroup && actions && 'groupManagePassedAt' in actions ? [{ label: 'Dispatch group buttons', value: groupManaged ? <>On with one-click actions: the last test found the service account a Manager of the group (<LocalTime iso={actions.groupManagePassedAt!}/>)</> : 'By hand: the last test didn’t find the service account a Manager of the group. Add it as Manager in the Admin console, then test again.' }] : []),
        { label: 'Key', value: 'In the server’s secret settings (never shown here); Google expires it after 90 days' },
        ...(settings.signIn ? [{ label: 'Sign-in client', value: settings.signIn.configured ? <>Set up. Its redirect {settings.signIn.redirectUris.length === 1 ? 'address' : 'addresses'}: {settings.signIn.redirectUris.map((uri, index) => <span key={uri}>{index ? ', ' : ''}<code className="break-all">{uri}</code></span>)}</>
          : <>Not set up: GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in the server’s secret settings, with the redirect {settings.signIn.redirectUris.map((uri, index) => <span key={uri}>{index ? ', ' : ''}<code className="break-all">{uri}</code></span>)}</> }] : []),
        { label: 'Last test', value: settings.lastTestAt ? <><LocalTime iso={settings.lastTestAt}/> · {!testOk ? 'something failed' : lastTest!.steps.every(step => step.ok) ? 'everything worked' : 'key works; Manage the Dispatch group not confirmed (the group stays by hand)'}</> : 'Not tested yet' },
        { label: 'Last read', value: settings.lastReadAt ? <><LocalTime iso={settings.lastReadAt}/> · {settings.lastFailureCode ? failureWords(settings.lastFailureCode) : `${settings.lastReadUsers ?? settings.users} users`}</> : 'Not read yet' },
        ...(settings.updatedAt ? [{ label: 'Last changed', value: <><LocalTime iso={settings.updatedAt}/>{settings.updatedBy ? ` by ${settings.updatedBy}` : ''}</> }] : []),
      ]}/></div>
    </Disclosure>
    {actions && <MainActionsDanger settings={settings}/>}
    <p className="text-sm text-muted-foreground">Each change is a staff security event (which setting, and who). Only the checklists’ buttons change Google, never this page. Not built: Delete with moving Drive files, and auto-reply during leave.</p>
    {test && <Dialog open size="sm" onClose={() => setTest(null)} protectChanges={false} title="Test connection" description="Asked Google as the workspace’s service account. Nothing was changed." closeLabel="Close">
      <ul className="space-y-3">{test.steps.map(step => <li key={step.key} className="flex gap-3">
        {step.ok ? <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success"/> : <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger"/>}
        <span className="text-sm"><span className="font-medium">{STEP[step.key]?.[0] ?? step.key}</span>{step.ok ? '' : ': failed'}
          <span className="block text-muted-foreground">{step.ok ? `${STEP[step.key]?.[1] ?? ''}${step.count !== undefined ? ` ${step.count} found.` : ''}` : failureWords(step.code)}</span>
          {/* DispatchGroupTestMissingScreen: how to make the workspace a Manager of the group; everything else works meanwhile. */}
          {!step.ok && step.key === 'MANAGE_GROUP' && <span className="mt-1 block text-muted-foreground">Optional: everything else works and the group stays by hand. For the group buttons, enable the Cloud Identity API in the service account’s Cloud project, then in the Admin console (Directory › Groups › the Dispatch group › Members) add <code className="break-all">{settings.serviceAccount}</code> with the role Manager, and test again.</span>}</span></li>)}</ul>
    </Dialog>}
  </div>;
}

/**
 * The main company's Danger zone (section 78): one-click actions change accounts in Google, so they're turned on and off here,
 * at once, after a dialog; the other Google settings are sent as saved.
 */
function MainActionsDanger({ settings }: { settings: GoogleSettings }) {
  const router = useRouter(), toast = useToast();
  const actions = settings.actions!;
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function change() {
    setBusy(true); setError('');
    try {
      // The Dispatch group is left out, so the API keeps it as saved (sending it would re-check it against today's domain).
      await mutate('google/settings', 'PATCH', { version: settings.version, checksOn: settings.checksOn, actionsOn: !actions.on,
        licensesConfirmed: !!actions.licensesConfirmedAt, forwardingOffConfirmed: !!actions.forwardingOffConfirmedAt });
      toast({ title: actions.on ? 'One-click actions off' : 'One-click actions on' });
      setAsking(false); router.refresh();
    } catch (failure) { setError(errorMessage(failure, 'That didn’t save. Try again.')); if (failure instanceof ApiError && failure.kind === 'conflict') router.refresh(); }
    finally { setBusy(false); }
  }
  // The API refuses checks on without a connection, so with Google disconnected the actions can't be switched either way here.
  const blocked = !settings.connected && settings.checksOn ? 'Google isn’t connected: fix the connection (Technical details) first.' : actions.on ? null : !settings.connected ? 'Connect Google first.' : !settings.checksOn ? 'Turn read-only checks on first.' : null;
  return <DangerZone description="These change accounts in Google. Each asks first and takes effect at once.">
    <DangerRow id="danger-google-actions" title="One-click actions on IT checklists" state={<Badge label={actions.on ? 'On' : 'Off'} tone={actions.on ? 'success' : 'neutral'}/>}
      text="Buttons on IT’s checklists: Create, Archive or Suspend, Restore, and a new password for a kept email, in /Dispatch, /Support and /Leavers only, and adding to or removing from the Dispatch group once the test finds the workspace a Manager of it. Nothing runs by itself; each button asks and is recorded."
      blocked={blocked} action={actions.on ? 'Turn off…' : 'Turn on…'} onAction={() => { setAsking(true); setError(''); }}/>
    {asking && <Dialog open size="sm" tone={actions.on ? undefined : 'danger'} onClose={() => setAsking(false)} busy={busy} protectChanges={false}
      title={actions.on ? 'Turn off one-click actions?' : 'Turn on one-click actions?'}
      description={actions.on ? 'The buttons leave IT’s checklists at once; IT does these steps by hand in Google.' : 'IT’s checklists get buttons that change accounts in Google, at once.'}
      actions={<Button variant={actions.on ? 'default' : 'destructive'} disabled={busy} onClick={() => void change()}>{busy ? 'Saving…' : actions.on ? 'Turn off' : 'Turn on'}</Button>}>
      <div className="space-y-3 text-sm">{!actions.on && !actions.licensesConfirmedAt && <p>Create in Google still waits until you confirm licenses are given automatically (Before Create in Google).</p>}<Notice message={error} error/></div>
    </Dialog>}
  </DangerZone>;
}
