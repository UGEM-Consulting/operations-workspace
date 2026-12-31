import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { HelpBot } from './help-bot';
import { endConnections } from './help-disconnect';
import { helpIntake, helpStart, helpTap, privateHelpLine, type HelpAction } from './help-intake';
import { JOB_RULES, recordRun, trackJob } from '../health/job-runs';
import { updatedRows } from '../../common/changed-rows';
import { BadRequestException, BeforeApplicationShutdown, Injectable, Logger, OnApplicationBootstrap, Optional, ServiceUnavailableException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, IsNull, MoreThan } from 'typeorm';
import { webOrigins } from '../../config/environment';
import { EmailService } from '../email/email.service';
import { type MessageReason, NEVER_RETRY } from '../../common/delivery-reasons';
import { ApplicationActivity, ApplicationReview, DispatcherApplication, Invitation } from '../onboarding/entities';
import { onboardingLimit } from '../onboarding/rate-limit';
import { DECISION_STATUSES, type DecisionStatus, statusMessage } from './status-messages';
import { TelegramClient, TelegramError, type TelegramMessage } from './telegram.client';
import { chatMembership, claimIntake, claimTap, queueReportAlerts, type BotWork } from './claim-intake';
import { ClaimBot } from './claim-bot';
import { CLAUDE_TIMEOUT_MS, TRANSLATE_TIMEOUT_MS } from './claude';
import { isRecoveryChat, linkGroup, RECOVERY_GROUP_ONLY, stopClaimsIn } from './groups';
import { ApplicantUpdateDelivery, ApplicantUpdateSettings, StaffTelegramLinkToken, TelegramLinkToken, TelegramPollState, type UpdateChannel } from './updates.entity';

const LINK_TTL_MS = 30 * 60000;
// Claim reports (section 50) come from group messages, so the bot reads its updates by itself as well as on demand. Section 53's
// buttons must answer at once, so it keeps a waiting read open (waitLoop); with no recorded bot yet, or after failures, it
// checks every CLAIM_POLL_MS instead.
export const CLAIM_POLL_MS = JOB_RULES.TELEGRAM_READ.everyMs;
/** How long shutdown waits for the claims bot's queued messages. */
const SHUTDOWN_BOT_MS = 10000;
/** How long one instance keeps the waiting read (renewed every round, at most 25 seconds apart) before another may take it. */
const WAIT_LEASE_SECONDS = 90;
// Serializes Telegram polling across API instances so each update is handled once.
const POLL_LOCK = 42002031;
// A read Telegram refuses because another is open (409) is normal for a moment. When it goes on this long, for every read or
// for the waiting read (Telegram ends one when another starts, so a second program ends ours each time while our short reads
// still work), something else is using the bot, and System health says so (CONFLICT).
export const CONFLICT_AFTER_MS = 5 * 60_000;
/** A reply to send after the poll: the chat, the text and, in a group with topics, the topic it goes to. */
type Reply = [chatId: string, text: string, threadId?: number];
/** The claims bot's work in a group after the poll (section 53), with the tap to answer first when it came from a button. */
type GroupWork = { chatId: string; threadId?: number; work: BotWork[]; tap?: { id: string; answer: string | null } };
// Updates handled per check; the rest wait for the next check, so the lock and connection are held briefly.
export const POLL_BATCH = 20;
// Group messages (section 50) can outrun one batch: a check keeps reading batches until one comes back short, for up to this long.
export const POLL_BUDGET_MS = 15000;
// An update that fails this many times in a row is skipped.
export const MAX_UPDATE_TRIES = 3;
/** How long an update must keep failing before it is skipped (with MAX_UPDATE_TRIES), so overlapping checks can't skip it in seconds. */
export const SKIP_AFTER_MS = 5 * 60_000;
/** How far below the stored position an unread update must be to show the position is another bot's (one batch is 20). */
export const FOREIGN_MARGIN = 1000;
/**
 * Whether an update's error is one that passes: the database's connection (08), a serialization failure or deadlock (40001,
 * 40P01), a statement timeout or shutdown (57014, 57P0x), too few resources (53), or the connection dropping on the way. An
 * update is tried again for these however often; any other error counts as permanent once MAX_UPDATE_TRIES and SKIP_AFTER_MS
 * are used up, so one message that will always fail never stops the bot behind it.
 */
export function passingFailure(error: unknown): boolean {
 const code = (error as { code?: unknown })?.code, message = error instanceof Error ? error.message : '';
 if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return /^(08|53|40001|40P01|57014|57P0[1-3])/.test(code);
 if (typeof code === 'string' && /^(ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|EHOSTUNREACH|ENETUNREACH|EAI_AGAIN)$/.test(code)) return true;
 return /Connection terminated|connection timeout|Client has encountered a connection error|timeout exceeded when trying to connect/i.test(message);
}
// Outbox recovery: rows still PENDING ten minutes after their decision (or after a failed attempt), longer than an
// unclaimed send by an older API version can take during an overlapping deploy, and SENDING claims
// older than ten minutes (a sender that died) are claimed again, up to five attempts in total.
export const DELIVERY_RETRY = { sweepMs: JOB_RULES.STAFF_ALERTS.everyMs, pendingAfter: '10 minutes', claimTimeout: '10 minutes', maxAttempts: 5, batch: 50 } as const;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
type Claimed = Pick<ApplicantUpdateDelivery, 'id' | 'reviewId' | 'channel' | 'status' | 'attempts'>;

