import { businessDaySql, datedDueSql, holidaysAround, removalDueDay } from './due';
import { targetSql } from './targets';
import { sharedSignIns } from '../dispatch/account-details';
import { ItAccountRequest } from '../company-accounts/account-requests.entity';
import { photoPresence } from '../documents/member-photos';
import { endSeatAsLeft, endSeatsOnLeaving, memberSeats, RECORD_SEATS_FIRST, recordedSeats, removalSeat, removalSeats, removalSeatViews, resumeLeaveSeats, seatPools, seatsLeftToRecord, seesSeats, seatToRecord, syncRecordedSeats } from '../load-boards/seats';
import { LoadBoardSeat, PROVIDER_LABELS } from '../load-boards/load-boards.entity';
import { addSetupSeats } from '../load-boards/requests';
import { companyEmailSql } from '../dispatch/lead-sign-in';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { activateMember } from '../dispatch/create-member';
import { DispatchMember } from '../dispatch/dispatch.entity';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { ApplicationActivity, ApplicationReview, DispatcherApplication } from '../onboarding/entities';
import { INTERNATIONAL_PHONE_PATTERN } from '../onboarding/application-requirements';
import { onboardingLimit } from '../onboarding/rate-limit';
import { photoFor } from '../documents/requirements';
import { Role, User, UserStatus } from '../users/user.entity';
import { ItContactDto, ItQueueDto, ItTasksDto, OtherEmailDto, OtherNumberDto, RemovalTaskDto, SetupSeatsDto, TaskUpdateDto } from './it.dto';
import { FORWARDING_NOT_DELETED } from './removal';
import { addressChanges, emailsLeft, keptMessage, lockCompanyAccounts, lockOtherEmail, mayCloseShared, otherEmails, RECORD_EMAILS_FIRST, saveOtherEmail, settleOtherAccounts } from './other-emails';
import { numbersLeft, OTHER_NUMBER_EVENT, otherNumbers, RECORD_NUMBERS_FIRST, saveOtherNumber } from './other-numbers';
import { dueFollowUpCount, dueFollowUps, markFollowUpDone, openFollowUps, removalFollowUps, returnFollowUps } from './follow-ups';
import { accountOwners, formerOwners, numberHandedOver, previousOwnerConflict, sharedKey } from '../dispatch/shared-accounts';
import { checkEmailFree } from '../company-accounts/accounts';
import { usDay } from '../safety/screening-rules';
import { NotificationsService } from '../updates/notifications.service';
import { ItLeaveActivity, ItLeaveRequest, ItLeaveTask, LEAVE_CHECKLIST, leaveTaskDone } from './it.entity';
import { memberSetup, RESTORE_TASKS, RESTORE_UNCLOSED } from './it.entity';
import { nameBefore } from '../dispatch/corrections';
import { emailHandedOver, IT_CHECKLIST, isOptionalTask, ItOnboardingActivity, ItOnboardingRequest, ItOnboardingTask, ItRemovalActivity, ItRemovalRequest, ItRemovalTask, itStatus, itStatusSql, PortalNotification, REMOVAL_CHECKLIST, ringCentralParts, ringCentralRefusal, removalScheduled, removalTaskDone, taskDone } from './it.entity';
import { queueOnboarding } from '../updates/onboarding-group';
import { checkedGuides } from './guides';
import { canOpenMemberPage } from '../auth/policy';
import { itAdminState } from '../updates/claude';
import { outboxCounts } from '../health/outboxes';

const statusSql=itStatusSql('r');
// Setups (approved, not cancelled) and removals as one list for IT tasks; each row's progress uses the shared rule.
const SETUP_AND_REMOVAL_ROWS=`SELECT 'SETUP' AS kind, r.id, r.profile->>'proposedDisplayName' AS name, r.profile->>'personalEmail' AS email, r.profile->>'mcName' AS mc,
  ${itStatusSql('r')} AS status, (SELECT count(*) FROM it_onboarding_tasks t WHERE t."requestId" = r.id AND t.status IN ('COMPLETED','NOT_NEEDED'))::integer AS done,
  (SELECT count(*) FROM it_onboarding_tasks t WHERE t."requestId" = r.id)::integer AS total, NULL::text AS "dueOn", NULL::timestamptz AS "removeNowAt", r."createdAt", r."updatedAt", r."completedAt",
  NULL::text AS "signIn", r."memberId", NULL::text AS team, r.profile->>'assists' AS assists, r.purpose, NULL::text AS outcome
 FROM it_onboarding_requests r LEFT JOIN dispatcher_applications a ON a.id = r."applicationId" AND a.status = 'APPROVED'
 LEFT JOIN application_reviews v ON v.id = r."approvalId" AND v."applicationId" = r."applicationId" AND v."decisionType" = 'APPROVE'
 WHERE r."cancelledAt" IS NULL AND (r.purpose <> 'DISPATCHER' OR (a.id IS NOT NULL AND v.id IS NOT NULL))
 UNION ALL
 SELECT 'REMOVAL', m.id, m.profile->>'displayName', m.profile->>'companyEmail', m.profile->>'mcName', ${itStatusSql('m','it_removal_tasks')},
  (SELECT count(*) FROM it_removal_tasks t WHERE t."requestId" = m.id AND t.status IN ('COMPLETED','NOT_NEEDED'))::integer,
  (SELECT count(*) FROM it_removal_tasks t WHERE t."requestId" = m.id)::integer, m."dueOn"::text, m."removeNowAt", m."createdAt", m."updatedAt", m."completedAt", NULL, NULL, NULL, NULL, NULL, NULL
 FROM it_removal_requests m WHERE m."cancelledAt" IS NULL OR m."reversedAt" IS NOT NULL`;
// A team lead's sign-in: one step, so done is 0 or 1 of 1. purpose says when the account to turn off also runs load recoveries (section 102). The email is the one they sign in with: their account's, else the company email on record.
const SIGN_IN_ROWS=`SELECT 'SIGN_IN', s.id, d."firstName" || ' ' || d."lastName", coalesce(u.email, ${companyEmailSql()}),
  mc.name, CASE WHEN s."doneAt" IS NULL THEN 'PENDING' ELSE 'COMPLETED' END, CASE WHEN s."doneAt" IS NULL THEN 0 ELSE 1 END, 1, NULL, NULL, s."createdAt", coalesce(s."doneAt", s."createdAt"), s."doneAt", s.kind, d.id, t.name, NULL, CASE WHEN s.kind = 'TURN_OFF' AND s."doneAt" IS NULL AND u."runsLoadRecoveries" THEN 'RUNS_RECOVERIES' END, NULL
 FROM team_lead_sign_ins s JOIN dispatch_members d ON d.id = s."memberId" LEFT JOIN users u ON u.id = d."accountUserId" LEFT JOIN existing_member_records e ON e."memberId" = d.id
 LEFT JOIN member_assignments a ON a."memberId" = d.id AND a."endedAt" IS NULL LEFT JOIN teams t ON t.id = a."teamId" LEFT JOIN mcs mc ON mc.id = a."mcId" WHERE s."cancelledAt" IS NULL`;
// Leave (section 35): suspending someone's accounts while they're away, and restoring them. Their own kinds, SUSPEND and RESTORE.
const LEAVE_ROWS=`SELECT q.kind, q.id, q.profile->>'displayName', q.profile->>'companyEmail', q.profile->>'mcName', ${itStatusSql('q','it_leave_tasks')},
  (SELECT count(*) FROM it_leave_tasks t WHERE t."requestId" = q.id AND t.status IN ('COMPLETED','NOT_NEEDED'))::integer,
  (SELECT count(*) FROM it_leave_tasks t WHERE t."requestId" = q.id)::integer, q."dueOn"::text, NULL::timestamptz, q."createdAt", q."updatedAt", q."completedAt", NULL, q."memberId", q.profile->>'teamName', NULL, NULL, NULL
 FROM it_leave_requests q WHERE q."cancelledAt" IS NULL`;
// Company accounts (section 33): CLOSE_ACCOUNT for one account, MOVE_ACCOUNTS for a move's new accounts.
const ACCOUNT_ROWS=`SELECT CASE WHEN q.kind = 'CLOSE' THEN 'CLOSE_ACCOUNT' ELSE 'MOVE_ACCOUNTS' END, q.id, q.profile->>'displayName', NULL, coalesce(q.profile->>'toMc', q.profile->>'fromMc'),
  CASE WHEN q."completedAt" IS NOT NULL THEN 'COMPLETED' WHEN EXISTS (SELECT 1 FROM it_account_tasks t WHERE t."requestId" = q.id AND t.status = 'BLOCKED') THEN 'BLOCKED' WHEN EXISTS (SELECT 1 FROM it_account_tasks t WHERE t."requestId" = q.id AND t.status IN ('IN_PROGRESS','COMPLETED')) THEN 'IN_PROGRESS' ELSE 'PENDING' END,
  (SELECT count(*) FROM it_account_tasks t WHERE t."requestId" = q.id AND t.status = 'COMPLETED')::integer,
  (SELECT count(*) FROM it_account_tasks t WHERE t."requestId" = q.id)::integer, NULL, NULL::timestamptz, q."createdAt", q."updatedAt", q."completedAt", NULL, q."memberId", NULL, NULL, NULL, NULL
 FROM it_account_requests q WHERE q."cancelledAt" IS NULL`;
// Load board seats (section 48): one step each, waiting for IT until done or recorded as not possible. The account goes in
// team (shown as what the task is about), the change (ADD, MOVE, END) in signIn who asked IT in assists and the request's status in outcome (CANT when IT couldn't); never the sign-in email.
const SEAT_ROWS=`SELECT 'SEAT', q.id, d."firstName" || ' ' || d."lastName", NULL, coalesce(m.name, a."companyName", sm.name, sa."companyName"),
  CASE WHEN q.status = 'WAITING' THEN 'PENDING' ELSE 'COMPLETED' END, CASE WHEN q.status = 'WAITING' THEN 0 ELSE 1 END, 1, NULL, NULL::timestamptz, coalesce(q."sentAt", q."createdAt"), q."updatedAt", q."doneAt",
  q.kind, d.id, coalesce(a.name || ' · ' || CASE a.provider WHEN 'DAT' THEN 'DAT' ELSE 'Truckstop' END, sa.name || ' · ' || CASE sa.provider WHEN 'DAT' THEN 'DAT' ELSE 'Truckstop' END), u."firstName" || ' ' || u."lastName", q.source, q.status
 FROM load_board_seat_requests q JOIN dispatch_members d ON d.id = q."memberId" JOIN users u ON u.id = coalesce(q."sentBy", q."askedBy") LEFT JOIN load_board_accounts a ON a.id = q."accountId" LEFT JOIN mcs m ON m.id = a."mcId"
 LEFT JOIN member_load_board_seats s ON s.id = q."seatId" LEFT JOIN load_board_accounts sa ON sa.id = s."accountId" LEFT JOIN mcs sm ON sm.id = sa."mcId"
 WHERE q.status IN ('WAITING','DONE','CANT')`;
