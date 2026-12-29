import { BadRequestException, ConflictException } from '@nestjs/common';
import { EntityManager, Not } from 'typeorm';
import { NotificationsService } from '../updates/notifications.service';
import { In, IsNull } from 'typeorm';
import { removalSeats } from '../load-boards/seats';
import { removalCompanyAccounts } from '../company-accounts/accounts';
import { accountOwners, handedOverMain, removalSharing } from '../dispatch/shared-accounts';
import { ExistingMemberRecord } from '../dispatch/dispatch.entity';
import { phoneKey, phoneSqlOf } from '../onboarding/already-here';
import { ItOnboardingActivity, ItOnboardingRequest, ItOnboardingTask, ItRemovalActivity, ItRemovalRequest, ItRemovalTask, REMOVAL_CHECKLIST, type EmailAction } from './it.entity';

/** What IT is told when it records Deleted for an email the manager asked to forward. */
export const FORWARDING_NOT_DELETED = 'The manager asked for its email to be forwarded, and a deleted account can’t forward. Record Archived or Suspended, or ask the manager to change the choice.';
/** A deleted Google account can't forward new email (section 40), so the manager's choice never asks for both. */
export function checkEmailChoice(emailAfter: 'FORWARD' | 'SUSPEND' | undefined, emailAction: EmailAction | undefined) {
 if (emailAction === 'DELETE' && emailAfter === 'FORWARD') throw new BadRequestException('A deleted account can’t forward new email. Choose Archive or Suspend to forward it.');
}
/** Every setup of a dispatcher record: a new dispatcher's (by their application) and a support's (by the member), as two indexed lookups. */
const MEMBER_SETUP_IDS = `SELECT x.id FROM it_onboarding_requests x WHERE x."memberId" = :memberId
 UNION SELECT x.id FROM it_onboarding_requests x JOIN dispatch_members d ON d."applicationId" = x."applicationId" WHERE d.id = :memberId`;

/**
 * Locks every IT setup request of a dispatcher record (none cancelled), newest first: a new dispatcher's setup from their
 * application, and the setups a manager asked for while they were a support or updater (section 32). Called before the
 * member row is locked, the order IT completion uses (request, then the member it activates), so leaving can't deadlock.
 * Leaving and promotion both take it, and call sameSetups once the member is locked.
 */
export async function lockSetupRequests(em: EntityManager, memberId: string) {
 return em.getRepository(ItOnboardingRequest).createQueryBuilder('r').setLock('pessimistic_write')
  .where(`r."cancelledAt" IS NULL AND r.id IN (${MEMBER_SETUP_IDS})`, { memberId }).orderBy('r.createdAt', 'DESC').getMany();
}
/**
 * Called once the member row is locked. A setup asked for after lockSetupRequests read the list (its writer held the member
 * lock and committed while this waited) would otherwise be missed and stay open with nothing to remove it. Nothing can add
 * one now, so this re-reads without locking (locking after the member could deadlock with IT) and asks for a reload.
 */
export async function sameSetups(em: EntityManager, memberId: string, locked: Pick<ItOnboardingRequest, 'id'>[]) {
 const now = await em.getRepository(ItOnboardingRequest).createQueryBuilder('r').select('r.id')
  .where(`r."cancelledAt" IS NULL AND r.id IN (${MEMBER_SETUP_IDS})`, { memberId }).getMany();
 if (now.some(row => !locked.some(item => item.id === row.id))) throw new ConflictException('Someone just asked IT to set something up for them. Reload and try again.');
}
/**
 * An old company email or RingCentral number stops being theirs: it moves to the retired columns of these setups (locked by the
 * caller) and of the manager's record, so nothing reads it as theirs any more: the page, a team lead sign-in, who owns an email or
 * number, their next removal, the Accounts register. Nothing is deleted. A rehire that doesn't restore them retires whatever is
 * there (true); a finished move only the values IT was asked about (a string), so a different one stays.
 */
