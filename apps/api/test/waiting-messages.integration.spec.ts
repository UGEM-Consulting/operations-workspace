import { randomBytes } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { JOBS, type JobName, recordRun } from '../src/modules/health/job-runs';
import { type Outbox, OUTBOX_JOB, outboxCounts } from '../src/modules/health/outboxes';
import { SystemHealthService } from '../src/modules/health/system-health';
import { RingCentralAccounts } from '../src/modules/ringcentral/ringcentral-accounts';
import { RingCentralService } from '../src/modules/ringcentral/ringcentral.service';
import { clearTables } from './clear-tables';

// Section 93 slice 2 (approved Dec 23, 2026): messages that wait over an hour, the 7 days the banner counts and what reaches
// Needs you, over the five real outboxes. Fictional data only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, OUTBOXES = Object.keys(OUTBOX_JOB) as Outbox[];
interface Made { status?: string; made?: number; tried?: number; putBack?: number; code?: string; attempts?: number; channel?: string; kind?: string; to?: string }
integration('Messages that wait, on System health (disposable PostgreSQL)', () => {
  let db: DataSource, health: SystemHealthService, settings: Record<string, unknown> = {};
  const ids: Record<string, string> = {}, one = async (sql: string, values: unknown[] = []) => (await db.query(sql, values))[0].id as string;
  const user = (name: string, role: string, status = 'ACTIVE') => one(`INSERT INTO users ("firstName", "lastName", email, "passwordHash", role, status) VALUES ('Fictional', 'Staff', $1, 'x', $2, $3) RETURNING id`, [`${name}@example.test`, role, status]);
  // One row in an outbox; made, tried and putBack are how long ago, in milliseconds.
  const put = async (outbox: Outbox, { status = 'PENDING', made = 2 * HOUR, tried, putBack, code, attempts = 0, channel = 'TELEGRAM', kind = 'IT_REMOVAL_WAITING', to = 'it' }: Made = {}) => {
    const at = (ms?: number) => ms === undefined ? null : new Date(Date.now() - ms), common = [status, code ?? null, attempts, at(made), at(tried)];
    const insert = (table: string, columns: string, values: unknown[]) => one(`INSERT INTO ${table} (status, "failureCode", attempts, "createdAt", "claimedAt", ${columns}) VALUES ($1, $2, $3, $4, $5, ${values.map((_, index) => `$${index + 6}`).join()}) RETURNING id`, [...common, ...values]);
    if (outbox === 'STAFF') return insert('notification_deliveries', 'kind, "recipientId", "referenceId", channel, "retriedAt", "retriedBy"', [kind, ids[to], ids.it, channel, at(putBack), putBack ? ids.it : null]);
    if (outbox === 'GROUPS') return insert('telegram_group_deliveries', '"groupId", kind', [ids.group, 'IT_REMOVAL_DUE']);
    if (outbox === 'SAFETY') return insert('safety_reminder_deliveries', '"batchId", channel', [ids.batch, 'EMAIL']);
    if (outbox === 'ANNOUNCEMENTS') return insert('team_announcement_deliveries', '"announcementId", "teamId", "groupId"', [ids.announcement, ids.team, ids.teamGroup]);
    return insert('applicant_update_deliveries', '"applicationId", "reviewId", channel, "retriedAt", "retriedBy"', [ids.application, ids.review, 'EMAIL', at(putBack), putBack ? ids.it : null]);
  };
  const waiting = async () => (await health.overview()).waiting.map(line => [line.outbox, line.kind, line.to, line.channel, line.count]);
  const recent = async () => (await health.overview()).counts.recent as { failed: number; turnedOff: number; stuck: number; waiting: number };
  const ran = (job: JobName, ago = MIN) => db.query(`UPDATE job_runs SET "lastRunAt" = $2, "lastFinishedAt" = $2, "lastOkAt" = $2 WHERE job = $1`, [job, new Date(Date.now() - ago)]);
  const atHome = async () => { const { jobs, waiting: waits } = await health.forNeedsYou(); return { jobs: jobs.map(job => job.job), waiting: waits }; };

  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600 });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations(); await clearTables(db, 'TRUNCATE users CASCADE');
    ids.it = await user('it', 'IT_SPECIALIST'); ids.manager = await user('manager', 'DISPATCHER_MANAGER'); ids.off = await user('off', 'IT_SPECIALIST', 'INACTIVE');
    const mc = await one(`INSERT INTO mcs (name, "nameKey") VALUES ('Waiting Test MC', 'waiting test mc') ON CONFLICT ("nameKey") DO UPDATE SET name = excluded.name RETURNING id`);
    ids.team = await one(`INSERT INTO teams (name, "nameKey", "mcId") VALUES ('Waiting test team', 'waiting test team', $1) RETURNING id`, [mc]);
    ids.group = await one(`INSERT INTO telegram_groups ("chatId", title, purpose, "linkedBy") VALUES ('-9301', 'IT', 'IT', $1) RETURNING id`, [ids.it]);
    ids.teamGroup = await one(`INSERT INTO telegram_groups ("chatId", title, purpose, "teamId", "linkedBy") VALUES ('-9302', 'Team', 'TEAM', $1, $2) RETURNING id`, [ids.team, ids.it]);
    ids.batch = await one(`INSERT INTO safety_reminder_batches ("recipientId", kind, day) VALUES ($1, 'DAILY', '2026-12-23') RETURNING id`, [ids.it]);
    ids.announcement = await one(`INSERT INTO team_announcements (text, "createdBy", "authorName", "authorRole") VALUES ('Fictional', $1, 'Fictional Staff', 'IT specialist') RETURNING id`, [ids.it]);
    const invitation = await one(`INSERT INTO invitations ("managerId", "tokenHash", "mcName", "teamLead", "jobTitle", "expiresAt", "telegramRequired", email) VALUES ($1, 'waiting-test', 'Fictional MC', 'Lee Lead', 'Dispatcher', now() + interval '7 days', false, 'person@example.test') RETURNING id`, [ids.manager]);
    ids.application = await one(`INSERT INTO dispatcher_applications ("invitationId", "assignedManagerId", status, fields, version, "applicantAccessUntil", "submittedAt") VALUES ($1, $2, 'REJECTED', '{}', 3, now() + interval '7 days', now()) RETURNING id`, [invitation, ids.manager]);
    ids.review = await one(`INSERT INTO application_reviews ("applicationId", "reviewerId", "decisionType", reason, "requestedFields", "previousStatus", "newStatus", "applicationVersion") VALUES ($1, $2, 'REJECT', 'Fictional', '[]', 'SUBMITTED', 'REJECTED', 3) RETURNING id`, [ids.application, ids.manager]);
    health = new SystemHealthService(db, { get: (name: string) => settings[name] } as unknown as ConfigService, { enabled: true } as never, { enabled: true } as never, { dispatch: () => undefined } as never, {} as never, {} as never, new RingCentralService(db, { configured: false } as never), new RingCentralAccounts(db, { configured: false } as never, { get: () => undefined } as never));
  }, 60000);
  beforeEach(async () => {
    settings = { STORAGE_DRIVER: 'gcs', EMAIL_DELIVERY: 'smtp', STAFF_EMAIL_FROM: 'staff@example.test', TELEGRAM_DELIVERY: 'bot' };
    health.startedAt = new Date(Date.now() - 40 * DAY);
    for (const table of ['notification_deliveries', 'applicant_update_deliveries', 'telegram_group_deliveries', 'safety_reminder_deliveries', 'team_announcement_deliveries', 'job_runs']) await db.query(`DELETE FROM ${table}`);
    for (const job of JOBS) await recordRun(db, job);
  });
  afterAll(async () => { if (db?.isInitialized) { await db.query('DELETE FROM job_runs'); await clearTables(db, 'TRUNCATE users CASCADE'); await db.destroy(); } });

  it('shows one line for each kind, who it is for and channel in every outbox, once nothing has happened for an hour', async () => {
    for (const outbox of OUTBOXES) await put(outbox, { made: 59 * MIN });
    expect(await waiting()).toEqual([]); expect((await recent()).waiting).toBe(0);
    // Only one of each of these can exist.
    for (const table of ['applicant_update_deliveries', 'team_announcement_deliveries']) await db.query(`DELETE FROM ${table}`);
    for (const [index, outbox] of OUTBOXES.entries()) await put(outbox, { made: 61 * MIN + (OUTBOXES.length - index) * MIN });
    expect(await waiting()).toEqual([['STAFF', 'IT_REMOVAL_WAITING', 'IT_SPECIALIST', 'TELEGRAM', 1], ['APPLICANT', 'REJECTED', 'APPLICANT', 'EMAIL', 1], ['GROUPS', 'IT_REMOVAL_DUE', 'GROUP_IT', 'TELEGRAM', 1],
      ['SAFETY', 'STAFF_BATCH', 'SAFETY_STAFF', 'EMAIL', 1], ['ANNOUNCEMENTS', 'ANNOUNCEMENT', 'TEAM_GROUP', 'TELEGRAM', 1]]);
    expect((await outboxCounts(db)).map(box => [box.outbox, box.waiting])).toEqual(expect.arrayContaining(OUTBOXES.map(outbox => [outbox, 1])));
    expect(await recent()).toEqual({ failed: 0, turnedOff: 0, stuck: 0, waiting: 5 });
    // The same kind to other people is another line; the oldest says since when.
    await put('STAFF', { made: 3 * HOUR }); await put('STAFF', { made: 90 * MIN, to: 'manager' });
    const lines = (await health.overview()).waiting;
    expect(lines.filter(line => line.outbox === 'STAFF').map(line => [line.to, line.count])).toEqual([['IT_SPECIALIST', 2], ['DISPATCHER_MANAGER', 1]]);
    expect(Date.now() - new Date(lines[0].since).getTime()).toBeGreaterThan(2.9 * HOUR);
    // Never who: no address, name or id.
    expect(Object.keys(lines[0]).sort()).toEqual(['channel', 'count', 'kind', 'outbox', 'since', 'to']);
  });
  it('counts the hour from the last try, or from being put back', async () => {
    await put('SAFETY', { made: 80 * MIN, tried: 20 * MIN, attempts: 4 }); await put('STAFF', { made: 2 * DAY, putBack: 30 * MIN });
    expect(await waiting()).toEqual([]);
    await put('SAFETY', { made: 3 * HOUR, tried: 61 * MIN, attempts: 4 }); await put('STAFF', { made: 2 * DAY, putBack: 61 * MIN });
    expect((await waiting()).map(([outbox, , , , count]) => [outbox, count])).toEqual([['STAFF', 1], ['SAFETY', 1]]);
    // One being sent now, sent or skipped isn't waiting; one being sent for over 10 minutes is stuck.
    await db.query('DELETE FROM safety_reminder_deliveries'); await db.query('DELETE FROM notification_deliveries');
    await put('STAFF', { status: 'SENDING', made: 3 * HOUR, tried: MIN }); await put('STAFF', { status: 'SKIPPED', made: 3 * HOUR, code: 'DISABLED' }); await put('STAFF', { status: 'SENDING', made: 3 * HOUR, tried: 11 * MIN });
    expect(await recent()).toEqual({ failed: 0, turnedOff: 0, stuck: 1, waiting: 0 });
  });
  it('keeps a failed message that can be tried again in the list whatever waits', async () => {
    await db.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "createdAt") SELECT 'IT_REMOVAL_WAITING', $1, $1, 'TELEGRAM', 'PENDING', now() - interval '2 hours' FROM generate_series(1, 130)`, [ids.it]);
    const failed = await put('STAFF', { status: 'FAILED', made: 3 * DAY, code: 'MAX_ATTEMPTS', attempts: 5 });
    const { messages, waiting: lines } = await health.overview();
    expect(messages).toEqual([expect.objectContaining({ id: failed, canRetry: true })]);
    expect(lines).toEqual([expect.objectContaining({ count: 130 })]);
  });
  it('counts 7 days without accounts that are turned off, and lists 30', async () => {
    for (const outbox of OUTBOXES) await put(outbox, { status: 'FAILED', made: 6 * DAY, code: 'FORBIDDEN' });
    await db.query('DELETE FROM applicant_update_deliveries'); await put('APPLICANT', { status: 'FAILED', made: 8 * DAY, code: 'MAX_ATTEMPTS' });
    const off = await put('STAFF', { status: 'FAILED', made: DAY, code: 'INACTIVE', to: 'off' });
    expect(await recent()).toEqual({ failed: 4, turnedOff: 1, stuck: 0, waiting: 0 });
    const { counts, messages } = await health.overview();
    // What the API sent before keeps its meaning, for a page that hasn't been updated.
    expect(counts).toMatchObject({ failed: 6, stuck: 0 }); expect(messages).toHaveLength(6);
    // Nothing to try again while the account is off; once it is on, it can go back.
    const canRetry = async () => (await health.overview()).messages.find((row: { id: string }) => row.id === off).canRetry;
    expect(await canRetry()).toBe(false);
    await expect(health.retry({ id: ids.it }, { outbox: 'STAFF', id: off })).rejects.toThrow(/an account that is turned off/);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [ids.off]);
    try { expect(await canRetry()).toBe(true); await expect(health.retry({ id: ids.it }, { outbox: 'STAFF', id: off })).resolves.toEqual({ retried: true }); }
    finally { await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [ids.off]); }
  });
  it('goes by whether the account is off now, not by why the message failed', async () => {
    // The row's own words, the count and Try again always agree.
    const says = async (id: string) => { const { messages, counts } = await health.overview(), row = messages.find((item: { id: string }) => item.id === id); return { turnedOff: row.turnedOff, canRetry: row.canRetry, counted: counts.recent.failed }; };
    for (const code of ['FORBIDDEN', 'MAX_ATTEMPTS', 'INACTIVE']) for (const to of ['it', 'off']) {
      await db.query('DELETE FROM notification_deliveries');
      const on = to === 'it';
      expect([code, to, await says(await put('STAFF', { status: 'FAILED', made: DAY, code, to }))]).toEqual([code, to, { turnedOff: !on, canRetry: on, counted: on ? 1 : 0 }]);
    }
    await db.query('DELETE FROM notification_deliveries');
    // Refused before anything is spent.
    const gone = await put('STAFF', { status: 'FAILED', made: DAY, code: 'FORBIDDEN', to: 'off' });
    await expect(health.retry({ id: ids.it }, { outbox: 'STAFF', id: gone })).rejects.toMatchObject({ status: 409 });
    expect(await db.query('SELECT status, "retriedAt" FROM notification_deliveries')).toEqual([{ status: 'FAILED', retriedAt: null }]);
    // An applicant's setup update is in the staff outbox and has no account: it still counts.
    await db.query('DELETE FROM notification_deliveries');
    const [setup] = await db.query(`INSERT INTO notification_deliveries (kind, "applicationId", "referenceId", channel, status, "failureCode", attempts) VALUES ('SETUP_COMPLETE', $1, $1, 'EMAIL', 'FAILED', 'MAX_ATTEMPTS', 5) RETURNING id`, [ids.application]);
    expect(await says(setup.id)).toEqual({ turnedOff: false, canRetry: true, counted: 1 });
    await db.query('DELETE FROM notification_deliveries');
    // A Safety reminder can't be tried again: one refused for its person, or for someone who is off now, isn't counted.
    const refused = await put('SAFETY', { status: 'FAILED', made: DAY, code: 'INACTIVE' });
    expect(await says(refused)).toEqual({ turnedOff: true, canRetry: false, counted: 0 });
    const blocked = await put('SAFETY', { status: 'FAILED', made: DAY, code: 'FORBIDDEN' });
    expect(await says(blocked)).toEqual({ turnedOff: false, canRetry: false, counted: 1 });
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [ids.it]);
    try { expect(await says(blocked)).toEqual({ turnedOff: true, canRetry: false, counted: 0 }); }
    finally { await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [ids.it]); }
  });
  it.each(OUTBOXES)('says in Needs you whether the job that sends %s is already there', async outbox => {
    await put(outbox);
    expect(await atHome()).toEqual({ jobs: [], waiting: [{ outbox, waiting: 1, inJobs: false }] });
    await ran(OUTBOX_JOB[outbox], 5 * HOUR);
    expect(await atHome()).toEqual({ jobs: [OUTBOX_JOB[outbox]], waiting: [{ outbox, waiting: 1, inJobs: true }] });
  });
  it('lists what waits for a job that was lost over 30 days ago, and counts it nowhere', async () => {
    await put('GROUPS'); await put('STAFF', { made: 90 * MIN });
    settings.TELEGRAM_DELIVERY = 'none';
    // Lost lately: the job is in Needs you, and its messages count.
    expect(await atHome()).toMatchObject({ jobs: expect.arrayContaining(['TELEGRAM_GROUPS']), waiting: expect.arrayContaining([{ outbox: 'GROUPS', waiting: 1, inJobs: true }]) });
    expect((await recent()).waiting).toBe(2);
    for (const job of ['TELEGRAM_READ', 'TELEGRAM_GROUPS', 'ANNOUNCEMENTS'] as const) await ran(job, 31 * DAY);
    expect(await atHome()).toEqual({ jobs: [], waiting: [{ outbox: 'STAFF', waiting: 1, inJobs: false }] });
    expect((await recent()).waiting).toBe(1);
    expect((await waiting()).map(([outbox]) => outbox)).toEqual(['GROUPS', 'STAFF']);
  });
});
