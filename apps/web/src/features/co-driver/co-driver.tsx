'use client';
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, BookOpen, Check, ChevronDown, Copy, MessageCircle, Eye, EyeOff, FilePenLine, Image as ImageIcon, RotateCcw, Send, Settings, ShieldAlert, Square, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CoDriverIcon } from '@/components/ui/co-driver-icon';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, RadioGroup, Select, Textarea } from '@/components/ui/field';
import type { ItGuides } from '@/lib/api-schemas';
import { draftReply, offerReplyDraft, REPLY_LANGUAGE, type ReplyLanguage } from './reply-draft';
import { taskScroll } from '@/features/it/task-href';
import { Badge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { useCloseBeforeWindow } from '@/components/shell-context';
import { ApiError, errorMessage, mutate, mutateLines, readApi } from '@/lib/client-api';
import { cn } from '@/lib/utils';

/**
 * Section 76 slice 2: Co-driver, the floating assistant for IT and everyday administrators. The button floats bottom-right on every
 * page; the chat docks there (full screen on a phone). It reads the help ticket on the page only when asked, never acts, and keeps
 * the conversation in this browser tab only (sessionStorage), until New conversation, sign-out or the tab closes.
 */
type Sure = 'MOST_LIKELY' | 'POSSIBLE' | 'UNLIKELY';
interface Answer { answer: string; causes: { text: string; sure: Sure }[]; steps: string[]; look: string[]; similar: string[] }
interface Similar { id: string; number: string; closedAt: string; first: string; closed: string }
interface Screenshot { id: string; at: string; offered: boolean; why: 'HIDDEN' | 'TOO_LARGE' | null }
interface PanelTicket { id: string; number: string; about: string | null; closed: boolean; version: number; screenshots?: Screenshot[];
  /** Section 81 slice 2: its kind of request, for Save as a guide (an older API sends none). */
  kind?: string | null;
  /** Section 81 slice 5: Draft a reply can work here (open, messaged, they wrote something); an older API sends none. */
  replyable?: boolean }
/** Section 81 slice 2: where Save as a guide goes: the ticket's kind of request, or the checklist step on the page. */
type GuideTarget = { checklist: 'HELP' | 'SETUP' | 'REMOVAL'; stepKey: string; name: string; choice?: string | null };
/** Slice 4: the setup or removal checklist on the page, with its steps to pick from. */
interface PanelStep { kind: 'SETUP' | 'REMOVAL'; id: string; title: string; version: number; closed: boolean; emailAction?: string | null; steps: { key: string; label: string; status: string; restore?: boolean }[] }
interface PanelState { connected: boolean; usedToday: number; daily: number; monthFull: boolean; monthLimit: number; perConversation: number; canSettings: boolean; images?: boolean; ticket: PanelTicket | null;
  step?: PanelStep | null; helpList?: { requests: number } | null;
  /** Section 81: what this API can do beyond section 76 (an older one sends none, and the chat stays as built). */
  can?: { stream?: boolean; reasons?: boolean; guides?: boolean; careful?: boolean; drafts?: boolean } }
/** Section 81 slice 1: why an answer wasn't useful. */
export const NOT_USEFUL: { key: string; label: string }[] = [{ key: 'WRONG', label: 'Wrong' }, { key: 'DIDNT_FIX', label: 'Didn’t fix it' }, { key: 'MISSED_PAGE', label: 'Missed what’s on the page' },
  { key: 'UNSAFE', label: 'Unsafe step' }, { key: 'TOO_LONG', label: 'Too long' }];
/** What a conversation reads: the help ticket, one checklist step, or the Help list's last 7 days (slice 4). */
type Subject = { kind: 'TICKET'; id: string; number: string } | { kind: 'SETUP' | 'REMOVAL'; id: string; key: string; label: string; status?: string; restore?: boolean; choice?: string | null } | { kind: 'HELP_LIST' };
type Pattern = { title: string; sure: 'LIKELY' | 'POSSIBLE'; text: string; tickets: ({ id: string; number: string } | undefined)[] };
/** A pasted or added picture, re-encoded here as a JPEG; held only until the next question is sent, never kept in this tab. */
interface Pasted { data: string; url: string; kb: number }
interface Turn {
  /** partial (section 81): stopped after some of a streamed answer showed; what showed stays, and it counted. */
  key: string; question: string; status: 'thinking' | 'answered' | 'failed' | 'refused' | 'stopped' | 'partial';
  /** Section 81 slice 1: the answer so far while it streams (only complete causes and steps). */
  partial?: Answer;
  /** Section 81 slice 3: asked again, more carefully (at Careful, with the same page read). */
  again?: boolean;
  /** Section 81 slice 5: a reply was drafted from this answer (into the reply box), or why it couldn't be. */
  replied?: { language: string; group: boolean; placed: 'placed' | 'offered' | null } | null; replyProblem?: string;
  /** Its first answer read screenshots, which are never sent again. */
  againWithoutPictures?: boolean;
  /** Section 81 slice 1: the steps ticked as done, in this tab only. */
  ticks?: number[];
  /** Section 81 slice 1: why it wasn't useful, and the note, as sent. */
  reason?: string | null; note?: string | null;
  /** How many screenshots went with it (the pictures themselves are never kept). */
  pictures?: number;
  /** The page this question read (none once its chip was removed): Save as a note goes there only. */
  readSubject?: Subject | null;
  /** An older tab's copy (slice 2) named only the ticket. */
  readTicket?: { id: string; number: string } | null;
  patterns?: Pattern[];
  useId?: string; answer?: Answer; similar?: Similar[]; checkWho?: boolean; changed?: boolean; sent?: string; read?: string[]; cost?: number; message?: string; useful?: boolean | null;
}
interface Conversation { subject: Subject | null; reading: boolean; turns: Turn[]; ticket?: { id: string; number: string } | null }
interface AskResult { useId: string; outcome: string; answer?: Answer; patterns?: Pattern[]; similar?: Similar[]; checkWho?: boolean; changed?: boolean; sent: string; read: string[]; cost?: number; usedToday: number; daily: number }

const SURE: Record<Sure, { label: string; tone: 'warning' | 'neutral' }> = { MOST_LIKELY: { label: 'Most likely', tone: 'warning' }, POSSIBLE: { label: 'Possible', tone: 'neutral' }, UNLIKELY: { label: 'Unlikely', tone: 'neutral' } };
const FAILED: Record<string, string> = {
  TIMEOUT: 'Claude didn’t answer in time. Nothing was saved. Ask again; this try counts as a failed use.',
  ERROR: 'Claude couldn’t answer this time. Nothing was saved. Ask again; this try counts as a failed use.',
  REFUSED: 'Claude declined to answer this one. Ask it another way.',
  CUT_OFF: 'The answer came back cut off. Ask a narrower question.',
  STOPPED: 'Stopped. If no part of the answer had shown yet, this question doesn’t count.',
};
const SUGGESTIONS: Record<Subject['kind'], string[]> = { TICKET: ['What might be wrong?', 'Steps to fix it', 'Similar tickets'],
  SETUP: ['What might be wrong?', 'How do I do this step?', 'Where do I look?'], REMOVAL: ['What might be wrong?', 'How do I do this step?', 'Where do I look?'],
  HELP_LIST: ['Any patterns this week?', 'What keeps coming back?'] };
const STATUS_WORDS: Record<string, string> = { PENDING: 'not started', IN_PROGRESS: 'in progress', BLOCKED: 'blocked', COMPLETED: 'done', NOT_NEEDED: 'not needed' };
/** How the chat names a page: H-0021, Setup › RingCentral, the Help list. */
function subjectName(subject: Subject): string {
  return subject.kind === 'TICKET' ? subject.number : subject.kind === 'HELP_LIST' ? 'the Help list' : `${subject.kind === 'SETUP' ? 'Setup' : 'Removal'} › ${subject.label}`;
}
const sameSubject = (a: Subject | null, b: Subject | null) => !!a && !!b && a.kind === b.kind && (a.kind === 'HELP_LIST' || (b.kind !== 'HELP_LIST' && a.id === b.id && ('key' in a ? a.key === ('key' in b ? b.key : '') : true)));
/** The step a checklist page opens on: a blocked one first, then one in progress, then the first not started. */
function focusStep(step: PanelStep): string | null {
  return (step.steps.find(item => item.status === 'BLOCKED') ?? step.steps.find(item => item.status === 'IN_PROGRESS') ?? step.steps.find(item => item.status === 'PENDING') ?? step.steps[0])?.key ?? null;
}
const PICTURE_REFUSED = 'Only a JPEG or PNG up to 5 MB, and only while Screenshots is on. Nothing was sent.';
/** Claude reads a picture at up to about 1568 pixels a side: larger ones are scaled down here, which also drops their metadata. */
const PICTURE_SIDE = 1568, PICTURE_MAX_BYTES = 5 * 1024 * 1024, TICKED_MAX = 3;
/** The API takes a re-encoded picture up to 2.5 MB; a busy screenshot that comes out larger is redrawn at a lower quality first. */
const SENT_MAX_BYTES = 2_400_000;
/** The API's refusals about a picture: the question stays in the box and the pictures stay, with the reason above it. */
const PICTURE_WORDS = /screenshot|picture|JPEG/i;
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const easternTime = (at: string) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
/** A JPEG or PNG up to 5 MB, redrawn as a JPEG (no EXIF or location), as base64 for the question and a preview URL. */
export async function reencodePicture(file: Blob): Promise<Pasted> {
  if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > PICTURE_MAX_BYTES) throw new Error(PICTURE_REFUSED);
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(PICTURE_REFUSED); });
  const scale = Math.min(1, PICTURE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error(PICTURE_REFUSED);
  // A transparent PNG goes on white, as JPEG has no transparency.
  context.fillStyle = 'white'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  let blob: Blob | null = null;
  for (const quality of [0.85, 0.6, 0.4]) {
    blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', quality));
    if (!blob || blob.size <= SENT_MAX_BYTES) break;
  }
  if (!blob || blob.size > SENT_MAX_BYTES) throw new Error(PICTURE_REFUSED);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { data: btoa(binary), url: URL.createObjectURL(blob), kb: Math.max(1, Math.round(blob.size / 1024)) };
}
const TICKET_PAGE = /^\/it\/tasks\/help\/([0-9a-f-]{36})$/, SETUP_PAGE = /^\/it\/tasks\/([0-9a-f-]{36})$/, REMOVAL_PAGE = /^\/it\/tasks\/removals\/([0-9a-f-]{36})$/;
const storageKey = (userId: string) => `co-driver:${userId}`;
const empty = (): Conversation => ({ subject: null, reading: true, turns: [] });
const sureWords: Record<Sure, string> = { MOST_LIKELY: 'most likely', POSSIBLE: 'possible', UNLIKELY: 'unlikely' };
/** The answer as the chat showed it, in plain lines: sent back with the next question, and offered for Save as a note. */
export function answerText(answer: Answer, checkWho = false, patterns: Pattern[] = []): string {
  return [answer.answer, ...patterns.map(pattern => `Pattern (${pattern.sure === 'LIKELY' ? 'likely' : 'possible'}): ${pattern.title}. ${pattern.text}${pattern.tickets.some(Boolean) ? ` (${pattern.tickets.flatMap(item => item ? [item.number] : []).join(', ')})` : ''}`), ...answer.causes.map(cause => `Might be (${sureWords[cause.sure]}): ${cause.text}`),
    ...(checkWho && answer.steps.length ? ['Check who it is first: call them on the number in their record before you unlock or reset anything.'] : []),
    ...answer.steps.map((step, i) => `${i + 1}. ${step}`), ...answer.look.map(where => `Look: ${where}`)].filter(Boolean).join('\n');
}
/** Clears every Co-driver conversation kept in this tab (sign-out). */
export function forgetCoDriver() {
  try { for (const key of Object.keys(sessionStorage)) if (key.startsWith('co-driver:')) sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
}

/** Mounts the chat only in the browser: the conversation kept in this tab is read before its first render. */
export function CoDriver({ userId, firstName }: { userId: string; firstName: string }) {
  const browser = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return browser ? <Chat userId={userId} firstName={firstName} /> : null;
}
const subscribeNothing = () => () => undefined;
function kept(userId: string): { open: boolean; conversation: Conversation } {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey(userId)) ?? 'null') as { open: boolean; conversation: Conversation } | null;
    // A question still thinking when the page reloaded was cut off with it.
    // An older copy (slice 2) named only a ticket: read as the same ticket.
    const asSubject = (ticket?: { id: string; number: string } | null): Subject | null => ticket ? { kind: 'TICKET', ...ticket } : null;
    if (saved?.conversation) return { open: !!saved.open, conversation: { subject: saved.conversation.subject ?? asSubject(saved.conversation.ticket), reading: saved.conversation.reading !== false,
      // Section 81: one that had begun to show keeps what showed, as Stop does.
      turns: saved.conversation.turns.map(turn => ({ ...turn, readSubject: turn.readSubject !== undefined ? turn.readSubject : asSubject(turn.readTicket),
        ...(turn.status === 'thinking' ? turn.partial ? { status: 'partial' as const, answer: turn.partial, partial: undefined } : { status: 'stopped' as const, message: FAILED.STOPPED } : {}) })) } };
  } catch { /* a broken or missing copy starts afresh */ }
  return { open: false, conversation: empty() };
}

