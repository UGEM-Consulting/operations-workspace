'use client';
// Sections 60 and 61: keywords that find every ending, suggested words, Try a message, and Claude reading the messages the
// keywords flag. What Claude answered only ever suggests: the keywords and the claims team still decide.
import { useState, type ReactNode, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Input, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { Switch } from '@/components/ui/switch';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { PageCrumb, useUnsavedChanges } from '@/components/shell-context';
import { SettingsTitle } from '@/features/settings/settings-title';
import { errorMessage, mutate } from '@/lib/client-api';
import { readable, withFallback, type ClaudeResults, type ClaudeSettings, type ClaudeState, type CoDriverSettings, type ItAdminSettings, type TranslateSettings, type TryAnswer } from './types';
import { CoDriverIcon } from '@/components/ui/co-driver-icon';
import { ClaudeHelpingCards } from './claude-results';

const KIND_WORDS: Record<string, string> = withFallback({ CARGO: 'Cargo', AUTO_LIABILITY: 'Accident', OWN_EQUIPMENT: 'Our truck' } as Record<string, string>, readable);
const SURE_WORDS: Record<string, string> = withFallback({ HIGH: 'sure', MEDIUM: 'likely', LOW: 'not sure' } as Record<string, string>, key => readable(key).toLowerCase());
/** Claude's answer in a few words: "a claim · Accident · sure", "unsure · Cargo", "not a claim". */
export function claudeWords(verdict: string, kind?: string | null, sure?: string | null) {
  if (verdict === 'NOT') return 'not a claim';
  if (verdict === 'UNSURE') return ['unsure', kind && KIND_WORDS[kind]].filter(Boolean).join(' · ');
  if (verdict === 'CLAIM') return ['a claim', kind && KIND_WORDS[kind], sure && SURE_WORDS[sure]].filter(Boolean).join(' · ');
  return readable(verdict).toLowerCase();
}
/** A small pill for Claude's answer or what found a message; dashed when the keywords decided alone. */
export function Chip({ children, dashed = false }: { children: ReactNode; dashed?: boolean }) {
  return <span className={`inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-xs leading-5 ${dashed ? 'border border-dashed border-border text-muted-foreground' : 'bg-muted text-foreground'}`}>{children}</span>;
}

/** What is sent to Anthropic, said the same on the claims manager's card and the administrator's page. */
function WhatIsSent() {
  return <div className="space-y-1.5 text-sm">
    <p className="font-semibold">What is sent to Anthropic</p>
    <ul className="list-disc space-y-1 pl-5">
      <li>Only the text of messages the keywords flagged, with any caption.</li>
      <li>Every number of 4 or more digits (phones, load and truck numbers, amounts) replaced with [number], words mixing letters and digits (plates, VINs, licence numbers) with [code], and emails with [email]. Dates, times and small numbers stay.</li>
      <li>With it, who sent it by role only (staff, a dispatcher, or the driver or someone the bot doesn’t know), whether it was forwarded, and the one message it replies to, masked the same way.</li>
      <li>Never the sender’s name, the group’s name, photos, PDFs, videos, or anything from the workspace’s records.</li>
      <li>Names written in a message aren’t removed.</li>
    </ul>
  </div>;
}

/** Read only for the claims manager (ClaudeViewScreen): whether Claude is on and exactly what is sent. */
export function ClaudeReadsCard({ claude }: { claude: ClaudeState }) {
  return <Card><CardHeader title="Claude reads flagged messages" description={claude.on ? 'On · set by an administrator' : 'Off'} /><CardBody className="space-y-4">
    <p className="text-sm">{claude.on ? 'Messages the keywords flag are also read by Claude, which says whether each is a claim and ignores the ones it’s sure aren’t, keeping nothing of them.' : 'When it’s on, messages the keywords flag are also read by Claude, which says whether each is a claim and ignores the ones it’s sure aren’t, keeping nothing of them.'} Only an administrator turns it on or off, in Admin › Settings.</p>
    <WhatIsSent />
    {claude.on && <p className="text-[13px] text-muted-foreground">{claude.askOnlyClaims ? 'In the group the bot asks “Is this a claim?” only when Claude thinks it’s one.' : 'In the group the bot asks “Is this a claim?” about every keyword message Claude doesn’t ignore as clearly not a claim.'}</p>}
  </CardBody></Card>;
}

const OUTCOMES: Record<TryAnswer['outcome'], [string, 'warning' | 'info' | 'neutral']> = withFallback({ POSSIBLE: ['Kept as a possible claim', 'warning'], REPORT: ['A report', 'info'], NONE: ['Not kept', 'neutral'] },
  key => [readable(key), 'neutral']);
/**
 * Try a message (TryMessageScreen): checks a message against the keywords being edited (read from the form when it has them),
 * saved or not, and asks Claude when it's on. Nothing is kept or sent to the group.
 */
export function TryMessageCard({ keywords, claude, keywordsOn }: { keywords: () => string[]; claude: boolean; keywordsOn?: () => boolean }) {
  const [text, setText] = useState(''), [answer, setAnswer] = useState<(TryAnswer & { tried: string; off?: boolean }) | null>(null), [pending, setPending] = useState(false), [error, setError] = useState('');
  async function tryIt() {
    const message = text.trim();
    if (!message || pending) return;
    setPending(true); setError('');
    const on = keywordsOn?.() ?? true;
    try { setAnswer({ ...await mutate<TryAnswer>('claim-reports/keywords/try', 'POST', { text: message.slice(0, 4000), keywords: keywords(), keywordsOn: on }), tried: message, off: !on }); }
    catch (failure) { setAnswer(null); setError(errorMessage(failure, 'The message couldn’t be checked. Try again.')); }
    finally { setPending(false); }
  }
  const [label, tone] = answer ? OUTCOMES[answer.outcome] : ['', 'neutral' as const];
  const why = !answer ? '' : answer.outcome === 'POSSIBLE' && answer.keyword ? `Finds ${answer.keyword}${answer.word && answer.word !== answer.keyword ? ` in “${answer.word}”` : ''}.`
    : answer.outcome === 'REPORT' ? (/^\/claim/i.test(answer.tried) ? '/claim always starts a report.' : /#claim/i.test(answer.tried) ? '#claim always starts a report.' : 'It adds to a report.') : answer.off ? 'Look for keywords is off: the bot keeps only /claim, #claim and replies to it.' : 'No keyword.';
  const judged = answer?.claude && 'verdict' in answer.claude ? answer.claude : null;
  // Section 70: the bot ignores a message Claude is highly sure isn't a claim, so Try says what the bot would do.
  const ignores = answer?.outcome === 'POSSIBLE' && judged?.verdict === 'NOT' && judged.sure === 'HIGH';
  return <Card><CardHeader title="Try a message" description={claude ? 'Checks a message with the keywords and, when Claude is on, asks Claude too. Nothing is kept. Tries are sent to Anthropic like the bot’s messages and count toward the month’s limit.' : 'Checks a message against the keywords above, saved or not. Nothing is kept or sent.'} />
    <CardBody className="space-y-3">
      <Textarea label="Message" rows={3} maxLength={4000} value={text} onChange={event => setText(event.target.value)} placeholder="Попал в аварию на трассе" />
      <Button type="button" variant="outline" disabled={pending || !text.trim()} onClick={() => void tryIt()}>{pending ? 'Trying…' : 'Try'}</Button>
      <Notice message={error} error />
      {answer && <div role="status" className="space-y-1.5">
        <Badge label={ignores ? 'Ignored (Claude: not a claim)' : label} tone={ignores ? 'neutral' : tone} />
        <p className="text-[13px] text-muted-foreground">{why}{ignores ? ' Claude is sure it isn’t a claim, so the bot ignores it like any other chat message: nothing is kept and the group isn’t asked.' : ''}</p>
        {judged ? <><Chip>Claude: {claudeWords(judged.verdict, judged.kind, judged.sure)}</Chip>{judged.summary && <p className="text-sm italic text-muted-foreground">{judged.summary}</p>}</>
          : answer.claude ? <Chip dashed>Claude couldn’t answer; keywords decided</Chip> : null}
      </div>}
    </CardBody></Card>;
}

/** Suggested keywords (SuggestWordsScreen); * finds every ending. */
export const SUGGESTED_WORDS: { language: string; words: string[] }[] = [
  { language: 'English', words: ['damage*', 'accident', 'crash*', 'dent*', 'wet', 'shortage', 'leak*', 'scratch*'] },
  { language: 'Русский', words: ['авари*', 'дтп', 'повреж*', 'разбил*', 'помял*', 'царап*', 'мокр*', 'недостач*', 'протек*'] },
  { language: 'Кыргызча', words: ['кырсык*', 'бузул*', 'сынды*', 'майрыл*', 'тырма*', 'нымда*', 'жетишпе*'] },
];
/** Adds the ticked languages' words to the keyword list being edited, each once; nothing is saved until Save settings. */
export function SuggestedWordsDialog({ onAdd, onClose }: { onAdd: (words: string[]) => void; onClose: () => void }) {
  const [ticked, setTicked] = useState(() => SUGGESTED_WORDS.map(() => true));
  return <Dialog open onClose={onClose} size="lg" title="Add suggested words" protectChanges={false}
    description="Common words for damage, accidents and shortages. They’re added to the keywords for you to check and change; nothing is saved until you save the settings."
    actions={<Button type="button" disabled={!ticked.some(Boolean)} onClick={() => { onAdd(SUGGESTED_WORDS.filter((_, at) => ticked[at]).flatMap(group => group.words)); onClose(); }}>Add to keywords</Button>}>
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">{SUGGESTED_WORDS.map((group, at) => <div key={group.language} className="space-y-2">
        <Checkbox label={group.language} checked={ticked[at]} onChange={event => setTicked(current => current.map((value, index) => index === at ? event.target.checked : value))} />
        <ul className="flex flex-wrap gap-1.5" aria-label={`${group.language} words`}>{group.words.map(word => <li key={word} className="rounded-full border border-border px-2 py-0.5 font-mono text-xs">{word}</li>)}</ul>
      </div>)}</div>
      <Alert tone="info" title="Have someone who writes Kyrgyz check them"><p>Words already in the keywords aren’t added twice. Check that each word is how your drivers write, and try a few messages before saving.</p></Alert>
    </div>
  </Dialog>;
}
/** The keyword textarea's words, one per line. */
export const keywordLines = (area: RefObject<HTMLTextAreaElement | null>) => (area.current?.value ?? '').split('\n').map(line => line.trim()).filter(Boolean);

