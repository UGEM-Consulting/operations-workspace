import { createHash, randomBytes } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { IT_ALERT_RECIPIENTS_SQL } from '../users/user.entity';
import { alertTargets, HELP_PURPOSES_SQL, queueGroupAlert, type GroupAlertKind } from './groups';
import { addBusinessHours, businessDaysPassed, inBusinessHours } from './help-hours';
import { reserveHelpSort } from './claude';
import { maskText } from './keywords';
import { keywordIntake } from './help-keywords';
import { HELP_KINDS, isSignUpLink, KIND_LABEL, helpLanguage, mentionRules, secretIn, SIGN_UP_LINK_REPLY, suggestKind, type HelpKind } from './help-words';
import type { TelegramMessage } from './telegram.client';

/**
 * Section 69: IT help requests from Telegram. helpIntake and helpTap are the one place that decides what is kept, inside the
 * poll's transaction for the update; they return HelpActions that HelpBot (help-bot.ts) carries out after it commits.
 * Only messages to the bot are read: /it (or /it@ourbot) in a group with help on or a private chat with someone the workspace
 * knows, and replies to the bot's own help messages. Anything else returns handled false and nothing is kept.
 */
type Q = Pick<EntityManager, 'query'>;
export type HelpKey = { text: string; callback_data?: string; url?: string };
export type HelpAction =
  | { op: 'send'; chatId: string; threadId?: number; replyTo?: number; text: string; keyboard?: HelpKey[][]; forceReply?: boolean; record?: { ticketId: string } | { messageId: string } }
  | { op: 'edit'; chatId: string; messageId: number; text: string; keyboard?: HelpKey[][] }
  | { op: 'editTicket'; ticketId: string; text: string; keyboard?: HelpKey[][] }
  | { op: 'react'; chatId: string; messageId: number }
  // A tap answered in the help queue, so its button never waits for the claims bot's work.
  | { op: 'answer'; callbackId: string; text: string | null }
  | { op: 'buttons'; chatId: string; messageId: number; keyboard: HelpKey[][] }
  | { op: 'delete'; chatId: string; messageId: number; ticketId: string | null; privateChatId: string | null; /** A sign-up link (section 104), not a password: once deleted, the chat is told. */ link?: { threadId?: number } }
  // Section 69: Claude sorts a mention the rules couldn't (masked text only); HelpBot decides it after the update commits.
  | { op: 'sort'; ticketId: string; text: string }
  // Section 74: Claude judges a group message with a problem word (its masked text with the context lines); HelpBot applies it.
  | { op: 'judge'; possibleId: string; text: string }
  // Section 74: alerts that wait a few minutes so several go as one (the outbox sweeper sends them if this instance stops).
  | { op: 'later'; ids: string[] };
// also: a mention was read, and the message still goes on to the claims bot (a group on for both).
export interface HelpResult { handled: boolean; actions: HelpAction[]; alerts: string[]; also?: boolean }
const NONE: HelpResult = { handled: false, actions: [], alerts: [] };
const done = (actions: HelpAction[], alerts: string[] = []): HelpResult => ({ handled: true, actions, alerts });

export const ticketNumber = (number: number) => `H-${String(number).padStart(4, '0')}`;
export const hash = (token: string) => createHash('sha256').update(token).digest('hex');
type Ticket = { id: string; number: number; status: string; kind: string | null; chatId: string; chatKind: 'DEPARTMENT' | 'TEAM' | 'PRIVATE'; threadId: number | null;
  askerTelegramId: string; botMessageId: string | null; privateChatId: string | null; closedAt: Date | null; suggestedKind: string | null;
  // Section 73: someone forwarded it; their replies are their notes (OTHER), never the words of the person with the problem.
  forwarded?: boolean; quiet?: boolean };
type Group = { id: string; purpose: string };
/**
 * A ticket's columns as intake reads them. Section 73: askerTelegramId is who taps and gets answers: whoever forwarded it
 * (contactTelegramId), else the person who asked. help_tickets."askerTelegramId" itself stays the person with the problem.
 */
const COLS = `id, number, status, kind, "chatId", "chatKind", "threadId", coalesce("contactTelegramId", "askerTelegramId") AS "askerTelegramId", ("contactTelegramId" IS NOT NULL) AS forwarded, quiet, "botMessageId", "privateChatId", "closedAt", "suggestedKind"`;

/** The kind buttons, the suggested one marked; tapping one is the asker's confirmation. */
export function kindKeyboard(number: number, suggested: string | null): HelpKey[][] {
  const key = (kind: HelpKind): HelpKey => ({ text: `${kind === suggested ? '✓ ' : ''}${KIND_LABEL[kind]}`, callback_data: `h:${number}:k:${kind}` });
  return [[key('EMAIL'), key('RINGCENTRAL')], [key('LOAD_BOARD'), key('DEVICE')], [key('SIGN_IN'), key('OTHER')]];
}
export const statusKeyboard = (number: number): HelpKey[][] => [[{ text: 'Fixed', callback_data: `h:${number}:f` }, { text: 'Still broken', callback_data: `h:${number}:b` }]];
/** The bot's ticket message: its number, what it is about, and where IT answers. Never what was written. */
export function ticketText(ticket: Pick<Ticket, 'number' | 'kind' | 'status'> & { chatKind: string }) {
  const head = `${ticketNumber(ticket.number)}${ticket.kind ? ` · ${KIND_LABEL[ticket.kind as HelpKind] ?? 'Something else'}` : ''}`;
  if (ticket.status === 'DONE' || ticket.status === 'CLOSED') return `${head} is closed.`;
  if (!ticket.kind) return `${head} is open. What's it about?`;
  return `${head} is open. IT will answer ${ticket.chatKind === 'TEAM' ? 'you privately' : 'here'}. Reply to this message to add more.`;
}

/** Who asked, matched by their Telegram account number, never by username alone. */
export async function matchAsker(q: Q, from: Asker) {
  if (from.id == null) return { askerUserId: null, askerMemberId: null, matchedBy: 'NONE' };
  // Only an active account counts: someone who left may still have Telegram connected.
  const [staff] = await q.query(`SELECT l."userId" FROM staff_telegram_links l JOIN users u ON u.id = l."userId" WHERE l."chatId" = $1 AND u.status = 'ACTIVE'`, [String(from.id)]);
  if (staff) return { askerUserId: staff.userId as string, askerMemberId: null, matchedBy: 'STAFF' };
  // Section 73: a Telegram account IT remembered for someone (Pick someone else, Remember), while they're still here.
  const [kept] = await q.query(`SELECT p."memberId", p."userId" FROM help_telegram_people p LEFT JOIN dispatch_members d ON d.id = p."memberId" LEFT JOIN users u ON u.id = p."userId"
    WHERE p."telegramId" = $1 AND (d.status <> 'LEFT' OR u.status = 'ACTIVE')`, [String(from.id)]);
  if (kept) return { askerUserId: kept.userId as string | null, askerMemberId: kept.memberId as string | null, matchedBy: 'LINKED' };
  const username = from.username?.toLowerCase();
  if (username) {
    const members: { id: string }[] = await q.query(`SELECT d.id FROM dispatch_members d LEFT JOIN existing_member_records e ON e."memberId" = d.id
      LEFT JOIN dispatcher_applications a ON a.id = d."applicationId" WHERE d.status <> 'LEFT'
      AND lower(trim(leading '@' from coalesce(d."correctedDetails"->>'telegram', e.telegram, a.fields->>'telegram', ''))) = $1 LIMIT 2`, [username]);
    if (members.length === 1) return { askerUserId: null, askerMemberId: members[0].id, matchedBy: 'USERNAME' };
  }
  return { askerUserId: null, askerMemberId: null, matchedBy: 'NONE' };
}
const settings = async (q: Q) => (await q.query(`SELECT "answerHours", "privateOn", "perHour", "mentionsOn", "claudeSorts", "claudeLimit" FROM help_settings WHERE id = 1`))[0]
  ?? { answerHours: 4, privateOn: true, perHour: 5, mentionsOn: true, claudeSorts: true, claudeLimit: 300 };

