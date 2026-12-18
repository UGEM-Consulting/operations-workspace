import { createHmac } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { onLeaveSql } from '../dispatch/create-member';
import { alreadyHere, phoneKey, points, type HereMatch } from './already-here';
import { nameKey } from '../../common/name-variants';

/**
 * Section 82 slice 1 (approved Dec 18, 2026; docs/workflow/sheets/section-82-already-here-refuse.md): someone who works here now
 * (Onboarding, Active, on notice or On leave) is refused at the code by their verified email, and a manager is refused an expected
 * email of theirs when creating a link. Someone who left is never refused. Found the way section 37's check finds them.
 */
type Query = Pick<EntityManager, 'query'>;
export type HereState = 'ONBOARDING' | 'ACTIVE' | 'LEAVING' | 'ON_LEAVE' | 'LEFT';
export interface EmailPerson {
 memberId: string; name: string; position: 'DISPATCHER' | 'SUPPORT'; supportType: 'SUPPORT' | 'UPDATER'; state: HereState;
 // Matched on one of their own personal emails (else only on a company email, which may be shared under section 35).
 personal: boolean; mc: string | null; leftAt: string | null;
 // For someone who left: a newer record they came back as, and whether IT is still removing their access.
 later: { id: string; name: string } | null; removing: boolean;
}

/** A person's state in words the applicant and manager read: notice wins over leave, as on the Dispatchers list. */
export const stateSql = (d: string) => `CASE WHEN ${d}.status = 'LEFT' THEN 'LEFT'
 WHEN EXISTS (SELECT 1 FROM member_notices n WHERE n."memberId" = ${d}.id AND n."cancelledAt" IS NULL AND n."finishedAt" IS NULL) THEN 'LEAVING'
 WHEN ${onLeaveSql(d)} THEN 'ON_LEAVE' WHEN ${d}.status = 'ONBOARDING' THEN 'ONBOARDING' ELSE 'ACTIVE' END`;
/** Their MC now, or where they were last: their own period, else the team or dispatcher they help (that dispatcher's period). */
export const mcSql = (d: string) => `coalesce(
 (SELECT m.name FROM member_assignments a JOIN mcs m ON m.id = a."mcId" WHERE a."memberId" = ${d}.id ORDER BY a."endedAt" IS NULL DESC, a."startedAt" DESC, a."createdAt" DESC LIMIT 1),
 (SELECT coalesce(tm.name, (SELECT m.name FROM member_assignments a JOIN mcs m ON m.id = a."mcId" WHERE a."memberId" = l."dispatcherId" ORDER BY a."endedAt" IS NULL DESC, a."startedAt" DESC, a."createdAt" DESC LIMIT 1))
   FROM member_support_links l LEFT JOIN teams t ON t.id = l."teamId" LEFT JOIN mcs tm ON tm.id = t."mcId" WHERE l."supportId" = ${d}.id
   ORDER BY l."endedAt" IS NULL DESC, l."startedAt" DESC, l."createdAt" DESC LIMIT 1))`;

/** Everyone whose email this is, here now first, then people who left (the most recent first). Other applications aren't people. */
export async function peopleWithEmail(db: Query, email: string): Promise<EmailPerson[]> {
 const rows: (Omit<EmailPerson, 'later' | 'leftAt'> & { leftAt: Date | null; laterId: string | null; laterName: string | null })[] = await db.query(
  `WITH wanted AS (SELECT $1::text AS email, $2::text[] AS emails, $3::text[] AS phones), x AS (${points(true, false)})
  SELECT d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d.position, d."supportType", ${stateSql('d')} AS state,
   bool_or(x.source = 'PERSONAL') AS personal, ${mcSql('d')} AS mc,
   -- Someone added as Left with no last day holds the day they were added there, which is never shown as a date.
   CASE WHEN (SELECT e."leftDateKnown" FROM existing_member_records e WHERE e."memberId" = d.id) IS FALSE THEN NULL ELSE d."leftAt" END AS "leftAt",
   (SELECT l.id FROM dispatch_members l WHERE l."previousMemberId" = d.id) AS "laterId",
   (SELECT l."firstName" || ' ' || l."lastName" FROM dispatch_members l WHERE l."previousMemberId" = d.id) AS "laterName",
   EXISTS (SELECT 1 FROM it_removal_requests r WHERE r."memberId" = d.id AND r."cancelledAt" IS NULL AND r."completedAt" IS NULL) AS removing
  FROM x JOIN dispatch_members d ON d.id = x."memberId" WHERE x.value = $1 GROUP BY d.id`, [email.trim().toLowerCase(), [email.trim().toLowerCase()], []]);
 const people = rows.map(({ laterId, laterName, leftAt, ...row }) => ({ ...row, leftAt: leftAt ? new Date(leftAt).toISOString() : null, later: laterId ? { id: laterId, name: laterName ?? 'Their newer record' } : null }));
 return people.sort((a, b) => Number(a.state === 'LEFT') - Number(b.state === 'LEFT') || (b.leftAt ?? '').localeCompare(a.leftAt ?? '') || a.name.localeCompare(b.name));
}

