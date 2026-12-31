import { createHash } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { onboardingLimit } from '../onboarding/rate-limit';
import { IT_ALERT_RECIPIENTS_SQL } from '../users/user.entity';

/**
 * Telegram groups (section 34: TelegramGroupsScreen, TelegramLinkGroupScreen, TelegramGroupMessageScreen,
 * TelegramTeamGroupScreen; approved 2026-11-16). A department's group (IT, Safety, dispatch managers) or a team's group is
 * linked by an administrator with a one-time code typed in the group. For each alert an administrator chooses people, the
 * group or both. A group gets what is waiting and a link to the workspace, never who it is about.
 */
// ONBOARDING (section 48): the onboarding and offboarding group with the GM, which gets updates with names (the user's decision).
// LOAD_RECOVERY (section 98): the recovery managers' group. It only gets messages: nothing written in it is read or kept.
export const GROUP_PURPOSES = ['IT', 'SAFETY', 'DISPATCH_MANAGERS', 'ONBOARDING', 'TEAM', 'LOAD_RECOVERY'] as const;
export type GroupPurpose = typeof GROUP_PURPOSES[number];
/**
 * The groups that can have IT help, and the ones read for IT's problem words. Lists of the allowed ones, so a new purpose has neither
 * until it is added here.
 */
export const HELP_PURPOSES: readonly GroupPurpose[] = ['IT', 'SAFETY', 'DISPATCH_MANAGERS', 'ONBOARDING', 'TEAM'];
const sqlList = (purposes: readonly GroupPurpose[]) => `(${purposes.map(purpose => `'${purpose}'`).join(',')})`;
export const HELP_PURPOSES_SQL = sqlList(HELP_PURPOSES);
export const KEYWORD_PURPOSES_SQL = sqlList(HELP_PURPOSES.filter(purpose => purpose !== 'IT'));
export type SendTo = 'PEOPLE' | 'GROUP' | 'BOTH';
export const SEND_TO = ['PEOPLE', 'GROUP', 'BOTH'] as const;
/** What a group can be told about. People alerts keep their own kinds in notification_deliveries. */
export type GroupAlertKind = 'IT_SETUP_WAITING' | 'IT_REMOVAL_WAITING' | 'IT_REMOVAL_SCHEDULED' | 'IT_REMOVAL_DUE' | 'IT_REMOVAL_NOW' | 'IT_LEAVE_SUSPEND' | 'IT_LEAVE_RESTORE'
  | 'IT_SIGN_IN_WAITING' | 'REVIEW_WAITING' | 'TRUCK_GROUP_CHANGE' | 'SAFETY_WEEKLY' | 'LB_SEAT_WAITING' | 'LB_SEAT_ASKED' | OnboardingKind
  // The user's decision 2026-12-09: company account requests, and the daily count of removals past their day (and its escalation to the GM, people only).
  | 'IT_ACCOUNT_WAITING' | 'IT_REMOVAL_OVERDUE' | 'IT_OVERDUE_TO_GM'
  // Section 69: someone asked IT for help in Telegram, and an urgent one (an @mention that needs help).
  | 'IT_HELP_WAITING' | 'IT_HELP_URGENT'
  // Section 56: an accident reported from a truck's group or a claim, for Safety to record as an incident.
  | 'ACCIDENT_REPORTED'
  // Section 74: a possible request for IT from a group message.
  | 'IT_HELP_POSSIBLE'
  | LoadRecoveryKind;
/** The onboarding and offboarding group's updates (section 48), each naming the person at send time. */
export const ONBOARDING_KINDS = ['ONB_REVIEW', 'ONB_APPROVED', 'ONB_SETUP_DONE', 'ONB_LEAVING', 'ONB_LAST_DAY', 'ONB_REMOVED'] as const;
export type OnboardingKind = typeof ONBOARDING_KINDS[number];
/** Section 98: a load recovery was reported or started, and how its load ended (load-recovery-group.ts words them when they are sent). */
export const LOAD_RECOVERY_KINDS = ['LR_NEW', 'LR_DELIVERED', 'LR_NOT_DELIVERED'] as const;
export type LoadRecoveryKind = typeof LOAD_RECOVERY_KINDS[number];
export const isLoadRecoveryKind = (kind: string): kind is LoadRecoveryKind => (LOAD_RECOVERY_KINDS as readonly string[]).includes(kind);

