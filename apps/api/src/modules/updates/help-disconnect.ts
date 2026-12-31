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
// Why a chat was cut off, as IT reads it on each open request: about whoever asked, or whoever forwarded it.
const CUT_OFF = {
  ADMINISTRATOR: ['An administrator disconnected their Telegram', 'An administrator disconnected the Telegram of whoever forwarded this'],
  THEMSELVES: ['They disconnected their Telegram', 'Whoever forwarded this disconnected their Telegram'],
  OTHER_CHAT: ['They connected a different Telegram', 'Whoever forwarded this connected a different Telegram'],
  OTHER_ACCOUNT: ['Their Telegram was connected to another workspace account', 'The Telegram of whoever forwarded this was connected to another workspace account'],
} as const;
const cutOffNote = (why: string) => `${why}, so answers are not sent there any more. Call them or see them in person.`;
/**
 * Sections 92 and 105: a chat that is no longer someone's connection gets no more of IT's answers and can't answer or reopen a request. Its requests
 * stay for IT with no chat (kind NONE, as one added by hand), where answers are notes, and IT forgets whose Telegram it was.
 * One IT forwarded itself (quiet) was never answered there, so it only loses the chat: no note, and it keeps waiting for them.
 * Returns how many open requests stopped being answered there.
 */
export async function cutOffHelpChat(manager: EntityManager, userId: string, chatId: string, why: keyof typeof CUT_OFF): Promise<number> {
  const told: unknown[] = await manager.query(`INSERT INTO help_messages ("ticketId", author, text) SELECT id, 'BOT', CASE WHEN source = 'FORWARD' THEN $3 ELSE $2 END
    FROM help_tickets WHERE ${THEIRS} AND NOT quiet AND status IN ('WAITING_IT', 'WAITING_THEM') RETURNING id`, [chatId, ...CUT_OFF[why].map(cutOffNote)]);
  await manager.query(`UPDATE help_messages SET delivery = NULL WHERE delivery = 'WAITING' AND "ticketId" IN (SELECT id FROM help_tickets WHERE ${THEIRS})`, [chatId]);
  // Nobody can answer in that chat any more, so one waiting for them is IT's turn again (as Back to IT), never closed for no answer.
  const hours = (await manager.query('SELECT "answerHours" FROM help_settings WHERE id = 1') as { answerHours: number }[])[0]?.answerHours ?? 4, now = new Date();
  await manager.query(`UPDATE help_tickets SET status = 'WAITING_IT', "waitingSince" = NULL, "dueAt" = CASE WHEN urgent THEN $2::timestamptz ELSE $3::timestamptz END WHERE ${THEIRS} AND NOT quiet AND status = 'WAITING_THEM'`,
    [chatId, addBusinessHours(now, 1), addBusinessHours(now, hours)]);
  await manager.query(`UPDATE help_tickets SET "chatKind" = 'NONE', "chatId" = NULL, "privateChatId" = NULL, "threadId" = NULL, "botMessageId" = NULL, 
    -- One they forwarded keeps the person with the problem.
    "askerTelegramId" = NULLIF("askerTelegramId"::text, $1)::bigint, "contactTelegramId" = NULLIF("contactTelegramId"::text, $1)::bigint,
    version = version + 1, "updatedAt" = now() WHERE ${THEIRS}`, [chatId]);
  await manager.query('DELETE FROM help_telegram_people WHERE "userId" = $1 OR "telegramId"::text = $2', [userId, chatId]);
  return told.length;
}

/**
 * Section 105: ends someone's own connection (Disconnect), a chat's (/stop), or every one that connecting userId to chatId
 * replaces: their other chat, and another account this chat was connected to. The one they already have stays. Locks every
 * connection first, then the requests, as Secure account does. Returns how many open requests went back to IT.
 */
export async function endConnections(manager: EntityManager, ending: { userId: string } | { chatId: string } | { userId: string; chatId: string }): Promise<number> {
  const userId = 'userId' in ending ? ending.userId : null, chatId = 'chatId' in ending ? ending.chatId : null, connecting = !!userId && !!chatId;
  const links = (await manager.query('SELECT "userId", "chatId" FROM staff_telegram_links WHERE "userId" = $1 OR "chatId" = $2 ORDER BY "userId" FOR UPDATE', [userId, chatId]) as { userId: string; chatId: string }[])
    .filter(link => !connecting || link.userId !== userId || link.chatId !== chatId);
  for (const link of links) await manager.query(`SELECT 1 FROM help_tickets WHERE ${THEIRS} ORDER BY id FOR UPDATE`, [link.chatId]);
  let open = 0;
  for (const link of links) {
    await manager.query('DELETE FROM staff_telegram_links WHERE "userId" = $1', [link.userId]);
    open += await cutOffHelpChat(manager, link.userId, link.chatId, !connecting ? 'THEMSELVES' : link.userId === userId ? 'OTHER_CHAT' : 'OTHER_ACCOUNT');
  }
  return open;
}