const word = (person: Pick<EmailPerson, 'position' | 'supportType'>) => person.position === 'DISPATCHER' ? 'dispatcher' : person.supportType === 'UPDATER' ? 'updater' : 'support';
const article = (text: string) => /^[aeiou]/.test(text) ? `an ${text}` : `a ${text}`;
const TALK = 'Talk to the manager who sent you this link.';
export const GENERAL_REFUSAL = { title: 'You’re already in the UGEM workspace', message: `This email is already on file, so you don’t need a new application. ${TALK}` };

/** What the applicant reads after the code, about their own record only (the code proved the inbox is theirs). */
function applicantRefusal(person: EmailPerson) {
 const as = article(word(person));
 if (person.state === 'ONBOARDING') return { title: `You’re already joining UGEM as ${as}`, message: 'Your setup is under way, so there’s nothing more to send here. Your manager will tell you when you’re ready to start.' };
 if (person.state === 'LEAVING') return { title: `You’re already in the UGEM workspace as ${as}`, message: `You’re in the workspace until your last day, so you don’t need a new application. ${TALK}` };
 if (person.state === 'ON_LEAVE') return { title: `You’re already in the UGEM workspace as ${as}, on leave`, message: `You don’t need a new application. When you’re back, your manager records your return. ${TALK}` };
 return { title: `You’re already in the UGEM workspace as ${as}`, message: person.position === 'DISPATCHER'
  ? `You don’t need a new application. If your MC, team or job title is changing, your manager can update your record. ${TALK}`
  : `You don’t need a new application. If you’re moving up to dispatching, your manager can promote you in the workspace. ${TALK}` };
}

/**
 * At the code: someone here now always wins and is refused; the message speaks to their position and status, unless the email is
 * only a company one of theirs or the people it matches differ in position or status (then the general message). Only when every
 * match left, and one matched on their own personal email, are they welcomed back.
 */
