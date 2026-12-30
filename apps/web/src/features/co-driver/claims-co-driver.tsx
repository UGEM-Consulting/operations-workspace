'use client';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Check, ChevronDown, Eye, FilePenLine, RotateCcw, Send, Settings, ShieldAlert, Square, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CoDriverIcon } from '@/components/ui/co-driver-icon';
import { Dialog } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/field';
import { Badge } from '@/components/ui/status-badge';
import { useCloseBeforeWindow } from '@/components/shell-context';
import { useToast } from '@/components/ui/toast';
import { ApiError, errorMessage, mutate, readApi } from '@/lib/client-api';
import { isReportId } from '@/features/insurance/types';
import { cn } from '@/lib/utils';
import { CLAIM_PAGE, CLAIMS_DETAILS_EVENT, CLAIMS_FILL_EVENT, claimsAnswerText, FIELD_LABELS, KIND_LABELS, type ClaimsFillDetail, type DetailsPrefill, type PreparedField } from './claims-fill';
export { isClaimsPage } from './claims-fill';

/**
 * Section 80 slice 1 (approved Dec 17, 2026): Co-driver for the claims manager and everyday administrators, on Insurance pages.
 * Section 76's floating chat with claims' own limits. On New claim from a Telegram report it reads that report (masked) and can
 * fill in kind, where, what happened, the load number and the broker's contact: Fill in the form puts them on the page's own form,
 * each marked, and the manager checks them and presses Start claim. Slice 2: on an open claim it reads the claim (never one in suit
 * or on hold), answers Where does it stand?, prepares Fill in details for Edit details, and an answer can be saved as a note on the
 * claim's timeline by the manager. It never saves anything by itself. The conversation lives in this tab.
 */

interface PanelReport { id: string; number: string; status: string; claimId: string | null; claimNumber: string | null; hasWords: boolean }
interface PanelClaim { id: string; number: string; kind: string; status: string; held: boolean; inSuit: boolean; version: number; open: boolean }
interface PanelState { connected: boolean; usedToday: number; daily: number; monthFull: boolean; monthLimit: number; perConversation: number; canSettings: boolean; report: PanelReport | null; claim?: PanelClaim | null }
/** What a conversation reads: a report on New claim, or (slice 2) a claim. An older copy has no kind: a report. */
type Subject = { kind?: 'REPORT' | 'CLAIM'; id: string; number: string; label?: string };
const isClaim = (subject: Subject | null | undefined) => subject?.kind === 'CLAIM';
interface Turn {
  key: string; question: string; status: 'thinking' | 'answered' | 'failed' | 'refused' | 'stopped';
  readReport?: Subject | null;
  useId?: string; answer?: { answer: string; steps: string[] }; fill?: PreparedField[]; sent?: string; read?: string[]; cost?: number; message?: string; useful?: boolean | null;
  /** A refusal that points somewhere: the claim a report is already in. */
  link?: { href: string; label: string };
  /** Slice 2: the claim's version the answer read, and a refusal that needs a new conversation (a claim put on hold). */
  claimVersion?: number; restart?: boolean;
}
interface Conversation { subject: Subject | null; reading: boolean; turns: Turn[] }
interface AskResult { useId: string; outcome: string; answer?: { answer: string; steps: string[] }; fill?: PreparedField[]; sent: string; read: string[]; cost?: number; usedToday: number; daily: number; claim?: { id: string; number: string; version: number } | null }

const FAILED: Record<string, string> = {
  TIMEOUT: 'Claude didn’t answer in time. Nothing was saved. Ask again; this try counts as a failed use.',
  ERROR: 'Claude couldn’t answer this time. Nothing was saved. Ask again; this try counts as a failed use.',
  REFUSED: 'Claude declined to answer this one. Ask it another way.',
  CUT_OFF: 'The answer came back cut off. Ask a narrower question.',
  STOPPED: 'Stopped. If Claude hadn’t answered yet, this question doesn’t count.',
};
const NEW_CLAIM_PAGE = '/insurance/claims/new';
const storageKey = (userId: string) => `co-driver:claims:${userId}`;
const empty = (): Conversation => ({ subject: null, reading: true, turns: [] });

