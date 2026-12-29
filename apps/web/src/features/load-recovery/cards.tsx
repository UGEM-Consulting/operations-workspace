'use client';
import { Ellipsis, PenLine, Trash2, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DescriptionList } from '@/components/ui/description-list';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { MapCredit, MilesFrom } from './estimate';
import { Tel } from './parts';
import { answerOf, dueWords, firstName, lower, milesWords, money, problemWords, truckLabel, type Offer, type RecoveryDriver, type RecoveryRow } from './types';

const small = 'max-sm:min-h-10';
/** Drivers asked, the closest first; one button on each row and the rest in its menu. */
export function DriversAsked({ asked, offer, busy, onGive, onAnswer, onRemove }: { asked: RecoveryDriver[]; offer: Offer | null; busy: boolean; onGive: (driver: RecoveryDriver) => void; /** From the row's menu, which takes the focus back. */ onAnswer: (driver: RecoveryDriver, menu: boolean) => void; onRemove: (driver: RecoveryDriver) => void }) {
  return <Card><CardHeader className="pb-4" title="Drivers asked" description="Closest first, by empty miles. The workspace doesn’t know where drivers are or who is free." />
    <Table caption="Drivers asked" className="border-t border-border" rows={asked} rowKey={driver => driver.id} columns={[
      { key: 'driver', label: 'Driver', primary: true, cell: driver => <><span className="font-medium">{driver.name ?? 'A former driver'}</span>{driver.phone && <span className="block font-normal"><Tel phone={driver.phone} name={driver.name ?? 'the driver'} /></span>}
        <span className="block text-xs font-normal text-muted-foreground">{[truckLabel(driver), driver.mc].filter(Boolean).join(' · ')}</span></> },
      { key: 'miles', label: 'Empty miles', cell: driver => <>{driver.emptyMiles === null ? <span className="text-muted-foreground">Not given</span> : milesWords(driver.emptyMiles)}{driver.place && <span className="block text-xs text-muted-foreground">{driver.place}</span>}{driver.emptyEstimate && <span className="block text-xs text-muted-foreground">Estimated by map</span>}</> },
      { key: 'answer', label: 'Answer', cell: driver => { const [label, tone] = answerOf(driver.answer); return <><Badge label={label} tone={tone} />{driver.wantsCents !== null && <span className="mt-0.5 block text-xs text-muted-foreground">{money(driver.wantsCents)}{offer && ` for the ${milesWords(offer.milesLeft)} left`}</span>}</>; } },
      { key: 'actions', label: 'Actions', srOnly: true, align: 'right', cell: driver => { const name = driver.name ?? 'the driver'; return <div id={`asked-${driver.id}`} className="flex justify-end gap-2 max-sm:justify-start max-sm:pt-1">
        {driver.answer === 'YES' && <Button size="sm" variant="outline" className={small} disabled={busy} aria-label={`Give the load: ${name}`} onClick={() => onGive(driver)}>Give the load</Button>}
        {driver.answer === 'WAITING' && <Button size="sm" variant="outline" className={small} disabled={busy} aria-label={`Record answer: ${name}`} onClick={() => onAnswer(driver, false)}>Record answer</Button>}
        <DropdownMenu label={`More actions: ${name}`} triggerIcon={Ellipsis} align="end" items={[{ label: 'Edit answer', icon: PenLine, disabled: busy, onSelect: () => onAnswer(driver, true) }, { label: 'Remove', icon: Trash2, danger: true, disabled: busy, onSelect: () => onRemove(driver) }]} /></div>; } },
    ]} empty={<EmptyState compact icon={UserPlus} title="Nobody asked yet" description="Call drivers, then add each one with their answer. The closest comes first." />} />
    {asked.some(driver => driver.emptyEstimate) && <MapCredit className="border-t border-border px-5 py-3" />}
  </Card>;
}

