import type { EntityManager } from 'typeorm';
import { MAX_TELEGRAM_PDF_BYTES, type TelegramMessage } from './telegram.client';

/**
 * Claims from Telegram (Design System section 50 part 5, approved 2026-12-03). The bot reads every message in the groups it
 * is in (privacy mode off), and this is the one place that decides what is kept: a message is written only when it starts
 * with /claim (or is a reply of /claim), carries #claim or a report number (#R-0031), or holds a word from the keyword list,
 * in a group turned on for claims; photos sent with it in the same album follow it. Everything else is dropped here, before
 * anything is saved or logged. A group the bot is in is recorded (its id and title only) so the manager can turn it on.
 */
type Q = Pick<EntityManager, 'query'>;
export const reportNumber = (n: number) => `R-${String(n).padStart(4, '0')}`;
interface Chat { id: string; enabled: boolean; purpose: string | null; driverName: string | null; truckNumber: string | null; mcId: string | null }
interface Settings { keywords: string[]; keywordsOn: boolean; autoDriverGroups: boolean; driverPattern: string }
/** What the poller does next: a reply to post in the group, and report ids that need the manager's alert. */
export interface IntakeResult { reply: string | null; alertReportId: string | null }
/** What the settings row starts with (the migration's defaults), used if it is ever missing. */
const DEFAULT_SETTINGS: Settings = { keywords: ['damage', 'damaged', 'accident', 'crash', 'wet load', 'shortage', 'missing', 'hit', 'dent'], keywordsOn: true, autoDriverGroups: true, driverPattern: 'Truck <number> · <driver>' };
async function readSettings(q: Q): Promise<Settings> {
 const [row]: Settings[] = await q.query(`SELECT keywords, "keywordsOn", "autoDriverGroups", "driverPattern" FROM claim_settings WHERE id = 1`);
 return row ?? DEFAULT_SETTINGS;
}

