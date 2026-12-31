import { businessMorning, overdueRemovals } from '../updates/overdue';
import { datedDueSql } from '../it/due';
import { keptAccounts } from '../it/other-emails';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { photoSummary } from '../documents/member-photos';
import { askForMoveAccounts } from '../company-accounts/account-requests';
import { accountsCard as accountsCardOf } from './account-lines';
import { askSeatChanges, memberSeatRequests, seatChangesFor } from '../load-boards/requests';
import { phoneKey } from '../onboarding/already-here';
import { memberCompanyAccounts, removalCompanyAccounts } from '../company-accounts/accounts';
import { memberSeats, seatEmailsSql } from '../load-boards/seats';
import { memberHistory } from './history';
import { DataSource, EntityManager, IsNull, MoreThanOrEqual, QueryFailedError } from 'typeorm';
import type { User } from '../users/user.entity';
import { JobTitle, listNameKey, Mc } from '../lists/lists.entity';
import { everyRecord } from '../users/user.entity';
import { AddContactDto, ChangeLastDayDto, CreateTeamDto, LeaveMemberDto, LeavingReasonDto, NoticeActionDto, MoveMemberDto, PlaceMemberDto, ReassignSupportDto, StartDateDto, SupportTypeDto, UpdateMemberDto, UpdateTeamDto, validPhone } from './dispatch.dto';
import { DispatchEvent, DispatchEventType, DispatchMember, type LeavingCategory, type LeavingDecision, ExistingMemberRecord, MemberAssignment, MemberContact, MemberNotice, MemberStartDateChange, MemberSupportLink, NO_MC, positionLabel, PromotionRequest, Team } from './dispatch.entity';
import { ApplicationActivity, Invitation } from '../onboarding/entities';
import { sharedSignIns } from './account-details';
import { lastDaySql, lockCatchUpLinks, lockTeam, memberPlace, onLeave, onLeaveUntilSql, onNotice, paperworkTimeEnded, supportedDispatcher, supportedTeam } from './create-member';
import { addDays, usDay } from '../safety/screening-rules';
import { ItRemovalActivity, ItRemovalRequest, ItRemovalTask, mainEmailHandedOverSql, removalScheduled } from '../it/it.entity';
import { DriverAssignment } from '../safety/safety.entity';
import { NotificationsService } from '../updates/notifications.service';
import { checkEmailChoice, createRemoval, lockSetupRequests, removalTaskKeys, sameSetups, setupAccounts } from '../it/removal';
import { createSupportItRequest } from '../it/support-setup';
import { SupportItItem } from '../it/it.entity';
import { setRunsLoadRecoveries } from '../users/run-recoveries';
import { User as UserEntity, UserStatus } from '../users/user.entity';
import { companyEmailSql, lockAccount, syncSignIns, turnOffAccount } from './lead-sign-in';
import { applicationDetails, currentDetails, lockForRename, MemberDetailsService, renameMember } from './corrections';
import { LeaveService } from './leave.service';
import { PaperScansService } from './paper-scans';
import { memberRowsSql } from './member-list';
import { checkHandOver, mainNumberHandedOverSql, memberSharing, sharingOnLeft } from './shared-accounts';
import { BringBackService, memberReturns, WITH_LEAVING_MS } from './bring-back';
import { queueOnboarding } from '../updates/onboarding-group';
import { unfinishedJobRun } from '../health/job-runs';

const STALE = 'Someone else changed this record. Reload and try again.';
/**
 * Who last corrected each field, and when, for "Corrected by … on …". A name change (section 45) isn't a correction of what they
 * sent: the Names card says since when and by whom instead, and the earlier corrections of the name stay as they were.
 */
function correctedFields(corrections: { changes: { field: string }[]; createdAt: Date; correctedBy: string; kind?: string | null }[]) {
 const latest: Record<string, { by: string; at: Date }> = {}, renamed = new Set<string>();
 for (const correction of corrections) for (const { field } of correction.changes) {
  if (correction.kind) { renamed.add(field); continue; }
  if (!renamed.has(field)) latest[field] ??= { by: correction.correctedBy, at: correction.createdAt };
 }
 return latest;
}
const NOTICE_MAX_DAYS = 90, LEAVING_LOCK = 42002036;
// A date picked in the form is stored at midday UTC, so it shows as the same calendar day in every US time zone.
// A change dated the same day as the period it ends starts at that period's start: a date picked in a form is midday UTC,
// while an approval or earlier change that same day may have a later time. Anything clearly earlier is refused.
export function notBefore(date: Date, previous: Date, message: string) {
 if (date.getTime() > previous.getTime()) return date;
 // One millisecond after: the database keeps microseconds that a JavaScript date would round down to before the start.
 if (previous.getTime() - date.getTime() <= 36 * 3600_000) return new Date(previous.getTime() + 1);
 throw new BadRequestException(message);
}
export function day(value: string) {
 const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value);
 if (Number.isNaN(date.getTime())) throw new BadRequestException('Choose a valid date.');
 if (date.getTime() > Date.now() + 36 * 3600_000) throw new BadRequestException('The date can’t be in the future.');
 return date;
}

/**
 * Teams and dispatch members (records only, no login). Dispatch managers and administrators see and manage all of
 * them. Where a member works is history: a move closes the open assignment and opens a new one, never overwriting.
 * A team lead must be an active dispatcher currently in that team; leaving or moving out of the team clears the lead.
 */
@Injectable()
export class DispatchService {
 private readonly logger = new Logger('Dispatch');
 constructor(private readonly db: DataSource, private readonly alerts: NotificationsService, private readonly details: MemberDetailsService, private readonly leaves: LeaveService, private readonly scans: PaperScansService, private readonly bringBack: BringBackService) {}

 async teams(status: 'ACTIVE' | 'ARCHIVED' | 'ALL' = 'ALL') {
  const items: Record<string, unknown>[] = await this.db.query(`SELECT t.id, t.name, t.version, t."archivedAt" IS NOT NULL AS archived,
    json_build_object('id', m.id, 'name', m.name) AS mc,
    CASE WHEN l.id IS NULL THEN NULL ELSE json_build_object('id', l.id, 'name', l."firstName" || ' ' || l."lastName") END AS lead,
    (SELECT count(*)::integer FROM member_assignments a JOIN dispatch_members d ON d.id = a."memberId" WHERE a."teamId" = t.id AND a."endedAt" IS NULL AND d.status = 'ACTIVE') AS members,
    (SELECT count(*)::integer FROM member_assignments a JOIN dispatch_members d ON d.id = a."memberId" WHERE a."teamId" = t.id AND a."endedAt" IS NULL AND d.status = 'ONBOARDING') AS onboarding,
    (SELECT count(*)::integer FROM member_support_links l JOIN dispatch_members d ON d.id = l."supportId" WHERE l."teamId" = t.id AND l."endedAt" IS NULL AND d.status <> 'LEFT') AS "wholeTeam",
    (SELECT count(*)::integer FROM member_support_links l JOIN dispatch_members d ON d.id = l."supportId" WHERE l."endedAt" IS NULL AND d.status <> 'LEFT' AND (l."teamId" = t.id
      OR l."dispatcherId" IN (SELECT a."memberId" FROM member_assignments a WHERE a."teamId" = t.id AND a."endedAt" IS NULL))) AS helpers
   FROM teams t JOIN mcs m ON m.id = t."mcId" LEFT JOIN dispatch_members l ON l.id = t."leadMemberId"
   WHERE ($1 = 'ALL' OR ($1 = 'ACTIVE') = (t."archivedAt" IS NULL)) ORDER BY m."nameKey", t."nameKey"`, [status]);
  const [counts] = await this.db.query(`SELECT count(*) FILTER (WHERE "archivedAt" IS NULL)::integer AS active, count(*) FILTER (WHERE "archivedAt" IS NOT NULL)::integer AS archived FROM teams`);
  return { items, counts };
 }

 /**
  * One team as it's built, for its page (designed as an org chart and approved 2026-11-05): its lead, its dispatchers
  * (in IT setup too) and everyone assisting them or the whole team, each with whether they have a profile photo (the
  * plain selfie from an approved application, as the dispatcher page shows it), how many drivers a dispatcher has and
  * the last day of anyone leaving. Names and work details only.
  */
 async team(id: string) {
  const person = `d.id, d."firstName", d."lastName", d.status, d.position, d."supportType", d.version,
   (EXISTS(SELECT 1 FROM dispatcher_applications a JOIN applicant_photos p ON p."applicationId" = a.id AND p.kind = 'SELFIE' AND p."createdAt" <= a."submittedAt" WHERE a.id = d."applicationId" AND a.status = 'APPROVED')
    OR (d."applicationId" IS NULL AND EXISTS(SELECT 1 FROM member_photos mp WHERE mp."memberId" = d.id AND mp.kind = 'PROFILE' AND mp."replacedAt" IS NULL))) AS photo,
   ${lastDaySql('d')}, ${onLeaveUntilSql('d')} AS "onLeaveUntil"`;
  // The three reads don't depend on each other, so they run at once.
  const [[team], dispatchers, helpers] = await Promise.all([
   this.db.query(`SELECT t.id, t.name, t.version, t."archivedAt" IS NOT NULL AS archived, t."leadMemberId" AS "leadId", json_build_object('id', m.id, 'name', m.name, 'archived', m."archivedAt" IS NOT NULL) AS mc
    FROM teams t JOIN mcs m ON m.id = t."mcId" WHERE t.id = $1`, [id]),
   this.db.query(`SELECT ${person}, jt.name AS "jobTitle",
     (SELECT count(*)::integer FROM driver_assignments x WHERE x."memberId" = d.id AND x."endedAt" IS NULL) AS drivers,
     ${companyEmailSql()} AS "companyEmail", (SELECT u.status FROM users u WHERE u.id = d."accountUserId") AS "accountStatus"
    FROM member_assignments a JOIN dispatch_members d ON d.id = a."memberId" LEFT JOIN job_titles jt ON jt.id = d."jobTitleId" LEFT JOIN existing_member_records e ON e."memberId" = d.id
    WHERE a."teamId" = $1 AND a."endedAt" IS NULL AND d.status <> 'LEFT' ORDER BY lower(d."firstName"), lower(d."lastName")`, [id]),
   // Whoever assists the whole team or one of its current dispatchers (the same people the query above returns).
   this.db.query(`SELECT ${person}, l."dispatcherId", l."teamId" FROM member_support_links l JOIN dispatch_members d ON d.id = l."supportId"
    WHERE l."endedAt" IS NULL AND d.status <> 'LEFT' AND (l."teamId" = $1 OR l."dispatcherId" IN (SELECT a."memberId" FROM member_assignments a JOIN dispatch_members x ON x.id = a."memberId"
     WHERE a."teamId" = $1 AND a."endedAt" IS NULL AND x.status <> 'LEFT')) ORDER BY lower(d."firstName"), lower(d."lastName")`, [id]),
  ]);
  if (!team) throw new NotFoundException('This team no longer exists.');
  // The team's linked Telegram group (section 34, TelegramTeamGroupScreen): its name, who linked it and, since section 37, the latest announcement this group received.
  const [telegramGroup] = await this.db.query(`SELECT g.title, g."linkedAt", u."firstName" || ' ' || u."lastName" AS "linkedBy", g."lostAt",
    (SELECT json_build_object('id', a.id, 'createdAt', a."createdAt", 'authorName', a."authorName") FROM team_announcement_deliveries d JOIN team_announcements a ON a.id = d."announcementId"
     WHERE d."groupId" = g.id AND d.status = 'SENT' AND a."takenBackAt" IS NULL ORDER BY a."createdAt" DESC LIMIT 1) AS "latestAnnouncement" FROM telegram_groups g JOIN users u ON u.id = g."linkedBy"
   WHERE g."teamId" = $1 AND g."unlinkedAt" IS NULL`, [id]);
  return { ...team, dispatchers, helpers, telegramGroup: telegramGroup ?? null };
 }

