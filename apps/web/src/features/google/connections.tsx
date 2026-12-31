'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import { ArrowRight, ChevronRight, CircleCheck, CircleDashed, Ellipsis, KeyRound, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { CopyButton } from '@/components/ui/copy-button';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { Checkbox, Input, Select, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge, type StatusTone } from '@/components/ui/status-badge';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { ConnectGuide, ConnectGuideLink, GUIDE_INTRO, guideStepFor } from './connect-guide';
import { failureWords, possessive, type GoogleConnection, type GoogleConnections, type GoogleConnectionTest } from './types';
import { UnsavedMark, useSettingsPart } from '@/features/settings/save-bar';
import { RemovingWords, turningOffIds, useTurningOff, useTurningOffQuestion } from '@/features/settings/turning-off';
import { partsWords } from '@/features/settings/turning-off-words';
import { DangerRow, DangerZone } from '@/features/settings/danger-zone';

/**
 * Section 75, slice 1 (approved Dec 15, 2026): other MCs' own Google Workspace accounts in Settings › Google Workspace
 * (McGoogleConnectionsScreen, McGoogleConnectionScreen, McGoogleAddStepsScreen, McGoogleAddKeyScreen, McGoogleTestScreen,
 * McGoogleNeedsKeyScreen, McGoogleRemoveScreen). Each MC has its own service account key, stored encrypted by the API and
 * never shown again. Slice 2 added each MC's checks, slice 3 its one-click actions (the switch, asking for a code, the
 * change role from the test and the two Admin console ticks); sign-in comes in slice 4.
 */
const STATE: Record<string, [string, StatusTone]> = { CONNECTED: ['Connected', 'success'], NOT_TESTED: ['Not tested', 'neutral'], NEEDS_KEY: ['Needs a new key', 'danger'], REMOVED: ['Removed', 'neutral'] };
export function ConnectionStateBadge({ state }: { state: string }) { const [label, tone] = STATE[state] ?? [state, 'neutral' as StatusTone]; return <Badge label={label} tone={tone}/>; }
/** Wide enough for a key file (640px and up): adding an MC and replacing a key are on a computer only. */
const WIDE = '(min-width: 640px)';
function useWide() {
  return useSyncExternalStore(change => { const query = window.matchMedia(WIDE); query.addEventListener('change', change); return () => query.removeEventListener('change', change); },
    () => window.matchMedia(WIDE).matches, () => true);
}
/** Checks, Actions, Sign-in: green when on, grey with "off" when off, amber "paused" while the key is refused. */
function Parts({ parts, paused }: { parts: { checks: boolean; actions: boolean; signIn: boolean }; paused?: boolean }) {
  const one = (label: string, on: boolean) => <Badge key={label} label={on ? (paused ? `${label} paused` : label) : `${label} off`} tone={on ? (paused ? 'warning' : 'success') : 'neutral'}/>;
  return <span className="flex flex-wrap gap-1">{one('Checks', parts.checks)}{one('Actions', parts.actions)}{one('Sign-in', parts.signIn)}</span>;
}
const mcLine = (connection: GoogleConnection) => [connection.domain, connection.mc.mcNumber ? `MC ${connection.mc.mcNumber}` : null, connection.mc.accountsOnly ? 'accounts only' : null].filter(Boolean).join(' · ');
/** MCs that need someone first (a refused key, then untested), then by name. */
const ORDER: Record<string, number> = { NEEDS_KEY: 0, NOT_TESTED: 1 };
const STEP: Record<string, [string, string]> = { SIGN_IN: ['Signed in to Google', 'The MC’s own key was accepted.'], READ_USERS: ['Read users in the domain', 'Only the fields the checks use.'],
  READ_GROUP: ['Read the Dispatch group', 'Its members, for the group checks.'],
  CHANGE_ROLE: ['Change role in /Dispatch, /Support and /Leavers', 'Checked on one user there without changing anyone: the one-click actions can be turned on.'],
  // Section 83 slice 2: optional, like the change role: it never makes the key fail.
  MANAGE_GROUP: ['Manage the Dispatch group', 'The service account is a Manager of the group: its buttons come with the one-click actions.'] };
/** Steps that never make the key fail (the connection is Connected without them). */
const OWN_STEPS = new Set(['CHANGE_ROLE', 'MANAGE_GROUP']);
/** A failed Manage the Dispatch group step, in words (Google not answering keeps its own words). */
const MANAGE_WORDS = 'Not a Manager of the Dispatch group, or the Cloud Identity API is off. The group stays by hand; the other steps don’t depend on this one';
/**
 * The last test passed Manage the Dispatch group but the pass is cleared now: Google refused a group button since, or the
 * group or the key changed (an older API sends nothing). The words say all three, since the page can't tell which.
 */
const unconfirmedSince = (connection: GoogleConnection) => !!connection.actions && 'groupManagePassedAt' in connection.actions && connection.actions.groupManagePassedAt === null
  && !!connection.lastTest?.steps.some(step => step.key === 'MANAGE_GROUP' && step.ok);
const UNANSWERED = new Set(['TIMEOUT', 'NETWORK', 'HTTP_5XX', 'BAD_ANSWER', 'HTTP_429']);
const TEST_WORDS: Record<string, string> = { KEY_UNREADABLE: 'The stored key can’t be opened with this server’s GOOGLE_KEYS_ENCRYPTION_KEY: replace the key',
  NO_USER_IN_UNITS: 'Nobody is in /Dispatch, /Support or /Leavers yet, so the change role couldn’t be checked. Move someone there on purpose, then test again',
  HTTP_403: 'The service account’s change role is missing or doesn’t reach these units: check its second admin role in the MC’s Admin console' };
/** Admin console ticks not given yet, for the test's to-do lines (an older API sends none: nothing shown). */
const unticked = (connection: GoogleConnection) => !connection.actions ? [] : [...(!connection.actions.licensesConfirmedAt ? ['licenses'] : []), ...(!connection.actions.forwardingOffConfirmedAt ? ['forwarding'] : [])];

/** Reads the key file the browser picked (a JSON file of a few kilobytes) as text; it goes to the API once and is never kept here. */
async function readKeyFile(file: File | undefined) { return file ? (file.size > 8 * 1024 ? null : await file.text()) : ''; }

