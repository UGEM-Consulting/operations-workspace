import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, HttpException, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req, Res,
  ServiceUnavailableException } from '@nestjs/common';
import type { Response } from 'express';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { onboardingLimit } from '../onboarding/rate-limit';
import { NoSsn } from '../safety/pii';
import { addBusinessHours } from '../updates/help-hours';
import { ClaudeClient, CO_DRIVER_COST_PER_QUESTION, reserveStaffCoDriver, roundCost, settleStaffCoDriver, STAFF_CO_DRIVER_MAX_CHARS, STAFF_GUIDES_NEEDED, staffCoDriverState,
  staffGuidesChecked } from '../updates/claude';
import { HelpBot } from '../updates/help-bot';
import { kindKeyboard, queueHelpAlert, ticketNumber, ticketText, type HelpAction } from '../updates/help-intake';
import { helpLanguage, secretIn, STAFF_TOPICS, staffTopicOf, suggestKind } from '../updates/help-words';
import { TelegramClient } from '../updates/telegram.client';
import { STAFF_CO_DRIVER_ROLES, UserStatus, type User } from '../users/user.entity';
import { CoDriverUsefulDto, knownNames, maskStepText, ownValues } from './co-driver';
/** Staff tap one of three reasons for Not useful, and write no note (the sheet; nothing would show a note). */
export const STAFF_NOT_USEFUL_REASONS = ['WRONG', 'DIDNT_FIX', 'TOO_LONG'] as const;

/**
 * Section 81 slice 6 (part 8, approved Dec 17, 2026; built early and off, on the user's word Dec 19): Co-driver for staff, "Ask IT how".
 * Staff ask how to do something with the tools IT looks after. Claude reads only their question and the conversation's earlier ones,
 * masked (their own names too), and IT's checked guides for staff that match the question's words; never who is asking, their role,
 * a record, a ticket, the page or a screenshot. A question no guide matches is never sent and never counted: it is kept only as a
 * count per topic, so IT sees which guides to write. Send to IT makes the question a help request, as the person's own.
 */
export const STAFF_ASKERS = STAFF_CO_DRIVER_ROLES;
export const STAFF_PER_CONVERSATION = 10;
const GUIDES_MAX = 3, GUIDE_CHARS = 2500;
/** Everyday words that never make two texts about the same thing (English and Russian; anything under 4 letters is left out anyway). */
const STOP_WORDS = new Set(['what', 'when', 'where', 'which', 'with', 'this', 'that', 'there', 'their', 'from', 'have', 'does', 'doesn', 'dont', 'cant', 'cannot', 'could', 'would',
  'should', 'about', 'after', 'before', 'again', 'please', 'help', 'need', 'want', 'into', 'your', 'mine', 'some', 'still', 'work', 'working', 'works', 'just', 'like', 'make',
  'как', 'что', 'где', 'когда', 'почему', 'можно', 'нужно', 'надо', 'помогите', 'пожалуйста', 'мой', 'моя', 'мое', 'меня', 'мне', 'этот', 'это', 'есть', 'нет', 'если', 'чтобы']);
/** A word's stem for matching: lower case, its first 5 letters (so "passwords" meets "password", "телефоне" meets "телефон"). */
function stems(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(word => word.length >= 4 && !STOP_WORDS.has(word)).map(word => word.slice(0, 5)));
}
export interface StaffGuide { stepKey: string; title: string; body: string }
/**
 * The checked staff guides that match a question, best first, at most 3: a guide shares a topic with the question (the same word
 * groups as IT's guides, with Russian), or a word of its title. A question that shares nothing with any guide matches none.
 */
