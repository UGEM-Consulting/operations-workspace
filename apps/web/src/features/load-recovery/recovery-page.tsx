'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Ban, Ellipsis, PenLine, Plus, UserCheck } from 'lucide-react';
import { PageCrumb } from '@/components/shell-context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList, type Description } from '@/components/ui/description-list';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { Checkbox, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { Stepper } from '@/components/ui/stepper';
import { Timeline } from '@/components/ui/timeline';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/workspace-ui';
import { errorMessage, mutate } from '@/lib/client-api';
import { phoneLabel } from '@/lib/phone';
import { EditDetailsDialog, RecoveryWarningList, Refusal } from './form';
import { dueWords, eventTitle, firstName, isClearable, isOver, problemWords, statusOf, stepOf, STEPS, telHref, truckWords, type RecoveryDetail, type RecoveryEvent, type RecoveryOptions } from './types';

type Open = { kind: 'edit'; focus?: string } | { kind: 'not-needed' } | { kind: 'note' } | { kind: 'clear'; event?: RecoveryEvent };
const tel = (phone: string, name: string) => <a href={telHref(phone)} aria-label={`Call ${name}, ${phoneLabel(phone)}`} className="text-primary underline underline-offset-4">{phoneLabel(phone)}</a>;

/** One small dialog that sends one thing. */
function AskDialog({ title, description, submit, sending, danger = false, onSend, onClose, children }: { title: string; description?: React.ReactNode; submit: string; sending: string; danger?: boolean;
  onSend: (form: FormData) => Promise<void>; onClose: () => void; children: React.ReactNode }) {
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError('');
    try { await onSend(new FormData(event.currentTarget)); }
    catch (failure) { setError(errorMessage(failure, 'It couldn’t be saved. Try again.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} size="sm" title={title} description={description} tone={danger ? 'danger' : undefined}
    actions={<Button type="submit" form="recovery-ask" variant={danger ? 'destructive' : 'default'} disabled={pending}>{pending ? sending : submit}</Button>}>
    <form id="recovery-ask" className="space-y-4" onSubmit={send}>{children}<Refusal message={error} /><PendingHint pending={pending} /></form>
  </Dialog>;
}
const words = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

/** One load recovery (LrNewScreen, LrFindScreen): who to call, what happened and its history. Later slices add drivers asked and amounts. */
export function LoadRecoveryPage({ data, options }: { data: RecoveryDetail; options: RecoveryOptions }) {
  const router = useRouter(), toast = useToast(), title = useRef<HTMLHeadingElement>(null);
  const { recovery } = data, [open, setOpen] = useState<Open | null>(null), [acting, setActing] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(0);
  const over = isOver(recovery.status), driver = recovery.driverName ?? 'The driver', [label, tone] = statusOf(recovery.status), due = dueWords(recovery.deliveryDue);
  // After an action the button that did it may be gone: focus goes to the page's title, and the toast says what happened.
  useEffect(() => { if (done) title.current?.focus(); }, [done]);
  const finish = (says: string) => { setOpen(null); setError(''); toast({ title: says }); router.refresh(); setDone(count => count + 1); };
  const send = async (path: string, body: Record<string, unknown>, says: string) => { await mutate(`load-recoveries/${recovery.id}/${path}`, 'POST', body); finish(says); };
  async function act(path: 'start' | 'manager', says: string) {
    if (acting) return;
    setActing(true); setError('');
    try { await send(path, { version: recovery.version }, says); }
    catch (failure) { setError(errorMessage(failure, 'It couldn’t be saved. Try again.')); }
    finally { setActing(false); }
  }
  const menu: MenuEntry[] = [
    ...(!data.mine && !['NEW', 'NOT_NEEDED'].includes(recovery.status) ? [{ label: 'Become its recovery manager', icon: UserCheck, disabled: acting, onSelect: () => void act('manager', 'You are its recovery manager') }] : []),
    ...(['NEW', 'FINDING'].includes(recovery.status) ? [{ label: 'Mark as not needed', icon: Ban, danger: true, disabled: acting, onSelect: () => setOpen({ kind: 'not-needed' }) }] : [])];
  const stopped = data.events.find(event => event.kind === 'NOT_NEEDED');
  const rows: Description[] = [
    { label: 'First driver', value: <>{driver} · {recovery.phone ? tel(recovery.phone, driver) : <span className="font-normal text-muted-foreground">No phone given{!over && <> <Button size="sm" variant="outline" className="ml-2" onClick={() => setOpen({ kind: 'edit', focus: 'phone' })}>Add phone</Button></>}</span>}</> },
    { label: 'Load number', value: recovery.loadNumber, emptyLabel: 'Not given' },
    { label: 'Problem', value: problemWords(recovery) },
    ...(recovery.problem === 'ACCIDENT' ? [{ label: 'Claim', value: recovery.claimNumber ? <>{recovery.claimNumber}<span className="block text-xs font-normal text-muted-foreground">Check the claim’s rate cut and driver charge before adding one here.</span></> : null, emptyLabel: 'No claim number' }] : []),
    // While its details can change, Edit details empties the note; after that it can only be cleared, for good.
    { label: 'Note', value: recovery.note ? <><span className="whitespace-pre-wrap">{recovery.note}</span>{over && <Button size="sm" variant="ghost" className="ml-2" aria-label="Clear the note under What happened" onClick={() => setOpen({ kind: 'clear' })}>Clear note</Button>}</> : null, emptyLabel: 'No note' },
    { label: 'Stopped at', value: recovery.stoppedAt },
    { label: 'Exact place', value: recovery.exactPlace, emptyLabel: 'Not given' },
    { label: 'Truck and trailer', value: truckWords(recovery) },
    { label: 'MC', value: recovery.mc },
    { label: 'Broker', value: recovery.broker, emptyLabel: 'Not given' },
    { label: 'Dispatcher', value: recovery.dispatcher ?? (recovery.dispatcherRemoved ? 'A former dispatcher' : null), emptyLabel: 'No dispatcher' }];
  const isNew = recovery.status === 'NEW';
  return <div className="space-y-6">
    <PageCrumb label={recovery.numberLabel} />
    <PageHeader headingRef={title} title={`${recovery.numberLabel} · ${driver}${recovery.truckNumber ? `, Truck ${recovery.truckNumber}` : ''}`} badge={<Badge label={label} tone={tone} />}
      meta={[[recovery.loadNumber ? `Load ${recovery.loadNumber}` : 'No load number', recovery.origin && recovery.deliversTo ? `${recovery.origin} → ${recovery.deliversTo}` : recovery.deliversTo ? `To ${recovery.deliversTo}` : recovery.origin && `From ${recovery.origin}`].filter(Boolean).join(' · '),
        ...(due ? [`Delivery due ${due}, receiver’s time`] : []), recovery.manager ? `Recovery manager: ${recovery.manager}` : 'No recovery manager yet']}
      action={(isNew || menu.length > 0) && <div className="flex flex-wrap gap-2">
        {isNew && <Button disabled={acting} onClick={() => void act('start', 'Started. You are its recovery manager')}>{acting ? 'Starting…' : 'Start'}</Button>}
        {menu.length > 0 && <DropdownMenu label="More actions" triggerIcon={Ellipsis} align="end" items={menu} />}</div>} />
    {recovery.status === 'NOT_NEEDED'
      ? <p className="text-sm text-muted-foreground">Marked as not needed{stopped && <> by {stopped.by ?? 'someone'}, <LocalTime iso={stopped.createdAt} format="dayTime" />{stopped.body && <>: {stopped.body}</>}</>}</p>
      : <Stepper steps={STEPS} current={stepOf(recovery.status)} done={recovery.status === 'FINISHED'} label="Where this load recovery is" />}
    <Refusal message={error} />
    <RecoveryWarningList warnings={data.warnings} truck={recovery.truckNumber} />
    <div className={isNew ? 'grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start' : undefined}>
      {isNew && <Card className="xl:order-last"><CardHeader title="Call first" /><CardBody className="space-y-3 text-sm leading-6">
        <p><strong className="font-semibold">{driver}</strong>, the driver · {recovery.phone ? tel(recovery.phone, driver) : 'no phone given'}</p>
        {recovery.createdBy && <><p><strong className="font-semibold">{recovery.createdBy}</strong>, who reported it</p><p className="text-muted-foreground">{firstName(recovery.createdBy)} typed these details.</p></>}
        <p className="text-muted-foreground">Press Start to work on it. If {recovery.driverName ? firstName(recovery.driverName) : 'the driver'} can go on without help, choose Mark as not needed.</p>
      </CardBody></Card>}
      <div className="min-w-0 space-y-6">
        <Card><CardHeader title="What happened" actions={!over && <Button size="sm" variant="outline" onClick={() => setOpen({ kind: 'edit' })}><PenLine aria-hidden="true" className="size-4" />Edit details</Button>} />
          <CardBody><DescriptionList layout="rows" items={rows} /></CardBody></Card>
        <Card><CardHeader title="History" actions={<Button size="sm" variant="outline" onClick={() => setOpen({ kind: 'note' })}><Plus aria-hidden="true" className="size-4" />Add note</Button>} />
          <CardBody><Timeline items={data.events.map(event => ({ id: event.id, title: eventTitle(event),
            meta: <>{event.by ?? 'Someone'} · <LocalTime iso={event.createdAt} format="dayTime" />{event.kind === 'NOTE' && <> · {event.shared ? 'Dispatch, team leads and Safety can see this' : 'Only recovery managers, the GM and administrators'}</>}
              {isClearable(event) && <> <Button size="sm" variant="ghost" aria-label={`Clear note: ${eventTitle(event)}, ${event.by ?? 'someone'}`} onClick={() => setOpen({ kind: 'clear', event })}>Clear note</Button></>}</>,
            body: event.clearedAt ? <span className="text-muted-foreground">Note cleared by {event.clearedBy ?? 'someone'}, <LocalTime iso={event.clearedAt} format="dayTime" />{event.clearReason && <span className="block">Why: {event.clearReason}</span>}</span>
              : event.kind === 'NOTE_CLEARED' && event.body ? `Why: ${event.body}` : event.body }))} /></CardBody></Card>
      </div>
    </div>
    {open?.kind === 'edit' && <EditDetailsDialog row={recovery} options={options} focus={open.focus} onClose={() => setOpen(null)} onSaved={finish} />}
    {open?.kind === 'not-needed' && <AskDialog title={`Mark ${recovery.numberLabel} as not needed?`} submit="Mark as not needed" sending="Marking…" danger onClose={() => setOpen(null)}
      onSend={form => send('not-needed', { version: recovery.version, reason: words(form, 'reason') }, `${recovery.numberLabel} marked as not needed`)}>
      <p className="text-sm leading-6">Use this when nobody else was needed and there are no costs.</p>
      <p className="text-sm leading-6">This is final and can’t be undone. If the driver stops again, start a new one.</p>
      <Textarea name="reason" label="Why" rows={2} required maxLength={300} hint="No medical details." />
    </AskDialog>}
    {open?.kind === 'note' && <AskDialog title="Add note" submit="Add note" sending="Saving…" onClose={() => setOpen(null)}
      onSend={form => send('notes', { note: words(form, 'note'), shared: form.get('shared') === 'on' }, 'Note added')}>
      <Textarea name="note" label="Note" rows={3} required maxLength={1000} hint="No medical details, card numbers or amounts." />
      <Checkbox name="shared" label="Dispatch, team leads and Safety can see this" description="Not ticked, only recovery managers, the GM and administrators see it." />
    </AskDialog>}
    {open?.kind === 'clear' && <AskDialog title="Clear this note?" submit="Clear note" sending="Clearing…" danger onClose={() => setOpen(null)}
      onSend={form => send('notes/clear', { ...(open.event ? { eventId: open.event.id } : {}), reason: words(form, 'reason') }, 'Note cleared')}>
      <p className="text-sm leading-6">The text is removed for good. The history says you cleared it.</p>
      <Textarea name="reason" label="Why" rows={2} required maxLength={300} hint="Don’t repeat what the note said." />
    </AskDialog>}
  </div>;
}
