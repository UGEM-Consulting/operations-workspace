import type { EntityManager } from 'typeorm';
import { attemptKey, countAttempt } from '../auth/attempts';
import { IT_ALERT_RECIPIENTS_SQL } from '../users/user.entity';
import { claudeContext } from './claim-intake';
import { reserveHelpKeyword, type ClaudeFallback, type HelpKeywordAnswer } from './claude';
import { alertTargets, KEYWORD_PURPOSES_SQL, queueGroupAlert } from './groups';
import { addBusinessHours, inBusinessHours } from './help-hours';
import { matchAsker, type HelpAction, type HelpResult } from './help-intake';
import { mentionRules, secretIn, suggestKind } from './help-words';
import { checkedKeywords, keywordMatch } from './keywords';
import { KYRGYZ_CHECKED } from './language';
import type { TelegramMessage } from './telegram.client';

/**
 * Section 74 (approved Dec 14, 2026): IT keywords in group messages. In a linked department or team group with help on (never
 * IT's own group, drivers' truck groups or private chats), while an administrator has Look for IT problems on, a message with a
 * problem word is kept for a moment: checked for passwords (one that looks like a password is never kept, IT is told which group),
 * then its masked text, with the claims context lines, goes to Claude. Highly sure it isn't a problem for IT: ignored, nothing kept,
 * only counted. Otherwise a possible request IT confirms (help_possible). When Claude can't answer, section 69's words decide.
 * Everything else is dropped before it is saved or logged. The bot says nothing about the messages it reads.
 */
type Q = Pick<EntityManager, 'query'>;
const NONE: HelpResult = { handled: false, actions: [], alerts: [] };

