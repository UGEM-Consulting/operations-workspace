'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { CircleCheck, RefreshCw, TriangleAlert, X } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { Disclosure } from '@/components/ui/disclosure';
import { LocalTime } from '@/components/ui/local-time';
import { Switch } from '@/components/ui/switch';
import { errorMessage, mutate } from '@/lib/client-api';
import { UnsavedMark, useSettingsPart } from '@/features/settings/save-bar';
import { rcExtension, rcFailureWords, type RcSettings, type RcTest, type RcTestStep } from './types';

const count = (n: number | null | undefined, what: string) => `${n ?? 0} ${what}${n === 1 ? '' : 's'}`;

/** One Test connection step in words: its title, and the line under it (never a code). */
function stepWords(step: RcTestStep, settings: RcSettings): { title: string; line: React.ReactNode } {
  if (!step.ok && !step.warning) {
    const titles: Record<string, string> = { SIGN_IN: 'Couldn’t sign in to RingCentral', READ_USERS: 'Couldn’t read users', READ_NUMBERS: 'Couldn’t read direct numbers' };
    return { title: titles[step.key] ?? 'A step failed', line: rcFailureWords(step.code) };
  }
  switch (step.key) {
    case 'SIGN_IN': return { title: 'Signed in to RingCentral', line: <>JWT accepted for the UGEM Workspace app{settings.jwtExpiresAt ? <> · expires <LocalTime iso={settings.jwtExpiresAt} format="date"/></> : ' · it has no expiry date'}</> };
    case 'READ_USERS': return { title: 'Read users', line: settings.onlyTestUsers ? `${step.count ?? 0} of the ${settings.onlyTestUsers} test ${settings.onlyTestUsers === 1 ? 'user' : 'users'} listed for staging` : `${step.count ?? 0} users (call queues and other kinds are skipped)` };
    case 'READ_NUMBERS': return { title: 'Read direct numbers', line: `${step.count ?? 0} ${step.count === 1 ? 'number' : 'numbers'} on users${settings.onlyTestUsers ? '' : ` · ${step.companyCount ?? 0} company ${step.companyCount === 1 ? 'number' : 'numbers'}`}` };
    case 'FIELDS': return { title: 'Only the fields we keep', line: 'Contact details RingCentral sends are dropped before saving; calls, messages and recordings are never asked for' };
    case 'ROLE':
      if (step.ok) return { title: 'The integration user can only read', line: `Its role showed no permission to change users${step.extension ? ` · ext. ${step.extension}` : ''}` };
      if (step.code === 'MORE_THAN_READ') return { title: 'The integration user can do more than read', line: 'Its role can also change users. Give it only the custom role “Workspace read” in the Admin Portal; the checks work either way.' };
      return { title: 'Couldn’t check the integration user’s role', line: 'Check in the Admin Portal that it has only the custom role “Workspace read”; the checks work either way.' };
    default: return { title: step.ok ? 'Another check passed' : 'Another check failed', line: rcFailureWords(step.code) };
  }
}

/**
 * Settings › RingCentral (section 85, slice 1), in its three states: not connected (the setup steps once, in RingCentral, then
 * Test connection), connected (the Read-only checks switch, part of the page's form), and RingCentral refusing the JWT (the
 * checks paused). The credential lives only in the API's secret settings and is never shown. Nothing here changes RingCentral.
 */
