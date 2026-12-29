import { BadRequestException, ConflictException, HttpException } from '@nestjs/common';
import { EntityManager, In, IsNull } from 'typeorm';
import { phoneKey, phoneSqlOf } from '../onboarding/already-here';
import { ItRemovalActivity, ItRemovalRequest, ItRemovalTask, emailHandedOver, forgetDone, handedOver, type RemovalProfile } from '../it/it.entity';
import { forgetNumbers } from '../it/other-numbers';
import { DispatchEvent, MemberSharedAccount, type SharedKind } from './dispatch.entity';

type Query = Pick<EntityManager, 'query'>;
/** Someone here now whose record holds a company email or RingCentral number. onRecord: only a manager recorded it by hand (no IT setup, other company's account or hand-over holds it), so it can be moved to someone else. */
export interface AccountOwner { memberId: string; name: string; onRecord: boolean }
/** ownerRemoval: IT is removing (or removed) the owner's access now, before they're Left; toThem when it's being handed over to this person. */
export interface SharedUse { id: string; kind: SharedKind; value: string; owner: { id: string; name: string } | null; since: string; handedOver: boolean; ownerRemoval: { done: boolean; toThem: boolean; handOverTo: string | null } | null }
export interface SharedUsedBy { kind: SharedKind; value: string; users: { id: string; name: string }[] }

/** The same value for comparing: an email in lower case, a number by its digits (without a leading US 1). */
export const sharedKey = (kind: SharedKind, value: string) => kind === 'EMAIL' ? value.trim().toLowerCase() : phoneKey(value) ?? '';
/** The numbers of someone leaving that go to someone staying, by their digits. */
const numbersHandedOver = (profile: Pick<RemovalProfile, 'shared'>) => new Set(profile.shared?.handOverToId ? profile.shared.usedBy.filter(item => item.kind === 'RINGCENTRAL').map(item => sharedKey('RINGCENTRAL', item.value)) : []);
/** This number goes to someone staying, so IT keeps it (section 95): the hand-over of one number says nothing about another. The one rule everywhere. */
export const numberHandedOver = (profile: Pick<RemovalProfile, 'shared'>, number: string | null | undefined) => !!phoneKey(number) && numbersHandedOver(profile).has(phoneKey(number)!);
/** The same in SQL, for a removal's profile column and its main number. */
export const mainNumberHandedOverSql = (profile: string) => `(${profile}->'shared'->>'handOverToId' IS NOT NULL AND EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(${profile}->'shared'->'usedBy', '[]'::jsonb)) u WHERE u->>'kind' = 'RINGCENTRAL' AND ${phoneSqlOf(`u->>'value'`)} = ${phoneSqlOf(`${profile}->>'ringCentralNumber'`)}))`;
/**
 * A number of theirs was corrected (their main one or one at another company): whoever shares it uses the corrected one, so a
 * hand-over chosen for it still stands (section 95: it is matched by its digits). Called after IT's removal was corrected;
 * nothing moves while the earlier number is still theirs another way, such as IT's setup.
 */
