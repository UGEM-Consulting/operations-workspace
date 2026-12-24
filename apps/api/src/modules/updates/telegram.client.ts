import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MessageReason } from '../../common/delivery-reasons';

/** A group or private message as the bot reads it. Section 50 reads claim reports from groups: captions, photos, replies and albums. */
/** The largest PDF from Telegram kept for a claim report: what the BFF can pass so it can be opened (section 50). */
export const MAX_TELEGRAM_PDF_BYTES = 4_000_000;
/** Telegram's limit for a file a bot fetches: a larger video is never fetched, and the group is told (section 54). */
export const MAX_TELEGRAM_VIDEO_BYTES = 20 * 1024 * 1024;
/** A video sent as a video or as a round video message (section 54). */
export interface TelegramVideo { file_id: string; file_unique_id: string; duration?: number; mime_type?: string; file_name?: string; file_size?: number }
export interface TelegramMessage {
 message_id?: number; date?: number; text?: string; caption?: string; media_group_id?: string;
 /** A group upgraded to a supergroup gets a new id: the old chat names the new one, and the new one the old (section 50). */
 migrate_to_chat_id?: number; migrate_from_chat_id?: number;
 /** Section 70: a forwarded message (Telegram fills one of these); Claude is told it was forwarded, never from whom. */
 forward_origin?: unknown; forward_date?: number; forward_from?: unknown; forward_from_chat?: unknown;
 chat: { id: number; type: string; title?: string };
 from?: { id?: number; username?: string; first_name?: string; last_name?: string; is_bot?: boolean; language_code?: string };
 photo?: { file_id: string; file_unique_id: string; width?: number; height?: number; file_size?: number }[];
 /** A file sent as a document; only PDFs are kept for claim reports (section 50). */
 document?: { file_id: string; file_unique_id: string; mime_type?: string; file_name?: string; file_size?: number };
 /** A video, and a round video message (section 54); a video sent as a file is a document of a video type. */
 video?: TelegramVideo; video_note?: TelegramVideo;
 /** A GIF: Telegram also fills document with an MP4 of it. Never kept as a video. */
 animation?: TelegramVideo;
 reply_to_message?: Omit<TelegramMessage, 'reply_to_message'>;
 /** A service message: someone pinned a message (section 53 notices the bot's own pin). */
 pinned_message?: { message_id?: number };
 /** In a group with topics, every message in a topic carries the topic (message_thread_id) and replies to its first message. */
 is_topic_message?: boolean; message_thread_id?: number;
 /** Mentions in the text (section 69): a text_mention names someone with no username by their account. */
 entities?: { type: string; offset: number; length: number; user?: { id: number } }[];
 caption_entities?: { type: string; offset: number; length: number; user?: { id: number } }[];
 /** The service message that opened a topic. */
 forum_topic_created?: { name?: string };
}
export interface TelegramUpdate {
 update_id: number;
 message?: TelegramMessage;
 /** The bot was added to a group or removed from it (section 50: a group shows in Groups and keywords once the bot is added). */
 my_chat_member?: { chat: { id: number; type: string; title?: string }; new_chat_member?: { status?: string } };
 /** A tap on one of the bot's buttons (section 53): who tapped, the message it was on and the button's data. */
 callback_query?: CallbackQuery;
}
export interface CallbackQuery { id: string; data?: string; from: NonNullable<TelegramMessage['from']>; message?: { message_id: number; chat: { id: number; type: string } } }
/** A button that sends its data back to the bot when tapped (section 53's questions). */
/** A tap button, or (section 69) a link button: Telegram takes either in one keyboard. */
export interface CallbackButton { text: string; callback_data?: string; url?: string }
/** What the bot sends or edits in a group: plain text, or Telegram HTML when html is set (every value escaped by the caller). */
export interface OutMessage { text: string; html?: boolean; keyboard?: CallbackButton[][]; threadId?: number; replyTo?: number }
/** Escapes text for Telegram's HTML. */
export const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** A failure reduced to a safe code. Bot tokens appear in request URLs, so raw errors are never logged or returned. */
export class TelegramError extends Error {
 /** retryAfter: the seconds Telegram asks to wait after a rate limit (its parameters.retry_after), when it says. */
 constructor(readonly code: MessageReason, readonly retryAfter?: number) { super(code); }
}
const REQUEST_TIMEOUT_MS = 10000;
/** How long a waiting read asks Telegram to hold the request open when nothing is new (section 53: taps answered at once). */
export const LONG_POLL_SECONDS = 25;
/** Failures no retry fixes: the bot was removed or blocked, Telegram refused the request, or the bot isn't set up. */
export const TELEGRAM_FINAL = new Set(['FORBIDDEN', 'REJECTED', 'DISABLED']);
/** The updates the bot asks for: messages, being added to or removed from a group, and taps on its buttons (section 53). */
const UPDATE_KINDS = ['message', 'my_chat_member', 'callback_query'];