/** Mounts the chat only in the browser: the conversation kept in this tab is read before its first render. */
export function ClaimsCoDriver({ userId, firstName }: { userId: string; firstName: string }) {
  const browser = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return browser ? <Chat userId={userId} firstName={firstName} /> : null;
}
const subscribeNothing = () => () => undefined;
function kept(userId: string): { open: boolean; conversation: Conversation } {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey(userId)) ?? 'null') as { open: boolean; conversation: Conversation } | null;
    // A question still thinking when the page reloaded was cut off with it.
    if (saved?.conversation) return { open: !!saved.open, conversation: { ...saved.conversation, turns: saved.conversation.turns.map(turn => turn.status === 'thinking' ? { ...turn, status: 'stopped' as const, message: FAILED.STOPPED } : turn) } };
  } catch { /* a broken or missing copy starts afresh */ }
  return { open: false, conversation: empty() };
}

function Chat({ userId, firstName }: { userId: string; firstName: string }) {
  const pathname = usePathname(), search = useSearchParams();
  const pageReportId = pathname === NEW_CLAIM_PAGE && isReportId(search.get('report')) ? search.get('report') : null;
  const pageClaimId = pathname.match(CLAIM_PAGE)?.[1] ?? null;
  const pageQuery = pageReportId ? `?reportId=${pageReportId}` : pageClaimId ? `?claimId=${pageClaimId}` : '';
  const [open, setOpen] = useState(() => kept(userId).open);
  const [conversation, setConversation] = useState<Conversation>(() => kept(userId).conversation);
  const [state, setState] = useState<PanelState | null>(null);
  const [problem, setProblem] = useState('');
  const [question, setQuestion] = useState('');
  const stop = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try { sessionStorage.setItem(storageKey(userId), JSON.stringify({ open, conversation })); } catch { /* storage full or off: the chat still works */ }
  }, [open, conversation, userId]);
  const currentQuery = useRef(pageQuery);
  useEffect(() => { currentQuery.current = pageQuery; }, [pageQuery]);
  const load = useCallback(() => readApi<PanelState>(`claims-co-driver${pageQuery}`)
    .then(next => { if (currentQuery.current !== pageQuery) return; setState(next); setProblem(''); }, error => { if (currentQuery.current === pageQuery) setProblem(errorMessage(error, 'Co-driver couldn’t open. Try again.')); }), [pageQuery]);
  useEffect(() => { if (open) void load(); }, [open, load]);
  // Beside New claim's window (section 100): Esc closes the chat first, then the window.
  function close() { setOpen(false); requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-chat-button]')?.focus()); }
  useCloseBeforeWindow(open, close);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [conversation.turns.length, open]);

  const pageReport = state?.report && state.report.id === pageReportId ? state.report : null;
  const pageClaim = state?.claim && state.claim.id === pageClaimId ? state.claim : null;
  // A claim in suit or on hold is never read: no chip, and the chat says so.
  const heldClaim = pageClaim?.held ? pageClaim : null;
  const pageSubject: Subject | null = pageReport ? { kind: 'REPORT', id: pageReport.id, number: pageReport.number }
    : pageClaim && !pageClaim.held ? { kind: 'CLAIM', id: pageClaim.id, number: pageClaim.number, label: KIND_LABELS[pageClaim.kind] ?? pageClaim.kind } : null;
  const subject = conversation.turns.length ? conversation.subject : pageSubject;
  const answered = conversation.turns.filter(turn => turn.status === 'answered');
  const thinking = conversation.turns.some(turn => turn.status === 'thinking');
  const full = answered.length >= (state?.perConversation ?? 10);
  const dailyUsed = !!state && state.usedToday >= state.daily;
  const boxOff = !state || !state.connected || state.monthFull || full || dailyUsed || thinking;
  const otherPage = pageSubject && conversation.turns.length && conversation.subject?.id !== pageSubject.id ? pageSubject : null;
  const reading = conversation.reading && subject ? subject : null;
  // Fill in the form works only on the New claim page of the report the answer read.
  const fillHere = (turn: Turn) => !!turn.readReport && !isClaim(turn.readReport) && turn.readReport.id === pageReportId;
  // Slice 2: Open Edit details works on the claim's own page while it is open and not on hold.
  const detailsHere = (turn: Turn) => isClaim(turn.readReport) && turn.readReport!.id === pageClaimId && !!pageClaim?.open && !pageClaim.held;

  function update(key: string, change: Partial<Turn>) { setConversation(current => ({ ...current, turns: current.turns.map(turn => turn.key === key ? { ...turn, ...change } : turn) })); }
  function startOver() {
    stop.current?.abort();
    setConversation(empty()); setQuestion('');
    requestAnimationFrame(() => box.current?.focus());
  }
  async function ask(words: string) {
    const text = words.trim();
    if (!text || boxOff) return;
    const key = crypto.randomUUID();
    const history = answered.map(turn => ({ question: turn.question, answer: claimsAnswerText(turn) }));
    setConversation(current => ({ ...current, subject: current.turns.length ? current.subject : subject, turns: [...current.turns, { key, question: text, status: 'thinking', readReport: reading }] }));
    setQuestion('');
    const controller = new AbortController(); stop.current = controller;
    try {
      const result = await mutate<AskResult>('claims-co-driver/ask', 'POST', { question: text, ...(reading ? (isClaim(reading) ? { claimId: reading.id } : { reportId: reading.id }) : subject ? (isClaim(subject) ? { claimFrom: subject.id } : { namesFrom: subject.id }) : {}), history }, { signal: controller.signal });
      setState(current => current && { ...current, usedToday: result.usedToday, daily: result.daily });
      if (result.outcome === 'ANSWERED' && result.answer) update(key, { status: 'answered', useId: result.useId, answer: result.answer, fill: result.fill ?? [], sent: result.sent, read: result.read, cost: result.cost, useful: null, claimVersion: result.claim?.version });
      else update(key, { status: 'failed', sent: result.sent, read: result.read, message: FAILED[result.outcome] ?? FAILED.ERROR });
      void load();
    } catch (error) {
      if (controller.signal.aborted) { update(key, { status: 'stopped', message: FAILED.STOPPED }); void load(); return; }
      // A report already in a claim says which, with a link to it (read again: it may have been taken since the chat opened).
      const taken = error instanceof ApiError && error.reason?.code === 'IN_CLAIM' && reading ? (await readApi<PanelState>(`claims-co-driver?reportId=${reading.id}`).catch(() => null))?.report : null;
      const link = taken?.claimId ? { href: `/insurance/claims/${taken.claimId}`, label: `Open ${taken.claimNumber ?? 'the claim'}` } : undefined;
      // A question refused before sending keeps no copy of its words (it may hold a password).
      update(key, { status: 'refused', question: error instanceof ApiError && error.status === 400 ? '(Not kept: refused before sending.)' : text, message: errorMessage(error), link, restart: error instanceof ApiError && error.reason?.code === 'ON_HOLD' });
      if (error instanceof ApiError && (error.kind === 'conflict' || error.kind === 'unavailable')) void load();
    } finally { if (stop.current === controller) stop.current = null; }
  }
  function submit(event: FormEvent) { event.preventDefault(); void ask(question); }
  function keys(event: KeyboardEvent<HTMLTextAreaElement>) { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void ask(question); } }

  if (!open) return <button type="button" data-chat-button onClick={() => setOpen(true)} aria-label={pageReportId ? 'Co-driver, about this report' : pageClaimId ? 'Co-driver, about this claim' : 'Co-driver'}
    className="fixed bottom-6 right-6 z-40 inline-flex size-14 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground shadow-lg hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:h-12 sm:w-auto sm:pl-3.5 sm:pr-4.5">
    <CoDriverIcon className="size-6 sm:size-5" /><span className="hidden sm:inline">Co-driver</span>
    {conversation.turns.length > 0 && <span className="hidden font-normal opacity-85 sm:inline">· {conversation.subject ? conversation.subject.number : 'open'}</span>}
  </button>;

  const noWords = !!reading && pageReport?.id === reading.id && !pageReport.hasWords;
  return <section aria-label="Co-driver" data-chat-open className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-card text-card-foreground sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[calc(100dvh-10rem)] sm:max-h-205 sm:w-110 sm:rounded-2xl sm:border sm:border-border sm:shadow-xl">
    <header className="flex items-center gap-2.5 border-b border-border py-3 pl-4 pr-2">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><CoDriverIcon className="size-5" /></span>
      <div className="min-w-0 flex-1"><h2 className="text-sm font-semibold">Co-driver</h2><p className="text-xs text-muted-foreground">Claims · fills in, you save</p></div>
      <Button variant="ghost" size="icon" aria-label="New conversation" title="New conversation" onClick={startOver}><RotateCcw aria-hidden="true" className="size-4" /></Button>
      <Button variant="ghost" size="icon" aria-label="Close (the conversation stays until New conversation)" title="Close" onClick={close}><span className="sm:hidden"><X aria-hidden="true" className="size-4" /></span><ChevronDown aria-hidden="true" className="hidden size-4 sm:block" /></Button>
    </header>

    {reading && <div className="grid gap-1.5 border-b border-border bg-muted px-4 py-2.5">
      <div><span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-card py-1 pl-2.5 pr-1 text-sm font-medium">
        <Eye aria-hidden="true" className="size-3.5 shrink-0" /><span className="truncate">Reading {reading.number} · {isClaim(reading) ? reading.label ?? 'the claim' : 'the report on this form'}</span>
        <button type="button" aria-label={isClaim(reading) ? 'Don’t read this claim' : 'Don’t read this report'} title={isClaim(reading) ? 'Don’t read this claim' : 'Don’t read this report'} onClick={() => setConversation(current => ({ ...current, reading: false }))} className="grid size-6 place-items-center rounded-full hover:bg-accent"><X aria-hidden="true" className="size-3.5" /></button>
      </span></div>
      <p className="text-xs text-muted-foreground">{isClaim(reading) ? 'The claim’s fields, names as placeholders, amounts as numbers, notes and messages masked. Never photos, PDFs or file names.' : 'Its messages masked with numbered marks, each sender as a role, photos as a count. Never the photos.'}</p>
    </div>}
    {/* Slice 2: a claim in suit or on hold is never read. */}
    {heldClaim && <div className="flex items-start gap-2 border-b border-border bg-warning/15 px-4 py-2.5 text-sm font-medium"><ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />{heldClaim.number} is {heldClaim.inSuit ? 'in suit' : 'on hold'}: Co-driver doesn’t read it. Sending a claim {heldClaim.inSuit ? 'in suit' : 'under a litigation hold'} to an outside service is the attorney’s call.</div>}
    {!reading && subject && <p className="border-b border-border bg-muted px-4 py-2 text-xs text-muted-foreground">Not reading {subject.number}: only your words (masked) are read.</p>}

    <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3.5" aria-live="polite">
      {problem && <Notice badge="Couldn’t open" tone="warning" text={problem} />}
      {state && !state.connected && <Notice badge="Not connected" tone="neutral" text="Claude isn’t connected, so Co-driver can’t answer. Claims work as before."
        action={state.canSettings ? <Button asChild variant="ghost" size="sm"><Link href="/settings/claude"><Settings aria-hidden="true" className="size-4" />Open Settings</Link></Button> : undefined} />}
      {state?.monthFull && <Notice badge="Month’s limit reached" tone="warning" text={`This month’s ${state.monthLimit} claims questions are used. Ask an administrator to raise the limit in Settings › Claude. IT’s Co-driver isn’t affected.`} />}
      {otherPage && <Notice badge={isClaim(otherPage) ? 'Another claim' : 'Another report'} tone="info" text={`You opened ${isClaim(otherPage) ? otherPage.number : `New claim from ${otherPage.number}`}. This conversation is about ${conversation.subject?.number ?? 'no page'}. Start a new one to read ${otherPage.number}.`}
        action={<Button variant="outline" size="sm" onClick={startOver}><ArrowRight aria-hidden="true" className="size-4" />Ask about {otherPage.number}</Button>} />}
      {noWords && !conversation.turns.length && <Notice badge="Nothing to fill in from" tone="neutral" text={`${reading.number} has only photos or files, so there are no words to fill in from. Fill in the form yourself.`} />}
      {!conversation.turns.length && <div className="grid gap-2.5 rounded-2xl rounded-bl-sm border border-primary/20 bg-primary/5 p-3">
        <p className="text-sm">Hi {firstName}. Ask me {reading ? `about ${reading.number}, or ` : ''}anything claims. I can fill in forms for you to check; you always press Save.</p>
        {reading && !isClaim(reading) && !noWords && <div className="flex flex-wrap gap-1.5"><Button variant="outline" size="sm" className="rounded-full" disabled={boxOff} onClick={() => void ask(`Fill in the form from ${reading.number}`)}>Fill in the form from {reading.number}</Button></div>}
        {reading && isClaim(reading) && <div className="flex flex-wrap gap-1.5">{['Where does it stand?', 'What’s blocking filing?', ...(pageClaim?.open ? ['Fill in details'] : [])].map(item =>
          <Button key={item} variant="outline" size="sm" className="rounded-full" disabled={boxOff} onClick={() => void ask(item)}>{item}</Button>)}</div>}
      </div>}
      {conversation.turns.map(turn => <TurnView key={turn.key} turn={turn} canFill={fillHere(turn)} canDetails={detailsHere(turn)} canNote={isClaim(turn.readReport) && !heldClaim} onRestart={startOver} onFilled={() => setOpen(false)} onStop={() => stop.current?.abort()} onRetry={() => void ask(turn.question)} canRetry={!boxOff}
        onUseful={useful => { update(turn.key, { useful }); void mutate(`claims-co-driver/uses/${turn.useId}/useful`, 'POST', { useful }).catch(() => update(turn.key, { useful: turn.useful ?? null })); }} />)}
      {full && <Notice badge="Conversation is full" tone="neutral" text={`That was the ${state?.perConversation ?? 10}th question here. Start a new conversation to ask more.`}
        action={<Button variant="outline" size="sm" onClick={startOver}><RotateCcw aria-hidden="true" className="size-4" />New conversation</Button>} />}
      <div ref={end} />
    </div>

    <form onSubmit={submit} className="grid gap-1.5 border-t border-border px-3 pb-3 pt-2.5">
      <div className={cn('flex items-end gap-1.5 rounded-xl border border-input bg-background py-2 pl-3 pr-2', boxOff && 'opacity-60')}>
        <label htmlFor="claims-co-driver-question" className="sr-only">Your question</label>
        <textarea ref={box} id="claims-co-driver-question" rows={2} maxLength={2000} value={question} disabled={boxOff} placeholder={reading ? (isClaim(reading) ? 'Ask about this claim, or anything claims…' : 'Ask about this report…') : 'Ask anything claims…'} onChange={event => setQuestion(event.target.value)} onKeyDown={keys}
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed" />
        <Button type="submit" size="icon" aria-label="Ask" disabled={boxOff || !question.trim()}><Send aria-hidden="true" className="size-4" /></Button>
      </div>
      <p className="text-xs text-muted-foreground">{state?.monthFull ? 'The box stays off until the limit is raised or the month turns.'
        : dailyUsed ? `You’ve asked today’s ${state?.daily}. It resets at midnight US Eastern.`
        : `Masked before sending · English only${state ? ` · ${state.usedToday} of ${state.daily} today` : ''}`}</p>
    </form>
  </section>;
}

