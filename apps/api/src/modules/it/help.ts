import { BadRequestException, BeforeApplicationShutdown, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, OnApplicationBootstrap, Param,
  ParseUUIDPipe, Patch, PayloadTooLargeException, Post, Query, Req, Res, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDate, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import type { Response } from 'express';
import { DataSource, type EntityManager } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { canOpenMemberPage, Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { cleanJpeg } from '../documents/images';
import { inspectPdf } from '../documents/certificate';
import { JOB_RULES, noteJobFailure, trackJob } from '../health/job-runs';
import { onboardingLimit } from '../onboarding/rate-limit';
import { NoSsn } from '../safety/pii';
import { Role, User, UserStatus } from '../users/user.entity';
import { HelpBot } from '../updates/help-bot';
import { addBusinessHours, businessDaysPassed } from '../updates/help-hours';
import { HELP_PURPOSES, HELP_PURPOSES_SQL, type GroupPurpose } from '../updates/groups';
import { decideMention, forwardText, privateHelpLine, privateLink, queueHelpAlert, statusKeyboard, ticketNumber, ticketText, type HelpAction } from '../updates/help-intake';
import { ANSWERS_ARE_NOTES_SQL, HELP_KINDS, secretIn } from '../updates/help-words';
import { checkedProblemWords } from '../updates/help-keywords';
import { HelpPossibleService } from './help-possible';
import { MAX_TELEGRAM_PDF_BYTES, TelegramClient } from '../updates/telegram.client';

/** Section 69: IT's side of help requests from Telegram. IT and administrators work them; the GM reads them, as IT tasks. */
const READERS = [Role.SYSTEM_ADMIN, Role.IT_SPECIALIST, Role.GENERAL_MANAGER];
const WRITERS = [Role.SYSTEM_ADMIN, Role.IT_SPECIALIST];
const CLOSE_HOW = ['FIXED', 'NOT_IT', 'NOTHING', 'MANAGER'] as const;
const LINK_KINDS = { SETUP: 'it_onboarding_requests', REMOVAL: 'it_removal_requests', ACCOUNT: 'it_account_requests', SEAT: 'load_board_seat_requests' } as const;

export class HelpReplyDto {
  @IsInt() @Min(1) version!: number;
  // Words, never only spaces ("IT: " alone would be posted).
  @IsString() @Matches(/\S/, { message: 'Write an answer.' }) @MaxLength(2000) @NoSsn() text!: string;
  @IsIn(['SEND', 'WAIT', 'NOTE']) mode!: 'SEND' | 'WAIT' | 'NOTE';
  // Section 73: a note that IT answered them directly (a ticket IT forwarded, or added by hand); it counts as the first answer.
  @IsOptional() @IsBoolean() direct?: boolean;
}
export class HelpCloseDto {
  @IsInt() @Min(1) version!: number; @IsIn(CLOSE_HOW) how!: (typeof CLOSE_HOW)[number];
  // Section 73: whether to tell them in Telegram; omitted (an older page) tells them, as before.
  @IsOptional() @IsBoolean() tell?: boolean;
}
const ASKED_HOW = ['TELEGRAM', 'CALL', 'PERSON', 'EMAIL', 'OTHER'] as const;
/** Section 73: a request IT adds by hand (a call, in person, an email, a message IT didn't forward). Nobody is messaged. */
export class HelpCreateDto {
  @IsOptional() @IsUUID() memberId?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsString() @Matches(/\S/) @MaxLength(120) @NoSsn() name?: string;
  @IsIn(ASKED_HOW) askedHow!: (typeof ASKED_HOW)[number];
  @IsOptional() @Type(() => Date) @IsDate() askedAt?: Date;
  @IsIn(HELP_KINDS) kind!: (typeof HELP_KINDS)[number];
  @IsString() @Matches(/\S/, { message: 'Write what happened.' }) @MaxLength(2000) @NoSsn() text!: string;
  @IsBoolean() urgent!: boolean;
  @IsBoolean() fixed!: boolean;
}
/** Section 73: the people picker's search, checked like other suggest boxes (one string, trimmed, at most 60 characters). */
export class HelpPeopleDto { @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(60) q!: string; }
/** Section 73: To do or In progress on the board (both wait for IT; In progress records that IT started). */
export class HelpMoveDto { @IsInt() @Min(1) version!: number; @IsIn(['TODO', 'IN_PROGRESS']) to!: 'TODO' | 'IN_PROGRESS'; }
/** Section 73: who asked. This is them (confirm), or pick someone else; remember keeps their Telegram account for that person. */
export class HelpPersonDto {
  @IsInt() @Min(1) version!: number;
  @IsOptional() @IsBoolean() confirm?: boolean;
  @IsOptional() @IsUUID() memberId?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsBoolean() remember?: boolean;
}
export class HelpKindDto { @IsInt() @Min(1) version!: number; @IsIn(HELP_KINDS) kind!: (typeof HELP_KINDS)[number]; }
export class HelpUrgentDto { @IsInt() @Min(1) version!: number; @IsBoolean() urgent!: boolean; }
export class HelpLinkDto { @IsInt() @Min(1) version!: number; @IsIn(Object.keys(LINK_KINDS)) kind!: keyof typeof LINK_KINDS; @IsUUID() id!: string; }
export class HelpSettingsDto {
  @IsInt() @Min(0) version!: number;
  @IsInt() @Min(1) @Max(40) answerHours!: number;
  @IsBoolean() privateOn!: boolean;
  @IsInt() @Min(1) @Max(50) perHour!: number;
  @IsBoolean() mentionsOn!: boolean;
  @IsBoolean() claudeSorts!: boolean;
  // Claude's sortings a month (its own limit, apart from claims); omitted keeps it, for a page from before it.
  @IsOptional() @IsInt() @Min(0) @Max(10000) claudeLimit?: number;
  // Section 74: Look for IT problems in group messages, the problem words and the keyword checks' own limit; omitted keeps them.
  @IsOptional() @IsBoolean() keywordsOn?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(200, { each: true }) problemWords?: string[];
  @IsOptional() @IsInt() @Min(0) @Max(10000) keywordLimit?: number;
}
export class HelpGroupDto { @IsBoolean() helpOn!: boolean; }

type Ticket = { id: string; number: number; status: string; kind: string | null; chatId: string; chatKind: 'DEPARTMENT' | 'TEAM' | 'PRIVATE' | 'NONE'; threadId: number | null;
  askerTelegramId: string; botMessageId: string | null; privateChatId: string | null; version: number; closedAt: Date | null; quiet: boolean };
/** People IT can pick for a request: dispatchers, supports and updaters here now, and active staff. */
/** Staff IT can pick: active, never a team lead's sign-in (their dispatcher record is offered) or the emergency administrator. */
const PICKABLE_USER = `u.status = 'ACTIVE' AND u.role <> 'TEAM_LEAD' AND NOT u.emergency`;
async function pickable(em: Pick<EntityManager, 'query'>, dto: { memberId?: string; userId?: string }) {
  if (!!dto.memberId === !!dto.userId) throw new BadRequestException('Pick one person.');
  const [found] = dto.memberId
    ? await em.query(`SELECT "firstName" || ' ' || "lastName" AS name FROM dispatch_members WHERE id = $1 AND status <> 'LEFT'`, [dto.memberId])
    : await em.query(`SELECT u."firstName" || ' ' || u."lastName" AS name FROM users u WHERE u.id = $1 AND ${PICKABLE_USER}`, [dto.userId]);
  if (!found) throw new BadRequestException('That person isn’t here now. Pick someone else.');
  return found.name as string;
}

@Injectable()
export class HelpService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly db: DataSource, private readonly bot: HelpBot, private readonly telegram: TelegramClient, private readonly config: ConfigService, private readonly possible: HelpPossibleService) {}
  onApplicationBootstrap() {
    if (this.config.get('NODE_ENV') === 'test') return;
    const tick = () => void trackJob(this.db, 'HELP_REQUESTS', () => this.sweep()).catch(() => undefined);
    this.timer = setInterval(tick, JOB_RULES.HELP_REQUESTS.everyMs); this.timer.unref();
    setTimeout(tick, 90_000).unref();
    this.comments = setInterval(() => void this.expireComments().catch(() => undefined), 15_000); this.comments.unref();
    // Section 74: the one notice per group, on its own timer, apart from the sweep (Telegram posts can be slow).
    this.notices = setInterval(() => void this.possible.postNotices().catch(() => undefined), 10 * 60_000); this.notices.unref();
  }
  private comments: NodeJS.Timeout | null = null;
  private notices: NodeJS.Timeout | null = null;
  beforeApplicationShutdown() { if (this.timer) clearInterval(this.timer); this.timer = null; if (this.comments) clearInterval(this.comments); this.comments = null; if (this.notices) clearInterval(this.notices); this.notices = null; }
  /**
   * Section 73: a plain message from connected staff is held as a comment for forwards; when none followed within 2 minutes, it
   * was a message on its own, so it gets the how-to line (every minute; each comment once, whichever instance deletes it).
   */
  async expireComments() {
    const actions: HelpAction[] = [];
    await this.db.transaction(async em => {
      const [expired]: [{ telegramId: string; text: string; createdAt: Date }[], number] = await em.query(`DELETE FROM help_pending_comments
        WHERE "createdAt" < now() - interval '15 seconds' RETURNING "telegramId", text, "createdAt"`);
      const line = expired.length ? await privateHelpLine(em) : '';
      for (const comment of expired) {
        // A note typed just after forwarding (within 2 minutes) belongs on that ticket.
        const [ticket] = await em.query(`SELECT id FROM help_tickets WHERE source = 'FORWARD' AND "contactTelegramId" = $1 AND status IN ('WAITING_IT','WAITING_THEM')
          AND "createdAt" BETWEEN $2::timestamptz - interval '2 minutes' AND $2 ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE`, [comment.telegramId, comment.createdAt]);
        if (ticket) {
          await em.query(`INSERT INTO help_messages ("ticketId", author, "senderTelegramId", text) VALUES ($1, 'OTHER', $2, $3)`, [ticket.id, comment.telegramId, comment.text]);
          await em.query(`UPDATE help_tickets SET "lastActivityAt" = now(), "updatedAt" = now() WHERE id = $1`, [ticket.id]);
        } else if (this.bot.enabled) actions.push({ op: 'send', chatId: String(comment.telegramId), text: line });
      }
    });
    await this.bot.run(actions);
    return actions.length;
  }
  private allow(user: User, roles: Role[]) { if (user.status !== UserStatus.ACTIVE || !roles.includes(user.role)) throw new ForbiddenException(); }

  /** One ticket: who asked and how sure the match is, the conversation (hidden passwords and codes never shown), files, links. */
  async detail(user: User, id: string) {
    this.allow(user, READERS);
    const [ticket] = await this.db.query(`SELECT h.*, g.purpose AS "groupPurpose", g.title AS "groupTitle", t.name AS "teamName",
      u."firstName" || ' ' || u."lastName" AS "staffName", u.role AS "staffRole",
      -- Section 81 slice 6: a request from Co-driver for staff without Telegram is answered by call or email, so IT sees their work email.
      u.email AS "staffEmail", d."firstName" || ' ' || d."lastName" AS "memberName", d.position AS "memberPosition", d."supportType" AS "memberSupportType",
      c."firstName" || ' ' || c."lastName" AS "closedByName", fw."firstName" || ' ' || fw."lastName" AS "forwardedByName", fw.role AS "forwardedByRole",
      cf."firstName" || ' ' || cf."lastName" AS "confirmedByName",
      -- Section 73: opens again by hand (move) only when fixed or closed for no answer in the last 7 days.
      (h.status IN ('DONE','CLOSED') AND h."closedHow" IN ('FIXED','AUTO') AND h."closedAt" > now() - interval '7 days') AS reopenable,
      -- Remember is offered only when Telegram gave the account and it isn't anyone's connected Telegram or remembered for someone else.
      (h."askerTelegramId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."chatId" = h."askerTelegramId"::text)
        AND NOT EXISTS(SELECT 1 FROM help_telegram_people p WHERE p."telegramId" = h."askerTelegramId" AND (p."memberId" IS DISTINCT FROM h."askerMemberId" OR p."userId" IS DISTINCT FROM h."askerUserId"))) AS "canRemember",
      EXISTS(SELECT 1 FROM help_telegram_people p WHERE p."telegramId" = h."askerTelegramId" AND p."memberId" IS NOT DISTINCT FROM h."askerMemberId" AND p."userId" IS NOT DISTINCT FROM h."askerUserId") AS remembered
      FROM help_tickets h LEFT JOIN users fw ON fw.id = h."forwardedBy" LEFT JOIN users cf ON cf.id = h."confirmedBy" LEFT JOIN telegram_groups g ON g.id = h."groupId" LEFT JOIN teams t ON t.id = g."teamId" LEFT JOIN users u ON u.id = h."askerUserId"
      LEFT JOIN dispatch_members d ON d.id = h."askerMemberId" LEFT JOIN users c ON c.id = h."closedBy" WHERE h.id = $1 AND h.status <> 'ASKING'`, [id]);
    if (!ticket) throw new NotFoundException();
    const messages = await this.db.query(`SELECT m.id, m.author, m.text, m.hidden, m.delivery, m.direct, m."fromCoDriver", m."createdAt", u."firstName" || ' ' || u."lastName" AS "byName",
      coalesce(json_agg(json_build_object('id', f.id, 'contentType', f."contentType", 'fileName', f."fileName") ORDER BY f."createdAt") FILTER (WHERE f.id IS NOT NULL), '[]') AS files
      FROM help_messages m LEFT JOIN users u ON u.id = m."userId" LEFT JOIN help_files f ON f."messageId" = m.id WHERE m."ticketId" = $1 GROUP BY m.id, u.id ORDER BY m."createdAt"`, [id]);
    // Never the Telegram account number or chat ids: names, usernames and how sure the match is only.
    const shown = Object.fromEntries(Object.entries(ticket).filter(([key]) => !['askerTelegramId', 'privateChatId', 'chatId', 'contactTelegramId', 'flaggedByTelegramId', 'forwardedBy', 'confirmedBy'].includes(key)));
    return { ticket: { ...shown, number: ticketNumber(ticket.number), numberValue: ticket.number, privateChat: !!ticket.privateChatId, hiddenAccount: !ticket.askerTelegramId && ticket.source === 'FORWARD' }, messages, canWrite: WRITERS.includes(user.role),
      // Dispatcher pages are for dispatch managers, administrators and the GM, not IT specialists.
      canOpenMember: canOpenMemberPage(user) };
  }
  /** A screenshot or PDF from the conversation, fetched from Telegram each time (nothing is kept beyond its reference). */
  async file(user: User, id: string, fileId: string, res: Response) {
    this.allow(user, READERS);
    // Each open fetches from Telegram again: 60 per 15 minutes per person, as other file views, so the bot is never rate-limited.
    await onboardingLimit(this.db, 'help-file:' + user.id, 60, 900);
    const [file] = await this.db.query(`SELECT f."fileId", f."contentType", f."byteSize" FROM help_files f JOIN help_tickets h ON h.id = f."ticketId" WHERE f.id = $1 AND f."ticketId" = $2`, [fileId, id]);
    if (!file) throw new NotFoundException();
    if (!this.telegram.enabled) throw new ServiceUnavailableException('The Telegram bot isn’t set up here.');
    // The web's proxy can't pass more than about 4.5 MB, as for claims: a larger file is named, never half-sent.
    const tooLarge = () => new PayloadTooLargeException('This file is too large to open here. Ask them to send a smaller screenshot or PDF.');
    if (file.byteSize && file.byteSize > MAX_TELEGRAM_PDF_BYTES) throw tooLarge();
    let body = await this.telegram.downloadFile(file.fileId, MAX_TELEGRAM_PDF_BYTES).catch(() => { throw new ServiceUnavailableException('Telegram didn’t send this file, or it is too large to open here. Try again.'); });
    if (body.length > MAX_TELEGRAM_PDF_BYTES) throw tooLarge();
    if (file.contentType === 'image/jpeg') body = cleanJpeg(body);
    else await inspectPdf(body).catch(() => { throw new ServiceUnavailableException('This file isn’t a readable PDF.'); });
    res.set({ 'Content-Type': file.contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).send(body);
  }
  private async locked(em: EntityManager, id: string, version: number) {
    const [ticket]: Ticket[] = await em.query(`SELECT id, number, status, kind, "chatId", "chatKind", "threadId", "askerTelegramId", "botMessageId", "privateChatId", version, "closedAt",
      -- Section 73: answers are notes when IT forwarded it or added it by hand (IT talks to them directly).
      ${ANSWERS_ARE_NOTES_SQL} AS quiet FROM help_tickets WHERE id = $1 AND status <> 'ASKING' FOR UPDATE`, [id]);
    if (!ticket) throw new NotFoundException();
    if (ticket.version !== version) throw new ConflictException({ message: 'This request changed meanwhile. Reload and try again.', reason: 'RELOAD' });
    return ticket;
  }
  /**
   * IT's answer: Send (stays with IT), Send and wait for them (closes by itself after 3 business days with no answer), or an
   * internal note (never sent). A department group or a private chat gets it there, signed IT; a team group's asker gets it
   * privately, and until they open the private chat it waits on the ticket while the group sees only the number.
   */
  async reply(user: User, id: string, dto: HelpReplyDto) {
    this.allow(user, WRITERS);
    if (secretIn(dto.text)) throw new BadRequestException('This looks like a password or code. Never send those in Telegram: give it by phone after checking who it is.');
    const actions: HelpAction[] = [];
    const result = await this.db.transaction(async em => {
      const ticket = await this.locked(em, id, dto.version);
      if (ticket.quiet) return this.quietReply(em, user, ticket, dto);
      if (dto.mode !== 'NOTE' && !this.bot.enabled) throw new ConflictException('The Telegram bot isn’t set up here, so this can’t be sent. Save it as an internal note instead.');
      if (ticket.status === 'DONE' || ticket.status === 'CLOSED') { if (dto.mode !== 'NOTE') throw new ConflictException('This request is closed. Add an internal note, or wait for them to reply.'); }
      const text = dto.text.trim();
      if (dto.mode === 'NOTE') {
        await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text) VALUES ($1, 'NOTE', $2, $3)`, [id, user.id, text]);
        await em.query(`UPDATE help_tickets SET version = version + 1, "updatedAt" = now() WHERE id = $1`, [id]);
        return { delivered: 'NOTE' };
      }
      const privately = ticket.chatKind === 'TEAM';
      const [message]: { id: string }[] = await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text, delivery) VALUES ($1, 'IT', $2, $3, $4) RETURNING id`,
        [id, user.id, text, privately && !ticket.privateChatId ? 'WAITING' : null]);
      const keyboard = dto.mode === 'WAIT' ? statusKeyboard(ticket.number) : undefined;
      if (!privately) actions.push({ op: 'send', chatId: ticket.chatId, threadId: ticket.threadId ?? undefined, replyTo: ticket.botMessageId ? Number(ticket.botMessageId) : undefined,
        text: `IT: ${text}`, keyboard, record: { messageId: message.id } });
      else if (ticket.privateChatId) actions.push({ op: 'send', chatId: ticket.privateChatId, text: `IT, about ${ticketNumber(ticket.number)}:\n\n${text}`, keyboard, record: { messageId: message.id } });
      else {
        // Only the number in the group, and a start link that works only for the person who asked.
        const url = await privateLink(em, id, String(ticket.askerTelegramId), this.bot.botUsername!);
        actions.push({ op: 'send', chatId: ticket.chatId, threadId: ticket.threadId ?? undefined, replyTo: ticket.botMessageId ? Number(ticket.botMessageId) : undefined,
          text: `${ticketNumber(ticket.number)}: IT answered. The person who asked can read it in a private chat with the bot.`, keyboard: [[{ text: 'Open a private chat with the bot', url }]] });
      }
      // A team group's asker who hasn't opened the private chat hasn't seen it yet: their 3 business days start when they do (helpStart).
      const waitsUnread = privately && !ticket.privateChatId;
      // IT's first answer (Send, or Send and wait), for the numbers; moving a card to In progress never counts.
      await em.query(`UPDATE help_tickets SET status = $2, "waitingSince" = $3, "dueAt" = NULL, "firstAnswerAt" = coalesce("firstAnswerAt", now()), version = version + 1, "updatedAt" = now(), "lastActivityAt" = now() WHERE id = $1`,
        [id, dto.mode === 'WAIT' ? 'WAITING_THEM' : 'WAITING_IT', dto.mode === 'WAIT' && !waitsUnread ? new Date() : null]);
      return { delivered: privately && !ticket.privateChatId ? 'WAITING' : 'SENT' };
    });
    await this.bot.run(actions);
    return result;
  }
  /**
   * Section 73: a ticket IT forwarded or added by hand. Nothing goes to Telegram: Send is refused, a note may say IT answered
   * them directly (the first such note is the first answer), and Waiting records what IT asked them; the 3-business-day close
   * still runs.
   */
  private async quietReply(em: EntityManager, user: User, ticket: Ticket, dto: HelpReplyDto) {
    if (dto.mode === 'SEND') throw new ConflictException('IT talks to them directly on this one, so answers are notes. Save it as a note.');
    if (dto.mode === 'WAIT' && (ticket.status === 'DONE' || ticket.status === 'CLOSED')) throw new ConflictException('This request is closed.');
    const direct = dto.mode === 'WAIT' || !!dto.direct;
    await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text, direct) VALUES ($1, 'NOTE', $2, $3, $4)`, [ticket.id, user.id, dto.text.trim(), direct]);
    await em.query(`UPDATE help_tickets SET version = version + 1, "updatedAt" = now(), "lastActivityAt" = now(),
      "firstAnswerAt" = CASE WHEN $2 THEN coalesce("firstAnswerAt", now()) ELSE "firstAnswerAt" END,
      status = CASE WHEN $3 THEN 'WAITING_THEM' ELSE status END, "waitingSince" = CASE WHEN $3 THEN now() ELSE "waitingSince" END,
      "dueAt" = CASE WHEN $3 THEN NULL ELSE "dueAt" END WHERE id = $1`, [ticket.id, direct, dto.mode === 'WAIT']);
    return { delivered: 'NOTE' };
  }
  /** Closes a ticket: fixed, not IT's, nothing for IT, or ask your manager (new seats and accounts come from the manager). */
  async close(user: User, id: string, dto: HelpCloseDto) {
    this.allow(user, WRITERS);
    const actions: HelpAction[] = [];
    await this.db.transaction(async em => {
      const ticket = await this.locked(em, id, dto.version);
      if (ticket.status === 'DONE' || ticket.status === 'CLOSED') throw new ConflictException('This request is already closed.');
      const status = dto.how === 'FIXED' ? 'DONE' : 'CLOSED';
      // The close is IT's first answer when nothing came before (section 73): for a quiet ticket unless it's Nothing for IT, else when
      // the bot tells them.
      const told = !ticket.quiet && dto.how !== 'NOTHING' && dto.tell !== false && this.bot.enabled;
      await em.query(`UPDATE help_tickets SET status = $2, "closedHow" = $3, "closedAt" = now(), "closedBy" = $4, "waitingSince" = NULL, "dueAt" = NULL, version = version + 1, "updatedAt" = now(),
        "firstAnswerAt" = CASE WHEN $5 THEN coalesce("firstAnswerAt", now()) ELSE "firstAnswerAt" END WHERE id = $1`,
        [id, status, dto.how, user.id, (ticket.quiet && dto.how !== 'NOTHING') || told]);
      const words = dto.how === 'MANAGER' ? `${ticketNumber(ticket.number)} is closed: for this, please ask your manager. New seats and accounts start with them.`
        : dto.how === 'FIXED' ? `${ticketNumber(ticket.number)} is done. Reply here within 3 business days if it breaks again.`
        : dto.how === 'NOT_IT' ? `${ticketNumber(ticket.number)} is closed: this isn’t something IT handles. Ask your manager who can help.` : `${ticketNumber(ticket.number)} is closed.`;
      if (told) {
        const chatId = ticket.chatKind === 'TEAM' ? ticket.privateChatId ?? ticket.chatId : ticket.chatId;
        // Recorded, so "Reply here" on it finds the ticket.
        const [said]: { id: string }[] = await em.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'BOT', $2) RETURNING id`, [id, words]);
        actions.push({ op: 'send', chatId, threadId: chatId === ticket.chatId ? ticket.threadId ?? undefined : undefined, replyTo: chatId === ticket.chatId && ticket.botMessageId ? Number(ticket.botMessageId) : undefined, text: words,
          record: { messageId: said.id } });
      } else {
        // Nobody was told (a quiet request, Nothing for IT, or Tell them unticked): the conversation still says it was closed and by whom.
        const how = { FIXED: 'Closed as fixed.', NOT_IT: 'Closed: not IT’s.', MANAGER: 'Closed: told to ask their manager.', NOTHING: 'Closed: nothing for IT.' }[dto.how];
        await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text) VALUES ($1, 'BOT', $2, $3)`, [id, user.id, how]);
      }
      if (ticket.botMessageId && ticket.chatId && this.bot.enabled) actions.push({ op: 'edit', chatId: ticket.chatId, messageId: Number(ticket.botMessageId), text: ticketText({ ...ticket, status }) });
    });
    await this.bot.run(actions);
    return { closed: true };
  }
  async kind(user: User, id: string, dto: HelpKindDto) {
    this.allow(user, WRITERS);
    return this.db.transaction(async em => { await this.locked(em, id, dto.version); await em.query(`UPDATE help_tickets SET kind = $2, version = version + 1, "updatedAt" = now() WHERE id = $1`, [id, dto.kind]); return { kind: dto.kind }; });
  }
  /** Marks a ticket urgent or not (a wrong guess about a mention is easy to fix). */
  async urgent(user: User, id: string, dto: HelpUrgentDto) {
    this.allow(user, WRITERS);
    return this.db.transaction(async em => { await this.locked(em, id, dto.version); await em.query(`UPDATE help_tickets SET urgent = $2, version = version + 1, "updatedAt" = now() WHERE id = $1`, [id, dto.urgent]); return { urgent: dto.urgent }; });
  }
  /** Joins a ticket to an IT task that already exists (a setup, removal, account or seat request). */
  async link(user: User, id: string, dto: HelpLinkDto) {
    this.allow(user, WRITERS);
    return this.db.transaction(async em => {
      await this.locked(em, id, dto.version);
      const [found] = await em.query(`SELECT 1 FROM ${LINK_KINDS[dto.kind]} WHERE id = $1`, [dto.id]);
      if (!found) throw new BadRequestException('That IT task doesn’t exist.');
      await em.query(`UPDATE help_tickets SET "linkedKind" = $2, "linkedId" = $3, version = version + 1, "updatedAt" = now() WHERE id = $1`, [id, dto.kind, dto.id]);
      return { linked: true };
    });
  }
  /** Section 73: a request IT adds by hand. Nobody is messaged; answers are notes. Passwords and codes are refused. */
  async create(user: User, dto: HelpCreateDto) {
    this.allow(user, WRITERS);
    if (secretIn(dto.text) || (dto.name && secretIn(dto.name))) throw new BadRequestException('This looks like a password or code. Never write those here.');
    const askedAt = dto.askedAt ?? new Date();
    if (askedAt.getTime() > Date.now() + 60_000) throw new BadRequestException('When they asked can’t be in the future.');
    if (askedAt.getTime() < Date.now() - 90 * 86_400_000) throw new BadRequestException('When they asked must be within the last 90 days.');
    return this.db.transaction(async em => {
      const picked = dto.memberId || dto.userId;
      if (!picked && !dto.name) throw new BadRequestException('Pick who asked, or type their name.');
      const name = picked ? await pickable(em, dto) : dto.name!.trim();
      const hours = (await em.query(`SELECT "answerHours" FROM help_settings WHERE id = 1`))[0]?.answerHours ?? 4;
      const [ticket]: { id: string; number: number }[] = await em.query(`INSERT INTO help_tickets (status, "chatKind", source, quiet, "askerName", "askerMemberId", "askerUserId", "matchedBy",
        "confirmedBy", "confirmedAt", "askedHow", "askedAt", kind, "suggestedKind", urgent, "addedFixed", "dueAt", "closedHow", "closedAt", "closedBy", "createdAt", "lastActivityAt")
        VALUES ($1, 'NONE', 'MANUAL', true, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $12, $13, $14, $15, $16, now(), now()) RETURNING id, number`,
        [dto.fixed ? 'DONE' : 'WAITING_IT', name, dto.memberId ?? null, dto.userId ?? null, picked ? 'CONFIRMED' : 'NONE', picked ? user.id : null, picked ? new Date() : null,
          dto.askedHow, askedAt, dto.kind, dto.urgent, dto.fixed, dto.fixed ? null : addBusinessHours(new Date(), dto.urgent ? 1 : hours),
          dto.fixed ? 'FIXED' : null, dto.fixed ? new Date() : null, dto.fixed ? user.id : null]);
      await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text) VALUES ($1, 'ASKER', NULL, $2)`, [ticket.id, dto.text.trim()]);
      await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text, "createdAt") VALUES ($1, 'BOT', $2, $3, now() + interval '1 millisecond')`, [ticket.id, user.id, dto.fixed ? 'Added by IT, already fixed.' : 'Added by IT.']);
      return { id: ticket.id, number: ticketNumber(ticket.number) };
    });
  }
  /**
   * Section 73: To do or In progress on the board. In progress records that IT started; it never counts as an answer. A request
   * waiting for them (they answered by phone), or fixed or closed for no answer in the last 7 days (they called back), comes back
   * to IT the same way, due again; nobody is messaged, and the bot's message in Telegram says it's open again.
   */
  async move(user: User, id: string, dto: HelpMoveDto) {
    this.allow(user, WRITERS);
    const moved: HelpAction[] = [];
    const result = await this.db.transaction(async em => {
      const ticket = await this.locked(em, id, dto.version);
      const startedAt = dto.to === 'IN_PROGRESS' ? new Date() : null;
      if (ticket.status === 'WAITING_IT') {
        const [row] = await updatedRows(em, `UPDATE help_tickets SET "startedAt" = $2, version = version + 1, "updatedAt" = now() WHERE id = $1 RETURNING version, "startedAt"`, [id, startedAt]);
        return row;
      }
      const [{ urgent }] = await em.query(`SELECT urgent FROM help_tickets WHERE id = $1`, [id]);
      const hours = urgent ? 1 : (await em.query(`SELECT "answerHours" FROM help_settings WHERE id = 1`))[0]?.answerHours ?? 4;
      const reopened = ticket.status === 'DONE' || ticket.status === 'CLOSED';
      if (reopened) {
        const [closed] = await em.query(`SELECT "closedHow", "closedAt" > now() - interval '7 days' AS recent FROM help_tickets WHERE id = $1`, [id]);
        if (!['FIXED', 'AUTO'].includes(closed.closedHow) || !closed.recent)
          throw new ConflictException('Only a request fixed or closed for no answer in the last 7 days opens again. Add a new help request instead.');
      }
      const [row] = await updatedRows(em, `UPDATE help_tickets SET status = 'WAITING_IT', "startedAt" = $2, "dueAt" = $3, "waitingSince" = NULL, "closedAt" = NULL, "closedHow" = NULL, "closedBy" = NULL,
        version = version + 1, "updatedAt" = now(), "lastActivityAt" = now() WHERE id = $1 RETURNING version, "startedAt"`, [id, startedAt, addBusinessHours(new Date(), hours)]);
      await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text) VALUES ($1, 'BOT', $2, $3)`, [id, user.id, reopened ? 'Opened again by IT.' : 'Back with IT.']);
      // The ticket's message in Telegram said closed: it says open again (its words only; nobody is messaged).
      if (reopened && ticket.botMessageId && ticket.chatId && this.bot.enabled) {
        const [forward] = await em.query(`SELECT "askerName", quiet, (SELECT count(*)::integer FROM help_messages m WHERE m."ticketId" = t.id AND m.author = 'ASKER') AS messages
          FROM help_tickets t WHERE id = $1 AND source = 'FORWARD'`, [id]);
        moved.push({ op: 'edit', chatId: ticket.chatId, messageId: Number(ticket.botMessageId),
          text: forward ? forwardText(ticket, forward.messages, forward.askerName, forward.quiet) : ticketText({ ...ticket, status: 'WAITING_IT' }) });
      }
      return row;
    });
    await this.bot.run(moved);
    return result;
  }
  /**
   * Section 73: who asked. This is them confirms the match (Confirmed by IT); a person picked replaces it. Remember keeps their
   * Telegram account for that person, only when Telegram gave it and it isn't anyone's connected Telegram or someone else's.
   */
  async person(user: User, id: string, dto: HelpPersonDto) {
    this.allow(user, WRITERS);
    return this.db.transaction(async em => {
      const ticket = await this.locked(em, id, dto.version);
      const [current] = await em.query(`SELECT "askerMemberId", "askerUserId", "askerTelegramId" FROM help_tickets WHERE id = $1`, [id]);
      let memberId: string | null = current.askerMemberId, userId: string | null = current.askerUserId, name: string | null = null;
      if (dto.confirm) {
        if (!memberId && !userId) throw new BadRequestException('Nobody is matched yet. Pick who it is.');
        await pickable(em, memberId ? { memberId } : { userId: userId! });
      }
      else { name = await pickable(em, dto); memberId = dto.memberId ?? null; userId = dto.userId ?? null; }
      await em.query(`UPDATE help_tickets SET "askerMemberId" = $2, "askerUserId" = $3, "matchedBy" = 'CONFIRMED', "confirmedBy" = $4, "confirmedAt" = now(),
        "askerName" = coalesce($5, "askerName"), version = version + 1, "updatedAt" = now() WHERE id = $1`, [id, memberId, userId, user.id, name]);
      if (dto.remember) {
        if (!current.askerTelegramId) throw new BadRequestException('Telegram didn’t give their account, so it can’t be remembered.');
        const [staff] = await em.query(`SELECT 1 FROM staff_telegram_links WHERE "chatId" = $1`, [String(current.askerTelegramId)]);
        if (staff) throw new ConflictException('This Telegram account is someone’s connected Telegram. It can’t be remembered for anyone else.');
        const [kept] = await em.query(`SELECT "memberId", "userId" FROM help_telegram_people WHERE "telegramId" = $1 FOR UPDATE`, [current.askerTelegramId]);
        // Remembered for the person this request was matched to before: IT is correcting that match, so it moves to the new person.
        const wasMatched = !!kept && kept.memberId === current.askerMemberId && kept.userId === current.askerUserId;
        if (kept && wasMatched && (kept.memberId !== memberId || kept.userId !== userId))
          await em.query(`UPDATE help_telegram_people SET "memberId" = $2, "userId" = $3, "createdBy" = $4, "createdAt" = now() WHERE "telegramId" = $1`, [current.askerTelegramId, memberId, userId, user.id]);
        else if (kept && (kept.memberId !== memberId || kept.userId !== userId)) throw new ConflictException('This Telegram account is remembered for someone else.');
        if (!kept) await em.query(`INSERT INTO help_telegram_people ("telegramId", "memberId", "userId", "createdBy") VALUES ($1, $2, $3, $4)`, [current.askerTelegramId, memberId, userId, user.id]);
      }
      return { version: ticket.version + 1 };
    });
  }
  /**
   * Section 73: people IT can pick (New help request, Pick someone else): dispatchers, supports and updaters here now, and
   * active staff, by name. Names and where they work only.
   */
  async people(user: User, q: string) {
    this.allow(user, WRITERS);
    const term = (q ?? '').trim().slice(0, 60);
    if (term.length < 2) return { people: [] };
    const like = '%' + term.replace(/[\\%_]/g, '\\$&') + '%';
    const people = await this.db.query(`(SELECT 'MEMBER' AS type, d.id, d."firstName" || ' ' || d."lastName" AS name,
        CASE WHEN d.position = 'DISPATCHER' THEN 'Dispatcher' WHEN d."supportType" = 'UPDATER' THEN 'Updater' ELSE 'Support' END || coalesce(' · ' || m.name, '') AS detail
      FROM dispatch_members d LEFT JOIN member_assignments a ON a."memberId" = d.id AND a."endedAt" IS NULL LEFT JOIN mcs m ON m.id = a."mcId"
      WHERE d.status <> 'LEFT' AND (d."firstName" || ' ' || d."lastName") ILIKE $1 ORDER BY 3 LIMIT 8)
      UNION ALL (SELECT 'USER', u.id, u."firstName" || ' ' || u."lastName", 'Staff' FROM users u WHERE ${PICKABLE_USER}
      AND (u."firstName" || ' ' || u."lastName") ILIKE $1 ORDER BY 3 LIMIT 5)`, [like]);
    return { people };
  }
  /** Settings › IT: help requests (administrators). */
  async settings(user: User) {
    this.allow(user, [Role.SYSTEM_ADMIN]);
    const [row] = await this.db.query(`SELECT "answerHours", "privateOn", "perHour", "mentionsOn", "claudeSorts", "claudeLimit", "keywordsOn", "problemWords", "keywordLimit", version, "updatedAt",
      coalesce((SELECT "helpSorted" FROM claude_usage WHERE month = date_trunc('month', now() AT TIME ZONE 'America/New_York')::date), 0)::integer AS "claudeUsed" FROM help_settings WHERE id = 1`);
    const groups = await this.db.query(`SELECT g.id, g.purpose, g.title, g."helpOn", t.name AS team FROM telegram_groups g LEFT JOIN teams t ON t.id = g."teamId"
      WHERE g."unlinkedAt" IS NULL AND g.purpose IN ${HELP_PURPOSES_SQL} ORDER BY g.purpose, lower(coalesce(t.name, g.title, ''))`);
    return { settings: row ?? { answerHours: 4, privateOn: true, perHour: 5, mentionsOn: true, claudeSorts: true, claudeLimit: 300, claudeUsed: 0, keywordsOn: false, problemWords: [], keywordLimit: 300, version: 0, updatedAt: null }, groups,
      claudeConnected: this.bot.claudeConnected, keywords: await this.possible.month(this.db) };
  }
  async saveSettings(user: User, dto: HelpSettingsDto) {
    this.allow(user, [Role.SYSTEM_ADMIN]);
    const words = dto.problemWords ? checkedProblemWords(dto.problemWords) : null;
    if (words && 'problem' in words) throw new BadRequestException(words.problem);
    const [stored] = await this.db.query('SELECT "keywordsOn", cardinality("problemWords") AS n FROM help_settings WHERE id = 1');
    const wordCount = words ? words.keywords.length : stored?.n ?? 0, on = dto.keywordsOn ?? !!stored?.keywordsOn;
    if (on && !wordCount) throw new BadRequestException('Add at least one problem word, or turn off looking for IT problems.');
    await this.db.query(`INSERT INTO help_settings (id, version) VALUES (1, 0) ON CONFLICT (id) DO NOTHING`);
    const [rows] = await this.db.query(`UPDATE help_settings SET "answerHours" = $2, "privateOn" = $3, "perHour" = $4, "mentionsOn" = $5, "claudeSorts" = $6, version = version + 1,
      "updatedBy" = $7, "updatedAt" = now(), "claudeLimit" = coalesce($8, "claudeLimit"), "keywordsOn" = coalesce($9, "keywordsOn"), "problemWords" = coalesce($10, "problemWords"),
      "keywordLimit" = coalesce($11, "keywordLimit") WHERE id = 1 AND version = $1 RETURNING version, "keywordsOn", cardinality("problemWords") AS words`, [dto.version, dto.answerHours, dto.privateOn, dto.perHour, dto.mentionsOn, dto.claudeSorts, user.id, dto.claudeLimit ?? null,
      dto.keywordsOn ?? null, words ? words.keywords : null, dto.keywordLimit ?? null]);
    if (!rows.length) throw new ConflictException('Someone changed these settings meanwhile. Reload and try again.');
    // Section 74: turning it on tells each group with help on, once (the user's decision, Dec 14).
    if (rows[0].keywordsOn) await this.possible.postNotices().catch(() => undefined);
    return this.settings(user);
  }
  async groupHelp(user: User, id: string, dto: HelpGroupDto) {
    this.allow(user, [Role.SYSTEM_ADMIN]);
    const [group]: { purpose: GroupPurpose }[] = await this.db.query(`SELECT purpose FROM telegram_groups WHERE id = $1 AND "unlinkedAt" IS NULL`, [id]);
    if (group && !HELP_PURPOSES.includes(group.purpose)) throw new BadRequestException('IT help can’t be turned on in the Load recovery group: nothing written there is read. Reload the page.');
    const [rows] = await this.db.query(`UPDATE telegram_groups SET "helpOn" = $2 WHERE id = $1 AND "unlinkedAt" IS NULL RETURNING id`, [id, dto.helpOn]);
    if (!rows.length) throw new NotFoundException();
    // Section 74: a group whose help is turned on while keyword reading is on gets the notice too, once.
    if (dto.helpOn) await this.possible.postNotices().catch(() => undefined);
    return { helpOn: dto.helpOn };
  }
  /**
   * Every 10 minutes: a ticket waiting for its asker for 3 business days closes by itself (the bot says so; a reply within 3
   * business days opens it again), and /it questions nobody answered for a day are forgotten.
   */
  async sweep(now = new Date()) {
    const actions: HelpAction[] = [], alerts: string[] = [];
    // A mention whose sorting by Claude was cut off (a restart mid-way) becomes an ordinary ticket, never lost.
    const lost: { id: string }[] = await this.db.query(`SELECT id FROM help_tickets WHERE status = 'ASKING' AND mentioned AND "createdAt" < now() - interval '5 minutes'`);
    for (const { id } of lost) {
      const decided = await this.db.transaction(em => decideMention(em, id, 'REQUEST', 'RULES', this.telegram.enabled));
      actions.push(...decided.actions); alerts.push(...decided.alerts);
    }
    // Urgent mentions from outside IT's hours: their alert comes at 8 AM with the morning's others.
    // Only while still urgent and nobody from IT has answered.
    const morning: { id: string }[] = await this.db.query(`SELECT t.id FROM help_tickets t WHERE t.status = 'WAITING_IT' AND t.urgent AND t."alertAt" <= $1 AND t."alertedAt" IS NULL
      AND NOT EXISTS(SELECT 1 FROM help_messages m WHERE m."ticketId" = t.id AND m.author = 'IT')`, [now]);
    for (const { id } of morning) alerts.push(...await this.db.transaction(async em => {
      const [rows] = await em.query(`UPDATE help_tickets SET "alertedAt" = now() WHERE id = $1 AND "alertedAt" IS NULL RETURNING id`, [id]);
      return rows.length ? queueHelpAlert(em, 'IT_HELP_URGENT', id, this.telegram.enabled) : [];
    }));
    await this.db.query(`DELETE FROM help_tickets WHERE status = 'ASKING' AND NOT mentioned AND "createdAt" < now() - interval '1 day'`);
    // Section 73: comments no forward followed (expireComments runs every minute; this catches any it missed).
    await this.expireComments();
    const waiting: Ticket[] = await this.db.query(`SELECT id, number, status, kind, "chatId", "chatKind", "threadId", "askerTelegramId", "botMessageId", "privateChatId", version, "closedAt", ${ANSWERS_ARE_NOTES_SQL} AS quiet,
      -- A team group's asker who never opened the private chat counts from IT's latest answer, so the ticket can't wait forever.
      coalesce("waitingSince", (SELECT max(m."createdAt") FROM help_messages m WHERE m."ticketId" = t.id AND m.author = 'IT')) AS "waitingSince"
      FROM help_tickets t WHERE status = 'WAITING_THEM' AND ("waitingSince" IS NOT NULL OR ("chatKind" = 'TEAM' AND "privateChatId" IS NULL))`);
    for (const ticket of waiting as (Ticket & { waitingSince: Date })[]) {
      if (!ticket.waitingSince || !businessDaysPassed(ticket.waitingSince, 3, now)) continue;
      const [rows] = await this.db.query(`UPDATE help_tickets SET status = 'DONE', "closedHow" = 'AUTO', "closedAt" = now(), "waitingSince" = NULL, version = version + 1, "updatedAt" = now()
        WHERE id = $1 AND status = 'WAITING_THEM' RETURNING id`, [ticket.id]);
      if (!rows.length || !this.bot.enabled) continue;
      // IT forwarded it (quiet): no message, but the bot's message in IT's chat says closed, with its buttons off.
      if (ticket.quiet) { if (ticket.botMessageId && ticket.chatId) actions.push({ op: 'edit', chatId: ticket.chatId, messageId: Number(ticket.botMessageId), text: ticketText({ ...ticket, status: 'DONE' }) }); continue; }
      const chatId = ticket.chatKind === 'TEAM' ? ticket.privateChatId ?? ticket.chatId : ticket.chatId;
      const words = `No answer for 3 business days, so ${ticketNumber(ticket.number)} is closed. Reply here to open it again.`;
      const [said]: { id: string }[] = await this.db.query(`INSERT INTO help_messages ("ticketId", author, text) VALUES ($1, 'BOT', $2) RETURNING id`, [ticket.id, words]);
      actions.push({ op: 'send', chatId, replyTo: chatId === ticket.chatId && ticket.botMessageId ? Number(ticket.botMessageId) : undefined, threadId: chatId === ticket.chatId ? ticket.threadId ?? undefined : undefined,
        text: words, record: { messageId: said.id } });
      // The ticket message says closed too, with its buttons off.
      if (ticket.botMessageId) actions.push({ op: 'edit', chatId: ticket.chatId, messageId: Number(ticket.botMessageId), text: ticketText({ ...ticket, status: 'DONE' }) });
    }
    await this.bot.run(actions);
    await this.bot.dispatch(alerts);
    // Section 74: possible requests from group messages, after the tickets' own work, so a failure there never holds up the
    // 3-business-day closes or the 8 AM alerts; it still marks the run failed.
    try { await this.possible.sweep(now); } catch (error) { noteJobFailure(error); }
    return actions.length;
  }
}

