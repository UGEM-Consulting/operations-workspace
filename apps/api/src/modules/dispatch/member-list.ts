import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { User } from '../users/user.entity';
import { onboardingLimit } from '../onboarding/rate-limit';
import { usDay } from '../safety/screening-rules';
import { DispatchEvent, NO_MC } from './dispatch.entity';
import { companyEmailSql } from './lead-sign-in';
import type { MemberFilters, MemberListQueryDto, MemberViewDto } from './dispatch.dto';

/**
 * One row per dispatcher, support or updater with where they work now, as Dispatch › Dispatchers lists them. Parameters are
 * the Eastern dates (earliest and latest) that "last day passed" and IT's removal state compare with.
 */
export const memberRowsSql = (earliest = '$2', latest = '$3') => `SELECT d.id, d."firstName", d."lastName", d.position, d."supportType", d.status, d.version, d."joinedAt", d."leftAt",
    jt.name AS "jobTitle", e."memberId" IS NOT NULL AS "addedByHand", e."acceptedAt" IS NOT NULL AS "paperworkAccepted", coalesce(sl."startedAt", a."startedAt") AS since, CASE WHEN st.id IS NOT NULL THEN sm.name WHEN a."mcId" IS NULL AND d.status <> 'LEFT' THEN '${NO_MC}' ELSE m.name END AS mc, a."mcId" IS NOT NULL OR st.id IS NOT NULL AS placed, coalesce(e."startDateKnown", true) AS "startDateKnown",
    coalesce(e."periodDateKnown", true) OR (SELECT count(*) FROM member_assignments p WHERE p."memberId" = d.id) + (SELECT count(*) FROM member_support_links p WHERE p."supportId" = d.id) > 1 AS "sinceKnown", coalesce(st.id, t.id) AS "teamId", coalesce(st.name, t.name) AS team, st.name AS "wholeTeam", (t."leadMemberId" = d.id) IS TRUE AS lead,
    sl."dispatcherId", CASE WHEN sd.id IS NULL THEN NULL ELSE sd."firstName" || ' ' || sd."lastName" END AS dispatcher,
    ${companyEmailSql()} AS "companyEmail",
    n."lastDay"::text AS "lastDay", n."lastDay" < ${earliest}::date AS "lastDayPassed",
    CASE WHEN n.id IS NULL THEN NULL ELSE (SELECT count(*)::integer FROM driver_assignments da WHERE da."memberId" = d.id AND da."endedAt" IS NULL) END AS "driversToReassign",
    CASE WHEN n.id IS NULL THEN NULL ELSE (SELECT count(*)::integer FROM member_support_links ml WHERE ml."dispatcherId" = d.id AND ml."endedAt" IS NULL) END AS "supportsToReassign",
    CASE WHEN n.id IS NULL OR rm.id IS NULL THEN NULL WHEN rm."completedAt" IS NOT NULL THEN 'COMPLETED' WHEN rm."removeNowAt" IS NULL AND rm."dueOn" > ${latest}::date THEN 'SCHEDULED' ELSE 'IN_PROGRESS' END AS "itRemoval",
    CASE WHEN lv.id IS NULL THEN NULL ELSE json_build_object('firstDay', lv."firstDay"::text, 'backOn', lv."backOn"::text, 'started', lv."startedAt" IS NOT NULL,
     'it', (SELECT CASE WHEN r.id IS NULL THEN 'NONE' WHEN r."completedAt" IS NOT NULL THEN 'SUSPENDED' ELSE 'IN_PROGRESS' END
      FROM (SELECT 1) one LEFT JOIN it_leave_requests r ON r."leaveId" = lv.id AND r.kind = 'SUSPEND' AND r."cancelledAt" IS NULL)) END AS leave,
    d."applicationId", d."jobTitleId", CASE WHEN st.id IS NOT NULL THEN sm.id ELSE m.id END AS "mcId", coalesce(st."leadMemberId", t."leadMemberId") AS "leadId",
    (SELECT l."firstName" || ' ' || l."lastName" FROM dispatch_members l WHERE l.id = coalesce(st."leadMemberId", t."leadMemberId")) AS "teamLead",
    (SELECT count(*)::integer FROM driver_assignments x WHERE x."memberId" = d.id AND x."endedAt" IS NULL) AS drivers
   FROM dispatch_members d LEFT JOIN job_titles jt ON jt.id = d."jobTitleId" LEFT JOIN existing_member_records e ON e."memberId" = d.id
   LEFT JOIN LATERAL (SELECT * FROM member_support_links l WHERE l."supportId" = d.id AND l."endedAt" IS NULL AND d.position = 'SUPPORT' LIMIT 1) sl ON true
   LEFT JOIN dispatch_members sd ON sd.id = sl."dispatcherId" LEFT JOIN teams st ON st.id = sl."teamId" LEFT JOIN mcs sm ON sm.id = st."mcId"
   LEFT JOIN LATERAL (SELECT * FROM member_assignments x WHERE x."memberId" = coalesce(sl."dispatcherId", d.id) ORDER BY x."startedAt" DESC, x."createdAt" DESC LIMIT 1) a ON true
   LEFT JOIN mcs m ON m.id = a."mcId" LEFT JOIN teams t ON t.id = a."teamId"
   LEFT JOIN member_notices n ON n."memberId" = d.id AND n."cancelledAt" IS NULL AND n."finishedAt" IS NULL
   LEFT JOIN it_removal_requests rm ON rm."memberId" = d.id AND rm."cancelledAt" IS NULL
   -- Leave (section 35): the open leave, upcoming or started, and how far IT's suspend checklist is.
   LEFT JOIN member_leaves lv ON lv."memberId" = d.id AND lv."endedAt" IS NULL`;