/** Who had the load before: the first driver, then each one who stopped after them, with the miles they drove. */
export function EarlierCard({ row, earlier, firstPayCents }: { row: RecoveryRow; earlier: RecoveryDriver[]; firstPayCents: number | null }) {
  const sam = { id: 'first', name: row.driverName ?? 'A former driver', what: `First driver. Stopped at ${row.firstStoppedAt ?? row.stoppedAt}`, miles: row.milesDriven, pay: firstPayCents ? `${money(firstPayCents)} by miles` : null };
  const rows = [sam, ...earlier.map(one => ({ id: one.id, name: one.name ?? 'A former driver', what: `${one.kind === 'CARRIER' ? 'Carrier. ' : ''}Stopped at ${one.stoppedAt ?? 'an unknown place'}${one.stopProblem ? `: ${lower(problemWords({ problem: one.stopProblem, problemReason: one.stopReason ?? null }))}` : ''}`, miles: one.miles,
    pay: one.payCents === null ? null : `${money(one.payCents)}${one.payCents === one.agreedCents ? '' : ` of the ${money(one.agreedCents)} agreed`}` }))];
  return <Card><CardHeader title="Earlier on this load" /><CardBody><ul className="divide-y divide-border">{rows.map(one => <li key={one.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 text-sm leading-6 first:pt-0 last:pb-0">
    <span className="min-w-0"><span className="block font-medium">{one.name}</span><span className="block text-xs text-muted-foreground">{one.what}</span></span>
    <span className="sm:text-right"><span className="block">{one.miles === null ? 'Miles not given' : milesWords(one.miles)}</span>{one.pay && <span className="block text-xs text-muted-foreground">{one.pay}</span>}</span></li>)}</ul></CardBody></Card>;
}

/** What to offer while a driver is being found; the same price and miles after that. */
export function PriceMilesCard({ row, offer, earlier, busy, onEdit, className, drawn }: { /** The Route card is on the page, with the credit under its map. */ drawn?: boolean; row: RecoveryRow; offer: Offer | null; earlier: RecoveryDriver[]; busy: boolean; /** Not once the load has ended. */ onEdit?: () => void; className?: string }) {
  const finding = row.status === 'FINDING', sam = row.driverName ?? 'the first driver', who = firstName(sam), title = finding ? 'What to offer' : 'Price and miles', none = row.priceCents === null && row.wholeMiles === null && row.milesDriven === null;
  if (none) return <Card className={className}><CardHeader title={title} /><CardBody className="space-y-3 text-sm leading-6"><p>{onEdit ? `Add the price and the whole trip’s miles from the rate confirmation, and how far ${who} drove.` : 'No price or miles were given.'}</p>
    {onEdit && <Button size="sm" variant="outline" className={small} disabled={busy} onClick={onEdit}>Add price and miles</Button>}</CardBody></Card>;
  return <Card className={className}><CardHeader title={title} actions={onEdit && <Button size="sm" variant="outline" className={small} disabled={busy} aria-label="Edit price and miles" onClick={onEdit}>Edit</Button>} />
    <CardBody className="space-y-3"><DescriptionList layout="rows" items={[
      { label: 'Load’s price', value: money(row.priceCents), emptyLabel: 'Not given' }, { label: 'Whole trip', value: row.wholeMiles === null ? null : milesWords(row.wholeMiles), emptyLabel: 'Not given' },
      { label: `Driven by ${who}`, value: row.milesDriven === null ? null : <>{milesWords(row.milesDriven)}<MilesFrom of={row} /></>, emptyLabel: 'Not given' }, ...earlier.map(one => ({ label: `Driven by ${one.kind === 'CARRIER' ? one.name ?? 'the carrier' : firstName(one.name ?? 'the driver')}`, value: one.miles === null ? null : <>{milesWords(one.miles)}<MilesFrom of={one} /></> })),
      ...(offer ? [{ label: 'Miles left', value: `${milesWords(offer.milesLeft)}${finding && earlier.length ? `, from ${row.stoppedAt}` : ''}` }, { label: 'Pay by miles for the miles left', value: `${money(offer.payCents)} (${money(offer.perMileCents)} a mile)` }] : [])]} />
      {[row, ...earlier].some(one => one.milesFrom === 'MAP') && !drawn && <MapCredit />}
      {finding && offer && <p className="text-sm leading-6 text-muted-foreground">An estimate from the price and miles. If you agree to more, {sam} pays the extra pay unless you change it.</p>}</CardBody></Card>;
}

/** The first driver has the load again, or had it at the end. */
export function DrivingCard({ row, driver, busy, onEdit }: { row: RecoveryRow; driver: RecoveryDriver; busy: boolean; onEdit?: () => void }) {
  const name = row.driverName ?? 'A former driver', expected = dueWords(driver.expectedAt);
  return <Card><CardHeader title={onEdit ? 'First driver is driving again' : 'First driver drove again'} actions={onEdit && <Button size="sm" variant="outline" className={small} disabled={busy} aria-label="Edit first driver is driving again" onClick={onEdit}>Edit</Button>} />
    <CardBody><DescriptionList layout="rows" items={[{ label: 'Driver', value: `${name}${row.truckNumber ? ` · Truck ${row.truckNumber}` : ''}` }, { label: 'Phone', value: row.phone && <Tel phone={row.phone} name={name} />, emptyLabel: 'No phone given' },
      { label: 'Expected', value: expected && `${expected}, receiver’s time` }, SAFETY(driver)]} /></CardBody></Card>;
}

/** A carrier the broker found and pays. */
export function CarrierCard({ carrier, busy, onEdit }: { carrier: RecoveryDriver; busy: boolean; onEdit?: () => void }) {
  const name = carrier.name ?? 'The carrier', expected = dueWords(carrier.expectedAt);
  return <Card><CardHeader title="Carrier" actions={onEdit && <Button size="sm" variant="outline" className={small} disabled={busy} aria-label="Edit carrier" onClick={onEdit}>Edit</Button>} />
    <CardBody><DescriptionList layout="rows" items={[{ label: 'Carrier', value: `${name}, found by the broker` }, { label: 'Phone', value: carrier.phone && <Tel phone={carrier.phone} name={name} />, emptyLabel: 'No phone given' },
      ...(carrier.miles === null ? [{ label: 'Expected', value: expected && `${expected}, receiver’s time` }] : [{ label: 'Drove with the load', value: <>{milesWords(carrier.miles)}<MilesFrom of={carrier} /></> }]),
      { label: 'Price', value: `${money(carrier.agreedCents)}, paid by the broker from the load’s price` },
      ...(carrier.payCents !== null && carrier.payCents !== carrier.agreedCents ? [{ label: 'Price for those miles', value: money(carrier.payCents) }] : [])]} /></CardBody></Card>;
}

const SAFETY = (driver: RecoveryDriver) => ({ label: 'Safety', value: driver.safety && `${driver.safety} said yes, asked by ${driver.safetyAskedBy ?? 'someone who left'}`, emptyLabel: 'Someone who left said yes' });
/** Who has, or had, the load. */
export function RecoveryDriverCard({ driver, busy, onEdit }: { driver: RecoveryDriver; busy: boolean; onEdit?: () => void }) {
  const name = driver.name ?? 'A former driver', expected = dueWords(driver.expectedAt);
  return <Card><CardHeader title="Recovery driver" actions={onEdit && <Button size="sm" variant="outline" className={small} disabled={busy} aria-label="Edit recovery driver" onClick={onEdit}>Edit</Button>} />
    <CardBody><DescriptionList layout="rows" items={[
      { label: 'Driver', value: `${name}${driver.truckNumber ? ` · Truck ${driver.truckNumber}` : ''}` }, { label: 'Phone', value: driver.phone && <Tel phone={driver.phone} name={name} />, emptyLabel: 'No phone' }, { label: 'MC', value: driver.mc },
      ...(driver.miles === null ? [{ label: 'Expected', value: expected && `${expected}, receiver’s time` }] : [{ label: 'Drove with the load', value: <>{milesWords(driver.miles)}<MilesFrom of={driver} /></> }]),
      { label: 'Agreed', value: `${money(driver.agreedCents)}${driver.emptyMiles ? `, and ${driver.emptyMiles.toLocaleString('en-US')} empty miles at ${money(driver.emptyRateCents)}` : ''}` },
      ...(driver.payCents !== null && driver.payCents !== driver.agreedCents ? [{ label: 'Pay for those miles', value: money(driver.payCents) }] : []),
      SAFETY(driver)]} /></CardBody></Card>;
}
