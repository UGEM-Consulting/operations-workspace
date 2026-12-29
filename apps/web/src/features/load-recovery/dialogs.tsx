'use client';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { roleLabel } from '@/components/ui/status-badge';
import { RouteMap } from './route-map';
import { ApiError, mutate } from '@/lib/client-api';
import { EstimateMiles, SplitWords, useEstimate, usualRoute } from './estimate';
import { RecoveryWarningList, withOwn } from './form';
import { AskDialog, textBody, Tick, useAsk, useCalculation, valuesOf, type Values } from './parts';
import { agreedProblems, ANSWERS, askedProblems, bare, brokerWhy, deliveredProblems, dueWords, firstName, holderName, isMiles, milesWords, money, notDeliveredProblems, phoneTruckProblems, priceMilesProblems, sameTruck, tickProblems, TRUCK_TYPES, truckLabel, type Offer, type RecoveryDriver, type RecoveryOptions, type RecoveryRow, type RecoveryWarnings, type Route, type StoppedTruck, type Stretch } from './types';

export interface Ways { row: RecoveryRow; onClose: () => void; onReload: () => void; /** The change is saved: closes, says so and reads the page again. */ onSaved: (says: string) => void }
const PAIR = 'grid gap-4 sm:grid-cols-2', PLACE = 'City only, like Chicago, IL, or a ZIP.';
const path = (row: RecoveryRow, rest: string) => `load-recoveries/${row.id}/${rest}`;
/** What was worked out, said once it is known and read out when it changes. */
export const Worked = ({ children }: { children?: React.ReactNode }) => <div role="status" className="space-y-1 text-sm leading-6 empty:sr-only">{children}</div>;

/** The driver looks busy on another recovery: a warning, asked with what is typed. */
export function useBusy(recoveryId: string, first?: RecoveryDriver) {
  const bodyOf = (typed: { driverName?: string | null; phone?: string | null; truckNumber?: string | null }) => ({ driverName: typed.driverName ?? '', phone: typed.phone ?? '', truckNumber: typed.truckNumber ?? '', excludeId: recoveryId });
  // Only a warning: without an answer the form goes on, and the page checks again.
  const [found, ask] = useAsk<RecoveryWarnings>('load-recoveries/check', { first: first && bodyOf({ ...first, driverName: first.name }), keep: true });
  return [<div key="busy" role="status" className="space-y-3 empty:sr-only"><RecoveryWarningList warnings={{ reported: [], busy: found?.busy ?? [] }} inForm="edit" /></div>, (typed: Parameters<typeof bodyOf>[0]) => ask(bodyOf(typed), 500)] as const;
}