/** Queues IT's alert for a ticket: IT people (returned, to send at once after commit) and IT's group (its own sender). */
export async function queueHelpAlert(q: Q, kind: 'IT_HELP_WAITING' | 'IT_HELP_URGENT', ticketId: string, telegramEnabled = true): Promise<string[]> {
  const targets = await alertTargets(q, kind as GroupAlertKind);
  if (targets.groupId) await queueGroupAlert(q, targets.groupId, kind as GroupAlertKind, ticketId);
  if (!targets.people) return [];
  const ids: string[] = [];
  const people: { id: string; linked: boolean }[] = await q.query(`SELECT u.id, EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = u.id) AS linked FROM users u WHERE ${IT_ALERT_RECIPIENTS_SQL}`);
  for (const person of people) {
    const skipped = !telegramEnabled ? 'DISABLED' : person.linked ? null : 'NOT_CONNECTED';
    const [row]: { id: string }[] = await q.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode") VALUES ($1, $2, $3, 'TELEGRAM', $4, $5) RETURNING id`,
      [kind, person.id, ticketId, skipped ? 'SKIPPED' : 'PENDING', skipped]);
    if (!skipped) ids.push(row.id);
  }
  return ids;
}

/** The files of a message: the largest photo size, or a PDF sent as a document. */
function filesOf(message: TelegramMessage) {
  const files: { fileId: string; contentType: string; fileName: string | null; byteSize: number | null }[] = [];
  const photo = message.photo?.at(-1);
  if (photo && photo.file_id.length <= 255) files.push({ fileId: photo.file_id, contentType: 'image/jpeg', fileName: null, byteSize: photo.file_size ?? null });
  const doc = message.document;
  if (doc && doc.file_id.length <= 255 && (doc.mime_type === 'application/pdf' || /\.pdf$/i.test(doc.file_name ?? '')))
    files.push({ fileId: doc.file_id, contentType: 'application/pdf', fileName: doc.file_name?.slice(0, 255) ?? null, byteSize: doc.file_size ?? null });
  // A JPEG sent "as a file" opens like a photo (it is cleaned the same way when IT opens it).
  else if (doc && doc.file_id.length <= 255 && (doc.mime_type === 'image/jpeg' || /\.jpe?g$/i.test(doc.file_name ?? '')))
    files.push({ fileId: doc.file_id, contentType: 'image/jpeg', fileName: doc.file_name?.slice(0, 255) ?? null, byteSize: doc.file_size ?? null });
  return files;
}
/** Whether a message brought a photo or any file, even one the workspace can't show (a PNG screenshot sent as a file). */
const sentFile = (message: TelegramMessage) => !!message.photo?.length || !!message.document;
/** A file kept only as a note: the workspace shows JPEG photos and PDFs, so IT is told to ask for it as a photo. */
function fileNote(message: TelegramMessage) {
  if (!message.document || filesOf(message).length) return '';
  const name = (message.document.file_name ?? 'a file').replace(/[\r\n]/g, ' ').slice(0, 120);
  return `(Sent ${name} as a file, which can't be shown here. Ask them to send it as a photo, or open it in Telegram.)`;
}
/**
 * Keeps a message on a ticket. A clear password (or an SSN) is never stored and the message is deleted from the chat; a
 * possible code is hidden on the ticket only. Returns the delete action when one is needed.
 */
