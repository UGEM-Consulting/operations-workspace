import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { IsArray, IsInt, IsOptional, IsString, MaxLength, Min, ArrayMaxSize } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { onboardingLimit } from '../onboarding/rate-limit';
import { Role, User, UserStatus } from '../users/user.entity';
import { TRY_FRAME } from '../updates/claim-intake';
import { reserveHelpKeyword } from '../updates/claude';
import { HelpBot } from '../updates/help-bot';
import { addBusinessHours, businessDaysPassed, inBusinessHours } from '../updates/help-hours';
import { noteJobFailure } from '../health/job-runs';
import { queueHelpAlert, ticketNumber } from '../updates/help-intake';
import { checkedProblemWords, decidePossible, keywordRules, UNKNOWN_IN_STAFF_GROUP, groupName, groupsToTell, keywordSettings, NOTICE_WORDS, problemWord, queuePossibleAlert } from '../updates/help-keywords';
import { helpLanguage, secretIn } from '../updates/help-words';
import { maskText } from '../updates/keywords';
import { TelegramClient, TelegramError } from '../updates/telegram.client';

/**
 * Section 74 (approved Dec 14, 2026): possible requests from group messages with a problem word. IT and administrators decide
 * (Create request, Add to their open request, Not IT's); the GM reads them, as IT tasks. Nobody is told anything in the group.
 */
const READERS = [Role.SYSTEM_ADMIN, Role.IT_SPECIALIST, Role.GENERAL_MANAGER];
const WRITERS = [Role.SYSTEM_ADMIN, Role.IT_SPECIALIST];
type Q = Pick<EntityManager, 'query'>;

export class PossibleDecisionDto { @IsInt() @Min(1) version!: number; }
export class KeywordTryDto {
  @IsString() @MaxLength(4000) text!: string;
  // The words as they are in the form, saved or not; omitted uses the saved ones.
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(200, { each: true }) words?: string[];
}

type Possible = { id: string; version: number; groupId: string; chatId: string; telegramMessageId: string | null; senderTelegramId: string; senderUsername: string | null;
  senderName: string | null; askerUserId: string | null; askerMemberId: string | null; matchedBy: string; text: string; aiKind: string | null; suggestedKind: string | null;
  urgent: boolean; messageAt: Date; dueAt: Date | null };
/** The open request a possible one can be added to: the same person, matched by their Telegram account (never a username alone). */
const ADD_TO_SQL = `(SELECT json_build_object('id', t.id, 'number', t.number, 'version', t.version) FROM help_tickets t
  WHERE p."matchedBy" IN ('STAFF','LINKED') AND t.status IN ('WAITING_IT','WAITING_THEM')
  AND ((p."askerUserId" IS NOT NULL AND t."askerUserId" = p."askerUserId") OR (p."askerMemberId" IS NOT NULL AND t."askerMemberId" = p."askerMemberId"))
  ORDER BY t."createdAt" DESC LIMIT 1)`;

@Injectable()
export class HelpPossibleService {
  constructor(private readonly db: DataSource, private readonly bot: HelpBot, private readonly telegram: TelegramClient) {}
  private allow(user: User, roles: Role[]) { if (user.status !== UserStatus.ACTIVE || !roles.includes(user.role)) throw new ForbiddenException(); }