/** The tabs of Dispatch › Dispatchers, each a condition on a row of memberRowsSql(). Paperwork has its own route. */
export const MEMBER_TABS = ['ONBOARDING', 'ACTIVE', 'ON_LEAVE', 'LEAVING', 'LEFT', 'MISSING', 'ALL'] as const;
export type MemberTab = typeof MEMBER_TABS[number];
const TAB_SQL: Record<MemberTab, string> = {
 ONBOARDING: `b.status = 'ONBOARDING'`, ACTIVE: `b.status = 'ACTIVE'`, ON_LEAVE: 'b.leave IS NOT NULL', LEAVING: `b."lastDay" IS NOT NULL`, LEFT: `b.status = 'LEFT'`,
 // Missing details, as features/dispatch/types.ts missingDetails: no start date recorded, or a dispatcher with no MC yet.
 MISSING: `b.status <> 'LEFT' AND (NOT b."startDateKnown" OR (b.position = 'DISPATCHER' AND NOT b.placed))`, ALL: 'true',
};
/** The tab a request asks for: everyone when it names none, as the whole-list answer does, and for an older web's ARCHIVED. */
const memberTab = (status?: MemberViewDto['status']): MemberTab => !status || status === 'ARCHIVED' ? 'ALL' : status;
const COUNT_KEYS: Record<MemberTab, string> = { ONBOARDING: 'onboarding', ACTIVE: 'active', ON_LEAVE: 'onLeave', LEAVING: 'leaving', LEFT: 'left', MISSING: 'missing', ALL: 'all' };
// The Paperwork tab's count, as GET dispatch/paperwork lists it (added by hand, not left, not accepted), so it follows the filters too.
const PAPERWORK_SQL = `b."addedByHand" AND b.status <> 'LEFT' AND NOT b."paperworkAccepted"`;
// Sorting puts what has no value last either way: supports and updaters have no drivers, and an unrecorded start date only holds the day they were added.
const SORTS: Record<MemberListQueryDto['sort'] & string, string> = {
 name: 'lower(b."firstName"), lower(b."lastName")', mc: 'lower(b.mc)', team: 'lower(b.team)', lead: 'lower(b."teamLead")', drivers: `CASE WHEN b.position = 'DISPATCHER' THEN b.drivers END`,
 since: 'CASE WHEN b."sinceKnown" THEN b.since END', status: `CASE WHEN b."lastDay" IS NOT NULL THEN 2 WHEN b.leave IS NOT NULL THEN 1 WHEN b.status = 'ONBOARDING' THEN 0 WHEN b.status = 'LEFT' THEN 4 ELSE 3 END`,
};
export const EXPORT_LIMIT = 2000;
/**
 * Section 62, as Reports › Dispatch counts them. Joinings of the row b: an approval of their application (never catch-up paperwork),
 * a rehire, a promotion. Leavings: their last day now (when recorded) and the last days before each rehire, each with its own
 * decision and reason. Starting work: why someone on Onboarding isn't working yet (starting() in reports/dispatch-report.ts).
 */
const JOININGS_SQL = `SELECT r."createdAt" AS at, 'HIRED' AS how FROM application_reviews r JOIN invitations i ON i.id = (SELECT a."invitationId" FROM dispatcher_applications a WHERE a.id = r."applicationId")
   WHERE r."applicationId" = b."applicationId" AND r."decisionType" = 'APPROVE' AND i."catchUpMemberId" IS NULL
  UNION ALL SELECT x."createdAt", 'REHIRED' FROM member_returns x WHERE x."memberId" = b.id AND x.kind = 'REHIRE'
  UNION ALL SELECT p."decidedAt", 'PROMOTED' FROM promotion_requests p WHERE p."supportId" = b.id AND p.status = 'APPROVED' AND p."decidedAt" IS NOT NULL`;
const LEAVINGS_SQL = `SELECT d2."leftAt" AS at, d2."leftDecision" AS decision, d2."leftCategory" AS category FROM dispatch_members d2 LEFT JOIN existing_member_records e2 ON e2."memberId" = d2.id
   WHERE d2.id = b.id AND d2.status = 'LEFT' AND d2."leftAt" IS NOT NULL AND coalesce(e2."leftDateKnown", true)
  UNION ALL SELECT x."leftAt", x."leftDecision", x."leftCategory" FROM member_returns x WHERE x."memberId" = b.id AND x.kind = 'REHIRE' AND x."leftKnown" AND x."leftAt" IS NOT NULL`;
