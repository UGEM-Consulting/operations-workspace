import { randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
// The module first: claims and claim reports import each other.
import { InsuranceModule } from '../src/modules/insurance/insurance.module';
import { ClaimReportsService } from '../src/modules/insurance/claim-reports';
import { AnnouncementsModule } from '../src/modules/announcements/announcements.module';
import { AnnouncementsService } from '../src/modules/announcements/announcements.service';
import { AuthModule } from '../src/modules/auth/auth.module';
import { DispatchModule } from '../src/modules/dispatch/dispatch.module';
import { LeavingSweeper } from '../src/modules/dispatch/leaving-sweeper';
import { GoogleSources } from '../src/modules/google/google-sources';
import { type JobName, JOB_RULES, JOBS, recordRun, trackJob } from '../src/modules/health/job-runs';
import { SystemHealthModule, SystemHealthService } from '../src/modules/health/system-health';
import { InsuranceRemindersService } from '../src/modules/insurance/reminders';
import { RetentionModule } from '../src/modules/retention/retention.module';
import { RetentionService } from '../src/modules/retention/retention.service';
import { RingCentralAccounts } from '../src/modules/ringcentral/ringcentral-accounts';
import { ReminderService } from '../src/modules/safety/reminders';
import { SafetyModule } from '../src/modules/safety/safety.module';
import { ScanSweeper } from '../src/modules/safety/scan-sweeper';
import { usDay } from '../src/modules/safety/screening-rules';
import { SignedCopyArchive } from '../src/modules/storage/signed-copies';
import type { StorageService } from '../src/modules/storage/storage.service';
import { TelegramGroupsService } from '../src/modules/updates/groups.service';
import { migrationNames, undoTo } from './migrations';

// Section 90, slice 1 (approved Dec 22, 2026): what System health says about every background job when it runs, when another
// run holds its lock, when its setup is missing, when its switch is off and when its service fails. Fictional data only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const now = new Date('2026-12-22T15:21:00Z'); // Tuesday 10:21 AM Eastern; the last Monday is Dec 21
const ago = (ms: number) => new Date(now.getTime() - ms);
integration('System health’s job states (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, health: SystemHealthService;
  const ALL_SET = { STORAGE_DRIVER: 'gcs', EMAIL_DELIVERY: 'smtp', STAFF_EMAIL_FROM: 'staff@example.test', TELEGRAM_DELIVERY: 'bot', GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: 'set', GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_DRIVE_TRANSFER: true };
  let settings: Record<string, unknown>, keyOpens: boolean;
  const lines = async (at = now) => { const service = health as unknown as { setup(): Promise<never> }; return health.jobs(await service.setup(), at); };
  const job = async (name: JobName, at = now) => (await lines(at)).find(line => line.job === name && !line.domain)!;
  const ran = (name: JobName, at: Date, how: 'ok' | 'failed' | 'nothing' = 'ok', code = 'NETWORK') => db.query(`INSERT INTO job_runs (job, "lastRunAt", "lastFinishedAt", "lastOkAt", "lastFailedAt", "failureCode", runs) VALUES ($1, $2::timestamptz, $2, CASE WHEN $3 = 'ok' THEN $2::timestamptz END, CASE WHEN $3 = 'failed' THEN $2::timestamptz END, CASE WHEN $3 = 'failed' THEN $4 END, 1)
    ON CONFLICT (job) DO UPDATE SET "lastRunAt" = $2, "lastFinishedAt" = $2, "lastOkAt" = CASE WHEN $3 = 'ok' THEN $2 ELSE job_runs."lastOkAt" END, "lastFailedAt" = CASE WHEN $3 = 'failed' THEN $2 ELSE job_runs."lastFailedAt" END, "failureCode" = EXCLUDED."failureCode"`, [name, at, how, code]);
  const allOn = async () => {
    settings = { ...ALL_SET }; keyOpens = true; health.startedAt = ago(10 * DAY);
    await db.query('DELETE FROM job_runs'); await db.query('DELETE FROM retention_runs'); await db.query('DELETE FROM google_connections');
    await db.query(`UPDATE google_settings SET "checksOn" = true, "actionsOn" = true, "updatedAt" = $1`, [ago(9 * DAY)]);
    await db.query(`UPDATE retention_settings SET deleting = true, "updatedAt" = $1`, [ago(60 * DAY)]);
    for (const name of JOBS) await ran(name, ago(5 * MIN));
  };

  /** MCs' own RingCentral accounts, with only the opening of their credentials made up. */
  let rcMcs: RingCentralAccounts, rcOpens = true;
  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, SystemHealthModule, DispatchModule, SafetyModule, InsuranceModule, RetentionModule, AnnouncementsModule] }).compile();
    app = module.createNestApplication(); await app.init();
    expect(app.get(SystemHealthService)).toBeInstanceOf(SystemHealthService);
    // The real rule for why an MC isn't read, with only the opening of its key made up.
    const mcSources = Object.assign(Object.create(GoogleSources.prototype), { source: () => (keyOpens ? {} : null) });
    rcMcs = Object.assign(new RingCentralAccounts(db, {} as never, { get: () => undefined } as never), { account: () => (rcOpens ? {} : null) }) as never;
    health = new SystemHealthService(db, { get: (name: string) => settings[name] } as never, {} as never, {} as never, {} as never, {} as never,
      mcSources as never, rcMcs);
    await db.query(`INSERT INTO retention_settings (id) VALUES (1) ON CONFLICT DO NOTHING`);
  }, 60000);
  beforeEach(allOn);
  afterAll(async () => {
    await db.query('DELETE FROM job_runs'); await db.query('DELETE FROM retention_runs'); await db.query('DELETE FROM google_connections'); await db.query(`DELETE FROM mcs WHERE "nameKey" LIKE 'health test%'`);
    await db.query(`UPDATE google_settings SET "checksOn" = false, "actionsOn" = false, "updatedAt" = NULL`);
    await db.query(`UPDATE retention_settings SET deleting = false, "updatedAt" = NULL`);
    await app?.close(); await db?.destroy();
  });

  it('says Working for every job that is on, set up and on time, and Late for every one that stopped', async () => {
    expect((await lines()).map(line => [line.job, line.state])).toEqual(JOBS.map(name => [name, 'WORKING']));
    for (const name of JOBS) await ran(name, ago(3 * DAY));
    expect((await lines()).map(line => [line.job, line.state, !!line.dueAt])).toEqual(JOBS.map(name => [name, 'LATE', true]));
  });
  it('says Failing for every job whose service fails, and keeps saying so through runs with nothing to do', async () => {
    for (const name of JOBS) { await ran(name, ago(3 * MIN), 'failed'); await ran(name, ago(MIN), 'nothing'); }
    expect((await lines()).map(line => [line.job, line.state])).toEqual(JOBS.map(name => [name, 'FAILING']));
  });
  it('says No longer set up, then Not set up, for every job that needs something the server lost', async () => {
    settings = {}; settings.GOOGLE_DRIVE_TRANSFER = true;
    const needs = JOBS.filter(name => JOB_RULES[name].needs);
    expect(needs).toHaveLength(13);
    for (const line of await lines()) expect([line.job, line.state]).toEqual([line.job, JOB_RULES[line.job as JobName].needs ? 'LOST_SETUP' : 'WORKING']);
    for (const name of needs) await ran(name, ago(31 * DAY));
    for (const line of await lines()) if (JOB_RULES[line.job as JobName].needs) expect([line.job, line.state, line.needsLook]).toEqual([line.job, 'NOT_SET_UP', false]);
    // Email alone keeps the jobs that can send by email.
    settings.EMAIL_DELIVERY = 'smtp'; await ran('STAFF_ALERTS', ago(MIN));
    expect((await job('STAFF_ALERTS')).state).toBe('WORKING');
    expect((await job('TELEGRAM_READ')).state).toBe('NOT_SET_UP');
  });
  it('says Off with where, for each switch', async () => {
    for (const name of ['GOOGLE_READ', 'GOOGLE_TRANSFERS', 'RETENTION'] as const) await ran(name, ago(2 * DAY), 'failed');
    await db.query(`UPDATE google_settings SET "checksOn" = false, "actionsOn" = false`); await db.query(`UPDATE retention_settings SET deleting = false`);
    const off = async () => (await lines()).filter(line => line.state === 'OFF').map(line => [line.job, line.off]);
    expect(await off()).toEqual([['RETENTION', 'RETENTION'], ['GOOGLE_READ', 'GOOGLE_CHECKS'], ['GOOGLE_TRANSFERS', 'GOOGLE_ACTIONS']]);
    settings.GOOGLE_DRIVE_TRANSFER = false;
    expect(await job('GOOGLE_TRANSFERS')).toMatchObject({ state: 'OFF', off: 'SERVER', needsLook: false });
  });
  it('has no RingCentral line but the MCs’ own, whatever an earlier version left in the runs', async () => {
    await ran('RC_READ', ago(3 * DAY), 'failed', 'RC_HTTP_401');
    expect((await lines()).filter(line => line.job === 'RC_READ')).toEqual([]);
    expect((await health.forNeedsYou()).jobs.filter(line => line.job === 'RC_READ')).toEqual([]);
  });

  it('gives each connected MC its own line: off, why its reads are paused, failing and late', async () => {
    const [mc] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Lakeside Carriers', 'health test lakeside') RETURNING id`);
    await db.query(`INSERT INTO google_connections (domain, "mcId", "serviceAccount", "keyCiphertext", "checksOn", "testPassedAt", "updatedAt", "lastReadAt", "lastGoodReadAt") VALUES ('lakeside.example.test', $1, 'reader@example.test', 'sealed', true, $2, $2, $3, $3)`, [mc.id, ago(9 * DAY), ago(20 * MIN)]);
    const line = async () => (await lines()).find(item => item.domain === 'lakeside.example.test')!;
    const set = (sql: string, params: unknown[] = []) => db.query(`UPDATE google_connections SET ${sql}`, params);
    expect(await line()).toMatchObject({ job: 'GOOGLE_READ', mcName: 'Lakeside Carriers', state: 'WORKING', connectionId: expect.any(String) });
    // Never the key, the account or the switches themselves.
    expect(Object.keys(await line())).not.toEqual(expect.arrayContaining(['keyCiphertext']));
    expect(JSON.stringify(await line())).not.toMatch(/sealed|reader@/);
    await set(`"lastReadAt" = $1, "lastGoodReadAt" = $1`, [ago(DAY)]);
    expect((await line()).state).toBe('LATE');
    await set(`"lastReadAt" = $1, "lastFailureCode" = 'HTTP_403'`, [ago(5 * MIN)]);
    expect(await line()).toMatchObject({ state: 'FAILING', reason: null, failureCode: 'HTTP_403' });
    // Its new key passed a test after that failure: the failure no longer counts, even before the next read (8 PM's example).
    await set(`"testPassedAt" = $1`, [ago(MIN)]);
    expect(await line()).toMatchObject({ state: 'WORKING', needsLook: false });
    // Its page is closed to the emergency administrator, so their line has no link to it.
    const seen = async (emergency: boolean) => (await health.overview({ emergency } as never)).jobs.find(item => item.domain === 'lakeside.example.test') as { connectionId?: string };
    expect([(await seen(false)).connectionId, (await seen(true)).connectionId]).toEqual([expect.any(String), undefined]);
    keyOpens = false;
    expect(await line()).toMatchObject({ state: 'FAILING', reason: 'KEY_UNREADABLE' });
    await set(`"testPassedAt" = NULL`);
    expect(await line()).toMatchObject({ state: 'FAILING', reason: 'KEY_NOT_TESTED' });
    await set(`"keyRefusedAt" = now()`);
    expect(await line()).toMatchObject({ state: 'FAILING', reason: 'KEY_REFUSED' });
    // Off: its old failure isn't sent, so an older page doesn't call it Failing.
    await set(`"checksOn" = false`);
    expect(await line()).toMatchObject({ state: 'OFF', off: 'GOOGLE_CHECKS', reason: null, lastFailedAt: null, failureCode: null });
    await set(`"removedAt" = now(), "keyCiphertext" = NULL`);
    expect(await line()).toBeUndefined();
  });

  it('gives each MC’s RingCentral its own line: off, why its reads are paused, failing and late (section 89)', async () => {
    const [mc] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Bluebird Carriers', 'health test bluebird') RETURNING id`), { id: staff } = (await db.query('SELECT id FROM users LIMIT 1'))[0] ?? (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff','health.rc@example.test','SYSTEM_ADMIN','INACTIVE','x') RETURNING id`))[0];
    await db.query(`INSERT INTO rc_connections ("mcId", "clientId", "secretCiphertext", "jwtCiphertext", "jwtExpiresAt", "checksOn", "testPassedAt", "updatedAt", "lastReadAt", "lastGoodReadAt", "createdBy") VALUES ($1, 'fictional-app', 'sealed-secret', 'sealed-jwt', now(), true, $2, $2, $3, $3, $4)`, [mc.id, ago(9 * DAY), ago(5 * MIN), staff]);
    try {
      const line = async () => (await lines()).find(item => item.mcName === 'Bluebird Carriers')!;
      const set = (sql: string, params: unknown[] = []) => db.query(`UPDATE rc_connections SET ${sql}`, params);
      expect(await line()).toMatchObject({ job: 'RC_READ', state: 'WORKING', connectionId: expect.any(String) });
      expect(JSON.stringify(await line())).not.toMatch(/sealed|fictional-app/);
      const seen = async (emergency: boolean) => (await health.overview({ emergency } as never)).jobs.find(item => item.mcName === 'Bluebird Carriers') as { connectionId?: string };
      expect([(await seen(false)).connectionId, (await seen(true)).connectionId]).toEqual([expect.any(String), undefined]);
      await set(`"lastReadAt" = $1, "lastGoodReadAt" = $1`, [ago(DAY)]);
      expect((await line()).state).toBe('LATE');
      await set(`"lastReadAt" = $1, "lastFailureCode" = 'HTTP_503'`, [ago(5 * MIN)]);
      expect(await line()).toMatchObject({ state: 'FAILING', reason: null, failureCode: 'HTTP_503' });
      rcOpens = false;
      expect(await line()).toMatchObject({ state: 'FAILING', reason: 'RC_UNREADABLE' });
      rcOpens = true; await set(`"testPassedAt" = NULL`);
      expect(await line()).toMatchObject({ state: 'FAILING', reason: 'RC_NOT_TESTED' });
      await set(`"refusedAt" = now(), "refusedCode" = 'RC_TOKEN_401'`);
      expect(await line()).toMatchObject({ state: 'FAILING', reason: 'RC_REFUSED' });
      await set(`"checksOn" = false`);
      expect(await line()).toMatchObject({ state: 'OFF', off: 'RC_CHECKS', reason: null, lastFailedAt: null, failureCode: null });
      await set(`"removedAt" = now(), "secretCiphertext" = NULL, "jwtCiphertext" = NULL, "jwtExpiresAt" = NULL`);
      expect(await line()).toBeUndefined();
    } finally { rcOpens = true; await db.query('DELETE FROM rc_connections'); }
  });

  it('says Not set up for the nightly copy until it has run, and brings a failed night to Needs you once 36 hours have no good copy (section 97)', async () => {
    await db.query(`DELETE FROM job_runs WHERE job = 'DATABASE_COPY'`);
    expect(await job('DATABASE_COPY')).toMatchObject({ state: 'NOT_SET_UP', needsLook: false, needsYou: false });
    await ran('DATABASE_COPY', ago(35 * HOUR));
    expect((await job('DATABASE_COPY')).state).toBe('WORKING');
    await ran('DATABASE_COPY', ago(11 * HOUR), 'failed', 'DB_COPY_REFUSED');
    expect(await job('DATABASE_COPY')).toMatchObject({ state: 'FAILING', failureCode: 'DB_COPY_REFUSED', needsYou: false });
    expect(await job('DATABASE_COPY', new Date(now.getTime() + HOUR))).toMatchObject({ state: 'FAILING', needsYou: true });
    await ran('DATABASE_COPY', ago(36 * HOUR)); await db.query(`UPDATE job_runs SET "lastFailedAt" = NULL WHERE job = 'DATABASE_COPY'`);
    expect(await job('DATABASE_COPY')).toMatchObject({ state: 'LATE', needsYou: true });
  });

  it('gives administrators’ Needs you only the jobs that stopped, and leaves out an MC whose key Google refused unless nobody else says so (slice 2)', async () => {
    const real = new Date(), before = (ms: number) => new Date(real.getTime() - ms);
    const home = async (emergency = false) => (await health.forNeedsYou({ emergency } as never)).jobs.map(line => [line.job, line.mcName ?? null, line.state]);
    // This read is as of now, so every job last ran a moment ago.
    for (const name of JOBS) await ran(name, before(1000));
    expect(await home()).toEqual([]);
    await ran('LEAVING', before(DAY));
    await ran('HELP_REQUESTS', before(1000), 'failed');
    expect(await home()).toEqual([['LEAVING', null, 'LATE']]); // Help requests worked a moment ago.
    await db.query(`UPDATE job_runs SET "lastOkAt" = $1 WHERE job = 'HELP_REQUESTS'`, [before(31 * MIN)]);
    settings.STORAGE_DRIVER = 'none';
    expect(await home()).toEqual([['LEAVING', null, 'LATE'], ['SIGNED_COPIES_APPLICANTS', null, 'LOST_SETUP'], ['SIGNED_COPIES_DRIVERS', null, 'LOST_SETUP'], ['SCAN_SWEEPER', null, 'LOST_SETUP'], ['CLAIM_VIDEOS', null, 'LOST_SETUP'], ['HELP_REQUESTS', null, 'FAILING']]);
    await allOn(); for (const name of JOBS) await ran(name, before(1000));
    const [mc] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Harbor Carriers', 'health test harbor') RETURNING id`);
    await db.query(`INSERT INTO google_connections (domain, "mcId", "serviceAccount", "keyCiphertext", "checksOn", "testPassedAt", "updatedAt", "lastReadAt", "lastGoodReadAt", "keyRefusedAt") VALUES ('harbor.example.test', $1, 'reader@example.test', 'sealed', true, $2, $2, $3, $3, $3)`, [mc.id, before(9 * DAY), before(3 * DAY)]);
    const line = ['GOOGLE_READ', 'Harbor Carriers', 'FAILING'];
    expect([await home(), await home(true)]).toEqual([[], [line]]);
    // A key this server can't open has no row of its own, so everyone keeps this one. No link and no key in it.
    await db.query('UPDATE google_connections SET "keyRefusedAt" = NULL'); keyOpens = false;
    expect(await home()).toEqual([line]);
    expect(JSON.stringify(await health.forNeedsYou())).not.toMatch(/sealed|reader@|connectionId|needsYou/);
    expect(JSON.stringify((await health.overview()).jobs)).not.toMatch(/needsYou/);
    // Only its Dispatch group fails, while the users' read saves every hour: once the group hasn't been read for its Late time.
    keyOpens = true;
    await db.query(`UPDATE google_connections SET "dispatchGroup" = 'dispatch@harbor.example.test', "groupFailureCode" = 'HTTP_403', "lastReadAt" = $1, "lastGoodReadAt" = $1`, [before(MIN)]);
    const group = (at: Date) => db.query(`INSERT INTO google_group_members (email, "readAt", "connectionId") SELECT 'riley@harbor.example.test', $1, id FROM google_connections ON CONFLICT (email, coalesce("connectionId", '00000000-0000-0000-0000-000000000000')) DO UPDATE SET "readAt" = $1`, [at]);
    const harbor = async () => (await health.overview()).jobs.find(item => item.mcName);
    await group(before(HOUR));
    expect(await home()).toEqual([]);
    expect(await harbor()).toMatchObject({ state: 'FAILING', failureCode: 'HTTP_403', lastOkAt: before(HOUR) });
    await group(before(2 * DAY));
    expect(await home()).toEqual([line]);
    // The whole read failing once as well doesn't hide it: the group still hasn't been read.
    await db.query(`UPDATE google_connections SET "lastFailureCode" = 'TIMEOUT'`);
    expect(await home()).toEqual([line]);
    await db.query('UPDATE google_connections SET "lastFailureCode" = NULL');
    // One person's membership checked since the failed read isn't a good read of the group.
    await db.query(`INSERT INTO google_group_members (email, "readAt", "connectionId") SELECT 'jordan@harbor.example.test', $1, id FROM google_connections`, [real]);
    expect(await harbor()).toMatchObject({ state: 'FAILING', lastOkAt: before(2 * DAY) });
    expect(await home()).toEqual([line]);
    await db.query('DELETE FROM google_group_members');
    expect(await harbor()).toMatchObject({ state: 'FAILING', lastOkAt: null });
  });

  it('sends a Monday run that was cut off to Needs you, with its days (slice 2)', async () => {
    const real = new Date(), before = (ms: number) => new Date(real.getTime() - ms);
    for (const name of JOBS) await ran(name, before(1000));
    await db.query(`UPDATE job_runs SET "lastOkAt" = $1 WHERE job = 'RETENTION'`, [before(7 * DAY)]);
    await db.query(`INSERT INTO retention_runs (day, "startedAt", "finishedAt", failed) VALUES ('2026-12-21', $1, NULL, 0)`, [before(4 * HOUR)]);
    expect((await health.forNeedsYou()).jobs).toEqual([expect.objectContaining({ job: 'RETENTION', state: 'FAILING', reason: 'DIDNT_FINISH', mondayOn: '2026-12-21', runsAgainOn: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) })]);
  });

  it('keeps a Monday run that failed or was cut off Failing until a later Monday’s run ends', async () => {
    const run = (day: string, startedAt: Date, finishedAt: Date | null, failed = 0) => db.query(`INSERT INTO retention_runs (day, "startedAt", "finishedAt", failed) VALUES ($1, $2, $3, $4)`, [day, startedAt, finishedAt, failed]);
    const monday = new Date('2026-12-21T05:30:00Z');
    await run('2026-12-21', monday, null);
    // The hourly checks go on finishing with nothing to do.
    await ran('RETENTION', new Date('2026-12-21T07:30:00Z'), 'nothing');
    expect((await job('RETENTION', new Date('2026-12-21T08:29:00Z'))).state).toBe('WORKING');
    expect(await job('RETENTION', new Date('2026-12-21T08:30:00Z'))).toMatchObject({ state: 'FAILING', reason: 'DIDNT_FINISH', mondayOn: '2026-12-21', runsAgainOn: '2026-12-28' });
    await ran('RETENTION', ago(30 * MIN), 'nothing');
    expect(await job('RETENTION')).toMatchObject({ state: 'FAILING', reason: 'DIDNT_FINISH' });
    await db.query('DELETE FROM retention_runs'); await db.query('DELETE FROM job_runs');
    await ran('RETENTION', ago(30 * MIN), 'nothing');
    await run('2026-12-21', monday, new Date(monday.getTime() + MIN), -1);
    expect(await job('RETENTION')).toMatchObject({ state: 'FAILING', reason: null, failureCode: 'UNKNOWN_TABLE', runsAgainOn: '2026-12-28' });
    // Records it couldn't delete: the job's own code, still so after the hourly checks.
    await db.query('DELETE FROM retention_runs'); await db.query('DELETE FROM job_runs');
    await run('2026-12-21', monday, new Date(monday.getTime() + MIN), 3);
    await ran('RETENTION', new Date(monday.getTime() + MIN), 'failed', '23503'); await recordRun(db, 'RETENTION', undefined, 'NOTHING');
    expect(await job('RETENTION')).toMatchObject({ state: 'FAILING', failureCode: '23503', mondayOn: '2026-12-21', runsAgainOn: '2026-12-28' });
    // Stopped by an error, so it never ended: the error, not that it was cut off.
    await db.query('DELETE FROM retention_runs'); await db.query('DELETE FROM job_runs');
    await run('2026-12-21', monday, null);
    await ran('RETENTION', new Date(monday.getTime() + MIN), 'failed', '57014'); await recordRun(db, 'RETENTION', undefined, 'NOTHING');
    expect(await job('RETENTION')).toMatchObject({ state: 'FAILING', reason: null, failureCode: '57014', mondayOn: '2026-12-21', runsAgainOn: '2026-12-28' });
    // The next Monday's run ends well, even though a check later that day fails.
    const next = new Date('2026-12-28T05:30:00Z');
    await run('2026-12-28', next, new Date(next.getTime() + MIN));
    await ran('RETENTION', new Date(next.getTime() + MIN)); await ran('RETENTION', new Date(next.getTime() + HOUR), 'failed', '57014');
    expect((await job('RETENTION', new Date(next.getTime() + 2 * HOUR))).state).toBe('WORKING');
  });

  it('records a run stopped by another run’s lock, or without its setup, as not finished', async () => {
    await db.query('DELETE FROM job_runs');
    const storage = { enabled: true } as unknown as StorageService;
    const copies = (name: string, lock: number) => new SignedCopyArchive(name, db, storage, lock, async () => [], async () => Buffer.alloc(0));
    const reminders = app.get(ReminderService), sending = jest.spyOn(reminders as never, 'sending', 'get').mockReturnValue(true as never);
    // Safety's run takes its lock only from 8 AM Eastern.
    const locked: [JobName, number, () => Promise<unknown>][] = [
      ['LEAVING', 42002036, () => app.get(LeavingSweeper).run()], ['INSURANCE_REMINDERS', 42002044, () => app.get(InsuranceRemindersService).run()],
      ['SAFETY_REMINDERS', 42002038, () => reminders.run(now)], ['SIGNED_COPIES_APPLICANTS', 42002034, () => copies('ApplicantSignedCopies', 42002034).run()], ['SIGNED_COPIES_DRIVERS', 42002035, () => copies('DriverSignedCopies', 42002035).run()],
      ['RETENTION', 42002042, () => app.get(RetentionService).run(usDay('latest'))]];
    const row = async (name: JobName) => (await db.query(`SELECT "lastFinishedAt" IS NOT NULL AS finished, "lastOkAt" IS NOT NULL AS ok, "lastFailedAt" IS NOT NULL AS failed FROM job_runs WHERE job = $1`, [name]))[0];
    const other = db.createQueryRunner(); await other.connect();
    try {
      for (const [name, lock, work] of locked) {
        await other.query('SELECT pg_advisory_lock($1)', [lock]);
        await trackJob(db, name, work);
        expect([name, await row(name)]).toEqual([name, { finished: false, ok: false, failed: false }]);
        // After a good run a day ago: only that it ran moves, so a run that hangs for good turns the job Late.
        await ran(name, ago(DAY)); await trackJob(db, name, work);
        const [times] = await db.query(`SELECT "lastRunAt", "lastFinishedAt", "lastOkAt" FROM job_runs WHERE job = $1`, [name]);
        expect([name, times]).toEqual([name, { lastRunAt: expect.any(Date), lastFinishedAt: ago(DAY), lastOkAt: ago(DAY) }]);
        expect(times.lastRunAt.getTime()).toBeGreaterThan(ago(DAY).getTime());
        if (name !== 'RETENTION') expect([name, (await job(name)).state]).toEqual([name, 'LATE']);
        await db.query('DELETE FROM job_runs WHERE job = $1', [name]);
        await other.query('SELECT pg_advisory_unlock($1)', [lock]);
        await trackJob(db, name, work, name === 'RETENTION' ? { skipped: result => result === null } : {});
        expect([name, (await row(name)).finished]).toEqual([name, true]);
      }
    } finally { await other.release(); sending.mockRestore(); }
    // The same inside one server: a sweep waiting on storage for good, and the next one that finds it still going.
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const hung = new ScanSweeper(db, { enabled: true, list: async () => { await waiting; return []; } } as never), first = hung.sweep();
    await ran('SCAN_SWEEPER', ago(DAY)); await trackJob(db, 'SCAN_SWEEPER', () => hung.sweep());
    expect((await db.query(`SELECT "lastFinishedAt" FROM job_runs WHERE job = 'SCAN_SWEEPER'`))[0].lastFinishedAt).toEqual(ago(DAY));
    release(); await first;
    // Without the bot, email or storage (as in this test's settings), a run has nothing it can do and never counts as working.
    await db.query('DELETE FROM job_runs');
    const without: [JobName, () => Promise<unknown>][] = [['ANNOUNCEMENTS', () => app.get(AnnouncementsService).sweep()], ['TELEGRAM_GROUPS', () => app.get(TelegramGroupsService).send()],
      ['SAFETY_REMINDERS', () => reminders.run(now)], ['SCAN_SWEEPER', () => app.get(ScanSweeper).sweep()], ['CLAIM_VIDEOS', () => app.get(ClaimReportsService).sweepClaimVideos()],
      ['SIGNED_COPIES_DRIVERS', () => new SignedCopyArchive('DriverSignedCopies', db, { enabled: false } as never, 42002035, async () => [], async () => Buffer.alloc(0)).run()]];
    for (const [name, work] of without) { await trackJob(db, name, work); expect([name, await row(name)]).toEqual([name, { finished: false, ok: false, failed: false }]); }
  });

  it('fills when each job last finished from its last run, and rolls back without losing the rest', async () => {
    const mine = 'JobLastFinished1793930000000', names = migrationNames(db), previous = names[names.indexOf(mine) - 1];
    await db.query('DELETE FROM job_runs');
    await undoTo(db, previous);
    await db.query(`INSERT INTO job_runs (job, "lastRunAt", runs) VALUES ('RETENTION', $1, 4)`, [ago(HOUR)]);
    await db.runMigrations();
    expect(await db.query(`SELECT job, "lastFinishedAt", "lastOkAt", runs FROM job_runs`)).toEqual([{ job: 'RETENTION', lastFinishedAt: ago(HOUR), lastOkAt: null, runs: 4 }]);
    // Nothing is Late on release day.
    expect((await job('RETENTION')).state).toBe('NOTHING_YET');
    await undoTo(db, previous);
    expect(await db.query(`SELECT job, "lastRunAt", runs FROM job_runs`)).toEqual([{ job: 'RETENTION', lastRunAt: ago(HOUR), runs: 4 }]);
    await db.runMigrations();
  });
});
