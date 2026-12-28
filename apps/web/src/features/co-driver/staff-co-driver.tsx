'use client';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from 'react';
import { Check, ChevronDown, CircleCheck, RotateCcw, Send, Square, X } from 'lucide-react';
import { useCloseBeforeWindow } from '@/components/shell-context';
import { Button } from '@/components/ui/button';
import { CoDriverIcon } from '@/components/ui/co-driver-icon';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { ApiError, errorMessage, mutate, readApi } from '@/lib/client-api';
import { cn } from '@/lib/utils';
import { NOT_USEFUL, Reasons } from './co-driver';

/**
 * Section 81 slice 6 (rules sheet part 8): Co-driver for staff, "Ask IT how". Dispatch managers, team leads and Safety ask how to do
 * something with the tools IT looks after. Only the question and the conversation's earlier ones (masked) and IT's checked guides
 * for staff that match are read: never who is asking, this page or any record. With no matching guide nothing goes to Claude and
 * nothing counts. Every answer offers Send to IT, which makes a help request. The conversation lives in this tab.
 */

interface PanelState { connected: boolean; usedToday: number; daily: number; monthFull: boolean; perConversation: number; telegram: boolean }
interface StaffAnswer { guide: string; text: string; steps: string[] }
interface Sent { number: string; at: string; telegram: boolean }
type Status = 'thinking' | 'answered' | 'no-guide' | 'not-covered' | 'failed' | 'refused' | 'stopped';
interface Turn {
  /** One per question: Send to IT sends it, so pressing it twice makes one request. */
  key: string; question: string; status: Status;
  useId?: string; answer?: StaffAnswer; message?: string; useful?: boolean | null; reason?: string | null;
  /** A refusal that can still go to IT (off, a limit, Claude not connected); never one refused for a password or a code. */
  sendable?: boolean; limit?: boolean;
  sent?: Sent; sending?: boolean; sendError?: string;
}
interface AskResult { outcome: 'ANSWERED' | 'NO_GUIDE' | 'NOT_COVERED' | 'TIMEOUT' | 'ERROR'; useId?: string; answer?: StaffAnswer; usedToday: number; daily: number }

/** Not useful's reasons that fit an answer from a guide (it reads no page); the API takes only these, and no note. */
const STAFF_REASONS = NOT_USEFUL.filter(item => ['WRONG', 'DIDNT_FIX', 'TOO_LONG'].includes(item.key));
const NO_GUIDE = 'IT hasn’t written a guide for this yet. Send it to IT and they’ll help you.';
const NOT_COVERED = 'IT’s guides don’t cover this. Send it to IT and they’ll help you.';
const STOPPED = 'Stopped. If Claude hadn’t answered yet, this question doesn’t count.';
const NOT_KEPT = '(Your question was not sent or saved.)';
const storageKey = (userId: string) => `co-driver:staff:${userId}`;
const sentId = (key: string) => `staff-co-driver-sent-${key}`;
/** The answer as the chat showed it, in plain lines: sent back with the next question, and with Send to IT. */
export const staffAnswerText = (answer: StaffAnswer) => [`From IT’s guide “${answer.guide}”:`, answer.text, ...answer.steps.map((step, i) => `${i + 1}. ${step}`)].filter(Boolean).join('\n');

/** Mounts the chat only in the browser: the conversation kept in this tab is read before its first render. */
export function StaffCoDriver({ userId, firstName }: { userId: string; firstName: string }) {
  const browser = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return browser ? <Chat userId={userId} firstName={firstName} /> : null;
}
const subscribeNothing = () => () => undefined;
function kept(userId: string): { open: boolean; turns: Turn[] } {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey(userId)) ?? 'null') as { open: boolean; turns: Turn[] } | null;
    // A question still thinking (or a request still sending) when the page reloaded was cut off with it.
    if (Array.isArray(saved?.turns)) return { open: !!saved.open, turns: saved.turns.map(turn => ({ ...turn, sending: false, ...(turn.status === 'thinking' ? { status: 'stopped' as const, message: STOPPED } : {}) })) };
  } catch { /* a broken or missing copy starts afresh */ }
  return { open: false, turns: [] };
}

