import { EntityManager } from 'typeorm';
import { accountOwners } from '../dispatch/shared-accounts';
import { DispatchEvent, DispatchMember } from '../dispatch/dispatch.entity';
import { closeCompanyAccount } from '../company-accounts/accounts';
import { CompanyAccount } from '../company-accounts/company-accounts.entity';
import { leavingSince } from '../load-boards/seats';
import { phoneKey } from '../onboarding/already-here';
import { emailHandedOver, ItRemovalRequest, type EmailDone, type RemovalProfile } from './it.entity';

/**
 * Section 88: a leaver's emails at other companies on IT's removal. Each has its own record in the removal's activity
 * (OTHER_EMAIL_CLOSED, with the account's id, never an address), and the Google Workspace step can be completed only when
 * every one is recorded. Who keeps an email open is one rule, by address, read live.
 */
type Query = Pick<EntityManager, 'query'>;
export const OTHER_EMAIL_EVENT = 'OTHER_EMAIL_CLOSED';
/** Slice 2: that company's Dispatch group, changed with the close. Its own event, so it is never read as the email's record. */
export const OTHER_GROUP_EVENT = 'OTHER_EMAIL_GROUP';
export const RECORD_EMAILS_FIRST = 'Record each email at other companies first. Reload if you don’t see them.';
/** What IT records by hand. PASSWORD_NOT_CHANGED takes back Password changed on a kept email. */
export const OTHER_EMAIL_OUTCOMES = ['ARCHIVED', 'SUSPENDED', 'DELETED', 'NOTHING', 'PASSWORD_CHANGED', 'PASSWORD_NOT_CHANGED'] as const;
export type OtherEmailOutcome = typeof OTHER_EMAIL_OUTCOMES[number];
type Did = Exclude<OtherEmailOutcome, 'PASSWORD_NOT_CHANGED'>;
/** Why someone here still needs it: handed over to them, shared when the leaver left, their open seat signs in with it, or it's recorded as theirs. */
export type KeeperWhy = 'HANDED_OVER' | 'SHARED' | 'SEAT' | 'OWN';
export interface EmailKeeper { id: string; name: string; why: KeeperWhy; seats: string[] }
export interface OtherEmail {
 id: string; company: string; nameUsed: string | null; email: string;
 keepers: EmailKeeper[];
 /** The leaver's own open load board seats that sign in with it (they don't keep it open). */
 ownSeats: string[];
 /** What counts as recorded now; null while it is still to record. */
 done: { did: Did; by: 'GOOGLE' | 'HAND'; byId: string | null; byName: string | null; at: Date } | null;
 /** Google did only part of it, last time: the parts that worked and what didn't. */
 partly: { action: string | null; parts: string[]; failed: string; code: string | null; reason: string | null; at: Date } | null;
 /** The tick to remove them from that company's Dispatch group didn't work: the group they may still be in, and whether Google gave no answer. */
 groupLeft: { group: string; unconfirmed: boolean; at: Date } | null;
}
interface OtherEmailEvent { accountId: string; result: 'DONE' | 'UNDONE' | 'PARTLY' | 'FAILED'; by: 'GOOGLE' | 'HAND'; did: Did | null; action?: string | null; changes: string; parts?: string[]; failed?: string | null; code?: string | null; reason?: string | null }
const emailKey = (email: string) => email.trim().toLowerCase();

/** The profile's accounts at other companies that have an email. */
export const otherEmailAccounts = (profile: Pick<RemovalProfile, 'companyAccounts'>) => (profile.companyAccounts ?? []).filter(account => !!account.companyEmail);

/**
 * How often each account's address was changed (COMPANY_ACCOUNT_CHANGED). A record keeps the number it was made at and
 * counts only while it is still that: a change commits with its event, so no clocks are compared.
 */
