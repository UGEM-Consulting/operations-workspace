import { isRecoveryManager, type User } from '../users/user.entity';
import { type Amounts, type ChoiceAbout, FIRST, type Person } from './calculation';
import type { DriverRow } from './holders';
import { type LoadRecoveryRow, NAME, type Q } from './store';
import { type Broker, centsOf, type SavedChoice, type SavedCost, type SavedState, type Worked } from './worked';

// What an approval keeps, what stops one, what changed since the last, and Clear inside them (section 98, slice 3b).

/** Typed text that was cleared: who and why stay. */
export interface Cleared { by: string | null; at: string; why: string }
/** A receipt an approval was based on. Clear leaves all of this, and who cleared it and why; the file and its own row's details go. */
export interface ApprovedReceipt { id: string; number: number; pages: number; bytes: number; sha256: string; addedBy: string | null; cleared?: Cleared }
type Kept = { addedBy: string | null; reasonCleared?: Cleared; nameCleared?: Cleared };
/** One driver's terms as they were approved. Their row says who they are; no name is kept here. */
export type ApprovedTerms = Pick<DriverRow, 'id' | 'miles' | 'agreedCents' | 'payCents' | 'emptyMiles' | 'emptyRateCents' | 'keepsPercent'>;
/** All of an approval. Its amounts never change: Clear empties a reason, an Other cost's name or who agreed at the broker, and nothing else is ever written. */
export interface Content { priceCents: number; wholeMiles: number; milesDriven: number; drivers: ApprovedTerms[]; costs: (SavedCost & Kept & { receipts?: ApprovedReceipt[] })[]; choices: (SavedChoice & Kept)[]; broker: Broker & { agreedByCleared?: Cleared }; amounts: Amounts }
export interface ApprovalRow { id: string; number: number; content: Content; approvedBy: string | null; by: string | null; approvedAt: Date }
export interface Told { approvalId: string; driverId: string; toldAt: Date; how: string; disputed: boolean; said: string | null; /** Moves with every correction and every Clear. */ version: number; by: string | null }

export const approvalsOf = (q: Q, id: string): Promise<ApprovalRow[]> => q.query(`SELECT p.id, p.number, p.content, p."approvedBy", ${NAME('u')} AS by, p."approvedAt" FROM load_recovery_approvals p LEFT JOIN users u ON u.id = p."approvedBy" WHERE p."recoveryId" = $1 ORDER BY p.number`, [id]);
export const toldOf = (q: Q, id: string): Promise<Told[]> => q.query(`SELECT t."approvalId", t."driverId", t."toldAt", t.how, t.disputed, t.said, t.version, ${NAME('u')} AS by FROM load_recovery_told t JOIN load_recovery_approvals p ON p.id = t."approvalId" LEFT JOIN users u ON u.id = t."createdBy" WHERE p."recoveryId" = $1`, [id]);

export function contentOf(state: SavedState, amounts: Amounts, addedBy: { costs: Map<string, string | null>; choices: Map<string, string | null> }, receipts: (ApprovedReceipt & { costId: string })[]): Content {
 return { priceCents: state.priceCents!, wholeMiles: state.wholeMiles!, milesDriven: state.firstMiles!, broker: state.broker, amounts,
  drivers: state.drivers.map(({ id, miles, agreedCents, payCents, emptyMiles, emptyRateCents, keepsPercent }) => ({ id, miles, agreedCents, payCents, emptyMiles, emptyRateCents, keepsPercent })),
  costs: state.costs.map(cost => ({ ...cost, addedBy: addedBy.costs.get(cost.id) ?? null, receipts: receipts.filter(receipt => receipt.costId === cost.id).map(({ id, number, pages, bytes, sha256, addedBy }) => ({ id, number, pages, bytes, sha256, addedBy })) })), choices: state.choices.map(choice => ({ ...choice, addedBy: addedBy.choices.get(keyOf(choice)) ?? null })) };
}
export const keyOf = (choice: { about?: string | null; driverId?: string | null }) => `${choice.about} ${choice.driverId ?? ''}`;