export async function followNumber(em: EntityManager, ownerId: string, was: string | null, now: string | null, actorId: string) {
 const old = phoneKey(was), next = phoneKey(now), repo = em.getRepository(MemberSharedAccount);
 if (!was || !now || !old || !next || old === next || (await accountOwners(em, 'RINGCENTRAL', was)).some(owner => owner.memberId === ownerId)) return;
 const removal = await em.getRepository(ItRemovalRequest).findOne({ where: { memberId: ownerId, cancelledAt: IsNull(), completedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
 if (removal && [removal.profile.ringCentralNumber, ...(removal.profile.companyAccounts ?? []).map(account => account.ringCentralNumber)].some(number => phoneKey(number) === old)) return;
 const using = async (owners: string[]) => (await repo.find({ where: { ownerMemberId: In(owners), kind: 'RINGCENTRAL', endedAt: IsNull() }, lock: { mode: 'pessimistic_write' } })).filter(row => phoneKey(row.value) === old);
 const theirs = await using([ownerId]), taken = theirs.filter(row => row.handedOverAt).map(row => row.memberId);
 // Once handed over, the others use it as the new owner's.
 const rows = [...theirs, ...(taken.length ? await using(taken) : [])];
 if (!rows.length) return;
 for (const row of rows) { row.value = now; await repo.save(row); }
 const shared = removal?.profile.shared;
 // Rewritten in place, not read again: after their last day the rows alone no longer say what was handed over.
 if (removal && shared) {
  removal.profile = { ...removal.profile, shared: { ...shared, usedBy: shared.usedBy.map(item => item.kind === 'RINGCENTRAL' && phoneKey(item.value) === old ? { ...item, value: now } : item) } };
  removal.version += 1; await em.save(removal);
 }
 await refreshRemovalSharing(em, rows.map(row => row.memberId), actorId);
}
const label = (kind: SharedKind) => kind === 'EMAIL' ? 'company email' : 'RingCentral number';

/**
 * Who owns a company email or RingCentral number among people here now (section 35): what a manager recorded, what IT
 * recorded on a setup, an account at another of our companies, or one handed over to them. Someone only using it isn't an owner.
 */
export async function accountOwners(em: Query, kind: SharedKind, value: string, exceptMemberId: string | null = null): Promise<AccountOwner[]> {
 const key = sharedKey(kind, value);
 if (!key) return [];
 const match = (expr: string) => kind === 'EMAIL' ? `lower(${expr}) = $1` : `${phoneSqlOf(expr)} = $1`;
 const [recorded, setup, account] = kind === 'EMAIL' ? ['e."companyEmail"', 'r."companyEmail"', 'x."companyEmail"'] : ['e."ringCentralNumber"', 'r."assignedRingCentralPhoneNumber"', 'x."ringCentralNumber"'];
 return em.query(`SELECT d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, bool_and(o."onRecord") AS "onRecord" FROM (
   SELECT e."memberId", true AS "onRecord" FROM existing_member_records e WHERE ${match(recorded)}
   UNION ALL SELECT r."memberId", false FROM it_onboarding_requests r WHERE r."memberId" IS NOT NULL AND r."cancelledAt" IS NULL AND ${match(setup)}
   UNION ALL SELECT d.id, false FROM it_onboarding_requests r JOIN dispatch_members d ON d."applicationId" = r."applicationId" WHERE r."cancelledAt" IS NULL AND ${match(setup)}
   UNION ALL SELECT x."memberId", false FROM member_company_accounts x WHERE x.status <> 'CLOSED' AND ${match(account)}
   UNION ALL SELECT s."memberId", false FROM member_shared_accounts s WHERE s.kind = $2 AND s."handedOverAt" IS NOT NULL AND s."endedAt" IS NULL AND ${match('s.value')}
  ) o JOIN dispatch_members d ON d.id = o."memberId" WHERE d.status <> 'LEFT' AND d.id IS DISTINCT FROM $3::uuid
  GROUP BY d.id ORDER BY lower(d."firstName"), lower(d."lastName")`, [key, kind, exceptMemberId]);
}

export interface FormerOwner { memberId: string; name: string; until: string | null }
/**
 * Who had a company email or RingCentral number before (section 44): someone who left, whose record, IT setup or account at
 * another company held it; one IT retired at a rehire; or an account at another company that was closed. Never the person
 * asked about. Used only while nobody here holds it now (accountOwners), to warn and ask for IT's confirmation.
 */
export async function formerOwners(em: Query, kind: SharedKind, value: string, exceptMemberId: string | null = null): Promise<FormerOwner[]> {
 const key = sharedKey(kind, value);
 return key ? (await formerOwnersOf(em, kind, [value], exceptMemberId ? [exceptMemberId] : [])).get(key) ?? [] : [];
}
/**
 * formerOwners for many values at once (a file's rows): one query per kind, keyed by sharedKey. The people in exceptMemberIds and
 * the other records of the same person (those they came back from and those made when they came back, through previousMemberId
 * both ways, all the way) are left out, so nobody is warned about their own.
 */
export async function formerOwnersOf(em: Query, kind: SharedKind, values: string[], exceptMemberIds: string[] = []): Promise<Map<string, FormerOwner[]>> {
 const keys = [...new Set(values.map(value => sharedKey(kind, value)).filter((key): key is string => !!key))], found = new Map<string, FormerOwner[]>();
 if (!keys.length) return found;
 const keyOf = (expr: string) => kind === 'EMAIL' ? `lower(${expr})` : phoneSqlOf(expr);
 const match = (expr: string) => `${keyOf(expr)} = ANY($1::text[])`;
 const email = kind === 'EMAIL';
 const [recorded, setup, account, retired] = email ? ['e."companyEmail"', 'r."companyEmail"', 'x."companyEmail"', '"retiredCompanyEmail"'] : ['e."ringCentralNumber"', 'r."assignedRingCentralPhoneNumber"', 'x."ringCentralNumber"', '"retiredRingCentralNumber"'];
 const rows: { key: string; memberId: string; name: string; until: string | null }[] = await em.query(`WITH RECURSIVE self(id) AS (SELECT unnest($2::uuid[])
   UNION SELECT x.id FROM self JOIN dispatch_members d ON d.id = self.id OR d."previousMemberId" = self.id
    CROSS JOIN LATERAL (VALUES (d.id), (d."previousMemberId")) x(id) WHERE x.id IS NOT NULL)
  SELECT o.key, d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name,
   -- Until their last day (never one that wasn't recorded), or until it was retired or closed.
   -- ISO in UTC (Postgres text form is not read by every browser).
   to_char(max(coalesce(o.until, CASE WHEN o.gone AND coalesce(lr."leftDateKnown", true) THEN d."leftAt" END)) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS until FROM (
   SELECT ${keyOf(recorded)} AS key, e."memberId", NULL::timestamptz AS until, true AS gone FROM existing_member_records e WHERE ${match(recorded)}
   UNION ALL SELECT ${keyOf(setup)}, r."memberId", NULL, true FROM it_onboarding_requests r WHERE r."memberId" IS NOT NULL AND ${match(setup)}
   UNION ALL SELECT ${keyOf(setup)}, d.id, NULL, true FROM it_onboarding_requests r JOIN dispatch_members d ON d."applicationId" = r."applicationId" WHERE ${match(setup)}
   UNION ALL SELECT ${keyOf(account)}, x."memberId", NULL, true FROM member_company_accounts x WHERE ${match(account)}
   UNION ALL SELECT ${keyOf(account)}, x."memberId", x."closedAt", false FROM member_company_accounts x WHERE x.status = 'CLOSED' AND ${match(account)}
   UNION ALL SELECT ${keyOf('e.' + retired)}, e."memberId", e."accountsRetiredAt", false FROM existing_member_records e WHERE ${match('e.' + retired)}
   UNION ALL SELECT ${keyOf('r.' + retired)}, r."memberId", r."accountsRetiredAt", false FROM it_onboarding_requests r WHERE r."memberId" IS NOT NULL AND ${match('r.' + retired)}
   UNION ALL SELECT ${keyOf('r.' + retired)}, d.id, r."accountsRetiredAt", false FROM it_onboarding_requests r JOIN dispatch_members d ON d."applicationId" = r."applicationId" WHERE ${match('r.' + retired)}
  ) o JOIN dispatch_members d ON d.id = o."memberId" LEFT JOIN existing_member_records lr ON lr."memberId" = d.id
  -- What someone who left held (until their last day); what was retired or closed (until then), whoever it was.
  WHERE (NOT o.gone OR d.status = 'LEFT') AND d.id NOT IN (SELECT id FROM self)
  GROUP BY o.key, d.id ORDER BY lower(d."firstName"), lower(d."lastName")`, [keys, exceptMemberIds]);
 for (const { key, ...former } of rows) found.set(key, [...found.get(key) ?? [], former]);
 return found;
}

/**
 * Why an email or number that was someone's who left isn't saved yet (section 44): whose, until when, and what to tick.
 * firstName null (a setup with no name recorded) words the tick as “theirs”, as the page's checkbox does.
 */
export function previousOwnerMessage(label: string, former: FormerOwner, firstName: string | null) {
 const until = former.until ? ` until ${new Date(former.until).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })}` : '';
 return `This ${label} was ${former.name}’s${until}. Check with IT, then tick “IT confirmed it’s ${firstName ? `${firstName}’s` : 'theirs'} now” to save it.`;
}

/** The 409 for it, with reason PREVIOUS_OWNER so a page asks for the tick on that answer, never by reading its words. */
export function previousOwnerConflict(label: string, former: FormerOwner, firstName: string | null) {
 return new ConflictException({ message: previousOwnerMessage(label, former, firstName), reason: 'PREVIOUS_OWNER', error: 'Conflict', statusCode: 409 });
}

/**
 * The section 44 check for a form that saves a company email or RingCentral number on someone (team lead sign-ins, accounts at
 * other companies): a value nobody here holds now that was someone's who left (or retired, or closed) needs IT's confirmation.
 * Refuses with previousOwnerConflict until confirmed is true; returns the fields that were confirmed, for the event.
 */
export async function checkPreviousOwners(em: Query, memberId: string, firstName: string | null, confirmed: boolean | undefined,
 values: { companyEmail?: string | null; ringCentralNumber?: string | null }): Promise<('companyEmail' | 'ringCentralNumber')[]> {
 const done: ('companyEmail' | 'ringCentralNumber')[] = [];
 for (const [field, kind, label] of [['companyEmail', 'EMAIL', 'company email'], ['ringCentralNumber', 'RINGCENTRAL', 'RingCentral number']] as const) {
  const value = values[field];
  if (!value || (await accountOwners(em, kind, value)).length) continue;
  const [former] = await formerOwners(em, kind, value, memberId);
  if (former && !confirmed) throw previousOwnerConflict(label, former, firstName);
  if (former) done.push(field);
 }
 return done;
}

/** What someone uses that is another person's, and who uses what is theirs, for their page. */
export async function memberSharing(em: Query, memberId: string): Promise<{ uses: SharedUse[]; usedBy: SharedUsedBy[] }> {
 const uses: SharedUse[] = await em.query(`SELECT s.id, s.kind, s.value, CASE WHEN o.id IS NULL THEN NULL ELSE json_build_object('id', o.id, 'name', o."firstName" || ' ' || o."lastName") END AS owner,
   coalesce(s."handedOverAt", s."createdAt") AS since, s."handedOverAt" IS NOT NULL AS "handedOver",
  CASE WHEN r.id IS NULL THEN NULL ELSE json_build_object('done', r."completedAt" IS NOT NULL, 'toThem', coalesce(r.profile->'shared'->>'handOverToId' = s."memberId"::text, false),
   -- Handed to someone else who uses this kind of account: IT keeps it and changes the password, so it carries on as theirs.
   'handOverTo', (SELECT h."firstName" || ' ' || h."lastName" FROM member_shared_accounts x JOIN dispatch_members h ON h.id = x."memberId"
    WHERE x."memberId"::text = r.profile->'shared'->>'handOverToId' AND x."memberId" <> s."memberId" AND x."ownerMemberId" = s."ownerMemberId" AND x.kind = s.kind AND x."endedAt" IS NULL LIMIT 1)) END AS "ownerRemoval"
  FROM member_shared_accounts s LEFT JOIN dispatch_members o ON o.id = s."ownerMemberId"
  -- The owner's access is being removed now (asked for now, or their last day has come), while sharing still runs until they're Left.
  LEFT JOIN LATERAL (SELECT r.id, r."completedAt", r.profile FROM it_removal_requests r WHERE r."memberId" = s."ownerMemberId" AND s."handedOverAt" IS NULL AND r."cancelledAt" IS NULL
   AND (r."removeNowAt" IS NOT NULL OR r."dueOn" <= (now() AT TIME ZONE 'America/New_York')::date) ORDER BY r."createdAt" DESC LIMIT 1) r ON true
  WHERE s."memberId" = $1 AND s."endedAt" IS NULL ORDER BY s.kind`, [memberId]);
 const users: { kind: SharedKind; value: string; id: string; name: string }[] = await em.query(`SELECT s.kind, s.value, u.id, u."firstName" || ' ' || u."lastName" AS name
  FROM member_shared_accounts s JOIN dispatch_members u ON u.id = s."memberId" WHERE s."ownerMemberId" = $1 AND s."endedAt" IS NULL AND s."handedOverAt" IS NULL
  ORDER BY s.kind, lower(u."firstName"), lower(u."lastName")`, [memberId]);
 const usedBy: SharedUsedBy[] = [];
 for (const row of users) {
  const found = usedBy.find(item => item.kind === row.kind && sharedKey(item.kind, item.value) === sharedKey(row.kind, row.value));
  if (found) found.users.push({ id: row.id, name: row.name }); else usedBy.push({ kind: row.kind, value: row.value, users: [{ id: row.id, name: row.name }] });
 }
 return { uses, usedBy };
}

/**
 * Records that someone uses another person's email or number. The owner must be someone here now holding it, never the person
 * themselves. A different one of the same kind they used before ends; the same one is left as it is.
 */
export async function shareAccount(em: EntityManager, actorId: string, memberId: string, kind: SharedKind, value: string, ownerId: string) {
 if (ownerId === memberId) throw new BadRequestException(`This is their own ${label(kind)}.`);
 const owners = await accountOwners(em, kind, value, memberId);
 if (!owners.some(owner => owner.memberId === ownerId)) throw new ConflictException(`That ${label(kind)} isn’t theirs any more. Reload and try again.`);
 const repo = em.getRepository(MemberSharedAccount), open = await repo.findOne({ where: { memberId, kind, endedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
 if (open?.handedOverAt) throw new ConflictException(`They own a ${label(kind)} that was handed over to them. Change it from IT’s side.`);
 if (open && open.ownerMemberId === ownerId && sharedKey(kind, open.value) === sharedKey(kind, value)) return false;
 if (open) await endRow(em, actorId, open, 'STOPPED');
 await repo.save({ memberId, ownerMemberId: ownerId, kind, value: kind === 'EMAIL' ? value.trim().toLowerCase() : value.trim(), createdBy: actorId, handedOverAt: null, endedAt: null, endedBy: null, endedHow: null });
 await em.getRepository(DispatchEvent).save({ memberId, teamId: null, event: 'ACCOUNT_SHARED', actorId, metadata: { kind } });
 await refreshRemovalSharing(em, [memberId, ownerId], actorId);
 return true;
}
/** Ends someone's use of another person's email or number of this kind, if any. */
export async function stopSharing(em: EntityManager, actorId: string, memberId: string, kind: SharedKind) {
 const open = await em.getRepository(MemberSharedAccount).findOne({ where: { memberId, kind, endedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
 if (!open || open.handedOverAt) return false;
 await endRow(em, actorId, open, 'STOPPED');
 await refreshRemovalSharing(em, [memberId, ...(open.ownerMemberId ? [open.ownerMemberId] : [])], actorId);
 return true;
}
async function endRow(em: EntityManager, actorId: string, row: MemberSharedAccount, how: 'STOPPED' | 'MOVED' | 'OWNER_LEFT' | 'LEFT') {
 Object.assign(row, { endedAt: new Date(), endedBy: actorId, endedHow: how });
 await em.getRepository(MemberSharedAccount).save(row);
 await em.getRepository(DispatchEvent).save({ memberId: row.memberId, teamId: null, event: 'SHARING_ENDED', actorId, metadata: { kind: row.kind, how } });
}

/**
 * Whom a leaving owner's email and number can be handed over to: someone here now using one of them. Refused when that person
 * uses a different person's email or number of a kind being handed over, since one person uses one of each.
 */
export async function checkHandOver(em: EntityManager, ownerId: string, toId: string) {
 const users = await em.getRepository(MemberSharedAccount).find({ where: { ownerMemberId: ownerId, endedAt: IsNull(), handedOverAt: IsNull() } });
 if (!users.some(row => row.memberId === toId)) throw new BadRequestException('Choose someone who uses their email or number.');
 const [left] = await em.query(`SELECT status = 'LEFT' AS left FROM dispatch_members WHERE id = $1`, [toId]);
 if (!left || left.left) throw new BadRequestException('Choose someone who still works here.');
 for (const kind of new Set(users.map(row => row.kind))) {
  const theirs = await em.getRepository(MemberSharedAccount).findOneBy({ memberId: toId, kind, endedAt: IsNull() });
  if (theirs && theirs.ownerMemberId !== ownerId) throw new ConflictException(`They already use someone else’s ${label(kind)}, so this one can’t be handed over to them.`);
 }
}

/**
 * When someone becomes Left. What they used of other people's ends. What others used of theirs is handed over to the person
 * chosen when they were marked as leaving (who owns it from now on, and the others use it as theirs), or ends with them.
 */
export async function sharingOnLeft(em: EntityManager, actorId: string, memberId: string, handOverTo: string | null) {
 const repo = em.getRepository(MemberSharedAccount);
 const used = await repo.find({ where: { memberId, endedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
 for (const row of used) await endRow(em, actorId, row, 'LEFT');
 // An owner whose removal counted on handing it to them learns they left (refreshRemovalSharing drops that hand-over).
 const owners = used.flatMap(row => row.ownerMemberId ? [row.ownerMemberId] : []);
 if (owners.length) await refreshRemovalSharing(em, owners, actorId);
 const users = await repo.find({ where: { ownerMemberId: memberId, endedAt: IsNull(), handedOverAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
 if (!users.length) { if (handOverTo) await dropHandOver(em, memberId, actorId); return; }
 let to = handOverTo;
 // A recipient who can't take them any more (left since, or now uses someone else's) means they close, as with no choice.
 if (to) { try { await checkHandOver(em, memberId, to); } catch (error) { if (!(error instanceof HttpException)) throw error; to = null; } }
 if (!to) { for (const row of users) await endRow(em, actorId, row, 'OWNER_LEFT'); if (handOverTo) await dropHandOver(em, memberId, actorId); return; }
 const kinds = [...new Set(users.map(row => row.kind))];
 for (const kind of kinds) {
  const ofKind = users.filter(row => row.kind === kind), mine = ofKind.find(row => row.memberId === to);
  if (mine) { mine.handedOverAt = new Date(); await repo.save(mine); }
  else await repo.save({ memberId: to, ownerMemberId: memberId, kind, value: ofKind[0].value, createdBy: actorId, handedOverAt: new Date(), endedAt: null, endedBy: null, endedHow: null });
  for (const row of ofKind.filter(item => item.memberId !== to)) {
   row.ownerMemberId = to; await repo.save(row);
   // They keep using it, now as the recipient's (section 38).
   await em.getRepository(DispatchEvent).save({ memberId: row.memberId, teamId: null, event: 'SHARED_OWNER_CHANGED', actorId, metadata: { kind, ownerId: to, previousOwnerId: memberId, why: 'handed-over' } });
  }
 }
 await em.getRepository(DispatchEvent).save({ memberId, teamId: null, event: 'ACCOUNTS_HANDED_OVER', actorId, metadata: { kinds, users: users.length, to } });
 await refreshRemovalSharing(em, [to], actorId);
}

/**
 * The person chosen at notice can't take them after all, so they close: IT's removal stops saying they're handed over (keeping
 * the lists IT reads), and a step IT completed on that understanding opens again, to record what it did (section 40).
 */
async function dropHandOver(em: EntityManager, memberId: string, actorId: string) {
 const removal = await em.getRepository(ItRemovalRequest).findOne({ where: { memberId, cancelledAt: IsNull(), completedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
 const earlier = removal?.profile.shared;
 if (!removal || !earlier?.handOverToId) return;
 const numbers = [...numbersHandedOver(removal.profile)], steps = handedOverSteps(removal.profile), main = { email: mainHandedOver(removal.profile), number: numberHandedOver(removal.profile, removal.profile.ringCentralNumber) };
 removal.profile = { ...removal.profile, shared: { ...earlier, handOverToId: null, handOverTo: null } }; removal.version += 1; await em.save(removal);
 await forgetNumbers(em, removal, actorId, numbers);
 const reopened = await reopenSteps(em, removal, steps, actorId, main);
 if (reopened.reopened) await em.getRepository(ItRemovalActivity).save({ requestId: removal.id, actorId, event: 'ACCOUNTS_CORRECTED', metadata: { ...reopened, shared: true } });
}
const handedOverSteps = (profile: ItRemovalRequest['profile']) => [...(handedOver(profile, 'EMAIL') ? ['GOOGLE_WORKSPACE'] : []), ...(handedOver(profile, 'RINGCENTRAL') ? ['RINGCENTRAL'] : [])];
const mainHandedOver = (profile: ItRemovalRequest['profile']) => !!profile.companyEmail && emailHandedOver(profile, profile.companyEmail);
/**
 * Adds the steps a removal lacks and opens again the ones IT completed. What IT recorded for the main email or number is forgotten
 * only when the change was about that one (sections 88 and 95: an account at another company has its own record).
 */
async function reopenSteps(em: EntityManager, removal: ItRemovalRequest, steps: string[], actorId: string, main: { email: boolean; number: boolean }) {
 let reopened = false, added = false;
 for (const key of steps) {
  const task = await em.getRepository(ItRemovalTask).findOneBy({ requestId: removal.id, key });
  if (!task) { await em.getRepository(ItRemovalTask).save({ requestId: removal.id, key, status: 'PENDING', notes: '' }); added = true; }
  else if (task.status === 'COMPLETED') { task.status = 'PENDING'; task.updatedBy = actorId; await em.save(task); reopened = true; }
 }
 if (forgetDone(removal, steps.filter(key => key === 'GOOGLE_WORKSPACE' ? main.email : key !== 'RINGCENTRAL' || main.number))) await em.save(removal);
 return { reopened, added };
}
/**
 * An email or number handed over to someone (section 35) is theirs, though no setup or record holds it: when they leave, IT
 * closes it as their main one if they have no other. Not one that is already listed as an account at another company.
 */
export function handedOverMain(profile: Pick<RemovalProfile, 'shared' | 'companyAccounts'>, kind: SharedKind): string | null {
 const listed = (value: string) => (profile.companyAccounts ?? []).some(account => sharedKey(kind, (kind === 'EMAIL' ? account.companyEmail : account.ringCentralNumber) ?? '') === sharedKey(kind, value));
 return profile.shared?.uses.find(item => item.kind === kind && item.handedOver && !listed(item.value))?.value ?? null;
}
/** What IT's removal says about shared emails and numbers: what they use of others', what others use of theirs, and the hand-over chosen. */
export interface RemovalSharing { uses: { kind: SharedKind; value: string; owner: string | null; handedOver: boolean }[]; usedBy: { kind: SharedKind; value: string; users: string[] }[]; handOverToId: string | null; handOverTo: string | null }
export async function removalSharing(em: Query, memberId: string, handOverToId: string | null): Promise<RemovalSharing> {
 const { uses, usedBy } = await memberSharing(em, memberId);
 const to = handOverToId ? usedBy.flatMap(item => item.users).find(user => user.id === handOverToId) : undefined;
 return { uses: uses.map(item => ({ kind: item.kind, value: item.value, owner: item.owner?.name ?? null, handedOver: item.handedOver })),
  usedBy: usedBy.map(item => ({ kind: item.kind, value: item.value, users: item.users.map(user => user.name) })), handOverToId: to?.id ?? null, handOverTo: to?.name ?? null };
}
/**
 * A change while someone's removal is open (a new user, one who stopped) reaches what IT reads. An email or number IT wasn't
 * told about adds the Google Workspace or RingCentral step, or reopens it if IT had completed it, as refreshRemovalAccounts does.
 */
export async function refreshRemovalSharing(em: EntityManager, memberIds: string[], actorId: string) {
 for (const memberId of [...new Set(memberIds)]) {
  const removal = await em.getRepository(ItRemovalRequest).findOne({ where: { memberId, cancelledAt: IsNull(), completedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
  if (!removal) continue;
  const earlier = removal.profile.shared ?? null, shared = await removalSharing(em, memberId, earlier?.handOverToId ?? null);
  if (JSON.stringify(shared) === JSON.stringify(earlier)) continue;
  const was = removal.profile, next = { ...was, shared };
  // One handed over since is theirs to close now, and a corrected one follows its new value.
  const main = (kind: SharedKind, own: string | null | undefined) => {
   const before = handedOverMain(was, kind), now = handedOverMain(next, kind);
   // The same one written another way isn't a new one: what IT recorded for it stands.
   if (own && now && sharedKey(kind, own) === sharedKey(kind, now)) return own;
   return now && (!own || (before && sharedKey(kind, own) === sharedKey(kind, before))) ? now : own ?? null;
  };
  removal.profile = { ...next, companyEmail: main('EMAIL', was.companyEmail), ringCentralNumber: main('RINGCENTRAL', was.ringCentralNumber) }; removal.version += 1; await em.save(removal);
  const handedBefore = (item: { kind: SharedKind; value: string }) => (earlier?.uses ?? []).some(use => use.handedOver && use.kind === item.kind && sharedKey(use.kind, use.value) === sharedKey(item.kind, item.value));
  const told = (kind: SharedKind, value: string) => [...(earlier?.uses ?? []), ...(earlier?.usedBy ?? [])].some(item => item.kind === kind && sharedKey(kind, item.value) === sharedKey(kind, value));
  const fresh = [...shared.uses, ...shared.usedBy].filter(item => !told(item.kind, item.value) || ('handedOver' in item && item.handedOver && !handedBefore(item)));
  // A hand-over that no longer applies (the person chosen stopped using it) means IT records what it did with those too.
  const kept = handedOverSteps(removal.profile), lost = earlier ? handedOverSteps({ ...removal.profile, shared: earlier }).filter(key => !kept.includes(key)) : [];
  // Asked by address too: another shared email still handed over doesn't answer for the main one (section 88).
  const mainLost = !!earlier && mainHandedOver({ ...removal.profile, shared: earlier }) && !mainHandedOver(removal.profile);
  const numbersKept = numbersHandedOver(removal.profile), numbersLost = [...numbersHandedOver({ shared: earlier ?? undefined })].filter(key => !numbersKept.has(key));
  // A main one filled in now was never recorded, whatever IT saw of it before.
  const newMain = { email: (removal.profile.companyEmail ?? null) !== (was.companyEmail ?? null), number: (removal.profile.ringCentralNumber ?? null) !== (was.ringCentralNumber ?? null) };
  const steps = [...new Set([...(newMain.email ? ['GOOGLE_WORKSPACE'] : []), ...(newMain.number ? ['RINGCENTRAL'] : []), ...fresh.map(item => item.kind === 'EMAIL' ? 'GOOGLE_WORKSPACE' : 'RINGCENTRAL'), ...lost, ...(mainLost ? ['GOOGLE_WORKSPACE'] : []), ...(numbersLost.length ? ['RINGCENTRAL'] : [])])];
  const own = removal.profile.companyEmail;
  const mainEmail = newMain.email || !!own && (fresh.some(item => item.kind === 'EMAIL' && sharedKey('EMAIL', item.value) === sharedKey('EMAIL', own)) || mainLost);
  const ownNumber = phoneKey(removal.profile.ringCentralNumber), mainNumber = newMain.number || !!ownNumber && (fresh.some(item => item.kind === 'RINGCENTRAL' && sharedKey('RINGCENTRAL', item.value) === ownNumber) || numbersLost.includes(ownNumber));
  // The same for a number at another company: its own record goes, and only its own (section 95).
  await forgetNumbers(em, removal, actorId, [...numbersLost, ...fresh.filter(item => item.kind === 'RINGCENTRAL').map(item => sharedKey('RINGCENTRAL', item.value))]);
  const { reopened, added } = await reopenSteps(em, removal, steps, actorId, { email: mainEmail, number: mainNumber });
  if (reopened || added) await em.getRepository(ItRemovalActivity).save({ requestId: removal.id, actorId, event: 'ACCOUNTS_CORRECTED', metadata: { reopened, added, shared: true } });
 }
}