export async function addressChanges(em: Query, memberId: string): Promise<Map<string, number>> {
 const rows: { id: string; changes: number }[] = await em.query(`SELECT metadata->>'accountId' AS id, count(*)::integer AS changes FROM dispatch_events
  WHERE "memberId" = $1 AND event = 'COMPANY_ACCOUNT_CHANGED' AND metadata->'fields' ? 'companyEmail' GROUP BY 1`, [memberId]);
 return new Map(rows.map(row => [row.id, row.changes]));
}

/**
 * Who here, other than the leaver, still needs each address (one rule; section 88's sheet). finished: the removal is done, so
 * only what is recorded now counts, never the person chosen for a hand-over, who may have stopped using it since. Someone who
 * shared it without a hand-over still counts until they leave or the account is closed on the leaver's page: nothing records
 * that they stopped, because their sharing already ended with the leaving.
 */
export async function emailKeepers(em: Query, removal: Pick<ItRemovalRequest, 'memberId' | 'profile'>, emails: string[], finished = false): Promise<Map<string, EmailKeeper[]>> {
 const keys = [...new Set(emails.map(emailKey))], found = new Map<string, EmailKeeper[]>(keys.map(key => [key, []]));
 if (!keys.length) return found;
 const add = (email: string, keeper: EmailKeeper) => { const list = found.get(emailKey(email)); if (list && !list.some(item => item.id === keeper.id)) list.push(keeper); };
 // Sharing still open, or ended by this leaving, never by an earlier one. Whoever owns it now: a hand-over moves everyone's
 // sharing to the person chosen, and on again if they leave too, while people here keep using the same address.
 const since = await leavingSince(em, removal.memberId);
 const shared: { email: string; id: string; name: string; ownerId: string; handedOver: boolean }[] = await em.query(`SELECT s.value AS email, d.id, d."firstName" || ' ' || d."lastName" AS name, s."ownerMemberId" AS "ownerId", s."handedOverAt" IS NOT NULL AS "handedOver"
  FROM member_shared_accounts s JOIN dispatch_members d ON d.id = s."memberId" WHERE s."memberId" <> $1 AND s.kind = 'EMAIL' AND d.status <> 'LEFT' AND lower(s.value) = ANY($2)
   AND (s."endedAt" IS NULL OR (s."endedHow" = 'OWNER_LEFT' AND s."endedAt" >= $3::timestamptz)) ORDER BY s."handedOverAt" IS NULL, lower(d."firstName"), lower(d."lastName")`, [removal.memberId, keys, since]);
 for (const row of shared) {
  // Chosen when they were marked as leaving, before the last day hands it over.
  const chosen = row.id === removal.profile.shared?.handOverToId && emailHandedOver(removal.profile, row.email);
  add(row.email, { id: row.id, name: row.name, why: row.handedOver || chosen ? 'HANDED_OVER' : 'SHARED', seats: [] });
 }
 // The person chosen keeps every address handed over, also one only others use (their sharing is through them from the last day).
 const to = finished ? null : removal.profile.shared?.handOverToId ?? null;
 if (to) {
  const [person]: { id: string; name: string }[] = await em.query(`SELECT id, "firstName" || ' ' || "lastName" AS name FROM dispatch_members WHERE id = $1 AND status <> 'LEFT'`, [to]);
  if (person) for (const key of keys) if (emailHandedOver(removal.profile, key) || shared.some(row => row.ownerId === to && emailKey(row.email) === key)) {
   const same = found.get(key)!.find(item => item.id === person.id);
   if (same) same.why = 'HANDED_OVER'; else found.get(key)!.unshift({ ...person, why: 'HANDED_OVER', seats: [] });
  }
 }
 const seats: { email: string; id: string; name: string; seats: string[] }[] = await em.query(`SELECT lower(s."signInEmail") AS email, d.id, d."firstName" || ' ' || d."lastName" AS name, array_agg(DISTINCT a.name::text) AS seats
  FROM member_load_board_seats s JOIN dispatch_members d ON d.id = s."memberId" JOIN load_board_accounts a ON a.id = s."accountId"
  WHERE s.status <> 'ENDED' AND d.status <> 'LEFT' AND d.id <> $1 AND lower(s."signInEmail") = ANY($2) GROUP BY 1, d.id ORDER BY 3`, [removal.memberId, keys]);
 for (const row of seats) {
  // A seat keeps it whatever else they have: someone who shares it and signs in with it needs it.
  const same = found.get(row.email)?.find(item => item.id === row.id);
  if (same?.why === 'SHARED') Object.assign(same, { why: 'SEAT', seats: row.seats });
  else add(row.email, { id: row.id, name: row.name, why: 'SEAT', seats: row.seats });
 }
 for (const key of keys) for (const owner of await accountOwners(em, 'EMAIL', key, removal.memberId)) {
  const same = found.get(key)?.find(item => item.id === owner.memberId);
  if (same?.why === 'SHARED') same.why = 'OWN'; else add(key, { id: owner.memberId, name: owner.name, why: 'OWN', seats: [] });
 }
 return found;
}
/** Only shared, not handed over and nothing else: IT may close it by hand when that person says they don't need it. */
export const mayCloseShared = (keepers: EmailKeeper[]) => keepers.length > 0 && keepers.every(keeper => keeper.why === 'SHARED');
/** The 409 for closing an email someone here still needs. */
export function keptMessage(keepers: EmailKeeper[]) {
 const names = keepers.map(keeper => keeper.name), who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
 return `${who} still ${names.length > 1 ? 'use' : 'uses'} this email, so it stays open. Reload.`;
}