const WAIT = 'The miles are still being worked out. Try again in a moment, or type them.', LOST = 'The miles couldn’t be worked out. Press Try again, or type them.';
/** Price and miles: from the rate confirmation, and how far the first driver came. The three places change only here. */
export function PriceMilesDialog({ row, stretch, route: saved, had, later, last, onSaved, ...ways }: Ways & { /** The last stretch, which the map can measure while it is the first driver's. */ stretch: Stretch | null; /** The line of the estimate it opens with. */ route: Route | null; /** Another driver or a carrier has had the load. */ had: boolean; /** Miles driven by those who stopped after the first driver. */ later: number; /** Who stopped last, when it wasn't the first driver. */ last: string | null }) {
  const fields = ['price', 'wholeMiles', 'milesDriven', 'origin', 'deliversTo', 'stoppedAt', ...(last ? ['lastStoppedAt'] : [])], who = row.driverName ?? 'the driver', count = (miles: number | null) => miles === null ? '' : String(miles), stopLabel = later || row.firstStoppedAt ? `Where ${who} stopped` : 'Stopped at';
  // Their last stretch began at an earlier stop once they stopped a second time; then the origin isn't part of it.
  const again = !!stretch && stretch.from !== row.origin, map = last ? null : stretch;
  const estimate = useEstimate(row.id, 'PRICE_MILES', [...(again ? [] : [{ name: 'origin', label: 'Origin' }]), { name: 'stoppedAt', label: stopLabel }, { name: 'deliversTo', label: 'Delivers to' }], map?.estimate, { origin: row.origin ?? '', stoppedAt: row.stoppedAt, deliversTo: row.deliversTo ?? '' });
  // The miles follow the map's split, whatever whole trip is typed, until someone types others.
  const [follows, setFollows] = useState(!!map?.estimate && row.milesFrom === 'MAP'), [whole, setWhole] = useState(count(row.wholeMiles)), [typed, setTyped] = useState(count(row.milesDriven));
  const bodyOf = (values: Values, estimateId: string | null, follow: boolean) => ({ ...textBody(values, follow ? ['price', 'wholeMiles'] : ['price', 'wholeMiles', 'milesDriven']), estimateId });
  const [found, ask, failure, retry] = useCalculation(row.id, bodyOf({ price: money(row.priceCents) ?? '', wholeMiles: whole, milesDriven: typed }, estimate.live?.id ?? null, follows)), offer = found?.offer, split = estimate.live ? found?.split ?? null : null;
  const miles = follows && split ? String(split.miles) : typed, wholeNow = whole.trim() ? Number(whole.replace(/,/g, '')) : null, waiting = follows && split?.wholeMiles !== wholeNow, lost = waiting && !!failure && !(failure instanceof ApiError && failure.status === 400);
  // The line of the estimate these places have: the one just made, or the one the page came with. Its miles are those in the form.
  const line = estimate.live && ('line' in estimate.live ? estimate.live.line : estimate.live.id === map?.estimate?.id && saved ? { driven: saved.legs.at(-1)!.line, left: saved.left.line } : null);
  const shown: Route | null = estimate.live && line ? { legs: [{ driverId: '', kind: 'FIRST', name: row.driverName, inAll: !!map?.startMiles, from: estimate.live.from, stop: estimate.live.stop!, miles: isMiles(miles) ? Number(miles.replace(/,/g, '')) : null, milesFrom: null, line: line.driven }], left: { to: estimate.live.to, miles: found?.milesLeft ?? null, line: line.left } } : null;
  /** Only when nothing else is wrong: a price that can't be read stops the split too, and is what to put right. */
  const checked = (values: Values) => { const wrong = priceMilesProblems(values, had, later, firstName(who)); return waiting && !wrong.price && !wrong.wholeMiles ? { ...wrong, milesDriven: lost ? LOST : WAIT } : wrong; };
  /** Asked again with the estimate of the places typed now; other miles, or other places, stop following it. */
  function change(values: Values) {
    const live = estimate.liveOf(values), follow = follows && !!live && values.milesDriven === miles;
    estimate.typed(values); if (follows && !follow) { setFollows(false); setTyped(values.milesDriven); }
    ask(bodyOf(values, live?.id ?? null, follow));
  }
  return <AskDialog {...ways} title="Price and miles" size="md" changed={estimate.filled} description={[row.numberLabel, row.loadNumber && `Load ${row.loadNumber}`, `${who}${row.truckNumber ? `, Truck ${row.truckNumber}` : ''}`].filter(Boolean).join(' · ')} submit="Save" sending="Saving…"
    check={checked} onTyped={change}
    onSend={async values => { await mutate(path(row, 'price-miles'), 'PATCH', { version: row.version, ...textBody(values, fields), estimateId: estimate.live?.id ?? null }); onSaved('Price and miles saved'); }}>
    {errors => <>
      <div className={PAIR}>
        <Input name="price" label="Load’s price" width="full" hint="From the rate confirmation." inputMode="decimal" defaultValue={money(row.priceCents) ?? ''} error={errors.price} maxLength={20} autoComplete="off" />
        <Input name="wholeMiles" label="Whole trip, miles" width="full" hint="From the rate confirmation." inputMode="numeric" value={whole} onChange={event => setWhole(event.target.value)} error={errors.wholeMiles} maxLength={7} autoComplete="off" />
      </div>
      <div className={PAIR}>
        <Input name="origin" label="Origin" optional width="full" hint={PLACE} defaultValue={row.origin ?? ''} error={errors.origin ?? estimate.wrong.origin} maxLength={60} autoComplete="off" />
        <Input name="deliversTo" label="Delivers to" optional width="full" hint={PLACE} defaultValue={row.deliversTo ?? ''} error={errors.deliversTo ?? estimate.wrong.deliversTo} maxLength={60} autoComplete="off" />
      </div>
      <Input name="stoppedAt" label={stopLabel} width="full" hint="City only, like Lincoln, NE, or a ZIP. No streets or names of places." defaultValue={row.firstStoppedAt ?? row.stoppedAt} error={errors.stoppedAt ?? estimate.wrong.stoppedAt} maxLength={60} autoComplete="off" required />
      {map && <EstimateMiles map={<RouteMap estimated={!estimate.live || line ? null : 'line' in estimate.live ? 'NO_LINE' : 'OLDER'} source={shown && !follows ? 'Miles changed by hand' : null} route={shown} origin={again ? null : shown?.legs[0].from ?? null} />} of={estimate} onReload={ways.onReload} onPress={form => void estimate.run(form, made => (now, asked) => { const follow = now.milesDriven === asked.milesDriven; setFollows(follow); if (!follow) setTyped(now.milesDriven); ask(bodyOf(now, made.id, follow), 0, true); })}>
        {estimate.live && <SplitWords estimate={estimate.live} split={split} whole={split && <Button type="button" variant="link" size="sm" className="h-auto p-0 max-sm:min-h-10" onClick={event => { const form = event.currentTarget.form!, values = { ...valuesOf(form), wholeMiles: String(split.whole) }; setWhole(values.wholeMiles); estimate.fill(); ask(bodyOf(values, estimate.live!.id, follows), 0); (form.elements.namedItem('wholeMiles') as HTMLElement).focus(); }}>Use the map’s {milesWords(split.whole)} as the whole trip</Button>} />}
      </EstimateMiles>}
      <div role="status" className="empty:sr-only">{lost && <Alert tone="warning"><p>The miles couldn’t be worked out.</p></Alert>}</div>
      {lost && <Button type="button" variant="outline" size="sm" className="max-sm:min-h-10" onClick={event => { (event.currentTarget.form!.elements.namedItem('milesDriven') as HTMLElement).focus(); retry(); }}>Try again</Button>}
      <Input name="milesDriven" label={`Miles ${who} drove`} width="full" hint={follows && split ? `Estimated by map. You can change it. ${usualRoute(firstName(who))}` : 'With the load, from the origin to where they stopped.'} inputMode="numeric" value={miles} onChange={event => setTyped(event.target.value)} error={!waiting && [WAIT, LOST].includes(errors.milesDriven) ? undefined : errors.milesDriven} maxLength={7} autoComplete="off" />
      {last && <Input name="lastStoppedAt" label={`Where ${last} stopped`} width="full" hint={PLACE} defaultValue={row.stoppedAt} error={errors.lastStoppedAt} maxLength={60} autoComplete="off" required />}
      {last && <p className="text-sm leading-6 text-muted-foreground">To estimate the miles {last} drove, use Edit amounts.</p>}
      <Worked>{offer && <><p><strong className="font-semibold">{milesWords(offer.milesLeft)} left:</strong> the whole trip less the miles driven{later > 0 && `, with ${milesWords(later)} after ${who}`}.</p><p>Pay by miles for them: {money(offer.payCents)} ({money(offer.perMileCents)} a mile).</p></>}</Worked>
    </>}
  </AskDialog>;
}

