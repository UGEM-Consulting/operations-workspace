import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Post, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsIn, IsUUID } from 'class-validator';
import { DataSource } from 'typeorm';
import { MfaMethod } from '../auth/mfa.entity';
import { emailCodesAllowed } from '../auth/mfa.service';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { Role, type User, UserStatus } from '../users/user.entity';
import { type JobName, type JobNeed, JOB_RULES, JOBS } from './job-runs';
import { type JobFacts, jobState, needsYou } from './job-states';
import { reachedNobody } from './reached-nobody';
import { OUTBOX_JOB, outboxCounts, STUCK, TURNED_OFF, waitingSql } from './outboxes';
import { GoogleModule } from '../google/google.module';
import { GoogleSources } from '../google/google-sources';
import { nextMonday } from '../retention/retention.service';
import { RingCentralModule } from '../ringcentral/ringcentral.module';
import { pausedReason, RingCentralAccounts } from '../ringcentral/ringcentral-accounts';
import { RingCentralService } from '../ringcentral/ringcentral.service';
import { addDays, usDay } from '../safety/screening-rules';
import { EmailModule } from '../email/email.module';
import { EmailService } from '../email/email.service';
import { UpdatesModule } from '../updates/updates.module';
import { NotificationsService } from '../updates/notifications.service';
import { UpdatesService } from '../updates/updates.service';
import { TelegramClient } from '../updates/telegram.client';

/** What an administrator may put back in its outbox once (section 67 part 2); never announcements, Safety reminders or groups. */
export const RETRY_OUTBOXES = ['STAFF', 'APPLICANT'] as const;
export type RetryOutbox = (typeof RETRY_OUTBOXES)[number];
export class RetryDto {
  @IsIn(RETRY_OUTBOXES) outbox!: RetryOutbox;
  @IsUUID() id!: string;
}
const RETRY_DAYS = 7;
const SHOWN_DAYS = 30;
// Whether a failed row may go back once: within RETRY_DAYS, never tried again before; a staff alert only
// while the account it is for is on; an applicant update only while the application is still in the state the
// decision put it in.
const STAFF_RETRY = `(d.status = 'FAILED' AND d."retriedAt" IS NULL AND d."createdAt" > now() - interval '${RETRY_DAYS} days' AND NOT ${TURNED_OFF.STAFF})`;
const APPLICANT_RETRY = `(d.status = 'FAILED' AND d."retriedAt" IS NULL AND d."createdAt" > now() - interval '${RETRY_DAYS} days' AND a.status = r."newStatus")`;
// Each outbox's rows: what (kind), to whom (a role, an applicant, a group's purpose, a team; never an
// address or a name) and why (the safe failure code). Message text isn't kept anywhere.
const ROWS = `
 SELECT 'STAFF' AS outbox, d.id, d.kind, coalesce(u.role::text, 'APPLICANT') AS "to", d.channel, d.status, d."failureCode", d.attempts, d."createdAt", d."claimedAt", d."retriedAt", ${STAFF_RETRY} AS "canRetry", ${TURNED_OFF.STAFF} AS "turnedOff"
  FROM notification_deliveries d LEFT JOIN users u ON u.id = d."recipientId"
 UNION ALL SELECT 'APPLICANT', d.id, r."newStatus"::text, 'APPLICANT', d.channel, d.status, d."failureCode", d.attempts, d."createdAt", d."claimedAt", d."retriedAt", ${APPLICANT_RETRY}, ${TURNED_OFF.APPLICANT}
  FROM applicant_update_deliveries d JOIN application_reviews r ON r.id = d."reviewId" JOIN dispatcher_applications a ON a.id = d."applicationId"
 UNION ALL SELECT 'GROUPS', d.id, d.kind, 'GROUP_' || g.purpose, 'TELEGRAM', d.status, d."failureCode", d.attempts, d."createdAt", d."claimedAt", NULL, false, ${TURNED_OFF.GROUPS}
  FROM telegram_group_deliveries d JOIN telegram_groups g ON g.id = d."groupId"
 UNION ALL SELECT 'SAFETY', d.id, CASE WHEN d."reminderId" IS NULL THEN 'STAFF_BATCH' ELSE 'DRIVER_REMINDER' END, CASE WHEN d."reminderId" IS NULL THEN 'SAFETY_STAFF' ELSE 'DRIVER' END,
  d.channel, d.status, d."failureCode", d.attempts, d."createdAt", d."claimedAt", NULL, false, ${TURNED_OFF.SAFETY} FROM safety_reminder_deliveries d
 UNION ALL SELECT 'ANNOUNCEMENTS', d.id, 'ANNOUNCEMENT', 'TEAM_GROUP', 'TELEGRAM', d.status, d."failureCode", d.attempts, d."createdAt", d."claimedAt", NULL, false, ${TURNED_OFF.ANNOUNCEMENTS}
  FROM team_announcement_deliveries d`;