/** What must be typed or chosen before the amounts can be approved; the page says each in words, with a link to its field. */
export type Missing = { what: 'LOAD_NUMBER' | 'PRICE' | 'WHOLE_MILES' | 'MILES_DRIVEN' | 'MILES_OFF' } | { what: 'COST_REASON'; costId: string } | { what: 'CHOICE_REASON' | 'NOBODY_CHOSEN'; about: ChoiceAbout; driverId: string | null };
export function missingToApprove(loadNumber: string | null, state: SavedState, { amounts, milesOff }: Worked): Missing[] {
 const missing: Missing[] = [];
 if (!loadNumber) missing.push({ what: 'LOAD_NUMBER' });
 if (!state.priceCents) missing.push({ what: 'PRICE' });
 if (!state.wholeMiles) missing.push({ what: 'WHOLE_MILES' });
 if (state.firstMiles === null) missing.push({ what: 'MILES_DRIVEN' });
 if (milesOff !== null) missing.push({ what: 'MILES_OFF' });
 for (const cost of state.costs) if (cost.who !== FIRST && !cost.reason) missing.push({ what: 'COST_REASON', costId: cost.id });
 if (!amounts) return missing;
 for (const choice of state.choices) if (choice.who !== FIRST && !choice.reason && centsOf(choice, amounts) > 0) missing.push({ what: 'CHOICE_REASON', about: choice.about, driverId: choice.driverId });
 // Only these two have no usual receiver. While any money is for nobody, the amounts can't be approved.
 if (amounts.undecidedCents > 0) for (const about of ['BROKER_LEFT', 'NOBODY_DROVE'] as const) if (centsOf({ about, driverId: null }, amounts) > 0 && !state.choices.some(choice => choice.about === about)) missing.push({ what: 'NOBODY_CHOSEN', about, driverId: null });
 return missing;
}

/** Who is told their amount: the first driver, and a recovery driver who pays a cost, has a percent kept, or owes. */
export const isTold = (person: Person) => person.id === FIRST || person.costsCents > 0 || person.keptCents > 0 || person.getsCents < 0;

/** Each amount before and now: a driver's or a carrier's by its id, then the company's and the truck owner's. */
export interface Change { id: string; wasCents: number; nowCents: number; byCents: number }
export function changesOf(was: Amounts, now: Amounts): Change[] {
 const cents = (one: Amounts) => new Map<string, number>([...one.people.map((person): [string, number] => [person.id, person.getsCents]), ...one.carriers.map((carrier): [string, number] => [carrier.id, carrier.priceCents]),
  ['COMPANY_PAYS', one.companyPaysCents], ['COMPANY_GETS', one.companyGetsCents], ['OWNER_PAYS', one.ownerPaysCents]]);
 const before = cents(was), after = cents(now);
 return [...after].map(([id, nowCents]) => ({ id, wasCents: before.get(id) ?? 0, nowCents, byCents: nowCents - (before.get(id) ?? 0) }));
}

/** An event whose typed text may stand in an approval too. */
export interface Typed { kind: string; body: string | null; metadata: { costId?: string; about?: string; driverId?: string; approval?: number } }
/** The lines of an approval that hold this event's text. */
const linesWith = (content: Content, { body, metadata }: Typed) => body === null ? [] : [...content.costs.filter(cost => !!metadata.costId && cost.id === metadata.costId && cost.reason === body), ...content.choices.filter(choice => !!metadata.about && keyOf(choice) === keyOf(metadata) && choice.reason === body)];
const names = (approval: ApprovalRow, event: Typed) => event.kind === 'DRIVER_TOLD' ? event.metadata.approval === approval.number : linesWith(approval.content, event).length > 0;
/** Once an approval names it, whoever approved it can't clear it: the GM, an administrator or another recovery manager does. */
const mine = (user: User, approval: ApprovalRow) => isRecoveryManager(user) && approval.approvedBy === user.id;
export const clearsSomeoneElse = (user: User, approvals: ApprovalRow[], event: Typed) => approvals.some(approval => mine(user, approval) && names(approval, event));
const namesCost = (approval: ApprovalRow, costId: string) => approval.content.costs.some(cost => cost.id === costId && !!cost.name);
export const clearsSomeoneElseName = (user: User, approvals: ApprovalRow[], costId: string) => approvals.some(approval => mine(user, approval) && namesCost(approval, costId));