/** Add a driver you asked, and Record answer or Edit answer on one: the same fields, the answer first when it is what changes. */
export function AskedDriverDialog({ row, options, offer, driver, onSaved, ...ways }: Ways & { options: RecoveryOptions; offer: Offer | null; driver?: RecoveryDriver }) {
  const fields = ['driverName', 'truckNumber', 'truckType', 'mcId', 'phone', 'place', 'emptyMiles', 'answer', 'pay'], [busy, look] = useBusy(row.id, driver), [empty, setEmpty] = useState(String(driver?.emptyMiles ?? ''));
  const estimate = useEstimate(row.id, 'EMPTY', [{ name: 'place', label: 'Where are they now?' }], driver?.emptyEstimate, { place: driver?.place ?? '' }), { live } = estimate;
  const left = [row.numberLabel, offer && `${milesWords(offer.milesLeft)} left. Pay by miles is ${money(offer.payCents)}.`].filter(Boolean).join(' · ');
  return <AskDialog {...ways} title={driver ? `${driver.name ?? 'The driver'}’s answer` : 'Add a driver you asked'} size="md" changed={estimate.filled} description={left} submit={driver ? 'Save' : 'Add driver'} sending="Saving…" check={askedProblems}
    onTyped={values => { look(values); estimate.typed(values); }}
    onSend={async values => { await mutate(path(row, driver ? `drivers/${driver.id}` : 'drivers'), driver ? 'PATCH' : 'POST', { version: row.version, ...textBody(values, fields), estimateId: live?.id ?? null }); onSaved(driver ? 'Answer saved' : `${values.driverName} added`); }}>
    {errors => {
      const answer = <div key="answer" className="space-y-4"><RadioGroup name="answer" label="Answer" options={ANSWERS} defaultValue={driver?.answer ?? 'WAITING'} />
        <Input name="pay" label="Pay they want" optional width="full" hint="For the miles left, without empty miles." inputMode="decimal" defaultValue={money(driver?.wantsCents) ?? ''} error={errors.pay} maxLength={20} autoComplete="off" /></div>;
      const details = <div key="details" className="space-y-4">
        <Input name="driverName" label="Driver" width="full" hint="First and last name." defaultValue={driver?.name ?? ''} error={errors.driverName} maxLength={120} autoComplete="off" required />
        <div className={PAIR}>
          <Input name="truckNumber" label="Truck number" width="full" defaultValue={driver?.truckNumber ?? ''} error={errors.truckNumber} maxLength={20} autoComplete="off" required />
          <Select name="truckType" label="Truck type" width="full" defaultValue={driver?.truckType ?? 'SEMI'} options={TRUCK_TYPES} />
        </div>
        <div className={PAIR}>
          <Select name="mcId" label="MC" width="full" placeholder="Choose the MC" defaultValue={driver?.mcId ?? ''} options={withOwn(options.mcs, driver?.mcId, driver?.mc)} error={errors.mcId} required />
          <Input name="phone" label="Phone" type="tel" width="full" defaultValue={driver?.phone ?? ''} error={errors.phone} maxLength={40} autoComplete="off" required />
        </div>
      </div>;
      const where = <div key="where" className="space-y-4"><div className={PAIR}>
        <Input name="place" label="Where are they now?" optional width="full" hint="City only, like Omaha, NE." defaultValue={driver?.place ?? ''} error={errors.place ?? estimate.wrong.place} maxLength={60} autoComplete="off" />
        <Input name="emptyMiles" label="Empty miles to the load" optional width="full" hint={live && empty === String(live.drivenMiles) ? 'Estimated by map. You can change it.' : 'The closest driver shows first.'} inputMode="numeric" value={empty} onChange={event => setEmpty(event.target.value)} error={errors.emptyMiles} maxLength={7} autoComplete="off" />
      </div>
        <EstimateMiles of={estimate} onReload={ways.onReload} onPress={form => void estimate.run(form, made => (now, asked) => { if (now.emptyMiles === asked.emptyMiles) setEmpty(String(made.drivenMiles)); })}>{live && <Alert tone="info" title={`The map estimates ${milesWords(live.drivenMiles)} to the load`}><p>Places found: {live.found.join('; ')}.</p></Alert>}</EstimateMiles></div>;
      return <>{driver ? [answer, where, details] : [details, where, answer]}{busy}</>;
    }}
  </AskDialog>;
}

