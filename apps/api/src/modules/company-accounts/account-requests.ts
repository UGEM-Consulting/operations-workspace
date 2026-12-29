import { queueItAlert } from '../updates/groups';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { DispatchEvent, DispatchMember, ExistingMemberRecord } from '../dispatch/dispatch.entity';
import { ItOnboardingActivity, ItOnboardingRequest, PortalNotification, itStatus, ringCentralParts, ringCentralRefusal, type EmailAction, type EmailDone, type RingCentralOff, type TaskStatus } from '../it/it.entity';
import { checkEmailChoice, FORWARDING_NOT_DELETED, lockSetupRequests, memberSetups, retireAccounts, setupAccounts } from '../it/removal';
import { emailKeepers, lockCompanyAccounts } from '../it/other-emails';
import { phoneKey } from '../onboarding/already-here';
import { onboardingLimit } from '../onboarding/rate-limit';
import { Role, UserStatus, type User } from '../users/user.entity';
import { checkEmailFree, closeCompanyAccount, refreshRemovalAccounts } from './accounts';
import { ACCOUNT_TASKS, ItAccountActivity, ItAccountRequest, ItAccountTask, type AccountRequestProfile, type AccountTaskKey } from './account-requests.entity';
import { CompanyAccount } from './company-accounts.entity';
import { nameBefore } from '../dispatch/corrections';

/** What the page shows is out of date, so it offers Reload. */
const reload = (message: string) => new ConflictException({ message, reason: 'RELOAD' });
const done = (task: Pick<ItAccountTask, 'status'>) => task.status === 'COMPLETED';
/**
 * Someone's main accounts: what IT recorded on their setups (newest first), else what a manager recorded by hand. The
 * extension comes with its number: the record's only when the record holds that same number (by its digits, however typed). `loaded` is their record when
 * the caller already read it.
 */
export async function mainAccounts(em: EntityManager, memberId: string, loaded?: ExistingMemberRecord | null) {
 const setups = await memberSetups(em, memberId), fromIt = setups.length ? setupAccounts(setups) : null;
 const record = loaded !== undefined ? loaded : await em.getRepository(ExistingMemberRecord).findOneBy({ memberId });
 const ringCentralNumber = fromIt?.ringCentralNumber ?? record?.ringCentralNumber ?? null;
 const recordExtension = record?.ringCentralNumber && phoneKey(record.ringCentralNumber) === phoneKey(ringCentralNumber) ? record.ringCentralExtension : null;
 const ringCentralExtension = !ringCentralNumber ? fromIt?.ringCentralExtension ?? record?.ringCentralExtension ?? null
  : (fromIt?.ringCentralNumber ? fromIt.ringCentralExtension : null) ?? recordExtension ?? null;
 return { companyEmail: fromIt?.companyEmail ?? record?.companyEmail ?? null, ringCentralNumber, ringCentralExtension,
  setup: setups.find(setup => setup.companyEmail || setup.assignedRingCentralPhoneNumber) ?? null, record };
}
/** The load board accounts an email still signs in to (open seats). */
export async function seatsUsing(em: Pick<EntityManager, 'query'>, email: string | null): Promise<string[]> {
 if (!email) return [];
 return (await em.query(`SELECT DISTINCT a.name FROM member_load_board_seats s JOIN load_board_accounts a ON a.id = s."accountId" WHERE s.status <> 'ENDED' AND s."signInEmail" = lower($1) ORDER BY a.name`, [email])).map((row: { name: string }) => row.name);
}
/**
 * Section 88: the one email a request asks IT to close, and why a Google button may not close it (null when it may): a seat still
 * signs in with it, someone here uses it (they keep it elsewhere on their own record too), or the record has another email now.
 * IT can still do it by hand.
 */