// IT help requests from Telegram (section 69): one row per ticket; who asked in name, its number in team, what it's about in
// signIn, the ticket's own status in outcome and URGENT in assists. Asking tickets (no words yet) aren't listed.
// Section 73: someone matched shows as the workspace knows them, their Telegram name in email (shown under it).
const HELP_ROWS=`SELECT 'HELP', h.id, coalesce(hd."firstName" || ' ' || hd."lastName", hu."firstName" || ' ' || hu."lastName", h."askerName", '@' || h."askerUsername", 'Someone in Telegram'),
  CASE WHEN hd.id IS NOT NULL OR hu.id IS NOT NULL THEN NULLIF(concat_ws(' · ', NULLIF(h."askerName", coalesce(hd."firstName" || ' ' || hd."lastName", hu."firstName" || ' ' || hu."lastName")), '@' || h."askerUsername"), '') END, NULL,
  CASE WHEN h.status IN ('DONE','CLOSED') THEN 'COMPLETED' WHEN h.status = 'WAITING_THEM' THEN 'IN_PROGRESS' ELSE 'PENDING' END,
  CASE WHEN h.status IN ('DONE','CLOSED') THEN 1 ELSE 0 END, 1, NULL, NULL::timestamptz, h."createdAt", h."updatedAt", h."closedAt", h.kind, h."askerMemberId",
  'H-' || CASE WHEN h.number < 10000 THEN lpad(h.number::text, 4, '0') ELSE h.number::text END, CASE WHEN h.urgent THEN 'URGENT' END, h."chatKind", h.status
 FROM help_tickets h LEFT JOIN dispatch_members hd ON hd.id = h."askerMemberId" LEFT JOIN users hu ON hu.id = h."askerUserId" WHERE h.status <> 'ASKING'`;
const unionRows=(signIns:boolean,leave:boolean,accounts=false,seats=false,help=false)=>[SETUP_AND_REMOVAL_ROWS,...(signIns?[SIGN_IN_ROWS]:[]),...(leave?[LEAVE_ROWS]:[]),...(accounts?[ACCOUNT_ROWS]:[]),...(seats?[SEAT_ROWS]:[]),...(help?[HELP_ROWS]:[])].join(' UNION ALL ');
// Every unfinished task's due day (it/due.ts, decided Dec 9, 2026): removals and leave by their day, the rest in business days from when IT was asked.
const dueSql=(holidays:string)=>`CASE WHEN "completedAt" IS NOT NULL THEN NULL WHEN kind IN ('REMOVAL','SUSPEND','RESTORE') THEN ${datedDueSql()}
  WHEN kind = 'SETUP' AND purpose IN ('REHIRE','RESTORE') THEN GREATEST((SELECT x."firstDay" FROM member_returns x WHERE x."setupRequestId" = u.id LIMIT 1) - 1, ${businessDaySql('"createdAt"','1',holidays)})
  WHEN kind = 'SETUP' AND (SELECT f."firstDay" FROM it_onboarding_requests f WHERE f.id = u.id) IS NOT NULL THEN GREATEST((SELECT f."firstDay" FROM it_onboarding_requests f WHERE f.id = u.id) - 1, ${businessDaySql('"createdAt"','1',holidays)})
  WHEN kind = 'SETUP' THEN ${businessDaySql('"createdAt"',targetSql('setupDays'),holidays)} WHEN kind IN ('CLOSE_ACCOUNT','MOVE_ACCOUNTS') THEN ${businessDaySql('"createdAt"',targetSql('accountDays'),holidays)}
  WHEN kind = 'HELP' THEN (SELECT (h."dueAt" AT TIME ZONE 'America/New_York')::date FROM help_tickets h WHERE h.id = u.id)
  WHEN kind = 'SIGN_IN' THEN ${businessDaySql('"createdAt"',targetSql('signInDays'),holidays)} WHEN kind = 'SEAT' THEN ${businessDaySql('"createdAt"',targetSql('seatDays'),holidays)} END`;
/** The task rows with their due day (dueDay), for a WITH: holidays is the parameter holding holidaysAround(today). */
const taskRows=(signIns:boolean,leave:boolean,accounts:boolean,seats:boolean,holidays:string,help=false)=>`SELECT u.*, (${dueSql(holidays)})::text AS "dueDay" FROM (${unionRows(signIns,leave,accounts,seats,help)}) u`;
// Not due yet: the Eastern date (the given parameter) hasn't reached the last day and nobody asked to remove access now.
const scheduledSql=(today:string)=>`(kind = 'REMOVAL' AND "completedAt" IS NULL AND "removeNowAt" IS NULL AND "dueOn"::date > ${today}::date)`;
const SCHEDULED=scheduledSql('$2');
// Help requests count as open only while they wait for IT (as the sidebar), and never as finished checklists (Reports).
const WITH_IT=`(kind <> 'HELP' OR status = 'PENDING')`;
// Open is what IT can work now: scheduled removals (not due yet) have their own view, and the sidebar counts the same (openCount).
// The board (section 73): the Open view's tasks, help requests waiting for the person, and anything finished in the last 7 days.
const BOARD_SQL=`((status <> 'COMPLETED' AND NOT ${SCHEDULED} AND ${WITH_IT}) OR (kind = 'HELP' AND outcome = 'WAITING_THEM') OR ("completedAt" >= now() - interval '7 days'))`;
// Each card's column: help requests by their own state (In progress once IT started; Waiting while it waits for them), checklists
// from their tasks (Waiting while one is blocked), one-step requests To do until done.
const COLUMN_SQL=`CASE WHEN status = 'COMPLETED' THEN 'DONE' WHEN kind = 'HELP' THEN CASE WHEN outcome = 'WAITING_THEM' THEN 'WAITING'
  WHEN (SELECT h."startedAt" FROM help_tickets h WHERE h.id = rows.id) IS NOT NULL THEN 'IN_PROGRESS' ELSE 'TODO' END
  WHEN status = 'BLOCKED' THEN 'WAITING' WHEN status = 'IN_PROGRESS' THEN 'IN_PROGRESS' ELSE 'TODO' END`;
// A help request's card (section 73): where it came from, how they asked, how it closed, and one line of what it's about: their
// first words, or what IT asked while it waits for them (never a hidden message). IT-only, as the ticket page.
const HELP_CARD_SQL=`CASE WHEN kind = 'HELP' THEN (SELECT json_build_object('source', coalesce(h.source, CASE WHEN h.mentioned THEN 'MENTION' WHEN h."chatKind" = 'PRIVATE' THEN 'PRIVATE' ELSE 'GROUP' END),
  'askedHow', h."askedHow", 'closedHow', h."closedHow", 'startedAt', h."startedAt", 'summary', left(coalesce(CASE WHEN h.status = 'WAITING_THEM'
   THEN (SELECT 'IT asked: ' || m.text FROM help_messages m WHERE m."ticketId" = h.id AND (m.author = 'IT' OR m.direct) AND m.text IS NOT NULL ORDER BY m."createdAt" DESC LIMIT 1) END,
   (SELECT m.text FROM help_messages m WHERE m."ticketId" = h.id AND m.author = 'ASKER' AND m.text IS NOT NULL ORDER BY m."createdAt" LIMIT 1)), 140))
  FROM help_tickets h WHERE h.id = rows.id) END`;
// Where a help request came from (section 73); tickets from before it have no source and are read from their chat.
const HELP_SOURCE_SQL:Record<string,string>={
 MENTION:`h.source IN ('MENTION','TAG') OR (h.source IS NULL AND h.mentioned)`,
 GROUP:`h.source = 'GROUP' OR (h.source IS NULL AND NOT h.mentioned AND h."chatKind" <> 'PRIVATE')`,
 PRIVATE:`h.source = 'PRIVATE' OR (h.source IS NULL AND NOT h.mentioned AND h."chatKind" = 'PRIVATE')`,
 FORWARD:`h.source = 'FORWARD'`,MANUAL:`h.source = 'MANUAL'`,KEYWORD:`h.source = 'KEYWORD'`,CODRIVER:`h.source = 'CODRIVER'`};
const VIEW_SQL:Record<ItTasksDto['view'],string>={board:BOARD_SQL,help:`kind = 'HELP' AND status <> 'COMPLETED'`,today:`"dueDay"::date = $2::date`,overdue:`"dueDay"::date < $2::date`,open:`status <> 'COMPLETED' AND NOT ${SCHEDULED} AND ${WITH_IT}`,setup:`kind = 'SETUP' AND status <> 'COMPLETED'`,signin:`kind = 'SIGN_IN' AND status <> 'COMPLETED'`,leave:`kind IN ('SUSPEND','RESTORE') AND status <> 'COMPLETED'`,accounts:`kind IN ('CLOSE_ACCOUNT','MOVE_ACCOUNTS') AND status <> 'COMPLETED'`,seats:`kind = 'SEAT' AND status <> 'COMPLETED'`,removal:`kind = 'REMOVAL' AND status <> 'COMPLETED' AND NOT ${SCHEDULED}`,scheduled:SCHEDULED,finished:`status = 'COMPLETED' AND kind <> 'HELP'`,all:'true'};
/**
 * IT access requires the approved application and the APPROVE review a new dispatcher's request was created from. A
 * setup that names the person (a support's, or someone coming back) needs their dispatcher record, and returns their approved application when they came through onboarding
 * (for the profile photo), else null.
 */