/** Who in Safety was asked, and the ticks: the workspace can't see holds, licenses or hours for a typed driver. What was answered about one truck
 *  isn't an answer about another, so all but the hours start again when `about` changes. */
export function SafetyTicks({ who, truck, about, options, broker, ownersTruck, onOwnersTruck, errors }: { who: string; truck: string; about: string; options: RecoveryOptions; /** Why the broker is asked; null when nothing changes for them. */ broker: string | null;
  /** Null when the truck isn't the one that stopped. */ ownersTruck: boolean | null; onOwnersTruck: (yes: boolean) => void; errors: Record<string, string> }) {
  return <>
    <Select key={`who ${about}`} name="safetyUserId" label="Who in Safety did you ask?" width="full" placeholder="Choose who you asked" options={options.safety.map(person => ({ value: person.id, label: `${person.name}, ${roleLabel(person.role)}` }))} error={errors.safetyUserId} required
      hint={options.safety.length ? 'Safety sees this in the history. The workspace can’t check holds or licenses yet.' : 'Nobody in Safety has an account yet. Ask an administrator to add one.'} />
    <Tick key={`safety ${about}`} name="safetyOk" label={`Safety says ${who} can drive this truck`} description={`Ask all three: ${who} isn’t on hold, has the license for this truck, and ${truck} isn’t out of service.`} error={errors.safetyOk} />
    <Tick name="hoursOk" label={`${who} has enough driving hours left`} description={`Ask ${who}. The workspace can’t see hours.`} error={errors.hoursOk} />
    {broker && <Tick key={`broker ${about}`} name="brokerOk" label="The broker agreed to the change" description={broker} error={errors.brokerOk} />}
    {ownersTruck !== null && <Checkbox name="ownersTruck" label={`${truck} belongs to a truck owner`} checked={ownersTruck} onChange={event => onOwnersTruck(event.target.checked)} />}
    {ownersTruck && <Tick name="ownerOk" label="The truck’s owner agreed" description={`Ask if ${who} may drive it.`} error={errors.ownerOk} />}
  </>;
}
const TICKS = ['safetyOk', 'hoursOk', 'brokerOk', 'ownersTruck', 'ownerOk'];
export const ticksBody = (values: Values) => ({ safetyUserId: values.safetyUserId || null, ...Object.fromEntries(TICKS.map(name => [name, values[name] === 'on'])) });
/** Nobody gets the load before the price and miles are in. */
export const NeedsPrice = ({ title, onClose, onPriceMiles }: { title: string; onClose: () => void; onPriceMiles: () => void }) => <Dialog open size="sm" focusTitle title={title} onClose={onClose} actions={<Button type="button" onClick={onPriceMiles}>Add price and miles</Button>}>
  <Alert tone="warning" title="Add the price and miles first"><p>The pay by miles can’t be worked out without them.</p></Alert></Dialog>;
