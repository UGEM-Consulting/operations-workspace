'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, CircleCheck, Ellipsis, KeyRound, Lock, Plus, RefreshCw, Trash2, TriangleAlert, X } from 'lucide-react';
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
import { Switch } from '@/components/ui/switch';
import { DangerRow, DangerZone } from '@/features/settings/danger-zone';
import { UnsavedMark, useSettingsPart } from '@/features/settings/save-bar';
import { RemovingWords, turningOffIds, useTurningOff, useTurningOffQuestion } from '@/features/settings/turning-off';
import { SettingsTitle } from '@/features/settings/settings-title';
import { unanswered } from '@/features/users/refusal';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { credentialProblem, emailsOf, jwtEnding, jwtOver, lastTestStep, mcStepWords, n, pausesChecks, possessive, RC_FIELDS, readFailing, readFailureWords, refusedFix, refusedTitle, refusedWhat, secretField, wrongAccount, type RcField } from './connection-words';
import { RcConnectGuide, RcConnectGuideLink } from './connect-guide';
import type { RcConnection, RcConnections, RcReadNow, RcTest } from './types';

/**
 * Section 89, slices 1b, 1c and 2a (approved Dec 23, 2026; RcMcConnectionsScreen, RcMcGuideScreen, RcMcCredentialsScreen,
 * RcMcConnectionScreen, RcMcTestScreen, RcMcReplaceScreen, RcMcRemoveScreen): MCs' own RingCentral accounts in Settings › RingCentral, read only.
 * The secret and JWT are pasted once, stored encrypted by the API and never shown again. Each MC has its own Read-only checks,
 * which start off; until they are on, its numbers are checked by hand and the pages say so.
 */
const HOME = '/settings/ringcentral', TITLE_ID = 'rc-title', TEST_ID = 'rc-test', ACTIONS_ID = 'rc-actions';
const mcNumber = (mc: { mcNumber: string | null; accountsOnly: boolean }) => [mc.mcNumber ? `MC ${mc.mcNumber}` : null, mc.accountsOnly ? 'accounts only' : null].filter(Boolean).join(' · ');
const ORDER: Record<string, number> = { REFUSED: 0, NOT_TESTED: 1 };

function StateBadge({ connection }: { connection: RcConnection }) {
  if (readFailing(connection)) return <Badge wrap tone="warning" label={connection.lastGoodReadAt ? <span>Couldn’t read since <LocalTime iso={connection.lastGoodReadAt}/></span> : 'Couldn’t read yet'}/>;
  const [label, tone]: [string, StatusTone] = connection.state === 'REFUSED' ? [connection.refusedCode === 'KEY_UNREADABLE' ? 'Credentials can’t be opened' : `RingCentral refused ${refusedWhat(connection.refusedCode)}`, 'danger']
    : connection.state === 'CONNECTED' ? ['Connected', 'success'] : ['Not tested', 'neutral'];
  return <Badge label={label} tone={tone}/>;
}
/** Under the state: whether its checks are on and when it was last read, and when the JWT ends. */
function StateLine({ connection }: { connection: RcConnection }) {
  if (connection.state === 'REFUSED') return <>{connection.checksOn ? 'Checks paused' : 'Checks off'}{connection.refusedAt ? <>{connection.checksOn ? ' since ' : ' · refused since '}<LocalTime iso={connection.refusedAt}/></> : null}</>;
  const checks = !connection.checksOn ? 'Checks off' : connection.state === 'NOT_TESTED' ? 'Checks paused' : readFailing(connection) ? 'Connected · checks on' : connection.lastGoodReadAt ? <>Checks on · read <LocalTime iso={connection.lastGoodReadAt}/></> : 'Checks on · not read yet';
  const ending = jwtEnding(connection), test = <>{checks}{lastTestStep(connection)?.failed ? ' · last test failed' : ''}</>, when = connection.jwtExpiresAt && <LocalTime iso={connection.jwtExpiresAt} format="date"/>;
  return ending ? <><span className="mb-1 block">{test}</span><Badge label={<span>JWT {ending === 'OVER' ? 'expired' : 'expires'} {when}</span>} tone={ending === 'OVER' ? 'danger' : 'warning'}/></> : <>{test}{when && <> · JWT expires {when}</>}</>;
}

