import { BeforeApplicationShutdown, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { skipJobRun, trackJob } from '../health/job-runs';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { usDay } from '../safety/screening-rules';
import { NotificationsService } from '../updates/notifications.service';
import { TelegramClient } from '../updates/telegram.client';
import { CLAIMS_ALERT_RECIPIENTS_SQL } from '../users/user.entity';
import { EXPIRING_DAYS } from './company-docs';
import { FOOTAGE_KINDS, OPEN_STATUSES_SQL } from './insurance.dto';

/** Section 56: a respond-by date's step: 7 days before (from 2 to 7), the day before, or the day (also once past). */
export const respondStep = (daysLeft: number) => daysLeft <= 0 ? 0 : daysLeft === 1 ? 1 : 7;
const FOOTAGE_KINDS_SQL = `(${FOOTAGE_KINDS.map(kind => `'${kind}'`).join(',')})`;
/** The SQL that says a claim still needs its footage saved (section 56): an accident or own-truck claim on the fuller list, not marked saved or not needed, no video tagged. */
export const FOOTAGE_NEEDED_SQL = `(c.kind IN ${FOOTAGE_KINDS_SQL} AND c."evidenceVersion" = 2 AND c."footageSavedAt" IS NULL AND NOT ('FOOTAGE' = ANY(c."evidenceNotNeeded"))
 AND NOT EXISTS(SELECT 1 FROM claim_files f WHERE f."claimId" = c.id AND f.item = 'FOOTAGE' AND f."removedAt" IS NULL))`;

/**
 * Section 56: a claim reminder step recorded once (insurance_reminders: the claim, its date and the step) and its Telegram alert queued
 * for the claims manager (or the GM while there is none). Returns the delivery ids to send after commit; nothing while nobody gets it.
 */
export async function queueClaimReminder(em: Pick<EntityManager, 'query'>, telegramEnabled: boolean, kind: 'CLAIM_RESPOND' | 'CLAIM_FOOTAGE', claimId: string, dueOn: string, step: number): Promise<string[]> {
 const [{ managers }] = await em.query(`SELECT count(*)::int AS managers FROM users u WHERE ${CLAIMS_ALERT_RECIPIENTS_SQL}`);
 if (!managers) return [];
 const [reminder]: { id: string }[] = await em.query(`INSERT INTO insurance_reminders (kind, "recordId", "expiresOn", step) VALUES ($1, $2, $3, $4)
  ON CONFLICT ON CONSTRAINT "UQ_insurance_reminders_step" DO NOTHING RETURNING id`, [kind, claimId, dueOn, step]);
 if (!reminder) return [];
 const people: { id: string; linked: boolean }[] = await em.query(`SELECT u.id, EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = u.id) AS linked FROM users u WHERE ${CLAIMS_ALERT_RECIPIENTS_SQL}`);
 const ids: string[] = [];
 for (const person of people) {
  const skipped = !telegramEnabled ? 'DISABLED' : person.linked ? null : 'NOT_CONNECTED';
  const [row]: { id: string }[] = await em.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode") VALUES ('CLAIM_DUE', $1, $2, 'TELEGRAM', $3, $4) RETURNING id`,
   [person.id, reminder.id, skipped ? 'SKIPPED' : 'PENDING', skipped]);
  if (!skipped) ids.push(row.id);
 }
 return ids;
}

const REMINDER_LOCK = 42002044, CHECK_MS = 60 * 60_000;
/** The step a COI or policy has reached: 30 days before, 7 days before, or the day (also when it has already passed). */
/** Something that expired longer ago than this is never reminded (the first run would otherwise send one alert per old record); the sidebar still counts it. */
export const PAST_DAYS = 7;
export const reminderStep = (daysLeft: number) => daysLeft <= 0 ? 0 : daysLeft <= 7 ? 7 : 30;

/**
 * COI and policy reminders (section 50 parts 2 and 3): at 30 and 7 days before and on the day, the insurance and claims
 * manager gets a Telegram alert (INSURANCE_EXPIRING; naming nothing), or, when not connected, a SKIPPED row, and the
 * sidebar counts on Company documents and Policies show what's expiring. Each step is recorded once per expiration date
 * (insurance_reminders), so a renewed document with a new date is reminded about again. Hourly, one instance at a time.
 */
@Injectable()
export class InsuranceRemindersService implements OnApplicationBootstrap, BeforeApplicationShutdown {
 private readonly logger = new Logger('InsuranceReminders');
 private timer: NodeJS.Timeout | null = null;
 constructor(private readonly db: DataSource, private readonly notifications: NotificationsService, private readonly telegram: TelegramClient, private readonly config: ConfigService) {}
 onApplicationBootstrap() {
  if (this.config.get('NODE_ENV') === 'test') return;
  const tick = () => void trackJob(this.db, 'INSURANCE_REMINDERS', () => this.run()).catch(error => this.logger.warn(`Insurance reminders failed: ${(error as { code?: string })?.code ?? 'FAILED'}`));
  this.timer = setInterval(tick, CHECK_MS);
  this.timer.unref();
  setTimeout(tick, 60_000).unref();
 }
 beforeApplicationShutdown() { if (this.timer) clearInterval(this.timer); this.timer = null; }

