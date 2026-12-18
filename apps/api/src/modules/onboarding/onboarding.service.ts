import { digest, generateVerificationCode } from './verification-code';
import { LATIN_NAME } from '../documents/documents.dto';
import { supportedDispatcher, supportedTeam } from '../dispatch/create-member';
import { NO_MC } from '../dispatch/dispatch.entity';
import { responsibleManager } from './hand-over';
export { digest } from './verification-code';
import { EmailService } from '../email/email.service';
import { askedAs, requiredApplicantFields } from './application-requirements';
import { applicantEmploymentOptions, settleApplicantEmployment } from './applicant-employment';
import { accessEndedKey, activeAttempts, clientBucket, countAttempt, onboardingLimit, sendsKey } from './rate-limit';
import { requireTransition } from './transitions';
import { alreadyHere, refuseSecondApplication } from './already-here';
import { atTheCode, expectedEmailCheck, peopleWithEmail, phoneAtSubmit, phoneHashOf, phoneState, recordEmailStops, stateSql, stopsOf } from './here-now';
import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { webOrigins } from '../../config/environment';
import { Request } from 'express';
// Standalone ts-node commands must load our express-session type augmentation too.
import type {} from '../auth/session';
import { Between, DataSource, EntityManager, IsNull } from 'typeorm';
import { addDays, DAY_RANGE, easternStart } from '../reports/period';
import { User, Role, everyRecord } from '../users/user.entity';
import { canAccessAssignedApplication } from '../auth/policy';
import { ApplicationReview, ApplicationSubmission, CORRECTION_FIELDS, DOCUMENT_ITEMS, UNDECIDED_STATUSES, ApplicationFields, ApplicantChallenge, ApplicationActivity, DispatcherApplication, Invitation, type RequestableItem } from './entities';
import { StorageService } from '../storage/storage.service';
import { NotificationsService } from '../updates/notifications.service';
import { applicantDocuments, currentDocuments, documentStatus } from '../documents/requirements';
type ApplicantDocuments = Awaited<ReturnType<typeof applicantDocuments>>;
import { BeginVerificationDto, CreateInvitationDto, DraftDto, SubmitDto, VerifyApplicantDto } from './dto';
import { queueOnboarding } from '../updates/onboarding-group';
export function invitationStatus(invitation: Invitation): string {
 if (invitation.completedAt) return 'COMPLETED';
 if (invitation.revokedAt) return 'REVOKED';
 if (invitation.expiresAt.getTime() <= Date.now()) return 'EXPIRED';
 return invitation.openedAt ? 'OPENED' : 'PENDING';
}
/**
 * Verification requests per window: global per minute (circuit breaker only), per address/target per 15 minutes. There is
 * deliberately no per-link cap shared by everyone: whoever holds a forwarded link could then block the real applicant.
 * Sends from the company mailbox are bounded separately (SEND_LIMITS).
 */