function Chat({ userId, firstName }: { userId: string; firstName: string }) {
  const pathname = usePathname(), search = useSearchParams();
  const pageTicketId = pathname.match(TICKET_PAGE)?.[1] ?? null;
  // Slice 4: a setup or removal checklist, or IT tasks › Help.
  const pageSetupId = pathname.match(SETUP_PAGE)?.[1] ?? null, pageRemovalId = pathname.match(REMOVAL_PAGE)?.[1] ?? null;
  const pageHelpList = pathname === '/it/tasks' && (search.get('view') === 'help' || search.get('only') === 'help');
  const pageQuery = pageTicketId ? `?ticketId=${pageTicketId}` : pageSetupId ? `?setupId=${pageSetupId}` : pageRemovalId ? `?removalId=${pageRemovalId}` : pageHelpList ? '?helpList=1' : '';
  // The step IT picked on this checklist page (none: the one it opens on).
  const [picked, setPicked] = useState<{ page: string; key: string } | null>(null);
  const [open, setOpen] = useState(() => kept(userId).open), opener = useRef<HTMLButtonElement>(null);
  const [conversation, setConversation] = useState<Conversation>(() => kept(userId).conversation);
  const [state, setState] = useState<PanelState | null>(null);
  const [problem, setProblem] = useState('');
  const [question, setQuestion] = useState('');
  const stop = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  // Slice 3: the ticket's screenshots ticked and the picture pasted, for the next question only.
  const [ticked, setTicked] = useState<string[]>([]);
  const [pasted, setPasted] = useState<Pasted | null>(null);
  const [pictureProblem, setPictureProblem] = useState('');
  const [preparing, setPreparing] = useState(false);
  // Ticks belong to the ticket on the page: another page starts with none (set while rendering, not in an effect).
  const [tickedFor, setTickedFor] = useState(pageTicketId);
  if (tickedFor !== pageTicketId) { setTickedFor(pageTicketId); setTicked([]); }
  // The preview's object URL goes with the chat (sign-out unmounts it).
  const heldUrl = useRef<string | null>(null);
  useEffect(() => { heldUrl.current = pasted?.url ?? null; }, [pasted]);
  useEffect(() => () => { if (heldUrl.current) URL.revokeObjectURL(heldUrl.current); }, []);

  // The conversation outlives page changes and reloads in this tab, never the tab itself.
  useEffect(() => {
    try { sessionStorage.setItem(storageKey(userId), JSON.stringify({ open, conversation })); } catch { /* storage full or off: the chat still works */ }
  }, [open, conversation, userId]);
  // An answer for a page IT already left is dropped: moving fast between checklists never shows the wrong one.
  const currentQuery = useRef(pageQuery);
  useEffect(() => { currentQuery.current = pageQuery; }, [pageQuery]);
  const load = useCallback(() => readApi<PanelState>(`co-driver${pageQuery}`)
    .then(next => { if (currentQuery.current !== pageQuery) return; setState(next); setProblem(''); }, error => { if (currentQuery.current === pageQuery) setProblem(errorMessage(error, 'Co-driver couldn’t open. Try again.')); }), [pageQuery]);
  // Read when the chat opens and when the page changes under it; nothing goes to Claude until a question.
  useEffect(() => { if (open) void load(); }, [open, load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [conversation.turns.length, open]);

  // A fresh conversation reads the page it is on; one under way stays with the page it began on.
  const pageTicket = state?.ticket && state.ticket.id === pageTicketId ? state.ticket : null;
  const pageStep = state?.step && (state.step.id === pageSetupId || state.step.id === pageRemovalId) ? state.step : null;
  const stepKey = pageStep ? (picked?.page === pageStep.id && pageStep.steps.some(item => item.key === picked.key) ? picked.key : focusStep(pageStep)) : null;
  const stepRow = pageStep?.steps.find(item => item.key === stepKey);
  // A conversation under way on this checklist stays with its step, whatever the statuses do meanwhile.
  const ongoing = conversation.turns.length && conversation.subject && conversation.subject.kind !== 'TICKET' && conversation.subject.kind !== 'HELP_LIST' && conversation.subject.id === pageStep?.id ? conversation.subject : null;
  const pageSubject: Subject | null = pageTicket ? { kind: 'TICKET', id: pageTicket.id, number: pageTicket.number }
    : pageStep && ongoing ? { ...ongoing, status: pageStep.steps.find(item => item.key === ongoing.key)?.status ?? ongoing.status }
    : pageStep && stepRow ? { kind: pageStep.kind, id: pageStep.id, key: stepRow.key, label: stepRow.label, status: stepRow.status, restore: !!stepRow.restore, choice: pageStep.emailAction ?? null }
    : pageHelpList && state?.helpList ? { kind: 'HELP_LIST' } : null;
  const subject = conversation.turns.length ? conversation.subject : pageSubject;
  const answered = conversation.turns.filter(turn => turn.status === 'answered');
  const thinking = conversation.turns.some(turn => turn.status === 'thinking');
  const full = answered.length >= (state?.perConversation ?? 10);
  const dailyUsed = !!state && state.usedToday >= state.daily;
  const boxOff = !state || !state.connected || state.monthFull || full || dailyUsed || thinking;
  const otherPage = pageSubject && conversation.turns.length && !sameSubject(conversation.subject, pageSubject) ? pageSubject : null;
  const reading = conversation.reading && subject ? subject : null;

  const shots = state?.images && reading?.kind === 'TICKET' && pageTicket?.id === reading.id ? pageTicket.screenshots ?? [] : [];
  const sending = shots.filter(shot => shot.offered && ticked.includes(shot.id));
  // A picture held when Screenshots was turned off meanwhile is neither shown nor sent.
  // Nor on the Help list, where no picture goes with patterns (it waits for another page).
  const held = state?.images && subject?.kind !== 'HELP_LIST' ? pasted : null;
  function dropPasted() { setPasted(current => { if (current) URL.revokeObjectURL(current.url); return null; }); }
  async function addPicture(file: Blob | null | undefined) {
    setPictureProblem('');
    if (!file) return;
    if (!state?.images) { setPictureProblem(PICTURE_REFUSED); return; }
    setPreparing(true);
    try { const next = await reencodePicture(file); dropPasted(); setPasted(next); }
    catch (error) { setPictureProblem(error instanceof Error ? error.message : PICTURE_REFUSED); }
    finally { setPreparing(false); }
  }
  /** Section 81 slice 5: Draft a reply from this answer, into the ticket's reply box (one more question; never sent by itself). */
  async function reply(turn: Turn) {
    if (turn.readSubject?.kind !== 'TICKET' || !turn.answer) return;
    const ticketId = turn.readSubject.id, answer = answerText(turn.answer, turn.checkWho);
    update(turn.key, { replied: null, replyProblem: '' });
    try {
      const result = await draftReply(ticketId, answer);
      const placed = offerReplyDraft({ ticketId, draft: result.draft, language: result.language, group: result.group, answer, chosen: false });
      update(turn.key, { replied: { language: result.language, group: result.group, placed } });
      // On a phone the panel covers the ticket: close it, so the Answer box (now focused) is in view.
      if (placed && window.matchMedia('(max-width: 639px)').matches) setOpen(false);
      setState(current => current && { ...current, usedToday: result.usedToday });
    } catch (failure) { update(turn.key, { replyProblem: errorMessage(failure, 'Co-driver couldn’t draft a reply. Try again, or write it yourself.') }); }
  }
  function update(key: string, change: Partial<Turn>) { setConversation(current => ({ ...current, turns: current.turns.map(turn => turn.key === key ? { ...turn, ...change } : turn) })); }
  function startOver() {
    stop.current?.abort();
    setConversation(empty()); setQuestion(''); setTicked([]); dropPasted(); setPictureProblem('');
    requestAnimationFrame(() => box.current?.focus());
  }
  /** Section 81 slice 3: `again` asks the same question at Careful, reading the page that answer read (never new pictures). */
  async function ask(words: string, again?: { subject: Subject | null; before: string; pictures?: number }) {
    const text = words.trim();
    if (!text || boxOff || preparing) return;
    const read = again ? again.subject : reading;
    const key = crypto.randomUUID();
    // Asked again: the conversation as it was before that answer, so Claude answers afresh rather than from its first try.
    const upTo = again ? answered.findIndex(turn => turn.key === again.before) : -1;
    const history = (upTo >= 0 ? answered.slice(0, upTo) : answered).map(turn => ({ question: turn.question, answer: answerText(turn.answer!, turn.checkWho, turn.patterns) }));
    // The pictures go with this question only: ticks are cleared and the pasted one let go as it is sent (back if it is refused).
    const screenshots = again ? [] : sending.map(shot => shot.id), sentPicture = again || read?.kind === 'HELP_LIST' ? null : held, picture = sentPicture?.data;
    const pictures = screenshots.length + (picture ? 1 : 0);
    if (!again) { setTicked([]); if (sentPicture) setPasted(null); setPictureProblem(''); }
    let keepPicture = false;
    // The first question fixes which page this conversation is about.
    setConversation(current => ({ ...current, subject: current.turns.length ? current.subject : subject, turns: [...current.turns, { key, question: text, status: 'thinking', readSubject: read, pictures, ...(again ? { again: true, ...(again.pictures ? { againWithoutPictures: true } : {}) } : {}) }] }));
    const page = !read ? {} : read.kind === 'TICKET' ? { ticketId: read.id } : read.kind === 'HELP_LIST' ? { helpList: true }
      : { [read.kind === 'SETUP' ? 'setupId' : 'removalId']: read.id, stepKey: read.key };
    if (!again) setQuestion('');
    const controller = new AbortController(); stop.current = controller;
    // Section 81 slice 1: while the API can stream, the answer fills in as it is written (patterns come whole).
    const seen: { answer: Answer | null } = { answer: null };
    try {
      const body = { question: text, ...page, history, ...(screenshots.length ? { screenshots } : {}), ...(picture ? { pasted: picture } : {}), ...(again ? { again: true } : {}) };
      const result = state?.can?.stream ? await mutateLines<AskResult>('co-driver/ask', { ...body, stream: true }, { signal: controller.signal, onLine: line => {
        if (line.type === 'start' && typeof line.useId === 'string') update(key, { useId: line.useId, sent: typeof line.sent === 'string' ? line.sent : undefined, read: Array.isArray(line.read) ? line.read as string[] : undefined });
        if (line.type === 'part' && line.answer && typeof line.answer === 'object') { seen.answer = line.answer as Answer; update(key, { partial: seen.answer, checkWho: line.checkWho === true }); }
      } }) : await mutate<AskResult>('co-driver/ask', 'POST', body, { signal: controller.signal });
      setState(current => current && { ...current, usedToday: result.usedToday, daily: result.daily });
      // A step ticked while it was being written keeps its tick only if the finished step is the same words.
      if (result.outcome === 'ANSWERED' && result.answer) { const final = result.answer; setConversation(current => ({ ...current, turns: current.turns.map(turn => turn.key !== key ? turn : { ...turn,
        ticks: (turn.ticks ?? []).filter(i => turn.partial?.steps[i] === final.steps[i]) }) })); }
      if (result.outcome === 'ANSWERED' && result.answer) update(key, { status: 'answered', useId: result.useId, answer: result.answer, partial: undefined, patterns: result.patterns, similar: result.similar ?? [], checkWho: !!result.checkWho, changed: !!result.changed, sent: result.sent, read: result.read, cost: result.cost, useful: null });
      else update(key, { status: 'failed', partial: undefined, sent: result.sent, read: result.read, message: FAILED[result.outcome] ?? FAILED.ERROR });
      // The chip follows the ticket (closed meanwhile), and the limits follow the month.
      void load();
    } catch (error) {
      // Today's count and the ticket's chip as they are now, whether or not Claude had answered.
      // Stopped after some of it showed: what showed stays, marked unfinished (it counted as a question).
      if (controller.signal.aborted) { update(key, seen.answer ? { status: 'partial', answer: seen.answer, partial: undefined } : { status: 'stopped', partial: undefined, message: FAILED.STOPPED }); void load(); return; }
      // Cut off mid-stream by a lost connection or a failure after a part showed: what showed stays, unfinished (the API counted it).
      if (seen.answer) { update(key, { status: 'partial', answer: seen.answer, partial: undefined, message: 'The connection dropped: this answer isn’t finished. It counts as a question.' }); void load(); return; }
      // A picture refused before sending: the question goes back in the box with its pictures, and the reason shows above it.
      if (error instanceof ApiError && error.status === 400 && pictures && PICTURE_WORDS.test(errorMessage(error))) {
        setConversation(current => ({ ...current, turns: current.turns.filter(turn => turn.key !== key) }));
        setQuestion(text); setTicked(screenshots); setPasted(sentPicture); setPictureProblem(errorMessage(error)); keepPicture = true;
        // Screenshots may have been turned off meanwhile: the picture button and preview follow the switch at once.
        void load();
        return;
      }
      // A question refused before sending keeps no copy in the chat (or this tab's storage): it may hold a password.
      update(key, { status: 'refused', question: error instanceof ApiError && error.status === 400 ? '(Not kept: refused before sending.)' : text, message: errorMessage(error) });
      // A limit or an off switch shows on the box too.
      if (error instanceof ApiError && (error.kind === 'conflict' || error.kind === 'unavailable')) void load();
    } finally {
      if (stop.current === controller) stop.current = null;
      if (sentPicture && !keepPicture) URL.revokeObjectURL(sentPicture.url);
    }
  }
  // Back to the button it was opened with; over an IT task's window, Esc closes this first.
  /** A ticket's link followed on a phone, where the chat fills the screen: the chat closes so the ticket is seen. A question answered Cancel stops the click first. */
  function followed(event: React.MouseEvent) { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && window.matchMedia('(max-width: 639px)').matches) setOpen(false); }
  function close() { setOpen(false); requestAnimationFrame(() => opener.current?.focus()); }
  useCloseBeforeWindow(open, close);
  function submit(event: FormEvent) { event.preventDefault(); void ask(question); }
  function keys(event: KeyboardEvent<HTMLTextAreaElement>) { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void ask(question); } }

  if (!open) return <button ref={opener} type="button" data-chat-button onClick={() => setOpen(true)} aria-label={pageTicketId ? 'Co-driver, about this ticket' : pageSetupId || pageRemovalId ? 'Co-driver, about this checklist' : 'Co-driver'}
    className="fixed bottom-6 right-6 z-40 inline-flex size-14 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground shadow-lg hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:h-12 sm:w-auto sm:pl-3.5 sm:pr-4.5">
    <CoDriverIcon className="size-6 sm:size-5" /><span className="hidden sm:inline">Co-driver</span>
    {conversation.turns.length > 0 && <span className="hidden font-normal opacity-85 sm:inline">· {conversation.subject ? subjectName(conversation.subject) : 'open'}</span>}
  </button>;

  const placeholder = !reading ? 'Ask anything IT…' : reading.kind === 'TICKET' ? `Ask about ${reading.number}, or anything IT…` : reading.kind === 'HELP_LIST' ? 'Ask about these requests…' : 'Ask about this step, or anything IT…';
  const canPicture = !!state?.images && reading?.kind !== 'HELP_LIST';
  const chip = !reading ? '' : reading.kind === 'TICKET' ? `Reading ${reading.number}${pageTicket?.id === reading.id && pageTicket.about ? ` · ${pageTicket.about}` : ''}${pageTicket?.id === reading.id && pageTicket.closed ? ' · Closed' : ''}`
    : reading.kind === 'HELP_LIST' ? 'Reading the Help list · last 7 days'
    // The step's status as it is now on this page, and Closed once the checklist is finished.
    : (() => { const now = pageStep?.id === reading.id ? pageStep : null, status = now?.steps.find(item => item.key === reading.key)?.status ?? reading.status;
      return `Reading ${subjectName(reading)}${status ? ` (${STATUS_WORDS[status] ?? status})` : ''}${now?.closed ? ' · Closed' : ''}`; })();
  const chipNote = !reading ? '' : reading.kind === 'TICKET' ? 'Its messages and notes masked, with the names the workspace knows hidden; account states (Google 2-step and last sign-in, no addresses); checked guides; similar closed tickets. Never a message hidden as a password. A name the workspace doesn’t know can still be in a message or note.'
    : reading.kind === 'HELP_LIST' ? `Up to 60 requests${state?.helpList ? ` (${state.helpList.requests} now)` : ''} as Ticket 1, 2…: what each is about, the kind of group, the time and the first line, masked, with the names the workspace knows hidden. A name the workspace doesn’t know can still be in a first line.`
    : 'The step, the manager’s choice, your notes on it (masked, with the names the workspace knows hidden), the checked guide and other open IT tasks as kinds only. The workspace never adds the person’s name; a name it doesn’t know can still be in your notes.';
  return <section aria-label="Co-driver" data-chat-open className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-card text-card-foreground sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[calc(100dvh-10rem)] sm:max-h-205 sm:w-110 sm:rounded-2xl sm:border sm:border-border sm:shadow-xl">
    <header className="flex items-center gap-2.5 border-b border-border py-3 pl-4 pr-2">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><CoDriverIcon className="size-5" /></span>
      <div className="min-w-0 flex-1"><h2 className="text-sm font-semibold">Co-driver</h2><p className="text-xs text-muted-foreground">Claude · suggests, you decide</p></div>
      <Button variant="ghost" size="icon" aria-label="New conversation" title="New conversation" onClick={startOver}><RotateCcw aria-hidden="true" className="size-4" /></Button>
      <Button variant="ghost" size="icon" aria-label="Close (the conversation stays until New conversation)" title="Close" onClick={close}><span className="sm:hidden"><X aria-hidden="true" className="size-4" /></span><ChevronDown aria-hidden="true" className="hidden size-4 sm:block" /></Button>
    </header>

    {reading && <div className="grid gap-1.5 border-b border-border bg-muted px-4 py-2.5">
      <div><span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-card py-1 pl-2.5 pr-1 text-sm font-medium">
        <Eye aria-hidden="true" className="size-3.5 shrink-0" /><span className="truncate">{chip}</span>
        <button type="button" aria-label="Don’t read this page" title="Don’t read this page" onClick={() => setConversation(current => ({ ...current, reading: false }))} className="grid size-6 place-items-center rounded-full hover:bg-accent"><X aria-hidden="true" className="size-3.5" /></button>
      </span></div>
      <p className="text-xs text-muted-foreground">{chipNote}</p>
      {pageStep && !conversation.turns.length && (reading?.kind === 'SETUP' || reading?.kind === 'REMOVAL') && <label className="flex items-center gap-2 text-xs font-medium">Step
        <select value={stepKey ?? ''} disabled={boxOff} onChange={event => setPicked({ page: pageStep.id, key: event.target.value })} className="h-8 min-w-0 flex-1 rounded-md border border-input bg-card px-2 text-sm">
          {pageStep.steps.map(item => <option key={item.key} value={item.key}>{item.label} ({STATUS_WORDS[item.status] ?? item.status})</option>)}
        </select></label>}
      {shots.length > 0 && <fieldset className="grid max-h-40 gap-1.5 overflow-y-auto pt-1">
        <legend className="mb-1 text-xs font-medium">Screenshots on {subjectName(reading)}: tick one to read it with your next question only</legend>
        {shots.map(shot => <div key={shot.id} className="flex items-start gap-2.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-md border border-border bg-card text-muted-foreground">{shot.offered ? <ImageIcon aria-hidden="true" className="size-4" /> : <EyeOff aria-hidden="true" className="size-4" />}</span>
          <Checkbox label={`Screenshot · ${easternTime(shot.at)}`} disabled={!shot.offered || boxOff || (!ticked.includes(shot.id) && sending.length >= TICKED_MAX)} checked={shot.offered && ticked.includes(shot.id)}
            onChange={event => { const on = event.target.checked; setTicked(current => on ? [...current, shot.id] : current.filter(id => id !== shot.id)); }}
            description={!shot.offered ? (shot.why === 'HIDDEN' ? 'Not offered: next to a message hidden as a password' : 'Not offered: too large to fetch from Telegram') : ticked.includes(shot.id) ? 'Ticked: read with your next question only' : `Up to ${TICKED_MAX} at a time`} />
        </div>)}
      </fieldset>}
    </div>}
    {!reading && subject && <p className="border-b border-border bg-muted px-4 py-2 text-xs text-muted-foreground">Not reading {subjectName(subject)}: only your words (masked){state?.images ? ', the checked IT guides and what you paste are' : ' and the checked IT guides are'} read.</p>}

    <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3.5" aria-live="polite">
      {problem && <Notice badge="Couldn’t open" tone="warning" text={problem} />}
      {state && !state.connected && <Notice badge="Not connected" tone="neutral" text="Claude isn’t connected, so Co-driver can’t answer. Everything else works as before."
        action={state.canSettings ? <Button asChild variant="ghost" size="sm"><Link href="/settings/claude"><Settings aria-hidden="true" className="size-4" />Open Settings</Link></Button> : undefined} />}
      {otherPage && <Notice badge={otherPage.kind === 'TICKET' ? 'Another ticket' : 'Another page'} tone="info" text={`You opened ${subjectName(otherPage)}. This conversation is about ${conversation.subject ? subjectName(conversation.subject) : 'no page'}. Start a new one to read ${subjectName(otherPage)}.`}
        action={<Button variant="outline" size="sm" onClick={startOver}><ArrowRight aria-hidden="true" className="size-4" />Ask about {subjectName(otherPage)}</Button>} />}
      {!conversation.turns.length && <div className="grid gap-2.5 rounded-2xl rounded-bl-sm border border-primary/20 bg-primary/5 p-3">
        <p className="text-sm">Hi {firstName}, I’m your Co-driver. Ask me {reading ? `about ${reading.kind === 'TICKET' ? reading.number : reading.kind === 'HELP_LIST' ? 'this week’s requests' : 'this step'}, or ` : ''}anything IT. I suggest; you keep the wheel.</p>
        {reading && <div className="flex flex-wrap gap-1.5">{SUGGESTIONS[reading.kind].map(item => <Button key={item} variant="outline" size="sm" className="rounded-full" disabled={boxOff} onClick={() => void ask(item)}>{item}</Button>)}</div>}
      </div>}
      {conversation.turns.map(turn => <TurnView key={turn.key} turn={turn} onFollow={followed} subject={turn.readSubject ?? null} onStop={() => stop.current?.abort()} onRetry={() => void ask(turn.question)} onAgain={state?.can?.careful && !turn.again && !turn.patterns ? () => void ask(turn.question, { subject: turn.readSubject ?? null, before: turn.key, pictures: turn.pictures }) : undefined} canRetry={!boxOff}
        onReply={state?.can?.drafts && turn.readSubject?.kind === 'TICKET' && pageTicket?.id === turn.readSubject.id && !!pageTicket.replyable && !turn.patterns ? () => void reply(turn) : undefined}
        reasons={!!state?.can?.reasons} onTicks={ticks => update(turn.key, { ticks })} showCost={!!state?.canSettings} guide={state?.can?.guides ? guideTarget(turn.readSubject ?? null, pageTicket) : null}
        onUseful={(useful, more = {}) => {
          // Not useful may say why (one tap) and add a note: each sent at once, never to Claude. Useful clears them.
          const before = { useful: turn.useful ?? null, reason: turn.reason ?? null, note: turn.note ?? null };
          // An emptied note is sent as empty (the API removes it) and held here as none.
          update(turn.key, { useful, ...(useful ? { reason: null, note: null } : { ...more, ...(more.note === '' ? { note: null } : {}) }) });
          void mutate(`co-driver/uses/${turn.useId}/useful`, 'POST', { useful, ...(useful ? {} : more) }).catch(() => update(turn.key, before));
        }} />)}
      {full && <Notice badge="Conversation is full" tone="neutral" text={`That was the ${state?.perConversation ?? 10}th question here. Start a new conversation to ask more.`}
        action={<Button variant="outline" size="sm" onClick={startOver}><RotateCcw aria-hidden="true" className="size-4" />New conversation</Button>} />}
      <div ref={end} />
    </div>

    <form onSubmit={submit} className="grid gap-1.5 border-t border-border px-3 pb-3 pt-2.5">
      {pictureProblem && <p role="alert" className="rounded-md bg-warning/15 px-2.5 py-1.5 text-xs"><span className="font-semibold">Picture refused. </span>{pictureProblem}</p>}
      {preparing && <p role="status" className="text-xs text-muted-foreground">Preparing the picture…</p>}
      {(held || sending.length > 0) && <div className="flex items-center gap-2 rounded-md bg-muted px-2 py-1.5 text-xs">
        {held && <span className="relative shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local blob preview, never a remote image */}
          <img src={held.url} alt="The pasted picture" className="size-10 rounded border border-border object-cover" />
          <button type="button" aria-label="Remove the pasted picture" title="Remove" onClick={dropPasted} className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full border border-border bg-card hover:bg-accent"><X aria-hidden="true" className="size-3" /></button>
        </span>}
        <span className="text-muted-foreground">{capitalise([sending.length ? `${sending.length} screenshot${sending.length === 1 ? '' : 's'} ticked` : '', held ? `a pasted picture (${held.kb} KB, not kept)` : ''].filter(Boolean).join(' and '))} {sending.length + (held ? 1 : 0) === 1 ? 'goes' : 'go'} with your next question. Masking can’t hide what a picture shows.</span>
      </div>}
      <div className={cn('flex items-end gap-1.5 rounded-xl border border-input bg-background py-2 pl-3 pr-2', boxOff && 'opacity-60')}>
        <label htmlFor="co-driver-question" className="sr-only">Your question</label>
        <textarea ref={box} id="co-driver-question" rows={2} maxLength={2000} value={question} disabled={boxOff} placeholder={placeholder} onChange={event => setQuestion(event.target.value)} onKeyDown={keys}
          onPaste={event => {
            // Text copied from a sheet or a page often carries a picture of itself too: then the text pastes as usual.
            const file = canPicture && !event.clipboardData.getData('text/plain') ? [...event.clipboardData.files].find(item => item.type.startsWith('image/')) : undefined;
            if (file) { event.preventDefault(); void addPicture(file); }
          }}
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed" />
        {canPicture && <>
          <input ref={picker} type="file" accept="image/jpeg,image/png" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={event => { void addPicture(event.target.files?.[0]); event.target.value = ''; }} />
          <Button type="button" variant="ghost" size="icon" aria-label="Paste or add a screenshot" title="Paste (Ctrl V) or add a screenshot" disabled={boxOff} onClick={() => picker.current?.click()}><ImageIcon aria-hidden="true" className="size-4" /></Button>
        </>}
        <Button type="submit" size="icon" aria-label="Ask" disabled={boxOff || preparing || !question.trim()}><Send aria-hidden="true" className="size-4" /></Button>
      </div>
      <p className="text-xs text-muted-foreground">{state?.monthFull ? 'The box stays off until the limit is raised or the month turns.'
        : dailyUsed ? `You’ve asked today’s ${state?.daily}.${state?.can?.careful ? ' Asking again more carefully counts as a question too.' : ''} It resets at midnight US Eastern.`
        : `${reading?.kind === 'HELP_LIST' ? 'Claude answers with ticket numbers; the chat links the real tickets, so it can’t invent one' : state?.images && !reading ? 'Paste a screenshot with Ctrl V or the picture button: read for that question only, never kept' : 'Masked before sending · never type passwords'}${state ? ` · ${state.usedToday} of ${state.daily} today` : ''}`}</p>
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