export async function retireAccounts(em: EntityManager, memberId: string, setupIds: string[], retire: { email?: string | boolean | null; number?: string | boolean | null }) {
 const setups = 'version = version + 1, "updatedAt" = now()', which = (table: string) => table === 'it_onboarding_requests' ? 'id = ANY($1)' : '"memberId" = $1';
 const tables = [['it_onboarding_requests', 'assignedRingCentralPhoneNumber', setupIds], ['existing_member_records', 'ringCentralNumber', memberId]] as const;
 for (const [table, number, target] of tables) {
  const more = table === 'it_onboarding_requests' ? `, ${setups}` : '';
  if (retire.email) await em.query(`UPDATE ${table} SET "retiredCompanyEmail" = "companyEmail", "companyEmail" = NULL, "accountsRetiredAt" = now()${more}
   WHERE ${which(table)} AND ${retire.email === true ? '"companyEmail" IS NOT NULL' : 'lower(trim("companyEmail")) = lower(trim($2::text))'}`, [target, ...(retire.email === true ? [] : [retire.email])]);
  // A dispatcher setup finished before company emails were recorded has none, and its check (NOT VALID, but applied to every
  // update) wants one, current or retired: an empty retired email says none was ever recorded. No reader shows or matches it.
  const none = table === 'it_onboarding_requests' ? `, "retiredCompanyEmail" = CASE WHEN purpose = 'DISPATCHER' AND "completedAt" IS NOT NULL AND "companyEmail" IS NULL THEN coalesce("retiredCompanyEmail", '') ELSE "retiredCompanyEmail" END` : '';
  if (retire.number) await em.query(`UPDATE ${table} SET "retiredRingCentralNumber" = coalesce("${number}", "retiredRingCentralNumber"), "${number}" = NULL,
   "retiredRingCentralExtension" = coalesce("ringCentralExtension", "retiredRingCentralExtension"), "ringCentralExtension" = NULL, "accountsRetiredAt" = now()${none}${more}
   WHERE ${which(table)} AND ${retire.number === true ? `("${number}" IS NOT NULL OR "ringCentralExtension" IS NOT NULL)` : `${phoneSqlOf(`"${number}"`)} = ${phoneSqlOf('$2::text')}`}`, [target, ...(retire.number === true ? [] : [retire.number])]);
 }
}
/** The same setups without a lock, plus the one a removal names (cancelled when they left), newest first. */
export async function memberSetups(em: EntityManager, memberId: string, include: string | null = null) {
 return em.getRepository(ItOnboardingRequest).createQueryBuilder('r')
  .where(`(r."cancelledAt" IS NULL OR r.id = :include) AND r.id IN (${MEMBER_SETUP_IDS})`, { memberId, include: include ?? '00000000-0000-0000-0000-000000000000' })
  .orderBy('r.createdAt', 'DESC').getMany();
}
/**
 * The accounts IT set up across those requests: for each, the newest one recorded. The extension comes from a setup with that
 * same number, never another line's. The dispatcher page and IT's removal both use this.
 */
export function setupAccounts(setups: Pick<ItOnboardingRequest, 'companyEmail' | 'assignedRingCentralPhoneNumber' | 'ringCentralExtension' | 'datEmail' | 'truckstopEmail'>[]) {
 const first = <K extends 'companyEmail' | 'assignedRingCentralPhoneNumber' | 'ringCentralExtension' | 'datEmail' | 'truckstopEmail'>(key: K) => setups.find(setup => setup[key])?.[key] ?? null;
 const ringCentralNumber = first('assignedRingCentralPhoneNumber');
 const ringCentralExtension = ringCentralNumber ? setups.find(setup => phoneKey(setup.assignedRingCentralPhoneNumber) === phoneKey(ringCentralNumber) && setup.ringCentralExtension)?.ringCentralExtension ?? null : first('ringCentralExtension');
 return { companyEmail: first('companyEmail'), ringCentralNumber, ringCentralExtension, datEmail: first('datEmail'), truckstopEmail: first('truckstopEmail') };
}

