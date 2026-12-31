import type { EntityManager } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { claudeState, reserveClaude } from './claude';
import { keywordMatch, maskText } from './keywords';
import { addMark, appLanguage, groupLanguage, textLanguage, writeIn, type Lang, type ReportLang } from './language';
import { MAX_TELEGRAM_PDF_BYTES, MAX_TELEGRAM_VIDEO_BYTES, type CallbackQuery, type TelegramMessage, type TelegramVideo } from './telegram.client';
import { CLAIMS_ALERT_RECIPIENTS_SQL } from '../users/user.entity';
import { alertAccident } from './accident-alert';
import { isRecoveryChat } from './groups';

/**
 * Claims from Telegram (Design System section 50 part 5, approved 2026-12-03). The bot reads every message in the groups it
 * is in (privacy mode off), and this is the one place that decides what is kept: a message is written only when it starts
 * with /claim (or is a reply of /claim), carries #claim or a report number (#R-0031), holds a word from the keyword list, or
 * replies to the bot's own report message, in a group turned on for claims; photos sent with it in the same album follow it.
 * Everything else is dropped here, before anything is saved or logged. A group the bot is in is recorded (its id and title
 * only) so the manager can turn it on.
 *
 * Section 53 (approved 2026-12-07) adds the helper: a keyword message gets one question with buttons, every new report asks
 * what happened, photos sent soon after a report by whoever started or added to it are asked about (their Telegram references
 * held until someone answers, 24 hours at most), and the bot's report message shows where the report is. What to send or
 * change in the group is returned as work for ClaimBot, which does it after the update's transaction commits.
 */
type Q = Pick<EntityManager, 'query'>;
export const reportNumber = (n: number) => `R-${String(n).padStart(4, '0')}`;
interface Chat { id: string; enabled: boolean; purpose: string | null; driverName: string | null; truckNumber: string | null; mcId: string | null; lastQuestionAt?: Date | null; pinMessageId?: string | null; pinFailedAt?: Date | null; created?: boolean }
export interface ClaimSettings {
 keywords: string[]; keywordsOn: boolean; autoDriverGroups: boolean; driverPattern: string;
 askKeyword: boolean; askKind: boolean; askFollowUp: boolean; showStatus: boolean; pinOn: boolean; pinText: string; accidentSteps: string | null;
 photoLists: Partial<Record<ReportKind, string[]>>;
 /** Section 66: the claims manager's own words in Russian and Kyrgyz; a box left empty uses English. unchecked: Claude's drafts nobody marked checked. */
 languageWords: Partial<Record<'ru' | 'ky', LanguageWords>>;
}
export interface LanguageWords { pinText?: string; accidentSteps?: string; photoLists?: Partial<Record<ReportKind, string[]>>; unchecked?: string[] }
export type ReportKind = 'CARGO' | 'AUTO_LIABILITY' | 'OWN_EQUIPMENT' | 'OTHER';
/**
 * What the bot does in the group once the update is saved: a plain reply (section 50's words), a 👍 on a message added to a
 * report (with the words to send instead if the reaction can't be set), the report's own message sent or brought up to date,
 * a question sent or changed, a question's message removed, or the pinned how-to posted in a group just turned on.
 */
export type BotWork =
 | { kind: 'reply'; text: string; replyTo?: number; once?: string }
 | { kind: 'react'; messageId: number; fallback: string; noReportMessage?: boolean }
 | { kind: 'report'; reportId: string; replyTo?: number; editOnly?: boolean }
 | { kind: 'question'; questionId: string }
 | { kind: 'pin'; chatId: string; again?: boolean }
 // Section 66: the group's language changed, so its pinned how-to is edited into it.
 | { kind: 'pinWords'; chatId: string }
 // Section 61: a possible claim whose masked text waits for Claude; the keyword question (or none) follows Claude's answer.
 | { kind: 'claude'; reportId: string };
/** What the poller does next: work in the group, and report ids that need the manager's alert. */
export interface IntakeResult { work: BotWork[]; alertReportId: string | null }
/** A keyword question and a kind question wait this long for a tap; held photos are forgotten then. */
export const QUESTION_HOURS = 24;
/** At most one keyword question per group in this many minutes. */
export const QUESTION_GAP_MINUTES = 10;
/** A pinned how-to that couldn't be posted is tried again after this many hours (Pin again tries at once). */
export const PIN_RETRY_HOURS = 1;
/** Photos sent this soon after someone started or added to a report are asked about. */
export const FOLLOW_UP_MINUTES = 30;
/** The open reports a keyword question offers to add to: the group's newest. */
const ADD_CHOICES = 2;
/** What the settings row starts with (the migrations' defaults), used if it is ever missing. */
export const DEFAULT_SETTINGS: ClaimSettings = { keywords: ['damage', 'damaged', 'accident', 'crash', 'wet load', 'shortage', 'missing', 'hit', 'dent'], keywordsOn: true, autoDriverGroups: true,
 driverPattern: 'Truck <number> · <driver>', askKeyword: false, askKind: false, askFollowUp: false, showStatus: false, pinOn: false, pinText: '', accidentSteps: null, photoLists: {}, languageWords: {} };
/** Whether the company wrote accident first steps in any language (section 66: Russian or Kyrgyz steps show even with no English). */
export function hasAccidentSteps(settings: Pick<ClaimSettings, 'accidentSteps' | 'languageWords'>, lang: ReportLang | null = 'en'): boolean {
 // Only steps the report's message will show: its own language (Russian or Kyrgyz falls back to English), or either half of English
 // with Russian. A report is never written in Kyrgyz until the bot's Kyrgyz is checked (writeIn), so unchecked Kyrgyz never counts.
 const english = !!settings.accidentSteps?.trim(), own = (l: 'ru' | 'ky') => !!settings.languageWords?.[l]?.accidentSteps?.trim();
 const l = lang ?? 'en';
 return l === 'en' ? english : l === 'en+ru' ? english || own('ru') : english || own(l);
}
export async function readSettings(q: Q): Promise<ClaimSettings> {
 const [row]: ClaimSettings[] = await q.query(`SELECT keywords, "keywordsOn", "autoDriverGroups", "driverPattern", "askKeyword", "askKind", "askFollowUp", "showStatus", "pinOn", "pinText", "accidentSteps", "photoLists", "languageWords"
  FROM claim_settings WHERE id = 1`);
 return row ?? DEFAULT_SETTINGS;
}

/**
 * A driver group's name, read with the manager's pattern ("Truck <number> · <driver>"): the truck and the driver. The number may
 * have Unit, Truck or # before it, and a name in brackets at the end ("… (Saur Trans Inc)") is the MC's, never the driver's.
 */
