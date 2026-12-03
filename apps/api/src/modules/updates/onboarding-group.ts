import type { EntityManager } from 'typeorm';
import { handedOver, type RemovalProfile } from '../it/it.entity';
import { usDay } from '../safety/screening-rules';
import { groupLine, queueGroupOnly, type OnboardingKind } from './groups';

/**
 * The onboarding and offboarding group (section 48, approved 2026-11-30, with names by the user's decision; its messages as
 * section 49 drew them, approved 2026-12-03). It gets an update when an application is sent for review, someone is approved,
 * IT finishes their setup, someone is marked as leaving, their last day comes and IT removes their access. The outbox keeps
 * only the kind and the record it points to; everything in the message is read when it is sent. Accounts are named by what
 * they are (a Google Workspace email, a RingCentral number, a load board account), never the address, number or sign-in.
 * Never phone numbers, emails, reasons for leaving, documents or anything else from the application.
 */
export async function queueOnboarding(em: Pick<EntityManager, 'query'>, kind: OnboardingKind, referenceId: string) {
 await queueGroupOnly(em, kind, referenceId);
}

type Query = Pick<EntityManager, 'query'>;
/** One update: what happened with the name, a line of details, and the page its button opens. */
export interface OnboardingUpdate { icon: string; what: string; name: string; details: string; path: string }