/** Test connection's result, line by line, each failed one naming the guide's step. */
function TestResult({ test, connection, onClose }: { test: RcTest; connection: RcConnection; onClose: () => void }) {
  return <Dialog open size="sm" focusTitle onClose={onClose} protectChanges={false} closeLabel="Close" title={`Test connection: ${connection.mc.name}`}
    description={test.steps.some(step => ['KEY_UNREADABLE', 'NOT_LISTED'].includes(step.code ?? '')) ? 'RingCentral wasn’t asked. Nothing was changed.' : `Asked ${possessive(connection.mc.name)} RingCentral as its integration user. Nothing was changed.`}>
    <ul className="space-y-3">{test.steps.map(step => { const words = mcStepWords(step, connection); return <li key={step.key} className="flex gap-3">
      {step.ok ? <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success"/> : step.warning ? <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning"/> : <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger"/>}
      <span className="text-sm"><span className="font-medium">{words.title}</span><span className="sr-only">{step.ok ? ' (passed)' : step.warning ? ' (warning)' : ' (failed)'}</span>
        <span className="block text-muted-foreground">{words.line}{words.step && ` See ${words.step} of the guide.`}</span></span></li>; })}</ul>
    <p className="mt-4 text-sm text-muted-foreground">{!test.passed ? 'The test didn’t pass. Fix what is marked above, then test again.' : connection.checksOn ? 'The connection works. Its checks are on.' : `The connection works. To start reading, turn on Read-only checks on ${possessive(connection.mc.name)} page.`}</p>
  </Dialog>;
}

/**
 * Test (also after Replace credentials) and Remove for one connection, for its row and its own page. back: where focus goes when a result closes or a test
 * can't run (the button was disabled meanwhile, or is gone), and in a row when Remove is cancelled (its menu item is gone).
 */
function useConnectionActions(connection: RcConnection, back: () => HTMLElement | null | undefined, { openTest = false, inRow = false } = {}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [result, setResult] = useState<RcTest | null>(openTest ? connection.lastTest : null), [removing, setRemoving] = useState(false);
  // The result of saving credentials (added or replaced) closes onto the page's title, one of Test connection onto its button.
  const saved = useRef(openTest);
  const refocus = () => { setTimeout(() => back()?.focus(), 0); };
  // After a test that couldn't run: once the button is enabled again, since a disabled one can't take focus.
  const failed = useRef(false);
  useEffect(() => { if (busy || !failed.current) return; failed.current = false; back()?.focus(); });
  async function test() {
    setBusy(true); setError(''); saved.current = false;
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
      if (saved.current) { if (window.location.search) router.replace(window.location.pathname, { scroll: false }); setTimeout(() => document.getElementById(TITLE_ID)?.focus(), 0); }
      else refocus();
    }}/>}
    {removing && <RemoveDialog connection={connection} onClose={() => { setRemoving(false); if (inRow) refocus(); }}/>}
  </>;
  return { busy, error, test, showSaved: (test: RcTest) => { saved.current = true; setError(''); setResult(test); }, remove: () => setRemoving(true), dialogs };
}

/** Another administrator removed it meanwhile: the list says so, as after this person's own Remove. */
const wasRemoved = (failure: unknown) => failure instanceof ApiError && failure.reason?.code === 'REMOVED';
function RemoveDialog({ connection, onClose }: { connection: RcConnection; onClose: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), asked = useTurningOff(`ringcentral/${connection.id}/remove`);
  const mc = possessive(connection.mc.name), read = !!connection.lastGoodReadAt, marks = connection.marks ?? 0, matches = typed.trim().toLowerCase() === connection.mc.name.trim().toLowerCase();
  async function remove() {
    setBusy(true); setError('');
    try { await mutate(`ringcentral/connections/${connection.id}/remove`, 'POST', { version: connection.version, name: typed.trim() }); onClose(); router.push(`${HOME}?removed=${connection.id}`); }
    catch (failure) {
      if (wasRemoved(failure)) { onClose(); router.push(`${HOME}?removed=${connection.id}`); return; }
      setError(errorMessage(failure, 'Couldn’t remove the connection. Try again.')); if (failure instanceof ApiError && failure.kind === 'conflict') router.refresh(); setBusy(false); }
  }
  return <Dialog open size="sm" tone="danger" focusTitle describedBy={turningOffIds('rc-mc-remove-says')} onClose={onClose} busy={busy} title={`Remove ${mc} connection?`} description={connection.checksOn && connection.state === 'CONNECTED' ? 'Its numbers go back to checked by hand on checklists, and not checked in Compared with RingCentral.' : 'Its numbers stay checked by hand on checklists.'}
    actions={<Button variant="destructive" disabled={busy || !matches || asked.waiting} onClick={() => void remove()}><Trash2 aria-hidden="true" className="size-4"/>{busy ? 'Removing…' : 'Remove connection'}</Button>}>
    <div className="space-y-4">
      <RemovingWords id="rc-mc-remove-says" service="RINGCENTRAL" asked={asked}/>
      <ul className="list-disc space-y-2 pl-5 text-sm">
        <li>Deleted now: the client secret, the JWT and the last test’s result{read && `, and the stored copy of its ${n(connection.lastReadUsers, 'user')} and ${n(connection.lastReadNumbers, 'number')}`}{marks ? `, and ${marks === 1 ? '1 number' : `${marks} numbers`} marked as known or kept on` : ''}.</li>
        <li>Kept: the MC, the Client ID, who added and removed this connection, and when.</li>
        <li>Nothing changes in RingCentral: delete the app and the JWT in {mc} developer console too.</li>
      </ul>
      <Input id="rc-mc-remove" label={`Type ${connection.mc.name} to confirm`} value={typed} onChange={event => setTyped(event.currentTarget.value)} width="full" autoComplete="off" hint="Remove connection waits until it matches."/>
      <Notice message={error} error/>
    </div>
  </Dialog>;
}

