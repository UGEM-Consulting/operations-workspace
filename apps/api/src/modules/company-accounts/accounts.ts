import { ConflictException } from '@nestjs/common';
import { EntityManager, IsNull } from 'typeorm';
import { ItRemovalActivity, ItRemovalRequest, ItRemovalTask, type RemovalCompanyAccount } from '../it/it.entity';
import { forgetNumbers } from '../it/other-numbers';
import { createRemoval, removalTaskKeys } from '../it/removal';
import { memberPlace } from '../dispatch/create-member';
import { DispatchEvent, DispatchMember, MemberNotice, positionLabel } from '../dispatch/dispatch.entity';
import { alreadyHere, phoneKey, phoneSqlOf } from '../onboarding/already-here';
import { usDay } from '../safety/screening-rules';
import type { NotificationsService } from '../updates/notifications.service';
import { CompanyAccount, type AccountPosition, type AccountStatus } from './company-accounts.entity';

type Query = Pick<EntityManager, 'query'>;
/** An account at another company as people read it, with the load board seats its email signs in to. */
export interface CompanyAccountView {
 id: string; mcId: string | null; mc: string | null; mcArchived: boolean; companyName: string | null; nameUsed: string | null; companyEmail: string | null; ringCentralNumber: string | null;
 /** What they were there (section 40), when known. */
 position: AccountPosition | null;
 ringCentralExtension: string | null; status: AccountStatus; closedAt: string | null; sourceName: string | null; version: number; createdAt: string; keptFor: string[];
 /** Staff's note on the account (section 36), with who wrote it and when. */
 note: string | null; noteBy: string | null; noteAt: string | null;
}
/** Someone's accounts at other companies, open ones first. keptFor names the seats (still open) their email signs in to. */
export async function memberCompanyAccounts(em: Query, memberId: string): Promise<CompanyAccountView[]> {
 return em.query(`SELECT c.id, c."mcId", m.name AS mc, m."archivedAt" IS NOT NULL AS "mcArchived", c."companyName", c.position, c."nameUsed", c."companyEmail", c."ringCentralNumber", c."ringCentralExtension",
   c.status, c."closedAt", c."sourceName", c.version, c."createdAt", c.note, c."noteAt", (SELECT u."firstName" || ' ' || u."lastName" FROM users u WHERE u.id = c."noteBy") AS "noteBy",
   coalesce((SELECT array_agg(DISTINCT a.name) FROM member_load_board_seats s JOIN load_board_accounts a ON a.id = s."accountId"
     WHERE s.status <> 'ENDED' AND c."companyEmail" IS NOT NULL AND s."signInEmail" = lower(c."companyEmail")), '{}') AS "keptFor"
  FROM member_company_accounts c LEFT JOIN mcs m ON m.id = c."mcId" WHERE c."memberId" = $1 ORDER BY (c.status = 'CLOSED'), c."createdAt"`, [memberId]);
}
/**
 * IT closed an account at another company (a finished close request, Record as closed on the Accounts register, or a removal,
 * which passes when and by whom it was closed): the record becomes Closed and stays as history. The caller holds the person's and
 * the account's locks.
 */
export async function closeCompanyAccount(em: EntityManager, actorId: string, account: CompanyAccount, { at = new Date(), by = actorId, fields = [] }: { at?: Date; by?: string; fields?: string[] } = {}) {
 Object.assign(account, { status: 'CLOSED', closedAt: at, closedBy: by, version: account.version + 1 }); await em.save(account);
 await em.getRepository(DispatchEvent).save({ memberId: account.memberId, teamId: null, event: 'COMPANY_ACCOUNT_CHANGED', actorId, metadata: { accountId: account.id, fields, status: 'CLOSED', byIt: true } });
}
/**
 * The MC of someone's open account at another company that holds this number or this company email (section 89: whose RingCentral
 * account it is in). One that holds neither is about something else, as the old company's kept open after a move.
 */