const keep = (em: Q, { id, content }: ApprovalRow) => em.query(`UPDATE load_recovery_approvals SET content = $2 WHERE id = $1`, [id, content]);
/** Empties an event's text in every approval that holds it, and what a driver said; the line keeps who cleared it and why. */
export async function clearReasons(em: Q, user: User, approvals: ApprovalRow[], event: Typed, why: string) {
 for (const approval of approvals) {
  const lines = linesWith(approval.content, event);
  for (const line of lines) { line.reason = null; line.reasonCleared = { by: user.id, at: new Date().toISOString(), why }; }
  if (lines.length) await keep(em, approval);
  if (event.kind === 'DRIVER_TOLD' && event.metadata.approval === approval.number) await em.query(`UPDATE load_recovery_told SET said = NULL, version = version + 1 WHERE "approvalId" = $1 AND "driverId" = $2 AND said = $3`, [approval.id, event.metadata.driverId, event.body]);
 }
}
/** Empties an Other cost's name in every approval; false when none had it. */
export async function clearNames(em: Q, user: User, approvals: ApprovalRow[], costId: string, why: string) {
 const found = approvals.filter(approval => namesCost(approval, costId));
 for (const approval of found) { for (const cost of approval.content.costs) if (cost.id === costId) { cost.name = null; cost.nameCleared = { by: user.id, at: new Date().toISOString(), why }; } await keep(em, approval); }
 return found.length > 0;
}
/** Who agreed at the broker: a person outside the company, so clearable as an Other cost's name is. */
export const clearsSomeoneElseAgreed = (user: User, approvals: ApprovalRow[]) => approvals.some(approval => mine(user, approval) && !!approval.content.broker.agreedBy);
/** Empties who agreed at the broker in every approval; false when none had it. */
export async function clearAgreed(em: Q, user: User, approvals: ApprovalRow[], why: string) {
 const found = approvals.filter(approval => approval.content.broker.agreedBy);
 for (const approval of found) { approval.content.broker = { ...approval.content.broker, agreedBy: null, agreedByCleared: { by: user.id, at: new Date().toISOString(), why } }; await keep(em, approval); }
 return found.length > 0;
}
const holding = (approval: ApprovalRow, receiptId: string) => approval.content.costs.flatMap(cost => cost.receipts ?? []).find(receipt => receipt.id === receiptId);
export const clearsSomeoneElseReceipt = (user: User, approvals: ApprovalRow[], receiptId: string) => approvals.some(approval => mine(user, approval) && !!holding(approval, receiptId));
/** Says in every approval based on it who cleared a receipt and why; what the approval knows of it stays. */
export async function clearReceipt(em: Q, user: User, approvals: ApprovalRow[], receiptId: string, why: string) {
 for (const approval of approvals) { const receipt = holding(approval, receiptId); if (receipt) { receipt.cleared = { by: user.id, at: new Date().toISOString(), why }; await keep(em, approval); } }
}
/** A page's costs: a receipt's own row says the rest. */
export const withReceiptIds = (costs: Content['costs']) => costs.map(cost => ({ ...cost, receipts: (cost.receipts ?? []).map(receipt => receipt.id) }));
/** What Finished shows: the newest approval, as it was approved, whatever the calculation answers by then. */
export const approvedMoney = ({ costs, choices, broker, amounts }: Content) => ({ costs: withReceiptIds(costs), choices, broker, amounts, milesOff: null });
export const finished = (recovery: Pick<LoadRecoveryRow, 'status'>) => recovery.status === 'FINISHED';
