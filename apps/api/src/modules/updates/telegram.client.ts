import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** A group or private message as the bot reads it. Section 50 reads claim reports from groups: captions, photos, replies and albums. */
/** The largest PDF from Telegram kept for a claim report: what the BFF can pass so it can be opened (section 50). */
export const MAX_TELEGRAM_PDF_BYTES = 4_000_000;
export interface TelegramMessage {
 message_id?: number; date?: number; text?: string; caption?: string; media_group_id?: string;
 /** A group upgraded to a supergroup gets a new id: the old chat names the new one, and the new one the old (section 50). */
 migrate_to_chat_id?: number; migrate_from_chat_id?: number;
 chat: { id: number; type: string; title?: string };
 from?: { id?: number; username?: string; first_name?: string; last_name?: string; is_bot?: boolean };
 photo?: { file_id: string; file_unique_id: string; width?: number; height?: number; file_size?: number }[];
 /** A file sent as a document; only PDFs are kept for claim reports (section 50). */
 document?: { file_id: string; file_unique_id: string; mime_type?: string; file_name?: string; file_size?: number };
 reply_to_message?: Omit<TelegramMessage, 'reply_to_message'>;
 /** In a group with topics, every message in a topic carries the topic (message_thread_id) and replies to its first message. */
 is_topic_message?: boolean; message_thread_id?: number;
 /** The service message that opened a topic. */
 forum_topic_created?: { name?: string };
}
export interface TelegramUpdate {
 update_id: number;
 message?: TelegramMessage;
 /** The bot was added to a group or removed from it (section 50: a group shows in Groups and keywords once the bot is added). */
 my_chat_member?: { chat: { id: number; type: string; title?: string }; new_chat_member?: { status?: string } };
}
/** A failure reduced to a safe code. Bot tokens appear in request URLs, so raw errors are never logged or returned. */
export class TelegramError extends Error {
 constructor(readonly code: string) { super(code); }
}
const REQUEST_TIMEOUT_MS = 10000;
/** Failures no retry fixes: the bot was removed or blocked, Telegram refused the request, or the bot isn't set up. */
export const TELEGRAM_FINAL = new Set(['FORBIDDEN', 'REJECTED', 'DISABLED']);

/** Minimal Telegram Bot API client: read Start messages and send plain-text messages. */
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
 private async call<T>(method: string, body: Record<string, unknown>): Promise<T> {
  if (!this.token) throw new TelegramError('DISABLED');
  let response: Response;
  try {
   response = await fetch(`${this.base}/bot${this.token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), redirect: 'error' });
  } catch (error) { throw new TelegramError(error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK'); }
  const data = await response.json().catch(() => null) as { ok?: boolean; result?: T } | null;
  if (response.ok && data?.ok) return data.result as T;
  // 403: the user blocked the bot or never started it. 429: rate limited. Others are generic.
  throw new TelegramError(response.status === 403 ? 'FORBIDDEN' : response.status === 429 ? 'RATE_LIMITED' : response.status >= 500 ? 'SERVER' : 'REJECTED');
 }
 getUpdates(offset: number, limit: number) { return this.call<TelegramUpdate[]>('getUpdates', { offset, timeout: 0, limit, allowed_updates: ['message', 'my_chat_member'] }); }
 /** A photo sent in a claim report (section 50), fetched when the claims manager opens it or adds it to a claim. */
 async downloadFile(fileId: string, maxBytes = 20_000_000): Promise<Buffer> {
  const file = await this.call<{ file_path?: string; file_size?: number }>('getFile', { file_id: fileId });
  if (!file.file_path || file.file_size === undefined || file.file_size > maxBytes) throw new TelegramError('TOO_LARGE');
  let response: Response;
  try { response = await fetch(`${this.base}/file/bot${this.token}/${file.file_path}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), redirect: 'error' }); }
  catch (error) { throw new TelegramError(error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK'); }
  if (!response.ok) throw new TelegramError(response.status >= 500 ? 'SERVER' : 'REJECTED');
  try { return Buffer.from(await response.arrayBuffer()); }
  catch (error) { throw new TelegramError(error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK'); }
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
 /** Deletes a message the bot sent; Telegram allows it in groups for 48 hours (team announcements taken back). */
 deleteMessage(chatId: string, messageId: string) { return this.call<boolean>('deleteMessage', { chat_id: chatId, message_id: Number(messageId) }); }
}