 async createTeam(user: User, dto: CreateTeamDto) {
  return this.write(async em => {
   await this.activeMc(em, dto.mcId);
   const team = await em.getRepository(Team).save({ name: dto.name, nameKey: listNameKey(dto.name), mcId: dto.mcId });
   await this.event(em, user, 'TEAM_CREATED', { teamId: team.id }, { fields: ['name', 'mcId'] });
   return { id: team.id, version: team.version };
  });
 }

 async updateTeam(user: User, id: string, dto: UpdateTeamDto) {
  return this.write(async em => {
   // A new lead's record is locked before the team (member, then team, like move and leave), so they can't move out or
   // leave between this check and the commit.
   const candidate = dto.leadMemberId ? await em.getRepository(DispatchMember).findOne({ where: { id: dto.leadMemberId }, lock: { mode: 'pessimistic_write' } }) : null;
   const team = await em.getRepository(Team).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
   if (!team) throw new NotFoundException('This team no longer exists.');
   if (team.version !== dto.version) throw new ConflictException(STALE);
   const members = await this.teamMembers(em, id);
   const previousLead = team.leadMemberId;
   const fields: string[] = [];
   if (dto.name !== undefined && dto.name !== team.name) { team.name = dto.name; team.nameKey = listNameKey(dto.name); fields.push('name'); }
   if (dto.mcId !== undefined && dto.mcId !== team.mcId) {
    if (members.length) throw new ConflictException(members.some(row => row.position === 'DISPATCHER') ? 'Move this team’s dispatchers first; a team keeps its MC while it has dispatchers.' : 'Change who this team’s supports and updaters assist first; a team keeps its MC while they assist it.');
    await this.activeMc(em, dto.mcId); team.mcId = dto.mcId; fields.push('mcId');
   }
   if (dto.leadMemberId !== undefined && dto.leadMemberId !== team.leadMemberId) {
    const placed = candidate && await em.getRepository(MemberAssignment).existsBy({ memberId: candidate.id, teamId: id, endedAt: IsNull() });
    if (dto.leadMemberId && !(placed && candidate.position === 'DISPATCHER' && candidate.status === 'ACTIVE'))
     throw new BadRequestException('The team lead must be an active dispatcher in this team.');
    if (dto.leadMemberId && await onNotice(em, dto.leadMemberId)) throw new ConflictException('This dispatcher is leaving, so they can’t become the team lead.');
    if (dto.leadMemberId && dto.leadMemberId !== team.leadMemberId && await onLeave(em, dto.leadMemberId)) throw new ConflictException('This dispatcher is on leave. Choose a lead once they’re back.');
    team.leadMemberId = dto.leadMemberId; fields.push('leadMemberId');
   }
   const archive = dto.archived === undefined || dto.archived === (team.archivedAt !== null) ? null : dto.archived;
   if (archive) {
    if (members.length) throw new ConflictException(members.some(row => row.position === 'DISPATCHER') ? 'A team can only be archived once it has no dispatchers.' : 'People assist this whole team. Change who they assist first.');
    team.archivedAt = new Date(); team.leadMemberId = null;
   } else if (archive === false) { await this.activeMc(em, team.mcId); team.archivedAt = null; }
   if (!fields.length && archive === null) return { id, version: team.version };
   team.version += 1;
   await em.getRepository(Team).save(team);
   if (fields.length) await this.event(em, user, 'TEAM_UPDATED', { teamId: id }, { fields });
   if (archive !== null) await this.event(em, user, archive ? 'TEAM_ARCHIVED' : 'TEAM_RESTORED', { teamId: id }, {});
   // On the people too (section 38), so each one's History says when they started or stopped leading.
   if (previousLead !== team.leadMemberId) {
    if (previousLead) await this.event(em, user, 'TEAM_LEAD_CLEARED', { memberId: previousLead, teamId: id }, { why: archive ? 'archived' : 'changed' });
    if (team.leadMemberId) await this.event(em, user, 'TEAM_LEAD_SET', { memberId: team.leadMemberId, teamId: id }, {});
   }
   // A new lead needs a sign-in, and someone who stops leading but stays on is turned off; IT or an administrator does both.
   if (previousLead !== team.leadMemberId) await syncSignIns(em, [previousLead, team.leadMemberId], user.id);
   return { id, version: team.version };
  });
 }

 async members(status: 'ONBOARDING' | 'ACTIVE' | 'ON_LEAVE' | 'LEFT' | 'ALL' = 'ALL') {
  const items: Record<string, unknown>[] = await this.db.query(`${memberRowsSql()}
   WHERE ($1 = 'ALL' OR d.status = $1 OR ($1 = 'ON_LEAVE' AND lv.id IS NOT NULL)) ORDER BY lower(d."firstName"), lower(d."lastName") LIMIT 1000`, [status, usDay('earliest'), usDay('latest')]);
  const [counts] = await this.db.query(`SELECT count(*) FILTER (WHERE status = 'ONBOARDING')::integer AS onboarding, count(*) FILTER (WHERE status = 'ACTIVE')::integer AS active, count(*) FILTER (WHERE status = 'LEFT')::integer AS left,
   count(*) FILTER (WHERE EXISTS(SELECT 1 FROM member_leaves l WHERE l."memberId" = dispatch_members.id AND l."endedAt" IS NULL))::integer AS "onLeave" FROM dispatch_members`);
  return { items, counts };
 }

