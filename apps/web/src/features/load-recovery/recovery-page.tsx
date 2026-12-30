'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Ban, CircleX, Copy, Ellipsis, PenLine, Play, Plus, RotateCcw, TriangleAlert, Truck, Undo2, UserCheck, UserPlus, UserX } from 'lucide-react';
import Link from 'next/link';
import { PageCrumb } from '@/components/shell-context';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList, type Description } from '@/components/ui/description-list';
import { DropdownMenu, type MenuEntry } from '@/components/ui/dropdown-menu';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge, roleLabel } from '@/components/ui/status-badge';
import { Stepper } from '@/components/ui/stepper';
import { Timeline } from '@/components/ui/timeline';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/workspace-ui';
import { errorMessage, mutate } from '@/lib/client-api';
import { AmountsCard, BrokerCard, BrokerDialog } from './amounts';
import { ApprovalAlert, ApprovalDialog, ApproveDialog, DriverToldCard, ReopenDialog, ToldDialog } from './approval';
import { asApproved, ASK_SOMEONE_ELSE, copyText } from './approved';
import { CarrierCard, DriversAsked, DrivingCard, EarlierCard, PriceMilesCard, RecoveryDriverCard } from './cards';
import { AskedDriverDialog, ChangeDriverDialog, DeliveredDialog, GiveLoadDialog, NotDeliveredDialog, PriceMilesDialog } from './dialogs';
import { EditAmounts } from './edit-amounts';
import { Refusal } from '@/components/ui/refusal';
import { EditDetailsDialog, isStale, RecoveryWarningList } from './form';
import { AskDialog, Tel } from './parts';
import { ClearReceiptDialog, ReceiptsDialog } from './receipts';
import { RouteCard } from './route-map';
import { CarrierDialog, ContinueDialog, StoppedDialog } from './stop-dialogs';
import { eventDetail, eventTitle, firstName, headingOf, holderName, metaOf, isOver, lower, problemWords, statusOf, stepOf, STEPS, truckWords, type Approval, type Receipt, type RecoveryDetail, type RecoveryDriver, type RecoveryEvent, type RecoveryOptions } from './types';

type Open = { kind: 'edit'; focus?: string } | { kind: 'amounts'; /** Opens on this field. */ field?: string; /** From the page's menu. */ menu?: boolean } | { kind: 'not-needed' } | { kind: 'note' } | { kind: 'clear'; event?: RecoveryEvent }
  | { kind: 'price-miles'; /** From a dialog the page's menu opened. */ menu?: boolean } | { kind: 'ask' } | { kind: 'answer' | 'give' | 'remove'; driver: RecoveryDriver; /** From the row's menu. */ menu?: boolean } | { kind: 'change' } | { kind: 'delivered' } | { kind: 'broker' } | { kind: 'not-delivered' }
  | { kind: 'stopped' | 'did-not-go' | 'put-back' } | { kind: 'continue' | 'carrier'; edit?: boolean }
  | { kind: 'receipts'; costId: string; /** From one approval: only what it was based on. */ approval?: Approval } | { kind: 'clear-receipt'; receipt: Receipt; /** The dialog it was opened from. */ back: Open }
  | { kind: 'approve' | 'reopen' } | { kind: 'told'; id: string } | { kind: 'approval'; approval: Approval } | { kind: 'clear-name'; /** None: who agreed at the broker. */ costId: string | null; /** The approval it was opened from. */ approval?: Approval };
/** Opened from the page's own menu, whose item is gone when they close: the focus goes to the title. */
const FROM_MENU = ['not-delivered', 'not-needed', 'stopped', 'did-not-go', 'put-back', 'continue', 'carrier', 'reopen'];

/** What was typed on an event: a note, what a driver said, or a reason. */
const typed = (event?: RecoveryEvent) => event && !['NOTE', 'DRIVER_TOLD'].includes(event.kind) ? 'reason' : 'note';