const LISTED = `((status = 'FAILED' AND "createdAt" > now() - interval '${SHOWN_DAYS} days') OR ${STUCK})`;
/** Section 93: messages waiting over an hour, one line for each kind, who it is for and channel. since: when the oldest was made. */
interface WaitingLine { outbox: string; kind: string; to: string; channel: string; count: number; since: Date }

interface RunRow { job: string; lastRunAt: Date | null; lastFinishedAt: Date | null; lastOkAt: Date | null; lastFailedAt: Date | null; failureCode: string | null }
/** One line on System health: a job, or (Reading Google Workspace and Reading RingCentral) one MC's own connection. */
interface JobLine extends RunRow { domain?: string; mcName?: string; connectionId?: string }
interface McRow extends Omit<JobLine, 'job' | 'lastFinishedAt'> { id: string; domain: string; mcName: string; checksOn: boolean; keyCiphertext: string | null; keyRefusedAt: Date | null; testPassedAt: Date | null; changedAt: Date | null }
/** A Monday deletion that hasn't ended this long after it started was cut off (a restart). */
const MONDAY_RUN_MS = 3 * 3600_000;

@Injectable()
export class SystemHealthService {
  /** When this server started: a job that never finished a run counts from here (section 90). */
  startedAt = new Date(Date.now() - process.uptime() * 1000);
  constructor(private readonly db: DataSource, private readonly config: ConfigService, private readonly email: EmailService, private readonly telegram: TelegramClient,
    private readonly notifications: NotificationsService, private readonly updates: UpdatesService, private readonly sources: GoogleSources, private readonly ringCentral: RingCentralService,
    private readonly rcAccounts: RingCentralAccounts) {}
  /** Admin › System health: undelivered messages, the background jobs, Telegram reading and what is set up. */
  async overview(user?: User) {
    const messages = await this.db.query(`SELECT * FROM (${ROWS}) x WHERE ${LISTED} ORDER BY x.status = 'SENDING' DESC, x."createdAt" DESC LIMIT 100`);
    // Read apart, so many waiting never push a failed message that can still be tried again out of the 100.
    const waiting: WaitingLine[] = await this.db.query(`SELECT outbox, kind, "to", channel, count(*)::integer AS count, min("createdAt") AS since FROM (${ROWS}) x WHERE ${waitingSql()}
      GROUP BY outbox, kind, "to", channel ORDER BY since, outbox, kind, "to", channel`);
    const setup = await this.setup(), jobs = await this.jobs(setup), recent = await this.recent(jobs);
    const [migration] = await this.db.query(`SELECT name, timestamp FROM migrations ORDER BY id DESC LIMIT 1`);
    const [{ version }] = await this.db.query(`SELECT current_setting('server_version') AS version`);
    const [claude] = await this.db.query(`SELECT s."on", s."monthlyLimit", coalesce(c.asked, 0)::integer AS asked FROM claude_settings s
      LEFT JOIN claude_usage c ON c.month = date_trunc('month', now() AT TIME ZONE 'America/New_York')::date WHERE s.id = 1`);
    const [counts] = await this.db.query(`SELECT count(*) FILTER (WHERE status = 'FAILED')::integer AS failed, count(*) FILTER (WHERE status = 'SENDING')::integer AS stuck FROM (${ROWS}) x WHERE ${LISTED}`);
    const sum = (key: 'failed' | 'turnedOff' | 'stuck' | 'waiting') => recent.reduce((total, box) => total + box[key], 0);
    return {
      messages, waiting,
      // Section 93 slice 4: alerts of the last 7 days that no one got, and that aren't sent later.
      reachedNobody: await reachedNobody(this.db),
      // failed and stuck are the list's 30 days, as before section 93; recent is what the banner says: the last 7 days.
      counts: { ...counts, recent: { failed: sum('failed'), turnedOff: sum('turnedOff'), stuck: sum('stuck'), waiting: sum('waiting') } },
      // An MC's connection page is closed to the emergency administrator, so their lines carry no link to it.
      jobs: jobs.map(job => ({ ...job, needsYou: undefined, ...(user?.emergency ? { connectionId: undefined } : {}) })),
      setup,
      database: { version: String(version).split(' ')[0], migration: migration?.name ?? null },
      claude: claude ? { on: claude.on, asked: claude.asked, monthlyLimit: claude.monthlyLimit } : null,
    };
  }
  /**
   * Section 90 slice 2: the jobs in the administrators' Needs you. An MC whose key Google refused has its own row there, Replace
   * the Google key, so its job is left out; the emergency administrator doesn't get that row and keeps this one.
   * Section 93: and how many messages wait over an hour, for each outbox. inJobs: the job that sends them is in the jobs' row,
   * so they get no row of their own (one cause, one row).
   */
  async forNeedsYou(user?: User) {
    const jobs = await this.jobs(await this.setup());
    return {
      jobs: jobs.filter(job => job.needsYou && (user?.emergency || job.reason !== 'KEY_REFUSED')).map(job => ({ ...job, needsYou: undefined, connectionId: undefined })),
      waiting: (await this.recent(jobs)).filter(box => box.waiting).map(({ outbox, waiting }) => ({ outbox, waiting, inJobs: jobs.some(job => job.job === OUTBOX_JOB[outbox] && job.needsYou) })),
    };
  }
  /** Each outbox's counts. What waits for a job that is only Not set up is listed and counts nowhere: nobody expects it to go. */
  private async recent(jobs: { job: string; state: string }[]) {
    return (await outboxCounts(this.db)).map(box => jobs.some(job => job.job === OUTBOX_JOB[box.outbox] && job.state === 'NOT_SET_UP') ? { ...box, waiting: 0 } : box);
  }
  private async setup() {
    return {
      storage: this.config.get<string>('STORAGE_DRIVER') ?? 'none',
      email: this.config.get<string>('EMAIL_DELIVERY') === 'smtp',
      // Section 93: staff sign-in codes have their own sender, so email can be set up without them.
      emailStaffCodes: this.config.get<string>('EMAIL_DELIVERY') === 'smtp' && !!this.config.get<string>('STAFF_EMAIL_FROM'),
      telegram: this.config.get<string>('TELEGRAM_DELIVERY') === 'bot',
      claude: !!this.config.get<string>('ANTHROPIC_API_KEY'),
      // Section 71: Google is connected (key and domain set) and whether the read-only checks are on.
      google: !!this.config.get<string>('GOOGLE_SERVICE_ACCOUNT_KEY_BASE64') && !!this.config.get<string>('GOOGLE_WORKSPACE_DOMAIN'),
      googleChecks: !!(await this.db.query(`SELECT "checksOn" FROM google_settings WHERE id = 1`).catch(() => []))[0]?.checksOn,
    };
  }

