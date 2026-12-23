import { randomBytes, randomUUID } from 'node:crypto';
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
import { DispatchModule } from '../src/modules/dispatch/dispatch.module';
import { OnboardingModule } from '../src/modules/onboarding/onboarding.module';
import { SafetyModule } from '../src/modules/safety/safety.module';
import { ItModule } from '../src/modules/it/it.module';
import { ListsModule } from '../src/modules/lists/lists.module';
import { DocumentsModule } from '../src/modules/documents/documents.module';
import { WorkspaceModule } from '../src/modules/workspace/workspace.module';
import { queueReportAlerts } from '../src/modules/updates/claim-intake';
import { NotificationsService } from '../src/modules/updates/notifications.service';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

// Section 51: the GM role. Fictional people only.
integration('The GM role (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>, gm: User, manager: User, gmAgent: Agent;
  const password = randomBytes(24).toString('base64url');

  beforeAll(async () => {
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)),
      AuthModule, OnboardingModule, DispatchModule, SafetyModule, ItModule, ListsModule, DocumentsModule, WorkspaceModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, staff_mfa, invitations, mcs, job_titles, dispatch_events, dispatch_members, teams, member_assignments, drivers CASCADE');
    const passwordHash = await hashPassword(password);
    gm = await db.getRepository(User).save({ firstName: 'Reese', lastName: 'Taylor', email: 'reese.taylor@example.test', role: Role.GENERAL_MANAGER, status: UserStatus.ACTIVE, passwordHash });
    manager = await db.getRepository(User).save({ firstName: 'Avery', lastName: 'Quinn', email: 'avery.quinn@example.test', role: Role.DISPATCHER_MANAGER, status: UserStatus.ACTIVE, passwordHash });
    gmAgent = request.agent(app.getHttpServer());
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE invitations, mcs, dispatch_events, drivers, users CASCADE'); await db.destroy(); } });

  const signIn = async () => {
    const login = await gmAgent.post('/api/auth/login').set(headers).send({ email: gm.email, password }).expect(200);
    // Two-step verification is required for a GM, as for an administrator.
    expect(login.body.mfa).toBeTruthy();
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, gm.id);
    const again = request.agent(app.getHttpServer());
    const second = await again.post('/api/auth/login').set(headers).send({ email: gm.email, password }).expect(200);
    if (second.body.mfa) expect((await completeMfa(again, headers, db, gm.id, secret)).status).toBe(200);
    gmAgent = again;
  };

  it('gets every department but staff accounts, Settings and Keeping records', async () => {
    await signIn();
    const me = (await gmAgent.get('/api/auth/me').set(headers).expect(200)).body;
    const keys = me.navigation.map((item: { key: string }) => item.key);
    for (const key of ['dashboard', 'applications', 'dispatchers', 'promotions', 'drivers', 'expiring', 'it', 'lists', 'telegram']) expect(keys).toContain(key);
    for (const key of ['users', 'settings', 'retention']) expect(keys).not.toContain(key);
    expect(me.landingPage).toBe('/dashboard');
    await gmAgent.get('/api/users').set(headers).expect(403);
    await gmAgent.get('/api/dispatch/members').set(headers).expect(200);
    await gmAgent.get('/api/lists/mcs').set(headers).expect(200);
  });

  it('sees every application, not only its own', async () => {
    await signIn();
    const managerAgent = request.agent(app.getHttpServer());
    await managerAgent.post('/api/auth/login').set(headers).send({ email: manager.email, password }).expect(200);
    await managerAgent.post('/api/onboarding/invitations').set(headers).send({}).expect(201);
    const mine = (await managerAgent.get('/api/onboarding/invitations').set(headers).expect(200)).body;
    const all = (await gmAgent.get('/api/onboarding/invitations').set(headers).expect(200)).body;
    const count = (body: unknown) => Array.isArray(body) ? body.length : (body as { items: unknown[] }).items.length;
    expect(count(all)).toBe(count(mine));
    expect(count(all)).toBe(1);
  });

  it('sees drug test results as the designated employer representative', async () => {
    await signIn();
    const [{ id }] = await db.query(`INSERT INTO drivers ("firstName","lastName",phone,"phoneKey","driverType","licenseType",status,"clearedAt") VALUES ('Dana','Okafor','+1 469 555 0190','4695550190','COMPANY','CDL_A','APPROVED',NULL) RETURNING id`);
    await db.query(`INSERT INTO driver_clearance_items ("driverId", key, status, result, "doneOn", "updatedAt") VALUES ($1, 'DRUG_TEST', 'COMPLETED', 'NEGATIVE', current_date, now())`, [id]);
    const driver = (await gmAgent.get(`/api/safety/drivers/${id}`).set(headers).expect(200)).body;
    const test = driver.clearance.items.find((item: { key: string }) => item.key === 'DRUG_TEST');
    expect(test).toMatchObject({ status: 'COMPLETED', result: 'NEGATIVE' });
    expect(test.hidden).toBeUndefined();
  });

  it('finds every driver the sidebar counts under Waiting for you, failed results included', async () => {
    await signIn();
    const [{ id }] = await db.query(`INSERT INTO drivers ("firstName","lastName",phone,"phoneKey","driverType","licenseType",status) VALUES ('Dana','Okafor','+1 469 555 0191','4695550191','COMPANY','CDL_A','APPROVED') RETURNING id`);
    await db.query(`INSERT INTO driver_clearance_items ("driverId", key, status, result, "updatedAt") VALUES ($1, 'DRUG_TEST', 'BLOCKED', 'NOT_NEGATIVE', now())`, [id]);
    const [{ id: lead }] = await db.query(`INSERT INTO drivers ("firstName","lastName",phone,"phoneKey","driverType",status) VALUES ('Kai','Lund','+1 469 555 0192','4695550192','COMPANY','LEAD') RETURNING id`);
    const items = (await gmAgent.get('/api/safety/drivers').set(headers).expect(200)).body.items as { id: string; waiting?: boolean }[];
    expect(items.filter(item => item.waiting).map(item => item.id)).toEqual([id]);
    expect(items.find(item => item.id === lead)!.waiting).toBe(false);
    expect((await gmAgent.get('/api/workspace/counts').set(headers).expect(200)).body.navigation.drivers).toBe(1);
    // Past the list's newest 1000, a waiting driver is still listed.
    await db.query(`INSERT INTO drivers ("firstName", "lastName", phone, "phoneKey", "driverType", status, "createdAt") SELECT 'Lead', 'No. ' || n, '+1 469 600 ' || lpad(n::text, 4, '0'),
      '469600' || lpad(n::text, 4, '0'), 'COMPANY', 'LEAD', now() + n * interval '1 second' FROM generate_series(1, 1000) n`);
    const many = (await gmAgent.get('/api/safety/drivers').set(headers).expect(200)).body.items as { id: string; waiting?: boolean }[];
    expect(many).toHaveLength(1001);
    expect(many.filter(item => item.waiting).map(item => item.id)).toEqual([id]);
  });

  it('adds a driver lead with the Safety lead it picks, and none when it picks nobody', async () => {
    await signIn();
    const safetyLead = await db.getRepository(User).save({ firstName: 'Jamie', lastName: 'Reyes', email: 'jamie.reyes@example.test', role: Role.SAFETY_LEAD, status: UserStatus.ACTIVE, passwordHash: null });
    // The GM isn't Safety staff, so it isn't offered as a Safety lead.
    const people = (await gmAgent.get('/api/safety/people').set(headers).expect(200)).body;
    expect(people.leads.map((row: { id: string }) => row.id)).toEqual([safetyLead.id]);
    const picked = (await gmAgent.post('/api/safety/drivers').set(headers).send({ firstName: 'Sam', lastName: 'Rivera', phone: '+1 469 555 0193', driverType: 'COMPANY', safetyLeadId: safetyLead.id }).expect(201)).body;
    expect((await gmAgent.get(`/api/safety/drivers/${picked.id}`).set(headers).expect(200)).body.safetyLead).toMatchObject({ id: safetyLead.id });
    const none = (await gmAgent.post('/api/safety/drivers').set(headers).send({ firstName: 'Ari', lastName: 'Cole', phone: '+1 469 555 0194', driverType: 'COMPANY' }).expect(201)).body;
    expect((await gmAgent.get(`/api/safety/drivers/${none.id}`).set(headers).expect(200)).body.safetyLead).toBeNull();
  });

  it('stands in for the claims manager in claims alerts only while there is none', async () => {
    const recipients = async () => {
      await db.query(`DELETE FROM notification_deliveries WHERE kind = 'CLAIM_REPORT'`);
      await queueReportAlerts(db, randomUUID(), false);
      return ((await db.query(`SELECT "recipientId" FROM notification_deliveries WHERE kind = 'CLAIM_REPORT'`)) as { recipientId: string }[]).map(row => row.recipientId);
    };
    expect(await recipients()).toEqual([gm.id]);
    await signIn();
    const listed = async () => (await gmAgent.get('/api/staff/telegram').set(headers).expect(200)).body.alerts as string[];
    expect(await listed()).toEqual(expect.arrayContaining(['CLAIM_REPORT', 'INSURANCE_EXPIRING']));
    const claims = await db.getRepository(User).save({ firstName: 'Dana', lastName: 'Claims', email: 'dana.claims@example.test', role: Role.INSURANCE_CLAIMS_MANAGER, status: UserStatus.ACTIVE, passwordHash: null });
    expect(await recipients()).toEqual([claims.id]);
    // Account security lists them for a GM only while there is no claims manager.
    expect(await listed()).not.toContain('CLAIM_REPORT');
    // When sent, an alert queued for the GM is checked by the same rule: with a claims manager now, it's not theirs any more.
    const notifications = app.get(NotificationsService, { strict: false }) as unknown as { send(delivery: object): Promise<true | string> };
    const delivery = { kind: 'CLAIM_REPORT', recipientId: gm.id, referenceId: randomUUID(), channel: 'TELEGRAM', applicationId: null };
    expect(await notifications.send(delivery)).toBe('NOT_RECIPIENT');
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [claims.id]);
    expect(await notifications.send(delivery)).toBe('NOT_CONNECTED');
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [claims.id]);
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [claims.id]);
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [gm.id]);
    expect(await recipients()).toEqual([]);
  });

  it('reads IT tasks and changes nothing there', async () => {
    await signIn();
    await gmAgent.get('/api/it/tasks').set(headers).expect(200);
    await gmAgent.get('/api/it/onboarding').set(headers).expect(200);
    const id = '00000000-0000-4000-8000-000000000000';
    await gmAgent.patch(`/api/it/onboarding/${id}/tasks/GOOGLE_WORKSPACE`).set(headers).send({ status: 'COMPLETED', version: 1 }).expect(403);
    await gmAgent.patch(`/api/it/removals/${id}/tasks/GOOGLE_WORKSPACE`).set(headers).send({ status: 'COMPLETED', version: 1 }).expect(403);
    await gmAgent.get(`/api/it/removals/${id}`).set(headers).expect(404);
    // The setup's profile photo is read like the checklist: allowed, so an unknown setup is 404, not 403.
    await gmAgent.get(`/api/it/onboarding/${id}/photo`).set(headers).expect(404);
    // The IT count shows in the GM's sidebar.
    expect((await gmAgent.get('/api/workspace/counts').set(headers).expect(200)).body.navigation.it).toBe(0);
  });
});