/** Each email at another company on a removal: who keeps it open, and what counts as recorded now. */
export async function otherEmails(em: Query, removal: ItRemovalRequest): Promise<OtherEmail[]> {
 const accounts = otherEmailAccounts(removal.profile);
 if (!accounts.length) return [];
 // A finished or cancelled removal is history: what was recorded, with nobody read now.
 const open = !removal.completedAt && !removal.cancelledAt, emails = accounts.map(account => account.companyEmail!);
 const keepers = open ? await emailKeepers(em, removal, emails) : new Map<string, EmailKeeper[]>();
 const own: { email: string; seats: string[] }[] = open ? await em.query(`SELECT lower(s."signInEmail") AS email, array_agg(DISTINCT a.name::text) AS seats FROM member_load_board_seats s JOIN load_board_accounts a ON a.id = s."accountId"
  WHERE s."memberId" = $1 AND s.status <> 'ENDED' AND lower(s."signInEmail") = ANY($2) GROUP BY 1`, [removal.memberId, emails.map(emailKey)]) : [];
 const changes = open ? await addressChanges(em, removal.memberId) : new Map<string, number>();
 const groups: { id: string; group: string | null; result: string; at: Date }[] = await em.query(`SELECT DISTINCT ON (metadata->>'accountId') metadata->>'accountId' AS id, metadata->>'group' AS "group", metadata->>'result' AS result, "createdAt" AS at
  FROM it_removal_activity WHERE "requestId" = $1 AND event = '${OTHER_GROUP_EVENT}' ORDER BY metadata->>'accountId', "createdAt" DESC`, [removal.id]);
 const events: { metadata: OtherEmailEvent; at: Date; byId: string | null; byName: string | null }[] = await em.query(`SELECT a.metadata, a."createdAt" AS at, a."actorId" AS "byId", u."firstName" || ' ' || u."lastName" AS "byName" FROM it_removal_activity a LEFT JOIN users u ON u.id = a."actorId"
  WHERE a."requestId" = $1 AND a.event = '${OTHER_EMAIL_EVENT}' ORDER BY a."createdAt", a.id`, [removal.id]);
 return accounts.map(account => {
  const kept = keepers.get(emailKey(account.companyEmail!)) ?? [];
  // Only what was done for the address it has now.
  const mine = events.filter(event => event.metadata.accountId === account.id && Number(event.metadata.changes) >= (changes.get(account.id) ?? 0));
  const last = mine.filter(event => event.metadata.result === 'DONE' || event.metadata.result === 'UNDONE').at(-1);
  // Password changed counts only while someone still needs the email; after that it is one to close.
  const counts = last?.metadata.result === 'DONE' && !!last.metadata.did && (last.metadata.did !== 'PASSWORD_CHANGED' || kept.length > 0 || !open);
  const tried = mine.filter(event => event.metadata.result === 'PARTLY').at(-1), group = groups.find(item => item.id === account.id);
  return { id: account.id, company: account.company, nameUsed: account.nameUsed, email: account.companyEmail!, keepers: kept, ownSeats: own.find(item => item.email === emailKey(account.companyEmail!))?.seats ?? [],
   done: counts ? { did: last.metadata.did!, by: last.metadata.by, byId: last.byId, byName: last.byName, at: last.at } : null,
   partly: !counts && open && tried ? { action: tried.metadata.action ?? null, parts: tried.metadata.parts ?? [], failed: tried.metadata.failed ?? '', code: tried.metadata.code ?? null, reason: tried.metadata.reason ?? null, at: tried.at } : null,
   groupLeft: counts && group?.group && group.result !== 'DONE' ? { group: group.group, unconfirmed: group.result === 'UNKNOWN', at: group.at } : null };
 });
}
/** The one count of what is still to record on the Google Workspace step: the main email's address, and the other companies' names. */
export interface EmailsLeft { count: number; main: string | null; others: string[] }
export function emailsLeft(removal: Pick<ItRemovalRequest, 'profile' | 'emailDone' | 'completedAt' | 'cancelledAt'>, emails: OtherEmail[]): EmailsLeft {
 if (removal.completedAt || removal.cancelledAt) return { count: 0, main: null, others: [] };
 const email = removal.profile.companyEmail, main = email && !removal.emailDone && !emailHandedOver(removal.profile, email) ? email : null;
 // Two emails at one company are named by their addresses.
 const others = emails.filter(item => !item.done).map(item => emails.filter(other => other.company === item.company).length > 1 ? item.email : item.company);
 return { count: others.length + (main ? 1 : 0), main, others };
}

