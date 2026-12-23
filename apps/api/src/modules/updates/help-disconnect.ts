import type { EntityManager } from 'typeorm';

// Requests answered privately in someone's connected chat. One from a department group stays: it is answered in that group.
const THEIRS = `"chatKind" IN ('PRIVATE', 'TEAM') AND ("chatId" = $1 OR "privateChatId" = $1 OR $1 IN ("askerTelegramId"::text, "contactTelegramId"::text))`;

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
  await manager.query(`UPDATE help_tickets SET "chatKind" = 'NONE', "chatId" = NULL, "privateChatId" = NULL, "threadId" = NULL, "botMessageId" = NULL, 
    -- One they forwarded keeps the person with the problem.
    "askerTelegramId" = NULLIF("askerTelegramId"::text, $1)::bigint, "contactTelegramId" = NULLIF("contactTelegramId"::text, $1)::bigint,
    version = version + 1, "updatedAt" = now() WHERE ${THEIRS}`, [chatId]);
  await manager.query('DELETE FROM help_telegram_people WHERE "userId" = $1 OR "telegramId"::text = $2', [userId, chatId]);
}