async function keep(q: Q, ticket: Ticket, message: TelegramMessage, author: 'ASKER' | 'OTHER', text: string): Promise<HelpAction[]> {
  const secret = secretIn(text), note = fileNote(message);
  const shown = secret ? null : [text, note].filter(Boolean).join('\n\n').slice(0, 4000) || null;
  const [row]: { id: string }[] = await q.query(`INSERT INTO help_messages ("ticketId", author, "senderTelegramId", text, hidden, "telegramMessageId", "telegramChatId") VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [ticket.id, author, message.from?.id ?? null, shown, secret, message.message_id ?? null, String(message.chat.id)]);
  for (const file of filesOf(message)) await q.query(`INSERT INTO help_files ("ticketId", "messageId", "fileId", "contentType", "fileName", "byteSize") VALUES ($1, $2, $3, $4, $5, $6)`,
    [ticket.id, row.id, file.fileId, file.contentType, file.fileName, file.byteSize]);
  await q.query(`UPDATE help_tickets SET "lastActivityAt" = now(), "updatedAt" = now() WHERE id = $1`, [ticket.id]);
  if (secret !== 'PASSWORD' || !message.message_id) return [];
  const [link] = await q.query(`SELECT "chatId" FROM staff_telegram_links WHERE "chatId" = $1`, [String(message.from?.id ?? '')]);
  const chatId = String(message.chat.id);
  return [{ op: 'delete', chatId, messageId: message.message_id, ticketId: ticket.id, privateChatId: link?.chatId ?? null, ...(isSignUpLink(text) && { link: { threadId: threadOf(message) } }) }];
}
/** Who asked, when it isn't the sender: the author of a forwarded message, or of the message a tag replied to. */
export type Asker = { id?: number | null; username?: string; first_name?: string; last_name?: string; name?: string | null };
type Source = 'GROUP' | 'PRIVATE' | 'MENTION' | 'FORWARD' | 'TAG';
interface OpenExtra { asker?: Asker; askerMessageId?: number | null; forwardedBy?: string; contactTelegramId?: number; quiet?: boolean;
  askedAt?: Date | null; flaggedBy?: { id: number; name: string | null } }
const nameOf = (person: Asker) => person.name ?? ([person.first_name, person.last_name].filter(Boolean).join(' ').slice(0, 120) || null);
/** A new ticket, waiting for IT (or asking, for /it with nothing after it). */
async function open(q: Q, message: TelegramMessage, chatKind: Ticket['chatKind'], groupId: string | null, text: string, status: 'ASKING' | 'WAITING_IT', source: Source, extra: OpenExtra = {}) {
  const set = await settings(q), person: Asker = extra.asker ?? message.from!;
  const who = await matchAsker(q, person);
  const suggested = text ? suggestKind(text) : null;
  const [ticket]: Ticket[] = await q.query(`INSERT INTO help_tickets (status, "chatId", "chatKind", "groupId", "threadId", "askerTelegramId", "askerUsername", "askerName", "askerUserId",
    "askerMemberId", "matchedBy", "askerMessageId", "suggestedKind", language, "dueAt", source, "forwardedBy", "contactTelegramId", quiet, "askedAt", "flaggedByName", "flaggedByTelegramId")
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
    RETURNING ${COLS}`,
    [status, String(message.chat.id), chatKind, groupId, message.is_topic_message ? message.message_thread_id ?? null : null, person.id, person.username?.slice(0, 32) ?? null, nameOf(person),
      who.askerUserId, who.askerMemberId, who.matchedBy, extra.askerMessageId !== undefined ? extra.askerMessageId : message.message_id ?? null, suggested, text ? helpLanguage(text) : null,
      status === 'WAITING_IT' ? addBusinessHours(new Date(), set.answerHours) : null, source, extra.forwardedBy ?? null, extra.contactTelegramId ?? null, !!extra.quiet,
      extra.askedAt ?? null, extra.flaggedBy?.name ?? null, extra.flaggedBy?.id ?? null]);
  // A private chat with the asker is known when they write there, or when they're staff who connected Telegram.
  if (chatKind === 'PRIVATE') await q.query(`UPDATE help_tickets SET "privateChatId" = "chatId" WHERE id = $1`, [ticket.id]);
  return ticket;
}
const threadOf = (message: TelegramMessage) => message.is_topic_message ? message.message_thread_id : undefined;

/** Turns an asking ticket (or a new one) into one waiting for IT: its first words, the ticket message, IT's alert. */
async function waitForIt(q: Q, ticket: Ticket, message: TelegramMessage, text: string, telegramEnabled: boolean): Promise<HelpResult> {
  const set = await settings(q), suggested = suggestKind(text);
  // The "what's wrong?" question stays a message of this ticket, so a second reply to it (the words after a screenshot) is kept.
  if (ticket.botMessageId) await q.query(`INSERT INTO help_messages ("ticketId", author, text, "telegramMessageId", "telegramChatId") VALUES ($1, 'BOT', 'Asked what’s wrong.', $2, $3)`,
    [ticket.id, ticket.botMessageId, ticket.chatId]);
  await q.query(`UPDATE help_tickets SET status = 'WAITING_IT', "startedAt" = NULL, "dueAt" = $2, "suggestedKind" = $3, language = $4, "askerMessageId" = $5, version = version + 1 WHERE id = $1`,
    [ticket.id, addBusinessHours(new Date(), set.answerHours), text ? suggested : null, text ? helpLanguage(text) : null, message.message_id ?? null]);
  const actions = await keep(q, ticket, message, 'ASKER', text);
  actions.unshift({ op: 'send', chatId: ticket.chatId, threadId: ticket.threadId ?? undefined, replyTo: message.message_id, text: ticketText({ ...ticket, status: 'WAITING_IT', kind: null }),
    keyboard: kindKeyboard(ticket.number, suggested), record: { ticketId: ticket.id } });
  return done(actions, await queueHelpAlert(q, 'IT_HELP_WAITING', ticket.id, telegramEnabled));
}

/**
 * A message in a group or a private chat. The group's help setting is read from its linked telegram_groups row: department
 * groups answer in the group, team groups privately; a group not linked, or with help off, never keeps anything.
 */
export async function helpIntake(q: Q, message: TelegramMessage, botUsername: string | null, telegramEnabled = true, claudeConnected = false): Promise<HelpResult> {
  if (!message.from || message.from.is_bot) return NONE;
  const text = (message.text ?? message.caption ?? '').trim(), chatId = String(message.chat.id);
  const isPrivate = message.chat.type === 'private';
  // Section 73: a message forwarded to the bot in a private chat, and a comment typed with forwards.
  if (isPrivate && forwardedFrom(message)) return forwardIntake(q, message, text, telegramEnabled);
  const command = /^\/it(?:@([A-Za-z0-9_]+))?(?:\s+([\s\S]*))?$/i.exec(text);
  if (command?.[1] && command[1].toLowerCase() !== botUsername?.toLowerCase()) return NONE;
  const replied = message.reply_to_message;
  const toBot = !!replied?.from?.is_bot && !!botUsername && replied.from.username?.toLowerCase() === botUsername.toLowerCase();
  if (!command && !toBot) {
    if (isPrivate) return forwardComment(q, message, text);
    // Section 74: a message no mention took may still name a problem (never read twice).
    const mentioned = await mentionIntake(q, message, text, telegramEnabled, claudeConnected);
    return mentioned.handled ? mentioned : keywordIntake(q, message, telegramEnabled, claudeConnected);
  }
  let group: Group | null = null;
  if (!isPrivate) {
    [group] = await q.query(`SELECT id, purpose FROM telegram_groups WHERE "chatId" = $1 AND "unlinkedAt" IS NULL AND "lostAt" IS NULL AND "helpOn" AND purpose IN ${HELP_PURPOSES_SQL}`, [chatId]);
    // Replies to tickets already open here still count after /it is turned off; only new requests need it on.
    if (!group && command) return done([{ op: 'send', chatId, threadId: threadOf(message), replyTo: message.message_id, text: 'IT help requests aren’t turned on in this group. Ask IT or your manager.' }]);
  }
  // A reply to one of the bot's help messages in this chat.
  if (toBot && !command) {
    // Two index lookups (the ticket's message, else one of the bot's or IT's messages), never a scan: replies to claim reports
    // come here too and must not wait on a growing list of tickets.
    const [found]: { id: string }[] = await q.query(`SELECT id FROM help_tickets WHERE "chatId" = $1 AND "botMessageId" = $2
      UNION ALL SELECT "ticketId" FROM help_messages WHERE "telegramChatId" = $1 AND "telegramMessageId" = $2 AND author IN ('BOT','IT') LIMIT 1`, [chatId, replied!.message_id]);
    // Nor one cut off from this chat (section 92): the bot's old messages are still here, but nothing said to them reaches IT.
    const [ticket]: Ticket[] = found ? await q.query(`SELECT ${COLS}
      FROM help_tickets WHERE id = $1 AND "chatKind" <> 'NONE' FOR UPDATE`, [found.id]) : [];
    // Not about a request (a reply to the notice or a test message): still read for problem words in a group (section 74).
    if (!ticket) {
      if (isPrivate) return NONE;
      // As for any group message: a mention or tag of IT first, then the problem words.
      const mentioned = await mentionIntake(q, message, text, telegramEnabled, claudeConnected);
      return mentioned.handled ? mentioned : keywordIntake(q, message, telegramEnabled, claudeConnected);
    }
    const asker = String(message.from.id) === String(ticket.askerTelegramId);
    if (ticket.status === 'ASKING') {
      // Words or a screenshot answer the question; nothing else does.
      if (!asker || (!text && !sentFile(message))) return done([]);
      return waitForIt(q, ticket, message, text, telegramEnabled);
    }
    // A request IT forwarded (quiet): IT's own replies there are notes. Nothing reopens, nobody is alerted, the bot says nothing;
    // IT moves it on the board or the ticket page.
    if (ticket.quiet) {
      const kept = await keep(q, ticket, message, 'OTHER', text);
      return done([...(message.message_id ? [{ op: 'react', chatId, messageId: message.message_id } as HelpAction] : []), ...kept]);
    }
    if (ticket.status === 'DONE' || ticket.status === 'CLOSED') {
      // Only the person who asked opens it again, within 3 business days, and only one that was fixed (or closed for no answer):
      // one IT closed as not IT's, nothing for IT or for their manager stays closed. Anyone else's reply ("thanks") keeps nothing.
      if (!asker) return done([]);
      const [{ closedHow }] = await q.query(`SELECT "closedHow" FROM help_tickets WHERE id = $1`, [ticket.id]);
      if (!ticket.closedAt || businessDaysPassed(ticket.closedAt, 3) || !['FIXED', 'AUTO'].includes(closedHow)) return done([{ op: 'send', chatId, threadId: threadOf(message), replyTo: message.message_id,
        text: `${ticketNumber(ticket.number)} is closed. Send /it to open a new one.` }]);
      await q.query(`UPDATE help_tickets SET status = 'WAITING_IT', "startedAt" = NULL, "closedAt" = NULL, "closedHow" = NULL, "closedBy" = NULL, "waitingSince" = NULL, "dueAt" = $2, version = version + 1 WHERE id = $1`,
        [ticket.id, addBusinessHours(new Date(), (await settings(q)).answerHours)]);
      const actions = await keep(q, ticket, message, ticket.forwarded ? 'OTHER' : 'ASKER', text);
      return done([{ op: 'send', chatId, threadId: threadOf(message), replyTo: message.message_id, text: `${ticketNumber(ticket.number)} is open again. IT will look.` }, ...actions],
        await queueHelpAlert(q, 'IT_HELP_WAITING', ticket.id, telegramEnabled));
    }
    const actions = await keep(q, ticket, message, asker && !ticket.forwarded ? 'ASKER' : 'OTHER', text);
    const reacted = message.message_id ? [{ op: 'react', chatId, messageId: message.message_id } as HelpAction] : [];
    // An answer from them while IT waited for it: back to IT, due again, and IT is told.
    if (ticket.status === 'WAITING_THEM' && asker) {
      await q.query(`UPDATE help_tickets SET status = 'WAITING_IT', "startedAt" = NULL, "waitingSince" = NULL, "dueAt" = $2, version = version + 1 WHERE id = $1`, [ticket.id, addBusinessHours(new Date(), (await settings(q)).answerHours)]);
      return done([...reacted, ...actions], await queueHelpAlert(q, 'IT_HELP_WAITING', ticket.id, telegramEnabled));
    }
    return done([...reacted, ...actions]);
  }
  // /it: in a private chat only for someone the workspace knows.
  const set = await settings(q);
  if (isPrivate) {
    const [known] = await q.query(`SELECT 1 FROM staff_telegram_links l JOIN users u ON u.id = l."userId" WHERE l."chatId" = $1 AND u.status = 'ACTIVE'`, [String(message.from.id)]);
    if (!set.privateOn || !known) return done([{ op: 'send', chatId, text: 'Ask your manager, or ask in your team’s group with /it. Nothing was saved.' }]);
  }
  const [{ recent }] = await q.query(`SELECT count(*)::integer AS recent FROM help_tickets WHERE coalesce("flaggedByTelegramId", "askerTelegramId") = $1 AND source IS DISTINCT FROM 'FORWARD' AND "createdAt" > now() - interval '1 hour'`, [message.from.id]);
  if (recent >= set.perHour) return done([{ op: 'send', chatId, threadId: threadOf(message), replyTo: message.message_id, text: 'You’ve asked IT a lot in the last hour. IT answers the open ones first. Nothing new was saved.' }]);
  const chatKind: Ticket['chatKind'] = isPrivate ? 'PRIVATE' : group!.purpose === 'TEAM' ? 'TEAM' : 'DEPARTMENT';
  // The words after /it (in a caption too, since text falls back to it).
  const words = command?.[2]?.trim() ?? '';
  if (!words && !sentFile(message)) {
    const ticket = await open(q, message, chatKind, group?.id ?? null, '', 'ASKING', isPrivate ? 'PRIVATE' : 'GROUP');
    return done([{ op: 'send', chatId, threadId: threadOf(message), replyTo: message.message_id, forceReply: true, record: { ticketId: ticket.id },
      text: `${ticketNumber(ticket.number)}: what's wrong? Reply to this message with what happened. Screenshots help.` }]);
  }
  const ticket = await open(q, message, chatKind, group?.id ?? null, words, 'ASKING', isPrivate ? 'PRIVATE' : 'GROUP');
  return waitForIt(q, ticket, message, words, telegramEnabled);
}