function TestResult({ result, name, ticks, redirectUris, onClose }: { result: GoogleConnectionTest; name: string; ticks: string[]; redirectUris?: string[]; onClose: () => void }) {
  // The change role is its own step: the key works (Connected) even while the actions can't be turned on yet.
  const passed = result.steps.filter(step => !OWN_STEPS.has(step.key)).every(step => step.ok);
  return <Dialog open size="sm" onClose={onClose} protectChanges={false} closeLabel="Close" title={`Test connection: ${name}`} description="Asked that MC’s Google as its own service account. Nobody was changed (the change role is checked with an empty update).">
    <ul className="space-y-3">
      {result.steps.map(step => <li key={step.key} className="flex gap-3">
        {step.ok ? <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success"/> : <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger"/>}
        <span className="text-sm"><span className="font-medium">{STEP[step.key]?.[0] ?? step.key}</span>{step.ok ? '' : ': failed'}
          <span className="block text-muted-foreground">{step.ok ? `${STEP[step.key]?.[1] ?? ''}${step.count !== undefined ? ` ${step.count} users${step.inUnits !== undefined ? `, ${step.inUnits} in /Dispatch, /Support or /Leavers` : ''}.` : ''}` : <>{step.key === 'MANAGE_GROUP' && !UNANSWERED.has(step.code ?? '') ? MANAGE_WORDS : TEST_WORDS[step.code ?? ''] ?? failureWords(step.code)}{guideStepFor(step.key, step.code) && <> See <ConnectGuideLink redirectUris={redirectUris} icon={false}>{guideStepFor(step.key, step.code)} of How to connect an MC’s Google account</ConnectGuideLink>.</>}</>}</span></span></li>)}
      {result.signInClient === false && <li className="flex gap-3"><CircleDashed aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground"/>
        <span className="text-sm"><span className="font-medium">Not added yet: sign-in client</span><span className="block text-muted-foreground">Sign in with Google stays off for this domain until it is.</span></span></li>}
      {passed && ticks.length > 0 && <li className="flex gap-3"><CircleDashed aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground"/>
        <span className="text-sm"><span className="font-medium">Not ticked yet: {possessive(name)} Admin console</span><span className="block text-muted-foreground">{ticks.length === 2 ? 'Licenses and forwarding' : ticks[0] === 'licenses' ? 'Licenses' : 'Forwarding'}, on the connection’s page. The actions need the license tick.</span></span></li>}
    </ul>
    <p className="mt-4 text-sm text-muted-foreground">{passed ? 'The connection is Connected. Its parts stay off until you turn them on.' : 'Nothing changed in Google or here. Fix it in the MC’s Admin console or Cloud project, then test again.'}</p>
  </Dialog>;
}

/** One MC connection's buttons and dialogs (Test, Replace key, Remove), for its row in the list and its own page. */
function useConnectionActions(connection: GoogleConnection, onRemoved?: () => void, openReplace = false, redirectUris?: string[]) {
  const router = useRouter(), toast = useToast(), wide = useWide();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [result, setResult] = useState<GoogleConnectionTest | null>(null);
  // ?replace=1 opens Replace key until it is closed, on a computer only. Worked out from useWide, so the server and the
  // browser agree on the first render; closing it leaves the address, so a reload doesn't open it again.
  const [chosen, setChosen] = useState<'key' | 'remove' | null>(null), [asked, setAsked] = useState(openReplace);
  const dialog = chosen ?? (asked && wide ? 'key' : null);
  const setDialog = (next: 'key' | 'remove' | null) => {
    setChosen(next);
    if (asked) { setAsked(false); if (!next || next === 'remove') router.replace(window.location.pathname, { scroll: false }); }
  };
  async function test() {
    setBusy(true); setError('');
    try { setResult(await mutate<GoogleConnectionTest>(`google/connections/${connection.id}/test`, 'POST')); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Couldn’t test the connection. Try again.')); }
    finally { setBusy(false); }
  }
  const dialogs = <>
    {result && <TestResult result={result} name={connection.mc.name} ticks={unticked(connection)} redirectUris={redirectUris} onClose={() => setResult(null)}/>}
    {dialog === 'key' && <ReplaceKeyDialog connection={connection} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); toast({ title: 'Saved. Testing the new key…' }); void test(); }}/>}
    {dialog === 'remove' && <RemoveDialog connection={connection} onClose={() => setDialog(null)} onRemoved={() => { setDialog(null); toast({ title: `${connection.domain} is no longer connected` }); if (onRemoved) onRemoved(); else router.refresh(); }}/>}
  </>;
  const testItem: MenuEntry = { label: 'Test connection', icon: RefreshCw, onSelect: () => void test(), disabled: busy };
  const keyItems: MenuEntry[] = wide ? [{ label: 'Replace key', icon: KeyRound, onSelect: () => setDialog('key') }] : [];
  // Destructive last, after a line (never a menu that starts with one).
  const withRemove = (items: MenuEntry[]): MenuEntry[] => [...items, ...(items.length ? [{ separator: true } as const] : []), { label: 'Remove connection', icon: Trash2, onSelect: () => setDialog('remove'), danger: true }];
  return { busy, error, test, wide, openKey: () => setDialog('key'), openRemove: () => setDialog('remove'), testItem, keyItems, withRemove, dialogs };
}

