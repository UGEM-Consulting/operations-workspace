'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, ChevronLeft, CircleCheck, Ellipsis, Lock, Plus, RefreshCw, Trash2, TriangleAlert, X } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { Disclosure } from '@/components/ui/disclosure';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { Input, Select, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge, type StatusTone } from '@/components/ui/status-badge';
import { DangerRow, DangerZone } from '@/features/settings/danger-zone';
import { SettingsTitle } from '@/features/settings/settings-title';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { credentialProblem, emailsOf, jwtOver, lastTestStep, mcStepWords, possessive, RC_FIELDS, refusedFix, refusedTitle, refusedWhat, showsMain, type RcField } from './connection-words';
import { RcConnectGuide, RcConnectGuideLink } from './connect-guide';
import type { RcConnection, RcConnections, RcSettings, RcTest } from './types';

/**
 * Section 89, slice 1b (approved Dec 23, 2026; RcMcConnectionsScreen, RcMcGuideScreen, RcMcCredentialsScreen,
 * RcMcConnectionScreen, RcMcTestScreen, RcMcRemoveScreen): MCs' own RingCentral accounts in Settings › RingCentral, read only.
 * The secret and JWT are pasted once, stored encrypted by the API and never shown again. The checks for MCs come with slice 2a
 * and Replace credentials with 1c; until then an MC's numbers are checked by hand, and the pages say so.
 */
const HOME = '/settings/ringcentral', TITLE_ID = 'rc-title', TEST_ID = 'rc-test';
const mcNumber = (mc: { mcNumber: string | null; accountsOnly: boolean }) => [mc.mcNumber ? `MC ${mc.mcNumber}` : null, mc.accountsOnly ? 'accounts only' : null].filter(Boolean).join(' · ');
const ORDER: Record<string, number> = { REFUSED: 0, NOT_TESTED: 1 };

function StateBadge({ connection }: { connection: RcConnection }) {
  const [label, tone]: [string, StatusTone] = connection.state === 'REFUSED' ? [connection.refusedCode === 'KEY_UNREADABLE' ? 'Credentials can’t be opened' : `RingCentral refused ${refusedWhat(connection.refusedCode)}`, 'danger']
    : connection.state === 'CONNECTED' ? ['Connected', 'success'] : ['Not tested', 'neutral'];
  return <Badge label={label} tone={tone}/>;
}
/** Under the state: what is read (nothing yet for an MC), and when the JWT ends. */
function StateLine({ connection }: { connection: RcConnection }) {
  if (connection.state === 'REFUSED') return <>{connection.refusedAt ? <>Since <LocalTime iso={connection.refusedAt}/></> : 'Credentials refused'}</>;
  if (connection.jwtExpiresAt && jwtOver(connection.jwtExpiresAt)) return <>JWT expired <LocalTime iso={connection.jwtExpiresAt} format="date"/>: test the connection</>;
  return <>{lastTestStep(connection)?.failed ? 'Last test failed' : 'Numbers checked by hand for now'}{connection.jwtExpiresAt ? <> · JWT expires <LocalTime iso={connection.jwtExpiresAt} format="date"/></> : null}</>;
}