function Row({ name, line, state, sub, actions, error, dialogs, id, busy = false }: { id?: string; busy?: boolean; name: ReactNode; line: string; state: ReactNode; sub: ReactNode; actions: ReactNode; error?: string; dialogs?: ReactNode }) {
  return <li id={id} className="grid gap-3 border-t border-border px-4 py-4 first:border-t-0 sm:px-5 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:[&>:not(:first-child)]:col-span-full md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_15rem] md:items-center">
    <div className="min-w-0">{name}<span className="block break-words text-sm text-muted-foreground">{line}</span></div>
    <div className="min-w-0 space-y-1">{state}{!busy && <span className="block text-sm text-muted-foreground">{sub}</span>}<span role="status" className="block text-sm text-muted-foreground">{busy ? 'Testing…' : ''}</span></div>
    <div className="flex items-center gap-2 md:justify-end"><div data-row-quiet="" className="flex flex-wrap items-center gap-2 max-sm:[&_[data-slot=button]]:min-h-10">{actions}</div>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground max-sm:hidden max-md:ml-auto"/></div>
    {error && <div className="md:col-span-3"><Notice message={error} error/></div>}{dialogs}
  </li>;
}
function ConnectionRow({ connection }: { connection: RcConnection }) {
  const router = useRouter(), rowId = `rc-row-${connection.id}`, actions = useConnectionActions(connection, () => document.getElementById(rowId)?.querySelector<HTMLElement>('[aria-haspopup="menu"]'), { inRow: true }), href = `${HOME}/${connection.id}`;
  return <Row id={rowId} busy={actions.busy} name={<Link href={href} data-row-link="" className="font-medium">{connection.mc.name}</Link>} line={mcNumber(connection.mc)} state={<StateBadge connection={connection}/>} sub={<StateLine connection={connection}/>} error={actions.error} dialogs={actions.dialogs}
    actions={<>{connection.state === 'NOT_TESTED' ? <Button size="sm" variant="outline" disabled={actions.busy} aria-label={`Test connection for ${connection.mc.name}`} onClick={() => void actions.test()}><RefreshCw aria-hidden="true" className="size-4"/>{actions.busy ? 'Testing…' : 'Test connection'}</Button>
      : connection.state === 'REFUSED' ? <Button size="sm" variant="outline" asChild><Link href={`${href}?replace=1`} aria-label={`Replace credentials for ${connection.mc.name}`}>Replace credentials</Link></Button>
      : null}
      <DropdownMenu label={`More for ${connection.mc.name}`} triggerIcon={Ellipsis} align="end" items={[{ label: 'Test connection', icon: RefreshCw, onSelect: () => void actions.test(), disabled: actions.busy },
        { label: 'Replace credentials', icon: KeyRound, onSelect: () => router.push(`${href}?replace=1`) }, { separator: true }, { label: 'Remove connection', icon: Trash2, onSelect: actions.remove, danger: true }]}/></>}/>;
}

/** After Remove: back on the list, one line saying what is left to do in RingCentral, focus on the page's title. The address loses it, so a reload doesn't say it again. */
function RemovedLine({ name }: { name: string }) {
  useEffect(() => { document.getElementById(TITLE_ID)?.focus(); window.history.replaceState(null, '', HOME); }, []);
  return <p role="status" className="text-sm">{possessive(name)} connection was removed. Delete its app and JWT in {possessive(name)} developer console too.</p>;
}
/** Settings › RingCentral's Connections card: each MC, the ones that need someone first. */
export function RcConnectionsCard({ data, removed }: { data: RcConnections; removed?: { id: string; name: string } | null }) {
  const order = (one: RcConnection) => ORDER[one.state] ?? (readFailing(one) ? 2 : jwtEnding(one) ? 3 : 4);
  const sorted = [...data.connections].sort((a, b) => order(a) - order(b) || a.mc.name.localeCompare(b.mc.name));
  return <div className="space-y-4">
    {removed && <RemovedLine key={removed.id} name={removed.name}/>}
    {!data.encryptionReady && data.connections.length > 0 && <Alert tone="danger" title="The MCs’ credentials can’t be opened">The API’s settings have no RINGCENTRAL_KEYS_ENCRYPTION_KEY. Put back the one they were stored with, and nothing needs replacing.</Alert>}
    {!data.encryptionReady && !data.connections.length && <Alert tone="info" title="Adding an MC needs an encryption key">Add RINGCENTRAL_KEYS_ENCRYPTION_KEY in the API’s settings on Render before you start the steps: 32 random bytes (base64), different from every other key, and not the same on staging and production.</Alert>}
    <Card><CardHeader title="Connections" description="MCs that need you come first. An MC’s numbers are looked up while it is connected and its checks are on; otherwise they are checked by hand."/>
      <ul>
        {sorted.map(connection => <ConnectionRow key={connection.id} connection={connection}/>)}
      </ul>
      {!data.connections.length && <p className="border-t border-border px-4 py-4 text-sm text-muted-foreground sm:px-5">No MC accounts yet.</p>}
    </Card>
    {!data.mcs.length && data.encryptionReady && <p className="text-sm text-muted-foreground">Every MC in Lists has a RingCentral connection.</p>}
    <div className="text-sm"><RcConnectGuideLink staging={data.needsTestUsers}/></div>
  </div>;
}
export function WhyOneApp() {
  return <Disclosure title="Why one app per MC, and where credentials live"><p className="pt-2 text-sm text-muted-foreground">A RingCentral private app works only with the account it was made in, so each MC makes its own, used by its own view-only integration user. A leaked credential then reaches one MC’s account, read only. An MC’s secret and JWT are pasted here once, stored encrypted and never shown again.</p></Disclosure>;
}

