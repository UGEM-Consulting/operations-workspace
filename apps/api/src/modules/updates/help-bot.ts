import { Injectable, Logger, Optional } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { decideMention, type HelpAction } from './help-intake';
import { SIGN_UP_LINK_REPLY } from './help-words';
import { ALERT_GAP_MS, decidePossible } from './help-keywords';
import { ClaudeClient } from './claude';
import { TelegramClient, TelegramError } from './telegram.client';

/**
 * Section 69: carries out the help bot's messages after the update that asked for them committed (help-intake.ts), and IT's
 * answers sent from the workspace. It records the bot's message numbers so replies to them find their ticket. A failure never
 * undoes what was saved: an IT answer that couldn't be sent is marked FAILED on the ticket.
 */
/** A Telegram code, a PostgreSQL error code, or FAILED: never a message, text or address. */
/** Section 74: keyword checks sent to Claude at once (each up to its 10-second timeout). */
const JUDGES_AT_ONCE = 3;
const safeCode = (error: unknown) => error instanceof TelegramError ? error.code
  : typeof (error as { code?: unknown })?.code === 'string' && /^[0-9A-Z]{5}$/.test((error as { code: string }).code) ? (error as { code: string }).code : 'FAILED';

@Injectable()
export class HelpBot {
  private readonly logger = new Logger('HelpBot');
  constructor(private readonly db: DataSource, private readonly telegram: TelegramClient, @Optional() private readonly claude?: ClaudeClient, @Optional() private readonly moduleRef?: ModuleRef) {}
  get claudeConnected() { return !!this.claude?.connected; }
  /** Section 74: Settings' Try a message asks Claude as the bot would. */
  judge(text: string) { return this.claude ? this.claude.judgeHelp(text) : Promise.resolve({ fallback: 'ERROR' as const }); }
  /** IT's alerts queued by the bot's own decisions, sent after they commit (NotificationsService sends them; its sweeper retries). */
  async dispatch(ids: string[]) {
    if (!ids.length) return;
    const { NotificationsService } = await import('./notifications.service');
    this.moduleRef?.get(NotificationsService, { strict: false }).dispatch(ids);
  }
  get enabled() { return this.telegram.enabled; }
  get botUsername() { return this.telegram.botUsername; }
  // Claude's sortings run apart (up to its timeout each), so a password to delete or a tap never waits for them.
  private sorting: Promise<void> = Promise.resolve();
  // Section 74: keyword checks in their own queue, up to JUDGES_AT_ONCE at a time, so an outage's many messages never hold up
  // mention sorting or one another past the 5 minutes after which a card is decided without Claude.
  private judging = 0;
  private readonly waitingJudges: (() => void)[] = [];
  private judges = new Set<Promise<void>>();
  idle() { return Promise.all([this.sorting, ...this.judges]).then(() => undefined); }
  private queueJudge(action: Extract<HelpAction, { op: 'judge' }>) {
    const run = (async () => {
      if (this.judging >= JUDGES_AT_ONCE) await new Promise<void>(resolve => this.waitingJudges.push(resolve));
      this.judging++;
      try { await this.one(action); }
      catch (error) { this.logger.warn(`Help bot judge failed: ${safeCode(error)}`); }
      finally { this.judging--; this.waitingJudges.shift()?.(); }
    })();
    this.judges.add(run); void run.finally(() => this.judges.delete(run));
  }
  async run(actions: HelpAction[]) {
    for (const action of actions) {
      // A failed sorting is logged with a safe code like the others (the sweep makes the ticket ordinary after 5 minutes).
      if (action.op === 'judge') { this.queueJudge(action); continue; }
      if (action.op === 'sort') { this.sorting = this.sorting.then(() => this.one(action)).catch(error => this.logger.warn(`Help bot sort failed: ${safeCode(error)}`)); continue; }
      try { await this.one(action); }
      catch (error) { this.logger.warn(`Help bot ${action.op} failed: ${safeCode(error)}`); }
    }
  }
  private async one(action: HelpAction) {
    if (action.op === 'sort') {
      // Claude sorts a mention the rules couldn't, from its masked text; without an answer it becomes an ordinary ticket.
      const answer = this.claude && action.text ? await this.claude.sortHelp(action.text) : { fallback: 'ERROR' as const };
      const decided = await this.db.transaction(em => decideMention(em, action.ticketId, 'verdict' in answer ? answer.verdict : 'REQUEST', 'verdict' in answer ? 'CLAUDE' : 'RULES', this.telegram.enabled));
      await this.run(decided.actions);
      await this.dispatch(decided.alerts);
      return;
    }
    if (action.op === 'judge') {
      // Section 74: Claude judges a group message with a problem word; without an answer section 69's words decide.
      // A check that waited in the queue past the sweep's 5 minutes finds the card already decided: Claude isn't asked (or paid).
      const [checking] = await this.db.query(`SELECT 1 FROM help_possible WHERE id = $1 AND status = 'CHECKING'`, [action.possibleId]);
      if (!checking) return;
      const answer = this.claude && action.text ? await this.claude.judgeHelp(action.text) : { fallback: 'ERROR' as const };
      const decided = await this.db.transaction(em => decidePossible(em, action.possibleId, answer, this.telegram.enabled));
      await this.dispatch(decided.alerts);
      for (const next of decided.actions) await this.one(next);
      return;
    }
    if (action.op === 'later') { setTimeout(() => void this.dispatch(action.ids).catch(() => undefined), ALERT_GAP_MS).unref(); return; }
    if (action.op === 'answer') { await this.telegram.answerTap(action.callbackId, action.text ?? undefined); return; }
    if (action.op === 'buttons') { await this.telegram.editButtons(action.chatId, action.messageId, action.keyboard); return; }
    if (action.op === 'react') { await this.telegram.react(action.chatId, action.messageId); return; }
    if (action.op === 'edit') { await this.telegram.edit(action.chatId, action.messageId, { text: action.text, keyboard: action.keyboard ?? [] }); return; }
    // Section 73: the ticket's own message, looked up now, since the queue may only just have sent it (forwards that arrive together).
    if (action.op === 'editTicket') {
      const [row] = await this.db.query(`SELECT "chatId", "botMessageId" FROM help_tickets WHERE id = $1`, [action.ticketId]);
      if (row?.botMessageId && row.chatId) await this.telegram.edit(row.chatId, Number(row.botMessageId), { text: action.text, keyboard: action.keyboard ?? [] });
      return;
    }
    if (action.op === 'delete') {
      try { await this.telegram.deleteMessage(action.chatId, String(action.messageId)); }
      catch {
        // The bot can't delete there (not an admin): it never points at the message in the group. IT is told on the ticket, and
        // the sender privately when they connected Telegram.
        if (action.ticketId) await this.db.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'BOT', $2)`, [action.ticketId, action.link
          ? 'A message here was a sign-up link and the bot couldn’t delete it from the chat. Ask them, or a group admin, to delete it, and the administrator to cancel the link and share a new one.'
          : 'A message here looked like a password and the bot couldn’t delete it from the chat. Ask them, or a group admin, to delete it, and have the password changed.']);
        if (action.privateChatId) await this.telegram.sendMessage(action.privateChatId, action.link ? 'A message you sent IT was a sign-up link, and the bot couldn’t delete it from the group. Please delete it there, and ask the administrator to cancel it and share a new one.'
          : 'A message you sent IT looked like a password, and the bot couldn’t delete it from the group. Please delete it there and change that password.').catch(() => undefined);
        return;
      }
      // Only once it is gone: a link that still works is never pointed at.
      if (action.link) await this.telegram.send(action.chatId, { text: SIGN_UP_LINK_REPLY, threadId: action.link.threadId }).catch(() => undefined);
      return;
    }
    let sent: { message_id?: number };
    try {
      sent = action.forceReply
        ? await this.telegram.sendForceReply(action.chatId, action.text, action.replyTo, action.threadId)
        : await this.telegram.send(action.chatId, { text: action.text, keyboard: action.keyboard, replyTo: action.replyTo, threadId: action.threadId });
    } catch (error) {
      if (action.record && 'messageId' in action.record) await this.db.query(`UPDATE help_messages SET delivery = 'FAILED' WHERE id = $1`, [action.record.messageId]);
      throw error;
    }
    if (!sent.message_id || !action.record) return;
    if ('ticketId' in action.record) await this.db.query(`UPDATE help_tickets SET "botMessageId" = $2 WHERE id = $1`, [action.record.ticketId, sent.message_id]);
    // The chat is kept with the number: Telegram numbers messages per chat, so a reply is matched by both.
    else await this.db.query(`UPDATE help_messages SET "telegramMessageId" = $2, "telegramChatId" = $3, delivery = CASE WHEN author = 'IT' THEN 'SENT' ELSE delivery END WHERE id = $1`,
      [action.record.messageId, sent.message_id, action.chatId]);
  }
}
