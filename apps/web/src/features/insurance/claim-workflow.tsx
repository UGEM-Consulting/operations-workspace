'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Link2, PenLine, Plus, Trash2 } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Field, Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { ViewDocumentButton } from '@/features/documents/document-modal';
import { errorMessage, mutate, readApi } from '@/lib/client-api';
import { fileToBase64, MAX_PDF_BYTES } from '@/lib/files';
import { correspondenceParties, correspondenceWhat, dollars, preventableWords, readAmount, type ClaimDetail, type ClaimIncident } from './types';

/**
 * Section 56 (approved 2026-12-11; CwClaimScreen and its dialogs): key dates, the footage marked saved, the insurer's reserve,
 * correspondence, a litigation hold and Safety's incident on a claim. Nothing here is sent anywhere; the workspace records.
 */
const day = (value: string) => <LocalTime iso={`${value}T12:00:00Z`} format="date" />;
/** Today as a US Eastern day (YYYY-MM-DD), as the API counts. */
export const easternToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const addDays = (value: string, days: number) => { const date = new Date(`${value}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
/** Days from today (US Eastern) to a day: 0 today, negative once past. */
export const daysUntil = (value: string, today = easternToday()) => Math.round((Date.parse(`${value}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
/** A due day in words with its tone: In 4 days, Tomorrow, Today, 2 days ago. */
/** A picked day (YYYY-MM-DD) as words for plain-text places such as a dialog's description: Apr 13, 2027. */
export const dayText = (value: string) => new Date(`${value}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export function dueWords(value: string, today = easternToday()): [string, 'danger' | 'warning' | 'neutral'] {
  const left = daysUntil(value, today);
  if (left < 0) return [`${-left} ${left === -1 ? 'day' : 'days'} ago`, 'danger'];
  if (left === 0) return ['Today', 'danger'];
  if (left === 1) return ['Tomorrow', 'warning'];
  return [`In ${left} days`, left <= 7 ? 'warning' : 'neutral'];
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
export function useClaimRun(data: ClaimDetail, onClose: () => void) {
  const router = useRouter(), toast = useToast();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function run(path: string, body: Record<string, unknown>, done: string) {
    if (pending) return;
    setPending(true); setError('');
    try { await mutate(`claims/${data.claim.id}/${path}`, 'POST', { version: data.claim.version, ...body }); toast({ title: done }); onClose(); router.refresh(); }
    catch (failure) { setError(errorMessage(failure, 'Unable to save. Your entries have been kept.')); }
    finally { setPending(false); }
  }
  return { pending, error, setError, run };
}

/** Key dates (CwClaimScreen): happened, formal claim received, insurer notified, respond by with what is due. */
export function KeyDatesCard({ data, onEdit, onDone, busy, className }: { data: ClaimDetail; onEdit: () => void; onDone: () => void; busy: boolean; className?: string }) {
  const { claim } = data, open = isOpen(claim.status);
  const due = claim.respondBy ? dueWords(claim.respondBy) : null;
  const cell = (label: string, value: string | null | undefined, extra?: React.ReactNode, note?: string | null) => <div className="grid content-start justify-items-start gap-0.5">
    <span className="text-[13px] text-muted-foreground">{label}</span><b className="text-sm font-semibold">{value ? day(value) : 'Not recorded'}</b>{extra}{note ? <span className="text-[13px] text-muted-foreground">{note}</span> : null}</div>;
  return <Card className={className}>
    <CardHeader title="Key dates" description={open ? 'Telegram reminders 7 days and 1 day before a respond-by date, and on the day.' : undefined}
      actions={<Button size="sm" variant="outline" disabled={busy} onClick={onEdit}><PenLine aria-hidden="true" className="size-4" />Edit</Button>} />
    <CardBody>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cell('Happened', claim.occurredOn)}
        {cell('Formal claim received', claim.receivedOn)}
        {cell('Insurer notified', claim.insurerNotifiedOn, null, claim.insurerNotifiedHow)}
        {cell('Respond by', claim.respondBy, due && open ? <Badge label={due[0]} tone={due[1]} /> : null, claim.respondWhat)}
      </div>
      {claim.respondBy && open && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[13px] text-muted-foreground">
        <span>{claim.nextRespondBy ? <>Next: {day(claim.nextRespondBy)}{claim.nextRespondWhat ? ` · ${claim.nextRespondWhat}` : ''}</> : 'No next date written.'}</span>
        <Button size="sm" variant="outline" disabled={busy} onClick={onDone}>Mark done</Button></div>}
    </CardBody>
  </Card>;
}
const OPEN = ['OPEN', 'FILED', 'IN_SUIT', 'RECOVERING', 'REOPENED'];
export const isOpen = (status: string) => OPEN.includes(status);

/** Key dates (CwDatesScreen); for cargo, the 30 and 120 days of 49 CFR 370 are offered from the received date, as a suggestion. */
export function KeyDatesDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { claim } = data, { pending, error, run } = useClaimRun(data, onClose);
  const [received, setReceived] = useState(claim.receivedOn ?? ''), [respondBy, setRespondBy] = useState(claim.respondBy ?? ''), [respondWhat, setRespondWhat] = useState(claim.respondWhat ?? '');
  const [nextBy, setNextBy] = useState(claim.nextRespondBy ?? ''), [nextWhat, setNextWhat] = useState(claim.nextRespondWhat ?? '');
  const today = easternToday(), ack = received ? addDays(received, 30) : '', answer = received ? addDays(received, 120) : '';
  return <Dialog open onClose={onClose} busy={pending} title={`Key dates for ${claim.numberLabel}`} description={claim.occurredOn ? `Happened ${dayText(claim.occurredOn)}` : undefined}
    actions={<Button type="submit" form="claim-dates" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>}>
    <form id="claim-dates" className="space-y-4" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget);
      void run('dates', { receivedOn: received, insurerNotifiedOn: String(form.get('insurerNotifiedOn') ?? ''), insurerNotifiedHow: String(form.get('insurerNotifiedHow') ?? ''),
        respondBy, respondWhat, nextRespondBy: nextBy, nextRespondWhat: nextWhat }, 'Dates saved'); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Formal claim received" type="date" width="full" max={today} value={received} onChange={event => setReceived(event.target.value)} hint="The written claim with an amount." />
        <Input name="insurerNotifiedOn" label="Insurer notified" type="date" width="full" max={today} defaultValue={claim.insurerNotifiedOn ?? ''} /></div>
      <Input name="insurerNotifiedHow" label="How the insurer was told" optional maxLength={120} width="full" defaultValue={claim.insurerNotifiedHow ?? ''} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Respond by" type="date" optional width="full" value={respondBy} onChange={event => setRespondBy(event.target.value)} />
        <Input label="What is due then" optional maxLength={160} width="full" value={respondWhat} onChange={event => setRespondWhat(event.target.value)} /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Next respond-by date" type="date" optional width="full" value={nextBy} onChange={event => setNextBy(event.target.value)} hint="Takes the first one’s place when it is marked done." />
        <Input label="What is due then" optional maxLength={160} width="full" value={nextWhat} onChange={event => setNextWhat(event.target.value)} /></div>
      {/* A refusal shows by the dates it is about, not under the suggestion, where it may be out of view. */}
      <Notice message={error} error /><PendingHint pending={pending} />
      {claim.kind === 'CARGO' && <Alert tone="info" title="Cargo claims: the usual dates">
        <p>Under 49 CFR 370, a carrier acknowledges a written cargo claim within 30 days and pays or declines it within 120 days.{received ? <> From {day(received)}: acknowledge by {day(ack)} and answer by {day(answer)}.</> : ' Enter when the formal claim came to see them.'}</p>
        {received && <Button className="mt-2" size="sm" variant="outline" type="button" onClick={() => { setRespondBy(ack); setRespondWhat('Acknowledge the claim in writing'); setNextBy(answer); setNextWhat('Pay or decline the claim'); }}>Use these dates</Button>}
        <p className="mt-2 text-[13px] text-muted-foreground">A suggestion only; your adviser and the policy decide.</p></Alert>}
    </form>
  </Dialog>;
}

/** The footage marked saved with where it is kept (CwEvidenceListsScreen: Footage first). */
export function FootageDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { claim } = data, { pending, error, run } = useClaimRun(data, onClose);
  return <Dialog open onClose={onClose} busy={pending} title={claim.footageSavedAt ? 'Saved footage' : 'Footage saved'} description="Dashcam and ELD footage is recorded over after a while. Say where the saved copy is."
    // Already marked: corrected here, or taken off (the API refuses that while held, or when a filed claim would then lack it).
    actions={<>{claim.footageSavedAt && !claim.holdAt && <Button type="button" variant="outline" disabled={pending} onClick={() => void run('footage', { note: null }, 'Footage no longer marked saved')}>Take the mark off</Button>}
      <Button type="submit" form="claim-footage" disabled={pending}>{pending ? 'Saving…' : claim.footageSavedAt ? 'Save' : 'Mark saved'}</Button></>}>
    <form id="claim-footage" className="space-y-4" onSubmit={event => { event.preventDefault(); void run('footage', { note: String(new FormData(event.currentTarget).get('note') ?? '') }, 'Footage marked saved'); }}>
      <Input name="note" label="Where it is kept" required maxLength={200} width="full" defaultValue={claim.footageNote ?? ''} hint="For example: Samsara event, Nov 21 14:02. Add the video itself only when it’s needed." />
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

/** The insurer's reserve (CwReserveScreen): recorded only, with its date and where it came from. */
export function ReserveDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { claim } = data, { pending, error, setError, run } = useClaimRun(data, onClose);
  return <Dialog open onClose={onClose} busy={pending} title={`Insurer’s reserve for ${claim.numberLabel}`} description="What the insurer expects to pay on this claim, as their adjuster or loss run says. Recorded only."
    actions={<>{claim.reserveAmount != null && <Button variant="ghost" disabled={pending} onClick={() => void run('reserve', { amount: null }, 'Reserve cleared')}>Clear</Button>}
      <Button type="submit" form="claim-reserve" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button></>}>
    <form id="claim-reserve" className="space-y-4" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget), amount = readAmount(String(form.get('amount') ?? ''));
      if (amount === null || Number.isNaN(amount)) { setError('Enter the reserve in dollars, like 18000.'); return; }
      void run('reserve', { amount, on: String(form.get('on') ?? ''), source: String(form.get('source') ?? '') }, 'Reserve saved'); }}>
      <div className="grid gap-4 sm:grid-cols-2"><Input name="amount" label="Reserve" required inputMode="decimal" width="full" defaultValue={claim.reserveAmount ?? ''} />
        <Input name="on" label="As of" type="date" required width="full" max={easternToday()} defaultValue={claim.reserveOn ?? easternToday()} /></div>
      <Input name="source" label="Where it came from" optional maxLength={160} width="full" defaultValue={claim.reserveSource ?? ''} />
      <p className="text-[13px] text-muted-foreground">Each change is on the timeline with the earlier amount. Only open claims count toward open reserves.</p>
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

/** Correspondence (CwClaimScreen): letters and emails sent or received outside the workspace, with a copy. */
export function CorrespondenceCard({ data, onAdd, onRemove, busy, className }: { data: ClaimDetail; onAdd: () => void; onRemove: (id: string, what: string) => void; busy: boolean; className?: string }) {
  const items = data.correspondence ?? [];
  return <Card className={className}>
    <CardHeader title="Correspondence" description="Letters and emails sent or received outside the workspace, recorded here with a copy. Nothing is sent from here."
      actions={<Button size="sm" variant="outline" disabled={busy} onClick={onAdd}><Plus aria-hidden="true" className="size-4" />Add</Button>} />
    <CardBody>{items.length ? <ul className="divide-y divide-border">{items.map(item => <li key={item.id} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[100px_minmax(0,1fr)_auto] sm:items-start sm:gap-3">
      <span className="text-[13px] text-muted-foreground">{day(item.on)}</span>
      <span className="min-w-0"><b className="font-semibold">{correspondenceWhat[item.what]}{item.amount != null ? `, ${dollars(item.amount)}` : ''}</b>
        <span className="block text-[13px] text-muted-foreground">{item.direction === 'RECEIVED' ? 'From' : 'To'} {lower(correspondenceParties[item.party])}{item.note ? ` · ${item.note}` : ''}</span></span>
      <span className="flex items-center gap-1"><Badge label={item.direction === 'RECEIVED' ? 'Received' : 'Sent'} tone={item.direction === 'RECEIVED' ? 'info' : 'neutral'} />
        {item.fileId && <ViewDocumentButton documents={[{ url: `/api/backend/claims/${data.claim.id}/files/${item.fileId}`, title: item.fileName ?? correspondenceWhat[item.what] }]}>View</ViewDocumentButton>}
        <Button size="sm" variant="ghost" aria-label={`Remove ${correspondenceWhat[item.what]}`} disabled={busy || !!data.claim.holdAt} onClick={() => onRemove(item.id, correspondenceWhat[item.what])}><Trash2 aria-hidden="true" className="size-4" /></Button></span>
    </li>)}</ul> : <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>}</CardBody>
  </Card>;
}

/** Adding correspondence (CwCorrespondenceScreen): a formal claim received can set Formal claim received; nothing is emailed. */
export function CorrespondenceDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { claim } = data, { pending, error, setError, run } = useClaimRun(data, onClose);
  const [direction, setDirection] = useState<'RECEIVED' | 'SENT'>('RECEIVED'), [what, setWhat] = useState('FORMAL_CLAIM'), [on, setOn] = useState(easternToday()), [fileError, setFileError] = useState('');
  const offerReceived = direction === 'RECEIVED' && what === 'FORMAL_CLAIM' && !claim.receivedOn;
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget), file = form.get('file') as File | null;
    const amount = readAmount(String(form.get('amount') ?? ''));
    if (amount !== null && Number.isNaN(amount)) { setError('Enter the amount in dollars, like 12400.'); return; }
    if (file && file.size > 0 && (file.type !== 'application/pdf' || file.size > MAX_PDF_BYTES)) { setFileError('Choose a PDF up to 3 MB.'); return; }
    setFileError('');
    void run('correspondence', { direction, on, party: String(form.get('party')), what, amount, note: String(form.get('note') ?? '') || undefined,
      ...(file && file.size > 0 ? { file: await fileToBase64(file), fileName: file.name.slice(0, 160) } : {}), setReceived: offerReceived && form.get('setReceived') === 'on' }, 'Correspondence added');
  }
  return <Dialog open onClose={onClose} busy={pending} title="Add correspondence" description="A letter or email sent or received outside the workspace. Nothing is sent from here."
    actions={<Button type="submit" form="claim-correspondence" disabled={pending}>{pending ? 'Saving…' : 'Add'}</Button>}>
    <form id="claim-correspondence" className="space-y-4" onSubmit={event => void submit(event)}>
      <RadioGroup name="direction" label="Direction" value={direction} onChange={value => setDirection(value as 'RECEIVED' | 'SENT')} options={[{ value: 'RECEIVED', label: 'Received' }, { value: 'SENT', label: 'Sent' }]} />
      <div className="grid gap-4 sm:grid-cols-2"><Input label="Date" type="date" required width="full" max={easternToday()} value={on} onChange={event => setOn(event.target.value)} />
        <Select name="party" label={direction === 'RECEIVED' ? 'From' : 'To'} width="full" options={Object.entries(correspondenceParties).map(([value, label]) => ({ value, label }))} /></div>
      <Select label="What it is" width="full" value={what} onChange={event => setWhat(event.target.value)} options={Object.entries(correspondenceWhat).map(([value, label]) => ({ value, label }))} />
      <Input name="amount" label="Amount in it" optional inputMode="decimal" width="sm" />
      {data.storageEnabled && <Field id="claim-correspondence-file" label="Copy" optional hint="A PDF up to 3 MB. It also shows in Photos and files." error={fileError}>
        <input id="claim-correspondence-file" name="file" type="file" accept="application/pdf" onChange={() => setFileError('')}
          className="block w-full text-sm file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-sm file:border file:border-input file:bg-card file:px-3 file:text-sm file:font-medium file:shadow-xs hover:file:bg-accent" /></Field>}
      <Textarea name="note" label="Note" optional maxLength={1000} rows={2} hint="Never an SSN, medical details or bank details." />
      {offerReceived && <Checkbox name="setReceived" defaultChecked label={<>Set Formal claim received to {day(on)}</>} description="Offered for a formal claim while that date is empty." />}
      {what === 'COURT' && claim.status !== 'IN_SUIT' && <p className="text-[13px] text-muted-foreground">A summons usually means the claim is in suit: change its status, and put it on litigation hold from More actions.</p>}
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

/** The litigation hold's alert at the top of a held claim (CwClaimScreen). */
export function HoldAlert({ data, onEnd, busy }: { data: ClaimDetail; onEnd: () => void; busy: boolean }) {
  const { claim } = data;
  if (!claim.holdAt) return null;
  return <Alert tone="warning" title={<>Litigation hold since <LocalTime iso={claim.holdAt} format="date" /></>} action={<Button size="sm" variant="outline" disabled={busy} onClick={onEnd}>End hold</Button>}>
    <p className="whitespace-pre-wrap">{claim.holdReason}</p><p className="mt-1">Nothing can be removed from this claim{claim.driverId ? <>, and Keeping records won’t delete {claim.linkedDriver ?? 'the linked driver'}’s records</> : ''} while the hold lasts.{claim.holdBy ? ` Put on by ${claim.holdBy}.` : ''}</p>
  </Alert>;
}
/** Putting a claim on hold, or ending it (CwHoldScreen). */
export function HoldDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { claim } = data, { pending, error, run } = useClaimRun(data, onClose), on = !claim.holdAt;
  return <Dialog open onClose={onClose} busy={pending} title={on ? `Put ${claim.numberLabel} on litigation hold` : `End the hold on ${claim.numberLabel}?`}
    description={on ? 'For a suit, or one you expect. Lasts until someone ends it here.' : 'Files can be removed again, and Keeping records goes back to its usual periods.'}
    actions={<Button type="submit" form="claim-hold" disabled={pending}>{pending ? 'Saving…' : on ? 'Put on hold' : 'End hold'}</Button>}>
    <form id="claim-hold" className="space-y-4" onSubmit={event => { event.preventDefault(); void run('hold', on ? { on, reason: String(new FormData(event.currentTarget).get('reason') ?? '') } : { on }, on ? 'Claim on hold' : 'Hold ended'); }}>
      {on && <><Textarea name="reason" label="Reason" required maxLength={500} rows={2} />
        <ul className="list-disc space-y-1 pl-5 text-sm"><li>Nothing can be removed from this claim: photos, files and videos, payments or correspondence.</li><li>The claim’s Safety driver can’t be changed or unlinked.</li>
          <li>Keeping records won’t delete {claim.linkedDriver ? `${claim.linkedDriver}’s` : 'the linked driver’s'} records, including an owner-operator’s trucks and their papers, even past their period.</li></ul></>}
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}

/** Safety's incident in the Driver and truck card (CwClaimScreen): kind, day, state, line and preventability only. */
export function IncidentSection({ data, onOpen, busy }: { data: ClaimDetail; onOpen: () => void; busy: boolean }) {
  const { claim } = data, incident = data.incident;
  if (!claim.driverId || data.incident === undefined || !['AUTO_LIABILITY', 'OWN_EQUIPMENT'].includes(claim.kind)) return null;
  return <div className="space-y-1.5 border-t border-border pt-3">
    <h4 className="text-[13px] font-semibold">Safety incident</h4>
    {incident ? <><p>{incidentLine(incident)}</p><p className="text-[13px] text-muted-foreground">Preventable: {preventableWords[incident.preventable ?? 'UNDETERMINED'].toLowerCase()}. Nothing else of Safety’s shows here.</p></>
      : claim.incidentAskedAt ? <p className="text-[13px] text-muted-foreground">Safety was asked to record it on <LocalTime iso={claim.incidentAskedAt} format="date" />.</p>
        : <p className="text-[13px] text-muted-foreground">Not linked to Safety’s record yet.</p>}
    <Button size="sm" variant="outline" disabled={busy} onClick={onOpen}><Link2 aria-hidden="true" className="size-4" />{incident ? 'Change' : 'Link or ask Safety'}</Button>
  </div>;
}
const incidentLine = (incident: ClaimIncident) => `Accident · ${new Date(`${incident.occurredOn}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}${incident.state ? ` · ${incident.state}` : ''} · ${incident.summary}`;

/** Linking Safety's accident within 3 days, or asking Safety to record one (CwSafetyLinkScreen). */
export function IncidentDialog({ data, onClose }: { data: ClaimDetail; onClose: () => void }) {
  const { claim } = data, { pending, error, run } = useClaimRun(data, onClose);
  const [found, setFound] = useState<{ items: ClaimIncident[]; canAsk: boolean } | null>(null), [loadError, setLoadError] = useState(''), [choice, setChoice] = useState('');
  useEffect(() => {
    let live = true;
    readApi<{ items: ClaimIncident[]; canAsk: boolean }>(`claims/${claim.id}/incidents`).then(result => { if (live) { setFound(result); setChoice(result.items[0]?.id ?? (result.canAsk ? 'ask' : '')); } })
      .catch(failure => { if (live) setLoadError(errorMessage(failure, 'Safety’s accidents couldn’t be loaded.')); });
    return () => { live = false; };
  }, [claim.id]);
  const options = [...(found?.items ?? []).map(item => ({ value: item.id, label: incidentLine(item), description: `Preventable: ${preventableWords[item.preventable ?? 'UNDETERMINED'].toLowerCase()}.` })),
    ...(found?.canAsk && !claim.incidentId ? [{ value: 'ask', label: 'None of these: ask Safety to record it', description: 'The driver’s Safety Manager (else the Safety Director and the GM) gets a notice in the bell and a Telegram alert, with this claim’s day and place.' }] : []),
    ...(claim.incidentId ? [{ value: 'none', label: 'Take the link off' }] : [])];
  return <Dialog open onClose={onClose} busy={pending} title={`Safety incident for ${claim.numberLabel}`} description={`${claim.linkedDriver ?? 'The driver'}${claim.occurredOn ? ` · ${dayText(claim.occurredOn)}` : ''}`}
    actions={<Button disabled={pending || !choice} onClick={() => void (choice === 'ask' ? run('incident/ask', {}, 'Safety asked') : run('incident', { incidentId: choice === 'none' ? null : choice }, choice === 'none' ? 'Link taken off' : 'Incident linked'))}>
      {pending ? 'Saving…' : choice === 'ask' ? 'Ask Safety' : choice === 'none' ? 'Take off' : 'Link incident'}</Button>}>
    <div className="space-y-4">
      {!found && !loadError && <p className="text-sm text-muted-foreground">Looking for Safety’s accidents…</p>}
      {found && (options.length ? <RadioGroup name="incident" label={`Safety’s accidents for ${claim.linkedDriver ?? 'the driver'} within 3 days`} value={choice} onChange={setChoice} options={options} />
        : <p className="text-sm">Safety has no accident for this driver near that day{claim.incidentAskedAt ? ', and was already asked to record it' : ''}.{claim.linkedDriverStatus && !['CLEARED', 'LEFT'].includes(claim.linkedDriverStatus) ? ' Safety records incidents only for drivers who were cleared.' : ''}</p>)}
      <p className="text-[13px] text-muted-foreground">You see only the accident’s kind, day, state, its line and whether it was preventable. Safety’s notes, tests and other records stay in Safety.</p>
      <Notice message={loadError || error} error /><PendingHint pending={pending} />
    </div>
  </Dialog>;
}

/** Correspondence or the respond-by date: a small confirmation (Remove, Mark done). */
export function ConfirmDialog({ data, title, description, path, body, done, tone, label, onClose }: { data: ClaimDetail; title: string; description: string; path: string; body: Record<string, unknown>; done: string; tone?: 'danger'; label: string; onClose: () => void }) {
  const { pending, error, run } = useClaimRun(data, onClose);
  return <Dialog open onClose={onClose} busy={pending} size="sm" tone={tone} title={title} description={description}
    actions={<Button variant={tone === 'danger' ? 'destructive' : 'default'} disabled={pending} onClick={() => void run(path, body, done)}>{pending ? 'Saving…' : label}</Button>}>
    <Notice message={error} error /><PendingHint pending={pending} />
  </Dialog>;
}

/** The reserve, why the driver is charged, and when they were told, as rows for the side cards. */
export function reserveRow(data: ClaimDetail, onEdit: () => void, busy: boolean) {
  const { claim } = data;
  if (claim.reserveAmount === undefined) return null;
  return { label: 'Insurer’s reserve', value: <span className="flex flex-wrap items-center justify-between gap-2"><span>{claim.reserveAmount != null ? <>{dollars(claim.reserveAmount)}<span className="block text-[13px] text-muted-foreground">As of {claim.reserveOn ? day(claim.reserveOn) : '—'}{claim.reserveSource ? ` · ${claim.reserveSource}` : ''}</span></> : <span className="font-normal text-muted-foreground">—</span>}</span>
    <Button size="sm" variant="ghost" disabled={busy} onClick={onEdit}>{claim.reserveAmount != null ? 'Change' : 'Record'}</Button></span> };
}
export { DescriptionList };