/** On a phone the panel covers the page: the page behind is made inert while it is open, so focus and screen readers stay in it. */
function usePhoneInert(panel: React.RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    if (!open) return;
    const media = window.matchMedia('(max-width: 639px)');
    let behind: HTMLElement[] = [];
    const apply = () => {
      behind.forEach(element => { element.inert = false; });
      behind = media.matches ? [...document.querySelectorAll<HTMLElement>('#main, header, aside, footer')].filter(element => !panel.current?.contains(element)) : [];
      behind.forEach(element => { element.inert = true; });
    };
    apply();
    media.addEventListener('change', apply);
    return () => { media.removeEventListener('change', apply); behind.forEach(element => { element.inert = false; }); };
  }, [open, panel]);
}

function Chat({ userId, firstName }: { userId: string; firstName: string }) {
  const [open, setOpen] = useState(() => kept(userId).open);
  const [turns, setTurns] = useState<Turn[]>(() => kept(userId).turns);
  const [state, setState] = useState<PanelState | null>(null);
  const [problem, setProblem] = useState('');
  const [question, setQuestion] = useState('');
  const stop = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  usePhoneInert(panel, open);

  useEffect(() => {
    try { sessionStorage.setItem(storageKey(userId), JSON.stringify({ open, turns })); } catch { /* storage full or off: the chat still works */ }
  }, [open, turns, userId]);
  const load = useCallback(() => readApi<PanelState>('co-driver/staff')
    .then(next => { setState(next); setProblem(''); }, error => setProblem(errorMessage(error, 'Co-driver couldn’t open. Try again.'))), []);
  useEffect(() => { if (open) void load(); }, [open, load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [turns.length, open]);
  // Opening puts focus in the question box.
  // The box is off until the panel's state arrives, so focus waits for it.
  const ready = !!state;
  useEffect(() => { if (open && ready) requestAnimationFrame(() => box.current?.focus()); }, [open, ready]);

  const answered = turns.filter(turn => turn.status === 'answered' && turn.answer);
  const counted = turns.filter(turn => turn.useId).length;
  const thinking = turns.some(turn => turn.status === 'thinking');
  const full = counted >= (state?.perConversation ?? 10);
  const dailyUsed = !!state && state.usedToday >= state.daily;
  // Over a limit, or with Claude not connected, the box stays open: the refusal offers Send to IT for the question typed.
  const boxOff = !state || full;

  function update(key: string, change: Partial<Turn>) { setTurns(current => current.map(turn => turn.key === key ? { ...turn, ...change } : turn)); }
  const focusBox = () => requestAnimationFrame(() => box.current?.focus());
  function close() { setOpen(false); requestAnimationFrame(() => opener.current?.focus()); }
  useCloseBeforeWindow(open, close);
  function startOver() {
    stop.current?.abort();
    setTurns([]); setQuestion('');
    focusBox();
  }
  async function ask(words: string, again?: string) {
    const text = words.trim();
    if (!text || boxOff || thinking) return;
    const key = crypto.randomUUID();
    const history = answered.slice(-10).map(turn => ({ question: turn.question, answer: staffAnswerText(turn.answer!) }));
    // Try again replaces the failed turn, so one question keeps one place in the chat.
    setTurns(current => [...current.filter(turn => turn.key !== again), { key, question: text, status: 'thinking' }]);
    setQuestion('');
    const controller = new AbortController(); stop.current = controller;
    try {
      // Stop aborts this request; the BFF passes the abort on, and the API stops Claude.
      const result = await mutate<AskResult>('co-driver/staff/ask', 'POST', { question: text, history }, { signal: controller.signal });
      setState(current => current && { ...current, usedToday: result.usedToday, daily: result.daily });
      if (result.outcome === 'ANSWERED' && result.answer) update(key, { status: 'answered', useId: result.useId, answer: result.answer, useful: null });
      else if (result.outcome === 'NO_GUIDE') update(key, { status: 'no-guide' });
      else if (result.outcome === 'NOT_COVERED') update(key, { status: 'not-covered', useId: result.useId });
      else update(key, { status: 'failed', useId: result.useId, message: result.outcome === 'TIMEOUT' ? 'Claude didn’t answer in time. Try again, or send it to IT.' : 'Claude couldn’t answer this time. Try again, or send it to IT.' });
    } catch (error) {
      if (controller.signal.aborted) { update(key, { status: 'stopped', message: STOPPED }); void load(); return; }
      const code = error instanceof ApiError ? error.reason?.code : undefined;
      // A question refused before sending (a password or a code) keeps no copy of its words, and can't go to IT.
      const password = error instanceof ApiError && error.status === 400;
      update(key, { status: 'refused', question: password ? NOT_KEPT : text, message: errorMessage(error), sendable: !password, limit: code === 'DAILY' || code === 'MONTH' });
      if (error instanceof ApiError && (error.kind === 'conflict' || error.kind === 'unavailable')) void load();
    } finally { if (stop.current === controller) stop.current = null; focusBox(); }
  }
  async function send(turn: Turn) {
    update(turn.key, { sending: true, sendError: undefined });
    try {
      const shown = turn.answer ? staffAnswerText(turn.answer) : undefined;
      const result = await mutate<{ number: string; at: string; telegram: boolean; already: boolean }>('co-driver/staff/send', 'POST', { key: turn.key, question: turn.question, ...(shown ? { answer: shown.slice(0, 6000) } : {}), ...(turn.useId ? { useId: turn.useId } : {}) });
      update(turn.key, { sending: false, sent: { number: result.number, at: result.at, telegram: result.telegram } });
      // The button is gone: focus moves to the line that replaces it.
      requestAnimationFrame(() => document.getElementById(sentId(turn.key))?.focus());
    } catch (error) { update(turn.key, { sending: false, sendError: errorMessage(error, 'It couldn’t be sent to IT. Try again.') }); }
  }
  function useful(turn: Turn, value: boolean, reason?: string) {
    if (!turn.useId) return;
    // Not useful may say why (one tap), sent at once, never to Claude. Useful clears it.
    const before = { useful: turn.useful ?? null, reason: turn.reason ?? null };
    update(turn.key, { useful: value, reason: value ? null : reason ?? turn.reason ?? null });
    void mutate(`co-driver/staff/uses/${turn.useId}/useful`, 'POST', { useful: value, ...(!value && reason ? { reason } : {}) }).catch(() => update(turn.key, before));
  }
  function submit(event: FormEvent) { event.preventDefault(); void ask(question); }
  function keys(event: KeyboardEvent<HTMLTextAreaElement>) { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void ask(question); } }

  if (!open) return <button ref={opener} type="button" onClick={() => setOpen(true)} aria-label="Co-driver: ask IT how"
    className="fixed bottom-6 right-6 z-40 inline-flex size-14 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground shadow-lg hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:h-12 sm:w-auto sm:pl-3.5 sm:pr-4.5">
    <CoDriverIcon className="size-6 sm:size-5" /><span className="hidden sm:inline">Co-driver</span>
  </button>;

  return <section ref={panel} aria-label="Co-driver" onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); close(); } }}
    className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-card text-card-foreground sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[calc(100dvh-10rem)] sm:max-h-205 sm:w-110 sm:rounded-2xl sm:border sm:border-border sm:shadow-xl">
    <header className="flex items-center gap-2.5 border-b border-border py-3 pl-4 pr-2">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><CoDriverIcon className="size-5" /></span>
      <div className="min-w-0 flex-1"><h2 className="text-sm font-semibold">Co-driver</h2><p className="text-xs text-muted-foreground">Ask IT how · Claude</p></div>
      <Button variant="ghost" size="icon" className="max-sm:size-10" aria-label="New conversation" title="New conversation" onClick={startOver}><RotateCcw aria-hidden="true" className="size-4" /></Button>
      <Button variant="ghost" size="icon" className="max-sm:size-10" aria-label="Close (the conversation stays until New conversation)" title="Close" onClick={close}><span className="sm:hidden"><X aria-hidden="true" className="size-4" /></span><ChevronDown aria-hidden="true" className="hidden size-4 sm:block" /></Button>
    </header>

    <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3.5" aria-live="polite">
      {problem && <Bubble badge="Couldn’t open" tone="warning"><p className="text-sm">{problem}</p></Bubble>}
      {state && !state.connected && <Bubble badge="Not connected" tone="neutral"><p className="text-sm">Co-driver can’t answer just now. Send it to IT instead.</p></Bubble>}
      {state?.monthFull && <Bubble badge="Month’s limit reached" tone="warning"><p className="text-sm">This month’s questions for staff are used. Send it to IT instead, or ask next month.</p></Bubble>}
      {!turns.length && <div className="grid gap-2.5 rounded-2xl rounded-bl-sm border border-primary/20 bg-primary/5 p-3">
        <p className="text-sm">Hi {firstName}. Ask how to do something with email, RingCentral, load boards or the workspace. Only your question, with numbers and the names the workspace knows hidden, and IT’s guides for staff are read. Never this page or any record.</p>
      </div>}
      {turns.map(turn => <TurnView key={turn.key} turn={turn} onStop={() => stop.current?.abort()} onRetry={() => void ask(turn.question, turn.key)} canRetry={!boxOff && !thinking}
        onSend={() => void send(turn)} onUseful={(value, reason) => useful(turn, value, reason)} />)}
      {full && <Bubble badge="Conversation is full" tone="neutral"><p className="text-sm">That was the {state?.perConversation ?? 10}th question here. Start a new conversation to ask more.</p>
        <div><Button variant="outline" size="sm" className="max-sm:min-h-10" onClick={startOver}><RotateCcw aria-hidden="true" className="size-4" />New conversation</Button></div></Bubble>}
      <div ref={end} />
    </div>

    <form onSubmit={submit} className="grid gap-1.5 border-t border-border px-3 pb-3 pt-2.5">
      <div className={cn('flex items-end gap-1.5 rounded-xl border border-input bg-background py-2 pl-3 pr-2', boxOff && 'opacity-60')}>
        <label htmlFor="staff-co-driver-question" className="sr-only">Your question</label>
        {/* Read only (not disabled) while Claude thinks, so focus stays in the box. */}
        <textarea ref={box} id="staff-co-driver-question" rows={2} maxLength={2000} value={question} disabled={boxOff} readOnly={thinking} aria-busy={thinking} placeholder="Ask IT how…" onChange={event => setQuestion(event.target.value)} onKeyDown={keys}
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed" />
        <Button type="submit" size="icon" className="max-sm:size-10" aria-label="Ask" disabled={boxOff || thinking || !question.trim()}><Send aria-hidden="true" className="size-4" /></Button>
      </div>
      <p className="text-xs text-muted-foreground">{dailyUsed ? `You’ve asked today’s ${state?.daily}. Send it to IT instead, or ask tomorrow.`
        : `Never type passwords or codes${state ? ` · ${state.usedToday} of ${state.daily} today` : ''}`}</p>
    </form>
  </section>;
}