export function atTheCode(people: EmailPerson[]): { stops: string[]; refusal: { title: string; message: string } | null; welcomeBack: boolean } {
 const here = people.filter(person => person.state !== 'LEFT');
 if (!here.length) return { stops: [], refusal: null, welcomeBack: people.some(person => person.personal) };
 const kinds = new Set(people.map(person => `${word(person)} ${person.state}`));
 const general = here.some(person => !person.personal) || kinds.size > 1;
 return { stops: here.map(person => person.memberId), refusal: general ? GENERAL_REFUSAL : applicantRefusal(here[0]!), welcomeBack: false };
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
const NO_APPLICATION = 'no new application is needed';
/** Create with options, in the manager's words: who this is, and what to do instead of a second application. */
function managerRefusal(person: EmailPerson) {
 const as = `${article(word(person))}${person.mc ? ` (${person.mc})` : ''}`;
 if (person.state === 'ONBOARDING') return `${person.name} is already being set up as ${as}; ${NO_APPLICATION}.`;
 if (person.state === 'LEAVING') return `${person.name} already works here as ${as} and is on notice. If they’re staying, cancel their notice instead; ${NO_APPLICATION}.`;
 if (person.state === 'ON_LEAVE') return `${person.name} already works here as ${as}, on leave. When they’re back, record their return instead; ${NO_APPLICATION}.`;
 return person.position === 'DISPATCHER'
  ? `${person.name} already works here as ${as}. If their MC, team or job title is changing, change it on their page; ${NO_APPLICATION}.`
  : `${person.name} already works here as ${as}. To make them a dispatcher, promote them from their page; ${NO_APPLICATION}.`;
}
/** Someone who left isn't refused: Rehire on their old record when it would work, or this link for fresh paperwork. */
function leftNote(person: EmailPerson) {
 const where = `${word(person).replace(/^./, letter => letter.toUpperCase())}${person.mc ? ` at ${person.mc}` : ''}${person.leftAt ? ` until ${day(person.leftAt)}` : ''}.`;
 const fresh = 'create this link to collect new details, photos, NDA and SOP. Approval links the two records.';
 const next = person.later ? `They came back later as a newer record, ${person.later.name}, which has their latest details. Open that record, or ${fresh}`
  : person.removing ? `Rehire is possible once IT has finished removing their access. Or ${fresh}`
  : `You can bring them back with Rehire on their page (same record; IT can restore their email and number), or ${fresh}`;
 return { title: `${person.name} worked here before`, message: `${where} ${next}`, open: person.later ?? { id: person.memberId, name: person.name } };
}
export type ExpectedCheck = { kind: 'HERE_NOW'; message: string; open: { id: string; name: string } } | { kind: 'LEFT'; title: string; message: string; open: { id: string; name: string } } | { kind: 'NONE' };
/** The expected email in Create with options: refused for someone here now, a note for someone who left, nothing otherwise. */
export function expectedEmailCheck(people: EmailPerson[]): ExpectedCheck {
 const here = people.find(person => person.state !== 'LEFT');
 if (here) return { kind: 'HERE_NOW', message: managerRefusal(here), open: { id: here.memberId, name: here.name } };
 const left = people[0];
 return left ? { kind: 'LEFT', ...leftNote(left) } : { kind: 'NONE' };
}

/** Keeps a stop per person matched; the same person again on the same link moves its time on (the email itself is never kept). */
export async function recordEmailStops(db: Query, invitationId: string, memberIds: string[]) {
 if (!memberIds.length) return;
 await db.query(`INSERT INTO invitation_stops ("invitationId", "memberId", "on") SELECT $1, unnest($2::uuid[]), 'EMAIL'
  ON CONFLICT ("invitationId", "memberId") WHERE "on" = 'EMAIL' AND "memberId" IS NOT NULL DO UPDATE SET "at" = now()`, [invitationId, memberIds]);
}

export interface InvitationStop { on: 'EMAIL' | 'PHONE'; at: string; hash?: string | null; member: { id: string; name: string; position: string; supportType: string; state: HereState } | null }
/** Stops on these links, the latest first; a deleted record's stop keeps its kind and time with no person. */
export async function stopsOf(db: Query, invitationIds: string[]): Promise<Map<string, InvitationStop[]>> {
 const result = new Map<string, InvitationStop[]>();
 if (!invitationIds.length) return result;
 const rows: { invitationId: string; on: 'EMAIL' | 'PHONE'; at: Date; hash: string | null; id: string | null; name: string | null; position: string | null; supportType: string | null; state: HereState | null }[] = await db.query(
  `SELECT s."invitationId", s."on", s."at", s."phoneHash" AS hash, d.id, CASE WHEN d.id IS NULL THEN NULL ELSE d."firstName" || ' ' || d."lastName" END AS name, d.position, d."supportType",
    CASE WHEN d.id IS NULL THEN NULL ELSE ${stateSql('d')} END AS state
   FROM invitation_stops s LEFT JOIN dispatch_members d ON d.id = s."memberId" WHERE s."invitationId" = ANY($1) ORDER BY s."at" DESC`, [invitationIds]);
 for (const row of rows) {
  const list = result.get(row.invitationId) ?? [];
  list.push({ on: row.on, at: new Date(row.at).toISOString(), hash: row.hash, member: row.id ? { id: row.id, name: row.name!, position: row.position!, supportType: row.supportType!, state: row.state! } : null });
  result.set(row.invitationId, list);
 }
 return result;
}

/**
 * Slice 2: a phone is kept only as a keyed hash of its digits (HMAC-SHA256), to tell a new number from one already stopped. Hosted
 * APIs require PHONE_HASH_KEY (validateEnvironment); development and tests use this fixed fictional key.
 */
const FICTIONAL_PHONE_KEY = Buffer.alloc(32, 82).toString('base64');
export const phoneHashOf = (key: string | undefined, phone: string) => createHmac('sha256', Buffer.from(key || FICTIONAL_PHONE_KEY, 'base64')).update(phoneKey(phone) ?? '').digest('hex');
/** The third different stopped phone on one link locks Submit until the manager lets the latest through or revokes the link. */
export const LOCK_AFTER = 3;
export interface PhoneState { numbers: number; latest: { hash: string; at: Date; memberId: string | null } | null; locked: boolean; covered: boolean }
/** How many different numbers were stopped on the link, the latest stop, whether a let-through covers it, and so whether Submit is locked. */
export async function phoneState(db: Query, invitationId: string): Promise<PhoneState> {
 const [count]: { numbers: number }[] = await db.query(`SELECT count(DISTINCT "phoneHash")::int AS numbers FROM invitation_stops WHERE "invitationId" = $1 AND "on" = 'PHONE'`, [invitationId]);
 const [latest]: { hash: string; at: Date; memberId: string | null }[] = await db.query(`SELECT "phoneHash" AS hash, "at", "memberId" FROM invitation_stops WHERE "invitationId" = $1 AND "on" = 'PHONE' ORDER BY "at" DESC, "memberId" LIMIT 1`, [invitationId]);
 const [through]: { hash: string | null; at: Date | null }[] = await db.query(`SELECT "letThroughHash" AS hash, "letThroughAt" AS at FROM invitations WHERE id = $1`, [invitationId]);
 const covered = !!latest && !!through?.hash && through.hash === latest.hash && !!through.at && new Date(through.at).getTime() >= new Date(latest.at).getTime();
 return { numbers: count?.numbers ?? 0, latest: latest ?? null, covered, locked: (count?.numbers ?? 0) >= LOCK_AFTER && !covered };
}
/**
 * At Submit and Resubmit: a personal phone of someone here now stops it, unless a manager let that phone through for that person.
 * Each person matched is kept as a stop with the number's hash; the third different number, or any phone while locked, locks Submit.
 */
export async function phoneAtSubmit(em: Query, invitationId: string, applicationId: string, phone: string | undefined, key: string | undefined): Promise<'OK' | 'PHONE' | 'LOCKED'> {
 if ((await phoneState(em, invitationId)).locked) return 'LOCKED';
 if (!phoneKey(phone)) return 'OK';
 const matches = ((await alreadyHere(em, [{ key: 'phone', email: null, phone: phone ?? null, applicationId, skipMemberId: null }])).get('phone') ?? [])
  .filter(match => match.kind === 'MEMBER' && match.on === 'PHONE' && match.status !== 'LEFT' && match.memberId);
 if (!matches.length) return 'OK';
 const hash = phoneHashOf(key, phone!);
 // A let-through covers this number for everyone it was stopped on by then (a phone may match more than one person here).
 const [through]: { hash: string | null; at: Date | null }[] = await em.query(`SELECT "letThroughHash" AS hash, "letThroughAt" AS at FROM invitations WHERE id = $1`, [invitationId]);
 if (through?.hash === hash && through.at) {
  const covered: { memberId: string }[] = await em.query(`SELECT DISTINCT "memberId" FROM invitation_stops WHERE "invitationId" = $1 AND "on" = 'PHONE' AND "phoneHash" = $2 AND "at" <= $3 AND "memberId" IS NOT NULL`, [invitationId, hash, through.at]);
  if (matches.every(match => covered.some(row => row.memberId === match.memberId))) return 'OK';
 }
 await em.query(`INSERT INTO invitation_stops ("invitationId", "memberId", "on", "phoneHash") SELECT $1, unnest($2::uuid[]), 'PHONE', $3
  ON CONFLICT ("invitationId", "memberId", "phoneHash") WHERE "on" = 'PHONE' AND "memberId" IS NOT NULL DO UPDATE SET "at" = now()`, [invitationId, [...new Set(matches.map(match => match.memberId!))], hash]);
 return (await phoneState(em, invitationId)).numbers >= LOCK_AFTER ? 'LOCKED' : 'PHONE';
}

/**
 * Slice 3: same name, a warning on the review page only. The first and last name of the applicant's legal and American names are
 * compared, by spelling key (name-variants.ts: case, accents and common spellings fold, Cyrillic too), with everyone's American,
 * legal and other names, here now or left. Worked out on each review (a few hundred people; no key column is stored). Never refuses.
 */
type NameFields = { firstName?: unknown; lastName?: unknown; preferredAmericanFirstName?: unknown; preferredAmericanLastName?: unknown };
const pairKey = (first: unknown, last: unknown) => typeof first === 'string' && typeof last === 'string' && nameKey(first) && nameKey(last) ? `${nameKey(first)} ${nameKey(last)}` : null;
/** An other name is kept as one text: its first word is the first name, the rest the last. */
const splitName = (name: string) => { const words = name.trim().split(/\s+/); return words.length > 1 ? pairKey(words[0], words.slice(1).join(' ')) : null; };
export async function sameName(db: Query, fields: NameFields, applicationId: string): Promise<HereMatch[]> {
 const wanted = new Set([pairKey(fields.firstName, fields.lastName), pairKey(fields.preferredAmericanFirstName, fields.preferredAmericanLastName)].filter((key): key is string => !!key));
 if (!wanted.size) return [];
 const people: { memberId: string; firstName: string; lastName: string; legalFirstName: string | null; legalLastName: string | null; others: string[]; position: string; supportType: string; status: string; leftAt: Date | null; mc: string | null }[] = await db.query(
  `SELECT d.id AS "memberId", d."firstName", d."lastName",
    -- Their legal name: recorded by hand, or as their application gave it (an administrator's correction first).
    -- Both parts from one source: what was recorded by hand when any was, else the application (each part as corrected).
    CASE WHEN e."legalFirstName" IS NOT NULL OR e."legalLastName" IS NOT NULL THEN e."legalFirstName" ELSE coalesce(d."correctedDetails"->>'firstName', s.fields->>'firstName') END AS "legalFirstName",
    CASE WHEN e."legalFirstName" IS NOT NULL OR e."legalLastName" IS NOT NULL THEN e."legalLastName" ELSE coalesce(d."correctedDetails"->>'lastName', s.fields->>'lastName') END AS "legalLastName", coalesce((SELECT array_agg(o.name) FROM member_other_names o WHERE o."memberId" = d.id), '{}') AS others,
    d.position, d."supportType", CASE WHEN d.status = 'LEFT' THEN 'LEFT' WHEN ${onLeaveSql('d')} THEN 'ON_LEAVE' ELSE d.status END AS status,
    CASE WHEN e."leftDateKnown" IS FALSE THEN NULL ELSE d."leftAt" END AS "leftAt", ${mcSql('d')} AS mc
   FROM dispatch_members d LEFT JOIN existing_member_records e ON e."memberId" = d.id
   LEFT JOIN LATERAL (SELECT fields FROM application_submissions WHERE "applicationId" = d."applicationId" ORDER BY version DESC LIMIT 1) s ON true
   WHERE d."applicationId" IS DISTINCT FROM $1`, [applicationId]);
 const matches: HereMatch[] = [];
 for (const person of people) {
  const by = pairKey(person.firstName, person.lastName) && wanted.has(pairKey(person.firstName, person.lastName)!) ? 'AMERICAN'
   : pairKey(person.legalFirstName, person.legalLastName) && wanted.has(pairKey(person.legalFirstName, person.legalLastName)!) ? 'LEGAL'
   : person.others.some(other => wanted.has(splitName(other) ?? '')) ? 'OTHER' : null;
  if (!by) continue;
  matches.push({ on: 'NAME', kind: 'MEMBER', memberId: person.memberId, name: `${person.firstName} ${person.lastName}`, position: person.position, supportType: person.supportType, status: person.status,
   leftAt: person.leftAt ? new Date(person.leftAt).toISOString() : null, applicationId: null, manager: null, nameMatched: by, mc: person.mc,
   legalName: person.legalFirstName && person.legalLastName ? `${person.legalFirstName} ${person.legalLastName}` : null });
 }
 return matches.sort((a, b) => Number(a.status === 'LEFT') - Number(b.status === 'LEFT') || (b.leftAt ?? '').localeCompare(a.leftAt ?? '') || (a.name ?? '').localeCompare(b.name ?? ''));
}