type Forwarder = { userId: string; it: boolean };
/** Who wrote a forwarded message: a person (with their account, or only the name they show when hidden), or SELF when it came
 * from a bot, a group or a channel (then the request is the forwarder's own). Null when it isn't forwarded. */
function forwardedFrom(message: TelegramMessage): (Asker & { at: Date | null }) | 'SELF' | null {
  type User = { id: number; is_bot?: boolean; username?: string; first_name?: string; last_name?: string };
  const origin = message.forward_origin as { type?: string; date?: number; sender_user?: User; sender_user_name?: string } | undefined;
  const legacy = message.forward_from as User | undefined;
  const at = (seconds?: number) => seconds ? new Date(seconds * 1000) : null;
  if (origin?.type === 'user' && origin.sender_user) return origin.sender_user.is_bot ? 'SELF' : { ...origin.sender_user, at: at(origin.date) };
  if (origin?.type === 'hidden_user') return { id: null, name: origin.sender_user_name?.slice(0, 120) || 'Hidden account', at: at(origin.date) };
  if (origin) return 'SELF';
  if (legacy) return legacy.is_bot ? 'SELF' : { ...legacy, at: at(message.forward_date) };
  return message.forward_date || message.forward_from_chat ? 'SELF' : null;
}
/** Someone who may forward: an active workspace account that connected Telegram (section 73), and whether they're IT. */
async function forwarder(q: Q, telegramId: number): Promise<Forwarder | null> {
  // IT's own forward is decided by role (an IT specialist or an administrator, never the emergency one), not by who gets IT's
  // alerts, so an administrator handling a request never alerts the IT specialist about it.
  const [row] = await q.query(`SELECT u.id, (u.role::text = 'IT_SPECIALIST' OR (u.role::text = 'SYSTEM_ADMIN' AND NOT u.emergency)) AS it
    FROM staff_telegram_links l JOIN users u ON u.id = l."userId" WHERE l."chatId" = $1 AND u.status = 'ACTIVE'`, [String(telegramId)]);
  return row ? { userId: row.id, it: !!row.it } : null;
}
/**
 * A comment typed with forwards arrives as its own message, usually just before them. It joins the forwarder's ticket from the
 * last 2 minutes, or waits in help_pending_comments (the forwarder's last comment only, never a password or code) for the
 * forward that follows it, so any API instance that reads the forward finds it (HelpService.expireComments handles one no forward
 * followed). A command (/stop, /start…) is never a comment; nothing is stored while forwarding is off.
 */
async function forwardComment(q: Q, message: TelegramMessage, text: string): Promise<HelpResult> {
  const from = { ...message.from!, id: message.from!.id! };
  if (!text || text.startsWith('/') || !(await settings(q)).privateOn || !await forwarder(q, from.id)) return NONE;
  const chatId = String(message.chat.id), secret = secretIn(text);
  // A password is never kept: deleted here, with the same warning as a forwarded one. A possible code isn't kept either.
  if (secret === 'PASSWORD') return done([...(message.message_id ? [{ op: 'delete', chatId, messageId: message.message_id, ticketId: null, privateChatId: null } as HelpAction] : []),
    { op: 'send', chatId, text: isSignUpLink(text) ? SIGN_UP_LINK_REPLY : 'That message looked like a password, so the bot deleted it and didn’t keep it. Have that password changed.' }]);
  if (secret) return NONE;
  // Telegram sends a comment before the forwards it goes with, so it always waits for the next forward; one no forward follows
  // within a few seconds is a note on the forwarder's ticket from just before, else gets the how-to line (expireComments).
  await q.query(`INSERT INTO help_pending_comments ("telegramId", text, "createdAt") VALUES ($1, $2, now())
    ON CONFLICT ("telegramId") DO UPDATE SET text = EXCLUDED.text, "createdAt" = now()`, [from.id, text.slice(0, 4000)]);
  return done([]);
}
/**
 * Section 73: a message forwarded to the bot. The ticket is in the name of whoever wrote it; forwards of the same person's
 * messages by the same forwarder within 2 minutes join one ticket. When IT forwards, IT is already talking to them, so answers
 * are notes (quiet); when anyone else forwards, answers and the buttons go to them. A password is never kept: the forwarded
 * message is deleted here and the bot says so. Forwarded text never goes to Claude.
 */