interface Route { alert: string; label: string; kinds: GroupAlertKind[]; group: Exclude<GroupPurpose, 'TEAM'>; people: string | null; default: SendTo; choices: readonly SendTo[] }
/** Who IT's people alerts go to (IT_ALERT_RECIPIENTS_SQL in users/user.entity.ts). */
export const IT_PEOPLE = 'Every IT specialist, and every administrator while none is on Telegram';
/**
 * Where each alert goes. Daily Safety reminders name drivers, so they stay with people; team lead sign-ins go to IT's group,
 * and to IT people only while that group isn't linked or was lost.
 */
export const ALERT_ROUTES: readonly Route[] = [
  { alert: 'IT_SETUP', label: 'New hire waiting for IT setup', kinds: ['IT_SETUP_WAITING'], group: 'IT', people: IT_PEOPLE, default: 'BOTH', choices: SEND_TO },
  { alert: 'IT_REMOVAL', label: 'Someone left or is leaving: remove access', kinds: ['IT_REMOVAL_WAITING', 'IT_REMOVAL_SCHEDULED', 'IT_REMOVAL_DUE', 'IT_REMOVAL_NOW'], group: 'IT', people: IT_PEOPLE, default: 'BOTH', choices: SEND_TO },
  { alert: 'IT_LEAVE', label: 'Someone goes on leave or comes back', kinds: ['IT_LEAVE_SUSPEND', 'IT_LEAVE_RESTORE'], group: 'IT', people: IT_PEOPLE, default: 'GROUP', choices: SEND_TO },
  { alert: 'REVIEW', label: 'Application waiting for review', kinds: ['REVIEW_WAITING'], group: 'DISPATCH_MANAGERS', people: 'Their manager', default: 'PEOPLE', choices: SEND_TO },
  { alert: 'IT_SIGN_IN', label: 'Team lead sign-in to create or turn off', kinds: ['IT_SIGN_IN_WAITING'], group: 'IT', people: IT_PEOPLE, default: 'GROUP', choices: ['GROUP'] },
  { alert: 'SAFETY_DAILY', label: 'Safety reminders (daily)', kinds: [], group: 'SAFETY', people: 'The driver’s Safety Manager, else the Safety Director and the GM', default: 'PEOPLE', choices: ['PEOPLE'] },
  { alert: 'SAFETY_WEEKLY', label: 'Safety weekly summary', kinds: ['SAFETY_WEEKLY'], group: 'SAFETY', people: 'The Safety Director and the GM', default: 'BOTH', choices: SEND_TO },
  { alert: 'TRUCK_GROUP', label: 'A truck’s Telegram group needs a change', kinds: ['TRUCK_GROUP_CHANGE'], group: 'SAFETY', people: 'The driver’s Safety Manager, else the Safety Director and the GM', default: 'PEOPLE', choices: SEND_TO },
  // Section 48: load board seats, and the onboarding and offboarding group.
  { alert: 'IT_SEAT', label: 'Load board seat to add, move or end', kinds: ['LB_SEAT_WAITING'], group: 'IT', people: IT_PEOPLE, default: 'BOTH', choices: SEND_TO },
  { alert: 'SEAT_ASK', label: 'A team lead asks for a load board seat', kinds: ['LB_SEAT_ASKED'], group: 'DISPATCH_MANAGERS', people: 'Their dispatch manager', default: 'PEOPLE', choices: SEND_TO },
  // The user's decision 2026-12-09: company account requests to IT, and removals still open after their day.
  { alert: 'IT_HELP', label: 'Someone asked IT for help in Telegram', kinds: ['IT_HELP_WAITING', 'IT_HELP_URGENT', 'IT_HELP_POSSIBLE'], group: 'IT', people: IT_PEOPLE, default: 'BOTH', choices: SEND_TO },
  { alert: 'IT_ACCOUNT', label: 'Company account to close, or a move’s new accounts', kinds: ['IT_ACCOUNT_WAITING'], group: 'IT', people: IT_PEOPLE, default: 'BOTH', choices: SEND_TO },
  { alert: 'IT_OVERDUE', label: 'Removals past their day (each business morning)', kinds: ['IT_REMOVAL_OVERDUE'], group: 'IT', people: IT_PEOPLE, default: 'BOTH', choices: SEND_TO },
  { alert: 'IT_OVERDUE_GM', label: 'Removals a full day overdue (each business morning)', kinds: ['IT_OVERDUE_TO_GM'], group: 'IT', people: 'Every GM', default: 'PEOPLE', choices: ['PEOPLE'] },
  // Section 56 (approved 2026-12-11): an accident reported from a truck group or a claim, once per report and the claim it becomes.
  { alert: 'ACCIDENT', label: 'An accident was reported (from a truck group or a claim)', kinds: ['ACCIDENT_REPORTED'], group: 'SAFETY', people: 'The driver’s Safety Manager, else the Safety Director and the GM', default: 'GROUP', choices: SEND_TO },
  { alert: 'ONBOARDING', label: 'Onboarding and offboarding updates', kinds: [...ONBOARDING_KINDS], group: 'ONBOARDING', people: null, default: 'GROUP', choices: ['GROUP'] },
  // Section 98 (approved 2026-12-28): the group, and recovery managers while it isn't linked or was lost.
  { alert: 'LOAD_RECOVERY', label: 'New load recovery, or its load is delivered or not', kinds: ['LR_NEW', 'LR_DELIVERED', 'LR_NOT_DELIVERED'], group: 'LOAD_RECOVERY', people: 'Every recovery manager, and everyone who can also run load recoveries', default: 'GROUP', choices: SEND_TO },
];
export const routeOf = (kind: GroupAlertKind) => ALERT_ROUTES.find(route => route.kinds.includes(kind))!;