/** One load recovery (LrNewScreen, LrFindScreen, LrWayScreen): who to call, the drivers asked, who has the load, the amounts, what happened and its history. */
export function LoadRecoveryPage({ data, options }: { data: RecoveryDetail; options: RecoveryOptions }) {
  const router = useRouter(), toast = useToast(), title = useRef<HTMLHeadingElement>(null), actions = useRef<HTMLDivElement>(null);
  const { recovery, offer, given, driving, earlier, stopped } = data, later = earlier.reduce((sum, one) => sum + (one.miles ?? 0), 0), putBack = data.can.putBack;
  const finding = recovery.status === 'FINDING', way = recovery.status === 'ON_THE_WAY', [open, setOpenAs] = useState<(Open & { row: RecoveryDetail['recovery'] }) | null>(null), [acting, setActing] = useState(false), [refreshing, startRefresh] = useTransition(), [error, setError] = useState(''), [stale, setStale] = useState(false), [done, setDone] = useState(0);
  const missing = useRef<HTMLHeadingElement>(null), [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const over = isOver(recovery.status), driver = recovery.driverName ?? 'The driver', [label, tone] = statusOf(recovery.status);
  // After an action the button that did it may be gone: focus goes to the page's title, and the toast says what happened.
  useEffect(() => { if (done) title.current?.focus(); }, [done]);
  // Until the page has the new version, a second action would be refused as someone else's change.
  const busy = acting || refreshing;
  const reload = () => { setOpen(null); setCopied(null); setError(''); setStale(false); startRefresh(() => router.refresh()); setDone(count => count + 1); };
  const finish = (says: string) => { toast({ title: says }); reload(); };
  const send = async (path: string, body: Record<string, unknown>, says: string) => { await mutate(`load-recoveries/${recovery.id}/${path}`, 'POST', body); finish(says); };
  /** Something is missing: the focus goes to the list that names it, instead of a dialog that can't go on. */
  function approve() { if (data.missing.length) { missing.current?.focus(); missing.current?.scrollIntoView({ block: 'center' }); } else setOpen({ kind: 'approve' }); }
  /** What is copied, with the time of the approval as this person reads it. */
  const words = () => copyText(data, iso => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)));
  async function copy() {
    setCopied(null);
    try { await navigator.clipboard.writeText(words()); setCopied('yes'); }
    catch { setCopied('no'); }
  }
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
    const from = open && 'driver' in open && open.menu ? open.driver.id : null, page = open && (FROM_MENU.includes(open.kind) && !('edit' in open && open.edit) || open.kind === 'price-miles' && open.menu);
    setOpen(null);
    if (page) requestAnimationFrame(() => title.current?.focus());
    if (open?.kind === 'amounts' && open.menu) requestAnimationFrame(() => actions.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus());
    if (from) requestAnimationFrame(() => document.getElementById(`asked-${from}`)?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus());
  }
  const menu: MenuEntry[] = [
    ...(data.can.reopen ? [{ label: 'Reopen the amounts', icon: RotateCcw, disabled: busy, onSelect: () => setOpen({ kind: 'reopen' }) }] : []),
    ...(data.can.editAmounts ? [{ label: 'Edit amounts', icon: PenLine, disabled: busy, onSelect: () => setOpen({ kind: 'amounts', menu: true }) }] : []),
    ...(!data.mine && !['NEW', 'NOT_NEEDED'].includes(recovery.status) ? [{ label: 'Become its recovery manager', icon: UserCheck, disabled: busy, onSelect: () => void act('manager', 'You are its recovery manager') }] : []),
    ...(finding ? [{ label: 'The broker found a carrier', icon: Truck, disabled: busy, onSelect: () => setOpen({ kind: 'carrier' }) }, { label: 'First driver can continue', icon: Play, disabled: busy, onSelect: () => setOpen({ kind: 'continue' }) }] : []),
    ...(way ? [{ label: driving ? 'First driver stopped again' : given?.kind === 'CARRIER' ? 'Carrier stopped too' : 'Recovery driver stopped too', icon: TriangleAlert, disabled: busy, onSelect: () => setOpen({ kind: 'stopped' }) }] : []),
    ...(way && given ? [{ label: given.kind === 'CARRIER' ? 'Carrier didn’t go' : 'Driver didn’t go', icon: UserX, disabled: busy, onSelect: () => setOpen({ kind: 'did-not-go' }) }] : []),
    ...(putBack ? [{ label: `Put back to ${statusOf(putBack.to)[0]}`, icon: Undo2, disabled: busy, onSelect: () => setOpen({ kind: 'put-back' }) }] : []),
    ...(finding || way ? [{ label: 'Mark as not delivered', icon: CircleX, danger: true, disabled: busy, onSelect: () => setOpen({ kind: 'not-delivered' }) }] : []),
    ...(data.can.notNeeded ? [{ label: 'Mark as not needed', icon: Ban, danger: true, disabled: busy, onSelect: () => setOpen({ kind: 'not-needed' }) }] : [])];
  const addPhone = !over && <Button size="sm" variant="outline" className="ml-2 max-sm:min-h-10" disabled={busy} onClick={() => setOpen({ kind: 'edit', focus: 'phone' })}>Add phone</Button>;
  const notNeeded = data.events.find(event => event.kind === 'NOT_NEEDED');
  // The first driver drove on and stopped again: the note and exact place were typed about the first stop.
  const again = recovery.firstStopProblem ? problemWords({ problem: recovery.firstStopProblem, problemReason: recovery.firstStopReason ?? null }) : null;
  const rows: Description[] = [
    { label: 'First driver', value: <>{driver} · {recovery.phone ? <Tel phone={recovery.phone} name={driver} /> : <span className="font-normal text-muted-foreground">No phone given {addPhone}</span>}</> },
    { label: 'Load number', value: recovery.loadNumber, emptyLabel: 'Not given' },
    { label: 'Problem', value: again ? <>{again}<span className="block text-xs font-normal text-muted-foreground">On the first stop: {lower(problemWords(recovery))}</span></> : problemWords(recovery) },
    ...(recovery.problem === 'ACCIDENT' ? [{ label: 'Claim', value: recovery.claimNumber ? <>{recovery.claimNumber}<span className="block text-xs font-normal text-muted-foreground">Check the claim’s rate cut and driver charge before adding one here.</span></> : null, emptyLabel: 'No claim number' }] : []),
    // While its details can change, Edit details empties the note; after that it can only be cleared, for good.
    { label: again ? 'Note on the first stop' : 'Note', value: recovery.note ? <><span className="whitespace-pre-wrap">{recovery.note}</span>{over && <Button size="sm" variant="ghost" className="ml-2 max-sm:min-h-10" aria-label="Clear the note under What happened" onClick={() => setOpen({ kind: 'clear' })}>Clear note</Button>}</> : null, emptyLabel: 'No note' },
    { label: 'Stopped at', value: recovery.firstStoppedAt ?? recovery.stoppedAt },
    { label: again ? 'Exact place of the first stop' : 'Exact place', value: recovery.exactPlace, emptyLabel: 'Not given' },
    { label: 'Truck and trailer', value: truckWords(recovery) },
    { label: 'MC', value: recovery.mc },
    { label: 'Broker', value: recovery.broker, emptyLabel: 'Not given' },
    { label: 'Dispatcher', value: recovery.dispatcher ?? (recovery.dispatcherRemoved ? 'A former dispatcher' : null), emptyLabel: 'No dispatcher' }];
  // A removed cost has no line of its own, so its receipts are opened from the step that added them.
  const leftReceipt = (event: RecoveryEvent) => event.kind === 'RECEIPT_ADDED' && data.receipts?.items.find(one => one.id === event.metadata.receiptId && !one.clearedAt && !data.money.costs.some(cost => cost.id === one.costId));
  const isNew = recovery.status === 'NEW', ways = { row: open?.row ?? recovery, onClose: close, onReload: reload, onSaved: finish };
  const finished = recovery.status === 'FINISHED', settling = recovery.status === 'AMOUNTS' || finished, leads = finding || settling;
  // Once the load ended, the amounts say its price and every mile driven; none are left.
  const priceMiles = !isNew && !settling && recovery.status !== 'NOT_NEEDED' && <PriceMilesCard drawn={!!data.route} row={recovery} offer={offer} earlier={earlier} busy={busy} onEdit={finding || way ? () => setOpen({ kind: 'price-miles' }) : undefined} />;
  const route = data.route && <RouteCard route={data.route} origin={recovery.origin} />;
  // While a driver is being found, What to offer says it all until there is a cost, the broker's money or an earlier driver.
  const amounts = (way || settling || finding && (earlier.length > 0 || data.money.costs.length > 0 || data.money.broker.answer === 'AGREED')) && <AmountsCard data={data} busy={busy} missingRef={missing} onEdit={field => setOpen({ kind: 'amounts', field })} onLoadNumber={() => setOpen({ kind: 'edit', focus: 'loadNumber' })} onApproval={approval => setOpen({ kind: 'approval', approval })} onClearName={costId => setOpen({ kind: 'clear-name', costId })} onReceipts={costId => setOpen({ kind: 'receipts', costId })} />;
  const told = finished && <DriverToldCard data={data} busy={busy} onOpen={id => setOpen({ kind: 'told', id })} />;
  // Once the load ended, its amounts are what is left to do, so they come first on a phone too.
  // Not needed keeps who agreed at the broker, so it can be cleared there too.
  const broker = (finding || way || recovery.status === 'NOT_NEEDED' && !!data.money.broker.agreedBy) && <BrokerCard broker={data.money.broker} at={recovery.broker} busy={busy} onOpen={() => setOpen({ kind: 'broker' })} mayClear={data.clearAgreedBy} onClearName={costId => setOpen({ kind: 'clear-name', costId })} />;
  const holder = given ? given.kind === 'CARRIER' ? <CarrierCard carrier={given} busy={busy} onEdit={way ? () => setOpen({ kind: 'carrier', edit: true }) : undefined} /> : <RecoveryDriverCard driver={given} busy={busy} onEdit={way ? () => setOpen({ kind: 'change' }) : undefined} />
    : driving && <DrivingCard row={recovery} driver={driving} busy={busy} onEdit={way ? () => setOpen({ kind: 'continue', edit: true }) : undefined} />;
  const has = given && holderName(given), before = earlier.length > 0 && <EarlierCard row={recovery} earlier={earlier} firstPayCents={data.firstPayCents} />;
  return <div className="space-y-6">
    <PageCrumb label={recovery.numberLabel} />
    <PageHeader headingRef={title} title={headingOf(recovery)} badge={<Badge label={label} tone={tone} />}
      meta={metaOf(recovery)}
      action={(isNew || finding || way || finished || menu.length > 0) && <div ref={actions} className="flex flex-wrap gap-2">
        {isNew && <Button disabled={busy} onClick={() => void act('start', 'Started. You are its recovery manager')}>{acting ? 'Starting…' : 'Start'}</Button>}
        {finding && <Button disabled={busy} onClick={() => setOpen({ kind: 'ask' })}><UserPlus aria-hidden="true" className="size-4" />Add a driver you asked</Button>}
        {way && <Button disabled={busy} onClick={() => setOpen({ kind: 'delivered' })}>Mark as delivered</Button>}
        {data.can.approve && <Button disabled={busy} onClick={approve}>Approve amounts</Button>}
        {finished && <Button disabled={busy} onClick={() => void copy()}><Copy aria-hidden="true" className="size-4" />Copy amounts</Button>}
        {menu.length > 0 && <DropdownMenu label="More actions" triggerIcon={Ellipsis} align="end" items={menu} />}</div>} />
    {recovery.status === 'NOT_NEEDED'
      ? <p className="text-sm text-muted-foreground">Marked as not needed{notNeeded && <> by {notNeeded.by ?? 'someone'}, <LocalTime iso={notNeeded.createdAt} format="dayTime" />{notNeeded.body && <>: {notNeeded.body}</>}</>}</p>
      : <Stepper steps={STEPS} current={stepOf(recovery.status)} done={recovery.status === 'FINISHED'} label="Where this load recovery is" />}
    <Refusal message={error} />
    {stale && <Button variant="outline" disabled={busy} onClick={reload}>Reload</Button>}
    <div role="status" className="empty:sr-only">{copied === 'yes' && <Alert tone="success" title="Copied"><p>Send it to whoever pays the drivers.</p></Alert>}{copied === 'no' && <Alert tone="danger" title="Not copied"><p>Your browser didn’t allow it. Select the text below and copy it yourself.</p></Alert>}</div>
    {copied === 'no' && <Textarea readOnly label="Amounts to copy" rows={8} value={words()} onFocus={event => event.currentTarget.select()} />}
    <RecoveryWarningList warnings={data.warnings} />
    <div className={isNew || priceMiles || holder || told ? `grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start${leads ? ' xl:grid-rows-[auto_1fr]' : ''}` : 'space-y-6'}>
      {settling && <div className="min-w-0 space-y-6"><ApprovalAlert data={data} />{told && <div className="xl:hidden">{told}</div>}{amounts}{before}</div>}
      {finding && <div className="min-w-0"><DriversAsked asked={data.asked} offer={offer} busy={busy} onGive={driver => setOpen({ kind: 'give', driver })} onAnswer={(driver, menu) => setOpen({ kind: 'answer', driver, menu })} onRemove={driver => setOpen({ kind: 'remove', driver, menu: true })} />{amounts && <div className="mt-6">{amounts}</div>}{before && <div className="mt-6">{before}</div>}</div>}
      {finding && <div className="min-w-0 space-y-6 xl:col-start-2 xl:row-span-2 xl:row-start-1">{priceMiles}{route}{broker}</div>}
      {/* Narrow, the estimate comes right after who has the load; wide, it leads the left column. Only one of the two is ever shown. */}
      {!finding && (holder || priceMiles || told || broker) && <div className={`min-w-0 space-y-6 ${settling ? 'xl:col-start-2 xl:row-span-2 xl:row-start-1' : 'xl:order-last'}`}>{told && <div className="max-xl:hidden">{told}</div>}{holder}{way && <div className="xl:hidden">{amounts}</div>}{priceMiles}{route}{broker}</div>}
      {isNew && <Card className="xl:order-last"><CardHeader title="Call first" /><CardBody className="space-y-3 text-sm leading-6">
        <p><strong className="font-semibold">{driver}</strong>, the driver · {recovery.phone ? <Tel phone={recovery.phone} name={driver} /> : <>no phone given {addPhone}</>}</p>
        {recovery.createdBy && <><p><strong className="font-semibold">{recovery.createdBy}</strong>, who reported it</p><p className="text-muted-foreground">{firstName(recovery.createdBy)} typed these details.</p></>}
        <p className="text-muted-foreground">Press Start to work on it. If {recovery.driverName ? firstName(recovery.driverName) : 'the driver'} can go on without help, choose Mark as not needed.</p>
      </CardBody></Card>}
      <div className="min-w-0 space-y-6">
        {way && <div className="max-xl:hidden">{amounts}</div>}
        {!leads && before}
        <Card><CardHeader title="What happened" actions={!over && <Button size="sm" variant="outline" className="max-sm:min-h-10" disabled={busy} onClick={() => setOpen({ kind: 'edit' })}><PenLine aria-hidden="true" className="size-4" />Edit details</Button>} />
          <CardBody><DescriptionList layout="rows" items={rows} /></CardBody></Card>
        <Card><CardHeader title="History" actions={<Button size="sm" variant="outline" className="max-sm:min-h-10" onClick={() => setOpen({ kind: 'note' })}><Plus aria-hidden="true" className="size-4" />Add note</Button>} />
          <CardBody><Timeline items={data.events.map(event => ({ id: event.id, title: eventTitle(event),
            meta: <>{event.by ?? 'Someone'}{event.kind === 'REPORTED' && event.by && recovery.createdByRole && `, ${roleLabel(recovery.createdByRole)}`} · <LocalTime iso={event.createdAt} format="dayTime" />{event.kind === 'NOTE' && <> · {event.shared ? 'Dispatch, team leads and Safety can see this' : 'Only recovery managers, the GM and administrators'}</>}
              {event.clearable && <> <Button size="sm" variant="ghost" className="max-sm:min-h-10" aria-label={`Clear ${typed(event)}: ${eventTitle(event)}, ${event.by ?? 'someone'}`} onClick={() => setOpen({ kind: 'clear', event })}>Clear {typed(event)}</Button></>}{event.someoneElse && <> · {ASK_SOMEONE_ELSE}</>}{(left => left && <> <Button size="sm" variant="ghost" className="max-sm:min-h-10" aria-label={`Open receipts: ${eventTitle(event)}`} onClick={() => setOpen({ kind: 'receipts', costId: left.costId })}>Open receipts</Button></>)(leftReceipt(event))}</>,
            body: event.clearedAt ? <span className="text-muted-foreground">{typed(event) === 'reason' ? 'Reason' : 'Note'} cleared by {event.clearedBy ?? 'someone'}, <LocalTime iso={event.clearedAt} format="dayTime" />{event.clearReason && <span className="block">Why: {event.clearReason}</span>}</span>
              : ['NOTE_CLEARED', 'RECEIPT_CLEARED'].includes(event.kind) && event.body ? `Why: ${event.body}` : event.body ?? eventDetail(event) }))} /></CardBody></Card>
      </div>
    </div>
    {open?.kind === 'edit' && <EditDetailsDialog row={recovery} options={options} focus={open.focus} onClose={() => setOpen(null)} onReload={reload} onSaved={finish} />}
    {open?.kind === 'amounts' && <EditAmounts data={data} field={open.field} onClose={close} onReload={reload} onSaved={finish} />}
    {open?.kind === 'price-miles' && <PriceMilesDialog {...ways} stretch={data.stretch} route={data.route ?? null} had={!!given || later > 0 || earlier.length > 0} later={later} last={recovery.firstStoppedAt ? stopped.name ?? 'the last driver' : null} />}
    {open?.kind === 'ask' && <AskedDriverDialog {...ways} options={options} offer={offer} />}
    {open?.kind === 'answer' && <AskedDriverDialog {...ways} options={options} offer={offer} driver={open.driver} />}
    {open?.kind === 'give' && <GiveLoadDialog {...ways} options={options} offer={offer} driver={open.driver} stopped={stopped} onPriceMiles={() => setOpen({ kind: 'price-miles' })} />}
    {open?.kind === 'change' && given && <ChangeDriverDialog {...ways} options={options} offer={offer} driver={given} stopped={stopped} />}
    {open?.kind === 'broker' && <BrokerDialog {...ways} broker={data.money.broker} />}
    {open?.kind === 'delivered' && <DeliveredDialog {...ways} />}
    {open?.kind === 'not-delivered' && <NotDeliveredDialog {...ways} offer={offer} driver={given} later={later} />}
    {open?.kind === 'stopped' && <StoppedDialog {...ways} offer={offer} driver={given} others={later} />}
    {open?.kind === 'continue' && <ContinueDialog {...ways} options={options} stopped={stopped} driving={open.edit ? driving : null} />}
    {open?.kind === 'carrier' && <CarrierDialog {...ways} offer={offer} carrier={open.edit ? given : null} onPriceMiles={() => setOpen({ kind: 'price-miles', menu: true })} />}
    {open?.kind === 'did-not-go' && given && <AskDialog title={`${given.name ?? 'The driver'} didn’t go?`} submit="Find another driver" sending="Saving…" onClose={close} onReload={reload}
      onSend={form => send(`drivers/${given.id}/did-not-go`, { version: ways.row.version, reason: form.reason }, `${given.name ?? 'The driver'} didn’t go. Find another driver`)}
      description={`Use this only if ${has} never drove with the load. ${has} gets no miles and no ${given.kind === 'CARRIER' ? 'price' : 'pay'} here, and this goes back to Finding a driver.`}>
      <Textarea name="reason" label="Why" rows={2} required maxLength={300} hint="No medical details." />
    </AskDialog>}
    {open?.kind === 'put-back' && putBack?.blockedBy && <Dialog open size="sm" focusTitle title={`Put it back to ${statusOf(putBack.to)[0]}?`} onClose={close} actions={<Button asChild><Link href={`/load-recovery/${putBack.blockedBy.id}`}>Open {putBack.blockedBy.numberLabel}</Link></Button>}>
      <Alert tone="danger" title={`${putBack.blockedBy.name} is now on ${putBack.blockedBy.numberLabel}`}><p>So this can’t go back to {statusOf(putBack.to)[0]}. Open {putBack.blockedBy.numberLabel} to see who has {firstName(putBack.blockedBy.name)}.</p></Alert></Dialog>}
    {open?.kind === 'put-back' && putBack && !putBack.blockedBy && <AskDialog title={`Put it back to ${statusOf(putBack.to)[0]}?`} submit="Put it back" sending="Saving…" onClose={close} onReload={reload}
      onSend={form => send('put-back', { version: ways.row.version, reason: form.reason }, `${recovery.numberLabel} put back`)}
      description="For a load marked as delivered or not delivered by mistake, before the amounts are approved. When it ends again, check the miles, the pay and who pays what. A message the Load recovery group already got stays, so tell the group yourself.">
      <Textarea name="reason" label="Why" rows={2} required maxLength={300} hint="No medical details." />
    </AskDialog>}
    {open?.kind === 'approve' && <ApproveDialog {...ways} data={data} />}
    {open?.kind === 'reopen' && <ReopenDialog {...ways} />}
    {open?.kind === 'told' && <ToldDialog {...ways} data={data} id={open.id} />}
    {open?.kind === 'approval' && <ApprovalDialog data={data} approval={open.approval} onClose={close} onClearName={costId => setOpen({ kind: 'clear-name', costId, approval: open.approval })} onReceipts={costId => setOpen({ kind: 'receipts', costId, approval: open.approval })} />}
    {open?.kind === 'receipts' && data.receipts && <ReceiptsDialog {...ways} data={open.approval ? asApproved(data, open.approval) : data} costId={open.costId} onClose={open.approval ? () => setOpen({ kind: 'approval', approval: open.approval! }) : close} onClear={receipt => setOpen({ kind: 'clear-receipt', receipt, back: open })} />}
    {open?.kind === 'clear-receipt' && <ClearReceiptDialog {...ways} receipt={open.receipt} onClose={() => setOpen(open.back)} />}
    {open?.kind === 'clear-name' && <AskDialog title={open.costId ? 'Clear this cost’s name?' : 'Clear who agreed at the broker?'} submit="Clear name" sending="Clearing…" danger onClose={open.approval ? () => setOpen({ kind: 'approval', approval: open.approval! }) : close} onReload={reload}
      onSend={form => send(`${open.costId ? `costs/${open.costId}` : 'broker'}/clear-name`, { reason: form.reason }, 'Name cleared')}
      description={`The name is removed for good, also in the approvals. ${open.costId ? 'The amount and who pays it stay.' : 'What the broker agreed to and when stay.'} The history says you cleared it.`}>
      <Textarea name="reason" label="Why" rows={2} required maxLength={300} hint="Don’t repeat the name." />
    </AskDialog>}
    {open?.kind === 'remove' && <AskDialog title={`Remove ${open.driver.name ?? 'this driver'}?`} submit="Remove" sending="Removing…" danger onClose={close} onReload={reload}
      onSend={() => send(`drivers/${open.driver.id}/remove`, { version: ways.row.version }, `${open.driver.name ?? 'The driver'} removed`)} description="This driver won’t show under Drivers asked any more. The history keeps who was asked and what they wanted.">{null}</AskDialog>}
    {open?.kind === 'not-needed' && <AskDialog title={`Mark ${recovery.numberLabel} as not needed?`} submit="Mark as not needed" sending="Marking…" danger onClose={close} onReload={reload}
      onSend={form => send('not-needed', { version: ways.row.version, reason: form.reason }, `${recovery.numberLabel} marked as not needed`)}
      description={`Use this when nobody else was needed and there are no costs. To follow the load until it is delivered, ${isNew ? 'press Start, then ' : ''}choose First driver can continue. This is final and can’t be undone. If the driver stops again, start a new one.`}>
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