async function forwardIntake(q: Q, message: TelegramMessage, text: string, telegramEnabled: boolean): Promise<HelpResult> {
  const from = { ...message.from!, id: message.from!.id! }, chatId = String(message.chat.id), set = await settings(q);
  const who = await forwarder(q, from.id);
  if (!who) return done([{ op: 'send', chatId, replyTo: message.message_id,
    text: 'Only people who connected Telegram in their workspace Account security can forward requests here. No workspace sign-in? Ask in your team’s group with /it, or ask your manager. Nothing was saved.' }]);
  if (!set.privateOn) return done([{ op: 'send', chatId, replyTo: message.message_id, text: 'Forwarding requests to IT is turned off right now. Ask IT another way. Nothing was saved.' }]);
  if (secretIn(text) === 'PASSWORD') return done([...(message.message_id ? [{ op: 'delete', chatId, messageId: message.message_id, ticketId: null, privateChatId: null } as HelpAction] : []),
    { op: 'send', chatId, text: isSignUpLink(text) ? 'That was a sign-up link, so the bot didn’t keep the message. The link is still in your chat with them: delete it there. Ask the administrator to cancel it and share a new one.' : 'That message looked like a password, so the bot didn’t keep the message. The password is still in your chat with them: delete it there, and have it changed.' }]);
  const origin = forwardedFrom(message);
  // A post from a channel, bot or group is the forwarder's own request, opened as a private /it of theirs.
  if (origin === 'SELF' || !origin) {
    if (await askedThisHour(q, from.id) >= set.perHour) return done([{ op: 'send', chatId, replyTo: message.message_id, text: 'You’ve asked IT a lot in the last hour. IT answers the open ones first. Nothing new was saved.' }]);
    const own = await open(q, message, 'PRIVATE', null, text, 'ASKING', 'PRIVATE');
    return waitForIt(q, own, message, text, telegramEnabled);
  }
  const person: Asker & { at?: Date | null } = origin;
  // The same person's messages forwarded together (or within 2 minutes) are one request. Posts from a channel, bot or group are
  // the forwarder's own request each time: two unrelated posts never join.
  const [joined]: Ticket[] = await q.query(`SELECT ${COLS} FROM help_tickets WHERE source = 'FORWARD' AND "chatId" = $1 AND "contactTelegramId" = $2
    AND status IN ('WAITING_IT','WAITING_THEM') AND "createdAt" > now() - interval '2 minutes'
    AND (CASE WHEN $3::bigint IS NULL THEN "askerTelegramId" IS NULL AND "askerName" = $4 ELSE "askerTelegramId" = $3 END)
    ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE`, [chatId, from.id, person.id ?? null, nameOf(person)]);
  if (joined) {
    const kept = await keep(q, joined, message, 'ASKER', text);
    const [{ count }] = await q.query(`SELECT count(*)::integer AS count FROM help_messages WHERE "ticketId" = $1 AND author = 'ASKER'`, [joined.id]);
    return done([...(message.message_id ? [{ op: 'react', chatId, messageId: message.message_id } as HelpAction] : []),
      { op: 'editTicket', ticketId: joined.id, text: forwardText(joined, count, nameOf(person), who.it), keyboard: joined.kind ? [] : kindKeyboard(joined.number, joined.suggestedKind) }, ...kept]);
  }
  const [{ count }] = await q.query(`SELECT count(*)::integer AS count FROM help_tickets WHERE "forwardedBy" = $1 AND source = 'FORWARD' AND "createdAt" > now() - interval '1 hour'`, [who.userId]);
  if (count >= set.perHour) return done([{ op: 'send', chatId, replyTo: message.message_id, text: 'You’ve forwarded IT a lot in the last hour. IT answers the open ones first. Nothing new was saved.' }]);
  const ticket = await open(q, message, 'PRIVATE', null, text, 'WAITING_IT', 'FORWARD',
    { asker: person, askerMessageId: null, forwardedBy: who.userId, contactTelegramId: from.id, quiet: who.it, askedAt: person.at ?? null });
  const kept = await keep(q, ticket, message, 'ASKER', text);
  // A comment typed with the forwards, sent just before them, is a note from the forwarder.
  // A DELETE … RETURNING answers [rows, count].
  const [held]: [{ text: string; fresh: boolean }[], number] = await q.query(`DELETE FROM help_pending_comments WHERE "telegramId" = $1 RETURNING text, "createdAt" > now() - interval '2 minutes' AS fresh`, [from.id]);
  const comment = held.find(row => row.fresh);
  if (comment) {
    const hidden = secretIn(comment.text);
    await q.query(`INSERT INTO help_messages ("ticketId", author, "senderTelegramId", text, hidden) VALUES ($1, 'OTHER', $2, $3, $4)`, [ticket.id, from.id, hidden ? null : comment.text, hidden]);
  }
  return done([{ op: 'send', chatId, replyTo: message.message_id, text: forwardText(ticket, 1, nameOf(person), who.it), keyboard: kindKeyboard(ticket.number, ticket.suggestedKind), record: { ticketId: ticket.id } }, ...kept],
    who.it ? [] : await queueHelpAlert(q, 'IT_HELP_WAITING', ticket.id, telegramEnabled));
}
/** The bot's message on a forwarded ticket: what it's about once chosen, else the question. Never what was written. */
export function forwardText(ticket: Pick<Ticket, 'number' | 'kind'>, messages: number, name: string | null, quiet: boolean) {
  const count = messages > 1 ? ` (${messages} messages)` : '';
  const opened = `${ticketNumber(ticket.number)} opened for ${name ?? 'them'}, forwarded by you${count}.`;
  const about = ticket.kind ? `About: ${KIND_LABEL[ticket.kind as HelpKind] ?? 'Something else'}.` : 'What’s it about?';
  return quiet ? `${opened} You’re talking to them, so IT’s answers stay notes on the ticket. ${about}` : `${opened} IT’s answers come here for you to pass on. ${about}`;
}
/** Whether a Telegram account is one of IT's people now (section 67), by their connected chat. */
async function isItPerson(q: Q, telegramId: number) {
  const rows: unknown[] = await q.query(`SELECT 1 FROM users u JOIN staff_telegram_links l ON l."userId" = u.id WHERE l."chatId" = $1 AND ${IT_ALERT_RECIPIENTS_SQL}`, [String(telegramId)]);
  return rows.length > 0;
}
/** A tap on a help button: h:<number>:k:<KIND> (what it's about), h:<number>:f (fixed) or h:<number>:b (still broken). */
export async function helpTap(q: Q, tap: { from: { id: number }; data?: string; message?: { message_id?: number; chat: { id: number } } }, telegramEnabled = true):
  Promise<{ answer: string | null; actions: HelpAction[]; alerts: string[] } | null> {
  const parts = /^h:(\d+):(k:([A-Z_]+)|f|b)$/.exec(tap.data ?? '');
  if (!parts || !tap.message?.message_id) return null;
  const [ticket]: (Ticket & { status: string })[] = await q.query(`SELECT ${COLS}
    FROM help_tickets WHERE number = $1 AND ("chatId" = $2 OR "privateChatId" = $2) FOR UPDATE`, [Number(parts[1]), String(tap.message.chat.id)]);
  if (!ticket) return { answer: 'This request isn’t open any more.', actions: [], alerts: [] };
  const asker = String(tap.from.id) === String(ticket.askerTelegramId);
  const chatId = String(tap.message.chat.id), messageId = tap.message.message_id;
  if (ticket.status === 'DONE' || ticket.status === 'CLOSED') {
    // A leftover button: its words stay (they may be IT's instructions). The ticket message itself shows it closed.
    const kindButtons = !!parts[3] && String(messageId) === String(ticket.botMessageId) && chatId === ticket.chatId;
    return { answer: `${ticketNumber(ticket.number)} is closed.`, actions: [kindButtons ? { op: 'edit', chatId, messageId, text: ticketText(ticket) } : { op: 'buttons', chatId, messageId, keyboard: [] }], alerts: [] };
  }
  if (parts[3]) {
    if (!asker) return { answer: 'Only the person who asked can choose this.', actions: [], alerts: [] };
    const kind = HELP_KINDS.includes(parts[3] as HelpKind) ? parts[3] : 'OTHER';
    await q.query(`UPDATE help_tickets SET kind = $2, version = version + 1, "updatedAt" = now() WHERE id = $1`, [ticket.id, kind]);
    if (ticket.forwarded) {
      const [row] = await q.query(`SELECT "askerName", quiet, (SELECT count(*)::integer FROM help_messages m WHERE m."ticketId" = t.id AND m.author = 'ASKER') AS messages FROM help_tickets t WHERE id = $1`, [ticket.id]);
      return { answer: 'Thanks.', actions: [{ op: 'edit', chatId, messageId, text: forwardText({ ...ticket, kind }, row.messages, row.askerName, row.quiet) }], alerts: [] };
    }
    return { answer: 'Thanks.', actions: [{ op: 'edit', chatId, messageId, text: ticketText({ ...ticket, kind }) }], alerts: [] };
  }
  if (!asker && !await isItPerson(q, tap.from.id)) return { answer: 'Only the person who asked, or IT, can answer this.', actions: [], alerts: [] };
  // IT's words stay on the message; only its buttons come off, so a second tap can't repeat it.
  const unbutton: HelpAction = { op: 'buttons', chatId, messageId, keyboard: [] };
  if (parts[2] === 'f') {
    await q.query(`UPDATE help_tickets SET status = 'DONE', "closedHow" = 'FIXED', "closedAt" = now(), "waitingSince" = NULL, "dueAt" = NULL, version = version + 1, "updatedAt" = now() WHERE id = $1`, [ticket.id]);
    await q.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'BOT', 'Marked fixed in Telegram.')`, [ticket.id]);
    // The ticket message says closed too, with its buttons off.
    const closed: HelpAction[] = ticket.botMessageId ? [{ op: 'edit', chatId: ticket.chatId, messageId: Number(ticket.botMessageId), text: ticketText({ ...ticket, status: 'DONE' }) }] : [];
    // A visible line where the tap was (the pop-up alone disappears), recorded so a reply to it opens the ticket again.
    const words = `✅ ${ticketNumber(ticket.number)} is resolved. Reply to this message within 3 business days if it breaks again.`;
    const [said]: { id: string }[] = await q.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'BOT', $2) RETURNING id`, [ticket.id, words]);
    const resolved: HelpAction = { op: 'send', chatId, replyTo: messageId, threadId: chatId === ticket.chatId ? ticket.threadId ?? undefined : undefined, text: words, record: { messageId: said.id } };
    return { answer: 'Marked resolved.', actions: [unbutton, ...closed, resolved], alerts: [] };
  }
  // Already with IT (a second tap, or another message's buttons): nothing new, and no second alert.
  if (ticket.status !== 'WAITING_THEM') return { answer: 'IT is already looking at it.', actions: [unbutton], alerts: [] };
  await q.query(`UPDATE help_tickets SET status = 'WAITING_IT', "startedAt" = NULL, "waitingSince" = NULL, "dueAt" = $2, version = version + 1, "updatedAt" = now() WHERE id = $1`,
    [ticket.id, addBusinessHours(new Date(), (await settings(q)).answerHours)]);
  await q.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'BOT', 'Marked still broken in Telegram.')`, [ticket.id]);
  return { answer: 'IT will look again.', actions: [unbutton], alerts: await queueHelpAlert(q, 'IT_HELP_WAITING', ticket.id, telegramEnabled) };
}

/**
 * /start h_<token> in a private chat: the asker of a team group's ticket opens the private chat IT's answers wait for. The link
 * works only for their Telegram account; anyone else is told it isn't theirs. Returns the waiting answers to send.
 */
export async function helpStart(q: Q, message: TelegramMessage, token: string): Promise<HelpResult> {
  const chatId = String(message.chat.id);
  const [link]: { id: string; ticketId: string; telegramUserId: string }[] = await q.query(`SELECT id, "ticketId", "telegramUserId" FROM help_private_links
    WHERE "tokenHash" = $1 AND "consumedAt" IS NULL AND "expiresAt" > now() FOR UPDATE`, [hash(token)]);
  if (!link) return done([{ op: 'send', chatId, text: 'This link has expired or was already used. IT’s answers wait in the workspace until you open a new one.' }]);
  if (String(link.telegramUserId) !== String(message.from?.id)) return done([{ op: 'send', chatId, text: 'This link isn’t yours. Only the person who asked can read IT’s answer.' }]);
  await q.query(`UPDATE help_private_links SET "consumedAt" = now() WHERE id = $1`, [link.id]);
  // Every open ticket of theirs from a team group now answers here.
  await q.query(`UPDATE help_tickets SET "privateChatId" = $2 WHERE "askerTelegramId" = $1 AND "chatKind" = 'TEAM' AND "privateChatId" IS NULL`, [link.telegramUserId, chatId]);
  const waiting: { id: string; number: number; text: string; last: boolean; status: string }[] = await q.query(`SELECT m.id, t.number, m.text, t.status,
    m."createdAt" = max(m."createdAt") OVER (PARTITION BY t.id) AS last FROM help_messages m JOIN help_tickets t ON t.id = m."ticketId"
    WHERE t."askerTelegramId" = $1 AND m.author = 'IT' AND m.delivery = 'WAITING' ORDER BY m."createdAt"`, [link.telegramUserId]);
  // A question IT waits on starts its 3 business days now that they can read it.
  await q.query(`UPDATE help_tickets SET "waitingSince" = now() WHERE "askerTelegramId" = $1 AND "chatKind" = 'TEAM' AND status = 'WAITING_THEM' AND "waitingSince" IS NULL`, [link.telegramUserId]);
  return done([{ op: 'send', chatId, text: 'Connected. IT’s answers to your help requests come here.' },
    ...waiting.map(row => ({ op: 'send', chatId, text: `IT, about ${ticketNumber(row.number)}:\n\n${row.text ?? ''}`, record: { messageId: row.id },
      keyboard: row.last && row.status === 'WAITING_THEM' ? statusKeyboard(row.number) : undefined }) as HelpAction)]);
}
/** A one-time start link for a team group's asker (hashed, 7 days, their Telegram account only). */
export async function privateLink(q: Q, ticketId: string, telegramUserId: string, botUsername: string) {
  const token = randomBytes(24).toString('base64url');
  await q.query(`INSERT INTO help_private_links ("ticketId", "tokenHash", "telegramUserId", "expiresAt") VALUES ($1, $2, $3, now() + interval '7 days')`, [ticketId, hash(token), telegramUserId]);
  return `https://t.me/${botUsername}?start=h_${token}`;
}

