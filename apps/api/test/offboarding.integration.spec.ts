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
import { LeavingSweeper } from '../src/modules/dispatch/leaving-sweeper';
import { DispatchService } from '../src/modules/dispatch/dispatch.service';
import { ItService } from '../src/modules/it/it.service';
import { retireAccounts } from '../src/modules/it/removal';
import { catchUpFollowUps } from '../src/modules/it/follow-ups';
import { overdueRemovals } from '../src/modules/updates/overdue';
import { SystemHealthModule } from '../src/modules/health/system-health';
import { recordRun } from '../src/modules/health/job-runs';
import { ReviewService } from '../src/modules/onboarding/review.service';
import { addDays, usDay } from '../src/modules/safety/screening-rules';
import { completeMfa, enrolForTest, ownCode } from './mfa-helpers';
import { attemptKey, lockKey } from '../src/modules/auth/attempts';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';
import { contract, expectStaleVersion } from './contracts';
import { flagOf } from '../src/modules/it/accounts-register';
import { RegisterSaysModule } from '../src/modules/register-says/register-says';
import { forgetUnnamedClosures, readCoverage } from '../src/modules/it/account-closures';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'admin' | 'manager' | 'other' | 'it';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('Dispatcher offboarding and manager hand-over (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, adminSecret = '';
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  /**
   * An approved dispatcher with their IT setup request (finished or not) and an open place in an MC: what approval and
   * IT setup leave behind. Returns the ids the tests need.
   */
  async function dispatcher(name: string, options: { setupDone?: boolean; status?: string; manager?: string } = {}) {
    const manager = options.manager ?? users.manager.id;
    const [inv] = await db.query(`INSERT INTO invitations ("managerId","tokenHash","mcName","teamLead","jobTitle","expiresAt","telegramRequired",email) VALUES ($1,$2,'Northwind Freight','Lee Lead','Dispatcher',now()+interval '7 days',false,$3) RETURNING id`,
      [manager, randomBytes(32).toString('hex'), `${name.toLowerCase()}@example.test`]);
    const fields = { firstName: 'Legal', lastName: name, preferredAmericanFirstName: name, preferredAmericanLastName: 'Fictional' };
    const [application] = await db.query(`INSERT INTO dispatcher_applications ("invitationId","assignedManagerId",status,fields,version,"applicantAccessUntil","submittedAt") VALUES ($1,$2,$3,$4,3,now()+interval '7 days',$5) RETURNING id`,
      [inv.id, manager, options.status ?? 'APPROVED', fields, ['INVITED', 'DRAFT'].includes(options.status ?? '') ? null : new Date()]);
    await db.query(`INSERT INTO application_submissions ("applicationId",version,fields) VALUES ($1,2,$2)`, [application.id, fields]);
    if ((options.status ?? 'APPROVED') !== 'APPROVED') return { invitationId: inv.id as string, applicationId: application.id as string, memberId: '', setupId: '' };
    const [review] = await db.query(`INSERT INTO application_reviews ("applicationId","reviewerId","decisionType","requestedFields","previousStatus","newStatus","applicationVersion",employment) VALUES ($1,$2,'APPROVE','[]','SUBMITTED','APPROVED',3,$3) RETURNING id`,
      [application.id, manager, { mcName: 'Northwind Freight', teamLead: 'Lee Lead', jobTitle: 'Dispatcher' }]);
    const done = options.setupDone ?? true;
    const [setup] = await db.query(`INSERT INTO it_onboarding_requests ("applicationId","approvalId","managerId",profile,"companyEmail","assignedRingCentralPhoneNumber","completedAt") VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [application.id, review.id, manager, { proposedDisplayName: `${name} Fictional`, personalEmail: `${name.toLowerCase()}@example.test`, mcName: 'Northwind Freight', teamLead: 'Lee Lead', jobTitle: 'Dispatcher', workPhoneNumber: null },
        done ? `${name.toLowerCase()}.work@example.test` : null, done ? '+1 202 555 0190' : null, done ? new Date() : null]);
    for (const key of ['GOOGLE_WORKSPACE', 'DISPATCH_GROUP', 'RINGCENTRAL', 'SMS', 'CALL_RECORDING', 'BUSINESS_SOFTWARE', 'EQUIPMENT'])
      await db.query(`INSERT INTO it_onboarding_tasks ("requestId",key,status) VALUES ($1,$2,$3)`, [setup.id, key, done ? 'COMPLETED' : 'PENDING']);
    const [member] = await db.query(`INSERT INTO dispatch_members ("applicationId","firstName","lastName",status,"joinedAt") VALUES ($1,$2,'Fictional',$3,now() - interval '30 days') RETURNING id`,
      [application.id, name, done ? 'ACTIVE' : 'ONBOARDING']);
    const [mc] = await db.query(`INSERT INTO mcs (name,"nameKey") VALUES ($1::varchar, lower($1::varchar)) ON CONFLICT DO NOTHING RETURNING id`, ['Northwind Freight']);
    const mcId = mc?.id ?? (await db.query(`SELECT id FROM mcs WHERE "nameKey" = 'northwind freight'`))[0].id;
    await db.query(`INSERT INTO member_assignments ("memberId","mcId","startedAt") VALUES ($1,$2,now() - interval '30 days')`, [member.id, mcId]);
    return { invitationId: inv.id as string, applicationId: application.id as string, memberId: member.id as string, setupId: setup.id as string };
  }
  const version = async (memberId: string) => (await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [memberId]))[0].version as number;
  const leave = async (memberId: string, body: Record<string, unknown> = {}, status = 201) => agents.manager.post(`/api/dispatch/members/${memberId}/leave`).set(headers)
    .send({ version: await version(memberId), leftAt: usDay('latest'), reason: 'Resigned for a job outside logistics.', ...body }).expect(status);
  const ahead = (days: number) => addDays(usDay('latest'), days);
  const act = async (memberId: string, path: string, body: Record<string, unknown>, status = 201) => agents.manager.post(`/api/dispatch/members/${memberId}/${path}`).set(headers).send({ version: await version(memberId), ...body }).expect(status);
  const alerts = async () => (await db.query(`SELECT kind FROM notification_deliveries ORDER BY "createdAt"`)).map((row: { kind: string }) => row.kind);
  /** A support assisting this dispatcher: someone who must be reassigned before they can leave. Returns the support's id. */
  const supportOf = async (dispatcherId: string) => {
    const [support] = await db.query(`INSERT INTO dispatch_members ("firstName","lastName",position,"joinedAt") VALUES ('Sky','Support','SUPPORT',now() - interval '3 days') RETURNING id`);
    await db.query(`INSERT INTO member_support_links ("supportId","dispatcherId","startedAt") VALUES ($1,$2,now() - interval '3 days')`, [support.id, dispatcherId]);
    return support.id as string;
  };
  const removalOf = async (memberId: string) => (await db.query(`SELECT *, "dueOn"::text AS "dueOn" FROM it_removal_requests WHERE "memberId" = $1 ORDER BY "cancelledAt" IS NULL DESC, "createdAt" DESC`, [memberId]))[0];

  beforeAll(async () => {
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, OnboardingModule, ItModule, RegisterSaysModule, DispatchModule, SystemHealthModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, invitations, mcs, job_titles, dispatch_events, dispatch_members, teams, member_assignments, notification_deliveries, it_removal_requests, it_overdue_runs CASCADE');
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['admin', Role.SYSTEM_ADMIN], ['manager', Role.DISPATCHER_MANAGER], ['other', Role.DISPATCHER_MANAGER], ['it', Role.IT_SPECIALIST]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: key, email: `offboarding.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      // The IT specialist is on Telegram, as normally; otherwise administrators would get IT's alerts too (the user's decision 2026-12-10).
      if (key === 'it') await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", "linkedAt") VALUES ($1, '7001', now())`, [users[key].id]);
      agents[key] = request.agent(app.getHttpServer());
      // Administrators always use two-step verification: enrolled first, then the code after the password.
      const secret = key === 'admin' ? adminSecret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id) : null;
      const signedIn = await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password });
      expect([key, signedIn.status, signedIn.body.message ?? null]).toEqual([key, 200, null]);
      if (secret) expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE invitations, mcs, dispatch_events, it_removal_requests, users CASCADE'); await db.destroy(); } });

  it('opens an IT removal checklist when a dispatcher with IT setup leaves, keeps why, and alerts IT', async () => {
    const taylor = await dispatcher('Taylor');
    await leave(taylor.memberId, { emailAfter: 'FORWARD' });
    const removal = await removalOf(taylor.memberId);
    expect(removal).toMatchObject({ setupRequestId: taylor.setupId, managerId: users.manager.id, emailAfter: 'FORWARD', forwardTo: users.manager.id, completedAt: null,
      profile: { displayName: 'Taylor Fictional', companyEmail: 'taylor.work@example.test', ringCentralNumber: '+1 202 555 0190', mcName: 'Northwind Freight', teamName: null } });
    expect((await db.query(`SELECT key, status FROM it_removal_tasks WHERE "requestId" = $1 ORDER BY key`, [removal.id])).map((row: { key: string }) => row.key))
      .toEqual(['BUSINESS_SOFTWARE', 'DISPATCH_GROUP', 'EQUIPMENT', 'GOOGLE_WORKSPACE', 'RINGCENTRAL', 'SHARED_PASSWORDS']);
    // Telegram alert for every IT specialist (skipped here: no bot), naming no one.
    expect(await db.query(`SELECT kind, "recipientId", "referenceId", status FROM notification_deliveries`)).toEqual([{ kind: 'IT_REMOVAL_WAITING', recipientId: users.it.id, referenceId: removal.id, status: 'SKIPPED' }]);
    const member = (await agents.manager.get(`/api/dispatch/members/${taylor.memberId}`).set(headers).expect(200)).body;
    expect(member).toMatchObject({ status: 'LEFT', leftReason: 'Resigned for a job outside logistics.', leftBy: 'Fictional manager', removal: { id: removal.id, done: 0, total: 6, emailAfter: 'FORWARD' } });
    // The leaving event holds no reason or email choice.
    expect((await db.query(`SELECT metadata FROM dispatch_events WHERE event = 'MEMBER_LEFT'`))[0].metadata).toEqual({ leadCleared: false, reasonGiven: true, itRemoval: true, signInOff: false });
  });

  it('cancels unfinished IT setup, skips forwarding without a mailbox, and opens nothing for someone without IT setup', async () => {
    const casey = await dispatcher('Casey', { setupDone: false });
    await leave(casey.memberId, { emailAfter: 'FORWARD' });
    expect((await removalOf(casey.memberId))).toMatchObject({ emailAfter: 'SUSPEND', forwardTo: null, profile: { companyEmail: null, setUpAt: null } });
    expect((await db.query(`SELECT "cancelledAt" IS NOT NULL AS cancelled FROM it_onboarding_requests WHERE id = $1`, [casey.setupId]))[0].cancelled).toBe(true);
    // The cancelled setup leaves IT's queue and can't be changed; the removal takes its place.
    const tasks = (await agents.it.get('/api/it/tasks').set(headers).expect(200)).body;
    expect(tasks.items.map((row: { kind: string; name: string }) => [row.kind, row.name])).toEqual([['REMOVAL', 'Casey Fictional']]);
    const setup = (await agents.it.get(`/api/it/onboarding/${casey.setupId}`).set(headers).expect(200)).body;
    await agents.it.patch(`/api/it/onboarding/${casey.setupId}/tasks/SMS`).set(headers).send({ version: setup.request.version, status: 'IN_PROGRESS' }).expect(409);
    // Someone who never had IT setup (a support, or a record with no application) gets no removal.
    const [support] = await db.query(`INSERT INTO dispatch_members ("firstName","lastName",position,"joinedAt") VALUES ('Sky','Support','SUPPORT',now() - interval '3 days') RETURNING id`);
    await leave(support.id);
    expect(await removalOf(support.id)).toBeUndefined();
  });

  it('turns a leaving team lead’s workspace sign-in off and ends their sessions', async () => {
    const lee = await dispatcher('Lee');
    const lead = await db.getRepository(User).save({ firstName: 'Lee', lastName: 'Lead', email: 'offboarding.lead@example.test', role: Role.TEAM_LEAD, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    await db.query(`UPDATE dispatch_members SET "accountUserId" = $1 WHERE id = $2`, [lead.id, lee.memberId]);
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/login').set(headers).send({ email: lead.email, password }).expect(200);
    await leave(lee.memberId);
    expect((await db.getRepository(User).findOneByOrFail({ id: lead.id })).status).toBe(UserStatus.INACTIVE);
    await agent.get('/api/auth/me').set(headers).expect(401);
    expect((await db.query(`SELECT type, metadata FROM staff_security_events WHERE "userId" = $1`, [lead.id]))).toEqual([{ type: 'USER_STATUS_CHANGED', metadata: { fields: ['status'], status: 'INACTIVE', sessionsRevoked: true, reason: 'member-left' } }]);
  });

  it('works through the removal: what IT did with the email and what it turned off in RingCentral, then a portal notice for the manager', async () => {
    const taylor = await dispatcher('Taylor');
    // The manager chooses Archive and forwarding (section 40); an older page's emailAfter alone still means suspend.
    await leave(taylor.memberId, { emailAfter: 'FORWARD', emailAction: 'ARCHIVE' });
    expect(await removalOf(taylor.memberId)).toMatchObject({ emailAfter: 'FORWARD', emailAction: 'ARCHIVE', emailDone: null, ringCentralOff: [] });
    const removal = await removalOf(taylor.memberId);
    let detail = (await agents.it.get(`/api/it/removals/${removal.id}`).set(headers).expect(200)).body;
    const task = (key: string, body: Record<string, unknown>) => agents.it.patch(`/api/it/removals/${removal.id}/tasks/${key}`).set(headers).send({ version: detail.request.version, ...body });
    await agents.manager.get(`/api/it/removals/${removal.id}`).set(headers).expect(403);
    await task('RINGCENTRAL', { status: 'COMPLETED' }).expect(400);
    await task('SHARED_PASSWORDS', { status: 'NOT_NEEDED' }).expect(400);
    await task('GOOGLE_WORKSPACE', { status: 'COMPLETED' }).expect(400);
    await task('GOOGLE_WORKSPACE', { status: 'IN_PROGRESS', ringCentralOff: ['SMS'] }).expect(400);
    await task('RINGCENTRAL', { status: 'IN_PROGRESS', emailDone: 'ARCHIVED' }).expect(400);
    await task('RINGCENTRAL', { status: 'IN_PROGRESS', ringCentralOff: ['FORWARDED'] }).expect(400);
    // The manager asked for forwarding, so IT can't record the email as deleted.
    expect((await task('GOOGLE_WORKSPACE', { status: 'IN_PROGRESS', emailDone: 'DELETED' }).expect(400)).body.message).toMatch(/can’t forward/);
    // Nor finish one saved Deleted earlier by a page that doesn't send it.
    await db.query(`UPDATE it_removal_requests SET "emailDone" = 'DELETED' WHERE id = $1`, [removal.id]);
    await task('GOOGLE_WORKSPACE', { status: 'COMPLETED' }).expect(400);
    await db.query(`UPDATE it_removal_requests SET "emailDone" = NULL WHERE id = $1`, [removal.id]);
    // Ticks saved part way are kept; completing needs all four. An older page's number outcome is accepted and not recorded.
    detail = (await task('RINGCENTRAL', { status: 'IN_PROGRESS', ringCentralOff: ['SMS', 'USER'], numberOutcome: 'KEPT' }).expect(200)).body;
    expect(detail.request).toMatchObject({ ringCentralOff: ['USER', 'SMS'], numberOutcome: null });
    await task('RINGCENTRAL', { status: 'COMPLETED' }).expect(400);
    await task('BUSINESS_SOFTWARE', { status: 'BLOCKED' }).expect(400);
    for (const [key, body] of [['RINGCENTRAL', { status: 'COMPLETED', ringCentralOff: ['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'] }], ['GOOGLE_WORKSPACE', { status: 'COMPLETED', emailDone: 'SUSPENDED' }], ['DISPATCH_GROUP', { status: 'COMPLETED' }],
      ['BUSINESS_SOFTWARE', { status: 'COMPLETED', notes: 'Load board and TMS access removed.' }], ['SHARED_PASSWORDS', { status: 'COMPLETED' }]] as const) detail = (await task(key, body).expect(200)).body;
    expect(detail.request).toMatchObject({ status: 'IN_PROGRESS', emailAction: 'ARCHIVE', emailDone: 'SUSPENDED', ringCentralOff: ['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'], numberOutcome: null, completedAt: null });
    await agents.it.patch(`/api/it/removals/${removal.id}/tasks/EQUIPMENT`).set(headers).send({ version: detail.request.version - 1, status: 'NOT_NEEDED' }).expect(409);
    detail = (await task('EQUIPMENT', { status: 'NOT_NEEDED' }).expect(200)).body;
    expect(detail.request.status).toBe('COMPLETED');
    await task('EQUIPMENT', { status: 'COMPLETED' }).expect(409);
    const notices = (await agents.manager.get('/api/notifications').set(headers).expect(200)).body;
    expect(notices.items.map((item: Record<string, unknown>) => [item.kind, item.memberId, item.applicationId, item.displayName])).toEqual([['IT_REMOVAL_COMPLETED', taylor.memberId, null, 'Taylor Fictional']]);
    expect((await agents.manager.get(`/api/dispatch/members/${taylor.memberId}`).set(headers).expect(200)).body.removal).toMatchObject({ done: 6, total: 6, emailAction: 'ARCHIVE', emailDone: 'SUSPENDED' });
    expect((await db.query(`SELECT metadata FROM it_removal_activity WHERE event = 'TASK_UPDATED' AND metadata->>'key' = 'BUSINESS_SOFTWARE'`))[0].metadata).toEqual({ key: 'BUSINESS_SOFTWARE', previousStatus: 'PENDING', newStatus: 'COMPLETED' });
    expect((await db.query(`SELECT metadata FROM it_removal_activity WHERE event = 'TASK_UPDATED' AND metadata->>'key' = 'GOOGLE_WORKSPACE' AND metadata->>'newStatus' = 'COMPLETED'`))[0].metadata).toEqual({ key: 'GOOGLE_WORKSPACE', previousStatus: 'PENDING', newStatus: 'COMPLETED', emailDone: 'SUSPENDED' });
    // An older page sends no choice: the email is suspended, as before.
    const older = await dispatcher('Older');
    await leave(older.memberId, { emailAfter: 'SUSPEND' });
    expect(await removalOf(older.memberId)).toMatchObject({ emailAfter: 'SUSPEND', emailAction: 'SUSPEND' });
    // An older removal page, during an API-first deploy, still completes RingCentral by saying what happened to the number.
    const olderRemoval = await removalOf(older.memberId);
    const olderDetail = (await agents.it.patch(`/api/it/removals/${olderRemoval.id}/tasks/RINGCENTRAL`).set(headers).send({ version: olderRemoval.version, status: 'COMPLETED', numberOutcome: 'KEPT' }).expect(200)).body;
    expect(olderDetail.request).toMatchObject({ numberOutcome: 'KEPT', ringCentralOff: [] });
    // Section 95: its notes can still change with nothing recorded, but it never shows only some turned off.
    const noted = (await agents.it.patch(`/api/it/removals/${olderRemoval.id}/tasks/RINGCENTRAL`).set(headers).send({ version: olderDetail.request.version, status: 'COMPLETED', notes: 'Checked.', ringCentralOff: [] }).expect(200)).body;
    expect([noted.request.ringCentralOff, noted.tasks.find((task: { key: string }) => task.key === 'RINGCENTRAL').notes]).toEqual([[], 'Checked.']);
    await agents.it.patch(`/api/it/removals/${olderRemoval.id}/tasks/RINGCENTRAL`).set(headers).send({ version: noted.request.version, status: 'COMPLETED', ringCentralOff: ['USER'] }).expect(400);
    await leave((await dispatcher('Wrong')).memberId, { emailAction: 'KEEP' }, 400);
    // A deleted account can't forward new email.
    await leave((await dispatcher('Deleted')).memberId, { emailAfter: 'FORWARD', emailAction: 'DELETE' }, 400);
  });

  it('lists setups and removals together, removals due first, with the counts for each view', async () => {
    await dispatcher('Alex', { setupDone: false });
    const taylor = await dispatcher('Taylor');
    await leave(taylor.memberId);
    const list = (await agents.it.get('/api/it/tasks?view=open').set(headers).expect(200)).body;
    expect(list.items.map((row: { kind: string; name: string; done: number; total: number }) => [row.kind, row.name, row.done, row.total])).toEqual([['REMOVAL', 'Taylor Fictional', 0, 6], ['SETUP', 'Alex Fictional', 0, 7]]);
    expect(list.stats).toMatchObject({ open: 2, setup: 1, removal: 1, finished: 1, removalsDue: 1, setupsWaiting: 1, blocked: 0 });
    expect((await agents.it.get('/api/it/tasks?view=finished').set(headers).expect(200)).body.items.map((row: { name: string }) => row.name)).toEqual(['Taylor Fictional']);
    expect((await agents.it.get('/api/it/tasks?view=removal&search=nobody').set(headers).expect(200)).body.total).toBe(0);
    await agents.it.get('/api/it/tasks?view=sideways').set(headers).expect(400);
    await agents.manager.get('/api/it/tasks').set(headers).expect(403);
  });

  it('counts only work IT can do now in the sidebar, as the Open view does, and lists open setups oldest-waiting first', async () => {
    // The user's decision 2026-12-09: a removal scheduled for a later day is in Scheduled, not Open, and not in the sidebar count.
    const older = await dispatcher('Older', { setupDone: false }), newer = await dispatcher('Newer', { setupDone: false });
    await db.query(`UPDATE it_onboarding_requests SET "createdAt" = now() - interval '9 days', "updatedAt" = now() WHERE id = $1`, [older.setupId]);
    await db.query(`UPDATE it_onboarding_requests SET "createdAt" = now() - interval '1 day', "updatedAt" = now() - interval '2 days' WHERE id = $1`, [newer.setupId]);
    const taylor = await dispatcher('Taylor');
    await leave(taylor.memberId, { leftAt: ahead(12) });
    const list = (await agents.it.get('/api/it/tasks?view=open').set(headers).expect(200)).body;
    expect(list.items.map((row: { name: string }) => row.name)).toEqual(['Older Fictional', 'Newer Fictional']);
    expect(list.stats).toMatchObject({ open: 2, scheduled: 1 });
    expect(await app.get(ItService).openCount(users.it)).toBe(2);
    // Due today (or asked to remove now): counted in both.
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $1`, [usDay('latest')]);
    expect((await agents.it.get('/api/it/tasks?view=open').set(headers).expect(200)).body.stats.open).toBe(3);
    expect(await app.get(ItService).openCount(users.it)).toBe(3);
  });

  it('reminds IT people each business morning while removals are past their day, and every GM once one is a full day overdue', async () => {
    const gm = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'GM', email: 'offboarding.gm@example.test', role: Role.GENERAL_MANAGER, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    const taylor = await dispatcher('Taylor');
    await leave(taylor.memberId);
    await db.query('DELETE FROM notification_deliveries');
    const dispatch = app.get(DispatchService), overdue = async () => db.query(`SELECT kind, "recipientId" FROM notification_deliveries WHERE kind IN ('IT_REMOVAL_OVERDUE','IT_OVERDUE_TO_GM') ORDER BY kind`);
    // Wednesday Dec 9, 2026, 9 AM Eastern; the removal was due Tuesday.
    const wednesday = new Date('2026-12-09T14:00:00Z'), thursday = new Date('2026-12-10T14:00:00Z'), saturday = new Date('2026-12-12T15:00:00Z');
    // Asked well before then: a removal is never due before the day IT was asked.
    await db.query(`UPDATE it_removal_requests SET "dueOn" = '2026-12-09', "createdAt" = '2026-12-01T15:00:00Z'`);
    // Due today isn't overdue: nothing is recorded, so a later run looks again.
    expect(await dispatch.sweepOverdue(wednesday)).toEqual({ queued: false });
    expect(await db.query('SELECT * FROM it_overdue_runs')).toEqual([]);
    await db.query(`UPDATE it_removal_requests SET "dueOn" = '2026-12-08'`);
    expect(await dispatch.sweepOverdue(new Date('2026-12-09T12:30:00Z'))).toEqual({ queued: false }); // 7:30 AM: not yet
    expect(await dispatch.sweepOverdue(wednesday)).toEqual({ queued: true });
    // One count for IT people (the IT specialist here, not the administrator), none for the GM yet; once a day.
    expect(await overdue()).toEqual([{ kind: 'IT_REMOVAL_OVERDUE', recipientId: users.it.id }]);
    expect(await dispatch.sweepOverdue(new Date('2026-12-09T20:00:00Z'))).toEqual({ queued: false });
    // Thursday it is a full day overdue: IT again, and the GM.
    expect(await dispatch.sweepOverdue(thursday)).toEqual({ queued: true });
    expect(await overdue()).toEqual([{ kind: 'IT_OVERDUE_TO_GM', recipientId: gm.id }, { kind: 'IT_REMOVAL_OVERDUE', recipientId: users.it.id }, { kind: 'IT_REMOVAL_OVERDUE', recipientId: users.it.id }]);
    expect(await db.query(`SELECT day::text, overdue, escalated FROM it_overdue_runs ORDER BY day`)).toEqual([{ day: '2026-12-09', overdue: 1, escalated: 0 }, { day: '2026-12-10', overdue: 1, escalated: 1 }]);
    // Weekends are quiet.
    expect(await dispatch.sweepOverdue(saturday)).toEqual({ queued: false });
    // With no IT specialist, the administrator is IT people.
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [users.it.id]);
    expect(await dispatch.sweepOverdue(new Date('2026-12-14T14:00:00Z'))).toEqual({ queued: true });
    expect((await overdue()).filter((row: { recipientId: string }) => row.recipientId === users.admin.id)).toEqual([{ kind: 'IT_REMOVAL_OVERDUE', recipientId: users.admin.id }]);
    // No longer open (cancelled here; finished counts the same): nothing more.
    await db.query(`UPDATE it_removal_requests SET "cancelledAt" = now()`);
    expect(await dispatch.sweepOverdue(new Date('2026-12-15T14:00:00Z'))).toEqual({ queued: false });
    await db.query('DELETE FROM it_overdue_runs');
  });

  it('gives every open IT task a due day, lists overdue work first and in Needs you (section 67)', async () => {
    const older = await dispatcher('Older', { setupDone: false }), newer = await dispatcher('Newer', { setupDone: false });
    // Approved ten days ago: due 3 business days later, so overdue now.
    await db.query(`UPDATE it_onboarding_requests SET "createdAt" = now() - interval '10 days' WHERE id = $1`, [older.setupId]);
    const overdue = (await agents.it.get('/api/it/tasks?view=overdue').set(headers).expect(200)).body;
    expect(overdue.items.map((row: { id: string; overdue: boolean }) => [row.id, row.overdue])).toEqual([[older.setupId, true]]);
    expect(overdue.items[0].overdueDays).toBeGreaterThan(0);
    expect(overdue.stats).toMatchObject({ overdue: 1 });
    // Due today has its own view, as its tile links to it.
    expect((await agents.it.get('/api/it/tasks?view=today').set(headers).expect(200)).body.items.every((row: { dueDay: string; overdue: boolean }) => !row.overdue)).toBe(true);
    const open = (await agents.it.get('/api/it/tasks?view=open').set(headers).expect(200)).body;
    expect(open.items.map((row: { id: string }) => row.id)).toEqual([older.setupId, newer.setupId]);
    expect(open.items[1]).toMatchObject({ overdue: false, dueDay: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    // Needs you: IT sees tasks only; an administrator also sees messages per outbox.
    const it = (await agents.it.get('/api/it/tasks/needs-you').set(headers).expect(200)).body;
    expect(it).toMatchObject({ tasks: [expect.objectContaining({ id: older.setupId, overdue: true })], messages: null });
    const admin = (await agents.admin.get('/api/it/tasks/needs-you').set(headers).expect(200)).body;
    expect(admin.messages.map((box: { outbox: string }) => box.outbox)).toEqual(['STAFF', 'APPLICANT', 'GROUPS', 'SAFETY', 'ANNOUNCEMENTS']);
    // Section 93: failed and stuck only, without the message to an account that is turned off.
    await db.query('DELETE FROM notification_deliveries');
    const [off] = await db.query(`INSERT INTO users ("firstName", "lastName", email, "passwordHash", role, status) VALUES ('Fictional', 'Off', 'off@example.test', 'x', 'IT_SPECIALIST', 'INACTIVE') RETURNING id`);
    await db.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode", "createdAt") VALUES ('IT_SETUP_WAITING', $1, $1, 'TELEGRAM', 'FAILED', 'INACTIVE', now()),
      ('IT_SETUP_WAITING', $2, $2, 'TELEGRAM', 'FAILED', 'FORBIDDEN', now()), ('IT_SETUP_WAITING', $2, $1, 'TELEGRAM', 'PENDING', NULL, now() - interval '2 hours')`, [off.id, users.it.id]);
    expect((await agents.admin.get('/api/it/tasks/needs-you').set(headers).expect(200)).body.messages[0]).toEqual({ outbox: 'STAFF', failed: 1, stuck: 0 });
    await db.query('DELETE FROM notification_deliveries'); await db.query('DELETE FROM users WHERE id = $1', [off.id]);
    await agents.manager.get('/api/it/tasks/needs-you').set(headers).expect(403);
  });

  it('never makes a new removal overdue: a last day recorded after it passed is due the day IT is asked', async () => {
    // Their last day was three days ago and the manager records it only now: IT has the removal today, due today.
    const taylor = await dispatcher('Taylor');
    await leave(taylor.memberId, { leftAt: ahead(-3) });
    const removal = await removalOf(taylor.memberId), today = usDay('latest');
    expect(removal.dueOn).toBe(ahead(-3));
    const row = (await agents.it.get('/api/it/tasks?view=open').set(headers).expect(200)).body.items.find((item: { id: string }) => item.id === removal.id);
    expect(row).toMatchObject({ dueDay: today, overdue: false, overdueDays: null });
    expect((await agents.it.get('/api/it/tasks?view=overdue').set(headers).expect(200)).body.items).toEqual([]);
    expect((await agents.it.get('/api/it/tasks?view=today').set(headers).expect(200)).body.items.map((item: { id: string }) => item.id)).toEqual([removal.id]);
    expect((await agents.it.get('/api/it/tasks/needs-you').set(headers).expect(200)).body.tasks).toEqual([expect.objectContaining({ id: removal.id, dueDay: today, overdue: false })]);
    expect((await agents.it.get(`/api/it/removals/${removal.id}`).set(headers).expect(200)).body.request).toMatchObject({ dueOn: ahead(-3), dueDay: today });
    expect(await overdueRemovals(db.manager, 0)).toEqual({ count: 0, oldest: null });
    // Left undone, it is overdue from tomorrow, counted from the day IT was asked.
    expect(await overdueRemovals(db.manager, 0, new Date(Date.now() + 86_400_000))).toEqual({ count: 1, oldest: today });
    // The dispatcher's page says the same day.
    expect((await agents.manager.get(`/api/dispatch/members/${taylor.memberId}`).set(headers).expect(200)).body.removal).toMatchObject({ dueOn: ahead(-3), dueDay: today });
    // One IT had on time and left past its day is overdue as before.
    await db.query(`UPDATE it_removal_requests SET "createdAt" = now() - interval '5 days' WHERE id = $1`, [removal.id]);
    expect((await agents.it.get('/api/it/tasks?view=open').set(headers).expect(200)).body.items.find((item: { id: string }) => item.id === removal.id)).toMatchObject({ dueDay: ahead(-3), overdue: true, overdueDays: 3 });
    // Reports › IT's "finished late" list: finished the day IT was asked is on time; asked before the last day and finished after it is late.
    const late = async () => (await agents.it.get('/api/it/tasks?view=all&kind=REMOVAL&late=1').set(headers).expect(200)).body.items.map((item: { id: string }) => item.id);
    await db.query(`UPDATE it_removal_requests SET "createdAt" = now(), "completedAt" = now(), profile = profile - 'ringCentralNumber' WHERE id = $1`, [removal.id]);
    expect(await late()).toEqual([]);
    await db.query(`UPDATE it_removal_requests SET "createdAt" = now() - interval '5 days' WHERE id = $1`, [removal.id]);
    expect(await late()).toEqual([removal.id]);
  });

  it('keeps the emergency administrator out of everyday work and alerts the other administrators when it signs in (section 67)', async () => {
    const spare = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'Spare', email: 'offboarding.spare@example.test', role: Role.SYSTEM_ADMIN, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    // Only another administrator marks it, never your own account, and only an active administrator.
    await agents.admin.patch(`/api/users/${users.admin.id}`).set(headers).send({ emergency: true }).expect(400);
    await agents.admin.patch(`/api/users/${users.manager.id}`).set(headers).send({ emergency: true }).expect(400);
    expect((await agents.admin.patch(`/api/users/${spare.id}`).set(headers).send({ emergency: true, code: await ownCode(db, users.admin.id, adminSecret) }).expect(200)).body).toMatchObject({ emergency: true });
    expect(await db.query(`SELECT type, metadata FROM staff_security_events WHERE "userId" = $1 AND type = 'USER_EMERGENCY_CHANGED'`, [spare.id])).toEqual([{ type: 'USER_EMERGENCY_CHANGED', metadata: { fields: ['emergency'], emergency: true } }]);
    // Never made responsible for an application.
    const casey = await dispatcher('Casey', { status: 'SUBMITTED' });
    expect((await agents.admin.post(`/api/onboarding/applications/${casey.applicationId}/manager`).set(headers).send({ managerId: spare.id }).expect(400)).body.message).toMatch(/emergency administrator/);
    // No IT alerts as an administrator while there is no IT specialist: the other administrator gets them.
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [users.it.id]);
    const { itPeople } = await import('../src/modules/updates/groups');
    expect((await itPeople(db.manager)).map(person => person.id)).toEqual([users.admin.id]);
    // Its sign-in alerts the other administrator (no Telegram here, so recorded as skipped).
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, spare.id);
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/login').set(headers).send({ email: spare.email, password }).expect(200);
    expect((await completeMfa(agent, headers, db, spare.id, secret)).status).toBe(200);
    expect(await db.query(`SELECT "recipientId", "referenceId" FROM notification_deliveries WHERE kind = 'EMERGENCY_SIGN_IN'`)).toEqual([{ recipientId: users.admin.id, referenceId: spare.id }]);
    // The security history keeps every emergency sign-in, whatever happens to the alert.
    expect(await db.query(`SELECT "actorId" FROM staff_security_events WHERE "userId" = $1 AND type = 'EMERGENCY_SIGN_IN'`, [spare.id])).toEqual([{ actorId: spare.id }]);
    // It reads anything but never takes on work: an invitation would make it responsible.
    await agent.get('/api/it/tasks').set(headers).expect(200);
    expect((await agent.post('/api/onboarding/invitations').set(headers).send({}).expect(403)).body.message).toMatch(/emergency administrator/);
    // Section 90 slice 2: a refused MC key has one row in Needs you, whoever looks: Replace the Google key, or the job for the
    // emergency administrator, who can't open the connection.
    const [mc] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Fictional Refused Key', 'fictional refused key') RETURNING id`);
    await db.query(`INSERT INTO google_connections (domain, "mcId", "serviceAccount", "keyCiphertext", "checksOn", "testPassedAt", "updatedAt", "keyRefusedAt") VALUES ('refused.example.test', $1, 'reader@example.test', 'sealed', true, now() - interval '9 days', now() - interval '9 days', now() - interval '3 days')`, [mc.id]);
    const rows = async (who: typeof agent) => { const keys = (await who.get('/api/it/tasks/needs-you').set(headers).expect(200)).body.googleKeys, jobs = (await who.get('/api/system-health/needs-you').set(headers).expect(200)).body.jobs;
      return [keys.map((key: { mcName: string }) => key.mcName), jobs.filter((job: { mcName?: string }) => job.mcName).map((job: { mcName: string }) => job.mcName)]; };
    expect([await rows(agents.admin), await rows(agent)]).toEqual([[['Fictional Refused Key'], []], [[], ['Fictional Refused Key']]]);
    await db.query('DELETE FROM google_connections WHERE "mcId" = $1', [mc.id]); await db.query('DELETE FROM mcs WHERE id = $1', [mc.id]);
    // Reads sent as POSTs still pass (here a lookup of who owns an email), and its alert list leaves out work it never gets.
    expect((await agent.post('/api/dispatch/existing/account-owners').set(headers).send({})).status).not.toBe(403);
    expect((await agent.get('/api/staff/telegram').set(headers).expect(200)).body.alerts).toEqual(expect.not.arrayContaining(['REVIEW_WAITING', 'LB_SEAT_ASKED', 'EMERGENCY_SIGN_IN']));
    // It may manage staff accounts, but never leave no everyday administrator.
    await agent.patch(`/api/users/${users.admin.id}`).set(headers).send({ emergency: true }).expect(409);
    // Nor turn off or demote the last everyday administrator: the emergency account doesn't count as one.
    expect((await agent.patch(`/api/users/${users.admin.id}`).set(headers).send({ status: 'INACTIVE' }).expect(400)).body.message).toMatch(/everyday administrator/);
    // Unmarked when it stops being an administrator.
    await agents.admin.patch(`/api/users/${spare.id}`).set(headers).send({ role: Role.DISPATCHER_MANAGER, code: await ownCode(db, users.admin.id, adminSecret) }).expect(200);
    expect((await db.getRepository(User).findOneByOrFail({ id: spare.id })).emergency).toBe(false);
    await db.query('DELETE FROM notification_deliveries'); await db.query(`DELETE FROM staff_security_events WHERE type IN ('USER_EMERGENCY_CHANGED','EMERGENCY_SIGN_IN')`);
  });

  it('takes IT targets from Settings and a recorded first day (section 67 part 2)', async () => {
    try { await targetsAndFirstDay(); } finally { await db.query(`UPDATE it_targets SET "setupDays" = 3, version = 1, "updatedBy" = NULL, "updatedAt" = NULL; UPDATE it_onboarding_requests SET "firstDay" = NULL`); }
  });
  async function targetsAndFirstDay() {
    const one = await dispatcher('Targeted', { setupDone: false });
    const before = (await agents.it.get('/api/it/tasks?view=open').set(headers).expect(200)).body.items.find((row: { id: string }) => row.id === one.setupId).dueDay;
    const targets = (await agents.admin.get('/api/settings/it-targets').set(headers).expect(200)).body;
    expect(targets).toMatchObject({ setupDays: 3, accountDays: 3, signInDays: 1, seatDays: 2, version: 1 });
    await agents.it.patch('/api/settings/it-targets').set(headers).send({ ...targets, setupDays: 10 }).expect(403);
    await agents.admin.patch('/api/settings/it-targets').set(headers).send({ version: 1, setupDays: 16, accountDays: 3, signInDays: 1, seatDays: 2 }).expect(400);
    await agents.admin.patch('/api/settings/it-targets').set(headers).send({ version: 1, setupDays: 10, accountDays: 3, signInDays: 1, seatDays: 2 }).expect(200);
    await expectStaleVersion(() => agents.admin.patch('/api/settings/it-targets').set(headers).send({ version: 1, setupDays: 9, accountDays: 3, signInDays: 1, seatDays: 2 }), () => db.query('SELECT * FROM it_targets'));
    const later = (await agents.it.get('/api/it/tasks?view=open').set(headers).expect(200)).body.items.find((row: { id: string }) => row.id === one.setupId).dueDay;
    expect(later > before).toBe(true);
    // A first day recorded at approval: due the day before it.
    const firstDay = addDays(usDay('latest'), 20);
    await db.query(`UPDATE it_onboarding_requests SET "firstDay" = $2 WHERE id = $1`, [one.setupId, firstDay]);
    expect((await agents.it.get('/api/it/tasks?view=open').set(headers).expect(200)).body.items.find((row: { id: string }) => row.id === one.setupId)).toMatchObject({ dueDay: addDays(firstDay, -1) });
    const cover = (await agents.admin.get('/api/settings/it-cover').set(headers).expect(200)).body;
    expect(cover.itPeople.map((person: { id: string }) => person.id)).toEqual([users.it.id]);
    expect(cover).toMatchObject({ itSpecialists: 1, itConnected: 1 });
    // Once no IT specialist is on Telegram, administrators get IT's alerts beside them (the user's decision 2026-12-10).
    await db.query(`DELETE FROM staff_telegram_links WHERE "userId" = $1`, [users.it.id]);
    const unreachable = (await agents.admin.get('/api/settings/it-cover').set(headers).expect(200)).body;
    expect(unreachable.itPeople.map((person: { id: string }) => person.id).sort()).toEqual([users.admin.id, users.it.id].sort());
    expect(unreachable).toMatchObject({ itConnected: 0 });
    await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", "linkedAt") VALUES ($1, '7001', now())`, [users.it.id]);
    await agents.it.get('/api/settings/it-cover').set(headers).expect(403);
    // With the settings row missing, the defaults show (version 0) and saving makes the row.
    await db.query('DELETE FROM it_targets');
    expect((await agents.admin.get('/api/settings/it-targets').set(headers).expect(200)).body).toMatchObject({ setupDays: 3, version: 0 });
    await agents.admin.patch('/api/settings/it-targets').set(headers).send({ version: 0, setupDays: 3, accountDays: 3, signInDays: 1, seatDays: 2 }).expect(200);
  }

  it('shows undelivered messages and job runs to administrators, and puts a staff alert back in its outbox once (section 67 part 2)', async () => {
    const [failed] = await db.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode", attempts) VALUES ('IT_SETUP_WAITING', $1, gen_random_uuid(), 'TELEGRAM', 'FAILED', 'MAX_ATTEMPTS', 5) RETURNING id`, [users.it.id]);
    const [old] = await db.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode", attempts, "createdAt") VALUES ('IT_SETUP_WAITING', $1, gen_random_uuid(), 'TELEGRAM', 'FAILED', 'MAX_ATTEMPTS', 5, now() - interval '8 days') RETURNING id`, [users.it.id]);
    // Stuck for 20 minutes, and older than the failed one: stuck messages come first all the same (section 90).
    const [stuck] = await db.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, attempts, "createdAt", "claimedAt") VALUES ('IT_SETUP_WAITING', $1, gen_random_uuid(), 'TELEGRAM', 'SENDING', 1, now() - interval '1 day', now() - interval '20 minutes') RETURNING id`, [users.it.id]);
    // Section 93 slice 4: an alert whose every copy was skipped, as the page's own answer sends it.
    const [lost] = await db.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode") VALUES ('IT_SETUP_WAITING', $1, gen_random_uuid(), 'TELEGRAM', 'SKIPPED', 'DISABLED') RETURNING id, "createdAt"`, [users.it.id]);
    await recordRun(db, 'LEAVING'); await recordRun(db, 'RETENTION', { code: '57014' });
    const health = (await agents.admin.get('/api/system-health').set(headers).expect(200)).body;
    expect(health.messages.find((row: { id: string }) => row.id === failed.id)).toMatchObject({ outbox: 'STAFF', to: 'IT_SPECIALIST', failureCode: 'MAX_ATTEMPTS', canRetry: true });
    expect(health.messages[0]).toMatchObject({ id: stuck.id, status: 'SENDING' });
    expect(health.messages.find((row: { id: string }) => row.id === old.id)).toMatchObject({ canRetry: false });
    expect(health.jobs.find((job: { job: string }) => job.job === 'RETENTION')).toMatchObject({ failureCode: '57014', lastOkAt: null });
    expect(health.jobs.find((job: { job: string }) => job.job === 'LEAVING').lastOkAt).toEqual(expect.any(String));
    expect(health.database.migration).toBe(newestMigration(db));
    expect(health.reachedNobody).toContainEqual({ kind: 'IT_SETUP_WAITING', to: ['IT_SPECIALIST'], reasons: ['NO_BOT'], count: expect.any(Number), latest: lost.createdAt.toISOString() });
    expect(JSON.stringify(health)).not.toMatch(/@example\.test/);
    await agents.it.get('/api/system-health').set(headers).expect(403);
    // Section 90 slice 2: the home page's own small read, administrators only.
    expect((await agents.admin.get('/api/system-health/needs-you').set(headers).expect(200)).body).toEqual({ jobs: expect.any(Array), waiting: expect.any(Array) });
    for (const agent of [agents.it, agents.manager]) await agent.get('/api/system-health/needs-you').set(headers).expect(403);
    await agents.admin.post('/api/system-health/retry').set(headers).send({ outbox: 'STAFF', id: old.id }).expect(409);
    await agents.admin.post('/api/system-health/retry').set(headers).send({ outbox: 'GROUPS', id: failed.id }).expect(400);
    // Telegram isn't set up in this test, so it can't be sent (the notifications tests send one).
    expect((await agents.admin.post('/api/system-health/retry').set(headers).send({ outbox: 'STAFF', id: failed.id }).expect(409)).body.message).toMatch(/Telegram bot isn’t set up/);
    expect(await db.query(`SELECT status, "retriedAt" FROM notification_deliveries WHERE id = $1`, [failed.id])).toEqual([{ status: 'FAILED', retriedAt: null }]);
    await db.query(`DELETE FROM notification_deliveries WHERE id = ANY($1)`, [[failed.id, old.id, stuck.id, lost.id]]); await db.query('DELETE FROM job_runs');
  });

  it('lists company accounts with their holders for IT, flags one left open and records a company mailbox (section 67 part 2)', async () => {
    const gone = await dispatcher('Gone');
    await db.query(`UPDATE it_onboarding_requests SET "companyEmail" = 'gone.desk@example.test' WHERE id = $1`, [gone.setupId]);
    await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [gone.memberId]);
    const register = (await agents.it.get('/api/accounts-register').set(headers).expect(200)).body;
    const row = register.accounts.find((account: { value: string }) => account.value === 'gone.desk@example.test');
    expect(row).toMatchObject({ kind: 'EMAIL', state: 'LEFT_OPEN', holders: [expect.objectContaining({ memberId: gone.memberId, status: 'LEFT', sources: ['IT'] })] });
    await agents.manager.get('/api/accounts-register').set(headers).expect(403);
    await agents.manager.get('/api/accounts-register/needs-you').set(headers).expect(403); expect((await agents.it.get('/api/accounts-register/needs-you').set(headers).expect(200)).body).toEqual({ google: expect.any(Number), ringcentral: expect.any(Number), byHand: expect.any(Number), leaving: { google: 0, ringcentral: 0 } });
    await agents.manager.get('/api/accounts-register/says').set(headers).expect(403); expect((await agents.it.get('/api/accounts-register/says').set(headers).expect(200)).body.says.lists).toBeInstanceOf(Array);
    // Section 99: whose accounts go unseen when checks go off is Settings' own question, so administrators only.
    const turning = '/api/accounts-register/turning-off/google/main'; await agents.it.get(`${turning}/checks`).set(headers).expect(403); await agents.manager.get(`${turning}/checks`).set(headers).expect(403);
    expect((await agents.admin.get(`${turning}/checks`).set(headers).expect(200)).body.counts).toMatchObject({ stillOn: 0 }); await agents.admin.get(`${turning}/remove`).set(headers).expect(404);
    // Names link to the dispatcher's page only for those it opens for: IT specialists are refused there, so the page shows plain names.
    expect(register.canOpenMember).toBe(false); await agents.it.get(`/api/dispatch/members/${gone.memberId}`).set(headers).expect(403); await agents.it.get('/api/access/dispatchers').set(headers).expect(403);
    expect((await agents.admin.get('/api/accounts-register').set(headers).expect(200)).body.canOpenMember).toBe(true); await agents.admin.get('/api/access/dispatchers').set(headers).expect(200);
    const { body: box } = await agents.it.post('/api/accounts-register/mailboxes').set(headers).send({ kind: 'EMAIL', value: ' Gone.Desk@example.test ', note: 'Dispatch desk' }).expect(201);
    expect((await agents.it.post('/api/accounts-register/mailboxes').set(headers).send({ kind: 'EMAIL', value: 'gone.desk@example.test' }).expect(201)).body).toEqual({ id: box.id, already: true });
    // A note given the second time is kept; none keeps the first.
    await agents.it.post('/api/accounts-register/mailboxes').set(headers).send({ kind: 'EMAIL', value: 'gone.desk@example.test', note: 'Shared dispatch desk' }).expect(201);
    expect(await db.query(`SELECT note FROM company_mailboxes WHERE id = $1`, [box.id])).toEqual([{ note: 'Shared dispatch desk' }]);
    expect((await agents.it.get('/api/accounts-register').set(headers).expect(200)).body.accounts.find((account: { value: string }) => account.value === 'gone.desk@example.test'))
      .toMatchObject({ state: 'MAILBOX', mailbox: { id: box.id, note: 'Shared dispatch desk' } });
    await agents.it.post(`/api/accounts-register/mailboxes/${box.id}/remove`).set(headers).send({}).expect(200);
    await agents.it.post(`/api/accounts-register/mailboxes/${box.id}/remove`).set(headers).send({}).expect(404);
    // Its history: who and when, an email or a number, never the address.
    expect(await db.query(`SELECT event, "actorId", metadata FROM list_events WHERE list = 'COMPANY_MAILBOX' AND "itemId" = $1 ORDER BY "createdAt"`, [box.id]))
      .toEqual([{ event: 'CREATED', actorId: users.it.id, metadata: { kind: 'EMAIL' } }, { event: 'REMOVED', actorId: users.it.id, metadata: { kind: 'EMAIL' } }]);
    // The number of seats: one per real DAT account, from the invoice.
    const [board] = await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey", "companyName") VALUES ('DAT', 'Register test', 'register test', 'Fictional Co') RETURNING id`);
    await agents.it.post('/api/accounts-register/paid-seats').set(headers).send({ accountId: board.id, version: 1, paidSeats: 4 }).expect(200);
    // Version-checked like Lists, and written to the account's history (section 86: the number before and after).
    await agents.it.post('/api/accounts-register/paid-seats').set(headers).send({ accountId: board.id, version: 1, paidSeats: 5 }).expect(409);
    expect(await db.query(`SELECT event, metadata FROM list_events WHERE "itemId" = $1`, [board.id])).toEqual([{ event: 'UPDATED', metadata: { fields: ['paidSeats'], from: null, to: 4 } }]);
    expect((await agents.it.get('/api/accounts-register').set(headers).expect(200)).body.boards.find((row: { id: string }) => row.id === board.id)).toMatchObject({ paidSeats: 4, used: 0 });
    await agents.it.post('/api/accounts-register/paid-seats').set(headers).send({ accountId: board.id, version: 2, paidSeats: -1 }).expect(400);
    await db.query(`DELETE FROM list_events WHERE "itemId" = $1`, [board.id]); await db.query(`DELETE FROM load_board_accounts WHERE id = $1`, [board.id]);
    await db.query(`UPDATE dispatch_members SET status = 'ACTIVE', "leftAt" = NULL WHERE id = $1`, [gone.memberId]);
  });

  describe('the Accounts register’s states (docs/reviews/accounts-register-2026-12-21.md)', () => {
    type Listed = { value: string; state: string; mailbox: { note: string | null } | null; holders: { memberId: string; status: string; sources: string[]; closed: boolean }[]; users: unknown[] };
    const register = async () => (await agents.it.get('/api/accounts-register').set(headers).expect(200)).body as { accounts: Listed[]; counts: { leftOpen: number; noOwner: number } };
    const state = async (value: string) => (await register()).accounts.find(account => account.value === value)?.state;
    const mailbox = (value: string, kind = 'EMAIL') => agents.it.post('/api/accounts-register/mailboxes').set(headers).send({ kind, value, note: 'Desk' }).expect(201);
    const record = (memberId: string, values: { email?: string; number?: string }) => db.query(`INSERT INTO existing_member_records ("memberId","companyEmail","ringCentralNumber","addedBy") VALUES ($1,$2,$3,$4)`, [memberId, values.email ?? null, values.number ?? null, users.manager.id]);
    const finish = async (memberId: string) => {
      const removal = await removalOf(memberId);
      await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key <> 'EQUIPMENT'`, [removal.id]);
      await db.query(`UPDATE it_removal_requests SET "emailDone" = 'ARCHIVED', "ringCentralOff" = '{USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING}' WHERE id = $1`, [removal.id]);
      expect((await agents.it.patch(`/api/it/removals/${removal.id}/tasks/EQUIPMENT`).set(headers).send({ version: removal.version, status: 'NOT_NEEDED' }).expect(200)).body.request.completedAt).not.toBeNull();
    };
    beforeEach(() => db.query('DELETE FROM company_mailboxes'));
    afterAll(() => db.query('DELETE FROM company_mailboxes'));

    it('closes only what the finished removal listed, accounts at other companies included', async () => {
      const taylor = await dispatcher('Taylor');
      // Their manager's record holds a different email, and an earlier setup an older number: neither is on the removal.
      await record(taylor.memberId, { email: 'taylor.other@example.test' });
      await db.query(`INSERT INTO it_onboarding_requests ("memberId",purpose,"managerId","requestedBy",profile,"assignedRingCentralPhoneNumber","completedAt","createdAt") VALUES ($1,'SUPPORT',$2,$2,'{}','+1 202 555 0181',now()-interval '40 days',now()-interval '41 days')`, [taylor.memberId, users.manager.id]);
      await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","companyEmail","ringCentralNumber",status,"createdBy") VALUES ($1,'Lakeside','taylor@lakeside.example.test','+1 202 555 0122','ACTIVE',$2)`, [taylor.memberId, users.admin.id]);
      expect(await state('taylor.work@example.test')).toBe('IN_USE');
      await leave(taylor.memberId);
      const all = ['taylor.work@example.test', '+1 202 555 0190', 'taylor@lakeside.example.test', '+1 202 555 0122', 'taylor.other@example.test', '+1 202 555 0181'];
      expect(await Promise.all(all.map(state))).toEqual(all.map(() => 'LEFT_OPEN'));
      await finish(taylor.memberId);
      expect(await Promise.all(all.map(state))).toEqual(['CLOSED', 'CLOSED', 'CLOSED', 'CLOSED', 'LEFT_OPEN', 'LEFT_OPEN']);
      expect((await register()).counts.leftOpen).toBe(2);
      // Undone, the finished removal closes nothing any more.
      await db.query(`UPDATE it_removal_requests SET "cancelledAt" = now(), "reversedAt" = now() WHERE "memberId" = $1`, [taylor.memberId]);
      expect(await state('taylor.work@example.test')).toBe('LEFT_OPEN');
    });

    it('keeps what IT recorded for someone who leaves before their setup finishes, until the removal is done', async () => {
      const casey = await dispatcher('Casey', { setupDone: false });
      await db.query(`UPDATE it_onboarding_requests SET "companyEmail" = 'casey.new@example.test', "assignedRingCentralPhoneNumber" = '(202) 555-0111' WHERE id = $1`, [casey.setupId]);
      // Cancelled and on no removal (here, asked for by mistake): never listed.
      await db.query(`INSERT INTO it_onboarding_requests ("memberId",purpose,"managerId","requestedBy",profile,"companyEmail","cancelledAt") VALUES ($1,'SUPPORT',$2,$2,'{}','casey.never@example.test',now())`, [casey.memberId, users.manager.id]);
      expect(await state('casey.never@example.test')).toBeUndefined();
      await leave(casey.memberId);
      expect(await state('casey.never@example.test')).toBeUndefined();
      expect([await state('casey.new@example.test'), await state('(202) 555-0111')]).toEqual(['LEFT_OPEN', 'LEFT_OPEN']);
      await finish(casey.memberId);
      expect([await state('casey.new@example.test'), await state('(202) 555-0111')]).toEqual(['CLOSED', 'CLOSED']);
    });

    it('puts people before a company mailbox, except a leaver’s account IT answered after they left, and lists every mailbox', async () => {
      // No record names it: listed all the same, so it can be removed.
      const { body: box } = await mailbox('desk@example.test'); await mailbox('+1 202 555 0100', 'NUMBER');
      expect((await register()).accounts.filter(account => account.state === 'MAILBOX').map(account => [account.value, account.holders.length, account.mailbox?.note]).sort()).toEqual([['2025550100', 0, 'Desk'], ['desk@example.test', 0, 'Desk']]);
      await agents.it.post(`/api/accounts-register/mailboxes/${box.id}/remove`).set(headers).send({}).expect(200);
      expect(await state('desk@example.test')).toBeUndefined();
      // Recorded before someone held it: in use while they work here, and still open once they leave.
      const lee = await dispatcher('Lee');
      await mailbox('lee.work@example.test'); await mailbox('lee.other@example.test');
      expect((await register()).accounts.find(account => account.value === 'lee.work@example.test')).toMatchObject({ state: 'IN_USE', mailbox: { note: 'Desk' } });
      await leave(lee.memberId);
      expect(await state('lee.work@example.test')).toBe('LEFT_OPEN');
      // Their open removal lists these two: they are finished there, never hidden as a mailbox or line (section 87).
      for (const [kind, value] of [['EMAIL', 'Lee.Work@example.test'], ['NUMBER', '(202) 555-0190']]) expect((await agents.it.post('/api/accounts-register/mailboxes').set(headers).send({ kind, value }).expect(409)).body.message).toBe(`This ${kind === 'NUMBER' ? 'number' : 'email'} is on an open removal. Finish it in IT tasks.`);
      expect([await state('lee.work@example.test'), await state('+1 202 555 0190')]).toEqual(['LEFT_OPEN', 'LEFT_OPEN']);
      // An email and a number it doesn't list, the number recorded as a company line after they left: IT's answer stands.
      await record(lee.memberId, { email: 'lee.other@example.test', number: '+1 202 555 0191' });
      expect([await state('lee.other@example.test'), await state('+1 202 555 0191')]).toEqual(['LEFT_OPEN', 'LEFT_OPEN']);
      await mailbox('+1 202 555 0191', 'NUMBER');
      expect(await state('+1 202 555 0191')).toBe('MAILBOX');
      // Recorded again after they left, the email is answered too, and keeps its note.
      await agents.it.post('/api/accounts-register/mailboxes').set(headers).send({ kind: 'EMAIL', value: 'lee.other@example.test' }).expect(201);
      expect((await register()).accounts.find(account => account.value === 'lee.other@example.test')).toMatchObject({ state: 'MAILBOX', mailbox: { note: 'Desk' } });
      await finish(lee.memberId);
      expect(await state('lee.other@example.test')).toBe('MAILBOX');
      // On the removal, and a company mailbox since before they left: it stays one.
      expect(await state('lee.work@example.test')).toBe('MAILBOX');
    });

    it('keeps an account handed over open when the person it went to leaves, until their removal is done', async () => {
      const ana = await dispatcher('Ana'), ben = await dispatcher('Ben');
      await db.query(`UPDATE it_onboarding_requests SET "assignedRingCentralPhoneNumber" = '+1 202 555 0144' WHERE id = $1`, [ana.setupId]);
      await db.query(`INSERT INTO member_shared_accounts ("memberId","ownerMemberId",kind,value,"createdBy") VALUES ($1,$2,'RINGCENTRAL','+1 202 555 0144',$3)`, [ben.memberId, ana.memberId, users.manager.id]);
      await leave(ana.memberId, { handOverTo: ben.memberId }); await finish(ana.memberId);
      expect(await state('+1 202 555 0144')).toBe('IN_USE');
      await leave(ben.memberId);
      const open = (await register()).accounts.find(account => account.value === '+1 202 555 0144')!;
      expect([open.state, open.holders.filter(holder => !holder.closed).map(holder => holder.memberId)]).toEqual(['LEFT_OPEN', [ben.memberId]]);
      await finish(ben.memberId);
      expect(await state('+1 202 555 0144')).toBe('CLOSED');
      // Ben came back (his removal reversed) and left again: what IT closed the first time isn't flagged as his again.
      await db.query(`UPDATE it_removal_requests SET "cancelledAt" = now(), "reversedAt" = now() WHERE "memberId" = $1`, [ben.memberId]);
      await db.query(`INSERT INTO member_returns ("memberId", kind, "leftAt", "previousJoinedAt", "firstDay", "actorId") SELECT id, 'REHIRE', "leftAt", "joinedAt", current_date + 1, $2 FROM dispatch_members WHERE id = $1`, [ben.memberId, users.manager.id]);
      expect(await state('+1 202 555 0144')).toBe('CLOSED');
    });

    it('says why each row is flagged and which open removal to go to, for its page (section 87)', async () => {
      type Row = Listed & { reason: string | null; removalId: string | null; canRecordMailbox: boolean; holders: { leftOn: string | null }[] };
      const rows = async (agent = agents.it) => (await agent.get('/api/accounts-register').set(headers).expect(200)).body as { accounts: Row[]; seats: { memberId: string; removalId: string | null }[]; canChange: boolean; canOpenMember: boolean };
      const why = async (...values: string[]) => { const { accounts } = await rows(); return values.map(value => { const row = accounts.find(account => account.value === value)!; return [row.reason, row.removalId]; }); };
      const offered = async (...values: string[]) => { const { accounts } = await rows(); return values.map(value => accounts.find(account => account.value === value)!.canRecordMailbox); };
      const max = await dispatcher('Max'), uma = await dispatcher('Uma'), ivy = await dispatcher('Ivy');
      const [board] = await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey", "companyName") VALUES ('DAT', 'Reasons test', 'reasons test', 'Fictional Co') RETURNING id`);
      await db.query(`INSERT INTO member_load_board_seats ("memberId", "accountId", "signInEmail", "startedAt", "createdBy") VALUES ($1, $2, 'max.work@example.test', now(), $3)`, [max.memberId, board.id, users.it.id]);
      expect(await why('max.work@example.test')).toEqual([[null, null]]);
      const lastDay = usDay('latest'); await leave(max.memberId);
      const removal = await removalOf(max.memberId);
      // Recorded after the removal was made: it doesn't list this one, but there is a removal to open.
      await record(max.memberId, { email: 'max.other@example.test' });
      expect(await why('max.work@example.test', 'max.other@example.test')).toEqual([['ON_REMOVAL', removal.id], ['NOT_ON_REMOVAL', removal.id]]);
      expect(await offered('max.work@example.test', 'max.other@example.test')).toEqual([false, true]);
      expect((await rows()).seats.find(seat => seat.memberId === max.memberId)?.removalId).toBe(removal.id);
      // Someone here uses it too: the removal that lists it still comes first; on none, only the mailbox answer is left.
      for (const [user, value] of [[uma, 'max.work@example.test'], [ivy, 'max.other@example.test']] as const) await db.query(`INSERT INTO member_shared_accounts ("memberId","ownerMemberId",kind,value,"createdBy") VALUES ($1,$2,'EMAIL',$3,$4)`, [user.memberId, max.memberId, value, users.manager.id]);
      expect(await why('max.work@example.test', 'max.other@example.test')).toEqual([['USED_HERE', removal.id], ['USED_HERE', null]]);
      expect(await offered('max.work@example.test', 'max.other@example.test')).toEqual([false, true]);
      await db.query('DELETE FROM member_shared_accounts WHERE "ownerMemberId" = $1', [max.memberId]);
      await db.query(`UPDATE member_load_board_seats SET status = 'ENDED', "endedAt" = now(), "endedHow" = 'ENDED' WHERE "memberId" = $1`, [max.memberId]);
      await finish(max.memberId);
      expect(await why('max.work@example.test', 'max.other@example.test')).toEqual([['CLOSED_BY_REMOVAL', null], ['MISSED_BY_REMOVAL', null]]);
      await db.query(`UPDATE it_removal_requests SET "cancelledAt" = now(), "reversedAt" = now() WHERE "memberId" = $1`, [max.memberId]);
      expect(await why('max.other@example.test')).toEqual([['NO_REMOVAL', null]]);
      // The last day shows, unless it was never known.
      const leftOn = async () => (await rows()).accounts.find(account => account.value === 'max.other@example.test')!.holders[0].leftOn;
      expect(await leftOn()).toBe(lastDay);
      await db.query(`UPDATE existing_member_records SET "leftDateKnown" = false WHERE "memberId" = $1`, [max.memberId]);
      expect(await leftOn()).toBeNull();
      // Names open for administrators only; the emergency administrator changes nothing, and the API refuses it too.
      expect(await rows()).toMatchObject({ canChange: true, canOpenMember: false });
      expect(await rows(agents.admin)).toMatchObject({ canChange: true, canOpenMember: true });
      await db.query('UPDATE users SET emergency = true WHERE id = $1', [users.admin.id]);
      try {
        expect(await rows(agents.admin)).toMatchObject({ canChange: false, canOpenMember: false });
        await agents.admin.post('/api/accounts-register/mailboxes').set(headers).send({ kind: 'EMAIL', value: 'max.other@example.test' }).expect(403);
        expect(await db.query('SELECT 1 FROM company_mailboxes')).toEqual([]);
      } finally { await db.query('UPDATE users SET emergency = false WHERE id = $1', [users.admin.id]); }
      // Someone else who left held it too, and their open removal lists it: the row follows theirs.
      await db.query(`UPDATE it_onboarding_requests SET "companyEmail" = 'max.other@example.test' WHERE id = $1`, [ivy.setupId]);
      await leave(ivy.memberId);
      expect(await why('max.other@example.test')).toEqual([['ON_REMOVAL', (await removalOf(ivy.memberId)).id]]);
      await db.query('DELETE FROM member_load_board_seats WHERE "accountId" = $1', [board.id]); await db.query('DELETE FROM load_board_accounts WHERE id = $1', [board.id]);
    });

    it('follows the leaver whose open removal lists it when two held it', () => {
      const work = new Map([['a', { removalId: null, removed: true }], ['b', { removalId: 'r2', removed: false }]]);
      const holders = [{ memberId: 'a', open: true, removalId: null }, { memberId: 'b', open: true, removalId: 'r2' }];
      expect(flagOf({ state: 'LEFT_OPEN', holders, users: [] }, work)).toEqual({ reason: 'ON_REMOVAL', removalId: 'r2' });
      expect(flagOf({ state: 'LEFT_OPEN', holders: [holders[0], { ...holders[1], open: false }], users: [] }, work)).toEqual({ reason: 'MISSED_BY_REMOVAL', removalId: null });
      expect(flagOf({ state: 'NO_OWNER', holders: [], users: [{}] }, work)).toEqual({ reason: 'NO_OWNER', removalId: null });
    });

    it('retires a number on a dispatcher setup finished before company emails were recorded, and an extension without a number', async () => {
      const old = await dispatcher('Old');
      const check = `CHECK (purpose <> 'DISPATCHER' OR "completedAt" IS NULL OR "companyEmail" IS NOT NULL OR "retiredCompanyEmail" IS NOT NULL) NOT VALID`;
      await db.query('ALTER TABLE it_onboarding_requests DROP CONSTRAINT it_completion_company_email_check');
      try { await db.query(`UPDATE it_onboarding_requests SET "companyEmail" = NULL WHERE id = $1`, [old.setupId]); }
      finally { await db.query(`ALTER TABLE it_onboarding_requests ADD CONSTRAINT it_completion_company_email_check ${check}`); }
      await record(old.memberId, { number: '(202) 555-0190' });
      await retireAccounts(db.manager, old.memberId, [old.setupId], { number: '+1 202 555 0190' });
      expect(await db.query(`SELECT "ringCentralNumber", "retiredRingCentralNumber" FROM existing_member_records WHERE "memberId" = $1`, [old.memberId])).toEqual([{ ringCentralNumber: null, retiredRingCentralNumber: '(202) 555-0190' }]);
      const setup = async () => (await db.query(`SELECT "assignedRingCentralPhoneNumber" AS number, "retiredRingCentralNumber" AS retired, "retiredCompanyEmail" AS email, "ringCentralExtension" AS extension, "retiredRingCentralExtension" AS "retiredExtension" FROM it_onboarding_requests WHERE id = $1`, [old.setupId]))[0];
      expect(await setup()).toMatchObject({ number: null, retired: '+1 202 555 0190', email: '' });
      expect(await state('+1 202 555 0190')).toBeUndefined();
      // A rehire retires whatever is there: an extension left without its number too, keeping the number retired before.
      await db.query(`UPDATE it_onboarding_requests SET "ringCentralExtension" = '214' WHERE id = $1`, [old.setupId]);
      await retireAccounts(db.manager, old.memberId, [old.setupId], { email: true, number: true });
      expect(await setup()).toMatchObject({ number: null, retired: '+1 202 555 0190', email: '', extension: null, retiredExtension: '214' });
    });

    it('says No owner for an email someone uses that nobody holds, and In use when someone here holds what a leaver had', async () => {
      const ana = await dispatcher('Ana'), ben = await dispatcher('Ben');
      await db.query(`INSERT INTO member_shared_accounts ("memberId","ownerMemberId",kind,value,"createdBy") VALUES ($1,$2,'EMAIL','nobody@example.test',$3)`, [ben.memberId, ana.memberId, users.manager.id]);
      expect(await state('nobody@example.test')).toBe('NO_OWNER');
      // Both hold the same number (the setup helper's): the one still here decides the state, and the leaver stays listed.
      await leave(ana.memberId);
      const number = (await register()).accounts.find(account => account.value === '+1 202 555 0190')!;
      expect([number.state, number.holders.map(holder => [holder.status, holder.closed]).sort()]).toEqual(['IN_USE', [['ACTIVE', false], ['LEFT', false]]]);
    });
  });

  describe('Held by 2 people on the Accounts register (section 87, slice 3)', () => {
    interface HeldBy { count: number; fix: string; counted: boolean; people: { memberId: string; name: string; company: string | null; setupId: string | null }[] }
    const NUMBER = '+1 202 555 0144';
    const list = async () => (await agents.it.get('/api/accounts-register').set(headers).expect(200)).body as { accounts: { value: string; state: string; canRecordMailbox: boolean; heldBy: HeldBy | null }[] };
    const held = async (key = '2025550144') => { const { accounts } = await list(); return accounts.find(account => account.value.replace(/\D/g, '').replace(/^1/, '') === key)?.heldBy ?? null; };
    // Everyone starts with a number of their own; each test then says who also has NUMBER.
    let last = 100;
    const person = async (name: string, number: string | null = null, options: { setupDone?: boolean } = {}) => {
      const made = await dispatcher(name, options);
      await db.query('UPDATE it_onboarding_requests SET "assignedRingCentralPhoneNumber" = $2 WHERE id = $1', [made.setupId, number ?? `+1 202 555 0${++last}`]);
      return made;
    };
    /** Added by hand, with no IT setup. */
    const byHand = async (name: string): Promise<string> => (await db.query(`INSERT INTO dispatch_members ("firstName","lastName",position,"joinedAt") VALUES ($1,'Fictional','DISPATCHER',now() - interval '3 days') RETURNING id`, [name]))[0].id;
    const record = (memberId: string, number: string) => db.query(`INSERT INTO existing_member_records ("memberId","ringCentralNumber","addedBy") VALUES ($1,$2,$3)`, [memberId, number, users.manager.id]);
    const elsewhere = (memberId: string, company: string, number: string) => db.query(`INSERT INTO member_company_accounts ("memberId","companyName","ringCentralNumber",status,"createdBy") VALUES ($1,$2,$3,'ACTIVE',$4)`, [memberId, company, number, users.admin.id]);

    it('says where it is corrected: an open setup, then a manager’s record, then another company, and counts neither of two finished setups', async () => {
      const riley = await person('Riley', NUMBER), alex = await person('Alex', '(202) 555-0144');
      // Both finished, written differently: shown, and not counted.
      expect(await held()).toEqual({ count: 2, fix: 'IT', counted: false, people: expect.arrayContaining([expect.objectContaining({ memberId: riley.memberId }), expect.objectContaining({ memberId: alex.memberId })]) });
      const drew = await person('Drew'); await elsewhere(drew.memberId, 'Lakeside Logistics', '202-555-0144');
      expect(await held()).toMatchObject({ count: 3, fix: 'OTHER_COMPANY', counted: true, people: [{ memberId: drew.memberId, company: 'Lakeside Logistics', setupId: null }] });
      const jordan = await byHand('Jordan'); await record(jordan, NUMBER);
      expect(await held()).toMatchObject({ count: 4, fix: 'RECORD', counted: true, people: [{ memberId: jordan, name: 'Jordan Fictional', company: null }] });
      const kim = await person('Kim', NUMBER, { setupDone: false });
      expect(await held()).toMatchObject({ count: 5, fix: 'SETUP', counted: true, people: [{ memberId: kim.memberId, setupId: kim.setupId }] });
      const { accounts } = await list();
      // The state stays In use, which the compare pages read, and it is never offered as a company line.
      expect(accounts.find(account => account.heldBy)).toMatchObject({ state: 'IN_USE', canRecordMailbox: false });
      // Two open setups: the latest first, each with its own setup.
      const lou = await person('Lou', NUMBER, { setupDone: false });
      await db.query(`UPDATE it_onboarding_requests SET "createdAt" = "createdAt" - interval '1 day' WHERE id = $1`, [kim.setupId]);
      expect((await held())!.people.map(item => [item.memberId, item.setupId])).toEqual([[lou.memberId, lou.setupId], [kim.memberId, kim.setupId]]);
      await db.query('UPDATE it_onboarding_requests SET "assignedRingCentralPhoneNumber" = NULL WHERE id = $1', [lou.setupId]);
      // Corrected on the setup, the next one to correct shows.
      await db.query('UPDATE it_onboarding_requests SET "assignedRingCentralPhoneNumber" = \'+1 202 555 0199\' WHERE id = $1', [kim.setupId]);
      expect(await held()).toMatchObject({ count: 4, fix: 'RECORD' });
    });

    it('never sends IT to a manager for a number IT set up, though the manager’s record has it too', async () => {
      const riley = await person('Riley', NUMBER), jordan = await person('Jordan', NUMBER);
      await record(jordan.memberId, NUMBER);
      expect(await held()).toMatchObject({ count: 2, fix: 'IT', counted: false });
      expect((await held())!.people.map(item => item.memberId).sort()).toEqual([riley.memberId, jordan.memberId].sort());
    });

    it('leaves out who uses it, who took it over, whose removal is open, who left, and an older or closed one', async () => {
      const riley = await person('Riley', NUMBER), sam = await person('Sam', NUMBER);
      expect((await held())?.count).toBe(2);
      // Recorded as using it, though a setup of theirs has it too.
      await db.query(`INSERT INTO member_shared_accounts ("memberId","ownerMemberId",kind,value,"createdBy") VALUES ($1,$2,'RINGCENTRAL',$3,$4)`, [sam.memberId, riley.memberId, NUMBER, users.manager.id]);
      expect(await held()).toBeNull();
      await db.query('UPDATE member_shared_accounts SET "handedOverAt" = now() WHERE "memberId" = $1', [sam.memberId]);
      expect(await held()).toBeNull();
      await db.query('DELETE FROM member_shared_accounts WHERE "memberId" = $1', [sam.memberId]);
      expect((await held())?.count).toBe(2);
      // IT's newest setup gave them another number, and the manager's record still has the old one: it isn't theirs any more.
      await db.query(`INSERT INTO it_onboarding_requests ("memberId",purpose,"managerId","requestedBy",profile,"assignedRingCentralPhoneNumber","createdAt") VALUES ($1,'SUPPORT',$2,$2,'{}','+1 202 555 0177',now()+interval '1 minute')`, [sam.memberId, users.manager.id]);
      await record(sam.memberId, NUMBER);
      expect(await held()).toBeNull();
      await db.query('DELETE FROM existing_member_records WHERE "memberId" = $1', [sam.memberId]);
      await db.query(`DELETE FROM it_onboarding_requests WHERE "memberId" = $1 AND purpose = 'SUPPORT'`, [sam.memberId]);
      // Leaving in a few days, with IT's removal open; then gone.
      await leave(sam.memberId, { leftAt: ahead(5) });
      const removal = await removalOf(sam.memberId);
      expect(removal.completedAt).toBeNull();
      expect(await held()).toBeNull();
      // Finished before they are marked as left (Remove access now): IT took it off, though they still show as working here. Back after all, it is theirs again.
      await db.query(`UPDATE it_removal_requests SET "completedAt" = now(), "emailDone" = 'ARCHIVED', "ringCentralOff" = '{USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING}' WHERE id = $1`, [removal.id]);
      expect([(await db.query('SELECT status FROM dispatch_members WHERE id = $1', [sam.memberId]))[0].status, await held()]).toEqual(['ACTIVE', null]);
      await db.query(`UPDATE it_removal_requests SET "cancelledAt" = now(), "reversedAt" = now() WHERE id = $1`, [removal.id]);
      expect((await held())?.count).toBe(2);
      await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [sam.memberId]);
      expect(await held()).toBeNull();
      // One closed at another company isn't held; opened again, it is.
      const drew = await person('Drew'); await elsewhere(drew.memberId, 'Lakeside Logistics', NUMBER); await db.query(`UPDATE member_company_accounts SET status = 'CLOSED', "closedAt" = now() WHERE "memberId" = $1`, [drew.memberId]);
      expect(await held()).toBeNull();
      await db.query(`UPDATE member_company_accounts SET status = 'ACTIVE', "closedAt" = NULL WHERE "memberId" = $1`, [drew.memberId]);
      expect(await held()).toMatchObject({ count: 2, fix: 'OTHER_COMPANY' });
    });

    it('covers emails, ignoring capitals', async () => {
      const riley = await person('Riley'), jordan = await person('Jordan');
      await elsewhere(jordan.memberId, 'Lakeside Logistics', '+1 202 555 0178');
      await db.query('UPDATE member_company_accounts SET "companyEmail" = \'Riley.Work@example.test\' WHERE "memberId" = $1', [jordan.memberId]);
      expect((await list()).accounts.find(account => account.value.toLowerCase() === 'riley.work@example.test')?.heldBy).toMatchObject({ count: 2, fix: 'OTHER_COMPANY', people: [{ memberId: jordan.memberId }] });
      expect(riley.memberId).not.toBe(jordan.memberId);
    });
  });

  describe('Record as closed on the Accounts register (section 87, slice 2)', () => {
    interface Closing { seen: string; note: boolean; values: { kind: string; value: string; covered: boolean; here: string[]; seats: string[]; closes: boolean }[]; companies: { name: string; company: string }[] }
    interface Row { kind: string; value: string; state: string; reason: string | null; closing: Closing | null; closure: { id: string | null; version: number | null; note: string | null; by: string | null; on: string | null } | null; mailbox: { id: string; without: string | null } | null; holders: { memberId: string; sources: string[] }[] }
    const row = async (value: string) => ((await agents.it.get('/api/accounts-register').set(headers).expect(200)).body.accounts as Row[]).find(account => account.value === value);
    const record = (memberId: string, email: string) => db.query(`INSERT INTO existing_member_records ("memberId","companyEmail","addedBy") VALUES ($1,$2,$3)`, [memberId, email, users.manager.id]);
    const company = async (memberId: string, email: string | null, number: string | null) => (await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","companyEmail","ringCentralNumber",status,note,"createdBy") VALUES ($1,'Lakeside',$2,$3,'ACTIVE','Ask Lakeside first.',$4) RETURNING id`, [memberId, email, number, users.admin.id]))[0].id as string;
    const close = (value: string, seen: string, note?: string, status = 200, kind = 'EMAIL') => agents.it.post('/api/accounts-register/closures').set(headers).send({ kind, value, seen, note }).expect(status);
    const cancelRemoval = (memberId: string) => db.query(`UPDATE it_removal_requests SET "cancelledAt" = now() WHERE "memberId" = $1`, [memberId]);
    const history = () => db.query(`SELECT event, metadata FROM list_events WHERE list = 'ACCOUNT_CLOSED' ORDER BY "createdAt", id`);
    /** Someone who left, with an email on the manager's record that no removal lists. */
    const gone = async (name: string, email = `${name.toLowerCase()}.old@example.test`) => { const person = await dispatcher(name); await leave(person.memberId); await cancelRemoval(person.memberId); await record(person.memberId, email); return { ...person, email }; };
    const reset = async () => { for (const table of ['account_closures', 'company_mailboxes', `list_events WHERE list IN ('ACCOUNT_CLOSED','COMPANY_MAILBOX')`]) await db.query(`DELETE FROM ${table}`); };
    beforeEach(reset); afterAll(reset);

    it('records it with who, when and a note, replaces it when checked again, and takes it back', async () => {
      const max = await gone('Max'), { seen } = (await row(max.email))!.closing!;
      expect((await row(max.email))!.closing).toMatchObject({ note: true, companies: [], values: [{ kind: 'EMAIL', value: max.email, covered: false, here: [] }] });
      await close('Max.Old@example.test ', seen, 'suspended in Google');
      const first = (await row(max.email))!;
      expect(first).toMatchObject({ state: 'CLOSED', reason: 'CHECKED', closing: null, closure: { version: 1, note: 'suspended in Google', by: 'Fictional it' } });
      expect(first.closure!.on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      // Another window still shows the row as open: saved again, and an empty note clears the first.
      await close(max.email, seen);
      const second = (await row(max.email))!.closure!;
      expect(second).toMatchObject({ id: first.closure!.id, version: 2, note: null });
      const back = (version: number, status: number) => agents.it.post(`/api/accounts-register/closures/${second.id}/remove`).set(headers).send({ version }).expect(status);
      expect((await back(1, 409)).body.message).toBe('This changed meanwhile. Check the row again.');
      expect((await row(max.email))!.state).toBe('CLOSED');
      await back(2, 200); await back(2, 409);
      expect(await row(max.email)).toMatchObject({ state: 'LEFT_OPEN', closure: null });
      // The history says whether it was an email or a number, and nothing else.
      expect(await history()).toEqual(['CREATED', 'UPDATED', 'REMOVED'].map(event => ({ event, metadata: { kind: 'EMAIL' } })));
    });

    it('refuses what someone here holds or uses, what an open removal lists, and anything the dialog didn’t name', async () => {
      const max = await gone('Max'), uma = await dispatcher('Uma'), ivy = await dispatcher('Ivy'), { seen } = (await row(max.email))!.closing!;
      const refused = async (value = max.email) => (await close(value, seen, undefined, 409)).body.message;
      const [use] = await db.query(`INSERT INTO member_shared_accounts ("memberId","ownerMemberId",kind,value,"createdBy") VALUES ($1,$2,'EMAIL',$3,$4) RETURNING id`, [uma.memberId, max.memberId, max.email, users.manager.id]);
      expect((await row(max.email))!.closing).toBeNull();
      expect(await refused()).toBe('Uma Fictional uses this now, so it can’t be confirmed as off.');
      await db.query('DELETE FROM member_shared_accounts WHERE id = $1', [use.id]);
      await record(uma.memberId, max.email);
      expect(await refused()).toBe('Uma Fictional holds this now, so it can’t be confirmed as off.');
      await db.query('DELETE FROM existing_member_records WHERE "memberId" = $1', [uma.memberId]);
      // Someone else who left held it too, and the dialog named only Max.
      await db.query(`UPDATE it_onboarding_requests SET "companyEmail" = $2 WHERE id = $1`, [ivy.setupId, max.email]); await leave(ivy.memberId);
      expect(await refused()).toBe('This is on Ivy Fictional’s open removal. Finish it there.');
      await cancelRemoval(ivy.memberId);
      expect(await refused()).toBe('This changed meanwhile. Check the row again.');
      expect(await refused('nobody@example.test')).toBe('This changed meanwhile. Check the row again.');
      expect([await db.query('SELECT 1 FROM account_closures'), await history()]).toEqual([[], []]);
      // A note like an SSN, a hash the page didn't send, and people who may not do this.
      await close(max.email, seen, '123-45-6789', 400); await close(max.email, 'x', undefined, 400);
      await agents.manager.post('/api/accounts-register/closures').set(headers).send({ kind: 'EMAIL', value: max.email, seen }).expect(403);
      await db.query('UPDATE users SET emergency = true WHERE id = $1', [users.admin.id]);
      try { await agents.admin.post('/api/accounts-register/closures').set(headers).send({ kind: 'EMAIL', value: max.email, seen }).expect(403); }
      finally { await db.query('UPDATE users SET emergency = false WHERE id = $1', [users.admin.id]); }
    });

    it('stops counting when someone who left later held it, and never hides one a person here holds', async () => {
      const max = await gone('Max'), uma = await dispatcher('Uma');
      await close(max.email, (await row(max.email))!.closing!.seen);
      await record(uma.memberId, max.email);
      expect((await row(max.email))!.state).toBe('IN_USE');
      await leave(uma.memberId); await cancelRemoval(uma.memberId);
      expect(await row(max.email)).toMatchObject({ state: 'LEFT_OPEN', closure: null });
    });

    it('records a number however it is typed, and flags it again when the same person comes back and leaves', async () => {
      const max = await gone('Max'), typed = '+1 202 555 0177';
      await db.query('UPDATE existing_member_records SET "ringCentralNumber" = $2 WHERE "memberId" = $1', [max.memberId, typed]);
      await close('(202) 555-0177', (await row(typed))!.closing!.seen, undefined, 200, 'NUMBER');
      expect([await row(typed), await row(max.email)]).toMatchObject([{ state: 'CLOSED', reason: 'CHECKED' }, { state: 'LEFT_OPEN' }]);
      expect(await history()).toEqual([{ event: 'CREATED', metadata: { kind: 'NUMBER' } }]);
      await db.query(`UPDATE dispatch_members SET status = 'ACTIVE', "leftAt" = NULL WHERE id = $1`, [max.memberId]);
      expect((await row(typed))!.state).toBe('IN_USE');
      await db.query(`UPDATE it_removal_requests SET "cancelledAt" = coalesce("cancelledAt", now()) WHERE "memberId" = $1`, [max.memberId]);
      await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [max.memberId]);
      await db.query(`INSERT INTO dispatch_events ("memberId",event,"actorId",metadata) VALUES ($1,'MEMBER_LEFT',$2,'{}')`, [max.memberId, users.manager.id]);
      expect(await row(typed)).toMatchObject({ state: 'LEFT_OPEN', closure: null });
    });

    it('is offered beside an open removal that doesn’t list the account, never on one that does, also when the removal lists it later', async () => {
      const max = await dispatcher('Max'), listed = 'max.listed@example.test', old = 'max.old@example.test';
      await db.query('UPDATE it_onboarding_requests SET "companyEmail" = $2 WHERE id = $1', [max.setupId, listed]);
      await leave(max.memberId); await record(max.memberId, old);
      const other = await row(old), theirs = await row(listed);
      expect([other!.reason, theirs!.reason, theirs!.closing]).toEqual(['NOT_ON_REMOVAL', 'ON_REMOVAL', null]);
      expect((await close(listed, other!.closing!.seen, undefined, 409)).body.message).toBe('This is on Max Fictional’s open removal. Finish it there.');
      await close(old, other!.closing!.seen);
      expect((await row(old))!.state).toBe('CLOSED');
      // A correction puts it on the open removal: IT finishes it there, whatever was recorded before.
      await db.query(`UPDATE it_removal_requests SET profile = profile || jsonb_build_object('companyEmail', $2::text) WHERE "memberId" = $1`, [max.memberId, old]);
      expect(await row(old)).toMatchObject({ state: 'LEFT_OPEN', reason: 'ON_REMOVAL', closing: null, closure: null });
      // The same for one recorded as a company mailbox after they left; once IT finishes the removal, the answer stands again.
      await reset(); await db.query(`UPDATE it_removal_requests SET profile = profile || jsonb_build_object('companyEmail', $2::text) WHERE "memberId" = $1`, [max.memberId, listed]);
      await agents.it.post('/api/accounts-register/mailboxes').set(headers).send({ kind: 'EMAIL', value: old }).expect(201);
      expect((await row(old))!.state).toBe('MAILBOX');
      await db.query(`UPDATE it_removal_requests SET profile = profile || jsonb_build_object('companyEmail', $2::text) WHERE "memberId" = $1`, [max.memberId, old]);
      expect(await row(old)).toMatchObject({ state: 'LEFT_OPEN', reason: 'ON_REMOVAL', canRecordMailbox: false, mailbox: { without: 'LEFT_OPEN' } });
      await db.query(`UPDATE it_removal_requests SET "completedAt" = now(), "emailDone" = 'ARCHIVED', "ringCentralOff" = '{USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING}' WHERE "memberId" = $1`, [max.memberId]);
      expect(await row(old)).toMatchObject({ state: 'MAILBOX', mailbox: { without: 'CLOSED' } });
      // A mailbox no record names leaves the register with its answer.
      await agents.it.post('/api/accounts-register/mailboxes').set(headers).send({ kind: 'EMAIL', value: 'desk@example.test' }).expect(201);
      expect((await row('desk@example.test'))!.mailbox!.without).toBeNull();
    });

    it('shows the New York day an answer was recorded, also in the evening', async () => {
      const max = await gone('Max'); await close(max.email, (await row(max.email))!.closing!.seen);
      await db.query(`UPDATE account_closures SET "checkedAt" = (date_trunc('day', now() AT TIME ZONE 'America/New_York') + interval '1 day 22 hours') AT TIME ZONE 'America/New_York'`);
      const [{ day, utc }] = await db.query(`SELECT to_char((now() AT TIME ZONE 'America/New_York') + interval '1 day', 'YYYY-MM-DD') AS day, to_char("checkedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS utc FROM account_closures`);
      expect(utc > day).toBe(true); expect((await row(max.email))!.closure!.on).toBe(day);
    });

    it('keeps an answer while any record still names the value: the manager’s, a setup, another company’s account or a shared one', async () => {
      const max = await dispatcher('Max'), uma = await dispatcher('Uma'), named = ['record', 'setup', 'company', 'shared'].map(name => `${name}@example.test`);
      await record(max.memberId, 'Record@example.test'); await company(max.memberId, named[2], null);
      await db.query('UPDATE it_onboarding_requests SET "companyEmail" = $2 WHERE id = $1', [max.setupId, named[1]]);
      await db.query(`INSERT INTO member_shared_accounts ("memberId","ownerMemberId",kind,value,"createdBy") VALUES ($1,$2,'EMAIL',$3,$4)`, [uma.memberId, max.memberId, named[3], users.manager.id]);
      for (const value of [...named, 'nobody@example.test']) await db.query(`INSERT INTO account_closures (kind, "valueKey", "checkedBy") VALUES ('EMAIL', $1, $2)`, [value, users.it.id]);
      await forgetUnnamedClosures(db);
      expect((await db.query('SELECT "valueKey" AS value FROM account_closures ORDER BY 1')).map((entry: { value: string }) => entry.value)).toEqual([...named].sort());
    });

    it('counts the main company’s domain as read only while its key is set', async () => {
      const [before] = await db.query('SELECT "checksOn", "lastGoodReadAt" FROM google_settings WHERE id = 1');
      await db.query('UPDATE google_settings SET "checksOn" = true, "lastGoodReadAt" = now() WHERE id = 1');
      try { expect([[...(await readCoverage(db, 'Example.test')).domains], [...(await readCoverage(db, null)).domains]]).toEqual([['example.test'], []]); }
      finally { await db.query('UPDATE google_settings SET "checksOn" = $1, "lastGoodReadAt" = $2 WHERE id = 1', [before.checksOn, before.lastGoodReadAt]); }
    });

    it('refuses every button of the page for the emergency administrator, and changes nothing', async () => {
      const max = await gone('Max'), { seen } = (await row(max.email))!.closing!;
      await close(max.email, seen); await db.query(`INSERT INTO company_mailboxes (kind, "valueKey", "createdBy") VALUES ('EMAIL', 'desk@example.test', $1)`, [users.it.id]);
      const { id, version } = (await row(max.email))!.closure!, box = (await row('desk@example.test'))!.mailbox!;
      await db.query('UPDATE users SET emergency = true WHERE id = $1', [users.admin.id]);
      try {
        for (const [path, body] of [['closures', { kind: 'EMAIL', value: max.email, seen }], [`closures/${id}/remove`, { version }], ['mailboxes', { kind: 'EMAIL', value: max.email }], [`mailboxes/${box.id}/remove`, {}], ['paid-seats', { accountId: id, version: 1, paidSeats: 3 }]] as const)
          expect([path, (await agents.admin.post(`/api/accounts-register/${path}`).set(headers).send(body)).status]).toEqual([path, 403]);
        expect((await agents.admin.get('/api/accounts-register').set(headers).expect(200)).body.canChange).toBe(false);
      } finally { await db.query('UPDATE users SET emergency = false WHERE id = $1', [users.admin.id]); }
      expect([(await row(max.email))!.closure, (await row('desk@example.test'))!.state]).toMatchObject([{ id, version }, 'MAILBOX']);
    });

    it('names the load board accounts an email still signs in to, and closes only once when two people press together', async () => {
      const drew = await gone('Drew'), uma = await dispatcher('Uma'), email = 'drew@lakeside.example.test', id = await company(drew.memberId, email, '+1 202 555 0122');
      const [board] = await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey") VALUES ('DAT','Lakeside DAT','lakeside dat closing') RETURNING id`);
      const [seat] = await db.query(`INSERT INTO member_load_board_seats ("memberId","accountId","signInEmail",status,"startedAt") VALUES ($1,$2,$3,'ACTIVE',now()) RETURNING id`, [uma.memberId, board.id, email]);
      const values = async () => (await row(email))!.closing!.values.map(({ seats, closes }) => ({ seats, closes }));
      expect(await values()).toEqual([{ seats: ['Lakeside DAT'], closes: true }, { seats: [], closes: true }]);
      await db.query(`UPDATE member_load_board_seats SET status = 'ENDED', "endedAt" = now(), "endedHow" = 'ENDED' WHERE id = $1`, [seat.id]);
      // On the manager's record too: an older number of Drew's closes with the account; Drew's main number (on IT's setup) stays flagged.
      await db.query('UPDATE existing_member_records SET "ringCentralNumber" = $2 WHERE "memberId" = $1', [drew.memberId, '(202) 555-0122']);
      await db.query(`UPDATE it_onboarding_requests SET "assignedRingCentralPhoneNumber" = '+1 202 555 0144' WHERE id = $1`, [drew.setupId]);
      expect(await values()).toEqual([{ seats: [], closes: true }, { seats: [], closes: true }]);
      await db.query(`UPDATE it_onboarding_requests SET "assignedRingCentralPhoneNumber" = '+1 202 555 0122' WHERE id = $1`, [drew.setupId]);
      expect(await values()).toEqual([{ seats: [], closes: true }, { seats: [], closes: false }]);
      const { seen } = (await row(email))!.closing!;
      const answers = await Promise.all([1, 2].map(() => agents.it.post('/api/accounts-register/closures').set(headers).send({ kind: 'EMAIL', value: email, seen })));
      expect(answers.map(answer => answer.status).sort()).toEqual([200, 409]);
      expect((await db.query('SELECT status, version FROM member_company_accounts WHERE id = $1', [id]))[0]).toEqual({ status: 'CLOSED', version: 2 });
      expect((await db.query(`SELECT 1 FROM dispatch_events WHERE "memberId" = $1 AND event = 'COMPANY_ACCOUNT_CHANGED'`, [drew.memberId])).length).toBe(1);
      const register = (await agents.it.get('/api/accounts-register').set(headers).expect(200)).body.accounts as Row[];
      expect(register.find(account => account.kind === 'NUMBER' && account.value.endsWith('0122'))!.state).toBe('LEFT_OPEN');
    });

    it('keeps one answer: closed replaces a company mailbox, and a company mailbox replaces closed', async () => {
      const max = await gone('Max'), { seen } = (await row(max.email))!.closing!;
      const box = () => agents.it.post('/api/accounts-register/mailboxes').set(headers).send({ kind: 'EMAIL', value: max.email }).expect(201);
      await close(max.email, seen); await box();
      expect(await row(max.email)).toMatchObject({ state: 'MAILBOX', closure: null, mailbox: { without: 'LEFT_OPEN' } });
      expect(await db.query('SELECT 1 FROM account_closures')).toEqual([]);
      await close(max.email, seen);
      expect(await row(max.email)).toMatchObject({ state: 'CLOSED', mailbox: null });
      expect(await db.query('SELECT 1 FROM company_mailboxes')).toEqual([]);
      // An API from before this release leaves both behind: the newer answer counts.
      await db.query(`INSERT INTO company_mailboxes (kind, "valueKey", "createdBy", "createdAt") VALUES ('EMAIL', $1, $2, now() + interval '1 minute')`, [max.email, users.it.id]);
      expect((await row(max.email))!.state).toBe('MAILBOX');
      await db.query(`UPDATE company_mailboxes SET "createdAt" = now() - interval '1 hour'`);
      expect((await row(max.email))!.state).toBe('CLOSED');
      // Two at once: one answer is left, whichever came last.
      await reset(); await Promise.all([close(max.email, seen), box()]);
      expect((await db.query('SELECT 1 FROM account_closures UNION ALL SELECT 1 FROM company_mailboxes')).length).toBe(1);
    });

    it('closes the person’s own record at another company, email and number together, and follows it when it is opened again', async () => {
      const drew = await gone('Drew'), riley = await dispatcher('Riley'), email = 'drew@lakeside.example.test', id = await company(drew.memberId, email, '+1 202 555 0122');
      const stale = (await row(email))!.closing!;
      expect(stale).toMatchObject({ note: false, companies: [{ name: 'Drew Fictional', company: 'Lakeside' }], values: [{ value: email, here: [] }, { kind: 'NUMBER', value: '+1 202 555 0122', here: [] }] });
      // The record changed after the dialog opened: it holds something the dialog didn't name. The number is someone's here now.
      await db.query(`UPDATE member_company_accounts SET "ringCentralNumber" = '+1 202 555 0123' WHERE id = $1`, [id]);
      await db.query(`UPDATE it_onboarding_requests SET "assignedRingCentralPhoneNumber" = '(202) 555-0123' WHERE id = $1`, [riley.setupId]);
      expect((await close(email, stale.seen, undefined, 409)).body.message).toBe('This changed meanwhile. Check the row again.');
      const { seen, values } = (await row(email))!.closing!;
      expect(values[1]).toMatchObject({ value: '+1 202 555 0123', here: ['Riley Fictional'] });
      await close(email, seen);
      expect((await db.query('SELECT status, "closedBy", note, version FROM member_company_accounts WHERE id = $1', [id]))[0]).toEqual({ status: 'CLOSED', closedBy: users.it.id, note: 'Ask Lakeside first.', version: 2 });
      expect((await db.query(`SELECT metadata FROM dispatch_events WHERE "memberId" = $1 AND event = 'COMPANY_ACCOUNT_CHANGED'`, [drew.memberId]))).toEqual([{ metadata: { accountId: id, fields: [], status: 'CLOSED', byIt: true } }]);
      // That record is the only answer: nothing to take back here, and Riley's number stays Riley's.
      expect(await db.query('SELECT 1 FROM account_closures')).toEqual([]);
      expect(await row(email)).toMatchObject({ state: 'CLOSED', reason: 'CLOSED_ELSEWHERE', closing: null, closure: { id: null, by: 'Fictional it' }, holders: [{ memberId: drew.memberId, sources: ['OTHER_COMPANY'] }] });
      expect((await row('(202) 555-0123'))!.state).toBe('IN_USE');
      await db.query(`UPDATE member_company_accounts SET status = 'ACTIVE', "closedAt" = NULL, "closedBy" = NULL WHERE id = $1`, [id]);
      expect((await row(email))!.state).toBe('LEFT_OPEN');
      // On the manager's record too, while IT's setup names another main email: the older one closes with the account, with no note of its own.
      await db.query('UPDATE existing_member_records SET "companyEmail" = $2 WHERE "memberId" = $1', [drew.memberId, email]);
      expect((await row(email))!.closing!.note).toBe(false);
      // Their main email: both are answered in one save, and only their page opens the other company's again.
      await db.query('UPDATE it_onboarding_requests SET "companyEmail" = $2 WHERE id = $1', [drew.setupId, email]);
      expect((await row(email))!.closing!.note).toBe(true);
      await close(email, (await row(email))!.closing!.seen, 'checked both');
      expect([(await row(email))!.state, (await db.query('SELECT status FROM member_company_accounts WHERE id = $1', [id]))[0].status, (await db.query('SELECT note FROM account_closures'))[0].note]).toEqual(['CLOSED', 'CLOSED', 'checked both']);
      await db.query(`UPDATE member_company_accounts SET status = 'ACTIVE', "closedAt" = NULL, "closedBy" = NULL WHERE id = $1`, [id]);
      expect((await row(email))!.state).toBe('LEFT_OPEN');
    });

    it('lists a closed account at another company only for someone who left', async () => {
      const ana = await dispatcher('Ana'), id = await company(ana.memberId, 'ana@lakeside.example.test', null);
      await db.query(`UPDATE member_company_accounts SET status = 'CLOSED', "closedAt" = now() WHERE id = $1`, [id]);
      expect(await row('ana@lakeside.example.test')).toBeUndefined();
      await leave(ana.memberId);
      expect(await row('ana@lakeside.example.test')).toMatchObject({ state: 'CLOSED', reason: 'CLOSED_ELSEWHERE', closure: { id: null, by: null } });
    });

    it('says whether a read covers the account: the domain’s checks are on with a good read, or the number is in the last one', async () => {
      const max = await gone('Max'); await db.query(`UPDATE existing_member_records SET "ringCentralNumber" = '+1 202 555 0177' WHERE "memberId" = $1`, [max.memberId]);
      const covered = async () => [(await row(max.email))!.closing!.values[0].covered, (await row('+1 202 555 0177'))!.closing!.values[0].covered];
      const [mc] = await db.query(`SELECT id FROM mcs LIMIT 1`);
      expect(await covered()).toEqual([false, false]);
      // Held only by the manager's record: the row itself closes, so the dialog can warn that nothing else will flag it.
      for (const value of [max.email, '+1 202 555 0177']) expect((await row(value))!.closing!.values.map(item => item.closes)).toEqual([true]);
      const [connection] = await db.query(`INSERT INTO google_connections (domain,"mcId","serviceAccount","keyCiphertext","checksOn","testPassedAt") VALUES ('example.test',$1,'reader@example.test','fictional',true,now()) RETURNING id`, [mc.id]);
      await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","readAt") VALUES ('2025550177','DirectNumber',now())`);
      try {
        // Checks on with nothing read yet, and a number left in the copy with no connection: neither is covered.
        expect(await covered()).toEqual([false, false]);
        await db.query('UPDATE google_connections SET "lastGoodReadAt" = now() WHERE id = $1', [connection.id]); expect(await covered()).toEqual([true, false]);
        await db.query('UPDATE google_connections SET "keyRefusedAt" = now() WHERE id = $1', [connection.id]);
        // A number in an MC's own RingCentral account (section 89): covered while that MC's checks are on.
        await db.query(`UPDATE rc_numbers SET "connectionId" = gen_random_uuid()`); expect(await covered()).toEqual([false, false]);
        const [own] = await db.query(`INSERT INTO rc_connections ("mcId","clientId","secretCiphertext","jwtCiphertext","checksOn") VALUES ($1,'coverage-client','x','x',true) RETURNING id`, [mc.id]);
        // Its checks are on, but nothing was read in full yet: the compare page shows nothing of it.
        await db.query('UPDATE rc_numbers SET "connectionId" = $1', [own.id]); expect(await covered()).toEqual([false, false]);
        await db.query('UPDATE rc_connections SET "lastGoodReadAt" = now() WHERE id = $1', [own.id]); expect(await covered()).toEqual([false, true]);
        await db.query('UPDATE rc_connections SET "checksOn" = false WHERE id = $1', [own.id]); expect(await covered()).toEqual([false, false]);
      } finally { await db.query(`DELETE FROM rc_connections WHERE "clientId" = 'coverage-client'`); await db.query('DELETE FROM google_connections'); await db.query('DELETE FROM rc_numbers'); }
    });

    it('refuses to roll back while an account is recorded as closed, or its history is kept, then rolls back and forward again', async () => {
      const names = migrationNames(db), name = 'AccountClosures1793920000000', previous = names[names.indexOf(name) - 1];
      const max = await gone('Max'); await close(max.email, (await row(max.email))!.closing!.seen);
      await undoTo(db, name);
      await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
      await db.query('DELETE FROM account_closures');
      await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
      await db.query(`DELETE FROM list_events WHERE list = 'ACCOUNT_CLOSED'`);
      await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
      await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
    });
  });

  it('lets an administrator unlock someone locked out by wrong codes, keeping the lock count, never their own (section 67)', async () => {
    const lock = (id: string) => lockKey(db, attemptKey('mfa-lock', id), 900);
    await lock(users.manager.id); await lock(users.admin.id);
    const security = (await agents.admin.get('/api/security').set(headers).expect(200)).body;
    expect(security.people.find((person: { id: string }) => person.id === users.manager.id)).toMatchObject({ lockedUntil: expect.any(String) });
    await agents.admin.post(`/api/users/${users.manager.id}/mfa/unlock`).set(headers).send({}).expect(400);
    await agents.admin.post(`/api/users/${users.admin.id}/mfa/unlock`).set(headers).send({ confirmed: true, codes: true }).expect(400);
    await agents.admin.post(`/api/users/${users.manager.id}/mfa/unlock`).set(headers).send({ confirmed: true, codes: true }).expect(200);
    await agents.admin.post(`/api/users/${users.manager.id}/mfa/unlock`).set(headers).send({ confirmed: true, codes: true }).expect(409);
    expect(await db.query(`SELECT type, "actorId" FROM staff_security_events WHERE "userId" = $1 AND type = 'MFA_UNLOCKED'`, [users.manager.id])).toEqual([{ type: 'MFA_UNLOCKED', actorId: users.admin.id }]);
    await agents.manager.get('/api/security').set(headers).expect(403);
    // A View only account must use two-step verification too, as the sign-in check decides.
    const viewer = await db.getRepository(User).save({ firstName: 'Fictional', lastName: 'Viewer', email: 'offboarding.viewer@example.test', role: Role.VIEWER, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    const again = (await agents.admin.get('/api/security').set(headers).expect(200)).body;
    expect(again.people.find((person: { id: string }) => person.id === viewer.id)).toMatchObject({ required: true, method: null });
    expect(again.people.find((person: { id: string }) => person.id === users.manager.id)).toMatchObject({ required: false });
    // A device trusted before their last security change no longer skips the code, so it isn't counted.
    await db.query(`INSERT INTO staff_trusted_devices ("userId", "tokenHash", "authVersion", label, "expiresAt") SELECT id, repeat('a', 64), "authVersion" - 1, 'Old browser', now() + interval '10 days' FROM users WHERE id = $1`, [users.manager.id]);
    expect((await agents.admin.get('/api/security').set(headers).expect(200)).body.people.find((person: { id: string }) => person.id === users.manager.id)).toMatchObject({ devices: 0 });
    await db.query('DELETE FROM staff_trusted_devices');
    await db.query(`DELETE FROM staff_security_events WHERE type = 'MFA_UNLOCKED'`); await db.query('DELETE FROM login_attempts');
  });

  it('hands an application to another manager: theirs from then on, with the note on the history', async () => {
    const sam = await dispatcher('Sam', { setupDone: false });
    const change = (agent: Agent, body: Record<string, unknown>) => agent.post(`/api/onboarding/applications/${sam.applicationId}/manager`).set(headers).send(body);
    await change(agents.other, { managerId: users.other.id }).expect(404);
    await change(agents.manager, { managerId: users.manager.id }).expect(400);
    await change(agents.manager, { managerId: users.it.id }).expect(400);
    await change(agents.manager, { managerId: users.other.id, note: 'I’m out next week.' }).expect(201);
    await agents.manager.get(`/api/onboarding/applications/${sam.applicationId}`).set(headers).expect(404);
    const detail = (await agents.other.get(`/api/onboarding/applications/${sam.applicationId}`).set(headers).expect(200)).body;
    expect(detail.responsibleManager).toMatchObject({ id: users.other.id });
    expect(detail.managerChanges.map((row: Record<string, unknown>) => [row.reason, row.from, row.to, row.by, row.note])).toEqual([['CHANGED', 'Fictional manager', 'Fictional other', 'Fictional manager', 'I’m out next week.']]);
    expect(detail.managerOptions.map((row: { id: string }) => row.id).sort()).toEqual([users.admin.id, users.manager.id].sort());
    // The invitation and the unfinished IT setup move with it, so the setup notice reaches the new manager.
    expect((await db.query(`SELECT "managerId" FROM invitations WHERE id = $1`, [sam.invitationId]))[0].managerId).toBe(users.other.id);
    expect((await db.query(`SELECT "managerId" FROM it_onboarding_requests WHERE id = $1`, [sam.setupId]))[0].managerId).toBe(users.other.id);
    expect((await db.query(`SELECT event FROM application_activity WHERE "invitationId" = $1`, [sam.invitationId])).map((row: { event: string }) => row.event)).toEqual(['MANAGER_CHANGED']);
    // An administrator may hand over anyone's application.
    await change(agents.admin, { managerId: users.manager.id }).expect(201);
  });

  it('lets an administrator create an invitation another manager is responsible for; a manager only their own', async () => {
    const created = (await agents.admin.post('/api/onboarding/invitations').set(headers).send({ managerId: users.manager.id }).expect(201)).body;
    expect((await db.query(`SELECT i."managerId", a."assignedManagerId" FROM invitations i JOIN dispatcher_applications a ON a."invitationId" = i.id WHERE i.id = $1`, [created.id]))[0])
      .toEqual({ managerId: users.manager.id, assignedManagerId: users.manager.id });
    expect((await agents.manager.get('/api/onboarding/invitations').set(headers).expect(200)).body.map((row: { id: string }) => row.id)).toEqual([created.id]);
    await agents.manager.post('/api/onboarding/invitations').set(headers).send({ managerId: users.other.id }).expect(403);
    await agents.manager.post('/api/onboarding/invitations').set(headers).send({ managerId: users.manager.id }).expect(201);
    await agents.admin.post('/api/onboarding/invitations').set(headers).send({ managerId: users.it.id }).expect(400);
  });

  it('asks who takes over a manager’s open records before deactivating them, then moves them all together', async () => {
    await dispatcher('Unused', { status: 'INVITED' });
    // A revoked or expired invitation isn't open: it stays with them for the record.
    const revoked = await dispatcher('Revoked', { status: 'INVITED' });
    await db.query(`UPDATE invitations SET "revokedAt" = now() WHERE id = $1`, [revoked.invitationId]);
    await dispatcher('Draft', { status: 'DRAFT' });
    await dispatcher('Waiting', { status: 'CHANGES_REQUESTED' });
    const setup = await dispatcher('Setup', { setupDone: false });
    const finished = await dispatcher('Finished');
    await dispatcher('Rejected', { status: 'REJECTED' });
    expect((await agents.admin.get(`/api/users/${users.manager.id}/open-records`).set(headers).expect(200)).body).toEqual({ invitations: 1, applications: 1, changes: 1, itSetup: 1, removals: 0, leave: 0, forwarding: 0, total: 4 });
    await agents.manager.get(`/api/users/${users.manager.id}/open-records`).set(headers).expect(403);
    const refused = await agents.admin.patch(`/api/users/${users.manager.id}`).set(headers).send({ status: 'INACTIVE' }).expect(409);
    expect(refused.body.openRecords).toEqual({ invitations: 1, applications: 1, changes: 1, itSetup: 1, removals: 0, leave: 0, forwarding: 0, total: 4 });
    expect((await db.getRepository(User).findOneByOrFail({ id: users.manager.id })).status).toBe(UserStatus.ACTIVE);
    await agents.admin.patch(`/api/users/${users.manager.id}`).set(headers).send({ status: 'INACTIVE', handOverTo: users.manager.id }).expect(400);
    await agents.admin.patch(`/api/users/${users.manager.id}`).set(headers).send({ status: 'INACTIVE', handOverTo: users.it.id }).expect(400);
    const saved = (await agents.admin.patch(`/api/users/${users.manager.id}`).set(headers).send({ status: 'INACTIVE', handOverTo: users.other.id }).expect(200)).body;
    expect(saved).toMatchObject({ status: 'INACTIVE', handedOver: 4 });
    const owners = await db.query(`SELECT a.fields->>'lastName' AS name, a."assignedManagerId" = $1 AS moved FROM dispatcher_applications a ORDER BY 1`, [users.other.id]);
    expect(owners).toEqual([{ name: 'Draft', moved: true }, { name: 'Finished', moved: false }, { name: 'Rejected', moved: false }, { name: 'Revoked', moved: false }, { name: 'Setup', moved: true }, { name: 'Unused', moved: true }, { name: 'Waiting', moved: true }]);
    expect((await db.query(`SELECT "managerId" FROM it_onboarding_requests WHERE id = $1`, [setup.setupId]))[0].managerId).toBe(users.other.id);
    expect((await db.query(`SELECT "managerId" FROM it_onboarding_requests WHERE id = $1`, [finished.setupId]))[0].managerId).toBe(users.manager.id);
    expect((await db.query(`SELECT reason, note, "actorId" FROM application_manager_changes`)).every((row: { reason: string; note: string | null; actorId: string }) => row.reason === 'HANDED_OVER' && row.note === null && row.actorId === users.admin.id)).toBe(true);
    // Nothing open is left, so another change needs no hand-over.
    await agents.admin.patch(`/api/users/${users.other.id}`).set(headers).send({ role: 'IT_SPECIALIST' }).expect(409);
  });

  it('hands over open removals: the notice and forwarding follow, and IT is told only if forwarding was already started', async () => {
    const started = await dispatcher('Started'), untouched = await dispatcher('Untouched'), done = await dispatcher('Done');
    for (const person of [started, untouched, done]) await leave(person.memberId, { emailAfter: 'FORWARD' });
    const [startedRemoval, untouchedRemoval, doneRemoval] = await Promise.all([started, untouched, done].map(person => removalOf(person.memberId)));
    await agents.it.patch(`/api/it/removals/${startedRemoval.id}/tasks/GOOGLE_WORKSPACE`).set(headers).send({ version: startedRemoval.version, status: 'COMPLETED', emailDone: 'SUSPENDED' }).expect(200);
    await db.query(`UPDATE it_removal_requests SET "completedAt" = now(), "numberOutcome" = 'KEPT' WHERE id = $1`, [doneRemoval.id]);
    expect((await agents.admin.get(`/api/users/${users.manager.id}/open-records`).set(headers).expect(200)).body).toEqual({ invitations: 0, applications: 0, changes: 0, itSetup: 0, removals: 2, leave: 0, forwarding: 0, total: 2 });
    await agents.admin.patch(`/api/users/${users.manager.id}`).set(headers).send({ status: 'INACTIVE' }).expect(409);
    // Two open removals, and the finished one's forwarding follow-up (section 71 part B: finished here outside the API, so the
    // hand-over's catch-up makes it first) moves to the new manager too.
    expect((await agents.admin.patch(`/api/users/${users.manager.id}`).set(headers).send({ status: 'INACTIVE', handOverTo: users.other.id }).expect(200)).body.handedOver).toBe(3);
    expect(await db.query(`SELECT "forwardTo", "handedOverAt" IS NOT NULL AS moved FROM removal_follow_ups WHERE "removalId" = $1`, [doneRemoval.id])).toEqual([{ forwardTo: users.other.id, moved: true }]);
    const detail = (await agents.it.get(`/api/it/removals/${startedRemoval.id}`).set(headers).expect(200)).body;
    expect(detail.request).toMatchObject({ managerId: users.other.id, forwardTo: users.other.id, createdBy: users.manager.id, forwardToName: 'Fictional other', recordedByName: 'Fictional manager', version: startedRemoval.version + 2 });
    expect(detail.activity.at(-1)).toMatchObject({ event: 'MANAGER_HANDED_OVER', actorId: users.admin.id, metadata: { forwardChanged: true, forwardingStarted: true } });
    expect((await agents.it.get(`/api/it/removals/${untouchedRemoval.id}`).set(headers).expect(200)).body.activity.at(-1).metadata).toEqual({ forwardChanged: true, forwardingStarted: false });
    // A finished removal stays as it was.
    expect(await removalOf(done.memberId)).toMatchObject({ managerId: users.manager.id, forwardTo: users.manager.id });
    // The completion notice reaches whoever took over.
    let version = detail.request.version;
    for (const [key, body] of [['DISPATCH_GROUP', { status: 'COMPLETED' }], ['RINGCENTRAL', { status: 'COMPLETED', ringCentralOff: ['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'] }], ['BUSINESS_SOFTWARE', { status: 'COMPLETED' }], ['SHARED_PASSWORDS', { status: 'COMPLETED' }], ['EQUIPMENT', { status: 'NOT_NEEDED' }]] as const)
      version = (await agents.it.patch(`/api/it/removals/${startedRemoval.id}/tasks/${key}`).set(headers).send({ version, ...body }).expect(200)).body.request.version;
    expect((await db.query(`SELECT "recipientId" FROM portal_notifications WHERE "removalId" = $1`, [startedRemoval.id]))[0].recipientId).toBe(users.other.id);
  });

  it('refuses to make a manager being deactivated responsible: the check waits for the account change', async () => {
    const waiting = await dispatcher('Waiting', { status: 'SUBMITTED' });
    const runner = db.createQueryRunner(); await runner.connect(); await runner.startTransaction();
    await runner.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [users.other.id]);
    const change = agents.manager.post(`/api/onboarding/applications/${waiting.applicationId}/manager`).set(headers).send({ managerId: users.other.id }).then(response => response.status);
    await new Promise(resolve => setTimeout(resolve, 200));
    await runner.commitTransaction(); await runner.release();
    expect(await change).toBe(400);
    expect((await db.query(`SELECT "assignedManagerId" FROM dispatcher_applications WHERE id = $1`, [waiting.applicationId]))[0].assignedManagerId).toBe(users.manager.id);
  });

  it('says a team lead’s sign-in is off when a later last day keeps them here', async () => {
    const lee = await dispatcher('Lee');
    await supportOf(lee.memberId);
    const lead = await db.getRepository(User).save({ firstName: 'Lee', lastName: 'Lead', email: 'offboarding.lead@example.test', role: Role.TEAM_LEAD, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    await db.query(`UPDATE dispatch_members SET "accountUserId" = $1 WHERE id = $2`, [lead.id, lee.memberId]);
    const profile = async () => (await agents.manager.get(`/api/dispatch/members/${lee.memberId}`).set(headers).expect(200)).body;
    await leave(lee.memberId, { leftAt: ahead(12) });
    expect((await profile()).signInOff).toBe(false);
    await db.query(`UPDATE member_notices SET "lastDay" = '${addDays(usDay('earliest'), -2)}'`);
    await app.get(LeavingSweeper).run();
    await act(lee.memberId, 'last-day', { lastDay: ahead(14), reason: 'Staying two more weeks.' });
    expect(await profile()).toMatchObject({ signInOff: true, notice: { passed: false } });
    // Nothing turns it back on by itself; once an administrator does, the warning goes.
    expect((await db.getRepository(User).findOneByOrFail({ id: lead.id })).status).toBe(UserStatus.INACTIVE);
    await db.getRepository(User).update(lead.id, { status: UserStatus.ACTIVE });
    expect((await profile()).signInOff).toBe(false);
  });

  it('refuses a promotion request for a support on notice and leaves leaving dispatchers out of the support choices', async () => {
    const lee = await dispatcher('Lee'), other = await dispatcher('Other');
    const support = await supportOf(lee.memberId);
    const [team] = await db.query(`INSERT INTO teams (name,"nameKey","mcId","leadMemberId") SELECT 'Lee team','lee team',id,$1 FROM mcs LIMIT 1 RETURNING id`, [lee.memberId]);
    await db.query(`UPDATE member_assignments SET "teamId" = $1 WHERE "memberId" = $2`, [team.id, lee.memberId]);
    const leadUser = await db.getRepository(User).save({ firstName: 'Lee', lastName: 'Lead', email: 'offboarding.lead@example.test', role: Role.TEAM_LEAD, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    await db.query(`UPDATE dispatch_members SET "accountUserId" = $1 WHERE id = $2`, [leadUser.id, lee.memberId]);
    const leadAgent = request.agent(app.getHttpServer());
    await leadAgent.post('/api/auth/login').set(headers).send({ email: leadUser.email, password }).expect(200);
    await act(support, 'leave', { leftAt: ahead(5), reason: 'Moving away.' });
    const refused = await leadAgent.post('/api/team/promotions').set(headers).send({ supportId: support, reason: 'Ready to dispatch.' }).expect(409);
    expect(refused.body.message).toMatch(/leaving/);
    await leave(other.memberId, { leftAt: ahead(5) });
    const options = (await app.get(ReviewService).dispatcherOptions(null) as { id: string }[]).map(option => option.id);
    expect(options).toContain(lee.memberId); expect(options).not.toContain(other.memberId);
    // One already picked stays listed, marked, so the manager can see why it needs changing.
    expect(await app.get(ReviewService).dispatcherOptions(other.memberId)).toContainEqual(expect.objectContaining({ id: other.memberId, leaving: true }));
  });

  it('tells the manager on the application when IT setup was cancelled because the dispatcher left', async () => {
    const setup = await dispatcher('Setup', { setupDone: false });
    const view = async () => (await agents.manager.get(`/api/onboarding/applications/${setup.applicationId}`).set(headers).expect(200)).body.itOnboarding;
    expect((await view()).cancelledAt).toBeNull();
    await leave(setup.memberId);
    expect((await view()).cancelledAt).toEqual(expect.any(String));
  });

  it('records notice for a future last day: still Active, their people stay, and IT can plan but not finish', async () => {
    const taylor = await dispatcher('Taylor');
    const support = await supportOf(taylor.memberId);
    const lastDay = ahead(12);
    await leave(taylor.memberId, { leftAt: ahead(91) }, 400);
    await leave(taylor.memberId, { leftAt: lastDay, emailAfter: 'FORWARD' });
    await leave(taylor.memberId, { leftAt: ahead(5) }, 409);
    const member = (await agents.manager.get(`/api/dispatch/members/${taylor.memberId}`).set(headers).expect(200)).body;
    expect(member).toMatchObject({ status: 'ACTIVE', leftAt: null, notice: { lastDay, passed: false, recordedBy: 'Fictional manager' }, removal: { dueOn: lastDay, scheduled: true, done: 0, total: 6 } });
    expect(member.supports.map((row: { id: string }) => row.id)).toEqual([support]);
    expect(await alerts()).toEqual(['IT_REMOVAL_SCHEDULED']);
    const row = (await agents.manager.get('/api/dispatch/members').set(headers).expect(200)).body.items.find((item: { id: string }) => item.id === taylor.memberId);
    expect(row).toMatchObject({ status: 'ACTIVE', lastDay, lastDayPassed: false, driversToReassign: 0, supportsToReassign: 1, itRemoval: 'SCHEDULED' });
    // Nobody new is placed with someone leaving.
    await agents.manager.post(`/api/dispatch/members/${support}/reassign`).set(headers).send({ version: await version(support), dispatcherId: taylor.memberId, startedAt: usDay('earliest'), reason: 'Testing.' }).expect(409);
    // IT plans; nothing can be completed yet.
    const removal = await removalOf(taylor.memberId);
    let detail = (await agents.it.get(`/api/it/removals/${removal.id}`).set(headers).expect(200)).body;
    expect(detail.request.scheduled).toBe(true);
    const task = (key: string, body: Record<string, unknown>) => agents.it.patch(`/api/it/removals/${removal.id}/tasks/${key}`).set(headers).send({ version: detail.request.version, ...body });
    await task('GOOGLE_WORKSPACE', { status: 'COMPLETED' }).expect(400);
    await task('EQUIPMENT', { status: 'NOT_NEEDED' }).expect(400);
    // Nothing is archived or turned off while they work, so nothing is recorded as done either (section 40).
    await task('GOOGLE_WORKSPACE', { status: 'IN_PROGRESS', emailDone: 'DELETED' }).expect(400);
    await task('RINGCENTRAL', { status: 'IN_PROGRESS', ringCentralOff: ['SMS'] }).expect(400);
    detail = (await task('BUSINESS_SOFTWARE', { status: 'IN_PROGRESS', notes: 'Planning for the last day.' }).expect(200)).body;
    expect(detail.request).toMatchObject({ emailDone: null, ringCentralOff: [] });
    const list = (await agents.it.get('/api/it/tasks?view=scheduled').set(headers).expect(200)).body;
    expect(list.items.map((item: { name: string; scheduled: boolean; dueOn: string }) => [item.name, item.scheduled, item.dueOn])).toEqual([['Taylor Fictional', true, lastDay]]);
    expect(list.stats).toMatchObject({ scheduled: 1, nextScheduled: lastDay, removal: 0, removalsDue: 0 });
    expect((await agents.it.get('/api/it/tasks?view=removal').set(headers).expect(200)).body.total).toBe(0);
    expect((await db.query(`SELECT metadata FROM dispatch_events WHERE event = 'NOTICE_RECORDED'`))[0].metadata).toEqual({ itRemoval: true });
  });

  it('refuses a future last day during IT setup, but not for a support', async () => {
    const casey = await dispatcher('Casey', { setupDone: false });
    await leave(casey.memberId, { leftAt: ahead(5) }, 400);
    const [support] = await db.query(`INSERT INTO dispatch_members ("firstName","lastName",position,"joinedAt") VALUES ('Sky','Support','SUPPORT',now() - interval '3 days') RETURNING id`);
    await leave(support.id, { leftAt: ahead(5) });
    expect(await removalOf(support.id)).toBeUndefined();
    await act(support.id, 'remove-access', { reason: 'No accounts.' }, 400);
  });

  it('moves the last day with the checklist, and cancels a notice only while IT hasn’t started', async () => {
    const taylor = await dispatcher('Taylor');
    await leave(taylor.memberId, { leftAt: ahead(12) });
    await act(taylor.memberId, 'last-day', { lastDay: ahead(-1), reason: 'Earlier.' }, 400);
    await act(taylor.memberId, 'last-day', { lastDay: ahead(12), reason: 'The same.' }, 400);
    await act(taylor.memberId, 'last-day', { lastDay: ahead(19), reason: 'Handing over loads.' });
    const removal = await removalOf(taylor.memberId);
    expect(removal.dueOn).toBe(ahead(19));
    await act(taylor.memberId, 'cancel-notice', { reason: 'Accepted a counteroffer.' });
    const member = (await agents.manager.get(`/api/dispatch/members/${taylor.memberId}`).set(headers).expect(200)).body;
    expect(member).toMatchObject({ status: 'ACTIVE', notice: null, removal: null });
    expect(member.noticeHistory).toMatchObject([{ reason: 'Resigned for a job outside logistics.', cancelledBy: 'Fictional manager', cancelReason: 'Accepted a counteroffer.', changes: [{ from: ahead(12), to: ahead(19), reason: 'Handing over loads.' }] }]);
    expect((await agents.it.get('/api/it/tasks?view=scheduled').set(headers).expect(200)).body.total).toBe(0);
    await agents.it.patch(`/api/it/removals/${removal.id}/tasks/SMS`).set(headers).send({ version: removal.version + 1, status: 'IN_PROGRESS' }).expect(404);
    const again = (await agents.it.get(`/api/it/removals/${removal.id}`).set(headers).expect(200)).body;
    await agents.it.patch(`/api/it/removals/${removal.id}/tasks/EQUIPMENT`).set(headers).send({ version: again.request.version, status: 'IN_PROGRESS' }).expect(409);
    await act(taylor.memberId, 'cancel-notice', { reason: 'Twice.' }, 409);
    // A second notice is a new one; once IT has started, it can't be cancelled from here.
    await leave(taylor.memberId, { leftAt: ahead(30) });
    const open = (await db.query(`SELECT id, version FROM it_removal_requests WHERE "memberId" = $1 AND "cancelledAt" IS NULL`, [taylor.memberId]))[0];
    expect(open.id).not.toBe(removal.id);
    await agents.it.patch(`/api/it/removals/${open.id}/tasks/DISPATCH_GROUP`).set(headers).send({ version: open.version, status: 'IN_PROGRESS' }).expect(200);
    await act(taylor.memberId, 'cancel-notice', { reason: 'Too late.' }, 409);
  });

  it('removes access now on request: due today, IT alerted, a team lead’s sign-in off, without waiting for reassignment', async () => {
    const lee = await dispatcher('Lee');
    await supportOf(lee.memberId);
    const lead = await db.getRepository(User).save({ firstName: 'Lee', lastName: 'Lead', email: 'offboarding.lead@example.test', role: Role.TEAM_LEAD, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    await db.query(`UPDATE dispatch_members SET "accountUserId" = $1 WHERE id = $2`, [lead.id, lee.memberId]);
    await leave(lee.memberId, { leftAt: ahead(12) });
    expect((await db.getRepository(User).findOneByOrFail({ id: lead.id })).status).toBe(UserStatus.ACTIVE);
    await act(lee.memberId, 'remove-access', { reason: 'Asked to stop work immediately.' });
    expect((await db.getRepository(User).findOneByOrFail({ id: lead.id })).status).toBe(UserStatus.INACTIVE);
    const removal = await removalOf(lee.memberId);
    expect(removal).toMatchObject({ dueOn: usDay('latest'), removeNowReason: 'Asked to stop work immediately.' });
    // The team lead's sign-in to turn off reaches IT people too, since IT's group isn't linked here (2026-12-09).
    expect(await alerts()).toEqual(['IT_REMOVAL_SCHEDULED', 'IT_SIGN_IN_WAITING', 'IT_REMOVAL_NOW']);
    await act(lee.memberId, 'remove-access', { reason: 'Twice.' }, 409);
    await act(lee.memberId, 'cancel-notice', { reason: 'Too late.' }, 409);
    // The last day stays, and IT can finish now.
    expect((await agents.manager.get(`/api/dispatch/members/${lee.memberId}`).set(headers).expect(200)).body).toMatchObject({ status: 'ACTIVE', notice: { lastDay: ahead(12) }, removal: { scheduled: false } });
    await agents.it.patch(`/api/it/removals/${removal.id}/tasks/GOOGLE_WORKSPACE`).set(headers).send({ version: removal.version, status: 'COMPLETED', emailDone: 'ARCHIVED' }).expect(200);
    expect((await agents.it.get('/api/it/tasks?view=removal').set(headers).expect(200)).body.total).toBe(1);
  });

  it('runs the last day: alerts IT once, waits for reassignment to mark them as left, and dates it their last day', async () => {
    const taylor = await dispatcher('Taylor');
    const support = await supportOf(taylor.memberId);
    const lead = await db.getRepository(User).save({ firstName: 'Taylor', lastName: 'Lead', email: 'offboarding.lead@example.test', role: Role.TEAM_LEAD, status: UserStatus.ACTIVE, passwordHash: await hashPassword(password) });
    await db.query(`UPDATE dispatch_members SET "accountUserId" = $1 WHERE id = $2`, [lead.id, taylor.memberId]);
    await leave(taylor.memberId, { leftAt: ahead(12) });
    const sweeper = app.get(LeavingSweeper);
    // Not yet: nothing happens.
    expect(await sweeper.run()).toEqual({ alerted: 0, left: 0, failed: 0, started: 0, returned: 0, rehired: 0 });
    // The day has begun in the US: IT is alerted once; they aren't gone until the day has ended everywhere.
    await db.query(`UPDATE member_notices SET "lastDay" = $1; UPDATE it_removal_requests SET "dueOn" = $1`.replace(/\$1/g, `'${usDay('latest')}'`));
    expect(await sweeper.run()).toEqual({ alerted: 1, left: 0, failed: 0, started: 0, returned: 0, rehired: 0 });
    expect(await sweeper.run()).toEqual({ alerted: 0, left: 0, failed: 0, started: 0, returned: 0, rehired: 0 });
    expect(await alerts()).toEqual(['IT_REMOVAL_SCHEDULED', 'IT_SIGN_IN_WAITING', 'IT_REMOVAL_DUE']);
    expect((await db.getRepository(User).findOneByOrFail({ id: lead.id })).status).toBe(UserStatus.ACTIVE);
    // The day has passed with a support still assigned: the record waits, the sign-in doesn't.
    const past = addDays(usDay('earliest'), -2);
    await db.query(`UPDATE member_notices SET "lastDay" = '${past}'`);
    expect(await sweeper.run()).toEqual({ alerted: 0, left: 0, failed: 0, started: 0, returned: 0, rehired: 0 });
    expect((await db.getRepository(User).findOneByOrFail({ id: lead.id })).status).toBe(UserStatus.INACTIVE);
    expect((await agents.manager.get(`/api/dispatch/members/${taylor.memberId}`).set(headers).expect(200)).body).toMatchObject({ status: 'ACTIVE', notice: { passed: true } });
    await act(taylor.memberId, 'cancel-notice', { reason: 'Too late.' }, 409);
    // Reassigned: the next run marks them as left, dated their last day, with the reason given.
    await db.query(`UPDATE member_support_links SET "endedAt" = now() WHERE "supportId" = $1`, [support]);
    expect(await sweeper.run()).toEqual({ alerted: 0, left: 1, failed: 0, started: 0, returned: 0, rehired: 0 });
    const member = (await agents.manager.get(`/api/dispatch/members/${taylor.memberId}`).set(headers).expect(200)).body;
    expect(member).toMatchObject({ status: 'LEFT', leftReason: 'Resigned for a job outside logistics.', notice: null, leftBy: 'Fictional manager' });
    expect(member.leftAt.slice(0, 10)).toBe(past);
    expect((await db.query(`SELECT metadata FROM dispatch_events WHERE event = 'MEMBER_LEFT'`))[0].metadata).toMatchObject({ itRemoval: true });
    expect(await sweeper.run()).toEqual({ alerted: 0, left: 0, failed: 0, started: 0, returned: 0, rehired: 0 });
  });

  it('gives a forwarding rule set by hand a dated follow-up after the removal: Needs you from its day, ticked once, moved in a hand-over (section 71 part B)', async () => {
    const taylor = await dispatcher('Taylor'), sky = await dispatcher('Sky'), casey = await dispatcher('Casey');
    await leave(taylor.memberId, { emailAfter: 'FORWARD', emailAction: 'ARCHIVE' });
    await leave(sky.memberId, { emailAfter: 'FORWARD', emailAction: 'ARCHIVE' });
    await leave(casey.memberId, { emailAfter: 'SUSPEND', emailAction: 'ARCHIVE' });
    /** Every task but Equipment done, then Equipment through the route, so the removal finishes as IT finishes it. */
    const finish = async (memberId: string) => {
      const removal = await removalOf(memberId);
      await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key <> 'EQUIPMENT'`, [removal.id]);
      await db.query(`UPDATE it_removal_requests SET "emailDone" = 'ARCHIVED', "ringCentralOff" = '{USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING}' WHERE id = $1`, [removal.id]);
      return (await agents.it.patch(`/api/it/removals/${removal.id}/tasks/EQUIPMENT`).set(headers).send({ version: removal.version, status: 'NOT_NEEDED' }).expect(200)).body;
    };
    const detail = await finish(taylor.memberId);
    expect(detail.request.completedAt).not.toBeNull();
    const dueOn = (await db.query(`SELECT ("dueOn" + 30)::text AS due FROM it_removal_requests WHERE id = $1`, [detail.request.id]))[0].due;
    expect(detail.followUps).toEqual([expect.objectContaining({ kind: 'REMOVE_FORWARDING', email: detail.request.profile.companyEmail, dueOn, due: false, forwardToName: 'Fictional manager', doneAt: null, returnedAt: null, handedOverAt: null, version: 1 })]);
    // Without forwarding there's nothing to remove later.
    expect((await finish(casey.memberId)).followUps).toEqual([]);
    // Not in Needs you or the sidebar count before its day.
    const needs = async () => (await agents.it.get('/api/it/tasks/needs-you').set(headers).expect(200)).body.followUps;
    const before = await app.get(ItService).openCount(users.it);
    expect(await needs()).toEqual([]);
    await db.query(`UPDATE removal_follow_ups SET "dueOn" = CURRENT_DATE - 1`);
    expect(await needs()).toEqual([expect.objectContaining({ removalId: detail.request.id, name: 'Taylor Fictional', due: true })]);
    expect(await app.get(ItService).openCount(users.it)).toBe(before + 1);
    // Ticked by IT or an administrator, once, against the version shown; a manager can't.
    const followUp = detail.followUps[0];
    const done = (body: Record<string, unknown>, agent = agents.it) => agent.post(`/api/it/removals/${detail.request.id}/follow-ups/${followUp.id}/done`).set(headers).send(body);
    await done({ version: 1 }, agents.manager).expect(403);
    await done({ version: 7 }).expect(409);
    await done({}).expect(400);
    expect((await done({ version: 1 }).expect(200)).body).toEqual([expect.objectContaining({ id: followUp.id, doneByName: 'Fictional it', version: 2 })]);
    // Pressed again by the same person after an answer that never arrived: saved, so 200; anyone else is told it's done.
    expect((await done({ version: 1 }).expect(200)).body).toEqual([expect.objectContaining({ id: followUp.id, version: 2 })]);
    expect((await done({ version: 1 }, agents.admin).expect(409)).body.message).toMatch(/already marked/);
    expect((await done({ version: 2 }).expect(409)).body.message).toMatch(/already marked/);
    expect(await needs()).toEqual([]);
    expect((await db.query(`SELECT metadata FROM it_removal_activity WHERE event = 'FOLLOW_UP_DONE' AND "requestId" = $1`, [detail.request.id]))[0].metadata).toEqual({ kind: 'REMOVE_FORWARDING' });
    // A manager whose leaver's mail still goes to them hands it over with their account: the rule is changed to the new person.
    const skyRemoval = (await finish(sky.memberId)).request;
    expect((await agents.admin.get(`/api/users/${users.manager.id}/open-records`).set(headers).expect(200)).body).toMatchObject({ removals: 0, forwarding: 1, total: 1 });
    await agents.admin.patch(`/api/users/${users.manager.id}`).set(headers).send({ status: 'INACTIVE' }).expect(409);
    expect((await agents.admin.patch(`/api/users/${users.manager.id}`).set(headers).send({ status: 'INACTIVE', handOverTo: users.other.id }).expect(200)).body.handedOver).toBe(1);
    const moved = (await agents.it.get(`/api/it/removals/${skyRemoval.id}`).set(headers).expect(200)).body;
    expect(moved.followUps).toEqual([expect.objectContaining({ forwardToName: 'Fictional other', handedOverAt: expect.any(String), version: 2 })]);
    expect(moved.activity.at(-1)).toMatchObject({ event: 'FOLLOW_UP_HANDED_OVER', actorId: users.admin.id, metadata: { kind: 'REMOVE_FORWARDING' } });
    // The finished removal itself stays as it was.
    expect(await removalOf(sky.memberId)).toMatchObject({ managerId: users.manager.id, forwardTo: users.manager.id });
    // A removal finished before follow-ups existed (or by an older API during a deploy) gets one by the catch-up, once, while its 30 days last.
    await db.query(`DELETE FROM removal_follow_ups WHERE "removalId" = $1`, [skyRemoval.id]);
    await catchUpFollowUps(db.manager); await catchUpFollowUps(db.manager);
    expect(await db.query(`SELECT "removalId", "forwardTo" FROM removal_follow_ups WHERE "removalId" <> $1`, [detail.request.id])).toEqual([{ removalId: skyRemoval.id, forwardTo: users.manager.id }]);
    await db.query(`DELETE FROM removal_follow_ups WHERE "removalId" = $1`, [skyRemoval.id]);
    await db.query(`UPDATE it_removal_requests SET "dueOn" = "dueOn" - 31 WHERE id = $1`, [skyRemoval.id]);
    await catchUpFollowUps(db.manager);
    expect(await db.query(`SELECT 1 FROM removal_follow_ups WHERE "removalId" = $1`, [skyRemoval.id])).toEqual([]);
  });

  // Versions, concurrency and refusals (review log check 2; helpers in contracts.ts).
  contract('IT checklists: a setup step or a removal step saved from an older version is refused and changes nothing', async () => {
    const jordan = await dispatcher('Jordan', { setupDone: false });
    const setupUrl = `/api/it/onboarding/${jordan.setupId}`;
    const setupVersion = (await agents.it.get(setupUrl).set(headers).expect(200)).body.request.version as number;
    await agents.it.patch(`${setupUrl}/tasks/SMS`).set(headers).send({ version: setupVersion, status: 'IN_PROGRESS' }).expect(200);
    const setup = async () => (await agents.it.get(setupUrl).set(headers).expect(200)).body as unknown;
    await expectStaleVersion(() => agents.it.patch(`${setupUrl}/tasks/SMS`).set(headers).send({ version: setupVersion, status: 'COMPLETED' }), setup);
    await expectStaleVersion(() => agents.it.patch(`${setupUrl}/tasks/EQUIPMENT`).set(headers).send({ version: setupVersion, status: 'BLOCKED', notes: 'From an older tab' }), setup);

    const riley = await dispatcher('Riley');
    await leave(riley.memberId, { emailAfter: 'SUSPEND' });
    const removalUrl = `/api/it/removals/${(await removalOf(riley.memberId)).id}`;
    const removalVersion = (await agents.it.get(removalUrl).set(headers).expect(200)).body.request.version as number;
    await agents.it.patch(`${removalUrl}/tasks/EQUIPMENT`).set(headers).send({ version: removalVersion, status: 'NOT_NEEDED' }).expect(200);
    const removal = async () => (await agents.it.get(removalUrl).set(headers).expect(200)).body as unknown;
    await expectStaleVersion(() => agents.it.patch(`${removalUrl}/tasks/EQUIPMENT`).set(headers).send({ version: removalVersion, status: 'COMPLETED' }), removal);
    await expectStaleVersion(() => agents.it.patch(`${removalUrl}/tasks/SHARED_PASSWORDS`).set(headers).send({ version: removalVersion, status: 'COMPLETED' }), removal);
  });

  it('refuses to roll back while offboarding or hand-over history exists', async () => {
    const taylor = await dispatcher('Taylor');
    await leave(taylor.memberId);
    // RemovalFollowUps (section 71 part B) refuses while a follow-up is recorded.
    await db.query(`INSERT INTO removal_follow_ups ("removalId", kind, email, "dueOn") VALUES ($1, 'REMOVE_FORWARDING', 'taylor.rollback@example.test', CURRENT_DATE)`, [(await removalOf(taylor.memberId)).id]);
    await expect(undoTo(db, 'HelpKeywords1793680000000')).rejects.toThrow('removal follow-ups');
    await db.query('DELETE FROM removal_follow_ups');
    await undoTo(db, 'GoogleChecks1793610000000'); // every newer migration, with nothing recorded
    // GoogleChecks refuses while company mailbox history is recorded.
    await db.query(`INSERT INTO list_events (list, "itemId", event, metadata) VALUES ('COMPANY_MAILBOX', gen_random_uuid(), 'CREATED', '{"kind":"EMAIL"}')`);
    await expect(db.undoLastMigration()).rejects.toThrow('company mailbox history');
    await db.query(`DELETE FROM list_events WHERE list = 'COMPANY_MAILBOX'`);
    await db.undoLastMigration(); // GoogleChecks, with nothing recorded
    await db.undoLastMigration(); // ClaudeIgnores, with nothing ignored here
    // A changed IT target refuses by its value, even in a row whose version says otherwise (a re-created row starts at 0).
    await db.query(`UPDATE it_targets SET "setupDays" = 5, version = 1, "updatedAt" = NULL`);
    await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`UPDATE it_targets SET "setupDays" = 3`);
    await db.undoLastMigration(); // AdminItPart2, with nothing recorded
    await db.query(`UPDATE users SET emergency = false; DELETE FROM notification_deliveries WHERE kind = 'EMERGENCY_SIGN_IN'`); await db.undoLastMigration(); // EmergencyAdministrator, with none marked
    await db.query(`DELETE FROM notification_deliveries WHERE kind IN ('IT_SIGN_IN_WAITING','IT_ACCOUNT_WAITING','IT_REMOVAL_OVERDUE','IT_OVERDUE_TO_GM'); DELETE FROM it_overdue_runs`); await db.undoLastMigration(); // ItPeopleAlerts, with its alerts removed
    await db.undoLastMigration(); // ClaimLanguages, with nothing learned here
    await db.undoLastMigration(); // LeavingReasons, with no leaving reasons here

    await db.undoLastMigration(); // ClaimGroupReturns, with nothing recorded here

    await db.undoLastMigration(); // ClaimKeywordsClaude, with nothing recorded here
    await db.undoLastMigration(); // SafetyNotices, with no Safety notices here
    await db.undoLastMigration(); // ClaimMessageRetry, with nothing here
    await db.undoLastMigration(); // ClaimVideos, with nothing here
    await db.undoLastMigration(); // ClaimHelper, with nothing here
    await db.undoLastMigration(); // TelegramPollBot, with nothing here
    await db.undoLastMigration(); // InsuranceFollowUps, with none here
    await clearTables(db, 'TRUNCATE claim_chats CASCADE'); await db.undoLastMigration(); // ClaimReports, with no claim groups here
    await db.undoLastMigration(); // InsuranceClaims, with no claims or documents here
    await db.undoLastMigration(); // GeneralManager, with no GM here
    await db.undoLastMigration(); // LoadBoardsConnected, with none here
    await db.undoLastMigration(); // NameChanges, with none here

    await db.undoLastMigration(); // OtherNamePlaces, with none here
    await db.undoLastMigration(); // RetiredAccounts, with none here
    await db.undoLastMigration(); // BringBack, with none here

    await db.undoLastMigration(); // LeavingEmailRingCentral, with none here
    await db.undoLastMigration(); // ViewAccess, with none here
    await db.undoLastMigration(); // CompleteHistory, with none here
    await db.undoLastMigration(); // LoadBoardNamesPerProvider, with none here
    await db.undoLastMigration(); // TeamAnnouncements, with none here
    await db.undoLastMigration(); // CompanyAccountNotes, with none here
    await db.undoLastMigration(); // SharedAccounts, with none here
    await db.undoLastMigration(); // RetentionJob, with none here
    await db.undoLastMigration(); // TelegramGroups, with none here
    await db.undoLastMigration(); // LeaveCovers, with none here
    await db.undoLastMigration(); // HandPhotos, with none here
    await db.undoLastMigration(); // AccountRequests, with none here
    await db.undoLastMigration(); // CompanyAccounts, with none here
    await db.undoLastMigration(); // LoadBoardSeats, with no real accounts here
    await db.undoLastMigration(); // LeftAndNames, with none here
    await db.undoLastMigration(); // MembersExported, with none here
    await db.undoLastMigration(); // RoadReady, with none here

    await db.undoLastMigration(); // ExistingDrivers, with none here

    await db.undoLastMigration(); // Units, with none here

    await db.undoLastMigration(); // LicenseRules, with none here

    await db.undoLastMigration(); // TrustedDevicesPaperScans, with none here
    await db.undoLastMigration(); // MemberLeave, with none here
    await db.undoLastMigration(); // DetailCorrections, with none here
    await db.undoLastMigration(); // AlreadyHere, with none here
    await db.undoLastMigration(); // SupportItSetup, with none here
    await db.undoLastMigration(); // NewAuthenticator, with none here
    await db.undoLastMigration(); // SafetyReminders, with none here
    await db.undoLastMigration(); // NoticeLetters, with none here
    await db.undoLastMigration(); // DocumentRenewals, with none here
    await db.undoLastMigration(); // OwnerOperatorTrucks, with none here
    await db.undoLastMigration(); // DriverIncidents, with none here
    await db.undoLastMigration(); // DriverTesting, with none here
    await db.undoLastMigration(); // DriverAnnualReviews, with none here
    await db.undoLastMigration(); // DriverLeft, with none here
    await db.undoLastMigration(); // TeamLeadSignIns, with none here

    await db.undoLastMigration(); // WholeTeamSupports, with none here
    await db.undoLastMigration(); // AccountDetails, with none here
    await db.undoLastMigration(); // SupportTypes, with none here
    await db.undoLastMigration(); // DocumentAmericanName, with none here
    await db.undoLastMigration(); // MissingDetails, with none here
    await db.undoLastMigration(); // DocumentFields, with none placed here
    await db.undoLastMigration(); // ExistingDispatchers, with none added here
    expect((await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name).toBe('DispatcherOffboarding1792950000000');
    await expect(db.undoLastMigration()).rejects.toThrow('Cannot discard dispatcher offboarding or manager hand-over history');
    await db.query(`DELETE FROM portal_notifications WHERE "removalId" IS NOT NULL; DELETE FROM notification_deliveries WHERE kind LIKE 'IT_REMOVAL%'; DELETE FROM member_notices; DELETE FROM it_removal_activity; DELETE FROM it_removal_tasks; DELETE FROM it_removal_requests; DELETE FROM application_manager_changes; UPDATE it_onboarding_requests SET "cancelledAt" = NULL; UPDATE dispatch_members SET "leftReason" = NULL`);
    try { await db.undoLastMigration(); expect((await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name).toBe('DriverHistory1792940000000'); }
    finally { await db.runMigrations(); }
  });
});
