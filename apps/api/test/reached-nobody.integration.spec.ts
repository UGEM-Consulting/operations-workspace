import { randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { MESSAGE_REASONS } from '../src/common/delivery-reasons';
import { reachedNobody } from '../src/modules/health/reached-nobody';
import { notifySafety } from '../src/modules/safety/notices';
import { askIncident } from '../src/modules/updates/accident-alert';
import { clearTables } from './clear-tables';

// Section 93 slice 4 (approved Dec 23, 2026): alerts that reached nobody, over the real outboxes and the bell. Fictional data only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
interface Copy { kind?: string; to?: string; about?: string; at?: number; status?: string; code?: string | null; channel?: string }
integration('Alerts that reached nobody, on System health (disposable PostgreSQL)', () => {
  let db: DataSource, start = 0;
  const ids: Record<string, string> = {}, one = async (sql: string, values: unknown[] = []) => (await db.query(sql, values))[0].id as string;
  const user = (name: string, role: string) => one(`INSERT INTO users ("firstName", "lastName", email, "passwordHash", role, status) VALUES ('Fictional', 'Staff', $1, 'x', $2, 'ACTIVE') RETURNING id`, [`${name}@example.test`, role]);
  // One copy of an alert. Copies of one alert share kind, about and at (how long ago, in milliseconds).
  const at = (ago: number) => new Date(start - ago);
  const staff = ({ kind = 'IT_REMOVAL_WAITING', to = 'it', about = ids.record, at: ago = HOUR, status = 'SKIPPED', code = status === 'SKIPPED' ? 'DISABLED' : null, channel = 'TELEGRAM' }: Copy = {}) =>
    db.query(`INSERT INTO notification_deliveries (kind, "recipientId", "applicationId", "referenceId", channel, status, "failureCode", "createdAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [kind, to === 'applicant' ? null : ids[to], to === 'applicant' ? ids.application : null, about, channel, status, code, at(ago)]);
  const group = ({ kind = 'IT_REMOVAL_WAITING', to = 'group', about = ids.record, at: ago = HOUR, status = 'SKIPPED', code = status === 'SKIPPED' ? 'UNLINKED' : null }: Copy = {}) =>
    db.query(`INSERT INTO telegram_group_deliveries ("groupId", kind, "referenceId", status, "failureCode", "createdAt") VALUES ($1, $2, $3, $4, $5, $6)`, [ids[to], kind, kind === 'SAFETY_WEEKLY' ? null : about, status, code, at(ago)]);
  const safety = async (kind: 'DAILY' | 'WEEKLY', to: string, code: string | null, channel = 'TELEGRAM', status = 'SKIPPED') => {
    const batch = await one(`INSERT INTO safety_reminder_batches ("recipientId", kind, day) VALUES ($1, $2, '2026-12-21') RETURNING id`, [ids[to], kind]);
    await db.query(`INSERT INTO safety_reminder_deliveries ("batchId", channel, status, "failureCode", "createdAt") VALUES ($1, $2, $3, $4, $5)`, [batch, channel, status, code, at(HOUR)]);
  };
  const listed = async () => (await reachedNobody(db)).map(({ kind, to, reasons, count }) => [kind, to.join(), reasons.join(), count]);
  const REMOVAL = ['IT_REMOVAL_WAITING', 'IT_SPECIALIST', 'NO_BOT', 1];

  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600 });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations(); await clearTables(db, 'TRUNCATE users CASCADE');
    ids.it = await user('it', 'IT_SPECIALIST'); ids.it2 = await user('it2', 'IT_SPECIALIST'); ids.admin = await user('admin', 'SYSTEM_ADMIN'); ids.manager = await user('manager', 'DISPATCHER_MANAGER');
    ids.director = await user('director', 'SAFETY_MANAGER'); ids.gm = await user('gm', 'GENERAL_MANAGER');
    ids.record = '00000000-0000-4000-8000-000000000001'; ids.other = '00000000-0000-4000-8000-000000000002';
    ids.group = await one(`INSERT INTO telegram_groups ("chatId", title, purpose, "linkedBy") VALUES ('-9401', 'IT', 'IT', $1) RETURNING id`, [ids.it]);
    ids.safetyGroup = await one(`INSERT INTO telegram_groups ("chatId", title, purpose, "linkedBy") VALUES ('-9402', 'Safety', 'SAFETY', $1) RETURNING id`, [ids.it]);
    const invitation = await one(`INSERT INTO invitations ("managerId", "tokenHash", "mcName", "teamLead", "jobTitle", "expiresAt", "telegramRequired", email) VALUES ($1, 'nobody-test', 'Fictional MC', 'Lee Lead', 'Dispatcher', now() + interval '7 days', false, 'person@example.test') RETURNING id`, [ids.manager]);
    ids.application = await one(`INSERT INTO dispatcher_applications ("invitationId", "assignedManagerId", status, fields, version, "applicantAccessUntil", "submittedAt") VALUES ($1, $2, 'REJECTED', '{}', 3, now() + interval '7 days', now()) RETURNING id`, [invitation, ids.manager]);
    ids.review = await one(`INSERT INTO application_reviews ("applicationId", "reviewerId", "decisionType", reason, "requestedFields", "previousStatus", "newStatus", "applicationVersion") VALUES ($1, $2, 'REJECT', 'Fictional', '[]', 'SUBMITTED', 'REJECTED', 3) RETURNING id`, [ids.application, ids.manager]);
  }, 60000);
  beforeEach(async () => {
    start = Date.now();
    for (const table of ['notification_deliveries', 'applicant_update_deliveries', 'telegram_group_deliveries', 'safety_reminder_deliveries', 'safety_reminder_batches', 'portal_notifications']) await db.query(`DELETE FROM ${table}`);
  });
  afterAll(async () => { if (db?.isInitialized) { await clearTables(db, 'TRUNCATE users CASCADE'); await db.destroy(); } });

  it('lists an alert only when every copy of it was skipped, and counts it once', async () => {
    await staff(); await staff({ to: 'it2' });
    expect(await listed()).toEqual([REMOVAL]);
    // One copy sent, waiting, being sent or failed is enough, a person's or the group's.
    for (const status of ['SENT', 'PENDING', 'SENDING', 'FAILED']) for (const add of [() => staff({ to: 'admin', status }), () => group({ status })]) {
      await db.query('DELETE FROM notification_deliveries'); await db.query('DELETE FROM telegram_group_deliveries');
      await staff(); await add();
      expect([status, await listed()]).toEqual([status, []]);
    }
  });
  it('tells two alerts about one record apart: one sent, one lost', async () => {
    await staff({ at: 2 * HOUR }); await staff({ at: HOUR, status: 'SENT' });
    expect(await listed()).toEqual([REMOVAL]);
    // Another kind, or another record, in the same moment is another alert too.
    await staff({ at: 2 * HOUR, kind: 'IT_REMOVAL_NOW', status: 'SENT' }); await staff({ at: 2 * HOUR, about: ids.other, status: 'SENT' });
    expect(await listed()).toEqual([REMOVAL]);
    const [{ latest }] = await reachedNobody(db);
    expect(new Date(latest).getTime()).toBe(start - 2 * HOUR);
  });
  it('goes by each reason a copy can be skipped for', async () => {
    const counts: Record<string, string> = { DISABLED: 'NO_BOT', NOT_CONNECTED: 'NOT_CONNECTED', NO_ADDRESS: 'NO_ADDRESS', UNLINKED: 'UNLINKED' };
    for (const code of MESSAGE_REASONS) {
      await db.query('DELETE FROM notification_deliveries'); await staff({ code });
      expect([code, (await listed()).map(line => line[2])]).toEqual([code, counts[code] ? [counts[code]] : []]);
    }
    // One that was no longer needed for somebody doesn't hide that nobody else could get it.
    await db.query('DELETE FROM notification_deliveries');
    await staff({ code: 'NOT_CONNECTED' }); await staff({ to: 'admin', code: 'NOT_RECIPIENT' }); await group();
    expect(await listed()).toEqual([['IT_REMOVAL_WAITING', 'GROUP_IT,IT_SPECIALIST,SYSTEM_ADMIN', 'NOT_CONNECTED,UNLINKED', 1]]);
  });
  it('makes one line for each kind, who it is for and why, the ones with nothing set up first, for 7 days', async () => {
    await staff({ code: 'NOT_CONNECTED', kind: 'IT_SETUP_WAITING', at: MIN });
    for (const [index, about] of [ids.record, ids.other].entries()) await staff({ about, at: (index + 2) * HOUR });
    await staff({ kind: 'REVIEW_WAITING', to: 'manager', at: 5 * HOUR }); await staff({ at: 8 * DAY, about: ids.review });
    expect(await listed()).toEqual([['IT_REMOVAL_WAITING', 'IT_SPECIALIST', 'NO_BOT', 2], ['REVIEW_WAITING', 'DISPATCHER_MANAGER', 'NO_BOT', 1], ['IT_SETUP_WAITING', 'IT_SPECIALIST', 'NOT_CONNECTED', 1]]);
    // The two help alerts that join one already waiting are never listed.
    for (const kind of ['IT_HELP_POSSIBLE', 'IT_HELP_PASSWORD']) await staff({ kind });
    await group({ kind: 'IT_HELP_POSSIBLE' });
    expect(await listed()).toHaveLength(3);
  });
  it('counts an applicant’s update once for each review, whichever channels they chose', async () => {
    const update = (channel: string, status: string, code: string | null) => db.query(`INSERT INTO applicant_update_deliveries ("applicationId", "reviewId", channel, status, "failureCode", "createdAt", "sentAt") VALUES ($1, $2, $3, $4, $5::varchar, $6, CASE WHEN $5::varchar IS NULL THEN now() END)`, [ids.application, ids.review, channel, status, code, at(HOUR)]);
    await update('EMAIL', 'SKIPPED', 'DISABLED'); await update('TELEGRAM', 'SKIPPED', 'NOT_CONNECTED');
    expect(await listed()).toEqual([['REJECTED', 'APPLICANT', 'NOT_CONNECTED,NO_EMAIL', 1]]);
    await db.query('DELETE FROM applicant_update_deliveries'); await update('EMAIL', 'SENT', null); await update('TELEGRAM', 'SKIPPED', 'NOT_CONNECTED');
    expect(await listed()).toEqual([]);
    await staff({ kind: 'SETUP_COMPLETE', to: 'applicant', channel: 'EMAIL' });
    expect(await listed()).toEqual([['SETUP_COMPLETE', 'APPLICANT', 'NO_EMAIL', 1]]);
  });
  it('takes each daily Safety message by itself, and the weekly summary with its group’s copy', async () => {
    await safety('DAILY', 'director', 'DISABLED', 'EMAIL'); await safety('DAILY', 'gm', null, 'TELEGRAM', 'SENT');
    await safety('WEEKLY', 'director', 'DISABLED', 'EMAIL'); await safety('WEEKLY', 'gm', 'NOT_CONNECTED');
    expect(await listed()).toEqual(expect.arrayContaining([['STAFF_BATCH', 'SAFETY_MANAGER', 'NO_EMAIL', 1], ['SAFETY_WEEKLY', 'GENERAL_MANAGER,SAFETY_MANAGER', 'NOT_CONNECTED,NO_EMAIL', 1]]));
    await group({ kind: 'SAFETY_WEEKLY', to: 'safetyGroup', status: 'SENT' });
    expect((await listed()).map(([kind]) => kind)).toEqual(['STAFF_BATCH']);
  });
  it('leaves out an alert with a notice in a bell, but not another alert of the same save', async () => {
    const driver = await one(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status) VALUES ('Fictional', 'Driver', '202 555 0193', '2025550193', 'driver.nobody@example.test', 'COMPANY', 'LEAD') RETURNING id`);
    const save = (bell: boolean) => db.transaction(async em => {
      const skip = (kind: string, about: string, to: string) => em.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode") VALUES ($1, $2, $3, 'TELEGRAM', 'SKIPPED', 'DISABLED')`, [kind, to, about]);
      await skip('TRUCK_GROUP_CHANGE', driver, ids.director); await skip('IT_REMOVAL_WAITING', ids.record, ids.it);
      if (bell) await notifySafety(em, driver, 'DRIVER_DISPATCH_CHANGED');
    });
    await save(true);
    expect(await listed()).toEqual([REMOVAL]);
    await save(false);
    expect((await listed()).map(([kind, , , count]) => [kind, count]).sort()).toEqual([['IT_REMOVAL_WAITING', 2], ['TRUCK_GROUP_CHANGE', 1]]);
    // Insurance's ask is about the claim, its notice about the driver.
    await db.query('DELETE FROM notification_deliveries'); await db.query('DELETE FROM portal_notifications');
    await db.transaction(em => askIncident(em, ids.record, driver, false));
    expect(await db.query(`SELECT count(*)::int AS made FROM notification_deliveries WHERE kind = 'INCIDENT_ASKED' AND status = 'SKIPPED'`)).toEqual([{ made: 2 }]);
    expect(await listed()).toEqual([]);
    await db.query('DELETE FROM portal_notifications');
    expect((await listed()).map(([kind]) => kind)).toEqual(['INCIDENT_ASKED']);
  });
});