const STARTING_SQL = `CASE WHEN EXISTS (SELECT 1 FROM promotion_requests p JOIN it_onboarding_requests s ON s.id = p."itRequestId" WHERE p."supportId" = b.id AND p.status = 'APPROVED'
   AND s."completedAt" IS NULL AND s."cancelledAt" IS NULL) THEN 'PROMOTION'
  ELSE (SELECT CASE WHEN x."memberId" IS NULL OR x.kind <> 'REHIRE' THEN 'NEW_HIRE' WHEN s.id IS NOT NULL AND s."completedAt" IS NULL AND s."cancelledAt" IS NULL THEN 'REHIRE' ELSE 'FIRST_DAY_AHEAD' END
   FROM (SELECT 1) one LEFT JOIN LATERAL (SELECT * FROM member_returns y WHERE y."memberId" = b.id ORDER BY y."createdAt" DESC LIMIT 1) x ON true
   LEFT JOIN it_onboarding_requests s ON s.id = x."setupRequestId") END`;

/**
 * A person's IT setups, as companyEmailSql reads them: by application, and support setups by member, as two sides so each
 * uses its index (an OR of the two can use neither).
 */
const SETUPS = `(SELECT r.* FROM it_onboarding_requests r WHERE r."applicationId" = b."applicationId" AND r."cancelledAt" IS NULL
   UNION ALL SELECT r.* FROM it_onboarding_requests r WHERE r."memberId" = b.id AND r."cancelledAt" IS NULL)`;
/** An application answer, unless an administrator corrected it: a corrected value that was cleared stays cleared. */
const corrected = (key: string, answer: string) => `CASE WHEN dm."correctedDetails" ? '${key}' THEN dm."correctedDetails"->>'${key}' ELSE ${answer} END`;
/** A person's contact details with what each one is, for search: company accounts, personal contacts, staff-added ones, and other and legal names (section 33). */
const CONTACT_POINTS = `(
   SELECT x.label, x.value FROM ${SETUPS} r CROSS JOIN LATERAL (VALUES ('Company email', r."companyEmail"), ('RingCentral number', r."assignedRingCentralPhoneNumber"),
     ('RingCentral extension', r."ringCentralExtension")) x(label, value)
   UNION ALL SELECT x.label, x.value FROM existing_member_records e CROSS JOIN LATERAL (VALUES ('Company email', e."companyEmail"), ('RingCentral number', e."ringCentralNumber"),
     ('RingCentral extension', e."ringCentralExtension"), ('Personal email', e."personalEmail"), ('Personal phone', e."personalPhone"), ('Telegram', e.telegram)) x(label, value) WHERE e."memberId" = b.id
   UNION ALL SELECT x.label, x.value FROM dispatcher_applications a JOIN invitations i ON i.id = a."invitationId" JOIN dispatch_members dm ON dm.id = b.id
     LEFT JOIN LATERAL (SELECT s.fields FROM application_submissions s WHERE s."applicationId" = a.id ORDER BY s.version DESC LIMIT 1) s ON true
     CROSS JOIN LATERAL (VALUES ('Personal email', ${corrected('personalEmail', 'i.email')}), ('Personal phone', ${corrected('personalPhoneNumber', `s.fields->>'personalPhoneNumber'`)}),
     ('Telegram', ${corrected('telegram', `s.fields->>'telegram'`)}),
     ('Legal name', nullif(concat_ws(' ', ${corrected('legalFirstName', `s.fields->>'firstName'`)}, ${corrected('legalLastName', `s.fields->>'lastName'`)}), ''))) x(label, value) WHERE a.id = b."applicationId"
   UNION ALL SELECT 'Other name', o.name || coalesce(' at ' || coalesce(om.name, o."companyName"), '') FROM member_other_names o LEFT JOIN mcs om ON om.id = o."mcId" WHERE o."memberId" = b.id UNION ALL SELECT 'Legal name', concat_ws(' ', e."legalFirstName", e."legalLastName") FROM existing_member_records e WHERE e."memberId" = b.id AND (e."legalFirstName" IS NOT NULL OR e."legalLastName" IS NOT NULL)
   UNION ALL SELECT CASE WHEN c.kind = 'EMAIL' THEN 'Added email' ELSE 'Added phone' END, c.value FROM member_contacts c WHERE c."memberId" = b.id AND c."removedAt" IS NULL
   UNION ALL SELECT x.label || coalesce(' at ' || coalesce(xm.name, a."companyName"), ''), x.value FROM member_company_accounts a LEFT JOIN mcs xm ON xm.id = a."mcId"
     CROSS JOIN LATERAL (VALUES ('Company email', a."companyEmail"), ('RingCentral number', a."ringCentralNumber"), ('RingCentral extension', a."ringCentralExtension")) x(label, value) WHERE a."memberId" = b.id
   -- Someone else's email or number they use (section 35), marked whose it is; one handed over to them is theirs.
   UNION ALL SELECT CASE WHEN s.kind = 'EMAIL' THEN 'Company email' ELSE 'RingCentral number' END
     || CASE WHEN s."handedOverAt" IS NOT NULL THEN '' WHEN o.id IS NULL THEN ', shared' ELSE ', ' || o."firstName" || ' ' || o."lastName" || '’s, shared' END, s.value
    FROM member_shared_accounts s LEFT JOIN dispatch_members o ON o.id = s."ownerMemberId" WHERE s."memberId" = b.id AND s."endedAt" IS NULL
  ) p WHERE p.value IS NOT NULL`;