function Bubble({ badge, tone, children }: { badge: string; tone: 'info' | 'warning' | 'neutral'; children: React.ReactNode }) {
  return <div className="grid gap-2 rounded-2xl rounded-bl-sm border border-border bg-card p-3">
    <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">Co-driver</span><Badge label={badge} tone={tone} /></div>
    {children}
  </div>;
}

function TurnView({ turn, onStop, onRetry, canRetry, onSend, onUseful }: { turn: Turn; onStop: () => void; onRetry: () => void; canRetry: boolean; onSend: () => void;
  onUseful: (useful: boolean, reason?: string) => void }) {
  const canSend = ['answered', 'no-guide', 'not-covered', 'failed'].includes(turn.status) || (turn.status === 'refused' && !!turn.sendable);
  const sendButton = !turn.sent && canSend && <Button variant="outline" size="sm" className="max-sm:min-h-10" aria-disabled={turn.sending || undefined} onClick={() => { if (!turn.sending) onSend(); }}><Send aria-hidden="true" className="size-4" />{turn.sending ? 'Sending…' : 'Send to IT'}</Button>;
  const sentLine = turn.sent && <p id={sentId(turn.key)} tabIndex={-1} role="status" className="flex items-start gap-1.5 rounded-sm text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring"><CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
    <span>Sent to IT as {turn.sent.number} at <LocalTime iso={turn.sent.at} format="time" />. {turn.sent.telegram ? 'IT will answer you in Telegram.' : 'IT will call or email you.'}</span></p>;
  const sendError = turn.sendError && <p role="alert" className="text-sm text-danger">{turn.sendError}</p>;
  return <>
    <p className="max-w-[85%] self-end whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-primary/15 px-3 py-2 text-sm">{turn.question}</p>
    {turn.status === 'thinking' && <div className="grid gap-2 rounded-2xl rounded-bl-sm border border-border bg-card p-3" role="status">
      <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">Co-driver</span><Badge label="Thinking" tone="info" /></div>
      <div className="h-3 w-4/5 animate-pulse rounded bg-muted" /><div className="h-3 w-3/5 animate-pulse rounded bg-muted" />
      <div><Button variant="ghost" size="sm" className="max-sm:min-h-10" onClick={onStop}><Square aria-hidden="true" className="size-3.5" />Stop</Button></div>
    </div>}
    {turn.status === 'no-guide' && <Bubble badge="No guide yet" tone="info">
      <p className="text-sm">{NO_GUIDE}</p><p className="text-xs text-muted-foreground">Nothing was sent to Claude and it didn’t count.</p>
      {sentLine || <div>{sendButton}</div>}{sendError}
    </Bubble>}
    {turn.status === 'not-covered' && <Bubble badge="Not in IT’s guides" tone="info">
      <p className="text-sm">{NOT_COVERED}</p>
      {sentLine || <div>{sendButton}</div>}{sendError}
    </Bubble>}
    {(turn.status === 'failed' || turn.status === 'refused' || turn.status === 'stopped') && <Bubble badge={turn.status === 'stopped' ? 'Stopped' : turn.status === 'failed' ? 'Couldn’t answer' : turn.limit ? 'Limit reached' : 'Not sent'} tone={turn.status === 'stopped' ? 'neutral' : 'warning'}>
      <p className="text-sm">{turn.message}</p>
      {sentLine || ((turn.status === 'failed' || canSend) && <div className="flex flex-wrap gap-1.5">
        {turn.status === 'failed' && <Button variant="outline" size="sm" className="max-sm:min-h-10" disabled={!canRetry} onClick={onRetry}><RotateCcw aria-hidden="true" className="size-4" />Try again</Button>}
        {sendButton}
      </div>)}{sendError}
    </Bubble>}
    {turn.status === 'answered' && turn.answer && <div className="grid gap-2.5 rounded-2xl rounded-bl-sm border border-primary/20 bg-primary/5 p-3 text-sm">
      <p className="font-medium">From IT’s guide “{turn.answer.guide}”:</p>
      {turn.answer.text && <p className="whitespace-pre-wrap break-words">{turn.answer.text}</p>}
      {turn.answer.steps.length > 0 && <ol className="grid list-decimal gap-1 pl-5">{turn.answer.steps.map((step, i) => <li key={i} className="break-words">{step}</li>)}</ol>}
      <p className="text-xs text-muted-foreground">Answered from 1 guide for staff</p>
      {sentLine || <div className="-mx-1.5 -mb-1 flex flex-wrap items-center gap-0.5 pl-1.5">
        {sendButton}
        <Button variant="ghost" size="icon" aria-label="Useful" title="Useful" aria-pressed={turn.useful === true} className={cn('max-sm:size-10', turn.useful === true && 'bg-accent')} onClick={() => onUseful(true)}><Check aria-hidden="true" className="size-4" /></Button>
        <Button variant="ghost" size="icon" aria-label="Not useful" title="Not useful" aria-pressed={turn.useful === false} className={cn('max-sm:size-10', turn.useful === false && 'bg-accent')} onClick={() => onUseful(false)}><X aria-hidden="true" className="size-4" /></Button>
      </div>}
      {sendError}
      {turn.useful === false && !turn.sent && <Reasons options={STAFF_REASONS} reason={turn.reason ?? null} note={null} onReason={reason => onUseful(false, reason)} />}
    </div>}
  </>;
}
