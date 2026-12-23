import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { configureApp } from '../src/common/configure-app';
import { AuthModule } from '../src/modules/auth/auth.module';
import { hashPassword } from '../src/modules/auth/password';
import { installSessions } from '../src/modules/auth/session';
import { CompanyAccountsModule } from '../src/modules/company-accounts/company-accounts.module';
import { DispatchModule } from '../src/modules/dispatch/dispatch.module';
import { GoogleModule } from '../src/modules/google/google.module';
import { GoogleSources } from '../src/modules/google/google-sources';
import { catchUpFollowUps } from '../src/modules/it/follow-ups';
import { ItModule } from '../src/modules/it/it.module';
import { LoadBoardsModule } from '../src/modules/load-boards/load-boards.module';
import { addDays, usDay } from '../src/modules/safety/screening-rules';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { WorkspaceModule } from '../src/modules/workspace/workspace.module';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { contract, expectStaleVersion } from './contracts';
import { clearTables } from './clear-tables';

// Section 88 (approved Dec 22, 2026): closing a leaver's emails at other companies on IT's removal, against a local fake of
// Google's token endpoint and Directory API, in a dedicated *_test database. Fictional people, MCs, domains and keys only.
type Agent = ReturnType<typeof request.agent>;
type Key = 'manager' | 'it' | 'gm' | 'safety';
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- answers are read by path in the assertions
type Row = Record<string, any>;
interface FakeUser { id: string; primaryEmail: string; aliases: string[]; orgUnitPath: string; suspended: boolean; archived: boolean }
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const LAKE = 'cody.hart@lakeside.example.test', HARBOR = 'casey.hart@harborline.example.test', RIDGE = 'loads@ridgeline.example.test', MAIN = 'casey.hart@example.test';
const RELOAD = 'This request changed. Reload before saving.';
integration('Emails at other companies on a removal (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, server: Server, closeSessions: () => Promise<void>, env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  const password = randomBytes(24).toString('base64url'), users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  const keyFile = (account: string) => ({ type: 'service_account', client_email: account, private_key_id: 'abcdef123456', private_key: pem });
  // The fake Google: its users, every change asked for, and what the next change does (fails, or runs something first).
  const google = new Map<string, FakeUser>(), writes: string[] = [];
  let failUpdate: number | null = null, duringUpdate: (() => Promise<void>) | null = null, failReads: string | null = null, lakeside = '';
  const inGoogle = (email: string, over: Partial<FakeUser> = {}) => google.set(email, { id: `g-${email}`, primaryEmail: email, aliases: [], orgUnitPath: '/Dispatch', suspended: false, archived: false, ...over });

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://fake'), send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => void (async () => {
        if (url.pathname === '/token') return send(200, { access_token: 'fake-token', expires_in: 3600 });
        const email = decodeURIComponent(url.pathname.match(/\/users\/([^/]+)/)?.[1] ?? '').toLowerCase();
        const found = [...google.values()].find(user => user.primaryEmail === email || user.aliases.includes(email) || user.id === email);
        if (req.method !== 'GET') writes.push(`${req.method} ${url.pathname.split('/').at(-1) === 'signOut' ? 'signOut ' : ''}${email}`);
        if (failReads && email.endsWith(failReads) && req.method === 'GET') return send(500, {});
        if (/\/users\/[^/]+\/(asps|tokens)$/.test(url.pathname)) return send(200, { items: [] });
        if (/\/signOut$/.test(url.pathname)) return send(200, {});
        if (req.method === 'PUT') {
          await duringUpdate?.();
          if (failUpdate) return send(failUpdate, { error: { errors: [{ reason: 'forbidden' }] } });
          if (found) Object.assign(found, JSON.parse(body || '{}'));
        }
        return found ? send(200, found) : send(404, {});
      })());
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'),
      BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64'), GOOGLE_KEYS_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: Buffer.from(JSON.stringify(keyFile('main@project.iam.gserviceaccount.example.test'))).toString('base64'), GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_API_BASE: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, ItModule, WorkspaceModule, DispatchModule, LoadBoardsModule, CompanyAccountsModule, GoogleModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.listen(0, '127.0.0.1');
  }, 60_000);
  const clear = () => clearTables(db, `TRUNCATE users, staff_sessions, login_attempts, invitations, mcs, job_titles, dispatch_events, dispatch_members, teams, member_assignments, notification_deliveries, it_removal_requests, list_events, google_connections CASCADE;
    DELETE FROM google_directory_users; DELETE FROM google_missed; DELETE FROM load_board_accounts WHERE NOT placeholder; UPDATE google_settings SET "checksOn" = false, "actionsOn" = false WHERE id = 1`);
  beforeEach(async () => {
    await clear(); google.clear(); writes.length = 0; failUpdate = null; duringUpdate = null; failReads = null;
    await db.query(`UPDATE google_settings SET "checksOn" = true, "actionsOn" = true WHERE id = 1`);
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['manager', Role.DISPATCHER_MANAGER], ['it', Role.IT_SPECIALIST], ['gm', Role.GENERAL_MANAGER], ['safety', Role.SAFETY_MANAGER]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: key, email: `emails.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      // The GM, as administrators, always uses two-step verification.
      const secret = key === 'gm' ? await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id) : null;
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      if (secret) expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
    const mc = async (name: string) => (await db.query(`INSERT INTO mcs (name,"nameKey") VALUES ($1::varchar, lower($1::varchar)) RETURNING id`, [name]))[0].id as string;
    const northwind = await mc('Northwind Freight'); lakeside = await mc('Lakeside Carriers');
    await db.query(`INSERT INTO teams (name,"nameKey","mcId") VALUES ('Red team','red team',$1)`, [northwind]);
    await db.query(`INSERT INTO job_titles (name,"nameKey") VALUES ('Dispatcher','dispatcher')`);
    // Lakeside's own Google, connected, tested, with its checks and actions on.
    const id = randomUUID(), box = app.get(GoogleSources).box!;
    await db.query(`INSERT INTO google_connections (id, domain, "mcId", "serviceAccount", "keyId", "keyCiphertext", "keyAddedBy", "createdBy", "updatedBy", "checksOn", "actionsOn", "testPassedAt", "changeRolePassedAt", "licensesConfirmedAt", "licensesConfirmedBy")
      VALUES ($1, 'lakeside.example.test', $2, 'ugem@lakeside-ws.example.test', 'abcdef123456', $3, $4, $4, $4, true, true, now(), now(), now(), $4)`, [id, lakeside, box.seal(JSON.stringify(keyFile('ugem@lakeside-ws.example.test')), GoogleSources.aad(id, 'lakeside.example.test', 'key')), users.it.id]);
    for (const email of [MAIN, LAKE, 'cody.new@lakeside.example.test']) inGoogle(email);
  });
  afterAll(async () => { await closeSessions?.(); await app?.close(); if (db?.isInitialized) { await clear(); await db.destroy(); } await new Promise(done => server?.close(done)); });

  const person = async (name: string, extra: Row = {}) => {
    const { body } = await agents.manager.post('/api/dispatch/existing/add').set(headers).send({ rows: [{ row: 2, firstName: name, lastName: 'Hart', mc: 'Northwind Freight', team: 'Red team', jobTitle: 'Dispatcher', startedOn: '2024-03-04', personalEmail: `${name.toLowerCase()}.home@example.test`, ...extra }] }).expect(201);
    expect(body.left).toEqual([]); return body.members[0].id as string;
  };
  const account = async (memberId: string, email: string | null, company: { mcId?: string; name?: string } = { mcId: lakeside }, number: string | null = null) => (await db.query(`INSERT INTO member_company_accounts ("memberId", "mcId", "companyName", "companyEmail", "ringCentralNumber", status) VALUES ($1, $2, $3, $4, $5, 'ACTIVE') RETURNING id`,
    [memberId, company.mcId ?? null, company.name ?? null, email, number]))[0].id as string;
  const leave = async (memberId: string, extra: Row = {}) => {
    const [{ version }] = await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [memberId]);
    await agents.manager.post(`/api/dispatch/members/${memberId}/leave`).set(headers).send({ version, leftAt: usDay('latest'), reason: 'Resigned for a job outside logistics.', emailAction: 'ARCHIVE', ...extra }).expect(201);
    return (await db.query(`SELECT id FROM it_removal_requests WHERE "memberId" = $1 AND "cancelledAt" IS NULL`, [memberId]))[0].id as string;
  };
  const detail = async (id: string, agent: Agent = agents.it) => (await agent.get(`/api/it/removals/${id}`).set(headers).expect(200)).body as Row;
  const version = async (id: string) => (await detail(id)).request.version as number;
  const checked = async (id: string, agent: Agent = agents.it) => (await agent.get(`/api/google/checks/removal/${id}`).set(headers).expect(200)).body as Row;
  const press = async (id: string, accountId: string, body: Row = {}, agent: Agent = agents.it) => agent.post(`/api/google/actions/removal/${id}/accounts/${accountId}/close`).set(headers).send({ version: await version(id), action: 'ARCHIVE', ...body });
  const record = async (id: string, accountId: string, outcome: string, body: Row = {}, agent: Agent = agents.it) => agent.patch(`/api/it/removals/${id}/accounts/${accountId}`).set(headers).send({ version: await version(id), outcome, ...body });
  const update = async (id: string, body: Row) => agents.it.patch(`/api/it/removals/${id}/tasks/GOOGLE_WORKSPACE`).set(headers).send({ version: await version(id), ...body });
  const emailOf = (body: Row, id: string) => body.otherEmails.find((item: Row) => item.id === id) as Row;
  const stepOf = (body: Row) => body.tasks.find((task: Row) => task.key === 'GOOGLE_WORKSPACE').status as string;
  const events = (id: string) => db.query(`SELECT metadata FROM it_removal_activity WHERE "requestId" = $1 AND event = 'OTHER_EMAIL_CLOSED' ORDER BY "createdAt"`, [id]) as Promise<{ metadata: Row }[]>;
  const changeAddress = async (accountId: string, companyEmail: string) => { const [{ version: at }] = await db.query(`SELECT version FROM member_company_accounts WHERE id = $1`, [accountId]); await agents.it.patch(`/api/company-accounts/${accountId}`).set(headers).send({ version: at, companyEmail }).expect(200); };
  const seat = async (memberId: string, email: string, name = `Board ${randomBytes(3).toString('hex')}`) => {
    const [board] = await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey") VALUES ('TRUCKSTOP', $1::varchar, lower($1::varchar)) RETURNING id`, [name]);
    return (await db.query(`INSERT INTO member_load_board_seats ("memberId", "accountId", "signInEmail", status, "startedAt") VALUES ($1, $2, $3, 'ACTIVE', now()) RETURNING id`, [memberId, board.id, email]))[0].id as string;
  };
  const share = (memberId: string, ownerId: string, value: string) => db.query(`INSERT INTO member_shared_accounts ("memberId", "ownerMemberId", kind, value, "createdBy") VALUES ($1, $2, 'EMAIL', $3, $4)`, [memberId, ownerId, value, users.it.id]);
  /** Casey: the main email, one at Lakeside (connected) and one at Harbor Line (not connected). */
  const casey = async (extra: Row = {}) => { const memberId = await person('Casey', { companyEmail: MAIN }); const lake = await account(memberId, LAKE), harbor = await account(memberId, HARBOR, { name: 'Harbor Line' }); return { memberId, lake, harbor, id: await leave(memberId, extra) }; };

  it('lists each email with its own Google line, button or reason, and closes one through its own company’s Google', async () => {
    const { id, lake, harbor } = await casey();
    const before = await detail(id);
    expect(before.otherEmails.map((item: Row) => [item.company, item.email, item.done])).toEqual([['Lakeside Carriers', LAKE, null], ['Harbor Line', HARBOR, null]]);
    expect(before.emailsLeft).toEqual({ count: 3, main: MAIN, others: ['Lakeside Carriers', 'Harbor Line'] });
    const google88 = await checked(id);
    expect(google88.others).toMatchObject([{ accountId: lake, mcName: 'Lakeside Carriers', main: false, why: null, line: { state: 'ACTIVE' }, action: 'ARCHIVE' }, { accountId: harbor, why: 'NOT_CONNECTED', line: null }]);
    expect(google88.others[1].action).toBeUndefined();
    // The GM reads the rows and gets no button; Safety reads nothing.
    expect((await checked(id, agents.gm)).others[0].action).toBeUndefined();
    expect((await detail(id, agents.gm)).otherEmails).toHaveLength(2);
    await agents.safety.get(`/api/it/removals/${id}`).set(headers).expect(403);

    const done = await press(id, lake);
    expect([done.status, done.body]).toEqual([200, { email: LAKE, company: 'Lakeside Carriers', done: ['SIGNED_OUT', 'APP_PASSWORDS', 'APP_ACCESS', 'ARCHIVED'], emailDone: 'ARCHIVED', skipped: [], recorded: true }]);
    expect(google.get(LAKE)).toMatchObject({ archived: true, orgUnitPath: '/Leavers' });
    expect(google.get(MAIN)).toMatchObject({ archived: false });
    const after = await detail(id);
    expect(emailOf(after, lake).done).toMatchObject({ did: 'ARCHIVED', by: 'GOOGLE', byName: 'Fictional it' });
    expect([stepOf(after), after.request.emailDone, after.emailsLeft.others]).toEqual(['IN_PROGRESS', null, ['Harbor Line']]);
    // Its own event, never the main email's, with no address in it.
    const [{ metadata }] = await events(id);
    expect(metadata).toMatchObject({ key: 'GOOGLE_WORKSPACE', accountId: lake, company: 'Lakeside Carriers', result: 'DONE', by: 'GOOGLE', did: 'ARCHIVED', mc: 'Lakeside Carriers', domain: 'lakeside.example.test' });
    expect(metadata.emailDone).toBeUndefined(); expect(JSON.stringify(metadata)).not.toContain('@');
    expect(await db.query(`SELECT 1 FROM it_removal_activity WHERE "requestId" = $1 AND event = 'GOOGLE_ACTION'`, [id])).toEqual([]);
    expect((await checked(id)).others[0]).toMatchObject({ line: { state: 'ARCHIVED', verdict: 'MATCHES' } });
    // Pressed again: recorded already, and Google isn't called.
    writes.length = 0; const again = await press(id, lake);
    expect([again.status, again.body.message, again.body.reason, writes]).toEqual([409, RELOAD, 'RELOAD', []]);
    // What a button did isn't changed by hand.
    expect((await record(id, lake, 'SUSPENDED')).status).toBe(409);
  });

  it('completes the step only when every email is recorded; the main email’s result is kept meanwhile', async () => {
    const { id, lake, harbor } = await casey();
    expect((await update(id, { status: 'COMPLETED', emailDone: 'ARCHIVED' })).body).toMatchObject({ statusCode: 400, message: 'Record each email at other companies first. Reload if you don’t see them.' });
    expect((await detail(id)).request.emailDone).toBeNull();
    expect((await update(id, { status: 'IN_PROGRESS', emailDone: 'ARCHIVED' })).status).toBe(200);
    expect((await record(id, harbor, 'NOTHING')).status).toBe(200);
    expect((await detail(id)).emailsLeft).toEqual({ count: 1, main: null, others: ['Lakeside Carriers'] });
    expect((await update(id, { status: 'COMPLETED' })).status).toBe(400);
    // A by-hand record can be changed until the step is completed.
    expect((await record(id, lake, 'ARCHIVED')).status).toBe(200);
    const changed = (await record(id, lake, 'SUSPENDED')).body;
    expect(emailOf(changed, lake).done).toMatchObject({ did: 'SUSPENDED', by: 'HAND' });
    // The rows never complete the step themselves.
    expect([changed.emailsLeft.count, stepOf(changed)]).toEqual([0, 'IN_PROGRESS']);
    expect((await update(id, { status: 'COMPLETED' })).status).toBe(200);
    expect((await record(id, lake, 'ARCHIVED')).body.message).toBe('This removal has no open Google Workspace step.');
    expect((await press(id, lake)).body.message).toBe('This removal has no open Google Workspace step.');
  });

  it('leaves a step completed before this was built as it is, and finishing the removal doesn’t check again', async () => {
    const { id } = await casey();
    await db.query(`UPDATE it_removal_requests SET "emailDone" = 'ARCHIVED', "ringCentralOff" = '{USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING}' WHERE id = $1`, [id]);
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key <> 'EQUIPMENT'`, [id]);
    expect((await update(id, { status: 'COMPLETED', notes: 'Checked.' })).status).toBe(200);
    const last = await agents.it.patch(`/api/it/removals/${id}/tasks/EQUIPMENT`).set(headers).send({ version: await version(id), status: 'NOT_NEEDED' });
    expect([last.status, last.body.request.completedAt !== null, last.body.emailsLeft.count]).toEqual([200, true, 0]);
  });

  it('keeps an email open for whoever here still needs it, read again when the button is pressed', async () => {
    const { id, lake } = await casey();
    // Jordan starts signing in to Truckstop with it after the page was loaded.
    const jordan = await person('Jordan'), at = await version(id), theirs = await seat(jordan, LAKE, 'Northwind Truckstop');
    const refused = await press(id, lake, { version: at });
    expect([refused.status, refused.body.message, refused.body.reason, writes]).toEqual([409, 'Jordan Hart still uses this email, so it stays open. Reload.', 'RELOAD', []]);
    expect(emailOf(await detail(id), lake)).toMatchObject({ keepers: [{ name: 'Jordan Hart', why: 'SEAT', seats: ['Northwind Truckstop'] }], mayClose: false });
    expect((await checked(id)).others[0].action).toBeUndefined();
    expect((await record(id, lake, 'ARCHIVED')).body.message).toBe('Jordan Hart still uses this email, so it stays open. Reload.');
    // Its password changed is what finishes it, and can be taken back.
    expect(emailOf((await record(id, lake, 'PASSWORD_CHANGED')).body, lake).done).toMatchObject({ did: 'PASSWORD_CHANGED' });
    expect((await detail(id)).emailsLeft.others).toEqual(['Harbor Line']);
    expect(emailOf((await record(id, lake, 'PASSWORD_NOT_CHANGED')).body, lake).done).toBeNull();
    await record(id, lake, 'PASSWORD_CHANGED');
    // Nobody needs it any more: one to close again, and the changed password no longer counts.
    await db.query(`UPDATE member_load_board_seats SET status = 'ENDED', "endedAt" = now(), "endedHow" = 'ENDED' WHERE id = $1`, [theirs]);
    expect(emailOf(await detail(id), lake)).toMatchObject({ keepers: [], done: null });
    expect((await record(id, lake, 'PASSWORD_CHANGED')).body.message).toBe(RELOAD);
    expect((await press(id, lake)).status).toBe(200);
  });

  it('the leaver’s own seat doesn’t keep it; one shared but not handed over may be closed by hand, one handed over may not', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }), lake = await account(memberId, LAKE), ridge = await account(memberId, RIDGE, { name: 'Ridgeline Freight' });
    await seat(memberId, LAKE, 'Lakeside Truckstop');
    const riley = await person('Riley'), sky = await person('Sky');
    await share(riley, memberId, RIDGE); await share(sky, memberId, LAKE);
    // Riley, who shares Ridgeline's, leaves too with another person: only people still here count.
    const id = await leave(memberId, { handOverTo: undefined });
    let body = await detail(id);
    expect(emailOf(body, lake)).toMatchObject({ ownSeats: ['Lakeside Truckstop'], keepers: [{ name: 'Sky Hart', why: 'SHARED' }], mayClose: true });
    expect(emailOf(body, ridge)).toMatchObject({ ownSeats: [], keepers: [{ name: 'Riley Hart', why: 'SHARED' }], mayClose: true });
    // Never by a button.
    expect((await press(id, lake)).status).toBe(409);
    expect(emailOf((await record(id, ridge, 'SUSPENDED')).body, ridge).done).toMatchObject({ did: 'SUSPENDED' });
    await leave(sky);
    body = await detail(id);
    expect(emailOf(body, lake).keepers).toEqual([]);
  });

  it('a hand-over is read by address: the main email keeps its button, and the kept one waits for its password', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }), lake = await account(memberId, LAKE), jordan = await person('Jordan');
    await share(jordan, memberId, LAKE);
    const id = await leave(memberId, { handOverTo: jordan });
    const body = await detail(id);
    expect(body.request.handedOver.email).toBe(false);
    expect(emailOf(body, lake)).toMatchObject({ keepers: [{ name: 'Jordan Hart', why: 'HANDED_OVER' }], mayClose: false });
    expect(body.emailsLeft).toEqual({ count: 2, main: MAIN, others: ['Lakeside Carriers'] });
    expect((await checked(id)).actions).toMatchObject({ close: { email: MAIN, action: 'ARCHIVE' } });
    await agents.it.post(`/api/google/actions/removal/${id}/close`).set(headers).send({ action: 'ARCHIVE' }).expect(200);
    // Completing needs the main email's own result, not the other one's hand-over.
    await record(id, lake, 'PASSWORD_CHANGED');
    expect((await update(id, { status: 'COMPLETED' })).body.message).toBe('Choose what you did with the account first.');
    expect((await update(id, { status: 'COMPLETED', emailDone: 'ARCHIVED' })).status).toBe(200);
  });

  /** Neither the button nor a by-hand record closes it, and nothing is called or kept. */
  const keptOpen = async (id: string, accountId: string) => {
    writes.length = 0; const before = [await version(id), await events(id)];
    expect((await press(id, accountId)).status).toBe(409); expect((await record(id, accountId, 'ARCHIVED')).status).toBe(409);
    expect([writes, await version(id), await events(id)]).toEqual([[], ...before]);
  };
  const memberPage = async (memberId: string) => (await agents.manager.get(`/api/dispatch/members/${memberId}`).set(headers).expect(200)).body as Row;

  it('one hand-over keeps every shared email open past the last day, for whoever uses each', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }), lake = await account(memberId, LAKE), ridge = await account(memberId, RIDGE, { name: 'Ridgeline Freight' });
    const jordan = await person('Jordan'), alex = await person('Alex');
    await share(jordan, memberId, MAIN); await share(alex, memberId, LAKE);
    const id = await leave(memberId, { handOverTo: jordan });
    // Casey has left: Alex's sharing belongs to Jordan now.
    expect(await db.query(`SELECT "ownerMemberId" FROM member_shared_accounts WHERE "memberId" = $1 AND "endedAt" IS NULL`, [alex])).toEqual([{ ownerMemberId: jordan }]);
    const body = await detail(id);
    expect(emailOf(body, lake)).toMatchObject({ keepers: [{ name: 'Jordan Hart', why: 'HANDED_OVER' }, { name: 'Alex Hart', why: 'SHARED' }], mayClose: false });
    expect((await checked(id)).others.find((item: Row) => item.accountId === lake).action).toBeUndefined();
    await keptOpen(id, lake);
    // The main email is handed over: not one to record, and Completed needs no result for it. Only what nobody uses is closed.
    expect(body.emailsLeft).toEqual({ count: 2, main: null, others: ['Lakeside Carriers', 'Ridgeline Freight'] });
    expect((await update(id, { status: 'COMPLETED' })).status).toBe(400);
    await record(id, lake, 'PASSWORD_CHANGED'); await record(id, ridge, 'ARCHIVED');
    expect((await detail(id)).emailsLeft.count).toBe(0);
    expect((await update(id, { status: 'COMPLETED' })).status).toBe(200);
    expect((await memberPage(memberId)).removal.emailHandedOver).toBe(true);
  });

  it.each([['handed on', true], ['not handed on', false]])('keeps it for whoever still uses it when the person it was handed to leaves too: %s', async (_words, on) => {
    const memberId = await person('Casey', { companyEmail: MAIN }), lake = await account(memberId, LAKE);
    const jordan = await person('Jordan'), alex = await person('Alex'), beth = await person('Beth');
    await share(jordan, memberId, MAIN); await share(beth, memberId, MAIN); await share(alex, memberId, LAKE);
    const id = await leave(memberId, { handOverTo: jordan });
    await leave(jordan, on ? { handOverTo: beth } : {});
    expect(emailOf(await detail(id), lake).keepers.map((keeper: Row) => keeper.name)).toContain('Alex Hart');
    writes.length = 0; expect((await press(id, lake)).status).toBe(409); expect(writes).toEqual([]);
  });

  it('the main email losing its hand-over opens the step again while another company’s is still handed over', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }), lake = await account(memberId, LAKE), jordan = await person('Jordan'), alex = await person('Alex');
    await share(jordan, memberId, MAIN); await share(alex, memberId, LAKE);
    const id = await leave(memberId, { leftAt: addDays(usDay('latest'), 5), handOverTo: alex });
    await db.query(`UPDATE it_removal_requests SET "removeNowAt" = now(), "removeNowReason" = 'Needed early.' WHERE id = $1`, [id]);
    await record(id, lake, 'PASSWORD_CHANGED');
    expect((await update(id, { status: 'COMPLETED' })).status).toBe(200);
    // Jordan leaves before Casey's last day: the main email is one to close now.
    await leave(jordan);
    const body = await detail(id);
    expect([stepOf(body), body.emailsLeft]).toEqual(['PENDING', { count: 1, main: MAIN, others: [] }]);
  });

  it('a hand-over at another company still gets the main email’s forwarding follow-up', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }); await account(memberId, LAKE); const jordan = await person('Jordan');
    await share(jordan, memberId, LAKE);
    const id = await leave(memberId, { handOverTo: jordan, emailAfter: 'FORWARD' });
    await db.query(`UPDATE it_removal_requests SET "completedAt" = now() WHERE id = $1`, [id]);
    await catchUpFollowUps(db);
    expect(await db.query(`SELECT kind, email FROM removal_follow_ups WHERE "removalId" = $1`, [id])).toEqual([{ kind: 'REMOVE_FORWARDING', email: MAIN }]);
  });

  it('keeps one that is recorded as someone’s own now; sharing that ended earlier keeps nothing', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }), lake = await account(memberId, LAKE), ridge = await account(memberId, RIDGE, { name: 'Ridgeline Freight' });
    const riley = await person('Riley'), sky = await person('Sky');
    await share(riley, memberId, RIDGE); await db.query(`UPDATE member_shared_accounts SET "endedAt" = now() - interval '1 year', "endedHow" = 'OWNER_LEFT', "endedBy" = $2 WHERE "memberId" = $1`, [riley, users.it.id]);
    const id = await leave(memberId);
    await db.query(`UPDATE existing_member_records SET "companyEmail" = $2 WHERE "memberId" = $1`, [sky, LAKE]);
    const body = await detail(id);
    expect(emailOf(body, lake)).toMatchObject({ keepers: [{ name: 'Sky Hart', why: 'OWN' }], mayClose: false });
    expect(emailOf(body, ridge).keepers).toEqual([]);
    await keptOpen(id, lake);
  });

  it('someone who shares it and signs in to a load board with it needs it: not one to close by hand', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }), lake = await account(memberId, LAKE), riley = await person('Riley');
    await share(riley, memberId, LAKE); await seat(riley, LAKE, 'Northwind Truckstop');
    const id = await leave(memberId);
    expect(emailOf(await detail(id), lake)).toMatchObject({ keepers: [{ name: 'Riley Hart', why: 'SEAT' }], mayClose: false });
    await keptOpen(id, lake);
  });

  it('refuses a finished and a cancelled removal: nothing is closed or recorded', async () => {
    const { id, lake } = await casey();
    for (const column of ['completedAt', 'cancelledAt']) {
      await db.query(`UPDATE it_removal_requests SET "completedAt" = NULL, "cancelledAt" = NULL WHERE id = $1`, [id]);
      await db.query(`UPDATE it_removal_requests SET "${column}" = now() WHERE id = $1`, [id]);
      await keptOpen(id, lake);
    }
    expect(google.get(LAKE)).toMatchObject({ archived: false });
  });

  it('a hand-over at another company says nothing about the main email: its page, its result and Undo leaving', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }); await account(memberId, LAKE); const jordan = await person('Jordan');
    await share(jordan, memberId, LAKE);
    const id = await leave(memberId, { handOverTo: jordan });
    await update(id, { status: 'IN_PROGRESS', emailDone: 'ARCHIVED' });
    expect((await memberPage(memberId)).removal).toMatchObject({ emailHandedOver: false, emailDone: 'ARCHIVED' });
    // Jordan leaves too, so the Lakeside email is one to close again; the main one stays recorded.
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key = 'GOOGLE_WORKSPACE'`, [id]);
    await leave(jordan);
    const body = await detail(id);
    expect([stepOf(body), body.request.emailDone, body.emailsLeft]).toEqual(['PENDING', 'ARCHIVED', { count: 1, main: null, others: ['Lakeside Carriers'] }]);
    // The step waits again with no notes, and the archived main email still comes back.
    const options = (await agents.manager.get(`/api/dispatch/members/${memberId}/bring-back`).set(headers).expect(200)).body;
    expect(options.undo.restore).toContain('GOOGLE_WORKSPACE');
  });

  it('a support whose only account is at another company gets a removal, with the manager’s choice', async () => {
    const memberId = await person('Casey'); await db.query(`UPDATE dispatch_members SET position = 'SUPPORT', "supportType" = 'UPDATER' WHERE id = $1`, [memberId]);
    await db.query(`DELETE FROM member_assignments WHERE "memberId" = $1`, [memberId]);
    const lake = await account(memberId, LAKE), body = await detail(await leave(memberId));
    expect([body.request.emailAction, body.emailAsked, stepOf(body), body.otherEmails.map((item: Row) => item.id)]).toEqual(['ARCHIVE', true, 'PENDING', [lake]]);
  });

  it('counts with the main email’s button against the same 30 an hour', async () => {
    const { id, lake } = await casey();
    for (let i = 0; i < 30; i++) await agents.it.post(`/api/google/actions/removal/${id}/close`).set(headers).send({ action: 'SUSPEND' });
    writes.length = 0;
    expect((await press(id, lake)).status).toBe(429);
    expect([writes, await events(id)]).toEqual([[], []]);
  });

  it('never closes the account an alias belongs to, the main email’s included', async () => {
    const { id, lake } = await casey();
    google.delete(LAKE); google.delete(MAIN); inGoogle('owner@lakeside.example.test', { aliases: [LAKE] }); inGoogle('info@example.test', { aliases: [MAIN] });
    expect((await checked(id)).others[0]).toMatchObject({ alias: true, line: { state: 'ACTIVE' } });
    expect((await checked(id)).others[0].action).toBeUndefined();
    const words = 'In Google this address is an alias of a different account. Don’t close that account. Check who uses it in the Admin console.';
    expect((await press(id, lake)).body).toMatchObject({ message: words, reason: 'ALIAS' });
    expect((await agents.it.post(`/api/google/actions/removal/${id}/close`).set(headers).send({ action: 'ARCHIVE' }).expect(409)).body.message).toBe(words);
    expect(writes).toEqual([]);
  });

  it('done in part: says what worked, and Try again repeats only the rest, for this account only', async () => {
    const { id, lake } = await casey();
    failUpdate = 403;
    const part = await press(id, lake);
    expect([part.status, part.body.done, part.body.failed]).toEqual([409, ['SIGNED_OUT', 'APP_PASSWORDS', 'APP_ACCESS'], 'ARCHIVED']);
    const body = await detail(id);
    expect(emailOf(body, lake)).toMatchObject({ done: null, partly: { parts: ['SIGNED_OUT', 'APP_PASSWORDS', 'APP_ACCESS'], failed: 'ARCHIVED', code: 'HTTP_403' } });
    expect(stepOf(body)).toBe('IN_PROGRESS');
    expect((await checked(id)).others[0].action).toBe('ARCHIVE');
    failUpdate = null; writes.length = 0;
    // The main email's own close repeats nothing it didn't do itself.
    await agents.it.post(`/api/google/actions/removal/${id}/close`).set(headers).send({ action: 'ARCHIVE' }).expect(200);
    expect(writes).toContain(`POST signOut ${MAIN}`); writes.length = 0;
    expect((await press(id, lake)).status).toBe(200);
    expect(writes).toEqual([`PUT ${LAKE}`]);
    expect(emailOf(await detail(id), lake)).toMatchObject({ done: { did: 'ARCHIVED' }, partly: null });
  });

  it('a record belongs to the address it was made for, also when it changes while Google works or after a part', async () => {
    const { id, lake, harbor } = await casey();
    await update(id, { status: 'IN_PROGRESS', emailDone: 'ARCHIVED' });
    await record(id, harbor, 'ARCHIVED');
    await changeAddress(harbor, 'casey.h@example.test');
    let body = await detail(id);
    expect(emailOf(body, harbor)).toMatchObject({ email: 'casey.h@example.test', done: null });
    // One company's address says nothing about the main email's result.
    expect(body.request.emailDone).toBe('ARCHIVED');
    // The address changes while Google works: the result is kept as history, and the row is open.
    duringUpdate = async () => { duringUpdate = null; await changeAddress(lake, 'cody.moved@example.test'); };
    expect((await press(id, lake)).body).toMatchObject({ emailDone: 'ARCHIVED', recorded: true });
    body = await detail(id);
    expect(emailOf(body, lake)).toMatchObject({ email: 'cody.moved@example.test', done: null });
    expect((await events(id)).at(-1)!.metadata).toMatchObject({ accountId: lake, result: 'DONE' });
    // A try before a correction doesn't count for the new address: everything is done again.
    inGoogle('cody.moved@example.test'); inGoogle('cody.last@example.test');
    failUpdate = 403; expect((await press(id, lake)).status).toBe(409);
    failUpdate = null; await changeAddress(lake, 'cody.last@example.test'); writes.length = 0;
    expect(emailOf(await detail(id), lake).partly).toBeNull();
    expect((await press(id, lake)).status).toBe(200);
    expect(writes).toContain('POST signOut cody.last@example.test');
  });

  it('once Google has done it, the result is saved whatever changed meanwhile', async () => {
    const { id, lake, harbor } = await casey();
    duringUpdate = async () => { duringUpdate = null; expect((await record(id, harbor, 'ARCHIVED')).status).toBe(200); };
    expect((await press(id, lake)).body).toMatchObject({ emailDone: 'ARCHIVED', recorded: true });
    expect((await detail(id)).emailsLeft).toMatchObject({ others: [] });
  });

  contract('PATCH /api/it/removals/:id/accounts/:accountId and Google’s close refuse an older version and change nothing', async () => {
    const { id, lake, harbor } = await casey(), old = await version(id);
    await record(id, harbor, 'ARCHIVED');
    const state = async () => [await version(id), await events(id), writes.length];
    expect((await expectStaleVersion(() => agents.it.patch(`/api/it/removals/${id}/accounts/${lake}`).set(headers).send({ version: old, outcome: 'ARCHIVED' }), state)).body).toMatchObject({ message: RELOAD });
    expect((await expectStaleVersion(() => agents.it.post(`/api/google/actions/removal/${id}/accounts/${lake}/close`).set(headers).send({ version: old, action: 'ARCHIVE' }), state)).body).toMatchObject({ message: RELOAD });
  });

  it('refuses who may not, what isn’t this person’s, and what isn’t due, chosen or connected', async () => {
    const { id, lake, harbor } = await casey(), other = await account(await person('Riley'), 'riley@lakeside.example.test');
    for (const agent of [agents.gm, agents.manager, agents.safety]) {
      await agent.post(`/api/google/actions/removal/${id}/accounts/${lake}/close`).set(headers).send({ version: 0, action: 'ARCHIVE' }).expect(403);
      await agent.patch(`/api/it/removals/${id}/accounts/${lake}`).set(headers).send({ version: 0, outcome: 'ARCHIVED' }).expect(403);
    }
    expect((await press(id, other)).status).toBe(404); expect((await record(id, other, 'ARCHIVED')).status).toBe(404);
    expect((await press(id, harbor)).body).toMatchObject({ statusCode: 400, message: 'Close this account by hand.' });
    expect((await press(id, lake, { action: 'SUSPEND' })).body.message).toBe('The manager chose archive for this email.');
    for (const [column, why] of [[`"keyRefusedAt" = now()`, 'KEY_REFUSED'], [`"keyRefusedAt" = NULL, "testPassedAt" = NULL`, 'NOT_TESTED'], [`"testPassedAt" = now(), "actionsOn" = false`, 'OFF']]) {
      await db.query(`UPDATE google_connections SET ${column}`);
      expect((await checked(id)).others[0]).toMatchObject({ why, mcName: 'Lakeside Carriers' });
      expect((await press(id, lake)).body).toMatchObject({ reason: 'BY_HAND' });
    }
    await db.query(`UPDATE google_connections SET "actionsOn" = true`);
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $2, "emailAction" = 'DELETE' WHERE id = $1`, [id, addDays(usDay('latest'), 3)]);
    expect((await press(id, lake)).body.message).toBe('This removal isn’t due yet.');
    expect((await record(id, lake, 'ARCHIVED')).status).toBe(400);
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $2 WHERE id = $1`, [id, usDay('latest')]);
    // Delete stays by hand for other companies.
    expect((await checked(id)).others[0].action).toBeUndefined();
    expect((await press(id, lake)).body.message).toBe('The manager chose delete for this email.');
    expect(writes).toEqual([]);
  });

  it('one company that doesn’t answer never hides another’s button', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }), lake = await account(memberId, LAKE), second = await account(memberId, 'casey.two@example.test', { name: 'Second Freight' });
    inGoogle('casey.two@example.test'); const id = await leave(memberId);
    failReads = 'lakeside.example.test';
    const body = await checked(id);
    expect(body.others.find((item: Row) => item.accountId === lake)).toMatchObject({ reachable: false, line: null });
    expect(body.others.find((item: Row) => item.accountId === second)).toMatchObject({ main: true, mcName: null, action: 'ARCHIVE', line: { state: 'ACTIVE' } });
    expect(body.actions).toMatchObject({ close: { email: MAIN } });
  });

  it('asks what to do when the only email is at another company, and says when nobody was asked', async () => {
    const memberId = await person('Casey'), lake = await account(memberId, LAKE), id = await leave(memberId);
    const body = await detail(id);
    expect([body.request.emailAction, body.request.emailAfter, body.emailAsked]).toEqual(['ARCHIVE', 'SUSPEND', true]);
    expect((await checked(id)).others[0]).toMatchObject({ action: 'ARCHIVE' });
    expect((await press(id, lake)).status).toBe(200);
    expect((await update(id, { status: 'COMPLETED' })).status).toBe(200);
    // An older page sends no choice: Suspend, which nobody chose.
    const riley = await person('Riley'); await account(riley, 'riley@lakeside.example.test');
    const second = await detail(await leave(riley, { emailAction: undefined }));
    expect([second.request.emailAction, second.emailAsked]).toEqual(['SUSPEND', false]);
  });

  it('clearing a wrong main email keeps the choice while another company’s email is on the removal', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }); await account(memberId, LAKE);
    const id = await leave(memberId, { leftAt: addDays(usDay('latest'), 5), emailAfter: 'FORWARD' });
    const [{ version: at }] = await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [memberId]);
    await agents.manager.patch(`/api/dispatch/members/${memberId}/existing`).set(headers).send({ version: at, companyEmail: '' }).expect(200);
    expect((await detail(id)).request).toMatchObject({ emailAction: 'ARCHIVE', emailAfter: 'SUSPEND', forwardTo: null, profile: { companyEmail: null } });
  });

  it('Undo leaving names the closed emails and doesn’t restore a main email IT never touched', async () => {
    const { id, memberId, lake } = await casey();
    await press(id, lake);
    const options = (await agents.manager.get(`/api/dispatch/members/${memberId}/bring-back`).set(headers).expect(200)).body;
    expect(options.undo.notBack.otherEmails).toEqual([{ company: 'Lakeside Carriers', did: 'ARCHIVED' }]);
    expect(options.undo.restore).toEqual([]);
    // Once the main email is closed too, it comes back as today, from its own record.
    await update(id, { status: 'IN_PROGRESS', emailDone: 'ARCHIVED' });
    const both = (await agents.manager.get(`/api/dispatch/members/${memberId}/bring-back`).set(headers).expect(200)).body;
    expect(both.undo.restore).toEqual(['GOOGLE_WORKSPACE']); expect(both.email).toMatchObject({ value: MAIN, was: 'ARCHIVED' });
  });

  it('an email closed at another company means the removal has started, so the notice can’t be cancelled', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }), lake = await account(memberId, LAKE), id = await leave(memberId, { leftAt: addDays(usDay('latest'), 5) });
    await db.query(`UPDATE it_removal_requests SET "removeNowAt" = now(), "removeNowReason" = 'Needed early.' WHERE id = $1`, [id]);
    await press(id, lake); await update(id, { status: 'PENDING' });
    await db.query(`UPDATE it_removal_requests SET "removeNowAt" = NULL, "removeNowReason" = NULL WHERE id = $1`, [id]);
    const [{ version: at }] = await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [memberId]);
    expect((await agents.manager.post(`/api/dispatch/members/${memberId}/cancel-notice`).set(headers).send({ version: at, reason: 'They decided to stay with us.' })).body.message).toBe('IT has started removing their access, so this notice can’t be cancelled. Talk to IT.');
  });
});