/** All of someone's accounts at other companies, locked after the person and before their removal (the order every writer takes). */
export const lockCompanyAccounts = (em: EntityManager, memberId: string) => em.query(`SELECT id FROM member_company_accounts WHERE "memberId" = $1 ORDER BY id FOR UPDATE`, [memberId]);
/** The order every writer takes: the person, the company account, the removal. */
export async function lockOtherEmail(em: EntityManager, removalId: string, accountId: string) {
 const found = await em.getRepository(ItRemovalRequest).findOneBy({ id: removalId });
 if (!found) return null;
 await em.getRepository(DispatchMember).findOne({ where: { id: found.memberId }, lock: { mode: 'pessimistic_write' } });
 await em.getRepository(CompanyAccount).findOne({ where: { id: accountId }, lock: { mode: 'pessimistic_write' } });
 return em.getRepository(ItRemovalRequest).findOne({ where: { id: removalId }, lock: { mode: 'pessimistic_write' } });
}
/**
 * Writes one email's record and sets the step In progress (a Blocked step keeps its reason). The caller holds the locks. The
 * key is for the older web's words; there is never an emailDone field here, which Undo leaving reads as the main email's.
 */
export async function saveOtherEmail(em: EntityManager, removal: ItRemovalRequest, actorId: string, metadata: { accountId: string; company: string; changes: number; result: OtherEmailEvent['result']; by: 'GOOGLE' | 'HAND'; did: Did | null } & Record<string, string | string[] | number | boolean | null>) {
 // The time it is written, not when the transaction began, so entries keep the order they were made in.
 await em.query(`INSERT INTO it_removal_activity ("requestId", "actorId", event, metadata, "createdAt") VALUES ($1, $2, '${OTHER_EMAIL_EVENT}', $3, clock_timestamp())`,
  [removal.id, actorId, JSON.stringify({ key: 'GOOGLE_WORKSPACE', ...metadata, changes: String(metadata.changes) })]);
 // Nothing changed in Google, or the removal ended meanwhile: history only.
 if (metadata.result === 'FAILED' || removal.completedAt || removal.cancelledAt) return;
 await em.query(`UPDATE it_removal_tasks SET status = 'IN_PROGRESS', "updatedBy" = $2, "updatedAt" = now() WHERE "requestId" = $1 AND key = 'GOOGLE_WORKSPACE' AND status = 'PENDING'`, [removal.id, actorId]);
 removal.version += 1; await em.save(removal);
}
const isClosing = (did: Did | undefined) => did === 'ARCHIVED' || did === 'SUSPENDED' || did === 'DELETED';
/**
 * Whether IT turned off a number at another company: the RingCentral step is completed (it covers every number the removal
 * lists) and the number isn't handed over to someone staying.
 */
