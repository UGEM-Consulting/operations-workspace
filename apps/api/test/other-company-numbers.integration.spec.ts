import { addDays, usDay } from '../src/modules/safety/screening-rules';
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
import { ItModule } from '../src/modules/it/it.module';
import { WorkspaceModule } from '../src/modules/workspace/workspace.module';
import { DispatchModule } from '../src/modules/dispatch/dispatch.module';
import { LoadBoardsModule } from '../src/modules/load-boards/load-boards.module';
import { CompanyAccountsModule } from '../src/modules/company-accounts/company-accounts.module';
import { refreshRemovalSharing } from '../src/modules/dispatch/shared-accounts';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'manager' | 'it' | 'safety';
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- answers are read by field, as the page reads them
type Row = Record<string, any>;
const OFF = ['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'];
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

// Section 95, slice 2 (approved Dec 24, 2026): a leaver's numbers at other companies, each with its own record on IT's removal.
integration('A leaver’s numbers at other companies (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  beforeAll(async () => {
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, ItModule, WorkspaceModule, DispatchModule, LoadBoardsModule, CompanyAccountsModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.listen(0, '127.0.0.1');
  }, 30000);
  beforeEach(async () => {
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, invitations, mcs, job_titles, dispatch_events, dispatch_members, teams, member_assignments, notification_deliveries, it_removal_requests, list_events, it_account_requests CASCADE');
    await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey", placeholder) VALUES ('DAT', 'DAT account not recorded', 'dat account not recorded', true), ('TRUCKSTOP', 'Truckstop account not recorded', 'truckstop account not recorded', true) ON CONFLICT DO NOTHING`);
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['manager', Role.DISPATCHER_MANAGER], ['it', Role.IT_SPECIALIST], ['safety', Role.SAFETY_MANAGER]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: key, email: `numbers.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
    }
    await db.query(`INSERT INTO mcs (name,"nameKey") VALUES ('Northwind Freight','northwind freight')`);
    await db.query(`INSERT INTO job_titles (name,"nameKey") VALUES ('Dispatcher','dispatcher')`);
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE invitations, mcs, dispatch_events, it_removal_requests, users, list_events, it_account_requests CASCADE'); await db.destroy(); } });

  const MAIN = '+15555550100', HARBOR = '+15555550101', RIDGE = '+15555550102', FIRST = 'Tick each one turned off first: the user, SMS, and inbound and outbound call recording.', RECORD = 'Record each number at other companies first. Reload if you don’t see them.';
  const person = async (name: string, extra: Row = {}) => (await agents.manager.post('/api/dispatch/existing/add').set(headers).send({ rows: [{ row: 2, firstName: name, lastName: 'Hart', mc: 'Northwind Freight', team: '', jobTitle: 'Dispatcher', startedOn: '2024-03-04', personalEmail: `${name.toLowerCase()}.home@example.test`, ...extra }] }).expect(201)).body.members[0].id as string;
  const account = async (memberId: string, name: string, number: string | null, email: string | null = null) => (await db.query(`INSERT INTO member_company_accounts ("memberId", "companyName", "companyEmail", "ringCentralNumber", status) VALUES ($1, $2, $3, $4, 'ACTIVE') RETURNING id`, [memberId, name, email, number]))[0].id as string;
  const memberVersion = async (id: string) => (await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [id]))[0].version as number;
  const leave = async (memberId: string, extra: Row = {}) => {
    await agents.manager.post(`/api/dispatch/members/${memberId}/leave`).set(headers).send({ version: await memberVersion(memberId), leftAt: usDay('latest'), reason: 'Resigned for a job outside logistics.', ...extra }).expect(201);
    return (await db.query(`SELECT id FROM it_removal_requests WHERE "memberId" = $1 AND "cancelledAt" IS NULL`, [memberId]))[0].id as string;
  };
  const detail = async (id: string) => (await agents.it.get(`/api/it/removals/${id}`).set(headers).expect(200)).body as Row;
  const version = async (id: string) => (await detail(id)).request.version as number;
  const record = async (id: string, accountId: string, ringCentralOff: string[], extra: Row = {}, agent: Agent = agents.it) => agent.patch(`/api/it/removals/${id}/numbers/${accountId}`).set(headers).send({ version: await version(id), ringCentralOff, ...extra });
  const step = async (id: string, body: Row, key = 'RINGCENTRAL') => agents.it.patch(`/api/it/removals/${id}/tasks/${key}`).set(headers).send({ version: await version(id), ...body });
  const correct = async (accountId: string, body: Row) => { const [{ version: at }] = await db.query(`SELECT version FROM member_company_accounts WHERE id = $1`, [accountId]); await agents.it.patch(`/api/company-accounts/${accountId}`).set(headers).send({ version: at, ...body }).expect(200); };
  const share = (memberId: string, ownerId: string, value: string) => db.query(`INSERT INTO member_shared_accounts ("memberId", "ownerMemberId", kind, value, "createdBy") VALUES ($1, $2, 'RINGCENTRAL', $3, $4)`, [memberId, ownerId, value, users.it.id]);
  const rowOf = (body: Row, id: string) => body.otherNumbers.find((item: Row) => item.id === id) as Row;
  const statusOf = (body: Row) => body.tasks.find((task: Row) => task.key === 'RINGCENTRAL').status as string;
  const states = async (memberId: string) => (await db.query(`SELECT "companyEmail" AS email, "ringCentralNumber" AS number, status FROM member_company_accounts WHERE "memberId" = $1 ORDER BY 1 NULLS LAST, 2`, [memberId]) as Row[]).map(row => [row.email, row.number, row.status]);
  const options = async (memberId: string) => (await agents.manager.get(`/api/dispatch/members/${memberId}/bring-back`).set(headers).expect(200)).body.undo as Row;
  const undo = async (memberId: string) => agents.manager.post(`/api/dispatch/members/${memberId}/undo-leaving`).set(headers).send({ version: await memberVersion(memberId), reason: 'Marked as left by mistake.' });
  /** Finishes a removal whose RingCentral step is as the test left it: the others by hand in the database, the last by the API. */
  const finish = async (id: string) => {
    await db.query(`UPDATE it_removal_requests SET "emailDone" = 'ARCHIVED' WHERE id = $1`, [id]);
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key NOT IN ('EQUIPMENT', 'RINGCENTRAL')`, [id]);
    expect((await step(id, { status: 'NOT_NEEDED' }, 'EQUIPMENT')).body.request.completedAt).not.toBeNull();
  };
  /** Casey: the main number, one at Harbor Line and one at Ridgeline Haulage. */
  const casey = async (extra: Row = {}) => { const memberId = await person('Casey', { ringCentralNumber: MAIN }), harbor = await account(memberId, 'Harbor Line', HARBOR), ridge = await account(memberId, 'Ridgeline Haulage', RIDGE); return { memberId, harbor, ridge, id: await leave(memberId, extra) }; };

  it('records each number on its own, some now and the rest later, and completes the step only when every one is', async () => {
    const { id, harbor, ridge } = await casey(), before = await detail(id);
    expect(before.otherNumbers).toEqual([expect.objectContaining({ id: harbor, company: 'Harbor Line', number: HARBOR, kept: false, usedBy: [], off: [], done: null, before: false }), expect.objectContaining({ id: ridge, off: [], done: null })]);
    expect(before.numbersLeft).toEqual({ main: true, others: [harbor, ridge] });
    const some = (await record(id, harbor, ['SMS', 'USER', 'SMS'])).body;
    expect(rowOf(some, harbor)).toMatchObject({ off: ['USER', 'SMS'], done: { byName: 'Fictional it' } });
    // Recording never completes the step, says nothing about the main number, and one saved in part is still to record.
    expect([statusOf(some), some.request.ringCentralOff, some.numbersLeft]).toEqual(['IN_PROGRESS', [], { main: true, others: [harbor, ridge] }]);
    expect((await record(id, harbor, OFF)).body.numbersLeft.others).toEqual([ridge]);
    // The main number first, then the others, in the API's own words; nothing is kept from a refused save.
    expect((await step(id, { status: 'COMPLETED', ringCentralOff: ['USER'] })).body.message).toBe(FIRST);
    const early = await step(id, { status: 'COMPLETED', ringCentralOff: OFF });
    expect([early.status, early.body.message, early.body.reason]).toEqual([409, RECORD, 'RELOAD']);
    expect((await detail(id)).request.ringCentralOff).toEqual([]);
    // A page from before the ticks completes it another way, and is stopped too.
    expect((await step(id, { status: 'COMPLETED', numberOutcome: 'KEPT' })).body.message).toBe(RECORD);
    const all = (await record(id, ridge, OFF)).body;
    expect([statusOf(all), all.numbersLeft]).toEqual(['IN_PROGRESS', { main: true, others: [] }]);
    const done = (await step(id, { status: 'COMPLETED', ringCentralOff: OFF })).body;
    expect([statusOf(done), done.numbersLeft]).toEqual(['COMPLETED', { main: false, others: [] }]);
    // Nothing more is recorded while it stays completed; opened again, a record can change and an empty one opens its row.
    expect((await record(id, harbor, [])).body.reason).toBe('RELOAD');
    await step(id, { status: 'IN_PROGRESS' });
    const open = (await record(id, harbor, [])).body;
    expect(rowOf(open, harbor)).toMatchObject({ off: [], done: null }); expect(open.numbersLeft).toEqual({ main: false, others: [harbor] });
    // The history keeps the company and the parts, never the number; the same record twice is one entry.
    await record(id, harbor, []);
    const events = await db.query(`SELECT metadata FROM it_removal_activity WHERE "requestId" = $1 AND event = 'OTHER_NUMBER_OFF' ORDER BY "createdAt"`, [id]) as { metadata: Row }[];
    expect(events.map(row => [row.metadata.company, row.metadata.ringCentralOff])).toEqual([['Harbor Line', 'USER,SMS'], ['Harbor Line', OFF.join(',')], ['Ridgeline Haulage', OFF.join(',')], ['Harbor Line', '']]);
    // Without the account ids: a random id can hold 555 too.
    expect(JSON.stringify(events, (key, value) => key === 'accountId' ? undefined : value)).not.toContain('555');
  });

  it('refuses who may not, what isn’t on this removal, and what isn’t due, open or up to date', async () => {
    const { id, harbor } = await casey(), blake = await person('Blake'), theirs = await account(blake, 'Harbor Line', '+15555550177'), email = await account(blake, 'Blue Mesa', null, 'blake@mesa.example.test');
    for (const agent of [agents.manager, agents.safety]) expect((await agent.patch(`/api/it/removals/${id}/numbers/${harbor}`).set(headers).send({ version: 0, ringCentralOff: OFF })).status).toBe(403);
    for (const other of [theirs, email]) expect((await record(id, other, OFF)).status).toBe(404);
    for (const body of [{ ringCentralOff: ['FAX'] }, { ringCentralOff: [...OFF, 'USER'] }, { ringCentralOff: undefined }]) expect((await record(id, harbor, OFF, body)).status).toBe(400);
    const stale = await record(id, harbor, OFF, { version: 99 });
    expect([stale.status, stale.body.reason]).toEqual([409, 'RELOAD']);
    // Before their last day nothing is recorded as done.
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $2 WHERE id = $1`, [id, addDays(usDay('latest'), 5)]);
    expect((await record(id, harbor, OFF)).body.message).toBe('They’re still working: record what you did from their last day.');
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $2, "cancelledAt" = now() WHERE id = $1`, [id, usDay('latest')]);
    expect((await record(id, harbor, OFF)).body.message).toBe('This removal was cancelled: the dispatcher is staying.');
    await db.query(`UPDATE it_removal_requests SET "cancelledAt" = NULL, "completedAt" = now(), "ringCentralOff" = $2 WHERE id = $1`, [id, OFF]);
    expect((await record(id, harbor, OFF)).body.message).toBe('This removal is finished and cannot be changed.');
    expect(rowOf(await detail(id), harbor).off).toEqual([]);
  });

  it('a corrected number is recorded again, and only that one; one opened again too', async () => {
    const { id, harbor, ridge } = await casey();
    await record(id, harbor, OFF); await record(id, ridge, OFF); await step(id, { status: 'COMPLETED', ringCentralOff: OFF });
    await correct(harbor, { ringCentralNumber: '+1 555 555 0111' });
    const after = await detail(id);
    expect([statusOf(after), rowOf(after, harbor).off, rowOf(after, ridge).off, after.request.ringCentralOff]).toEqual(['PENDING', [], OFF, OFF]);
    expect(after.numbersLeft).toEqual({ main: false, others: [harbor] });
    await record(id, harbor, OFF); expect((await step(id, { status: 'COMPLETED', ringCentralOff: OFF })).status).toBe(200);
    // A name or an extension says nothing about the number.
    await correct(harbor, { ringCentralExtension: '14' });
    expect(statusOf(await detail(id))).toBe('COMPLETED');
    // Closed by hand it leaves the list; opened again, what was recorded before no longer stands.
    await correct(harbor, { status: 'CLOSED', closedOn: usDay('latest') });
    expect((await detail(id)).otherNumbers.map((item: Row) => item.id)).toEqual([ridge]);
    await correct(harbor, { status: 'ACTIVE' });
    const opened = await detail(id);
    expect([statusOf(opened), rowOf(opened, harbor).off, rowOf(opened, ridge).off]).toEqual(['PENDING', [], OFF]);
  });

  it('the same number typed another way keeps its record, with the step open or completed', async () => {
    const { id, harbor, ridge } = await casey(), done = rowOf((await record(id, harbor, OFF)).body, harbor).done;
    await correct(harbor, { ringCentralNumber: '(555) 555-0101' });
    expect(rowOf(await detail(id), harbor)).toMatchObject({ number: '(555) 555-0101', off: OFF, done });
    await record(id, ridge, OFF); await step(id, { status: 'COMPLETED', ringCentralOff: OFF });
    await correct(harbor, { ringCentralNumber: '+1 555 555 0101' });
    const after = await detail(id);
    expect([statusOf(after), rowOf(after, harbor).before]).toEqual(['COMPLETED', false]);
    expect(rowOf(after, harbor)).toMatchObject({ off: OFF, done });
    // A real correction still opens it, then back to the first number too: the record was made before.
    await correct(harbor, { ringCentralNumber: '+15555550111' }); await correct(harbor, { ringCentralNumber: HARBOR });
    expect(rowOf(await detail(id), harbor).off).toEqual([]);
  });

  it('a number added to one account leaves another with the same number as it was, and the history says why one opened', async () => {
    const { id, harbor, ridge } = await casey();
    await record(id, harbor, OFF); await record(id, ridge, OFF);
    await correct(ridge, { ringCentralNumber: HARBOR });
    const after = await detail(id);
    expect([rowOf(after, harbor).off, rowOf(after, ridge).off]).toEqual([OFF, []]);
    const events = after.activity.filter((item: Row) => item.event === 'OTHER_NUMBER_OFF');
    expect(events.map((item: Row) => [item.metadata.company, item.metadata.reset ?? null, item.byName])).toEqual([['Harbor Line', null, 'Fictional it'], ['Ridgeline Haulage', null, 'Fictional it'], ['Ridgeline Haulage', 'true', 'Fictional it']]);
    // The cancelled removal is history: the earlier number's record never shows as the new one's.
    expect((await undo(after.request.memberId)).status).toBe(201);
    expect(rowOf(await detail(id), ridge).off).toEqual([]);
  });

  it('an account closed while the page was open is a page to reload, not a missing one', async () => {
    const { id, harbor } = await casey(), old = await version(id);
    await correct(harbor, { status: 'CLOSED', closedOn: usDay('latest') });
    const late = await record(id, harbor, OFF, { version: old });
    expect([late.status, late.body.reason]).toEqual([409, 'RELOAD']);
    expect((await record(id, harbor, OFF)).status).toBe(404);
  });

  it('with no main number the step still waits for each other number, and a blocked step stays blocked', async () => {
    const memberId = await person('Casey'), harbor = await account(memberId, 'Harbor Line', HARBOR), id = await leave(memberId);
    expect((await detail(id)).numbersLeft).toEqual({ main: false, others: [harbor] });
    const early = await step(id, { status: 'COMPLETED' });
    expect([early.status, early.body.message]).toEqual([409, RECORD]);
    expect((await step(id, { status: 'BLOCKED', notes: 'Waiting for Harbor Line’s administrator.' })).status).toBe(200);
    // The main one handed over to someone staying leaves the same single gate.
    const other = await person('Riley', { ringCentralNumber: '+15555550105' }), ridge = await account(other, 'Ridgeline Haulage', RIDGE), jordan = await person('Jordan');
    await share(jordan, other, '+15555550105');
    const handed = await leave(other, { leftAt: `${addDays(usDay('latest'), 5)}T12:00:00.000Z`, handOverTo: jordan });
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $2 WHERE id = $1`, [handed, usDay('latest')]);
    expect((await detail(handed)).numbersLeft).toEqual({ main: false, others: [ridge] });
    expect((await step(handed, { status: 'COMPLETED' })).body.message).toBe(RECORD);
    await record(handed, ridge, OFF); expect((await step(handed, { status: 'COMPLETED' })).status).toBe(200);
    const saved = (await record(id, harbor, OFF)).body;
    expect(saved.tasks.find((task: Row) => task.key === 'RINGCENTRAL')).toMatchObject({ status: 'BLOCKED', notes: 'Waiting for Harbor Line’s administrator.' });
    expect((await step(id, { status: 'COMPLETED' })).status).toBe(200);
  });

  it('keeps a number handed over to someone staying, says who else uses one that closes, and asks again when that ends', async () => {
    const memberId = await person('Casey', { ringCentralNumber: MAIN }), harbor = await account(memberId, 'Harbor Line', HARBOR), ridge = await account(memberId, 'Ridgeline Haulage', RIDGE), jordan = await person('Jordan');
    await share(jordan, memberId, '(555) 555-0101');
    const id = await leave(memberId, { leftAt: `${addDays(usDay('latest'), 5)}T12:00:00.000Z`, handOverTo: jordan });
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $2 WHERE id = $1`, [id, usDay('latest')]);
    const page = await detail(id);
    expect([rowOf(page, harbor).kept, rowOf(page, ridge).kept, page.numbersLeft]).toEqual([true, false, { main: true, others: [ridge] }]);
    const kept = await record(id, harbor, OFF);
    expect([kept.status, kept.body.message]).toEqual([409, 'This number goes to someone staying, so it stays open.']);
    await record(id, ridge, OFF); expect((await step(id, { status: 'COMPLETED', ringCentralOff: OFF })).status).toBe(200);
    // Jordan leaves first, so the Harbor Line number closes too: its row opens with the step, and the rest stands.
    await agents.manager.post(`/api/dispatch/members/${jordan}/leave`).set(headers).send({ version: await memberVersion(jordan), leftAt: usDay('latest'), reason: 'Left.' }).expect(201);
    const after = await detail(id);
    expect([statusOf(after), rowOf(after, harbor).kept, rowOf(after, ridge).off, after.request.ringCentralOff, after.numbersLeft]).toEqual(['PENDING', false, OFF, OFF, { main: false, others: [harbor] }]);
  });

  it('a number handed over to them earlier is theirs to turn off when they leave: ticked before the step completes, beside one at another company', async () => {
    const casey = await person('Casey', { ringCentralNumber: MAIN }), jordan = await person('Jordan');
    await share(jordan, casey, MAIN); await leave(casey, { handOverTo: jordan });
    const harbor = await account(jordan, 'Harbor Line', HARBOR), id = await leave(jordan), page = await detail(id);
    expect([page.request.profile.ringCentralNumber, page.numbersLeft]).toEqual([MAIN, { main: true, others: [harbor] }]);
    await record(id, harbor, OFF);
    const early = await step(id, { status: 'COMPLETED', ringCentralOff: [] });
    expect([early.status, early.body.message]).toEqual([400, FIRST]);
    expect((await step(id, { status: 'COMPLETED', ringCentralOff: OFF })).status).toBe(200);
  });

  it('a number of their own stays the main one, and one handed over that is also their account elsewhere is listed once', async () => {
    const casey = await person('Casey', { ringCentralNumber: MAIN }), jordan = await person('Jordan', { ringCentralNumber: RIDGE });
    await share(jordan, casey, MAIN); await leave(casey, { handOverTo: jordan });
    expect((await detail(await leave(jordan))).request.profile.ringCentralNumber).toBe(RIDGE);
    const sam = await person('Sam', { ringCentralNumber: HARBOR }), lee = await person('Lee');
    await share(lee, sam, HARBOR); await leave(sam, { handOverTo: lee });
    await account(lee, 'Harbor Line', '(555) 555-0101');
    const page = await detail(await leave(lee));
    expect([page.request.profile.ringCentralNumber, page.otherNumbers.length]).toEqual([null, 1]);
  });

  it('a number handed over while their own removal is open opens the finished step again, and correcting another detail keeps it', async () => {
    const casey = await person('Casey', { ringCentralNumber: MAIN }), jordan = await person('Jordan');
    await share(jordan, casey, MAIN);
    const id = await leave(jordan, { leftAt: `${addDays(usDay('latest'), 5)}T12:00:00.000Z` });
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $2 WHERE id = $1`, [id, usDay('latest')]);
    expect((await step(id, { status: 'COMPLETED' })).status).toBe(200);
    await leave(casey, { handOverTo: jordan });
    const page = await detail(id);
    expect([statusOf(page), page.request.profile.ringCentralNumber, page.numbersLeft.main]).toEqual(['PENDING', MAIN, true]);
    const [{ version: at }] = await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [jordan]);
    await agents.manager.patch(`/api/dispatch/members/${jordan}/existing`).set(headers).send({ version: at, companyEmail: 'jordan.work@example.test' }).expect(200);
    const { profile } = (await detail(id)).request;
    expect([profile.companyEmail, profile.ringCentralNumber]).toEqual(['jordan.work@example.test', MAIN]);
  });

  it('the same handed-over number written another way is not a new one: a change to who uses another account keeps what IT recorded', async () => {
    const casey = await person('Casey', { ringCentralNumber: MAIN }), jordan = await person('Jordan'), sam = await person('Sam');
    await share(jordan, casey, MAIN); await leave(casey, { handOverTo: jordan });
    const harbor = await account(jordan, 'Harbor Line', HARBOR), id = await leave(jordan, { leftAt: `${addDays(usDay('latest'), 5)}T12:00:00.000Z` }), digits = MAIN.replace(/\D/g, '').slice(-10), other = MAIN.startsWith('+') ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : `+1${digits}`;
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $2, profile = jsonb_set(profile, '{ringCentralNumber}', to_jsonb($3::text)) WHERE id = $1`, [id, usDay('latest'), other]);
    await record(id, harbor, OFF); expect((await step(id, { status: 'COMPLETED', ringCentralOff: OFF })).status).toBe(200);
    await share(sam, jordan, HARBOR);
    await db.transaction(em => refreshRemovalSharing(em, [jordan], users.it.id));
    const page = await detail(id);
    expect([page.request.profile.ringCentralNumber, page.request.ringCentralOff, page.numbersLeft]).toEqual([other, OFF, { main: false, others: [harbor] }]);
  });

  it('a removal opened before this, with the step finished, opens it again when the handed-over number becomes the main one', async () => {
    const casey = await person('Casey', { ringCentralNumber: MAIN }), jordan = await person('Jordan');
    await share(jordan, casey, MAIN); await leave(casey, { handOverTo: jordan });
    const id = await leave(jordan);
    await db.query(`UPDATE it_removal_requests SET profile = jsonb_set(profile, '{ringCentralNumber}', 'null') WHERE id = $1`, [id]);
    expect((await step(id, { status: 'COMPLETED' })).status).toBe(200);
    await agents.manager.patch(`/api/dispatch/members/${jordan}/existing`).set(headers).send({ version: await memberVersion(jordan), companyEmail: 'jordan.work@example.test' }).expect(200);
    const page = await detail(id);
    expect([statusOf(page), page.request.profile.ringCentralNumber, page.numbersLeft.main]).toEqual(['PENDING', MAIN, true]);
  });

  it('the same leaving sent twice is saved once and answered as saved both times; a different one is refused', async () => {
    const jordan = await person('Jordan', { ringCentralNumber: MAIN }), at = await memberVersion(jordan), body = { version: at, leftAt: usDay('latest'), reason: 'Resigned.' };
    const send = (extra: Row = {}, agent: Agent = agents.manager) => agent.post(`/api/dispatch/members/${jordan}/leave`).set(headers).send({ ...body, ...extra });
    const both = await Promise.all([send(), send()]);
    expect(both.map(answer => [answer.status, answer.body.version])).toEqual([[201, both[0].body.version], [201, both[0].body.version]]);
    expect(await db.query(`SELECT (SELECT count(*)::int FROM it_removal_requests WHERE "memberId" = $1) AS removals, (SELECT count(*)::int FROM dispatch_events WHERE "memberId" = $1 AND event = 'MEMBER_LEFT') AS events`, [jordan])).toEqual([{ removals: 1, events: 1 }]);
    // Their MC began today, so the day is kept a moment after it: still the same leaving.
    await db.query(`UPDATE dispatch_members SET "leftAt" = "leftAt" + interval '1 millisecond' WHERE id = $1`, [jordan]);
    expect((await send()).status).toBe(201);
    expect((await send({ reason: 'Another reason.' })).status).toBe(409);
    expect((await send({ emailAction: 'DELETE' })).status).toBe(409);
    await db.query(`UPDATE dispatch_events SET "createdAt" = now() - interval '3 minutes' WHERE "memberId" = $1`, [jordan]);
    expect((await send()).status).toBe(409);
  });

  it('the same for a last day ahead', async () => {
    const jordan = await person('Jordan', { ringCentralNumber: MAIN }), body = { version: await memberVersion(jordan), leftAt: `${addDays(usDay('latest'), 5)}T12:00:00.000Z`, reason: 'Resigned.' };
    const send = (extra: Row = {}) => agents.manager.post(`/api/dispatch/members/${jordan}/leave`).set(headers).send({ ...body, ...extra });
    expect([(await send()).status, (await send()).status, (await send({ leftAt: `${addDays(usDay('latest'), 6)}T12:00:00.000Z` })).status]).toEqual([201, 201, 409]);
    expect(await db.query(`SELECT count(*)::int AS n FROM member_notices WHERE "memberId" = $1`, [jordan])).toEqual([{ n: 1 }]);
  });

  it('forgets a record made before someone began to use that number, for that number only, and says they use it', async () => {
    const memberId = await person('Casey', { ringCentralNumber: MAIN }), harbor = await account(memberId, 'Harbor Line', HARBOR), ridge = await account(memberId, 'Ridgeline Haulage', RIDGE), jordan = await person('Jordan');
    const id = await leave(memberId, { leftAt: `${addDays(usDay('latest'), 5)}T12:00:00.000Z` });
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $2 WHERE id = $1`, [id, usDay('latest')]);
    await record(id, harbor, OFF); await record(id, ridge, OFF); await step(id, { status: 'COMPLETED', ringCentralOff: OFF });
    await share(jordan, memberId, HARBOR);
    await db.transaction(em => refreshRemovalSharing(em, [memberId], users.it.id));
    const after = await detail(id);
    expect([statusOf(after), rowOf(after, harbor), rowOf(after, ridge).off, after.request.ringCentralOff]).toEqual(['PENDING', expect.objectContaining({ kept: false, off: [], usedBy: ['Jordan Hart'] }), OFF, OFF]);
  });

  it('finishing closes each account whose number is off, on the day and by who turned it off, and leaves a handed-over one', async () => {
    const memberId = await person('Casey', { ringCentralNumber: MAIN }), harbor = await account(memberId, 'Harbor Line', HARBOR), ridge = await account(memberId, 'Ridgeline Haulage', RIDGE), nothing = await account(memberId, 'Wrong Freight', '+15555550103', 'typo@wrong.example.test'), jordan = await person('Jordan');
    await share(jordan, memberId, RIDGE);
    const id = await leave(memberId, { handOverTo: jordan });
    await record(id, harbor, OFF); await record(id, nothing, OFF);
    await agents.it.patch(`/api/it/removals/${id}/accounts/${nothing}`).set(headers).send({ version: await version(id), outcome: 'NOTHING' }).expect(200);
    await db.query(`UPDATE it_removal_activity SET "createdAt" = now() - interval '2 days' WHERE metadata->>'accountId' = $1`, [harbor]);
    await step(id, { status: 'COMPLETED', ringCentralOff: OFF }); await finish(id);
    // Nothing to close on an account's email doesn't keep its number open: it goes on its own closed row.
    expect(await states(memberId)).toEqual([['typo@wrong.example.test', null, 'ACTIVE'], [null, HARBOR, 'CLOSED'], [null, RIDGE, 'ACTIVE'], [null, '+15555550103', 'CLOSED']]);
    const [closed] = await db.query(`SELECT "closedBy", "closedAt" < now() - interval '1 day' AS earlier FROM member_company_accounts WHERE id = $1`, [harbor]);
    expect(closed).toEqual({ closedBy: users.it.id, earlier: true });
    const page = await detail(id);
    expect([rowOf(page, harbor).off, rowOf(page, ridge).kept, page.numbersLeft]).toEqual([OFF, true, { main: false, others: [] }]);
    // Leaving undone: the closed ones are named, the kept one isn't, and the main number is the one IT restores.
    const back = await options(memberId);
    expect(back.notBack.otherNumbers.sort()).toEqual(['Harbor Line', 'Wrong Freight']); expect(back.notBack.partNumbers).toEqual([]); expect(back.restore).toContain('RINGCENTRAL');
  });

  it('a step completed before each number had its own record stays as it is, and covers every number', async () => {
    const { id, memberId, harbor } = await casey();
    await db.query(`UPDATE it_removal_requests SET "ringCentralOff" = '{USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING}' WHERE id = $1`, [id]);
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key = 'RINGCENTRAL'`, [id]);
    expect(rowOf(await detail(id), harbor)).toMatchObject({ before: true, off: [] });
    // Only its notes change: nothing is asked for.
    expect((await step(id, { status: 'COMPLETED', notes: 'Checked.', ringCentralOff: OFF })).status).toBe(200);
    await finish(id);
    expect(await states(memberId)).toEqual([[null, HARBOR, 'CLOSED'], [null, RIDGE, 'CLOSED']]);
    expect((await options(memberId)).notBack.otherNumbers).toEqual(['Harbor Line', 'Ridgeline Haulage']);
  });

  it('a removal finished before this, whose accounts stayed open on their page, isn’t guessed at', async () => {
    const { id, memberId } = await casey();
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1`, [id]); await db.query(`UPDATE it_removal_requests SET "completedAt" = now(), "ringCentralOff" = $2 WHERE id = $1`, [id, OFF]);
    expect((await options(memberId)).notBack.otherNumbers).toEqual([]);
  });

  it('Undo leaving closes a number turned off, names one turned off in part, and never asks to restore a main one IT didn’t touch', async () => {
    const { id, memberId, harbor, ridge } = await casey();
    await record(id, harbor, OFF); await record(id, ridge, ['USER', 'SMS']);
    const back = await options(memberId);
    expect(back.notBack).toMatchObject({ otherNumbers: ['Harbor Line'], partNumbers: [{ company: 'Ridgeline Haulage', off: ['USER', 'SMS'] }] });
    expect(back.restore).toEqual([]);
    // Once a part of the main one is off too, IT restores it; also when its step was opened again since.
    await step(id, { status: 'IN_PROGRESS', ringCentralOff: ['USER'] });
    expect((await options(memberId)).restore).toContain('RINGCENTRAL');
    await db.query(`UPDATE it_removal_tasks SET status = 'PENDING' WHERE "requestId" = $1 AND key = 'RINGCENTRAL'`, [id]);
    expect((await options(memberId)).restore).toContain('RINGCENTRAL');
    expect((await undo(memberId)).status).toBeLessThan(300);
    expect(await states(memberId)).toEqual([[null, HARBOR, 'CLOSED'], [null, RIDGE, 'ACTIVE']]);
  });

  it('a number turned off at another company means the removal has started, so the notice can’t be cancelled', async () => {
    const { id, memberId, harbor } = await casey({ leftAt: addDays(usDay('latest'), 5) });
    await db.query(`UPDATE it_removal_requests SET "removeNowAt" = now(), "removeNowReason" = 'Needed early.' WHERE id = $1`, [id]);
    expect((await record(id, harbor, ['USER'])).status).toBe(200); await step(id, { status: 'PENDING' });
    await db.query(`UPDATE it_removal_requests SET "removeNowAt" = NULL, "removeNowReason" = NULL WHERE id = $1`, [id]);
    expect((await agents.manager.post(`/api/dispatch/members/${memberId}/cancel-notice`).set(headers).send({ version: await memberVersion(memberId), reason: 'They decided to stay with us.' })).body.message).toBe('IT has started removing their access, so this notice can’t be cancelled. Talk to IT.');
  });

  it('two people recording at once: one is saved, the other is told to reload', async () => {
    const { id, harbor, ridge } = await casey(), at = await version(id);
    const both = await Promise.all([record(id, harbor, OFF, { version: at }), record(id, ridge, OFF, { version: at })]);
    expect(both.map(answer => answer.status).sort()).toEqual([200, 409]);
    expect((await detail(id)).numbersLeft.others).toHaveLength(1);
  });

  it('a number corrected while IT is asked to close that account moves the request to the corrected one', async () => {
    const memberId = await person('Riley'), harbor = await account(memberId, 'Harbor Line', HARBOR, 'riley@harbor.example.test');
    const asked = await agents.manager.post(`/api/company-accounts/${harbor}/close`).set(headers).send({ version: 1, emailAfter: 'SUSPEND', emailAction: 'SUSPEND' });
    expect([asked.status, asked.body.message]).toEqual([201, undefined]);
    const { id } = asked.body;
    const request = async () => (await agents.it.get(`/api/it/accounts/${id}`).set(headers).expect(200)).body as Row;
    const save = async (body: Row) => agents.it.patch(`/api/it/accounts/${id}/tasks/CLOSE_NUMBER`).set(headers).send({ version: (await request()).request.version, ...body });
    expect((await save({ status: 'COMPLETED', ringCentralOff: OFF })).status).toBe(200);
    await correct(harbor, { ringCentralExtension: '15' });
    expect((await request()).request.ringCentralOff).toEqual(OFF);
    await correct(harbor, { ringCentralNumber: '+1 555 555 0119' });
    const after = await request();
    expect(after.request.profile.close.find((item: Row) => item.label === 'RingCentral number').value).toContain('0119');
    expect([after.request.ringCentralOff, after.tasks.find((task: Row) => task.key === 'CLOSE_NUMBER').status, after.activity.at(-1).event]).toEqual([[], 'PENDING', 'NUMBER_CORRECTED']);
    expect((await save({ status: 'COMPLETED', ringCentralOff: OFF })).status).toBe(200);
  });
});