/** The ticket's kind (only while its page is open, where the kind is known) or the checklist step the answer was about. */
function guideTarget(subject: Subject | null, pageTicket: PanelTicket | null): GuideTarget | null {
  if (subject?.kind === 'TICKET') return pageTicket?.id === subject.id && pageTicket.kind ? { checklist: 'HELP', stepKey: pageTicket.kind, name: pageTicket.about ?? 'this kind of request' } : null;
  // A restore step brings an old account back: its answer is never kept as the new-account guide.
  if (subject?.kind === 'SETUP' || subject?.kind === 'REMOVAL') return subject.restore ? null : { checklist: subject.kind, stepKey: subject.key, name: `${subject.label} · ${subject.kind === 'SETUP' ? 'Setup' : 'Removal'}`, choice: subject.choice };
  return null;
}

function TurnView({ turn, subject, onFollow, onStop, onRetry, onAgain, onReply, canRetry, onUseful, reasons, onTicks, showCost, guide }: { turn: Turn; subject: Subject | null; onFollow: (event: React.MouseEvent) => void; onStop: () => void; onRetry: () => void; onAgain?: () => void; onReply?: () => void; canRetry: boolean; showCost: boolean; guide: GuideTarget | null;
  onUseful: (useful: boolean, more?: { reason?: string; note?: string }) => void; reasons: boolean; onTicks: (ticks: number[]) => void }) {
  const pathname = usePathname();
  const [what, setWhat] = useState(false), [saving, setSaving] = useState(false), [guiding, setGuiding] = useState(false);
  const shown = turn.status === 'answered' || turn.status === 'partial' ? turn.answer : turn.status === 'thinking' ? turn.partial : undefined;
  return <>
    <p className="max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary/15 px-3 py-2 text-sm">{turn.question}
      {turn.again && <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><RotateCcw aria-hidden="true" className="size-3.5" />Asked again, more carefully{turn.againWithoutPictures ? ' · screenshots not sent again' : ''}</span>}
      {!!turn.pictures && <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><ImageIcon aria-hidden="true" className="size-3.5" />{turn.pictures === 1 ? '1 screenshot' : `${turn.pictures} screenshots`}, not kept</span>}</p>
    {turn.status === 'thinking' && !turn.partial && <div className="grid gap-2 rounded-2xl rounded-bl-sm border border-border bg-card p-3" role="status">
      <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">Co-driver</span><Badge label="Thinking" tone="info" /></div>
      <div className="h-3 w-4/5 animate-pulse rounded bg-muted" /><div className="h-3 w-3/5 animate-pulse rounded bg-muted" />
      <p className="text-xs text-muted-foreground">Up to a minute. Stop gives the use back only if Claude hasn’t answered yet.</p>
      <div><Button variant="ghost" size="sm" onClick={onStop}><Square aria-hidden="true" className="size-3.5" />Stop</Button></div>
    </div>}
    {(turn.status === 'failed' || turn.status === 'refused' || turn.status === 'stopped') && <div className="grid gap-2 rounded-2xl rounded-bl-sm border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">Co-driver</span><Badge label={turn.status === 'stopped' ? 'Stopped' : turn.status === 'failed' ? 'Couldn’t answer' : 'Not sent'} tone={turn.status === 'stopped' ? 'neutral' : 'warning'} /></div>
      <p className="text-sm">{turn.message}</p>
      {turn.status === 'failed' && <div className="flex flex-wrap gap-1">
        <Button variant="outline" size="sm" disabled={!canRetry} onClick={onRetry}><RotateCcw aria-hidden="true" className="size-4" />Ask again</Button>
        {turn.sent && <Button variant="ghost" size="sm" onClick={() => setWhat(true)}><Eye aria-hidden="true" className="size-4" />What Claude read</Button>}
      </div>}
    </div>}
    {shown && <div className="grid gap-2.5 rounded-2xl rounded-bl-sm border border-primary/20 bg-primary/5 p-3 text-sm">
      {turn.status === 'answered' && turn.changed && <p className="rounded-md bg-info/10 px-2.5 py-1.5 text-xs">{subject?.kind === 'TICKET' ? 'The ticket' : 'The checklist'} changed since you asked. Ask again to include it.</p>}
      {shown.answer && <p className="whitespace-pre-wrap">{shown.answer}</p>}
      {turn.status === 'answered' && !!turn.patterns?.length && <div className="grid gap-2">{turn.patterns.map((pattern, i) => <div key={i} className="grid gap-1.5 rounded-md border border-border bg-card p-2.5">
        <div className="flex items-start justify-between gap-2"><span className="font-semibold">{pattern.title}</span><Badge label={pattern.sure === 'LIKELY' ? 'Likely' : 'Possible'} tone={pattern.sure === 'LIKELY' ? 'warning' : 'neutral'} /></div>
        <p>{pattern.text}</p>
        <div className="flex flex-wrap gap-1">{pattern.tickets.flatMap(item => item ? [item] : []).map(item => <Button key={item.id} asChild variant="outline" size="sm"><Link href={`/it/tasks/help/${item.id}`} scroll={taskScroll(`/it/tasks/help/${item.id}`, pathname)} onClick={onFollow}>{item.number}</Link></Button>)}</div>
      </div>)}</div>}
      {shown.causes.length > 0 && <Section title="What might be wrong">
        <ul className="grid gap-1.5">{shown.causes.map((cause, i) => <li key={i} className="flex items-start justify-between gap-2"><span>{cause.text}</span><Badge label={SURE[cause.sure].label} tone={SURE[cause.sure].tone} /></li>)}</ul>
      </Section>}
      {shown.steps.length > 0 && <Steps steps={shown.steps} checkWho={!!turn.checkWho} ticks={turn.ticks ?? []} onTicks={onTicks} />}
      {shown.look.length > 0 && <Section title="Where to look"><ul className="grid list-disc gap-1 pl-5">{shown.look.map((where, i) => <li key={i}>{where}</li>)}</ul></Section>}
      {turn.status === 'answered' && !!turn.similar?.length && <Section title="Similar tickets IT closed">
        <div className="grid gap-1.5">{turn.similar.map(row => <Link key={row.id} href={`/it/tasks/help/${row.id}`} scroll={taskScroll(`/it/tasks/help/${row.id}`, pathname)} onClick={onFollow} className="grid gap-0.5 rounded-md border border-border bg-card px-2.5 py-1.5 hover:bg-accent">
          <span className="font-semibold">{row.number} · {new Date(row.closedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })}</span>
          <span className="text-muted-foreground">{row.first ? `“${row.first}” · ` : ''}{row.closed}</span>
        </Link>)}</div>
      </Section>}
      {turn.status === 'thinking' && <div className="grid gap-2">
        <div className="h-3 w-4/5 animate-pulse rounded bg-muted" aria-hidden="true" />
        <p role="status" className="text-xs text-muted-foreground">Writing…</p>
        <div><Button variant="ghost" size="sm" onClick={onStop}><Square aria-hidden="true" className="size-3.5" />Stop</Button></div>
      </div>}
      {turn.status === 'partial' && <div className="grid gap-2"><p className="flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-sm font-medium"><X aria-hidden="true" className="size-3.5" />{turn.message ?? 'Stopped: this answer isn’t finished. It counts as a question.'}</p>
        <div><Button variant="outline" size="sm" disabled={!canRetry} onClick={onRetry}><RotateCcw aria-hidden="true" className="size-4" />Ask again</Button></div></div>}
      {/* The cost of an answer is for administrators only (the user's decision of Dec 17, as for claims). */}
      {turn.status !== 'thinking' && <p className="text-xs text-muted-foreground">Read {turn.read?.join(', ') ?? 'your question'}{showCost && turn.cost ? ` · $${turn.cost.toFixed(3)}` : ''}</p>}
      {turn.status !== 'thinking' && <div className="-mx-1.5 -mb-1 flex flex-wrap items-center gap-0.5">
        {turn.status === 'answered' && subject && subject.kind !== 'HELP_LIST' && <Button variant="ghost" size="sm" onClick={() => setSaving(true)}><FilePenLine aria-hidden="true" className="size-4" />Save as a note on {subject.kind === 'TICKET' ? subject.number : 'the step'}</Button>}
        {turn.status === 'answered' && onReply && <Button variant="ghost" size="sm" disabled={!canRetry || turn.replied === null} onClick={onReply} title="A reply in their language, into the Answer box. Never sent by itself; it counts as one more question."><MessageCircle aria-hidden="true" className="size-4" />{turn.replied === null ? 'Drafting…' : 'Draft a reply'}</Button>}
        {turn.status === 'answered' && guide && !!turn.answer?.steps.length && <Button variant="ghost" size="sm" onClick={() => setGuiding(true)}><BookOpen aria-hidden="true" className="size-4" />Save as a guide</Button>}
        {turn.status === 'answered' && <>
          <Button variant="ghost" size="icon" aria-label="Useful" title="Useful" aria-pressed={turn.useful === true} className={cn(turn.useful === true && 'bg-accent')} onClick={() => onUseful(true)}><Check aria-hidden="true" className="size-4" /></Button>
          <Button variant="ghost" size="icon" aria-label="Not useful" title="Not useful" aria-pressed={turn.useful === false} className={cn(turn.useful === false && 'bg-accent')} onClick={() => onUseful(false)}><X aria-hidden="true" className="size-4" /></Button>
        </>}
        {turn.sent && <Button variant="ghost" size="sm" onClick={() => setWhat(true)}><Eye aria-hidden="true" className="size-4" />What Claude read</Button>}
        {turn.status === 'answered' && onAgain && <Button variant="ghost" size="sm" disabled={!canRetry} onClick={onAgain} title="The same question, thinking longer. It counts as one more question."><RotateCcw aria-hidden="true" className="size-4" />Ask again, more carefully</Button>}
      </div>}
      {turn.replied && <p role="status" className="rounded-md bg-success/10 px-2.5 py-1.5 text-xs"><span className="font-semibold">{turn.replied.placed === 'placed' ? 'Draft a reply: in the Answer box. ' : turn.replied.placed === 'offered' ? 'Draft a reply: waiting above the Answer box. ' : 'Draft a reply: open the ticket to use it. '}</span>{turn.replied.placed === 'offered' ? 'The box had your words: choose Add below or Replace there. ' : ''}Written in {REPLY_LANGUAGE[turn.replied.language as ReplyLanguage] ?? 'their language'} from this answer, their last messages and IT’s notes, masked{turn.replied.group ? ', and asked to stay general for the group' : ''}; names put back by the workspace. Never sent by itself.</p>}
      {turn.replyProblem && <p role="alert" className="rounded-md bg-warning/15 px-2.5 py-1.5 text-xs">{turn.replyProblem}</p>}
      {turn.status === 'answered' && turn.useful === false && reasons && <Reasons reason={turn.reason ?? null} note={turn.note ?? null} onReason={reason => onUseful(false, { reason })} onNote={note => onUseful(false, { note })} />}
    </div>}
    {what && <Dialog open onClose={() => setWhat(false)} title="What Claude read" description="Exactly what was sent for this answer. Not stored: it is gone when the conversation ends." size="lg" closeLabel="Close" protectChanges={false}>
      <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 font-mono text-xs">{turn.sent}</pre>
      <p className="mt-3 text-sm text-muted-foreground">No @usernames, group names, emails, phone numbers or extensions. Names and usernames the workspace knows are replaced before sending; any other written in a question, message or note can still be in it.</p>
    </Dialog>}
    {guiding && guide && turn.answer && <SaveGuide target={guide} steps={turn.answer.steps} onClose={() => setGuiding(false)} />}
    {saving && subject && subject.kind !== 'HELP_LIST' && turn.answer && turn.useId && <SaveNote subject={subject} useId={turn.useId} text={answerText(turn.answer, turn.checkWho)} onClose={() => setSaving(false)} />}
  </>;
}

