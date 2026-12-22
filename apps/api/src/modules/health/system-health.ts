import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Post, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsIn, IsUUID } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { Role } from '../users/user.entity';
import { JOBS } from './job-runs';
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
// Whether a failed row may go back once: within RETRY_DAYS, never tried again before; an applicant update only while the
// application is still in the state the decision put it in.
const STAFF_RETRY = `(d.status = 'FAILED' AND d."retriedAt" IS NULL AND d."createdAt" > now() - interval '${RETRY_DAYS} days')`;
const APPLICANT_RETRY = `(d.status = 'FAILED' AND d."retriedAt" IS NULL AND d."createdAt" > now() - interval '${RETRY_DAYS} days' AND a.status = r."newStatus")`;
// Each outbox's failed and stuck rows: what (kind), to whom (a role, an applicant, a group's purpose, a team; never an
// address or a name) and why (the safe failure code). Message text isn't kept anywhere.
const ROWS = `
 SELECT 'STAFF' AS outbox, d.id, d.kind, coalesce(u.role::text, 'APPLICANT') AS "to", d.channel, d.status, d."failureCode", d.attempts, d."createdAt", d."claimedAt", d."retriedAt", ${STAFF_RETRY} AS "canRetry"
  FROM notification_deliveries d LEFT JOIN users u ON u.id = d."recipientId"
 UNION ALL SELECT 'APPLICANT', d.id, r."newStatus"::text, 'APPLICANT', d.channel, d.status, d."failureCode", d.attempts, d."createdAt", d."claimedAt", d."retriedAt", ${APPLICANT_RETRY}
  FROM applicant_update_deliveries d JOIN application_reviews r ON r.id = d."reviewId" JOIN dispatcher_applications a ON a.id = d."applicationId"
 UNION ALL SELECT 'GROUPS', d.id, d.kind, 'GROUP_' || g.purpose, 'TELEGRAM', d.status, d."failureCode", d.attempts, d."createdAt", d."claimedAt", NULL, false
  FROM telegram_group_deliveries d JOIN telegram_groups g ON g.id = d."groupId"
 UNION ALL SELECT 'SAFETY', d.id, CASE WHEN d."reminderId" IS NULL THEN 'STAFF_BATCH' ELSE 'DRIVER_REMINDER' END, CASE WHEN d."reminderId" IS NULL THEN 'SAFETY_STAFF' ELSE 'DRIVER' END,
  d.channel, d.status, d."failureCode", d.attempts, d."createdAt", d."claimedAt", NULL, false FROM safety_reminder_deliveries d
 UNION ALL SELECT 'ANNOUNCEMENTS', d.id, 'ANNOUNCEMENT', 'TEAM_GROUP', 'TELEGRAM', d.status, d."failureCode", d.attempts, d."createdAt", d."claimedAt", NULL, false
  FROM team_announcement_deliveries d`;

