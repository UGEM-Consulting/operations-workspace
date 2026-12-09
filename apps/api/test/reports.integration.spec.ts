import { randomBytes } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { configureApp } from '../src/common/configure-app';
import { AuthModule } from '../src/modules/auth/auth.module';
import { installSessions } from '../src/modules/auth/session';
import { hashPassword } from '../src/modules/auth/password';
import { User, Role, UserStatus } from '../src/modules/users/user.entity';
import { OnboardingModule } from '../src/modules/onboarding/onboarding.module';
import { ItModule } from '../src/modules/it/it.module';
import { DispatchModule } from '../src/modules/dispatch/dispatch.module';
import { SafetyModule } from '../src/modules/safety/safety.module';
import { ReportsModule } from '../src/modules/reports/reports.module';
import { completeMfa, enrolForTest } from './mfa-helpers';
type Agent = ReturnType<typeof request.agent>;
type Key = 'gm' | 'manager' | 'it' | 'claims' | 'lead' | 'viewer';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

integration('Reports and leaving reasons (section 62, disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  const period = '?from=2026-01-01&to=2026-12-08&compareFrom=2025-01-01&compareTo=2025-12-08';
  const addOne = async (name: string, extra: Record<string, string> = {}) => (await agents.manager.post('/api/dispatch/existing/add').set(headers)
    .send({ rows: [{ row: 2, firstName: name, lastName: 'Fictional', mc: 'Northwind Freight', team: 'Red team', jobTitle: 'Dispatcher', startedOn: '2024-03-04', ...extra }] }).expect(201)).body.members[0].id as string;
  const profile = async (id: string) => (await agents.manager.get(`/api/dispatch/members/${id}`).set(headers).expect(200)).body;

  beforeAll(async () => {
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, OnboardingModule, ItModule, DispatchModule, SafetyModule, ReportsModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 180000);
  beforeEach(async () => {
    await db.query('TRUNCATE users, staff_sessions, login_attempts, invitations, mcs, job_titles, dispatch_events, dispatch_members, teams, member_assignments, notification_deliveries, it_removal_requests, staff_mfa, drivers, claims CASCADE');
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['gm', Role.GENERAL_MANAGER], ['manager', Role.DISPATCHER_MANAGER], ['it', Role.IT_SPECIALIST], ['claims', Role.INSURANCE_CLAIMS_MANAGER], ['lead', Role.SAFETY_LEAD], ['viewer', Role.VIEWER]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: key, email: `reports.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      const secret = ['gm', 'claims', 'viewer'].includes(key) ? await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id) : null;
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      if (secret) await completeMfa(agents[key], headers, db, users[key].id, secret);
    }
    const [mc] = await db.query(`INSERT INTO mcs (name,"nameKey") VALUES ('Northwind Freight','northwind freight') RETURNING id`);
    await db.query(`INSERT INTO teams (name,"nameKey","mcId") VALUES ('Red team','red team',$1)`, [mc.id]);
    await db.query(`INSERT INTO job_titles (name,"nameKey") VALUES ('Dispatcher','dispatcher')`);
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await db.query('TRUNCATE invitations, mcs, dispatch_events, dispatch_members, it_removal_requests, users, drivers, claims CASCADE'); await db.destroy(); } });

  it('records whose decision leaving was and the main reason, from marking as left, a later change and a file', async () => {
    const riley = await addOne('Riley');
    let page = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version: page.version, leftAt: '2026-11-20', reason: 'Took a day job elsewhere.', leftDecision: 'THEM', leftCategory: 'JOB' }).expect(201);
    page = await profile(riley);
    expect(page).toMatchObject({ leftDecision: 'THEM', leftCategory: 'JOB', leftReason: 'Took a day job elsewhere.' });
    await agents.manager.post(`/api/dispatch/members/${riley}/leaving-reason`).set(headers).send({ version: page.version, decision: 'COMPANY', category: 'MAYBE' }).expect(400);
    await agents.manager.post(`/api/dispatch/members/${riley}/leaving-reason`).set(headers).send({ version: page.version, decision: 'COMPANY', category: 'ROLE' }).expect(201);
    expect(await profile(riley)).toMatchObject({ leftDecision: 'COMPANY', leftCategory: 'ROLE' });
    const events = await db.query(`SELECT metadata FROM dispatch_events WHERE event = 'LEAVING_REASON_SET'`);
    expect(events).toEqual([{ metadata: { decision: true, category: true, onNotice: false } }]);
    // Someone still working isn't leaving: nothing to set.
    const sam = await addOne('Sam');
    const samVersion = (await profile(sam)).version;
    await agents.manager.post(`/api/dispatch/members/${sam}/leaving-reason`).set(headers).send({ version: samVersion, decision: 'THEM', category: 'PAY' }).expect(409);
    // A file's Left row names them in words; a word that isn't a choice is a problem on its row.
    const check = await agents.manager.post('/api/dispatch/existing/check').set(headers).send({ rows: [{ row: 2, firstName: 'Jo', lastName: 'Fictional', mc: 'Northwind Freight', jobTitle: 'Dispatcher', status: 'Left', leftOn: '2025-06-01', leftDecision: 'perhaps' }] }).expect(201);
    expect(JSON.stringify(check.body)).toContain('Left decision should be');
    const jo = await addOne('Jo', { status: 'Left', leftOn: '2025-06-01', leftDecision: 'The company ended it', leftCategory: 'Didn’t suit the role' });
    expect(await profile(jo)).toMatchObject({ leftDecision: 'COMPANY', leftCategory: 'ROLE' });
  });

  it('answers each tab to the roles that have it, counts only, and refuses the rest', async () => {
    const riley = await addOne('Riley');
    const rileyVersion = (await profile(riley)).version;
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version: rileyVersion, leftAt: '2026-11-20', reason: 'Moved away.', leftDecision: 'THEM', leftCategory: 'MOVED' }).expect(201);
    await addOne('Sam');
    // Some Safety and claims rows, so every query runs on data.
    const [{ id: driver }] = await db.query(`INSERT INTO drivers ("firstName","lastName",phone,"phoneKey","driverType",status,"clearedAt","safetyLeadId") VALUES ('Lena','Park','+1 202 555 0111','2025550111','COMPANY','CLEARED','2026-11-15T15:00:00Z',$1) RETURNING id`, [users.lead.id]);
    await db.query(`INSERT INTO driver_incidents ("driverId",kind,"occurredOn",summary,preventable,injuries,fatalities,"towAway") VALUES ($1,'ACCIDENT','2026-10-05','Backed into a post','YES',false,false,false)`, [driver]);
    await db.query(`INSERT INTO driver_tests ("driverId",kind,reason,"testedOn",result) VALUES ($1,'DRUG','RANDOM','2026-10-06','NEGATIVE')`, [driver]);
    const [mc] = await db.query(`SELECT id FROM mcs LIMIT 1`);
    const [{ id: claim }] = await db.query(`INSERT INTO claims (kind,"mcId","occurredOn",description,"amountClaimed","driverName") VALUES ('CARGO',$1,'2026-10-05','Wet boxes',1000,'Lena Park') RETURNING id`, [mc.id]);
    await db.query(`INSERT INTO claim_payments ("claimId",payer,amount) VALUES ($1,'INSURANCE',600)`, [claim]);
    await db.query(`INSERT INTO claim_events ("claimId",event,metadata) VALUES ($1,'STATUS','{"from":"OPEN","to":"SETTLED"}')`, [claim]);

    const dispatch = (await agents.manager.get(`/api/reports/dispatch${period}`).set(headers).expect(200)).body;
    expect(dispatch).toMatchObject({ scope: 'ALL', period: { from: '2026-01-01', compareFrom: '2025-01-01' }, people: { left: { value: 1 }, working: { value: 1 }, reasons: [{ decision: 'THEM', category: 'MOVED', count: 1 }] } });
    expect(JSON.stringify(dispatch)).not.toContain('Riley');
    await agents.manager.get(`/api/reports/safety${period}`).set(headers).expect(403);
    await agents.manager.get(`/api/reports/overview${period}`).set(headers).expect(403);
    const overview = (await agents.gm.get(`/api/reports/overview${period}`).set(headers).expect(200)).body;
    expect(overview).toMatchObject({ dispatch: { left: { value: 1 } }, insurance: { totals: { claimed: 1000, paid: 600 } }, safety: { cleared: { value: 1 } } });
    const safety = (await agents.gm.get(`/api/reports/safety${period}`).set(headers).expect(200)).body;
    expect(safety.tests).toMatchObject({ recorded: 1, negative: 1 });
    // A Safety lead sees the drivers they take as leads, and test results stay Restricted.
    const lead = (await agents.lead.get(`/api/reports/safety${period}`).set(headers).expect(200)).body;
    expect(lead).toMatchObject({ scope: 'LEAD', tests: null, cleared: { value: 1 } });
    const it = (await agents.it.get(`/api/reports/it${period}`).set(headers).expect(200)).body;
    expect(it).toMatchObject({ onTime: { total: 0 }, blocked: { checklists: 0 } });
    const insurance = (await agents.claims.get(`/api/reports/insurance${period}`).set(headers).expect(200)).body;
    expect(insurance).toMatchObject({ totals: { claimed: 1000, paid: 600 }, settled: 0, open: { value: 1 } });
    await agents.claims.get(`/api/reports/dispatch${period}`).set(headers).expect(403);
    // View only accounts get no Reports.
    await agents.viewer.get(`/api/reports/dispatch${period}`).set(headers).expect(403);
    // Periods are checked.
    await agents.it.get('/api/reports/it?from=2026-12-08&to=2026-01-01').set(headers).expect(400);
    await agents.it.get('/api/reports/it?from=2026-01-01&to=2026-02-01&compareFrom=2025-01-01').set(headers).expect(400);
    await agents.it.get('/api/reports/it?from=2019-01-01&to=2019-02-01').set(headers).expect(400);
  });

  it('refuses a rollback while leaving reasons are recorded', async () => {
    const riley = await addOne('Riley');
    const rileyVersion = (await profile(riley)).version;
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version: rileyVersion, leftAt: '2026-11-20', reason: 'Moved away.', leftDecision: 'THEM', leftCategory: 'MOVED' }).expect(201);
    const runner = db.createQueryRunner();
    const { LeavingReasons1793520000000: Migration } = await import('../src/database/migrations/1793520000000-LeavingReasons');
    await expect(new Migration().down(runner)).rejects.toThrow('Refusing to roll back');
    await runner.release();
  });
});