/** Section 81 slice 1: each step a checkbox (how far IT got, this tab only) with Copy, and Copy steps for all of them. */
function Steps({ steps, checkWho, ticks, onTicks }: { steps: string[]; checkWho: boolean; ticks: number[]; onTicks: (ticks: number[]) => void }) {
  const toast = useToast();
  function copy(text: string, what: string) {
    const failed = () => toast({ title: 'Couldn’t copy. Select the text instead.', tone: 'danger' });
    if (!navigator.clipboard) { failed(); return; }
    void navigator.clipboard.writeText(text).then(() => toast({ title: `${what} copied` }), failed);
  }
  const done = ticks.filter(i => i < steps.length).length;
  return <div className="grid gap-1.5">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">Steps to try{done ? ` · ${done} of ${steps.length} done` : ''}</h3>
      <Button variant="ghost" size="sm" onClick={() => copy(steps.map((step, i) => `${i + 1}. ${step}`).join('\n'), 'Steps')}><Copy aria-hidden="true" className="size-4" />Copy steps</Button>
    </div>
    {checkWho && <p className="flex items-start gap-1.5 rounded-md bg-warning/15 px-2.5 py-1.5 text-sm font-medium"><ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />Check who it is first: call them on the number in their record before you unlock or reset anything.</p>}
    <ol className="grid gap-1">{steps.map((step, i) => <li key={i} className="flex items-start gap-1 rounded-md px-1 hover:bg-muted">
      <div className={cn('min-w-0 flex-1 py-1', ticks.includes(i) && 'text-muted-foreground line-through')}>
        <Checkbox label={`${i + 1}. ${step}`} checked={ticks.includes(i)} onChange={event => onTicks(event.target.checked ? [...ticks, i] : ticks.filter(n => n !== i))} />
      </div>
      <Button variant="ghost" size="icon" aria-label={`Copy step ${i + 1}`} title="Copy" onClick={() => copy(step, `Step ${i + 1}`)}><Copy aria-hidden="true" className="size-4" /></Button>
    </li>)}</ol>
  </div>;
}

