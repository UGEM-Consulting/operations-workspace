import { costLabel, firstName, hadLoad, lower, milesWords, money, upper, type About, type Amounts, type Approval, type Cost, type Missing, type RecoveryDetail, type Who } from './types.ts';

// The words of an approval (section 98, slice 3b). Every amount in them is the API's; nothing here is added up.
type Named = Pick<RecoveryDetail, 'recovery' | 'earlier' | 'given'>;
/** Who pays or gets something, by name; a driver whose name was removed has none. */
export function nameOf(data: Named, who: Who): string {
  if (who === 'FIRST') return data.recovery.driverName ?? 'The first driver';
  if (who === 'COMPANY') return 'Company';
  if (who === 'OWNER') return 'Truck owner';
  return hadLoad(data).find(driver => driver.id === who)?.name ?? 'A former driver';
}
export const listed = (words: string[]) => words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '';
const payer = (data: Named, who: Who) => who === 'COMPANY' ? 'the company' : who === 'OWNER' ? 'the truck owner' : nameOf(data, who);

/** The page's data as one approval had it, so its lines are shown the way the newest ones are. */
export function asApproved(data: RecoveryDetail, approval: Approval): RecoveryDetail {
  const then = <T extends { id: string }>(driver: T): T => ({ ...driver, ...approval.drivers.find(one => one.id === driver.id) }), { costs, choices, broker, amounts, priceCents, wholeMiles, milesDriven } = approval;
  const held = costs.flatMap(cost => cost.receipts ?? []), receipts = data.receipts && { ...data.receipts, takes: false, items: data.receipts.items.filter(one => held.includes(one.id)) };
  return { ...data, receipts, recovery: { ...data.recovery, status: 'FINISHED', priceCents, wholeMiles, milesDriven }, earlier: data.earlier.map(then), given: data.given && then(data.given), money: { costs, choices, broker, amounts, milesOff: null } };
}
/** "Sam Rivera gets $2,040.00, Jo Kim gets $3,400.00 and the company pays $600.00." */
export function approveWords(data: RecoveryDetail): string {
  const { amounts } = data.money;
  if (!amounts) return '';
  return `${upper(listed([...amounts.people.map(one => `${nameOf(data, one.id)} ${one.getsCents < 0 ? 'owes' : 'gets'} ${money(Math.abs(one.getsCents))}`), ...(amounts.companyPaysCents ? [`the company pays ${money(amounts.companyPaysCents)}`] : []), ...(amounts.companyGetsCents ? [`the company gets ${money(amounts.companyGetsCents)}`] : []), ...(amounts.ownerPaysCents ? [`the truck owner pays ${money(amounts.ownerPaysCents)}`] : [])]))}.`;
}
/** "Sam Rivera $2,040.00, Jo Kim $3,400.00, company pays $600.00" */
export const approvalWords = (data: Named, { amounts }: Approval) => [...amounts.people.map(one => `${nameOf(data, one.id)} ${one.getsCents < 0 ? `owes ${money(-one.getsCents)}` : money(one.getsCents)}`), ...(amounts.companyPaysCents ? [`company pays ${money(amounts.companyPaysCents)}`] : []), ...(amounts.companyGetsCents ? [`company gets ${money(amounts.companyGetsCents)}`] : []), ...(amounts.ownerPaysCents ? [`truck owner pays ${money(amounts.ownerPaysCents)}`] : [])].join(', ');

const COMPANY = ['COMPANY_PAYS', 'COMPANY_GETS'];
/** What changed for each one since the approval before, and who it changed nothing for. */
export function changeWords(data: Pick<RecoveryDetail, 'recovery' | 'earlier' | 'given' | 'changes'>): string {
  const items = data.changes?.items ?? [], carrier = (id: string) => hadLoad(data).find(one => one.id === id)?.kind === 'CARRIER';
  const says = items.filter(one => one.byCents).map(({ id, wasCents: was, nowCents: now, byCents }) => {
    const by = `${money(Math.abs(byCents))} ${byCents < 0 ? 'less' : 'more'}`;
    if (carrier(id)) return `${nameOf(data, id)}’s price was ${money(was)} before and is ${money(now)} now, ${by}.`;
    if (id === 'COMPANY_PAYS' || id === 'OWNER_PAYS') return `The ${id === 'OWNER_PAYS' ? 'truck owner' : 'company'} paid ${money(was)} before and pays ${money(now)} now, ${by}.`;
    if (id === 'COMPANY_GETS') return `The company got ${money(was)} before and gets ${money(now)} now, ${by}.`;
    return `${nameOf(data, id)} ${was < 0 ? 'owed' : 'had'} ${money(Math.abs(was))} before and ${now < 0 ? 'owes' : 'gets'} ${money(Math.abs(now))} now${was < 0 === now < 0 ? `, ${money(Math.abs(byCents))} ${Math.abs(now) < Math.abs(was) ? 'less' : 'more'}` : ''}.`;
  });
  const same = [...items.filter(one => !one.byCents && !COMPANY.includes(one.id) && one.id !== 'OWNER_PAYS').map(one => nameOf(data, one.id)), ...(items.some(one => COMPANY.includes(one.id) && one.byCents) ? [] : ['the company'])];
  return says.length ? [...says, ...(same.length ? [`Nothing changed for ${listed(same).replace(/ and ([^,]*)$/, ' or $1')}.`] : [])].join(' ') : 'No amount changed.';
}
export const changeLabel = (data: Named, id: string) => ({ COMPANY_PAYS: 'Company pays', COMPANY_GETS: 'Company gets', OWNER_PAYS: 'Truck owner pays' })[id] ?? nameOf(data, id);
/** A typed reason as a sentence. */
export const sentence = (words: string) => /[.!?]$/.test(words) ? upper(words) : `${upper(words)}.`;

