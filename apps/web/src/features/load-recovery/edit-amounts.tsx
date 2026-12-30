'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Plus, Route, Trash2 } from 'lucide-react';
import { PageCrumb, useUnsavedChanges } from '@/components/shell-context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, RadioGroup, Select } from '@/components/ui/field';
import { PendingHint } from '@/components/ui/pending-hint';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/workspace-ui';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { ANSWERED_AT, ASKED_AT, Balance, CUT_FROM, EXTRA_ONLY, getsWords, Lines, whyNot, workedOut, YOUR_TIME, type LineItem } from './amounts';
import { fieldId, nameOf } from './approved';
import { MapCredit, StretchDialog } from './estimate';
import { isStale, Refusal } from './form';
import { useAsk } from './parts';
import { amountsBody, amountsForm, amountsProblems, choiceKey, choiceOf, COST_KINDS, costLabel, hadLoad, holderName, isDriving, isPart, localText, milesWords, money, nameless, receiptsWords, type About, type AmountsForm, type Broker, type BrokerForm, type CostForm, type DriverAmounts, type RecoveryDetail, type RecoveryDriver, type Who, type Worked } from './types';

const PAIR = 'grid gap-4 sm:grid-cols-2', ROW = 'grid gap-4 border-t border-border pt-4 first:border-t-0 first:pt-0 sm:grid-cols-3', MOST_COSTS = 20;
const SAID = [{ value: 'NOT_ASKED', label: 'Not asked' }, { value: 'ASKED', label: 'Asked, no answer yet', description: 'Not counted in the amounts.' }, { value: 'AGREED', label: 'Agreed' }, { value: 'REFUSED', label: 'Refused' }];
const noChange = () => () => {};
/** Fields of one row stand on one line whatever is above them; one with an error under it starts them all at the top. */
const level = (wrong: unknown) => wrong ? ROW : `${ROW} sm:items-end`;
/** A small amount beside who pays or gets it. */
const Beside = ({ label, cents }: { label: string; cents: number }) => <div className="self-end text-sm leading-6"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold tabular-nums">{money(cents)}</p></div>;