export function matchStaffGuides(question: string, guides: StaffGuide[]): StaffGuide[] {
  const topics = STAFF_TOPICS.filter(topic => topic.words.test(question)), words = stems(question);
  return guides.map(guide => {
    const title = stems(guide.title), all = `${guide.title}\n${guide.body}`;
    const titleHits = [...words].filter(word => title.has(word)).length, topicHits = topics.filter(topic => topic.words.test(all)).length;
    const titleTopic = topics.some(topic => topic.words.test(guide.title));
    return { guide, score: titleHits * 3 + topicHits * 2 + (titleTopic ? 2 : 0) };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, GUIDES_MAX).map(item => item.guide);
}

export class StaffTurnDto {
  @IsString() @MaxLength(2000) @NoSsn() question!: string;
  @IsString() @MaxLength(6000) @NoSsn() answer!: string;
}
export class StaffAskDto {
  @IsString() @Matches(/\S/, { message: 'Write a question.' }) @MaxLength(2000) @NoSsn() question!: string;
  @IsArray() @ArrayMaxSize(STAFF_PER_CONVERSATION) @ValidateNested({ each: true }) @Type(() => StaffTurnDto) history!: StaffTurnDto[];
}
export class StaffSendDto {
  /** One per question in the chat, made by the browser: the same answer sent twice finds the request already made. */
  @IsUUID() key!: string;
  @IsString() @Matches(/\S/, { message: 'Write a question.' }) @MaxLength(2000) @NoSsn() question!: string;
  @IsOptional() @IsString() @MaxLength(6000) @NoSsn() answer?: string;
  @IsOptional() @IsUUID() useId?: string;
}


@Injectable()
export class StaffCoDriverService {
  private cleanedOn = '';
  constructor(private readonly db: DataSource, private readonly claude: ClaudeClient, private readonly bot: HelpBot, private readonly telegram: TelegramClient) {}

  /** Staff with a sign-in only: never IT or administrators (they have IT's Co-driver), the GM, View only, the claims manager or the emergency administrator. */
  private allow(user: User) {
    if (user.status !== UserStatus.ACTIVE || user.emergency || !STAFF_ASKERS.includes(user.role)) throw new ForbiddenException();
  }
  /** On, and with at least 5 checked staff guides (an older page or a guide unchecked since gets the same answer as off). */
  private async on() {
    const settings = await staffCoDriverState(this.db);
    if (!settings.on || await staffGuidesChecked(this.db) < STAFF_GUIDES_NEEDED) throw new ConflictException({ message: 'Co-driver for staff is off.', reason: 'OFF' });
    return settings;
  }
  /** Send to IT asks no Claude: only the switch counts (a guide edited meanwhile never stops someone's request reaching IT). */
  private async switchOn() {
    const settings = await staffCoDriverState(this.db);
    if (!settings.on) throw new ConflictException({ message: 'Co-driver for staff is off.', reason: 'OFF' });
  }
  /**
   * The asker's own values, masked as whole values (section 81 slice 4's rule for a person): their sign-in email and, when they are on a
   * dispatch record too (their sign-in's member), the extension, numbers and emails of their newest IT setup.
   */
  private async own(user: User): Promise<string[]> {
    const [setup]: { extension: string | null; profile: Record<string, unknown> | null }[] = await this.db.query(`SELECT r."ringCentralExtension" AS extension, r.profile
      FROM it_onboarding_requests r JOIN dispatch_members d ON d.id = r."memberId" WHERE d."accountUserId" = $1 ORDER BY r."createdAt" DESC LIMIT 1`, [user.id]);
    return ownValues(setup?.extension ?? null, [{ email: user.email }, setup?.profile ?? null]);
  }
  private async askedToday(q: Pick<DataSource, 'query'>, userId: string): Promise<number> {
    const [row]: { n: number }[] = await q.query(`SELECT count(*)::integer AS n FROM co_driver_uses WHERE "userId" = $1 AND kind = 'STAFF'
      AND "createdAt" >= (date_trunc('day', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York') AND outcome IS DISTINCT FROM 'LIMIT' AND outcome IS DISTINCT FROM 'STOPPED'`, [userId]);
    return row?.n ?? 0;
  }
  private async linked(userId: string): Promise<string | null> {
    const [row]: { chatId: string }[] = await this.db.query(`SELECT "chatId" FROM staff_telegram_links WHERE "userId" = $1`, [userId]);
    return row?.chatId ?? null;
  }

  /** What the panel shows before a question. Reads nothing for Claude. */
  async state(user: User) {
    this.allow(user);
    const settings = await this.on();
    const [month]: { used: number }[] = await this.db.query(`SELECT COALESCE((SELECT "staffCoDriver" FROM claude_usage WHERE month = date_trunc('month', now() AT TIME ZONE 'America/New_York')::date), 0) AS used`);
    return { connected: this.claude.connected, usedToday: await this.askedToday(this.db, user.id), daily: settings.daily, monthFull: month.used >= settings.limit,
      perConversation: STAFF_PER_CONVERSATION, telegram: !!await this.linked(user.id) };
  }

  /**
   * One question. Refusals send nothing: off or under 5 guides, not connected, a password, no matching guide (kept only as a count of
   * its topic, and not counted as a question), too many at once, the person's daily limit, the month's limit. Then Claude.
   */
  async ask(user: User, dto: StaffAskDto, signal?: AbortSignal) {
    this.allow(user);
    const settings = await this.on();
    if ([dto.question, ...dto.history.flatMap(turn => [turn.question, turn.answer])].some(text => secretIn(text)))
      throw new BadRequestException('This looks like a password or code. Never type those here. Nothing was sent.');
    // The per-person pace first: a question no guide covers spends nothing, but is still paced, so the gap counts stay honest.
    await onboardingLimit(this.db, 'staff-co-driver:' + user.id, 20, 900).catch((error: unknown) => {
      throw error instanceof HttpException && error.getStatus() === 429 ? new HttpException('Too many questions at once. Wait a few minutes.', 429) : error;
    });
    const guides: StaffGuide[] = await this.db.query(`SELECT "stepKey", coalesce(title, "stepKey") AS title, body FROM it_guides WHERE checklist = 'STAFF' AND "checkedAt" IS NOT NULL ORDER BY "updatedAt" DESC`);
    const matched = matchStaffGuides(dto.question, guides);
    if (!matched.length) {
      // Kept as a number per topic and month only: IT sees which guides to write, never what was asked or by whom.
      await this.db.query(`INSERT INTO co_driver_staff_gaps (month, topic, count) VALUES (date_trunc('month', now() AT TIME ZONE 'America/New_York')::date, $1, 1)
        ON CONFLICT (month, topic) DO UPDATE SET count = co_driver_staff_gaps.count + 1`, [staffTopicOf(dto.question)]);
      return { outcome: 'NO_GUIDE', usedToday: await this.askedToday(this.db, user.id), daily: settings.daily };
    }
    if (!this.claude.connected) throw new ServiceUnavailableException('Co-driver can’t answer just now. Send it to IT instead.');
    await this.cleanUp();

    // The question and the conversation are masked as a person's words are on a checklist step: their own names as [the person], their
    // own extension, numbers and emails as whole values, any extension after "ext", every name the workspace knows, emails, long numbers
    // and codes. IT's checked guides are company text written for everyone and go as written (the sheet), so their steps read right.
    const known = await knownNames(this.db), asker = [user.firstName, user.lastName].filter(Boolean), own = await this.own(user);
    const mask = (text: string) => maskStepText(text, own, asker, known?.people ?? [], known?.groups ?? []);
    const guideLines = matched.map((guide, index) => `Guide ${index + 1} “${guide.title}”:\n${guide.body.slice(0, GUIDE_CHARS)}`);
    const question = `Question: ${mask(dto.question)}`;
    // The earliest questions of a long conversation go first when it is too long; the question and its guides always go.
    let turns = dto.history.slice(-STAFF_PER_CONVERSATION).map(turn => `They asked: ${mask(turn.question)}\nCo-driver answered: ${mask(turn.answer)}`);
    const build = () => [...(turns.length ? ['Earlier in this conversation:', ...turns, ''] : []), question, '', 'Guides:', ...guideLines].join('\n');
    while (turns.length && build().length > STAFF_CO_DRIVER_MAX_CHARS) turns = turns.slice(1);
    const content = build();

    // The person's daily limit and the month's, counted together under a per-person lock so two tabs can't both pass.
    const reserved = await this.db.transaction(async em => {
      await em.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, ['staff-co-driver:' + user.id]);
      const record = (outcome: string | null) => em.query(`INSERT INTO co_driver_uses ("userId", kind, page, outcome) VALUES ($1, 'STAFF', 'NONE', $2) RETURNING id`, [user.id, outcome]) as Promise<{ id: string }[]>;
      if (await this.askedToday(em, user.id) >= settings.daily) { await record('LIMIT'); return { refused: 'DAILY' as const }; }
      const month = await reserveStaffCoDriver(em, settings.limit);
      if (!month) { await record('LIMIT'); return { refused: 'MONTH' as const }; }
      const [use] = await record(null);
      return { useId: use.id, month };
    });
    if ('refused' in reserved) throw new ConflictException(reserved.refused === 'DAILY'
      ? { message: `You’ve asked today’s ${settings.daily}. Send it to IT instead, or ask tomorrow.`, reason: 'DAILY' }
      : { message: 'This month’s questions for staff are used. Send it to IT instead, or ask next month.', reason: 'MONTH' });

    const priced = await this.claude.staffCoDriver(content, matched.length, signal);
    const result = priced.result;
    const outcome = 'fallback' in result ? result.fallback : result.guide ? 'ANSWERED' : 'UNCOVERED';
    if (outcome === 'STOPPED') await settleStaffCoDriver(this.db, reserved.month, 'STOPPED');
    else if ('fallback' in result) await settleStaffCoDriver(this.db, reserved.month, 'FAILED');
    const cost = roundCost(priced.cost ?? (outcome === 'ANSWERED' || outcome === 'UNCOVERED' ? CO_DRIVER_COST_PER_QUESTION : 0));
    await this.db.query(`UPDATE co_driver_uses SET outcome = $2, cost = $3 WHERE id = $1`, [reserved.useId, outcome, cost]);
    const usedToday = await this.askedToday(this.db, user.id);
    // Staff never see a cost, What Claude read, screenshots or patterns.
    if ('fallback' in result) return { outcome: outcome === 'STOPPED' ? 'STOPPED' : outcome === 'TIMEOUT' ? 'TIMEOUT' : 'ERROR', useId: reserved.useId, usedToday, daily: settings.daily };
    if (!result.guide) return { outcome: 'NOT_COVERED', useId: reserved.useId, usedToday, daily: settings.daily };
    return { outcome: 'ANSWERED', useId: reserved.useId, answer: { guide: matched[result.guide - 1].title, text: result.answer, steps: result.steps }, usedToday, daily: settings.daily };
  }

  /** Useful or Not useful (with a reason) on one of your own staff answers, as IT's. */
  async useful(user: User, id: string, dto: CoDriverUsefulDto) {
    this.allow(user);
    if (dto.useful && dto.reason) throw new BadRequestException('A reason goes only with Not useful.');
    if (dto.note !== undefined) throw new BadRequestException('Staff give a reason only.');
    if (dto.reason && !(STAFF_NOT_USEFUL_REASONS as readonly string[]).includes(dto.reason)) throw new BadRequestException('Pick one of the reasons.');
    const note = null;
    const rows = await updatedRows<{ reason: string | null; note: string | null }>(this.db, `UPDATE co_driver_uses SET useful = $3,
      "notUsefulReason" = CASE WHEN $3 THEN NULL ELSE coalesce($4, "notUsefulReason") END,
      "notUsefulNote" = CASE WHEN $3 THEN NULL WHEN $6 THEN $5 ELSE "notUsefulNote" END
      WHERE id = $1 AND "userId" = $2 AND kind = 'STAFF' AND outcome = 'ANSWERED' RETURNING "notUsefulReason" AS reason, "notUsefulNote" AS note`, [id, user.id, dto.useful, dto.reason ?? null, note, dto.note !== undefined]);
    if (!rows.length) throw new NotFoundException();
    return { useful: dto.useful, reason: rows[0].reason, note: rows[0].note };
  }

  /**
   * Send to IT: the question becomes the person's own help request, due as any, with Co-driver's answer (if any) as an internal note.
   * With Telegram linked it is their private chat with the help bot (the bot says it got it there, and IT's replies go there); without,
   * nobody is messaged and IT sees "No Telegram" on the ticket. The same key twice answers with the request already made.
   */
  async send(user: User, dto: StaffSendDto) {
    this.allow(user);
    await this.switchOn();
    if (secretIn(dto.question) || (dto.answer && secretIn(dto.answer))) throw new BadRequestException('This looks like a password or code. Remove it before sending. Nothing was sent.');
    if (dto.useId) {
      const [use] = await this.db.query(`SELECT 1 FROM co_driver_uses WHERE id = $1 AND "userId" = $2 AND kind = 'STAFF'`, [dto.useId, user.id]);
      if (!use) throw new NotFoundException();
    }
    const already = await this.made(user, dto.key);
    if (already) return already;
    await onboardingLimit(this.db, 'staff-co-driver-send:' + user.id, 10, 3600);
    const chatId = await this.linked(user.id);
    const actions: HelpAction[] = [];
    const made = await this.db.transaction(async em => {
      const hours = (await em.query(`SELECT "answerHours" FROM help_settings WHERE id = 1`))[0]?.answerHours ?? 4;
      const question = dto.question.trim(), suggested = suggestKind(question);
      const [ticket]: { id: string; number: number; createdAt: Date }[] = await em.query(`INSERT INTO help_tickets (status, "chatId", "chatKind", source, quiet, "askerTelegramId", "askerName", "askerUserId",
        "matchedBy", "suggestedKind", language, "dueAt", "privateChatId", "requestKey", "askedAt", "createdAt", "lastActivityAt")
        VALUES ('WAITING_IT', $1, $2, 'CODRIVER', $3, $4, $5, $6, 'STAFF', $7, $8, $9, $1, $10, now(), now(), now()) ON CONFLICT ("requestKey") WHERE "requestKey" IS NOT NULL DO NOTHING
        RETURNING id, number, "createdAt"`,
        [chatId, chatId ? 'PRIVATE' : 'NONE', !chatId, chatId, `${user.firstName} ${user.lastName}`.trim().slice(0, 120), user.id, suggested, helpLanguage(question),
          addBusinessHours(new Date(), hours), dto.key]);
      if (!ticket) return null;
      await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text) VALUES ($1, 'ASKER', NULL, $2)`, [ticket.id, question]);
      // What Co-driver showed them comes from their browser, so it is kept as their own words, never as Co-driver's or IT's.
      const answer = dto.answer?.trim();
      if (answer) await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text, "createdAt") VALUES ($1, 'ASKER', NULL, $2, now() + interval '1 millisecond')`,
        [ticket.id, `From my Co-driver chat: ${answer}`.slice(0, 4000)]);
      // With Telegram: the bot's ticket message in their private chat, as for a request they wrote there.
      if (chatId && this.bot.enabled) actions.push({ op: 'send', chatId, text: ticketText({ number: ticket.number, kind: null, status: 'WAITING_IT', chatKind: 'PRIVATE' }),
        keyboard: kindKeyboard(ticket.number, suggested), record: { ticketId: ticket.id } });
      const alerts = await queueHelpAlert(em, 'IT_HELP_WAITING', ticket.id, this.telegram.enabled);
      return { ticket, alerts };
    });
    // Two presses at once: the second finds the first's request.
    if (!made) return (await this.made(user, dto.key)) ?? Promise.reject(new ConflictException('This was just sent. Reload and try again.'));
    await this.bot.run(actions);
    await this.bot.dispatch(made.alerts);
    return { number: ticketNumber(made.ticket.number), at: made.ticket.createdAt, telegram: !!chatId, already: false };
  }
  /** The request this key already made, when it is this person's; another person's key is refused. */
  private async made(user: User, key: string) {
    const [row]: { number: number; createdAt: Date; askerUserId: string | null; chatKind: string }[] = await this.db.query(`SELECT number, "createdAt", "askerUserId", "chatKind" FROM help_tickets WHERE "requestKey" = $1`, [key]);
    if (!row) return null;
    if (row.askerUserId !== user.id) throw new ConflictException('This request was already made. Reload and ask again.');
    return { number: ticketNumber(row.number), at: row.createdAt, telegram: row.chatKind === 'PRIVATE', already: true };
  }

  /** Staff rows older than 13 months go, at most once a day per instance, as IT's and claims' do. */
  private async cleanUp() {
    const today = new Date().toISOString().slice(0, 10);
    if (this.cleanedOn === today) return;
    this.cleanedOn = today;
    await this.db.query(`DELETE FROM co_driver_uses WHERE kind = 'STAFF' AND "createdAt" < now() - make_interval(months => 13)`).catch(() => { this.cleanedOn = ''; });
    await this.db.query(`DELETE FROM co_driver_staff_gaps WHERE month < (now() - make_interval(months => 13))::date`).catch(() => { this.cleanedOn = ''; });
  }
}