/** The RingCentral number and extension (IT's newest setup, else a manager's record) and Telegram (the application's answer, else the record), as the table and the export show them. */
const WORK_CONTACTS = `coalesce((SELECT r."assignedRingCentralPhoneNumber" FROM ${SETUPS} r WHERE r."assignedRingCentralPhoneNumber" IS NOT NULL ORDER BY r."createdAt" DESC LIMIT 1),
     (SELECT e."ringCentralNumber" FROM existing_member_records e WHERE e."memberId" = b.id)) AS "ringCentralNumber",
    coalesce((SELECT r."ringCentralExtension" FROM ${SETUPS} r WHERE r."ringCentralExtension" IS NOT NULL ORDER BY r."createdAt" DESC LIMIT 1),
     (SELECT e."ringCentralExtension" FROM existing_member_records e WHERE e."memberId" = b.id)) AS "ringCentralExtension",
    (SELECT ${corrected('telegram', `coalesce(s.fields->>'telegram', e.telegram)`)} FROM dispatch_members dm LEFT JOIN existing_member_records e ON e."memberId" = dm.id
      LEFT JOIN LATERAL (SELECT x.fields FROM application_submissions x WHERE x."applicationId" = dm."applicationId" ORDER BY x.version DESC LIMIT 1) s ON true WHERE dm.id = b.id) AS telegram`;
/**
 * What a row of the table shows at a glance (section 36), read for the rows of one page only: their latest other name, the
 * email and number they use of someone else's (whose, unless it was handed over), who helps them (a lead's row adds those
 * assisting the whole team), the load boards they hold a seat on, and whether IT finished removing a leaver's accounts.
 */
/** The email and number they use of someone else's, with whose (unless it was handed over). */
const SHARED_USE = `(SELECT json_agg(json_build_object('kind', s.kind, 'value', s.value, 'owner', CASE WHEN s."handedOverAt" IS NULL THEN o."firstName" || ' ' || o."lastName" END) ORDER BY s.kind)
      FROM member_shared_accounts s LEFT JOIN dispatch_members o ON o.id = s."ownerMemberId" WHERE s."memberId" = b.id AND s."endedAt" IS NULL) AS shared`;
const GLANCE = `${WORK_CONTACTS},
    (SELECT o.name FROM member_other_names o WHERE o."memberId" = b.id ORDER BY o."createdAt" DESC, o.id LIMIT 1) AS "otherName",
    ${SHARED_USE},
    (SELECT json_agg(json_build_object('id', h.id, 'name', h."firstName" || ' ' || h."lastName", 'supportType', h."supportType", 'wholeTeam', l."teamId" IS NOT NULL)
       ORDER BY l."teamId" IS NOT NULL, lower(h."firstName"), lower(h."lastName"))
      FROM member_support_links l JOIN dispatch_members h ON h.id = l."supportId" WHERE l."endedAt" IS NULL AND h.status <> 'LEFT' AND b.position = 'DISPATCHER'
       AND (l."dispatcherId" = b.id OR (b.lead AND l."teamId" = b."teamId"))) AS helpers,
    (SELECT array_agg(DISTINCT a.provider ORDER BY a.provider) FROM member_load_board_seats s JOIN load_board_accounts a ON a.id = s."accountId"
      WHERE s."memberId" = b.id AND s.status <> 'ENDED') AS "loadBoards",
    EXISTS (SELECT 1 FROM it_removal_requests r WHERE r."memberId" = b.id AND r."cancelledAt" IS NULL AND r."completedAt" IS NOT NULL) AS "accountsClosed",
    -- Paperwork someone has to act on (section 44), as the Paperwork tab words it: sent back to review, a link out (until when), or their time ended.
    -- Not started (no link, or one that expired unused) is null: the Paperwork tab lists it.
    (SELECT CASE WHEN i."consumedAt" IS NULL THEN CASE WHEN i."expiresAt" > now() THEN json_build_object('state', 'SENT', 'until', i."expiresAt") END
       WHEN pa.status IN ('SUBMITTED', 'RESUBMITTED') THEN json_build_object('state', 'REVIEW')
       WHEN pa.status IN ('INVITED', 'DRAFT', 'CHANGES_REQUESTED') AND pa."applicantAccessUntil" <= now() THEN json_build_object('state', 'TIME_ENDED')
       WHEN pa.status IN ('INVITED', 'DRAFT', 'CHANGES_REQUESTED') THEN json_build_object('state', 'SENT', 'until', pa."applicantAccessUntil") END
      FROM invitations i LEFT JOIN dispatcher_applications pa ON pa."invitationId" = i.id
      WHERE b."addedByHand" AND NOT b."paperworkAccepted" AND b.status <> 'LEFT' AND i."catchUpMemberId" = b.id AND i."revokedAt" IS NULL ORDER BY i."createdAt" DESC LIMIT 1) AS "paperworkState"`;

/**
 * Work contacts for these people as the Dispatchers table reads them (section 44, a team lead's My team): company email,
 * RingCentral number and extension, Telegram, and an email or number they use of someone else's. Never personal contacts.
 */