/** Edit amounts (LrEditScreen): the price and miles, each driver's pay, the costs and the broker's money. Every amount beside it is the API's answer. */
export function EditAmounts(props: { data: RecoveryDetail }) {
  // As it was opened: a page refreshed behind the form must be refused, not overwritten.
  const [data] = useState(props.data);
  const { recovery, money: saved } = data, drivers = hadLoad(data), home = `/load-recovery/${recovery.id}`;
  const router = useRouter(), toast = useToast(), page = useRef<HTMLFormElement>(null), result = useRef<HTMLHeadingElement>(null), retried = useRef(false), made = useRef(0);
  const [start] = useState(() => amountsForm(data)), [form, setForm] = useState(start), [errors, setErrors] = useState<Record<string, string>>({}), [pending, setPending] = useState(false), [done, setDone] = useState(false), [error, setError] = useState(''), [stale, setStale] = useState(false), [focus, setFocus] = useState({ on: '', turn: 0 });
  const [worked, ask, failure, again] = useAsk<Worked>(`load-recoveries/${recovery.id}/amounts/calculate`, { start: saved, keep: true }), amounts = worked?.amounts ?? null;
  // The server doesn't know the reader's time zone, so saved times show once the page runs in their browser.
  const here = useSyncExternalStore(noChange, () => true, () => false), moment = (typed: string | null, iso: string | null) => typed ?? (here ? localText(iso) : '');
  const changed = JSON.stringify(form) !== JSON.stringify(start);
  // What is typed can't be read yet; the load changed, which only a reload helps; or the answer never came.
  const reading = failure instanceof ApiError && failure.status === 400, moved = isStale(failure), outdated = stale || moved;
  useUnsavedChanges(changed && !pending && !done && !outdated, 'Leave without saving these amounts?');
  useEffect(() => { if (focus.turn) page.current?.querySelector<HTMLElement>(focus.on)?.focus(); }, [focus]);
  // A link from what is missing before approving opens on its field.
  useEffect(() => { if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.focus(); }, []);
  // Try again goes away once it works, so the keyboard moves to what it brought.
  useEffect(() => { if (!failure && retried.current) { retried.current = false; if (document.activeElement === document.body) result.current?.focus(); } }, [failure]);
  // The estimate behind the last driver's miles: the saved one, or one just used; saving names only a new one.
  const { stretch } = data, stopped = drivers.find(driver => driver.id === stretch?.driverId), [estimating, setEstimating] = useState(false);
  /** What the split was worked out from: the whole trip, and the miles of everyone who stopped before. */
  const splitFrom = (now: AmountsForm) => JSON.stringify([now.wholeMiles, stopped && now.milesDriven, now.drivers.filter((driver, index) => driver.id !== stopped?.id && drivers[index].outcome === 'STOPPED').map(driver => driver.miles)]);
  const [used, setUsed] = useState({ id: null as string | null, miles: (stopped ?? recovery).milesFrom === 'MAP' ? String(stopped ? stopped.miles : recovery.milesDriven) : null, from: splitFrom(start) });
  const focusOn = (on: string) => setFocus(now => ({ on, turn: now.turn + 1 }));

  /** Every change is worked out again; a field that was wrong is only said to be right once it is. */
  function change(next: AmountsForm) {
    setForm(next); ask({ version: recovery.version, ...amountsBody(next, saved.broker) });
    if (Object.keys(errors).length) { const wrong = amountsProblems(next, data, shownKeys()); setErrors(now => Object.fromEntries(Object.entries(now).filter(([name]) => wrong[name]))); }
  }
  const receiptsOf = (id: string | null | undefined) => id && receiptsWords(data.receipts?.items.filter(receipt => receipt.costId === id) ?? [], false);
  const set = (over: Partial<AmountsForm>) => change({ ...form, ...over });
  const setDriver = (id: string, over: Partial<DriverAmounts>) => set({ drivers: form.drivers.map(driver => driver.id === id ? { ...driver, ...over } : driver) });
  const setCost = (key: string, over: Partial<CostForm>) => set({ costs: form.costs.map(cost => cost.key === key ? { ...cost, ...over } : cost) });
  const setBroker = (over: Partial<BrokerForm>) => set({ broker: { ...form.broker, ...over } });
  const setChoice = (key: string, now: { who: Who; reason: string }, over: Partial<{ who: Who; reason: string }>) => set({ choices: { ...form.choices, [key]: { ...now, ...over } } });

  // An amount for someone to choose about: those that are zero aren't asked, or kept.
  const sums: Record<string, number> = {};
  for (const one of amounts ? [...amounts.people.slice(1), ...amounts.carriers] : []) { if (one.extraCents) sums[choiceKey(one.extraCents > 0 ? 'EXTRA' : 'SAVED', one.id)] = Math.abs(one.extraCents); if ('emptyCents' in one && one.emptyCents) sums[choiceKey('EMPTY', one.id)] = one.emptyCents; }
  if (amounts?.broker.addedCents) sums.BROKER = amounts.broker.addedCents;
  if (amounts?.broker.leftCents) sums.BROKER_LEFT = amounts.broker.leftCents;
  if (amounts?.nobodyDrove?.leftCents) sums.NOBODY_DROVE = amounts.nobodyDrove.leftCents;
  function shownKeys() { return Object.keys(sums); }

  const name = (who: Who) => nameOf(data, who), sam = name('FIRST'), mine = drivers.filter(driver => driver.kind === 'RECOVERY'), one = (driver: RecoveryDriver) => ({ value: driver.id, label: driver.name ?? 'A former driver' });
  const payers = (without?: string) => [{ value: 'FIRST', label: 'First driver' }, { value: 'COMPANY', label: 'Company' }, { value: 'OWNER', label: 'Truck owner' }, ...mine.filter(driver => driver.outcome === 'STOPPED' && driver.id !== without).map(one)];
  const receivers = (without?: string, first = 'First driver') => [{ value: 'FIRST', label: first }, { value: 'COMPANY', label: 'Company' }, ...mine.filter(driver => driver.id !== without).map(one)];
  /** A field by its name: its id, what is wrong with it, and nothing filled in by the browser. */
  const at = (field: string) => ({ name: field, id: fieldId(field), error: errors[field], width: 'full' as const });
  const typed = (field: string, value: string, onType: (value: string) => void, more: { most?: number; numbers?: boolean } = {}) => ({ ...at(field), value, onChange: (event: React.ChangeEvent<HTMLInputElement>) => onType(event.target.value), maxLength: more.most ?? 20, autoComplete: 'off', inputMode: more.numbers === false ? undefined : more.most === 7 ? 'numeric' as const : 'decimal' as const });
  const whyField = (field: string, value: string, onType: (value: string) => void, label = 'Why not the first driver?') => <Input label={label} {...typed(field, value, onType, { most: 300, numbers: false })} hint="No medical details." required />;
  /** Who pays or gets one worked-out amount, how much, and why when it isn't the first driver. */
  function chooser(about: About, driverId: string, label: string, verb: 'pays' | 'gets') {
    const key = choiceKey(about, driverId), cents = sums[key], now = choiceOf(form, about, driverId);
    if (!cents) return null;
    return <><Select label={label} {...at(`who ${key}`)} value={now.who} options={(verb === 'pays' ? payers : receivers)(driverId)} onChange={event => setChoice(key, now, { who: event.target.value })} /><Beside label={`${name(now.who)} ${verb}`} cents={cents} />
      {now.who !== 'FIRST' && <div className="sm:col-span-3">{whyField(`why ${key}`, now.reason, reason => setChoice(key, now, { reason }))}</div>}</>;
  }
  /** What is left over: it has no usual receiver, so it is asked. */
  function leftover(about: 'BROKER_LEFT' | 'NOBODY_DROVE', label: string) {
    const now = choiceOf(form, about);
    return <div className={PAIR}><Select label={label} {...at(`who ${about}`)} hint={now.who ? undefined : 'You can save the draft without it.'} placeholder="Choose who gets it" value={now.who} options={receivers()} onChange={event => setChoice(about, now, { who: event.target.value })} />
      {now.who && now.who !== 'FIRST' && whyField(`why ${about}`, now.reason, reason => setChoice(about, now, { reason }))}</div>;
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (pending || done || outdated) return;
    const wrong = amountsProblems(form, data, shownKeys());
    // A day without a time reads as empty, so only the browser knows something was typed.
    for (const field of page.current?.querySelectorAll<HTMLInputElement>('[type="datetime-local"]') ?? []) if (field.validity.badInput) wrong[field.name] = 'Type both the day and the time.';
    setErrors(wrong); setError('');
    if (Object.keys(wrong).length) { focusOn('[aria-invalid="true"]'); return; }
    setPending(true);
    try { await mutate(`load-recoveries/${recovery.id}/amounts`, 'PATCH', { version: recovery.version, ...amountsBody(form, saved.broker), estimateId: used.id }); setDone(true); toast({ title: 'Amounts saved' }); router.push(home); router.refresh(); }
    catch (failure) { setStale(isStale(failure)); setError(errorMessage(failure, 'It couldn’t be saved. Your entries are kept. Try again.')); }
    finally { setPending(false); }
  }
  function removeCost(cost: CostForm) { set({ costs: form.costs.filter(other => other.key !== cost.key) }); focusOn('#new-cost'); }
  function newCost() { const key = `new-${++made.current}`; set({ costs: [...form.costs, { key, id: '', kind: 'TOW', name: '', amount: '', who: 'FIRST', reason: '' }] }); focusOn(`[name="kind ${key}"]`); }

  /** Under the last driver's miles, while they are the map's. */
  const byMap = (value: string) => value !== used.miles ? undefined : splitFrom(form) === used.from ? 'Estimated by map. You can change it.' : 'The whole trip or another driver’s miles changed. Estimate miles again, or type the miles.';
  const miles = [form.milesDriven, ...form.drivers.map(driver => driver.miles)], driving = drivers.find(driver => isDriving(recovery, driver)), first = amounts?.people[0];
  const sumHint = worked && worked.milesOff !== null ? whyNot(data, worked, miles) : amounts && !driving && !data.driving && recovery.status === 'AMOUNTS' && recovery.deliveredAt && drivers.length > 0 ? `${miles.join(' + ')} is the whole trip.` : undefined;
  const others: LineItem[] = amounts ? [...amounts.people.slice(1).map(person => ({ key: person.id, label: `${name(person.id)} ${getsWords(person)}`, amount: money(Math.abs(person.getsCents)), total: true })), ...amounts.carriers.map(carrier => ({ key: carrier.id, label: `${name(carrier.id)}, paid by the broker`, amount: money(carrier.priceCents), total: true })),
    { label: 'Company pays', amount: money(amounts.companyPaysCents), total: true }, ...(amounts.companyGetsCents ? [{ label: amounts.companyGetsCents === amounts.companyKeepsCents ? 'Company keeps' : 'Company gets', amount: money(amounts.companyGetsCents), total: true }] : []), ...(amounts.ownerPaysCents ? [{ label: 'Truck owner pays', amount: money(amounts.ownerPaysCents), total: true }] : []),
    ...(amounts.notYet ? [{ label: 'Pay for the miles left', detail: `${milesWords(amounts.notYet.miles)}, no driver yet`, amount: money(amounts.notYet.payCents), total: true }] : []), ...(amounts.undecidedCents ? [{ label: 'Nobody chosen yet', amount: money(amounts.undecidedCents), total: true }] : [])] : [];
  const { broker } = form, theirs: Broker = saved.broker, cover = choiceOf(form, 'BROKER'), gone = amounts?.nobodyDrove;
  const unread = !failure ? null : reading ? 'Finish typing to see who gets what.' : moved ? `${errorMessage(failure)} Reloading clears what you typed here.` : 'The amounts couldn’t be worked out. Your entries are kept.';
  return <div className="space-y-6">
    <PageCrumb label="Edit amounts" parent={{ label: recovery.numberLabel, href: home }} />
    <PageHeader title="Edit amounts" description={`${recovery.numberLabel} · ${sam}${recovery.truckNumber ? `, Truck ${recovery.truckNumber}` : ''}. Nothing is final until you approve.`} />
    <form ref={page} noValidate onSubmit={save} className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <div className="min-w-0 space-y-6">
          <Card><CardHeader title="Price and miles" /><CardBody className="space-y-4">
            <div className={PAIR}><Input label="Load’s price" {...typed('price', form.price, price => set({ price }))} /><Input label="Whole trip, miles" {...typed('wholeMiles', form.wholeMiles, wholeMiles => set({ wholeMiles }), { most: 7 })} /></div>
            {/* The hint is above one field of the pair: both stand on one line unless one is wrong. */}
            <div className={Object.keys(errors).some(field => field === 'milesDriven' || field.startsWith('miles ')) ? PAIR : `${PAIR} sm:items-end`}><Input label={data.driving && recovery.status === 'ON_THE_WAY' ? `Miles ${sam} drove before the stop` : `Miles ${sam} drove`} {...typed('milesDriven', form.milesDriven, milesDriven => set({ milesDriven }), { most: 7 })} hint={stopped ? undefined : byMap(form.milesDriven)} />
              {form.drivers.map((driver, index) => !isDriving(recovery, drivers[index]) && <Input key={driver.id} label={`Miles ${name(driver.id)} drove`} {...typed(`miles ${driver.id}`, driver.miles, value => setDriver(driver.id, { miles: value }), { most: 7 })} hint={driver.id === stopped?.id ? byMap(driver.miles) : undefined} />)}</div>
            {stretch && <div className="space-y-3"><Button type="button" size="sm" variant="outline" className="max-sm:min-h-10" aria-label={`Estimate miles ${stopped ? holderName(stopped) : sam} drove`} onClick={() => setEstimating(true)}><Route aria-hidden="true" className="size-4" />Estimate miles</Button>{used.miles !== null && <MapCredit />}</div>}
            <p role="status" className="text-sm leading-6 text-muted-foreground empty:sr-only">{sumHint}</p>
            {(driving ?? data.driving) && recovery.status === 'ON_THE_WAY' && <p className="text-sm leading-6 text-muted-foreground">{driving ? holderName(driving) : sam} is driving the miles left.</p>}
          </CardBody></Card>
          {form.drivers.map((driver, index) => {
            const row = drivers[index], carrier = row.kind === 'CARRIER', part = isPart(recovery, row), title = `${carrier ? 'Price of' : 'Pay for'} ${name(driver.id)}`, result = amounts && [...amounts.people, ...amounts.carriers].find(item => item.id === driver.id);
            const hint = [result && `Pay by miles is ${money(result.byMilesCents)}.`, part && row.agreedCents !== null && `${money(row.agreedCents)} was agreed.`].filter(Boolean).join(' ') || undefined, extra = (result?.extraCents ?? 0) < 0 ? chooser('SAVED', driver.id, 'Who gets what was saved', 'gets') : chooser('EXTRA', driver.id, 'Who pays the extra pay', 'pays');
            return <Card key={driver.id} role="group" aria-label={title}><CardHeader title={title} description={carrier ? 'The broker pays it from the load’s price.' : undefined} /><CardBody className="space-y-4">
              <div className={level(errors[`pay ${driver.id}`])}><Input label={part ? carrier ? 'Price for the miles it drove' : 'Pay for the miles they drove' : carrier ? 'Price' : 'Pay agreed'} hint={hint} {...typed(`pay ${driver.id}`, driver.pay, pay => setDriver(driver.id, { pay }))} required />{extra}</div>
              {!carrier && <><div className={level(errors[`emptyMiles ${driver.id}`] || errors[`emptyRate ${driver.id}`])}>
                <Input label="Empty miles" optional {...typed(`emptyMiles ${driver.id}`, driver.emptyMiles, emptyMiles => setDriver(driver.id, { emptyMiles }), { most: 7 })} /><Input label="Pay per empty mile" optional {...typed(`emptyRate ${driver.id}`, driver.emptyRate, emptyRate => setDriver(driver.id, { emptyRate }))} />
                {sums[choiceKey('EMPTY', driver.id)] > 0 && <div className="grid gap-4 sm:col-span-3 sm:grid-cols-3">{chooser('EMPTY', driver.id, 'Who pays the empty miles', 'pays')}</div>}</div>
                <div className={ROW}><Input label="Company keeps, %" optional hint={part ? 'Of the pay for the miles they drove.' : 'Of the pay agreed.'} {...typed(`keeps ${driver.id}`, driver.keeps, keeps => setDriver(driver.id, { keeps }), { most: 4 })} />{result && 'keptCents' in result && result.keptCents > 0 && <Beside label="Company keeps" cents={result.keptCents} />}</div></>}
            </CardBody></Card>; })}
          <Card><CardHeader className="sm:flex-nowrap" title="Costs" description="The first driver pays every cost unless you choose someone else. For two payers, add two lines." actions={<Button id="new-cost" type="button" size="sm" variant="outline" className="max-sm:min-h-10" disabled={form.costs.length >= MOST_COSTS} onClick={newCost}><Plus aria-hidden="true" className="size-4" />Add a cost</Button>} />
            <CardBody className="space-y-4">{form.costs.length === 0 && <p className="text-sm leading-6 text-muted-foreground">No costs yet.</p>}
              {form.costs.map((cost, index) => <div key={cost.key} role="group" aria-label={`Cost ${index + 1}: ${costLabel(cost)}`} className={ROW}>
                <p className="text-sm font-semibold sm:col-span-3">Cost {index + 1}: {costLabel(cost)}</p>
                <Select label="Kind" {...at(`kind ${cost.key}`)} value={cost.kind} options={COST_KINDS} onChange={event => setCost(cost.key, { kind: event.target.value })} />
                <Select label="Who pays" {...at(`payer ${cost.key}`)} value={cost.who} options={payers()} onChange={event => setCost(cost.key, { who: event.target.value })} />
                <Input label="Amount" {...typed(`amount ${cost.key}`, cost.amount, amount => setCost(cost.key, { amount }))} required />
                {cost.kind === 'OTHER' && <div className="sm:col-span-3"><Input label="What is it?" {...typed(`name ${cost.key}`, cost.name, value => setCost(cost.key, { name: value }), { most: 60, numbers: false })} required /></div>}
                {cost.who !== 'FIRST' && <div className="sm:col-span-3">{whyField(`reason ${cost.key}`, cost.reason, reason => setCost(cost.key, { reason }))}</div>}
                <div className="sm:col-span-3"><Button type="button" size="sm" variant="ghost" className="max-sm:min-h-10" aria-label={`Remove cost ${index + 1}: ${costLabel(cost)}`} onClick={() => removeCost(cost)}><Trash2 aria-hidden="true" className="size-4" />Remove</Button>{receiptsOf(cost.id) && <span className="ml-2 text-xs text-muted-foreground">{receiptsOf(cost.id)}</span>}</div>
              </div>)}
              {form.costs.length >= MOST_COSTS && <p className="text-sm leading-6 text-muted-foreground">A load recovery has up to {MOST_COSTS} costs. Put small ones together.</p>}
              {data.receipts && form.costs.length > 0 && <p className="text-sm leading-6 text-muted-foreground">After you save, add receipts under each cost on the load’s page: a PDF or photos, up to {data.receipts.most} for each cost. Cover bank and card numbers and medical details first. No broker papers.</p>}</CardBody></Card>
          {gone && <Card><CardHeader title={`Not delivered, ${milesWords(gone.miles)} nobody drove`} /><CardBody className="space-y-4">
            <Lines items={[{ label: `Pay for the ${milesWords(gone.miles)} nobody drove`, amount: money(gone.payCents) }, ...(gone.offCents ? [{ label: CUT_FROM, amount: `−${money(gone.offCents)}` }] : []), { label: 'The broker still pays', amount: money(gone.leftCents), total: true }]} />
            {gone.leftCents > 0 ? leftover('NOBODY_DROVE', `The ${money(gone.leftCents)} the broker still pays goes to`) : null}
            <p className="text-sm leading-6 text-muted-foreground">What the broker won’t pay is a cost: Broker’s rate cut.</p></CardBody></Card>}
          <Card><CardHeader title="More money from the broker" /><CardBody className="space-y-4">
            <RadioGroup name="answer" label="What did the broker say?" options={SAID} value={broker.answer} onChange={answer => setBroker({ answer: answer as Broker['answer'] })} />
            {broker.answer !== 'NOT_ASKED' && <div className={PAIR}>
              <Input label="You asked for" hint={EXTRA_ONLY} optional={broker.answer !== 'ASKED'} {...typed('asked', broker.asked, asked => setBroker({ asked }))} />
              {broker.answer === 'AGREED' && <><Input label="They agreed to" hint={EXTRA_ONLY} {...typed('agreed', broker.agreed, agreed => setBroker({ agreed }))} required /><Input label="Who agreed" {...typed('agreedBy', broker.agreedBy, agreedBy => setBroker({ agreedBy }), { most: 120, numbers: false })} required={!nameless(data.money.broker)} optional={nameless(data.money.broker)} hint={nameless(data.money.broker) ? 'The name was cleared. You can leave this empty.' : undefined} /></>}
              {broker.answer === 'ASKED' ? <Input type="datetime-local" label={ASKED_AT} hint={YOUR_TIME} {...at('askedAt')} value={moment(broker.askedAt, theirs.askedAt)} onChange={event => setBroker({ askedAt: event.target.value })} required />
                : <Input type="datetime-local" label={ANSWERED_AT} hint={YOUR_TIME} {...at('answeredAt')} value={moment(broker.answeredAt, theirs.answeredAt)} onChange={event => setBroker({ answeredAt: event.target.value })} required />}</div>}
            {broker.answer === 'AGREED' && !!sums.BROKER && <><Select label="Who gets it" {...at('who BROKER')} value={cover.who} options={receivers(undefined, 'Pays the first driver’s costs first')} onChange={event => setChoice('BROKER', cover, { who: event.target.value })}
              hint={cover.who === 'FIRST' && amounts && first ? `Pays ${money(amounts.broker.coversCents)} of ${sam}’s ${money(first.costsCents)} costs. ${amounts.broker.leftCents ? `${money(amounts.broker.leftCents)} is left.` : 'Nothing is left.'}` : undefined} />
              {cover.who !== 'FIRST' && whyField('why BROKER', cover.reason, reason => setChoice('BROKER', cover, { reason }))}
              {!!sums.BROKER_LEFT && leftover('BROKER_LEFT', `The ${money(sums.BROKER_LEFT)} goes to`)}</>}
          </CardBody></Card>
        </div>
        <Card><CardHeader title="With these changes" headingRef={result} /><CardBody className="space-y-4">
          {!unread && amounts && first ? <><div><Lines items={workedOut(data, first)} /><Lines items={others} /></div><Balance amounts={amounts} long /></> : <p className="text-sm leading-6 text-muted-foreground">{unread ?? whyNot(data, { milesOff: worked?.milesOff ?? null }, miles)}</p>}
          {!!unread && !reading && !moved && <Button type="button" size="sm" variant="outline" className="max-sm:min-h-10" onClick={() => { retried.current = true; again(); }}>Try again</Button>}
        </CardBody></Card>
      </div>
      <Refusal message={error} reload={stale} />
      <div className="sticky bottom-24 z-20 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card px-4 py-3 shadow-md sm:px-5">
        <span className="text-sm" role="status">{!unread && first ? <>{sam} {getsWords(first)} <strong className="font-semibold tabular-nums">{money(Math.abs(first.getsCents))}</strong></> : reading || !unread ? unread ?? 'Nothing worked out yet' : moved ? 'This load changed' : 'Amounts not worked out'}</span>
        <div className="flex flex-wrap gap-2">{outdated ? <Button type="button" onClick={() => window.location.reload()}>Reload</Button> : <><Button asChild variant="outline"><Link href={home}>Cancel</Link></Button>
          <Button type="submit" disabled={pending || done}>{pending || done ? 'Saving…' : 'Save draft'}</Button></>}</div>
      </div>
      <PendingHint pending={pending} />
    </form>
    {estimating && stretch && <StretchDialog row={recovery} stretch={stretch} who={stopped ? holderName(stopped) : sam} onClose={() => setEstimating(false)} onReload={() => window.location.reload()}
      splitOf={async estimate => (await mutate<Worked>(`load-recoveries/${recovery.id}/amounts/calculate`, 'POST', { version: recovery.version, ...amountsBody(form, saved.broker), estimateId: estimate.id }))?.split ?? null}
      onUse={(estimate, split) => { const now = String(split.miles), wholeMiles = split.total === null ? String(split.whole) : form.wholeMiles; setUsed({ id: estimate.id, miles: now, from: splitFrom({ ...form, wholeMiles }) }); setEstimating(false);
        set({ wholeMiles, ...(stopped ? { drivers: form.drivers.map(driver => driver.id === stopped.id ? { ...driver, miles: now } : driver) } : { milesDriven: now }) }); }} />}
  </div>;
}