/** The pay for a part of the way: that part of what was agreed, worked out by the API as the miles are typed, until someone types another. */
export function usePart(recoveryId: string, has: RecoveryDriver | null) {
  const [found, ask] = useCalculation(recoveryId), [typed, setTyped] = useState(''), [pay, setPay] = useState<string | null>(null), part = found?.partCents ?? null, shown = pay ?? money(part) ?? '';
  return { miles: (miles: string) => { if (has && miles !== typed) { setTyped(miles); ask({ pay: money(has.agreedCents), miles: miles || null }, 300, true); } },
    field: (error?: string) => ({ hint: pay !== null && part !== null ? `Their part of the ${money(has?.agreedCents)} agreed is ${money(part)}.` : 'Filled in from the miles. You can change it.', inputMode: 'decimal' as const, value: shown, onChange: (event: React.ChangeEvent<HTMLInputElement>) => setPay(event.target.value),
      error: shown && pay === null ? undefined : error, maxLength: 20, autoComplete: 'off', required: true }) };
}

const PAY_FIELDS = ['pay', 'expectedAt', 'emptyMiles', 'emptyRate', 'keeps'], ASK_FIELDS = ['pay', 'emptyMiles', 'emptyRate', 'keeps'];
/** The pay agreed, when they are expected, and the empty miles, with what the API says about them. */
function AgreedFields({ row, name, offer, pay, expectedAt, emptyMiles, emptyRate, keeps, found, errors }: { row: RecoveryRow; name: string; offer: Offer | null; keeps?: number | null; pay?: number | null; expectedAt?: string | null; emptyMiles?: number | null; emptyRate?: number | null; found: ReturnType<typeof useCalculation>[0]; errors: Record<string, string> }) {
  const due = dueWords(row.deliveryDue), sam = row.driverName ?? 'the first driver', extra = found?.extraCents;
  return <>
    <div className={PAIR}>
      <Input name="pay" label={offer ? `Pay agreed for the ${milesWords(offer.milesLeft)}` : 'Pay agreed'} width="full" hint={offer ? `Pay by miles is ${money(offer.payCents)}.` : undefined} inputMode="decimal" defaultValue={money(pay) ?? ''} error={errors.pay} maxLength={20} autoComplete="off" required />
      <Input name="expectedAt" type="datetime-local" label="Expected at the receiver" width="full" hint={`Receiver’s time.${due ? ` Due ${due}.` : ''}`} defaultValue={expectedAt ?? ''} error={errors.expectedAt} required />
    </div>
    <div className={PAIR}>
      <Input name="emptyMiles" label="Empty miles to the load" optional width="full" inputMode="numeric" defaultValue={emptyMiles ?? ''} error={errors.emptyMiles} maxLength={7} autoComplete="off" />
      <Input name="emptyRate" label="Pay per empty mile" optional width="full" inputMode="decimal" defaultValue={money(emptyRate) ?? ''} error={errors.emptyRate} maxLength={20} autoComplete="off" />
    </div>
    <Input name="keeps" label="Company keeps, %" optional width="xs" hint="Of the pay agreed." inputMode="numeric" defaultValue={keeps ?? ''} error={errors.keeps} maxLength={4} autoComplete="off" />
    <Worked>
      {!!extra && (extra > 0 ? <p>Extra pay: <strong className="font-semibold">{money(extra)}</strong>, paid by {sam} unless you change it.</p> : <p>Saved on the pay by miles: <strong className="font-semibold">{money(-extra)}</strong>. {sam} gets it unless you change it.</p>)}
      {!!found?.emptyCents && <p>Empty miles: <strong className="font-semibold">{money(found.emptyCents)}</strong> in all, paid by {sam} unless you change it.</p>}
      {!!found?.keepsCents && <p>Company keeps <strong className="font-semibold">{money(found.keepsCents)}</strong>. {name} gets {money(found.driverCents)}{found.emptyCents ? ', plus empty miles' : ''}.</p>}
    </Worked>
  </>;
}