const COST: Record<string, string> = { TOW: 'the tow', PARKING: 'the parking', TICKET: 'the ticket', HOTEL: 'the hotel', REPAIR: 'the repair', RATE_CUT: 'the broker’s rate cut' };
/** What is missing before approving, in words, and the field of Edit amounts where it is typed; none for the load number, which Edit details has. */
export function missingWords(data: RecoveryDetail, item: Missing): { words: string; field: string | null } {
  const { recovery, money: { costs, choices, amounts, milesOff } } = data, cost = costs.find(one => one.id === item.costId), choice = choices.find(one => one.about === item.about && one.driverId === item.driverId), key = item.driverId ? `${item.about} ${item.driverId}` : String(item.about), whose = item.driverId ? nameOf(data, item.driverId) : '';
  const about: Record<About, string> = { EXTRA: `pays the extra pay for ${whose}`, EMPTY: `pays the empty miles of ${whose}`, SAVED: `gets what was saved on ${whose}`, BROKER: 'gets the broker’s added money', BROKER_LEFT: 'gets what is left of the broker’s money', NOBODY_DROVE: 'gets what the broker still pays' };
  const miles = [recovery.milesDriven, ...hadLoad(data).map(driver => driver.miles)].map(one => (one ?? 0).toLocaleString('en-US')).join(' + '), off = Math.abs(milesOff ?? 0).toLocaleString('en-US');
  if (item.what === 'LOAD_NUMBER') return { words: 'The load number', field: null };
  if (item.what === 'PRICE') return { words: 'The load’s price', field: 'price' };
  if (item.what === 'WHOLE_MILES') return { words: 'The miles of the whole trip', field: 'wholeMiles' };
  if (item.what === 'MILES_DRIVEN') return { words: `The miles ${nameOf(data, 'FIRST')} drove`, field: 'milesDriven' };
  if (item.what === 'MILES_OFF') return { words: `Miles: ${miles} is ${off} ${(milesOff ?? 0) > 0 ? 'less' : 'more'} than the whole trip`, field: 'milesDriven' };
  if (item.what === 'COST_REASON') return { words: `Why ${payer(data, cost?.who ?? '')} pays ${COST[cost?.kind ?? ''] ?? 'the other cost'}`, field: `reason ${item.costId}` };
  if (item.what === 'CHOICE_REASON' && item.about) return { words: `Why ${payer(data, choice?.who ?? '')} ${about[item.about]}`, field: `why ${key}` };
  if (item.what === 'NOBODY_CHOSEN') return { words: item.about === 'NOBODY_DROVE' ? `Who gets the ${money(amounts?.nobodyDrove?.leftCents)} the broker still pays` : `Who gets the ${money(amounts?.broker.leftCents)} left of the broker’s money`, field: `who ${key}` };
  return { words: 'Something in Edit amounts', field: 'price' };
}
/** The id of a field in Edit amounts, for a link to it. */
export const fieldId = (field: string) => `amounts-${field.replaceAll(' ', '-')}`;

/** What a cost took from whoever pays it: a rate cut less than its amount, once miles nobody drove took a part (the API's own figure). */
export const paidCents = (amounts: Amounts | null, cost: Pick<Cost, 'id' | 'amountCents'>) => amounts?.cuts.find(cut => cut.id === cost.id)?.paidCents ?? cost.amountCents;
/** Who can clear text an approval of this person's own names, and an approver whose account is gone. */
export const ASK_SOMEONE_ELSE = 'You approved these amounts. To clear this, ask another recovery manager, the GM or an administrator.', LEFT = 'someone who left';

