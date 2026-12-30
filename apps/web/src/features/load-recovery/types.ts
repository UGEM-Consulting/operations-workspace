import type { StatusTone } from '@/components/ui/status-badge';
import { US_STATES } from '../../lib/us-states.ts';

// Load recovery (section 98): a load whose driver can't deliver it. The API owns every rule; the checks here only save a trip.
/** Where a driver's miles come from: MAP, HAND (an estimate changed afterwards) or TYPED; who and when. */
export interface MilesSource { milesFrom?: string | null; milesBy?: string | null; milesAt?: string | null }
/** One answer of the map (slice 5a). No stop on empty miles: the miles are `drivenMiles`. */
export interface Estimate { id: string; from: string; stop: string | null; to: string; /** The places it found. */ found: string[]; drivenMiles: number; leftMiles: number }
/** The API's split of the trip by the map's miles. `miles` go in the field, `total` were split; `far`: the map and what is typed are more than 10% apart. */
export interface Split { miles: number; driven: number; left: number; wholeMiles: number | null; total: number | null; mapMiles: number; /** The whole trip by the map. */ whole: number; far: boolean }
/** Longitude, latitude. */
export type Point = [number, number];
/** The route to draw, for as long as the load is under way: everyone's stretch who stopped, then what is left. Miles are those saved. */
export interface Route { legs: { driverId: string; kind: string; name: string | null; from: string; stop: string; miles: number | null; milesFrom: string | null; /** With miles from before this stretch in them. */ inAll: boolean; line: Point[] }[]; left: { to: string; miles: number | null; line: Point[] } }
/** What an estimate just made says besides: its line, when the map gave one. */
export interface MadeEstimate extends Estimate { line?: { driven: Point[]; left: Point[] } | null }
/** The part of the trip whoever stopped last drove, and the estimate behind their miles. */
export interface Stretch { driverId: string; from: string | null; stop: string | null; to: string | null; startMiles: number; beforeMiles: number; estimate: Estimate | null }
export type RecoveryStatus = 'NEW' | 'FINDING' | 'ON_THE_WAY' | 'AMOUNTS' | 'FINISHED' | 'NOT_NEEDED';
export interface RecoveryRow extends MilesSource {
  id: string; number: number; numberLabel: string; status: RecoveryStatus; problem: string; problemReason: string | null; note: string | null; stoppedAt: string; exactPlace: string | null;
  origin: string | null; deliversTo: string | null; loadNumber: string | null; broker: string | null; /** The receiver's local time as typed, "2026-12-29T16:00". */ deliveryDue: string | null; claimNumber: string | null;
  mcId: string; mc: string; dispatcherId: string | null; dispatcherRemoved: boolean; dispatcher: string | null; managerId: string | null; manager: string | null; createdBy: string | null; createdByRole?: string | null; version: number; createdAt: string;
  driverName: string | null; phone: string | null; truckNumber: string | null; truckType: string | null; trailerNumber: string | null;
  /** From the rate confirmation, and how far the first driver came. */ priceCents: number | null; wholeMiles: number | null; milesDriven: number | null;
  /** The receiver's local time as typed; none on a load that wasn't delivered. */ deliveredAt: string | null; late: boolean; givenTo: string | null; /** RECOVERY, or CARRIER for one the broker found. */ givenKind?: string | null; givenTruck: string | null; /** How many drivers were asked. */ asked: number; /** How many times its amounts were approved. */ approvals?: number;
  /** Where the first driver stopped, once someone stopped after them: stoppedAt is always the last stop. */ firstStoppedAt?: string | null;
  /** Why the first driver stopped again, after driving on; problem and problemReason stay those of the first stop. */ firstStopProblem?: string | null; firstStopReason?: string | null;
}
/** A driver asked, or the one who has the load. */
export interface RecoveryDriver extends MilesSource { /** Behind their empty miles, while they are still the map's. */ emptyEstimate?: Estimate | null; id: string; kind: string; name: string | null; phone: string | null; truckNumber: string | null; truckType: string | null; mcId: string | null; mc: string | null; place: string | null; emptyMiles: number | null; emptyRateCents: number | null;
  answer: string | null; wantsCents: number | null; agreedCents: number | null; expectedAt: string | null; miles: number | null; payCents: number | null; /** The percent of the pay agreed the company keeps. */ keepsPercent?: number | null; safety: string | null; safetyAskedBy: string | null;
  /** STOPPED with the load, where and why; it isn't theirs any more. */ outcome?: string | null; stoppedAt?: string | null; stopProblem?: string | null; stopReason?: string | null }
/** Who stopped last, whose truck another driver could drive. A carrier's truck isn't ours. */
export interface StoppedTruck { id: string; name: string | null; carrier: boolean; truckNumber: string | null; truckType: string | null; mcId: string | null; mc: string | null }
export interface PutBack { to: string; /** Someone it would keep busy is on another recovery by now. */ blockedBy: { id: string; numberLabel: string; name: string } | null }
/** The miles left and their pay by miles, worked out by the API. */
export interface Offer { milesLeft: number; payCents: number; perMileCents: number }
export interface Calculation { split?: Split | null; /** Known without a price too. */ milesLeft?: number | null; offer: Offer | null; /** Below zero is a saving. */ extraCents: number | null; emptyCents: number | null; partCents: number | null; /** What the company keeps of the pay, and what is left for the driver. */ keepsCents?: number | null; driverCents?: number | null }
export interface RecoveryEvent { id: string; kind: string; body: string | null; shared: boolean; metadata: Record<string, unknown>; /** Named by the event; empty once a driver's name was removed. */ driver?: string | null; safety?: string | null; /** The recovery driver who pays or gets it. */ payer?: string | null; by: string | null; createdAt: string; clearedAt: string | null; clearedBy: string | null; clearReason: string | null; /** Its typed text can be cleared for good. */ clearable: boolean; /** Only by someone else: an approval of this person holds it. */ someoneElse?: boolean }
export interface RecoveryWarnings {
  /** The same load is on a recovery this team lead can't open. */ elsewhere?: boolean;
  reported: { id: string; numberLabel: string }[];
  busy: { id: string; numberLabel: string; name: string; truckNumber?: string | null; sameName: boolean; samePhone: boolean; sameTruck: boolean }[];
}
export interface RecoveryDetail { recovery: RecoveryRow; events: RecoveryEvent[]; warnings: RecoveryWarnings; /** The person reading is its recovery manager. */ mine: boolean;
  asked: RecoveryDriver[]; given: RecoveryDriver | null; /** Null once the first driver drove the rest, and when it is over. */ stretch: Stretch | null; /** Null without an estimate of where the load stopped last. */ route?: Route | null; /** Null from an older API. */ receipts?: Receipts | null; /** Null until the price and miles are in. */ offer: Offer | null; /** The first driver, while they drive on themselves. */ driving: RecoveryDriver | null; /** Who stopped after the first driver, in order. */ earlier: RecoveryDriver[];
  stopped: StoppedTruck; /** The first driver's pay by miles so far. */ firstPayCents: number | null; money: Money; can: { notNeeded: boolean; /** After it ended by mistake. */ putBack: PutBack | null; editAmounts: boolean; approve: boolean; reopen: boolean };
  /** In order; the newest is what Finished shows. */ approvals: Approval[]; /** Since the approval before. */ changes: { since: number; items: Change[] } | null; /** What stops approving. */ missing: Missing[]; /** Costs whose typed name this person can clear. */ clearNames: string[]; /** Whether they can clear who agreed at the broker. */ clearAgreedBy: boolean }