/**
 * The removal checklist for someone leaving. A dispatcher's is the full list. A support's lists only what they had: the
 * company email and RingCentral number recorded or asked for, business software if a sign-in was recorded or IT set it up,
 * equipment if IT set it up, and always the Dispatch group and shared passwords, as before section 32.
 */
export async function removalTaskKeys(em: EntityManager, position: 'DISPATCHER' | 'SUPPORT', setups: Pick<ItOnboardingRequest, 'id'>[], accounts: { companyEmail: string | null; ringCentralNumber: string | null; datEmail?: string | null; truckstopEmail?: string | null } | undefined) {
 if (position !== 'SUPPORT') return REMOVAL_CHECKLIST.map(task => task.key);
 const asked: string[] = setups.length ? (await em.query(`SELECT DISTINCT key FROM it_onboarding_tasks WHERE "requestId" = ANY($1)`, [setups.map(setup => setup.id)])).map((row: { key: string }) => row.key) : [];
 const keys = new Set(['DISPATCH_GROUP', 'SHARED_PASSWORDS']);
 if (accounts?.companyEmail || asked.includes('GOOGLE_WORKSPACE')) keys.add('GOOGLE_WORKSPACE');
 if (accounts?.ringCentralNumber || asked.includes('RINGCENTRAL')) keys.add('RINGCENTRAL');
 if (accounts?.datEmail || accounts?.truckstopEmail || asked.includes('BUSINESS_SOFTWARE')) keys.add('BUSINESS_SOFTWARE');
 if (asked.includes('EQUIPMENT')) keys.add('EQUIPMENT');
 return REMOVAL_CHECKLIST.filter(task => keys.has(task.key)).map(task => task.key);
}

/**
 * A promoted support's IT setups (section 32), in the promotion transaction: what IT recorded fills the new dispatcher
 * setup, a task IT completed there shows as done (an account task only with its account recorded), and an open setup is
 * cancelled, so IT works one checklist and never makes a second mailbox. Anything their setups didn't give comes from what
 * a manager recorded by hand (the rule mainAccounts follows), as a prefilled value only: IT still confirms it, so no task is
 * marked done from the record. The caller locked the setups (lockSetupRequests) before the member row, the order leaving
 * uses, and checked sameSetups, so this takes no new locks.
 */
export async function carrySupportSetups(em: EntityManager, request: ItOnboardingRequest, memberId: string, actorId: string) {
 const setups = await em.getRepository(ItOnboardingRequest).find({ where: { memberId, purpose: Not('DISPATCHER'), cancelledAt: IsNull() }, order: { createdAt: 'DESC' } });
 const record = await em.getRepository(ExistingMemberRecord).findOneBy({ memberId });
 if (!setups.length && !record) return;
 const accounts = setupAccounts(setups), filled = await withRecord(em, memberId, accounts, record);
 Object.assign(request, { companyEmail: filled.companyEmail, assignedRingCentralPhoneNumber: filled.ringCentralNumber, ringCentralExtension: filled.ringCentralExtension, datEmail: filled.datEmail, truckstopEmail: filled.truckstopEmail });
 await em.getRepository(ItOnboardingRequest).save(request);
 // Only the record: nothing IT did to carry over or cancel.
 if (!setups.length) return;
 const done: string[] = (await em.query(`SELECT DISTINCT key FROM it_onboarding_tasks WHERE "requestId" = ANY($1) AND status = 'COMPLETED'`, [setups.map(setup => setup.id)])).map((row: { key: string }) => row.key)
  .filter((key: string) => (key !== 'GOOGLE_WORKSPACE' || !!accounts.companyEmail) && (key !== 'RINGCENTRAL' || !!accounts.ringCentralNumber));
 if (done.length) await em.getRepository(ItOnboardingTask).update({ requestId: request.id, key: In(done) }, { status: 'COMPLETED', updatedBy: actorId });
 await em.getRepository(ItOnboardingActivity).save({ requestId: request.id, actorId, event: 'SUPPORT_SETUP_CARRIED', metadata: { tasks: done.join(',') } });
 for (const setup of setups.filter(item => !item.completedAt)) {
  setup.cancelledAt = new Date(); setup.version += 1; await em.getRepository(ItOnboardingRequest).save(setup);
  await em.getRepository(ItOnboardingActivity).save({ requestId: setup.id, actorId, event: 'CANCELLED_BY_PROMOTION', metadata: {} });
 }
}