/** Give the load to a driver who wants to go. Refused by the API without Safety's answer and every tick that applies. */
export function GiveLoadDialog({ row, options, offer, driver, stopped, onSaved, onPriceMiles, ...ways }: Ways & { options: RecoveryOptions; stopped: StoppedTruck; offer: Offer | null; driver: RecoveryDriver; onPriceMiles: () => void }) {
  const [take, setTake] = useState('OWN'), [ownersTruck, setOwnersTruck] = useState(false), [busy] = useBusy(row.id, driver), who = firstName(driver.name ?? 'The driver');
  const [found, ask] = useCalculation(row.id, { pay: money(driver.wantsCents), emptyMiles: driver.emptyMiles === null ? null : String(driver.emptyMiles), emptyRate: money(offer?.perMileCents) });
  const own = take === 'OWN', truck = `Truck ${own ? driver.truckNumber : stopped.truckNumber}`, broker = brokerWhy(who, stopped, driver, own && !sameTruck(driver.truckNumber, stopped.truckNumber));
  if (!offer) return <NeedsPrice title={`Give the load to ${driver.name ?? 'this driver'}`} onClose={ways.onClose} onPriceMiles={onPriceMiles} />;
  return <AskDialog {...ways} title={`Give the load to ${driver.name ?? 'this driver'}`} size="md" description={`${row.numberLabel} · ${milesWords(offer.milesLeft)} left, from ${row.stoppedAt}${row.deliversTo ? ` to ${row.deliversTo}` : ''}`} submit="Give the load" sending="Saving…"
    check={values => ({ ...agreedProblems(values), ...tickProblems(values, who, !!broker) })} onTyped={values => ask(textBody(values, ASK_FIELDS))}
    onSend={async values => { await mutate(path(row, `drivers/${driver.id}/give`), 'POST', { version: row.version, take, ...textBody(values, PAY_FIELDS), ...ticksBody(values) }); onSaved(`${driver.name} has the load`); }}>
    {errors => <>
      {busy}
      <RadioGroup name="take" label={`How does ${who} take the load?`} value={take} onChange={value => { setTake(value); setOwnersTruck(false); }} options={[
        { value: 'OWN', label: 'With their own truck', description: `${truckLabel(driver)} picks up the trailer or the load.` },
        // A carrier's truck isn't ours to drive.
        ...(stopped.carrier ? [] : [{ value: 'STOPPED', label: `By driving Truck ${stopped.truckNumber}`, description: 'They fly or drive there. Add the ticket under costs.' }])]} />
      <AgreedFields row={row} name={driver.name ?? 'The driver'} offer={offer} pay={driver.wantsCents} emptyMiles={driver.emptyMiles} emptyRate={offer.perMileCents} found={found} errors={errors} />
      <SafetyTicks who={who} truck={truck} about={take} options={options} broker={broker} ownersTruck={own ? null : ownersTruck} onOwnersTruck={setOwnersTruck} errors={errors} />
      <Alert tone="info"><p>The workspace doesn’t message anyone. Call {who} and the dispatcher yourself.</p></Alert>
    </>}
  </AskDialog>;
}