// Approving (slice 3b).
export interface Told { toldAt: string; how: string; disputed: boolean; said: string | null; version: number; by: string | null }
export interface Approval extends Omit<Money, 'milesOff' | 'amounts'> { id: string; number: number; by: string | null; approvedAt: string; priceCents: number; wholeMiles: number; milesDriven: number; amounts: Amounts;
  drivers: Pick<RecoveryDriver, 'id' | 'miles' | 'agreedCents' | 'payCents' | 'emptyMiles' | 'emptyRateCents' | 'keepsPercent'>[]; /** Who is told their amount; null until they were. */ tell: { id: Who; driverId: string; told: Told | null }[] }
/** `id`: a driver, a carrier, COMPANY_PAYS, COMPANY_GETS or OWNER_PAYS. */
export interface Change { id: string; wasCents: number; nowCents: number; byCents: number }
export interface Missing { what: string; costId?: string; about?: About; driverId?: string | null }
// The amounts (slice 3a), all worked out by the API (calculation.ts); the pages only show them.
/** FIRST, COMPANY, OWNER, or a recovery driver's id. */
export type Who = string;
export interface Cost { id: string; kind: string; name: string | null; amountCents: number; who: Who; reason: string | null; /** In an approval, once they were cleared. */ reasonCleared?: object; nameCleared?: object; /** In an approval: the receipts it was based on. */ receipts?: string[] }
/** Its details go once it is cleared. `cost`: the kind, also of a cost removed since. */
export interface Receipt { id: string; costId: string; cost: string; number: number; pages: number | null; by: string | null; createdAt: string; clearedAt: string | null; clearedBy: string | null; /** Only someone else can clear it: an approval of this person holds it. */ someoneElse: boolean }
/** `takes`: its state lets one be added. */
export interface Receipts { most: number; storage: boolean; takes: boolean; items: Receipt[] }
export type About = 'EXTRA' | 'SAVED' | 'EMPTY' | 'BROKER' | 'BROKER_LEFT' | 'NOBODY_DROVE';
export interface AmountChoice { about: About; driverId: string | null; who: Who; reason: string | null; reasonCleared?: object }
export interface Broker { answer: 'NOT_ASKED' | 'ASKED' | 'AGREED' | 'REFUSED'; askedCents: number | null; askedAt: string | null; agreedCents: number | null; agreedBy: string | null; answeredAt: string | null; /** In an approval, once who agreed was cleared. */ agreedByCleared?: object }
export interface Person { id: Who; miles: number; byMilesCents: number; payCents: number; keptCents: number; emptyCents: number; extraCents: number; costsCents: number; savedCents: number; brokerCents: number; nobodyDroveCents: number; /** Less than zero: they owe it. */ getsCents: number }
export interface Amounts { people: Person[]; carriers: { id: string; miles: number; byMilesCents: number; priceCents: number; extraCents: number }[]; billsCents: number; cutCents: number; /** What each rate cut took from whoever pays it. */ cuts: { id: string; paidCents: number }[]; carriersCents: number; companyPaysCents: number; companyGetsCents: number; companyKeepsCents: number; ownerPaysCents: number;
  broker: { addedCents: number; coversCents: number; leftCents: number }; nobodyDrove: { miles: number; payCents: number; offCents: number; leftCents: number } | null; notYet: { miles: number; payCents: number } | null;
  undecidedCents: number; driversGetCents: number; driversOweCents: number; outCents: number; inCents: number }
/** `milesOff`: how many miles are missing from the whole trip once the load ended; less than zero is too many. */
export interface Worked { split?: Split | null; amounts: Amounts | null; milesOff: number | null }
export interface Money extends Worked { costs: Cost[]; choices: AmountChoice[]; broker: Broker }
export interface RecoveryList { items: RecoveryRow[]; counts: Record<string, number>; page: number; pageCount: number; pageSize: number; total: number }
/** What Dispatch, a team lead or Safety gets of a recovery: the API sends nothing else (slice 4). problemReason and firstStopReason only for Safety. */
export type ReaderRow = Pick<RecoveryRow, 'id' | 'number' | 'numberLabel' | 'status' | 'problem' | 'note' | 'stoppedAt' | 'origin' | 'deliversTo' | 'loadNumber' | 'broker' | 'deliveryDue' | 'mc' | 'dispatcher' | 'dispatcherRemoved' | 'manager' | 'createdBy' | 'createdAt' | 'driverName' | 'truckNumber' | 'truckType' | 'trailerNumber' | 'deliveredAt' | 'late' | 'givenTo' | 'givenKind' | 'givenTruck' | 'asked' | 'firstStoppedAt' | 'firstStopProblem' | 'firstStopReason'>
  & { problemReason?: string | null; /** When whoever has the load is expected, the receiver's time as typed. */ expectedAt: string | null; /** The first driver drives on themselves. */ firstDrives: boolean };
export interface ReaderDetail { reader: true; recovery: ReaderRow; events: ReaderEvent[] }
/** What a step's words are made of. */
type Step = Omit<RecoveryEvent, 'clearReason' | 'clearable'>;
export type ReaderEvent = Step & { /** The reader's own step. */ own: boolean };
export interface ReaderList extends Omit<RecoveryList, 'items'> { reader: true; /** A team lead who leads no team now. */ noTeam?: boolean; items: ReaderRow[] }
export interface Choice { id: string; name: string }
export interface RecoveryOptions { /** They report a stopped load; they don't start one. */ reader?: boolean; /** A team lead: only their teams' dispatchers, and one is needed. */ needsDispatcher?: boolean; mcs: Choice[]; dispatchers: Choice[]; /** Who in Safety can be named as asked. */ safety: (Choice & { role: string })[] }

export const STEPS = ['New', 'Finding a driver', 'On the way', 'Amounts to approve', 'Finished'] as const;
const STEP: Partial<Record<string, number>> = { NEW: 0, FINDING: 1, ON_THE_WAY: 2, AMOUNTS: 3, FINISHED: 4 };
export const stepOf = (status: string) => STEP[status] ?? 0;
const STATUSES: Record<string, [string, StatusTone]> = { NEW: ['New', 'danger'], FINDING: ['Finding a driver', 'warning'], ON_THE_WAY: ['On the way', 'info'], AMOUNTS: ['Amounts to approve', 'warning'],
  FINISHED: ['Finished', 'success'], NOT_NEEDED: ['Not needed', 'neutral'] };