/** Minimal Telegram Bot API client: read updates, send and change messages, answer taps, react and pin. */
@Injectable()
export class TelegramClient {
 private readonly token: string | null;
 readonly botUsername: string | null;
 private readonly base: string;
 constructor(config: ConfigService) {
  const enabled = config.get('TELEGRAM_DELIVERY') === 'bot';
  this.token = enabled ? config.get<string>('TELEGRAM_BOT_TOKEN') ?? null : null;
  this.botUsername = enabled ? config.get<string>('TELEGRAM_BOT_USERNAME') ?? null : null;
  this.base = config.get<string>('TELEGRAM_API_BASE') ?? 'https://api.telegram.org';
 }
 get enabled() { return this.token !== null && this.botUsername !== null; }
 /** The bot's id: the number before the colon in its token, which is not secret (it's in every update the bot sends). */
 get botId(): string | null { return this.token?.split(':')[0] ?? null; }
 private async call<T>(method: string, body: Record<string, unknown>, timeoutMs = REQUEST_TIMEOUT_MS, stop?: AbortSignal): Promise<T> {
  if (!this.token) throw new TelegramError('DISABLED');
  let response: Response;
  try {
   response = await fetch(`${this.base}/bot${this.token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body), signal: stop ? AbortSignal.any([AbortSignal.timeout(timeoutMs), stop]) : AbortSignal.timeout(timeoutMs), redirect: 'error' });
  } catch (error) { throw new TelegramError(error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK'); }
  const data = await response.json().catch(() => null) as { ok?: boolean; result?: T } | null;
  if (response.ok && data?.ok) return data.result as T;
  // 403: the user blocked the bot or never started it. 429: rate limited. Others are generic.
  // 409 on getUpdates: another read for this bot is open (a waiting read and a check at the same moment). An edit that changes
  // nothing is NOT_MODIFIED, which callers treat as done; a message someone deleted is NOT_FOUND.
  const description = String((data as { description?: unknown } | null)?.description ?? '');
  const retryAfter = Number((data as { parameters?: { retry_after?: unknown } } | null)?.parameters?.retry_after) || undefined;
  throw new TelegramError(response.status === 403 ? 'FORBIDDEN' : response.status === 429 ? 'RATE_LIMITED' : response.status === 409 ? 'CONFLICT' : response.status >= 500 ? 'SERVER'
   : /message is not modified/i.test(description) ? 'NOT_MODIFIED'
   // A file larger than a bot may fetch (section 54): Telegram refuses getFile with "file is too big".
   : method === 'getFile' && /file is too big/i.test(description) ? 'TOO_LARGE'
   // Only the claims bot's edits and pins read a deleted message apart; everything else (an announcement taken back) keeps REJECTED.
   : ['editMessageText', 'pinChatMessage'].includes(method) && /message (to \w+ )?not found/i.test(description) ? 'NOT_FOUND' : 'REJECTED', retryAfter);
 }
 getUpdates(offset: number, limit: number) { return this.call<TelegramUpdate[]>('getUpdates', { offset, timeout: 0, limit, allowed_updates: UPDATE_KINDS }); }
 /**
  * Waits up to LONG_POLL_SECONDS for anything past offset (section 53, so a tap is answered at once). It asks with the stored
  * position, so it confirms nothing that wasn't confirmed already; the caller then reads under the poll lock. stop ends it at shutdown.
  */
 async waitForUpdates(offset: number, stop?: AbortSignal) {
  const found = await this.call<TelegramUpdate[]>('getUpdates', { offset, timeout: LONG_POLL_SECONDS, limit: 1, allowed_updates: UPDATE_KINDS }, (LONG_POLL_SECONDS + 10) * 1000, stop);
  return found.length > 0;
 }
 /** A photo sent in a claim report (section 50), fetched when the claims manager opens it or adds it to a claim. */
 async downloadFile(fileId: string, maxBytes = MAX_TELEGRAM_VIDEO_BYTES, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Buffer> {
  const file = await this.call<{ file_path?: string; file_size?: number }>('getFile', { file_id: fileId });
  if (file.file_size !== undefined && file.file_size > maxBytes) throw new TelegramError('TOO_LARGE');
  if (!file.file_path) throw new TelegramError('REJECTED');
  let response: Response;
  try { response = await fetch(`${this.base}/file/bot${this.token}/${file.file_path}`, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error' }); }
  catch (error) { throw new TelegramError(error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK'); }
  if (!response.ok) throw new TelegramError(response.status >= 500 ? 'SERVER' : 'REJECTED');
  // A size Telegram didn't give is checked as it arrives: never more than the limit is held in memory.
  if (Number(response.headers.get('content-length') ?? 0) > maxBytes) { await response.body?.cancel().catch(() => undefined); throw new TelegramError('TOO_LARGE'); }
  const parts: Buffer[] = [];
  let size = 0;
  try {
   const reader = response.body?.getReader();
   for (let chunk = await reader?.read(); reader && chunk && !chunk.done; chunk = await reader.read()) {
    size += chunk.value.length;
    if (size > maxBytes) { await reader.cancel().catch(() => undefined); throw new TelegramError('TOO_LARGE'); }
    parts.push(Buffer.from(chunk.value));
   }
  } catch (error) {
   if (error instanceof TelegramError) throw error;
   throw new TelegramError(error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK');
  }
  return Buffer.concat(parts);
 }
 /** Plain text, and optionally one button that opens a link (driver reminders), in a group's topic when given. */
 sendMessage(chatId: string, text: string, button?: { text: string; url: string }, threadId?: number) {
  return this.call<{ message_id?: number }>('sendMessage', { chat_id: chatId, text, link_preview_options: { is_disabled: true }, ...(button ? { reply_markup: { inline_keyboard: [[button]] } } : {}),
   ...(threadId ? { message_thread_id: threadId } : {}) });
 }
 /** Text with Telegram's HTML (bold names; every value escaped by the caller) and rows of link buttons (the onboarding group). */
 sendHtml(chatId: string, html: string, keyboard: { text: string; url: string }[][]) {
  return this.call<{ message_id?: number }>('sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...(keyboard.length ? { reply_markup: { inline_keyboard: keyboard } } : {}) });
 }
 /** A message with buttons, or HTML, in a group's topic and as a reply when given (section 53). */
 send(chatId: string, message: OutMessage) {
  return this.call<{ message_id?: number }>('sendMessage', { chat_id: chatId, text: message.text, link_preview_options: { is_disabled: true }, ...(message.html ? { parse_mode: 'HTML' } : {}),
   ...(message.keyboard?.length ? { reply_markup: { inline_keyboard: message.keyboard } } : {}), ...(message.threadId ? { message_thread_id: message.threadId } : {}),
   ...(message.replyTo ? { reply_parameters: { message_id: message.replyTo, allow_sending_without_reply: true } } : {}) });
 }
 /**
  * Section 69: a question whose answer must be a reply to it (Telegram opens the reply box for the person it replies to only), so
  * the bot can read the answer without reading anything else in the group.
  */
 sendForceReply(chatId: string, text: string, replyTo?: number, threadId?: number) {
  return this.call<{ message_id?: number }>('sendMessage', { chat_id: chatId, text, link_preview_options: { is_disabled: true }, reply_markup: { force_reply: true, selective: true },
   ...(threadId ? { message_thread_id: threadId } : {}), ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}) });
 }
 /** Changes a message the bot sent: its words and buttons (none takes the buttons off). An edit makes no sound in the group. */
 edit(chatId: string, messageId: number, message: OutMessage) {
  return this.call<unknown>('editMessageText', { chat_id: chatId, message_id: messageId, text: message.text, link_preview_options: { is_disabled: true }, ...(message.html ? { parse_mode: 'HTML' } : {}),
   reply_markup: { inline_keyboard: message.keyboard ?? [] } });
 }
 /** Section 69: takes a message's buttons off (or changes them) and keeps its words. */
 editButtons(chatId: string, messageId: number, keyboard: { text: string; callback_data?: string; url?: string }[][]) {
  return this.call<unknown>('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: keyboard } });
 }
 /** Answers a tap, so the button stops spinning; the text shows briefly to whoever tapped. */
 answerTap(callbackId: string, text?: string) { return this.call<boolean>('answerCallbackQuery', { callback_query_id: callbackId, ...(text ? { text } : {}) }); }
 /** A 👍 on a message: it was added to a report, without another message in the group. */
 react(chatId: string, messageId: number) { return this.call<boolean>('setMessageReaction', { chat_id: chatId, message_id: messageId, reaction: [{ type: 'emoji', emoji: '👍' }] }); }
 /** Pins a message without a notification sound; Telegram allows it only when the bot is an admin allowed to pin. */
 pin(chatId: string, messageId: number) { return this.call<boolean>('pinChatMessage', { chat_id: chatId, message_id: messageId, disable_notification: true }); }
 /** Deletes a message the bot sent; Telegram allows it in groups for 48 hours (team announcements taken back). */
 deleteMessage(chatId: string, messageId: string) { return this.call<boolean>('deleteMessage', { chat_id: chatId, message_id: Number(messageId) }); }
}