/** The linked group for a purpose (or a team) that the bot can still reach. */
export async function groupFor(em: Pick<EntityManager, 'query'>, purpose: GroupPurpose, teamId: string | null = null): Promise<string | null> {
  const [row]: { id: string }[] = await em.query(`SELECT id FROM telegram_groups WHERE purpose = $1 AND "unlinkedAt" IS NULL AND "lostAt" IS NULL AND ($2::uuid IS NULL OR "teamId" = $2)`, [purpose, teamId]);
  return row?.id ?? null;
}
/** The administrator's choice, or the default. */
export async function sendToFor(em: Pick<EntityManager, 'query'>, alert: string): Promise<SendTo> {
  const route = ALERT_ROUTES.find(item => item.alert === alert)!;
  const [row]: { sendTo: SendTo }[] = await em.query(`SELECT "sendTo" FROM telegram_alert_routes WHERE alert = $1`, [alert]);
  return row && route.choices.includes(row.sendTo) ? row.sendTo : route.default;
}
/**
 * Who gets one alert: people, the group, or both. Group only with no group linked (or one the bot lost) falls back to people,
 * so an alert never reaches nobody; IT's group-only team lead sign-ins fall back to IT people. Only the onboarding and
 * offboarding updates, which name people, have nobody else to go to.
 */