function ConnectionRow({ connection, redirectUris }: { connection: GoogleConnection; redirectUris?: string[] }) {
  const actions = useConnectionActions(connection, undefined, false, redirectUris);
  const paused = connection.state === 'NEEDS_KEY';
  const keyLine = paused ? <>Google refused the key <LocalTime iso={connection.keyRefusedAt ?? connection.lastTestAt ?? connection.keyAddedAt}/> ({failureWords(connection.keyRefusedCode) ?? 'refused'})</>
    : <>Key stored encrypted · added <LocalTime iso={connection.keyAddedAt}/>{connection.keyAddedBy ? ` by ${connection.keyAddedBy}` : ''}{connection.replaceBy && connection.state === 'CONNECTED' ? <> · replace by <LocalTime iso={connection.replaceBy}/></> : null}</>;
  const href = `/settings/google/${connection.id}`;
  return <li className="grid gap-3 border-t border-border px-5 py-4 first:border-t-0 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:[&>:not(:first-child)]:col-span-full lg:grid-cols-[minmax(0,1.3fr)_auto_minmax(0,1.4fr)_auto] lg:items-center">
    <div className="min-w-0"><Link href={href} data-row-link="" className="font-medium">{connection.mc.name}</Link><span className="block break-words text-sm text-muted-foreground">{mcLine(connection)}</span></div>
    <div><ConnectionStateBadge state={connection.state}/></div>
    <div className="min-w-0 space-y-1"><Parts parts={connection.parts} paused={paused}/><span className="block text-sm text-muted-foreground">{keyLine}</span></div>
    <div className="flex items-center gap-2 lg:justify-end"><div data-row-quiet="" className="flex flex-wrap items-center gap-2 max-sm:[&_[data-slot=button]]:min-h-10">
      {/* The row opens the connection (section 103). The one main button follows what the connection needs; replacing a key needs the key file, so it's on a computer only. */}
      {connection.state === 'NEEDS_KEY' ? <Button size="sm" className="hidden sm:inline-flex" onClick={actions.openKey}><KeyRound aria-hidden="true" className="size-4"/>Replace key</Button>
        : connection.state === 'NOT_TESTED' ? <Button size="sm" disabled={actions.busy} onClick={() => void actions.test()}><RefreshCw aria-hidden="true" className="size-4"/>{actions.busy ? 'Testing…' : 'Test connection'}</Button>
          : null}
      <DropdownMenu label={`More for ${connection.mc.name}`} triggerIcon={Ellipsis} align="end" items={actions.withRemove([actions.testItem, ...actions.keyItems])}/></div>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground max-sm:hidden max-lg:ml-auto"/>
    </div>
    {actions.error && <div className="lg:col-span-4"><Notice message={actions.error} error/></div>}
    {actions.dialogs}
  </li>;
}

/** Settings › Google Workspace's Connections card: the main company first, then each MC, the ones that need someone first. */
export function GoogleConnectionsCard({ data }: { data: GoogleConnections }) {
  const refused = data.connections.filter(connection => connection.state === 'NEEDS_KEY');
  const sorted = [...data.connections].sort((a, b) => (ORDER[a.state] ?? 2) - (ORDER[b.state] ?? 2) || a.mc.name.localeCompare(b.mc.name));
  return <div className="space-y-4">
    {refused.map(connection => <Alert key={connection.id} tone="danger" title={`${connection.mc.name}: Google refused the key`}>
      <span className="block">Its emails stay checked by hand until a new key passes the test.</span>
      <span className="mt-2 hidden sm:block"><Button size="sm" asChild><Link href={`/settings/google/${connection.id}?replace=1`}><KeyRound aria-hidden="true" className="size-4"/>Replace key</Link></Button></span>
      <span className="block sm:hidden">Replace the key from a computer: it needs the key file.</span></Alert>)}
    {!data.encryptionReady && <Alert tone="info" title="MC connections need an encryption key">Add GOOGLE_KEYS_ENCRYPTION_KEY (32 random bytes, base64, different from the other keys) in the API’s settings on Render, then deploy. MC keys are stored encrypted with it.</Alert>}
    <Card><CardHeader title="Connections" description="The main company first, then MCs that need you. An email is checked against the connection for its domain; other domains stay checked by hand."/>
      <ul>
        <li className="grid gap-3 px-5 py-4 lg:grid-cols-[minmax(0,1.3fr)_auto_minmax(0,1.4fr)_auto] lg:items-center">
          <div className="min-w-0"><span className="font-medium">Main company</span><span className="block break-words text-sm text-muted-foreground">{data.main.domain ?? 'No domain set'} · from Render’s settings</span></div>
          <div>{data.main.connected ? <Badge label="Connected" tone="success"/> : <Badge label="Not connected" tone="neutral"/>}</div>
          <div className="min-w-0 space-y-1"><Parts parts={data.main.parts}/><span className="block text-sm text-muted-foreground">Key in Render’s settings{data.main.lastReadAt ? <> · last read <LocalTime iso={data.main.lastReadAt}/></> : null}</span></div>
          <div className="flex lg:justify-end"><Button size="sm" variant="outline" asChild><a href="#main">Settings below</a></Button></div>
        </li>
        {sorted.map(connection => <ConnectionRow key={connection.id} connection={connection} redirectUris={data.redirectUris}/>)}
      </ul>
      {!data.connections.length && <p className="border-t border-border px-5 py-4 text-sm text-muted-foreground">No MC is connected yet. Emails at other MCs’ domains stay checked by hand.</p>}
    </Card>
    <div className="text-sm"><ConnectGuideLink redirectUris={data.redirectUris}/></div>
    {!data.mcs.length && data.encryptionReady && <p className="text-sm text-muted-foreground">Every MC in Lists has a connection already.</p>}
    <div className="grid gap-6 lg:grid-cols-2">
      <div><h3 className="text-sm font-semibold">Why one key per MC</h3><p className="mt-1 text-sm leading-5 text-muted-foreground">Each MC is a separate Google account. Its own service account and key mean a leaked key reaches one company only, and each can be removed alone. The same service account twice is refused.</p></div>
      <div><h3 className="text-sm font-semibold">Where the keys live</h3><p className="mt-1 text-sm leading-5 text-muted-foreground">The main key stays in Render’s settings. MC keys are pasted here once, stored encrypted and never shown again: this page shows only the service account, the key’s ID and when it was added. Set Google’s 90-day key expiry in each MC’s Cloud project.</p></div>
    </div>
  </div>;
}

/** The page header's main button: Add an MC's Google account (a computer only: it needs the key file). */
export function AddConnectionButton({ data }: { data: GoogleConnections }) {
  const [adding, setAdding] = useState(false);
  return <>
    <Button className="hidden sm:inline-flex" disabled={!data.encryptionReady || !data.mcs.length} onClick={() => setAdding(true)}><Plus aria-hidden="true" className="size-4"/>Add an MC’s Google account</Button>
    {adding && <AddConnectionDialog data={data} onClose={() => setAdding(false)}/>}
  </>;
}