export function RcSettingsView({ settings, withConnections = false }: { settings: RcSettings; /** The page lists MCs' own accounts above (section 89). */ withConnections?: boolean }) {
  const router = useRouter();
  const [checksOn, setChecksOn] = useState(settings.checksOn);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [test, setTest] = useState<RcTest | null>(null);
  const testButton = useRef<HTMLButtonElement>(null);
  const connected = settings.state === 'CONNECTED', offOnly = settings.canTurnOn === false;
  // For the emergency administrator turning them off is one-way: said beside the switch, before it is saved.
  const oneWay = 'Once saved off, only an everyday administrator can turn the checks on again.';
  useSettingsPart({ label: 'RingCentral', order: 10, changes: +(checksOn !== settings.checksOn), discard: () => setChecksOn(settings.checksOn),
    // Turning them off clears IT's own marks, which turning them on again doesn't bring back: asked before saving.
    confirm: !checksOn && settings.checksOn && settings.marks ? `Turning the RingCentral checks off also clears ${settings.marks} ${settings.marks === 1 ? 'difference' : 'differences'} IT marked as known on Compared with RingCentral. Turning the checks on again doesn’t bring ${settings.marks === 1 ? 'it' : 'them'} back.${offOnly ? ` ${oneWay}` : ''}` : null,
    confirmWords: { title: 'Turn off the RingCentral checks?', action: 'Turn off and clear' },
    save: () => mutate('ringcentral/settings', 'PATCH', { version: settings.version, checksOn }).then(() => undefined) });
  async function runTest() {
    setBusy(true); setError('');
    try { setTest(await mutate<RcTest>('ringcentral/settings/test', 'POST')); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Couldn’t test the connection. Try again.')); }
    finally { setBusy(false); }
  }
  const testAction = <Button ref={testButton} size="sm" variant="outline" disabled={busy || !settings.configured} onClick={() => void runTest()}><RefreshCw aria-hidden="true" className="size-4"/>{busy ? 'Testing…' : 'Test connection'}</Button>;
  const lastFailed = settings.lastTest && !settings.lastTest.passed ? settings.lastTest.steps.find(step => !step.ok && !step.warning) : null;
  const extension = rcExtension(settings.lastTest);
  // The last test's role warning stays on the page, so it is seen before the checks go on even after the dialog closes.
  const roleWarning = settings.lastTest?.steps.find(step => step.key === 'ROLE' && step.warning) ?? null;
  const checksWords = settings.state === 'REFUSED' ? 'Paused while RingCentral refuses the connection.' : checksOn && !connected ? 'On, but RingCentral isn’t connected. Nothing is read.'
    : connected ? 'Shows what RingCentral says on IT’s checklists and in Compared with RingCentral. Turning it off empties the stored copy of RingCentral’s users, and the marks made on it.' : 'Turns on after Test connection passes.';
  const checksSwitch = <Switch id="rc-checks" label={<>Read-only checks<UnsavedMark show={checksOn !== settings.checksOn}/></>}
    description={!offOnly ? checksWords : settings.checksOn ? `${checksWords} ${oneWay}` : 'Off. Only an everyday administrator can turn the checks on.'}
    checked={checksOn} disabled={!checksOn && (!connected || (offOnly && !settings.checksOn))} onCheckedChange={setChecksOn}/>;

  return <div className="space-y-6">
    {settings.state === 'REFUSED' && settings.emptiesAt && <p className="text-sm text-muted-foreground">The stored copy of RingCentral’s users is emptied on <LocalTime iso={settings.emptiesAt} format="date"/> if no read works before then.</p>}
    {/* A wrong client ID or secret (RC_TOKEN_401) is told apart from a refused JWT, since its fix is different. */}
    {settings.state === 'REFUSED' && (settings.refusedCode === 'RC_TOKEN_401'
      ? <Alert tone="danger" title="RingCentral refused the app’s client ID or secret">Checks are paused, and the main company’s numbers show Checked by hand on checklists until Test connection passes. Check the client ID and secret in the server’s settings against the app in the developer console.</Alert>
      : <Alert tone="danger" title="RingCentral refused the JWT">Checks are paused, and the main company’s numbers show Checked by hand on checklists until a new JWT passes Test connection. Make a new JWT for the integration user in the developer console and put it in the server’s settings.</Alert>)}

    {settings.state === 'NOT_CONFIGURED' ? <>
      <Card><CardHeader title="Before you connect" description="Done once, in RingCentral, by a Super Admin." actions={testAction}/>
        <CardBody className="space-y-4">
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>In the Admin Portal, add a user “UGEM Workspace” with no number and the custom role “Workspace read”: Developer Portal Access and Third Party Apps, nothing that changes users.</li>
            <li>As yourself, in the developer console, create a private server-only app with JWT auth and only the Read Accounts permission. The app acts with the “UGEM Workspace” user’s role, so that role is the real limit.</li>
            <li>Signed in as “UGEM Workspace”, in the developer console, make a JWT, limited to this app only, with an expiry date (a JWT never expires unless you set one).</li>
            <li>Put the client ID, secret and JWT in the server’s settings (RINGCENTRAL_CLIENT_ID, RINGCENTRAL_CLIENT_SECRET and RINGCENTRAL_JWT), then run Test connection here.</li>
          </ol>
          {!settings.configured && <p className="text-sm text-muted-foreground">The server has no RingCentral credential yet, so Test connection can’t run.</p>}
          {lastFailed && <Alert tone="danger" title="The last test failed"><LocalTime iso={settings.lastTest!.at}/>: {rcFailureWords(lastFailed.code)}</Alert>}
          <Notice message={error} error/>
        </CardBody></Card>
      <Card><CardBody className="pt-5">{checksSwitch}</CardBody></Card>
    </> : <Card><CardHeader title="Checks" description="Reads RingCentral every hour from 7 AM to 7 PM Eastern and when a checklist opens. Never changes RingCentral." actions={testAction}/>
      <CardBody className="space-y-4">
        {checksSwitch}
        {connected && settings.checksOn && settings.lastFailureCode && <Alert tone="warning" title="The last read failed">{settings.lastReadAt && <><LocalTime iso={settings.lastReadAt}/>: </>}{rcFailureWords(settings.lastFailureCode, 'read')} The workspace tries again by itself in 15 minutes, from 7 AM to 7 PM Eastern; checklists show the last good read meanwhile.</Alert>}
        {roleWarning && <Alert tone="warning" title={stepWords(roleWarning, settings).title}>{stepWords(roleWarning, settings).line}</Alert>}
        {lastFailed && settings.state === 'CONNECTED' && <Alert tone="warning" title="The last test failed"><LocalTime iso={settings.lastTest!.at}/>: {rcFailureWords(lastFailed.code)}</Alert>}
        <Notice message={error} error/>
      </CardBody></Card>}

    {settings.state !== 'NOT_CONFIGURED' && <Disclosure title="Technical details" summary="The app, the integration user, what it keeps">
      <div className="pt-2"><DescriptionList layout="rows" items={[
        { label: 'App', value: 'UGEM Workspace (private, server only), in our RingCentral developer console' },
        { label: 'Signs in as', value: `The integration user “UGEM Workspace”${extension ? ` (ext. ${extension})` : ''}, with the custom role “Workspace read” · not a person, never a Super Admin` },
        { label: 'Credential', value: <>Client ID, secret and JWT in the server’s settings (never shown here) · {settings.jwtExpiresAt ? <>JWT expires <LocalTime iso={settings.jwtExpiresAt} format="date"/>; Overview reminds you 14 days before</> : 'the JWT has no expiry date: make a new one with an expiry date'}</> },
        { label: 'Reads', value: settings.onlyTestUsers ? `Only the ${settings.onlyTestUsers} test ${settings.onlyTestUsers === 1 ? 'user' : 'users'} listed for staging (RINGCENTRAL_ONLY_EMAILS), and their own numbers` : 'Every user, and the account’s direct and company numbers' },
        { label: 'Keeps', value: 'Each user’s name, email, extension and status, and their direct numbers. The rest of what RingCentral sends is dropped before saving' },
        { label: 'Never asks for or keeps', value: 'Calls, recordings, voicemail, SMS, contacts, presence, devices, emergency addresses, forwarding' },
        { label: 'Changes in RingCentral', value: 'Nothing' },
        { label: 'Last test', value: settings.lastTestAt ? <><LocalTime iso={settings.lastTestAt}/> · {settings.lastTest?.passed ? 'everything passed' : 'something failed'}</> : 'Not tested yet' },
        { label: 'Last read', value: settings.lastReadAt ? <><LocalTime iso={settings.lastReadAt}/> · {settings.lastFailureCode ? rcFailureWords(settings.lastFailureCode, 'read') : `${count(settings.lastReadUsers, 'user')}, ${count(settings.lastReadNumbers, 'number')}`}</> : settings.checksOn ? 'Not read yet' : 'The checks are off' },
        ...(settings.updatedAt ? [{ label: 'Last changed', value: <><LocalTime iso={settings.updatedAt}/>{settings.updatedBy ? ` by ${settings.updatedBy}` : ''}</> }] : []),
      ]}/></div>
    </Disclosure>}

    {connected && !withConnections && <Alert tone="info" title="Only the main company’s account is here">MCs’ own RingCentral accounts are set up by an everyday administrator.</Alert>}
    <p className="text-sm text-muted-foreground">Each change is recorded under Security. Nothing here changes RingCentral.</p>

    {test && <Dialog open size="sm" onClose={() => { setTest(null); testButton.current?.focus(); }} protectChanges={false} title="Test connection"
      description="Asked RingCentral as the integration user, just now. Nothing was changed." closeLabel="Close">
      <ul className="space-y-3">{test.steps.map(step => { const words = stepWords(step, settings); return <li key={step.key} className="flex gap-3">
        {step.ok ? <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success"/> : step.warning ? <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning"/> : <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger"/>}
        <span className="text-sm"><span className="font-medium">{words.title}</span>
          <span className="sr-only">{step.ok ? ' (passed)' : step.warning ? ' (warning)' : ' (failed)'}</span>
          {words.line && <span className="block text-muted-foreground">{words.line}</span>}</span></li>; })}</ul>
    </Dialog>}
  </div>;
}