/** People type a straight apostrophe, the suggested words have a curly one: both read as the same letter. */
export const sameApostrophe = (text: string) => text.replace(/[’‘`ʼ]/g, '\'');
/** The problem words as saved (section 60's rules, apostrophes alike), or why they can't be. */
export function checkedProblemWords(lines: readonly string[]) { return checkedKeywords(lines.map(sameApostrophe)); }
/** The first problem word a message has, with the word as written, or null. */
export const problemWord = (text: string, words: readonly string[]) => keywordMatch(sameApostrophe(text), words.map(sameApostrophe));

export interface KeywordSettings { keywordsOn: boolean; problemWords: string[]; keywordLimit: number }
export async function keywordSettings(q: Q): Promise<KeywordSettings> {
  const [row] = await q.query(`SELECT "keywordsOn", "problemWords", "keywordLimit" FROM help_settings WHERE id = 1`);
  return row ?? { keywordsOn: false, problemWords: [], keywordLimit: 300 };
}

/** Joining: more from the same person in the same group within this many minutes joins their card. */
const JOIN_MINUTES = 30;
/** Alerts for possible requests within this many minutes go as one (a later one waits for the outbox sweeper, counted when sent). */
const ALERT_GAP_MINUTES = 5;

/**
 * A group message no other help intake took (/it, mentions, tags and replies are never read twice). Returns NONE (dropped,
 * nothing kept) or handled with also true, so a group on for claims still gets its own reading.
 */
export async function keywordIntake(q: Q, message: TelegramMessage, telegramEnabled: boolean, claudeConnected: boolean): Promise<HelpResult> {
  const from = message.from;
  if (!from?.id || from.is_bot || message.chat.type === 'private') return NONE;
  const text = (message.text ?? message.caption ?? '').trim();
  if (!text || text.startsWith('/')) return NONE;
  const set = await keywordSettings(q);
  if (!set.keywordsOn || !set.problemWords.length) return NONE;
  const found = problemWord(text, set.problemWords);
  if (!found) return NONE;
  const chatId = String(message.chat.id);
  const [group]: { id: string; purpose: string }[] = await q.query(`SELECT id, purpose FROM telegram_groups WHERE "chatId" = $1 AND "unlinkedAt" IS NULL AND "lostAt" IS NULL AND "helpOn" AND purpose IN ${KEYWORD_PURPOSES_SQL}`, [chatId]);
  if (!group) return NONE;
  // A group on for claims keeps its own how-to ("nothing else in this chat is saved"), so IT words are never read there.
  const [claims] = await q.query(`SELECT 1 FROM claim_chats WHERE "chatId" = $1 AND enabled AND "leftAt" IS NULL`, [chatId]);
  if (claims) return NONE;
  // IT writing about a problem is IT's own work; a message that mentions IT went to the mention intake (section 69).
  const it: { chatId: string; username: string | null }[] = await q.query(`SELECT l."chatId", lower(l.username) AS username FROM users u JOIN staff_telegram_links l ON l."userId" = u.id WHERE ${IT_ALERT_RECIPIENTS_SQL}`);
  if (it.some(person => person.chatId === String(from.id))) return NONE;
  const handles = [...text.matchAll(/@([A-Za-z0-9_]{5,32})/g)].map(match => match[1].toLowerCase());
  const accounts = [...(message.entities ?? []), ...(message.caption_entities ?? [])].filter(entity => entity.type === 'text_mention' && entity.user?.id).map(entity => String(entity.user!.id));
  if (it.some(person => accounts.includes(person.chatId) || (!!person.username && handles.includes(person.username)))) return NONE;
  // A password is never kept or sent to Claude: only the group and the time are recorded, and IT is told which group.
  const secret = secretIn(text);
  if (secret === 'PASSWORD') {
    const seen = await passwordSeen(q, group.id, message.message_id, telegramEnabled);
    return { handled: true, actions: seen.actions, alerts: seen.alerts, also: true };
  }
  // A possible code isn't kept either (its words aren't needed to tell IT there's a problem).
  if (secret) return NONE;
  // The one message it replies to goes to Claude too, so it is checked for a password as well: one that holds a password is never
  // sent (the reply line is left out) and IT is told the group, as for the message itself.
  const replied = (message.reply_to_message?.text ?? message.reply_to_message?.caption ?? '').trim();
  const repliedSecret = !!replied && secretIn(replied) === 'PASSWORD';
  const alerts: string[] = [], actions: HelpAction[] = [];
  if (repliedSecret) { const seen = await passwordSeen(q, group.id, message.reply_to_message?.message_id, telegramEnabled); alerts.push(...seen.alerts); actions.push(...seen.actions); }
  const now = new Date(), messageAt = message.date ? new Date(message.date * 1000) : now;
  // More from the same person in the same group within 30 minutes joins their card; nothing new is sent to Claude.
  // Only a card already waiting for IT takes more: one Claude is still checking may yet be ignored, which would delete the new words unjudged.
  const [joined]: { id: string; text: string }[] = await q.query(`SELECT id, text FROM help_possible WHERE "chatId" = $1 AND "senderTelegramId" = $2 AND status = 'WAITING'
    AND "lastMessageAt" > now() - interval '${JOIN_MINUTES} minutes' ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE`, [chatId, from.id]);
  if (joined) {
    await q.query(`UPDATE help_possible SET text = left($2, 4000), "lastMessageAt" = now(), version = version + 1 WHERE id = $1`, [joined.id, `${joined.text}\n${text}`]);
    return { handled: true, actions, alerts, also: true };
  }
  const who = await matchAsker(q, from);
  const [possible]: { id: string }[] = await q.query(`INSERT INTO help_possible (status, "groupId", "chatId", "threadId", "telegramMessageId", "senderTelegramId", "senderUsername", "senderName",
    "askerUserId", "askerMemberId", "matchedBy", text, "foundKeyword", "foundWord", "suggestedKind", "messageAt", "lastMessageAt")
    VALUES ('CHECKING', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, now()) RETURNING id`,
    [group.id, chatId, message.is_topic_message ? message.message_thread_id ?? null : null, message.message_id ?? null, from.id, from.username?.slice(0, 32) ?? null,
      [from.first_name, from.last_name].filter(Boolean).join(' ').slice(0, 120) || null, who.askerUserId, who.askerMemberId, who.matchedBy, text.slice(0, 4000),
      found.keyword.slice(0, 60), found.word.slice(0, 60), suggestKind(text), messageAt]);
  const capped = claudeConnected && !await withinCaps(q, chatId, from.id);
  if (claudeConnected && !capped && await reserveHelpKeyword(q, set.keywordLimit)) {
    const sent = await claudeContext(q, repliedSecret ? { ...message, reply_to_message: undefined } : message, text, UNKNOWN_IN_STAFF_GROUP);
    await q.query(`UPDATE help_possible SET "aiSentText" = $2 WHERE id = $1`, [possible.id, sent]);
    return { handled: true, actions: [...actions, { op: 'judge', possibleId: possible.id, text: sent }], alerts, also: true };
  }
  const decided = await decidePossible(q, possible.id, { fallback: !claudeConnected ? 'NO_CLAUDE' : capped ? 'CAP' : 'LIMIT' }, telegramEnabled, now);
  return { handled: true, actions: [...actions, ...decided.actions], alerts: [...alerts, ...decided.alerts], also: true };
}
/** Who sent it, for a sender the bot doesn't know, in staff groups (the claims wording says the driver). */
export const UNKNOWN_IN_STAFF_GROUP = 'someone in the group the bot doesn’t know';
/** A password sighting, once per message (a reply to it with a problem word doesn't count it again); IT is told the group. */
async function passwordSeen(q: Q, groupId: string, messageId: number | undefined, telegramEnabled: boolean): Promise<{ alerts: string[]; actions: HelpAction[] }> {
  const rows: unknown[] = await q.query(`INSERT INTO help_password_seen ("groupId", "messageId") VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id`, [groupId, messageId ?? null]);
  if (!rows.length) return { alerts: [], actions: [] };
  const queued = await queuePasswordNotice(q, groupId, telegramEnabled);
  return { alerts: queued.now, actions: queued.later.length ? [{ op: 'later', ids: queued.later }] : [] };
}
/** Claude's keyword checks an hour: per person and per group, so one outage complained about all morning can't use up the month. */
export const CHECKS_PER_SENDER_HOUR = 3, CHECKS_PER_GROUP_HOUR = 12;
async function withinCaps(q: Q, chatId: string, senderId: number) {
  const em = q as EntityManager;
  // The group counts only checks the person was allowed, so one person past their own limit never uses up the group's.
  if (await countAttempt(em, attemptKey('help-keyword', `sender:${senderId}`), 3600) > CHECKS_PER_SENDER_HOUR) return false;
  return await countAttempt(em, attemptKey('help-keyword', `group:${chatId}`), 3600) <= CHECKS_PER_GROUP_HOUR;
}
/**
 * Without Claude the words are stricter than for messages addressed to IT: something broken (NEEDS_HELP), or a request that names
 * something IT handles (suggestKind finds a product), since group chat asks for many things ("can you resend the rate con").
 */
export function keywordRules(text: string): 'NEEDS_HELP' | 'REQUEST' | null {
  const rules = mentionRules(text);
  if (rules === 'NEEDS_HELP') return 'NEEDS_HELP';
  return rules === 'REQUEST' && suggestKind(text) ? 'REQUEST' : null;
}

/**
 * Applies Claude's answer, or section 69's words when Claude couldn't answer: ignored (nothing kept, only counted), dropped, or a
 * possible request waiting for IT (urgent when broken: due within 1 of IT's hours from the message, alerted at once in IT's hours,
 * else at 8 AM). Only a possible request still being checked changes.
 */
/** Why the words decided: Claude's failures, or NO_CLAUDE (not connected) and CAP (the hourly cap per person or group). */
export type KeywordFallback = ClaudeFallback | 'NO_CLAUDE' | 'CAP';
export async function decidePossible(q: Q, id: string, answer: HelpKeywordAnswer | { fallback: KeywordFallback }, telegramEnabled = true, now = new Date()):
  Promise<{ actions: HelpAction[]; alerts: string[] }> {
  const [possible]: { id: string; text: string; messageAt: Date }[] = await q.query(`SELECT id, text, "messageAt" FROM help_possible WHERE id = $1 AND status = 'CHECKING' FOR UPDATE`, [id]);
  if (!possible) return { actions: [], alerts: [] };
  let urgent: boolean;
  if ('verdict' in answer) {
    if (answer.verdict === 'NOT' && answer.sure === 'HIGH') return forget(q, possible, 'IGNORED');
    urgent = answer.broken && answer.verdict !== 'NOT';
    await q.query(`UPDATE help_possible SET "aiVerdict" = $2, "aiSure" = $3, "aiKind" = $4, "aiBroken" = $5, "aiSummary" = $6, "decidedBy" = 'CLAUDE' WHERE id = $1`,
      [id, answer.verdict, answer.sure, answer.kind, answer.broken, answer.summary]);
  } else {
    const rules = keywordRules(possible.text);
    await q.query(`UPDATE help_possible SET "aiFallback" = $2, "decidedBy" = 'RULES' WHERE id = $1`, [id, answer.fallback]);
    if (!rules) return forget(q, possible, 'DROPPED');
    urgent = rules === 'NEEDS_HELP';
  }
  const working = inBusinessHours(now);
  await q.query(`UPDATE help_possible SET status = 'WAITING', urgent = $2, "dueAt" = $3, "alertAt" = $4, "alertedAt" = $5, version = version + 1 WHERE id = $1`,
    [id, urgent, urgent ? addBusinessHours(new Date(possible.messageAt), 1) : null, urgent && !working ? addBusinessHours(now, 0) : null, !urgent || working ? now : null]);
  if (urgent && !working) return { actions: [], alerts: [] };
  const queued = await queuePossibleAlert(q, id, urgent, telegramEnabled);
  return { actions: queued.later.length ? [{ op: 'later', ids: queued.later }] : [], alerts: queued.now };
}
async function forget(q: Q, possible: { id: string; messageAt: Date }, outcome: 'IGNORED' | 'DROPPED') {
  await q.query(`INSERT INTO help_possible_outcomes (outcome, "messageAt") VALUES ($1, $2)`, [outcome, possible.messageAt]);
  await q.query(`DELETE FROM help_possible WHERE id = $1`, [possible.id]);
  return { actions: [], alerts: [] };
}

/**
 * IT people and IT's group, by the help alerts' route. The group sender combines what arrives together. A person gets one alert
 * at a time: while one waits to be sent nothing is added, and within 5 minutes of the last one a new one is sent 5 minutes later
 * (HelpBot's later action; the outbox sweeper sends it if this instance stopped), so several go as one, counted when it is sent.
 * An urgent one goes at once.
 */
export async function queuePossibleAlert(q: Q, possibleId: string, urgent: boolean, telegramEnabled = true): Promise<Queued> {
  const targets = await alertTargets(q, 'IT_HELP_POSSIBLE');
  if (targets.groupId) await queueGroupAlert(q, targets.groupId, 'IT_HELP_POSSIBLE', possibleId);
  if (!targets.people) return { now: [], later: [] };
  return queueBatched(q, 'IT_HELP_POSSIBLE', possibleId, urgent, telegramEnabled, false);
}
/** The password notice: IT people only (it names a group), one per group at a time, batched the same way. */
export async function queuePasswordNotice(q: Q, groupId: string, telegramEnabled = true): Promise<Queued> {
  return queueBatched(q, 'IT_HELP_PASSWORD', groupId, false, telegramEnabled, true);
}
/** Alerts to send now, and those that wait (ALERT_GAP_MINUTES) so several go as one; HelpBot sends the waiting ones then. */
export type Queued = { now: string[]; later: string[] };
async function queueBatched(q: Q, kind: 'IT_HELP_POSSIBLE' | 'IT_HELP_PASSWORD', referenceId: string, urgent: boolean, telegramEnabled: boolean, perReference: boolean): Promise<Queued> {
  const same = perReference ? `AND d."referenceId" = $2` : '';
  const people: { id: string; linked: boolean; waiting: boolean; recent: boolean }[] = await q.query(`SELECT u.id, EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = u.id) AS linked,
    EXISTS(SELECT 1 FROM notification_deliveries d WHERE d.kind = $1 AND d."recipientId" = u.id AND d.status IN ('PENDING','SENDING') ${same}) AS waiting,
    EXISTS(SELECT 1 FROM notification_deliveries d WHERE d.kind = $1 AND d."recipientId" = u.id AND d."createdAt" > now() - interval '${ALERT_GAP_MINUTES} minutes' ${same}) AS recent
    FROM users u WHERE ${IT_ALERT_RECIPIENTS_SQL}`, perReference ? [kind, referenceId] : [kind]);
  const ids: string[] = [], later: string[] = [];
  for (const person of people) {
    if (person.waiting && !urgent) continue;
    const skipped = !telegramEnabled ? 'DISABLED' : person.linked ? null : 'NOT_CONNECTED';
    const [row]: { id: string }[] = await q.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode") VALUES ($1, $2, $3, 'TELEGRAM', $4, $5) RETURNING id`,
      [kind, person.id, referenceId, skipped ? 'SKIPPED' : 'PENDING', skipped]);
    if (!skipped) (urgent || !person.recent ? ids : later).push(row.id);
  }
  return { now: ids, later };
}
export const ALERT_GAP_MS = ALERT_GAP_MINUTES * 60_000;

