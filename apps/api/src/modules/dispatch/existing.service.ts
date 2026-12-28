import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, In, IsNull, Not } from 'typeorm';
import { webOrigins } from '../../config/environment';
import { listNameKey } from '../lists/lists.entity';
import { INTERNATIONAL_PHONE_PATTERN } from '../onboarding/application-requirements';
import { ApplicationActivity, DispatcherApplication, Invitation } from '../onboarding/entities';
import { onboardingLimit } from '../onboarding/rate-limit';
import { digest } from '../onboarding/verification-code';
import { usDay } from '../safety/screening-rules';
import { type User, everyRecord } from '../users/user.entity';
import { ItRemovalActivity, ItRemovalRequest, ItRemovalTask, type EmailAction } from '../it/it.entity';
import { otherEmailAccounts } from '../it/other-emails';
import { checkEmailChoice, createRemoval, memberSetups, removalTaskKeys, setupAccounts } from '../it/removal';
import { alreadyHere, type HereMatch } from '../onboarding/already-here';
import { NotificationsService } from '../updates/notifications.service';
import { EXTENSION, signInsInUse, telegramUsername } from './account-details';
import { placeholderAccount, refreshRemovalSeats, removalSeats, syncRecordedSeats } from '../load-boards/seats';
import { refreshRemovalAccounts } from '../company-accounts/accounts';
import { addCompanyAccount } from '../company-accounts/company-accounts.service';
import { LoadBoardSeat, type Provider } from '../load-boards/load-boards.entity';
import { lockCatchUpLinks, lockTeam, memberPlace, paperworkTimeEnded, supportedDispatcher } from './create-member';
import { readLeaving } from './leaving-reasons';
import { DispatchEvent, DispatchMember, ExistingMemberRecord, MemberAssignment, MemberNotice, MemberOtherName, MemberPaperDocument, MemberSharedAccount, MemberSupportLink, NO_MC, Position, positionLabel, type SharedKind, SupportType, Team } from './dispatch.entity';
import { AccountOwnersDto, CloseAccountsDto, ExistingRowDto, LeftDayDto, MemberNamesDto, type SharedAction, UpdateExistingDto } from './dispatch.dto';
import { accountOwners, followNumber, formerOwners, formerOwnersOf, handedOverMain, previousOwnerConflict, shareAccount, sharedKey, stopSharing, type FormerOwner } from './shared-accounts';

export const IMPORT_LOCK = 42002037;
const LINK_DAYS = 14, NOT_LISTED_TEAM = 'No team yet', INDEPENDENT = 'Independent';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// The same phone written with or without the US country code.
const digits = (value: string) => value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
const text = (value?: string) => (value ?? '').trim();

/** A date from the file: 2024-03-04 or 3/4/2024. Null when it isn't a real date. */
export function fileDate(value: string): string | null {
 const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value), us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
 const [year, month, date] = iso ? [+iso[1], +iso[2], +iso[3]] : us ? [+us[3], +us[1], +us[2]] : [0, 0, 0];
 if (!year) return null;
 const parsed = new Date(Date.UTC(year, month - 1, date));
 if (parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== date) return null;
 return parsed.toISOString().slice(0, 10);
}
/** The position column, read in one place. Empty means Dispatcher; anything it can't read is a problem on its row, and still counts as Dispatcher until it's corrected. */
function readPosition(value: string): { position: Position; supportType: SupportType; known: boolean } {
 const key = value.toLowerCase();
 if (key === 'support' || key === 'updater') return { position: 'SUPPORT', supportType: key === 'updater' ? 'UPDATER' : 'SUPPORT', known: true };
 return { position: 'DISPATCHER', supportType: 'SUPPORT', known: !key || key === 'dispatcher' };
}
const aSupport = (type: SupportType) => type === 'UPDATER' ? 'an updater' : 'a support';
const capitalized = (text: string) => text[0].toUpperCase() + text.slice(1);
/** A team by its own name, or failing that by its lead's: a name that matches one team and another team's lead means the team it names. */
function matchingTeams<T extends { name: string; lead: string | null }>(teams: T[], text: string) {
 const key = listNameKey(text), named = teams.filter(item => listNameKey(item.name) === key);
 return named.length ? named : teams.filter(item => listNameKey(item.lead ?? '') === key);
}
/** Where someone who left last worked, for what IT sees on their removal. */
async function lastPlace(em: EntityManager, id: string): Promise<{ mcName: string | null; teamName: string | null }> {
 const [row] = await em.query(`SELECT m.name AS "mcName", t.name AS "teamName" FROM member_assignments a LEFT JOIN mcs m ON m.id = a."mcId" LEFT JOIN teams t ON t.id = a."teamId"
  WHERE a."memberId" = $1 ORDER BY a."startedAt" DESC, a."createdAt" DESC LIMIT 1`, [id]);
 return { mcName: row?.mcName ?? null, teamName: row?.teamName ?? null };
}
/** Stored at midday UTC, as dates picked in forms are, so it shows as the same day in every US time zone. */
const midday = (date: string) => new Date(`${date}T12:00:00Z`);
/** Other names in the order given: each a millisecond after the one before, since rows saved together would share a time. */
async function saveOtherNames(em: EntityManager, memberId: string, names: { name: string; mcId: string | null; companyName?: string | null; note?: string | null }[], addedBy: string) {
 const at = Date.now();
 for (const [index, item] of names.entries()) await em.getRepository(MemberOtherName).save({ memberId, name: item.name, mcId: item.mcId, companyName: item.companyName ?? null, note: item.note ?? null, addedBy, createdAt: new Date(at + index) });
}
/**
 * The last day of someone added as Left without one, for Add last day and for a file that fills it in. Their last MC and team
 * period ends on it; a start or period that only held the day they were added moves back to it, and a recorded one can't come
 * after it. Returns the problem, or null once it's set on the member, record and period (the caller saves member and record).
 */
async function placeLeftDay(em: EntityManager, member: DispatchMember, record: ExistingMemberRecord, leftOn: string): Promise<string | null> {
 const leftAt = midday(leftOn);
 if (leftAt < member.joinedAt && record.startDateKnown) return 'The last day can’t be before they started.';
 const period = await em.getRepository(MemberAssignment).findOne({ where: { memberId: member.id }, order: { startedAt: 'DESC', createdAt: 'DESC' } });
 if (period && period.startedAt > leftAt && record.periodDateKnown) return 'The last day can’t be before their last MC and team began.';
 if (leftAt < member.joinedAt) member.joinedAt = leftAt;
 if (period) { if (period.startedAt > leftAt) period.startedAt = leftAt; period.endedAt = leftAt; await em.save(period); }
 member.leftAt = leftAt; record.leftDateKnown = true;
 return null;
}

export type RowStatus = 'READY' | 'CHOICE' | 'PROBLEM' | 'ALREADY';
/** What can be done with a row that matches someone already recorded (section 33). Leaving it means the row is skipped. */
export type AlreadyOption = 'FILL' | 'CAME_BACK' | 'DIFFERENT' | 'ACCOUNT';
export interface AlreadyMatch { id: string; name: string; status: string; why: string; options: AlreadyOption[]; fills: string[];
 // Add as their account at another of our companies (section 33): which MC, and what the row adds there.
 account?: { mcId: string; mc: string; adds: string[] } }
export interface RowResult { row: number; name: string; position: 'DISPATCHER' | 'SUPPORT'; supportType: SupportType; status: RowStatus; problems: string[]; sameName: boolean;
 mcId: string | null; teamId: string | null; jobTitleId: string | null; supportsMemberId: string | null; supportsTeamId: string | null; supportsRow: number | null; startedOn: string | null; noMc: boolean; mcFromTeam: boolean; sharesSignIn: boolean;
 left: boolean; leftOn: string | null; leftDecision: DispatchMember['leftDecision']; leftCategory: DispatchMember['leftCategory']; hasAccounts: boolean; askIt: boolean; otherNames: string[]; otherNameMcs: (string | null)[]; match: AlreadyMatch | null; fill: boolean; previousMemberId: string | null;
 // Section 44: a company email or number in the row that was someone's who left, and what to do about it.
 previous: { field: 'companyEmail' | 'ringCentralNumber'; name: string; until: string | null }[] | null; previousAction: 'WITHOUT' | 'CONFIRMED' | null;
 // The load board account each sign-in is on (section 33); null puts it on "account not recorded".
 seatAccounts: Record<Provider, string | null>;
 // Recorded as their account at another company instead of a second record.
 account: boolean;
 // The fields a "without" choice leaves off (section 44), for a new record, a fill or an account at another company alike.
 dropped: ('companyEmail' | 'ringCentralNumber')[];
 // Someone else's company email or RingCentral number on a row naming a different person (section 35), and what was chosen.
 shared: SharedMatch | null; sharedAction: SharedAction | null }
/** Who holds the email or number a row names. MOVE needs it on a record a manager typed, with IT not removing their accounts. */
export interface SharedMatch { owners: { id: string; name: string; fields: ('companyEmail' | 'ringCentralNumber')[] }[]; options: SharedAction[] }
// forSupports: the same team text on support and updater rows is its own choice, because they need a real team.
export interface Choice { field: 'mc' | 'team' | 'jobTitle' | 'datAccount' | 'truckstopAccount'; text: string; mc?: string; forSupports?: boolean; rows: number[] }

/** A member as the check sees them: current or left, added by hand or not, and whether a later record already came back from them. */
interface KnownMember { id: string; name: string; position: string; status: string; mc: string | null; placed: boolean; leaving: boolean; handAdded: boolean; returned: boolean; leftOn: string | null; hasLeavingReason?: boolean }
/** What a manager recorded for someone added by hand, to fill only what's missing. */
interface KnownRecord { memberId: string; companyEmail: string | null; ringCentralNumber: string | null; ringCentralExtension: string | null; personalEmail: string | null; personalPhone: string | null;
 telegram: string | null; datEmail: string | null; truckstopEmail: string | null; legalFirstName: string | null; legalLastName: string | null; leftDateKnown: boolean; otherNames: string[];
 // The earliest a last day can be (a recorded start, or their last MC and team period's own date), and whether IT has finished their removal.
 earliestLeftOn: string | null; removalDone: boolean }