export async function alertTargets(em: Pick<EntityManager, 'query'>, kind: GroupAlertKind) {
  const route = routeOf(kind), sendTo = await sendToFor(em, route.alert), groupId = sendTo === 'PEOPLE' ? null : await groupFor(em, route.group);
  return { people: sendTo !== 'GROUP' || (!groupId && route.people !== null), groupId };
}
/** In the causing transaction: one row in the group outbox. The group sender combines what arrives within a minute or two. */
export async function queueGroupAlert(em: Pick<EntityManager, 'query'>, groupId: string, kind: GroupAlertKind, referenceId: string | null) {
  await em.query(`INSERT INTO telegram_group_deliveries ("groupId", kind, "referenceId", status) VALUES ($1, $2, $3, 'PENDING')`, [groupId, kind, referenceId]);
}
/** For an alert that only ever goes to a group (onboarding updates): queued when the route and a linked group allow it. */
export async function queueGroupOnly(em: Pick<EntityManager, 'query'>, kind: GroupAlertKind, referenceId: string | null) {
  const { groupId } = await alertTargets(em, kind);
  if (groupId) await queueGroupAlert(em, groupId, kind, referenceId);
}

/**
 * IT people (IT_ALERT_RECIPIENTS_SQL): every active IT specialist, and every active administrator while none is on Telegram, with whether each connected
 * Telegram. Read inside the causing transaction.
 */
export async function itPeople(em: Pick<EntityManager, 'query'>): Promise<{ id: string; linked: boolean }[]> {
  return em.query(`SELECT u.id, EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = u.id) AS linked FROM users u WHERE ${IT_ALERT_RECIPIENTS_SQL} ORDER BY u."createdAt", u.id`);
}
/**
 * For an IT alert queued inside another service's transaction (team lead sign-ins): the route's group and/or IT people,
 * written straight into the outboxes. The sweepers send them (the people rows within about ten minutes), as for truck group changes.
 */