/**
 * What IT recorded, with the manager's record filling the gaps (as mainAccounts reads them). The record's extension comes
 * only with its own number (by digits). A company email or number someone else here owns (two records may hold one from
 * before sharing was recorded) stays behind, and so does that number's extension; one retired at a rehire is already off the record.
 */
async function withRecord(em: EntityManager, memberId: string, fromIt: ReturnType<typeof setupAccounts>, record: ExistingMemberRecord | null) {
 if (!record) return fromIt;
 const theirs = async (kind: 'EMAIL' | 'RINGCENTRAL', value: string | null) => value && !(await accountOwners(em, kind, value, memberId)).length ? value : null;
 const recordNumber = await theirs('RINGCENTRAL', record.ringCentralNumber), recordExtension = record.ringCentralNumber && !recordNumber ? null : record.ringCentralExtension;
 const ringCentralNumber = fromIt.ringCentralNumber ?? recordNumber;
 const ringCentralExtension = !ringCentralNumber ? fromIt.ringCentralExtension ?? recordExtension ?? null
  : (fromIt.ringCentralNumber ? fromIt.ringCentralExtension : null) ?? (recordNumber && phoneKey(recordNumber) === phoneKey(ringCentralNumber) ? recordExtension : null) ?? null;
 return { companyEmail: fromIt.companyEmail ?? await theirs('EMAIL', record.companyEmail), ringCentralNumber, ringCentralExtension,
  datEmail: fromIt.datEmail ?? record.datEmail ?? null, truckstopEmail: fromIt.truckstopEmail ?? record.truckstopEmail ?? null };
}

/**
 * In the transaction that records a dispatcher's last day (designed and approved 2026-11-02): opens the IT removal
 * checklist, the reverse of setup, due by the end of their last day, and queues an alert for IT: "access to remove" when the
 * day has come, "removal scheduled" for a future day (the last-day job alerts again then). An unfinished setup request is
 * cancelled so it leaves the queue; notice for a future day needs finished setup. The person leaving is never messaged.
 * Returns the alert ids to send after commit.
 */