const PROVIDERS: Record<string, string> = { DAT: 'DAT', TRUCKSTOP: 'Truckstop' };
const ICONS: Record<OnboardingKind, string> = { ONB_REVIEW: '📝', ONB_APPROVED: '✅', ONB_SETUP_DONE: '💻', ONB_LEAVING: '👋', ONB_LAST_DAY: '📅', ONB_REMOVED: '🔒' };
const WORDS: Record<OnboardingKind, string> = { ONB_REVIEW: 'Sent for review', ONB_APPROVED: 'Approved', ONB_SETUP_DONE: 'IT setup done', ONB_LEAVING: 'Leaving', ONB_LAST_DAY: 'Last day today', ONB_REMOVED: 'Access removed' };
// A picked day is stored at midday UTC (or as a date), so it is read as that UTC day.
const day = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const positionOf = (position: string, supportType: string | null) => position === 'DISPATCHER' ? 'Dispatcher' : supportType === 'UPDATER' ? 'Updater' : 'Support';
const teamWords = (team: string) => /\bteam$/i.test(team) ? `the ${team}` : `the ${team} team`;
const joined = (parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(' · ');

interface MemberRow {
 id: string; name: string; position: string; supportType: string | null; status: string; leftAt: string | null; jobTitle: string | null; mc: string | null; team: string | null;
 helps: string | null; helpsTeam: string | null; lastDay: string | null; noticeBy: string | null; leftBy: string | null; approvedBy: string | null;
 setup: { email: boolean; number: boolean } | null; seats: { provider: string; account: string; placeholder: boolean }[] | null;
 removal: { profile: RemovalProfile; emailDone: string | null; ringCentralOff: string[]; numberOutcome: string | null } | null;
}

/** Where they work, or for a support or updater who they help: "Updater for the Red team, Northwind Freight". */
function subject(row: MemberRow, title?: string | null) {
 const place = row.mc ? `${row.mc}${row.team ? ` (${row.team})` : ''}` : null;
 if (row.position === 'DISPATCHER') return `${title ?? 'Dispatcher'}${place ? ` at ${place}` : ''}`;
 const helps = row.helps ?? (row.helpsTeam ? teamWords(row.helpsTeam) : null);
 return `${positionOf(row.position, row.supportType)}${helps ? ` for ${helps}` : ''}${row.mc ? `, ${row.mc}` : ''}`;
}
/** The accounts IT set up, by name. */
function setupWords(row: MemberRow) {
 const words: string[] = [];
 if (row.setup?.email) words.push('Google Workspace email');
 if (row.setup?.number) words.push('RingCentral number');
 for (const seat of row.seats ?? []) words.push(seat.placeholder ? PROVIDERS[seat.provider] ?? seat.provider : `${PROVIDERS[seat.provider] ?? seat.provider} (${seat.account})`);
 return words.join(', ');
}
/** What IT did with each account when removing access. */
function removalWords(removal: NonNullable<MemberRow['removal']>) {
 const { profile } = removal, words: string[] = [];
 if (profile.companyEmail) {
  if (handedOver(profile, 'EMAIL')) words.push(`Google Workspace email kept for ${profile.shared?.handOverTo ?? 'someone staying'}`);
  else words.push(`Google Workspace email ${removal.emailDone === 'ARCHIVED' ? 'archived' : removal.emailDone === 'DELETED' ? 'deleted' : 'suspended'}`);
 }
 if (profile.ringCentralNumber) {
  if (handedOver(profile, 'RINGCENTRAL')) words.push(`RingCentral number handed over to ${profile.shared?.handOverTo ?? 'someone staying'}`);
  else if (removal.ringCentralOff.includes('USER')) words.push('RingCentral user turned off');
  else if (removal.numberOutcome) words.push(`RingCentral number ${removal.numberOutcome === 'FORWARDED' ? 'forwarded' : removal.numberOutcome === 'RELEASED' ? 'released' : 'kept'}`);
 }
 const seats = new Map<string, number>();
 for (const seat of profile.seats ?? []) { const label = PROVIDERS[seat.provider] ?? seat.provider; seats.set(label, (seats.get(label) ?? 0) + 1); }
 for (const [label, count] of seats) words.push(count === 1 ? `${label} seat ended` : `${count} ${label} seats ended`);
 return words.length ? words.join(', ') : 'IT’s checklist done';
}

/** One update per id, as the person is recorded now; null when the record can't be read any more. */
export async function onboardingUpdates(em: Query, kind: OnboardingKind, ids: string[]): Promise<(OnboardingUpdate | null)[]> {
 if (kind === 'ONB_REVIEW') {
  // An application: the name from its latest submitted revision (the American name when both parts are there), the position
  // the manager invited them for, and the manager responsible for it.
  const rows: { id: string; name: string | null; position: string; supportType: string | null; manager: string | null }[] = await em.query(`SELECT a.id, (SELECT CASE WHEN nullif(trim(s.fields->>'preferredAmericanFirstName'), '') IS NOT NULL AND nullif(trim(s.fields->>'preferredAmericanLastName'), '') IS NOT NULL
     THEN trim(s.fields->>'preferredAmericanFirstName') || ' ' || trim(s.fields->>'preferredAmericanLastName') ELSE nullif(trim(concat(s.fields->>'firstName', ' ', s.fields->>'lastName')), '') END
    FROM application_submissions s WHERE s."applicationId" = a.id ORDER BY s."createdAt" DESC LIMIT 1) AS name, i.position, i."supportType", u."firstName" || ' ' || u."lastName" AS manager
   FROM dispatcher_applications a JOIN invitations i ON i.id = a."invitationId" LEFT JOIN users u ON u.id = a."assignedManagerId" WHERE a.id = ANY($1)`, [ids]);
  return ids.map(id => {
   const row = rows.find(item => item.id === id);
   if (!row?.name) return null;
   return { icon: ICONS[kind], what: WORDS[kind], name: row.name, details: joined([positionOf(row.position, row.supportType), row.manager && `their manager ${row.manager}`]), path: `/onboarding/applications/${id}` };
  });
 }
 // Their latest MC and team period (the open one while they work here), or for a support the dispatcher or team they help.
 const rows: MemberRow[] = await em.query(`SELECT d.id, d."firstName" || ' ' || d."lastName" AS name, d.position, d."supportType", d.status, d."leftAt"::text AS "leftAt", j.name AS "jobTitle",
   coalesce(m.name, sm.name) AS mc, coalesce(t.name, st.name) AS team,
   CASE WHEN l."dispatcherId" IS NOT NULL THEN ld."firstName" || ' ' || ld."lastName" END AS helps, lt.name AS "helpsTeam",
   n."lastDay"::text AS "lastDay", nu."firstName" || ' ' || nu."lastName" AS "noticeBy",
   (SELECT u."firstName" || ' ' || u."lastName" FROM dispatch_events e JOIN users u ON u.id = e."actorId" WHERE e."memberId" = d.id AND e.event = 'MEMBER_LEFT' ORDER BY e."createdAt" DESC LIMIT 1) AS "leftBy",
   (SELECT u."firstName" || ' ' || u."lastName" FROM application_reviews r JOIN users u ON u.id = r."reviewerId" WHERE r."applicationId" = d."applicationId" AND r."decisionType" = 'APPROVE' ORDER BY r."createdAt" DESC LIMIT 1) AS "approvedBy",
   (SELECT json_build_object('email', s."companyEmail" IS NOT NULL, 'number', s."assignedRingCentralPhoneNumber" IS NOT NULL) FROM (
     SELECT "companyEmail", "assignedRingCentralPhoneNumber", "completedAt" FROM it_onboarding_requests WHERE "applicationId" = d."applicationId" AND "completedAt" IS NOT NULL AND "cancelledAt" IS NULL
     UNION ALL SELECT "companyEmail", "assignedRingCentralPhoneNumber", "completedAt" FROM it_onboarding_requests WHERE "memberId" = d.id AND "completedAt" IS NOT NULL AND "cancelledAt" IS NULL) s ORDER BY s."completedAt" DESC LIMIT 1) AS setup,
   (SELECT json_agg(json_build_object('provider', ba.provider, 'account', ba.name, 'placeholder', ba.placeholder) ORDER BY ba.provider, ba."nameKey") FROM member_load_board_seats bs JOIN load_board_accounts ba ON ba.id = bs."accountId"
     WHERE bs."memberId" = d.id AND bs.status = 'ACTIVE') AS seats,
   (SELECT json_build_object('profile', x.profile, 'emailDone', x."emailDone", 'ringCentralOff', x."ringCentralOff", 'numberOutcome', x."numberOutcome") FROM it_removal_requests x
     WHERE x."memberId" = d.id AND x."completedAt" IS NOT NULL AND x."reversedAt" IS NULL ORDER BY x."completedAt" DESC LIMIT 1) AS removal
  FROM dispatch_members d
  LEFT JOIN job_titles j ON j.id = d."jobTitleId"
  LEFT JOIN LATERAL (SELECT "mcId", "teamId" FROM member_assignments WHERE "memberId" = d.id ORDER BY "endedAt" IS NULL DESC, "startedAt" DESC LIMIT 1) a ON true
  LEFT JOIN mcs m ON m.id = a."mcId" LEFT JOIN teams t ON t.id = a."teamId"
  LEFT JOIN LATERAL (SELECT "dispatcherId", "teamId" FROM member_support_links WHERE "supportId" = d.id ORDER BY "endedAt" IS NULL DESC, "startedAt" DESC LIMIT 1) l ON true
  LEFT JOIN dispatch_members ld ON ld.id = l."dispatcherId" LEFT JOIN teams lt ON lt.id = l."teamId"
  LEFT JOIN LATERAL (SELECT "mcId", "teamId" FROM member_assignments WHERE "memberId" = l."dispatcherId" ORDER BY "endedAt" IS NULL DESC, "startedAt" DESC LIMIT 1) sa ON true
  LEFT JOIN teams st ON st.id = coalesce(l."teamId", sa."teamId") LEFT JOIN mcs sm ON sm.id = coalesce(st."mcId", sa."mcId")
  LEFT JOIN LATERAL (SELECT "lastDay", "recordedBy" FROM member_notices WHERE "memberId" = d.id AND "cancelledAt" IS NULL AND "finishedAt" IS NULL ORDER BY "createdAt" DESC LIMIT 1) n ON true
  LEFT JOIN users nu ON nu.id = n."recordedBy"
  WHERE d.id = ANY($1)`, [ids]);
 return ids.map(id => {
  const row = rows.find(item => item.id === id);
  if (!row) return null;
  const update = (what: string, details: string) => ({ icon: ICONS[kind], what, name: row.name, details, path: `/dispatch/dispatchers/${id}` });
  switch (kind) {
   case 'ONB_APPROVED': return update(WORDS[kind], joined([subject(row, row.jobTitle), row.approvedBy && `by ${row.approvedBy}`]));
   case 'ONB_SETUP_DONE': {
    const where = row.position === 'DISPATCHER' ? (row.mc ? `${row.mc}${row.team ? ` (${row.team})` : ''}` : null) : subject(row);
    return update(WORDS[kind], joined([where, setupWords(row)]));
   }
   case 'ONB_LEAVING':
    // Marked as left: "Left today" when the last day is today (US Eastern), else "Left" with the day.
    if (row.status === 'LEFT' && !row.lastDay) {
     const today = !!row.leftAt && row.leftAt.slice(0, 10) === usDay('latest');
     return update(today ? 'Left today' : 'Left', joined([subject(row), !today && row.leftAt && `last day ${day(row.leftAt)}`, row.leftBy && `by ${row.leftBy}`]));
    }
    return update(WORDS[kind], joined([subject(row), row.lastDay && `last day ${day(row.lastDay)}`, row.noticeBy && `by ${row.noticeBy}`]));
   case 'ONB_LAST_DAY': return update(WORDS[kind], joined([subject(row), 'IT removes their access today']));
   case 'ONB_REMOVED': return update(WORDS[kind], joined([row.removal?.profile.mcName ?? row.mc, row.removal ? removalWords(row.removal) : null]));
  }
 });
}

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Telegram allows 4,096 characters; what doesn't fit is counted on a last line.
const MESSAGE_ROOM = 3600;
// More people than this in one message: one Open dispatchers button stands for the rest.
const MAX_PERSON_BUTTONS = 6;
export interface GroupMessage { text: string; html: boolean; keyboard: { text: string; url: string }[][] }

/**
 * One message for the onboarding and offboarding group (section 49): a bold header, then each update as an icon and what
 * happened with the name in bold and a line of details, and a button per person (two to a row).
 */
export async function onboardingMessage(em: Query, rows: { kind: string; referenceId: string | null }[], origin: string): Promise<GroupMessage> {
 const blocks: string[] = [], people: { name: string; path: string }[] = [];
 for (const kind of [...new Set(rows.map(row => row.kind as OnboardingKind))]) {
  const ids = rows.filter(row => row.kind === kind).map(row => row.referenceId);
  const updates = await onboardingUpdates(em, kind, ids.filter((id): id is string => !!id));
  for (const update of updates) {
   if (!update) continue;
   blocks.push(`${update.icon} ${escapeHtml(update.what)}: <b>${escapeHtml(update.name)}</b>\n${escapeHtml(update.details)}`);
   if (!people.some(person => person.path === update.path)) people.push({ name: update.name, path: update.path });
  }
  const missing = ids.length - updates.filter(Boolean).length;
  if (missing > 0) blocks.push(escapeHtml(groupLine(kind, missing)));
 }
 let body = '', shown = 0;
 for (const block of blocks) { if (body.length + block.length > MESSAGE_ROOM) break; body += `${body ? '\n\n' : ''}${block}`; shown += 1; }
 if (shown < blocks.length) body += `\n\nAnd ${blocks.length - shown} more ${blocks.length - shown === 1 ? 'update' : 'updates'}: open Dispatchers.`;
 const buttons = people.slice(0, MAX_PERSON_BUTTONS).map(person => ({ text: person.name, url: `${origin}${person.path}` }));
 const keyboard: { text: string; url: string }[][] = [];
 for (let index = 0; index < buttons.length; index += 2) keyboard.push(buttons.slice(index, index + 2));
 if (people.length > MAX_PERSON_BUTTONS || shown < blocks.length || !people.length) keyboard.push([{ text: 'Open dispatchers', url: `${origin}/dispatch/dispatchers` }]);
 return { text: `<b>Onboarding and offboarding</b>\n\n${body}`, html: true, keyboard };
}
