import { EntityManager } from 'typeorm';
import { phoneKey } from '../onboarding/already-here';
import { numberHandedOver } from '../dispatch/shared-accounts';
import { ItRemovalRequest, RINGCENTRAL_OFF, ringCentralParts, type RingCentralOff } from './it.entity';

/**
 * Section 95, slice 2: a leaver's numbers at other companies on IT's removal. Each has its own record of the four parts in the
 * removal's activity (the account's id and the company, never the number), and the RingCentral step can be completed only when
 * every one is recorded. A number handed over to someone staying has none: IT keeps it (numberHandedOver).
 */
type Query = Pick<EntityManager, 'query'>;
export const OTHER_NUMBER_EVENT = 'OTHER_NUMBER_OFF';
export const RECORD_NUMBERS_FIRST = 'Record each number at other companies first. Reload if you don’t see them.';
export interface OtherNumber {
 id: string; company: string; nameUsed: string | null; number: string; extension: string | null;
 /** Handed over to someone staying: IT keeps it, and nothing is recorded. */
 kept: boolean;
 /** Others staying who use it too, when nobody was chosen to keep it: it stops working for them. */
 usedBy: string[];
 /** What is off now, and who recorded that. Empty while nothing is. */
 off: RingCentralOff[]; done: { byId: string | null; byName: string | null; at: Date } | null;
 /** The step was completed before each number had its own record, so it covers this one too. */
 before: boolean;
}
const allOff = (off: readonly RingCentralOff[]) => RINGCENTRAL_OFF.every(part => off.includes(part));
/** Recorded in full for the number as it is now. */
export const numberRecorded = (item: Pick<OtherNumber, 'kept' | 'off'>) => !item.kept && allOff(item.off);
/** It counts as off: recorded in full, or covered by a step completed before each number had its own record. */
export const numberIsOff = (item: OtherNumber) => numberRecorded(item) || (!item.kept && item.before);

/**
 * How often each account's email or number was changed (COMPANY_ACCOUNT_CHANGED). A record keeps the count it was made at and
 * counts only while it is still that: a change commits with its event, so no clocks are compared. The same number typed another
 * way (sameNumber on the event) is no change.
 */
export async function accountChanges(em: Query, memberId: string, field: 'companyEmail' | 'ringCentralNumber'): Promise<Map<string, number>> {
 const rows: { id: string; changes: number }[] = await em.query(`SELECT metadata->>'accountId' AS id, count(*)::integer AS changes FROM dispatch_events
  WHERE "memberId" = $1 AND event = 'COMPANY_ACCOUNT_CHANGED' AND metadata->'fields' ? $2 AND NOT ($2 = 'ringCentralNumber' AND metadata ? 'sameNumber') GROUP BY 1`, [memberId, field]);
 return new Map(rows.map(row => [row.id, row.changes]));
}

/** Each number at another company on a removal: who keeps it, and what counts as recorded now (the latest record). */
export async function otherNumbers(em: Query, removal: Pick<ItRemovalRequest, 'id' | 'memberId' | 'profile' | 'completedAt' | 'cancelledAt'>): Promise<OtherNumber[]> {
 const accounts = (removal.profile.companyAccounts ?? []).filter(account => !!account.ringCentralNumber);
 if (!accounts.length) return [];
 const [step]: { status: string }[] = await em.query(`SELECT status FROM it_removal_tasks WHERE "requestId" = $1 AND key = 'RINGCENTRAL'`, [removal.id]);
 // A finished or cancelled removal is history: what was recorded, whatever changed since.
 const changes = removal.completedAt || removal.cancelledAt ? new Map<string, number>() : await accountChanges(em, removal.memberId, 'ringCentralNumber');
 const events: { metadata: { accountId: string; changes: string; ringCentralOff: string }; at: Date; byId: string | null; byName: string | null }[] = await em.query(`SELECT a.metadata, a."createdAt" AS at, a."actorId" AS "byId", u."firstName" || ' ' || u."lastName" AS "byName"
  FROM it_removal_activity a LEFT JOIN users u ON u.id = a."actorId" WHERE a."requestId" = $1 AND a.event = '${OTHER_NUMBER_EVENT}' ORDER BY a."createdAt", a.id`, [removal.id]);
 const shared = removal.profile.shared;
 return accounts.map(account => {
  const number = account.ringCentralNumber!, kept = numberHandedOver(removal.profile, number), key = phoneKey(number);
  const last = events.filter(event => event.metadata.accountId === account.id && Number(event.metadata.changes) >= (changes.get(account.id) ?? 0)).at(-1);
  const off = kept || !last ? [] : ringCentralParts(last.metadata.ringCentralOff.split(',') as RingCentralOff[]);
  return { id: account.id, company: account.company, nameUsed: account.nameUsed, number, extension: account.ringCentralExtension, kept,
   usedBy: kept ? [] : [...new Set((shared?.usedBy ?? []).filter(item => item.kind === 'RINGCENTRAL' && !!key && phoneKey(item.value) === key).flatMap(item => item.users))],
   off, done: last && off.length ? { byId: last.byId, byName: last.byName, at: last.at } : null, before: !kept && !off.length && step?.status === 'COMPLETED' };
 });
}
/** The one count of what is still to record on the RingCentral step: their main number, and the accounts (ids) at other companies. */
export interface NumbersLeft { main: boolean; others: string[] }
export function numbersLeft(removal: Pick<ItRemovalRequest, 'profile' | 'ringCentralOff' | 'completedAt' | 'cancelledAt'>, numbers: OtherNumber[], step: string | undefined): NumbersLeft {
 if (removal.completedAt || removal.cancelledAt || !step || step === 'COMPLETED') return { main: false, others: [] };
 const main = removal.profile.ringCentralNumber;
 return { main: !!main && !numberHandedOver(removal.profile, main) && !allOff(removal.ringCentralOff), others: numbers.filter(item => !item.kept && !numberRecorded(item)).map(item => item.id) };
}

