import type { EntityManager } from 'typeorm';
import { addBusinessHours } from './help-hours';

// Requests answered privately in someone's connected chat: whoever forwarded one gets its answers, else whoever asked (as COLS in
// help-intake.ts). One someone else forwarded about them stays, and so does one from a department group, answered in that group.
const THEIRS = `"chatKind" IN ('PRIVATE', 'TEAM') AND ("chatId" = $1 OR "privateChatId" = $1 OR coalesce("contactTelegramId", "askerTelegramId")::text = $1)`;

/** The chat someone's Telegram connection uses, with its help requests locked: before the person's row, as the bot takes them. */
export async function lockHelpChat(manager: EntityManager, userId: string): Promise<string | null> {
  const [link] = await manager.query('SELECT "chatId" FROM staff_telegram_links WHERE "userId" = $1 FOR UPDATE', [userId]) as { chatId: string }[];
  if (link) await manager.query(`SELECT 1 FROM help_tickets WHERE ${THEIRS} ORDER BY id FOR UPDATE`, [link.chatId]);
  return link?.chatId ?? null;
}
/**
 * Section 92: a chat an administrator disconnected gets no more of IT's answers and can't answer or reopen a request. Its requests
 * stay for IT with no chat (kind NONE, as one added by hand), where answers are notes, and IT forgets whose Telegram it was.
 */
export async function cutOffHelpChat(manager: EntityManager, userId: string, chatId: string) {
  await manager.query(`INSERT INTO help_messages ("ticketId", author, text) SELECT id, 'BOT', 'An administrator disconnected their Telegram, so answers are not sent there any more. Call them or see them in person.'
    FROM help_tickets WHERE ${THEIRS} AND status IN ('WAITING_IT', 'WAITING_THEM')`, [chatId]);
  await manager.query(`UPDATE help_messages SET delivery = NULL WHERE delivery = 'WAITING' AND "ticketId" IN (SELECT id FROM help_tickets WHERE ${THEIRS})`, [chatId]);
  // Nobody can answer in that chat any more, so one waiting for them is IT's turn again (as Back to IT), never closed for no answer.
  const hours = (await manager.query('SELECT "answerHours" FROM help_settings WHERE id = 1') as { answerHours: number }[])[0]?.answerHours ?? 4, now = new Date();
  await manager.query(`UPDATE help_tickets SET status = 'WAITING_IT', "waitingSince" = NULL, "dueAt" = CASE WHEN urgent THEN $2::timestamptz ELSE $3::timestamptz END WHERE ${THEIRS} AND status = 'WAITING_THEM'`,
    [chatId, addBusinessHours(now, 1), addBusinessHours(now, hours)]);
  await manager.query(`UPDATE help_tickets SET "chatKind" = 'NONE', "chatId" = NULL, "privateChatId" = NULL, "threadId" = NULL, "botMessageId" = NULL, 
    -- One they forwarded keeps the person with the problem.
    "askerTelegramId" = NULLIF("askerTelegramId"::text, $1)::bigint, "contactTelegramId" = NULLIF("contactTelegramId"::text, $1)::bigint,
    version = version + 1, "updatedAt" = now() WHERE ${THEIRS}`, [chatId]);
  await manager.query('DELETE FROM help_telegram_people WHERE "userId" = $1 OR "telegramId"::text = $2', [userId, chatId]);
}