@Injectable()
export class SystemHealthService {
  constructor(private readonly db: DataSource, private readonly config: ConfigService, private readonly email: EmailService, private readonly telegram: TelegramClient,
    private readonly notifications: NotificationsService, private readonly updates: UpdatesService) {}
  /** Admin › System health: undelivered messages, the background jobs, Telegram reading and what is set up. */
  async overview() {
    const messages = await this.db.query(`SELECT * FROM (${ROWS}) x WHERE (x.status = 'FAILED' AND x."createdAt" > now() - interval '${SHOWN_DAYS} days')
      OR (x.status = 'SENDING' AND x."claimedAt" < now() - interval '10 minutes') ORDER BY x."createdAt" DESC LIMIT 100`);
    const runs: { job: string; lastRunAt: Date; lastOkAt: Date | null; lastFailedAt: Date | null; failureCode: string | null }[] =
      await this.db.query(`SELECT job, "lastRunAt", "lastOkAt", "lastFailedAt", "failureCode" FROM job_runs`);
    const byJob = new Map(runs.map(run => [run.job, run]));
    const [migration] = await this.db.query(`SELECT name, timestamp FROM migrations ORDER BY id DESC LIMIT 1`);
    const [{ version }] = await this.db.query(`SELECT current_setting('server_version') AS version`);
    const [claude] = await this.db.query(`SELECT s."on", s."monthlyLimit", coalesce(c.asked, 0)::integer AS asked FROM claude_settings s
      LEFT JOIN claude_usage c ON c.month = date_trunc('month', now() AT TIME ZONE 'America/New_York')::date WHERE s.id = 1`);
    const [counts] = await this.db.query(`SELECT count(*) FILTER (WHERE status = 'FAILED')::integer AS failed, count(*) FILTER (WHERE status = 'SENDING')::integer AS stuck
      FROM (SELECT * FROM (${ROWS}) x WHERE (x.status = 'FAILED' AND x."createdAt" > now() - interval '${SHOWN_DAYS} days') OR (x.status = 'SENDING' AND x."claimedAt" < now() - interval '10 minutes')) y`);
    return {
      messages, counts,
      jobs: [...JOBS.map(job => ({ lastRunAt: null, lastOkAt: null, lastFailedAt: null, failureCode: null, ...byJob.get(job), job })),
        // Section 75: one Reading Google Workspace line per MC connection with its checks on, from its own read state.
        // A Dispatch group that couldn't be read is a failure too, as for the main company; the users' read saved at the same
        // moment, so it is put a millisecond earlier for the failure to be the newer.
        ...await this.db.query(`SELECT 'GOOGLE_READ' AS job, c.domain, m.name AS "mcName", c."lastReadAt" AS "lastRunAt", c."lastGoodReadAt" - CASE WHEN f.code IS NULL THEN interval '0' ELSE interval '1 millisecond' END AS "lastOkAt",
          CASE WHEN f.code IS NOT NULL THEN c."lastReadAt" END AS "lastFailedAt", f.code AS "failureCode"
          FROM google_connections c CROSS JOIN LATERAL (SELECT coalesce(c."lastFailureCode", CASE WHEN c."dispatchGroup" IS NOT NULL THEN c."groupFailureCode" END) AS code) f JOIN mcs m ON m.id = c."mcId" WHERE c."removedAt" IS NULL AND c."checksOn" ORDER BY m.name`) as { job: string }[]],
      setup: {
        storage: this.config.get<string>('STORAGE_DRIVER') ?? 'none',
        email: this.config.get<string>('EMAIL_DELIVERY') === 'smtp',
        telegram: this.config.get<string>('TELEGRAM_DELIVERY') === 'bot',
        claude: !!this.config.get<string>('ANTHROPIC_API_KEY'),
        // Section 71: Google is connected (key and domain set) and whether the read-only checks are on.
        google: !!this.config.get<string>('GOOGLE_SERVICE_ACCOUNT_KEY_BASE64') && !!this.config.get<string>('GOOGLE_WORKSPACE_DOMAIN'),
        googleChecks: !!(await this.db.query(`SELECT "checksOn" FROM google_settings WHERE id = 1`).catch(() => []))[0]?.checksOn,
      },
      database: { version: String(version).split(' ')[0], migration: migration?.name ?? null },
      claude: claude ? { on: claude.on, asked: claude.asked, monthlyLimit: claude.monthlyLimit } : null,
    };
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
        : 'This message can’t be tried again: it was tried again already, is over a week old or, for an applicant, their application has moved on.');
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
  @Roles(Role.SYSTEM_ADMIN) @Get() overview() { return this.health.overview(); }
  @Roles(Role.SYSTEM_ADMIN) @Post('retry') @HttpCode(200) retry(@Req() req: AuthRequest, @Body() dto: RetryDto) {
    if (!req.currentUser) throw new BadRequestException();
    return this.health.retry(req.currentUser, dto);
  }
}

@Module({ imports: [EmailModule, UpdatesModule], controllers: [SystemHealthController], providers: [SystemHealthService] })
export class SystemHealthModule {}
