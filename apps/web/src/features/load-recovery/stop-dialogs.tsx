'use client';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Input, Select } from '@/components/ui/field';
import { mutate } from '@/lib/client-api';
import { NeedsPrice, SafetyTicks, ticksBody, useBusy, usePart, Worked, type Ways } from './dialogs';
import { EstimateMiles, SplitWords, useEstimate, usualRoute } from './estimate';
import { AskDialog, textBody, Tick, useCalculation } from './parts';
import { bare, brokerWhy, carrierProblems, continueProblems, dueWords, firstName, holderName, milesWords, money, PROBLEMS, REASON_HINT, REASONS, sameTruck, stopProblems, TRUCK_TYPES, type Offer, type RecoveryDriver, type Calculation, type RecoveryOptions, type Split, type StoppedTruck } from './types';

const PAIR = 'grid gap-4 sm:grid-cols-2';

/** Whoever has the load stops too, or the first driver stops again: what happened, where, and the miles; a recovery driver's or carrier's pay for them as well. */
export function StoppedDialog({ row, offer, driver, others, onSaved, ...ways }: Ways & { offer: Offer | null; /** Null for the first driver, whose miles are in all and paid by miles. */ driver: RecoveryDriver | null; /** Miles driven by those who stopped after the first driver. */ others: number }) {
  const name = driver ? driver.name ?? 'The driver' : row.driverName ?? 'The driver', who = driver ? holderName(driver) : firstName(name), [problem, setProblem] = useState('TRUCK'), part = usePart(row.id, driver);
  const estimate = useEstimate(row.id, 'STOP', [{ name: 'stoppedAt', label: 'City and state' }]), [split, setSplit] = useState<Split | null>(null), [miles, setMiles] = useState('');
  const least = driver ? 0 : row.milesDriven ?? 0, most = driver ? (offer?.milesLeft ?? 1) - 1 : (row.wholeMiles === null ? 10_000 : row.wholeMiles - others) - 1;
  return <AskDialog {...ways} title={`${name} stopped ${driver ? 'too' : 'again'}`} size="md" changed={estimate.filled} submit="Find another driver" sending="Saving…" check={values => stopProblems(values, who, least, most, !!driver)}
    onTyped={values => { setProblem(values.problem); part.miles(values.miles); estimate.typed(values); }}
    onSend={async values => { await mutate(`load-recoveries/${row.id}/${driver ? `drivers/${driver.id}/stopped` : 'first-stopped'}`, 'POST', { version: row.version, ...textBody(values, ['problem', 'problemReason', 'stoppedAt', 'miles', ...(driver ? ['pay'] : [])]), estimateId: estimate.live?.id ?? null }); onSaved(`${name} stopped. Find another driver`); }}>
    {errors => <>
      <Select name="problem" label="What happened?" width="full" value={problem} onChange={event => setProblem(event.target.value)} options={PROBLEMS.map(({ value, label }) => ({ value, label }))} />
      {problem === 'DRIVER' && <Select name="problemReason" label="Reason" width="full" placeholder="Choose the reason" options={REASONS} error={errors.problemReason} hint={REASON_HINT} required />}
      <Input name="stoppedAt" label="City and state" width="full" hint="City only, like Des Moines, IA, or a ZIP." error={errors.stoppedAt ?? estimate.wrong.stoppedAt} maxLength={60} autoComplete="off" required />
      <EstimateMiles of={estimate} onReload={ways.onReload} onPress={form => void estimate.run(form, async made => { const found = (await mutate<Calculation>(`load-recoveries/${row.id}/calculate`, 'POST', { estimateId: made.id, about: 'STOP' }))?.split ?? null; setSplit(found); return (now, asked) => { if (found && now.miles === asked.miles) { setMiles(String(found.miles)); part.miles(String(found.miles)); } }; })}>
        {estimate.live && <SplitWords estimate={estimate.live} split={split} />}</EstimateMiles>
      <Input name="miles" label={driver ? `Miles ${who} drove` : `Miles ${who} drove in all`} width="full" hint={estimate.live && split && miles === String(split.miles) ? `Estimated by map. You can change it. ${usualRoute(who)}` : driver ? offer ? `Agreed: ${milesWords(offer.milesLeft)} for ${money(driver.agreedCents)}.` : undefined : least ? `Count the ${milesWords(least)} from before too.` : undefined} inputMode="numeric" value={miles} onChange={event => setMiles(event.target.value)} error={errors.miles} maxLength={7} autoComplete="off" required />
      {driver && <Input name="pay" label={`${who}’s ${driver.kind === 'CARRIER' ? 'price' : 'pay'} for those miles`} width="full" {...part.field(errors.pay)} />}
      {row.asked > 0 && <p className="text-sm leading-6 text-muted-foreground">The drivers you asked stay on the list, but their answers, the pay they want and their empty miles are removed. Ask them again: the load is in another place now.</p>}
    </>}
  </AskDialog>;
}