export async function emailToClose(em: EntityManager, request: ItAccountRequest): Promise<{ email: string | null; status: string | null; refusal: string | null }> {
 const email = request.profile.close.find(item => item.label === 'Company email')?.value ?? null;
 const status = (await em.getRepository(ItAccountTask).findOneBy({ requestId: request.id, key: 'CLOSE_EMAIL' }))?.status ?? null;
 if (!email || !status || request.completedAt || request.cancelledAt) return { email, status, refusal: null };
 const using = await seatsUsing(em, email);
 if (using.length) return { email, status, refusal: `It still signs in to ${using.join(' and ')}. Move or end that seat first.` };
 const main = (await mainAccounts(em, request.memberId)).companyEmail, accounts = await em.getRepository(CompanyAccount).findBy({ memberId: request.memberId });
 const now = request.accountId ? accounts.find(account => account.id === request.accountId)?.companyEmail : main;
 if (now?.toLowerCase() !== email.toLowerCase()) return { email, status, refusal: 'Their recorded email changed after this was asked for. Check which one to close, then do it by hand.' };
 // A move still open may have recorded it as their new main email.
 const move = request.accountId ? await em.getRepository(ItAccountRequest).findOneBy({ memberId: request.memberId, kind: 'MOVE', completedAt: IsNull(), cancelledAt: IsNull() }) : request;
 const theirs = [request.accountId ? main : null, move?.newCompanyEmail, ...accounts.filter(account => account.status !== 'CLOSED' && account.id !== request.accountId).map(account => account.companyEmail)];
 if (theirs.some(value => value?.toLowerCase() === email.toLowerCase())) return { email, status, refusal: 'They still have this email on another account of theirs. Check with the manager before closing it by hand.' };
 const keepers = (await emailKeepers(em, { memberId: request.memberId, profile: {} as never }, [email])).get(email.toLowerCase()) ?? [];
 return { email, status, refusal: keepers.length ? `${keepers.map(keeper => keeper.name).join(' and ')} still ${keepers.length > 1 ? 'use' : 'uses'} this email. Ask them first. If they don’t need it, close it by hand and record it with Update. If they do, set this task to Blocked and tell the manager.` : null };
}

/**
 * A move to another MC with new accounts (KeptForLoadBoardsMoveScreen), in the move's transaction: IT creates the email and
 * number at the new MC and closes the old ones, except an email that still signs in to a load board seat, which is kept
 * unless the manager said to close it anyway. Nothing changes on the record until IT finishes.
 */
export async function askForMoveAccounts(em: EntityManager, actorId: string, member: DispatchMember, from: { id: string; name: string } | null, to: { id: string; name: string }, closeKept: boolean, emailAction: EmailAction = 'SUSPEND') {
 if (await em.getRepository(ItAccountRequest).existsBy({ memberId: member.id, kind: 'MOVE', completedAt: IsNull(), cancelledAt: IsNull() }))
  throw new ConflictException('IT is still working on their accounts from an earlier move. Wait for it to finish, or keep the same accounts.');
 const main = await mainAccounts(em, member.id), kept = closeKept ? [] : await seatsUsing(em, main.companyEmail);
 const profile: AccountRequestProfile = { displayName: `${member.firstName} ${member.lastName}`, fromMc: from?.name ?? null, toMc: to.name, fromMcId: from?.id ?? null, toMcId: to.id, create: ['companyEmail', 'ringCentralNumber'],
  close: [...(main.ringCentralNumber ? [{ label: 'RingCentral number', value: main.ringCentralNumber }] : []), ...(main.companyEmail && !kept.length ? [{ label: 'Company email', value: main.companyEmail }] : [])],
  keep: main.companyEmail && kept.length ? [{ value: main.companyEmail, reason: `Signs in to ${kept.join(' and ')}` }] : [] };
 const keys: AccountTaskKey[] = ['NEW_EMAIL', 'NEW_NUMBER', ...(main.companyEmail && !kept.length ? ['CLOSE_EMAIL' as const] : []), ...(main.ringCentralNumber ? ['CLOSE_NUMBER' as const] : []), ...(main.companyEmail && !kept.length ? ['SHARED_PASSWORDS' as const] : [])];
 return openRequest(em, actorId, { memberId: member.id, kind: 'MOVE', accountId: null, profile, note: null, emailAfter: 'SUSPEND', forwardTo: null, emailAction: keys.includes('CLOSE_EMAIL') ? emailAction : 'SUSPEND' }, keys);
}
/**
 * Ask IT to close one account at another company (its row locked by the caller): the email, with shared passwords, and the
 * number it holds. Whoever asks gets the notice; with FORWARD the email forwards to them.
 */