  /** What waits for IT: urgent first, then oldest. Who wrote it as the workspace knows them, their words, the word and Claude's answer. */
  async list(user: User) {
    this.allow(user, READERS);
    const rows = await this.db.query(`SELECT p.id, p.version, p.text, p."aiSentText", p."foundWord", p."aiVerdict", p."aiSure", p."aiKind", p."aiBroken", p."aiSummary", p."aiFallback", p."decidedBy",
      p.urgent, p."messageAt", p."dueAt", (p."dueAt" < now()) AS overdue, p."matchedBy", p."senderName", p."senderUsername", p."groupId",
      coalesce(d."firstName" || ' ' || d."lastName", u."firstName" || ' ' || u."lastName", p."senderName", '@' || p."senderUsername", 'Someone in Telegram') AS name,
      CASE WHEN d.id IS NOT NULL THEN CASE WHEN d.position = 'DISPATCHER' THEN 'Dispatcher' WHEN d."supportType" = 'UPDATER' THEN 'Updater' ELSE 'Support' END
        WHEN u.id IS NOT NULL THEN 'Staff' END AS role,
      ${ADD_TO_SQL} AS "addTo"
      FROM help_possible p LEFT JOIN dispatch_members d ON d.id = p."askerMemberId" LEFT JOIN users u ON u.id = p."askerUserId"
      WHERE p.status = 'WAITING' ORDER BY p.urgent DESC, p."messageAt" ASC LIMIT 100`);
    const names = new Map<string, string>();
    for (const row of rows) if (!names.has(row.groupId)) names.set(row.groupId, await groupName(this.db, row.groupId));
    const [{ total }] = await this.db.query(`SELECT count(*)::integer AS total FROM help_possible WHERE status = 'WAITING'`);
    return { total, possible: rows.map((row: Record<string, unknown> & { groupId: string; addTo: { id: string; number: number; version: number } | null }) => {
      const { groupId, ...rest } = row;
      return { ...rest, group: names.get(groupId), addTo: row.addTo ? { ...row.addTo, number: ticketNumber(row.addTo.number) } : null };
    }), canWrite: WRITERS.includes(user.role) };
  }
  private async locked(em: EntityManager, id: string, version: number): Promise<Possible> {
    const [row]: Possible[] = await em.query(`SELECT * FROM help_possible WHERE id = $1 AND status = 'WAITING' FOR UPDATE`, [id]);
    if (!row) throw new NotFoundException('This possible request isn’t waiting any more.');
    if (row.version !== version) throw new ConflictException('This possible request changed meanwhile. Reload and try again.');
    return row;
  }
  private async decided(em: EntityManager, possible: Possible, outcome: 'CREATED' | 'ADDED' | 'NOT_IT', ticketId: string | null) {
    await em.query(`INSERT INTO help_possible_outcomes (outcome, urgent, "messageAt", "ticketId") VALUES ($1, $2, $3, $4)`, [outcome, possible.urgent, possible.messageAt, ticketId]);
    await em.query(`DELETE FROM help_possible WHERE id = $1`, [possible.id]);
  }
  /**
   * Create request: a help request for whoever wrote it, waiting for IT, with their message as the request. Nothing is posted in
   * the group: staff who connected Telegram get IT's answers privately from the bot; anyone else is answered directly (quiet).
   * An ordinary one is due from now; an urgent one keeps its due time from the message.
   */
  async create(user: User, id: string, dto: PossibleDecisionDto) {
    this.allow(user, WRITERS);
    return this.db.transaction(async em => {
      const possible = await this.locked(em, id, dto.version);
      const [chat] = possible.askerUserId && possible.matchedBy === 'STAFF' ? await em.query(`SELECT "chatId" FROM staff_telegram_links WHERE "userId" = $1`, [possible.askerUserId]) : [];
      const hours = (await em.query(`SELECT "answerHours" FROM help_settings WHERE id = 1`))[0]?.answerHours ?? 4;
      const [ticket]: { id: string; number: number }[] = await em.query(`INSERT INTO help_tickets (status, "chatId", "chatKind", "privateChatId", "groupId", "askerTelegramId", "askerUsername", "askerName",
        "askerUserId", "askerMemberId", "matchedBy", "suggestedKind", language, urgent, "dueAt", "alertedAt", source, quiet, "askedHow", "askedAt")
        VALUES ('WAITING_IT', $1, $2, $1, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, now(), 'KEYWORD', $14, 'TELEGRAM', $15) RETURNING id, number`,
        [chat?.chatId ?? null, chat ? 'PRIVATE' : 'NONE', possible.groupId, possible.senderTelegramId, possible.senderUsername, possible.senderName, possible.askerUserId,
          possible.askerMemberId, possible.matchedBy, possible.aiKind ?? possible.suggestedKind, helpLanguage(possible.text), possible.urgent,
          possible.urgent && possible.dueAt ? possible.dueAt : addBusinessHours(new Date(), hours), !chat, possible.messageAt]);
      // Their message as written, with its place in the group, so a tag of IT replying to it later joins this request.
      await em.query(`INSERT INTO help_messages ("ticketId", author, "senderTelegramId", text, "telegramMessageId", "telegramChatId", "createdAt") VALUES ($1, 'ASKER', $2, $3, $4, $5, $6)`,
        [ticket.id, possible.senderTelegramId, possible.text, possible.telegramMessageId, possible.chatId, possible.messageAt]);
      await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text) VALUES ($1, 'BOT', $2, $3)`,
        [ticket.id, user.id, `Created by IT from a message in ${await groupName(em, possible.groupId)}. Nobody was told in the group.`]);
      await this.decided(em, possible, 'CREATED', ticket.id);
      return { id: ticket.id, number: ticketNumber(ticket.number) };
    });
  }
  /** Add to: joins it to the same person's open request (matched by their Telegram account), as their words. */
  async add(user: User, id: string, dto: PossibleDecisionDto) {
    this.allow(user, WRITERS);
    const alerts: string[] = [];
    const result = await this.db.transaction(async em => {
      const possible = await this.locked(em, id, dto.version);
      const [{ addTo }] = await em.query(`SELECT ${ADD_TO_SQL} AS "addTo" FROM help_possible p WHERE p.id = $1`, [id]);
      if (!addTo) throw new ConflictException('They have no open request to add it to now. Create a request instead.');
      const [open]: { status: string; urgent: boolean; dueAt: Date | null }[] = await em.query(`SELECT status, urgent, "dueAt" FROM help_tickets WHERE id = $1 AND status IN ('WAITING_IT','WAITING_THEM') FOR UPDATE`, [addTo.id]);
      if (!open) throw new ConflictException('Their request closed meanwhile. Create a request instead.');
      await em.query(`INSERT INTO help_messages ("ticketId", author, "senderTelegramId", text, "telegramMessageId", "telegramChatId") VALUES ($1, 'ASKER', $2, $3, $4, $5)`,
        [addTo.id, possible.senderTelegramId, possible.text, possible.telegramMessageId, possible.chatId]);
      await em.query(`INSERT INTO help_messages ("ticketId", author, "userId", text) VALUES ($1, 'BOT', $2, $3)`, [addTo.id, user.id, `Added by IT from a message in ${await groupName(em, possible.groupId)}.`]);
      await em.query(`UPDATE help_tickets SET version = version + 1, "updatedAt" = now(), "lastActivityAt" = now() WHERE id = $1`, [addTo.id]);
      await this.decided(em, possible, 'ADDED', addTo.id);
      const now = new Date();
      if (possible.urgent) {
        // Urgent: the request is urgent too, due by the earlier of the two times (the possible one's is from the message), and IT
        // gets the urgent alert now in IT's hours, else at 8 AM (the help sweep), as for an urgent mention.
        const due = [open.status === 'WAITING_IT' ? open.dueAt : null, possible.dueAt ?? addBusinessHours(now, 1)].filter((at): at is Date => !!at).map(at => new Date(at)).sort((a, b) => a.getTime() - b.getTime())[0];
        // The urgent alert is only sent while IT hasn't written on the request (its send-time check and the 8 AM sweep); when IT
        // already has, IT is told it's waiting again (IT_HELP_WAITING) at once instead, so an urgent addition is never silent.
        const [{ answered }] = await em.query(`SELECT EXISTS(SELECT 1 FROM help_messages WHERE "ticketId" = $1 AND author = 'IT') AS answered`, [addTo.id]);
        const working = inBusinessHours(now) || answered;
        await em.query(`UPDATE help_tickets SET status = 'WAITING_IT', urgent = true, "startedAt" = CASE WHEN status = 'WAITING_THEM' THEN NULL ELSE "startedAt" END, "waitingSince" = NULL, "dueAt" = $2,
          "alertAt" = $3, "alertedAt" = $4 WHERE id = $1`, [addTo.id, due, working ? null : addBusinessHours(now, 0), working ? now : null]);
        if (working) alerts.push(...await queueHelpAlert(em, answered ? 'IT_HELP_WAITING' : 'IT_HELP_URGENT', addTo.id, this.telegram.enabled));
      } else if (open.status === 'WAITING_THEM') {
        // A request waiting for them: they wrote again, so it is IT's again, due again, and IT is told, as for other answers.
        const hours = open.urgent ? 1 : (await em.query(`SELECT "answerHours" FROM help_settings WHERE id = 1`))[0]?.answerHours ?? 4;
        await em.query(`UPDATE help_tickets SET status = 'WAITING_IT', "startedAt" = NULL, "waitingSince" = NULL, "dueAt" = $2 WHERE id = $1`, [addTo.id, addBusinessHours(now, hours)]);
        alerts.push(...await queueHelpAlert(em, 'IT_HELP_WAITING', addTo.id, this.telegram.enabled));
      }
      return { id: addTo.id, number: ticketNumber(addTo.number) };
    });
    await this.bot.dispatch(alerts);
    return result;
  }
  /** Not IT's: forgotten, its words deleted; only a count stays. */
  async notIt(user: User, id: string, dto: PossibleDecisionDto) {
    this.allow(user, WRITERS);
    await this.db.transaction(async em => this.decided(em, await this.locked(em, id, dto.version), 'NOT_IT', null));
    return { forgotten: true };
  }
  /** Settings' Try a message: the words as they are in the form, and Claude as the bot would ask (a try counts). Nothing is kept. */
  async tryMessage(user: User, dto: KeywordTryDto) {
    this.allow(user, [Role.SYSTEM_ADMIN]);
    await onboardingLimit(this.db, 'help-keyword-try:' + user.id, 60, 900);
    const text = dto.text.trim();
    if (!text) return { result: 'NONE' as const };
    if (/^\/it(@\w+)?(\s|$)/i.test(text)) return { result: 'COMMAND' as const };
    const set = await keywordSettings(this.db);
    const checked = dto.words ? checkedProblemWords(dto.words) : { keywords: set.problemWords };
    if ('problem' in checked) throw new BadRequestException(checked.problem);
    const found = problemWord(text, checked.keywords);
    if (!found) return { result: 'NONE' as const };
    const secret = secretIn(text);
    if (secret === 'PASSWORD') return { result: 'PASSWORD' as const, word: found.word };
    if (secret) return { result: 'CODE' as const, word: found.word };
    const rules = keywordRules(text);
    if (!this.bot.claudeConnected || !await reserveHelpKeyword(this.db, set.keywordLimit))
      return { result: rules ? 'POSSIBLE' as const : 'DROPPED' as const, word: found.word, urgent: rules === 'NEEDS_HELP',
        fallback: !this.bot.claudeConnected ? 'NO_CLAUDE' : 'LIMIT' };
    const answer = await this.bot.judge(`${TRY_FRAME.replace('the driver, or someone the bot doesn’t know', UNKNOWN_IN_STAFF_GROUP)}${maskText(text)}`);
    if (!('verdict' in answer)) return { result: rules ? 'POSSIBLE' as const : 'DROPPED' as const, word: found.word, urgent: rules === 'NEEDS_HELP', fallback: answer.fallback };
    if (answer.verdict === 'NOT' && answer.sure === 'HIGH') return { result: 'IGNORED' as const, word: found.word, claude: answer };
    return { result: 'POSSIBLE' as const, word: found.word, urgent: answer.broken && answer.verdict !== 'NOT', claude: answer };
  }
  /** Settings › IT: the keyword part (the switch, the words, the limit) and what became of this month's checks. */
  async month(q: Q) {
    const [counts] = await q.query(`SELECT count(*) FILTER (WHERE outcome = 'IGNORED')::integer AS ignored, count(*) FILTER (WHERE outcome = 'DROPPED')::integer AS dropped,
      count(*) FILTER (WHERE outcome = 'CREATED')::integer AS created, count(*) FILTER (WHERE outcome = 'ADDED')::integer AS added,
      count(*) FILTER (WHERE outcome = 'NOT_IT')::integer AS "notIt", count(*) FILTER (WHERE outcome = 'FORGOTTEN')::integer AS forgotten,
      (SELECT count(*)::integer FROM help_possible WHERE status = 'WAITING') AS waiting,
      coalesce((SELECT "helpKeywords" FROM claude_usage WHERE month = date_trunc('month', now() AT TIME ZONE 'America/New_York')::date), 0)::integer AS checked
      FROM help_possible_outcomes WHERE "decidedAt" >= (date_trunc('month', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York')`);
    return counts;
  }
  /**
   * The one notice per group (the user's decisions, Dec 14): while Look for IT problems is on, every group with help on gets it
   * once, by chat, never twice (a group linked again, or upgraded by Telegram, keeps its record: help_group_notices moves with it).
   * A group the bot can't post in now is tried again on the next sweep; one that removed the bot is never tried again.
   */
  private posting = false;
  async postNotices() {
    // One run at a time in this instance; another instance's run is kept apart by the claim below (sendingAt, a few minutes).
    if (!this.telegram.enabled || this.posting) return 0;
    this.posting = true;
    let posted = 0;
    try {
      for (const { chatId } of await groupsToTell(this.db)) {
        const claimed: unknown[] = await this.db.query(`INSERT INTO help_group_notices ("chatId", "sendingAt") VALUES ($1, now())
          ON CONFLICT ("chatId") DO UPDATE SET "sendingAt" = now() WHERE help_group_notices."sendingAt" IS NULL OR help_group_notices."sendingAt" < now() - interval '5 minutes' RETURNING "chatId"`, [chatId]);
        if (!claimed.length) continue;
        // Read after the claim: another run may have posted and released it since groupsToTell listed it.
        const [current]: { languages: string[] }[] = await this.db.query(`SELECT languages FROM help_group_notices WHERE "chatId" = $1`, [chatId]);
        const missing = NOTICE_WORDS.map(words => words.language).filter(language => !(current?.languages ?? []).includes(language));
        try {
          for (const words of NOTICE_WORDS.filter(item => missing.includes(item.language))) {
            await this.telegram.sendMessage(chatId, words.text);
            // Recorded only once Telegram took it, a language at a time.
            await this.db.query(`UPDATE help_group_notices SET languages = array_append(languages, $2), "postedAt" = now(), "failedAt" = NULL WHERE "chatId" = $1 AND NOT ($2 = ANY(languages))`, [chatId, words.language]);
          }
          posted++;
        } catch (error) {
          // Tried again after NOTICE_RETRY_HOURS (the bot may not be allowed to post there yet); never logged with the chat. A group
          // that removed the bot (403) is lost, as group alerts mark it, and is never tried again.
          if (error instanceof TelegramError && error.code === 'FORBIDDEN') await this.db.query(`UPDATE telegram_groups SET "lostAt" = now() WHERE "chatId" = $1 AND "unlinkedAt" IS NULL AND "lostAt" IS NULL`, [chatId]);
          await this.db.query(`UPDATE help_group_notices SET "failedAt" = now() WHERE "chatId" = $1`, [chatId]);
        } finally { await this.db.query(`UPDATE help_group_notices SET "sendingAt" = NULL WHERE "chatId" = $1`, [chatId]); }
      }
    } finally { this.posting = false; }
    return posted;
  }
  /**
   * Every 10 minutes (HelpService.sweep, after the tickets' own work): a possible request Claude never answered (the API stopped
   * mid-call) is decided by the words; an urgent one from outside IT's hours is alerted at 8 AM; an ordinary one with no new message
   * for 3 business days is forgotten (an urgent one never is); password sightings older than a week go. Notices aren't posted here.
   */
  async sweep(now = new Date()) {
    const alerts: string[] = [];
    // Each row on its own: one that fails is noted (the run shows failed) and the rest, and the alerts, still go.
    const each = async (work: () => Promise<void>) => { try { await work(); } catch (error) { noteJobFailure(error); } };
    try {
      const lost: { id: string }[] = await this.db.query(`SELECT id FROM help_possible WHERE status = 'CHECKING' AND "createdAt" < now() - interval '5 minutes'`);
      for (const { id } of lost) await each(async () => {
        const decided = await this.db.transaction(em => decidePossible(em, id, { fallback: 'LOST' }, this.telegram.enabled, now));
        alerts.push(...decided.alerts); await this.bot.run(decided.actions);
      });
      const morning: { id: string }[] = await this.db.query(`SELECT id FROM help_possible WHERE status = 'WAITING' AND urgent AND "alertAt" <= $1 AND "alertedAt" IS NULL`, [now]);
      for (const { id } of morning) await each(async () => { alerts.push(...await this.db.transaction(async em => {
        const [rows] = await em.query(`UPDATE help_possible SET "alertedAt" = now() WHERE id = $1 AND "alertedAt" IS NULL RETURNING id`, [id]);
        return rows.length ? (await queuePossibleAlert(em, id, true, this.telegram.enabled)).now : [];
      })); });
      // Forgotten 3 business days after the card's last message, so words just added never go with it.
      const waiting: { id: string; lastMessageAt: Date }[] = await this.db.query(`SELECT id, "lastMessageAt" FROM help_possible WHERE status = 'WAITING' AND NOT urgent`);
      for (const row of waiting) {
        if (!businessDaysPassed(row.lastMessageAt, 3, now)) continue;
        await each(() => this.db.transaction(async em => {
          const [gone]: [{ messageAt: Date }[], number] = await em.query(`DELETE FROM help_possible WHERE id = $1 AND status = 'WAITING' AND NOT urgent AND "lastMessageAt" < $2::timestamptz + interval '1 millisecond' RETURNING "messageAt"`, [row.id, row.lastMessageAt]);
          if (gone.length) await em.query(`INSERT INTO help_possible_outcomes (outcome, "messageAt") VALUES ('FORGOTTEN', $1)`, [gone[0].messageAt]);
        }));
      }
      await each(async () => { await this.db.query(`DELETE FROM help_password_seen WHERE "seenAt" < now() - interval '7 days'`); });
    } finally { await this.bot.dispatch(alerts); }
  }
}

@Controller()
export class HelpPossibleController {
  constructor(private readonly possible: HelpPossibleService) {}
  @Roles(...READERS) @Get('it/help-possible') list(@Req() req: AuthRequest) { return this.possible.list(req.currentUser); }
  @Roles(...WRITERS) @Post('it/help-possible/:id/create') @HttpCode(200) create(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PossibleDecisionDto) { return this.possible.create(req.currentUser, id, dto); }
  @Roles(...WRITERS) @Post('it/help-possible/:id/add') @HttpCode(200) add(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PossibleDecisionDto) { return this.possible.add(req.currentUser, id, dto); }
  @Roles(...WRITERS) @Post('it/help-possible/:id/not-it') @HttpCode(200) notIt(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PossibleDecisionDto) { return this.possible.notIt(req.currentUser, id, dto); }
  @Roles(Role.SYSTEM_ADMIN) @Post('settings/help/keywords/try') @HttpCode(200) try(@Req() req: AuthRequest, @Body() dto: KeywordTryDto) { return this.possible.tryMessage(req.currentUser, dto); }
}