async function numbersOff(em: Query, removal: Pick<ItRemovalRequest, 'id' | 'profile'>): Promise<(number: string | null) => boolean> {
 const [step]: { status: string }[] = await em.query(`SELECT status FROM it_removal_tasks WHERE "requestId" = $1 AND key = 'RINGCENTRAL'`, [removal.id]), shared = removal.profile.shared;
 return number => !!number && step?.status === 'COMPLETED' && !(shared?.handOverToId && shared.usedBy.some(item => item.kind === 'RINGCENTRAL' && phoneKey(item.value) === phoneKey(number)));
}
/** What a removal closed at other companies, for Undo leaving and Rehire: it doesn't come back by itself. */
export async function closedElsewhere(em: Query, removal: ItRemovalRequest): Promise<{ otherEmails: { company: string; did: EmailDone; number: boolean }[]; /** Companies where only the number was turned off: the email there is still open. */ otherNumbers: string[] }> {
 const rows = await otherEmails(em, removal);
 if (!rows.length) return { otherEmails: [], otherNumbers: [] };
 const off = await numbersOff(em, removal), numberOff = (id: string) => off(removal.profile.companyAccounts?.find(account => account.id === id)?.ringCentralNumber ?? null);
 return { otherEmails: rows.filter(item => isClosing(item.done?.did)).map(item => ({ company: item.company, did: item.done!.did as EmailDone, number: numberOff(item.id) })),
  // A removal finished before each email had its own record says nothing about them: no guess here either.
  otherNumbers: rows.filter(item => (item.done || !removal.completedAt) && !isClosing(item.done?.did) && item.done?.did !== 'NOTHING' && numberOff(item.id)).map(item => item.company) };
}
/**
 * Slice 2: their page follows what the removal recorded, when it finishes (still open here) and when leaving is undone
 * (undoing: what IT already closed or turned off, nothing else). A closed email's account becomes Closed; one kept for a load board seat, Kept for load boards; one kept for
 * another reason stays as it is. An account holds one state, so a number that isn't where its email is goes on its own row,
 * as Change MC does. Nothing to close changes nothing. The caller holds the locks: the person, their accounts, the removal.
 */