/** What Claude read (ClaudeReadScreen): exactly the masked text sent, and the answer. */
export function WhatClaudeReadDialog({ report, onClose }: { report: { aiSentText?: string | null; aiVerdict?: string | null; aiKind?: string | null; aiSure?: string | null; aiSummary?: string | null; aiLanguage?: string | null; aiAt?: string | null; aiAskedAt?: string | null; aiFallback?: string | null; groupLine: string;
  /** Section 66: what was sent to be translated into English, message by message. */
  translated?: string[] }; onClose: () => void }) {
  const translated = report.translated ?? [];
  if (!report.aiSentText) return <Dialog open onClose={onClose} title="What Claude read" description={report.groupLine} closeLabel="Close" protectChanges={false}>
    <div className="space-y-4">
      <p className="text-sm">Sent to be translated into English:</p>
      {translated.map((text, at) => <pre key={at} className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-[13px] leading-6">{text}</pre>)}
      <p className="text-[13px] text-muted-foreground">This is exactly what was sent: each message’s text with numbers masked. Nothing else about the messages, the group or the driver went to Anthropic.</p>
    </div>
  </Dialog>;
  const rows: [string, ReactNode][] = [
    ['Answer', report.aiVerdict ? claudeWords(report.aiVerdict, report.aiKind, report.aiSure).replace(/^./, letter => letter.toUpperCase()) : report.aiFallback ? 'None: keywords decided' : 'Not answered yet'],
    ...(report.aiSummary ? [['In English', report.aiSummary] as [string, ReactNode]] : []),
    ...(report.aiLanguage ? [['Language', report.aiLanguage] as [string, ReactNode]] : []),
    // When the text was sent, whether Claude answered or not.
    ['Asked', report.aiAskedAt ? <LocalTime iso={report.aiAskedAt} /> : report.aiAt ? <LocalTime iso={report.aiAt} /> : '—'],
  ];
  return <Dialog open onClose={onClose} title="What Claude read" description={report.groupLine} closeLabel="Close" protectChanges={false}>
    <div className="space-y-4">
      <pre className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-[13px] leading-6">{report.aiSentText}</pre>
      <dl className="divide-y divide-border text-sm">{rows.map(([term, value]) => <div key={term} className="grid grid-cols-[8rem_1fr] gap-3 py-2"><dt className="text-muted-foreground">{term}</dt><dd>{value}</dd></div>)}</dl>
      {!!translated.length && <><p className="text-sm">Also sent to be translated into English:</p>
        {translated.map((text, at) => <pre key={at} className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 font-mono text-[13px] leading-6">{text}</pre>)}</>}
      <p className="text-[13px] text-muted-foreground">This is exactly what was sent: the message’s text with numbers masked. Nothing else about the message, the group or the driver went to Anthropic.</p>
    </div>
  </Dialog>;
}

/** Admin › Settings › Claude (ClaudeSettingsScreen, ClaudeNotConnectedScreen; section 64's ClaudeHelpingScreen above them): only administrators change it. */
export function ClaudeSettingsView({ settings, keywords, keywordsOn = true, helping = null, periods = [] }: {
  settings: ClaudeSettings; keywords: string[] | null; keywordsOn?: boolean; helping?: ClaudeResults | null; periods?: { value: string; label: string }[];
}) {
  const router = useRouter(), toast = useToast();
  const [on, setOn] = useState(settings.on), [askOnly, setAskOnly] = useState(settings.askOnlyClaims), [limit, setLimit] = useState(String(settings.monthlyLimit));
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const limitNumber = Number(limit), limitValid = /^\d+$/.test(limit.trim()) && limitNumber <= 100_000;
  // What was just saved counts as saved until the refreshed settings arrive, so leaving straight after Save doesn't ask.
  const [savedAs, setSavedAs] = useState<{ from: ClaudeSettings; on: boolean; askOnlyClaims: boolean; monthlyLimit: number } | null>(null);
  const base = savedAs?.from === settings ? savedAs : settings;
  const changed = on !== base.on || askOnly !== base.askOnlyClaims || limitNumber !== base.monthlyLimit;
  useUnsavedChanges(changed && !pending, 'Leave without saving the Claude settings?');
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!limitValid) { setError('Write a whole number from 0 to 100,000.'); return; }
    setPending(true); setError('');
    try { await mutate('claude-settings', 'PATCH', { version: settings.version, on, askOnlyClaims: askOnly, monthlyLimit: limitNumber });
      setSavedAs({ from: settings, on, askOnlyClaims: askOnly, monthlyLimit: limitNumber }); toast({ title: 'Claude settings saved' }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save the settings.')); }
    finally { setPending(false); }
  }
  // The price per message comes from the API (one value); an older API sends none and no cost is shown.
  const perMessage = settings.costPerMessage;
  const cost = perMessage === null ? null : (settings.used * perMessage).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return <div className="space-y-6">
    <PageCrumb label="Claude" />
    <SettingsTitle title="Claude" description={settings.coDriver ? 'Every use of Claude, what each sends and its monthly limit. Only administrators change this.' : 'What Claude reads for the claims bot. Only administrators change this.'} />
    {settings.itAdmin && <UsesCard settings={settings} />}
    {helping && <ClaudeHelpingCards results={helping} periods={periods} />}
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <Card><CardHeader title="Claude reads flagged messages" description={settings.connected ? `Connected · ${settings.model ?? 'Claude'} by Anthropic` : 'Not connected'} />
        <CardBody><form onSubmit={save} className="space-y-5">
          {!settings.connected && <Alert tone="info" title="Not connected"><p>An administrator adds the Claude API key to the server’s settings. Until then, keywords alone decide, as now.</p></Alert>}
          <Switch id="claude-on" label="Ask Claude about messages the keywords flag" checked={on} disabled={!settings.connected && !on} onCheckedChange={setOn} />
          <WhatIsSent />
          <Switch id="claude-ask-only" label="Ask “Is this a claim?” in the group only when Claude thinks it’s one" checked={askOnly} onCheckedChange={setAskOnly} />
          <Input label="Most messages a month" type="number" inputMode="numeric" min={0} max={100000} step={1} required value={limit} onChange={event => setLimit(event.target.value)}
            hint={`After that, keywords alone decide until the 1st.${perMessage === null ? '' : ` About $${perMessage} a message.`}`} />
          <p className="text-[13px] text-muted-foreground">This month: {settings.used.toLocaleString('en-US')} {settings.used === 1 ? 'message' : 'messages'} read{cost && <> · about {cost}</>}{settings.ignored !== undefined && <> · {settings.ignored.toLocaleString('en-US')} ignored as clearly not claims</>} · {settings.fellBack.toLocaleString('en-US')} {settings.fellBack === 1 ? 'time' : 'times'} Claude couldn’t be reached (keywords decided)</p>
          <Notice message={error} error /><PendingHint pending={pending} />
          <Button type="submit" disabled={pending || !changed}>{pending ? 'Saving…' : 'Save'}</Button>
        </form></CardBody></Card>
      {keywords && <TryMessageCard keywords={() => keywords} claude={settings.on} keywordsOn={() => keywordsOn} />}
      {settings.translate && <TranslateCard settings={settings} translate={settings.translate} />}
      {settings.itAdmin && <ItGuidesCard settings={settings} itAdmin={settings.itAdmin} />}
      {settings.coDriver && <CoDriverCard settings={settings} coDriver={settings.coDriver} />}
    </div>
    {(settings.itAdmin || settings.coDriver) && <Card><CardHeader title="How Anthropic handles what is sent" /><CardBody>
      <p className="text-sm">Claude is Anthropic’s service, outside the company. Under Anthropic’s commercial terms, what the workspace sends isn’t used to train its models and is deleted within 30 days (longer only if it’s flagged for a safety review). Check this against the company’s agreement with Anthropic before turning a use on. The workspace keeps only counts of what was sent, never the text, except where a page says so.</p>
    </CardBody></Card>}
  </div>;
}
/**
 * Section 68 part 5 (AiSettingsScreen): every use of Claude in one table, what each sends, how sensitive that is, about what each
 * costs and whether it's on. Read only; each use is switched on its own card (the help uses on Settings › Help requests).
 */
function UsesCard({ settings }: { settings: ClaudeSettings }) {
  type Use = { area: string; use: string; sends: string; level: 'Low' | 'Medium'; cost: string; on: boolean | null };
  const uses: Use[] = [
    { area: 'Claims', use: 'Keyword checks', sends: 'The masked text of claims-group messages the keywords flag', level: 'Medium', cost: settings.costPerMessage === null ? '—' : `$${settings.costPerMessage}`, on: settings.on },
    ...(settings.translate ? [{ area: 'Claims', use: 'Translations and drafts', sends: 'The masked text of messages kept in a report; the claims manager’s English words', level: 'Medium' as const, cost: `$${settings.translate.costPerTranslation} / $${settings.translate.costPerDraft}`, on: settings.translate.on }] : []),
    { area: 'IT', use: 'Sorting help mentions and IT keywords', sends: 'The masked text of the one group message, with role-only context lines', level: 'Medium', cost: '$0.005', on: null },
    ...(settings.itAdmin ? [{ area: 'IT and admin', use: 'Draft IT guides', sends: 'The checklist step’s words and the manager’s choice', level: 'Low' as const, cost: `$${settings.itAdmin.costPerGuide}`, on: settings.itAdmin.guidesOn }] : []),
    ...(settings.itAdmin?.planOn !== undefined ? [{ area: 'IT and admin', use: 'Morning plan', sends: 'Needs you’s rows as Person 1, 2… with their kind, dates and steps left, never names', level: 'Low' as const, cost: `$${settings.itAdmin.costPerPlan ?? 0.02}`, on: settings.itAdmin.planOn }] : []),
    ...(settings.itAdmin?.draftsOn !== undefined ? [{ area: 'IT and admin', use: 'Draft notes and vendor messages', sends: 'What IT typed in a step’s notes, with numbers, emails and names masked and numbered, and the step’s name', level: 'Medium' as const, cost: `$${settings.itAdmin.costPerNote ?? 0.01}`, on: settings.itAdmin.draftsOn }] : []),
    ...(settings.coDriver ? [{ area: 'IT', use: 'Co-driver', sends: 'The question and the page’s ticket or step, masked, no names; screenshots only when ticked', level: 'Medium' as const, cost: `$${settings.coDriver.costPerQuestion}`, on: settings.coDriver.on }] : []),
  ];
  return <Card><CardHeader title="Every use" description="What each use sends to Anthropic. Each is switched on its own card below; the help uses on Settings › Help requests." />
    <Table<Use> caption="Claude uses" className="mt-3 border-t border-border" rows={uses} rowKey={use => use.use} columns={[
      { key: 'use', label: 'Use', primary: true, cell: use => <span className="flex flex-col"><span className="font-medium">{use.use}</span><span className="text-xs text-muted-foreground">{use.area}</span></span> },
      { key: 'sends', label: 'What is sent', cell: use => use.sends, muted: true },
      { key: 'level', label: 'Sensitivity', cell: use => <Badge label={use.level} tone={use.level === 'Low' ? 'success' : 'warning'} /> },
      { key: 'cost', label: 'About each', cell: use => use.cost, nowrap: true },
      { key: 'on', label: 'State', cell: use => use.on === null ? <span className="text-muted-foreground">On Help requests</span> : <Badge label={use.on ? 'On' : 'Off'} tone={use.on ? 'info' : 'neutral'} /> },
    ]} />
  </Card>;
}
/** A whole number from 0 to max, as typed in a limit box. */
const wholeUpTo = (value: string, max: number) => /^\d+$/.test(value.trim()) && Number(value) <= max;
/**
 * Section 68 part 3 (AiSettingsScreen's IT and admin row; built as section 76 slice 1): Draft with Claude on IT guides, under the
 * IT and admin limit, apart from the claims and help uses. Only administrators change it.
 */
function ItGuidesCard({ settings, itAdmin }: { settings: ClaudeSettings; itAdmin: ItAdminSettings }) {
  const router = useRouter(), toast = useToast();
  const [on, setOn] = useState(itAdmin.guidesOn), [limit, setLimit] = useState(String(itAdmin.limit)), [pending, setPending] = useState(false), [error, setError] = useState('');
  // Section 76 slice 5: the morning plan and the drafts, when the API has them.
  const newer = itAdmin.planOn !== undefined && itAdmin.draftsOn !== undefined;
  const [plan, setPlan] = useState(!!itAdmin.planOn), [drafts, setDrafts] = useState(!!itAdmin.draftsOn);
  const [savedAs, setSavedAs] = useState<{ from: ItAdminSettings; guidesOn: boolean; planOn: boolean; draftsOn: boolean; limit: number; version: number } | null>(null);
  const base = savedAs?.from === itAdmin ? savedAs : { ...itAdmin, planOn: !!itAdmin.planOn, draftsOn: !!itAdmin.draftsOn };
  const changed = on !== base.guidesOn || plan !== base.planOn || drafts !== base.draftsOn || Number(limit) !== base.limit;
  useUnsavedChanges(changed && !pending, 'Leave without saving the Claude settings?');
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!wholeUpTo(limit, 100_000)) { setError('Write a whole number from 0 to 100,000.'); return; }
    setPending(true); setError('');
    // A second save before the page refreshes sends the version the first one got back, so it isn't refused as stale.
    try { const saved = await mutate<{ version: number }>('claude-settings/it-admin', 'PATCH', { version: base.version, guidesOn: on, limit: Number(limit), ...(newer ? { planOn: plan, draftsOn: drafts } : {}) });
      setSavedAs({ from: itAdmin, guidesOn: on, planOn: plan, draftsOn: drafts, limit: Number(limit), version: saved.version }); toast({ title: 'IT and admin settings saved' }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save the settings.')); }
    finally { setPending(false); }
  }
  return <Card><CardHeader title="IT and admin" description="Its own monthly limit, apart from the claims and help uses." />
    <CardBody><form onSubmit={save} className="space-y-5">
      <Switch id="claude-guides" label="Draft IT guides with Claude" checked={on} disabled={!settings.connected && !on} onCheckedChange={setOn} />
      <p className="text-sm text-muted-foreground">On IT tasks › IT guides, Claude drafts how to do a checklist step from the step’s words and the manager’s choice only, never anything about a person. A draft shows on checklists only after someone edits it as needed and marks it checked.</p>
      {newer && <>
        <Switch id="claude-plan" label="Morning plan" checked={plan} disabled={!settings.connected && !plan} onCheckedChange={setPlan} />
        <p className="text-sm text-muted-foreground">On the home page, Write my plan has Claude order Needs you with a short reason for each. Each row goes as its kind, Person 1, Person 2…, its dates and steps left; names are put back here and never sent. Needs you is already in order, so this is a reading aid.</p>
        <Switch id="claude-drafts" label="Draft notes and vendor messages" checked={drafts} disabled={!settings.connected && !drafts} onCheckedChange={setDrafts} />
        <p className="text-sm text-muted-foreground">On a setup or removal step, Draft the note and Draft a message to the vendor send what IT typed in Notes, with numbers, emails and names masked and numbered, and the step’s name; the workspace puts them back in the draft. Nothing is kept until IT saves the step, and a vendor message is copied and sent by IT.</p>
      </>}
      <Input label="IT and admin uses a month" type="number" inputMode="numeric" min={0} max={100000} step={1} required value={limit} onChange={event => setLimit(event.target.value)}
        hint={newer ? `Guides, plans and drafts together; after that they wait until the 1st. About $${itAdmin.costPerGuide} a guide, $${itAdmin.costPerPlan ?? 0.02} a plan, $${itAdmin.costPerNote ?? 0.01} a draft.` : `After that, Draft with Claude waits until the 1st. About $${itAdmin.costPerGuide} a guide.`} />
      {newer ? <p className="text-sm text-muted-foreground">This month: {(itAdmin.guidesDrafted + (itAdmin.plansWritten ?? 0) + (itAdmin.notesDrafted ?? 0)).toLocaleString('en-US')} of {itAdmin.limit.toLocaleString('en-US')} used ({itAdmin.guidesDrafted.toLocaleString('en-US')} {itAdmin.guidesDrafted === 1 ? 'guide' : 'guides'}, {(itAdmin.plansWritten ?? 0).toLocaleString('en-US')} {itAdmin.plansWritten === 1 ? 'plan' : 'plans'}, {(itAdmin.notesDrafted ?? 0).toLocaleString('en-US')} {itAdmin.notesDrafted === 1 ? 'draft' : 'drafts'}) · about {dollars(itAdmin.guidesDrafted * itAdmin.costPerGuide + (itAdmin.plansWritten ?? 0) * (itAdmin.costPerPlan ?? 0.02) + (itAdmin.notesDrafted ?? 0) * (itAdmin.costPerNote ?? 0.01))}</p>
        : <p className="text-sm text-muted-foreground">This month: {itAdmin.guidesDrafted.toLocaleString('en-US')} {itAdmin.guidesDrafted === 1 ? 'guide' : 'guides'} drafted of {itAdmin.limit.toLocaleString('en-US')} · about {dollars(itAdmin.guidesDrafted * itAdmin.costPerGuide)}</p>}
      <Notice message={error} error /><PendingHint pending={pending} />
      <Button type="submit" disabled={pending || !changed}>{pending ? 'Saving…' : 'Save'}</Button>
    </form></CardBody></Card>;
}
/**
 * Section 76 (CoDriverSettingsScreen): Co-driver, the floating assistant for IT specialists and administrators. Its switches and limits,
 * off to start; the chat itself arrives in the next part, so turning it on changes nothing yet.
 */
function CoDriverCard({ settings, coDriver }: { settings: ClaudeSettings; coDriver: CoDriverSettings }) {
  const router = useRouter(), toast = useToast();
  const [on, setOn] = useState(coDriver.on), [images, setImages] = useState(coDriver.images), [limit, setLimit] = useState(String(coDriver.limit)), [daily, setDaily] = useState(String(coDriver.daily));
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const [savedAs, setSavedAs] = useState<{ from: CoDriverSettings; on: boolean; images: boolean; limit: number; daily: number; version: number } | null>(null);
  const base = savedAs?.from === coDriver ? savedAs : coDriver;
  const changed = on !== base.on || images !== base.images || Number(limit) !== base.limit || Number(daily) !== base.daily;
  useUnsavedChanges(changed && !pending, 'Leave without saving the Claude settings?');
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!wholeUpTo(limit, 100_000)) { setError('Write a whole number from 0 to 100,000 for the month.'); return; }
    if (!wholeUpTo(daily, 1000)) { setError('Write a whole number from 0 to 1,000 for each person’s day.'); return; }
    setPending(true); setError('');
    try { const saved = await mutate<{ version: number }>('claude-settings/co-driver', 'PATCH', { version: base.version, on, images, limit: Number(limit), daily: Number(daily) });
      setSavedAs({ from: coDriver, on, images, limit: Number(limit), daily: Number(daily), version: saved.version }); toast({ title: 'Co-driver settings saved' }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save the settings.')); }
    finally { setPending(false); }
  }
  return <Card><CardHeader title={<span className="inline-flex items-center gap-2"><span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground"><CoDriverIcon /></span>Co-driver</span>}
    description="The floating assistant. For IT specialists and administrators; other roles only with a future approval." />
    <CardBody><form onSubmit={save} className="space-y-5">
      <Switch id="co-driver-on" label="Co-driver" checked={on} disabled={!settings.connected && !on} onCheckedChange={setOn} />
      <p className="text-sm text-muted-foreground">Off to start. While on, IT specialists and everyday administrators see the Co-driver button on every page; while off, it doesn’t show.</p>
      <Switch id="co-driver-images" label="Screenshots" checked={images} onCheckedChange={setImages} />
      <p className="text-sm text-muted-foreground">Lets IT tick a ticket’s screenshot, or paste one, for one question. Masking can’t hide what a picture shows.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Questions a month" type="number" inputMode="numeric" min={0} max={100000} step={1} required value={limit} onChange={event => setLimit(event.target.value)} hint="Apart from the other Claude limits." />
        <Input label="Each person, each day" type="number" inputMode="numeric" min={0} max={1000} step={1} required value={daily} onChange={event => setDaily(event.target.value)} hint="Resets at midnight US Eastern." />
      </div>
      <p className="text-sm text-muted-foreground">This month: {coDriver.used.toLocaleString('en-US')} of {coDriver.limit.toLocaleString('en-US')} questions{coDriver.failed ? ` · ${coDriver.failed.toLocaleString('en-US')} couldn’t answer` : ''} · about ${(coDriver.used * coDriver.costPerQuestion).toFixed(2)} · about ${coDriver.costPerQuestion} a question, $0.01 more with each screenshot (estimates until measured)</p>
      {(coDriver.useful > 0 || coDriver.notUseful > 0) && <p className="text-sm text-muted-foreground">Marked this month: {coDriver.useful.toLocaleString('en-US')} useful · {coDriver.notUseful.toLocaleString('en-US')} not useful</p>}
      <div className="space-y-1.5 text-sm">
        <p className="font-semibold">What Co-driver sends to Anthropic</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>The question, masked.</li>
          <li>On a ticket or checklist step: its messages and notes masked, senders as roles only, the group as a kind, and account states only (Active, Suspended, Assigned, a seat).</li>
          <li>Checked IT guides, and up to 5 similar closed tickets without names.</li>
          <li>A screenshot only when IT ticks or pastes it and Screenshots is on.</li>
          <li>Never names, usernames, group names, emails, phone numbers, extensions, passwords, codes, SSNs, test results, medical details, ID photos or anything from Dispatch, Safety, Insurance or Onboarding.</li>
        </ul>
      </div>
      <Notice message={error} error /><PendingHint pending={pending} />
      <Button type="submit" disabled={pending || !changed}>{pending ? 'Saving…' : 'Save'}</Button>
    </form></CardBody></Card>;
}
const dollars = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
/**
 * Section 66 (ClaudeTranslationLimitScreen): English for drivers' report messages on From Telegram, and Draft with Claude on Groups and
 * keywords, under one switch and their own monthly limit, so they never use up the keyword checks. Only administrators change it.
 */
function TranslateCard({ settings, translate }: { settings: ClaudeSettings; translate: TranslateSettings }) {
  const router = useRouter(), toast = useToast();
  const [on, setOn] = useState(translate.on), [limit, setLimit] = useState(String(translate.limit)), [pending, setPending] = useState(false), [error, setError] = useState('');
  const limitNumber = Number(limit), limitValid = /^\d+$/.test(limit.trim()) && limitNumber <= 100_000;
  const [savedAs, setSavedAs] = useState<{ from: TranslateSettings; on: boolean; limit: number } | null>(null);
  const base = savedAs?.from === translate ? savedAs : translate;
  const changed = on !== base.on || limitNumber !== base.limit, used = translate.translated + translate.drafted;
  // The same question as the card above, so changes in both ask once.
  useUnsavedChanges(changed && !pending, 'Leave without saving the Claude settings?');
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!limitValid) { setError('Write a whole number from 0 to 100,000.'); return; }
    setPending(true); setError('');
    // Saved apart, with their own version, so the keyword card's save never goes stale because of this one.
    try { await mutate('claude-settings/translate', 'PATCH', { version: translate.version, on, limit: limitNumber });
      setSavedAs({ from: translate, on, limit: limitNumber }); toast({ title: 'Translation settings saved' }); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save the settings.')); }
    finally { setPending(false); }
  }
  const cost = translate.translated * translate.costPerTranslation + translate.drafted * translate.costPerDraft;
  return <Card><CardHeader title="Translations and drafts" description="Their own monthly limit, apart from keyword checks." />
    <CardBody><form onSubmit={save} className="space-y-5">
      <Switch id="claude-translate" label="Translations and drafts" checked={on} disabled={!settings.connected && !on} onCheckedChange={setOn} />
      <p className="text-[13px] text-muted-foreground">English for drivers’ report messages that aren’t in English, on From Telegram (masked first, as for keywords), and Draft with Claude for the claims manager’s Russian and Kyrgyz words on Groups and keywords. Claude never writes anything in a group.</p>
      <Input label="Translations and drafts a month" type="number" inputMode="numeric" min={0} max={100000} step={1} required value={limit} onChange={event => setLimit(event.target.value)}
        hint={`After that, From Telegram says a message isn’t translated, and Draft with Claude waits, until the 1st. About $${translate.costPerTranslation} a translation and $${translate.costPerDraft} a draft.`} />
      <p className="text-[13px] text-muted-foreground">This month: {translate.translated.toLocaleString('en-US')} {translate.translated === 1 ? 'translation' : 'translations'} and {translate.drafted.toLocaleString('en-US')} {translate.drafted === 1 ? 'draft' : 'drafts'} ({used.toLocaleString('en-US')} of {translate.limit.toLocaleString('en-US')}) · about {dollars(cost)}</p>
      <Notice message={error} error /><PendingHint pending={pending} />
      <Button type="submit" disabled={pending || !changed}>{pending ? 'Saving…' : 'Save'}</Button>
    </form></CardBody></Card>;
}