export async function workContactsOf(db: { query: DataSource['query'] }, ids: string[]): Promise<Map<string, { companyEmail: string | null; ringCentralNumber: string | null; ringCentralExtension: string | null; telegram: string | null; shared: { kind: string; value: string; owner: string | null }[] | null }>> {
 if (!ids.length) return new Map();
 const rows: { id: string; companyEmail: string | null; ringCentralNumber: string | null; ringCentralExtension: string | null; telegram: string | null; shared: { kind: string; value: string; owner: string | null }[] | null }[] = await db.query(
  `WITH b AS (${memberRowsSql('$1', '$2')}) SELECT b.id, b."companyEmail", ${WORK_CONTACTS}, ${SHARED_USE} FROM b WHERE b.id = ANY($3)`, [usDay('earliest'), usDay('latest'), ids]);
 return new Map(rows.map(({ id, ...contacts }) => [id, contacts]));
}
/** What a search for this text matches: words anywhere, and a number by its digits whatever the separators (with or without the US 1). */
export function searchTerms(search: string): { text: string; digits: string | null } {
 const text = search.trim().toLowerCase().replace(/^@/, '');
 const numberLike = /^[\d\s()+.-]+$/.test(search.trim()), digits = search.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
 return { text, digits: numberLike && digits.length >= 3 ? digits : null };
}
export const escapeLike = (value: string) => value.replace(/[\\%_]/g, match => `\\${match}`);
/** What a viewer may search by (section 39): work details only, never personal contacts, legal names or contacts staff added. */
const WORK_POINTS = `p.label NOT IN ('Personal email', 'Personal phone', 'Legal name', 'Added email', 'Added phone')`;

/**
 * Dispatch › Dispatchers on the server (designed as the Dispatchers table group and approved
 * 2026-11-13): filters, search by name or contact detail, sorting, pages and export. Every dispatch manager and administrator
 * reads every record, as on the dispatcher page.
 */
@Injectable()
export class MemberListService {
 constructor(private readonly db: DataSource) {}

 /** The WHERE clause for every filter but the tab, and its parameters ($1 and $2 are the Eastern dates memberRowsSql uses). */
 private filters(query: MemberFilters, viewer = false) {
  const params: unknown[] = [usDay('earliest'), usDay('latest')], where: string[] = [];
  const add = (value: unknown) => { params.push(value); return `$${params.length}`; };
  if (query.mcId) where.push(`b."mcId" = ${add(query.mcId)}`);
  if (query.teamId === 'NONE') where.push(`b."mcId" IS NOT NULL AND b."teamId" IS NULL`);
  else if (query.teamId) where.push(`b."teamId" = ${add(query.teamId)}`);
  if (query.leadId) where.push(`b."leadId" = ${add(query.leadId)}`);
  if (query.jobTitleId) where.push(`b."jobTitleId" = ${add(query.jobTitleId)}`);
  if (query.position === 'DISPATCHER') where.push(`b.position = 'DISPATCHER'`);
  else if (query.position) where.push(`b.position = 'SUPPORT' AND b."supportType" = ${add(query.position)}`);
  if (query.source) where.push(query.source === 'ADDED' ? 'b."addedByHand"' : 'NOT b."addedByHand"');
  // Everyone holding an open seat on one load board account (section 33).
  if (query.loadBoardAccountId) where.push(`EXISTS (SELECT 1 FROM member_load_board_seats s WHERE s."memberId" = b.id AND s.status <> 'ENDED' AND s."accountId" = ${add(query.loadBoardAccountId)})`);
  if (query.drivers) where.push(query.drivers === 'WITH' ? 'b.drivers > 0' : `b.position = 'DISPATCHER' AND b.drivers = 0`);
  // Section 62: the same joinings, leavings and Starting work as Reports › Dispatch count.
  const days = (range: string) => { const [from, to] = range.split('..'); return `BETWEEN ${add(from)}::date AND ${add(to)}::date`; };
  if (query.joined || query.joinedHow) {
   const hows = query.joinedHow ? [query.joinedHow] : ['HIRED', 'REHIRED'];
   where.push(`EXISTS (SELECT 1 FROM (${JOININGS_SQL}) j WHERE j.how = ANY(${add(hows)}::text[])${query.joined ? ` AND (j.at AT TIME ZONE 'America/New_York')::date ${days(query.joined)}` : ''})`);
  }
  if (query.left || query.leftDecision || query.leftCategory) {
   const conditions = [
    ...(query.left ? [`(l.at AT TIME ZONE 'America/New_York')::date ${days(query.left)}`] : []),
    ...(query.leftDecision ? [`l.decision = ${add(query.leftDecision)}`] : []),
    ...(query.leftCategory === 'NONE' ? ['l.category IS NULL'] : query.leftCategory ? [`l.category = ${add(query.leftCategory)}`] : []),
   ];
   where.push(`EXISTS (SELECT 1 FROM (${LEAVINGS_SQL}) l WHERE ${conditions.join(' AND ')})`);
  }
  if (query.starting) where.push(`b.status = 'ONBOARDING' AND (${STARTING_SQL}) = ${add(query.starting)}`);
  let matched = 'NULL::json';
  if (query.search) {
   const { text, digits } = searchTerms(query.search), like = add(`%${escapeLike(text)}%`);
   const pointMatch = digits ? `regexp_replace(p.value, '\\D', '', 'g') LIKE ${add(`%${digits}%`)}` : `lower(p.value) LIKE ${like}`;
   // People, not groups (section 35): their name, other and legal names and contact details. MC, team, team lead and job title are filters.
   const own = `lower(concat_ws(' ', b."firstName", b."lastName")) LIKE ${like}`;
   // Which contact detail matched, unless the name or place did: worked out once per row, in base(), and filtered on here.
   matched = `CASE WHEN ${own} THEN NULL ELSE (SELECT json_build_object('label', p.label, 'value', p.value) FROM ${CONTACT_POINTS} AND ${pointMatch}${viewer ? ` AND ${WORK_POINTS}` : ''} LIMIT 1) END`;
   where.push(`(${own} OR b.matched IS NOT NULL)`);
  }
  return { params, add, where: where.length ? where.join(' AND ') : 'true', matched };
 }
 /** The rows to filter, each with what its search matched. */
 private base(matched: string) {
  return `WITH a AS (${memberRowsSql('$1', '$2')}), b AS (SELECT b.*, ${matched} AS matched FROM a b) `;
 }