interface Known {
 mcs: Map<string, { id: string; name: string }>; teams: { id: string; name: string; mcId: string; lead: string | null }[]; titles: Map<string, string>;
 // Archived ones too, for people who left: where they last worked may no longer be on the lists.
 allMcs: Map<string, { id: string; name: string }>; placeMcs: Map<string, { id: string; name: string }>; allTeams: { id: string; name: string; mcId: string; lead: string | null }[]; allTitles: Map<string, string>;
 members: KnownMember[]; byId: Map<string, KnownMember>; records: Map<string, KnownRecord>;
 // Each contact detail with the people it belongs to, current or left.
 companyEmails: Map<string, string[]>; personalEmails: Map<string, string[]>; phones: Map<string, string[]>;
 // The load board accounts a file's dat_account and truckstop_account columns name.
 loadBoards: { id: string; name: string; provider: Provider; placeholder: boolean }[];
 // The MCs each person already has an open account at (section 33), so a file doesn't add another.
 accountMcs: Map<string, Set<string>>;
 // Who owns each company email and RingCentral number (section 35): records, IT setups, other companies' accounts and hand-overs,
 // never someone only using it. onRecord: the member whose record a manager typed it on; openRemoval: people IT is removing.
 companyOwners: Map<string, string[]>; numberOwners: Map<string, string[]>; onRecord: Map<string, string>; openRemoval: Set<string>;
 // Section 44: who had a company email or number in the file before they left (EMAIL|address, NUMBER|digits), when nobody holds it now.
 // Everyone who had it (a row about someone coming back leaves out their own earlier records, through earlier).
 formers?: Map<string, FormerOwner[]>; earlier?: Map<string, string>;
}
const NAME = /^[A-Za-z][A-Za-z .'-]*$/;
/** The status column: Active (or blank) or Left. Suspended means on leave, which isn't a status: they're added as Active and put on leave from their page. */
function readStatus(value: string): { left: boolean; problem?: string } {
 const key = value.trim().toLowerCase();
 if (!key || key === 'active') return { left: false };
 if (key === 'left') return { left: true };
 if (key === 'suspended') return { left: false, problem: 'Status says “Suspended”. Use Active or Left, then put them on leave from their page.' };
 return { left: false, problem: `Status “${value.trim()}” should be Active or Left.` };
}
/** Other names, separated by ; in the file. */
const splitNames = (value?: string) => [...new Set(text(value).split(';').map(item => item.trim().replace(/\s+/g, ' ')).filter(Boolean))];
const accountFields = ['companyEmail', 'ringCentralNumber', 'ringCentralExtension', 'personalEmail', 'personalPhone', 'telegram', 'datEmail', 'truckstopEmail'] as const;
// The company accounts IT's removal lists, so filling one in reaches an open removal.
const REMOVAL_FIELDS: string[] = ['companyEmail', 'ringCentralNumber', 'ringCentralExtension', 'datEmail', 'truckstopEmail'];
const FIELD_LABELS: Record<string, string> = { companyEmail: 'company email', ringCentralNumber: 'RingCentral number', ringCentralExtension: 'extension', personalEmail: 'personal email', personalPhone: 'personal phone', telegram: 'Telegram', datEmail: 'DAT sign-in', truckstopEmail: 'Truckstop sign-in', legalName: 'legal name', lastDay: 'last day', leftReason: 'reason for leaving', leavingReason: 'leaving decision and reason' };
/**
 * People already working here (designed and approved 2026-11-02). Rows come from a CSV the browser reads, or from the
 * one-person form: nothing is kept but the records, each row is checked again when it is added, and the file never reaches
 * storage. Each person becomes Active with no application, IT setup, alert or message; the paperwork catches up through a
 * link the manager sends, reviewed in ReviewService. Events hold counts and flags, never values.
 */
@Injectable()
export class ExistingDispatchersService {
 constructor(private readonly db: DataSource, private readonly config: ConfigService, private readonly alerts: NotificationsService) {}
 private get fictionalOnly() { return !(this.config.get('NODE_ENV') === 'production' || this.config.get('DEPLOYMENT_PURPOSE') === 'production'); }

 async options() {
  const [mcs, archivedMcs, archivedTeams, teams, jobTitles, accountsOnlyMcs] = await Promise.all([
   this.db.query(`SELECT id, name FROM mcs WHERE "archivedAt" IS NULL AND NOT "accountsOnly" ORDER BY "nameKey"`),
   this.db.query(`SELECT id, name FROM mcs WHERE "archivedAt" IS NOT NULL ORDER BY "nameKey"`),
   this.db.query(`SELECT t.id, t.name, t."mcId" FROM teams t WHERE t."archivedAt" IS NOT NULL ORDER BY t."nameKey"`),
   this.db.query(`SELECT t.id, t.name, t."mcId", CASE WHEN l.id IS NULL THEN NULL ELSE l."firstName" || ' ' || l."lastName" END AS lead
    FROM teams t LEFT JOIN dispatch_members l ON l.id = t."leadMemberId" WHERE t."archivedAt" IS NULL ORDER BY t."nameKey"`),
   this.db.query(`SELECT id, name FROM job_titles WHERE "archivedAt" IS NULL ORDER BY "nameKey"`),
   // Someone who left may have worked at an MC kept for accounts only now.
   this.db.query(`SELECT id, name FROM mcs WHERE "archivedAt" IS NULL AND "accountsOnly" ORDER BY "nameKey"`)]);
  const loadBoardAccounts = await this.db.query(`SELECT id, name, provider, placeholder FROM load_board_accounts WHERE "archivedAt" IS NULL ORDER BY placeholder, "nameKey"`);
  const dispatchers = await this.db.query(`SELECT d.id, d."firstName" || ' ' || d."lastName" AS name, CASE WHEN a."mcId" IS NULL THEN '${NO_MC}' ELSE m.name END AS mc FROM dispatch_members d
   LEFT JOIN member_assignments a ON a."memberId" = d.id AND a."endedAt" IS NULL LEFT JOIN mcs m ON m.id = a."mcId"
   WHERE d.position = 'DISPATCHER' AND d.status <> 'LEFT' AND NOT EXISTS (SELECT 1 FROM member_notices n WHERE n."memberId" = d.id AND n."cancelledAt" IS NULL AND n."finishedAt" IS NULL)
   ORDER BY lower(d."firstName"), lower(d."lastName")`);
  return { mcs, teams, jobTitles, dispatchers, loadBoardAccounts, archivedMcs, archivedTeams, accountsOnlyMcs };
 }
 /** The company emails and numbers in a file that were someone's who left and that nobody holds now (section 44). */
 private async withFormers(em: EntityManager, known: Known, rows: ExistingRowDto[]): Promise<Known> {
  const formers = new Map<string, FormerOwner[]>();
  // The owner maps include people who left; only someone here now holding it means it isn't asked about (it's shared or already here).
  const free = (kind: SharedKind, value: string) => !((kind === 'EMAIL' ? known.companyOwners.get(value.toLowerCase()) : known.numberOwners.get(digits(value))) ?? []).some(id => known.byId.get(id)?.status !== 'LEFT');
  for (const kind of ['EMAIL', 'RINGCENTRAL'] as const) {
   const values = [...new Set(rows.map(row => ((kind === 'EMAIL' ? row.companyEmail : row.ringCentralNumber) ?? '').trim()).filter(value => value && free(kind, value)))];
   // One query per kind for the whole file, never one per row.
   const found = await formerOwnersOf(em, kind, values);
   for (const value of values) {
    const list = found.get(sharedKey(kind, value));
    if (list?.length) formers.set(kind === 'EMAIL' ? `EMAIL|${value.toLowerCase()}` : `NUMBER|${digits(value)}`, list);
   }
  }
  const earlier = new Map<string, string>();
  if (formers.size) for (const row of await em.query(`SELECT id, "previousMemberId" FROM dispatch_members WHERE "previousMemberId" IS NOT NULL`) as { id: string; previousMemberId: string }[]) earlier.set(row.id, row.previousMemberId);
  return { ...known, formers, earlier };
 }
 private async known(em: EntityManager): Promise<Known> {
  const mcs: { id: string; name: string; archived: boolean; accountsOnly: boolean }[] = await em.query(`SELECT id, name, "archivedAt" IS NOT NULL AS archived, "accountsOnly" FROM mcs`);
  const teams: { id: string; name: string; mcId: string; lead: string | null; archived: boolean }[] = await em.query(`SELECT t.id, t.name, t."mcId", t."archivedAt" IS NOT NULL AS archived,
    CASE WHEN l.id IS NULL THEN NULL ELSE l."firstName" || ' ' || l."lastName" END AS lead FROM teams t LEFT JOIN dispatch_members l ON l.id = t."leadMemberId"`);
  const titles: { id: string; name: string; archived: boolean }[] = await em.query(`SELECT id, name, "archivedAt" IS NOT NULL AS archived FROM job_titles`);
  // Everyone, current or left. For someone who left, their MC is where they last worked.
  const members: KnownMember[] = await em.query(`SELECT d.id, d."firstName" || ' ' || d."lastName" AS name, d.position, d.status, m.name AS mc, a.id IS NOT NULL AND a."endedAt" IS NULL AS placed,
    EXISTS (SELECT 1 FROM member_notices n WHERE n."memberId" = d.id AND n."cancelledAt" IS NULL AND n."finishedAt" IS NULL) AS leaving, e."memberId" IS NOT NULL AS "handAdded",
    EXISTS (SELECT 1 FROM dispatch_members x WHERE x."previousMemberId" = d.id) AS returned, (d."leftDecision" IS NOT NULL OR d."leftCategory" IS NOT NULL) AS "hasLeavingReason",
    CASE WHEN d.status = 'LEFT' AND coalesce(e."leftDateKnown", true) THEN to_char(d."leftAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD') END AS "leftOn"
   FROM dispatch_members d LEFT JOIN existing_member_records e ON e."memberId" = d.id
   LEFT JOIN LATERAL (SELECT * FROM member_assignments x WHERE x."memberId" = d.id AND (x."endedAt" IS NULL OR d.status = 'LEFT') ORDER BY x."startedAt" DESC, x."createdAt" DESC LIMIT 1) a ON true
   LEFT JOIN mcs m ON m.id = a."mcId"`);
  // Every contact detail with whose it is: added by hand, set up by IT, an applicant's verified email and phone, or added by a manager.
  const rows: { id: string; company: string | null; personal: string | null; phone: string | null }[] = await em.query(`
   SELECT r."memberId" AS id, r."companyEmail" AS company, r."personalEmail" AS personal, r."personalPhone" AS phone FROM existing_member_records r
   UNION ALL SELECT d.id, r."companyEmail",
     -- A personal email or phone an administrator corrected replaces the application's, as everywhere else (cleared stays cleared).
     CASE WHEN d."correctedDetails" ? 'personalEmail' THEN d."correctedDetails"->>'personalEmail' ELSE i.email END,
     CASE WHEN d."correctedDetails" ? 'personalPhoneNumber' THEN d."correctedDetails"->>'personalPhoneNumber' ELSE s.fields->>'personalPhoneNumber' END
    FROM dispatch_members d JOIN dispatcher_applications a ON a.id = d."applicationId" JOIN invitations i ON i.id = a."invitationId"
    LEFT JOIN it_onboarding_requests r ON r."applicationId" = a.id AND r."cancelledAt" IS NULL LEFT JOIN LATERAL (SELECT fields FROM application_submissions x WHERE x."applicationId" = a.id ORDER BY x.version DESC LIMIT 1) s ON true
   UNION ALL SELECT r."memberId", r."companyEmail", NULL, NULL FROM it_onboarding_requests r WHERE r."memberId" IS NOT NULL AND r."companyEmail" IS NOT NULL AND r."cancelledAt" IS NULL
   UNION ALL SELECT c."memberId", CASE WHEN c.kind = 'EMAIL' THEN c.value END, CASE WHEN c.kind = 'EMAIL' THEN c.value END, CASE WHEN c.kind = 'PHONE' THEN c.value END FROM member_contacts c WHERE c."removedAt" IS NULL
   UNION ALL SELECT x."memberId", x."companyEmail", NULL, NULL FROM member_company_accounts x WHERE x.status <> 'CLOSED' AND x."companyEmail" IS NOT NULL
   UNION ALL SELECT x."memberId", x.value, NULL, NULL FROM member_shared_accounts x WHERE x.kind = 'EMAIL' AND x."handedOverAt" IS NOT NULL AND x."endedAt" IS NULL`);
  // Who owns each company email and RingCentral number (section 35): the same sources without staff-added contacts, which are anyone's.
  const accounts: { id: string; kind: 'EMAIL' | 'NUMBER'; value: string; onRecord: boolean }[] = await em.query(`
   SELECT "memberId" AS id, 'EMAIL' AS kind, "companyEmail" AS value, true AS "onRecord" FROM existing_member_records WHERE "companyEmail" IS NOT NULL
   UNION ALL SELECT "memberId", 'NUMBER', "ringCentralNumber", true FROM existing_member_records WHERE "ringCentralNumber" IS NOT NULL
   UNION ALL SELECT coalesce(r."memberId", d.id), x.kind, x.value, false FROM it_onboarding_requests r LEFT JOIN dispatch_members d ON d."applicationId" = r."applicationId"
    CROSS JOIN LATERAL (VALUES ('EMAIL', r."companyEmail"), ('NUMBER', r."assignedRingCentralPhoneNumber")) x(kind, value) WHERE r."cancelledAt" IS NULL AND x.value IS NOT NULL AND coalesce(r."memberId", d.id) IS NOT NULL
   UNION ALL SELECT "memberId", x.kind, x.value, false FROM member_company_accounts CROSS JOIN LATERAL (VALUES ('EMAIL', "companyEmail"), ('NUMBER', "ringCentralNumber")) x(kind, value) WHERE status <> 'CLOSED' AND x.value IS NOT NULL
   UNION ALL SELECT "memberId", CASE WHEN kind = 'EMAIL' THEN 'EMAIL' ELSE 'NUMBER' END, value, false FROM member_shared_accounts WHERE "handedOverAt" IS NOT NULL AND "endedAt" IS NULL`);
  const accountKey = (kind: 'EMAIL' | 'NUMBER', value: string) => kind === 'EMAIL' ? value.toLowerCase() : digits(value);
  const companyOwners = new Map<string, string[]>(), numberOwners = new Map<string, string[]>(), onRecord = new Map<string, string>();
  for (const account of accounts) {
   const map = account.kind === 'EMAIL' ? companyOwners : numberOwners, key = accountKey(account.kind, account.value), ids = map.get(key) ?? [];
   if (!key) continue;
   if (!ids.includes(account.id)) ids.push(account.id);
   map.set(key, ids);
   if (account.onRecord) onRecord.set(`${account.kind}|${key}|${account.id}`, account.id);
  }
  // Movable only when nothing but the manager's record holds it: an IT setup, another company's account or a hand-over would keep a second owner.
  for (const account of accounts) if (!account.onRecord) onRecord.delete(`${account.kind}|${accountKey(account.kind, account.value)}|${account.id}`);
  const openRemoval = new Set<string>((await em.query(`SELECT "memberId" FROM it_removal_requests WHERE "cancelledAt" IS NULL AND "completedAt" IS NULL`)).map((row: { memberId: string }) => row.memberId));
  const owners = (pick: (row: typeof rows[number]) => string | null, normal: (value: string) => string) => {
   const map = new Map<string, string[]>();
   for (const row of rows) { const value = pick(row); if (!value) continue; const key = normal(value), ids = map.get(key) ?? []; if (!ids.includes(row.id)) ids.push(row.id); map.set(key, ids); }
   return map;
  };
  const records: KnownRecord[] = await em.query(`SELECT r."memberId", r."companyEmail", r."ringCentralNumber", r."ringCentralExtension", r."personalEmail", r."personalPhone", r.telegram, r."datEmail", r."truckstopEmail",
    r."legalFirstName", r."legalLastName", r."leftDateKnown", coalesce((SELECT array_agg(lower(o.name)) FROM member_other_names o WHERE o."memberId" = r."memberId"), '{}') AS "otherNames",
    greatest(CASE WHEN r."startDateKnown" THEN to_char(d."joinedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD') END,
     (SELECT to_char(max(p."startedAt") AT TIME ZONE 'UTC', 'YYYY-MM-DD') FROM member_assignments p WHERE p."memberId" = r."memberId" AND r."periodDateKnown")) AS "earliestLeftOn",
    EXISTS (SELECT 1 FROM it_removal_requests x WHERE x."memberId" = r."memberId" AND x."cancelledAt" IS NULL AND x."completedAt" IS NOT NULL) AS "removalDone"
   FROM existing_member_records r JOIN dispatch_members d ON d.id = r."memberId"`);
  const loadBoards = await em.query(`SELECT id, name, provider, placeholder FROM load_board_accounts`);
  const accountMcs = new Map<string, Set<string>>();
  for (const row of await em.query(`SELECT "memberId", "mcId" FROM member_company_accounts WHERE status <> 'CLOSED' AND "mcId" IS NOT NULL`) as { memberId: string; mcId: string }[]) accountMcs.set(row.memberId, (accountMcs.get(row.memberId) ?? new Set()).add(row.mcId));
  const active = <T extends { archived: boolean }>(items: T[]) => items.filter(item => !item.archived);
  return { loadBoards, accountMcs, companyOwners, numberOwners, onRecord, openRemoval, mcs:new Map(active(mcs).filter(item => !item.accountsOnly).map(item => [listNameKey(item.name), item])),
   // Where someone who left last worked: archived and accounts-only MCs too, since it's their history (the user's decision 2026-12-01).
   placeMcs: new Map([...mcs].sort((a, b) => Number(b.archived) - Number(a.archived)).map(item => [listNameKey(item.name), item])), teams: active(teams), titles: new Map(active(titles).map(item => [listNameKey(item.name), item.id])),
   allMcs: new Map([...mcs].sort((a, b) => Number(b.archived) - Number(a.archived)).map(item => [listNameKey(item.name), item])), allTeams: teams, allTitles: new Map([...titles].sort((a, b) => Number(b.archived) - Number(a.archived)).map(item => [listNameKey(item.name), item.id])),
   members, byId: new Map(members.map(item => [item.id, item])), records: new Map(records.map(item => [item.memberId, item])),
   companyEmails: owners(row => row.company, value => value.toLowerCase()), personalEmails: owners(row => row.personal, value => value.toLowerCase()), phones: owners(row => row.phone, digits) };
 }
 /** Whether a contact detail belongs to someone here now other than this person. */
 private static usedByCurrent(known: Known, map: Map<string, string[]>, value: string, except?: string) {
  return (map.get(value) ?? []).some(id => id !== except && known.byId.get(id)?.status !== 'LEFT');
 }
 /** Checks every row against the lists and the people already recorded. Pure: nothing is written. */
 private evaluate(rows: ExistingRowDto[], known: Known, signIns: Set<string>) {
  const today = usDay('latest'), choices = new Map<string, Choice>();
  const current = known.members.filter(item => item.status !== 'LEFT'), gone = known.members.filter(item => item.status === 'LEFT');
  const choice = (entry: Omit<Choice, 'rows'>, row: number) => {
   const key = `${entry.field}|${entry.forSupports ? 'supports' : ''}|${listNameKey(entry.mc ?? '')}|${listNameKey(entry.text)}`;
   const found = choices.get(key) ?? { ...entry, rows: [] };
   found.rows.push(row); choices.set(key, found);
  };
  const seenCompany = new Map<string, number>(), seenPersonal = new Map<string, number>(), seenPhone = new Map<string, number>(), seenName = new Map<string, number>(), seenAnyName = new Map<string, number>(), seenNoMc = new Map<string, number>();
  // Each person who left comes back once: a second row saying so is a problem on that row.
  const cameBack = new Map<string, number>();
  const results: RowResult[] = rows.map(row => {
   const first = text(row.firstName), last = text(row.lastName), problems: string[] = [], { position, supportType, known: positionKnown } = readPosition(text(row.position));
   const name = `${first} ${last}`.trim(), status = readStatus(text(row.status)), left = status.left;
   let state: RowStatus = 'READY', mcId: string | null = null, teamId: string | null = null, jobTitleId: string | null = null, supportsTeamId: string | null = null, already = '', sameName = false, noMc = false, mcFromTeam = false;
   let match: AlreadyMatch | null = null, previousMemberId: string | null = null;
   if (!first || !last) problems.push('First and last name are both needed.');
   if (first.length > 100 || last.length > 100) problems.push('Names can be up to 100 characters.');
   if (!positionKnown) problems.push(`Position “${text(row.position)}” should be Dispatcher, Support or Updater.`);
   if (status.problem) problems.push(status.problem);
   const started = text(row.startedOn), startedOn = started ? fileDate(started) : null;
   // An empty start date is fine: it can be added on their page later. A date that can't be read is a mistake to fix.
   if (started && !startedOn) problems.push(`Started on “${started}” isn’t a date.`);
   else if (startedOn && startedOn > today) problems.push('Started on can’t be in the future.');
   else if (startedOn && startedOn < '1980-01-01') problems.push(`Started on “${started}” is too long ago.`);
   // Someone who left: the last day may be blank (not recorded yet), and a reason without health or other private details.
   const leftText = text(row.leftOn), leftOn = left && leftText ? fileDate(leftText) : null, reason = text(row.leftReason);
   if (!left && (leftText || reason)) problems.push('A last day or reason is only for someone who left. Set their status to Left, or leave these empty.');
   if (left && leftText && !leftOn) problems.push(`Last day “${leftText}” isn’t a date.`);
   else if (leftOn && leftOn > today) problems.push('The last day can’t be in the future. For someone still working here, record their notice on their page.');
   else if (leftOn && startedOn && leftOn < startedOn) problems.push('The last day can’t be before they started.');
   else if (leftOn && leftOn < '1980-01-01') problems.push(`Last day “${leftText}” is too long ago.`);
   if (reason.length > 500) problems.push('The reason can be up to 500 characters.');
   const leaving = readLeaving(text(row.leftDecision), text(row.leftCategory));
   if (!left && (text(row.leftDecision) || text(row.leftCategory))) problems.push('A leaving reason is only for someone who left. Set their status to Left, or leave these empty.');
   else problems.push(...leaving.problems);
   for (const [label, value] of [['NDA', text(row.ndaSignedOn)], ['SOP', text(row.sopSignedOn)]] as const) {
    if (!value) continue;
    const date = fileDate(value);
    if (!date) problems.push(`${label} signed on “${value}” isn’t a date.`);
    else if (date > today) problems.push(`${label} signed on can’t be in the future.`);
   }
   // Legal and other names, in Latin letters like every name in the workspace.
   const legalFirst = text(row.legalFirstName), legalLast = text(row.legalLastName);
   // The form's list keeps each name's MC (any MC, archived too, since it may be where they used to work).
   const listed = row.otherNameList?.map(item => ({ name: text(item.name).replace(/\s+/g, ' '), mcId: item.mcId ?? null })).filter((item, index, all) => item.name && all.findIndex(other => other.name.toLowerCase() === item.name.toLowerCase()) === index);
   const otherNames = listed ? listed.map(item => item.name) : splitNames(row.otherNames), otherNameMcs = listed ? listed.map(item => item.mcId) : otherNames.map(() => null);
   if (otherNameMcs.some(id => id && ![...known.allMcs.values()].some(mc => mc.id === id))) problems.push('An MC chosen for another name no longer exists.');
   if ([legalFirst, legalLast].some(value => value && (value.length > 100 || !NAME.test(value)))) problems.push('The legal name uses Latin letters, up to 100 each.');
   if (otherNames.length > 10) problems.push('Up to 10 other names.');
   if (otherNames.some(value => value.length > 100 || !NAME.test(value))) problems.push('Other names use Latin letters, separated by ;.');
   const company = text(row.companyEmail).toLowerCase(), personal = text(row.personalEmail).toLowerCase(), number = text(row.ringCentralNumber), phone = text(row.personalPhone);
   for (const [label, value] of [['Company email', company], ['Personal email', personal]] as const) {
    if (!value) continue;
    if (!EMAIL.test(value) || value.length > 254) problems.push(`${label} “${value}” doesn’t look right.`);
    else if (this.fictionalOnly && !value.endsWith('@example.test')) problems.push(`Outside production, ${label.toLowerCase()} must be a fictional example.test address.`);
   }
   for (const [label, value] of [['RingCentral number', number], ['Personal phone', phone]] as const) if (value && (value.length > 40 || !INTERNATIONAL_PHONE_PATTERN.test(value))) problems.push(`${label} “${value}” should have 7 to 15 digits.`);
   if (text(row.telegram) && !telegramUsername(text(row.telegram))) problems.push('Telegram should be a username, like @alexmoreno.');
   if (text(row.ringCentralExtension) && !EXTENSION.test(text(row.ringCentralExtension))) problems.push('The extension should be digits, up to 6.');
   // Never repeats what was in the cell: it may be a password.
   for (const [label, value] of [['DAT', text(row.datEmail).toLowerCase()], ['Truckstop', text(row.truckstopEmail).toLowerCase()]] as const) {
    if (!value) continue;
    if (!EMAIL.test(value) || value.length > 254) problems.push(`The ${label} sign-in isn’t an email address. This column takes the sign-in email only, never a password.`);
    else if (this.fictionalOnly && !value.endsWith('@example.test')) problems.push(`Outside production, the ${label} sign-in must be a fictional example.test address.`);
   }
   // Which load board account each sign-in is on (section 33). A name the list doesn't know is a choice; none is "account not recorded".
   const seatAccounts: Record<Provider, string | null> = { DAT: null, TRUCKSTOP: null };
   for (const [provider, label, email, named] of [['DAT', 'DAT', text(row.datEmail), text(row.datAccount)], ['TRUCKSTOP', 'Truckstop', text(row.truckstopEmail), text(row.truckstopAccount)]] as const) {
    if (!named) continue;
    if (!email) { problems.push(`A ${label} account needs the ${label} sign-in email in the same row.`); continue; }
    const found = known.loadBoards.find(item => item.provider === provider && listNameKey(item.name) === listNameKey(named));
    if (found) seatAccounts[provider] = found.placeholder ? null : found.id;
    else choice({ field: provider === 'DAT' ? 'datAccount' : 'truckstopAccount', text: named }, row.row);
   }
   // A company email or RingCentral number someone here now owns, on a row naming a different person (section 35): not the
   // same person, but one using it, or the one it really belongs to. Asked about below. Someone who left shares nothing.
   const sharedHits = new Map<string, ('companyEmail' | 'ringCentralNumber')[]>();
   if (!left) for (const [field, value, map] of [['companyEmail', company, known.companyOwners], ['ringCentralNumber', number ? digits(number) : '', known.numberOwners]] as const) {
    if (value) for (const id of map.get(value) ?? []) {
     const person = known.byId.get(id);
     if (person && person.status !== 'LEFT' && listNameKey(person.name) !== listNameKey(name)) sharedHits.set(id, [...(sharedHits.get(id) ?? []), field]);
    }
   }
   // Someone already recorded, by a contact detail: here now first, then someone who left.
   const contactMatches: { id: string; label: string }[] = [];
   for (const [value, map, label] of [[company, known.companyEmails, 'company email'], [personal, known.personalEmails, 'personal email'], [phone ? digits(phone) : '', known.phones, 'personal phone'], [number ? digits(number) : '', known.numberOwners, 'RingCentral number']] as const) {
    const shareable = label === 'company email' || label === 'RingCentral number';
    if (value) for (const id of map.get(value) ?? []) {
     if (shareable && sharedHits.has(id)) continue;
     // A number is only someone else's when the names differ; the same name is the same person here now.
     if (label === 'RingCentral number' && (known.byId.get(id)?.status === 'LEFT' || listNameKey(known.byId.get(id)?.name ?? '') !== listNameKey(name))) continue;
     if (!contactMatches.some(item => item.id === id)) contactMatches.push({ id, label });
    }
   }
   const hereNow = contactMatches.find(item => known.byId.get(item.id)?.status !== 'LEFT'), wentAway = contactMatches.find(item => known.byId.get(item.id)?.status === 'LEFT');
   if (hereNow) {
    const person = known.byId.get(hereNow.id)!;
    already = left ? `Same ${hereNow.label} as ${person.name}, who works here now. This row is left out.` : `Already in the workspace with this ${hereNow.label}. This row is left out.`;
    match = { id: person.id, name: person.name, status: person.status, why: `same ${hereNow.label} as ${person.name}`, options: left ? [] : ['FILL'], fills: [] };
   } else if (wentAway && !row.differentPerson) {
    const person = known.byId.get(wentAway.id)!, since = person.leftOn ? `, who left ${person.leftOn}` : ', who left';
    if (left) {
     already = `Already recorded as someone who left (same ${wentAway.label} as ${person.name}).`;
     match = { id: person.id, name: person.name, status: person.status, why: `same ${wentAway.label} as ${person.name}${since}`, options: ['FILL', 'DIFFERENT'], fills: [] };
    } else if (row.alreadyAction === 'CAME_BACK' && !person.returned) {
     const earlier = cameBack.get(person.id);
     if (earlier !== undefined) problems.push(`Row ${earlier} already says ${person.name} came back.`);
     else { cameBack.set(person.id, row.row); previousMemberId = person.id; }
    }
    else {
     already = person.returned ? `Same ${wentAway.label} as ${person.name}, who left and has already come back. This row is left out.` : `Same ${wentAway.label} as ${person.name}${since}. Choose if they came back.`;
     match = { id: person.id, name: person.name, status: person.status, why: `same ${wentAway.label} as ${person.name}${since}`, options: person.returned ? [] : ['CAME_BACK', 'DIFFERENT'], fills: [] };
    }
   }
   for (const [value, seen, label] of [[company, seenCompany, 'company email'], [personal, seenPersonal, 'personal email'], [phone ? digits(phone) : '', seenPhone, 'personal phone']] as const) {
    if (!value) continue;
    const earlier = seen.get(value);
    if (earlier !== undefined) problems.push(`Same ${label} as row ${earlier}.`); else seen.set(value, row.row);
   }
   // The same person twice in one file, however their contact details are written. The first row stays ready.
   const sameInFile = (key: string, label: string) => {
    const earlier = seenName.get(key);
    if (earlier === undefined) seenName.set(key, row.row);
    else if (!already && !row.differentPerson) { problems.push(`Same ${label} as row ${earlier}. Left out unless you say they’re different people.`); sameName = true; }
   };
   // Someone who left, by name and where they last worked: recorded already unless the row says otherwise.
   const leftByName = (mcName: string | null) => {
    const person = gone.find(item => item.position === position && listNameKey(item.name) === listNameKey(name) && (position === 'SUPPORT' || listNameKey(item.mc ?? '') === listNameKey(mcName ?? '')));
    if (!person || already || row.differentPerson) return;
    already = `Already recorded as someone who left (same name${position === 'DISPATCHER' ? ' and MC' : ''} as ${person.name}).`; sameName = true;
    match = { id: person.id, name: person.name, status: person.status, why: `same name${position === 'DISPATCHER' ? ' and MC' : ''} as ${person.name}, who left${person.leftOn ? ` ${person.leftOn}` : ''}`, options: ['FILL', 'DIFFERENT'], fills: [] };
   };
   if (position === 'DISPATCHER') {
    // Independent is a team choice under an MC (section 31): in the MC column it counts as a blank MC, so a team in the row
    // still brings its MC and with none they have no MC yet; in the team column (like No team yet) it means no team under the row's MC.
    const mcRaw = text(row.mc), mcText = listNameKey(mcRaw) === listNameKey(INDEPENDENT) ? '' : mcRaw, teamText = text(row.team), titleText = text(row.jobTitle);
    const named = listNameKey(mcText) !== listNameKey(NO_MC) && !!mcText, wantsTeam = !!teamText && ![NOT_LISTED_TEAM, INDEPENDENT].map(listNameKey).includes(listNameKey(teamText));
    // Someone who left may have worked for an MC or team that's archived now. A team nobody has now is left blank instead of asking.
    const mcList = left ? known.placeMcs : known.mcs, teamList = left ? known.allTeams : known.teams, titleList = left ? known.allTitles : known.titles;
    const mc = named ? mcList.get(listNameKey(mcText)) : undefined;
    let teamMc: string | null = null;
    if (named && !mc) choice({ field: 'mc', text: mcText }, row.row);
    mcId = mc?.id ?? null;
    if (!named) {
     // Every team belongs to one MC, so a team with no MC brings its MC. "No MC yet" says to leave them out of any team for now.
     const teams = !mcText && wantsTeam ? matchingTeams(teamList, teamText) : [];
     const owner = teams.length === 1 ? [...mcList.values()].find(item => item.id === teams[0].mcId) : undefined;
     if (owner) { mcId = owner.id; teamId = teams[0].id; teamMc = owner.name; mcFromTeam = true; }
     else if (!mcText && wantsTeam && !left) choice({ field: 'team', text: teamText }, row.row);
     else noMc = true;
    }
    if (mc && wantsTeam) {
     const team = matchingTeams(teamList.filter(item => item.mcId === mc.id), teamText)[0];
     if (team) teamId = team.id; else if (!left) choice({ field: 'team', text: teamText, mc: mc.name }, row.row);
    }
    jobTitleId = titleList.get(listNameKey(titleText)) ?? null;
    // A position it can't read says so once: it may not be a dispatcher at all, so nothing is asked about a job title until it's corrected.
    // Someone who left needs a job title only when the file has one.
    if (positionKnown && !titleText && !left) problems.push('Job title is empty.');
    else if (positionKnown && titleText && !jobTitleId) choice({ field: 'jobTitle', text: titleText }, row.row);
    // A blank MC with a team we can't find is still to be chosen, so it can't match anyone's MC yet.
    const mcPending = !named && !noMc && !mcFromTeam, mcName = mc?.name ?? teamMc ?? mcText, nameKey = listNameKey(name);
    if (left) { if (!mcPending) leftByName(mcName); }
    else {
     // Someone with no MC yet could be anyone of that name, so setting their MC with a second upload can't add them twice.
     const sameNames = current.filter(item => item.position === 'DISPATCHER' && listNameKey(item.name) === nameKey);
     if (!already && !row.differentPerson && sameNames.some(item => !item.placed || noMc)) {
      already = 'Same name as someone in the workspace, and one of them has no MC yet. Left out unless you say they’re different people. To set an MC, use their page.'; sameName = true;
     } else if (!already && !row.differentPerson && !mcPending && sameNames.some(item => listNameKey(item.mc ?? '') === listNameKey(mcName ?? ''))) {
      already = 'Same name and MC as someone in the workspace. Left out unless you say they’re different people.'; sameName = true;
     }
    }
    if (name) {
     const earlier = noMc ? seenAnyName.get(nameKey) : seenNoMc.get(nameKey);
     if (earlier !== undefined && !already && !row.differentPerson) { problems.push(`Same name as row ${earlier}, and one of them has no MC yet. Left out unless you say they’re different people.`); sameName = true; }
     else if (!mcPending) sameInFile(`DISPATCHER|${left ? 'LEFT' : ''}|${nameKey}|${listNameKey(mcName ?? '')}`, 'name and MC');
     if (!seenAnyName.has(nameKey)) seenAnyName.set(nameKey, row.row);
     if (noMc && !seenNoMc.has(nameKey)) seenNoMc.set(nameKey, row.row);
    }
   } else {
    // A team and no dispatcher means the whole team. With a dispatcher named, any team in the row is ignored: they work where their dispatcher works.
    // Someone who left assisted somebody once; nothing about whom is needed now.
    const noMcText = listNameKey(text(row.mc)) === listNameKey(NO_MC), teamText = text(row.team), namesDispatcher = !!text(row.supports) || !!row.supportsMemberId;
    // A row about someone here now isn't added: its MC can be where they have an account (section 40 records their position there).
    if ((text(row.mc) && !noMcText && !hereNow) || text(row.jobTitle)) problems.push(`${capitalized(aSupport(supportType))} has no MC or job title of their own. Leave them empty.`);
    if (!left) {
     if (row.supportsTeamId && namesDispatcher) problems.push('Choose a dispatcher or a team, not both.');
     if (row.supportsTeamId) {
      if (known.teams.some(item => item.id === row.supportsTeamId)) supportsTeamId = row.supportsTeamId; else problems.push(`Choose an active team for ${aSupport(supportType)}.`);
     } else if (!namesDispatcher && teamText) {
      const teams = matchingTeams(known.teams, teamText);
      if (teams.length === 1) supportsTeamId = teams[0].id; else choice({ field: 'team', text: teamText, forSupports: true }, row.row);
     }
     if (!already && !row.differentPerson && current.some(item => item.position === 'SUPPORT' && listNameKey(item.name) === listNameKey(name))) {
      already = 'Same name as a support or updater in the workspace. Left out unless you say they’re different people.'; sameName = true;
     }
    } else leftByName(null);
    if (name) sameInFile(`SUPPORT|${left ? 'LEFT' : ''}|${listNameKey(name)}`, 'name');
   }
   // What filling in would add to the record already there: only empty values, never a different one.
   if (match?.options.includes('FILL')) {
    const record = known.records.get(match.id), person = known.byId.get(match.id)!;
    if (!record) match.options = match.options.filter(option => option !== 'FILL');
    else {
     const values: Record<string, string> = { companyEmail: company, ringCentralNumber: number, ringCentralExtension: text(row.ringCentralExtension), personalEmail: personal, personalPhone: phone,
      telegram: telegramUsername(text(row.telegram)) ?? '', datEmail: text(row.datEmail).toLowerCase(), truckstopEmail: text(row.truckstopEmail).toLowerCase() };
     const usedElsewhere = (field: string, value: string) => (field === 'companyEmail' && ExistingDispatchersService.usedByCurrent(known, known.companyEmails, value, match!.id))
      || (field === 'personalEmail' && ExistingDispatchersService.usedByCurrent(known, known.personalEmails, value, match!.id)) || (field === 'personalPhone' && ExistingDispatchersService.usedByCurrent(known, known.phones, digits(value), match!.id));
     // A finished removal takes no new account: IT is told directly, as Edit recorded details says.
     for (const field of accountFields) if (values[field] && !record[field] && !usedElsewhere(field, values[field]) && !(record.removalDone && REMOVAL_FIELDS.includes(field))) match.fills.push(field);
     if ((legalFirst || legalLast) && !record.legalFirstName && !record.legalLastName) match.fills.push('legalName');
     const newNames = otherNames.filter(item => !record.otherNames.includes(item.toLowerCase()) && listNameKey(item) !== listNameKey(person.name));
     if (newNames.length) match.fills.push(`otherNames:${newNames.length}`);
     if (person.status === 'LEFT' && leftOn && !record.leftDateKnown) {
      if (record.earliestLeftOn && leftOn < record.earliestLeftOn) problems.push(`The last day can’t be before ${person.name} started, or before their last MC and team began.`);
      else match.fills.push('lastDay');
     }
     // A leaving reason fills an empty one on its own, with or without a last day (section 62).
     if (person.status === 'LEFT' && !person.hasLeavingReason && leaving.decision && leaving.category) match.fills.push('leavingReason');
     // A row with a problem fills in nothing, so a value the check refused never reaches the record.
     if (!match.fills.length || problems.length) match.options = match.options.filter(option => option !== 'FILL');
    }
   }
   // Someone here now who also works, or worked, at another of our companies: the row can record their account there (section 33).
   if (match && hereNow && !left && !problems.length) {
    const atMc = known.allMcs.get(listNameKey(text(row.mc))), person = known.byId.get(match.id)!;
    const adds = [...(company ? ['company email'] : []), ...(number ? ['RingCentral number'] : []), ...(listNameKey(name) !== listNameKey(person.name) ? ['other name'] : []),
     ...(text(row.datEmail) ? ['DAT seat'] : []), ...(text(row.truckstopEmail) ? ['Truckstop seat'] : [])];
    if (atMc && listNameKey(atMc.name) !== listNameKey(person.mc ?? '') && !known.accountMcs.get(person.id)?.has(atMc.id) && (company || number)) { match.options.push('ACCOUNT'); match.account = { mcId: atMc.id, mc: atMc.name, adds }; }
   }
   const fill = !!match && row.alreadyAction === 'FILL' && match.options.includes('FILL');
   const account = !!match && row.alreadyAction === 'ACCOUNT' && match.options.includes('ACCOUNT');
   if (already) { state = 'ALREADY'; problems.unshift(already); }
   // Someone else's email or number (section 35). Moving it takes it off a record a manager typed, never off IT's records or
   // another company's account, and not while IT is removing that person's accounts.
   let shared: SharedMatch | null = null;
   if (sharedHits.size && !already) {
    const owners = [...sharedHits].map(([id, fields]) => ({ id, name: known.byId.get(id)!.name, fields }));
    const movable = owners.every(owner => !known.openRemoval.has(owner.id) && owner.fields.every(field => {
     const key = field === 'companyEmail' ? `EMAIL|${company}` : `NUMBER|${digits(number)}`;
     return known.onRecord.get(`${key}|${owner.id}`) === owner.id && (field === 'companyEmail' ? known.companyOwners.get(company) : known.numberOwners.get(digits(number)))!.length === 1;
    }));
    shared = { owners, options: ['SHARED', ...(movable ? ['MOVE_SHARED', 'MOVE'] as const : []), 'WITHOUT'] };
   }
   const sharedAction = shared && row.sharedAction && shared.options.includes(row.sharedAction) ? row.sharedAction : null;
   // An email or number that was someone's who left and nobody holds now (section 44): the row asks what to do.
   // Never their own: a row saying they came back leaves out that record and the ones it came back from.
   // Every record of that person: the ones they came back from and the ones made when they came back.
   const self = new Set<string>();
   const samePerson = (start: string) => {
    const queue = [start];
    for (let id = queue.pop(); id; id = queue.pop()) {
     if (self.has(id)) continue;
     self.add(id);
     const before = known.earlier?.get(id); if (before) queue.push(before);
     for (const [later, prior] of known.earlier ?? []) if (prior === id) queue.push(later);
    }
   };
   if (previousMemberId) samePerson(previousMemberId);
   // A row that fills in a record or adds an account at another company writes its values too, onto the person it matched.
   const acting = fill || account;
   if (acting && match) samePerson(match.id);
   const previousHits = ([['companyEmail', company ? `EMAIL|${company}` : ''], ['ringCentralNumber', number ? `NUMBER|${digits(number)}` : '']] as const)
    .filter(([field]) => !already || (fill ? match!.fills.includes(field) : account))
    .flatMap(([field, key]) => { const former = key ? known.formers?.get(key)?.find(item => !self.has(item.memberId)) : undefined; return former ? [{ field, name: former.name, until: former.until }] : []; });
   const previous = previousHits.length ? previousHits : null, previousAction = previous ? row.previousOwnerAction ?? null : null;
   const dropped = previousAction === 'WITHOUT' ? previous!.map(item => item.field) : [];
   // Until IT confirmed it or the row says without, a fill or an account waits (the row shows under Was someone else's).
   let filling = fill, adding = account;
   if (previous && acting && !previousAction) filling = adding = false;
   // A dropped number takes its extension with it, so no record keeps an extension with no number.
   if (fill && dropped.length) {
    match!.fills = match!.fills.filter(field => !dropped.includes(field as 'companyEmail') && !(field === 'ringCentralExtension' && dropped.includes('ringCentralNumber')));
    filling = filling && match!.fills.length > 0;
    // Nothing left to fill in: Fill isn't offered, as for a row that never had anything to fill.
    if (!match!.fills.length) match!.options = match!.options.filter(option => option !== 'FILL');
   }
   if (account && dropped.length && !(company && !dropped.includes('companyEmail')) && !(number && !dropped.includes('ringCentralNumber'))) adding = false;
   // What is left to close once a "without" choice took its value off, so Ask IT never asks about nothing.
   const accountsLeft = left && !!((company && !dropped.includes('companyEmail')) || (number && !dropped.includes('ringCentralNumber')) || text(row.datEmail) || text(row.truckstopEmail));
   return { row: row.row, name, position, supportType, status: state, problems, sameName, mcId, teamId, jobTitleId, supportsMemberId: null, supportsTeamId, supportsRow: null, startedOn, noMc, mcFromTeam, sharesSignIn: false,
    left, leftOn, leftDecision: left ? leaving.decision : null, leftCategory: left ? leaving.category : null, hasAccounts: accountsLeft, askIt: accountsLeft && !!row.askIt, otherNames, otherNameMcs, match, fill: filling, previousMemberId, seatAccounts, account: adding, shared, sharedAction, previous, previousAction, dropped };
  });
  for (const result of results) if (result.status === 'READY' && result.problems.length) result.status = 'PROBLEM';
  for (const entry of choices.values()) for (const number of entry.rows) { const result = results.find(item => item.row === number)!; if (result.status === 'READY') result.status = 'CHOICE'; }
  // Someone else's email or number needs a choice for the row (section 35).
  for (const result of results) if (result.status === 'READY' && result.shared && !result.sharedAction) result.status = 'CHOICE';
  for (const result of results) if (result.status === 'READY' && result.previous && !result.previousAction) result.status = 'CHOICE';
  // Supports last: their dispatcher may be another row in the same file.
  rows.forEach((row, index) => {
   const result = results[index];
   if (result.position !== 'SUPPORT' || result.status === 'ALREADY' || result.left) return;
   if (row.supportsMemberId) {
    const picked = current.find(item => item.id === row.supportsMemberId && item.position === 'DISPATCHER');
    if (!picked) { result.problems.push(`Choose a current dispatcher for ${aSupport(result.supportType)}.`); result.status = 'PROBLEM'; }
    else if (picked.leaving) { result.problems.push(`“${picked.name}” is leaving. Choose another dispatcher.`); result.status = 'PROBLEM'; }
    else result.supportsMemberId = picked.id;
    return;
   }
   const wanted = listNameKey(text(row.supports));
   if (!wanted) {
    if (result.supportsTeamId || choices.has(`team|supports||${listNameKey(text(row.team))}`)) return;
    result.problems.push('Name the dispatcher they assist, or the team if they assist everyone on it.'); result.status = 'PROBLEM'; return;
   }
   const here = current.filter(item => item.position === 'DISPATCHER' && listNameKey(item.name) === wanted);
   const inFile = results.filter(item => item.position === 'DISPATCHER' && !item.left && listNameKey(item.name) === wanted && item.status !== 'ALREADY');
   if (here.length + inFile.length > 1) { result.problems.push(`More than one dispatcher is called “${text(row.supports)}”. Use Add one person for ${result.supportType === 'UPDATER' ? 'this updater' : 'this support'} and choose their dispatcher from the list.`); result.status = 'PROBLEM'; }
   else if (here[0]?.leaving) { result.problems.push(`“${text(row.supports)}” is leaving. Choose another dispatcher.`); result.status = 'PROBLEM'; }
   else if (here[0]) result.supportsMemberId = here[0].id;
   else if (inFile[0]?.status === 'READY') result.supportsRow = inFile[0].row;
   else if (inFile[0]) { result.problems.push(`“${text(row.supports)}” in row ${inFile[0].row} isn’t ready yet.`); if (result.status === 'READY') result.status = 'CHOICE'; }
   else { result.problems.push(`${result.supportType === 'UPDATER' ? 'Assists' : 'Supports'} “${text(row.supports)}”, who isn’t in this file or the workspace.`); result.status = 'PROBLEM'; }
  });
  // A sign-in used by someone else here or in this file. Allowed, and worth saying before anything is saved. A row that won't be added, or someone who left, shares nothing.
  const signInsOf = (row: ExistingRowDto) => [text(row.datEmail).toLowerCase(), text(row.truckstopEmail).toLowerCase()].filter(Boolean);
  const timesInFile = new Map<string, number>();
  rows.forEach((row, index) => { if (['READY', 'CHOICE'].includes(results[index].status) && !results[index].left) for (const email of new Set(signInsOf(row))) timesInFile.set(email, (timesInFile.get(email) ?? 0) + 1); });
  rows.forEach((row, index) => { results[index].sharesSignIn = !results[index].left && signInsOf(row).some(email => signIns.has(email) || (timesInFile.get(email) ?? 0) > 1); });
  return { results, choices: [...choices.values()] };
 }
 async check(rows: ExistingRowDto[]) {
  const { results, choices } = this.evaluate(rows, await this.withFormers(this.db.manager, await this.known(this.db.manager), rows), await signInsInUse(this.db.manager));
  return { rows: results.map(({ row, name, position, supportType, status, problems, sameName, left, leftOn, hasAccounts, match, shared, sharedAction, previous, previousAction }) => ({ row, name, position, supportType, status, problems, sameName, left, leftOn, hasAccounts, shared, sharedAction, previous, previousAction,
   match: match && { id: match.id, name: match.name, status: match.status, why: match.why, options: match.options, ...(match.account ? { account: match.account } : {}), fills: match.fills.map(fill => fill.startsWith('otherNames:') ? `${fill.slice(11)} other ${fill.slice(11) === '1' ? 'name' : 'names'}` : FIELD_LABELS[fill] ?? fill) } })),
   choices, counts: this.counts(results) };
 }
 private counts(results: RowResult[]) {
  const count = (status: RowStatus) => results.filter(row => row.status === status).length;
  const ready = results.filter(row => row.status === 'READY');
  return { ready: count('READY'), choice: count('CHOICE'), problem: count('PROBLEM'), already: count('ALREADY'), noStartDate: ready.filter(row => !row.startedOn).length, noMc: ready.filter(row => row.noMc && !row.left).length, mcFromTeam: ready.filter(row => row.mcFromTeam).length, wholeTeam: ready.filter(row => row.supportsTeamId).length, sharedSignIn: ready.filter(row => row.sharesSignIn).length,
   left: ready.filter(row => row.left).length, noLastDay: ready.filter(row => row.left && !row.leftOn).length, askIt: ready.filter(row => row.askIt).length, cameBack: ready.filter(row => row.previousMemberId).length, fill: results.filter(row => row.fill).length, account: results.filter(row => row.account).length,
   shared: ready.filter(row => row.sharedAction === 'SHARED').length, moved: ready.filter(row => row.sharedAction === 'MOVE' || row.sharedAction === 'MOVE_SHARED').length };
 }
 /** Adds the rows that are ready and fills in the ones chosen for it, checked again under one lock so two uploads can't both add the same person. */
 async add(user: User, rows: ExistingRowDto[], sourceName?: string) {
  await onboardingLimit(this.db, 'existing-add:' + user.id, 60, 3600);
  const alerts: string[] = [];
  const result = await this.db.transaction(async em => {
   await em.query('SELECT pg_advisory_xact_lock($1)', [IMPORT_LOCK]);
   const known = await this.withFormers(em, await this.known(em), rows), { results } = this.evaluate(rows, known, await signInsInUse(em));
   const ready = results.filter(row => row.status === 'READY'), byRow = new Map(rows.map(row => [row.row, row])), added = new Map<number, string>();
   const locked = new Map<string, Team>(), today = usDay('latest');
   // Read FOR SHARE and checked again, members before teams: leaving doesn't take the import lock, and refuses while supports are linked.
   for (const id of [...new Set(ready.flatMap(row => row.supportsMemberId ?? []))].sort()) await supportedDispatcher(em, id);
   // Dispatchers first: a support in the same file links to them.
   for (const result of [...ready.filter(row => row.position === 'DISPATCHER'), ...ready.filter(row => row.position === 'SUPPORT')]) {
    // With no start date, joinedAt and any first period keep the day they were added (or their last day, for someone who left), marked as not recorded so it never shows as real.
    const row = byRow.get(result.row)!, startedAt = midday(result.startedOn ?? result.leftOn ?? today), hasPeriod = result.position === 'SUPPORT' ? !result.left : !result.noMc && !!result.mcId;
    const leftAt = result.left ? midday(result.leftOn ?? today) : null;
    const placedIn = result.left ? null : result.teamId ?? result.supportsTeamId;
    // Someone here now is placed only on an MC still dispatched for, read FOR SHARE so Lists can't change it meanwhile.
    if (!result.left && result.position === 'DISPATCHER' && result.mcId) {
     const [mc] = await em.query(`SELECT "archivedAt", "accountsOnly" FROM mcs WHERE id = $1 FOR SHARE`, [result.mcId]);
     if (!mc || mc.archivedAt || mc.accountsOnly) throw new ConflictException('An MC changed while this was being added. Check the rows again.');
    }
    if (placedIn && !locked.has(placedIn)) {
     const team = await lockTeam(em, placedIn);
     if (!team || team.archivedAt || (result.teamId && team.mcId !== result.mcId)) throw new ConflictException('A team changed while this was being added. Check the rows again.');
     locked.set(placedIn, team);
    }
    const [first, ...rest] = result.name.split(' ');
    const member = await em.getRepository(DispatchMember).save({ applicationId: null, firstName: text(row.firstName) || first, lastName: text(row.lastName) || rest.join(' '), position: result.position, supportType: result.supportType,
     status: result.left ? 'LEFT' : 'ACTIVE', jobTitleId: result.jobTitleId, joinedAt: startedAt, leftAt, leftReason: result.left ? text(row.leftReason) || null : null, leftDecision: result.leftDecision, leftCategory: result.leftCategory, previousMemberId: result.previousMemberId });
    if (result.position === 'DISPATCHER') { if (hasPeriod) await em.getRepository(MemberAssignment).save({ memberId: member.id, mcId: result.mcId, teamId: result.teamId, startedAt, endedAt: leftAt, reason: 'Added as an existing dispatcher.', actorId: user.id }); }
    else if (!result.left) {
     const dispatcherId = result.supportsTeamId ? null : result.supportsMemberId ?? added.get(result.supportsRow!) ?? null;
     if (!dispatcherId && !result.supportsTeamId) throw new ConflictException('A dispatcher changed while this was being added. Check the rows again.');
     await em.getRepository(MemberSupportLink).save({ supportId: member.id, dispatcherId, teamId: result.supportsTeamId, startedAt, reason: result.supportType === 'UPDATER' ? 'Added as an existing updater.' : 'Added as an existing support.', actorId: user.id });
    }
    // Someone else's email or number (section 35): used shared or left out stays off this record; moved, it's on it.
    // One that was someone's who left (section 44) stays off unless IT confirmed it's theirs now.
    const keepsOwn = (field: 'companyEmail' | 'ringCentralNumber') => (!result.shared?.owners.some(owner => owner.fields.includes(field)) || result.sharedAction === 'MOVE' || result.sharedAction === 'MOVE_SHARED')
     && !result.dropped.includes(field);
    const record = await em.getRepository(ExistingMemberRecord).save({ memberId: member.id, addedBy: user.id, sourceName: sourceName?.trim().slice(0, 200) || null,
     companyEmail: keepsOwn('companyEmail') ? text(row.companyEmail).toLowerCase() || null : null, ringCentralNumber: keepsOwn('ringCentralNumber') ? text(row.ringCentralNumber) || null : null, personalEmail: text(row.personalEmail).toLowerCase() || null, personalPhone: text(row.personalPhone) || null,
     telegram: telegramUsername(text(row.telegram)), ringCentralExtension: result.dropped.includes('ringCentralNumber') ? null : text(row.ringCentralExtension) || null, datEmail: text(row.datEmail).toLowerCase() || null, truckstopEmail: text(row.truckstopEmail).toLowerCase() || null,
     startDateKnown: !!result.startedOn, periodDateKnown: !!result.startedOn || !hasPeriod, leftDateKnown: !result.left || !!result.leftOn,
     legalFirstName: text(row.legalFirstName) || null, legalLastName: text(row.legalLastName) || null });
    if (result.shared && result.sharedAction && result.sharedAction !== 'WITHOUT') await this.settleShared(em, user, member.id, row, result.shared, result.sharedAction);
    if (result.previous && result.previousAction === 'CONFIRMED') await em.getRepository(DispatchEvent).save({ memberId: member.id, teamId: null, event: 'EXISTING_UPDATED', actorId: user.id,
     metadata: { fields: result.previous.map(item => item.field), from: sourceName ? 'file' : 'form', previousOwnerConfirmed: result.previous.map(item => item.field), ...(sourceName?.trim() ? { source: sourceName.trim().slice(0, 200) } : {}) } });
    // Load board sign-ins become seats (section 33), on the account the row names, before IT is asked to close anything.
    await this.fileSeats(em, user, member, row, result);
    await syncRecordedSeats(em, member.id, user.id);
    await saveOtherNames(em, member.id, result.otherNames.map((name, index) => ({ name, mcId: result.otherNameMcs[index] ?? null })).filter(item => listNameKey(item.name) !== listNameKey(result.name)), user.id);
    let paper = 0;
    for (const [kind, value] of [['NDA', text(row.ndaSignedOn)], ['SOP', text(row.sopSignedOn)]] as const) {
     if (!value) continue;
     await em.getRepository(MemberPaperDocument).save({ memberId: member.id, kind, signedOn: fileDate(value)!, recordedBy: user.id }); paper += 1;
    }
    await em.getRepository(DispatchEvent).save({ memberId: member.id, teamId: null, event: 'EXISTING_ADDED', actorId: user.id, metadata: { source: sourceName ? 'file' : 'form', paper, noStartDate: !result.startedOn, noMc: result.noMc,
     ...(result.left ? { left: true, noLastDay: !result.leftOn, askIt: result.askIt } : {}), ...(result.previousMemberId ? { cameBack: true } : {}) } });
    // Someone who left whose accounts may still be open: IT closes what the row records, due today. Nothing is sent to the person.
    if (result.askIt) alerts.push(...await this.askItToClose(em, user, member, record, 'SUSPEND', undefined, null));
    added.set(result.row, member.id);
   }
   let filled = 0;
   for (const result of results.filter(row => row.fill)) { alerts.push(...await this.fillIn(em, user, byRow.get(result.row)!, result, sourceName)); filled += 1; }
   let accounts = 0;
   for (const result of results.filter(row => row.account)) { alerts.push(...await this.addAccount(em, user, byRow.get(result.row)!, result, sourceName)); accounts += 1; }
   return { added: added.size, filled, accounts, members: [...added.entries()].map(([row, id]) => ({ row, id })),
    left: results.filter(row => row.status !== 'READY' && !row.fill && !row.account).map(({ row, name, status, problems, sameName, previous }) => ({ row, name, status, problems, sameName, previous })) };
  });
  this.alerts.dispatch(alerts);
  return result;
 }
 /**
  * Fills only what a recorded person's record is missing, from a row that matched them. A value already recorded never changes
  * here. A last day follows Add last day's rules, and a new account reaches IT's open removal. Returns the alerts to send.
  */
 private async fillIn(em: EntityManager, user: User, row: ExistingRowDto, result: RowResult, sourceName?: string): Promise<string[]> {
  const match = result.match!;
  const member = await em.getRepository(DispatchMember).findOne({ where: { id: match.id }, lock: { mode: 'pessimistic_write' } });
  const record = await em.getRepository(ExistingMemberRecord).findOneBy({ memberId: match.id });
  if (!member || !record) throw new ConflictException('A record changed while this was being added. Check the rows again.');
  const fields: string[] = [];
  const values: Record<(typeof accountFields)[number], string | null> = { companyEmail: text(row.companyEmail).toLowerCase() || null, ringCentralNumber: text(row.ringCentralNumber) || null, ringCentralExtension: text(row.ringCentralExtension) || null,
   personalEmail: text(row.personalEmail).toLowerCase() || null, personalPhone: text(row.personalPhone) || null, telegram: telegramUsername(text(row.telegram)), datEmail: text(row.datEmail).toLowerCase() || null, truckstopEmail: text(row.truckstopEmail).toLowerCase() || null };
  for (const field of accountFields) if (match.fills.includes(field) && !record[field] && values[field]) { record[field] = values[field]; fields.push(field); }
  if (match.fills.includes('legalName') && !record.legalFirstName && !record.legalLastName) { record.legalFirstName = text(row.legalFirstName) || null; record.legalLastName = text(row.legalLastName) || null; fields.push('legalName'); }
  if (match.fills.includes('lastDay') && !record.leftDateKnown && result.leftOn && member.status === 'LEFT') {
   if (await placeLeftDay(em, member, record, result.leftOn)) throw new ConflictException('A record changed while this was being added. Check the rows again.');
   fields.push('lastDay');
   if (!member.leftReason && text(row.leftReason)) { member.leftReason = text(row.leftReason); fields.push('leftReason'); }
  }
  // A leaving reason fills an empty one for someone who left, whether or not the row also fills their last day (section 62).
  if (match.fills.includes('leavingReason') && member.status === 'LEFT' && !member.leftDecision && !member.leftCategory && result.leftDecision && result.leftCategory) { member.leftDecision = result.leftDecision; member.leftCategory = result.leftCategory; fields.push('leavingReason'); }
  const have = new Set((await em.getRepository(MemberOtherName).findBy({ memberId: member.id })).map(item => item.name.toLowerCase()));
  const newNames = result.otherNames.filter(item => !have.has(item.toLowerCase()) && listNameKey(item) !== listNameKey(`${member.firstName} ${member.lastName}`));
  await saveOtherNames(em, member.id, newNames.map(name => ({ name, mcId: null })), user.id);
  if (newNames.length) fields.push('otherNames');
  if (!fields.length) return [];
  member.version += 1; await em.save(member); await em.save(record);
  if (fields.includes('datEmail') || fields.includes('truckstopEmail')) { await this.fileSeats(em, user, member, row, result, fields); await syncRecordedSeats(em, member.id, user.id); }
  const accounts = fields.filter(field => REMOVAL_FIELDS.includes(field));
  const alerts = accounts.length ? await this.correctRemoval(em, user, member, record, accounts) : [];
  const confirmed = result.previousAction === 'CONFIRMED' ? (result.previous ?? []).map(item => item.field).filter(field => fields.includes(field)) : [];
  await em.getRepository(DispatchEvent).save({ memberId: member.id, teamId: null, event: 'EXISTING_UPDATED', actorId: user.id, metadata: { fields, from: 'file', ...(sourceName?.trim() ? { source: sourceName.trim().slice(0, 200) } : {}), ...(newNames.length ? { otherNames: newNames.length } : {}), ...(confirmed.length ? { previousOwnerConfirmed: confirmed } : {}) } });
  return alerts;
 }
 /** A seat for each sign-in the row puts on a named account; one already open there keeps it. Only fields filled in, when given. */
 /**
  * A row for someone here now, recorded as their account at another of our companies (section 33): its email, number and
  * extension there (an email they already have stays where it is), the name used there as another name, and its sign-ins as
  * seats. Nothing about their main accounts changes, and nobody is messaged, except IT when it opens the removal of someone on
  * notice (section 88). Returns those alerts.
  */
 private async addAccount(em: EntityManager, user: User, row: ExistingRowDto, result: RowResult, sourceName?: string) {
  const match = result.match!, at = match.account!;
  const member = await em.getRepository(DispatchMember).findOne({ where: { id: match.id }, lock: { mode: 'pessimistic_write' } });
  if (!member || member.status === 'LEFT') throw new ConflictException('A record changed while this was being added. Check the rows again.');
  // Left off when the row said without (section 44); kept when IT confirmed it's theirs now.
  const email = result.dropped.includes('companyEmail') ? null : text(row.companyEmail).toLowerCase() || null, number = result.dropped.includes('ringCentralNumber') ? null : text(row.ringCentralNumber) || null;
  const theirs = email ? (await alreadyHere(em, [{ key: 'own', email, phone: null, applicationId: null, skipMemberId: null }])).get('own')?.some(item => item.memberId === member.id) : false;
  const used = listNameKey(result.name) !== listNameKey(`${member.firstName} ${member.lastName}`) ? result.name : null;
  // The row's position column says what they were there (section 40); a blank one records nothing.
  const position = text(row.position) ? (result.position === 'SUPPORT' ? result.supportType : 'DISPATCHER') : null;
  await addCompanyAccount(em, user.id, member.id, { mcId: at.mcId, companyName: null, position, nameUsed: used, companyEmail: theirs ? null : email, ringCentralNumber: number,
   ringCentralExtension: number ? text(row.ringCentralExtension) || null : null, status: 'ACTIVE', closedOn: null, sourceName: sourceName?.trim().slice(0, 200) || 'file' });
  const fields = ['companyAccount'];
  if (used && !(await em.getRepository(MemberOtherName).existsBy({ memberId: member.id, name: used }))) { await saveOtherNames(em, member.id, [{ name: used, mcId: at.mcId }], user.id); fields.push('otherNames'); }
  if (text(row.datEmail) || text(row.truckstopEmail)) { await this.fileSeats(em, user, member, row, result, undefined, true); fields.push('seats'); }
  member.version += 1; await em.save(member);
  await em.getRepository(DispatchEvent).save({ memberId: member.id, teamId: null, event: 'EXISTING_UPDATED', actorId: user.id, metadata: { fields, from: 'file', ...(sourceName?.trim() ? { source: sourceName.trim().slice(0, 200) } : {}), ...(result.previousAction === 'CONFIRMED' && result.previous?.length ? { previousOwnerConfirmed: result.previous.map(item => item.field) } : {}) } });
  const alerts = await refreshRemovalAccounts(em, member.id, user.id, this.alerts); await refreshRemovalSeats(em, member.id, user.id);
  return alerts;
 }
 private async fileSeats(em: EntityManager, user: User, member: DispatchMember, row: ExistingRowDto, result: RowResult, fields?: string[], unnamed = false) {
  for (const [provider, field] of [['DAT', 'datEmail'], ['TRUCKSTOP', 'truckstopEmail']] as const) {
   // Unnamed: a sign-in with no account named goes on "account not recorded", for rows that write no recorded sign-in.
   const accountId = result.seatAccounts[provider] ?? (unnamed && text(row[field]) ? (await placeholderAccount(em, provider)).id : null), email = text(row[field]).toLowerCase();
   if (!accountId || !email || (fields && !fields.includes(field))) continue;
   if (unnamed && await em.getRepository(LoadBoardSeat).existsBy({ memberId: member.id, signInEmail: email, status: Not('ENDED') })) continue;
   if (await em.getRepository(LoadBoardSeat).existsBy({ memberId: member.id, accountId, status: Not('ENDED') })) continue;
   const left = member.status === 'LEFT';
   await em.getRepository(LoadBoardSeat).save({ memberId: member.id, accountId, signInEmail: email, startedAt: left ? member.leftAt ?? new Date() : new Date(), createdBy: user.id,
    status: left ? 'ENDED' : 'ACTIVE', endedAt: left ? member.leftAt ?? new Date() : null, endedHow: left ? 'LEFT' : null, endedBy: left ? user.id : null });
  }
 }
 /**
  * Someone else's email or number on a new row (section 35). SHARED: the new person uses it. MOVE: it was typed on the wrong
  * person's record, so it comes off theirs (people using it now use the new owner's), and MOVE_SHARED keeps them as a user.
  * The new record is saved first, so the new person already owns what moved. Events hold field names and kinds only.
  */
 private async settleShared(em: EntityManager, user: User, memberId: string, row: ExistingRowDto, shared: SharedMatch, action: Exclude<SharedAction, 'WITHOUT'>) {
  const values = { companyEmail: text(row.companyEmail).toLowerCase(), ringCentralNumber: text(row.ringCentralNumber) };
  const kindOf = (field: 'companyEmail' | 'ringCentralNumber'): SharedKind => field === 'companyEmail' ? 'EMAIL' : 'RINGCENTRAL';
  for (const owner of shared.owners) {
   // One person uses one of each kind: with two holders of the same value, the first is the one they share with.
   if (action === 'SHARED') { for (const field of owner.fields) if (shared.owners.find(item => item.fields.includes(field))?.id === owner.id) await shareAccount(em, user.id, memberId, kindOf(field), values[field], owner.id); continue; }
   const holder = await em.getRepository(DispatchMember).findOne({ where: { id: owner.id }, lock: { mode: 'pessimistic_write' } });
   const record = await em.getRepository(ExistingMemberRecord).findOneBy({ memberId: owner.id });
   if (!holder || !record || holder.status === 'LEFT') throw new ConflictException('A record changed while this was being added. Check the rows again.');
   for (const field of owner.fields) {
    if (sharedKey(kindOf(field), record[field] ?? '') !== sharedKey(kindOf(field), values[field])) throw new ConflictException('A record changed while this was being added. Check the rows again.');
    record[field] = null;
   }
   holder.version += 1; await em.save(holder); await em.save(record);
   for (const field of owner.fields) {
    const kind = kindOf(field), value = values[field];
    // Anyone who used it as the old holder's now uses it as the new owner's.
    for (const use of await em.getRepository(MemberSharedAccount).find({ where: { ownerMemberId: owner.id, kind, endedAt: IsNull(), handedOverAt: IsNull() }, lock: { mode: 'pessimistic_write' } })) {
     if (sharedKey(kind, use.value) !== sharedKey(kind, value)) continue;
     if (use.memberId === memberId) { use.endedAt = new Date(); use.endedBy = user.id; use.endedHow = 'MOVED'; } else use.ownerMemberId = memberId;
     await em.save(use);
     // The others keep using it, now as the new owner's (section 38).
     if (use.memberId !== memberId) await em.getRepository(DispatchEvent).save({ memberId: use.memberId, teamId: null, event: 'SHARED_OWNER_CHANGED', actorId: user.id, metadata: { kind, ownerId: memberId, previousOwnerId: owner.id, why: 'moved' } });
    }
    if (action === 'MOVE_SHARED') await shareAccount(em, user.id, owner.id, kind, value, memberId);
   }
   await em.getRepository(DispatchEvent).save({ memberId: owner.id, teamId: null, event: 'ACCOUNT_MOVED', actorId: user.id, metadata: { fields: owner.fields, stillUses: action === 'MOVE_SHARED', to: memberId } });
  }
 }
 /**
  * IT closes the accounts recorded for someone added as Left: a removal checklist due today from what the manager recorded,
  * and IT's usual alert. Returns the alerts to send after the transaction.
  */
 async askItToClose(em: EntityManager, user: User, member: DispatchMember, record: ExistingMemberRecord, emailAfter: 'FORWARD' | 'SUSPEND', emailAction: EmailAction | undefined, note: string | null) {
  const { companyEmail, ringCentralNumber, ringCentralExtension, datEmail, truckstopEmail } = record;
  const accounts = { companyEmail, ringCentralNumber, ringCentralExtension, datEmail, truckstopEmail };
  const alerts = await createRemoval(em, this.alerts, { setup: null, taskKeys: await removalTaskKeys(em, member.position, [], accounts), accounts, position: positionLabel(member), memberId: member.id, name: `${member.firstName} ${member.lastName}`,
   dueOn: usDay('latest'), scheduled: false, emailAfter, emailAction, actorId: user.id, ...await lastPlace(em, member.id) });
  if (note) await em.query(`UPDATE it_removal_requests SET note = $2 WHERE "memberId" = $1 AND "cancelledAt" IS NULL`, [member.id, note]);
  return alerts;
 }
 /** Everyone added by hand who hasn't left, with what is outstanding. */
 async paperwork(user: User) {
  const rows: { id: string; firstName: string; lastName: string; position: string; supportType: string; mc: string | null; team: string | null; wholeTeam: string | null; dispatcher: string | null; personalEmail: string | null; acceptedAt: Date | null;
   paper: { kind: string; signedOn: string }[]; signed: string[]; invitationId: string | null; expiresAt: Date | null; openedAt: Date | null; consumedAt: Date | null; applicationId: string | null; applicationStatus: string | null; managerId: string | null; accessUntil: Date | null; returnEmail: string | null; sentAt: Date | null; sentBy: string | null; linkManagerId: string | null; submittedAt: Date | null }[] = await this.db.query(`
   SELECT d.id, d."firstName", d."lastName", d.position, d."supportType", CASE WHEN st.id IS NOT NULL THEN sm.name WHEN x."mcId" IS NULL THEN '${NO_MC}' ELSE m.name END AS mc, coalesce(st.name, t.name) AS team, st.name AS "wholeTeam", CASE WHEN sd.id IS NULL THEN NULL ELSE sd."firstName" || ' ' || sd."lastName" END AS dispatcher, r."personalEmail", r."acceptedAt",
    coalesce((SELECT json_agg(json_build_object('kind', p.kind, 'signedOn', p."signedOn"::text)) FROM member_paper_documents p WHERE p."memberId" = d.id), '[]') AS paper,
    coalesce((SELECT json_agg(DISTINCT c.kind) FROM document_signatures s JOIN company_documents c ON c.id = s."documentId" WHERE s."applicationId" = a.id AND s."signerRole" = 'APPLICANT'), '[]') AS signed,
    i.id AS "invitationId", i."expiresAt", i."openedAt", i."consumedAt", a.id AS "applicationId", a.status AS "applicationStatus", a."assignedManagerId" AS "managerId", a."applicantAccessUntil" AS "accessUntil", i.email AS "returnEmail",
    i."createdAt" AS "sentAt", i."managerId" AS "linkManagerId", (SELECT u."firstName" || ' ' || u."lastName" FROM users u WHERE u.id = i."managerId") AS "sentBy", a."submittedAt"
   FROM existing_member_records r JOIN dispatch_members d ON d.id = r."memberId"
   LEFT JOIN LATERAL (SELECT * FROM member_support_links l WHERE l."supportId" = d.id AND l."endedAt" IS NULL LIMIT 1) sl ON true LEFT JOIN dispatch_members sd ON sd.id = sl."dispatcherId" LEFT JOIN teams st ON st.id = sl."teamId" LEFT JOIN mcs sm ON sm.id = st."mcId"
   LEFT JOIN LATERAL (SELECT * FROM member_assignments x WHERE x."memberId" = coalesce(sl."dispatcherId", d.id) AND x."endedAt" IS NULL LIMIT 1) x ON true LEFT JOIN mcs m ON m.id = x."mcId" LEFT JOIN teams t ON t.id = x."teamId"
   LEFT JOIN LATERAL (SELECT * FROM invitations v WHERE v."catchUpMemberId" = d.id AND v."revokedAt" IS NULL ORDER BY v."createdAt" DESC LIMIT 1) i ON true LEFT JOIN dispatcher_applications a ON a."invitationId" = i.id
   WHERE d.status <> 'LEFT' ORDER BY lower(d."firstName"), lower(d."lastName") LIMIT 1000`);
  const items = rows.map(row => {
   const canReview = !!row.managerId && (everyRecord(user.role) || row.managerId === user.id);
   const expired = !row.consumedAt && !!row.expiresAt && row.expiresAt.getTime() < Date.now();
   const timeEnded = !!row.accessUntil && !!row.applicationStatus && paperworkTimeEnded({ consumedAt: row.consumedAt, status: row.applicationStatus, applicantAccessUntil: row.accessUntil });
   const state = row.acceptedAt ? 'FINISHED' : !row.invitationId || expired ? (row.personalEmail ? 'TO_CREATE' : 'NO_EMAIL') : !row.consumedAt ? (row.openedAt ? 'OPENED' : 'SENT') : timeEnded ? 'TIME_ENDED'
    : ['SUBMITTED', 'RESUBMITTED'].includes(row.applicationStatus ?? '') ? 'WAITING' : row.applicationStatus === 'CHANGES_REQUESTED' ? 'CHANGES_REQUESTED' : 'IN_PROGRESS';
   return { id: row.id, firstName: row.firstName, lastName: row.lastName, position: row.position, supportType: row.supportType, mc: row.mc, team: row.team, wholeTeam: row.wholeTeam, dispatcher: row.dispatcher, personalEmail: row.personalEmail, state, linkExpired: expired,
    linkExpiresAt: row.expiresAt, nda: this.docState('NDA', row), sop: this.docState('SOP', row), applicationId: row.consumedAt && canReview ? row.applicationId : null, canReview,
    timeEndedAt: timeEnded ? row.accessUntil : null, returnEmail: row.consumedAt && canReview ? row.returnEmail : null,
    // Section 46: who sent the link and when, when they started and until when they can finish, and whether this manager may replace it.
    sentAt: row.sentAt, sentBy: row.sentBy, startedAt: row.consumedAt, accessUntil: row.consumedAt ? row.accessUntil : null, submittedAt: row.submittedAt,
    canReplace: !row.consumedAt && (everyRecord(user.role) || !row.linkManagerId || row.linkManagerId === user.id || expired) };
  });
  const count = (...states: string[]) => items.filter(item => states.includes(item.state)).length;
  return { items, counts: { toCreate: count('TO_CREATE', 'NO_EMAIL'), sent: count('SENT', 'OPENED', 'IN_PROGRESS', 'CHANGES_REQUESTED', 'TIME_ENDED'), waiting: count('WAITING'), finished: count('FINISHED') } };
 }
 private docState(kind: string, row: { paper: { kind: string; signedOn: string }[]; signed: string[] }) {
  const paper = row.paper.find(item => item.kind === kind);
  return paper ? { state: 'PAPER', signedOn: paper.signedOn } : { state: row.signed.includes(kind) ? 'SIGNED' : 'TO_SIGN', signedOn: null };
 }
 /**
  * Links for the manager to send, shown once. Each needs the personal email on the record and lasts 14 days; a new link
  * stops an unused earlier one. Someone who has already started keeps going with their reference and a fresh code.
  */
 async links(user: User, memberIds: string[]) {
  await onboardingLimit(this.db, 'catch-up-links:' + user.id, 30, 3600);
  const origin = webOrigins({ WEB_ORIGIN: this.config.getOrThrow<string>('WEB_ORIGIN') })[0];
  return { items: await this.db.transaction(async em => {
   const results: { memberId: string; name: string; email?: string; url?: string; problem?: string }[] = [];
   for (const memberId of [...new Set(memberIds)].sort()) {
    await lockCatchUpLinks(em, memberId);
    const member = await em.getRepository(DispatchMember).findOne({ where: { id: memberId }, lock: { mode: 'pessimistic_write' } });
    const record = await em.getRepository(ExistingMemberRecord).findOneBy({ memberId });
    if (!member || !record) throw new NotFoundException('This dispatcher record no longer exists.');
    const name = `${member.firstName} ${member.lastName}`, refuse = (problem: string) => results.push({ memberId, name, problem });
    if (member.status === 'LEFT') { refuse('They have left.'); continue; }
    if (record.acceptedAt) { refuse('Their paperwork is finished.'); continue; }
    if (!record.personalEmail) { refuse('Add their personal email first.'); continue; }
    const open = await em.getRepository(Invitation).find({ where: { catchUpMemberId: memberId, revokedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
    if (open.some(item => item.consumedAt)) { refuse('They’ve already started. Give them their reference from their page.'); continue; }
    // A link in use belongs to the manager who sent it: whoever replaces it becomes responsible, and sees their ID selfie.
    if (!everyRecord(user.role) && open.some(item => item.managerId !== user.id && item.expiresAt > new Date())) { refuse('Another manager has sent their link. Ask that manager, a GM or an administrator.'); continue; }
    for (const earlier of open) { earlier.revokedAt = new Date(); await em.save(earlier); await em.getRepository(ApplicationActivity).save({ invitationId: earlier.id, event: 'INVITATION_REVOKED', actorId: user.id }); }
    const token = randomBytes(32).toString('hex'), expiresAt = new Date(Date.now() + LINK_DAYS * 86400000);
    const invitation = await em.getRepository(Invitation).save({ email: null, expectedEmail: record.personalEmail, mcName: null, teamLead: null, jobTitle: null, position: member.position, supportType: member.supportType, supportsMemberId: null,
     catchUpMemberId: memberId, telegramRequired: false, managerId: user.id, tokenHash: digest(token), expiresAt });
    await em.getRepository(DispatcherApplication).save({ invitationId: invitation.id, assignedManagerId: user.id, status: 'INVITED', applicantAccessUntil: expiresAt,
     fields: { preferredAmericanFirstName: member.firstName, preferredAmericanLastName: member.lastName, ...(record.personalPhone ? { personalPhoneNumber: record.personalPhone } : {}), ...(record.telegram ? { telegram: record.telegram } : {}) } });
    await em.getRepository(ApplicationActivity).save({ invitationId: invitation.id, event: 'INVITATION_CREATED', actorId: user.id });
    await em.getRepository(DispatchEvent).save({ memberId, teamId: null, event: 'CATCH_UP_LINK_CREATED', actorId: user.id, metadata: { replaced: open.length > 0 } });
    results.push({ memberId, name, email: record.personalEmail, url: `${origin}/apply#${token}` });
   }
   return results;
  }) };
 }
 /**
  * Someone who started and ran out of time, before sending it or while correcting it: their manager or an administrator
  * gives them another 14 days from now. Only once the time has ended, as often as it's needed; nothing they did changes,
  * and the manager tells them, because the workspace doesn't message them. The application history records it.
  */
 async moreTime(user: User, memberId: string) {
  await onboardingLimit(this.db, 'catch-up-time:' + user.id, 30, 3600);
  return this.db.transaction(async em => {
   await lockCatchUpLinks(em, memberId);
   const member = await em.getRepository(DispatchMember).findOne({ where: { id: memberId }, lock: { mode: 'pessimistic_write' } });
   const record = await em.getRepository(ExistingMemberRecord).findOneBy({ memberId });
   if (!member || !record) throw new NotFoundException('This dispatcher record no longer exists.');
   if (member.status === 'LEFT') throw new ConflictException('This person has left, so their paperwork is closed.');
   const link = await em.getRepository(Invitation).findOneBy({ catchUpMemberId: memberId, revokedAt: IsNull(), consumedAt: Not(IsNull()) });
   const application = link && await em.getRepository(DispatcherApplication).findOneBy({ invitationId: link.id });
   if (!link || !application) throw new ConflictException('They haven’t started their paperwork.');
   if (!everyRecord(user.role) && application.assignedManagerId !== user.id) throw new ForbiddenException('Only their manager, a GM or an administrator can give them more time.');
   if (!paperworkTimeEnded({ consumedAt: link.consumedAt, status: application.status, applicantAccessUntil: application.applicantAccessUntil })) throw new ConflictException('Their time hasn’t ended, or they have nothing left to do.');
   application.applicantAccessUntil = new Date(Date.now() + LINK_DAYS * 86400000);
   await em.save(application);
   await em.getRepository(ApplicationActivity).save({ invitationId: link.id, event: 'ACCESS_EXTENDED', actorId: user.id });
   return { id: memberId, accessUntil: application.applicantAccessUntil };
  });
 }
 /**
  * Corrects what a manager recorded. Send only what changed; '' clears a value. A paper date can't be added once the document
  * was signed here. A corrected personal email moves an unused link with it, and corrected accounts reach IT's open removal.
  */
 async update(user: User, id: string, dto: UpdateExistingDto) {
  checkEmailChoice(dto.emailAfter, dto.emailAction);
  let alerts: string[] = [];
  const result = await this.db.transaction(async em => {
   await em.query('SELECT pg_advisory_xact_lock($1)', [IMPORT_LOCK]);
   await lockCatchUpLinks(em, id);
   const member = await em.getRepository(DispatchMember).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
   const record = await em.getRepository(ExistingMemberRecord).findOneBy({ memberId: id });
   if (!member || !record) throw new NotFoundException('This dispatcher record no longer exists.');
   if (member.version !== dto.version) throw new ConflictException('Someone else changed this record. Reload and try again.');
   // Someone who left: accounts and contact found later can still be recorded; their paperwork is closed.
   if (member.status === 'LEFT' && (dto.ndaSignedOn !== undefined || dto.sopSignedOn !== undefined)) throw new ConflictException('They have left, so their paperwork is closed.');
   const changed: string[] = [];
   // Only the values being set are looked up, so an edit never reads everyone while it holds the import lock.
   const probes = ([['companyEmail', dto.companyEmail, undefined], ['personalEmail', dto.personalEmail, undefined], ['personalPhone', undefined, dto.personalPhone]] as const)
    .filter(([, email, phone]) => email || phone).map(([key, email, phone]) => ({ key, email: email || null, phone: phone || null, applicationId: null, skipMemberId: id }));
   const matches = probes.length ? await alreadyHere(em, probes) : new Map<string, HereMatch[]>();
   const usedByCurrent = (key: string) => (matches.get(key) ?? []).some(match => match.kind === 'MEMBER' && match.status !== 'LEFT');
   const set = (field: 'companyEmail' | 'ringCentralNumber' | 'personalEmail' | 'personalPhone' | 'telegram' | 'ringCentralExtension' | 'datEmail' | 'truckstopEmail', value: string | undefined) => { if (value !== undefined && value !== (record[field] ?? '')) { record[field] = value || null; changed.push(field); } };
   // Someone else's company email or RingCentral number (section 35): the form asks first, and it's recorded as shared, never
   // on this record. The one they share now, sent back unchanged, stays as it is; anything else ends it.
   const handled = new Set<string>(), confirmedPrevious: string[] = [];
   for (const [field, kind, share, label] of [['companyEmail', 'EMAIL', dto.shareCompanyEmail, 'company email'], ['ringCentralNumber', 'RINGCENTRAL', dto.shareRingCentral, 'RingCentral number']] as const) {
    const value = dto[field];
    if (value === undefined) continue;
    if (value && kind === 'EMAIL' && this.fictionalOnly && !value.toLowerCase().endsWith('@example.test')) throw new BadRequestException(`Outside production, the ${label} must be a fictional example.test address.`);
    const open = await em.getRepository(MemberSharedAccount).findOne({ where: { memberId: id, kind, endedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
    if (open && value && sharedKey(kind, open.value) === sharedKey(kind, value)) { handled.add(field); continue; }
    // Their own value sent back unchanged isn't asked about again: two records may hold one from before sharing was recorded.
    if (value && sharedKey(kind, record[field] ?? '') === sharedKey(kind, value)) { handled.add(field); continue; }
    const owners = value ? await accountOwners(em, kind, value, id) : [];
    if (owners.length) {
     if (!share) throw new ConflictException(`This ${label} is ${owners[0].name}’s. Say whether ${member.firstName} uses it too.`);
     if (await shareAccount(em, user.id, id, kind, value, owners[0].memberId)) changed.push(kind === 'EMAIL' ? 'sharedEmail' : 'sharedNumber');
     set(field, ''); handled.add(field);
    } else {
     if (open && !open.handedOverAt && await stopSharing(em, user.id, id, kind)) changed.push(kind === 'EMAIL' ? 'sharedEmail' : 'sharedNumber');
     // Section 44: one that was someone's who left (or retired, or closed) needs IT's confirmation that it's theirs now.
     const former = value ? (await formerOwners(em, kind, value, id))[0] : undefined;
     if (former && !dto.previousOwnerConfirmed) throw previousOwnerConflict(label, former, member.firstName);
     if (former) confirmedPrevious.push(field);
    }
   }
   for (const [field, label] of [['companyEmail', 'company email'], ['personalEmail', 'personal email']] as const) {
    if (handled.has(field)) continue;
    const value = dto[field]?.toLowerCase();
    if (value && this.fictionalOnly && !value.endsWith('@example.test')) throw new BadRequestException(`Outside production, the ${label} must be a fictional example.test address.`);
    if (value && usedByCurrent(field)) throw new ConflictException(`Someone in the workspace already has this ${label}.`);
    set(field, value);
   }
   if (dto.personalPhone && usedByCurrent('personalPhone')) throw new ConflictException('Someone in the workspace already has this personal phone.');
   const earlierNumber = record.ringCentralNumber;
   if (!handled.has('ringCentralNumber')) set('ringCentralNumber', dto.ringCentralNumber);
   set('personalPhone', dto.personalPhone);
   if (dto.telegram && !telegramUsername(dto.telegram)) throw new BadRequestException('Telegram should be a username, like @alexmoreno.');
   set('telegram', dto.telegram && telegramUsername(dto.telegram)!); set('ringCentralExtension', dto.ringCentralExtension);
   // A sign-in may be shared, so unlike the other emails it's never refused for being on someone else's record.
   for (const [field, label] of [['datEmail', 'DAT'], ['truckstopEmail', 'Truckstop']] as const) {
    const value = dto[field]?.toLowerCase();
    if (value && this.fictionalOnly && !value.endsWith('@example.test')) throw new BadRequestException(`Outside production, the ${label} sign-in must be a fictional example.test address.`);
    set(field, value);
   }
   const signed: { kind: string }[] = dto.ndaSignedOn === undefined && dto.sopSignedOn === undefined ? [] : await em.query(`SELECT DISTINCT c.kind FROM invitations i JOIN dispatcher_applications a ON a."invitationId" = i.id
     JOIN document_signatures s ON s."applicationId" = a.id AND s."signerRole" = 'APPLICANT' JOIN company_documents c ON c.id = s."documentId" WHERE i."catchUpMemberId" = $1`, [id]);
   for (const [kind, value] of [['NDA', dto.ndaSignedOn], ['SOP', dto.sopSignedOn]] as const) {
    if (value === undefined) continue;
    const existing = await em.getRepository(MemberPaperDocument).findOneBy({ memberId: id, kind });
    if (!value) {
     if (!existing) continue;
     // A scan of the paper copy belongs to this record, so the record stays while one is on file.
     const [scan] = await em.query(`SELECT 1 FROM member_paper_scans WHERE "memberId" = $1 AND kind = $2 LIMIT 1`, [id, kind]);
     if (scan) throw new ConflictException(`A scan of the paper ${kind} is on file, so its date can’t be cleared.`);
     await em.remove(existing); changed.push(kind); continue;
    }
    if (value > usDay('latest')) throw new BadRequestException(`The ${kind} date can’t be in the future.`);
    if (signed.some(row => row.kind === kind)) throw new ConflictException(`They already signed the ${kind} in the workspace.`);
    if (existing?.signedOn === value) continue;
    await em.getRepository(MemberPaperDocument).save({ ...(existing ?? { memberId: id, kind }), signedOn: value, recordedBy: user.id }); changed.push(kind);
   }
   if (!changed.length) return { id, version: member.version };
   member.version += 1; await em.save(member); await em.save(record);
   if (changed.includes('personalEmail')) await this.moveUnusedLink(em, user, id, record.personalEmail);
   if (changed.includes('datEmail') || changed.includes('truckstopEmail')) { await syncRecordedSeats(em, id, user.id); await refreshRemovalSeats(em, id, user.id); }
   const accounts = changed.filter(field => ['companyEmail', 'ringCentralNumber', 'ringCentralExtension', 'datEmail', 'truckstopEmail'].includes(field));
   if (accounts.length) alerts = await this.correctRemoval(em, user, member, record, accounts, dto);
   if (changed.includes('ringCentralNumber')) await followNumber(em, id, earlierNumber, record.ringCentralNumber, user.id);
   await em.getRepository(DispatchEvent).save({ memberId: id, teamId: null, event: 'EXISTING_UPDATED', actorId: user.id, metadata: { fields: changed, ...(confirmedPrevious.length ? { previousOwnerConfirmed: confirmedPrevious } : {}) } });
   return { id, version: member.version };
  });
  this.alerts.dispatch(alerts);
  return result;
 }
 /**
  * Whose a company email or RingCentral number being typed is now (section 35), so the form can ask whether this person uses it
  * too, or (adding the real owner) whose it is. Names only; the value was typed by the asker.
  */
 async accountOwners(dto: AccountOwnersDto) {
  const find = async (kind: SharedKind, value?: string) => value ? (await accountOwners(this.db.manager, kind, value, dto.memberId ?? null)).map(({ memberId, name, onRecord }) => ({ id: memberId, name, onRecord })) : [];
  // Section 44: with nobody holding it now, who had it before they left (the form warns and asks for IT's confirmation).
  const before = async (kind: SharedKind, owners: unknown[], value?: string) => value && !owners.length ? (await formerOwners(this.db.manager, kind, value, dto.memberId ?? null)).map(({ memberId, name, until }) => ({ id: memberId, name, until })) : [];
  const companyEmail = await find('EMAIL', dto.companyEmail), ringCentralNumber = await find('RINGCENTRAL', dto.ringCentralNumber);
  return { companyEmail, ringCentralNumber, formerOwners: { companyEmail: await before('EMAIL', companyEmail, dto.companyEmail), ringCentralNumber: await before('RINGCENTRAL', ringCentralNumber, dto.ringCentralNumber) } };
 }
 /** An unused link works only with the email on the record: it follows a correction, and stops when the email is cleared. */
 private async moveUnusedLink(em: EntityManager, user: User, memberId: string, email: string | null) {
  for (const link of await em.getRepository(Invitation).findBy({ catchUpMemberId: memberId, revokedAt: IsNull(), consumedAt: IsNull() })) {
   if (email) { link.expectedEmail = email; await em.save(link); continue; }
   link.revokedAt = new Date(); await em.save(link);
   await em.getRepository(ApplicationActivity).save({ invitationId: link.id, event: 'INVITATION_REVOKED', actorId: user.id });
  }
 }
 /**
  * IT's removal copied the recorded accounts when the notice was recorded, so a correction during the notice goes there too.
  * A support who had no accounts then gets their removal now. A step IT already finished opens again for a new account.
  */
 private async correctRemoval(em: EntityManager, user: User, member: DispatchMember, record: ExistingMemberRecord, fields: string[], choice: { emailAction?: EmailAction; emailAfter?: 'FORWARD' | 'SUSPEND' } = {}) {
  const removal = await em.getRepository(ItRemovalRequest).findOne({ where: { memberId: member.id, cancelledAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
  const { companyEmail, ringCentralNumber, ringCentralExtension, datEmail, truckstopEmail } = record;
  if (!removal) {
   const notice = await em.getRepository(MemberNotice).findOneBy({ memberId: member.id, cancelledAt: IsNull(), finishedAt: IsNull() });
   if (!notice || (!companyEmail && !ringCentralNumber && !datEmail && !truckstopEmail)) return [];
   return createRemoval(em, this.alerts, { setup: null, taskKeys: await removalTaskKeys(em, member.position, [], { companyEmail, ringCentralNumber, datEmail, truckstopEmail }), accounts: { companyEmail, ringCentralNumber, ringCentralExtension, datEmail, truckstopEmail }, position: positionLabel(member), memberId: member.id, name: `${member.firstName} ${member.lastName}`, dueOn: notice.lastDay, scheduled: true, emailAfter: choice.emailAfter ?? 'SUSPEND', emailAction: choice.emailAction, actorId: user.id, ...await memberPlace(em, member.id) });
  }
  // Someone with IT setup: what IT recorded on any of their setups comes first, so a correction only reaches IT where IT recorded nothing.
  const setups = await memberSetups(em, member.id, removal.setupRequestId), fromIt = setupAccounts(setups);
  const next: Record<string, string | null> = { companyEmail: fromIt.companyEmail ?? companyEmail ?? handedOverMain(removal.profile, 'EMAIL'), ringCentralNumber: fromIt.ringCentralNumber ?? ringCentralNumber ?? handedOverMain(removal.profile, 'RINGCENTRAL'), ringCentralExtension: fromIt.ringCentralExtension ?? ringCentralExtension, datEmail: fromIt.datEmail ?? datEmail, truckstopEmail: fromIt.truckstopEmail ?? truckstopEmail };
  const profile = removal.profile as unknown as Record<string, string | null | undefined>, changed = fields.filter(field => (profile[field] ?? null) !== next[field]);
  if (!changed.length) return [];
  // One handed over to them that this removal didn't close as their main one yet: IT records it, so its step opens again too.
  for (const [field, kind] of [['companyEmail', 'EMAIL'], ['ringCentralNumber', 'RINGCENTRAL']] as const) if (!changed.includes(field) && next[field] && next[field] !== (profile[field] ?? null) && next[field] === handedOverMain(removal.profile, kind)) changed.push(field);
  // Someone who left: once IT finished, the record still takes the account and IT is told directly, as the dialog says.
  if (removal.completedAt) { if (member.status === 'LEFT') return []; throw new ConflictException('IT has already finished removing their access. Tell IT about this account directly.'); }
  removal.profile = { ...removal.profile, ...next };
  // Forwarding needs a mailbox, and what IT did (section 40) is recorded for that email and that number.
  // The choice still covers their emails at other companies (section 88), so only the forwarding goes with the main one.
  if (!next.companyEmail) { removal.emailAfter = 'SUSPEND'; removal.forwardTo = null; if (!otherEmailAccounts(removal.profile).length) removal.emailAction = 'SUSPEND'; }
  // Their first company email on this removal: the manager chooses what happens to it, as when marking them as leaving.
  else if (!profile.companyEmail && choice.emailAction) {
   const forward = choice.emailAfter === 'FORWARD';
   Object.assign(removal, { emailAction: choice.emailAction, emailAfter: forward ? 'FORWARD' : 'SUSPEND', forwardTo: forward ? user.id : null });
  }
  if (changed.includes('companyEmail')) removal.emailDone = null;
  if (changed.includes('ringCentralNumber')) { removal.numberOutcome = null; removal.ringCentralOff = []; }
  removal.version += 1; await em.save(removal);
  const steps = [...(changed.includes('companyEmail') && next.companyEmail ? ['GOOGLE_WORKSPACE'] : []), ...(changed.includes('ringCentralNumber') && next.ringCentralNumber ? ['RINGCENTRAL'] : []),
   ...((changed.includes('datEmail') && next.datEmail) || (changed.includes('truckstopEmail') && next.truckstopEmail) ? ['BUSINESS_SOFTWARE'] : [])];
  let reopened = false;
  // A support's removal lists only what they had: a new account adds its step.
  const present = new Set((await em.getRepository(ItRemovalTask).findBy({ requestId: removal.id })).map(task => task.key));
  const added = steps.filter(key => !present.has(key));
  if (added.length) await em.getRepository(ItRemovalTask).save(added.map(key => ({ requestId: removal.id, key, status: 'PENDING' as const, notes: '' })));
  for (const task of steps.length ? await em.getRepository(ItRemovalTask).find({ where: { requestId: removal.id, key: In(steps), status: 'COMPLETED' } }) : []) {
   task.status = 'PENDING'; task.updatedBy = user.id; await em.save(task); reopened = true;
  }
  await em.getRepository(ItRemovalActivity).save({ requestId: removal.id, actorId: user.id, event: 'ACCOUNTS_CORRECTED', metadata: { reopened, added: added.length > 0 } });
  return [];
 }
 private async lockRecord(em: EntityManager, id: string, version: number) {
  const member = await em.getRepository(DispatchMember).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
  if (!member) throw new NotFoundException('This dispatcher record no longer exists.');
  if (member.version !== version) throw new ConflictException('Someone else changed this record. Reload and try again.');
  return { member, record: await em.getRepository(ExistingMemberRecord).findOneBy({ memberId: id }) };
 }
 /**
  * The last day of someone added as Left without one (section 33). Their last MC and team period ends on it. A start or
  * period that only held the day they were added moves back to it; a recorded one can't come after it.
  */
 async recordLeftDay(user: User, id: string, dto: LeftDayDto) {
  return this.db.transaction(async em => {
   const { member, record } = await this.lockRecord(em, id, dto.version);
   if (!record || member.status !== 'LEFT' || record.leftDateKnown) throw new ConflictException('Their last day is already recorded.');
   if (dto.leftOn > usDay('latest')) throw new BadRequestException('The last day can’t be in the future.');
   if (dto.leftOn < '1980-01-01') throw new BadRequestException('The last day is too long ago.');
   const problem = await placeLeftDay(em, member, record, dto.leftOn);
   if (problem) throw new BadRequestException(problem);
   const reasonChanged = !!dto.reason && dto.reason !== (member.leftReason ?? '');
   if (reasonChanged) member.leftReason = dto.reason!;
   member.version += 1;
   await em.save(member); await em.save(record);
   await em.getRepository(DispatchEvent).save({ memberId: id, teamId: null, event: 'LEFT_DAY_RECORDED', actorId: user.id, metadata: { reasonChanged } });
   return { id, version: member.version };
  });
 }
 /**
  * Someone added as Left whose accounts may still be open (section 33): IT gets a removal checklist from what the manager
  * recorded, due today, and the asker a portal notice when it's done. Nothing is sent to the person.
  */
 async closeAccounts(user: User, id: string, dto: CloseAccountsDto) {
  checkEmailChoice(dto.emailAfter, dto.emailAction);
  const alerts: string[] = [];
  const result = await this.db.transaction(async em => {
   const { member, record } = await this.lockRecord(em, id, dto.version);
   if (member.status !== 'LEFT' || !record) throw new ConflictException('Only someone added by hand as Left is asked for here. For someone leaving now, use Mark as leaving.');
   if (await em.getRepository(ItRemovalRequest).existsBy({ memberId: id, cancelledAt: IsNull() })) throw new ConflictException('IT has already been asked to close their accounts.');
   if (!record.companyEmail && !record.ringCentralNumber && !record.datEmail && !record.truckstopEmail && !(await removalSeats(em, id)).length) throw new BadRequestException('No accounts are recorded for them, so there is nothing for IT to close.');
   alerts.push(...await this.askItToClose(em, user, member, record, dto.emailAfter, dto.emailAction, dto.note || null));
   member.version += 1; await em.save(member);
   await em.getRepository(DispatchEvent).save({ memberId: id, teamId: null, event: 'CLOSE_ACCOUNTS_ASKED', actorId: user.id, metadata: { forward: dto.emailAfter === 'FORWARD' && !!record.companyEmail, ...(record.companyEmail && dto.emailAction ? { emailAction: dto.emailAction } : {}), note: !!dto.note } });
   return { id, version: member.version };
  });
  this.alerts.dispatch(alerts);
  return result;
 }
 /**
  * Names (section 33): the legal name of someone added by hand ('' clears it) and the whole list of other names, each with
  * the MC where it was used when known. Someone who came through onboarding keeps their application's legal name, which only
  * an administrator corrects, with a reason. Works for people who left too.
  */
 async setNames(user: User, id: string, dto: MemberNamesDto) {
  return this.db.transaction(async em => {
   const { member, record } = await this.lockRecord(em, id, dto.version);
   const fields: string[] = [];
   if (dto.legalFirstName !== undefined || dto.legalLastName !== undefined) {
    const first = dto.legalFirstName === undefined ? record?.legalFirstName ?? null : dto.legalFirstName || null, last = dto.legalLastName === undefined ? record?.legalLastName ?? null : dto.legalLastName || null;
    if (!record) { if (first || last) throw new BadRequestException('Their legal name comes from their application. An administrator changes it with Correct details, with a reason.'); }
    else if (first !== record.legalFirstName || last !== record.legalLastName) { record.legalFirstName = first; record.legalLastName = last; await em.save(record); fields.push('legalName'); }
   }
   const current = await em.getRepository(MemberOtherName).findBy({ memberId: id });
   const own = listNameKey(`${member.firstName} ${member.lastName}`), wanted: { name: string; mcId: string | null; companyName: string | null; note: string | null }[] = [];
   for (const item of dto.otherNames) {
    const name = item.name.replace(/\s+/g, ' ').trim();
    if (listNameKey(name) === own || wanted.some(other => listNameKey(other.name) === listNameKey(name))) continue;
    // Used at one of our MCs or at another company typed in (section 43), never both. A company or note the request leaves out
    // (an older page), or sends as null, keeps what's recorded for that name; an MC chosen instead replaces a company.
    const recorded = current.find(row => listNameKey(row.name) === listNameKey(name));
    const companyName = item.companyName != null ? item.companyName.replace(/\s+/g, ' ').trim() || null : item.mcId ? null : recorded?.companyName ?? null;
    if (item.mcId && companyName) throw new BadRequestException('Choose one of our MCs or type another company, not both.');
    wanted.push({ name, mcId: item.mcId ?? null, companyName, note: item.note != null ? item.note.trim() || null : recorded?.note ?? null });
   }
   const mcIds = [...new Set(wanted.flatMap(item => item.mcId ?? []))];
   if (mcIds.length && (await em.query(`SELECT count(*)::integer AS n FROM mcs WHERE id = ANY($1)`, [mcIds]))[0].n !== mcIds.length) throw new BadRequestException('Choose an MC from the list.');
   // Names saved together share a time, so their order isn't fixed: the same names in any order are the same list.
   const listKey = (items: { name: string; mcId: string | null; companyName: string | null; note: string | null }[]) => items.map(item => [item.name, item.mcId ?? '', item.companyName ?? '', item.note ?? ''].join('|')).sort().join('\n');
   const sameList = listKey(current) === listKey(wanted);
   if (!sameList) {
    if (current.length) await em.getRepository(MemberOtherName).delete({ memberId: id });
    await saveOtherNames(em, id, wanted, user.id);
    fields.push('otherNames');
   }
   if (!fields.length) return { id, version: member.version };
   member.version += 1; await em.save(member);
   await em.getRepository(DispatchEvent).save({ memberId: id, teamId: null, event: 'NAMES_CHANGED', actorId: user.id, metadata: { fields } });
   return { id, version: member.version };
  });
 }
}

/** In the decision transaction: the paperwork is finished, and the dispatcher's page now reads from this application. Their job, MC and team don't change. */
export async function acceptPaperwork(em: EntityManager, memberId: string, applicationId: string, fields: { preferredAmericanFirstName?: string; preferredAmericanLastName?: string }, actorId: string, at: Date) {
 const member = await em.getRepository(DispatchMember).findOne({ where: { id: memberId }, lock: { mode: 'pessimistic_write' } });
 const record = await em.getRepository(ExistingMemberRecord).findOneBy({ memberId });
 if (!member || !record) throw new NotFoundException('This dispatcher record no longer exists.');
 if (member.status === 'LEFT') throw new ConflictException('This person has left, so their paperwork is closed.');
 member.applicationId = applicationId;
 member.firstName = fields.preferredAmericanFirstName?.trim().slice(0, 100) || member.firstName;
 member.lastName = fields.preferredAmericanLastName?.trim().slice(0, 100) || member.lastName;
 member.version += 1;
 await em.save(member);
 record.acceptedAt = at; record.acceptedBy = actorId;
 await em.save(record);
 await em.getRepository(DispatchEvent).save({ memberId, teamId: null, event: 'PAPERWORK_ACCEPTED', actorId, metadata: {} });
}