export async function createRemoval(em: EntityManager, alerts: NotificationsService, input: {
 setup: ItOnboardingRequest | null; taskKeys?: string[]; accounts?: { companyEmail: string | null; ringCentralNumber: string | null; ringCentralExtension?: string | null; datEmail?: string | null; truckstopEmail?: string | null }; position: string; memberId: string; name: string; dueOn: string; scheduled: boolean; emailAfter: 'FORWARD' | 'SUSPEND'; emailAction?: EmailAction; actorId: string;
 mcName: string | null; teamName: string | null; suspendedOnLeave?: boolean; handOverToId?: string | null;
}) {
 const { setup } = input;
 // Their load board seats (section 33): IT ends each one only they use (section 84); a shared one stays for the others.
 const seats = await removalSeats(em, input.memberId);
 // Their accounts at other companies (section 33): every one that isn't closed, with a support's checklist gaining its steps.
 const companyAccounts = await removalCompanyAccounts(em, input.memberId);
 // Shared emails and numbers (section 35): what they use of someone else's, what others use of theirs, and who gets them.
 const shared = await removalSharing(em, input.memberId, input.handOverToId ?? null), sharedKinds = new Set([...shared.uses, ...shared.usedBy].map(item => item.kind));
 const needed = [...(seats.length ? ['BUSINESS_SOFTWARE'] : []), ...(companyAccounts.some(account => account.companyEmail) || sharedKinds.has('EMAIL') ? ['GOOGLE_WORKSPACE'] : []), ...(companyAccounts.some(account => account.ringCentralNumber) || sharedKinds.has('RINGCENTRAL') ? ['RINGCENTRAL'] : [])];
 const taskKeys = input.taskKeys && [...new Set([...input.taskKeys, ...needed])];
 // Someone recorded by hand has no setup request: IT works from the accounts their manager recorded.
 // With none of their own, one handed over to them earlier is theirs to close.
 const handed = (kind: 'EMAIL' | 'RINGCENTRAL') => handedOverMain({ shared, companyAccounts }, kind);
 const companyEmail = setup?.companyEmail ?? input.accounts?.companyEmail ?? handed('EMAIL'), ringCentralNumber = setup?.assignedRingCentralPhoneNumber ?? input.accounts?.ringCentralNumber ?? handed('RINGCENTRAL');
 if (setup && !setup.completedAt) { setup.cancelledAt = new Date(); setup.version += 1; await em.save(setup); }
 // An unfinished request about their company accounts (section 33) ends: the removal lists what to close now.
 await em.query(`UPDATE it_account_requests SET "cancelledAt" = now(), version = version + 1, "updatedAt" = now() WHERE "memberId" = $1 AND "completedAt" IS NULL AND "cancelledAt" IS NULL`, [input.memberId]);
 // Forwarding needs a mailbox: without a company email there is nothing to forward.
 const forward = input.emailAfter === 'FORWARD' && !!companyEmail;
 const anyEmail = !!companyEmail || companyAccounts.some(account => account.companyEmail);
 const removal = await em.getRepository(ItRemovalRequest).save({
  memberId: input.memberId, setupRequestId: setup?.id ?? null, managerId: input.actorId, createdBy: input.actorId,
  profile: { displayName: setup?.profile.proposedDisplayName ?? input.name, position: input.position, companyEmail, ringCentralNumber, noSetupRecord: !setup,
   ringCentralExtension: setup?.ringCentralExtension ?? input.accounts?.ringCentralExtension ?? null, datEmail: setup?.datEmail ?? input.accounts?.datEmail ?? null, truckstopEmail: setup?.truckstopEmail ?? input.accounts?.truckstopEmail ?? null,
   seats, companyAccounts, ...(shared.uses.length || shared.usedBy.length ? { shared } : {}), mcName: input.mcName, teamName: input.teamName, setUpAt: setup?.completedAt?.toISOString() ?? null, ...(input.suspendedOnLeave ? { suspendedOnLeave: true } : {}) },
  emailAfter: forward ? 'FORWARD' : 'SUSPEND', forwardTo: forward ? input.actorId : null,
  // What happens to the email after the last day (section 40); an older page sends nothing, which suspends as before.
  // Section 88: the one choice covers their emails at other companies too, also with no main email.
  emailAction: anyEmail ? input.emailAction ?? 'SUSPEND' : 'SUSPEND', emailDone: null, ringCentralOff: [],
  dueOn: input.dueOn, numberOutcome: null, version: 0, completedAt: null, dueAlertedAt: input.scheduled ? null : new Date() });
 await em.getRepository(ItRemovalTask).save(REMOVAL_CHECKLIST.filter(task => !taskKeys || taskKeys.includes(task.key)).map(task => ({ requestId: removal.id, key: task.key, status: 'PENDING' as const, notes: '' })));
 await em.getRepository(ItRemovalActivity).save({ requestId: removal.id, actorId: input.actorId, event: 'REMOVAL_REQUEST_CREATED', metadata: { setupCancelled: !!setup && !setup.completedAt, noSetupRecord: !setup, emailAsked: anyEmail && !!input.emailAction } });
 return input.scheduled ? alerts.queueItRemoval(em, removal, 'IT_REMOVAL_SCHEDULED') : alerts.queueItRemoval(em, removal, 'IT_REMOVAL_WAITING');
}