/** Section 81 slice 1: why it wasn't useful, noted on one tap; a note is optional. Both kept for How Co-driver did, never sent to Claude. */
export function Reasons({ reason, note, onReason, onNote, options = NOT_USEFUL }: { reason: string | null; note: string | null; onReason: (reason: string) => void;
  /** Section 81 slice 6: Co-driver for staff keeps no note, so it passes none and the note box doesn't show. */
  onNote?: (note: string) => void;
  /** Section 81 slice 6: Co-driver for staff offers only the reasons that fit an answer from a guide (it reads no page). */
  options?: { key: string; label: string }[] }) {
  const [text, setText] = useState(note ?? ''), id = useId();
  return <div className="grid gap-2 rounded-md border border-border bg-card p-2.5">
    <p className="text-sm font-semibold">Why wasn’t it useful?</p>
    <div role="group" aria-label="Why wasn’t it useful?" className="flex flex-wrap gap-1.5">
      {options.map(item => <Button key={item.key} size="sm" variant={reason === item.key ? 'default' : 'outline'} aria-pressed={reason === item.key} onClick={() => onReason(item.key)}>
        {reason === item.key && <Check aria-hidden="true" className="size-4" />}{item.label}</Button>)}
    </div>
    {reason && <p role="status" className="text-xs text-muted-foreground">Noted for How Co-driver did. Tap another reason to change it.</p>}
    {onNote && <>
      <Textarea id={`co-driver-note-${id}`} label="Anything to add? (optional)" hint="Kept with this question, never sent to Claude. Up to 200 characters." rows={2} maxLength={200} value={text} onChange={event => setText(event.target.value)} />
      <div><Button variant="outline" size="sm" disabled={text.trim() === (note ?? '')} onClick={() => onNote(text.trim())}>{note && !text.trim() ? 'Remove the note' : note ? 'Save the note' : 'Add the note'}</Button></div>
    </>}
  </div>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="grid gap-1.5"><h3 className="text-sm font-semibold">{title}</h3>{children}</div>;
}