/** Writes one number's record: every part that is off now; an empty list opens it again. The caller holds the locks. */
async function writeNumber(em: EntityManager, removal: ItRemovalRequest, actorId: string, account: { id: string; company: string }, off: readonly RingCentralOff[], reset = false) {
 const changes = (await accountChanges(em, removal.memberId, 'ringCentralNumber')).get(account.id) ?? 0;
 // The time it is written, not when the transaction began, so entries keep the order they were made in.
 await em.query(`INSERT INTO it_removal_activity ("requestId", "actorId", event, metadata, "createdAt") VALUES ($1, $2, '${OTHER_NUMBER_EVENT}', $3, clock_timestamp())`,
  [removal.id, actorId, JSON.stringify({ key: 'RINGCENTRAL', accountId: account.id, company: account.company, changes: String(changes), ringCentralOff: ringCentralParts(off).join(','), ...(reset ? { reset: 'true' } : {}) })]);
}
/** IT's record of one number, with the step set In progress (a Blocked step keeps its reason). */
export async function saveOtherNumber(em: EntityManager, removal: ItRemovalRequest, actorId: string, account: OtherNumber, off: readonly RingCentralOff[]) {
 await writeNumber(em, removal, actorId, account, off);
 await em.query(`UPDATE it_removal_tasks SET status = 'IN_PROGRESS', "updatedBy" = $2, "updatedAt" = now() WHERE "requestId" = $1 AND key = 'RINGCENTRAL' AND status = 'PENDING'`, [removal.id, actorId]);
 removal.version += 1; await em.save(removal);
}
/** Someone started or stopped using these numbers (by their digits), or a hand-over ended: what IT recorded for them no longer stands. */
export async function forgetNumbers(em: EntityManager, removal: ItRemovalRequest, actorId: string, keys: (string | null)[]) {
 for (const item of await otherNumbers(em, { ...removal, profile: { ...removal.profile, shared: undefined } })) if (item.off.length && keys.includes(phoneKey(item.number))) await writeNumber(em, removal, actorId, item, [], true);
}
/** These accounts (ids) have a new number, or were opened again: whatever was recorded for them before no longer stands, there only. */
export async function forgetAccounts(em: EntityManager, removal: ItRemovalRequest, actorId: string, accounts: { id: string; company: string }[]) {
 if (!accounts.length) return;
 const rows: { id: string; off: string }[] = await em.query(`SELECT DISTINCT ON (metadata->>'accountId') metadata->>'accountId' AS id, metadata->>'ringCentralOff' AS off FROM it_removal_activity
  WHERE "requestId" = $1 AND event = '${OTHER_NUMBER_EVENT}' ORDER BY metadata->>'accountId', "createdAt" DESC, id DESC`, [removal.id]);
 for (const account of accounts) if (rows.some(row => row.id === account.id && row.off)) await writeNumber(em, removal, actorId, account, [], true);
}