export async function approvedApplication(em:EntityManager,request:ItOnboardingRequest):Promise<DispatcherApplication|null>{
 if(memberSetup(request)){
  const member=await em.getRepository(DispatchMember).findOneBy({id:request.memberId!});if(!member)throw new NotFoundException();
  return member.applicationId?em.getRepository(DispatcherApplication).findOneBy({id:member.applicationId,status:'APPROVED'}):null;
 }
 const app=await em.getRepository(DispatcherApplication).findOneBy({id:request.applicationId!,status:'APPROVED'});
 const approval=await em.getRepository(ApplicationReview).findOneBy({id:request.approvalId!,applicationId:request.applicationId!,decisionType:'APPROVE'});
 if(!app||!approval)throw new NotFoundException();return app;
}
/** Whose seats a setup adds: the member it names, or the dispatcher made from its application. */
async function setupMemberId(em:EntityManager,request:ItOnboardingRequest):Promise<string|null>{
 if(request.memberId)return request.memberId;
 const [row]:{id:string}[]=await em.query(`SELECT id FROM dispatch_members WHERE "applicationId" = $1`,[request.applicationId]);return row?.id??null;
}
/** Who has the bell: managers for IT's notices, and Safety roles for their own (section 59). */
export const NOTICE_ROLES=[Role.SYSTEM_ADMIN,Role.DISPATCHER_MANAGER,Role.GENERAL_MANAGER,Role.SAFETY_MANAGER,Role.SAFETY_LEAD,Role.SAFETY_STAFF];
@Injectable()
export class ItService {
 constructor(private readonly db:DataSource,private readonly alerts:NotificationsService,private readonly config:ConfigService){}
 private allowRead(user:User){if(user.status!==UserStatus.ACTIVE||![Role.SYSTEM_ADMIN,Role.IT_SPECIALIST,Role.GENERAL_MANAGER].includes(user.role))throw new ForbiddenException();}
 /** Section 84: whether the step's "their page" links can open the dispatcher page (administrators and the GM; IT can't). */
 private canOpenMember(user:User){return canOpenMemberPage(user);}
 private allowIt(user:User){if(user.status!==UserStatus.ACTIVE||![Role.SYSTEM_ADMIN,Role.IT_SPECIALIST].includes(user.role))throw new ForbiddenException();}
 async queue(user:User,input:ItQueueDto){
  this.allowRead(user);
  const query=this.db.getRepository(ItOnboardingRequest).createQueryBuilder('r')
   .innerJoin(DispatcherApplication,'a','a.id=r.applicationId AND a.status = :approved',{approved:'APPROVED'})
   .innerJoin(ApplicationReview,'v',"v.id=r.approvalId AND v.applicationId=r.applicationId AND v.decisionType='APPROVE'").where('r.cancelledAt IS NULL');
  if(input.status!=='ALL')query.andWhere(`${statusSql} = :status`,{status:input.status});
  if(input.search)query.andWhere(`concat(r.profile->>'proposedDisplayName',' ',r.profile->>'personalEmail',' ',r.profile->>'mcName') ILIKE :search`,{search:'%'+input.search.replace(/[\\%_]/g,'\\$&')+'%'});
  const total=await query.getCount();
  const result=await query.addSelect(statusSql,'progress').orderBy('r.updatedAt','DESC').addOrderBy('r.id','ASC').offset((input.page-1)*input.pageSize).limit(input.pageSize).getRawAndEntities();
  return {items:result.entities.map((row,index)=>({...row,status:result.raw[index].progress as string})),total,page:input.page,pageSize:input.pageSize,pageCount:Math.ceil(total/input.pageSize)};
 }
 private async detail(em:EntityManager,request:ItOnboardingRequest){
  // A support's setup names who asked: joined to the tasks (every request has some), so a task save runs no extra query.
  const loaded=await em.getRepository(ItOnboardingTask).createQueryBuilder('t').leftJoin(User,'u','u.id = :asker',{asker:request.requestedBy})
   .addSelect(`u."firstName" || ' ' || u."lastName"`,'asker').where('t.requestId = :id',{id:request.id}).getRawAndEntities();
  const tasks=loaded.entities;
  this.checklistComplete(request,tasks);
  // A restored account IT was never asked to close is worded so IT checks it first (RESTORE_UNCLOSED).
  const notClosed=request.profile.returning?.notClosed??[];
  // The RingCentral user's SMS and call recording were never turned off either.
  const unclosed=(key:string)=>key in RESTORE_UNCLOSED&&notClosed.includes(key==='GOOGLE_WORKSPACE'?'EMAIL':'RINGCENTRAL');
  const activity=await em.getRepository(ItOnboardingActivity).find({where:{requestId:request.id},order:{createdAt:'ASC'}});
  // This projection deliberately excludes application revisions, applicant sessions and reviewer comments.
  // IT sees only whether a profile photo (the plain selfie) exists; never the ID selfie.
  const application=await approvedApplication(em,request);
  const profilePhoto=!!application&&!!await photoFor(em,application.id,'SELFIE',application.submittedAt);
  // A new name given with this rehire (section 45): the name before, from the name change made in the same transaction as the setup.
  const [former]:{changes:{field:string;from:string|null}[]}[]=request.memberId?await em.query(`SELECT c.changes FROM member_detail_corrections c JOIN it_onboarding_requests r ON r.id = $1 AND r."memberId" = c."memberId" AND r."createdAt" = c."createdAt" WHERE c.kind = 'NEW_NAME' LIMIT 1`,[request.id]):[];
  const memberId=await setupMemberId(em,request);
  const seats=memberId?(await memberSeats(em,memberId,true)).filter(seat=>seat.status!=='ENDED').map(seat=>({id:seat.id,accountId:seat.accountId,account:seat.account,provider:seat.provider,placeholder:seat.placeholder,mc:seat.mc,signInEmail:seat.signInEmail,status:seat.status,sharedWith:seat.sharedWith.map(other=>other.name)})):[];
  // Section 71 part B: someone back whose removal had a forwarding rule still to remove (shown on their return checklist).
  const removalFollowUps=memberSetup(request)?await returnFollowUps(em,memberId):null;
  // Section 68 part 3: the checked IT guide for each step (a restore step gets none: its words differ from the guide's step).
  const guide=await checkedGuides(em,'SETUP');
  // Section 68 part 2: whether the step dialogs offer Draft the note and Draft a message to the vendor.
  const drafts=(await itAdminState(em)).draftsOn;
  // Section 84: whose page the step's seats link to (their page changes a seat; Update only adds).
  return {drafts,seats,memberId,removalFollowUps,request:{...request,status:itStatus(request,tasks),profilePhoto,formerName:former?nameBefore(former.changes):null,requestedByName:(loaded.raw[0]?.asker as string|null|undefined)??null},tasks:IT_CHECKLIST.flatMap(template=>{const task=tasks.find(item=>item.key===template.key);// Someone coming back (section 41): a task that restores an old account says so.
   return task?[{...task,label:template.label,description:request.restoreKeys?.includes(template.key)?(unclosed(template.key)?RESTORE_UNCLOSED[template.key]:RESTORE_TASKS[template.key]):template.description,optional:!!template.optional,guide:request.restoreKeys?.includes(template.key)?null:guide(template.key)}]:[];}),activity};
 }
  // Every required task must exist on a new dispatcher's setup. An optional task added later is missing only on requests created
 // before it existed. A setup that names the person has only the tasks asked for.
 private checklistComplete(request:Pick<ItOnboardingRequest,'purpose'>,tasks:Pick<ItOnboardingTask,'key'>[]){
  if(memberSetup(request)?!tasks.length:IT_CHECKLIST.some(template=>!template.optional&&!tasks.some(task=>task.key===template.key)))throw new ConflictException('The checklist is incomplete. Contact an administrator.');
 }
 /**
  * IT tasks: setups and removals together. Removals that are due come first, the earliest first, then leave by its day,
  * then open work oldest-waiting first (since it was asked for; the user's decision 2026-12-09), with scheduled removals last
  * and finished work most recently updated first. Counts for each view and the stat cards cover every task.
  */
 async tasks(user:User,input:ItTasksDto){
  this.allowRead(user);
  const search=input.search?'%'+input.search.replace(/[\\%_]/g,'\\$&')+'%':'';
  const today=usDay('latest');
  const help=input.help==='1',flags=[input.signIns==='1',input.leave==='1',input.accounts==='1',input.seats==='1'] as const,holidays=holidaysAround(today);
  // Report filters (section 62), inlined: every value passed DAY_RANGE or a fixed list in the DTO.
  const [from,to]=input.finished?.split('..')??[];
  const eastern=(column:string)=>`(${column} AT TIME ZONE 'America/New_York')::date`;
  // A seat request IT couldn't do (outcome CANT) has a finished date here but isn't a finished checklist in Reports.
  const reported=[...(from?[`kind NOT IN ('SIGN_IN','HELP') AND NOT (kind = 'SEAT' AND outcome IS DISTINCT FROM 'DONE') AND "completedAt" IS NOT NULL AND ${eastern('"completedAt"')} BETWEEN '${from}'::date AND '${to}'::date`]:[]),
   ...(input.kind?[`kind = '${input.kind}'`]:[]),
   // Help numbers (section 73), inlined: every value passed a fixed list or DAY_RANGE in the DTO.
   ...(input.opened?[`kind = 'HELP' AND ${eastern('"createdAt"')} BETWEEN '${input.opened.split('..')[0]}'::date AND '${input.opened.split('..')[1]}'::date`]:[]),
   ...(input.helpKind?[`kind = 'HELP' AND ${input.helpKind==='NONE'?'"signIn" IS NULL':`"signIn" = '${input.helpKind}'`}`]:[]),
   ...(input.helpSource?[`kind = 'HELP' AND EXISTS (SELECT 1 FROM help_tickets h WHERE h.id = rows.id AND (${HELP_SOURCE_SQL[input.helpSource]}))`]:[]),
   ...(input.helpClosed?[`kind = 'HELP' AND ${input.helpClosed==='OPEN'?`status <> 'COMPLETED'`:`EXISTS (SELECT 1 FROM help_tickets h WHERE h.id = rows.id AND h."closedHow" = '${input.helpClosed}')`}`]:[]),...(input.late?[`kind = 'REMOVAL' AND "completedAt" IS NOT NULL AND ${eastern('"completedAt"')} > ${datedDueSql()}`]:[])];
  const where=`(${VIEW_SQL[input.view]}) AND ($1 = '' OR concat(name,' ',email,' ',mc,' ',CASE WHEN kind = 'HELP' THEN team END) ILIKE $1)${reported.map(condition=>` AND (${condition})`).join('')}`;
  const [rows,[count],[stats]]=await Promise.all([
   // waitingDays: whole US Eastern days an unfinished task has waited since IT was asked (shown on setups and account requests).
   this.db.query(`WITH rows AS (${taskRows(...flags,'$5::text[]',help)}) SELECT *, ${SCHEDULED} AS scheduled, ${input.view==='board'?`${COLUMN_SQL} AS "column", ${HELP_CARD_SQL} AS help,`:''} ("dueDay"::date < $2::date) AS overdue, CASE WHEN "dueDay"::date < $2::date THEN $2::date - "dueDay"::date END AS "overdueDays",
     CASE WHEN "completedAt" IS NULL THEN ((now() AT TIME ZONE 'America/New_York')::date - ("createdAt" AT TIME ZONE 'America/New_York')::date) END AS "waitingDays" FROM rows WHERE ${where}
    ORDER BY (kind = 'HELP' AND assists = 'URGENT' AND "completedAt" IS NULL) DESC, (kind = 'REMOVAL' AND "completedAt" IS NULL AND NOT ${SCHEDULED}) DESC, ${SCHEDULED} ASC, "dueDay" ASC NULLS LAST, CASE WHEN "completedAt" IS NULL THEN "createdAt" END ASC NULLS LAST, "updatedAt" DESC, id LIMIT $3 OFFSET $4`,[search,today,input.pageSize,(input.page-1)*input.pageSize,holidays]),
   this.db.query(`WITH rows AS (${taskRows(...flags,'$3::text[]',help)}) SELECT count(*)::integer AS total FROM rows WHERE ${where} AND $2::date IS NOT NULL`,[search,today,holidays]),
   this.db.query(`WITH rows AS (${taskRows(...flags,'$2::text[]',help)}) SELECT count(*) FILTER (WHERE kind = 'HELP' AND status <> 'COMPLETED')::integer AS help, count(*) FILTER (WHERE kind = 'HELP' AND status = 'PENDING')::integer AS "helpWaiting",
     count(*) FILTER (WHERE "dueDay"::date < $1::date)::integer AS overdue, count(*) FILTER (WHERE "dueDay"::date = $1::date)::integer AS "dueToday", min("dueDay") FILTER (WHERE "dueDay"::date < $1::date) AS "oldestOverdue",
     count(*) FILTER (WHERE status <> 'COMPLETED' AND NOT ${scheduledSql('$1')} AND ${WITH_IT})::integer AS open, count(*) FILTER (WHERE kind = 'SETUP' AND status <> 'COMPLETED')::integer AS setup,
     count(*) FILTER (WHERE kind = 'REMOVAL' AND status <> 'COMPLETED' AND NOT ${scheduledSql('$1')})::integer AS removal, count(*) FILTER (WHERE ${scheduledSql('$1')})::integer AS scheduled, min("dueOn") FILTER (WHERE ${scheduledSql('$1')}) AS "nextScheduled",
     count(*) FILTER (WHERE status = 'COMPLETED' AND kind <> 'HELP')::integer AS finished, count(*)::integer AS "all",
     count(*) FILTER (WHERE kind = 'REMOVAL' AND status <> 'COMPLETED' AND NOT ${scheduledSql('$1')})::integer AS "removalsDue",
     count(*) FILTER (WHERE kind = 'SETUP' AND status = 'PENDING')::integer AS "setupsWaiting", count(*) FILTER (WHERE status = 'BLOCKED' AND NOT ${scheduledSql('$1')})::integer AS blocked, count(*) FILTER (WHERE kind = 'SIGN_IN' AND status <> 'COMPLETED')::integer AS "signIns", count(*) FILTER (WHERE kind IN ('SUSPEND','RESTORE') AND status <> 'COMPLETED')::integer AS leave, count(*) FILTER (WHERE kind IN ('CLOSE_ACCOUNT','MOVE_ACCOUNTS') AND status <> 'COMPLETED')::integer AS accounts, count(*) FILTER (WHERE kind = 'SEAT' AND status <> 'COMPLETED')::integer AS seats,
     count(*) FILTER (WHERE status = 'COMPLETED' AND kind <> 'HELP' AND "completedAt" >= date_trunc('month', now()))::integer AS "finishedThisMonth" FROM rows`,[today,holidays]),
  ]);
  return {items:rows,total:count.total,page:input.page,pageSize:input.pageSize,pageCount:Math.ceil(count.total/input.pageSize),stats};
 }
 /** Section 48: seats IT set them up on, added to their page; the setup itself doesn't change, so no version is needed. */
 async setupSeats(user:User,id:string,input:SetupSeatsDto){
  this.allowIt(user);await onboardingLimit(this.db,'it-task:'+user.id,120,60);
  if(!(this.config.get('NODE_ENV')==='production'||this.config.get('DEPLOYMENT_PURPOSE')==='production')&&input.seats.some(item=>!item.signInEmail.endsWith('@example.test')))throw new BadRequestException('Outside production, sign-ins must be example.test addresses.');
  return this.db.transaction(async em=>{
   const request=await em.getRepository(ItOnboardingRequest).findOne({where:{id},lock:{mode:'pessimistic_write'}});if(!request)throw new NotFoundException();
   if(request.cancelledAt)throw new ConflictException('This setup was cancelled.');
   if(request.completedAt)throw new ConflictException('This setup is finished. Add seats from their Load boards card.');
   await approvedApplication(em,request);
   const memberId=await setupMemberId(em,request);if(!memberId)throw new ConflictException('Their dispatcher record isn’t there yet. Reload and try again.');
   await addSetupSeats(em,user,memberId,input.seats);
   return this.detail(em,request);
  });
 }
 async get(user:User,id:string){this.allowRead(user);const request=await this.db.getRepository(ItOnboardingRequest).findOneBy({id});if(!request)throw new NotFoundException();await approvedApplication(this.db.manager,request);return {...await this.detail(this.db.manager,request),canOpenMember:this.canOpenMember(user)};}
 private async locked(em:EntityManager,id:string,version:number){
  const request=await em.getRepository(ItOnboardingRequest).findOne({where:{id},lock:{mode:'pessimistic_write'}});
  if(!request)throw new NotFoundException();await approvedApplication(em,request);
  if(request.completedAt)throw new ConflictException('This onboarding request is completed and cannot be changed.');
  if(request.cancelledAt)throw new ConflictException(`This setup was cancelled because the ${request.purpose==='SUPPORT'?'person':'dispatcher'} left. Their accounts are on the removal checklist.`);
  if(request.version!==version)throw new ConflictException('This request changed. Reload before saving.');return request;
 }
 async contact(user:User,id:string,input:ItContactDto){
  this.allowIt(user);await onboardingLimit(this.db,'it-contact:'+user.id,60,60);
  const fictionalOnly=!(this.config.get('NODE_ENV')==='production'||this.config.get('DEPLOYMENT_PURPOSE')==='production');
  if(fictionalOnly&&[input.companyEmail,input.datEmail,input.truckstopEmail].some(email=>email&&!email.endsWith('@example.test')))throw new BadRequestException('Outside production, emails must be fictional example.test addresses.');
  return this.db.transaction(async em=>{
   const request=await this.locked(em,id,input.version);
   if(input.workPhoneVerified&&(!request.profile.workPhoneNumber||!INTERNATIONAL_PHONE_PATTERN.test(request.profile.workPhoneNumber.trim())))throw new BadRequestException('The applicant work phone must be valid before IT can verify it.');
   const assigned=input.assignedRingCentralPhoneNumber===undefined?request.assignedRingCentralPhoneNumber:input.assignedRingCentralPhoneNumber||null;
   const companyEmail=input.companyEmail===undefined?request.companyEmail:input.companyEmail||null;
   const ringCentral=await em.getRepository(ItOnboardingTask).findOneBy({requestId:id,key:'RINGCENTRAL'});
   if(ringCentral?.status==='COMPLETED'&&!assigned)throw new BadRequestException('A completed RingCentral task requires an assigned number.');
   const workspace=await em.getRepository(ItOnboardingTask).findOneBy({requestId:id,key:'GOOGLE_WORKSPACE'});
   if(workspace?.status==='COMPLETED'&&!companyEmail)throw new BadRequestException('A completed Google Workspace task requires the company email.');
   // Section 44: a new email or number that was someone's who left (or retired, or closed) needs IT's confirmation it's theirs now.
   const [owner]=await em.query(`SELECT id FROM dispatch_members WHERE id = $1 OR "applicationId" = $2 LIMIT 1`,[request.memberId,request.applicationId]) as {id:string}[];
   const shownName=(request.profile as {proposedDisplayName?:string|null;displayName?:string|null}).proposedDisplayName??(request.profile as {displayName?:string|null}).displayName;
   const firstName=shownName?.trim().split(' ')[0]||null;
   if(input.fromRingCentral&&assigned){const [holder]=await accountOwners(em,'RINGCENTRAL',assigned,owner?.id??null);
    if(holder)throw new BadRequestException(`This number is already recorded for ${holder.name}. Check it in Compared with RingCentral. If their record is wrong, ask their manager to correct it. Your notes are kept.`);}
   const confirmedPrevious:string[]=[];
   for(const [field,kind,value,before,label] of [['companyEmail','EMAIL',companyEmail,request.companyEmail,'company email'],['ringCentralNumber','RINGCENTRAL',assigned,request.assignedRingCentralPhoneNumber,'RingCentral number']] as const){
    if(!value||sharedKey(kind,value)===sharedKey(kind,before??''))continue;
    // A company email belongs to one person: refused when someone here now holds it (their record, a setup or an account at
    // another company), as Edit recorded details and accounts at other companies refuse it.
    if(kind==='EMAIL'&&owner)await checkEmailFree(em,value,owner.id);
    // Only while nobody here holds it now: someone here (them included, through a hand-over) owning it isn’t this question.
    if((await accountOwners(em,kind,value)).length)continue;
    const [former]=await formerOwners(em,kind,value,owner?.id??null);
    if(former&&!input.previousOwnerConfirmed)throw previousOwnerConflict(label,former,firstName);
    if(former)confirmedPrevious.push(field);
   }
   const wasVerified=!!request.workPhoneVerifiedAt;
   if(input.workPhoneVerified&&!wasVerified){request.workPhoneVerifiedAt=new Date();request.workPhoneVerifiedBy=user.id;}
   if(!input.workPhoneVerified){request.workPhoneVerifiedAt=null;request.workPhoneVerifiedBy=null;}
   request.assignedRingCentralPhoneNumber=assigned;request.companyEmail=companyEmail;
   if(input.ringCentralExtension!==undefined)request.ringCentralExtension=input.ringCentralExtension||null;
   if(input.datEmail!==undefined)request.datEmail=input.datEmail||null;
   if(input.truckstopEmail!==undefined)request.truckstopEmail=input.truckstopEmail||null;
   request.version+=1;await em.save(request);
   // A load board sign-in IT records becomes a seat until IT moves it to its real account (section 33).
   if(input.datEmail!==undefined||input.truckstopEmail!==undefined){const [member]=await em.query(`SELECT id FROM dispatch_members WHERE id = $1 OR "applicationId" = $2 LIMIT 1`,[request.memberId,request.applicationId]);if(member)await syncRecordedSeats(em,member.id,user.id);}
   await em.getRepository(ItOnboardingActivity).save({requestId:id,actorId:user.id,event:'CONTACT_VERIFICATION_UPDATED',metadata:{workPhoneVerified:input.workPhoneVerified,assignedNumberRecorded:!!assigned,companyEmailRecorded:!!companyEmail,extensionRecorded:!!request.ringCentralExtension,datRecorded:!!request.datEmail,truckstopRecorded:!!request.truckstopEmail,...(confirmedPrevious.length?{previousOwnerConfirmed:confirmedPrevious}:{})}});
   return this.detail(em,request);
  });
 }
 async task(user:User,id:string,key:string,input:TaskUpdateDto){
  this.allowIt(user);await onboardingLimit(this.db,'it-task:'+user.id,120,60);
  if(!IT_CHECKLIST.some(template=>template.key===key))throw new NotFoundException();
  if(input.status==='NOT_NEEDED'&&!isOptionalTask(key))throw new BadRequestException('Only optional tasks can be marked not needed.');
  // The new hire's "setup complete" message is queued with the completion and sent after it commits.
  let notices:string[]=[];
  const result=await this.db.transaction(async em=>{
   const request=await this.locked(em,id,input.version);
   // A request created before an optional task existed has no row for it.
   const task=await em.getRepository(ItOnboardingTask).findOneBy({requestId:id,key});if(!task)throw new NotFoundException();
   // Omitted notes keep the recorded ones; a blocked task always needs a reason, new or existing.
   const notes=input.notes??task.notes;
   if(input.status==='BLOCKED'&&!notes.trim())throw new BadRequestException('Provide a reason for a blocked task.');
   if(key==='RINGCENTRAL'&&input.status==='COMPLETED'&&!request.assignedRingCentralPhoneNumber)throw new BadRequestException('Record the actual assigned RingCentral phone number first.');
   if(key==='GOOGLE_WORKSPACE'&&input.status==='COMPLETED'&&!request.companyEmail)throw new BadRequestException('Record the company email first.');
   const previous=task.status;task.status=input.status;task.notes=notes;task.updatedBy=user.id;await em.save(task);
   await em.getRepository(ItOnboardingActivity).save({requestId:id,actorId:user.id,event:'TASK_UPDATED',metadata:{key,previousStatus:previous,newStatus:input.status}});
   const tasks=await em.getRepository(ItOnboardingTask).findBy({requestId:id});
   this.checklistComplete(request,tasks);
   if(tasks.every(taskDone)&&memberSetup(request)){
    // A setup that names the person needs a number or company email only when that was asked for. The manager who asked gets a notice; the person isn't messaged.
    if(tasks.some(item=>item.key==='RINGCENTRAL')&&!request.assignedRingCentralPhoneNumber||tasks.some(item=>item.key==='GOOGLE_WORKSPACE')&&!request.companyEmail)
     throw new BadRequestException('Record the company email and RingCentral number that were asked for before finishing setup.');
    request.completedAt=new Date();
    await em.getRepository(PortalNotification).save({recipientId:request.managerId,requestId:id,kind:'IT_ONBOARDING_COMPLETED'});
    await em.getRepository(ItOnboardingActivity).save({requestId:id,actorId:user.id,event:'IT_ONBOARDING_COMPLETED',metadata:{}});
    // The onboarding and offboarding group (section 48): a support's, rehire's or restore's setup is done.
    await queueOnboarding(em,'ONB_SETUP_DONE',request.memberId!);
    // Someone rehired (section 41) is Onboarding until IT finishes and their first day back (US Eastern) has come; before that day
    // the last-day job makes them Active. The request was locked before the member, as always.
    if(request.purpose==='REHIRE')await em.query(`UPDATE dispatch_members SET status = 'ACTIVE', version = version + 1, "updatedAt" = now() WHERE id = $1 AND status = 'ONBOARDING'
     AND EXISTS (SELECT 1 FROM member_returns r WHERE r."memberId" = $1 AND r."setupRequestId" = $2 AND r."firstDay" <= $3::date)`,[request.memberId,request.id,usDay('latest')]);
   }else if(tasks.every(taskDone)){
    if((request.profile.workPhoneNumber?.trim()&&!request.workPhoneVerifiedAt)||!request.assignedRingCentralPhoneNumber||!request.companyEmail)throw new BadRequestException('Record the company email and assigned RingCentral number, and verify any existing applicant-provided work phone, before completing onboarding.');
    request.completedAt=new Date();
    await em.getRepository(PortalNotification).save({recipientId:request.managerId,requestId:id,kind:'IT_ONBOARDING_COMPLETED'});
    await em.getRepository(ItOnboardingActivity).save({requestId:id,actorId:user.id,event:'IT_ONBOARDING_COMPLETED',metadata:{}});
    const application=await em.getRepository(DispatcherApplication).findOneByOrFail({id:request.applicationId!});
    await em.getRepository(ApplicationActivity).save({invitationId:application.invitationId,actorId:user.id,event:'IT_ONBOARDING_COMPLETED'});
    notices=await this.alerts.queueSetupComplete(em,{id:request.id,applicationId:request.applicationId!});
    // The dispatcher record leaves Onboarding with the completed setup.
    await activateMember(em,request.applicationId!);
    const [done]:{id:string}[]=await em.query(`SELECT id FROM dispatch_members WHERE "applicationId" = $1`,[request.applicationId]);
    if(done)await queueOnboarding(em,'ONB_SETUP_DONE',done.id);
   }
   request.version+=1;await em.save(request);return this.detail(em,request);
  });
  this.alerts.dispatch(notices);
  return result;
 }
  /**
  * Section 67's Needs you: IT work overdue or due today and blocked tasks (IT and administrators), most urgent first, and for
  * administrators the messages that failed in the last 7 days or are stuck sending, per outbox (counts only, never addresses).
  */
 async needsYou(user:User){
  this.allowIt(user);
  const today=usDay('latest'),holidays=holidaysAround(today);
  const tasks=await this.db.query(`WITH rows AS (${taskRows(true,true,true,true,'$2::text[]',true)}) SELECT kind, id, name, purpose, status, team, "dueDay", ("dueDay"::date < $1::date) AS overdue,
    CASE WHEN "dueDay"::date < $1::date THEN $1::date - "dueDay"::date END AS "overdueDays" FROM rows
    WHERE "completedAt" IS NULL AND NOT ${scheduledSql('$1')} AND ("dueDay"::date <= $1::date OR status = 'BLOCKED') ORDER BY "dueDay" ASC NULLS LAST, id LIMIT 30`,[today,holidays]);
  // Section 74: possible requests from group messages waiting for IT to decide (an urgent one past its hour is overdue).
  const [possible]=await this.db.query(`SELECT count(*)::integer AS count, count(*) FILTER (WHERE urgent)::integer AS urgent, count(*) FILTER (WHERE "dueAt" < now())::integer AS overdue FROM help_possible WHERE status = 'WAITING'`);
  // Section 71 part B: follow-ups after removals, from their day (a forwarding rule to remove).
  const followUps=await dueFollowUps(this.db.manager);
  // Section 68 part 1: whether the home offers the morning plan (an older web ignores it).
  const planOn=(await itAdminState(this.db)).planOn;
  if(user.role!==Role.SYSTEM_ADMIN)return {tasks,messages:null,possible,followUps,planOn};
  // The waiting ones depend on the job that sends them, so they come with the jobs (GET system-health/needs-you).
  const messages=(await outboxCounts(this.db)).map(({outbox,failed,stuck})=>({outbox,failed,stuck}));
  // Section 75: MC Google keys to replace, 14 days before the 90 days end, and at once when Google refused one (administrators).
  const googleKeys=user.emergency?[]:await this.db.query(`SELECT c.id, m.name AS "mcName", c.domain, c."keyRefusedAt", c."keyAddedAt" + interval '90 days' AS "replaceBy"
   FROM google_connections c JOIN mcs m ON m.id = c."mcId" WHERE c."removedAt" IS NULL AND (c."keyRefusedAt" IS NOT NULL OR c."keyAddedAt" <= now() - interval '76 days')
   ORDER BY c."keyRefusedAt" IS NULL, c."keyAddedAt"`);
  return {tasks,messages,possible,followUps,googleKeys,planOn};
 }
  /**
  * Open work waiting for IT (the sidebar count): the same as IT tasks' Open view, so scheduled removals that aren't due yet
  * (the Eastern date before their day, and nobody asked to remove access now) aren't counted. Same approved-application checks as the queue.
  */
 async openCount(user:User){
  this.allowRead(user);
  const setups=await this.db.getRepository(ItOnboardingRequest).createQueryBuilder('r')
   .leftJoin(DispatcherApplication,'a','a.id=r.applicationId AND a.status = :approved',{approved:'APPROVED'})
   .leftJoin(ApplicationReview,'v',"v.id=r.approvalId AND v.applicationId=r.applicationId AND v.decisionType='APPROVE'")
   .where("r.completedAt IS NULL AND r.cancelledAt IS NULL AND (r.purpose <> 'DISPATCHER' OR (a.id IS NOT NULL AND v.id IS NOT NULL))").getCount();
  const [{signIns}]=await this.db.query(`SELECT count(*)::integer AS "signIns" FROM team_lead_sign_ins WHERE "doneAt" IS NULL AND "cancelledAt" IS NULL`);
  const leave=await this.db.getRepository(ItLeaveRequest).countBy({completedAt:IsNull(),cancelledAt:IsNull()});
  const accounts=await this.db.getRepository(ItAccountRequest).countBy({completedAt:IsNull(),cancelledAt:IsNull()});
  const [{seats}]=await this.db.query(`SELECT count(*)::integer AS seats FROM load_board_seat_requests WHERE status = 'WAITING'`);
  // Help requests from Telegram waiting for IT (section 69).
  const [{help}]=await this.db.query(`SELECT count(*)::integer AS help FROM help_tickets WHERE status = 'WAITING_IT'`);
  const [{removals}]=await this.db.query(`SELECT count(*)::integer AS removals FROM it_removal_requests WHERE "completedAt" IS NULL AND "cancelledAt" IS NULL AND ("removeNowAt" IS NOT NULL OR "dueOn" <= $1::date)`,[usDay('latest')]);
  // Section 74: possible requests from group messages, waiting for IT to decide.
  const [{possible}]=await this.db.query(`SELECT count(*)::integer AS possible FROM help_possible WHERE status = 'WAITING'`);
  // Section 71 part B: follow-ups after removals, due today or earlier.
  const followUps=await dueFollowUpCount(this.db.manager);
  return setups+signIns+leave+accounts+seats+removals+help+possible+followUps;
 }