/**
 * Section 69: a message in a group with help on that @mentions one of IT's people (by the username they have, kept current from
 * their own messages, or Telegram naming their account). Nothing else is read. Thanks and greetings keep nothing; something
 * broken opens an urgent ticket; a request an ordinary one; what the rules can't tell goes to Claude (masked text only) when
 * that's on, else becomes an ordinary ticket. More from the same person in the same group within 30 minutes joins their ticket;
 * IT mentioning IT, and the bot, open nothing.
 */
async function mentionIntake(q: Q, message: TelegramMessage, text: string, telegramEnabled: boolean, claudeConnected: boolean): Promise<HelpResult> {
  const from = message.from!;
  // An IT person's current username, from their own messages, so a mention still matches after they change it.
  if (from.username && /^[A-Za-z0-9_]{5,32}$/.test(from.username))
    await q.query(`UPDATE staff_telegram_links SET username = $2 WHERE "chatId" = $1 AND username IS DISTINCT FROM $2`, [String(from.id), from.username]);
  const handles = [...text.matchAll(/@([A-Za-z0-9_]{5,32})/g)].map(found => found[1].toLowerCase());
  const accounts = [...(message.entities ?? []), ...(message.caption_entities ?? [])].filter(entity => entity.type === 'text_mention' && entity.user?.id).map(entity => String(entity.user!.id));
  if (!handles.length && !accounts.length) return NONE;
  const chatId = String(message.chat.id);
  const [group]: Group[] = await q.query(`SELECT id, purpose FROM telegram_groups WHERE "chatId" = $1 AND "unlinkedAt" IS NULL AND "lostAt" IS NULL AND "helpOn" AND purpose IN ${HELP_PURPOSES_SQL}`, [chatId]);
  if (!group) return NONE;
  const set = await settings(q);
  if (!set.mentionsOn) return NONE;
  const it: { chatId: string; username: string | null }[] = await q.query(`SELECT l."chatId", lower(l.username) AS username FROM users u JOIN staff_telegram_links l ON l."userId" = u.id WHERE ${IT_ALERT_RECIPIENTS_SQL}`);
  if (it.some(person => person.chatId === String(from.id))) return NONE;
  if (!it.some(person => accounts.includes(person.chatId) || (!!person.username && handles.includes(person.username)))) return NONE;
  // Section 73: a tag that replies to someone's message. In a group with topics every message replies to the topic's first one;
  // that isn't a reply.
  const replied = message.reply_to_message;
  if (replied && !(message.is_topic_message && replied.message_id === message.message_thread_id))
    return tagIntake(q, message, replied as TelegramMessage, text, it, group, set, telegramEnabled, claudeConnected);
  const [recent]: Ticket[] = await q.query(`SELECT ${COLS} FROM help_tickets
    WHERE "chatId" = $1 AND "askerTelegramId" = $2 AND mentioned AND status IN ('ASKING','WAITING_IT','WAITING_THEM') AND "lastActivityAt" > now() - interval '30 minutes'
    ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE`, [chatId, from.id]);
  if (recent) {
    const reacted = [...(message.message_id ? [{ op: 'react', chatId, messageId: message.message_id } as HelpAction] : []), ...await keep(q, recent, message, 'ASKER', text)];
    // An answer while IT waited for them: back to IT, due again, and IT is told (as a reply would).
    // A thank-you ("thanks, works now") keeps the ticket where it is.
    if (recent.status !== 'WAITING_THEM' || mentionRules(text) === 'NOTHING') return { ...done(reacted), also: true };
    await q.query(`UPDATE help_tickets SET status = 'WAITING_IT', "startedAt" = NULL, "waitingSince" = NULL, "dueAt" = $2, version = version + 1 WHERE id = $1`, [recent.id, addBusinessHours(new Date(), set.answerHours)]);
    return { ...done(reacted, await queueHelpAlert(q, 'IT_HELP_WAITING', recent.id, telegramEnabled)), also: true };
  }
  const verdict = mentionRules(text);
  if (verdict === 'NOTHING') return NONE;
  // The same hourly limit as /it; past it, nothing is kept (and no Claude sorting is spent).
  if (await askedThisHour(q, from.id!) >= set.perHour) return NONE;
  const ticket = await open(q, message, group.purpose === 'TEAM' ? 'TEAM' : 'DEPARTMENT', group.id, text, 'ASKING', 'MENTION');
  await q.query(`UPDATE help_tickets SET mentioned = true WHERE id = $1`, [ticket.id]);
  const kept = await keep(q, ticket, message, 'ASKER', text);
  // A message with a password is never sent to Claude, so it spends no sorting.
  if (verdict === null && secretIn(text) !== 'PASSWORD' && claudeConnected && set.claudeSorts && await reserveHelpSort(q, set.claudeLimit))
    return { ...done([{ op: 'sort', ticketId: ticket.id, text: maskText(text.replace(/@[A-Za-z0-9_]+/g, ' ').trim()) }, ...kept]), also: true };
  const decided = await decideMention(q, ticket.id, verdict ?? 'REQUEST', 'RULES', telegramEnabled);
  return { ...done([...decided.actions, ...kept], decided.alerts), also: true };
}
/** Tickets a person opened (by /it, a mention or tagging someone's message) in the last hour; forwards count apart. */
async function askedThisHour(q: Q, telegramId: number) {
  const [{ count }] = await q.query(`SELECT count(*)::integer AS count FROM help_tickets WHERE coalesce("flaggedByTelegramId", "askerTelegramId") = $1
    AND source IS DISTINCT FROM 'FORWARD' AND "createdAt" > now() - interval '1 hour'`, [telegramId]);
  return count as number;
}
/**
 * Section 73: a message that tags IT as a reply to someone's message. The ticket is for whoever wrote the replied message, the
 * tagger is Flagged by and their words a note. Thanks, or a reply to an IT person's own message, opens nothing; a reply to a
 * message already on an open ticket joins it. A message from a bot, an anonymous admin or a channel can't be the person's,
 * so then the ticket is the tagger's. The word lists read both messages for urgency; Claude only ever gets the tagger's words.
 */