/** A driver group's name, read with the manager's pattern ("Truck <number> · <driver>"): the truck and the driver. */
export function readDriverGroup(title: string | null | undefined, pattern: string): { truckNumber: string; driverName: string } | null {
 if (!title || !pattern.includes('<number>') || !pattern.includes('<driver>')) return null;
 // Separators and spaces are marked first, so "|" works as a separator; then the rest is escaped and the marks become patterns.
 const escaped = pattern.trim().replace(/\s*[·•|\-–—:]\s*/g, '\u0001').replace(/\s+/g, '\u0002')
  .replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split('\u0001').join('\\s*[·•|\\-–—:]\\s*').split('\u0002').join('\\s+');
 const numberFirst = escaped.indexOf('<number>') < escaped.indexOf('<driver>');
 const regex = new RegExp(`^${escaped.replace('<number>', '#?([A-Za-z]{0,3}\\d[\\w-]*)').replace('<driver>', '(\\S.*?)')}\\s*$`, 'i');
 const found = regex.exec(title.trim());
 if (!found) return null;
 const [truckNumber, driverName] = numberFirst ? [found[1], found[2]] : [found[2], found[1]];
 return { truckNumber: truckNumber.slice(0, 40), driverName: driverName.trim().slice(0, 120) };
}
/** Whole words, any capitals: "damage" matches "Damage" but not "undamaged". */
export function keywordIn(text: string, keywords: string[]): string | null {
 for (const keyword of keywords) {
  const words = keyword.trim().toLowerCase();
  if (words && new RegExp(`(^|[^\\p{L}\\p{N}])${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}($|[^\\p{L}\\p{N}])`, 'iu').test(text)) return keyword;
 }
 return null;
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

const senderName = (from: TelegramMessage['from']) => [from?.first_name, from?.last_name].filter(Boolean).join(' ').slice(0, 160) || from?.username || null;

/** The group, recorded when the bot first sees it; a new one named like a driver group turns on by itself. */
export async function rememberChat(q: Q, chat: TelegramMessage['chat'], left = false): Promise<Chat> {
 const chatId = String(chat.id), title = (chat.title ?? '').slice(0, 255) || null;
 const [known]: Chat[] = await q.query(`UPDATE claim_chats SET title = COALESCE($2, title), "leftAt" = CASE WHEN $3::boolean THEN now() ELSE NULL END, "updatedAt" = now()
  WHERE "chatId" = $1 RETURNING id, enabled, purpose, "driverName", "truckNumber", "mcId"`, [chatId, title, left]).then(result => result[0]);
 if (known) return known;
 const settings = await readSettings(q);
 const driver = settings.autoDriverGroups && !left ? readDriverGroup(title, settings.driverPattern) : null;
 const [created]: Chat[] = await q.query(`INSERT INTO claim_chats ("chatId", title, enabled, purpose, "driverName", "truckNumber", "autoEnabled", "leftAt")
  VALUES ($1, $2, $3, $4, $5, $6, $3, CASE WHEN $7::boolean THEN now() ELSE NULL END)
  ON CONFLICT ("chatId") DO UPDATE SET title = COALESCE(EXCLUDED.title, claim_chats.title) RETURNING id, enabled, purpose, "driverName", "truckNumber", "mcId"`,
  [chatId, title, !!driver, driver ? 'DRIVER' : null, driver?.driverName ?? null, driver?.truckNumber ?? null, left]);
 return created;
}

/** Telegram upgraded a group and gave it a new id: its record moves to the new id, or joins the record the new id already has. */
async function moveChat(q: Q, from: string, to: string) {
 const [old]: { id: string; leftAt: string | null; confirmedAt: Date | null }[] = await q.query(`SELECT id, "leftAt", "confirmedAt" FROM claim_chats WHERE "chatId" = $1 FOR UPDATE`, [from]);
 // Telegram sends the upgrade twice (in the old group and the new one): an old record already marked left was moved by the
 // first, and copying it again would turn the group off.
 if (!old || old.leftAt) return;
 const [taken]: { id: string; confirmedAt: Date | null }[] = await q.query(`SELECT id, "confirmedAt" FROM claim_chats WHERE "chatId" = $1 FOR UPDATE`, [to]);
 if (!taken) { await q.query(`UPDATE claim_chats SET "chatId" = $2, "updatedAt" = now() WHERE id = $1`, [old.id, to]); return; }
 // The new id already has a record (a message there arrived first, or the manager set it up meanwhile): it keeps whichever
 // settings were confirmed most recently, takes every report, and the old record is marked left. Nothing is deleted.
 const newerThere = !!taken.confirmedAt && (!old.confirmedAt || new Date(taken.confirmedAt) > new Date(old.confirmedAt));
 if (!newerThere) await q.query(`UPDATE claim_chats n SET enabled = o.enabled, purpose = o.purpose, "driverName" = o."driverName", "truckNumber" = o."truckNumber", "mcId" = o."mcId", "driverId" = o."driverId",
  "autoEnabled" = o."autoEnabled", "confirmedAt" = o."confirmedAt", "confirmedBy" = o."confirmedBy", version = n.version + 1, "updatedAt" = now() FROM claim_chats o WHERE n.id = $1 AND o.id = $2`, [taken.id, old.id]);
 // Its reports go with it, so #R-0031 and the rest of an album still find them in the group's new id.
 await q.query(`UPDATE claim_reports SET "chatId" = $1, version = version + 1 WHERE "chatId" = $2`, [taken.id, old.id]);
 await q.query(`UPDATE claim_chats SET "leftAt" = now(), enabled = false, version = version + 1, "updatedAt" = now() WHERE id = $1`, [old.id]);
}

/** One group message: keep it as a report, add it to one, or drop it. Runs inside the poller's transaction for that update. */
export async function claimIntake(em: Q, message: TelegramMessage, botUsername: string | null = null): Promise<IntakeResult> {
 const none: IntakeResult = { reply: null, alertReportId: null };
 if (message.migrate_to_chat_id) { await moveChat(em, String(message.chat.id), String(message.migrate_to_chat_id)); return none; }
 if (message.migrate_from_chat_id) { await moveChat(em, String(message.migrate_from_chat_id), String(message.chat.id)); return none; }
 // In a group with topics Telegram marks every message in a topic as a reply to the topic's first message: that isn't a
 // reply anyone made, so only a reply to another message counts as replying /claim to it.
 const topicRoot = message.reply_to_message && message.is_topic_message
  && (!!message.reply_to_message.forum_topic_created || message.reply_to_message.message_id === message.message_thread_id);
 message = topicRoot ? { ...message, reply_to_message: undefined } : message;
 const text = (message.text ?? message.caption ?? '').trim();
 const command = readCommand(text, botUsername), tagged = hashtagClaim(text), reference = command?.report ?? hashtagReport(text);
 const chat = await rememberChat(em, message.chat);
 const settings = await readSettings(em);
 // A photo of an album whose first message started or joined a report follows it.
 const album = !command && !tagged && reference === null && message.media_group_id
  ? (await em.query(`SELECT m."reportId" FROM claim_report_messages m JOIN claim_reports r ON r.id = m."reportId" WHERE m."mediaGroupId" = $1 AND r."chatId" = $2 AND r.status = 'WAITING' LIMIT 1`,
   [message.media_group_id, chat.id]) as { reportId: string }[])[0]?.reportId ?? null : null;
 const keyword = !command && !tagged && reference === null && !album && chat.enabled && settings.keywordsOn ? keywordIn(text, settings.keywords) : null;
 if (!command && !tagged && reference === null && !album && !keyword) return none; // Dropped: nothing about it is kept.
 if (!chat.enabled) return command || tagged ? { reply: 'This group isn’t set up for claim reports, so nothing was saved. Ask your dispatcher to send it from your truck group.', alertReportId: null } : none;
 if (album) { await addMessage(em, album, message); return none; }
 // /claim R-0031 in a reply, or #R-0031: adds to an open report.
 if (reference !== null && (!command || message.reply_to_message || command.rest || hasFile(message))) {
  // Only a report from this group: numbers go up in order, so another group's report must never take these messages.
  const [report]: { id: string; status: string }[] = await em.query(`SELECT id, status FROM claim_reports WHERE number = $1 AND "chatId" = $2 FOR UPDATE`, [reference, chat.id]);
  if (!report || report.status !== 'WAITING') return { reply: `${reportNumber(reference)} isn’t open any more. Reply /claim to start a new report.`, alertReportId: null };
  const source = command && message.reply_to_message ? message.reply_to_message : command ? { ...message, text: command.rest, caption: undefined } : message;
  await addMessage(em, report.id, { ...source, chat: message.chat });
  if (command && message.reply_to_message) await addOwnPart(em, report.id, message, command.rest);
  const [counts] = await em.query(`SELECT (SELECT count(*)::int FROM claim_report_messages WHERE "reportId" = $1) AS messages, (SELECT count(*)::int FROM claim_report_photos WHERE "reportId" = $1) AS photos`, [report.id]);
  return { reply: `Added to ${reportNumber(reference)} (${counts.messages} ${counts.messages === 1 ? 'message' : 'messages'}, ${counts.photos} ${counts.photos === 1 ? 'file' : 'files'}).`, alertReportId: null };
 }
 // /claim R-0031 with nothing to add: how to add to that report, so nobody starts a second one.
 if (command && reference !== null) {
  const [open]: { status: string }[] = await em.query(`SELECT status FROM claim_reports WHERE number = $1 AND "chatId" = $2`, [reference, chat.id]);
  if (open?.status !== 'WAITING') return { reply: `${reportNumber(reference)} isn’t open any more. Reply /claim to start a new report.`, alertReportId: null };
  return { reply: `To add to ${reportNumber(reference)}, reply /claim ${reportNumber(reference)} to the message or photo, or send #${reportNumber(reference)} with what to add.`, alertReportId: null };
 }
 if (command) {
  const source = message.reply_to_message ? { ...message.reply_to_message, chat: message.chat } : { ...message, text: command.rest, caption: undefined };
  if (!message.reply_to_message && !command.rest && !hasFile(message)) return { reply: 'Add what happened after /claim, send it with a photo, or reply /claim to the message with the details.', alertReportId: null };
  const report = await newReport(em, chat, source, message.reply_to_message ? 'REPLY' : 'COMMAND', false);
  if (message.reply_to_message) await addOwnPart(em, report.id, message, command.rest);
  return { reply: `Saved for the claims team as report ${reportNumber(report.number)}. To add more, reply /claim ${reportNumber(report.number)} to a message, or start one with #${reportNumber(report.number)}.`, alertReportId: report.id };
 }
 if (tagged) {
  const report = await newReport(em, chat, message, 'HASHTAG', false);
  return { reply: `Saved for the claims team as report ${reportNumber(report.number)}.`, alertReportId: report.id };
 }
 // A keyword: kept as a possible claim, with no word from the bot so ordinary chat isn't interrupted.
 await newReport(em, chat, message, 'KEYWORD', true);
 return none;
}

/** A PDF sent as a document; other kinds of file are dropped like any other message. */
const pdfOf = (message: TelegramMessage) => message.document && (message.document.mime_type === 'application/pdf' || /\.pdf$/i.test(message.document.file_name ?? '')) ? message.document : null;
const hasFile = (message: TelegramMessage) => !!message.photo?.length || !!pdfOf(message);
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

async function newReport(q: Q, chat: Chat, message: TelegramMessage, how: 'COMMAND' | 'REPLY' | 'HASHTAG' | 'KEYWORD', possible: boolean) {
 const from = message.from;
 const [staff]: { userId: string }[] = from?.id ? await q.query(`SELECT "userId" FROM staff_telegram_links WHERE "chatId" = $1`, [String(from.id)]) : [];
 const member = staff ? null : await senderMember(q, from?.username);
 const driver = chat.purpose === 'DRIVER';
 const [report]: { id: string; number: number }[] = await q.query(`INSERT INTO claim_reports ("chatId", how, possible, "senderName", "senderUsername", "senderUserId", "driverName", "truckNumber", "mcId", "senderMemberId")
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, number`, [chat.id, how, possible, senderName(from), from?.username?.slice(0, 40) ?? null, staff?.userId ?? null,
  driver ? chat.driverName : null, driver ? chat.truckNumber : null, chat.mcId, member]);
 await addMessage(q, report.id, message);
 return report;
}

/** A reply of /claim that has words or a photo of its own: those are part of the report too (the command itself isn't). */
async function addOwnPart(q: Q, reportId: string, message: TelegramMessage, rest: string) {
 if (rest || hasFile(message)) await addMessage(q, reportId, { ...message, text: rest, caption: undefined });
}
/** Telegram's file ids fit their columns (200 and 100); one that doesn't is left out rather than cut, since a cut id names no file. */
const fits = (file: { file_id: string; file_unique_id: string }) => file.file_id.length <= 200 && file.file_unique_id.length <= 100;
async function addMessage(q: Q, reportId: string, message: TelegramMessage) {
 const text = (message.text ?? message.caption ?? '').trim().slice(0, 4096) || null;
 const sentAt = message.date ? new Date(message.date * 1000) : new Date();
 const [row]: { id: string }[] = await q.query(`INSERT INTO claim_report_messages ("reportId", "telegramMessageId", "mediaGroupId", text, "senderName", "sentAt") VALUES ($1, $2, $3, $4, $5, $6)
  ON CONFLICT ("reportId", "telegramMessageId") DO UPDATE SET text = COALESCE(claim_report_messages.text, EXCLUDED.text) RETURNING id`,
  [reportId, message.message_id ?? 0, message.media_group_id ?? null, text, senderName(message.from), sentAt]);
 // The largest size of each photo; the file stays with Telegram until it's added to a claim.
 const photo = message.photo?.length ? message.photo[message.photo.length - 1] : null;
 if (photo && fits(photo)) await q.query(`INSERT INTO claim_report_photos ("reportId", "messageId", "fileId", "fileUniqueId") VALUES ($1, $2, $3, $4) ON CONFLICT ("reportId", "fileUniqueId") DO NOTHING`,
  [reportId, row.id, photo.file_id, photo.file_unique_id]);
 // A PDF (a bill of lading, a police report, a repair estimate) is kept the same way, with its name.
 const pdf = pdfOf(message);
 // One Telegram says is larger than the workspace can open is left out (the words of the message are kept).
 if (pdf && fits(pdf) && (pdf.file_size === undefined || pdf.file_size <= MAX_TELEGRAM_PDF_BYTES)) await q.query(`INSERT INTO claim_report_photos ("reportId", "messageId", "fileId", "fileUniqueId", "contentType", "fileName") VALUES ($1, $2, $3, $4, 'application/pdf', $5)
  ON CONFLICT ("reportId", "fileUniqueId") DO NOTHING`, [reportId, row.id, pdf.file_id, pdf.file_unique_id, pdf.file_name?.slice(0, 160) || null]);
 await q.query(`UPDATE claim_reports SET "lastMessageAt" = now(), version = version + 1 WHERE id = $1`, [reportId]);
}

/** The manager's alert for a report from /claim or #claim: Telegram, or recorded as not connected (the page shows it). */
export async function queueReportAlerts(q: Q, reportId: string, telegramEnabled: boolean): Promise<string[]> {
 const managers: { id: string; linked: boolean }[] = await q.query(`SELECT u.id, EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = u.id) AS linked
  FROM users u WHERE u.role::text = 'INSURANCE_CLAIMS_MANAGER' AND u.status = 'ACTIVE'`);
 const ids: string[] = [];
 for (const manager of managers) {
  const skipped = !telegramEnabled ? 'DISABLED' : manager.linked ? null : 'NOT_CONNECTED';
  const [row]: { id: string }[] = await q.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode") VALUES ('CLAIM_REPORT', $1, $2, 'TELEGRAM', $3, $4) RETURNING id`,
   [manager.id, reportId, skipped ? 'SKIPPED' : 'PENDING', skipped]);
  if (!skipped) ids.push(row.id);
 }
 return ids;
}