/** Add an MC's Google account: step 1 the guide (section 79: the Google-side steps in order, with how to do each), step 2 the key, the sign-in client and a code. */
function AddConnectionDialog({ data, onClose }: { data: GoogleConnections; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [step, setStep] = useState<1 | 2>(1);
  const [mcId, setMcId] = useState(data.mcs[0]?.id ?? ''), [domain, setDomain] = useState('');
  const [keyText, setKeyText] = useState(''), [fileName, setFileName] = useState(''), [clientId, setClientId] = useState(''), [secret, setSecret] = useState(''), [code, setCode] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const mc = data.mcs.find(one => one.id === mcId);
  const domainOk = /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(domain.trim().toLowerCase()) && domain.trim().toLowerCase() !== data.mainDomain;
  async function save() {
    setBusy(true); setError('');
    try {
      const saved = await mutate<GoogleConnection>('google/connections', 'POST', { mcId, domain: domain.trim().toLowerCase(), key: keyText, code: code.trim(),
        ...(clientId.trim() ? { oauthClientId: clientId.trim(), oauthClientSecret: secret.trim() } : {}) });
      // Tested at once, as the design's Save and test: the page then shows the result and its state.
      const tested = await mutate<GoogleConnectionTest>(`google/connections/${saved.id}/test`, 'POST').catch(() => null);
      toast({ title: !tested ? `${saved.mc.name} added. Test it on its page.` : tested.steps.filter(step => !OWN_STEPS.has(step.key)).every(step => step.ok) ? `${saved.mc.name} added and connected` : `${saved.mc.name} added, but the test failed: see its page` });
      onClose(); router.push(`/settings/google/${saved.id}`);
    } catch (failure) { setError(errorMessage(failure, 'Couldn’t add the connection. Try again.')); }
    finally { setBusy(false); }
  }
  if (step === 1) return <Dialog open size="lg" onClose={onClose} title="Add an MC’s Google account" description="Step 1 of 2 · Do these in the MC’s Google first, in this order. Nothing here reaches Google yet."
    actions={<Button disabled={!mcId || !domainOk} onClick={() => setStep(2)}>Next: the key<ArrowRight aria-hidden="true" className="size-4"/></Button>}>
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Select id="mc-google-mc" label="MC" value={mcId} onChange={event => setMcId(event.currentTarget.value)} width="full" hint="One connection per MC. Accounts-only MCs are listed too."
          options={data.mcs.map(one => ({ value: one.id, label: `${one.name}${one.mcNumber ? ` · MC ${one.mcNumber}` : ''}` }))}/>
        <Input id="mc-google-domain" label="Its Google domain" value={domain} onChange={event => setDomain(event.currentTarget.value)} width="full" placeholder="lakeside.example" autoComplete="off"
          hint="One domain; not the main company’s." error={domain && !domainOk ? (domain.trim().toLowerCase() === data.mainDomain ? 'That’s the main company’s domain.' : 'Enter a domain like lakeside.example.') : undefined}/>
      </div>
      <p className="text-sm text-muted-foreground">{GUIDE_INTRO}</p>
      <ConnectGuide mcName={mc?.name} domain={domainOk ? domain.trim().toLowerCase() : undefined} redirectUris={data.redirectUris}/>
      <Alert tone="info" title="Each part can wait">Steps 1 to 6 are enough to start. Everything stays off until the test passes and you turn each part on; sign-in can be added later.</Alert>
    </div>
  </Dialog>;
  return <Dialog open size="lg" onClose={onClose} busy={busy} title={`${mc?.name ?? 'MC'}: key and sign-in client`} description="Step 2 of 2 · stored encrypted and never shown again."
    actions={<><Button variant="ghost" disabled={busy} onClick={() => { setFileName(''); setKeyText(''); setStep(1); }}>Back</Button><Button disabled={busy || !keyText.trim() || !code.trim() || (!!clientId.trim() !== !!secret.trim())} onClick={() => void save()}>{busy ? 'Saving and testing…' : 'Save and test'}</Button></>}>
    <div className="space-y-4">
      <KeyFields fileName={fileName} keyText={keyText} onFile={async file => { const text = await readKeyFile(file); if (text === null) { setError('That file is larger than a service account key (8 KB at most).'); return; } setError(''); setFileName(file?.name ?? ''); setKeyText(text); }}
        onPaste={text => { setFileName(''); setKeyText(text); }}/>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id="mc-google-client" label="Sign-in client ID" optional value={clientId} onChange={event => setClientId(event.currentTarget.value)} width="full" autoComplete="off"/>
        <Input id="mc-google-secret" label="Sign-in client secret" optional type="password" value={secret} onChange={event => setSecret(event.currentTarget.value)} width="full" autoComplete="off" hint="Only for Sign in with Google; you can add it later."/>
      </div>
      {!!data.redirectUris?.length && <div className="space-y-1 text-sm"><p className="font-medium">Redirect URIs to register on the client</p>
        {data.redirectUris.map(uri => <div key={uri} className="flex flex-wrap items-center gap-2"><code className="break-all">{uri}</code><CopyButton text={uri} label="Copy" size="sm"/></div>)}</div>}
      <Input id="mc-google-code" label="Your authenticator code" value={code} onChange={event => setCode(event.currentTarget.value)} inputMode="numeric" autoComplete="one-time-code" width="sm" hint="A key is a secret, so adding one asks for your code."/>
      <Notice message={error} error/>
    </div>
  </Dialog>;
}

function KeyFields({ fileName, keyText, onFile, onPaste }: { fileName: string; keyText: string; onFile: (file: File | undefined) => void; onPaste: (text: string) => void }) {
  return <div className="space-y-3">
    <Input id="mc-google-key-file" label="Service account key (JSON file)" type="file" accept=".json,application/json" width="full" onChange={event => onFile(event.currentTarget.files?.[0])}
      hint={fileName ? `Read ${fileName}. It is sent once, stored encrypted and never shown again.` : 'The file Google downloaded when you made the key. Up to 8 KB.'}/>
    <Textarea id="mc-google-key-text" label="Or paste the key" optional rows={3} value={fileName ? '' : keyText} disabled={!!fileName} onChange={event => onPaste(event.currentTarget.value)} placeholder={'{ "type": "service_account", … }'}
      spellCheck={false} autoComplete="off" hint="Refused if it isn’t a service account key, or its service account is already the main connection’s or another MC’s."/>
  </div>;
}

function ReplaceKeyDialog({ connection, onClose, onSaved }: { connection: GoogleConnection; onClose: () => void; onSaved: () => void }) {
  const [keyText, setKeyText] = useState(''), [fileName, setFileName] = useState(''), [clientId, setClientId] = useState(''), [secret, setSecret] = useState(''), [code, setCode] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function save() {
    setBusy(true); setError('');
    try { await mutate(`google/connections/${connection.id}/key`, 'POST', { version: connection.version, code: code.trim(), ...(keyText.trim() ? { key: keyText } : {}),
      ...(clientId.trim() ? { oauthClientId: clientId.trim(), oauthClientSecret: secret.trim() } : {}) }); onSaved(); }
    catch (failure) { setError(errorMessage(failure, 'Couldn’t save. Try again.')); }
    finally { setBusy(false); }
  }
  const refused = connection.state === 'NEEDS_KEY';
  return <Dialog open size="md" onClose={onClose} busy={busy} title={`Replace the key for ${connection.mc.name}`}
    description={refused ? `Google refused the stored key (${failureWords(connection.keyRefusedCode) ?? 'refused'}). Usually it expired after 90 days or was deleted in the MC’s Cloud project.` : 'A new key file, a sign-in client, or both.'}
    actions={<Button disabled={busy || (!keyText.trim() && !clientId.trim()) || !code.trim() || (!!clientId.trim() !== !!secret.trim())} onClick={() => void save()}>{busy ? 'Saving…' : 'Replace and test'}</Button>}>
    <div className="space-y-4">
      <KeyFields fileName={fileName} keyText={keyText} onFile={async file => { const text = await readKeyFile(file); if (text === null) { setError('That file is larger than a service account key (8 KB at most).'); return; } setError(''); setFileName(file?.name ?? ''); setKeyText(text); }}
        onPaste={text => { setFileName(''); setKeyText(text); }}/>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id="mc-google-client" label={connection.signInClient ? 'New sign-in client ID' : 'Sign-in client ID'} optional value={clientId} onChange={event => setClientId(event.currentTarget.value)} width="full" autoComplete="off"/>
        <Input id="mc-google-secret" label="Its secret" optional type="password" value={secret} onChange={event => setSecret(event.currentTarget.value)} width="full" autoComplete="off"/>
      </div>
      <Input id="mc-google-code" label="Your authenticator code" value={code} onChange={event => setCode(event.currentTarget.value)} inputMode="numeric" autoComplete="one-time-code" width="sm"/>
      <Alert tone="info" title="What happens">The old key is deleted here when the new one is saved, and the new one is tested at once. Delete the old key in the MC’s Cloud project too.</Alert>
      <Notice message={error} error/>
    </div>
  </Dialog>;
}

function RemoveDialog({ connection, onClose, onRemoved }: { connection: GoogleConnection; onClose: () => void; onRemoved: () => void }) {
  const [typed, setTyped] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const matches = typed.trim().toLowerCase() === connection.domain, asked = useTurningOff(`google/${connection.id}/remove`), parts = partsWords(connection.parts, null, true), marks = connection.marks ?? 0;
  async function remove() {
    setBusy(true); setError('');
    try { await mutate(`google/connections/${connection.id}/remove`, 'POST', { version: connection.version, domain: typed.trim() }); onRemoved(); }
    catch (failure) { setError(errorMessage(failure, 'Couldn’t remove the connection. Try again.')); }
    finally { setBusy(false); }
  }
  return <Dialog open size="sm" tone="danger" focusTitle describedBy={turningOffIds('mc-google-remove-says')} onClose={onClose} busy={busy} title={`Remove ${possessive(connection.mc.name)} connection?`} description={`${connection.domain} goes back to checked by hand.`}
    actions={<Button variant="destructive" disabled={busy || !matches || asked.waiting} onClick={() => void remove()}><Trash2 aria-hidden="true" className="size-4"/>{busy ? 'Removing…' : 'Remove connection'}</Button>}>
    <div className="space-y-4">
      <RemovingWords id="mc-google-remove-says" service="GOOGLE" asked={asked}/>
      <ul className="list-disc space-y-2 pl-5 text-sm">
        {parts && <li>{parts}</li>}
        <li>Deleted now: the key, the sign-in secret, {marks ? '' : 'and '}what the workspace read from this Google account{marks ? `, and ${marks === 1 ? '1 email' : `${marks} emails`} marked as known or kept on` : ''}.</li>
        <li>Kept: who added and removed this connection, in the security history.</li>
        <li>Nothing changes in the MC’s Google account. Remove the service account’s roles there, and delete its key.</li>
      </ul>
      <Input id="mc-google-remove" label="Type the domain to confirm" value={typed} onChange={event => setTyped(event.currentTarget.value)} width="full" autoComplete="off" hint="Remove connection waits until it matches."/>
      <Notice message={error} error/>
    </div>
  </Dialog>;
}

/** One MC connection's page (McGoogleConnectionScreen). */
export function GoogleConnectionView({ connection, openReplace = false }: { connection: GoogleConnection; openReplace?: boolean }) {
  const router = useRouter();
  const actions = useConnectionActions(connection, () => router.push('/settings/google'), openReplace);
  const needsKey = connection.state === 'NEEDS_KEY';
  const more = needsKey && actions.wide ? [actions.testItem] : actions.keyItems;
  const test = connection.lastTest;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center gap-2">
      {needsKey && <Button className="hidden sm:inline-flex" onClick={actions.openKey}><KeyRound aria-hidden="true" className="size-4"/>Replace key</Button>}
      <Button variant="outline" className={needsKey ? 'sm:hidden' : undefined} disabled={actions.busy} onClick={() => void actions.test()}><RefreshCw aria-hidden="true" className="size-4"/>{actions.busy ? 'Testing…' : 'Test connection'}</Button>
      {connection.parts.checks && !needsKey && <ReadNowButton connectionId={connection.id}/>}
      {more.length > 0 && <DropdownMenu label="More" triggerIcon={Ellipsis} align="end" items={more}/>}
    </div>
    <Notice message={actions.error} error/>
    {connection.state === 'NEEDS_KEY' && <Alert tone="danger" title="Google refused the key">Its emails stay checked by hand until a new key passes the test. Replace the key from a computer: it needs the key file.</Alert>}
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <Card><CardHeader title="Connection"/><CardBody><DescriptionList layout="rows" items={[
        { label: 'Domain', value: `${connection.domain} only` },
        { label: 'MC', value: `${connection.mc.name}${connection.mc.mcNumber ? ` · MC ${connection.mc.mcNumber}` : ''}${connection.mc.accountsOnly ? ' · accounts only' : ''}` },
        { label: 'Service account', value: <span className="break-all">{connection.serviceAccount}</span> },
        { label: 'Key', value: <>{connection.keyId ? `ID ${connection.keyId} · ` : ''}stored encrypted · added <LocalTime iso={connection.keyAddedAt}/>{connection.keyAddedBy ? ` by ${connection.keyAddedBy}` : ''}{connection.replaceBy ? <> · replace by <LocalTime iso={connection.replaceBy}/></> : null}</> },
        { label: 'Sign-in client', value: connection.signInClient ? <span className="break-all">{connection.signInClient.clientId} · secret {connection.signInClient.secretStored ? 'stored encrypted' : 'not stored'}</span> : 'Not added (optional)' },
        { label: 'Last test', value: connection.lastTestAt ? <><LocalTime iso={connection.lastTestAt}/> · {!test?.steps.filter(step => !OWN_STEPS.has(step.key)).every(step => step.ok) ? 'something failed' : test.steps.every(step => step.ok) ? (unconfirmedSince(connection) ? 'everything worked then; Manage the Dispatch group isn’t confirmed now (Google refused it, or the group or key changed): test again' : 'everything worked') : test.steps.find(step => step.key === 'CHANGE_ROLE')?.ok === false ? 'key works; change role not confirmed' : 'key works; Manage the Dispatch group not confirmed (the group stays by hand)'}</> : 'Not tested yet' },
        ...(connection.checks ? [{ label: 'Last read', value: connection.checks.lastGoodReadAt ? <><LocalTime iso={connection.checks.lastGoodReadAt}/>{connection.checks.users !== null ? ` · ${connection.checks.users} users` : ''}</> : connection.parts.checks ? 'Within the hour, in business hours' : 'Checks are off' }] : []),
      ]}/></CardBody></Card>
      {connection.checks ? <ChecksCard key={connection.version} connection={connection}/> : <Card><CardHeader title="Parts" description="Each comes with a later update and stays off until then."/><CardBody className="space-y-3">
        <Parts parts={connection.parts}/>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Read-only checks: what this MC’s Google says on IT’s checklists and in Compared with Google.</li>
          <li>One-click actions: Create, Restore, Archive or Suspend, in this MC’s /Dispatch, /Support and /Leavers.</li>
          <li>Sign in with Google for staff whose email is at {connection.domain}, with this MC’s own sign-in client.</li>
        </ul>
      </CardBody></Card>}
      {connection.actions && <RolesCard connection={connection}/>}
    </div>
    <p className="text-sm text-muted-foreground">Only administrators change this. Adding or replacing a key and turning on the actions ask for your authenticator code; every change is in the security history, never with the key.</p>
    <McDangerZone connection={connection} onRemove={actions.openRemove}/>
    {actions.dialogs}
  </div>;
}

/** Read Google now for one MC (slice 2): a full read of its Google account, unless one ran in the last minute. */
function ReadNowButton({ connectionId }: { connectionId: string }) {
  const router = useRouter(), toast = useToast();
  const [busy, setBusy] = useState(false);
  return <Button variant="outline" disabled={busy} onClick={async () => {
    setBusy(true);
    try {
      const result = await mutate<{ read: boolean; failureCode?: string; reading?: boolean }>('google/read', 'POST', { connectionId });
      toast(result.read ? { title: 'Google read' } : result.reading ? { title: 'Google is being read now', description: 'Refresh in a minute to see it.' }
        : result.failureCode ? { title: 'Couldn’t read Google', description: failureWords(result.failureCode) ?? undefined } : { title: 'Read less than a minute ago' });
      router.refresh();
    } catch (failure) { toast({ title: 'Couldn’t read Google', description: errorMessage(failure, 'Try again.') }); }
    finally { setBusy(false); }
  }}><RefreshCw aria-hidden="true" className="size-4"/>{busy ? 'Reading…' : 'Read Google now'}</Button>;
}

/**
 * An MC's checks, Dispatch group and the two Admin console confirmations (sections 75 and 78): one part of the page's form,
 * saved together to the connection's settings with its version. One-click actions ask for a code and apply at once, so they wait
 * while the form has unsaved changes. Sign in with Google is turned on and off on Settings › Sign-in.
 */
function ChecksCard({ connection }: { connection: GoogleConnection }) {
  const checks = connection.checks!;
  const confirmations = connection.actions;
  const initial = () => ({ checksOn: connection.parts.checks, group: checks.dispatchGroup ?? '', licenses: !!confirmations?.licensesConfirmedAt, forwardingOff: !!confirmations?.forwardingOffConfirmedAt });
  const [form, setForm] = useState(initial);
  const patch = (next: Partial<ReturnType<typeof initial>>) => setForm(current => ({ ...current, ...next }));
  const ready = connection.state === 'CONNECTED';
  const checksChanges = +(form.checksOn !== connection.parts.checks) + +((form.group.trim().toLowerCase() || null) !== checks.dispatchGroup);
  const confirmChanges = confirmations ? +(form.licenses !== !!confirmations.licensesConfirmedAt) + +(form.forwardingOff !== !!confirmations.forwardingOffConfirmedAt) : 0;
  // Turning the checks off: whose accounts the workspace stops seeing, asked at Save changes (RegisterSaysChecksOffScreen).
  const { waiting, confirm, describedBy, readAgain } = useTurningOffQuestion({ path: connection.parts.checks && !form.checksOn ? `google/${connection.id}/checks` : null, service: 'GOOGLE', also: partsWords(connection.parts, connection.mc.name) });
  useSettingsPart({ label: `${possessive(connection.mc.name)} Google settings`, order: 10, changes: checksChanges + confirmChanges, discard: () => setForm(initial()),
    waiting, readAgain, confirm, confirmWords: { title: `Turn off ${possessive(connection.mc.name)} checks?`, action: 'Turn off', description: 'Google', describedBy },
    save: () => mutate(`google/connections/${connection.id}/settings`, 'POST', { version: connection.version, checksOn: form.checksOn, dispatchGroup: form.group.trim() || null,
      ...(confirmations ? { licensesConfirmed: form.licenses, forwardingOffConfirmed: form.forwardingOff } : {}) }).then(() => undefined) });
  const by = (at: string | null, who: string | null, otherwise: string) => at ? <>Ticked{who ? ` by ${who}` : ''}, <LocalTime iso={at}/></> : otherwise;
  return <>
    <Card><CardHeader title={<>Checks<UnsavedMark show={checksChanges > 0}/></>} description="Turning the checks off turns the one-click actions and sign-in off too."/><CardBody className="space-y-4">
      <Switch id="mc-google-checks" label="Read-only checks" checked={form.checksOn} disabled={!form.checksOn && !ready}
        description={ready || connection.parts.checks ? 'Every hour 7 AM to 7 PM Eastern, and when a checklist opens.' : 'Starts once a test passes.'}
        onCheckedChange={on => patch({ checksOn: on })}/>
      {checks.failureCode && connection.parts.checks && <Notice message={`The last read failed: ${failureWords(checks.failureCode)}. The workspace tries again in 15 minutes.`} error/>}
      <Input id="mc-google-group" label="Dispatch group" optional placeholder={`dispatch@${connection.domain}`} value={form.group} maxLength={254}
        hint={`The group at ${connection.domain} that holds this MC’s dispatchers. Empty: no group checks for ${connection.mc.name}.`} onChange={event => patch({ group: event.currentTarget.value })}/>
      {checks.groupFailureCode && <Notice message={`The last read couldn’t read this group: ${failureWords(checks.groupFailureCode)}. Users were still read.`} error/>}
      {connection.signIn && <p className="border-t border-border pt-4 text-sm text-muted-foreground">Sign in with Google is {connection.parts.signIn ? 'on' : 'off'}{connection.signIn.linked ? ` (${connection.signIn.linked} linked)` : ''}. It’s turned on and off on <Link href="/settings/sign-in" className="text-foreground underline underline-offset-4">Settings › Sign-in</Link>.</p>}
      <p className="text-sm text-muted-foreground">Dispatch group buttons work here too while Test connection confirms the Manager role (guide step 7). Not offered for any MC: Delete, auto-reply and forwarding (done by hand in the MC’s Admin console).</p>
    </CardBody></Card>
    {confirmations && <Card><CardHeader title={<>Before Create in Google<UnsavedMark show={confirmChanges > 0}/></>} description={`Google’s Directory can’t show these, so you confirm them in ${possessive(connection.mc.name)} Admin console. Saved with the page; Create waits for both.`}/><CardBody className="space-y-3">
      <Checkbox id="mc-google-forwarding" label={`Automatic forwarding to outside addresses is off for ${connection.domain}`} checked={form.forwardingOff}
        description={by(confirmations.forwardingOffConfirmedAt, confirmations.forwardingOffConfirmedBy, 'Admin console › Apps › Gmail › End user access.')} onChange={event => patch({ forwardingOff: event.currentTarget.checked })}/>
      <Checkbox id="mc-google-licenses" label="Licenses are assigned automatically in /Dispatch and /Support" checked={form.licenses}
        description={by(confirmations.licensesConfirmedAt, confirmations.licensesConfirmedBy, 'The actions need this; Create in Google waits for it.')} onChange={event => patch({ licenses: event.currentTarget.checked })}/>
    </CardBody></Card>}
  </>;
}

/** Slice 4: what turning an MC's sign-in on still needs (the API refuses the same, 409); null when it can be turned on. */
export function signInNeeds(connection: GoogleConnection) {
  return connection.state === 'NEEDS_KEY' ? 'Google refused its key: replace the key first.' : !connection.parts.checks ? 'Turn on its read-only checks first.'
    : connection.state !== 'CONNECTED' ? 'Starts once a test passes.'
      : !connection.signInClient?.secretStored ? `Add ${possessive(connection.mc.name)} sign-in client first (Google Workspace › ${connection.mc.name} › More › Replace key).` : null;
}

/** Turning on an MC's actions or sign-in asks for the administrator's current code (McGoogleConnectionScreen: "Needs a fresh code"). */
export function PartCodeDialog({ part, connection, onClose, onSaved }: { part: 'actions' | 'signIn'; connection: GoogleConnection; onClose: () => void; onSaved: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function save() {
    setBusy(true); setError('');
    try { await mutate(`google/connections/${connection.id}/settings`, 'POST', { version: connection.version, checksOn: connection.parts.checks, ...(part === 'actions' ? { actionsOn: true } : { signInOn: true }), code: code.trim() }); onSaved(); }
    catch (failure) {
      setError(errorMessage(failure, 'That didn’t save. Try again.'));
      if (failure instanceof ApiError && failure.kind === 'conflict') router.refresh();
    }
    finally { setBusy(false); }
  }
  const actions = part === 'actions';
  return <Dialog open size="sm" onClose={onClose} busy={busy} title={actions ? `Turn on one-click actions for ${connection.mc.name}` : `Turn on Sign in with Google for ${connection.mc.name}`}
    description={actions ? `IT’s buttons will change accounts in ${possessive(connection.mc.name)} Google: create, restore, archive or suspend, and new passwords, in /Dispatch, /Support and /Leavers only, and members of its Dispatch group once the test confirms the Manager role.`
      : `Staff whose email is @${connection.domain} can link their Google account and sign in with it, through ${possessive(connection.mc.name)} own sign-in client. Two-step verification still applies.`}
    actions={<Button disabled={busy || !code.trim()} onClick={() => void save()}>{busy ? 'Turning on…' : actions ? 'Turn on actions' : 'Turn on sign-in'}</Button>}>
    <div className="space-y-4">
      <Input id="mc-google-part-code" label="Your authenticator code" value={code} onChange={event => setCode(event.currentTarget.value)} inputMode="numeric" autoComplete="one-time-code" width="sm"/>
      <Notice message={error} error/>
    </div>
  </Dialog>;
}

/** Slice 3: what the MC's service account may do, from the last test (McGoogleConnectionScreen). */
function RolesCard({ connection }: { connection: GoogleConnection }) {
  const steps = connection.lastTest?.steps ?? [];
  const read = steps.some(step => step.key === 'READ_USERS' && step.ok), change = steps.find(step => step.key === 'CHANGE_ROLE'), manage = steps.find(step => step.key === 'MANAGE_GROUP');
  const group = connection.checks?.dispatchGroup ?? null;
  const line = (ok: boolean | null, title: string, what: string) => <li className="flex gap-3">
    {ok ? <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success"/> : ok === false ? <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger"/> : <CircleDashed aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground"/>}
    <span className="text-sm"><span className="font-medium">{title}</span><span className="block text-muted-foreground">{what}</span></span></li>;
  const changeWhy = change && !change.ok ? TEST_WORDS[change.code ?? ''] ?? failureWords(change.code) : null;
  return <Card><CardHeader title={`What ${possessive(connection.mc.name)} service account may do`} description={`From the last test. Granted in ${possessive(connection.mc.name)} Admin console by its super admin.`}/><CardBody>
    <ul className="space-y-3">
      {line(connection.lastTest ? read : null, 'Role 1 · Users: read · Groups: read · whole domain', `Checks for everyone at ${connection.domain}`)}
      {line(change ? change.ok : null, 'Role 2 · Users: create, update, archive, suspend · 3 units', changeWhy ?? 'One-click actions in /Dispatch, /Support and /Leavers')}
      {line(change ? change.ok : null, 'Role 2 · Users: security settings · 3 units', changeWhy ?? 'Sign out everywhere; remove app passwords and app access')}
      {/* Section 83 slice 2: the Manager role of the MC's own Dispatch group (no admin group role). */}
      {group && (unconfirmedSince(connection)
        ? line(null, `Manager of ${group}`, 'Not confirmed since the last test (Google refused it, or the group or key changed): the group stays by hand. Test connection checks it; guide step 7 says how to fix a refusal.')
        : line(manage ? manage.ok : null, `Manager of ${group}`, manage && !manage.ok ? `${UNANSWERED.has(manage.code ?? '') ? failureWords(manage.code) : MANAGE_WORDS}. Guide step 7 says how.`
          : manage ? `Add and remove members of ${possessive(connection.mc.name)} Dispatch group only` : 'Not tested yet: Test connection checks it, read only.'))}
    </ul>
    {!change && <p className="mt-3 text-sm text-muted-foreground">Not tested yet: Test connection checks the change role without changing anyone.</p>}
  </CardBody></Card>;
}

/**
 * An MC's Danger zone (section 78): one-click actions change accounts in its Google (turning on asks for a code, as before), and
 * removing the connection deletes its key. Both apply at once and wait while the page has unsaved changes.
 */
function McDangerZone({ connection, onRemove }: { connection: GoogleConnection; onRemove: () => void }) {
  const router = useRouter(), toast = useToast();
  const [asking, setAsking] = useState<'on' | 'off' | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const confirmations = connection.actions;
  const on = connection.parts.actions;
  async function turnOff() {
    setBusy(true); setError('');
    try { await mutate(`google/connections/${connection.id}/settings`, 'POST', { version: connection.version, checksOn: connection.parts.checks, actionsOn: false }); setAsking(null); toast({ title: 'Actions off' }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'That didn’t save. Try again.')); if (failure instanceof ApiError && failure.kind === 'conflict') router.refresh(); }
    finally { setBusy(false); }
  }
  // What turning the actions on still needs (the API refuses the same, 409).
  const blocked = on ? null : connection.state === 'NEEDS_KEY' ? 'Replace the key first.' : !connection.parts.checks ? 'Turn read-only checks on first.' : connection.state !== 'CONNECTED' ? 'Starts once a test passes.'
    : !confirmations?.changeRolePassedAt || !confirmations.licensesConfirmedAt ? 'Test the connection and confirm both first: the change role must pass, and licenses must be confirmed (Before Create in Google).' : null;
  return <DangerZone description="These change accounts in Google or remove this connection. Each asks first and takes effect at once.">
    {confirmations && <DangerRow title="One-click actions on IT checklists" state={<Badge label={on ? 'On' : 'Off'} tone={on ? 'success' : 'neutral'}/>}
      text={`Create, restore, archive or suspend, and new passwords, in ${possessive(connection.mc.name)} /Dispatch, /Support and /Leavers only, and the Dispatch group once the test confirms the Manager role. Turning on asks for your authenticator code.`}
      blocked={blocked} action={on ? 'Turn off…' : 'Turn on…'} onAction={() => { setAsking(on ? 'off' : 'on'); setError(''); }}/>}
    <DangerRow title="Remove this connection" state={null} text={`${connection.domain} goes back to being checked by hand and its staff can’t sign in with Google. You type the domain to confirm.`}
      action="Remove connection…" onAction={onRemove}/>
    {asking === 'on' && <PartCodeDialog part="actions" connection={connection} onClose={() => setAsking(null)} onSaved={() => { setAsking(null); toast({ title: 'Actions on' }); router.refresh(); }}/>}
    {asking === 'off' && <Dialog open size="sm" onClose={() => setAsking(null)} busy={busy} protectChanges={false} title={`Turn off one-click actions for ${connection.mc.name}?`}
      description="The buttons leave IT’s checklists at once; IT does these steps by hand in Google. Turning them on again asks for your code."
      actions={<Button disabled={busy} onClick={() => void turnOff()}>{busy ? 'Saving…' : 'Turn off'}</Button>}><Notice message={error} error/></Dialog>}
  </DangerZone>;
}