export function openAccountMc(accounts: OpenMcAccount[], { numberKey, email }: { numberKey: string | null; email: string | null }): { id: string; name: string } | null {
 const found = (numberKey ? accounts.find(account => account.numberKey === numberKey) : undefined) ?? (email ? accounts.find(account => account.email === email) : undefined);
 return found ? { id: found.mcId, name: found.mcName } : null;
}
export interface OpenMcAccount { memberId: string; mcId: string; mcName: string; numberKey: string | null; email: string | null }
/** The open accounts at our MCs, of one person or (Compared with RingCentral) of everyone, by person: what openAccountMc looks in. */
export async function openMcAccounts(em: Query, memberId: string | null = null): Promise<Map<string, OpenMcAccount[]>> {
 const people = new Map<string, OpenMcAccount[]>();
 for (const account of await em.query(`SELECT c."memberId", m.id AS "mcId", m.name AS "mcName", ${phoneSqlOf('c."ringCentralNumber"')} AS "numberKey", lower(trim(c."companyEmail")) AS email FROM member_company_accounts c JOIN mcs m ON m.id = c."mcId"
   WHERE c.status <> 'CLOSED' AND ($1::uuid IS NULL OR c."memberId" = $1) ORDER BY c."createdAt", c.id`, [memberId]) as OpenMcAccount[]) people.set(account.memberId, [...people.get(account.memberId) ?? [], account]);
 return people;
}
/** What IT's removal keeps of each account that isn't closed. */
export async function removalCompanyAccounts(em: Query, memberId: string): Promise<RemovalCompanyAccount[]> {
 return (await memberCompanyAccounts(em, memberId)).filter(account => account.status !== 'CLOSED')
  .map(account => ({ id: account.id, company: account.mc ?? account.companyName ?? '', nameUsed: account.nameUsed, companyEmail: account.companyEmail, ringCentralNumber: account.ringCentralNumber, ringCentralExtension: account.ringCentralExtension, status: account.status, keptFor: account.keptFor }));
}
/** An email open at another company belongs to one person, as a main company email does: refused when someone else here has it. */
export async function checkEmailFree(em: EntityManager, email: string, memberId: string) {
 const matches = (await alreadyHere(em, [{ key: 'email', email, phone: null, applicationId: null, skipMemberId: memberId }])).get('email') ?? [];
 if (matches.some(match => match.kind === 'MEMBER' && match.status !== 'LEFT')) throw new ConflictException('Someone else in the workspace already has this company email.');
}
/**
 * An open removal lists every company account that isn't closed. A change while it's open updates that list; an email or
 * number IT wasn't told about reopens Google Workspace or RingCentral if IT had completed it, and adds the step to a
 * support's checklist that lacked it. A support already on notice with nothing recorded had no removal: with `alerts`, their
 * first account opens one now. Returns the alerts to send after commit.
 */
export async function refreshRemovalAccounts(em: EntityManager, memberId: string, actorId: string, alerts?: NotificationsService): Promise<string[]> {
 const removal = await em.getRepository(ItRemovalRequest).findOne({ where: { memberId, cancelledAt: IsNull(), completedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
 if (!removal) return alerts ? removalOnNotice(em, memberId, alerts) : [];
 const accounts = await removalCompanyAccounts(em, memberId), profile = removal.profile, earlier = profile.companyAccounts ?? [];
 if (JSON.stringify(earlier) === JSON.stringify(accounts)) return [];
 removal.profile = { ...profile, companyAccounts: accounts };
 removal.version += 1; await em.save(removal);
 const told = (value: string | null) => !value || value === profile.companyEmail || earlier.some(item => item.companyEmail === value);
 // Each number has its own record (section 95), so one that is new on its own account opens the step, wherever else IT saw it. One
 // whose account was closed and opened again is recorded again.
 const numbers = accounts.filter(account => !!account.ringCentralNumber && phoneKey(earlier.find(item => item.id === account.id)?.ringCentralNumber) !== phoneKey(account.ringCentralNumber));
 await forgetNumbers(em, removal, actorId, numbers.map(account => phoneKey(account.ringCentralNumber)));
 const steps = [...(accounts.some(account => !told(account.companyEmail)) ? ['GOOGLE_WORKSPACE'] : []), ...(numbers.length ? ['RINGCENTRAL'] : [])];
 if (!steps.length) return [];
 let reopened = false, added = false;
 for (const key of steps) {
  const task = await em.getRepository(ItRemovalTask).findOneBy({ requestId: removal.id, key });
  if (!task) { await em.getRepository(ItRemovalTask).save({ requestId: removal.id, key, status: 'PENDING', notes: '' }); added = true; }
  else if (task.status === 'COMPLETED') { task.status = 'PENDING'; task.updatedBy = actorId; await em.save(task); reopened = true; }
 }
 // What IT recorded for the main email and number stands: this was about an account at another company (sections 88 and 95).
 await em.getRepository(ItRemovalActivity).save({ requestId: removal.id, actorId, event: 'ACCOUNTS_CORRECTED', metadata: { reopened, added, companyAccounts: true } });
 return [];
}
/** Section 88: the removal someone on notice gets with their first account, as marking them as leaving would have opened it. */
async function removalOnNotice(em: EntityManager, memberId: string, alerts: NotificationsService): Promise<string[]> {
 const notice = await em.getRepository(MemberNotice).findOneBy({ memberId, cancelledAt: IsNull(), finishedAt: IsNull() });
 if (!notice || await em.getRepository(ItRemovalRequest).existsBy({ memberId, cancelledAt: IsNull() }) || !(await removalCompanyAccounts(em, memberId)).length) return [];
 const member = await em.getRepository(DispatchMember).findOneByOrFail({ id: memberId });
 // Whoever recorded the notice is its manager. Nobody was asked what happens to the email, so it is Suspend, and the page says so.
 return createRemoval(em, alerts, { setup: null, taskKeys: await removalTaskKeys(em, member.position, [], undefined), position: positionLabel(member), memberId, name: `${member.firstName} ${member.lastName}`, dueOn: notice.lastDay,
  scheduled: notice.lastDay > usDay('latest'), emailAfter: 'SUSPEND', actorId: notice.recordedBy, ...await memberPlace(em, memberId) });
}