export async function askToCloseAccount(em: EntityManager, actorId: string, member: DispatchMember, account: CompanyAccount, choice: { emailAfter: 'FORWARD' | 'SUSPEND'; emailAction?: EmailAction; note: string | null }, from?: string) {
 const company = (await em.query(`SELECT name FROM mcs WHERE id = $1`, [account.mcId]))[0]?.name ?? account.companyName;
 const profile: AccountRequestProfile = { displayName: `${member.firstName} ${member.lastName}`, fromMc: company, toMc: null, create: [], keep: [],
  close: [...(account.companyEmail ? [{ label: 'Company email', value: account.companyEmail }] : []), ...(account.ringCentralNumber ? [{ label: 'RingCentral number', value: account.ringCentralNumber }] : [])] };
 const forward = choice.emailAfter === 'FORWARD' && !!account.companyEmail;
 const request = await openRequest(em, actorId, { memberId: member.id, kind: 'CLOSE', accountId: account.id, profile, note: choice.note, emailAfter: forward ? 'FORWARD' : 'SUSPEND', forwardTo: forward ? actorId : null, emailAction: account.companyEmail ? choice.emailAction ?? 'SUSPEND' : 'SUSPEND' },
  [...(account.companyEmail ? ['CLOSE_EMAIL' as const, 'SHARED_PASSWORDS' as const] : []), ...(account.ringCentralNumber ? ['CLOSE_NUMBER' as const] : [])]);
 account.version += 1; await em.getRepository(CompanyAccount).save(account);
 await em.getRepository(DispatchEvent).save({ memberId: member.id, teamId: null, event: 'COMPANY_ACCOUNT_CHANGED', actorId, metadata: { accountId: account.id, fields: [], closeAsked: true, forward, ...(account.companyEmail && choice.emailAction ? { emailAction: choice.emailAction } : {}), ...(from ? { from } : {}) } });
 return request;
}
/**
 * A number was corrected while IT is asked to close that account (section 95): the request shows the corrected one, and what was
 * recorded for the earlier one no longer stands. The caller holds the person's and the account's locks.
 */