@Controller()
export class HelpController {
  constructor(private readonly help: HelpService) {}
  // Section 73: people IT can pick; declared before it/help/:id so people is never read as an id.
  @Roles(...WRITERS) @Get('it/help/people') people(@Req() req: AuthRequest, @Query() query: HelpPeopleDto) { return this.help.people(req.currentUser, query.q); }
  // Before it/help/:id, so the word people never reaches the id.
  @Roles(...READERS) @Get('it/help/:id') detail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.help.detail(req.currentUser, id); }
  @Roles(...READERS) @Get('it/help/:id/files/:fileId') file(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Res() res: Response) {
    return this.help.file(req.currentUser, id, fileId, res);
  }
  @Roles(...WRITERS) @Post('it/help') @HttpCode(200) create(@Req() req: AuthRequest, @Body() dto: HelpCreateDto) { return this.help.create(req.currentUser, dto); }
  @Roles(...WRITERS) @Post('it/help/:id/move') @HttpCode(200) move(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HelpMoveDto) { return this.help.move(req.currentUser, id, dto); }
  @Roles(...WRITERS) @Post('it/help/:id/person') @HttpCode(200) person(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HelpPersonDto) { return this.help.person(req.currentUser, id, dto); }
  @Roles(...WRITERS) @Post('it/help/:id/reply') @HttpCode(200) reply(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HelpReplyDto) { return this.help.reply(req.currentUser, id, dto); }
  @Roles(...WRITERS) @Post('it/help/:id/close') @HttpCode(200) close(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HelpCloseDto) { return this.help.close(req.currentUser, id, dto); }
  @Roles(...WRITERS) @Post('it/help/:id/kind') @HttpCode(200) kind(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HelpKindDto) { return this.help.kind(req.currentUser, id, dto); }
  @Roles(...WRITERS) @Post('it/help/:id/urgent') @HttpCode(200) urgent(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HelpUrgentDto) { return this.help.urgent(req.currentUser, id, dto); }
  @Roles(...WRITERS) @Post('it/help/:id/link') @HttpCode(200) link(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HelpLinkDto) { return this.help.link(req.currentUser, id, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Get('settings/help') settings(@Req() req: AuthRequest) { return this.help.settings(req.currentUser); }
  @Roles(Role.SYSTEM_ADMIN) @Patch('settings/help') save(@Req() req: AuthRequest, @Body() dto: HelpSettingsDto) { return this.help.saveSettings(req.currentUser, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Post('settings/help/groups/:id') @HttpCode(200) group(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HelpGroupDto) { return this.help.groupHelp(req.currentUser, id, dto); }
}