export async function settleOtherAccounts(em: EntityManager, removal: ItRemovalRequest, actorId: string, undoing = false) {
 const rows = (await otherEmails(em, removal)).filter(item => isClosing(item.done?.did) || (undoing ? item.done?.did !== 'NOTHING' : item.done?.did === 'PASSWORD_CHANGED'));
 if (!rows.length) return;
 const off = await numbersOff(em, removal), accounts = em.getRepository(CompanyAccount);
 for (const row of rows) {
  const account = await accounts.findOneBy({ id: row.id, memberId: removal.memberId });
  if (!account || account.status === 'CLOSED') continue;
  const closed = isClosing(row.done?.did), numberOff = off(account.ringCentralNumber), split = !!account.ringCentralNumber && closed !== numberOff;
  const status = closed ? 'CLOSED' as const : !undoing && row.keepers.some(keeper => keeper.why === 'SEAT') ? 'KEPT_FOR_LOAD_BOARDS' as const : account.status;
  if (!split && status === account.status) continue;
  if (split) {
   const { mcId, companyName, nameUsed, position, ringCentralNumber, ringCentralExtension } = account;
   const other = await accounts.save({ memberId: removal.memberId, mcId, companyName, nameUsed, position, companyEmail: null, ringCentralNumber, ringCentralExtension, createdBy: actorId, sourceName: null,
    status: numberOff ? 'CLOSED' as const : 'ACTIVE' as const, closedAt: numberOff ? new Date() : null, closedBy: numberOff ? actorId : null });
   await em.getRepository(DispatchEvent).save({ memberId: removal.memberId, teamId: null, event: 'COMPANY_ACCOUNT_ADDED', actorId, metadata: { accountId: other.id, status: other.status, fields: [], from: 'removal' } });
   Object.assign(account, { ringCentralNumber: null, ringCentralExtension: null });
  }
  // Closed on the day IT did it and by who did it, not the day the removal finished or the leaving was undone.
  const fields = split ? ['ringCentralNumber'] : [];
  if (closed) { await closeCompanyAccount(em, actorId, account, { at: new Date(row.done!.at), by: row.done!.byId ?? actorId, fields }); continue; }
  Object.assign(account, { status, version: account.version + 1 }); await accounts.save(account);
  await em.getRepository(DispatchEvent).save({ memberId: removal.memberId, teamId: null, event: 'COMPANY_ACCOUNT_CHANGED', actorId, metadata: { accountId: account.id, fields, status, byIt: true } });
 }
}
/**
 * The emails at other companies IT kept open on a finished removal (its password changed), by account, with who here still
 * needs each now: nobody left means it is one to close. Only while the address is still the one IT kept.
 */
export async function keptAccounts(em: Query, memberId: string | null = null): Promise<Map<string, EmailKeeper[]>> {
 const rows: { id: string; memberId: string; email: string; profile: RemovalProfile }[] = await em.query(`SELECT x.id, x."memberId", x."companyEmail" AS email, r.profile FROM member_company_accounts x
  JOIN LATERAL (SELECT q.id, q.profile FROM it_removal_requests q WHERE q."memberId" = x."memberId" AND q."completedAt" IS NOT NULL AND q."cancelledAt" IS NULL AND q."reversedAt" IS NULL ORDER BY q."createdAt" DESC LIMIT 1) r ON true
  JOIN LATERAL (SELECT a.metadata FROM it_removal_activity a WHERE a."requestId" = r.id AND a.event = '${OTHER_EMAIL_EVENT}' AND a.metadata->>'accountId' = x.id::text AND a.metadata->>'result' IN ('DONE', 'UNDONE') ORDER BY a."createdAt" DESC, a.id DESC LIMIT 1) e ON true
  WHERE x.status <> 'CLOSED' AND x."companyEmail" IS NOT NULL AND ($1::uuid IS NULL OR x."memberId" = $1) AND e.metadata->>'did' = 'PASSWORD_CHANGED'
   AND (e.metadata->>'changes')::integer >= (SELECT count(*) FROM dispatch_events c WHERE c."memberId" = x."memberId" AND c.event = 'COMPANY_ACCOUNT_CHANGED' AND c.metadata->>'accountId' = x.id::text AND c.metadata->'fields' ? 'companyEmail')`, [memberId]);
 const found = new Map<string, EmailKeeper[]>();
 for (const row of rows) found.set(row.id, (await emailKeepers(em, row, [row.email], true)).get(emailKey(row.email)) ?? []);
 return found;
}