@Controller()
export class StaffCoDriverController {
  constructor(private readonly coDriver: StaffCoDriverService) {}
  @Roles(...STAFF_ASKERS) @Get('co-driver/staff') state(@Req() req: AuthRequest) { return this.coDriver.state(req.currentUser); }
  /** Stop in the chat (or leaving the page) closes the request: Claude is stopped and, if it hadn't answered, the question comes back. */
  @Roles(...STAFF_ASKERS) @Post('co-driver/staff/ask') @HttpCode(200)
  async ask(@Req() req: AuthRequest, @Res() res: Response, @Body() dto: StaffAskDto): Promise<void> {
    const stop = new AbortController();
    res.on('close', () => { if (!res.writableEnded) stop.abort(); });
    const result = await this.coDriver.ask(req.currentUser, dto, stop.signal);
    if (!res.writableEnded && !res.destroyed) res.status(200).json(result);
  }
  @Roles(...STAFF_ASKERS) @Post('co-driver/staff/send') @HttpCode(200) send(@Req() req: AuthRequest, @Body() dto: StaffSendDto) { return this.coDriver.send(req.currentUser, dto); }
  @Roles(...STAFF_ASKERS) @Post('co-driver/staff/uses/:id/useful') @HttpCode(200)
  useful(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CoDriverUsefulDto) { return this.coDriver.useful(req.currentUser, id, dto); }
}