 private order(query: MemberViewDto, tab: MemberTab) {
  const direction = query.direction === 'desc' ? 'DESC' : 'ASC', name = 'lower(b."firstName"), lower(b."lastName"), b.id';
  // Leaving and On leave keep their own default order: soonest last day, soonest return.
  if (!query.sort && tab === 'LEAVING') return `b."lastDay", ${name}`;
  if (!query.sort && tab === 'ON_LEAVE') return `b.leave->>'backOn', ${name}`;
  const sort = query.sort ?? 'name';
  return sort === 'name' ? `lower(b."firstName") ${direction}, lower(b."lastName") ${direction}, b.id` : `${SORTS[sort]} ${direction} NULLS LAST, ${name}`;
 }

 async list(query: MemberListQueryDto, viewer = false) {
  const tab = memberTab(query.status), { params, add, where, matched } = this.filters(query, viewer), base = this.base(matched);
  const [counts] = await this.db.query(`${base}SELECT ${MEMBER_TABS.map(key => `count(*) FILTER (WHERE ${TAB_SQL[key]})::integer AS "${COUNT_KEYS[key]}"`).join(', ')}, count(*) FILTER (WHERE ${PAPERWORK_SQL})::integer AS paperwork FROM b WHERE ${where}`, params);
  const total: number = counts[COUNT_KEYS[tab]];
  if (query.only === 'counts') return { counts, total };
  const pageSize = query.pageSize ?? 20, pages = Math.max(1, Math.ceil(total / pageSize)), page = Math.min(query.page ?? 1, pages);
  const limit = add(pageSize), offset = add((page - 1) * pageSize);
  const [items, options, leadOf] = await Promise.all([
   this.db.query(`${base}SELECT b.*, ${GLANCE} FROM b WHERE ${where} AND ${TAB_SQL[tab]} ORDER BY ${this.order(query, tab)} LIMIT ${limit} OFFSET ${offset}`, params), this.options(),
   query.search ? this.leadOf(query.search) : null]);
  return { items, counts, total, page, pageSize, options, leadOf };
 }

 /**
  * The dashboard's Dispatch row (DashboardDispatchScreen, section 44): leaving, on leave and missing details as the Dispatchers
  * tabs count them, with the next last day and the soonest return; IT setups and due removals not finished; promotions to
  * decide; and catch-up paperwork sent back for review. Counts and dates only.
  */
 async summary() {
  const { counts } = await this.list({ only: 'counts', status: 'ALL' } as MemberListQueryDto) as { counts: Record<string, number> };
  const [row] = await this.db.query(`SELECT
    (SELECT min(n."lastDay")::text FROM member_notices n JOIN dispatch_members d ON d.id = n."memberId" WHERE n."cancelledAt" IS NULL AND n."finishedAt" IS NULL AND d.status <> 'LEFT'
      -- Today or later (US Eastern): a last day that passed while drivers wait to be reassigned isn’t the next one.
      AND n."lastDay" >= (now() AT TIME ZONE 'America/New_York')::date) AS "nextLastDay",
    (SELECT min(l."backOn")::text FROM member_leaves l WHERE l."endedAt" IS NULL AND l."startedAt" IS NOT NULL) AS "nextBack",
    (SELECT count(*)::integer FROM it_onboarding_requests r WHERE r."completedAt" IS NULL AND r."cancelledAt" IS NULL) AS setups,
    (SELECT count(*)::integer FROM it_removal_requests r WHERE r."completedAt" IS NULL AND r."cancelledAt" IS NULL AND (r."removeNowAt" IS NOT NULL OR r."dueOn" <= $1::date)) AS removals,
    (SELECT count(*)::integer FROM promotion_requests p WHERE p.status = 'PENDING') AS promotions,
    (SELECT count(*)::integer FROM load_board_seat_requests q WHERE q.status = 'ASKED') AS "seatAsks",
    (SELECT min(p."createdAt") FROM promotion_requests p WHERE p.status = 'PENDING') AS "oldestPromotion",
    (SELECT count(*)::integer FROM invitations i JOIN dispatcher_applications a ON a."invitationId" = i.id JOIN dispatch_members d ON d.id = i."catchUpMemberId"
      JOIN existing_member_records e ON e."memberId" = d.id WHERE i."revokedAt" IS NULL AND a.status IN ('SUBMITTED', 'RESUBMITTED') AND e."acceptedAt" IS NULL AND d.status <> 'LEFT') AS "paperworkToReview"`, [usDay('latest')]);
  // onboarding: who the Onboarding tab lists (IT setting them up); setups and removals are every open IT checklist.
  // Team leads' seat asks waiting for a manager (section 48): who, so the dashboard opens their page; names only.
  // Oldest ask first, so the card opens the person who has waited longest.
  const seatAskPeople = row.seatAsks ? await this.db.query(`SELECT id, name FROM (SELECT DISTINCT ON (d.id) d.id, d."firstName" || ' ' || d."lastName" AS name, q."createdAt" AS since FROM load_board_seat_requests q JOIN dispatch_members d ON d.id = q."memberId"
   WHERE q.status = 'ASKED' ORDER BY d.id, q."createdAt") asks ORDER BY since LIMIT 5`) : [];
  return { leaving: counts.leaving, onLeave: counts.onLeave, missingDetails: counts.missing, onboarding: counts.onboarding, ...row, seatAskPeople };
 }
 /** One person's row as the table shows it, with what it shows at a glance (the view-only page reads it, section 39). */
 async row(id: string): Promise<Record<string, unknown> | null> {
  const [row] = await this.db.query(`WITH b AS (${memberRowsSql('$1', '$2')}) SELECT b.*, ${GLANCE} FROM b WHERE b.id = $3`, [usDay('earliest'), usDay('latest'), id]);
  return row ?? null;
 }

