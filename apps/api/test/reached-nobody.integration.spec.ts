import { randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { MESSAGE_REASONS } from '../src/common/delivery-reasons';
import { reachedNobody } from '../src/modules/health/reached-nobody';
import { notifySafety, type SafetyNoticeKind } from '../src/modules/safety/notices';
import { askIncident } from '../src/modules/updates/accident-alert';
import { queueItAlert } from '../src/modules/updates/groups';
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
    const driver = (name: string, phone: string) => one(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", email, "driverType", status) VALUES ('Fictional', $1::varchar, $2, $2, lower($1::varchar) || '.nobody@example.test', 'COMPANY', 'LEAD') RETURNING id`, [name, phone]);
    ids.driver = await driver('Driver', '2025550193'); ids.driver2 = await driver('Other', '2025550194');
    ids.member = await one(`INSERT INTO dispatch_members ("firstName", "lastName", position, "joinedAt") VALUES ('Fictional', 'Leaver', 'SUPPORT', now()) RETURNING id`);
    ids.requestId = await one(`INSERT INTO it_onboarding_requests (purpose, "memberId", "managerId", "requestedBy", profile) VALUES ('SUPPORT', $1, $2, $2, '{}') RETURNING id`, [ids.member, ids.manager]);
    ids.removalId = await one(`INSERT INTO it_removal_requests ("memberId", "managerId", "createdBy", profile, "emailAfter", "emailAction", "dueOn") VALUES ($1, $2, $2, '{}', 'SUSPEND', 'ARCHIVE', '2026-12-21') RETURNING id`, [ids.member, ids.manager]);
  }, 60000);
  beforeEach(async () => {
    start = Date.now();
    for (const table of ['notification_deliveries', 'applicant_update_deliveries', 'telegram_group_deliveries', 'safety_reminder_deliveries', 'safety_reminder_batches', 'safety_reminders', 'insurance_reminders', 'portal_notifications']) await db.query(`DELETE FROM ${table}`);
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
    expect(await listed()).toEqual(expect.arrayContaining([['SAFETY_DAILY', 'SAFETY_MANAGER', 'NO_EMAIL', 1], ['SAFETY_WEEKLY', 'GENERAL_MANAGER,SAFETY_MANAGER', 'NOT_CONNECTED,NO_EMAIL', 1]]));
    await group({ kind: 'SAFETY_WEEKLY', to: 'safetyGroup', status: 'SENT' });
    expect((await listed()).map(([kind]) => kind)).toEqual(['SAFETY_DAILY']);
  });
  it('counts each reminder a driver didn’t get, and keeps a COI apart from a policy', async () => {
    const remind = async (dueOn: string, status: string, code: string | null) => {
      const reminder = await one(`INSERT INTO safety_reminders ("driverId", audience, subject, "subjectId", kind, "dueOn", step) VALUES ($1, 'DRIVER', 'DOCUMENT', $2, 'LICENSE', $3, 30) RETURNING id`, [ids.driver, ids.record, dueOn]);
      return one(`INSERT INTO safety_reminder_deliveries ("reminderId", channel, status, "failureCode", "createdAt") VALUES ($1, 'EMAIL', $2, $3, $4) RETURNING id`, [reminder, status, code, at(HOUR)]);
    };
    await remind('2027-01-20', 'SKIPPED', 'NO_ADDRESS'); const second = await remind('2027-01-21', 'SKIPPED', 'NO_ADDRESS');
    expect(await listed()).toEqual([['DRIVER_REMINDER', 'DRIVER', 'NO_ADDRESS', 2]]);
    await db.query(`UPDATE safety_reminder_deliveries SET status = 'SENT', "failureCode" = NULL, "sentAt" = now() WHERE id = $1`, [second]);
    expect(await listed()).toEqual([['DRIVER_REMINDER', 'DRIVER', 'NO_ADDRESS', 1]]);
    await db.query('DELETE FROM safety_reminder_deliveries');
    for (const [index, kind] of ['POLICY', 'COI'].entries())
      await staff({ kind: 'INSURANCE_EXPIRING', to: 'admin', at: (index + 1) * HOUR, about: await one(`INSERT INTO insurance_reminders (kind, "recordId", "expiresOn", step) VALUES ($1, $2, '2027-01-20', 30) RETURNING id`, [kind, ids.record]) });
    expect((await listed()).map(([kind]) => kind)).toEqual(['INSURANCE_EXPIRING', 'INSURANCE_EXPIRING_COI']);
  });
  it('leaves out an alert dropped because the matter was already done', async () => {
    for (const code of ['NO_LONGER_DUE', 'NO_LONGER_TRUE']) {
      await db.query('DELETE FROM notification_deliveries'); await db.query('DELETE FROM telegram_group_deliveries');
      await staff({ kind: 'IT_HELP_WAITING', code: 'NOT_CONNECTED' }); await group({ kind: 'IT_HELP_WAITING', code });
      expect([code, await listed()]).toEqual([code, []]);
    }
  });
  it('takes people’s and the group’s copies of a real IT alert as one', async () => {
    await db.transaction(em => queueItAlert(em, 'IT_ACCOUNT_WAITING', ids.record));
    expect(await db.query(`SELECT status, count(*)::int AS copies FROM notification_deliveries GROUP BY status`)).toEqual([{ status: 'SKIPPED', copies: 3 }]);
    expect(await listed()).toEqual([]);
    await db.query(`UPDATE telegram_group_deliveries SET status = 'SKIPPED', "failureCode" = 'UNLINKED'`);
    expect(await listed()).toEqual([['IT_ACCOUNT_WAITING', 'GROUP_IT,IT_SPECIALIST,SYSTEM_ADMIN', 'NOT_CONNECTED,UNLINKED', 1]]);
  });
  it('leaves out an alert with a notice in a bell, but not another alert of the same save', async () => {
    const { driver } = ids;
    const save = (bell: SafetyNoticeKind | null, about = driver) => db.transaction(async em => {
      const skip = (kind: string, about: string, to: string) => em.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode") VALUES ($1, $2, $3, 'TELEGRAM', 'SKIPPED', 'DISABLED')`, [kind, to, about]);
      await skip('TRUCK_GROUP_CHANGE', driver, ids.director); await skip('IT_REMOVAL_WAITING', ids.record, ids.it);
      if (bell) await notifySafety(em, about, bell);
    });
    for (const kind of ['DRIVER_DISPATCH_CHANGED', 'DRIVER_LEFT_GROUP'] as const) {
      await db.query('DELETE FROM notification_deliveries'); await save(kind);
      expect([kind, await listed()]).toEqual([kind, [REMOVAL]]);
    }
    // A notice about something else, or another driver, in the same save isn't this alert's.
    for (const [kind, about] of [['DRIVER_RENEWAL_SENT', driver], ['DRIVER_DISPATCH_CHANGED', ids.driver2]] as const) {
      await db.query('DELETE FROM notification_deliveries'); await db.query('DELETE FROM portal_notifications'); await save(kind, about);
      expect((await listed()).map(([listedKind]) => listedKind).sort()).toEqual(['IT_REMOVAL_WAITING', 'TRUCK_GROUP_CHANGE']);
    }
    await db.query('DELETE FROM notification_deliveries'); await save('DRIVER_DISPATCH_CHANGED'); await save(null);
    expect((await listed()).map(([kind, , , count]) => [kind, count]).sort()).toEqual([['IT_REMOVAL_WAITING', 2], ['TRUCK_GROUP_CHANGE', 1]]);
    // Insurance's ask is about the claim, its notice about the driver.
    await db.query('DELETE FROM notification_deliveries'); await db.query('DELETE FROM portal_notifications');
    await db.transaction(em => askIncident(em, ids.record, driver, false));
    expect(await db.query(`SELECT count(*)::int AS made FROM notification_deliveries WHERE kind = 'INCIDENT_ASKED' AND status = 'SKIPPED'`)).toEqual([{ made: 2 }]);
    expect(await listed()).toEqual([]);
    await db.query('DELETE FROM portal_notifications');
    expect((await listed()).map(([kind]) => kind)).toEqual(['INCIDENT_ASKED']);
    // IT finished a setup or a removal: the manager has a notice, though the group's copy never went.
    await db.query('DELETE FROM notification_deliveries');
    for (const [kind, notice, column] of [['ONB_SETUP_DONE', 'IT_ONBOARDING_COMPLETED', 'requestId'], ['ONB_REMOVED', 'IT_REMOVAL_COMPLETED', 'removalId']]) {
      await db.transaction(async em => {
        await em.query(`INSERT INTO telegram_group_deliveries ("groupId", kind, "referenceId", status, "failureCode") VALUES ($1, $2, $3, 'SKIPPED', 'UNLINKED')`, [ids.group, kind, ids.member]);
        await em.query(`INSERT INTO portal_notifications ("recipientId", "${column}", kind) VALUES ($1, $2, $3)`, [ids.manager, ids[column], notice]);
      });
      expect([kind, await listed()]).toEqual([kind, []]);
      await db.query('DELETE FROM portal_notifications');
      expect((await listed()).map(line => line[0])).toEqual([kind]);
      await db.query('DELETE FROM telegram_group_deliveries');
    }
  });
});