/** How many possible requests wait for IT now (the alert's count, read when it is sent). */
export async function possibleWaiting(q: Q): Promise<number> {
  const [{ count }] = await q.query(`SELECT count(*)::integer AS count FROM help_possible WHERE status = 'WAITING'`);
  return count;
}
/** A group's name as staff know it: the team's name for a team group, else its department. */
export async function groupName(q: Q, groupId: string): Promise<string> {
  const [row] = await q.query(`SELECT g.purpose, g.title, t.name AS team FROM telegram_groups g LEFT JOIN teams t ON t.id = g."teamId" WHERE g.id = $1`, [groupId]);
  if (!row) return 'a group';
  const names: Record<string, string> = { SAFETY: 'Safety', DISPATCH_MANAGERS: 'Dispatch managers', ONBOARDING: 'Onboarding and offboarding', IT: 'IT' };
  return row.purpose === 'TEAM' ? `${row.team ?? row.title ?? 'a team'} (team group)` : names[row.purpose] ?? row.title ?? 'a group';
}
/** The password notice: how many messages in that group looked like passwords since the person's last notice about it. */
export async function passwordNoticeText(q: Q, deliveryId: string, recipientId: string, groupId: string, url: string): Promise<string | null> {
  const [{ count }] = await q.query(`SELECT count(*)::integer AS count FROM help_password_seen s WHERE s."groupId" = $1 AND s."seenAt" > coalesce((SELECT max(d."sentAt")
    FROM notification_deliveries d WHERE d.kind = 'IT_HELP_PASSWORD' AND d."recipientId" = $2 AND d."referenceId" = $1 AND d.id <> $3 AND d."sentAt" IS NOT NULL), now() - interval '1 day')`,
    [groupId, recipientId, deliveryId]);
  if (!count) return null;
  const where = await groupName(q, groupId);
  const many = count === 1 ? `A message in ${where} looked like a password or a sign-up link. The bot didn’t keep it.` : `${count} messages in ${where} looked like passwords or sign-up links. The bot didn’t keep them.`;
  return `⚠️ ${many} Ask a group admin to delete ${count === 1 ? 'it' : 'them'}. Have the ${count === 1 ? 'password' : 'passwords'} changed, or ask an administrator to cancel the ${count === 1 ? 'link' : 'links'}.\n\n${url}`;
}
export const possibleAlertText = (count: number, url: string) =>
  `🔎 ${count === 1 ? 'A possible request for IT is waiting' : `${count} possible requests for IT are waiting`} (from group messages). Open ${count === 1 ? 'it' : 'them'} to create a request or mark ${count === 1 ? 'it' : 'them'} not IT’s.\n\n${url}`;