export async function queueItAlert(em: Pick<EntityManager, 'query'>, kind: GroupAlertKind, referenceId: string) {
  const targets = await alertTargets(em, kind);
  if (targets.groupId) await queueGroupAlert(em, targets.groupId, kind, referenceId);
  if (!targets.people) return;
  for (const person of await itPeople(em)) await em.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode") VALUES ($1, $2, $3, 'TELEGRAM', $4, $5)`,
    [kind, person.id, referenceId, person.linked ? 'PENDING' : 'SKIPPED', person.linked ? null : 'NOT_CONNECTED']);
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
/** One line per kind, with how many arrived; never names. */
export function groupLine(kind: GroupAlertKind, count: number): string {
  switch (kind) {
    case 'IT_SETUP_WAITING': return `${plural(count, 'IT setup checklist')} waiting.`;
    case 'IT_REMOVAL_WAITING': return `${count === 1 ? 'Someone has' : `${count} people have`} left: accounts to remove.`;
    case 'IT_REMOVAL_SCHEDULED': return `${count === 1 ? 'Someone is' : `${count} people are`} leaving: removal scheduled.`;
    case 'IT_REMOVAL_DUE': return `${count === 1 ? 'Someone’s last day has' : `${count} last days have`} begun: removal due today.`;
    case 'IT_REMOVAL_NOW': return `${plural(count, 'request')} to remove access now.`;
    case 'IT_LEAVE_SUSPEND': return `${count === 1 ? 'Someone is' : `${count} people are`} going on leave: a leave checklist to work.`;
    case 'IT_LEAVE_RESTORE': return `${count === 1 ? 'Someone is' : `${count} people are`} back from leave: accounts to restore.`;
    case 'IT_SIGN_IN_WAITING': return `${plural(count, 'team lead sign-in')} to create or turn off.`;
    case 'REVIEW_WAITING': return `${plural(count, 'application')} waiting for review.`;
    case 'TRUCK_GROUP_CHANGE': return `${plural(count, 'truck Telegram group')} ${count === 1 ? 'needs' : 'need'} a change.`;
    case 'SAFETY_WEEKLY': return 'Safety weekly summary.';
    case 'LB_SEAT_WAITING': return `${plural(count, 'load board seat')} to add, move or end.`;
    case 'IT_ACCOUNT_WAITING': return `${plural(count, 'company account request')} waiting.`;
    case 'IT_HELP_WAITING': return `${plural(count, 'help request')} from Telegram waiting.`;
    case 'ACCIDENT_REPORTED': return `${plural(count, 'accident')} reported: record ${count === 1 ? 'it' : 'them'} as ${count === 1 ? 'an incident' : 'incidents'} if ${count === 1 ? 'it is one' : 'they are'}.`;
    case 'IT_HELP_URGENT': return `${plural(count, 'urgent help request')} from Telegram.`;
    case 'IT_HELP_POSSIBLE': return 'Possible requests for IT from group messages are waiting.';
    // Built at send time with the current count (TelegramGroupsService.message); these are its fallback.
    case 'IT_REMOVAL_OVERDUE': return 'Removals are past their day.';
    case 'IT_OVERDUE_TO_GM': return 'Removals are a full day overdue.';
    case 'LB_SEAT_ASKED': return `${plural(count, 'load board seat request')} from team leads.`;
    // Named at send time by the group sender; these are its fallback when the person can no longer be read.
    case 'ONB_REVIEW': return `${plural(count, 'application')} sent for review.`;
    case 'ONB_APPROVED': return `${plural(count, 'new hire')} approved.`;
    case 'ONB_SETUP_DONE': return `IT setup done for ${plural(count, 'person', 'people')}.`;
    case 'ONB_LEAVING': return `${plural(count, 'person', 'people')} leaving.`;
    case 'ONB_LAST_DAY': return `Last day today for ${plural(count, 'person', 'people')}.`;
    case 'ONB_REMOVED': return `Access removed for ${plural(count, 'person', 'people')}.`;
    // Each named by its number when sent (load-recovery-group.ts); never sent as these are.
    case 'LR_NEW': return `${plural(count, 'new load recovery', 'new load recoveries')}.`;
    case 'LR_DELIVERED': return `${plural(count, 'load')} delivered.`;
    case 'LR_NOT_DELIVERED': return `${plural(count, 'load')} not delivered.`;
  }
}
/** Where a group's button opens, by the first kind in the message. */
export function groupButton(kind: GroupAlertKind): { text: string; path: string } {
  if (kind === 'LB_SEAT_WAITING') return { text: 'Open IT tasks', path: '/it/tasks?view=seats' };
  if (kind === 'IT_ACCOUNT_WAITING') return { text: 'Open IT tasks', path: '/it/tasks?view=accounts' };
  if (kind === 'IT_HELP_WAITING' || kind === 'IT_HELP_URGENT' || kind === 'IT_HELP_POSSIBLE') return { text: 'Open IT tasks', path: '/it/tasks?view=help' };
  if (kind === 'IT_REMOVAL_OVERDUE' || kind === 'IT_OVERDUE_TO_GM') return { text: 'Open IT tasks', path: '/it/tasks?view=removal' };
  if (kind === 'LB_SEAT_ASKED' || kind.startsWith('ONB_')) return { text: 'Open dispatchers', path: '/dispatch/dispatchers' };
  if (isLoadRecoveryKind(kind)) return { text: 'Open Load recovery', path: '/load-recovery' };
  if (kind.startsWith('IT_')) return { text: 'Open IT tasks', path: '/it/tasks' };
  if (kind === 'REVIEW_WAITING') return { text: 'Open applications', path: '/onboarding/applications' };
  if (kind === 'SAFETY_WEEKLY') return { text: 'Open Expiring documents', path: '/safety/expiring' };
  if (kind === 'ACCIDENT_REPORTED') return { text: 'Open Safety', path: '/safety' };
  return { text: 'Open Safety', path: '/safety/drivers' };
}