  /**
   * Section 90: every background job with its state (jobState decides, from the facts gathered here). What a job needs, where
   * it is turned off and why its reads are paused come from the same settings the jobs themselves read.
   */
  async jobs(setup: Awaited<ReturnType<SystemHealthService['setup']>>, now = new Date()) {
    const runs: RunRow[] = await this.db.query(`SELECT job, "lastRunAt", "lastFinishedAt", "lastOkAt", "lastFailedAt", "failureCode" FROM job_runs`);
    const byJob = new Map(runs.map(run => [run.job, run]));
    const [google]: { checksOn: boolean; actionsOn: boolean; updatedAt: Date | null }[] = await this.db.query(`SELECT "checksOn", "actionsOn", "updatedAt" FROM google_settings WHERE id = 1`);
    const rc = await this.ringCentral.row(), rcState = this.ringCentral.stateOf(rc);
    const [retention]: { deleting: boolean; updatedAt: Date | null }[] = await this.db.query(`SELECT deleting, "updatedAt" FROM retention_settings WHERE id = 1`);
    const missing: Record<JobNeed, boolean> = { EMAIL: !setup.email, BOT: !setup.telegram, EMAIL_OR_BOT: !setup.email && !setup.telegram, STORAGE: setup.storage === 'none', GOOGLE_KEY: !setup.google, RC_CREDENTIAL: rcState === 'NOT_CONFIGURED' };
    const later = (a: Date | null, b: Date | null) => (a && b ? (a > b ? a : b) : a ?? b);
    const special: Partial<Record<JobName, Partial<JobFacts>>> = {
      GOOGLE_READ: { off: google?.checksOn ? null : 'GOOGLE_CHECKS', changedAt: google?.updatedAt },
      GOOGLE_TRANSFERS: { off: this.config.get<boolean>('GOOGLE_DRIVE_TRANSFER') !== true ? 'SERVER' : google?.actionsOn ? null : 'GOOGLE_ACTIONS', changedAt: google?.updatedAt },
      RC_READ: { off: rc?.checksOn ? null : 'RC_CHECKS', reason: rcState === 'REFUSED' ? 'RC_REFUSED' : null, changedAt: later(rc?.updatedAt ?? null, rc?.testPassedAt ?? null) },
      RETENTION: { off: retention?.deleting ? null : 'RETENTION', changedAt: retention?.updatedAt },
    };
    const line = (row: JobLine, facts: Partial<JobFacts>) => {
      const rule = JOB_RULES[row.job as JobName];
      const all: JobFacts = { ...row, rule, missing: !!rule.needs && missing[rule.needs], ...facts };
      const { state, needsLook, lastFinishedAt, off, reason, dueAt, restartedAt } = jobState(all, this.startedAt, now);
      return { ...row, state, needsLook, needsYou: needsYou(state, all, this.startedAt, now), lastFinishedAt, off, reason, dueAt, restartedAt };
    };
    const noStaffSender = setup.email && !setup.emailStaffCodes && await this.staffUseEmailCodes();
    const monday = await this.mondayRun(byJob.get('RETENTION'), retention?.updatedAt ?? null, now);
    return [...JOBS.map(job => {
      const row: JobLine = { lastRunAt: null, lastFinishedAt: null, lastOkAt: null, lastFailedAt: null, failureCode: null, ...byJob.get(job), job };
      if (job === 'SENDING_EMAIL') {
        // Other emails keep going without the staff codes' sender, so no run says it. A failure that stops every email is said first.
        const shown = line(row, {});
        if (!noStaffSender) return shown;
        return shown.state === 'FAILING' ? { ...shown, needsYou: true } : line(row, { reason: 'NO_STAFF_SENDER' });
      }
      if (job !== 'RETENTION') return line(row, special[job] ?? {});
      const shown = line({ ...row, ...monday.row }, { ...special.RETENTION, reason: monday.reason });
      return shown.state === 'FAILING' ? { ...shown, mondayOn: monday.on, runsAgainOn: monday.next } : shown;
    }), ...(await this.connections()).map(({ id, checksOn, keyCiphertext, keyRefusedAt, testPassedAt, changedAt, ...row }) => {
      const reason = checksOn ? this.sources.pausedReason({ id, domain: row.domain, keyCiphertext, keyRefusedAt, testPassedAt }) : null;
      // Off: its old failure isn't sent, so a page from before section 90 doesn't call it Failing.
      return line({ ...row, connectionId: id, job: 'GOOGLE_READ', lastFinishedAt: row.lastRunAt, ...(checksOn ? {} : { lastFailedAt: null, failureCode: null }) },
        { off: checksOn ? null : 'GOOGLE_CHECKS', missing: false, reason, changedAt });
    }), ...(await this.rcAccounts.connections()).map(source => {
      // Section 89: Reading RingCentral for each MC, from its connection's own read times.
      const paused = pausedReason(source), off = paused === 'CHECKS_OFF';
      return line({ job: 'RC_READ', connectionId: source.id!, mcName: source.mcName!, lastRunAt: source.lastReadAt, lastFinishedAt: source.lastReadAt, lastOkAt: source.lastGoodReadAt,
        lastFailedAt: source.lastFailureCode && !off ? source.lastReadAt : null, failureCode: off ? null : source.lastFailureCode },
      { off: off ? 'RC_CHECKS' : null, missing: false, reason: paused === 'REFUSED' ? 'RC_REFUSED' : paused === 'UNREADABLE' ? 'RC_UNREADABLE' : paused === 'NOT_TESTED' ? 'RC_NOT_TESTED' : null, changedAt: source.changedAt });
    })];
  }
  /** Whether anyone who can sign in, and may use email codes, gets their code by email. */
  private async staffUseEmailCodes(): Promise<boolean> {
    const [{ found }] = await this.db.query(`SELECT EXISTS (SELECT 1 FROM staff_mfa m JOIN users u ON u.id = m."userId" WHERE m.method = $1 AND m."confirmedAt" IS NOT NULL AND u.status = $2 AND u.role::text = ANY($3)) AS found`,
      [MfaMethod.EMAIL, UserStatus.ACTIVE, Object.values(Role).filter(emailCodesAllowed)]);
    return found;
  }
  /**
   * Section 75: one Reading Google Workspace line per MC connection, from its own read state; since section 90 also while its
   * checks are off. A Dispatch group that couldn't be read is a failure too, as for the main company. The users' read still
   * saves then, every hour, so the last good run is when the group was last read: its members are replaced only by a good read
   * of it, and the oldest is that read's (one person checked alone is newer). A millisecond keeps the failure the newer.
   */
  private connections(): Promise<McRow[]> {
    return this.db.query(`SELECT c.id, c.domain, m.name AS "mcName", c."checksOn", c."keyCiphertext", c."keyRefusedAt", c."testPassedAt", greatest(c."updatedAt", c."testPassedAt") AS "changedAt",
      c."lastReadAt" AS "lastRunAt", CASE WHEN c."dispatchGroup" IS NOT NULL AND c."groupFailureCode" IS NOT NULL
        THEN (SELECT min(least(g."readAt", c."lastReadAt" - interval '1 millisecond')) FROM google_group_members g WHERE g."connectionId" = c.id) ELSE c."lastGoodReadAt" END AS "lastOkAt",
      CASE WHEN f.code IS NOT NULL THEN c."lastReadAt" END AS "lastFailedAt", f.code AS "failureCode"
      FROM google_connections c CROSS JOIN LATERAL (SELECT coalesce(c."lastFailureCode", CASE WHEN c."dispatchGroup" IS NOT NULL THEN c."groupFailureCode" END) AS code) f JOIN mcs m ON m.id = c."mcId" WHERE c."removedAt" IS NULL ORDER BY m.name`);
  }
  /**
   * Keeping records deletes on Mondays only, and the hourly checks after a run count as finished, so its newest run says whether
   * it worked: one that failed, stopped on an error, or didn't end within 3 hours, is Failing until a later Monday's run ends.
   */
  private async mondayRun(job: RunRow | undefined, changedAt: Date | null, now: Date) {
    const [run]: { day: string; startedAt: Date; finishedAt: Date | null; failed: number }[] = await this.db.query(`SELECT day::text AS day, "startedAt", "finishedAt", failed FROM retention_runs ORDER BY day DESC LIMIT 1`);
    const today = usDay('latest', now), counts = !!run && (!changedAt || run.startedAt > changedAt);
    // A run stopped by an error has no end either, but its job recorded why: that is what to say, not that it was cut off.
    const threw = counts && !run.finishedAt && !!job?.lastFailedAt && job.lastFailedAt >= run.startedAt && usDay('latest', job.lastFailedAt) === run.day;
    const cutOff = counts && !run.finishedAt && !threw && now.getTime() - run.startedAt.getTime() >= MONDAY_RUN_MS;
    const failed = counts && !!run.finishedAt && run.failed !== 0;
    // That Monday's run ended well: an hourly check that failed later the same day says nothing about the deleting.
    const well = !!run?.finishedAt && run.failed === 0 && !!job?.lastFailedAt && usDay('latest', job.lastFailedAt) <= run.day;
    const row: Partial<RunRow> = failed ? { lastFailedAt: run.finishedAt, failureCode: run.failed < 0 ? 'UNKNOWN_TABLE' : job?.failureCode ?? 'FAILED' }
      : well ? { lastFailedAt: null, failureCode: null } : {};
    const monday = nextMonday(today);
    return { row, reason: cutOff ? 'DIDNT_FINISH' as const : null, on: cutOff || threw || failed ? run.day : null, next: run?.day === monday ? nextMonday(addDays(monday, 1)) : monday };
  }
  /**
   * Puts one failed message back in its outbox and asks its sender to send it now, as the other queues do: its normal tries
   * start again and the recipient is checked again when it goes. Once per message, and only while its channel is set up.
   */
  async retry(user: { id: string }, dto: RetryDto) {
    const done = await this.db.transaction(async em => {
      const sql = dto.outbox === 'STAFF'
        ? `SELECT ${STAFF_RETRY} AS ok, d.status, d.channel, NULL AS "reviewId" FROM notification_deliveries d WHERE d.id = $1 FOR UPDATE OF d`
        : `SELECT ${APPLICANT_RETRY} AS ok, d.status, d.channel, d."reviewId" FROM applicant_update_deliveries d JOIN application_reviews r ON r.id = d."reviewId"
           JOIN dispatcher_applications a ON a.id = d."applicationId" WHERE d.id = $1 FOR UPDATE OF d`;
      const [row] = await em.query(sql, [dto.id]);
      if (!row) throw new NotFoundException();
      if (!row.ok) throw new ConflictException(row.status !== 'FAILED' ? 'This message isn’t waiting to be tried again.'
        : 'This message can’t be tried again: it was tried again already, is over a week old, is for an account that is turned off or, for an applicant, their application has moved on.');
      if (row.channel === 'EMAIL' ? !this.email.enabled : !this.telegram.enabled)
        throw new ConflictException(row.channel === 'EMAIL' ? 'Email isn’t set up here, so this can’t be sent.' : 'The Telegram bot isn’t set up here, so this can’t be sent.');
      const table = dto.outbox === 'STAFF' ? 'notification_deliveries' : 'applicant_update_deliveries';
      await em.query(`UPDATE ${table} SET status = 'PENDING', attempts = 0, "failureCode" = NULL, "claimedAt" = NULL, "retriedAt" = now(), "retriedBy" = $2 WHERE id = $1`, [dto.id, user.id]);
      return { reviewId: row.reviewId as string | null };
    });
    // After the commit, as every queue sends: the sender claims it like any other row.
    if (dto.outbox === 'STAFF') this.notifications.dispatch([dto.id]); else if (done.reviewId) this.updates.dispatch(done.reviewId);
    return { retried: true };
  }
}

@Controller('system-health')
export class SystemHealthController {
  constructor(private readonly health: SystemHealthService) {}
  @Roles(Role.SYSTEM_ADMIN) @Get() overview(@Req() req: AuthRequest) { return this.health.overview(req.currentUser); }
  @Roles(Role.SYSTEM_ADMIN) @Get('needs-you') needsYou(@Req() req: AuthRequest) { return this.health.forNeedsYou(req.currentUser); }
  @Roles(Role.SYSTEM_ADMIN) @Post('retry') @HttpCode(200) retry(@Req() req: AuthRequest, @Body() dto: RetryDto) {
    if (!req.currentUser) throw new BadRequestException();
    return this.health.retry(req.currentUser, dto);
  }
}

@Module({ imports: [EmailModule, UpdatesModule, GoogleModule, RingCentralModule], controllers: [SystemHealthController], providers: [SystemHealthService] })
export class SystemHealthModule {}