 // ── Removal: the reverse of setup, opened when a dispatcher who had IT setup is marked as left ──
 private async removalDetail(em:EntityManager,removal:ItRemovalRequest,records=true){
  const tasks=await em.getRepository(ItRemovalTask).findBy({requestId:removal.id});
  const activity=await em.getRepository(ItRemovalActivity).find({where:{requestId:removal.id},order:{createdAt:'ASC'}});
  const [names]=await em.query(`SELECT (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = $1) AS manager, (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = $2) AS "forwardTo",
    (SELECT d."leftAt" FROM dispatch_members d LEFT JOIN existing_member_records e ON e."memberId" = d.id WHERE d.id = $3 AND coalesce(e."leftDateKnown", true)) AS "leftAt", (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = $4) AS "recordedBy"`,[removal.managerId,removal.forwardTo,removal.memberId,removal.createdBy]);
  // Anyone else using these sign-ins: IT changes the password rather than closing an account someone still needs.
  const shared=await sharedSignIns(em,removal.memberId,{dat:removal.profile.datEmail??null,truckstop:removal.profile.truckstopEmail??null});
  // Their load board seats: live while IT works on it (who shares each sign-in now), as they were once it's finished. Section 84:
  // each says whether IT records it (record: ENDED) or leaves it for the people staying who share it (NONE), and who recorded it.
  const recorded=await recordedSeats(em,removal.id);
  // Section 86: a seat still open to record carries its account's seats, for whoever records it (records is false for the GM).
  const views=removal.completedAt?[]:await removalSeatViews(em,removal.memberId),ending=records?views.filter(view=>view.status!=='ENDED'&&seatToRecord(view)):[];
  const pools=ending.length?await seatPools(em,ending.map(view=>view.accountId),ending.map(view=>view.signInEmail)):null;
  const listed=removal.completedAt?(removal.profile.seats??[]).map(seat=>({...seat,mc:null as string|null,placeholder:null as boolean|null})):views.map(view=>{const pool=ending.includes(view)?pools?.get(view.accountId):undefined;return {...removalSeat(view),mc:view.mc,placeholder:view.placeholder,...(pool?{pool}:{})};});
  const seats=listed.map(seat=>{const done=recorded.get(seat.id);return {...seat,record:seatToRecord({sharedWith:seat.sharedWith}) ? 'ENDED' as const : 'NONE' as const,done:done?{byName:done.by,at:done.at}:null};});
  const seatsLeft=removal.completedAt?0:seats.filter(seat=>seat.record==='ENDED'&&!seat.done).length;
  // Who this is (HandPhotosItScreen): which photos IT can open, through member-photos.
  const photos=await photoPresence(em,removal.memberId);
  // Section 71 part B: follow-ups after the removal (an older page ignores them).
  const followUps=await removalFollowUps(em,removal.id);
  // Section 88: their emails at other companies, each with its own record, and the one count of what is still to record.
  const others=await otherEmails(em,removal),created=activity.find(event=>event.event==='REMOVAL_REQUEST_CREATED');
  // Section 95: the same for their numbers at other companies, in the RingCentral step.
  const numbers=await otherNumbers(em,removal);
  // Who recorded each one, for the history.
  const recorders=[...new Set(activity.flatMap(event=>event.event===OTHER_NUMBER_EVENT&&event.actorId?[event.actorId]:[]))];
  const recorderNames=new Map<string,string>(recorders.length?(await em.query(`SELECT id, "firstName" || ' ' || "lastName" AS name FROM users WHERE id = ANY($1::uuid[])`,[recorders]) as {id:string;name:string}[]).map(row=>[row.id,row.name]):[]);
  // A removal from before section 88 asked nobody about an email at another company: Suspend is then nobody's choice.
  const emailAsked=!!removal.profile.companyEmail||removal.emailAction!=='SUSPEND'||created?.metadata.emailAsked===true;
  // Section 68 part 3: the checked IT guide for each step; the email step's is the one for the manager's choice.
  const guide=await checkedGuides(em,'REMOVAL');
  const drafts=(await itAdminState(em)).draftsOn;
  return {drafts,photos,sharedSignIns:shared,seats,seatsLeft,otherEmails:others.map(item=>({...item,mayClose:!item.keepers.length||mayCloseShared(item.keepers)})),emailsLeft:emailsLeft(removal,others),otherNumbers:numbers,numbersLeft:numbersLeft(removal,numbers,tasks.find(task=>task.key==='RINGCENTRAL')?.status),emailAsked,followUps,request:{...removal,status:itStatus(removal,tasks),scheduled:removalScheduled(removal,usDay('latest')),dueDay:removalDueDay(removal,at=>usDay('latest',at)),handedOver:{email:!!removal.profile.companyEmail&&emailHandedOver(removal.profile,removal.profile.companyEmail),number:numberHandedOver(removal.profile,removal.profile.ringCentralNumber),
   // Section 95: the accounts at other companies whose number goes to that person too, by its digits; IT keeps those.
   elsewhere:(removal.profile.companyAccounts??[]).filter(account=>numberHandedOver(removal.profile,account.ringCentralNumber)).map(account=>account.id)},managerName:names.manager as string|null,recordedByName:names.recordedBy as string|null,forwardToName:names.forwardTo as string|null,leftAt:names.leftAt as Date|null},
   tasks:REMOVAL_CHECKLIST.flatMap(template=>{const task=tasks.find(item=>item.key===template.key);return task?[{...task,label:template.label,description:template.description,optional:!!template.optional,guide:guide(template.key,template.key==='GOOGLE_WORKSPACE'?removal.emailAction:'')}]:[];}),activity:activity.map(event=>event.event===OTHER_NUMBER_EVENT?{...event,byName:recorderNames.get(event.actorId??'')??null}:event)};
 }
 /** Section 71 part B: a follow-up after a removal marked done (IT and administrators; the controller checks the role). */
 async removalFollowUpDone(user:User,id:string,followUpId:string,version:number){
  this.allowIt(user);await onboardingLimit(this.db,'it-task:'+user.id,120,60);
  return this.db.transaction(em=>markFollowUpDone(em,id,followUpId,version,user.id));
 }
 async getRemoval(user:User,id:string){
  this.allowRead(user);const removal=await this.db.getRepository(ItRemovalRequest).findOneBy({id});if(!removal)throw new NotFoundException();
  return this.removalDetail(this.db.manager,removal,seesSeats(user));
 }
 async removalTask(user:User,id:string,key:string,input:RemovalTaskDto){
  // What the page shows is out of date, so it offers Reload (section 95).
  const reload=(message:string)=>new ConflictException({message,reason:'RELOAD'});
  this.allowIt(user);await onboardingLimit(this.db,'it-task:'+user.id,120,60);
  const template=REMOVAL_CHECKLIST.find(item=>item.key===key);if(!template)throw new NotFoundException();
  if(input.status==='NOT_NEEDED'&&!template.optional)throw new BadRequestException('Only optional tasks can be marked not needed.');
  if(input.emailDone&&key!=='GOOGLE_WORKSPACE')throw new BadRequestException('Only the Google Workspace task records what was done with the account.');
  if(input.ringCentralOff&&key!=='RINGCENTRAL')throw new BadRequestException('Only the RingCentral task records what was turned off.');
  return this.db.transaction(async em=>{
   // The person first, then the removal (section 84): the order every seat writer takes, so finishing a removal can't cross a seat change.
   const found=await em.getRepository(ItRemovalRequest).findOneBy({id});if(!found)throw new NotFoundException();
   await em.getRepository(DispatchMember).findOne({where:{id:found.memberId},lock:{mode:'pessimistic_write'}});
   // Their accounts at other companies next (section 88): finishing the removal closes or keeps them.
   await lockCompanyAccounts(em,found.memberId);
   const removal=await em.getRepository(ItRemovalRequest).findOne({where:{id},lock:{mode:'pessimistic_write'}});if(!removal)throw new NotFoundException();
   if(removal.completedAt)throw reload('This removal is finished and cannot be changed.');
   if(removal.cancelledAt)throw reload('This removal was cancelled: the dispatcher is staying.');
   // Planning is fine while it is scheduled; nothing is removed before the last day unless a manager asked for it now.
   const scheduled=removalScheduled(removal,usDay('latest'));
   if(scheduled&&(input.status==='COMPLETED'||input.status==='NOT_NEEDED'))throw new BadRequestException('They’re still working: tasks can be marked completed from their last day.');
   // Nothing is archived or turned off while they work, so nothing is recorded as done before then either.
   if(scheduled&&(input.emailDone||input.ringCentralOff?.length))throw new BadRequestException('They’re still working: record what you did from their last day.');
   if(removal.version!==input.version)throw reload('This request changed. Reload before saving.');
   const task=await em.getRepository(ItRemovalTask).findOneBy({requestId:id,key});if(!task)throw new NotFoundException();
   // Section 84: Business software completes, and the removal finishes, only once IT recorded each seat it must end.
   const seatsLeft=await seatsLeftToRecord(em,id,await removalSeatViews(em,removal.memberId));
   if(key==='BUSINESS_SOFTWARE'&&input.status==='COMPLETED'&&seatsLeft)throw new BadRequestException(RECORD_SEATS_FIRST);
   const notes=input.notes??task.notes;
   if(input.status==='BLOCKED'&&!notes.trim())throw new BadRequestException('Provide a reason for a blocked task.');
   // Section 40: what IT did with the email, and what it turned off in RingCentral, kept even when saved part way.
   // The manager asked for forwarding, and a deleted account can't forward (section 40, the user's decision 2026-11-24).
   // Checks what's saved too, so a removal recorded Deleted earlier can't be finished by a page that doesn't send it.
   if(key==='GOOGLE_WORKSPACE'&&(input.emailDone??removal.emailDone)==='DELETED'&&removal.emailAfter==='FORWARD')throw new BadRequestException(FORWARDING_NOT_DELETED);
   if(input.emailDone)removal.emailDone=input.emailDone;
   const ticked=removal.ringCentralOff;
   if(input.ringCentralOff)removal.ringCentralOff=ringCentralParts(input.ringCentralOff);
   // An older page (before section 40) completes RingCentral by saying what happened to the number, as it did then.
   const olderPage=key==='RINGCENTRAL'&&!!input.numberOutcome&&!input.ringCentralOff;
   if(olderPage&&input.status==='COMPLETED')removal.numberOutcome=input.numberOutcome!;
   if(key==='GOOGLE_WORKSPACE'&&input.status==='COMPLETED'&&removal.profile.companyEmail&&!emailHandedOver(removal.profile,removal.profile.companyEmail)&&!removal.emailDone)throw new BadRequestException('Choose what you did with the account first.');
   // Section 88: completed only once each email at another company is recorded. A step completed before stays so when its notes change.
   if(key==='GOOGLE_WORKSPACE'&&input.status==='COMPLETED'&&task.status!=='COMPLETED'&&emailsLeft(removal,await otherEmails(em,removal)).others.length)throw new BadRequestException(RECORD_EMAILS_FIRST);
   // Section 95: asked for when the step becomes Completed; one completed before stays so when its notes change.
   const refusal=key==='RINGCENTRAL'&&removal.profile.ringCentralNumber&&!numberHandedOver(removal.profile,removal.profile.ringCentralNumber)&&!olderPage?ringCentralRefusal({was:task.status,now:input.status},ticked,removal.ringCentralOff):null;
   if(refusal)throw new BadRequestException(refusal);
   // Section 95: and only once each number at another company is recorded. A page that doesn't show them is told to reload.
   if(key==='RINGCENTRAL'&&input.status==='COMPLETED'&&task.status!=='COMPLETED'&&numbersLeft(removal,await otherNumbers(em,removal),task.status).others.length)throw reload(RECORD_NUMBERS_FIRST);
   const previous=task.status;task.status=input.status;task.notes=notes;task.updatedBy=user.id;await em.save(task);
   await em.getRepository(ItRemovalActivity).save({requestId:id,actorId:user.id,event:'TASK_UPDATED',metadata:{key,previousStatus:previous,newStatus:input.status,...(input.emailDone?{emailDone:input.emailDone}:{}),...(input.ringCentralOff?{ringCentralOff:removal.ringCentralOff.join(',')}:{})}});
   const tasks=await em.getRepository(ItRemovalTask).findBy({requestId:id});
   if(tasks.length>0&&tasks.every(removalTaskDone)){
    if(seatsLeft)throw new BadRequestException(RECORD_SEATS_FIRST);
    // Section 88: their accounts at other companies become Closed or Kept, read while the removal is still open.
    await settleOtherAccounts(em,removal,user.id);
    removal.completedAt=new Date();
    // Their access is gone: their load board seats end, kept as history, and the removal keeps the list as it is now.
    await endSeatsOnLeaving(em,removal.memberId,user.id);
    removal.profile={...removal.profile,seats:await removalSeats(em,removal.memberId)};
    // The manager who marked them as left learns their access is gone.
    await em.getRepository(PortalNotification).save({recipientId:removal.managerId,requestId:null,removalId:id,kind:'IT_REMOVAL_COMPLETED'});
    await em.getRepository(ItRemovalActivity).save({requestId:id,actorId:user.id,event:'IT_REMOVAL_COMPLETED',metadata:{}});
    await queueOnboarding(em,'ONB_REMOVED',removal.memberId);
    // Section 71 part B: a forwarding rule set by hand gets a dated follow-up to remove it (never holding the removal open).
    await openFollowUps(em,removal);
   }
   removal.version+=1;await em.save(removal);return this.removalDetail(em,removal);
  });
 }
 /**
  * Section 84: IT records that it ended one of a leaver's load board seats in DAT or Truckstop. The seat ends now as having
  * left (if it is still open). A seat someone staying shares needs nothing, so it is refused. Locks the person, the seat, then
  * the removal, as every seat writer does.
  */
 async recordRemovalSeat(user:User,id:string,seatId:string,version:number){
  this.allowIt(user);await onboardingLimit(this.db,'it-task:'+user.id,120,60);
  return this.db.transaction(async em=>{
   const found=await em.getRepository(ItRemovalRequest).findOneBy({id});if(!found)throw new NotFoundException();
   await em.getRepository(DispatchMember).findOne({where:{id:found.memberId},lock:{mode:'pessimistic_write'}});
   const seat=await em.getRepository(LoadBoardSeat).findOne({where:{id:seatId},lock:{mode:'pessimistic_write'}});
   const removal=await em.getRepository(ItRemovalRequest).findOne({where:{id},lock:{mode:'pessimistic_write'}});if(!removal)throw new NotFoundException();
   if(removal.completedAt)throw new ConflictException('This removal is finished and cannot be changed.');
   if(removal.cancelledAt)throw new ConflictException('This removal was cancelled: the dispatcher is staying.');
   if(removalScheduled(removal,usDay('latest')))throw new BadRequestException('They’re still working: record their seats from their last day.');
   if(removal.version!==version)throw new ConflictException('This request changed. Reload before saving.');
   const gone='This seat is no longer on the list: it was moved or ended on their page. Reload.';
   // Only this person's seat, and only one the removal lists now (never a seat from an earlier leaving).
   if(!seat||seat.memberId!==removal.memberId)throw new NotFoundException(gone);
   const view=(await removalSeatViews(em,removal.memberId)).find(item=>item.id===seat.id);if(!view)throw new NotFoundException(gone);
   if((await recordedSeats(em,id)).has(seat.id))throw new ConflictException('This seat is already recorded.');
   const provider=PROVIDER_LABELS[view.provider];
   if(!seatToRecord(view)){
    const names=view.sharedWith.map(other=>other.name);const who=names.length>1?`${names.slice(0,-1).join(', ')} and ${names[names.length-1]}`:names[0];
    throw new ConflictException(`${who} now also ${names.length>1?'use':'uses'} this sign-in, so leave it as it is in ${provider}. If you already removed the user there, add it back for ${who}. Then reload: a shared seat needs nothing more here.`);
   }
   await endSeatAsLeft(em,seat.id,user.id);
   await em.getRepository(ItRemovalActivity).save({requestId:id,actorId:user.id,event:'SEAT_RECORDED',metadata:{seatId:seat.id,provider:view.provider,account:view.account}});
   removal.version+=1;await em.save(removal);return this.removalDetail(em,removal);
  });
 }
 /**
  * Section 88: what IT did by hand with one of a leaver's emails at another company, or that a kept one's password was changed.
  * Recorded once for the address as it is now; a by-hand record can be changed until the step is completed.
  */
 async recordOtherEmail(user:User,id:string,accountId:string,input:OtherEmailDto){
  this.allowIt(user);await onboardingLimit(this.db,'it-task:'+user.id,120,60);
  return this.db.transaction(async em=>{
   const removal=await lockOtherEmail(em,id,accountId);if(!removal)throw new NotFoundException();
   if(removal.completedAt)throw new ConflictException('This removal is finished and cannot be changed.');
   if(removal.cancelledAt)throw new ConflictException('This removal was cancelled: the dispatcher is staying.');
   const row=(await otherEmails(em,removal)).find(item=>item.id===accountId);if(!row)throw new NotFoundException();
   if(removalScheduled(removal,usDay('latest')))throw new BadRequestException('They’re still working: record what you did from their last day.');
   const changed=()=>new ConflictException({message:'This request changed. Reload before saving.',reason:'RELOAD'});
   if(removal.version!==input.version)throw changed();
   const task=await em.getRepository(ItRemovalTask).findOneBy({requestId:id,key:'GOOGLE_WORKSPACE'});
   if(!task||task.status==='COMPLETED')throw new ConflictException('This removal has no open Google Workspace step.');
   const {outcome}=input,done=row.done;
   if(outcome==='PASSWORD_CHANGED'){if(done||!row.keepers.length)throw changed();}
   else if(outcome==='PASSWORD_NOT_CHANGED'){if(done?.did!=='PASSWORD_CHANGED')throw changed();}
   // What a Google button did stands; a by-hand record may be changed.
   else if(done&&(done.by==='GOOGLE'||done.did==='PASSWORD_CHANGED'))throw changed();
   else if(!done&&row.keepers.length&&!mayCloseShared(row.keepers))throw new ConflictException({message:keptMessage(row.keepers),reason:'RELOAD'});
   if(done?.did===outcome)return this.removalDetail(em,removal);
   await saveOtherEmail(em,removal,user.id,{accountId,company:row.company,changes:(await addressChanges(em,removal.memberId)).get(accountId)??0,result:outcome==='PASSWORD_NOT_CHANGED'?'UNDONE':'DONE',by:'HAND',did:outcome==='PASSWORD_NOT_CHANGED'?null:outcome});
   return this.removalDetail(em,removal);
  });
 }
 /** Section 95: every part IT has turned off by hand for one number at another company. It can be changed until the step is completed. */
 async recordOtherNumber(user:User,id:string,accountId:string,input:OtherNumberDto){
  this.allowIt(user);await onboardingLimit(this.db,'it-task:'+user.id,120,60);
  return this.db.transaction(async em=>{
   const reload=(message:string)=>new ConflictException({message,reason:'RELOAD'});
   const removal=await lockOtherEmail(em,id,accountId);if(!removal)throw new NotFoundException();
   if(removal.completedAt)throw reload('This removal is finished and cannot be changed.');
   if(removal.cancelledAt)throw reload('This removal was cancelled: the dispatcher is staying.');
   // Before the row is looked for: an account closed or left without a number meanwhile is a page to reload, not a missing one.
   const row=(await otherNumbers(em,removal)).find(item=>item.id===accountId);
   if(!row){if(removal.version!==input.version)throw reload('This request changed. Reload before saving.');throw new NotFoundException();}
   if(removalScheduled(removal,usDay('latest')))throw new BadRequestException('They’re still working: record what you did from their last day.');
   if(removal.version!==input.version)throw reload('This request changed. Reload before saving.');
   const task=await em.getRepository(ItRemovalTask).findOneBy({requestId:id,key:'RINGCENTRAL'});
   if(!task||task.status==='COMPLETED')throw reload('This removal has no open RingCentral step.');
   if(row.kept)throw reload('This number goes to someone staying, so it stays open.');
   const off=ringCentralParts(input.ringCentralOff);
   if(off.join()!==row.off.join())await saveOtherNumber(em,removal,user.id,row,off);
   return this.removalDetail(em,removal);
  });
 }
 // ── Leave (section 35): suspending someone's accounts while they're away, and restoring them ──
 private async leaveDetail(em:EntityManager,request:ItLeaveRequest){
  const tasks=await em.getRepository(ItLeaveTask).findBy({requestId:request.id});
  const activity=await em.getRepository(ItLeaveActivity).find({where:{requestId:request.id},order:{createdAt:'ASC'}});
  const [names]=await em.query(`SELECT (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = $1) AS manager, (SELECT "leftAt" IS NOT NULL FROM dispatch_members WHERE id = $2) AS left,
   (SELECT "endedHow" FROM member_leaves WHERE id = $3) AS "leaveEnded"`,[request.managerId,request.memberId,request.leaveId]);
  const shared=await sharedSignIns(em,request.memberId,{dat:request.profile.datEmail??null,truckstop:request.profile.truckstopEmail??null});
  // A restore says who suspended (the last suspend task IT completed) and whether a lead's sign-in waits in Sign-ins (ItRestoreScreen).
  const [suspended]=request.kind==='RESTORE'?await em.query(`SELECT u."firstName" || ' ' || u."lastName" AS by, t."updatedAt" AS at FROM it_leave_tasks t JOIN it_leave_requests r ON r.id = t."requestId" AND r.kind = 'SUSPEND' AND r."leaveId" = $1
    LEFT JOIN users u ON u.id = t."updatedBy" WHERE t.status = 'COMPLETED' ORDER BY t."updatedAt" DESC LIMIT 1`,[request.leaveId]):[];
  const [signIn]=request.kind==='RESTORE'&&request.profile.teamLead?await em.query(`SELECT kind FROM team_lead_sign_ins WHERE "memberId" = $1 AND "doneAt" IS NULL AND "cancelledAt" IS NULL LIMIT 1`,[request.memberId]):[];
  const photos=await photoPresence(em,request.memberId);
  return {photos,sharedSignIns:shared,seats:await memberSeats(em,request.memberId,true).then(rows=>rows.filter(row=>row.status!=='ENDED')),request:{...request,status:itStatus(request,tasks),scheduled:this.leaveScheduled(request),managerName:names.manager as string|null,suspended:suspended?{by:suspended.by as string|null,at:new Date(suspended.at).toISOString()}:null,signInWaiting:!!signIn,leaveEnded:names.leaveEnded as string|null},
   tasks:LEAVE_CHECKLIST.flatMap(template=>{const task=tasks.find(item=>item.key===template.key);return task?[{...task,label:template.label,description:request.kind==='SUSPEND'?template.suspend:template.restore,optional:!!template.optional}]:[];}),activity};
 }
 /** Suspending waits for the first day away: IT plans before then, but nothing is suspended while they're still working. */
 private leaveScheduled(request:Pick<ItLeaveRequest,'kind'|'dueOn'|'completedAt'>){return request.kind==='SUSPEND'&&!request.completedAt&&request.dueOn>usDay('latest');}
 async getLeave(user:User,id:string){
  this.allowRead(user);const request=await this.db.getRepository(ItLeaveRequest).findOneBy({id});if(!request)throw new NotFoundException();
  return {...await this.leaveDetail(this.db.manager,request),canOpenMember:this.canOpenMember(user)};
 }
 async leaveTask(user:User,id:string,key:string,input:TaskUpdateDto){
  this.allowIt(user);await onboardingLimit(this.db,'it-task:'+user.id,120,60);
  const template=LEAVE_CHECKLIST.find(item=>item.key===key);if(!template)throw new NotFoundException();
  if(input.status==='NOT_NEEDED'&&!template.optional)throw new BadRequestException('Only business software can be marked not needed.');
  return this.db.transaction(async em=>{
   const request=await em.getRepository(ItLeaveRequest).findOne({where:{id},lock:{mode:'pessimistic_write'}});if(!request)throw new NotFoundException();
   if(request.completedAt)throw new ConflictException('This checklist is finished and cannot be changed.');
   if(request.cancelledAt)throw new ConflictException('This checklist was stopped: their leave ended before it was finished.');
   if(this.leaveScheduled(request)&&(input.status==='COMPLETED'||input.status==='NOT_NEEDED'))throw new BadRequestException('They’re still working: tasks can be marked completed from their first day away.');
   if(request.version!==input.version)throw new ConflictException('This request changed. Reload before saving.');
   const task=await em.getRepository(ItLeaveTask).findOneBy({requestId:id,key});if(!task)throw new NotFoundException();
   const notes=input.notes??task.notes;
   if(input.status==='BLOCKED'&&!notes.trim())throw new BadRequestException('Provide a reason for a blocked task.');
   const previous=task.status;task.status=input.status;task.notes=notes;task.updatedBy=user.id;await em.save(task);
   await em.getRepository(ItLeaveActivity).save({requestId:id,actorId:user.id,event:'TASK_UPDATED',metadata:{key,previousStatus:previous,newStatus:input.status}});
   // Load board seats follow Business software (section 48): suspended for this leave when IT completes it, and on the restore
   // checklist only the seats this leave suspended come back. Each change is in their history as IT's.
   // IT setting the suspend back from Completed gives the seats back too.
   if(key==='BUSINESS_SOFTWARE'&&request.kind==='SUSPEND'&&previous==='COMPLETED'&&input.status!=='COMPLETED')await resumeLeaveSeats(em,request.memberId,user.id,request.leaveId);
   if(key==='BUSINESS_SOFTWARE'&&input.status==='COMPLETED'&&previous!=='COMPLETED'){
    const changed:{id:string}[]=request.kind==='SUSPEND'
     ?(await em.query(`UPDATE member_load_board_seats SET status = 'SUSPENDED', "suspendedAt" = now(), "suspendedByLeaveId" = $2, version = version + 1, "updatedAt" = now() WHERE "memberId" = $1 AND status = 'ACTIVE' RETURNING id`,[request.memberId,request.leaveId]))[0]
     :(await em.query(`UPDATE member_load_board_seats SET status = 'ACTIVE', "suspendedAt" = NULL, "suspendedByLeaveId" = NULL, version = version + 1, "updatedAt" = now() WHERE "memberId" = $1 AND status = 'SUSPENDED' AND "suspendedByLeaveId" = $2 RETURNING id`,[request.memberId,request.leaveId]))[0];
    for(const seat of changed)await em.query(`INSERT INTO dispatch_events ("memberId", event, "actorId", metadata) VALUES ($1, 'SEAT_CHANGED', $2, $3)`,[request.memberId,user.id,{action:request.kind==='SUSPEND'?'SUSPEND':'RESUME',seatId:seat.id,leave:true}]);
   }
   const tasks=await em.getRepository(ItLeaveTask).findBy({requestId:id});
   if(tasks.length>0&&tasks.every(leaveTaskDone)){
    request.completedAt=new Date();
    // Whoever recorded the leave learns IT is done; the person on leave is never messaged.
    await em.getRepository(PortalNotification).save({recipientId:request.managerId,requestId:null,removalId:null,leaveRequestId:id,kind:request.kind==='SUSPEND'?'IT_SUSPEND_COMPLETED':'IT_RESTORE_COMPLETED'});
    await em.getRepository(ItLeaveActivity).save({requestId:id,actorId:user.id,event:request.kind==='SUSPEND'?'IT_SUSPEND_COMPLETED':'IT_RESTORE_COMPLETED',metadata:{}});
   }
   request.version+=1;await em.save(request);return this.leaveDetail(em,request);
  });
 }
 async unreadCount(user:User){
  if(user.status!==UserStatus.ACTIVE||!NOTICE_ROLES.includes(user.role))throw new ForbiddenException();
  return this.db.getRepository(PortalNotification).countBy({recipientId:user.id,readAt:IsNull()});
 }
 async notifications(user:User){
  if(user.status!==UserStatus.ACTIVE||!NOTICE_ROLES.includes(user.role))throw new ForbiddenException();
  // A setup notice belongs to the request's current manager; a removal notice to whoever marked the dispatcher as left.
  const result=await this.db.getRepository(PortalNotification).createQueryBuilder('n')
   .leftJoin(ItOnboardingRequest,'r','r.id=n.requestId').leftJoin(ItRemovalRequest,'m','m.id=n.removalId').leftJoin(ItLeaveRequest,'l','l.id=n.leaveRequestId').leftJoin(ItAccountRequest,'q','q.id=n.accountRequestId')
   // A load board seat request IT finished or couldn't do (section 48): status says which.
   .leftJoin('load_board_seat_requests','s','s.id = n."seatRequestId"').leftJoin('dispatch_members','sd','sd.id = s."memberId"')
   // A Safety notice (section 59) names a driver; it was written for this recipient.
   .leftJoin('drivers','dv','dv.id = n."driverId"')
   .where('n.recipientId = :owner AND (r.managerId = :owner OR m.id IS NOT NULL OR l.id IS NOT NULL OR q.id IS NOT NULL OR s.id IS NOT NULL OR dv.id IS NOT NULL)',{owner:user.id})
   .addSelect('r.applicationId','applicationId').addSelect('coalesce(m.memberId, r.memberId, l.memberId, q.memberId, s."memberId")','memberId').addSelect("coalesce(r.profile->>'proposedDisplayName', m.profile->>'displayName', l.profile->>'displayName', q.profile->>'displayName', sd.\"firstName\" || ' ' || sd.\"lastName\", dv.\"firstName\" || ' ' || dv.\"lastName\")",'displayName')
   .addSelect('s.status','seatStatus').addSelect('s.kind','seatKind')
   .orderBy('n.createdAt','DESC').addOrderBy('n.id','ASC').limit(50).getRawAndEntities();
  const unread=await this.db.getRepository(PortalNotification).countBy({recipientId:user.id,readAt:IsNull()});
  return {items:result.entities.map((notification,index)=>({...notification,applicationId:result.raw[index].applicationId as string|null,memberId:result.raw[index].memberId as string|null,displayName:result.raw[index].displayName as string|null,seat:result.raw[index].seatStatus?{status:result.raw[index].seatStatus as string,kind:result.raw[index].seatKind as string}:null})),unread};
 }
 async readNotification(user:User,id:string){
  if(user.status!==UserStatus.ACTIVE||!NOTICE_ROLES.includes(user.role))throw new ForbiddenException();
  await onboardingLimit(this.db,'notification-read:'+user.id,60,60);
  const notification=await this.db.getRepository(PortalNotification).findOneBy({id,recipientId:user.id});if(!notification)throw new NotFoundException();
  if(!notification.readAt)await this.db.getRepository(PortalNotification).update(id,{readAt:new Date()});return {read:true};
 }
 /** Mark all as read (section 44): only the person's own unread notices; nothing else changes. Says how many. */
 async readAllNotifications(user:User){
  if(user.status!==UserStatus.ACTIVE||!NOTICE_ROLES.includes(user.role))throw new ForbiddenException();
  await onboardingLimit(this.db,'notification-read-all:'+user.id,20,60);
  const result=await this.db.getRepository(PortalNotification).update({recipientId:user.id,readAt:IsNull()},{readAt:new Date()});
  return {marked:result.affected??0};
 }
}