export const PURPOSE_NAMES: Record<GroupPurpose, string> = { IT: 'IT', SAFETY: 'Safety', DISPATCH_MANAGERS: 'Dispatch managers', ONBOARDING: 'Onboarding and offboarding', TEAM: 'A team', LOAD_RECOVERY: 'Load recovery' };
/** Whether a chat is linked as the Load recovery group now, also after the bot was removed from it: the one rule, as SQL and as a check. */
export const recoveryChatSql = (chatId: string) => `EXISTS(SELECT 1 FROM telegram_groups t WHERE t."chatId" = ${chatId} AND t.purpose = 'LOAD_RECOVERY' AND t."unlinkedAt" IS NULL)`;
export async function isRecoveryChat(q: Pick<EntityManager, 'query'>, chatId: string): Promise<boolean> {
  const [row]: { recovery: boolean }[] = await q.query(`SELECT ${recoveryChatSql('$1::varchar')} AS recovery`, [chatId]);
  return row.recovery;
}
/** Claim reports turned off in the Load recovery group: when it is linked, and when Telegram gives it a new id. Reports sent before stay. */
export async function stopClaimsIn(q: Pick<EntityManager, 'query'>, chatId: string) {
  await q.query(`UPDATE claim_chats SET enabled = false, "looksLikeId" = NULL, version = version + 1, "updatedAt" = now() WHERE "chatId" = $1 AND (enabled OR "looksLikeId" IS NOT NULL)`, [chatId]);
}
/** The answer to /it or /claim there, so nobody thinks someone read it. */
export const RECOVERY_GROUP_ONLY = 'This group only gets load recovery messages. Nothing written here is saved or sent to anyone. For IT help, write /it in your team or department group. Send a claim report in the truck or team group.';
export const codeHash = (digits: string) => createHash('sha256').update(`telegram-group:${digits}`).digest('hex');

/**
 * Links a typed one-time code to the group it was sent in (called by UpdatesService.pollTelegram, in its transaction).
 * Returns the reply for the group, or null for anything that isn't a link command.
 */