export const statusOf = (status: string): [string, StatusTone] => STATUSES[status] ?? ['Unknown status', 'neutral'];
/** Nothing about the load changes any more; notes still can. */
export const isOver = (status: string) => status === 'FINISHED' || status === 'NOT_NEEDED';

export const PROBLEMS = [{ value: 'TRUCK', label: 'Truck or trailer problem' }, { value: 'ACCIDENT', label: 'Accident', description: 'If anyone is hurt, call 911 first.' },
  { value: 'DRIVER', label: 'Driver can’t continue', description: 'You choose the reason from a short list. No medical details.' }, { value: 'POLICE', label: 'Stopped by police or inspection' }, { value: 'OTHER', label: 'Something else' }];
export const REASONS = [{ value: 'HEALTH', label: 'Health or family' }, { value: 'HOURS', label: 'Out of driving hours' }, { value: 'UNSAFE', label: 'Says it isn’t safe to drive' }, { value: 'DOCUMENT', label: 'A document problem' },
  { value: 'QUIT', label: 'Quit' }, { value: 'OTHER', label: 'Other' }];
export const REASON_HINT = 'Safety and recovery managers see the reason. Dispatch and team leads see only “Driver can’t continue”. No medical details.';
export const TRUCK_TYPES = [{ value: 'SEMI', label: 'Semi truck' }, { value: 'PICKUP', label: 'Pickup' }];
const labelOf = (list: { value: string; label: string }[], value: string) => list.find(item => item.value === value)?.label;
export const problemWords = (row: { problem: string; problemReason?: string | null }) => {
  const problem = labelOf(PROBLEMS, row.problem) ?? 'Something else', reason = row.problemReason && labelOf(REASONS, row.problemReason);
  return reason ? `${problem}: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}` : problem;
};
/** "112 (semi truck) · T-14" */
export const truckWords = (row: Pick<RecoveryRow, 'truckNumber' | 'truckType' | 'trailerNumber'>) => [row.truckNumber && `${row.truckNumber}${row.truckType ? ` (${row.truckType === 'PICKUP' ? 'pickup' : 'semi truck'})` : ''}`, row.trailerNumber].filter(Boolean).join(' · ');
/** "Dec 29, 4:00 PM": the time as it was typed, never moved to the viewer's time zone; the year when it isn't this one. */
export function dueWords(due: string | null, now = new Date()): string | null {
  const time = due && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(due) ? new Date(`${due}:00Z`) : null;
  if (!time || Number.isNaN(time.getTime())) return null;
  const year = time.getUTCFullYear() === now.getUTCFullYear() ? {} : { year: 'numeric' as const };
  return time.toLocaleString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...year, hour: 'numeric', minute: '2-digit' });
}
/** "$5,000.00": always with cents, as the amounts are checked to the cent. */
export function money(cents: number): string;
export function money(cents: number | null | undefined): string | null;
export function money(cents: number | null | undefined) { return cents === null || cents === undefined ? null : (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }); }
export const milesWords = (miles: number) => `${miles.toLocaleString('en-US')} ${miles === 1 ? 'mile' : 'miles'}`;
export const truckLabel = (row: Pick<RecoveryDriver, 'truckNumber' | 'truckType'>) => row.truckNumber ? `Truck ${row.truckNumber}${row.truckType ? ` (${row.truckType === 'PICKUP' ? 'pickup' : 'semi truck'})` : ''}` : '';
/** How the load ended: "Delivered late, Dec 27, 7:20 AM" or "Not delivered"; null while it is still on its way. */
export function deliveredWords(row: Pick<RecoveryRow, 'status' | 'deliveredAt' | 'late'>, now = new Date()): string | null {
  if (row.status !== 'AMOUNTS' && row.status !== 'FINISHED') return null;
  return row.deliveredAt ? `Delivered ${row.late ? 'late, ' : ''}${dueWords(row.deliveredAt, now)}` : 'Not delivered';
}
/** "LR-0014 · Sam Rivera, Truck 112". */
export const headingOf = (row: Pick<RecoveryRow, 'numberLabel' | 'driverName' | 'truckNumber'>) => `${row.numberLabel} · ${row.driverName ?? 'The driver'}${row.truckNumber ? `, Truck ${row.truckNumber}` : ''}`;
/** The line under it: the load and its trip, when it is due, how it ended and who works on it. */
export function metaOf(row: Pick<RecoveryRow, 'loadNumber' | 'origin' | 'deliversTo' | 'deliveryDue' | 'status' | 'deliveredAt' | 'late' | 'manager'>): string[] {
  const due = dueWords(row.deliveryDue), ended = deliveredWords(row), trip = row.origin && row.deliversTo ? `${row.origin} → ${row.deliversTo}` : row.deliversTo ? `To ${row.deliversTo}` : row.origin && `From ${row.origin}`;
  return [[row.loadNumber ? `Load ${row.loadNumber}` : 'No load number', trip].filter(Boolean).join(' · '), ...(due ? [`Delivery due ${due}, receiver’s time`] : []),
    ...(ended ? [row.deliveredAt ? `${ended}, receiver’s time` : ended] : []), row.manager ? `Recovery manager: ${row.manager}` : 'No recovery manager yet'];
}
export const ANSWERS = [{ value: 'WAITING', label: 'No answer yet' }, { value: 'YES', label: 'Wants to go' }, { value: 'NO', label: 'Said no' }];
export const answerOf = (answer: string | null): [string, StatusTone] => answer === 'YES' ? ['Wants to go', 'success'] : answer === 'NO' ? ['Said no', 'neutral'] : ['No answer yet', 'warning'];
export const firstName = (name: string) => name.split(' ')[0];
/** A driver by first name, a carrier by its whole name. */
export const holderName = (driver: Pick<RecoveryDriver, 'kind' | 'name'>) => driver.kind === 'CARRIER' ? driver.name ?? 'The carrier' : firstName(driver.name ?? 'The driver');
/** Why the broker is asked: "Jo drives for Lakeside Carriers, not Northwind Freight, and with another truck." Null when nothing changes for them. */
export function brokerWhy(who: string, stopped: StoppedTruck, driver: { mcId: string | null; mc: string | null }, anotherTruck: boolean): string | null {
  if (stopped.carrier) return `${stopped.name ?? 'A carrier'} had the load before ${who}.`;
  const otherMc = driver.mcId !== stopped.mcId && `${who} drives for ${driver.mc ?? 'another MC'}, not ${stopped.mc ?? 'the last driver’s MC'}`;
  return otherMc ? `${otherMc}${anotherTruck ? ', and with another truck' : ''}.` : anotherTruck ? `${who} drives another truck.` : null;
}