 /**
  * Everything a manager needs about one dispatcher: where they work and their history, the approved application details
  * (the latest submitted revision), the company accounts and IT progress, signed documents, the profile photo and
  * contacts staff added, and the onboarding timeline (event names and times only). Every dispatch manager and
  * administrator may read it (agreed 2026-10-29), while the onboarding record itself and the ID selfie stay with the
  * responsible manager and administrators.
  */
 async member(user: User, id: string) {
  const member = await this.db.getRepository(DispatchMember).findOneBy({ id });
  if (!member) throw new NotFoundException('This dispatcher record no longer exists.');
  const application = member.applicationId ? (await this.db.query(`SELECT a.id, a."invitationId", a."assignedManagerId", a."submittedAt", i.email,
    coalesce((SELECT s.fields FROM application_submissions s WHERE s."applicationId" = a.id ORDER BY s.version DESC LIMIT 1), a.fields) AS fields
   FROM dispatcher_applications a JOIN invitations i ON i.id = a."invitationId" WHERE a.id = $1 AND a.status = 'APPROVED'`, [member.applicationId]))[0] ?? null : null;
  const [history, jobTitle, leadOf, it, documents, photo, contacts, activity, returnRows] = await Promise.all([
   this.db.query(`SELECT a.id, a."startedAt", a."endedAt", a.reason, m.id AS "mcId", m.name AS mc, m."mcNumber", t.id AS "teamId", t.name AS team,
     CASE WHEN u.id IS NULL THEN NULL ELSE u."firstName" || ' ' || u."lastName" END AS "movedBy"
    FROM member_assignments a LEFT JOIN mcs m ON m.id = a."mcId" LEFT JOIN teams t ON t.id = a."teamId" LEFT JOIN users u ON u.id = a."actorId"
    WHERE a."memberId" = $1 ORDER BY a."startedAt" DESC, a."createdAt" DESC`, [id]),
   member.jobTitleId ? this.db.getRepository(JobTitle).findOneBy({ id: member.jobTitleId }) : null,
   this.db.getRepository(Team).findOneBy({ leadMemberId: id }),
   // The company accounts IT recorded and how far setup is; never IT notes or verification metadata.
   member.position === 'SUPPORT' ? this.supportSetups(id) : application ? this.db.query(`SELECT r.id, r."companyEmail", r."assignedRingCentralPhoneNumber" AS "workPhone", r."ringCentralExtension", r."datEmail", r."truckstopEmail", r."completedAt", r."cancelledAt", r."createdAt",
     count(t.id) FILTER (WHERE t.status IN ('COMPLETED','NOT_NEEDED'))::integer AS done, count(t.id)::integer AS total
    FROM it_onboarding_requests r LEFT JOIN it_onboarding_tasks t ON t."requestId" = r.id WHERE r."applicationId" = $1 AND r.purpose = 'DISPATCHER' GROUP BY r.id`, [application.id]) : [],
   application ? this.db.query(`SELECT DISTINCT ON (d.id) d.id, d.kind, d.title, d.version, s."signedAt" FROM document_signatures s JOIN company_documents d ON d.id = s."documentId"
    WHERE s."applicationId" = $1 AND s."signerRole" = 'APPLICANT' ORDER BY d.id, s."signedAt"`, [application.id]) : [],
   application ? this.db.query(`SELECT EXISTS(SELECT 1 FROM applicant_photos p WHERE p."applicationId" = $1 AND p.kind = 'SELFIE' AND p."createdAt" <= $2) AS present,
     EXISTS(SELECT 1 FROM applicant_photos p WHERE p."applicationId" = $1 AND p.kind = 'ID_SELFIE' AND p."createdAt" <= $2) AS "idPresent"`, [application.id, application.submittedAt])
    // Someone added by hand: the photos an administrator added (section 33).
    : this.db.query(`SELECT EXISTS(SELECT 1 FROM member_photos p WHERE p."memberId" = $1 AND p.kind = 'PROFILE' AND p."replacedAt" IS NULL) AS present,
     EXISTS(SELECT 1 FROM member_photos p WHERE p."memberId" = $1 AND p.kind = 'ID' AND p."replacedAt" IS NULL) AS "idPresent"`, [id]),
   this.db.query(`SELECT c.id, c.kind, c.value, c.label, c."createdAt", CASE WHEN u.id IS NULL THEN NULL ELSE u."firstName" || ' ' || u."lastName" END AS "addedBy"
    FROM member_contacts c LEFT JOIN users u ON u.id = c."addedBy" WHERE c."memberId" = $1 AND c."removedAt" IS NULL ORDER BY c."createdAt"`, [id]),
   application ? this.db.query(`SELECT id, event, "createdAt" FROM application_activity WHERE "invitationId" = $1 ORDER BY "createdAt"`, [application.invitationId]) : [],
   // A dispatcher coming back (section 41) has a setup that names them too.
   member.position === 'SUPPORT' ? [] : this.supportSetups(id),
  ]);
  const canOpenApplication = !!application && (everyRecord(user.role) || application.assignedManagerId === user.id);
  const existing = await this.existingRecord(user, id);
  // On notice or after they left: IT's removal progress (never IT notes) and what happens to their company email.
  const [removalRow] = await this.db.query(`SELECT r.id, r."dueOn"::text AS "dueOn", ${datedDueSql('r.')}::text AS "dueDay", r."completedAt", r."emailAfter", r."emailAction", r."emailDone", r."numberOutcome", r."removeNowAt", r."removeNowReason",
    -- Handed over to someone staying (section 35): kept open for them, so nothing was archived or turned off.
    CASE WHEN r.profile->'shared'->>'handOverToId' IS NULL THEN NULL ELSE r.profile->'shared'->>'handOverTo' END AS "handedOverTo",
    ${mainEmailHandedOverSql('r.profile')} AS "emailHandedOver",
    ${mainNumberHandedOverSql('r.profile')} AS "numberHandedOver",
    CASE WHEN f.id IS NULL THEN NULL ELSE f."firstName" || ' ' || f."lastName" END AS "forwardTo",
    count(t.id) FILTER (WHERE t.status IN ('COMPLETED','NOT_NEEDED'))::integer AS done, count(t.id)::integer AS total,
    coalesce(json_agg(json_build_object('key', t.key, 'status', t.status)) FILTER (WHERE t.id IS NOT NULL), '[]') AS tasks
   FROM it_removal_requests r LEFT JOIN users f ON f.id = r."forwardTo" LEFT JOIN it_removal_tasks t ON t."requestId" = r.id WHERE r."memberId" = $1 AND r."cancelledAt" IS NULL GROUP BY r.id, f.id`, [id]);
  const removal = removalRow ? { ...removalRow, scheduled: removalScheduled(removalRow, usDay('latest')) } : null;
  // The notice, the drivers with them (who must be reassigned before they leave), and earlier notices that were cancelled or moved.
  const notices: (MemberNotice & { recorder: string | null; canceller: string | null })[] = await this.db.query(`SELECT n.id, n."lastDay"::text AS "lastDay", n.reason, n.decision, n.category, n.changes, n."createdAt", n."cancelledAt", n."cancelReason", n."finishedAt",
    r."firstName" || ' ' || r."lastName" AS recorder, CASE WHEN c.id IS NULL THEN NULL ELSE c."firstName" || ' ' || c."lastName" END AS canceller
   FROM member_notices n JOIN users r ON r.id = n."recordedBy" LEFT JOIN users c ON c.id = n."cancelledBy" WHERE n."memberId" = $1 ORDER BY n."createdAt" DESC`, [id]);
  // Leave (section 35): the open leave with IT's suspend checklist, the latest restore, and earlier leaves. Never IT notes.
  const leaves: { id: string; endedAt: Date | null; startedAt: Date | null }[] = await this.db.query(`SELECT l.id, l."firstDay"::text AS "firstDay", l."backOn"::text AS "backOn", l.reason, l."emailWhileAway", l."callsWhileAway",
    l.changes, l."startedAt", l."endedAt", l."endedHow", l."createdAt", r."firstName" || ' ' || r."lastName" AS "recordedBy", CASE WHEN f.id IS NULL THEN NULL ELSE f."firstName" || ' ' || f."lastName" END AS "forwardTo"
   FROM member_leaves l JOIN users r ON r.id = l."recordedBy" LEFT JOIN users f ON f.id = l."forwardTo" WHERE l."memberId" = $1 ORDER BY l."createdAt" DESC`, [id]);
  const leaveIt: { leaveId: string; kind: string; cancelledAt: Date | null }[] = leaves.length ? await this.db.query(`SELECT q.id, q."leaveId", q.kind, q."dueOn"::text AS "dueOn", q."completedAt", q."cancelledAt",
    count(t.id) FILTER (WHERE t.status IN ('COMPLETED','NOT_NEEDED'))::integer AS done, count(t.id)::integer AS total, coalesce(json_agg(json_build_object('key', t.key, 'status', t.status)) FILTER (WHERE t.id IS NOT NULL), '[]') AS tasks
   FROM it_leave_requests q LEFT JOIN it_leave_tasks t ON t."requestId" = q.id WHERE q."memberId" = $1 GROUP BY q.id ORDER BY q."createdAt" DESC`, [id]) : [];
  const openLeave = leaves.find(row => !row.endedAt) ?? null, lastLeave = leaves[0] ?? null;
  // A dispatcher's drivers while they're away (section 34): who covers each, and any given to them since that nobody covers.
  const covers = openLeave && member.position === 'DISPATCHER' ? await this.leaves.covers(openLeave.id, id) : null;
  const leave = openLeave ? { ...openLeave, started: !!openLeave.startedAt, suspend: leaveIt.find(row => row.leaveId === openLeave.id && row.kind === 'SUSPEND' && !row.cancelledAt) ?? null, ...covers } : null;
  const restore = !openLeave && lastLeave ? leaveIt.find(row => row.leaveId === lastLeave.id && row.kind === 'RESTORE') ?? null : null;
  const openNotice = notices.find(row => !row.cancelledAt && !row.finishedAt);
  const notice = openNotice ? { id: openNotice.id, lastDay: openNotice.lastDay, reason: openNotice.reason, decision: openNotice.decision, category: openNotice.category, createdAt: openNotice.createdAt, recordedBy: openNotice.recorder, passed: openNotice.lastDay < usDay('earliest') } : null;
  const driversToReassign = member.status !== 'LEFT' ? await this.db.query(`SELECT d.id, d."firstName" || ' ' || d."lastName" AS name, a.truck FROM driver_assignments a JOIN drivers d ON d.id = a."driverId"
   WHERE a."memberId" = $1 AND a."endedAt" IS NULL ORDER BY lower(d."firstName")`, [id]) : [];
  // Who marked them as left; why is kept on the record.
  const [left] = member.status === 'LEFT' ? await this.db.query(`SELECT CASE WHEN u.id IS NULL THEN NULL ELSE u."firstName" || ' ' || u."lastName" END AS "by"
   FROM dispatch_events e LEFT JOIN users u ON u.id = e."actorId" WHERE e."memberId" = $1 AND e.event = 'MEMBER_LEFT' ORDER BY e."createdAt" DESC LIMIT 1`, [id]) : [];
  // A team lead whose sign-in is off while they're still here: staying longer or staying on doesn't turn it back on.
  const account = member.accountUserId && member.status !== 'LEFT' ? await this.db.getRepository(UserEntity).findOneBy({ id: member.accountUserId }) : null;
  // Their workspace sign-in as a team lead: waiting for IT (and for what), on or off. Managers see it; IT acts on it.
  const [signInRequest]: { kind: string }[] = member.status !== 'LEFT' ? await this.db.query(`SELECT kind FROM team_lead_sign_ins WHERE "memberId" = $1 AND "doneAt" IS NULL AND "cancelledAt" IS NULL`, [id]) : [];
  const signIn = signInRequest ? { status: 'WAITING', request: signInRequest.kind } : account ? { status: account.status === UserStatus.ACTIVE ? 'ACTIVE' : 'OFF', request: null } : null;
  const fields = (application?.fields ?? {}) as Record<string, string | undefined>;
  const current = history.find((row: { endedAt: Date | null }) => row.endedAt === null) ?? null;
  // Who a support has assisted over time (the open row is now, with that dispatcher's or team's MC and team); a dispatcher's supports now.
  const supportHistory = member.position === 'SUPPORT' ? await this.db.query(`SELECT l.id, l."startedAt", l."endedAt", l.reason, d.id AS "dispatcherId",
    CASE WHEN d.id IS NULL THEN NULL ELSE d."firstName" || ' ' || d."lastName" END AS dispatcher, d.status AS "dispatcherStatus", lt.id AS "wholeTeamId", lt.name AS "wholeTeam",
    CASE WHEN lt.id IS NOT NULL THEN lm.name WHEN a."mcId" IS NULL THEN '${NO_MC}' ELSE m.name END AS mc, coalesce(lt.name, t.name) AS team,
    CASE WHEN u.id IS NULL THEN NULL ELSE u."firstName" || ' ' || u."lastName" END AS "changedBy"
   FROM member_support_links l LEFT JOIN dispatch_members d ON d.id = l."dispatcherId" LEFT JOIN teams lt ON lt.id = l."teamId" LEFT JOIN mcs lm ON lm.id = lt."mcId" LEFT JOIN users u ON u.id = l."actorId"
   LEFT JOIN LATERAL (SELECT * FROM member_assignments a WHERE a."memberId" = d.id AND a."endedAt" IS NULL LIMIT 1) a ON true
   LEFT JOIN mcs m ON m.id = a."mcId" LEFT JOIN teams t ON t.id = a."teamId"
   WHERE l."supportId" = $1 ORDER BY l."startedAt" DESC, l."createdAt" DESC`, [id]) : [];
  const supports = member.position === 'DISPATCHER' ? await this.db.query(`SELECT s.id, s."firstName" || ' ' || s."lastName" AS name, s."supportType", s.status, l."startedAt" AS since, ${onLeaveUntilSql('s')} AS "onLeaveUntil",
    coalesce(e."periodDateKnown", true) OR (SELECT count(*) FROM member_support_links p WHERE p."supportId" = s.id) > 1 AS "sinceKnown"
   FROM member_support_links l JOIN dispatch_members s ON s.id = l."supportId" LEFT JOIN existing_member_records e ON e."memberId" = s.id WHERE l."dispatcherId" = $1 AND l."endedAt" IS NULL ORDER BY lower(s."firstName")`, [id]) : [];
  // Who changed what they're called, and when. Support or updater is no one's private detail, so the event can say which.
  const supportTypeChanges = member.position === 'SUPPORT' ? await this.db.query(`SELECT e.id, e.metadata->>'to' AS "to", e."createdAt", CASE WHEN u.id IS NULL THEN NULL ELSE u."firstName" || ' ' || u."lastName" END AS "changedBy"
   FROM dispatch_events e LEFT JOIN users u ON u.id = e."actorId" WHERE e."memberId" = $1 AND e.event = 'SUPPORT_TYPE_CHANGED' ORDER BY e."createdAt" DESC`, [id]) : [];
  // Anyone else using their load board sign-ins, so nobody closes the wrong account.
  // A support's setups: the accounts IT recorded across them (as one row, like a new dispatcher's) and the request IT is working on.
  // A dispatcher coming back (section 41): their accounts and progress read across both kinds of setup, newest first.
  const supportRows = member.position === 'SUPPORT' ? it as SupportSetupRow[] : returnRows.length ? [...returnRows, ...(it as (SupportSetupRow & { workPhone: string | null; cancelledAt: Date | null })[])
   .filter(row => !row.cancelledAt).map(row => ({ ...row, assignedRingCentralPhoneNumber: row.workPhone, items: [], requestedBy: null }))].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()) : [];
  const supportOpen = supportRows.find(row => !row.completedAt) ?? null;
  const supportAccounts = setupAccounts(supportRows);
  // Setup isn't finished while IT sets someone up again after they came back; a support's later request leaves earlier setups finished.
  const returning = supportRows.some(row => !row.completedAt && (row.purpose === 'REHIRE' || row.purpose === 'RESTORE'));
  if (supportRows.length) it.splice(0, it.length, { companyEmail: supportAccounts.companyEmail, workPhone: supportAccounts.ringCentralNumber, ringCentralExtension: supportAccounts.ringCentralExtension,
   datEmail: supportAccounts.datEmail, truckstopEmail: supportAccounts.truckstopEmail, completedAt: returning ? null : supportRows.find(row => row.completedAt)?.completedAt ?? null, cancelledAt: null,
   done: supportOpen?.done ?? supportRows[0].done, total: supportOpen?.total ?? supportRows[0].total });
  const itSetup = member.position === 'SUPPORT' ? { open: supportOpen ? { id: supportOpen.id, items: supportOpen.items, done: supportOpen.done, total: supportOpen.total, createdAt: supportOpen.createdAt, requestedBy: supportOpen.requestedBy } : null,
   finished: supportRows.filter(row => row.completedAt).length } : null;
  // Section 47: one Accounts card for everyone, each account saying where it came from (IT, a manager, a move, a restore).
  // The extension follows its number, compared by digits with or without the US 1 (phoneKey), never another line's.
  const shownNumber = it[0]?.workPhone ?? existing?.ringCentralNumber ?? null;
  const accountsCard = await accountsCardOf(this.db.manager, id, application?.id ?? null, { email: it[0]?.companyEmail ?? existing?.companyEmail ?? null, number: shownNumber,
   extension: it[0]?.ringCentralExtension ?? (!it[0]?.workPhone || phoneKey(it[0].workPhone) === phoneKey(existing?.ringCentralNumber) ? existing?.ringCentralExtension ?? null : null) });
  const signIns = { dat: it[0]?.datEmail ?? existing?.datEmail ?? null, truckstop: it[0]?.truckstopEmail ?? existing?.truckstopEmail ?? null };
  // Corrections with their values (staff only), and the record they left before coming back, or the one they came back as (section 37).
  const corrections: { changes: { field: string }[]; createdAt: Date; correctedBy: string; kind: string | null }[] = await this.details.history(this.db, id);
  const [previousRecord] = member.previousMemberId ? await this.db.query(`SELECT d.id, d."firstName" || ' ' || d."lastName" AS name, CASE WHEN e."leftDateKnown" IS FALSE THEN NULL ELSE d."leftAt" END AS "leftAt" FROM dispatch_members d LEFT JOIN existing_member_records e ON e."memberId" = d.id WHERE d.id = $1`, [member.previousMemberId]) : [];
  // Other names (section 33), each with where it was used when known: an MC, or another company typed in, and why it's kept (section 43).
  const otherNames = await this.db.query(`SELECT o.id, o.name, m.id AS "mcId", m.name AS mc, o."companyName", o.note FROM member_other_names o LEFT JOIN mcs m ON m.id = o."mcId" WHERE o."memberId" = $1 ORDER BY o."createdAt", lower(o.name), o.id`, [id]);
  const [laterRecord] = await this.db.query(`SELECT id, "firstName" || ' ' || "lastName" AS name, "joinedAt", status FROM dispatch_members WHERE "previousMemberId" = $1`, [id]);
  // Changes to the record itself (HistoryFromFileScreen): which details, names or accounts changed, from a file or by hand; never the values.
  const recordChanges = await this.db.query(`SELECT e.id, e.event, e.metadata, e."createdAt", CASE WHEN u.id IS NULL THEN NULL ELSE u."firstName" || ' ' || u."lastName" END AS "by"
   FROM dispatch_events e LEFT JOIN users u ON u.id = e."actorId" WHERE e."memberId" = $1 AND e.event IN ('EXISTING_UPDATED','NAMES_CHANGED','LEFT_DAY_RECORDED','CLOSE_ACCOUNTS_ASKED') ORDER BY e."createdAt" DESC LIMIT 100`, [id]);
  // IT requests about their company accounts that are still open (section 33): closing one, or a move's new accounts.
  const accountRequests = await this.db.query(`SELECT id, kind, "accountId", profile->>'toMc' AS "toMc", "createdAt" FROM it_account_requests WHERE "memberId" = $1 AND "completedAt" IS NULL AND "cancelledAt" IS NULL ORDER BY "createdAt"`, [id]);
  // The complete History (section 38): every change, worded, with its filter; the page shows and filters it.
  const timeline = await memberHistory(this.db, id);
  // Coming back (section 41): each undone leaving or rehire, and for someone who left whether either is offered now.
  const returns = await memberReturns(this.db, id), bringBack = member.status === 'LEFT' && member.leftAt ? await this.bringBack.summary(member) : null;
  // Section 88: who here an email IT kept open is kept for. Never sent to View only (view/dispatch-view.ts).
  const kept = await keptAccounts(this.db.manager, id), companyAccounts = (await memberCompanyAccounts(this.db.manager, id)).map(account => ({ ...account, keptBy: (kept.get(account.id) ?? []).map(({ id: keeper, name, seats }) => ({ id: keeper, name, seats })) }));
  return { timeline, returns, bringBack, recordChanges, accountRequests, accountsCard, companyAccounts, loadBoardSeats: await memberSeats(this.db.manager, id, true), seatRequests: await memberSeatRequests(this.db.manager, id),
   seatEmails: (await this.db.query(`SELECT ${seatEmailsSql('d', 'e')} AS emails FROM dispatch_members d LEFT JOIN existing_member_records e ON e."memberId" = d.id WHERE d.id = $1`, [id]))[0]?.emails ?? [], sharedSignIns: await sharedSignIns(this.db, id, signIns), sharing: await memberSharing(this.db, id), id: member.id, firstName: member.firstName, lastName: member.lastName, position: member.position, supportType: member.supportType, supportTypeChanges, status: member.status, version: member.version,
   joinedAt: member.joinedAt, leftAt: member.leftAt, applicationId: member.applicationId, jobTitle: jobTitle ? { id: jobTitle.id, name: jobTitle.name } : null,
   current, history, leadOf: leadOf ? { id: leadOf.id, name: leadOf.name } : null, accounts: it[0] ?? null, itSetup,
   // The onboarding record itself stays with its responsible manager and administrators.
   canOpenApplication, activity, supportHistory, supportOf: supportHistory.find((row: { endedAt: Date | null }) => row.endedAt === null) ?? null, supports,
   // An administrator's corrections show in place of what the application says (section 36); the application never changes.
   details: application ? { ...currentDetails(applicationDetails(fields, application.email), member.correctedDetails ?? {}),
    mcName: fields.mcName ?? null, teamLead: fields.teamLead ?? null, jobTitle: fields.jobTitle ?? null, submittedAt: application.submittedAt } : null,
   corrections, correctedFields: correctedFields(corrections), previousRecord: previousRecord ?? null, laterRecord: laterRecord ?? null,
   leave, restore, leaveHistory: leaves.filter(row => row.endedAt),
   otherNames, existing, documents, photo: !!photo[0]?.present, idPhoto: !!photo[0]?.idPresent, handPhotos: application ? null : await photoSummary(this.db, id), contacts, removal, leftReason: member.leftReason, leftDecision: member.leftDecision, leftCategory: member.leftCategory, leftBy: left?.by ?? null, notice, driversToReassign, signInOff: account?.status === UserStatus.INACTIVE, signIn,
   noticeHistory: notices.filter(row => row.cancelledAt || row.changes.length).map(row => ({ id: row.id, lastDay: row.lastDay, reason: row.reason, recordedBy: row.recorder, createdAt: row.createdAt, cancelledAt: row.cancelledAt, cancelledBy: row.canceller, cancelReason: row.cancelReason, changes: row.changes.map(({ from, to, reason, at }) => ({ from, to, reason, at })) })) };
 }

 async addContact(user: User, id: string, dto: AddContactDto) {
  const value = dto.kind === 'EMAIL' ? dto.value.toLowerCase() : dto.value;
  if (dto.kind === 'PHONE' && !validPhone(value)) throw new BadRequestException('Use 7–15 digits; international formatting is accepted.');
  return this.write(async em => {
   const member = await em.getRepository(DispatchMember).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
   if (!member) throw new NotFoundException('This dispatcher record no longer exists.');
   if (await em.getRepository(MemberContact).countBy({ memberId: id, removedAt: IsNull() }) >= 10) throw new BadRequestException('A dispatcher can have up to 10 added contacts. Remove one first.');
   try {
    const contact = await em.getRepository(MemberContact).save({ memberId: id, kind: dto.kind, value, label: dto.label || null, addedBy: user.id });
    await this.event(em, user, 'CONTACT_ADDED', { memberId: id }, { kind: dto.kind, labelled: !!dto.label });
    return { id: contact.id };
   } catch (error) {
    if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') throw new ConflictException(`This ${dto.kind === 'EMAIL' ? 'email' : 'phone number'} is already on the record.`);
    throw error;
   }
  });
 }

 async removeContact(user: User, id: string, contactId: string) {
  return this.write(async em => {
   const contact = await em.getRepository(MemberContact).findOne({ where: { id: contactId, memberId: id, removedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
   if (!contact) throw new NotFoundException('This contact was already removed.');
   contact.removedAt = new Date(); contact.removedBy = user.id; await em.save(contact);
   await this.event(em, user, 'CONTACT_REMOVED', { memberId: id }, { kind: contact.kind });
   return { id: contactId };
  });
 }

 async move(user: User, id: string, dto: MoveMemberDto) {
  let seatAlerts: string[] = [];
  const moved = await this.write(async em => {
   // A new name (section 45) reaches their unfinished IT setups, which are locked before the member, as corrections do.
   if (dto.newName) await lockForRename(em);
   const locked = dto.newName ? await lockSetupRequests(em, id) : [];
   const member = await this.lockMember(em, id, dto.version);
   if (dto.newName) await sameSetups(em, id, locked);
   if (member.position === 'SUPPORT') throw new BadRequestException('Supports and updaters work where their dispatcher works. Change their dispatcher instead.');
   if (await onLeave(em, id)) throw new ConflictException('They’re on leave. Record their return before moving them.');
   let startedAt = day(dto.startedAt);
   const current = await em.getRepository(MemberAssignment).findOneBy({ memberId: id, endedAt: IsNull() });
   await this.activeMc(em, dto.mcId);
   const teamId = dto.teamId ?? null;
   // Teams are locked after the member and in id order (the one they join, the one they lead and may leave), so two
   // moves can't deadlock. Which team this member leads can't change meanwhile: setting a lead locks the member first.
   const led = await em.getRepository(Team).findOneBy({ leadMemberId: id });
   for (const lockId of [...new Set([teamId, led?.id].filter((value): value is string => !!value))].sort()) {
    const team = lockId === teamId ? await lockTeam(em, lockId) : await em.getRepository(Team).findOne({ where: { id: lockId }, lock: { mode: 'pessimistic_write' } });
    if (lockId === teamId && (!team || team.archivedAt || team.mcId !== dto.mcId)) throw new BadRequestException('Choose an active team of the selected MC.');
   }
   if (current && current.mcId === dto.mcId && current.teamId === teamId) throw new BadRequestException('The dispatcher already works for this MC and team.');
   // Their drivers work for the MC they work for; a manager moves the drivers first.
   if (current?.mcId !== dto.mcId && await em.getRepository(DriverAssignment).existsBy({ memberId: id, endedAt: IsNull() }))
    throw new ConflictException('This dispatcher still has drivers under this MC. Reassign their drivers first.');
   if (current) startedAt = notBefore(startedAt, current.startedAt, 'The move can’t start before the current MC and team did.');
   // Someone approved with no MC yet gets their first MC and team here: not before they joined.
   else startedAt = notBefore(startedAt, member.joinedAt, 'The move can’t start before they joined.');
   if (current) { current.endedAt = startedAt; await em.save(current); }
   await em.getRepository(MemberAssignment).save({ memberId: id, mcId: dto.mcId, teamId, startedAt, reason: dto.reason, actorId: user.id });
   const leadCleared = await this.clearLead(em, user, id, teamId, 'moved');
   if (leadCleared) await syncSignIns(em, [id], user.id);
   // Their new name at the new MC, before IT is asked for accounts there: the old one is kept as an other name at the MC they leave.
   if (dto.newName) {
    if (current?.mcId === dto.mcId) throw new BadRequestException('A new name comes with a move to another MC. Use Change name instead.');
    await renameMember(em, member, { ...dto.newName, kind: 'NEW', place: { mcId: current?.mcId ?? null, companyName: null }, reason: dto.reason, context: 'MOVE', on: startedAt }, user.id, locked.filter(setup => !setup.completedAt));
   }
   // New accounts at the new MC go to IT; nothing on the record changes until IT finishes.
   const newAccounts = dto.accounts === 'NEW' && current?.mcId !== dto.mcId;
   if (newAccounts) {
    const mcs: { id: string; name: string }[] = await em.query(`SELECT id, name FROM mcs WHERE id = ANY($1)`, [[dto.mcId, current?.mcId].filter(Boolean)]);
    await askForMoveAccounts(em, user.id, member, mcs.find(mc => mc.id === current?.mcId) ?? null, mcs.find(mc => mc.id === dto.mcId)!, !!dto.closeKept, dto.emailAction);
   }
   // Seats on the old MC's accounts (section 48): IT gets a task for each one to move or end.
   const seatChanges = (dto.seats ?? []).filter(item => item.action === 'MOVE' || item.action === 'END');
   if (seatChanges.length) seatAlerts = await askSeatChanges(em, this.alerts, user, id, await seatChangesFor(em, id, seatChanges, dto.mcId, current?.mcId ?? null), 'MOVE');
   member.version += 1; await em.save(member);
   await this.event(em, user, 'MEMBER_MOVED', { memberId: id }, { fields: ['mcId', 'teamId'], leadCleared, ...(newAccounts ? { newAccounts: true } : {}), ...(dto.newName ? { newName: true } : {}), ...(seatChanges.length ? { seats: seatChanges.length } : {}) });
   return { id, version: member.version };
  });
  this.alerts.dispatch(seatAlerts);
  return moved;
 }

 /** Support or updater: only the name changes, so their dispatcher, MC and team stay as they are. */
 async setSupportType(user: User, id: string, dto: SupportTypeDto) {
  return this.write(async em => {
   const member = await this.lockMember(em, id, dto.version);
   if (member.position !== 'SUPPORT') throw new BadRequestException('Only a support or an updater can change between the two.');
   if (member.supportType === dto.supportType) return { id, version: member.version };
   member.supportType = dto.supportType; member.version += 1; await em.save(member);
   await this.event(em, user, 'SUPPORT_TYPE_CHANGED', { memberId: id }, { fields: ['supportType'], to: dto.supportType });
   return { id, version: member.version };
  });
 }

 /**
  * The first MC and team of someone added with none. Nothing is being moved, so there's no reason to give and no period to end.
  * Without a date of its own the period follows their start date: that date when it's known, otherwise marked as not recorded.
  */
 async placeMember(user: User, id: string, dto: PlaceMemberDto) {
  return this.write(async em => {
   const member = await this.lockMember(em, id, dto.version);
   if (member.position === 'SUPPORT') throw new BadRequestException('Supports and updaters work where their dispatcher works. Change their dispatcher instead.');
   const record = await em.getRepository(ExistingMemberRecord).findOneBy({ memberId: id });
   if (!record) throw new BadRequestException('Only someone added by hand can start with no MC.');
   if (await em.getRepository(MemberAssignment).existsBy({ memberId: id })) throw new ConflictException('This dispatcher already has an MC. Move them instead.');
   await this.activeMc(em, dto.mcId);
   const teamId = dto.teamId ?? null;
   if (teamId) {
    const team = await lockTeam(em, teamId);
    if (!team || team.archivedAt || team.mcId !== dto.mcId) throw new BadRequestException('Choose an active team of the selected MC.');
   }
   const startedAt = dto.startedAt ? day(dto.startedAt) : member.joinedAt;
   if (dto.startedAt && record.startDateKnown && startedAt.getTime() < member.joinedAt.getTime() - 36 * 3600_000) throw new BadRequestException('This can’t be before their start date.');
   await em.getRepository(MemberAssignment).save({ memberId: id, mcId: dto.mcId, teamId, startedAt, reason: 'MC and team set after they were added.', actorId: user.id });
   record.periodDateKnown = !!dto.startedAt || record.startDateKnown;
   await em.save(record);
   member.version += 1; await em.save(member);
   await this.event(em, user, 'MEMBER_PLACED', { memberId: id }, { fields: ['mcId', 'teamId'], dated: !!dto.startedAt });
   return { id, version: member.version };
  });
 }

 /**
  * Adds or corrects the start date of someone added by hand. A correction needs a reason. Their first period moves with it when it
  * has no date of its own or began on their start date; it must still begin before that period ended, so a move stays as it is.
  */
 async setStartDate(user: User, id: string, dto: StartDateDto) {
  const startedAt = day(dto.startedOn);
  if (startedAt.toISOString().slice(0, 10) !== dto.startedOn) throw new BadRequestException('Choose a valid date.');
  if (dto.startedOn > usDay('latest')) throw new BadRequestException('The start date can’t be in the future.');
  if (dto.startedOn < '1980-01-01') throw new BadRequestException('This start date is too long ago.');
  return this.write(async em => {
   const member = await this.lockMember(em, id, dto.version);
   const record = await em.getRepository(ExistingMemberRecord).findOneBy({ memberId: id });
   if (!record) throw new BadRequestException('Only someone added by hand has a start date to change.');
   const previousOn = record.startDateKnown ? member.joinedAt.toISOString().slice(0, 10) : null, corrected = previousOn !== null;
   if (previousOn === dto.startedOn) return { id, version: member.version };
   if (corrected && !dto.reason) throw new BadRequestException('Say why the start date changed.');
   // Someone rehired (section 41): the start date is their first day back, so it corrects this stay only, after the day they left.
   const [rehire]: { leftAt: Date }[] = await em.query(`SELECT "leftAt" FROM member_returns WHERE "memberId" = $1 AND kind = 'REHIRE' ORDER BY "createdAt" DESC LIMIT 1`, [id]);
   if (rehire && startedAt.getTime() <= rehire.leftAt.getTime()) throw new BadRequestException(`Their first day back must be after ${rehire.leftAt.toISOString().slice(0, 10)}, when they left.`);
   const since = rehire ? MoreThanOrEqual(new Date(member.joinedAt.getTime() - WITH_LEAVING_MS)) : undefined;
   // Their first period of either kind (of this stay): someone promoted began as a support, whatever they are now.
   const link = await em.getRepository(MemberSupportLink).findOne({ where: { supportId: id, ...(since ? { startedAt: since } : {}) }, order: { startedAt: 'ASC', createdAt: 'ASC' }, lock: { mode: 'pessimistic_write' } });
   const placed = await em.getRepository(MemberAssignment).findOne({ where: { memberId: id, ...(since ? { startedAt: since } : {}) }, order: { startedAt: 'ASC', createdAt: 'ASC' }, lock: { mode: 'pessimistic_write' } });
   const first = link && placed ? (link.startedAt <= placed.startedAt ? link : placed) : link ?? placed;
   let periodMoved = false;
   if (first) {
    // An undated period belongs to their first stay, so after a rehire only a period that began on the start date moves.
    const follows = (!record.periodDateKnown && !rehire) || (record.startDateKnown && first.startedAt.toISOString().slice(0, 10) === previousOn);
    if (first.endedAt && startedAt >= first.endedAt) throw new BadRequestException(`This must be before ${first.endedAt.toISOString().slice(0, 10)}, when their first period ended.`);
    if (follows) { first.startedAt = startedAt; await em.save(first); record.periodDateKnown = true; periodMoved = true; }
    else if (startedAt > first.startedAt) throw new BadRequestException(`This can’t be after ${first.startedAt.toISOString().slice(0, 10)}, when their first period began.`);
   }
   record.startDateKnown = true; await em.save(record);
   member.joinedAt = startedAt; member.version += 1; await em.save(member);
   await em.getRepository(MemberStartDateChange).save({ memberId: id, startedOn: dto.startedOn, previousOn, reason: corrected ? dto.reason! : null, actorId: user.id });
   await this.event(em, user, 'START_DATE_RECORDED', { memberId: id }, { fields: ['startDate'], corrected, periodMoved });
   return { id, version: member.version };
  });
 }

 /** The IT setups that name the person (a support's or updater's, and any for coming back; none cancelled), newest first, with what was asked for and how far IT got; never IT notes. */
 private supportSetups(memberId: string): Promise<SupportSetupRow[]> {
  return this.db.query(`SELECT r.id, r.purpose, r."companyEmail", r."assignedRingCentralPhoneNumber", r."ringCentralExtension", r."datEmail", r."truckstopEmail", r."completedAt", r."createdAt",
    CASE WHEN u.id IS NULL THEN NULL ELSE u."firstName" || ' ' || u."lastName" END AS "requestedBy", coalesce(array_agg(t.key ORDER BY t.key) FILTER (WHERE t.id IS NOT NULL), '{}') AS items,
    count(t.id) FILTER (WHERE t.status IN ('COMPLETED','NOT_NEEDED'))::integer AS done, count(t.id)::integer AS total
   FROM it_onboarding_requests r LEFT JOIN users u ON u.id = r."requestedBy" LEFT JOIN it_onboarding_tasks t ON t."requestId" = r.id
   WHERE r."memberId" = $1 AND r.purpose <> 'DISPATCHER' AND r."cancelledAt" IS NULL GROUP BY r.id, u.id ORDER BY r."createdAt" DESC`, [memberId]);
 }

 /**
  * A dispatch manager asks IT to set up a company email, a RingCentral number, business software or equipment for a support
  * or updater (section 32), from their page. IT gets the setup alert after the request commits.
  */
 async askIt(user: User, id: string, dto: { items: SupportItItem[]; note?: string }) {
  let alerts: string[] = [];
  const result = await this.write(async em => {
   const request = await createSupportItRequest(em, { memberId: id, items: dto.items, note: dto.note, managerId: user.id, actorId: user.id });
   alerts = await this.alerts.queueItSetupWaiting(em, request);
   return { id: request.id };
  });
  this.alerts.dispatch(alerts);
  return result;
 }

 /**
  * Records a dispatcher's last day. Today or earlier: they leave now (drivers and supports reassigned first). A future day
  * is a notice period: they stay as they are, may be reassigned meanwhile, and the last-day job marks them as left. Someone
  * who had IT setup gets an IT removal checklist (and IT a Telegram alert) in the same transaction. The setup request is
  * locked before the member, the order IT completion uses.
  */
 async leave(user: User, id: string, dto: LeaveMemberDto) {
  checkEmailChoice(dto.emailAfter, dto.emailAction);
  // Section 62: both or neither, as the page asks; half a reason would be counted as Not categorised and its decision lost.
  if (!!dto.leftDecision !== !!dto.leftCategory) throw new BadRequestException('Choose whose decision it was and the main reason, or neither.');
  let alerts: string[] = [];
  const result = await this.write(async em => {
   // The newest setup is the one an unfinished request is cancelled from; accounts come from all of them, then what a manager recorded.
   const setups = await lockSetupRequests(em, id), setup = setups[0] ?? null;
   await lockCatchUpLinks(em, id);
   const repeated = await this.sameLeaving(em, user, id, dto);
   if (repeated) return repeated;
   const member = await this.lockMember(em, id, dto.version);
   await sameSetups(em, id, setups);
   if (await onNotice(em, id)) throw new ConflictException('This dispatcher is already leaving. Change their last day instead.');
   if (dto.handOverTo) await checkHandOver(em, id, dto.handOverTo);
   // Someone on leave who won't come back: the leave ends, nothing is restored, and IT's removal says what was suspended.
   const suspendedOnLeave = await this.leaves.endForLeaving(em, member, user.id);
   const today = usDay('latest'), lastDay = dto.leftAt.slice(0, 10), name = `${member.firstName} ${member.lastName}`;
   const place = await memberPlace(em, id);
   // A dispatcher added by hand always gets a removal; a support only when accounts were recorded for them. Someone added by hand
   // and promoted has IT setup too: what IT recorded comes first, and what a manager recorded before that still reaches IT.
   const record = await em.getRepository(ExistingMemberRecord).findOneBy({ memberId: id });
   const recorded = record && (setup || member.position === 'DISPATCHER' || record.companyEmail || record.ringCentralNumber || record.datEmail || record.truckstopEmail) ? { companyEmail: record.companyEmail, ringCentralNumber: record.ringCentralNumber, ringCentralExtension: record.ringCentralExtension, datEmail: record.datEmail, truckstopEmail: record.truckstopEmail } : undefined;
   const fromSetups = setups.length ? setupAccounts(setups) : undefined;
   const accounts = fromSetups || recorded ? { companyEmail: fromSetups?.companyEmail ?? recorded?.companyEmail ?? null, ringCentralNumber: fromSetups?.ringCentralNumber ?? recorded?.ringCentralNumber ?? null,
    ringCentralExtension: fromSetups?.ringCentralExtension ?? recorded?.ringCentralExtension ?? null, datEmail: fromSetups?.datEmail ?? recorded?.datEmail ?? null, truckstopEmail: fromSetups?.truckstopEmail ?? recorded?.truckstopEmail ?? null } : undefined;
   // Someone else's email or number they use, or theirs that others use (section 35), needs IT too, and the removal keeps the hand-over chosen now.
   // An account at another company needs IT too, also for a support with nothing else recorded (section 88).
   const sharing = await memberSharing(em, id), removes = !!setup || !!accounts || (await removalCompanyAccounts(em, id)).length > 0 || sharing.uses.length > 0 || sharing.usedBy.length > 0;
   // Read only once nothing below can refuse the request.
   const taskKeys = async () => removes ? removalTaskKeys(em, member.position, setups, accounts) : [];
   if (lastDay > today) {
    if (lastDay > addDays(today, NOTICE_MAX_DAYS)) throw new BadRequestException(`The last day can be up to ${NOTICE_MAX_DAYS} days ahead.`);
    if (setups.some(item => !item.completedAt)) throw new BadRequestException(`${member.position === 'SUPPORT' ? 'IT is still setting things up for them' : 'This dispatcher is still in IT setup'}, so their last day can’t be in the future. Choose today to cancel the setup.`);
    await em.getRepository(MemberNotice).save({ memberId: id, lastDay, reason: dto.reason, decision: dto.leftDecision ?? null, category: dto.leftCategory ?? null, recordedBy: user.id, changes: [] });
    member.version += 1; await em.save(member);
    if (removes) alerts = await createRemoval(em, this.alerts, { setup, taskKeys: await taskKeys(), accounts, position: positionLabel(member), memberId: id, name, dueOn: lastDay, scheduled: true, suspendedOnLeave, emailAfter: dto.emailAfter ?? 'SUSPEND', emailAction: dto.emailAction, actorId: user.id, handOverToId: dto.handOverTo ?? null, ...place });
    await this.event(em, user, 'NOTICE_RECORDED', { memberId: id }, { itRemoval: removes });
    await queueOnboarding(em, 'ONB_LEAVING', id);
    await syncSignIns(em, [id], user.id);
    return { id, version: member.version };
   }
   await this.requireNobodyAssigned(em, member);
   // Marked as left today: the onboarding and offboarding group hears it now (section 48).
   await queueOnboarding(em, 'ONB_LEAVING', id);
   const leftAt = day(dto.leftAt);
   // The removal cancels the newest unfinished setup; any other unfinished one leaves the queue with it.
   for (const other of setups.slice(1).filter(item => !item.completedAt)) { other.cancelledAt = new Date(); other.version += 1; await em.save(other); }
   if (removes) alerts = await createRemoval(em, this.alerts, { setup, taskKeys: await taskKeys(), accounts, position: positionLabel(member), memberId: id, name, dueOn: leftAt.toISOString().slice(0, 10), scheduled: false, suspendedOnLeave, emailAfter: dto.emailAfter ?? 'SUSPEND', emailAction: dto.emailAction, actorId: user.id, handOverToId: dto.handOverTo ?? null, ...place });
   await this.finishLeaving(em, user, member, leftAt, { reason: dto.reason, decision: dto.leftDecision ?? null, category: dto.leftCategory ?? null }, removes, dto.handOverTo ?? null);
   return { id, version: member.version };
  });
  this.alerts.dispatch(alerts);
  return result;
 }
 /**
  * The same leaving, arriving again within two minutes: something between the browser and here can send one save twice (seen on
  * staging Dec 28, 2026), and the second would answer "changed since" for a leaving that was saved. Answered as done only when
  * the same person sent exactly what is recorded; anything else is refused as before.
  */
 private async sameLeaving(em: EntityManager, user: User, id: string, dto: LeaveMemberDto) {
  const member = await em.getRepository(DispatchMember).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
  if (!member || member.version <= dto.version) return null;
  const since = new Date(Date.now() - 2 * 60 * 1000);
  const why = (was: { reason: string | null; decision: string | null; category: string | null }) => was.reason === dto.reason && was.decision === (dto.leftDecision ?? null) && was.category === (dto.leftCategory ?? null);
  if (member.status === 'LEFT') {
   const [left] = await em.getRepository(DispatchEvent).find({ where: { memberId: id, event: 'MEMBER_LEFT' }, order: { createdAt: 'DESC' }, take: 1 });
   if (left?.actorId !== user.id || left.createdAt < since || member.leftAt?.toISOString().slice(0, 10) !== day(dto.leftAt).toISOString().slice(0, 10) || !why({ reason: member.leftReason, decision: member.leftDecision, category: member.leftCategory })) return null;
  } else {
   const notice = await em.getRepository(MemberNotice).findOneBy({ memberId: id, cancelledAt: IsNull(), finishedAt: IsNull() });
   if (!notice || notice.recordedBy !== user.id || notice.createdAt < since || notice.changes.length || notice.lastDay !== dto.leftAt.slice(0, 10) || !why(notice)) return null;
  }
  const removal = await em.getRepository(ItRemovalRequest).findOneBy({ memberId: id, cancelledAt: IsNull() });
  if (removal ? removal.emailAction !== (dto.emailAction ?? 'SUSPEND') || removal.emailAfter !== (dto.emailAfter ?? 'SUSPEND') || (removal.profile.shared?.handOverToId ?? null) !== (dto.handOverTo ?? null) : !!dto.handOverTo) return null;
  Logger.warn('A leaving arrived twice and was answered as saved', 'Dispatch');
  return { id, version: member.version };
 }
 /** Where they work now, for what IT sees on the removal. */
 private async stillAssigned(em: EntityManager, member: DispatchMember) {
  return { supports: member.position === 'DISPATCHER' && await em.getRepository(MemberSupportLink).existsBy({ dispatcherId: member.id, endedAt: IsNull() }),
   drivers: await em.getRepository(DriverAssignment).existsBy({ memberId: member.id, endedAt: IsNull() }) };
 }
 private async requireNobodyAssigned(em: EntityManager, member: DispatchMember) {
  const { supports, drivers } = await this.stillAssigned(em, member);
  // Their supports would be left assisting no one; a manager moves them to another dispatcher first.
  if (supports) throw new ConflictException('This dispatcher still has supports or updaters. Reassign them to another dispatcher first.');
  if (drivers) throw new ConflictException('This dispatcher still has drivers. Reassign their drivers to another dispatcher first.');
 }
 /**
  * Section 62: whose decision leaving was and the main reason, set or changed later: on the open notice for someone leaving
  * (it moves to the member on the last day), else on the record of someone who left. The event says which changed, never the values.
  */
 async setLeavingReason(user: User, id: string, dto: LeavingReasonDto) {
  return this.write(async em => {
   // Unlike other changes, this one is for someone who left too.
   const member = await em.getRepository(DispatchMember).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
   if (!member) throw new NotFoundException('This dispatcher record no longer exists.');
   if (member.version !== dto.version) throw new ConflictException(STALE);
   const notice = member.status === 'LEFT' ? null : await em.getRepository(MemberNotice).findOne({ where: { memberId: id, cancelledAt: IsNull(), finishedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
   if (member.status !== 'LEFT' && !notice) throw new ConflictException('They aren’t leaving. Reload the page.');
   const before = notice ? { decision: notice.decision, category: notice.category } : { decision: member.leftDecision, category: member.leftCategory };
   const decision = before.decision !== dto.decision, category = before.category !== dto.category;
   if (!decision && !category) return { id, version: member.version };
   if (notice) { notice.decision = dto.decision; notice.category = dto.category; await em.save(notice); }
   else { member.leftDecision = dto.decision; member.leftCategory = dto.category; }
   member.version += 1; await em.save(member);
   await this.event(em, user, 'LEAVING_REASON_SET', { memberId: id }, { decision, category, onNotice: !!notice });
   return { id, version: member.version };
  });
 }
 /** Ends their place in the team and marks the record as left: the same for leaving now and at the end of a notice. */
 private async finishLeaving(em: EntityManager, actor: Pick<User, 'id'>, member: DispatchMember, date: Date, why: { reason: string; decision: LeavingDecision | null; category: LeavingCategory | null }, itRemoval: boolean, handOverTo?: string | null) {
  const id = member.id;
  let leftAt = date;
  const current = await em.getRepository(MemberAssignment).findOneBy({ memberId: id, endedAt: IsNull() });
  if (current) leftAt = notBefore(leftAt, current.startedAt, 'The leaving date can’t be before the current MC and team started.');
  if (current) { current.endedAt = leftAt; await em.save(current); }
  // A support leaving stops assisting their dispatcher or team on the same day.
  const link = await em.getRepository(MemberSupportLink).findOneBy({ supportId: id, endedAt: IsNull() });
  if (link) leftAt = notBefore(leftAt, link.startedAt, 'The leaving date can’t be before they started with their dispatcher.');
  if (link) { link.endedAt = leftAt; await em.save(link); }
  const leadCleared = await this.clearLead(em, actor, id, null, 'left');
  // A support's open promotion request ends with them (locked after the member, as decide does).
  const pending = member.position === 'SUPPORT' ? await em.getRepository(PromotionRequest).findOne({ where: { supportId: id, status: 'PENDING' }, lock: { mode: 'pessimistic_write' } }) : null;
  if (pending) {
   Object.assign(pending, { status: 'CANCELLED', decidedBy: actor.id, decidedAt: new Date(), version: pending.version + 1 });
   await em.save(pending);
   await this.event(em, actor, 'PROMOTION_CANCELLED', { memberId: id }, { requestId: pending.id, memberLeft: true });
  }
  member.status = 'LEFT'; member.leftAt = leftAt; member.leftReason = why.reason; member.leftDecision = why.decision; member.leftCategory = why.category; member.version += 1; await em.save(member);
  const signInOff = await this.endTeamLeadAccount(em, actor, member);
  // Shared emails and numbers (section 35): what they used of others' ends, and theirs go to whoever was chosen at notice, or end.
  const chosen = handOverTo !== undefined ? handOverTo : (await em.getRepository(ItRemovalRequest).findOneBy({ memberId: id, cancelledAt: IsNull() }))?.profile.shared?.handOverToId ?? null;
  await sharingOnLeft(em, actor.id, id, chosen);
  // Their paperwork closes, started or not: the applicant session and any decision on it check the revoked link. Accepted paperwork stays as it is.
  const links: { id: string }[] = await em.query(`SELECT i.id FROM invitations i JOIN dispatcher_applications a ON a."invitationId" = i.id WHERE i."catchUpMemberId" = $1 AND i."revokedAt" IS NULL AND a.status <> 'APPROVED'`, [id]);
  for (const link of links) {
   await em.update(Invitation, { id: link.id }, { revokedAt: new Date() });
   await em.getRepository(ApplicationActivity).save({ invitationId: link.id, event: 'INVITATION_REVOKED', actorId: actor.id });
  }
  await this.event(em, actor, 'MEMBER_LEFT', { memberId: id }, { leadCleared, reasonGiven: true, itRemoval, signInOff });
  // Their seat requests stop (section 48): IT's removal ends every seat they hold.
  // Each one cancelled gets its History entry (SEAT_REQUEST_CANCELLED with leaving), naming the request, never a sign-in.
  const cancelled: { id: string }[] = await em.query(`WITH done AS (UPDATE load_board_seat_requests SET status = 'CANCELLED', "doneBy" = $2, "doneAt" = now(), version = version + 1, "updatedAt" = now()
   WHERE "memberId" = $1 AND status IN ('ASKED','WAITING') RETURNING id) SELECT id FROM done`, [id, actor.id]);
  for (const request of cancelled) await this.event(em, actor, 'SEAT_REQUEST_CANCELLED', { memberId: id }, { requestId: request.id, leaving: true });
  // Leaving turns the account off with them, so a request still waiting for IT is cancelled.
  await syncSignIns(em, [id], actor.id);
 }
 private async openNotice(em: EntityManager, id: string) {
  const notice = await em.getRepository(MemberNotice).findOne({ where: { memberId: id, cancelledAt: IsNull(), finishedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
  if (!notice) throw new ConflictException('This dispatcher isn’t on notice any more. Reload the page.');
  return notice;
 }
 private openRemoval(em: EntityManager, id: string) {
  return em.getRepository(ItRemovalRequest).findOne({ where: { memberId: id, cancelledAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
 }
 /** The notice is extended or shortened: IT's checklist moves with it, unless access is already being removed. */
 async changeLastDay(user: User, id: string, dto: ChangeLastDayDto) {
  return this.write(async em => {
   const member = await this.lockMember(em, id, dto.version);
   const notice = await this.openNotice(em, id);
   const today = usDay('latest'), lastDay = dto.lastDay.slice(0, 10);
   if (lastDay < today) throw new BadRequestException('The new last day can’t be in the past.');
   if (lastDay > addDays(today, NOTICE_MAX_DAYS)) throw new BadRequestException(`The last day can be up to ${NOTICE_MAX_DAYS} days ahead.`);
   if (lastDay === notice.lastDay) throw new BadRequestException('That is already their last day.');
   notice.changes = [...notice.changes, { from: notice.lastDay, to: lastDay, reason: dto.reason, by: user.id, at: new Date().toISOString() }];
   notice.lastDay = lastDay; await em.save(notice);
   member.version += 1; await em.save(member);
   const removal = await this.openRemoval(em, id);
   if (removal && !removal.completedAt && !removal.removeNowAt) {
    removal.dueOn = lastDay; removal.dueAlertedAt = null; removal.version += 1; await em.save(removal);
    await em.getRepository(ItRemovalActivity).save({ requestId: removal.id, actorId: user.id, event: 'LAST_DAY_CHANGED', metadata: {} });
   }
   await this.event(em, user, 'NOTICE_CHANGED', { memberId: id }, {});
   return { id, version: member.version };
  });
 }
 /** They're staying after all: only while IT hasn't started and the last day hasn't passed. The history keeps the notice. */
 async cancelNotice(user: User, id: string, dto: NoticeActionDto) {
  let alerts: string[] = [];
  const result = await this.write(async em => {
   const member = await this.lockMember(em, id, dto.version);
   const notice = await this.openNotice(em, id);
   if (notice.lastDay < usDay('earliest')) throw new ConflictException('Their last day has passed, so this notice can’t be cancelled. Talk to IT.');
   const removal = await this.openRemoval(em, id);
   if (removal) {
    // A load board seat IT recorded (section 84), or an email closed or a number turned off at another company (sections 88 and 95): the removal has started too.
    const started = removal.removeNowAt || removal.completedAt || (await em.getRepository(ItRemovalTask).findBy({ requestId: removal.id })).some(task => task.status !== 'PENDING' || task.notes.trim())
     || (await em.query(`SELECT 1 FROM it_removal_activity WHERE "requestId" = $1 AND (event IN ('SEAT_RECORDED', 'OTHER_NUMBER_OFF') OR (event = 'OTHER_EMAIL_CLOSED' AND metadata->>'result' <> 'FAILED')) LIMIT 1`, [removal.id])).length > 0;
    if (started) throw new ConflictException('IT has started removing their access, so this notice can’t be cancelled. Talk to IT.');
    removal.cancelledAt = new Date(); removal.version += 1; await em.save(removal);
    await em.getRepository(ItRemovalActivity).save({ requestId: removal.id, actorId: user.id, event: 'REMOVAL_CANCELLED', metadata: {} });
   }
   Object.assign(notice, { cancelledAt: new Date(), cancelledBy: user.id, cancelReason: dto.reason }); await em.save(notice);
   // A leave this notice ended restored nothing, since the removal was to take over: IT now restores what it suspended.
   const restore = await this.leaves.restoreAfterNotice(em, member, user.id); alerts = restore.alerts;
   member.version += 1; await em.save(member);
   await this.event(em, user, 'NOTICE_CANCELLED', { memberId: id }, { itRemoval: !!removal, itRestore: restore.restored });
   // Staying on as a lead whose sign-in was turned off asks IT to turn it back on; nothing turns it on by itself.
   await syncSignIns(em, [id], user.id);
   return { id, version: member.version };
  });
  this.alerts.dispatch(alerts);
  return result;
 }
 /** Someone who shouldn't keep their accounts until the last day: due today, IT alerted now, a team lead's sign-in off now. */
 async removeAccessNow(user: User, id: string, dto: NoticeActionDto) {
  let alerts: string[] = [];
  const result = await this.write(async em => {
   const member = await this.lockMember(em, id, dto.version);
   await this.openNotice(em, id);
   const removal = await this.openRemoval(em, id);
   const signInOff = await this.endTeamLeadAccount(em, user, member);
   if (!removal && !signInOff) throw new BadRequestException('This person has no company accounts to remove.');
   if (removal?.removeNowAt) throw new ConflictException('IT has already been asked to remove their access now.');
   if (removal && !removal.completedAt) {
    Object.assign(removal, { removeNowAt: new Date(), removeNowReason: dto.reason, dueOn: usDay('latest'), dueAlertedAt: new Date(), version: removal.version + 1 }); await em.save(removal);
    await em.getRepository(ItRemovalActivity).save({ requestId: removal.id, actorId: user.id, event: 'ACCESS_REMOVAL_REQUESTED', metadata: {} });
    alerts = await this.alerts.queueItRemoval(em, removal, 'IT_REMOVAL_NOW');
   }
   member.version += 1; await em.save(member);
   await this.event(em, user, 'ACCESS_REMOVAL_REQUESTED', { memberId: id }, { signInOff });
   await syncSignIns(em, [id], user.id);
   return { id, version: member.version };
  });
  this.alerts.dispatch(alerts);
  return result;
 }
 /**
  * The last-day job: IT's alert when a scheduled removal falls due (from the Eastern date), then, once the Pacific date has
  * passed the last day, a team lead's sign-in ends and anyone with nobody left assigned is marked as left, dated their last
  * day. Removal never waits for reassignment. One instance at a time; each person is their own transaction.
  */
 async sweepLeaving() {
  const counts = { alerted: 0, left: 0, failed: 0 };
  const runner = this.db.createQueryRunner();
  try {
   await runner.connect();
   const [{ locked }] = await runner.query('SELECT pg_try_advisory_lock($1) AS locked', [LEAVING_LOCK]);
   // Another run is still going: System health counts this one as not finished (section 90).
   if (!locked) { unfinishedJobRun(); return counts; }
   try {
    const due: { id: string }[] = await this.db.query(`SELECT id FROM it_removal_requests WHERE "completedAt" IS NULL AND "cancelledAt" IS NULL AND "dueAlertedAt" IS NULL AND "dueOn" <= $1::date`, [usDay('latest')]);
    for (const { id } of due) {
     try {
      const ids = await this.db.transaction(async em => {
       const removal = await em.getRepository(ItRemovalRequest).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
       if (!removal || removal.completedAt || removal.cancelledAt || removal.dueAlertedAt) return [];
       removal.dueAlertedAt = new Date(); await em.save(removal);
       await queueOnboarding(em, 'ONB_LAST_DAY', removal.memberId);
       return this.alerts.queueItRemoval(em, removal, 'IT_REMOVAL_DUE');
      });
      this.alerts.dispatch(ids); counts.alerted += 1;
     } catch { counts.failed += 1; }
    }
    const ended: { memberId: string }[] = await this.db.query(`SELECT "memberId" FROM member_notices WHERE "cancelledAt" IS NULL AND "finishedAt" IS NULL AND "lastDay" < $1::date`, [usDay('earliest')]);
    for (const { memberId } of ended) {
     try { if (await this.write(em => this.endNotice(em, memberId))) counts.left += 1; } catch { counts.failed += 1; }
    }
   } finally { await runner.query('SELECT pg_advisory_unlock($1)', [LEAVING_LOCK]); }
  } finally { await runner.release(); }
  if (counts.failed) this.logger.warn(`Last-day job: ${counts.failed} failed`);
  return counts;
 }
 /**
  * Removals still open after their day (the user's decision 2026-12-09): once each US Eastern business morning (from 8 AM),
  * whichever instance first records the day in it_overdue_runs queues one count for IT people (and IT's group), and one for
  * every active GM once any is a full day overdue. IT_REMOVAL_DUE still says once when the day comes.
  */
 async sweepOverdue(now = new Date()) {
  if (!businessMorning(now)) return { queued: false };
  const ids = await this.db.transaction(async em => {
   const overdue = await overdueRemovals(em, 0, now), escalated = await overdueRemovals(em, 1, now);
   // Nothing overdue records nothing: the next run (ten minutes on) looks again, and the day's count goes once something is.
   if (!overdue.count) return null;
   const [run]: { id: string }[] = await em.query(`INSERT INTO it_overdue_runs (day, overdue, escalated) VALUES ($1, $2, $3) ON CONFLICT (day) DO NOTHING RETURNING id`, [usDay('latest', now), overdue.count, escalated.count]);
   return run ? this.alerts.queueOverdue(em, run.id, overdue.count, escalated.count) : null;
  });
  if (ids) this.alerts.dispatch(ids);
  return { queued: !!ids };
 }
 private async endNotice(em: EntityManager, memberId: string) {
  await lockSetupRequests(em, memberId);
  await lockCatchUpLinks(em, memberId);
  const member = await em.getRepository(DispatchMember).findOne({ where: { id: memberId }, lock: { mode: 'pessimistic_write' } });
  const notice = await em.getRepository(MemberNotice).findOne({ where: { memberId, cancelledAt: IsNull(), finishedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
  if (!member || !notice || member.status === 'LEFT' || notice.lastDay >= usDay('earliest')) return false;
  const actor = { id: notice.recordedBy };
  const { supports, drivers } = await this.stillAssigned(em, member);
  if (supports || drivers) { await this.endTeamLeadAccount(em, actor, member); await syncSignIns(em, [member.id], actor.id); return false; }
  notice.finishedAt = new Date(); await em.save(notice);
  // Dated their last day, or just after a later change to where they work.
  const placed = await em.getRepository(MemberAssignment).findOneBy({ memberId, endedAt: IsNull() });
  const link = await em.getRepository(MemberSupportLink).findOneBy({ supportId: memberId, endedAt: IsNull() });
  const earliest = Math.max(placed?.startedAt.getTime() ?? 0, link?.startedAt.getTime() ?? 0) + 1;
  const leftAt = new Date(Math.max(Date.parse(`${notice.lastDay}T12:00:00Z`), earliest));
  const removal = await em.getRepository(ItRemovalRequest).existsBy({ memberId, cancelledAt: IsNull() });
  await this.finishLeaving(em, actor, member, leftAt, { reason: notice.reason, decision: notice.decision, category: notice.category }, removal);
  return true;
 }
 /** A team lead who leaves can't sign in any more: the account is made inactive and every session ends (metadata-only event). */
 private async endTeamLeadAccount(em: EntityManager, user: Pick<User, 'id'>, member: DispatchMember) {
  if (!member.accountUserId) return false;
  const account = await lockAccount(em, member.accountUserId);
  // Turned off already, for leave or by an administrator: they still can't run load recoveries any more (section 102).
  if (account && account.status !== UserStatus.ACTIVE) await setRunsLoadRecoveries(em, account, false, user.id, 'member-left');
  if (!account || account.status !== UserStatus.ACTIVE) return false;
  await turnOffAccount(em, account, user.id, 'member-left');
  return true;
 }

 /** A support starts assisting another dispatcher or a whole team: the current link ends on the start date and stays in the history. */
 async reassignSupport(user: User, id: string, dto: ReassignSupportDto) {
  if (!!dto.dispatcherId === !!dto.teamId) throw new BadRequestException('Choose a dispatcher or a team.');
  return this.write(async em => {
   if (dto.newName) await lockForRename(em);
   const locked = dto.newName ? await lockSetupRequests(em, id) : [];
   const member = await this.lockMember(em, id, dto.version);
   if (dto.newName) await sameSetups(em, id, locked);
   if (member.position !== 'SUPPORT') throw new BadRequestException('Only a support or an updater has someone to assist.');
   let startedAt = day(dto.startedAt);
   if (dto.dispatcherId) await supportedDispatcher(em, dto.dispatcherId); else await supportedTeam(em, dto.teamId!);
   const current = await em.getRepository(MemberSupportLink).findOneBy({ supportId: id, endedAt: IsNull() });
   if (dto.dispatcherId && current?.dispatcherId === dto.dispatcherId) throw new BadRequestException('They already assist this dispatcher.');
   if (dto.teamId && current?.teamId === dto.teamId) throw new BadRequestException('They already assist this team.');
   if (current) startedAt = notBefore(startedAt, current.startedAt, 'The change can’t start before their current one did.');
   // A new name (optional for supports and updaters, section 45): the old one is kept at the MC of whoever they assisted until now.
   const formerMc = dto.newName && current ? await assistedMc(em, current, startedAt) : null;
   if (current) { current.endedAt = startedAt; await em.save(current); }
   await em.getRepository(MemberSupportLink).save({ supportId: id, dispatcherId: dto.dispatcherId ?? null, teamId: dto.teamId ?? null, startedAt, reason: dto.reason, actorId: user.id });
   if (dto.newName) await renameMember(em, member, { ...dto.newName, kind: 'NEW', place: { mcId: formerMc, companyName: null }, reason: dto.reason, context: 'REASSIGN', on: startedAt }, user.id, locked.filter(setup => !setup.completedAt));
   member.version += 1; await em.save(member);
   await this.event(em, user, 'SUPPORT_REASSIGNED', { memberId: id }, { fields: [dto.teamId ? 'teamId' : 'dispatcherId'], assists: dto.teamId ? 'TEAM' : 'DISPATCHER' });
   return { id, version: member.version };
  });
 }

 async updateMember(user: User, id: string, dto: UpdateMemberDto) {
  return this.write(async em => {
   const member = await this.lockMember(em, id, dto.version);
   if (dto.jobTitleId === undefined || dto.jobTitleId === member.jobTitleId) return { id, version: member.version };
   if (dto.jobTitleId) {
    const title = await em.getRepository(JobTitle).findOneBy({ id: dto.jobTitleId });
    if (!title || title.archivedAt) throw new BadRequestException('Choose an active job title.');
   }
   member.jobTitleId = dto.jobTitleId; member.version += 1; await em.save(member);
   // The new title (a list choice, not a personal detail) so History can name it (section 38).
   await this.event(em, user, 'MEMBER_UPDATED', { memberId: id }, { fields: ['jobTitleId'], to: dto.jobTitleId });
   return { id, version: member.version };
  });
 }

 /** Someone recorded by hand: what a manager recorded, the paper copies, and how far their paperwork has come. */
 private async existingRecord(user: User, id: string) {
  const [record] = await this.db.query(`SELECT r."sourceName", r."companyEmail", r."ringCentralNumber", r."ringCentralExtension", r."datEmail", r."truckstopEmail", r.telegram, r."personalEmail", r."personalPhone", r."createdAt", r."acceptedAt", r."startDateKnown", r."periodDateKnown", r."leftDateKnown", r."legalFirstName", r."legalLastName",
    EXISTS (SELECT 1 FROM dispatch_events e WHERE e."memberId" = r."memberId" AND e.event = 'EXISTING_ADDED' AND (e.metadata->>'left')::boolean) AS "addedAsLeft", u."firstName" || ' ' || u."lastName" AS "addedBy"
   FROM existing_member_records r JOIN users u ON u.id = r."addedBy" WHERE r."memberId" = $1`, [id]);
  if (!record) return null;
  // Each paper copy with its current scan and the earlier ones it replaced (section 38), reading its scans once.
  const paper = await this.db.query(`SELECT p.kind, p."signedOn"::text AS "signedOn", p."createdAt", u."firstName" || ' ' || u."lastName" AS "recordedBy",
    scans.current -> 0 AS scan, coalesce(scans.earlier, '[]') AS "earlierScans"
   FROM member_paper_documents p JOIN users u ON u.id = p."recordedBy"
   LEFT JOIN LATERAL (SELECT
     json_agg(json_build_object('id', s.id, 'pageCount', s."pageCount", 'createdAt', s."createdAt", 'uploadedBy', su."firstName" || ' ' || su."lastName")) FILTER (WHERE s."replacedAt" IS NULL) AS current,
     json_agg(json_build_object('id', s.id, 'pageCount', s."pageCount", 'createdAt', s."createdAt", 'replacedAt', s."replacedAt", 'uploadedBy', su."firstName" || ' ' || su."lastName") ORDER BY s."createdAt" DESC) FILTER (WHERE s."replacedAt" IS NOT NULL) AS earlier
    FROM member_paper_scans s JOIN users su ON su.id = s."uploadedBy" WHERE s."memberId" = p."memberId" AND s.kind = p.kind) scans ON true
   WHERE p."memberId" = $1 ORDER BY p.kind`, [id]);
  const [link] = await this.db.query(`SELECT i.id, i.email, i."expiresAt", i."openedAt", i."consumedAt", i."createdAt" AS "sentAt", i."expectedEmail", i."managerId", su."firstName" || ' ' || su."lastName" AS "sentBy",
    a.id AS "applicationId", a.status, a."assignedManagerId", a."applicantAccessUntil", a."submittedAt",
    coalesce((SELECT json_agg(json_build_object('kind', c.kind, 'signedAt', s."signedAt")) FROM document_signatures s JOIN company_documents c ON c.id = s."documentId" WHERE s."applicationId" = a.id AND s."signerRole" = 'APPLICANT'), '[]') AS signed
   FROM invitations i JOIN dispatcher_applications a ON a."invitationId" = i.id JOIN users su ON su.id = i."managerId" WHERE i."catchUpMemberId" = $1 AND i."revokedAt" IS NULL ORDER BY i."createdAt" DESC LIMIT 1`, [id]);
  const started = !!link?.consumedAt, mine = !!link && (everyRecord(user.role) || link.assignedManagerId === user.id);
  const published: { kind: string }[] = await this.db.query(`SELECT DISTINCT kind FROM company_documents`);
  // The one period with no date of its own, of either kind, so it never shows the day they were added.
  const undated: { id: string }[] = record.periodDateKnown ? [] : await this.db.query(`SELECT id FROM (SELECT id, "startedAt", "createdAt" FROM member_support_links WHERE "supportId" = $1
    UNION ALL SELECT id, "startedAt", "createdAt" FROM member_assignments WHERE "memberId" = $1) p ORDER BY "startedAt", "createdAt" LIMIT 1`, [id]);
  const startDateChanges = await this.db.query(`SELECT c.id, c."startedOn"::text AS "startedOn", c."previousOn"::text AS "previousOn", c.reason, c."createdAt", u."firstName" || ' ' || u."lastName" AS "changedBy"
   FROM member_start_date_changes c JOIN users u ON u.id = c."actorId" WHERE c."memberId" = $1 ORDER BY c."createdAt" DESC`, [id]);
  return { ...record, paper, paperScans: this.scans.available, startDateChanges, undatedPeriodId: undated[0]?.id ?? null, published: published.map(row => row.kind), catchUp: link ? { expiresAt: link.expiresAt, opened: !!link.openedAt, started, status: link.status, signed: link.signed,
   // The reference lets someone return with a fresh code, and only their manager needs it.
   applicationId: started && mine ? link.applicationId : null, reference: started && mine ? link.applicationId : null, canReview: mine,
   timeEndedAt: paperworkTimeEnded(link) ? link.applicantAccessUntil : null, returnEmail: started && mine ? link.email : null,
   // Section 46: the link is shown only once, so the page says who sent it, when, with which email and until when they can finish.
   // An unused link that still works is replaced only by whoever sent it or an administrator (links() refuses anyone else).
   sentAt: link.sentAt, sentBy: link.sentBy, withEmail: started ? null : link.expectedEmail, startedAt: link.consumedAt, accessUntil: started ? link.applicantAccessUntil : null, submittedAt: link.submittedAt,
   canReplace: !started && (everyRecord(user.role) || link.managerId === user.id || new Date(link.expiresAt).getTime() < Date.now()) } : null };
 }
 private async lockMember(em: EntityManager, id: string, version: number) {
  const member = await em.getRepository(DispatchMember).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
  if (!member) throw new NotFoundException('This dispatcher record no longer exists.');
  if (member.version !== version) throw new ConflictException(STALE);
  if (member.status === 'LEFT') throw new ConflictException('This dispatcher has left; their record is kept for history.');
  return member;
 }
 // Leaving a team ends being its lead.
 private async clearLead(em: EntityManager, actor: Pick<User, 'id'>, memberId: string, stayingTeamId: string | null, why: 'moved' | 'left') {
  const team = await em.getRepository(Team).findOne({ where: { leadMemberId: memberId }, lock: { mode: 'pessimistic_write' } });
  if (!team || team.id === stayingTeamId) return false;
  team.leadMemberId = null; team.version += 1; await em.save(team);
  await this.event(em, actor, 'TEAM_LEAD_CLEARED', { memberId, teamId: team.id }, { why });
  return true;
 }
 // Everyone in the team now, including dispatchers still in IT setup and anyone assisting the whole team (a team with them keeps its MC and stays open).
 private async teamMembers(em: EntityManager, teamId: string): Promise<{ id: string; position: string; status: string }[]> {
  return em.query(`SELECT d.id, d.position, d.status FROM member_assignments a JOIN dispatch_members d ON d.id = a."memberId" WHERE a."teamId" = $1 AND a."endedAt" IS NULL AND d.status <> 'LEFT'
   UNION ALL SELECT d.id, d.position, d.status FROM member_support_links l JOIN dispatch_members d ON d.id = l."supportId" WHERE l."teamId" = $1 AND l."endedAt" IS NULL AND d.status <> 'LEFT'`, [teamId]);
 }
 private async activeMc(em: EntityManager, id: string) {
  const mc = await em.getRepository(Mc).findOne({ where: { id }, lock: { mode: 'pessimistic_read' } });
  // An accounts-only MC (section 48) is never where dispatchers work.
  if (!mc || mc.archivedAt || mc.accountsOnly) throw new BadRequestException(mc?.accountsOnly ? 'That MC is kept for load board accounts and emails only. Choose an MC they dispatch for.' : 'Choose an active MC.');
  return mc;
 }
 private async write<T>(work: (em: EntityManager) => Promise<T>): Promise<T> {
  try { return await this.db.transaction(work); }
  catch (error) {
   const driver = error instanceof QueryFailedError ? error.driverError as { code?: string; constraint?: string } : null;
   if (driver?.code === '23505') throw new ConflictException(driver.constraint === 'UQ_teams_nameKey' ? 'A team with this name already exists.' : driver?.constraint === 'UQ_seat_requests_open_seat' ? 'A change to one of those seats is already waiting for IT.' : driver?.constraint === 'UQ_seat_requests_open_add' ? 'A request for one of those accounts is already waiting for IT.' : 'This record changed at the same time. Reload and try again.');
   throw error;
  }
 }
 private event(em: EntityManager, user: Pick<User, 'id'>, event: DispatchEventType, target: { memberId?: string; teamId?: string }, metadata: Record<string, unknown>) {
  return em.getRepository(DispatchEvent).save({ memberId: target.memberId ?? null, teamId: target.teamId ?? null, event, actorId: user.id, metadata });
 }
}

interface SupportSetupRow { id: string; purpose?: string;companyEmail: string | null; assignedRingCentralPhoneNumber: string | null; ringCentralExtension: string | null; datEmail: string | null; truckstopEmail: string | null;
 completedAt: Date | null; createdAt: Date; requestedBy: string | null; items: string[]; done: number; total: number }

/**
 * The MC a support or updater worked under through a link as of a day (the day it ends): their dispatcher's MC period then, or a
 * whole team's from its people's MC periods then, else its MC now unless it changed since (then the place isn't known), as
 * BringBackService.lastPlace reads it.
 */
async function assistedMc(em: EntityManager, link: MemberSupportLink, at: Date): Promise<string | null> {
 const [row] = link.teamId ? await em.query(`SELECT coalesce(
    (SELECT a."mcId" FROM member_assignments a WHERE a."teamId" = $1 AND a."startedAt" <= $2 AND (a."endedAt" IS NULL OR a."endedAt" >= $2) ORDER BY a."startedAt" DESC, a."createdAt" DESC LIMIT 1),
    CASE WHEN NOT EXISTS (SELECT 1 FROM dispatch_events e WHERE e."teamId" = $1 AND e.event = 'TEAM_UPDATED' AND e.metadata->'fields' ? 'mcId' AND e."createdAt" >= $2) THEN (SELECT "mcId" FROM teams WHERE id = $1) END) AS "mcId"`, [link.teamId, at])
  : await em.query(`SELECT "mcId" FROM member_assignments WHERE "memberId" = $1 AND "startedAt" <= $2 ORDER BY "startedAt" DESC, "createdAt" DESC LIMIT 1`, [link.dispatcherId, at]);
 return row?.mcId ?? null;
}