/** Edit on the recovery driver. Another truck asks Safety and the rest again. */
export function ChangeDriverDialog({ row, options, offer, driver, stopped, onSaved, ...ways }: Ways & { options: RecoveryOptions; stopped: StoppedTruck; offer: Offer | null; driver: RecoveryDriver }) {
  const who = firstName(driver.name ?? 'The driver');
  const [typed, setTyped] = useState({ number: driver.truckNumber ?? '', type: driver.truckType ?? 'SEMI' }), [ownersTruck, setOwnersTruck] = useState(false), [busy, look] = useBusy(row.id, driver);
  const [found, ask] = useCalculation(row.id, { pay: money(driver.agreedCents), emptyMiles: driver.emptyMiles === null ? null : String(driver.emptyMiles), emptyRate: money(driver.emptyRateCents), keeps: driver.keepsPercent ? String(driver.keepsPercent) : null });
  const number = bare(typed.number, 'truck'), newTruck = !sameTruck(number, driver.truckNumber) || typed.type !== driver.truckType, another = !sameTruck(number, stopped.truckNumber), broker = brokerWhy(who, stopped, driver, another);
  return <AskDialog {...ways} title={`Edit ${driver.name ?? 'the recovery driver'}`} size="md" description={`${row.numberLabel}${row.loadNumber ? ` · Load ${row.loadNumber}` : ''}`} submit="Save" sending="Saving…"
    check={values => ({ ...phoneTruckProblems(values), ...agreedProblems(values), ...(newTruck ? tickProblems(values, who, !!broker) : {}) })}
    onTyped={values => { ask(textBody(values, ASK_FIELDS)); look({ driverName: driver.name, phone: values.phone, truckNumber: values.truckNumber }); if (values.truckNumber !== typed.number || values.truckType !== typed.type) { setTyped({ number: values.truckNumber, type: values.truckType }); setOwnersTruck(false); } }}
    onSend={async values => { await mutate(path(row, `drivers/${driver.id}/given`), 'PATCH', { version: row.version, ...textBody(values, ['phone', 'truckNumber', 'truckType', ...PAY_FIELDS]), ...(newTruck ? ticksBody(values) : {}) }); onSaved('Recovery driver saved'); }}>
    {errors => <>
      <AgreedFields row={row} name={driver.name ?? 'The driver'} offer={offer} keeps={driver.keepsPercent} pay={driver.agreedCents} expectedAt={driver.expectedAt} emptyMiles={driver.emptyMiles} emptyRate={driver.emptyRateCents ?? offer?.perMileCents} found={found} errors={errors} />
      <Input name="phone" label="Phone" type="tel" width="full" defaultValue={driver.phone ?? ''} error={errors.phone} maxLength={40} autoComplete="off" required />
      <div className={PAIR}>
        <Input name="truckNumber" label="Truck number" width="full" defaultValue={driver.truckNumber ?? ''} error={errors.truckNumber} maxLength={20} autoComplete="off" required />
        <Select name="truckType" label="Truck type" width="full" defaultValue={driver.truckType ?? 'SEMI'} options={TRUCK_TYPES} />
      </div>
      <Worked>{newTruck && <p>Another truck: ask Safety{broker ? ' and the broker' : ''} about this one.</p>}</Worked>
      {newTruck && <SafetyTicks who={who} truck={number ? `Truck ${number}` : 'the truck'} about={`${number.toLowerCase()} ${typed.type}`} options={options} broker={broker} ownersTruck={another ? null : ownersTruck} onOwnersTruck={setOwnersTruck} errors={errors} />}
      {busy}
    </>}
  </AskDialog>;
}