/**
 * The one notice each group gets (the user's decisions, Dec 14): IT reads messages that mention a problem, an AI service outside
 * the company may read them first with numbers and emails hidden (true whether or not Claude is connected or used at the time), nothing else is saved, never post passwords, /it asks straight away.
 * The bot learns no language in team and department groups, so English and Russian (Kyrgyz once its words are checked: the Kyrgyz line below hasn't been checked by someone who writes it yet).
 */
// The web's Settings › Help requests shows the English text before posting (NOTICE_EN in apps/web/src/features/settings/help-keywords.tsx): change both.
export const NOTICE_WORDS: { language: string; text: string }[] = [
  { language: 'en', text: 'ℹ️ IT now reads messages in this group that mention a problem (like “не работает” or “can’t log in”), so IT can help without being asked. IT’s assistant, an AI service outside the company, may read them first, with numbers and emails hidden. Nothing else is saved or sent. Never post passwords here. To ask IT straight away, write /it and your problem.' },
  { language: 'ru', text: 'ℹ️ IT теперь читает сообщения в этой группе, где говорится о проблеме (например, «не работает» или «не могу войти»), чтобы помочь, даже если вы не просили. Сначала их может прочитать помощник IT — сервис ИИ вне компании, со скрытыми номерами и email. Ничего другого не сохраняется и не отправляется. Никогда не пишите здесь пароли. Чтобы сразу обратиться в IT, напишите /it и опишите проблему.' },
  ...(KYRGYZ_CHECKED ? [{ language: 'ky', text: 'ℹ️ IT бул топтогу көйгөй тууралуу билдирүүлөрдү окуйт. Алгач аларды IT жардамчысы — компаниядан тышкаркы ИИ кызматы — номерлер жана email жашырылган түрдө окушу мүмкүн. Башка эч нерсе сакталбайт. Сырсөздөрдү бул жерге жазбаңыз. IT га дароо кайрылуу үчүн /it жана көйгөйүңүздү жазыңыз.' }] : []),
];
/** A notice that couldn't be posted is tried again after this long, as the claims how-to (PIN_RETRY_HOURS). */
export const NOTICE_RETRY_HOURS = 1;
/**
 * Groups that should get the notice now, with the languages they haven't had: help on, linked and reachable, not IT's own, not on
 * for claims, and not after a failed post within the last hour. Each language is recorded once Telegram took it (by chat), so a
 * language added later (Kyrgyz, once checked) still reaches groups told before, and nothing is posted twice.
 */
export async function groupsToTell(q: Q): Promise<{ chatId: string; missing: string[] }[]> {
  const [on] = await q.query(`SELECT "keywordsOn" FROM help_settings WHERE id = 1`);
  if (!on?.keywordsOn) return [];
  const rows: { chatId: string; posted: string[] | null }[] = await q.query(`SELECT g."chatId", n.languages AS posted FROM telegram_groups g LEFT JOIN help_group_notices n ON n."chatId" = g."chatId"
    WHERE g."unlinkedAt" IS NULL AND g."lostAt" IS NULL AND g."helpOn" AND g.purpose IN ${KEYWORD_PURPOSES_SQL}
    AND NOT EXISTS(SELECT 1 FROM claim_chats c WHERE c."chatId" = g."chatId" AND c.enabled AND c."leftAt" IS NULL)
    AND (n."failedAt" IS NULL OR n."failedAt" < now() - interval '${NOTICE_RETRY_HOURS} hours')`);
  return rows.map(row => ({ chatId: row.chatId, missing: NOTICE_WORDS.map(words => words.language).filter(language => !(row.posted ?? []).includes(language)) }))
    .filter(row => row.missing.length);
}