/** Test connection's result, line by line, each failed one naming the guide's step. */
function TestResult({ test, connection, onClose }: { test: RcTest; connection: RcConnection; onClose: () => void }) {
  return <Dialog open size="sm" focusTitle onClose={onClose} protectChanges={false} closeLabel="Close" title={`Test connection: ${connection.mc.name}`}
    description={test.steps.some(step => ['KEY_UNREADABLE', 'NOT_LISTED'].includes(step.code ?? '')) ? 'RingCentral wasn’t asked. Nothing was changed.' : `Asked ${possessive(connection.mc.name)} RingCentral as its integration user. Nothing was changed.`}>
    <ul className="space-y-3">{test.steps.map(step => { const words = mcStepWords(step, connection); return <li key={step.key} className="flex gap-3">
      {step.ok ? <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success"/> : step.warning ? <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning"/> : <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger"/>}
      <span className="text-sm"><span className="font-medium">{words.title}</span><span className="sr-only">{step.ok ? ' (passed)' : step.warning ? ' (warning)' : ' (failed)'}</span>
        <span className="block text-muted-foreground">{words.line}{words.step && ` See ${words.step} of the guide.`}</span></span></li>; })}</ul>
    <p className="mt-4 text-sm text-muted-foreground">{test.passed ? `The connection works. ${possessive(connection.mc.name)} numbers stay checked by hand until its checks are added.` : `The connection doesn’t work yet. Fix what is marked above, then test again. ${possessive(connection.mc.name)} numbers stay checked by hand.`}</p>
  </Dialog>;
}

/**
 * Test and Remove for one connection, for its row and its own page. back: where focus goes when a result closes or a test
 * can't run (the button was disabled meanwhile, or is gone), and in a row when Remove is cancelled (its menu item is gone).
 */
function useConnectionActions(connection: RcConnection, back: () => HTMLElement | null | undefined, { openTest = false, inRow = false } = {}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [result, setResult] = useState<RcTest | null>(openTest ? connection.lastTest : null), [removing, setRemoving] = useState(false);
  const refocus = () => { setTimeout(() => back()?.focus(), 0); };
  // After a test that couldn't run: once the button is enabled again, since a disabled one can't take focus.
  const failed = useRef(false);
  useEffect(() => { if (busy || !failed.current) return; failed.current = false; back()?.focus(); });
  async function test() {
    setBusy(true); setError('');
    try { setResult(await mutate<RcTest>(`ringcentral/connections/${connection.id}/test`, 'POST')); router.refresh(); }
    catch (failure) {
      if (wasRemoved(failure)) { router.push(`${HOME}?removed=${connection.id}`); return; }
      setError(errorMessage(failure, 'Couldn’t test the connection. Try again.')); failed.current = true;
      if (failure instanceof ApiError && failure.kind === 'conflict') router.refresh();
    }
    finally { setBusy(false); }
  }
  const dialogs = <>
    {result && <TestResult test={result} connection={connection} onClose={() => {
      setResult(null);
      // Opened by Save and test: the address loses it, so a reload doesn't show it again, and focus goes to the page's title.
      if (openTest) { router.replace(window.location.pathname, { scroll: false }); setTimeout(() => document.getElementById(TITLE_ID)?.focus(), 0); }
      else refocus();
    }}/>}
    {removing && <RemoveDialog connection={connection} onClose={() => { setRemoving(false); if (inRow) refocus(); }}/>}
  </>;
  return { busy, error, test, remove: () => setRemoving(true), dialogs };
}

/** Another administrator removed it meanwhile: the list says so, as after this person's own Remove. */
const wasRemoved = (failure: unknown) => failure instanceof ApiError && failure.reason?.code === 'REMOVED';
function RemoveDialog({ connection, onClose }: { connection: RcConnection; onClose: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const mc = possessive(connection.mc.name), matches = typed.trim().toLowerCase() === connection.mc.name.trim().toLowerCase();
  async function remove() {
    setBusy(true); setError('');
    try { await mutate(`ringcentral/connections/${connection.id}/remove`, 'POST', { version: connection.version, name: typed.trim() }); onClose(); router.push(`${HOME}?removed=${connection.id}`); }
    catch (failure) {
      if (wasRemoved(failure)) { onClose(); router.push(`${HOME}?removed=${connection.id}`); return; }
      setError(errorMessage(failure, 'Couldn’t remove the connection. Try again.')); if (failure instanceof ApiError && failure.kind === 'conflict') router.refresh(); setBusy(false); }
  }
  return <Dialog open size="sm" tone="danger" focusTitle onClose={onClose} busy={busy} title={`Remove ${mc} connection?`} description="Its numbers stay checked by hand."
    actions={<Button variant="destructive" disabled={busy || !matches} onClick={() => void remove()}><Trash2 aria-hidden="true" className="size-4"/>{busy ? 'Removing…' : 'Remove connection'}</Button>}>
    <div className="space-y-4">
      <ul className="list-disc space-y-2 pl-5 text-sm">
        <li>Deleted now: the client secret, the JWT and the last test’s result.</li>
        <li>Kept: the MC, the Client ID, who added and removed this connection, and when.</li>
        <li>Nothing changes in RingCentral: delete the app and the JWT in {mc} developer console too.</li>
      </ul>
      <Input id="rc-mc-remove" label={`Type ${connection.mc.name} to confirm`} value={typed} onChange={event => setTyped(event.currentTarget.value)} width="full" autoComplete="off" hint="Remove connection waits until it matches."/>
      <Notice message={error} error/>
    </div>
  </Dialog>;
}

function Row({ name, line, state, sub, actions, error, dialogs, id, busy = false }: { id?: string; busy?: boolean; name: ReactNode; line: string; state: ReactNode; sub: ReactNode; actions: ReactNode; error?: string; dialogs?: ReactNode }) {
  return <li id={id} className="grid gap-3 border-t border-border px-4 py-4 first:border-t-0 sm:px-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_13rem] md:items-center">
    <div className="min-w-0">{name}<span className="block break-words text-sm text-muted-foreground">{line}</span></div>
    <div className="min-w-0 space-y-1">{state}{!busy && <span className="block text-sm text-muted-foreground">{sub}</span>}<span role="status" className="block text-sm text-muted-foreground">{busy ? 'Testing…' : ''}</span></div>
    <div className="flex flex-wrap items-center gap-2 max-sm:[&_[data-slot=button]]:min-h-10 md:justify-end">{actions}</div>
    {error && <div className="md:col-span-3"><Notice message={error} error/></div>}{dialogs}
  </li>;
}
function ConnectionRow({ connection }: { connection: RcConnection }) {
  const router = useRouter(), rowId = `rc-row-${connection.id}`, actions = useConnectionActions(connection, () => document.getElementById(rowId)?.querySelector<HTMLElement>('[aria-haspopup="menu"]'), { inRow: true }), href = `${HOME}/${connection.id}`;
  return <Row id={rowId} busy={actions.busy} name={<Link href={href} className="font-medium hover:underline">{connection.mc.name}</Link>} line={mcNumber(connection.mc)} state={<StateBadge connection={connection}/>} sub={<StateLine connection={connection}/>} error={actions.error} dialogs={actions.dialogs}
    actions={<>{connection.state === 'NOT_TESTED' ? <Button size="sm" variant="outline" disabled={actions.busy} aria-label={`Test connection for ${connection.mc.name}`} onClick={() => void actions.test()}><RefreshCw aria-hidden="true" className="size-4"/>{actions.busy ? 'Testing…' : 'Test connection'}</Button>
      : <Button size="sm" variant="outline" asChild><Link href={href} aria-label={`Open ${possessive(connection.mc.name)} connection`}>Open</Link></Button>}
      <DropdownMenu label={`More for ${connection.mc.name}`} triggerIcon={Ellipsis} align="end" items={[{ label: 'Open', icon: ArrowRight, onSelect: () => router.push(href) }, { label: 'Test connection', icon: RefreshCw, onSelect: () => void actions.test(), disabled: actions.busy },
        { separator: true }, { label: 'Remove connection', icon: Trash2, onSelect: actions.remove, danger: true }]}/></>}/>;
}

/** After Remove: back on the list, one line saying what is left to do in RingCentral, focus on the page's title. The address loses it, so a reload doesn't say it again. */
function RemovedLine({ name }: { name: string }) {
  useEffect(() => { document.getElementById(TITLE_ID)?.focus(); window.history.replaceState(null, '', HOME); }, []);
  return <p role="status" className="text-sm">{possessive(name)} connection was removed. Delete its app and JWT in {possessive(name)} developer console too.</p>;
}
/** Settings › RingCentral's Connections card: the main company first when it has an account of its own in the server's settings, then each MC, the ones that need someone first. */
export function RcConnectionsCard({ data, main, removed }: { data: RcConnections; main: RcSettings; removed?: { id: string; name: string } | null }) {
  const sorted = [...data.connections].sort((a, b) => (ORDER[a.state] ?? 2) - (ORDER[b.state] ?? 2) || a.mc.name.localeCompare(b.mc.name));
  const mainState = main.state === 'REFUSED' ? <Badge label={`RingCentral refused ${refusedWhat(main.refusedCode)}`} tone="danger"/> : main.state === 'CONNECTED' ? <Badge label="Connected" tone="success"/> : <Badge label="Not connected" tone="neutral"/>;
  return <div className="space-y-4">
    {removed && <RemovedLine key={removed.id} name={removed.name}/>}
    {!data.encryptionReady && <Alert tone="info" title="Adding an MC needs an encryption key">Add RINGCENTRAL_KEYS_ENCRYPTION_KEY in the API’s settings first: 32 random bytes (base64), different from every other key.{showsMain(main) && ' The main company’s account works without it.'}</Alert>}
    <Card><CardHeader title="Connections" description={`${showsMain(main) ? 'The main company’s account first, then MCs that need you.' : 'MCs that need you come first.'} Numbers at an MC are checked by hand for now.`}/>
      <ul>
        {showsMain(main) && <Row name={<span className="font-medium">Main company</span>} line="From the server’s settings" state={mainState} sub={<>{main.checksOn ? main.state === 'CONNECTED' ? 'Checks on' : 'Checks paused' : 'Checks off'}{main.lastGoodReadAt ? <> · read <LocalTime iso={main.lastGoodReadAt}/></> : null}</>}
          actions={<Button size="sm" variant="outline" asChild><a href="#main-company">Settings below</a></Button>}/>}
        {sorted.map(connection => <ConnectionRow key={connection.id} connection={connection}/>)}
      </ul>
      {!data.connections.length && <p className="border-t border-border px-4 py-4 text-sm text-muted-foreground sm:px-5">No MC accounts yet.</p>}
    </Card>
    {!data.mcs.length && data.encryptionReady && <p className="text-sm text-muted-foreground">Every MC in Lists has a RingCentral connection.</p>}
    <div className="text-sm"><RcConnectGuideLink staging={data.needsTestUsers}/></div>
  </div>;
}
export function WhyOneApp({ main }: { main: boolean }) {
  return <Disclosure title="Why one app per MC, and where credentials live"><p className="pt-2 text-sm text-muted-foreground">A RingCentral private app works only with the account it was made in, so each MC makes its own, used by its own view-only integration user. A leaked credential then reaches one MC’s account, read only. {main && 'The main account’s credentials stay in the server’s settings. '}An MC’s secret and JWT are pasted here once, stored encrypted and never shown again.</p></Disclosure>;
}

/** The page's main button. */
export function AddRcConnectionButton({ data }: { data: RcConnections }) {
  const [adding, setAdding] = useState(false);
  return <><Button disabled={!data.encryptionReady || !data.mcs.length} onClick={() => setAdding(true)}><Plus aria-hidden="true" className="size-4"/>Add an MC’s RingCentral account</Button>
    {adding && <AddDialog data={data} onClose={() => setAdding(false)}/>}</>;
}

const FIELD_ID: Record<RcField, string> = { MC: 'rc-mc', CLIENT_ID: 'rc-mc-client', CLIENT_SECRET: 'rc-mc-secret', JWT: 'rc-mc-jwt', EMAILS: 'rc-mc-emails', CODE: 'rc-mc-code' };
/** Step 1 the MC and what to do in its RingCentral, step 2 the credentials and a fresh code. A refusal keeps what was typed, except the code. */
function AddDialog({ data, onClose }: { data: RcConnections; onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1), [mcId, setMcId] = useState('');
  const [form, setForm] = useState({ clientId: '', secret: '', jwt: '', emails: '', code: '' });
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<{ field: RcField | null; text: string } | null>(null);
  const fieldOf = (field: RcField) => problem?.field === field ? problem.text : undefined;
  const patch = (next: Partial<typeof form>) => { setForm(current => ({ ...current, ...next })); setProblem(null); };
  const mc = data.mcs.find(one => one.id === mcId);
  // RingCentral shows a JWT once: closing asks from either step while anything pasted is still here.
  const filled = !!(form.clientId || form.secret || form.jwt || form.emails);
  // The field a refusal is about takes focus, once the dialog is no longer busy (a disabled field can't).
  const focused = useRef<object | null>(null);
  useEffect(() => { if (busy || !problem?.field || focused.current === problem) return; focused.current = problem; document.getElementById(FIELD_ID[problem.field])?.focus(); }, [busy, problem, step]);
  async function save() {
    const found = credentialProblem(form, data.needsTestUsers);
    if (found) { setProblem(found); return; }
    setBusy(true); setProblem(null);
    let id: string;
    try {
      id = (await mutate<RcConnection>('ringcentral/connections', 'POST', { mcId, clientId: form.clientId.trim(), clientSecret: form.secret.trim(), jwt: form.jwt.trim(), code: form.code.trim(), ...(data.needsTestUsers ? { onlyEmails: emailsOf(form.emails) } : {}) })).id;
    } catch (failure) {
      const reason = failure instanceof ApiError ? failure.reason?.code : undefined, field = RC_FIELDS.find(one => one === reason) ?? null;
      setForm(current => ({ ...current, code: '' })); setProblem({ field, text: errorMessage(failure, 'Couldn’t add the connection. Try again.') }); setBusy(false);
      if (field === 'MC') { setStep(1); router.refresh(); }
      return;
    }
    // Saved. A test that couldn't run leaves it Not tested, and its page has the button.
    const tested = await mutate<RcTest>(`ringcentral/connections/${id}/test`, 'POST').then(() => true, () => false);
    router.push(`${HOME}/${id}?tested=${tested ? 1 : 0}`); router.refresh();
  }
  if (step === 1) return <Dialog key="guide" open size="lg" onClose={onClose} protectChanges={filled} changed={filled} title="Add an MC’s RingCentral account" description="Step 1 of 2 · Do these in the MC’s RingCentral first, in this order. Nothing here reaches RingCentral yet."
    actions={<Button onClick={() => { if (!mc) { setProblem({ field: 'MC', text: 'Choose the MC.' }); return; } setProblem(null); setStep(2); }}>Next: the credentials<ArrowRight aria-hidden="true" className="size-4"/></Button>}>
    <div className="space-y-4">
      <Select id={FIELD_ID.MC} label="MC" value={mcId} width="full" placeholder="Choose the MC" error={fieldOf('MC')} onChange={event => { setMcId(event.currentTarget.value); setProblem(null); }} hint="One connection per MC. MCs that already have one aren’t listed."
        options={data.mcs.map(one => ({ value: one.id, label: [one.name, mcNumber(one)].filter(Boolean).join(' · ') }))}/>
      <RcConnectGuide mcName={mc?.name} staging={data.needsTestUsers}/>
      <Alert tone="info" title="Nothing changes in RingCentral">The app can only read. {mc ? possessive(mc.name) : 'The MC’s'} numbers stay checked by hand until its checks are added.</Alert>
    </div>
  </Dialog>;
  return <Dialog key="credentials" open size="lg" onClose={onClose} busy={busy} changed={filled} title={`${mc?.name}: credentials`} description="Step 2 of 2 · The secret and JWT are stored encrypted and never shown again."
    actions={<div className="flex flex-col-reverse gap-3 sm:flex-row"><Button variant="ghost" onClick={() => { setProblem(null); setStep(1); }}><ArrowLeft aria-hidden="true" className="size-4"/>Back</Button><Button disabled={busy} onClick={() => void save()}><Lock aria-hidden="true" className="size-4"/>{busy ? 'Saving and testing…' : 'Save and test'}</Button></div>}>
    <div className="space-y-4">
      {problem && <Alert tone="danger" title="Not saved" role="alert">{problem.field ? 'Nothing was stored. See the field marked below.' : problem.text}</Alert>}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Input id={FIELD_ID.CLIENT_ID} label="Client ID" value={form.clientId} onChange={event => patch({ clientId: event.currentTarget.value })} width="full" autoComplete="off" spellCheck={false} error={fieldOf('CLIENT_ID')} hint="From the app’s Credentials tab (step 4)."/>
        <Input id={FIELD_ID.CLIENT_SECRET} label="Client secret" type="password" value={form.secret} onChange={event => patch({ secret: event.currentTarget.value })} width="full" autoComplete="new-password" error={fieldOf('CLIENT_SECRET')} hint="Same tab."/>
      </div>
      <Textarea id={FIELD_ID.JWT} label="JWT" rows={4} value={form.jwt} onChange={event => patch({ jwt: event.currentTarget.value })} placeholder="eyJraWQiOi…" spellCheck={false} autoComplete="off" error={fieldOf('JWT')} hint="Made in step 5 for this app, with an expiry date."/>
      {data.needsTestUsers && <Input id={FIELD_ID.EMAILS} label="Test users’ emails" value={form.emails} onChange={event => patch({ emails: event.currentTarget.value })} width="full" autoComplete="off" error={fieldOf('EMAILS')} hint="Separated by commas. Staging reads only these users."/>}
      <Input id={FIELD_ID.CODE} label="Your authenticator code" value={form.code} onChange={event => patch({ code: event.currentTarget.value })} inputMode="numeric" autoComplete="one-time-code" width="sm" error={fieldOf('CODE')}/>
    </div>
  </Dialog>;
}

/** Save and test saved, but the test itself couldn't run (too many tests, or no answer): said once, focus on the page's title. */
function NotRunLine({ name }: { name: string }) {
  useEffect(() => { document.getElementById(TITLE_ID)?.focus(); }, []);
  return <Notice message={`${name} was added, but the test couldn’t run. Press Test connection in a few minutes.`}/>;
}
/** One MC's connection: Test connection and More in the title, what it is, and Remove alone in the Danger zone. */
export function RcConnectionView({ connection, tested }: { connection: RcConnection; /** After Save and test: its result opens, or a line says it couldn't run. */ tested?: 'RAN' | 'NOT_RUN' }) {
  const actions = useConnectionActions(connection, () => document.getElementById(TEST_ID), { openTest: tested === 'RAN' }), mc = possessive(connection.mc.name);
  const last = lastTestStep(connection), lastWords = last && mcStepWords(last.step, connection);
  const line = connection.state === 'REFUSED' ? <>{connection.refusedCode === 'KEY_UNREADABLE' ? 'The stored credentials can’t be opened' : `RingCentral refused ${refusedWhat(connection.refusedCode)}`}{connection.refusedAt ? <> · since <LocalTime iso={connection.refusedAt}/></> : null}.</>
    : connection.state === 'CONNECTED' ? <>Connected{connection.lastTestAt ? <> · last test <LocalTime iso={connection.lastTestAt}/>, {connection.lastTest?.passed ? 'everything passed' : 'something failed'}</> : null}.</> : connection.lastTestAt ? <>Not tested · last test <LocalTime iso={connection.lastTestAt}/>, something failed.</> : <>Not tested · credentials added <LocalTime iso={connection.credentialsAddedAt}/>{connection.credentialsAddedBy ? ` by ${connection.credentialsAddedBy}` : ''}.</>;
  return <div className="space-y-6">
    <SettingsTitle id={TITLE_ID} title={[connection.mc.name, mcNumber(connection.mc)].filter(Boolean).join(' · ')} description={line}
      action={<Button id={TEST_ID} variant={connection.state === 'NOT_TESTED' ? undefined : 'outline'} disabled={actions.busy} onClick={() => void actions.test()}><RefreshCw aria-hidden="true" className="size-4"/>{actions.busy ? 'Testing…' : 'Test connection'}</Button>}/>
    <Link href={HOME} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ChevronLeft aria-hidden="true" className="size-4"/>RingCentral</Link>
    <Notice message={actions.error} error/>
    {tested === 'NOT_RUN' && !connection.lastTestAt && <NotRunLine name={connection.mc.name}/>}
    {last && lastWords && <Alert tone={last.failed ? 'danger' : 'warning'} title={last.failed ? `The last test failed: ${lastWords.title}` : lastWords.title}>{lastWords.line}{lastWords.step && ` See ${lastWords.step} of the guide.`}</Alert>}
    {connection.state === 'REFUSED' && <Alert tone="danger" title={refusedTitle(connection)}>{refusedFix(connection)}</Alert>}
    <Card><CardHeader title="Checks"/><CardBody><p className="text-sm text-muted-foreground">Not available for MCs yet. {mc} numbers are checked by hand; nothing is read from its RingCentral except by Test connection.</p></CardBody></Card>
    <Disclosure title="Technical details" summary="The app, the integration user, the credentials">
      <div className="pt-2"><DescriptionList layout="rows" items={[
        { label: 'App', value: <span className="break-all">UGEM Workspace read (private, server only), in {mc} developer console · Client ID {connection.clientId}</span> },
        { label: 'Signs in as', value: `The integration user “UGEM Workspace” in ${mc} account, with the role “Workspace read”` },
        { label: 'Credentials', value: <>Secret and JWT stored encrypted, never shown · added <LocalTime iso={connection.credentialsAddedAt} format="date"/>{connection.credentialsAddedBy ? ` by ${connection.credentialsAddedBy}` : ''}{connection.jwtExpiresAt ? <> · JWT {jwtOver(connection.jwtExpiresAt) ? 'expired' : 'expires'} <LocalTime iso={connection.jwtExpiresAt} format="date"/></> : null}</> },
        ...(connection.onlyTestUsers ? [{ label: 'Reads', value: `Only the ${connection.onlyTestUsers} test ${connection.onlyTestUsers === 1 ? 'user' : 'users'} listed for staging, and their own numbers` }] : []),
        { label: 'Never reads', value: 'Calls, recordings, voicemail, SMS, contacts, presence, devices, emergency addresses, forwarding' },
        { label: 'Changes in RingCentral', value: 'Nothing' },
      ]}/></div>
    </Disclosure>
    <div className="text-sm"><RcConnectGuideLink mcName={connection.mc.name}/></div>
    <DangerZone description="Removing deletes the credentials. It asks first.">
      <DangerRow title="Remove this connection" state={null} text={`${mc} numbers stay checked by hand. Who added and removed it stays.`} action="Remove connection…" onAction={actions.remove}/>
    </DangerZone>
    {actions.dialogs}
  </div>;
}