/** What someone pays, each with its amount: extra pay, empty miles, costs, and what a rate cut really took from them. An Other cost's name stays in the workspace. */
function pays(data: RecoveryDetail, who: Who): [string, number][] {
  const { amounts, costs, choices } = data.money, chosen = (about: About, driverId: string) => choices.find(one => one.about === about && one.driverId === driverId)?.who ?? 'FIRST';
  return [...[...(amounts?.people.slice(1) ?? []), ...(amounts?.carriers ?? [])].flatMap(one => [...(one.extraCents > 0 && chosen('EXTRA', one.id) === who ? [[`extra pay for ${nameOf(data, one.id)}`, one.extraCents] as [string, number]] : []),
    ...('emptyCents' in one && one.emptyCents && chosen('EMPTY', one.id) === who ? [[`empty miles${(amounts?.people.length ?? 0) > 2 ? ` of ${nameOf(data, one.id)}` : ''}`, one.emptyCents] as [string, number]] : [])]),
  ...costs.filter(cost => cost.who === who).map((cost): [string, number] => [cost.kind === 'OTHER' ? 'other' : lower(costLabel(cost)), paidCents(amounts, cost)]).filter(([, cents]) => cents > 0)];
}
const named = (lines: [string, number][]) => listed(lines.map(([label, cents]) => `${label} ${money(cents)}`));
/** What whoever pays the drivers is sent: the newest approval, with what is already counted. Never a reason, a note or a phone. `when` is the time of the approval as this person reads it. */
export function copyText(data: RecoveryDetail, when: (iso: string) => string): string {
  const { recovery, approvals } = data, approval = approvals.at(-1), { amounts } = data.money;
  if (!approval || !amounts || recovery.status !== 'FINISHED') return '';
  const drivers = hadLoad(data), before = approvals.at(-2), short = (lines: [string, number][]) => lines.length ? ` (${listed(lines.map(([label]) => label))})` : '';
  const counted = amounts.people.flatMap(person => {
    const keeps = drivers.find(one => one.id === person.id)?.keepsPercent, off: [string, number][] = [...(person.keptCents ? [[`the company’s ${keeps ? `${keeps}%` : 'part'}`, person.keptCents] as [string, number]] : []), ...pays(data, person.id)];
    const added = ([['saved on other drivers’ pay', person.savedCents], ['from the broker', person.brokerCents], [`for ${milesWords(amounts.nobodyDrove?.miles ?? 0)} nobody drove`, person.nobodyDroveCents]] as [string, number][]).filter(([, cents]) => cents > 0);
    if (!off.length && !added.length) return [];
    const plus = [...(person.emptyCents ? [`${money(person.emptyCents)} for empty miles`] : []), ...added.map(([label, cents]) => `${money(cents)} ${label}`)];
    return [`Already counted in ${nameOf(data, person.id)}’s amount: ${[...(off.length ? [`taken off, ${named(off)}`] : []), ...(plus.length ? [`added, ${listed(plus)}`] : [])].join('; ')}. Don’t take off or add them again.`];
  });
  return [`Load recovery ${recovery.numberLabel}${recovery.loadNumber ? ` · Load ${recovery.loadNumber}` : ''}. Approval ${approval.number}, by ${approval.by ?? LEFT}, ${when(approval.approvedAt)}.${before ? ` It replaces approval ${before.number}.` : ''}`,
    ...amounts.people.map(({ id, getsCents }) => getsCents < 0 ? `${nameOf(data, id)} owes ${money(-getsCents)}. Pay nothing.` : getsCents ? `Pay ${nameOf(data, id)} ${money(getsCents)}.` : `Pay ${nameOf(data, id)} nothing.`),
    ...amounts.carriers.map(one => `${nameOf(data, one.id)}: ${money(one.priceCents)}, paid by the broker. Nothing to pay.`),
    ...(amounts.companyPaysCents ? [`The company pays ${money(amounts.companyPaysCents)}${short(pays(data, 'COMPANY'))}.`] : []), ...(amounts.companyGetsCents ? [`The company gets ${money(amounts.companyGetsCents)}.`] : []), ...(amounts.ownerPaysCents ? [`The truck owner pays ${money(amounts.ownerPaysCents)}${short(pays(data, 'OWNER'))}.`] : []),
    ...counted, ...(amounts.nobodyDrove?.offCents ? [`Of the broker’s rate cut, ${money(amounts.nobodyDrove.offCents)} was taken from pay for miles nobody drove, so nobody pays that part.`] : [])].join('\n');
}
/** "Approval 1. Sam gets $2,040.00. Costs taken off: $960.00, of which the broker pays $500.00." */
export function tellWords(data: Named, approval: Approval, id: Who): string {
  const person = approval.amounts.people.find(one => one.id === id), who = firstName(nameOf(data, id));
  if (!person) return `Approval ${approval.number}.`;
  const covered = id === 'FIRST' && person.brokerCents > 0 && person.brokerCents <= person.costsCents;
  return [`Approval ${approval.number}. ${who} ${person.getsCents < 0 ? 'owes' : 'gets'} ${money(Math.abs(person.getsCents))}.`, ...(person.costsCents ? [`Costs taken off: ${money(person.costsCents)}${covered ? `, of which the broker pays ${money(person.brokerCents)}` : ''}.`] : []), ...(person.keptCents ? [`The company keeps ${money(person.keptCents)}.`] : [])].join(' ');
}