/** The first driver, repaired or rested, drives on; and Edit while they do, where another truck asks Safety again. */
export function ContinueDialog({ row, options, stopped, driving, onSaved, ...ways }: Ways & { options: RecoveryOptions; stopped: StoppedTruck; /** They drive already: Edit. */ driving: RecoveryDriver | null }) {
  const name = row.driverName ?? 'The first driver', who = firstName(name), due = dueWords(row.deliveryDue), [typed, setTyped] = useState({ number: row.truckNumber ?? '', type: row.truckType ?? 'SEMI' }), [ownersTruck, setOwnersTruck] = useState(false);
  const [busy, look] = useBusy(row.id), number = bare(typed.number, 'truck'), newTruck = !sameTruck(number, row.truckNumber) || typed.type !== row.truckType, asks = !driving || newTruck, another = !sameTruck(number, stopped.truckNumber);
  const broker = brokerWhy(who, stopped, row, another);
  return <AskDialog {...ways} title={driving ? `Edit ${name}` : `${name} can continue?`} size="md" submit={driving ? 'Save' : `${who} continues`} sending="Saving…" check={values => continueProblems(values, asks ? { who, broker: !!broker } : null)}
    onTyped={values => { if (values.truckNumber !== typed.number || values.truckType !== typed.type) { setTyped({ number: values.truckNumber, type: values.truckType }); setOwnersTruck(false); look({ truckNumber: values.truckNumber }); } }}
    onSend={async values => { await mutate(`load-recoveries/${row.id}/first-continues`, driving ? 'PATCH' : 'POST', { version: row.version, ...textBody(values, ['expectedAt', 'truckNumber', 'truckType']), ...(asks ? ticksBody(values) : {}) }); onSaved(driving ? `${name} saved` : `${name} is driving again`); }}>
    {errors => <>
      <Input name="expectedAt" type="datetime-local" label="Expected at the receiver" width="full" hint={`Receiver’s time.${due ? ` Due ${due}.` : ''}`} defaultValue={driving?.expectedAt ?? ''} error={errors.expectedAt} required />
      <div className={PAIR}>
        <Input name="truckNumber" label="Truck number" width="full" defaultValue={row.truckNumber ?? ''} error={errors.truckNumber} maxLength={20} autoComplete="off" required />
        <Select name="truckType" label="Truck type" width="full" defaultValue={row.truckType ?? 'SEMI'} options={TRUCK_TYPES} />
      </div>
      <Worked>{newTruck && <p>Another truck: ask Safety{another ? ' and the broker' : ''} about this one.</p>}</Worked>
      {asks && <SafetyTicks who={who} truck={number ? `Truck ${number}` : 'the truck'} about={`${number.toLowerCase()} ${typed.type}`} options={options} broker={broker} ownersTruck={ownersTruck} onOwnersTruck={setOwnersTruck} errors={errors} />}
      {busy}
    </>}
  </AskDialog>;
}

/** The broker found a carrier and pays it from the load's price; and Edit on it. */
export function CarrierDialog({ row, offer, carrier, onSaved, onPriceMiles, ...ways }: Ways & { offer: Offer | null; carrier: RecoveryDriver | null; onPriceMiles: () => void }) {
  const sam = row.driverName ?? 'the first driver', due = dueWords(row.deliveryDue), [name, setName] = useState(carrier?.name ?? ''), asks = !carrier || name !== carrier.name;
  const [found, ask] = useCalculation(row.id, carrier ? { pay: money(carrier.agreedCents) } : undefined), extra = found?.extraCents;
  if (!offer) return <NeedsPrice title="The broker found a carrier" onClose={ways.onClose} onPriceMiles={onPriceMiles} />;
  return <AskDialog {...ways} title={carrier ? `Edit ${carrier.name ?? 'the carrier'}` : 'The broker found a carrier'} size="md" description={`${row.numberLabel} · ${milesWords(offer.milesLeft)} left, from ${row.stoppedAt}${row.deliversTo ? ` to ${row.deliversTo}` : ''}`} submit="Save carrier" sending="Saving…"
    check={values => carrierProblems(values, asks)} onTyped={values => { setName(values.carrier); ask({ pay: values.price || null }); }}
    onSend={async values => { await mutate(`load-recoveries/${row.id}/${carrier ? `drivers/${carrier.id}/carrier` : 'carrier'}`, carrier ? 'PATCH' : 'POST', { version: row.version, ...textBody(values, ['carrier', 'price', 'phone', 'expectedAt']), notOurs: values.notOurs === 'on' }); onSaved(carrier ? 'Carrier saved' : `${values.carrier} has the load`); }}>
    {errors => <>
      <div className={PAIR}>
        <Input name="carrier" label="Carrier" width="full" defaultValue={carrier?.name ?? ''} error={errors.carrier} maxLength={120} autoComplete="off" required />
        <Input name="phone" label="Phone" type="tel" optional width="full" defaultValue={carrier?.phone ?? ''} error={errors.phone} maxLength={40} autoComplete="off" />
      </div>
      <div className={PAIR}>
        <Input name="price" label="Its price" width="full" hint="Comes out of the load’s price." inputMode="decimal" defaultValue={money(carrier?.agreedCents) ?? ''} error={errors.price} maxLength={20} autoComplete="off" required />
        <Input name="expectedAt" type="datetime-local" label="Expected at the receiver" width="full" hint={`Receiver’s time.${due ? ` Due ${due}.` : ''}`} defaultValue={carrier?.expectedAt ?? ''} error={errors.expectedAt} required />
      </div>
      {asks && <Tick name="notOurs" label="This isn’t one of our drivers or MCs" description="For one of ours, choose Add a driver you asked instead, so Safety is asked." error={errors.notOurs} />}
      <Alert tone="info"><p>The broker pays the carrier from the load’s price. Don’t add it as a rate cut too.</p></Alert>
      <Worked><p>Pay by miles is {money(offer.payCents)}.{!!extra && (extra < 0 ? ` The ${money(-extra)} saved goes to ${sam} unless you change it.` : ` ${sam} pays the ${money(extra)} above it unless you change it.`)}</p></Worked>
    </>}
  </AskDialog>;
}