export function DeliveredDialog({ row, onSaved, ...ways }: Ways) {
  const [at, setAt] = useState(''), due = dueWords(row.deliveryDue);
  return <AskDialog {...ways} title="Mark as delivered?" submit="Mark as delivered" sending="Marking…" check={values => deliveredProblems(values)} onTyped={values => setAt(values.deliveredAt)}
    onSend={async values => { await mutate(path(row, 'delivered'), 'POST', { version: row.version, deliveredAt: values.deliveredAt }); onSaved(`${row.numberLabel} marked as delivered`); }}>
    {errors => <>
      <Input name="deliveredAt" type="datetime-local" label="When it was delivered" width="full" hint={`Receiver’s time.${due ? ` Due ${due}.` : ''}`} error={errors.deliveredAt} required />
      <Worked>{at && row.deliveryDue && !deliveredProblems({ deliveredAt: at }).deliveredAt && <p>{at > row.deliveryDue ? 'That is late.' : 'That is on time.'}</p>}</Worked>
      <p className="text-sm leading-6 text-muted-foreground">Next, you check and approve the amounts.</p>
    </>}
  </AskDialog>;
}

/** Miles and pay are asked only while someone has the load; the pay starts at that part of what was agreed. The first driver is paid by miles, so only their miles in all are. */
export function NotDeliveredDialog({ row, offer, driver, later, onSaved, ...ways }: Ways & { offer: Offer | null; driver: RecoveryDriver | null; later: number }) {
  const way = row.status === 'ON_THE_WAY', has = way ? driver : null, sam = way && !driver, who = has ? holderName(has) : firstName(row.driverName ?? 'The driver'), part = usePart(row.id, has);
  const least = row.milesDriven ?? 0, most = row.wholeMiles === null ? 9999 : row.wholeMiles - later;
  return <AskDialog {...ways} title="Mark as not delivered?" size={has ? 'md' : 'sm'} danger submit="Mark as not delivered" sending="Marking…"
    check={values => sam ? notDeliveredProblems(values, who, most, least) : notDeliveredProblems(values, has && who, offer?.milesLeft ?? 0)}
    onTyped={values => part.miles(values.miles)}
    onSend={async values => { await mutate(path(row, 'not-delivered'), 'POST', { version: row.version, reason: values.reason, ...(way ? textBody(values, has ? ['miles', 'pay'] : ['miles']) : {}) }); onSaved(`${row.numberLabel} marked as not delivered`); }}
    description="Use this when the load is lost, or nobody can take it.">
    {errors => <>
      <Textarea name="reason" label="What happened to the load?" rows={2} required maxLength={300} error={errors.reason} hint="No medical details." />
      {has && <div className={PAIR}>
        <Input name="miles" label={`Miles ${who} drove with the load`} width="full" hint={offer ? `Agreed: ${milesWords(offer.milesLeft)} for ${money(has.agreedCents)}.` : undefined} inputMode="numeric" error={errors.miles} maxLength={7} autoComplete="off" required />
        <Input name="pay" label={`${who}’s ${has.kind === 'CARRIER' ? 'price' : 'pay'} for those miles`} width="full" {...part.field(errors.pay)} />
      </div>}
      {sam && <Input name="miles" label={`Miles ${who} drove in all`} width="full" hint={least ? `Count the ${milesWords(least)} from before too. ${who} is paid by miles.` : `${who} is paid by miles.`} inputMode="numeric" error={errors.miles} maxLength={7} autoComplete="off" required />}
      <p className="text-sm leading-6 text-muted-foreground">Next, you check and approve the amounts.</p>
    </>}
  </AskDialog>;
}
