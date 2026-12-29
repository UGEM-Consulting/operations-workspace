'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Ban, CircleX, Ellipsis, PenLine, Plus, UserCheck, UserPlus } from 'lucide-react';
import { PageCrumb } from '@/components/shell-context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList, type Description } from '@/components/ui/description-list';
import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { Checkbox, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { Stepper } from '@/components/ui/stepper';
import { Timeline } from '@/components/ui/timeline';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/workspace-ui';
import { errorMessage, mutate } from '@/lib/client-api';
import { DriversAsked, PriceMilesCard, RecoveryDriverCard } from './cards';
import { AskedDriverDialog, ChangeDriverDialog, DeliveredDialog, GiveLoadDialog, NotDeliveredDialog, PriceMilesDialog } from './dialogs';
import { EditDetailsDialog, isStale, RecoveryWarningList, Refusal } from './form';
import { AskDialog, Tel } from './parts';
import { deliveredWords, dueWords, eventDetail, eventTitle, firstName, isClearable, isOver, problemWords, statusOf, stepOf, STEPS, truckWords, type RecoveryDetail, type RecoveryDriver, type RecoveryEvent, type RecoveryOptions } from './types';

type Open = { kind: 'edit'; focus?: string } | { kind: 'not-needed' } | { kind: 'note' } | { kind: 'clear'; event?: RecoveryEvent }
  | { kind: 'price-miles' } | { kind: 'ask' } | { kind: 'answer' | 'give' | 'remove'; driver: RecoveryDriver; /** From the row's menu. */ menu?: boolean } | { kind: 'change' } | { kind: 'delivered' } | { kind: 'not-delivered' };

/** What was typed on an event: a note, or why it wasn't needed or delivered. */
const typed = (event?: RecoveryEvent) => event && event.kind !== 'NOTE' ? 'reason' : 'note';

/** One load recovery (LrNewScreen, LrFindScreen, LrWayScreen): who to call, the drivers asked, who has the load, what happened and its history. Slice 3 adds the amounts. */
export function LoadRecoveryPage({ data, options }: { data: RecoveryDetail; options: RecoveryOptions }) {
  const router = useRouter(), toast = useToast(), title = useRef<HTMLHeadingElement>(null);
  const { recovery, offer, given } = data, finding = recovery.status === 'FINDING', way = recovery.status === 'ON_THE_WAY', ended = deliveredWords(recovery), [open, setOpenAs] = useState<(Open & { row: RecoveryDetail['recovery'] }) | null>(null), [acting, setActing] = useState(false), [refreshing, startRefresh] = useTransition(), [error, setError] = useState(''), [stale, setStale] = useState(false), [done, setDone] = useState(0);
  const over = isOver(recovery.status), driver = recovery.driverName ?? 'The driver', [label, tone] = statusOf(recovery.status), due = dueWords(recovery.deliveryDue);
  // After an action the button that did it may be gone: focus goes to the page's title, and the toast says what happened.
  useEffect(() => { if (done) title.current?.focus(); }, [done]);
  // Until the page has the new version, a second action would be refused as someone else's change.
  const busy = acting || refreshing;
  const reload = () => { setOpen(null); setError(''); setStale(false); startRefresh(() => router.refresh()); setDone(count => count + 1); };
  const finish = (says: string) => { toast({ title: says }); reload(); };
  const send = async (path: string, body: Record<string, unknown>, says: string) => { await mutate(`load-recoveries/${recovery.id}/${path}`, 'POST', body); finish(says); };
  async function act(path: 'start' | 'manager', says: string) {
    if (busy) return;
    setActing(true); setError(''); setStale(false);
    try { await send(path, { version: recovery.version }, says); }
    catch (failure) { setStale(isStale(failure)); setError(errorMessage(failure, 'It couldn’t be saved. Try again.')); }
    finally { setActing(false); }
  }
  // A dialog keeps the recovery it was opened with: a page refreshed behind it must be refused, not overwritten.
  const setOpen = (next: Open | null) => setOpenAs(next && { ...next, row: recovery });
  /** Closed without saving. A dialog from a driver's menu gives the focus back to that menu: the item that opened it is gone. */
  function close() {
    const from = open && 'driver' in open && open.menu ? open.driver.id : null;
    setOpen(null);
    if (from) requestAnimationFrame(() => document.getElementById(`asked-${from}`)?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus());
  }
  const menu: MenuEntry[] = [
    ...(!data.mine && !['NEW', 'NOT_NEEDED'].includes(recovery.status) ? [{ label: 'Become its recovery manager', icon: UserCheck, disabled: busy, onSelect: () => void act('manager', 'You are its recovery manager') }] : []),
    ...(finding || way ? [{ label: 'Mark as not delivered', icon: CircleX, danger: true, disabled: busy, onSelect: () => setOpen({ kind: 'not-delivered' }) }] : []),
    ...(data.can.notNeeded ? [{ label: 'Mark as not needed', icon: Ban, danger: true, disabled: busy, onSelect: () => setOpen({ kind: 'not-needed' }) }] : [])];
  const addPhone = !over && <Button size="sm" variant="outline" className="ml-2 max-sm:min-h-10" disabled={busy} onClick={() => setOpen({ kind: 'edit', focus: 'phone' })}>Add phone</Button>;
  const stopped = data.events.find(event => event.kind === 'NOT_NEEDED');
  const rows: Description[] = [
    { label: 'First driver', value: <>{driver} · {recovery.phone ? <Tel phone={recovery.phone} name={driver} /> : <span className="font-normal text-muted-foreground">No phone given {addPhone}</span>}</> },
    { label: 'Load number', value: recovery.loadNumber, emptyLabel: 'Not given' },
    { label: 'Problem', value: problemWords(recovery) },
    ...(recovery.problem === 'ACCIDENT' ? [{ label: 'Claim', value: recovery.claimNumber ? <>{recovery.claimNumber}<span className="block text-xs font-normal text-muted-foreground">Check the claim’s rate cut and driver charge before adding one here.</span></> : null, emptyLabel: 'No claim number' }] : []),
    // While its details can change, Edit details empties the note; after that it can only be cleared, for good.
    { label: 'Note', value: recovery.note ? <><span className="whitespace-pre-wrap">{recovery.note}</span>{over && <Button size="sm" variant="ghost" className="ml-2 max-sm:min-h-10" aria-label="Clear the note under What happened" onClick={() => setOpen({ kind: 'clear' })}>Clear note</Button>}</> : null, emptyLabel: 'No note' },
    { label: 'Stopped at', value: recovery.stoppedAt },
    { label: 'Exact place', value: recovery.exactPlace, emptyLabel: 'Not given' },
    { label: 'Truck and trailer', value: truckWords(recovery) },
    { label: 'MC', value: recovery.mc },
    { label: 'Broker', value: recovery.broker, emptyLabel: 'Not given' },
    { label: 'Dispatcher', value: recovery.dispatcher ?? (recovery.dispatcherRemoved ? 'A former dispatcher' : null), emptyLabel: 'No dispatcher' }];
  const isNew = recovery.status === 'NEW', ways = { row: open?.row ?? recovery, onClose: close, onReload: reload, onSaved: finish };
  const priceMiles = !isNew && recovery.status !== 'NOT_NEEDED' && <PriceMilesCard row={recovery} offer={offer} busy={busy} onEdit={finding || way ? () => setOpen({ kind: 'price-miles' }) : undefined} className={finding ? 'xl:col-start-2 xl:row-span-2 xl:row-start-1' : undefined} />;
  return <div className="space-y-6">
    <PageCrumb label={recovery.numberLabel} />
    <PageHeader headingRef={title} title={`${recovery.numberLabel} · ${driver}${recovery.truckNumber ? `, Truck ${recovery.truckNumber}` : ''}`} badge={<Badge label={label} tone={tone} />}
      meta={[[recovery.loadNumber ? `Load ${recovery.loadNumber}` : 'No load number', recovery.origin && recovery.deliversTo ? `${recovery.origin} → ${recovery.deliversTo}` : recovery.deliversTo ? `To ${recovery.deliversTo}` : recovery.origin && `From ${recovery.origin}`].filter(Boolean).join(' · '),
        ...(due ? [`Delivery due ${due}, receiver’s time`] : []), ...(ended ? [recovery.deliveredAt ? `${ended}, receiver’s time` : ended] : []), recovery.manager ? `Recovery manager: ${recovery.manager}` : 'No recovery manager yet']}
      action={(isNew || finding || way || menu.length > 0) && <div className="flex flex-wrap gap-2">
        {isNew && <Button disabled={busy} onClick={() => void act('start', 'Started. You are its recovery manager')}>{acting ? 'Starting…' : 'Start'}</Button>}
        {finding && <Button disabled={busy} onClick={() => setOpen({ kind: 'ask' })}><UserPlus aria-hidden="true" className="size-4" />Add a driver you asked</Button>}
        {way && <Button disabled={busy} onClick={() => setOpen({ kind: 'delivered' })}>Mark as delivered</Button>}
        {menu.length > 0 && <DropdownMenu label="More actions" triggerIcon={Ellipsis} align="end" items={menu} />}</div>} />
    {recovery.status === 'NOT_NEEDED'
      ? <p className="text-sm text-muted-foreground">Marked as not needed{stopped && <> by {stopped.by ?? 'someone'}, <LocalTime iso={stopped.createdAt} format="dayTime" />{stopped.body && <>: {stopped.body}</>}</>}</p>
      : <Stepper steps={STEPS} current={stepOf(recovery.status)} done={recovery.status === 'FINISHED'} label="Where this load recovery is" />}
    <Refusal message={error} />
    {stale && <Button variant="outline" disabled={busy} onClick={reload}>Reload</Button>}
    <RecoveryWarningList warnings={data.warnings} />
    <div className={isNew || priceMiles ? `grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start${finding ? ' xl:grid-rows-[auto_1fr]' : ''}` : undefined}>
      {finding && <div className="min-w-0"><DriversAsked asked={data.asked} offer={offer} busy={busy} onGive={driver => setOpen({ kind: 'give', driver })} onAnswer={(driver, menu) => setOpen({ kind: 'answer', driver, menu })} onRemove={driver => setOpen({ kind: 'remove', driver, menu: true })} /></div>}
      {finding ? priceMiles : priceMiles && <div className="min-w-0 space-y-6 xl:order-last">{given && <RecoveryDriverCard driver={given} busy={busy} onEdit={way ? () => setOpen({ kind: 'change' }) : undefined} />}{priceMiles}</div>}
      {isNew && <Card className="xl:order-last"><CardHeader title="Call first" /><CardBody className="space-y-3 text-sm leading-6">
        <p><strong className="font-semibold">{driver}</strong>, the driver · {recovery.phone ? <Tel phone={recovery.phone} name={driver} /> : <>no phone given {addPhone}</>}</p>
        {recovery.createdBy && <><p><strong className="font-semibold">{recovery.createdBy}</strong>, who reported it</p><p className="text-muted-foreground">{firstName(recovery.createdBy)} typed these details.</p></>}
        <p className="text-muted-foreground">Press Start to work on it. If {recovery.driverName ? firstName(recovery.driverName) : 'the driver'} can go on without help, choose Mark as not needed.</p>
      </CardBody></Card>}
      <div className="min-w-0 space-y-6">
        <Card><CardHeader title="What happened" actions={!over && <Button size="sm" variant="outline" className="max-sm:min-h-10" disabled={busy} onClick={() => setOpen({ kind: 'edit' })}><PenLine aria-hidden="true" className="size-4" />Edit details</Button>} />
          <CardBody><DescriptionList layout="rows" items={rows} /></CardBody></Card>
        <Card><CardHeader title="History" actions={<Button size="sm" variant="outline" className="max-sm:min-h-10" onClick={() => setOpen({ kind: 'note' })}><Plus aria-hidden="true" className="size-4" />Add note</Button>} />
          <CardBody><Timeline items={data.events.map(event => ({ id: event.id, title: eventTitle(event),
            meta: <>{event.by ?? 'Someone'} · <LocalTime iso={event.createdAt} format="dayTime" />{event.kind === 'NOTE' && <> · {event.shared ? 'Dispatch, team leads and Safety can see this' : 'Only recovery managers, the GM and administrators'}</>}
              {isClearable(event) && <> <Button size="sm" variant="ghost" className="max-sm:min-h-10" aria-label={`Clear ${typed(event)}: ${eventTitle(event)}, ${event.by ?? 'someone'}`} onClick={() => setOpen({ kind: 'clear', event })}>Clear {typed(event)}</Button></>}</>,
            body: event.clearedAt ? <span className="text-muted-foreground">{typed(event) === 'reason' ? 'Reason' : 'Note'} cleared by {event.clearedBy ?? 'someone'}, <LocalTime iso={event.clearedAt} format="dayTime" />{event.clearReason && <span className="block">Why: {event.clearReason}</span>}</span>
              : event.kind === 'NOTE_CLEARED' && event.body ? `Why: ${event.body}` : event.body ?? eventDetail(event) }))} /></CardBody></Card>
      </div>
    </div>
    {open?.kind === 'edit' && <EditDetailsDialog row={recovery} options={options} focus={open.focus} onClose={() => setOpen(null)} onReload={reload} onSaved={finish} />}
    {open?.kind === 'price-miles' && <PriceMilesDialog {...ways} />}
    {open?.kind === 'ask' && <AskedDriverDialog {...ways} options={options} offer={offer} />}
    {open?.kind === 'answer' && <AskedDriverDialog {...ways} options={options} offer={offer} driver={open.driver} />}
    {open?.kind === 'give' && <GiveLoadDialog {...ways} options={options} offer={offer} driver={open.driver} onPriceMiles={() => setOpen({ kind: 'price-miles' })} />}
    {open?.kind === 'change' && given && <ChangeDriverDialog {...ways} options={options} offer={offer} driver={given} />}
    {open?.kind === 'delivered' && <DeliveredDialog {...ways} />}
    {open?.kind === 'not-delivered' && <NotDeliveredDialog {...ways} offer={offer} driver={given} onClose={() => { setOpen(null); requestAnimationFrame(() => title.current?.focus()); }} />}
    {open?.kind === 'remove' && <AskDialog title={`Remove ${open.driver.name ?? 'this driver'}?`} submit="Remove" sending="Removing…" danger onClose={close} onReload={reload}
      onSend={() => send(`drivers/${open.driver.id}/remove`, { version: ways.row.version }, `${open.driver.name ?? 'The driver'} removed`)} description="This driver won’t show under Drivers asked any more. The history keeps who was asked and what they wanted.">{null}</AskDialog>}
    {open?.kind === 'not-needed' && <AskDialog title={`Mark ${recovery.numberLabel} as not needed?`} submit="Mark as not needed" sending="Marking…" danger onClose={() => { setOpen(null); requestAnimationFrame(() => title.current?.focus()); }} onReload={reload}
      onSend={form => send('not-needed', { version: ways.row.version, reason: form.reason }, `${recovery.numberLabel} marked as not needed`)}
      description="Use this when nobody else was needed and there are no costs. This is final and can’t be undone. If the driver stops again, start a new one.">
      <Textarea name="reason" label="Why" rows={2} required maxLength={300} hint="No medical details." />
    </AskDialog>}
    {open?.kind === 'note' && <AskDialog title="Add note" submit="Add note" sending="Saving…" onClose={() => setOpen(null)} onReload={reload}
      onSend={form => send('notes', { note: form.note, shared: form.shared === 'on' }, 'Note added')}>
      <Textarea name="note" label="Note" rows={3} required maxLength={1000} hint="No medical details, card numbers or amounts." />
      <Checkbox name="shared" label="Dispatch, team leads and Safety can see this" description="Not ticked, only recovery managers, the GM and administrators see it." />
    </AskDialog>}
    {open?.kind === 'clear' && <AskDialog title={`Clear this ${typed(open.event)}?`} submit={`Clear ${typed(open.event)}`} sending="Clearing…" danger onClose={() => setOpen(null)} onReload={reload}
      onSend={form => send('notes/clear', { ...(open.event ? { eventId: open.event.id } : {}), reason: form.reason }, typed(open.event) === 'reason' ? 'Reason cleared' : 'Note cleared')}
      description={<>{open.event?.body && <span className="mb-2 block break-words">{open.event.by ?? 'Someone'}, <LocalTime iso={open.event.createdAt} format="dayTime" />: “{open.event.body.length > 80 ? `${open.event.body.slice(0, 80)}…` : open.event.body}”</span>}The text is removed for good. The history says you cleared it.</>}>
      <Textarea name="reason" label="Why" rows={2} required maxLength={300} hint={`Don’t repeat what the ${typed(open.event)} said.`} />
    </AskDialog>}
  </div>;
}