export async function correctRequestNumber(em: EntityManager, account: Pick<CompanyAccount, 'id' | 'ringCentralNumber'>, actorId: string) {
 const request = await em.getRepository(ItAccountRequest).findOne({ where: { accountId: account.id, kind: 'CLOSE', completedAt: IsNull(), cancelledAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
 const now = account.ringCentralNumber, listed = request?.profile.close.find(item => item.label === 'RingCentral number');
 if (!request || !now || !listed || phoneKey(listed.value) === phoneKey(now)) return;
 request.profile = { ...request.profile, close: request.profile.close.map(item => item === listed ? { ...item, value: now } : item) };
 request.ringCentralOff = []; request.version += 1; await em.save(request);
 const { affected } = await em.getRepository(ItAccountTask).update({ requestId: request.id, key: 'CLOSE_NUMBER', status: 'COMPLETED' }, { status: 'PENDING', updatedBy: actorId });
 await em.getRepository(ItAccountActivity).save({ requestId: request.id, actorId, event: 'NUMBER_CORRECTED', metadata: { reopened: !!affected } });
}
async function openRequest(em: EntityManager, actorId: string, input: Pick<ItAccountRequest, 'memberId' | 'kind' | 'accountId' | 'profile' | 'note' | 'emailAfter' | 'forwardTo' | 'emailAction'>, keys: AccountTaskKey[]) {
 const request = await em.getRepository(ItAccountRequest).save({ ...input, managerId: actorId });
 await em.getRepository(ItAccountTask).save(ACCOUNT_TASKS.filter(task => keys.includes(task.key)).map(task => ({ requestId: request.id, key: task.key, status: 'PENDING' as const, notes: '' })));
 await em.getRepository(ItAccountActivity).save({ requestId: request.id, actorId, event: 'ACCOUNT_REQUEST_CREATED', metadata: { kind: input.kind } });
 // The user's decision 2026-12-09: IT people and IT's group are told something is waiting (no names). Written into the
 // outboxes inside whichever transaction asks (a close, a move, a rehire); the sweepers send them.
 await queueItAlert(em, 'IT_ACCOUNT_WAITING', request.id);
 return request;
}

/**
 * IT's checklists for company accounts (section 33, approved 2026-11-13): Close an account at another company (asked by a
 * dispatch manager or administrator once no load board seat uses it), and the new accounts of a move. IT and administrators
 * work them; finishing one updates the record and sends whoever asked a portal notice. Activity holds task keys and
 * statuses, never emails or numbers.
 */
@Injectable()
export class AccountRequestsService {
 constructor(private readonly db: DataSource, private readonly config: ConfigService) {}
 private get fictionalOnly() { return !(this.config.get('NODE_ENV') === 'production' || this.config.get('DEPLOYMENT_PURPOSE') === 'production'); }
 private allowRead(user: User) { if (user.status !== UserStatus.ACTIVE || ![Role.SYSTEM_ADMIN, Role.IT_SPECIALIST, Role.GENERAL_MANAGER].includes(user.role)) throw new ForbiddenException(); }
 private allowIt(user: User) { if (user.status !== UserStatus.ACTIVE || ![Role.SYSTEM_ADMIN, Role.IT_SPECIALIST].includes(user.role)) throw new ForbiddenException(); }

 /** Close one account at another company (CloseCompanyAccountScreen). Refused while a load board seat still signs in with it. */
 async askToClose(user: User, accountId: string, dto: { version: number; emailAfter: 'FORWARD' | 'SUSPEND'; emailAction?: EmailAction; note?: string }) {
  checkEmailChoice(dto.emailAfter, dto.emailAction);
  return this.db.transaction(async em => {
   const found = await em.getRepository(CompanyAccount).findOneBy({ id: accountId });
   if (!found) throw new NotFoundException('This account no longer exists.');
   const member = await em.getRepository(DispatchMember).findOne({ where: { id: found.memberId }, lock: { mode: 'pessimistic_write' } });
   const account = await em.getRepository(CompanyAccount).findOne({ where: { id: accountId }, lock: { mode: 'pessimistic_write' } });
   if (!member || !account) throw new NotFoundException('This account no longer exists.');
   if (account.version !== dto.version) throw new ConflictException('Someone else changed this account. Reload and try again.');
   if (account.status === 'CLOSED') throw new ConflictException('This account is already closed.');
   if (await em.getRepository(ItAccountRequest).existsBy({ accountId, completedAt: IsNull(), cancelledAt: IsNull() })) throw new ConflictException('IT has already been asked to close this account.');
   const using = await seatsUsing(em, account.companyEmail);
   if (using.length) throw new ConflictException(`It still signs in to ${using.join(' and ')}. Move or end that seat first.`);
   const request = await askToCloseAccount(em, user.id, member, account, { emailAfter: dto.emailAfter, emailAction: dto.emailAction, note: dto.note?.trim() || null });
   return { id: request.id };
  });
 }

 async detail(user: User, id: string) {
  this.allowRead(user);
  return this.view(this.db.manager, id);
 }
 private async view(em: EntityManager, id: string) {
  const request = await em.getRepository(ItAccountRequest).findOneBy({ id });
  if (!request) throw new NotFoundException();
  const tasks = await em.getRepository(ItAccountTask).findBy({ requestId: id });
  const activity = await em.getRepository(ItAccountActivity).find({ where: { requestId: id }, order: { createdAt: 'ASC' } });
  const [names] = await em.query(`SELECT (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = $1) AS manager, (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = $2) AS "forwardTo"`, [request.managerId, request.forwardTo]);
  // A new name given with this move (section 45): the name before, from the name change made in the same transaction as the request
  // (compared in SQL, since a JavaScript date drops the microseconds).
  const [former]: { changes: { field: string; from: string | null }[] }[] = await em.query(`SELECT c.changes FROM member_detail_corrections c JOIN it_account_requests r ON r.id = $1 AND r."memberId" = c."memberId" AND r."createdAt" = c."createdAt" WHERE c.kind = 'NEW_NAME' LIMIT 1`, [request.id]);
  return { request: { ...request, status: itStatus(request, tasks), managerName: names.manager as string | null, forwardToName: names.forwardTo as string | null, formerName: former ? nameBefore(former.changes) : null },
   tasks: ACCOUNT_TASKS.flatMap(template => { const task = tasks.find(item => item.key === template.key); return task ? [{ ...task, label: template.label, description: template.description, optional: false }] : []; }), activity };
 }

 /** A move's new accounts as IT records them; completing a New task needs its value. */
 async contact(user: User, id: string, dto: { version: number; companyEmail?: string; ringCentralNumber?: string; ringCentralExtension?: string }) {
  this.allowIt(user); await onboardingLimit(this.db, 'it-contact:' + user.id, 60, 60);
  if (dto.companyEmail && this.fictionalOnly && !dto.companyEmail.endsWith('@example.test')) throw new BadRequestException('Outside production, emails must be fictional example.test addresses.');
  return this.db.transaction(async em => {
   const request = await this.locked(em, id, dto.version);
   if (request.kind !== 'MOVE') throw new BadRequestException('Only a move records new accounts.');
   if (dto.companyEmail) await checkEmailFree(em, dto.companyEmail, request.memberId);
   for (const [field, value] of [['newCompanyEmail', dto.companyEmail], ['newRingCentralNumber', dto.ringCentralNumber], ['newRingCentralExtension', dto.ringCentralExtension]] as const) if (value !== undefined) request[field] = value || null;
   for (const [key, value] of [['NEW_EMAIL', request.newCompanyEmail], ['NEW_NUMBER', request.newRingCentralNumber]] as const)
    if (!value && (await em.getRepository(ItAccountTask).findOneBy({ requestId: id, key }))?.status === 'COMPLETED') throw new BadRequestException('A completed task needs its account recorded.');
   request.version += 1; await em.save(request);
   await em.getRepository(ItAccountActivity).save({ requestId: id, actorId: user.id, event: 'ACCOUNTS_RECORDED', metadata: { email: !!request.newCompanyEmail, number: !!request.newRingCentralNumber } });
   return this.view(em, id);
  });
 }

 async task(user: User, id: string, key: string, dto: { version: number; status: TaskStatus; notes?: string; emailDone?: EmailDone; ringCentralOff?: RingCentralOff[] }) {
  this.allowIt(user); await onboardingLimit(this.db, 'it-task:' + user.id, 120, 60);
  if (!ACCOUNT_TASKS.some(task => task.key === key)) throw new NotFoundException();
  if (dto.status === 'NOT_NEEDED') throw new BadRequestException('Each of these tasks is needed.');
  if (dto.emailDone && key !== 'CLOSE_EMAIL') throw new BadRequestException('Only closing the email records what was done with it.');
  if (dto.ringCentralOff && key !== 'CLOSE_NUMBER') throw new BadRequestException('Only closing the number records what was turned off.');
  return this.db.transaction(async em => {
   // The order every writer takes (section 88): their setups for a move, the person, their company accounts, then the request.
   const found = await em.getRepository(ItAccountRequest).findOneBy({ id });
   if (!found) throw new NotFoundException();
   if (found.kind === 'MOVE') await lockSetupRequests(em, found.memberId);
   await em.getRepository(DispatchMember).findOne({ where: { id: found.memberId }, lock: { mode: 'pessimistic_write' } });
   await lockCompanyAccounts(em, found.memberId);
   const request = await this.locked(em, id, dto.version);
   const task = await em.getRepository(ItAccountTask).findOneBy({ requestId: id, key: key as AccountTaskKey });
   if (!task) throw new NotFoundException();
   const notes = dto.notes ?? task.notes;
   if (dto.status === 'BLOCKED' && !notes.trim()) throw new BadRequestException('Provide a reason for a blocked task.');
   if (dto.status === 'COMPLETED' && key === 'NEW_EMAIL' && !request.newCompanyEmail) throw new BadRequestException('Record the new company email first.');
   if (dto.status === 'COMPLETED' && key === 'NEW_NUMBER' && !request.newRingCentralNumber) throw new BadRequestException('Record the new RingCentral number first.');
   // What's saved too, so one recorded Deleted earlier can't be finished by a page that doesn't send it.
   if (key === 'CLOSE_EMAIL' && (dto.emailDone ?? request.emailDone) === 'DELETED' && request.emailAfter === 'FORWARD') throw new BadRequestException(FORWARDING_NOT_DELETED);
   if (dto.emailDone) request.emailDone = dto.emailDone;
   if (dto.status === 'COMPLETED' && key === 'CLOSE_EMAIL' && !request.emailDone) throw new BadRequestException('Choose what you did with the email first.');
   if (key === 'CLOSE_NUMBER') {
    // Section 95: the four parts, as a removal's RingCentral step. A page from before it sends none, so it is told to reload.
    const parts = dto.ringCentralOff ? ringCentralParts(dto.ringCentralOff) : request.ringCentralOff, refusal = ringCentralRefusal({ was: task.status, now: dto.status }, request.ringCentralOff, parts);
    if (refusal) throw new BadRequestException(dto.ringCentralOff ? refusal : 'Reload the page, then tick each one turned off.');
    request.ringCentralOff = parts;
   }
   const previous = task.status; Object.assign(task, { status: dto.status, notes, updatedBy: user.id }); await em.save(task);
   await em.getRepository(ItAccountActivity).save({ requestId: id, actorId: user.id, event: 'TASK_UPDATED', metadata: { key, previousStatus: previous, newStatus: dto.status, ...(dto.emailDone ? { emailDone: dto.emailDone } : {}), ...(dto.ringCentralOff ? { ringCentralOff: request.ringCentralOff.join(',') } : {}) } });
   const tasks = await em.getRepository(ItAccountTask).findBy({ requestId: id });
   if (tasks.every(done)) await this.finish(em, user, request);
   request.version += 1; await em.save(request);
   return this.view(em, id);
  });
 }

 private async locked(em: EntityManager, id: string, version: number) {
  const request = await em.getRepository(ItAccountRequest).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
  if (!request) throw new NotFoundException();
  if (request.completedAt) throw reload('This request is finished and cannot be changed.');
  if (request.cancelledAt) throw reload('This request was cancelled.');
  if (request.version !== version) throw reload('This request changed. Reload before saving.');
  return request;
 }

 /**
  * The last task done: a closed account becomes Closed; a move's old accounts become an account at the MC they left (Closed,
  * or Kept for load boards for an email a seat still uses) and the new ones their main accounts. Whoever asked is told.
  */
 private async finish(em: EntityManager, user: User, request: ItAccountRequest) {
  request.completedAt = new Date();
  if (request.kind === 'CLOSE') {
   // task() holds the person's and their accounts' locks.
   const account = await em.getRepository(CompanyAccount).findOneBy({ id: request.accountId! });
   if (account && account.status !== 'CLOSED') await closeCompanyAccount(em, user.id, account);
  } else await this.moveAccounts(em, user, request);
  await refreshRemovalAccounts(em, request.memberId, user.id);
  await em.getRepository(PortalNotification).save({ recipientId: request.managerId, requestId: null, removalId: null, leaveRequestId: null, accountRequestId: request.id, kind: 'IT_ACCOUNT_COMPLETED' });
  await em.getRepository(ItAccountActivity).save({ requestId: request.id, actorId: user.id, event: 'IT_ACCOUNT_COMPLETED', metadata: {} });
 }
 private async moveAccounts(em: EntityManager, user: User, request: ItAccountRequest) {
  // Locked by task() already, before the person.
  const setups = await lockSetupRequests(em, request.memberId);
  const member = await em.getRepository(DispatchMember).findOne({ where: { id: request.memberId }, lock: { mode: 'pessimistic_write' } });
  if (!member) return;
  const main = await mainAccounts(em, member.id), keptEmail = request.profile.keep[0]?.value ?? null;
  const from = request.profile.fromMcId ? { id: request.profile.fromMcId } : null;
  // Their old accounts stay on record at the MC they left. Only what IT closed on this checklist is recorded as Closed: an email or
  // number recorded after the move was asked for was never on it, so it stays open there and IT is asked to close it now.
  const tasks = await em.getRepository(ItAccountTask).findBy({ requestId: request.id });
  // The same email or number however it was typed: numbers by their digits (phoneKey), emails ignoring capitals.
  const same = (key: AccountTaskKey, a: string, b: string) => key === 'CLOSE_NUMBER' ? phoneKey(a) === phoneKey(b) : a.trim().toLowerCase() === b.trim().toLowerCase();
  const asked = (value: string | null, key: AccountTaskKey) => !!value && request.profile.close.some(item => same(key, item.value, value)) && tasks.some(task => task.key === key && done(task));
  const emailClosed = asked(main.companyEmail, 'CLOSE_EMAIL'), numberClosed = asked(main.ringCentralNumber, 'CLOSE_NUMBER');
  const emailKept = !emailClosed && !!keptEmail && keptEmail === main.companyEmail;
  const place = { memberId: member.id, mcId: from?.id ?? null, companyName: from ? null : request.profile.fromMc ?? 'Earlier company', nameUsed: null, createdBy: user.id, sourceName: null };
  const record = async (fields: Pick<CompanyAccount, 'companyEmail' | 'ringCentralNumber' | 'ringCentralExtension' | 'status'>) => {
   const closed = fields.status === 'CLOSED';
   const account = await em.getRepository(CompanyAccount).save({ ...place, ...fields, closedAt: closed ? new Date() : null, closedBy: closed ? user.id : null });
   await em.getRepository(DispatchEvent).save({ memberId: member.id, teamId: null, event: 'COMPANY_ACCOUNT_ADDED', actorId: user.id, metadata: { accountId: account.id, status: fields.status, fields: [], from: 'move' } });
   return account;
  };
  // One row per state, so the record never shows a closed number as open beside a kept email (as a rehire keeps them):
  // what IT closed, the email kept for load boards, and anything IT wasn't asked to close.
  if (emailKept) await record({ companyEmail: main.companyEmail, ringCentralNumber: null, ringCentralExtension: null, status: 'KEPT_FOR_LOAD_BOARDS' });
  const closedEmail = emailClosed ? main.companyEmail : null, closedNumber = numberClosed ? main.ringCentralNumber : null;
  if (closedEmail || closedNumber) await record({ companyEmail: closedEmail, ringCentralNumber: closedNumber, ringCentralExtension: closedNumber ? main.ringCentralExtension : null, status: 'CLOSED' });
  let openEmail = main.companyEmail && !emailClosed && !emailKept ? main.companyEmail : null;
  const openNumber = main.ringCentralNumber && !numberClosed ? main.ringCentralNumber : null;
  // An email an open load board seat signs in with is never closed (as Close refuses it): kept for the seat, on its own row.
  if (openEmail && (await seatsUsing(em, openEmail)).length) { await record({ companyEmail: openEmail, ringCentralNumber: null, ringCentralExtension: null, status: 'KEPT_FOR_LOAD_BOARDS' }); openEmail = null; }
  if (openEmail || openNumber) {
   const account = await record({ companyEmail: openEmail, ringCentralNumber: openNumber, ringCentralExtension: openNumber ? main.ringCentralExtension : null, status: 'ACTIVE' });
   // Asked for by whoever asked for the move, so the notice goes to them; the email is handled as they chose for the move.
   await askToCloseAccount(em, request.managerId, member, account, { emailAfter: 'SUSPEND', emailAction: request.emailAction, note: null }, 'move');
  }
  // They're that account's now: a copy on the manager's record or another setup of theirs is retired, as a rehire does, so nothing
  // reads it as theirs any more (the Accounts register, who owns an email or number, their next removal). A different value stays.
  await retireAccounts(em, member.id, setups.map(setup => setup.id), { email: main.companyEmail, number: main.ringCentralNumber });
  // The new ones become their main accounts, where their main accounts are kept: IT's newest setup, else the manager's record.
  const values = { companyEmail: request.newCompanyEmail, ringCentralNumber: request.newRingCentralNumber, ringCentralExtension: request.newRingCentralExtension };
  if (main.setup) {
   const setup = await em.getRepository(ItOnboardingRequest).findOne({ where: { id: main.setup.id }, lock: { mode: 'pessimistic_write' } });
   if (setup) { Object.assign(setup, { companyEmail: values.companyEmail, assignedRingCentralPhoneNumber: values.ringCentralNumber, ringCentralExtension: values.ringCentralExtension, version: setup.version + 1 }); await em.save(setup);
    await em.getRepository(ItOnboardingActivity).save({ requestId: setup.id, actorId: user.id, event: 'ACCOUNTS_MOVED', metadata: { accountRequest: request.id } }); }
  } else if (main.record) { Object.assign(main.record, values); await em.save(main.record); }
  // Nowhere to keep main accounts (no setup with accounts and no record): they're kept as their account at the new MC.
  else if (values.companyEmail || values.ringCentralNumber) {
   const to = request.profile.toMcId ? { id: request.profile.toMcId } : null;
   await em.getRepository(CompanyAccount).save({ memberId: member.id, mcId: to?.id ?? null, companyName: to ? null : request.profile.toMc ?? 'New company', nameUsed: null, ...values, status: 'ACTIVE', createdBy: user.id, sourceName: null });
  }
  member.version += 1; await em.save(member);
 }
 /** Open requests of someone, for their page. */
 open(memberId: string) {
  return this.db.getRepository(ItAccountRequest).find({ where: { memberId, completedAt: IsNull(), cancelledAt: IsNull() }, select: ['id', 'kind', 'accountId', 'createdAt'] });
 }
}