export async function linkGroup(em: EntityManager, db: DataSource, chat: { id: number; type: string; title?: string }, text: string): Promise<string | null> {
  const match = /^\/link(?:@[A-Za-z0-9_]+)?\s+(\d{3})\s?(\d{3})$/.exec(text);
  if (!match) return null;
  // Wrong codes from one chat are limited, so a group can't try every code while one is waiting.
  try { await onboardingLimit(db, `telegram-group-code:${chat.id}`, 10, 3600); } catch { return 'Too many tries. Ask an administrator for a new code later.'; }
  const [code]: { id: string; purpose: GroupPurpose; teamId: string | null; createdBy: string }[] = await em.query(`SELECT id, purpose, "teamId", "createdBy" FROM telegram_group_link_codes
   WHERE "codeHash" = $1 AND "consumedAt" IS NULL AND "expiresAt" > now() FOR UPDATE`, [codeHash(match[1] + match[2])]);
  if (!code) return 'This code has expired or was already used. Ask an administrator for a new one.';
  const chatId = String(chat.id), title = (chat.title ?? '').slice(0, 255) || null;
  // One link per group, per department and per team: a new one takes the place of the earlier one.
  await em.query(`UPDATE telegram_groups SET "unlinkedAt" = now(), "unlinkedBy" = $4 WHERE "unlinkedAt" IS NULL AND ("chatId" = $1 OR (purpose = $2 AND purpose <> 'TEAM') OR ("teamId" = $3))`, [chatId, code.purpose, code.teamId, code.createdBy]);
  const [group]: { id: string }[] = await em.query(`INSERT INTO telegram_groups ("chatId", title, purpose, "teamId", "linkedBy", "helpOn") VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, [chatId, title, code.purpose, code.teamId, code.createdBy, HELP_PURPOSES.includes(code.purpose)]);
  await em.query(`UPDATE telegram_group_link_codes SET "consumedAt" = now(), "groupId" = $2 WHERE id = $1`, [code.id, group.id]);
  if (code.purpose === 'LOAD_RECOVERY') {
    await stopClaimsIn(em, chatId);
    return 'Linked. This group gets a message about each new load recovery (its number, where the load stopped and when it is due), and when the load is delivered or not. Keep only recovery managers in it. Nothing written here is saved.';
  }
  if (code.purpose === 'ONBOARDING') return 'Linked. This group gets UGEM Workspace onboarding and offboarding updates.';
  return code.purpose === 'TEAM' ? 'Linked. This team’s group is now part of UGEM Workspace.' : `Linked. This group gets UGEM Workspace alerts for ${PURPOSE_NAMES[code.purpose]}: what’s waiting, never who it’s about.`;
}


/** Section 98: how the load ended, as its history last says: putting it back undoes it, so the message about it isn't sent. */
const endedAs = (kind: string) => `SELECT 1 FROM load_recoveries r WHERE r.id = $1 AND r.status IN ('AMOUNTS','FINISHED')
    AND (SELECT e.kind FROM load_recovery_events e WHERE e."recoveryId" = r.id AND e.kind IN ('DELIVERED','NOT_DELIVERED','PUT_BACK') ORDER BY e.seq DESC LIMIT 1) = '${kind}'`;
// The SQL itRequestOpen runs per kind (section 69 adds help tickets).
const OPEN_SQL: Record<string, string> = {
  IT_SIGN_IN_WAITING: `SELECT 1 FROM team_lead_sign_ins WHERE id = $1 AND "doneAt" IS NULL AND "cancelledAt" IS NULL`,
  IT_ACCOUNT_WAITING: `SELECT 1 FROM it_account_requests WHERE id = $1 AND "completedAt" IS NULL AND "cancelledAt" IS NULL`,
  // Section 69: a help ticket still waiting for IT; an urgent alert only while it is still urgent and nobody from IT has answered.
  IT_HELP_WAITING: `SELECT 1 FROM help_tickets WHERE id = $1 AND status = 'WAITING_IT'`,
  IT_HELP_URGENT: `SELECT 1 FROM help_tickets t WHERE t.id = $1 AND t.status = 'WAITING_IT' AND t.urgent
    AND NOT EXISTS(SELECT 1 FROM help_messages m WHERE m."ticketId" = t.id AND m.author = 'IT')`,
  // Section 74: any possible request still waiting for IT (the alert counts them when it is sent).
  IT_HELP_POSSIBLE: `SELECT 1 FROM help_possible WHERE status = 'WAITING' AND $1::uuid IS NOT NULL LIMIT 1`,
  // Section 98: a new recovery while its load still needs someone.
  LR_NEW: `SELECT 1 FROM load_recoveries WHERE id = $1 AND status IN ('NEW','FINDING','ON_THE_WAY')`,
  LR_DELIVERED: endedAs('DELIVERED'), LR_NOT_DELIVERED: endedAs('NOT_DELIVERED'),
};
/**
 * Whether the request an IT alert is about still waits (the user's decision 2026-12-09): a team lead sign-in not done or
 * cancelled, a company account request not finished or cancelled, a help ticket waiting for IT. Section 98's messages too, about a load recovery. Other kinds always still apply.
 */
export async function itRequestOpen(db: Pick<EntityManager, 'query'>, kind: string, referenceId: string | null) {
  if (!OPEN_SQL[kind]) return true;
  if (!referenceId) return false;
  const rows: unknown[] = await db.query(OPEN_SQL[kind], [referenceId]);
  return rows.length > 0;
}
/**
 * Whether a load board seat alert still applies when it is sent: LB_SEAT_ASKED while the team lead's ask waits for a manager,
 * LB_SEAT_WAITING while IT has it. Leaving cancels open requests, and a request may be decided or done before its alert goes.
 */
export async function seatRequestOpen(db: Pick<EntityManager, 'query'>, kind: 'LB_SEAT_WAITING' | 'LB_SEAT_ASKED', requestId: string | null) {
  if (!requestId) return false;
  const rows: unknown[] = await db.query(`SELECT 1 FROM load_board_seat_requests WHERE id = $1 AND status = $2`, [requestId, kind === 'LB_SEAT_WAITING' ? 'WAITING' : 'ASKED']);
  return rows.length > 0;
}