const FIELD_WORDS: Record<string, string> = { problem: 'what happened', problemReason: 'the reason', note: 'the note', exactPlace: 'the exact place', loadNumber: 'the load number', broker: 'the broker', deliveryDue: 'when it’s due',
  claimNumber: 'the claim number', mcId: 'the MC', dispatcherId: 'the dispatcher', driverName: 'the driver’s name', phone: 'the phone', truckNumber: 'the truck number', truckType: 'the truck type', trailerNumber: 'the trailer',
  priceCents: 'the price', wholeMiles: 'the whole trip', milesDriven: 'the miles driven', origin: 'the origin', deliversTo: 'where it delivers', stoppedAt: 'where it stopped', lastStoppedAt: 'where the last driver stopped', agreedCents: 'the pay', carrier: 'its name', expectedAt: 'when they’re expected', emptyMiles: 'the empty miles', place: 'where they are now', emptyRateCents: 'the pay for empty miles', keepsPercent: 'what the company keeps', miles: 'the miles driven' };
const changed = (event: Step, without: string[] = []) => Array.isArray(event.metadata.fields) ? event.metadata.fields.filter(field => !without.includes(String(field))).map(field => FIELD_WORDS[String(field)]).filter(Boolean).join(', ') : '';
export const upper = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
export const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);
const cents = (event: Step, key: string) => typeof event.metadata[key] === 'number' ? money(event.metadata[key]) : null;
/** "Jo Kim wants $3,000.00", "Robin Cole said no". */
const said = (event: Step, who: string) => event.metadata.answer === 'YES' ? `${who} wants ${cents(event, 'wantsCents') ?? 'to go'}` : event.metadata.answer === 'NO' ? `${who} said no` : `${who} was asked, no answer yet`;
export const COST_KINDS = [{ value: 'TOW', label: 'Tow' }, { value: 'PARKING', label: 'Parking' }, { value: 'TICKET', label: 'Plane or bus ticket' }, { value: 'HOTEL', label: 'Hotel' }, { value: 'REPAIR', label: 'Repair' }, { value: 'RATE_CUT', label: 'Broker’s rate cut' }, { value: 'OTHER', label: 'Other' }];
export const costLabel = (cost: { kind: string; name?: string | null }) => cost.kind === 'OTHER' ? cost.name || 'Other cost' : labelOf(COST_KINDS, cost.kind) ?? 'Other cost';
/** "Tow receipt 1": never an Other cost’s name, which can be cleared. */
export const receiptName = (receipt: { cost: string; number: number }) => `${costLabel({ kind: receipt.cost })} receipt ${receipt.number}`;
/** On a cost’s line: how many it has, or that one can be added; nothing when neither. */
export function receiptsWords(receipts: Pick<Receipt, 'clearedAt'>[], takes: boolean): string {
  const kept = receipts.filter(one => !one.clearedAt).length, count = kept || receipts.length, words = `${count} ${count === 1 ? 'receipt' : 'receipts'}`;
  return kept ? words : takes ? 'Add receipt' : count ? `${words} cleared` : '';
}
/** Every step about the amounts; the event names who pays or gets it. */
function amountsTitle(event: Step): string {
  const { what, change, about, who: kind } = event.metadata as Record<string, string>, driver = event.driver ?? 'A former driver', amount = cents(event, 'amountCents'), was = cents(event, 'wasCents'), sum = amount ? `, ${amount}` : '';
  const who = { FIRST: 'the first driver', COMPANY: 'the company', OWNER: 'the truck owner' }[kind] ?? event.payer ?? 'a former driver';
  if (what === 'COST') { const cost = costLabel({ kind: String(event.metadata.cost) }); return { ADDED: `${cost} added${sum}. ${upper(who)} pays`, MOVED: `${cost} moved to ${who}${sum}`, CHANGED: `${cost} changed${was ? `: ${amount}, before it was ${was}` : ''}`, REMOVED: `${cost} removed${sum}` }[change] ?? 'Costs changed'; }
  if (what === 'CHOICE') return { EXTRA: `Extra pay for ${driver} moved to ${who}${sum}`, EMPTY: `Empty miles of ${driver} moved to ${who}${sum}`, SAVED: `What was saved on ${driver}’s ${event.metadata.carrier === true ? 'price' : 'pay'} goes to ${who}${sum}`, BROKER: `The broker’s added money goes to ${who}${sum}`,
    BROKER_LEFT: `What is left of the broker’s money goes to ${who}${sum}`, NOBODY_DROVE: `What the broker still pays goes to ${who}${sum}` }[about] ?? 'Who pays or gets it changed';
  if (what === 'BROKER_NOT_ASKED') return 'Broker’s answer removed: not asked';
  const carrier = event.metadata.carrier === true, fields = carrier ? changed(event).replace('the pay', 'its price') : changed(event), pay = cents(event, 'payCents');
  return `Amounts for ${driver} changed${fields && `: ${fields}`}${pay ? `. The ${carrier ? 'price' : 'pay'} is now ${pay}` : ''}`;
}
export const HOW = [{ value: 'IN_PERSON', label: 'In person' }, { value: 'PHONE', label: 'By phone' }, { value: 'WRITING', label: 'In writing' }];
export const howWords = (how: string) => lower(labelOf(HOW, how) ?? 'another way');
export function eventTitle(event: Step): string {
  if (event.kind === 'APPROVED') return Number(event.metadata.approval) > 1 ? 'Amounts approved again' : 'Amounts approved';
  if (event.kind === 'DRIVER_TOLD') {
    const who = event.driver ?? 'A former driver', gets = Number(event.metadata.getsCents), sum = gets < 0 ? `they owe ${money(-gets)}` : money(gets);
    return `${event.metadata.corrected ? 'Correction: ' : ''}${who} told ${sum}, ${howWords(String(event.metadata.how))}${event.metadata.disputed ? `. ${firstName(who)} disputes it` : ''}`;
  }
  if (event.kind === 'NOTE_CLEARED' && event.metadata.what === 'COST_NAME') return 'Name of an Other cost cleared';
  if (event.kind === 'NOTE_CLEARED' && event.metadata.what === 'BROKER_NAME') return 'Name of who agreed at the broker cleared';
  if (event.kind === 'RECEIPT_ADDED' || event.kind === 'RECEIPT_CLEARED') return `${receiptName({ cost: String(event.metadata.cost), number: Number(event.metadata.number) })} ${event.kind === 'RECEIPT_ADDED' ? 'added' : 'cleared'}`;
  if (event.kind === 'AMOUNTS_CHANGED') return amountsTitle(event);
  if (event.kind === 'BROKER_ASKED') return event.metadata.corrected ? `What the broker was asked for changed: ${cents(event, 'askedCents')}` : `Asked the broker for ${cents(event, 'askedCents') ?? 'money'} more`;
  if (event.kind === 'BROKER_ANSWERED') return event.metadata.answer === 'AGREED' ? `${event.metadata.corrected ? 'Broker’s answer changed: agreed' : 'Broker agreed'} to ${cents(event, 'agreedCents') ?? 'pay'} more` : event.metadata.corrected ? 'Broker’s answer changed: refused to pay more' : 'Broker refused to pay more';
  if (event.kind === 'DETAILS_CHANGED') {
    const fields = changed(event);
    return fields ? `Details changed: ${fields}` : 'Details changed';
  }
  if (event.kind === 'ANSWER_CHANGED') {
    // Edit answer changes the driver's details too: each is said, so a name typed over another shows.
    const name = event.driver ?? 'A former driver', details = changed(event, ['answer', 'wantsCents']), answered = !Array.isArray(event.metadata.fields) || ['answer', 'wantsCents'].some(field => (event.metadata.fields as unknown[]).includes(field));
    return answered ? `Answer changed: ${said(event, name)}${details && `. Also changed: ${details}`}` : `${name}’s details changed${details && `: ${details}`}`;
  }
  const who = event.driver ?? 'A former driver', what = changed(event), agreed = cents(event, 'agreedCents'), happened = typeof event.metadata.problem === 'string' ? `: ${lower(problemWords({ problem: event.metadata.problem, problemReason: null }))}` : '';
  if (event.kind === 'DRIVER_CHANGED' && event.metadata.first) return `Details of ${who} driving again changed${what && `: ${what}`}`;
  return { PRICE_MILES_CHANGED: `Price and miles changed${what && `: ${what.replace('where it stopped', 'where the first driver stopped')}`}`, DRIVER_ASKED: said(event, who), ASKED_REMOVED: `${who} removed from Drivers asked`,
    LOAD_GIVEN: `Load given to ${who}${agreed ? `, ${agreed}` : ''}`, DRIVER_CHANGED: `Recovery driver changed${what && `: ${what}`}${agreed ? `. The pay is now ${agreed}` : ''}`, DRIVER_STOPPED: `${who} stopped too${happened}`, FIRST_STOPPED_AGAIN: `${who} stopped again${happened}`,
    DRIVER_DID_NOT_GO: `${who} didn’t go`, FIRST_CONTINUES: `${who} is driving again`, CARRIER_GIVEN: `The broker gave the load to ${who}${agreed ? `, ${agreed}` : ''}`,
    CARRIER_CHANGED: `Carrier changed${what && `: ${what.replace('the pay', 'its price').replace('they’re', 'it’s')}`}${agreed ? `. The price is now ${agreed}` : ''}`, REOPENED: 'Reopened', PUT_BACK: `Put back to ${statusOf(String(event.metadata.to ?? ''))[0]}`, DELIVERED: 'Marked as delivered', NOT_DELIVERED: 'Marked as not delivered', REPORTED: 'Reported', STARTED: 'Started', STARTED_DIRECT: 'Started without a report', MANAGER_CHANGED: `${event.by ?? 'Someone'} became its recovery manager`, NOT_NEEDED: 'Marked as not needed', NOTE: 'Note',
    NOTE_CLEARED: 'Note under What happened cleared' }[event.kind] ?? 'Changed';
}
/** The second line of an event for those who only read it. Only Safety is sent who in Safety was asked, and why a driver couldn't go on. */
export function readerDetail(event: ReaderEvent): string | null {
  if (event.metadata.safetyOk) return `${event.by ?? 'Someone'} recorded that ${event.safety ?? 'someone in Safety'} said ${event.driver ?? 'the driver'} can drive Truck ${String(event.metadata.truckNumber ?? '')}`;
  const reason = REASONS.find(item => item.value === event.metadata.reason);
  return reason ? `Reason: ${lower(reason.label)}` : null;
}
/** The second line of an event: who in Safety said yes, the miles of a stop, and the empty miles of a driver asked. */
export function eventDetail(event: RecoveryEvent): string | null {
  if (['DRIVER_STOPPED', 'FIRST_STOPPED_AGAIN'].includes(event.kind) && typeof event.metadata.miles === 'number') return event.kind === 'FIRST_STOPPED_AGAIN' ? `${milesWords(event.metadata.miles)} in all` : [milesWords(event.metadata.miles), cents(event, 'payCents')].filter(Boolean).join(', ');
  if (event.kind === 'CARRIER_GIVEN') return `${event.by ?? 'Someone'} ticked that it isn’t one of our drivers or MCs`;
  if (['LOAD_GIVEN', 'DRIVER_CHANGED', 'FIRST_CONTINUES'].includes(event.kind) && event.metadata.safetyOk) return `${event.safety ?? 'Someone in Safety'} said ${event.driver ? firstName(event.driver) : 'the driver'} can drive Truck ${String(event.metadata.truckNumber ?? '')}`;
  if ((event.kind === 'DRIVER_ASKED' || event.kind === 'ANSWER_CHANGED') && typeof event.metadata.emptyMiles === 'number') return `${event.metadata.emptyMiles.toLocaleString('en-US')} empty ${event.metadata.emptyMiles === 1 ? 'mile' : 'miles'}`;
  return null;
}
/** Why a possibly busy driver is named: "Truck 112" or the driver, whichever is the same. */
export function busyWords(busy: RecoveryWarnings['busy'][number]): string {
  if (busy.sameName) return `${busy.name} is already on ${busy.numberLabel}`;
  if (busy.samePhone) return `This phone number is already on ${busy.numberLabel}, for ${busy.name}`;
  return busy.truckNumber ? `A Truck ${busy.truckNumber} is already on ${busy.numberLabel}` : `This truck number is already on ${busy.numberLabel}`;
}