 /** Records the steps reached since the last run and queues their alerts; returns how many steps were new. */
 async run(): Promise<number> {
  const ids: string[] = [];
  const added = await this.db.transaction(async em => {
   const [{ locked }] = await em.query(`SELECT pg_try_advisory_xact_lock($1) AS locked`, [REMINDER_LOCK]);
   if (!locked) { skipJobRun(); return 0; }
   const today = usDay('latest');
   const due: { kind: 'COI' | 'POLICY'; recordId: string; expiresOn: string; daysLeft: number }[] = await em.query(`
    SELECT 'COI' AS kind, d."mcId" AS "recordId", to_char(d."expiresOn", 'YYYY-MM-DD') AS "expiresOn", (d."expiresOn" - $1::date) AS "daysLeft"
     FROM mc_documents d JOIN mcs m ON m.id = d."mcId" AND m."archivedAt" IS NULL WHERE d.kind = 'COI' AND d."replacedAt" IS NULL AND d."expiresOn" <= $1::date + $2::int AND d."expiresOn" >= $1::date - $3::int
    UNION ALL SELECT 'POLICY', p.id, to_char(p."expiresOn", 'YYYY-MM-DD'), (p."expiresOn" - $1::date)
     FROM insurance_policies p JOIN mcs m ON m.id = p."mcId" AND m."archivedAt" IS NULL WHERE p."archivedAt" IS NULL AND p."expiresOn" <= $1::date + $2::int AND p."expiresOn" >= $1::date - $3::int`, [today, EXPIRING_DAYS, PAST_DAYS]);
   let count = 0;
   // With nobody to tell (no claims manager and no GM standing in), nothing is recorded, so the first one added still gets this step.
   const [{ managers }] = await em.query(`SELECT count(*)::int AS managers FROM users u WHERE ${CLAIMS_ALERT_RECIPIENTS_SQL}`);
   if (!managers) return 0;
   // Section 56: respond-by dates of open claims (7 days, 1 day, the day, up to PAST_DAYS after), and footage still not saved 12 hours after the claim started.
   const dates: { kind: 'CLAIM_RESPOND' | 'CLAIM_FOOTAGE'; claimId: string; dueOn: string; daysLeft: number }[] = await em.query(`
    SELECT 'CLAIM_RESPOND' AS kind, c.id AS "claimId", to_char(c."respondBy", 'YYYY-MM-DD') AS "dueOn", (c."respondBy" - $1::date) AS "daysLeft"
     FROM claims c WHERE c.status IN ${OPEN_STATUSES_SQL} AND c."respondBy" IS NOT NULL AND c."respondBy" <= $1::date + 7 AND c."respondBy" >= $1::date - $2::int
    UNION ALL SELECT 'CLAIM_FOOTAGE', c.id, to_char((c."createdAt" AT TIME ZONE 'America/New_York')::date + 1, 'YYYY-MM-DD'), 0
     FROM claims c WHERE c.status IN ${OPEN_STATUSES_SQL} AND ${FOOTAGE_NEEDED_SQL} AND c."createdAt" <= now() - interval '12 hours' AND c."createdAt" > now() - interval '7 days'`, [today, PAST_DAYS]);
   for (const date of dates) {
    const queued = await queueClaimReminder(em, this.telegram.enabled, date.kind, date.claimId, date.dueOn, date.kind === 'CLAIM_FOOTAGE' ? 12 : respondStep(Number(date.daysLeft)));
    if (queued.length) count += 1;
    ids.push(...queued);
   }
   for (const row of due) {
    const [reminder]: { id: string }[] = await em.query(`INSERT INTO insurance_reminders (kind, "recordId", "expiresOn", step) VALUES ($1, $2, $3, $4)
     ON CONFLICT ON CONSTRAINT "UQ_insurance_reminders_step" DO NOTHING RETURNING id`, [row.kind, row.recordId, row.expiresOn, reminderStep(Number(row.daysLeft))]);
    if (!reminder) continue;
    count += 1;
    ids.push(...await this.queue(em, reminder.id));
   }
   return count;
  });
  this.notifications.dispatch(ids);
  return added;
 }
 private async queue(em: EntityManager, reminderId: string): Promise<string[]> {
  const managers: { id: string; linked: boolean }[] = await em.query(`SELECT u.id, EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = u.id) AS linked
   FROM users u WHERE ${CLAIMS_ALERT_RECIPIENTS_SQL}`);
  const ids: string[] = [];
  for (const manager of managers) {
   const skipped = !this.telegram.enabled ? 'DISABLED' : manager.linked ? null : 'NOT_CONNECTED';
   const [row]: { id: string }[] = await em.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode") VALUES ('INSURANCE_EXPIRING', $1, $2, 'TELEGRAM', $3, $4) RETURNING id`,
    [manager.id, reminderId, skipped ? 'SKIPPED' : 'PENDING', skipped]);
   if (!skipped) ids.push(row.id);
  }
  return ids;
 }
 /** What the sidebar counts: current COIs and policies expired or expiring within EXPIRING_DAYS. */
 async counts() {
  const [row] = await this.db.query(`SELECT (SELECT count(*)::int FROM mc_documents d JOIN mcs m ON m.id = d."mcId" AND m."archivedAt" IS NULL WHERE d.kind = 'COI' AND d."replacedAt" IS NULL AND d."expiresOn" <= $1::date + $2::int) AS coi,
   (SELECT count(*)::int FROM insurance_policies p JOIN mcs m ON m.id = p."mcId" AND m."archivedAt" IS NULL WHERE p."archivedAt" IS NULL AND p."expiresOn" <= $1::date + $2::int) AS policies`, [usDay('latest'), EXPIRING_DAYS]);
  return row as { coi: number; policies: number };
 }
}