export function readDriverGroup(title: string | null | undefined, pattern: string): { truckNumber: string; driverName: string; mcName?: string } | null {
 if (!title || !pattern.includes('<number>') || !pattern.includes('<driver>')) return null;
 // Separators and spaces are marked first, so "|" works as a separator; then the rest is escaped and the marks become patterns.
 const escaped = pattern.trim().replace(/\s*[·•|\-–—:]\s*/g, '\u0001').replace(/\s+/g, '\u0002')
  .replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split('\u0001').join('\\s*[·•|\\-–—:]\\s*').split('\u0002').join('\\s+');
 const numberFirst = escaped.indexOf('<number>') < escaped.indexOf('<driver>');
 const regex = new RegExp(`^${escaped.replace('<number>', '(?:(?:unit|truck|trk)\\.?\\s*)?#?([A-Za-z]{0,3}\\d[\\w-]*)').replace('<driver>', '(\\S.*?)')}(?:\\s*[([]([^()[\\]]+)[)\\]])?\\s*$`, 'i');
 const found = regex.exec(title.trim());
 if (!found) return null;
 const [truckNumber, driverName] = numberFirst ? [found[1], found[2]] : [found[2], found[1]];
 const mcName = found[3]?.trim();
 return { truckNumber: truckNumber.slice(0, 40), driverName: driverName.trim().slice(0, 120), ...(mcName ? { mcName: mcName.slice(0, 120) } : {}) };
}
/** Whole words, any capitals: "damage" matches "Damage" but not "undamaged"; "авари*" matches every ending (section 60, keywords.ts). */
export function keywordIn(text: string, keywords: string[]): string | null {
 return keywordMatch(text, keywords)?.keyword ?? null;
}
/** /claim (or /claim@bot) at the very start, with an optional report number written in full (R-0031 or #R-0031, as the bot's replies give it: "R12" may be a truck) and the rest of the text. */
/** /claim@name counts only when the name is the workspace's bot: a /claim for another bot in the group is ignored. */
export function readCommand(text: string, botUsername?: string | null): { report: number | null; rest: string } | null {
 const found = /^\/claim(?:@([A-Za-z0-9_]+))?(?![\w@])(?:\s+#?R-(\d{1,6})(?![\w-]))?\s*([\s\S]*)$/i.exec(text.trim());
 if (!found || (found[1] && found[1].toLowerCase() !== (botUsername ?? '').toLowerCase())) return null;
 return { report: found[2] ? Number(found[2]) : null, rest: found[3].trim() };
}
export const hashtagClaim = (text: string) => /(^|\s)#claim(?![\w-])/i.test(text);
export const hashtagReport = (text: string) => { const found = /(^|\s)#R-(\d{1,6})(?!\w)/i.exec(text); return found ? Number(found[2]) : null; };

export const senderName = (from: TelegramMessage['from']) => [from?.first_name, from?.last_name].filter(Boolean).join(' ').slice(0, 160) || from?.username || null;

/** The group, recorded when the bot first sees it; a new one named like a driver group turns on by itself. */
export async function rememberChat(q: Q, chat: TelegramMessage['chat'], left = false): Promise<Chat> {
 const chatId = String(chat.id), title = (chat.title ?? '').slice(0, 255) || null;
 const [known]: Chat[] = await q.query(`UPDATE claim_chats SET title = COALESCE($2, title), "leftAt" = CASE WHEN $3::boolean THEN now() ELSE NULL END, "updatedAt" = now()
  WHERE "chatId" = $1 RETURNING id, enabled, purpose, "driverName", "truckNumber", "mcId", "lastQuestionAt", "pinMessageId", "pinFailedAt"`, [chatId, title, left]).then(result => result[0]);
 if (known) return known;
 const settings = await readSettings(q);
 // Never the Load recovery group, whatever its name (section 98).
 const driver = settings.autoDriverGroups && !left && !await isRecoveryChat(q, chatId) ? readDriverGroup(title, settings.driverPattern) : null;
 // The MC named in brackets, when it is exactly one MC on the list (ignoring capitals, spaces and punctuation); otherwise none.
 const mcs: { id: string }[] = driver?.mcName ? await q.query(`SELECT id FROM mcs WHERE "archivedAt" IS NULL
  AND regexp_replace(lower(name), '[^a-z0-9]', '', 'g') = regexp_replace(lower($1::varchar), '[^a-z0-9]', '', 'g') LIMIT 2`, [driver.mcName]) : [];
 const [created]: Chat[] = await q.query(`INSERT INTO claim_chats ("chatId", title, enabled, purpose, "driverName", "truckNumber", "autoEnabled", "leftAt", "mcId")
  VALUES ($1, $2, $3, $4, $5, $6, $3, CASE WHEN $7::boolean THEN now() ELSE NULL END, $8::uuid)
  ON CONFLICT ("chatId") DO UPDATE SET title = COALESCE(EXCLUDED.title, claim_chats.title) RETURNING id, enabled, purpose, "driverName", "truckNumber", "mcId", "lastQuestionAt", "pinMessageId", "pinFailedAt", (xmax = 0) AS inserted`,
  [chatId, title, !!driver, driver ? 'DRIVER' : null, driver?.driverName ?? null, driver?.truckNumber ?? null, left, mcs.length === 1 ? mcs[0].id : null]);
 const { inserted, ...row } = created as Chat & { inserted: boolean };
 // Section 65: the same group coming back under a new id is only marked as looking like the one the bot left; the claims manager decides.
 if (inserted && !left && title) await suggestEarlier(q, row.id, title);
 return { ...row, created: true };
}
/** Section 66: a group's learned language and what it was learned from, carried to the record that continues it (an upgrade, Continue it). */
const COPY_LANGUAGE = `language = o.language, "languageMarks" = o."languageMarks", "languageUserId" = o."languageUserId", "languageUserFrom" = o."languageUserFrom",
 "languageHadText" = o."languageHadText", "languageAt" = o."languageAt",`;
/** A title compared ignoring capitals and spaces. */
const SAME_TITLE = (column: string) => `lower(regexp_replace(btrim(${column}), '\\s+', ' ', 'g'))`;
/**
 * Section 65 (approved 2026-12-09; after review the claims manager confirms, the user's decision that day, since anyone can name a
 * group like a left one): a group the bot doesn't know is marked as looking like the one group the bot left in the last 90 days
 * with the same name (ignoring capitals and spaces), when no group the bot is in has that name and nothing continues it yet. It
 * starts as a new group; nothing moves until Continue it (continueEarlier). No match, or more than one, and nothing is suggested.
 */
async function suggestEarlier(q: Q, newId: string, title: string) {
 const earlier: { id: string }[] = await q.query(`SELECT o.id FROM claim_chats o WHERE o.id <> $1 AND o."leftAt" IS NOT NULL AND o."leftAt" > now() - interval '90 days'
  AND ${SAME_TITLE('o.title')} = ${SAME_TITLE('$2::varchar')} AND NOT EXISTS(SELECT 1 FROM claim_chats c WHERE c."continuesFromId" = o.id)
  -- Not the old record of a group Telegram upgraded (turned off, its reports moved to the new id): nothing to continue there.
  AND (o.enabled OR EXISTS(SELECT 1 FROM claim_reports r WHERE r."chatId" = o.id))
  AND NOT EXISTS(SELECT 1 FROM claim_chats c WHERE c.id <> $1 AND c."leftAt" IS NULL AND ${SAME_TITLE('c.title')} = ${SAME_TITLE('$2::varchar')}) LIMIT 2`, [newId, title]);
 if (earlier.length === 1) await q.query(`UPDATE claim_chats SET "looksLikeId" = $2 WHERE id = $1`, [newId, earlier[0].id]);
}
/**
 * Continue it: the new group takes over the earlier one's driver, truck, MC, Safety link and whether it's on for claims, and its
 * reports move here (the bot's messages in the old chat forgotten). The caller has locked both rows and checked the suggestion.
 */
export async function continueEarlier(q: Q, newId: string, earlierId: string): Promise<{ id: string; version: number; enabled: boolean }> {
 const [row]: { id: string; version: number; enabled: boolean }[] = await q.query(`UPDATE claim_chats n SET enabled = o.enabled, purpose = o.purpose, "driverName" = o."driverName", "driverId" = o."driverId", "truckNumber" = o."truckNumber",
  "mcId" = o."mcId", "autoEnabled" = o."autoEnabled", "confirmedAt" = o."confirmedAt", "confirmedBy" = o."confirmedBy", "continuesFromId" = o.id, "continuedAt" = now(), "looksLikeId" = NULL,
  version = n.version + 1, "updatedAt" = now() FROM claim_chats o WHERE n.id = $1 AND o.id = $2 RETURNING n.id, n.version, n.enabled`, [newId, earlierId]).then(result => result[0]);
 // The earlier group's language comes along only when it learned one and this group learned none (never an empty language over a learned one).
 await q.query(`UPDATE claim_chats n SET ${COPY_LANGUAGE} "updatedAt" = now() FROM claim_chats o WHERE n.id = $1 AND o.id = $2 AND o.language IS NOT NULL AND n.language IS NULL`, [newId, earlierId]);
 // The bot's messages in the old chat mean nothing in the new one: forgotten (versions bumped, questions closed) as on an upgrade.
 await forgetMessages(q, earlierId);
 await q.query(`UPDATE claim_reports SET "chatId" = $1, "movedFromChatId" = $2, version = version + 1 WHERE "chatId" = $2`, [newId, earlierId]);
 // The earlier record is turned off, so adding the bot back to that group never makes a second live group for the same driver;
 // Not the same group? turns it on again as it was (the new group copied its setting).
 await q.query(`UPDATE claim_chats SET enabled = false, version = version + 1, "updatedAt" = now() WHERE id = $1`, [earlierId]);
 return row;
}
/**
 * The bot added to a group (or removed): recorded. A group on for claims gets the pinned how-to when the bot joins (section 53);
 * removing the bot forgets the one it posted, so the page doesn't say Pinned and adding it back posts it again.
 */
export async function chatMembership(q: Q, chat: TelegramMessage['chat'], left: boolean, admin = false): Promise<BotWork[]> {
 const remembered = await rememberChat(q, chat, left);
 if (left) { await q.query(`UPDATE claim_chats SET "pinMessageId" = NULL, "pinState" = NULL, "pinFailedAt" = NULL WHERE id = $1 AND "pinMessageId" > 0`, [remembered.id]); return []; }
 if (!remembered.enabled) return [];
 if (!(Number(remembered.pinMessageId ?? 0) > 0)) return [{ kind: 'pin', chatId: remembered.id }];
 // Made an admin after posting the how-to it couldn't pin: pins it now, as the line it added asked (while pinning is on).
 const [posted]: { pinState: string | null }[] = admin && (await readSettings(q)).pinOn ? await q.query(`SELECT "pinState" FROM claim_chats WHERE id = $1`, [remembered.id]) : [];
 return posted?.pinState === 'POSTED' ? [{ kind: 'pin', chatId: remembered.id, again: true }] : [];
}

/** Telegram upgraded a group and gave it a new id: its record moves to the new id, or joins the record the new id already has. */
async function moveChat(q: Q, from: string, to: string): Promise<BotWork[]> {
 const [old]: { id: string; leftAt: string | null; confirmedAt: Date | null }[] = await q.query(`SELECT id, "leftAt", "confirmedAt" FROM claim_chats WHERE "chatId" = $1 FOR UPDATE`, [from]);
 // Telegram sends the upgrade twice (in the old group and the new one): an old record already marked left was moved by the
 // first, and copying it again would turn the group off.
 if (!old || old.leftAt) return [];
 const [taken]: { id: string; confirmedAt: Date | null }[] = await q.query(`SELECT id, "confirmedAt" FROM claim_chats WHERE "chatId" = $1 FOR UPDATE`, [to]);
 if (!taken) { await q.query(`UPDATE claim_chats SET "chatId" = $2, "updatedAt" = now() WHERE id = $1`, [old.id, to]); await forgetMessages(q, old.id); return []; }
 // The new id already has a record (a message there arrived first, or the manager set it up meanwhile): it keeps whichever
 // settings were confirmed most recently, takes every report, and the old record is marked left. Nothing is deleted.
 // Only the old group's bot messages mean nothing now: the new group's own (a report sent there first) still work.
 await forgetMessages(q, old.id);
 const newerThere = !!taken.confirmedAt && (!old.confirmedAt || new Date(taken.confirmedAt) > new Date(old.confirmedAt));
 if (!newerThere) await q.query(`UPDATE claim_chats n SET enabled = o.enabled, purpose = o.purpose, "driverName" = o."driverName", "truckNumber" = o."truckNumber", "mcId" = o."mcId", "driverId" = o."driverId",
  "autoEnabled" = o."autoEnabled", "confirmedAt" = o."confirmedAt", "confirmedBy" = o."confirmedBy", version = n.version + 1, "updatedAt" = now() FROM claim_chats o WHERE n.id = $1 AND o.id = $2`, [taken.id, old.id]);
 // The learned language goes with the group (section 66): when the old record's settings win, only if it learned one (never its empty
 // language over one the new group learned); when the new record's win, only if it learned none itself.
 await q.query(`UPDATE claim_chats n SET ${COPY_LANGUAGE} "updatedAt" = now() FROM claim_chats o WHERE n.id = $1 AND o.id = $2 AND o.language IS NOT NULL${newerThere ? ' AND n.language IS NULL' : ''}`, [taken.id, old.id]);
 // Its reports and questions go with it, so #R-0031 and the rest of an album still find them in the group's new id.
 await q.query(`UPDATE claim_reports SET "chatId" = $1, version = version + 1 WHERE "chatId" = $2`, [taken.id, old.id]);
 await q.query(`UPDATE claim_questions SET "chatId" = $1 WHERE "chatId" = $2`, [taken.id, old.id]);
 await q.query(`UPDATE claim_chats SET "leftAt" = now(), enabled = false, version = version + 1, "updatedAt" = now() WHERE id = $1`, [old.id]);
 // Section 66: the language copied in changes the words of a how-to the new group already has (rewordPins finds none if there is none).
 const [copied]: { language: string | null }[] = await q.query(`SELECT language FROM claim_chats WHERE id = $1`, [taken.id]);
 return copied?.language ? [{ kind: 'pinWords', chatId: taken.id }] : [];
}
/**
 * After an upgrade the bot's messages belong to the old group, so their numbers mean nothing in the new one (section 53): reports
 * keep everything but the bot's message (replies to it can't be told apart, and nothing is edited), open questions close without
 * a word and forget what they held, and the how-to is posted again in the new group.
 */
export async function forgetMessages(q: Q, chatId: string, movedFrom?: string) {
 // With movedFrom (section 65, Not the same group?), only the reports that came from that earlier group, which go back to it.
 const only = movedFrom ? ` AND "movedFromChatId" = $2` : '', args = movedFrom ? [chatId, movedFrom] : [chatId];
 await q.query(`UPDATE claim_reports SET version = version + 1, "botMessageId" = 0, "botReplyTo" = NULL, "botSendFailedAt" = NULL, "botRetryAt" = NULL, "kindClosedAt" = COALESCE("kindClosedAt", now()) WHERE "chatId" = $1 AND "botMessageId" IS DISTINCT FROM 0 AND NOT (possible AND "botMessageId" IS NULL)${only}`, args);
 // A possible claim waiting for Claude (section 61) forgets the old group's message too, so its question is never sent there.
 await q.query(`UPDATE claim_reports SET version = version + 1, "botReplyTo" = NULL, "botThreadId" = NULL WHERE "chatId" = $1 AND possible AND "botReplyTo" IS NOT NULL${only}`, args);
 await q.query(`UPDATE claim_questions SET answer = COALESCE(answer, 'EXPIRED'), "answeredAt" = COALESCE("answeredAt", now()), held = NULL, "botMessageId" = NULL WHERE "chatId" = $1${movedFrom ? ` AND "reportId" IN (SELECT id FROM claim_reports WHERE "chatId" = $1 AND "movedFromChatId" = $2)` : ''}`, args);
 if (movedFrom) return;
 await q.query(`UPDATE claim_chats SET "pinMessageId" = NULL, "pinState" = NULL, "pinFailedAt" = NULL WHERE id = $1`, [chatId]);
}

/** Whether the helper changes how the bot answers: with every switch off it answers in section 50's words. */
const helper = (settings: ClaimSettings) => settings.askKind || settings.showStatus;
async function counts(q: Q, reportId: string) {
 const [row]: { messages: number; files: number }[] = await q.query(`SELECT (SELECT count(*)::int FROM claim_report_messages WHERE "reportId" = $1) AS messages, (SELECT count(*)::int FROM claim_report_photos WHERE "reportId" = $1) AS files`, [reportId]);
 return row;
}
/**
 * Section 50's words for an addition; with the helper's status line on, a 👍 instead, and the count on the report's message goes
 * up. Only a message the report already has is changed: a report from before section 53 gets no new message (and no question).
 */
async function added(q: Q, settings: ClaimSettings, reportId: string, number: number, messageId: number | undefined): Promise<BotWork[]> {
 const { messages, files } = await counts(q, reportId);
 const fallback = `Added to ${reportNumber(number)} (${messages} ${messages === 1 ? 'message' : 'messages'}, ${files} ${files === 1 ? 'file' : 'files'}).`;
 if (!(settings.showStatus && messageId)) return [{ kind: 'reply', text: fallback }];
 // With no live report message to update, a 👍 that fails for any reason falls back to the words, so the sender always hears back.
 const [{ live }]: { live: boolean }[] = await q.query(`SELECT COALESCE("botMessageId", 0) > 0 AS live FROM claim_reports WHERE id = $1`, [reportId]);
 return [{ kind: 'react', messageId, fallback, ...(live ? {} : { noReportMessage: true }) }, { kind: 'report', reportId, editOnly: true }];
}

/** One group message: keep it as a report, add it to one, ask about it, or drop it. Runs inside the poller's transaction for that update. */
/** claude: whether the Claude API key is set (section 61); the administrator's switch and the month's limit are read here. */
export async function claimIntake(em: Q, message: TelegramMessage, botUsername: string | null = null, claude = false): Promise<IntakeResult> {
 // Section 66: every message from the group's driver counts toward its language first (only a letter is kept; the message itself
 // isn't), so a report this message starts is written in it. Not for Telegram's upgrade messages, which move the group.
 const remembered = message.migrate_to_chat_id || message.migrate_from_chat_id ? null : await rememberChat(em, message.chat);
 // Locked (FOR UPDATE) while its count is worked out, so a driver change saved at the same moment is never overwritten.
 const languageWork = remembered ? await learnLanguage(em, remembered.id, message, !!readCommand((message.text ?? message.caption ?? '').trim(), botUsername)) : [];
 const found = await intake(em, message, botUsername, claude, remembered);
 const result = languageWork.length ? { ...found, work: [...languageWork, ...found.work] } : found;
 const replies: BotWork[] = [];
 for (const sent of [message, message.reply_to_message]) {
  const video = sent ? videoOf(sent) : null;
  if (!sent || !video || !tooLarge(sent) || !sent.message_id || replies.some(work => work.kind === 'reply' && work.replyTo === sent.message_id)) continue;
  const [joined]: { id: string }[] = await em.query(`SELECT p.id FROM claim_report_photos p JOIN claim_reports r ON r.id = p."reportId" JOIN claim_chats g ON g.id = r."chatId"
   JOIN claim_report_messages m ON m.id = p."messageId" WHERE g."chatId" = $1 AND m."telegramMessageId" = $2 AND p."fileUniqueId" = $3 AND p."notKept" = 'TOO_LARGE' AND NOT r.possible
   AND p."createdAt" = now() LIMIT 1`, [String(message.chat.id), sent.message_id, video.file.file_unique_id]);
  if (joined) replies.push({ kind: 'reply', text: TOO_LARGE_WORDS(video.file.file_size ?? 0), replyTo: sent.message_id });
 }
 return replies.length ? { ...result, work: [...result.work, ...replies] } : result;
}
async function intake(em: Q, message: TelegramMessage, botUsername: string | null, claude: boolean, remembered: Chat | null): Promise<IntakeResult> {
 const none: IntakeResult = { work: [], alertReportId: null };
 const reply = (text: string, replyTo?: number): IntakeResult => ({ work: [{ kind: 'reply', text, replyTo }], alertReportId: null });
 if (message.migrate_to_chat_id) return { work: await moveChat(em, String(message.chat.id), String(message.migrate_to_chat_id)), alertReportId: null };
 if (message.migrate_from_chat_id) return { work: await moveChat(em, String(message.migrate_from_chat_id), String(message.chat.id)), alertReportId: null };
 // In a group with topics Telegram marks every message in a topic as a reply to the topic's first message: that isn't a
 // reply anyone made, so only a reply to another message counts as replying /claim to it.
 const topicRoot = message.reply_to_message && message.is_topic_message
  && (!!message.reply_to_message.forum_topic_created || message.reply_to_message.message_id === message.message_thread_id);
 message = topicRoot ? { ...message, reply_to_message: undefined } : message;
 const text = (message.text ?? message.caption ?? '').trim();
 const command = readCommand(text, botUsername), tagged = hashtagClaim(text), reference = command?.report ?? hashtagReport(text);
 const chat = remembered ?? await rememberChat(em, message.chat); // Recorded once per message, by claimIntake.
 const settings = await readSettings(em);
 // The pinned how-to reaches a group turned on that has none yet, whenever anything is said there: one turned on by itself, by the
 // claims manager, before this version, or before pinning was turned on. ClaimBot posts it once (a send under way is reserved).
 // One that couldn't be posted (the bot isn't allowed to post there) waits PIN_RETRY_HOURS before the next try, not every message.
 const pinWork: BotWork[] = chat.enabled && settings.pinOn && !(Number(chat.pinMessageId ?? 0) > 0)
  && !(chat.pinFailedAt && Date.now() - new Date(chat.pinFailedAt).getTime() < PIN_RETRY_HOURS * 3_600_000) ? [{ kind: 'pin', chatId: chat.id }] : [];
 const withPin = (result: IntakeResult): IntakeResult => pinWork.length ? { ...result, work: [...pinWork, ...result.work] } : result;
 // A photo of an album whose first message started or joined a report follows it (before anything else, so an album sent as a
 // reply to the bot gets one answer, not one per photo).
 const albumRow = !command && !tagged && reference === null && message.media_group_id
  ? (await em.query(`SELECT m."reportId", m.via FROM claim_report_messages m JOIN claim_reports r ON r.id = m."reportId" WHERE m."mediaGroupId" = $1 AND r."chatId" = $2 AND r.status = 'WAITING' ORDER BY m."sentAt", m."telegramMessageId" LIMIT 1`,
   [message.media_group_id, chat.id]) as { reportId: string; via: 'BOT_REPLY' | 'BUTTON' | null }[])[0] ?? null : null;
 const album = albumRow?.reportId ?? null;
 // A reply to the bot's own report message adds to that report (section 53): no number to remember.
 const toBotMessage = !album && !command && !tagged && reference === null && chat.enabled && message.reply_to_message?.from?.is_bot && !!botUsername && message.reply_to_message.from.username?.toLowerCase() === botUsername.toLowerCase();
 const toBot = toBotMessage ? await repliedReport(em, chat.id, message.reply_to_message?.message_id ?? 0) : null;
 if (toBot) {
  // An album sent to a closed report is answered once: its items arrive as separate updates, and the bot sends one answer per album.
  if (toBot.status !== 'WAITING') return { work: [{ kind: 'reply', replyTo: message.message_id, once: message.media_group_id ? `album:${chat.id}:${message.media_group_id}` : undefined,
   text: ['CLAIMED', 'ADDED'].includes(toBot.status) ? `${reportNumber(toBot.number)} is already with the claims team. Reply /claim to this message to send it as a new report.`
    : `${reportNumber(toBot.number)} isn’t open any more. Reply /claim to this message to start a new report.` }], alertReportId: null };
  await addMessage(em, toBot.id, message, 'BOT_REPLY');
  return { work: await added(em, settings, toBot.id, toBot.number, message.message_id), alertReportId: null };
 }
 const found = !command && !tagged && reference === null && !album && chat.enabled && settings.keywordsOn ? keywordMatch(text, settings.keywords) : null;
 const keyword = found?.keyword ?? null;
 if (!command && !tagged && reference === null && !album && !keyword) {
  // Photos sent soon after a report by someone who started or added to it: asked about, held until someone answers (section 53).
  if (chat.enabled && settings.askFollowUp && hasFile(message)) { const asked = await followUp(em, chat, message); if (asked) return withPin({ work: [asked], alertReportId: null }); }
  return withPin(none); // Dropped: nothing about it is kept.
 }
 if (!chat.enabled) return command || tagged ? reply('This group isn’t set up for claim reports, so nothing was saved. Ask your dispatcher to send it from your truck group.') : none;
 if (album) {
  // The rest of an album sent as a reply to the bot counts as added that way too, like its first item.
  await addMessage(em, album, message, albumRow?.via === 'BOT_REPLY' ? 'BOT_REPLY' : null);
  // A question about the album's first photo now counts this one too.
  const [question]: { id: string }[] = await em.query(`SELECT id FROM claim_questions WHERE "chatId" = $1 AND kind = 'KEYWORD' AND "reportId" = $2 AND answer IS NULL`, [chat.id, album]);
  return withPin({ work: [...(question ? [{ kind: 'question' as const, questionId: question.id }] : []), ...(settings.showStatus ? [{ kind: 'report' as const, reportId: album, editOnly: true }] : [])], alertReportId: null });
 }
 // /claim R-0031 in a reply, or #R-0031: adds to an open report.
 if (reference !== null && (!command || message.reply_to_message || command.rest || hasFile(message))) {
  // Only a report from this group: numbers go up in order, so another group's report must never take these messages.
  const [report]: { id: string; status: string }[] = await em.query(`SELECT id, status FROM claim_reports WHERE number = $1 AND "chatId" = $2 AND NOT possible FOR UPDATE`, [reference, chat.id]);
  if (!report || report.status !== 'WAITING') return reply(`${reportNumber(reference)} isn’t open any more. Reply /claim to start a new report.`);
  const source = command && message.reply_to_message ? message.reply_to_message : command ? { ...message, text: command.rest, caption: undefined } : message;
  // Replied to a message a possible claim holds (a keyword message): that possible claim joins this report, as Add to does, so
  // the message never sits in two live reports; its open question closes as added here.
  const [held]: { id: string }[] = repliedMessage(message) ? await em.query(`SELECT r.id FROM claim_report_messages m JOIN claim_reports r ON r.id = m."reportId" WHERE r."chatId" = $1
   AND m."telegramMessageId" = $2 AND r.possible AND r.status = 'WAITING' AND r.id <> $3 LIMIT 1 FOR UPDATE OF r`, [chat.id, message.reply_to_message!.message_id ?? 0, report.id]) : [];
  const closed: BotWork[] = [];
  if (held) {
   const questions = await updatedRows<{ id: string }>(em, `UPDATE claim_questions SET answer = 'ADD', "answeredBy" = $2, "answeredAt" = now(), held = NULL, "addedTo" = $3 WHERE "reportId" = $1 AND kind = 'KEYWORD' AND answer IS NULL RETURNING id`,
    [held.id, senderName(message.from), report.id]);
   await mergePossible(em, held.id, report.id, null); // Moved by a reply, not a tap.
   closed.push(...questions.map(question => ({ kind: 'question' as const, questionId: question.id })));
  }
  // /claim R-… replied to a message that's in another live report keeps it there (only their own words join this one).
  if (!(held && command) && !(command && repliedMessage(message) && await onOtherReport(em, chat.id, message.reply_to_message!.message_id, report.id) !== null)) await addMessage(em, report.id, { ...source, chat: message.chat }, null, message.from?.id);
  // A replied message already in this report isn't added again (that would only move its version and who added it).
  if (!command && repliedMessage(message) && await onOtherReport(em, chat.id, message.reply_to_message!.message_id, report.id) === null
   && !(await em.query(`SELECT 1 FROM claim_report_messages WHERE "reportId" = $1 AND "telegramMessageId" = $2`, [report.id, message.reply_to_message!.message_id])).length) await addMessage(em, report.id, { ...message.reply_to_message!, chat: message.chat }, null, message.from?.id);
  if (command && message.reply_to_message) await addOwnPart(em, report.id, message, command.rest);
  return { work: [...closed, ...await added(em, settings, report.id, reference, message.message_id)], alertReportId: null };
 }
 // /claim R-0031 with nothing to add: how to add to that report, so nobody starts a second one.
 if (command && reference !== null) {
  const [open]: { status: string }[] = await em.query(`SELECT status FROM claim_reports WHERE number = $1 AND "chatId" = $2 AND NOT possible`, [reference, chat.id]);
  if (open?.status !== 'WAITING') return reply(`${reportNumber(reference)} isn’t open any more. Reply /claim to start a new report.`);
  return reply(`To add to ${reportNumber(reference)}, reply /claim ${reportNumber(reference)} to the message or photo, or send #${reportNumber(reference)} with what to add.`);
 }
 if ((command || tagged) && message.reply_to_message && repliedMessage(message)) {
  const [possible]: { id: string }[] = await em.query(`SELECT r.id FROM claim_report_messages m JOIN claim_reports r ON r.id = m."reportId" WHERE r."chatId" = $1 AND m."telegramMessageId" = $2
   AND r.possible AND r.status = 'WAITING' LIMIT 1 FOR UPDATE OF r`, [chat.id, message.reply_to_message.message_id ?? 0]);
  if (possible) {
   // Its open question (if the bot asked) becomes the report's message, as when someone taps New claim.
   const [question]: { id: string; botMessageId: string | null; threadId: string | null }[] = await em.query(`SELECT id, "botMessageId", "threadId" FROM claim_questions WHERE kind = 'KEYWORD' AND "reportId" = $1 AND answer IS NULL FOR UPDATE`, [possible.id]);
   const who = senderName(message.from);
   await em.query(`UPDATE claim_reports SET possible = false, how = $5, answer = 'NEW', "answeredBy" = $2, "answeredAt" = now(), "botMessageId" = COALESCE($3, "botMessageId"), "botThreadId" = COALESCE($4, "botThreadId"),
    version = version + 1 WHERE id = $1`, [possible.id, who, question && Number(question.botMessageId) > 0 ? question.botMessageId : null, question?.threadId ?? null, command ? 'REPLY' : 'HASHTAG']);
   await em.query(`UPDATE claim_report_messages SET "senderTelegramId" = $3 WHERE "reportId" = $1 AND "telegramMessageId" = $2`, [possible.id, message.reply_to_message.message_id ?? 0, message.from?.id ?? null]);
   if (question) await em.query(`UPDATE claim_questions SET answer = 'NEW', "answeredBy" = $2, "answeredAt" = now(), "addedTo" = $3 WHERE id = $1`, [question.id, who, possible.id]);
   if (command) await addOwnPart(em, possible.id, message, command.rest); else await addMessage(em, possible.id, message);
   return withPin({ work: [{ kind: 'report', reportId: possible.id, ...(helper(settings) ? { replyTo: message.message_id } : {}) }], alertReportId: possible.id });
  }
 }
 if (command && repliedMessage(message)) {
  const already = await onOtherReport(em, chat.id, message.reply_to_message!.message_id, null);
  if (already !== null) {
   // Only a waiting report takes more from a reply to its message; one already with the claims team takes nothing more here.
   const [{ status }]: { status: string }[] = await em.query(`SELECT status FROM claim_reports WHERE number = $1 AND "chatId" = $2`, [already, chat.id]);
   return reply(status === 'WAITING' ? `That message is already in ${reportNumber(already)}. To add to it, reply to the bot’s message for ${reportNumber(already)}.`
    : `That message is already in ${reportNumber(already)}, which is with the claims team. Send anything new with /claim and what happened.`, message.message_id);
  }
 }
 if (command) {
  const source = message.reply_to_message ? { ...message.reply_to_message, chat: message.chat } : { ...message, text: command.rest, caption: undefined };
  if (!message.reply_to_message && !command.rest && !hasFile(message)) return reply('Add what happened after /claim, send it with a photo, or reply /claim to the message with the details.');
  const report = await newReport(em, chat, source, message.reply_to_message ? 'REPLY' : 'COMMAND', false, message.from?.id);
  if (message.reply_to_message) await addOwnPart(em, report.id, message, command.rest);
  return withPin({ work: [{ kind: 'report', reportId: report.id, ...(helper(settings) ? { replyTo: message.message_id } : {}) }], alertReportId: report.id });
 }
 if (tagged) {
  const report = await newReport(em, chat, message, 'HASHTAG', false);
  // #claim as a reply to someone's photo or message keeps that one too.
  if (repliedMessage(message) && await onOtherReport(em, chat.id, message.reply_to_message!.message_id, report.id) === null) await addMessage(em, report.id, { ...message.reply_to_message!, chat: message.chat }, null, message.from?.id);
  return withPin({ work: [{ kind: 'report', reportId: report.id, ...(helper(settings) ? { replyTo: message.message_id } : {}) }], alertReportId: report.id });
 }
 // A keyword: kept as a possible claim. Section 50 says nothing in the group; section 53 asks once, at most every 10 minutes per group.
 const report = await newReport(em, chat, message, 'KEYWORD', true);
 const threadId = message.is_topic_message ? message.message_thread_id ?? null : null;
 // Which keyword found it, and the word as written (section 60), for the claims manager.
 await em.query(`UPDATE claim_reports SET "foundKeyword" = $2, "foundWord" = $3, "botReplyTo" = $4, "botThreadId" = $5 WHERE id = $1`,
  [report.id, found!.keyword.slice(0, 60), found!.word.slice(0, 60), message.message_id ?? null, threadId]);
 // Section 61: with Claude on and the month's limit not reached, Claude reads the masked text first; the question waits for its answer.
 if (claude) {
  const state = await claudeState(em);
  // Each message reserves its use of the month's limit here, in this transaction, so a read with many flagged messages can't pass it.
  if (state.on && text && await reserveClaude(em, state.monthlyLimit)) {
   await em.query(`UPDATE claim_reports SET "aiSentText" = $2, "aiAskedAt" = now() WHERE id = $1`, [report.id, await claudeContext(em, message, text)]);
   return withPin({ work: [{ kind: 'claude', reportId: report.id }], alertReportId: null });
  }
  if (state.on && text) await em.query(`UPDATE claim_reports SET "aiFallback" = 'LIMIT' WHERE id = $1`, [report.id]);
 }
 if (!settings.askKeyword || !message.message_id) return withPin(none);
 const questionId = await askKeyword(em, chat.id, report.id, message.message_id, threadId, message.media_group_id ?? null);
 return withPin({ work: questionId ? [{ kind: 'question', questionId }] : [], alertReportId: null });
}

/** Section 70: the line that starts the message itself in what Claude reads, after its context. */
export const CLAUDE_MESSAGE_LINE = 'Message:\n';
/** Try a message (section 60): the same frame the bot sends, with neutral context, so a try answers as the bot would. */
export const TRY_FRAME = `Sent by: the driver, or someone the bot doesn’t know\nForwarded: no\nIt replies to: (nothing)\n${CLAUDE_MESSAGE_LINE}`;
/**
 * Section 70 (approved 2026-12-09): what Claude reads about a flagged message, all masked: who sent it by role only (staff, a dispatcher
 * the bot recognises, or the driver or someone it doesn't know; never a name), whether it was forwarded, the one message it replies to,
 * and the message. Never the rest of the chat. What Claude read shows exactly this.
 */
export async function claudeContext(q: Q, message: TelegramMessage, text: string, unknown = 'the driver, or someone the bot doesn’t know'): Promise<string> {
 const from = message.from;
 const [staff] = from?.id ? await q.query(`SELECT 1 FROM staff_telegram_links WHERE "chatId" = $1`, [String(from.id)]) : [];
 // Section 74 reads staff groups, where an unknown sender isn't a driver (its own wording, unknown).
 const role = staff ? 'staff' : (await senderMember(q, from?.username)) ? 'a dispatcher, support or updater' : unknown;
 const forwarded = !!(message.forward_origin || message.forward_date || message.forward_from || message.forward_from_chat);
 // The message replied to is one line (so "Message:" only ever starts the message itself) and at most 1,000 characters.
 const replied = repliedMessage(message) ? (message.reply_to_message?.text ?? message.reply_to_message?.caption ?? '').trim() : '';
 const head = `Sent by: ${role}\nForwarded: ${forwarded ? 'yes' : 'no'}\nIt replies to: ${replied ? maskText(replied).replace(/\s+/g, ' ').slice(0, 1000) : '(nothing)'}\n${CLAUDE_MESSAGE_LINE}`;
 // Only the message is cut to fit 4,000 characters, never the context.
 return `${head}${maskText(text).slice(0, 4000 - head.length)}`;
}
/**
 * Asks "Is this a claim?" about a possible claim, at most once every QUESTION_GAP_MINUTES per group; the question's id, or null
 * when the group was asked too recently. The keyword branch calls it at once; with Claude on, the Claude worker calls it after
 * Claude's answer (section 61), so the chat row is locked first and read again.
 */
export async function askKeyword(em: Q, chatId: string, reportId: string, replyTo: number, threadId: number | string | null, mediaGroupId: string | null): Promise<string | null> {
 const [chat]: { lastQuestionAt: Date | null }[] = await em.query(`SELECT "lastQuestionAt" FROM claim_chats WHERE id = $1 FOR UPDATE`, [chatId]);
 if (!chat || (chat.lastQuestionAt && Date.now() - new Date(chat.lastQuestionAt).getTime() < QUESTION_GAP_MINUTES * 60_000)) return null;
 const choices: { id: string }[] = await em.query(`SELECT id FROM claim_reports WHERE "chatId" = $1 AND status = 'WAITING' AND NOT possible AND id <> $2 ORDER BY "createdAt" DESC LIMIT ${ADD_CHOICES}`, [chatId, reportId]);
 const [question]: { id: string }[] = await em.query(`INSERT INTO claim_questions (kind, "chatId", "reportId", "threadId", "replyTo", choices, "mediaGroupId", "expiresAt", language)
  VALUES ('KEYWORD', $1, $2, $3, $4, $5::uuid[], $6, now() + interval '${QUESTION_HOURS} hours', (SELECT language FROM claim_reports WHERE id = $2)) RETURNING id`,
  [chatId, reportId, threadId, replyTo, choices.map(row => row.id), mediaGroupId]);
 await em.query(`UPDATE claim_chats SET "lastQuestionAt" = now() WHERE id = $1`, [chatId]);
 return question.id;
}

/**
 * The live report of this group a message is already on, if any: open, or taken into a claim (a photo belongs to one report, so
 * one claim). One on a report marked not a claim is free to be reported again.
 */
async function onOtherReport(q: Q, chatId: string, messageId: number | undefined, reportId: string | null): Promise<number | null> {
 const [found]: { number: number }[] = await q.query(`SELECT r.number FROM claim_report_messages m JOIN claim_reports r ON r.id = m."reportId" WHERE r."chatId" = $1 AND m."telegramMessageId" = $2
  AND r.id IS DISTINCT FROM $3::uuid AND r.status IN ('WAITING','CLAIMED','ADDED') AND NOT r.possible LIMIT 1`, [chatId, messageId ?? 0, reportId]);
 return found?.number ?? null;
}
/** A real reply to someone's message (not a topic's first message, which Telegram puts on every message in a topic, nor the bot's). */
const repliedMessage = (message: TelegramMessage) => !!message.reply_to_message && !message.reply_to_message.from?.is_bot;
/** The most files one follow-up question holds; more from the same person are dropped like other messages. */
const MAX_HELD = 20;
/**
 * The report a reply to the bot is about: its own report message, or (since the staging test, Dec 7, 2026) one of its other
 * messages about a report the group knows: a question about photos sent soon after, or a keyword question answered Add to.
 * A possible claim's number is never shown, so a reply to a keyword question about one is left alone.
 */
async function repliedReport(q: Q, chatId: string, messageId: number) {
 const [own]: { id: string; number: number; status: string }[] = await q.query(`SELECT id, number, status FROM claim_reports WHERE "chatId" = $1 AND "botMessageId" = $2 FOR UPDATE`, [chatId, messageId]);
 if (own) return own;
 const [asked]: { id: string; number: number; status: string }[] = await q.query(`SELECT r.id, r.number, r.status FROM claim_questions x JOIN claim_reports r ON r.id = COALESCE(x."addedTo", x."reportId")
  WHERE x."chatId" = $1 AND x."botMessageId" = $2 AND (x.kind = 'FOLLOW_UP' OR x.answer = 'ADD') AND NOT r.possible LIMIT 1 FOR UPDATE OF r`, [chatId, messageId]);
 return asked ?? null;
}
/** A held photo or PDF: only what's needed to add it later (Telegram can't send a message again), never the file itself. */
type Held = Pick<TelegramMessage, 'message_id' | 'date' | 'caption' | 'media_group_id' | 'photo' | 'document' | 'video' | 'video_note'> & { from?: TelegramMessage['from'] };
async function followUp(q: Q, chat: Chat, message: TelegramMessage): Promise<BotWork | null> {
 const fromId = message.from?.id;
 if (!fromId || !message.message_id || message.from?.is_bot) return null;
 const photo = message.photo?.length ? [message.photo[message.photo.length - 1]] : undefined;
 const held: Held = { message_id: message.message_id, date: message.date, caption: message.caption?.slice(0, 1024), media_group_id: message.media_group_id, photo, document: pdfOf(message) ?? (message.document && videoOf(message) ? message.document : undefined),
  video: message.video, video_note: message.video_note,
  from: { id: fromId, first_name: message.from?.first_name, last_name: message.from?.last_name, username: message.from?.username } };
 // The rest of an album, and more photos from the same person while their question is open, join that question.
 const [open]: { id: string; count: number }[] = await q.query(`SELECT id, jsonb_array_length(held) AS count FROM claim_questions WHERE "chatId" = $1 AND kind = 'FOLLOW_UP'
  AND answer IS NULL AND held IS NOT NULL AND "expiresAt" > now() AND ("mediaGroupId" = $2 OR "senderTelegramId" = $3) ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE`, [chat.id, message.media_group_id ?? null, fromId]);
 if (open) {
  // Full (MAX_HELD files): this one is dropped like any other message, and no second question starts.
  if (open.count >= MAX_HELD) return null;
  await q.query(`UPDATE claim_questions SET held = held || $2::jsonb WHERE id = $1`, [open.id, JSON.stringify([held])]);
  return { kind: 'question', questionId: open.id };
 }
 // Never a possible claim (nobody was told its number, and its keyword question asks about it already).
 const [report]: { id: string }[] = await q.query(`SELECT r.id FROM claim_reports r WHERE r."chatId" = $1 AND r.status = 'WAITING' AND NOT r.possible AND EXISTS(SELECT 1 FROM claim_report_messages m
  WHERE m."reportId" = r.id AND m."senderTelegramId" = $2 AND m."createdAt" > now() - interval '${FOLLOW_UP_MINUTES} minutes') ORDER BY r."lastMessageAt" DESC LIMIT 1`, [chat.id, fromId]);
 if (!report) return null;
 const [question]: { id: string }[] = await q.query(`INSERT INTO claim_questions (kind, "chatId", "reportId", "threadId", "replyTo", "senderTelegramId", "mediaGroupId", held, "expiresAt", language)
  VALUES ('FOLLOW_UP', $1, $2, $3, $4, $5, $6, $7::jsonb, now() + interval '${QUESTION_HOURS} hours', (SELECT language FROM claim_reports WHERE id = $2)) RETURNING id`,
  [chat.id, report.id, message.is_topic_message ? message.message_thread_id ?? null : null, message.message_id, fromId, message.media_group_id ?? null, JSON.stringify([held])]);
 return { kind: 'question', questionId: question.id };
}

/** A tap on one of the bot's buttons (section 53), inside the poller's transaction: what to tell whoever tapped, and the work to do. */
export interface TapResult extends IntakeResult { answer: string | null; /** Section 56: Safety's Accident alerts to send once the poll's save commits. */ accidentAlerts?: string[] }
const KIND_CODES: Record<string, ReportKind> = { C: 'CARGO', A: 'AUTO_LIABILITY', T: 'OWN_EQUIPMENT', O: 'OTHER' };
export const kindCode = (kind: ReportKind) => Object.entries(KIND_CODES).find(([, value]) => value === kind)![0];
export async function claimTap(em: Q, tap: CallbackQuery): Promise<TapResult> {
 const result = (answer: string | null, work: BotWork[] = [], alertReportId: string | null = null): TapResult => ({ answer, work, alertReportId });
 const chatId = tap.message ? String(tap.message.chat.id) : null, messageId = tap.message?.message_id ?? null, who = senderName(tap.from);
 if (!chatId || !messageId) return result(null);
 const kind = /^k:([0-9a-f-]{36}):([CATO])$/.exec(tap.data ?? '');
 if (kind) {
  const [report]: { id: string; kind: string | null; kindClosedAt: Date | null; status: string; language: ReportLang | null }[] = await em.query(`SELECT r.id, r.kind, r."kindClosedAt", r.status, r.language FROM claim_reports r JOIN claim_chats g ON g.id = r."chatId"
   WHERE r.id = $1 AND g."chatId" = $2 AND r."botMessageId" = $3 FOR UPDATE OF r`, [kind[1], chatId, messageId]);
  if (!report) return result('This question has closed.');
  if (report.kind) return result('Someone already answered.');
  // Closed after 24 hours, or the claims team handled the report (a button that didn't come off): nothing changes.
  if (report.kindClosedAt || report.status !== 'WAITING') return result('This question has closed.');
  const chosen = KIND_CODES[kind[2]], settings = await readSettings(em);
  await em.query(`UPDATE claim_reports SET kind = $2, "kindBy" = $3, "firstStepsShown" = $4, version = version + 1 WHERE id = $1`,
   [report.id, chosen, who, chosen === 'AUTO_LIABILITY' && hasAccidentSteps(settings, report.language)]);
  // Section 56: Safety's one Accident alert, in the poll's transaction; the outbox sweepers send it.
  const accidentAlerts = chosen === 'AUTO_LIABILITY' ? await alertAccident(em, { reportId: report.id }, true) : [];
  return { ...result(null, [{ kind: 'report', reportId: report.id }]), accidentAlerts };
 }
 const asked = /^q:([0-9a-f-]{36}):(n|x|a(\d))$/.exec(tap.data ?? '');
 if (!asked) return result(null);
 const [question]: { id: string; kind: 'KEYWORD' | 'FOLLOW_UP'; reportId: string | null; choices: string[]; held: Held[] | null; answer: string | null; expired: boolean; chatId: string; threadId: string | null; botMessageId: string | null }[]
  = await em.query(`SELECT q.id, q.kind, q."reportId", q.choices, q.held, q.answer, q."expiresAt" < now() AS expired, q."chatId", q."threadId", q."botMessageId" FROM claim_questions q JOIN claim_chats g ON g.id = q."chatId"
   WHERE q.id = $1 AND g."chatId" = $2 AND q."botMessageId" = $3 FOR UPDATE OF q`, [asked[1], chatId, messageId]);
 if (!question) return result('This question has closed.');
 if (question.answer) return result(question.answer === 'EXPIRED' ? 'This question has closed.' : 'Someone already answered.');
 if (question.expired) return result('This question has closed.');
 const close = (answer: string, addedTo: string | null = null) => em.query(`UPDATE claim_questions SET answer = $2, "answeredBy" = $3, "answeredAt" = now(), held = NULL, "addedTo" = $4 WHERE id = $1`, [question.id, answer, who, addedTo]);
 const again: BotWork = { kind: 'question', questionId: question.id };
 if (question.kind === 'FOLLOW_UP') {
  if (asked[2] !== 'a0' || !question.reportId) { await close('NO'); return result(null, [again]); }
  const [target]: { id: string; number: number; status: string }[] = await em.query(`SELECT id, number, status FROM claim_reports WHERE id = $1 FOR UPDATE`, [question.reportId]);
  if (!target || target.status !== 'WAITING') { await close('NO'); return result(`${target ? reportNumber(target.number) : 'That report'} isn’t open any more.`, [again]); }
  for (const held of question.held ?? []) await addMessage(em, target.id, { ...held, chat: { id: Number(chatId), type: 'supergroup' } }, 'BUTTON');
  await close('ADD', target.id);
  // A video in it too large to keep is noted on the report, and answered in the group as when sent to it.
  const large: BotWork[] = (question.held ?? []).filter(held => tooLarge(held) && held.message_id).map(held => ({ kind: 'reply', text: TOO_LARGE_WORDS(videoOf(held)?.file.file_size ?? 0), replyTo: held.message_id }));
  if (large.length) return result(null, [again, { kind: 'report', reportId: target.id, editOnly: true }, ...large]);
  return result(null, [again, { kind: 'report', reportId: target.id, editOnly: true }]);
 }
 // A keyword question: its possible claim becomes a report, joins an open one, or isn't a claim.
 const [possible]: { id: string; status: string; possible: boolean }[] = question.reportId ? await em.query(`SELECT id, status, possible FROM claim_reports WHERE id = $1 FOR UPDATE`, [question.reportId]) : [];
 if (!possible || possible.status !== 'WAITING' || !possible.possible) { await close('HANDLED'); return result('The claims team already looked at this.', [again]); }
 if (asked[2] === 'n') {
  await em.query(`UPDATE claim_reports SET possible = false, answer = 'NEW', "answeredBy" = $2, "answeredAt" = now(), "botMessageId" = $3, "botThreadId" = $4, version = version + 1 WHERE id = $1`,
   [possible.id, who, question.botMessageId, question.threadId]);
  await close('NEW', possible.id);
  return result(null, [{ kind: 'report', reportId: possible.id }], possible.id);
 }
 if (asked[2] === 'x') {
  await em.query(`UPDATE claim_reports SET status = 'NOT_A_CLAIM', reason = 'Said in the group: not a claim.', answer = 'NOT_A_CLAIM', "answeredBy" = $2, "answeredAt" = now(), "decidedAt" = now(), version = version + 1 WHERE id = $1`, [possible.id, who]);
  await close('NOT_A_CLAIM');
  return result(null, [again]);
 }
 const targetId = question.choices[Number(asked[3])];
 const [target]: { id: string; number: number; status: string; chatId: string }[] = targetId ? await em.query(`SELECT id, number, status, "chatId" FROM claim_reports WHERE id = $1 FOR UPDATE`, [targetId]) : [];
 if (!target || target.status !== 'WAITING' || target.chatId !== question.chatId) return result(`${target ? reportNumber(target.number) : 'That report'} isn’t open any more.`, [again]);
 await mergePossible(em, possible.id, target.id);
 await close('ADD', target.id);
 await em.query(`UPDATE claim_reports SET "lastMessageAt" = now(), version = version + 1 WHERE id = $1`, [target.id]);
 return result(null, [again, { kind: 'report', reportId: target.id, editOnly: true }]);
}

/** A possible claim's messages and files join a report, and the possible claim goes (nobody was told its number): one message, one live report. */
async function mergePossible(em: Q, possibleId: string, targetId: string, via: 'BUTTON' | null = 'BUTTON') {
 // Section 64: its result (a claim: it joined a report) is kept before it goes, so the keyword and Claude numbers still count it.
 await em.query(`INSERT INTO claim_keyword_merges ("foundAt", keyword, "aiVerdict", "aiFallback") SELECT "createdAt", "foundKeyword", "aiVerdict", "aiFallback"
  FROM claim_reports WHERE id = $1 AND "foundKeyword" IS NOT NULL`, [possibleId]);
 // Section 66: Claude already read the possible claim's text (its summary): its messages aren't sent again to be translated in the report.
 await em.query(`UPDATE claim_report_messages m SET "englishAskedAt" = now(), "englishFallback" = 'SUMMARY' FROM claim_reports r
  WHERE r.id = $1 AND m."reportId" = r.id AND r."aiSentText" IS NOT NULL AND m."englishAskedAt" IS NULL`, [possibleId]);
 // The possible claim's messages and files join the report; the possible claim itself goes (nobody was told its number).
 await em.query(`DELETE FROM claim_report_photos p WHERE p."reportId" = $1 AND EXISTS(SELECT 1 FROM claim_report_photos t WHERE t."reportId" = $2 AND t."fileUniqueId" = p."fileUniqueId")`, [possibleId, targetId]);
 // A photo whose message the report already has moves onto that message first, so it isn't deleted with the possible claim.
 await em.query(`UPDATE claim_report_photos p SET "messageId" = t.id FROM claim_report_messages m, claim_report_messages t
  WHERE p."reportId" = $1 AND m.id = p."messageId" AND t."reportId" = $2 AND t."telegramMessageId" = m."telegramMessageId"`, [possibleId, targetId]);
 await em.query(`UPDATE claim_report_messages m SET "reportId" = $2, via = $3 WHERE m."reportId" = $1 AND NOT EXISTS(SELECT 1 FROM claim_report_messages t WHERE t."reportId" = $2 AND t."telegramMessageId" = m."telegramMessageId")`, [possibleId, targetId, via]);
 await em.query(`UPDATE claim_report_photos SET "reportId" = $2 WHERE "reportId" = $1`, [possibleId, targetId]);
 // The report still keeps at most 5 videos: ones past that are noted, as when sent to it.
 await em.query(`UPDATE claim_report_photos SET "notKept" = 'TOO_MANY' WHERE id IN (SELECT id FROM claim_report_photos WHERE "reportId" = $1 AND "contentType" LIKE 'video/%' AND "notKept" IS NULL
  ORDER BY "keptAt" IS NULL, "createdAt" OFFSET ${MAX_REPORT_VIDEOS})`, [targetId]);
 await em.query(`DELETE FROM claim_reports WHERE id = $1`, [possibleId]);
}

/** A PDF sent as a document; other kinds of file are dropped like any other message. */
const pdfOf = (message: Pick<TelegramMessage, 'document'>) => message.document && (message.document.mime_type === 'application/pdf' || /\.pdf$/i.test(message.document.file_name ?? '')) ? message.document : null;
/** A video (section 54): sent as a video, as a round video message, or as a file of a video type (MP4 or MOV). */
export function videoOf(message: Pick<TelegramMessage, 'video' | 'video_note' | 'document' | 'animation'>): { file: TelegramVideo; contentType: 'video/mp4' | 'video/quicktime' } | null {
 const typeOf = (file: TelegramVideo) => file.mime_type === 'video/quicktime' || /\.mov$/i.test(file.file_name ?? '') ? 'video/quicktime' as const
  : file.mime_type === 'video/mp4' || /\.mp4$/i.test(file.file_name ?? '') ? 'video/mp4' as const : null;
 if (message.animation) return null;
 if (message.video_note) return { file: message.video_note, contentType: 'video/mp4' };
 // Telegram's videos are MP4 unless they say otherwise; a file sent as a document is a video only by its type or name.
 if (message.video) return { file: message.video, contentType: typeOf(message.video) ?? 'video/mp4' };
 const contentType = message.document ? typeOf(message.document) : null;
 return message.document && contentType ? { file: message.document, contentType } : null;
}
/** A video too large for the bot to fetch, by the size Telegram gives. */
const tooLarge = (message: Pick<TelegramMessage, 'video' | 'video_note' | 'document'>) => (videoOf(message)?.file.file_size ?? 0) > MAX_TELEGRAM_VIDEO_BYTES;
/** At most this many videos are kept in one report; more are noted, like one too large. */
export const MAX_REPORT_VIDEOS = 5;
export const TOO_LARGE_WORDS = (bytes: number) => `This video is too large for the bot to keep (${Math.ceil(bytes / 1_048_576)} MB; it can keep up to ${MAX_TELEGRAM_VIDEO_BYTES / 1_048_576} MB). Send a shorter one, or send it again as a video, not as a file, so Telegram makes it smaller.`;
const hasFile = (message: Pick<TelegramMessage, 'photo' | 'document' | 'video' | 'video_note'>) => !!message.photo?.length || !!pdfOf(message) || !!videoOf(message);
/** How a recorded Telegram username is compared: lower case, without @ or a t.me link. */
const TELEGRAM_KEY = (value: string) => `regexp_replace(regexp_replace(lower(btrim(${value})), '^(https?://)?((www\\.)?(t|telegram)\\.me/)?@?', ''), '[/?#].*$', '')`;
/**
 * A dispatcher, support or updater here now whose recorded Telegram username (their application's answer, a correction, or a
 * manager's record) is the sender's, when exactly one is: the report names them. Staff who connected Telegram are matched apart.
 */
async function senderMember(q: Q, username: string | undefined): Promise<string | null> {
 const name = username?.trim().toLowerCase();
 if (!name) return null;
 const rows: { id: string }[] = await q.query(`SELECT dm.id FROM dispatch_members dm LEFT JOIN existing_member_records e ON e."memberId" = dm.id
  LEFT JOIN LATERAL (SELECT x.fields FROM application_submissions x WHERE x."applicationId" = dm."applicationId" ORDER BY x.version DESC LIMIT 1) s ON true
  WHERE dm.status <> 'LEFT' AND ${TELEGRAM_KEY(`CASE WHEN dm."correctedDetails" ? 'telegram' THEN dm."correctedDetails"->>'telegram' ELSE coalesce(s.fields->>'telegram', e.telegram) END`)} = $1 LIMIT 2`, [name]);
 return rows.length === 1 ? rows[0].id : null;
}

/**
 * Section 66: one message's mark toward its group's language, when it's from the person being counted, and the group's language
 * worked out again. Only driver groups turned on for claims have a language. Who is counted: the Safety driver linked to the group,
 * when they connected Safety reminders (driver_telegram_links: their Telegram account); otherwise the first person the bot doesn't
 * recognise (connected staff, a dispatcher, support or updater it knows by Telegram username, or a bot), by /claim or by writing first,
 * who stays counted until the group's driver changes; a /claim from anyone else never takes the count over. Only the letter is kept.
 */
async function learnLanguage(q: Q, chatId: string, message: TelegramMessage, claim: boolean): Promise<BotWork[]> {
 const from = message.from;
 if (!from?.id || from.is_bot) return [];
 const [row]: { enabled: boolean; purpose: string | null; driverId: string | null; language: Lang | null; marks: string; userId: string | null; userFrom: string | null; hadText: boolean; pin: string | null }[] = await q.query(`SELECT enabled,
  purpose, "driverId", language, "languageMarks" AS marks, "languageUserId" AS "userId", "languageUserFrom" AS "userFrom", "languageHadText" AS "hadText", "pinMessageId" AS pin FROM claim_chats WHERE id = $1 FOR UPDATE`, [chatId]);
 if (!row?.enabled || row.purpose !== 'DRIVER') return [];
 const sender = String(from.id);
 let { marks, userId, userFrom, hadText } = row;
 const counting = (id: string, source: string) => { if (userId !== id) { marks = ''; hadText = false; } userId = id; userFrom = source; };
 const [linked]: { chatId: string }[] = row.driverId ? await q.query(`SELECT "chatId" FROM driver_telegram_links WHERE "driverId" = $1`, [row.driverId]) : [];
 if (linked) counting(String(linked.chatId), 'LINK');
 else {
  // The linked driver disconnected, or the group's driver changed: whoever comes next is found again.
  if (userFrom === 'LINK') { userId = null; userFrom = null; marks = ''; hadText = false; }
  const staff: unknown[] = await q.query(`SELECT 1 FROM staff_telegram_links WHERE "chatId" = $1`, [sender]);
  const known = staff.length > 0 || !!(await senderMember(q, from.username));
  // The first person the bot doesn't recognise, by /claim or by writing first, is counted from then on; a /claim from anyone else
  // (a Safety manager or dispatcher the bot can't recognise, replying /claim to the driver's photo) never takes the count over. Only a
  // change of the group's driver, or a Safety link, finds the driver again.
  if (!known && !userId) counting(sender, claim ? 'CLAIM' : 'FIRST');
  else if (!known && claim && userId === sender && userFrom === 'FIRST') userFrom = 'CLAIM';
 }
 if (userId === sender) {
  const read = textLanguage(message.text ?? message.caption ?? '');
  if (read) { marks = addMark(marks, read); hadText = true; }
  // A photo with no caption, or only /claim: Telegram's app language, only until the driver has written text.
  else if (!hadText) { const app = appLanguage(from.language_code); if (app) marks = addMark(marks, app); }
 }
 const language = marks ? groupLanguage(marks) : row.language;
 const changed = language !== row.language;
 if (!changed && marks === row.marks && userId === row.userId && userFrom === row.userFrom && hadText === row.hadText) return [];
 await q.query(`UPDATE claim_chats SET "languageMarks" = $2, "languageUserId" = $3, "languageUserFrom" = $4, "languageHadText" = $5, language = $6,
  "languageAt" = CASE WHEN $7::boolean THEN now() ELSE "languageAt" END WHERE id = $1`, [chatId, marks, userId, userFrom, hadText, language, changed && !!language]);
 return changed && Number(row.pin ?? 0) > 0 ? [{ kind: 'pinWords', chatId }] : [];
}
/** The language a new report in this group is written in, and keeps: the group's (driver groups only); English elsewhere. */
async function reportLanguage(q: Q, chatId: string): Promise<ReportLang> {
 const [row]: { purpose: string | null; language: Lang | null }[] = await q.query(`SELECT purpose, language FROM claim_chats WHERE id = $1`, [chatId]);
 return row?.purpose === 'DRIVER' ? writeIn(row.language) : 'en';
}

async function newReport(q: Q, chat: Chat, message: TelegramMessage, how: 'COMMAND' | 'REPLY' | 'HASHTAG' | 'KEYWORD', possible: boolean, addedBy?: number) {
 const from = message.from;
 const [staff]: { userId: string }[] = from?.id ? await q.query(`SELECT "userId" FROM staff_telegram_links WHERE "chatId" = $1`, [String(from.id)]) : [];
 const member = staff ? null : await senderMember(q, from?.username);
 const driver = chat.purpose === 'DRIVER';
 const language = await reportLanguage(q, chat.id);
 const [report]: { id: string; number: number }[] = await q.query(`INSERT INTO claim_reports ("chatId", how, possible, "senderName", "senderUsername", "senderUserId", "driverName", "truckNumber", "mcId", "senderMemberId", language)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id, number`, [chat.id, how, possible, senderName(from), from?.username?.slice(0, 40) ?? null, staff?.userId ?? null,
  driver ? chat.driverName : null, driver ? chat.truckNumber : null, chat.mcId, member, language]);
 await addMessage(q, report.id, message, null, addedBy);
 return report;
}

/** A reply of /claim that has words or a photo of its own: those are part of the report too (the command itself isn't). */
async function addOwnPart(q: Q, reportId: string, message: TelegramMessage, rest: string) {
 if (rest || hasFile(message)) await addMessage(q, reportId, { ...message, text: rest, caption: undefined });
}
/** Telegram's file ids fit their columns (200 and 100); one that doesn't is left out rather than cut, since a cut id names no file. */
const fits = (file: { file_id: string; file_unique_id: string }) => file.file_id.length <= 200 && file.file_unique_id.length <= 100;
/** addedBy: who put it in the report, when not its sender (they replied /claim or #R-… to it); follow-up questions ask them. */
async function addMessage(q: Q, reportId: string, message: TelegramMessage, via: 'BOT_REPLY' | 'BUTTON' | null = null, addedBy = message.from?.id) {
 const text = (message.text ?? message.caption ?? '').trim().slice(0, 4096) || null;
 const sentAt = message.date ? new Date(message.date * 1000) : new Date();
 const [row]: { id: string }[] = await q.query(`INSERT INTO claim_report_messages ("reportId", "telegramMessageId", "mediaGroupId", text, "senderName", "sentAt", "senderTelegramId", via) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  ON CONFLICT ("reportId", "telegramMessageId") DO UPDATE SET text = COALESCE(claim_report_messages.text, EXCLUDED.text) RETURNING id`,
  [reportId, message.message_id ?? 0, message.media_group_id ?? null, text, senderName(message.from), sentAt, addedBy ?? null, via]);
 // The largest size of each photo; the file stays with Telegram until it's added to a claim.
 const photo = message.photo?.length ? message.photo[message.photo.length - 1] : null;
 if (photo && fits(photo)) await q.query(`INSERT INTO claim_report_photos ("reportId", "messageId", "fileId", "fileUniqueId") VALUES ($1, $2, $3, $4) ON CONFLICT ("reportId", "fileUniqueId") DO NOTHING`,
  [reportId, row.id, photo.file_id, photo.file_unique_id]);
 // A PDF (a bill of lading, a police report, a repair estimate) is kept the same way, with its name.
 const pdf = pdfOf(message);
 // One Telegram says is larger than the workspace can open is left out (the words of the message are kept).
 if (pdf && fits(pdf) && (pdf.file_size === undefined || pdf.file_size <= MAX_TELEGRAM_PDF_BYTES)) await q.query(`INSERT INTO claim_report_photos ("reportId", "messageId", "fileId", "fileUniqueId", "contentType", "fileName") VALUES ($1, $2, $3, $4, 'application/pdf', $5)
  ON CONFLICT ("reportId", "fileUniqueId") DO NOTHING`, [reportId, row.id, pdf.file_id, pdf.file_unique_id, pdf.file_name?.slice(0, 160) || null]);
 // A video (section 54): kept like a photo up to 20 MB and 5 a report; one larger, or past 5, is noted so the report says so.
 const video = videoOf(message);
 if (video && fits(video.file)) {
  const [{ kept }]: { kept: number }[] = await q.query(`SELECT count(*)::int AS kept FROM claim_report_photos WHERE "reportId" = $1 AND "contentType" LIKE 'video/%' AND "notKept" IS NULL`, [reportId]);
  const notKept = (video.file.file_size ?? 0) > MAX_TELEGRAM_VIDEO_BYTES ? 'TOO_LARGE' : kept >= MAX_REPORT_VIDEOS ? 'TOO_MANY' : null;
  await q.query(`INSERT INTO claim_report_photos ("reportId", "messageId", "fileId", "fileUniqueId", "contentType", "fileName", "durationSeconds", "byteSize", "notKept")
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT ("reportId", "fileUniqueId") DO NOTHING`,
   [reportId, row.id, video.file.file_id, video.file.file_unique_id, video.contentType, video.file.file_name?.slice(0, 160) || null, video.file.duration ?? null, video.file.file_size ?? null, notKept]);
 }
 await q.query(`UPDATE claim_reports SET "lastMessageAt" = now(), version = version + 1 WHERE id = $1`, [reportId]);
}

/**
 * The manager's alert for a report from /claim or #claim: Telegram, or recorded as not connected (the page shows it). To every
 * active claims manager or, while there is none, every active GM (CLAIMS_ALERT_RECIPIENTS_SQL).
 */
export async function queueReportAlerts(q: Q, reportId: string, telegramEnabled: boolean): Promise<string[]> {
 const managers: { id: string; linked: boolean }[] = await q.query(`SELECT u.id, EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = u.id) AS linked
  FROM users u WHERE ${CLAIMS_ALERT_RECIPIENTS_SQL}`);
 const ids: string[] = [];
 for (const manager of managers) {
  const skipped = !telegramEnabled ? 'DISABLED' : manager.linked ? null : 'NOT_CONNECTED';
  const [row]: { id: string }[] = await q.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode") VALUES ('CLAIM_REPORT', $1, $2, 'TELEGRAM', $3, $4) RETURNING id`,
   [manager.id, reportId, skipped ? 'SKIPPED' : 'PENDING', skipped]);
  if (!skipped) ids.push(row.id);
 }
 return ids;
}
