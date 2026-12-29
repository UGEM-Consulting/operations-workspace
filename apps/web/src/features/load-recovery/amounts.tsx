'use client';
import Link from 'next/link';
import { useState } from 'react';
import { CircleCheck, PenLine } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, RadioGroup } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { mutate } from '@/lib/client-api';
import type { Ways } from './dialogs';
import { AskDialog } from './parts';
import { brokerProblems, costLabel, hadLoad, isPart, localText, lower, milesWords, momentOf, money, upper, type Amounts, type Broker, type Person, type RecoveryDetail, type Who, type Worked } from './types';

const small = 'max-sm:min-h-10';
/** Who pays or gets something, by name; a driver whose name was removed has none. */
export function nameOf(data: Pick<RecoveryDetail, 'recovery' | 'earlier' | 'given'>, who: Who): string {
  if (who === 'FIRST') return data.recovery.driverName ?? 'The first driver';
  if (who === 'COMPANY') return 'Company';
  if (who === 'OWNER') return 'Truck owner';
  return hadLoad(data).find(driver => driver.id === who)?.name ?? 'A former driver';
}
const list = (words: string[]) => [...new Set(words)].join(', ').replace(/, ([^,]*)$/, ' and $1');
const signed = (cents: number) => cents < 0 ? `−${money(-cents)}` : `+${money(cents)}`;
/** "Sam Rivera gets $2,040.00", or owes it when it is below zero. */
export const getsWords = (person: Pick<Person, 'getsCents'>) => person.getsCents < 0 ? 'owes' : 'gets';
/** A figure and what it is about. */
const Figure = ({ label, cents, detail }: { label: string; cents: number | null; detail: string }) => <div className="rounded-md border border-border px-4 py-3">
  <dt className="text-sm font-medium">{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{money(cents) ?? '—'}</dd><dd className="mt-1 text-xs text-muted-foreground">{detail}</dd></div>;
export interface LineItem { key?: string; label: React.ReactNode; detail?: React.ReactNode; /** Who pays, or how many miles. */ middle?: string; amount: string | null; total?: boolean }
/** Lines of one sum: what it is, who pays it and the amount; the last may be their total. */
export function Lines({ items, wide = false }: { items: LineItem[]; /** With a middle column. */ wide?: boolean }) {
  return <ul className="text-sm leading-6">{items.map((item, index) => <li key={item.key ?? index} className={`grid grid-cols-12 gap-x-3 border-t py-2.5 ${item.total ? 'border-border-strong font-semibold' : 'border-border'}`}>
    <span className={`col-span-8 min-w-0 break-words${wide ? ' sm:col-span-6' : ''}`}>{item.label}{item.detail && <span className="block text-xs font-normal leading-5 text-muted-foreground">{item.detail}</span>}</span>
    {wide && <span className="order-last col-span-12 min-w-0 text-muted-foreground sm:order-none sm:col-span-3 sm:text-foreground">{item.middle}</span>}
    <span className={`col-span-4 text-right font-semibold tabular-nums${wide ? ' sm:col-span-3' : ''}`}>{item.amount ?? '—'}</span></li>)}</ul>;
}
const Part = ({ title, children }: { title: string; children: React.ReactNode }) => <section><h3 className="mb-2 text-sm font-semibold">{title}</h3>{children}</section>;

/** How one driver's amount is worked out, line by line. */
export function workedOut(data: Pick<RecoveryDetail, 'recovery' | 'earlier' | 'given'>, person: Person, keeps?: string | number | null): LineItem[] {
  const name = nameOf(data, person.id), isFirst = person.id === 'FIRST', driver = hadLoad(data).find(one => one.id === person.id), line = (label: string, cents: number) => cents ? [{ label, amount: signed(cents) }] : [];
  return [{ label: isFirst ? 'Pay by miles' : driver && isPart(data.recovery, driver) ? 'Pay for the miles they drove' : 'Pay agreed', amount: money(person.payCents) }, ...line('Empty miles', person.emptyCents), ...line(`Company keeps${keeps ? ` ${String(keeps).replace(/ ?%$/, '')}%` : ''}`, -person.keptCents), ...line(`Costs ${name} pays`, -person.costsCents),
    ...line('Saved on other drivers’ pay', person.savedCents), ...line(person.id === 'FIRST' ? 'Paid by the broker’s added money' : 'From the broker’s added money', person.brokerCents), ...line('Pay for miles nobody drove', person.nobodyDroveCents),
    { label: `${name} ${getsWords(person)}`, amount: money(Math.abs(person.getsCents)), total: true }];
}
/** Both sums, and that they are the same: never that each amount is right. */
export const Balance = ({ amounts, long = false }: { amounts: Amounts; long?: boolean }) => <p className="flex items-start gap-1.5 text-sm leading-6 text-success"><CircleCheck aria-hidden="true" className="mt-1 size-4 shrink-0" />
  <span>{long ? `Goes out and comes in are both ${money(amounts.outCents)}. This doesn’t check that each amount is right.` : `Both are ${money(amounts.outCents)}.`}</span></p>;

/** What each one gets or pays, as figures. */
function Figures({ data, amounts }: { data: RecoveryDetail; amounts: Amounts }) {
  const { costs } = data.money, drivers = hadLoad(data), bills = costs.filter(cost => cost.kind !== 'RATE_CUT'), kinds = (some: typeof costs) => list(some.map(cost => lower(costLabel(cost)))), keeps = amounts.companyKeepsCents, more = amounts.companyGetsCents - keeps;
  const role = (id: Who) => { const driver = drivers.find(one => one.id === id); return id === 'FIRST' ? 'First driver' : driver?.outcome ? `Stopped at ${driver.stoppedAt ?? 'an unknown place'}` : 'Recovery driver'; };
  // The extra pay and empty miles aren't costs with a kind, so they are named too.
  const some = (choice: { about: string; driverId: string | null }) => { const one = [...amounts.people, ...amounts.carriers].find(item => item.id === choice.driverId); return !!one && (choice.about === 'EXTRA' ? one.extraCents > 0 : 'emptyCents' in one && one.emptyCents > 0); };
  const paidBy = (who: Who) => { const about = { EXTRA: 'extra pay', EMPTY: 'empty miles' } as Record<string, string>, words = [...costs.filter(cost => cost.who === who).map(cost => lower(costLabel(cost))), ...data.money.choices.filter(choice => choice.who === who && about[choice.about] && some(choice)).map(choice => about[choice.about])]; return words.length ? upper(list(words)) : 'Nothing yet'; };
  const kept = drivers.filter(driver => driver.keepsPercent), received = [...(keeps ? [`${kept.map(driver => `${driver.keepsPercent}% of ${driver.name ?? 'a former driver'}’s pay`).join(', ')}`] : []), ...(more ? ['money left over'] : [])];
  return <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
    {amounts.people.map(person => <Figure key={person.id} label={`${nameOf(data, person.id)} ${getsWords(person)}`} cents={Math.abs(person.getsCents)} detail={role(person.id)} />)}
    {amounts.carriers.map(one => <Figure key={one.id} label={nameOf(data, one.id)} cents={one.priceCents} detail="Carrier, paid by the broker" />)}
    <Figure label="Bills" cents={amounts.billsCents} detail={bills.length ? upper(kinds(bills)) : 'None yet'} />
    {amounts.cutCents > 0 && <Figure label="Broker’s rate cut" cents={amounts.cutCents} detail="Taken off the load’s price" />}
    <Figure label="Company pays" cents={amounts.companyPaysCents} detail={paidBy('COMPANY')} />
    {amounts.companyGetsCents > 0 && <Figure label={more ? 'Company gets' : 'Company keeps'} cents={amounts.companyGetsCents} detail={upper(received.join(', '))} />}
    {amounts.ownerPaysCents > 0 && <Figure label="Truck owner pays" cents={amounts.ownerPaysCents} detail={paidBy('OWNER')} />}
    {amounts.notYet && <Figure label="Pay for the miles left" cents={amounts.notYet.payCents} detail={`${milesWords(amounts.notYet.miles)}, no driver yet`} />}
    {amounts.undecidedCents > 0 && <Figure label="Nobody chosen yet" cents={amounts.undecidedCents} detail="Choose who gets it" />}
  </dl>;
}
/** Why nothing is worked out: the price or miles are missing, leave none to drive, or don't add up. */
export function whyNot(data: Pick<RecoveryDetail, 'recovery' | 'earlier' | 'given'>, { milesOff }: Pick<Worked, 'milesOff'>, miles: (number | string | null)[]): string {
  if (milesOff === null) return 'Add the price and miles to see who gets what.';
  if (data.recovery.status !== 'AMOUNTS') return 'The miles driven must be fewer than the whole trip.';
  const sum = miles.map(one => Number(String(one ?? 0).replace(/,/g, '')).toLocaleString('en-US')).join(' + ');
  return `The miles don’t add up: ${sum} is ${milesOff > 0 ? `${milesOff.toLocaleString('en-US')} less` : `${(-milesOff).toLocaleString('en-US')} more`} than the whole trip.`;
}
/** "Lincoln, NE to Chicago, IL"; nothing when a place isn't known, or the first driver drove two parts. */
function stretch({ recovery, ...data }: RecoveryDetail, id: Who): string | undefined {
  const drivers = hadLoad(data), at = drivers.findIndex(driver => driver.id === id), start = recovery.firstStoppedAt ?? recovery.stoppedAt, driver = drivers[at];
  if (data.driving || recovery.firstStopProblem) return undefined;
  const from = at < 0 ? recovery.origin : at === 0 ? start : drivers[at - 1].stoppedAt, to = at < 0 ? start : driver.outcome ? driver.stoppedAt : recovery.deliveredAt && recovery.deliversTo;
  return from && to ? `${from} to ${to}` : undefined;
}
const missing = (amounts: Amounts) => amounts.broker.leftCents > 0 && amounts.undecidedCents > 0 || (amounts.nobodyDrove?.leftCents ?? 0) > 0 && amounts.undecidedCents > 0;

/** The estimate while the load is being recovered, and every amount once it ended (LrWayScreen, LrAmountsScreen). A draft until it is approved. */
export function AmountsCard({ data, busy }: { data: RecoveryDetail; busy: boolean }) {
  const { recovery, money: saved } = data, { amounts, broker } = saved, over = recovery.status === 'AMOUNTS', drivers = hadLoad(data), name = (who: Who) => nameOf(data, who);
  const unable = over && [recovery.problem, recovery.firstStopProblem, ...data.earlier.map(driver => driver.stopProblem)].includes('DRIVER');
  const pays = (who: Who) => who === 'FIRST' ? 'First driver pays' : `${name(who)} pays`, chosen = (about: string, driverId: string | null = null) => saved.choices.find(choice => choice.about === about && choice.driverId === driverId), who = (about: string, driverId: string) => chosen(about, driverId)?.who ?? 'FIRST';
  const why = (about: string, driverId: string | null = null) => chosen(about, driverId)?.reason, words = (...all: (string | null | undefined)[]) => all.filter(Boolean).join(' · ') || undefined;
  const edit = <Button asChild={!busy} size="sm" variant="outline" className={small} disabled={busy}>{busy ? <><PenLine aria-hidden="true" className="size-4" />Edit amounts</> : <Link href={`/load-recovery/${recovery.id}/amounts`}><PenLine aria-hidden="true" className="size-4" />Edit amounts</Link>}</Button>;
  const title = over ? <span className="inline-flex flex-wrap items-center gap-2">Amounts<Badge label="Draft" tone="warning" /></span> : 'Estimate so far';
  if (!amounts) return <Card><CardHeader title={title} actions={edit} />
    <CardBody className="space-y-4">{unable && <UnableReminder />}<p className="text-sm leading-6">{whyNot(data, saved, [recovery.milesDriven, ...drivers.map(driver => driver.miles)])}</p></CardBody></Card>;
  const costs: LineItem[] = [...[...amounts.people.slice(1), ...amounts.carriers].flatMap(one => {
    const driver = drivers.find(item => item.id === one.id), agreed = 'payCents' in one ? one.payCents : one.priceCents, carrier = driver?.kind === 'CARRIER', whole = driver && isPart(recovery, driver) && money(driver.agreedCents), by = `${whole ? `${money(agreed)} of the ${whole} ${carrier ? 'price' : 'agreed'}` : `${carrier ? 'Price' : 'Agreed'} ${money(agreed)}`}, by miles ${money(one.byMilesCents)}`;
    return [...(one.extraCents > 0 ? [{ label: `Extra pay for ${name(one.id)}`, detail: words(by, why('EXTRA', one.id)), middle: pays(who('EXTRA', one.id)), amount: money(one.extraCents) }] : []),
      ...(one.extraCents < 0 ? [{ label: `Saved on ${name(one.id)}’s ${carrier ? 'price' : 'pay'}`, detail: words(by, why('SAVED', one.id)), middle: `${who('SAVED', one.id) === 'FIRST' ? 'First driver' : name(who('SAVED', one.id))} gets it`, amount: `−${money(-one.extraCents)}` }] : []),
      ...('emptyCents' in one && one.emptyCents ? [{ label: `Empty miles, ${name(one.id)}`, detail: words(`${milesWords(driver?.emptyMiles ?? 0)} × ${money(driver?.emptyRateCents)}`, why('EMPTY', one.id)), middle: pays(who('EMPTY', one.id)), amount: money(one.emptyCents) }] : [])];
  }), ...saved.costs.map(cost => ({ key: cost.id, label: costLabel(cost), detail: cost.reason ?? undefined, middle: pays(cost.who), amount: money(cost.amountCents) }))];
  const added = amounts.broker, share = (cents: number) => cents === amounts.companyKeepsCents ? 'Company keeps' : 'Company gets', gone = amounts.nobodyDrove, all = chosen('BROKER');
  const shown = amounts.people.filter(person => person.id === 'FIRST' || person.keptCents || person.costsCents || person.savedCents || person.brokerCents || person.nobodyDroveCents);
  return <Card>
    <CardHeader className="sm:flex-nowrap" title={title} actions={edit}
      description={over ? `The load’s price is ${money(recovery.priceCents)} for ${milesWords(recovery.wholeMiles ?? 0)}. The workspace moves no money.` : 'Changes with every cost you add. You approve it after delivery.'} />
    <CardBody className="space-y-6">
      {unable && <UnableReminder />}
      <Figures data={data} amounts={amounts} />
      {missing(amounts) && <Alert tone="warning" title={`Choose who gets ${money(amounts.undecidedCents)}`}><p>{added.leftCents > 0 ? 'Some of the broker’s money isn’t used for costs.' : 'The broker still pays for miles nobody drove.'} Choose in Edit amounts.</p></Alert>}
      {over && <>
        <Part title="Pay by miles"><Lines wide items={[...amounts.people, ...amounts.carriers].map(one => ({ key: one.id, label: name(one.id), detail: stretch(data, one.id), middle: milesWords(one.miles), amount: money(one.byMilesCents) }))} /></Part>
        {gone && <Part title={`Not delivered, ${milesWords(gone.miles)} nobody drove`}><Lines items={[{ label: `Pay for the ${milesWords(gone.miles)} nobody drove`, detail: 'Nobody was going to be paid for it.', amount: money(gone.payCents) }, ...(gone.offCents ? [{ label: CUT_FROM, amount: `−${money(gone.offCents)}` }] : []),
          { label: 'The broker still pays', detail: gone.leftCents ? words(chosen('NOBODY_DROVE') ? `Goes to ${chosen('NOBODY_DROVE')!.who === 'COMPANY' ? 'the company' : name(chosen('NOBODY_DROVE')!.who)}` : 'Nobody chosen yet', why('NOBODY_DROVE')) : undefined, amount: money(gone.leftCents), total: true }]} /></Part>}
        {costs.length > 0 && <Part title="Costs"><Lines wide items={costs} /></Part>}
        {broker.answer !== 'NOT_ASKED' && <Part title="More money from the broker"><Lines wide items={[{ label: brokerWords(broker), detail: <BrokerWhen broker={broker} at={recovery.broker} />,
          middle: broker.answer !== 'AGREED' ? 'Not counted' : all && all.who !== 'FIRST' ? `${name(all.who)} gets it` : `Pays ${name('FIRST')}’s costs first`, amount: broker.answer === 'AGREED' ? `+${money(broker.agreedCents)}` : null },
        ...(added.leftCents ? [{ label: 'Not used for costs', detail: why('BROKER_LEFT') ?? undefined, middle: chosen('BROKER_LEFT') ? `${name(chosen('BROKER_LEFT')!.who)} gets it` : 'Nobody chosen yet', amount: money(added.leftCents) }] : [])]} />{all?.reason && <p className="text-xs leading-5 text-muted-foreground">{all.reason}</p>}</Part>}
        {shown.map(person => <Part key={person.id} title={`How ${name(person.id)}’s amount is worked out`}><Lines items={workedOut(data, person, drivers.find(driver => driver.id === person.id)?.keepsPercent)} />
          {person.getsCents < 0 && <p className="pt-2 text-xs leading-5 text-muted-foreground">The workspace doesn’t collect it. Whoever pays the drivers does.</p>}</Part>)}
        <Part title="Goes out and comes in"><div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <Lines items={[{ label: 'Drivers get', detail: list(amounts.people.filter(person => person.getsCents > 0).map(person => money(person.getsCents))), amount: money(amounts.driversGetCents) }, ...amounts.carriers.map(one => ({ label: `${name(one.id)}, paid by the broker`, amount: money(one.priceCents) })), ...(amounts.billsCents ? [{ label: 'Bills', amount: money(amounts.billsCents) }] : []),
            ...(amounts.cutCents ? [{ label: 'Broker’s rate cut', amount: money(amounts.cutCents) }] : []), ...(amounts.companyGetsCents ? [{ label: share(amounts.companyGetsCents), amount: money(amounts.companyGetsCents) }] : []), ...(amounts.undecidedCents ? [{ label: 'Nobody chosen yet', amount: money(amounts.undecidedCents) }] : []), { label: 'Goes out', amount: money(amounts.outCents), total: true }]} />
          <Lines items={[{ label: 'Load’s price', amount: money(recovery.priceCents) }, ...(added.addedCents ? [{ label: 'Broker’s added money', amount: money(added.addedCents) }] : []), ...(amounts.companyPaysCents ? [{ label: 'Company pays', amount: money(amounts.companyPaysCents) }] : []), ...(amounts.ownerPaysCents ? [{ label: 'Truck owner pays', amount: money(amounts.ownerPaysCents) }] : []),
            ...(amounts.driversOweCents ? [{ label: 'Drivers owe', detail: list(amounts.people.filter(person => person.getsCents < 0).map(person => name(person.id))), amount: money(amounts.driversOweCents) }] : []), { label: 'Comes in', amount: money(amounts.inCents), total: true }]} />
        </div><div className="mt-3"><Balance amounts={amounts} /></div></Part>
      </>}
    </CardBody></Card>;
}
const UnableReminder = () => <Alert tone="warning" title="Check before taking money from this driver"><p>Charging a driver who was sick, out of hours or felt unsafe may break US rules. Ask the company’s lawyer if you aren’t sure.</p></Alert>;

const brokerWords = (broker: Broker) => broker.answer === 'AGREED' ? `Agreed to ${money(broker.agreedCents)}${broker.askedCents ? ` of the ${money(broker.askedCents)} you asked for` : ''}` : broker.answer === 'REFUSED' ? `Refused${broker.askedCents ? ` the ${money(broker.askedCents)} you asked for` : ' to pay more'}` : `Asked for ${money(broker.askedCents)}, no answer yet`;
const BrokerWhen = ({ broker, at }: { broker: Broker; at: string | null }) => <>{broker.agreedBy && `${broker.agreedBy}${at ? ` at ${at}` : ''}, `}<LocalTime iso={broker.answeredAt ?? broker.askedAt} format="dayTime" /></>;
export const CUT_FROM = 'Broker’s rate cut, taken from this pay', EXTRA_ONLY = 'Only the extra money, not the whole price. In dollars.', ASKED_AT = 'When you asked', ANSWERED_AT = 'When they answered', YOUR_TIME = 'Your time.';
/** Beside the load while it is being recovered. Once it ended, Edit amounts has the broker's answer. */
export function BrokerCard({ broker, at, busy, onOpen }: { broker: Broker; /** The broker's name. */ at: string | null; busy: boolean; onOpen: () => void }) {
  const asked = broker.answer === 'ASKED', [label, tone] = ({ ASKED: ['Asked, no answer yet', 'warning'], AGREED: ['Agreed', 'success'], REFUSED: ['Refused', 'neutral'] } as const)[broker.answer as 'ASKED'] ?? ['', 'neutral'];
  return <Card><CardHeader title="More money from the broker" actions={asked && <Button size="sm" variant="outline" className={small} disabled={busy} onClick={onOpen}>Record answer</Button>} />
    <CardBody className="space-y-3 text-sm leading-6">{broker.answer === 'NOT_ASKED' ? <><p>Not asked yet.</p><Button size="sm" variant="outline" className={small} disabled={busy} onClick={onOpen}>Record what you asked</Button></>
      : <><Badge label={label} tone={tone} />{asked ? <p>You asked for {money(broker.askedCents)}, <LocalTime iso={broker.askedAt} format="dayTime" />. It isn’t in the estimate until they agree.</p>
        : <p>{brokerWords(broker)}.<span className="block text-xs text-muted-foreground"><BrokerWhen broker={broker} at={at} /></span></p>}</>}</CardBody></Card>;
}
const ANSWERS = [{ value: 'AGREED', label: 'Agreed' }, { value: 'REFUSED', label: 'Refused' }];
/** Record what you asked, then Record answer. */
export function BrokerDialog({ row, broker, onSaved, ...ways }: Ways & { broker: Broker }) {
  const answering = broker.answer === 'ASKED', [answer, setAnswer] = useState(answering ? 'AGREED' : 'ASKED'), [now] = useState(() => localText(new Date().toISOString()));
  return <AskDialog {...ways} title={answering ? 'Record the broker’s answer' : 'Record what you asked'} submit={answering ? 'Save answer' : 'Save'} sending="Saving…" description={answering ? `You asked for ${money(broker.askedCents)}.` : undefined}
    check={values => brokerProblems({ asked: money(broker.askedCents) ?? '', askedAt: '', agreed: '', agreedBy: '', answeredAt: '', ...values, answer })}
    onSend={async values => { await mutate(`load-recoveries/${row.id}/broker`, 'PATCH', { version: row.version, answer, asked: answering ? money(broker.askedCents) : values.asked, askedAt: answering ? broker.askedAt : momentOf(values.askedAt, null),
      agreed: values.agreed || null, agreedBy: values.agreedBy || null, answeredAt: answering ? momentOf(values.answeredAt, null) : null }); onSaved(answering ? 'Broker’s answer saved' : 'Saved what you asked'); }}>
    {errors => <>
      {answering ? <>
        <RadioGroup name="answer" label="What did the broker say?" options={ANSWERS} value={answer} onChange={setAnswer} />
        {answer === 'AGREED' && <><Input name="agreed" label="They agreed to" width="full" hint={EXTRA_ONLY} inputMode="decimal" error={errors.agreed} maxLength={20} autoComplete="off" required />
          <Input name="agreedBy" label="Who agreed" width="full" hint="Their name." error={errors.agreedBy} maxLength={120} autoComplete="off" required /></>}
        <Input name="answeredAt" type="datetime-local" label={ANSWERED_AT} width="full" hint={YOUR_TIME} defaultValue={now} error={errors.answeredAt} required />
      </> : <>
        <Input name="asked" label="You asked for" width="full" hint={EXTRA_ONLY} inputMode="decimal" error={errors.asked} maxLength={20} autoComplete="off" required />
        <Input name="askedAt" type="datetime-local" label={ASKED_AT} width="full" hint={YOUR_TIME} defaultValue={now} error={errors.askedAt} required />
        <p className="text-sm leading-6 text-muted-foreground">The workspace doesn’t write to the broker. Call or email them yourself.</p>
      </>}
    </>}
  </AskDialog>;
}