export const BEGIN_LIMITS = { global: 1000, ip: 20, emailIp: 5, targetIp: 10 } as const;
export const VERIFY_LIMITS = { global: 1000, ip: 30 } as const;
/** Actual code emails: per recipient per day, distinct recipients per open invitation per day, and the daily total. */
export const SEND_LIMITS = { perAddressDaily: 10, addressesPerOpenInvitation: 3, dailyBudget: 400 } as const;
@Injectable()
export class OnboardingService {
 private readonly logger = new Logger('ApplicantVerification');
 constructor(private readonly db: DataSource, private readonly config: ConfigService, private readonly email: EmailService, private readonly storage: StorageService,
  private readonly notifications: NotificationsService) {}
 private limit(key: string, max = 10, seconds = 900) { return onboardingLimit(this.db,key,max,seconds); }
 private get production() { return this.config.get('NODE_ENV') === 'production' || this.config.get('DEPLOYMENT_PURPOSE') === 'production'; }
 // Development and tests use fictional example.test identities only; production accepts real addresses.
 private get fictionalOnly() { return !this.production; }
 // Production verification fails closed until real email delivery is configured.
 private assertDelivery() { if (this.production && !this.email.enabled) throw new ServiceUnavailableException('Email verification delivery is not configured.'); }
 private async activity(em: EntityManager, invitationId: string, event: string, actorId: string | null = null) {
  await em.getRepository(ApplicationActivity).save({ invitationId, event, actorId });
 }
 async create(user: User, input: CreateInvitationDto) {
  if (input.email && this.fictionalOnly && !input.email.endsWith('@example.test')) throw new BadRequestException('Outside production, invitations accept only fictional example.test addresses.');
  const support = input.position === 'SUPPORT';
  if (support && !input.supportsMemberId && !input.supportsTeamId) throw new BadRequestException(`Choose the dispatcher or team this ${input.supportType === 'UPDATER' ? 'updater' : 'support'} will assist.`);
  if (input.supportsMemberId && input.supportsTeamId) throw new BadRequestException('Choose a dispatcher or a team, not both.');
  if (!support && (input.supportsMemberId || input.supportsTeamId)) throw new BadRequestException('Only a support invitation names a dispatcher or team.');
  if (!support && input.supportType) throw new BadRequestException('Only a support invitation says support or updater.');
  if (support && (input.mcName || input.teamLead || input.jobTitle)) throw new BadRequestException('Supports have no MC, team or job title of their own; they follow their dispatcher.');
  if (input.managerId && input.managerId !== user.id && user.role !== Role.SYSTEM_ADMIN) throw new ForbiddenException('Only administrators create invitations for another manager.');
  await this.limit('create:'+user.id,30);
  // Section 82: one person, one record. Someone here now is promoted or corrected on their page, never sent a second application.
  if (input.email) { const check = expectedEmailCheck(await peopleWithEmail(this.db, input.email)); if (check.kind === 'HERE_NOW') throw new BadRequestException(check.message); }
  const token = randomBytes(32).toString('hex');
  const invitation = await this.db.transaction(async em => {
   if (support && input.supportsMemberId) await supportedDispatcher(em, input.supportsMemberId);
   if (support && input.supportsTeamId) await supportedTeam(em, input.supportsTeamId);
   const manager = input.managerId ? (await responsibleManager(em, input.managerId)).id : user.id;
   const inv = await em.getRepository(Invitation).save({ email: null, expectedEmail: input.email ?? null, mcName: input.mcName ?? null, teamLead: input.teamLead ?? null, jobTitle: input.jobTitle ?? null,
    position: support ? 'SUPPORT' : 'DISPATCHER', supportsMemberId: support ? input.supportsMemberId ?? null : null, supportsTeamId: support ? input.supportsTeamId ?? null : null, supportType: input.supportType ?? 'SUPPORT',
    telegramRequired: input.telegramRequired, managerId: manager, tokenHash: digest(token), expiresAt: new Date(Date.now()+input.expirationDays*86400000) });
   await em.getRepository(DispatcherApplication).save({ invitationId: inv.id, assignedManagerId: manager, status: 'INVITED', fields: support ? {} : {mcName:input.mcName ?? '',teamLead:input.teamLead ?? '',jobTitle:input.jobTitle ?? 'Dispatcher'}, applicantAccessUntil: inv.expiresAt });
   await this.activity(em,inv.id,'INVITATION_CREATED',user.id);
   return inv;
  });
  // Raw token is returned once only; list/detail never include it or its hash. It travels in the URL fragment,
  // which browsers never send to servers, so it cannot reach hosting, CDN or APM request logs.
  return { id: invitation.id, url: `${webOrigins({ WEB_ORIGIN: this.config.getOrThrow<string>('WEB_ORIGIN') })[0]}/apply#${token}` };
 }
 async invitations(user: User, created?: string) {
  // Catch-up links live on the Dispatchers page, not here. From Reports (section 62), the invitations made between two US Eastern
  // days, all of them rather than the latest 200.
  const [from, to] = created && DAY_RANGE.test(created) ? created.split('..') : [];
  const made = from && to ? { createdAt: Between(easternStart(from), new Date(easternStart(addDays(to, 1)).getTime() - 1)) } : {};
  const rows = await this.db.getRepository(Invitation).find({ where: everyRecord(user.role) ? { catchUpMemberId: IsNull(), ...made } : { managerId: user.id, catchUpMemberId: IsNull(), ...made }, order: { createdAt: 'DESC' }, take: made.createdAt ? 2000 : 200 });
  // A support invitation shows the dispatcher or whole team they will assist.
  const ids = [...new Set(rows.map(row => row.supportsMemberId).filter((id): id is string => !!id))];
  // Once someone is a member, what they're called is on their record: a change or a promotion never reaches the invitation.
  // The same read gives the application reference, shown once the applicant verified their email, so the manager can send it
  // while they're still filling in the form (InvitationReferenceScreen). Only the reference: never their answers.
  const applications: { invitationId: string; id: string; status: string; position: string | null; supportType: string | null }[] = rows.length ? await this.db.query(`SELECT a."invitationId", a.id, a.status, d.position, d."supportType"
   FROM dispatcher_applications a LEFT JOIN dispatch_members d ON d."applicationId" = a.id WHERE a."invitationId" = ANY($1)`, [rows.map(row => row.id)]) : [];
  const memberOf = new Map(applications.filter(row => row.position).map(({ invitationId, position, supportType }) => [invitationId, { position: position!, supportType: supportType! }]));
  const claimed = new Set(rows.filter(row => row.consumedAt).map(row => row.id));
  const referenceOf = new Map(applications.filter(row => claimed.has(row.invitationId)).map(row => [row.invitationId, row.id]));
  const names: Record<string,string> = ids.length ? Object.fromEntries((await this.db.query(`SELECT id, "firstName" || ' ' || "lastName" AS name FROM dispatch_members WHERE id = ANY($1)`, [ids])).map((row: {id:string;name:string}) => [row.id,row.name])) : {};
  const teamIds = [...new Set(rows.map(row => row.supportsTeamId).filter((id): id is string => !!id))];
  const teamNames: Record<string,string> = teamIds.length ? Object.fromEntries((await this.db.query(`SELECT id, name FROM teams WHERE id = ANY($1)`, [teamIds])).map((row: {id:string;name:string}) => [row.id,row.name])) : {};
  // Already here (section 37): once they verified, the first person whose email this is, while nobody has decided yet.
  const undecided = applications.filter(row => claimed.has(row.invitationId) && !['APPROVED', 'REJECTED'].includes(row.status));
  const matches = await alreadyHere(this.db, undecided.map(row => ({ key: row.invitationId, email: rows.find(invitation => invitation.id === row.invitationId)?.email ?? null, phone: null, applicationId: row.id, skipMemberId: null })));
  const hereOf = (id: string) => { const match = matches.get(id)?.find(item => item.kind === 'MEMBER'); return match ? { name: match.name, status: match.status, leftAt: match.leftAt, position: match.position, supportType: match.supportType } : null; };
  // Section 44: once an application was sent, the decision and the applicant's name as they last sent it (never a draft).
  const sentIds = applications.filter(row => claimed.has(row.invitationId) && ['SUBMITTED', 'RESUBMITTED', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED'].includes(row.status)).map(row => row.id);
  const sentRows: { invitationId: string; status: string; first: string | null; last: string | null; at: Date }[] = sentIds.length ? await this.db.query(`SELECT a."invitationId", a.status,
     -- The American pair only when both parts were given, else the legal pair: never half of each.
     CASE WHEN nullif(trim(s.fields->>'preferredAmericanFirstName'), '') IS NOT NULL AND nullif(trim(s.fields->>'preferredAmericanLastName'), '') IS NOT NULL
      THEN s.fields->>'preferredAmericanFirstName' ELSE s.fields->>'firstName' END AS first,
     CASE WHEN nullif(trim(s.fields->>'preferredAmericanFirstName'), '') IS NOT NULL AND nullif(trim(s.fields->>'preferredAmericanLastName'), '') IS NOT NULL
      THEN s.fields->>'preferredAmericanLastName' ELSE s.fields->>'lastName' END AS last,
     coalesce(r."createdAt", a."submittedAt", a."updatedAt") AS at
    FROM dispatcher_applications a
    JOIN LATERAL (SELECT fields FROM application_submissions WHERE "applicationId" = a.id ORDER BY version DESC, "createdAt" DESC LIMIT 1) s ON true
    LEFT JOIN LATERAL (SELECT "createdAt" FROM application_reviews WHERE "applicationId" = a.id AND a.status IN ('CHANGES_REQUESTED', 'APPROVED', 'REJECTED') ORDER BY "createdAt" DESC LIMIT 1) r ON true
    WHERE a.id = ANY($1)`, [sentIds]) : [];
  // Section 82: links stopped because the applicant already works here. Stopped shows on top of Not opened and In progress while
  // nobody claimed the link; once claimed with another email it's "Earlier stopped", and an expired or revoked link keeps its status.
  const stops = await stopsOf(this.db, rows.map(row => row.id));
  // Slice 2: phone stops, how many numbers, the latest, and a let-through (who, when, for whom, until they submit).
  const phoned = rows.filter(row => stops.get(row.id)?.some(stop => stop.on === 'PHONE') || row.letThroughAt).map(row => row.id);
  const phoneRows: { id: string; ltHash: string | null; ltAt: Date | null; ltBy: string | null; ltByName: string | null; ltMemberId: string | null; ltName: string | null; ltPosition: string | null; ltSupportType: string | null; ltState: string | null; submittedAt: Date | null; accessUntil: Date; phone: string | null }[] = phoned.length ? await this.db.query(`SELECT i.id,
    i."letThroughHash" AS "ltHash", i."letThroughAt" AS "ltAt", i."letThroughBy" AS "ltBy", CASE WHEN u.id IS NULL THEN NULL ELSE u."firstName" || ' ' || u."lastName" END AS "ltByName",
    d.id AS "ltMemberId", CASE WHEN d.id IS NULL THEN NULL ELSE d."firstName" || ' ' || d."lastName" END AS "ltName", d.position AS "ltPosition", d."supportType" AS "ltSupportType", CASE WHEN d.id IS NULL THEN NULL ELSE ${stateSql('d')} END AS "ltState",
    a."submittedAt", a."applicantAccessUntil" AS "accessUntil", a.fields->>'personalPhoneNumber' AS phone
   FROM invitations i JOIN dispatcher_applications a ON a."invitationId" = i.id LEFT JOIN users u ON u.id = i."letThroughBy" LEFT JOIN dispatch_members d ON d.id = i."letThroughMemberId" WHERE i.id = ANY($1)`, [phoned]) : [];
  const phoneOf = new Map(phoneRows.map(row => [row.id, row]));
  const phoneView = (row: Invitation) => {
   const info = phoneOf.get(row.id), list = (stops.get(row.id) ?? []).filter(stop => stop.on === 'PHONE');
   if (!info) return { phone: null, letThrough: null };
   const latest = list[0], at = (value: Date | string | null) => value ? new Date(value).getTime() : 0;
   const covered = !!latest && !!info.ltHash && info.ltHash === latest.hash && at(info.ltAt) >= at(latest.at);
   const sentSince = !!latest && at(info.submittedAt) > at(latest.at), closed = !!row.revokedAt || new Date(info.accessUntil).getTime() <= Date.now();
   const open = !!latest && !covered && !sentSince && !closed && !!latest.member;
   const key = this.config.get<string>('PHONE_HASH_KEY');
   return {
    phone: latest ? { numbers: new Set(list.map(stop => stop.hash)).size, latestAt: latest.at, open, locked: new Set(list.map(stop => stop.hash)).size >= 3 && !covered,
     // The number as their application holds it, for the Let them send dialog, only while it's the one stopped.
     number: open && info.phone && phoneHashOf(key, info.phone) === latest.hash ? info.phone : null } : null,
    letThrough: info.ltAt ? { at: new Date(info.ltAt).toISOString(), by: info.ltByName, byYou: info.ltBy === user.id, undoable: !(at(info.submittedAt) > at(info.ltAt)),
     member: info.ltMemberId ? { id: info.ltMemberId, name: info.ltName!, position: info.ltPosition!, supportType: info.ltSupportType!, state: info.ltState! } : null } : null };
  };
  const sentOf = new Map(sentRows.map(row => [row.invitationId, { status: ['SUBMITTED', 'RESUBMITTED'].includes(row.status) ? 'WAITING' : row.status, name: [row.first, row.last].filter(Boolean).join(' ').trim() || null, at: row.at }]));
  return rows.map(row => { const phone = phoneView(row);
   // Who let a phone through is shown as phone and letThrough below, never as the raw columns.
   const invitation = Object.fromEntries(Object.entries(row).filter(([key]) => !key.startsWith('letThrough')));
   const emailOpen = (stops.get(row.id) ?? []).some(stop => stop.on === 'EMAIL') && !row.consumedAt;
   return { ...invitation, status: (emailOpen && ['PENDING', 'OPENED'].includes(invitationStatus(row))) || (phone.phone?.open && !['REVOKED', 'EXPIRED'].includes(invitationStatus(row))) ? 'STOPPED' : invitationStatus(row), stops: (stops.get(row.id) ?? []).map(stop => ({ on: stop.on, at: stop.at, member: stop.member })), ...phone, applicationReference: referenceOf.get(row.id) ?? null, sent: sentOf.get(row.id) ?? null, alreadyHere: hereOf(row.id), member: memberOf.get(row.id) ?? null, supports: row.supportsMemberId ? { id: row.supportsMemberId, name: names[row.supportsMemberId] ?? 'Dispatcher' } : null, supportsTeam: row.supportsTeamId ? { id: row.supportsTeamId, name: teamNames[row.supportsTeamId] ?? 'a team' } : null }; });
 }
 /** Create with options, as the manager types the expected email (section 82): who this is and what to do instead. */
 async checkExpectedEmail(user: User, email: string) {
  await this.limit('expected-email:'+user.id,120,900);
  return expectedEmailCheck(await peopleWithEmail(this.db, email));
 }
 async revoke(user: User, id: string) {
  await this.db.transaction(async em => {
   const inv = await em.getRepository(Invitation).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
   if (!inv || !canAccessAssignedApplication(user,{ assignedManagerId: inv.managerId })) throw new NotFoundException();
   if (inv.completedAt) throw new ConflictException('Submitted invitations cannot be revoked.');
   if (!inv.revokedAt) {
    inv.revokedAt = new Date(); await em.save(inv); await this.activity(em,id,'INVITATION_REVOKED',user.id);
   }
  });
  return { message: 'Invitation revoked' };
 }
 async begin(input: BeginVerificationDto, req: Request) {
  this.assertDelivery();
  if (this.fictionalOnly && !input.email.endsWith('@example.test')) throw new BadRequestException('Outside production, use a fictional email ending in @example.test, such as applicant@example.test.');
  if (Boolean(input.token) === Boolean(input.applicationId)) throw new BadRequestException('Provide an invitation or a returning application reference.');
  // Counters key only on the request itself, so matched and unmatched requests make identical writes. Per-address
  // buckets keep one sender from blocking others; the global counter is only a circuit breaker against floods.
  const ip = clientBucket(req), target = input.token ? 'invitation:'+digest(input.token) : 'application:'+input.applicationId;
  await this.limit('begin-global',BEGIN_LIMITS.global,60);
  await this.limit('begin-ip:'+ip,BEGIN_LIMITS.ip,900);
  await this.limit('begin-email-ip:'+input.email+':'+ip,BEGIN_LIMITS.emailIp,900);
  await this.limit('begin-target-ip:'+target+':'+ip,BEGIN_LIMITS.targetIp,900);
  // The same queries run whether or not anything matches.
  const app = input.token ? null : await this.db.getRepository(DispatcherApplication).findOneBy({ id: input.applicationId });
  const inv = input.token
   ? await this.db.getRepository(Invitation).findOneBy({ tokenHash: digest(input.token) })
   : await this.db.getRepository(Invitation).findOneBy({ id: app?.invitationId ?? '00000000-0000-0000-0000-000000000000', email: input.email });
  // Their invitation (or reference and verified email), apart from whether there is still time.
  const known = !!inv && !inv.revokedAt && (!inv.expectedEmail || inv.expectedEmail === input.email);
  const valid = known && (input.token ? !inv.consumedAt && inv.expiresAt.getTime() > Date.now() : !!inv.consumedAt && !!app && app.applicantAccessUntil.getTime() > Date.now());
  await this.db.query('DELETE FROM applicant_challenges WHERE "expiresAt" < now()');
  // Only matched challenges get a code. Unmatched challenges stay unusable and receive no email.
  const code = valid && this.email.enabled ? generateVerificationCode() : null;
  // Matched and unmatched requests perform the same single write before responding.
  const challenge = await this.db.getRepository(ApplicantChallenge).save({ invitationId: valid ? inv.id : null, resume: !input.token, email: valid ? input.email : null, expiresAt: new Date(Date.now()+600000), codeHash: code ? digest(code) : null });
  if (valid) {
   const invitationId = inv.id, to = input.email, open = !!input.token && !inv.expectedEmail;
   // After the response: mark the invitation opened, send, and record the delivery outcome (metadata only).
   this.email.runInBackground(async () => {
    await this.db.getRepository(Invitation).createQueryBuilder().update().set({ openedAt: new Date() }).where('id = :id AND "openedAt" IS NULL', { id: invitationId }).execute();
    if (!code) return;
    const refused = await this.sendRefusal(invitationId, to, open);
    if (refused) this.logger.warn(`Verification email not sent: ${refused}`);
    // Staff see why a code didn't go (section 42): the daily limit for this email apart from the mail server refusing it.
    await this.activity(this.db.manager, invitationId, refused === 'ADDRESS_DAILY_LIMIT' ? 'CODE_NOT_SENT_DAILY_LIMIT' : !refused && await this.email.sendVerificationCode(to, code) ? 'VERIFICATION_EMAIL_SENT' : 'VERIFICATION_EMAIL_FAILED');
   });
  } else if (known && !input.token && inv!.consumedAt && app && (UNDECIDED_STATUSES as readonly string[]).includes(app.status) && this.email.enabled) {
   // Their own reference and verified email, but their time to return has ended: nothing is sent, and after the response staff
   // can see why (section 42), at most once a day per application so nobody can fill its activity.
   const invitationId = inv!.id;
   this.email.runInBackground(async () => { if (await countAttempt(this.db, accessEndedKey(invitationId), 86400) === 1) await this.activity(this.db.manager, invitationId, 'CODE_NOT_SENT_ACCESS_ENDED'); });
  }
  // Identical response for unknown, mismatched, expired and matched requests.
  return this.email.enabled
   ? { challengeId: challenge.id, delivery: 'email', message: 'If the details match an available invitation, we are emailing an 8-digit verification code to that address. It expires in 10 minutes.' }
   : { challengeId: challenge.id, delivery: 'manual', message: 'Local development: if the details match an available invitation, issue a code for this reference with npm run verification:demo.' };
 }
 /** Mail-quota guards, run after the response for matched requests only. Returns a safe code when the send is skipped. */
 private async sendRefusal(invitationId: string, to: string, open: boolean): Promise<string | null> {
  // Nobody can make the API mail one address (for example a resume victim) more than a few times a day.
  if (await countAttempt(this.db,sendsKey(to),86400) > SEND_LIMITS.perAddressDaily) return 'ADDRESS_DAILY_LIMIT';
  // An open link may be tried with a few addresses (typos), never used to mail many people.
  const admitted = 'invitation-address:'+invitationId+':'+to;
  if (open && !await activeAttempts(this.db,admitted)) {
   if (await countAttempt(this.db,'invitation-addresses:'+invitationId,86400) > SEND_LIMITS.addressesPerOpenInvitation) return 'INVITATION_ADDRESS_LIMIT';
   await countAttempt(this.db,admitted,86400);
  }
  // Protects the Google Workspace sending quota, which status updates share.
  if (await countAttempt(this.db,'verification-sends',86400) > SEND_LIMITS.dailyBudget) return 'DAILY_BUDGET';
  return null;
 }
 async verify(input: VerifyApplicantDto, req: Request) {
  this.assertDelivery();
  await this.limit('verify-global',VERIFY_LIMITS.global,60);
  await this.limit('verify-ip:'+clientBucket(req),VERIFY_LIMITS.ip,900);
  await this.limit('code:'+input.challengeId,5);
  const outcome = await this.db.transaction(async em => {
   const challenge = await em.getRepository(ApplicantChallenge).createQueryBuilder('c').addSelect('c.codeHash').setLock('pessimistic_write').where('c.id = :id',{ id: input.challengeId }).getOne();
   if (!challenge?.invitationId || !challenge.email || challenge.consumedAt || challenge.expiresAt.getTime() <= Date.now() || challenge.codeHash !== digest(input.code)) throw new UnauthorizedException('Verification is invalid or expired.');
   const inv = await em.getRepository(Invitation).findOne({ where: { id: challenge.invitationId }, lock: { mode: 'pessimistic_write' } });
   const accessApp = inv ? await em.getRepository(DispatcherApplication).findOneBy({invitationId:inv.id}) : null;
   if (!inv || !accessApp || inv.revokedAt || (inv.expectedEmail && inv.expectedEmail !== challenge.email) || (challenge.resume && inv.email !== challenge.email) || (challenge.resume ? (!inv.consumedAt || accessApp.applicantAccessUntil.getTime() <= Date.now()) : (inv.consumedAt || inv.expiresAt.getTime() <= Date.now()))) throw new UnauthorizedException('Verification is invalid or expired.');
   // One open application per email (section 37): the person who proved they own it continues that one instead.
   let welcomeBack = false;
   if (!challenge.resume) {
    await refuseSecondApplication(em, challenge.email, inv.id);
    // Section 82: someone who works here now is refused after the right code, before the link is claimed. The code is used up,
    // the link stays unclaimed and the stop is kept on it; the email they tried never is. Someone who left is welcomed back.
    // A catch-up paperwork link is for someone already here (their own record): never checked, as in section 37.
    const here = inv.catchUpMemberId ? { refusal: null, stops: [], welcomeBack: false } : atTheCode(await peopleWithEmail(em, challenge.email));
    if (here.refusal) {
     challenge.consumedAt = new Date(); challenge.codeHash = null; await em.save(challenge);
     await recordEmailStops(em, inv.id, here.stops);
     await this.activity(em, inv.id, 'STOPPED_ALREADY_HERE');
     return { stopped: { ...here.refusal, expected: !!inv.expectedEmail } };
    }
    welcomeBack = here.welcomeBack;
   }
   challenge.consumedAt = new Date(); challenge.codeHash = null; await em.save(challenge);
   if (!inv.consumedAt) { inv.email = challenge.email; inv.consumedAt = new Date(); await em.save(inv); await this.activity(em,inv.id,'INVITATION_CLAIMED'); }
   const app = await em.getRepository(DispatcherApplication).findOneByOrFail({ invitationId: inv.id });
   await this.activity(em,inv.id,'APPLICANT_VERIFIED');
   return { applicationId: app.id, welcomeBack };
  });
  // After the commit, so the stop and the used code are kept. A link made for one expected email has nothing else to try.
  if ('stopped' in outcome && outcome.stopped) { const { expected, title, message } = outcome.stopped; throw new ConflictException({ statusCode: 409, error: 'Conflict', reason: expected ? 'ALREADY_HERE_EXPECTED' : 'ALREADY_HERE', title, message }); }
  const { applicationId, welcomeBack } = outcome as { applicationId: string; welcomeBack: boolean };
  await new Promise<void>((resolve,reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
  req.session.applicantApplicationId = applicationId;
  req.session.expiresAt = Date.now()+3600000;
  req.session.cookie.maxAge = 3600000;
  await new Promise<void>((resolve,reject) => req.session.save(error => error ? reject(error) : resolve()));
  return { applicationId, ...(welcomeBack ? { welcomeBack: true } : {}) };
 }
 /** Resolves the applicant session to its application; with lock, takes the invitation lock first. */
 async applicant(em: EntityManager, req: Request, lock = false) {
  if (!req.session?.applicantApplicationId || !req.session.expiresAt || req.session.expiresAt <= Date.now()) throw new UnauthorizedException('Please verify your access again.');
  const app = await em.getRepository(DispatcherApplication).findOne({ where: { id: req.session.applicantApplicationId } });
  if (!app) throw new UnauthorizedException();
  // Invitation lock serializes revocation, draft updates and submissions in the same order.
  const inv = await em.getRepository(Invitation).findOne({ where: { id: app.invitationId }, ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}) });
  if (!inv || inv.revokedAt) throw new UnauthorizedException('This application is no longer available.');
  const current = lock ? await em.getRepository(DispatcherApplication).findOneByOrFail({ id: app.id }) : app;
  if (current.applicantAccessUntil.getTime() <= Date.now()) throw new UnauthorizedException('Application access has expired. Contact your manager.');
  return { application: current, invitation: inv };
 }
 /** What the applicant may change now: answer fields plus photo/signature items. */
 async editable(em: EntityManager, app: DispatcherApplication, known?: ApplicantDocuments, position: 'DISPATCHER' | 'SUPPORT' = 'DISPATCHER') {
  const correction = app.status === 'CHANGES_REQUESTED'
   ? await em.getRepository(ApplicationReview).findOne({where:{applicationId:app.id,decisionType:'REQUEST_CHANGES'},order:{applicationVersion:'DESC'}}) : null;
  const lastSubmission = correction ? await em.getRepository(ApplicationSubmission).findOne({where:{applicationId:app.id},order:{version:'DESC'}}) : null;
  // Callers that already loaded the applicant's documents in this request pass them in instead of reloading.
  const documents: Pick<ApplicantDocuments,'required'|'missing'> = known ?? await documentStatus(em,app.id,this.storage.enabled);
  // Existing correction rounds must allow completion of newly required fields too. Base this
  // on the submitted revision so saved values remain editable until the applicant resubmits.
  // A team belongs to its MC, so correcting the MC means choosing the team again.
  const teamWithMc: RequestableItem[] = correction?.requestedFields.includes('mcName') && position !== 'SUPPORT' ? ['teamLead'] : [];
  // A document with an American name field can't be signed with one in another alphabet, so it opens for correcting however the round began.
  // Based on the submitted revision, like the required fields above, so a name they've corrected stays editable until they resubmit.
  const submitted = lastSubmission?.fields ?? {}, submittedAmerican = `${submitted.preferredAmericanFirstName?.trim() ?? ''} ${submitted.preferredAmericanLastName?.trim() ?? ''}`.trim();
  const americanBlocked = !!correction && !!submitted.preferredAmericanFirstName?.trim() && !!submitted.preferredAmericanLastName?.trim() && !LATIN_NAME.test(submittedAmerican)
   && (await currentDocuments(em)).some(doc => (doc.fields ?? []).some(field => field.kind === 'AMERICAN_NAME'));
  const americanNames: RequestableItem[] = americanBlocked ? ['preferredAmericanFirstName','preferredAmericanLastName'] : [];
  const effectiveCorrections: RequestableItem[] = correction ? [...new Set([...correction.requestedFields,...teamWithMc,...americanNames,...requiredApplicantFields(lastSubmission?.fields ?? {},position),...documents.missing])] : [];
  const editableFields: RequestableItem[] = correction ? effectiveCorrections : ['INVITED','DRAFT'].includes(app.status) ? [...CORRECTION_FIELDS,...(documents.required ? DOCUMENT_ITEMS : [])] : [];
  return { correction, effectiveCorrections, editableFields, documents };
 }
 /** What the manager has on file, shown to someone catching up: names only, never MC or DOT numbers. */
 private async onFile(em: EntityManager, memberId: string) {
  const [place]: { mc: string | null; team: string | null; jobTitle: string | null; dispatcher: string | null }[] = await em.query(`SELECT CASE WHEN st.id IS NOT NULL THEN sm.name WHEN a."mcId" IS NULL THEN '${NO_MC}' ELSE m.name END AS mc, coalesce(st.name, t.name) AS team, j.name AS "jobTitle", CASE WHEN sd.id IS NULL THEN NULL ELSE sd."firstName" || ' ' || sd."lastName" END AS dispatcher
   FROM dispatch_members d LEFT JOIN job_titles j ON j.id = d."jobTitleId"
   LEFT JOIN member_support_links l ON l."supportId" = d.id AND l."endedAt" IS NULL LEFT JOIN dispatch_members sd ON sd.id = l."dispatcherId" LEFT JOIN teams st ON st.id = l."teamId" LEFT JOIN mcs sm ON sm.id = st."mcId"
   LEFT JOIN member_assignments a ON a."memberId" = coalesce(sd.id, d.id) AND a."endedAt" IS NULL LEFT JOIN mcs m ON m.id = a."mcId" LEFT JOIN teams t ON t.id = a."teamId" WHERE d.id = $1`,[memberId]);
  const paper: { kind: string; signedOn: string }[] = await em.query(`SELECT kind, "signedOn"::text AS "signedOn" FROM member_paper_documents WHERE "memberId" = $1 ORDER BY kind`,[memberId]);
  return { ...place, paper };
 }
 private async applicantView(em: EntityManager, app: DispatcherApplication, inv: Invitation, known?: ApplicantDocuments) {
  const documents = known ?? await applicantDocuments(em,app.id,this.storage.enabled);
  // Someone catching up has no employment to answer, as a support has none: their manager recorded where they work.
  const { correction, effectiveCorrections, editableFields } = await this.editable(em,app,documents,askedAs(inv));
  // Explicit projection: no internal review comments, reviewer identity or histories to applicants.
  return { application:{id:app.id,invitationId:app.invitationId,status:app.status,fields:app.fields,version:app.version,updatedAt:app.updatedAt,submittedAt:app.submittedAt},
   invitation:{id:inv.id,email:inv.email,mcName:inv.mcName,teamLead:inv.teamLead,jobTitle:inv.jobTitle,telegramRequired:inv.telegramRequired,position:inv.position,supportType:inv.supportType,catchUp:inv.catchUpMemberId?await this.onFile(em,inv.catchUpMemberId):null},
   correction:correction ? {id:correction.id,reason:correction.reason,requestedFields:effectiveCorrections,createdAt:correction.createdAt} : null,
   editableFields, canEdit:editableFields.length>0, accessUntil:app.applicantAccessUntil, documents,
   // The choices for the employment step; a support has none, and neither does a closed application.
   employmentOptions:editableFields.length>0&&askedAs(inv)!=='SUPPORT' ? await applicantEmploymentOptions(em) : null,
   // Section 82: three different stopped phones lock Submit until the manager acts.
   ...(!inv.catchUpMemberId && (await phoneState(em, inv.id)).locked ? { submitLocked: true } : {}) };
 }
 async current(req: Request) {
  const {application,invitation} = await this.applicant(this.db.manager,req);
  return this.applicantView(this.db.manager,application,invitation);
 }
 /** Records an applicant activity event (event name only) and returns the refreshed applicant view. */
 async view(em: EntityManager, application: DispatcherApplication, invitation: Invitation, event?: string) {
  if (event) await this.activity(em,invitation.id,event);
  return this.applicantView(em,application,invitation);
 }
 async save(req: Request, input: DraftDto | SubmitDto, submit: boolean) {
  if (!req.session?.applicantApplicationId) throw new UnauthorizedException();
  await this.limit('save:'+req.session.applicantApplicationId,60,60);
  // Review alerts for the assigned manager are queued with the submission and sent after it commits.
  let alerts: string[] = [];
  // Section 82 slice 2: why Submit was refused on the phone (the answers are saved as a draft first).
  let refused: 'PHONE' | 'LOCKED' | null = null;
  const view = await this.db.transaction(async em => {
   const { application: app, invitation: inv } = await this.applicant(em,req,true);
   // Retry only the most recent submission, never apply stale requests to a later correction cycle.
   if (['SUBMITTED','RESUBMITTED'].includes(app.status) && submit && input.version === app.version-1) return this.applicantView(em,app,inv);
   if (!['INVITED','DRAFT','CHANGES_REQUESTED'].includes(app.status)) throw new ConflictException('This application is not open for changes.');
   if (input.version !== app.version) throw new ConflictException('Your application changed. Reload before saving.');
   // A field save cannot change photos or signatures, so one documents read serves the checks and the response.
   const documents = await applicantDocuments(em,app.id,this.storage.enabled);
   const view = { ...await this.editable(em,app,documents,askedAs(inv)), documents };
   const fields: ApplicationFields = {...app.fields};
   for (const key of CORRECTION_FIELDS) {
    if (input[key] === undefined) continue;
    // Their manager recorded where they work; a page's blank answers change nothing.
    if (inv.catchUpMemberId && ['mcName','teamLead','jobTitle'].includes(key)) continue;
    if (!view.editableFields.includes(key) && input[key] !== (app.fields[key] ?? '')) throw new BadRequestException('Only requested fields may be corrected.');
    if (view.editableFields.includes(key)) fields[key] = input[key];
   }
   if (askedAs(inv) !== 'SUPPORT') await settleApplicantEmployment(em,app.fields,fields);
   if (submit) {
    const missing = requiredApplicantFields(fields,askedAs(inv));
    if (missing.length) throw new BadRequestException(`Complete required applicant fields: ${missing.join(', ')}.`);
    if (!('accurate' in input) || input.accurate !== true) throw new BadRequestException('Confirm the information is accurate before submission.');
    if (view.documents.missing.length) throw new BadRequestException('Upload both photos and sign every required document before submitting.');
   }
   if (submit && inv.telegramRequired && !fields.telegram?.trim()) throw new BadRequestException('Telegram is required.');
   // Section 82: a personal phone of someone here now stops Submit (never saying whose), unless a manager let that phone through;
   // the third different number locks it. Catch-up paperwork is never checked.
   const verdict = submit && !inv.catchUpMemberId ? await phoneAtSubmit(em, inv.id, app.id, fields.personalPhoneNumber, this.config.get<string>('PHONE_HASH_KEY')) : 'OK';
   if (verdict !== 'OK') { refused = verdict; submit = false; }
   const correcting = app.status === 'CHANGES_REQUESTED';
   const nextStatus = submit ? (correcting ? 'RESUBMITTED' : 'SUBMITTED') : (app.status === 'INVITED' ? 'DRAFT' : app.status);
   if (app.status !== nextStatus) requireTransition(app.status,nextStatus);
   app.fields = fields;
   app.status = nextStatus;
   app.version += 1;
   if (submit) {
    app.submittedAt = new Date();
    if (!inv.completedAt) { inv.completedAt = app.submittedAt; await em.save(inv); }
    await em.getRepository(ApplicationSubmission).save({applicationId:app.id,version:app.version,fields:app.fields});
   }
   await em.save(app);
   await this.activity(em,inv.id,refused ? 'STOPPED_ALREADY_HERE' : submit ? (correcting ? 'APPLICATION_RESUBMITTED' : 'APPLICATION_SUBMITTED') : (correcting ? 'CORRECTIONS_SAVED' : 'DRAFT_SAVED'));
   // Someone catching up shows on the Paperwork tab; there is no new alert for it.
   if (submit && !inv.catchUpMemberId) { alerts = await this.notifications.queueReviewWaiting(em,app); if (!correcting) await queueOnboarding(em,'ONB_REVIEW',app.id); }
   return this.applicantView(em,app,inv,documents);
  });
  this.notifications.dispatch(alerts);
  // After the commit, so their answers and the stop are kept. The applicant reloads their application (its version moved on).
  if (refused === 'LOCKED') throw new ConflictException({ statusCode: 409, error: 'Conflict', reason: 'SUBMIT_LOCKED', message: 'We can’t send this application. Talk to the manager who sent you this link.' });
  if (refused) throw new ConflictException({ statusCode: 409, error: 'Conflict', reason: 'PHONE_ON_FILE', message: 'This phone number is already on file with us. If it’s yours, you may already be in the workspace: talk to the manager who sent you this link. If someone in your family uses this number, your manager can let you send. Your answers are saved.' });
  return view;
 }
 /** Let them send… (section 82 slice 2): a different person who shares the phone of the person on the link's latest phone stop. */
 async letThrough(user: User, id: string, seenAt: string) {
  return this.db.transaction(async em => {
   const { inv, app, state } = await this.stoppedLink(em, user, id);
   if (!state.latest) throw new BadRequestException('Only a link stopped on a phone can be let through.');
   if (new Date(state.latest.at).toISOString() !== new Date(seenAt).toISOString()) throw new ConflictException('This link changed. Reload the page.');
   if (state.covered) return { letThroughAt: inv.letThroughAt };
   if (!state.latest.memberId) throw new BadRequestException('The person this phone matched no longer has a record. Ask them to submit again.');
   if (app.submittedAt && app.submittedAt.getTime() > new Date(state.latest.at).getTime()) throw new ConflictException('They’ve sent their application since. Reload the page.');
   const phone = app.fields.personalPhoneNumber, hash = phone ? phoneHashOf(this.config.get<string>('PHONE_HASH_KEY'), phone) : null;
   if (!phone || hash !== state.latest.hash) throw new ConflictException('They’ve changed their phone since it was stopped. Reload the page.');
   await em.query(`UPDATE invitations SET "letThroughBy" = $2, "letThroughMemberId" = $3, "letThroughPhone" = $4, "letThroughHash" = $5, "letThroughAt" = now() WHERE id = $1`, [inv.id, user.id, state.latest.memberId, phone, hash]);
   await this.activity(em, inv.id, 'LET_THROUGH', user.id);
   return { letThroughAt: new Date().toISOString() };
  });
 }
 /** Undo puts the stop back, until they submit. */
 async undoLetThrough(user: User, id: string) {
  return this.db.transaction(async em => {
   const { inv, app } = await this.stoppedLink(em, user, id);
   if (!inv.letThroughAt) throw new ConflictException('This link changed. Reload the page.');
   if (app.submittedAt && app.submittedAt.getTime() > inv.letThroughAt.getTime()) throw new ConflictException('They’ve already sent their application, so this can’t be undone.');
   await em.query(`UPDATE invitations SET "letThroughBy" = NULL, "letThroughMemberId" = NULL, "letThroughPhone" = NULL, "letThroughHash" = NULL, "letThroughAt" = NULL WHERE id = $1`, [inv.id]);
   await this.activity(em, inv.id, 'LET_THROUGH_UNDONE', user.id);
   return { ok: true };
  });
 }
 private async stoppedLink(em: EntityManager, user: User, id: string) {
  const inv = await em.getRepository(Invitation).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
  if (!inv || inv.catchUpMemberId || !canAccessAssignedApplication(user,{ assignedManagerId: inv.managerId })) throw new NotFoundException();
  if (inv.revokedAt) throw new ConflictException('This link was revoked. Reload the page.');
  const app = await em.getRepository(DispatcherApplication).findOneByOrFail({ invitationId: inv.id });
  if (['APPROVED', 'REJECTED'].includes(app.status)) throw new ConflictException('This application was decided. Reload the page.');
  if (app.applicantAccessUntil.getTime() <= Date.now()) throw new ConflictException('Their time to finish this application ended. Give them more time first.');
  return { inv, app, state: await phoneState(em, inv.id) };
 }
}