function Notice({ badge, tone, text, action }: { badge: string; tone: 'info' | 'warning' | 'neutral'; text: string; action?: React.ReactNode }) {
  return <div className="grid gap-2 rounded-2xl rounded-bl-sm border border-border bg-card p-3">
    <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">Co-driver</span><Badge label={badge} tone={tone} /></div>
    <p className="text-sm">{text}</p>
    {action && <div>{action}</div>}
  </div>;
}

function TurnView({ turn, canFill, canDetails, canNote, onRestart, onFilled, onStop, onRetry, canRetry, onUseful }: { turn: Turn; canFill: boolean; canDetails: boolean; canNote: boolean; onRestart: () => void;
  /** The chat closes once the form is filled, so it never covers the page's Save or Start claim (found on staging, Dec 17). */
  onFilled: () => void; onStop: () => void; onRetry: () => void; canRetry: boolean; onUseful: (useful: boolean) => void }) {
  const [what, setWhat] = useState(false), [filled, setFilled] = useState(false), [saving, setSaving] = useState(false);
  const onClaim = isClaim(turn.readReport);
  /** Slice 2: Open Edit details hands the claim page the changes, with what each field had and the claim's version Co-driver read. */
  function details() {
    if (!turn.readReport || !turn.useId || !turn.fill?.length || turn.claimVersion === undefined) return;
    window.dispatchEvent(new CustomEvent<DetailsPrefill>(CLAIMS_DETAILS_EVENT, { detail: { claimId: turn.readReport.id, useId: turn.useId, version: turn.claimVersion, fields: turn.fill } }));
    setFilled(true); onFilled();
  }
  function fill() {
    if (!turn.readReport || !turn.useId || !turn.fill?.length) return;
    window.dispatchEvent(new CustomEvent<ClaimsFillDetail>(CLAIMS_FILL_EVENT, { detail: { reportId: turn.readReport.id, useId: turn.useId, fields: turn.fill } }));
    setFilled(true); onFilled();
  }
  return <>
    <p className="max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary/15 px-3 py-2 text-sm">{turn.question}</p>
    {turn.status === 'thinking' && <div className="grid gap-2 rounded-2xl rounded-bl-sm border border-border bg-card p-3" role="status">
      <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">Co-driver</span><Badge label="Thinking" tone="info" /></div>
      <div className="h-3 w-4/5 animate-pulse rounded bg-muted" /><div className="h-3 w-3/5 animate-pulse rounded bg-muted" />
      <p className="text-xs text-muted-foreground">Up to a minute. Stop gives the use back only if Claude hasn’t answered yet.</p>
      <div><Button variant="ghost" size="sm" onClick={onStop}><Square aria-hidden="true" className="size-3.5" />Stop</Button></div>
    </div>}
    {(turn.status === 'failed' || turn.status === 'refused' || turn.status === 'stopped') && <div className="grid gap-2 rounded-2xl rounded-bl-sm border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">Co-driver</span><Badge label={turn.status === 'stopped' ? 'Stopped' : turn.status === 'failed' ? 'Couldn’t answer' : 'Not sent'} tone={turn.status === 'stopped' ? 'neutral' : 'warning'} /></div>
      <p className="text-sm">{turn.message}</p>
      {turn.link && <div><Button asChild variant="outline" size="sm"><Link href={turn.link.href}><ArrowRight aria-hidden="true" className="size-4" />{turn.link.label}</Link></Button></div>}
      {turn.restart && <div><Button variant="outline" size="sm" onClick={onRestart}><RotateCcw aria-hidden="true" className="size-4" />New conversation</Button></div>}
      {turn.status === 'failed' && <div className="flex flex-wrap gap-1">
        <Button variant="outline" size="sm" disabled={!canRetry} onClick={onRetry}><RotateCcw aria-hidden="true" className="size-4" />Ask again</Button>
        {turn.sent && <Button variant="ghost" size="sm" onClick={() => setWhat(true)}><Eye aria-hidden="true" className="size-4" />What Claude read</Button>}
      </div>}
    </div>}
    {turn.status === 'answered' && turn.answer && <div className="grid gap-2.5 rounded-2xl rounded-bl-sm border border-primary/20 bg-primary/5 p-3 text-sm">
      {turn.answer.answer && <p className="whitespace-pre-wrap">{turn.answer.answer}</p>}
      {turn.answer.steps.length > 0 && <div className="grid gap-1.5"><h3 className="text-sm font-semibold">Next steps</h3><ol className="grid list-decimal gap-1 pl-5">{turn.answer.steps.map((step, i) => <li key={i}>{step}</li>)}</ol></div>}
      {!!turn.fill?.length && <div className="grid gap-2 rounded-md border border-primary/35 bg-card p-3">
        <b className="text-sm font-semibold">{onClaim ? `Edit details, ${turn.fill.length} change${turn.fill.length === 1 ? '' : 's'}` : 'Fills in on New claim'}</b>
        <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-2.5 gap-y-1">
          {turn.fill.map(item => <div key={item.field} className="contents"><dt className="text-muted-foreground">{FIELD_LABELS[item.field]}</dt>
            <dd>{item.field === 'kind' ? KIND_LABELS[item.value] ?? item.value : item.value}{item.from && <small className="block text-xs text-muted-foreground">{item.from}</small>}{item.was !== undefined && <small className="block text-xs text-muted-foreground line-through">Was: {item.was || 'empty'}</small>}</dd></div>)}
        </dl>
        {/* On a phone the claims forms are filled at a computer (the user's default, Dec 17): the card says so and has no button. */}
        <p className="text-xs text-muted-foreground sm:hidden">Open on a computer to fill in: the claims forms are made for a desk.</p>
        {onClaim ? <div className="hidden flex-wrap items-center gap-2 sm:flex">
          {canDetails ? <Button size="sm" onClick={details}><ArrowRight aria-hidden="true" className="size-4" />{filled ? 'Open Edit details again' : 'Open Edit details'}</Button>
            : <span className="text-xs text-muted-foreground">Open {turn.readReport?.number ?? 'the claim'} to change its details; a closed claim or one on hold can’t be changed here.</span>}
          <span className="text-xs text-muted-foreground">Co-driver changes only what happened, where, the load number and the broker’s contact. Each change is marked; nothing is saved until you press Save.</span>
        </div> : <div className="hidden flex-wrap items-center gap-2 sm:flex">
          {canFill ? <Button size="sm" onClick={fill}><ArrowRight aria-hidden="true" className="size-4" />{filled ? 'Fill in again' : 'Fill in the form'}</Button>
            : <span className="text-xs text-muted-foreground">Open New claim from {turn.readReport?.number ?? 'the report'} to fill it in.</span>}
          <span className="text-xs text-muted-foreground">Happened, driver, truck and MC stay as the report gives them. Nothing is saved until you press Start claim.</span>
        </div>}
      </div>}
      <p className="text-xs text-muted-foreground">Read {turn.read?.join(', ') ?? 'your question'}{turn.cost ? ` · about $${turn.cost.toFixed(2)}` : ''}</p>
      <div className="-mx-1.5 -mb-1 flex flex-wrap items-center gap-0.5">
        {onClaim && canNote && <Button variant="ghost" size="sm" onClick={() => setSaving(true)}><FilePenLine aria-hidden="true" className="size-4" />Save as a note on {turn.readReport!.number}</Button>}
        <Button variant="ghost" size="icon" aria-label="Useful" title="Useful" aria-pressed={turn.useful === true} className={cn(turn.useful === true && 'bg-accent')} onClick={() => onUseful(true)}><Check aria-hidden="true" className="size-4" /></Button>
        <Button variant="ghost" size="icon" aria-label="Not useful" title="Not useful" aria-pressed={turn.useful === false} className={cn(turn.useful === false && 'bg-accent')} onClick={() => onUseful(false)}><X aria-hidden="true" className="size-4" /></Button>
        <Button variant="ghost" size="sm" onClick={() => setWhat(true)}><Eye aria-hidden="true" className="size-4" />What Claude read</Button>
      </div>
    </div>}
    {what && <Dialog open onClose={() => setWhat(false)} title="What Claude read" description="Exactly what was sent for this answer. Not stored: it is gone when the conversation ends." size="lg" closeLabel="Close" protectChanges={false}>
      <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 font-mono text-xs">{turn.sent}</pre>
      <p className="mt-3 text-sm text-muted-foreground">People as numbered marks, put back only on your screen; numbers, emails, codes, VINs and plates masked. Photos, videos and PDFs are never sent, only their count. A name written by someone the workspace doesn’t know can still be in a message.</p>
    </Dialog>}
    {saving && turn.readReport && turn.useId && turn.answer && <SaveNote claim={turn.readReport} useId={turn.useId} text={claimsAnswerText({ answer: turn.answer })} onClose={() => setSaving(false)} />}
  </>;
}