 /** A search that is a team lead's whole name (section 35): their team, offered as the Team lead filter above the table. */
 private async leadOf(search: string) {
  const name = search.trim().replace(/\s+/g, ' ').toLowerCase();
  const [lead] = await this.db.query(`SELECT d.id, d."firstName" || ' ' || d."lastName" AS name, t.id AS "teamId", t.name AS team FROM teams t JOIN dispatch_members d ON d.id = t."leadMemberId"
   WHERE t."archivedAt" IS NULL AND d.status <> 'LEFT' AND lower(d."firstName" || ' ' || d."lastName") = $1 ORDER BY t.name LIMIT 1`, [name]);
  if (!lead) return null;
  return { ...lead, count: (await this.leadCounts([lead.id])).get(lead.id) ?? 0 };
 }

 /** Everyone the Team lead filter shows for each lead (their dispatchers and those assisting them or the team), in one query. */
 private async leadCounts(leadIds: string[]): Promise<Map<string, number>> {
  if (!leadIds.length) return new Map();
  const rows: { leadId: string; count: number }[] = await this.db.query(`WITH a AS (${memberRowsSql('$1', '$2')}) SELECT a."leadId", count(*)::integer AS count FROM a WHERE a."leadId" = ANY($3::uuid[]) AND a.status <> 'LEFT' GROUP BY a."leadId"`,
   [usDay('earliest'), usDay('latest'), leadIds]);
  return new Map(rows.map(row => [row.leadId, row.count]));
 }

 /**
  * What the search box shows as you type (section 35), from 3 letters or digits: up to 8 people on every tab, people who left
  * included, each with what matched; and the teams and team leads whose name matches, offered as filters. Names and what each
  * matched only, as the table shows them.
  */
 async suggest(search: string, limit = 8, forTable = true, viewer = false) {
  const { text, digits } = searchTerms(search);
  if (text.replace(/\s/g, '').length < 3 && !digits) return { people: [], teams: [], leads: [], total: 0 };
  const { params, add, where, matched } = this.filters({ search }, viewer), base = this.base(matched), name = `lower(b."firstName" || ' ' || b."lastName")`;
  const prefix = add(`${escapeLike(text)}%`), first = add(`% ${escapeLike(text)}%`);
  // The total (See all) and team lead filters are for the Dispatchers box only; the top bar asks for neither.
  const [people, totals] = await Promise.all([
   this.db.query(`${base}SELECT b.id, b."firstName", b."lastName", b.position, b."supportType", b.status, b."lastDay", b.leave, b.mc, b.team, b."wholeTeam", b.lead, b.dispatcher, b.matched FROM b WHERE ${where}
    ORDER BY CASE WHEN ${name} LIKE ${prefix} THEN 0 WHEN ${name} LIKE ${first} THEN 1 WHEN b.matched IS NULL THEN 2 ELSE 3 END, (b.status = 'LEFT'), lower(b."firstName"), lower(b."lastName"), b.id LIMIT ${add(limit)}`, params),
   forTable ? this.db.query(`${base}SELECT count(*)::integer AS total FROM b WHERE ${where}`, params.slice(0, params.length - 3)) : [{ total: null }]]);
  const total: number | null = totals[0].total;
  const like = `%${escapeLike(text)}%`;
  const [teams, leads] = digits ? [[], []] : await Promise.all([
   this.db.query(`SELECT t.id, t.name, m.name AS mc, (SELECT count(*)::integer FROM member_assignments a JOIN dispatch_members d ON d.id = a."memberId" WHERE a."teamId" = t.id AND a."endedAt" IS NULL AND d.status <> 'LEFT')
     + (SELECT count(*)::integer FROM member_support_links l JOIN dispatch_members s ON s.id = l."supportId" LEFT JOIN member_assignments a ON a."memberId" = l."dispatcherId" AND a."endedAt" IS NULL
        WHERE l."endedAt" IS NULL AND s.status <> 'LEFT' AND (l."teamId" = t.id OR a."teamId" = t.id)) AS count
     FROM teams t JOIN mcs m ON m.id = t."mcId" WHERE t."archivedAt" IS NULL AND lower(t.name) LIKE $1 ORDER BY lower(t.name) LIMIT 3`, [like]),
   forTable ? this.db.query(`SELECT d.id, d."firstName" || ' ' || d."lastName" AS name, t.id AS "teamId", t.name AS team FROM teams t JOIN dispatch_members d ON d.id = t."leadMemberId"
     WHERE t."archivedAt" IS NULL AND d.status <> 'LEFT' AND lower(d."firstName" || ' ' || d."lastName") LIKE $1 ORDER BY lower(d."firstName"), lower(d."lastName") LIMIT 3`, [like]) : []]);
  // A lead's count is everyone the Team lead filter shows: their dispatchers and those assisting them or the team.
  const counts = await this.leadCounts((leads as { id: string }[]).map(lead => lead.id));
  for (const lead of leads as { id: string; count?: number }[]) lead.count = counts.get(lead.id) ?? 0;
  return { people, teams, leads, total };
 }