/** The page's main button. */
export function AddRcConnectionButton({ data }: { data: RcConnections }) {
  const [adding, setAdding] = useState(false);
  return <><Button disabled={!data.encryptionReady || !data.mcs.length} onClick={() => setAdding(true)}><Plus aria-hidden="true" className="size-4"/>Add an MC’s RingCentral account</Button>
    {adding && <AddDialog data={data} onClose={() => setAdding(false)}/>}</>;
}

const FIELD_ID: Record<RcField, string> = { MC: 'rc-mc', CLIENT_ID: 'rc-mc-client', CLIENT_SECRET: 'rc-mc-secret', JWT: 'rc-mc-jwt', EMAILS: 'rc-mc-emails', CODE: 'rc-mc-code' }, PROBLEM_ID = 'rc-mc-problem';
/** The field a refusal is about, or the message when it is about none, takes focus once the dialog is no longer busy (a disabled field can't) and shows it (Add's first step has the MC). */
function useProblemFocus(problem: { field: RcField | null } | null, busy: boolean) {
  const focused = useRef<object | null>(null);
  useEffect(() => {
    if (busy || !problem || focused.current === problem) return;
    const target = document.getElementById(problem.field ? FIELD_ID[problem.field] : PROBLEM_ID);
    if (target) { focused.current = problem; target.focus(); }
  });
}
/** Step 1 the MC and what to do in its RingCentral, step 2 the credentials and a fresh code. A refusal keeps what was typed, except the code. */
function AddDialog({ data, onClose }: { data: RcConnections; onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1), [mcId, setMcId] = useState(''), /** Kept for step 2: the MC leaves the list if a lost answer had added it. */ [mcName, setMcName] = useState('');
  const [form, setForm] = useState({ clientId: '', secret: '', jwt: '', emails: '', code: '' });
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<{ field: RcField | null; text: string; unknown?: boolean } | null>(null);
  const fieldOf = (field: RcField) => problem?.field === field ? problem.text : undefined;
  const patch = (next: Partial<typeof form>) => { setForm(current => ({ ...current, ...next })); setProblem(null); };
  const mc = data.mcs.find(one => one.id === mcId);
  // RingCentral shows a JWT once: closing asks from either step while anything pasted is still here.
  const filled = !!(form.clientId || form.secret || form.jwt || form.emails);
  useProblemFocus(problem, busy);
  async function save() {
    const found = credentialProblem(form, data.needsTestUsers);
    if (found) { setProblem(found); return; }
    setBusy(true); setProblem(null);
    let id: string;
    try {
      id = (await mutate<RcConnection>('ringcentral/connections', 'POST', { mcId, clientId: form.clientId.trim(), clientSecret: form.secret.trim(), jwt: form.jwt.trim(), code: form.code.trim(), ...(data.needsTestUsers ? { onlyEmails: emailsOf(form.emails) } : {}) })).id;
    } catch (failure) {
      const reason = failure instanceof ApiError ? failure.reason?.code : undefined, field = RC_FIELDS.find(one => one === reason) ?? null, unknown = unanswered(failure) && !reason;
      setForm(current => ({ ...current, code: '' })); setBusy(false);
      setProblem(unknown ? { field, unknown, text: 'The workspace didn’t answer, so the MC may have been added. Close this and look for it in the list before you try again.' } : { field, text: errorMessage(failure, 'Couldn’t add the connection. Try again.') });
      if (unknown) router.refresh();
      if (field === 'MC') { setStep(1); router.refresh(); }
      return;
    }
    // Saved. A test that couldn't run leaves it Not tested, and its page has the button.
    const tested = await mutate<RcTest>(`ringcentral/connections/${id}/test`, 'POST').then(() => true, () => false);
    router.push(`${HOME}/${id}?tested=${tested ? 1 : 0}`); router.refresh();
  }
  if (step === 1) return <Dialog key="guide" open size="lg" onClose={onClose} protectChanges={filled} changed={filled} title="Add an MC’s RingCentral account" description="Step 1 of 2 · Do these in the MC’s RingCentral first, in this order. Nothing here reaches RingCentral yet."
    actions={<Button onClick={() => { if (!mc) { setProblem({ field: 'MC', text: 'Choose the MC.' }); return; } setProblem(null); setMcName(mc.name); setStep(2); }}>Next: the credentials<ArrowRight aria-hidden="true" className="size-4"/></Button>}>
    <div className="space-y-4">
      <Select id={FIELD_ID.MC} label="MC" value={mcId} width="full" placeholder="Choose the MC" error={fieldOf('MC')} onChange={event => { setMcId(event.currentTarget.value); setProblem(null); }} hint="One connection per MC. MCs that already have one aren’t listed."
        options={data.mcs.map(one => ({ value: one.id, label: [one.name, mcNumber(one)].filter(Boolean).join(' · ') }))}/>
      <RcConnectGuide mcName={mc?.name} staging={data.needsTestUsers}/>
      <Alert tone="info" title="Nothing changes in RingCentral">The app can only read. Once its checks are on it reads every user in {mc ? possessive(mc.name) : 'the MC’s'} account, also people who don’t work with us. The checks stay off until the test passes and you turn them on.</Alert>
    </div>
  </Dialog>;
  return <Dialog key="credentials" open size="lg" onClose={onClose} busy={busy} changed={filled} title={`${mcName}: credentials`} description="Step 2 of 2 · The secret and JWT are stored encrypted and never shown again."
    actions={<div className="flex flex-col-reverse gap-3 sm:flex-row"><Button variant="ghost" onClick={() => { setProblem(null); setStep(1); }}><ArrowLeft aria-hidden="true" className="size-4"/>Back</Button><Button disabled={busy} onClick={() => void save()}><Lock aria-hidden="true" className="size-4"/>{busy ? 'Saving and testing…' : 'Save and test'}</Button></div>}>
    <div className="space-y-4">
      {problem && <div id={PROBLEM_ID} tabIndex={-1} className="outline-none"><Alert tone={problem.unknown ? 'warning' : 'danger'} title={problem.unknown ? 'We don’t know if it was saved' : 'Not saved'} role="alert">{problem.field ? 'Nothing was stored. See the field marked below.' : problem.text}</Alert></div>}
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
function NotRunLine({ saved }: { /** What was saved: "Bluebird Logistics was added". */ saved: string }) {
  useEffect(() => { document.getElementById(TITLE_ID)?.focus(); }, []);
  return <Notice message={`${saved}, but the test couldn’t run. Press Test connection in a few minutes.`}/>;
}
/**
 * Slice 1c (RcMcReplaceScreen): a new JWT for the same app, or a new app's three credentials. The old ones are overwritten when
 * it saves, then the new ones are tested. A refusal keeps what was typed, except the code; someone else's change reloads the
 * page behind it, so the next try carries the version (and an untouched Client ID) it then shows. No answer isn't a refusal: it may have saved.
 */
function ReplaceDialog({ connection, onClose, onReplaced }: { connection: RcConnection; onClose: () => void; onReplaced: (test: RcTest | null) => void }) {
  const router = useRouter();
  const mc = possessive(connection.mc.name), unreadable = connection.refusedCode === 'KEY_UNREADABLE', since = connection.refusedAt ? <> since <LocalTime iso={connection.refusedAt}/></> : null;
  const [form, setForm] = useState({ clientId: connection.clientId, secret: '', jwt: '', emails: '', code: '' }), [stored, setStored] = useState(connection.clientId);
  if (stored !== connection.clientId) { setStored(connection.clientId); if (form.clientId.trim() === stored) setForm({ ...form, clientId: connection.clientId }); }
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<{ field: RcField | null; text: string; unknown?: boolean } | null>(null);
  const fieldOf = (field: RcField) => problem?.field === field ? problem.text : undefined, secret = secretField(connection, form.clientId);
  const patch = (next: Partial<typeof form>) => { setForm(current => ({ ...current, ...next })); setProblem(null); };
  useProblemFocus(problem, busy);
  async function save() {
    const found = credentialProblem(form, false, unreadable ? undefined : connection.clientId);
    if (found) { setProblem(found); return; }
    setBusy(true); setProblem(null);
    try {
      await mutate(`ringcentral/connections/${connection.id}/credentials`, 'POST', { version: connection.version, clientId: form.clientId.trim(), jwt: form.jwt.trim(), code: form.code.trim(), ...(form.secret.trim() ? { clientSecret: form.secret.trim() } : {}) });
    } catch (failure) {
      if (wasRemoved(failure)) { onClose(); router.push(`${HOME}?removed=${connection.id}`); return; }
      const reason = failure instanceof ApiError ? failure.reason?.code : undefined, unknown = unanswered(failure) && !reason;
      setForm(current => ({ ...current, code: '' })); setBusy(false);
      setProblem(unknown ? { field: null, unknown, text: 'The workspace didn’t answer, so the new credentials may have been saved. Close this and look under the MC’s name: if it says Not tested, with credentials added just now, they were saved, so press Test connection. If not, replace them again.' }
        : { field: RC_FIELDS.find(one => one === reason) ?? null, text: errorMessage(failure, 'Couldn’t replace the credentials. Try again.') });
      if (unknown || (failure instanceof ApiError && failure.kind === 'conflict')) router.refresh();
      return;
    }
    onReplaced(await mutate<RcTest>(`ringcentral/connections/${connection.id}/test`, 'POST').catch(() => null));
  }
  return <Dialog open size="md" onClose={onClose} busy={busy} title={`Replace credentials for ${connection.mc.name}`}
    description={unreadable ? 'The stored credentials can’t be opened with this server’s key, so enter all three again.' : connection.state !== 'REFUSED' ? 'A new JWT for the same app, or a new app’s Client ID, secret and JWT.'
      : connection.refusedCode === 'RC_TOKEN_401' ? <>RingCentral has refused the stored client ID or secret{since}. Check both against the app in {mc} developer console. You need a new JWT too.</> : <>RingCentral has refused the stored JWT{since}. Usually it reached its expiry date or was revoked in {mc} developer console.</>}
    actions={<Button disabled={busy} onClick={() => void save()}><Lock aria-hidden="true" className="size-4"/>{busy ? 'Replacing and testing…' : 'Replace and test'}</Button>}>
    <div className="space-y-4">
      {problem && <div id={PROBLEM_ID} tabIndex={-1} className="outline-none"><Alert tone={problem.unknown ? 'warning' : 'danger'} title={problem.unknown ? 'We don’t know if it was replaced' : 'Not replaced'} role="alert">{problem.field ? 'The stored credentials stay as they were. See the field marked below.' : problem.text}</Alert></div>}
      <Input id={FIELD_ID.CLIENT_ID} label="Client ID" value={form.clientId} onChange={event => patch({ clientId: event.currentTarget.value })} width="full" autoComplete="off" spellCheck={false} error={fieldOf('CLIENT_ID')} hint="The same app’s, unless you made a new one."/>
      <Input id={FIELD_ID.CLIENT_SECRET} label="Client secret" optional={secret.optional} type="password" value={form.secret} onChange={event => patch({ secret: event.currentTarget.value })} width="full" autoComplete="new-password" error={fieldOf('CLIENT_SECRET')} hint={secret.hint}/>
      <Textarea id={FIELD_ID.JWT} label="New JWT" rows={4} value={form.jwt} onChange={event => patch({ jwt: event.currentTarget.value })} placeholder="eyJraWQiOi…" spellCheck={false} autoComplete="off" error={fieldOf('JWT')} hint="Step 5 of the guide: limited to this app, with an expiry date."/>
      <Input id={FIELD_ID.CODE} label="Your authenticator code" value={form.code} onChange={event => patch({ code: event.currentTarget.value })} inputMode="numeric" autoComplete="one-time-code" width="sm" error={fieldOf('CODE')}/>
      <Alert tone="info" title="What happens">The old JWT, and the old secret if you enter a new one, are deleted here at once. {connection.mc.name} then shows as Not tested until the test passes. Revoke the old JWT in {mc} developer console too.</Alert>
    </div>
  </Dialog>;
}

/** The MC's Read-only checks switch, part of the page's form. Keyed by version, so a save (or someone else's change) shows what is stored. */
function ChecksSwitch({ connection }: { connection: RcConnection }) {
  const mc = possessive(connection.mc.name), connected = connection.state === 'CONNECTED', marks = connection.marks ?? 0;
  const [checksOn, setChecksOn] = useState(connection.checksOn);
  // Whose accounts the workspace stops seeing, asked at Save changes (RegisterSaysChecksOffScreen).
  const { waiting, confirm, describedBy, readAgain } = useTurningOffQuestion({ path: connection.checksOn && !checksOn ? `ringcentral/${connection.id}/checks` : null, service: 'RINGCENTRAL',
    also: marks ? `This also clears ${marks} ${marks === 1 ? 'number' : 'numbers'} marked as known or kept on. Turning the checks on again doesn’t bring ${marks === 1 ? 'it' : 'them'} back.` : null });
  useSettingsPart({ label: `${mc} checks`, order: 10, changes: +(checksOn !== connection.checksOn), discard: () => setChecksOn(connection.checksOn),
    waiting, readAgain, confirm, confirmWords: { title: `Turn off ${mc} checks?`, action: marks ? 'Turn off and clear' : 'Turn off', description: 'RingCentral', describedBy },
    save: () => mutate(`ringcentral/connections/${connection.id}/checks`, 'PATCH', { version: connection.version, checksOn }).then(() => undefined) });
  const words = connected ? `Shows what ${mc} RingCentral says on IT’s checklists and in Compared with RingCentral. Turning it off empties the stored copy of its users${marks ? ', and the marks made on it' : ''}. If someone who left, or whose removal IT finished before their last day, could still use their account, its number, email and status stay until the next good read or IT’s answer. The Accounts register lists it under Check by hand. One whose number isn’t recorded here stays until the next good read.`
    : !connection.checksOn ? 'You can turn it on after Test connection passes.' : `Paused ${connection.state === 'NOT_TESTED' ? 'until Test connection passes' : connection.refusedCode === 'KEY_UNREADABLE' ? 'while the stored credentials can’t be opened' : `while RingCentral refuses ${refusedWhat(connection.refusedCode)}`}. It resumes by itself after a passed test.`;
  return <Switch id="rc-mc-checks" label={<>Read-only checks<UnsavedMark show={checksOn !== connection.checksOn}/></>} description={words} checked={checksOn} disabled={!connection.checksOn && !connected} onCheckedChange={setChecksOn}/>;
}
/** Slice 2a: the MC's checks, and Read now, whose one line says what it read, or why not, until the next one. */
function ChecksCard({ connection }: { connection: RcConnection }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [said, setSaid] = useState<{ text: ReactNode; version: number; changed?: boolean } | null>(null);
  const line = useRef<HTMLDivElement>(null);
  // The line is about the connection as it was read, so a later save or new credentials clears it. When the read was refused because
  // someone else had just changed it, the version that brings is the one the line is about.
  if (said?.changed && said.version !== connection.version) setSaid({ text: said.text, version: connection.version });
  const say = (text: ReactNode, changed = false) => setSaid({ text, version: connection.version, changed });
  async function read() {
    if (busy) return;
    setBusy(true); setSaid(null);
    try {
      const now = await mutate<RcReadNow>(`ringcentral/connections/${connection.id}/read`, 'POST');
      say(now.failureCode ? `Couldn’t read: ${readFailureWords(now.failureCode)}` : now.reading ? 'Another read is running now. Reload this page in a minute to see it.'
        : <>{now.recent ? 'Read a moment ago, at' : 'Read'}{now.readAt && <> <LocalTime iso={now.readAt} format="time"/></>}: {n(now.users, 'user')}, {n(now.numbers, 'number')}.</>);
      // The button goes with the checks once the credentials are refused: the line that says why takes focus.
      if (pausesChecks(now.failureCode)) line.current?.focus();
      router.refresh();
    } catch (failure) {
      if (wasRemoved(failure)) { router.push(`${HOME}?removed=${connection.id}`); return; }
      // Turned off or paused by someone else meanwhile: the page shows it, and the button may go.
      say(errorMessage(failure, 'Couldn’t read RingCentral. Try again.'), failure instanceof ApiError && failure.status === 400); line.current?.focus(); router.refresh();
    } finally { setBusy(false); }
  }
  const canRead = connection.state === 'CONNECTED' && connection.checksOn;
  return <Card><CardHeader title="Checks" description="Every hour from 7 AM to 7 PM Eastern, and when a checklist opens."
    actions={canRead && <Button size="sm" variant="outline" className="aria-disabled:cursor-not-allowed aria-disabled:opacity-60 max-sm:min-h-10" aria-disabled={busy || undefined} onClick={() => void read()}><RefreshCw aria-hidden="true" className="size-4"/>{busy ? 'Reading…' : 'Read now'}</Button>}/>
    <CardBody>
      <ChecksSwitch key={connection.version} connection={connection}/>
      {canRead && connection.lastFailureCode && <Alert className="mt-4" tone="warning" title="The last read failed">{connection.lastReadAt && <><LocalTime iso={connection.lastReadAt}/>: </>}{readFailureWords(connection.lastFailureCode)} The workspace tries again by itself in 15 minutes, from 7 AM to 7 PM Eastern; checklists show the last good read meanwhile.</Alert>}
      {/* Always mounted, so a screen reader hears the result. */}
      <div ref={line} tabIndex={-1} role="status" className="focus:outline-none">{said?.version === connection.version && <p className="mt-4 text-sm font-medium">{said.text}</p>}</div>
    </CardBody></Card>;
}

/** One MC's connection: Test connection and More (Replace credentials, the main button when refused) in the title, what it is, and Remove alone in the Danger zone. */
export function RcConnectionView({ connection, tested, openReplace = false }: { connection: RcConnection; /** From the list or the Overview: the dialog opens with the page. */ openReplace?: boolean; /** After Save and test: its result opens, or a line says it couldn't run. */ tested?: 'RAN' | 'NOT_RUN' }) {
  const actions = useConnectionActions(connection, () => document.getElementById(TEST_ID), { openTest: tested === 'RAN' }), mc = possessive(connection.mc.name);
  const router = useRouter(), [replacing, setReplacing] = useState(openReplace), [notRun, setNotRun] = useState(false), ending = jwtEnding(connection), refused = connection.state === 'REFUSED';
  const opener = useRef<HTMLElement | null>(null);
  const openDialog = (from: HTMLElement | null = null) => { opener.current = from; setNotRun(false); setReplacing(true); };
  // Focus goes back to what opened it (the button, or the menu it is in); to the page's title when the address opened it, or once it saved, since the buttons change.
  const closeReplace = (saved = false) => {
    const byAddress = !!window.location.search;
    setReplacing(false); if (byAddress) router.replace(window.location.pathname, { scroll: false });
    setTimeout(() => (saved || byAddress ? document.getElementById(TITLE_ID) : opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>(`#${ACTIONS_ID} [aria-haspopup="menu"]`) ?? document.querySelector<HTMLElement>(`#${ACTIONS_ID} button`))?.focus(), 0);
  };
  const replaced = (test: RcTest | null) => { closeReplace(true); setNotRun(!test); if (test) actions.showSaved(test); router.refresh(); };
  const last = lastTestStep(connection), lastWords = last && mcStepWords(last.step, connection);
  const line = connection.state === 'REFUSED' ? <>{connection.refusedCode === 'KEY_UNREADABLE' ? 'The stored credentials can’t be opened' : `RingCentral refused ${refusedWhat(connection.refusedCode)}`}{connection.refusedAt ? <> · since <LocalTime iso={connection.refusedAt}/></> : null}.</>
    : connection.state === 'CONNECTED' ? <>Connected{connection.lastTestAt ? <> · last test <LocalTime iso={connection.lastTestAt}/>, {connection.lastTest?.passed ? 'everything passed' : 'something failed'}</> : null}{connection.checksOn && connection.lastGoodReadAt ? <> · last good read <LocalTime iso={connection.lastGoodReadAt}/>, {n(connection.lastReadUsers, 'user')}</> : null}.</> : connection.lastTestAt ? <>Not tested · last test <LocalTime iso={connection.lastTestAt}/>, something failed.</> : <>Not tested · credentials added <LocalTime iso={connection.credentialsAddedAt}/>{connection.credentialsAddedBy ? ` by ${connection.credentialsAddedBy}` : ''}.</>;
  const replaceButton = <Button size="sm" variant="outline" disabled={actions.busy} onClick={event => openDialog(event.currentTarget)}>Replace credentials</Button>;
  return <div className="space-y-6">
    <SettingsTitle id={TITLE_ID} title={[connection.mc.name, mcNumber(connection.mc)].filter(Boolean).join(' · ')} description={line}
      action={<div id={ACTIONS_ID} className="flex flex-wrap gap-2">{refused && <Button disabled={actions.busy} onClick={event => openDialog(event.currentTarget)}><KeyRound aria-hidden="true" className="size-4"/>Replace credentials</Button>}<Button id={TEST_ID} variant={connection.state === 'NOT_TESTED' ? undefined : 'outline'} disabled={actions.busy} onClick={() => { setNotRun(false); void actions.test(); }}><RefreshCw aria-hidden="true" className="size-4"/>{actions.busy ? 'Testing…' : 'Test connection'}</Button>
        {!refused && <DropdownMenu label="More" triggerIcon={Ellipsis} align="end" items={[{ label: 'Replace credentials', icon: KeyRound, onSelect: () => openDialog(), disabled: actions.busy }]}/>}</div>}/>
    <Link href={HOME} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ChevronLeft aria-hidden="true" className="size-4"/>RingCentral</Link>
    <Notice message={actions.error} error/>
    {tested === 'NOT_RUN' && !connection.lastTestAt && <NotRunLine saved={`${connection.mc.name} was added`}/>}
    {notRun && <NotRunLine saved="The new credentials were saved"/>}
    {last && lastWords && <Alert tone={last.failed ? 'danger' : 'warning'} title={last.failed ? `The last test failed: ${lastWords.title}` : lastWords.title} actions={wrongAccount(last.step.code) && replaceButton}>{lastWords.line}{lastWords.step && ` See ${lastWords.step} of the guide.`}</Alert>}
    {connection.state === 'REFUSED' && <Alert tone="danger" title={refusedTitle(connection)} actions={replaceButton}>{connection.checksOn && `${mc} checks are paused, and its numbers show Checked by hand on checklists until new credentials pass the test. `}{refusedFix(connection)}{connection.emptiesAt && <> The stored copy of its users is emptied on <LocalTime iso={connection.emptiesAt} format="date"/> if no read works before then. If someone who left, or whose removal IT finished before their last day, could still use their account, its number, email and status stay. The Accounts register lists it under Check by hand.</>}</Alert>}
    {ending && <Alert tone={ending === 'OVER' ? 'danger' : 'warning'} title={<>{mc} JWT {ending === 'OVER' ? 'expired' : 'expires'} <LocalTime iso={connection.jwtExpiresAt!} format="date"/></>} actions={replaceButton}>Make a new one, signed in as UGEM Workspace in {mc} developer console (step 5 of the guide), and replace the credentials{ending === 'OVER' ? '' : ' before then'}.</Alert>}
    {/* An older API can't switch them yet. */}
    {connection.lastReadAt !== undefined && <ChecksCard connection={connection}/>}
    <Disclosure title="Technical details" summary="The app, the integration user, the credentials, what it keeps">
      <div className="pt-2"><DescriptionList layout="rows" items={[
        { label: 'App', value: <span className="break-all">UGEM Workspace read (private, server only), in {mc} developer console · Client ID {connection.clientId}</span> },
        { label: 'Signs in as', value: `The integration user “UGEM Workspace” in ${mc} account, with the role “Workspace read”` },
        { label: 'Credentials', value: <>Secret and JWT stored encrypted, never shown · added <LocalTime iso={connection.credentialsAddedAt}/>{connection.credentialsAddedBy ? ` by ${connection.credentialsAddedBy}` : ''}{connection.jwtExpiresAt ? <> · JWT {jwtOver(connection.jwtExpiresAt) ? 'expired' : 'expires'} <LocalTime iso={connection.jwtExpiresAt} format="date"/></> : null}</> },
        ...(connection.onlyTestUsers ? [{ label: 'Reads', value: `Only the ${connection.onlyTestUsers} test ${connection.onlyTestUsers === 1 ? 'user' : 'users'} listed for staging, and their own numbers` }] : []),
        { label: 'Whose numbers', value: `Numbers ${mc} last read has, then people with an account recorded at ${connection.mc.name} or a company email at its Google domain, then people whose email only this RingCentral has` },
        { label: 'Keeps', value: 'Each user’s name, email, extension and status, and their direct numbers. The rest of what RingCentral sends is dropped before saving' },
        { label: 'Never reads', value: 'Calls, recordings, voicemail, SMS, contacts, presence, devices, emergency addresses, forwarding' },
        { label: 'Changes in RingCentral', value: 'Nothing' },
        { label: 'Last read', value: connection.lastReadAt ? <><LocalTime iso={connection.lastReadAt}/> · {connection.lastFailureCode ? readFailureWords(connection.lastFailureCode) : `${n(connection.lastReadUsers, 'user')}, ${n(connection.lastReadNumbers, 'number')}`}</> : connection.checksOn ? 'Not read yet' : 'The checks are off' },
      ]}/></div>
    </Disclosure>
    <div className="text-sm"><RcConnectGuideLink mcName={connection.mc.name}/></div>
    <DangerZone description={`Removing deletes the credentials${connection.lastGoodReadAt ? ` and the stored copy of ${mc} users` : ''}. It asks first.`}>
      <DangerRow title="Remove this connection" state={null} text={`${mc} numbers ${connection.checksOn && connection.state === 'CONNECTED' ? 'go back to' : 'stay'} checked by hand. Who added and removed it stays.`} action="Remove connection…" onAction={actions.remove}/>
    </DangerZone>
    {replacing && <ReplaceDialog connection={connection} onClose={() => closeReplace()} onReplaced={replaced}/>}
    {actions.dialogs}
  </div>;
}