/** Slice 2: Save as a note. The manager keeps or edits the part to save; it goes on the claim's timeline, marked as from Co-driver and checked by them. */
function SaveNote({ claim, useId, text, onClose }: { claim: Subject; useId: string; text: string; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [value, setValue] = useState(text.slice(0, 2000));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function save() {
    setBusy(true); setError('');
    try {
      const current = await readApi<PanelState>(`claims-co-driver?claimId=${claim.id}`);
      if (!current.claim) throw new ApiError('This claim isn’t here any more.', 'request');
      await mutate('claims-co-driver/note', 'POST', { useId, claimId: claim.id, version: current.claim.version, text: value });
      toast({ title: `Saved as a note on ${claim.number}` }); router.refresh(); onClose();
    } catch (failure) { setError(errorMessage(failure)); setBusy(false); }
  }
  return <Dialog open onClose={onClose} title={`Save as a note on ${claim.number}`} description="On the claim’s timeline, marked as from Co-driver and checked by you. Keep only what helps." busy={busy}
    actions={<Button disabled={busy || !value.trim()} onClick={() => void save()}>{busy ? 'Saving…' : 'Save note'}</Button>}>
    <Textarea id="claims-co-driver-note" label="Note" hint="Edit or cut it as needed: up to 2,000 characters." rows={10} maxLength={2000} value={value} onChange={event => setValue(event.target.value)} />
    {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
  </Dialog>;
}