async function tagIntake(q: Q, message: TelegramMessage, replied: TelegramMessage, text: string, it: { chatId: string }[], group: Group,
  set: Awaited<ReturnType<typeof settings>>, telegramEnabled: boolean, claudeConnected: boolean): Promise<HelpResult> {
  const from = { ...message.from!, id: message.from!.id! }, chatId = String(message.chat.id), writer = replied.from;
  const anonymous = !writer || !!writer.is_bot || !!(replied as { sender_chat?: unknown }).sender_chat;
  if (!anonymous && it.some(person => person.chatId === String(writer.id))) return NONE;
  // A tag with nothing but the @name (replying to someone's problem) is a request; only thanks or greetings keep nothing.
  const own = text.replace(/@[A-Za-z0-9_]+/g, ' ').trim() ? mentionRules(text) : 'REQUEST';
  if (own === 'NOTHING') return NONE;
  // A message already on an open ticket: the tagger's words join it.
  const [held]: { ticketId: string }[] = await q.query(`SELECT m."ticketId" FROM help_messages m JOIN help_tickets t ON t.id = m."ticketId"
    WHERE m."telegramChatId" = $1 AND m."telegramMessageId" = $2 AND m.author IN ('ASKER','OTHER') AND t.status IN ('ASKING','WAITING_IT','WAITING_THEM') LIMIT 1`, [chatId, replied.message_id]);
  if (held) {
    const [ticket]: Ticket[] = await q.query(`SELECT ${COLS} FROM help_tickets WHERE id = $1 FOR UPDATE`, [held.ticketId]);
    const kept = await keep(q, ticket, message, 'OTHER', text);
    return { ...done([...(message.message_id ? [{ op: 'react', chatId, messageId: message.message_id } as HelpAction] : []), ...kept]), also: true };
  }
  if (await askedThisHour(q, from.id) >= set.perHour) return NONE;
  const chatKind = group.purpose === 'TEAM' ? 'TEAM' : 'DEPARTMENT';
  if (anonymous) {
    // The tagger's own request, as a plain mention.
    const ticket = await open(q, message, chatKind, group.id, text, 'ASKING', 'MENTION');
    await q.query(`UPDATE help_tickets SET mentioned = true WHERE id = $1`, [ticket.id]);
    const kept = await keep(q, ticket, message, 'ASKER', text);
    const decided = await decideMention(q, ticket.id, own === 'NEEDS_HELP' ? 'NEEDS_HELP' : 'REQUEST', 'RULES', telegramEnabled);
    return { ...done([...decided.actions, ...kept], decided.alerts), also: true };
  }
  const theirs = (replied.text ?? replied.caption ?? '').trim();
  const ticket = await open(q, replied, chatKind, group.id, theirs || text, 'ASKING', 'TAG',
    { asker: writer, askerMessageId: replied.message_id ?? null, flaggedBy: { id: from.id, name: nameOf(from) } });
  await q.query(`UPDATE help_tickets SET mentioned = true, "threadId" = $2 WHERE id = $1`, [ticket.id, message.is_topic_message ? message.message_thread_id ?? null : null]);
  // Their message first, then the tagger's words as a note; the password check runs on both before anything is kept.
  const kept = [...await keep(q, ticket, replied, 'ASKER', theirs), ...await keep(q, ticket, message, 'OTHER', text)];
  const verdicts = [own, mentionRules(theirs)];
  const password = secretIn(text) === 'PASSWORD' || secretIn(theirs) === 'PASSWORD';
  if (verdicts.includes('NEEDS_HELP')) {
    const decided = await decideMention(q, ticket.id, 'NEEDS_HELP', 'RULES', telegramEnabled);
    return { ...done([...decided.actions, ...kept], decided.alerts), also: true };
  }
  if (own === null && !password && claudeConnected && set.claudeSorts && await reserveHelpSort(q, set.claudeLimit))
    return { ...done([{ op: 'sort', ticketId: ticket.id, text: maskText(text.replace(/@[A-Za-z0-9_]+/g, ' ').trim()) }, ...kept]), also: true };
  const decided = await decideMention(q, ticket.id, 'REQUEST', 'RULES', telegramEnabled);
  return { ...done([...decided.actions, ...kept], decided.alerts), also: true };
}
/**
 * Applies a mention's sorting: NOTHING forgets the ticket; NEEDS_HELP makes it urgent (due within 1 of IT's hours; IT is alerted
 * now in IT's hours, else at 8 AM with the morning's others); REQUEST makes it ordinary (usual target, no alert). The bot says
 * IT was told, or the number, as a reply to the message.
 */