 /** What the filters offer: active MCs, teams, job titles and current team leads, plus archived ones someone still has. */
 private async options() {
  const [mcs, teams, leads, jobTitles, loadBoardAccounts] = await Promise.all([
   this.db.query(`SELECT m.id, m.name, m."archivedAt" IS NOT NULL AS archived FROM mcs m WHERE m."archivedAt" IS NULL
     OR EXISTS (SELECT 1 FROM member_assignments a WHERE a."mcId" = m.id) OR EXISTS (SELECT 1 FROM teams t WHERE t."mcId" = m.id AND t."archivedAt" IS NULL) ORDER BY lower(m.name)`),
   this.db.query(`SELECT t.id, t.name, t."mcId", t."archivedAt" IS NOT NULL AS archived FROM teams t WHERE t."archivedAt" IS NULL
     OR EXISTS (SELECT 1 FROM member_assignments a WHERE a."teamId" = t.id) OR EXISTS (SELECT 1 FROM member_support_links l WHERE l."teamId" = t.id) ORDER BY lower(t.name)`),
   this.db.query(`SELECT DISTINCT d.id, d."firstName" || ' ' || d."lastName" AS name, lower(d."firstName"), lower(d."lastName") FROM teams t JOIN dispatch_members d ON d.id = t."leadMemberId"
     WHERE t."archivedAt" IS NULL ORDER BY lower(d."firstName"), lower(d."lastName")`),
   this.db.query(`SELECT j.id, j.name, j."archivedAt" IS NOT NULL AS archived FROM job_titles j WHERE j."archivedAt" IS NULL OR EXISTS (SELECT 1 FROM dispatch_members d WHERE d."jobTitleId" = j.id) ORDER BY lower(j.name)`),
   this.db.query(`SELECT a.id, a.name, a.provider, a."archivedAt" IS NOT NULL AS archived FROM load_board_accounts a WHERE a."archivedAt" IS NULL
     OR EXISTS (SELECT 1 FROM member_load_board_seats s WHERE s."accountId" = a.id AND s.status <> 'ENDED') ORDER BY a.placeholder, a."nameKey"`),
  ]);
  return { mcs, teams, leads: leads.map(({ id, name }: { id: string; name: string }) => ({ id, name })), jobTitles, loadBoardAccounts };
 }

 /**
  * The view on screen, every page of it, with work details only: never personal email or phone, legal names, sign-ins or
  * reasons. Rate-limited, and recorded with the count and the filters used, never the rows.
  */
 async export(user: User, query: MemberViewDto) {
  await onboardingLimit(this.db, `members-export:${user.id}`, 10, 900);
  const tab = memberTab(query.status), { params, where, matched } = this.filters(query), base = this.base(matched);
  const [{ total }] = await this.db.query(`${base}SELECT count(*)::integer AS total FROM b WHERE ${where} AND ${TAB_SQL[tab]}`, params);
  if (total > EXPORT_LIMIT) throw new BadRequestException(`This view has ${total} people. Narrow the filters to ${EXPORT_LIMIT.toLocaleString('en-US')} or fewer to export.`);
  const rows = await this.db.query(`${base}SELECT b.id, b."firstName", b."lastName", b.position, b."supportType", b.mc, b.team, b."teamLead", b."jobTitle", b.since, b."sinceKnown", b.status, b."lastDay", b.leave,
    b."wholeTeam", b.dispatcher, b."companyEmail", ${WORK_CONTACTS}
   FROM b WHERE ${where} AND ${TAB_SQL[tab]} ORDER BY ${this.order(query, tab)}`, params);
  const used = (['search', 'mcId', 'teamId', 'leadId', 'jobTitleId', 'position', 'source', 'drivers', 'loadBoardAccountId', 'joined', 'joinedHow', 'left', 'leftDecision', 'leftCategory', 'starting'] as const).filter(key => query[key]);
  await this.db.getRepository(DispatchEvent).save({ memberId: null, teamId: null, event: 'MEMBERS_EXPORTED', actorId: user.id, metadata: { count: rows.length, tab, filters: used } });
  return { items: rows, total };
 }
}