// The API's own patterns (load-recovery.dto.ts), so what it refuses is said beside its field.
const NAME = /^\p{L}[\p{L}'’.-]*(?:\s+\p{L}[\p{L}'’.-]*){1,4}$/u, UNIT = /^(?=.*[A-Za-z0-9])[A-Za-z0-9-]{1,10}$/;
const isPlace = (value: string) => { const [, state] = value.match(/^\p{L}[\p{L} .'’‘-]{0,39}?\s*,\s*([A-Za-z]{2})$/u) ?? []; return /^\d{5}$/.test(value) || (US_STATES as readonly string[]).includes((state ?? '').toUpperCase()); };
/** Dollars as the API reads them, up to $1,000,000, and whole miles up to a limit. */
export const isAmount = (value: string, over = -1) => /^\$?\s?(\d{1,3}(,\d{3})+|\d{1,7})(\.\d{1,2})?$/.test(value) && Number(value.replace(/[$,\s]/g, '')) > over && Number(value.replace(/[$,\s]/g, '')) <= 1_000_000;
export const isMiles = (value: string, most = 9999, least = 0) => { const miles = Number(value.replace(/,/g, '')); return /^(\d{1,3}(,\d{3})+|\d{1,4})$/.test(value) && miles >= least && miles <= most; };
export const isPercent = (value: string) => /^\d{1,2} ?%?$/.test(value) && parseInt(value, 10) > 0;
const PERCENT = 'Type a whole number from 1 to 99, like 35.';
export const bare = (value: string, word: string) => value.replace(new RegExp(`^(?:${word}\\b)?\\s*#?\\s*`, 'i'), '');
/** The form's fields in reading order, for the first one to fix. */
export const FORM_ORDER = ['driverName', 'truckNumber', 'mcId', 'dispatcherId', 'phone', 'trailerNumber', 'problemReason', 'claimNumber', 'stoppedAt', 'loadNumber', 'origin', 'deliversTo', 'price', 'wholeMiles', 'deliveryDue'];
const PLACE = 'Type a city and state, or a ZIP. Like Lincoln, NE. Leave out streets and names of places.', PRICE = 'Type the price in dollars, like 5000 or 4,870.50.', WHOLE = 'Type the whole trip in whole miles, like 1000.';
const isPhone = (value: string) => /^\+?[\d\s().-]*$/.test(value) && value.replace(/\D/g, '').length >= 7 && value.replace(/\D/g, '').length <= 15;
export const placeProblem = (value: string) => isPlace(value) ? null : PLACE;
const only = (problems: Record<string, string | false>) => Object.fromEntries(Object.entries(problems).filter((entry): entry is [string, string] => !!entry[1]));
/** Price and miles. Once another driver or a carrier has had the load, none of the three may be empty. `later`: miles driven after the first driver. */
export function priceMilesProblems(value: Record<string, string>, needed: boolean, later = 0, who = 'them'): Record<string, string> {
  const miss = (typed: string) => needed || !!typed;
  return only({ price: miss(value.price) && !isAmount(value.price, 0) && PRICE, wholeMiles: miss(value.wholeMiles) && !isMiles(value.wholeMiles, 9999, 1) && WHOLE,
    milesDriven: miss(value.milesDriven) && !isMiles(value.milesDriven) ? 'Type the miles driven in whole miles, like 500.' : isMiles(value.milesDriven) && isMiles(value.wholeMiles, 9999, 1) && Number(value.milesDriven.replace(/,/g, '')) + later >= Number(value.wholeMiles.replace(/,/g, '')) && `The miles driven must be fewer than the whole trip.${later ? ` Count the ${milesWords(later)} driven after ${who} too.` : ''}`,
    stoppedAt: !isPlace(value.stoppedAt) && PLACE, lastStoppedAt: value.lastStoppedAt !== undefined && !isPlace(value.lastStoppedAt) && PLACE, origin: !!value.origin && !isPlace(value.origin) && PLACE, deliversTo: !!value.deliversTo && !isPlace(value.deliversTo) && PLACE });
}
/** One truck however it is typed: "#a7", "Truck A7" and "A7". The API compares the same way. */
export const sameTruck = (one: string | null, other: string | null) => bare(one ?? '', 'truck').toLowerCase() === bare(other ?? '', 'truck').toLowerCase();
export const phoneTruckProblems = (value: Record<string, string>) => only({ phone: !isPhone(value.phone) && 'Enter a phone number with 7 to 15 digits.', truckNumber: !UNIT.test(bare(value.truckNumber, 'truck')) && 'Type the truck number: up to 10 letters, digits and hyphens.' });
export const askedProblems = (value: Record<string, string>): Record<string, string> => ({ ...only({ driverName: !NAME.test(value.driverName) && 'Type the driver’s first and last name.', mcId: !value.mcId && 'Choose the MC.', place: !!value.place && !isPlace(value.place) && PLACE,
  emptyMiles: !!value.emptyMiles && !isMiles(value.emptyMiles) && 'Type the empty miles in whole miles, like 80.', pay: !!value.pay && !isAmount(value.pay, 0) && 'Type the pay in dollars, like 3000 or 2,850.50.' }), ...phoneTruckProblems(value) });
export const agreedProblems = (value: Record<string, string>): Record<string, string> => only({ pay: !isAmount(value.pay, 0) && 'Type the pay in dollars, like 3000 or 2,850.50.', expectedAt: !value.expectedAt && 'Type the day and time the driver is expected at the receiver.',
  emptyMiles: !!value.emptyMiles && !isMiles(value.emptyMiles) && 'Type the empty miles in whole miles, like 80.', emptyRate: !!value.emptyMiles && Number(value.emptyMiles) !== 0 && !isAmount(value.emptyRate) && 'Type what an empty mile pays in dollars, like 5 or 4.28.', keeps: !!value.keeps && !isPercent(value.keeps) && PERCENT });
/** The receiver's time, never later than the same clock time in UTC, as the API checks it. */
export const deliveredProblems = (value: Record<string, string>, now = new Date()): Record<string, string> => only({ deliveredAt: !value.deliveredAt ? 'Type the day and time it was delivered.' : value.deliveredAt > now.toISOString().slice(0, 16) && 'That time hasn’t come yet. Type when it was delivered.' });
/** `who` has the load, with `left` miles agreed; null when nobody has it, and then no miles or pay are asked. The first driver's miles are in all, from `inAll`, and paid by miles. */
export const notDeliveredProblems = (value: Record<string, string>, who: string | null, left: number, inAll?: number): Record<string, string> => only({ reason: !value.reason && 'Say what happened to the load.',
  miles: who !== null && !isMiles(value.miles, left, inAll) && (inAll === undefined ? `Type the miles ${who} drove with the load, up to ${milesWords(left)}.` : `Type the miles ${who} drove in all, from ${inAll.toLocaleString('en-US')} to ${left.toLocaleString('en-US')}.`), pay: who !== null && inAll === undefined && !isAmount(value.pay) && `Type ${who}’s pay for those miles in dollars, like 1200.` });
/** Each tick that is missing, in the API's own words. */
export const tickProblems = (value: Record<string, string>, who: string, broker: boolean): Record<string, string> => only({ safetyUserId: !value.safetyUserId && 'Choose who in Safety you asked.', safetyOk: value.safetyOk !== 'on' && `Ask Safety if ${who} can drive this truck, then tick this.`,
  hoursOk: value.hoursOk !== 'on' && `Ask ${who} about driving hours, then tick this.`, brokerOk: broker && value.brokerOk !== 'on' && 'Ask the broker, then tick this.', ownerOk: value.ownersTruck === 'on' && value.ownerOk !== 'on' && 'Ask the owner, then tick this.' });
/** A stop: what happened, where and the miles. `most` leaves at least one mile for the next driver. */
export const stopProblems = (value: Record<string, string>, who: string, least: number, most: number, paid: boolean): Record<string, string> => only({ problemReason: value.problem === 'DRIVER' && !value.problemReason && 'Choose why the driver can’t continue.', stoppedAt: !isPlace(value.stoppedAt) && PLACE,
  miles: !isMiles(value.miles, most, least) && (paid ? `Type the miles ${who} drove with the load: fewer than ${milesWords(most + 1)}, or mark the load as delivered.` : `Type all the miles ${who} drove: from ${least.toLocaleString('en-US')} to ${most.toLocaleString('en-US')}. If ${who} drove the rest of the trip, mark the load as delivered.`),
  pay: paid && !isAmount(value.pay) && `Type ${who}’s pay for those miles in dollars, like 1200.` });
/** The first driver drives on, or another truck while they do; `asks` is empty when only the time changes. */
export const continueProblems = (value: Record<string, string>, asks: { who: string; broker: boolean } | null): Record<string, string> => ({ ...only({ expectedAt: !value.expectedAt && 'Type the day and time the driver is expected at the receiver.', truckNumber: !UNIT.test(bare(value.truckNumber, 'truck')) && 'Type the truck number: up to 10 letters, digits and hyphens.' }), ...(asks ? tickProblems(value, asks.who, asks.broker) : {}) });
export const carrierProblems = (value: Record<string, string>, asks: boolean): Record<string, string> => only({ carrier: !value.carrier && 'Type the carrier’s name.', price: !isAmount(value.price, 0) && 'Type the carrier’s price in dollars, like 1600.', phone: !!value.phone && !isPhone(value.phone) && 'Enter a phone number with 7 to 15 digits.',
  expectedAt: !value.expectedAt && 'Type the day and time the carrier is expected at the receiver.', notOurs: asks && value.notOurs !== 'on' && 'Check that this isn’t one of our drivers or MCs, then tick this.' });
/** What the form says beside a field before anything is sent; the API checks again. */
/** `report`: a stopped load reported by someone who won't work on it. A team lead names the dispatcher; the load number can come later. */
export function formProblems(value: Record<string, string>, isNew: boolean, report?: { needsDispatcher?: boolean }): Record<string, string> {
  const wrong: Record<string, string> = {};
  if (!NAME.test(value.driverName)) wrong.driverName = 'Type the driver’s first and last name.';
  if (!UNIT.test(bare(value.truckNumber, 'truck'))) wrong.truckNumber = 'Type the truck number: up to 10 letters, digits and hyphens.';
  if (!value.mcId) wrong.mcId = 'Choose the MC.';
  if (report?.needsDispatcher && !value.dispatcherId) wrong.dispatcherId = 'Choose the dispatcher.';
  if (value.phone && !isPhone(value.phone)) wrong.phone = 'Enter a phone number with 7 to 15 digits.';
  if (value.trailerNumber && !UNIT.test(bare(value.trailerNumber, 'trailer'))) wrong.trailerNumber = 'A trailer number has up to 10 letters, digits and hyphens.';
  if (value.problem === 'DRIVER' && !value.problemReason) wrong.problemReason = 'Choose why the driver can’t continue.';
  if (value.problem === 'ACCIDENT' && value.claimNumber && !/^C-\d{4,8}$/i.test(value.claimNumber)) wrong.claimNumber = 'A claim number looks like C-0013.';
  if (!isNew) return wrong;
  if (!isPlace(value.stoppedAt)) wrong.stoppedAt = PLACE;
  if (!report && !value.loadNumber) wrong.loadNumber = 'Type the load number.';
  if (value.origin && !isPlace(value.origin)) wrong.origin = PLACE;
  if (value.deliversTo && !isPlace(value.deliversTo)) wrong.deliversTo = PLACE;
  if (value.price && !isAmount(value.price, 0)) wrong.price = PRICE;
  if (value.wholeMiles && !isMiles(value.wholeMiles, 9999, 1)) wrong.wholeMiles = WHOLE;
  return wrong;
}

// Edit amounts: the whole form as it is typed. Every number on it is the API's answer to a read-only calculation.
export interface DriverAmounts { id: string; miles: string; pay: string; emptyMiles: string; emptyRate: string; keeps: string }
export interface CostForm { /** The form's own, so a line keeps its place. */ key: string; /** Empty on a new one. */ id: string; kind: string; name: string; amount: string; who: Who; reason: string }
/** The times are null until typed over: the saved moment stays as it is. */
export interface BrokerForm { answer: Broker['answer']; asked: string; askedAt: string | null; agreed: string; agreedBy: string; answeredAt: string | null }
export interface AmountsForm { price: string; wholeMiles: string; milesDriven: string; drivers: DriverAmounts[]; costs: CostForm[]; /** By choiceKey. */ choices: Record<string, { who: Who; reason: string }>; broker: BrokerForm }
export const choiceKey = (about: About, driverId: string | null = null) => driverId ? `${about} ${driverId}` : about;
/** What is left over has no usual receiver: it must be chosen. */
const USUAL: Record<About, Who> = { EXTRA: 'FIRST', SAVED: 'FIRST', EMPTY: 'FIRST', BROKER: 'FIRST', BROKER_LEFT: '', NOBODY_DROVE: '' };
export const choiceOf = (form: AmountsForm, about: About, driverId: string | null = null) => form.choices[choiceKey(about, driverId)] ?? { who: USUAL[about], reason: '' };
/** Everyone who had the load after the first driver, whoever has it now or had it at the end last. */
export const hadLoad = (data: Pick<RecoveryDetail, 'earlier' | 'given'>) => [...data.earlier, ...(data.given ? [data.given] : [])];
/** Still driving, so their miles are the miles left. */
export const isDriving = (row: Pick<RecoveryRow, 'status'>, driver: RecoveryDriver) => row.status === 'ON_THE_WAY' && !driver.outcome;
/** Paid for a part of the way, not the pay agreed: they stopped, or the load wasn't delivered. */
export const isPart = (row: Pick<RecoveryRow, 'status' | 'deliveredAt'>, driver: RecoveryDriver) => !!driver.outcome || ['AMOUNTS', 'FINISHED'].includes(row.status) && !row.deliveredAt;
const FEWER = 'The miles driven must be fewer than the whole trip.';
export function amountsForm({ recovery, money: saved, ...data }: Pick<RecoveryDetail, 'recovery' | 'money' | 'earlier' | 'given'>): AmountsForm {
  const count = (value: number | null | undefined) => value === null || value === undefined ? '' : String(value), dollars = (value: number | null | undefined) => money(value) ?? '', { broker } = saved;
  return { price: dollars(recovery.priceCents), wholeMiles: count(recovery.wholeMiles), milesDriven: count(recovery.milesDriven),
    drivers: hadLoad(data).map(driver => ({ id: driver.id, miles: count(driver.miles), pay: dollars(driver.payCents ?? driver.agreedCents), emptyMiles: count(driver.emptyMiles || null), emptyRate: dollars(driver.emptyRateCents), keeps: count(driver.keepsPercent) })),
    costs: saved.costs.map(cost => ({ key: cost.id, id: cost.id, kind: cost.kind, name: cost.name ?? '', amount: dollars(cost.amountCents), who: cost.who, reason: cost.reason ?? '' })),
    choices: Object.fromEntries(saved.choices.map(choice => [choiceKey(choice.about, choice.driverId), { who: choice.who, reason: choice.reason ?? '' }])),
    broker: { answer: broker.answer, asked: dollars(broker.askedCents), askedAt: null, agreed: dollars(broker.agreedCents), agreedBy: broker.agreedBy ?? '', answeredAt: null } };
}
/** "2026-12-28T15:20" in this browser's time zone, for a day and time field. */
export function localText(iso: string | null): string {
  const time = iso ? new Date(iso) : null, two = (value: number) => String(value).padStart(2, '0');
  return time && !Number.isNaN(time.getTime()) ? `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())}T${two(time.getHours())}:${two(time.getMinutes())}` : '';
}
/** The moment typed; the saved one, to its second, while the field still shows it. */
export const momentOf = (typed: string | null, saved: string | null) => typed === null || typed === localText(saved) ? saved : typed ? new Date(typed).toISOString() : null;
const text = (value: string) => value.trim() || null;
/** What Edit amounts sends, to be worked out or saved. */
export const amountsBody = (form: AmountsForm, broker: Broker) => ({ price: text(form.price), wholeMiles: text(form.wholeMiles), milesDriven: text(form.milesDriven),
  drivers: form.drivers.map(driver => ({ id: driver.id, miles: text(driver.miles), pay: text(driver.pay), emptyMiles: text(driver.emptyMiles), emptyRate: text(driver.emptyRate), keeps: text(driver.keeps) })),
  costs: form.costs.map(cost => ({ ...(cost.id ? { id: cost.id } : {}), kind: cost.kind, name: cost.kind === 'OTHER' ? text(cost.name) : null, amount: text(cost.amount), who: cost.who, reason: cost.who === 'FIRST' ? null : text(cost.reason) })),
  choices: Object.entries(form.choices).filter(([, choice]) => choice.who).map(([key, choice]) => { const [about, driverId] = key.split(' '); return { about, driverId: driverId ?? null, who: choice.who, reason: choice.who === 'FIRST' ? null : text(choice.reason) }; }),
  broker: { answer: form.broker.answer, asked: text(form.broker.asked), askedAt: form.broker.answer === 'ASKED' ? momentOf(form.broker.askedAt, broker.askedAt) : null, agreed: form.broker.answer === 'AGREED' ? text(form.broker.agreed) : null, agreedBy: form.broker.answer === 'AGREED' ? text(form.broker.agreedBy) : null,
    answeredAt: ['AGREED', 'REFUSED'].includes(form.broker.answer) ? momentOf(form.broker.answeredAt, broker.answeredAt) : null } });
const WHEN = 'Type the day and time.', WHY = 'Say why it isn’t the first driver.', later = (typed: string, now: Date) => typed > localText(now.toISOString()) && 'That time hasn’t come yet. Type when it happened.';
/** Who agreed was cleared: Edit amounts doesn't ask for it again. */
export const nameless = (saved: Broker) => saved.answer === 'AGREED' && !saved.agreedBy;
/** The broker's fields, as the dialogs and Edit amounts ask them. */
export const brokerProblems = (value: Record<string, string>, now = new Date()): Record<string, string> => { const asked = value.answer === 'ASKED', agreed = value.answer === 'AGREED', answered = agreed || value.answer === 'REFUSED';
  return only({ asked: value.answer !== 'NOT_ASKED' && (asked || !!value.asked) && !isAmount(value.asked, 0) && 'Type what you asked for in dollars, like 800.', askedAt: asked && (!value.askedAt ? WHEN : later(value.askedAt, now)),
    agreed: agreed && !isAmount(value.agreed, 0) && 'Type what they agreed to in dollars, like 500.', agreedBy: agreed && !value.agreedBy && 'Type who agreed.', answeredAt: answered && (!value.answeredAt ? WHEN : later(value.answeredAt, now)) }); };
/** That a driver was told: not later than now, and not before the approval it is about. */
export const toldProblems = (value: Record<string, string>, approvedAt: string, now = new Date()): Record<string, string> => only({ toldAt: !value.toldAt ? WHEN : later(value.toldAt, now) || value.toldAt < localText(approvedAt) && 'That is before these amounts were approved. Type when the driver was told this amount.' });
/** What is wrong, by field name, in the page's order. `shown`: the choices that have an amount now; only those ask why. */
export function amountsProblems(form: AmountsForm, data: Pick<RecoveryDetail, 'recovery' | 'money' | 'earlier' | 'given'>, shown: string[], now = new Date()): Record<string, string> {
  const rows = hadLoad(data), needed = rows.length > 0, miss = (value: string) => needed || !!value.trim(), wrong: Record<string, string | false> = {};
  wrong.price = miss(form.price) && !isAmount(form.price.trim(), 0) && PRICE; wrong.wholeMiles = miss(form.wholeMiles) && !isMiles(form.wholeMiles.trim(), 9999, 1) && WHOLE; wrong.milesDriven = miss(form.milesDriven) && !isMiles(form.milesDriven.trim()) && 'Type the miles driven in whole miles, like 500.';
  // Until the load has ended, some miles are left for whoever drives them.
  const driven = [form.milesDriven, ...form.drivers.map(driver => driver.miles)].filter(value => isMiles(value.trim())).reduce((sum, value) => sum + Number(value.replace(/,/g, '')), 0);
  if (!wrong.milesDriven && !wrong.wholeMiles && data.recovery.status !== 'AMOUNTS' && form.wholeMiles.trim() && driven >= Number(form.wholeMiles.replace(/,/g, ''))) wrong.milesDriven = FEWER;
  for (const [index, driver] of form.drivers.entries()) {
    const row = rows[index], empty = !!driver.emptyMiles.trim() && Number(driver.emptyMiles) !== 0;
    wrong[`miles ${driver.id}`] = !isDriving(data.recovery, row) && !isMiles(driver.miles.trim()) && 'Type whole miles, like 200.'; wrong[`pay ${driver.id}`] = !isAmount(driver.pay.trim(), row.outcome || row.payCents !== null ? -1 : 0) && 'Type it in dollars, like 3000 or 2,850.50.';
    wrong[`emptyMiles ${driver.id}`] = !!driver.emptyMiles.trim() && !isMiles(driver.emptyMiles.trim()) && 'Type the empty miles in whole miles, like 80.'; wrong[`emptyRate ${driver.id}`] = empty && !isAmount(driver.emptyRate.trim()) && 'Type what an empty mile pays in dollars, like 5 or 4.28.';
    wrong[`keeps ${driver.id}`] = !!driver.keeps.trim() && !isPercent(driver.keeps.trim()) && PERCENT;
  }
  for (const cost of form.costs) { wrong[`name ${cost.key}`] = cost.kind === 'OTHER' && !cost.name.trim() && 'Name the cost.'; wrong[`amount ${cost.key}`] = !isAmount(cost.amount.trim(), 0) && 'Type the amount in dollars, like 600 or 85.50.'; wrong[`reason ${cost.key}`] = cost.who !== 'FIRST' && !cost.reason.trim() && WHY; }
  const { broker } = form;
  Object.assign(wrong, brokerProblems({ answer: broker.answer, asked: broker.asked.trim(), agreed: broker.agreed.trim(), agreedBy: broker.agreedBy.trim(), askedAt: broker.askedAt ?? localText(data.money.broker.askedAt), answeredAt: broker.answeredAt ?? localText(data.money.broker.answeredAt) }, now));
  if (nameless(data.money.broker)) delete wrong.agreedBy;
  for (const key of shown) { const choice = form.choices[key]; wrong[`why ${key}`] = !!choice?.who && choice.who !== 'FIRST' && !choice.reason.trim() && WHY; }
  return only(wrong);
}