/** Save as a note: IT picks or edits the part to keep; it goes on the ticket as an internal note, never to Telegram. */
function SaveNote({ subject, useId, text, onClose }: { subject: Exclude<Subject, { kind: 'HELP_LIST' }>; useId: string; text: string; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [value, setValue] = useState(text);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const where = subject.kind === 'TICKET' ? subject.number : `the step ${subject.label}`;
  async function save() {
    setBusy(true); setError('');
    try {
      if (subject.kind === 'TICKET') {
        const current = await readApi<PanelState>(`co-driver?ticketId=${subject.id}`);
        if (!current.ticket) throw new ApiError('This ticket isn’t here any more.', 'request');
        await mutate('co-driver/note', 'POST', { useId, ticketId: subject.id, version: current.ticket.version, text: value });
      // Slice 4: on a step, the note goes in its setup's or removal's Activity, naming the step.
      } else await mutate('co-driver/note', 'POST', { useId, [subject.kind === 'SETUP' ? 'setupId' : 'removalId']: subject.id, stepKey: subject.key, text: value });
      toast({ title: `Saved as a note on ${where}` }); router.refresh(); onClose();
    } catch (failure) { setError(errorMessage(failure)); setBusy(false); }
  }
  return <Dialog open onClose={onClose} title={`Save as a note on ${where}`} description={subject.kind === 'TICKET' ? 'An internal note, marked as from the Co-driver and checked by you. It is never sent to Telegram.' : 'Added to this checklist’s Activity, marked as from the Co-driver and checked by you.'} busy={busy}
    actions={<Button disabled={busy || !value.trim()} onClick={() => void save()}>{busy ? 'Saving…' : 'Save note'}</Button>}>
    <Textarea id="co-driver-note" label="Note" hint="Keep only what helps: edit or cut it as needed." rows={10} maxLength={4000} value={value} onChange={event => setValue(event.target.value)} />
    {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
  </Dialog>;
}

/**
 * Section 81 slice 2: Save as a guide. The answer's steps as Claude wrote them (marks such as [the person] stay, for IT to replace)
 * become the guide for the ticket's kind of request or the step on the page: saved Not checked, marked as kept from Claude, and
 * never read by Co-driver or shown on a checklist until someone checks it. A guide with words already asks: add below, or replace.
 */
function SaveGuide({ target, steps, onClose }: { target: GuideTarget; steps: string[]; onClose: () => void }) {
  const toast = useToast();
  const [guides, setGuides] = useState<ItGuides | null>(null), [loadError, setLoadError] = useState('');
  const [choice, setChoice] = useState(target.choice ?? ''), [mode, setMode] = useState<'below' | 'replace'>('below');
  const [body, setBody] = useState(() => steps.map((step, i) => `${i + 1}. ${step}`).join('\n'));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const load = useCallback(() => readApi<ItGuides>('it/guides').then(setGuides, failure => setLoadError(errorMessage(failure, 'The IT guides couldn’t open. Try again.'))), []);
  useEffect(() => { void load(); }, [load]);
  const options = !guides ? [] : target.checklist === 'HELP' ? (guides.help ?? []).filter(item => item.stepKey === target.stepKey)
    : guides.items.filter(item => item.checklist === target.checklist && item.stepKey === target.stepKey);
  const item = options.find(option => option.choice === choice) ?? options[0];
  const existing = item?.guide?.body.trim() ?? '';
  // Added below, the new steps carry on the guide's numbering.
  const lines = existing.split('\n').length;
  const final = existing && mode === 'below' ? `${existing}\n${body.trim().split('\n').map((line, i) => line.replace(/^\d+\.\s/, `${lines + i + 1}. `)).join('\n')}` : body.trim();
  const tooLong = final.length > 4000, mark = final.match(/\[(?:name|the person|group|email|code|number)(?: \d+)?\]/i)?.[0];
  async function save() {
    if (!item) return;
    setBusy(true); setError('');
    try {
      await mutate('it/guides', 'PATCH', { checklist: item.checklist, stepKey: item.stepKey, choice: item.choice, version: item.guide?.version, body: final, fromClaude: true });
      toast({ title: 'Saved as a guide, not checked yet', description: mark ? `Replace ${mark} in IT guides before it is checked.` : 'Check it in IT guides before Co-driver reads it.' });
      onClose();
    } catch (failure) {
      // Someone changed the guide meanwhile: read it again, so the next save goes over the new words.
      if (failure instanceof ApiError && failure.kind === 'conflict') { await load(); setError('The guide changed meanwhile: check its new words, then save again.'); }
      else setError(errorMessage(failure, 'Unable to save the guide.'));
      setBusy(false);
    }
  }
  const where = target.checklist === 'HELP' ? `every ${target.name} request` : target.name;
  return <Dialog open onClose={onClose} size="lg" title={`Save as a guide: ${target.name}`} description={`From this answer, for ${where}. It reaches Co-driver${target.checklist === 'HELP' ? '' : ' and the checklist'} only once someone marks it checked in IT guides.`} busy={busy}
    actions={<Button disabled={busy || !item || !body.trim() || tooLong} onClick={() => void save()}>{busy ? 'Saving…' : 'Save, not checked'}</Button>}>
    <div className="space-y-4">
      {loadError && <p role="alert" className="text-sm text-danger">{loadError}</p>}
      {!guides && !loadError && <p role="status" className="text-sm text-muted-foreground">Opening the IT guides…</p>}
      {guides && !item && <p className="text-sm text-muted-foreground">This page has no guide to keep it in.</p>}
      {options.length > 1 && <Select id="co-driver-guide-choice" label="For the manager’s choice" value={item?.choice ?? ''} onChange={event => setChoice(event.target.value)}
        options={options.map(option => ({ value: option.choice, label: option.choiceLabel ?? 'Every one' }))} />}
      {existing && <RadioGroup name="co-driver-guide-mode" label={`The guide already has ${existing.split('\n').length === 1 ? 'a line' : `${existing.split('\n').length} lines`}`} value={mode} onChange={value => setMode(value as 'below' | 'replace')}
        options={[{ value: 'below', label: 'Add these below the guide’s words' }, { value: 'replace', label: 'Replace the guide’s words with these' }]} />}
      {item?.guide?.checked && <p className="text-sm text-muted-foreground">Its guide is checked now. Saving makes it Not checked until someone checks it again.</p>}
      <Textarea id="co-driver-guide-body" label="These steps" rows={8} maxLength={4000} value={body} onChange={event => setBody(event.target.value)}
        hint={`Edit them as IT does it. Never write passwords or codes here.${mark ? ` ${mark} stands for a name Co-driver never saw: you can save now, and replace it before the guide is checked.` : ''}`} error={tooLong ? 'With the guide’s words this is over 4,000 characters. Shorten it, or replace instead.' : undefined} />
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  </Dialog>;
}