export async function decideMention(q: Q, ticketId: string, verdict: 'NEEDS_HELP' | 'REQUEST' | 'NOTHING', sortedBy: 'RULES' | 'CLAUDE', telegramEnabled = true): Promise<HelpResult> {
  const [ticket]: (Ticket & { askerMessageId: string | null; source: string | null; askerName: string | null; flaggedByName: string | null })[] = await q.query(`SELECT id, number, status, kind, "chatId", "chatKind", "threadId", "askerTelegramId", "botMessageId", "privateChatId", "closedAt",
    "suggestedKind", "askerMessageId", source, "askerName", "flaggedByName" FROM help_tickets WHERE id = $1 AND status = 'ASKING' FOR UPDATE`, [ticketId]);
  if (!ticket) return done([]);
  if (verdict === 'NOTHING') { await q.query(`DELETE FROM help_tickets WHERE id = $1`, [ticketId]); return done([]); }
  const urgent = verdict === 'NEEDS_HELP', now = new Date(), set = await settings(q);
  const working = inBusinessHours(now);
  await q.query(`UPDATE help_tickets SET status = 'WAITING_IT', "startedAt" = NULL, urgent = $2, "sortedBy" = $3, "dueAt" = $4, "alertAt" = $5, version = version + 1, "updatedAt" = now() WHERE id = $1`,
    [ticketId, urgent, sortedBy, addBusinessHours(now, urgent ? 1 : set.answerHours), urgent && !working ? addBusinessHours(now, 0) : null]);
  // Urgent: alerted now in IT's hours, else at 8 AM (the sweep). Ordinary: IT_HELP_WAITING, as for /it.
  const alerts = !urgent ? await queueHelpAlert(q, 'IT_HELP_WAITING', ticketId, telegramEnabled) : working ? await queueHelpAlert(q, 'IT_HELP_URGENT', ticketId, telegramEnabled) : [];
  if (urgent && working) await q.query(`UPDATE help_tickets SET "alertedAt" = now() WHERE id = $1`, [ticketId]);
  return done([{ op: 'send', chatId: ticket.chatId, threadId: ticket.threadId ?? undefined, replyTo: ticket.askerMessageId ? Number(ticket.askerMessageId) : undefined, record: { ticketId },
    text: mentionReply(ticket, urgent, working) }], alerts);
}
/** The bot's words for a mention or a tag: IT was told (urgent), or the number; a tag names both people. */
function mentionReply(ticket: { number: number; chatKind: string; source: string | null; askerName: string | null; flaggedByName: string | null }, urgent: boolean, working: boolean) {
  const number = ticketNumber(ticket.number);
  if (ticket.source === 'TAG') {
    const first = ticket.askerName?.split(' ')[0] || 'them', where = ticket.chatKind === 'TEAM' ? `${first} privately` : `${first} here`;
    const opened = `${number} opened for ${ticket.askerName ?? 'them'}${ticket.flaggedByName ? `, flagged by ${ticket.flaggedByName}` : ''}.`;
    return urgent ? working ? `${opened} IT has been notified and will answer ${where}.` : `${opened} IT will see it first thing when they start at 8 AM.` : `${opened} IT will answer ${where}.`;
  }
  const said = urgent ? working ? `IT has been notified (${number}).` : `Got it, ${number}. IT will see it first thing when they start at 8 AM.` : `Got it, ${number}.`;
  // A plain tag is the tagger's own request: the bot suggests replying to the message with the problem next time.
  return ticket.source === 'MENTION' ? `${said} If it’s someone else’s problem, reply to their message when you tag IT, so the request is theirs.` : said;
}
/** Section 73: what connected staff hear in the private chat about asking IT; while private requests are off, that they are. */
export async function privateHelpLine(q: Q) {
  const [row] = await q.query(`SELECT "privateOn" FROM help_settings WHERE id = 1`);
  return row?.privateOn === false ? 'IT requests in this chat are turned off right now. Ask in your team’s group with /it, or ask IT another way.'
   : 'To ask IT for help, send /it and what’s wrong, or forward someone’s message here.';
}
