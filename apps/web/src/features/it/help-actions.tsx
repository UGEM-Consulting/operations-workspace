'use client';
import { useEffect, useState, type DragEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, Lock, MoreHorizontal, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { Checkbox, Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { Notice } from '@/components/ui/alert';
import { Badge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { ApiError, errorMessage, mutate, readApi } from '@/lib/client-api';
import type { HelpTicket } from '@/lib/api-schemas';
import type { ItTasks } from './types';
import { taskScroll } from './task-href';

/** Section 69 and 73: what a help request is about, and how one is closed (with what the person hears). */
export const HELP_KIND: Record<string, string> = { EMAIL: 'Email', RINGCENTRAL: 'RingCentral', LOAD_BOARD: 'Load board', DEVICE: 'Computer or phone', SIGN_IN: 'Sign-in or password', OTHER: 'Something else' };
export const ASKED_HOW: Record<string, string> = { CALL: 'Phone call', PERSON: 'In person', EMAIL: 'Email', TELEGRAM: 'Telegram message not forwarded', OTHER: 'Another way' };
/** Refused inside a dialog, which hides the request: where to look first. */
export const CHANGED = 'This request changed meanwhile, so nothing was saved. Cancel to read the latest first, or try again.';
const CLOSE_OPTIONS = [
  { value: 'FIXED', label: 'Fixed', description: 'They hear it’s done, and can reply within 3 business days if it breaks again.' },
  { value: 'NOT_IT', label: 'Not IT’s', description: 'They hear it isn’t something IT handles, and to ask their manager who can help.' },
  { value: 'MANAGER', label: 'Ask your manager', description: 'They hear new seats and accounts start with their manager.' },
  { value: 'NOTHING', label: 'Nothing for IT', description: 'A duplicate or a mistake. Nobody is messaged.' },
];

type Person = { type: 'MEMBER' | 'USER'; id: string; name: string; detail: string };
/** Section 73: someone who works here now, found by name (dispatchers, supports, updaters and staff). */
export function PersonPicker({ id, value, onChange }: { id: string; value: Person | null; onChange: (person: Person | null) => void }) {
  const [query, setQuery] = useState(''), [found, setFound] = useState<Person[]>([]), [error, setError] = useState('');
  useEffect(() => {
    if (query.trim().length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      readApi<{ people: Person[] }>(`it/help/people?q=${encodeURIComponent(query.trim())}`)
        .then(result => { if (current) { setFound(result.people); setError(''); } })
        .catch(failure => { if (current) setError(errorMessage(failure)); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [query]);
  if (value) return <div className="flex items-center justify-between gap-3 rounded-md border border-border p-3 text-sm">
    <span><span className="font-medium">{value.name}</span><span className="block text-[13px] text-muted-foreground">{value.detail}</span></span>
    <Button variant="ghost" size="sm" onClick={() => onChange(null)}>Change</Button></div>;
  const shown = query.trim().length < 2 ? [] : found;
  return <div className="space-y-2">
    <Input id={id} label="Search by name" width="full" value={query} onChange={event => setQuery(event.currentTarget.value)} hint="Dispatchers, supports, updaters and staff who work here now." />
    <Notice message={error} error />
    {shown.length > 0 && <ul className="divide-y divide-border rounded-md border border-border">{shown.map(person => <li key={`${person.type}-${person.id}`}>
      <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-2" onClick={() => onChange(person)}>
        <span className="font-medium">{person.name}</span><span className="block text-[13px] text-muted-foreground">{person.detail}</span></button></li>)}</ul>}
    {query.trim().length >= 2 && !shown.length && !error && <p className="text-[13px] text-muted-foreground">Nobody here by that name yet.</p>}
  </div>;
}

/** Section 73: a request that came by phone, in person, by email, or a message IT didn't forward. Nobody is messaged. */
export function NewHelpRequest() {
  const router = useRouter(), toast = useToast();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [person, setPerson] = useState<Person | null>(null), [typed, setTyped] = useState(false), [name, setName] = useState('');
  const [askedHow, setAskedHow] = useState('CALL'), [earlier, setEarlier] = useState(false), [askedAt, setAskedAt] = useState('');
  const [kind, setKind] = useState(''), [text, setText] = useState(''), [urgent, setUrgent] = useState(false), [fixed, setFixed] = useState(false);
  const reset = () => { setPerson(null); setTyped(false); setName(''); setAskedHow('CALL'); setEarlier(false); setAskedAt(''); setKind(''); setText(''); setUrgent(false); setFixed(false); setError(''); };
  const ready = (typed ? !!name.trim() : !!person) && !!kind && !!text.trim() && (!earlier || !!askedAt);
  async function add() {
    setBusy(true); setError('');
    try {
      const result = await mutate<{ id: string; number: string }>('it/help', 'POST', {
        ...(typed ? { name: name.trim() } : person?.type === 'MEMBER' ? { memberId: person.id } : { userId: person?.id }),
        askedHow, ...(earlier && askedAt ? { askedAt: new Date(askedAt).toISOString() } : {}), kind, text: text.trim(), urgent, fixed });
      toast({ title: `${result.number} added`, description: fixed ? 'Recorded as done.' : 'Nobody was messaged; answers on it are notes.' });
      setOpen(false); reset(); router.push(`/it/tasks/help/${result.id}`, { scroll: false });
    } catch (failure) { setError(errorMessage(failure)); } finally { setBusy(false); }
  }
  return <>
    <Button onClick={() => { reset(); setOpen(true); }}><Plus aria-hidden="true" className="size-4" />New help request</Button>
    <Dialog open={open} onClose={() => setOpen(false)} busy={busy} title="New help request" description="For a request that came another way: a call, in person, an email, or a message you didn’t forward. Nobody is messaged."
      actions={<Button disabled={!ready || busy} onClick={() => void add()}>Add request</Button>}>
      <div className="space-y-4">
        <fieldset className="space-y-2"><legend className="text-sm font-medium">Who asked</legend>
          {typed ? <Input id="help-new-name" label="Their name" width="full" value={name} maxLength={120} onChange={event => setName(event.currentTarget.value)} />
            : <PersonPicker id="help-new-person" value={person} onChange={setPerson} />}
          <Button variant="ghost" size="sm" onClick={() => { setTyped(!typed); setPerson(null); setName(''); }}>{typed ? 'Pick someone who works here' : 'Not here? Type a name'}</Button>
        </fieldset>
        <Select id="help-new-how" label="How they asked" width="full" value={askedHow} options={Object.entries(ASKED_HOW).map(([value, label]) => ({ value, label }))} onChange={event => setAskedHow(event.currentTarget.value)} />
        <Checkbox label="They asked earlier" description="Now, unless you’re logging it later." checked={earlier} onChange={event => setEarlier(event.currentTarget.checked)} />
        {earlier && <Input id="help-new-when" type="datetime-local" label="When they asked" value={askedAt} onChange={event => setAskedAt(event.currentTarget.value)} />}
        <Select id="help-new-kind" label="What it’s about" width="full" value={kind} placeholder="Choose" options={Object.entries(HELP_KIND).map(([value, label]) => ({ value, label }))} onChange={event => setKind(event.currentTarget.value)} />
        <Textarea id="help-new-text" label="What happened" rows={4} maxLength={2000} value={text} onChange={event => setText(event.currentTarget.value)} hint="Never write passwords or codes here." />
        <Checkbox label="Urgent" description="Due within 1 of IT’s hours." checked={urgent} onChange={event => setUrgent(event.currentTarget.checked)} />
        <Checkbox label="Already fixed: record it as done" checked={fixed} onChange={event => setFixed(event.currentTarget.checked)} />
        <Notice message={error} error />
      </div>
    </Dialog>
  </>;
}

/** Section 73: closing a request, with how and whether to tell them. Telling isn't offered for Nothing for IT or a quiet one. */
export function CloseDialog({ open, onClose, number, quiet, onDone }: { open: boolean; onClose: () => void; number: string; quiet: boolean; onDone: (how: string, tell: boolean) => Promise<void> }) {
  const [how, setHow] = useState('FIXED'), [tell, setTell] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const canTell = !quiet && how !== 'NOTHING';
  return <Dialog open={open} onClose={onClose} busy={busy} title={`Close ${number}`} size="sm"
    actions={<Button disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await onDone(how, canTell && tell); onClose(); } catch (failure) { setError(errorMessage(failure)); } finally { setBusy(false); } }}>Close request</Button>}>
    <div className="space-y-4">
      <RadioGroup name="help-close-how" label="How it was closed" cards options={quiet ? CLOSE_OPTIONS.map(option => ({ ...option, description: option.value === 'NOTHING' ? option.description : 'Recorded only: you’re talking to them directly.' })) : CLOSE_OPTIONS} value={how} onChange={setHow} />
      {canTell ? <Checkbox label="Tell them in Telegram" checked={tell} onChange={event => setTell(event.currentTarget.checked)} />
        : <p className="text-[13px] text-muted-foreground">{quiet ? 'Nobody is messaged: IT talks to them directly on this one.' : 'Nobody is messaged.'}</p>}
      <Notice message={error} error />
    </div>
  </Dialog>;
}
/** Section 73: Waiting asks them something (Fixed and Still broken), or for a quiet one notes what IT asked them directly. */
export function WaitDialog({ open, onClose, number, quiet, onDone }: { open: boolean; onClose: () => void; number: string; quiet: boolean; onDone: (text: string) => Promise<void> }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  return <Dialog open={open} onClose={onClose} busy={busy} title={`${number}: wait for them`}
    description={quiet ? 'You’re talking to them directly: note what you asked. It closes by itself after 3 business days with no answer; reopen it by hand.' : 'They’re asked, with Fixed and Still broken. It closes by itself after 3 business days with no answer.'}
    actions={<Button disabled={!text.trim() || busy} onClick={async () => { setBusy(true); setError(''); try { await onDone(text.trim()); setText(''); onClose(); } catch (failure) { setError(errorMessage(failure)); } finally { setBusy(false); } }}>{quiet ? 'Save and wait' : 'Send and wait for them'}</Button>}>
    <div className="space-y-3">
      <Textarea id="help-wait-text" label={quiet ? 'What you asked them' : 'Your question'} rows={4} maxLength={2000} value={text} onChange={event => setText(event.currentTarget.value)} hint="Never send passwords or codes." />
      <Notice message={error} error />
    </div>
  </Dialog>;
}

const COLUMNS = [{ key: 'TODO', label: 'To do' }, { key: 'IN_PROGRESS', label: 'In progress' }, { key: 'WAITING', label: 'Waiting' }, { key: 'DONE', label: 'Done, last 7 days' }] as const;
type Column = (typeof COLUMNS)[number]['key'];
/** Done keeps growing as work is finished: its newest cards show and the rest wait behind Show N more. */
const DONE_SHOWN = 10;
// Each card carries its link and its kind's name, worked out on the server (functions can't cross to the browser).
type Card = ItTasks['items'][number] & { href: string; label: string };
/**
 * Section 73: IT tasks as a board. Help requests move by dragging or with Move to…; checklists move with their tasks. The GM
 * reads it only. On a phone one column shows at a time.
 */
export function HelpBoard({ cards, readOnly }: { cards: Card[]; readOnly: boolean }) {
  const router = useRouter(), toast = useToast();
  const [phoneColumn, setPhoneColumn] = useState<Column>('TODO');
  const [dragging, setDragging] = useState<string | null>(null), [over, setOver] = useState<Column | null>(null);
  const [asking, setAsking] = useState<{ card: Card; to: 'WAITING' | 'DONE'; ticket: HelpTicket['ticket'] } | null>(null);
  const [error, setError] = useState('');
  const columnOf = (card: Card): Column => card.column ?? 'TODO';
  async function ticketOf(card: Card) { return (await readApi<HelpTicket>(`it/help/${card.id}`)).ticket; }
  async function move(card: Card, to: Column) {
    if (card.kind !== 'HELP' || readOnly || columnOf(card) === to) return;
    setError('');
    try {
      const ticket = await ticketOf(card);
      if (to === 'WAITING' || to === 'DONE') { setAsking({ card, to, ticket }); return; }
      // Waiting or Done back to To do or In progress: it's with IT again, due again (nobody is messaged).
      await mutate(`it/help/${card.id}/move`, 'POST', { version: ticket.version, to });
      toast({ title: columnOf(card) === 'DONE' ? `${card.team} opened again` : `${card.team} moved to ${to === 'IN_PROGRESS' ? 'In progress' : 'To do'}` });
      router.refresh();
    } catch (failure) { setError(errorMessage(failure)); }
  }
  // Where a help card may go: anywhere else while it's open; a closed one only opens again (To do or In progress).
  // A closed card opens again only when it was fixed or closed for no answer (the API's rule; the Done column is the last 7 days).
  const movesFor = (card: Card) => columnOf(card) === 'DONE' && !['FIXED', 'AUTO'].includes(card.help?.closedHow ?? '') ? []
    : COLUMNS.filter(column => column.key !== columnOf(card) && !(columnOf(card) === 'DONE' && (column.key === 'WAITING' || column.key === 'DONE')));
  function dropped(event: DragEvent, to: Column) {
    event.preventDefault(); setOver(null);
    const card = cards.find(item => `${item.kind}-${item.id}` === dragging); setDragging(null);
    if (!card) return;
    if (!movesFor(card).some(column => column.key === to)) { if (columnOf(card) !== to) setError(columnOf(card) === 'DONE' ? `${card.team} can’t open again from here: only one fixed or closed for no answer can.` : `${card.team} is closed: open it again first.`); return; }
    void move(card, to);
  }
  /** A dialog's save from the board. Changed meanwhile: the dialog takes the latest version, so trying again works. */
  async function send(path: string, body: Record<string, unknown>) {
    if (!asking) return;
    try { await mutate(`it/help/${asking.card.id}/${path}`, 'POST', { version: asking.ticket.version, ...body }); }
    catch (failure) {
      if (!(failure instanceof ApiError) || failure.reason?.code !== 'RELOAD') throw failure;
      const ticket = await ticketOf(asking.card);
      setAsking({ ...asking, ticket }); router.refresh();
      throw new ApiError(CHANGED, 'conflict', 409);
    }
  }
  const quiet = (ticket: HelpTicket['ticket']) => !!ticket.quiet || ticket.chatKind === 'NONE';
  // Today in US Eastern, as the API counts due days.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const closedHow: Record<string, string> = { FIXED: 'Fixed', AUTO: 'Closed for no answer', NOT_IT: 'Not IT’s', NOTHING: 'Nothing for IT', MANAGER: 'Ask your manager' };
  /** One line under the name: a help request's words (or what IT asked), how it closed, or where a checklist's person works. */
  const summary = (card: Card) => {
    if (card.kind === 'HELP') return card.completedAt && card.help?.closedHow ? closedHow[card.help.closedHow] ?? 'Closed' : card.help?.summary ?? card.email ?? '';
    const where = card.mc ?? 'Independent';
    if (card.kind === 'REMOVAL' && card.dueOn) return `Last day ${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${card.dueOn}T12:00:00Z`))} · ${where}`;
    return card.assists ? `${card.assists}` : where;
  };
  const cardItem = (card: Card) => { const help = card.kind === 'HELP', key = `${card.kind}-${card.id}`;
            return <li key={key} draggable={help && !readOnly} onDragStart={() => setDragging(key)} onDragEnd={() => setDragging(null)}
              className={`rounded-md border border-border bg-card p-3 text-sm shadow-xs wrap-anywhere ${help && !readOnly ? 'cursor-grab' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-muted-foreground">{help ? card.team : card.label}</span>
                <span className="flex items-center gap-1">{card.assists === 'URGENT' && help && !card.completedAt && <Badge label="Urgent" tone="danger" />}
                  {help && !readOnly && movesFor(card).length > 0 && <DropdownMenu label={`Actions for ${card.team}`} triggerIcon={MoreHorizontal} triggerVariant="ghost" align="end" items={[{ heading: 'Move to…' },
                    ...movesFor(card).map(column => ({ label: column.label, onSelect: () => void move(card, column.key) }))]} />}</span>
              </div>
              <Link href={card.href} scroll={taskScroll(card.href)} className="mt-1 block rounded-sm font-semibold hover:underline focus-visible:outline-2">{card.name ?? 'Someone'}</Link>
              <p className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground">{summary(card)}</p>
              {!help && card.total > 1 && <div role="img" aria-label={`${card.done} of ${card.total} done`} className="mt-2 h-1.5 overflow-hidden rounded bg-muted">
                <span className="block h-full rounded-r bg-primary" style={{ width: `${Math.round(card.done / card.total * 100)}%` }} /></div>}
              <div className="mt-2 flex flex-wrap items-center gap-1">
                {help ? <Badge label={`Help · ${card.signIn ? HELP_KIND[card.signIn] ?? 'Something else' : 'Not sorted'}`} tone="info" /> : <Badge label={card.label} tone="neutral" />}
                {help && card.help?.source === 'FORWARD' && <Badge label="Forwarded" tone="neutral" />}
                {help && card.help?.source === 'MANUAL' && <Badge label={ASKED_HOW[card.help.askedHow ?? ''] ?? 'Added by IT'} tone="neutral" />}
                {help && card.help?.source === 'TAG' && <Badge label="Tagged" tone="neutral" />}
                {help && card.help?.source === 'CODRIVER' && <Badge label="Co-driver for staff" tone="neutral" />}
                {!card.completedAt && card.overdue && <Badge label={`Overdue${card.overdueDays ? ` ${card.overdueDays} day${card.overdueDays === 1 ? '' : 's'}` : ''}`} tone="danger" />}
                {!card.completedAt && !card.overdue && card.dueDay && card.dueDay === today && <Badge label="Due today" tone="warning" />}
                {!help && card.total > 1 && <span className="text-[13px] text-muted-foreground">{card.done} of {card.total}</span>}
              </div>
              {!help && !card.completedAt && <p className="mt-2 flex items-center gap-1 border-t border-dashed border-border pt-2 text-[13px] text-muted-foreground"><Lock aria-hidden="true" className="size-3.5" />Moves with its tasks</p>}
            </li>; };
  return <div className="space-y-3">
    <Notice message={error} error />
    <div className="sm:hidden"><Select id="board-column" label="Column" width="full" value={phoneColumn} options={COLUMNS.map(column => ({ value: column.key, label: `${column.label} (${cards.filter(card => columnOf(card) === column.key).length})` }))}
      onChange={event => setPhoneColumn(event.currentTarget.value as Column)} /></div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {COLUMNS.map(column => { const inColumn = cards.filter(card => columnOf(card) === column.key);
        // Done: newest first (the API orders by due day), only the first DONE_SHOWN in view. The other columns are work still to do and show in full.
        if (column.key === 'DONE') inColumn.sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
        const shown = column.key === 'DONE' ? inColumn.slice(0, DONE_SHOWN) : inColumn, rest = inColumn.slice(shown.length);
        return <section key={column.key} aria-label={column.label} className={`${phoneColumn === column.key ? '' : 'hidden'} min-h-40 rounded-lg border bg-muted/40 p-2 sm:block ${over === column.key ? 'border-primary' : 'border-border'}`}
          onDragOver={event => { if (dragging && !readOnly) { event.preventDefault(); setOver(column.key); } }} onDragLeave={() => setOver(null)} onDrop={event => dropped(event, column.key)}>
          <h2 className="hidden px-1 pb-2 text-sm font-semibold sm:block">{column.label} <span className="font-normal text-muted-foreground">({inColumn.length})</span></h2>
          <ul className="space-y-2">{shown.map(cardItem)}</ul>
          {rest.length > 0 && <details className="group mt-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1.5 rounded-md text-sm font-medium text-primary hover:underline [&::-webkit-details-marker]:hidden">
              <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
              <span className="group-open:hidden">Show {rest.length} more</span><span className="hidden group-open:inline">Show fewer</span></summary>
            <ul className="mt-2 space-y-2">{rest.map(cardItem)}</ul>
          </details>}
          {!inColumn.length && <p className="px-1 py-4 text-center text-[13px] text-muted-foreground">Nothing here</p>}
        </section>; })}
    </div>
    {asking?.to === 'DONE' && <CloseDialog open onClose={() => setAsking(null)} number={asking.card.team ?? 'Request'} quiet={quiet(asking.ticket)}
      onDone={async (how, tell) => { await send('close', { how, tell }); toast({ title: `${asking.card.team} closed` }); router.refresh(); }} />}
    {asking?.to === 'WAITING' && <WaitDialog open onClose={() => setAsking(null)} number={asking.card.team ?? 'Request'} quiet={quiet(asking.ticket)}
      onDone={async text => { await send('reply', { text, mode: 'WAIT' }); toast({ title: `${asking.card.team}: waiting for them` }); router.refresh(); }} />}
  </div>;
}