@Injectable()
export class UpdatesService implements OnApplicationBootstrap, BeforeApplicationShutdown {
 private readonly logger = new Logger('ApplicantUpdates');
 private timer: NodeJS.Timeout | null = null;
 private pollTimer: NodeJS.Timeout | null = null;
 private readonly stopWaiting = new AbortController();
 /** This instance, for the waiting read's lease (telegram_poll_state."waiterId"). */
 private readonly waiterId = randomUUID();
 private readonly bot: ClaimBot;
 /** The claims bot's work still going, in order (section 53). */
 private botWork: Promise<void> = Promise.resolve();
 // Section 69: the help bot's work has its own queue, so a claims bot failure never holds it up (deleting a password included).
 private helpWork: Promise<void> = Promise.resolve();
 /** Resolves once the claims bot's work queued so far is done (tests, and shutdown). */
 claimBotIdle() { return Promise.all([this.botWork, this.helpWork]).then(() => this.helpBot.idle()); }
 private lastPollFailure: string | null = null;
 /** When this instance's reads began meeting only conflicts; null after one that read. */
 private conflictSince: number | null = null;
 /** When this instance's waiting read began being ended by another each time; null after one that completed. */
 private waitConflictSince: number | null = null;
 /** Failed tries per Telegram update, so one that keeps failing is skipped instead of stopping the bot. */
 private readonly failedUpdates = new Map<number, { tries: number; since: number }>();
 private sweeping = false;
 constructor(private readonly db: DataSource, private readonly email: EmailService, private readonly telegram: TelegramClient, private readonly config: ConfigService,
  // The app always injects the bot (with Claude and storage). The fallback is only for a second service a test builds by hand, which
  // never asks Claude, so it never ignores a report and has no stored copies to remove.
  @Optional() private readonly moduleRef?: ModuleRef, @Optional() claimBot?: ClaimBot, @Optional() helpBot?: HelpBot) {
  this.bot = claimBot ?? new ClaimBot(db, telegram); this.helpBot = helpBot ?? new HelpBot(db, telegram);
 }
 // Section 69: IT help requests' messages, sent after each update commits.
 private readonly helpBot: HelpBot;
 onApplicationBootstrap() {
  if (this.timer) clearInterval(this.timer);
  this.sweep();
  this.timer = setInterval(() => this.sweep(), JOB_RULES.APPLICANT_UPDATES.everyMs);
  this.timer.unref();
  if (this.pollTimer) clearInterval(this.pollTimer);
  if (this.telegram.enabled && this.config.get('NODE_ENV') !== 'test') void this.waitLoop();
 }
 async beforeApplicationShutdown() {
  // Stop claiming new work; deliveries already in flight are drained by EmailService on shutdown.
  if (this.timer) clearInterval(this.timer);
  this.timer = null;
  if (this.pollTimer) clearInterval(this.pollTimer);
  this.pollTimer = null;
  this.stopWaiting.abort();
  // Another instance may take the waiting read at once instead of after the lease runs out.
  void this.db.query(`UPDATE telegram_poll_state SET "waiterId" = NULL, "waiterUntil" = NULL WHERE id = 1 AND "waiterId" = $1`, [this.waiterId]).catch(() => undefined);
  // The claims bot's queued messages go out first (up to 10 seconds), so a report saved just before a deploy still gets its
  // number in the group instead of waiting for its reservation to run out.
  await Promise.race([Promise.all([this.botWork, this.helpWork]), new Promise(resolve => setTimeout(resolve, SHUTDOWN_BOT_MS).unref())]);
  // Then the Claude calls that work started, with their own wait (a call alone may take CLAUDE_TIMEOUT_MS), so an answer is recorded.
  // A batch of translations stops starting new ones (section 66); one cut off is given up by the next instance's sweep.
  this.bot.stopTranslating();
  // Both waits run together: a translation under way may take up to TRANSLATE_TIMEOUT_MS, so it gets its own, longer wait.
  await Promise.all([
   Promise.race([this.bot.claudeIdle(), new Promise(resolve => setTimeout(resolve, CLAUDE_TIMEOUT_MS + 2_000).unref())]),
   Promise.race([this.bot.translateIdle(), new Promise(resolve => setTimeout(resolve, TRANSLATE_TIMEOUT_MS + 2_000).unref())]),
  ]);
 }
 /**
  * Section 53: waits on Telegram (up to 25 seconds at a time) and reads the moment anything arrives, so a tap on a button is
  * answered at once. The wait holds no database connection or lock, and asks with the stored position, so it confirms nothing
  * new. Only while the stored position is this bot's: after a token change pollTelegram first decides where to read from (a
  * wait with another bot's position would confirm, and so lose, the new bot's messages). Every wait ends with a read, which
  * also closes questions nobody answered. A conflict (a check reading at the same moment) just reads; other failures wait longer.
  * Only one instance waits: Telegram ends a waiting read when another starts, so two instances (an overlapping deploy) would end
  * each other's every second. The one holding the lease (WAIT_LEASE, renewed each round) waits; the others read every 30 seconds.
  */
 private async waitLoop() {
  const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms).unref());
  let failures = 0, conflicts = 0;
  while (!this.stopWaiting.signal.aborted) {
   try {
    const [state] = await updatedRows<{ updateOffset: string; botId: string | null }>(this.db, `UPDATE telegram_poll_state SET "waiterId" = $1, "waiterUntil" = now() + interval '${WAIT_LEASE_SECONDS} seconds'
     WHERE id = 1 AND ("waiterId" IS NULL OR "waiterId" = $1 OR "waiterUntil" < now()) RETURNING "updateOffset", "botId"`, [this.waiterId]);
    if (!state || state.botId !== this.telegram.botId) { this.waitConflictSince = null; await this.pollTelegram().catch(() => undefined); await pause(CLAIM_POLL_MS); continue; }
    const waiting = await this.telegram.waitForUpdates(Number(state.updateOffset), this.stopWaiting.signal);
    conflicts = 0; this.waitConflictSince = null;
    // A read that fails (the database down, an update that keeps failing) leaves the update waiting, so the next wait would
    // end at once: each failure in a row waits longer, as the timer did, instead of asking again every moment.
    const read = await this.pollTelegram().then(result => result ?? 'READ', () => 'FAILED' as const);
    if (read === 'FAILED') { failures += 1; await pause(this.backOff(failures)); continue; }
    failures = 0;
    // A check elsewhere holding the lock leaves the update unread: wait until it's done (asking the database, not Telegram)
    // instead of asking Telegram again every moment while it reads.
    if (read === 'BUSY') await this.lockFree();
    else if (waiting) await pause(300);
   } catch (error) {
    if (this.stopWaiting.signal.aborted) return;
    this.waitConflictSince = error instanceof TelegramError && error.code === 'CONFLICT' ? this.waitConflictSince ?? Date.now() : null;
    // One conflict is a check reading at the same moment; more in a row are something else reading with this bot, so each waits longer.
    if (error instanceof TelegramError && error.code === 'CONFLICT' && ++conflicts < 3) { await this.pollTelegram().catch(() => undefined); await pause(1000); continue; }
    failures += 1;
    await pause(this.backOff(failures));
    await this.pollTelegram().catch(() => undefined);
   }
  }
 }

 /** Waits (up to a read's budget) until no check holds the poll lock, asking briefly without holding a connection. */
 private async lockFree() {
  for (const until = Date.now() + POLL_BUDGET_MS + 5000; Date.now() < until;) {
   const [{ free }] = await this.db.query('SELECT CASE WHEN pg_try_advisory_lock($1) THEN pg_advisory_unlock($1) ELSE false END AS free', [POLL_LOCK]);
   if (free) return;
   await new Promise(resolve => setTimeout(resolve, 500).unref());
  }
 }
 /** How long the waiting read rests after failures in a row: 2, 4, 8, 16 seconds, then every 30 seconds. */
 private backOff(failures: number) { return Math.min(CLAIM_POLL_MS, 1000 * 2 ** Math.min(failures, 5)); }

 private async settingsFor(em: EntityManager, applicationId: string) {
  return await em.getRepository(ApplicantUpdateSettings).findOneBy({ applicationId })
   ?? em.getRepository(ApplicantUpdateSettings).create({ applicationId, email: true, telegram: false, telegramChatId: null, telegramUsername: null, telegramLinkedAt: null });
 }
 /** Applicant projection: choices and connection state only, never the chat id. */
 async view(em: EntityManager, applicationId: string) {
  const settings = await this.settingsFor(em, applicationId);
  return { email: settings.email, telegram: settings.telegram, emailAvailable: this.email.enabled, telegramAvailable: this.telegram.enabled,
   telegramConnected: !!settings.telegramChatId, telegramUsername: settings.telegramUsername };
 }
 async save(em: EntityManager, application: DispatcherApplication, invitation: Invitation, input: { email: boolean; telegram: boolean }) {
  if (!input.email && !input.telegram) throw new BadRequestException('Choose at least one way to receive updates.');
  if (input.telegram && !this.telegram.enabled) throw new BadRequestException('Telegram updates are not available yet.');
  // An upsert, because a Telegram connection may be creating this row at the same moment.
  const [settings]: { telegramChatId: string | null }[] = await em.query(`INSERT INTO applicant_update_settings ("applicationId",email,telegram) VALUES ($1,$2,$3)
   ON CONFLICT ("applicationId") DO UPDATE SET email=EXCLUDED.email, telegram=EXCLUDED.telegram, "updatedAt"=now() RETURNING "telegramChatId"`, [application.id, input.email, input.telegram]);
  // Telegram only is allowed once a chat is connected; otherwise decisions would reach nobody. Rolls back the upsert.
  if (!input.email && !settings.telegramChatId) throw new BadRequestException('Connect Telegram before turning off email updates.');
  await em.getRepository(ApplicationActivity).save({ invitationId: invitation.id, actorId: null, event: 'UPDATE_PREFERENCES_CHANGED' });
  return this.view(em, application.id);
 }
 /** A one-time https://t.me/<bot>?start=<token> link; the raw token is returned once and only its hash is stored. */
 async connectLink(em: EntityManager, application: DispatcherApplication) {
  if (!this.telegram.enabled) throw new BadRequestException('Telegram updates are not available yet.');
  await onboardingLimit(this.db, 'telegram-link:' + application.id, 10, 3600);
  const token = randomBytes(32).toString('base64url');
  await em.getRepository(TelegramLinkToken).save({ applicationId: application.id, tokenHash: hash(token), expiresAt: new Date(Date.now() + LINK_TTL_MS), consumedAt: null });
  return { url: `https://t.me/${this.telegram.botUsername}?start=${token}`, expiresAt: new Date(Date.now() + LINK_TTL_MS) };
 }
 /** Reads new Start messages from the bot (on demand, instead of a public webhook), then returns this applicant's view. */
 async checkConnection(application: DispatcherApplication) {
  if (!this.telegram.enabled) throw new BadRequestException('Telegram updates are not available yet.');
  await onboardingLimit(this.db, 'telegram-check:' + application.id, 30, 600);
  await this.pollTelegram();
  return this.view(this.db.manager, application.id);
 }
 async disconnect(em: EntityManager, application: DispatcherApplication, invitation: Invitation) {
  await em.query(`INSERT INTO applicant_update_settings ("applicationId",email,telegram) VALUES ($1,true,false)
   ON CONFLICT ("applicationId") DO UPDATE SET email=true, telegram=false, "telegramChatId"=NULL, "telegramUsername"=NULL, "telegramLinkedAt"=NULL, "updatedAt"=now()`, [application.id]);
  await em.getRepository(ApplicationActivity).save({ invitationId: invitation.id, actorId: null, event: 'TELEGRAM_DISCONNECTED' });
  return this.view(em, application.id);
 }
 /** Reads new bot messages (applicant and staff connect links, /stop) under the polling lock; also used for staff checks. */
 async pollTelegram(wait = false): Promise<'BUSY' | void> {
  // Check now (wait) while another check is reading: wait for it (up to its budget) without holding a connection, asking
  // briefly whether the lock is free; then read what's left. Everything else doesn't wait.
  if (wait) await this.lockFree();
  const runner = this.db.createQueryRunner(), replies: Reply[] = [], alerts: string[] = [], groupWork: GroupWork[] = [], helpWork: HelpAction[] = [];
  let failure: string | null = null, notSaved = false, read = false, conflicted = false;
  try {
   await runner.connect();
   const [{ locked }] = await runner.query('SELECT pg_try_advisory_lock($1) AS locked', [POLL_LOCK]);
   // Another check is reading updates right now: other checks just let it; Check now says so instead of reporting a read.
   if (!locked) { if (wait) throw new ServiceUnavailableException('Another check is still reading Telegram. Try again in a moment.'); return 'BUSY'; }
   // (Check now's 503 passes the catch below untouched: it isn't a failure of the bot.)
   try {
    const started = Date.now();
    let updates: Awaited<ReturnType<TelegramClient['getUpdates']>>;
    do {
    let state = await runner.manager.findOneBy(TelegramPollState, { id: 1 });
    // The position belongs to one bot. Another bot (the token was replaced) numbers its updates separately, so its read starts
    // over instead of skipping everything below the old bot's number.
    const bot = this.telegram.botId;
    if (state && bot && state.botId !== bot) {
     const changed = state.botId !== null || await this.foreignPosition(Number(state.updateOffset));
     await runner.manager.update(TelegramPollState, { id: 1 }, { botId: bot, ...(changed ? { updateOffset: '0' } : {}) });
     if (changed) this.logger.log('Telegram bot changed: reading its updates from the start');
     state = { ...state, botId: bot, updateOffset: changed ? '0' : state.updateOffset };
    }
    const batch = await this.readBatch(Number(state?.updateOffset ?? 0));
    if (batch) read = true; else conflicted = true;
    updates = batch ?? [];
    for (const update of updates) {
     // Each update commits with the offset past it, so a failure re-reads only unprocessed updates
     // and a connect link is never consumed by an update that is read again.
     // Alerts this update queues are sent only once its save has committed.
     const queued: string[] = [];
     let reply: Reply | null;
     const work: GroupWork[] = [], help: HelpAction[] = [];
     try {
      reply = await runner.manager.transaction(async em => {
       // The bot added to a group or removed from it: the group is recorded for Groups and keywords (section 50), and one that
       // turned on by itself gets the pinned how-to (section 53).
       const member = update.my_chat_member;
       if (member && (member.chat.type === 'group' || member.chat.type === 'supergroup')) {
        const pin = await chatMembership(em, member.chat, ['left', 'kicked'].includes(member.new_chat_member?.status ?? ''), member.new_chat_member?.status === 'administrator');
        if (pin.length) work.push({ chatId: String(member.chat.id), work: pin });
       }
       // A tap on one of the claims bot's buttons (section 53).
       const tap = update.callback_query;
       // A tap on a help request's button (section 69), in a group or a private chat.
       // Section 98: nor is a tap in the Load recovery group read (a button from before the group was linked as it).
       const quiet = !!tap?.message && await isRecoveryChat(em, String(tap.message.chat.id));
       const helped = !quiet && tap?.data?.startsWith('h:') ? await helpTap(em, tap as Parameters<typeof helpTap>[1], this.telegram.enabled) : null;
       if (helped) { help.push({ op: 'answer', callbackId: tap!.id, text: helped.answer }, ...helped.actions); queued.push(...helped.alerts); }
       else if (!quiet && tap?.message && ['group', 'supergroup'].includes(tap.message.chat.type)) {
        const tapped = await claimTap(em, tap);
        if (tapped.alertReportId) queued.push(...await queueReportAlerts(em, tapped.alertReportId, this.telegram.enabled));
        queued.push(...(tapped.accidentAlerts ?? []));
        work.push({ chatId: String(tap.message.chat.id), work: tapped.work, tap: { id: tap.id, answer: tapped.answer } });
       } else if (tap) work.push({ chatId: '', work: [], tap: { id: tap.id, answer: null } });
       const result = await this.handle(em, update.message, queued, work, help);
       await em.update(TelegramPollState, { id: 1 }, { updateOffset: String(update.update_id + 1) });
       return result;
      });
     } catch (error) {
      // One update the bot can't handle is tried again on the next runs, then skipped (with a safe code), so it never stops
      // group links, connect links, /stop or claim reports behind it.
      // Counted across every check (the timer, Check now, connect and link checks overlap), so it must also have kept failing
      // for SKIP_AFTER_MS, and never for a failure that passes (passingFailure), which is tried again however often.
      const seen = this.failedUpdates.get(update.update_id), tries = (seen?.tries ?? 0) + 1, since = seen?.since ?? Date.now();
      if (tries < MAX_UPDATE_TRIES || Date.now() - since < SKIP_AFTER_MS || passingFailure(error)) { this.failedUpdates.set(update.update_id, { tries, since }); notSaved = true; throw error; }
      this.failedUpdates.delete(update.update_id);
      const code = typeof (error as { code?: unknown })?.code === 'string' && /^[0-9A-Z]{5}$/.test((error as { code: string }).code) ? (error as { code: string }).code : 'FAILED';
      this.logger.warn(`Telegram update skipped after ${tries} failed tries: ${code}`);
      await runner.manager.update(TelegramPollState, { id: 1 }, { updateOffset: String(update.update_id + 1) });
      continue;
     }
     this.failedUpdates.delete(update.update_id);
     alerts.push(...queued);
     groupWork.push(...work);
     helpWork.push(...help);
     if (reply) replies.push(reply);
    }
    } while (updates.length === POLL_BATCH && Date.now() - started < POLL_BUDGET_MS);
   } finally { await runner.query('SELECT pg_advisory_unlock($1)', [POLL_LOCK]); }
  } catch (error) {
   if (error instanceof ServiceUnavailableException) throw error;
   // A Telegram code when Telegram failed; NOT_SAVED only when an update itself couldn't be saved; anything else (the
   // database before anything was read) is FAILED.
   failure = error instanceof TelegramError ? error.code : notSaved ? 'NOT_SAVED' : 'FAILED';
  } finally { await runner.release(); }
  // Courtesy replies go out after the lock and connection are released. A failed reply changes nothing.
  for (const [chatId, text, threadId] of replies) await this.telegram.sendMessage(chatId, text, undefined, threadId).catch(() => undefined);
  // The claims bot's taps, messages and questions (section 53), each tap answered first so its button stops spinning, and then
  // questions nobody answered close. They run after the check answers (a connect or link check, or Check now, never waits for
  // them), one check's work after the last one's, so a group sees them in order. Never fails the check.
  if (this.telegram.enabled) this.botWork = this.botWork.then(async () => {
   const edited = new Set<string>();
   for (const item of groupWork) {
    if (item.tap) await this.telegram.answerTap(item.tap.id, item.tap.answer ?? undefined).catch(() => undefined);
    if (item.work.length) await this.bot.run(item.chatId, item.threadId, item.work, edited);
   }
   await this.bot.expire();
  }).catch(() => undefined);
  if (this.telegram.enabled && helpWork.length) this.helpWork = this.helpWork.then(() => this.helpBot.run(helpWork)).catch(() => undefined);
  // The claims manager's alerts for new claim reports, after commit (NotificationsService sends them; its sweeper retries).
  if (alerts.length) {
   const { NotificationsService } = await import('./notifications.service');
   this.moduleRef?.get(NotificationsService, { strict: false }).dispatch(alerts);
  }
  if (read) this.conflictSince = null;
  // Nothing read and nothing else wrong: neither a good read nor, until it lasts, a failure.
  const refused = conflicted && !read && !failure, rival = this.waitConflictSince !== null && Date.now() - this.waitConflictSince >= CONFLICT_AFTER_MS;
  const lasting = !failure && (rival || refused && await this.conflictLasts());
  const shown = failure ?? (lasting ? 'CONFLICT' : refused ? this.lastPollFailure : null);
  if (shown !== this.lastPollFailure) { if (shown) this.logger.warn(`Telegram update check failed: ${shown}`); else this.logger.log('Telegram update checks work again'); }
  this.lastPollFailure = shown;
  // System health (section 67 part 2): when Telegram was last read, and why it last failed (a safe code).
  const problem = failure ?? (lasting ? 'CONFLICT' : null);
  await recordRun(this.db, 'TELEGRAM_READ', problem ? { code: problem } : undefined, refused ? 'UNFINISHED' : undefined);
  // Only the claims manager's Check now (wait) hears that group messages couldn't be saved; a connect or link check isn't about them.
  if (failure === 'NOT_SAVED' && wait) throw new ServiceUnavailableException('Some Telegram messages couldn’t be saved. They’ll be tried again in a minute.');
  if (failure === 'NOT_SAVED' || failure === 'FAILED') throw new ServiceUnavailableException('Telegram messages couldn’t be checked just now. Try again in a minute.');
  if (failure) throw new ServiceUnavailableException('Telegram could not be reached. Try again in a minute.');
 }
 /**
  * One batch of updates. Telegram refuses a read while another is open (409): the waiting read (section 53) usually is, so a
  * check that meets it tries once more and then counts as nothing new (null), instead of saying Telegram couldn't be reached.
  */
 private async readBatch(offset: number) {
  for (let attempt = 0; ; attempt++) {
   try { return await this.telegram.getUpdates(offset, POLL_BATCH); }
   catch (error) {
    if (!(error instanceof TelegramError && error.code === 'CONFLICT')) throw error;
    if (attempt) return null;
    await new Promise(resolve => setTimeout(resolve, 500));
   }
  }
 }
 /**
  * Whether conflicts are all this bot has met for CONFLICT_AFTER_MS: on this instance, and on any other (the last good read
  * recorded), so an instance beside the one that keeps the waiting read open never reports it.
  */
 private async conflictLasts() {
  this.conflictSince ??= Date.now();
  if (Date.now() - this.conflictSince < CONFLICT_AFTER_MS) return false;
  const [row]: { lastOkAt: Date | null }[] = await this.db.query(`SELECT "lastOkAt" FROM job_runs WHERE job = 'TELEGRAM_READ'`).catch(() => [{ lastOkAt: new Date() }]);
  return !row?.lastOkAt || Date.now() - row.lastOkAt.getTime() >= CONFLICT_AFTER_MS;
 }
 /**
  * With no bot recorded (the first check after this version deploys, whatever token it runs with), whether the stored position
  * is another bot's. Telegram keeps unread updates and confirms only those below the offset a check sends, so for the bot the
  * position was read with nothing unread lies far below it (only the last batch, read but not confirmed yet). The oldest
  * unread update, asked for with offset 0 (which confirms nothing), far below the position means a new bot's numbers.
  */
 private async foreignPosition(offset: number): Promise<boolean> {
  if (!offset) return false;
  for (let attempt = 0; ; attempt++) {
   try {
    const [oldest] = await this.telegram.getUpdates(0, 1);
    return !!oldest && oldest.update_id < offset - FOREIGN_MARGIN;
   } catch (error) {
    // The waiting read is open (section 53): a moment later it has ended or read; a third conflict is a real failure.
    if (!(error instanceof TelegramError && error.code === 'CONFLICT') || attempt >= 2) throw error;
    await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
   }
  }
 }
 /** Applies one bot message inside the caller's transaction and returns the reply to send afterwards, if any. */
 private async handle(em: EntityManager, message: TelegramMessage | undefined, alerts: string[], work: GroupWork[] = [], help: HelpAction[] = []): Promise<Reply | null> {
  if (!message) return null;
  const text = (message.text ?? '').trim(), chatId = String(message.chat.id);
  // Section 98: nothing written in the Load recovery group is read, kept or sent to Claude: not by IT help, nor by claims below.
  const quiet = (message.chat.type === 'group' || message.chat.type === 'supergroup') && await isRecoveryChat(em, chatId);
  // IT help requests (section 69) first, so /it in a claims group never becomes a possible claim.
  if (!quiet) {
   const asked = await helpIntake(em, message, this.telegram.botUsername, this.telegram.enabled, this.helpBot.claudeConnected);
   if (asked.handled) { help.push(...asked.actions); alerts.push(...asked.alerts); if (!asked.also) return null; }
  }
  // A group (section 34): only an administrator's one-time /link code does anything there.
  if (message.chat.type === 'group' || message.chat.type === 'supergroup') {
   // In a group with topics the reply goes to the message's topic, where the person who wrote it will see it.
   const topic = message.is_topic_message ? message.message_thread_id : undefined;
   // A group upgraded to a supergroup (turning on topics does it) gets a new id: a linked department or team group moves to it,
   // so its alerts and announcements keep arriving. Either of Telegram's two upgrade messages does it; the second finds nothing.
   const moved = message.migrate_to_chat_id ? [chatId, String(message.migrate_to_chat_id)] : message.migrate_from_chat_id ? [String(message.migrate_from_chat_id), chatId] : null;
   if (moved) await em.query(`UPDATE telegram_groups SET "chatId" = $2 WHERE "chatId" = $1 AND "unlinkedAt" IS NULL
    AND NOT EXISTS(SELECT 1 FROM telegram_groups g WHERE g."chatId" = $2 AND g."unlinkedAt" IS NULL)`, moved);
   // Section 74: the notice a group got once stays given after the upgrade.
   if (moved) await em.query(`UPDATE help_group_notices SET "chatId" = $2 WHERE "chatId" = $1 AND NOT EXISTS(SELECT 1 FROM help_group_notices n WHERE n."chatId" = $2)`, moved);
   const reply = await linkGroup(em, this.db, message.chat, text);
   if (reply) return [chatId, reply, topic];
   // /it and /claim are answered, so nobody thinks they were read. An upgrade still moves the group's claims record, which stays off.
   if (quiet && !moved) {
    const command = /^\/(?:it|claim)(?:@([A-Za-z0-9_]+))?(?![\w@])/i.exec((message.text ?? message.caption ?? '').trim());
    return command && (!command[1] || command[1].toLowerCase() === this.telegram.botUsername?.toLowerCase()) ? [chatId, RECOVERY_GROUP_ONLY, topic] : null;
   }
   if (message.from?.is_bot && !!this.telegram.botUsername && message.from.username?.toLowerCase() === this.telegram.botUsername.toLowerCase()) return null;
   // Claims (section 50): a claim report is kept, or the message is dropped here and nothing about it is saved.
   const intake = await claimIntake(em, message, this.telegram.botUsername, this.bot.claudeConnected);
   if (moved && await isRecoveryChat(em, moved[1])) { await stopClaimsIn(em, moved[1]); return null; }
   if (intake.alertReportId) alerts.push(...await queueReportAlerts(em, intake.alertReportId, this.telegram.enabled));
   if (intake.work.length) work.push({ chatId, threadId: topic, work: intake.work });
   return null;
  }
  if (message.chat.type !== 'private') return null;
  if (/^\/claim\b/i.test(text)) return [chatId, 'Claim reports come from your truck or team group, so we know where they came from. Nothing was saved.'];
  if (/^\/link\b/.test(text)) return [chatId, 'Send this code in the group you want to link, not here. Add the bot to the group first.'];
  if (text === '/stop') {
   await em.getRepository(ApplicantUpdateSettings).update({ telegramChatId: chatId }, { telegramChatId: null, telegramUsername: null, telegramLinkedAt: null, telegram: false, email: true });
   const open = await endConnections(em, { chatId });
   // A driver's reminders (driver_telegram_links, in the safety module) stop the same way; the event names no chat.
   const [stopped]: [{ driverId: string }[], number] = await em.query('DELETE FROM driver_telegram_links WHERE "chatId" = $1 RETURNING "driverId"', [chatId]);
   for (const { driverId } of stopped) await em.query(`INSERT INTO driver_events ("driverId", "actorId", event, metadata) VALUES ($1, NULL, 'TELEGRAM_STOPPED', '{}')`, [driverId]);
   return [chatId, `You will no longer get UGEM updates here.${open ? ' IT’s answers stop coming here too. Your open requests stay with IT.' : ''}`];
  }
  // Section 69: the asker of a team group's help request opens the private chat IT's answers wait for.
  const helpToken = /^\/start h_([A-Za-z0-9_-]{32})$/.exec(text)?.[1];
  if (helpToken) { const started = await helpStart(em, message, helpToken); help.push(...started.actions); return null; }
  const token = /^\/start ([A-Za-z0-9_-]{43})$/.exec(text)?.[1];
  if (!token) {
   // Connected staff (section 73): IT requests start here with /it or a forwarded message.
   const [staff] = await em.query(`SELECT 1 FROM staff_telegram_links WHERE "chatId" = $1`, [chatId]);
   if (staff) return [chatId, await privateHelpLine(em)];
   return [chatId, 'This bot sends UGEM updates. Use the Connect Telegram button on your application page or driver page, or in Account security if you work at UGEM, to start.'];
  }
  const username = message.from?.username && /^[A-Za-z0-9_]{5,32}$/.test(message.from.username) ? message.from.username : null;
  const fresh = { tokenHash: hash(token), consumedAt: IsNull(), expiresAt: MoreThan(new Date()) };
  const staff = await em.getRepository(StaffTelegramLinkToken).findOne({ where: fresh, lock: { mode: 'pessimistic_write' } });
  if (staff) {
   staff.consumedAt = new Date(); await em.save(staff);
   // One chat belongs to one staff member, and one person has one chat: connecting ends the others, IT's answers there too.
   await endConnections(em, { userId: staff.userId, chatId });
   await em.query(`INSERT INTO staff_telegram_links ("userId","chatId",username,"linkedAt") VALUES ($1,$2,$3,now())
    ON CONFLICT ("userId") DO UPDATE SET "chatId"=EXCLUDED."chatId", username=EXCLUDED.username, "linkedAt"=now()`, [staff.userId, chatId, username]);
   return [chatId, 'Connected. You will get UGEM Workspace alerts here. Send /stop to turn them off.'];
  }
  // A driver's reminder link (from their own page, or made by Safety and sent by them). One chat belongs to one driver.
  const [driverToken]: { id: string; driverId: string }[] = await em.query(`SELECT id, "driverId" FROM driver_telegram_link_tokens
   WHERE "tokenHash" = $1 AND "consumedAt" IS NULL AND "expiresAt" > now() FOR UPDATE`, [hash(token)]);
  if (driverToken) {
   await em.query('UPDATE driver_telegram_link_tokens SET "consumedAt" = now() WHERE id = $1', [driverToken.id]);
   await em.query('DELETE FROM driver_telegram_links WHERE "chatId" = $1 AND "driverId" <> $2', [chatId, driverToken.driverId]);
   await em.query(`INSERT INTO driver_telegram_links ("driverId","chatId",username,"linkedAt") VALUES ($1,$2,$3,now())
    ON CONFLICT ("driverId") DO UPDATE SET "chatId"=EXCLUDED."chatId", username=EXCLUDED.username, "linkedAt"=now()`, [driverToken.driverId, chatId, username]);
   await em.query(`INSERT INTO driver_events ("driverId", "actorId", event, metadata) VALUES ($1, NULL, 'TELEGRAM_CONNECTED', '{}')`, [driverToken.driverId]);
   return [chatId, 'Connected. UGEM Safety will remind you here before your driver’s license or medical card expires. Send /stop to turn this off.'];
  }
  const link = await em.getRepository(TelegramLinkToken).findOne({ where: fresh, lock: { mode: 'pessimistic_write' } });
  if (!link) return [chatId, 'This connect link no longer works: it expired, was already used, or a newer one replaced it. Use the newest link, or get a new one on the page where you connect Telegram.'];
  link.consumedAt = new Date(); await em.save(link);
  // An upsert, because the applicant may be saving preferences at the same moment.
  await em.query(`INSERT INTO applicant_update_settings ("applicationId",email,telegram,"telegramChatId","telegramUsername","telegramLinkedAt") VALUES ($1,true,true,$2,$3,now())
   ON CONFLICT ("applicationId") DO UPDATE SET telegram=true, "telegramChatId"=EXCLUDED."telegramChatId", "telegramUsername"=EXCLUDED."telegramUsername", "telegramLinkedAt"=now(), "updatedAt"=now()`,
   [link.applicationId, chatId, username]);
  const application = await em.getRepository(DispatcherApplication).findOneByOrFail({ id: link.applicationId });
  await em.getRepository(ApplicationActivity).save({ invitationId: application.invitationId, actorId: null, event: 'TELEGRAM_CONNECTED' });
  return [chatId, 'Connected. You will get updates about your UGEM application here. Send /stop to turn them off.'];
 }

 /** Called inside the decision transaction: records which channels to notify, so a committed decision is never lost. */
 async queue(em: EntityManager, application: DispatcherApplication, review: ApplicationReview) {
  if (!DECISION_STATUSES.includes(review.newStatus)) return;
  const settings = await this.settingsFor(em, application.id);
  const telegramSkipped: MessageReason | null = !this.telegram.enabled ? 'DISABLED' : settings.telegramChatId ? null : 'NOT_CONNECTED';
  // Telegram chosen but unusable and email off (older records): fall back to email so the decision still arrives.
  const channels: [UpdateChannel, boolean, MessageReason | null][] = [
   ['EMAIL', settings.email || (settings.telegram && telegramSkipped !== null), this.email.enabled ? null : 'DISABLED'],
   ['TELEGRAM', settings.telegram, telegramSkipped],
  ];
  for (const [channel, chosen, skipped] of channels) if (chosen) await em.getRepository(ApplicantUpdateDelivery).save({ applicationId: application.id, reviewId: review.id, channel,
   status: skipped ? 'SKIPPED' : 'PENDING', failureCode: skipped, sentAt: null });
 }
 /** Staff alerts queued by another service's save (section 56's Accident alert from a report's kind), sent now; the sweeper retries. */
 async dispatchStaffAlerts(ids: string[]) {
  if (!ids.length) return;
  const { NotificationsService } = await import('./notifications.service');
  this.moduleRef?.get(NotificationsService, { strict: false }).dispatch(ids);
 }
 /** After the decision commits: sends its queued messages in the background. Never throws into the request. */
 dispatch(reviewId: string) {
  this.email.runInBackground(() => this.deliver(reviewId));
 }
 /** Redelivers what a restart or failure left behind (see DELIVERY_RETRY). Runs at startup and on an interval. */
 sweep() {
  if (this.sweeping || (!this.email.enabled && !this.telegram.enabled)) return;
  this.sweeping = true;
  this.email.runInBackground(() => trackJob(this.db, 'APPLICANT_UPDATES', () => this.deliver(null)).finally(() => { this.sweeping = false; }));
 }
 /**
  * Claims rows by moving them to SENDING in one statement (FOR UPDATE SKIP LOCKED), so concurrent dispatches, sweeps
  * and API instances never claim the same row. dispatch claims only its decision's fresh PENDING rows; the sweeper
  * claims stale ones and ends exhausted claims as FAILED.
  */
 private async claim(reviewId: string | null): Promise<Claimed[]> {
  const due = reviewId ? `"reviewId" = $2 AND status = 'PENDING'`
   : `(status = 'PENDING' AND COALESCE("claimedAt","createdAt") < now() - interval '${DELIVERY_RETRY.pendingAfter}') OR (status = 'SENDING' AND "claimedAt" < now() - interval '${DELIVERY_RETRY.claimTimeout}')`;
  const [rows]: [Claimed[], number] = await this.db.query(`WITH due AS (SELECT id FROM applicant_update_deliveries WHERE ${due} ORDER BY "createdAt" LIMIT ${DELIVERY_RETRY.batch} FOR UPDATE SKIP LOCKED)
   UPDATE applicant_update_deliveries d SET status = CASE WHEN d.attempts >= $1 THEN 'FAILED' ELSE 'SENDING' END,
    "failureCode" = CASE WHEN d.attempts >= $1 THEN 'MAX_ATTEMPTS' ELSE d."failureCode" END,
    attempts = CASE WHEN d.attempts >= $1 THEN d.attempts ELSE d.attempts + 1 END, "claimedAt" = now()
   FROM due WHERE d.id = due.id RETURNING d.id, d."reviewId", d.channel, d.status, d.attempts`, reviewId ? [DELIVERY_RETRY.maxAttempts, reviewId] : [DELIVERY_RETRY.maxAttempts]);
  for (const row of rows) if (row.status === 'FAILED') this.logger.warn(`${row.channel === 'EMAIL' ? 'Email' : 'Telegram'} status update failed: MAX_ATTEMPTS`);
  return rows.filter(row => row.status === 'SENDING');
 }
 private async deliver(reviewId: string | null) {
  const claimed = await this.claim(reviewId);
  for (const id of new Set(claimed.map(row => row.reviewId))) {
   const review = await this.db.getRepository(ApplicationReview).findOneByOrFail({ id });
   const application = await this.db.getRepository(DispatcherApplication).findOneByOrFail({ id: review.applicationId });
   const invitation = await this.db.getRepository(Invitation).findOneByOrFail({ id: application.invitationId });
   const settings = await this.settingsFor(this.db.manager, application.id);
   const content = statusMessage(review.newStatus as DecisionStatus, application.id, `${webOrigins({ WEB_ORIGIN: this.config.getOrThrow<string>('WEB_ORIGIN') })[0]}/apply/resume`, application.applicantAccessUntil);
   for (const delivery of claimed.filter(row => row.reviewId === id)) {
    let result: true | MessageReason;
    // Checked again when it goes (section 93): after a wait or Try again, the application may have moved on from this decision.
    if (application.status !== review.newStatus) result = 'NO_LONGER_DUE';
    else if (delivery.channel === 'EMAIL') result = invitation.email ? await this.email.sendStatusUpdate(invitation.email, content) : 'NO_ADDRESS';
    else if (!settings.telegramChatId) result = 'NOT_CONNECTED';
    else result = await this.telegram.sendMessage(settings.telegramChatId, content.telegram).then(() => true as const, (error: unknown): MessageReason => error instanceof TelegramError ? error.code : 'FAILED');
    const skipped = result === 'NO_LONGER_DUE';
    if (result !== true && !skipped) this.logger.warn(`${delivery.channel === 'EMAIL' ? 'Email' : 'Telegram'} status update failed: ${result}`);
    // Transient failures return to PENDING for the sweeper until the attempts run out. Only this claim may finish the row.
    const final = result === true || NEVER_RETRY.has(result) || delivery.attempts >= DELIVERY_RETRY.maxAttempts;
    await this.db.getRepository(ApplicantUpdateDelivery).update({ id: delivery.id, status: 'SENDING', attempts: delivery.attempts },
     result === true ? { status: 'SENT', sentAt: new Date(), failureCode: null } : { status: skipped ? 'SKIPPED' : final ? 'FAILED' : 'PENDING', failureCode: result });
   }
  }
 }
}
